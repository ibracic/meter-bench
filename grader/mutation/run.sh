#!/usr/bin/env bash
# Usage: mutation/run.sh <candidate heat-cost dir> <pristine starter heat-cost dir> <output dir>
# Mutation-tests the candidate's OWN test suite against its domain code (published rule in TASK.md):
# PHP files under app/ that are new or changed vs the starter, excluding app/Http, app/Models,
# app/Policies, app/Providers and app/Console. Uncovered mutants count as surviving (--everything).
# Writes <out>/mutation.json. A grader setup failure requires a retry and exits 4.
set -uo pipefail
APP="$(cd "$1" && pwd)"; STARTER="$(cd "$2" && pwd)"; OUT="$(mkdir -p "$3" && cd "$3" && pwd)"
cd "$APP"
files=()
while IFS= read -r f; do
  case "$f" in app/Http/*|app/Models/*|app/Policies/*|app/Providers/*|app/Console/*) continue;; esac
  cmp -s "$f" "$STARTER/$f" || files+=("$f")
done < <(find app -name '*.php' | sort)
# Bash 3.2 treats expanding an empty array under nounset as an error.
if [ ${#files[@]} -eq 0 ]; then
  : > "$OUT/mutation-files.txt"
  echo '{"files":[],"total":0,"tested":0,"untested":0,"uncovered":0,"timeout":0,"score":0.0,"note":"no domain files"}' > "$OUT/mutation.json"; exit 0
fi
printf '%s\n' "${files[@]}" > "$OUT/mutation-files.txt"
# Install as root, then verify the driver under the same PHP user and flags as Pest.
if ! docker compose exec -T -u root app sh -c '
  php -m | grep -qix pcov || (
    apt-get update -qq &&
    apt-get install -y -qq $PHPIZE_DEPS &&
    pecl install pcov &&
    docker-php-ext-enable pcov
  )' > "$OUT/pcov.log" 2>&1 ||
   ! docker compose exec -T app php -d pcov.enabled=1 -r '
     if (!extension_loaded("pcov") || !ini_get("pcov.enabled")) {
         fwrite(STDERR, "PCOV is missing or disabled for the application user.\n");
         exit(1);
     }' >> "$OUT/pcov.log" 2>&1; then
  python3 - "$OUT" <<'PY'
import json, pathlib, sys
out = pathlib.Path(sys.argv[1])
report = dict(files=(out / 'mutation-files.txt').read_text().splitlines(), failure='setup_failed',
              note='PCOV setup failed. Check pcov.log and retry.')
(out / 'mutation.json').write_text(json.dumps(report, indent=1))
print(report['note'], file=sys.stderr)
PY
  exit 4
fi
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
