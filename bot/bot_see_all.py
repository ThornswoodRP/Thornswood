"""
Takes down the See every faction and hold panel.

Part of the bot: bot_ready.py calls it once a server is ready.

#9479 (20 Dec 2026) put a panel with a "See every faction and hold" button in
the staff channel the bot speaks in, to hand staff an opt-in role (#7535).
Patrick, 21 Dec 2026, on seeing it: "what the fuck is the point of it I don't
understand it seems like useless clutter". The role and its button are gone
from the plan and the bot; this takes the one post down.

The post is found by the message id the bot wrote down when it posted it
(see-all-panel.json, in its data), never by its words, so nothing else of the
bot's is touched. Once the post is down the record goes with it, so a restart
does nothing more.
"""
import json
import os
import traceback

import discord

from bot_base import DATA_DIR
from bot_core import WATCH_ID, client, log


# Which message in the staff channel was the panel, by server, as the bot
# that posted it wrote it down.
SEE_ALL_POST = os.path.join(DATA_DIR, 'see-all-panel.json')
SEE_ALL_ID = 'thornswood:see-all'


def _ids(msg):
    ids = []
    for row in getattr(msg, 'components', None) or []:
        for item in getattr(row, 'children', None) or []:
            ids.append(getattr(item, 'custom_id', ''))
    return ids


def _posts():
    """{server id: panel message id}, {} when nothing was ever posted, and
       None when the record will not read."""
    try:
        with open(SEE_ALL_POST, encoding='utf-8') as f:
            got = json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        return None
    return got if isinstance(got, dict) else None


def _forget(guild_id):
    rec = _posts() or {}
    rec.pop(str(guild_id), None)
    if not rec:
        os.remove(SEE_ALL_POST)
        return
    tmp = SEE_ALL_POST + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(rec, f)
    os.replace(tmp, SEE_ALL_POST)


async def take_down_see_all_panel(guild):
    rec = _posts()
    if rec is None:
        log('%s cannot be read, so the see-all panel was not taken down. '
            'Mend the file; the post is the message it names.' % SEE_ALL_POST)
        return
    mid = rec.get(str(guild.id))
    if not mid:
        return
    ch = guild.get_channel(WATCH_ID) if WATCH_ID else None
    if ch is None:
        log('the see-all panel (message %s) was not taken down: the staff '
            'channel is not one this bot can see in "%s" (id %s, from '
            'staff-channel.txt)' % (mid, guild.name, WATCH_ID or 'missing'))
        return
    try:
        try:
            m = await ch.fetch_message(int(mid))
        except discord.NotFound:
            m = None
        if m is not None:
            if m.author.id != client.user.id or SEE_ALL_ID not in _ids(m):
                log('message %s in #%s is not the see-all panel, so it was '
                    'left alone and the record dropped' % (mid, ch.name))
            else:
                await m.delete()
                log('see-all panel taken down in #%s' % ch.name)
        _forget(guild.id)
    except Exception:
        log('could not take the see-all panel down in #%s:\n' % ch.name
            + traceback.format_exc())
