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
  O  the rows from before are sorted once, by the thread made just before
     each, or by the staff record when Discord has it no more.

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

print('\nS. what goes to the site:')
seen.clear()
bot.follow([{'id': str(n), 'open': False} for n in range(501)])
yes('at most 500 at a time', [len(json.loads(r.data)['changes']) for r in seen] == [500, 1])
yes('to the inbox, with the key in the header',
    all(r.full_url.endswith('/api/inbox/follow') and r.get_header('X-thornswood-key') == 'the-door-key'
        for r in seen))

print('\nO. the rows from before:')


def old(rid, minutes, **more):
    at = (NOON + minutes * MINUTE).timestamp() * 1000 + 2000
    return dict({'id': rid, 'kind': 'ticket', 'ticket': 'help', 'state': 'new', 'at': at,
                 'from': 'the Discord bot'}, **more)


gone = discord.utils.time_snowflake(NOON + 60 * MINUTE)
rows = [old('open', 0), old('shut', 1), old('gone', 60), old('lost', 300),
        old('role', 0, ticket='member'), old('new', 0, thread=''),
        old('report', 0, **{'from': 'the launcher'})]
yes('open and closed by their thread, gone by the staff record, one with neither stays new',
    bot.old_row_changes(rows, {opened.id: False, shut.id: True}, {gone, shut.id}) == [
        {'id': 'open', 'thread': str(opened.id), 'open': True},
        {'id': 'shut', 'thread': str(shut.id), 'open': False},
        {'id': 'gone', 'thread': '', 'open': False},
        {'id': 'lost', 'thread': '', 'open': True},
        {'id': 'role', 'open': False}])


class Channel:
    def __init__(self, name, threads=(), said=()):
        self.name, self.threads, self.said = name, threads, said

    async def archived_threads(self, private, limit):
        for t in self.threads:
            yield t

    async def history(self, limit):
        for author, text in self.said:
            yield NS(author=NS(id=author), content=text)


guild = Guild()
guild.text_channels = [
    Channel('general', [thread(archived=NOON)], [(1, 'Closed: https://discord.com/channels/1/2')]),
    Channel('tickets', [shut, thread(NOON + 7 * MINUTE, archived=NOON, locked=True, owner=9)]),
    Channel('ticket-log', (), [(1, 'Closed: **I need help**. By Aela.\nhttps://discord.com/channels/1/%d' % gone),
                               (9, 'Closed: https://discord.com/channels/1/3'),
                               (1, 'Not locked: https://discord.com/channels/1/4')])]
threads, closed_ids = asyncio.run(bot.read_tickets(guild, 1))
yes('only the bot\'s own tickets and its own Closed lines are read',
    threads == {opened.id: False, shut.id: True} and closed_ids == {gone})

for name in ('watch_inbox', 'sort_old_inbox'):
    yes('%s starts with the bot' % name, 'asyncio.create_task(%s())' % name in harness_bot.source())

print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
