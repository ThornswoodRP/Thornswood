"""
A tester's pass or fail mark on a test task post, written on its issue
(#8126).

Part of the bot: bot.py loads it (#5357).

THE CAUSE. A playtester or staff member marks a #test-tasks post with a
reaction on its first message: a white heavy check mark when what it asks
for worked, a cross mark when it did not (the same marks /test-queue reads,
bot_testing.py). The board's rule (docs/guide/the-board.md, "A test task
that was checked and passed comes down", #5197) is that a post comes down
on a "Checked: passed" comment on its issue, and that a failure is written
as "Checked: failed" and goes on the board as a finding. Nothing turned the
mark into either: the bot heard reactions only in #rules. Three posts marked
passed on 27 Nov were still up on 6 Dec, and six marked failed waited for
somebody to copy the result by hand.

WHAT IT DOES. A mark on the first message of a post the bot made in
#test-tasks or #dev-test-tasks (the issue is the one known-issues.json
records the post for) is written on that issue at once:

  passed  a comment whose first line is "Checked: passed", with who marked
          it, their role, when, and on which server. The next forum pass
          takes the post down (checked_since).
  failed  the finding first, an issue labelled Main Findings (Dev Findings
          for a #dev-test-tasks post) with the issue's own area labels, then
          a "Checked: failed" comment naming it. Both carry what was written
          in the post's replies, as typed. The post stays up.

Only somebody with the Playtester role or a staff role counts. A mark from
anybody else, a mark on a reply, any other emoji, and a post that is no
issue's change nothing.

Each mark is written once. test-marks.json in the data folder keeps, for
every mark it wrote, which test task it was against (the post's record's
signature). Taking the mark off forgets it, so marking the same post again,
after its test task was rewritten for instance, writes again. A finding's
number is saved before its comment is written, so a stop in between never
files it twice.

A mark made while the bot was not running reaches no event, so each time the
bot connects it reads the marks on every post it keeps and writes the ones it
has not written (sweep_marks), and forgets the ones taken off meanwhile. The
first time, with no test-marks.json, it writes none of them: they are the
marks from before this began, and the ones up on 6 Dec were written by hand.
"""
import asyncio
import hashlib
import os
import time
from collections import deque

import discord

from bot_base import DATA_DIR
from bot_core import (REACTION_ADDS, REACTION_REMOVES, STAFF_IDS, _role_hit,
                      _state_read, _state_write, client, log)
from bot_testing import (DEV_TASKS_NAME, TASKS_NAME, _channel_named,
                         dev_tasks_forum)
from bot_github import _labels, github_issue
from bot_post_rules import github_say
from bot_known import _known_read
from bot_rules_gate import (EVERY_STAFF_IDS, EVERY_STAFF_NAMES, TESTER_IDS,
                            TESTER_NAMES)
from bot_problems import _issue_text, _issue_title, _issue_words, _when_text, github_file

MARKS_STATE = os.path.join(DATA_DIR, 'test-marks.json')
# The marks /test-queue reads (TEST_QUEUE_RESULTS), without the pin, which
# is staff pinning a post and no tester's result.
MARK_RESULTS = {'✅': 'passed', '❌': 'failed'}
# Where each forum's posts are recorded in known-issues.json, the words a
# comment uses for it, the server its testers check on, and the label its
# findings carry (KNOWN_LABELS).
FORUMS = {
    'main': {'records': 'tasks', 'where': '#' + TASKS_NAME, 'server': 'Main',
             'label': 'Main Findings'},
    'dev': {'records': 'dev', 'where': '#' + DEV_TASKS_NAME, 'server': 'Dev',
            'label': 'Dev Findings'},
}
# Room for the text on the board, regardless of the number of Discord pages.
REPLIES_ROOM = 6000

_LOCK = asyncio.Lock()
_STATE = {'marks': None}


def mark_result(emoji):
    """'passed', 'failed' or None for a reaction's emoji."""
    return MARK_RESULTS.get(str(emoji or '').replace('️', ''))


