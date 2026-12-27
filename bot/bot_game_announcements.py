"""Deliver explicit game staff announcement requests to that realm's channel."""
import asyncio
import json
import os
import re
import time

from bot_core import DATA_DIR, WATCH_ID, client, log, _state_write, as_typed
from bot_reports import copy_state, reconcile_copies, send_copy
from bot_restarts import announcements_channel

REQUESTS = os.environ.get('STAFF_ANNOUNCEMENTS_FILE', r'C:\Thornswood-Docs\data\for-bot\staff-announcements.json')
RECEIPTS = os.environ.get('STAFF_ANNOUNCEMENT_RECEIPTS', r'C:\Thornswood-Docs\data\from-bot\staff-announcement-receipts.json')
INTENT = os.path.join(DATA_DIR, 'staff-announcement-intents.json')
SOURCE = 'game-announcements'
WINDOW_MS = 15 * 60000
KEEP_MS = 30 * 86400000


def requests():
    try:
        with open(REQUESTS, encoding='utf-8-sig') as f:
            rows = json.load(f)
    except FileNotFoundError:
        return []
    except (OSError, ValueError):
        return None
    if not isinstance(rows, list) or any(not isinstance(r, dict) for r in rows):
        return None
    return rows


def channel_for(realm):
    if realm == 'main':
        return announcements_channel()
    if realm == 'dev':
        return client.get_channel(WATCH_ID) if WATCH_ID else None
    return None


def valid_row(row):
    return (row.get('realm') in ('main', 'dev') and
            isinstance(row.get('id'), str) and re.fullmatch(r'[a-zA-Z0-9_-]{8,100}', row['id']) and
            isinstance(row.get('text'), str) and 0 < len(row['text']) <= 300 and
            type(row.get('when')) is int and row.get('state') in ('queued', 'cancelled', 'failed'))


def copy_key(row):
    return '%s:%s' % (row['realm'], row['id'])


def published_state(state, rows, now):
    receipts = {}
    for row in rows:
        key = copy_key(row)
        post = state.get(SOURCE, {}).get(key)
        if not post:
            continue
        if 'message' in post:
            receipts[key] = {'state': 'sent', 'message': str(post['message']),
                             'sentAt': max(row['when'], (int(post['message']) >> 22) + 1420070400000)}
        else:
            receipts[key] = {'state': 'pending'}
    return receipts


async def announcement_pass(state, rows, now, save, publish, intent=INTENT, reread=requests):
    if rows is None or any(not valid_row(row) for row in rows):
        log('game announcements: queue unreadable, no message sent')
        return
    if await reconcile_copies(state, SOURCE, client):
        save(state)
    for row in rows:
        key = copy_key(row)
        if row['state'] != 'queued' or not row['when'] <= now <= row['when'] + WINDOW_MS:
            continue
        if key in state.get(SOURCE, {}):
            continue
        # Re-read the atomic site request immediately before sending. A
        # cancellation accepted before its due time must win over stale reads.
        fresh = reread()
        if fresh is None or not any(valid_row(r) and copy_key(r) == key and r == row for r in fresh):
            continue
        # Only a game-owned immutable scheduled request can reach this path.
        # send_copy persists a marker before the first outbound request and
        # will never resend an uncertain transaction after a restart.
        text = '# Announcement\n' + as_typed(row['text'], 300)
        await send_copy(intent, state, SOURCE, [key], text, client,
                        channel_getter=lambda: channel_for(row['realm']))
    # Preserve a pending marker even if its source no longer exists. Sent
    # rows can age with the same retention as the site queue.
    present = {copy_key(row) for row in rows if row['when'] + KEEP_MS > now}
    posts = state.get(SOURCE, {})
    gone = [key for key, post in posts.items() if key not in present and 'message' in post]
    if gone:
        for key in gone:
            del posts[key]
        save(state)
    publish(published_state(state, rows, now))


async def watch_game_announcements():
    await client.wait_until_ready()
    intent = INTENT
    state = copy_state(intent)
    if state is None:
        log('game announcements: intent record unreadable; delivery paused')
        return
    while not client.is_closed():
        try:
            rows = requests()
            await announcement_pass(state, rows, int(time.time()*1000),
                                    lambda data: _state_write(INTENT,data),
                                    lambda data: _state_write(RECEIPTS,data))
        except Exception as e:
            log('game announcements: delivery pass failed (%s)' % type(e).__name__)
        await asyncio.sleep(5)
