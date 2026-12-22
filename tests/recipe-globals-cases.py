"""
recipe-globals-cases.py

#9215. Patrick, 21 Dec 2026, A on q-9215-hb-bonelearn: a Hunterborn recipe's
condition that waits on Hunterborn's own script comes off, so the Hunter's
rank is the only gate. Read off Hunterborn.esp on 22 Dec: 123 of its bone,
knife and pelt recipes ask GetGlobalValue _DS_Hunterborn__Active == 1, which
its script sets and the plugin holds at 0, many ask its level
(_DS_Hunterborn_HarvestLevel, held at 0), and many ask a crafting overhaul
setting (CCO_...) of Anniversary Edition's Update.esm, which the Special
Edition's Update.esm our game loads does not have. So none of them ever
showed on a bench.

scripts/mods/Build-LastPlugin.py copies the recipes recipeGlobalsOff names
with those tests taken off. This holds that on small records made here,
without the game:

  1  a named recipe loses every OR group holding a test of a global the
     policy takes off, with its CIS1 and CIS2, and keeps every other
     condition (its GetItemCount stays);
  2  a global's withFunctions (the night hours of a night-only setting) come
     off a recipe that tests that global, and not off one that does not;
  3  only the recipes the policy names are freed: a cooking recipe of the
     same plugin that tests the same global is left as it is;
  4  over a load order: a global the policy names that no plugin has, one
     whose editor id is not the policy's, and one marked absent that the
     load order has each stop the build;
  5  the policy takes Hunterborn's three script globals off and marks the
     Update.esm settings absent, and frees the bone, knife and pelt recipes
     only.

    python tests/recipe-globals-cases.py

tests/test-9215-recipe-globals.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import json
import os
import struct

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_last', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))
bl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bl)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def stops(fn, *a):
    try:
        fn(*a)
    except SystemExit as x:
        return str(x)
    return ''


def ctda(func, param, op=0, value=1.0, is_or=False):
    """A CTDA: operator in the top three bits, OR in the low bit, the
    comparison value, the function, and its first parameter."""
    return (b'CTDA', struct.pack('<B3xfH2xII4xI4x', (op << 5) | (1 if is_or else 0), value, func, param, 0, 0))


names = ('globals_off', 'global_entries', 'without_globals', 'recipes_freed')
has = all(hasattr(bl, n) for n in names)
yes('the builder has ' + ', '.join(names), has)

if has:
    class FakePlugin(object):
        def __init__(self, name, index, masters, records):
            self.name, self.index, self.masters = name, index, masters
            self.records, self.localised = records, False

        def owner(self, fid):
            i = fid >> 24
            return self.masters[i] if i < len(self.masters) else self.name

        def gid(self, fid):
            return (self.owner(fid).lower(), fid & 0xFFFFFF)

        def data(self, e):
            return bl.pack_subrecords(self.records[e.fid])

    GET_GLOBAL, ITEM_COUNT, TIME, HAS_PERK = 74, 47, 18, 448
    ACTIVE, LEVEL, BITS = 0x02007421, 0x020089BB, 0x02006953
    NIGHT, WOOD = 0x01CC0256, 0x01CC0150
    hb_masters = ['Skyrim.esm', 'Update.esm']
    arrow = [(b'EDID', b'_DS_Recipe_Bone_Arrow_Crude\x00'), (b'COCT', struct.pack('<I', 1)),
             (b'CNTO', struct.pack('<Ii', BITS, 12)),
             ctda(GET_GLOBAL, ACTIVE), ctda(GET_GLOBAL, LEVEL, op=5, value=2.0), (b'CIS2', b'x\x00'),
             ctda(GET_GLOBAL, WOOD), ctda(ITEM_COUNT, BITS, op=3),
             (b'CNAM', struct.pack('<I', 0x02006954)), (b'BNAM', struct.pack('<I', 0x02025C09)),
             (b'NAM1', struct.pack('<H', 24))]
    knife = [(b'EDID', b'_DS_Recipe_HuntingKnife_Daedric\x00'), (b'COCT', struct.pack('<I', 0)),
             ctda(GET_GLOBAL, ACTIVE), ctda(HAS_PERK, 0x000CB410),
             ctda(GET_GLOBAL, NIGHT, is_or=True), ctda(TIME, 0, op=5, value=6.0), ctda(TIME, 0, op=3, value=21.0),
             (b'CNAM', struct.pack('<I', 0x0200798B)), (b'BNAM', struct.pack('<I', 0x00088105))]
    pelt = [(b'EDID', b'_DS_Recipe_Pelt_Wolf_00\x00'), ctda(TIME, 0, op=3, value=21.0), ctda(GET_GLOBAL, ACTIVE),
            (b'CNAM', struct.pack('<I', 0x000800E4)), (b'BNAM', struct.pack('<I', 0x0007866A))]
    stew = [(b'EDID', b'_DS_Recipe_Food_BearCarrotStew\x00'), ctda(GET_GLOBAL, ACTIVE),
            (b'CNAM', struct.pack('<I', 0x02000001)), (b'BNAM', struct.pack('<I', 0x000A5CB3))]
    glob = [(b'EDID', b'_DS_Hunterborn__Active\x00'), (b'FNAM', b's'), (b'FLTV', struct.pack('<f', 0))]
    globl = [(b'EDID', b'_DS_Hunterborn_HarvestLevel\x00'), (b'FNAM', b's'), (b'FLTV', struct.pack('<f', 0))]
    sky = FakePlugin('Skyrim.esm', 0, [], {})
    upd = FakePlugin('Update.esm', 1, ['Skyrim.esm'], {})
    hb = FakePlugin('Hunterborn.esp', 2, hb_masters, {
        0x02006955: arrow, 0x0200A4A8: knife, 0x02015D79: pelt, 0x02000099: stew,
        0x02007421: glob, 0x020089BB: globl})
    plugins = [sky, upd, hb]
    canon = {'skyrim.esm': 'Skyrim.esm', 'update.esm': 'Update.esm', 'hunterborn.esp': 'Hunterborn.esp'}

    def entry(tag, fid):
        return bl.Entry(tag, 0, fid, 0, 0, None, 2)

    win = {(b'COBJ', ('hunterborn.esp', 0x6955)): entry(b'COBJ', 0x02006955),
           (b'COBJ', ('hunterborn.esp', 0xA4A8)): entry(b'COBJ', 0x0200A4A8),
           (b'COBJ', ('hunterborn.esp', 0x15D79)): entry(b'COBJ', 0x02015D79),
           (b'COBJ', ('hunterborn.esp', 0x99)): entry(b'COBJ', 0x02000099),
           (b'GLOB', ('hunterborn.esp', 0x7421)): entry(b'GLOB', 0x02007421),
           (b'GLOB', ('hunterborn.esp', 0x89BB)): entry(b'GLOB', 0x020089BB)}
    rows = [{'global': '7421:Hunterborn.esp', 'edid': '_DS_Hunterborn__Active'},
            {'global': '89bb:Hunterborn.esp', 'edid': '_DS_Hunterborn_HarvestLevel'},
            {'global': 'cc0150:Update.esm', 'edid': 'CCO_CategoryWood', 'absent': True},
            {'global': 'cc0256:Update.esm', 'edid': 'CCO_OptionCraftDaedricOnlyAtNight', 'absent': True,
             'withFunctions': [TIME]}]

    def policy(*rs):
        return {'recipeGlobalsOff': {'why': 'test', 'globals': list(rs),
                                     'recipes': {'plugin': 'Hunterborn.esp',
                                                 'editorIds': ['_DS_Recipe_Bone_*', '_DS_Recipe_HuntingKnife_*',
                                                               '_DS_Recipe_Pelt_*']}}}

    pol = policy(*rows)
    offs = bl.globals_off(pol, plugins, win, canon)
    here, stats = bl.global_entries(plugins, win, canon, set(), offs, bl.recipes_freed(pol))
    freed = sorted(e.fid for e in here)

    def freed_of(fid):
        src = hb
        e = entry(b'COBJ', fid)
        pairs = bl.subrecords(src.data(e))
        return bl.without_globals(pairs, pairs, src, offs, canon, 'test')

    # 1
    a = freed_of(0x02006955)
    funcs = [struct.unpack_from('<H', b, 8)[0] for t, b in a if t == b'CTDA']
    yes('1 the arrow loses its three global tests and the CIS2 after one, and keeps its GetItemCount',
        funcs == [ITEM_COUNT] and not any(t == b'CIS2' for t, _ in a))
    yes('1 nothing else of the arrow changes',
        [t for t, _ in a] == [b'EDID', b'COCT', b'CNTO', b'CTDA', b'CNAM', b'BNAM', b'NAM1'])

    # 2
    k = freed_of(0x0200A4A8)
    kfuncs = [struct.unpack_from('<H', b, 8)[0] for t, b in k if t == b'CTDA']
    yes('2 the night-only setting takes its night hours off the knife with it, and the perk test is left '
        'for the perk step', kfuncs == [HAS_PERK])
    p = freed_of(0x02015D79)
    pfuncs = [struct.unpack_from('<H', b, 8)[0] for t, b in p if t == b'CTDA']
    yes('2 a recipe that does not test that setting keeps its GetCurrentTime', pfuncs == [TIME])

    # 3
    yes('3 the bone, knife and pelt recipes are freed, and the stew of the same plugin is not',
        freed == [0x02006955, 0x0200A4A8, 0x02015D79] and stats['recipes'] == 3)

    # 4
    yes('4 a policy with none takes nothing off', bl.globals_off({}, plugins, win, canon) == {})
    yes('4 a global no plugin has stops the build',
        'no plugin has' in stops(bl.globals_off, policy(dict(rows[0], **{'global': '9999:Hunterborn.esp'})),
                                 plugins, win, canon))
    yes('4 one whose editor id is not the policy\'s stops the build',
        'not the global' in stops(bl.globals_off, policy(dict(rows[0], edid='_DS_Hunterborn_Other')),
                                  plugins, win, canon))
    yes('4 one marked absent that the load order has stops the build',
        'the load order has it' in stops(bl.globals_off, policy(dict(rows[0], absent=True)), plugins, win, canon))

# 5
doc = json.load(open(os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), encoding='utf-8'))
block = doc.get('recipeGlobalsOff') or {}
got = {r.get('global'): r for r in block.get('globals', [])}
yes('5 the policy takes off Hunterborn\'s started flag, its level and its brewing level, each with its reason',
    all(g in got and not got[g].get('absent') and got[g].get('why')
        for g in ('7421:Hunterborn.esp', '89bb:Hunterborn.esp', 'cffb:Hunterborn.esp')))
cco = [r for r in block.get('globals', []) if r.get('global', '').endswith(':Update.esm')]
yes('5 every Update.esm setting it names is marked absent, and the night-only one takes GetCurrentTime with it',
    len(cco) >= 1 and all(r.get('absent') is True for r in cco) and
    got.get('cc0256:Update.esm', {}).get('withFunctions') == [18])
yes('5 it frees the bone, knife and pelt recipes of Hunterborn.esp only',
    block.get('recipes') == {'plugin': 'Hunterborn.esp',
                             'editorIds': ['_DS_Recipe_Bone_*', '_DS_Recipe_HuntingKnife_*', '_DS_Recipe_Pelt_*']})

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
