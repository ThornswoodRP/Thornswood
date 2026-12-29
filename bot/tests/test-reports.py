"""
test-reports.py

The report watcher in bot.py: what somebody sends in on the site's public
report page is said in the staff channel the day it arrives.

The page tells a stranger "Somebody will read it", and until this the only
place it could be read was the inbox on the hub. So the things worth checking
are that a new report is said once, that a ticket is not said at all (its
thread in Discord is already where staff read it), that a flood is one line
rather than a channel nobody can read, that a file caught half written is not
taken for an empty one, and that nothing a stranger typed can ping anybody.

The real bot module is imported and the real coroutine is run over a real file
in a temp folder. Only the Discord send, the channel lookup and the sleep are
replaced.

Read only. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import json
import shutil
import tempfile

# bot.py refuses to load without one, and never uses it unless client.run is
# called, which nothing here does.
os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

import discord  # noqa: E402
import harness_bot  # noqa: E402
bot = harness_bot.whole()
PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


class Stop(BaseException):
    """Ends the loop. BaseException, because the loop catches Exception."""


class AsyncioShim(object):
    """Everything asyncio does, except sleeping. Only what bot.py looks up."""

    def __init__(self, on_sleep):
        self._on_sleep = on_sleep

    def __getattr__(self, name):
        return getattr(asyncio, name)

    async def sleep(self, seconds):
        return self._on_sleep(seconds)


from types import SimpleNamespace
from staff_copy_fixture import Room


class FakeClient(object):
    guilds = []
    user = SimpleNamespace(id=50)

    def __init__(self, room):
        self.room = room

    async def wait_until_ready(self):
        return None

    def is_closed(self):
        return False

    def get_channel(self, cid):
        return self.room if cid == self.room.id else None


WORK = tempfile.mkdtemp(prefix='thornswood-reports-')
FILE = os.path.join(WORK, 'inbox.json')

MISSING = object()


def put(content):
    """A list is written as JSON, a string as it is, MISSING removes it."""
    if content is MISSING:
        if os.path.exists(FILE):
            os.remove(FILE)
        return
    with open(FILE, 'w', encoding='utf-8') as f:
        f.write(content if isinstance(content, str) else json.dumps(content))


def report(i, kind='bug', **more):
    row = {'id': 'r%d' % i, 'kind': kind, 'title': 'report %d' % i,
           'detail': '', 'by': '', 'from': 'the public page'}
    row.update(more)
    return row


def ticket(i):
    return {'id': 't%d' % i, 'kind': 'ticket', 'title': 'ticket %d' % i,
            'from': 'the Discord bot'}


def drive(start, steps, acknowledged=None):
    """
    Run watch_reports over a file that starts as `start` and becomes each of
    `steps` in turn, one per sleep. Returns (seconds slept, what was said
    before that sleep) for every sleep.
    """
    put(start)
    said = []
    ticks = []
    state = {'i': 0}
    room = Room()
    receipt_path = os.path.join(WORK, 'report-posts.json')
    prior = start if acknowledged is None else acknowledged
    receipts = {}
    source = bot.source_key('reports', FILE)
    for item in prior if isinstance(prior, list) else []:
        if isinstance(item, dict) and item.get('id') and item.get('kind') not in ('ticket', 'problem'):
            message = room.add(bot.report_text(item))
            bot.remember_copy(receipts, source, bot.copy_key(str(item['id'])), message)
    bot._state_write(receipt_path, receipts)

    async def fake_say(text, *, channel=None, strict=False):
        assert channel is None or channel is room
        message = await room.send(text)
        said.append(text)
        return message

    def on_sleep(seconds):
        ticks.append((seconds, list(said)))
        del said[:]
        if state['i'] >= len(steps):
            raise Stop()
        put(steps[state['i']])
        state['i'] += 1

    keep = (bot.REPORTS_FILE, bot.report_say, bot.client, bot._trouble_channel,
            bot.asyncio, bot.REPORT_POSTS)
    bot.REPORTS_FILE = FILE
    bot.report_say = fake_say
    bot.client = FakeClient(room)
    bot.REPORT_POSTS = receipt_path
    bot._trouble_channel = lambda: room
    bot.asyncio = AsyncioShim(on_sleep)
    try:
        try:
            asyncio.run(bot.watch_reports())
        except Stop:
            pass
    finally:
        (bot.REPORTS_FILE, bot.report_say, bot.client, bot._trouble_channel,
         bot.asyncio, bot.REPORT_POSTS) = keep
    return ticks


HAS = all(hasattr(bot, n) for n in
          ('watch_reports', 'report_say', 'report_text', 'REPORTS_FILE',
           'REPORTS_EVERY'))
yes('bot.py has a report watcher to test', HAS)
if not HAS:
    shutil.rmtree(WORK, ignore_errors=True)
    print('')
    print('%d passed, %d failed' % (len(PASS), len(FAIL)))
    sys.exit(1)

try:
    EVERY = bot.REPORTS_EVERY

    # R1: confirmed saved receipts keep previously posted reports from repeating.
    # Unindexed offline arrivals are covered by test-4247-staff-copy-receipts.
    first = [report(2), report(1), ticket(1)]
    ticks = drive(first, [first, first])
    yes('R1 reports with confirmed saved receipts do not repeat on start',
        all(s == [] for _, s in ticks))
    yes('R1 and it looks again every REPORTS_EVERY seconds',
        [t for t, _ in ticks] == [EVERY, EVERY, EVERY])

    # R2: a new report is said once, and a new ticket is not said at all.
    later = [report(3), ticket(2)] + first
    ticks = drive(first, [later, later, later])
    said = [s for _, s in ticks]
    yes('R2 a new report is said', len(said[1]) == 1 and 'report 3' in said[1][0])
    yes('R2 exactly once, however many looks follow',
        sum(len(s) for s in said) == 1)
    yes('R2 and the new ticket in the same look is not',
        not any('ticket 2' in t for s in said for t in s))

    # R3: two at once are both said, oldest first, which is how a channel is
    #     read.
    two = [report(5), report(4)] + first
    ticks = drive(first, [two])
    got = ticks[1][1]
    yes('R3 two new reports are two lines', len(got) == 2)
    yes('R3 oldest first', len(got) == 2 and 'report 4' in got[0] and 'report 5' in got[1])

    # R4: more than five in one look is a script, because the site takes five
    #     an hour from any one place. One line, not a wall of them.
    flood = [report(100 + i) for i in range(7)] + first
    ticks = drive(first, [flood, flood])
    got = ticks[1][1]
    yes('R4 seven at once is one line', len(got) == 1)
    yes('R4 which says how many', len(got) == 1 and '7 reports' in got[0])
    yes('R4 and none of them come back on the next look', ticks[2][1] == [])
    ticks = drive(first, [[report(200 + i) for i in range(5)] + first])
    yes('R4 five at once are still said one by one', len(ticks[1][1]) == 5)

    # R5: a file caught half written is not an empty file. Read as empty it
    #     would make every row new on the next look.
    ticks = drive(first, ['[{"id": "r9", "kin', later])
    said = [s for _, s in ticks]
    yes('R5 a file that will not parse says nothing', said[1] == [])
    yes('R5 and the look after it says only what is actually new',
        sum(len(s) for s in said) == 1 and 'report 3' in said[2][0])

    # R6: the same at startup. The bot waits for a file it can read rather
    #     than starting from nothing and announcing everything in it.
    ticks = drive('{half', [first, first], acknowledged=first)
    yes('R6 a file that will not parse at start is waited out',
        ticks[0][0] == 5)
    yes('R6 confirmed prior messages do not repeat when the source recovers',
        all(s == [] for _, s in ticks))

    # R7: no file at all is a site that has never had a report, and the first
    #     one is said.
    ticks = drive(MISSING, [[report(1)]])
    yes('R7 no file at start is not waited on', ticks[0][0] == EVERY)
    yes('R7 and the first report after it is said',
        len(ticks[1][1]) == 1 and 'report 1' in ticks[1][1][0])

    # R8: rubbish rows are skipped rather than ending the loop.
    ticks = drive(first, [['a string', None, {'kind': 'bug'}, report(6)] + first,
                          [report(7), report(6)] + first])
    said = [s for _, s in ticks]
    yes('R8 rows with no id are skipped and the real one is said',
        len(said[1]) == 1 and 'report 6' in said[1][0])
    yes('R8 and the loop is still going after them',
        len(said[2]) == 1 and 'report 7' in said[2][0])

    # R9: what a stranger typed cannot ping anybody or dress itself up.
    text = bot.report_text(report(1, kind='idea', title='@everyone look here',
                                  by='[staff](http://example.invalid)',
                                  detail='**urgent** ' + 'x' * 1000))
    yes('R9 an @everyone in a title is text, not a ping',
        '@everyone' not in text and '@\u200beveryone' in text)
    yes('R9 a masked link is shown as what it is',
        '\\[staff](http://example.invalid)' in text)
    yes('R9 bold in the detail is escaped', '\\*\\*urgent\\*\\*' in text)
    yes('R9 the detail is cut at 400 characters', text.count('x') < 420)
    yes('R9 an idea says it is an idea', 'An idea' in text)
    yes('R9 and a bug says it is a problem',
        'A problem' in bot.report_text(report(1)))
    yes('R9 no name left is said plainly',
        'with no name left' in bot.report_text(report(1)))
    for w in (text, bot.report_text(report(1))):
        if 'player' in w.lower() or '\u2014' in w:
            yes('R9 the words are the site\'s words', False)
            break
    else:
        yes('R9 the words are the site\'s words', True)

    # R10: and the send itself switches every mention off, so even a real id
    #      typed into a report pings nobody.
    sent = []

    class Channel(object):
        name = 'staff-general'

        async def send(self, text, **kw):
            sent.append((text, kw))

    keep = bot._trouble_channel
    bot._trouble_channel = lambda: Channel()
    try:
        asyncio.run(bot.report_say('x' * 3000))
    finally:
        bot._trouble_channel = keep
    kw = sent[0][1] if sent else {}
    am = kw.get('allowed_mentions')
    yes('R10 report_say sends with mentions switched off',
        isinstance(am, discord.AllowedMentions) and not am.everyone
        and not am.users and not am.roles)
    yes('R10 and link previews off', kw.get('suppress_embeds') is True)
    yes('R10 and inside Discord\'s length', sent and len(sent[0][0]) <= 1900)

    before = len(sent)
    bot._trouble_channel = lambda: None
    try:
        asyncio.run(bot.report_say('nowhere to go'))
    finally:
        bot._trouble_channel = keep
    yes('R10 no staff channel is silence, not a fallback', len(sent) == before)

    # R12 (#414): a call for help and a report from inside the game, and a
    #      report about a person from the site, each say what they are.
    helprow = report(1, kind='help', by='Aela', title='stuck in a rock',
                     detail='At Whiterun. Profile 7: a claim, not proof.',
                     **{'from': 'in game'})
    t = bot.report_text(helprow)
    yes('R12 a call for help from the game says who asked, in game',
        'Aela asked for help in game' in t and 'stuck in a rock' in t
        and 'a claim, not proof' in t)
    t = bot.report_text(report(1, kind='report', by='Aela', about='@here Brynjolf',
                               title='stole from my stall',
                               **{'from': 'in game on the dev server'}))
    yes('R12 a report from the dev server names who and says dev',
        'Aela reported' in t and 'Brynjolf' in t and 'on the dev server' in t)
    yes('R12 and a name typed as a ping is text', '@here' not in t)
    t = bot.report_text(report(1, kind='report', by='Aela', about='Brynjolf',
                               title='harassing people', discordId='123456',
                               **{'from': 'the public page, signed in'}))
    yes('R12 a report from the site names the account that sent it',
        'Aela reported Brynjolf on the site' in t and '<@123456>' in t)
    # The account is the one part as_typed does not escape, so only a number
    # goes into a mention (#4659): letters or markup in it put none there.
    # Digits of other scripts are digits to str.isdigit, and none is a
    # Discord account (#7417): Arabic-Indic, full-width and a superscript.
    for acct in ('abc', '123abc', '123> <@456', '<@&999>', '@everyone', '12 34',
                 '\u0661\u0662\u0663', '\uff11\uff12', '\u00b2', '12\u0663'):
        w = bot.report_text(report(1, kind='report', by='Aela', about='Brynjolf',
                                   title='harassing people', discordId=acct,
                                   **{'from': 'the public page, signed in'}))
        yes('R12 an account that is not a number makes no mention: %r' % acct,
            'Aela reported Brynjolf on the site' in w and '<@' not in w)
    for w in (bot.report_text(helprow), t):
        if 'player' in w.lower() or '—' in w:
            yes('R12 the words are the site\'s words', False)
            break
    else:
        yes('R12 the words are the site\'s words', True)
    later2 = [report(8, kind='help', **{'from': 'in game'})] + first
    ticks = drive(first, [later2])
    yes('R12 and the watcher says a call for help like any other report',
        len(ticks[1][1]) == 1 and 'asked for help in game' in ticks[1][1][0])

    # R11: it is started with the other watchers, once.
    import inspect  # noqa: E402
    src = inspect.getsource(bot.on_ready)
    yes('R11 on_ready starts it beside watch_trouble',
        'asyncio.create_task(watch_reports())' in src
        and src.index('watch_trouble()') < src.index('watch_reports()'))
    yes('R11 and by default it reads the inbox beside trouble.json',
        os.path.dirname(bot.REPORTS_FILE) == os.path.dirname(bot.TROUBLE_FILE)
        or 'REPORTS_FILE' in os.environ)
    prayer_room = Room()
    member = SimpleNamespace(name='Member')
    permissions = SimpleNamespace(view_channel=False)
    prayer_room.name = 'aetherial-prayers'
    prayer_room.category = SimpleNamespace(name='Gamemasters')
    prayer_room.permissions_for = lambda role: permissions
    guild = SimpleNamespace(text_channels=[prayer_room], default_role=object(), roles=[member], me=None)
    prayer_room.guild = guild
    fallback = SimpleNamespace(guild=guild)
    saved = (bot.PRAYERS_FILE, bot.PRAYER_POSTS, bot._trouble_channel, bot.asyncio, bot.client)

    def end_prayer_pass(seconds):
        raise Stop()

    try:
        bot.PRAYERS_FILE = os.path.join(WORK, 'prayers.json')
        bot.PRAYER_POSTS = os.path.join(WORK, 'prayer-posts.json')
        bot._trouble_channel = lambda: fallback
        bot.client = FakeClient(prayer_room)
        bot.asyncio = AsyncioShim(end_prayer_pass)
        with open(bot.PRAYERS_FILE, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'prayer-1', 'name': 'Runa', 'deity': 'Kyne',
                        'said': 'Guide my steps.', 'dev': True}], f)
        permissions.view_channel = True
        yes('a prayer channel visible to the default role is rejected', bot.prayer_channel() is None)
        permissions.view_channel = False
        yes('a single private Gamemasters destination is accepted', bot.prayer_channel() is prayer_room)
        for _ in range(2):
            try:
                asyncio.run(bot.watch_prayers())
            except Stop:
                pass
        posts = bot.copy_state(bot.PRAYER_POSTS)
        source = bot.source_key('prayers', bot.PRAYERS_FILE)
        receipts = posts.get(source, {})
        yes('the prayer gets exactly one receipt across two deliveries',
            list(receipts) == [bot.copy_key('prayer-1')] and
            len(prayer_room.messages) == 1 and
            'Guide my steps.' in next(iter(prayer_room.messages.values())).content)
        yes('a prayer for nobody who dropped out says nothing of it', bot.dropped_lines({'said': 'x'}) == '')
        lost = bot.dropped_lines({'dropped': [{'name': 'Kesh', 'event': 'A held city', 'at': 1798000000000}, 'broken']})
        yes('one for somebody who did says who, when and where staff give them back',
            lost.startswith('\nKesh dropped out <t:1798000000:f> and died for good in A held city.') and 'World events' in lost)
    finally:
        (bot.PRAYERS_FILE, bot.PRAYER_POSTS, bot._trouble_channel, bot.asyncio, bot.client) = saved

finally:
    shutil.rmtree(WORK, ignore_errors=True)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
