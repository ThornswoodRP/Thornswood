"""
A Jarl's hold offices.

Part of the bot: bot.py loads it (#5357).
"""
import os
import traceback

import discord

from bot_base import DATA_DIR
from bot_core import _state_read, _state_write, as_typed, log
from bot_holds import OFFICE_TOWNS, _role, jarl_role
from bot_staff_channel import watch_say


# #2551. Patrick, 15 Oct: each hold has a Court, a Steward and Guards, and
# they are Discord roles ("<Hold> Court", "Steward of <Hold>", "Guard of
# <Hold>", made by Apply-Discord.py and never hoisted). They are given and
# taken in the game only (Patrick, 21 Dec 2026): that hold's Jarl on the
# court's pages in the Esc menu, or staff on Courts, and the site sets the
# role with this bot's token. The role is the one truth, so nothing here or in
# the game keeps a list of who holds what.
#
# If two accounts hold one hold's "Jarl of <Hold>" role (Raven Rock's is
# "Councilor of Raven Rock", bot_holds.SEAT_TITLES), neither acts as Jarl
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
    seat = clean(row.get('role'), 40) or 'Jarl'
    title = seat.split(' of ')[0]
    if did == 'jarlclash':
        people = [p for p in (row.get('people') or []) if isinstance(p, dict)]
        named = ', '.join('%s (account %s)' % (clean(p.get('name'), 40) or 'somebody',
                                               clean(p.get('id'), 24) or '?')
                          for p in people[:10])
        return ('**Two %ss of one hold:** %d accounts hold the %s role: %s. '
                'Neither acts as %s in the game until staff take the role '
                'from all but one.'
                % (title, len(people), seat, named, title))[:1900]
    if did == 'jarlclear':
        return ('**One %s again:** one account or none holds the %s role now, '
                'so whoever holds it acts as %s again.'
                % (title, seat, title))[:1900]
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
            % (jarl, 'staff for ' + town if row.get('staff') else jarl_role(town), did_text, where))[:1900]


# The in-world roles the game reads, as Apply-Discord.py makes them: name,
# colour, shown as a group of its own. The office roles are never hoisted
# (Patrick, 15 Oct); the Jarl roles are.
JARL_COLOUR = 0xE0C56A
OFFICE_COLOUR = 0xA8977A


# The id each of these roles had when the bot last saw it, by server and by
# what the role is for ("jarl:Raven Rock"), and the hand-given name staff were
# last told about. A role's id outlives its name, so a role somebody renamed
# in Discord is known for what it is. Until 23 Dec 2026 a missing name was all
# the bot looked at: the Storyteller renamed "Jarl of Raven Rock", and the
# next start made an empty second one beside it.
OFFICE_ROLE_IDS = os.path.join(DATA_DIR, 'office-roles.json')


def office_roles_wanted():
    """[(what it is for, name, colour, shown as a group of its own)]"""
    out = [('jarl:' + t, jarl_role(t), JARL_COLOUR, True) for t in OFFICE_TOWNS]
    for t in OFFICE_TOWNS:
        for o, _ in OFFICES:
            out.append((o + ':' + t, office_role(o, t), OFFICE_COLOUR, False))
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

    A role renamed by hand is not missing: no second one is made, and staff
    are told once, because the game reads the offices by exact name.
    """
    if not guild.me.guild_permissions.manage_roles:
        log('the office roles cannot be made: the bot has no Manage Roles.')
        return []
    state = _state_read(OFFICE_ROLE_IDS)
    if state is None:
        log('%s cannot be read, so no office role is made: a missing one may '
            'only have been renamed.' % OFFICE_ROLE_IDS)
        return []
    mine = state.setdefault(str(guild.id), {'ids': {}, 'told': {}})
    ids, told = mine['ids'], mine['told']
    by_id = dict((r.id, r) for r in guild.roles)
    wanted = office_roles_wanted()
    seats = set(name for _, name, _, hoist in wanted if hoist)
    made = []
    for key, name, colour, hoist in wanted:
        there = _role(guild, name)
        if there is not None:
            ids[key] = there.id
            told.pop(key, None)
            continue
        renamed = by_id.get(ids.get(key))
        if renamed is not None:
            log('the %s role is called %s in Discord now, so no other is made.'
                % (name, renamed.name))
            if told.get(key) != renamed.name and await watch_say(
                    '**A hold role was renamed in Discord:** %s is called %s now. The game reads '
                    'it by its exact name, so nobody holds that office in the game until it is '
                    '%s again, or the new name is put in the bot, the site and the game.'
                    % (name, as_typed(renamed.name, 100), name)):
                told[key] = renamed.name
            continue
        under = [r for r in guild.roles
                 if (r.name in seats if hoist else r.name.startswith('Citizen of '))]
        try:
            role = await guild.create_role(name=name, colour=discord.Colour(colour), hoist=hoist,
                                           mentionable=True, reason='Thornswood hold offices (#2551)')
            made.append(name)
            ids[key] = role.id
            if under:
                low = min(under, key=lambda r: r.position)
                try:
                    await role.edit(position=max(1, low.position))
                except Exception:
                    log('made %s, and could not move it under %s:\n' % (name, low.name)
                        + traceback.format_exc())
        except Exception:
            log('could not make the %s role:\n' % name + traceback.format_exc())
    _state_write(OFFICE_ROLE_IDS, state)
    if made:
        log('made the office roles that were missing: %s' % ', '.join(made))
    return made
