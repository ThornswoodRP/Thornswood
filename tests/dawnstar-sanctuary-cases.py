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
S = L.dawnstar_sanctuary
POLICY = {'dawnstarSanctuary': {'enabled': True}}
TAMRIEL, OUTSIDE, INSIDE = 0x3c, 0x9611, 0x193ee
DOOR, TALK, IN_DOOR, NEIGHBOUR = 0x1951a, 0x19517, 0x19518, 0x64e75


def pos(x):
    return (b'DATA', struct.pack('<6f', x, 113673.2, -13828.6, 0, 0, 1.125))


def rows():
    return {
        DOOR: ([(b'NAME', struct.pack('<I', 0x22f44)), (b'XTEL', struct.pack('<I', IN_DOOR) + bytes(28)),
                pos(31558.7)], 0x800),
        TALK: ([(b'NAME', struct.pack('<I', 0x19516)), pos(31558.7)], 0),
        NEIGHBOUR: ([(b'NAME', struct.pack('<I', 0x64e74)), pos(31489.5)], 0),
    }


def source(change=None, world=TAMRIEL):
    refs = rows()
    if change:
        change(refs)
    zero = struct.pack('<i', 0)

    def cell(fid, members, inside):
        label = struct.pack('<I', fid)
        body = b''.join(F.record(b'REFR', ref, *members[ref]) for ref in members)
        return (F.record(b'CELL', fid, [(b'DATA', b'\1\0' if inside else b'\0\0')]) +
                F.group(label, 6, F.group(label, 8, body)))

    inside = {IN_DOOR: ([(b'NAME', struct.pack('<I', 0x22f44)), (b'XTEL', struct.pack('<I', DOOR) + bytes(28)),
                         pos(1889.7)], 0)}
    skyrim = F.plugin([
        F.group(b'CELL', 0, F.group(zero, 2, F.group(zero, 3, cell(INSIDE, inside, True)))),
        F.group(b'WRLD', 0, F.record(b'WRLD', world, [(b'EDID', b'Tamriel\0')]) +
                F.group(struct.pack('<I', world), 1, cell(OUTSIDE, refs, False)))])
    plugins = [L.read_plugin(skyrim, 'Skyrim.esm', 0)]
    return plugins, L.winners(plugins, {b'REFR', b'CELL', b'WRLD'})


def entries(change=None, policy=POLICY, world=TAMRIEL):
    plugins, win = source(change, world)
    return S.entries(plugins, win, policy, L.subrecords)


class SanctuaryTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(entries(policy={}), [])
        self.assertIsNone(S.receipt({}))
        with self.assertRaises(SystemExit):
            S.enabled({'dawnstarSanctuary': {'enabled': False}})

    def test_the_black_door_comes_on_and_the_talking_door_goes(self):
        chosen = {row.fid & 0xffffff: S.flags(row, mode) for row, mode in entries()}
        self.assertEqual(set(chosen), {DOOR, TALK})
        self.assertFalse(chosen[DOOR] & 0x800)
        self.assertTrue(chosen[TALK] & 0x800)
        self.assertEqual(S.receipt(POLICY), {'enabled': ['1951a:Skyrim.esm'], 'disabled': ['19517:Skyrim.esm']})

    def test_a_changed_door_stops_the_build(self):
        def edit(fid, fields=None, flags=None):
            return lambda refs: refs.update({fid: (fields or refs[fid][0], refs[fid][1] if flags is None else flags)})
        for why, change in {
                'door gone': lambda refs: refs.pop(DOOR),
                'talking door gone': lambda refs: refs.pop(TALK),
                'deleted': edit(DOOR, flags=0x820),
                'another base': edit(TALK, [(b'NAME', struct.pack('<I', 0x22f44)), pos(1)]),
                'under a parent': edit(TALK, [(b'NAME', struct.pack('<I', 0x19516)), (b'XESP', bytes(8)), pos(1)]),
                'leads elsewhere': edit(DOOR, [(b'NAME', struct.pack('<I', 0x22f44)),
                                               (b'XTEL', struct.pack('<I', 0x1234) + bytes(28)), pos(1)]),
                'no way in': edit(DOOR, [(b'NAME', struct.pack('<I', 0x22f44)), pos(1)]),
                'already on': edit(DOOR, flags=0),
                'already off': edit(TALK, flags=0x800)}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(change)
        with self.assertRaises(SystemExit):
            entries(world=0x3d)

    def test_the_plugin_as_written_and_remade_from_its_recipe(self):
        plugins, source_win = source()
        src = plugins[0]
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        chosen = S.entries(plugins, source_win, POLICY, L.subrecords)
        for e, mode in chosen:
            made['refr'].append((rn.one(src, e.fid, 'fixture'), S.flags(e, mode), L.pack_subrecords(copied(e)), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
            we = source_win[b'WRLD', src.gid(e.ctx[0])]
            made['wrld'][src.gid(we.fid)] = (rn.one(src, we.fid, 'fixture'), we.flags, src.data(we), we)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm'], plugins, rn),
                              'Thornswood-Last.esp', 1)
        recipe, _ = L.make_recipe(final.buf, made, plugins)
        buffers = {p.name.lower(): p.buf for p in plugins}
        self.assertEqual(L.last_recipe.apply(recipe, lambda name: buffers[name.lower()], lambda _: None), final.buf)

        win = L.winners(plugins + [final], {b'REFR'})
        manifest = {'dawnstarSanctuary': S.receipt(POLICY)}

        def verify(rows=win, doc=manifest):
            return S.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, copied)
        self.assertEqual(verify(), [])
        self.assertTrue(verify(doc={}))
        for e, mode in chosen:
            key = (b'REFR', src.gid(e.fid))
            self.assertEqual(final.gid(win[key].fid), src.gid(e.fid))
            self.assertTrue(verify({k: row for k, row in win.items() if k != key}))
            win[key].flags ^= 0x800
            self.assertTrue(verify())
            win[key].flags ^= 0x800
        # Nothing else that stands there is touched.
        self.assertEqual(win[b'REFR', ('skyrim.esm', NEIGHBOUR)].pi, 0)
        self.assertEqual(win[b'REFR', ('skyrim.esm', IN_DOOR)].pi, 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