def may_mark(who):
    """The name of the role that lets them mark a test task, a staff role
       first, then Playtester, or None: their mark changes nothing."""
    if who is None or getattr(who, 'bot', False):
        return None
    roles = list(getattr(who, 'roles', None) or [])
    staff_ids = set(EVERY_STAFF_IDS) | set(STAFF_IDS)
    for r in roles:
        if _role_hit(r, staff_ids, EVERY_STAFF_NAMES):
            return r.name
    for r in roles:
        if _role_hit(r, TESTER_IDS, TESTER_NAMES):
            return r.name
    return None


def _sig_of(record):
    """The test task a post holds, as a short hash of its record's sig."""
    return hashlib.sha1(str((record or {}).get('sig') or '').encode('utf-8')).hexdigest()[:12]


def post_issue(known, forum, thread_id):
    """(issue number, test task signature) of the post thread_id in forum
       ('main' or 'dev'), from known-issues.json, or None when the bot keeps
       no such post."""
    recs = (known or {}).get(FORUMS[forum]['records']) or {}
    for num, rec in recs.items():
        if isinstance(rec, dict) and str(rec.get('thread_id')) == str(thread_id):
            try:
                return int(num), _sig_of(rec)
            except ValueError:
                return None
    return None


def mark_key(thread_id, user_id, result):
    return '%s:%s:%s' % (int(thread_id), int(user_id), result)


async def _replies(thread):
    """Read every page. Keep the latest complete replies in time order.
    Count messages Discord returned empty separately from older replies
    that did not fit on the board.
    """
    me_id = getattr(client.user, 'id', None)
    lines = deque()
    used = unread = omitted = 0
    async for m in thread.history(limit=None, oldest_first=True):
        if getattr(m, 'id', None) == thread.id:
            continue
        author = getattr(m, 'author', None)
        if getattr(author, 'bot', False) or getattr(author, 'id', None) == me_id:
            continue
        text = ' '.join(str(getattr(m, 'content', '') or '').split())
        files = len(getattr(m, 'attachments', None) or [])
        if not text and not files:
            unread += 1
            continue
        at = getattr(m, 'created_at', None)
        when = _when_text(at.timestamp() * 1000) if at is not None else 'an unknown time'
        line = '%s, %s: %s' % (getattr(author, 'display_name', None) or 'Somebody', when,
                               text or '(no words)')
        if files:
            line += ' (%d file%s attached in the post)' % (files, '' if files == 1 else 's')
        if len(line) > REPLIES_ROOM:
            note = ' (continued in the post)'
            line = line[:REPLIES_ROOM - len(note)] + note
        # Charge each line for its newline, except the last.
        used += len(line) + 1
        lines.append(line)
        while used - 1 > REPLIES_ROOM:
            used -= len(lines.popleft()) + 1
            omitted += 1
    if omitted:
        lines.appendleft('(%d earlier repl%s in the post)' % (omitted, 'y' if omitted == 1 else 'ies'))
    return '\n'.join(lines), unread


def _replies_block(replies, unread):
    said = []
    if replies:
        said.append('What was written in the post:\n' + _issue_text(replies, REPLIES_ROOM + 100))
    elif not unread:
        said.append('Nothing was written in the post besides the mark.')
    if unread:
        said.append('The bot could not read the words of %d repl%s; read %s in the post.'
                    % (unread, 'y' if unread == 1 else 'ies', 'it' if unread == 1 else 'them'))
    return '\n'.join(said)


def _who_when(mark):
    where = FORUMS[mark['forum']]
    when = ('found when the bot started, %s (the mark was made while the bot was away)'
            % mark['when'] if mark.get('found') else 'on %s' % mark['when'])
    return ('Marked %s in %s by %s (%s) %s, on %s.'
            % (mark['result'], where['where'], _issue_words(mark['name'], 60),
               mark['role'], when, where['server']))


def passed_comment(mark):
    return 'Checked: passed\n' + _who_when(mark)


def failed_comment(mark, filed, replies, unread):
    return ('Checked: failed\n%s The failure is filed as #%d.\n%s'
            % (_who_when(mark), int(filed), _replies_block(replies, unread)))


