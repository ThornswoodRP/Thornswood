"""#8100: each prototype dungeon's other tiers are copies in the content plugin.

SkyMP has no instances, so a tier a place offers past its lowest is a copy of
all its rooms in Thornswood-Content.esp (scripts/mods/dungeon_copies.py,
game/data/dungeon-tiers.json). This checks the table asks for the copies at
the ids its copyIds say, and runs the copier over stand-in masters: the doors
between rooms lead between the copy's rooms, the door out still leads to the
world, a navmesh and its info name the copy's room and door, a record the
masters delete is left out, every editor id names its tier, and anything the
copier does not know stops the build. Then the content builder's writer puts
the copies in the plugin and they read back as built. Read only.
"""
import builtins
import importlib.util
import json
import os
from pathlib import Path
import struct
import sys
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts/mods'))
import dungeon_copies as DC  # noqa: E402
SPEC = importlib.util.spec_from_file_location('content', ROOT/'scripts/mods/Add-ContentRecords.py')
CONTENT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CONTENT)
LAST_SPEC = importlib.util.spec_from_file_location('last', ROOT/'scripts/mods/Build-LastPlugin.py')
LAST = importlib.util.module_from_spec(LAST_SPEC)
LAST_SPEC.loader.exec_module(LAST)

MASTERS = list(CONTENT.PLUGIN_MASTERS)


def fid_of(desc):
    return CONTENT.local_fid(desc, MASTERS, CONTENT.PLUGIN)


def sub(tag, body):
    return tag + struct.pack('<H', len(body)) + body


def xtel(to, at=(0, 0, 0, 0, 0, 0)):
    return sub(b'XTEL', struct.pack('<I6fI', to, *(list(at) + [0])))


# Where the world door 0x300 puts you in room 0x100: pos, then rot in radians.
WAY_IN = ([10.5, -20.25, 30.0], [0.0, 0.0, 1.5])


def cell(edid):
    return sub(b'EDID', edid + b'\x00') + sub(b'DATA', b'\x01\x00')


def nvnm(cell_fid, door):
    b = struct.pack('<IIII', 12, DC.NVNM_MAGIC, 0, cell_fid)
    b += struct.pack('<I', 0) + struct.pack('<I', 0)                # vertices, triangles
    b += struct.pack('<I', 1) + struct.pack('<IIH', 0, 0x401, 3)    # an edge link to another navmesh
    b += struct.pack('<I', 1) + struct.pack('<HII', 3, 0, door)     # a door triangle
    b += struct.pack('<I', 0)                                       # cover triangles
    b += struct.pack('<I', 0) + b'\x00' * 32                        # the grid
    return sub(b'NVNM', b)


def nvmi(navm, door, cell_fid):
    b = struct.pack('<I', navm) + b'\x00' * 20
    b += struct.pack('<I', 0) + struct.pack('<I', 0)                # merged into, preferred merges
    b += struct.pack('<I', 1) + struct.pack('<II', 0, door)         # linked doors
    b += b'\x00' + b'\x00' * 4 + struct.pack('<II', 0, cell_fid)    # no island; the room
    return b


class Entry(object):
    def __init__(self, tag, fid, data, ctx=None, flags=0):
        self.tag, self.fid, self.data, self.ctx, self.flags = tag, fid, data, ctx, flags
        self.pi = 0  # every record here is Skyrim.esm's, the first plugin


ROOMS = (0x100, 0x101)
WORLD = 0x3C
FILES = {
    'Skyrim.esm': [
        Entry(b'CELL', 0x100, cell(b'TestRoomA')),
        Entry(b'CELL', 0x101, cell(b'TestRoomB')),
        Entry(b'CELL', 0x500, cell(b'Elsewhere')),
        Entry(b'REFR', 0x200, sub(b'EDID', b'DoorAB\x00') + sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x201),
              (None, 0x100, 9, None, None)),
        Entry(b'REFR', 0x202, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x300), (None, 0x100, 8, None, None)),
        Entry(b'ACHR', 0x205, sub(b'NAME', struct.pack('<I', 0x77)) + sub(b'XESP', struct.pack('<II', 0x202, 0)),
              (None, 0x100, 8, None, None)),
        Entry(b'REFR', 0x201, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x200), (None, 0x101, 9, None, None)),
        Entry(b'REFR', 0x204, sub(b'NAME', struct.pack('<I', 0x44)), (None, 0x101, 9, None, None)),
        Entry(b'REFR', 0x300, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x202, WAY_IN[0] + WAY_IN[1]), (WORLD, 0x900, 8, None, None)),
        Entry(b'REFR', 0x501, sub(b'NAME', struct.pack('<I', 0x44)), (None, 0x500, 9, None, None)),
        Entry(b'NAVM', 0x400, nvnm(0x101, 0x201)),
    ],
    'Update.esm': [Entry(b'REFR', 0x204, b'', (None, 0x101, 9, None, None), flags=DC.DELETED)],
    'Dawnguard.esm': [],
    'HearthFires.esm': [],
    'Dragonborn.esm': [Entry(b'NAVI', 0x12FB4, sub(b'NVER', struct.pack('<I', 12))
                             + sub(b'NVMI', nvmi(0x400, 0x201, 0x101))
                             + sub(b'NVPP', struct.pack('<I', 0)))],
}


