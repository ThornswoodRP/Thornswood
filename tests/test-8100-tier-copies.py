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
import subprocess
import sys
import tempfile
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
        if tag == b'CELL' and ctx is None:
            ctx = (None, None, None, False)  # an interior cell, as walk() has it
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

    def owner(self, fid):
        return (self.masters + [self.name])[fid >> 24]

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
    quest_gates = LAST.quest_gates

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

    def test_a_copy_off_its_slot_stops_it(self):
        t = table()
        t['places'][0]['copies']['3'] = {'first': '205000', 'cells': {'100:Skyrim.esm': '205000:Thornswood-Content.esp',
                                                                      '101:Skyrim.esm': '205001:Thornswood-Content.esp'}}
        with self.assertRaisesRegex(ValueError, 'not a copy slot'):
            DC.plan(t, fid_of, 5)

    def test_two_copies_on_one_slot_stop_it(self):
        t = table()
        t['places'][0]['copies']['3'] = dict(t['places'][0]['copies']['2'])
        with self.assertRaisesRegex(ValueError, 'already has'):
            DC.plan(t, fid_of, 5)

    def test_a_copy_whose_rooms_are_not_at_its_ids_stops_it(self):
        t = table()
        t['places'][0]['copies']['3']['cells']['101:Skyrim.esm'] = '204005:Thornswood-Content.esp'
        with self.assertRaisesRegex(ValueError, 'not to 204001'):
            DC.plan(t, fid_of, 5)

    def test_serpents_bluff_keeps_its_tier_2_copy_and_its_new_tiers_come_last(self):
        # #9587: the redoubt's tiers 3 and 4 came after every other copy was
        # made, so they take the next free slots, past every copy, and its
        # tier 2 copy keeps its id.
        real = DC.load()
        sb = [p for p in real['places'] if p['name'] == "Serpent's Bluff Redoubt"][0]
        self.assertEqual(sb['tiers'], [1, 2, 3, 4])
        self.assertEqual([sb['copies'][k]['first'] for k in ('2', '3', '4')], ['214000', '320000', '324000'])
        others = [int(c['first'], 16) for p in real['places'] if p is not sb for c in p['copies'].values()]
        self.assertNotIn(0x320000, others)
        self.assertNotIn(0x324000, others)
        # The room holds three Forsworn and its hagraven. A kind the tier lists
        # keeps its people, so the Forsworn give way to the designer's ghosts
        # and necromancers above tier 2; the hagraven stands as the boss.
        self.assertEqual(sb['enemies']['3'], ['ghost', 'warlock'])
        self.assertEqual(sb['enemies']['4'], ['warlock', 'ghost'])
        self.assertEqual({k: v['base'] for k, v in sb['bosses'].items()},
                         {'2': '23ab0:Skyrim.esm', '3': '23ab0:Skyrim.esm', '4': '23ab0:Skyrim.esm'})

    def test_dustmans_cairn_keeps_the_designers_tiers_and_its_legend_is_a_tier_5_copy(self):
        # #9587, Patrick's "Both" on the page, 23 Dec 2026: the designer's
        # tiers 1 to 3 stay, open to everybody, and the faction's Legend is the
        # tier 5 copy. Its tiers 2 and 3 take the two slots left free when the
        # place was a Legend only, and tier 5 the next past every copy, so no
        # copy already made moves.
        real = DC.load()
        dc = [p for p in real['places'] if p['name'] == "Dustman's Cairn"][0]
        self.assertEqual(dc['tiers'], [1, 2, 3, 5])
        self.assertEqual(dc['factions'], ['Companions', 'Silver Hand'])
        self.assertEqual([dc['copies'][k]['first'] for k in ('2', '3', '5')], ['258000', '25c000', '328000'])
        self.assertEqual(dc['copies']['5']['cells'], {'1528c:Skyrim.esm': '328000:Thornswood-Content.esp',
                                                      '2a03a:Skyrim.esm': '328001:Thornswood-Content.esp'})
        firsts = [int(c['first'], 16) for p in real['places'] for c in p['copies'].values()]
        self.assertEqual(len(firsts), len(set(firsts)))
        self.assertEqual(DC.end(real), max(firsts) + 0x4000)

    def test_a_tier_added_later_takes_the_next_free_slot_and_nothing_moves(self):
        # #9587: a tier added to a place after copies of later places were
        # made takes a slot past every copy, out of the table's order, and
        # the copies already made keep their ids.
        t = table()
        t['places'].insert(0, {'name': 'Early Cave', 'tiers': [1, 2, 3], 'cells': ['600:Skyrim.esm'],
                               'copies': {'2': {'first': '208000', 'cells': {'600:Skyrim.esm': '208000:Thornswood-Content.esp'}},
                                          '3': {'first': '20c000', 'cells': {'600:Skyrim.esm': '20c000:Thornswood-Content.esp'}}}})
        plan = DC.plan(t, fid_of, 5)
        self.assertEqual([(p['name'], tier, at) for p, tier, at, _, _ in plan],
                         [('Early Cave', 2, 0x208000), ('Early Cave', 3, 0x20c000),
                          ('Test Barrow', 2, 0x200000), ('Test Barrow', 3, 0x204000)])
        self.assertEqual(DC.end(t), 0x210000)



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

    def test_rooms_joined_only_through_the_outdoors_are_one_place(self):
        # #9587: Labyrinthian's rooms have no door between them. Each room the
        # table names brings the rooms its doors join, and all are copied.
        t = table(cells=('100:Skyrim.esm', '101:Skyrim.esm', '500:Skyrim.esm'))
        t['places'] = t['places'][:1]
        cells, _, _ = build(t)
        self.assertEqual(sorted(c[0] for c, _ in cells),
                         [0x5200000, 0x5200001, 0x5200002, 0x5204000, 0x5204001, 0x5204002])

    def test_a_group_the_table_names_only_part_of_stops_it(self):
        t = table(cells=('101:Skyrim.esm', '500:Skyrim.esm'))
        t['places'] = t['places'][:1]
        with self.assertRaisesRegex(ValueError, 'has the rooms 100, 101, 500'):
            build(t)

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


def npc(fid, edid):
    return Entry(b'NPC_', fid, sub(b'EDID', edid + b'\x00'))


def actor(fid, base, extra=b'', flags=0):
    return Entry(b'ACHR', fid, sub(b'NAME', struct.pack('<I', base)) + extra, (None, 0x100, 9, None, None), flags=flags)


def types(*fids):
    return sub(b'XLRT', struct.pack('<%dI' % len(fids), *fids))


# One room with a way in, the people of WHO STANDS IN A COPY (#8854) in it,
# and the actors the table names.
CAST_FILES = {
    'Skyrim.esm': [
        Entry(b'CELL', 0x100, cell(b'TestRoomA')),
        Entry(b'REFR', 0x202, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x300), (None, 0x100, 8, None, None)),
        Entry(b'REFR', 0x300, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x202, WAY_IN[0] + WAY_IN[1]),
              (WORLD, 0x900, 8, None, None)),
        npc(0x600, b'LvlDraugrAmbushMelee2HMale'), npc(0x601, b'EncSkeever'), npc(0x602, b'TreasCorpseDraugrMale'),
        npc(0x603, b'dunGeirmundSigdis'), npc(0x605, b'SomethingElse'),
        npc(0x610, b'EncSkeleton01Melee1H'), npc(0x611, b'EncSkeleton01AmbushMelee2H'),
        npc(0x620, b'LvlDraugrMelee1HMale'), npc(0x621, b'LvlDraugrAmbushMelee2HMale'),
        npc(0x630, b'LvlBanditMelee1H'), npc(0x640, b'LvlDraugrBossMale'), npc(0x641, b'LvlDraugrAmbushBossMale'),
        npc(0x642, b'LvlBanditBoss'),
        actor(0x700, 0x600),
        actor(0x701, 0x601),
        actor(0x702, 0x602),
        actor(0x703, 0x603, types(DC.BOSS_TYPE)),
        actor(0x704, 0x601),
        actor(0x705, 0x600, types(DC.BOSS_TYPE), flags=DC.INITIALLY_DISABLED),
        Entry(b'REFR', 0x710, sub(b'NAME', struct.pack('<I', 0x45)) + types(DC.BOSS_CHEST_TYPE) + sub(b'XSCL', b'\x00\x00\x80\x3f'),
              (None, 0x100, 9, None, None)),
        Entry(b'REFR', 0x711, sub(b'NAME', struct.pack('<I', 0x45)) + types(0x130FD), (None, 0x100, 9, None, None)),
    ],
    'Update.esm': [], 'Dawnguard.esm': [], 'HearthFires.esm': [], 'Dragonborn.esm': [],
}


class CastPlugin(FakePlugin):
    def __init__(self, path, name, index):
        FakePlugin.__init__(self, path, name, index)
        self.entries = CAST_FILES[name]


class CastLast(FakeLast):
    Plugin = CastPlugin


def cast_table():
    def base(*fids):
        return dict(zip(('melee1h', 'melee2h', 'missile', 'magic'), ['%x:Skyrim.esm' % f for f in fids]))
    skeleton = base(0x610, 0x610, 0x610, 0x610)
    skeleton['ambush'] = base(0x611, 0x611, 0x611, 0x611)
    draugr = base(0x620, 0x620, 0x620, 0x620)
    draugr['ambush'] = base(0x621, 0x621, 0x621, 0x621)
    return {
        'copyIds': {'first': '200000', 'step': '4000'},
        'enemies': {
            'people': '^TreasCorpse',
            'kinds': {'draugr': 'draugr|^dunGeirmundSigdis$', 'skeleton': 'skeleton', 'bandit': 'bandit', 'skeever': 'skeever'},
            'roles': {'missile': 'missile', 'magic': 'warlock', 'melee2h': '2h', 'ambush': 'ambush'},
            'bases': {'skeleton': dict(skeleton, word='skeletons'), 'draugr': dict(draugr, word='draugr'),
                      'bandit': dict(base(0x630, 0x630, 0x630, 0x630), word='bandits')},
            'endChestLock': {'1': 0, '2': 1, '3': 25, '4': 50, '5': 75},
        },
        'places': [{'name': 'Test Barrow', 'tiers': [1, 2, 3], 'cells': ['100:Skyrim.esm'],
                    'waysIn': {'300:Skyrim.esm': {'room': '100:Skyrim.esm', 'pos': list(WAY_IN[0]), 'rot': list(WAY_IN[1])}},
                    'copies': {'2': {'first': '200000', 'cells': {'100:Skyrim.esm': '200000:Thornswood-Content.esp'}},
                               '3': {'first': '204000', 'cells': {'100:Skyrim.esm': '204000:Thornswood-Content.esp'}}},
                    'enemies': {'1': ['skeleton'], '2': ['draugr', 'skeleton'], '3': ['draugr', 'skeleton', 'bandit']},
                    'bosses': {'2': {'word': 'a draugr lord', 'base': '640:Skyrim.esm', 'ambush': '641:Skyrim.esm'},
                               '3': {'word': 'a bandit leader', 'base': '642:Skyrim.esm'}}}]}


def cast_build(t=None):
    return DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, t or cast_table(), {})


class TheDoorsOfAnotherMaster(unittest.TestCase):
    """A door names the door it leads to through its own file's masters
    (#9587): Dragonborn.esm has Skyrim.esm and Update.esm alone, so its own
    records are 0x02 there, which is Dawnguard.esm in this plugin. The walk
    and the ways in read it in this plugin's numbering, like every other id."""

    class Plugin(FakePlugin):
        OWN = {'Dragonborn.esm': ['Skyrim.esm', 'Update.esm']}
        FILES = {
            'Skyrim.esm': [Entry(b'CELL', 0x100, cell(b'TestRoomA'))],
            'Update.esm': [],
            'Dawnguard.esm': [Entry(b'CELL', 0x700, cell(b'DawnguardRoom')),
                              Entry(b'REFR', 0x701, sub(b'NAME', struct.pack('<I', 0x31)), (None, 0x700, 9, None, None))],
            'HearthFires.esm': [],
            'Dragonborn.esm': [Entry(b'CELL', 0x2000600, cell(b'DragonbornRoom')),
                               Entry(b'REFR', 0x2000601, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x2000602),
                                     (None, 0x2000600, 9, None, None)),
                               Entry(b'REFR', 0x2000602, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x2000601),
                                     (None, 0x2000700, 9, None, None)),
                               Entry(b'CELL', 0x2000700, cell(b'DragonbornRoomB')),
                               Entry(b'REFR', 0x2000603, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x2000604),
                                     (WORLD, 0x900, 8, None, None)),
                               Entry(b'REFR', 0x2000604, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x2000603),
                                     (None, 0x2000600, 9, None, None))],
        }

        def __init__(self, path, name, index):
            self.name = name
            self.masters = self.OWN.get(name, MASTERS[:MASTERS.index(name)])
            self.entries = self.FILES[name]

    class Last(FakeLast):
        Renumber, copy_record = LAST.Renumber, LAST.copy_record

    def setUp(self):
        self.Last.Plugin = self.Plugin
        self.w = DC.Walked(self.Last, 'masters', MASTERS)

    def test_the_rooms_joined_by_its_doors_are_its_own(self):
        self.assertEqual(self.w.rooms(0x4000600), [0x4000600, 0x4000700])

    def test_a_door_that_starts_switched_off_joins_no_room(self):
        # Fellglow Keep's ring chamber (#9582). Seen from the other side its door is on, and joins.
        src, e, cell_fid, persistent = self.w.refs[0x4000601]
        off = Entry(e.tag, e.fid, e.data, e.ctx, flags=DC.INITIALLY_DISABLED)
        with mock.patch.dict(self.w.refs, {0x4000601: (src, off, cell_fid, persistent)}):
            self.assertEqual(self.w.rooms(0x4000600), [0x4000600])
            self.assertEqual(self.w.rooms(0x4000700), [0x4000600, 0x4000700])

    def test_its_way_in_is_its_own_door_and_another_masters_is_not(self):
        self.assertEqual(sorted(DC.ways_in(self.w, {0x4000600, 0x4000700})), [0x4000603])
        self.assertEqual(DC.ways_in(self.w, {0x2000700}), {})


class WhereAPlaceEnds(unittest.TestCase):
    """WHERE A PLACE ENDS (#10508): Test Barrow's door leads from room A into
    room B, which is a city's."""

    @staticmethod
    def table(**ends):
        t = table(('100:Skyrim.esm',))
        t['places'][0].update(ends)
        if ends:
            # The door out of the city is a way in like any other.
            t['places'][0]['waysIn']['201:Skyrim.esm'] = {'room': '100:Skyrim.esm', 'pos': [0, 0, 0], 'rot': [0, 0, 0]}
        return t

    def test_a_place_stops_at_the_door_to_a_room_it_names(self):
        cells, _, _ = build(self.table(endsAt={'101:Skyrim.esm': 'a city, which its door leads into'}))
        self.assertEqual(sorted(c[0] for c, _ in cells), [0x5200000, 0x5204000])
        out = [dict(fields(d))[b'XTEL'] for c, kids in cells for _, tag, _, d, _ in kids if b'XTEL' in dict(fields(d))]
        # The door to the city leads to the one city there is.
        self.assertIn(0x201, [struct.unpack_from('<I', b)[0] for b in out])

    def test_a_joined_room_no_table_names_still_stops_it(self):
        with self.assertRaisesRegex(ValueError, 'has the rooms'):
            build(self.table())

    def test_an_end_that_is_no_room_beside_it_stops_it(self):
        for room in ('500:Skyrim.esm', '100:Skyrim.esm'):
            with self.assertRaisesRegex(ValueError, 'no room beside its own'):
                build(self.table(endsAt={'101:Skyrim.esm': 'a city', room: 'nothing leads there'}))


