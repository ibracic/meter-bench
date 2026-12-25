# Robustness contract

Part of TASK.md. These rules apply to both calculation types. The grader checks them.

## Concurrent requests

The app runs with several PHP workers (`PHP_CLI_SERVER_WORKERS` in `docker-compose.yml`), so requests for the same period can be processed at the same time. Saving readings, importing, calculating and closing the same period must behave as if they ran one after another:

- Once a close request has succeeded, no later or concurrent request may change the period's readings or store a new calculation. Those requests return 409 and change nothing.
- A period may only be closed if its latest calculation was made from its current saved readings. If a change wins the race, the period stays open. For a JSON request to close a stale result, return 400, 409, 412 or 422. Recalculating the saved readings must then allow closing.
- `calculation_count` equals the number of calculate requests that succeeded.

## Saved readings and the page

Calculate and Close always work on the readings saved on the server, never on unsaved values in the browser.

- While the manual editor has unsaved changes, the page must not let the manager calculate or close the period on the old saved readings without noticing. Either disable `period-calculate` and `period-close` until the changes are saved or discarded, or save the changes first and then act on them.
- After a successful CSV import, the manual editor shows the imported readings (the same values the server now holds) without a manual page reload.

## Input limits

Values outside these limits are validation errors (Laravel's standard validation response, HTTP 422 for JSON requests) in both the `PUT` and the CSV import. They must never cause a server error (HTTP 500).

| Field | Allowed |
|---|---|
| `name` | 1 to 255 characters |
| `total_cost` | 0 to 99999999.99, at most 2 decimals |
| `total_volume_m3` | greater than 0 up to 99999999.999, at most 3 decimals |
| allocator and meter `serial` | 1 to 64 characters, not only whitespace |
| `start`, `end` | 0 to 99999999.999, at most 3 decimals |
| `occupants` | whole number from 0 to 999 |
| allocators or meters per unit | 1 to 20 |

Boundary values (for example `consumption_share_percent` exactly 50 or 80, a reading with exactly 3 decimals, 999 occupants) are valid.

## CSV files

In addition to TASK.md section 4.3:

- The file is UTF-8, with or without a byte order mark.
- Lines may end with LF or CRLF. A final line break is optional.
- Fields may be quoted with double quotes as in RFC 4180; a quote inside a quoted field is written as two quotes.
- The delimiter is always a comma. A file with another delimiter, an unknown or missing header, or invalid UTF-8 is rejected as a whole with a validation error.
- A file with only the header contains no units and is therefore invalid.

## Building size

Example building 3 (seeded) has 40 units. Manual entry, import, calculation and results must work for it in the browser, like for the smaller buildings.
