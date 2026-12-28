"""
THE DUNGEON TIER COPIES (#8100), written into Thornswood-Content.esp by
scripts/mods/Add-ContentRecords.py.

WHY. Patrick, 6 Dec 2026, on the dungeon tier design: a dungeon offers a pick
of tiers at its door, and "one copy of each tier per dungeon, only open and
live with the server when someone enters it". SkyMP has no instances: a cell
is one place that everybody in it shares (measured in the fork at its pin, the
engine keys every placed thing by its cell or world and its position). So each
tier a place offers past its lowest is a copy of all its rooms, a cell of this
plugin's own with every placed thing, actor and navmesh of the original in it.
The server reads a cell's placed things only when somebody first comes near
(WorldState::GetNeighborsByPosition loads them chunk by chunk), so a copy is
live only once somebody goes in. The place as Skyrim has it is its lowest tier.

WHAT IS COPIED. game/data/dungeon-tiers.json names each place, the rooms it
has (cells, the first being where its door from outside leads) and the tiers it
offers. A place's rooms are every interior cell joined by doors to a room the
table names, so a place whose rooms meet only through the outdoors is still one
place (#9587), and the build stops when the table's list is not that (a room added or lost in
the masters is a new measurement, not a silent change). Doors alone cannot say
that a second set of rooms belongs to the place, so the build also stops when
an interior cell the masters put in the place's location (XLCN), with a door
into it, is not one of its rooms nor of another place's (Skyrim puts
Labyrinthian and Lost Valkygg at one location, and Bronze Water Cave's second
room at Irkngthand's): Kilkreath's Temple opens onto the mountainside
at both ends and was missed that way until #8635. A cell of the location no
standing door leads into is one nobody can walk into, and is no room (the maze
only a quest of Skyrim's sends somebody to, in Labyrinthian's, and Fellglow
Keep's ring chamber, whose door starts switched off). Of every room the
winning record among the five masters is copied: the cell, its placed things
(REFR), its actors (ACHR) and its navmeshes (NAVM). A placed thing or navmesh
whose winning record is deleted (seven in these rooms, measured 6 Dec 2026) is
not in the game, so it is not copied. Nor is anything the last plugin keeps
out of the world in the original (Build-LastPlugin.py): an item a person could
pick up or a body on the floor (#3077), and a hold-only plant or ore whose copy
would stand outside its hold (#3150). The last plugin switches those off in
the original, and in this plugin a copy of one would be our own placement,
which stops it (#9651: every content build stopped on the first one once the
copies reached main). A gate only a stopped quest opens (quest_gates.py) is
copied, changed as the last plugin has it. The plugin's masters are
those five in their order. Dragonborn.esm and HearthFires.esm name only
Skyrim.esm and Update.esm, so each calls its own records 02, which is
Dawnguard.esm's number here: a record of theirs is read in this plugin's
numbering (own_pairs), and a form id of the rest means the same record here
and is kept as it is (#9928, Kolbjorn Barrow, the first place of
Dragonborn's). Of the ids as read, only a form id that names a room, a
placed thing or a navmesh of the same
place is moved to its copy: the doors between rooms lead between the copy's
rooms, a lever opens the copy's gate, a navmesh's door is the copy's door. The
door out of the first room still leads to the world door, so leaving a copy
comes out where the place's door stands; the way in is the server's (#8101).
A copy's editor ids are the original's with Tier and the tier after them.

THE NAVMESH INFO. Every navmesh has an entry in the navmesh info map (NAVI),
which the game reads from every plugin that has one and puts together: the
masters and 23 plugins of the load order carry a NAVI of their own entries
only (measured 6 Dec 2026 on the load order, Skyrim.esm's holds 15,462
entries, a mod's a few). This plugin's NAVI holds an entry for each copied
navmesh, its original's entry with its ids moved, and the preferred pathing
list (NVPP) of the last master that has one, which is in this plugin's
numbering for the reason above.

THE WAYS IN. The table names each door from outside into a place with copies
(waysIn): the room it opens into and where it puts you, which is where the
door panel puts somebody who picks a higher tier, in that tier's copy of the
room (#8101). A door that only leads out of the higher tiers (waysOut, such as
Bleak Falls Barrow's top door, which would skip the Golden Claw's door) names
its room only: from outside it opens the place as Skyrim has it. Every door's
teleport (XTEL) in the masters is read, and the build stops when the doors into
the place, their rooms or the ways in's spots are not the table's to the last
bit.

WHO STANDS IN A COPY (#8854). The table's enemies say which kinds each
tier holds, its bosses who guards the end chest, and endChestLock how hard
its lock is, from the designer's Bleak Falls Barrow tables, which Patrick made
the template for every place (13 Dec 2026). Each copied actor is read by its
base's editor id in the masters: one the table counts among people (the dead,
a quest's people) is copied as it is, and the rest have a kind. One whose kind
its tier holds keeps its base. One whose kind it does not hold takes the next
of the tier's kinds in turn, as the base the table gives that kind for its
role (melee, two-handed, missile, magic) and, lying in wait in a coffin, its
ambush base where the kind has one. The actor Skyrim marks as its room's boss
(location ref type Boss) takes the tier's boss, unless it starts switched off:
a place whose named boss is cut has a stand-in of the boss's kind this way,
and the switched off actor that stood in for it in Skyrim stays off. In a
room with a boss chest whose every boss starts switched off (a quest's
boss), by its own flag or by an enable parent that starts off (Dead Men's
Respite, whose boss waits with fifteen draugr for a quest), the first is
switched on to stand as the tier's boss, both taken off. A place whose
boss Skyrim does not mark (Kilkreath's Malkoran) names it as bossRef, and in
each tier with a boss that actor is marked as the room's boss and takes the
tier's boss as any marked actor does. Every chest marked as its room's boss
chest gets the tier's lock, with no key; a lock of 0 (tier 1, whose end chest
the template opens with no lockpick) takes Skyrim's lock off it. The place
as Skyrim has it is its lowest tier and follows the same table: each of its
rooms the tier changes is written over (originals).

THE END CHEST OUTDOORS (#8635). A place's end chest that Skyrim stands outside
its rooms (endChest: Kilkreath's, f8b48, by the Ruins door in Tamriel) is one
chest in the world, so every tier would share it. Each copy holds a copy of it
in its copy of the room the table names, at the table's spot, marked as that
room's boss chest, so it gets the tier's lock and waits for the boss as every
end chest does. The one outdoors is the end chest of the place as Skyrim has
it, its lowest tier, and gets that tier's lock where it stands (outside). The
build stops when the chest stands in the place's rooms (it is copied there
already) or its room is not one of them.

A PLACE WITH NO END OF ITS OWN (#9587). Frostmere Crypt has no actor
Skyrim marks as its boss and no boss chest, and its crypt below the bandits'
hall stands empty, every actor there switched off through an enable parent
until a quest of Skyrim's switches them on. Patrick's answer A on
q-9587-frostmere-boss (22 Dec 2026) gives it a wispmother in tiers 2 to 4 at
the crypt's last room, with a boss chest. So a place may name, beside its
bossRef, bossUp with why: in every tier with a boss that actor stands, its
Initially Disabled flag and its enable parent (XESP) taken off, as the
tier's boss. And it may name a bossChest, a chest standing in its rooms with
the base it takes and why: in every tier with a boss that chest takes the
base (a boss chest of Skyrim's, whose name the loot reads as the end chest)
and is marked as its room's boss chest, so it gets the tier's lock and waits
for the boss as every end chest does. The tiers with no boss keep both as
Skyrim has them. It may name plainChests, each with the base it takes and why: a
chest Skyrim calls a boss chest that is not the place's end chest, which would
pay as a second one, takes that base in every tier.

THINGS OUTSIDE ITS ROOMS (#8854). A place names in takenOut the things of
Skyrim's standing outside its rooms, in a worldspace, that its tiers take out
of the world, each with why: Labyrinthian's tier 5 takes out the ward a quest
of Skyrim's would drop before Morokei's chamber (Patrick's answer A on the
tenth dungeon question, 13 Dec 2026), so his chamber is open. Each is its
winning master's record, flagged Initially Disabled, which the game and the
server's reader both leave out of the world, along with whatever names it as
its enable parent. outside() gives them by the worldspace and cell they stand
in, for Add-ContentRecords.py to place.

DOORS ONLY SOME TIERS OPEN (#9587). A place names in doorsFor a door of its
rooms that only the tiers listed may go through, with why; in every other
tier that door, in the place as Skyrim has it and in each copy, carries a
lock no key opens (XLOC level 255, no key). Labyrinthian's Thoroughfare door
into the Tribune is one: the Tribune is a worldspace, which no copy takes,
so every tier shares Morokei's chamber, and only tier 5 may reach it
(Patrick's answer C on q-9583-labyrinthian-tiers, 20 Dec 2026). A place
names in lockedOutside a door of Skyrim's outside its rooms that gets the
same lock, with why: the Tribune's trapdoor from Tamriel, so the back way in
is shut too. A teleport never checks the lock on the door it lands at, so
leaving by that door still works. outside() gives these with the things
taken out.

A WORLDSPACE ROOM (#9541). A room the table names may be a worldspace:
Labyrinthian's rooms are joined only through the Chasm, a worldspace of its
own, so a copy of its rooms alone led every tier into the same Chasm, with
Skyrim's enemies in it, and its doors asked for a tier again. Each tier copies
it whole, at the id its place in cells gives: the WRLD record, its large
references (RNAM) naming the copy's things, then its cells, their land, their
navmeshes (naming the copied worldspace and the same grid) and what stands in
them, numbered after the rooms, each cell sitting where the original sits.
Its things the lowest tier changes are written over where they stand.

A WAY BACK INTO A TIER (#9541). A way out may name the tier it leads into:
the Tribune's door back into the Thoroughfare, which only tier 5 reaches
(doorsFor), would put a tier 5 party in tier 1, behind the door tier 1 keeps
shut. Its door is written over where it stands, its teleport naming that
tier's copy of the door it leads to, and the door panel lets it open
without asking.

A WORLDSPACE ONE TIER HAS TO ITSELF (#9540). A tier's copy may name in
shared a worldspace of Skyrim's that is not copied, because no other tier can
get into it: the Tribune, Morokei's chamber, is Labyrinthian's tier 5 and
nobody else's. It is one of that tier's rooms for the enemies, the chests,
the rest and the clear, and its row says why, which actor stands there as
the tier's boss (bossRef) and which chest is its end chest (bossChest), as a
place names them for its own rooms. The two are written over where they
stand: the actor takes the tier's boss and is marked as it, the chest is
marked and gets the tier's lock. Everybody else in it stays as Skyrim has
them. The build stops when a door into it is open to another tier, or to
somebody outside.

A DOOR OPENED (#9541). A place names in opened a door of Skyrim's outside
its rooms that a quest keeps shut, with why: Labyrinthian's front door is
switched off and locked with no key until the College quest's ritual swaps
it for the sealed door before it (taken out, as above), so nobody could get
in. The door is switched on, its lock and its enable parent taken off.
outside() gives it with the things taken out.

WHERE A PLACE ENDS (#10508). A place's rooms are every room its doors join, so
a dungeon under a city brought the city with it: Nchuand-Zel opens into
Markarth's Understone Keep, and Potema's Catacombs into Solitude's Temple of
the Divines. A place names in endsAt each such room, with why, and the place
stops at the door to it. That room is outside the place: its door in is a way
in like any other, and a copy's door out leads to the one room Skyrim has. A
room named that no door of the place leads to stops the build.

A PLACED PROJECTILE IS LEFT OUT (#10157). Skyrim places its rune traps as
projectiles that already lie there (PGRE), and this plugin's ran as soon as
somebody came into the world, wherever they stood, before their cell was
loaded: in the crash of 23 Dec 2026 (build-1.3.277) the runes were the only
things of any copy that had a model. One in Labyrinthian's Chasm then asked its
worldspace for the list of its rooms, which the game makes only once somebody
is there, and the game wrote through nothing and closed. So no copy carries a
placed projectile. Its id stays its own and empty, so no other thing of the
copy moves, and a copied thing that names one stops the build. Placed hazards
wait for their cell like everything else, so they are copied.
Check-PluginClean.py, which every build of our plugins runs, refuses a plugin
that places a projectile and is no master file.

A MAP MARKER IS LEFT OUT (#10508). A worldspace room may hold its place's mark
on the map (Hag's End's stands in Deepwood Redoubt's vale). The place has one
mark, Skyrim's, and a copy's would be a second one on the same spot, found by
everybody who walks past it in that tier. So its id stays its own and empty
too, and a copied thing that names it stops the build.

WHAT A PLACE IS GIVEN (#10368). A tier could only copy or swap what Skyrim
placed, so a small place held the same few enemies and chests at every tier,
and one with no boss chest had no end chest: Redbelly Mine paid from one
knapsack. game/data/dungeon-added.json gives a place what its tiers lack by
the designer's tables: enemies and chests that are this plugin's own, each
with the room, the spot and the tiers it stands in, measured on the room's
navmesh by scripts/dev/Place-DungeonThings.py. In its lowest tier it stands in
Skyrim's own room, in the others in that tier's copy, each time under a form
id its key and the tier work out to (content_ids.py), so a row added, or taken
out, moves nothing else. In a worldspace room it stands in the cell its spot lies
in. An enemy takes the tier's kinds in turn, as the base
of its role, or in a tier that keeps everybody Skyrim placed (a Legend) the
kinds the place names in joins; a boss is the tier's boss, marked as its room's; an end chest is
marked as its room's boss chest and gets the tier's lock.

NOT ITS BOSS (#10508). The end chest waits for every boss of its room, and each
actor Skyrim marks as a boss becomes the tier's boss, so Shadowgreen Cavern's
five spriggans were five bosses. A place names in notBoss each one that is not
its boss, with why: the mark comes off in every tier, and it stands as any other
enemy of the tier.

PEOPLE OF ITS OWN (#9578). Skyrim has no Skyrim Army deserter in studded
armour with an iron sword, so game/data/dungeon-people.json names each kind of
person a dungeon needs and Skyrim lacks: whom it is made after (their face,
fighting and factions, through the game's own template), its name, its outfit
and what it carries; a creature (the Alpha Wolf) has no outfit and carries nothing,
and keeps what it is made after has. Skyrim has no Argonian who fights with a blade
either, only Argonian faces, so a person may name instead a face, which gives it
its race, sex and looks alone, and a fighter of the same file, which gives it
everything a template would (#9577). The table names one by its editor id where it names a base
of Skyrim's. people_records() gives them to Add-ContentRecords.py. A tier with
more than one boss names the others in its boss's with; each added boss row
takes the next, and the end chest waits for them all. stays names the actors of
a place that no tier changes, each with why. A place's own endChestLock goes
before the table's.

WHAT STOPS IT. An added thing whose place, room, tier, role or chest is not
one there is, or whose key is another's. An actor whose base no pattern of the table names, a table
base that is not an actor of the masters, a copied placed thing that names a
hold-only one left out, a placed thing with a subrecord this does not know, a known
subrecord of a size it does not know, a navmesh to copy from a master whose
numbers are not this plugin's, or any other subrecord holding the form
id of something in the same place (it would be left naming the original), a
navmesh or an info entry that does not read back to its own length, and a copy
that runs past its share of ids.
"""

