"""Each kind of Thornswood-Last.esp's own record has its own ids (#9131).

A light plugin's own object ids are 0x800 to 0xFFF. The new seams take the
next free id from 0x800, and skip only the ids their own table has used, so
the creation hall's doors at 0xA50 to 0xA68 sat where the next measure of
more seams would hand one of them out. Build-LastPlugin.py's OWN_IDS gives
each kind its own part; this holds the measures, the tables and the fixed
ids to it, and holds the build to stopping on an id two records share.
"""
import collections
import importlib.util
import json
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/mods'))
spec = importlib.util.spec_from_file_location('last_9131', ROOT / 'scripts/mods/Build-LastPlugin.py')
L = importlib.util.module_from_spec(spec)
spec.loader.exec_module(L)


def read_json(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8'))


def js_range(path):
    src = (ROOT / path).read_text(encoding='utf-8')
    ids = [re.search(r'^const %s = (0x[0-9A-Fa-f]+);' % name, src, re.M) for name in ('FIRST_ID', 'LAST_ID')]
    return tuple(int(m.group(1), 16) if m else None for m in ids)


def own(gid):
    obj, owner = gid.split(':', 1)
    return owner, int(obj, 16)


class OwnIds(unittest.TestCase):
    def test_the_parts_cover_a_light_plugins_own_ids_once(self):
        parts = sorted(L.OWN_IDS.values())
        self.assertEqual(parts[0][0], 0x800)
        self.assertEqual(parts[-1][1], 0xFFF)
        for (_, hi), (lo, _) in zip(parts, parts[1:]):
            self.assertEqual(lo, hi + 1, 'parts overlap or leave a gap: %r' % parts)

    def test_the_seams_measure_hands_out_only_the_seams_part(self):
        self.assertEqual(js_range('scripts/dev/Measure-NewSeams.js'), L.OWN_IDS['new seams'])
        self.assertEqual(L.NEW_SEAM_IDS, L.OWN_IDS['new seams'])

    def test_the_wreckage_measure_hands_out_only_the_wreckage_part(self):
        self.assertEqual(js_range('scripts/dev/Measure-DwemerWreckage.js'), L.OWN_IDS['Dwemer wreckage'])

    def test_every_seam_in_the_table_is_in_the_seams_part(self):
        lo, hi = L.OWN_IDS['new seams']
        ids = [row['id'] for row in read_json('game/data/new-seams.json')['seams']]
        self.assertTrue(ids)
        self.assertEqual([i for i in ids if not lo <= i <= hi], [])

    def test_the_fixed_ids_and_the_hall_doors_are_in_the_fixed_part(self):
        lo, hi = L.OWN_IDS['fixed']
        fixed = {'HARMUGSTAHL_CHEST_LIGHT_ID': L.HARMUGSTAHL_CHEST_LIGHT_ID,
                 'IVORY_CLAW_SOURCE_BASE': L.IVORY_CLAW_SOURCE_BASE,
                 'IVORY_CLAW_SOURCE_REF': L.IVORY_CLAW_SOURCE_REF,
                 'TEDRIL_SATCHEL': L.TEDRIL_SATCHEL}
        doors = read_json('game/data/chargen.json')['hallDoors']
        self.assertEqual(len(doors), 9)
        for town, row in doors.items():
            for key in ('base', 'ref'):
                owner, obj = own(row[key])
                self.assertEqual(owner, L.PLUGIN, '%s %s' % (town, key))
                fixed['%s door %s' % (town, key)] = obj
        self.assertEqual({k: hex(v) for k, v in fixed.items() if not lo <= v <= hi}, {})
        counts = collections.Counter(fixed.values())
        self.assertEqual({hex(v) for v, n in counts.items() if n > 1}, set())

    def test_the_build_stops_on_an_id_two_records_share(self):
        def new(obj):
            return ((5 << 24) | obj, 0, b'', None, ('skyrim.esm', 1))
        made = {'achr': [], 'refr': [], 'new': [new(0x900), new(0xF50)],
                'acti': [((5 << 24) | 0xF50, 0, b'', None)], 'cont': []}
        with self.assertRaises(SystemExit) as stop:
            L.write_plugin(made, [], [], None)
        self.assertIn('0xF50', str(stop.exception))
        self.assertNotIn('0x900', str(stop.exception))


if __name__ == '__main__':
    unittest.main()
