"""
Notices from the board in #updates and #announcements (#7523).

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import io
import os
import re
import time

import aiohttp
import discord

from bot_base import CONTEXT, DATA_DIR
from bot_core import _int_env, _state_read, _state_write, client, log
from bot_github import github_labelled, github_token, pass_failure
from bot_task_text import strip_footer
from bot_post_rules import github_say
from bot_notices import (NOTICE_KEEP, NOTICE_MAX_AGE, NOTICE_PER_HOUR,
                         STAFF_TAKE_BACK_LABEL, _github_get_cached, _github_time,
                         github_close, notice_sender, notices_this_hour)
from bot_news import MAIN_NEWS_ID
from bot_restarts import announcements_channel


# A notice for everybody is an issue on the board labelled "notice: updates",
# "notice: announcements" or "notice: discord" (#7523, the last below), the way a staff notice is one labelled
# "notice: staff" (bot_notices.py). The bot is an Administrator and could
# always post and pin in both channels; what was missing was a way for the
# team to tell it what to say there, so the wipe changelog, the Hold
# Hierarchy flyers and a pinned guide were pasted by hand.
#
# The body is the notice. A line holding only <!-- next message --> starts
# another message, so one issue can be a flyer's text in several parts, each
# under Discord's 2,000 characters. A message may start with one picture
# line, [its description](https://thornswood.net/news-<name>.png), a
# picture the site serves (docs/NEWS-PICTURES.md has the names): the bot
# fetches it and sends it as a file with that description, which Discord
# reads out to screen readers, and the message's words under it. Until the
# site serves the picture the notice waits, as release news does. With the
# label "notice: pin" as well, the first message is pinned.
#
# The same limits and checks as a staff notice: the issue is the team's or
# one of the repository's Apps', 30 an hour for each sender, a notice that
# waited a day is not said, and no mention pings anybody. "notice: take back"
# deletes every message the notice became. The bot comments once said and
# closes the issue, and a refusal is one comment naming what to fix.
PUBLIC_NOTICE_LABELS = (
    ('notice: updates', 'updates'),
    ('notice: announcements', 'announcements'),
    ('notice: discord', 'link'),
    ('notice: event', 'event'),
)
# "notice: event" makes a Discord Event instead of a message (Patrick's A on
# q-discord-events, 29 Nov 2026): it shows at the top of the server with a
# countdown and an Interested count. Its body is four lines, then what the
# event's page says:
#     Name: The wipe
#     Starts: 2026-11-29T14:00-07:00
#     Ends: 2026-11-29T16:00-07:00
#     Where: The Main and Dev servers
# Times are ISO 8601 with their offset, so nobody's clock is guessed at.
# "notice: take back" deletes the event.
EVENT_FIELDS = ('Name', 'Starts', 'Ends', 'Where')
EVENT_DESCRIPTION_MAX = 1000
EVENT_NAME_MAX = 100
EVENT_WHERE_MAX = 100
# "notice: discord" posts where the body's first line points, a channel or a
# forum post of this server by its link (right click, Copy Link):
#     Where: https://discord.com/channels/<server>/<channel or post>
# so the text of a flyer goes in the post the flyer is in, not in a channel
# where it would be buried (Patrick, 29 Nov 2026).
WHERE_LINE = re.compile(
    r'Where:\s*https://(?:www\.|ptb\.|canary\.)?discord(?:app)?\.com/channels/(\d{15,21})/(\d{15,21})(?:/\d{15,21})?\s*',
    re.I)
PUBLIC_PIN_LABEL = os.environ.get('PUBLIC_PIN_LABEL', 'notice: pin').strip()
PUBLIC_NOTICES = os.path.join(DATA_DIR, 'public-notices.json')
PUBLIC_EVERY = max(30, _int_env('PUBLIC_NOTICE_EVERY', 60))
PUBLIC_MESSAGE_MAX = 2000
PUBLIC_MESSAGES_MAX = 10
PUBLIC_DESCRIPTION_MAX = 1024
PUBLIC_PICTURE_BYTES = 8 * 1024 * 1024
NEXT_MESSAGE = re.compile(r'^[ \t]*<!--\s*next message\s*-->[ \t]*$', re.M | re.I)
# With or without a "!" in front: a cloud session's way to GitHub takes it off
# (#10144).
PICTURE_LINE = re.compile(
    r'!?\[([^\]\r\n]+)\]\((https://thornswood\.net/(news-[a-z0-9][a-z0-9-]{0,119}\.(?:png|jpg|webp)))\)')
PICTURE_TYPES = ('image/png', 'image/jpeg', 'image/webp')


def _labels(issue):
    return [str((l or {}).get('name') if isinstance(l, dict) else l or '').strip().lower()
            for l in (issue.get('labels') or [])]


def notice_channel(issue):
    """'updates', 'announcements' or 'link' for the label on the issue, None
       when it has none, and 'both' when it has more than one."""
    names = _labels(issue)
    found = [ch for label, ch in PUBLIC_NOTICE_LABELS if label in names]
    if len(found) > 1:
        return 'both'
    return found[0] if found else None


def notice_pins(issue):
    return PUBLIC_PIN_LABEL.lower() in _labels(issue)


def notice_messages(body):
    """The messages a body is, as (picture, words) pairs: picture is
       {'url', 'name', 'description'} or None. Problems are a list of
       sentences, empty when every message may be sent."""
    text = strip_footer(str(body or '').replace('\r\n', '\n')).strip()
    out, problems = [], []
    parts = [p.strip() for p in NEXT_MESSAGE.split(text)]
    if not any(parts):
        return [], ['The issue has no body, and the body is the notice.']
    if len(parts) > PUBLIC_MESSAGES_MAX:
        problems.append('The notice is %d messages and %d is the most.'
                        % (len(parts), PUBLIC_MESSAGES_MAX))
    for n, part in enumerate(parts, 1):
        if not part:
            problems.append('Message %d is empty.' % n)
            continue
        first, _, rest = part.partition('\n')
        picture = None
        m = PICTURE_LINE.fullmatch(first.strip())
        if m or first.strip().startswith('!['):
            description = m.group(1).strip() if m else ''
            if not m or not description:
                problems.append('Message %d starts with a picture line that is not '
                                '[its description](https://thornswood.net/news-<name>.png).'
                                % n)
                continue
            if len(description) > PUBLIC_DESCRIPTION_MAX:
                problems.append('The picture of message %d has a description of %d '
                                'characters and %d is the most.'
                                % (n, len(description), PUBLIC_DESCRIPTION_MAX))
            picture = {'url': m.group(2), 'name': m.group(3), 'description': description}
            part = rest.strip()
        if any(PICTURE_LINE.fullmatch(line.strip()) for line in part.split('\n')):
            problems.append('Message %d has a picture line below its first line; '
                            'a picture goes on the first line of its message.' % n)
        if len(part) > PUBLIC_MESSAGE_MAX:
            problems.append('Message %d is %d characters and %d is the most. '
                            'Nothing was cut.' % (n, len(part), PUBLIC_MESSAGE_MAX))
        out.append((picture, part))
    return out, problems


def _when(text):
    """An ISO 8601 time with its offset, in unix seconds, or None."""
    try:
        t = datetime.datetime.fromisoformat(str(text).strip().replace('Z', '+00:00'))
    except ValueError:
        return None
    return t.timestamp() if t.tzinfo is not None else None


def event_of(body, now):
    """(event, problems): event is {'name', 'start', 'end', 'where',
       'description'} with the times in unix seconds."""
    lines = body.split('\n')
    got, problems = {}, []
    for field in EVENT_FIELDS:
        line = lines.pop(0).strip() if lines else ''
        prefix = field + ':'
        if not line.lower().startswith(prefix.lower()):
            problems.append('An event starts with the lines Name:, Starts:, Ends: and '
                            'Where:, in that order; line %d is not %s'
                            % (EVENT_FIELDS.index(field) + 1, prefix))
            return None, problems
        got[field] = line[len(prefix):].strip()
    description = '\n'.join(lines).strip()
    start, end = _when(got['Starts']), _when(got['Ends'])
    if not got['Name'] or len(got['Name']) > EVENT_NAME_MAX:
        problems.append('The event needs a name of 1 to %d characters.' % EVENT_NAME_MAX)
    if not got['Where'] or len(got['Where']) > EVENT_WHERE_MAX:
        problems.append('The event needs a Where of 1 to %d characters.' % EVENT_WHERE_MAX)
    if start is None or end is None:
        problems.append('Starts and Ends are times with their offset, like '
                        '2026-11-29T14:00-07:00.')
    elif start <= now:
        problems.append('The event starts in the past, and Discord makes only '
                        'events still to come.')
    elif end <= start:
        problems.append('The event ends before it starts.')
    if len(description) > EVENT_DESCRIPTION_MAX:
        problems.append('What the event says is %d characters and %d is the most.'
                        % (len(description), EVENT_DESCRIPTION_MAX))
    return ({'name': got['Name'], 'start': start, 'end': end, 'where': got['Where'],
             'description': description}, problems)


def public_notice_of(issue, now):
    """(sender, channel, messages, problems) for the issue's notice. For an
       event, messages is [('event', the event)]."""
    sender = notice_sender(issue)
    channel = notice_channel(issue)
    body = strip_footer(str(issue.get('body') or '').replace('\r\n', '\n')).strip()
    where_problem = None
    if channel == 'link':
        first, _, body = body.partition('\n')
        m = WHERE_LINE.fullmatch(first.strip())
        if m:
            channel = m.group(2)
        else:
            where_problem = ('A "notice: discord" issue starts with the line Where: and '
                             'the link of the channel or post, https://discord.com/channels/...')
    if channel == 'event':
        event, problems = event_of(body, now)
        messages = [('event', event)]
        if notice_pins(issue):
            problems.append('An event cannot be pinned; take "notice: pin" off.')
    else:
        messages, problems = notice_messages(body)
    if where_problem:
        problems.insert(0, where_problem)
    user = issue.get('user') or {}
    if (str(issue.get('author_association') or '') not in ('OWNER', 'MEMBER', 'COLLABORATOR')
            and str(user.get('type') or '') != 'Bot'):
        problems.insert(0, 'The issue was filed by %s, who is not on the team. A '
                        'notice is said only from an issue the team or one of '
                        "the repository's Apps filed."
                        % (user.get('login') or 'somebody unknown'))
    if channel == 'both':
        problems.insert(0, 'The issue has more than one of "notice: updates", "notice: '
                        'announcements", "notice: discord" and "notice: event"; a notice '
                        'goes to one place.')
    made = _github_time(issue.get('created_at'))
    if made is not None and now - made > NOTICE_MAX_AGE:
        problems.append('The issue was filed more than a day ago, and a notice '
                        'a day late is noise, not news.')
    return sender, channel, messages, problems


async def public_notices_once(state, notices, take_backs, send, delete, pin,
                              comment, close, save, now=None):
    """
    One pass. notices are the open issues labelled "notice: updates" or
    "notice: announcements", take_backs those of them labelled "notice: take
    back", open or closed, both by number. send(channel, messages) sends the
    messages in order and gives their ids, or None when they could not all
    go (it takes back what did, so a notice is never half said); delete
    (channel, id) gives 'deleted' or 'gone'; pin(channel, id) pins and raises
    on failure (all three are coroutines); comment and close write to GitHub and raise on failure.
    state is public-notices.json's dict, changed in place and saved with
    save(state) after every notice said, before anything else is done.
    Returns the numbers said, taken back and refused.
    """
    now = time.time() if now is None else now
    said = state.setdefault('said', {})
    refused = state.setdefault('refused', {})
    unsaid = state.setdefault('unsaid', {})
    # A taken-back notice's issue still to close, with its reason (#10957).
    # The notices loop skips taken-back issues, so the close is this list's,
    # tried each pass until GitHub takes it.
    to_close = state.setdefault('to_close', {})
    out_said, out_back, out_refused = [], [], []

    async def finish(num, rec):
        # Each step written down as it is done, so a failed one is the only
        # one tried again.
        if rec.get('pin') and not rec.get('pinned'):
            await pin(rec['channel'], rec['messages'][0])
            rec['pinned'] = True
            save(state)
        if not rec.get('told'):
            comment(num, 'Said in %s%s. The label "%s" on this issue takes it out again.'
                    % (place_name(rec['channel']), ', and pinned' if rec.get('pin') else '',
                       STAFF_TAKE_BACK_LABEL))
            rec['told'] = True
            save(state)
        if not rec.get('closed'):
            close(num, 'completed')
            rec['closed'] = True
            save(state)

    for num in sorted(take_backs):
        key = str(num)
        if key in unsaid:
            continue
        rec = said.get(key)
        if rec:
            results = [await delete(rec['channel'], mid) for mid in rec.get('messages') or []]
            result = 'deleted' if 'deleted' in results else 'gone'
            words = ('The notice is taken out of %s.' % place_name(rec['channel'])
                     if result == 'deleted'
                     else 'The notice was already gone from %s.' % place_name(rec['channel']))
        elif num in notices:
            result = 'withheld'
            words = 'The notice was not said yet, and now it never is.'
        else:
            result = 'unknown'
            words = ('The bot has no notice from this issue to take back, so '
                     'nothing was done.')
        unsaid[key] = result
        if result == 'withheld':
            to_close[key] = 'not_planned'
        elif rec and not rec.get('closed'):
            # Said, but its close had failed: it closes as a said one would.
            to_close[key] = 'completed'
        save(state)
        out_back.append(num)
        try:
            comment(num, words)
        except Exception as e:
            log('public notices: took back #%s (%s), and the comment failed: %s'
                % (num, result, pass_failure(e)))

    for key in sorted(to_close, key=int):
        try:
            close(int(key), to_close[key])
        except Exception as e:
            log('public notices: #%s was taken back, and its close failed: %s'
                % (key, pass_failure(e)))
            continue
        to_close.pop(key, None)
        if isinstance(said.get(key), dict):
            said[key]['closed'] = True
        save(state)

    for num in sorted(notices):
        key = str(num)
        if key in unsaid:
            continue
        if key in said:
            await finish(num, said[key])
            continue
        sender, channel, messages, problems = public_notice_of(notices[num], now)
        if problems:
            sig = '\n'.join(problems)
            if refused.get(key) != sig:
                comment(num, 'The bot did not say this notice:\n\n'
                        + '\n'.join('- ' + p for p in problems)
                        + '\n\nFix the issue and the bot tries again on its next pass.')
                refused[key] = sig
                save(state)
                out_refused.append(num)
            continue
        if notices_this_hour(state, sender, now) >= NOTICE_PER_HOUR:
            # Left open, in order: it goes when the hour has room.
            break
        ids = await send(channel, messages)
        if not ids:
            # Left for the next pass, and the rest after it, so they stay in order.
            break
        said[key] = {'channel': channel, 'messages': list(ids), 'at': int(now),
                     'from': sender, 'pin': notice_pins(notices[num]),
                     'pinned': False, 'told': False, 'closed': False}
        refused.pop(key, None)
        save(state)
        out_said.append(num)
        await finish(num, said[key])

    for key in [k for k, r in said.items()
                if isinstance(r, dict) and r.get('closed') and now - (r.get('at') or 0) > NOTICE_KEEP]:
        said.pop(key, None)
    # A take-back's own record stays when its notice's goes: the issue keeps
    # both labels, and the take-back list reads closed issues too, so without
    # it the bot answered the take-back again a month later (#10957).
    return out_said, out_back, out_refused


async def notice_channel_object(channel):
    """The Discord channel a notice goes to: #updates by the id in
       news-channel.txt, where the main release news goes, #announcements as
       the restart notices find it, and a linked channel or forum post by its
       id, only in a server the bot is in, an archived post asked of Discord."""
    if channel == 'updates':
        return client.get_channel(MAIN_NEWS_ID) if MAIN_NEWS_ID else None
    if channel == 'announcements':
        return announcements_channel()
    if str(channel).isdigit():
        ch = client.get_channel(int(channel))
        if ch is None:
            try:
                ch = await client.fetch_channel(int(channel))
            except discord.HTTPException:
                return None
        guild = getattr(ch, 'guild', None)
        if guild is None or all(g.id != guild.id for g in client.guilds):
            return None
        return ch if hasattr(ch, 'send') else None
    return None


def place_name(channel):
    """How a comment names where a notice went."""
    if channel == 'event':
        return 'the server\'s Events'
    return ('#' + channel) if not str(channel).isdigit() else 'the post it links (%s)' % channel


async def fetch_picture(picture):
    """The picture's bytes from the site, or None while the site does not
       serve it as a picture: a 200 with no redirect, a picture's type and
       no more than PUBLIC_PICTURE_BYTES."""
    timeout = aiohttp.ClientTimeout(total=30)
    async with aiohttp.ClientSession(timeout=timeout, cookie_jar=aiohttp.DummyCookieJar()) as session:
        async with session.get(picture['url'], allow_redirects=False, ssl=CONTEXT,
                               headers={'User-Agent': 'ThornswoodNotices/1'}) as response:
            kind = (response.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if response.status != 200 or kind not in PICTURE_TYPES:
                return None
            if (response.content_length or 0) > PUBLIC_PICTURE_BYTES:
                return None
            data = await response.content.read(PUBLIC_PICTURE_BYTES + 1)
            return data if len(data) <= PUBLIC_PICTURE_BYTES else None


def _guild():
    return client.guilds[0] if len(client.guilds) == 1 else None


async def _make_event(event):
    """Makes the Discord Event and gives [its id], or None."""
    guild = _guild()
    if guild is None:
        log('public notices: the bot is in %d servers, so no event is made' % len(client.guilds))
        return None
    utc = datetime.timezone.utc
    try:
        made = await guild.create_scheduled_event(
            name=event['name'], description=event['description'] or None,
            start_time=datetime.datetime.fromtimestamp(event['start'], utc),
            end_time=datetime.datetime.fromtimestamp(event['end'], utc),
            entity_type=discord.EntityType.external, location=event['where'],
            privacy_level=discord.PrivacyLevel.guild_only,
            reason='A notice from the board (#7523)')
    except discord.HTTPException as e:
        log('public notices: Discord would not make the event (%s); it waits' % type(e).__name__)
        return None
    return [made.id]


async def _send(channel, messages, said_once):
    if channel == 'event':
        return await _make_event(messages[0][1])
    ch = await notice_channel_object(channel)
    if ch is None:
        if channel not in said_once:
            log('public notices: %s is not found, so its notices wait' % place_name(channel))
            said_once.add(channel)
        return None
    files = []
    for picture, _words in messages:
        if picture is None:
            files.append(None)
            continue
        try:
            data = await asyncio.wait_for(fetch_picture(picture), timeout=35)
        except Exception as e:
            data = None
            why = type(e).__name__
        else:
            why = 'not served as a picture yet'
        if data is None:
            if picture['url'] not in said_once:
                log('public notices: %s is %s; the notice waits for the site'
                    % (picture['url'], why))
                said_once.add(picture['url'])
            return None
        said_once.discard(picture['url'])
        files.append((picture, data))
    sent = []
    try:
        for (picture, words), got in zip(messages, files):
            kw = {'content': words or None,
                  'allowed_mentions': discord.AllowedMentions.none()}
            if got:
                kw['file'] = discord.File(io.BytesIO(got[1]), filename=got[0]['name'],
                                          description=got[0]['description'])
            sent.append(await ch.send(**kw))
    except discord.HTTPException as e:
        log('public notices: %s refused a message (%s); what went is taken back '
            'and the notice waits' % (place_name(channel), type(e).__name__))
        for m in sent:
            try:
                await m.delete()
            except discord.HTTPException:
                log('public notices: message %s in %s could not be taken back; '
                    'delete it before the notice goes again' % (m.id, place_name(channel)))
        return None
    said_once.discard(channel)
    return [m.id for m in sent]


async def _delete(channel, message_id):
    if channel == 'event':
        guild = _guild()
        try:
            ev = guild and await guild.fetch_scheduled_event(int(message_id))
            if not ev:
                return 'gone'
            await ev.delete(reason='notice: take back (#7523)')
            return 'deleted'
        except discord.NotFound:
            return 'gone'
    ch = await notice_channel_object(channel)
    if ch is None or not message_id:
        return 'gone'
    try:
        await ch.get_partial_message(int(message_id)).delete()
        return 'deleted'
    except discord.NotFound:
        return 'gone'


async def _pin(channel, message_id):
    ch = await notice_channel_object(channel)
    if ch is None:
        raise RuntimeError('%s is not found' % place_name(channel))
    await ch.get_partial_message(int(message_id)).pin()


async def watch_public_notices():
    await client.wait_until_ready()
    if not github_token():
        log('public notices: no GitHub token (GITHUB_TOKEN_FILE), so '
            'issues labelled "notice: updates" or "notice: announcements" are not said')
        return
    state = _state_read(PUBLIC_NOTICES)
    if state is None:
        log('public notices: %s will not read, so no notice is said until it is fixed '
            'by hand (saying from empty could say one twice)' % PUBLIC_NOTICES)
        return
    loop = asyncio.get_running_loop()
    cache = {}
    said_once = set()

    def get(url):
        return _github_get_cached(url, cache)

    def save(s):
        _state_write(PUBLIC_NOTICES, s)

    async def send(channel, messages):
        return await _send(channel, messages, said_once)

    while not client.is_closed():
        try:
            notices = {}
            for label, _ch in PUBLIC_NOTICE_LABELS:
                notices.update(await loop.run_in_executor(None, github_labelled, label, 'open', get))
            backs = await loop.run_in_executor(
                None, github_labelled, STAFF_TAKE_BACK_LABEL, 'all', get)
            backs = dict((n, i) for n, i in backs.items() if notice_channel(i))
            said, back, refused = await public_notices_once(
                state, notices, backs, send, _delete, _pin,
                github_say, github_close, save)
            if said or back or refused:
                log('public notices: said %s, took back %s, refused %s'
                    % (said or 'none', back or 'none', refused or 'none'))
        except Exception as e:
            log('public notices: a pass failed: %s' % pass_failure(e))
        await asyncio.sleep(PUBLIC_EVERY)
