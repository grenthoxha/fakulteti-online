import argparse
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


LISTING = 'https://superpuna.rks-gov.net/job-seeker'
KOSOVO = ZoneInfo('Europe/Belgrade')
STUDENT_CATEGORIES = {'administration', 'education', 'finance', 'information_technology', 'juridical', 'management', 'marketing'}


class ListingPage(HTMLParser):
    page = None

    def handle_starttag(self, tag, attrs):
        if tag == 'div':
            payload = dict(attrs).get('data-page')
            if payload:
                page = json.loads(payload)
                if page.get('component') == 'JobSeeker/Index':
                    self.page = page


def parse_jobs(html):
    parser = ListingPage()
    parser.feed(html)
    if parser.page is None:
        raise ValueError('Superpuna did not return a public job listing')
    jobs = parser.page['props']['jobs']['data']
    if not isinstance(jobs, list):
        raise ValueError('Unexpected job listing format')
    return jobs


def local_time(value):
    return datetime.strptime(value, '%Y-%m-%d %H:%M:%S').replace(tzinfo=KOSOVO)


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
            internship = bool(re.search(r'praktik|\bintern|student|junior', title, re.IGNORECASE))
            if not internship and category not in STUDENT_CATEGORIES:
                continue
            score = (internship, published)
            item = {'slug':slug, 'title':title, 'company':company, 'city':city,
                    'published':published.date().isoformat(), 'deadline':deadline.isoformat()}
            if category not in selected or score > selected[category][0]:
                selected[category] = (score, item)
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    ranked = sorted(selected.values(), key=lambda entry: entry[0], reverse=True)
    return [item for _, item in ranked[:3]]


def fetch_jobs():
    for url in (LISTING, LISTING + '?page=2'):
        request = Request(url, headers={'User-Agent':'FakultetiOnline/1.0 (public job stories)'})
        with urlopen(request, timeout=15) as response:
            if response.geturl().split('?', 1)[0] != LISTING:
                raise ValueError('Unexpected Superpuna redirect')
            yield from parse_jobs(response.read(2_000_000).decode('utf-8'))


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    cli.add_argument('--source', type=Path, help='Use a locally captured public listing for verification')
    args = cli.parse_args()
    rows = parse_jobs(args.source.read_text(encoding='utf-8')) if args.source else fetch_jobs()
    now = datetime.now(timezone.utc)
    result = {'checkedAt':now.replace(microsecond=0).isoformat(), 'jobs':choose_jobs(rows, now)}
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Verified {len(result['jobs'])} Superpuna listings")


if __name__ == '__main__':
    main()
