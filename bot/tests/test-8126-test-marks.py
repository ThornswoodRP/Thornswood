"""
test-8126-test-marks.py

A tester's pass or fail mark on a test task post is written on its issue
(#8126). Until this the bot heard reactions only in #rules, so a mark on a
#test-tasks post reached nobody: three posts marked passed on 27 Nov were
still up on 6 Dec, and six marked failed waited for somebody to copy them.

  P  a pass mark from a playtester on a #test-tasks post writes, on the
     issue the post is for, a comment whose first line is "Checked: passed"
     and that names who and when; that comment takes the post down
     (checked_since), and a staff member's mark in #dev-test-tasks writes
     the same on that post's issue, on Dev
  F  a fail mark files the finding (Main Findings and the issue's area
     labels, the post's replies as typed) and then writes "Checked: failed"
     naming it, with the replies; a reply the bot cannot read is counted,
     not dropped
  N  a mark from somebody with no Playtester or staff role, from the bot,
     on a reply, with another emoji, in another channel, or on a post that
     is no issue's, writes nothing
  O  each mark is written once: the same mark again writes nothing; taken
     off and made again, it is written again; a stop between filing and the
     comment never files twice; an unreadable test-marks.json writes nothing
  S  the sweep at each connection: the first one writes nothing and notes
     what is there; a later one writes a mark made while the bot was away,
     says so, and forgets a mark taken off meanwhile
  W  it is part of the bot: bot.py loads it, the client's one reaction event
     hands each reaction to it and the rules gate both, and each connection
     sweeps

The real bot is imported. Every guild, member, thread and message is a
stand-in, and GitHub is a list. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import datetime
import itertools
import json
import tempfile

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('STAFF_ROLES', None)

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord  # noqa: F401
except ImportError:
    print('SKIP  discord.py is not installed here')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

import harness_bot  # noqa: E402

bot = harness_bot.whole()
M = sys.modules['bot_marks']
_ids = itertools.count(91000)
OK, NO = '✅', '❌'

LOGS = []
M.log = lambda *a: LOGS.append(' '.join(str(x) for x in a))

TMP = tempfile.mkdtemp(prefix='marks-8126-')
M.MARKS_STATE = os.path.join(TMP, 'test-marks.json')


class Role(object):
    def __init__(self, name):
        self.id = next(_ids)
        self.name = name


class Person(object):
    def __init__(self, name, roles=(), is_bot=False):
        self.id = next(_ids)
        self.name = self.display_name = name
        self.roles = list(roles)
        self.bot = is_bot


class Msg(object):
    def __init__(self, mid, author, content='', files=0, reactions=()):
        self.id = mid
        self.author = author
        self.content = content
        self.attachments = [object()] * files
        self.reactions = list(reactions)
        self.created_at = datetime.datetime(2026, 12, 6, 21, 30, tzinfo=datetime.timezone.utc)


class Reaction(object):
    def __init__(self, emoji, people):
        self.emoji = emoji
        self.people = people

    def users(self):
        async def gen():
            for p in self.people:
                yield p
        return gen()


class Thread(object):
    def __init__(self, name, parent_id, replies=(), archived=False):
        self.id = next(_ids)
        self.name = name
        self.parent_id = parent_id
        self.archived = archived
        self.starter = Msg(self.id, Person('Thornswood', is_bot=True), 'the task')
        self.replies = list(replies)

    async def fetch_message(self, mid):
        return self.starter

    def history(self, limit=None, oldest_first=False):
        async def gen():
            messages = [self.starter] + self.replies
            if not oldest_first:
                messages.reverse()
            for m in messages[:limit]:
                yield m
        return gen()


class Forum(object):
    def __init__(self, name):
        self.id = next(_ids)
        self.name = name
        self.type = type('T', (), {'name': 'forum'})()


class Guild(object):
    def __init__(self):
        self.id = next(_ids)
        self.name = 'Thornswood'
        self.tasks = Forum(bot.TASKS_NAME)
        self.dev = Forum(bot.DEV_TASKS_NAME)
        self.channels = [self.tasks, self.dev]
        self.threads = {}
        self.members = {}

    def add(self, *things):
        for t in things:
            if isinstance(t, Thread):
                self.threads[t.id] = t
            else:
                self.members[t.id] = t

    def get_thread(self, tid):
        return self.threads.get(tid)

    async def fetch_channel(self, cid):
        raise bot.discord.NotFound(type('R', (), {'status': 404, 'reason': 'x'})(), 'gone')

    def get_member(self, uid):
        return self.members.get(uid)


class Payload(object):
    def __init__(self, g, who, thread, emoji=OK, message_id=None, channel_id=None):
        self.guild_id = g.id
        self.user_id = who.id
        self.member = who
        self.channel_id = channel_id or thread.id
        self.message_id = message_id or thread.id
        self.emoji = emoji


g = Guild()
ME = Person('Thornswood', is_bot=True)
M.client = type('C', (), {'user': ME, 'get_guild': lambda self, gid: g if gid == g.id else None,
                          'guilds': [g]})()
M.dev_tasks_forum = lambda guild: guild.dev
tester = Person('Lucrexiana', [Role('Member'), Role('Playtester')])
staff = Person('Djinn', [Role('Playtester'), Role('Dev')])
member = Person('Somebody', [Role('Member')])
g.add(tester, staff, member, ME)

post = Thread('Rank bar on the Skill tree', g.tasks.id)
failing = Thread('Sleep in any bed', g.tasks.id,
                 [Msg(1, tester, 'The bed says  you cannot sleep here.'),
                  Msg(2, staff, '', files=1), Msg(3, member, ''),
                  Msg(4, ME, 'a line of the bot')])
devpost = Thread('Check the dev restart', g.dev.id)
stray = Thread('Posted by somebody', g.tasks.id)
other = Thread('A thread in another forum', 4242)
g.add(post, failing, devpost, stray, other)

KNOWN = {'tasks': {'7173': {'thread_id': post.id, 'sig': 'Rank bar\nbody'},
                   '6712': {'thread_id': failing.id, 'sig': 'Sleep\nbody'}},
         'dev': {'7999': {'thread_id': devpost.id, 'sig': 'Dev\nbody'}}}
M._known_read = lambda: KNOWN

SAID = []      # (issue, text) comments
FILED = []     # (title, body, labels)
STOP = {'say': False}


def say(number, text):
    if STOP['say']:
        raise OSError('GitHub did not answer')
    SAID.append((number, text))


def file(title, body, labels):
    FILED.append((title, body, labels))
    return 8200 + len(FILED)


M.github_say = say
M.github_file = file
M.github_issue = lambda n: {'labels': [{'name': 'area: Gamemode'}, {'name': 'Main Findings'},
                                       {'name': 'claimed: Claude'}]}


def run(c):
    return asyncio.run(c)


def read_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def read_text(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def fresh():
    del SAID[:], FILED[:], LOGS[:]
    M._STATE['marks'] = None
    if os.path.exists(M.MARKS_STATE):
        os.remove(M.MARKS_STATE)


# ------------------------------------------------------------------- P --
fresh()
run(bot.on_raw_reaction_add(Payload(g, tester, post)))
yes('P1 a playtester\'s pass mark writes one comment, on the post\'s issue',
    len(SAID) == 1 and SAID[0][0] == 7173 and not FILED)
text = SAID[0][1] if SAID else ''
yes('P2 its first line is Checked: passed', text.split('\n')[0] == 'Checked: passed')
yes('P3 it names who, their role, when and the server',
    'Lucrexiana' in text and '(Playtester)' in text and 'UTC' in text and 'on Main' in text and '#' + bot.TASKS_NAME in text)
task_made = '2026-12-01T00:00:00Z'
yes('P4 that comment takes the post down (checked_since)',
    bot.checked_since([{'body': text, 'created_at': '2026-12-06T22:00:00Z'}], task_made))
run(bot.on_raw_reaction_add(Payload(g, staff, devpost)))
yes('P5 a staff member\'s mark in #dev-test-tasks writes on that post\'s issue, on Dev',
    len(SAID) == 2 and SAID[1][0] == 7999 and '(Dev)' in SAID[1][1] and 'on Dev' in SAID[1][1])

# ------------------------------------------------------------------- F --
fresh()
run(bot.on_raw_reaction_add(Payload(g, staff, failing, emoji=NO)))
yes('F1 a fail mark files one finding, then writes one comment', len(FILED) == 1 and len(SAID) == 1)
title, body, labels = FILED[0] if FILED else ('', '', [])
yes('F2 the finding is a Main finding with the issue\'s area labels and no others',
    labels == ['Main Findings', 'area: Gamemode'])
yes('F3 its title names the post', title == 'Failed test task: Sleep in any bed')
yes('F4 it carries the replies as typed, in a block, and a Done when line',
    '<pre>' in body and 'Lucrexiana' in body and 'The bed says you cannot sleep here.' in body
    and '1 file attached' in body and 'Done when:' in body and '#6712' in body)
yes('F5 the bot\'s own lines are not in it', 'a line of the bot' not in body)
yes('F6 a reply it cannot read is counted, not dropped', 'could not read the words of 1 reply' in body)
c = SAID[0][1] if SAID else ''
yes('F7 the comment starts Checked: failed, names the finding and carries the replies',
    c.split('\n')[0] == 'Checked: failed' and '#8201' in c and 'The bed says' in c)
yes('F8 a failed check leaves the post up',
    not bot.checked_since([{'body': c, 'created_at': '2026-12-06T22:00:00Z'}], task_made))

# A long post crosses the first page even when every reply fits (#11018).
fresh()
devpost.replies = [Msg(i, tester, 'r%03d' % i) for i in range(1, 111)]
run(bot.on_raw_reaction_add(Payload(g, staff, devpost, emoji=NO)))
yes('F9 every reply reaches both the Dev finding and the comment in order',
    len(FILED) == len(SAID) == 1 and all(
        text.count('UTC: r') == 110 and 0 < text.find('r001') < text.find('r100') < text.find('r110')
        for text in (FILED[0][1], SAID[0][1])))

fresh()
devpost.replies = [Msg(1, member), Msg(2, ME, 'ignored')] + [
    Msg(i, tester, 'entry %d ' % i + 'a' * 2100) for i in range(3, 7)]
run(bot.on_raw_reaction_add(Payload(g, staff, devpost, emoji=NO)))
yes('F10 a full report keeps the latest whole replies and counts only omitted readable replies',
    len(FILED) == len(SAID) == 1 and all(
        '2 earlier replies' in text and 'could not read the words of 1 reply' in text
        and 'entry 4' not in text and 0 < text.find('entry 5') < text.find('entry 6')
        and text.count('a' * 2100) == 2
        for text in (FILED[0][1], SAID[0][1])))
devpost.replies = [Msg(1, tester, 'first'), Msg(2, staff, 'last')]
pair, _ = run(M._replies(devpost))
room = M.REPLIES_ROOM
try:
    M.REPLIES_ROOM = len(pair)
    exact, _ = run(M._replies(devpost))
    M.REPLIES_ROOM -= 1
    over, _ = run(M._replies(devpost))
finally:
    M.REPLIES_ROOM = room
yes('F11 the last character fits and one more leaves out precisely the first reply',
    exact == pair and 'first' in exact and '1 earlier reply' in over
    and 'first' not in over and over.endswith('last'))
devpost.replies = [Msg(i, member) for i in range(1, 104)]
empty = M._replies_block(*run(M._replies(devpost)))
yes('F12 unread replies on later pages count even when none had words',
    '103 replies' in empty and 'Nothing was written' not in empty)
devpost.replies = []

# ------------------------------------------------------------------- N --
fresh()
run(bot.on_raw_reaction_add(Payload(g, member, post)))
yes('N1 a mark from somebody with no Playtester or staff role writes nothing', not SAID and not FILED)
run(bot.on_raw_reaction_add(Payload(g, ME, post)))
yes('N2 the bot\'s own mark writes nothing', not SAID)
run(bot.on_raw_reaction_add(Payload(g, tester, post, message_id=12345)))
yes('N3 a mark on a reply writes nothing', not SAID)
run(bot.on_raw_reaction_add(Payload(g, tester, post, emoji='\N{THUMBS UP SIGN}')))
yes('N4 another emoji writes nothing', not SAID)
run(bot.on_raw_reaction_add(Payload(g, tester, other)))
yes('N5 a post in another forum writes nothing', not SAID)
run(bot.on_raw_reaction_add(Payload(g, tester, stray)))
yes('N6 a post that is no issue\'s writes nothing, and the log says so',
    not SAID and any('no issue' in l for l in LOGS))

# ------------------------------------------------------------------- O --
fresh()
run(bot.on_raw_reaction_add(Payload(g, tester, post)))
run(bot.on_raw_reaction_add(Payload(g, tester, post)))
yes('O1 the same mark again writes nothing', len(SAID) == 1)
run(bot.on_raw_reaction_remove(Payload(g, tester, post)))
run(bot.on_raw_reaction_add(Payload(g, tester, post)))
yes('O2 taken off and made again, it is written again', len(SAID) == 2)
KNOWN['tasks']['7173']['sig'] = 'Rank bar\na rewritten task'
M._STATE['marks'] = None
saved = read_json(M.MARKS_STATE)
yes('O3 test-marks.json keeps the mark against its test task', len(saved['seen']) == 1)
fresh()
STOP['say'] = True
run(bot.on_raw_reaction_add(Payload(g, staff, failing, emoji=NO)))
STOP['say'] = False
yes('O4 GitHub failing after the finding is filed leaves it unwritten and says so',
    len(FILED) == 1 and not SAID and any('could not be written' in l for l in LOGS))
M._STATE['marks'] = None       # as after a restart: read back from the file
run(bot.on_raw_reaction_add(Payload(g, staff, failing, emoji=NO)))
yes('O5 written again later, the finding is not filed twice, and the comment names it',
    len(FILED) == 1 and len(SAID) == 1 and '#8201' in SAID[0][1])
fresh()
with open(M.MARKS_STATE, 'w', encoding='utf-8') as f:
    f.write('{ broken')
run(bot.on_raw_reaction_add(Payload(g, tester, post)))
yes('O6 an unreadable test-marks.json writes nothing, and says so',
    not SAID and any('cannot be read' in l for l in LOGS))

# ------------------------------------------------------------------- S --
fresh()
post.starter.reactions = [Reaction(OK, [tester, member])]
failing.starter.reactions = [Reaction(NO, [staff]), Reaction('\N{THUMBS UP SIGN}', [tester])]
run(M.sweep_all_marks())
st = read_json(M.MARKS_STATE)
yes('S1 the first sweep writes nothing and notes the marks that are up',
    not SAID and not FILED and len(st['seen']) == 2 and st.get('since'))
M._STATE['marks'] = None
devpost.starter.reactions = [Reaction(OK, [staff])]
run(M.sweep_all_marks())
yes('S2 a later sweep writes a mark made while the bot was away, and says so',
    len(SAID) == 1 and SAID[0][0] == 7999 and 'while the bot was away' in SAID[0][1])
post.starter.reactions = []
M._STATE['marks'] = None
run(M.sweep_all_marks())
st = read_json(M.MARKS_STATE)
yes('S3 a mark taken off meanwhile is forgotten', not any(k.startswith('%d:' % post.id) for k in st['seen']))
post.starter.reactions = [Reaction(OK, [tester])]
M._STATE['marks'] = None
run(M.sweep_all_marks())
yes('S4 and made again, it is written', len(SAID) == 2 and SAID[1][0] == 7173)
failing.archived = True
failing.starter.reactions = [Reaction(NO, [tester])]
M._STATE['marks'] = None
run(M.sweep_all_marks())
yes('S5 an archived post is not swept', len(SAID) == 2 and not FILED)

# ------------------------------------------------------------------- W --
src = dict((n, read_text(os.path.join(HERE, n))) for n in ('bot.py', 'bot_ready.py'))
yes('W1 bot.py loads it', 'import bot_marks' in src['bot.py'])
yes('W2 the client\'s one reaction event hands each reaction to it and the rules gate',
    M.mark_added in bot.REACTION_ADDS and M.mark_removed in bot.REACTION_REMOVES
    and sys.modules['bot_rules_gate'].on_raw_reaction_add in bot.REACTION_ADDS
    and bot.client.intents.guild_reactions)
yes('W3 each connection sweeps', 'asyncio.create_task(sweep_all_marks())' in src['bot_ready.py'])

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