class FakePlugin(object):
    def __init__(self, path, name, index):
        self.name = name
        self.masters = MASTERS[:MASTERS.index(name)] if name in MASTERS else list(MASTERS)
        self.entries = FILES[name]

    def gid(self, fid):
        return ((self.masters + [self.name])[fid >> 24].lower(), fid & 0xFFFFFF)

    def walk(self, want):
        return [e for e in self.entries if e.tag in want]

    def data(self, e):
        return e.data


# The last plugin's rules (#3077, #3150), as stand-ins over these masters: a
# MISC is an item on the floor, and location 0x70 is in TestHold. Which plants
# and veins are hold-only is read from the masters (#9704): POLICY keeps the
# produce 0x67 (garlic, grown by the plant 0x66) and the ore 0x69 (mined from
# the vein 0x68) to TestHold.
POLICY = {'holdOnly': {'resources': [
    {'produce': ('skyrim.esm', 0x67), 'name': 'Garlic', 'kind': 'plant', 'holdEdid': 'TestHold'},
    {'produce': ('skyrim.esm', 0x69), 'name': 'Malachite Ore', 'kind': 'ore', 'holdEdid': 'TestHold'}]}}


def vein(ore):
    """A VMAD with MineOreScript naming its Ore, as Skyrim's veins carry it."""
    def wstr(b):
        return struct.pack('<H', len(b)) + b
    return (struct.pack('<hhH', 5, 2, 1) + wstr(b'MineOreScript') + struct.pack('<BH', 0, 1)
            + wstr(b'Ore') + struct.pack('<BB', 1, 1) + struct.pack('<HhI', 0, -1, ore))


class FakeLast(object):
    Plugin = FakePlugin
    FLOOR_TYPES = (b'MISC',)
    CORPSE_TYPES = (b'STAT',)

    @staticmethod
    def floor_bases(plugins, win, canon):
        return dict((g, tag.decode()) for tag, g in win if tag in FakeLast.FLOOR_TYPES)

    @staticmethod
    def corpse_bases(plugins, win, policy):
        return {}

    vmad_parse = staticmethod(LAST.vmad_parse)

    @staticmethod
    def ref_key(desc):
        return desc

    @staticmethod
    def form_field(plugins, e, tag):
        b = dict(DC.subrecords(e.data)).get(tag)
        return ('skyrim.esm', struct.unpack('<I', b)[0] & 0xFFFFFF) if b else None

    @staticmethod
    def hold_of(plugins, win, gid, planned=None):
        return 'TestHold' if gid == ('skyrim.esm', 0x70) else None


def table(cells=('100:Skyrim.esm', '101:Skyrim.esm')):
    def copy(at):
        return {'first': '%x' % at, 'cells': dict((c, '%x:Thornswood-Content.esp' % (at + i)) for i, c in enumerate(cells))}
    return {'copyIds': {'first': '200000', 'step': '4000'},
            'places': [{'name': 'Test Barrow', 'tiers': [1, 2, 3], 'cells': list(cells),
                        'waysIn': {'300:Skyrim.esm': {'room': '100:Skyrim.esm', 'pos': list(WAY_IN[0]), 'rot': list(WAY_IN[1])}},
                        'copies': {'2': copy(0x200000), '3': copy(0x204000)}},
                       {'name': 'Test Tomb', 'tiers': [5], 'cells': ['500:Skyrim.esm']}]}


def cell_records(fids):
    out = {}
    for e in FILES['Skyrim.esm']:
        if e.tag == b'CELL' and e.fid in fids:
            out[(b'CELL', e.fid)] = (0, e.data, 'Skyrim.esm', None)
    return out


def build(t=None):
    return DC.build(FakeLast, 'masters', MASTERS, 5, fid_of, cell_records, t or table(), POLICY)


def fields(data):
    return DC.subrecords(data)


