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
OUTSIDE = {0x2665a, 0x181c7, 0x181c8, 0x181c9, 0x181ca, 0x179ad, 0x33901}
OFF_AT_FIRST = {fid for fid, _, mode in K.MARKERS if mode == 'enable'}
FIRST_FLOOR, FIRST_DEAD = 0x20e3b, 0x289b7     # the first dig's: its floor stays off and its dead stand already


def quest_scripts(names):
    return L.vmad_write({'ver': 5, 'fmt': 2, 'scripts': [{'name': K.SCRIPT, 'status': 0, 'props': [
        {'name': name.encode(), 'type': 1, 'status': 1, 'value': {'fid': MINE | fid, 'alias': -1, 'unused': 0}}
        for fid, name in names]}], 'quest': {'unk': 2, 'frags': [], 'file': b'', 'aliases': []}, 'rest': b''})


def placed(fid, base, off, extra=()):
    return ([(b'NAME', struct.pack('<I', base)), *extra, (b'DATA', struct.pack('<6f', fid, 2, 3, 0, 0, 1))],
            0x400 | (0x800 if off else 0))


def ties(*by):
    return [(b'XAPD', b'\0')] + [(b'XAPR', struct.pack('<If', MINE | fid, 0)) for fid in by]


def link(keyword, to):
    return b'XLKR', struct.pack('<II', keyword[1], MINE | to)


def follows(parent):
    return b'XESP', struct.pack('<II', MINE | parent, 0)


def standing(fid, base, z, extra=()):
    return [(b'NAME', struct.pack('<I', base)), *extra, (b'DATA', struct.pack('<6f', fid, 2, z, 0, 0, 1))], 0x400


def way_out():
    return {K.STAIR: standing(K.STAIR, MINE | K.STAIR_BASE[1], K.STAIR_LOW),
            K.LEVER: standing(K.LEVER, K.LEVER_BASE[1], 396, [
                *ties(0x18166), follows(K.STAIR), link(K.LINK_HATCH, K.HATCH_MARKER), link(K.LINK_STAIR, K.STAIR)]),
            K.HATCH_MARKER: standing(K.HATCH_MARKER, 0x3b, 1152),
            K.HATCH: standing(K.HATCH, 0x24f07, 1136, [follows(K.HATCH_MARKER)])}