class TheWorldspaceRoom(unittest.TestCase):
    """A WORLDSPACE ROOM (#9541): Labyrinthian's rooms are joined through the
    Chasm, a worldspace of its own, so each tier copies it whole: its WRLD
    record, its cells, their land, navmeshes and things, each door leading
    within the tier. A way out that leads into one tier's copy writes the door
    over where it stands, and a door the table opens is switched on with its
    lock and its enable parent taken off."""

    CHASM, OPEN_CELL, KEEP_CELL, SHARED, SHARED_CELL = 0x3D, 0x620, 0x621, 0x3E, 0x720

    class Plugin(FakePlugin):
        def __init__(self, path, name, index):
            FakePlugin.__init__(self, path, name, index)
            self.entries = TheWorldspaceRoom.FILES[name]

    class Last(FakeLast):
        pass

    FILES = None

    @classmethod
    def files(cls):
        door = sub(b'NAME', struct.pack('<I', 0x31))
        exterior = sub(b'EDID', b'TestChasmCell\x00') + sub(b'DATA', b'\x00\x00') + sub(b'XCLC', struct.pack('<iiI', 0, 0, 0))
        nv = struct.pack('<IIIhh', 12, DC.NVNM_MAGIC, cls.CHASM, 0, 0)
        nv += struct.pack('<I', 0) + struct.pack('<I', 0) + struct.pack('<I', 0)
        nv += struct.pack('<I', 1) + struct.pack('<HII', 3, 0, 0x611)
        nv += struct.pack('<I', 0) + struct.pack('<I', 0) + b'\x00' * 32
        info = struct.pack('<I', 0x640) + b'\x00' * 20 + struct.pack('<II', 0, 0)
        info += struct.pack('<I', 1) + struct.pack('<II', 0, 0x611)
        info += b'\x00' + b'\x00' * 4 + struct.pack('<Ihh', cls.CHASM, 0, 0)
        here = (cls.CHASM, cls.OPEN_CELL, 9, None, None)
        return {
            'Skyrim.esm': [
                Entry(b'CELL', 0x100, cell(b'TestRoomA')),
                Entry(b'CELL', 0x101, cell(b'TestRoomB')),
                Entry(b'WRLD', cls.CHASM, sub(b'EDID', b'TestChasm\x00')
                      + sub(b'RNAM', struct.pack('<hhI', 0, 0, 1) + struct.pack('<Ihh', 0x651, 0, 0))),
                Entry(b'CELL', cls.KEEP_CELL, sub(b'DATA', b'\x02\x00'), (cls.CHASM, None, None, True)),
                Entry(b'CELL', cls.OPEN_CELL, exterior, (cls.CHASM, (4, b'\x00' * 4), (5, b'\x00' * 4), False)),
                Entry(b'CELL', cls.SHARED_CELL, sub(b'DATA', b'\x02\x00'), (cls.SHARED, None, None, True)),
                Entry(b'REFR', 0x300, door + xtel(0x602, WAY_IN[0] + WAY_IN[1]), (WORLD, 0x900, 8, None, None)),
                Entry(b'REFR', 0x602, door + xtel(0x300), (None, 0x100, 9, None, None)),
                Entry(b'REFR', 0x600, sub(b'EDID', b'DoorToChasm\x00') + door + xtel(0x610), (None, 0x100, 9, None, None)),
                Entry(b'REFR', 0x610, door + xtel(0x600), here),
                Entry(b'REFR', 0x611, door + xtel(0x601), here),
                Entry(b'REFR', 0x601, door + xtel(0x611), (None, 0x101, 9, None, None)),
                Entry(b'REFR', 0x603, door + xtel(0x700), (None, 0x101, 9, None, None)),
                Entry(b'REFR', 0x700, door + xtel(0x603), (cls.SHARED, cls.SHARED_CELL, 8, None, None)),
                Entry(b'REFR', 0x651, sub(b'NAME', struct.pack('<I', 0x44)), (cls.CHASM, cls.KEEP_CELL, 8, None, None)),
                Entry(b'LAND', 0x630, sub(b'DATA', b'\x00' * 4), here),
                Entry(b'NAVM', 0x640, sub(b'NVNM', nv)),
            ],
            'Update.esm': [], 'Dawnguard.esm': [], 'HearthFires.esm': [],
            'Dragonborn.esm': [Entry(b'NAVI', 0x12FB4, sub(b'NVER', struct.pack('<I', 12)) + sub(b'NVMI', info)
                                     + sub(b'NVPP', struct.pack('<I', 0)))],
        }

    def table(self, cells=('100:Skyrim.esm', '101:Skyrim.esm', '3d:Skyrim.esm')):
        t = table(cells)
        t['places'] = t['places'][:1]
        t['places'][0]['waysOut'] = {'700:Skyrim.esm': {'room': '101:Skyrim.esm', 'tier': 3, 'why': 'a chamber only tier 3 reaches'}}
        return t

    def world_records(self, pairs):
        out = {}
        for tag, f in pairs:
            e = [e for e in self.FILES['Skyrim.esm'] if e.tag == tag and e.fid == f][0]
            ctx = None
            if tag == b'CELL':
                ctx = CONTENT.PERSISTENT_CELL if e.ctx[3] else (e.ctx[1], e.ctx[2], True)
            out[(tag, f)] = (0, e.data, 'Skyrim.esm', ctx)
        return out

    def build(self, t=None, added=None):
        TheWorldspaceRoom.FILES = self.files()
        self.Last.Plugin = self.Plugin
        self.worlds = []
        return DC.build(self.Last, 'masters', MASTERS, 5, fid_of, cell_records, t or self.table(), POLICY,
                        world_records=self.world_records, worlds_out=self.worlds, added=added)

    def copy(self, at):
        return [x for x in self.worlds if x[0] == 'copy' and x[1][0] == at][0]

    def test_each_tier_copies_the_worldspace_at_its_rooms_id(self):
        cells, _, _ = self.build()
        self.assertEqual(sorted(c[0] for c, _ in cells), [0x5200000, 0x5200001, 0x5204000, 0x5204001])
        _, (fid, _, data), wcells = self.copy(0x5200002)
        self.assertEqual(dict(fields(data))[b'EDID'], b'TestChasmTier2\x00')
        self.assertEqual([c[0][0] for c in wcells], [0x5200003, 0x5200004])
        self.assertEqual([c[1] for c in wcells], [((4, b'\x00' * 4), (5, b'\x00' * 4), True), CONTENT.PERSISTENT_CELL])

    def test_its_land_navmesh_and_things_are_the_copys_in_that_order(self):
        self.build()
        _, (_, _, wdata), wcells = self.copy(0x5200002)
        kids = dict((c[0][0], [(k[0], k[1]) for k in c[2]]) for c in wcells)
        # Rooms, the worldspace, its cells, land, navmeshes, then things.
        self.assertEqual(kids[0x5200003], [(0x5200005, b'LAND'), (0x5200006, b'NAVM'), (0x520000b, b'REFR'),
                                           (0x520000c, b'REFR')])
        self.assertEqual(kids[0x5200004], [(0x520000d, b'REFR')])
        rnam = dict(fields(wdata))[b'RNAM']
        self.assertEqual(struct.unpack_from('<I', rnam, 8)[0], 0x520000d)

    def test_a_rune_trap_is_left_out_and_nothing_else_moves(self):
        # #10157: a placed projectile (PGRE) in this plugin closes the game on
        # everybody. It stands first of the Chasm's things, so its empty id
        # shows that the others keep the ones they would have beside it.
        here = (self.CHASM, self.OPEN_CELL, 9, None, None)
        files = self.files()
        files['Skyrim.esm'].append(Entry(b'PGRE', 0x5ff, sub(b'NAME', struct.pack('<I', 0x44)) + sub(b'DATA', b'\x00' * 24), here))
        files['Skyrim.esm'].append(Entry(b'PHZD', 0x5fe, sub(b'NAME', struct.pack('<I', 0x44)) + sub(b'DATA', b'\x00' * 24), here))
        with mock.patch.object(TheWorldspaceRoom, 'files', lambda _: files):
            cells, _, _ = self.build()
            placed = [(k[0], k[1]) for _, kids in cells for k in kids]
            for x in self.worlds:
                if x[0] == 'copy':
                    placed += [(k[0], k[1]) for c in x[2] for k in c[2]]
            self.assertEqual({t for _, t in placed} & set(DC.PROJECTILES), set())
            got = dict(placed)
            self.assertEqual(got[0x5200007], b'PHZD')     # 0x5fe
            self.assertNotIn(0x5200008, got)              # 0x5ff, the rune's own id, empty
            self.assertEqual(got[0x5200009], b'REFR')     # 0x600
            files['Skyrim.esm'].append(Entry(b'REFR', 0x652, sub(b'NAME', struct.pack('<I', 0x44))
                                             + sub(b'XESP', struct.pack('<II', 0x5ff, 0)), here))
            with self.assertRaisesRegex(ValueError, 'names 5ff, a placed projectile'):
                self.build()

    def test_a_map_marker_is_left_out_and_nothing_else_moves(self):
        # #10508: Hag's End's mark stands in Deepwood Redoubt's vale.
        here = (self.CHASM, self.OPEN_CELL, 9, None, None)
        files = self.files()
        files['Skyrim.esm'].append(Entry(b'REFR', 0x5ff, sub(b'NAME', struct.pack('<I', 0x10)) + sub(b'XMRK', b''), here))
        with mock.patch.object(TheWorldspaceRoom, 'files', lambda _: files):
            cells, _, _ = self.build()
            got = [k[0] for _, kids in cells for k in kids]
            got += [k[0] for x in self.worlds if x[0] == 'copy' for c in x[2] for k in c[2]]
            self.assertNotIn(0x5200007, got)
            self.assertIn(0x5200008, got)
            files['Skyrim.esm'].append(Entry(b'REFR', 0x652, sub(b'NAME', struct.pack('<I', 0x44))
                                             + sub(b'XESP', struct.pack('<II', 0x5ff, 0)), here))
            with self.assertRaisesRegex(ValueError, 'names 5ff, a map marker'):
                self.build()

    def test_its_doors_lead_within_the_tier(self):
        cells, _, _ = self.build()
        _, _, wcells = self.copy(0x5204002)
        to = {}
        for c in wcells:
            for f, tag, _, data, _ in c[2]:
                if b'XTEL' in dict(fields(data)):
                    to[f] = struct.unpack_from('<I', dict(fields(data))[b'XTEL'])[0]
        for (c, _, _), kids in cells:
            for f, tag, _, data, _ in kids:
                if b'XTEL' in dict(fields(data)):
                    to[f] = struct.unpack_from('<I', dict(fields(data))[b'XTEL'])[0]
        self.assertEqual(to[0x520400b], 0x5204007)   # the Chasm's door into room A, to room A's door
        self.assertEqual(to[0x5204007], 0x520400b)
        self.assertEqual(to[0x520400c], 0x5204008)   # and into room B
        self.assertEqual(to[0x520400a], 0x700)       # the way to the shared chamber stays

    def test_its_navmesh_and_info_name_the_copied_worldspace_and_keep_the_grid(self):
        _, navi, _ = self.build()
        _, _, wcells = self.copy(0x5200002)
        nv = dict(fields([k for k in wcells[0][2] if k[1] == b'NAVM'][0][3]))[b'NVNM']
        self.assertEqual(struct.unpack_from('<Ihh', nv, 8), (0x5200002, 0, 0))
        info = [b for t, b in fields(navi[2]) if t == b'NVMI'][0]
        self.assertEqual(struct.unpack_from('<Ihh', info, len(info) - 8), (0x5200002, 0, 0))
        self.assertEqual(struct.unpack_from('<II', info, 36)[1], 0x520000c)

    def test_the_way_back_into_a_tier_leads_into_that_tiers_copy(self):
        self.build()
        overs = [x for x in self.worlds if x[0] == 'over']
        self.assertEqual([x[1:4] for x in overs], [(self.SHARED, self.SHARED_CELL, True)])
        (f, tag, _, data), = overs[0][4]
        self.assertEqual((f, struct.unpack_from('<I', dict(fields(data))[b'XTEL'])[0]), (0x700, 0x520400a))

    def test_a_thing_added_to_a_worldspace_room_stands_in_the_cell_of_its_ground(self):
        # #9579: in the copy's own cell in a higher tier, over Skyrim's in the lowest.
        t = self.table()
        t['enemies'] = cast_table()['enemies']
        t['places'][0]['enemies'] = {str(n): ['bandit'] for n in t['places'][0]['tiers']}
        row = {'key': 'test-1', 'room': '3d:Skyrim.esm', 'pos': [10.0, 20.0, 30.0], 'turn': 90.0,
               'tiers': list(t['places'][0]['tiers']), 'stands': 'melee1h'}
        added = {'places': {t['places'][0]['name']: {'things': [row]}}}
        files = self.files()
        files['Skyrim.esm'] += [Entry(b'NPC_', f, sub(b'EDID', name.encode() + b'\x00')) for f, name in NPCS_OF_CAST.items()]
        patch = mock.patch.object(TheWorldspaceRoom, 'files', lambda _: files)
        patch.start()
        self.addCleanup(patch.stop)
        self.build(t, added)
        first, second = t['places'][0]['tiers'][:2]
        mine = {n: DC.added_id(t['places'][0], row, n) for n in (first, second)}
        _, _, wcells = self.copy(0x5200002)
        self.assertIn((mine[second], b'ACHR'), [(k[0], k[1]) for c in wcells if c[0][0] == 0x5200003 for k in c[2]])
        self.assertIn((self.CHASM, self.OPEN_CELL, False, mine[first]),
                      [(x[1], x[2], x[3], k[0]) for x in self.worlds if x[0] == 'over' for k in x[4]])
        row['pos'] = [9000.0, 20.0, 30.0]
        with self.assertRaisesRegex(ValueError, 'nothing of the worldspace 3d lies at 9000, 20'):
            self.build(t, added)

    def test_the_place_must_name_the_worldspace_its_doors_join(self):
        with self.assertRaises(ValueError):
            self.build(self.table(cells=('100:Skyrim.esm', '101:Skyrim.esm')))

    def test_a_worldspace_room_with_nothing_to_write_it_stops(self):
        TheWorldspaceRoom.FILES = self.files()
        self.Last.Plugin = self.Plugin
        with self.assertRaises(ValueError):
            DC.build(self.Last, 'masters', MASTERS, 5, fid_of, cell_records, self.table(), POLICY)

    def test_the_writer_puts_the_copy_in_the_worldspace_group_and_it_reads_back(self):
        self.build()
        tree = [CONTENT.Grup(t + b'\x00' * 8 + CONTENT.GROUP_STAMP, []) for t in (b'CELL', b'WRLD')]
        CONTENT.put_world_copies(tree, CONTENT.world_copy_records(self.worlds), CONTENT.GROUP_STAMP)
        out = b''.join(k.bytes() for k in tree)
        back = CONTENT.parse(out, 0, len(out))
        self.assertEqual(CONTENT.orphan_groups(back), [])
        worlds = back[1]
        self.assertEqual([r.fid for r in worlds.kids if isinstance(r, CONTENT.Rec)], [0x5200002, 0x5204002])
        children = worlds.kids[1]
        self.assertEqual((CONTENT.group_type(children), CONTENT.group_id(children)), (1, 0x5200002))
        self.assertEqual(children.kids[0].fid, 0x5200004)   # the persistent cell first
        persistent = children.kids[1]
        self.assertEqual([CONTENT.group_type(g) for g in persistent.kids], [8])
        block = children.kids[2]
        self.assertEqual(CONTENT.group_type(block), 4)
        cell_kids = block.kids[0].kids[1]
        self.assertEqual([r.tag for r in cell_kids.kids[0].kids], [b'LAND', b'NAVM', b'REFR', b'REFR'])

    def test_a_door_the_table_opens_is_switched_on_with_no_lock_and_no_parent(self):
        t = table()
        t['places'][0]['opened'] = {'300:Skyrim.esm': 'the front door a quest keeps shut'}
        saved = FILES['Skyrim.esm'][:]
        try:
            i = [j for j, e in enumerate(FILES['Skyrim.esm']) if e.fid == 0x300][0]
            e = FILES['Skyrim.esm'][i]
            FILES['Skyrim.esm'][i] = Entry(b'REFR', 0x300, e.data + sub(b'XLOC', DC.SHUT) + sub(b'XESP', struct.pack('<II', 0x501, 1)),
                                           e.ctx, flags=DC.INITIALLY_DISABLED | 0x400)
            (w, c, persistent, kids), = DC.outside(FakeLast, 'masters', MASTERS, fid_of, t)
        finally:
            FILES['Skyrim.esm'][:] = saved
        (f, tag, flags, data), = kids
        self.assertEqual((w, c, f, flags), (WORLD, 0x900, 0x300, 0x400))
        self.assertEqual(data, e.data)

    def test_a_table_opening_what_is_no_door_stops_it(self):
        t = table()
        t['places'][0]['opened'] = {'501:Skyrim.esm': 'no door'}
        with self.assertRaises(ValueError):
            DC.outside(FakeLast, 'masters', MASTERS, fid_of, t)

    def test_labyrinthian_opens_its_front_door_and_leads_the_tribune_back_to_tier_5(self):
        lab = [p for p in DC.load()['places'] if p['name'] == 'Labyrinthian'][0]
        self.assertEqual(lab['cells'], ['83559:Skyrim.esm', '91872:Skyrim.esm', '1cdd9:Skyrim.esm'])
        self.assertEqual(list(lab['waysIn']), ['354cd:Skyrim.esm'])
        self.assertEqual(list(lab['opened']), ['354cd:Skyrim.esm'])
        self.assertEqual(lab['waysOut']['22794:Skyrim.esm']['tier'], 5)
        self.assertIn('f498c:Skyrim.esm', lab['takenOut'])


