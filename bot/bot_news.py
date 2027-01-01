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
from bot_main_news import COMMIT, hotfix_of, main_note, release_range


# A release's news is posted when it is deployed, not when somebody remembers
# to run a step after a Ship. The box's deploy agent, once it has set a
# Deployment to success, leaves that Release's tag, name and notes in
# NEWS_DIR as news-<environment>.json (tools\DeployAgent\News.cs), a folder
# only SYSTEM, Administrators and this bot's account read. Each pass reads
# them and posts each tag not said yet: a release the dev server runs in
# #staff-news, by the id in dev-channel.txt, and a main release in #updates,
# by the id in news-channel.txt (by id and never by name). #updates was #news
# until Patrick renamed it on 28 Nov 2026; the id, and the file, stayed. One
# post a tag and server, written down in news-said.json. The agent replaces
# its file on each deployment. Keep the receipts for unsent server posts in
# that same record until their posts go out or they age out (#11070).
# Only the Dev Deployment is dev news. A build also goes to Site and Discord
# bot in Deployments of their own, and until 21 Dec 2026 any of the three was
# read as dev's: build-1.3.263 was posted as on the dev server because the
# site and the bot took it, a minute before dev refused it (#9784). What the
# site and the bot take is said in #updates (MAIN SERVER CHANGES, below).
# Every release a server runs is posted (Patrick, 9 Nov: "still make an
# announcement"). Dev's post has every build's notes since the one it ran
# before (release_range), so what a build dev never ran changed is in the next
# one's post. Main's is the note of that update (main_note), and waits for it.
# Notes past what a post holds go with it as a text file, whole.
# One whose notes are empty, or the line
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
# Website and Discord changes are live at once, up to fourteen in a week. They
# go in one post a day, the first pass after this hour in Mountain time
# (Patrick, 27 Dec 2026), so one that went live just after a post is a day old
# when it is told. A change live for longer than LIVE_MAX_AGE is written down
# without a post.
DAY_POST_HOUR = 18
LIVE_MAX_AGE = 48 * 3600
# A Main update of no more changes than this is told in the post itself. A
# larger one's post counts them by area and has them all in the file.
NEWS_FEW = 5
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
    """Whose news a deployed environment's release is: main's, dev's, or None
       for the site and the Discord bot, which neither server runs."""
    env = str(env or '').lower()
    return env if env in ('main', 'dev') else None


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
        if channel is None:
            continue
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


def _server_receipt(doc):
    """Only the agent's fields needed to verify the range and make a post."""
    if (not isinstance(doc, dict) or not news_channel_of(doc.get('environment'))
            or not isinstance(doc.get('tag'), str) or not doc['tag'].strip()
            or not COMMIT.fullmatch(str(doc.get('commit')))
            or _github_time(doc.get('deployedUtc')) is None):
        return None
    receipt = {k: doc.get(k) for k in ('environment', 'tag', 'commit', 'deployedUtc', 'name', 'body')}
    if all(v is None or isinstance(v, str) for v in receipt.values()):
        return receipt
    return None


def _pending_server_news(state):
    """An old record has no pending list. A damaged one must not be replaced."""
    saved = state.get('pending', [])
    said = state.get('said', {})
    if not isinstance(saved, list) or not isinstance(said, dict):
        raise ValueError('Unreadable release news record')
    for channel, records in said.items():
        if not isinstance(records, dict):
            raise ValueError('Unreadable release news record')
        for rec in records.values():
            if not isinstance(rec, dict) or type(rec.get('at')) not in (int, float):
                raise ValueError('Unreadable release news record')
            if channel == 'live-wait' and not isinstance(rec.get('told', []), list):
                raise ValueError('Unreadable list of waiting changes')
    seen = {'dev': set(), 'main': set()}
    for doc in saved:
        if not isinstance(doc, dict) or _server_receipt(doc) != doc:
            raise ValueError('Unreadable pending release')
        tags = seen[news_channel_of(doc['environment'])]
        tag = doc['tag'].strip()
        if tag in tags or len(tags) >= NEWS_KEEP:
            raise ValueError('Invalid pending release list')
        tags.add(tag)
    return saved, seen


def _queue_server_news(docs, state, now, save):
    """Remember the whole batch before asking GitHub or Discord about any
       of it. Leave room for each server and never evict a waiting post to
       admit a newer one. A full queue can take the agent's file next pass."""
    saved, seen = _pending_server_news(state)
    # Give saved entries priority even if a replacement file is backdated.
    # news_plan then orders the combined receipts by deployment time.
    receipts = list(saved)
    room = {'dev': NEWS_KEEP, 'main': NEWS_KEEP}
    for channel, _doc, how in news_plan(saved, state, now):
        if how == 'post':
            room[channel] -= 1
    fresh = filter(None, map(_server_receipt, docs))
    for channel, doc, how in news_plan(fresh, state, now):
        if doc['tag'].strip() in seen[channel]:
            continue
        if how == 'post':
            if not room[channel]:
                continue
            room[channel] -= 1
        receipts.append(doc)
    plan = news_plan(receipts, state, now)
    pending = [doc for _, doc, how in plan if how == 'post']
    if pending != saved:
        # A failed disk write must not look like a successful checkpoint
        # on the next pass through the same in-memory state.
        save(dict(state, pending=pending))
        state['pending'] = pending
    return plan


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
# go", "It should be labeled Main Server"), one post a day (DAY_POST_HOUR).
#
# WHO IS TOLD (Patrick, 27 Dec 2026). What only staff can use is under "Staff
# only" in a note, and goes to #staff-news and never to #updates: with Dev's
# post, and again as one short post when Main gets it.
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
# site that rides no part (the plan Apply-Discord.ps1 sets or a document
# Deploy-Docs.ps1 sends) needs its own receipt (#9798). Files with no such
# proof still wait. Tests and READMEs beside them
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


