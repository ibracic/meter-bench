import json
import sys
import unittest
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from water_oracle import allocate


def units(values):
    return [dict(unit_id=i+1, occupants=n, **({'unmetered': True} if v is None else {'meters':[dict(serial=f'M{i}',start='0',end=str(v))]})) for i,(v,n) in enumerate(zip(values,[2,2,3,5,3]))]


class WaterTests(unittest.TestCase):
    def test_workbook_and_edge_fixtures(self):
        fixtures = Path(__file__).resolve().parents[1] / 'hidden/tests/Hidden'
        for file in ('water-examples.json', 'water-edges.json'):
            for index, case in enumerate(json.loads((fixtures / file).read_text())):
                with self.subTest(file=file, scenario=case.get('name', index)):
                    cents = int(Fraction(case.get('total_cost', '80.00')) * 100)
                    rows = allocate(case['readings'], case.get('volume', '80'), cents, case.get('common', True))
                    self.assertEqual(rows, case['expected'])

    def test_all_metered_positive(self):
        rows = allocate(units([10,10,15,25,15]), '80', 8000, True)
        self.assertEqual([r['amount_cents'] for r in rows], [1067,1067,1600,2666,1600])
        self.assertEqual(rows[0]['allocated_volume_m3'], '10.666666667')

    def test_mixed_positive_corrected_uplift(self):
        rows = allocate(units([10,None,None,25,15]), '80', 8000, True)
        self.assertEqual([r['amount_cents'] for r in rows], [1030,1140,1710,2575,1545])
        self.assertEqual(rows[0]['adjusted_volume_m3'], '10.300000000')

    def test_negative_differences(self):
        for values, expected in [([10,15,20,25,15],[941,1412,1882,2353,1412]), ([30,None,None,35,20],[2824,0,0,3294,1882])]:
            with self.subTest(values=values):
                rows = allocate(units(values), '80', 8000, True)
                self.assertEqual([r['amount_cents'] for r in rows], expected)

    def test_invalid_inputs_and_denominators(self):
        for vs, volume, cents in [(units([0]*5),'80',8000),(units([1]*5),'0',0),(units([1]*5),'-1',10),(units([1]*5),'1.0001',10),(units([1]*5),'80',-1)]:
            with self.subTest(volume=volume,cents=cents,vs=vs):
                with self.assertRaises(ValueError): allocate(vs,volume,cents,True)
        for n in [-1,1.5,True]:
            vs=units([1]*5);vs[0]['occupants']=n
            with self.assertRaises(ValueError): allocate(vs,'80',8000,True)
        vs=units([None]*5)
        for u in vs: u['occupants']=0
        with self.assertRaises(ValueError): allocate(vs,'80',8000,True)

    def test_common_use_off_and_all_unmetered(self):
        rows=allocate(units([10,None,None,25,15]),'80',8000,False)
        self.assertEqual([r['amount_cents'] for r in rows],[1000,1200,1800,2500,1500])
        rows=allocate(units([None]*5),'15',1500,True)
        self.assertEqual([r['amount_cents'] for r in rows],[200,200,300,500,300])
        self.assertTrue(all(r['measured_volume_m3'] is None for r in rows))

    def test_exact_boundary_needs_no_occupants(self):
        vs=units([10,None,None,25,15])
        for u in vs: u['occupants']=0
        rows=allocate(vs,'51.5',5150,True)
        self.assertEqual([r['amount_cents'] for r in rows],[1030,0,0,2575,1545])
        self.assertEqual(sum(r['amount_cents'] for r in allocate(vs,'51.499',101,True)),101)
        with self.assertRaises(ValueError): allocate(vs,'51.501',101,True)

    def test_multiple_meters_offset_invariance_and_tie(self):
        vs=units([1,1,1,1,1])
        vs[0]['meters']=[dict(serial='a',start='20',end='20.4'),dict(serial='b',start='70',end='70.6')]
        rows=allocate(list(reversed(vs)),'1',2,True)
        self.assertEqual([r['amount_cents'] for r in rows],[1,1,0,0,0])
        self.assertEqual(rows[0]['measured_volume_m3'],'1.000000000')
        self.assertEqual(sum(r['amount_cents'] for r in allocate(vs,'1',0,True)),0)

    def test_reading_validation(self):
        bad=[[],[dict(serial='a',start='2',end='1')],[dict(serial='a',start='0',end='0.0001')],[dict(serial='a',start='0',end='1')]*2]
        for meters in bad:
            vs=units([1]*5);vs[0]['meters']=meters
            with self.assertRaises(ValueError): allocate(vs,'80',8000,True)
        vs=units([1]*5);vs[0]['unmetered']=True
        with self.assertRaises(ValueError): allocate(vs,'80',8000,True)
        vs=units([1]*5);vs[0]['unit_id']=2
        with self.assertRaises(ValueError): allocate(vs,'80',8000,True)

    def test_money_uses_exact_not_display_share(self):
        vs=units([1,1,1])
        rows=allocate(vs,'1',1000000001,False)
        self.assertEqual([r['amount_cents'] for r in rows],[333333334,333333334,333333333])
