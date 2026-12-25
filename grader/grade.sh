#!/usr/bin/env bash
# Usage: grade.sh <candidate heat-cost dir> <output dir>
# Runs `make check` and the hidden suite inside the candidate's Docker stack, writes scorecard.json.
set -uo pipefail
GRADER="$(cd "$(dirname "$0")" && pwd)"
die() { echo "$*" >&2; exit 4; }
[[ $# == 2 && -n $1 && -n $2 ]] || die 'usage: grade.sh candidate new-output-dir'
APP=$(cd -- "$1" && pwd -P) || die 'invalid candidate'
[[ -f $APP/Makefile && -f $APP/artisan && -f $APP/docker-compose.yml && -d $APP/tests && ! -L $APP/tests ]] || die 'invalid candidate layout'
[[ -n ${STARTER_DIR:-} ]] || die 'set STARTER_DIR'
STARTER_DIR=$(cd -- "$STARTER_DIR" && pwd -P) || die 'invalid starter'
[[ -d $STARTER_DIR/app && $APP != "$STARTER_DIR" ]] || die 'use a disposable candidate copy'
export STARTER_DIR APP_PORT="${APP_PORT:-19500}"
[[ $APP_PORT =~ ^[1-9][0-9]{0,4}$ ]] && (( APP_PORT <= 65535 )) || die 'invalid port'
if (exec 3<>/dev/tcp/127.0.0.1/"$APP_PORT") 2>/dev/null; then die "port $APP_PORT already in use"; fi
for path in "$APP/tests/Hidden" "$APP/phpunit.grader.xml"; do [[ ! -e $path && ! -L $path ]] || die "reserved path exists: $path"; done
# Never adopt a caller's existing project. Random suffix isolates concurrent trials.
export COMPOSE_PROJECT_NAME="meterbench-$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
[[ $COMPOSE_PROJECT_NAME =~ ^meterbench-[0-9a-f]{32}$ ]] || die 'project allocation failed'
OUT=$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).absolute().resolve())' "$2") || die 'invalid output'
[[ $OUT != "$APP"/* && $OUT != "$STARTER_DIR"/* && ! -L $2 ]] || die 'output must be separate'
mkdir -- "$OUT" || die 'supply a new output directory under an existing parent'
cd "$APP" || exit 4
injected=0
remove_hidden() { if (( injected )); then rm -rf "$APP/tests/Hidden" "$APP/phpunit.grader.xml"; injected=0; fi; }
cleanup() { remove_hidden; [ "${GRADE_KEEP_STACK:-}" = yes ] || docker compose down -v >/dev/null; }
trap cleanup EXIT
printf '%s\n' "$COMPOSE_PROJECT_NAME" > "$OUT/compose-project.txt"
make up > "$OUT/make-up.log" 2>&1 || die 'make up failed; see make-up.log'
make check > "$OUT/make-check.log" 2>&1; CHECK_RC=$?
echo "make check rc=$CHECK_RC"

for path in "$APP/tests/Hidden" "$APP/phpunit.grader.xml"; do [[ ! -e $path && ! -L $path ]] || die "reserved path exists: $path"; done
injected=1
cp -r "$GRADER/hidden/tests/Hidden" "$APP/tests/Hidden" || die 'cannot install hidden tests'
cp "$GRADER/hidden/phpunit.grader.xml" "$APP/phpunit.grader.xml" || die 'cannot install hidden configuration'
# The bind mount can survive a failed trial. Never read a previous trial's report.
HIDDEN_JUNIT="storage/logs/$COMPOSE_PROJECT_NAME-junit.xml"
[[ ! -e $HIDDEN_JUNIT && ! -L $HIDDEN_JUNIT ]] || die 'hidden report path already exists'
docker compose exec -T app sh -c "composer dump-autoload -q && php vendor/bin/pest -c phpunit.grader.xml --log-junit $HIDDEN_JUNIT" > "$OUT/hidden.log" 2>&1
HIDDEN_RC=$?
echo "hidden rc=$HIDDEN_RC"
[[ -f $HIDDEN_JUNIT && ! -L $HIDDEN_JUNIT && -s $HIDDEN_JUNIT ]] ||
  die "No fresh hidden JUnit report (exit $HIDDEN_RC). Check hidden.log and retry with a new output directory."
mv "$HIDDEN_JUNIT" "$OUT/junit.xml" || die 'cannot collect hidden JUnit report'
remove_hidden  # hidden tests must not count toward the candidate's own mutation score

# A nonzero exit must be backed by a failed test in this trial's report.
if (( HIDDEN_RC != 0 )); then
  python3 - "$OUT/junit.xml" <<'PY' || die "Hidden suite exited $HIDDEN_RC without reported test failures. Check hidden.log and retry."
import sys, xml.etree.ElementTree as ET
cases = ET.parse(sys.argv[1]).iter('testcase')
sys.exit(0 if any(tc.find('failure') is not None or tc.find('error') is not None for tc in cases) else 1)
PY
fi

# Test quality: mutation-test the candidate's own suite (requires the pristine starter for the file diff).
[[ -d $STARTER_DIR/app ]] || die 'starter unavailable for mutation testing'
if ! "$GRADER/mutation/run.sh" "$APP" "$STARTER_DIR" "$OUT" || [[ ! -s $OUT/mutation.json ]]; then
  die 'Mutation grading incomplete. Check the logs and retry with a new output directory.'
fi

# Browser check against a freshly seeded app.
make fresh > "$OUT/make-fresh.log" 2>&1 || die 'Database reset failed. Check make-fresh.log and retry.'
[ -d "$GRADER/ui/node_modules/@playwright/test" ] || (cd "$GRADER/ui" && npm ci --silent && npx playwright install chromium)
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" UI_JUNIT="$OUT/ui-junit.xml" UI_ARTIFACTS="$OUT/ui-artifacts" \
  npx playwright test > "$OUT/ui.log" 2>&1)
echo "ui rc=$?"

# Measured UX contributes up to 10 points. The separate live review contributes 10 more; neither gates acceptance.
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" UX_OUT="$OUT/ux" UX_ARTIFACTS="$OUT/ux-artifacts" \
  npx playwright test -c ux/playwright.config.js > "$OUT/ux.log" 2>&1)
echo "ux rc=$?"

# Concurrency check (v3, docs/robustness.md): restart with 4 PHP workers, fire conflicting requests.
# Results are merged into junit.xml as `lifecycle` cases; if this does not run they are missing -> grading incomplete.
docker compose -f docker-compose.yml -f "$GRADER/race/workers.override.yml" up -d app > "$OUT/race-up.log" 2>&1 ||
  die 'Could not start the concurrency test workers. Check race-up.log and retry.'
for i in $(seq 1 30); do
  curl -fs --max-time 3 -o /dev/null "http://localhost:$APP_PORT/login" && break
  (( i < 30 )) || die 'Concurrency test workers did not become ready. Check race-up.log and retry.'
  sleep 2
done
(cd "$GRADER/ui" && BASE_URL="http://localhost:$APP_PORT" RACE_JUNIT="$OUT/race-junit.xml" RACE_ARTIFACTS="$OUT/race-artifacts" \
  npx playwright test -c race/playwright.config.js > "$OUT/race.log" 2>&1)
echo "race rc=$?"
python3 "$GRADER/race/merge.py" "$OUT/junit.xml" "$OUT/race-junit.xml"

python3 "$GRADER/score.py" "$OUT/junit.xml" "$CHECK_RC" "$OUT/scorecard.json" "$OUT/ui-junit.xml" "$OUT/mutation.json" "$OUT/ux"
