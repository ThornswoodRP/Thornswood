"""
test-8125-forum-posts.py

  python .\\bot\\tests\\test-8125-forum-posts.py

#8125. Posts in Discord #suggestions and #test-findings never reached the
board or heard back: on 6 Dec 2026 every one of them was on the board only
because somebody copied it there by hand, and none was told what became of
it. bot_posts.py files each new post as an issue and answers on the post.

Checked here, against the real file_posts and answer_posts and the record
they write to disk:
  - a new post becomes an issue labelled Suggestion or Tester report, with
    triage and the area its forum tag names, its words as typed with Discord
    ids and emails left out, the forum and title as the way back, never who
    wrote it, and a Done when line;
  - the bot's own post (the Report a problem panel) is not filed, and a post
    the team filed by hand (ON_THE_BOARD) is not filed again;
  - each post is answered with its issue, and again when the issue
    closes or opens again, each once;
  - a bot restart between filing and answering, and one between GitHub
    making the issue and the record holding its number, files nothing twice
    and still answers;
  - GitHub refusing, Discord refusing an answer, Discord holding back the
    words, and one person posting more than five in an hour are each said
    and leave nothing lost.

Nothing leaves this machine. GitHub, Discord, the staff channel and the
clock are stand-ins; the record is a file in a scratch folder.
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
import io
import types
import urllib.error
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


scratch = tempfile.mkdtemp(prefix='thornswood-8125-')
bot.POSTS_FILE = os.path.join(scratch, 'forum-posts.json')
bot.POST_FILES = os.path.join(scratch, 'post-files')
logged, staff = [], []
bot.log = lambda *a: logged.append(' '.join(str(x) for x in a))


async def staff_say(text, **kw):
    staff.append(text)
bot.report_say = staff_say

ME = 900
REPO = 'ThornswoodRP/Thornswood'


class Gone(discord.NotFound):
    def __init__(self):
        Exception.__init__(self, 'Unknown Message')
        self.status, self.code, self.text = 404, 10008, 'Unknown Message'


class Refused(discord.HTTPException):
    def __init__(self):
        Exception.__init__(self, 'Missing Permissions')
        self.status, self.code, self.text = 403, 50013, 'Missing Permissions'



class Att(object):
    """An attachment as discord.py gives it: a name, a size, and read()."""
    def __init__(self, filename, data=b'picture bytes'):
        self.filename, self.data, self.size = filename, data, len(data)

    async def read(self):
        return self.data


class Thread(object):
    def __init__(self, tid, name, owner, text='', tags=(), files=0, author_bot=False):
        self.id, self.name, self.owner_id = tid, name, owner
        self.applied_tags = [types.SimpleNamespace(name=t) for t in tags]
        self.first = None if text is None else types.SimpleNamespace(
            id=tid, content=text, attachments=[Att('shot %d.png' % k) for k in range(files)], stickers=[],
            author=types.SimpleNamespace(id=owner, bot=author_bot, display_name='Kaltec'))
        self.sent = []
        self.refuse = 0
        self.archived = False
        self.archives = 0
        self.refuse_archive = 0

    async def edit(self, archived=None, **kw):
        if self.refuse_archive:
            self.refuse_archive -= 1
            raise Refused()
        self.archived = archived
        self.archives += 1

    async def fetch_message(self, mid):
        if self.first is None or mid != self.id:
            raise Gone()
        return self.first

    async def send(self, text, **kw):
        if self.refuse:
            self.refuse -= 1
            raise Refused()
        yes('  an answer is sent with every mention off',
            kw.get('allowed_mentions') is not None and not kw['allowed_mentions'].everyone
            and not kw['allowed_mentions'].users and not kw['allowed_mentions'].roles)
        self.sent.append(text)
        self.archived = False      # as Discord does: a message opens it again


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
        self.channels = forums

    def _all(self):
        return [t for f in self.forums for t in list(f.threads) + list(f._archived)]

    def get_thread(self, tid):
        return None

    async def fetch_channel(self, tid):
        for t in self._all():
            if t.id == tid:
                return t
        raise Gone()


# The board.
board = {}
for n in (6893, 7175, 7958, 7959, 7960):
    board[n] = {'number': n, 'title': 'Old issue %d' % n, 'state': 'closed', 'state_reason': 'completed',
                'labels': [], 'body': '', 'updated_at': '2026-12-05T00:00:00Z'}
changed_now = set()
gets = []
filed_asks = []
make_then_fail = [False]
refuse_file = [0]


def get(url):
    gets.append(url)
    path = url.split('api.github.com', 1)[-1]
    if path == '/repos/' + REPO:
        return {'full_name': REPO}
    if path.startswith('/repos/%s/labels' % REPO):
        return [{'name': n} for n in ('area: In-game', 'area: Launcher', 'area: Mods', 'bug', 'Suggestion')]
    m = re.match(r'^/repos/%s/issues/(\d+)$' % REPO, path)
    if m:
        if board.get(int(m.group(1))) is None:
            # Deleted from the board: GitHub answers 410.
            raise urllib.error.HTTPError(url, 410, 'Gone', {}, io.BytesIO(b''))
        return board[int(m.group(1))]
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    if path.startswith('/repos/%s/issues?' % REPO) and 'labels' in q:
        return [dict(i) for i in board.values() if i and q['labels'][0] in [l['name'] for l in i['labels']]]
    if path.startswith('/repos/%s/issues?' % REPO):
        return [dict(board[n]) for n in sorted(changed_now)]
    raise AssertionError('no stand-in for ' + url)


def file(title, body, labels):
    if refuse_file[0]:
        refuse_file[0] -= 1
        raise RuntimeError('GitHub refused: 502')
    n = 9001 + len([k for k in board if k > 9000])
    filed_asks.append((title, body, list(labels)))
    board[n] = {'number': n, 'title': title, 'state': 'open', 'state_reason': None,
                'labels': [{'name': l} for l in labels], 'body': body}
    if make_then_fail[0]:
        make_then_fail[0] = False
        raise ConnectionResetError('the line dropped after GitHub made it')
    return n


def save(rec):
    bot._state_write(bot.POSTS_FILE, rec)


def read():
    return bot._state_read(bot.POSTS_FILE)


said = bot.Said()


def run_pass(guild, rec, now):
    async def go():
        forums = bot.posts_forums(guild)
        await bot.file_posts(forums, rec, ME, file=file, get=get, save=save, said=said, now=now)
        await bot.answer_posts(guild, rec, get=get, save=save, said=said, now=now)
    asyncio.run(go())


ID = '123456789012345678'
tavern = Thread(101, 'Tavern Missing Cooking', 11, 'cook pot please')
rods = Thread(102, 'Fishing rods please', 12,
              'I want rods. Ping me <@%s> or mail me at someone@example.com\n# not a heading' % ID,
              tags=('In-game', 'Mods', 'Wishlist'), files=2)
panel = Thread(103, 'Report a problem', ME, 'Report a problem panel')
kaltec = Thread(104, "Kaltec's Findings", 13, 'four things')
crash = Thread(105, 'Crash at Riften gate', 14, 'it crashed', tags=('Launcher',))
suggestions = Forum('suggestions', [tavern, rods])
findings = Forum('test-findings', [panel, kaltec], archived=[crash])
guild = Guild([suggestions, findings])

print('First pass: two new posts, two filed by hand, the panel')
rec = read()
yes('no record yet reads as empty, not as unreadable', rec == {})
run_pass(guild, rec, '2026-12-06T23:00:00Z')
yes('two issues were filed, the new suggestion and the new finding',
    [a[0] for a in filed_asks] == ['Fishing rods please', 'Crash at Riften gate'])
t, body, labels = filed_asks[0]
yes('the suggestion is labelled Suggestion and triage, with the areas its tags name',
    labels == ['Suggestion', 'triage', 'area: In-game', 'area: Mods'])
yes('the finding is labelled Tester report and triage, with area: Launcher',
    filed_asks[1][2] == ['Tester report', 'triage', 'area: Launcher'])
yes('the issue names the forum and the post as the way back',
    body.startswith('Posted in Discord #suggestions as ` Fishing rods please `'))
yes('what they said is in, as typed, in a block GitHub reads no markdown in',
    '<pre>I want rods.' in body and '# not a heading</pre>' in body)
yes('no Discord id in the issue, not even inside a mention',
    not re.search(r'(?<![\d.])\d{17,20}(?![\d.])', body) and '[a Discord id, left out]' in body)
yes('an id that ends a sentence is left out too (#10975)',
    bot.kept_private('my id is 615236910243119104.') == 'my id is [a Discord id, left out].')
yes('and so is the last id of a channel link at the end of a sentence',
    re.findall(r'\d{17,20}', bot.kept_private('here https://discord.com/channels/'
                                              '1100000000000000001/1200000000000000002/1300000000000000003.')) == [])
yes('a number with a decimal point is not an id',
    bot.kept_private('it rose 1.234567890123456789 and 123456789012345678.5') ==
    'it rose 1.234567890123456789 and 123456789012345678.5')
yes('no email address in the issue', 'example.com' not in body and '[an email address, left out]' in body)
yes('not who wrote it', 'Kaltec' not in filed_asks[1][1] and '12' not in re.sub(r'\d{3,}', '', body.split('\n')[0]))
yes('its files are counted, not linked', 'It came with 2 pictures or files, on the post.' in body)
yes('a Done when line, for a suggestion and for a finding',
    'Done when: the team has built it' in body and 'Done when: the problem is fixed' in filed_asks[1][1])
yes('the finding asks for its area and Main or Dev Findings',
    'give it its area and Main or Dev Findings' in filed_asks[1][1])
yes('the issue carries the post\'s mark', bot._mark_line(bot.post_mark(102)) in body)
yes('the bot\'s own panel post is neither filed nor answered', not panel.sent and '103' not in rec['posts'])
yes('the posts filed by hand are not filed again (Kaltec\'s matched with its mark)',
    rec['posts']['101']['issues'] == {'6893': 'closed:completed'}
    and sorted(rec['posts']['104']['issues']) == ['7175', '7958', '7959', '7960'])
yes('the new suggestion is answered with its issue and what comes next',
    len(rods.sent) == 1 and '#9001 <https://github.com/%s/issues/9001>' % REPO in rods.sent[0]
    and 'What becomes of it is said here' in rods.sent[0])
yes('the archived finding is answered too', len(crash.sent) == 1 and '#9002' in crash.sent[0])
yes('a post filed by hand hears its issue and that it is done, in one answer',
    len(tavern.sent) == 1 and '#6893 <' in tavern.sent[0] and '#6893, Old issue 6893: done.' in tavern.sent[0]
    and 'What becomes of it' not in tavern.sent[0])
yes('one post on four issues hears all four in one answer',
    len(kaltec.sent) == 1 and kaltec.sent[0].count(': done.') == 4)
yes('a post whose issues are all done is archived after its answer',
    tavern.archived and tavern.archives == 1 and read()['posts']['101'].get('archived'))
yes('Kaltec\'s findings stay up though all four are done (Patrick, 6 Dec)',
    not kaltec.archived and kaltec.archives == 0 and read()['posts']['104'].get('keep'))
yes('a post whose issue is still open stays up', not rods.archived and not crash.archived)
yes('the record on disk holds every post and the pass\'s stamp',
    read()['since'] == '2026-12-06T23:00:00Z' and sorted(read()['posts']) == ['101', '102', '104', '105'])

print('A restart, then a pass with nothing new')
rec = read()
gets.clear()
run_pass(guild, rec, '2026-12-06T23:05:00Z')
yes('after a restart nothing is filed again', len(filed_asks) == 2)
yes('and nothing is said again', [len(t.sent) for t in (tavern, rods, kaltec, crash)] == [1, 1, 1, 1])
yes('and nothing archived is archived again', tavern.archives == 1 and kaltec.archives == 0)
yes('the board is read as one list of changes, not an issue at a time',
    [g for g in gets if '/issues' in g and 'since=' in g] and not [g for g in gets if re.search(r'/issues/\d+$', g)])

print('The suggestion is turned down')
changed_now.add(9001)
run_pass(guild, read(), '2026-12-06T23:15:00Z')
yes('a change that is no outcome is not told', len(rods.sent) == 1)
board[9001]['state'], board[9001]['state_reason'] = 'closed', 'not_planned'
run_pass(guild, read(), '2026-12-06T23:20:00Z')
yes('the post hears it was closed without the change, and where why is',
    len(rods.sent) == 2 and 'closed without this change. Why is on the issue: <https://github.com/' in rods.sent[1])
yes('and, done, it is archived', rods.archived and rods.archives == 1)
board[9001]['state'], board[9001]['state_reason'] = 'open', None
run_pass(guild, read(), '2026-12-06T23:25:00Z')
yes('and that it is open again when it is reopened', len(rods.sent) == 3 and 'back to open work' in rods.sent[2])
yes('which brings it out of the archive, and the record says so',
    not rods.archived and not read()['posts']['102'].get('archived'))
changed_now.clear()

print('A stop between GitHub making the issue and the record holding it')
late = Thread(106, 'More hairstyles', 15, 'more hair')
suggestions.threads.append(late)
make_then_fail[0] = True
run_pass(guild, read(), '2026-12-06T23:30:00Z')
on_disk = read()['posts']['106']
yes('the record holds the post as being filed, with no number',
    on_disk.get('filing') == '2026-12-06T23:30:00Z' and on_disk.get('issues') == {})
yes('it is said once, and the post is not answered yet', len(late.sent) == 0 and
    any('could not be filed' in s for s in staff))
asks = len(filed_asks)
run_pass(guild, read(), '2026-12-06T23:35:00Z')
yes('after the restart the issue GitHub made is found by its mark, not filed again',
    len(filed_asks) == asks and read()['posts']['106']['issues'] == {'9003': 'open'})
yes('and the post is answered with it', len(late.sent) == 1 and '#9003' in late.sent[0])

print('GitHub refusing, then taking it')
other = Thread(107, 'Horses', 16, 'horses please')
suggestions.threads.append(other)
refuse_file[0] = 1
staff.clear()
run_pass(guild, read(), '2026-12-06T23:40:00Z')
yes('a refusal is said in the staff channel', len(staff) == 1 and 'GitHub said' in staff[0])
run_pass(guild, read(), '2026-12-06T23:45:00Z')
yes('and the post is filed when GitHub takes it, once', [a[0] for a in filed_asks].count('Horses') == 1
    and len(other.sent) == 1)

print('Discord refusing an answer, across a restart')
board[9004]['state'], board[9004]['state_reason'] = 'closed', 'completed'
changed_now.add(9004)
other.refuse = 1
run_pass(guild, read(), '2026-12-06T23:50:00Z')
changed_now.clear()
yes('the refusal is said once, in Discord\'s own words', any('Missing Permissions' in s for s in staff)
    and len(other.sent) == 1 and read()['posts']['107'].get('unsaid'))
run_pass(guild, read(), '2026-12-06T23:55:00Z')
yes('the next pass still says it, though the list of changes no longer holds it',
    len(other.sent) == 2 and ': done.' in other.sent[1] and not read()['posts']['107'].get('unsaid'))
yes('and archives it once it is told', other.archived and read()['posts']['107'].get('archived'))

print('Discord refusing to archive')
board[9003]['state'], board[9003]['state_reason'] = 'closed', 'duplicate'
changed_now.add(9003)
late.refuse_archive = 1
staff.clear()
run_pass(guild, read(), '2026-12-06T23:57:00Z')
changed_now.clear()
yes('the duplicate is said, and the refused archive is said once',
    len(late.sent) == 2 and 'another issue already covers it' in late.sent[1]
    and len([x for x in staff if 'refused to archive' in x]) == 1 and not late.archived)
run_pass(guild, read(), '2026-12-06T23:58:00Z')
yes('the next pass archives it, saying nothing again', late.archived and len(late.sent) == 2
    and read()['posts']['106'].get('archived'))

print('Discord holding back the words')
blank = Thread(108, 'Nothing here', 17, '')
findings.threads.append(blank)
staff.clear()
asks = len(filed_asks)
run_pass(guild, read(), '2026-12-07T00:00:00Z')
run_pass(guild, read(), '2026-12-07T00:05:00Z')
yes('a post whose words Discord gives as empty is not filed', len(filed_asks) == asks and '108' not in read()['posts'])
yes('and the cause is said once, naming Message Content Intent',
    len([s for s in staff if 'Message Content Intent' in s]) == 1)
findings.threads.remove(blank)
gone = Thread(109, 'Deleted one', 18, None)
findings.threads.append(gone)
run_pass(guild, read(), '2026-12-07T00:10:00Z')
yes('a post whose first message is gone is recorded and not filed', read()['posts']['109'].get('gone') is True)

print('One person posting six in an hour')
many = [Thread(200 + i, 'Idea %d' % i, 19, 'idea %d' % i) for i in range(6)]
suggestions.threads.extend(many)
run_pass(guild, read(), '2026-12-07T01:00:00Z')
yes('five are filed', len([a for a in filed_asks if a[0].startswith('Idea ')]) == 5)
yes('the sixth waits, unrecorded', '205' not in read()['posts'])
run_pass(guild, read(), '2026-12-07T02:01:00Z')
yes('and is filed once the hour allows', len([a for a in filed_asks if a[0].startswith('Idea ')]) == 6)

print('An issue deleted from the board (#10976)')
board[8801] = None
board[8802] = None
board[8803] = {'number': 8803, 'title': 'Lanterns', 'state': 'closed', 'state_reason': 'completed',
               'labels': [], 'body': ''}
refused_one, told_one, later = Thread(301, 'Refused', 31), Thread(302, 'Told', 32), Thread(303, 'Later', 33)
gone_guild = Guild([Forum('suggestions', [refused_one, told_one, later])])
gone_rec = {'since': '2026-12-08T00:00:00Z', 'swept': '2026-12-08T00:00:00Z', 'posts': {
    '301': {'forum': 'suggestions', 'title': 'Refused', 'told': True, 'unsaid': True, 'issues': {'8801': 'open'}},
    '302': {'forum': 'suggestions', 'title': 'Told', 'told': True, 'issues': {'8802': 'open'}},
    '303': {'forum': 'suggestions', 'title': 'Later', 'told': True, 'issues': {'8803': 'open'}}}}
changed_now.add(8803)
staff.clear()


def answer_only(rec, now):
    asyncio.run(bot.answer_posts(gone_guild, rec, get=get, save=lambda r: None, said=said, now=now))


try:
    answer_only(gone_rec, '2026-12-08T00:10:00Z')
    passed = True
except urllib.error.HTTPError:
    passed = False
changed_now.clear()
yes('a deleted issue read on its own does not stop the pass', passed)
yes('the post after it is told and archived', ': done.' in ''.join(later.sent) and later.archived)
yes('the refused post is told its issue left the board, with no link, and archived',
    any('#8801: taken off the board' in t and 'github.com' not in t for t in refused_one.sent)
    and refused_one.archived and not gone_rec['posts']['301'].get('unsaid'))
yes('within the hour a post already told open is not asked about again', told_one.sent == [])
answer_only(gone_rec, '2026-12-08T01:05:00Z')
yes('once the hour is up its open issue is asked about by number, and the post told and archived',
    any('#8802: taken off the board' in t for t in told_one.sent) and told_one.archived
    and gone_rec['posts']['302']['issues']['8802'] == 'closed:deleted')
asked = len(gets)
answer_only(gone_rec, '2026-12-08T01:10:00Z')
yes('and nothing is asked again of a post that is done',
    not [u for u in gets[asked:] if re.search(r'/issues/88\d\d$', u)] and len(told_one.sent) == 1)

print('Dev findings, including the two posts already filed by hand (#11278)')
for issue in (6721, 11279, 11280, 11282):
    board[issue] = {'number': issue, 'state': 'open', 'labels': [], 'body': ''}
old_mark = bot.post_mark
bot.post_mark = lambda tid: {501: '0f148447199c16d6', 502: '42ba17e89955055a'}.get(tid, old_mark(tid))
playtest = Thread(501, 'Renamed after filing', 121, 'private')
cursor = Thread(502, 'Mouse cursor at character select', 122, 'private')
fresh = Thread(503, cursor.name, 123, 'PrivateName https://example.com/log Crash.log',
               tags=('Launcher', 'PrivateName'), files=1)
dev = Forum('dev-test-findings', [cursor, Thread(510, 'panel', ME)], archived=[playtest, fresh])
dev_guild = Guild([dev, Forum('dev-test-tasks', [Thread(540, 'Task', 123, 'ignore')])])
before = len(filed_asks)
run_pass(dev_guild, {'posts': {}}, '2027-01-01T22:10:00Z')
yes('each original Dev post gets its two issues even after a title change',
    len(playtest.sent) == len(cursor.sent) == 1
    and all(n in playtest.sent[0] for n in ('#6721', '#11279'))
    and all(n in cursor.sent[0] for n in ('#11280', '#11282')))
yes('a new Dev report with an old title gets its own issue and reply, even from the archive',
    len(filed_asks) == before + 1 and len(fresh.sent) == 1)
subject, description, labels = filed_asks[-1]
yes('the public issue carries its area, Dev label, subject and opaque receipt only',
    set(labels) == {'Tester report', 'triage', 'Dev Findings', 'area: Launcher'}
    and 'character select' in subject.lower() and bot.post_mark(503) in description
    and all(t not in subject + description for t in (cursor.name, 'PrivateName', 'example.com',
                                                       'Crash.log', 'shot 0.png', 'Kaltec')))
run_pass(dev_guild, read(), '2027-01-01T22:15:00Z')
yes('a restart repeats neither an issue nor its answer',
    len(filed_asks) == before + 1 and len(fresh.sent) == len(cursor.sent) == len(playtest.sent) == 1)
bot.post_mark = old_mark
lost = Thread(504, 'PrivateName posted a report', 124, 'private', tags=('PrivateName',))
dev.threads.append(lost)
make_then_fail[0] = True
run_pass(dev_guild, read(), '2027-01-01T22:20:00Z')
yes('the private report is pending when the GitHub reply gets lost',
    not lost.sent and read()['posts']['504'].get('filing') and 'PrivateName' not in str(filed_asks[-1]))
run_pass(dev_guild, read(), '2027-01-01T22:25:00Z')
yes('the receipt recovers the Dev report without a second issue',
    len(filed_asks) == before + 2 and len(lost.sent) == 1)
old_name = bot.DEV_FINDINGS_NAME
bot.DEV_FINDINGS_NAME = 'test-findings'
yes('overlapping settings still visit the forum once, with the private rules',
    bot.posts_forums(Guild([findings])) == [(findings, 'Tester report')]
    and 'PrivateName' not in str(sys.modules['bot_posts'].post_issue(
        'test-findings', 'PrivateName', [], 'PrivateName', 0, bot.post_mark(509))))
bot.DEV_FINDINGS_NAME = old_name

print('Pieces')
yes('area_labels matches a tag to an area by name, case and spaces aside',
    bot.area_labels(['in-GAME ', 'nope'], ['area: In-game', 'area: Mods']) == ['area: In-game'])
yes('a mark holds no run of digits a Discord id could be',
    all(not re.search(r'\d{17}', bot.post_mark(n)) for n in (1, 10 ** 18, 1549254990110134374)))
yes('ON_THE_BOARD keys are in the form posts are looked up by',
    all(bot.board_key(f, t) == (f, t) for f, t in bot.ON_THE_BOARD))
src = harness_bot.source()
yes('the bot starts the watch once, on ready', 'asyncio.create_task(watch_posts())' in src)

shutil.rmtree(scratch, ignore_errors=True)
print('\n%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