class WhatAPlaceIsGiven(unittest.TestCase):
    """WHAT A PLACE IS GIVEN (#10368): dungeon-added.json's enemies and chests."""

    ROWS = [
        {'key': 'test-end', 'room': '100:Skyrim.esm', 'pos': [1.0, 2.0, 3.0], 'turn': 90, 'tiers': [1, 2, 3],
         'chest': 'end', 'base': '45:Skyrim.esm'},
        {'key': 'test-boss', 'room': '100:Skyrim.esm', 'pos': [4.0, 2.0, 3.0], 'turn': 0, 'tiers': [2, 3], 'stands': 'boss'},
        {'key': 'test-enemy-1', 'room': '100:Skyrim.esm', 'pos': [5.0, 2.0, 3.0], 'turn': 0, 'tiers': [1, 2, 3], 'stands': 'melee1h'},
        {'key': 'test-enemy-2', 'room': '100:Skyrim.esm', 'pos': [6.0, 2.0, 3.0], 'turn': 0, 'tiers': [3], 'stands': 'missile'},
        {'key': 'test-enemy-3', 'room': '100:Skyrim.esm', 'pos': [7.0, 2.0, 3.0], 'turn': 0, 'tiers': [2, 3], 'stands': 'melee1h'},
    ]

    def built(self, rows=None, table=None, place='Test Barrow'):
        """{tier: {key: (tag, subrecords, whole)}} of the added things, read back by id."""
        added = {'places': {place: {'things': self.ROWS if rows is None else rows}}}
        cells, _, _ = DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, table or cast_table(), {}, added=added)
        ids = dict((f, name) for f, name in DC.added_claims(added))
        out = {}
        for (cfid, _, _), kids in cells:
            tier = {0x100: 1, 0x5200000: 2, 0x5204000: 3}[cfid]
            for fid, tag, _, data, _ in kids:
                if fid in ids:
                    key, _, at = ids[fid][len('dungeon '):].rpartition(' tier ')
                    self.assertEqual(int(at), tier)
                    out.setdefault(tier, {})[key] = (tag, dict(fields(data)))
        return out

    def base(self, got):
        return struct.unpack('<I', got[1][b'NAME'])[0]

    def test_each_stands_in_the_tiers_its_row_names_and_no_other(self):
        got = self.built()
        for tier in (1, 2, 3):
            self.assertEqual(sorted(got[tier]), sorted(r['key'] for r in self.ROWS if tier in r['tiers']))

    def test_an_enemy_takes_the_tiers_kinds_in_turn_as_its_role(self):
        got = self.built()
        self.assertEqual(self.base(got[1]['test-enemy-1']), 0x610)
        self.assertEqual((self.base(got[2]['test-enemy-1']), self.base(got[2]['test-enemy-3'])), (0x620, 0x620))
        self.assertEqual([self.base(got[3]['test-enemy-%d' % n]) for n in (1, 2, 3)], [0x620, 0x610, 0x630])

    def test_the_boss_is_the_tiers_boss_marked_as_its_rooms(self):
        got = self.built()
        for tier, base in ((2, 0x640), (3, 0x642)):
            tag, had = got[tier]['test-boss']
            self.assertEqual((tag, struct.unpack('<I', had[b'NAME'])[0], had[b'XLRT']), (b'ACHR', base, struct.pack('<I', DC.BOSS_TYPE)))

    def test_the_end_chest_is_marked_and_locked_at_its_tier(self):
        got = self.built()
        for tier, lock in ((1, None), (2, 1), (3, 25)):
            tag, had = got[tier]['test-end']
            self.assertEqual((tag, had[b'XLRT']), (b'REFR', struct.pack('<I', DC.BOSS_CHEST_TYPE)))
            self.assertEqual(had.get(b'XLOC', b'\0')[0] or None, lock)
            self.assertAlmostEqual(struct.unpack('<6f', had[b'DATA'])[5], 1.5707963, places=5)

    def test_a_row_taken_out_moves_no_other_id(self):
        short = {'places': {'Test Barrow': {'things': self.ROWS[1:]}}}
        whole = {'places': {'Test Barrow': {'things': self.ROWS}}}
        self.assertLess(set(DC.added_claims(short)), set(DC.added_claims(whole)))

    def test_a_tier_that_keeps_skyrims_people_takes_the_kinds_the_place_joins_to_it(self):
        t = cast_table()
        t['places'][0].update(tiers=[5], enemies={}, bosses={}, joins={'5': ['bandit']})
        t['places'][0].pop('copies')
        t['places'][0].pop('waysIn')
        rows = [dict(self.ROWS[2], tiers=[5])]
        added = {'places': {'Test Barrow': {'things': rows}}}
        cells, _, _ = DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, t, {}, added=added)
        kids = dict((f, dict(fields(d))) for _, ks in cells for f, tag, _, d, _ in ks if tag == b'ACHR')
        # Skyrim's own keep their bases, so only the added one is written.
        self.assertEqual([struct.unpack('<I', k[b'NAME'])[0] for k in kids.values()], [0x630])
        t['places'][0].pop('joins')
        with self.assertRaisesRegex(ValueError, 'gives no kinds'):
            DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, t, {}, added=added)

    def test_what_is_wrong_in_a_row_stops_it(self):
        enemy, end = self.ROWS[2], self.ROWS[0]
        for why, rows in (
                ('no place', None),
                ('twice', [enemy, enemy]),
                ('no key', [dict(enemy, key='')]),
                ('room', [dict(enemy, room='101:Skyrim.esm')]),
                ('tier', [dict(enemy, tiers=[4])]),
                ('no tier', [dict(enemy, tiers=[])]),
                ('role', [dict(enemy, stands='dancer')]),
                ('both', [dict(end, stands='melee1h')]),
                ('no base', [dict((k, v) for k, v in end.items() if k != 'base')]),
                ('nowhere', [dict(enemy, pos=[1.0, 2.0])]),
                ('no boss', [dict(self.ROWS[1], tiers=[1])])):
            with self.subTest(why):
                with self.assertRaises(ValueError):
                    self.built(rows, place='Test Barrow') if rows else self.built(place='Nowhere')

    def test_the_real_file_is_the_real_tables_and_every_id_is_free(self):
        table, added = DC.load(), DC.load_added()
        rows = DC.added_rows(table, added, fid_of)
        claims = DC.added_claims(added)
        self.assertEqual(len(claims), len(set(f for f, _ in claims)))
        places = dict((p['name'], p) for p in table['places'])
        for name, things in rows.items():
            place = places[name]
            for r in things:
                for tier in r['tiers']:
                    if r.get('stands') in ('boss', 'with'):
                        self.assertIn(str(tier), place.get('bosses') or {}, r['key'])
                    if r.get('stands') == 'with':
                        self.assertTrue(place['bosses'][str(tier)].get('with'), r['key'])
                    elif r.get('stands') not in (None, 'boss'):
                        self.assertTrue((place.get('enemies') or {}).get(str(tier)) or
                                        (place.get('joins') or {}).get(str(tier)), r['key'])

    def test_redbelly_mine_has_tier_1s_enemies_and_an_end_chest_in_both_tiers(self):
        # Skyrim put six spiders and one knapsack in it: three skeevers and one
        # chest were all Patrick met there on 24 Dec 2026.
        rows = DC.load_added()['places']['Redbelly Mine']['things']
        for tier, at_least in ((1, 7), (2, 12)):
            here = [r for r in rows if tier in r['tiers']]
            self.assertGreaterEqual(6 + sum('stands' in r for r in here), at_least)
            self.assertEqual(sum(r.get('chest') == 'end' for r in here), 1)
            self.assertGreaterEqual(sum('chest' in r for r in here), 3)
            self.assertEqual(sum(r.get('stands') == 'boss' for r in here), tier - 1)


class APlaceOfAnotherMasters(unittest.TestCase):
    """Dragonborn.esm calls its own records 02, which is Dawnguard.esm's number
    in this plugin (#9928, Kolbjorn Barrow, the first place of Dragonborn's).
    Everything written of such a place names the same records as the master's
    own does, in its lowest tier's rooms and in a copy's."""

    ROOM = 0x2000600

    class Plugin(TheDoorsOfAnotherMaster.Plugin):
        FILES = dict((m, []) for m in MASTERS)

    class Last(FakeLast):
        Renumber = LAST.Renumber
        copy_record = staticmethod(LAST.copy_record)
        vmad_write = staticmethod(LAST.vmad_write)
        vmad_objects = staticmethod(LAST.vmad_objects)

    def setUp(self):
        room = (None, self.ROOM, 9, None, None)
        self.Last.Plugin = self.Plugin
        self.Plugin.FILES = {
            'Skyrim.esm': [npc(0x640, b'LvlDraugrBossMale')],
            'Update.esm': [], 'HearthFires.esm': [],
            # What the wrong number would name: Dawnguard's record of the same object id.
            'Dawnguard.esm': [npc(0x2000650, b'DawnguardSkeletonBoss')],
            'Dragonborn.esm': [
                Entry(b'CELL', self.ROOM, cell(b'DragonbornRoom')),
                npc(0x2000650, b'DLC2AcolyteDraugr'),
                Entry(b'ACHR', 0x2000610, sub(b'NAME', struct.pack('<I', 0x2000650))
                      + sub(b'XLKR', struct.pack('<II', 0, 0x2000612)) + sub(b'XLCN', struct.pack('<I', 0x2000660))
                      + types(DC.BOSS_TYPE), room),
                Entry(b'REFR', 0x2000611, sub(b'NAME', struct.pack('<I', 0x2000651)) + types(DC.BOSS_CHEST_TYPE), room),
                Entry(b'REFR', 0x2000612, sub(b'NAME', struct.pack('<I', 0x31)) + sub(b'XRMR', struct.pack('<I', 1))
                      + sub(b'XLRM', struct.pack('<I', 0x2000611)) + sub(b'XPOD', struct.pack('<II', 0x2000611, 0x31))
                      + sub(b'XPRD', struct.pack('<f', 2)) + sub(b'XPPA', b'') + sub(b'PDTO', struct.pack('<II', 0, 0)), room),
            ],
        }

    def table(self, tiers=(4,)):
        t = cast_table()
        t['places'] = [{'name': 'Test Dig', 'tiers': list(tiers), 'cells': ['600:Dragonborn.esm'],
                        'copies': dict((str(n), {'first': '200000', 'cells': {'600:Dragonborn.esm': '200000:Thornswood-Content.esp'}})
                                       for n in tiers[1:]),
                        'bosses': {'4': {'word': 'a draugr lord', 'base': '640:Skyrim.esm'}}}]
        return t

    def build(self, tiers=(4,)):
        return DC.build(self.Last, 'masters', MASTERS, 5, fid_of,
                        lambda fids: dict(((b'CELL', f), (0, cell(b'DragonbornRoom'), 'Dragonborn.esm', None)) for f in fids),
                        self.table(tiers), {})[0]

    def test_its_named_boss_gets_the_tiers_and_every_id_is_dragonborns(self):
        (room, kids), = self.build()
        self.assertEqual(room[0], 0x4000600)
        got = dict((fid, dict(fields(d))) for fid, _, _, d, _ in kids)
        self.assertEqual(sorted(got), [0x4000610, 0x4000611])
        boss, chest = got[0x4000610], got[0x4000611]
        self.assertEqual(struct.unpack('<I', boss[b'NAME'])[0], 0x640)
        self.assertEqual(struct.unpack('<II', boss[b'XLKR']), (0, 0x4000612))
        self.assertEqual(struct.unpack('<I', boss[b'XLCN'])[0], 0x4000660)
        self.assertEqual(struct.unpack('<I', chest[b'NAME'])[0], 0x4000651)
        self.assertEqual(chest[b'XLOC'][0], 50)

    def test_a_copy_of_its_room_names_the_copys_things_and_dragonborns(self):
        got = dict((fid, dict(fields(d))) for room, kids in self.build((3, 4)) if room[0] == 0x5200000
                   for fid, _, _, d, _ in kids)
        self.assertEqual(sorted(got), [0x5200001, 0x5200002, 0x5200003])
        self.assertEqual(struct.unpack('<II', got[0x5200001][b'XLKR']), (0, 0x5200003))
        self.assertEqual(struct.unpack('<I', got[0x5200001][b'XLCN'])[0], 0x4000660)
        self.assertEqual(struct.unpack('<I', got[0x5200002][b'NAME'])[0], 0x4000651)
        self.assertEqual(struct.unpack('<I', got[0x5200003][b'XLRM'])[0], 0x5200002)
        self.assertEqual(struct.unpack('<II', got[0x5200003][b'XPOD']), (0x5200002, 0x31))

    def test_a_copy_of_its_navmesh_names_the_copys_door_and_room(self):
        # #10508: Dragonborn.esm's navmesh names its room and door as 02, and
        # an edge to a navmesh of Skyrim.esm's, which is not moved.
        info = sub(b'NVMI', nvmi(0x2000620, 0x2000611, self.ROOM))
        self.Plugin.FILES['Dragonborn.esm'] += [
            Entry(b'NAVM', 0x2000620, nvnm(self.ROOM, 0x2000611)),
            Entry(b'NAVI', 0x12FB4, sub(b'NVER', struct.pack('<I', 12)) + info + sub(b'NVPP', struct.pack('<I', 0)))]
        cells, navi, _ = DC.build(self.Last, 'masters', MASTERS, 5, fid_of,
                                  lambda fids: dict(((b'CELL', f), (0, cell(b'DragonbornRoom'), 'Dragonborn.esm', None))
                                                    for f in fids), self.table((3, 4)), {})
        mesh = [d for room, kids in cells for fid, tag, _, d, _ in kids if tag == b'NAVM']
        self.assertEqual(len(mesh), 1)
        b = dict(fields(mesh[0]))[b'NVNM']
        # The copy's room, the edge as it was, and the copy's chest: 0x5200001
        # is the navmesh, and the things come after it.
        want = dict(fields(nvnm(0x5200000, 0x5200003)))[b'NVNM']
        self.assertEqual(b, want)
        got = [b for t, b in fields(navi[2]) if t == b'NVMI']
        self.assertIn(nvmi(0x5200001, 0x5200003, 0x5200000), got)

    def test_kolbjorn_barrow_is_one_tier_4_place_with_a_draugr_lord(self):
        # #9928: its named dragon priest, whom Skyrim marks as the boss, is cut.
        row = [p for p in DC.load()['places'] if p['name'] == 'Kolbjorn Barrow'][0]
        self.assertEqual((row['tiers'], row['cells'], row['copies']), ([4], ['142ee:Dragonborn.esm'], {}))
        # One creature, not a list to draw from: the door's words name it.
        self.assertEqual(row['bosses']['4'], {'word': 'a dragon priest', 'base': '2025c:Skyrim.esm'})


