"""
The ping buttons, in #welcome.

Part of the bot: bot.py loads it (#5357).

Updates Pings covers live releases in #updates (bot_news.py), and
Announcements Pings covers live restarts in #announcements (bot_restarts.py).
Staff can use Roleplay Connections Pings for meetups in #roleplay-connections.
Each role has a button that toggles it on or off. The staff side also pings
Updates Pings for dev releases in #staff-news and Announcements Pings for dev
restarts in #staff-updates (Patrick, 15 Nov 2026).

RENAMED 28 Nov 2026 (Patrick, before the wipe of 29 Nov: "News needs changed
to Updates, News pings to Updates pings, Updates needs changed to
Announcements and Updates pings needs changed to Announcements pings"). The
two roles keep their ids and whoever holds them: ensure_ping_roles renames
them (PING_WAS) before it makes anything, so no second role of either name
is ever made beside the old one.

They were under the hold buttons in #choose-your-hold until 12 Nov 2026, when
Patrick moved them out: "those buttons don't fit well there and also aren't
IC nor about choosing a hold so maybe in #welcome". #choose-your-hold opens
only to Playtesters and staff, so a Member who read #news and #updates could
not ask to be pinged for them (the two channels are #updates and
#announcements since 28 Nov 2026). #welcome opens with Member (the order of
bot_rules_gate.py), so Members can press them.
Pressing them takes the same: Member, Playtester or a staff role, the second
lock, so a button reached some other way does nothing for somebody not in.

The roles are made when missing, not mentionable, so only the bot and
staff who can already mention everyone can ping them.
"""
import os
import traceback

import discord

from bot_core import _who_hits, by_name, client, log
from bot_rules_gate import MEMBER_IDS, MEMBER_NAMES, keeps_more


PING_CHANNEL = [n.strip().lower() for n in
                os.environ.get('PING_CHANNEL', 'welcome').split(',') if n.strip()]
# key, role name, button label
PINGS = [('updates', 'Updates Pings', 'Updates pings'),
         ('announcements', 'Announcements Pings', 'Announcements pings'),
         ('roleplay-connections', 'Roleplay Connections Pings', 'Roleplay connections pings')]
UPDATES_PING_ROLE = 'Updates Pings'
ANNOUNCEMENTS_PING_ROLE = 'Announcements Pings'

# (old name, new name), in the order they are renamed. Updates Pings is
# renamed to Announcements Pings first, so the name Updates Pings is free
# when News Pings takes it. A rename happens only while the old name is there
# and the new one is not, so once both are done this asks for nothing.
PING_WAS = (('Updates Pings', 'Announcements Pings'),
            ('News Pings', 'Updates Pings'))

PING_FIRST_LINE = '**Pings**'
PING_PANEL = (PING_FIRST_LINE + '\n\n'
              'Updates pings you when the bot posts a change to the live server, '
              'the launcher, the site or the Discord in #updates. Announcements '
              'pings you a few minutes before the live game server restarts, in '
              '#announcements. Opt into Roleplay connections pings for meetup notices from '
              'staff in #roleplay-connections. Press a button again to stop.')


def may_ping(who):
    """Member, Playtester or staff: everybody who can read #updates and
       #announcements."""
    return _who_hits(who, MEMBER_IDS, MEMBER_NAMES) or keeps_more(who)


def _role(guild, name):
    for r in getattr(guild, 'roles', None) or []:
        if r.name.lower() == name.lower():
            return r
    return None


def _can_give(guild, role):
    """Discord refuses a role at or above the bot's own highest with a bare
       Forbidden, so it is checked first and said in words."""
    me = guild.me
    return bool(me.guild_permissions.manage_roles) and role < me.top_role


async def _say(interaction, text):
    await interaction.response.send_message(text, ephemeral=True)


