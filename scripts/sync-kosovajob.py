import argparse
from datetime import datetime, time, timezone
from html import unescape
import json
from pathlib import Path
import re
from unicodedata import normalize
from urllib.error import URLError
from urllib.request import Request, urlopen

from importlib import import_module


shared = import_module('sync-superpuna')
ORIGIN = 'https://kosovajob.com'
DETAIL_URL = r'https://(?:www\.)?kosovajob\.com/(?:[a-z0-9-]+/)?[a-z0-9-]+/?'
LOGO_URL = r'https://cdn\.kosovajob\.com/admin/companyLogos/[\w.-]+\.(?:png|jpe?g|webp)'
ROLE = re.compile(r'praktikant|internship|\bintern\b|\bpraktik[ëe]\b|\bjunior\b|entry[ -]level|asistent|assistant', re.I)
PREFERRED = re.compile(r'prefer|perpares|avantazh|nice to have|desirable|\ba plus\b')
REQUIRED_SQ = re.compile(r'kualifikim|kerkes|kriter|nevojitet.{0,35}aplik|profili? i kandidat')
REQUIRED_EN = re.compile(r'requirements|qualifications|ideal candidate|looking for|what you bring|must have|required|your profile')
ELIGIBILITY = re.compile(r'diplom|bachelor|master|license|patent|përvoj|experience|gjuh|english|german|french|student', re.I)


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


def candidates(html, now):
    cards = re.split(r'<div\s+class="jobListCnts\b[^"]*"\s+jobID="(\d+)"[^>]*>', html, flags=re.I)
    if len(cards) < 3:
        raise ValueError('KosovaJob listing format changed')
    jobs = {}
    for job_id, card in zip(cards[1::2], cards[2::2]):
        url = re.search(r'<a class="kj-jc__hit" href="([^"]+)"', card)
        title = re.search(r'<div class="jobListTitle\b[^"]*" date="([^"]+)">(.*?)</div>', card, flags=re.S)
        city = re.search(r'<span class="jobListCity\b[^>]*>.*?</svg>\s*<span>(.*?)</span>', card, flags=re.S)
        if not (url and title and city and re.fullmatch(DETAIL_URL, url[1])):
            continue
        label = plain(title[2])
        role = ROLE.search(label)
        if not role or len(label) > 115 or ',' in label:
            continue
        try:
            deadline = shared.local_time(title[1])
        except ValueError:
            continue
        if deadline <= now:
            continue
        thumbnail = re.search(r'data-background-image="([^"]+)"', card)
        jobs[job_id] = (role[0].lower().startswith(('praktik', 'intern', 'entry', 'junior')), int(job_id),
                        {'slug':job_id, 'title':label, 'city':plain(city[1]), 'url':url[1], 'deadline':deadline,
                         'thumbnail':thumbnail[1] if thumbnail and re.fullmatch(LOGO_URL, thumbnail[1]) else ''})
    return [job for _, _, job in sorted(jobs.values(), key=lambda item: item[:2], reverse=True)]


def criteria(body):
    groups = {'requirements':[], 'qualifications':[]}
    heading = re.compile(r'<h[1-6]\b[^>]*>(.*?)</h[1-6]>|<(?:strong|b)\b[^>]*>(.*?)</(?:strong|b)>', re.I | re.S)
    headings = list(heading.finditer(body))
    labels = [''.join(char for char in normalize('NFKD', plain(match[1] or match[2]).lower())
                      if not '\u0300' <= char <= '\u036f') for match in headings]
    required = REQUIRED_SQ if any(REQUIRED_SQ.search(label) for label in labels) else REQUIRED_EN
    for index, (match, label) in enumerate(zip(headings, labels)):
        group = 'qualifications' if PREFERRED.search(label) else 'requirements' if required.search(label) else None
        if group is None or len(label) > 100:
            continue
        end = headings[index + 1].start() if index + 1 < len(headings) else len(body)
        section = body[match.end():end]
        for item in re.findall(r'<li\b[^>]*>(.*?)</li>', section, flags=re.I | re.S):
            value = plain(item)
            if not value:
                continue
            optional = re.match(r'^preferohet(?:\s+(?:të\s+)?ketë)?\s+|^preferably\s+', value, flags=re.I)
            aside = re.search(r'\(([^()]+?)\s+(?:preferred|preferohet)\)', value, flags=re.I)
            if optional:
                groups['qualifications'].append(value[optional.end():])
            elif group == 'requirements' and aside:
                groups['qualifications'].append(aside[1])
                groups[group].append((value[:aside.start()] + value[aside.end():]).strip(' .'))
            else:
                groups[group].append(value)
        if group == 'requirements' and re.search(r'previous experience is not required|p[eë]rvoj[aë].{0,18}nuk (?:[eë]sht[eë]|k[eë]rkohet)', plain(section), re.I):
            groups[group].insert(0, 'Përvoja e mëparshme nuk kërkohet')
    required_budget = 14 if groups['qualifications'] else 24
    for key, limit, budget in (('requirements', 4, required_budget), ('qualifications', 2, 10)):
        ranked = sorted(groups[key], key=lambda item: not ELIGIBILITY.search(item))
        previews = shared.criteria_preview('\n'.join(ranked), limit, budget)
        groups[key] = [item for item in previews if not item.endswith('…') or len(item.split()) >= 3]
    return groups


def detail(job, html, now):
    company = re.search(r'<div class="listingArea listingAreaTop listingAreaTopComp"[^>]*>\s*Kompania\s*<b[^>]*>(.*?)</b>', html, flags=re.S)
    body = re.search(r'<pre\b[^>]*id="defaultSettingsID"[^>]*>(.*?)</pre>', html, flags=re.I | re.S)
    if not company or not body:
        return None
    deadline = job['deadline']
    # Some renewals keep an earlier application deadline in the employer's text.
    for value in re.findall(r'(?:afati(?:\s+i\s+fundit)?[^\d]{0,55}|application deadline[^\d]{0,25})(\d{1,2}[./]\d{1,2}[./]\d{4})', plain(body[1]), flags=re.I):
        try:
            date = datetime.strptime(value.replace('/', '.'), '%d.%m.%Y').date()
            deadline = min(deadline, datetime.combine(date, time(23, 59), shared.KOSOVO))
        except ValueError:
            continue
    if deadline <= now:
        return None
    groups = criteria(body[1])
    if not any(groups.values()):
        return None
    return {**job, **groups, 'company':plain(company[1]), 'deadline':deadline.isoformat()}


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    now = datetime.now(timezone.utc).replace(microsecond=0)
    jobs = []
    for candidate in candidates(public_page(ORIGIN + '/'), now)[:12]:
        try:
            job = detail(candidate, public_page(candidate['url'], candidate['slug']), now)
        except (URLError, TimeoutError, ValueError):
            continue
        if job:
            jobs.append(job)
            if len(jobs) == 3:
                break
    if not jobs:
        raise ValueError('No active KosovaJob postings with verifiable qualifications')
    args.output.write_text(json.dumps({'checkedAt':now.isoformat(), 'jobs':jobs}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Verified {len(jobs)} KosovaJob listings')


if __name__ == '__main__':
    main()
