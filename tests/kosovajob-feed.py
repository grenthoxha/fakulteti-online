import sys
import unittest
from datetime import datetime
from importlib import import_module
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
source = import_module('sync-kosovajob')


class KosovaJobFeedTest(unittest.TestCase):
    def test_keeps_detailed_requirements_separate_from_preferred_criteria(self):
        criteria = source.criteria('''
            <p><span><b>Kualifikimet e kërkuara</b></span></p>
            <ul>
              <li>Diplomë në inxhinieri dhe gatishmëri për të bashkëpunuar me ekipet e projektimit, prodhimit dhe mirëmbajtjes.</li>
              <li>Patentë shoferi.</li><li>Njohuri të softuerit teknik.</li>
              <li>Lexim i dokumentacionit të prodhimit.</li><li>Komunikim i qartë.</li>
            </ul>
            <h3>Përparësi</h3><ul><li>Përvojë në mirëmbajtje.</li></ul>
            <p><b>Përgjegjësitë</b></p><ul><li>Përgatit raportin javor.</li></ul>
            <p><b>Si të aplikoni</b></p><p>Dërgoni aplikacionin.</p>
        ''')
        self.assertEqual(len(criteria['requirements']), 5)
        self.assertTrue(criteria['requirements'][0].endswith('dhe mirëmbajtjes.'))
        self.assertEqual(criteria['qualifications'], ['Përvojë në mirëmbajtje.'])

    def test_includes_other_professions_without_including_tenders(self):
        card = '''
            <div class="jobListCnts" jobID="{id}">
            <a class="kj-jc__hit" href="https://kosovajob.com/jobs?id={id}"></a>
            <div class="jobListTitle" date="2026-12-15 16:00:00">{title}</div>
            <span class="jobListCity"><svg></svg><span>Prishtinë</span></span>
        '''
        listing = card.format(id='11', title='Farmacist/e') + card.format(id='12', title='Tender për furnizim')
        jobs = source.candidates(listing, datetime.fromisoformat('2026-12-10T11:00:00+01:00'))
        self.assertEqual(list(jobs), ['11'])


if __name__ == '__main__':
    unittest.main()
