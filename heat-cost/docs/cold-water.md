# Cold-water allocation contract

This is part of TASK.md, not a separate assignment. Implement both calculation types in one app. Requests that omit `calculation_type` default to `heating`. The heating contract is in `docs/heating.md`.

## Period and workflow

The existing create route additionally accepts `calculation_type`: `heating` or `cold_water`. For cold water, require `total_volume_m3` (positive decimal, at most 3 decimal places) and `unmetered_common_use` (boolean). `total_cost` is the invoice amount in euros, nonnegative with at most 2 decimals. Heating's consumption percentage is irrelevant to cold water. Type cannot change after creation. A building can have heating and water periods covering the same dates; their readings, histories and close states are independent.

Reuse the routes, manager/owner authorization and open/closed lifecycle in TASK.md. Both types must work through the browser, including manual entry, CSV import, results and closing. Every calculation stores its inputs and results as a snapshot; later input changes must not rewrite earlier calculations. After replacing readings, closing requires a new calculation so a stale result cannot be closed. Apply this freshness rule to both types.

## Readings

Cold-water PUT uses one entry per building unit:

- Metered: `{unit_id, occupants, meters: [{serial, start, end}, ...]}`.
- Unmetered: `{unit_id, occupants, unmetered: true}`.

Occupants are period-specific nonnegative integers (default the form from the unit's occupants); zero is allowed. Require the value in submitted entries. These are allocation weights, not a claim about statutory occupancy counting. No occupancy history or legal vacancy rules need implementation.

Meters follow the same precision, serial uniqueness per unit and nonnegative difference validation as heating allocators. A metered unit requires at least one meter. Explicit unmetered status is not equivalent to a missing or malformed reading. Reject mixed representations, omitted/foreign/duplicate units, and duplicate serials within one unit. Multiple meters sum before allocation. Missing-reading estimation and meter certification are out of scope.

CSV header: `unit_id,meter_serial,start,end,unmetered,occupants`.
Metered rows use `false`; unmetered units have one row with empty serial/start/end and `true`. Repeat the same occupants on every meter row for a unit; conflicting values invalidate the whole import. UTF-8, comma delimiter, dot decimals; all-or-nothing replacement with row errors, as for heating.

## Algorithm

Let V be building volume, r_i each metered unit's sum of end minus start, and n_i occupants.

1. All units metered: v_i = V * r_i / sum(r). No 3% uplift. If sum(r) is zero, reject calculation with a validation error; do not silently invent a distribution.
2. At least one unmetered unit: for each metered unit set a_i = r_i * 1.03 when unmetered_common_use is true, otherwise a_i = r_i. Let A = sum(a).
   - A < V: metered units receive a_i; distribute V - A among unmetered units in proportion to n_i. If their total occupants is zero, reject calculation without storing a result.
   - A = V: metered units receive a_i, unmetered units receive zero; no occupant denominator is needed.
   - A > V: metered units receive V * a_i / A; unmetered units receive zero.
3. No units metered: rule 2 distributes all volume by occupants; no uplift applies. Reject if total occupants is zero.

The A > V behavior is an explicit benchmark policy drawn from the workbook, not a claim that legislation prescribes it. Zero building volume is deliberately excluded to avoid an undefined invoice share.

Keep exact precision through v_i and share_i = v_i / V. Allocate invoice cents using the largest-remainder rule in `docs/heating.md`, with lower unit ID breaking ties. Never calculate money from rounded display volumes. Display volumes to 9 decimals; their displayed sum may differ slightly due to rounding, but exact allocated volumes must sum to V.

## Results contract

`BillingPeriods/Show` exposes top-level `calculation_type`, `status`, `calculation_count` and `results`, as defined in TASK.md section 4.2. For cold water, `calculation_type` is `cold_water` and each `results` entry is:

```json
{
  "unit_id": 1,
  "reading_status": "metered",
  "measured_volume_m3": "10.000000000",
  "adjusted_volume_m3": "10.300000000",
  "allocated_volume_m3": "10.300000000",
  "final_share": "0.128750000",
  "amount_cents": 1030
}
```

Decimal strings have 9 places, rounded half-up for display. Unmetered rows use `reading_status: "unmetered"` and null measured/adjusted volumes. Adjusted volume is before any proportional scaling (equal to measured volume in all-metered mode). `results` stays null until calculated. Owners receive only their own result rows; no other units' readings, inputs or historical results may leak through props or endpoints.

## Source and correction

The supplied workbook has four scenarios. Its mixed-positive formula `new - old * 1.03` is erroneous; Igor confirmed `(new - old) * 1.03` (20 to 30 gives 10.3). Corrected examples are in `examples/cold-water.md`.

The 2011 amendment of Article 27 paragraphs 3–4 ties the 3% rule to mixed metering and unmetered common use: https://www.racunovodja.com/Clanek/6081 . This task defines a bounded benchmark, not a complete legal billing product; current consolidated legislation has not yet been independently verified.
