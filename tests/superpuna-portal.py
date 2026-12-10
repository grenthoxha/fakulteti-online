import sys
import unittest
from datetime import datetime
from importlib import import_module
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
source = import_module('sync-superpuna')

NOW = datetime.fromisoformat('2026-12-10T10:00:00+01:00')
ID = '75443daa-6d1d-4b7b-87d0-962fa0aea00e'
DETAIL = '/Home/PublicJobDetails/' + ID
LEGACY = {'slug':'praktike', 'title':'Praktikë në arkiv', 'company':'Arkivi',
          'published':'2026-12-08', 'deadline':'2026-12-12T16:00:00+01:00', 'requirements':['Arsimi: Bachelor']}
NO_JOBS = '<h1 class="display-title" id="public-jobs-title">Punët aktive (0)</h1>'
LISTING = NO_JOBS.replace('(0)', '(1)') + f'<a href="{DETAIL}">Detajet</a>'
DETAIL_HTML = '''
<title>Zhvillues softueri — Kompania | ePunësimi</title>
<h1>Zhvillues softueri</h1><span>Prishtinë</span><span>Me kohë të plotë</span>
<span>Postuar më: 08.12.2026</span>
<span>Apliko deri më</span><small>5 ditë mbetur</small><time>15.12.2026 00:00</time>
<dt>Niveli i edukimit</dt><dd>Bachelor</dd>
<dt>Përvoja e punës</dt><dd>1-3 vite</dd><dt>Kohëzgjatja e punësimit</dt>
<p>Skema 1.4 &quot;Superpuna&quot;</p>
<div id="requirements"><div><ul><li>Njohuri të gjuhës angleze.</li></ul></div>
<ul><li>Komunikim me klientë</li></ul></div>
<div id="preferred-qualifications"><ul><li>Përvojë në administratë</li></ul></div>
'''


class SuperpunaPortalTest(unittest.TestCase):
    def test_uses_public_detail_link_and_published_deadline(self):
        with patch.object(source, 'portal_page', side_effect=[LISTING, DETAIL_HTML]):
            [job] = source.refresh_portal_jobs(NOW, {})
        self.assertEqual(job['url'], source.PORTAL + DETAIL)
        self.assertEqual(job['deadline'], '2026-12-15T00:00:00+01:00')
        self.assertEqual(job['city'], 'Prishtinë')
        self.assertEqual(job['requirements'], ['Arsimi: Bachelor', 'Përvoja: 1-3 vite', 'Njohuri të gjuhës angleze', 'Komunikim me klientë'])
        self.assertEqual(job['qualifications'], ['Përvojë në administratë'])

    def test_uses_the_second_public_page(self):
        first = LISTING + '<a href="/Home/PublicJobs?activeMeasureId=2&amp;page=2">2</a>'
        second = LISTING.replace(ID, '6ed43daa-6d1d-4b7b-87d0-962fa0aea00e')
        with patch.object(source, 'portal_page', side_effect=[first, second, DETAIL_HTML, DETAIL_HTML]):
            self.assertEqual(len(source.refresh_portal_jobs(NOW, {})), 2)

    def test_verified_empty_search_removes_legacy_notice(self):
        with patch.object(source, 'portal_page', return_value=NO_JOBS):
            self.assertEqual(source.refresh_portal_jobs(NOW, {'praktike': LEGACY}), [])

    def test_unavailable_search_does_not_confirm_removal(self):
        with patch.object(source, 'portal_page', side_effect=[NO_JOBS, TimeoutError()]):
            [job] = source.refresh_portal_jobs(NOW, {'praktike': LEGACY})
        self.assertEqual(job['url'], source.PUBLIC_JOBS + '&search=Praktik%C3%AB+n%C3%AB+arkiv')
        self.assertEqual(job['deadline'], LEGACY['deadline'])
        self.assertEqual(job['requirements'], LEGACY['requirements'])

    def test_finds_migrated_posting_in_search_and_preserves_story_identity(self):
        legacy = {**LEGACY, 'title':'Zhvillues softueri', 'company':'KOMPANIA'}
        with patch.object(source, 'portal_page', side_effect=[NO_JOBS, LISTING, DETAIL_HTML]) as page:
            [job] = source.refresh_portal_jobs(NOW, {legacy['slug']:legacy})
        page.assert_any_call(source.PUBLIC_JOBS + '&search=Zhvillues+softueri')
        self.assertEqual(job['url'], source.PORTAL + DETAIL)
        self.assertEqual(job['slug'], legacy['slug'])
        with patch.object(source, 'portal_page', side_effect=[LISTING, DETAIL_HTML]):
            self.assertEqual(source.refresh_portal_jobs(NOW, {job['slug']:job}), [job])

    def test_does_not_use_another_employers_posting(self):
        legacy = {**LEGACY, 'title':'Zhvillues softueri'}
        with patch.object(source, 'portal_page', side_effect=[NO_JOBS, LISTING, DETAIL_HTML]):
            self.assertEqual(source.refresh_portal_jobs(NOW, {legacy['slug']:legacy}), [])

    def test_removed_direct_listing_exits_feed(self):
        previous = {ID: {**LEGACY, 'slug': ID, 'url': source.PORTAL + DETAIL}}
        with patch.object(source, 'portal_page', side_effect=[NO_JOBS, HTTPError(source.PORTAL + DETAIL,410,'Gone',{},None)]):
            self.assertEqual(source.refresh_portal_jobs(NOW, previous), [])


if __name__ == '__main__':
    unittest.main()