def retired_bot_modules(changes):
    """A removed module cannot be in today's imports (#11068). Only a
       matching import removed from bot.py in that same change proves
       the old name rode with the bot. A missing patch proves nothing."""
    imports, removed = set(), set()
    for item in changes:
        path = item.get('filename')
        if path == 'bot/bot.py':
            for line in (item.get('patch') or '').splitlines():
                match = BOT_MODULE.fullmatch(line[1:]) if line.startswith('-') else None
                if match:
                    imports.add(match.group(1) + '.py')
        old = path if item.get('status') == 'removed' else (
            item.get('previous_filename') if item.get('status') == 'renamed' else None)
        if old and old.startswith('bot/'):
            removed.add(old[len('bot/'):])
    return removed & imports


def deployment_of(path, modules=None):
    """'site' or 'discord' for a file that rides that Deployment, None for one
       nobody sees, NO_DEPLOYMENT for a file under the bot or the site that
       rides none."""
    path = str(path or '').replace('\\', '/')
    if area_of(path) not in LIVE_AREAS or path.startswith(UNSEEN):
        return None
    if path == SITE_PART[0] or path.startswith(SITE_PART[1:]):
        return 'site'
    if path in ('bot/content.py', 'bot/Apply-Discord.py'):
        return 'plan'
    if re.fullmatch(r'site/data/[a-z0-9_-]+\.(md|json)', path):
        return 'document:' + path.split('/')[-1]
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


def box_receipts(folder):
    """Only box runs with a complete revision and UTC time can confirm a change."""
    out = {}
    try:
        names = os.listdir(folder)
    except OSError:
        return out
    for name in names:
        match = re.fullmatch(r'applied-(plan|[a-z0-9_-]+\.(?:md|json))\.json', name)
        if not match:
            continue
        try:
            with open(os.path.join(folder, name), encoding='utf-8-sig') as f:
                rec = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(rec, dict) and re.fullmatch('[a-f0-9]{40}', str(rec.get('commit'))):
            part = match.group(1)
            if _github_time(rec.get('deployedUtc')) is not None:
                out[part if part == 'plan' else 'document:' + part] = (rec['commit'], rec['deployedUtc'])
    return out


