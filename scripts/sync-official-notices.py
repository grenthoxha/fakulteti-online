"""Collect public student notices, preserving the previous source on a temporary outage."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import sys
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from zoneinfo import ZoneInfo

UTC = timezone.utc
KOSOVO = ZoneInfo("Europe/Belgrade")
MAX_BYTES = 2_000_000
SOURCES = ("mash", "qs", "kgu-jobs", "kgu-training")
STUDENT_TOPICS = re.compile(
    r"burs|student|universitet|arsimi[n]? [eië] lart|erasmus|mobilitet|studime |shkenc[oë]|doktorat|hulumtim|stem|praktik|departament|fakultet", re.I
)
MONTHS = ("janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor")
DATE = re.compile(
    rf"(?<!\d)(?P<day>\d{{1,2}})(?:[./-]\s*(?P<number>\d{{1,2}})[./-]\s*(?P<year>\d{{4}})"
    rf"|\s+(?P<month>{'|'.join((*MONTHS, 'nentor'))})\b(?:\s+(?P<named_year>\d{{4}}))?)"
    r"(?!\d)(?:\s*,?\s*(?:n[ëe]\s+)?or[ëae]n?\s*(?P<hour>\d{1,2})[:.](?P<minute>\d{2}))?",
    re.I,
)
CLOSING = re.compile(r"\b(?:deri(?:\s+m[ëe])?|p[ëe]rfund(?:on|oj[ëe])|mbyll(?:et|[ëe]))"
                     r"\s*(?:m[ëe]\s+)?(?:dat[ëe]n?\s*)?[:–-]?\s*$", re.I)
DEADLINE_LABEL = re.compile(r"\bafat(?:i|in)\b", re.I)
APPLICATION = re.compile(r"\b(?:aplikim|aplikon|aplikojn|konkurrim|dor[ëe]zimit|regjistrim|ankes)", re.I)
OTHER_DATE = re.compile(r"\b(?:rezultat|shpall(?:et|en)|publik(?:uar|ohen)|pezullim|anulim)", re.I)


class MashPostContent(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "div":
            if self.depth or "elementor-widget-theme-post-content" in dict(attrs).get("class", "").split():
                self.depth += 1
        elif self.depth and tag in {"p", "li", "br", "h2", "h3", "tr"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag == "div" and self.depth:
            self.depth -= 1
            self.parts.append("\n")

    def handle_data(self, data):
        if self.depth:
            self.parts.append(data)


def deadline_fields(text, published):
    published = published.astimezone(KOSOVO)
    candidates = {}
    for sentence in re.split(r"[\n!?;]+|(?<!\d)\.\s+|\.\s+(?=[A-ZËÇ])", text):
        sentence = " ".join(sentence.split())
        for match in DATE.finditer(sentence):
            prefix = sentence[:match.start()]
            if OTHER_DATE.search(prefix):
                continue
            explicit = DEADLINE_LABEL.search(prefix)
            application = APPLICATION.search(prefix)
            if CLOSING.search(prefix) and (explicit or application):
                priority = 2 if application else 1
            elif explicit and re.search(r"\b(?:fundit|[ëe]sht[ëe])\s*(?:m[ëe]\s+)?(?:dat[ëe]n?\s*)?[:–-]?\s*$|:\s*$", prefix, re.I):
                priority = 2 if application else 1
            else:
                continue
            month = int(match["number"]) if match["number"] else MONTHS.index(match["month"].lower().replace("nentor", "nëntor")) + 1
            year = match["year"] or match["named_year"]
            year = int(year) if year else published.year + int(published.month == 12 and month == 1)
            try:
                clock = time(int(match["hour"]), int(match["minute"])) if match["hour"] is not None else time.max
                ending = datetime.combine(datetime(year, month, int(match["day"])).date(), clock, KOSOVO)
            except ValueError:
                continue
            if ending >= published:
                candidates[ending] = max(priority, candidates.get(ending, 0))
    if not candidates:
        return {}
    strongest = max(candidates.values())
    dates = [ending for ending, priority in candidates.items() if priority == strongest]
    if len(dates) != 1:
        return {}
    ending = dates[0]
    fields = {"deadline": ending.isoformat(timespec="milliseconds")}
    if ending.time() != time.max:
        fields["deadlineHasTime"] = True
    return fields

def clean(value, maximum):
    text = unescape(re.sub(r"<[^>]*>", " ", value or ""))
    text = " ".join(text.split())
    return text[:maximum].strip()

def public_url(value, host, route):
    url = urlsplit(value or "")
    return value if url.scheme == "https" and url.netloc == host and not (url.query or url.fragment) and re.fullmatch(route, url.path) else ""

def entry(source, title, link, published, category, **extra):
    return dict(id=f"{source}_{sha256(link.encode()).hexdigest()[:20]}", title=title,
                url=link, published=published.isoformat(), category=category, **extra)

def mash_entries(html):
    for card in re.split(r'<div class="ItemsFilter-item[^"]*">', html)[1:]:
        url = re.search(r'<a href="([^"]+)"', card)
        title = re.search(r'class="(?:news|doc)-title"[^>]*>(.*?)</div>', card, re.S)
        date = re.search(r'class="(?:news-date|doc-data)"[^>]*>\s*(\d\d/\d\d/\d{4})', card)
        if not (url and title and date):
            continue
        link = public_url(url[1], "mash.rks-gov.net", r"/(?:news|alldocuments)/[a-z0-9-]+/?")
        name = clean(title[1], 230)
        if not (link and name and STUDENT_TOPICS.search(name)):
            continue
        image = re.search(r'data-lazy-src="([^"]+)"', card)
        thumbnail = public_url(image[1], "mash.rks-gov.net", r"/wp-content/uploads/[\w./%-]+\.(?:png|jpe?g|webp|avif)") if image else ""
        published = datetime.strptime(date[1], "%d/%m/%Y").replace(tzinfo=UTC)
        yield entry("mash", name, link, published, "Njoftim nga MAShTI", image=thumbnail)

def qs_entries(xml):
    for post in ElementTree.fromstring(xml).findall("./channel/item"):
        if not {"Njoftime", "Konkurse"} & {node.text for node in post.findall("category")}:
            continue
        title = clean(post.findtext("title"), 230)
        link = public_url(post.findtext("link"), "qs.rks-gov.net", r"/\d{4}/\d\d/\d\d/[\w%-]+/?")
        published = parsedate_to_datetime(post.findtext("pubDate", ""))
        if not (title and link):
            continue
        description = post.findtext("description", "")
        summary = clean(description, 180).split(" [", 1)[0]
        if title.casefold() == "njoftim" and "lirim nga pagesa" in summary.casefold():
            title = "Aplikimi për lirim nga pagesa e konviktit"
        body = post.findtext("{http://purl.org/rss/1.0/modules/content/}encoded") or description
        body = unescape(re.sub(r"<[^>]*>", " ", re.sub(r"</(?:p|li|tr)>|<br\s*/?>", "\n", body, flags=re.I)))
        yield entry("qs", title, link, published, "Njoftim nga Qendra e Studentëve",
                    **deadline_fields(body, published))

def kgu_entries(data, section):
    key, route, category = ("jobPostings", "jobs", "Punë praktike") if section == "kgu-jobs" else ("trainings", "trainings", "Trajnim")
    if data.get("success") is not True:
        raise ValueError("K-GenU did not return an active list")
    for post in data["data"][key]["docs"]:
        identifier = post.get("_id", "")
        if not re.fullmatch(r"[a-f0-9]{24}", identifier) or post.get("isDeleted") or not post.get("isActive"):
            continue
        title = clean(post.get("title") or post.get("name"), 230)
        if not title:
            continue
        published = datetime.fromisoformat(post["createdAt"])
        deadline = datetime.fromisoformat(post["deadline"])
        company = clean((post.get("business") or {}).get("businessName"), 100)
        if "@" in company or re.search(r"\d{7}", re.sub(r"\D", "", company)):
            company = ""
        yield entry("kgu", title, f"https://kosovogenu.com/{route}/{identifier}", published, category,
                    summary=company, deadline=deadline.isoformat())

def fetch_public(url):
    request = Request(url, headers={"User-Agent": "FakultetiOnline/1.0 public student announcements"})
    with urlopen(request, timeout=12) as response:
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError("Source response exceeded the size limit")
        return body.decode("utf-8")

def collect(source, fetch=fetch_public, previous=()):
    if source == "mash":
        news = list(mash_entries(fetch("https://mash.rks-gov.net/lajme/")))
        if not news:
            raise ValueError("MAShTI layout changed")
        calls = list(mash_entries(fetch("https://mash.rks-gov.net/thirrje/")))
        unique = {item["id"]: item for item in calls + news}
        recent = sorted(unique.values(), key=lambda item: item["published"], reverse=True)[:24]
        old = {item["id"]: item for item in previous}

        def with_deadline(item):
            article = MashPostContent()
            try:
                article.feed(fetch(item["url"]))
                if any(article.parts):
                    return {**item, **deadline_fields("".join(article.parts), datetime.fromisoformat(item["published"]))}
            except (OSError, ValueError):
                pass
            prior = old.get(item["id"], {})
            return {**item, **{key: prior[key] for key in ("deadline", "deadlineHasTime") if key in prior}}

        with ThreadPoolExecutor(max_workers=4) as pool:
            return list(pool.map(with_deadline, recent))
    if source == "qs":
        return list(qs_entries(fetch("https://qs.rks-gov.net/feed/")))
    route = "jobs" if source == "kgu-jobs" else "trainings"
    filters = {"page": 1, "limit": 16, "pagination": "true", "createdSort": "desc",
               f"incoming{route.capitalize()}": 1}
    return list(kgu_entries(json.loads(fetch("https://kosovogenu.com/api/" + route + "?" + urlencode(filters))), source))

def current(items, now):
    entries = {}
    for item in items:
        starts = datetime.fromisoformat(item["published"])
        ends = datetime.fromisoformat(item["deadline"]) if item.get("deadline") else starts + timedelta(days=7)
        if starts <= now < ends:
            entries.setdefault(item["id"], item)
    return sorted(entries.values(), key=lambda item: datetime.fromisoformat(item["published"]), reverse=True)[:12]

def main(output, previous):
    old = json.loads(previous.read_text(encoding="utf-8")) if previous and previous.is_file() else {}
    snapshot = {}
    now = datetime.now(UTC)
    for source in SOURCES:
        previous_items = old.get("sources", {}).get(source, [])
        try:
            snapshot[source] = current(collect(source, previous=previous_items), now)
            print(f"{source}: {len(snapshot[source])} current notices")
        except (OSError, ValueError, TypeError, KeyError, ElementTree.ParseError) as error:
            snapshot[source] = current(previous_items, now)
            print(f"{source}: source unavailable ({type(error).__name__}), kept {len(snapshot[source])} current notices")
    output.write_text(json.dumps({"version": 1, "sources": snapshot}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else None)
