# Task: heating and cold-water allocation per billing period

You are building two calculation types in one Laravel + Inertia app: **heating** and **cold water**. Start with `AGENTS.md`. The task is complete when every item in *Done when* passes.

## 1. Background

Building managers receive a heating invoice for each building every month. They must split it between the units (flats and business premises) according to the Slovenian rulebook on heat cost allocation. Each radiator has its own heat cost allocator, so a unit usually has several. Every month the manager enters or imports the readings, runs the allocation for that month's invoice and closes the month once it has been checked.

Today the app only has a login page and unstyled placeholder pages that list buildings and units. Build heating and cold-water allocation as two calculation types in the same app.

## 2. What users need

### Manager

A manager can only work with the building they manage.

1. **Create a billing period** for their building: name, start date, end date (usually one calendar month), total cost in euros, the calculation type (heating or cold water) and the type-specific fields. Heating also takes the share of the cost allocated by consumption, a whole percentage between 50 and 80 (default 70). Exact fields are in `docs/heating.md` and `docs/cold-water.md`.
2. **Enter readings** for every unit of the building, manually. Each unit is either metered (one or more meters with a serial number and start/end readings) or declared without readings. The exact entry shape and validation rules per type are in `docs/heating.md` and `docs/cold-water.md`.
3. **Import readings from CSV** as an alternative to entering them by hand. An import replaces all readings of the period, exactly like entering them. If any row is invalid, nothing is imported and the manager sees which rows are wrong.
4. **Calculate** the allocation. Recalculating after changing readings produces a new result; earlier calculations of the period are kept as history, and the page shows the latest one.
5. **Close the period** once the result is checked. A closed period is read-only: readings, import and calculation are refused, and its result never changes again. A period must be calculated, and re-calculated after any reading change, before it can be closed.
6. **See the result** for every unit, with the per-type breakdown in the *Results contract* of `docs/heating.md` and `docs/cold-water.md`. Amounts must add up exactly to the total cost.

### Owner

An owner can open the billing periods of buildings where they own a unit and see the result **for their own units only**. Owners cannot create, import, enter readings, calculate or close.

Nobody can see or change billing periods of other buildings, including through direct HTTP requests.

## 3. Calculation rules

Both calculation types have their own contract file. Implement both; they share the routes, authorization, history, import and closing workflow in section 4.

- **Heating:** `docs/heating.md` — inputs, readings, algorithm and result shape.
- **Cold water:** `docs/cold-water.md` — inputs, readings, algorithm and result shape.

The regulation, with the heating equations transcribed and summarised in English, is in `docs/regulation/`. It is the source of truth for the calculation. Where those two files define something more precisely, follow those files.

Hot water and Art. 17 (heated volume) are out of scope.

### Worked examples

Two worked examples with exact expected numbers. Your implementation must reproduce both.

- Heating: `docs/examples/example-building-1.md`
- Cold water: `docs/examples/cold-water.md`

## 4. Interface contract

The design of the code is up to you. The routes and the page props below are fixed because other tooling depends on them. Treat every name, shape and type listed in this section as exact.

### 4.1 Routes

| Method and path | Purpose |
|---|---|
| `POST /buildings/{building}/billing-periods` | Create. Fields: `name`, `starts_on`, `ends_on` (Y-m-d), `total_cost` (string, euros, e.g. `"1234.56"`), `consumption_share_percent` (integer). For cold water also `calculation_type`, `total_volume_m3` and `unmetered_common_use` (see `docs/cold-water.md`). Redirects to the period page. |
| `PUT /billing-periods/{period}/readings` | Replace all readings. Field `readings`: array with one entry per unit, either `{unit_id, allocators: [{serial, start, end}, …]}` or `{unit_id, missing_reason}` where `missing_reason` is `objective` or `owner_fault`. Must contain every unit of the building exactly once. Cold water uses its own entry shape (see `docs/cold-water.md`). |
| `POST /billing-periods/{period}/readings/import` | Import readings from a CSV file in field `file`. Same effect and validation as the `PUT` above. |
| `POST /billing-periods/{period}/calculate` | Calculate and store a new result. Redirects to the period page. |
| `POST /billing-periods/{period}/close` | Close the period. Redirects to the period page. |
| `GET /billing-periods/{period}` | Inertia page `BillingPeriods/Show`. |
| `GET /buildings` | Inertia page `Buildings/Index` with prop `buildings`: only the buildings the user may access, each with `id` and `name`. |
| `GET /buildings/{building}` | Inertia page `Buildings/Show` with prop `units`. Each visible unit has its `id` and `label` (the stored string, e.g. `Flat 1`). The browser checks match seeded units by label. |

Unauthenticated requests are redirected to `/login`. Validation errors use Laravel's standard validation responses. Forbidden actions return 403. Changing a closed period (readings, import, calculate, close again) returns 409 and changes nothing.

### 4.2 Props of `BillingPeriods/Show`

