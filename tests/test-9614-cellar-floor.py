"""
test-9614-cellar-floor.py

The creation cellar (#9614) leaves out what the last plugin keeps out of the
world.

WHY. The content build of 21 Dec 2026 stopped: the last plugin refuses a
Thornswood plugin's own item on the floor (#3077), and the creation cellar,
copied whole from the Frozen Hearth's cellar into Thornswood-Content.esp,
copied 46 of them (2a134 was the copy of a coin purse, 5d200:Skyrim.esm). The
cellar now leaves out what dungeon_copies.kept_off names, by the last
plugin's own rules, as the tier copies do (#9651).

WHAT IT CHECKS, over stand-in masters (the tier copies harness's):
  - a floor item in the cellar is not copied, and the rest is;
  - a table row that moves or swaps a placement left out stops the build.

Usage:
    python tests/test-9614-cellar-floor.py
"""

import importlib.util
import struct
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('tier_copies_harness', ROOT/'tests/test-8100-tier-copies.py')
H = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(H)
CONTENT, DC = H.CONTENT, H.DC

SOURCE, MODEL, PLAIN, PURSE = 0x5D01D, 0x29CB0, 0x5D100, 0x5D200


class CellarLast(H.FakeLast):
    subrecords = staticmethod(DC.subrecords)


def doc(**rows):
    d = {'source': '%x:Skyrim.esm' % SOURCE, 'sourceEditorId': 'WinterholdTheFrozenHearthCellar',
         'cell': '2a000:Thornswood-Content.esp', 'editorId': 'ThornswoodCreationCellar', 'name': 'Creation Cellar',
         'doorModel': '%x:Skyrim.esm' % MODEL, 'refs': '2a100:Thornswood-Content.esp',
         'refsEnd': '2a2ff:Thornswood-Content.esp', 'leave': [], 'swap': [], 'move': []}
    d.update(rows)
    return d


class TheCellarFloor(unittest.TestCase):

    def setUp(self):
        self.added = [
            H.Entry(b'CELL', SOURCE, H.cell(b'WinterholdTheFrozenHearthCellar')),
            H.Entry(b'DOOR', MODEL, H.sub(b'OBND', b'\x00' * 12) + H.sub(b'MODL', b'door.nif\x00')),
            H.Entry(b'MISC', 0x46, H.sub(b'EDID', b'CoinPurse\x00')),
            H.Entry(b'REFR', PLAIN, H.sub(b'NAME', struct.pack('<I', 0x44)) + H.sub(b'DATA', b'\x00' * 24),
                    (None, SOURCE, 9, None, None)),
            H.Entry(b'REFR', PURSE, H.sub(b'NAME', struct.pack('<I', 0x46)) + H.sub(b'DATA', b'\x00' * 24),
                    (None, SOURCE, 9, None, None)),
        ]
        H.FILES['Skyrim.esm'].extend(self.added)
        self.last = mock.patch.object(CONTENT, '_LAST', CellarLast)
        self.last.start()

    def tearDown(self):
        self.last.stop()
        H.FILES['Skyrim.esm'][:] = [e for e in H.FILES['Skyrim.esm'] if e not in self.added]

    def cellar(self, d):
        with mock.patch.object(CONTENT, 'creation_cellar_plan', return_value=(d, {}, {})):
            return CONTENT.creation_cellar('masters', H.MASTERS, {})

    def test_a_floor_item_is_not_copied_and_the_rest_is(self):
        _, refs, _ = self.cellar(doc())
        bases = [struct.unpack('<I', dict(DC.subrecords(rec.data))[b'NAME'])[0] for rec, _ in refs.values()]
        self.assertEqual(bases, [0x44], 'the plain placement is copied, the coin purse on the floor is not')

    def test_a_row_that_moves_a_placement_left_out_stops_it(self):
        d = doc(move=[{'ref': '%x:Skyrim.esm' % PURSE, 'pos': [0, 0, 0], 'angle': 0, 'why': 'test'}])
        with self.assertRaisesRegex(ValueError, '5d200:skyrim.esm, which the last plugin keeps out of the world'):
            self.cellar(d)


if __name__ == '__main__':
    unittest.main(verbosity=2)
