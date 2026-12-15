import unittest
from validar import summarize,clock

class PeakRanges(unittest.TestCase):
    def test_ties_and_missing_minute(self):
        result=summarize([['12:00',4],['12:01',4],['12:03',4],['12:04',2],['12:05',4]])
        self.assertEqual(result['peakLabel'],'12:00–12:01, 12:03, 12:05')
        self.assertEqual((result['peak'],result['peakTime']),(4,'12:00'))

    def test_full_zero_day_and_empty(self):
        self.assertEqual(summarize([[clock(i),0] for i in range(1440)])['peakLabel'],'00:00–23:59')
        self.assertIsNone(summarize([])['peakLabel'])
