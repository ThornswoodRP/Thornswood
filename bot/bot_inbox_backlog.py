"""
Once: sorts the inbox rows from before a row said which ticket it follows.

It comes out in the release after the one that carries it (#10142). Part of the bot: bot.py
loads it (#5357).
"""
import asyncio
import re
import traceback

import discord

from bot_core import KEY, TICKET_NAMES, client, log
from bot_github import pass_failure
from bot_inbox import INBOX_EVERY, follow, inbox_rows, ticket_is_closed


# A row with no thread field is from before (site/lib/serve.js keeps the field
# from now on, '' for a ticket that had no thread). Measured on the box on
# 23 Dec 2026: 57 are notes that Member was given or taken, which nobody acts
# on, and 53 of the 56 tickets are closed. 23 of those still have their
# thread, made 1.4 to 7.5 seconds before the row. 30 had it deleted, and the
# staff record's Closed line still holds its id, which says when it was made.
# A ticket with neither stays new for staff to look at. Nothing is deleted.
BEFORE_ROW = 600
CLOSED_LINK = re.compile(r'/channels/\d+/(\d+)')


def old_rows(rows):
    return [r for r in rows if r.get('from') == 'the Discord bot' and 'thread' not in r
            and (r.get('ticket') != 'member' or r.get('state') == 'new')]


def old_row_changes(rows, threads, closed_ids):
    """
    threads: the ticket threads Discord still has, id to closed or not.
    closed_ids: every thread a Closed line names.
    """
    made = {i: discord.utils.snowflake_time(i).timestamp() for i in set(threads) | set(closed_ids)}
    changes = []
    for r in old_rows(rows):
        if r.get('ticket') == 'member':
            changes.append({'id': r['id'], 'open': False})
            continue
        at = r.get('at', 0) / 1000
        near = [i for i, t in made.items() if -10 <= at - t <= BEFORE_ROW]
        best = min(near, key=lambda i: abs(at - made[i])) if near else None
        changes.append({'id': r['id'], 'thread': str(best) if best in threads else '',
                        'open': best is None or not threads.get(best, True)})
    return changes


async def read_tickets(guild, bot_id):
    """The bot's own ticket threads and what the staff record says closed."""
    found = [t for t in await guild.active_threads()]
    for ch in guild.text_channels:
        if ch.name.lower() in TICKET_NAMES:
            found += [t async for t in ch.archived_threads(private=True, limit=None)]
    threads = {t.id: ticket_is_closed(t) for t in found
               if t.owner_id == bot_id and t.type == discord.ChannelType.private_thread}
    closed_ids = set()
    for ch in guild.text_channels:
        if 'ticket' not in ch.name.lower():  # the staff record has moved between a few names
            continue
        async for m in ch.history(limit=None):
            if m.author.id == bot_id and m.content.startswith('Closed: '):
                closed_ids.update(int(i) for i in CLOSED_LINK.findall(m.content))
    return threads, closed_ids


async def sort_old_inbox():
    """Runs until no old row is left, which is once, when the site is ready."""
    await client.wait_until_ready()
    loop = asyncio.get_running_loop()
    said = ''
    while KEY and not client.is_closed():
        try:
            rows = await loop.run_in_executor(None, inbox_rows)
            if not old_rows(rows):
                return
            threads, closed_ids = {}, set()
            for g in client.guilds:
                more, closed = await read_tickets(g, client.user.id)
                threads.update(more)
                closed_ids |= closed
            changes = old_row_changes(rows, threads, closed_ids)
            await loop.run_in_executor(None, follow, changes)
            log('inbox: sorted %d rows from before, %d of them done'
                % (len(changes), len([c for c in changes if not c['open']])))
            return
        except Exception as e:
            # The site half can land a few minutes after the bot's.
            why = pass_failure(e)
            if why != said:
                log('inbox: the rows from before are not sorted yet (%s):\n%s'
                    % (why, traceback.format_exc()))
            said = why
        await asyncio.sleep(INBOX_EVERY)
