#!/usr/bin/env bash
# Usage: grade.sh <candidate heat-cost dir> <output dir>
# Runs `make check` and the hidden suite inside the candidate's Docker stack, writes scorecard.json.
set -uo pipefail
GRADER="$(cd "$(dirname "$0")" && pwd)"
APP="$(cd "$1" && pwd)"; OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
cd "$APP"
export APP_PORT="${APP_PORT:-8000}"
remove_hidden() { rm -rf "$APP/tests/Hidden" "$APP/phpunit.grader.xml"; }
cleanup() { remove_hidden; [ "${GRADE_KEEP_STACK:-}" = yes ] || docker compose down -v >/dev/null 2>&1; }
trap cleanup EXIT
# Fail closed if another stack already holds the port: browser tests would otherwise hit the wrong app.
if (exec 3<>/dev/tcp/127.0.0.1/"$APP_PORT") 2>/dev/null; then echo "port $APP_PORT already in use; refusing to grade" | tee "$OUT/port-conflict.log"; exit 4; fi

make up > "$OUT/make-up.log" 2>&1; echo "make up rc=$?" | tee -a "$OUT/make-up.log"
make check > "$OUT/make-check.log" 2>&1; CHECK_RC=$?
echo "make check rc=$CHECK_RC"

remove_hidden
cp -r "$GRADER/hidden/tests/Hidden" "$APP/tests/Hidden"
cp "$GRADER/hidden/phpunit.grader.xml" "$APP/phpunit.grader.xml"
docker compose exec -T app sh -c 'composer dump-autoload -q && php vendor/bin/pest -c phpunit.grader.xml --log-junit storage/logs/grader-junit.xml' > "$OUT/hidden.log" 2>&1
echo "hidden rc=$?"
cp "$APP/storage/logs/grader-junit.xml" "$OUT/junit.xml" 2>/dev/null
remove_hidden  # hidden tests must not count toward the candidate's own mutation score

# Test quality: mutation-test the candidate's own suite (requires the pristine starter for the file diff).
if [ -n "${STARTER_DIR:-}" ] && [ -d "$STARTER_DIR/app" ]; then
  "$GRADER/mutation/run.sh" "$APP" "$STARTER_DIR" "$OUT"
else
  echo "STARTER_DIR unset or invalid: mutation report missing, run will be rejected" | tee "$OUT/mutation.log"
fi

# Browser check against a freshly seeded app.
make fresh > "$OUT/make-fresh.log" 2>&1
[ -d "$GRADER/ui/node_modules/@playwright/test" ] || (cd "$GRADER/ui" && npm ci --silent && npx playwright install chromium)
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" UI_JUNIT="$OUT/ui-junit.xml" UI_ARTIFACTS="$OUT/ui-artifacts" \
  npx playwright test > "$OUT/ui.log" 2>&1)
echo "ui rc=$?"

# UX measurements (benchmark v2): reporting only, never affects the score or acceptance.
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" UX_OUT="$OUT/ux" UX_ARTIFACTS="$OUT/ux-artifacts" \
  npx playwright test -c ux/playwright.config.js > "$OUT/ux.log" 2>&1)
echo "ux rc=$?"

# Concurrency check (v3, docs/robustness.md): restart with 4 PHP workers, fire conflicting requests.
# Results are merged into junit.xml as `lifecycle` cases; if this does not run they are missing -> grading incomplete.
docker compose -f docker-compose.yml -f "$GRADER/race/workers.override.yml" up -d app > "$OUT/race-up.log" 2>&1
for i in $(seq 1 30); do curl -fs -o /dev/null "http://localhost:$APP_PORT/login" && break; sleep 2; done
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" RACE_JUNIT="$OUT/race-junit.xml" RACE_ARTIFACTS="$OUT/race-artifacts" \
  npx playwright test -c race/playwright.config.js > "$OUT/race.log" 2>&1)
echo "race rc=$?"
python3 "$GRADER/race/merge.py" "$OUT/junit.xml" "$OUT/race-junit.xml"

SCORE_CMD="python3 \"$GRADER/score.py\" \"$OUT/junit.xml\" $CHECK_RC \"$OUT/scorecard.json\" \"$OUT/ui-junit.xml\" \"$OUT/mutation.json\" \"$OUT/ux\""
echo "$SCORE_CMD" > "$OUT/score-cmd.sh"  # re-run after blind UX judging (uxjudge/judge-batch.sh)
eval "$SCORE_CMD"