class TheCast(unittest.TestCase):
    """WHO STANDS IN A COPY (#8854): the designer's Bleak Falls tables as the
    template, Patrick's answers A on the enemies, the bosses and the lock."""

    def setUp(self):
        cells, _, _ = cast_build()
        self.tiers, self.original = {}, None
        for (cfid, _, data), kids in cells:
            if cfid == 0x100:
                self.original = (data, dict((fid, (tag, flags, dict(fields(d)))) for fid, tag, flags, d, _ in kids))
                continue
            tier = 2 if cfid == 0x5200000 else 3
            self.tiers[tier] = dict((fid & 0xFFF, (tag, dict(fields(data)))) for fid, tag, _, data, _ in kids)

    def base(self, tier, original):
        # The copy's things go in form id order after the room: 0x202, then
        # the actors 0x700 to 0x705, then the chests 0x710 and 0x711.
        order = [0x202, 0x700, 0x701, 0x702, 0x703, 0x704, 0x705, 0x710, 0x711]
        at = 1 + order.index(original)
        return struct.unpack_from('<I', self.tiers[tier][at][1][b'NAME'])[0]

    def test_a_kind_the_tier_holds_keeps_its_base(self):
        self.assertEqual(self.base(2, 0x700), 0x600)
        self.assertEqual(self.base(3, 0x700), 0x600)

    def test_a_kind_it_does_not_hold_takes_the_tiers_kinds_in_turn_by_role(self):
        # The two skeevers: the first becomes the tier's first kind, the next
        # its second, each as its kind's one-handed fighter.
        self.assertEqual((self.base(2, 0x701), self.base(2, 0x704)), (0x620, 0x610))
        self.assertEqual((self.base(3, 0x701), self.base(3, 0x704)), (0x620, 0x610))

    def test_the_dead_stay_as_they_are(self):
        self.assertEqual(self.base(2, 0x702), 0x602)

    def test_the_boss_takes_the_tiers_boss_and_a_cut_named_boss_gets_a_stand_in(self):
        self.assertEqual(self.base(2, 0x703), 0x640)
        self.assertEqual(self.base(3, 0x703), 0x642)

    def test_a_boss_that_starts_switched_off_stays_as_it_is(self):
        self.assertEqual(self.base(2, 0x705), 0x600)
        self.assertEqual(self.base(3, 0x705), 0x600)

    def test_the_boss_chest_is_locked_at_the_tiers_level_with_no_key_after_its_types(self):
        for tier, level in ((2, 1), (3, 25)):
            chest = self.tiers[tier][8]
            self.assertEqual(chest[1][b'XLOC'], struct.pack('<B3xIB3x8x', level, 0, 0))
            self.assertEqual(len(chest[1][b'XLOC']), 20)
        cells, _, _ = cast_build()
        kids = [k for (c, _, _), ks in cells if c == 0x5200000 for k in ks]
        chest = [d for f, t, _, d, _ in kids if f & 0xFFF == 8][0]
        self.assertEqual([t for t, _ in fields(chest)], [b'NAME', b'XLRT', b'XLOC', b'XSCL'])

    def test_another_chest_is_not_locked(self):
        self.assertNotIn(b'XLOC', self.tiers[2][9][1])

    def test_the_place_as_skyrim_has_it_is_tier_1_and_holds_tier_1s_kind(self):
        # Its room is written over as it is, with only what tier 1 changes:
        # every fighter a skeleton, the one waiting in its coffin still
        # waiting, the boss too (tier 1 has none), the dead and the switched
        # off boss as they were, and no lock.
        data, kids = self.original
        self.assertEqual(data, cell(b'TestRoomA'))
        bases = dict((f, struct.unpack_from('<I', k[2][b'NAME'])[0]) for f, k in kids.items() if k[0] == b'ACHR')
        self.assertEqual(bases, {0x700: 0x611, 0x701: 0x610, 0x703: 0x610, 0x704: 0x610, 0x705: 0x611})
        self.assertNotIn(0x710, kids)
        self.assertEqual(kids[0x705][1], DC.INITIALLY_DISABLED)

    def test_a_tier_5_place_whose_boss_starts_off_gets_it_switched_on_as_its_boss(self):
        t = cast_table()
        t['places'][0].update(tiers=[5], enemies={}, bosses={'5': {'word': 'a draugr lord', 'base': '640:Skyrim.esm'}})
        t['places'][0].pop('copies')
        t['places'][0].pop('waysIn')
        saved = list(CAST_FILES['Skyrim.esm'])
        CAST_FILES['Skyrim.esm'][:] = [x for x in saved if x.fid != 0x703]
        try:
            cells, _, _ = DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, t, {})
        finally:
            CAST_FILES['Skyrim.esm'][:] = saved
        kids = dict((f, (tag, flags, dict(fields(d)))) for (c, _, _), ks in cells if c == 0x100 for f, tag, flags, d, _ in ks)
        self.assertEqual(sorted(kids), [0x705, 0x710])
        self.assertEqual(kids[0x705][1], 0)
        self.assertEqual(struct.unpack_from('<I', kids[0x705][2][b'NAME'])[0], 0x640)
        self.assertEqual(kids[0x710][2][b'XLOC'], struct.pack('<B3xIB3x8x', 75, 0, 0))

    def test_a_boss_off_by_its_enable_parent_is_switched_on_as_one_off_by_its_flag_is(self):
        # Dead Men's Respite's boss carries no flag of its own: it follows a
        # marker that starts off until a quest, so no tier had a boss standing.
        boss = [i for i, x in enumerate(CAST_FILES['Skyrim.esm']) if x.fid == 0x703][0]
        saved = list(CAST_FILES['Skyrim.esm'])

        def tier_2(parent_flags, how):
            CAST_FILES['Skyrim.esm'][:] = [x for x in saved if x.fid != 0x705]
            CAST_FILES['Skyrim.esm'][boss] = actor(0x703, 0x603, types(DC.BOSS_TYPE) +
                                                   sub(b'XESP', struct.pack('<II', 0x720, how)))
            CAST_FILES['Skyrim.esm'].append(Entry(b'REFR', 0x720, sub(b'NAME', struct.pack('<I', 0x32)),
                                                  (None, 0x100, 8, None, None), flags=parent_flags))
            try:
                cells, _, _ = cast_build()
            finally:
                CAST_FILES['Skyrim.esm'][:] = saved
            kids = [(flags, dict(fields(d))) for (c, _, _), ks in cells if c == 0x5200000
                    for _, tag, flags, d, _ in ks if tag == b'ACHR']
            return [k for k in kids if b'XLRT' in k[1]]
        for parent_flags, how, stood_up in ((DC.INITIALLY_DISABLED, 0, True), (0, 1, True),
                                            (0, 0, False), (DC.INITIALLY_DISABLED, 1, False)):
            with self.subTest(parent=parent_flags, opposite=how):
                (flags, got), = tier_2(parent_flags, how)
                self.assertEqual(flags & DC.INITIALLY_DISABLED, 0)
                self.assertEqual(b'XESP' not in got, stood_up)
                self.assertEqual(struct.unpack_from('<I', got[b'NAME'])[0], 0x640)

    def test_a_boss_skyrim_does_not_mark_is_marked_and_takes_the_tiers_boss_from_tier_2(self):
        # Kilkreath's Malkoran carries no Boss mark: bossRef names him.
        t = cast_table()
        t['places'][0]['bossRef'] = '701:Skyrim.esm'
        cells, _, _ = cast_build(t)
        got = {}
        for (c, _, _), ks in cells:
            for f, tag, _, d, _ in ks:
                if f & 0xFFF == (0x701 if c == 0x100 else 3):
                    got[c] = dict(fields(d))
        for c, boss in ((0x5200000, 0x640), (0x5204000, 0x642)):
            self.assertEqual(struct.unpack_from('<I', got[c][b'NAME'])[0], boss)
            self.assertEqual(got[c][b'XLRT'], struct.pack('<I', DC.BOSS_TYPE))
        # Tier 1 has no boss: he stands as a skeleton, unmarked.
        self.assertEqual(struct.unpack_from('<I', got[0x100][b'NAME'])[0], 0x610)
        self.assertNotIn(b'XLRT', got[0x100])

    def test_a_mark_goes_before_what_follows_it_and_beside_marks_already_there(self):
        pairs = [(b'NAME', b'1234'), (b'XESP', b'x' * 8), (b'DATA', b'd' * 24)]
        self.assertEqual([t for t, _ in DC.marked(pairs, DC.BOSS_TYPE)], [b'NAME', b'XLRT', b'XESP', b'DATA'])
        had = [(b'NAME', b'1234'), (b'XLRT', struct.pack('<I', 0x130FD)), (b'DATA', b'd' * 24)]
        self.assertEqual(dict(DC.marked(had, DC.BOSS_TYPE))[b'XLRT'], struct.pack('<2I', 0x130FD, DC.BOSS_TYPE))
        self.assertEqual(DC.marked(DC.marked(had, DC.BOSS_TYPE), DC.BOSS_TYPE), DC.marked(had, DC.BOSS_TYPE))

    def test_a_boss_ref_standing_in_no_room_of_the_place_stops_it(self):
        t = cast_table()
        t['places'][0]['bossRef'] = '202:Skyrim.esm'
        with self.assertRaises(ValueError):
            cast_build(t)

    def test_a_boss_stood_up_drops_its_switch_and_its_enable_parent_in_a_tier_with_a_boss(self):
        # Frostmere Crypt's last bandit stands only for a quest of Skyrim's
        # (#9587): bossUp stands him as the tier's boss, and tier 1 keeps him
        # as Skyrim has him.
        t = cast_table()
        t['places'][0].update(bossRef='705:Skyrim.esm', bossUp='only a quest switches it on')
        saved = list(CAST_FILES['Skyrim.esm'])
        at = [i for i, x in enumerate(saved) if x.fid == 0x705][0]
        CAST_FILES['Skyrim.esm'][at] = actor(0x705, 0x600, types(DC.BOSS_TYPE) + sub(b'XESP', struct.pack('<II', 0x701, 0)),
                                             flags=DC.INITIALLY_DISABLED)
        try:
            cells, _, _ = cast_build(t)
        finally:
            CAST_FILES['Skyrim.esm'][:] = saved
        got = {}
        for (c, _, _), ks in cells:
            for f, tag, flags, d, _ in ks:
                if f & 0xFFF == (0x705 if c == 0x100 else 7):
                    got[c] = (flags, dict(fields(d)))
        # He lay in wait in his coffin, so tier 2 stands its boss lying in wait.
        for c, boss in ((0x5200000, 0x641), (0x5204000, 0x642)):
            self.assertEqual(got[c][0] & DC.INITIALLY_DISABLED, 0)
            self.assertNotIn(b'XESP', got[c][1])
            self.assertEqual(struct.unpack_from('<I', got[c][1][b'NAME'])[0], boss)
        self.assertEqual(got[0x100][0], DC.INITIALLY_DISABLED)
        self.assertIn(b'XESP', got[0x100][1])

    def test_a_boss_chest_named_takes_its_base_and_mark_and_the_tiers_lock_in_a_tier_with_a_boss(self):
        t = cast_table()
        t['places'][0]['bossChest'] = {'ref': '711:Skyrim.esm', 'base': '46:Skyrim.esm', 'why': 'the end of the crypt'}
        cells, _, _ = cast_build(t)
        got = {}
        for (c, _, _), ks in cells:
            for f, tag, flags, d, _ in ks:
                if f & 0xFFF == (0x711 if c == 0x100 else 9):
                    got[c] = dict(fields(d))
        for c, level in ((0x5200000, 1), (0x5204000, 25)):
            self.assertEqual(struct.unpack_from('<I', got[c][b'NAME'])[0], 0x46)
            self.assertEqual(got[c][b'XLRT'], struct.pack('<2I', 0x130FD, DC.BOSS_CHEST_TYPE))
            self.assertEqual(got[c][b'XLOC'], struct.pack('<B3xIB3x8x', level, 0, 0))
        # Tier 1 has no boss: the chest is Skyrim's, not written over.
        self.assertNotIn(0x100, got)

    def test_an_end_chest_skyrim_calls_one_and_does_not_mark_has_no_lock_in_tier_1(self):
        # #10508: its lock is Skyrim's, and tier 1 has no boss to give it a mark.
        t = cast_table()
        t['places'][0]['bossChest'] = {'ref': '711:Skyrim.esm', 'base': '45:Skyrim.esm', 'why': 'the end of the crypt'}
        chest = Entry(b'REFR', 0x711, sub(b'NAME', struct.pack('<I', 0x45))
                      + sub(b'XLOC', struct.pack('<B3xIB3x8x', 75, 0, 0)), (None, 0x100, 9, None, None))
        files = [chest if e.fid == 0x711 else e for e in CAST_FILES['Skyrim.esm']]
        with mock.patch.dict(CAST_FILES, {'Skyrim.esm': files}):
            cells, _, _ = cast_build(t)
        got = [dict(fields(d)) for (c, _, _), ks in cells for f, _, _, d, _ in ks if (c, f) == (0x100, 0x711)]
        self.assertEqual([b'XLOC' in d for d in got], [False])

    def test_a_boss_that_is_not_the_places_loses_its_mark_in_every_tier(self):
        # #10508: Shadowgreen Cavern's five spriggans were five bosses.
        t = cast_table()
        t['places'][0]['bossRef'] = '701:Skyrim.esm'
        t['places'][0]['notBoss'] = {'703:Skyrim.esm': 'another one stands by the chest',
                                     '705:Skyrim.esm': 'only a quest switches it on'}
        cells, _, _ = cast_build(t)
        got = {}
        for (c, _, _), ks in cells:
            for f, tag, flags, d, _ in ks:
                if tag == b'ACHR':
                    got[c, f & 0xFFF] = (flags, dict(fields(d)))
        for c, base in ((0x100, 0x610), (0x5200000, 0x603), (0x5204000, 0x603)):
            flags, sigdis = got[c, 0x703 if c == 0x100 else 5]
            self.assertNotIn(b'XLRT', sigdis)
            self.assertEqual(struct.unpack_from('<I', sigdis[b'NAME'])[0], base)
            flags, off = got[c, 0x705 if c == 0x100 else 7]
            self.assertNotIn(b'XLRT', off)
            self.assertTrue(flags & DC.INITIALLY_DISABLED)

    def test_a_not_boss_named_wrong_stops_it(self):
        for change, why in (({'notBoss': {'701:Skyrim.esm': 'no boss of its'}}, 'no boss of Skyrim'),
                            ({'notBoss': {'703:Skyrim.esm': ''}}, 'does not say why'),
                            ({'notBoss': {'703:Skyrim.esm': 'x'}, 'bossRef': '703:Skyrim.esm'}, 'both as its boss')):
            t = cast_table()
            t['places'][0].update(change)
            with self.assertRaisesRegex(ValueError, why):
                cast_build(t)

    def test_a_mark_taken_off_leaves_the_others(self):
        mark = struct.pack('<I', DC.BOSS_TYPE)
        self.assertEqual(DC.unmarked([(b'NAME', b'1234'), (b'XLRT', mark)], DC.BOSS_TYPE), [(b'NAME', b'1234')])
        other = struct.pack('<I', 0x130FD)
        self.assertEqual(DC.unmarked([(b'XLRT', other + mark)], DC.BOSS_TYPE), [(b'XLRT', other)])

    def test_a_boss_chest_or_a_stood_up_boss_named_wrong_stops_it(self):
        for change in ({'bossChest': {'ref': '202:Skyrim.esm', 'base': '46:Skyrim.esm', 'why': 'x'}},
                       {'bossChest': {'ref': '711:Skyrim.esm', 'base': '46:Skyrim.esm'}},
                       {'bossUp': 'no bossRef beside it'}):
            t = cast_table()
            t['places'][0].update(change)
            with self.assertRaises(ValueError):
                cast_build(t)

    def test_tier_1_takes_skyrims_lock_off_its_end_chest(self):
        # The template's tier 1 wins by opening the final chest, no lockpick.
        saved = list(CAST_FILES['Skyrim.esm'])
        at = [i for i, x in enumerate(saved) if x.fid == 0x710][0]
        locked = struct.pack('<B3xIB3x8x', 75, 0, 0)
        CAST_FILES['Skyrim.esm'][at] = Entry(b'REFR', 0x710, sub(b'NAME', struct.pack('<I', 0x45)) + types(DC.BOSS_CHEST_TYPE)
                                             + sub(b'XLOC', locked), (None, 0x100, 9, None, None))
        try:
            cells, _, _ = cast_build()
        finally:
            CAST_FILES['Skyrim.esm'][:] = saved
        chests = dict((c, dict(fields(d))) for (c, _, _), ks in cells for f, _, _, d, _ in ks if f & 0xFFF in (0x710, 8))
        self.assertNotIn(b'XLOC', chests[0x100])
        self.assertEqual(chests[0x5200000][b'XLOC'], struct.pack('<B3xIB3x8x', 1, 0, 0))

    def test_a_lock_that_is_no_level_stops_it(self):
        t = cast_table()
        t['enemies']['endChestLock']['2'] = 101
        with self.assertRaises(ValueError):
            cast_build(t)

    def test_an_actor_no_pattern_names_stops_it(self):
        CAST_FILES['Skyrim.esm'].append(actor(0x706, 0x605))
        try:
            with self.assertRaises(ValueError) as e:
                cast_build()
            self.assertIn('SomethingElse', str(e.exception))
        finally:
            CAST_FILES['Skyrim.esm'].pop()

    def test_a_table_base_that_is_no_actor_stops_it(self):
        t = cast_table()
        t['places'][0]['bosses']['2']['base'] = '999:Skyrim.esm'
        with self.assertRaises(ValueError):
            cast_build(t)

    def test_a_tier_kind_the_table_has_no_bases_for_stops_it(self):
        t = cast_table()
        t['places'][0]['enemies']['2'] = ['draugr', 'skeever']
        with self.assertRaises(ValueError):
            cast_build(t)


