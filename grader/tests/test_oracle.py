import json
import sys
import unittest
from fractions import Fraction
from pathlib import Path

GRADER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GRADER))
from oracle import allocate


FIXTURES = GRADER / 'hidden/tests/Hidden/scenarios.json'
# Heated area and heat loss in unit ID order from DatabaseSeeder.php.
BUILDINGS = {
    'Example building 1': {
        f'Flat {i}': (50, loss)
        for i, loss in enumerate([1870, 1670, 1500, 1500, 1670, 1870], 1)
    },
    'Example building 2': {
        'Shop': (80, 3400), 'Flat 1': (62.5, 2300), 'Flat 2': (48, 1600),
        'Flat 3': (71.2, 2100), 'Attic': (55, 2900),
    },
    'Example building 3': {
        f'Flat {i:02d}': ([42, 55.5, 63, 78.25][i % 4], 1400 + (i * 37) % 900)
        for i in range(1, 41)
    },
}


def scenario_units(scenario):
    units = []
    for i, (label, (area, loss)) in enumerate(BUILDINGS[scenario['building']].items(), 1):
        readings = scenario['readings'][label]
        unit = dict(id=i, area=area, loss=loss)
        if isinstance(readings, str):
            unit['status'] = readings
        else:
            usage = sum(Fraction(r['end']) - Fraction(r['start']) for r in readings)
            unit.update(status='read', start=0, end=usage)
        units.append(unit)
    return units


class HeatingTests(unittest.TestCase):
    def test_exact_half_rounds_up_at_nine_places(self):
        units = [dict(id=i, area=n, loss=n, status='read', start=0, end=n)
                 for i, n in enumerate([1, 1023], 1)]
        rows = allocate(units, 1024, 70)['results']
        for field in ('basic_share', 'corrected_share', 'final_share'):
            self.assertEqual([r[field] for r in rows], ['0.000976563', '0.999023438'])
        self.assertEqual([r['amount_cents'] for r in rows], [1, 1023])

    def test_heating_fixtures(self):
        for scenario in json.loads(FIXTURES.read_text()):
            with self.subTest(scenario=scenario['name']):
                cents = int(Fraction(scenario['total_cost']) * 100)
                pct = scenario['consumption_share_percent']
                rows = allocate(scenario_units(scenario), cents, pct)['results']
                labels = list(BUILDINGS[scenario['building']])
                actual = {}
                for row in rows:
                    label = labels[row['unit_id'] - 1]
                    actual[label] = {k: v for k, v in row.items() if k not in ('unit_id', 'exact_eur')}
                self.assertEqual(actual, scenario['expected'])

    def test_flat_6_cap_precedes_normalisation(self):
        golden = next(s for s in json.loads(FIXTURES.read_text()) if s['name'] == 'golden')
        units = scenario_units(golden)
        equal_losses = [dict(unit, loss=1500) for unit in units]
        cases = [(units, '0.364769925', 30534), (equal_losses, '0.365853659', 30610)]
        for building, share, cents in cases:
            with self.subTest(share=share):
                flat_6 = allocate(building, 100000, 70)['results'][5]
                self.assertEqual(flat_6['limit_applied'], 'cap')
                self.assertEqual(flat_6['final_share'], share)
                self.assertEqual(flat_6['amount_cents'], cents)