class TheTable(unittest.TestCase):
    def test_the_real_table_asks_for_its_copies_at_their_ids(self):
        real = DC.load()
        plan = DC.plan(real, fid_of, 5)
        self.assertEqual(len(plan), sum(len(p['tiers']) - 1 for p in real['places']))
        top = max(at + len(cells) for _, _, at, _, cells in plan)
        self.assertLess(top, CONTENT.NEXT_OBJECT_ID)
        for place in real['places']:
            if place['tiers'] == [5]:
                self.assertFalse(place.get('copies'), '%s is one tier only' % place['name'])

    def test_every_place_with_copies_names_its_ways_in(self):
        for place in DC.load()['places']:
            ways = place.get('waysIn') or {}
            self.assertEqual(bool(ways), bool(place.get('copies')), place['name'])
            for door, way in ways.items():
                self.assertIn(way['room'], place['cells'], place['name'])
                self.assertEqual((len(way['pos']), len(way['rot'])), (3, 3), door)
            for door, way in (place.get('waysOut') or {}).items():
                self.assertIn(way['room'], place['cells'], place['name'])
                self.assertNotIn(door, ways, place['name'])

    def test_bleak_falls_top_door_is_a_way_out_only(self):
        # Patrick's answer A on 13 Dec 2026: no tier pick at the top door, so
        # no tier skips the Golden Claw's door into the sanctum.
        bleak = [p for p in DC.load()['places'] if p['name'] == 'Bleak Falls Barrow'][0]
        self.assertEqual(list(bleak['waysIn']), ['15da5:Skyrim.esm'])
        self.assertEqual(bleak['waysOut']['2893f:Skyrim.esm']['room'], '371dd:Skyrim.esm')

    def test_a_copy_at_the_wrong_id_stops_it(self):
        t = table()
        t['places'][0]['copies']['3']['first'] = '208000'
        with self.assertRaises(ValueError):
            DC.plan(t, fid_of, 5)


class TheCopies(unittest.TestCase):
    def setUp(self):
        self.cells, self.navi, self.plan = build()
        self.by = dict((c[0], (c, kids)) for c, kids in self.cells)

    def test_two_copies_of_two_rooms(self):
        self.assertEqual(sorted(self.by), [0x5200000, 0x5200001, 0x5204000, 0x5204001])

    def test_ids_go_rooms_then_navmeshes_then_things_in_form_id_order(self):
        kids = self.by[0x5200000][1] + self.by[0x5200001][1]
        got = dict((fid, (tag, data)) for fid, tag, _, data, _ in kids)
        self.assertEqual(got[0x5200002][0], b'NAVM')
        self.assertEqual([got[f][0] for f in (0x5200003, 0x5200004, 0x5200005, 0x5200006)],
                         [b'REFR', b'REFR', b'REFR', b'ACHR'])

    def test_the_doors_between_rooms_lead_between_the_copys_rooms(self):
        kids = dict((fid, data) for c in (0x5200000, 0x5200001) for fid, _, _, data, _ in self.by[c][1])
        to = dict((fid, struct.unpack_from('<I', dict(fields(d))[b'XTEL'])[0])
                  for fid, d in kids.items() if b'XTEL' in dict(fields(d)))
        self.assertEqual(to[0x5200003], 0x5200004)   # the copy of 0x200 leads to the copy of 0x201
        self.assertEqual(to[0x5200004], 0x5200003)
        self.assertEqual(to[0x5200005], 0x300)       # the door out still leads to the world door

    def test_an_enable_parent_in_the_place_is_the_copys(self):
        achr = [d for fid, tag, _, d, _ in self.by[0x5200000][1] if tag == b'ACHR'][0]
        self.assertEqual(struct.unpack_from('<I', dict(fields(achr))[b'XESP'])[0], 0x5200005)

    def test_persistent_things_stay_persistent(self):
        persistent = dict((fid, p) for fid, _, _, _, p in self.by[0x5200000][1])
        self.assertEqual(persistent, {0x5200003: False, 0x5200005: True, 0x5200006: True})

    def test_a_record_the_masters_delete_is_left_out(self):
        self.assertEqual([fid for fid, *_ in self.by[0x5200001][1]], [0x5200002, 0x5200004])

    def test_the_navmesh_names_the_copys_room_and_door(self):
        fid, tag, _, data, persistent = self.by[0x5200001][1][0]
        nv = dict(fields(data))[b'NVNM']
        self.assertEqual(struct.unpack_from('<I', nv, 12)[0], 0x5200001)
        self.assertEqual(struct.unpack_from('<I', nv, 32)[0], 0x401)   # another navmesh is not moved
        self.assertEqual(struct.unpack_from('<I', nv, 48)[0], 0x5200004)
        self.assertFalse(persistent)

    def test_the_navmesh_info_has_an_entry_for_each_copy(self):
        fid, flags, data = self.navi
        self.assertEqual(fid, 0x12FB4)
        pairs = fields(data)
        self.assertEqual([t for t, _ in pairs], [b'NVER', b'NVMI', b'NVMI', b'NVPP'])
        first = pairs[1][1]
        self.assertEqual(struct.unpack_from('<I', first)[0], 0x5200002)
        self.assertEqual(struct.unpack_from('<II', first, 36)[1], 0x5200004)
        self.assertEqual(struct.unpack_from('<I', first, len(first) - 4)[0], 0x5200001)

    def test_every_editor_id_names_its_tier(self):
        room = dict(fields(self.by[0x5204000][0][2]))
        self.assertEqual(room[b'EDID'], b'TestRoomATier3\x00')
        door = [d for fid, _, _, d, _ in self.by[0x5200000][1] if fid == 0x5200003][0]
        self.assertEqual(dict(fields(door))[b'EDID'], b'DoorABTier2\x00')

    def test_rooms_the_table_does_not_name_stop_it(self):
        with self.assertRaises(ValueError):
            build(table(cells=('100:Skyrim.esm',)))

    def test_a_way_in_the_table_does_not_name_stops_it(self):
        t = table()
        t['places'][0]['waysIn'] = {}
        with self.assertRaisesRegex(ValueError, 'ways in 300'):
            build(t)

    def test_a_way_in_at_another_spot_stops_it(self):
        t = table()
        t['places'][0]['waysIn']['300:Skyrim.esm']['pos'][0] = 10.75
        with self.assertRaisesRegex(ValueError, 'puts you at'):
            build(t)

    def test_a_way_in_into_another_room_stops_it(self):
        t = table()
        t['places'][0]['waysIn']['300:Skyrim.esm']['room'] = '101:Skyrim.esm'
        with self.assertRaisesRegex(ValueError, 'opens into 100'):
            build(t)

    def test_a_way_out_needs_only_its_room(self):
        # #8101, Patrick's answer A on 13 Dec 2026: a door that only leads out
        # of the higher tiers names its room, and no spot, and the build takes it.
        t = table()
        way = t['places'][0]['waysIn'].pop('300:Skyrim.esm')
        t['places'][0]['waysOut'] = {'300:Skyrim.esm': {'room': way['room'], 'why': 'a test'}}
        build(t)

    def test_a_way_out_into_another_room_stops_it(self):
        t = table()
        t['places'][0]['waysIn'].pop('300:Skyrim.esm')
        t['places'][0]['waysOut'] = {'300:Skyrim.esm': {'room': '101:Skyrim.esm', 'why': 'a test'}}
        with self.assertRaisesRegex(ValueError, 'opens into 100'):
            build(t)

    def test_a_door_both_in_and_out_stops_it(self):
        t = table()
        t['places'][0]['waysOut'] = {'300:Skyrim.esm': {'room': '100:Skyrim.esm', 'why': 'a test'}}
        with self.assertRaisesRegex(ValueError, 'both as a way in and as a way out'):
            build(t)

    def test_a_subrecord_it_does_not_know_stops_it(self):
        FILES['Skyrim.esm'].append(Entry(b'REFR', 0x206, sub(b'ZZZZ', b'\x00' * 4), (None, 0x100, 9, None, None)))
        try:
            with self.assertRaises(ValueError):
                build()
        finally:
            FILES['Skyrim.esm'].pop()

    def test_a_plain_subrecord_naming_the_place_stops_it(self):
        FILES['Skyrim.esm'].append(Entry(b'REFR', 0x206, sub(b'XOWN', struct.pack('<I', 0x201)),
                                         (None, 0x100, 9, None, None)))
        try:
            with self.assertRaises(ValueError):
                build()
        finally:
            FILES['Skyrim.esm'].pop()