class TheWorldspaceOneTierHasToItself(unittest.TestCase):
    """#9540: Morokei's chamber is a worldspace nobody below tier 5 gets into,
    so it is that tier's own, with its boss and its end chest written over
    where they stand."""
    HALL, HALL_CELL = 0x3E, 0x720
    IN = '%x:Skyrim.esm' % 0x730

    def build(self, change=None, more=()):
        here = (self.HALL, self.HALL_CELL, 8, None, None)
        door = sub(b'NAME', struct.pack('<I', 0x31))
        t = cast_table()
        place = t['places'][0]
        place['doorsFor'] = {self.IN: {'tiers': [3], 'why': 'only tier 3 reaches the hall'}}
        place['waysOut'] = {'731:Skyrim.esm': {'room': '100:Skyrim.esm', 'tier': 3, 'why': 'the way back'}}
        row = {'why': 'only tier 3 gets in', 'bossRef': '732:Skyrim.esm',
               'bossChest': {'ref': '733:Skyrim.esm', 'base': '45:Skyrim.esm', 'why': 'the chest behind it'}}
        place['copies']['3']['shared'] = {'3e:Skyrim.esm': row}
        if change:
            change(place, row)
        saved = list(CAST_FILES['Skyrim.esm'])
        CAST_FILES['Skyrim.esm'] += [
            Entry(b'WRLD', self.HALL, sub(b'EDID', b'TestHall\x00')),
            Entry(b'CELL', self.HALL_CELL, sub(b'DATA', b'\x02\x00'), (self.HALL, None, None, True)),
            Entry(b'REFR', 0x730, door + xtel(0x731), (None, 0x100, 9, None, None)),
            Entry(b'REFR', 0x731, door + xtel(0x730), here),
            Entry(b'ACHR', 0x732, sub(b'NAME', struct.pack('<I', 0x605)), here),
            Entry(b'REFR', 0x733, sub(b'NAME', struct.pack('<I', 0x45)), here),
            Entry(b'ACHR', 0x734, sub(b'NAME', struct.pack('<I', 0x601)), here)] + list(more)
        worlds = []
        try:
            cells, _, copies = DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, t, {},
                                        world_records=lambda pairs: {}, worlds_out=worlds)
        finally:
            CAST_FILES['Skyrim.esm'][:] = saved
        return cells, copies, worlds

    def test_its_boss_and_its_chest_are_written_over_and_nothing_of_it_is_copied(self):
        cells, copies, worlds = self.build()
        self.assertEqual({c for _, _, _, _, m in copies for c in m}, {0x100})
        over = {f: dict(fields(d)) for kind, world, c, persistent, kids in worlds for f, _, _, d in kids
                if (kind, world, c, persistent) == ('over', self.HALL, self.HALL_CELL, True)}
        self.assertEqual(sorted(over), [0x731, 0x732, 0x733])
        self.assertEqual(struct.unpack('<I', over[0x732][b'NAME'])[0], 0x642)
        self.assertEqual(over[0x732][b'XLRT'], struct.pack('<I', DC.BOSS_TYPE))
        self.assertEqual(over[0x733][b'XLRT'], struct.pack('<I', DC.BOSS_CHEST_TYPE))
        self.assertEqual(over[0x733][b'XLOC'], struct.pack('<B3xIB3x8x', 25, 0, 0))

    def test_a_way_in_for_anybody_else_stops_it(self):
        def two_tiers(place, row):
            place['doorsFor'][self.IN]['tiers'] = [2, 3]
        with self.assertRaisesRegex(ValueError, 'the door 730 leads into it for anybody'):
            self.build(two_tiers)
        outside = Entry(b'REFR', 0x740, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x731), (WORLD, 0x900, 8, None, None))
        with self.assertRaisesRegex(ValueError, 'the door 740 leads into it for anybody'):
            self.build(more=[outside])
        self.build(lambda place, row: place.update(lockedOutside={'740:Skyrim.esm': 'the back way in'}), [outside])

    def test_a_row_that_does_not_say_its_boss_its_chest_or_why_stops_it(self):
        for key in ('why', 'bossRef', 'bossChest'):
            with self.subTest(without=key), self.assertRaisesRegex(ValueError, 'without its why, bossRef and bossChest'):
                self.build(lambda place, row: row.pop(key))
        with self.assertRaisesRegex(ValueError, 'is no actor standing in it'):
            self.build(lambda place, row: row.update(bossRef='701:Skyrim.esm'))
        with self.assertRaisesRegex(ValueError, 'names no boss for that tier'):
            self.build(lambda place, row: place['bosses'].pop('3'))

    def test_morokeis_chamber_is_labyrinthians_tier_5(self):
        got = [(p['name'], t, w, row['bossRef'], row['bossChest']['ref']) for p, t, w, row in DC.shared_worlds(DC.load())]
        self.assertEqual(got, [('Labyrinthian', 5, '21edb:Skyrim.esm', '86cf4:Skyrim.esm', 'ca310:Skyrim.esm')])


class TheRealCast(unittest.TestCase):
    def test_every_tier_of_a_place_with_copies_says_who_stands_there(self):
        real = DC.load()
        e = real['enemies']
        for place in real['places']:
            if len(place['tiers']) < 2:
                continue
            for t in place['tiers']:
                kinds = place['enemies'][str(t)]
                self.assertTrue(kinds, '%s tier %d' % (place['name'], t))
                for k in kinds:
                    self.assertIn(k, e['bases'], '%s tier %d' % (place['name'], t))
                    self.assertIn(k, e['kinds'])
            # The template's tier 1 holds the weakest kind alone; a place the
            # designer listed (design) keeps the kinds the list gives it, and a
            # harder place starts at tier 3 (#10508).
            if not place.get('design') and place['tiers'][0] == 1:
                self.assertEqual(place['enemies']['1'], [place['enemies']['1'][0]], '%s tier 1 holds one kind' % place['name'])
            elif place.get('design'):
                self.assertRegex(place['design'], '#95(8[2-5])$', place['name'])
            for t, boss in (place.get('bosses') or {}).items():
                self.assertGreaterEqual(int(t), 2, place['name'])
                # "a draugr lord", or a named boss Skyrim gives the place.
                self.assertRegex(boss['word'], '^(an? |[A-Z][a-z]+( [A-Z][a-z]+)?$)')
            if place.get('bossRef'):
                self.assertTrue(place.get('bosses'), place['name'])

    def test_the_lock_rises_with_the_tier(self):
        lock = DC.load()['enemies']['endChestLock']
        self.assertEqual([lock[str(t)] for t in (1, 2, 3, 4, 5)], [0, 1, 25, 50, 75])


NPCS_OF_CAST = {f: 'EncDraugr%x' % f for f in (0x610, 0x611, 0x620, 0x621, 0x630, 0x640, 0x641, 0x642, 0x999)}


class ThePeopleOfItsOwn(unittest.TestCase):
    """PEOPLE OF ITS OWN (#9578): White River Watch's deserters, by the
    designer's list, and what the table says of a place beside them."""

    def setUp(self):
        self.doc = DC.load_people()
        self.made = {fid: (tag, pairs) for tag, fid, pairs in DC.people_records(lambda d: int(d.split(':')[0], 16))}
        self.place = [p for p in DC.load()['places'] if p['name'] == 'White River Watch'][0]

    def test_each_is_made_after_a_list_of_the_games_with_its_own_name_and_gear(self):
        for edid, row in self.doc['people'].items():
            tag, pairs = self.made[DC.content_ids.own_id(edid)]
            had = dict(pairs)
            self.assertEqual((tag, had[b'EDID'], had[b'FULL']), (b'NPC_', edid.encode() + b'\0', row['name'].encode() + b'\0'))
            flags = struct.unpack_from('<H', had[b'ACBS'], 18)[0]
            if 'face' in row:
                self.a_face_and_a_fighter(edid, row, pairs, flags)
            else:
                # A creature takes what it carries from what it is made after (#9579).
                creature = 'outfit' not in row
                self.assertEqual((flags & 0x0080, flags & 0x0100, flags & 0x0004), (0, 0x0100 if creature else 0, 0x0004), edid)
                self.assertEqual(had[b'TPLT'], struct.pack('<I', int(row['as'].split(':')[0], 16)))
                if creature:
                    self.assertFalse({b'COCT', b'CNTO', b'DOFT'} & set(had), edid)
                    continue
            self.assertEqual([struct.unpack('<Ii', b) for t, b in pairs if t == b'CNTO'],
                             [(int(d.split(':')[0], 16), n) for d, n in row.get('carries', [])])
            self.assertEqual(struct.unpack('<I', had.get(b'COCT', bytes(4)))[0], len(row.get('carries', [])))
            wears = row['outfit']
            self.assertEqual(struct.unpack('<I', had[b'DOFT'])[0],
                             DC.content_ids.own_id(wears) if wears in self.doc['outfits'] else int(wears.split(':')[0], 16))

    def a_face_and_a_fighter(self, edid, row, pairs, flags):
        # An Argonian who fights (#9577): the face gives the traits alone, and
        # everything a template would give is the person's own record's.
        had, fighter = dict(pairs), self.doc['fighters'][row['fighter']]
        self.assertEqual((flags, had[b'TPLT']), (0x0001, struct.pack('<I', int(row['face'].split(':')[0], 16))), edid)
        own = struct.unpack('<IhhHHHHHHhH', had[b'ACBS'])
        self.assertEqual((own[0] & 1, own[1], own[2], own[3], own[9]),
                         (int(bool(row.get('female'))), fighter['magicka'], fighter['stamina'], fighter['level'], fighter['health']), edid)
        self.assertEqual([struct.unpack('<Ib', b[:5]) for t, b in pairs if t == b'SNAM'],
                         [(int(d.split(':')[0], 16), 0) for d in fighter['factions']], edid)
        self.assertEqual([struct.unpack('<IB', b[:5]) for t, b in pairs if t == b'PRKR'],
                         [(int(d.split(':')[0], 16), 1) for d in fighter['perks']], edid)
        self.assertEqual((had[b'AIDT'].hex(), had[b'DNAM'].hex()), (fighter['ai'], fighter['skills']), edid)
        self.assertEqual(had[b'CNAM'], struct.pack('<I', int(fighter['class'].split(':')[0], 16)))

    def test_a_person_is_made_one_way_or_the_other(self):
        for extra in ({'face': '1:Skyrim.esm'}, {'fighter': 'traveler'}):
            doc = DC.load_people()
            doc['people']['ThornswoodDeserterLeader'].update(extra)
            with self.subTest(extra=extra), self.assertRaisesRegex(ValueError, 'made after one of Skyrim'):
                DC.people_records(lambda d: int(d.split(':')[0], 16), doc)

    def test_every_person_the_table_names_is_made_and_every_one_made_is_named(self):
        real = DC.load()
        named = set(b for k in real['enemies']['bases'].values() for b in k.values() if isinstance(b, str))
        for p in real['places']:
            for boss in (p.get('bosses') or {}).values():
                named |= {boss['base']} | {b['base'] for b in boss.get('with', [])}
        # The rest stand somewhere to give a quest (#9578).
        with open(os.path.join(os.path.dirname(DC.PEOPLE), 'quest-givers.json'), encoding='utf-8') as f:
            named |= {g['person'] for g in json.load(f)['givers'].values()}
        # Or in a world event, which names a person by its record (#9581).
        with open(os.path.join(os.path.dirname(DC.PEOPLE), 'world-events.json'), encoding='utf-8') as f:
            bases = {int(b.split(':')[0], 16) for e in json.load(f)['events'] for g in e['groups']
                     for b in g['bases'] if b.endswith(':Thornswood-Content.esp')}
        named |= {n for n in self.doc['people'] if DC.content_ids.own_id(n) & 0xffffff in bases}
        self.assertEqual({n for n in named if n.startswith('Thornswood')}, set(self.doc['people']))

    def test_an_outdoor_camp_skyrim_gave_no_chest_is_given_one(self):
        # #9587: the plugin places it by the id the camp's own chests name it by.
        rows = CONTENT.camp_chests()
        self.assertEqual(list(rows), ['camp chest evergreen-grove'])
        row = rows['camp chest evergreen-grove']
        self.assertEqual(row['ref'], '%x:Thornswood-Content.esp' % (DC.content_ids.own_id('camp chest evergreen-grove') & 0xFFFFFF))
        self.assertIn((CONTENT.local_fid(row['ref'], CONTENT.PLUGIN_MASTERS, CONTENT.PLUGIN), 'camp chest evergreen-grove'),
                      CONTENT.claimed_ids())
        doc = json.loads((ROOT / 'game/data/dungeon-camps.json').read_text(encoding='utf-8'))
        for camp in doc['camps']:
            camp['chests'] = {k: 'chest' for k in camp['chests']}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'camps.json'
            path.write_text(json.dumps(doc), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'not the end chest Evergreen Grove names'):
                CONTENT.camp_chests(str(path))

    def test_an_animal_of_our_own_is_dressed_by_its_records_id(self):
        # dressedAs is the base the server reads off its body (#9579).
        dressed = {e: r['dressedAs'] for e, r in self.doc['people'].items() if 'dressedAs' in r}
        self.assertEqual(dressed, {e: '%x:Thornswood-Content.esp' % (DC.content_ids.own_id(e) & 0xFFFFFF) for e in dressed})
        self.assertEqual(list(dressed), ['ThornswoodAlphaWolf'])

    def test_two_bosses_stand_beside_the_end_chest_and_tier_1_opens_without_them(self):
        things = DC.load_added()['places']['White River Watch']['things']
        self.assertEqual([r['tiers'] for r in things if r.get('stands') == 'boss'], [[2, 3], [2, 3]])
        self.assertEqual([len(self.place['bosses'][t]['with']) for t in ('2', '3')], [1, 1])
        self.assertNotIn('1', self.place['bosses'])
        self.assertEqual(self.place['endChestLock'], {'1': 1})

    def test_a_second_boss_row_takes_the_second_boss(self):
        t = cast_table()
        t['places'][0]['bosses']['3']['with'] = [{'base': '641:Skyrim.esm'}]
        cast = DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)
        self.assertEqual([cast.stands('boss', n, 'it') for n in (0, 1, 2)], [0x642, 0x641, 0x642])

    def test_whoever_stands_beside_skyrims_own_boss_is_the_rows_second(self):
        # #10508: the door of Halldir's Cairn says a wispmother and Halldir's
        # ghost lead tier 4. Skyrim placed the ghost, so nothing placed her.
        t = cast_table()
        t['places'][0]['bosses']['3']['with'] = [{'base': '641:Skyrim.esm'}]
        cast = DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)
        row = {'key': 'with-1', 'room': '100:Skyrim.esm', 'pos': [1.0, 2.0, 3.0], 'turn': 0, 'tiers': [3], 'stands': 'with'}
        with mock.patch.object(DC, 'added_id', lambda *a: 0x5000001):
            (_, _, _, _, data), = DC.added_things(t['places'][0], [row], 3, cast, fid_of)
        self.assertIn(b'NAME' + struct.pack('<HI', 4, 0x641), data)
        self.assertIn(struct.pack('<I', DC.BOSS_TYPE), data)
        places = DC.load_added()['places']
        for place in DC.load()['places']:
            for tier, boss in (place.get('bosses') or {}).items():
                rows = [r for r in places.get(place['name'], {}).get('things', []) if int(tier) in r['tiers']]
                ours, beside = (sum(r.get('stands') == k for r in rows) for k in ('boss', 'with'))
                with self.subTest(place=place['name'], tier=tier):
                    self.assertEqual(ours or 1 + beside, 1 + len(boss.get('with', [])))

    def test_an_actor_a_place_keeps_is_in_no_tier_swapped(self):
        t = cast_table()
        t['places'][0]['stays'] = {'777:Skyrim.esm': 'a wolf'}
        cast = DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)
        pairs = [(b'NAME', struct.pack('<I', 0x999))]
        self.assertEqual(cast.adjust(b'ACHR', 0, pairs, 'it', fid=0x777), (pairs, 0))
        # A second boss chest of Skyrim's is a plain chest in every tier (#9579).
        t['places'][0]['plainChests'] = {'778:Skyrim.esm': {'base': '3ac21:Skyrim.esm', 'why': 'one end chest'}}
        cast = DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)
        self.assertEqual(cast.adjust(b'REFR', 0, pairs, 'it', fid=0x778), ([(b'NAME', struct.pack('<I', 0x3ac21))], 0))
        t['places'][0]['plainChests']['778:Skyrim.esm'].pop('why')
        with self.assertRaisesRegex(ValueError, 'plain chest without'):
            DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)
        del t['places'][0]['plainChests']
        t['places'][0]['stays'] = {'777:Skyrim.esm': ''}
        with self.assertRaisesRegex(ValueError, 'does not say why'):
            DC.Cast(t, t['places'][0], 3, NPCS_OF_CAST, fid_of)