def box_builds(tag, rides, receipts, cache, commit=None, get=None):
    """A plan or document can be applied before the next build. Prove the
       receipt includes this change, falling back to the whole tag when
       the merge could not be identified (#9798)."""
    m = TAG_NUMBER.fullmatch(tag)
    base = commit if isinstance(commit, str) and COMMIT.fullmatch(commit) else tag
    built = {}
    for part in rides:
        if not m or part not in receipts:
            continue
        sha, when = receipts[part]
        key = (base, sha)
        if key not in cache:
            url = '%s/repos/%s/compare/%s...%s?per_page=1' % (GITHUB_API, KNOWN_REPO, base, sha)
            result = (get or _github_get)(url)
            status = result.get('status')
            if status not in ('identical', 'ahead', 'behind', 'diverged'):
                continue  # An incomplete reply must be tried again next pass.
            cache[key] = status in ('identical', 'ahead')
        if cache[key]:
            built[part] = (int(m.group(1)), when)
    return built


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
# release scripts compile it, with the bodies on standard input as JSON, and
# reads back the answer. Several notes are made into one there too
# (NewsPost), so the bot sorts and joins nothing itself. On the box the file is beside the bot
# (Install-Bot.ps1 and App-Part.ps1 send it); in a checkout it is in tools.
_ASK_RULES = r"""
$ErrorActionPreference = 'Stop'
Add-Type -LiteralPath $env:THORNSWOOD_NOTE_RULES
$ask = [Console]::In.ReadToEnd() | ConvertFrom-Json
$bodies = [string[]]@($ask.bodies)
$answer = switch ($ask.what) {
    'read' {
        , @(foreach ($b in $bodies) {
            $n = [Thornswood.ReleaseNotes.PrNote]::Read($b)
            [ordered]@{ found = $n.Found; none = $n.None; headline = $n.Headline; details = @($n.Details) }
        })
    }
    'day' {
        $files = New-Object 'System.Collections.Generic.List[string[]]'
        foreach ($f in $ask.files) { $files.Add([string[]]@($f)) }
        [Thornswood.ReleaseNotes.NewsPost]::OfDay($bodies, $files, [bool]$ask.staff)
    }
    'builds' { [Thornswood.ReleaseNotes.NewsPost]::OfBuilds($bodies, $false) }
    default { throw "no such question: $($ask.what)" }
}
# #11069. Match json.dumps on the way in. JSON escapes preserve the exact
# text even when the service's PowerShell output uses a legacy code page.
ConvertTo-Json -InputObject $answer -Depth 4 -Compress -EscapeHandling EscapeNonAscii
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


def _ask_rules(what, bodies, **more):
    """What NoteRules.cs answers. Raises when it cannot be asked, so what
       waits on it is tried again next pass."""
    rules = note_rules_file()
    if not rules:
        raise RuntimeError('NoteRules.cs is not beside the bot, so no release note can be read')
    script = base64.b64encode(_ASK_RULES.encode('utf-16-le')).decode('ascii')
    env = dict(os.environ, THORNSWOOD_NOTE_RULES=rules)
    ask = dict(more, what=what, bodies=[str(b or '') for b in bodies])
    done = subprocess.run([_pwsh(), '-NoProfile', '-NonInteractive', '-EncodedCommand', script],
                          input=json.dumps(ask).encode('utf-8'), capture_output=True,
                          env=env, timeout=120)
    if done.returncode != 0:
        raise RuntimeError('the release note rules did not answer: '
                           + done.stderr.decode('utf-8', 'replace').strip()[-400:])
    return json.loads(done.stdout.decode('utf-8'))


def pr_release_notes(bodies):
    """For each pull request body, (headline, [details]) of its Release note
       line as PrNote.Read in tools/ReleaseNotes/NoteRules.cs reads it, or
       None for none or no line."""
    if not bodies:
        return []
    answers = _ask_rules('read', bodies)
    if not isinstance(answers, list) or len(answers) != len(bodies):
        raise RuntimeError('the release note rules gave %r answers for %d bodies'
                           % (len(answers) if isinstance(answers, list) else answers, len(bodies)))
    return [(a['headline'], list(a.get('details') or []))
            if a.get('found') and not a.get('none') else None for a in answers]


def join_builds(bodies):
    """One note of several builds' Releases, oldest first; '' when all of them
       were quiet."""
    return _ask_rules('builds', bodies)


def join_day(changes, staff):
    """One note of a day's website and Discord changes ({'body', 'files'}
       each): what everybody is told, or what only staff are."""
    return _ask_rules('day', [c['body'] for c in changes], files=[c['files'] for c in changes], staff=staff)


def _version(tag):
    return re.sub(r'^(main-)?build-', '', str(tag or '').strip())


# What a post's description holds, in the UTF-16 units Discord's 4096 is
# counted in, with room left over.
NEWS_ROOM = 3900
NEWS_IN_FILE = 'Open the attached file for the full notes.'
NEWS_COUNTED = 'Open the attached file for all of them.'
# Discord draws up to four embeds of one address as one block with its pictures
# side by side, and takes ten embeds in a message. So each four pictures share
# an address of their own, and only a picture past ten goes in as a line with
# its caption and address. Until 23 Dec 2026 the fifth did: build-1.3.284's
# post had a bare link at its end.
NEWS_BLOCK = 4
NEWS_PICTURES = 10


def _units(text):
    return len(text.encode('utf-16-le', errors='surrogatepass')) // 2


def _first_lines(lines, room):
    """The lines from the top that fit in room, whole."""
    out = []
    for line in lines:
        room -= _units(line) + 1
        if room < 0:
            break
        out.append(line)
    return out


def _picture_lines(images, said=lambda text: text):
    return ['Screenshot, %s: %s' % (said(image['alt']), image['url']) for image in images]


def _picture_field(image):
    return _news_literal(image['alt']) + '\n[Open full screenshot](' + image['url'] + ')'


def _news_room(images):
    """What the description may hold beside these pictures' captions, since
       Discord refuses a post of over 6000 characters in all. Four captions of
       any length fit beside a full NEWS_ROOM; what more need comes off it."""
    return NEWS_ROOM - max(0, sum(len('Screenshot') + _units(_picture_field(i)) for i in images) - 1450)


def _notes_shown(parts, lines, images, file_name, file_lines=None):
    """Puts lines in parts as the description, and the pictures the post draws
       as images. Notes too long for it are cut at a line and go whole in
       full_notes, the text file sent with the post (file_lines, when they
       read otherwise there)."""
    parts['images'] = images[:NEWS_PICTURES]
    room = _news_room(parts['images'])
    whole = '\n'.join(lines).strip()
    text = '\n'.join([whole] + _picture_lines(images[NEWS_PICTURES:], _news_literal)).strip()
    if _units(text) > room:
        parts['full_notes'] = '\n'.join([parts['title'], '', '\n'.join(file_lines or lines).strip()] + _picture_lines(images))
        parts['file_name'] = file_name
        shown = _first_lines(text.split('\n'), room - _units(NEWS_IN_FILE) - 8)
        text = NEWS_IN_FILE + '\n\n' + '\n'.join(shown + ['...'])
    parts['description'] = text
    return parts


def news_picture(line):
    """One captioned first-party screenshot, matching the site and launcher.
       Its line is a link to it, with or without the "!" that makes a link a
       picture on GitHub: a cloud session's way to GitHub takes it off (#10144)."""
    m = re.fullmatch(r'!?\[([^\]\r\n]{1,160})\]\((https://thornswood\.net/news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp))\)', line)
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
    """The captioned screenshots among a note's lines, in order and each once,
       and the lines without them."""
    images, rest = [], []
    for line in lines:
        said = line.strip()
        bullet = said.startswith('- ')
        if bullet:
            said = said[2:].strip()
        picture = news_picture(said) if bullet else None
        if picture:
            if picture['url'] not in [image['url'] for image in images]:
                images.append(picture)
        else:
            # Invalid image notation is literal, never a masked external
            # link or a spoiler. A code span also stops URL auto-linking.
            rest.append(_news_literal(line) if '![' in said else line)
    return images, rest


HEADING = '### '
STAFF_AREA = 'Staff only'
DEV_AREA = 'Dev only'