import collections
import json
import math
import os
import re
import struct
import sys

import content_ids
import own_rooms

TABLE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                      'game', 'data', 'dungeon-tiers.json'))
ADDED = os.path.join(os.path.dirname(TABLE), 'dungeon-added.json')
PEOPLE = os.path.join(os.path.dirname(TABLE), 'dungeon-people.json')
COMPRESSED = 0x00040000
DELETED = 0x00000020
INTERIOR = 0x01
INITIALLY_DISABLED = 0x00000800
# The placed projectiles (A PLACED PROJECTILE IS LEFT OUT, above): what the
# game gives each kind of projectile when it is placed, of which Skyrim's own
# files hold only the first.
PROJECTILES = (b'PGRE', b'PMIS', b'PARW', b'PBAR', b'PBEA', b'PCON', b'PFLA')
NVNM_MAGIC = 0xA5E9A03C

# The subrecords of a placed thing or actor that name another placed thing (or
# a navmesh): its size, or the size of each entry of a list, and the byte
# offsets of the form ids in it. Measured 6 Dec 2026 over the twelve places'
# 36,298 records: these are all such subrecords they carry.
REF_FIELDS = {
    b'XTEL': (32, (0,)),     # door: the door it leads to
    b'XLKR': (8, (4,)),      # linked reference: keyword, reference
    b'XESP': (8, (0,)),      # enable parent, flags
    b'XAPR': (8, (0,)),      # activate parents: reference, delay
    b'XNDP': (8, (0,)),      # door's navmesh: navmesh, triangle
    b'XPOD': (8, (0, 4)),    # portal: the two rooms
    b'XLRM': (4, (0,)),      # linked room
    b'XMBR': (4, (0,)),      # multibound
    b'XLTW': (4, (0,)),      # lit water
    b'XPWR': (4, (0,)),      # water it reflects or refracts
    b'XATR': (4, (0,)),      # what it is attached to and moves with (Nchardak's kind of lift, #10508)
}
# Subrecords that are copied as they are, after the check that they name
# nothing of the place. Their sizes are the ones measured.
PLAIN = {
    b'EDID', b'NAME', b'DATA', b'XSCL', b'XRGD', b'XRGB', b'XLCM', b'XLCN', b'XLRT', b'XAPD',
    b'XOWN', b'XRNK', b'XLOC', b'XLIB', b'XOCP', b'XEMI', b'XLIG', b'XPRM', b'XRDS', b'XMBO', b'XRMR',
    b'LNAM', b'INAM', b'PDTO', b'XPPA', b'XPRD', b'ONAM', b'XACT', b'XALP', b'XCNT', b'XIS2',
    b'XTNM', b'XTRI', b'XWCN', b'XWCU',
    b'XEZN',  # the encounter zone it draws its level from, a record of Skyrim's own (Fellglow Keep, #9582)
    b'SCHR',  # the header of a patrol's old script, empty in every one (Lost Valkygg, #9584)
    b'XMBP',  # an empty mark: the multibound is a primitive (Dimhollow Crypt, #9587)
}


# Skyrim.esm's location ref types for a room's boss and its chest, the
# numbers they have here (the masters' own, Skyrim.esm being master 0).
BOSS_TYPE = 0x130F7
BOSS_CHEST_TYPE = 0x130F8
ROLES = ('melee1h', 'melee2h', 'missile', 'magic')


def load(path=TABLE):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load_added(path=ADDED):
    """dungeon-added.json: {'places': {place name: {'things': [row]}}}."""
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def load_people(path=PEOPLE):
    """dungeon-people.json: {'outfits': {editor id: [armour]}, 'people': {editor id: row}}."""
    with open(path, encoding='utf-8') as f:
        return json.load(f)


# What an own person takes from whom it is made after: everything the game's
# template can give but the name (Use Base Data) and what it wears and carries
# (Use Inventory).
MADE_AFTER = 0x0FFF & ~0x0080 & ~0x0100


# What a person with a fighter of its own takes from its face: Use Traits alone.
FACE_ONLY = 0x0001


def fighting(row, person, fid_of):
    """A row of dungeon-people.json's fighters as the subrecords of the person
    that has it. The game works its health out from the class and the level (flag
    0x10), as it does for the bandits the rows are like; 0x8 lets it come back."""
    flags = (0x10200018 if row['factions'] else 0x10) | bool(person.get('female'))
    perks = [struct.pack('<IB3x', fid_of(d), 1) for d in row['perks']]
    if len(bytes.fromhex(row['ai'])) != 20 or len(bytes.fromhex(row['skills'])) != 52:
        raise ValueError('A fighter whose ai is not 20 bytes, or whose skills are not 52')
    return {
        'ACBS': struct.pack('<IhhHHHHHHhH', flags, row['magicka'], row['stamina'], row['level'], 0, 0, 100, 35,
                            FACE_ONLY, row['health'], 0),
        'SNAM': [(b'SNAM', struct.pack('<Ib3x', fid_of(d), 0)) for d in row['factions']],
        'PRKR': [(b'PRKZ', struct.pack('<I', len(perks)))] + [(b'PRKR', b) for b in perks] if perks else [],
        'AIDT': bytes.fromhex(row['ai']), 'CNAM': struct.pack('<I', fid_of(row['class'])),
        'DNAM': bytes.fromhex(row['skills']),
        'ZNAM': [(b'ZNAM', struct.pack('<I', fid_of(row['style'])))] if row.get('style') else [],
    }


def people_records(fid_of, people=None):
    """[(tag, form id, [(subrecord, bytes)])] of PEOPLE OF ITS OWN: the outfits
    Skyrim lacks, then the people, laid out as Skyrim's own leveled bandits are."""
    people = people or load_people()

    def text(s):
        return s.encode('ascii') + b'\0'
    out = []
    for edid, items in people['outfits'].items():
        out.append((b'OTFT', content_ids.own_id(edid), [
            (b'EDID', text(edid)), (b'INAM', b''.join(struct.pack('<I', fid_of(i)) for i in items))]))
    for edid, p in people['people'].items():
        # A creature wears and carries nothing of its own.
        gear = 'outfit' in p
        wears = gear and (content_ids.own_id(p['outfit']) if p['outfit'] in people['outfits'] else fid_of(p['outfit']))
        carries = [(fid_of(item), n) for item, n in p.get('carries', [])]
        if carries and not gear:
            raise ValueError('%s carries things and wears no outfit' % edid)
        if ('as' in p) == ('face' in p) or ('face' in p) != ('fighter' in p):
            raise ValueError('%s is made after one of Skyrim\'s lists (as), or has a face and a fighter' % edid)
        own = fighting(people['fighters'][p['fighter']], p, fid_of) if 'face' in p else None
        made = MADE_AFTER if gear else MADE_AFTER | 0x0100
        pairs = [(b'EDID', text(edid)), (b'OBND', bytes(12)),
                 (b'ACBS', own['ACBS'] if own else struct.pack('<I10H', 0, 0, 0, 1, 0, 0, 100, 35, made, 0, 0))]
        pairs += own['SNAM'] if own else []
        pairs += [(b'TPLT', struct.pack('<I', fid_of(p['face'] if own else p['as']))), (b'RNAM', struct.pack('<I', 0x109C7C))]
        pairs += own['PRKR'] if own else []
        pairs += [(b'COCT', struct.pack('<I', len(carries)))] if carries else []
        pairs += [(b'CNTO', struct.pack('<Ii', *c)) for c in carries]
        pairs += [(b'AIDT', own['AIDT'] if own else bytes.fromhex('0002320300000000000000000000000000000000')),
                  (b'CNAM', own['CNAM'] if own else struct.pack('<I', 0x17008)), (b'FULL', text(p['name'])), (b'DATA', b''),
                  (b'DNAM', own['DNAM'] if own else b'\5' * 18 + bytes(18) + bytes.fromhex('370025003100030000000000017e5400'))]
        pairs += own['ZNAM'] if own else []
        pairs += [(b'NAM5', b'\xff\0'), (b'NAM6', struct.pack('<f', 1)), (b'NAM7', struct.pack('<f', 50)),
                  (b'NAM8', struct.pack('<I', 1))]
        pairs += [(b'DOFT', struct.pack('<I', wears))] if gear else []
        pairs.append((b'QNAM', bytes(12)))
        out.append((b'NPC_', content_ids.own_id(edid), pairs))
    return out


def save_added(doc, path=ADDED):
    """The same, a row to a line, so two changes to it seldom meet."""
    out = ['{', '  "about": %s,' % json.dumps(doc['about'], ensure_ascii=False), '  "places": {']
    places = sorted(doc['places'].items())
    for i, (name, place) in enumerate(places):
        out.append('    %s: {"things": [' % json.dumps(name))
        rows = place['things']
        out += ['      %s%s' % (json.dumps(r), ',' if j < len(rows) - 1 else '') for j, r in enumerate(rows)]
        out.append('    ]}%s' % (',' if i < len(places) - 1 else ''))
    out += ['  }', '}', '']
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(out))


def added_name(row, tier):
    """What content_ids.py works an added thing's form id out from."""
    return 'dungeon %s tier %d' % (row['key'], tier)


def added_id(place, row, tier):
    return content_ids.own_id(added_name(row, tier))


