"""
The staff inbox on the site follows the ticket or the issue behind each row.

Part of the bot: bot.py loads it (#5357).
"""
import asyncio
import datetime
import json
import traceback
import urllib.error
import urllib.request

import discord

from bot_core import KEY, REPORTS_FILE, SITE, client, log
from bot_github import (GITHUB_API, KNOWN_EVERY, KNOWN_REPO, _github_get,
    github_changed_since, github_token, pass_failure)
from bot_problems import _filed_read


# Closing a ticket or an issue marks its row done (Patrick, 23 Dec 2026). A
# row said nothing about where it came from and nothing told the site when
# that closed, so all 132 rows read new. The row now holds the ticket's thread
# (bot_tickets.py sends it) or the problem's issue (sent from here), and each
# pass tells the site which of them opened or closed since the row last heard.
# The site moves the row on that change only (followRows in site/lib/serve.js),
# so what staff press on the hub stands.
INBOX_EVERY = 60
# The most changes the site takes in one ask.
FOLLOW_AT_ONCE = 500


def inbox_rows():
    """The inbox as the site last wrote it."""
    try:
        with open(REPORTS_FILE, encoding='utf-8') as f:
            rows = json.load(f)
    except FileNotFoundError:
        return []
    if not isinstance(rows, list):
        raise ValueError(REPORTS_FILE + ' is not a JSON list')
    return [r for r in rows if isinstance(r, dict) and isinstance(r.get('id'), str)]


def follow(changes):
    """Tells the site what opened and closed. Runs off the event loop."""
    for at in range(0, len(changes), FOLLOW_AT_ONCE):
        body = json.dumps({'changes': changes[at:at + FOLLOW_AT_ONCE]}).encode()
        req = urllib.request.Request(
            SITE + '/api/inbox/follow', data=body,
            headers={'Content-Type': 'application/json', 'X-Thornswood-Key': KEY},
            method='POST')
        with urllib.request.urlopen(req, timeout=12) as r:
            json.load(r)


def ticket_is_closed(thread):
    """
    True for a ticket thread staff closed: archived, by Close or by hand.

    Discord archives a thread by itself once nothing was said in it for
    auto_archive_duration minutes. Nobody closed that one, and it may be one
    nobody answered, so its row stays where it is. Close locks the thread as
    well; when Discord refuses the lock (#6965) the archive still comes sooner
    than Discord's own.
    """
    if not getattr(thread, 'archived', False):
        return False
    if getattr(thread, 'locked', False):
        return True
    last = discord.utils.snowflake_time(getattr(thread, 'last_message_id', None) or thread.id)
    quiet = datetime.timedelta(minutes=thread.auto_archive_duration)
    return thread.archive_timestamp - last < quiet


async def ticket_changes(rows, guilds, fetch, reported):
    """What the site has not heard about the tickets these rows follow."""
    mine = [r for r in rows if r.get('kind') == 'ticket' and r.get('thread')]
    if not mine:
        reported.clear()
        return []
    active = set()
    for g in guilds:
        active.update(str(t.id) for t in await g.active_threads())
    changes = []
    denied = set()
    for r in mine:
        said_open = r.get('followOpen') is not False
        is_open = r['thread'] in active
        if said_open and not is_open:
            try:
                is_open = not ticket_is_closed(await fetch(int(r['thread'])))
            except discord.Forbidden:
                # Lost access is not a deletion. Keep this row and still
                # report every other ticket the bot can read (#10421).
                denied.add(r['thread'])
                continue
            except discord.NotFound:
                pass  # deleted, so there is no ticket left to answer
        if is_open != said_open:
            changes.append({'id': r['id'], 'open': is_open})
    if denied - reported:
        log('inbox: Discord refused access (403) to %d ticket(s). Check thread permissions. '
            'Those rows will be checked again.' % len(denied))
    reported.clear()
    reported.update(denied)
    return changes


class Issues:
    """Whether each problem's issue is open, as GitHub last said."""

    def __init__(self):
        self.open = {}
        self.missing = set()
        self.since = None

    def read(self, numbers, now):
        """
        Asks GitHub once about an issue not seen before, and then only what
        changed since the last read. The ten minutes over are for GitHub's own
        list, which can be behind a change by a little.
        """
        if self.since is not None:
            back = self.since - datetime.timedelta(minutes=10)
            for number, row in github_changed_since(back.strftime('%Y-%m-%dT%H:%M:%SZ')).items():
                if number in self.open:
                    self.open[number] = row.get('state') != 'closed'
        for number in dict.fromkeys(numbers):
            if number in self.open:
                continue
            try:
                row = _github_get('%s/repos/%s/issues/%d' % (GITHUB_API, KNOWN_REPO, number))
            except urllib.error.HTTPError as e:
                if e.code not in (404, 410):
                    raise
                # A missing issue says nothing about its last state. Retry
                # it on the next pass without holding up other rows (#10446).
                if number not in self.missing:
                    log('inbox: cannot read issue %d (HTTP %d). Keeping its row as it was.'
                        % (number, e.code))
                    self.missing.add(number)
                continue
            self.missing.discard(number)
            self.open[number] = row.get('state') != 'closed'
        self.since = now


def problem_changes(rows, filed, issues):
    """What the site has not heard about the issues these problems became."""
    changes = []
    for r in rows:
        number = filed.get(r['id']) if r.get('kind') == 'problem' else None
        if number not in issues.open:
            continue
        is_open = issues.open[number]
        if r.get('issue') != number or is_open != (r.get('followOpen') is not False):
            changes.append({'id': r['id'], 'issue': number, 'open': is_open})
    return changes


async def tickets_once(reported):
    loop = asyncio.get_running_loop()
    rows = await loop.run_in_executor(None, inbox_rows)
    changes = await ticket_changes(rows, client.guilds, client.fetch_channel, reported)
    if changes:
        await loop.run_in_executor(None, follow, changes)
        log('inbox: told the site %d tickets opened or closed' % len(changes))


async def problems_followed_once(issues):
    now = datetime.datetime.now(datetime.timezone.utc)
    if not github_token() or (issues.since is not None
                              and (now - issues.since).total_seconds() < KNOWN_EVERY):
        return
    loop = asyncio.get_running_loop()
    rows = await loop.run_in_executor(None, inbox_rows)
    filed = await loop.run_in_executor(None, _filed_read)
    numbers = [filed[r['id']] for r in rows
               if r.get('kind') == 'problem' and isinstance(filed.get(r['id']), int)]
    if not numbers:
        return
    await loop.run_in_executor(None, issues.read, numbers, now)
    changes = problem_changes(rows, filed, issues)
    if changes:
        await loop.run_in_executor(None, follow, changes)
        log('inbox: told the site about the issues of %d problems' % len(changes))


async def watch_inbox():
    """Keeps the inbox in step with Discord and the board."""
    await client.wait_until_ready()
    if not KEY:
        log('inbox: THORNSWOOD_KEY is not set, so closed tickets and issues are not '
            'marked done on the site')
        return
    issues = Issues()
    reported = set()
    said = {}
    while not client.is_closed():
        for what, once, state in (('tickets', tickets_once, reported),
                                  ('problems', problems_followed_once, issues)):
            try:
                await once(state)
                said[what] = ''
            except Exception as e:
                # Said once per kind of failure, not every minute.
                why = pass_failure(e)
                if why != said.get(what):
                    log('inbox: the %s pass failed (%s), carrying on:\n%s'
                        % (what, why, traceback.format_exc()))
                said[what] = why
        await asyncio.sleep(INBOX_EVERY)