def source(change=None):
    rows = {fid: placed(fid, 0x3b, fid in OFF_AT_FIRST, [(b'XLRT', struct.pack('<I', MINE | 0x99))])
            for fid, _, _ in K.MARKERS}
    rows.update({fid: placed(fid, base, False, [(b'XTRI', struct.pack('<I', 49))]) for fid, base in K.SPENT})
    rows[K.UNTIED] = placed(K.UNTIED, K.UNTIED_BASE, False, ties(*K.UNTIED_FROM))
    rows[FIRST_FLOOR], rows[FIRST_DEAD] = placed(FIRST_FLOOR, 0x3b, True), placed(FIRST_DEAD, 0x3b, False)
    rows.update(way_out())
    names = [(fid, name) for fid, name, _ in K.MARKERS]
    if change:
        change(rows, names)

    def cell(fid, inside):
        refs = [F.record(b'REFR', MINE | ref, *rows[ref]) for ref in rows
                if (ref not in OUTSIDE) == inside]
        label = struct.pack('<I', MINE | fid)
        return (F.record(b'CELL', MINE | fid, [(b'DATA', b'\1\0' if inside else b'\0\0')]) +
                F.group(label, 6, F.group(label, 8, b''.join(refs))))

    skyrim = F.plugin([F.group(b'STAT', 0, b''.join(
        F.record(b'STAT', base, [(b'EDID', b'Base%x\0' % base)]) for base in sorted({0x3b, K.UNTIED_BASE, K.LEVER_BASE[1], K.STAIR_PLAIN[1]} | {b for _, b in K.SPENT})))])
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

    def test_everything_starts_as_the_finished_quest_leaves_it(self):
        chosen = {row.fid & 0xffffff: K.flags(row, mode) for row, mode in entries()}
        on = {fid for fid, flags in chosen.items() if not flags & 0x800}
        self.assertEqual(on, OFF_AT_FIRST | {K.UNTIED, K.STAIR, K.LEVER})
        self.assertEqual(set(chosen) - on, {0x2665a, 0x181c7, 0x181c8, 0x181c9, 0x181ca,  # the ash outside
                                            0x182b1, 0x181c2, 0x181c3, 0x181c4} |         # and inside, dig by dig
                         {fid for fid, _ in K.SPENT})
        self.assertEqual({int(ref.split(':')[0], 16) for refs in K.receipt(POLICY).values() for ref in refs}, set(chosen))

    def test_the_catacomb_gate_is_let_go_of_the_fight_and_keeps_the_rest(self):
        plugins, win = source()
        row = win[b'REFR', ('dragonborn.esm', K.UNTIED)]
        fields = L.subrecords(plugins[1].data(row))
        self.assertEqual([t for t, _ in fields], [b'NAME', b'XAPD', b'XAPR', b'XAPR', b'DATA'])
        self.assertEqual(K.fields_of(fields, 'untie', None), [fields[0], fields[-1]])
        self.assertEqual(K.fields_of(fields, 'disable', None), fields)

    def test_the_stair_stands_raised_and_shows_when_the_lever_takes_the_hatch(self):
        plugins, win = source()
        number = {K.STAIR_PLAIN: 0xb87c6, ('dragonborn.esm', K.HATCH_MARKER): MINE | K.HATCH_MARKER,
                  K.LINK_STAIR: K.LINK_STAIR[1]}.__getitem__

        def made(fid, mode):
            return K.fields_of(L.subrecords(plugins[1].data(win[b'REFR', ('dragonborn.esm', fid)])), mode, number)
        self.assertEqual(made(K.STAIR, 'stair'), [
            (b'NAME', struct.pack('<I', 0xb87c6)), (b'XESP', struct.pack('<II', MINE | K.HATCH_MARKER, 1)),
            (b'DATA', struct.pack('<6f', K.STAIR, 2, 1144, 0, 0, 1))])
        # Still pulled by the lever, still told which marker to switch off, and no longer hidden with the stair.
        lever = made(K.LEVER, 'lever')
        self.assertEqual([t for t, _ in lever], [b'NAME', b'XAPD', b'XAPR', b'XLKR', b'DATA'])
        self.assertEqual(lever[3], link(K.LINK_HATCH, K.HATCH_MARKER))

    def test_one_floor_in_the_main_hall_and_every_later_digs_dead(self):
        floors = [name for _, name, mode in K.MARKERS if name.endswith('MainRoomDebris')]
        self.assertEqual(floors, ['DLC2dunKolbjornInt_Stage04_MainRoomDebris'])
        dead = {name.split('_')[1] for _, name, mode in K.MARKERS if name.endswith('DraugrAndMiners') and mode == 'enable'}
        self.assertEqual(dead, {'Stage02', 'Stage03', 'Stage04'})

    def test_the_cast_and_the_catalogue_see_the_same_state(self):
        """Neither reads the last plugin, so each is told what it switches."""
        C = load('fixture_cast', 'scripts/dev/Build-CastTable.py')
        ref = '%x:Dragonborn.esm'.__mod__
        dead, gone, own = '1dbb0:Dragonborn.esm', '1dbb1:Dragonborn.esm', '1dbb2:Dragonborn.esm'
        tables = {tag: {} for tag in C.WANTED}
        tables[b'REFR'] = {ref(fid): {'disabled': True} for fid in OFF_AT_FIRST}
        tables[b'ACHR'] = {dead: {'enableParent': ref(0x289b4)},                      # under the last dig's marker
                           gone: {'enableParent': ref(0x181c2)},                      # under ash that goes
                           own: {'disabled': True, 'enableParent': ref(0x289b4)}}     # switched off by itself
        off = lambda: [C.Cast(tables).off(name) for name in (dead, gone, own)]
        K.switch(tables[b'REFR'], {})
        self.assertEqual(off(), [True, False, True])
        K.switch(tables[b'REFR'], POLICY)
        self.assertEqual(off(), [False, True, True])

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
                'already on': edit(0x20e3e, flags=0x400),
                'a gate that is another thing': lambda rows, names: rows.update({0x18142: placed(0x18142, 0x3b, False)}),
                'a gate something else moves too': lambda rows, names: rows.update(
                    {K.UNTIED: placed(K.UNTIED, K.UNTIED_BASE, False, ties(*K.UNTIED_FROM, 0x99))}),
                'a stair that has a script no more': lambda rows, names: rows.update(
                    {K.STAIR: standing(K.STAIR, K.STAIR_PLAIN[1], K.STAIR_LOW)}),
                'a stair that moved': lambda rows, names: rows.update(
                    {K.STAIR: standing(K.STAIR, MINE | K.STAIR_BASE[1], K.STAIR_HIGH)}),
                'a lever that opens something else': lambda rows, names: rows.update(
                    {K.LEVER: standing(K.LEVER, K.LEVER_BASE[1], 396, [follows(K.STAIR), link(K.LINK_HATCH, 0x99),
                                                                       link(K.LINK_STAIR, K.STAIR)])}),
                'a hatch of its own': lambda rows, names: rows.update({K.HATCH: standing(K.HATCH, 0x24f07, 1136)}),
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
            made['refr'].append((rn.one(src, e.fid, 'fixture'), K.flags(e, mode), L.pack_subrecords(K.fields_of(copied(e), mode, rn.gid)), e))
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
            return K.verify(plugins + [final], source_win, rows, final, doc, POLICY, L.subrecords, L.vmad_parse, copied,
                            rn.gid)
        self.assertEqual(verify(), [])
        self.assertTrue(verify(doc=STOPPED))
        for e, mode in chosen:
            key = (b'REFR', src.gid(e.fid))
            self.assertEqual(final.gid(win[key].fid), src.gid(e.fid))
            self.assertTrue(verify({k: row for k, row in win.items() if k != key}))
            win[key].flags ^= 0x800
            self.assertTrue(verify())
            win[key].flags ^= 0x800
        for left in (FIRST_FLOOR, FIRST_DEAD):
            self.assertEqual(win[b'REFR', ('dragonborn.esm', left)].pi, 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
