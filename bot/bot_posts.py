"""
Suggestions and public and Dev findings onto the board, and what became of
each one back on its post (#8125, #11278).

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import hashlib
import os
import re
import traceback
import urllib.error
import urllib.parse

import discord

from bot_base import DATA_DIR
from bot_core import _state_read, _state_write, as_typed, client, log
from bot_reports import report_say
from bot_testing import FINDINGS_NAME, _channel_named, _kind, _utc_stamp
from bot_github import (GITHUB_API, KNOWN_EVERY, _github_get, _github_rows,
    github_changed_since, github_comments, github_issue, github_token,
    known_repo_now, pass_failure)
from bot_problems import _issue_text, _issue_title, _issue_words, github_file
from bot_post_rules import github_say


# Until 6 Dec 2026 nothing read these two forums. The Report a problem panel
# in #test-findings filed its own form, but a post somebody wrote in either
# forum stayed there: all seven suggestions and all five findings on the
# board that day were copied there by hand, and not one post was told what
# became of it, though six of the suggestions had been built and closed the
# day before (#8125). So:
#
#   - Each new post in #suggestions becomes an issue labelled Suggestion, and
#     each new post in #test-findings one labelled Tester report. Both carry
#     triage, the mark that nobody on the team has read it yet, and the area
#     a forum tag of the post names (a tag called Launcher gives "area:
#     Launcher"); a post whose tags name no area gets one from its title, by
#     area-label.yml, as any issue does. The bot's own posts (the Report a
#     problem panel) are not filed.
#   - The post is answered with the issue it became, and again each time the
#     issue's outcome changes: closed as done, closed without the change,
#     closed as a duplicate, or opened again.
#   - Once every issue a post is on is closed and the post has been told,
#     the post goes to the forum's archive, so what stays up is what is still
#     being worked on (Patrick, 6 Dec 2026: "all of the ... suggestions,
#     test-findings, etc that are done need to be archived"). An answer
#     after that, an issue opened again, brings it back up, as any message
#     in an archived post does. KEPT_UP names the posts that stay up anyway.
#
# The board is public, so the issue holds what the post said and where it
# is (the forum and the post's title), never who wrote it, a Discord id or
# an email (docs/guide/the-board.md): ids and addresses typed in the post are
# left out of the copy. A discord.com link to the post is a run of Discord
# ids, so the issue names the post instead, and the post links the issue.
#
# forum-posts.json in the data folder is the record: post by post, the
# issues it is on and the outcome last said for each. It is written straight
# after every step, so a bot stopped at any point files nothing twice and
# says nothing twice once it is back:
#   - before an issue is asked for, the post is marked as being filed, with
#     a mark that goes in the issue's text. A start that finds a post marked
#     and no number looks for the mark among the issues of its label made
#     since, and takes the number from the one that holds it, so a stop
#     between GitHub's answer and the record's write is not a second issue.
#   - the answers come from the record and GitHub, not from memory, so a
#     post filed before a stop is answered after it.
#   - the board is read as one list of the issues changed since the last
#     pass (GitHub's calls are Patrick's, one list and not one call each);
#     an issue the record has said nothing about yet is read once on its
#     own.
#
# A post already on the board by hand before this began is in ON_THE_BOARD,
# by its forum and title, with the issues it is on: it is never filed again,
# and it is answered like any other.
POSTS_FILE = os.path.join(DATA_DIR, 'forum-posts.json')
SUGGESTIONS_NAME = os.environ.get('SUGGESTIONS_CHANNEL', 'suggestions').strip().lower()
DEV_FINDINGS_NAME = os.environ.get('DEV_FINDINGS_CHANNEL', '').strip().lower() or 'dev-test-findings'
SUGGESTION_LABEL = 'Suggestion'
FINDING_LABEL = 'Tester report'
TRIAGE_LABEL = 'triage'
# Already filed from the private forum. Match by receipt even if a post is
# renamed or someone reuses a playtest title. One post can cover several bugs.
DEV_ON_THE_BOARD = {
    '0f148447199c16d6': (6721, 11279),
    '42ba17e89955055a': (11280, 11282),
}
# One person's posts filed in an hour, as Report a problem takes from one
# person. A sixth waits on the forum until the hour allows it; it is never
# dropped.
POSTS_HOUR = 5
POSTS_EVERY = KNOWN_EVERY

# The posts the team put on the board by hand, read on 6 Dec 2026
# (inventory-2026-12-06.md in the project files): forum, title as the post
# has it, and the issues it became.
ON_THE_BOARD = {
    ('suggestions', 'tavern missing cooking'): (6893,),
    ('suggestions', 'prayers as tickets'): (7956,),
    ('suggestions', 'channel for discord and role to make connections'): (7952,),
    ('suggestions', 'food/beds'): (7953, 7954, 6712, 8129),
    ('suggestions', 'class imbalances'): (7955,),
    ('suggestions', 'starter items'): (7953,),
    ('suggestions', 'more character creation choices'): (8008, 8018),
    ('test-findings', 'discord links'): (7570, 7957),
    ('test-findings', 'kaltecs findings'): (7175, 7958, 7959, 7960),
}
# Posts that stay up when done: Kaltec's findings (Patrick, 6 Dec 2026:
# "don't archive Kaltecs Test-Findings tho even if done"). Found by title
# once, when the post is taken into the record; the record keeps it by the
# post from then on, so a rename does not lose it.
KEPT_UP = {('test-findings', 'kaltecs findings')}

# A Discord id is 17 to 20 digits standing alone. A full stop straight after
# it ends a sentence or a channel link and is not part of a number, so only a
# full stop with a digit beside it (a decimal) keeps the digits from being an
# id (#10975).
_ID = re.compile(r'(?<!\d)(?<!\d\.)\d{17,20}(?!\d)(?!\.\d)')
_EMAIL = re.compile(r'[\w.+-]+@[\w-]+(\.[\w-]+)+')


def _fold(text):
    return re.sub(r'\s+', ' ', str(text or '')).strip().casefold()


def board_key(forum, title):
    """A post's key in ON_THE_BOARD: its forum, and its title folded and
       without the marks people vary (Kaltec's, Kaltecs)."""
    return (str(forum or '').lower(), _fold(re.sub(r"[^\w/ ]", '', str(title or ''))))


def kept_private(text):
    """What somebody typed, with Discord ids and email addresses left out,
       for the public board."""
    text = _ID.sub('[a Discord id, left out]', str(text or ''))
    return _EMAIL.sub('[an email address, left out]', text)


def post_mark(thread_id):
    """The mark that ties an issue to its post: short, and never a Discord
       id, since the issue is public. Sixteen hex places hold no run of 17
       digits."""
    return hashlib.sha256(('thornswood-post:%d' % int(thread_id)).encode()).hexdigest()[:16]


def _mark_line(mark):
    return '<!-- thornswood post %s -->' % mark


def area_labels(tags, areas):
    """The area labels the post's forum tags name: a tag whose name is an
       area's, "Launcher" for "area: Launcher", case and spaces aside."""
    by = dict((_fold(a.split(':', 1)[1]), a) for a in areas if ':' in a)
    out = []
    for t in tags:
        a = by.get(_fold(t))
        if a and a not in out:
            out.append(a)
    return out


def post_labels(forum, label, tags, areas):
    labels = [label, TRIAGE_LABEL]
    if forum == DEV_FINDINGS_NAME:
        labels.append('Dev Findings')
    return labels + area_labels(tags, areas)


def dev_issue(title, mark, follow_up=False):
    """Dev thread names can contain player names and links. Only publish
       fixed topic words and an opaque receipt, including after closure."""
    topic = 'playtest'
    for words, subject in (
            ('character select|character choice', 'character selection'),
            ('character creation', 'character creation'),
            ('loading|load screen|login|joining', 'loading and joining'),
            ('inventory|pack|storage', 'inventory and storage'),
            ('launcher|installer|update', 'launcher and installation'),
            ('crash|freeze|hang', 'crashes and freezes'),
            ('lockpick|jail|door', 'doors and locks'),
            ('voice|chat|microphone', 'voice and chat')):
        if re.search(r'\b(?:' + words + r')', title, re.I):
            topic = subject
            break
    kind = 'follow-up' if follow_up else 'report'
    subject = 'Dev %s on %s (%s)' % (kind, topic, mark[:8])
    body = ('A tester reported a problem on Dev. Staff can find the original in Dev Test Findings '
            'by searching for this issue number in the reply. Add the steps and expected result '
            'here without player names, private links, files or logs.\n\n'
            'Done when: the problem is fixed, or the team has said on this issue why it stays.\n')
    return subject, body + (_carry_line(mark) if follow_up else _mark_line(mark))


def post_issue(forum, title, tags, text, files, mark):
    """(title, body) of the issue for a post."""
    if forum == DEV_FINDINGS_NAME:
        return dev_issue(title, mark)
    finding = forum != SUGGESTIONS_NAME
    tagged = (', tagged %s' % ', '.join(_issue_words(kept_private(t), 40) for t in tags)) if tags else ''
    head = ('Posted in Discord #%s as %s%s. The bot answers on that post when this issue '
            'closes.' % (forum, _issue_words(kept_private(title), 100), tagged))
    if finding:
        head += ' Read it, then give it its area and Main or Dev Findings, or close it.'
    said = _issue_text(kept_private(text), 3000) if str(text or '').strip() else 'nothing but what came with it'
    more = ('\n\nIt came with %d picture%s or file%s, on the post. %s'
            % (files, '' if files == 1 else 's', '' if files == 1 else 's', FILES_LINE)) if files else ''
    done = ('Done when: the problem is fixed, or the team has said on this issue why it stays.'
            if finding else
            'Done when: the team has built it, or has said on this issue why not.')
    body = '%s\n\n**What they said**\n%s%s\n\n%s\n%s' % (head, said, more, done, _mark_line(mark))
    return _issue_title(kept_private(title)), body


def outcome_of(issue):
    """What became of an issue, as the post is told it: closed:<reason>
       or open."""
    if str(issue.get('state')) == 'closed':
        reason = str(issue.get('state_reason') or 'completed')
        return 'closed:%s' % (reason if reason in ('completed', 'not_planned', 'duplicate', 'deleted')
                              else 'completed')
    return 'open'


# What a post is told of an issue GitHub no longer has (#10976).
DELETED = 'closed:deleted'

# How often a post's open issues not in the changed list are asked about by
# number: a deleted issue is in no list GitHub gives (#5197, #10976).
SWEEP_HOURS = 1


def issue_now(number, get=None):
    """The issue as GitHub has it now, or one that reads closed:deleted when
       GitHub has no issue #number any more (404 or 410). Any other failure
       raises."""
    try:
        return github_issue(number, get)
    except urllib.error.HTTPError as e:
        if e.code in (404, 410):
            return {'number': int(number), 'title': '', 'state': 'closed', 'state_reason': 'deleted'}
        raise


def issue_url(number):
    return 'https://github.com/%s/issues/%d' % (known_repo_now(), int(number))


def outcome_line(number, title, outcome, before):
    """One line of an answer: what became of issue number since before."""
    if outcome == DELETED:
        # No link: GitHub has nothing at it any more.
        return '#%d: taken off the board, so it is not worked on there.' % int(number)
    name = '#%d, %s' % (int(number), as_typed(title, 120) or 'this')
    link = '<%s>' % issue_url(number)
    if outcome == 'closed:completed':
        return ('%s: done. Changes reach the servers with a release, and #news says what '
                'each one carries. %s' % (name, link))
    if outcome == 'closed:not_planned':
        return '%s: closed without this change. Why is on the issue: %s' % (name, link)
    if outcome == 'closed:duplicate':
        return '%s: closed, because another issue already covers it; the issue says which. %s' % (name, link)
    if before and before != 'open':
        return '%s: back to open work on the board. %s' % (name, link)
    return ''


def answer_text(post, now):
    """The answer for a post from its record and each issue's outcome now,
       {number: (title, outcome)}: what the post has not been told. '' when
       there is nothing new."""
    lines = []
    said = post.get('issues') or {}
    if not post.get('told'):
        nums = sorted(int(n) for n in said)
        lines.append('This is on the board for the team as %s.' % ', '.join(
            '#%d <%s>' % (n, issue_url(n)) for n in nums))
    for n in sorted(said, key=int):
        title, outcome = now.get(int(n), ('', said[n] or 'open'))
        before = said[n]
        if outcome == before or (outcome == 'open' and not before):
            continue
        line = outcome_line(int(n), title, outcome, before)
        if line:
            lines.append(line)
    if not lines:
        return ''
    if not post.get('told') and any(not now.get(int(n), ('', 'open'))[1].startswith('closed:')
                                    for n in said):
        lines.append('What becomes of it is said here: done, planned, or turned down.')
    return '\n'.join(lines)[:1900]


def _hour_ago(stamp, hours=1):
    t = datetime.datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%SZ')
    return (t - datetime.timedelta(hours=hours)).strftime('%Y-%m-%dT%H:%M:%SZ')


def github_area_labels(get=None):
    """Every area: label on the board, read once a pass (one call a page)."""
    get = get or _github_get
    out, page = [], 1
    while True:
        url = '%s/repos/%s/labels?per_page=100&page=%d' % (GITHUB_API, known_repo_now(get), page)
        rows = _github_rows(get(url), url)
        out += [str(r.get('name')) for r in rows
                if isinstance(r, dict) and str(r.get('name') or '').startswith('area: ')]
        if len(rows) < 100:
            return out
        page += 1


def github_marked(label, since, mark, get=None, line=None):
    """The number of the issue labelled label, changed at or after since,
       whose text holds mark's line (a post's, unless line is given), or
       None."""
    get = get or _github_get
    page = 1
    line = line or _mark_line(mark)
    while True:
        url = ('%s/repos/%s/issues?state=all&per_page=100&page=%d&labels=%s&since=%s'
               % (GITHUB_API, known_repo_now(get), page, urllib.parse.quote(label),
                  urllib.parse.quote(since)))
        rows = _github_rows(get(url), url)
        for r in rows:
            if isinstance(r, dict) and 'pull_request' not in r and line in str(r.get('body') or ''):
                return int(r['number'])
        if len(rows) < 100:
            return None
        page += 1


async def _forum_posts(forum):
    """Every post in the forum, open and closed, oldest first."""
    got = {}
    for th in list(getattr(forum, 'threads', None) or []):
        got[th.id] = th
    archived = getattr(forum, 'archived_threads', None)
    if archived is not None:
        async for th in archived(limit=None):
            got.setdefault(th.id, th)
    return [got[k] for k in sorted(got)]


def _tag_names(th):
    return [str(getattr(t, 'name', '') or '') for t in (getattr(th, 'applied_tags', None) or [])
            if str(getattr(t, 'name', '') or '').strip()]


class Said(object):
    """What this process has said once, so a cause that stays is said once
       and not every pass."""

    def __init__(self):
        self.lines = set()

    async def once(self, key, text, staff=True, say=None):
        if key in self.lines:
            return
        self.lines.add(key)
        log('posts: ' + text)
        if staff:
            try:
                await (say or report_say)(text)
            except Exception as e:
                log('posts: the staff channel did not take that (%s)' % type(e).__name__)


async def file_posts(forums, rec, me_id, *, file=None, get=None, save=None, areas=None,
                     said=None, now=None):
    """
    Files each post in forums, [(forum, label)], that the record does not
    hold, oldest first. Returns the numbers filed this pass.
    """
    file = file or github_file
    save = save or (lambda r: _state_write(POSTS_FILE, r))
    said = said or Said()
    now = now or _utc_stamp()
    loop = asyncio.get_running_loop()
    posts = rec.setdefault('posts', {})
    filed = []
    for forum, label in forums:
        name = str(getattr(forum, 'name', '') or '').lower()
        for th in await _forum_posts(forum):
            key = str(th.id)
            if getattr(th, 'owner_id', None) == me_id:
                continue
            p = posts.get(key)
            if p is not None and (p.get('issues') or p.get('gone') or p.get('bot')):
                continue
            title = str(getattr(th, 'name', '') or '')
            mark = post_mark(th.id)
            if p is None:
                on = (DEV_ON_THE_BOARD.get(mark) if name == DEV_FINDINGS_NAME
                      else ON_THE_BOARD.get(board_key(name, title)))
                if on:
                    posts[key] = {'forum': name, 'title': title, 'told': False,
                                  'issues': dict((str(n), '') for n in on)}
                    if board_key(name, title) in KEPT_UP:
                        posts[key]['keep'] = True
                    await loop.run_in_executor(None, save, rec)
                    log('posts: #%s "%s" was on the board by hand as %s'
                        % (name, title, ', '.join('#%d' % n for n in on)))
                    continue
            if p is not None and p.get('filing'):
                # Marked and no number: a stop came between the ask and the
                # record. The issue, if GitHub made it, holds the mark.
                number = await loop.run_in_executor(
                    None, github_marked, label, _hour_ago(p['filing']), mark, get)
                if number is not None:
                    p.pop('filing', None)
                    p['issues'] = {str(number): ''}
                    await loop.run_in_executor(None, save, rec)
                    log('posts: #%s "%s" had been filed as #%d before a stop' % (name, title, number))
                    filed.append(number)
                    continue
            try:
                first = await th.fetch_message(th.id)
            except discord.NotFound:
                posts[key] = {'forum': name, 'title': title, 'gone': True}
                await loop.run_in_executor(None, save, rec)
                log('posts: #%s "%s" has no first message any more, so it is not filed' % (name, title))
                continue
            except discord.HTTPException as e:
                await said.once('read:%s:%s' % (key, getattr(e, 'code', '?')),
                                'Discord would not give the bot "%s" in #%s to read: %s (code %s). '
                                'It is filed once Discord does.' % (as_typed(title, 100), name,
                                                                   getattr(e, 'status', '?'),
                                                                   getattr(e, 'code', '?')))
                continue
            author = getattr(first, 'author', None)
            if getattr(author, 'bot', False):
                posts[key] = {'forum': name, 'title': title, 'bot': True}
                await loop.run_in_executor(None, save, rec)
                continue
            text = str(getattr(first, 'content', '') or '')
            files = len(getattr(first, 'attachments', None) or [])
            if not text.strip() and not files and not (getattr(first, 'stickers', None) or []):
                # Discord gives no post without words or a file, so empty
                # here is Discord holding the words back from the bot.
                await said.once('content', 'Discord gives the bot the words of posts in #%s as '
                                'empty, so they are not filed on the board. The bot needs '
                                'Message Content Intent, on its Bot page at '
                                'discord.com/developers. They are filed once Discord gives the '
                                'words.' % name)
                return filed
            who = str(getattr(author, 'id', '') or '')
            recent = [q for q in posts.values() if q.get('author') == who and q.get('at', '') > _hour_ago(now)]
            if who and len(recent) >= POSTS_HOUR:
                await said.once('hour:' + who + ':' + now[:13], 'one person has %d posts filed in '
                                'the last hour, so "%s" in #%s waits for the next hour'
                                % (POSTS_HOUR, title, name), staff=False)
                continue
            if areas is None:
                areas = await loop.run_in_executor(None, github_area_labels, get)
            tags = _tag_names(th)
            labels = post_labels(name, label, tags, areas)
            ititle, body = post_issue(name, title, tags, text, files, mark)
            posts[key] = {'forum': name, 'title': title, 'author': who, 'at': now,
                          'filing': now, 'told': False, 'issues': {},
                          'first': first_sig(text, files)}
            await loop.run_in_executor(None, save, rec)
            try:
                number = await loop.run_in_executor(None, file, ititle, body, labels)
            except Exception as e:
                why = pass_failure(e) + ('' if isinstance(e, urllib.error.HTTPError) else ': ' + str(e)[:200])
                await said.once('file:' + why, 'a post in #%s could not be filed on the board: '
                                'GitHub said %s. It is filed as soon as GitHub takes it.'
                                % (name, as_typed(why, 300)))
                return filed
            p = posts[key]
            p.pop('filing', None)
            p['issues'] = {str(number): ''}
            await loop.run_in_executor(None, save, rec)
            log('posts: #%s "%s" filed as #%d' % (name, title, number))
            filed.append(number)
    return filed


# Until 13 Dec 2026 the bot filed a post's first message as it read it in
# the first pass after the post went up, and nothing after: what came later
# never reached the board. A tester's playtest post grows that way, item by
# item, in more messages and in edits of the first one: "Main Playtest #12
# (12-13)" was filed a minute after it went up with its first item only, and
# the rest stayed in Discord. So each pass, for each filed post still up:
#
#   - every message after the first that the record has not carried, from a
#     person (not the bot), goes onto the post's issue as a comment, as typed,
#     with ids and emails left out and without who wrote it, oldest first;
#   - the first message, when its words are no longer what the issue holds,
#     goes on the issue as it reads now;
#   - the issue is the post's lowest one still open. When all of them are
#     closed, what came later is new work, so it is filed as an issue of its
#     own on the post, and the post is answered with it like any other.
#
# carried in the record is the last message put on the board, and first a
# hash of the first message's words as the board last had them. A comment
# carries a mark made from its last message, and the record says what is
# being carried before GitHub is asked, so a stop between GitHub's answer and
# the record's write is found by the mark and not said twice. A post the team
# put on the board by hand (ON_THE_BOARD) is carried from the pass this began.
# The pictures and files on a post. GitHub takes no file through its API,
# and a Discord link to one is a run of Discord ids that stops working within
# a day, so until 13 Dec 2026 Patrick copied each screenshot out of Discord
# by hand for a thread to see ("make it so the bot can pull files and images
# so I dont have to copy and paste them"). The bot now keeps a copy of each
# file on every message of a post it has filed, up to the last one carried
# (keep_posts, each pass after the carry), in its data folder on the box,
# post-files\<issue>\<mark>-<n>-<name>, where the mark is the message's (a
# hash, never its id). Read-PostFiles.ps1, a gate verb that only reads, brings
# an issue's files down to whoever asks (Box-Run.ps1), so a cloud thread sees
# them with no copy anywhere public.
POST_FILES = os.path.join(DATA_DIR, 'post-files')
FILE_MOST = 25 * 1024 * 1024     # Discord's own upload limit without Nitro
FILES_LINE = ("The bot keeps a copy of each on the box; `pwsh scripts/vps/Box-Run.ps1 -Line "
              "'Read-PostFiles -Issue <this issue>'` brings them down.")


def file_name(mark, k, name):
    """The kept file's name: the message's mark, its place on the message,
       and the name it was sent with in letters, digits, dots, hyphens and
       underscores only, so no name from outside becomes a path."""
    safe = re.sub(r'[^A-Za-z0-9._-]', '_', str(name or '')).lstrip('.')[-80:] or 'file'
    return '%s-%d-%s' % (mark, int(k), safe)


async def keep_files(number, message, said=None, folder=None):
    """
    Keeps a copy of each file on message under post-files/<number>.
    Returns how many it holds, or None when Discord or the disk refused one
    (said once; the caller tries again on a later pass). A file over
    FILE_MOST is left on the post and said in its place.
    """
    folder = os.path.join(folder or POST_FILES, str(int(number)))
    mark = carry_mark(message.id)
    held = 0
    for k, att in enumerate(list(getattr(message, 'attachments', None) or []), 1):
        path = os.path.join(folder, file_name(mark, k, getattr(att, 'filename', '')))
        size = int(getattr(att, 'size', 0) or 0)
        try:
            if os.path.isfile(path) and os.path.getsize(path) == size:
                held += 1
                continue
            os.makedirs(folder, exist_ok=True)
            if size > FILE_MOST:
                with open(path + '.too-big.txt', 'w', encoding='utf-8') as f:
                    f.write('%d bytes, over the %d the bot keeps: it is on the post only.\n'
                            % (size, FILE_MOST))
                continue
            data = await att.read()
            tmp = path + '.part'
            with open(tmp, 'wb') as f:
                f.write(data)
            os.replace(tmp, path)
            held += 1
        except (discord.HTTPException, OSError) as e:
            if said is not None:
                await said.once('keep:%s' % type(e).__name__,
                                'a file on a post for #%d could not be kept on the box (%s: %s). '
                                'It is tried again on the next pass.'
                                % (int(number), type(e).__name__, as_typed(str(e), 200)))
            return None
    if held:
        log('posts: %d file%s kept for #%d' % (held, '' if held == 1 else 's', int(number)))
    return held


CARRY_ROOM = 60000          # GitHub takes 65536 characters a comment
MESSAGE_ROOM = 4000         # Discord's longest message
_DISCORD_EPOCH_MS = 1420070400000
_CARRY_LINE = re.compile(r'<!-- thornswood message ([0-9a-f]{16}) -->')


def carried_marks(numbers, get=None):
    """{mark: issue} for every carry the issues hold: the mark ends each
       carried comment, and the body of an issue filed for what came later,
       and names the last message that comment carried."""
    out = {}
    for n in numbers:
        row = github_issue(n, get)
        bodies = [str(row.get('body') or '')] if isinstance(row, dict) else []
        bodies += [str(r.get('body') or '') for r in github_comments(n, get)]
        for b in bodies:
            for mark in _CARRY_LINE.findall(b):
                out[mark] = int(n)
    return out


def note_run(p, upto, number):
    """Records a carry: the last message it carried and the issue it went
       onto (carried_to, which keep_posts reads). runs_from is the last
       message carried before the first run the record holds, so every
       message after it is in a run of carried_to (#9624)."""
    if 'runs_from' not in p:
        p['runs_from'] = int(p.get('carried') or 0)
    p['carried'] = upto
    p.setdefault('carried_to', []).append([upto, number])


def first_sig(text, files):
    """A short hash of a first message's words and file count, as the board
       holds them, so an edit shows as a change."""
    return hashlib.sha256(('%s\n%d' % (_issue_text(kept_private(text), MESSAGE_ROOM), int(files or 0)))
                          .encode('utf-8')).hexdigest()[:16]


def carry_mark(message_id):
    """The mark that ties a comment to the last message it carried: never a
       Discord id, since the issue is public."""
    return hashlib.sha256(('thornswood-message:%d' % int(message_id)).encode()).hexdigest()[:16]


def _carry_line(mark):
    return '<!-- thornswood message %s -->' % mark


def snowflake_at(stamp):
    """A Discord id for the time stamp, %Y-%m-%dT%H:%M:%SZ: the messages after
       it have larger ids."""
    t = datetime.datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=datetime.timezone.utc)
    return (int(t.timestamp() * 1000) - _DISCORD_EPOCH_MS) << 22


