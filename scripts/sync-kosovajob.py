import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta, timezone
from html import unescape
import json
from pathlib import Path
import re
from unicodedata import normalize
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from importlib import import_module
from job_attachments import KOSOVAJOB_FILES, attachment_urls, enrich_jobs


shared = import_module('sync-superpuna')
ORIGIN = 'https://kosovajob.com'
DETAIL_URL = r'https://(?:www\.)?kosovajob\.com/(?:[a-z0-9-]+/)?[a-z0-9-]+/?'
LOGO_URL = r'https://cdn\.kosovajob\.com/admin/companyLogos/[\w.-]+\.(?:png|jpe?g|webp)'
STORY_IMAGE = re.compile(r'https://(?:cdn\.|www\.)?kosovajob\.com/admin/uploads/(?:[a-z0-9_-]+/)*[a-z0-9_.-]+\.(?:avif|webp|png|jpe?g)', re.I)
PSYCHOLOGY = re.compile(r'psikolog|psycholog|psikosocial|psychosocial|psikoterap|psychotherap|mental health|sh[ëe]ndet(?:i|it)? mendor', re.I)
TECH = re.compile(r'\b(?:IT|TI|ICT|TIK)[-\s/]|informatik|shkenca kompjuterike|computer science|\bsoftware\b|\bdeveloper\b|devops|sysadmin|\bhelpdesk\b|siguris[ëe] s[ëe] informacionit|cybersecurity|\bdata (?:engineer|scientist|analyst)\b|\bAI engineer\b|machine learning|\bUX[/ ]|rrjete[t]? kab[ëe]?llore', re.I)
NON_JOB = re.compile(r'prokurim|tender|request for (?:offer|quotation|proposal)|(?:ftes[ëe]|thirrje) p[ëe]r ofert|çmim ofert|trajnim [\d1]', re.I)
PREFERRED = re.compile(r'prefer|perpares|avantazh|nice[ -]to[ -]have|desirable|\ba plus\b|von vorteil|wunschenswert')
REQUIRED = re.compile(r'kualifikim|kerkes|kriter|kushtet.{0,24}(?:pozit|punesim)|aftesi.{0,28}kerkuar|profili? i kandidat|requirements|qualifications|ideal candidate|what (?:you bring|we need)|must[ -]have|your profile|dein profil|das bringst du mit|anforderungen|deine qualifikationen|potrebne kvalifikacije|uslovi za')
OTHER_SECTION = re.compile(r'^(?:detyrat|pergjegjesite?|pershkrimi|cfare ofrojme|ofrojme|perfitimet|dokumentet|dokumentacioni|procedura|afati|aplikimi|menyra e aplikimit|shenim|titulli i vendit|pozita|responsibilities|duties|what we offer|our offer|benefits|deine aufgaben|deine benefits|wir bieten|si te aplik\w*|how to apply|application process|bewerbung|dokumentacija|opis posla|nacin prijave)\b')
APPLICATION_LINE = re.compile(r'^(?:per te aplikuar|apliko|aplikacionet|kandidatet e interesuar|formulari|konkursi|vetem kandidatet|to apply|apply now|send your|afati i fundit|prijave|napomena|formalna procena)\b')


def plain(markup):
    return ' '.join(unescape(re.sub(r'<[^>]+>', ' ', markup)).split())


def public_page(url, job_id=None):
    request = Request(url, headers={'User-Agent': 'FakultetiOnline/1.0 (public job stories)'})
    with urlopen(request, timeout=12) as response:
        hosts = (ORIGIN, 'https://www.kosovajob.com')
        allowed = {url, *(host + (f'/jobs?id={job_id}' if job_id else '/') for host in hosts)}
        if response.geturl() not in allowed:
            raise ValueError('Unexpected KosovaJob redirect')
        return response.read(2_000_000).decode('utf-8')


