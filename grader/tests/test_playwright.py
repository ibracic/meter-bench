"""Verify the JUnit names Playwright will emit without launching a browser."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET


GRADER = Path(__file__).resolve().parents[1]
UI = GRADER / 'ui'
PLAYWRIGHT = UI / 'node_modules/.bin/playwright'


@unittest.skipUnless(PLAYWRIGHT.exists(), 'run npm ci --prefix grader/ui for Playwright discovery')
class PlaywrightManifestTests(unittest.TestCase):
    def test_browser_and_concurrency_titles(self):
        manifest = json.loads((GRADER / 'test-manifest.json').read_text())
        races = [name for name in manifest['hidden'] if name.startswith('`lifecycle` concurrent ')]
        for kind, config, expected in [('UI', 'playwright.config.js', manifest['ui']),
                                       ('RACE', 'race/playwright.config.js', races)]:
            with self.subTest(suite=kind), tempfile.TemporaryDirectory() as tmp:
                report = Path(tmp) / 'discovery.xml'
                env = {**os.environ, f'{kind}_JUNIT': str(report), f'{kind}_ARTIFACTS': tmp}
                subprocess.run([PLAYWRIGHT, 'test', '-c', config, '--list'], cwd=UI, env=env,
                               check=True, stdout=subprocess.DEVNULL, timeout=60)
                titles = [case.get('name') for case in ET.parse(report).iter('testcase')]
                self.assertCountEqual(titles, expected)