def filed_words(body):
    """What an issue filed from a post holds of its first message: the block
       under What they said, or None."""
    m = re.search(r'\*\*What they said\*\*\n(<pre>.*?</pre>)', str(body or ''), re.S)
    return m.group(1) if m else None


def carry_part(kind, text, files):
    """One message's part of a carried comment."""
    said = _issue_text(kept_private(text), MESSAGE_ROOM) if str(text or '').strip() else 'nothing but what came with it'
    more = ('\nIt came with %d picture%s or file%s, on the post. %s'
            % (files, '' if files == 1 else 's', '' if files == 1 else 's', FILES_LINE)) if files else ''
    head = ('**The first message, edited since it was filed, now reads**' if kind == 'first'
            else '**A later message**')
    return '%s\n%s%s' % (head, said, more)


def carry_comment(forum, title, parts, mark):
    """The comment that carries parts of a post onto its issue."""
    if forum == DEV_FINDINGS_NAME:
        return ('The tester discussion in Dev Test Findings has an update. Staff can find it '
                'by searching for this issue number in the reply.\n' + _carry_line(mark))
    return ('More on the Discord post %s in #%s since it was filed, each message as typed, '
            'oldest first. Each problem in it is fixed here, or filed as its own issue and '
            'named here.\n\n%s\n%s' % (_issue_words(kept_private(title), 100), forum,
                                         '\n\n'.join(parts), _carry_line(mark)))


