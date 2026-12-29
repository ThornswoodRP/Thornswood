"""
What people send in on the site's public report page.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import hashlib
import json
import os
import re
import traceback

import discord

from bot_core import (DATA_DIR, REPORTS_AT_ONCE, REPORTS_EVERY, REPORTS_FILE,
    _state_write, as_typed, client, log)
from bot_staff_channel import _trouble_channel

REPORT_POSTS = os.path.join(DATA_DIR, 'report-posts.json')
# Which sources have had their copies from before #6803 looked for (#4308).
REPORT_LOOKED = os.path.join(DATA_DIR, 'report-copies-looked.json')
PRAYERS_FILE = os.path.join(os.path.dirname(REPORTS_FILE), 'prayers.json')
PRAYER_POSTS = os.path.join(DATA_DIR, 'prayer-posts.json')


def copy_key(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def source_key(kind, path):
    return copy_key(kind + '\n' + os.path.normcase(os.path.abspath(path)))


def copy_post_valid(post):
    """One confirmed receipt or durable uncertain attempt, never both."""
    if not isinstance(post, dict) or type(post.get('channel')) is not int or post['channel'] <= 0:
        return False
    if set(post) == {'channel', 'message'}:
        return type(post['message']) is int and post['message'] > 0
    return (set(post) == {'channel', 'attempt', 'cursor'}
            and isinstance(post['attempt'], str) and len(post['attempt']) == 32
            and all(c in '0123456789abcdef' for c in post['attempt'])
            and type(post['cursor']) is int and post['cursor'] >= 0)


def copy_state(path):
    try:
        with open(path, encoding='utf-8') as f:
            state = json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as e:
        log('staff copies: cannot read %s (%s)' % (path, type(e).__name__))
        return None
    if not isinstance(state, dict) or not all(
            isinstance(posts, dict) and all(copy_post_valid(post) for post in posts.values())
            for posts in state.values()):
        log('staff copies: invalid message index in %s' % path)
        return None
    return state


def remember_copy(state, source, key, msg):
    state.setdefault(source, {})[key] = {'channel': msg.channel.id, 'message': msg.id}


async def forget_copies(state, source, present, client):
    """Delete only saved IDs, after the last retained member of a summary expires."""
    posts = state.get(source, {})
    changed = False
    groups = {}
    for key, post in posts.items():
        if 'message' in post:
            groups.setdefault((post['channel'], post['message']), []).append(key)
    for (channel, message), keys in groups.items():
        expired = [key for key in keys if key not in present]
        if not expired:
            continue
        if not any(key in present for key in keys):
            ch = client.get_channel(channel)
            if ch is None:
                continue
            try:
                await ch.get_partial_message(message).delete()
            except discord.NotFound:
                log('staff copies: linked message already removed')
            except Exception as e:
                log('staff copies: message removal failed (%s)' % type(e).__name__)
                continue
        for key in expired:
            del posts[key]
        changed = True
    # Unresolved pending attempts stay indexed even after source expiry: they
    # may name a private message that still needs to be found and removed.
    if changed and not posts:
        del state[source]
    return changed


_COPY_NOTICES = set()
COPY_HISTORY_PAGE = 100


def copy_notice(key, text):
    """An actionable diagnostic once per condition, never a delivery receipt."""
    if key in _COPY_NOTICES:
        return False
    _COPY_NOTICES.add(key)
    log(text)
    return True


def copy_marker(attempt):
    return '\n-# Copy reference: ' + attempt


async def reconcile_copies(state, source, client):
    """Find pending attempts by exact bot-owned marker in the captured channel.

    Missing or incomplete history never proves a send was refused. A bounded
    page advances the cursor, but an unresolved attempt is never resent.
    """
    posts = state.get(source, {})
    attempts = {}
    for key, post in posts.items():
        if 'attempt' in post:
            attempts.setdefault(post['attempt'], []).append(key)
    changed = False
    for attempt, keys in attempts.items():
        post = posts[keys[0]]
        ch = client.get_channel(post['channel'])
        found, cursor = None, post['cursor']
        try:
            if ch is None:
                raise RuntimeError('captured channel is unavailable')
            async for msg in ch.history(limit=COPY_HISTORY_PAGE,
                                        after=discord.Object(id=cursor), oldest_first=True):
                cursor = max(cursor, msg.id)
                if (getattr(getattr(msg, 'author', None), 'id', None) == client.user.id
                        and getattr(getattr(msg, 'channel', None), 'id', None) == post['channel']
                        and str(getattr(msg, 'content', '')).endswith(copy_marker(attempt))):
                    found = msg
                    break
        except Exception as e:
            copy_notice((source, attempt, 'history'),
                        'staff copies: pending %s cannot read captured channel %s (%s); '
                        'delivery remains uncertain and will not be resent.'
                        % (attempt, post['channel'], type(e).__name__))
            continue
        if found is not None:
            for key in keys:
                remember_copy(state, source, key, found)
            changed = True
        else:
            for key in keys:
                if posts[key]['cursor'] != cursor:
                    posts[key]['cursor'] = cursor
                    changed = True
            copy_notice((source, attempt, 'pending'),
                        'staff copies: no confirmed message for pending %s in channel %s; '
                        'delivery remains uncertain and will not be resent. Check its copy reference.'
                        % (attempt, post['channel']))
    return changed


async def send_copy(path, state, source, keys, text, client, *, channel_getter=None):
    """Persist intent before sending; acknowledge only a confirmed saved receipt."""
    ch = (channel_getter or _trouble_channel)()
    if ch is None:
        copy_notice((source, 'channel'),
                    'staff copies: no staff channel is available; nothing was sent. '
                    'Repair the staff channel configuration before the next pass.')
        return False
    member = getattr(getattr(ch, 'guild', None), 'me', None)
    if member is not None:
        permissions = ch.permissions_for(member)
        can_send = (permissions.send_messages_in_threads if isinstance(ch, discord.Thread)
                    else permissions.send_messages)
        if not (permissions.view_channel and permissions.read_message_history and can_send):
            copy_notice((source, 'channel-permissions'),
                        'staff copies: staff channel permissions prevent delivery or reconciliation; '
                        'nothing was sent. Restore channel access before the next pass.')
            return False
    cursor = 0
    try:
        async for msg in ch.history(limit=1):
            cursor = msg.id
    except Exception as e:
        copy_notice((source, 'before-history'),
                    'staff copies: cannot read staff channel history (%s); nothing was sent. '
                    'Restore Read Message History before the next pass.' % type(e).__name__)
        return False
    attempt = os.urandom(16).hex()
    for key in keys:
        state.setdefault(source, {})[key] = dict(channel=ch.id, attempt=attempt, cursor=cursor)
    _state_write(path, state)  # A refusal here must prevent the outbound send.
    marker = copy_marker(attempt)
    try:
        msg = await report_say(text[:1900 - len(marker)] + marker, channel=ch, strict=True)
    except Exception as e:
        # discord.py retries the POST internally after some resets and 5xx
        # responses. Even a final 4xx says nothing about an earlier attempt.
        copy_notice((source, attempt, 'send'),
                    'staff copies: delivery %s is uncertain (%s); pending is saved '
                    'for reconciliation and will not be resent.' % (attempt, type(e).__name__))
        return False
    if (type(getattr(msg, 'id', None)) is not int or msg.id <= 0
            or getattr(getattr(msg, 'channel', None), 'id', None) != ch.id):
        copy_notice((source, attempt, 'response'),
                    'staff copies: delivery %s returned no usable receipt; it remains pending.' % attempt)
        return False
    for key in keys:
        remember_copy(state, source, key, msg)
    _state_write(path, state)  # On failure, disk still has the pending marker.
    return True



# ---------------------------------------------- copies from before #6803 --
# THE COPIES MADE BEFORE THE RECEIPTS (#4308). Until #6803 (25 Nov 2026) a
# report or staff action was copied into the staff channel and nothing kept
# its message id, so nothing could delete it when its row aged out at 365
# days or went with a deletion request. Once per source, the first time a
# watcher can read that source whole, look_for_old_copies reads the staff
# channel for the bot's own posts with no copy reference that begin with one
# of that source's headings. One that is a copy of a row still held is
# written into the index as 'old:<source>:<message id>', a receipt of its
# own, and forget_old_copies deletes it when that row goes, as forget_copies
# does a new copy. One that matches no row still held is deleted now: its row
# is gone. Every other post is left alone and counted in bot.log. The look is
# marked done in its own file only when nothing failed; otherwise it runs
# again at the next start. It is safe to run twice: a post already written
# down is skipped, and a post with no row is still a post with no row.

# Every heading report_text has written since it was first written (read
# from the history of bot.py and bot_reports.py with git log -L). Each is
# followed by what followed it in every version, so a post about a problem on
# the board ("**... reported a problem in game**, on the board as #12") is
# not one of them.
OLD_REPORT_HEADS = (
    re.compile(r'\*\*[^\n]+ sent in on the public report page\*\*, '),
    re.compile(r'\*\*[^\n]+ asked for help in game(?: on the dev server)?\*\*(?:\n|$)'),
    re.compile(r'\*\*[^\n]+ reported [^\n]+ in game(?: on the dev server)?\*\*(?:\n|$)'),
    re.compile(r'\*\*[^\n]+ reported [^\n]+ on the site\*\*[^\n]*\.(?:\n|$)'),
)


def old_report_head(content):
    return any(head.match(content) for head in OLD_REPORT_HEADS)


def _old_report_matches(content, row):
    """
    True when a report copy the bot made before #6803 is a copy of this row.
    The wording around the row has changed since the first copies, so the
    row's own words are looked for: its title as the post's second line, and
    its sender's name in the heading, each as typed or as escaped.
    """
    if content == report_text(row)[:1900]:
        return True
    lines = content.split('\n')
    title = str(row.get('title') or '').strip()
    by = str(row.get('by') or '').strip()
    titles = {title[:200], title[:300], as_typed(title, 200), as_typed(title, 300)} - {''}
    names = {by[:40], as_typed(by, 40)} - {''}
    return (len(lines) > 1 and lines[1] in titles
            and (not names or any(name in lines[0] for name in names)))


def old_copy_key(rows, render, matches):
    """Prefer exact text, then historical wording. A tie cannot prove expiry."""
    exact = {}
    for key, row in rows:
        text = render(row)
        if text:
            exact.setdefault(text, set()).add(key)

    def key(content):
        found = exact.get(content)
        if not found:
            found = {k for k, row in rows if matches(content, row)}
        if len(found) > 1:
            raise ValueError('ambiguous staff copy')
        return next(iter(found), None)
    return key


def old_report_key(rows):
    return old_copy_key([(copy_key(str(r['id'])), r) for r in rows if isinstance(r, dict) and r.get('id')],
                        lambda row: report_text(row)[:1900], _old_report_matches)


# The first receipt-bearing source merged at this instant. A newer bot
# message without a receipt is never evidence that a legacy row expired.
OLD_COPY_END = discord.utils.time_snowflake(
    datetime.datetime(2026, 11, 25, 9, 53, 11, tzinfo=datetime.timezone.utc))


def copies_looked(path):
    """The sources whose old copies were looked for. An unreadable file is
    an empty one: the look is safe to run again."""
    try:
        with open(path, encoding='utf-8') as f:
            looked = json.load(f)
    except FileNotFoundError:
        return set()
    except (OSError, ValueError) as e:
        log('staff copies: cannot read %s (%s); the look for old copies runs again'
            % (path, type(e).__name__))
        return set()
    if not isinstance(looked, list) or not all(isinstance(s, str) for s in looked):
        log('staff copies: %s is not a list of sources; the look for old copies runs again' % path)
        return set()
    return set(looked)


async def look_for_old_copies(path, state, wanted, client, *, what, channel_getter=None):
    """
    Link or delete the copies made before #6803 (#4308), see above, and
    write the index at path when one was linked. wanted is a list of (source,
    is_copy, key): is_copy(content) says a post has one of that source's
    headings, key(content) gives the copy_key of the row still held that it
    is a copy of, or None. Returns (linked, deleted, failed); the caller
    marks the look done only with nothing failed.
    """
    ch = (channel_getter or _trouble_channel)()
    bot_id = getattr(getattr(client, 'user', None), 'id', None)
    if ch is None or type(bot_id) is not int or bot_id <= 0:
        log('staff copies: no staff channel, so the old %s copies were not looked for' % what)
        return 0, 0, 1
    known = {post['message'] for posts in state.values() for post in posts.values()
             if 'message' in post}
    mark = copy_marker('')
    linked = deleted = failed = others = 0
    try:
        async for m in ch.history(limit=None):
            if getattr(getattr(m, 'author', None), 'id', None) != bot_id:
                continue
            content = str(getattr(m, 'content', '') or '')
            if m.id >= OLD_COPY_END or getattr(getattr(m, 'channel', None), 'id', None) != ch.id:
                continue
            if mark in content or m.id in known:
                continue  # A copy since #6803: its receipt owns it.
            if not content.strip():
                # Without message content access, history can look empty.
                if not getattr(m, 'embeds', None) and not getattr(m, 'attachments', None):
                    failed += 1
                continue
            source = key = None
            for name, is_copy, key_of in wanted:
                if is_copy(content):
                    if content.rstrip().endswith('**') and '\n' not in content:
                        failed += 1
                        break
                    try:
                        source, key = name, key_of(content)
                    except ValueError:
                        failed += 1
                        log('staff copies: could not match old %s copy %s uniquely' % (what, m.id))
                    break
            else:
                others += 1
                continue
            if source is None:
                continue
            if key is not None:
                state['old:%s:%d' % (source, m.id)] = {key: {'channel': ch.id, 'message': m.id}}
                linked += 1
                continue
            try:
                await m.delete()
                deleted += 1
            except discord.NotFound:
                pass  # Already gone, as wanted.
            except Exception as e:
                failed += 1
                log('staff copies: could not delete old %s copy %s (%s)'
                    % (what, m.id, type(e).__name__))
    except Exception as e:
        failed += 1
        log('staff copies: could not read the staff channel for the old %s copies (%s)'
            % (what, type(e).__name__))
    if linked:
        try:
            _state_write(path, state)
        except Exception as e:
            failed += 1
            log('staff copies: could not write %s after the look for old %s copies (%s)'
                % (path, what, type(e).__name__))
    log('staff copies: the old %s copies: %d linked to a row still held, %d deleted, '
        '%d failed, %d other bot posts left alone' % (what, linked, deleted, failed, others))
    return linked, deleted, failed


async def forget_old_copies(state, source, present, client):
    """Delete each copy from before #6803 whose row has gone (#4308)."""
    changed = False
    prefix = 'old:%s:' % source
    for name in [n for n in state if n.startswith(prefix)]:
        if await forget_copies(state, name, present, client):
            changed = True
    return changed