# Kilkreath's shape (#8635): a second set of rooms (0x102, the Temple) joined to
# the first by no door of its own, entered from the world door 0x302, and the
# end chest 0x303 standing outdoors.
TEMPLE_IN = ([5.0, 6.0, 7.0], [0.0, 0.0, 3.0])
CHEST_SPOT = ([13190.0, 2330.0, 896.0], [0.0, 0.0, 3.1415927410125732])
CHEST_LOCK = sub(b'XLOC', struct.pack('<B3xI4xI4x', 75, 0, 0))
TWO_SETS = dict(FILES, **{'Skyrim.esm': FILES['Skyrim.esm'] + [
    Entry(b'CELL', 0x102, cell(b'TestTemple') + sub(b'XLCN', struct.pack('<I', 0x600))),
    Entry(b'REFR', 0x206, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x302), (None, 0x102, 8, None, None)),
    Entry(b'REFR', 0x302, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x206, TEMPLE_IN[0] + TEMPLE_IN[1]),
          (WORLD, 0x900, 8, None, None)),
    Entry(b'REFR', 0x303, sub(b'NAME', struct.pack('<I', 0x45)) + CHEST_LOCK
          + sub(b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0.25)), (WORLD, 0x900, 9, None, None)),
]})


class TwoSetsPlugin(FakePlugin):
    def __init__(self, path, name, index):
        FakePlugin.__init__(self, path, name, index)
        self.entries = TWO_SETS[name]


class TwoSetsLast(FakeLast):
    Plugin = TwoSetsPlugin