def carry_issue(forum, title, tags, parts, mark):
    """(title, body) of the issue for what came later on a post whose issues
       are all closed."""
    if forum == DEV_FINDINGS_NAME:
        return dev_issue(title, mark, follow_up=True)
    finding = forum != SUGGESTIONS_NAME
    tagged = (', tagged %s' % ', '.join(_issue_words(kept_private(t), 40) for t in tags)) if tags else ''
    head = ('More on the Discord post %s in #%s%s, after every issue it was on had closed. The bot '
            'answers on that post when this issue closes.'
            % (_issue_words(kept_private(title), 100), forum, tagged))
    if finding:
        head += ' Read it, then give it its area and Main or Dev Findings, or close it.'
    done = ('Done when: the problem is fixed, or the team has said on this issue why it stays.'
            if finding else 'Done when: the team has built it, or has said on this issue why not.')
    return (_issue_title(kept_private(title) + ', more on the post'),
            '%s\n\n%s\n\n%s\n%s' % (head, '\n\n'.join(parts), done, _carry_line(mark)))


def _carry_runs(parts, room=CARRY_ROOM):
    """parts, [(last_id, part, message)], as runs whose comments fit
       GitHub's limit."""
    out, run, size = [], [], 0
    for last, part, m in parts:
        if run and size + len(part) + 2 > room:
            out.append(run)
            run, size = [], 0
        run.append((last, part, m))
        size += len(part) + 2
    if run:
        out.append(run)
    return out


