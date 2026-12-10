from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from html.parser import HTMLParser
from io import BytesIO
import json
import os
import re
from threading import local
from unicodedata import combining, normalize
from urllib.error import URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


EXTENSIONS = r'(?:pdf|avif|webp|png|jpe?g)'
KOSOVAJOB_FILES = re.compile(rf'https://(?:cdn\.|www\.)?kosovajob\.com/admin/uploads/(?:[a-z0-9_-]+/)*[a-z0-9_.-]+\.{EXTENSIONS}', re.I)
KOSOVAJOB_STORAGE = '2f66dad45f7ad23c886ccf422eecada7.eu.r2.cloudflarestorage.com'
SUPERPUNA_FILES = re.compile(rf'https://(?:superpuna|epunesimi)\.rks-gov\.net/(?:storage|uploads)/(?:[a-z0-9_-]+/)*[a-z0-9_.-]+\.{EXTENSIONS}', re.I)
MAX_FILE_BYTES = 18_000_000
MAX_PDF_PAGES = 24
BULLET = re.compile(r'^\s*(?:(?:[•▪◦●▸✓✔*+·«»–—@©>-]\s*)+|\d{1,2}[.)]\s+|[eovQ0]\s+(?=[A-ZÇË]))')
REQUIRED = re.compile(r'^(?:kualifikim(?:i|it|et)(?:\b.*)?|kerkesat(?:\b.*)?|kriteret(?:\b.*)?|(?:kushtet (?:e|per)|(?:opsti )?formalni uslovi)\b.*|aftesite (?:e )?kerkuara\b.*|(?:cfare|cka|ke) (?:po )?kerkojme|cfare presim(?: nga ju)?|ne presim dike|kush mund te aplikoje|kandidati ideal|profili(?: juaj| i kandidatit)|requirements(?:\b.*)?|qualifications(?:\b.*)?|(?:your|candidate) profile|what (?:we expect|you bring|we are looking for)(?:\b.*)?|must[ -]haves?|anforderungen(?:\b.*)?|dein profil|das bringst du mit|potrebne kvalifikacije|uslovi(?:\b.*)?)$')
PREFERRED = re.compile(r'^(?:perparesi(?:te)?(?: shtese)?|kualifikimet e preferuara|avantazh(?:et)?|(?:desired|preferred) (?:skills|qualifications|experience)|nice[ -]to[ -]haves?|optional qualifications|von vorteil|wunschenswert|das rundet dein profil ab|pozeljne kvalifikacije)$')
OTHER = re.compile(r'^(?:detyrat|pergjegjesite?|pershkrimi|(?:ne )?ofrojme|(?:cfare|cka) ofrojme|perfitimet|dokumentacioni|dokumentet|aplikimi|aplikacioni|aplikacionet|formulari|procedura|gjate aplikimit|si te aplik\w*|menyra e aplikimit|afati(?: i fundit)?|sheno|kontakti|paga|lokacioni|job description|(?:key )?responsibilities|duties|what we offer|benefits|how to apply|application process|deine aufgaben|wir bieten|bewerbung|opis posla|nacin prijave)\b')
PREFERENCE_LINE = re.compile(r'\b(?:(?:eshte|perben) perpar(?:e)?si|konsiderohet (?:si )?(?:perparesi|avantazh)|preferohet|(?:is|would be) (?:a plus|preferred)|von vorteil|pozeljno)\b|^(?:perparesi (?:kane|do te)|e preferuar)', re.I)
PREFERENCE_NOTE = re.compile(r'\s*\(\s*(p[eë]rpar[eë]?si|avantazh|preferred)([^()]*)\)[.:;]?$', re.I)
INLINE_PREFERENCE = re.compile(r'[,;]\s+(?=(?:preferohet|preferably)\b)', re.I)
QUALIFICATION_LINE = re.compile(r'^(?:(?:te kete|te jete|duhet te|te pergjegjshem|te perkushtuar)\b|(?:minimum(?:i)?|se paku)\b.*\b(?:vite|vjet|years|jahre)\b|(?:me (?:nje )?)?(?:diplome|diploma|bachelor|master|certifikim|patente|pervoje|pervoja paraprake|njohuri te|aftesi(?:te)? (?:te|per|nder|e mira)|disipline ne)\b|(?:fluency|proficiency) in\b)')
OCR_LIST_MARK = re.compile(r'^(?:[a-z]{1,2}|\d)\s+(?=(?:T[eë] (?:ket[eë]|jet[eë])|Aft[eë]si|Disiplin[eë])\b)')
CONTACT = re.compile(r'^(?:per te aplikuar|per aplikim|apliko(?:ni)?|dergoni|send your|apply now|please apply|hr@|https?://|www\.|\+\d)|\b(?:freuen uns auf deine bewerbung|[\w.+-]+@[\w.-]+\.[a-z]{2,})\b', re.I)
PAGE_FOOTER = re.compile(r'\b(?:page|faqja|seite)\s+\d+\s+(?:of|nga|von)\s+\d+\b')
ADJACENT_COLUMNS = re.compile(r'^pergjegjesite? .*\bkualifikim(?:i|it|et)\b')
APPLICATION_FORM = re.compile(r'\b(?:formular(?:i)? (?:per punesim|i aplikimit)|aplikacioni formular za zaposlenje|kerkesa per punesim|zahtev za zaposlenje|job application form)\b')
OCR = local()


class AttachmentLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == 'img':
            self.links.append(attributes.get('data-src') or attributes.get('src'))
        elif tag in ('a', 'iframe', 'embed', 'object', 'source'):
            self.links.extend(attributes.get(name) for name in ('href', 'src', 'data'))


def attachment_urls(markup, origin, allowed, image=''):
    content = AttachmentLinks()
    content.feed(markup)
    urls = {}
    for value in [*content.links, image]:
        if value:
            try:
                url = urljoin(origin + '/', value.strip())
                if allowed.fullmatch(url):
                    urls[url] = None
            except ValueError:
                continue
    return list(urls)


def normalized(value):
    return ''.join(char for char in normalize('NFKD', value.casefold()) if not combining(char))


def criteria_from_text(pages):
    groups = {'requirements':[], 'qualifications':[]}
    section = None
    previous_group = None
    other_section = False
    for page in pages:
        for raw in re.sub(r'\s+[•▪●]\s+', '\n• ', page).splitlines():
            bullet = bool(BULLET.match(raw))
            value = ' '.join(BULLET.sub('', raw).split())
            if OCR_LIST_MARK.match(value):
                value = OCR_LIST_MARK.sub('', value)
                bullet = True
            if not value:
                continue
            heading, colon, inline = value.partition(':')
            label = normalized(heading.strip(' .–—-!?|()[]'))
            if PAGE_FOOTER.search(label):
                continue
            if ADJACENT_COLUMNS.search(label):
                section = previous_group = None
                other_section = False
                continue
            if OTHER.match(label) or CONTACT.search(normalized(value)):
                section = previous_group = None
                other_section = True
                continue
            if len(label) <= 95 and (PREFERRED.fullmatch(label) or REQUIRED.fullmatch(label)):
                section = 'qualifications' if PREFERRED.fullmatch(label) else 'requirements'
                previous_group = None
                other_section = False
                if not colon or not inline.strip():
                    continue
                value = inline.strip()
            normalized_value = normalized(value)
            note = PREFERENCE_NOTE.search(value)
            if note and not other_section:
                if note[2].strip() and section != 'qualifications':
                    groups['requirements'].append(value[:note.start()].rstrip(' .;'))
                groups['qualifications'].append(value)
                previous_group = 'qualifications'
                continue
            preference_split = INLINE_PREFERENCE.split(value, maxsplit=1)
            if len(preference_split) == 2 and section == 'requirements':
                groups['requirements'].append(preference_split[0])
                value = preference_split[1]
                normalized_value = normalized(value)
            group = 'qualifications' if not other_section and PREFERENCE_LINE.search(normalized_value) else section
            if group is None and not other_section and QUALIFICATION_LINE.match(normalized_value):
                group = 'requirements'
            if group is None and previous_group and not bullet and value[0].islower():
                group = previous_group
            if group and 4 <= len(value) <= 1000 and any(char.isalpha() for char in value):
                items = groups[group]
                if items and not bullet and group == previous_group and (value[0].islower() or items[-1].endswith('-')):
                    joiner = '' if items[-1].endswith('-') else ' '
                    items[-1] = items[-1].removesuffix('-') + joiner + value
                elif not re.fullmatch(r'[\d /.-]+', value):
                    items.append(value)
            previous_group = group
    return {key:list(dict.fromkeys(items)) for key, items in groups.items()}