def two_sets_table():
    t = table(cells=('100:Skyrim.esm', '101:Skyrim.esm', '102:Skyrim.esm'))
    place = t['places'][0]
    place['location'] = '600:Skyrim.esm'
    place['waysIn']['302:Skyrim.esm'] = {'room': '102:Skyrim.esm', 'pos': list(TEMPLE_IN[0]), 'rot': list(TEMPLE_IN[1])}
    place['endChest'] = {'ref': '303:Skyrim.esm', 'room': '101:Skyrim.esm',
                         'pos': list(CHEST_SPOT[0]), 'rot': list(CHEST_SPOT[1])}
    return t


def build_two_sets(t=None):
    def records(fids):
        return dict(((b'CELL', e.fid), (0, e.data, 'Skyrim.esm', None))
                    for e in TWO_SETS['Skyrim.esm'] if e.tag == b'CELL' and e.fid in fids)
    return DC.build(TwoSetsLast, 'masters', MASTERS, 5, fid_of, records, t or two_sets_table(), {})


class KilkreathsShape(unittest.TestCase):
    """A place of two sets of rooms, each with its way in, and its end chest outdoors (#8635)."""

    def setUp(self):
        self.cells, self.navi, self.plan = build_two_sets()
        self.by = dict((c[0], (c, kids)) for c, kids in self.cells)

    def test_both_sets_of_rooms_are_copied(self):
        self.assertEqual(sorted(self.by), [0x5200000, 0x5200001, 0x5200002, 0x5204000, 0x5204001, 0x5204002])
        temple = dict((fid, d) for fid, _, _, d, _ in self.by[0x5200002][1])
        self.assertEqual(struct.unpack_from('<I', dict(fields(temple[0x5200008]))[b'XTEL'])[0], 0x302)

    def test_each_copy_holds_its_own_end_chest_in_the_named_room(self):
        for room, chest in ((0x5200001, 0x5200009), (0x5204001, 0x5204009)):
            kids = dict((fid, (tag, d, p)) for fid, tag, _, d, p in self.by[room][1])
            tag, data, persistent = kids[chest]
            got = dict(fields(data))
            self.assertEqual(tag, b'REFR')
            self.assertEqual(struct.unpack('<6f', got[b'DATA']), struct.unpack('<6f', struct.pack('<6f', *(CHEST_SPOT[0] + CHEST_SPOT[1]))))
            self.assertEqual(struct.unpack('<I', got[b'NAME'])[0], 0x45)
            self.assertEqual(sub(b'XLOC', got[b'XLOC']), CHEST_LOCK)
            self.assertFalse(persistent)

    def test_the_copy_map_names_each_copys_end_chest(self):
        # dungeons.ts finds a copy's end chest by the original's id, like every chest it names.
        got = DC.ref_map(TwoSetsLast, 'masters', MASTERS, 5, fid_of, two_sets_table(), {})
        self.assertEqual([(t, m.get(0x303)) for _, t, m in got], [(2, 0x5200009), (3, 0x5204009)])

    def test_a_set_of_rooms_left_out_stops_it(self):
        t = two_sets_table()
        place = t['places'][0]
        place['cells'] = place['cells'][:2]
        for copy in place['copies'].values():
            copy['cells'] = dict(list(copy['cells'].items())[:2])
        del place['waysIn']['302:Skyrim.esm']
        with self.assertRaisesRegex(ValueError, 'has the rooms'):
            build_two_sets(t)

    def test_the_second_set_needs_its_way_in(self):
        t = two_sets_table()
        del t['places'][0]['waysIn']['302:Skyrim.esm']
        with self.assertRaisesRegex(ValueError, 'ways in 300, 302'):
            build_two_sets(t)

    def test_an_end_chest_into_a_room_not_the_places_stops_it(self):
        t = two_sets_table()
        t['places'][0]['endChest']['room'] = '500:Skyrim.esm'
        with self.assertRaisesRegex(ValueError, 'not one of its rooms'):
            build_two_sets(t)

    def test_an_end_chest_inside_the_rooms_stops_it(self):
        t = two_sets_table()
        t['places'][0]['endChest']['ref'] = '201:Skyrim.esm'
        with self.assertRaisesRegex(ValueError, 'stands in its rooms'):
            build_two_sets(t)

    def test_kilkreath_joins_its_temple_and_keeps_an_end_chest_in_each_copy(self):
        # Patrick's answer A on 13 Dec 2026 (question 11): the Temple is part
        # of Kilkreath's pick. Its two doors from outside are ways in, as the
        # masters' teleports have them (measured 14 Dec 2026).
        kilk = [p for p in DC.load()['places'] if p['name'] == 'Kilkreath Ruins'][0]
        self.assertEqual(kilk['cells'], ['4624f:Skyrim.esm', '27d1c:Skyrim.esm', '15255:Skyrim.esm'])
        self.assertEqual({d: w['room'] for d, w in kilk['waysIn'].items()},
                         {'465a1:Skyrim.esm': '4624f:Skyrim.esm', '26cfa:Skyrim.esm': '15255:Skyrim.esm',
                          '27eef:Skyrim.esm': '15255:Skyrim.esm'})
        self.assertEqual((kilk['endChest']['ref'], kilk['endChest']['room']), ('f8b48:Skyrim.esm', '27d1c:Skyrim.esm'))


