"""
test-8924-post-carry.py

  python .\\bot\\tests\\test-8924-post-carry.py

#8924. The bot filed a forum post's first message as it read it a minute
after the post went up, and nothing after: "Main Playtest #12 (12-13)" went
on the board with its first item only, and the rest stayed in Discord.
carry_posts in bot_posts.py carries what came later onto the board.

Checked here, against the real carry_posts and the record it writes to disk:
  - later messages from people on a filed post still up go onto its open
    issue in one comment, oldest first, as typed, with ids and emails left
    out and never who wrote them; the bot's own answers are not carried;
  - an edited first message goes on as it reads now, once, and a post filed
    before the record kept the first message's hash is compared with the
    words its issue holds;
  - a post the team put on the board by hand carries only what comes after
    this began;
  - a post whose issues are all closed gets a new issue for what came later,
    with the forum's labels, and the post is answered with it;
  - a stop between GitHub taking a comment and the record holding it says
    nothing twice, and GitHub refusing loses nothing;
  - an archived post, a post not filed yet, and a pass with nothing new ask
    GitHub for nothing.
  - each file on a filed post's messages, up to the last one carried, is
    kept on the box under the issue its words went onto, named by the
    message's mark (#8937); a file Discord refuses is tried again on the
    next pass; and a post carried before the bot kept files gets every
    message's files on the next pass.

Nothing leaves this machine. GitHub, Discord and the staff channel are
stand-ins; the record is a file in a scratch folder.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import re
import shutil
import tempfile
import types
import urllib.parse

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('GITHUB_TOKEN', None)
os.environ['GITHUB_TOKEN_FILE'] = ''

import harness_bot  # noqa: E402

bot = harness_bot.whole()
import discord  # noqa: E402

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


scratch = tempfile.mkdtemp(prefix='thornswood-8924-')
bot.POSTS_FILE = os.path.join(scratch, 'forum-posts.json')
bot.POST_FILES = os.path.join(scratch, 'post-files')
logged, staff = [], []
bot.log = lambda *a: logged.append(' '.join(str(x) for x in a))


async def staff_say(text, **kw):
    staff.append(text)
bot.report_say = staff_say

ME = 900
REPO = 'ThornswoodRP/Thornswood'
# Message ids as Discord makes them: a post at 19:39 on 13 Dec 2026, and its
# messages after it.
POST = bot.snowflake_at('2026-12-13T19:39:13Z')


def person(pid):
    return types.SimpleNamespace(id=pid, bot=False, display_name='Kaltec')


BOT = types.SimpleNamespace(id=ME, bot=True, display_name='Thornswood')


def msg(mid, text, author, files=0):
    return types.SimpleNamespace(id=mid, content=text, author=author,
                                 attachments=[Att('shot %d.png' % k) for k in range(files)])



class Att(object):
    """An attachment as discord.py gives it: a name, a size, and read()."""
    def __init__(self, filename, data=b'picture bytes'):
        self.filename, self.data, self.size = filename, data, len(data)

    async def read(self):
        return self.data


class Thread(object):
    def __init__(self, tid, name, owner, text, tags=(), archived=False):
        self.id, self.name, self.owner_id = tid, name, owner
        self.applied_tags = [types.SimpleNamespace(name=t) for t in tags]
        self.archived = archived
        self.messages = [msg(tid, text, person(owner))]
        self.sent = []
        self.reads = 0

    async def fetch_message(self, mid):
        for m in self.messages:
            if m.id == mid:
                return m
        raise AssertionError('no message %d' % mid)

    async def history(self, limit=None, after=None, oldest_first=None):
        self.reads += 1
        yes('  history is read after the last message carried, oldest first',
            after is not None and oldest_first is True)
        for m in sorted(self.messages, key=lambda m: m.id):
            if m.id > after.id:
                yield m

    async def send(self, text, **kw):
        self.sent.append(text)
        self.archived = False

    async def edit(self, archived=None, **kw):
        self.archived = archived


class Forum(object):
    def __init__(self, name, live, archived=()):
        self.name, self.threads, self._archived = name, list(live), list(archived)
        self.type = discord.ChannelType.forum

    async def archived_threads(self, limit=None):
        for th in self._archived:
            yield th


class Guild(object):
    def __init__(self, forums):
        self.forums = forums

    def get_thread(self, tid):
        return None

    async def fetch_channel(self, tid):
        for f in self.forums:
            for t in list(f.threads) + list(f._archived):
                if t.id == tid:
                    return t
        raise AssertionError('no thread %d' % tid)


board = {}
comments = {}
asks = []
fail_after = [False]
refuse = [0]


def get(url):
    asks.append(('GET', url))
    path = url.split('api.github.com', 1)[-1]
    if path == '/repos/' + REPO:
        return {'full_name': REPO}
    if path.startswith('/repos/%s/labels' % REPO):
        return [{'name': n} for n in ('area: In-game', 'area: Launcher', 'bug', 'Tester report')]
    m = re.match(r'^/repos/%s/issues/(\d+)/comments\?' % REPO, path)
    if m:
        return [{'body': b} for b in comments.get(int(m.group(1)), [])]
    m = re.match(r'^/repos/%s/issues/(\d+)$' % REPO, path)
    if m:
        return board[int(m.group(1))]
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    if path.startswith('/repos/%s/issues?' % REPO) and 'labels' in q:
        return [dict(i) for i in board.values() if q['labels'][0] in [l['name'] for l in i['labels']]]
    if path.startswith('/repos/%s/issues?' % REPO):
        return []
    raise AssertionError('no stand-in for ' + url)


def comment(number, text):
    asks.append(('COMMENT', number))
    if refuse[0]:
        refuse[0] -= 1
        raise RuntimeError('GitHub refused: 502')
    comments.setdefault(number, []).append(text)
    if fail_after[0]:
        fail_after[0] = False
        raise ConnectionResetError('the line dropped after GitHub took it')
    return {}


def file(title, body, labels):
    asks.append(('FILE', title))
    n = 9101 + len([k for k in board if k > 9100])
    board[n] = {'number': n, 'title': title, 'state': 'open', 'state_reason': None,
                'labels': [{'name': l} for l in labels], 'body': body}
    return n


def save(rec):
    bot._state_write(bot.POSTS_FILE, rec)


def read():
    return bot._state_read(bot.POSTS_FILE)


said = bot.Said()


def carry(forums, now='2026-12-13T21:00:00Z'):
    rec = read()

    async def go():
        fs = [(f, 'Tester report') for f in forums]
        return await bot.carry_posts(fs, rec, ME, file=file, comment=comment, get=get, save=save,
                                     said=said, now=now)
    return asyncio.run(go())


def keep(forums):
    rec = read()

    async def go():
        return await bot.keep_posts([(f, 'Tester report') for f in forums], rec, ME, save=save, said=said)
    return asyncio.run(go())


# The playtest post as the bot filed it, before the record kept the hash.
play = Thread(POST, 'Main Playtest #12 (12-13)', 11, '1) sounds for 3 mins', tags=('In-Game',))
body12 = sys.modules['bot_posts'].post_issue('test-findings', play.name, ['In-Game'], '1) sounds for 3 mins', 0,
                        bot.post_mark(POST))[1]
board[8907] = {'number': 8907, 'title': play.name, 'state': 'open', 'state_reason': None,
               'labels': [{'name': 'Tester report'}], 'body': body12}
# A post the team put on the board by hand, kept up, its issue closed.
kaltec = Thread(POST - 10 ** 15, "Kaltec's Findings", 13, 'four things')
board[7175] = {'number': 7175, 'title': 'Old', 'state': 'closed', 'state_reason': 'completed',
               'labels': [], 'body': ''}
# An archived post, and a post not filed yet.
old = Thread(POST - 2 * 10 ** 15, 'Old one', 14, 'old', archived=True)
board[8000] = {'number': 8000, 'title': 'Old one', 'state': 'open', 'labels': [], 'body': ''}
fresh = Thread(POST + 10 ** 12, 'Not filed yet', 15, 'new')
findings = Forum('test-findings', [play, kaltec, old, fresh])
save({'posts': {
    str(play.id): {'forum': 'test-findings', 'title': play.name, 'author': '11',
                   'at': '2026-12-13T19:40:00Z', 'told': True, 'issues': {'8907': 'open'}},
    str(kaltec.id): {'forum': 'test-findings', 'title': kaltec.name, 'told': True, 'keep': True,
                     'issues': {'7175': 'closed:completed'}},
    str(old.id): {'forum': 'test-findings', 'title': 'Old one', 'at': '2026-12-01T00:00:00Z',
                  'told': True, 'issues': {'8000': 'open'}},
}})

ID = '123456789012345678'
step = 10 ** 9
play.messages += [
    msg(POST + 1 * step, '2) bow string floats <@%s>' % ID, person(11)),
    msg(POST + 2 * step, 'This is on the board for the team as #8907.', BOT),
    msg(POST + 3 * step, '3) mail me at someone@example.com\n# not a heading', person(16), files=2),
]
kaltec.messages.append(msg(kaltec.id + step, 'said on 1 Dec, before this began', person(13)))

print('First pass: the playtest post has two later items and the bot\'s answer')
got = carry([findings])
c = comments.get(8907, [])
yes('one comment carries both later items onto the open issue', got == [8907] and len(c) == 1)
yes('oldest first, as typed, in blocks GitHub reads no markdown in',
    c and c[0].index('2) bow string floats') < c[0].index('3) mail me') and '# not a heading</pre>' in c[0])
yes('the bot\'s own answer is not carried', c and 'This is on the board' not in c[0])
yes('no Discord id and no email address',
    c and not re.search(r'(?<![\d.])\d{17,20}(?![\d.])', c[0]) and 'example.com' not in c[0])
yes('never who wrote it', c and 'Kaltec' not in c[0])
yes('files are counted, not linked', c and 'It came with 2 pictures or files, on the post.' in c[0])
yes('the comment names the post and carries its mark',
    c and '` Main Playtest #12 (12-13) `' in c[0] and bot._carry_line(bot.carry_mark(POST + 3 * step)) in c[0])
yes('the first message, unchanged since it was filed, is not carried',
    c and 'first message' not in c[0].split('\n\n', 1)[1])
r = read()['posts']
yes('the record holds the last message carried and the first message\'s hash',
    r[str(play.id)]['carried'] == POST + 3 * step and r[str(play.id)]['first']
    and 'carrying' not in r[str(play.id)])
yes('the carry keeps no file itself', not os.path.isdir(os.path.join(scratch, 'post-files')))
asks.clear()
kp = keep([findings])
kept = sorted(os.listdir(os.path.join(scratch, 'post-files', '8907')))
yes('keeping asks GitHub for nothing', asks == [])
yes('the bot keeps a copy of each file on a carried message, under its issue (#8937)',
    kp == [str(play.id)] and read()['posts'][str(play.id)]['kept_to'] == POST + 3 * step and
    kept == [bot.file_name(bot.carry_mark(POST + 3 * step), k, 'shot %d.png' % (k - 1)) for k in (1, 2)])
yes('a kept file is named by the message\'s mark, never a Discord id',
    all(not re.search(r'\d{17}', n) for n in kept))
yes('the comment says the copies can be brought down',
    c and "'Read-PostFiles -Issue <this issue>'" in c[0])
yes('a name from outside never becomes a path',
    bot.file_name('m', 1, '..\\..\\evil/x.png') == 'm-1-_.._evil_x.png' and bot.file_name('m', 2, '') == 'm-2-file')
yes('a post put on the board by hand carries nothing from before this began',
    7175 not in comments and r[str(kaltec.id)]['carried'] == bot.snowflake_at('2026-12-13T21:00:00Z'))
yes('an archived post and a post not filed yet are not read', old.reads == 0 and fresh.reads == 0
    and 8000 not in comments)

print('A pass with nothing new')
asks.clear()
got = carry([findings], '2026-12-13T21:05:00Z')
yes('asks GitHub for nothing and carries nothing', got == [] and asks == [])

print('The tester edits the first message and adds a fourth item')
play.messages[0].content = '1) sounds for 3 mins\n1b) also at the door'
play.messages.append(msg(POST + 4 * step, '4) torch stays lit', person(11)))
got = carry([findings], '2026-12-13T21:10:00Z')
c = comments[8907]
yes('one more comment, with the first message as it reads now, then the new item',
    got == [8907] and len(c) == 2 and 'edited since it was filed, now reads' in c[1]
    and c[1].index('1b) also at the door') < c[1].index('4) torch stays lit'))
yes('items already carried are not carried again', '2) bow string' not in c[1])
got = carry([findings], '2026-12-13T21:15:00Z')
yes('and the edit is carried once', got == [] and len(comments[8907]) == 2)

print('A stop between GitHub taking the comment and the record holding it')
play.messages.append(msg(POST + 5 * step, '5) door sticks', person(11)))
fail_after[0] = True
got = carry([findings], '2026-12-13T21:20:00Z')
yes('the drop is said once, and the record says what was being carried',
    got == [] and any('could not go on the board' in s for s in staff)
    and read()['posts'][str(play.id)]['carrying']['upto'] == POST + 5 * step)
got = carry([findings], '2026-12-13T21:25:00Z')
yes('after the restart the comment GitHub took is found by its mark, not made again',
    got == [8907] and len(comments[8907]) == 3 and read()['posts'][str(play.id)]['carried'] == POST + 5 * step
    and 'carrying' not in read()['posts'][str(play.id)])

print('GitHub refusing, then taking it')
play.messages.append(msg(POST + 6 * step, '6) horse falls through', person(11)))
refuse[0] = 1
staff.clear()
got = carry([findings], '2026-12-13T21:30:00Z')
yes('a refusal is said and nothing is lost', got == [] and len(comments[8907]) == 3)
got = carry([findings], '2026-12-13T21:35:00Z')
yes('the next pass carries it, once', got == [8907] and len(comments[8907]) == 4
    and '6) horse falls through' in comments[8907][3] and '5) door sticks' not in comments[8907][3])

print('Every issue of a post closed, then more is said on it')
rec = read()
rec['posts'][str(play.id)]['issues'] = {'8907': 'closed:completed'}
save(rec)
play.messages.append(msg(POST + 7 * step, '7) new thing after the fix', person(11), files=1))
got = carry([findings], '2026-12-13T21:40:00Z')
new = [n for n in board if n > 9100]
yes('what came later is filed as an issue of its own on the post',
    len(new) == 1 and got == new and '7) new thing after the fix' in board[new[0]]['body']
    and board[new[0]]['title'].endswith(', more on the post'))
yes('with the forum\'s label, triage and the area its tags name',
    new and [l['name'] for l in board[new[0]]['labels']] == ['Tester report', 'triage', 'area: In-game'])
yes('and the post is told of it by the next answer',
    new and read()['posts'][str(play.id)]['issues'].get(str(new[0])) == ''
    and read()['posts'][str(play.id)]['told'] is False and len(comments[8907]) == 4)
g = Guild([findings])


async def answer():
    await bot.answer_posts(g, read(), get=get, save=save, said=said, now='2026-12-13T21:45:00Z')
asyncio.run(answer())
yes('the answer names the new issue', play.sent and ('#%d' % new[0]) in play.sent[-1])

print('Discord refusing a file, then giving it')


class Refused(discord.HTTPException):
    def __init__(self):
        Exception.__init__(self, 'Forbidden')
        self.status, self.code, self.text = 403, 0, 'Forbidden'


rec = read()
rec['posts'][str(play.id)]['issues'] = {'8907': 'open'}
save(rec)
late = msg(POST + 8 * step, '8) see picture', person(11), files=1)
late.attachments[0].filename = 'late.png'
fails = [1]


async def flaky():
    if fails[0]:
        fails[0] -= 1
        raise Refused()
    return b'late bytes'
late.attachments[0].read = flaky
play.messages.append(late)
staff.clear()
got = carry([findings], '2026-12-13T21:50:00Z')
kp = keep([findings])
yes('the message is carried, the refused file is said once, and keeping stops before it',
    got == [8907] and '8) see picture' in comments[8907][-1]
    and any('could not be kept on the box' in x for x in staff)
    and read()['posts'][str(play.id)]['kept_to'] == POST + 7 * step)
yes('a message carried onto a new issue keeps its files under that issue',
    kp == [str(play.id)] and os.listdir(os.path.join(scratch, 'post-files', str(new[0])))
    == [bot.file_name(bot.carry_mark(POST + 7 * step), 1, 'shot 0.png')])
got = carry([findings], '2026-12-13T21:55:00Z')
kp = keep([findings])
yes('the next pass keeps it, and carries nothing again',
    got == [] and kp == [str(play.id)] and read()['posts'][str(play.id)]['kept_to'] == POST + 8 * step
    and 'carried_to' not in read()['posts'][str(play.id)]
    and bot.file_name(bot.carry_mark(POST + 8 * step), 1, 'late.png')
    in os.listdir(os.path.join(scratch, 'post-files', '8907')))
reads_before = play.reads
kp = keep([findings])
yes('a pass with nothing new to keep reads no history', kp == [] and play.reads == reads_before)

print('A post carried before the bot kept files')
back = Thread(POST + 10 ** 13, 'Main Playtest #13', 11, '1) see shot', tags=('In-Game',))
back.messages[0].attachments = [Att('first.png')]
back.messages += [
    msg(back.id + step, '2) and this', person(11), files=2),
    msg(back.id + 2 * step, 'This is on the board.', BOT, files=1),
    msg(back.id + 3 * step, '3) last one', person(11), files=1),
    msg(back.id + 4 * step, '4) not carried yet', person(11), files=1),
]
rec = read()
rec['posts'][str(back.id)] = {'forum': 'test-findings', 'title': back.name, 'at': '2026-12-13T19:40:00Z',
                              'told': True, 'issues': {'8950': 'open'}, 'carried': back.id + 3 * step,
                              'first': 'x', 'kept': True}
save(rec)
asks.clear()
keep([Forum('test-findings', [back])])
got8950 = sorted(os.listdir(os.path.join(scratch, 'post-files', '8950')))
yes('every message carried before gets its files, under the issue they went onto',
    got8950 == sorted([bot.file_name(bot.carry_mark(back.id), 1, 'first.png')]
                      + [bot.file_name(bot.carry_mark(back.id + step), k, 'shot %d.png' % (k - 1)) for k in (1, 2)]
                      + [bot.file_name(bot.carry_mark(back.id + 3 * step), 1, 'shot 0.png')]))
yes('the bot\'s own messages and what is not carried yet keep nothing',
    not any(bot.carry_mark(back.id + 2 * step) in n or bot.carry_mark(back.id + 4 * step) in n for n in got8950))
yes('and the record says how far it kept, asking GitHub nothing',
    read()['posts'][str(back.id)]['kept_to'] == back.id + 3 * step and asks == [])

print('Dev follow-ups leave the private conversation in Discord (#11278)')
private = Thread(POST + 2 * 10 ** 13, 'PrivateName private title', 112, 'private first',
                 tags=('In-Game', 'PrivateName'))
dev = Forum('dev-test-findings', [private])
save({'posts': {str(private.id): {'forum': dev.name, 'title': private.name, 'told': True,
                                  'issues': {'8907': 'open'}, 'carried': private.id,
                                  'first': bot.first_sig('private first', 0)}}})
private.messages[0].content = 'PrivateName edited the first line'
private.messages.append(msg(private.id + step, 'https://example.com/private Crash.log', person(112), files=1))
start_count = len(comments[8907])
got = carry([dev])
note = comments[8907][-1]
yes('an edit and reply notify the existing issue once, without copying staff text or links',
    got == [8907] and len(comments[8907]) == start_count + 1 and carry([dev]) == []
    and bot.carry_mark(private.id + step) in note and 'Dev' in note
    and not any(s in note for s in ('PrivateName', 'example.com', 'Crash.log', 'edited')))
rec = read()
rec['posts'][str(private.id)]['issues'] = {'8907': 'closed:completed'}
save(rec)
private.messages.append(msg(private.id + 2 * step, 'PrivateName reports another issue', person(112)))
got = carry([dev])
yes('a follow-up after closure gets a new private-safe Dev issue and its own receipt',
    len(got) == 1 and got[0] != 8907 and carry([dev]) == []
    and bot.carry_mark(private.id + 2 * step) in board[got[0]]['body']
    and 'PrivateName' not in str(board[got[0]])
    and {l['name'] for l in board[got[0]]['labels']} ==
        {'Tester report', 'triage', 'Dev Findings', 'area: In-game'})

print('Pieces')
yes('a carried mark holds no run of digits a Discord id could be',
    all(not re.search(r'\d{17}', bot.carry_mark(n)) for n in (1, 10 ** 18, POST)))
yes('snowflake_at gives the id Discord makes for that second',
    (bot.snowflake_at('2026-12-13T19:39:13Z') >> 22) + 1420070400000 == 1797190753000)
yes('filed_words reads back what an issue holds of the first message',
    bot.filed_words(body12) == bot._issue_text('1) sounds for 3 mins', 3000))
yes('a long run of messages is split so each comment fits GitHub',
    len(bot._carry_runs([(i, 'x' * 40000, None) for i in range(3)])) == 3)
src = harness_bot.source()
yes('the watch carries each pass, between filing and answering',
    re.search(r'await file_posts\(.*\n\s*await carry_posts\(.*\n\s*await keep_posts\(.*\n\s*await answer_posts\(',
              src) is not None)

shutil.rmtree(scratch, ignore_errors=True)
print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