def finding_of(mark, number, labels, replies, unread):
    """(title, body, labels) of the finding a failed mark files."""
    where = FORUMS[mark['forum']]
    title = _issue_title('Failed test task: %s' % (mark.get('title') or 'issue %d' % number))
    body = ('%s (%s) marked the test task of #%d failed in %s on %s, on %s.\n%s\n\n'
            'Done when: the test task of #%d is checked again and passes on %s.'
            % (_issue_words(mark['name'], 60), mark['role'], int(number), where['where'],
               mark['when'], where['server'], _replies_block(replies, unread),
               int(number), where['server']))
    areas = [l for l in (labels or []) if l.lower().startswith('area: ')]
    return title, body, [where['label']] + areas


def marks_read(path=None):
    """test-marks.json as a dict, a new one when there is none, or None when
       it is there and cannot be read: then nothing is written, because a
       mark it forgot would be written twice."""
    got = _state_read(path or MARKS_STATE)
    if got is None:
        return None
    got.setdefault('seen', {})
    got.setdefault('filed', {})
    return got


async def record_mark(state, mark, number, sig, replies='', unread=0, file=None,
                      say=None, labels_of=None, save=None):
    """
    Writes one mark on issue number, once. mark has thread_id, user_id,
    name, role, result, forum, title and when (and found for a sweep).
    Returns 'recorded', or 'already' when this mark against this test task
    was written before. file, say, labels_of and save stand in for GitHub
    and the disk in the harness.
    """
    file = file or github_file
    say = say or github_say
    labels_of = labels_of or (lambda n: _labels(github_issue(n) or {}))
    save = save or (lambda s: _state_write(MARKS_STATE, s))
    loop = asyncio.get_running_loop()
    key = mark_key(mark['thread_id'], mark['user_id'], mark['result'])
    seen, filed = state['seen'], state['filed']
    if seen.get(key) == sig:
        return 'already'
    if mark['result'] == 'failed':
        if key not in filed:
            labels = await loop.run_in_executor(None, labels_of, number)
            title, body, labs = finding_of(mark, number, labels, replies, unread)
            filed[key] = await loop.run_in_executor(None, file, title, body, labs)
            save(state)
        text = failed_comment(mark, filed[key], replies, unread)
    else:
        text = passed_comment(mark)
    await loop.run_in_executor(None, say, number, text)
    seen[key] = sig
    filed.pop(key, None)
    save(state)
    log('test marks: the %s mark by %s on #%d is written' % (mark['result'], mark['user_id'], number))
    return 'recorded'


def _forum_of(guild, parent_id):
    """'main' or 'dev' for the forum whose id is parent_id, or None."""
    tasks = _channel_named(guild, TASKS_NAME, ('forum',))
    if tasks is not None and tasks.id == parent_id:
        return 'main'
    dev = dev_tasks_forum(guild)
    if dev is not None and dev.id == parent_id:
        return 'dev'
    return None


async def _thread(guild, thread_id):
    th = guild.get_thread(thread_id) if hasattr(guild, 'get_thread') else None
    if th is None:
        try:
            th = await guild.fetch_channel(thread_id)
        except discord.HTTPException:
            return None
    return th if hasattr(th, 'parent_id') else None


def _state():
    if _STATE['marks'] is None:
        _STATE['marks'] = marks_read()
    return _STATE['marks']


async def _write(state, thread, forum, number, sig, who, role, result, found=False):
    mark = {'thread_id': thread.id, 'user_id': who.id, 'result': result, 'forum': forum,
            'name': getattr(who, 'display_name', None) or getattr(who, 'name', ''),
            'role': role, 'title': getattr(thread, 'name', ''), 'found': found,
            'when': _when_text(time.time() * 1000)}
    replies, unread = ('', 0)
    if result == 'failed':
        replies, unread = await _replies(thread)
    return await record_mark(state, mark, number, sig, replies, unread)