def candidates(html, now, industry=None, closed=None):
    cards = re.split(r'(<div\s+class="jobListCnts\b[^"]*"[^>]*\bjobID="\d+"[^>]*>)', html, flags=re.I)
    if len(cards) < 3 and 'S\'u gjet asnj' not in html:
        raise ValueError('KosovaJob listing format changed')
    jobs = {}
    for tag, card in zip(cards[1::2], cards[2::2]):
        job_id = re.search(r'\bjobID="(\d+)"', tag, flags=re.I)[1]
        url = re.search(r'<a class="kj-jc__hit" href="([^"]+)"', card)
        title = re.search(r'<div class="jobListTitle\b[^>]*>(.*?)</div>', card, flags=re.S)
        city = re.search(r'<span class="jobListCity\b[^>]*>.*?</svg>\s*<span>(.*?)</span>', card, flags=re.S)
        if not (url and title and city and (re.fullmatch(DETAIL_URL, url[1]) or url[1] == f'{ORIGIN}/jobs?id={job_id}')):
            continue
        label = plain(title[1])
        if not label or len(label) > 160 or NON_JOB.search(label):
            continue
        field = 'psychology' if PSYCHOLOGY.search(label) else 'computing' if industry == 15 or TECH.search(label) else ''
        date = re.search(r'\bdate="([^"]+)"', title[0])
        end = re.search(r'\bdata-end="(\d+)"', tag)
        posted = re.search(r'\bdata-ins="(\d+)"', tag)
        try:
            deadline = datetime.fromtimestamp(int(end[1]), shared.KOSOVO) if end else shared.local_time(date[1])
            published = datetime.fromtimestamp(int(posted[1]), timezone.utc).isoformat() if posted else ''
        except (TypeError, ValueError, OverflowError, OSError, IndexError):
            continue
        if deadline <= now:
            if closed is not None:
                closed.add(job_id)
            continue
        thumbnail = re.search(r'data-background-image="([^"]+)"', card)
        jobs[job_id] = {'slug':job_id, 'title':label, 'city':plain(city[1]), 'url':url[1], 'deadline':deadline,
                        'publishedAt':published, 'field':field,
                        'thumbnail':thumbnail[1] if thumbnail and re.fullmatch(LOGO_URL, thumbnail[1]) else ''}
    return jobs


def criteria(body):
    groups = {'requirements':[], 'qualifications':[]}
    blocks = re.compile(r'<(h[1-6]|p|li)\b[^>]*>(.*?)</\1>', re.I | re.S)
    group = None
    for match in blocks.finditer(body):
        tag, markup = match.groups()
        value = plain(markup).strip('\u2060 •–-')
        if not value:
            continue
        label = ''.join(char for char in normalize('NFKD', value.casefold())
                        if not '\u0300' <= char <= '\u036f')
        bold = re.search(r'<(?:strong|b)\b[^>]*>(.*?)</(?:strong|b)>', markup, flags=re.I | re.S)
        heading = tag.lower().startswith('h') or tag.lower() == 'p' and len(label) <= 100 and (
            label.endswith(':') or bold and plain(bold[1]).strip(' •–-') == value)
        if heading and OTHER_SECTION.search(label):
            group = None
            continue
        if heading and (PREFERRED.search(label) or REQUIRED.search(label)):
            group = 'qualifications' if PREFERRED.search(label) else 'requirements'
            continue
        if tag.lower().startswith('h'):
            group = None
        if group is None or heading:
            continue
        for line in re.split(r'<br\s*/?>', markup, flags=re.I):
            value = plain(line).strip('\u2060 •–-')
            line_start = ''.join(char for char in normalize('NFKD', value.casefold()) if not '\u0300' <= char <= '\u036f')
            if not value:
                continue
            if APPLICATION_LINE.search(line_start) or OTHER_SECTION.search(line_start):
                group = None
                break
            optional = re.match(r'^preferohet(?:\s+(?:të\s+)?ketë)?\s+|^preferably\s+', value, flags=re.I)
            aside = re.search(r'\(([^()]+?)\s+(?:preferred|preferohet)\)', value, flags=re.I)
            if optional:
                groups['qualifications'].append(value[optional.end():])
            elif group == 'requirements' and aside:
                groups['qualifications'].append(aside[1])
                groups[group].append((value[:aside.start()] + value[aside.end():]).strip(' .'))
            elif re.search(r'\b(?:e preferueshme|përbën përparësi|is a plus|is preferred|von vorteil)\b', value, re.I):
                groups['qualifications'].append(value)
            else:
                groups[group].append(value)
    return {key:list(dict.fromkeys(value for value in values if 0 < len(value) <= 1000)) for key, values in groups.items()}


