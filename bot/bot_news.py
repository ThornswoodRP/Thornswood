"""
Release news in the updates channels.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import io
import json
import base64
import hashlib
import os
import re
import shutil
import subprocess
import time
from email.policy import HTTP as HEADER_POLICY

import aiohttp
import discord

from bot_base import CONTEXT, DATA_DIR, HERE
from bot_core import SITE, _int_env, _state_read, _state_write, client, log
from bot_task_text import strip_footer
from bot_notices import _github_time
from bot_pings import UPDATES_PING_ROLE, ping_role
from bot_github import GITHUB_API, KNOWN_REPO, _github_get, pass_failure
from bot_main_news import main_release_range


# A release's news is posted when it is deployed, not when somebody remembers
# to run a step after a Ship. The box's deploy agent, once it has set a
# Deployment to success, leaves that Release's tag, name and notes in
# NEWS_DIR as news-<environment>.json (tools\DeployAgent\News.cs), a folder
# only SYSTEM, Administrators and this bot's account read. Each pass reads
# them and posts each tag not said yet: a dev release (every merge, to Dev,
# Site or Discord bot) in #staff-news, by the id in
# dev-channel.txt, and a main release in #updates, by the id in
# news-channel.txt (by id and never by name). #updates was #news until
# Patrick renamed it on 28 Nov 2026; the id, and the file, stayed. One post a
# tag, however many environments it reached, written down in news-said.json.
# Every release is posted (Patrick, 9 Nov: "still make an announcement"), so
# the numbers in the channel never jump. One whose notes are empty, or the line
# Releases before 9 Nov carried when every change said none, is posted as
# merge-release.yml's QUIET_NOTE. One deployed over a day ago is written down
# without a post. With no news-said.json yet, what is there already is
# written down unposted: a first start must not announce old releases again.
NEWS_DIR = os.environ.get('THORNSWOOD_NEWS_DIR', r'C:\Thornswood-Deploys\for-bot')
NEWS_SAID = os.path.join(DATA_DIR, 'news-said.json')
NEWS_EVERY = max(30, _int_env('NEWS_EVERY', 60))
NEWS_MAX_AGE = 24 * 3600
NEWS_QUIET = 'Various bug fixes and improvements'
NEWS_WAS_NOTHING = re.compile(r'^\s*nothing people would notice\b', re.I)
NEWS_KEEP = 200
# A Release's notes can be edited after its news went out (#7040: the notes
# of build-1.3.132 were corrected on 26 Nov, after its post said something
# false). Every NEWS_EDIT_EVERY seconds the bot reads the notes of the
# Releases it posted in the last NEWS_EDIT_DAYS days and brings each post to
# them. A record's 'notes' is the hash of the notes its message is known to
# show; a record without one is compared with the message once.
NEWS_EDIT_EVERY = max(60, _int_env('NEWS_EDIT_EVERY', 600))
NEWS_EDIT_DAYS = 7
NEWS_EDIT_PAGES = 10


def _channel_file_id(name):
    """The channel id in name beside this file. 0 without."""
    try:
        with open(os.path.join(HERE, name)) as f:
            return int(f.read().strip())
    except Exception:
        return 0


DEV_NEWS_ID = _int_env('DEV_NEWS_CHANNEL_ID', _channel_file_id('dev-channel.txt'))
MAIN_NEWS_ID = _int_env('NEWS_CHANNEL_ID', _channel_file_id('news-channel.txt'))


def news_channel_of(env):
    """Which news a deployed environment's release is: main for main, dev
       for everything a merge deploys."""
    return 'main' if str(env or '').lower() == 'main' else 'dev'


def news_docs(folder=None):
    """Every news-*.json in the folder as a dict, [] when there is no
       folder, and None when it is there and cannot be read, so an unreadable
       folder is never taken for no news. A file that does not read as news
       is left out."""
    folder = NEWS_DIR if folder is None else folder
    try:
        names = sorted(n for n in os.listdir(folder)
                       if n.startswith('news-') and n.endswith('.json'))
    except FileNotFoundError:
        return []
    except OSError:
        return None
    out = []
    for n in names:
        try:
            with open(os.path.join(folder, n), encoding='utf-8-sig') as f:
                doc = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(doc, dict) and str(doc.get('tag') or '').strip():
            out.append(doc)
    return out


def news_plan(docs, state, now):
    """(channel, doc, how) for each release not written down yet, oldest
       deployment first, each tag once. how is 'post' or 'old' (deployed
       over a day ago)."""
    said = state.get('said') or {}
    out, seen = [], set()
    for doc in sorted(docs, key=lambda d: str(d.get('deployedUtc') or '')):
        channel = news_channel_of(doc.get('environment'))
        tag = str(doc.get('tag')).strip()
        if tag in (said.get(channel) or {}) or (channel, tag) in seen:
            continue
        seen.add((channel, tag))
        at = _github_time(doc.get('deployedUtc'))
        if at is not None and now - at > NEWS_MAX_AGE:
            how = 'old'
        else:
            how = 'post'
        out.append((channel, doc, how))
    return out


# WHAT A POST SAYS (Patrick, 12 Nov 2026). The title is the change itself,
# the note's headline, as the posts of October were, and the footer says
# where it went, what it changed and the build, "build" once: "Dev server ·
# game server, launcher · build 1.3.51". Until then the title was the
# Release's name, "Dev build: Release build-1.3.50", and the footer "dev
# build build-1.3.50". What a change touched is read from the files of the
# pull requests the Release carries (release_about), by AREAS.
#
# MAIN SERVER CHANGES. A pull request that changed only the Discord bot or
# the site (and docs or tests) goes live on its merge, not to dev: its note
# is kept out of the build Release's notes (scripts/release/
# Collect-ReleaseNotes.ps1, by scripts/release/main-server-paths.json) and
# posted here in #updates, where main updates go, labelled Main Server (Patrick,
# 12 Nov: "Those are live and not dev and should be put where main updates
# go", "It should be labeled Main Server").
AREAS = (
    ('launcher/', 'launcher'),
    ('game/plugins/', 'game'),
    ('records/client-build.json', 'game'),
    ('game/', 'game server'),
    ('engine/', 'game server'),
    ('records/server-build.json', 'game server'),
    ('voice/', 'voice'),
    ('site/', 'site'),
    ('bot/', 'Discord'),
)
LIVE_AREAS = ('site', 'Discord')
# Files that change no part: they neither make a change a build change nor
# say where it went.
NEUTRAL = ('docs/', 'tests/')
AREA_ORDER = ('game server', 'game', 'launcher', 'voice', 'site', 'Discord')
TAG_NUMBER = re.compile(r'^build-1\.3\.(\d{1,9})$')
MAIN_COLOUR = 13214795
DEV_COLOUR = 5477574


def area_of(path):
    path = str(path or '').replace('\\', '/')
    for prefix, label in AREAS:
        if path.startswith(prefix):
            return label
    return None


def areas_of(files):
    """The areas a list of changed files touched, in AREA_ORDER."""
    got = set(a for a in (area_of(f) for f in files) if a)
    return [a for a in AREA_ORDER if a in got]


def is_main_server_change(files):
    """Every file under the bot, the site or NEUTRAL, one at least under the
       bot or the site: Collect-ReleaseNotes.ps1's Test-MainServerChange."""
    files = [str(f).replace('\\', '/') for f in files or () if f]
    live = False
    for f in files:
        if area_of(f) in LIVE_AREAS:
            live = True
        elif not f.startswith(NEUTRAL):
            return False
    return live