def added_claims(added=None):
    """[(form id, name)] of every added thing in every tier it stands in."""
    return [(added_id(None, r, t), added_name(r, t)) for p in (added or load_added())['places'].values()
            for r in p['things'] for t in r['tiers']]


def added_rows(table, added, fid_of):
    """{place name: its rows}, each held to the table (WHAT A PLACE IS GIVEN)."""
    by_name = {p['name']: p for p in table['places']}
    keys, out = set(), {}
    for name, rows in ((n, p['things']) for n, p in added['places'].items()):
        place = by_name.get(name)
        if place is None:
            raise ValueError('dungeon-added.json gives %s things, which is no place of the table' % name)
        rooms = {fid_of(c) for c in place['cells']}
        for r in rows:
            what = '%s: the added %s' % (name, r.get('key'))
            if not r.get('key') or r['key'] in keys:
                raise ValueError('%s has no key of its own' % what)
            keys.add(r['key'])
            if fid_of(r['room']) not in rooms:
                raise ValueError('%s stands in %s, which is no room of it' % (what, r['room']))
            if not r['tiers'] or not set(r['tiers']) <= set(place['tiers']):
                raise ValueError('%s stands in tiers %r, not tiers it offers' % (what, r['tiers']))
            if len(r['pos']) != 3 or not all(isinstance(v, (int, float)) and abs(v) < 1e6 for v in r['pos'] + [r['turn']]):
                raise ValueError('%s stands nowhere' % what)
            if ('stands' in r) == ('chest' in r) or r.get('stands', 'boss') not in ROLES + ('boss', 'with') or \
                    r.get('chest', 'end') not in ('end', 'chest') or ('chest' in r) != bool(r.get('base')):
                raise ValueError('%s is neither an enemy of a role nor a chest with its base' % what)
        out[name] = rows
    return out


def added_things(place, rows, tier, cast, fid_of, cell_at=lambda room, pos: room):
    """One tier's added things: [(the cell it stands in, form id, tag, flags,
    data)]. cell_at(room, pos) is the cell of a worldspace room (Walked.cell_at)."""
    out, turn, bosses = [], -1, 0
    for r in rows:
        if r.get('stands') in ROLES:
            turn += 1  # counted in every tier, so a row's kind does not hang on the others' tiers
        if tier not in r['tiers']:
            continue
        what = '%s tier %d: the added %s' % (place['name'], tier, r['key'])
        at = (b'DATA', struct.pack('<6f', *(list(r['pos']) + [0.0, 0.0, math.radians(r['turn'])])))
        if 'chest' in r:
            pairs = [(b'NAME', struct.pack('<I', fid_of(r['base']))), at]
            if r['chest'] == 'end':
                pairs = marked(pairs, BOSS_CHEST_TYPE)
            pairs, flags = cast.adjust(b'REFR', 0, pairs, what)
            out.append((cell_at(fid_of(r['room']), r['pos']), added_id(place, r, tier), b'REFR', flags, pack(pairs)))
            continue
        boss = r['stands'] not in ROLES
        # 'with': beside the boss Skyrim placed, whom the boss row's own base is (Halldir's Cairn, #10508).
        nth = bosses + (r['stands'] == 'with') if boss else turn
        pairs = [(b'NAME', struct.pack('<I', cast.stands('boss' if boss else r['stands'], nth, what))), at]
        if boss:
            bosses += 1
            pairs = marked(pairs, BOSS_TYPE)
        out.append((cell_at(fid_of(r['room']), r['pos']), added_id(place, r, tier), b'ACHR', 0, pack(pairs)))
    return out


def plan(table, fid_of, own_index):
    """Every copy the table asks for, in order: (place, tier, first id, {original
    cell: copy cell}), with the ids checked against copyIds.

    A copy's ids are its own for good. Each copy starts on one of copyIds'
    slots (first, then every step after it), and no two share one, but the
    slots need not follow the table's order: a tier added to a place that
    already has copies takes the next free slot, so no copy already made, and
    nothing a world saved inside one, moves, and a row stands where it
    belongs in the table (#9587)."""
    first = int(table['copyIds']['first'], 16)
    step = int(table['copyIds']['step'], 16)
    out, slots = [], {}
    for place in table['places']:
        tiers = place['tiers']
        if tiers != sorted(set(tiers)) or not all(t in (1, 2, 3, 4, 5) for t in tiers):
            raise ValueError('%s offers tiers %r, not rising tiers from 1 to 5' % (place['name'], tiers))
        if set(place.get('copies', {})) != {str(t) for t in tiers[1:]}:
            raise ValueError('%s has a copy for each tier but its lowest: %r'
                             % (place['name'], sorted(place.get('copies', {}))))
        if len(place['cells']) > step:
            raise ValueError('%s has %d rooms, more than one copy\'s %d ids' % (place['name'], len(place['cells']), step))
        for t in tiers[1:]:
            copy = place['copies'][str(t)]
            at = int(copy['first'], 16)
            slot, off = divmod(at - first, step)
            if at < first or off:
                raise ValueError('%s tier %d starts at %s, which is not a copy slot (%x and every %x after it)'
                                 % (place['name'], t, copy['first'], first, step))
            if slot in slots:
                raise ValueError('%s tier %d starts at %s, the slot %s tier %d already has'
                                 % ((place['name'], t, copy['first']) + slots[slot]))
            slots[slot] = (place['name'], t)
            cells = collections.OrderedDict()
            if list(copy['cells']) != place['cells']:
                raise ValueError('%s tier %d does not copy its rooms in the order cells has them' % (place['name'], t))
            for i, c in enumerate(place['cells']):
                if fid_of(copy['cells'][c]) != (own_index << 24) | (at + i):
                    raise ValueError('%s tier %d copies %s to %s, not to %x'
                                     % (place['name'], t, c, copy['cells'][c], at + i))
                cells[fid_of(c)] = fid_of(copy['cells'][c])
            out.append((place, t, at, step, cells))
    return out


def end(table):
    """The first object id past every copy slot the table uses."""
    first = int(table['copyIds']['first'], 16)
    step = int(table['copyIds']['step'], 16)
    tops = [int(c['first'], 16) + step for p in table['places'] for c in p.get('copies', {}).values()]
    return max(tops) if tops else first


def subrecords(data):
    out, i, big = [], 0, None
    while i + 6 <= len(data):
        tag = data[i:i + 4]
        size = struct.unpack_from('<H', data, i + 4)[0]
        if tag == b'XXXX':
            big = struct.unpack_from('<I', data, i + 6)[0]
            i += 6 + size
            continue
        if big is not None:
            size, big = big, None
        if i + 6 + size > len(data):
            raise ValueError('a subrecord runs past the end of its record')
        out.append((tag, data[i + 6:i + 6 + size]))
        i += 6 + size
    if i != len(data):
        raise ValueError('a record ends inside a subrecord header')
    return out


def pack(pairs):
    out = []
    for t, b in pairs:
        if len(b) > 0xFFFF:
            out.append(b'XXXX' + struct.pack('<HI', 4, len(b)) + t + struct.pack('<H', 0) + b)
        else:
            out.append(t + struct.pack('<H', len(b)) + b)
    return b''.join(out)


def lines_up(src, names):
    """Whether the ids src writes are this plugin's own: its masters and then
    itself are the first of names, this plugin's masters, in their order."""
    return [m.lower() for m in src.masters] + [src.name.lower()] == names[:len(src.masters) + 1]


def own_pairs(last, src, e, names, what):
    """A placed thing's or actor's subrecords with every form id in this
    plugin's numbering, moved as the last plugin moves the ones it copies
    where the master's own numbers are not this plugin's. A link with no
    keyword is written four bytes long in some of Skyrim's rooms (Lost
    Valkygg, #9584) and read back as the reference alone; it is given the
    empty keyword every other link of its kind carries, so one shape is read."""
    pairs = [(t, b'\x00' * 4 + b if t == b'XLKR' and len(b) == 4 else b) for t, b in subrecords(src.data(e))]
    if lines_up(src, names):
        return pairs
    rn = last.Renumber()
    rn.masters = names
    return last.copy_record(src, e, rn, None, what, pairs)


class Theirs(object):
    """moved, asked in src's own numbering: a navmesh of Dragonborn.esm names
    its things as 02, which here is Dawnguard.esm's (#10508). What is not moved
    comes back in this plugin's numbering."""

    def __init__(self, w, src, moved):
        self.w, self.src, self.moved = w, src, moved

    def here(self, v):
        return v if v in (0, 0xFFFFFFFF) else self.w.ours(self.src, v)

    def get(self, v, _):
        return self.moved.get(self.here(v), self.here(v))

    def __getitem__(self, v):
        return self.moved[self.here(v)]

    def __contains__(self, v):
        return self.here(v) in self.moved


def names_any(b, moved):
    """Whether any four bytes on a four byte boundary are a form id that moves."""
    n = len(b) // 4
    return any(v in moved for v in struct.unpack_from('<%dI' % n, b)) if n else False


def renamed(body, tier):
    return body.rstrip(b'\x00') + b'Tier%d\x00' % tier