class TheLastPluginsRules(unittest.TestCase):
    """What the last plugin keeps out of the world is left out of the copies
    (#9651): our own placement of it stops the content build."""
    ADDED = [
        Entry(b'MISC', 0x60, sub(b'EDID', b'Cup\x00')),
        # A cup on the floor of room A, and a pedestal linked to it.
        Entry(b'REFR', 0x206, sub(b'NAME', struct.pack('<I', 0x60)), (None, 0x100, 9, None, None)),
        Entry(b'REFR', 0x207, sub(b'NAME', struct.pack('<I', 0x44)) + sub(b'XLKR', struct.pack('<II', 0, 0x206)),
              (None, 0x100, 9, None, None)),
        # The garlic plant and the malachite vein, as the masters have them.
        Entry(b'FLOR', 0x66, sub(b'EDID', b'TreeFloraGarlic\x00') + sub(b'PFIG', struct.pack('<I', 0x67))),
        Entry(b'ACTI', 0x68, sub(b'EDID', b'MineOreMalachite\x00') + sub(b'VMAD', vein(0x69))),
        # Garlic in room B, out of its hold, and one in it by its own location.
        Entry(b'REFR', 0x208, sub(b'NAME', struct.pack('<I', 0x66)), (None, 0x101, 9, None, None)),
        Entry(b'REFR', 0x209, sub(b'NAME', struct.pack('<I', 0x66)) + sub(b'XLCN', struct.pack('<I', 0x70)),
              (None, 0x101, 9, None, None)),
        # A malachite seam in room B, out of its hold.
        Entry(b'REFR', 0x20B, sub(b'NAME', struct.pack('<I', 0x68)), (None, 0x101, 9, None, None)),
    ]

    def setUp(self):
        FILES['Skyrim.esm'].extend(self.ADDED)
        self.addCleanup(lambda: [FILES['Skyrim.esm'].remove(e) for e in self.ADDED])

    def copied(self):
        cells, _, _ = build()
        return dict((fid, data) for c, kids in cells for fid, tag, _, data, _ in kids
                    if c[0] in (0x5200000, 0x5200001) and tag == b'REFR')

    def bases(self):
        return sorted(struct.unpack('<I', dict(fields(d))[b'NAME'])[0] for d in self.copied().values())

    def test_an_item_on_the_floor_is_not_copied(self):
        self.assertNotIn(0x60, self.bases())

    def test_a_hold_only_plant_out_of_its_hold_is_not_copied_and_one_in_it_is(self):
        self.assertEqual(self.bases().count(0x66), 1)
        garlic = [d for d in self.copied().values() if struct.unpack('<I', dict(fields(d))[b'NAME'])[0] == 0x66]
        self.assertIn(b'XLCN', dict(fields(garlic[0])))

    def test_a_hold_only_vein_out_of_its_hold_is_not_copied(self):
        self.assertNotIn(0x68, self.bases())

    def test_it_reads_no_table_the_chain_writes_after_the_plugin(self):
        # #9704: the copy step runs while the plugin is built, before every
        # step of scripts/mods/content-tables.json, so it may open none of
        # what they write (game/data/harvests.json and ores.json stopped
        # every content build).
        chain = json.loads((ROOT/'scripts/mods/content-tables.json').read_text(encoding='utf-8'))
        written = {str((ROOT/w).resolve()) for step in chain['steps'] for w in step.get('writes', [])}
        opened = []
        real = builtins.open

        def watched(path, *a, **k):
            if isinstance(path, (str, os.PathLike)) and str(Path(path).resolve()) in written:
                opened.append(str(path))
            return real(path, *a, **k)
        with mock.patch('builtins.open', watched):
            build()
        self.assertEqual(opened, [])

    def test_a_link_to_an_item_left_out_names_the_original_the_last_plugin_switches_off(self):
        linked = [d for d in self.copied().values() if b'XLKR' in dict(fields(d))]
        self.assertEqual(struct.unpack_from('<I', dict(fields(linked[0]))[b'XLKR'], 4)[0], 0x206)

    def test_a_link_to_a_hold_only_plant_left_out_stops_it(self):
        extra = Entry(b'REFR', 0x20A, sub(b'NAME', struct.pack('<I', 0x44)) + sub(b'XLKR', struct.pack('<II', 0, 0x208)),
                      (None, 0x101, 9, None, None))
        FILES['Skyrim.esm'].append(extra)
        try:
            with self.assertRaises(ValueError):
                build()
        finally:
            FILES['Skyrim.esm'].remove(extra)


