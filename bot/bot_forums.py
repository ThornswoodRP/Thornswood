"""
Keeping #known-issues, #test-tasks and #dev-test-tasks in step with the
board.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import hashlib
import re
import urllib.error
import uuid

import discord

from bot_core import _state_read, _state_write, log
from bot_testing import (DEV_TASKS_NAME, KNOWN_STATE, TASKS_NAME, TASK_BODY_ROOM, TEST_REQUIREMENTS_CACHE,
    _utc_stamp, ensure_test_area_tags, task_tag_of)
from bot_test_filters import TEST_AREAS, FIELDS, HEAD, filter_line, filter_values, message_filters
from bot_github import (DEV_FORM, KNOWN_FORM, KNOWN_MARK, TASK_FORM, TASK_MARK,
    TASK_TAG, finding_gone, github_changed_since, github_closed_since,
    github_comments, github_issue, github_open_findings, github_timeline,
    issue_deleted, DONE_ON_MERGE_BY, DONE_ON_MERGE, FIX_AUTHORS, HAND_FIX,
    MERGE_FOOTER, fix_commits_said, _github_get)
from bot_task_text import (_all_marked, _marked, checked_since, dev_chunks, dev_render,
    dev_task_of, fix_refs, issue_tags, main_task_of, strip_footer,
    task_filters, test_task_of)
from bot_post_rules import (DUPLICATE_RULE, NOT_IN_MAIN, fix_in_main,
    latest_main_release, post_problems, refuse_off_loop, task_server_line)

TEST_FILTERS_FROM = '2026-12-10T09:00:00Z'


def _new_handwritten_task(task, comments):
    # Workflow comments carry the PR template's metadata or its grandfathered
    # task body. Direct comments use their own creation time instead.
    if task[3] < TEST_FILTERS_FROM or not task[4]:
        return False
    return any(comment.get('html_url') == task[4]
               and (comment.get('user') or {}).get('login') != DONE_ON_MERGE_BY
               for comment in comments)


# How often #dev-test-tasks asks whether each post's issue is still there.
DEV_SWEEP_HOURS = 1


def _hours_before(stamp, hours):
    """The UTC stamp hours before stamp, in the same form."""
    t = datetime.datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%SZ')
    return (t - datetime.timedelta(hours=hours)).strftime('%Y-%m-%dT%H:%M:%SZ')


def known_of(issue, comments):
    """(title, body, tags) for the #known-issues post, from the issue's last
       "Known issue:" comment, or None when nobody has written one.

       Until 12 Nov an issue with no such comment was posted anyway, under
       its own title cut to 45 characters and one fixed line ("Known on
       Main. The team is working on it..."), so every post nobody wrote had
       a title stopped mid-sentence and said nothing of the problem (Patrick,
       12 Nov: "the title is supposed to be a summary and the details in the
       actual post"). The bot never makes up a post's words now: with no
       comment the post is refused (NO_KNOWN_COMMENT), and the issue is told
       what to write."""
    got = _known_marked(issue, comments)
    if not got:
        return None
    return got[0], strip_footer(got[1]), issue_tags(issue, got[2])


def _sig(title, body, tags):
    return '%s\n%s\n%s' % (title, body, ','.join(sorted(tags)))


def _known_marked(issue, comments):
    return next((item for item in reversed(_all_marked(issue, comments, KNOWN_MARK))
                 if item[0].lower() != 'unchanged'), None)


HANDOFF = re.compile(r'Dev deployment [1-9][0-9]* runs build-[0-9][0-9A-Za-z._-]* \([0-9a-f]{40}\)\. '
                     r'Main task prepared for fix comment ([1-9][0-9]*)\.\n\n'
                     r'_Known issue handoff, \.github/workflows/close-shipped\.yml_')


def prepared_main_task(issue, comments):
    """The latest issue fix must have its own successful Dev deployment receipt."""
    fix = None
    receipts = set()
    for i, comment in enumerate(comments):
        body = str(comment.get('body') or '').replace('\r\n', '\n').strip()
        actor = (comment.get('user') or {}).get('login')
        trusted = actor == DONE_ON_MERGE_BY
        receipt = HANDOFF.fullmatch(body) if trusted else None
        if receipt:
            receipts.add(int(receipt[1]))
        elif ((trusted and DONE_ON_MERGE.match(body) and body.endswith(MERGE_FOOTER)) or
              (comment.get('author_association') in FIX_AUTHORS and HAND_FIX.match(body))):
            fix = i, comment, body
    if fix is None or fix[1].get('id') not in receipts:
        return None
    index, comment, body = fix
    known = _known_marked(issue, comments)
    if '<!-- tw-known-unchanged -->' in body or (known and known[3] > str(comment.get('created_at') or '')):
        return None
    block = re.search(r'(?ms)^```\n(Test task: .*?)\n```[ \t]*$', body)
    if not block:
        return None
    task = _marked(issue, [{'body': block[1]}], TASK_MARK)
    current = next((item for item in reversed(_all_marked(issue, comments[index + 1:], TASK_MARK))
                    if item[2] == 'Main'), None)
    if current:
        task = current
    return comment['id'] if task and not post_problems('main', task[0], task[1], server=task[2]) else None


def task_post_of(issue, comments, dev_since=None):
    """(title, body, tags) for an issue's #test-tasks post, from its Main
       test task, or None when it gets none: nobody wrote a Main test task,
       or its only test tasks say Server: Dev, which are #dev-test-tasks'.

       A fixed finding with no test task gets no post. Until 12 Nov it got
       one made up from its title cut to 45 characters and "This was fixed
       and the fix is on main. Check it on main", which told a tester
       neither what to try nor what should happen (Patrick, 12 Nov). The
       test task is written with the fix (docs/guide/the-board.md), or the
       pull request says nobody would notice it."""
    task = main_task_of(issue, comments, dev_since)
    if task is None:
        return None
    if checked_since(comments, task[3]):
        return None     # checked and passed: nothing left for testers
    body = strip_footer(task[1])
    values = task_filters(body)
    return task[0], body, [TASK_TAG, values[0]] if values else [TASK_TAG]


async def _forum_thread(forum, tid):
    """The thread by id, or None when it is gone."""
    guild = getattr(forum, 'guild', None)
    th = None
    getter = getattr(guild, 'get_thread', None)
    if getter is not None:
        th = getter(int(tid))
    if th is None and guild is not None:
        try:
            th = await guild.fetch_channel(int(tid))
        except discord.NotFound:
            return None
    return th


async def _bot_threads(forum, me_id=None):
    """Every post of the bot's in the forum, open and closed, oldest first.
       forum.threads holds only the open ones: a post staff closed, or one
       Discord closed after a few quiet days, is only in the archive."""
    mine = {}
    for th in list(getattr(forum, 'threads', None) or []):
        if me_id is None or getattr(th, 'owner_id', me_id) == me_id:
            mine[th.id] = th
    archived = getattr(forum, 'archived_threads', None)
    if archived is not None:
        async for th in archived(limit=None):
            if me_id is None or getattr(th, 'owner_id', me_id) == me_id:
                mine.setdefault(th.id, th)
    return [mine[k] for k in sorted(mine)]


class _BotTitles(object):
    """
    The bot's posts in one forum by title, for one pass (#4332). Listed the
    first time a pass asks, and never again in that pass: a post this pass
    makes is added, and one it deletes is taken off, so the list stays true
    without asking Discord again. Until then _forum_post listed the forum's
    whole archive (100 threads a request) for every new post, and _dev_post
    listed it and then let _forum_post list it again, so a pass of 40 new
    posts over 1000 archived ones made 400 list requests, 800 in
    #dev-test-tasks. Each pass makes its own: nothing is kept across passes,
    so staff closing, deleting or renaming a post between passes is seen.
    """

    def __init__(self, forum, me_id=None):
        self.forum = forum
        self.me_id = me_id
        self.by = None
        self.listed = set()

    async def _list(self):
        if self.by is None:
            self.by = {}
            for th in await _bot_threads(self.forum, self.me_id):
                self.by.setdefault(str(getattr(th, 'name', '')), th)   # the oldest
                self.listed.add(th.id)

    async def find(self, title):
        await self._list()
        return self.by.get(title)

    async def ids(self):
        """The id of every post of the bot's in the forum, open and closed."""
        await self._list()
        return set(self.listed)

    def add(self, title, th):
        if self.by is not None:
            self.by.setdefault(title, th)
            self.listed.add(th.id)

    def forget(self, tid):
        if self.by is not None:
            for title in [t for t, th in self.by.items() if getattr(th, 'id', None) == tid]:
                del self.by[title]
            self.listed.discard(tid)


# Posts Discord said were deleted, by forum id (#8128): the bot hears each
# deletion as it happens (on_raw_thread_delete, bot_roadmap.py), and the
# next pass over that forum asks whether a record still points at one.
_DELETED = {}

# The known issues whose post could not be archived this process, said once
# each so the log is not the same line every pass.
_UNSURE_SAID = set()

# The forums whose records this process has checked against Discord's own
# list of the bot's posts. Once per forum per start, since a deletion made
# while the bot was down was never heard.
_LISTED = set()


def thread_deleted(forum_id, thread_id):
    """Discord deleted thread_id from the channel forum_id."""
    _DELETED.setdefault(forum_id, set()).add(thread_id)


async def gone_posts(forum, rec, titles):
    """
    The keys of rec whose post is no longer in the forum: deleted since the
    last pass, or, on this process's first pass over the forum, missing from
    the bot's list of its posts there. Until 6 Dec a record was kept after
    its post was gone, so the pass took the issue as posted for good: 54
    Main test tasks deleted on 21 Nov at 8:00 PM, under the bot's token but
    not by its pass, never went up again (#8128). A pass forgets each of
    these, so the issue is read again and its post made again when its
    comment still stands; a post comes down through its issue, never by hand.
    """
    fid = getattr(forum, 'id', None)
    listed = None
    if fid not in _LISTED and rec:
        listed = await titles.ids()     # with no record, the forum is not read
    _LISTED.add(fid)
    # Taken after the list: a post deleted while it was being read is in one
    # of the two.
    deleted = _DELETED.pop(fid, set())
    return sorted((k for k, v in rec.items()
                   if v.get('thread_id') in deleted
                   or (listed is not None and v.get('thread_id') not in listed)), key=int)


async def _forum_post(forum, title, body, tags, me_id=None, titles=None):
    """A post in the forum, tagged; a post of the bot's with that exact title,
       open or closed, is handed back rather than made twice. Returns the
       thread. Closed ones count since 22 Oct: Patrick found duplicates, and
       a post closed by staff or by Discord after quiet days was not looked
       at, so one whose record was lost was made again. titles is the pass's
       list of the bot's posts there (_BotTitles), so the archive is listed
       once a pass, not once a post (#4332)."""
    titles = titles or _BotTitles(forum, me_id)
    found = await titles.find(title)
    if found is not None:
        return found
    made = await _create_forum_post(forum, title, body, tags)
    th = getattr(made, 'thread', made)
    titles.add(title, th)
    return th


async def _create_forum_post(forum, title, body, tags, **kwargs):
    applied = [t for t in (task_tag_of(forum, x) for x in tags) if t is not None]
    if any(tag in TEST_AREAS and task_tag_of(forum, tag) is None for tag in tags):
        forum = await ensure_test_area_tags(forum)
        applied = [t for t in (task_tag_of(forum, x) for x in tags) if t is not None]
    return await forum.create_thread(name=title, content=body, applied_tags=applied,
                                     allowed_mentions=discord.AllowedMentions.none(),
                                     reason='Thornswood known issues and test tasks',
                                     **kwargs)


def _refusal(what, forum, th, e):
    """The log line for a change Discord refused, in Discord's own words:
       its status, message and code (#4228). Until then each pass caught the
       refusal and said nothing, so a post kept its old title, tags and text
       and nobody could see why."""
    return ('#%s: Discord refused to %s the post "%s" (%s): %s %s (code %s)'
            % (getattr(forum, 'name', '?'), what, getattr(th, 'name', '?'),
               getattr(th, 'id', '?'), getattr(e, 'status', '?'),
               getattr(e, 'text', '') or str(e), getattr(e, 'code', '?')))


async def _forum_drop(forum, tid, titles=None):
    th = await _forum_thread(forum, tid)
    if th is not None:
        try:
            await th.delete()
        except discord.HTTPException as e:
            log(_refusal('remove', forum, th, e))
            raise
    if titles is not None:
        titles.forget(tid)      # gone, so a new post may take its title


async def _recorded_forum_thread(forum, records, key, me_id, allow_missing=False):
    """Resolve receipts for automatic withdrawal against current Discord data."""
    receipt = records[key]
    tid = receipt.get('thread_id')
    title = receipt.get('sig', '').partition('\n')[0]
    if (not me_id or type(tid) is not int or tid <= 0 or not title
            or receipt.get('channel_id') != forum.id
            or any(row.get('thread_id') == tid for k, row in records.items() if k != key)):
        return None
    try:
        thread = await forum.guild.fetch_channel(tid)
    except discord.NotFound:
        return False if allow_missing else None
    except (discord.HTTPException, discord.InvalidData):
        return None
    if (thread.id == tid and getattr(thread, 'parent_id', None) == forum.id
            and getattr(thread, 'owner_id', None) == me_id and thread.name == title
            and isinstance(getattr(thread, 'archived', None), bool)):
        return thread
    return None


async def _main_task_archive_state(forum, thread, archived):
    try:
        changed = await thread.edit(archived=archived)
    except discord.HTTPException as exc:
        log(_refusal('archive' if archived else 'unarchive', forum, thread, exc))
        # Even a refusal may be the final attempt after a successful edit
        # whose response was lost. The next pass reads Discord again.
        return False
    return (getattr(changed, 'id', None) == thread.id
            and getattr(changed, 'archived', None) is archived)


def _matches_main_revision(forum, thread, attempt, me_id, assigned):
    tags = attempt['post'][2] + [attempt['filters'][0]] if attempt.get('filters') else attempt['post'][2]
    return (thread.id not in assigned and thread.parent_id == forum.id
            and thread.owner_id == me_id and thread.name == attempt['post'][0]
            and sorted(t.name for t in thread.applied_tags) == sorted(tags))


def _matches_main_revision_message(message, thread, key, attempt, me_id):
    return (message.id == thread.id and message.author.id == me_id
            and message.content == attempt['post'][1]
            and any(embed.footer.text == _main_revision_marker(key, attempt)
                    and (not attempt.get('filters')
                         or embed.description == filter_line(attempt['filters']))
                    for embed in message.embeds))


def _main_revision_marker(key, attempt):
    return 'Main test task #%s · %s' % (key, attempt['token'])


class _TaskRequirementsError(ValueError):
    pass


def _task_edit_text(body, msg, requirements):
    embeds = list(msg.embeds)
    kept = []
    for embed in embeds:
        if not (embed.description or '').startswith(HEAD):
            kept.append(embed)
        elif embed.footer.text:
            receipt = embed.copy()
            receipt.description = None
            kept.append(receipt)
    embedded = any((embed.description or '').startswith(HEAD) for embed in embeds)
    values = task_filters(body)
    if not values and not requirements:
        try:
            previous = message_filters(msg)
        except ValueError as e:
            log('test tasks: post %s has invalid existing filters: %s' % (msg.id, e))
            previous = None
        if not previous:
            return body, {}
        line = filter_line(previous)
        if not embedded and len(line) + 2 + len(body) <= TASK_BODY_ROOM:
            return line + '\n\n' + body, {}
        requirements = line
    if requirements and not values:
        if len(kept) >= 10:
            raise _TaskRequirementsError('There is no space for a requirements embed.')
        return body, {'embeds': kept + [discord.Embed(description=requirements)]}
    return body, {'embeds': kept} if embedded else {}


async def _find_main_revision(forum, key, attempt, me_id, assigned):
    """Find the exact send using REST rather than gateway thread cache."""
    found = {}
    try:
        active = await forum.guild.active_threads()
        async for thread in forum.archived_threads(limit=None):
            if _matches_main_revision(forum, thread, attempt, me_id, assigned):
                found[thread.id] = thread
        for thread in active:
            if _matches_main_revision(forum, thread, attempt, me_id, assigned):
                found[thread.id] = thread
        matches = []
        for thread in found.values():
            msg = await thread.fetch_message(thread.id)
            if _matches_main_revision_message(msg, thread, key, attempt, me_id):
                matches.append(thread)
    except (discord.HTTPException, discord.InvalidData, OSError, asyncio.TimeoutError):
        return None
    if len(matches) == 1:
        return matches[0]
    return None


async def _forum_edit(forum, tid, title, body, tags, then=None, requirements=None):
    """Brings an existing post to this title, body and tags. False when the
       post is gone (deleted by hand), so the caller can make it again.

       Discord archives a post after a few quiet days and refuses every
       change to an archived one (400, code 50083), so an archived post is
       unarchived first and archived again after, as it was (#4228). then,
       when given, is awaited with the thread while it is still open: a dev
       post's follow-up messages are in the same thread. A refusal is logged
       with Discord's words and raised, so the pass keeps its record."""
    th = await _forum_thread(forum, tid)
    if th is None:
        return False
    if any(tag in TEST_AREAS and task_tag_of(forum, tag) is None for tag in tags):
        forum = await ensure_test_area_tags(forum)
    applied = [x for x in (task_tag_of(forum, n) for n in tags) if x is not None]
    task_forum = bool(set(tags) & {'Main', 'Dev'}) and forum.name in (TASKS_NAME, DEV_TASKS_NAME)
    if task_forum and not any(tag in TEST_AREAS for tag in tags):
        applied += [tag for tag in getattr(th, 'applied_tags', ()) if tag.name in TEST_AREAS]
    was_archived = bool(getattr(th, 'archived', False))
    opened = False
    step = 'unarchive'
    try:
        if was_archived:
            await th.edit(archived=False)
            opened = True
        msg = getattr(th, 'starter_message', None)
        if msg is None:
            try:
                msg = await th.fetch_message(th.id)
            except discord.NotFound:
                msg = None
        edits = {}
        if msg is not None and task_forum:
            body, edits = _task_edit_text(body, msg, requirements)
        step = 'edit'
        await th.edit(name=title, applied_tags=applied)
        if msg is not None:
            await msg.edit(content=body, allowed_mentions=discord.AllowedMentions.none(), **edits)
            if task_forum:
                TEST_REQUIREMENTS_CACHE.pop(th.id, None)
        if then is not None:
            await then(th)
    except _TaskRequirementsError as e:
        log('test tasks: refused to edit post %s: %s' % (tid, e))
        raise
    except discord.HTTPException as e:
        log(_refusal(step, forum, th, e))
        raise
    finally:
        if opened:
            try:
                await th.edit(archived=True)
            except discord.HTTPException as e:
                log(_refusal('archive again', forum, th, e))
                raise
    return True


async def backfill_test_filters(forum, rows, me_id, apply=False):
    """Edit only the planned starters, in place, retaining their thread state."""
    if apply:
        forum = await ensure_test_area_tags(forum)
    threads = {thread.id: thread for thread in await _bot_threads(forum, me_id)}
    reports = []
    for row in rows:
        tid = int(row['thread_id'])
        thread = threads.get(tid)
        if thread is None or thread.name != row['title']:
            reports.append((tid, 'missing or renamed'))
            continue
        try:
            starter = await thread.fetch_message(tid)
            values = filter_values([row[key] for key in FIELDS])
            existing = message_filters(starter)
            if starter.author.id != me_id:
                reports.append((tid, 'starter has a different author'))
                continue
            area = values[0]
            if existing and existing != values:
                reports.append((tid, 'different requirements already present'))
                continue
            if not existing and hashlib.sha256(starter.content.encode('utf-8')).hexdigest() != row['starter_sha256']:
                reports.append((tid, 'starter changed since the plan'))
                continue
            body = starter.content if existing else filter_line(values) + '\n\n' + starter.content
            requirements = None
            if len(body) > TASK_BODY_ROOM and not existing and len(starter.embeds) < 10:
                body = starter.content
                requirements = filter_line(values)
            old_names = [tag.name for tag in thread.applied_tags]
            desired = [name for name in old_names if name not in TEST_AREAS] + [area]
            if len(body) > TASK_BODY_ROOM or len(desired) > 5:
                reports.append((tid, 'exceeds Discord post limits'))
                continue
            if set(old_names) == set(desired) and existing:
                reports.append((tid, 'already tagged'))
                continue
            if apply:
                original_state = thread.archived, thread.locked
                if not await _forum_edit(forum, tid, thread.name, body, desired, requirements=requirements):
                    reports.append((tid, 'missing or renamed'))
                    continue
                updated = await forum.guild.fetch_channel(tid)
                if ((updated.archived, updated.locked) != original_state
                        or {tag.name for tag in updated.applied_tags} != set(desired)
                        or message_filters(await updated.fetch_message(tid)) != values):
                    reports.append((tid, 'update could not be verified'))
                    continue
            reports.append((tid, 'updated' if apply else 'ready'))
        except (discord.HTTPException, ValueError, KeyError) as exc:
            reports.append((tid, str(exc)))
    return reports


async def _thread_more(th, me_id):
    """The bot's own messages in a thread after its first post, oldest
       first, by id: the follow-ups of a long dev post."""
    out = []
    async for m in th.history(limit=100, oldest_first=True):
        if (getattr(m, 'id', None) != getattr(th, 'id', None)
                and (me_id is None or getattr(getattr(m, 'author', None), 'id', None) == me_id)):
            out.append(m.id)
    return out


async def _sync_more(th, texts, more):
    """
    Brings the follow-up messages of a post to texts, in order, and returns
    their ids. Each one still there is edited; from the first one that is
    gone (deleted by hand), every later one is deleted and the rest sent
    again, so the thread always reads in order. Extra old ones are deleted.
    """
    none = discord.AllowedMentions.none()
    ids, keep = [], list(more or [])
    i = 0
    while i < len(texts) and i < len(keep):
        try:
            msg = await th.fetch_message(int(keep[i]))
        except discord.NotFound:
            break
        await msg.edit(content=texts[i], allowed_mentions=none)
        ids.append(msg.id)
        i += 1
    for mid in keep[i:]:
        try:
            msg = await th.fetch_message(int(mid))
        except discord.NotFound:
            continue            # already gone, which is what is wanted
        await msg.delete()
    for text in texts[i:]:
        sent = await th.send(text, allowed_mentions=none)
        ids.append(sent.id)
    return ids


async def _dev_post(forum, title, chunks, tags, me_id=None, titles=None):
    """A #dev-test-tasks post over as many messages as its text takes.
       (thread, follow-up ids). A post of the bot's with this title, open or
       closed, made before a crash or whose record was lost, is taken up with
       what it already holds, never made twice. It looks in the pass's one
       list (_BotTitles) and hands the same list to _forum_post, which until
       #4332 listed the archive a second time."""
    titles = titles or _BotTitles(forum, me_id)
    found = await titles.find(title)
    if found is None:
        th = await _forum_post(forum, title, chunks[0], tags, me_id, titles)
        more = []
    else:
        th = found
        got = []

        async def follow(t):
            # While the post is open: an archived one refuses every message.
            got.append(await _sync_more(t, chunks[1:], await _thread_more(t, me_id)))
        await _forum_edit(forum, th.id, title, chunks[0], tags, then=follow)
        return th, got[0]
    return th, await _sync_more(th, chunks[1:], more)


async def known_issues_once(forum, state, get=None, save=None, me_id=None, say=None):
    """
    One pass over #known-issues, a forum. state is the dict kept in
    known-issues.json, changed in place; the caller writes it. Returns the
    issue numbers posted, edited and removed.

    The post of an open issue stays until Dev runs the issue's fix and the
    Main task is ready. The release workflow writes this receipt on the
    issue. A post whose issue closes as completed is deleted on the next
    pass, archived or not; one closed any other way, unlabelled, moved or
    deleted is archived (#8242). Archived threads keep their replies and can
    return when the finding recurs. An issue the label lists leave out is read itself first, and its
    post stays unless that read says it is closed, unlabelled, moved or
    deleted (finding_gone, #3438).

    Comments are read only for an issue GitHub says changed since the last
    pass (its updated_at), or whose record was made with an older form of
    the post (KNOWN_FORM), so an untouched issue costs nothing. A label put
    on or a comment written moves updated_at, so nothing else is read. That
    holds for an issue that ends with no post as well (a test task, a merged
    fix, a post that breaks a rule): state['known_read'] keeps the updated_at
    it was read at. Until 1 Nov only a posted issue was remembered, so every
    pass read the comments of every other one again (#5184).
    """
    loop = asyncio.get_running_loop()
    titles = _BotTitles(forum, me_id)     # this pass's one list of its posts (#4332)
    issues = await loop.run_in_executor(None, github_open_findings, get)
    rec = state.setdefault('issues', {})
    retired = state.setdefault('known_retired', {})
    read = state.setdefault('known_read', {})
    for key in [k for k in read if int(k) not in issues and k not in rec and k not in retired]:
        read.pop(key, None)
        state['_dirty'] = True

    def unposted(key, mark):
        # Read at this update time and left with no post (mark), or with the
        # post already up kept as it was (mark + '|kept').
        if read.get(key) != mark:
            read[key] = mark
            state['_dirty'] = True

    async def archive(key, have, fix, closed=False, thread=None):
        # closed: the issue is off the list (closed, unlabelled, moved or
        # deleted), so its coming back is a reopen and revives this post.
        if have:
            if thread is None:
                thread = await _recorded_forum_thread(forum, rec, key, me_id, allow_missing=True)
            if thread is None or (thread and not thread.archived and not await _main_task_archive_state(forum, thread, True)):
                return False
            retired[key] = dict(have, fix=fix)
            if closed:
                retired[key]['closed'] = True
            rec.pop(key)
            removed.append(int(key))
            state['_dirty'] = True
            if save:
                try:
                    save(state)
                except OSError:
                    rec[key] = have
                    retired.pop(key, None)
                    raise
        return True
    async def _delete_known(key, records, why, thread=None):
        # A shipped finding's post is deleted, open or archived (#8242). Only
        # a post plainly the bot's own: one that is not stays, said once.
        if thread is None:
            thread = await _recorded_forum_thread(forum, records, key, me_id, allow_missing=True)
        if thread is None:
            if key not in _UNSURE_SAID:
                _UNSURE_SAID.add(key)
                log('known issues: the post for #%s is not plainly the bot\'s own '
                    'post, or Discord did not answer, so it is not deleted yet '
                    '(%s); it is tried again every pass' % (key, why))
            return False
        if thread:
            try:
                await _forum_drop(forum, thread.id, titles)
            except discord.HTTPException:
                return False
        records.pop(key, None)
        _UNSURE_SAID.discard(key)
        removed.append(int(key))
        state['_dirty'] = True
        if save:
            save(state)
        log('known issues: deleted the post for #%s: %s' % (key, why))
        return True

    # Records from before #known-issues was a forum point at messages in a
    # channel that is gone: they are forgotten, not deleted again.
    for key, have in list(rec.items()):
        if have.get('channel_id') != getattr(forum, 'id', None) or 'thread_id' not in have:
            rec.pop(key, None)
            state['_dirty'] = True
    for key in await gone_posts(forum, rec, titles):
        log('known issues: the post for #%s is gone from Discord; its issue is read again' % key)
        rec.pop(key, None)
        read.pop(key, None)
        state['_dirty'] = True
    for key, have in list(retired.items()):
        if have.get('channel_id') != getattr(forum, 'id', None) or type(have.get('thread_id')) is not int:
            retired.pop(key, None)
            state['_dirty'] = True
    if state.pop('known_changed', None) is not None:
        state['_dirty'] = True      # the merged pull requests the old rule kept

    posted, edited, removed, listed = [], [], [], set()
    # An archived post whose issue then closes as completed (shipped) is
    # deleted: a shipped finding is no known issue, and an archived post
    # still shows in the forum's list (Patrick, 7 Dec, #8242). Any other
    # close is remembered, so a reopen restores the same post. A record from
    # before 7 Dec whose close was remembered without how it closed is read
    # once for that.
    for key, have in list(retired.items()):
        if int(key) in issues or have.get('how'):
            continue
        if not have.get('closed'):
            gone = await loop.run_in_executor(None, finding_gone, int(key), get)
            if gone != 'it is closed':
                continue
        issue = await loop.run_in_executor(None, github_issue, int(key), get)
        how = issue.get('state_reason') or 'completed'
        if issue.get('state') == 'closed' and how == 'completed':
            if await _delete_known(key, retired, 'its issue closed as completed'):
                read.pop(key, None)
            continue
        have['closed'] = True
        if issue.get('state') == 'closed':
            have['how'] = how
        read.pop(key, None)
        state['_dirty'] = True
    # Why each issue that is not listed is not, said when its post comes
    # down. Ten posts came down and went back up as a set several times
    # before 26 Oct with no line saying why (#3140).
    why = {}
    for num in sorted(issues):
        key = str(num)
        issue = issues[num]
        have = rec.get(key)
        if (have and have.get('updated') == issue.get('updated_at')
                and have.get('form') == KNOWN_FORM):
            listed.add(num)
            continue
        mark = '%s|%s' % (issue.get('updated_at'), KNOWN_FORM)
        if have and read.get(key) == mark + '|kept':
            listed.add(num)         # its post breaks a rule: the one up stays
            continue
        if not have and read.get(key) == mark:
            continue                # read at this update time: no post
        comments = await loop.run_in_executor(None, github_comments, num, get)
        fix = prepared_main_task(issue, comments)
        if fix and not retired.get(key, {}).get('closed') and not (have and have.get('revived_fix') == fix):
            if await archive(key, have, fix):
                unposted(key, mark)
            elif have:
                listed.add(num)
            continue
        post = known_of(issue, comments)
        title, body, tags = post or ('', '', issue_tags(issue))
        taken = [v.get('sig', '').split('\n')[0] for k, v in rec.items() if k != key]
        # With no "Known issue:" comment there are no words to post, so
        # nothing goes up whether the rules are checked or not: the bot never
        # writes a post's words itself (known_of).
        held, settled = await refuse_off_loop(state, 'known', num, post_problems(
                'known', title, body, issue=issue, written=post is not None,
                has_task=False, taken_titles=taken), say)
        if held or post is None:
            if have:
                listed.add(num)     # the post already up stays as it was
            why[key] = 'its post breaks a rule'
            if settled:             # a refusal GitHub did not take is said again
                unposted(key, mark + ('|kept' if have else ''))
            continue
        listed.add(num)
        if read.pop(key, None) is not None:
            state['_dirty'] = True
        sig = _sig(title, body, tags)
        if have and have.get('form') != KNOWN_FORM and have.get('sig') == sig:
            # An old run could delete the post and stop before saving its
            # record. Verify a migrated record even when its words match.
            thread = await _recorded_forum_thread(forum, rec, key, me_id, allow_missing=True)
            if thread is False:
                rec.pop(key)
                state['_dirty'] = True
                have = None
            elif thread is None:
                continue
        revived_fix = None
        if not have and key in retired:
            old = await _recorded_forum_thread(forum, retired, key, me_id, allow_missing=True)
            if old is None:
                continue     # uncertain access or ownership: leave it alone
            if old is False:
                revived_fix = retired.pop(key).get('fix')
                state['_dirty'] = True
            else:
                if old.locked or (old.archived and not await _main_task_archive_state(forum, old, False)):
                    continue
                have = rec[key] = retired.pop(key)
                have['revived_fix'] = have.pop('fix', None)
                have.pop('closed', None)
                state['_dirty'] = True
                if save:
                    save(state)
        if have:
            if have.get('sig') != sig:
                try:
                    if not await _forum_edit(forum, have['thread_id'], title, body, tags):
                        have = None
                        rec.pop(key, None)
                    else:
                        edited.append(num)
                except discord.HTTPException:
                    continue
            if have:
                have.update(sig=sig, updated=issue.get('updated_at'),
                            form=KNOWN_FORM)
                state['_dirty'] = True
                continue
        th = await _forum_post(forum, title, body, tags, me_id, titles)
        rec[key] = {'thread_id': th.id, 'channel_id': forum.id, 'sig': sig,
                    'updated': issue.get('updated_at'), 'form': KNOWN_FORM}
        if revived_fix:
            rec[key]['revived_fix'] = revived_fix
        state['_dirty'] = True
        if save:
            save(state)      # straight away, so a crash cannot double it
        posted.append(num)
    # An issue the label lists left out is read itself before its post comes
    # down (finding_gone). Every read is made before anything is taken down,
    # so a read that fails fails the pass with every post still up.
    for key in list(rec):
        if int(key) in listed or int(key) in issues:
            continue                # listed, or not for a reason found above
        gone = await loop.run_in_executor(None, finding_gone, int(key), get)
        if gone is None:
            log('known issues: the open findings GitHub listed left out #%s, '
                'which is still open and labelled; its post stays' % key)
            listed.add(int(key))
        else:
            why[key] = gone
    # A post whose issue closed as completed (shipped) is deleted at once,
    # receipt or none: Close-ShippedIssues.ps1 writes the Dev receipt only on
    # an open issue, so a closed one never gets one, and until 7 Dec such a
    # post waited for it for good (#8242). Every other way off the list (a
    # close that is not completed, a label taken off, a move, a deletion)
    # archives the post, so its replies stay and the issue coming back
    # brings the same post back; until 7 Dec those deleted it too (the
    # Whiterun market post, 6 Dec).
    for key, have in list(rec.items()):
        if int(key) in listed:
            continue
        reason = why.get(key, 'no reason was recorded')
        thread = await _recorded_forum_thread(forum, rec, key, me_id, allow_missing=True)
        if thread is None:
            if key not in _UNSURE_SAID:
                _UNSURE_SAID.add(key)
                log('known issues: the post for #%s is not plainly the bot\'s own '
                    'post, or Discord did not answer, so it is not archived yet '
                    '(%s); it is tried again every pass' % (key, reason))
            continue
        fix = how = None
        if reason == 'it is closed':
            issue = await loop.run_in_executor(None, github_issue, int(key), get)
            how = issue.get('state_reason') or 'completed'
            if how == 'completed':
                if await _delete_known(key, rec, 'its issue closed as completed', thread):
                    read.pop(key, None)
                continue
            reason = 'it was closed as %s' % how.replace('_', ' ')
            comments = await loop.run_in_executor(None, github_comments, int(key), get)
            fix = prepared_main_task(issue, comments)
        if not await archive(key, have, fix, closed=True, thread=thread):
            continue
        if how:
            retired[key]['how'] = how
        _UNSURE_SAID.discard(key)
        read.pop(key, None)
        log('known issues: archived the post for #%s: %s' % (key, reason))
    return posted, edited, removed


async def test_tasks_once(forum, state, get=None, save=None, me_id=None, now=None,
                         say=None):
    """
    One pass over #test-tasks. An issue closed as fixed gets a post when it
    was closed after state['since'] (set to now on the first pass, so nothing
    from before this began floods in), or when its latest "Test task:"
    comment was written after since. Every post is tagged Main (TASK_TAG).
    A rewritten comment edits the post, and so does a record made with an
    older form of the post (TASK_FORM), once. An issue that is reopened
    loses its active post. An explicit non-completed closure archives a
    verified post and keeps its history for a subsequent completed fix.
    An issue whose last test task
    says Server: Dev, from the day
    #dev-test-tasks began (state['dev_since']), gets no post here: it is
    in #dev-test-tasks. A post refused for a rule that rests on something
    outside the issue (no main Release carries the fix yet; another issue's
    post holds the title) is read again when that changes, though the issue
    itself has not (#8128). Returns the issue numbers posted, edited and
    removed.
    """
    loop = asyncio.get_running_loop()
    titles = _BotTitles(forum, me_id)     # this pass's one list of its posts (#4332)
    # The newest main Release, read once a pass and only when asked: what a
    # refusal for "not in the latest main release" was checked against is
    # kept in state['refused_main'] (issue number: that Release's tag).
    release = {}
    checked = state.setdefault('refused_main', {})
    for key in [k for k in checked if 'main:' + k not in (state.get('refused') or {})]:
        checked.pop(key, None)      # its refusal was lifted or forgotten
        state['_dirty'] = True

    async def main_tag():
        if 'tag' not in release:
            try:
                release['tag'] = await loop.run_in_executor(
                    None, latest_main_release, get or _github_get)
            except Exception:
                release['tag'] = None    # not known: nothing is read again for it
        return release['tag']

    def taken_titles(key):
        return [v.get('sig', '').split('\n')[0] for k, v in rec.items() if k != key]

    async def outside_changed(key):
        # Whether a refusal said for this issue rests on a fact that has
        # changed since: a newer main Release than the one it was checked
        # against, or a title no other issue's post holds any more. The read
        # mark is the issue's update time, which neither of these moves, so
        # until 6 Dec such a post was never read again: 44 Main test tasks
        # stayed refused as "not in the latest main release" after a main
        # Release carried their fixes (#6711's among them).
        said = (state.get('refused') or {}).get('main:' + key)
        if not said:
            return False
        rules = said.split('\n')
        if NOT_IN_MAIN in rules:
            now = await main_tag()
            if now is not None and checked.get(key) != now:
                return True
        for rule in rules:
            m = DUPLICATE_RULE.match(rule)
            if m and m.group(1) not in taken_titles(key):
                return True
        return False
    dev_since = state.get('dev_since')
    since = state.get('since')
    if not since:
        state['since'] = since = now or _utc_stamp()
        state['_dirty'] = True
    rec = state.setdefault('tasks', {})

    async def broken(num, issue, comments, post):
        # The rules check before a #test-tasks post goes up or is edited:
        # (held, settled), as refuse_off_loop gives them.
        task = main_task_of(issue, comments, dev_since)
        if task is None:
            return False, True  # no post is made of it (task_post_of)
        timeline = await loop.run_in_executor(None, github_timeline, num, get)
        prs, commits = await loop.run_in_executor(None, fix_refs, timeline, get)
        # And the merges its comments name, as Close-ShippedIssues reads
        # them (#8223).
        commits = list(commits) + [c for c in fix_commits_said(comments) if c not in commits]
        tag = await main_tag()
        inmain = await loop.run_in_executor(None, fix_in_main, prs, commits, get, tag)
        # With nothing naming a fix, no newer Release can change the answer,
        # so it is not remembered against one (#8223).
        named = bool(prs or commits)
        if inmain is False and tag and named:
            if checked.get(str(num)) != tag:
                checked[str(num)] = tag
                state['_dirty'] = True
        elif checked.pop(str(num), None) is not None:
            state['_dirty'] = True
        return await refuse_off_loop(state, 'main', num, post_problems(
            'main', post[0], post[1],
            server=task_server_line(issue, comments, task[4]),
            fix_in_main=inmain, fix_named=named,
            taken_titles=taken_titles(str(num)),
            require_filters=_new_handwritten_task(task, comments)), say)

    closed = await loop.run_in_executor(None, github_closed_since, since, get)
    # Each closed issue read at its update time and left with no post (or
    # with the post up kept as it was, '|kept'), so it is read again only
    # once it changes. Until 1 Nov only a posted issue was remembered, and
    # every pass read the comments of every other issue closed since 'since'
    # again: about 1,200 calls a pass, the whole hourly allowance in four
    # passes (#4331, #5184).
    read = state.setdefault('tasks_read', {})
    for key in [k for k in read if int(k) not in closed]:
        read.pop(key, None)
        state['_dirty'] = True
    for key in await gone_posts(forum, rec, titles):
        log('test tasks: the post for #%s is gone from Discord; its issue is read again' % key)
        rec.pop(key, None)
        read.pop(key, None)
        state['_dirty'] = True

    def unposted(key, mark):
        if read.get(key) != mark:
            read[key] = mark
            state['_dirty'] = True

    posted, edited, removed = [], [], []

    async def post_new(num, issue, post):
        title, body, tags = post
        th = await _forum_post(forum, title, body, tags, me_id, titles)
        rec[str(num)] = {'thread_id': th.id, 'channel_id': forum.id, 'sig': _sig(*post),
                         'updated': issue.get('updated_at'), 'form': TASK_FORM}
        state['_dirty'] = True
        if save:
            save(state)
        posted.append(num)

    def save_transition(have, previous):
        state['_dirty'] = True
        if save:
            try:
                save(state)
            except OSError:
                # A later pass must reconcile the old durable receipt.
                have.clear()
                have.update(previous)
                raise

    def assigned_threads():
        return {row.get('thread_id') for row in rec.values()}

    def record_revision(key, thread, attempt):
        have = rec[key]
        previous = have.copy()
        have.clear()
        have.update(thread_id=thread.id, channel_id=forum.id,
                    sig=_sig(*attempt['post']), updated=attempt['updated'], form=TASK_FORM)
        save_transition(have, previous)
        posted.append(int(key))

    async def reconcile_revision(key):
        have = rec[key]
        if not me_id or have.get('channel_id') != forum.id:
            return
        attempt = have['revision']
        th = await _find_main_revision(forum, key, attempt, me_id, assigned_threads())
        if th is not None:
            record_revision(key, th, attempt)

    async def post_revision(key, issue, post, filters):
        if task_tag_of(forum, TASK_TAG) is None:
            return
        have = rec[key]
        previous = have.copy()
        attempt = {'token': uuid.uuid4().hex, 'post': post, 'updated': issue.get('updated_at')}
        if filters:
            attempt['filters'] = list(filters)
        have['revision'] = attempt
        save_transition(have, previous)
        embed = discord.Embed(description=filter_line(filters) if filters else None)
        embed.set_footer(text=_main_revision_marker(key, attempt))
        title, body, tags = post
        if filters:
            tags = tags + [filters[0]]
        try:
            made = await _create_forum_post(forum, title, body, tags, embed=embed)
        except (discord.HTTPException, OSError, asyncio.TimeoutError):
            log('test tasks: revised post for #%s awaits Discord confirmation' % key)
            return
        th = getattr(made, 'thread', None)
        msg = getattr(made, 'message', None)
        if (th is not None and msg is not None
                and _matches_main_revision(forum, th, attempt, me_id, assigned_threads())
                and _matches_main_revision_message(msg, th, key, attempt, me_id)):
            record_revision(key, th, attempt)
        else:
            log('test tasks: revised post for #%s awaits Discord confirmation' % key)

    async def withdraw(key):
        have = rec[key]
        if have.get('revision'):
            await reconcile_revision(key)
        thread = await _recorded_forum_thread(forum, rec, key, me_id)
        if thread is None:
            return
        if thread.archived:
            if have.get('withdrawal') != 'pending':
                return  # staff or Discord had already archived the post
        else:
            # Persist the intent before Discord changes, so a restart can
            # distinguish a bot withdrawal from an unrelated archive.
            previous = have.copy()
            have['withdrawal'] = 'pending'
            save_transition(have, previous)
            if not await _main_task_archive_state(forum, thread, True):
                return
        have['withdrawal'] = 'archived'
        state['_dirty'] = True
        removed.append(int(key))

    async def restore(key, issue):
        if issue.get('state') != 'closed' or issue.get('state_reason') != 'completed':
            return
        have = rec[key]
        if have.get('revision'):
            await reconcile_revision(key)
            return
        thread = await _recorded_forum_thread(forum, rec, key, me_id)
        if thread is None or getattr(thread, 'locked', None) is not False:
            return
        num = int(key)
        comments = await loop.run_in_executor(None, github_comments, num, get)
        post = task_post_of(issue, comments, dev_since)
        if post is None or (await broken(num, issue, comments, post))[0]:
            return
        if _sig(*post) != have['sig']:
            # Revised instructions need a new active post. Keep every earlier
            # archived discussion intact, including versions with this title.
            filters = None
            if not task_filters(post[1]):
                try:
                    filters = message_filters(await thread.fetch_message(thread.id))
                except ValueError as e:
                    log('test tasks: post %s has invalid existing filters: %s' % (thread.id, e))
                except discord.HTTPException:
                    return
            if not thread.archived and not await _main_task_archive_state(forum, thread, True):
                return
            await post_revision(key, issue, post, filters)
            return
        was_archived = thread.archived
        if was_archived and not await _main_task_archive_state(forum, thread, False):
            return
        previous = have.copy()
        have.pop('withdrawal')
        have.update(updated=issue.get('updated_at'), form=TASK_FORM)
        save_transition(have, previous)
        if was_archived:
            edited.append(num)

    for num in sorted(closed):
        key = str(num)
        issue = closed[num]
        have = rec.get(key)
        if (issue.get('state_reason') or 'completed') != 'completed':
            if have:
                await withdraw(key)
            continue
        if have and have.get('withdrawal'):
            await restore(key, issue)
            continue
        if (have and have.get('updated') == issue.get('updated_at')
                and have.get('form') == TASK_FORM):
            continue
        mark = '%s|%s' % (issue.get('updated_at'), TASK_FORM)
        if (read.get(key) == (mark + '|kept' if have else mark)
                and not await outside_changed(key)):
            continue                # read at this update time: nothing to do
        comments = await loop.run_in_executor(None, github_comments, num, get)
        task = test_task_of(issue, comments, dev_since)
        new_enough = (str(issue.get('closed_at') or '') >= since
                      or (task is not None and task[2] >= since))
        if not have and not new_enough:
            unposted(key, mark)
            continue
        post = task_post_of(issue, comments, dev_since)
        if post is None:
            # Not a finding and no Main test task: none was written, or the
            # one there was taken back (its comment no longer starts "Test
            # task:"), or it is a Dev one, which is #dev-test-tasks'. A post
            # already here goes: it is no longer a test task for testers.
            if have:
                try:
                    await _forum_drop(forum, have['thread_id'], titles)
                except discord.HTTPException:
                    continue
                rec.pop(key, None)
                state['_dirty'] = True
                removed.append(num)
            unposted(key, mark)
            continue
        title, body, tags = post
        sig = _sig(title, body, tags)
        if not have or have.get('sig') != sig:
            held, settled = await broken(num, issue, comments, post)
            if held:
                if settled:         # a refusal GitHub did not take is said again
                    unposted(key, mark + ('|kept' if have else ''))
                continue            # not posted, and a post already up keeps its text
        if read.pop(key, None) is not None:
            state['_dirty'] = True
        if have:
            if have.get('sig') != sig:
                try:
                    if await _forum_edit(forum, have['thread_id'], title, body, tags):
                        edited.append(num)
                    else:
                        rec.pop(key, None)     # deleted by hand: confirmed
                        state['_dirty'] = True
                        continue
                except (discord.HTTPException, _TaskRequirementsError):
                    continue
            have.update(sig=sig, updated=issue.get('updated_at'), form=TASK_FORM)
            state['_dirty'] = True
            continue
        await post_new(num, issue, post)
    for key, have in list(rec.items()):
        if int(key) in closed:
            continue
        try:
            issue = await loop.run_in_executor(None, github_issue, int(key), get)
        except urllib.error.HTTPError as e:
            if e.code not in (404, 410) or have.get('withdrawal'):
                continue    # preserve the post when its issue is unknown
            # Deleted: it is in no list any more, so only this read finds it.
            try:
                await _forum_drop(forum, have['thread_id'], titles)
            except discord.HTTPException:
                continue
            rec.pop(key, None)
            state['_dirty'] = True
            removed.append(int(key))
            continue
        except Exception:
            continue            # not read this pass: the post stays as it is
        if (issue.get('state') == 'closed'
                and (issue.get('state_reason') or 'completed') != 'completed'):
            await withdraw(key)
        elif issue.get('state') == 'open' and have.get('revision'):
            await withdraw(key)
        elif have.get('withdrawal'):
            await restore(key, issue)
        elif issue.get('state') == 'open':
            try:
                await _forum_drop(forum, have['thread_id'], titles)
            except discord.HTTPException:
                continue
            rec.pop(key, None)
            state['_dirty'] = True
            removed.append(int(key))
        elif (have.get('updated') != issue.get('updated_at')
                or have.get('form') != TASK_FORM):
            # Closed before since, and changed since the last pass (an adopted
            # post whose comment was rewritten) or made with an older form of
            # the post: brought up to date.
            comments = await loop.run_in_executor(None, github_comments, int(key), get)
            post = task_post_of(issue, comments, dev_since)
            if post is None:
                # Its test task was taken back: the post goes, as above.
                try:
                    await _forum_drop(forum, have['thread_id'], titles)
                except discord.HTTPException:
                    continue
                rec.pop(key, None)
                state['_dirty'] = True
                removed.append(int(key))
                continue
            sig = _sig(*post)
            if have.get('sig') != sig and (await broken(int(key), issue, comments, post))[0]:
                continue
            if have.get('sig') != sig:
                try:
                    if await _forum_edit(forum, have['thread_id'], *post):
                        edited.append(int(key))
                except (discord.HTTPException, _TaskRequirementsError):
                    continue
            have['sig'] = sig
            have['updated'] = issue.get('updated_at')
            have['form'] = TASK_FORM
            state['_dirty'] = True
    return posted, edited, removed


async def dev_tasks_once(forum, state, get=None, save=None, me_id=None, now=None,
                        say=None):
    """
    One pass over #dev-test-tasks, found by the id the setup recorded. An
    issue, open or closed, with a "Test task:" comment saying Server: Dev
    gets a post tagged Dev from its last one (dev_task_of), written for
    developers (dev_render: the issue, its pull requests and commits,
    labels, build, and the whole test task, over as many messages as it
    takes); it goes when that comment is taken back, and stays beside a
    Main one. A rewritten comment, or any other change to the issue that
    changes the post, edits it.

    The first pass sets state['dev_since'] to now: nothing written before it
    counts as a dev test task, so nothing from before floods in and no post
    already in #test-tasks moves. Each pass reads only the issues GitHub says
    changed since the last (state['dev_seen'], GitHub's own update time of
    the last issue read), so an untouched issue costs nothing. An issue
    Discord refused is read again on the next pass.
    Returns the issue numbers posted, edited and removed.
    """
    loop = asyncio.get_running_loop()
    titles = _BotTitles(forum, me_id)     # this pass's one list of its posts (#4332)
    since = state.get('dev_since')
    if not since:
        state['dev_since'] = since = now or _utc_stamp()
        state['_dirty'] = True
    mark = state.get('dev_seen') or since
    rec = state.setdefault('dev', {})
    read = state.setdefault('dev_read', {})
    changed = await loop.run_in_executor(None, github_changed_since, mark, get)
    for key in await gone_posts(forum, rec, titles):
        # Only a changed issue is read, so a gone post's issue is read here.
        if int(key) not in changed:
            try:
                changed[int(key)] = await loop.run_in_executor(
                    None, github_issue, int(key), get)
            except Exception:
                # Not read this pass: asked again on the next one.
                thread_deleted(getattr(forum, 'id', None), rec[key].get('thread_id'))
                continue
        log('dev test tasks: the post for #%s is gone from Discord; its issue is '
            'read again' % key)
        rec.pop(key, None)
        read.pop(key, None)
        state['_dirty'] = True
    posted, edited, removed, refused = [], [], [], []
    newest = mark
    for num in sorted(changed):
        key = str(num)
        issue = changed[num]
        upd = str(issue.get('updated_at') or '')
        newest = max(newest, upd)
        have = rec.get(key)
        if read.get(key) == upd and (not have or have.get('form') == DEV_FORM):
            continue            # read at this update time on an earlier pass
        comments = await loop.run_in_executor(None, github_comments, num, get)
        task = dev_task_of(issue, comments, since)
        if task is not None and checked_since(comments, task[3]):
            task = None         # checked and passed: the post comes down
        post = None
        if task is not None:
            taken = [v.get('sig', '').split('\n')[0] for k, v in rec.items() if k != key]
            held, settled = await refuse_off_loop(state, 'dev', num, post_problems(
                    'dev', task[0], task[1], server=task[2],
                    taken_titles=taken, require_filters=_new_handwritten_task(task, comments)), say)
            if held:
                if settled:
                    read[key] = upd     # the post already up, if any, keeps its text
                    state['_dirty'] = True
                else:
                    refused.append(upd)  # a refusal GitHub did not take is said again
                continue
            timeline = await loop.run_in_executor(None, github_timeline, num, get)
            refs = await loop.run_in_executor(None, fix_refs, timeline, get)
            post = dev_render(issue, task, *refs)
        try:
            if post is None:
                if have:
                    await _forum_drop(forum, have['thread_id'], titles)
                    rec.pop(key, None)
                    removed.append(num)
            else:
                title, body, tags = post
                sig = _sig(title, body, tags)
                chunks = dev_chunks(body)
                if have and have.get('sig') != sig:
                    got = []

                    async def follow(t, was=have.get('more') or [], rest=chunks[1:]):
                        # While the post is open: an archived one refuses
                        # every message (#4228).
                        got.append(await _sync_more(t, rest, was))
                    if await _forum_edit(forum, have['thread_id'], title, chunks[0], tags,
                                         then=follow):
                        have['more'] = got[0]
                        edited.append(num)
                    else:
                        rec.pop(key, None)     # deleted by hand: made again
                        have = None
                if have:
                    have.update(sig=sig, updated=upd, form=DEV_FORM)
                else:
                    th, more = await _dev_post(forum, title, chunks, tags, me_id, titles)
                    rec[key] = {'thread_id': th.id, 'channel_id': forum.id,
                                'more': more, 'sig': sig, 'updated': upd,
                                'form': DEV_FORM}
                    if save:
                        save(state)    # straight away, so a crash cannot double it
                    posted.append(num)
        except (discord.HTTPException, _TaskRequirementsError):
            refused.append(upd)
            continue
        read[key] = upd
        state['_dirty'] = True
    # A deleted issue is in no changed list, so its post would stay for good
    # (#5197: six did). Once an hour every post whose issue this pass did not
    # read asks GitHub whether its issue is still there.
    stamp = now or _utc_stamp()
    if (state.get('dev_swept') or '') <= _hours_before(stamp, DEV_SWEEP_HOURS):
        for key, have in list(rec.items()):
            if int(key) in changed:
                continue
            try:
                gone = await loop.run_in_executor(None, issue_deleted, int(key), get)
            except Exception:
                continue        # not read this hour: asked again next hour
            if not gone:
                continue
            try:
                await _forum_drop(forum, have['thread_id'], titles)
            except discord.HTTPException:
                continue
            rec.pop(key, None)
            read.pop(key, None)
            removed.append(int(key))
        state['dev_swept'] = stamp
        state['_dirty'] = True
    # GitHub's since is inclusive, so the next pass starts at the newest
    # update read, or at the oldest one Discord refused, to try it again.
    mark = min([newest] + refused)
    if state.get('dev_seen') != mark:
        state['dev_seen'] = mark
        state['_dirty'] = True
    for key in [k for k, v in read.items() if v < mark]:
        read.pop(key, None)
        state['_dirty'] = True
    return posted, edited, removed


async def forum_check(forum, records, me_id=None, apply=False):
    """
    The duplicates in one of the three forums, and with apply, gone. records
    maps a thread id to the issue whose post it is (known-issues.json). Two
    posts of the bot's with the same title are one too many: the one an issue
    owns is kept, or the oldest when none is, and the rest are deleted. Two
    posts that two issues own under one title are said and left: both issues
    carry the same test task, which is fixed on the issues. Returns the lines
    it says.
    """
    lines, by_title = [], {}
    threads = await _bot_threads(forum, me_id)
    for th in threads:
        by_title.setdefault(str(getattr(th, 'name', '')), []).append(th)
    owned = [th for th in threads if th.id in records]
    lines.append('#%s: %d post(s) of the bot\'s, %d owned by an issue'
                 % (getattr(forum, 'name', '?'), len(threads), len(owned)))
    gone = 0
    for title in sorted(by_title):
        group = by_title[title]
        if len(group) < 2:
            continue
        mine = [th for th in group if th.id in records]
        keep = mine or group[:1]
        extra = [th for th in group if th not in keep]
        lines.append('  "%s": %d posts; keeps %s%s' % (
            title, len(group),
            ', '.join('%d (#%s)' % (th.id, records.get(th.id, '-')) for th in keep),
            '; two issues own this title, fix it on the issues' if len(mine) > 1 else ''))
        for th in extra:
            if apply:
                await th.delete()
                gone += 1
                lines.append('    deleted %d' % th.id)
            else:
                lines.append('    would delete %d' % th.id)
    if apply:
        lines.append('  %d deleted' % gone)
    return lines


def forum_records(state):
    """{thread id: issue number} for each of the three forums' records."""
    def of(part):
        return dict((int(v['thread_id']), int(k)) for k, v in
                    (state.get(part) or {}).items()
                    if isinstance(v, dict) and v.get('thread_id'))
    return {'known': of('issues'), 'tasks': of('tasks'), 'dev': of('dev')}


def adopt_task(number, thread_id, path=None):
    """Records a test task post made by hand (--post-task) as issue number's,
       so later passes edit it and take it down if the issue reopens. Run
       with the bot stopped: the running bot holds the file in memory."""
    path = path or KNOWN_STATE
    state = _state_read(path)
    if state is None:
        raise RuntimeError('%s will not read; nothing was changed' % path)
    state.setdefault('tasks', {})[str(int(number))] = {
        'thread_id': int(thread_id), 'channel_id': None, 'sig': '', 'updated': ''}
    _state_write(path, state)
    return 'issue %d now owns test task post %d' % (int(number), int(thread_id))