# WHICH DEPLOYMENT CARRIES A MAIN SERVER CHANGE (#9785). The site and the bot
# are each their own Deployment ("Site", "Discord bot"), and each succeeds or
# fails on its own: the deploy agent leaves news-site.json and
# news-discord.json only once that Deployment's success is on GitHub. So a
# Main Server change is live once every Deployment its files ride has gone in
# at its build or a later one, read from those files, and not on whichever of
# the build's Deployments the bot happened to read first. What each part
# carries is scripts/release/App-Part.ps1's list. A file under the bot or the
# site that rides no part (the Discord plan, content.py and the images
# Apply-Discord.ps1 sets, the site's documents Deploy-Docs.ps1 sends) goes
# live by a box run that leaves the bot nothing to read, so a change with one
# waits rather than be said live before it is. Tests and READMEs beside them
# change nothing anybody sees.
SITE_PART = ('site/server.js', 'site/lib/', 'site/public/', 'site/data/site/')
BOT_PART = ('bot/bot.py', 'bot/_pyguard.py', 'bot/trust.py', 'bot/card.py',
            'bot/staff-channel.txt', 'bot/dev-channel.txt', 'bot/news-channel.txt',
            'bot/requirements.txt', 'bot/factions.json', 'bot/assets/join-card.png')
UNSEEN = ('bot/tests/', 'site/tests/', 'bot/README.md', 'site/README.md',
          'bot/harness_bot.py', 'bot/requirements.in', 'site/config.example.json')
BOT_MODULE = re.compile(r'^import (bot_[a-z0-9_]+)\s*(#.*)?$')
NO_DEPLOYMENT = 'no Deployment'


def bot_modules(folder=None):
    """The bot_*.py files bot.py imports, as Bot-Code.ps1 reads them: the
       modules that ride the Discord bot part."""
    try:
        with open(os.path.join(folder or HERE, 'bot.py'), encoding='utf-8') as f:
            return set(m.group(1) + '.py' for m in map(BOT_MODULE.match, f.read().splitlines()) if m)
    except OSError:
        return set()


