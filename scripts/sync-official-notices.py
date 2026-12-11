"""Collect public student notices, preserving the previous source on a temporary outage."""
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from html import unescape
from pathlib import Path
import json
import re
import sys
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

UTC = timezone.utc
MAX_BYTES = 2_000_000
SOURCES = ("mash", "qs", "kgu-jobs", "kgu-training")
STUDENT_TOPICS = re.compile(
    r"burs|student|universitet|arsimi[n]? [eië] lart|erasmus|mobilitet|studime |shkenc[oë]|doktorat|hulumtim|stem|praktik|departament|fakultet", re.I
)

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
        summary = clean(post.findtext("description"), 180).split(" [", 1)[0]
        if title.casefold() == "njoftim" and "lirim nga pagesa" in summary.casefold():
            title = "Aplikimi për lirim nga pagesa e konviktit"
        # Prefer the source link for full notices, which can include student records.
        yield entry("qs", title, link, published, "Njoftim nga Qendra e Studentëve")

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

def collect(source, fetch=fetch_public):
    if source == "mash":
        news = list(mash_entries(fetch("https://mash.rks-gov.net/lajme/")))
        if not news:
            raise ValueError("MAShTI layout changed")
        return news + list(mash_entries(fetch("https://mash.rks-gov.net/thirrje/")))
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
        try:
            snapshot[source] = current(collect(source), now)
            print(f"{source}: {len(snapshot[source])} current notices")
        except (OSError, ValueError, TypeError, KeyError, ElementTree.ParseError) as error:
            snapshot[source] = current(old.get("sources", {}).get(source, []), now)
            print(f"{source}: source unavailable ({type(error).__name__}), kept {len(snapshot[source])} current notices")
    output.write_text(json.dumps({"version": 1, "sources": snapshot}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else None)