async def carry_posts(forums, rec, me_id, *, file=None, comment=None, get=None, save=None,
                      said=None, now=None):
    """
    Carries onto the board what came on each filed post after it was filed:
    later messages, and an edited first message. Returns the issue numbers
    carried onto (a new issue's too).
    """
    file = file or github_file
    comment = comment or github_say
    save = save or (lambda r: _state_write(POSTS_FILE, r))
    said = said or Said()
    now = now or _utc_stamp()
    loop = asyncio.get_running_loop()
    posts = rec.setdefault('posts', {})
    out = []
    areas = None
    for forum, label in forums:
        name = str(getattr(forum, 'name', '') or '').lower()
        for th in sorted(list(getattr(forum, 'threads', None) or []), key=lambda t: t.id):
            key = str(th.id)
            p = posts.get(key)
            if (p is None or not p.get('issues') or p.get('gone') or p.get('bot')
                    or p.get('filing') or getattr(th, 'archived', False)):
                continue
            title = str(getattr(th, 'name', '') or p.get('title') or '')
            # Retain the original privacy boundary if Discord moves a thread.
            source = DEV_FINDINGS_NAME if p.get('forum') == DEV_FINDINGS_NAME else name
            if 'carried' not in p:
                # Filed by the bot: everything after its first message is
                # new to the board. Put there by hand: from now.
                p['carried'] = int(th.id) if p.get('at') else snowflake_at(now)
                await loop.run_in_executor(None, save, rec)
            c = p.get('carrying')
            if c:
                # A stop came between the ask and the record: the comment, if
                # GitHub made it, holds the mark.
                if c.get('new'):
                    number = await loop.run_in_executor(
                        None, github_marked, label, _hour_ago(c['at']), c['mark'], get,
                        _carry_line(c['mark']))
                    if number is not None:
                        p['issues'][str(number)] = ''
                        p['told'] = False
                else:
                    rows = await loop.run_in_executor(None, github_comments, int(c['to']), get)
                    number = int(c['to']) if any(_carry_line(c['mark']) in str(r.get('body') or '')
                                                 for r in rows) else None
                if number is not None:
                    note_run(p, c['upto'], number)
                    if c.get('first'):
                        p['first'] = c['first']
                    out.append(number)
                p.pop('carrying', None)
                await loop.run_in_executor(None, save, rec)
            parts = []
            try:
                first = await th.fetch_message(th.id)
            except discord.NotFound:
                first = None
            except discord.HTTPException as e:
                await said.once('carry-read:%s:%s' % (key, getattr(e, 'code', '?')),
                                'Discord would not give the bot "%s" in #%s to read again: %s (code %s). '
                                'What came after it was filed goes on the board once Discord does.'
                                % (as_typed(title, 100), name, getattr(e, 'status', '?'),
                                   getattr(e, 'code', '?')))
                continue
            sig = None
            if first is not None:
                ftext = str(getattr(first, 'content', '') or '')
                ffiles = len(getattr(first, 'attachments', None) or [])
                sig = first_sig(ftext, ffiles)
                if 'first' not in p:
                    # Filed before the record kept the hash: the issue holds
                    # the words as they were filed.
                    before = None
                    if p.get('at'):
                        n0 = min(int(n) for n in p['issues'])
                        row = await loop.run_in_executor(None, github_issue, n0, get)
                        before = filed_words((row or {}).get('body')) if isinstance(row, dict) else None
                    if before is None or before == _issue_text(kept_private(ftext), 3000):
                        p['first'] = sig
                        await loop.run_in_executor(None, save, rec)
                if p.get('first') != sig and (ftext.strip() or ffiles):
                    parts.append((p['carried'], carry_part('first', ftext, ffiles), None))
            last = int(p['carried'])
            try:
                async for m in th.history(limit=None, after=discord.Object(id=last), oldest_first=True):
                    mid = int(m.id)
                    if mid <= last or mid == int(th.id):
                        continue
                    author = getattr(m, 'author', None)
                    text = str(getattr(m, 'content', '') or '')
                    files = len(getattr(m, 'attachments', None) or [])
                    if (getattr(author, 'bot', False) or getattr(author, 'id', None) == me_id
                            or (not text.strip() and not files)):
                        # Not a person's words, but past it all the same.
                        parts.append((mid, None, None))
                        continue
                    parts.append((mid, carry_part('later', text, files), None))
            except discord.HTTPException as e:
                await said.once('carry-history:%s:%s' % (key, getattr(e, 'code', '?')),
                                'Discord would not give the bot the messages of "%s" in #%s: %s (code %s). '
                                'They go on the board once Discord does.'
                                % (as_typed(title, 100), name, getattr(e, 'status', '?'),
                                   getattr(e, 'code', '?')))
                continue
            words = [(i, t, m) for i, t, m in parts if t]
            if not words:
                upto = max([i for i, _, _ in parts] + [last])
                if upto != last or (sig and p.get('first') != sig):
                    p['carried'] = upto
                    if sig:
                        p['first'] = sig
                    await loop.run_in_executor(None, save, rec)
                continue
            tail = max([i for i, _, _ in parts] + [last])
            runs = _carry_runs(words)
            for k, run in enumerate(runs):
                upto = tail if k == len(runs) - 1 else run[-1][0]
                mark = carry_mark(upto)
                body_parts = [t for _, t, _ in run]
                open_ = sorted(int(n) for n, v in p['issues'].items() if not str(v).startswith('closed:'))
                c = {'mark': mark, 'upto': upto, 'at': now, 'first': sig}
                if open_:
                    c['to'] = open_[0]
                else:
                    c['new'] = True
                p['carrying'] = c
                await loop.run_in_executor(None, save, rec)
                try:
                    if open_:
                        await loop.run_in_executor(None, comment, open_[0],
                                                   carry_comment(source, title, body_parts, mark))
                        number = open_[0]
                    else:
                        if areas is None:
                            areas = await loop.run_in_executor(None, github_area_labels, get)
                        labels = post_labels(source, label, _tag_names(th), areas)
                        ititle, body = carry_issue(source, title, _tag_names(th), body_parts, mark)
                        number = await loop.run_in_executor(None, file, ititle, body, labels)
                        p['issues'][str(number)] = ''
                        p['told'] = False
                except Exception as e:
                    why = pass_failure(e) + ('' if isinstance(e, urllib.error.HTTPError) else ': ' + str(e)[:200])
                    await said.once('carry:' + why, 'what came later on a post in #%s could not go on '
                                    'the board: GitHub said %s. It goes on as soon as GitHub takes it.'
                                    % (name, as_typed(why, 300)))
                    return out
                p.pop('carrying', None)
                note_run(p, upto, number)
                if sig:
                    p['first'] = sig
                await loop.run_in_executor(None, save, rec)
                log('posts: #%s "%s": %d message%s carried onto #%d'
                    % (name, title, len(run), '' if len(run) == 1 else 's', number))
                out.append(number)
    return out


