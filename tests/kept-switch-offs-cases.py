"""Synthetic plugins through the real last plugin builder; no game files."""
import importlib.util
import pathlib
import struct
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/mods'))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


L = load('fixture_last', 'scripts/mods/Build-LastPlugin.py')
F = load('rift_fixture', 'tests/riftweald-unlock-cases.py')
K = L.kept_switch_offs
POLICY = {'keptSwitchOffs': {'enabled': True}}
OFF = 0x800
TAMRIEL, ROADCELL = 0x3c, 0x927b


def cell(fid, members, world):
    label = struct.pack('<I', fid)
    body = b''.join(F.record(b'REFR', ref, *members[ref]) for ref in members)
    return F.group(struct.pack('<I', world), 1,
                   F.record(b'CELL', fid, [(b'DATA', b'\0\0')]) + F.group(label, 6, F.group(label, 8, body)))


def source(shrub_flags=0, shrub_base=0xa7312, shrub_z=-8532.3, world=TAMRIEL):
    """Skyrim.esm places the road outside Solitude and Update.esm the pine
    through it, in that load order."""
    road = {0x68863: ([(b'NAME', struct.pack('<I', 0x1c435)),
                      (b'DATA', struct.pack('<6f', -66843.8, 103908.6, -8536.4, 0, 0, 1))], 0),
            0x68864: ([(b'NAME', struct.pack('<I', 0x1c435)),
                      (b'DATA', struct.pack('<6f', -66000.0, 103000.0, -8536.4, 0, 0, 1))], 0)}
    skyrim = F.plugin([F.group(b'WRLD', 0, F.record(b'WRLD', TAMRIEL, [(b'EDID', b'Tamriel\0')]) +
                               F.record(b'WRLD', 0x3d, [(b'EDID', b'Other\0')]) +
                               cell(ROADCELL, road, TAMRIEL))])
    shrub = {0x1000fcc: ([(b'NAME', struct.pack('<I', shrub_base)),
                         (b'DATA', struct.pack('<6f', -66438.9, 103769.2, shrub_z, 0, 0, 0))], shrub_flags)}
    update = F.plugin([F.group(b'WRLD', 0, cell(ROADCELL, shrub, world))], masters=['Skyrim.esm'])
    plugins = [L.read_plugin(skyrim, 'Skyrim.esm', 0), L.read_plugin(update, 'Update.esm', 1)]
    return plugins, L.winners(plugins, {b'REFR', b'CELL', b'WRLD'})


def entries(policy=POLICY, **change):
    plugins, win = source(**change)
    return K.entries(plugins, win, policy, L.subrecords)


class KeptSwitchOffTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(entries(policy={}), [])
        self.assertIsNone(K.receipt({}))
        with self.assertRaises(SystemExit):
            K.enabled({'keptSwitchOffs': {'enabled': False}})

    def test_the_pine_in_the_road_is_switched_off(self):
        chosen = entries()
        self.assertEqual([(row.fid & 0xffffff, row.pi) for row in chosen], [(0xfcc, 1)])
        self.assertTrue(K.flags(chosen[0]) & OFF)
        self.assertEqual(K.receipt(POLICY), {'disabled': ['fcc:Update.esm']})

    def test_the_windhelm_brazier_is_left_alone(self):
        # WindhelmSSE.esp left in revision 7 (#9569): nothing keeps 93a93 off.
        self.assertNotIn('93a93:Skyrim.esm', K.receipt(POLICY)['disabled'])

    def test_the_road_must_still_be_there(self):
        plugins, win = source()
        del win[b'REFR', K.ROAD]
        with self.assertRaises(SystemExit):
            K.entries(plugins, win, POLICY, L.subrecords)

    def test_a_changed_reference_stops_the_build(self):
        for why, change in {
                'already off': {'shrub_flags': OFF},
                'deleted': {'shrub_flags': 0x20},
                'another base': {'shrub_base': 0x1234},
                'moved': {'shrub_z': -8000.0},
                'another world': {'world': 0x3d}}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(**change)

    def test_the_plugin_as_written_and_remade_from_its_recipe(self):
        plugins, source_win = source()
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm', 'update.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        chosen = K.entries(plugins, source_win, POLICY, L.subrecords)
        for e in chosen:
            src = plugins[e.pi]
            made['refr'].append((rn.one(src, e.fid, 'fixture'), K.flags(e), L.pack_subrecords(copied(e)), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            cs = plugins[ce.pi]
            made['cell'][cs.gid(ce.fid)] = (rn.one(cs, ce.fid, 'fixture'), ce.flags, cs.data(ce), ce)
            we = source_win[b'WRLD', src.gid(e.ctx[0])]
            ws = plugins[we.pi]
            made['wrld'][ws.gid(we.fid)] = (rn.one(ws, we.fid, 'fixture'), we.flags, ws.data(we), we)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm', 'Update.esm'], plugins, rn),
                              'Thornswood-Last.esp', len(plugins))
        recipe, _ = L.make_recipe(final.buf, made, plugins)
        buffers = {p.name.lower(): p.buf for p in plugins}
        self.assertEqual(L.last_recipe.apply(recipe, lambda name: buffers[name.lower()], lambda _: None), final.buf)

        win = L.winners(plugins + [final], {b'REFR'})
        manifest = {'keptSwitchOffs': K.receipt(POLICY)}

        def verify(rows=win, doc=manifest):
            return K.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, copied)
        self.assertEqual(verify(), [])
        self.assertTrue(verify(doc={}))
        key = (b'REFR', K.PINE)
        self.assertEqual(win[key].pi, final.index)
        self.assertTrue(win[key].flags & OFF)
        self.assertTrue(verify({k: row for k, row in win.items() if k != key}))
        win[key].flags ^= OFF
        self.assertTrue(verify())
        win[key].flags ^= OFF
        self.assertEqual(win[b'REFR', K.ROAD].pi, 0)
        # Nothing else that stands there is touched.
        self.assertEqual(win[b'REFR', ('skyrim.esm', 0x68864)].pi, 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