# Kilkreath's shape (#8635): a second set of rooms (0x102, the Temple) joined to
# the first by no door of its own, entered from the world door 0x302, a cell of
# the same location no door leads into (0x103), and the end chest 0x303
# standing outdoors with a lock and a key of its own.
TEMPLE_IN = ([5.0, 6.0, 7.0], [0.0, 0.0, 3.0])
CHEST_SPOT = ([13190.0, 2330.0, 896.0], [0.0, 0.0, 3.1415927410125732])
HERE = sub(b'XLCN', struct.pack('<I', 0x60))
TWO_SETS = dict(FILES, **{'Skyrim.esm': FILES['Skyrim.esm'] + [
    Entry(b'CELL', 0x102, cell(b'TestTemple') + HERE),
    Entry(b'CELL', 0x103, cell(b'TestMaze') + HERE),
    Entry(b'REFR', 0x207, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x302), (None, 0x102, 8, None, None)),
    Entry(b'REFR', 0x208, sub(b'NAME', struct.pack('<I', 0x44)), (None, 0x103, 9, None, None)),
    Entry(b'REFR', 0x302, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x207, TEMPLE_IN[0] + TEMPLE_IN[1]),
          (WORLD, 0x900, 8, None, None)),
    Entry(b'REFR', 0x303, sub(b'NAME', struct.pack('<I', 0x45)) + sub(b'XLOC', struct.pack('<B3xIB3x8x', 75, 0x99, 0))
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
    t['places'] = t['places'][:1]
    t['enemies'] = dict(cast_table()['enemies'], bases={})
    place = t['places'][0]
    place['location'] = '60:Skyrim.esm'
    place['waysIn']['302:Skyrim.esm'] = {'room': '102:Skyrim.esm', 'pos': list(TEMPLE_IN[0]), 'rot': list(TEMPLE_IN[1])}
    place['endChest'] = {'ref': '303:Skyrim.esm', 'room': '101:Skyrim.esm', 'pos': list(CHEST_SPOT[0]),
                         'rot': list(CHEST_SPOT[1]), 'why': 'it stands outdoors'}
    return t


def build_two_sets(t=None):
    def records(fids):
        return dict(((b'CELL', e.fid), (0, e.data, 'Skyrim.esm', None))
                    for e in TWO_SETS['Skyrim.esm'] if e.tag == b'CELL' and e.fid in fids)
    # No kinds, so nobody's base changes: the actor here names no base of the masters.
    return DC.build(TwoSetsLast, 'masters', MASTERS, 5, fid_of, records, t or two_sets_table(), {})


class KilkreathsShape(unittest.TestCase):
    """A place of two sets of rooms, each with its way in, and its end chest
    outdoors (THE END CHEST OUTDOORS, #8635)."""

    @classmethod
    def setUpClass(cls):
        TWO_SETS['Skyrim.esm'].append(npc(0x77, b'EncSkeever'))

    @classmethod
    def tearDownClass(cls):
        TWO_SETS['Skyrim.esm'].pop()

    def setUp(self):
        self.by = dict((c[0], kids) for c, kids in build_two_sets()[0])

    def test_both_sets_of_rooms_are_copied(self):
        self.assertEqual(sorted(self.by), [0x5200000, 0x5200001, 0x5200002, 0x5204000, 0x5204001, 0x5204002])
        temple = dict((fid, d) for fid, _, _, d, _ in self.by[0x5200002])
        self.assertEqual(struct.unpack_from('<I', dict(fields(temple[0x5200008]))[b'XTEL'])[0], 0x302)

    def test_each_copy_holds_its_own_end_chest_with_its_tiers_lock(self):
        for room, chest, lock in ((0x5200001, 0x5200009, 1), (0x5204001, 0x5204009, 25)):
            kids = dict((fid, (tag, d, p)) for fid, tag, _, d, p in self.by[room])
            tag, data, persistent = kids[chest]
            got = dict(fields(data))
            self.assertEqual((tag, persistent), (b'REFR', False))
            self.assertEqual([t for t, _ in fields(data)], [b'NAME', b'XLRT', b'XLOC', b'DATA'])
            self.assertEqual(got[b'DATA'], struct.pack('<6f', *(CHEST_SPOT[0] + CHEST_SPOT[1])))
            self.assertEqual(struct.unpack('<I', got[b'NAME'])[0], 0x45)
            self.assertEqual(struct.unpack('<I', got[b'XLRT'])[0], DC.BOSS_CHEST_TYPE)
            self.assertEqual(got[b'XLOC'], struct.pack('<B3xIB3x8x', lock, 0, 0))

    def test_the_one_outdoors_gets_the_lowest_tiers_lock_where_it_stands(self):
        def lock(first):
            t = two_sets_table()
            t['places'][0]['tiers'] = [first] + [n for n in (4, 5)]
            (w, c, persistent, ((f, tag, flags, data),)), = DC.outside(TwoSetsLast, 'masters', MASTERS, fid_of, t)
            self.assertEqual((w, c, persistent, f, tag, flags), (WORLD, 0x900, False, 0x303, b'REFR', 0))
            return fields(data)
        spot = (b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0.25))
        base = (b'NAME', struct.pack('<I', 0x45))
        self.assertEqual(lock(1), [base, spot])
        self.assertEqual(lock(3), [base, (b'XLOC', struct.pack('<B3xIB3x8x', 25, 0, 0)), spot])

    def test_the_copy_map_names_each_copys_end_chest(self):
        # dungeons.ts finds a copy's end chest by the original's id, like every chest it names.
        TWO_SETS['Skyrim.esm'].append(Entry(b'CONT', 0x45, sub(b'EDID', b'TestChestBoss\x00')))
        try:
            got = DC.ref_map(TwoSetsLast, 'masters', MASTERS, 5, fid_of, two_sets_table(), {})
        finally:
            TWO_SETS['Skyrim.esm'].pop()
        self.assertEqual([(t, m.get(0x303), w[m[0x303]]) for _, t, m, w in got],
                         [(2, 0x5200009, (b'REFR', 0x45)), (3, 0x5204009, (b'REFR', 0x45))])

    def test_a_set_of_rooms_left_out_stops_it(self):
        t = two_sets_table()
        place = t['places'][0]
        place['cells'] = place['cells'][:2]
        for copy in place['copies'].values():
            copy['cells'] = dict(list(copy['cells'].items())[:2])
        del place['waysIn']['302:Skyrim.esm']
        with self.assertRaisesRegex(ValueError, 'has the rooms 100, 101, 102, and'):
            build_two_sets(t)

    def test_a_cell_only_a_switched_off_door_leads_into_is_no_room(self):
        # Fellglow Keep's ring chamber (#9582): of its location, with a door of
        # its own that is on, and nobody gets in to take it.
        def rooms(flags):
            more = [Entry(b'REFR', 0x209, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x20a), (None, 0x103, 8, None, None)),
                    Entry(b'REFR', 0x20a, sub(b'NAME', struct.pack('<I', 0x31)) + xtel(0x209), (None, 0x102, 8, None, None), flags=flags)]
            with mock.patch.dict(TWO_SETS, {'Skyrim.esm': TWO_SETS['Skyrim.esm'] + more}):
                return DC.Walked(TwoSetsLast, 'masters', MASTERS).rooms_of(0x60)
        self.assertNotIn(0x103, rooms(DC.INITIALLY_DISABLED))
        self.assertIn(0x103, rooms(0))

    def test_a_room_of_its_location_that_another_place_names_is_that_places(self):
        # Bronze Water Cave's second room is of Irkngthand's location, and
        # Labyrinthian stands at Lost Valkygg's.
        t = two_sets_table()
        place = t['places'][0]
        other = dict(name='Next Door', location='60:Skyrim.esm', tiers=[1], cells=place['cells'][2:], waysIn={}, copies={})
        place['cells'] = place['cells'][:2]
        for copy in place['copies'].values():
            copy['cells'] = dict(list(copy['cells'].items())[:2])
        del place['waysIn']['302:Skyrim.esm']
        with self.assertRaisesRegex(ValueError, 'has the rooms 100, 101, 102, and'):
            build_two_sets(t)
        t['places'].append(other)
        self.assertEqual(sorted(c[0] for c, _ in build_two_sets(t)[0]), [0x5200000, 0x5200001, 0x5204000, 0x5204001])

    def test_the_second_set_needs_its_way_in(self):
        t = two_sets_table()
        del t['places'][0]['waysIn']['302:Skyrim.esm']
        with self.assertRaisesRegex(ValueError, 'ways in 300, 302'):
            build_two_sets(t)

    def test_an_end_chest_the_place_cannot_hold_stops_it(self):
        for key, value, says in (('room', '500:Skyrim.esm', 'not one of its rooms'),
                                 ('ref', '201:Skyrim.esm', 'stands in its rooms'),
                                 ('ref', '999:Skyrim.esm', 'not a placed thing'), ('why', '', 'does not say why')):
            t = two_sets_table()
            t['places'][0]['endChest'][key] = value
            with self.assertRaisesRegex(ValueError, says):
                build_two_sets(t)

    def test_the_plugins_harnesses_hold_the_one_outdoors_to_its_lock(self):
        script = '\n'.join([
            'const p = require("./tests/dungeon-tier-placements.js");',
            'const t = p.placements(".", d => parseInt(d, 16));',
            'const chest = {fid: 0xf8b48, flags: 0, groups: [[0x92a1, 9]]};',
            'const wrong = lock => t.wrongOutside([chest], () => lock).includes(0xf8b48);',
            'console.log(JSON.stringify([t.declares(chest), wrong(undefined), wrong(p.SHUT)]))',
        ])
        said = subprocess.run(['node', '-e', script],
            cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(said), [True, False, True])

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


