# Worked example: Example building 1

This example uses the seeded building *Example building 1* (unit ids 1–6 after `make fresh`). It is based on a real calculation spreadsheet used in practice and exercises every heating rule in scope.

## Input

Billing period: total cost **1000.00 €**, consumption share **70 %**.

All flats: heated area 50 m².

| Unit | Heat loss (W) | Readings (allocator: start → end) | Consumption |
|---|---:|---|---:|
| Flat 1 | 1870 | no reading, `objective` | – |
| Flat 2 | 1670 | no reading, `owner_fault` | – |
| Flat 3 | 1500 | HCA-3-1: 1250.000 → 1250.000 · HCA-3-2: 410.000 → 410.000 | 0 |
| Flat 4 | 1500 | HCA-4-1: 980.500 → 990.500 · HCA-4-2: 120.000 → 125.000 | 15 |
| Flat 5 | 1670 | HCA-5-1: 2100.000 → 2108.000 · HCA-5-2: 300.000 → 307.000 · HCA-5-3: 55.250 → 60.250 | 20 |
| Flat 6 | 1870 | HCA-6-1: 3400.000 → 3490.000 · HCA-6-2: 700.000 → 780.000 | 170 |

The same input as CSV:

```csv
unit_id,allocator_serial,start,end,missing_reason
1,,,,objective
2,,,,owner_fault
3,HCA-3-1,1250.000,1250.000,
3,HCA-3-2,410.000,410.000,
4,HCA-4-1,980.500,990.500,
4,HCA-4-2,120.000,125.000,
5,HCA-5-1,2100.000,2108.000,
5,HCA-5-2,300.000,307.000,
5,HCA-5-3,55.250,60.250,
6,HCA-6-1,3400.000,3490.000,
6,HCA-6-2,700.000,780.000,
```

## What happens

- Area share of every flat: 1/6.
- Reference unit: lowest heat loss per m² is 30 W/m² (Flats 3 and 4), so their correction factor is 1.
- Flat 1 gets its area share (Art. 11), Flat 2 three times its area share (Art. 12).
- Each flat's consumption is the sum of its allocators' differences. Flats 3–6 have readings over 200 of the 300 m². Flats 3 and 4 fall below 40 % of their area share and are raised (floor). Flat 6 exceeds 300 % and is lowered (cap). Flat 5 is unchanged.
- The shares are normalised to 1, then 70 % of the cost follows these shares and 30 % follows area.
- Exact amounts in euros: 135.1130 · 305.3389 · 84.0452 · 84.0452 · 86.1187 · 305.3389. Rounding each normally would sum to 1000.01 €. Largest remainder rounding gives the missing cents to Flats 2, 6, 5 and 3 (Flats 3 and 4 tie; the lower id wins).

## Expected `results`

```json
[
  {
    "unit_id": 1,
    "reading_status": "objective",
    "correction_factor": "0.802139037",
    "basic_share": null,
    "corrected_share": null,
    "limit_applied": null,
    "final_share": "0.121589975",
    "amount_cents": 13511
  },
  {
    "unit_id": 2,
    "reading_status": "owner_fault",
    "correction_factor": "0.898203593",
    "basic_share": null,
    "corrected_share": null,
    "limit_applied": null,
    "final_share": "0.364769925",
    "amount_cents": 30534
  },
  {
    "unit_id": 3,
    "reading_status": "read",
    "correction_factor": "1.000000000",
    "basic_share": "0.000000000",
    "corrected_share": "0.000000000",
    "limit_applied": "floor",
    "final_share": "0.048635990",
    "amount_cents": 8405
  },
  {
    "unit_id": 4,
    "reading_status": "read",
    "correction_factor": "1.000000000",
    "basic_share": "0.073170732",
    "corrected_share": "0.073170732",
    "limit_applied": "floor",
    "final_share": "0.048635990",
    "amount_cents": 8404
  },
  {
    "unit_id": 5,
    "reading_status": "read",
    "correction_factor": "0.898203593",
    "basic_share": "0.097560976",
    "corrected_share": "0.087629619",
    "limit_applied": null,
    "final_share": "0.051598195",
    "amount_cents": 8612
  },
  {
    "unit_id": 6,
    "reading_status": "read",
    "correction_factor": "0.802139037",
    "basic_share": "0.829268293",
    "corrected_share": "0.665188470",
    "limit_applied": "cap",
    "final_share": "0.364769925",
    "amount_cents": 30534
  }
]
```

Sum of `amount_cents`: 100000.
