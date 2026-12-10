import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from zoneinfo import ZoneInfo
from job_attachments import SUPERPUNA_FILES, attachment_urls, enrich_jobs


PORTAL = 'https://epunesimi.rks-gov.net'
PUBLIC_JOBS = PORTAL + '/Home/PublicJobs?activeMeasureId=2'
JOB_PATH = r'/Home/PublicJobDetails/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
KOSOVO = ZoneInfo('Europe/Belgrade')
STORY_IMAGE = re.compile(r'https://superpuna\.rks-gov\.net/(?:storage|uploads)/(?:[a-z0-9_-]+/)*[a-z0-9_.-]+\.(?:avif|webp|png|jpe?g)', re.I)


class StoryImages(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inline = []
        self.metadata = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == 'img':
            self.inline.extend((attributes.get('data-src'), attributes.get('src')))
        elif tag == 'meta' and attributes.get('property') in ('og:image', 'og:image:secure_url'):
            self.metadata.append(attributes.get('content'))


def story_image(body, origin, allowed, page=''):
    content = StoryImages()
    content.feed(body)
    metadata = StoryImages()
    metadata.feed(page)
    for value in content.inline + metadata.metadata:
        try:
            if not value:
                continue
            url = urljoin(origin + '/', value.strip())
            if allowed.fullmatch(url):
                return url
        except ValueError:
            continue
    return ''


class ListingPage(HTMLParser):
    page = None

    def __init__(self, component):
        super().__init__()
        self.component = component

    def handle_starttag(self, tag, attrs):
        if tag == 'div':
            payload = dict(attrs).get('data-page')
            if payload:
                page = json.loads(payload)
                if page.get('component') == self.component:
                    self.page = page


def parse_jobs(html):
    parser = ListingPage('JobSeeker/Index')
    parser.feed(html)
    if parser.page is None:
        raise ValueError('Superpuna did not return a public job listing')
    jobs = parser.page['props']['jobs']['data']
    if not isinstance(jobs, list):
        raise ValueError('Unexpected job listing format')
    return jobs


def local_time(value):
    return datetime.strptime(value, '%Y-%m-%d %H:%M:%S').replace(tzinfo=KOSOVO)


def active_previous(path, now):
    if path is None or not path.is_file():
        return {}
    saved = json.loads(path.read_text(encoding='utf-8'))
    active = {}
    for item in saved['jobs']:
        try:
            if re.fullmatch(r'[a-z0-9-]{1,100}', item['slug']) and datetime.fromisoformat(item['deadline']) > now:
                active[item['slug']] = item
        except (KeyError, TypeError, ValueError):
            continue
    return active


def criteria_lines(value):
    if not isinstance(value, str) or not value.strip():
        return []
    text = re.sub(r'</?(?:p|li|div)\b[^>]*>|<br\b[^>]*>', '\n', value, flags=re.I)
    text = unescape(re.sub(r'</?[a-z][^>]*>', '', text, flags=re.I))
    chunks = re.split(r'\r?\n+|[•▪●]+', text)
    chunks = [' '.join(re.sub(r'^\s*(?:[-–]+|\d+[.)])\s*', '', chunk).split()).rstrip(' .') for chunk in chunks]
    return list(dict.fromkeys(chunk for chunk in chunks if len(chunk) <= 1000 and any(char.isalpha() for char in chunk)))


def choose_jobs(jobs, now):
    selected = {}
    for row in jobs:
        try:
            slug = row['slug']
            if not re.fullmatch(r'[a-z0-9-]{1,100}', slug) or row['deleted_at']:
                continue
            if int(row['num_vacancies']) <= int(row['active_work_relationships_count']):
                continue
            published, deadline = local_time(row['created_at']), local_time(row['expired_at'])
            if not published <= now < deadline:
                continue
            title, company, city = (' '.join(row[key].split()) for key in ('title', 'company_name', 'location'))
            if not all(0 < len(value) <= 160 for value in (title, company, city)):
                continue
            category = row['category_name'].rsplit('.', 1)[-1]
            content = ' '.join(row.get(key) or '' for key in ('description', 'role_overview', 'responsibilities', 'requirements', 'preferred_qualifications'))
            item = {'slug':slug, 'title':title, 'company':company, 'city':city,
                    'published':published.date().isoformat(), 'deadline':deadline.isoformat(), 'sector':category,
                    'image':story_image(content, 'https://superpuna.rks-gov.net', STORY_IMAGE),
                    'attachmentUrls':attachment_urls(content, 'https://superpuna.rks-gov.net', SUPERPUNA_FILES),
                    'requirements':criteria_lines(row.get('requirements')),
                    'qualifications':criteria_lines(row.get('preferred_qualifications'))}
            selected[slug] = item
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return list(selected.values())


def portal_page(url):
    request = Request(url, headers={'User-Agent':'FakultetiOnline/1.0 (public job stories)', 'Accept-Language':'sq-AL,sq;q=0.9'})
    with urlopen(request, timeout=12) as response:
        if response.geturl() != url:
            raise ValueError('Unexpected ePunësimi redirect')
        return response.read(2_000_000).decode('utf-8')


def public_job_paths(html):
    title = re.search(r'<h1\b[^>]*id="public-jobs-title"[^>]*>(.*?)</h1>', html, flags=re.S | re.I)
    if not title:
        raise ValueError('ePunësimi did not return the public listing')
    paths = list(dict.fromkeys(re.findall(rf'href="({JOB_PATH})"', html, flags=re.I)))
    count = re.search(r'\((\d+)\)', title[1])
    if not paths and (not count or int(count[1]) != 0):
        raise ValueError('Could not read listed Superpuna announcements')
    return paths


def public_listing_paths():
    paths = {}
    pages = [PUBLIC_JOBS]
    for url in pages:
        html = portal_page(url)
        paths.update(dict.fromkeys(public_job_paths(html)))
        for raw_link in re.findall(r'\bhref="([^"]+)"', html, flags=re.I):
            link = urljoin(url, unescape(raw_link))
            parts = urlsplit(link)
            query = parse_qs(parts.query)
            if (link not in pages and parts.scheme == 'https' and parts.netloc == 'epunesimi.rks-gov.net'
                    and parts.path == '/Home/PublicJobs' and query.get('activeMeasureId') == ['2']
                    and set(query) == {'activeMeasureId', 'page'} and re.fullmatch(r'[1-9]\d*', query['page'][0])):
                pages.append(link)
    return paths


def panel_criteria(html, panel_ids):
    identifier = '|'.join(panel_ids)
    start = re.search(rf'<(div|section)\b[^>]*\bid="(?:tab-|pane-|panel-)?(?:{identifier})"[^>]*>', html, flags=re.I)
    if not start:
        return []
    depth = 1
    remainder = html[start.end():]
    for tag in re.finditer(rf'<(/?){start[1]}\b[^>]*>', remainder, flags=re.I):
        depth += -1 if tag[1] else 1
        if depth == 0:
            return criteria_lines(remainder[:tag.start()])
    return []


def portal_detail(path, html, now):
    title = re.search(r'<title>\s*(.*?)\s+[—–]\s+(.+?)\s*\|\s*ePunësimi\s*</title>', html, flags=re.S | re.I)
    body = re.sub(r'<(?:script|style)\b[^>]*>.*?</(?:script|style)>', '', html, flags=re.I | re.S)
    plain = ' '.join(unescape(re.sub(r'<[^>]+>', ' ', body)).split())
    if re.search(r'\b(?:Shpallja|Afati i aplikimit) ka (?:përfunduar|skaduar)\b', plain, flags=re.I):
        return None
    opened = re.search(r'Postuar më:\s*(\d{2}\.\d{2}\.\d{4})', plain)
    closes = re.search(r'Apliko deri më\b[^.]{0,60}?(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2})', plain)
    city = re.search(r'(?:Prishtinë|Prizren|Pejë|Gjakovë|Ferizaj|Gjilan|Mitrovicë|Podujevë|Vushtrri|Fushë Kosovë|\b[A-ZÇË][a-zçë]+)\s+(?=(?:Me kohë|Orar|Postuar më:))', plain)
    if not (title and opened and closes and re.search(r'Skema\s+1\.4\s+"Superpuna"', plain, flags=re.I)):
        raise ValueError('Unexpected ePunësimi job detail')
    deadline = datetime.strptime(' '.join(closes.groups()), '%d.%m.%Y %H:%M').replace(tzinfo=KOSOVO)
    if deadline <= now:
        return None
    requirements = []
    education = re.search(r'Niveli i edukimit\s+(.{1,100}?)\s+(?:Përvoja e punës|Kohëzgjatja|Emri i masës)', plain)
    experience = re.search(r'Përvoja e punës\s+(.{1,100}?)\s+(?:Kohëzgjatja|Emri i masës)', plain)
    if education:
        requirements.append('Arsimi: ' + education[1])
    if experience:
        requirements.append('Përvoja: ' + experience[1])
    requirements.extend(panel_criteria(body, ('requirements', 'job-requirements')))
    qualifications = panel_criteria(body, ('qualifications', 'preferred-qualifications'))
    attachments = attachment_urls(body, PORTAL, SUPERPUNA_FILES) if not (requirements and qualifications) else []
    name, company = (' '.join(unescape(value).split()) for value in title.groups())
    return {'slug':path.rsplit('/',1)[-1].lower(), 'title':name, 'company':company, 'city':city[0].strip() if city else 'Kosovë',
            'published':datetime.strptime(opened[1], '%d.%m.%Y').date().isoformat(), 'deadline':deadline.isoformat(),
            'url':PORTAL + path, 'sector':'information_technology' if re.search(r'softuer|developer', name, re.I) else '',
            'image':'', 'requirements':requirements, 'qualifications':qualifications, 'attachmentUrls':attachments}


def keep_portal_job(job, now):
    url = job['url']
    try:
        detail = portal_detail(url.removeprefix(PORTAL), portal_page(url), now)
        if detail and job.get('slug'):
            detail['slug'] = job['slug']
        return detail
    except HTTPError as error:
        return None if error.code in (404,410) else job
    except (URLError, TimeoutError, ValueError):
        return job


def job_search_url(title):
    return PUBLIC_JOBS + '&' + urlencode({'search':title})


def search_job_paths(title):
    try:
        return public_job_paths(portal_page(job_search_url(title)))
    except (URLError, TimeoutError, ValueError):
        return None


def listing_key(job):
    def normalize(value):
        decomposed = unicodedata.normalize('NFKD', value.casefold())
        plain = ''.join(char for char in decomposed if not unicodedata.combining(char))
        return tuple(re.findall(r'[^\W_]+', plain))

    return normalize(job['title']), normalize(job['company'])


def same_listing(legacy, job):
    return listing_key(legacy) == listing_key(job) and (
        legacy.get('published') == job.get('published') or legacy['deadline'] == job['deadline']
    )


def refresh_portal_jobs(now, previous):
    jobs = {PORTAL + path:{'url':PORTAL + path} for path in public_listing_paths()}
    legacy = []
    for job in previous.values():
        url = job.get('url')
        if isinstance(url,str) and re.fullmatch(re.escape(PORTAL) + JOB_PATH, url, flags=re.I):
            jobs[url] = job
        else:
            legacy.append(job)
    with ThreadPoolExecutor(max_workers=6) as workers:
        checked = dict(zip(jobs, workers.map(lambda job:keep_portal_job(job, now), jobs.values())))
        current = {url:job for url, job in checked.items() if job and job.get('slug')}
        titles = dict.fromkeys(job['title'] for job in legacy if not any(same_listing(job, active) for active in current.values()))
        searches = dict(zip(titles, workers.map(search_job_paths, titles)))
        found_urls = dict.fromkeys(PORTAL + path for paths in searches.values() for path in paths or []
                                  if PORTAL + path not in jobs)
        searched = dict(zip(found_urls, workers.map(lambda url:keep_portal_job({'url':url}, now), found_urls)))
        found = {url:job for url, job in searched.items() if job and job.get('slug')}

    candidates = {**current, **found}
    uncertain_urls = {url for url, job in {**checked, **searched}.items() if job and not job.get('slug')}
    unmatched = []
    linked_urls = set()
    for job in legacy:
        matches = [active for url, active in candidates.items() if url not in linked_urls and same_listing(job, active)]
        if len(matches) == 1:
            [match] = matches
            linked_urls.add(match['url'])
            current[match['url']] = {**match, 'slug':job['slug']}
        elif not matches:
            paths = searches.get(job['title'], [])
            if paths is not None and not any(PORTAL + path in uncertain_urls for path in paths):
                continue
            unmatched.append({**job, 'url':job_search_url(job['title'])})
    return [*current.values(), *unmatched]


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    cli.add_argument('--source', type=Path, help='Use a locally captured public listing for verification')
    cli.add_argument('--previous', type=Path)
    cli.add_argument('--attachment-cache', type=Path)
    args = cli.parse_args()
    now = datetime.now(timezone.utc)
    previous = active_previous(args.previous, now)
    jobs = choose_jobs(parse_jobs(args.source.read_text(encoding='utf-8')), now) if args.source else refresh_portal_jobs(now, previous)
    result = {'version':2, 'checkedAt':now.replace(microsecond=0).isoformat(),
              'jobs':enrich_jobs(jobs, previous, now, SUPERPUNA_FILES, args.attachment_cache)}
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Verified {len(result['jobs'])} Superpuna listings")


if __name__ == '__main__':
    main()
