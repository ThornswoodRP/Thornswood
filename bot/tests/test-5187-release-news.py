"""
test-5187-release-news.py

Release news from the deploy agent (#5187): the agent leaves each deployed
Release's notes in for-bot\\news-<environment>.json (tools\\DeployAgent\\
News.cs), and the bot posts each tag once (bot.news_docs, news_plan,
news_post_parts, news_once).

It holds:
  - the files are read in the agent's shape; no folder is no news, a file
    that does not read is left out;
  - a release the dev server runs goes to #staff-news and a main one to
    #updates, each tag once; one only the site or the bot runs is neither
    server's news (#9784);
  - the notes merge-release.yml writes when nothing people would notice
    changed, empty notes, and a release deployed over a day ago are written
    down without a post;
  - the post (Patrick, 12 Nov 2026): the note's headline is the title, the
    footer says where, what the change touched and the build with "build"
    once ("Dev server · game server, launcher · build 1.3.51"), blue for dev
    and gold for main, no Claude Code footer, long notes cut at a line with
    the whole of them in a text file, on dev as on main (#9784);
  - a post covers every build since the one its server ran before, so a
    build dev refused is in the next dev post (#9784);
  - a Main Server change (only the bot or the site) is posted in #news once,
    labelled Main Server, read from the pull requests the Release carries;
  - its note is read by tools/ReleaseNotes/NoteRules.cs, the one copy of the
    rule, through pwsh's Add-Type, so "release note:" in any case counts as
    the check reads it, and nothing in bot/ reads the line itself (#6004);
    the bot is sent NoteRules.cs with its code;
  - a post that fails and those behind it survive a newer deployment and
    a bot restart, in order; the other channel goes on (#11070);
  - the record is saved after each one and keeps the newest 200 a channel;
  - the loop is started with the others, and the channel ids are by id;
  - a Release whose notes are edited after its news went out has its post
    brought to them (#7040): each post records the notes it shows, the
    Releases of the last seven days are read again every ten minutes, and a
    post whose Release's notes changed is edited, its footer and time kept.

The real bot module is imported. Never connects to anything.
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
import json
import re
import shutil
import tempfile
import time
import zoneinfo

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
os.environ.pop('GITHUB_TOKEN', None)
os.environ['GITHUB_TOKEN_FILE'] = ''

import harness_bot  # noqa: E402

bot = harness_bot.whole()
ZONES = 'America/Denver' in zoneinfo.available_timezones()   # Windows has none
FAIL = []
NOW = 1_800_000_000


def yes(what, cond):
    if not cond:
        FAIL.append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


def stamp(t):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))


def doc(env, tag, body='- The forge lists each ingot once.', name='', at=None):
    return {'environment': env, 'tag': tag, 'name': name or tag, 'body': body,
            'url': 'https://github.com/O/R/releases/tag/' + tag, 'commit': '0' * 40,
            'deployedUtc': stamp(NOW - 60 if at is None else at)}


class Msg:
    def __init__(self, i):
        self.id = i


class World:
    def __init__(self):
        self.posts, self.saves = [], 0
        self.down = set()
        self.saved = '{}'

    async def send(self, channel, parts):
        if channel in self.down:
            return None
        self.posts.append((channel, parts))
        return Msg(500 + len(self.posts))

    def save(self, state):
        self.saves += 1
        self.saved = json.dumps(state, sort_keys=True)

    def restart(self):
        return json.loads(self.saved)


def run(state, w, docs, now=NOW):
    return asyncio.run(bot.news_once(state, docs, w.send, w.save, now=now))


# ---- the files -------------------------------------------------------------
tmp = tempfile.mkdtemp(prefix='tw-news-')
try:
    yes('no folder is no news', bot.news_docs(os.path.join(tmp, 'none')) == [])
    with open(os.path.join(tmp, 'news-dev.json'), 'w', encoding='utf-8') as f:
        json.dump(doc('dev', 'build-1'), f)
    with open(os.path.join(tmp, 'news-site.json'), 'w', encoding='utf-8') as f:
        f.write('{ not json')
    with open(os.path.join(tmp, 'other.json'), 'w', encoding='utf-8') as f:
        json.dump(doc('dev', 'build-9'), f)
    got = bot.news_docs(tmp)
    yes('a news file is read, one that does not read and other files are left out',
        [d['tag'] for d in got] == ['build-1'])
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# ---- one post a tag, to its channel ----------------------------------------
state, w = {}, World()
done = run(state, w, [doc('dev', 'build-1', at=NOW - 30), doc('site', 'build-1', at=NOW - 20),
                      doc('discord', 'build-1', at=NOW - 10)])
yes('a release that reached dev, the site and the bot is one post, in #staff-news',
    done == [('dev', 'build-1', 'post')] and len(w.posts) == 1 and w.posts[0][0] == 'dev')
yes('the receipt is saved before sending and then replaced by its message',
    w.saves == 2 and w.restart()['said']['dev']['build-1']['message'] == 501 and not w.restart().get('pending'))
run(state, w, [doc('dev', 'build-1')])
yes('and never posted again', len(w.posts) == 1)
done = run(state, w, [doc('main', 'build-1')])
yes('the same release reaching main is main news, in #news', done == [('main', 'build-1', 'post')] and w.posts[-1][0] == 'main')
yes('environments map to their news', bot.news_channel_of('Main') == 'main' and bot.news_channel_of('dev') == 'dev'
    and bot.news_channel_of('site') is None and bot.news_channel_of('discord') is None)
# build-1.3.263, 21 Dec: the site and the bot took it, and dev refused it.
state, w = {}, World()
done = run(state, w, [doc('site', 'build-1.3.263', at=NOW - 30), doc('discord', 'build-1.3.263', at=NOW - 20)])
yes('a build only the site and the bot took is not dev news, and is not written down as said',
    done == [] and w.posts == [] and state['said'].get('dev') is None)
done = run(state, w, [doc('site', 'build-1.3.263', at=NOW - 30), doc('dev', 'build-1.3.263', at=NOW - 10)])
yes('  and is posted once the dev server runs it', done == [('dev', 'build-1.3.263', 'post')])

# ---- every release is posted (Patrick, 9 Nov); only a day-old one is not --
state, w = {}, World()
done = run(state, w, [doc('dev', 'build-2', body='Various bug fixes and improvements\n', at=NOW - 30),
                      doc('dev', 'build-3', body='\n---\n_Generated by [Claude Code](https://claude.ai/code)_\n', at=NOW - 20),
                      doc('dev', 'build-5', body='Nothing people would notice: every change in this release says none.', at=NOW - 15),
                      doc('dev', 'build-4', at=NOW - 25 * 3600)])
yes('a quiet release, empty notes and the old nothing line are all posted; a day-old release is written down',
    sorted(done) == [('dev', 'build-2', 'post'), ('dev', 'build-3', 'post'), ('dev', 'build-4', 'old'), ('dev', 'build-5', 'post')]
    and len(w.posts) == 3 and all(t in state['said']['dev'] for t in ('build-2', 'build-3', 'build-4', 'build-5')))
yes('  each quiet one says various bug fixes and improvements',
    all(bot.news_post_parts('dev', doc('dev', t, body=b))['title'] == 'Various bug fixes and improvements'
        and bot.news_post_parts('dev', doc('dev', t, body=b))['description'] == ''
        for t, b in (('build-2', 'Various bug fixes and improvements\n'), ('build-3', ''), ('build-5', 'Nothing people would notice: every change in this release says none.'))))

# ---- the post --------------------------------------------------------------
p = bot.news_post_parts('dev', doc('dev', 'build-5', name='Forge fixes',
                                   body='- The forge lists each ingot once.\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_'))
yes('notes with no headline are titled by the Release\'s own name, blue, with no Claude Code footer',
    p['title'] == 'Forge fixes' and p['color'] == 5477574 and p['footer'] == 'Dev server \u00b7 build 5'
    and p['description'] == '- The forge lists each ingot once.' and p['author'] == 'Thornswood dev')
p = bot.news_post_parts('dev', doc('dev', 'build-1.3.50', name='Release build-1.3.50',
                                   body='React to the rules to get in\n- Reacting gives Member.'),
                        ['game server', 'launcher'])
yes('a dev post is titled by the note\'s headline, not "Dev build: Release build-1.3.50"',
    p['title'] == 'React to the rules to get in' and p['description'] == '- Reacting gives Member.')
yes('  and its footer says where, what and the build, "build" once',
    p['footer'] == 'Dev server \u00b7 game server, launcher \u00b7 build 1.3.50'
    and p['footer'].lower().count('build') == 1)
yes('  and carries the time it was deployed, as the October posts did', p['at'] == NOW - 60)
p = bot.news_post_parts('main', doc('main', 'build-1.3.20', name='Release build-1.3.20', body='- A line.'))
yes('a main post is gold, says Main Server, and with no headline is the quiet title',
    p['title'] == 'Various bug fixes and improvements' and p['color'] == 13214795
    and p['author'] == 'Thornswood' and p['footer'] == 'Main Server \u00b7 build 1.3.20')
long = '\n'.join('- line %d of the notes' % i for i in range(400))
p = bot.news_post_parts('dev', doc('dev', 'build-6', body=long))
yes('long dev notes are cut at a line, under Discord\'s 4096, and say the rest is in the file',
    len(p['description']) <= 4004 and p['description'].endswith('\n...') and '\n- line' in p['description']
    and p['description'].startswith('Open the attached file for the full notes.'))
yes('  and the file holds every line of them', all('- line %d of the notes' % i in p['full_notes'].split('\n') for i in range(1, 400))
    and p['full_notes'].startswith('Various bug fixes and improvements') and p['file_name'] == 'dev-6-notes.txt')
wide = bot.news_post_parts('dev', doc('dev', 'build-6', body='Head\n' + '\n'.join('- ' + '\U0001f432' * 30 for _i in range(100))))
yes('  counted as Discord counts them', len(wide['description'].encode('utf-16-le')) // 2 <= 4096 and 'full_notes' in wide)
short = bot.news_post_parts('dev', doc('dev', 'build-6', body='Head\n- A line.'))
yes('notes that fit carry no file', short['description'] == '- A line.' and 'full_notes' not in short)
p = bot.day_parts('A site change\n' + long, ['site'], NOW)
yes('a long Main Server change carries its whole note too', '- line 399 of the notes' in p['full_notes']
    and len(p['description']) <= 4004 and p['file_name'] == 'main-server-notes.txt')

# ---- a Main update (#10489) -------------------------------------------------
# Main takes many builds at once, and its post is made from the one note of
# the update, main-news-1.3.<n>, never from the newest build's.
promoted = doc('main', 'build-1.3.171', body='Current work\n- The latest change.')
NOTE = {'tag_name': 'main-news-1.3.171', 'name': 'Main build-1.3.171 after build-1.3.150', 'body': '\n'.join(
    ['Dungeons, launcher and magic', '### Dungeons'] + ['- Dungeon change %d.' % n for n in range(4)]
    + ['### Magic', '- A magic change.', '### Launcher', '- Launcher change one.', '- Launcher change two.',
       '- ![The panel](https://thornswood.net/news-panel.png)',
       '### Staff only', '- Staff can move a chest.'])}


async def have_note(_channel, _doc):
    return NOTE


async def missing(_channel, _doc):
    return None


state, w = {}, World()
done = asyncio.run(bot.news_once(state, [promoted], w.send, w.save, now=NOW, ranges=missing))
yes('Main waits for its update\'s note without marking the post sent',
    not done and not w.posts and w.saves == 1 and not w.restart().get('said', {}).get('main'))
done = asyncio.run(bot.news_once(state, [promoted], w.send, w.save, now=NOW, ranges=have_note))
p = w.posts[-1][1]
yes('Main\'s post is titled by its areas and counts each one, pictures left out of the count',
    done == [('main', promoted['tag'], 'post')] and p['title'] == 'Dungeons, launcher and magic'
    and p['description'] == ('7 changes since the last Main update. Open the attached file for all of them.\n\n'
                             '**Dungeons** 4\n**Magic** 1\n**Launcher** 2'))
yes('  and the file has every one of them, under the same headings',
    p['full_notes'] == ('Dungeons, launcher and magic\n7 changes since the last Main update.\n\nDungeons\n'
                        + '\n'.join('- Dungeon change %d.' % n for n in range(4))
                        + '\n\nMagic\n- A magic change.\n\nLauncher\n- Launcher change one.\n- Launcher change two.\n'
                          'Screenshot, The panel: https://thornswood.net/news-panel.png')
    and p['file_name'] == 'main-1.3.171-notes.txt' and [i['alt'] for i in p['images']] == ['The panel'])
yes('what only staff have goes to #staff-news as a post of its own, and nowhere else',
    [c for c, _p in w.posts] == ['dev', 'main'] and w.posts[0][1]['title'] == 'Staff changes now on Main'
    and w.posts[0][1]['description'] == '- Staff can move a chest.' and w.posts[0][1]['footer'] == 'Main Server \u00b7 build 1.3.171'
    and 'chest' not in p['description'] + p['full_notes'])
yes('  the record says which note the post shows', state['said']['main']['build-1.3.171']['source'] == 'main-news-1.3.171'
    and state['said']['main']['build-1.3.171']['notes'] == bot.notes_said(NOTE['name'], NOTE['body']))
state, w = {}, World()
w.down.add('main')
asyncio.run(bot.news_once(state, [promoted], w.send, w.save, now=NOW, ranges=have_note))
w.down.clear()
done = asyncio.run(bot.news_once(w.restart(), [], w.send, w.save, now=NOW, ranges=have_note))
yes('  a restart without the Main receipt sends only the waiting public post',
    done == [('main', promoted['tag'], 'post')] and [c for c, _p in w.posts] == ['dev', 'main']
    and w.restart()['said']['main-staff'][promoted['tag']]['message'] == 501)
few = bot.main_news_parts(promoted, {'body': 'Magic and trade\n### Magic\n- One.\n- Two.\n### Trade\n- Three.'})
yes('a Main update of a few changes says them in the post', 'full_notes' not in few
    and few['description'] == '**Magic**\n- One.\n- Two.\n\n**Trade**\n- Three.')
one = bot.main_news_parts(promoted, {'body': 'Doors open\n### Dungeons\n- Every door.'})
yes('  and one change keeps its headline and needs no heading', one['title'] == 'Doors open' and one['description'] == '- Every door.')
quiet_main = bot.main_news_parts(promoted, {'body': bot.NEWS_QUIET + '\n### Staff only\n- Staff can move a chest.'})
yes('  one that only staff would notice is the quiet post', quiet_main['title'] == bot.NEWS_QUIET and quiet_main['description'] == '')

large = {'previous': 'build-1.3.150', 'kind': 'forward', 'releases': [
    {'tag_name': 'build-1.3.160', 'body': 'Earlier work\n### Dungeons\n' + '\n'.join(
        '- Earlier change %d with a full description.' % n for n in range(150))},
    {'tag_name': 'build-1.3.171', 'body': 'Current work\n### Launcher\n- The latest change.'},
]}

# Dev is held to the same: 263 was refused, so 264's post carries both.
dev_builds = {'previous': 'build-1.3.262', 'kind': 'forward', 'releases': [
    {'tag_name': 'build-1.3.263', 'body': 'Pick a tier at the dungeon door\n### Dungeons\n- Ten dungeons offer it.\n### Dev only\n- The test door shuts.'},
    {'tag_name': 'build-1.3.264', 'body': 'Doors open\n### World\n- Every door.\n### Dungeons\n- ten dungeons offer it.'}]}
JOINED = shutil.which('pwsh') is not None


def joined(history):
    """A range as dev_history gives it, by the real rules where there is a pwsh to ask them."""
    bodies = [r['body'] for r in history['releases']]
    return dict(history, note=bot.join_builds(bodies) if JOINED else
                '\n'.join(['Changes'] + [line for b in bodies for line in b.split('\n')[1:] if line.startswith('- ')]))


def dev_parts(d, history):
    return bot.news_post_parts('dev', dict(d, name='', body=history['note']), None, history['previous'])

newest = doc('dev', 'build-1.3.264', body='Doors open\n- Every door.')
asked_ranges = []


async def dev_range(channel, d):
    asked_ranges.append((channel, d['tag']))
    return joined(dev_builds)


async def dev_about(tag):
    return {'build-1.3.263': {'areas': ['launcher'], 'live': []},
            'build-1.3.264': {'areas': ['game server'], 'live': []}}[tag]


state, w = {}, World()
done = asyncio.run(bot.news_once(state, [newest], w.send, w.save, now=NOW, ranges=missing))
yes('dev waits for its verified builds too',
    not done and not w.posts and w.saves == 1 and not w.restart().get('said', {}).get('dev'))
if JOINED:
    done = asyncio.run(bot.news_once(state, [newest], w.send, w.save, now=NOW, about=dev_about, ranges=dev_range))
    p = w.posts[0][1]
    yes('a dev post covers the build dev refused before it, each change once under its heading, Dev\'s own repairs too',
        asked_ranges == [('dev', 'build-1.3.264')] and p['title'] == 'Dungeons and world'
        and p['description'] == '**Dungeons**\n- Ten dungeons offer it.\n\n**World**\n- Every door.\n\n**Dev only**\n- The test door shuts.')
    yes('  and names what every one of them touched, and since when',
        p['footer'] == 'Dev server \u00b7 game server, launcher \u00b7 build 1.3.264, everything since 1.3.262')
    quiet = joined({'previous': 'build-1.3.262', 'kind': 'forward', 'releases': [
        {'tag_name': 'build-1.3.263', 'body': bot.NEWS_QUIET},
        {'tag_name': 'build-1.3.264', 'body': 'Doors open\n### World\n- Every door.'}]})
    p = dev_parts(newest, quiet)
    yes('a dev build that is the only one with notes keeps its headline as the title',
        p['title'] == 'Doors open' and p['description'] == '- Every door.')
    p = dev_parts(newest, joined({'previous': 'build-1.3.262', 'kind': 'forward', 'releases': [
        {'tag_name': 'build-1.3.263', 'body': bot.NEWS_QUIET}, {'tag_name': 'build-1.3.264', 'body': bot.NEWS_QUIET}]}))
    yes('  and builds that were all quiet are the quiet post', p['title'] == bot.NEWS_QUIET and p['description'] == '')
    p = dev_parts(newest, joined(large))
    yes('a long dev range has its whole notes in a file', 'attached file' in p['description']
        and 'Dungeons\n- Earlier change 0 ' in p['full_notes'] and 'Earlier change 149' in p['full_notes']
        and 'The latest change.' in p['full_notes'] and p['file_name'] == 'dev-1.3.264-notes.txt')
else:
    print('SKIP  no pwsh here to join the builds\' notes with NoteRules.cs')


# ---- what a Release carries, from GitHub (release_about) --------------------
API = bot.GITHUB_API + '/repos/' + bot.KNOWN_REPO
BODY = ('## What changed\n\nWords.\n\n## Release note\n\n<!-- say it -->\n\n'
        'Release note: %s\n%s\n\n## Before you send it\n')
ANSWERS = {
    API + '/releases?per_page=100': [{'tag_name': 'build-1.3.51', 'draft': True},
                                     {'tag_name': 'build-1.3.49', 'draft': False},
                                     {'tag_name': 'build-1.3.48', 'draft': False},
                                     {'tag_name': 'main-build-1.3.20', 'draft': False}],
    API + '/compare/build-1.3.49...build-1.3.50': {'commits': [
        {'commit': {'message': 'Refuse an empty voice address (#5924)\n\nmore'}},
        {'commit': {'message': 'React to the rules for Member (#5934)'}},
        {'commit': {'message': 'Merge branch x'}},
        {'commit': {'message': 'Forge prices (#5940)'}}]},
    API + '/pulls/5924': {'body': BODY % ('none', '')},
    API + '/pulls/5924/files?per_page=100&page=1': [{'filename': 'scripts/deploy/Install-Voice.ps1'},
                                                    {'filename': 'voice/voice-server.js'}],
    API + '/pulls/5934': {'body': BODY % ('React to the rules to get in', '- Reacting gives Member.')},
    API + '/pulls/5934/files?per_page=100&page=1': [{'filename': 'bot/bot_rules_gate.py'},
                                                    {'filename': 'site/data/site/privacy.md'},
                                                    {'filename': 'docs/systems/discord.md'},
                                                    {'filename': 'tests/test-member-role-wording.js'}],
    API + '/pulls/5940': {'body': BODY % ('The forge shows the price', '- Each metal and how much.')},
    API + '/pulls/5940/files?per_page=100&page=1': [{'filename': 'game/gamemode/forge.ts'},
                                                    {'filename': 'launcher/app/News.cs'},
                                                    {'filename': 'bot/content.py'}],
}
asked = []


def fake_get(url):
    asked.append(url)
    return ANSWERS[url]


info = bot.release_about('build-1.3.50', get=fake_get)
yes('release_about reads the merges since the published build before it, not a draft',
    API + '/compare/build-1.3.49...build-1.3.50' in asked)
yes('  the build changes touched the game server, the launcher, voice and Discord',
    info['areas'] == ['game server', 'launcher', 'voice', 'Discord'])
yes('  the change that touched only the bot, the site, docs and tests is a Main Server change, with its note',
    [one[:1] + one[2:] for one in info['live']] == [(5934, ['site', 'Discord'], ['discord', 'site'])]
    and 'Release note: React to the rules' in info['live'][0][1]['body']
    and 'bot/bot_rules_gate.py' in info['live'][0][1]['files'])
if shutil.which('pwsh'):
    notes = bot.pr_release_notes([
        'release note: Lower case counts\n- As the check reads it.',
        '<!-- Release note: hidden -->\n**Release note:** Bold counts',
        'Release note: none',
        'No line here.'])
    yes('the note is PrNote.Read\'s: any case, outside comments, none and no line are nothing (#6004)',
        notes == [('Lower case counts', ['- As the check reads it.']), ('Bold counts', []), None, None])

    # #11069. Build 1.3.331 joined the following line from 1.3.328. Give
    # the real child process a legacy output encoding even on UTF-8 runners.
    # Check both similar strings exactly, plus text Latin-1 cannot represent.
    heading = 'The website\u2019s page titles \U0001f4dc'
    detail = '- Each page\'s title reads "Rules \u00b7 Thornswood", not "Rules \u00c2\u00b7 Thornswood".'
    release = heading + '\n### Website\n' + detail
    change = {'body': 'Release note: ' + heading + '\n' + detail, 'files': ['site/index.html']}
    original_rules = bot._ASK_RULES
    try:
        bot._ASK_RULES = '[Console]::OutputEncoding = [Text.Encoding]::GetEncoding(28591)\n' + original_rules
        yes('Dev keeps the exact text of a non-ASCII release when joining several builds',
            bot.join_builds([release, bot.NEWS_QUIET]) == release)
        yes('the pull request headline and detail survive the same output encoding',
            bot.pr_release_notes([change['body']]) == [(heading, [detail])])
        yes('the daily website post keeps every character', bot.join_day([change], False) == release)
    finally:
        bot._ASK_RULES = original_rules
else:
    print('SKIP  no pwsh here to compile tools/ReleaseNotes/NoteRules.cs with')
yes('  and with no bodies the rules are not asked', bot.pr_release_notes([]) == [])
def _text(path):
    with open(path, encoding='utf-8') as fh:
        return fh.read()


_bot_dir = os.path.join(HERE)
_readers = [f for f in os.listdir(_bot_dir) if f.endswith('.py')
            and re.search(r'Release note:\(', _text(os.path.join(_bot_dir, f)))]
yes('  nothing in bot/ reads the line itself (got %r)' % (_readers,), _readers == [])
_root = os.path.dirname(HERE)
_install = _text(os.path.join(_root, 'scripts', 'deploy', 'Install-Bot.ps1'))
_part = _text(os.path.join(_root, 'scripts', 'release', 'App-Part.ps1'))
yes('  NoteRules.cs goes to the box beside the bot, by Install-Bot.ps1 and in the bot\'s Release part',
    "$send['NoteRules.cs'] = (Join-Path $Repo 'tools\\ReleaseNotes\\NoteRules.cs')" in _install
    and "Add-One 'NoteRules.cs' 'tools/ReleaseNotes/NoteRules.cs'" in _part)
yes('  a tag that is not a build Release is not read', bot.release_about('main-build-1.3.20', get=fake_get) is None)
yes('a Main Server change is only the bot or the site, with docs and tests beside',
    bot.is_main_server_change(['bot/bot.py', 'docs/x.md']) and bot.is_main_server_change(['site/lib/x.js'])
    and not bot.is_main_server_change(['bot/bot.py', 'scripts/x.ps1'])
    and not bot.is_main_server_change(['docs/x.md', 'tests/y.js']) and not bot.is_main_server_change([]))
ms = json.loads(_text(os.path.join(os.path.dirname(HERE), 'scripts', 'release', 'main-server-paths.json')))
yes('  the same paths Collect-ReleaseNotes.ps1 reads',
    sorted(ms['live']) == sorted(p for p, a in bot.AREAS if a in bot.LIVE_AREAS)
    and tuple(ms['neutral']) == bot.NEUTRAL)


def about_of(table):
    async def about(tag):
        return table.get(tag)
    return about


# ---- the day's post of website and Discord changes (#10489) -----------------
# 15 Jan 2027, 1:00 AM in the mountains (NOW), and the evening after it.
yes('Mountain time is what the time zone tables say, summer and winter, to the hour it changes',
    bot.mountain_time(NOW).isoformat() == '2027-01-15T01:00:00' and all(
        bot.mountain_time(t) == datetime.datetime.fromtimestamp(t, zoneinfo.ZoneInfo('America/Denver')).replace(tzinfo=None)
        for t in range(1_798_761_600, 1_798_761_600 + 3 * 366 * 86400, 3600)) if ZONES else True)
EVENING = NOW + 17 * 3600 + 60
yes('the day\'s post goes from 6 PM, once a day', bot.day_due({}, EVENING - 120) is None
    and bot.day_due({}, EVENING) == '2027-01-15' and bot.day_due({'live-day': {'2027-01-15': {}}}, EVENING + 3600) is None
    and bot.day_due({'live-day': {'2027-01-15': {}}}, EVENING + 86400) == '2027-01-16')
MANY = {'areas': ['game server'], 'live': [
    (5934, {'body': BODY % ('React to the rules to get in', '- Reacting gives Member.'), 'files': ['bot/bot_rules_gate.py']},
     ['Discord'], ['discord']),
    (5935, {'body': BODY % ('The map shows every hold', '- Every hold has its name.\n- [Staff only] Staff see who claims it.'), 'files': ['site/public/map.js']},
     ['site'], ['site'])]}
asked_days = []


async def day(changes, staff):
    asked_days.append(staff)
    if JOINED:
        return bot.join_day(changes, staff)
    return 'Staff\n- Staff see who claims it.' if staff else 'Website and discord\n- Reacting gives Member.\n- Every hold has its name.'


def at_evening(state, w, docs, info, now=EVENING):
    return asyncio.run(bot.news_once(state, docs, w.send, w.save, now=now, about=about_of({'build-1.3.50': info}), day=day))


BOTH = [doc('discord', 'build-1.3.50', at=NOW - 30), doc('site', 'build-1.3.50', at=NOW - 20)]
state, w = {}, World()
at_evening(state, w, [doc('dev', 'build-1.3.50', body='Voice\n- A line.', at=NOW - 30)] + BOTH, MANY, now=NOW)
yes('the dev release is posted at once with its areas, and the website and Discord changes wait for the evening',
    [c for c, _p in w.posts] == ['dev'] and 'game server' in w.posts[0][1]['footer'] and asked_days == []
    and 'build-1.3.50' in state['said']['live-wait'])
w.posts.clear()
w.down.add('main')
at_evening(state, w, BOTH, MANY)
yes('a day\'s post that fails is tried again next pass, without telling staff twice',
    [c for c, _p in w.posts] == ['dev'] and 'build-1.3.50' not in state['said'].get('live', {}))
w.down.clear()
done = at_evening(state, w, BOTH, MANY)
yes('in the evening they are one post in #updates, labelled Main Server',
    [c for c, _p in w.posts] == ['dev', 'main'] and done == [('main-server', '#5934', 'post'), ('main-server', '#5935', 'post')]
    and w.posts[1][1]['footer'] == 'Main Server \u00b7 site, Discord' and w.posts[1][1]['color'] == 13214795
    and 'build-1.3.50' in state['said']['live'] and 'build-1.3.50' not in state['said']['live-wait'])
if JOINED:
    yes('  titled by its areas, each change under its heading, and what only staff see only in #staff-news',
        w.posts[1][1]['title'] == 'Website and Discord'
        and w.posts[1][1]['description'] == '**Website**\n- Every hold has its name.\n\n**Discord**\n- Reacting gives Member.'
        and w.posts[0][1]['title'] == 'The map shows every hold' and w.posts[0][1]['description'] == '**Staff only**\n- Staff see who claims it.')
at_evening(state, w, BOTH, MANY, now=EVENING + 600)
yes('  and none of it is said again', len(w.posts) == 2)
LATE = {'areas': [], 'live': [(5936, {'body': BODY % ('A later change', '- Late.'), 'files': ['bot/x.py']}, ['Discord'], ['discord'])]}
late = [doc('discord', 'build-1.3.51', at=EVENING + 60)]
for when in (EVENING + 120, EVENING + 80000, EVENING + 86400):
    asyncio.run(bot.news_once(state, late, w.send, w.save, now=when, about=about_of({'build-1.3.51': LATE}), day=day))
    if when == EVENING + 80000:
        yes('a change that goes live after the day\'s post waits for the next evening', len(w.posts) == 2)
yes('  and is told then', len(w.posts) == 3 and '5936' in state['said']['live-pr'])
asyncio.run(bot.news_once(state, late, w.send, w.save, now=EVENING + 2 * 86400, about=about_of({}), day=day))
yes('a day with none has no post', len(w.posts) == 3)
state, w = {}, World()
at_evening(state, w, [doc('site', 'build-1.3.50', at=EVENING - 20)], {'areas': [], 'live': [(5937, MANY['live'][0][1], ['site', 'Discord'], ['discord', 'site'])]})
yes('a change of the site and the bot is not said while only the site has it', w.posts == [])
state, w = {}, World()
at_evening(state, w, [doc('dev', 'build-1.3.50', at=NOW - 30)], None, now=NOW)
yes('when GitHub cannot say, the dev post goes with no areas and the Main Server changes wait',
    [c for c, _p in w.posts] == ['dev'] and w.posts[0][1]['footer'] == 'Dev server \u00b7 build 1.3.50'
    and 'build-1.3.50' not in state['said'].get('live', {}))
state, w = {}, World()
at_evening(state, w, [doc('dev', 'build-1.3.50', at=NOW - 25 * 3600)], MANY)
yes('a day-old release first seen now posts no Main Server change', not w.posts
    and state['said']['live']['build-1.3.50']['how'] == 'old')

# ---- a post that fails -----------------------------------------------------
state, w = {}, World()
w.down.add('dev')
done = run(state, w, [doc('dev', 'build-7', at=NOW - 30), doc('dev', 'build-8', at=NOW - 20),
                      doc('main', 'build-6', at=NOW - 10)])
yes('a failed post waits with the ones after it, and the other channel goes on',
    done == [('main', 'build-6', 'post')] and 'build-7' not in state['said'].get('dev', {}))
w.down.clear()
done = run(w.restart(), w, [doc('dev', 'build-9', at=NOW - 10)])
yes('after a restart and a replacement they go in order, without repeating Main',
    done == [('dev', 'build-7', 'post'), ('dev', 'build-8', 'post'), ('dev', 'build-9', 'post')]
    and [c for c, _p in w.posts] == ['main', 'dev', 'dev', 'dev'])

# ---- the agent leaves just the latest receipt per environment (#11070) -----
w = World()
earlier = dict(doc('dev', 'build-1.3.331', at=NOW - 120), commit='a' * 40, extra='not for the record')
later = doc('dev', 'build-1.3.334')
for current in (earlier, later, later):
    asyncio.run(bot.news_once(w.restart(), [current, doc('site', 'site-only'), doc('discord', 'bot-only')],
                              w.send, w.save, now=NOW, ranges=missing))
yes('a blocked range keeps both server receipts and a repeated pass writes nothing',
    not w.posts and w.saves == 2 and all(s not in w.saved for s in ('site-only', 'bot-only', 'not for the record')))
retried = []


async def recovered(channel, receipt):
    retried.append((channel, receipt['tag'], receipt['commit'], receipt['deployedUtc']))
    return {'note': None}


done = asyncio.run(bot.news_once(w.restart(), [later], w.send, w.save, now=NOW, ranges=recovered))
yes('the missing range is prepared with its own deployment before the next range, each once',
    retried == [('dev', d['tag'], d['commit'], d['deployedUtc']) for d in (earlier, later)]
    and done == [('dev', d['tag'], 'post') for d in (earlier, later)] and not w.restart().get('pending')
    and not run(w.restart(), w, [earlier, later]) and len(w.posts) == 2)


async def interrupted(_channel, _receipt):
    raise RuntimeError('preparing a range was interrupted')


w = World()
try:
    asyncio.run(bot.news_once({}, [earlier, later], w.send, w.save, now=NOW, ranges=interrupted))
except RuntimeError:
    pass
yes('the entire batch survives a stop while preparing the first release',
    not w.posts and run(w.restart(), w, []) == [('dev', d['tag'], 'post') for d in (earlier, later)])


# The same release can supply a Dev update and a change for the day's
# website and Discord post. Restart after committing the Dev post too.
w = World()
try:
    asyncio.run(bot.news_once({}, [earlier], w.send, w.save, now=NOW, ranges=interrupted))
except RuntimeError:
    pass


def stop_after_dev(state):
    w.save(state)
    if earlier['tag'] in state.get('said', {}).get('dev', {}):
        raise RuntimeError('the Dev post was saved')


lookup = about_of({earlier['tag']: MANY, later['tag']: {'areas': [], 'live': []}})
try:
    asyncio.run(bot.news_once(w.restart(), [later], w.send, stop_after_dev, now=NOW, about=lookup, day=day))
except RuntimeError as ex:
    if str(ex) != 'the Dev post was saved':
        raise
yes('saving the recovered Dev post also keeps its pending website and Discord lookup',
    earlier['tag'] in w.restart()['said'].get('live-wait', {}) and len(w.posts) == 1)
asyncio.run(bot.news_once(w.restart(), [later], w.send, w.save, now=EVENING, about=lookup, day=day))
yes('a recovered Dev post alone never proves an app is live',
    not w.restart()['said'].get('live-pr') and [c for c, _ in w.posts] == ['dev', 'dev'])
apps = [doc(env, later['tag'], at=EVENING - 10) for env in ('site', 'discord')]
for _ in range(2):
    asyncio.run(bot.news_once(w.restart(), apps, w.send, w.save, now=EVENING, about=lookup, day=day))
yes('after both apps deploy, the earlier changes go out once with one staff copy',
    set(w.restart()['said']['live-pr']) == {'5934', '5935'}
    and [c for c, _ in w.posts] == ['dev', 'dev', 'dev', 'main'])


def cannot_save(_state):
    raise OSError('record not writable')


state, w = {'said': {'dev': {earlier['tag']: {'at': NOW, 'how': 'before'}}}}, World()
try:
    asyncio.run(bot.news_once(state, [earlier, later], w.send, cannot_save, now=NOW))
except OSError:
    pass
yes('a failed first save sends nothing and an older record without a revision is still honoured',
    not w.posts and not state.get('pending') and run(state, w, [earlier, later]) == [('dev', later['tag'], 'post')]
    and w.saves == 2 and w.restart()['said']['dev'][earlier['tag']]['how'] == 'before')

w = World()
w.down.add('dev')
run({}, w, [doc('dev', 'expired', at=NOW - 61), doc('dev', 'boundary', at=NOW - 60)])
w.down.clear()
done = run(w.restart(), w, [], now=NOW + bot.NEWS_MAX_AGE - 60)
yes('a restart keeps the age of each original deployment, including the exact day boundary',
    done == [('dev', 'expired', 'old'), ('dev', 'boundary', 'post')] and len(w.posts) == 1)

w = World()
w.down.add('dev')
full = [doc('dev', 'waiting-%d' % i, at=NOW - bot.NEWS_KEEP + i) for i in range(bot.NEWS_KEEP)]
run({}, w, full)
run(w.restart(), w, [doc('dev', 'newer', at=NOW), doc('main', 'unrelated')])
yes('a full queue keeps the oldest failed release and its followers, without blocking Main',
    [d['tag'] for d in w.restart().get('pending', [])] == [d['tag'] for d in full]
    and [c for c, _p in w.posts] == ['main'])

for broken in ({'pending': None}, {'pending': {}}, {'pending': [None]}, {'pending': [doc('site', 'other')]},
               {'pending': [dict(earlier, deployedUtc='bad')]}, {'said': {'main-staff': []}},
               {'said': {'main-staff': {earlier['tag']: {}}}},
               {'said': {'live-wait': {earlier['tag']: {'at': NOW, 'told': None}}}}):
    w = World()
    before = json.dumps(broken)
    try:
        run(broken, w, [later])
    except ValueError:
        pass
    yes('an unreadable news record is never overwritten or used to post',
        not w.posts and not w.saves and json.dumps(broken) == before)

# ---- the record keeps the newest -------------------------------------------
state, w = {'said': {'dev': dict(('old-%d' % i, {'at': i}) for i in range(bot.NEWS_KEEP))}}, World()
run(state, w, [doc('dev', 'build-9')])
yes('the record keeps the newest 200 a channel', len(state['said']['dev']) == bot.NEWS_KEEP
    and 'build-9' in state['said']['dev'] and 'old-0' not in state['said']['dev'])

# ---- started, by id --------------------------------------------------------
src = harness_bot.source()
yes('the loop is started with the others', 'asyncio.create_task(watch_release_news())' in src)
yes('dev news goes to the id in dev-channel.txt',
    bot.DEV_NEWS_ID == int(_text(os.path.join(HERE, 'dev-channel.txt')).strip()))
# #news was named by no file until 9 Nov, so no main release was ever posted.
yes('main news goes to the id in news-channel.txt, which is there',
    bot.MAIN_NEWS_ID != 0 and bot.MAIN_NEWS_ID == int(_text(os.path.join(HERE, 'news-channel.txt')).strip()))
yes('the folder is the one the agent writes', bot.NEWS_DIR == r'C:\Thornswood-Deploys\for-bot'
    or os.environ.get('THORNSWOOD_NEWS_DIR'))

print()
with open(os.path.join(HERE, '..', 'tests', 'fixtures', 'news-picture-cases.json'), encoding='utf-8') as f:
    picture_cases = json.load(f)
for index, case in enumerate(picture_cases):
    yes('screenshot contract case ' + str(index), bot.news_picture(case['line']) == case['image'])
line = picture_cases[0]['line']
parts = bot.news_post_parts('dev', {'tag': 'build-1.3.99', 'body': 'A clearer character panel\n- Keep the text\n- ' + line})
yes('release post extracts the screenshot without losing text', parts['images'] == [picture_cases[0]['image']] and parts['description'] == '- Keep the text')
parts = bot.day_parts('A clearer character panel\n- Keep the text\n- ' + line, ['Discord'], NOW)
yes('live change post also extracts its screenshot', parts['images'] == [picture_cases[0]['image']] and parts['description'] == '- Keep the text')
parts = bot.news_post_parts('dev', {'tag': 'build-1.3.99', 'body': 'A clearer character panel\n' + line})
yes('a bare image line stays literal without becoming a screenshot', parts['images'] == [] and parts['description'].startswith('`!['))
parts = bot.news_post_parts('dev', {'tag': 'build-1.3.99', 'body': 'A clearer character panel\n- ![Panel](https://example.com/news-panel.png)'})
yes('a rejected image cannot become a masked external link', parts['images'] == [] and parts['description'].startswith('`- !['))
class NewsPictureChannel:
    guild = None
    async def send(self, **kwargs):
        self.sent = kwargs
        self.attachment = kwargs['file'].fp.read().decode('utf-8') if kwargs.get('file') else None
        return object()
ch = NewsPictureChannel()
before_channel = bot.client.get_channel
before_picture_ready = bot._news_picture_ready
try:
    bot.client.get_channel = lambda cid: ch
    async def picture_ready(image):
        return True
    bot._news_picture_ready = picture_ready
    pic = {'url': picture_cases[0]['image']['url'], 'alt': '||The panel||'}
    parts = bot.news_post_parts('dev', {'tag': 'build-1.3.99', 'body': 'A clearer character panel\n- Keep the text'})
    parts['images'] = [pic]
    asyncio.run(bot._news_send('dev', parts, set()))
    embed = ch.sent['embeds'][0].to_dict()
    yes('real Discord embed carries the image and a full screenshot link', embed['image']['url'] == pic['url'] and '[Open full screenshot]' in embed['fields'][0]['value'])
    yes('Discord caption is literal rather than a spoiler', embed['fields'][0]['value'].startswith('`||The panel||`'))
    # A post covers every build since the last one, so every note's picture
    # is in it. Until 23 Dec 2026 only the newest build's first one was drawn,
    # and that day a fifth went out as a bare link: Discord takes ten.
    many_shots = [{'url': 'https://thornswood.net/news-shot-%d.webp' % i, 'alt': 'Shot %d' % i} for i in range(11)]
    ten, last = many_shots[:10], many_shots[10]
    # Most as a cloud session's note reaches GitHub, with no "!" (#10144).
    said = ['- %s[%s](%s)' % ('!' if n < 2 else '', i['alt'], i['url']) for n, i in enumerate(many_shots)]
    covered = {'previous': 'build-1.3.262', 'kind': 'forward', 'releases': [
        {'tag_name': 'build-1.3.263', 'body': '\n'.join(['Offices and courts', '- Pages of their own.'] + said[2:])},
        {'tag_name': 'build-1.3.264', 'body': '\n'.join(['Doors open', '- Every door.'] + said[:2] + ['- A second note'] + said[:1])}]}
    # The builds' notes as one, as NoteRules.cs joins them: each line once.
    def over(history):
        lines = list(dict.fromkeys(l for r in history['releases'] for l in r['body'].split('\n')[1:]))
        return bot.news_post_parts('dev', dict(newest, name='', body='\n'.join(['Many changes'] + lines)), None, history['previous'])
    many = over(covered)
    ten = many_shots[2:] + many_shots[:1]
    last = many_shots[1]
    yes('a post over several builds has all their pictures, each once', many['images'] == ten)
    yes('  one past the ten Discord takes is a line with its caption and address',
        many['description'].count('Screenshot, ') == 1 and many['description'].endswith('Screenshot, `Shot 1`: ' + last['url']))
    long_many = over(dict(covered, releases=[
        dict(covered['releases'][0], body=covered['releases'][0]['body'] + '\n' + long), covered['releases'][1]]))
    yes('  and the notes file names every one', all('Screenshot, %s: %s' % (i['alt'], i['url']) in long_many['full_notes'] for i in many_shots)
        and long_many['images'] == ten)
    asyncio.run(bot._news_send('dev', many, set()))
    sent = [e.to_dict() for e in ch.sent['embeds']]
    yes('  each with its caption as its alt text', [e['image']['description'] for e in sent] == [i['alt'] for i in ten])
    blocks = [e['url'] for e in sent]
    yes('Discord gets one embed for each picture, four of an address, so it draws them side by side in blocks of four',
        [e['image']['url'] for e in sent] == [i['url'] for i in ten] and len(sent) == 10
        and [blocks.count(u) for u in dict.fromkeys(blocks)] == [4, 4, 2]
        and not any('title' in e or 'description' in e for e in sent[1:]))
    yes('  and the first says what each one shows', [f['value'].split('\n')[0] for f in sent[0]['fields']] == ['`%s`' % i['alt'] for i in ten])
    widest = [{'url': 'https://thornswood.net/news-' + 'a' * 119 + str(i) + '.webp', 'alt': 'w' * 160} for i in range(10)]
    for count in (4, 10):
        full = dict(many, title='t' * 250, description='d' * bot._news_room(widest[:count]), images=widest[:count])
        yes('  within the 6,000 characters a message holds, at the longest, with %d pictures' % count, sum(len(e) for e in bot._news_embeds(full)) <= 6000)
    wide = ['- [%s](%s)' % (i['alt'], i['url']) for i in widest]
    for body in (['Doors open', '- Every door.'] + wide + ['- ' + 'n' * 100] * 25, ['Doors open', '- Every door.'] + wide):
        for made in (bot.news_post_parts('dev', dict(newest, body='\n'.join(body))),
                     over(dict(covered, releases=[covered['releases'][0], dict(covered['releases'][1], body='\n'.join(body))]))):
            yes('  and so are real notes with ten long captions', sum(len(e) for e in bot._news_embeds(made)) <= 6000 and len(made['images']) == 10)
    ch.sent = None
    async def only_first(image):
        return image == ten[0]
    bot._news_picture_ready = only_first
    yes('  and the post waits until the site serves the last of them', asyncio.run(bot._news_send('dev', many, set())) is None and ch.sent is None)
    async def picture_missing(image):
        return False
    bot._news_picture_ready = picture_missing
    yes('Discord waits rather than posting a missing screenshot', asyncio.run(bot._news_send('dev', parts, set())) is None and ch.sent is None)
    large_parts = bot.main_news_parts(promoted, large['releases'][0])
    asyncio.run(bot._news_send('main', large_parts, set()))
    yes('Discord sends the long notes in the same message as the Main embed',
        ch.attachment == large_parts['full_notes']
        and ch.sent['file'].filename == 'main-1.3.171-notes.txt')
    long_dev = bot.news_post_parts('dev', doc('dev', 'build-1.3.263', body='Pick a tier\n' + long))
    asyncio.run(bot._news_send('dev', long_dev, set()))
    yes('and with the dev embed', ch.attachment == long_dev['full_notes'] and '- line 399 of the notes' in ch.attachment
        and ch.sent['file'].filename == 'dev-1.3.263-notes.txt')
finally:
    bot.client.get_channel = before_channel
    bot._news_picture_ready = before_picture_ready

# Exercise the actual HEAD request and redirect policy on a loopback fixture.
import http.server
import threading

class PictureServer(http.server.BaseHTTPRequestHandler):
    seen = []
    def do_HEAD(self):
        self.seen.append(('HEAD', self.path))
        self.send_response(302 if self.path == '/redirect' else 200)
        if self.path == '/redirect':
            self.send_header('Location', '/picture')
        kinds = {'/coalesced': 'image/png; charset=binary, text/html',
                 '/quoted': 'image/png; name="panel,wide.png"',
                 '/unterminated': 'image/png; name="unterminated'}
        self.send_header('Content-Type', kinds.get(self.path, 'image/png ; charset=binary'))
        if self.path == '/conflict':
            self.send_header('Content-Type', 'text/html')
        self.end_headers()
    def do_GET(self):
        self.seen.append(('GET', self.path))
        self.send_response(200)
        self.end_headers()
    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), PictureServer)
worker = threading.Thread(target=server.serve_forever, daemon=True)
worker.start()
try:
    url = 'http://127.0.0.1:%d' % server.server_port
    yes('HEAD accepts valid media-type whitespace', asyncio.run(bot._news_picture_ready({'url': url + '/picture'})))
    refused = not asyncio.run(bot._news_picture_ready({'url': url + '/redirect'}))
    yes('HEAD refuses redirects without following or changing method', refused and PictureServer.seen == [('HEAD', '/picture'), ('HEAD', '/redirect')])
    yes('HEAD refuses conflicting media-type headers', not asyncio.run(bot._news_picture_ready({'url': url + '/conflict'})))
    yes('HEAD refuses coalesced media-type headers', not asyncio.run(bot._news_picture_ready({'url': url + '/coalesced'})))
    yes('HEAD accepts a comma inside a quoted MIME parameter', asyncio.run(bot._news_picture_ready({'url': url + '/quoted'})))
    yes('HEAD refuses an unterminated quoted MIME parameter', not asyncio.run(bot._news_picture_ready({'url': url + '/unterminated'})))
finally:
    server.shutdown()
    server.server_close()
    worker.join()

before_channel = bot.client.get_channel
before_picture_ready = bot._news_picture_ready
before_wait_for = bot.asyncio.wait_for
try:
    bot.client.get_channel = lambda cid: ch
    ch.sent = None
    deadlines = []
    cancellations = []
    async def short_deadline(awaitable, timeout):
        deadlines.append(timeout)
        return await before_wait_for(awaitable, timeout=0.02)
    bot.asyncio.wait_for = short_deadline
    async def slow_request():
        release = asyncio.Event()
        async def blocked_picture(image):
            try:
                await release.wait()
            except asyncio.CancelledError:
                cancellations.append(True)
                raise
            return True
        bot._news_picture_ready = blocked_picture
        result = await before_wait_for(bot._news_send('dev', parts, set()), timeout=2)
        before_release = ch.sent is None
        release.set()
        # Keep the loop alive after the late result could arrive. A detached
        # send must not disappear under asyncio.run's shutdown cancellation.
        await asyncio.sleep(0.05)
        return result, before_release
    result, before_release = asyncio.run(slow_request())
    yes('publisher cancels at its total deadline and never posts a late image', deadlines == [8] and cancellations == [True] and result is None and before_release and ch.sent is None)
finally:
    bot.client.get_channel = before_channel
    bot._news_picture_ready = before_picture_ready
    bot.asyncio.wait_for = before_wait_for

# A result and its timeout can become ready in the same event-loop turn.
# Return success during cancellation, with the monotonic deadline already
# elapsed, without sleeping through the production eight-second budget.
import types
news_module = sys.modules['bot_news']
before_clock = news_module.time
try:
    clock = [100.0]
    news_module.time = types.SimpleNamespace(monotonic=lambda: clock[0])
    bot.client.get_channel = lambda cid: ch
    bot.asyncio.wait_for = short_deadline
    ch.sent = None
    async def late_picture(image):
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            clock[0] = 109.0
            return True
    bot._news_picture_ready = late_picture
    async def late_result():
        result = await bot._news_send('dev', parts, set())
        await asyncio.sleep(0.05)
        return result
    yes('publisher refuses a successful result delivered after its absolute deadline', asyncio.run(late_result()) is None and ch.sent is None)
finally:
    news_module.time = before_clock
    bot.client.get_channel = before_channel
    bot._news_picture_ready = before_picture_ready
    bot.asyncio.wait_for = before_wait_for

# ---- a Release's notes edited after its news went out (#7040) -------------
state, w = {}, World()
run(state, w, [doc('dev', 'build-1.3.132', body='The character screen responds sooner\n- Two seconds sooner.', at=NOW - 60)])
rec = state['said']['dev']['build-1.3.132']
yes('a post records the hash of the notes it shows',
    rec.get('notes') == bot.notes_said('build-1.3.132', 'The character screen responds sooner\n- Two seconds sooner.'))
state['said']['dev']['build-1.3.100'] = {'at': NOW - 8 * 86400, 'how': 'post', 'message': 9}
state['said']['dev']['build-1.3.101'] = {'at': NOW - 3600, 'how': 'old'}
state['said'].setdefault('main', {})['build-1.3.130'] = {'at': NOW - 2 * 86400, 'how': 'post', 'message': 7, 'source': 'main-news-1.3.130'}
state['said']['main']['build-1.3.129'] = {'at': NOW - 3600, 'how': 'post', 'message': 8, 'commit': '0' * 40}
yes('the posts checked are those with a message from the last seven days, newest first, and no Main post from before its note',
    [(c, t) for c, t, _r in bot.news_to_check(state, NOW)] == [('dev', 'build-1.3.132'), ('main', 'build-1.3.130')])

asked = []
def releases(url):
    asked.append(url)
    page = int(re.search(r'[?&]page=(\d+)', url).group(1))
    if page == 1:
        return [{'tag_name': 'build-2.%d' % (200 - i), 'name': 'n', 'body': 'b%d' % i,
                 'published_at': stamp(NOW - i * 600)} for i in range(99)] + [
                {'tag_name': 'build-1.3.132', 'name': 'Release build-1.3.132', 'body': 'Fixed notes',
                 'published_at': stamp(NOW - 86400)}]
    if page == 2:
        return [{'tag_name': 'old-%d' % i, 'name': '', 'body': '', 'published_at': stamp(NOW - 30 * 86400)} for i in range(100)]
    return [{'tag_name': 'build-1.3.130', 'name': '', 'body': '', 'published_at': stamp(NOW - 40 * 86400)}]
got = bot.release_notes(['build-1.3.132', 'build-1.3.130'], NOW, get=releases)
yes('the notes are read from the Releases list, page by page',
    got == {'build-1.3.132': {'name': 'Release build-1.3.132', 'body': 'Fixed notes'}} and
    all('/releases?per_page=100&page=' in u for u in asked))
yes('  and it stops at a page of Releases all older than the window', len(asked) == 2)
asked.clear()
bot.release_notes(['build-2.199'], NOW, get=releases)
yes('  and as soon as every tag asked for is found', len(asked) == 1)

class Bring:
    def __init__(self, answer):
        self.answer, self.seen = answer, []
    async def __call__(self, channel, message, parts):
        self.seen.append((channel, message, parts))
        return self.answer

def edits(state, notes, bring):
    saves = []
    done = asyncio.run(bot.news_edits(state, notes, bring, lambda s: saves.append(1), now=NOW))
    return done, saves

same = {'build-1.3.132': {'name': 'build-1.3.132', 'body': 'The character screen responds sooner\n- Two seconds sooner.'}}
b = Bring('edited')
done, saves = edits(state, same, b)
yes('notes that are what the post shows ask nothing of Discord', done == [] and b.seen == [] and saves == [])

fixed = {'build-1.3.132': {'name': 'build-1.3.132', 'body': 'Various bug fixes and improvements'}}
b = Bring(None)
done, saves = edits(state, fixed, b)
yes('edited notes are brought to the post, built the way a post is built',
    len(b.seen) == 1 and b.seen[0][0] == 'dev' and b.seen[0][1] == 501 and
    b.seen[0][2]['title'] == 'Various bug fixes and improvements' and b.seen[0][2]['description'] == '')
yes('  one that could not be brought is left for the next check', done == [] and saves == [] and
    state['said']['dev']['build-1.3.132']['notes'] != bot.notes_said('build-1.3.132', 'Various bug fixes and improvements'))
b = Bring('edited')
done, saves = edits(state, fixed, b)
yes('  one that was is written down with the notes it shows now, and saved',
    done == [('dev', 'build-1.3.132', 'edited')] and saves == [1] and
    state['said']['dev']['build-1.3.132']['notes'] == bot.notes_said('build-1.3.132', 'Various bug fixes and improvements'))
b = Bring('edited')
yes('  and not asked again', edits(state, fixed, b) == ([], []) and b.seen == [])
b = Bring('shown')
done, _ = edits(state, {'main-news-1.3.130': {'name': '', 'body': 'x'}}, b)
yes('a post with no record of its notes is compared once, and written down',
    len(b.seen) == 1 and done == [('main', 'build-1.3.130', 'shown')] and state['said']['main']['build-1.3.130']['notes'])
# The post of 23 December 2026 was made while its picture lines were read as links.
import hashlib
LINKED = 'See the new menus\r\n- Four pages.\r\n- [The notice board](https://thornswood.net/news-board.webp)\r\n'
raw = hashlib.sha256(('build-1.3.130\u0000' + LINKED).encode('utf-8')).hexdigest()[:32]
state['said']['main']['build-1.3.130']['notes'] = raw
b = Bring('edited')
done, _ = edits(state, {'main-news-1.3.130': {'name': 'build-1.3.130', 'body': LINKED}}, b)
yes('a post made while a picture was read as a link is brought to show it, once',
    done == [('main', 'build-1.3.130', 'edited')] and [i['url'] for i in b.seen[0][2]['images']] == ['https://thornswood.net/news-board.webp']
    and 'news-board' not in b.seen[0][2]['description'] and edits(state, {'main-news-1.3.130': {'name': 'build-1.3.130', 'body': LINKED}}, b)[0] == [])
# build-1.3.284's post, of the same day, drew four of its five pictures.
FIVE = 'See the new menus\n- Five pages.\n' + '\n'.join('- [Page %d](https://thornswood.net/news-page-%d.webp)' % (n, n) for n in range(5))
full = FIVE.replace('- [Page', '- ![Page')
state['said']['main']['build-1.3.130']['notes'] = hashlib.sha256(('build-1.3.130\u0000' + full).encode('utf-8')).hexdigest()[:32]
b = Bring('edited')
five_now = {'main-news-1.3.130': {'name': 'build-1.3.130', 'body': FIVE}}
done, _ = edits(state, five_now, b)
yes('a post made while only four pictures were drawn is brought to show its fifth, once',
    done == [('main', 'build-1.3.130', 'edited')] and len(b.seen[0][2]['images']) == 5 and edits(state, five_now, b)[0] == [])
four = '\n'.join(full.split('\n')[:6])
yes('  and the record of one with four stays as it was, so its post is left alone',
    bot.notes_said('x', four) == hashlib.sha256(('x\u0000' + four).encode('utf-8')).hexdigest()[:32])
b = Bring('edited')
yes('a Release GitHub did not list is left alone', edits(state, {}, b) == ([], []) and b.seen == [])

# A post made over several builds is made over them again.
state, w = {}, World()
asyncio.run(bot.news_once(state, [newest], w.send, w.save, now=NOW, ranges=dev_range))
corrected = {'build-1.3.264': {'name': 'build-1.3.264', 'body': 'Doors open again\n- Every door, and the gates.'}}
b = Bring('edited')
done = asyncio.run(bot.news_edits(state, corrected, b, lambda s: None, now=NOW, ranges=missing))
yes('an edit waits for its builds as the post did', done == [] and b.seen == [])
seen_docs = []


async def corrected_range(channel, d):
    seen_docs.append((channel, d['environment'], d['commit'], d['deployedUtc']))
    return joined(dict(dev_builds, releases=[dev_builds['releases'][0], {'tag_name': 'build-1.3.264', 'body': d['body']}]))


done = asyncio.run(bot.news_edits(state, corrected, b, lambda s: None, now=NOW, ranges=corrected_range))
yes('an edited post still covers every build it was made over', done == [('dev', 'build-1.3.264', 'edited')]
    and seen_docs == [('dev', 'dev', newest['commit'], newest['deployedUtc'])]
    and 'Ten dungeons offer it.' in b.seen[0][2]['description'] and 'and the gates' in b.seen[0][2]['description'])

# The Discord side: compare, then edit in place, footer and time kept.
class Found:
    def __init__(self, *embeds, attachments=()):
        self.embeds, self.edited, self.attachments = list(embeds), None, list(attachments)
    async def edit(self, **kw):
        self.edited = kw

class Shelf:
    def __init__(self, msg):
        self.msg = msg
    async def fetch_message(self, i):
        if self.msg is None:
            class R:
                status, reason = 404, 'Not Found'
            raise bot.discord.NotFound(R(), 'Unknown Message')
        return self.msg

was = bot.news_post_parts('dev', doc('dev', 'build-1.3.132', body='The character screen responds sooner\n- Two seconds sooner.'),
                          ['game'])
now_parts = bot.news_post_parts('dev', {'tag': 'build-1.3.132', 'name': '', 'body': 'Various bug fixes and improvements'})
before_channel = bot.client.get_channel
try:
    m = Found(*bot._news_embeds(was))
    bot.client.get_channel = lambda cid: Shelf(m)
    how = asyncio.run(bot._news_bring('dev', 501, now_parts, set()))
    e = m.edited['embeds'][0] if m.edited else None
    yes('a post that shows other notes is edited to the new title and text',
        how == 'edited' and e is not None and e.title == 'Various bug fixes and improvements' and (e.description or '') == '')
    yes('  keeping the footer it went out with (where, what, which build) and its time',
        e is not None and e.footer.text == was['footer'] and e.timestamp is not None and
        int(e.timestamp.timestamp()) == int(was['at']))
    yes('  and with no ping: an edit sends no content', m.edited is not None and set(m.edited) == {'embeds'})
    m = Found(*bot._news_embeds(dict(now_parts, footer=was['footer'])))
    bot.client.get_channel = lambda cid: Shelf(m)
    yes('a post that already shows them is not edited',
        asyncio.run(bot._news_bring('dev', 501, now_parts, set())) == 'shown' and m.edited is None)
    async def ready(image):
        return True
    bot._news_picture_ready = ready
    m = Found(*bot._news_embeds(many))
    bot.client.get_channel = lambda cid: Shelf(m)
    yes('nor one whose pictures are all there', asyncio.run(bot._news_bring('dev', 501, many, set())) == 'shown' and m.edited is None)
    m = Found(*bot._news_embeds(dict(many, images=many['images'][:1])))
    bot.client.get_channel = lambda cid: Shelf(m)
    yes('  and one that lacks a picture of its notes gets it', asyncio.run(bot._news_bring('dev', 501, many, set())) == 'edited'
        and len(m.edited['embeds']) == 10)
    m = Found(*bot._news_embeds(dict(now_parts, footer=was['footer'])), attachments=['old notes'])
    bot.client.get_channel = lambda cid: Shelf(m)
    yes('a file whose notes now fit comes off the post',
        asyncio.run(bot._news_bring('dev', 501, now_parts, set())) == 'edited' and m.edited['attachments'] == [])
    m = Found(*bot._news_embeds(dict(long_dev, footer=was['footer'])), attachments=['old notes'])
    bot.client.get_channel = lambda cid: Shelf(m)
    yes('a long post gets the file its notes make now', asyncio.run(bot._news_bring('dev', 501, long_dev, set())) == 'edited'
        and [f.filename for f in m.edited['attachments']] == ['dev-1.3.263-notes.txt'])
    bot.client.get_channel = lambda cid: Shelf(None)
    yes('a deleted post is gone, not tried again',
        asyncio.run(bot._news_bring('dev', 501, now_parts, set())) == 'gone')
    bot.client.get_channel = lambda cid: None
    yes('a channel the bot cannot see is tried again next check',
        asyncio.run(bot._news_bring('dev', 501, now_parts, set())) is None)
finally:
    bot.client.get_channel = before_channel
    bot._news_picture_ready = before_picture_ready

with open(os.path.join(HERE, 'bot_news.py'), encoding='utf-8') as f:
    src = f.read()
loop = src[src.index('async def watch_release_news'):]
yes('the news loop checks the notes every NEWS_EDIT_EVERY seconds, through release_notes and news_edits',
    'time.time() - edits_at >= NEWS_EDIT_EVERY' in loop and 'release_notes' in loop and 'news_edits(' in loop
    and bot.NEWS_EDIT_EVERY == 600 and bot.NEWS_EDIT_DAYS == 7)

print('%d failed' % len(FAIL) if FAIL else 'all passed')
sys.exit(1 if FAIL else 0)