def report_text(row):
    """
    One report from the public page, as the staff channel reads it.

    Every word of it was typed by a stranger with no account, so it is escaped
    before it goes anywhere near Discord: an @everyone in a title is text, not
    a ping, and a masked link is shown as what it is. as_typed is the same
    escaping the ticket threads use.
    """
    clean = as_typed

    by = clean(row.get('by'), 40)
    detail = clean(row.get('detail'), 400)
    kind = row.get('kind')

    # From inside the game (#414): /helpme and /report. The profile ids in
    # the detail are the client's claim, and the detail says so. A report
    # about somebody never pings: the send switches every mention off.
    if str(row.get('from') or '').startswith('in game'):
        where = ' on the dev server' if 'dev' in str(row.get('from')) else ''
        if kind == 'help':
            head = '**%s asked for help in game%s**' % (by or 'Somebody', where)
        else:
            head = ('**%s reported %s in game%s**'
                    % (by or 'Somebody', clean(row.get('about'), 60) or 'somebody',
                       where))
        return '%s\n%s%s' % (head, clean(row.get('title'), 300) or '(nothing said)',
                             ('\n' + detail) if detail else '')

    # A report about a person from the site, which the site only takes from
    # somebody signed in with Discord, so it always has a name and an account.
    if kind == 'report':
        acct = str(row.get('discordId') or '')
        return ('**%s reported %s on the site**%s.\n%s%s'
                % (by or 'Somebody', clean(row.get('about'), 60) or 'somebody',
                   # ASCII digits alone (#7417): str.isdigit takes digits of
                   # other scripts too, and a mention of those is no Discord account.
                   (' (Discord <@%s>)' % acct) if re.fullmatch(r'[0-9]+', acct) else '',
                   clean(row.get('title'), 200) or '(no title)',
                   ('\n' + detail) if detail else ''))

    kind = 'An idea' if kind == 'idea' else 'A problem'
    return ('**%s sent in on the public report page**, %s.\n%s%s'
            % (kind,
               ('from ' + by) if by else 'with no name left',
               clean(row.get('title'), 200) or '(no title)',
               ('\n' + detail) if detail else ''))


