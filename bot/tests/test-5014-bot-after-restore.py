"""
test-5014-bot-after-restore.py

Issue #5014: a restore brings a deleted person's join record back, and the
recorded request has to take them out again. This runs the whole sequence for
the bot, on made-up people in a scratch folder:

  1. a data folder with the restored joins.json, which still holds the person,
     beside their open ticket and the link to their welcome card
  2. the bot started with no request: they are still there
  3. scripts/vps/Delete-Person.ps1 -Reapply -Delete, the real script, over a
     record that names them
  4. bot.py run as its service runs it, as the main program
  5. no file in the data folder names them, their welcome card was taken down,
     and somebody else's records and card are as they were
  6. a second start, and the same again

Only Discord is a stand-in. client.run signs in to nothing: it hands the bot's
own join watch (bot_joins.watch_join_numbers) a server made here, for the pass
the bot makes once it is connected.

The site's half and voice's are tests/test-5014-services-after-restore.js.
Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import json
import shutil
import subprocess
import tempfile

REPO = os.path.dirname(HERE)
ME, YOU = '911111111111111111', '922222222222222222'
PROFILE = 73500017
PASS = []
FAIL = []


def yes(what, cond, more=''):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what + ('' if cond or not more else ': ' + str(more)))


# What each start runs: bot.py as the main program, with the one call that
# would sign in to Discord replaced.
START = r'''
import asyncio
import json
import runpy
import sys
from types import SimpleNamespace
from unittest.mock import patch

bot, people = sys.argv[1], sys.argv[2:]
sys.path.insert(0, bot)
import discord

taken = []


def run(self, *args, **kw):
    import bot_joins

    def partial(message):
        async def delete():
            taken.append(message)
        return SimpleNamespace(delete=delete)

    async def history(**kw):
        for row in ():
            yield row

    perms = SimpleNamespace(view_channel=True, read_message_history=True)
    room = SimpleNamespace(id=12, name='general', history=history, permissions_for=lambda _: perms,
                           get_partial_message=partial)
    guild = SimpleNamespace(id=900, name='Stand-in', chunked=True, me=None, text_channels=[room],
                            members=[SimpleNamespace(id=int(p)) for p in people])
    passes = iter((False, True))

    async def ready():
        return None

    stand_in = SimpleNamespace(user=SimpleNamespace(id=42), guilds=[guild], wait_until_ready=ready,
                               is_closed=lambda: next(passes), get_channel=lambda _: room)
    with patch.object(bot_joins, 'client', stand_in), patch.object(bot_joins, 'JOIN_KEEP_EVERY', 0):
        asyncio.run(bot_joins.watch_join_numbers())
    print('TAKEN DOWN ' + json.dumps(taken))


discord.Client.run = run
sys.argv = ['bot.py']
runpy.run_path(bot + '/bot.py', run_name='__main__')
'''

scratch = tempfile.mkdtemp(prefix='thornswood-5014-bot-')
box = os.path.join(scratch, 'box')
root = os.path.join(box, 'Thornswood-Bot')
data = os.path.join(root, 'data')
record = os.path.join(scratch, 'Thornswood-Deletions')
request = os.path.join(data, 'deletion-requests.json')
driver = os.path.join(scratch, 'start.py')


def put(p, v):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(v if isinstance(v, str) else json.dumps(v))


def read(name):
    with open(os.path.join(data, name), encoding='utf-8') as f:
        return json.load(f)


def restore():
    shutil.rmtree(data, ignore_errors=True)
    put(os.path.join(data, 'joins.json'), {'900': {'last': 40, 'members': {ME: 39, YOU: 40}}})
    put(os.path.join(data, 'open-tickets.json'), {'900:' + ME: 123, '900:' + YOU: 456})
    put(os.path.join(data, 'welcome-posts.json'), {
        '21': {'guild': '900', 'member': ME, 'number': 39, 'channel': 12},
        '22': {'guild': '900', 'member': YOU, 'number': 40, 'channel': 12}})


def naming(who):
    out = []
    for folder, _, names in os.walk(data):
        for n in names:
            with open(os.path.join(folder, n), 'rb') as f:
                if who.encode() in f.read():
                    out.append(n)
    return sorted(out)


def start():
    env = dict(os.environ, THORNSWOOD_BOT_DATA=data, DISCORD_TOKEN='not-a-real-token', PYTHONIOENCODING='utf-8')
    r = subprocess.run([sys.executable, driver, HERE, ME, YOU], cwd=scratch, env=env,
                       capture_output=True, text=True, encoding='utf-8')
    said = r.stdout + r.stderr
    if r.returncode or 'TAKEN DOWN ' not in said:
        raise RuntimeError('the bot did not start (exit %d):\n%s' % (r.returncode, said))
    return said, json.loads(said.split('TAKEN DOWN ')[1].splitlines()[0])


def reapply():
    at = [('-SiteRoot', 'Thornswood-Docs'), ('-GameRoot', 'Thornswood-Server'), ('-DevGameRoot', 'Thornswood-Server-Dev'),
          ('-VoiceRoot', 'Thornswood-Voice'), ('-DevVoiceRoot', 'Thornswood-Voice-Dev'), ('-BotRoot', 'Thornswood-Bot')]
    args = [a for name, folder in at for a in (name, os.path.join(box, folder))]
    r = subprocess.run(['pwsh', '-NoProfile', '-NonInteractive', '-File', os.path.join(REPO, 'scripts', 'vps', 'Delete-Person.ps1'),
                        '-Reapply', '-Delete', '-RecordRoot', record, '-AllowGamingPc'] + args,
                       capture_output=True, text=True, encoding='utf-8')
    return r.returncode, r.stdout + r.stderr


HELD = ['joins.json', 'open-tickets.json', 'welcome-posts.json']
try:
    put(driver, START)
    put(os.path.join(record, 'requests.jsonl'),
        json.dumps({'at': '2026-12-01T00:00:00Z', 'discordId': ME, 'profiles': [PROFILE], 'by': 'Tester'}) + '\n')

    restore()
    yes('the restored folder holds the person, and somebody else', naming(ME) == HELD and naming(YOU) == HELD)
    said, taken = start()
    yes('a start with no request leaves them there, and takes no card down', naming(ME) == HELD and taken == [], (naming(ME), taken))

    restore()
    if shutil.which('pwsh'):
        code, said = reapply()
        yes('Delete-Person.ps1 -Reapply asks it again', code == 0 and 'REAPPLIED' in said and os.path.exists(request), said)
    else:
        print('SKIP  Delete-Person.ps1 -Reapply: no pwsh here, so the request it writes is written by this harness')
        put(request, {'people': [{'discordId': ME, 'profiles': [PROFILE]}]})

    said, taken = start()
    yes('the bot\'s own start takes the request, says so and deletes it',
        'deletion requests: 1 person(s): join numbers 1, open tickets 1; done, and the request is gone' in said
        and not os.path.exists(request), said)
    yes('no file names them any more', naming(ME) == [], naming(ME))
    yes('their welcome card is taken down, and no other', taken == [21], taken)

    def others():
        joins = read('joins.json')['900']
        return (joins['members'] == {YOU: 40} and joins['last'] == 40 and read('open-tickets.json') == {'900:' + YOU: 456}
                and list(read('welcome-posts.json')) == ['22'])

    yes('somebody else\'s number, ticket and card stay, and so does the last number given out', others())
    said, taken = start()
    yes('after a second start they are still gone', naming(ME) == [], naming(ME))
    yes('and it had no request to take and no card to take down', 'deletion requests:' not in said and taken == [], (said, taken))
    yes('and somebody else is still there', others())
except Exception as e:
    yes('the harness ran to the end', False, '%s: %s' % (type(e).__name__, e))
finally:
    shutil.rmtree(scratch, ignore_errors=True)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
