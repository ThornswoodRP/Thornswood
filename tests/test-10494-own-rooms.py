"""
test-10494-own-rooms.py

The rooms of Thornswood's own that are made from Skyrim's (#10494): the Hall
of the Dead and the Catacombs under Falkreath's temple.

WHY. A copy that kept one door into the original's city would let somebody out
of a fallen Falkreath into Whiterun, and one that kept an owner would make
every urn in it theft. Both are the original's own words, so nothing but the
copier can take them off.

WHAT IT CHECKS, over stand-in masters (the tier copies harness's):
  - every door leads where the table says and back, and none out of the rooms;
  - whoever comes through stands where the original's door puts them;
  - nobody and no owner comes with the room, and its place is the table's;
  - its navmesh and the navmesh's info name the copy;
  - a table that does not add up stops the build.
and over the real table: its slots are free, its doors pair up, each way names
a world event there is, and its ids are among those the content build claims.

Usage:
    python tests/test-10494-own-rooms.py
"""
import copy
import importlib.util
import json
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('tier_copies_harness', ROOT/'tests/test-8100-tier-copies.py')
H = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(H)
DC = H.DC
OWN = DC.own_rooms

ROOMS = {'rooms': [
    {'key': 'hall', 'name': 'Test Hall', 'editorId': 'ThornswoodTestHall', 'source': '100:Skyrim.esm',
     'cell': '5fc000:Thornswood-Content.esp', 'first': '5fc000', 'place': '500:Skyrim.esm', 'leave': [],
     'doors': {'202:Skyrim.esm': {'key': 'up', 'to': 'hatch'}, '200:Skyrim.esm': {'key': 'down', 'to': 'front'}}},
    {'key': 'crypt', 'name': 'Test Crypt', 'editorId': 'ThornswoodTestCrypt', 'source': '101:Skyrim.esm',
     'cell': '5f8000:Thornswood-Content.esp', 'first': '5f8000', 'place': '500:Skyrim.esm', 'leave': [],
     'doors': {'201:Skyrim.esm': {'key': 'front', 'to': 'down'}}}],
    'ways': [{'key': 'hatch', 'ref': '%x:Thornswood-Content.esp' % (OWN.door_id({'key': 'hatch'}) & 0xFFFFFF), 'to': 'up', 'base': '31:Skyrim.esm', 'cell': '500:Skyrim.esm',
              'pos': [1, 2, 3], 'turn': 90, 'stand': [4, 5, 6], 'face': 180, 'why': 'test'}]}
OWNER = 0x90
MORE = [
    H.Entry(b'REFR', 0x210, H.sub(b'NAME', struct.pack('<I', 0x44)) + H.sub(b'XOWN', struct.pack('<I', OWNER))
            + H.sub(b'DATA', b'\x00' * 24), (None, 0x100, 9, None, None)),
    H.Entry(b'ACHR', 0x211, H.sub(b'NAME', struct.pack('<I', 0x77)), (None, 0x101, 8, None, None)),
]


def build(doc):
    out = []
    cells, navi, _ = DC.build(H.FakeLast, 'masters', H.MASTERS, 5, H.fid_of, H.cell_records, H.table(), H.POLICY,
                              own=doc, own_out=out)
    return {c[0]: (c, kids) for c, kids in cells}, navi, out