def news_groups(body, name='', tag=''):
    """A note's title and its lines, as NewsPost.Text in NoteRules.cs writes
       them: [(area, [lines])], area '' for lines under no heading, as in the
       Releases from before there were any (#10489)."""
    body = strip_footer(str(body or '')).strip()
    if not body or NEWS_WAS_NOTHING.match(body):
        body = NEWS_QUIET
    lines = body.split('\n')
    if lines[0].lstrip().startswith('- '):
        # Notes with no headline line: the Release's own name, when it is
        # more than "Release <tag>", or the quiet line.
        title = name if name and name not in (tag, 'Release ' + tag) else NEWS_QUIET
    else:
        title = lines.pop(0).strip()
    groups = [('', [])]
    for line in lines:
        if line.startswith(HEADING):
            groups.append((line[len(HEADING):].strip(), []))
        else:
            groups[-1][1].append(line)
    return title, [(area, its) for area, its in groups if any(line.strip() for line in its)]


def _group_lines(groups, heading):
    """The groups' lines, each group under its area's name. An area that is
       alone needs none, unless it says who the change is for."""
    out = []
    for area, lines in groups:
        if area and (len(groups) > 1 or area in (STAFF_AREA, DEV_AREA)):
            out += ([''] if out else []) + [heading(area)]
        out += lines
    return out


def _groups_pictures(groups):
    """The pictures of all the groups, each once, and the groups without."""
    images, rest = [], []
    for area, lines in groups:
        own, words = _news_picture_lines(lines)
        images += [i for i in own if i['url'] not in [had['url'] for had in images]]
        if any(line.strip() for line in words):
            rest.append((area, words))
    return images, rest


def _parts(channel, title, footer, at):
    dev = channel == 'dev'
    return {'title': title if len(title) <= 250 else title[:247] + '...',
            'footer': ' \u00b7 '.join(footer),
            'color': DEV_COLOUR if dev else MAIN_COLOUR,
            'author': 'Thornswood dev' if dev else 'Thornswood',
            'at': at}


def _note_shown(parts, groups, images, file_name):
    """_notes_shown for a note's groups: area names in bold in the post, and
       on a line of their own in the file."""
    return _notes_shown(parts, _group_lines(groups, lambda a: '**%s**' % a), images, file_name,
                        _group_lines(groups, lambda a: a))


def news_post_parts(channel, doc, areas=None, since=None):
    """The embed's title, description, footer, colour and time: the note's
       title, its lines under their areas, blue for dev and gold for main, and
       the footer saying where, what and which build. since is the build
       before, when the note is of more than doc's own."""
    tag = str(doc.get('tag')).strip()
    title, groups = news_groups(doc.get('body'), str(doc.get('name') or '').strip(), tag)
    images, groups = _groups_pictures(groups)
    footer = (['Dev server' if channel == 'dev' else 'Main Server'] + ([', '.join(areas)] if areas else [])
              + ['build ' + _version(tag) + (', everything since ' + _version(since) if since else '')])
    return _note_shown(_parts(channel, title, footer, _github_time(doc.get('deployedUtc'))),
                       groups, images, _notes_file(channel, tag))


def _notes_file(channel, tag):
    return '%s-%s-notes.txt' % (channel, _version(tag))


def main_news_parts(doc, note):
    """A Main update's post in #updates, from its note (main_note). One of
       more than NEWS_FEW changes counts them by area and has every one in the
       attached file (Patrick, 27 Dec 2026)."""
    title, groups = news_groups(note['body'])
    images, groups = _groups_pictures([g for g in groups if g[0] != STAFF_AREA])
    tag = str(doc.get('tag')).strip()
    parts = _parts('main', title, ['Main Server', 'build ' + _version(tag)], _github_time(doc.get('deployedUtc')))
    counts = [(area, sum(line.startswith('- ') for line in lines)) for area, lines in groups]
    count = sum(n for _area, n in counts)
    if count <= NEWS_FEW:
        return _note_shown(parts, groups, images, _notes_file('main', tag))
    parts['images'] = images[:NEWS_PICTURES]
    label = '%d changes since the last Main update.' % count
    parts['description'] = label + ' ' + NEWS_COUNTED + '\n\n' + '\n'.join('**%s** %d' % c for c in counts)
    parts['full_notes'] = '\n'.join([title, label, ''] + _group_lines(groups, lambda a: a) + _picture_lines(images))
    parts['file_name'] = _notes_file('main', tag)
    return parts


def main_staff_parts(doc, note):
    """What only staff have of a Main update, for #staff-news, or None."""
    _title, groups = news_groups(note['body'])
    images, groups = _groups_pictures([g for g in groups if g[0] == STAFF_AREA])
    if not groups:
        return None
    tag = str(doc.get('tag')).strip()
    parts = _parts('main', 'Staff changes now on Main', ['Main Server', 'build ' + _version(tag)],
                   _github_time(doc.get('deployedUtc')))
    return _notes_shown(parts, groups[0][1], images, 'staff-%s-notes.txt' % _version(tag))


def day_parts(note, areas, at, staff=False):
    """A day's website and Discord changes, in #updates, or for what only
       staff have in #staff-news, with the footer "Main Server \u00b7 Discord"."""
    title, groups = news_groups(note)
    images, groups = _groups_pictures(groups)
    return _note_shown(_parts('main', title, ['Main Server'] + ([', '.join(areas)] if areas else []), at),
                       groups, images, 'staff-notes.txt' if staff else 'main-server-notes.txt')


def mountain_time(now):
    """now as Mountain time, by the law of 2007: an hour ahead from 2 AM on
       March's second Sunday to 2 AM on November's first. Windows has no time
       zone names for Python to look it up by."""
    standard = datetime.datetime.fromtimestamp(now, datetime.timezone.utc).replace(tzinfo=None) - datetime.timedelta(hours=7)

    def sunday(month, nth):
        first = datetime.datetime(standard.year, month, 1, 2 if month == 3 else 1)
        return first + datetime.timedelta(days=(6 - first.weekday()) % 7 + 7 * (nth - 1))
    ahead = sunday(3, 2) <= standard < sunday(11, 1)
    return standard + datetime.timedelta(hours=1 if ahead else 0)


