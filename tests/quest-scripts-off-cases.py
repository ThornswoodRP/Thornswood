"""Synthetic plugins through the real last plugin builder; no game files."""
import copy
import importlib.util
import json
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
POLICY = json.loads((ROOT / 'game/data/last-plugin-policy.json').read_text(encoding='utf-8'))
ROWS = POLICY['questScriptsOff']['quests']
MOD, GONE, KEPT = 'Playable Rieklings.esp', b'RieklingRaceController', b'GenericRaceController'
QUEST, NPC, OTHER = 0x2979f, 0xbff3b, 0x30000
OWN = 0x02000000  # the mod's own index: it has two masters


def obj(fid):
    return {'fid': fid, 'alias': -1, 'unused': 0}


def prop(name, kind, value):
    return {'name': name, 'type': kind, 'status': 1, 'value': value}


def scripts(fid):
    """The two scripts, the shipped one with a property of every kind."""
    return [
        {'name': KEPT, 'status': 0, 'props': [
            prop(b'PlayableRaceList', 1, obj(0x01000d62)), prop(b'Title', 2, b'Riekling'),
            prop(b'Count', 3, struct.pack('<i', -7)), prop(b'Scale', 4, struct.pack('<f', 0.55)),
            prop(b'Ready', 5, b'\x01'), prop(b'HeadParts', 11, [obj(OWN | 0x801), obj(0x00000d64)]),
            prop(b'Names', 12, [b'one', b'two'])]},
        {'name': GONE, 'status': 0, 'props': [
            prop(b'HeadPartsBlue', 1, obj(OWN | 0x802)), prop(b'raceController', 1, obj(OWN | fid))]}]


def quest(fid, edid, listed):
    """Stage fragments and an alias with a script of its own follow the
    quest's scripts, as they do in the game's records."""
    tree = {'ver': 5, 'fmt': 2, 'scripts': listed, 'rest': b'', 'quest': {
        'unk': 2, 'file': b'QF_Riekling', 'frags': [(10, 0, bytes(4), 1, b'QF_Riekling', b'Fragment_0')],
        'aliases': [{'obj': dict(obj(OWN | fid), alias=0), 'ver': 5, 'fmt': 2, 'scripts': [
            {'name': b'AliasScript', 'status': 0, 'props': [prop(b'Owner', 1, obj(OWN | fid))]}]}]}}
    return F.record(b'QUST', OWN | fid, [
        (b'EDID', edid + b'\0'), (b'VMAD', L.vmad_write(tree)), (b'FULL', b'Riekling Race Controller\0'),
        (b'DNAM', struct.pack('<HBBII', 0x111, 0, 0, 0, 0)), (b'NEXT', b''), (b'ANAM', struct.pack('<I', 1))])


def source(first=None, edid=b'RieklingRaceController', turned=False):
    """The mod's three quests over two masters. first is the first quest's
    script list, turned has the missing script listed first."""
    listed = scripts(QUEST) if first is None else first
    rows = [quest(QUEST, edid, listed[::-1] if turned else listed),
            quest(NPC, b'RieklingRaceControllerNPC', scripts(NPC)),
            quest(OTHER, b'AnotherQuest', scripts(OTHER))]
    plugins = [L.read_plugin(F.plugin([]), 'Skyrim.esm', 0),
               L.read_plugin(F.plugin([], masters=['Skyrim.esm']), 'RaceCompatibility.esm', 1),
               L.read_plugin(F.plugin([F.group(b'QUST', 0, b''.join(rows))],
                                      masters=['Skyrim.esm', 'RaceCompatibility.esm']), MOD, 2)]
    return plugins, L.winners(plugins, {b'QUST'})


def entries(policy=POLICY, taken=(), **change):
    plugins, win = source(**change)
    return L.scripts_off_entries(policy, plugins, win, set(taken))


def policy(*rows):
    return {'questScriptsOff': {'quests': list(rows)}}


def tree_of(pairs):
    return L.vmad_parse(dict(pairs)[b'VMAD'], True)


