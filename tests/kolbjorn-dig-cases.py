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
K = L.kolbjorn_dig
POLICY = {'kolbjornDig': {'enabled': True}}
STOPPED = {'quests': {'stopped': [{'quest': '1810b:Dragonborn.esm'}]}}
MINE = 0x01000000   # Dragonborn.esm's own records, after its one master
WORLD, WORLD_CELL, INSIDE = 0x800, 0x801, 0x142ee
OFF_AT_FIRST = {0x179ad, 0x33901, 0x182b0, 0x20e3b}
IN_THE_BARROW = {0x182b1, 0x182b0, 0x20e3b}
SEAL, STAGE2_FLOOR = 0x181c2, 0x20e3c     # the later stages', left alone


def quest_scripts(names):
    return L.vmad_write({'ver': 5, 'fmt': 2, 'scripts': [{'name': K.SCRIPT, 'status': 0, 'props': [
        {'name': name.encode(), 'type': 1, 'status': 1, 'value': {'fid': MINE | fid, 'alias': -1, 'unused': 0}}
        for fid, name in names]}], 'quest': {'unk': 2, 'frags': [], 'file': b'', 'aliases': []}, 'rest': b''})


def source(change=None):
    rows = {fid: ([(b'NAME', struct.pack('<I', 0x3b)), (b'XLRT', struct.pack('<I', MINE | 0x99)),
                   (b'DATA', struct.pack('<6f', fid, 2, 3, 0, 0, 1))], 0x400 | (0x800 if fid in OFF_AT_FIRST else 0))
            for fid in [row[0] for row in K.MARKERS] + [SEAL]}
    rows[STAGE2_FLOOR] = (rows[0x20e3b][0], 0xc00)
    names = [(fid, name) for fid, name, _ in K.MARKERS]
    if change:
        change(rows, names)

    def cell(fid, inside):
        refs = [F.record(b'REFR', MINE | ref, *rows[ref]) for ref in rows
                if (ref in IN_THE_BARROW | {SEAL, STAGE2_FLOOR}) == inside]
        label = struct.pack('<I', MINE | fid)
        return (F.record(b'CELL', MINE | fid, [(b'DATA', b'\1\0' if inside else b'\0\0')]) +
                F.group(label, 6, F.group(label, 8, b''.join(refs))))

    skyrim = F.plugin([F.group(b'STAT', 0, F.record(b'STAT', 0x3b, [(b'EDID', b'XMarker\0')]))])
    zero = struct.pack('<i', 0)
    dragonborn = F.plugin([
        F.group(b'QUST', 0, F.record(b'QUST', MINE | K.QUEST, [(b'EDID', K.QUEST_NAME),
                                                                (b'VMAD', quest_scripts(names))])),
        F.group(b'CELL', 0, F.group(zero, 2, F.group(zero, 3, cell(INSIDE, True)))),
        F.group(b'WRLD', 0, F.record(b'WRLD', MINE | WORLD, [(b'EDID', b'DLC2SolstheimWorld\0')]) +
                F.group(struct.pack('<I', MINE | WORLD), 1, cell(WORLD_CELL, False)))], ['Skyrim.esm'])
    plugins = [L.read_plugin(skyrim, 'Skyrim.esm', 0), L.read_plugin(dragonborn, 'Dragonborn.esm', 1)]
    return plugins, L.winners(plugins, {b'REFR', b'QUST', b'CELL', b'WRLD'})


def entries(change=None, policy=POLICY):
    plugins, win = source(change)
    return K.entries(plugins, win, policy, L.subrecords, L.vmad_parse)


