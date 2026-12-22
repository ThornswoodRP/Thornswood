"""
A Jarl's hold offices.

Part of the bot: bot.py loads it (#5357).
"""
import traceback

import discord

from bot_core import as_typed, log
from bot_holds import OFFICE_TOWNS, _role


# #2551. Patrick, 15 Oct: each hold has a Court, a Steward and Guards, and
# they are Discord roles ("<Hold> Court", "Steward of <Hold>", "Guard of
# <Hold>", made by Apply-Discord.py and never hoisted). They are given and
# taken in the game only (Patrick, 21 Dec 2026): that hold's Jarl on the
# Office page of the Esc menu, or staff on Hold offices, and the site sets the
# role with this bot's token. The role is the one truth, so nothing here or in
# the game keeps a list of who holds what.
#
# If two accounts hold one hold's "Jarl of <Hold>" role, neither acts as Jarl
# until staff take it from all but one (Patrick, 15 Oct). That, and every
# change, comes to the staff channel through the site's moderation.log
# (watch_moderation, office_text).
OFFICES = [('court', 'Court'), ('steward', 'Steward'), ('guard', 'Guard')]


def office_role(office, town):
    """The role's exact name, as Apply-Discord.py makes it and the site reads it."""
    if office == 'court':
        return town + ' Court'
    if office == 'steward':
        return 'Steward of ' + town
    if office == 'guard':
        return 'Guard of ' + town
    return ''


def office_text(row):
    """
    One office line for the staff channel, from the site's moderation.log: a
    change by a Jarl or staff (office), two accounts holding one
    hold's Jarl role (jarlclash), and that ending (jarlclear). Names were
    typed by people, so they are escaped. None for a row that is not one.
    """
    if not isinstance(row, dict):
        return None
    clean = as_typed
    did = row.get('did')
    if did == 'jarlclash':
        people = [p for p in (row.get('people') or []) if isinstance(p, dict)]
        named = ', '.join('%s (account %s)' % (clean(p.get('name'), 40) or 'somebody',
                                               clean(p.get('id'), 24) or '?')
                          for p in people[:10])
        return ('**Two Jarls of one hold:** %d accounts hold the %s role: %s. '
                'Neither acts as Jarl in the game until staff take the role '
                'from all but one.'
                % (len(people), clean(row.get('role'), 40) or 'Jarl', named))[:1900]
    if did == 'jarlclear':
        return ('**One Jarl again:** one account or none holds the %s role now, '
                'so whoever holds it acts as Jarl again.'
                % (clean(row.get('role'), 40) or 'Jarl'))[:1900]
    if did != 'office':
        return None

    def person(name, pid):
        try:
            pid = int(pid)
        except (TypeError, ValueError):
            pid = 0
        if pid <= 0:
            return clean(name, 40) or 'somebody'
        return '%s (profile %d)' % (clean(name, 40) or 'somebody', pid)

    hold = clean(row.get('hold'), 20)
    town = hold
    for t in OFFICE_TOWNS:
        if t.lower().replace(' ', '') == hold:
            town = t
    where = 'in the game, on the dev server' if row.get('from') == 'dev' else 'in the game'
    role = clean(row.get('role'), 40) or 'an office'
    jarl = person(row.get('byName'), row.get('by'))
    them = person(row.get('whoName'), row.get('who'))
    if row.get('give'):
        did_text = 'gave %s the %s role' % (them, role)
    else:
        did_text = 'took the %s role from %s' % (role, them)
    return ('**Hold office:** %s, %s, %s, %s.'
            % (jarl, ('staff for ' if row.get('staff') else 'Jarl of ') + town, did_text, where))[:1900]


# The in-world roles the game reads, as Apply-Discord.py makes them: name,
# colour, shown as a group of its own. The office roles are never hoisted
# (Patrick, 15 Oct); the Jarl roles are.
JARL_COLOUR = 0xE0C56A
OFFICE_COLOUR = 0xA8977A


def office_roles_wanted():
    out = [('Jarl of ' + t, JARL_COLOUR, True) for t in OFFICE_TOWNS]
    for t in OFFICE_TOWNS:
        for o, _ in OFFICES:
            out.append((office_role(o, t), OFFICE_COLOUR, False))
    return out


async def ensure_office_roles(guild):
    """
    Make any Jarl or office role the game reads that is missing, the way the
    hold panel makes its two ping roles, so the offices can be given as soon
    as the bot is running, without a run of Apply-Discord.py (which
    asks for the bot's token at a prompt). Raven Rock's included (#2551,
    Patrick, 16 Oct). Nothing that is there is changed. A new Jarl role goes
    under the lowest Jarl role there is, and a new office role under the
    lowest Citizen role, where Apply-Discord.py keeps them; a build later puts
    every role in its exact place. Says in bot.log what it made.
    """
    if not guild.me.guild_permissions.manage_roles:
        log('the office roles cannot be made: the bot has no Manage Roles.')
        return []
    made = []
    for name, colour, hoist in office_roles_wanted():
        if _role(guild, name) is not None:
            continue
        under = [r for r in guild.roles
                 if r.name.startswith('Jarl of ' if hoist else 'Citizen of ')]
        try:
            role = await guild.create_role(name=name, colour=discord.Colour(colour), hoist=hoist,
                                           mentionable=True, reason='Thornswood hold offices (#2551)')
            made.append(name)
            if under:
                low = min(under, key=lambda r: r.position)
                try:
                    await role.edit(position=max(1, low.position))
                except Exception:
                    log('made %s, and could not move it under %s:\n' % (name, low.name)
                        + traceback.format_exc())
        except Exception:
            log('could not make the %s role:\n' % name + traceback.format_exc())
    if made:
        log('made the office roles that were missing: %s' % ', '.join(made))
    return made
