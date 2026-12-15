import unittest
from civil import civil_summary, event_summary, equivalents, sum_equivalents
from validar import minute, summarize, read, SOURCES, build_day
from datetime import date

def sample(visits=8, peak=12, carry=5):
    return {'scope':'civil-all-entrances-visitors','reviewed':True,'source':'comptage','method':'contrôle des entrées','reviewerRole':'responsable','reviewedAt':'2026-12-15T00:02Z','from':'00:00','to':'00:01',
            'visitorArrivals':visits,'visitorsAtMidnight':carry,'visitorPeak':peak}

class CivilTime(unittest.TestCase):
    def make(self, field=None):
        return civil_summary([['00:00',10],['00:01',12]],'0001',summarize,minute,field)

    def test_exposure_archive_and_unobserved(self):
        self.assertEqual(equivalents(101648,540)['central'],1965)
        self.assertEqual(equivalents(29056,360)['central'],562)
        self.assertEqual(equivalents(4651,67)['central'],90)
        self.assertEqual(equivalents(0,20)['central'],0)
        self.assertIsNone(equivalents(0,0)['central'])
        parts=[equivalents(101648,540),equivalents(4651,67)]
        aggregate=sum_equivalents(parts)
        self.assertEqual(aggregate,equivalents(106299,607))
        self.assertLessEqual(aggregate['min'],aggregate['central'])
        self.assertLessEqual(aggregate['central'],aggregate['max'])

    def test_partial_radio(self):
        day=self.make()
        self.assertEqual((day['radioObservedMinutes'],day['radioAuditedMinutes']), (1,2))
        self.assertIsNone(day['visits'])
        self.assertLessEqual(day['occupancy']['mean'],day['occupancy']['peak'])

    def test_midnight_and_return_visits(self):
        first=self.make(sample())
        second=self.make(sample(15,18,3))
        days=[{'date':'2026-12-13','civil':first},{'date':'2026-12-14','cutoff':'00:01','civil':second}]
        self.assertEqual(event_summary(days)['visits'],23)
        self.assertEqual(first['visitsPresent'],13)
        self.assertEqual(second['eventVisitsToCutoff'],23)
        self.assertIsNone(event_summary(days)['unique'])

    def test_mixed_evidence(self):
        days=[{'date':'2026-12-13','civil':self.make()},{'date':'2026-12-14','cutoff':'00:01','civil':self.make(sample())}]
        self.assertIsNone(event_summary(days)['visits'])

    def test_incompatible_peak(self):
        with self.assertRaises(ValueError):
            self.make(sample(8,14,5))

    def test_all_archived_days(self):
        legacy=read(SOURCES/'legacy.json')
        receptions=read(SOURCES/'cobertura_recepcao.json')['days']
        for k in range(5,16):
            d=build_day(date(2026,12,k),date(2026,12,15),legacy,receptions)
            with self.subTest(day=k):
                self.assertLessEqual(d['civil']['minutes'],d['civil']['expected'])
                self.assertLessEqual(d['civil']['radioObservedMinutes'],d['civil']['radioAuditedMinutes'])
                self.assertLessEqual(d['occupancy']['peak'], d['civil']['occupancy']['peak'])
                self.assertGreaterEqual(d['civil']['current'],0)