def day_due(said, now):
    """The day whose post of website and Discord changes may go now, or None."""
    local = mountain_time(now)
    day = local.date().isoformat()
    return day if local.hour >= DAY_POST_HOUR and day not in (said.get('live-day') or {}) else None


def release_about(tag, get=None):
    """What a build Release carries, read from GitHub: {'areas': the areas
       its build changes touched, 'live': [(number, change, areas, rides)] of
       its Main Server changes that have a note}: change is the pull request's
       body, files and confirmed merge revision. The rides are the Deployments
       its files go out in (deployments_of). The pull requests are the merges
       since the published build Release before it, as
       Collect-ReleaseNotes.ps1 reads them. A hotfix is no build before
       another (bot_main_news.hotfix_of). None for a tag that is not a
       build-1.3.<n>. Raises when GitHub does not answer, or when the
       release note rules cannot be asked (pr_release_notes)."""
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
        if t and not rel.get('draft') and not hotfix_of(rel) and before < int(t.group(1)) < n:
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
        changes, files = [], []
        for page in range(1, 31):
            got = get('%s/pulls/%d/files?per_page=100&page=%d' % (repo, number, page)) or []
            for f in got:
                # Across pages, only the import diff and old module names matter.
                if f.get('filename') == 'bot/bot.py':
                    changes.append(f)
                elif f.get('status') in ('removed', 'renamed'):
                    changes.append({key: f.get(key) for key in ('filename', 'previous_filename', 'status')})
                files.append(f.get('filename'))
                if f.get('previous_filename'):
                    files.append(f.get('previous_filename'))
            if len(got) < 100:
                break
        if is_main_server_change(files):
            rides = deployments_of(files, mods | retired_bot_modules(changes))
            change = {'body': pr.get('body') or '', 'files': files}
            # A commit subject can mention another PR. Shorten the ancestry
            # check only for the merge GitHub actually associates with it.
            sha = c.get('sha')
            if pr.get('merged') is True and sha == pr.get('merge_commit_sha') and COMMIT.fullmatch(str(sha)):
                change['commit'] = sha
            live.append((number, change, areas_of(files), rides))
        else:
            areas.update(areas_of(files))
    notes = pr_release_notes([change['body'] for _n, change, _a, _r in live])
    live = [one for one, note in zip(live, notes) if note]
    return {'areas': [a for a in AREA_ORDER if a in areas], 'live': live}


def _keep_newest(mine):
    for old in sorted(mine, key=lambda t: mine[t].get('at') or 0)[:-NEWS_KEEP]:
        mine.pop(old, None)


def notes_said(name, body):
    """The hash of what a post is made from: the Release's name and its notes
       as they are read, each picture's line in its one full form, and past
       one block how many of its pictures are drawn. So a post made while a
       link to a picture was read as words, or while only the first four
       pictures were drawn, is made again."""
    lines = [line.replace('- [', '- ![', 1) if line.startswith('- [') and news_picture(line[2:].strip()) else line
             for line in str(body or '').split('\n')]
    drawn = min(len(_news_picture_lines(lines)[0]), NEWS_PICTURES)
    if drawn > NEWS_BLOCK:
        lines.append('\u0000%d pictures' % drawn)
    return hashlib.sha256((str(name or '') + '\u0000' + '\n'.join(lines)).encode('utf-8')).hexdigest()[:32]


async def _release_post(channel, doc, about=None, ranges=None):
    """A release's post, as it is first made and as an edit makes it again:
       {'parts', 'staff': what only staff have of a Main update or None,
       'from': the Release whose note it shows}. None while GitHub cannot say
       what it covers. ranges' answer for a Main release is that Release
       (main_note), and for a dev one dev_history's."""
    tag = str(doc.get('tag')).strip()
    history = None
    if ranges and TAG_NUMBER.fullmatch(tag):
        history = await ranges(channel, doc)
        if history is None:
            return None
    if channel == 'main':
        note = history or {'tag_name': tag, 'name': doc.get('name'), 'body': doc.get('body')}
        return {'parts': main_news_parts(doc, note), 'staff': main_staff_parts(doc, note), 'from': note}
    areas = None
    if about:
        tags = [r['tag_name'] for r in history['releases']] if history else [tag]
        infos = [await about(t) for t in tags]
        if None not in infos:
            touched = set(a for info in infos for a in info.get('areas') or ())
            areas = [a for a in AREA_ORDER if a in touched]
    if history and history.get('note') is not None:
        parts = news_post_parts(channel, dict(doc, name='', body=history['note']), areas, history['previous'])
    else:
        parts = news_post_parts(channel, doc, areas)
    return {'parts': parts, 'staff': None, 'from': {'tag_name': tag, 'name': doc.get('name'), 'body': doc.get('body')}}


def dev_history(doc, get=None):
    """release_range's answer for a dev release, with 'note', one note of all
       its builds, when it covers more than its own."""
    history = release_range(doc, get)
    if history['kind'] == 'forward' and len(history['releases']) > 1:
        history['note'] = join_builds([r['body'] for r in history['releases']])
    return history