def deployment_of(path, modules=None):
    """'site' or 'discord' for a file that rides that Deployment, None for one
       nobody sees, NO_DEPLOYMENT for a file under the bot or the site that
       rides none."""
    path = str(path or '').replace('\\', '/')
    if area_of(path) not in LIVE_AREAS or path.startswith(UNSEEN):
        return None
    if path == SITE_PART[0] or path.startswith(SITE_PART[1:]):
        return 'site'
    if path in BOT_PART:
        return 'discord'
    if re.fullmatch(r'bot/bot_[a-z0-9_]+\.py', path):
        mods = bot_modules() if modules is None else modules
        if path[len('bot/'):] in mods:
            return 'discord'
    return NO_DEPLOYMENT


def deployments_of(files, modules=None):
    """The Deployments a change's files ride, sorted, NO_DEPLOYMENT among
       them when one rides none."""
    mods = bot_modules() if modules is None else modules
    return sorted(set(d for d in (deployment_of(f, mods) for f in files or ()) if d))


def deployed_builds(docs):
    """{environment: (build number, deployedUtc)} of the newest build each
       app's Deployment put in, from the news files the deploy agent leaves."""
    out = {}
    for doc in docs or ():
        env = str(doc.get('environment') or '').lower()
        m = TAG_NUMBER.match(str(doc.get('tag') or '').strip())
        if env in ('site', 'discord') and m and int(m.group(1)) > out.get(env, (-1, None))[0]:
            out[env] = (int(m.group(1)), doc.get('deployedUtc'))
    return out


def live_since(tag, rides, built):
    """When a change of tag that rides those Deployments went live: the
       latest of their news, once each has put in this build or a later one.
       None while one has not, or the change rides none."""
    m = TAG_NUMBER.match(str(tag or '').strip())
    if not m or NO_DEPLOYMENT in rides:
        return None
    at = None
    for env in rides:
        n, when = built.get(env, (-1, None))
        if n < int(m.group(1)):
            return None
        t = _github_time(when)
        at = t if at is None or (t is not None and t > at) else at
    return at


# How a pull request's "Release note:" line is read is tools/ReleaseNotes/
# NoteRules.cs, the one copy (#5354): PrNote.Read, which the "Release note"
# check and Collect-ReleaseNotes.ps1 use. The bot has no reader of its own
# (#6004). It asks that file, compiled by pwsh's Add-Type the way the
# release scripts compile it, with every body on standard input as JSON, and
# reads back one answer each. On the box the file is beside the bot
# (Install-Bot.ps1 and App-Part.ps1 send it); in a checkout it is in tools.
_READ_NOTES = r"""
$ErrorActionPreference = 'Stop'
Add-Type -LiteralPath $env:THORNSWOOD_NOTE_RULES
$bodies = @([Console]::In.ReadToEnd() | ConvertFrom-Json)
$answers = @(foreach ($b in $bodies) {
    $n = [Thornswood.ReleaseNotes.PrNote]::Read([string]$b)
    [ordered]@{ found = $n.Found; none = $n.None; headline = $n.Headline; details = @($n.Details) }
})
ConvertTo-Json -InputObject $answers -Depth 4 -Compress
"""


def note_rules_file():
    """NoteRules.cs beside the bot, or in the checkout's tools; None without."""
    for path in (os.path.join(HERE, 'NoteRules.cs'),
                 os.path.join(os.path.dirname(HERE), 'tools', 'ReleaseNotes', 'NoteRules.cs')):
        if os.path.isfile(path):
            return path
    return None


def _pwsh():
    return shutil.which('pwsh') or r'C:\Program Files\PowerShell\7\pwsh.exe'


def pr_release_notes(bodies):
    """For each pull request body, (headline, [details]) of its Release note
       line as PrNote.Read in tools/ReleaseNotes/NoteRules.cs reads it, or
       None for none or no line. Raises when the rules cannot be asked, so
       the release is tried again next pass."""
    bodies = [str(b or '') for b in bodies]
    if not bodies:
        return []
    rules = note_rules_file()
    if not rules:
        raise RuntimeError('NoteRules.cs is not beside the bot, so no release note can be read')
    script = base64.b64encode(_READ_NOTES.encode('utf-16-le')).decode('ascii')
    env = dict(os.environ, THORNSWOOD_NOTE_RULES=rules)
    done = subprocess.run([_pwsh(), '-NoProfile', '-NonInteractive', '-EncodedCommand', script],
                          input=json.dumps(bodies).encode('utf-8'), capture_output=True,
                          env=env, timeout=120)
    if done.returncode != 0:
        raise RuntimeError('the release note rules did not answer: '
                           + done.stderr.decode('utf-8', 'replace').strip()[-400:])
    answers = json.loads(done.stdout.decode('utf-8'))
    if not isinstance(answers, list) or len(answers) != len(bodies):
        raise RuntimeError('the release note rules gave %r answers for %d bodies'
                           % (len(answers) if isinstance(answers, list) else answers, len(bodies)))
    return [(a['headline'], list(a.get('details') or []))
            if a.get('found') and not a.get('none') else None for a in answers]


def _version(tag):
    return re.sub(r'^(main-)?build-', '', str(tag or '').strip())


