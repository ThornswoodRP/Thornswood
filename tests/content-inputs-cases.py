"""
content-inputs-cases.py

    python tests/content-inputs-cases.py

Run by tests/test-11023-content-inputs.js, which the gate starts.

#11023: the content key is the sha256 of every input of the box's content
build (scripts/mods/ContentPaths.ps1, Get-ThornswoodContentPaths), and a
change to any input makes the box build all the content again, 13 to 17
minutes for every queued merge. Until 29 Dec 2026 all of scripts/dev was
one input, 255 files of which the chain runs about 138, so a change to any
of the others asked for a build. Now the key takes the scripts the chain
loads. An input too many costs a build; one too few would let the box reuse
a build the change should have made again, so this holds the list to what
Python itself says the builders import, a reading that does not share the
reader's own rules:

  1. Every Python builder of content-tables.json, its uses, and the plugin
     builder ahead of the chain (scripts/mods/Add-ContentRecords.py) are
     inputs, and so is every module of the repository each one imports,
     as Python's modulefinder follows them.
  2. scripts/dev and records as folders are no input, and a file of them
     that nothing loads or names is not one either: a release note's picture
     record is no input, the habitat record Build-NpcPopulation.py reads is.
  3. A builder that names another file of scripts/dev in a quoted string
     (one it runs, or a list it reads) makes that file an input, in a
     scratch copy where a builder is given such a line; a name in a comment
     does not.

Needs python and pwsh. No game, no network.
"""
import json
import modulefinder
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
failed = 0
passed = 0


def check(name, ok, why=''):
    global failed, passed
    if ok:
        passed += 1
        print('PASS  ' + name)
    else:
        failed += 1
        print('FAIL  ' + name + (': ' + why if why else ''))


def content_paths(repo, tool='scripts/mods/Add-ContentRecords.py'):
    line = ('. ./scripts/mods/ContentPaths.ps1; '
            '(Get-ThornswoodContentPaths -Repo $PWD.Path -Tool ' + tool + ').Paths -join "`n"')
    out = subprocess.run(['pwsh', '-NoProfile', '-Command', line], cwd=repo, capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit('Get-ThornswoodContentPaths stopped: ' + out.stderr.strip())
    return [p for p in out.stdout.split('\n') if p.strip()]


def under(paths, p):
    return any(p == x or p.startswith(x + '/') for x in paths)


if not shutil.which('pwsh'):
    print('SKIP  pwsh is not on this machine')
    sys.exit(0)

paths = content_paths(ROOT)
with open(os.path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), encoding='utf-8') as f:
    chain = json.load(f)
tools = ['scripts/mods/Add-ContentRecords.py']
for s in chain['steps']:
    for t in [s['tool']] + list(s.get('uses', [])):
        if t.endswith('.py') and t not in tools:
            tools.append(t)

# 1. What Python itself imports, from the folders the builders put on their path.
missing = []
for t in tools:
    if not under(paths, t):
        missing.append(t)
    search = [os.path.join(ROOT, os.path.dirname(t)), os.path.join(ROOT, 'scripts', 'dev'), os.path.join(ROOT, 'scripts', 'mods')]
    finder = modulefinder.ModuleFinder(path=search + sys.path[1:])
    try:
        finder.run_script(os.path.join(ROOT, t))
    except Exception as e:
        missing.append(t + ' (modulefinder: ' + str(e) + ')')
        continue
    for m in finder.modules.values():
        f = getattr(m, '__file__', None)
        if not f or not os.path.abspath(f).startswith(ROOT + os.sep):
            continue
        rel = os.path.relpath(os.path.abspath(f), ROOT).replace(os.sep, '/')
        if not under(paths, rel):
            missing.append(rel + ' (imported by ' + t + ')')
check('1. every Python builder (%d) and every module of the repository it imports is an input' % len(tools),
      not missing, ', '.join(sorted(set(missing))[:8]))

# 2. Not the folder, and not a file nothing loads.
dev = sorted(p for p in paths if p.startswith('scripts/dev/'))
check('2. scripts/dev as a folder is no input, only %d of its files' % len(dev), 'scripts/dev' not in paths and len(dev) > 0)
check('2. a file of it that nothing loads is no input (Audit-Temperature.js)', 'scripts/dev/Audit-Temperature.js' not in paths)
check('2. records as a folder is no input, and its picture records are not either',
      'records' not in paths and not any(p.startswith('records/news-pictures') for p in paths))
check('2. a record a builder reads is one (npc-habitats.json, load-order.json, asset-provenance.json)',
      all(r in paths for r in ['records/npc-habitats.json', 'records/load-order.json', 'records/asset-provenance.json']))

# 3. A file a builder names becomes one.
with tempfile.TemporaryDirectory() as tmp:
    for rel in ['scripts/mods', 'scripts/dev']:
        shutil.copytree(os.path.join(ROOT, rel), os.path.join(tmp, rel))
    tool = os.path.join(tmp, 'scripts', 'dev', 'Build-MerchantTables.js')
    with open(tool, 'a', encoding='utf-8') as f:
        f.write("\n// Audit-Temperature.js is named in this comment only\n")
    check('3. a name in a comment makes no input', 'scripts/dev/Audit-Temperature.js' not in content_paths(tmp))
    with open(tool, 'a', encoding='utf-8') as f:
        f.write("\nconst AFTER = path.join(__dirname, 'Audit-Temperature.js');\n")
    check('3. a builder that names Audit-Temperature.js in a string makes it an input', 'scripts/dev/Audit-Temperature.js' in content_paths(tmp))
    with open(tool, 'a', encoding='utf-8') as f:
        f.write("\nconst LIST = 'scripts/dev/Audit-Systems.js';\n")
    check('3. and so does its path from the root', 'scripts/dev/Audit-Systems.js' in content_paths(tmp))

print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
