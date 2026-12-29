"""Synthetic plugins through the real last plugin builder; no game files (#10478)."""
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
U = L.unused_doors
POLICY = {'unusedDoors': {'enabled': True}}
TAMRIEL, SQUARE, BASE = 0x3c, 0xd74, 0x31897
OFF = 0x800
# (outside door, inside door, room, the room's name)
CC, TEST, HOUSE, ALONE = (0x100, 0x101, 0x200), (0x110, 0x111, 0x210), (0x120, 0x121, 0x220), (0x131, 0x230)
desc = lambda gid: '%x:Skyrim.esm' % gid[1]


def door(to=None):
    return [(b'NAME', struct.pack('<I', BASE))] + ([(b'XTEL', struct.pack('<I', to) + bytes(28))] if to else []) + [(b'DATA', bytes(24))]


def room(fid, name, refs):
    return (F.record(b'CELL', fid, [(b'EDID', name + b'\0'), (b'DATA', b'\1')]) +
            F.group(struct.pack('<I', fid), 6, F.group(struct.pack('<I', fid), 8, b''.join(
                F.record(b'REFR', ref, pairs) for ref, pairs in refs))))


def outside(refs, flags=0):
    body = b''.join(F.record(b'REFR', ref, pairs, flags) for ref, pairs in refs)
    square = struct.pack('<I', SQUARE)
    return F.group(b'WRLD', 0, F.record(b'WRLD', TAMRIEL, [(b'EDID', b'Tamriel\0')]) + F.group(
        struct.pack('<I', TAMRIEL), 1, F.record(b'CELL', SQUARE, [(b'DATA', b'\0\0')]) +
        F.group(square, 6, F.group(square, 8, body))))


def source(name=b'ccPlaceholder21Interior01', changed=None, flags=0):
    game = F.plugin([
        F.group(b'CELL', 0, room(CC[2], name, [(CC[1], door(CC[0]))]) +
                room(TEST[2], b'CTest', [(TEST[1], door(TEST[0]))]) +
                room(HOUSE[2], b'WhiterunBreezehome', [(HOUSE[1], door(HOUSE[0]))]) +
                room(ALONE[1], b'ccPlaceholder01Interior01', [(ALONE[0], door())])),
        outside([(d[0], door(d[1])) for d in (CC, TEST, HOUSE)], flags)])
    plugins = [L.read_plugin(game, 'Skyrim.esm', 0)]
    if changed:
        plugins.append(L.read_plugin(F.plugin([outside([(CC[0], door(CC[1]))])], masters=['Skyrim.esm']), changed, 1))
    return plugins, L.winners(plugins, {b'REFR', b'CELL', b'WRLD'})


def chosen(policy=POLICY, **change):
    plugins, win = source(**change)
    return [row.fid for row in U.entries(plugins, win, policy, L.subrecords)]


class UnusedDoorTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(chosen(policy={}), [])
        with self.assertRaises(SystemExit):
            U.enabled({'unusedDoors': {'enabled': False}})

    def test_the_ways_in_are_found_and_a_house_is_left(self):
        self.assertEqual(chosen(), [CC[0], TEST[0]])

    def test_a_room_of_another_name_is_somebodys(self):
        self.assertEqual(chosen(name=b'ccave'), [TEST[0]])

    def test_the_build_stops_when_a_mod_uses_a_door_and_when_none_is_found(self):
        with self.assertRaises(SystemExit):
            chosen(changed='Some Mod.esp')
        self.assertEqual(chosen(changed='Update.esm'), [CC[0], TEST[0]])
        with self.assertRaises(SystemExit):
            chosen(flags=OFF)

    def test_the_table_leaves_the_doors_and_the_rooms_out(self):
        plugins, win = source()
        rows = U.entries(plugins, win, POLICY, L.subrecords)
        manifest = {'unusedDoors': U.manifest_rows(plugins, win, rows, POLICY, L.subrecords, desc)}
        self.assertEqual(manifest['unusedDoors'], {'disabled': ['100:Skyrim.esm', '110:Skyrim.esm'],
                                                   'rooms': ['200:Skyrim.esm', '210:Skyrim.esm', '230:Skyrim.esm']})
        cell = lambda fid: {'cell': '%x:Skyrim.esm' % fid}
        placed = {'%x:Skyrim.esm' % ref: cell(where) for ref, where in (
            (CC[0], SQUARE), (CC[1], CC[2]), (TEST[0], SQUARE), (TEST[1], TEST[2]), (HOUSE[0], SQUARE),
            (HOUSE[1], HOUSE[2]), (ALONE[0], ALONE[1]))}
        self.assertEqual(U.table_drop(placed, manifest), 5)
        self.assertEqual(sorted(placed), ['120:Skyrim.esm', '121:Skyrim.esm'])
        self.assertEqual(U.table_drop(placed, {}), 0)
        with self.assertRaises(SystemExit):
            U.table_drop(placed, manifest)

    def test_the_plugin_as_written(self):
        plugins, source_win = source()
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        rows = U.entries(plugins, source_win, POLICY, L.subrecords)
        for e in rows:
            src = plugins[e.pi]
            made['refr'].append((rn.one(src, e.fid, 'fixture'), U.flags(e), L.pack_subrecords(copied(e)), e))
            ce, we = source_win[b'CELL', src.gid(e.ctx[1])], source_win[b'WRLD', src.gid(e.ctx[0])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
            made['wrld'][src.gid(we.fid)] = (rn.one(src, we.fid, 'fixture'), we.flags, src.data(we), we)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm'], plugins, rn), 'Thornswood-Last.esp', 1)
        win = L.winners(plugins + [final], {b'REFR', b'CELL'})
        manifest = {'unusedDoors': U.manifest_rows(plugins, source_win, rows, POLICY, L.subrecords, desc)}

        def verify(doc=manifest):
            return U.verify(plugins + [final], source_win, win, final, doc, POLICY, L.subrecords, desc, copied)
        self.assertEqual(verify(), [])
        self.assertTrue(verify({}))
        for ref in (CC[0], TEST[0]):
            self.assertTrue(win[b'REFR', ('skyrim.esm', ref)].flags & OFF)
        self.assertEqual(win[b'REFR', ('skyrim.esm', HOUSE[0])].pi, 0)
        win[b'REFR', ('skyrim.esm', CC[0])].flags ^= OFF
        self.assertTrue(verify())


if __name__ == '__main__':
    unittest.main(verbosity=2)
