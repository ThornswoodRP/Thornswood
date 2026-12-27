"""Record-level checks for the color choices RaceMenu reads (#8008)."""
import importlib.util
import pathlib
import struct
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/mods'))
import character_colors as colors


def load(file):
    spec = importlib.util.spec_from_file_location(file, ROOT / 'scripts/mods' / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


L = load('Build-LastPlugin.py')
C = load('Add-ContentRecords.py')


class PaletteTest(unittest.TestCase):
    def test_adds_both_lists_and_leaves_other_race_fields_in_place(self):
        male = (b'AHCM', struct.pack('<I', 10))
        female = (b'AHCF', struct.pack('<I', 20))
        weight = (b'DATA', b'unchanged weight')
        pairs = [male, weight, female]
        result = colors.add_palette(pairs, [500, 501], [])
        self.assertEqual(result, [
            male, (b'AHCM', struct.pack('<I', 500)), (b'AHCM', struct.pack('<I', 501)),
            weight, female, (b'AHCF', struct.pack('<I', 500)), (b'AHCF', struct.pack('<I', 501)),
        ])
        self.assertEqual(pairs, [male, weight, female])

    def test_scale_presets_keep_default_mask_and_existing_preset_numbers(self):
        def preset(fid, index, strength=0.5):
            return [(b'TINC', struct.pack('<I', fid)), (b'TINV', struct.pack('<f', strength)),
                    (b'TIRS', struct.pack('<H', index))]

        def head(hair, tint, fid, index):
            return [(hair, struct.pack('<I', 10)), (b'TINI', tint), (b'TINT', b'scale.dds\x00'),
                    (b'TINP', b'\x06\x00'), (b'TIND', struct.pack('<I', fid))] + preset(fid, index)

        unrelated = [(b'TINI', b'\x05\x00'), (b'TINP', b'\x07\x00')] + preset(24, 27)
        male = head(b'AHCM', b'\x26\x00', 20, 57)
        female = head(b'AHCF', b'\x10\x00', 22, 279)
        source = male + unrelated + female
        result = colors.add_palette(source, [], [(500, 1400, 0.625), (501, 1401, 0.625)])
        first = preset(500, 1400, 0.625) + preset(501, 1401, 0.625)
        second = preset(500, 1402, 0.625) + preset(501, 1403, 0.625)
        self.assertEqual(result, male + first + unrelated + female + second)
        with self.assertRaisesRegex(ValueError, 'preset index'):
            colors.add_palette(source, [], [(501, 27, 0.625)])

    def test_eye_override_leaves_the_mesh_texture_and_race_fields_intact(self):
        original = [(b'EDID', b'MaleEyesArgonianAqua\x00'),
                    (b'DATA', b'\x02'), (b'PNAM', struct.pack('<I', 2)),
                    (b'MODL', b'eye.nif\x00'), (b'TNAM', struct.pack('<I', 20)),
                    (b'RNAM', struct.pack('<I', 30))]
        self.assertEqual(colors.make_eye_playable(original), original[:1] + [(b'DATA', b'\x03')] + original[2:])

    def test_built_recipe_recovers_race_and_eye_with_remapped_references(self):
        def fid(value):
            return struct.pack('<I', value)

        def group(tag, object_id, pairs, flags=0):
            return L.grup(tag, 0, L.rec(tag, flags, object_id, L.pack_subrecords(pairs)))

        header = L.rec(b'TES4', 0, 0, L.pack_subrecords([
            (b'MAST', b'Skyrim.esm\x00'), (b'MAST', b'EyeAssets.esp\x00'),
        ]))
        race = group(b'RACE', 0x13740, [
            (b'SPCT', fid(2)), (b'SPLO', fid(0x200)), (b'SPLO', fid(0x201)),
            (b'AHCM', fid(0x01000200)), (b'AHCF', fid(0x01000200)),
        ])
        spell = group(b'SPEL', 0x200, [(b'SPIT', bytes(12))])
        passive = group(b'SPEL', 0x201, [(b'SPIT', bytes(8) + fid(L.PASSIVE_SPELL))])
        eye = group(b'HDPT', 0x9D60F, [
            (b'DATA', b'\x02'), (b'PNAM', fid(2)), (b'TNAM', fid(0x01000201)), (b'RNAM', fid(0x100)),
        ], colors.NON_PLAYABLE)
        source = L.read_plugin(header + race + eye + spell + passive, 'Winning.esp', 0)
        entries = {entry.tag: entry for entry in source.walk({b'RACE', b'HDPT'})}
        winners = L.winners([source], {b'SPEL'})
        removed = L.racial_starting_spells([entries[b'RACE']], winners, [source])
        self.assertEqual(removed, {('skyrim.esm', 0x13740): {('skyrim.esm', 0x200)}})
        masters = ['Skyrim.esm', 'Thornswood-Content.esp', 'EyeAssets.esp']
        rn = L.Renumber()
        variants = ([(entries[b'RACE'], False)], [entries[b'HDPT']])
        list(L.color_overrides(variants, removed, [], [source], rn, None))
        self.assertEqual(rn.named, {'skyrim.esm', 'thornswood-content.esp', 'eyeassets.esp', 'winning.esp'})
        rn.masters = [name.lower() for name in [*masters, 'Winning.esp']]
        masters.append('Winning.esp')
        made = {'achr': [], 'refr': [], 'qust': [], 'lctn': [], 'cobj': [], 'alch': [], 'cell': {}, 'wrld': {}}
        for tag, row in L.color_overrides(variants, removed, [], [source], rn, None):
            made[tag.decode().lower()] = [row]
        result = L.write_plugin(made, masters, [source], rn)
        recipe, _ = L.make_recipe(result, made, [source])
        self.assertEqual(L.last_recipe.apply(recipe, lambda _: source.buf, lambda _: None), result)
        plugin = L.read_plugin(result, L.PLUGIN, 1)
        parts = {e.tag: e for e in plugin.walk({b'RACE', b'HDPT'})}
        race_fields = L.subrecords(plugin.data(parts[b'RACE']))
        self.assertEqual([(tag, value) for tag, value in race_fields if tag in (b'SPCT', b'SPLO')],
                         [(b'SPCT', fid(1)), (b'SPLO', fid(0x201))])
        hair_list = [value for tag, value in race_fields if tag == b'AHCM']
        self.assertEqual(hair_list, [fid(0x02000200)] + [fid(0x01000000 | f) for f, *_ in colors.HAIR_COLORS])
        self.assertEqual(parts[b'HDPT'].fid, 0x9D60F)
        self.assertFalse(parts[b'HDPT'].flags & colors.NON_PLAYABLE)
        eye_fields = dict(L.subrecords(plugin.data(parts[b'HDPT'])))
        self.assertEqual((eye_fields[b'DATA'], eye_fields[b'TNAM'], eye_fields[b'RNAM']),
                         (b'\x03', fid(0x02000201), fid(0x100)))

    def test_authored_color_records_have_unique_stable_ids_and_playable_rgba(self):
        records = C.topic_records()
        records = [r for r in records if r.tag == b'CLFM']
        actual = {r.fid & 0xffffff: dict(C.subrecords(r.data)) for r in records}
        self.assertEqual(set(actual), set(range(0xe80054, 0xe8005a)))
        self.assertEqual(len(records), len(actual))
        self.assertTrue(all(r.tag == b'CLFM' for r in records))
        self.assertTrue(all(len(f[b'CNAM']) == 4 and f[b'CNAM'][3] == 0 and f[b'FNAM'] == b'\x01\x00\x00\x00'
                            for f in actual.values()))
        self.assertEqual(len({f[b'CNAM'] for f in actual.values()}), 6)
        self.assertGreater(C.NEXT_OBJECT_ID, max(actual))


if __name__ == '__main__':
    unittest.main()
