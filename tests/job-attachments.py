from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.request import Request

from PIL import Image, ImageDraw, ImageFont
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import job_attachments as source


ORIGIN = 'https://kosovajob.com'
PHOTO = f'{ORIGIN}/admin/uploads/notice.png'
PDF = f'{ORIGIN}/admin/uploads/notice.pdf'
NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)
LINES = '''KUALIFIKIMET E KËRKUARA
- Diplomë universitare në Shkenca Kompjuterike.
- Së paku 3 vite përvojë në zhvillim softueri.
PËRPARËSI
- Njohuri të gjuhës gjermane.
PËRGJEGJËSITË
- Përgatit raporte javore.
SI TË APLIKONI
Dërgoni CV-në dhe dokumentet e aplikimit.'''


def photo_bytes():
    image = Image.new('RGB', (1420, 780), 'white')
    fonts = [Path('C:/Windows/Fonts/arial.ttf'), Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')]
    font = ImageFont.truetype(str(next(path for path in fonts if path.is_file())), 41)
    ImageDraw.Draw(image).multiline_text((75, 55), LINES, fill='black', spacing=17, font=font)
    stream = BytesIO()
    image.save(stream, format='PNG')
    return stream.getvalue()


class AttachmentCriteriaTest(unittest.TestCase):
    def test_accepts_only_provider_files(self):
        links = source.attachment_urls('''
            <img src="/admin/uploads/notice.png"><a href="/admin/uploads/notice.pdf">PDF</a>
            <img src="/admin/companyLogos/logo.png"><img src="https://example.org/notice.png">
            <img src="/admin/uploads/../../outside.png"><img src="http://kosovajob.com/admin/uploads/notice.png">
        ''', ORIGIN, source.KOSOVAJOB_FILES)
        self.assertEqual(links, [PHOTO, PDF])

    def test_follows_the_same_provider_file_to_its_storage(self):
        handler = source.AttachmentRedirects(source.KOSOVAJOB_FILES)
        storage = f'https://{source.KOSOVAJOB_STORAGE}/kosovajob-files/admin/uploads/notice.png'
        request = handler.redirect_request(Request(PHOTO), None, 302, '', {}, storage)
        self.assertEqual(request.full_url, storage)
        with self.assertRaises(ValueError):
            handler.redirect_request(Request(PHOTO), None, 302, '', {}, storage.replace('notice.png', 'different.png'))

    def test_reads_a_photo_and_keeps_the_two_criteria_groups(self):
        with patch.object(source, 'fetch_attachment', return_value=photo_bytes()):
            groups = source.criteria_from_text(source.read_attachment(PHOTO, source.KOSOVAJOB_FILES))
        self.assertTrue(any('3 vite' in value for value in groups['requirements']), groups)
        self.assertEqual(len(groups['qualifications']), 1, groups)
        self.assertIn('gjermane', groups['qualifications'][0])
        self.assertFalse(any('raporte' in value for value in groups['requirements'] + groups['qualifications']))

    def test_extracts_pdf_text_and_reads_a_scanned_second_page(self):
        with pymupdf.open() as document:
            page = document.new_page(width=595, height=842)
            page.insert_text((50, 70), LINES, fontsize=13)
            scanned = document.new_page(width=760, height=520)
            scanned.insert_image(scanned.rect, stream=photo_bytes(), keep_proportion=True)
            data = document.tobytes()
        with patch.object(source, 'fetch_attachment', return_value=data):
            pages = source.read_attachment(PDF, source.KOSOVAJOB_FILES)
        self.assertIn('3 vite', pages[0])
        self.assertIn('gjermane', pages[1])
        self.assertTrue(source.criteria_from_text(pages)['qualifications'])

    def test_ignores_application_form_fields(self):
        with pymupdf.open() as document:
            page = document.new_page()
            page.insert_text((50, 60), 'FORMULAR PËR PUNËSIM\n' + LINES, fontsize=11)
            data = document.tobytes()
        with patch.object(source, 'fetch_attachment', return_value=data):
            self.assertEqual(source.read_attachment(PDF, source.KOSOVAJOB_FILES), [])

    def test_keeps_inline_preferences_separate(self):
        criteria = source.criteria_from_text(['''
Përgjegjësitë
Përgatit raporte javore
Kualifikimet
• Përvojë në shitje (përparësi në sektorin HoReCa)
• Njohja e gjuhës angleze (përparësi)
• Përvojë me pajisjet e magazinës, preferohet Reach Truck
Aplikoni duke dërguar CV-në
'''])
        self.assertEqual(criteria['requirements'], ['Përvojë në shitje', 'Përvojë me pajisjet e magazinës'])
        self.assertEqual(len(criteria['qualifications']), 3)
        self.assertTrue(criteria['qualifications'][-1].endswith('Reach Truck'))

    def test_reuses_current_attachment_text_and_keeps_it_on_transient_failure(self):
        job = {'slug':'1','attachmentUrls':[PHOTO],'requirements':[],'qualifications':[]}
        with patch.object(source, 'read_attachment', return_value=[LINES]):
            first = source.enrich_job(job.copy(), {}, NOW, source.KOSOVAJOB_FILES)
        self.assertFalse(first['criteriaInAttachment'])
        with patch.object(source, 'read_attachment', side_effect=TimeoutError) as read:
            same_day = source.enrich_job(job.copy(), first, NOW, source.KOSOVAJOB_FILES)
            read.assert_not_called()
            later = source.enrich_job(job.copy(), first, NOW.replace(day=18), source.KOSOVAJOB_FILES)
            read.assert_called_once()
        self.assertEqual(same_day['requirements'], first['requirements'])
        self.assertEqual(later['qualifications'], first['qualifications'])


if __name__ == '__main__':
    unittest.main()