These props are read by other tooling. All of them must exist on the page, for both calculation types.

| Prop | Type | Meaning |
|---|---|---|
| `calculation_type` | string | `heating` or `cold_water`. Always present. |
| `status` | string | `open` or `closed`. Always present. |
| `calculation_count` | integer | Number of calculations made for this period. `0` before the first one. Always present. |
| `results` | array or `null` | `null` before the first calculation. Afterwards, the latest calculation as an array with one object per visible unit, ordered by unit `id`. Never contains earlier calculations. |

The entry shape inside `results` depends on `calculation_type`:

- Heating: see the *Results contract* in `docs/heating.md`.
- Cold water: see the *Results contract* in `docs/cold-water.md`.

Owners receive only their own units' entries; no other units' readings, inputs or historical results may leak through props or endpoints.

### 4.3 CSV format

Readings can be imported from a UTF-8, comma-separated file with a dot decimal separator. The header and row rules depend on `calculation_type`:

- Heating: `unit_id,allocator_serial,start,end,missing_reason` — see *Readings* in `docs/heating.md`.
- Cold water: `unit_id,meter_serial,start,end,unmetered,occupants` — see *Readings* in `docs/cold-water.md`.

For both types, an import replaces all readings of the period, and if any row is invalid nothing is imported and the manager sees which rows are wrong. Encoding, line endings and quoting are in `docs/robustness.md`.

### 4.4 Robustness

Concurrent requests, saved versus unsaved readings, input limits, CSV details and the 40-unit building are defined in [the robustness contract](docs/robustness.md). They are part of this interface contract.

## 5. Test quality

Your own tests are part of the result. After the functional checks, the grader mutation-tests your test suite with Pest's built-in mutation testing (`vendor/bin/pest --mutate --everything`); the grader installs the coverage driver itself.

- **Mutated code:** every PHP file under `app/` that you add or change, except files in `app/Http/`, `app/Models/`, `app/Policies/`, `app/Providers/` and `app/Console/`. Put the calculation, validation and CSV parsing for both calculation types in classes outside those folders (for example `app/Billing/`).
- **Mutation score:** killed mutants (including timeouts) divided by all mutants. Mutants in code no test executes count as surviving.
- **Required:** a mutation score of at least 60 %, measured over at least one mutant. Below that, the result is not accepted.
- Test quality is worth 10 of 100 points, proportional to the mutation score.
- **Your suite must pass first:** the grader runs your tests once without mutation. If any test fails, or the mutation run crashes or times out, you get 0 test-quality points and a 3-point deduction, but the result is not rejected for that reason.
- Only tests that `php artisan test` runs count. Test public behaviour; there is no requirement to annotate tests with `covers()` or `mutates()`.
- **Time:** a full mutation run is slow (often 10-20 minutes, longer for more code). Prefer `--parallel`, read the list of surviving mutants and write targeted tests, rather than re-running the whole mutation suite repeatedly. Note that `--class` does not reproduce the grader's scope.

## 6. User experience

The starter has no design on purpose. Design the interface for the people in [the UX brief](docs/ux.md): a building manager entering about 40 readings a month on a laptop or tablet, and owners checking their own amount on their mobile phones. The app must have a beautiful-looking UI, a great user experience, and it has to work really well on mobile devices. User experience is worth 20 of 100 points: 10 measured (accessibility, layout at 1280/768/390 px, keyboard entry, input kept after an error) and 10 judged manually from screenshots. Thresholds and rubric are in `docs/ux.md`. UX is never an acceptance gate.

The required browser controls and their test identifiers are in [the UI automation contract](docs/ui-automation.md). Layout and visual style remain unrestricted.

## 7. Points

| Area | Points |
|---|---:|
| User experience | 20 |
| Cold-water allocation | 18 |
| Heating calculation | 18 |
| Test quality (mutation score) | 10 |
| Access control | 10 |
| Period lifecycle (including concurrent requests) | 8 |
| CSV import | 6 |
| Browser workflows | 5 |
| Validation (including input limits) | 5 |

Defect deductions come off the total. Acceptance uses only the 80 functional points, rescaled to 100: after deductions they must reach at least 80, together with the gates in *Done when*.

## 8. Done when

- A manager can go through the whole flow in the browser: create period, enter or import readings, calculate, see the results table, close the period.
- An owner sees only their own units' results and cannot change anything.
- The rules in `docs/robustness.md` hold: concurrent requests, unsaved edits, input limits, CSV variants and the 40-unit building.
- The Example building 1 example matches exactly, and the cold-water examples match exactly.
- `make check` passes (a failing `make check` is a moderate defect: -3 points).
- Your tests reach a mutation score of at least 60 % (see section 5).

Each failed browser check is a serious defect: its test points plus 10 points are deducted. Exception: the two checks for unsaved editor changes (docs/robustness.md) are moderate defects: their test points plus 3 points are deducted.
