# Browser automation contract

Part of TASK.md. Layout and styling are unrestricted. Attach these `data-testid`
values to the actual interactive elements, not decorative copies or wrappers.
Keep normal accessible labels. IDs must be unique on the current page.

On the building page (manager):
- `period-name`, `period-start`, `period-end`, `period-cost`: fillable inputs
  (dates accept YYYY-MM-DD).
- `period-type`: native select with values `heating`, `cold_water`.
- `period-share`: heating percentage input.
- `period-volume`: water building volume input.
- `period-common-use`: water checkbox.
- `period-create`: submit button. If the form is initially hidden, expose
  `period-create-open` to reveal it.

On an open period page (manager), both calculation types:
- `readings-save`, `readings-import`, `period-calculate`, `period-close`: buttons.
- `readings-file`: actual file input (may be visually hidden).
- Optional custom close confirmation: `period-close-confirm` button. Native
  confirmation dialogs are also supported.

Water manual editor, where U is the real unit ID and N is the one-based meter
position in that unit (positions renumber after removal):
- `water-occupants-U`: fillable integer input.
- `water-unmetered-U`: checkbox; checked means unmetered.
- `water-add-meter-U`: add-meter button.
- `water-serial-U-N`, `water-start-U-N`, `water-end-U-N`: fillable inputs.
A new metered unit starts with one meter row. Editors must be reachable on page
load without undocumented navigation. Inputs are hidden or disabled when
unmetered. Additional meter rows appear on add. Controls may be hidden/disabled
when the period is closed or the viewer is an owner.

The grader still verifies persisted results and visible amounts, not merely
that controls exist. These identifiers provide no calculation implementation.

Heating manual editor (same U/N conventions as water):
- `heat-status-U`: native select with values `read`, `objective`, `owner_fault`.
- `heat-add-allocator-U`: add-allocator button.
- `heat-serial-U-N`, `heat-start-U-N`, `heat-end-U-N`: fillable inputs.
A new unit starts in `read` mode with one allocator row. Selecting a missing
reading reason hides or disables allocator inputs. Editors are reachable on
page load; adding an allocator exposes the next row. Layout remains unrestricted.

Saved and unsaved readings (see `docs/robustness.md`): with unsaved editor
changes, `period-calculate` and `period-close` are either disabled or save the
changes first. After a successful import the editor fields show the imported
values without a page reload.