class TheThingsOutside(unittest.TestCase):
    """THINGS OUTSIDE ITS ROOMS: Labyrinthian's tier 5 takes the ward before
    Morokei's chamber out of the world (Patrick's answer A, 13 Dec 2026)."""

    def taken(self, **out):
        t = table()
        t['places'][0]['takenOut'] = out
        return DC.outside(FakeLast, 'masters', MASTERS, fid_of, t)

    def test_a_thing_outside_is_its_record_switched_off_in_its_worlds_cell(self):
        got = self.taken(**{'300:Skyrim.esm': 'a ward a quest would drop'})
        data = [e.data for e in FILES['Skyrim.esm'] if e.fid == 0x300][0]
        self.assertEqual(got, [(WORLD, 0x900, True, [(0x300, b'REFR', DC.INITIALLY_DISABLED, data)])])

    def test_none_taken_out_is_nothing(self):
        self.assertEqual(DC.outside(FakeLast, 'masters', MASTERS, fid_of, table()), [])

    def test_a_thing_in_a_room_stops_it(self):
        with self.assertRaises(ValueError):
            self.taken(**{'200:Skyrim.esm': 'a room is its tier\'s'})

    def test_a_thing_no_master_places_stops_it(self):
        with self.assertRaises(ValueError):
            self.taken(**{'999:Skyrim.esm': 'gone'})

    def test_a_thing_taken_out_with_no_why_stops_it(self):
        with self.assertRaises(ValueError):
            self.taken(**{'300:Skyrim.esm': ''})

    def test_it_reads_back_in_its_worlds_persistent_cell(self):
        (w, c, persistent, kids), = self.taken(**{'300:Skyrim.esm': 'a ward a quest would drop'})
        tree = [CONTENT.Grup(t + b'\x00' * 8 + CONTENT.GROUP_STAMP, []) for t in (b'CELL', b'WRLD')]
        CONTENT.put_world(tree, CONTENT.Rec(b'WRLD', 0, w, CONTENT.FORM_TAIL, sub(b'EDID', b'TestWorld\x00')),
                          CONTENT.GROUP_STAMP)
        CONTENT.put_cell(tree, CONTENT.Rec(b'CELL', 0x400, c, CONTENT.FORM_TAIL, sub(b'DATA', b'\x02\x00')),
                         CONTENT.PERSISTENT_CELL, w, CONTENT.GROUP_STAMP)
        for f, tag, flags, data in kids:
            CONTENT.put_placement(tree, CONTENT.Rec(tag, flags, f, CONTENT.FORM_TAIL, data), c, CONTENT.GROUP_STAMP,
                                  persistent)
        out = b''.join(k.bytes() for k in tree)
        back = CONTENT.parse(out, 0, len(out))
        self.assertEqual(CONTENT.orphan_groups(back), [])
        world = back[1]
        self.assertEqual([r.fid for r in world.kids if isinstance(r, CONTENT.Rec)], [WORLD])
        children = world.kids[1]
        self.assertEqual((CONTENT.group_type(children), CONTENT.group_id(children)), (1, WORLD))
        self.assertEqual(children.kids[0].fid, 0x900)
        cell_kids = children.kids[1]
        self.assertEqual((CONTENT.group_type(cell_kids), CONTENT.group_id(cell_kids)), (6, 0x900))
        self.assertEqual([CONTENT.group_type(g) for g in cell_kids.kids], [8])
        ref = cell_kids.kids[0].kids[0]
        self.assertEqual((ref.fid, ref.flags & DC.INITIALLY_DISABLED), (0x300, DC.INITIALLY_DISABLED))

    def test_the_build_holds_it_beside_the_stations(self):
        (w, c, persistent, kids), = self.taken(**{'300:Skyrim.esm': 'a ward a quest would drop'})
        f, tag, flags, data = kids[0]
        ward = CONTENT.Rec(tag, flags, f, CONTENT.FORM_TAIL, data)
        station = CONTENT.Rec(b'REFR', 0, 0x5018000, CONTENT.FORM_TAIL, sub(b'NAME', struct.pack('<I', 0x44)))
        tree = [CONTENT.Grup(t + b'\x00' * 8 + CONTENT.GROUP_STAMP, []) for t in (b'CELL', b'WRLD')]
        CONTENT.put_world(tree, CONTENT.Rec(b'WRLD', 0, w, CONTENT.FORM_TAIL, sub(b'EDID', b'TestWorld\x00')),
                          CONTENT.GROUP_STAMP)
        CONTENT.put_cell(tree, CONTENT.Rec(b'CELL', 0x400, c, CONTENT.FORM_TAIL, sub(b'DATA', b'\x02\x00')),
                         CONTENT.PERSISTENT_CELL, w, CONTENT.GROUP_STAMP)
        CONTENT.put_placement(tree, ward, c, CONTENT.GROUP_STAMP, persistent)
        CONTENT.put_placement(tree, station, c, CONTENT.GROUP_STAMP)
        due = {ward.fid: (ward, c), station.fid: (station, c)}
        self.assertEqual(CONTENT.misplaced(tree, set(), due), [])
        # One nobody asked for, one that is missing, one in another cell and
        # a ward still switched on are each a line of their own.
        self.assertEqual(len(CONTENT.misplaced(tree, set(), {station.fid: (station, c)})), 1)
        self.assertEqual(len(CONTENT.misplaced(tree, set(), {**due, 0x301: (ward, c)})), 1)
        self.assertEqual(len(CONTENT.misplaced(tree, set(), {**due, station.fid: (station, 0x100)})), 1)
        on = CONTENT.Rec(tag, 0, f, CONTENT.FORM_TAIL, data)
        self.assertEqual(len(CONTENT.misplaced(tree, set(), {**due, ward.fid: (on, c)})), 1)
        # A tier's own rooms are held record by record, not here.
        self.assertEqual(CONTENT.misplaced(tree, {c}, {}), [])

    def test_a_station_stands_in_a_room_a_tier_writes_over(self):
        # #10508: Druadach Redoubt's altar stands in the room its lowest tier
        # writes over. The station joins the room's own things in it.
        tree = [CONTENT.Grup(b'CELL' + b'\x00' * 8 + CONTENT.GROUP_STAMP, [])]
        chest = (0x700, b'REFR', 0, sub(b'NAME', struct.pack('<I', 0x44)), False)
        CONTENT.put_tier_copies(tree, [((0x900, 0, sub(b'DATA', b'\x01\x00')), [chest])], None, CONTENT.GROUP_STAMP)
        station = CONTENT.Rec(b'REFR', 0, 0x5018000, CONTENT.FORM_TAIL, sub(b'NAME', struct.pack('<I', 0x44)))
        CONTENT.put_placement(tree, station, 0x900, CONTENT.GROUP_STAMP)
        self.assertEqual([(r.fid, cell) for r, _, cell in CONTENT.placements_in(tree)],
                         [(0x700, 0x900), (station.fid, 0x900)])
        due = {station.fid: (station, 0x900)}
        self.assertEqual(CONTENT.misplaced(tree, {0x900}, due), [], 'the room\'s own things are not counted here')
        self.assertEqual(len(CONTENT.misplaced(tree, {0x900}, {station.fid: (station, 0x100)})), 1)

    def test_a_worldspace_the_stations_copied_in_is_not_written_again(self):
        # Labyrinthian's trapdoor stands in Tamriel, where stations stand too
        # (#10081).
        self.assertEqual(CONTENT.outside_needs({0x900: WORLD}, {(b'WRLD', WORLD): None, (b'CELL', 0x901): None}),
                         [(b'CELL', 0x900)])
        self.assertEqual(CONTENT.outside_needs({0x900: WORLD}, {(b'CELL', 0x900): None}), [(b'WRLD', WORLD)])
        for none in ({}, None):
            self.assertEqual(CONTENT.outside_needs({0x900: WORLD}, none), [(b'CELL', 0x900), (b'WRLD', WORLD)])

    def test_a_form_id_two_records_share_is_named(self):
        def rec(tag, fid):
            return CONTENT.Rec(tag, 0, fid, CONTENT.FORM_TAIL, b'')
        self.assertEqual(CONTENT.shared_ids([rec(b'WRLD', WORLD), rec(b'CELL', 0x900)]), '')
        self.assertEqual(CONTENT.shared_ids([rec(b'WRLD', WORLD), rec(b'CELL', 0x900), rec(b'WRLD', WORLD)]),
                         '0x000003C (WRLD, WRLD)')

    def test_labyrinthian_takes_out_morokeis_ward(self):
        out = [p.get('takenOut') for p in DC.load()['places'] if p['name'] == 'Labyrinthian'][0]
        self.assertEqual(list(out), ['f496a:Skyrim.esm', 'f498c:Skyrim.esm'])
        self.assertIn('Morokei', out['f496a:Skyrim.esm'])
        self.assertIn('sealed door', out['f498c:Skyrim.esm'])


