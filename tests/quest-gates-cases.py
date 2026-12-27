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
STOPPED = {'quests': {'stopped': [{'quest': '%x:%s' % (place.quest, place.owner)} for place in K.PLACES]}}
OFF, GONE = 0x800, 0x20
DOOR, PLANE, ROOM = 0xa5e6a, 0x109db7, 0xa5a71  # Geirmund's Hall
POLE, FIRST_POLE = 0x96d80, 0x96d83  # Potema's Catacombs
LEVER = 0xa5df2
HIGH_GATE, OPENER = 0xb33e6, 0x63ea6  # High Gate Ruins, and the mark its boss's script opened it by
BOULDERS, QUEST_MARK = 0x2f69, 0x2f66  # Dimhollow Crypt
ROCKS_MARK = 0xc6bad  # Ilinalta's Deep
FILES = ('Skyrim.esm', 'Dawnguard.esm')


def activated_by(fid):
    return b'XAPR', struct.pack('<If', fid, 0.25)


def follows(marker, opposite):
    return b'XESP', struct.pack('<II', marker, opposite)


def master(at, change, moved):
    """The file at that place in FILES, with its places' rooms and gates as
    they were read."""
    own, rooms = at << 24, []
    for place in K.PLACES:
        if place.owner != FILES[at].lower():
            continue
        members = b''
        for gate in place.gates:
            more, flags, base = change.get(gate.ref, (None, None, None))
            fields = [(b'NAME', struct.pack('<I', base or gate.base))]
            if more is None:
                more = [activated_by(own | mover) for mover in gate.movers] if gate.how == K.OFF else \
                    [follows(own | mover, 1) for mover in gate.movers]
                if gate.base == K.POLES and gate.ref != FIRST_POLE:
                    more.append(activated_by(FIRST_POLE))
            if flags is None:
                flags = OFF if gate.how == K.ON else 0
            members += F.record(b'REFR', own | (gate.ref if gate.ref != moved else 0xfffff),
                                fields + list(more) + [(b'DATA', bytes(24))], flags)
        if place.room == ROOM:
            members += F.record(b'REFR', LEVER, [(b'NAME', struct.pack('<I', 0x1234)), (b'DATA', bytes(24))])
        if place.room == 0x15226 and moved:
            members += F.record(b'REFR', moved, [(b'NAME', struct.pack('<I', K.SMALL_DOOR)), (b'DATA', bytes(24))])
        room = own | place.room
        label = struct.pack('<I', room)
        rooms.append(F.record(b'CELL', room, [(b'EDID', b'Room\0'), (b'DATA', b'\1\0')]) +
                     F.group(label, 6, F.group(label, 8, members)))
    block = F.group(struct.pack('<I', 0), 2, F.group(struct.pack('<I', 0), 3, b''.join(rooms)))
    return F.plugin([F.group(b'CELL', 0, block)], *([FILES[:at]] if at else []))


def source(change=None, moved=None):
    """The masters with every gate as it was read. change is {reference:
    (its fields beside its base, its flags, its base)}, each None for as it
    was read, and moved a gate that stands in another room."""
    plugins = [L.read_plugin(master(at, change or {}, moved), name, at) for at, name in enumerate(FILES)]
    return plugins, L.winners(plugins, {b'REFR', b'CELL'})


def entries(policy=POLICY, **change):
    plugins, win = source(**change)
    return K.entries(plugins, win, policy, L.subrecords)


class QuestGateTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(entries(policy={}), [])
        self.assertIsNone(K.receipt({}))
        self.assertEqual(K.refs({}), {})
        K.require_stopped({}, {})
        with self.assertRaises(SystemExit):
            K.enabled({'questGates': {'enabled': False}})

    def test_every_way_is_opened(self):
        chosen = entries()
        self.assertEqual([(row.fid & 0xffffff, how) for row, how in chosen],
                         [(fid, how) for (_, fid), how in K.refs(POLICY).items()])
        self.assertEqual(len(chosen), 34)
        done = K.receipt(POLICY)
        self.assertEqual(done['enabled'], ['c6bad:Skyrim.esm'])
        self.assertLessEqual({'a5e6a:Skyrim.esm', 'f7d:Dawnguard.esm', '2f69:Dawnguard.esm'}, set(done['disabled']))
        for row, how in chosen:
            flags, pairs = K.changed(how, row.flags, [follows(QUEST_MARK, 1)])
            self.assertEqual(bool(flags & OFF), how != K.ON)
            # Only what stood by a marker gives its marker up.
            self.assertEqual(pairs == [], how == K.FREED)

    def test_a_quest_that_still_runs_stops_the_build(self):
        K.require_stopped(STOPPED, POLICY)
        for at in range(len(K.PLACES)):
            rest = [row for i, row in enumerate(STOPPED['quests']['stopped']) if i != at]
            with self.subTest(K.PLACES[at][0]), self.assertRaises(SystemExit):
                K.require_stopped({'quests': {'stopped': rest}}, POLICY)

    def test_a_changed_gate_stops_the_build(self):
        for why, change in {
                'missing or in another room': {'moved': DOOR},
                'deleted': {'change': {DOOR: (None, GONE, None)}},
                'already off': {'change': {DOOR: (None, OFF, None)}},
                'another base': {'change': {DOOR: (None, None, 0x1234)}},
                'follows a marker': {'change': {DOOR: ([follows(LEVER, 0)], None, None)}},
                'a lever opens it': {'change': {DOOR: ([activated_by(LEVER)], None, None)}},
                'a lever opens it beside its boss': {
                    'change': {HIGH_GATE: ([activated_by(OPENER), activated_by(LEVER)], None, None)}},
                'the boulders lie there for good': {'change': {BOULDERS: ([], None, None)}},
                'the boulders come with the quest': {
                    'change': {BOULDERS: ([follows(1 << 24 | QUEST_MARK, 0)], None, None)}},
                'the boulders follow something else': {
                    'change': {BOULDERS: ([follows(LEVER, 1)], None, None)}},
                'the rocks are gone already': {'change': {ROCKS_MARK: (None, 0, None)}}}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(**change)

    def test_the_plugin_as_written(self):
        plugins, source_win = source()
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm', 'dawnguard.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        for e, how in K.entries(plugins, source_win, POLICY, L.subrecords):
            src = plugins[e.pi]
            flags, pairs = K.changed(how, e.flags, copied(e))
            made['refr'].append((rn.one(src, e.fid, 'fixture'), flags, L.pack_subrecords(pairs), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm', 'Dawnguard.esm'], plugins, rn),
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
        # The boulders no longer follow the quest's marker, which stays off.
        rocks = win[b'REFR', ('dawnguard.esm', BOULDERS)]
        self.assertEqual([t for t, _ in L.subrecords(final.data(rocks))], [b'NAME', b'DATA'])
        self.assertNotIn((b'REFR', ('dawnguard.esm', QUEST_MARK)), win)
        self.assertFalse(win[b'REFR', ('skyrim.esm', ROCKS_MARK)].flags & OFF)
        win[key].flags ^= OFF
        self.assertTrue(verify())
        # The lever of the way out is not touched.
        self.assertEqual(win[b'REFR', ('skyrim.esm', LEVER)].pi, 0)

    def test_a_tier_copy_has_its_ways_open_too(self):
        # What of a walk open_gates and copied read, and copy_ref's own part left out.
        rocks = 1 << 24 | BOULDERS
        flags = {DOOR: 0, LEVER: 0, rocks: 0, ROCKS_MARK: OFF}
        row = lambda f: types.SimpleNamespace(tag=b'REFR', flags=flags[f])
        w = types.SimpleNamespace(names=['skyrim.esm', 'dawnguard.esm'],
                                  refs={f: (None, row(f), ROOM, 9) for f in flags},
                                  npcs={}, by_cell={ROOM: []}, members=lambda room: [room])
        gates = D.open_gates(L, w, POLICY)
        self.assertLessEqual({DOOR, PLANE, rocks}, set(gates))
        self.assertEqual(D.open_gates(L, w, {}), {})
        fields = [(b'NAME', bytes(4)), follows(1 << 24 | QUEST_MARK, 1)]
        whole, D.copy_ref = D.copy_ref, lambda w, src, e, *rest: (D.pack(fields), e.flags)
        try:
            made = D.copied(w, {}, {'name': 'Hall', 'tiers': [1, 2]}, 2, {}, sorted(flags), {ROOM: 1},
                            None, L, 'Hall tier 2', gates)
        finally:
            D.copy_ref = whole
        got = {f: (f_flags, D.subrecords(data)) for f, _, _, _, f_flags, data in made}
        self.assertEqual(got, {DOOR: (OFF, fields), LEVER: (0, fields), rocks: (OFF, fields[:1]),
                               ROCKS_MARK: (0, fields)})


if __name__ == '__main__':
    unittest.main(verbosity=2)