def _cut(body):
    if len(body) > 4000:
        cut = body[:4000].rsplit('\n', 1)[0]
        body = (cut if cut else body[:4000]).rstrip() + '\n...'
    return body


def news_picture(line):
    """One captioned first-party screenshot, matching the site and launcher."""
    m = re.fullmatch(r'!\[([^\]\r\n]{1,160})\]\((https://thornswood\.net/news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp))\)', line)
    if not m:
        return None
    # ECMAScript's trim set, shared with the native and browser parsers.
    alt = m[1].strip('\u0009\u000a\u000b\u000c\u000d \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff')
    if not alt or len(m[1].encode('utf-16-le', errors='surrogatepass')) > 320 or re.search(r'[\x00-\x1f\x7f]', alt):
        return None
    return {'url': m[2], 'alt': alt}


def _news_literal(text):
    # Keep backticks themselves outside the code spans rather than replacing
    # them. Everything else, including links and Discord tags, stays literal.
    return '\\`'.join('`' + part + '`' if part else '' for part in text.split('`'))


def _news_picture_lines(lines):
    image, rest = None, []
    for line in lines:
        said = line.strip()
        bullet = said.startswith('- ')
        if bullet:
            said = said[2:].strip()
        picture = news_picture(said) if bullet and image is None else None
        if picture:
            image = picture
        else:
            # Invalid image notation is literal, never a masked external
            # link or a spoiler. A code span also stops URL auto-linking.
            rest.append(_news_literal(line) if '![' in said else line)
    return image, rest


def news_post_parts(channel, doc, areas=None):
    """The embed's title, description, footer, colour and time: the note's
       headline as the title, the rest under it, blue for dev and gold for
       main, and the footer saying where, what and which build."""
    dev = channel == 'dev'
    tag = str(doc.get('tag')).strip()
    body = strip_footer(str(doc.get('body') or '')).strip()
    if not body or NEWS_WAS_NOTHING.match(body):
        body = NEWS_QUIET
    lines = body.split('\n')
    name = str(doc.get('name') or '').strip()
    if lines[0].lstrip().startswith('- '):
        # Notes with no headline line: the Release's own name, when it is
        # more than "Release <tag>", or the quiet line.
        plain = name and name not in (tag, 'Release ' + tag)
        title, rest = (name if plain else NEWS_QUIET), lines
    else:
        title, rest = lines[0].strip(), lines[1:]
    if len(title) > 250:
        title = title[:247] + '...'
    footer = ['Dev server' if dev else 'Main Server']
    if areas:
        footer.append(', '.join(areas))
    footer.append('build ' + _version(tag))
    image, rest = _news_picture_lines(rest)
    return {'title': title, 'description': _cut('\n'.join(rest).strip()),
            'image': image,
            'footer': ' \u00b7 '.join(footer),
            'color': DEV_COLOUR if dev else MAIN_COLOUR,
            'author': 'Thornswood dev' if dev else 'Thornswood',
            'at': _github_time(doc.get('deployedUtc'))}


def main_news_parts(doc, history):
    """Use the entire promotion range. Large updates get a single text attachment."""
    parts = news_post_parts('main', doc)
    previous = history['previous']
    if history['kind'] != 'forward' or not previous:
        return parts

    sections = []
    for release in reversed(history['releases']):
        body = strip_footer(str(release.get('body') or '')).strip()
        if body and body != NEWS_QUIET and not NEWS_WAS_NOTHING.match(body):
            image, lines = _news_picture_lines(body.splitlines())
            if image:
                lines.append('Screenshot: ' + image['url'])
            sections.append((_version(release['tag_name']), '\n'.join(lines)))
    if not sections:
        return parts

    label = 'Changes since Main ' + _version(previous)
    sections_text = ['**%s**\n%s' % section for section in sections]
    parts['title'] = 'Main update ' + _version(doc['tag'])
    description = label + '\n\n' + '\n\n'.join(sections_text)
    if len(description.encode('utf-16-le')) <= 7800:
        parts['description'] = description
        return parts

    highlights = []
    budget = 3400
    for _version_text, section in sections:
        headline = '- ' + section.splitlines()[0].lstrip('- ')
        width = len(headline.encode('utf-16-le')) // 2 + 1
        if width > budget:
            break
        highlights.append(headline)
        budget -= width
    parts['description'] = (label + '. Open the attached file for the full notes.\n\n'
                            + '\n'.join(highlights))
    parts['full_notes'] = (parts['title'] + '\n' + label + '\n\n'
                           + '\n\n'.join('%s\n%s' % section for section in sections))
    return parts


def main_server_parts(note, areas, at=None):
    """A Main Server change's post in #updates: its headline, its lines, and
       the footer "Main Server · Discord"."""
    head, details = note
    image, details = _news_picture_lines(details)
    return {'title': head[:250], 'description': _cut('\n'.join(details)),
            'image': image,
            'footer': ' \u00b7 '.join(['Main Server'] + ([', '.join(areas)] if areas else [])),
            'color': MAIN_COLOUR, 'author': 'Thornswood', 'at': at}