async def toggle_ping(interaction, name):
    guild, who = interaction.guild, interaction.user
    if guild is None or not may_ping(who):
        await _say(interaction, 'Pings open with the Member role: react to the '
                                'rules in #rules for it.')
        return
    role = _role(guild, name)
    if role is None or not _can_give(guild, role):
        log('cannot give %s: the role is missing, or the bot has no Manage '
            'Roles, or its own role is not above it.' % name)
        await _say(interaction, 'Pings cannot be changed right now. Ask staff.')
        return
    try:
        if role in who.roles:
            await who.remove_roles(role, reason='Turned off in #welcome')
            await _say(interaction, '%s off.' % name)
        else:
            await who.add_roles(role, reason='Turned on in #welcome')
            await _say(interaction, '%s on.' % name)
    except Exception:
        log('ping toggle failed:\n' + traceback.format_exc())
        await _say(interaction, 'That did not go through. Try again, or ask staff.')


class PingButton(discord.ui.Button):
    def __init__(self, key, name, label):
        super().__init__(label=label, style=discord.ButtonStyle.primary,
                         custom_id='thornswood:ping:' + key, row=0)
        self.role_name = name

    async def callback(self, interaction):
        await toggle_ping(interaction, self.role_name)


class PingPanel(discord.ui.View):
    """Persistent, like the hold panel, so the buttons outlive a restart."""
    def __init__(self):
        super().__init__(timeout=None)
        for key, name, label in PINGS:
            self.add_item(PingButton(key, name, label))


def _ids_wanted():
    return ['thornswood:ping:' + k for k, _, _ in PINGS]


def _ids(msg):
    ids = []
    try:
        for row in getattr(msg, 'components', None) or []:
            for item in getattr(row, 'children', None) or []:
                ids.append(getattr(item, 'custom_id', ''))
    except Exception:
        return []
    return ids


def ping_panel_is_current(msg):
    return getattr(msg, 'content', None) == PING_PANEL and _ids(msg) == _ids_wanted()


def ping_role(guild, name):
    """The role to ping, or None when it is not there."""
    return _role(guild, name)


async def rename_ping_roles(guild):
    """The renames of PING_WAS, in order. False when one Discord refused, so
       nothing is made beside a role that still has its old name: the old
       Updates Pings, still so named, would otherwise be pinged for releases
       and a new empty Announcements Pings for restarts."""
    for old, new in PING_WAS:
        role = _role(guild, old)
        if role is None or _role(guild, new) is not None:
            continue
        try:
            await role.edit(name=new, reason='Renamed by Patrick on 28 Nov 2026')
            log('renamed the %s role to %s' % (old, new))
        except Exception:
            log('could not rename %s to %s, so no ping role is made until it '
                'is:\n' % (old, new) + traceback.format_exc())
            return False
    return True


async def ensure_ping_roles(guild):
    if not await rename_ping_roles(guild):
        return
    for _, name, _ in PINGS:
        if _role(guild, name) is not None:
            continue
        if not guild.me.guild_permissions.manage_roles:
            log('there is no %s role and the bot cannot make one without '
                'Manage Roles.' % name)
            continue
        try:
            await guild.create_role(name=name, mentionable=False,
                                    reason='Ping role for the buttons in #welcome')
            log('made the %s role' % name)
        except Exception:
            log('could not make %s:\n' % name + traceback.format_exc())


async def ensure_ping_panel(guild):
    await ensure_ping_roles(guild)
    ch = by_name(guild, PING_CHANNEL)
    if ch is None:
        log('there is no #%s in "%s", so there are no ping buttons. Set '
            'PING_CHANNEL in bot.env.json to the right channel.'
            % (PING_CHANNEL[0], guild.name))
        return
    try:
        async for m in ch.history(limit=50):
            if (m.author.id == client.user.id and m.components and
                    any(i.startswith('thornswood:ping:') for i in _ids(m))):
                if ping_panel_is_current(m):
                    log('ping panel is already current in #%s' % ch.name)
                    return
                await m.edit(content=PING_PANEL, view=PingPanel())
                log('ping panel updated in #%s' % ch.name)
                return
        await ch.send(PING_PANEL, view=PingPanel())
        log('ping panel posted in #%s' % ch.name)
    except Exception:
        log('could not post the ping panel in #%s:\n' % ch.name
            + traceback.format_exc())