class KolbjornTests(unittest.TestCase):
    def test_without_the_policy_nothing_is_switched(self):
        self.assertEqual(entries(policy={}), [])
        self.assertIsNone(K.receipt({}))
        K.require_stopped({}, {})
        with self.assertRaises(SystemExit):
            K.enabled({'kolbjornDig': {'enabled': False}})

    def test_the_markers_start_as_the_quest_leaves_them(self):
        chosen = {row.fid & 0xffffff: K.flags(row, mode) for row, mode in entries()}
        on = {fid for fid, flags in chosen.items() if not flags & 0x800}
        self.assertEqual(on, OFF_AT_FIRST)
        self.assertEqual(set(chosen) - on, {0x2665a, 0x181c7, 0x181c8, 0x181c9, 0x181ca, 0x182b1})
        # The lower levels stay sealed: their stages' markers are not touched.
        self.assertFalse({SEAL, STAGE2_FLOOR} & set(chosen))

    def test_the_door_never_opens_without_the_hall_floor(self):
        modes = {fid: mode for fid, _, mode in K.MARKERS}
        self.assertEqual((modes[0x181c7], modes[0x20e3b]), ('disable', 'enable'))

    def test_a_changed_marker_or_quest_stops_the_build(self):
        def edit(fid, fields=None, flags=None):
            return lambda rows, names: rows.update({fid: (fields or rows[fid][0], rows[fid][1] if flags is None else flags)})
        for why, change in {
                'gone': lambda rows, names: rows.pop(0x181c7),
                'deleted': edit(0x181c7, flags=0x420),
                'another base': edit(0x181c7, [(b'NAME', struct.pack('<I', 0x3c)), (b'DATA', bytes(24))]),
                'under another marker': edit(0x181c7, [(b'NAME', struct.pack('<I', 0x3b)), (b'XESP', bytes(8)),
                                                       (b'DATA', bytes(24))]),
                'already off': edit(0x181c7, flags=0xc00),
                'already on': edit(0x20e3b, flags=0x400),
                'renamed in the quest': lambda rows, names: names.pop(0)}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(change)

    def test_a_running_dig_quest_stops_the_build(self):
        K.require_stopped(STOPPED, POLICY)
        with self.assertRaises(SystemExit):
            K.require_stopped({'quests': {'stopped': []}}, POLICY)

    def test_the_plugin_as_written_and_remade_from_its_recipe(self):
        plugins, source_win = source()
        src = plugins[1]
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm', 'dragonborn.esm']
        copied = lambda e: L.copy_record(plugins[e.pi], e, rn, None, 'fixture')
        made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
        chosen = K.entries(plugins, source_win, POLICY, L.subrecords, L.vmad_parse)
        for e, mode in chosen:
            made['refr'].append((rn.one(src, e.fid, 'fixture'), K.flags(e, mode), L.pack_subrecords(copied(e)), e))
            ce = source_win[b'CELL', src.gid(e.ctx[1])]
            made['cell'][src.gid(ce.fid)] = (rn.one(src, ce.fid, 'fixture'), ce.flags, src.data(ce), ce)
            if e.ctx[0] is not None:
                we = source_win[b'WRLD', src.gid(e.ctx[0])]
                made['wrld'][src.gid(we.fid)] = (rn.one(src, we.fid, 'fixture'), we.flags, src.data(we), we)
        final = L.read_plugin(L.write_plugin(made, ['Dummy.esm', 'Skyrim.esm', 'Dragonborn.esm'], plugins, rn),
                              'Thornswood-Last.esp', 2)
        recipe, _ = L.make_recipe(final.buf, made, plugins)
        buffers = {p.name.lower(): p.buf for p in plugins}
        self.assertEqual(L.last_recipe.apply(recipe, lambda name: buffers[name.lower()], lambda _: None), final.buf)

        win = L.winners(plugins + [final], {b'REFR'})
        manifest = dict(STOPPED, kolbjornDig=K.receipt(POLICY))

        def verify(rows=win, doc=manifest):
            return K.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, L.vmad_parse, copied)
        self.assertEqual(verify(), [])
        self.assertTrue(verify(doc=STOPPED))
        for e, mode in chosen:
            key = (b'REFR', src.gid(e.fid))
            self.assertEqual(final.gid(win[key].fid), src.gid(e.fid))
            self.assertTrue(verify({k: row for k, row in win.items() if k != key}))
            win[key].flags ^= 0x800
            self.assertTrue(verify())
            win[key].flags ^= 0x800
        self.assertEqual(win[b'REFR', ('dragonborn.esm', SEAL)].pi, 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
