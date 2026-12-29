"""
test-10140-inbox-done.py

Issue #10140, the bot's half. Closing a ticket in Discord, or the issue a
reported problem became, never reached its row in the hub's inbox, so all of
them read new.

  T  the ticket sent to the site names its thread.
  C  which archived threads staff closed, and which only went quiet.
  F  a pass says what opened and closed since the site last heard, only that,
     and a deleted thread is closed.
  P  the same for a problem's issue, asking GitHub about each issue once.
  S  what goes to the site: the address, the key, 500 at a time.

Discord, GitHub and the site are stand-ins. Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import datetime
import io
import json
import urllib.error
import urllib.request
from types import SimpleNamespace as NS

import discord

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

import harness_bot  # noqa: E402

bot = harness_bot.whole()
PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


seen = []


def site(req, timeout=None):
    seen.append(req)
    answer = io.BytesIO(b'{"ok": true}')
    answer.status = 200
    return answer


bot.KEY = 'the-door-key'
bot.log = lambda *a: None
urllib.request.urlopen = site

print('T. a ticket names its thread:')
bot.push('help', 'I need help: Bjorn', 'stuck', 'bjorn', 42, None, '1553000000000000001')
yes('the thread goes with it', json.loads(seen[-1].data).get('thread') == '1553000000000000001')
bot.push('member', 'Took Member: Bjorn', '', 'bjorn', 42)
yes('a Member role note names none', 'thread' not in json.loads(seen[-1].data))

NOON = datetime.datetime(2026, 12, 23, 12, tzinfo=datetime.timezone.utc)
MINUTE = datetime.timedelta(minutes=1)
WEEK = 7 * 24 * 60


def thread(made=NOON, said=None, archived=None, locked=False, owner=1):
    """A ticket thread opened at made, last written in at said."""
    return NS(id=discord.utils.time_snowflake(made), owner_id=owner, locked=locked,
              type=discord.ChannelType.private_thread, auto_archive_duration=WEEK,
              last_message_id=discord.utils.time_snowflake(said) if said else None,
              archived=archived is not None, archive_timestamp=archived or made)


print('\nC. closed, or only quiet:')
closed = bot.ticket_is_closed
yes('an open one is not closed', not closed(thread()))
yes('one Close archived and locked is', closed(thread(archived=NOON + 5 * MINUTE, locked=True)))
yes('one archived by hand, not locked, is', closed(thread(said=NOON, archived=NOON + 5 * MINUTE)))
yes('one Discord put away after a silent week is not',
    not closed(thread(said=NOON, archived=NOON + (WEEK + 3) * MINUTE)))
yes('  nor one nothing was ever said in', not closed(thread(archived=NOON + (WEEK + 3) * MINUTE)))

print('\nF. what the site has not heard:')
opened, shut, quiet = (thread(NOON + n * MINUTE) for n in range(3))
shut = thread(NOON + MINUTE, archived=NOON + 9 * MINUTE, locked=True)
quiet = thread(NOON + 2 * MINUTE, archived=NOON + (WEEK + 9) * MINUTE)
asked = []


class Guild:
    text_channels = []

    async def active_threads(self):
        return [opened]


async def fetch(tid):
    asked.append(tid)
    for t in (shut, quiet):
        if t.id == tid:
            return t
    raise discord.NotFound(NS(status=404, reason='Not Found'), 'Unknown Channel')


def ticket(rid, tid, **more):
    return dict({'id': rid, 'kind': 'ticket', 'thread': str(tid) if tid else ''}, **more)


def pass_over(rows):
    return asyncio.run(bot.ticket_changes(rows, [Guild()], fetch, set()))


yes('a closed ticket, and one deleted, are said; an open and a quiet one are not',
    pass_over([ticket('a', opened.id), ticket('b', shut.id), ticket('c', quiet.id),
               ticket('d', 12345), ticket('e', '')])
    == [{'id': 'b', 'open': False}, {'id': 'd', 'open': False}])
asked.clear()
yes('one the site knows is closed is not said or looked up again',
    pass_over([ticket('b', shut.id, followOpen=False)]) == [] and asked == [])
yes('one opened again is said',
    pass_over([ticket('a', opened.id, followOpen=False)]) == [{'id': 'a', 'open': True}])

# One staff-only archive must not stop unrelated tickets from reaching the site (#10421).
blocked_id = 987654321
access = False
messages = []


async def restricted(tid):
    if tid == blocked_id:
        if not access:
            raise discord.Forbidden(NS(status=403, reason='Forbidden'), 'hidden ticket contents')
        return shut
    return await fetch(tid)


def restricted_pass():
    rows = [ticket('closed', shut.id), ticket('blocked', blocked_id),
            ticket('reopened', opened.id, followOpen=False)]
    return asyncio.run(bot.ticket_changes(rows, [Guild()], restricted, reported))


reported = set()
bot.log = messages.append
yes('a forbidden ticket keeps its state while a close and a reopen reach the inbox',
    restricted_pass() == [{'id': 'closed', 'open': False}, {'id': 'reopened', 'open': True}])
restricted_pass()
yes('one permission warning per outage, with no ticket contents',
    len(messages) == 1 and '403' in messages[0] and 'hidden ticket contents' not in messages[0])
access = True
yes('the bot retries the missing ticket and learns it closed once access returns',
    {'id': 'blocked', 'open': False} in restricted_pass() and not reported)
access = False
restricted_pass()
yes('a later loss of access is reported again', len(messages) == 2)

# Exercise the actual pass through to the site request with a blocked row first.
original_client, original_rows = bot.client, bot.inbox_rows
try:
    bot.client = NS(guilds=[Guild()], fetch_channel=restricted)
    bot.inbox_rows = lambda: [ticket('blocked', blocked_id), ticket('closed', shut.id),
                              ticket('reopened', opened.id, followOpen=False)]
    seen.clear()
    asyncio.run(bot.tickets_once(reported))
    yes('the site receives both other changes and no guess about the blocked row',
        len(seen) == 1 and json.loads(seen[0].data)['changes'] ==
        [{'id': 'closed', 'open': False}, {'id': 'reopened', 'open': True}])
finally:
    bot.client, bot.inbox_rows = original_client, original_rows
bot.log = lambda *a: None

print('\nP. problems and their issues:')
state = {11: 'open', 12: 'closed'}
gets, sinces = [], []


def get(url):
    gets.append(url)
    return {'state': state[int(url.rsplit('/', 1)[1])]}


def changed(since):
    sinces.append(since)
    return {n: {'state': s} for n, s in state.items()}


bot._github_get = get
bot.github_changed_since = changed
issues = bot.Issues()
filed = {'x': 11, 'y': 12}
problems = [{'id': 'x', 'kind': 'problem'}, {'id': 'y', 'kind': 'problem'}, {'id': 'z', 'kind': 'problem'}]
issues.read([11, 12], NOON)
yes('each takes its issue, a closed one is closed, one not filed yet waits',
    bot.problem_changes(problems, filed, issues)
    == [{'id': 'x', 'issue': 11, 'open': True}, {'id': 'y', 'issue': 12, 'open': False}])
known = [{'id': 'x', 'kind': 'problem', 'issue': 11, 'followOpen': True},
         {'id': 'y', 'kind': 'problem', 'issue': 12, 'followOpen': False}]
yes('and is said once', bot.problem_changes(known, filed, issues) == [])
state.update({11: 'closed', 12: 'open'})
issues.read([11, 12], NOON + 5 * MINUTE)
yes('a close and a reopen come from what changed, with no issue asked for twice',
    len(gets) == 2 and sinces == ['2026-12-23T11:50:00Z']
    and bot.problem_changes(known, filed, issues)
    == [{'id': 'x', 'issue': 11, 'open': False}, {'id': 'y', 'issue': 12, 'open': True}])

# An issue that GitHub no longer serves must not block other reports (#10446).
missing = {13: 404, 14: 410, 15: 503}
checked = []
warnings = []


def sometimes_missing(url):
    number = int(url.rsplit('/', 1)[1])
    checked.append(number)
    if number in missing:
        raise urllib.error.HTTPError(url, missing[number], 'private reply', {}, None)
    return get(url)


bot.log = warnings.append
bot._github_get = sometimes_missing
fresh = bot.Issues()
fresh.read([13, 11, 14, 12, 13], NOON)
yes('an absent or deleted issue leaves its report alone and does not stop the others',
    bot.problem_changes(problems, filed, fresh) ==
    [{'id': 'x', 'issue': 11, 'open': False}, {'id': 'y', 'issue': 12, 'open': True}]
    and fresh.since == NOON)
fresh.read([13, 11, 14, 12], NOON + 5 * MINUTE)
yes('one warning per missing issue without the response text, and only missing issues retried',
    len(warnings) == 2 and all('private reply' not in line for line in warnings)
    and checked == [13, 11, 14, 12, 13, 14])
del missing[13]
state[13] = 'closed'
fresh.read([13, 11, 14, 12], NOON + 10 * MINUTE)
yes('a recovered issue is picked up on the next pass and remembered as closed',
    bot.problem_changes([{'id': 'missing', 'kind': 'problem'}], {'missing': 13}, fresh)
    == [{'id': 'missing', 'issue': 13, 'open': False}])
try:
    fresh.read([15], NOON + 15 * MINUTE)
    yes('other errors still reach the watcher', False)
except urllib.error.HTTPError as e:
    yes('other errors still reach the watcher and do not advance its clock',
        e.code == 503 and fresh.since == NOON + 10 * MINUTE)
bot.log = lambda *a: None
bot._github_get = get

print('\nS. what goes to the site:')
seen.clear()
bot.follow([{'id': str(n), 'open': False} for n in range(501)])
yes('at most 500 at a time', [len(json.loads(r.data)['changes']) for r in seen] == [500, 1])
yes('to the inbox, with the key in the header',
    all(r.full_url.endswith('/api/inbox/follow') and r.get_header('X-thornswood-key') == 'the-door-key'
        for r in seen))

yes('watch_inbox starts with the bot', 'asyncio.create_task(watch_inbox())' in harness_bot.source())

print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