class TheWriter(unittest.TestCase):
    def test_the_copies_read_back_in_their_blocks(self):
        cells, navi, _ = build()
        tree = [CONTENT.Grup(t + b'\x00' * 8 + CONTENT.GROUP_STAMP, []) for t in (b'NAVI', b'CELL')]
        CONTENT.put_tier_copies(tree, cells, navi, CONTENT.GROUP_STAMP)
        out = b''.join(k.bytes() for k in tree)
        back = CONTENT.parse(out, 0, len(out))
        self.assertEqual(CONTENT.orphan_groups(back), [])
        recs = list(CONTENT.every_record(back))
        self.assertEqual(len(recs), 1 + sum(1 + len(k) for _, k in cells))
        built = {navi[0]: navi[2]}
        for (cf, _, cd), kids in cells:
            built[cf] = cd
            built.update((f, d) for f, _, _, d, _ in kids)
        self.assertEqual(dict((r.fid, r.data) for r in recs), built)
        top = back[1]
        blocks = dict((struct.unpack_from('<i', g.label)[0], g) for g in top.kids)
        # The block is the object id's last decimal digit, the sub-block the
        # one before it: 0x200000 is 2097152, 0x204000 is 2113536.
        self.assertEqual(sorted(blocks), [2, 3, 6, 7])
        sub0 = blocks[2].kids[0]
        self.assertEqual(struct.unpack_from('<ii', sub0.label), (5, 3))
        self.assertEqual([r.fid for r in sub0.kids if isinstance(r, CONTENT.Rec)], [0x5200000])
        children = sub0.kids[1]
        self.assertEqual([CONTENT.group_type(g) for g in children.kids], [8, 9])

    def test_the_plugin_description_names_them(self):
        cells, navi, _ = build()
        keys = ['DUNGEON ', 'NAVI ']
        for (cf, cfl, cd), kids in cells:
            keys.append('CELL ' + dict(fields(cd))[b'EDID'].rstrip(b'\x00').decode())
            keys += ['%s ' % tag.decode() for _, tag, _, _, _ in kids]
        words, unnamed = CONTENT.description_of(keys)
        self.assertEqual(unnamed, [])
        self.assertIn(b'dungeons', words)

    def test_the_description_with_every_row_fits_its_512(self):
        own = [w for _, whose, w in CONTENT.CONTENTS if whose == 'own' and w]
        theirs = [w for _, whose, w in CONTENT.CONTENTS if whose == 'bethesda']
        text = (CONTENT.DESCRIPTION_LEAD + ', '.join(own[:-1]) + ', and ' + own[-1] + '.'
                + CONTENT.DESCRIPTION_BETHESDA + '; '.join(theirs) + '.')
        self.assertLessEqual(len(text) + 1, CONTENT.DESCRIPTION_MOST)


REFS = importlib.util.spec_from_file_location('copyrefs', ROOT/'scripts/dev/Build-DungeonCopyRefs.py')
COPY_REFS = importlib.util.module_from_spec(REFS)
REFS.loader.exec_module(COPY_REFS)
CHEST = Entry(b'REFR', 0x206, sub(b'NAME', struct.pack('<I', 0x45)), (None, 0x101, 9, None, None))


class TheCopyMap(unittest.TestCase):
    """Where each copy has the actors and chests a built dungeon names (Patrick, 20 Dec 2026:
    the copies rebuilt on the built dungeons): dungeon_copies.ref_map numbers them as the
    copier does, and Build-DungeonCopyRefs.py checks each against the plugin."""

    def setUp(self):
        FILES['Skyrim.esm'].append(CHEST)
        FILES['Skyrim.esm'].append(Entry(b'CONT', 0x45, sub(b'EDID', b'TestChest\x00')))
        cells, _, _ = build()
        FILES[CONTENT.PLUGIN] = [Entry(tag, fid, data) for _, kids in cells for fid, tag, _, data, _ in kids]

    def tearDown(self):
        FILES['Skyrim.esm'][:] = [e for e in FILES['Skyrim.esm'] if e is not CHEST and e.fid != 0x45]
        FILES.pop(CONTENT.PLUGIN, None)

    def test_the_actors_and_containers_are_numbered_as_the_copier_numbers_them(self):
        got = [(t, m) for _, t, m in DC.ref_map(FakeLast, 'masters', MASTERS, 5, fid_of, table(), {})]
        # rooms 0, 1; the navmesh 2; the placed things 0x200, 0x201, 0x202, 0x205, 0x206 from 3
        self.assertEqual(got, [(2, {0x205: 0x5200006, 0x206: 0x5200007}), (3, {0x205: 0x5204006, 0x206: 0x5204007})])

    def test_a_door_or_a_plain_thing_is_left_out(self):
        for _, _, m in DC.ref_map(FakeLast, 'masters', MASTERS, 5, fid_of, table(), {}):
            self.assertFalse(set(m) & {0x200, 0x201, 0x202})

    def test_the_table_names_each_by_its_descriptor(self):
        got = COPY_REFS.build(FakeLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, table(), {})
        self.assertEqual(got, {'205:skyrim.esm': {'2': '200006:Thornswood-Content.esp', '3': '204006:Thornswood-Content.esp'},
                               '206:skyrim.esm': {'2': '200007:Thornswood-Content.esp', '3': '204007:Thornswood-Content.esp'}})

    def test_a_plugin_that_does_not_hold_the_copy_stops_it(self):
        FILES[CONTENT.PLUGIN] = [e for e in FILES[CONTENT.PLUGIN] if e.fid != 0x5204007]
        with self.assertRaisesRegex(ValueError, 'tier 3: 204007:Thornswood-Content.esp should be the copy of 206:Skyrim.esm'):
            COPY_REFS.build(FakeLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, table(), {})

    def test_it_is_a_step_of_the_content_chain(self):
        import json
        chain = json.loads((ROOT/'scripts/mods/content-tables.json').read_text(encoding='utf-8'))
        step = [s for s in chain['steps'] if s['tool'] == 'scripts/dev/Build-DungeonCopyRefs.py']
        self.assertEqual([s['writes'] for s in step], [['game/gamemode-tables/DUNGEON_COPY_REFS.json']])
        self.assertIn("table('DUNGEON_COPY_REFS')", (ROOT/'game/gamemode/dungeons.ts').read_text(encoding='utf-8'))


