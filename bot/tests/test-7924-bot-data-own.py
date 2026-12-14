"""
test-7924-bot-data-own.py

Issue #7924. Every harness that loads the bot gives it a data folder of its
own, so no harness writes roots.pem into the checkout's bot folder.

The bot writes roots.pem into its data folder at every start (bot_base.py).
With THORNSWOOD_BOT_DATA unset and no bot/data, that folder is bot/ in the
checkout, and the gate runs harnesses side by side: on PR #7923's run
46535526611 two of them replaced bot/roots.pem through the same roots.pem.tmp
at once, and test-3147-lines stopped at import with "[WinError 5] Access is
denied".

What this checks:
  1. harness_bot.whole(), with no THORNSWOOD_BOT_DATA, names a folder of the
     harness's own under the temp folder before the bot loads (a stand-in
     bot.py records what it was handed), never one in the checkout, and the
     folder is gone once the harness ends;
  2. a folder the harness names is the one the bot gets, and it is left;
  3. outside bot/, nothing loads the bot but through harness_bot.whole(): no
     harness, script or site test imports bot itself;
  4. the bot harness runner and the test-task check name a data folder for
     the harnesses in bot/tests, which import the bot themselves.

Never connects to anything. Needs no library the bot installs.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import re
import shutil
import subprocess
import tempfile

ROOT = os.path.dirname(HERE)

PASS = []
FAIL = []


def yes(what, cond, said=''):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what + ('' if cond or not said else '\n      ' + said))


def inside(path, folder):
    path = os.path.normcase(os.path.realpath(path))
    folder = os.path.normcase(os.path.realpath(folder))
    return path == folder or path.startswith(folder + os.sep)


# A harness, in a process of its own: a stand-in bot.py, found before the
# real one, writes down the data folder it was handed as it loads. whole()
# then looks for the real bot's modules, which the stand-in did not load, and
# stops; what matters is what the bot saw as it loaded.
RUN = r'''
import os, sys
fake, here = sys.argv[1], sys.argv[2]
sys.path.insert(0, fake)
sys.path.append(here)
import harness_bot
try:
    harness_bot.whole()
except KeyError:
    pass
'''


def harness(named):
    fake = tempfile.mkdtemp(prefix='tw-7924-')
    seen = os.path.join(fake, 'seen.txt')
    with open(os.path.join(fake, 'bot.py'), 'w', encoding='utf-8') as f:
        f.write('import os\n'
                'with open(%r, "w", encoding="utf-8") as f:\n'
                '    f.write(os.environ.get("THORNSWOOD_BOT_DATA") or "")\n' % seen)
    env = dict(os.environ)
    env.pop('THORNSWOOD_BOT_DATA', None)
    if named:
        env['THORNSWOOD_BOT_DATA'] = named
    run = subprocess.run([sys.executable, '-c', RUN, fake, HERE], env=env, capture_output=True, text=True, timeout=60)
    got = None
    if os.path.exists(seen):
        with open(seen, encoding='utf-8') as f:
            got = f.read()
    shutil.rmtree(fake, ignore_errors=True)
    return run, got


# 1. No folder named: one of the harness's own, under temp, gone after.
run, got = harness(None)
yes('1 with no data folder named, the bot is handed one as it loads', bool(got), run.stdout + run.stderr)
if got:
    yes('1 that folder is under the temp folder, not in the checkout',
        inside(got, tempfile.gettempdir()) and not inside(got, ROOT), got)
    yes('1 and it is gone once the harness has ended', not os.path.exists(got), got)
yes('1 the harness ended cleanly', run.returncode == 0, run.stdout + run.stderr)

# 2. A folder the harness names is the bot's, and it stays.
named = tempfile.mkdtemp(prefix='tw-7924-named-')
run, got = harness(named)
yes('2 a folder the harness names is the one the bot is handed', got == named, repr(got))
yes('2 and it is left for the harness that named it', os.path.isdir(named))
shutil.rmtree(named, ignore_errors=True)

# 3. Outside bot/ nothing imports the bot itself, so every harness that loads
# it goes through whole() above.
LOADS = re.compile(r'(?<![\w.])(?:import\s+bot|from\s+bot\s+import)(?![\w])|import_module\(\s*[\'"]bot[\'"]|__import__\(\s*[\'"]bot[\'"]')
SKIP = {'.git', 'node_modules', 'bot'}
found = []
for top, dirs, files in os.walk(ROOT):
    dirs[:] = [d for d in dirs if not (d in SKIP and top == ROOT) and d not in ('.git', 'node_modules')]
    for name in files:
        if not name.endswith(('.py', '.js', '.ps1', '.psm1', '.yml', '.sh', '.cs')):
            continue
        path = os.path.join(top, name)
        try:
            with open(path, encoding='utf-8', errors='replace') as f:
                text = f.read()
        except OSError:
            continue
        for m in LOADS.finditer(text):
            line = text.count('\n', 0, m.start()) + 1
            found.append('%s:%d' % (os.path.relpath(path, ROOT), line))
yes('3 outside bot/, nothing imports the bot but harness_bot.whole()', not found, ', '.join(found))


# 4. The harnesses in bot/tests import the bot themselves: what runs them
# names a data folder.
def reads(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


yes("4 Run-BotHarnesses.ps1 hands every bot harness a data folder of the run's own",
    "$start.Environment['THORNSWOOD_BOT_DATA'] = $scratch" in reads('scripts/dev/Run-BotHarnesses.ps1'))
tasks = reads('.github/workflows/test-tasks.yml')
yes('4 test-tasks.yml names one for test-5199-pr-tasks.py',
    tasks.count('THORNSWOOD_BOT_DATA: ${{ runner.temp }}/bot-data') >= 1 and 'bot/tests/test-5199-pr-tasks.py' in tasks)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
