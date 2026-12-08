"""Private cold-water oracle. Exact arithmetic; rounding only at output boundaries."""
from fractions import Fraction as F
import re


def fmt(value):
    if value is None:
        return None
    scaled = value * 10**9
    whole, remainder = divmod(scaled.numerator, scaled.denominator)
    whole += 2 * remainder >= scaled.denominator
    return f'{whole // 10**9}.{whole % 10**9:09d}'


def allocate(units, volume, total_cents, common_use):
    validate(units, volume, total_cents, common_use)
    units = sorted(units, key=lambda u: u['unit_id'])
    volume = F(str(volume))
    measured = {u['unit_id']: sum((F(str(m['end'])) - F(str(m['start'])) for m in u['meters']), F(0)) for u in units if not u.get('unmetered')}
    adjusted = measured.copy()
    unmetered = [u for u in units if u.get('unmetered')]
    if not unmetered:
        total = sum(measured.values())
        if not total:
            raise ValueError("Zero metered consumption")
        allocated = {i: volume * v / total for i,v in measured.items()}
    else:
        adjusted = {i: v * (F(103,100) if common_use else 1) for i,v in measured.items()}
        remaining = volume - sum(adjusted.values())
        occupants = sum(u['occupants'] for u in unmetered)
        if remaining <= 0:
            allocated = {i: volume * v / sum(adjusted.values()) for i,v in adjusted.items()}
            allocated.update({u['unit_id']: F(0) for u in unmetered})
        else:
            if not occupants:
                raise ValueError("Zero unmetered occupants")
            allocated = adjusted.copy()
            allocated.update({u['unit_id']: remaining * u['occupants'] / occupants for u in unmetered})
    return results(units, volume, total_cents, measured, adjusted, allocated)


def results(units, volume, total_cents, measured, adjusted, allocated):
    assert sum(allocated.values()) == volume
    exact = {i: total_cents * v / volume for i,v in allocated.items()}
    cents = {i: v.numerator // v.denominator for i,v in exact.items()}
    order = sorted(exact, key=lambda i: (-(exact[i]-cents[i]), i))
    for i in order[:total_cents-sum(cents.values())]:
        cents[i] += 1
    return [dict(unit_id=u['unit_id'], reading_status='metered' if u['unit_id'] in measured else 'unmetered', measured_volume_m3=fmt(measured.get(u['unit_id'])), adjusted_volume_m3=fmt(adjusted.get(u['unit_id'])), allocated_volume_m3=fmt(allocated[u['unit_id']]), final_share=fmt(allocated[u['unit_id']]/volume), amount_cents=cents[u['unit_id']]) for u in units]


def decimal(value):
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,3})?", str(value)):
        raise ValueError("Invalid nonnegative three-decimal value")
    return F(str(value))


def validate(units, volume, cents, common_use):
    if decimal(volume) <= 0 or type(cents) is not int or cents < 0 or type(common_use) is not bool:
        raise ValueError("Invalid period")
    if not units:
        raise ValueError("No units")
    ids = set()
    for u in units:
        i, n = u.get('unit_id'), u.get('occupants')
        if type(i) is not int or i <= 0 or i in ids or type(n) is not int or n < 0:
            raise ValueError("Invalid unit or occupants")
        ids.add(i)
        if u.get('unmetered') is True:
            if 'meters' in u:
                raise ValueError("Mixed reading representation")
            continue
        if 'unmetered' in u and u['unmetered'] is not False:
            raise ValueError("Invalid unmetered flag")
        meters = u.get('meters')
        if not isinstance(meters, list) or not meters:
            raise ValueError("Missing meters")
        serials = set()
        for m in meters:
            serial = m.get('serial')
            if not isinstance(serial, str) or not serial.strip() or serial in serials:
                raise ValueError("Invalid or duplicate serial")
            serials.add(serial)
            if decimal(m.get('end')) < decimal(m.get('start')):
                raise ValueError("Decreasing reading")
