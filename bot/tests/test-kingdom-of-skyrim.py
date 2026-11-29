"""
test-kingdom-of-skyrim.py

The Kingdom of Skyrim category and the High King's role in the plan.

Patrick, 29 Nov 2026: "They don't go in the kingdoms category they get their
own the kingdom category is for the Kingdom court and stuff". On the page he
made the High King a seat people apply for (q-kingdom-high-king, B), put
only the Jarls in the court (q-kingdom-stewards, A) and kept
#lawspeakers-log in In Character (q-kingdom-lawspeakers, A). This proves:

  K1 Kingdom of Skyrim is a category of its own, right after In Character,
     with #kingdom-announcements, #skyrim-court and its voice room, the
     three made by hand on 28 Nov; the holds keep their own categories
  K2 the announcements: Playtester and staff read and cannot post; the High
     King, every Jarl, the council, Gamemasters and Loremasters post
  K3 the court and its voice: the High King, every Jarl and HOLD_STAFF talk;
     no Steward, Court, Guard, Citizen or Playtester gets in
  K4 the category: Playtester and staff read, @everyone sees nothing
  K5 the High King is a role of the plan, a seat shown above the Jarls, with
     no permissions, and a seat nobody on staff may hold
  K6 #lawspeakers-log is a forum of In Character with the topic it was given,
     and none of the four channels is ever deleted

Apply-Discord.py is imported for real, under another name, so its __main__
block never runs. Read only. Never connects to anything.
"""
import os
import sys
# bot\, the folder above: the bot's tests sit in bot\tests (#5341), and
# _pyguard and the bot are found from there.
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import importlib.util
import types


PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


try:
    import discord  # noqa: F401
except ImportError:
    print('SKIP  discord.py is not installed here, so the builder cannot be imported')
    print('')
    print('0 passed, 0 failed')
    sys.exit(0)

spec = importlib.util.spec_from_file_location(
    'build_discord_kingdom', os.path.join(HERE, 'Apply-Discord.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)


class Role(object):
    def __init__(self, name, rid):
        self.name = name
        self.id = rid

    def __repr__(self):
        return '<role %s>' % self.name


everyone = Role('@everyone', 1)
rs = [everyone] + [Role(n, 10 + i) for i, (n, _, _, _) in enumerate(B.ROLES)]
guild = types.SimpleNamespace(default_role=everyone, me=Role('Thornswood Bot', 999), roles=rs)
roles = dict((r.name, r) for r in rs)
plan = dict(B.PLAN)
KINGDOM = 'Kingdom of Skyrim'


def can(ow, name):
    """'talk', 'read' or None for a role in a set of overwrites."""
    o = ow.get(roles[name])
    if o is None or o.view_channel is not True:
        return None
    return 'talk' if o.send_messages is not False else 'read'


# ------------------------------------------------------------------ K1 --
cats = [c for c, _ in B.PLAN]
got = [(s['kind'], s['name'], s.get('mode')) for s in plan.get(KINGDOM, [])]
yes('K1 Kingdom of Skyrim is a category right after In Character',
    KINGDOM in cats and cats.index(KINGDOM) == cats.index('In Character') + 1)
yes('K1 it holds the announcements, the court and the voice room, and nothing else',
    got == [('text', 'kingdom-announcements', 'kingdomread'),
            ('text', 'skyrim-court', 'kingdomcourt'),
            ('voice', KINGDOM, 'kingdomcourt')])
yes('K1 every hold keeps its own category, outside the Kingdom',
    all(h in cats for h in B.HOLDS)
    and not [s for s in plan.get(KINGDOM, []) if s.get('hold')])

places = dict((s['name'], B.spec_overwrites(guild, s, roles)) for s in plan[KINGDOM])
STEWARDS = [n % h for h in B.HOLDS for n in ('Steward of %s', '%s Court', 'Guard of %s',
                                              'Citizen of %s')]

# ------------------------------------------------------------------ K2 --
ann = places['kingdom-announcements']
yes('K2 announcements: a Playtester and every staff rank read and cannot post',
    can(ann, 'Playtester') == 'read'
    and all(can(ann, n) in ('read', 'talk') for n in B.STAFF))
yes('K2 announcements: the High King and every Jarl post',
    can(ann, B.HIGH_KING) == 'talk' and all(can(ann, j) == 'talk' for j in B.JARLS))
yes('K2 announcements: the council, Gamemasters and Loremasters post',
    all(can(ann, n) == 'talk' for n in B.COUNCIL_ROLES + ('Gamemaster', 'Loremaster')))
yes('K2 announcements: a Moderator, a Dev and Support read only',
    all(can(ann, n) == 'read' for n in ('Moderator', 'Dev', 'Support')))
yes('K2 announcements: @everyone sees nothing',
    ann[everyone].view_channel is False)

# ------------------------------------------------------------------ K3 --
for name in ('skyrim-court', KINGDOM):
    ow = places[name]
    yes('K3 %s: the High King and every Jarl talk' % name,
        can(ow, B.HIGH_KING) == 'talk' and all(can(ow, j) == 'talk' for j in B.JARLS))
    yes('K3 %s: every one of HOLD_STAFF talks' % name,
        all(can(ow, n) == 'talk' for n in B.HOLD_STAFF))
    yes('K3 %s: no Steward, Court, Guard or Citizen of any hold, and no Playtester' % name,
        all(can(ow, n) is None for n in STEWARDS + ['Playtester'])
        and ow[everyone].view_channel is False)

# ------------------------------------------------------------------ K4 --
cow = B.category_overwrites(guild, KINGDOM, roles)
yes('K4 the category: a Playtester reads, @everyone sees nothing',
    B.category_mode(KINGDOM) == ('testersread', None)
    and can(cow, 'Playtester') == 'read' and cow[everyone].view_channel is False)

# ------------------------------------------------------------------ K5 --
names = [r[0] for r in B.ROLES]
hk = [r for r in B.ROLES if r[0] == B.HIGH_KING]
yes('K5 the High King is a role of the plan, hoisted, with no permissions',
    len(hk) == 1 and hk[0][2] is True and hk[0][3].value == B.NONE.value)
yes('K5 it is shown above every Jarl, under the bots',
    names.index(B.CLANKER) + 1 == names.index(B.HIGH_KING)
    and names.index(B.HIGH_KING) + 1 == names.index(B.JARLS[0]))
yes('K5 it is a seat, so nobody on staff may hold it, and it is never deleted',
    B.SEATS[0] == B.HIGH_KING and B.HIGH_KING in B.KEEP)

# ------------------------------------------------------------------ K6 --
law = [s for s in plan['In Character'] if s['name'] == 'lawspeakers-log']
yes('K6 #lawspeakers-log is a forum of In Character with the topic it was given',
    len(law) == 1 and law[0]['kind'] == 'forum' and law[0]['mode'] == 'open'
    and law[0]['topic'] == 'this forum is for IC documents, namely laws and lore')
yes('K6 none of the four is ever deleted',
    all(n in B.KEEP for n in ('lawspeakers-log', 'kingdom-announcements',
                              'skyrim-court', KINGDOM)))

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
