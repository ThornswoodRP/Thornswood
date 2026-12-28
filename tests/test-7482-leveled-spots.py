"""
test-7482-leveled-spots.py

#7482. A placed actor whose base takes its traits from a leveled list was
three creatures: the NPC catalogue judged the list's first entry, the server
picked any entry at random and saved it, and each person's game picked by its
own level. scripts/dev/Build-NpcPopulation.py now picks one creature for each
such spot, and scripts/mods/Build-LastPlugin.py (step 1b, picked_spot)
overrides the spot as the winning record exactly, with only its base changed
to the picked creature. This holds picked_spot on a record made here, without
the game:

  1  every field the kept leveled spots carry (measured on One, 6 Dec 2026)
     is copied, each form id in it moved into the plugin's numbering, and in
     the record's own order;
  2  the base is the picked creature, in the base's own place, and the list's
     head the spot placed is named nowhere, so it makes no master;
  3  a field the copy does not know, and a record with no base or no
     position, stop the build;
  4  a parent won by a plugin policy never copies from is copied only when
     the record below it says the same;
  5  a spot keeps every NPC of its chain that owns something of its own
     (#9465), copied as the plugin's own records, the list's step aimed at
     the pick, and places the pick itself only when its NPCs own nothing.

    python tests/test-7482-leveled-spots.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import collections
import importlib.util
import json
import os
import re
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_last', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))
bl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bl)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def stops(fn, *a):
    try:
        fn(*a)
    except SystemExit as x:
        return str(x)
    return ''


class Source(object):
    """A plugin with two masters, holding one placed actor."""

    def __init__(self, body):
        self.name = 'Marsh.esp'
        self.masters = ['Skyrim.esm', 'Dawnguard.esm']
        self.localised = False
        self.body = body

    def owner(self, fid):
        idx = fid >> 24
        return self.masters[idx] if idx < len(self.masters) else self.name

    def data(self, e):
        return self.body


def u32(v):
    return struct.pack('<I', v)


def ws(s):
    return struct.pack('<H', len(s)) + s


# A script on the spot with one object property: ver 5, object format 2.
VMAD = (struct.pack('<hh', 5, 2) + struct.pack('<H', 1) + ws(b'defaultOnDeath') + bytes([0]) +
        struct.pack('<H', 1) + ws(b'Target') + bytes([1, 1]) + struct.pack('<HhI', 0, -1, 0x01000ABC))
HEAD = 0x0001B2C3          # Skyrim.esm's LvlAnimalMarshPredator, as placed
FIELDS = [
    (b'EDID', b'MarshSpot01\x00'),
    (b'VMAD', VMAD),
    (b'NAME', u32(HEAD)),
    (b'XEZN', u32(0x01000800)),
    (b'XPRD', struct.pack('<f', 1.75)),
    (b'XPPA', b''),
    (b'INAM', u32(0x02000500)),
    (b'PDTO', u32(0) + u32(0x02000400)),
    (b'PDTO', u32(1) + b'ATCK'),
    (b'XLCM', struct.pack('<i', 2)),
    (b'XLKR', u32(0x0000ABCD) + u32(0x02001234)),
    (b'XAPD', bytes([1])),
    (b'XAPR', u32(0x02001235) + struct.pack('<f', 0.5)),
    (b'XLRT', u32(0x000130F8) + u32(0x01000FFF)),
    (b'XLRL', u32(0x0001F000)),
    (b'XLCN', u32(0x01003333)),
    (b'XESP', u32(0x02001236) + bytes([1, 0, 0, 0])),
    (b'XSCL', struct.pack('<f', 1.25)),
    (b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0.5)),
]
e = bl.Entry(b'ACHR', 0, 0x02001000, 0, 0, (None, 0x02000900, 9, None, None), 0)
src = Source(bl.pack_subrecords(FIELDS))
PICK = ('skyrim.esm', 0x023AB9)   # the frostbite spider the catalogue picked


def made(source):
    rn = bl.Renumber()
    bl.picked_spot(source, e, PICK, rn, None, 'Marsh.esp ACHR')
    rn.masters = [n for n in ['skyrim.esm', 'dawnguard.esm', 'other.esm', 'marsh.esp'] if n in rn.named]
    return rn, bl.picked_spot(source, e, PICK, rn, None, 'Marsh.esp ACHR')


rn, pairs = made(src)
idx = {m: i for i, m in enumerate(rn.masters)}
tags = [t for t, _ in pairs]
got = dict(pairs)

# 1
yes('1 every field is copied, in the record\'s own order', tags == [t for t, _ in FIELDS])
yes('1 the masters are the plugins the fields name: ' + ', '.join(rn.masters),
    rn.masters == ['skyrim.esm', 'dawnguard.esm', 'marsh.esp'])
own = idx['marsh.esp'] << 24
yes('1 the linked reference keeps its keyword and moves its reference',
    got[b'XLKR'] == u32(0x0000ABCD) + u32(own | 0x1234))
yes('1 the activate parent moves its reference and keeps its delay',
    got[b'XAPR'] == u32(own | 0x1235) + struct.pack('<f', 0.5))
yes('1 the enable parent moves its reference and keeps its flags',
    got[b'XESP'] == u32(own | 0x1236) + bytes([1, 0, 0, 0]))
yes('1 the encounter zone, location, location reference types and location reference move',
    got[b'XEZN'] == u32((idx['dawnguard.esm'] << 24) | 0x800) and
    got[b'XLCN'] == u32((idx['dawnguard.esm'] << 24) | 0x3333) and
    got[b'XLRT'] == u32(0x000130F8) + u32((idx['dawnguard.esm'] << 24) | 0xFFF) and
    got[b'XLRL'] == u32(0x0001F000))
tree = bl.vmad_parse(got[b'VMAD'], False)
yes('1 the script stays, its object property moved',
    tree['scripts'][0]['name'] == b'defaultOnDeath' and
    tree['scripts'][0]['props'][0]['value']['fid'] == (idx['dawnguard.esm'] << 24) | 0xABC)
yes('1 the editor id, level, scale, activate flags and position are the record\'s own bytes',
    all(got[t] == b for t, b in FIELDS if t in (b'EDID', b'XLCM', b'XSCL', b'XAPD', b'DATA')))

yes('1 the patrol keeps idle time and marker, remaps references and keeps the subtype',
    got[b'XPRD'] == struct.pack('<f', 1.75) and got[b'XPPA'] == b'' and got[b'INAM'] == u32(own | 0x500) and
    [b for t, b in pairs if t == b'PDTO'] == [u32(0) + u32(own | 0x400), u32(1) + b'ATCK'])

# 2
yes('2 the base is the picked creature, where the base was',
    got[b'NAME'] == u32((idx['skyrim.esm'] << 24) | 0x023AB9) and tags.index(b'NAME') == 2)
alone = Source(bl.pack_subrecords([(b'NAME', u32(0x02000777)), (b'DATA', struct.pack('<6f', 0, 0, 0, 0, 0, 0))]))
rn2 = bl.Renumber()
bl.picked_spot(alone, e, PICK, rn2, None, 'Marsh.esp ACHR')
yes('2 the head the spot placed (here one of the plugin\'s own) is named nowhere, so it makes no master',
    rn2.named == {'skyrim.esm'})

# 3
odd = Source(bl.pack_subrecords(FIELDS[:-1] + [(b'XQQQ', b'\x00' * 28), FIELDS[-1]]))
yes('3 a field the copy does not know stops the build',
    'XQQQ, which this does not know how to copy' in stops(made, odd))
yes('3 a record with no base stops the build',
    'one base and its position' in stops(made, Source(bl.pack_subrecords([f for f in FIELDS if f[0] != b'NAME']))))
yes('3 a record with no position stops the build',
    'one base and its position' in stops(made, Source(bl.pack_subrecords([f for f in FIELDS if f[0] != b'DATA']))))

bad_topic = Source(bl.pack_subrecords(FIELDS + [(b'PDTO', u32(2) + u32(1))]))
yes('3 unknown patrol-topic encodings stop instead of copying old IDs',
    'unknown patrol topic type' in stops(made, bad_topic))

# 4: a winning restricted parent is not emitted. Compare the logical data,
# including the CELL name after localization, before choosing either source.
def parent(name, pairs, flags=0, localised=False):
    source = Source(bl.pack_subrecords(pairs))
    source.name = name
    source.localised = localised
    return source, bl.Entry(b'CELL', flags, 0x900, 0, 0, (None, None, 0, None, None), 0)

cell = [(b'EDID', b'SleepingTreeCave01\x00'), (b'FULL', u32(1)), (b'DATA', b'\x01\x00')]
allowed, a = parent('Skyrim.esm', cell, localised=True)
restricted, r = parent('Blocked.esp', [cell[0], (b'FULL', b'Sleeping Tree Cave\x00'), cell[2]])
altered, changed = parent('Blocked.esp', [cell[0], (b'FULL', b'Renamed Cell\x00'), cell[2]])
def names(source, kind):
    return {1: b'Sleeping Tree Cave'}
def parent_changes(source, e):
    if not hasattr(bl, 'parent_changes'):
        return None
    return bl.parent_changes(source, e, allowed, a, bl.Renumber(), names, 'CELL fixture')
yes('4 a matching restricted parent can use the allowed lower record',
    parent_changes(restricted, r) == [])
yes('4 a changed restricted parent is rejected by the equivalence proof',
    parent_changes(altered, changed) == ['FULL'])
flagged, flagged_cell = parent('Blocked.esp', [cell[0], (b'FULL', b'Sleeping Tree Cave\x00'), cell[2]],
                              flags=0x800)
yes('4 different header flags also reject an otherwise identical parent',
    parent_changes(flagged, flagged_cell) == ['record flags'])

# 5: a spot's chain (#9465). The game takes each group (factions, AI data,
# scripts and the rest) from the first NPC down the chain that owns it, so a
# spot keeps every NPC that owns one, copied as the plugin's own, with only
# the list's step aimed at the pick. Halldir's Cairn's ghost: the head owns
# its AI data (unaggressive) and takes its factions from the NPC under it,
# which owns them (the draugr's faction) and takes its traits from a list.
class Masters(object):
    """Skyrim.esm with several records, each by its object id."""

    def __init__(self, records):
        self.name = 'Skyrim.esm'
        self.masters = []
        self.localised = False
        self.records = records

    def owner(self, fid):
        return self.name

    def gid(self, fid):
        return (self.owner(fid).lower(), fid & 0xFFFFFF)

    def data(self, e):
        return self.records[e.fid]


def npc(flags, template, extra=()):
    acbs = struct.pack('<IhhHHHHhHhH', 0, 0, 0, 1, 0, 0, 100, 0, flags, 0, 0)
    pairs = [(b'EDID', b'Npc\x00'), (b'ACBS', acbs), (b'SNAM', u32(0x2430D) + bytes([0, 0, 0, 0]))]
    pairs += [(b'TPLT', u32(template))] if template else []
    return bl.pack_subrecords(pairs + list(extra) + [(b'AIDT', bytes(20))])


def lvln(*entries):
    return bl.pack_subrecords([(b'EDID', b'List\x00')] +
                              [(b'LVLO', struct.pack('<HHIHH', 1, 0, x, 1, 0)) for x in entries])


H, M, L, P, Q = 0xB28A5, 0xB289E, 0x104B62, 0x104B5E, 0x104B61
G, H2, M2, L2 = 0x1B0D5, 0x74360, 0x74361, 0x1A321
records = {
    H: npc(0xDCF, M), M: npc(0xDFB, L), L: lvln(Q, 0x104B70), 0x104B70: lvln(P), Q: npc(0x1D77, 0x39D4A),
    P: npc(0x1D77, 0x39D4A), 0x39D4A: npc(0, 0),
    G: npc(0x1FFF, L2), L2: lvln(P),
    H2: npc(0x1FEF, M2), M2: npc(0x1FEF, L2),
}
masters = Masters(records)
win = {}
for fid, body in records.items():
    tag = b'LVLN' if body.startswith(b'EDID') and b'LVLO' in body else b'NPC_'
    win[(tag, masters.gid(fid))] = bl.Entry(tag, 0, fid, 0, 0, None, 0)
plugins = [masters]
sk = lambda o: ('skyrim.esm', o)
layers = bl.spot_layers(plugins, win, sk(H), sk(P))
yes('5 the chain runs from the head through the NPC under it and two lists to the pick',
    layers is not None and [x.fid for x in layers] == [H, M])
yes('5 both are kept: the head owns its AI data, the one under it its factions',
    [x.fid for x in bl.spot_kept(plugins, layers)] == [H, M])
yes('5 a head that takes everything from its list keeps nothing, so the spot places the pick',
    bl.spot_kept(plugins, bl.spot_layers(plugins, win, sk(G), sk(P))) == [])
yes('5 an NPC that owns only what the head already owns is left out of the chain',
    [x.fid for x in bl.spot_kept(plugins, bl.spot_layers(plugins, win, sk(H2), sk(P)))] == [H2])
yes('5 a pick the chain cannot reach is none', bl.spot_layers(plugins, win, sk(H), sk(0x12345)) is None)
# A copy's id is its own (#10186): the table's, or the one its name works out
# to, whatever other copies, seams or wreckage come and go.
hk = lambda *objs: (tuple(sk(o) for o in objs[:-1]), sk(objs[-1]))
kept = {'10:skyrim.esm>20:skyrim.esm': '844', '11:skyrim.esm>20:skyrim.esm': 'fff'}
old = {hk(0x10, 0x20), hk(0x11, 0x20)}
ids, left = bl.spot_head_ids(old, {0x800, 0xFF0}, kept)
yes('5 a copy the table names keeps the id it has there (#10186)',
    ids == {hk(0x10, 0x20): 0x844, hk(0x11, 0x20): 0xFFF})
few = {hk(i, i + 1, 0x20) for i in range(0x1000, 0x1100)}
first = bl.spot_head_ids(old | few, {0x800}, kept)[0]
more, more_left = bl.spot_head_ids(old | few | {hk(i, 0x21) for i in range(0x100, 0x900)}, {0x800, 0x801, 0x100000}, kept)
yes('5 2,048 more copies and two more seams move none of them (#10186)',
    len(more) == len(first) + 2048 and len(set(more.values())) == len(more) and all(more[k] == i for k, i in first.items()))
yes('5 and nor does one that goes: its row keeps its id from being given again (#10186)',
    bl.spot_head_ids(few, {0x800}, kept)[0] == {k: first[k] for k in few} and
    'also the id of' in stops(bl.spot_head_ids, few, {0x844}, kept))
lo, hi = bl.SPOT_HEAD_IDS
yes('5 a new copy\'s id is past the seams\' and the wreckage\'s, and it says how many are left',
    all(lo <= first[k] <= hi for k in few) and more_left == hi - lo + 1 - len(few) - 2048)
one = hk(0x1000, 0x1001, 0x20)
said = stops(bl.spot_head_ids, {one}, {first[one]}, kept)
row = re.search(r'"([^" ]+>[^" ]+)": "([0-9a-f]+)"', said)
yes('5 a name that works out to a taken id stops the build with the row to add, and the row is what it takes',
    bool(row) and bl.spot_head_ids({one}, {first[one]}, dict(kept, **{row[1]: row[2]}))[0] == {one: int(row[2], 16)})


def data(name):
    with open(os.path.join(ROOT, 'game', 'data', name), encoding='utf-8') as f:
        return json.load(f)


table = [int(i, 16) for i in data('leveled-spot-ids.json')['ids'].values()]
seams, wreck = data('new-seams.json'), data('dwemer-wreckage.json')
others = [r['id'] for r in seams['seams']] + [r['id'] for r in wreck['wreckage']]
others += [bl.HARMUGSTAHL_CHEST_LIGHT_ID, bl.IVORY_CLAW_SOURCE_BASE, bl.IVORY_CLAW_SOURCE_REF, bl.TEDRIL_SATCHEL]
yes('5 the committed tables and the fixed records give no id twice (%d copies, %d others)' % (len(table), len(others)),
    len(table) == 1353 and len(set(table + others)) == len(table + others) and
    all(0x800 <= i <= 0xFFF for i in table))
blocks = [(0xFF0, 0xFF3), bl.SPOT_HEAD_IDS] + list(bl.NEW_SEAM_IDS + bl.DWEMER_WRECKAGE_IDS)
yes('5 no two kinds of its own records share the ids new ones take',
    all(a[1] < b[0] for a, b in zip(sorted(blocks), sorted(blocks)[1:])) and max(b[1] for b in blocks) <= 0xFFFFFF)
empty = bl.Renumber()
empty.masters = ['skyrim.esm']
high = bl.own_or_gid(empty, (bl.PLUGIN.lower(), 0x1234))
made = collections.defaultdict(list, cell={}, wrld={}, npc_=[(high, 0, npc(0, 0), None)])
file = bl.write_plugin(made, ['Skyrim.esm'], [], empty)
yes('5 the plugin is written full, not light, and holds a record of its own past 0xFFF (#10186)',
    struct.unpack_from('<I', file, 8)[0] & 0x200 == 0 and struct.pack('<I', 0x01001234) in file)
rn3 = bl.Renumber()
rn3.masters = ['skyrim.esm']
head_copy = dict(bl.spot_head(masters, win[(b'NPC_', sk(H))], (bl.PLUGIN.lower(), 0xFFE), rn3, None, 'H'))
mid_copy = dict(bl.spot_head(masters, win[(b'NPC_', sk(M))], sk(P), rn3, None, 'M'))
yes('5 the head\'s copy is the head, with the next copy as its template',
    head_copy[b'TPLT'] == u32((1 << 24) | 0xFFE) and head_copy[b'ACBS'] == dict(bl.subrecords(records[H]))[b'ACBS'] and
    head_copy[b'SNAM'] == u32(0x2430D) + bytes(4))
yes('5 the last copy names the picked creature as its template', mid_copy[b'TPLT'] == u32(P))
records[0x999] = npc(0xDCF, M, [(b'COED', u32(0x14) + u32(0) + struct.pack('<f', 1))])
win[(b'NPC_', sk(0x999))] = bl.Entry(b'NPC_', 0, 0x999, 0, 0, None, 0)
yes('5 an NPC carrying item extra data stops the build',
    'COED, which this does not know how to copy' in
    stops(bl.spot_head, masters, win[(b'NPC_', sk(0x999))], sk(P), rn3, None, 'COED'))
rn4 = bl.Renumber()
bl.picked_spot(alone, e, (bl.PLUGIN.lower(), 0xFFE), rn4, None, 'Marsh.esp ACHR')
named = set(rn4.named)
rn4.masters = []
spot = dict(bl.picked_spot(alone, e, (bl.PLUGIN.lower(), 0xFFE), rn4, None, 'Marsh.esp ACHR'))
yes('5 a spot whose base is a copy names it in the plugin\'s own numbering, and no master for it',
    named == set() and spot[b'NAME'] == u32(0xFFE))

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
