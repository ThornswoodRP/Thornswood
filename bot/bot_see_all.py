"""
The See Every Faction and Hold button, in #staff-general.

Part of the bot: bot.py loads it (#7535).

Patrick, 29 Nov 2026, A on the Discord organization cards: a role that staff
opt into to see every faction and hold. The Discord plan opens every hold and
faction category to the role (Apply-Discord.py, SEE_ALL in HOLD_STAFF and
FACTION_STAFF); this button gives it and takes it back. Pressing it again
turns it off.

Only a staff member gets it: #staff-general is shut to everybody else, and the
button checks the rank again, so a button reached some other way does nothing
for somebody not on staff.
"""
import os
import traceback

import discord

from bot_core import by_name, client, log


SEE_ALL = 'See Every Faction and Hold'
SEE_ALL_CHANNEL = [n.strip().lower() for n in
                   os.environ.get('SEE_ALL_CHANNEL', 'staff-general').split(',')
                   if n.strip()]
# Every staff rank, by name: Apply-Discord.py's STAFF
# (test-7535-see-all.py holds the two together).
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
            await who.remove_roles(role, reason='Turned off in #staff-general')
            await _say(interaction, 'Off. You see the holds and factions your rank opens.')
        else:
            await who.add_roles(role, reason='Turned on in #staff-general')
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


async def ensure_see_all_panel(guild):
    """The panel in #staff-general: posted when missing, rewritten when its
       words or button changed, left alone when current. The role itself is
       the plan's, so nothing is made here."""
    ch = by_name(guild, SEE_ALL_CHANNEL)
    if ch is None:
        log('there is no #%s in "%s", so there is no See every faction and hold '
            'button. Set SEE_ALL_CHANNEL in bot.env.json to the right channel.'
            % (SEE_ALL_CHANNEL[0], guild.name))
        return
    try:
        async for m in ch.history(limit=50):
            if m.author.id == client.user.id and SEE_ALL_ID in _ids(m):
                if see_all_panel_is_current(m):
                    log('see-all panel is already current in #%s' % ch.name)
                    return
                await m.edit(content=SEE_ALL_PANEL, view=SeeAllPanel())
                log('see-all panel updated in #%s' % ch.name)
                return
        await ch.send(SEE_ALL_PANEL, view=SeeAllPanel())
        log('see-all panel posted in #%s' % ch.name)
    except Exception:
        log('could not post the see-all panel in #%s:\n' % ch.name
            + traceback.format_exc())
