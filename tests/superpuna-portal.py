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
          'deadline':'2026-12-12T16:00:00+01:00', 'requirements':['Arsimi: Bachelor']}
NO_JOBS = '<h1 class="display-title" id="public-jobs-title">Punët aktive (0)</h1>'
DETAIL_HTML = '''
<title>Zhvillues softueri — Kompania | ePunësimi</title>
<h1>Zhvillues softueri</h1><span>Prishtinë</span><span>Me kohë të plotë</span>
<span>Postuar më: 08.12.2026</span>
<span>Apliko deri më</span><small>5 ditë mbetur</small><time>15.12.2026 00:00</time>
<dt>Niveli i edukimit</dt><dd>Bachelor</dd>
<dt>Përvoja e punës</dt><dd>1-3 vite</dd><dt>Kohëzgjatja e punësimit</dt>
<p>Skema 1.4 &quot;Superpuna&quot;</p>
<section id="requirements"><ul><li>Njohuri të gjuhës angleze.</li></ul></section>
'''


class SuperpunaPortalTest(unittest.TestCase):
    def test_uses_public_detail_link_and_published_deadline(self):
        listing = NO_JOBS.replace('(0)', '(1)') + f'<a href="{DETAIL}">Detajet</a>'
        with patch.object(source, 'portal_page', side_effect=[listing, DETAIL_HTML]):
            [job] = source.refresh_portal_jobs(NOW, {})
        self.assertEqual(job['url'], source.PORTAL + DETAIL)
        self.assertEqual(job['deadline'], '2026-12-15T00:00:00+01:00')
        self.assertEqual(job['city'], 'Prishtinë')
        self.assertEqual(job['requirements'], ['Arsimi: Bachelor', 'Përvoja: 1-3 vite', 'Njohuri të gjuhës angleze'])

    def test_empty_new_portal_preserves_legacy_notice_until_its_deadline(self):
        with patch.object(source, 'portal_page', return_value=NO_JOBS):
            [job] = source.refresh_portal_jobs(NOW, {'praktike': LEGACY})
        self.assertEqual(job['url'], source.PUBLIC_JOBS)
        self.assertEqual(job['deadline'], LEGACY['deadline'])
        self.assertEqual(job['requirements'], LEGACY['requirements'])

    def test_removed_direct_listing_exits_feed(self):
        previous = {ID: {**LEGACY, 'slug': ID, 'url': source.PORTAL + DETAIL}}
        with patch.object(source, 'portal_page', side_effect=[NO_JOBS, HTTPError(source.PORTAL + DETAIL,410,'Gone',{},None)]):
            self.assertEqual(source.refresh_portal_jobs(NOW, previous), [])


if __name__ == '__main__':
    unittest.main()