class TheDoorsOnlySomeTiersOpen(unittest.TestCase):
    """DOORS ONLY SOME TIERS OPEN (#9587): Labyrinthian's door into the
    Tribune opens in tier 5 only, and the Tribune's trapdoor from outside is
    shut, so Morokei's chamber, which every tier shares, is tier 5's
    (Patrick's answer C on q-9583-labyrinthian-tiers, 20 Dec 2026)."""

    def door_in(self, cells, room):
        for (c, _, _), kids in cells:
            if c == room:
                for f, tag, _, data, _ in kids:
                    if tag == b'REFR' and dict(fields(data)).get(b'EDID', b'').startswith(b'DoorAB'):
                        return dict(fields(data)), [t for t, _ in fields(data)]
        return None, None

    def built(self, tiers):
        t = table()
        t['places'][0]['doorsFor'] = {'200:Skyrim.esm': {'tiers': tiers, 'why': 'the way to a shared chamber'}}
        cells, _, _ = build(t)
        return cells

    def test_the_door_is_shut_with_no_key_in_every_tier_not_listed(self):
        cells = self.built([3])
        original, order = self.door_in(cells, 0x100)
        self.assertEqual(original[b'XLOC'], struct.pack('<B3xIB3x8x', 255, 0, 0))
        self.assertEqual(order, [b'EDID', b'NAME', b'XTEL', b'XLOC'])
        tier2, _ = self.door_in(cells, 0x5200000)
        self.assertEqual(tier2[b'XLOC'], DC.SHUT)

    def test_the_tier_listed_keeps_the_door_as_skyrim_has_it(self):
        cells = self.built([3])
        tier3, _ = self.door_in(cells, 0x5204000)
        self.assertNotIn(b'XLOC', tier3)

    def test_a_lock_goes_before_xndp_or_data_or_in_place_of_its_own(self):
        self.assertEqual([t for t, _ in DC.shut([(b'NAME', b'x'), (b'XTEL', b'y'), (b'XNDP', b'z'), (b'DATA', b'w')])],
                         [b'NAME', b'XTEL', b'XLOC', b'XNDP', b'DATA'])
        self.assertEqual(DC.shut([(b'NAME', b'x'), (b'XLOC', b'old'), (b'DATA', b'w')]),
                         [(b'NAME', b'x'), (b'XLOC', DC.SHUT), (b'DATA', b'w')])

    def test_a_door_with_no_why_or_a_tier_not_offered_stops_it(self):
        for door in ({'tiers': [3], 'why': ''}, {'tiers': [4], 'why': 'no tier 4 here'}):
            t = table()
            t['places'][0]['doorsFor'] = {'200:Skyrim.esm': door}
            with self.assertRaises(ValueError):
                build(t)

    def test_a_door_not_in_its_rooms_stops_it(self):
        for desc in ('300:Skyrim.esm', '204:Skyrim.esm'):
            t = table()
            t['places'][0]['doorsFor'] = {desc: {'tiers': [3], 'why': 'not a door of its rooms'}}
            with self.assertRaises(ValueError):
                build(t)

    def test_a_door_outside_is_shut_where_it_stands(self):
        t = table()
        t['places'][0]['lockedOutside'] = {'300:Skyrim.esm': 'the back way in'}
        (world, cell, persistent, [(f, tag, flags, data)]), = DC.outside(FakeLast, 'masters', MASTERS, fid_of, t)
        self.assertEqual((world, cell, f, tag, flags), (WORLD, 0x900, 0x300, b'REFR', 0))
        self.assertEqual(dict(fields(data))[b'XLOC'], DC.SHUT)

    def test_a_thing_outside_that_is_no_door_is_not_shut(self):
        t = table()
        t['places'][0]['lockedOutside'] = {'501:Skyrim.esm': 'no door'}
        with self.assertRaises(ValueError):
            DC.outside(FakeLast, 'masters', MASTERS, fid_of, t)

    def test_the_plugins_harnesses_declare_every_kind_of_thing_outside(self):
        # They hold each placement in the built plugin to a table that declares
        # it, and no pull request has a built plugin to run them over (#10086).
        said = subprocess.run(['node', '-p', 'const p = require("./tests/dungeon-tier-placements.js"); '
                               'JSON.stringify([p.OUTSIDE, p.SHUT.toString("hex")])'],
                              cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(said), [dict(DC.OUTSIDE), DC.SHUT.hex()])

    def test_the_plugins_harnesses_declare_what_a_place_is_given(self):
        # The same: what #10368 gives a place's lowest tier stands in the
        # place's own rooms, under an id worked out from its name.
        lowest = {p['name']: p['tiers'][0] for p in DC.load()['places']}
        said = subprocess.run(['node', '-p', 'const p = require("./tests/dungeon-tier-placements.js").placements(".", d => d); ' +
                               'JSON.stringify([...p.added].map(([f, rooms]) => [f, ...rooms]))'],
                              cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(said), [[DC.added_id(None, r, t), r['room']] for n, p in DC.load_added()['places'].items()
                                            for r in p['things'] for t in r['tiers'] if t == lowest[n]] +
                     # and the ways into the rooms of our own (own_rooms.py, #10494).
                     [[way['ref'], way.get('cell') or way['world']] for way in DC.own_rooms.load()['ways']] +
                     # and the end chest an outdoor camp is given (#9587).
                     [[DC.content_ids.own_id('camp chest ' + c['id']), c['made']['cell']]
                      for c in json.loads((ROOT / 'game/data/dungeon-camps.json').read_text(encoding='utf-8'))['camps']
                      if 'made' in c])

    def test_the_plugins_harnesses_declare_labyrinthians_chasm_and_its_way_back(self):
        # A thing in a tier's copy of the Chasm stands in the copy worldspace's
        # children group (type 1), Skyrim's own Chasm is tier 1's room, the
        # way back from the Tribune is written over where it stands, and the
        # front door is opened: each is declared, and the door is held to
        # being on with no lock (#9541).
        lab = [p for p in DC.load()['places'] if p['name'] == 'Labyrinthian'][0]
        chasm = int(lab['copies']['2']['cells']['1cdd9:Skyrim.esm'].split(':')[0], 16) + 0x05000000
        script = (
            'const p = require("./tests/dungeon-tier-placements.js");'
            'const M = ["skyrim.esm","update.esm","dawnguard.esm","hearthfires.esm","dragonborn.esm","thornswood-content.esp"];'
            'const t = p.placements(".", d => { const [i, o] = d.split(":"); return M.indexOf(o.toLowerCase()) * 0x1000000 + parseInt(i, 16); });'
            'const r = (fid, flags, groups) => ({ fid, flags, groups });'
            'const copied = r(%d, 0, [[%d, 1], [null, 4], [null, 5], [1, 9]]);'
            'const own = r(0xf82b8, 0, [[0x1cdd9, 1], [0x1e3d7, 8]]);'
            'const back = r(0x22794, 0, [[0x21edb, 1], [0x21edc, 8]]);'
            'const elsewhere = r(0x22795, 0, [[0x21edb, 1], [0x21edc, 8]]);'
            'const boss = r(0x86cf4, 0, back.groups), chest = r(0xca310, 0, [[0x21edb, 1], [0x21eee, 9]]);'
            'const door = r(0x354cd, 0, [[0x3c, 1], [0xd74, 8]]), shut = r(0x354cd, 0x800, door.groups);'
            'JSON.stringify([[copied, own, back, door, boss, chest, elsewhere].map(t.declares),'
            ' t.wrongOutside([door], () => undefined).includes(0x354cd),'
            ' t.wrongOutside([shut], () => undefined).includes(0x354cd),'
            ' t.wrongOutside([door], () => p.SHUT).includes(0x354cd)])') % (chasm + 0x100, chasm)
        said = subprocess.run(['node', '-p', script], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(said), [[True] * 6 + [False], False, True, True])

    def test_labyrinthian_opens_the_tribune_to_tier_5_only(self):
        lab = [p for p in DC.load()['places'] if p['name'] == 'Labyrinthian'][0]
        self.assertEqual(lab['tiers'], [1, 2, 3, 4, 5])
        self.assertEqual(lab['doorsFor']['93356:Skyrim.esm']['tiers'], [5])
        self.assertIn('1e488:Skyrim.esm', lab['lockedOutside'])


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

    def test_a_link_written_without_a_keyword_is_moved_with_the_rest(self):
        # Lost Valkygg's (#9584): four bytes, the reference alone. An encounter
        # zone and a patrol's empty script header are copied as they are.
        extra = Entry(b'REFR', 0x20C, sub(b'NAME', struct.pack('<I', 0x44)) + sub(b'XLKR', struct.pack('<I', 0x207)) +
                      sub(b'XEZN', struct.pack('<I', 0x71)) + sub(b'SCHR', b'\x00' * 20), (None, 0x100, 9, None, None))
        FILES['Skyrim.esm'].append(extra)
        self.addCleanup(FILES['Skyrim.esm'].remove, extra)
        got = [dict(fields(d)) for d in self.copied().values() if b'XEZN' in dict(fields(d))]
        self.assertEqual(len(got), 1)
        keyword, to = struct.unpack('<II', got[0][b'XLKR'])
        self.assertEqual(keyword, 0)
        self.assertEqual(struct.unpack_from('<I', dict(fields(self.copied()[to]))[b'XLKR'], 4)[0], 0x206)
        self.assertEqual((got[0][b'XEZN'], got[0][b'SCHR']), (struct.pack('<I', 0x71), b'\x00' * 20))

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

    def test_a_room_of_skyrims_written_over_reads_back_under_its_own_id(self):
        cells, navi, _ = cast_build()
        tree = [CONTENT.Grup(t + b'\x00' * 8 + CONTENT.GROUP_STAMP, []) for t in (b'NAVI', b'CELL')]
        CONTENT.put_tier_copies(tree, cells, navi, CONTENT.GROUP_STAMP)
        out = b''.join(k.bytes() for k in tree)
        back = CONTENT.parse(out, 0, len(out))
        self.assertEqual(CONTENT.orphan_groups(back), [])
        recs = dict((r.fid, r) for r in CONTENT.every_record(back))
        self.assertIn(0x100, recs)
        self.assertEqual(recs[0x100].data, cell(b'TestRoomA'))
        # 0x100 is 256: block 6, sub-block 5, as Skyrim.esm keeps that room.
        blocks = dict((struct.unpack_from('<i', g.label)[0], g) for g in back[1].kids)
        sub = [k for k in blocks[6].kids if struct.unpack_from('<i', k.label)[0] == 5][0]
        self.assertIn(0x100, [r.fid for r in sub.kids if isinstance(r, CONTENT.Rec)])
        self.assertEqual(struct.unpack_from('<I', dict(fields(recs[0x701].data))[b'NAME'])[0], 0x610)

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
        text = CONTENT.longest_description()
        self.assertIn(b'dungeons', text)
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
        got = [(t, m) for _, t, m, _ in DC.ref_map(FakeLast, 'masters', MASTERS, 5, fid_of, table(), {})]
        # rooms 0, 1; the navmesh 2; the placed things 0x200, 0x201, 0x202, 0x205, 0x206 from 3
        self.assertEqual(got, [(2, {0x205: 0x5200006, 0x206: 0x5200007}), (3, {0x205: 0x5204006, 0x206: 0x5204007})])

    def test_a_door_or_a_plain_thing_is_left_out(self):
        for _, _, m, _ in DC.ref_map(FakeLast, 'masters', MASTERS, 5, fid_of, table(), {}):
            self.assertFalse(set(m) & {0x200, 0x201, 0x202})

    def test_the_table_names_each_by_its_descriptor(self):
        got = COPY_REFS.build(FakeLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, table(), {})
        self.assertEqual(got, {'205:skyrim.esm': {'2': '200006:Thornswood-Content.esp', '3': '204006:Thornswood-Content.esp'},
                               '206:skyrim.esm': {'2': '200007:Thornswood-Content.esp', '3': '204007:Thornswood-Content.esp'}})

    def test_a_plugin_that_does_not_hold_the_copy_stops_it(self):
        FILES[CONTENT.PLUGIN] = [e for e in FILES[CONTENT.PLUGIN] if e.fid != 0x5204007]
        with self.assertRaisesRegex(ValueError, 'tier 3: 204007:Thornswood-Content.esp should be the copy of 206:Skyrim.esm'):
            COPY_REFS.build(FakeLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, table(), {})

    def test_a_copy_that_stands_in_with_its_tiers_base_reads_back_as_written(self):
        # WHO STANDS IN A COPY: tier 2's skeever 0x701 is written as a draugr
        # (0x620) and its boss 0x703 as the tier's boss (0x640). The map reads
        # the plugin back against what the copier wrote, not the original.
        CAST_FILES['Skyrim.esm'].append(Entry(b'CONT', 0x45, sub(b'EDID', b'TestChest\x00')))
        try:
            cells, _, _ = cast_build()
            CAST_FILES[CONTENT.PLUGIN] = [Entry(tag, fid, data) for (c, _, _), kids in cells if c != 0x100
                                          for fid, tag, _, data, _ in kids]
            mapped = DC.ref_map(CastLast, 'masters', MASTERS, 5, fid_of, cast_table(), {})
            _, tier, keep, written = mapped[0]
            self.assertEqual((tier, written[keep[0x701]], written[keep[0x703]]),
                             (2, (b'ACHR', 0x620), (b'ACHR', 0x640)))
            got = COPY_REFS.build(CastLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, cast_table(), {})
            self.assertEqual(got['701:skyrim.esm'], {'2': '%x:Thornswood-Content.esp' % (keep[0x701] & 0xFFFFFF),
                                                     '3': '%x:Thornswood-Content.esp' % (mapped[1][2][0x701] & 0xFFFFFF)})
            self.assertIn('710:skyrim.esm', got)
        finally:
            CAST_FILES['Skyrim.esm'][:] = [e for e in CAST_FILES['Skyrim.esm'] if e.fid != 0x45]
            CAST_FILES.pop(CONTENT.PLUGIN, None)

    def test_what_a_place_is_given_is_mapped_from_its_lowest_tier(self):
        # #10368: a built dungeon may name a chest or an enemy the copier added;
        # a thing no lowest tier has (the tier's boss) has no original to name.
        added = {'places': {'Test Barrow': {'things': WhatAPlaceIsGiven.ROWS}}}
        CAST_FILES['Skyrim.esm'].append(Entry(b'CONT', 0x45, sub(b'EDID', b'TestChest\x00')))
        try:
            cells, _, _ = DC.build(CastLast, 'masters', MASTERS, 5, fid_of, cell_records, cast_table(), {}, added=added)
            CAST_FILES[CONTENT.PLUGIN] = [Entry(tag, fid, data) for (c, _, _), kids in cells if c != 0x100
                                          for fid, tag, _, data, _ in kids]
            got = COPY_REFS.build(CastLast, CONTENT, 'masters', MASTERS, CONTENT.PLUGIN, cast_table(), {}, added)
        finally:
            CAST_FILES['Skyrim.esm'][:] = [e for e in CAST_FILES['Skyrim.esm'] if e.fid != 0x45]
            CAST_FILES.pop(CONTENT.PLUGIN, None)
        at = dict((name, '%x:Thornswood-Content.esp' % (f & 0xFFFFFF)) for f, name in DC.added_claims(added))
        for key in ('test-end', 'test-enemy-1'):
            self.assertEqual(got[at['dungeon %s tier 1' % key].lower()],
                             {'2': at['dungeon %s tier 2' % key], '3': at['dungeon %s tier 3' % key]})
        self.assertFalse(set(at['dungeon %s tier %d' % (k, t)].lower() for k, t in
                             (('test-boss', 2), ('test-enemy-2', 3), ('test-enemy-3', 2))) & set(got))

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
        self.assertEqual(rooms['83559:skyrim.esm'], 1)             # Labyrinthian, as Skyrim has it
        self.assertEqual(rooms['2f8000:thornswood-content.esp'], 5)  # and its Legend copy
        self.assertIn(5, self.pop.TIERS)

    def test_bronze_water_cave_has_one_troll_and_keeps_both_skeletons(self):
        # Exercise the builder itself, including on a gate with pre-change tables.
        rows = []
        for tier, cell, refs, base, species in (
                (1, '54226:Skyrim.esm', ('54615', '54616'), '2d1de:Skyrim.esm', 'skeleton'),
                (2, '2a4000:Thornswood-Content.esp', ('2a405d', '2a405e'), '23abb:Skyrim.esm', 'troll')):
            for ref in refs:
                rows.append({'ref': ref + ':' + cell.split(':')[1], 'base': base, 'cell': cell,
                             'keep': True, 'habitat': 'cave', 'role': 'animal' if tier == 2 else 'enemy',
                             'location': '46bac:Skyrim.esm', 'boss': True, 'tier': tier,
                             'dungeonTier': tier, 'dungeonPlace': 'Bronze Water Cave', 'species': species})
        self.pop.assign_caps(rows)
        self.assertEqual([r['ref'] for r in rows if r['keep']],
                         ['54615:Skyrim.esm', '54616:Skyrim.esm', '2a405d:Thornswood-Content.esp'])
        rows[-1]['base'] = '2d1de:Skyrim.esm'
        with self.assertRaisesRegex(ValueError, 'second troll placement changed'):
            self.pop.assign_caps(rows)

    def test_each_copy_has_an_encounter_cap_of_its_own(self):
        rows = []
        for tier, cell in ((1, '15268:Skyrim.esm'), (2, '218000:Thornswood-Content.esp')):
            for i in range(self.pop.TIERS[tier]['cap']):
                rows.append({'ref': '%x:%s' % (0x100 + i, cell.split(':')[1]) if tier == 1 else '%x:%s' % (0x218100 + i, 'Thornswood-Content.esp'),
                             'keep': True, 'habitat': 'cave', 'role': 'enemy', 'species': 'vampire',
                             'location': '1918f:Skyrim.esm', 'cell': cell, 'tier': tier, 'dungeonTier': tier,
                             'dungeonPlace': 'Haemar\'s Shame'})
        self.pop.assign_caps(rows)
        self.assertTrue(all(r['keep'] for r in rows), 'a copy takes no share of its original\'s cap')
        self.assertEqual(len({r['populationBucket'] for r in rows}), 2)

    def test_two_places_at_one_location_take_none_of_each_others_enemies(self):
        # Labyrinthian and Lost Valkygg stand at one location of Skyrim's, and
        # shared one cap: 14 enemies at tier 2 where each has 28 (#10368).
        rows = [{'ref': '%x:Skyrim.esm' % (0x100 + i), 'keep': True, 'habitat': 'dungeon', 'role': 'enemy',
                 'species': 'draugr', 'location': '19262:Skyrim.esm', 'cell': place, 'tier': 2, 'dungeonTier': 2,
                 'dungeonPlace': place} for i in range(56) for place in [('Labyrinthian', 'Lost Valkygg')[i % 2]]]
        self.pop.assign_caps(rows)
        self.assertTrue(all(r['keep'] for r in rows))
        table = DC.load()['places']
        at = self.pop.dungeon_room_places()
        self.assertEqual({at[c.lower()][0] for p in table for c in p['cells']}, {p['name'] for p in table})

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


class WhereThingsGo(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('place_things', ROOT/'scripts/dev/Place-DungeonThings.py')
        self.tool = importlib.util.module_from_spec(spec)
        sys.path.insert(0, str(ROOT/'scripts/dev'))
        self.addCleanup(sys.path.remove, str(ROOT/'scripts/dev'))
        spec.loader.exec_module(self.tool)

    def floor(self, flags, joined=True):
        """Three triangles in a row, each joined to the next, or none to any."""
        verts = [(0, 0, 0), (0, 100, 0), (100, 0, 0), (100, 100, 0), (200, 0, 0)]
        tris = [(0, 1, 2, -1, 1, -1, flags[0], 0), (1, 2, 3, 0, 2, -1, flags[1], 0), (2, 3, 4, 1, -1, -1, flags[2], 0)]
        if not joined:
            tris = [t[:3] + (-1, -1, -1) + t[6:] for t in tris]
        nv = b'\x00' * 16 + struct.pack('<I', 5) + b''.join(struct.pack('<3f', *v) for v in verts)
        nv += struct.pack('<I', 3) + b''.join(struct.pack('<3H3h2H', *t) for t in tris) + struct.pack('<I', 0)

        class World(object):
            navm_cell, navms = {1: 7}, {1: (mock.Mock(data=lambda e: sub(b'NVNM', nv)), None)}
            members = staticmethod(lambda room: [room])
        return self.tool.Mesh(World, 7)

    def walked(self, meshes, doors=(), stairs=()):
        """What the way in, at the first triangle of room 1, leads to. doors:
        (the room and triangle it stands on, the room and triangle it leads to)."""
        place = object.__new__(self.tool.Place)
        place.rooms = {r: mock.Mock(mesh=m) for r, m in meshes.items()}
        place.room_of = {r: r for r in meshes}
        place.place = {'waysIn': {'9:Skyrim.esm': {'room': '1:Skyrim.esm', 'pos': meshes[1].middle(0)}},
                       'stairs': [{'room': '%d:Skyrim.esm' % room, 'from': meshes[room].middle(a), 'to': meshes[room].middle(b)}
                                  for room, a, b in stairs]}
        refs, tels, at = {}, {}, {}
        for n, ((room, tri), (to, there)) in enumerate(doors):
            f = 0x100 + 2 * n
            at[f] = struct.pack('<6f', *meshes[room].middle(tri), 0, 0, 0)
            refs[f], refs[f + 1] = (None, f, room, 9), (None, f + 1, to, 9)
            tels[f] = (f + 1, struct.pack('<I6f', f + 1, *meshes[to].middle(there), 0, 0, 0), room)
        place.w = mock.Mock(refs=refs, tels=tels, pairs=lambda src, f: [(b'DATA', at[f])])
        return {room: sorted(far) for room, far in place.walked().items()}

    def test_people_wade_through_water_and_nothing_is_stood_in_it(self):
        # Fellglow Keep's cellars begin under water (#9582).
        wet = self.floor([0, self.tool.Mesh.WATER, 0])
        self.assertEqual(self.walked({1: wet}), {1: [0, 1, 2]})
        self.assertEqual(wet.ok, [True, False, True])
        self.assertIsNone(wet.height(60, 80, 0))
        self.assertEqual(self.walked({1: self.floor([0, self.tool.Mesh.DELETED, 0])}), {1: [0]})

    def test_a_door_back_into_a_room_reaches_the_floor_it_leads_to(self):
        # #10508: Bthardamz's second hall is walked into twice, once to each half.
        two = {1: self.floor([0, 0, 0], joined=False), 2: self.floor([0, 0, 0])}
        there = ((1, 0), (2, 0))
        self.assertEqual(self.walked(two, [there]), {1: [0], 2: [0, 1, 2]})
        self.assertEqual(self.walked(two, [there, ((2, 2), (1, 2))]), {1: [0, 2], 2: [0, 1, 2]})

    def test_stairs_with_no_navmesh_lead_down(self):
        # #10508: the shaft to Angarvunde's last room sinks into stairs.
        apart = {1: self.floor([0, 0, 0], joined=False)}
        self.assertEqual(self.walked(apart), {1: [0]})
        self.assertEqual(self.walked(apart, stairs=[(1, 0, 2)]), {1: [0, 2]})


if __name__ == '__main__':
    unittest.main()
