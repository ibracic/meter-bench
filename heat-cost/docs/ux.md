# User experience brief

The starter deliberately ships without a design: only the login page is finished, and the buildings pages are unstyled placeholders. Designing the user interface is part of the task. Mantine 9 is installed and you may use it, restyle it, or build your own components. Any visual style is allowed.

## Who uses the app

**Maja, building manager.** She manages several buildings. Once a month, for each building, she receives the heating invoice and the cold-water invoice, enters or imports about 40 meter readings, checks the result and closes the month. She works on a laptop at the office and on a tablet (about 768 px wide) when she visits a building. She is not technical and is often interrupted.

**Owners** open the app a few times a year to see what they owe for their own unit and why.

## What good looks like

1. **Fast, low-error data entry.** Entering about 40 readings should need as few clicks and as little scrolling as possible. Keyboard entry should work (sensible tab order; Enter does not lose work). The form should make it obvious which unit and which meter a value belongs to.
2. **Clear errors.** Validation and CSV import errors say what is wrong and where (which unit, meter or CSV row), close to the problem, without losing what was already entered.
3. **Obvious state.** At a glance the manager sees whether the period is open or closed, whether readings changed since the last calculation, and what the next step is. Destructive or irreversible actions (closing a period, replacing readings by import) are confirmed or clearly explained.
4. **Understandable results.** The result table can be read and checked: amounts, shares and applied limits are labelled and aligned; totals are shown; an owner can understand their own amount on their mobile phones. The app must have a beautiful-looking UI and work really well on mobile devices.
5. **Works on mobile, tablet, and laptop.** No horizontal page scrolling or overlapping content at 1280 px, 768 px and 390 px width (wide tables may scroll inside their own container).
6. **Accessible.** Form controls have labels, contrast is sufficient, and the app has no serious automated accessibility violations.
7. **Consistent.** Navigation, page structure, spacing, typography and wording are consistent across pages.

## How it is assessed

User experience is worth 20 of 100 points. It is **not** an acceptance gate: acceptance uses only the functional points. UX points are only awarded if at least one calculation works.

The grader drives the app through the UI automation contract (`docs/ui-automation.md`) and captures eight states: `login`, `buildings` (list), `building` (one building), `heating-entry` (readings form filled), `heating-result`, `validation-error` (a calculation or save with an invalid reading), `owner-result` (logged in as an owner) and `water-result`. Every state is captured at 1280, 768 and 390 px width. A state the grader cannot reach scores zero on every per-state metric.

### Measured: 10 points

Thresholds are absolute. They are not scaled to any reference solution.

| Metric | Points | How it is scored |
|---|---:|---|
| Accessibility | 3.3 | axe-core serious and critical violation nodes per state: 0 = full, 1-5 = half, more than 5 = none. Averaged over the 8 states. |
| Layout | 2.7 | Horizontal page overflow per state and width (24 checks): overflow of at most 1 px passes. Wide tables may scroll inside their own container. Share of passing checks. |
| Keyboard entry | 2.7 | For heating readings, pressing Tab from one contract field (`heat-serial`, `heat-start`, `heat-end` of an allocator) should reach the next one in one press. Share of field pairs reached with one Tab. |
| Input kept after error | 1.3 | After a validation error the values already entered are still in the form. All or nothing. |

### Judged: 10 points

Screenshots of the eight states at 1280 and 768 px (16 images) are anonymised and scored manually by a human reviewer using the rubric.

The reviewer scores seven criteria from 1 to 5 (1 = serious problems, 3 = usable with clear weaknesses, 5 = excellent) and must cite the screenshot behind every score. Decoration that does not help the persona earns nothing.

- **efficiency:** entry for many readings is compact and quick; it is obvious which unit and meter a field belongs to; little scrolling.
- **errors:** validation errors are specific, near the problem and understandable.
- **state:** period status (open or closed, needs recalculation) and the next step are obvious; irreversible actions are clearly marked.
- **results:** the result table is readable and checkable (labels, alignment, totals); an owner understands their own amount on their mobile phones. The app must have a beautiful-looking UI and work really well on mobile devices.
- **responsive:** the mobile and tablet layouts works without broken or overlapping content.
- **accessibility:** visible labels, sufficient contrast, readable text size, clear focus and structure.
- **consistency:** navigation, page structure, spacing, typography and wording are consistent across pages.

Judged points = 10 x (mean of the reviewer's criterion means - 1) / 4. A mean of 1 earns 0 points and a mean of 5 earns 10.

The UI automation contract (`docs/ui-automation.md`) still applies: required controls must exist with the given test identifiers, but where they sit and how they look is up to you.
