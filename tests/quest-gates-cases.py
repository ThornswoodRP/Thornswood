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
STOPPED = {'quests': {'stopped': [{'quest': '%x:%s' % (place.quest, place.owner)} for place in K.PLACES
                                  if place.quest is not None]}}
OFF, GONE = 0x800, 0x20
DOOR, PLANE, ROOM = 0xa5e6a, 0x109db7, 0xa5a71  # Geirmund's Hall
POLE, FIRST_POLE = 0x96d80, 0x96d83  # Potema's Catacombs
LEVER = 0xa5df2
HIGH_GATE, OPENER = 0xb33e6, 0x63ea6  # High Gate Ruins, and the mark its boss's script opened it by
BOULDERS, QUEST_MARK = 0x2f69, 0x2f66  # Dimhollow Crypt
ROCKS_MARK = 0xc6bad  # Ilinalta's Deep
SHAFT, SHAFT_LEVER = 0xea269, 0x18026  # Angarvunde
LOCKED, STAIR, CLIFF = 0x1ed31, 0x1de68, 0x27193  # Mzulft, Fahlbtharz and Ashfallow Citadel
FILES = ('Skyrim.esm', 'Dawnguard.esm', 'Dragonborn.esm')


def locked():
    return b'XLOC', struct.pack('<B3xIB3x8x', 255, 0, 0)