def detail(job, html, now):
    company = re.search(r'<div class="listingArea listingAreaTop listingAreaTopComp"[^>]*>\s*Kompania\s*<b[^>]*>(.*?)</b>', html, flags=re.S)
    body = re.search(r'<pre\b[^>]*id="defaultSettingsID"[^>]*>(.*?)</pre>', html, flags=re.I | re.S)
    if re.search(r'>\s*(?:Kjo shpallje (?:ka skaduar|nuk është më aktive|është mbyllur)|Shpallja nuk u gjet)', html, flags=re.I):
        return None
    if not company or not body:
        raise ValueError('KosovaJob detail format changed')
    deadline = job['deadline']
    # Some renewals keep an earlier application deadline in the employer's text.
    for value in re.findall(r'(?:afati(?:\s+i\s+fundit)?[^\d]{0,55}|application deadline[^\d]{0,25})(\d{1,2}[./]\d{1,2}[./]\d{4})', plain(body[1]), flags=re.I):
        try:
            date = datetime.strptime(value.replace('/', '.'), '%d.%m.%Y').date()
            deadline = min(deadline, datetime.combine(date + timedelta(days=1), time(), shared.KOSOVO))
        except ValueError:
            continue
    if deadline <= now:
        return None
    groups = criteria(body[1])
    field = job['field']
    if not field and any(PSYCHOLOGY.search(item) for item in groups['requirements']):
        field = 'psychology'
    if not field and any(TECH.search(item) for item in groups['requirements']):
        field = 'computing'
    image = shared.story_image(body[1], ORIGIN, STORY_IMAGE, html)
    attachments = attachment_urls(body[1], ORIGIN, KOSOVAJOB_FILES, image) if not all(groups.values()) else []
    return {**job, **groups, 'field':field or 'general', 'criteriaInAttachment':bool(attachments and not any(groups.values())),
            'image':image, 'attachmentUrls':attachments,
            'company':plain(company[1]), 'deadline':deadline.isoformat()}


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    cli.add_argument('--previous', type=Path)
    cli.add_argument('--attachment-cache', type=Path)
    args = cli.parse_args()
    now = datetime.now(timezone.utc).replace(microsecond=0)
    closed = set()
    listings = candidates(public_page(ORIGIN + '/'), now, closed=closed)
    for industry in (15, 11, 23):
        for key, job in candidates(public_page(f'{ORIGIN}/?jobIndustry={industry}'), now, industry, closed).items():
            if job['field'] or key not in listings:
                listings[key] = job
    previous = {slug:job for slug, job in shared.active_previous(args.previous, now).items()
                if slug.isdecimal() and isinstance(job.get('url'), str) and
                (re.fullmatch(DETAIL_URL, job['url']) or job['url'] == f'{ORIGIN}/jobs?id={slug}')}
    for slug, job in previous.items():
        if slug not in listings and slug not in closed:
            listings[slug] = {**job, 'deadline':datetime.fromisoformat(job['deadline'])}

    def verify(candidate):
        try:
            return True, detail(candidate, public_page(candidate['url'], candidate['slug']), now)
        except HTTPError as error:
            if error.code in (404, 410):
                return True, None
            return False, previous.get(candidate['slug'])
        except (URLError, TimeoutError, ValueError):
            return False, previous.get(candidate['slug'])

    with ThreadPoolExecutor(max_workers=12) as workers:
        results = list(workers.map(verify, listings.values()))
    if results and not any(ok for ok, _ in results):
        raise ValueError('Could not verify the KosovaJob detail pages')
    jobs = enrich_jobs([job for _, job in results if job], previous, now, KOSOVAJOB_FILES, args.attachment_cache)
    jobs.sort(key=lambda job: (job.get('publishedAt', ''), int(job['slug'])), reverse=True)
    args.output.write_text(json.dumps({'version':2, 'checkedAt':now.isoformat(), 'scope':'all-active', 'jobs':jobs}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Published {len(jobs)} active KosovaJob listings ({sum(not ok for ok, _ in results)} detail checks could not be completed)')


if __name__ == '__main__':
    main()