async def keep_posts(forums, rec, me_id, *, save=None, said=None, get=None):
    """
    Keeps the files on every message of each filed post, up to the last one
    carried (#8937). Keeping trails carrying on its own mark, kept_to, so a
    message carried before the bot kept files, or one whose file Discord or
    the disk refused, is kept on a later pass. Returns the posts that kept a
    file this pass.

    Every post the record holds for the forum is kept, read by its id when
    it is not among the forum's live posts (#9624): Discord archives a quiet
    post, and the bot archives one once its issues close, and either was
    never kept while keeping read only the live list. A post with nothing
    new to keep is not read at all.

    A message's files go under the issue its words went onto (#9624):
      - the first message's under the issue the post was filed as;
      - after runs_from, under the issue of the run that carried it
        (carried_to);
      - before it, on a post with one issue, under that issue;
      - before it, on a post with more than one issue, under the issue whose
        comment holds the mark of the last message of its run, read from
        GitHub once for that post (carried_marks). A carry that went onto a
        new issue because every issue of the post had closed went there,
        not to the first issue.
    """
    save = save or (lambda r: _state_write(POSTS_FILE, r))
    said = said or Said()
    loop = asyncio.get_running_loop()
    posts = rec.setdefault('posts', {})
    out = []
    for forum, _label in forums:
        name = str(getattr(forum, 'name', '') or '').lower()
        live = dict((int(t.id), t) for t in (getattr(forum, 'threads', None) or []))
        for key, p in sorted(posts.items(), key=lambda kv: int(kv[0])):
            if (str(p.get('forum') or '').lower() != name or not p.get('issues')
                    or p.get('gone') or p.get('bot') or p.get('filing') or p.get('carrying')
                    or 'carried' not in p):
                continue
            upto = int(p['carried'])
            start = int(p.get('kept_to') or 0)
            if start >= upto and p.get('first_kept') == p.get('first'):
                continue
            issues = sorted(int(n) for n in p['issues'])
            low = issues[0]
            runs = sorted([int(u), int(n)] for u, n in (p.get('carried_to') or []))
            since = p.get('runs_from')
            marks = None
            held = 0
            try:
                th = live.get(int(key))
                if th is None:
                    try:
                        th = await forum.guild.fetch_channel(int(key))
                    except discord.NotFound:
                        # The post is gone, and its files with it.
                        p['kept_to'] = upto
                        p['first_kept'] = p.get('first')
                        p.pop('carried_to', None)
                        await loop.run_in_executor(None, save, rec)
                        continue
                if start < int(th.id) or p.get('first_kept') != p.get('first'):
                    try:
                        first = await th.fetch_message(th.id)
                    except discord.NotFound:
                        first = None
                    if first is not None and getattr(first, 'attachments', None):
                        got = await keep_files(low, first, said)
                        if got is None:
                            continue
                        held += got
                    p['first_kept'] = p.get('first')
                    p['kept_to'] = start = max(start, int(th.id))
                    await loop.run_in_executor(None, save, rec)
                done = start
                stopped = False
                waiting = []        # a person's messages whose run has not ended yet
                if start < upto:
                    async for m in th.history(limit=None, after=discord.Object(id=start), oldest_first=True):
                        mid = int(m.id)
                        if mid > upto:
                            break
                        author = getattr(m, 'author', None)
                        has = (getattr(m, 'attachments', None) and not getattr(author, 'bot', False)
                               and getattr(author, 'id', None) != me_id)
                        if since is not None and mid > int(since):
                            number = next((n for u, n in runs if mid <= u), low)
                        elif len(issues) == 1:
                            number = low
                        else:
                            # Carried before the record held its runs: the
                            # run ends at the message whose mark its comment
                            # holds.
                            if has:
                                waiting.append(m)
                            end = next((n for u, n in runs if u == mid), None)
                            if end is None and waiting:
                                if marks is None:
                                    marks = await loop.run_in_executor(None, carried_marks, issues, get)
                                end = marks.get(carry_mark(mid))
                            if end is not None:
                                for w in waiting:
                                    got = await keep_files(end, w, said)
                                    if got is None:
                                        stopped = True
                                        break
                                    held += got
                                if stopped:
                                    break
                                waiting = []
                            if not waiting:
                                done = mid
                            continue
                        if has:
                            got = await keep_files(number, m, said)
                            if got is None:
                                # Discord or the disk refused: from here on the next pass.
                                stopped = True
                                break
                            held += got
                        done = mid
                if waiting and not stopped:
                    # No comment holds the mark that ends their run (GitHub
                    # lost it, or it was never carried with one): the first
                    # issue, as before runs were recorded.
                    for w in waiting:
                        got = await keep_files(low, w, said)
                        if got is None:
                            stopped = True
                            break
                        held += got
                if not stopped:
                    done = upto
            except (discord.HTTPException, OSError, ValueError, RuntimeError) as e:
                await said.once('keep-read:%s:%s' % (key, getattr(e, 'code', type(e).__name__)),
                                'Discord or GitHub would not give the bot what it needs to keep the '
                                'files of "%s": %s. They are kept once it does.'
                                % (as_typed(str(p.get('title') or ''), 100), as_typed(str(e), 200)))
                continue
            if done != int(p.get('kept_to') or 0):
                p['kept_to'] = done
                p['carried_to'] = [[u, n] for u, n in runs if u > done]
                if not p['carried_to']:
                    p.pop('carried_to')
                await loop.run_in_executor(None, save, rec)
            if held:
                out.append(key)
    return out


