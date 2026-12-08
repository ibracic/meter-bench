#!/usr/bin/env python3
"""Append race test cases to the hidden JUnit report (idempotent). Missing race report -> nothing appended."""
import sys, xml.etree.ElementTree as ET
hidden, race = sys.argv[1], sys.argv[2]
try:
    tree = ET.parse(hidden)
except Exception:
    sys.exit(0)  # hidden suite crashed; score.py already rejects
root = tree.getroot()
target = root.find('testsuite') if root.tag == 'testsuites' and root.find('testsuite') is not None else root
for tc in list(root.iter('testcase')):
    if tc.get('race') == '1':
        for parent in root.iter():
            if tc in list(parent):
                parent.remove(tc)
try:
    cases = list(ET.parse(race).getroot().iter('testcase'))
except Exception:
    cases = []
for tc in cases:
    tc.set('race', '1')
    target.append(tc)
tree.write(hidden)
print(f'merged {len(cases)} race cases')