async def _day_news(said, ready, send, save, day, now):
    """The day's post of the website and Discord changes live and not told
       yet (ready: (pull request, change, areas, tag)). What only staff have
       of them goes to #staff-news, written down on its own (said['live-staff']),
       so it is not said again when the other post has to wait. True when
       told."""
    async def tell(channel, ones, staff):
        """The message, False when there is nothing to tell, None to try again."""
        note = await day([change for _pr, change, _a, _t in ones], staff) if ones else ''
        if not note:
            return False if note == '' else None
        touched = set(a for _pr, _c, areas, _t in ones for a in areas)
        return await send(channel, day_parts(note, [a for a in AREA_ORDER if a in touched], now, staff))
    staff = said.setdefault('live-staff', {})
    msg = await tell('dev', [one for one in ready if str(one[0]) not in staff], True)
    if msg is None:
        return False
    if msg:
        for pr, _c, _a, tag in ready:
            staff[str(pr)] = {'at': int(now), 'tag': tag, 'message': getattr(msg, 'id', None)}
        _keep_newest(staff)
        save()
    msg = await tell('main', ready, False)
    if msg is None:
        return False
    prs = said.setdefault('live-pr', {})
    for pr, _c, _a, tag in ready:
        prs[str(pr)] = {'at': int(now), 'tag': tag, 'message': getattr(msg, 'id', None)}
    _keep_newest(prs)
    days = said.setdefault('live-day', {})
    days[mountain_time(now).date().isoformat()] = {'at': int(now)}
    _keep_newest(days)
    save()
    return True


def _remember_app_builds(said, docs, plan, now, save):
    """Any app's news can bring a build Dev refused (#9784). A recovered
       Dev receipt can also be its build's last record. Remember both before
       clearing a delivered server post. Main runs neither app. Only actual
       app deployments or box receipts can later prove a change went live."""
    tags = said.setdefault('live', {})
    waits = said.setdefault('live-wait', {})
    candidates = [d for d in docs if news_channel_of(d.get('environment')) != 'main']
    candidates.extend(d for channel, d, _how in plan if channel == 'dev')
    seen = {}
    for doc in sorted(candidates, key=lambda d: str(d.get('deployedUtc') or '')):
        seen.setdefault(str(doc.get('tag')).strip(), doc)
    for tag in waits:
        seen.setdefault(tag, None)
    changed = False
    for tag, doc in seen.items():
        if tag in tags:
            if tag in waits:
                waits.pop(tag)
                changed = True
            continue
        if tag in waits:
            continue
        at = _github_time(doc.get('deployedUtc'))
        if at is not None and now - at > NEWS_MAX_AGE:
            tags[tag] = {'at': int(now), 'how': 'old'}
            _keep_newest(tags)
        else:
            waits[tag] = {'at': int(now), 'told': []}
            _keep_newest(waits)
        changed = True
    if changed:
        save()
    return seen


async def news_once(state, docs, send, save, now=None, about=None, ranges=None, box=None, day=None):
    """
    One pass. send(channel, parts) posts and gives the message or None.
    state is news-said.json's dict, changed in place. Save new receipts
    before posting and each result as it is written down. Returns the
    (channel, tag, how) done this pass. A release that could not be posted
    is left for the next pass, and the ones after it in that channel wait,
    so they stay in order.

    about(tag), when given, is release_about's answer for a tag, or None when
    GitHub could not say: the dev post's footer names the areas from it, and
    each Main Server change it names is told once (said['live-pr'] by pull
    request), in the day's post (_day_news) after every Deployment it rides
    has put in its build or a later one (live_since, #9785), a tag written
    down in said['live'] when all of them are. A tag with a change still
    waiting is kept in said['live-wait'], so it is not lost when a newer
    build's news replaces its own. A tag GitHub could not say is tried again
    next pass.

    ranges(channel, doc), when given, is what the release's post covers, as
    _release_post takes it. A missing one never records the update as
    announced. day(changes, staff) is join_day's answer, or None when the
    rules could not be asked.
    """
    now = time.time() if now is None else now
    plan = _queue_server_news(docs, state, now, save)
    said = state.setdefault('said', {})
    if about is not None:
        seen = _remember_app_builds(said, docs, plan, now, lambda: save(state))
    done, stuck = [], set()
    for channel, doc, how in plan:
        if channel in stuck:
            continue
        tag = str(doc.get('tag')).strip()
        rec = {'at': int(now), 'how': how}
        if how == 'post':
            made = await _release_post(channel, doc, about, ranges)
            if made is None:
                stuck.add(channel)
                continue
            staff = said.setdefault('main-staff', {}) if made['staff'] else {}
            if made['staff'] and tag not in staff:
                msg = await send('dev', made['staff'])
                if msg is None:
                    stuck.add(channel)
                    continue
                staff[tag] = {'at': int(now), 'message': getattr(msg, 'id', None)}
                _keep_newest(staff)
                save(state)
            msg = await send(channel, made['parts'])
            if msg is None:
                stuck.add(channel)
                continue
            rec['message'] = getattr(msg, 'id', None)
            rec['notes'] = notes_said(made['from'].get('name'), made['from'].get('body'))
            if channel == 'main':
                rec['source'] = made['from']['tag_name']
            rec['commit'] = doc.get('commit')
            rec['deployedUtc'] = doc.get('deployedUtc')
            state['pending'].remove(doc)
        mine = said.setdefault(channel, {})
        mine[tag] = rec
        _keep_newest(mine)
        save(state)
        done.append((channel, tag, how))
    if about is None:
        return done
    built = deployed_builds(docs)
    tags = said.setdefault('live', {})
    waits = said.setdefault('live-wait', {})
    prs = said.setdefault('live-pr', {})
    ready, waiting = [], set()

    def build_of(tag):
        m = TAG_NUMBER.match(tag)
        return int(m.group(1)) if m else -1
    for tag in sorted(seen, key=lambda t: (build_of(t), t)):
        if tag not in waits:
            continue
        doc = seen[tag]
        at = _github_time(doc.get('deployedUtc')) if doc else None
        info = await about(tag)
        if info is None:
            waiting.add(tag)
            continue
        for pr, change, areas, rides in info.get('live') or []:
            if str(pr) in prs:
                continue
            present = built
            if box and any(r == 'plan' or r.startswith('document:') for r in rides):
                extra = await box(tag, rides, change.get('commit'))
                present = {**built, **extra}
            since = live_since(tag, rides, present) if rides else (at or now)
            if since is None:
                waiting.add(tag)
                told = waits[tag].setdefault('told', [])
                if pr not in told:
                    told.append(pr)
                    save(state)
                    done.append(('main-server', '#%d' % pr, 'waits on ' + (
                        'a box run no Deployment records' if NO_DEPLOYMENT in rides
                        else 'the %s Deployment of %s or later' % (
                            ' and '.join(r for r in rides if present.get(r, (-1,))[0] < build_of(tag)), tag))))
                continue
            if now - since > LIVE_MAX_AGE:
                prs[str(pr)] = {'at': int(now), 'tag': tag, 'how': 'old'}
                _keep_newest(prs)
                save(state)
                done.append(('main-server', '#%d' % pr, 'old'))
                continue
            ready.append((pr, change, areas, tag))
    if ready:
        if day_due(said, now) and await _day_news(said, ready, send, lambda: save(state), day, now):
            done += [('main-server', '#%d' % pr, 'post') for pr, _c, _a, _t in ready]
        else:
            waiting.update(tag for _pr, _c, _a, tag in ready)
    for tag in [t for t in waits if t in seen and t not in waiting]:
        waits.pop(tag)
        tags[tag] = {'at': int(now), 'how': 'post'}
        _keep_newest(tags)
        save(state)
    return done