async def answer_posts(guild, rec, *, get=None, save=None, said=None, now=None):
    """
    Says on each post what has become of its issues since it was last told.
    Reads the board as one list of what changed since the last pass, and an
    issue the record has said nothing about on its own. Returns the posts
    answered.
    """
    get = get or _github_get
    save = save or (lambda r: _state_write(POSTS_FILE, r))
    said = said or Said()
    loop = asyncio.get_running_loop()
    start = now or _utc_stamp()
    await loop.run_in_executor(None, known_repo_now, get)   # for the links
    posts = rec.setdefault('posts', {})
    since = rec.get('since')
    changed = {}
    if since:
        changed = await loop.run_in_executor(None, github_changed_since, since, get)
    answered = []
    # Once an hour an open issue the changed list left out is asked about by
    # number, since a deleted one is in no list (#10976).
    sweep = (rec.get('swept') or '') <= _hour_ago(start, SWEEP_HOURS)
    for key, post in sorted(posts.items(), key=lambda kv: int(kv[0])):
        issues = post.get('issues') or {}
        if not issues or post.get('gone'):
            continue
        state = {}
        for n, before in issues.items():
            row = changed.get(int(n))
            # Read on its own: an issue nothing has been said of yet, and the
            # issues of a post Discord refused an answer on, whose change the
            # list since then no longer holds.
            # A deleted one reads as closed:deleted (#10976).
            if row is None and (not before or post.get('unsaid') or (sweep and before == 'open')):
                row = await loop.run_in_executor(None, issue_now, int(n), get)
            if isinstance(row, dict):
                state[int(n)] = (str(row.get('title') or ''), outcome_of(row))
        text = answer_text(post, state)
        th = None
        if text:
            th = await _post_thread(guild, key, post, rec, save, loop)
            if th is None:
                continue
            try:
                await th.send(text, allowed_mentions=discord.AllowedMentions.none(), suppress_embeds=True)
            except discord.HTTPException as e:
                await said.once('send:%s:%s' % (key, getattr(e, 'code', '?')),
                                'Discord refused the answer on "%s" in #%s: %s %s (code %s). It is '
                                'said once Discord takes it.' % (as_typed(post.get('title'), 100),
                                                                post.get('forum'), getattr(e, 'status', '?'),
                                                                as_typed(getattr(e, 'text', '') or str(e), 200),
                                                                getattr(e, 'code', '?')))
                if not post.get('unsaid'):
                    post['unsaid'] = True
                    await loop.run_in_executor(None, save, rec)
                continue
            post['told'] = True
            post.pop('unsaid', None)
            # A message in an archived post opens it again.
            post.pop('archived', None)
            for n in issues:
                if int(n) in state:
                    issues[n] = state[int(n)][1]
                elif not issues[n]:
                    issues[n] = 'open'
            await loop.run_in_executor(None, save, rec)
            answered.append(int(key))
        # Done: every issue it is on closed, and the post told so. It goes
        # to the forum's archive, so the open list is what is still being
        # worked on (Patrick, 6 Dec 2026), unless it is a post kept up.
        if (post.get('told') and not post.get('keep') and not post.get('archived')
                and all(str(v).startswith('closed:') for v in issues.values())):
            th = th or await _post_thread(guild, key, post, rec, save, loop)
            if th is None:
                continue
            try:
                if not getattr(th, 'archived', False):
                    await th.edit(archived=True)
            except discord.HTTPException as e:
                await said.once('archive:%s:%s' % (key, getattr(e, 'code', '?')),
                                'Discord refused to archive the done post "%s" in #%s: %s (code %s). '
                                'It is archived once Discord takes it.'
                                % (as_typed(post.get('title'), 100), post.get('forum'),
                                   getattr(e, 'status', '?'), getattr(e, 'code', '?')))
                continue
            post['archived'] = True
            await loop.run_in_executor(None, save, rec)
            log('posts: #%s "%s" is done, so it is archived' % (post.get('forum'), post.get('title')))
    rec['since'] = start
    if sweep:
        rec['swept'] = start
    await loop.run_in_executor(None, save, rec)
    return answered