class Walked(object):
    """The five masters' winning cells, placed things, actors and navmeshes, and
    their navmesh info, in this plugin's numbering (which is theirs)."""

    def __init__(self, last, masters_dir, plugin_masters, worlds=(), shared=(), named=()):
        names = [m.lower() for m in plugin_masters]
        self.last, self.names = last, names
        self.cells, self.refs, self.navms, self.nvmi, self.tels, self.npcs = {}, {}, {}, {}, {}, {}
        # A WORLDSPACE ROOM (at the top): the worldspaces among the table's rooms (worlds,
        # any of which may name no worldspace and is then not one), each with
        # its cells; their land; and every door with a teleport, wherever it
        # stands, so a door outside the rooms can be written over.
        candidates = set(worlds) | set(shared)
        self.shared = set(shared)
        self.worlds, self.world_cells, self.lands, self.doors = set(), collections.defaultdict(set), {}, {}
        grid = {}
        # The placed things the table names wherever they stand (endChest).
        self.named = {}
        self.navi = self.navi_fid = None
        # What the last plugin's rules read (kept_off): the winning item,
        # plant, vein, prop and location records, keyed as it keys them.
        self.plugins, self.win = [], {}
        self.canon = {m.lower(): m for m in plugin_masters}
        rules = set(last.FLOOR_TYPES) | set(last.CORPSE_TYPES) | {b'FLOR', b'TREE', b'LCTN'} | set(VEIN_TYPES)
        for i, m in enumerate(plugin_masters):
            src = last.Plugin(os.path.join(masters_dir, m), m, i)
            if [x.lower() for x in src.masters] != names[:len(src.masters)]:
                raise ValueError('%s has masters %r, not the first of %r' % (m, src.masters, plugin_masters))
            self.plugins.append(src)
            for e in src.walk(rules):
                self.win[(e.tag, src.gid(e.fid))] = e

            def ours(fid):
                g = src.gid(fid)
                return (names.index(g[0]) << 24) | g[1]
            for e in src.walk({b'CELL', b'REFR', b'ACHR', b'PGRE', b'PHZD', b'LAND', b'NAVM', b'NAVI', b'NPC_',
                               b'WRLD'}):
                if e.tag == b'NPC_':
                    edid = dict(subrecords(src.data(e))).get(b'EDID', b'')
                    self.npcs[ours(e.fid)] = edid.rstrip(b'\x00').decode('latin-1')
                elif e.tag == b'WRLD':
                    if ours(e.fid) in candidates:
                        self.worlds.add(ours(e.fid))
                elif e.tag == b'CELL':
                    self.cells[ours(e.fid)] = (src, e)
                    world = e.ctx[0]
                    if world is not None and ours(world) in candidates:
                        self.world_cells[ours(world)].add(ours(e.fid))
                        xclc = dict(subrecords(src.data(e))).get(b'XCLC')
                        if xclc and not e.ctx[3]:
                            grid[(ours(world),) + struct.unpack_from('<ii', xclc)] = ours(e.fid)
                elif e.tag == b'LAND':
                    world, cell, _, _, _ = e.ctx
                    self.lands.pop(ours(e.fid), None)
                    if not e.flags & DELETED and world is not None and ours(world) in candidates:
                        self.lands[ours(e.fid)] = (src, e, ours(cell))
                elif e.tag in (b'REFR', b'ACHR', b'PGRE', b'PHZD'):
                    world, cell, child, _, _ = e.ctx
                    self.refs.pop(ours(e.fid), None)
                    self.tels.pop(ours(e.fid), None)
                    self.doors.pop(ours(e.fid), None)
                    self.named.pop(ours(e.fid), None)
                    if e.flags & DELETED:
                        continue
                    if ours(e.fid) in named:
                        self.named[ours(e.fid)] = (src, e)
                    if cell is not None and (world is None or ours(world) in candidates):
                        self.refs[ours(e.fid)] = (src, e, ours(cell), child)
                    if e.tag == b'REFR':
                        tel = dict(subrecords(src.data(e))).get(b'XTEL')
                        if tel:
                            self.doors[ours(e.fid)] = (src, e, ours(world) if world is not None else None,
                                                       ours(cell) if cell is not None else None, child == 8)
                            # The door it leads to is named through this
                            # file's own masters, so it is put in this
                            # plugin's numbering like every other id here:
                            # Dragonborn's 0x02 is not Dawnguard's.
                            self.tels[ours(e.fid)] = (ours(struct.unpack_from('<I', tel)[0]), tel,
                                                      ours(cell) if cell is not None else None)
                elif e.tag == b'NAVM':
                    self.navms.pop(ours(e.fid), None)
                    if not e.flags & DELETED:
                        self.navms[ours(e.fid)] = (src, e)
                else:
                    pairs = subrecords(src.data(e))
                    self.navi = (src, e, pairs)
                    self.navi_fid = ours(e.fid)
                    for t, b in pairs:
                        if t == b'NVMI':
                            self.nvmi[ours(struct.unpack_from('<I', b)[0])] = (src, b)
        self.grid = grid
        # A world the table names that no master has is no worldspace room:
        # its cells and land are dropped (it is then an interior name, which
        # the rooms check reads as it always has).
        for world in set(self.world_cells) - self.worlds:
            del self.world_cells[world]
        self.lands = dict((f, v) for f, v in self.lands.items() if v[2] in self.cell_world())
        self.by_cell = collections.defaultdict(list)
        for fid, (src, e, cell, child) in self.refs.items():
            self.by_cell[cell].append(fid)
        for fid, (src, e, cell) in self.lands.items():
            self.by_cell[cell].append(fid)
        self.navm_cell = {}
        for fid, (src, e) in self.navms.items():
            nv = dict(subrecords(src.data(e))).get(b'NVNM', b'')
            if len(nv) < 16:
                continue
            world = struct.unpack_from('<I', nv, 8)[0]
            if world == 0:
                cell = self.ours(src, struct.unpack_from('<I', nv, 12)[0])
            else:
                # An exterior navmesh names its worldspace's own numbering and
                # its cell's grid, y then x (measured on the Labyrinthian
                # Chasm's 13: each matches its cell's XCLC).
                gy, gx = struct.unpack_from('<hh', nv, 12)
                cell = grid.get((self.ours(src, world), gx, gy))
                if cell is None:
                    continue
            self.navm_cell[fid] = cell
            self.by_cell[cell].append(fid)

    def ours(self, src, fid):
        g = src.gid(fid)
        return (self.names.index(g[0]) << 24) | g[1]

    def cell_world(self):
        """{cell: its worldspace} for every cell of a worldspace room."""
        return dict((c, w) for w, cells in self.world_cells.items() for c in cells)

    def cell_at(self, room, pos):
        """The cell of a room a thing at pos stands in: a worldspace room's cell
        of that square of ground, else the room."""
        if room not in self.worlds:
            return room
        cell = self.grid.get((room, int(pos[0] // 4096), int(pos[1] // 4096)))
        if cell is None:
            raise ValueError('nothing of the worldspace %x lies at %d, %d' % (room, pos[0], pos[1]))
        return cell

    def members(self, room):
        """The cells a room is: a worldspace room's cells, else the room."""
        return sorted(self.world_cells[room]) if room in self.worlds else [room]

    def room_of(self, cell):
        """The room a cell is part of: its worldspace when that is a room, the
        cell when it is an interior, else None. A worldspace one tier has to
        itself (shared) is no room a copy takes."""
        world = self.cell_world().get(cell)
        if world is not None:
            return None if world in self.shared else world
        return cell if self.interior(cell) else None

    def pairs(self, src, e):
        """own_pairs of one of the placed things here."""
        return own_pairs(self.last, src, e, self.names, '%s %s %x' % (src.name, e.tag.decode(), e.fid))

    def interior(self, cell):
        got = self.cells.get(cell)
        if got is None:
            return False
        src, e = got
        data = dict(subrecords(src.data(e))).get(b'DATA', b'\x00')
        return bool(data[0] & INTERIOR)

    def thing(self, f):
        """The winning record of a placed thing in the rooms or named by the table."""
        return self.refs[f][:2] if f in self.refs else self.named[f]

    def rooms_of(self, location):
        """Every interior cell the masters put in location (XLCN) that a door
        leads into, in form id order. As in rooms, a door that starts switched
        off leads nowhere: the way back out of Fellglow Keep's ring chamber is
        on, and nobody gets in to take it."""
        out = []
        for c, (src, e) in self.cells.items():
            at = dict(subrecords(src.data(e))).get(b'XLCN')
            if (at and self.ours(src, struct.unpack_from('<I', at)[0]) == location and self.interior(c)
                    and any(to[0] in self.refs and self.refs[to[0]][2] == c and not starts_off(self, f)
                            for f, to in self.tels.items())):
                out.append(c)
        return sorted(out)

    def rooms(self, first, ends=()):
        """Every room joined to first by doors, in form id order: interior
        cells, and the worldspaces the table names as rooms, each whole. A door
        that starts switched off joins nothing (Fellglow Keep's ring chamber,
        #9582), and nor does one into a room of ends (endsAt, #10508)."""
        seen, todo = {first}, [first]
        while todo:
            r = todo.pop()
            for c in self.members(r):
                for fid in self.by_cell.get(c, ()):
                    if fid not in self.refs or fid not in self.tels or starts_off(self, fid):
                        continue
                    to = self.refs.get(self.tels[fid][0])
                    room = self.room_of(to[2]) if to is not None else None
                    if room is not None and room not in seen and room not in ends:
                        seen.add(room)
                        todo.append(room)
        return sorted(seen)


class Cast(object):
    """Who stands in one tier of one place: the base each copied actor takes,
    and the lock its boss chest gets (WHO STANDS IN A COPY, at the top)."""

    def __init__(self, table, place, tier, npcs, fid_of):
        e = table.get('enemies')
        self.what = '%s tier %d' % (place['name'], tier)
        self.kinds_here = (place.get('enemies') or {}).get(str(tier))
        # Whom an added enemy is in a tier that keeps everybody Skyrim placed.
        self.joins = self.kinds_here or (place.get('joins') or {}).get(str(tier)) or []
        self.boss = (place.get('bosses') or {}).get(str(tier))
        self.lock = lock_of(table, place, tier)
        self.stays = set()
        for desc, why in sorted((place.get('stays') or {}).items()):
            if not why:
                raise ValueError('%s keeps %s as it is and does not say why' % (place['name'], desc))
            self.stays.add(fid_of(desc))
        self.boss_ref = fid_of(place['bossRef']) if place.get('bossRef') else None
        # Whom Skyrim marks as a boss beside the place's one (NOT ITS BOSS).
        self.not_boss = set()
        for desc, why in sorted((place.get('notBoss') or {}).items()):
            if not why:
                raise ValueError('%s takes the boss mark off %s and does not say why' % (place['name'], desc))
            self.not_boss.add(fid_of(desc))
        if self.boss_ref in self.not_boss:
            raise ValueError('%s names %s both as its boss and as not its boss' % (place['name'], place['bossRef']))
        self.boss_up = bool(place.get('bossUp'))
        chest = place.get('bossChest')
        if chest and not (chest.get('ref') and chest.get('base') and chest.get('why')):
            raise ValueError('%s names a boss chest without its ref, base and why' % place['name'])
        if place.get('bossUp') is not None and not (self.boss_ref and isinstance(place['bossUp'], str) and place['bossUp']):
            raise ValueError('%s stands its boss up without naming it as bossRef and saying why' % place['name'])
        self.chest_ref = fid_of(chest['ref']) if chest else None
        self.chest_base = fid_of(chest['base']) if chest else None
        # A chest Skyrim names a boss chest that is not the place's end chest.
        self.plain = {}
        for desc, row in sorted((place.get('plainChests') or {}).items()):
            if not (row.get('base') and row.get('why')):
                raise ValueError('%s makes %s a plain chest without its base and why' % (place['name'], desc))
            self.plain[fid_of(desc)] = fid_of(row['base'])
        self.end_ref = end_chest_of(place, fid_of)
        self.npcs, self.turn = npcs, 0
        self.shut = set()
        for desc, door in sorted((place.get('doorsFor') or {}).items()):
            if not door.get('why'):
                raise ValueError('%s opens %s to some tiers and does not say why' % (place['name'], desc))
            if not door.get('tiers') or not set(door['tiers']) <= set(place['tiers']):
                raise ValueError('%s opens %s to tiers %r, not tiers it offers' % (place['name'], desc, door.get('tiers')))
            if tier not in door['tiers']:
                self.shut.add(fid_of(desc))
        if not e:
            self.kinds_here = self.boss = self.lock = self.boss_ref = self.chest_ref = self.end_ref = None
            self.joins = []
            return
        self.people = re.compile(e['people'], re.I)
        self.kinds = [(k, re.compile(v, re.I)) for k, v in e['kinds'].items()]
        self.roles = dict((k, re.compile(v, re.I)) for k, v in e['roles'].items())
        self.bases = e['bases']

        own = load_people()['people']

        def npc(desc, why):
            if desc in own:
                return content_ids.own_id(desc)
            f = fid_of(desc)
            if f not in npcs:
                raise ValueError('%s: %s is %s, which is no actor of the masters' % (self.what, why, desc))
            return f
        known = set(k for k, _ in self.kinds)
        for k in self.joins:
            if k not in self.bases or k not in known:
                raise ValueError('%s holds %s, which the table gives no pattern and bases' % (self.what, k))
        self.base_of = {}
        for k in self.joins:
            b = self.bases[k]
            for r in ROLES:
                self.base_of[(k, r, False)] = npc(b[r], '%s %s' % (k, r))
                amb = (b.get('ambush') or {}).get(r)
                self.base_of[(k, r, True)] = npc(amb, '%s %s ambush' % (k, r)) if amb else self.base_of[(k, r, False)]
        if self.boss:
            self.boss_base = npc(self.boss['base'], 'its boss')
            self.boss_ambush = npc(self.boss['ambush'], 'its boss lying in wait') if self.boss.get('ambush') else self.boss_base
            self.bosses = [self.boss_base] + [npc(b['base'], 'its other boss') for b in self.boss.get('with', [])]
        if self.lock is not None and not (isinstance(self.lock, int) and not isinstance(self.lock, bool)
                                          and 0 <= self.lock <= 100):
            raise ValueError('%s locks its end chest at %r, not 0 (no lock) or a level from 1 to 100'
                             % (self.what, self.lock))

    def kind(self, edid, what):
        if self.people.search(edid):
            return None
        for k, pattern in self.kinds:
            if pattern.search(edid):
                return k
        raise ValueError('%s %s stands as %s, which no pattern of the table names' % (self.what, what, edid))

    def role(self, edid):
        for r in ('missile', 'magic', 'melee2h'):
            if self.roles[r].search(edid):
                return r
        return 'melee1h'

    def stands(self, role, turn, what):
        """The base an added enemy takes: the tier's boss, or the tier's kinds
        in turn, as the base of the row's role. turn counts the bosses for a boss."""
        if role == 'boss':
            if not self.boss:
                raise ValueError('%s is a boss, and the table gives that tier none' % what)
            return self.bosses[turn % len(self.bosses)]
        if not self.joins:
            raise ValueError('%s stands in a tier the table gives no kinds (enemies, or joins where Skyrim\'s stay)' % what)
        return self.base_of[(self.joins[turn % len(self.joins)], role, False)]

    def adjust(self, tag, flags, pairs, what, switch_on=False, fid=None):
        """The record's subrecords and header flags as this tier has them.
        switch_on: this is the boss-marked actor of a room whose every boss
        starts switched off, so it is switched on to stand as the boss.
        fid: the masters' form id of the thing, which bossRef names."""
        if tag == b'REFR' and fid is not None and fid in self.shut:
            return shut(pairs), flags
        if tag == b'REFR' and fid is not None and fid in self.plain:
            return [(t, struct.pack('<I', self.plain[fid]) if t == b'NAME' else b) for t, b in pairs], flags
        if self.kinds_here is None and self.lock is None and not self.boss or fid is not None and fid in self.stays:
            return pairs, flags
        if tag == b'ACHR' and fid is not None and fid in self.not_boss:
            pairs, switch_on = unmarked(pairs, BOSS_TYPE), False
        if tag == b'ACHR' and self.boss and fid is not None and fid == self.boss_ref:
            pairs = marked(pairs, BOSS_TYPE)
            switch_on = switch_on or self.boss_up
        if tag == b'REFR' and self.boss and fid is not None and fid == self.chest_ref:
            pairs = [(t, struct.pack('<I', self.chest_base) if t == b'NAME' else b) for t, b in pairs]
            pairs = marked(pairs, BOSS_CHEST_TYPE)
        if tag == b'REFR' and fid is not None and fid == self.end_ref:
            pairs = marked(pairs, BOSS_CHEST_TYPE)
        types = types_of(pairs)
        if tag == b'REFR':
            # An end chest the table names that Skyrim calls one and does not
            # mark is one in every tier, a tier with no boss too.
            named = fid is not None and fid == self.chest_ref and \
                dict(pairs)[b'NAME'] == struct.pack('<I', self.chest_base)
            if self.lock is None or not (named or BOSS_CHEST_TYPE in types):
                return pairs, flags
            return locked(pairs, self.lock), flags
        if tag != b'ACHR':
            return pairs, flags
        base = struct.unpack_from('<I', dict(pairs)[b'NAME'])[0]
        edid = self.npcs.get(base)
        if edid is None:
            raise ValueError('%s %s stands as %x, which is no actor of the masters' % (self.what, what, base))
        ambush = bool(self.roles['ambush'].search(edid))
        boss = BOSS_TYPE in types and self.boss
        if boss and switch_on:
            flags &= ~INITIALLY_DISABLED
            pairs = [p for p in pairs if p[0] != b'XESP']
        if boss and not flags & INITIALLY_DISABLED:
            to = self.boss_ambush if ambush else self.boss_base
        elif self.kinds_here is None:
            return pairs, flags
        else:
            k = self.kind(edid, what)
            if k is None or k in self.kinds_here:
                return pairs, flags
            k = self.kinds_here[self.turn % len(self.kinds_here)]
            self.turn += 1
            to = self.base_of[(k, self.role(edid), ambush)]
        return [(t, struct.pack('<I', to) if t == b'NAME' else b) for t, b in pairs], flags


# A lock no key opens: level 255 is Skyrim's "requires a key", and the key is
# none (DOORS ONLY SOME TIERS OPEN, at the top).
SHUT = struct.pack('<B3xIB3x8x', 255, 0, 0)
# The keys of a place that name things outside its rooms, and what is done to
# each. tests/dungeon-tier-placements.js declares the same ones.
OUTSIDE = (('takenOut', 'out'), ('lockedOutside', 'shut'), ('opened', 'open'))


def shut(pairs):
    """pairs with the lock no key opens: in place of its own lock, or before
    XNDP or DATA, where Skyrim's own locked doors carry it."""
    if any(t == b'XLOC' for t, _ in pairs):
        return [(t, SHUT if t == b'XLOC' else b) for t, b in pairs]
    at = next((i for i, (t, _) in enumerate(pairs) if t in (b'XNDP', b'DATA')), len(pairs))
    return pairs[:at] + [(b'XLOC', SHUT)] + pairs[at:]


def locked(pairs, level):
    """pairs with a lock of level and no key in place of its own, or with none
    where level is 0: after XLRT, or before XNDP or DATA where it has none."""
    out = [p for p in pairs if p[0] != b'XLOC']
    if not level:
        return out
    at = next((i + 1 for i, (t, _) in enumerate(out) if t == b'XLRT'), None)
    if at is None:
        at = next((i for i, (t, _) in enumerate(out) if t in (b'XNDP', b'DATA')), len(out))
    return out[:at] + [(b'XLOC', struct.pack('<B3xIB3x8x', level, 0, 0))] + out[at:]


# What follows XLRT in a placed thing, in the order the game writes them: a
# new XLRT goes before the first of these the record carries.
AFTER_XLRT = (b'XHOR', b'XHTW', b'XFVC', b'XESP', b'XOWN', b'XRNK', b'XLKR', b'XLCN',
              b'XIS2', b'XLRL', b'XSCL', b'DATA')


def marked(pairs, kind):
    """pairs with the location ref type kind added to its XLRT, or a new XLRT
    holding it where the record has none."""
    if kind in types_of(pairs):
        return pairs
    for i, (t, b) in enumerate(pairs):
        if t == b'XLRT':
            return pairs[:i] + [(t, b + struct.pack('<I', kind))] + pairs[i + 1:]
    at = next((i for i, (t, _) in enumerate(pairs) if t in AFTER_XLRT), len(pairs))
    return pairs[:at] + [(b'XLRT', struct.pack('<I', kind))] + pairs[at:]


def unmarked(pairs, kind):
    """pairs with the location ref type kind taken off its XLRT, and the XLRT
    with it where it holds no other."""
    out = []
    for t, b in pairs:
        if t == b'XLRT':
            b = b''.join(b[i:i + 4] for i in range(0, len(b), 4) if b[i:i + 4] != struct.pack('<I', kind))
            if not b:
                continue
        out.append((t, b))
    return out


def types_of(pairs):
    out = set()
    for t, b in pairs:
        if t == b'XLRT':
            out.update(struct.unpack_from('<%dI' % (len(b) // 4), b))
    return out


def starts_off(w, f, depth=0):
    """Whether a placed thing starts switched off: its own flag says so, or its
    enable parent does, whose state it follows or does the opposite of (XESP).
    A parent outside what was walked is taken as on. The catalogue's own rule,
    Cast.off in scripts/dev/Build-CastTable.py."""
    if f not in w.refs or depth > 32:
        return False
    src, e, _, _ = w.refs[f]
    if e.flags & INITIALLY_DISABLED:
        return True
    parent = dict(w.pairs(src, e)).get(b'XESP')
    if parent is None:
        return False
    above, how = struct.unpack('<II', parent)
    if above not in w.refs:
        return False
    return starts_off(w, above, depth + 1) != bool(how & 1)


def standing_in(w, cells):
    """The boss-marked actor to switch on in each room of cells whose boss
    chest has no boss standing: a room where every actor Skyrim marks as its
    boss starts switched off (Ysgramor's Tomb, whose boss is a quest's).
    The first such actor, in form id order, is the one; {} where none."""
    out = set()
    for c in cells:
        bosses, chest = [], False
        for f in sorted(w.by_cell[c]):
            if f not in w.refs:
                continue
            src, e, _, _ = w.refs[f]
            kinds = types_of(w.pairs(src, e))
            if e.tag == b'REFR' and BOSS_CHEST_TYPE in kinds:
                chest = True
            if e.tag == b'ACHR' and BOSS_TYPE in kinds:
                bosses.append(f)
        if chest and bosses and all(starts_off(w, f) for f in bosses):
            out.add(bosses[0])
    return out


def override_ref(w, src, e, cast, what, switch_on, fid=None):
    """A record of the place as Skyrim has it, as its tier has it: (flags,
    data) when the tier changes it, or None."""
    pairs = w.pairs(src, e)
    flags = e.flags & ~COMPRESSED
    out, to = cast.adjust(e.tag, flags, list(pairs), what, switch_on, fid)
    if out == pairs and to == flags:
        return None
    return to, pack(out)


# A vein names its ore in its script, as game/data/ores.json reads it
# (Build-OreTable.ps1): the object property Ore of MineOreScript, on an
# activator or furniture record.
VEIN_TYPES = (b'ACTI', b'FURN')
VEIN_SCRIPT, ORE_PROPERTY = b'mineorescript', b'ore'


def hold_only_bases(last, w, policy):
    """{base: policy row} of every plant and ore vein of the masters whose
    produce the policy keeps to one hold (#3150). The last plugin reads these
    from game/data/harvests.json and ores.json, but those are written by the
    chain of tables after this plugin is built (scripts/mods/content-tables.json),
    so the copy step reads the masters the way those tables do (#9704): a
    plant's produce is its PFIG (Build-HarvestTable.ps1), a vein's is the Ore
    property of its MineOreScript (Build-OreTable.ps1). The last plugin still
    checks its rows against the tables when it is built."""
    want = {}
    for row in (policy.get('holdOnly') or {}).get('resources', []):
        if row['kind'] not in ('plant', 'ore'):
            raise ValueError('the last plugin keeps %s to its hold as a %s; a hold-only resource is a plant or '
                             'an ore' % (row['name'], row['kind']))
        want[(row['kind'], last.ref_key(row['produce']))] = row
    out = {}
    if not want:
        return out
    for (tag, gid), e in w.win.items():
        if e.flags & DELETED or tag not in (b'FLOR', b'TREE') + VEIN_TYPES:
            continue
        src = w.plugins[e.pi]
        pairs = dict(subrecords(src.data(e)))
        if tag in (b'FLOR', b'TREE'):
            if len(pairs.get(b'PFIG', b'')) != 4:
                continue
            got = want.get(('plant', src.gid(struct.unpack('<I', pairs[b'PFIG'])[0])))
        else:
            if b'VMAD' not in pairs:
                continue
            ores = [p['value']['fid'] for s in last.vmad_parse(pairs[b'VMAD'], False)['scripts']
                    if s['name'].lower() == VEIN_SCRIPT for p in s['props']
                    if p['name'].lower() == ORE_PROPERTY and p['type'] == 1]
            got = want.get(('ore', src.gid(ores[0]))) if ores else None
        if got:
            out[gid] = got
    return out


def kept_off(last, w, policy):
    """{placed thing: (floor or hold, why)} of every placed thing in the masters that the last
    plugin keeps out of the world, by its own rules read from the masters: an
    item, a carried light, a coin purse or a reviewed body model on the floor
    (#3077, floor_bases and corpse_bases), and a hold-only plant or ore whose
    copy stands outside its hold (#3150). A copy's hold is the one the last
    plugin reads for it: its own location, else its room's (the copy of the
    room keeps the original's), through the policy's planned parents; the
    policy's rooms name the originals, not the copies."""
    floor = last.floor_bases(w.plugins, w.win, w.canon)
    floor.update(last.corpse_bases(w.plugins, w.win, policy))
    hold_bases = hold_only_bases(last, w, policy)
    planned = {last.ref_key(r['location']): last.ref_key(r['parent'])
               for r in (policy.get('placeHolds') or {}).get('locations', [])}
    out = {}
    for fid, (src, e, cell, _) in w.refs.items():
        if e.tag != b'REFR':
            continue
        name = dict(subrecords(src.data(e))).get(b'NAME')
        if not name:
            continue
        base = src.gid(struct.unpack('<I', name)[0])
        if base in floor:
            out[fid] = ('floor', 'a %s on the floor' % floor[base])
        elif base in hold_bases:
            row = hold_bases[base]
            hold = last.hold_of(w.plugins, w.win, last.form_field(w.plugins, e, b'XLCN'), planned)
            if not hold and cell in w.cells:
                csrc, ce = w.cells[cell]
                hold = last.hold_of(w.plugins, w.win, last.form_field(w.plugins, ce, b'XLCN'), planned)
            if hold != row['holdEdid']:
                out[fid] = ('hold', '%s outside %s' % (row['name'], row['holdEdid']))
    return out


def open_gates(last, w, policy):
    """{placed thing of the masters: what the last plugin does to it} for the
    gates only a stopped quest opens (quest_gates.py, #9953). A copy keeps
    each, changed as in the original, so no id of a copy moves."""
    return {(w.names.index(owner) << 24) | fid: how for (owner, fid), how in last.quest_gates.refs(policy).items()}


def names_left_out(w, src, e, off, last):
    """The placed things left out (off) that e names, by any field that names
    a placed thing or in its scripts."""
    got = []
    for t, b in w.pairs(src, e):
        if t in REF_FIELDS:
            size, offsets = REF_FIELDS[t]
            got += [struct.unpack_from('<I', b, at + o)[0] for at in range(0, len(b) - size + 1, size)
                    for o in offsets]
        elif t == b'VMAD':
            got += [o['fid'] for o in last.vmad_objects(last.vmad_parse(b, False))]
    return sorted({f for f in got if f in off})


def copy_ref(w, src, e, tier, moved, what, last, cast=None, switch_on=False, fid=None):
    out = []
    for t, b in w.pairs(src, e):
        if t in REF_FIELDS:
            size, offsets = REF_FIELDS[t]
            if len(b) % size:
                raise ValueError('%s %s is %d bytes, not entries of %d' % (what, t.decode(), len(b), size))
            b = bytearray(b)
            for at in range(0, len(b), size):
                for o in offsets:
                    v = struct.unpack_from('<I', b, at + o)[0]
                    struct.pack_into('<I', b, at + o, moved.get(v, v))
            b = bytes(b)
        elif t == b'VMAD':
            tree = last.vmad_parse(b, False)
            if last.vmad_write(tree) != b:
                raise ValueError('%s: its scripts do not read back as their own bytes' % what)
            for o in last.vmad_objects(tree):
                o['fid'] = moved.get(o['fid'], o['fid'])
            b = last.vmad_write(tree)
        elif t in PLAIN:
            if names_any(b, moved):
                raise ValueError('%s %s names something of its own place, and this does not move it'
                                 % (what, t.decode()))
            if t == b'EDID':
                b = renamed(b, tier)
        else:
            raise ValueError('%s carries %s, which this does not know how to copy' % (what, t.decode()))
        out.append((t, b))
    flags = e.flags & ~COMPRESSED
    if cast is not None:
        out, flags = cast.adjust(e.tag, flags, out, what, switch_on, fid)
    return pack(out), flags


def copy_nvnm(nv, moved, what):
    b = bytearray(nv)
    ver, magic, world, cell = struct.unpack_from('<IIII', b, 0)
    if ver != 12 or magic != NVNM_MAGIC:
        raise ValueError('%s is not a navmesh of version 12' % what)
    if world == 0:
        struct.pack_into('<I', b, 12, moved[cell])
    else:
        # An exterior one: its worldspace moves to the copy, and its cell's
        # grid, which the copy keeps, stays as it is.
        if world not in moved:
            raise ValueError('%s stands in a worldspace this does not copy' % what)
        struct.pack_into('<I', b, 8, moved[world])
    p = 16
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 12 * n
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 16 * n
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # edge links: type, navmesh, triangle
        v = struct.unpack_from('<I', b, p + 4)[0]
        struct.pack_into('<I', b, p + 4, moved.get(v, v))
        p += 10
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # door triangles: triangle, door kind, door
        v = struct.unpack_from('<I', b, p + 6)[0]
        struct.pack_into('<I', b, p + 6, moved.get(v, v))
        p += 10
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 2 * n  # cover triangles
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 8 + 24  # the grid: divisor, its size, its bounds
    for i in range(n * n):
        k = struct.unpack_from('<I', b, p)[0]
        p += 4 + 2 * k
    if p != len(b):
        raise ValueError('%s reads %d of its %d bytes' % (what, p, len(b)))
    return bytes(b)


def copy_nvmi(b, moved, what):
    b = bytearray(b)
    v = struct.unpack_from('<I', b, 0)[0]
    struct.pack_into('<I', b, 0, moved[v])
    p = 4 + 4 + 12 + 4
    for _ in range(2):  # merged into, preferred merges
        n = struct.unpack_from('<I', b, p)[0]
        p += 4
        for i in range(n):
            v = struct.unpack_from('<I', b, p)[0]
            struct.pack_into('<I', b, p, moved.get(v, v))
            p += 4
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # linked doors: door kind, door
        v = struct.unpack_from('<I', b, p + 4)[0]
        struct.pack_into('<I', b, p + 4, moved.get(v, v))
        p += 8
    island = b[p]
    p += 1
    if island:
        p += 24
        n = struct.unpack_from('<I', b, p)[0]
        p += 4 + 6 * n
        n = struct.unpack_from('<I', b, p)[0]
        p += 4 + 12 * n
    p += 4
    world, cell = struct.unpack_from('<II', b, p)
    if world == 0:
        struct.pack_into('<I', b, p + 4, moved[cell])
    elif world in moved:
        struct.pack_into('<I', b, p, moved[world])  # the grid after it stays
    else:
        raise ValueError('%s stands in a worldspace this does not copy' % what)
    p += 8
    if p != len(b):
        raise ValueError('%s reads %d of its %d bytes' % (what, p, len(b)))
    return bytes(b)


def ends_at(place, w, cells, fid_of):
    """The rooms the place's doors lead into and it does not take (endsAt): each
    an interior cell one of its own rooms has a door to, none of them its own."""
    ends = {fid_of(c): c for c in place.get('endsAt') or {}}
    own = {m for c in cells for m in w.members(c)}
    to = {w.refs[t][2] for t, _, cell in w.tels.values() if cell in own and t in w.refs}
    for f, named in sorted(ends.items()):
        if f in own or f not in to or not w.interior(f):
            raise ValueError('%s ends at %s, which is no room beside its own' % (place['name'], named))
    return set(ends)


def ways_in(w, rooms):
    """Every door from outside the rooms into one of them: {door: (room, the six
    floats of where it puts you)}, from the doors' teleports."""
    out = {}
    for f, (target, tel, cell) in w.tels.items():
        if cell in rooms:
            continue
        to = w.refs.get(target)
        if to is not None and to[2] in rooms:
            out[f] = (to[2], tel[4:28])
    return out


def check_ways_in(place, w, fid_of):
    """The table's ways in and ways out are every door into the place, each
    opening into the room it says (a worldspace for any cell of it); a way in also at the spot it says (#8101
    enters a copy there). A way out offers no pick, so no spot is kept for it."""
    rooms = {m for c in place['cells'] for m in w.members(fid_of(c))}
    found = ways_in(w, rooms)
    table = place.get('waysIn') or {}
    out_only = place.get('waysOut') or {}
    both = set(table) & set(out_only)
    if both:
        raise ValueError('%s names %s both as a way in and as a way out' % (place['name'], ', '.join(sorted(both))))
    named = {fid_of(d): d for d in list(table) + list(out_only)}
    if set(named) != set(found):
        raise ValueError('%s has the ways in %s, and the table names %s'
                         % (place['name'], ', '.join('%x' % f for f in sorted(found)),
                            ', '.join('%x' % f for f in sorted(named))))
    world_of = w.cell_world()
    for f, (cell, at) in found.items():
        room = world_of.get(cell, cell)
        way = table.get(named[f]) or out_only[named[f]]
        if fid_of(way['room']) != room:
            raise ValueError('%s: door %s opens into %x, and the table says %s'
                             % (place['name'], named[f], room, way['room']))
        if named[f] in out_only:
            continue
        if struct.pack('<6f', *(list(way['pos']) + list(way['rot']))) != at:
            raise ValueError('%s: door %s puts you at %r, and the table says %r %r'
                             % (place['name'], named[f], struct.unpack('<6f', at), way['pos'], way['rot']))


def lock_of(table, place, tier):
    """The lock a place's end chest gets in a tier: its own, or the table's."""
    return (place.get('endChestLock') or {}).get(str(tier), (table.get('enemies') or {}).get('endChestLock', {}).get(str(tier)))


def end_chest_of(place, fid_of):
    """A place's end chest outdoors (THE END CHEST OUTDOORS), or None."""
    return fid_of(place['endChest']['ref']) if place.get('endChest') else None


def end_chests(table, fid_of):
    """The placed things outdoors that places name as their end chest."""
    return {end_chest_of(p, fid_of) for p in table['places'] if p.get('endChest')}


def check_end_chest(place, w, fid_of):
    """The end chest the table names stands outside the place's rooms, in the
    masters, and the room it is copied into is one of them (#8635)."""
    chest = place.get('endChest')
    if not chest:
        return
    f = fid_of(chest['ref'])
    if not chest.get('why'):
        raise ValueError('%s names an end chest outdoors and does not say why' % place['name'])
    if f not in w.named:
        raise ValueError('%s: its end chest %s is not a placed thing of the masters' % (place['name'], chest['ref']))
    if f in w.refs and w.refs[f][2] in {m for c in place['cells'] for m in w.members(fid_of(c))}:
        raise ValueError('%s: its end chest %s stands in its rooms, so each copy has it already'
                         % (place['name'], chest['ref']))
    if chest['room'] not in place['cells'] or fid_of(chest['room']) in w.worlds:
        raise ValueError('%s: its end chest goes into %s, which is not one of its rooms' % (place['name'], chest['room']))


def originals(table, w, fid_of, cell_records, worlds_out=None, added=None):
    """THE PLACE AS SKYRIM HAS IT is its lowest tier, and who stands in that
    tier follows the table as a copy does (WHO STANDS IN A COPY): each room of
    it with an actor or chest the tier changes is written over, the room's
    winning record as it is and each changed thing as its winning record with
    its tier's base, switch and lock. Its form ids are the masters' own. What
    the place is given in that tier (added) stands in the same rooms."""
    rooms = []
    for place in table['places']:
        tier = place['tiers'][0]
        cast = Cast(table, place, tier, w.npcs, fid_of)
        named = [fid_of(c) for c in place['cells']]
        inside = [m for c in named for m in w.members(c)]
        cells = set(inside)
        for desc in sorted(place.get('notBoss') or {}):
            got = w.refs.get(fid_of(desc))
            if got is None or got[1].tag != b'ACHR' or got[2] not in cells or \
                    BOSS_TYPE not in types_of(w.pairs(got[0], got[1])):
                raise ValueError('%s says %s is not its boss, which is no boss of Skyrim\'s in its rooms'
                                 % (place['name'], desc))
        if place.get('bossRef'):
            got = w.refs.get(fid_of(place['bossRef']))
            if got is None or got[1].tag != b'ACHR' or got[2] not in cells:
                raise ValueError('%s names its boss as %s, which is no actor standing in its rooms'
                                 % (place['name'], place['bossRef']))
        if place.get('bossChest'):
            got = w.refs.get(fid_of(place['bossChest']['ref']))
            if got is None or got[1].tag != b'REFR' or got[2] not in cells or fid_of(place['bossChest']['ref']) in w.tels:
                raise ValueError('%s names its boss chest as %s, which is no chest standing in its rooms'
                                 % (place['name'], place['bossChest']['ref']))
        for desc in sorted(place.get('plainChests') or {}):
            got = w.refs.get(fid_of(desc))
            if got is None or got[1].tag != b'REFR' or got[2] not in cells or fid_of(desc) in w.tels:
                raise ValueError('%s makes %s a plain chest, which is no chest standing in its rooms' % (place['name'], desc))
        for desc in sorted(place.get('doorsFor') or {}):
            got = w.refs.get(fid_of(desc))
            if got is None or got[1].tag != b'REFR' or got[2] not in cells or fid_of(desc) not in w.tels:
                raise ValueError('%s opens %s to some tiers, which is no door standing in its rooms'
                                 % (place['name'], desc))
        on = standing_in(w, inside) if cast.boss else set()
        kids = collections.defaultdict(list)
        for f in sorted(f for c in inside for f in w.by_cell[c] if f in w.refs):
            src, e, cell, child = w.refs[f]
            got = override_ref(w, src, e, cast, '%s tier %d %s %x' % (place['name'], tier, e.tag.decode(), f), f in on, f)
            if got:
                kids[cell].append((f, e.tag, got[0], got[1], child == 8))
        for room, f, tag, flags, data in added_things(place, (added or {}).get(place['name'], ()), tier, cast, fid_of, w.cell_at):
            kids[room].append((f, tag, flags, data, False))
        rooms += [(c, kids[c]) for c in named if c not in w.worlds and kids[c]]
        # A worldspace room's things its lowest tier changes are written over
        # where they stand, cell by cell, the way things outside the rooms are.
        world_of = w.cell_world()
        for c in sorted(c for c in inside if c in world_of and kids[c]):
            persistent = sorted(k for k in kids[c] if k[4])
            temporary = sorted(k for k in kids[c] if not k[4])
            for these, p in ((persistent, True), (temporary, False)):
                if these:
                    worlds_out.append(('over', world_of[c], c, p, [(f, tag, fl, d) for f, tag, fl, d, _ in these]))
    plain = cell_records(sorted(c for c, _ in rooms))
    out = []
    for c, kids in rooms:
        flags, data, _, _ = plain[(b'CELL', c)]
        out.append(((c, flags, data), sorted(kids)))
    return out


def outside(last, masters_dir, plugin_masters, fid_of, table=None):
    """THINGS OUTSIDE ITS ROOMS: [(world, cell, persistent, [(fid, tag, flags,
    data)])], each thing a place's takenOut names as its winning master's
    record flagged Initially Disabled and each door its lockedOutside names
    with the lock no key opens (DOORS ONLY SOME TIERS OPEN), and each door its
    opened names switched on with no lock and no enable parent (A DOOR
    OPENED), and each endChest with the lock of its place's lowest tier (THE
    END CHEST OUTDOORS), grouped by the worldspace and cell it stands in (persistent: the worldspace's persistent cell), in form id
    order. Form ids are this plugin's numbering, which is the masters' own."""
    table = table or load()
    want = {}
    for place in table['places']:
        for key, how in OUTSIDE:
            for desc, why in sorted((place.get(key) or {}).items()):
                f = fid_of(desc)
                if f in want:
                    raise ValueError('%s names %s outside, which %s names too' % (place['name'], desc, want[f][0]))
                if not why:
                    raise ValueError('%s names %s in %s and does not say why' % (place['name'], desc, key))
                want[f] = (place['name'], desc, how)
        level = lock_of(table, place, place['tiers'][0])
        if place.get('endChest') and level is not None:
            f = fid_of(place['endChest']['ref'])
            if f in want:
                raise ValueError('%s names its end chest %s outside, which %s names too'
                                 % (place['name'], place['endChest']['ref'], want[f][0]))
            want[f] = (place['name'], place['endChest']['ref'], level)
    if not want:
        return []
    names = [m.lower() for m in plugin_masters]
    found = {}
    for i, m in enumerate(plugin_masters):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)

        def ours(fid):
            g = src.gid(fid)
            return (names.index(g[0]) << 24) | g[1]
        for e in src.walk({b'REFR', b'ACHR'}):
            f = ours(e.fid)
            if f not in want:
                continue
            world, cell, child = e.ctx[:3]
            found[f] = None if e.flags & DELETED else (
                src, e, ours(world) if world is not None else None, ours(cell) if cell is not None else None,
                child == 8)
    groups = collections.defaultdict(list)
    for f, (place, desc, how) in sorted(want.items()):
        got = found.get(f)
        if not got:
            raise ValueError('%s names %s outside, which no master places' % (place, desc))
        src, e, world, cell, persistent = got
        if world is None:
            raise ValueError('%s names %s outside, which stands in a room' % (place, desc))
        pairs = own_pairs(last, src, e, names, desc)
        if isinstance(how, int):
            flags, pairs = e.flags & ~COMPRESSED, locked(pairs, how)
        elif how == 'out':
            flags = (e.flags & ~COMPRESSED) | INITIALLY_DISABLED
        elif how == 'open':
            if e.tag != b'REFR' or b'XTEL' not in dict(pairs):
                raise ValueError('%s opens %s, which is no door' % (place, desc))
            flags = e.flags & ~COMPRESSED & ~INITIALLY_DISABLED
            pairs = [(t, b) for t, b in pairs if t not in (b'XESP', b'XLOC')]
        else:
            if e.tag != b'REFR' or b'XTEL' not in dict(pairs):
                raise ValueError('%s shuts %s, which is no door' % (place, desc))
            flags, pairs = e.flags & ~COMPRESSED, shut(pairs)
        groups[(world, cell, persistent)].append((f, e.tag, flags, pack(pairs)))
    return [(w, c, p, kids) for (w, c, p), kids in sorted(groups.items())]


def id_only(w, f):
    """What a placed thing is that takes an id in a copy and is not copied, or
    None for one that is."""
    src, e, _, _ = w.refs[f]
    if e.tag in PROJECTILES:
        return 'a placed projectile'
    if e.tag == b'REFR' and any(t == b'XMRK' for t, _ in w.pairs(src, e)):
        return 'a map marker'
    return None


def numbered(w, at, step, cellmap, own_index, what, off, chest=None):
    """One copy's form ids: {original: copy} for its rooms, then the cells of
    its worldspace rooms, their land, its navmeshes and its placed things,
    each in form id order, and last its end chest outdoors (chest), from at (land before navmeshes, as a worldspace
    cell's children list them), and the navmeshes
    and placed things it copies, leaving out the placed things in off
    (kept_off). A placed projectile and a map marker take their ids and are not
    copied (A PLACED PROJECTILE IS LEFT OUT, A MAP MARKER IS LEFT OUT). The copier and the copy map (ref_map) both number by this,
    so the map names the records the plugin holds."""
    moved = dict(cellmap)
    nxt = at + len(cellmap)
    # A worldspace room's cells, after the rooms: the copy of the worldspace
    # is the room's own id, and each of its cells takes the next.
    for c in sorted(c for r in cellmap if r in w.worlds for c in w.members(r)):
        moved[c] = (own_index << 24) | nxt
        nxt += 1
    cells = [c for r in cellmap for c in w.members(r)]
    navms = sorted(f for c in cells for f in w.by_cell[c] if f in w.navms)
    lands = sorted(f for c in cells for f in w.by_cell[c] if f in w.lands)
    refs = sorted(f for c in cells for f in w.by_cell[c] if f in w.refs and f not in off)
    for f in lands + navms + refs + ([chest] if chest is not None else []):
        moved[f] = (own_index << 24) | nxt
        nxt += 1
    if nxt - at > step:
        raise ValueError('%s needs %d ids, more than its %d' % (what, nxt - at, step))
    return moved, navms, [f for f in refs if not id_only(w, f)]


def copied(w, table, place, tier, moved, refs, cellmap, fid_of, last, what, gates=None):
    """One copy's placed things as the copier writes them, in form id order:
    [(original, tag, cell, child, flags, data)], each with its tier's base,
    switch and lock (Cast), and last its end chest outdoors, in the room and
    at the spot the table gives it (THE END CHEST OUTDOORS). build writes these, and ref_map reads its copy
    map's bases from them, so both say what the plugin holds. gates: what the
    last plugin does to the original of a gate only a stopped quest opens
    (open_gates), which is done to its copy too."""
    cast = Cast(table, place, tier, w.npcs, fid_of)
    on = standing_in(w, [c for r in cellmap for c in w.members(r)])
    out = []
    for f in refs:
        src, e, cell, child = w.refs[f]
        data, flags = copy_ref(w, src, e, tier, moved, '%s %s %x' % (what, e.tag.decode(), f), last, cast, f in on, f)
        if gates and f in gates:
            flags, pairs = last.quest_gates.changed(gates[f], flags, subrecords(data),
                                                   lambda fid: moved[(f & 0xff000000) | fid])
            data = pack(pairs)
        out.append((f, e.tag, cell, child, flags, data))
    chest = place.get('endChest')
    if chest:
        f = fid_of(chest['ref'])
        src, e = w.named[f]
        data, flags = copy_ref(w, src, e, tier, moved, '%s end chest %x' % (what, f), last, cast, False, f)
        spot = struct.pack('<6f', *(list(chest['pos']) + list(chest['rot'])))
        data = pack([(t, spot if t == b'DATA' else b) for t, b in subrecords(data)])
        out.append((f, e.tag, fid_of(chest['room']), 9, flags, data))
    return out


def table_rooms(table, fid_of):
    """Every room the table names, by its id here: any may be a worldspace."""
    return {fid_of(c) for place in table['places'] for c in place['cells']}


def shared_worlds(table):
    """[(place, tier, worldspace, its row)] for every worldspace a tier has to
    itself (A WORLDSPACE ONE TIER HAS TO ITSELF, at the top)."""
    return [(place, int(t), world, row) for place in table['places']
            for t, copy in sorted((place.get('copies') or {}).items())
            for world, row in sorted((copy.get('shared') or {}).items())]


def shared_bosses(table, w, fid_of, worlds_out):
    """The boss and the end chest of each worldspace a tier has to itself,
    written over where they stand, once every way in is found to be that
    tier's alone."""
    for place, tier, desc, row in shared_worlds(table):
        world, what = fid_of(desc), '%s tier %d has %s to itself' % (place['name'], tier, desc)
        if not row.get('why') or not row.get('bossRef') or not row.get('bossChest'):
            raise ValueError('%s without its why, bossRef and bossChest' % what)
        if world not in w.worlds or world in table_rooms(table, fid_of):
            raise ValueError('%s, which is no worldspace of the masters, or a room it copies' % what)
        cells = set(w.members(world))
        for f, (target, _, cell) in sorted(w.tels.items()):
            to = w.refs.get(target)
            if to is None or to[2] not in cells or cell in cells:
                continue
            door = next((d for d in place.get('doorsFor') or {} if fid_of(d) == f), None)
            if door and place['doorsFor'][door]['tiers'] == [tier]:
                continue
            if not any(fid_of(d) == f for d in place.get('lockedOutside') or {}):
                raise ValueError('%s, and the door %x leads into it for anybody' % (what, f))
        cast = Cast(table, dict(place, bossRef=row['bossRef'], bossChest=row['bossChest'], bossUp=None, doorsFor={}),
                    tier, w.npcs, fid_of)
        if not cast.boss:
            raise ValueError('%s and names no boss for that tier' % what)
        for d, tag in ((row['bossRef'], b'ACHR'), (row['bossChest']['ref'], b'REFR')):
            f = fid_of(d)
            got = w.refs.get(f)
            if got is None or got[1].tag != tag or got[2] not in cells or f in w.tels:
                raise ValueError('%s, and %s is no %s standing in it' % (what, d, 'actor' if tag == b'ACHR' else 'chest'))
            src, e, cell, child = got
            to = override_ref(w, src, e, cast, '%s %s' % (what, d), False, f)
            if to:
                worlds_out.append(('over', world, cell, child == 8, [(f, tag, to[0], to[1])]))


def ref_map(last, masters_dir, plugin_masters, own_index, fid_of, table=None, policy=None, added=None):
    """What the server needs to run a built dungeon (game/gamemode/dungeons.ts)
    in a tier's copy (#8100, #8101): for each copy, {original: copy} for the
    actors and containers it copies, the two kinds of placed thing a built
    dungeon names (its spawns' native actors and its reward chests). A
    container is a placed thing whose base is a CONT record in the masters.
    Returns [(place, tier, {original fid: copy fid}, {copy fid: (tag, base)})]
    in the table's order, the last the record and base the copier writes for
    each copy (copied): a copy's actor may stand in with another base (WHO
    STANDS IN A COPY), so the plugin is read back against what was written,
    not against the original. What a place is given (added, dungeon-added.json
    when table is not given) is in it too: the thing of the lowest tier is the
    original of the same row's in the copy."""
    if table is None and added is None:
        added = load_added()
    table = table or load()
    given = added_rows(table, added, fid_of) if added else {}
    copies = plan(table, fid_of, own_index)
    if not copies:
        return []
    w = Walked(last, masters_dir, plugin_masters, table_rooms(table, fid_of), named=end_chests(table, fid_of))
    if policy is None:
        with open(last.POLICY, encoding='utf-8') as f:
            policy = json.load(f)
    off, gates = kept_off(last, w, policy), open_gates(last, w, policy)
    conts = set()
    names = [m.lower() for m in plugin_masters]
    for i, m in enumerate(plugin_masters):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)
        for e in src.walk({b'CONT'}):
            g = src.gid(e.fid)
            conts.add((names.index(g[0]) << 24) | g[1])
    out = []
    for place, tier, at, step, cellmap in copies:
        what = '%s tier %d' % (place['name'], tier)
        moved, _, refs = numbered(w, at, step, cellmap, own_index, what, off, end_chest_of(place, fid_of))
        keep, written = {}, {}
        for f, tag, _, _, _, data in copied(w, table, place, tier, moved, refs, cellmap, fid_of, last, what, gates):
            src, e = w.thing(f)
            base = dict(w.pairs(src, e)).get(b'NAME')
            if tag != b'ACHR' and not (base is not None and len(base) == 4 and struct.unpack_from('<I', base)[0] in conts):
                continue
            keep[f] = moved[f]
            now = dict(subrecords(data)).get(b'NAME')
            written[moved[f]] = (tag, struct.unpack_from('<I', now)[0] if now and len(now) == 4 else None)
        rows, low = given.get(place['name'], ()), place['tiers'][0]
        first = {added_id(place, r, tier): added_id(place, r, low) for r in rows if low in r['tiers']}
        for _, f, tag, _, data in added_things(place, rows, tier, Cast(table, place, tier, w.npcs, fid_of), fid_of):
            if f in first:
                keep[first[f]] = f
                written[f] = (tag, struct.unpack('<I', dict(subrecords(data))[b'NAME'])[0])
        out.append((place, tier, keep, written))
    return out


def build(last, masters_dir, plugin_masters, own_index, fid_of, cell_records, table=None, policy=None,
          world_records=None, worlds_out=None, added=None, own=None, own_out=None):
    """The copies: (cells, navi, places), where cells is a list of (cell record
    tuple (fid, flags, data), [(fid, tag, flags, data, persistent)]), the
    copies' rooms and then the rooms of the places as Skyrim has them that
    their lowest tier writes over (originals), and navi is
    (fid, flags, data) or None. cell_records(fids) gives the winning masters'
    cell records with their names in plain (Add-ContentRecords.py's
    bethesdas_world_records). policy is the last plugin's, read from its
    file when not given; so is added (dungeon-added.json), when table is not
    given either.

    A table with a worldspace room (A WORLDSPACE ROOM) also needs
    world_records(pairs), the winning masters' WRLD and CELL records of
    pairs [(tag, fid)] with their names in plain, each {(tag, fid): (flags,
    data, plugin, ctx)} with a cell's ctx as bethesdas_world_records gives it
    (persistent=True), and worlds_out, a list this fills: ('copy', (fid,
    flags, data), [((fid, flags, data), ctx, [(fid, tag, flags, data,
    persistent)])]) for each copy of a worldspace room, its WRLD record and
    then its cells with what stands in them, and ('over', world, cell,
    persistent, [(fid, tag, flags, data)]) for each record of Skyrim's in a
    worldspace this writes over: a worldspace room's things its lowest tier
    changes, and a way out that leads into a tier's copy (waysOut tier).

    own is own-rooms.json: the rooms of Thornswood's own are written with the
    copies (own_rooms.py), as they share the navmesh info, and the doors that
    lead into them from places Skyrim has go into own_out."""
    if table is None and added is None:
        added = load_added()
    table = table or load()
    given = added_rows(table, added, fid_of) if added else {}
    copies = plan(table, fid_of, own_index)
    if not copies and not table.get('enemies'):
        return [], None, []
    w = Walked(last, masters_dir, plugin_masters, table_rooms(table, fid_of),
               {fid_of(world) for _, _, world, _ in shared_worlds(table)}, end_chests(table, fid_of))
    if w.worlds and (world_records is None or worlds_out is None):
        raise ValueError('the table names the worldspace %x as a room, and nothing was given to write one'
                         % min(w.worlds))
    if policy is None:
        with open(last.POLICY, encoding='utf-8') as f:
            policy = json.load(f)
    off, gates = kept_off(last, w, policy), open_gates(last, w, policy)
    for place in table['places']:
        if len(place['tiers']) < 2:
            continue
        # A place may be rooms joined only through the outdoors (#9587:
        # Fort Dunstad, Fort Fellhammer), or through a worldspace of its own
        # that the table names as a room (#9541: Labyrinthian's Chasm): each
        # room the table names brings every room its doors join, and the
        # table names them all.
        cells = [fid_of(c) for c in place['cells']]
        ends = ends_at(place, w, cells, fid_of)
        # Two places may stand at one location, and a room of it that another
        # place names is that place's.
        others = {fid_of(c) for p in table['places'] if p is not place for c in p['cells']}
        found = sorted(set().union(*(w.rooms(c, ends) for c in cells),
                                   set(w.rooms_of(fid_of(place['location']))) - others if place.get('location') else ()))
        if sorted(cells) != found:
            raise ValueError('%s has the rooms %s, and the table names %s'
                             % (place['name'], ', '.join('%x' % c for c in found),
                                ', '.join('%x' % c for c in sorted(cells))))
        check_ways_in(place, w, fid_of)
        check_end_chest(place, w, fid_of)
    rooms = sorted({c for _, _, _, _, m in copies for c in m})
    plain_cells = cell_records([c for c in rooms if c not in w.worlds])
    plain_worlds = {}
    if w.worlds:
        wanted = sorted({(b'WRLD', r) for r in rooms if r in w.worlds} |
                        {(b'CELL', c) for r in rooms if r in w.worlds for c in w.members(r)})
        plain_worlds = world_records(wanted)
    out, nvmi = [], []
    backs = {}
    for place, tier, at, step, cellmap in copies:
        what = '%s tier %d' % (place['name'], tier)
        chest = end_chest_of(place, fid_of)
        moved, navms, refs = numbered(w, at, step, cellmap, own_index, what, off, chest)
        for door, way in sorted((place.get('waysOut') or {}).items()):
            if way.get('tier') == tier:
                backs[fid_of(door)] = (place, door, way, moved)
        empty = {f: k for f, k in ((f, id_only(w, f)) for f in moved if f in w.refs) if k}
        for f in refs + ([chest] if chest is not None else []):
            src, e = w.thing(f)
            # A copy that names a floor item left out names the original,
            # which the last plugin switches off: as in the original, it names
            # something that is not in the world (measured 21 Dec 2026: two
            # soul gem pedestals and a script in Pinewatch). A hold-only plant
            # or ore left out of a copy may stand in the original, so a copy
            # naming one stops it.
            named = names_left_out(w, src, e, empty, last)
            if named:
                raise ValueError('%s %x names %s, %s, which no copy carries'
                                 % (what, f, ', '.join('%x' % x for x in named), empty[named[0]]))
            named = [x for x in names_left_out(w, src, e, off, last) if off[x][0] == 'hold']
            if named:
                raise ValueError('%s %x names %s, which this leaves out of the copy (%s), so its copy would '
                                 'name the original' % (what, f, ', '.join('%x' % x for x in named),
                                                        off[named[0]][1]))
        kids = collections.defaultdict(list)
        for f in navms:
            src, e = w.navms[f]
            pairs = []
            for t, b in subrecords(src.data(e)):
                if t != b'NVNM':
                    raise ValueError('%s navmesh %x carries %s' % (what, f, t.decode()))
                pairs.append((t, copy_nvnm(b, Theirs(w, src, moved), '%s navmesh %x' % (what, f))))
            kids[moved[w.navm_cell[f]]].append((moved[f], b'NAVM', e.flags & ~COMPRESSED, pack(pairs), False))
            if f not in w.nvmi:
                raise ValueError('%s navmesh %x has no navmesh info' % (what, f))
            info, b = w.nvmi[f]
            nvmi.append((moved[f], copy_nvmi(b, Theirs(w, info, moved), '%s navmesh %x info' % (what, f))))
        for f in sorted(f for f in moved if f in w.lands):
            # Land names its textures and nothing that is placed, so it is
            # copied as it is.
            src, e, cell = w.lands[f]
            kids[moved[cell]].append((moved[f], b'LAND', e.flags & ~COMPRESSED, src.data(e), False))
        for f, tag, cell, child, flags, data in copied(w, table, place, tier, moved, refs, cellmap, fid_of, last, what,
                                                      gates):
            kids[moved[cell]].append((moved[f], tag, flags, data, child == 8))
        cast = Cast(table, place, tier, w.npcs, fid_of)
        for room, f, tag, flags, data in added_things(place, given.get(place['name'], ()), tier, cast, fid_of, w.cell_at):
            kids[moved[room]].append((f, tag, flags, data, False))
        for c, to in cellmap.items():
            if c in w.worlds:
                worlds_out.append(copy_world(w, c, tier, moved, plain_worlds, kids, what))
                continue
            flags, data, _, _ = plain_cells[(b'CELL', c)]
            pairs = [(t, renamed(b, tier) if t == b'EDID' else b) for t, b in subrecords(data)]
            out.append(((to, flags, pack(pairs)), sorted(kids[to])))
    out += originals(table, w, fid_of, cell_records, worlds_out, given)
    shared_bosses(table, w, fid_of, worlds_out)
    for f, (place, door, way, moved) in sorted(backs.items()):
        worlds_out.append(way_back(w, place, door, way, moved, f))
    if own:
        rooms_made, infos, doors_made = own_rooms.copies(sys.modules[__name__], w, last, own, fid_of, own_index, off,
                                                         cell_records, end(table))
        out += rooms_made
        nvmi += infos
        own_out += doors_made
    navi = None
    if nvmi:
        src, e, pairs = w.navi
        body = [(b'NVER', dict(pairs)[b'NVER'])] + [(b'NVMI', b) for _, b in sorted(nvmi)]
        body.append((b'NVPP', dict(pairs)[b'NVPP']))
        navi = (w.navi_fid, e.flags & ~COMPRESSED, pack(body))
    return out, navi, copies


# What a worldspace copy's land, navmeshes and placed things are listed in,
# in its cells' temporary children: the land first, then the navmeshes, then
# the placed things, as the game's own files have them.
KID_ORDER = {b'LAND': 0, b'NAVM': 1}


def copy_world(w, world, tier, moved, plain, kids, what):
    """('copy', the copy of a worldspace room's WRLD record, [(its cell, the
    cell's ctx, what stands in it)]). The worldspace's large references
    (RNAM) name the copy's things; every other field is the original's, its
    offset table left out (Add-ContentRecords.py's copy of it drops it)."""
    flags, data, _, _ = plain[(b'WRLD', world)]
    pairs = []
    for t, b in subrecords(data):
        if t == b'EDID':
            b = renamed(b, tier)
        elif t == b'RNAM':
            b = bytearray(b)
            n = struct.unpack_from('<I', b, 4)[0]
            if len(b) != 8 + 8 * n:
                raise ValueError('%s worldspace %x RNAM does not hold %d references' % (what, world, n))
            for i in range(n):
                v = struct.unpack_from('<I', b, 8 + 8 * i)[0]
                if v not in moved:
                    raise ValueError('%s worldspace %x names the large reference %x, which it does not copy'
                                     % (what, world, v))
                struct.pack_into('<I', b, 8 + 8 * i, moved[v])
            b = bytes(b)
        elif names_any(b, moved):
            raise ValueError('%s worldspace %x %s names something of its own place, and this does not move it'
                             % (what, world, t.decode()))
        pairs.append((t, b))
    cells = []
    for c in w.members(world):
        cflags, cdata, _, ctx = plain[(b'CELL', c)]
        cpairs = [(t, renamed(b, tier) if t == b'EDID' else b) for t, b in subrecords(cdata)]
        these = sorted(kids[moved[c]], key=lambda k: (KID_ORDER.get(k[1], 2), k[0]))
        cells.append(((moved[c], cflags, pack(cpairs)), ctx, these))
    return ('copy', (moved[world], flags, pack(pairs)), cells)


def way_back(w, place, door, way, moved, f):
    """('over', ...) for a way out the table leads into a tier's copy
    (waysOut tier): the door, as its winning master has it, with its
    teleport naming the copy of the door it leads to. Only that tier reaches
    the place the door stands in (Labyrinthian's Tribune, #9541), so it leads
    back into that tier."""
    got = w.doors.get(f)
    if got is None:
        raise ValueError('%s leads %s back into tier %d, which is no door of the masters'
                         % (place['name'], door, way['tier']))
    src, e, world, cell, persistent = got
    if world is None:
        raise ValueError('%s leads %s back into tier %d, which stands in a room' % (place['name'], door, way['tier']))
    pairs = []
    for t, b in subrecords(src.data(e)):
        if t == b'XTEL':
            to = w.tels[f][0]
            if to not in moved:
                raise ValueError('%s: %s leads to %x, which tier %d does not copy' % (place['name'], door, to, way['tier']))
            b = struct.pack('<I', moved[to]) + b[4:]
        pairs.append((t, b))
    return ('over', world, cell, persistent, [(f, e.tag, e.flags & ~COMPRESSED, pack(pairs))])