def news_to_check(state, now):
    """(channel, tag, record) for each release post with a message made in
       the last NEWS_EDIT_DAYS days, newest first. A Main post with no source
       is from before each Main update had a note of its own (#10489), and
       stays as it was."""
    out = []
    for channel in ('dev', 'main'):
        for tag, rec in ((state.get('said') or {}).get(channel) or {}).items():
            if (isinstance(rec, dict) and rec.get('how') == 'post' and rec.get('message')
                    and (channel == 'dev' or rec.get('source'))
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


async def news_edits(state, notes, bring, save, now=None, ranges=None):
    """
    One check of the posts made in the last NEWS_EDIT_DAYS days against
    their Releases' notes now (notes, release_notes' answer). bring(channel,
    message id, parts) makes that message show parts' title, description and
    pictures, and answers 'edited', 'shown' (it already did) or 'gone' (the
    message was deleted), or None when it could not, which leaves it for the
    next check. ranges is news_once's: a dev post is made again over the
    builds it was made over. A Main post's note is the Release itself. What
    went to #staff-news beside it is not made again. Returns the (channel, tag, answer) settled this check.
    """
    now = time.time() if now is None else now
    done = []
    for channel, tag, rec in news_to_check(state, now):
        rel = notes.get(rec.get('source') or tag)
        if rel is None:
            continue
        want = notes_said(rel['name'], rel['body'])
        if rec.get('notes') == want:
            continue
        doc = {'environment': channel, 'tag': tag, 'name': rel['name'], 'body': rel['body'],
               'commit': rec.get('commit'), 'deployedUtc': rec.get('deployedUtc')}
        # A post written down without its commit was made over its own notes.
        made = await _release_post(channel, doc, ranges=ranges if rec.get('commit') and channel == 'dev' else None)
        if made is None:
            continue
        how = await bring(channel, rec['message'], made['parts'])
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


def _picture_embed(image):
    """An embed of one picture, with its caption as the alt text a screen
       reader says. set_image takes no alt text, so it is made from Discord's
       own shape of one."""
    return discord.Embed.from_dict({'image': {'url': image['url'], 'description': image['alt']}} if image else {})


def _news_embeds(parts):
    """The post's embeds, from _parts: the note
       with its first picture, and one for each picture more. Four of the same
       address are drawn as one block (NEWS_BLOCK)."""
    logo = SITE + '/logo.png'
    images = parts.get('images') or []
    e, *more = [_picture_embed(image) for image in images or [None]]
    for n, one in enumerate([e] + more):
        one.url = SITE + '/news' + ('#pictures-%d' % (n // NEWS_BLOCK + 1) if n >= NEWS_BLOCK else '')
        one.color = parts['color']
    e.title, e.description = parts['title'], parts['description']
    e.set_author(name=parts['author'], url=SITE, icon_url=logo)
    e.set_thumbnail(url=logo)
    e.set_footer(text=parts['footer'], icon_url=logo)
    for image in images:
        e.add_field(name='Screenshot', value=_picture_field(image), inline=False)
    if parts.get('at'):
        e.timestamp = datetime.datetime.fromtimestamp(parts['at'], datetime.timezone.utc)
    return [e] + more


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
    """True when a screenshot of the post is not served by the site yet, so
       the post waits; said once."""
    for image in parts.get('images') or []:
        if await _one_picture_waits(channel, image, said_once):
            return True
    return False


async def _one_picture_waits(channel, image, said_once):
    deadline = time.monotonic() + 8
    try:
        ready = await asyncio.wait_for(_news_picture_ready(image), timeout=8)
    except Exception as ex:
        if channel not in said_once:
            log('news: screenshot %s unavailable (%s); the %s post waits for the site' % (image['url'], type(ex).__name__, channel))
        said_once.add(channel)
        return True
    if not ready or time.monotonic() >= deadline:
        if channel not in said_once:
            log('news: screenshot %s is not served as an image yet; the %s post waits for the site' % (image['url'], channel))
        said_once.add(channel)
        return True
    return False


def _news_file(parts):
    """The whole notes as the text file a post carries, or None."""
    if not parts.get('full_notes'):
        return None
    return discord.File(io.BytesIO(parts['full_notes'].encode('utf-8')), filename=parts['file_name'])


async def _news_send(channel, parts, said_once):
    ch = _news_channel(channel, said_once)
    if ch is None:
        return None
    if await _news_picture_waits(channel, parts, said_once):
        return None
    # A post pings Updates Pings (News Pings until 28 Nov 2026), the role its
    # button in #welcome promises (bot_pings.py); nothing pinged it before
    # 12 Nov 2026. #staff-news, the staff side of #updates, pings it too, so staff who took the role hear of
    # a dev release the way everybody hears of a main one (Patrick, 15 Nov
    # 2026). Only staff see #staff-news, so only staff are pinged there.
    role = ping_role(getattr(ch, 'guild', None), UPDATES_PING_ROLE)
    attachment = _news_file(parts)
    try:
        msg = await ch.send(content=role.mention if role else None, embeds=_news_embeds(parts),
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


def _news_shows(embeds, parts):
    """Whether a posted message's embeds already show parts' title,
       description and pictures."""
    shown = [getattr(getattr(e, 'image', None), 'url', None) for e in embeds]
    return (embeds[0].title == parts['title'] and (embeds[0].description or '') == parts['description']
            and [url for url in shown if url] == [image['url'] for image in parts.get('images') or []])


async def _news_bring(channel, message_id, parts, said_once):
    """Makes the post message_id in channel show parts' title, description
       and pictures, keeping its footer and time, which say where and when it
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
    carried = bool(getattr(msg, 'attachments', None))
    if old is not None and not carried and not parts.get('full_notes') and _news_shows(msg.embeds, parts):
        return 'shown'
    if await _news_picture_waits(channel, parts, said_once):
        return None
    if old is not None:
        parts = dict(parts, footer=getattr(old.footer, 'text', None) or parts['footer'],
                     at=old.timestamp.timestamp() if old.timestamp else parts.get('at'))
    attachment = _news_file(parts)
    # The file goes with the notes it holds: a new one in its place, or none.
    files = {'attachments': [attachment] if attachment else []} if attachment or carried else {}
    try:
        await msg.edit(embeds=_news_embeds(parts), **files)
    except Exception as ex:
        log('news: could not bring the %s post to its edited notes: %s' % (channel, type(ex).__name__))
        return None
    finally:
        if attachment:
            attachment.close()
    return 'edited'


async def watch_release_news():
    await client.wait_until_ready()
    loop = asyncio.get_running_loop()
    state = _state_read(NEWS_SAID)
    if state is not None:
        try:
            _pending_server_news(state)
        except ValueError:
            state = None
    if state is None:
        log('news: %s will not read, so no release news is posted until it is '
            'fixed by hand (posting from empty would say old releases again)'
            % NEWS_SAID)
        return
    said_once = set()
    first = not os.path.exists(NEWS_SAID)
    known = {}
    edits_at = 0
    comparisons = {}

    async def box(tag, rides, commit):
        try:
            result = await loop.run_in_executor(None, box_builds, tag, rides, receipts, comparisons, commit)
            said_once.discard('box')
            return result
        except Exception as e:
            if 'box' not in said_once:
                log('news: cannot confirm a box run (%s), its changes wait' % pass_failure(e))
                said_once.add('box')
            return {}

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

    async def ranges(channel, doc):
        said = channel + '-range'
        try:
            history = await loop.run_in_executor(None, main_note if channel == 'main' else dev_history, doc)
        except Exception as e:
            if said not in said_once:
                log('news: %s (%s) awaits what its post says (%s)'
                    % (doc['tag'], channel, pass_failure(e)))
                said_once.add(said)
            return None
        said_once.discard(said)
        return history

    async def day(changes, staff):
        try:
            note = await loop.run_in_executor(None, join_day, changes, staff)
        except Exception as e:
            if 'day' not in said_once:
                log('news: the day\'s website and Discord changes wait (%s)' % pass_failure(e))
                said_once.add('day')
            return None
        said_once.discard('day')
        return note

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
                receipts = await loop.run_in_executor(None, box_receipts, DATA_DIR)
                done = await news_once(
                    state, docs, lambda c, p: _news_send(c, p, said_once),
                    lambda s: _state_write(NEWS_SAID, s), about=about, ranges=ranges, box=box, day=day)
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
                                None, release_notes, [r.get('source') or t for _c, t, r in check], edits_at)
                            said_once.discard('notes')
                        except Exception as e:
                            if 'notes' not in said_once:
                                log('news: GitHub could not say the Releases\' notes (%s); '
                                    'posts are compared with them next check' % pass_failure(e))
                                said_once.add('notes')
                    if notes:
                        brought = await news_edits(
                            state, notes, lambda c, m, p: _news_bring(c, m, p, said_once),
                            lambda s: _state_write(NEWS_SAID, s), now=edits_at, ranges=ranges)
                        for channel, tag, how in brought:
                            if how == 'edited':
                                log('news: %s brought to its Release\'s edited notes (%s)' % (tag, channel))
        except Exception as e:
            log('news: a pass failed: %s' % type(e).__name__)
        await asyncio.sleep(NEWS_EVERY)
