"""Reference oracle for heat cost allocation (private). Exact arithmetic with Fractions."""
from fractions import Fraction as F


def fmt(value):
    """Round nonnegative shares and factors half-up at nine decimal places."""
    if value is None:
        return None
    scale = 10**9
    digits, remainder = divmod(value.numerator * scale, value.denominator)
    if 2 * remainder >= value.denominator:
        digits += 1
    return f'{digits // scale}.{digits % scale:09d}'


def allocate(units, total_cents, pct):
    """units: list of dicts id, area, height, loss, status ('read'|'objective'|'owner_fault'), start, end"""
    units = sorted(units, key=lambda u: u['id'])
    # Art. 17 (heated volume) is out of scope: always heated area.
    size = {u['id']: F(str(u['area'])) for u in units}
    S = sum(size.values())
    area_share = {i: size[i] / S for i in size}
    spec = {u['id']: F(u['loss']) / size[u['id']] for u in units}
    ref = min(spec.values())
    k = {i: ref / spec[i] for i in spec}
    read = [u for u in units if u['status'] == 'read']
    diff = {u['id']: F(str(u['end'])) - F(str(u['start'])) for u in read}
    D = sum(diff.values())
    res = {}
    if read:
        basic = {i: (diff[i] / D if D else F(1, len(read))) for i in diff}
        corr = {i: basic[i] * k[i] for i in basic}
        C = sum(corr.values())
        Ad = sum(size[i] for i in basic)
        for i in basic:
            d = corr[i] / C * Ad / S
            lim = None
            if d < F(4, 10) * area_share[i]:
                d, lim = F(4, 10) * area_share[i], 'floor'
            elif d > 3 * area_share[i]:
                d, lim = 3 * area_share[i], 'cap'
            res[i] = dict(status='read', basic=basic[i], corr=corr[i], d=d, lim=lim)
    for u in units:
        if u['status'] == 'objective':
            res[u['id']] = dict(status='objective', basic=None, corr=None, d=area_share[u['id']], lim=None)
        elif u['status'] == 'owner_fault':
            res[u['id']] = dict(status='owner_fault', basic=None, corr=None, d=3 * area_share[u['id']], lim=None)
    if not read:
        for u in units:
            res[u['id']]['d'] = area_share[u['id']]
    T = sum(r['d'] for r in res.values())
    c = F(pct, 100)
    exact = {}
    for i, r in res.items():
        r['final'] = r['d'] / T
        exact[i] = F(total_cents) * (c * r['final'] + (1 - c) * area_share[i])
    floors = {i: exact[i].numerator // exact[i].denominator for i in exact}
    missing = total_cents - sum(floors.values())
    order = sorted(exact, key=lambda i: (-(exact[i] - floors[i]), i))
    for i in order[:missing]:
        floors[i] += 1
    out = []
    for u in units:
        i = u['id']; r = res[i]
        out.append(dict(unit_id=i, reading_status=r['status'], correction_factor=fmt(k[i]),
                        basic_share=fmt(r['basic']), corrected_share=fmt(r['corr']),
                        limit_applied=r['lim'], final_share=fmt(r['final']), amount_cents=floors[i],
                        exact_eur=float(exact[i]) / 100))
    return dict(results=out)