def release_about(tag, get=None):
    """What a build Release carries, read from GitHub: {'areas': the areas
       its build changes touched, 'live': [(number, note, areas)] of its Main
       Server changes that have a note}. The pull requests are the merges
       since the published build Release before it, as
       Collect-ReleaseNotes.ps1 reads them. None for a tag that is not a
       build-1.3.<n>. Raises when GitHub does not answer, or when the
       release note rules cannot be asked (pr_release_notes). Each live
       change is (number, note, areas, rides), rides the Deployments its files
       go out in (deployments_of)."""
    get = get or _github_get
    mods = bot_modules()
    m = TAG_NUMBER.match(str(tag or '').strip())
    if not m:
        return None
    n = int(m.group(1))
    repo = GITHUB_API + '/repos/' + KNOWN_REPO
    before = -1
    for rel in get(repo + '/releases?per_page=100') or []:
        t = TAG_NUMBER.match(str(rel.get('tag_name') or ''))
        if t and not rel.get('draft') and before < int(t.group(1)) < n:
            before = int(t.group(1))
    if before < 0:
        return {'areas': [], 'live': []}
    cmp = get('%s/compare/build-1.3.%d...%s' % (repo, before, tag)) or {}
    areas, live = set(), []
    for c in cmp.get('commits') or []:
        subject = str((c.get('commit') or {}).get('message') or '').split('\n')[0]
        pm = re.search(r'\(#(\d+)\)\s*$', subject)
        if not pm:
            continue
        number = int(pm.group(1))
        pr = get('%s/pulls/%d' % (repo, number)) or {}
        files = []
        for page in range(1, 31):
            got = get('%s/pulls/%d/files?per_page=100&page=%d' % (repo, number, page)) or []
            for f in got:
                files.append(f.get('filename'))
                if f.get('previous_filename'):
                    files.append(f.get('previous_filename'))
            if len(got) < 100:
                break
        if is_main_server_change(files):
            live.append((number, pr.get('body'), areas_of(files), deployments_of(files, mods)))
        else:
            areas.update(areas_of(files))
    notes = pr_release_notes([body for _n, body, _a, _r in live])
    live = [(number, note, where, rides) for (number, _b, where, rides), note in zip(live, notes) if note]
    return {'areas': [a for a in AREA_ORDER if a in areas], 'live': live}


def _keep_newest(mine):
    for old in sorted(mine, key=lambda t: mine[t].get('at') or 0)[:-NEWS_KEEP]:
        mine.pop(old, None)


def notes_said(name, body):
    """The hash of what a post is made from: the Release's name and notes."""
    return hashlib.sha256((str(name or '') + '\u0000' + str(body or '')).encode('utf-8')).hexdigest()[:32]


