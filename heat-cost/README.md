# heat-cost

A Laravel + Inertia + React + Mantine + PostgreSQL starter for comparing how coding agents allocate a building’s heating and cold-water costs among its units.

- `TASK.md`: the task every agent receives.
- `AGENTS.md`: instructions shared by all agents.
- [Heating](docs/heating.md) and [cold water](docs/cold-water.md) define the two calculations.
- [Heating equations](docs/regulation/README.md) are transcribed from the Slovenian rulebook. The original PDF and text extraction are omitted.
- `docs/examples/`: a worked example with expected results.

## Run

    make up      # http://localhost:8000, seeded users use password "password"
    make check   # lint, types, build, tests

Requires Docker.

## Status

Agents implement both allocation workflows. The starter provides the users, buildings and units.
