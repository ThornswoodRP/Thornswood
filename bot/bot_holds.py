"""
The hold panel.

Part of the bot: bot.py loads it (#5357).
"""
import os
import traceback

import discord

from bot_core import (STAFF_IDS, STAFF_NAMES, _role_tokens, _who_hits, by_name,
    client, log)


# #choose-your-hold, where a Playtester picks which holds' channels they see.
# The ping buttons were here until 12 Nov 2026; they are in #welcome now
# (bot_pings.py).
#
# The hold channels are private: each hold's category is open to its own
# Citizen, Jarl and officers and to staff, so a Citizen role is what opens
# it. A pick here is not where a character lives in the game, only which hold
# channels somebody sees in Discord, so they keep the clutter down to the
# holds they want (Patrick, 27 Nov 2026, #7053: "let people click on more
# than one hold and than be able to remove holds they dont want to have access
# to anymore"). So each button is that hold alone: pressing it opens the hold,
# pressing it again closes it, and the other holds are left as they are.
# Until #7053 there was one hold per person and a second pick took the first
# away. Jarl roles are never touched here; a Jarl is appointed, not picked.
#
# Only somebody with the Member role, or a staff role, can use it. The channel
# is hidden from everybody else already, and this is the second lock, so a
# button reached some other way still does nothing for somebody not yet in.
HOLD_CHANNEL = [n.strip().lower() for n in
                os.environ.get('HOLD_CHANNEL', 'choose-your-hold').split(',')
                if n.strip()]
MEMBER_ROLE = os.environ.get('MEMBER_ROLE', 'Member').strip().lower()
MEMBER_IDS, MEMBER_NAMES = _role_tokens([MEMBER_ROLE] if MEMBER_ROLE else [])
# Raven Rock is a hold like the nine since #3317 (Patrick, 22 Oct, page card
# q-3317-raven-rock, A), last, on a row of its own on the panel.
HOLDS = ['Whiterun', 'Solitude', 'Windhelm', 'Riften', 'Markarth',
         'Dawnstar', 'Morthal', 'Falkreath', 'Winterhold', 'Raven Rock']
# The towns a hold role can name: every hold, Raven Rock included.
OFFICE_TOWNS = list(HOLDS)
# What a hold's seat is called where it is not Jarl. Raven Rock is Dunmer and
# is led by a councilor (The Infamous Storyteller, 23 Dec 2026). The same in
# Apply-Discord.py, site/lib/members.js and the gamemode's property.ts.
SEAT_TITLES = {'Raven Rock': 'Councilor'}


def seat_title(hold):
    return SEAT_TITLES.get(hold, 'Jarl')


def jarl_role(hold):
    """The role of a hold's seat, as Apply-Discord.py makes it and the site
       reads it: "Jarl of Whiterun", "Councilor of Raven Rock"."""
    return seat_title(hold) + ' of ' + hold

HOLD_PANEL = ('**Choose your holds**\n\n'
              'Press a hold to open its channels, and press it again to close '
              'them. Open as many as you like. This only picks which hold '
              'channels you see here, not where your character lives.')


def _citizen(hold):
    return 'Citizen of ' + hold


def _role(guild, name):
    want = name.lower()
    for r in guild.roles:
        if r.name.lower() == want:
            return r
    return None


def _may_pick(member):
    return (_who_hits(member, MEMBER_IDS, MEMBER_NAMES)
            or _who_hits(member, STAFF_IDS, STAFF_NAMES))


def _can_give(guild, role):
    """
    Discord refuses a role at or above the bot's own highest role with a
    Forbidden and nothing else, so it is checked first and said in words.
    """
    me = guild.me
    return bool(me.guild_permissions.manage_roles) and role < me.top_role


async def _say(interaction, text):
    await interaction.response.send_message(text, ephemeral=True)


def _open_now(roles):
    """The holds these roles open, in the panel's order, said in words.
       Worked out from the roles the press leaves, not read back from the
       member: Discord sends the changed member later, on its own event."""
    have = set(r.name.lower() for r in roles)
    held = [h for h in HOLDS if _citizen(h).lower() in have]
    if not held:
        return 'You have no holds open.'
    return 'Your holds: %s.' % ', '.join(held)


