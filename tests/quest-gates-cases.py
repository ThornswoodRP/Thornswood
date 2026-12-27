"""Synthetic plugins through the real last plugin builder; no game files."""
import importlib.util
import pathlib
import struct
import sys
import types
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
D = load('fixture_copies', 'scripts/mods/dungeon_copies.py')
K = L.quest_gates
POLICY = {'questGates': {'enabled': True}}
STOPPED = {'quests': {'stopped': [{'quest': '%x:Skyrim.esm' % quest} for _, _, quest, _ in K.PLACES]}}
OFF, GONE = 0x800, 0x20
DOOR, PLANE, ROOM = 0xa5e6a, 0x109db7, 0xa5a71  # Geirmund's Hall
POLE, FIRST_POLE = 0x96d80, 0x96d83  # Potema's Catacombs
LEVER = 0xa5df2


def activated_by(fid):
    return b'XAPR', struct.pack('<If', fid, 0.25)


def source(change=None, moved=None):
    """A master with every place's room and gates as they were read. change is
    {reference: (fields added, flags, base)}, moved a gate that stands in
    another room."""
    rooms = []
    for _, room, _, gates in K.PLACES:
        members = b''
        for fid, base in gates:
            more, flags, other = (change or {}).get(fid, ([], 0, None))
            fields = [(b'NAME', struct.pack('<I', other or base))] + list(more)
            if base == K.POLES and fid != FIRST_POLE:
                fields.append(activated_by(FIRST_POLE))
            members += F.record(b'REFR', fid if fid != moved else 0xfffff, fields + [(b'DATA', bytes(24))], flags)
        if room == ROOM:
            members += F.record(b'REFR', LEVER, [(b'NAME', struct.pack('<I', 0x1234)), (b'DATA', bytes(24))])
        if room == 0x15226 and moved:
            members += F.record(b'REFR', moved, [(b'NAME', struct.pack('<I', K.SMALL_DOOR)), (b'DATA', bytes(24))])
        label = struct.pack('<I', room)
        rooms.append(F.record(b'CELL', room, [(b'EDID', b'Room\0'), (b'DATA', b'\1\0')]) +
                     F.group(label, 6, F.group(label, 8, members)))
    block = F.group(struct.pack('<I', 0), 2, F.group(struct.pack('<I', 0), 3, b''.join(rooms)))
    plugins = [L.read_plugin(F.plugin([F.group(b'CELL', 0, block)]), 'Skyrim.esm', 0)]
    return plugins, L.winners(plugins, {b'REFR', b'CELL'})


def entries(policy=POLICY, **change):
    plugins, win = source(**change)
    return K.entries(plugins, win, policy, L.subrecords)


class QuestGateTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(entries(policy={}), [])
        self.assertIsNone(K.receipt({}))
        self.assertEqual(K.refs({}), [])
        K.require_stopped({}, {})
        with self.assertRaises(SystemExit):
            K.enabled({'questGates': {'enabled': False}})

    def test_every_gate_is_switched_off(self):
        chosen = entries()
        self.assertEqual([row.fid & 0xffffff for row in chosen], [fid for _, fid in K.refs(POLICY)])
        self.assertEqual(len(chosen), 15)
        self.assertTrue(all(K.flags(row) & OFF for row in chosen))
        self.assertIn('a5e6a:Skyrim.esm', K.receipt(POLICY)['disabled'])

    def test_a_quest_that_still_runs_stops_the_build(self):
        K.require_stopped(STOPPED, POLICY)
        for at in range(len(K.PLACES)):
            rest = [row for i, row in enumerate(STOPPED['quests']['stopped']) if i != at]
            with self.subTest(K.PLACES[at][0]), self.assertRaises(SystemExit):
                K.require_stopped({'quests': {'stopped': rest}}, POLICY)

    def test_a_changed_gate_stops_the_build(self):
        for why, change in {
                'missing or in another room': {'moved': DOOR},
                'deleted': {'change': {DOOR: ([], GONE, None)}},
                'already off': {'change': {DOOR: ([], OFF, None)}},
                'another base': {'change': {DOOR: ([], 0, 0x1234)}},
                'follows a marker': {'change': {DOOR: ([(b'XESP', struct.pack('<II', LEVER, 0))], 0, None)}},
                'a lever opens it': {'change': {DOOR: ([activated_by(LEVER)], 0, None)}}}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(**change)

    def test_the_plugin_as_written(self):
        plugins, source_win = source()
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        for e in K.entries(plugins, source_win, POLICY, L.subrecords):
            src = plugins[e.pi]
            made['refr'].append((rn.one(src, e.fid, 'fixture'), K.flags(e), L.pack_subrecords(copied(e)), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm'], plugins, rn),
                              'Thornswood-Last.esp', len(plugins))
        win = L.winners(plugins + [final], {b'REFR'})
        manifest = dict(STOPPED, questGates=K.receipt(POLICY))

        def verify(rows=win, doc=manifest):
            return K.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, copied)
        self.assertEqual(verify(), [])
        self.assertTrue(verify(doc=STOPPED))
        key = (b'REFR', ('skyrim.esm', DOOR))
        self.assertEqual(win[key].pi, final.index)
        self.assertTrue(win[key].flags & OFF)
        self.assertTrue(verify({k: row for k, row in win.items() if k != key}))
        win[key].flags ^= OFF
        self.assertTrue(verify())
        # The lever of the way out is not touched.
        self.assertEqual(win[b'REFR', ('skyrim.esm', LEVER)].pi, 0)

    def test_a_tier_copy_has_the_gates_switched_off_too(self):
        # What of a walk open_gates and copied read, and copy_ref's own part left out.
        row = lambda: types.SimpleNamespace(tag=b'REFR', flags=0)
        w = types.SimpleNamespace(names=['skyrim.esm'], refs={f: (None, row(), ROOM, 9) for f in (DOOR, LEVER)},
                                  npcs={}, by_cell={ROOM: []}, members=lambda room: [room])
        gates = D.open_gates(L, w, POLICY)
        self.assertLessEqual({DOOR, PLANE}, gates)
        self.assertEqual(D.open_gates(L, w, {}), set())
        whole, D.copy_ref = D.copy_ref, lambda w, src, e, *rest: (b'', e.flags)
        try:
            made = D.copied(w, {}, {'name': 'Hall', 'tiers': [1, 2]}, 2, {}, [DOOR, LEVER], {ROOM: 1},
                            None, L, 'Hall tier 2', gates)
        finally:
            D.copy_ref = whole
        self.assertEqual([(f, flags) for f, _, _, _, flags, _ in made], [(DOOR, OFF), (LEVER, 0)])


if __name__ == '__main__':
    unittest.main(verbosity=2)
