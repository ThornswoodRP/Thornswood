"""
The See Every Faction and Hold button, in #staff-updates.

Part of the bot: bot.py loads it (#7535).

Patrick, 29 Nov 2026, A on the Discord organization cards: a role that staff
opt into to see every faction and hold. The Discord plan opens every hold and
faction category to the role (Apply-Discord.py, SEE_ALL in HOLD_STAFF and
FACTION_STAFF); this button gives it and takes it back. Pressing it again
turns it off.

The panel goes in #staff-updates, found by the id in staff-channel.txt, the
one the bot speaks in for staff: never by a channel's name, which can be two
channels (#2940). Its message id is written down in the bot's data, so the
alerts that go in after it never hide it and a restart never posts a second.

Only a staff member gets it: #staff-updates is shut to everybody else, and the
button checks the rank again, so a button reached some other way does nothing
for somebody not on staff.
"""
import json
import os
import traceback

import discord

from bot_base import DATA_DIR
from bot_core import WATCH_ID, client, log


SEE_ALL = 'See Every Faction and Hold'
# Which message in #staff-updates is the panel, by server: the bot's own,
# beside joins.json.
SEE_ALL_POST = os.path.join(DATA_DIR, 'see-all-panel.json')
# Every staff rank, by name: Apply-Discord.py's STAFF
# (test-7535-see-all-and-law-index.py holds the two together).
STAFF_RANKS = ('Owner', 'Co-Owner',
               'Lead Dev', 'Dev',
               'Lead Gamemaster', 'Gamemaster', 'Trial Gamemaster',
               'Lead Loremaster', 'Loremaster',
               'Lead Moderator', 'Moderator',
               'Lead Content Creator', 'Content Creator',
               'Lead Support', 'Support')

SEE_ALL_ID = 'thornswood:see-all'
SEE_ALL_FIRST_LINE = '**See every faction and hold**'
SEE_ALL_PANEL = (SEE_ALL_FIRST_LINE + '\n\n'
                 'Your rank opens the holds and factions you work in. Press the '
                 'button to see every one of them, and press it again to go back.')


def on_staff(who):
    names = set(r.name.lower() for r in (getattr(who, 'roles', None) or []))
    return any(n.lower() in names for n in STAFF_RANKS)


def _role(guild, name):
    for r in getattr(guild, 'roles', None) or []:
        if r.name.lower() == name.lower():
            return r
    return None


async def _say(interaction, text):
    await interaction.response.send_message(text, ephemeral=True)


async def toggle_see_all(interaction):
    guild, who = interaction.guild, interaction.user
    if guild is None or not on_staff(who):
        await _say(interaction, 'This button is for staff.')
        return
    role = _role(guild, SEE_ALL)
    me = guild.me
    if role is None or not me.guild_permissions.manage_roles or not role < me.top_role:
        log('cannot give %s: the role is missing, or the bot has no Manage '
            'Roles, or its own role is not above it. The Discord plan makes '
            'the role.' % SEE_ALL)
        await _say(interaction, 'That cannot be changed right now. Tell a lead.')
        return
    try:
        if role in who.roles:
            await who.remove_roles(role, reason='Turned off with the staff button')
            await _say(interaction, 'Off. You see the holds and factions your rank opens.')
        else:
            await who.add_roles(role, reason='Turned on with the staff button')
            await _say(interaction, 'On. You see every hold and faction.')
    except Exception:
        log('see-all toggle failed:\n' + traceback.format_exc())
        await _say(interaction, 'That did not go through. Try again, or tell a lead.')


class SeeAllButton(discord.ui.Button):
    def __init__(self):
        super().__init__(label='See every faction and hold',
                         style=discord.ButtonStyle.secondary,
                         custom_id=SEE_ALL_ID, row=0)

    async def callback(self, interaction):
        await toggle_see_all(interaction)


class SeeAllPanel(discord.ui.View):
    """Persistent, like the ping buttons, so it outlives a restart."""
    def __init__(self):
        super().__init__(timeout=None)
        self.add_item(SeeAllButton())


def _ids(msg):
    ids = []
    try:
        for row in getattr(msg, 'components', None) or []:
            for item in getattr(row, 'children', None) or []:
                ids.append(getattr(item, 'custom_id', ''))
    except Exception:
        return []
    return ids


def see_all_panel_is_current(msg):
    return getattr(msg, 'content', None) == SEE_ALL_PANEL and _ids(msg) == [SEE_ALL_ID]


def _posts():
    """{server id: panel message id}. None when the record will not read, so
       nothing is posted that a lost record would make twice."""
    try:
        with open(SEE_ALL_POST, encoding='utf-8') as f:
            got = json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        return None
    return got if isinstance(got, dict) else None


def _keep(guild_id, message_id):
    rec = _posts() or {}
    rec[str(guild_id)] = message_id
    tmp = SEE_ALL_POST + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(rec, f)
    os.replace(tmp, SEE_ALL_POST)


async def ensure_see_all_panel(guild):
    """The panel in #staff-updates: posted when its recorded message is gone,
       rewritten when its words or button changed, left alone when current.
       The role itself is the plan's, so nothing is made here."""
    ch = guild.get_channel(WATCH_ID) if WATCH_ID else None
    if ch is None:
        log('no See every faction and hold button: #staff-updates is not a '
            'channel this bot can see in "%s" (id %s, from staff-channel.txt)'
            % (guild.name, WATCH_ID or 'missing'))
        return
    rec = _posts()
    if rec is None:
        log('%s cannot be read, so the see-all panel is left as it is. Mend '
            'the file rather than delete it, or a second panel is posted.'
            % SEE_ALL_POST)
        return
    try:
        mid = rec.get(str(guild.id))
        m = None
        if mid:
            try:
                m = await ch.fetch_message(int(mid))
            except discord.NotFound:
                m = None
        if m is not None and m.author.id == client.user.id and SEE_ALL_ID in _ids(m):
            if see_all_panel_is_current(m):
                log('see-all panel is already current in #%s' % ch.name)
                return
            await m.edit(content=SEE_ALL_PANEL, view=SeeAllPanel())
            log('see-all panel updated in #%s' % ch.name)
            return
        m = await ch.send(SEE_ALL_PANEL, view=SeeAllPanel(),
                          allowed_mentions=discord.AllowedMentions.none())
        _keep(guild.id, m.id)
        log('see-all panel posted in #%s' % ch.name)
    except Exception:
        log('could not post the see-all panel in #%s:\n' % ch.name
            + traceback.format_exc())
