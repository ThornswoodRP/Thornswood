"""
test-5505-report-issue-private.py

Issue #5505. Report a problem files each report as an issue on the public
repository. The issue used to carry who sent it and where they stood: from
the game the character's name, profile, cell and position, and from Discord
the display name. Those stay in the private copy staff already keep, and
the issue carries only a reference to it:

  - from the game, the row in the site's inbox (kept 365 days, read on the
    Inbox on the hub), whose id the issue names;
  - from Discord, the bot's post in the staff channel, which names the
    issue's number beside who sent it.

Both kinds are built here with a value in every identifying field that
appears nowhere else, and none of those values may reach the issue body.

The real bot module is imported. Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

import harness_bot  # noqa: E402

bot = harness_bot.whole()
PASS = []
FAIL = []


def yes(what, cond, why=''):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what + (('\n      ' + why) if (why and not cond) else ''))


def leaks(body, values):
    return [v for v in values if v in body]


# ------------------------------------------------------- from the game --
row = {'id': 'i5505ref', 'kind': 'problem', 'by': 'Thorvaldsdottir',
       'profileId': 987654, 'discordId': '112233445566778899', 'server': 'main',
       'session': 's-5505', 'cell': 'Riverwood, Sleeping Giant Inn',
       'pos': [4321.7, -8765.3, 2468.9], 'at': 1793014800000,
       'title': 'The forge will not light'}
GAME = ['Thorvaldsdottir', '987654', '112233445566778899', 'Riverwood',
        'Sleeping Giant', '4321.7', '-8765.3', '2468.9']
title, body = bot.problem_issue(row)
yes('from the game, no name, profile, Discord id, cell or position reaches the issue',
    not leaks(body, GAME), 'in the body: ' + ', '.join(leaks(body, GAME)))
yes('  and the title is still what they said', title == 'The forge will not light')
yes('  and it names the inbox row staff look up, by its id', 'i5505ref' in body and 'Inbox' in body)
dev = dict(row, server='dev', session='')
_t, dbody = bot.problem_issue(dev)
yes('  and nor does one from the dev server with no session open',
    not leaks(dbody, GAME) and 'i5505ref' in dbody, 'in the body: ' + ', '.join(leaks(dbody, GAME)))

# ---------------------------------------------------------- from Discord --
WHO = 'Hrolfgeirsson'
try:
    dt, db = bot.problem_issue_discord('Crash at the gate', 'Leaving Whiterun', 'dev', 1793012400000)
except TypeError:
    # A builder that still takes the name first, as it did before #5505.
    dt, db = bot.problem_issue_discord(WHO, 'Crash at the gate', 'Leaving Whiterun', 'dev', 1793012400000)
yes('from Discord, the display name never reaches the issue', WHO not in db)
yes('  and it says the staff channel post for it says who sent it',
    'post for this report in the staff channel' in db)
yes('  and what they typed is still there', '<pre>Crash at the gate</pre>' in db and
    '<pre>Leaving Whiterun</pre>' in db)
SRC = harness_bot.source()
yes('the panel builds the issue without the name it has',
    'title, body = problem_issue_discord(\n            field_said(self.what)' in SRC)
said = bot.staff_post('%s reported a problem in Discord' % WHO, 42, 'Crash at the gate', 112233445566778899)
yes('the staff channel post keeps who sent it, beside the issue number',
    WHO in said and '#42' in said and 'sessions?find=112233445566778899' in said)

with open(os.path.join(HERE, '..', 'site', 'public', 'hub.js'), encoding='utf-8') as f:
    HUB = f.read()
yes('the Inbox on the hub shows a problem\'s id, so staff find the row an issue names',
    "(n.kind === 'problem' ? '  &middot;  report ' + esc(n.id) : '')" in HUB)

print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