async def news_once(state, docs, send, save, now=None, about=None, main_range=None):
    """
    One pass. send(channel, parts) posts and gives the message or None.
    state is news-said.json's dict, changed in place; save(state) after each
    release written down. Returns the (channel, tag, how) done this pass. A
    release that could not be posted is left for the next pass, and the ones
    after it in that channel wait, so they stay in order.

    about(tag), when given, is release_about's answer for a tag, or None when
    GitHub could not say: the dev post's footer names the areas from it, and
    each Main Server change it names is posted in #updates once (said['live-pr']
    by pull request), once every Deployment it rides has put in its build or
    a later one (live_since, #9785), a tag written down in said['live'] when
    all of them are. A tag with a change still waiting is kept in
    said['live-wait'], so it is not lost when a newer build's news replaces
    its own. A tag GitHub could not say is tried again next pass.

    main_range(doc) supplies curated notes from the last successful Main
    deployment. A missing range never records the update as announced.
    """
    now = time.time() if now is None else now
    said = state.setdefault('said', {})
    done, stuck = [], set()
    for channel, doc, how in news_plan(docs, state, now):
        if channel in stuck:
            continue
        tag = str(doc.get('tag')).strip()
        rec = {'at': int(now), 'how': how}
        if how == 'post':
            if main_range and channel == 'main' and TAG_NUMBER.fullmatch(tag):
                history = await main_range(doc)
                if history is None:
                    stuck.add(channel)
                    continue
                parts = main_news_parts(doc, history)
            else:
                info = await about(tag) if (about and channel == 'dev') else None
                parts = news_post_parts(channel, doc, (info or {}).get('areas'))
            msg = await send(channel, parts)
            if msg is None:
                stuck.add(channel)
                continue
            rec['message'] = getattr(msg, 'id', None)
            rec['notes'] = notes_said(doc.get('name'), doc.get('body'))
        mine = said.setdefault(channel, {})
        mine[tag] = rec
        _keep_newest(mine)
        save(state)
        done.append((channel, tag, how))
    if about is None or 'main' in stuck:
        return done
    built = deployed_builds(docs)
    tags = said.setdefault('live', {})
    waits = said.setdefault('live-wait', {})
    prs = said.setdefault('live-pr', {})
    seen = {}
    for doc in sorted(docs, key=lambda d: str(d.get('deployedUtc') or '')):
        if news_channel_of(doc.get('environment')) == 'dev':
            seen.setdefault(str(doc.get('tag')).strip(), doc)
    for tag in waits:
        seen.setdefault(tag, None)

    def build_of(tag):
        m = TAG_NUMBER.match(tag)
        return int(m.group(1)) if m else -1
    for tag in sorted(seen, key=lambda t: (build_of(t), t)):
        if tag in tags:
            waits.pop(tag, None)
            continue
        doc = seen[tag]
        at = _github_time(doc.get('deployedUtc')) if doc else None
        if tag not in waits and at is not None and now - at > NEWS_MAX_AGE:
            tags[tag] = {'at': int(now), 'how': 'old'}
            _keep_newest(tags)
            save(state)
            continue
        if tag not in waits:
            waits[tag] = {'at': int(now), 'told': []}
            _keep_newest(waits)
            save(state)
        info = await about(tag)
        if info is None:
            continue
        whole, failed = True, False
        for pr, note, areas, rides in info.get('live') or []:
            if str(pr) in prs:
                continue
            since = live_since(tag, rides, built) if rides else (at or now)
            if since is None:
                whole = False
                told = waits[tag].setdefault('told', [])
                if pr not in told:
                    told.append(pr)
                    save(state)
                    done.append(('main-server', '#%d' % pr, 'waits on ' + (
                        'a box run no Deployment records' if NO_DEPLOYMENT in rides
                        else 'the %s Deployment of %s or later' % (
                            ' and '.join(r for r in rides if built.get(r, (-1,))[0] < build_of(tag)), tag))))
                continue
            if now - since > NEWS_MAX_AGE:
                prs[str(pr)] = {'at': int(now), 'tag': tag, 'how': 'old'}
                _keep_newest(prs)
                save(state)
                done.append(('main-server', '#%d' % pr, 'old'))
                continue
            msg = await send('main', main_server_parts(note, areas, since))
            if msg is None:
                whole, failed = False, True
                break
            prs[str(pr)] = {'at': int(now), 'tag': tag, 'message': getattr(msg, 'id', None)}
            _keep_newest(prs)
            save(state)
            done.append(('main-server', '#%d' % pr, 'post'))
        if failed:
            break
        if not whole:
            continue
        waits.pop(tag, None)
        tags[tag] = {'at': int(now), 'how': 'post'}
        _keep_newest(tags)
        save(state)
    return done


def news_to_check(state, now):
    """(channel, tag, record) for each release post with a message made in
       the last NEWS_EDIT_DAYS days, newest first."""
    out = []
    for channel in ('dev', 'main'):
        for tag, rec in ((state.get('said') or {}).get(channel) or {}).items():
            if (isinstance(rec, dict) and rec.get('how') == 'post' and rec.get('message')
                    and now - (rec.get('at') or 0) <= NEWS_EDIT_DAYS * 86400):
                out.append((channel, tag, rec))
    return sorted(out, key=lambda x: -(x[2].get('at') or 0))


def release_notes(tags, now, get=None):
    """{tag: {'name', 'body'}} as GitHub has them now, for the tags asked,
       read from the Releases list newest first: it stops once every tag is
       found, at a page of Releases all published before the window, or
       after NEWS_EDIT_PAGES pages. Raises when GitHub does not answer."""
    get = get or _github_get
    want, out = set(tags), {}
    repo = GITHUB_API + '/repos/' + KNOWN_REPO
    for page in range(1, NEWS_EDIT_PAGES + 1):
        if not want - set(out):
            break
        got = get('%s/releases?per_page=100&page=%d' % (repo, page)) or []
        older = 0
        for rel in got:
            tag = str(rel.get('tag_name') or '')
            if tag in want and not rel.get('draft'):
                out[tag] = {'name': rel.get('name') or '', 'body': rel.get('body') or ''}
            at = _github_time(rel.get('published_at') or rel.get('created_at'))
            if at is not None and now - at > NEWS_EDIT_DAYS * 86400 + 86400:
                older += 1
        if len(got) < 100 or older == len(got):
            break
    return out


async def news_edits(state, notes, bring, save, now=None):
    """
    One check of the posts made in the last NEWS_EDIT_DAYS days against
    their Releases' notes now (notes, release_notes' answer). bring(channel,
    message id, parts) makes that message show parts' title, description and
    picture, and answers 'edited', 'shown' (it already did) or 'gone' (the
    message was deleted), or None when it could not, which leaves it for the
    next check. Returns the (channel, tag, answer) settled this check.
    """
    now = time.time() if now is None else now
    done = []
    for channel, tag, rec in news_to_check(state, now):
        rel = notes.get(tag)
        if rel is None:
            continue
        want = notes_said(rel['name'], rel['body'])
        if rec.get('notes') == want:
            continue
        parts = news_post_parts(channel, {'tag': tag, 'name': rel['name'], 'body': rel['body']})
        how = await bring(channel, rec['message'], parts)
        if how is None:
            continue
        rec['notes'] = want
        save(state)
        done.append((channel, tag, how))
    return done


