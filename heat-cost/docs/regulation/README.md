# Regulation

`pravilnik-delitev-toplote.sl.pdf` is the consolidated Slovenian rulebook on heat cost allocation in buildings with several units (*Pravilnik o načinu delitve in obračunu stroškov za toploto v stanovanjskih in drugih stavbah z več posameznimi deli*, Uradni list RS, št. 82/15 and 61/16). `pravilnik-delitev-toplote.sl.txt` is a text extraction of the same document; its equations are garbled, so they are transcribed below.

Only heating is in scope. Hot water (Art. 9 Annex 1, Art. 14) and heated volume (Art. 17) are out of scope.

## Equations relevant to heating (transcribed)

Art. 13 – basic share from heat cost allocator readings:

    d_o,i = (end_i − start_i) / Σ (end_j − start_j)       over units with readings

Art. 15(1) – correction for the unit's position in the building:

    d_k,i = d_o,i · k_i

Art. 15(2) – correction factor:

    k_i = (Q_L,ref / A_ref) / (Q_L,i / A_i)

    Q_L = total heat loss of the unit, A = heated area.
    The reference unit is the one with the lowest heat loss per unit of heated area.

Art. 15(4) – scale corrected shares to the heated area that has readings:

    d_i = (d_k,i / Σ d_k) · (Σ A_d / Σ A)

    Σ A_d = heated area of units with readings, Σ A = heated area of all units.

Art. 18 – limits: a heating share below 40 % of the unit's heated-area share is raised to 40 % of it; above 300 % it is lowered to 300 %.

Art. 19 – final shares:

    d_kon,i = d_i / Σ d

## English summary of the other heating rules

- Art. 10: 50–80 % of heating costs are allocated by the final consumption shares; the rest by heated-area share.
- Art. 11: if a unit has no readings for objective reasons, its share equals its heated-area share.
- Art. 12: if a unit has no readings through the owner's fault (no allocators, access refused, tampering, …), its share is the Art. 11 share multiplied by 3.
- Art. 16: if no unit has allocators, all heating costs are allocated by heated-area share.
- Art. 17 (heated volume instead of area when unit heights differ by more than 10 %) is out of scope for this app. Always use heated area.

## How heat loss is used: the position correction factor

Each unit's total heat loss (`heat_loss_w`) is used in exactly one place: the correction factor `k` from Art. 15.

**Why it exists.** Units on a corner, under the roof or above an unheated basement lose more heat through their walls. To stay equally warm they have to heat more, so their allocators show higher readings. The rulebook does not want those owners to pay more just because of where their unit is. The correction brings them to the same footing as the best-placed unit.

**Calculation, using Example building 1 (`docs/examples/example-building-1.md`):**

1. Heat loss per m² of heated area:
   - Flats 1 and 6: 1870 W / 50 m² = 37.4 W/m²
   - Flats 2 and 5: 1670 W / 50 m² = 33.4 W/m²
   - Flats 3 and 4: 1500 W / 50 m² = 30.0 W/m², the lowest, so these are the reference units
2. `k = reference loss per m² / the unit's loss per m²`:
   - Flats 3 and 4: 30 / 30 = 1.000 (no correction)
   - Flats 2 and 5: 30 / 33.4 = 0.898
   - Flats 1 and 6: 30 / 37.4 = 0.802
3. The basic consumption share (Art. 13) is multiplied by `k` (Art. 15(1)):
   - Flat 5: 0.0976 × 0.898 = 0.0876, about 10 % less
   - Flat 6: 0.8293 × 0.802 = 0.6652, about 20 % less
4. The corrected shares are then rescaled (Art. 15(4)). Because of this rescaling `k` works relatively: exposed units lose share and units with `k = 1` gain a little.

**Notes.**

- `k` only affects units with readings. Units without readings (Art. 11 and 12) still have a `k`, and it is reported, but it does not change their share.
- The rulebook speaks of total heat losses in kWh; this app stores W. Since `k` is a ratio between units, the unit of measurement cancels out as long as all units use the same one.
- Flat 6 reaches the 300 % cap before normalisation in both versions of the example. The correction factors change the other flats’ shares, so the sum used to normalise all shares changes too. Flat 6 pays €305.34 with the example’s factors and €306.10 if every `k` is set to 1.
- Heat losses come from the energy performance certificate methodology (Art. 15(2)) and are only recalculated after work on the building envelope. In this app they are fixed input data on each unit.