async def report_say(text, *, channel=None, strict=False):
    """Same channel as trouble_say, with every mention switched off."""
    ch = channel if channel is not None else _trouble_channel()
    if ch is None:
        return
    try:
        return await ch.send(text[:1900], suppress_embeds=True,
                             allowed_mentions=discord.AllowedMentions.none())
    except Exception:
        if strict:
            raise  # The receipt protocol logs the error class without private response details.
        log('reports: could not post in #%s:\n' % getattr(ch, 'name', '?')
            + traceback.format_exc())


async def watch_reports():
    """Deliver retained unacknowledged reports, including arrivals while offline.

    Confirmed receipt IDs survive restarts. Uncertain sends remain pending
    until the captured channel proves their exact bot-owned copy reference.
    Tickets and issue-filed problems use their own established delivery path.
    """
    await client.wait_until_ready()

    def read_all(missing=None):
        try:
            with open(REPORTS_FILE, encoding='utf-8') as f:
                rows = json.load(f)
        except FileNotFoundError:
            return missing
        except Exception:
            return None
        return rows if isinstance(rows, list) else None

    # A problem from the game (#3155) is said by watch_problems once it is
    # on the board, with its issue number, so it is not said here as well.
    def public(row):
        return (isinstance(row, dict) and bool(row.get('id'))
                and row.get('kind') not in ('ticket', 'problem'))

    loop = asyncio.get_running_loop()
    source = source_key('reports', REPORTS_FILE)
    looked = set()  # Sources whose old copies were looked for since this start.
    rows = await loop.run_in_executor(None, read_all, [])
    while rows is None:
        await asyncio.sleep(5)
        rows = await loop.run_in_executor(None, read_all, [])
    log('reports: watching %s every %ds using persisted delivery receipts'
        % (REPORTS_FILE, REPORTS_EVERY))

    while not client.is_closed():
        try:
            rows = await loop.run_in_executor(None, read_all)
            state = copy_state(REPORT_POSTS) if rows is not None else None
            if state is None:
                count = sum(1 for row in rows or [] if public(row))
                if count and copy_notice((source, 'corrupt', count),
                                         'reports: receipt index unreadable; private copies are paused.'):
                    await report_say('**%d report%s remain in the site inbox.** Staff copies are '
                                     'paused because their saved receipts cannot be read.'
                                     % (count, '' if count == 1 else 's'))
                await asyncio.sleep(REPORTS_EVERY)
                continue
            if await reconcile_copies(state, source, client):
                _state_write(REPORT_POSTS, state)
            if all(isinstance(r, dict) and r.get('id') for r in rows):
                present = {copy_key(str(r['id'])) for r in rows}
                changed = await forget_copies(state, source, present, client)
                if await forget_old_copies(state, source, present, client):
                    changed = True
                if changed:
                    _state_write(REPORT_POSTS, state)
                if source not in looked:
                    looked.add(source)
                    done = copies_looked(REPORT_LOOKED)
                    if source not in done and not (await look_for_old_copies(
                            REPORT_POSTS, state, [(source, old_report_head, old_report_key(rows))],
                            client, what='report'))[2]:
                        try:
                            _state_write(REPORT_LOOKED, sorted(done | {source}))
                        except Exception as e:
                            log('reports: could not write %s, so the look for old copies '
                                'runs again (%s)' % (REPORT_LOOKED, type(e).__name__))
            posts = state.get(source, {})
            if not any('attempt' in post for post in posts.values()):
                fresh_by_key = {copy_key(str(r['id'])): r for r in rows
                                if public(r) and copy_key(str(r['id'])) not in posts}
                fresh = list(fresh_by_key.values())
                if len(fresh) > REPORTS_AT_ONCE:
                    await send_copy(REPORT_POSTS, state, source,
                                    [copy_key(str(r['id'])) for r in fresh],
                                    '**%d report%s came in, from the site and the game,** since the '
                                    'last look. Open the site inbox for details.'
                                    % (len(fresh), '' if len(fresh) == 1 else 's'), client)
                else:
                    # The file is newest first; staff read oldest first.
                    for row in reversed(fresh):
                        if not await send_copy(REPORT_POSTS, state, source,
                                               [copy_key(str(row['id']))], report_text(row), client):
                            break
        except Exception:
            log('reports: the check itself failed, carrying on:\n'
                + traceback.format_exc())
        await asyncio.sleep(REPORTS_EVERY)


