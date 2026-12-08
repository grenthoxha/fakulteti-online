import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urljoin
from zoneinfo import ZoneInfo


LISTING = 'https://superpuna.rks-gov.net/job-seeker'
KOSOVO = ZoneInfo('Europe/Belgrade')
STUDENT_CATEGORIES = {'administration', 'education', 'finance', 'information_technology', 'juridical', 'management', 'marketing'}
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


def criteria_preview(value, limit, word_budget):
    if not isinstance(value, str) or not value.strip():
        return []
    text = re.sub(r'</?(?:p|li|div)\b[^>]*>|<br\b[^>]*>', '\n', value, flags=re.I)
    text = unescape(re.sub(r'</?[a-z][^>]*>', '', text, flags=re.I))
    chunks = re.split(r'\r?\n+|[•▪●;]+|\s+[-–]\s+|(?<=[.!?])\s+(?=[A-ZËÇ])|\s+(?=(?:Aftësi|Njohuri|Përvojë|Gjuhë|Patentë)\s)', text)
    chunks = [' '.join(re.sub(r'^\s*(?:[-–]+|\d+[.)])\s*', '', chunk).split()).rstrip(' .') for chunk in chunks]
    chunks = list(dict.fromkeys(chunk for chunk in chunks if any(char.isalpha() for char in chunk)))
    eligibility = re.compile(r'diplom|student|bachelor|master|certifik|patent|licenc|përvoj|pervoj|\d+\s*vjet|gjuh|anglisht|gjermanisht', re.I)
    ranked = sorted(enumerate(chunks), key=lambda entry: (not eligibility.search(entry[1]), entry[0]))[:limit]
    selected = []
    for index, chunk in ranked:
        chunk = re.sub(r'\s*\((?:preferohet|avantazh)\)?$', '', chunk, flags=re.I) or chunk
        words = chunk.split()
        line_budget = min(15, word_budget)
        excerpt = ' '.join(words[:line_budget])
        if len(words) > line_budget:
            excerpt = excerpt.split(' (', 1)[0] + '…'
        selected.append((index, excerpt))
        word_budget -= min(len(words), line_budget)
        if word_budget <= 0:
            break
    return [chunk for _, chunk in sorted(selected)]


def choose_jobs(jobs, now, previous=()):
    selected = {}
    retained = {}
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
            internship = bool(re.search(r'praktik|\bintern|student|junior', title, re.IGNORECASE))
            if not internship and category not in STUDENT_CATEGORIES:
                continue
            score = (internship, published)
            item = {'slug':slug, 'title':title, 'company':company, 'city':city,
                    'published':published.date().isoformat(), 'deadline':deadline.isoformat(), 'sector':category,
                    'image':story_image(' '.join(row.get(key) or '' for key in ('description', 'role_overview', 'responsibilities')),
                                        'https://superpuna.rks-gov.net', STORY_IMAGE),
                    'requirements':criteria_preview(row.get('requirements'), 4, 32),
                    'qualifications':criteria_preview(row.get('preferred_qualifications'), 2, 20)}
            if slug in previous:
                retained[slug] = item
            if category not in selected or score > selected[category][0]:
                selected[category] = (score, item)
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    ranked = sorted(selected.values(), key=lambda entry: entry[0], reverse=True)
    newest = {item['slug']:item for _, item in ranked[:3]}
    return list({**newest, **retained}.values())


def fetch_jobs():
    for url in (LISTING, LISTING + '?page=2'):
        request = Request(url, headers={'User-Agent':'FakultetiOnline/1.0 (public job stories)'})
        with urlopen(request, timeout=15) as response:
            if response.geturl().split('?', 1)[0] != LISTING:
                raise ValueError('Unexpected Superpuna redirect')
            yield from parse_jobs(response.read(2_000_000).decode('utf-8'))


def verify_detail(job, now):
    url = f"{LISTING}/job-post/{job['slug']}"
    request = Request(url, headers={'User-Agent':'FakultetiOnline/1.0 (public job stories)'})
    try:
        with urlopen(request, timeout=8) as response:
            if response.geturl() != url:
                return job
            page = response.read(2_000_000).decode('utf-8')
        parser = ListingPage('JobSeeker/Jobs/Single')
        parser.feed(page)
        row = parser.page['props']['job']
        if row['slug'] != job['slug']:
            return job
        deadline = local_time(row['expired_at'])
        if row['deleted_at'] or deadline <= now or int(row['num_vacancies']) <= 0:
            return None
        return {**job, 'deadline':deadline.isoformat(),
                'requirements':criteria_preview(row.get('requirements'), 4, 32),
                'qualifications':criteria_preview(row.get('preferred_qualifications'), 2, 20),
                'image':story_image(row.get('description') or '', 'https://superpuna.rks-gov.net', STORY_IMAGE, page) or job.get('image', '')}
    except HTTPError as error:
        return None if error.code in (404, 410) else job
    except (URLError, TimeoutError, ValueError, TypeError, KeyError):
        return job


def listed_closed(row, now):
    try:
        return bool(row['deleted_at']) or local_time(row['expired_at']) <= now or int(row['num_vacancies']) <= int(row['active_work_relationships_count'])
    except (KeyError, TypeError, ValueError):
        return False


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    cli.add_argument('--source', type=Path, help='Use a locally captured public listing for verification')
    cli.add_argument('--previous', type=Path)
    args = cli.parse_args()
    rows = parse_jobs(args.source.read_text(encoding='utf-8')) if args.source else list(fetch_jobs())
    now = datetime.now(timezone.utc)
    previous = active_previous(args.previous, now)
    jobs = choose_jobs(rows, now, previous)
    if not args.source:
        published = {job['slug'] for job in jobs}
        # A job can fall off the first listing pages while applications are still open.
        listed = {row.get('slug'):row for row in rows}
        missing = [job for slug, job in previous.items() if slug not in published and not listed_closed(listed.get(slug, {}), now)]
        with ThreadPoolExecutor(max_workers=6) as workers:
            checked = workers.map(lambda job:verify_detail(job, now), [*jobs, *missing])
            jobs = [job for job in checked if job is not None]
    result = {'version':2, 'checkedAt':now.replace(microsecond=0).isoformat(), 'jobs':jobs}
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Verified {len(result['jobs'])} Superpuna listings")


if __name__ == '__main__':
    main()