async def _post_thread(guild, key, post, rec, save, loop):
    """The post's thread, or None when it is gone (recorded so)."""
    try:
        return guild.get_thread(int(key)) or await guild.fetch_channel(int(key))
    except discord.NotFound:
        post['gone'] = True
        await loop.run_in_executor(None, save, rec)
        log('posts: #%s "%s" is gone, so it is not answered' % (post.get('forum'), post.get('title')))
        return None


def posts_forums(guild):
    """Watch each configured forum once, including the private Dev forum."""
    out = []
    for name, label in {SUGGESTIONS_NAME: SUGGESTION_LABEL, FINDINGS_NAME: FINDING_LABEL,
                        DEV_FINDINGS_NAME: FINDING_LABEL}.items():
        ch = _channel_named(guild, name, ('forum',))
        if ch is not None and _kind(ch) == 'forum':
            out.append((ch, label))
    return out


async def watch_posts():
    """Files the posts in all watched forums and answers them
       with their outcome (#8125)."""
    await client.wait_until_ready()
    said = Said()
    rec = None
    while not client.is_closed():
        try:
            if not github_token():
                await said.once('token', 'no GitHub token, so suggestions and test findings '
                                'from Main and Dev are not filed on the board')
            else:
                if rec is None:
                    rec = await asyncio.get_running_loop().run_in_executor(None, _state_read, POSTS_FILE)
                if rec is None:
                    # Not read is not empty: empty would file every post again.
                    await said.once('record', '%s will not read, so suggestions and test findings are '
                                    'neither filed nor answered until it does. Mend it by hand '
                                    'rather than deleting it.' % POSTS_FILE)
                else:
                    for g in client.guilds:
                        forums = posts_forums(g)
                        if not forums:
                            continue
                        me = getattr(client.user, 'id', None)
                        await file_posts(forums, rec, me, said=said)
                        await carry_posts(forums, rec, me, said=said)
                        await keep_posts(forums, rec, me, said=said)
                        await answer_posts(g, rec, said=said)
        except Exception as e:
            log('posts: the pass failed (%s), carrying on:\n' % pass_failure(e) + traceback.format_exc())
        await asyncio.sleep(POSTS_EVERY)
