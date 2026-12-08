# Heating allocation contract

This is part of TASK.md, not a separate assignment. Implement both calculation types in one app. Requests that omit `calculation_type` default to `heating`.

The regulation, with the heating equations transcribed and summarised in English, is in `docs/regulation/`. It is the source of truth for the calculation. Where this document defines something more precisely, follow this document.

## Period and workflow

The create route accepts `name`, `starts_on`, `ends_on`, `total_cost` (string, euros, nonnegative, at most 2 decimals) and `consumption_share_percent` (whole percentage between 50 and 80, default 70). `calculation_type` is optional and defaults to `heating`. A period's type cannot change after creation.

Reuse the routes, manager/owner authorization and open/closed lifecycle in TASK.md. Heating must work through the browser, including manual entry, CSV import, results and closing. Every calculation stores its inputs and results as a snapshot; later input changes must not rewrite earlier calculations. After replacing readings, closing requires a new calculation so a stale result cannot be closed.

Hot water and Art. 17 (heated volume) are out of scope.

## Readings

`PUT /billing-periods/{period}/readings` replaces all readings. The field `readings` is an array with one entry per unit of the building, and every unit must appear exactly once. Each entry is either:

- `{unit_id, allocators: [{serial, start, end}, …]}` — one or more allocators. `serial` is a string and appears at most once per unit. `start` and `end` are non-negative numbers with at most 3 decimals, and `end` ≥ `start`. A unit's indicated consumption is the sum of `end − start` over all its allocators.
- `{unit_id, missing_reason}` — no reading, with `missing_reason` being `objective` (Art. 11) or `owner_fault` (Art. 12).

A unit cannot mix allocator entries and a `missing_reason`, and it cannot be omitted. CSV import in `POST /billing-periods/{period}/readings/import` (field `file`) has the same effect and validation as the `PUT`, replacing all readings at once; if any row is invalid, nothing is imported and the manager sees which rows are wrong. The CSV format is in TASK.md section 4.3.

## Algorithm

Follow the regulation. These points are fixed for this app:

1. **Units with readings** are units with at least one allocator reading, including a total difference of 0. Units marked "no reading" are not units with readings.
2. **Always heated area.** Art. 17 (switching to heated volume when unit heights differ by more than 10 %) is out of scope. Ignore unit heights.
3. **Correction factor** uses each unit's total heat loss (`heat_loss_w`) per heated area. The reference is the unit with the lowest heat loss per heated area across all units of the building.
4. **Consumption shares**:
   - unit with readings: Art. 13 → Art. 15(1) → Art. 15(4) → Art. 18;
   - `objective`: its area share (Art. 11);
   - `owner_fault`: 3 × its area share (Art. 12);
   - then normalise all units together so they sum to 1 (Art. 19).
   - If every unit with readings has a total difference of 0, each of them gets the same basic share.
   - If no unit has readings, the final consumption shares equal the area shares.
5. **Amounts**: with `c = consumption_share_percent / 100`, unit amount = total × (c × final consumption share + (1 − c) × area share). Keep full precision until this point.
6. **Rounding to cents** (largest remainder method): compute every unit's exact amount, round each down to the cent, then give the missing cents one by one to the units with the largest cut-off remainders. On equal remainders the unit with the lower `id` goes first. Round only the unit's total amount, never its parts.

Art. 15(1) applies the 40 % floor and Art. 18 applies the 300 % cap to a unit's consumption share relative to its area share. The exact rules and their order are in the regulation.
## Results contract

`BillingPeriods/Show` exposes top-level `calculation_type`, `status`, `calculation_count` and `results`, as defined in TASK.md section 4.2. For heating, `calculation_type` is `heating` and each `results` entry is:

```json
{
  "unit_id": 1,
  "reading_status": "read",
  "correction_factor": "0.802139037",
  "basic_share": "0.000000000",
  "corrected_share": "0.000000000",
  "limit_applied": null,
  "final_share": "0.121589975",
  "amount_cents": 13511
}
```

- `reading_status`: `read`, `objective` or `owner_fault`.
- `limit_applied`: `floor`, `cap` or `null`.
- Decimal values are strings with 9 decimal places, rounded half-up for display. `basic_share` and `corrected_share` are `null` for units without readings.
- `amount_cents` is an integer; the amounts must add up exactly to `total_cost`.
- `results` stays `null` until the first calculation, and always shows only the latest calculation. Owners receive only their own units' rows; no other units' readings, inputs or historical results may leak through props or endpoints.

## Worked example

`docs/examples/example-building-1.md` contains a complete example for the seeded building *Example building 1*, with the exact expected `results`. Your implementation must reproduce it.