def population():
    sys.path.insert(0, str(ROOT/'scripts/dev'))
    spec = importlib.util.spec_from_file_location('tier_population', ROOT/'scripts/dev/Build-NpcPopulation.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules['tier_population'] = module
    spec.loader.exec_module(module)
    return module


class TheCatalogue(unittest.TestCase):
    """The NPC catalogue gives each room the table's tier and each copy a cap of its own."""

    @classmethod
    def setUpClass(cls):
        cls.pop = population()

    def test_every_room_has_the_tier_it_is_offered_at(self):
        rooms, copies = self.pop.dungeon_tier_rooms()
        real = DC.load()
        for place in real['places']:
            for c in place['cells']:
                self.assertEqual(rooms[c.lower()], place['tiers'][0])
            for tier, copy in (place.get('copies') or {}).items():
                for original, c in copy['cells'].items():
                    self.assertEqual(rooms[c.lower()], int(tier))
                    self.assertIn((original.lower(), c.lower()), copies)
        self.assertEqual(rooms['15268:skyrim.esm'], 1)             # Haemar's Shame
        self.assertEqual(rooms['83559:skyrim.esm'], 5)             # Labyrinthian
        self.assertIn(5, self.pop.TIERS)

    def test_each_copy_has_an_encounter_cap_of_its_own(self):
        rows = []
        for tier, cell in ((1, '15268:Skyrim.esm'), (2, '218000:Thornswood-Content.esp')):
            for i in range(self.pop.TIERS[tier]['cap']):
                rows.append({'ref': '%x:%s' % (0x100 + i, cell.split(':')[1]) if tier == 1 else '%x:%s' % (0x218100 + i, 'Thornswood-Content.esp'),
                             'keep': True, 'habitat': 'cave', 'role': 'enemy', 'species': 'vampire',
                             'location': '1918f:Skyrim.esm', 'cell': cell, 'tier': tier, 'dungeonTier': tier})
        self.pop.assign_caps(rows)
        self.assertTrue(all(r['keep'] for r in rows), 'a copy takes no share of its original\'s cap')
        self.assertEqual(len({r['populationBucket'] for r in rows}), 2)

    def test_an_authored_habitat_holds_in_the_copies(self):
        class Context(object):
            cells = {'1382e:Skyrim.esm': {}, '200000:Thornswood-Content.esp': {}, '15268:Skyrim.esm': {},
                     '218000:Thornswood-Content.esp': {}}
            habitat_annotations = {
                '1382e:Skyrim.esm': {'form': '1382e:Skyrim.esm', 'habitat': 'dungeon', 'location': '1382e:Skyrim.esm'},
                '15268:Skyrim.esm': {'form': '15268:Skyrim.esm', 'habitat': 'cave', 'location': '1918f:Skyrim.esm'}}
        self.pop.copy_habitat_annotations(Context, [('1382e:skyrim.esm', '200000:thornswood-content.esp'),
                                                    ('15268:skyrim.esm', '218000:thornswood-content.esp')])
        mine = Context.habitat_annotations['200000:Thornswood-Content.esp']
        self.assertEqual((mine['habitat'], mine['location']), ('dungeon', '200000:Thornswood-Content.esp'))
        cave = Context.habitat_annotations['218000:Thornswood-Content.esp']
        self.assertEqual((cave['habitat'], cave['location']), ('cave', '1918f:Skyrim.esm'))


if __name__ == '__main__':
    unittest.main()
