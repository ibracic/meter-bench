"""Exercise the shell runners against a disposable candidate and simulated tools."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET


GRADER = Path(__file__).resolve().parents[1]


class RunnerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.app = self.root / 'candidate'
        self.starter = self.root / 'starter'
        self.out = self.root / 'output'
        for directory in (self.app / 'tests', self.app / 'storage/logs', self.app / 'app',
                          self.starter / 'app', self.root / 'bin'):
            directory.mkdir(parents=True)
        for name in ('Makefile', 'artisan', 'docker-compose.yml', 'app/Billing.php'):
            (self.app / name).touch()

        # Keep the real grading, race merge and score logic. Supply only external tool outputs.
        manifest = json.loads((GRADER / 'test-manifest.json').read_text())
        suites = {kind: ET.Element('testsuite') for kind in ('hidden', 'ui', 'race')}
        for kind, names in manifest.items():
            for name in names:
                target = 'race' if ' concurrent ' in name else kind
                ET.SubElement(suites[target], 'testcase', name=name)
        for kind, suite in suites.items():
            ET.ElementTree(suite).write(self.root / f'{kind}.xml')

        (self.root / 'bin/python3').symlink_to(sys.executable)
        for command in ('curl', 'npm'):
            self.fake(command, 'exit 0')
        self.fake('make', 'if [ "$1" = fresh ]; then exit "${FRESH_RC:-0}"; fi')
        self.fake('npx', '''
            if [ -n "$UI_JUNIT" ]; then cp "$SIM/ui.xml" "$UI_JUNIT"; fi
            if [ -n "$RACE_JUNIT" ]; then cp "$SIM/race.xml" "$RACE_JUNIT"; fi
        ''')
        self.fake('docker', r'''
            args="$*"
            case "$args" in
              *workers.override.yml*) exit "${WORKERS_RC:-0}";;
              *--log-junit*)
                report=${args##* }
                echo "$report" >> "$SIM/paths"
                if [ "$NO_REPORT" != yes ]; then cp "$SIM/hidden.xml" "$report"; fi
                exit "${HIDDEN_RC:-0}";;
              *'pecl install pcov'*) exit "${INSTALL_RC:-0}";;
              *'app php -d pcov.enabled=1'*'extension_loaded("pcov")'*) exit "${PCOV_RC:-0}";;
              *'php artisan test'*) exit "${BASELINE_RC:-0}";;
              *--mutate*) echo 'Mutations: 5 tested'; echo 'Score: 100%';;
            esac
        ''')

    def fake(self, name, script):
        path = self.root / 'bin' / name
        path.write_text('#!/bin/sh\nset -e\n' + script + '\n')
        path.chmod(0o755)

    def grade(self, **overrides):
        env = dict(PATH=f'{self.root}/bin:/bin:/usr/bin', SIM=str(self.root),
                   STARTER_DIR=str(self.starter), APP_PORT='1', PYTHONDONTWRITEBYTECODE='1')
        return subprocess.run(['/bin/bash', GRADER / 'grade.sh', self.app, self.out],
                              env={**env, **overrides}, capture_output=True, text=True, timeout=15)

    def test_failed_launch_cannot_reuse_previous_pass(self):
        result = self.grade()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(json.loads((self.out / 'scorecard.json').read_text())['accepted'])
        first = (self.root / 'paths').read_text().strip()
        passed = (self.out / 'junit.xml').read_bytes()
        # Leave both the old fixed filename and the previous trial's report behind.
        for name in ('storage/logs/grader-junit.xml', first):
            (self.app / name).write_bytes(passed)
        self.out = self.root / 'retry'
        result = self.grade(NO_REPORT='yes', HIDDEN_RC='2')
        self.assertEqual(result.returncode, 4, result.stderr)
        self.assertIn('No fresh hidden JUnit', result.stderr)
        self.assertNotEqual((self.root / 'paths').read_text().splitlines()[-1], first)
        self.assertFalse((self.out / 'junit.xml').exists())
        self.assertFalse((self.out / 'scorecard.json').exists())
        self.assertFalse((self.app / 'tests/Hidden').exists())
        self.assertFalse((self.app / 'phpunit.grader.xml').exists())

    def test_failed_test_with_fresh_report_is_scored(self):
        tree = ET.parse(self.root / 'hidden.xml')
        ET.SubElement(tree.find("testcase[@name='`calc` → it amounts golden']"), 'failure')
        tree.write(self.root / 'hidden.xml')
        result = self.grade(HIDDEN_RC='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        card = json.loads((self.out / 'scorecard.json').read_text())
        self.assertTrue(card['grading_complete'])
        self.assertFalse(card['accepted'])
        self.assertFalse(card['golden_exact'])

    def test_empty_report_even_with_success_exit_requires_retry(self):
        (self.root / 'hidden.xml').write_bytes(b'')
        result = self.grade()
        self.assertEqual(result.returncode, 4, result.stderr)
        self.assertIn('No fresh hidden JUnit', result.stderr)
        self.assertFalse((self.out / 'scorecard.json').exists())

    def test_nonzero_exit_with_all_green_report_requires_retry(self):
        result = self.grade(HIDDEN_RC='2')
        self.assertEqual(result.returncode, 4, result.stderr)
        self.assertIn('without reported test failures', result.stderr)
        self.assertFalse((self.out / 'scorecard.json').exists())

    def test_missing_pcov_requires_retry_before_candidate_tests(self):
        for failure in ('INSTALL_RC', 'PCOV_RC'):
            with self.subTest(failure=failure):
                self.out = self.root / failure
                result = self.grade(**{failure: '1'})
                self.assertEqual(result.returncode, 4, result.stderr)
                self.assertIn('PCOV setup failed', result.stderr)
                report = json.loads((self.out / 'mutation.json').read_text())
                self.assertEqual(report['failure'], 'setup_failed')
                self.assertNotIn('score', report)
                self.assertFalse((self.out / 'mutation-baseline.log').exists())
                self.assertFalse((self.out / 'mutation.log').exists())
                self.assertFalse((self.out / 'scorecard.json').exists())

    def test_failing_candidate_suite_still_counts_after_pcov_setup(self):
        result = self.grade(BASELINE_RC='1')
        self.assertEqual(result.returncode, 0, result.stderr)
        card = json.loads((self.out / 'scorecard.json').read_text())
        self.assertEqual(card['mutation']['failure'], 'own_suite_red')
        self.assertEqual(card['penalty'], 3)

    def test_failed_reset_or_worker_restart_cannot_produce_a_score(self):
        for failure, log in [('FRESH_RC', 'make-fresh.log'), ('WORKERS_RC', 'race-up.log')]:
            with self.subTest(failure=failure):
                self.out = self.root / failure
                result = self.grade(**{failure: '1'})
                self.assertEqual(result.returncode, 4, result.stderr)
                self.assertIn(log, result.stderr)
                self.assertFalse((self.out / 'race-junit.xml').exists())
                self.assertFalse((self.out / 'scorecard.json').exists())

    def test_no_changed_domain_files_write_zero_mutants(self):
        (self.starter / 'app/Billing.php').touch()
        result = self.grade()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads((self.out / 'mutation.json').read_text())
        self.assertEqual(report['files'], [])
        self.assertEqual(report['total'], 0)
        self.assertEqual((self.out / 'mutation-files.txt').read_text(), '')
        self.assertFalse((self.out / 'pcov.log').exists())
