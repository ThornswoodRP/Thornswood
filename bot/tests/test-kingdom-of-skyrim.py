"""
test-kingdom-of-skyrim.py

The Kingdom of Skyrim category and the High King's role in the plan.

Patrick, 29 Nov 2026: "They don't go in the kingdoms category they get their
own the kingdom category is for the Kingdom court and stuff". On the page he
made the High King a seat people apply for (q-kingdom-high-king, B) and kept
#lawspeakers-saga (made as #lawspeakers-log) in In Character (q-kingdom-lawspeakers, A), and then, at
9:36 AM: "Make all of it hidden for now actually", "I meant the category",
with the seat in #apply-for-a-seat left open. This proves:

  K1 Kingdom of Skyrim is a category of its own, after the staff spaces,
     with #kingdom-announcements, #skyrim-court and its voice room, the
     three made by hand on 28 Nov; the holds keep their own categories
  K2 all of it is hidden: every staff rank sees the category and its three
     channels, and no Playtester, Member, Jarl or the High King does
  K3 the High King's seat is still offered in #apply-for-a-seat
  K4 @everyone sees none of it
  K5 the High King is a role of the plan, a seat shown above the Jarls, with
     no permissions, and a seat nobody on staff may hold
  K6 #lawspeakers-saga is a forum of In Character with the topic it was given,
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
yes('K1 Kingdom of Skyrim is a category after the staff spaces and before the factions, '
    'where the live sidebar has it',
    KINGDOM in cats and cats.index(KINGDOM) == cats.index(B.SPACES_ORDER[-1]) + 1
    and cats.index(KINGDOM) + 1 == cats.index(B.FACTIONS[0]))
yes('K1 it holds the announcements, the court and the voice room, and nothing else',
    got == [('text', 'kingdom-announcements', 'staff'),
            ('text', 'skyrim-court', 'staff'),
            ('voice', KINGDOM, 'staff')])
yes('K1 every hold keeps its own category, outside the Kingdom',
    all(h in cats for h in B.HOLDS)
    and not [s for s in plan.get(KINGDOM, []) if s.get('hold')])

places = dict((s['name'], B.spec_overwrites(guild, s, roles)) for s in plan[KINGDOM])

# ------------------------------------------------------------------ K2 --
cow = B.category_overwrites(guild, KINGDOM, roles)
everything = dict(places, category=cow)
yes('K2 the category and its three channels are staff only',
    B.category_mode(KINGDOM) == ('staff', None)
    and all(s.get('mode') == 'staff' for s in plan[KINGDOM]))
yes('K2 every staff rank sees all four',
    all(can(ow, n) == 'talk' for ow in everything.values() for n in B.STAFF))
yes('K2 no Playtester, Member, Jarl or High King sees any of them',
    all(can(ow, n) is None for ow in everything.values()
        for n in ('Playtester', 'Member', B.HIGH_KING) + B.JARLS))

# ------------------------------------------------------------------ K3 --
seat = [s for _, specs in B.PLAN for s in specs if s['name'] == 'apply-for-a-seat']
yes('K3 #apply-for-a-seat still names the High King, and stays open to members',
    len(seat) == 1 and seat[0]['mode'] == 'membersread'
    and seat[0]['topic'].startswith('High King, Jarl and Faction Leader'))

# ------------------------------------------------------------------ K4 --
yes('K4 @everyone sees none of it',
    all(ow[everyone].view_channel is False for ow in everything.values()))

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
law = [s for s in plan['In Character'] if s['name'] == 'lawspeakers-saga']
yes('K6 #lawspeakers-saga is a forum of In Character with the topic it was given',
    len(law) == 1 and law[0]['kind'] == 'forum' and law[0]['mode'] == 'open'
    and law[0]['topic'] == 'this forum is for IC documents, namely laws and lore')
yes('K6 none of the four is ever deleted',
    all(n in B.KEEP for n in ('lawspeakers-saga', 'lawspeakers-log', 'kingdom-announcements',
                              'skyrim-court', KINGDOM)))

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
