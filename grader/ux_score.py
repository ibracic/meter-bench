"""UX points for benchmark v2 (20 of 100). Thresholds are fixed and published in starter docs/ux.md.

Measured half (10) from ux-metrics.json, judged half (10) from ux-judgement.json.
Absolute thresholds, NOT normalised to the reference app. A state the app could not reach scores 0 on
every per-state metric. UX is never an acceptance gate.
"""
import json
from pathlib import Path

STATES = ['login', 'buildings', 'building', 'heating-entry', 'heating-result', 'validation-error', 'owner-result', 'water-result']
WIDTHS = ['1280', '768', '390']
MEASURED = {'axe': 3.3, 'layout': 2.7, 'keyboard': 2.7, 'input_kept': 1.3}  # = 10.0
JUDGED = 10.0
AXE_FULL, AXE_HALF = 0, 5  # serious/critical axe nodes per state: 0 -> full, <=5 -> half, more -> none
OVERFLOW_TOLERANCE_PX = 1

def _load(p):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return None

def measured(metrics):
    parts = {k: 0.0 for k in MEASURED}
    if not metrics:
        return parts, ['ux metrics missing']
    notes = []
    states = metrics.get('states', {})
    axe = []
    lay = []
    for s in STATES:
        st = states.get(s)
        if not st:
            notes.append(f'state not reached: {s}')
            axe.append(0.0); lay.extend([0.0] * len(WIDTHS)); continue
        n = (st.get('axe') or {}).get('serious_critical_nodes')
        axe.append(0.0 if n is None else 1.0 if n <= AXE_FULL else 0.5 if n <= AXE_HALF else 0.0)
        for w in WIDTHS:
            o = (st.get('overflow') or {}).get(w)
            lay.append(1.0 if o is not None and o <= OVERFLOW_TOLERANCE_PX else 0.0)
    parts['axe'] = MEASURED['axe'] * sum(axe) / len(STATES)
    parts['layout'] = MEASURED['layout'] * sum(lay) / (len(STATES) * len(WIDTHS))
    tab = (metrics.get('interaction') or {}).get('heating_tab') or {}
    if tab.get('pairs'):
        parts['keyboard'] = MEASURED['keyboard'] * tab.get('ideal', 0) / tab['pairs']
    else:
        notes.append('keyboard entry not measured')
    if (metrics.get('interaction') or {}).get('input_kept_after_error') is True:
        parts['input_kept'] = MEASURED['input_kept']
    return {k: round(v, 3) for k, v in parts.items()}, notes

def judged(judgement):
    if not judgement:
        return None, ['ux judgement pending']
    valid = [j['mean'] for j in judgement.get('judges', []) if j.get('valid')]
    if not valid:
        return None, ['no valid ux judge']
    notes = [] if len(valid) >= 1 else [f'only {len(valid)} valid ux judge(s)']
    mean = sum(valid) / len(valid)
    return round(JUDGED * (mean - 1) / 4, 3), notes

def ux_points(ux_dir, functional_ok=True):
    """Returns dict(score, measured, judged, complete, notes). functional_ok=False (nothing calculates) -> 0."""
    d = Path(ux_dir) if ux_dir else None
    metrics = _load(d / 'ux-metrics.json') if d else None
    judgement = _load(d / 'ux-judgement.json') if d else None
    m, n1 = measured(metrics)
    j, n2 = judged(judgement)
    score = (sum(m.values()) + (j or 0.0)) if functional_ok else 0.0
    complete = metrics is not None and j is not None and len([x for x in (judgement or {}).get('judges', []) if x.get('valid')]) >= 1
    return dict(score=round(score, 2), max=sum(MEASURED.values()) + JUDGED, measured=m, judged=j,
                complete=complete, notes=n1 + n2 + ([] if functional_ok else ['no calculation works: UX not credited']))
