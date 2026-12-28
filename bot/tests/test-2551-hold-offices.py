"""
test-2551-hold-offices.py

The hold offices are Discord roles (#2551). Patrick, 15 Oct:

  - Per hold the Discord builder makes "<Hold> Court", "Steward of <Hold>"
    and "Guard of <Hold>", keeps them in its never-delete list, and does not
    hoist them: only the Jarl and Citizen roles show separately.
  - They are given and taken in the game only, by that hold's Jarl or by staff
    (Patrick, 21 Dec 2026); test-role-panels-down.py has the old panel going.
  - If two accounts hold the same hold's Jarl role, neither acts as Jarl
    until staff fix it.
  - A change made in the game comes to staff the same way, through the
    site's moderation.log.

Holds:

  R1 every office role of every hold, Raven Rock's included (Patrick,
     16 Oct), is in the builder's role list, not hoisted, carrying nothing
     of its own (#3317), and under the Citizen roles
  R5 Raven Rock's seat is "Councilor of Raven Rock", hoisted like the Jarls,
     and it has a Citizen role and a category of its own
  E1 the running bot makes any Jarl or office role that is missing, the way
     it makes its ping roles, hoisted as the builder says, under the lowest
     Jarl or Citizen role, and touches none that is there
  E2 a role somebody renamed in Discord is not made a second time, and staff
     are told once; one that was deleted is made again
  R2 every one is in KEEP, with the Jarl and Citizen roles
  R3 the Jarl roles are still hoisted, and nothing else in world is (the
     Citizen roles lost their group in #3317)
  M1 the staff channel's line for a change in the game, for a clash and for
     the end of one, names who and what, and escapes what people typed

The builder and bot.py are imported for real, the builder under another name
so its __main__ block never runs. Read only. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import asyncio
import importlib.util
import itertools
import shutil
import tempfile

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')
# The bot writes which role is which there (office-roles.json).
DATA = tempfile.mkdtemp(prefix='ts-2551-')
os.environ['THORNSWOOD_BOT_DATA'] = DATA

PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord  # noqa: E402
except ImportError:
    print('SKIP  discord.py is not installed here, so the builder and the bot cannot be imported')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

spec = importlib.util.spec_from_file_location(
    'build_discord_2551', os.path.join(HERE, 'Apply-Discord.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

import harness_bot  # noqa: E402

bot = harness_bot.whole()
bot.log = lambda *a: None

# ------------------------------------------------------------ the builder --
names = [r[0] for r in B.ROLES]
office_names = []
for h in B.HOLDS:
    office_names += [h + ' Court', 'Steward of ' + h, 'Guard of ' + h]
rows = dict((r[0], r) for r in B.ROLES)
last_citizen = max(names.index('Citizen of ' + h) for h in B.HOLDS)
# Plain was the everyday set every role carried until #3317; since then a
# role carries nothing of its own and @everyone holds the base (Patrick, 22
# Oct, page card q-3317-role-base-perms, A).
yes('R1 every office role of every hold is made, not hoisted, carries nothing of its own, under the Citizen roles (%d)'
    % len(office_names),
    len(office_names) == 30 and 'Raven Rock' in B.HOLDS and all(n in rows for n in office_names)
    and all(rows[n][2] is False for n in office_names)
    and all(rows[n][3] == B.NONE for n in office_names)
    and all(names.index(n) > last_citizen for n in office_names))
yes('R2 every one is in KEEP, the never-delete list, with the Jarl and Citizen roles',
    all(n in B.KEEP for n in office_names)
    and all(B.jarl_role(h) in B.KEEP and ('Citizen of ' + h) in B.KEEP for h in B.HOLDS))
in_world = [r for r in B.ROLES if r[0].startswith(('Jarl of', 'Citizen of')) or r[0] in office_names]
# Citizens lost their group in #3317 (page card q-3317-member-list): a
# citizen shows under Playtester, the Jarls are the seats of the world.
yes('R3 the Jarl roles are still hoisted, and no Citizen or office role is',
    all(r[2] is True for r in in_world if r[0].startswith('Jarl of'))
    and all(r[2] is False for r in in_world if r[0].startswith('Citizen of'))
    and all(r[2] is False for r in in_world if r[0] in office_names))
yes('R4 the bot spells each office the way the builder makes it',
    all(bot.office_role(o, h) in rows for h in B.HOLDS for o, _ in bot.OFFICES))
# Raven Rock is a hold like the nine since #3317 (Patrick, 22 Oct, page card
# q-3317-raven-rock, A).
yes('R5 Raven Rock\'s seat is a Councilor\'s, hoisted, in KEEP, with a Citizen role and a category of its own',
    'Jarl of Raven Rock' not in rows and rows['Councilor of Raven Rock'][2] is True and 'Councilor of Raven Rock' in B.KEEP
    and 'Citizen of Raven Rock' in rows and 'Raven Rock' in dict(B.PLAN))
yes('R6 the bot makes the same roles the builder does, hoisted the same way',
    sorted((n, h) for _, n, _, h in bot.office_roles_wanted())
    == sorted((r[0], r[2]) for r in B.ROLES if r[0] in office_names or r[0] in B.JARLS))


# ------------------------------------------------- the roles the bot makes --
IDS = itertools.count(100)


class MadeRole(object):
    def __init__(self, name, position, hoist=False):
        self.name = name
        self.id = next(IDS)
        self.position = position
        self.hoist = hoist
        self.moves = []

    async def edit(self, position=None):
        self.moves.append(position)
        self.position = position


class RoleGuild(object):
    def __init__(self, names):
        self.roles = [MadeRole(n, 50 - i) for i, n in enumerate(names)]
        perms = discord.Permissions(manage_roles=True)
        self.me = type('Me', (), {'guild_permissions': perms})()
        self.created = []
        self.id = next(IDS)

    async def create_role(self, name=None, colour=None, hoist=False, mentionable=False, reason=None):
        r = MadeRole(name, 1, hoist)
        self.roles.append(r)
        self.created.append((name, hoist, reason))
        return r


async def roles_made():
    have = ['Jarl of Whiterun', 'Jarl of Winterhold', 'Citizen of Whiterun', 'Citizen of Winterhold', 'Guard of Whiterun']
    g = RoleGuild(have)
    made = await bot.ensure_office_roles(g)
    again = await bot.ensure_office_roles(g)
    return g, made, again

g2, made, again = asyncio.run(roles_made())
by = dict((n, h) for n, h, _ in g2.created)
low_jarl = [r for r in g2.roles if r.name == 'Jarl of Winterhold'][0]
low_cit = [r for r in g2.roles if r.name == 'Citizen of Winterhold'][0]
rr = [r for r in g2.roles if r.name == 'Councilor of Raven Rock'][0]
court = [r for r in g2.roles if r.name == 'Raven Rock Court'][0]
yes('E1 the bot makes every missing Jarl and office role, Raven Rock\'s included, and not the ones there (%d)' % len(made),
    'Guard of Whiterun' not in made and 'Jarl of Whiterun' not in made and 'Councilor of Raven Rock' in made
    and 'Raven Rock Court' in made and len(made) == len(bot.office_roles_wanted()) - 3)
yes('E1 the Jarl roles hoisted, the office roles not', by.get('Councilor of Raven Rock') is True
    and by.get('Steward of Riften') is False)
yes('E1 a new Jarl role goes under the lowest Jarl role, and a new office role under the lowest Citizen role',
    rr.moves and rr.moves[0] == 49 and court.moves and court.moves[0] == 47)
yes('E1 and a second start makes nothing', again == [])

# Renamed by hand: 15 Dec 2026, when "Jarl of Raven Rock" had been renamed in
# Discord and the bot's next start made an empty one beside it.
said = []


async def heard(text):
    said.append(text)
    return True
bot.bot_offices.watch_say = heard
riften = [r for r in g2.roles if r.name == 'Jarl of Riften'][0]
count = len(g2.roles)
riften.name = 'Queen of Riften'
first = asyncio.run(bot.ensure_office_roles(g2))
second = asyncio.run(bot.ensure_office_roles(g2))
yes('E2 a role renamed in Discord is not made a second time', first == [] and second == [] and len(g2.roles) == count)
yes('E2 staff are told once, with both names', len(said) == 1 and 'Jarl of Riften is called Queen of Riften' in said[0])
riften.name = 'Jarl of Riften'
asyncio.run(bot.ensure_office_roles(g2))
g2.roles.remove(riften)
yes('E2 one that was deleted is made again', asyncio.run(bot.ensure_office_roles(g2)) == ['Jarl of Riften'] and len(said) == 1)
kept = os.path.join(DATA, 'office-roles.json')
with open(kept, 'w', encoding='utf-8') as f:
    f.write('{ cut sh')
g2.roles.remove([r for r in g2.roles if r.name == 'Jarl of Riften'][0])
yes('E2 while the record of ids cannot be read, nothing is made', asyncio.run(bot.ensure_office_roles(g2)) == [])

# ---------------------------------------------------- the staff channel line --
line = bot.moderation_text('site', {
    'did': 'office', 'from': 'main', 'give': True, 'office': 'guard', 'hold': 'whiterun',
    'role': 'Guard of Whiterun', 'by': 11, 'byName': 'Balgruuf', 'who': 22, 'whoName': '@everyone'})
yes('M1 a change in the game reads who changed what, in the game, and an @everyone typed in a name pings nobody',
    line is not None and line.startswith('**Hold office:** Balgruuf (profile 11), Jarl of Whiterun, gave ')
    and 'the Guard of Whiterun role, in the game.' in line and '@everyone' not in line.replace('@\u200beveryone', ''))
gone = bot.moderation_text('site', {
    'did': 'office', 'from': 'dev', 'give': False, 'hold': 'ravenrock', 'role': 'Guard of Raven Rock',
    'byName': 'Neloth', 'by': 5, 'whoName': 'Teldryn', 'who': 6})
yes('M1 a take on the dev server says so, and Raven Rock is named as a town',
    'Neloth (profile 5), Councilor of Raven Rock, took the Guard of Raven Rock role from Teldryn (profile 6), in the game, on the dev server.' in gone)
clash = bot.moderation_text('site', {'did': 'jarlclash', 'role': 'Jarl of Whiterun',
                                     'people': [{'id': '1', 'name': 'Ann'}, {'id': '2', 'name': 'Bo'}]})
yes('M1 a clash names the role and every account holding it, and what it means',
    clash.startswith('**Two Jarls of one hold:** 2 accounts hold the Jarl of Whiterun role: Ann (account 1), Bo (account 2).')
    and 'until staff take the role from all but one' in clash)
clear = bot.moderation_text('site', {'did': 'jarlclear', 'role': 'Jarl of Whiterun'})
by_staff = bot.moderation_text('site', {
    'did': 'office', 'from': 'main', 'give': True, 'hold': 'riften', 'role': 'Guard of Riften', 'staff': True,
    'byName': 'Sam', 'by': 9, 'whoName': 'Mjoll', 'who': 8})
yes('M1 a change by staff says staff, and for which hold',
    'Sam (profile 9), staff for Riften, gave Mjoll (profile 8) the Guard of Riften role, in the game.' in by_staff)
yes('M1 and its end', clear.startswith('**One Jarl again:**') and 'Jarl of Whiterun' in clear)

rr_clash = bot.moderation_text('site', {'did': 'jarlclash', 'role': 'Councilor of Raven Rock',
                                        'people': [{'id': '1', 'name': 'Ann'}, {'id': '2', 'name': 'Bo'}]})
yes('M1 a clash over Raven Rock says Councilor', rr_clash.startswith('**Two Councilors of one hold:**') and 'Jarl' not in rr_clash)

shutil.rmtree(DATA, ignore_errors=True)
print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
