"""
test-9624-earlier-files.py

  python .\\bot\\tests\\test-9624-earlier-files.py

#9624. The bot kept no picture from a later message of a post it carried
before it began keeping later messages' files: keep_files runs for a later
message only in the pass that carries it, and the backfill for posts filed
earlier (the record's `kept`) covers the first message only. Read-PostFiles
brought down 1 of the 9 pictures on Playtest 13 (#9170) and none for Salty's
findings (#9171).

Checked here, against the real carry_posts and the record it writes to disk:
  - a post whose record has `kept` for its first message and whose later
    messages were carried before, with pictures, gets every one of those
    pictures kept, each under the issue its carried comment went on (the
    comment's mark names the last message it carried);
  - a post Discord has archived is read too, by its id;
  - the bot's own messages and messages after the last one carried are not
    kept by this (the carry keeps a new message itself);
  - a refused file is said once and the post is tried again on the next
    pass; once all are kept the record says so and it is never read for
    this again, and GitHub is asked nothing more;
  - a post filed after this change writes `later_kept` with its first
    carry, so it is never read for this at all.

Nothing leaves this machine. GitHub and Discord are stand-ins; the record
and the kept files are in a scratch folder.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import re
import tempfile
import types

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


scratch = tempfile.mkdtemp(prefix='thornswood-9624-')
bot.POSTS_FILE = os.path.join(scratch, 'forum-posts.json')
bot.POST_FILES = os.path.join(scratch, 'post-files')
logged, staff = [], []
bot.log = lambda *a: logged.append(' '.join(str(x) for x in a))


async def staff_say(text, **kw):
    staff.append(text)
bot.report_say = staff_say

ME = 900
REPO = 'ThornswoodRP/Thornswood'
POST = bot.snowflake_at('2026-12-15T19:00:00Z')
SALTY = bot.snowflake_at('2026-12-16T02:00:00Z')
step = 10 ** 9


def person(pid):
    return types.SimpleNamespace(id=pid, bot=False)


BOT = types.SimpleNamespace(id=ME, bot=True)


class Att(object):
    def __init__(self, filename, data=b'picture bytes', refuse=0):
        self.filename, self.data, self.size = filename, data, len(data)
        self.refuse = refuse

    async def read(self):
        if self.refuse:
            self.refuse -= 1
            raise discord.HTTPException(types.SimpleNamespace(status=503, reason='Unavailable'),
                                        {'message': 'try later', 'code': 0})
        return self.data


def msg(mid, text, author, names=()):
    return types.SimpleNamespace(id=mid, content=text, author=author,
                                 attachments=[Att(n) for n in names])


class Thread(object):
    def __init__(self, tid, name, text, names=(), archived=False):
        self.id, self.name, self.archived = tid, name, archived
        self.applied_tags = []
        self.messages = [msg(tid, text, person(11), names)]
        self.reads = 0

    async def fetch_message(self, mid):
        for m in self.messages:
            if m.id == mid:
                return m
        raise discord.NotFound(types.SimpleNamespace(status=404, reason='Not Found'),
                               {'message': 'Unknown Message', 'code': 10008})

    async def history(self, limit=None, after=None, oldest_first=None):
        self.reads += 1
        for m in sorted(self.messages, key=lambda m: m.id):
            if after is None or m.id > after.id:
                yield m


class Guild(object):
    def __init__(self):
        self.threads = {}
        self.fetched = []

    async def fetch_channel(self, tid):
        self.fetched.append(tid)
        if tid in self.threads:
            return self.threads[tid]
        raise discord.NotFound(types.SimpleNamespace(status=404, reason='Not Found'),
                               {'message': 'Unknown Channel', 'code': 10003})


class Forum(object):
    def __init__(self, name, guild, live):
        self.name, self.guild, self.threads = name, guild, list(live)
        self.type = discord.ChannelType.forum


board, comments, asks = {}, {}, []


def get(url):
    asks.append(url)
    path = url.split('api.github.com', 1)[-1]
    if path == '/repos/' + REPO:
        return {'full_name': REPO}
    m = re.match(r'^/repos/%s/issues/(\d+)/comments\?' % REPO, path)
    if m:
        return [{'body': b} for b in comments.get(int(m.group(1)), [])]
    m = re.match(r'^/repos/%s/issues/(\d+)$' % REPO, path)
    if m:
        return board[int(m.group(1))]
    if path.startswith('/repos/%s/issues?' % REPO):
        return []
    raise AssertionError('no stand-in for ' + url)


def comment(number, text):
    raise AssertionError('nothing new is carried in this test')


def file(title, body, labels):
    raise AssertionError('nothing new is filed in this test')


def save(rec):
    bot._state_write(bot.POSTS_FILE, rec)


def read():
    return bot._state_read(bot.POSTS_FILE)


said = bot.Said()


def carry(forums, now='2026-12-20T21:00:00Z'):
    rec = read()

    async def go():
        return await bot.carry_posts([(f, 'Tester report') for f in forums], rec, ME, file=file,
                                     comment=comment, get=get, save=save, said=said, now=now)
    return asyncio.run(go())


def kept(number):
    folder = os.path.join(scratch, 'post-files', str(number))
    return sorted(os.listdir(folder)) if os.path.isdir(folder) else []


def line(mid):
    return bot._carry_line(bot.carry_mark(mid))


g = Guild()
# Playtest 13, as the bot filed and carried it before 19 Dec: its first
# message with one picture (kept by the record's `kept`), then later
# messages with eight more, carried in two comments onto #9170, and the
# bot's own answer between them.
play = Thread(POST, 'Main Playtest #13 (12-15)', '1) items', ['first.png'], archived=True)
play.messages += [
    msg(POST + 1 * step, '2) music', person(11), ['a.png', 'b.png']),
    msg(POST + 2 * step, 'This is on the board for the team as #9170.', BOT, ['bot.png']),
    msg(POST + 3 * step, '3) weapon', person(11), ['c.png']),
    msg(POST + 4 * step, '', person(11), ['d.png', 'e.png', 'f.png']),
    msg(POST + 5 * step, '4) escape', person(11), ['g.png', 'h.png']),
    # After the last message carried: the next carry keeps it itself.
    msg(POST + 9 * step, '', BOT),
]
g.threads[POST] = play
board[9170] = {'number': 9170, 'title': play.name, 'state': 'open', 'labels': [], 'body': 'filed'}
comments[9170] = ['More on the post\n\n2) music\n' + line(POST + 2 * step),
                  'More on the post\n\n3) weapon\n4) escape\n' + line(POST + 5 * step)]
# Salty's findings: its issue closed, so what came later went onto a new
# issue, #9171, whose body carries the mark.
salty = Thread(SALTY, "Salty's Findings", 'list', [])
salty.messages += [msg(SALTY + step, 'pics', person(12), ['s1.png', 's2.png'])]
g.threads[SALTY] = salty
board[9100] = {'number': 9100, 'title': 'Salty', 'state': 'closed', 'labels': [], 'body': ''}
board[9171] = {'number': 9171, 'title': "Salty's Findings, more on the post", 'state': 'open',
               'labels': [], 'body': 'More on the post\n\npics\n' + line(SALTY + step)}
# A post the record holds but Discord no longer has.
GONE = POST - 10 ** 12
board[9050] = {'number': 9050, 'title': 'Gone', 'state': 'open', 'labels': [], 'body': ''}

findings = Forum('test-findings', g, [salty])     # Playtest 13 is archived, so not listed
save({'posts': {
    str(play.id): {'forum': 'test-findings', 'title': play.name, 'at': '2026-12-15T19:01:00Z',
                   'told': True, 'issues': {'9170': 'open'}, 'carried': POST + 5 * step,
                   'first': bot.first_sig('1) items', 1), 'kept': True},
    str(salty.id): {'forum': 'test-findings', 'title': salty.name, 'at': '2026-12-16T02:01:00Z',
                    'told': True, 'issues': {'9100': 'closed:completed', '9171': ''},
                    'carried': SALTY + step, 'first': bot.first_sig('list', 0)},
    str(GONE): {'forum': 'test-findings', 'title': 'Gone', 'at': '2026-12-01T00:00:00Z',
                'told': True, 'issues': {'9050': 'open'}, 'carried': GONE},
}})
# The first message's picture, as the record's `kept` left it.
os.makedirs(os.path.join(scratch, 'post-files', '9170'))
first_name = bot.file_name(bot.carry_mark(POST), 1, 'first.png')
with open(os.path.join(scratch, 'post-files', '9170', first_name), 'wb') as f:
    f.write(b'picture bytes')

# One picture Discord refuses on the first try.
play.messages[3].attachments[0].refuse = 1

print('First pass: Discord refuses one picture')
got = carry([findings])
yes('nothing is carried onto the board again', got == [])
yes('the refusal is said once to staff', sum('could not be kept on the box' in s for s in staff) == 1)
r = read()['posts']
yes('Playtest 13 is left to try again on the next pass', not r[str(play.id)].get('later_kept'))
yes('the post Discord no longer has is not tried again', r[str(GONE)].get('later_kept') is True)
yes('Salty\'s pictures are kept under #9171, the issue its later messages went on',
    kept(9171) == [bot.file_name(bot.carry_mark(SALTY + step), k, 's%d.png' % k) for k in (1, 2)]
    and kept(9100) == [] and r[str(salty.id)].get('later_kept') is True)

print('Second pass')
asks.clear()
carry([findings])
want = sorted([first_name] + [
    bot.file_name(bot.carry_mark(POST + 1 * step), 1, 'a.png'),
    bot.file_name(bot.carry_mark(POST + 1 * step), 2, 'b.png'),
    bot.file_name(bot.carry_mark(POST + 3 * step), 1, 'c.png'),
    bot.file_name(bot.carry_mark(POST + 4 * step), 1, 'd.png'),
    bot.file_name(bot.carry_mark(POST + 4 * step), 2, 'e.png'),
    bot.file_name(bot.carry_mark(POST + 4 * step), 3, 'f.png'),
    bot.file_name(bot.carry_mark(POST + 5 * step), 1, 'g.png'),
    bot.file_name(bot.carry_mark(POST + 5 * step), 2, 'h.png')])
yes('all nine of Playtest 13\'s pictures are kept under #9170 (%d)' % len(kept(9170)),
    kept(9170) == want)
yes('the post was read by its id though Discord had archived it', POST in g.fetched)
yes('the bot\'s own message is not kept', not any('bot.png' in n for n in kept(9170)))
yes('the record now says every later message\'s files are kept',
    read()['posts'][str(play.id)].get('later_kept') is True)
yes('Salty\'s post is not read again', [u for u in asks if '/9171' in u or '/9100' in u] == [])

print('A third pass')
asks.clear()
g.fetched.clear()
reads = play.reads
carry([findings])
yes('reads nothing again, on GitHub or Discord',
    asks == [] and g.fetched == [] and play.reads == reads)

print('A post filed after this change')
NEW = bot.snowflake_at('2026-12-20T20:00:00Z')
new = Thread(NEW, 'Main Playtest #17', 'one', [])
g.threads[NEW] = new
findings.threads.append(new)
board[9700] = {'number': 9700, 'title': new.name, 'state': 'open', 'labels': [], 'body': 'one'}
rec = read()
rec['posts'][str(NEW)] = {'forum': 'test-findings', 'title': new.name,
                          'at': '2026-12-20T20:01:00Z', 'told': True, 'issues': {'9700': 'open'}}
save(rec)
asks.clear()
g.fetched.clear()
carry([findings])
yes('its first carry writes later_kept, so it is never read for this',
    read()['posts'][str(NEW)].get('later_kept') is True and NEW not in g.fetched)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
