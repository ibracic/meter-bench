#!/usr/bin/env bash
# Usage: mutation/run.sh <candidate heat-cost dir> <pristine starter heat-cost dir> <output dir>
# Mutation-tests the candidate's OWN test suite against its domain code (published rule in TASK.md):
# PHP files under app/ that are new or changed vs the starter, excluding app/Http, app/Models,
# app/Policies, app/Providers and app/Console. Uncovered mutants count as surviving (--everything).
# Writes <out>/mutation.json; fails closed: red own suite, nonzero exit, timeout or garbled output => total 0.
set -uo pipefail
APP="$(cd "$1" && pwd)"; STARTER="$(cd "$2" && pwd)"; OUT="$(mkdir -p "$3" && cd "$3" && pwd)"
cd "$APP"
files=()
while IFS= read -r f; do
  case "$f" in app/Http/*|app/Models/*|app/Policies/*|app/Providers/*|app/Console/*) continue;; esac
  cmp -s "$f" "$STARTER/$f" || files+=("$f")
done < <(find app -name '*.php' | sort)
printf '%s\n' "${files[@]}" > "$OUT/mutation-files.txt"
if [ ${#files[@]} -eq 0 ]; then
  echo '{"files":[],"total":0,"tested":0,"untested":0,"uncovered":0,"timeout":0,"score":0.0,"note":"no domain files"}' > "$OUT/mutation.json"; exit 0
fi
# Coverage driver is installed by the grader, not required from candidates.
docker compose exec -T -u root app sh -c 'php -m | grep -qi pcov || (apt-get update -qq >/dev/null && apt-get install -y -qq $PHPIZE_DEPS >/dev/null 2>&1; pecl install pcov >/dev/null 2>&1; docker-php-ext-enable pcov >/dev/null)' > "$OUT/pcov.log" 2>&1
# Published rule: the candidate's own suite must be green before mutation counts.
docker compose exec -T app sh -c 'php artisan test' > "$OUT/mutation-baseline.log" 2>&1; BASE_RC=$?
echo "mutation baseline rc=$BASE_RC"
if [ $BASE_RC -ne 0 ]; then
  python3 -c "import json,sys; json.dump(dict(files=open(sys.argv[1]).read().split(),total=0,tested=0,untested=0,uncovered=0,timeout=0,score=0.0,note='own test suite failed before mutation',failure='own_suite_red'),open(sys.argv[2],'w'),indent=1)" "$OUT/mutation-files.txt" "$OUT/mutation.json"; exit 0
fi
paths=$(IFS=,; echo "${files[*]}")
docker compose exec -T app sh -c "timeout ${MUTATION_TIMEOUT:-5400} php -d pcov.enabled=1 vendor/bin/pest --mutate --everything --no-cache --path='$paths'" > "$OUT/mutation.log" 2>&1
MUT_RC=$?
echo "mutation rc=$MUT_RC"
python3 - "$OUT" "$MUT_RC" <<'PY'
import json, re, sys, pathlib
out = pathlib.Path(sys.argv[1]); log = re.sub(r'\x1b\[[0-9;]*m', '', (out / 'mutation.log').read_text(errors='replace'))
files = (out / 'mutation-files.txt').read_text().split()
counts = {k: 0 for k in ('untested', 'uncovered', 'timeout', 'tested')}
m = re.search(r'Mutations:(.*)', log); s = re.search(r'Score:\s*([\d.]+)%', log)
if m:
    for n, k in re.findall(r'(\d+)\s+(untested|uncovered|timeout|tested)', m.group(1)): counts[k] = int(n)
total = sum(counts.values())
rc = int(sys.argv[2])
score = float(s.group(1)) if (m and s and total and rc == 0) else 0.0
note = None if rc == 0 else f'mutation run exited {rc} (crash or timeout)'
(out / 'mutation.json').write_text(json.dumps(dict(files=files, total=total if (s and rc == 0) else 0, score=score, rc=rc, note=note, failure=None if rc == 0 else 'run_failed', **counts), indent=1))
print(json.dumps(dict(total=total, score=score)))
PY