async def mark_added(payload):
    result = mark_result(payload.emoji)
    # A post's first message has the post's own id.
    if result is None or payload.guild_id is None or payload.message_id != payload.channel_id:
        return
    guild = client.get_guild(payload.guild_id)
    if guild is None or payload.user_id == getattr(client.user, 'id', None):
        return
    thread = await _thread(guild, payload.channel_id)
    forum = thread is not None and _forum_of(guild, getattr(thread, 'parent_id', None))
    if not forum:
        return
    who = getattr(payload, 'member', None) or guild.get_member(payload.user_id)
    role = may_mark(who)
    if role is None:
        return
    found = post_issue(_known_read(), forum, thread.id)
    if found is None:
        log('test marks: a %s mark on a post in %s that is no issue\'s; nothing written'
            % (result, FORUMS[forum]['where']))
        return
    async with _LOCK:
        state = _state()
        if state is None:
            log('test marks: %s cannot be read, so the %s mark on #%d is not written. '
                'Repair the file.' % (MARKS_STATE, result, found[0]))
            return
        try:
            await _write(state, thread, forum, found[0], found[1], who, role, result)
        except Exception as e:
            # Left unwritten, so the sweep when the bot next connects finds
            # it as a mark it has not written; said here, not hidden.
            log('test marks: the %s mark on #%d could not be written (%s: %s); it is '
                'written when the bot next connects' % (result, found[0], type(e).__name__, e))


async def mark_removed(payload):
    result = mark_result(payload.emoji)
    if result is None or payload.message_id != payload.channel_id:
        return
    async with _LOCK:
        state = _state()
        if state is None:
            return
        if state['seen'].pop(mark_key(payload.channel_id, payload.user_id, result), None):
            _state_write(MARKS_STATE, state)


REACTION_ADDS.append(mark_added)
REACTION_REMOVES.append(mark_removed)


async def sweep_marks(guild, known=None, state=None, save=None, write=None):
    """
    Reads the marks on every post the bot keeps in both forums, writes each
    one not written yet (or, the first time, only notes them), and forgets
    the ones taken off. Returns the keys it wrote. write stands in for
    _write in the harness.
    """
    known = _known_read() if known is None else known
    state = _state() if state is None else state
    save = save or (lambda s: _state_write(MARKS_STATE, s))
    write = write or _write
    if known is None or state is None:
        log('test marks: known-issues.json or %s cannot be read; marks are not swept'
            % MARKS_STATE)
        return []
    first = not state.get('since')
    wrote = []
    for forum in FORUMS:
        recs = known.get(FORUMS[forum]['records']) or {}
        for num, rec in sorted(recs.items()):
            if not isinstance(rec, dict) or not rec.get('thread_id'):
                continue
            thread = guild.get_thread(int(rec['thread_id']))
            if thread is None or getattr(thread, 'archived', False):
                continue        # only a post that is up can be marked
            try:
                starter = await thread.fetch_message(thread.id)
            except discord.NotFound:
                continue
            here = set()
            for reaction in getattr(starter, 'reactions', None) or []:
                result = mark_result(reaction.emoji)
                if result is None:
                    continue
                async for u in reaction.users():
                    who = guild.get_member(u.id)
                    role = may_mark(who)
                    if role is None:
                        continue
                    key = mark_key(thread.id, u.id, result)
                    here.add(key)
                    if key in state['seen']:
                        continue
                    if first:
                        state['seen'][key] = _sig_of(rec)
                        continue
                    if await write(state, thread, forum, int(num), _sig_of(rec), who, role,
                                   result, found=True) == 'recorded':
                        wrote.append(key)
            prefix = '%s:' % thread.id
            for key in [k for k in state['seen'] if k.startswith(prefix) and k not in here]:
                state['seen'].pop(key, None)
    if first:
        state['since'] = _when_text(time.time() * 1000)
    save(state)
    return wrote


async def sweep_all_marks():
    """sweep_marks over every server, on each connection, one at a time."""
    async with _LOCK:
        for g in list(client.guilds):
            try:
                wrote = await sweep_marks(g)
                if wrote:
                    log('test marks: wrote %d mark(s) made while the bot was away' % len(wrote))
            except Exception as e:
                log('test marks: the sweep of %s stopped (%s: %s); the next start of the '
                    'bot sweeps again' % (g.name, type(e).__name__, e))