async def _news_picture_ready(image):
    """Do not announce a screenshot before the site has deployed its file."""
    timeout = aiohttp.ClientTimeout(total=8, ceil_threshold=9)
    async with aiohttp.ClientSession(timeout=timeout, cookie_jar=aiohttp.DummyCookieJar()) as session:
        async with session.head(image['url'], allow_redirects=False, ssl=CONTEXT,
                                headers={'User-Agent': 'ThornswoodNews/1'}) as response:
            types = response.headers.getall('Content-Type', [])
            kind = HEADER_POLICY.header_factory('Content-Type', types[0]) if len(types) == 1 else None
            return (response.status == 200 and str(response.url) == image['url'] and kind is not None
                    and not kind.defects and kind.content_type in ('image/png', 'image/jpeg', 'image/webp'))


def _news_embed(parts):
    """The post's embed, from news_post_parts or main_server_parts."""
    logo = SITE + '/logo.png'
    e = discord.Embed(title=parts['title'], url=SITE + '/news',
                      description=parts['description'], color=parts['color'])
    e.set_author(name=parts['author'], url=SITE, icon_url=logo)
    e.set_thumbnail(url=logo)
    e.set_footer(text=parts['footer'], icon_url=logo)
    if parts.get('image'):
        e.set_image(url=parts['image']['url'])
        caption = _news_literal(parts['image']['alt'])
        e.add_field(name='Screenshot', value=caption + '\n[Open full screenshot](' + parts['image']['url'] + ')', inline=False)
    if parts.get('at'):
        e.timestamp = datetime.datetime.fromtimestamp(parts['at'], datetime.timezone.utc)
    return e


def _news_channel(channel, said_once):
    """The channel a news post goes in, or None, said once."""
    cid = DEV_NEWS_ID if channel == 'dev' else MAIN_NEWS_ID
    where = '#staff-news' if channel == 'dev' else '#updates'
    ch = client.get_channel(cid) if cid else None
    if ch is None and channel not in said_once:
        log('news: %s is %s, so its releases wait unposted'
            % (where, ('channel %d, which this bot cannot see' % cid) if cid else
               'named by no id (%s beside bot.py)'
               % ('dev-channel.txt' if channel == 'dev' else 'news-channel.txt')))
        said_once.add(channel)
    return ch


async def _news_picture_waits(channel, parts, said_once):
    """True when the post's screenshot is not served by the site yet, so
       the post waits; said once."""
    if not parts.get('image'):
        return False
    deadline = time.monotonic() + 8
    try:
        ready = await asyncio.wait_for(_news_picture_ready(parts['image']), timeout=8)
    except Exception as ex:
        if channel not in said_once:
            log('news: screenshot unavailable (%s); the %s post waits for the site' % (type(ex).__name__, channel))
        said_once.add(channel)
        return True
    if not ready or time.monotonic() >= deadline:
        if channel not in said_once:
            log('news: screenshot is not served as an image yet; the %s post waits for the site' % channel)
        said_once.add(channel)
        return True
    return False


async def _news_send(channel, parts, said_once):
    ch = _news_channel(channel, said_once)
    if ch is None:
        return None
    if await _news_picture_waits(channel, parts, said_once):
        return None
    e = _news_embed(parts)
    # A post pings Updates Pings (News Pings until 28 Nov 2026), the role its
    # button in #welcome promises (bot_pings.py); nothing pinged it before
    # 12 Nov 2026. #staff-news, the staff side of #updates, pings it too, so staff who took the role hear of
    # a dev release the way everybody hears of a main one (Patrick, 15 Nov
    # 2026). Only staff see #staff-news, so only staff are pinged there.
    role = ping_role(getattr(ch, 'guild', None), UPDATES_PING_ROLE)
    attachment = None
    if parts.get('full_notes'):
        filename = 'main-' + parts['footer'].rsplit(' ', 1)[-1] + '-notes.txt'
        attachment = discord.File(io.BytesIO(parts['full_notes'].encode('utf-8')), filename=filename)
    try:
        msg = await ch.send(content=role.mention if role else None, embed=e,
                            **({'file': attachment} if attachment else {}),
                            allowed_mentions=discord.AllowedMentions(
                                everyone=False, users=False,
                                roles=[role] if role else False))
    except Exception as ex:
        if channel not in said_once:
            log('news: could not post in %s: %s'
                % ('#staff-news' if channel == 'dev' else '#updates', type(ex).__name__))
            said_once.add(channel)
        return None
    finally:
        if attachment:
            attachment.close()
    said_once.discard(channel)
    return msg


def _news_shows(embed, parts):
    """Whether a posted embed already shows parts' title, description and
       picture."""
    url = parts['image']['url'] if parts.get('image') else None
    shown = getattr(getattr(embed, 'image', None), 'url', None) or None
    return (embed.title == parts['title'] and (embed.description or '') == parts['description']
            and shown == url)


