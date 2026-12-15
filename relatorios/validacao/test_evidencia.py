"""Synthetic gate tests; these counts describe no festival date."""
import unittest
from evidencia import apply_evidence
from validar import minute


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.day = dict(date='2000-01-01', stage='aberta', opening=['13:00','13:03'],
                        coverage={'expected':3}, workers={'value':None}, visitors={'visits':None}, evidence=[])
        self.rows = [['13:00', 12],['13:01',12],['13:02',12]]
        source = dict(method='levantamento sintético',source='fixture',reviewed=True,
                      reviewerRole='test',scope='opening-all-zones',reviewedAt='2000-01-04T10:00:00+00:00')
        self.record = dict(date=self.day['date'],
                           staff=dict(**source,intervals=[dict(present=2,**{'from':'13:00','to':'13:03'})]),
                           dwell=dict(**source,representativeCompletedVisits=True,stationaryOutflowSupported=True,
                                      completedDurationHistogram=[[5,1],[15,1]]),
                           validation=dict(**source,independentCoverageVerified=True,independentEntryCensusIncludingOpening=True,visitorVisitsRange=[11,13]))

    def run_model(self,lag=3):
        apply_evidence(self.day,self.rows,self.record,lag,minute)

    def test_complete(self):
        self.run_model()
        v=self.day['visitors']
        self.assertEqual((v['dwellMinutes'],v['simultaneous'],v['visits']),(10,10,12))
        self.assertIn('consolidada',self.day['stage'])

    def test_missing_staff(self):
        self.record['staff']['intervals'][0]['to']='13:02'
        self.run_model()
        self.assertIsNone(self.day['visitors']['visits'])

    def test_disagreeing_census(self):
        self.record['validation']['visitorVisitsRange']=[15,16]
        self.run_model()
        self.assertEqual(self.day['stage'],'aberta')

    def test_reject_unreviewed(self):
        self.record['dwell']['reviewed']=False
        with self.assertRaises(ValueError):
            self.run_model()

    def test_early_review(self):
        self.run_model(2)
        self.assertEqual(self.day['stage'],'aberta')

    def test_incompatible_flow(self):
        self.rows[1][1]=100
        self.run_model()
        self.assertIsNone(self.day['visitors']['visits'])
        self.assertEqual(self.day['stage'],'aberta')


if __name__=='__main__':
    unittest.main()
