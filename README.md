# Meter Bench: heating and cold-water cost allocation

Can a coding agent split a €1,000 invoice correctly across six flats? Can a building manager use the same form to enter readings for 40 flats and close the month?

**12 of 13 builds passed.** DeepSeek at high effort and Sol in Pi both earned full points for heating and water. Their estimated API costs were $0.20 and $1.55. Most of Sol’s 4.65-point lead came from usability and test quality.

[Read the task](heat-cost/TASK.md) · [Inspect all 13 runs](results.csv) · [Run the grader](#run-the-automated-grader)

## Results

These are the original [v3 results](https://github.com/ibracic/meter-bench/tree/3cf6ef7eebe52b74dac7ae4df49eef0d836fe213). All 13 scores and pass decisions are unchanged. The [updated grader](#run-the-automated-grader) applies to new runs.

All nine builds below passed. For four model–harness pairs I tried two effort settings and selected the higher score **after grading** (`main=True` in the CSV). The omitted runs include the one rejection: DeepSeek at max effort failed both manual heating entry checks. One session per setting cannot establish a model ranking.

| Model | Harness | Effort | Score /100 | Minutes | Est. USD |
|---|---|---|---:|---:|---:|
| Opus 5.5 | Claude Code | xhigh | 96.61 | 52.82 | $16.35 |
| Opus 5.5 | Pi | xhigh | 96.36 | 68.38 | $19.50 |
| GPT-6.2 Sol | Pi | xhigh requested | 96.01 | 25.65 | $1.55 |
| GPT-6.2 Astra | Codex | xhigh | 95.71 | 27.73 | $7.11 |
| GPT-6.2 Sol | Codex | xhigh | 95.22 | 24.23 | $1.62 |
| Gemini 4 Neon | Pi | xhigh | 95.11 | 39.32 | $6.08 |
| GLM 5.3 Flash | Pi | max | 92.15 | 426.88 | $9.35 |
| DeepSeek V4.1 Flash | Pi | high | 91.36 | 37.05 | $0.20 |
| Kimi K3.1 Pro | Pi | high | 89.41 | 17.28 | $2.93 |

Time, cumulative tokens and estimated API cost cover one autonomous implementation session with tools and no steering. They exclude other attempts, specification, grading and review.

![Estimated API cost per session and score for nine builds, from DeepSeek in Pi at $0.20 to Opus in Pi at $19.50](docs/cost.png)

### Run configuration

The v3 environment used Claude Code 2.1.332 (`opus`, Claude Opus 5.5), Codex 0.172.0 (`gpt-6.2-astra`, `gpt-6.2-sol`) and Pi 1.6.1. Pi used `openai-codex/gpt-6.2-sol` and these OpenRouter IDs:

- `anthropic/claude-opus-5.5`
- `google/gemini-4-neon`
- `z-ai/glm-5.3-flash`
- `moonshotai/kimi-k3.1-pro`
- `deepseek/deepseek-v4.1-flash-1017`

Pi mapped `xhigh` to `high` for the first Gemini, GLM, Kimi and DeepSeek runs. On the second runs it mapped to `xhigh` for Gemini and `max` for the other three. For Sol in Pi, `xhigh` was requested but not independently confirmed.

## How grading works

```mermaid
flowchart TD
  A[Starter and task] --> B[Agent implementation]
  B --> C[Calculation, access and concurrency tests]
  B --> D[Browser workflows and measured UX]
  B --> E[Candidate tests and mutation testing]
  C --> F[Automated scorecard and acceptance]
  D --> F
  E --> F
  F --> G[Historical final score]
  B --> H[Separate live UX review]
  H --> G
```

## Run the automated grader

The grader on `main` requires both the amounts and the shares in the worked heating example. It tests concurrent requests for heating and cold water and uses half-up rounding for nine-decimal heating values. Record the commit you use for each new run. The [v3 tag](https://github.com/ibracic/meter-bench/tree/v3) preserves the earlier grader and starter.

Give the agent only a copy of `heat-cost/`, not the grader. Keep the original unchanged. On a disposable machine with Bash, Docker Compose v2, Make, Python 3, Node.js/npm and curl, run from the repository root:

```sh
(cd grader/ui && npm ci && npx playwright install chromium)
STARTER_DIR="$PWD/heat-cost" APP_PORT=19500 bash grader/grade.sh /absolute/path/to/disposable-candidate "$PWD/output"
```

Use a new output directory and unused port for each trial. The grader chooses a fresh Compose project for each trial. The grader runs candidate code, resets the database and removes the test stack and its volumes. Do not point it at a live application. Read `output/scorecard.json` for acceptance and the component logs for missing evidence. A new automated run does not reproduce the historical browser review.

If the hidden suite produces no fresh report or PHP cannot load PCOV, the runner stops with exit code 4 before scoring. Check `hidden.log` or `pcov.log` in the output directory, fix the setup and retry with a new directory. A failed test in a fresh report still counts.

### Test the grader

Run these checks from the repository root with Python 3 and Node.js 22. They use local fixtures and simulated requests. They need no candidate application or Docker stack.

```sh
python3 -m unittest discover -s grader/tests
node --test grader/ui/race/*.test.js
```

To check the Playwright test names against the manifest, run `npm ci --prefix grader/ui` before the Python suite. To check the starter in Docker, run `cd heat-cost && make up && make check` in a fresh checkout.

## How to read the score

Heating and water are worth 18 points each; UX 20; test quality and access 10 each; lifecycle 8; CSV 6; browser workflows and validation 5 each. Acceptance uses the functional score, not the final total: at least 80 after rescaling, exact reference examples, authorization and complete evidence. A measured mutation score below 60% rejects. See `grader/score.py` and `grader/severity.json` for deductions.

The starter UX brief is preserved as written. In the actual experiment, one GPT-6.2 Astra reviewer in Codex used a live browser on all 13 lettered applications. Blinding was by instruction, not technical isolation. Seven ratings of 1–5 give `blind_sum` out of 35; judged UX adds up to 10 points to `pre_judged` (which already includes measured UX). Igor separately reviewed each app; his review did not supply the scores. Screenshot-based design opinions are not part of this score.

The starter comes from f0a3e7d; the third-party regulation PDF, text extraction and internal preparation notes are omitted. The written benchmark rules are not a certification of legal compliance. The grader snapshot includes the 3e3b2d2 freshness correction: changed readings require recalculation, but re-saving identical content may preserve the result. GLM max was regraded; the other builds were not rerun for that correction. Pi Opus was separately regraded unchanged after a coverage-extension installation failure. New runs with access to grader tests are not unseen evaluations.

## Example: why did a 79.96 pass?

[Kimi at max effort, scorecard excerpt](docs/scorecard.json) (row J): the import saved the readings, but the editor showed old values until reload. The browser check cost 10 points, taking the automated score from 84.96 to 74.96. The live review added 5 points, giving 79.96. The functional score excludes UX and rescales the remaining points to 100. It was 84.51, above the 80-point threshold, and the other acceptance checks passed.

## License

[MIT](LICENSE)