class QuestScriptsOffTests(unittest.TestCase):
    def test_the_policy_names_the_two_quests_and_the_script(self):
        self.assertEqual([(r['quest'], r['edid'], r['script']) for r in ROWS], [
            ('2979f:' + MOD, 'RieklingRaceController', 'RieklingRaceController'),
            ('bff3b:' + MOD, 'RieklingRaceControllerNPC', 'RieklingRaceController')])
        self.assertEqual([e.fid & 0xffffff for e, _ in entries()], [QUEST, NPC])
        self.assertEqual(entries(policy={}), [])

    def test_only_that_script_goes(self):
        for turned in (False, True):
            plugins, win = source(turned=turned)
            for fid in (QUEST, NPC):
                e = win[b'QUST', (MOD.lower(), fid)]
                before = L.subrecords(plugins[2].data(e))
                after = L.without_script(before, 'rieklingracecontroller', 'fixture')
                self.assertEqual([p for p in after if p[0] != b'VMAD'], [p for p in before if p[0] != b'VMAD'])
                self.assertEqual([t for t, _ in after], [t for t, _ in before])
                # The bytes of the missing script, and one off the count,
                # are the whole of the difference.
                was, now = dict(before)[b'VMAD'], dict(after)[b'VMAD']
                kept, gone = (L._wscripts([s], 5, 2)[2:] for s in scripts(fid))
                tail = was[6 + len(kept) + len(gone):]
                self.assertTrue(tail)
                self.assertEqual(was[:6], struct.pack('<hhH', 5, 2, 2))
                self.assertEqual(was[6:], (gone + kept if turned and fid == QUEST else kept + gone) + tail)
                self.assertEqual(now, struct.pack('<hhH', 5, 2, 1) + kept + tail)

    def test_a_quest_that_is_not_what_the_policy_names_stops_the_build(self):
        both, row = scripts(QUEST), ROWS[0]
        for why, change in {
                'the script is gone': {'first': both[:1]},
                'the script is there twice': {'first': both + both[1:]},
                'another name': {'edid': b'SomethingElse'},
                'no such quest': {'policy': policy(dict(row, quest='2979e:' + MOD))},
                'no such mod': {'policy': policy(dict(row, quest='2979f:Another.esp'))},
                'a vanilla quest': {'policy': policy(dict(row, quest='2979f:Skyrim.esm'))},
                'named twice': {'policy': policy(row, row)},
                'changed by another step': {'taken': [(MOD.lower(), QUEST)]}}.items():
            with self.subTest(why), self.assertRaises(SystemExit):
                entries(**change)

    def test_the_plugin_as_written_and_remade_from_its_recipe(self):
        plugins, source_win = source()
        # Another numbering than the mod's own, as the real plugin has.
        rn = L.Renumber()
        rn.masters = ['dummy.esm', 'skyrim.esm', 'racecompatibility.esm', MOD.lower()]
        masters = ['Dummy.esm', 'Skyrim.esm', 'RaceCompatibility.esm', MOD]

        def copied(e):
            return L.copy_record(plugins[e.pi], e, rn, None, 'fixture')

        def finish(change):
            made = {'achr': [], 'refr': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [], 'alch': []}
            for e, row in L.scripts_off_entries(POLICY, plugins, source_win, set()):
                made['qust'].append((rn.one(plugins[e.pi], e.fid, 'fixture'), e.flags,
                                     L.pack_subrecords(change(copied(e), row['script'])), e))
            final = L.read_plugin(L.write_plugin(made, masters, plugins, rn), 'Thornswood-Last.esp', len(plugins))
            return made, final, L.winners(plugins + [final], {b'QUST'})

        def verify(final, win):
            return L.scripts_off_verify(POLICY, source_win, win, final, copied)

        made, final, win = finish(lambda pairs, script: L.without_script(pairs, script, 'fixture'))
        recipe, _ = L.make_recipe(final.buf, made, plugins)
        buffers = {p.name.lower(): p.buf for p in plugins}
        self.assertEqual(L.last_recipe.apply(recipe, lambda name: buffers[name.lower()], lambda _: None), final.buf)
        self.assertEqual(verify(final, win), [])
        for fid in (QUEST, NPC):
            e = win[b'QUST', (MOD.lower(), fid)]
            self.assertEqual(e.pi, final.index)
            before = tree_of(copied(source_win[b'QUST', (MOD.lower(), fid)]))
            after = tree_of(L.subrecords(final.data(e)))
            self.assertEqual([s['name'] for s in after['scripts']], [KEPT])
            self.assertEqual(after['scripts'][0], before['scripts'][0])
            self.assertEqual(after['quest'], before['quest'])
        self.assertEqual(win[b'QUST', (MOD.lower(), OTHER)].pi, 2)

        # The read back refuses what is not that: the quests as the mod has
        # them, the wrong script gone, the kept one changed, no copy at all.
        def kept_changed(pairs, script):
            pairs = L.without_script(pairs, script, 'fixture')
            tree = copy.deepcopy(tree_of(pairs))
            tree['scripts'][0]['props'][2]['value'] = struct.pack('<i', 7)
            return [(t, L.vmad_write(tree) if t == b'VMAD' else b) for t, b in pairs]
        for why, change in {
                'unchanged': lambda pairs, script: pairs,
                'the wrong script': lambda pairs, script: L.without_script(pairs, KEPT.decode(), 'fixture'),
                'the kept script changed': kept_changed}.items():
            with self.subTest(why):
                _, other, other_win = finish(change)
                self.assertEqual(len(verify(other, other_win)), 2)
        self.assertEqual(len(verify(final, source_win)), 2)


if __name__ == '__main__':
    unittest.main(verbosity=2)