async def _news_bring(channel, message_id, parts, said_once):
    """Makes the post message_id in channel show parts' title, description
       and picture, keeping its footer and time, which say where and when it
       went. 'edited', 'shown' when it already did, 'gone' when the message
       was deleted, None to try again next check."""
    ch = _news_channel(channel, said_once)
    if ch is None:
        return None
    try:
        msg = await ch.fetch_message(int(message_id))
    except discord.NotFound:
        return 'gone'
    except Exception as ex:
        log('news: could not read the %s post to compare it with its notes: %s' % (channel, type(ex).__name__))
        return None
    old = msg.embeds[0] if msg.embeds else None
    if old is not None and _news_shows(old, parts):
        return 'shown'
    if await _news_picture_waits(channel, parts, said_once):
        return None
    if old is not None:
        parts = dict(parts, footer=getattr(old.footer, 'text', None) or parts['footer'],
                     at=old.timestamp.timestamp() if old.timestamp else parts.get('at'))
    try:
        await msg.edit(embed=_news_embed(parts))
    except Exception as ex:
        log('news: could not bring the %s post to its edited notes: %s' % (channel, type(ex).__name__))
        return None
    return 'edited'


async def watch_release_news():
    await client.wait_until_ready()
    loop = asyncio.get_running_loop()
    state = _state_read(NEWS_SAID)
    if state is None:
        log('news: %s will not read, so no release news is posted until it is '
            'fixed by hand (posting from empty would say old releases again)'
            % NEWS_SAID)
        return
    said_once = set()
    first = not os.path.exists(NEWS_SAID)
    known = {}
    edits_at = 0

    async def about(tag):
        """release_about for a tag, kept once read; None when GitHub could
           not say, which is logged once until it can again."""
        if tag in known:
            return known[tag]
        try:
            info = await loop.run_in_executor(None, release_about, tag)
        except Exception as e:
            if 'about' not in said_once:
                log('news: GitHub could not say what %s carries (%s); its post names '
                    'no areas and its Main Server changes wait' % (tag, pass_failure(e)))
                said_once.add('about')
            return None
        said_once.discard('about')
        known[tag] = info or {'areas': [], 'live': []}
        return known[tag]
    async def main_range(doc):
        try:
            history = await loop.run_in_executor(None, main_release_range, doc)
        except Exception as e:
            if 'main-range' not in said_once:
                log('news: Main update %s awaits its release history (%s)'
                    % (doc['tag'], pass_failure(e)))
                said_once.add('main-range')
            return None
        said_once.discard('main-range')
        return history

    while not client.is_closed():
        try:
            docs = await loop.run_in_executor(None, news_docs)
            if docs is None:
                if 'folder' not in said_once:
                    log('news: %s will not read, so no release news is posted'
                        % NEWS_DIR)
                    said_once.add('folder')
            elif first:
                # What was deployed before this bot kept a record is written
                # down unposted, once.
                for channel, doc, _how in news_plan(docs, state, time.time()):
                    state.setdefault('said', {}).setdefault(channel, {})[
                        str(doc.get('tag')).strip()] = {'at': int(time.time()), 'how': 'before'}
                for doc in docs:
                    state.setdefault('said', {}).setdefault('live', {})[
                        str(doc.get('tag')).strip()] = {'at': int(time.time()), 'how': 'before'}
                _state_write(NEWS_SAID, state)
                first = False
                log('news: started a record in %s; releases deployed from now are posted'
                    % NEWS_SAID)
            else:
                said_once.discard('folder')
                done = await news_once(
                    state, docs, lambda c, p: _news_send(c, p, said_once),
                    lambda s: _state_write(NEWS_SAID, s), about=about, main_range=main_range)
                for channel, tag, how in done:
                    log('news: %s %s (%s)' % (tag, 'posted' if how == 'post' else
                                              'not posted: ' + how, channel))
                if time.time() - edits_at >= NEWS_EDIT_EVERY:
                    edits_at = time.time()
                    check = news_to_check(state, edits_at)
                    notes = None
                    if check:
                        try:
                            notes = await loop.run_in_executor(
                                None, release_notes, [t for _c, t, _r in check], edits_at)
                            said_once.discard('notes')
                        except Exception as e:
                            if 'notes' not in said_once:
                                log('news: GitHub could not say the Releases\' notes (%s); '
                                    'posts are compared with them next check' % pass_failure(e))
                                said_once.add('notes')
                    if notes:
                        brought = await news_edits(
                            state, notes, lambda c, m, p: _news_bring(c, m, p, said_once),
                            lambda s: _state_write(NEWS_SAID, s), now=edits_at)
                        for channel, tag, how in brought:
                            if how == 'edited':
                                log('news: %s brought to its Release\'s edited notes (%s)' % (tag, channel))
        except Exception as e:
            log('news: a pass failed: %s' % type(e).__name__)
        await asyncio.sleep(NEWS_EVERY)