class TheRooms(unittest.TestCase):
    def setUp(self):
        H.FILES['Skyrim.esm'].extend(MORE)
        self.cells, self.navi, self.doors = build(ROOMS)
        self.hall, self.crypt = self.cells[0x55FC000], self.cells[0x55F8000]
        self.of = {f: (tag, dict(DC.subrecords(data)))
                   for _, kids in (self.hall, self.crypt) for f, tag, _, data, _ in kids}

    def tearDown(self):
        H.FILES['Skyrim.esm'][:] = [e for e in H.FILES['Skyrim.esm'] if e not in MORE]

    def tels(self):
        return {f: struct.unpack('<I6fI', p[b'XTEL']) for f, (_, p) in self.of.items() if b'XTEL' in p}

    def test_every_door_leads_where_the_table_says_and_none_into_the_original(self):
        tels, hatch = self.tels(), self.doors[0]
        self.assertEqual(len(tels), 3)
        there = struct.unpack('<I6fI', dict(DC.subrecords(hatch[2]))[b'XTEL'])
        up = there[0]
        self.assertEqual(tels[up][0], hatch[0])
        inner = [f for f in tels if f != up]
        self.assertEqual(sorted(tels[f][0] for f in inner), sorted(inner), 'the two rooms lead to each other')
        self.assertTrue(all(f >> 12 in (0x55FC, 0x55F8) for f in tels))

    def test_whoever_comes_through_stands_where_the_original_puts_them(self):
        there = struct.unpack('<I6fI', dict(DC.subrecords(self.doors[0][2]))[b'XTEL'])
        self.assertEqual(there[1:7], tuple(H.WAY_IN[0] + H.WAY_IN[1]))
        back = self.tels()[there[0]]
        self.assertEqual(back[1:4], (4.0, 5.0, 6.0))
        self.assertAlmostEqual(back[6], 3.14159, 4)

    def test_a_ways_door_is_kept_in_the_room_it_stands_in(self):
        fid, flags, _, cell, world = self.doors[0]
        self.assertEqual((fid, flags, cell, world), (OWN.door_id(ROOMS['ways'][0]), OWN.PERSISTENT, 0x500, None))

    def test_nobody_and_no_owner_comes_with_a_room(self):
        self.assertEqual({tag for tag, _ in self.of.values()}, {b'REFR', b'NAVM'})
        self.assertFalse(any(b'XOWN' in p for _, p in self.of.values()))

    def test_the_room_has_its_own_name(self):
        (_, _, data), _ = self.hall
        self.assertEqual(dict(DC.subrecords(data))[b'EDID'], b'ThornswoodTestHall\x00')

    def test_the_navmesh_and_its_info_are_the_copys(self):
        navm, = [p for tag, p in self.of.values() if tag == b'NAVM']
        self.assertEqual(struct.unpack_from('<I', navm[b'NVNM'], 12)[0], 0x55F8000)
        infos = [b for t, b in DC.subrecords(self.navi[2]) if t == b'NVMI']
        self.assertEqual(len(infos), 3, 'one for each tier copy and one for the crypt')

    def test_a_thing_left_out_is_gone(self):
        doc = copy.deepcopy(ROOMS)
        doc['rooms'][0]['leave'] = [{'ref': '210:Skyrim.esm', 'why': 'test'}]
        cells, _, _ = build(doc)
        self.assertEqual(len(cells[0x55FC000][1]), len(self.hall[1]) - 1)

    def stops(self, change, words):
        doc = copy.deepcopy(ROOMS)
        change(doc)
        with self.assertRaisesRegex(ValueError, words):
            build(doc)

    def test_a_table_that_does_not_add_up_stops_it(self):
        self.stops(lambda d: d['ways'][0].update(to='down'), 'does not lead back')
        self.stops(lambda d: d['rooms'][1]['doors']['201:Skyrim.esm'].update(key='up'), 'two doors are called up')
        self.stops(lambda d: d['rooms'][1].update(first='5fc000'), 'no free slot')
        self.stops(lambda d: d['rooms'][1].update(first='200000'), 'no free slot')
        self.stops(lambda d: d['rooms'][0].update(leave=[{'ref': '999:Skyrim.esm'}]), 'does not have')
        self.stops(lambda d: d['ways'][0].update(ref='1:Thornswood-Content.esp'), 'works out to')
        self.stops(lambda d: d['ways'][0].update(world='3c:Skyrim.esm'), 'one of the two')

        def one_door_less(d):
            del d['rooms'][0]['doors']['202:Skyrim.esm']
            d['ways'] = []
        self.stops(one_door_less, 'has the load doors 200, 202')


class TheRealTable(unittest.TestCase):
    def test_its_doors_pair_up_in_slots_of_their_own(self):
        doc = OWN.load()
        doors = OWN.check(doc, DC.end(DC.load()))
        self.assertEqual(len(doors), sum(len(r['doors']) for r in doc['rooms']) + len(doc['ways']))
        with open(ROOT/'game/data/world-events.json', encoding='utf-8') as f:
            events = {e['id'] for e in json.load(f)['events']}
        for way in doc['ways']:
            for event in [way['event']] + way.get('also', []):
                self.assertIn(event, events)

    def test_no_door_of_theirs_is_anybodys_to_claim(self):
        doc = OWN.load()
        hall = doc['rooms'][0]['cell']
        way = doc['ways'][0]['ref']
        placed = {'1:Skyrim.esm': {'cell': '2:Skyrim.esm', 'to': '3:Skyrim.esm'}, '3:Skyrim.esm': {'cell': '4:Skyrim.esm'},
                  '5fc002:Thornswood-Content.esp': {'cell': hall, 'to': way}, way: {'cell': '13a71:Skyrim.esm', 'to': '5fc002:Thornswood-Content.esp'}}
        self.assertEqual(sorted(OWN.not_property(placed, doc)), ['1:Skyrim.esm', '3:Skyrim.esm'])

    def test_the_content_build_claims_its_ids(self):
        claimed = {fid for fid, _ in H.CONTENT.claimed_ids()}
        self.assertLessEqual({fid for fid, _ in OWN.claims()}, claimed)


if __name__ == '__main__':
    unittest.main(verbosity=2)
