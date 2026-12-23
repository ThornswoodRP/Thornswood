"""
test-9624-earlier-files.py

  python .\\bot\\tests\\test-9624-earlier-files.py

#9624. The bot kept no picture from a later message of a post it carried
before it began keeping later messages' files: Read-PostFiles brought down
1 of the 9 pictures on Playtest 13 (#9170) and none for Salty's findings
(#9171). Since #8937 keep_posts trails carrying on its own mark, kept_to, and
this holds what that left out, with one keeping path:

  - a post the record holds but Discord has archived, as it does to a quiet
    post and as the bot does once a post's issues close, is read by its id
    and kept, every picture of it;
  - on a post with one issue, every carried message goes under that issue,
    and GitHub is asked nothing;
  - a carry made before the record held its runs, on a post with more than
    one issue, goes under the issue whose comment (or body) holds the mark of
    the last message of its run: Salty's pictures under #9171, the issue
    filed for what came later, never under its closed first issue #9100;
  - after runs_from, the record's own runs say the issue, and GitHub is
    asked nothing;
  - the bot's own messages and messages after the last one carried keep
    nothing;
  - a refused file is said once and kept on the next pass; a post Discord
    no longer has is not asked for again; a pass with nothing new reads
    nothing, on GitHub or Discord;
  - the carry records runs_from with its first run (note_run), and there is
    one keeping path: the carry keeps no file and has no backfill of its own.

Nothing leaves this machine. GitHub and Discord are stand-ins; the record
and the kept files are in a scratch folder.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import inspect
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
    m = re.match(r'^/repos/%s/issues/(\d+)/comments\?' % REPO, path)
    if m:
        return [{'body': b} for b in comments.get(int(m.group(1)), [])]
    m = re.match(r'^/repos/%s/issues/(\d+)$' % REPO, path)
    if m:
        return board[int(m.group(1))]
    raise AssertionError('no stand-in for ' + url)


def save(rec):
    bot._state_write(bot.POSTS_FILE, rec)


def read():
    return bot._state_read(bot.POSTS_FILE)


said = bot.Said()


def keep(forums):
    rec = read()

    async def go():
        return await bot.keep_posts([(f, 'Tester report') for f in forums], rec, ME,
                                    save=save, said=said, get=get)
    return asyncio.run(go())


def kept(number):
    folder = os.path.join(scratch, 'post-files', str(number))
    return sorted(os.listdir(folder)) if os.path.isdir(folder) else []


def line(mid):
    return bot._carry_line(bot.carry_mark(mid))


def name(mid, k, f):
    return bot.file_name(bot.carry_mark(mid), k, f)


g = Guild()
# Playtest 13, as the bot filed and carried it before 19 Dec: its first
# message with one picture, then later messages with eight more, carried in
# two comments onto #9170, and the bot's own answer between them. Discord has
# archived it, so it is not among the forum's live posts.
play = Thread(POST, 'Main Playtest #13 (12-15)', '1) items', ['first.png'], archived=True)
play.messages += [
    msg(POST + 1 * step, '2) music', person(11), ['a.png', 'b.png']),
    msg(POST + 2 * step, 'This is on the board for the team as #9170.', BOT, ['bot.png']),
    msg(POST + 3 * step, '3) weapon', person(11), ['c.png']),
    msg(POST + 4 * step, '', person(11), ['d.png', 'e.png', 'f.png']),
    msg(POST + 5 * step, '4) escape', person(11), ['g.png', 'h.png']),
    # After the last message carried: not carried yet, so not kept yet.
    msg(POST + 9 * step, 'later', person(11), ['later.png']),
]
g.threads[POST] = play
# Salty's findings: its first issue closed, so what came later went onto a
# new issue, #9171, whose body carries the mark. Then, once the record held
# its runs, one more carry onto #9171.
salty = Thread(SALTY, "Salty's Findings", 'list', [])
salty.messages += [msg(SALTY + step, 'pics', person(12), ['s1.png', 's2.png']),
                   msg(SALTY + 3 * step, 'one more', person(12), ['s3.png'])]
g.threads[SALTY] = salty
board[9100] = {'number': 9100, 'title': 'Salty', 'state': 'closed', 'labels': [], 'body': ''}
board[9171] = {'number': 9171, 'title': "Salty's Findings, more on the post", 'state': 'open',
               'labels': [], 'body': 'More on the post\n\npics\n' + line(SALTY + step)}
comments[9171] = ['More on the post\n\none more\n' + line(SALTY + 3 * step)]
# A post the record holds but Discord no longer has.
GONE = POST - 10 ** 12

findings = Forum('test-findings', g, [salty])     # Playtest 13 is archived, so not listed
save({'posts': {
    str(play.id): {'forum': 'test-findings', 'title': play.name, 'at': '2026-12-15T19:01:00Z',
                   'told': True, 'issues': {'9170': 'open'}, 'carried': POST + 5 * step,
                   'first': bot.first_sig('1) items', 1), 'kept': True},
    str(salty.id): {'forum': 'test-findings', 'title': salty.name, 'at': '2026-12-16T02:01:00Z',
                    'told': True, 'issues': {'9100': 'closed:completed', '9171': ''},
                    'carried': SALTY + 3 * step, 'first': bot.first_sig('list', 0),
                    'runs_from': SALTY + step, 'carried_to': [[SALTY + 3 * step, 9171]]},
    str(GONE): {'forum': 'test-findings', 'title': 'Gone', 'at': '2026-12-01T00:00:00Z',
                'told': True, 'issues': {'9050': 'open'}, 'carried': GONE + step},
}})

# One picture Discord refuses on the first try.
play.messages[3].attachments[0].refuse = 1

print('First pass: Discord refuses one picture')
got = keep([findings])
r = read()['posts']
yes('the refusal is said once to staff', sum('could not be kept on the box' in s for s in staff) == 1)
yes('Playtest 13 was read by its id though Discord had archived it', POST in g.fetched)
yes('its pictures up to the refused one are kept, and keeping stops before it',
    kept(9170) == sorted([name(POST, 1, 'first.png'), name(POST + step, 1, 'a.png'),
                          name(POST + step, 2, 'b.png')])
    and r[str(play.id)]['kept_to'] == POST + 2 * step)
yes('Salty\'s first pictures are kept under #9171, the issue its later messages went on, not #9100',
    kept(9171) == sorted([name(SALTY + step, 1, 's1.png'), name(SALTY + step, 2, 's2.png'),
                          name(SALTY + 3 * step, 1, 's3.png')])
    and kept(9100) == [] and r[str(salty.id)]['kept_to'] == SALTY + 3 * step
    and 'carried_to' not in r[str(salty.id)])
yes('  its marks were read from GitHub once, for the carry made before runs were recorded',
    len([u for u in asks if '/issues/9171/comments' in u]) == 1)
yes('the post Discord no longer has is marked kept and not asked for again',
    r[str(GONE)]['kept_to'] == GONE + step)
yes('Playtest 13 asked GitHub nothing: it has one issue',
    not any('/9170' in u for u in asks))

print('Second pass')
asks.clear()
g.fetched.clear()
got = keep([findings])
want = sorted([name(POST, 1, 'first.png'), name(POST + step, 1, 'a.png'), name(POST + step, 2, 'b.png'),
               name(POST + 3 * step, 1, 'c.png'),
               name(POST + 4 * step, 1, 'd.png'), name(POST + 4 * step, 2, 'e.png'),
               name(POST + 4 * step, 3, 'f.png'),
               name(POST + 5 * step, 1, 'g.png'), name(POST + 5 * step, 2, 'h.png')])
yes('all nine of Playtest 13\'s pictures are kept under #9170 (%d)' % len(kept(9170)), kept(9170) == want)
yes('the bot\'s own message and the one not carried yet keep nothing',
    not any('bot.png' in n or 'later.png' in n for n in kept(9170)))
yes('the record says Playtest 13 is kept to its last carried message',
    read()['posts'][str(play.id)]['kept_to'] == POST + 5 * step and got == [str(play.id)])
yes('Salty\'s post and the gone one are not read again', SALTY not in g.fetched and GONE not in g.fetched
    and asks == [])

print('A third pass')
asks.clear()
g.fetched.clear()
reads = (play.reads, salty.reads)
got = keep([findings])
yes('reads nothing again, on GitHub or Discord',
    got == [] and asks == [] and g.fetched == [] and (play.reads, salty.reads) == reads)

print('Once more is carried, keeping goes on from there')
play.messages.append(msg(POST + 10 * step, 'more', person(11), ['m.png']))
rec = read()
bot.note_run(rec['posts'][str(play.id)], POST + 10 * step, 9170)
save(rec)
yes('note_run writes runs_from once, at the last message carried before its first run',
    rec['posts'][str(play.id)]['runs_from'] == POST + 5 * step
    and rec['posts'][str(play.id)]['carried'] == POST + 10 * step
    and rec['posts'][str(play.id)]['carried_to'] == [[POST + 10 * step, 9170]])
bot.note_run(rec['posts'][str(play.id)], POST + 11 * step, 9170)
yes('  and leaves it as it was on the next run', rec['posts'][str(play.id)]['runs_from'] == POST + 5 * step)
rec['posts'][str(play.id)]['carried'] = POST + 10 * step
rec['posts'][str(play.id)]['carried_to'] = [[POST + 10 * step, 9170]]
save(rec)
asks.clear()
keep([findings])
yes('the newly carried messages\' files are kept, asking GitHub nothing',
    name(POST + 10 * step, 1, 'm.png') in kept(9170) and name(POST + 9 * step, 1, 'later.png') in kept(9170)
    and asks == [])

print('One keeping path')
src = inspect.getsource(bot.carry_posts)
yes('the carry keeps no file and has no backfill of its own',
    'keep_files' not in src and 'keep_earlier_files' not in src and 'later_kept' not in src
    and not hasattr(bot, 'keep_earlier_files') and not hasattr(bot, 'keep_carried_files'))
yes('  and records every run through note_run', src.count('note_run(') == 2 and "append([" not in src)

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
