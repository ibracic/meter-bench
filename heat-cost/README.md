# heat-cost

A small Laravel + Inertia + React + Mantine + PostgreSQL app used to compare coding agents on the same realistic task: allocating a building's heating costs between its units according to the Slovenian heat cost allocation rulebook.

- `TASK.md`: the task every agent receives.
- `AGENTS.md`: instructions shared by all agents.
- `docs/regulation/`: the regulation and transcribed equations.
- `docs/examples/`: a worked example with expected results.

## Run

    make up      # http://localhost:8000, seeded users use password "password"
    make check   # lint, types, build, tests

Requires Docker.

## Status

Starter kit. The heating allocation feature is intentionally missing.