def raised(is_open=1):
    # One script with the one property that matters, as Skyrim writes it.
    name = b'default2StateActivator'
    return b'VMAD', struct.pack('<hhHH', 5, 2, 1, len(name)) + name + b'\0\x01\0\x06\0isOpen\x05\x01' + bytes([is_open])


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
            fields = [(b'NAME', struct.pack('<I', base or ((own if gate.own else 0) | gate.base)))]
            if more is None:
                freed = gate.how == K.FREED
                more = [follows(own | gate.movers[0], int(gate.opposite))] if freed else []
                more += [activated_by(own | mover) for mover in gate.movers[freed:]]
                more += {K.UNLOCKED: [locked()], K.LOWERED: [raised()]}.get(gate.how, [])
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
        self.assertEqual(len(chosen), 188)
        done = K.receipt(POLICY)
        self.assertEqual(done['enabled'][:2], ['c6bad:Skyrim.esm', '10f7c7:Skyrim.esm'])
        self.assertEqual(len(done['enabled']), 2 + len(K.PLATFORMS))
        self.assertLessEqual({'1ed31:Skyrim.esm', '1de68:Dragonborn.esm', 'ea269:Skyrim.esm'}, set(done['changed']))
        self.assertLessEqual({'a5e6a:Skyrim.esm', 'f7d:Dawnguard.esm', '2f69:Dawnguard.esm'}, set(done['disabled']))
        for row, how in chosen:
            flags, pairs = K.changed(how, row.flags, [follows(QUEST_MARK, 1)], lambda fid: fid)
            self.assertEqual(bool(flags & OFF), how in (K.OFF, K.FREED))
            # Only what stood by a marker gives its marker up.
            self.assertEqual(pairs == [], how == K.FREED)

    def test_what_each_way_changes(self):
        has = [follows(QUEST_MARK, 1), raised(), locked(), (b'XAPD', b'\0'), activated_by(LEVER)]

        def kept(how, flags=0):
            return K.changed(how, flags, has, lambda fid: 1 << 24 | fid)
        self.assertEqual(kept(K.OFF), (OFF, has))
        self.assertEqual(kept(K.FREED), (OFF, has[1:]))
        # Nothing makes a floor vanish, or raises a stair, once it is there.
        self.assertEqual(kept(K.ON, OFF), (0, has[:3]))
        self.assertEqual(kept(K.LOWERED), (0, [has[0], raised(0), has[2]]))
        self.assertEqual(kept(K.UNLOCKED), (0, has[:2] + has[3:]))
        self.assertEqual(kept((K.BY_LEVER, SHAFT_LEVER)), (0, has[:4] + [activated_by(1 << 24 | SHAFT_LEVER)]))

    def test_a_quest_that_still_runs_stops_the_build(self):
        K.require_stopped(STOPPED, POLICY)
        for quest in {row['quest'] for row in STOPPED['quests']['stopped']}:
            rest = [row for row in STOPPED['quests']['stopped'] if row['quest'] != quest]
            with self.subTest(quest), self.assertRaises(SystemExit):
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
                'the door has no lock': {'change': {LOCKED: ([], None, None)}},
                'the stair starts lowered': {'change': {STAIR: ([raised(0)], None, None)}},
                'nothing moves the shaft': {'change': {SHAFT: ([], None, None)}},
                'the cliff stands without its marker': {
                    'change': {CLIFF: ([follows(2 << 24 | 0x271cb, 1)], None, None)}},
                'the rocks are gone already': {'change': {ROCKS_MARK: (None, 0, None)}}}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(**change)

    def test_the_plugin_as_written(self):
        plugins, source_win = source()
        rn = L.Renumber()
        rn.masters = ['dummy.esm'] + [name.lower() for name in FILES]
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        numbered = lambda e, fid: rn.one(plugins[e.pi], (e.fid & 0xff000000) | fid, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        for e, how in K.entries(plugins, source_win, POLICY, L.subrecords):
            src = plugins[e.pi]
            flags, pairs = K.changed(how, e.flags, copied(e), lambda fid: numbered(e, fid))
            made['refr'].append((rn.one(src, e.fid, 'fixture'), flags, L.pack_subrecords(pairs), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', *FILES], plugins, rn),
                              'Thornswood-Last.esp', len(plugins))
        win = L.winners(plugins + [final], {b'REFR'})
        manifest = dict(STOPPED, questGates=K.receipt(POLICY))

        def verify(rows=win, doc=manifest):
            return K.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, copied, numbered)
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
        # The shaft's stairs answer to the lever, in this file's own numbers.
        shaft = win[b'REFR', ('skyrim.esm', SHAFT)]
        self.assertIn(activated_by(1 << 24 | SHAFT_LEVER), list(L.subrecords(final.data(shaft))))
        win[key].flags ^= OFF
        self.assertTrue(verify())
        # The lever of the way out is not touched.
        self.assertEqual(win[b'REFR', ('skyrim.esm', LEVER)].pi, 0)

    def test_a_tier_copy_has_its_ways_open_too(self):
        # What of a walk open_gates and copied read, and copy_ref's own part left out.
        rocks = 1 << 24 | BOULDERS
        flags = {DOOR: 0, LEVER: 0, rocks: 0, ROCKS_MARK: OFF}
        row = lambda f: types.SimpleNamespace(tag=b'REFR', flags=flags[f])
        w = types.SimpleNamespace(names=[name.lower() for name in FILES],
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

    def test_a_copy_answers_to_its_own_lever(self):
        w = types.SimpleNamespace(refs={SHAFT: (None, types.SimpleNamespace(tag=b'REFR', flags=0), 0x152c1, 9)},
                                  npcs={}, by_cell={0x152c1: []}, members=lambda room: [room])
        whole, D.copy_ref = D.copy_ref, lambda *args: (D.pack([activated_by(LEVER)]), 0)
        try:
            made = D.copied(w, {}, {'name': 'Angarvunde', 'tiers': [1, 2]}, 2, {SHAFT_LEVER: 0x5123456}, [SHAFT],
                            {0x152c1: 1}, None, L, 'Angarvunde tier 2', {SHAFT: (K.BY_LEVER, SHAFT_LEVER)})
        finally:
            D.copy_ref = whole
        self.assertEqual(D.subrecords(made[0][5]), [activated_by(0x5123456)])


if __name__ == '__main__':
    unittest.main(verbosity=2)
