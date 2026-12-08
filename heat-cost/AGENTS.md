# Agent instructions

This is a Laravel 13 + Inertia.js 3 + React 19 + Mantine 9 + PostgreSQL 17 application. Everything runs in Docker.

## Commands

- `make up`: build containers, install dependencies, migrate and seed. App on http://localhost:8000 (override with `APP_PORT`).
- `make test`: PHP test suite (Pest) against the `heat_test` database.
- `make check`: Pint, TypeScript, Vite build and tests. Must pass before you finish.
- `make fresh`: reset the dev database with seed data.
- The app is served by 4 PHP workers (`PHP_CLI_SERVER_WORKERS`, `--no-reload`), so requests can run concurrently. Restart the app container after changing `.env`.
- Run anything else inside the app container: `docker compose exec app <command>`.

Seeded users all have the password `password` (see `database/seeders/DatabaseSeeder.php`).

## Rules

- Keep the stack. Do not add another UI library, CSS framework, state manager or ORM. Small, well-known libraries are fine if you can justify them.
- Authorization is enforced on the server (policies/gates). Hiding UI is not access control.
- Store money as integer cents or exact decimals. Never use floats for money.
- Write tests for the behaviour you add.
- Do not edit files under `docs/regulation/`.

## When you finish

End with a short report: what you built, how you verified it, what is incomplete or uncertain.
