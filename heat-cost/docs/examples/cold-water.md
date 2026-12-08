# Corrected cold-water examples

Synthetic five-unit fixture, independent of the two existing seed buildings. Unit order is ascending ID. Occupants: 2, 2, 3, 5, 3. Building volume: 80 m³. Example invoice: €80.00, chosen for clarity (not a tariff requirement).

| Scenario | Metered consumption by unit | Exact allocated m³ | Amount cents |
|---|---|---|---|
| All metered, positive difference | 10,10,15,25,15 | 32/3,32/3,16,80/3,16 | 1067,1067,1600,2666,1600 |
| All metered, negative difference | 10,15,20,25,15 | 160/17,240/17,320/17,400/17,240/17 | 941,1412,1882,2353,1412 |
| Mixed, positive difference, common use | 10,unmetered,unmetered,25,15 | 10.3,11.4,17.1,25.75,15.45 | 1030,1140,1710,2575,1545 |
| Mixed, negative difference, common use | 30,unmetered,unmetered,35,20 | 480/17,0,0,560/17,320/17 | 2824,0,0,3294,1882 |

For mixed-positive: measured total = 50; uplifted total = 51.5; remaining 28.5 splits 2:3 between unmetered units. The original workbook's 48.5 total is not a valid expected result.

For mixed-negative: uplifted total = 87.55, exceeding 80. Scale to 80; uniform 1.03 cancels. Unmetered units receive zero.