class AttachmentRedirects(HTTPRedirectHandler):
    def __init__(self, allowed):
        self.allowed = allowed

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        destination = urlsplit(newurl)
        public_file = urlsplit(req.full_url)
        same_kosovajob_file = (KOSOVAJOB_FILES.fullmatch(req.full_url) and destination.scheme == 'https'
                              and destination.netloc == KOSOVAJOB_STORAGE
                              and destination.path == '/kosovajob-files' + public_file.path)
        if not (self.allowed.fullmatch(newurl) or same_kosovajob_file):
            raise ValueError('Unexpected attachment redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_attachment(url, allowed):
    if not allowed.fullmatch(url):
        raise ValueError('Unexpected attachment URL')
    request = Request(url, headers={'User-Agent':'FakultetiOnline/1.0 (public job stories)'})
    with build_opener(AttachmentRedirects(allowed)).open(request, timeout=12) as response:
        data = response.read(MAX_FILE_BYTES + 1)
    if not data or len(data) > MAX_FILE_BYTES:
        raise ValueError('Invalid attachment size')
    return data


def ocr_image(image):
    from PIL import ImageOps
    from tesserocr import PSM, PyTessBaseAPI

    if not hasattr(OCR, 'engine'):
        OCR.engine = PyTessBaseAPI(
            path=os.environ.get('JOB_OCR_TESSDATA', '/usr/share/tesseract-ocr/5/tessdata'),
            lang='sqi+eng+deu+srp_latn', psm=PSM.AUTO)
    image = ImageOps.exif_transpose(image).convert('RGB')
    if min(image.size) < 300:
        return ''
    if image.width < 1100 and image.height < 2500:
        image = image.resize(tuple(dimension * 2 for dimension in image.size))
    image.thumbnail((2400, 5200))
    engine = OCR.engine
    engine.SetPageSegMode(PSM.AUTO)
    engine.SetImage(image)
    text = engine.GetUTF8Text().strip()
    if engine.MeanTextConf() < 50 or len(text) < 50:
        engine.SetPageSegMode(PSM.SPARSE_TEXT)
        engine.SetImage(image)
        alternative = engine.GetUTF8Text().strip()
        if engine.MeanTextConf() >= 50 and len(alternative) > len(text):
            text = alternative
    engine.Clear()
    return text


def read_attachment(url, allowed):
    from PIL import Image

    data = fetch_attachment(url, allowed)
    if urlsplit(url).path.lower().endswith('.pdf'):
        import pymupdf

        with pymupdf.open(stream=data, filetype='pdf') as document:
            if document.needs_pass or document.page_count > MAX_PDF_PAGES:
                raise ValueError('Cannot read this PDF')
            pages = []
            for page in document:
                text = page.get_text(sort=True)
                letters = sum(char.isalpha() for char in text)
                large_image = any(pymupdf.Rect(image['bbox']).get_area() > page.rect.get_area() * .6
                                  for image in page.get_image_info()) if letters < 500 else False
                if letters < 120 or large_image:
                    scale = min(3, 2650 / max(page.rect.width, page.rect.height))
                    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
                    scanned = ocr_image(Image.frombytes('RGB', (pixmap.width, pixmap.height), pixmap.samples))
                    if sum(char.isalpha() for char in scanned) > letters:
                        text = scanned
                if not pages and APPLICATION_FORM.search(normalized(' '.join(text.split())[:500])):
                    return []
                pages.append(text)
            return pages
    try:
        with Image.open(BytesIO(data)) as image:
            if image.width * image.height > 32_000_000:
                raise ValueError('Attachment image is too large')
            return [ocr_image(image)]
    except Image.DecompressionBombError as error:
        raise ValueError('Attachment image is too large') from error


def enrich_job(job, previous, now, allowed):
    urls = job.pop('attachmentUrls', [])
    if not urls:
        return job
    cached = previous.get('attachmentCriteria', {})
    cutoff = int((now - timedelta(days=7)).timestamp())
    same_attachments = cached.get('urls') == urls
    result = cached if same_attachments and cached.get('checkedAt', 0) >= cutoff else None
    if result is None:
        pages = []
        completed = True
        for url in urls:
            try:
                pages.extend(read_attachment(url, allowed))
            except (URLError, OSError, TimeoutError, ValueError, RuntimeError, ImportError) as error:
                print(f"Attachment read failed for {job['slug']}: {type(error).__name__}", flush=True)
                completed = False
        result = {**criteria_from_text(pages), 'urls':urls, 'checkedAt':int(now.timestamp()) if completed else 0}
        if not completed and same_attachments:
            for key in ('requirements', 'qualifications'):
                result[key] = result[key] or cached.get(key, [])
    for key in ('requirements', 'qualifications'):
        unique = {}
        for item in job[key] + result[key]:
            unique.setdefault(normalized(item).rstrip(' .;'), item)
        job[key] = list(unique.values())
    job['attachmentCriteria'] = result
    job['criteriaInAttachment'] = not (job['requirements'] or job['qualifications'])
    return job


def enrich_jobs(jobs, previous, now, allowed, attachment_cache=None):
    jobs_with_attachments = [job for job in jobs if job.get('attachmentUrls')]
    bundled = {job['slug']:job for job in json.loads(attachment_cache.read_text(encoding='utf-8'))['jobs']} if attachment_cache else {}

    def enrich(job):
        candidates = (previous.get(job['slug'], {}), bundled.get(job['slug'], {}))
        matching = [item for item in candidates if item.get('attachmentCriteria', {}).get('urls') == job['attachmentUrls']]
        cached = max(matching, key=lambda item: item['attachmentCriteria'].get('checkedAt', 0), default={})
        return enrich_job(job, cached, now, allowed)

    with ThreadPoolExecutor(max_workers=min(6, os.cpu_count() or 1)) as workers:
        list(workers.map(enrich, jobs_with_attachments))
    extracted = sum(bool(job['attachmentCriteria']['requirements'] or job['attachmentCriteria']['qualifications'])
                    for job in jobs_with_attachments)
    print(f'Extracted attachment criteria for {extracted}/{len(jobs_with_attachments)} job listings', flush=True)
    return jobs