async def pick_hold(interaction, hold):
    guild, who = interaction.guild, interaction.user
    if guild is None or not _may_pick(who):
        await _say(interaction, 'Holds open once your application is approved '
                                'and you have the Member role.')
        return
    role = _role(guild, _citizen(hold))
    if role is None or not _can_give(guild, role):
        log('cannot give %s: the role is missing, or the bot has no Manage '
            'Roles, or its own role is not above it.' % _citizen(hold))
        await _say(interaction, 'That hold cannot be given out right now. Ask '
                                'staff to give it to you.')
        return
    try:
        if role in who.roles:
            await who.remove_roles(role, reason='Closed a hold in #choose-your-hold')
            now = [r for r in who.roles if r != role]
            said = 'The %s channels are closed to you now.' % hold
        else:
            await who.add_roles(role, reason='Opened a hold in #choose-your-hold')
            now = list(who.roles) + [role]
            said = 'The %s channels are open to you now.' % hold
        await _say(interaction, said + ' ' + _open_now(now))
    except Exception:
        log('hold pick failed:\n' + traceback.format_exc())
        await _say(interaction, 'That did not go through. Try again, or ask staff.')


class HoldButton(discord.ui.Button):
    def __init__(self, hold, row):
        super().__init__(label=hold, style=discord.ButtonStyle.secondary,
                         custom_id='thornswood:hold:' + hold.lower(), row=row)
        self.hold = hold

    async def callback(self, interaction):
        await pick_hold(interaction, self.hold)


# THE PANEL'S ROWS (#3317, Patrick, 22 Oct: "These button layouts also need
# fixed"). Five holds to a row wrapped on a phone, four and then Markarth on
# its own, three and then Winterhold on its own. Three to a row fits a phone
# and reads as a block on a desktop: nine holds in three rows of three, and
# Raven Rock on a row of its own under them.
HOLDS_PER_ROW = 3


class HoldPanel(discord.ui.View):
    """Persistent, like the ticket panel, so the buttons outlive a restart."""
    def __init__(self):
        super().__init__(timeout=None)
        for i, hold in enumerate(HOLDS):
            self.add_item(HoldButton(hold, i // HOLDS_PER_ROW))


def _hold_rows_wanted():
    """The panel's buttons by row, as Discord gives a posted message back."""
    ids = ['thornswood:hold:' + h.lower() for h in HOLDS]
    return [ids[i:i + HOLDS_PER_ROW] for i in range(0, len(ids), HOLDS_PER_ROW)]


def _rows(msg):
    """A posted message's buttons by row, so a panel laid out differently
       is not taken for current because its buttons are the same."""
    try:
        return [[getattr(item, 'custom_id', '') for item in getattr(row, 'children', None) or []]
                for row in getattr(msg, 'components', None) or []]
    except Exception:
        return []


def _hold_ids(msg):
    ids = []
    try:
        for row in getattr(msg, 'components', None) or []:
            for item in getattr(row, 'children', None) or []:
                ids.append(getattr(item, 'custom_id', ''))
    except Exception:
        return []
    return ids


def hold_panel_is_current(msg):
    return (getattr(msg, 'content', None) == HOLD_PANEL and
            _rows(msg) == _hold_rows_wanted())


async def ensure_hold_panel(guild):
    ch = by_name(guild, HOLD_CHANNEL)
    if ch is None:
        log('there is no #%s in "%s", so there is no hold panel. Set '
            'HOLD_CHANNEL in bot.env.json to the right channel.'
            % (HOLD_CHANNEL[0], guild.name))
        return

    missing = [_citizen(h) for h in HOLDS if _role(guild, _citizen(h)) is None]
    if missing:
        log('these hold roles are missing, so those buttons will say so: %s'
            % ', '.join(missing))

    try:
        async for m in ch.history(limit=30):
            # Its own message, by its buttons: anything else of
            # the bot's in this channel must not be written over.
            if (m.author.id == client.user.id and m.components and
                    any(i.startswith('thornswood:hold:') for i in _hold_ids(m))):
                if hold_panel_is_current(m):
                    log('hold panel is already current in #%s' % ch.name)
                    return
                await m.edit(content=HOLD_PANEL, view=HoldPanel())
                log('hold panel updated in #%s' % ch.name)
                return
        await ch.send(HOLD_PANEL, view=HoldPanel())
        log('hold panel posted in #%s' % ch.name)
    except Exception:
        log('hold panel failed:\n' + traceback.format_exc())
