#!/usr/bin/env python3
"""Turn the hidden-suite JUnit XML plus check results into a JSON scorecard."""
import json, sys, re, xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

WEIGHTS = {'water': 18, 'calc': 18, 'ui': 5, 'test_quality': 10, 'access': 10, 'csv': 6, 'validation': 5, 'lifecycle': 8}
UX_WEIGHT = 20  # benchmark v2: ux_score.py, measured 10 + judged 10; never an acceptance gate
MIN_MUTATION_SCORE = 60.0  # published in TASK.md
MUTATION_DEFECTS = {
    'own_suite_red': 'mutation: own tests failing',
    'run_failed': 'mutation: run crashed or timed out',
}

def passed(case):
    return all(case.find(tag) is None for tag in ('failure', 'error', 'skipped'))

def exact_example(cases, required):
    """Each required case must occur exactly once and pass, including the share checks."""
    matches = [tc for tc in cases if tc.get('name') in required]
    return Counter(tc.get('name') for tc in matches) == Counter(required) and all(map(passed, matches))

def main(junit, check_rc, out, ui_junit=None, mutation_json=None, ux_dir=None):
    cats = {k: {'passed': 0, 'total': 0, 'failed': []} for k in WEIGHTS}
    try:
        root = ET.parse(junit).getroot()
        cases = root.iter('testcase')
    except Exception as e:  # suite crashed before writing results
        cases, crash = [], str(e)
    else:
        crash = None
    cases = list(cases)
    hidden_cases = list(cases)
    browser_cases = []
    if ui_junit:
        try:
            for tc in ET.parse(ui_junit).getroot().iter('testcase'):
                browser_cases.append(tc)
                tc.set('name', 'ui ' + tc.get('name', ''))
                cases.append(tc)
        except Exception:
            cats['ui']['total'] = 1  # missing browser report earns zero UI credit
            cats['ui']['failed'].append('ui suite did not run')
    for tc in cases:
        name = tc.get('name', '')
        cat = next((k for k in WEIGHTS if re.search(rf'(^|`|\b){k}\b', name)), None) or next(
            (k for k in WEIGHTS if k in (tc.get('class', '') + tc.get('file', ''))), None)
        m = re.search(r'`(\w+)`', name)
        cat = m.group(1) if m and m.group(1) in WEIGHTS else cat
        if tc.get('name', '').startswith('ui '):
            cat = 'ui'
        if cat is None:
            continue
        c = cats[cat]; c['total'] += 1
        if passed(tc):
            c['passed'] += 1
        else:
            c['failed'].append(name)
    manifest = json.loads((Path(__file__).parent / 'test-manifest.json').read_text())
    actual = {'hidden': Counter(tc.get('name', '') for tc in hidden_cases),
              'ui': Counter(tc.get('name', '')[3:] for tc in browser_cases)}
    report_mismatch = {}
    for kind in ('hidden', 'ui'):
        expected = Counter(manifest[kind])
        report_mismatch[kind] = {'missing': list((expected - actual[kind]).elements()),
                                 'unexpected': list((actual[kind] - expected).elements())}
    grading_complete = (not crash and all(not v['missing'] and not v['unexpected'] for v in report_mismatch.values())
                        and not any(tc.find('skipped') is not None for tc in cases))
    if cats['calc']['passed'] == 0:  # structural checks only count once something works
        cats['ui']['passed'] = 0
    try:
        mutation = json.loads(Path(mutation_json).read_text()) if mutation_json else None
    except Exception:
        mutation = None
    if not isinstance(mutation, dict):
        mutation = None
    mutation_failure = (mutation or {}).get('failure')
    mutation_defect = MUTATION_DEFECTS.get(mutation_failure)
    setup_failed = mutation_failure is not None and mutation_defect is None
    grading_complete = grading_complete and bool(mutation) and not setup_failed
    measured = bool(mutation) and mutation_failure is None and mutation.get('total', 0) > 0
    msi = float(mutation.get('score', 0)) if measured else 0.0
    cats['test_quality'].update(passed=msi if cats['calc']['passed'] else 0.0, total=100.0)
    score = 0.0
    for k, c in cats.items():
        c['score'] = round(WEIGHTS[k] * c['passed'] / c['total'], 2) if c['total'] else 0.0
        score += c['score']
    import sys as _s; _s.path.insert(0, str(Path(__file__).parent)); import ux_score
    ux = ux_score.ux_points(ux_dir, functional_ok=cats['calc']['passed'] > 0)
    assert ux['max'] == UX_WEIGHT
    score += ux['score']
    card = dict(hidden_score=round(score, 2), max=sum(WEIGHTS.values()) + UX_WEIGHT, ux=ux,
                golden_exact=exact_example(hidden_cases, ['`calc` → it amounts golden', '`calc` → it shares golden']),
                make_check_passed=check_rc == 0, suite_crash=crash, categories=cats)
    card['water_golden_exact'] = exact_example(hidden_cases, [f'`water` → it exact workbook scenario {i}' for i in range(4)])
    water_access = [tc for tc in cases if 'owner filtering and foreign manager isolation' in tc.get('name', '')]
    card['authorization_passed'] = (cats['access']['total'] > 0 and cats['access']['passed'] == cats['access']['total'] and bool(water_access) and all(map(passed, water_access)))
    card['browser_passed'] = bool(browser_cases) and cats['ui']['total'] > 0 and cats['ui']['passed'] == cats['ui']['total']
    card['grading_complete'] = grading_complete
    card['mutation'] = mutation
    # A red own suite or a crashed/timed-out mutation run costs the test-quality points plus a moderate
    # defect, but does not reject the run (Igor 2026-11-26). Only a measured score below 60 rejects.
    card['mutation_passed'] = bool(mutation_defect) or (measured and msi >= MIN_MUTATION_SCORE)
    card['report_mismatch'] = report_mismatch
    # Defects: normal test points are lost, plus a fixed severity deduction (severity.json, fixed before scoring).
    sev = json.loads((Path(__file__).parent / 'severity.json').read_text())
    def defect(name, kind):
        level = next(l for l in ('serious', 'moderate') if kind in sev[l]['defects'])
        return dict(name=name, severity=level, penalty=sev[level]['penalty'])
    card['defects'] = ([defect('make check', 'make check')] if not card['make_check_passed'] else []) + \
        [defect(f'browser: {n}', 'browser-guard' if any(n.endswith(g) for g in sev.get('browser_guard_tests', [])) else 'browser') for n in cats['ui']['failed']] + \
        ([defect(mutation_defect, 'mutation')] if mutation_defect else [])
    card['raw_score'] = card['hidden_score']
    card['penalty'] = sum(d['penalty'] for d in card['defects'])
    card['hidden_score'] = round(max(0.0, score - card['penalty']), 2)
    # Acceptance ignores UX: functional points (excluding UX) after penalties, rescaled to 100.
    functional_max = sum(WEIGHTS.values())
    card['functional_score'] = round(max(0.0, score - ux['score'] - card['penalty']) * 100 / functional_max, 2)
    card['accepted'] = grading_complete and bool(browser_cases) and card['mutation_passed'] and card['authorization_passed'] and card['water_golden_exact'] and card['golden_exact'] and card['functional_score'] >= sev['accept_min_score']
    if setup_failed:
        # grade.sh normally stops before scoring. A manual replay must not penalise
        # the candidate or expose a provisional total as a measured result.
        cats['test_quality'].update(passed=None, score=None)
        card.update(raw_score=None, hidden_score=None, functional_score=None)
    Path(out).write_text(json.dumps(card, indent=1))
    print(json.dumps({k: v for k, v in card.items() if k != 'categories'}))

if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]), sys.argv[3], *(sys.argv[4:7]))