def prayer_channel():
    reference = _trouble_channel()
    guild = getattr(reference, 'guild', None)
    if guild is None:
        return None
    channels = [ch for ch in guild.text_channels if
                ch.name == 'aetherial-prayers' and getattr(ch.category, 'name', '') == 'Gamemasters']
    if len(channels) != 1:
        return None
    channel = channels[0]
    if channel.permissions_for(guild.default_role).view_channel:
        return None
    for name in ('Member', 'Playtester'):
        if any(channel.permissions_for(role).view_channel for role in guild.roles if role.name == name):
            return None
    return channel


def dropped_lines(row):
    """Who a prayer to Arkay may be for: they dropped out of an event and died for good, and staff can give them back."""
    out = ''
    for lost in (row.get('dropped') if isinstance(row.get('dropped'), list) else []):
        if isinstance(lost, dict) and isinstance(lost.get('at'), int):
            line = '\n%s dropped out <t:%d:f> and died for good in %s.' % (
                as_typed(lost.get('name'), 60), lost['at'] // 1000, as_typed(lost.get('event'), 60))
            if len(out) + len(line) > 900:
                break
            out += line
    return out + ('\nStaff can give them back in the game: Esc, Staff, World, World events.' if out else '')


async def watch_prayers():
    await client.wait_until_ready()
    source = source_key('prayers', PRAYERS_FILE)
    while not client.is_closed():
        try:
            with open(PRAYERS_FILE, encoding='utf-8') as f:
                rows = json.load(f)
            state = copy_state(PRAYER_POSTS)
            if (state is not None and isinstance(rows, list) and
                    all(isinstance(row, dict) and row.get('id') for row in rows)):
                if await reconcile_copies(state, source, client):
                    _state_write(PRAYER_POSTS, state)
                present = {copy_key(str(row['id'])) for row in rows}
                if await forget_copies(state, source, present, client):
                    _state_write(PRAYER_POSTS, state)
                posts = state.get(source, {})
                if not any('attempt' in post for post in posts.values()):
                    fresh = [(copy_key(str(row['id'])), row) for row in reversed(rows)]
                    for key, row in [(key, row) for key, row in fresh if key not in posts][:REPORTS_AT_ONCE]:
                        heading = '**Prayer to %s from %s%s**' % (
                            as_typed(row.get('deity'), 60), as_typed(row.get('name'), 60),
                            ' on Dev' if row.get('dev') else '')
                        text = heading + '\n' + as_typed(row.get('said'), 600) + dropped_lines(row)
                        if not await send_copy(PRAYER_POSTS, state, source, [key], text, client,
                                               channel_getter=prayer_channel):
                            break
        except FileNotFoundError:  # The site writes the file when somebody sends the first prayer.
            pass
        except Exception as error:
            log('prayers: delivery failed (%s)' % type(error).__name__)
        await asyncio.sleep(REPORTS_EVERY)
