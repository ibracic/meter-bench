# Meter Bench: heating and cold-water cost allocation

Can an agent build a web application that splits a building's invoice correctly and lets the manager finish the month in a browser? Start with the [task given to the agents](heat-cost/TASK.md) or inspect [all 13 v3 runs](results.csv). Twelve builds passed. Seven models ran in nine model–harness configurations; four configurations ran twice at different effort settings. `main` marks the higher score selected **after grading** for each pair, or the only build for an unpaired configuration. Each row represents one autonomous coding session without steering. The time, cumulative tokens and estimated API cost in USD cover implementation only, not specification, grading or review. One observation per setting does not establish a model ranking.

## Run the automated grader

Give the agent only a copy of `heat-cost/`, not the grader. Keep the original unchanged. On a disposable machine with Bash, Docker Compose v2, Make, Python 3, Node.js/npm and curl, run from the repository root:

```sh
(cd grader/ui && npm ci && npx playwright install chromium)
STARTER_DIR="$PWD/heat-cost" APP_PORT=19500 bash grader/grade.sh /absolute/path/to/disposable-candidate "$PWD/output"
```

Use a new output directory and unused port for each trial. The grader chooses a fresh Compose project for each trial. The grader runs candidate code, resets the database and removes the test stack and its volumes. Do not point it at a live application. Read `output/scorecard.json` for acceptance and the component logs for missing evidence. A new automated run does not reproduce the historical browser review.

## How to read the score

Heating and water are worth 18 points each; UX 20; test quality and access 10 each; lifecycle 8; CSV 6; browser workflows and validation 5 each. Acceptance uses the functional score, not the final total: at least 80 after rescaling, exact reference examples, authorization and complete evidence. A measured mutation score below 60% rejects. See `grader/score.py` and `grader/severity.json` for deductions.

The starter UX brief is preserved as written. In the actual experiment, one GPT-6.2 Astra reviewer in Codex used a live browser on all 13 lettered applications. Blinding was by instruction, not technical isolation. Seven ratings of 1–5 give `blind_sum` out of 35; judged UX adds up to 10 points to `pre_judged` (which already includes measured UX). Igor separately reviewed each app; his review did not supply the scores. Screenshot-based design opinions are not part of this score.

The starter comes from f0a3e7d; the third-party regulation PDF, text extraction and internal preparation notes are omitted. The written benchmark rules are not a certification of legal compliance. The grader snapshot includes the 3e3b2d2 freshness correction: changed readings require recalculation, but re-saving identical content may preserve the result. GLM max was regraded; the other builds were not rerun for that correction. Pi Opus was separately regraded unchanged after a coverage-extension installation failure. New runs with access to grader tests are not unseen evaluations.
