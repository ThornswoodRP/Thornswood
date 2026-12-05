"""
test-7924-bot-data-own.py

Issue #7924. Importing the bot writes roots.pem into its data folder
(bot_base.py, ROOTS), and with no THORNSWOOD_BOT_DATA and no bot\\data that
folder is bot\\ in the checkout itself. The gate's harnesses load the bot
through harness_bot.whole() and named no folder, so two of them at once
replaced the same bot\\roots.pem, and on Windows one failed with
PermissionError [WinError 5] on the replace (measured on the gate,
Windows share 1 of 4, 30 Nov).

harness_bot.whole() now gives the bot a data folder of its own under the
temp folder when the harness names none, and keeps the one a harness names.

  1. A copy of the bot, loaded through whole() with no data folder named,
     writes nothing into the copy, and its folder is gone once it exits.
  2. Loaded with a data folder named, the bot uses that one.
  3. No harness outside bot\\tests loads the bot except through whole():
     a direct import there would write into the checkout again.

The copy of the bot is under the temp folder, so nothing here writes into
the checkout even before the fix. Never connects to anything.
"""
import os
import sys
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


def yes(what, cond, why=''):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what + (('\n      ' + why) if (why and not cond) else ''))


PROBE = ('import sys\n'
         'sys.path.insert(0, sys.argv[1])\n'
         'import harness_bot\n'
         'print(harness_bot.whole().DATA_DIR)\n')


def load(copy, data=None):
    """Loads the copy of the bot through whole() in a Python of its own, with
       THORNSWOOD_BOT_DATA set to data, or unset. (exit, stdout, stderr)"""
    env = dict(os.environ, DISCORD_TOKEN='not-a-real-token', PYTHONDONTWRITEBYTECODE='1')
    env.pop('THORNSWOOD_BOT_DATA', None)
    if data:
        env['THORNSWOOD_BOT_DATA'] = data
    r = subprocess.run([sys.executable, '-c', PROBE, copy], capture_output=True, text=True,
                       env=env, timeout=120)
    return r.returncode, r.stdout.strip().splitlines()[-1:] or [''], r.stderr


with tempfile.TemporaryDirectory(prefix='test-7924-') as scratch:
    copy = os.path.join(scratch, 'bot')
    shutil.copytree(HERE, copy, ignore=shutil.ignore_patterns(
        'tests', 'data', '__pycache__', 'roots.pem*', '*.png', '*.jpg', '*.gif'))

    # -------------------------------------------- 1. no data folder named --
    code, said, err = load(copy)
    used = said[0]
    yes('1 the bot loads through whole() with no data folder named', code == 0, err[-600:])
    yes('  and writes no roots.pem into its own folder',
        not os.path.exists(os.path.join(copy, 'roots.pem'))
        and not os.path.exists(os.path.join(copy, 'roots.pem.tmp')),
        'found in ' + copy)
    yes('  because its data folder is one of its own, outside the bot\'s',
        bool(used) and os.path.normcase(os.path.abspath(used)) != os.path.normcase(copy)
        and not os.path.normcase(os.path.abspath(used)).startswith(os.path.normcase(copy) + os.sep),
        'DATA_DIR was ' + repr(used))
    yes('  and that folder is gone once the harness ends',
        bool(used) and not os.path.exists(used), repr(used) + ' is still there')

    # ---------------------------------------------- 2. a data folder named --
    mine = os.path.join(scratch, 'named')
    os.mkdir(mine)
    code, said, err = load(copy, mine)
    yes('2 a data folder the harness names is the one the bot uses',
        code == 0 and os.path.normcase(said[0]) == os.path.normcase(mine)
        and os.path.exists(os.path.join(mine, 'roots.pem')), (said[0] + ' ' + err[-300:]).strip())

# ------------------------------- 3. only whole() loads the bot elsewhere --
# Python code that would run: a .py file's lines, and in a .js or .ps1 the
# probes they hand Python, which put the bot on the path on the same line,
# build their lines with \n, or list them one quoted line each. A line that
# only reads or writes the text "import bot_x" (test-5357 reads bot.py's
# import lines) is not one.
MOD = r'(?:bot|bot_[a-z0-9_]+)'
DIRECT = re.compile(r'(?:^|[\s;\'"(])(?:import\s+' + MOD + r'\b|from\s+' + MOD + r'\s+import\b)')
PROBE_LINE = re.compile(r'sys\.path|(?:import\s+' + MOD + r'|from\s+' + MOD + r'\s+import[^\'"]*)[^\'"]*\\n'
                        r'|^\s*[\'"](?:import\s+' + MOD + r'\b|from\s+' + MOD + r'\s+import\b)[^\'"]*[\'"]\s*,?\s*$')
found = []
for top in ('tests', os.path.join('site', 'tests'), os.path.join('game', 'tests'), os.path.join('voice', 'tests')):
    for base, dirs, names in os.walk(os.path.join(ROOT, top)):
        dirs[:] = [d for d in dirs if d not in ('node_modules', '__pycache__')]
        for n in names:
            if not n.endswith(('.js', '.ps1', '.py')):
                continue
            p = os.path.join(base, n)
            with open(p, encoding='utf-8', errors='replace') as f:
                for i, line in enumerate(f, 1):
                    if DIRECT.search(line) and (n.endswith('.py') or PROBE_LINE.search(line)):
                        found.append('%s:%d' % (os.path.relpath(p, ROOT), i))
yes('3 no harness outside bot\\tests imports the bot itself, only through harness_bot.whole()',
    not found, ', '.join(found[:10]))
probes = ["'import sys; sys.path.insert(0, sys.argv[1]); import bot_base'",
          "'import bot\\n' +", "    'from bot_core import SITE',",
          "\"import sys; sys.path.insert(0, d); from bot import client\""]
texts = ["$baseAt = [Array]::IndexOf($start, 'import bot_base  # noqa: F401')",
         "WriteAllText($p, \"import _pyguard`nimport bot_base  # noqa`n\")",
         "'import sys; sys.path.insert(0, sys.argv[1]); import harness_bot; print(1)'"]
yes('  and that reading tells a probe from text about one',
    all(DIRECT.search(t) and PROBE_LINE.search(t) for t in probes)
    and not any(DIRECT.search(t) and PROBE_LINE.search(t) for t in texts))

print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
