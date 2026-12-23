"""
salvaged-list-cases.py, run by game\\tests\\test-4354-salvaged-list.js

Issue #4354. scripts\\mods\\content-salvaged.json says what became of every
record salvaged from another server's plugin (#2553). It once said too which
of the salvaged cells Thornswood has something in, and so had to be written
again whenever a station, a coach driver or a dungeon came into another one
(#1387, #10078, #10086). This holds that it never needs to be:

  A. every salvaged cell and worldspace has the winning master's own hash, and
     no row's reason names a table of the game that moves;
  B. Add-ContentRecords.py takes each of them as Bethesda's by that hash;
  C. a run with no history says it needs a full clone and writes nothing.

It reads no built content and no game, so a pull request's own checks run it.
Copies go to a temporary folder (TEST_TMP if set) and are removed.
"""

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
MODS = os.path.join(ROOT, 'scripts', 'mods')

passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def read(path):
    with open(path, 'rb') as f:
        return f.read()


rows = json.loads(read(os.path.join(MODS, 'content-salvaged.json')).decode('utf-8'))['records']
worlds = [r for r in rows if r['type'] in ('CELL', 'WRLD') and r['disposition'] != 'gone before #2553']
yes('A every salvaged cell and worldspace is Bethesda\'s, with the winning master\'s hash (%d)' % len(worlds),
    len(worlds) > 100 and all(r['disposition'] == "Bethesda's" and
                              re.match('[0-9a-f]{64}$', r.get('bethesdaSha256', '')) for r in worlds))
yes('A and none says which of the world\'s tables names it',
    not [r['formId'] for r in worlds if re.search('station-sites|village-drivers|dungeon-tiers', r['why'])])

spec = importlib.util.spec_from_file_location('add_content_records', os.path.join(MODS, 'Add-ContentRecords.py'))
content = importlib.util.module_from_spec(spec)
spec.loader.exec_module(content)
masters = list(content.PLUGIN_MASTERS)
register = content.read_register(masters)
yes('B the content tool takes every one of them as Bethesda\'s, by that hash',
    all(register['bethesda'].get(content.local_fid(r['formId'], masters, content.PLUGIN)) == r.get('bethesdaSha256')
        for r in worlds))

tmp_root = os.environ.get('TEST_TMP') or tempfile.gettempdir()
os.makedirs(tmp_root, exist_ok=True)
dest = tempfile.mkdtemp(prefix='ts-4354-', dir=tmp_root)
try:
    # Files only, no .git: what the box gets.
    into = os.path.join(dest, 'scripts', 'mods')
    os.makedirs(into)
    for name in ('List-SalvagedRecords.py', 'content-salvaged.json'):
        shutil.copyfile(os.path.join(MODS, name), os.path.join(into, name))
    was = read(os.path.join(into, 'content-salvaged.json'))
    # git looks upwards for a repository; the copy is to have none.
    env = dict(os.environ, GIT_CEILING_DIRECTORIES=os.path.dirname(dest))
    c = subprocess.run([sys.executable, os.path.join(into, 'List-SalvagedRecords.py'), '--masters', dest],
                       cwd=dest, capture_output=True, text=True, env=env)
    said = c.stdout + c.stderr
    yes('C with no history the tool stops and says it needs a full clone (exit %d)' % c.returncode,
        c.returncode != 0 and 'STOP.' in said and 'full clone' in said)
    yes('C and writes nothing', read(os.path.join(into, 'content-salvaged.json')) == was)
finally:
    shutil.rmtree(dest, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
