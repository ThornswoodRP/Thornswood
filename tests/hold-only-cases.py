"""
hold-only-cases.py

#3150. Patrick's page answer, 22 Oct 2026 (A): each hold has 2 to 3
hold-only plants, ores or animals, which grow only in their own hold.
scripts/mods/Build-LastPlugin.py (step 10) switches off every placed one
standing outside its hold, once game/data/last-plugin-policy.json holdOnly
names them. This holds the builder's part on small records made here,
without the game:

  1  a policy with no holdOnly names nothing, so the plugin is built as it
     was, and the committed policy is read without stopping the build;
  2  a holdOnly list is read against the plant and ore tables: each produce
     gives its bases, and a produce named twice, a hold that is not one of
     the nine, a kind that is not a plant or an ore, a name the table does
     not give, and a hold with fewer than 2 or more than 3 stop the build;
  3  the quest and trade tables name the placed references they draw from;
  4  a placed reference's hold is the NPC catalogue's rule: the location it
     carries, then its cell's, then the ground under a world's persistent
     cell, then the nearest ground within six cells that names a place,
     with the policy's place holds read in place of the records' own.

    python tests/hold-only-cases.py

game/tests/test-3150-hold-builder.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import json
import os
import shutil
import struct
import sys
import tempfile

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


# 1
yes('1 a policy with no holdOnly names nothing', bl.hold_only_rows({}) == ({}, []) and
    bl.hold_only_rows({'holdOnly': {'resources': []}}) == ({}, []))
policy = json.load(open(os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), encoding='utf-8'))
yes('1 the committed policy is read against the committed tables without stopping the build',
    stops(bl.hold_only_rows, policy) == '')

# 2: plant and ore tables of a root made here, two produce for each hold.
root = tempfile.mkdtemp(prefix='hold-only-cases-')
real_root = bl.ROOT
try:
    os.makedirs(os.path.join(root, 'game', 'data'))
    harvests, ores, rows = {}, {}, []
    for i, hold in enumerate(bl.NINE_HOLDS):
        plant, ore = '%x:Skyrim.esm' % (0x1000 + i), '%x:Skyrim.esm' % (0x2000 + i)
        harvests['%x:Skyrim.esm' % (0x3000 + i)] = {'produce': plant, 'name': 'Plant %d' % i}
        harvests['%x:Skyrim.esm' % (0x3100 + i)] = {'produce': plant, 'name': 'Plant %d' % i}
        ores['%x:Skyrim.esm' % (0x4000 + i)] = {'ore': ore, 'name': 'Ore %d' % i}
        rows.append({'produce': plant, 'name': 'Plant %d' % i, 'kind': 'plant', 'holdEdid': hold})
        rows.append({'produce': ore, 'name': 'Ore %d' % i, 'kind': 'ore', 'holdEdid': hold})
    harvests['5000:Skyrim.esm'] = {'produce': '6000:Skyrim.esm', 'name': 'Elsewhere'}
    json.dump({'harvests': harvests}, open(os.path.join(root, 'game', 'data', 'harvests.json'), 'w'))
    json.dump({'ores': ores}, open(os.path.join(root, 'game', 'data', 'ores.json'), 'w'))
    bl.ROOT = root

    def with_rows(rs):
        return {'holdOnly': {'resources': rs}}

    by_base, made = bl.hold_only_rows(with_rows(rows))
    yes('2 every base that gives a hold-only produce is hold-only, and no other',
        len(by_base) == 27 and by_base[('skyrim.esm', 0x3000)]['name'] == 'Plant 0' and
        by_base[('skyrim.esm', 0x3100)]['name'] == 'Plant 0' and by_base[('skyrim.esm', 0x4008)]['name'] == 'Ore 8' and
        ('skyrim.esm', 0x5000) not in by_base)
    yes('2 each row comes back with its bases',
        made[0]['bases'] == ['3000:Skyrim.esm', '3100:Skyrim.esm'] and made[1]['bases'] == ['4000:Skyrim.esm'])
    yes('2 a produce named twice stops the build', 'twice' in stops(bl.hold_only_rows, with_rows(rows + [rows[0]])))
    yes('2 a hold that is not one of the nine stops the build',
        'not one of the nine holds' in stops(bl.hold_only_rows, with_rows([dict(rows[0], holdEdid='DLC2SolstheimLocation')] + rows[1:])))
    yes('2 a kind that is not a plant or an ore stops the build',
        'a plant or an ore' in stops(bl.hold_only_rows, with_rows([dict(rows[0], kind='animal')] + rows[1:])))
    yes('2 a name the table does not give for that produce stops the build',
        'gives it from Plant 0' in stops(bl.hold_only_rows, with_rows([dict(rows[0], name='Something')] + rows[1:])) and
        'gives it from nothing' in stops(bl.hold_only_rows, with_rows([dict(rows[0], produce='7777:Skyrim.esm')] + rows[1:])))
    yes('2 a hold with one stops the build', '2 to 3' in stops(bl.hold_only_rows, with_rows(rows[1:])))
    extra = []
    for k in range(2):
        p = '%x:Skyrim.esm' % (0x8000 + k)
        harvests['%x:Skyrim.esm' % (0x8100 + k)] = {'produce': p, 'name': 'More %d' % k}
        extra.append({'produce': p, 'name': 'More %d' % k, 'kind': 'plant', 'holdEdid': bl.NINE_HOLDS[0]})
    json.dump({'harvests': harvests}, open(os.path.join(root, 'game', 'data', 'harvests.json'), 'w'))
    yes('2 a hold with three is taken, and one with four stops the build',
        stops(bl.hold_only_rows, with_rows(rows + extra[:1])) == '' and
        '2 to 3' in stops(bl.hold_only_rows, with_rows(rows + extra)))

    # 3
    json.dump({'sources': [{'reference': '1a2b:Skyrim.esm'}]},
              open(os.path.join(root, 'game', 'data', 'merchant-scarce-harvest.json'), 'w'))
    json.dump({'sources': [{'reference': '3c:Dawnguard.esm'}]},
              open(os.path.join(root, 'game', 'data', 'merchant-orchard.json'), 'w'))
    yes('3 the quest and trade tables name what they draw from, and a missing table names nothing',
        bl.quest_sources() == {('skyrim.esm', 0x1a2b), ('dawnguard.esm', 0x3c)})
finally:
    bl.ROOT = real_root
    shutil.rmtree(root, ignore_errors=True)


# 4: a small load order, the way build() hands it over.
class FakePlugin(object):
    def __init__(self, name, index, records):
        self.name, self.index, self.masters = name, index, []
        self.records = records

    def gid(self, fid):
        return ('skyrim.esm', fid & 0xFFFFFF)

    def data(self, e):
        return bl.pack_subrecords(self.records[e.fid])


def fid4(f):
    return struct.pack('<I', f)


WORLD = 0x3C
records = {
    0x100: [(b'EDID', b'WhiterunHoldLocation\x00')],
    0x101: [(b'EDID', b'SomeTownLocation\x00'), (b'PNAM', fid4(0x100))],
    0x102: [(b'EDID', b'RiftHoldLocation\x00')],
    0x103: [(b'EDID', b'NoParentLocation\x00')],
    # An interior in a town of Whiterun hold.
    0x200: [(b'EDID', b'TownHouse\x00'), (b'XLCN', fid4(0x101))],
    # Ground at 0,0 in the Rift, and at 3,0 and 20,0 naming no place.
    0x201: [(b'XCLC', struct.pack('<ii', 0, 0)), (b'XLCN', fid4(0x102))],
    0x202: [(b'XCLC', struct.pack('<ii', 3, 0))],
    0x204: [(b'XCLC', struct.pack('<ii', 20, 0))],
    # The world's persistent cell.
    0x203: [],
    # An interior whose location has no parent, which the policy puts in Whiterun.
    0x205: [(b'XLCN', fid4(0x103))],
    # An interior with no location, which the policy gives the Rift's.
    0x206: [],
}


def pos(x, y):
    return (b'DATA', struct.pack('<6f', x, y, 0, 0, 0, 0))


refs = {
    0x300: (0x200, [(b'NAME', fid4(0x3000)), (b'XLCN', fid4(0x102)), pos(0, 0)]),
    0x301: (0x200, [(b'NAME', fid4(0x3000)), pos(0, 0)]),
    0x302: (0x203, [(b'NAME', fid4(0x3000)), pos(100, 100)]),
    0x303: (0x202, [(b'NAME', fid4(0x3000)), pos(3 * 4096 + 10, 10)]),
    0x304: (0x204, [(b'NAME', fid4(0x3000)), pos(20 * 4096 + 10, 10)]),
    0x305: (0x205, [(b'NAME', fid4(0x3000)), pos(0, 0)]),
    0x306: (0x206, [(b'NAME', fid4(0x3000)), pos(0, 0)]),
}
for f, (_, subs) in refs.items():
    records[f] = subs
sky = FakePlugin('Skyrim.esm', 0, records)
plugins = [sky]
win = {}
for f in (0x100, 0x101, 0x102, 0x103):
    win[(b'LCTN', ('skyrim.esm', f))] = bl.Entry(b'LCTN', 0, f, 0, 0, None, 0)
for f in (0x200, 0x205, 0x206):
    win[(b'CELL', ('skyrim.esm', f))] = bl.Entry(b'CELL', 0, f, 0, 0, (None, 0, 0, False), 0)
for f in (0x201, 0x202, 0x204):
    win[(b'CELL', ('skyrim.esm', f))] = bl.Entry(b'CELL', 0, f, 0, 0, (WORLD, 1, 1, False), 0)
win[(b'CELL', ('skyrim.esm', 0x203))] = bl.Entry(b'CELL', 0, 0x203, 0, 0, (WORLD, None, None, True), 0)
ref = {f: bl.Entry(b'REFR', 0, f, 0, 0, (WORLD if c in (0x201, 0x202, 0x203, 0x204) else None, c, 0, 0, 0), 0)
       for f, (c, _) in refs.items()}

place = bl.ref_holds(plugins, win)
yes('4 the location a reference carries comes first', place(ref[0x300]) == 'RiftHoldLocation')
yes('4 then its cell\'s, up the parent chain', place(ref[0x301]) == 'WhiterunHoldLocation')
yes('4 in a world\'s persistent cell, the ground under it', place(ref[0x302]) == 'RiftHoldLocation')
yes('4 on ground that names no place, the nearest ground within six cells that does', place(ref[0x303]) == 'RiftHoldLocation')
yes('4 and none when nothing within six cells names one', place(ref[0x304]) is None)
yes('4 without the policy, a location with no parent and a cell with none are in no hold',
    place(ref[0x305]) is None and place(ref[0x306]) is None)
planned = bl.ref_holds(plugins, win, {('skyrim.esm', 0x103): ('skyrim.esm', 0x100)},
                       {('skyrim.esm', 0x206): ('skyrim.esm', 0x102)})
yes('4 the policy\'s place holds are read in place of the records\' own',
    planned(ref[0x305]) == 'WhiterunHoldLocation' and planned(ref[0x306]) == 'RiftHoldLocation' and
    planned(ref[0x301]) == 'WhiterunHoldLocation')


# 5: a seam a rule keeps out of a place becomes the same vein of an ordinary
# ore (#7477): the vein with the other ore's name, of the seam's own rank
# (master as expert), the hold's most common, never an ore a rule closes.
detail = {
    'a:Skyrim.esm': {'editorId': 'MineOreQuicksilver02_CaveGWall'},
    'b:Skyrim.esm': {'editorId': 'MineOreSilver02_CaveGWall'},
    'c:Skyrim.esm': {'editorId': 'MineOreCorundum02_CaveGWall'},
    'd:Skyrim.esm': {'editorId': 'MineOreIron02_CaveGWall'},
    'e:Skyrim.esm': {'editorId': 'MineOreEbony01'},
    'f:Skyrim.esm': {'editorId': 'MineOreGold01'},
    '10:Skyrim.esm': {'editorId': 'MineOreMalachite01'},
    '11:Dragonborn.esm': {'editorId': 'DLC2MineOreHeartStone01'},
    '12:Skyrim.esm': {'editorId': 'MineOreSilver03'},
}
ores = {
    'a:Skyrim.esm': {'name': 'Quicksilver Ore', 'rank': 'advanced'},
    'b:Skyrim.esm': {'name': 'Silver Ore', 'rank': 'advanced'},
    'c:Skyrim.esm': {'name': 'Corundum Ore', 'rank': 'advanced'},
    'd:Skyrim.esm': {'name': 'Iron Ore', 'rank': 'novice'},
    'e:Skyrim.esm': {'name': 'Ebony Ore', 'rank': 'master'},
    'f:Skyrim.esm': {'name': 'Gold Ore', 'rank': 'expert'},
    '10:Skyrim.esm': {'name': 'Malachite Ore', 'rank': 'expert'},
    '11:Dragonborn.esm': {'name': 'Heart Stone', 'rank': 'master'},
    '12:Skyrim.esm': {'name': 'Silver Ore', 'rank': 'advanced'},
}
others = bl.seam_counterparts(ores, detail)
qs = others.get(('skyrim.esm', 0xa)) or {}
yes('5 a vein\'s other ores are the veins named the same with that ore',
    qs == {'Silver Ore': ('skyrim.esm', 0xb), 'Corundum Ore': ('skyrim.esm', 0xc), 'Iron Ore': ('skyrim.esm', 0xd)})
yes('5 a vein no other ore has the shape of has none',
    ('dragonborn.esm', 0x11) not in others and ('skyrim.esm', 0x12) not in others and
    others.get(('skyrim.esm', 0xe)) == {'Gold Ore': ('skyrim.esm', 0xf), 'Malachite Ore': ('skyrim.esm', 0x10)})
ranks = {r['name']: r['rank'] for r in ores.values()}
closed = {'Quicksilver Ore', 'Malachite Ore', 'Ebony Ore', 'Heart Stone'}
standing = {('EastmarchHoldLocation', 'Corundum Ore'): 4, ('EastmarchHoldLocation', 'Silver Ore'): 1,
            ('PaleHoldLocation', 'Silver Ore'): 9}
row = ores['a:Skyrim.esm']
yes('5 a seam becomes the ore of its own rank its hold has most of',
    bl.seam_target(row, qs, ranks, standing, 'EastmarchHoldLocation', closed) == ('Corundum Ore', ('skyrim.esm', 0xc)))
yes('5 and in a hold with none of them, the one most common anywhere',
    bl.seam_target(row, qs, ranks, standing, None, closed) == ('Silver Ore', ('skyrim.esm', 0xb)))
yes('5 never an ore of another rank, nor one a rule closes',
    bl.seam_target(row, {'Iron Ore': ('skyrim.esm', 0xd)}, ranks, standing, None, closed) is None and
    bl.seam_target(ores['f:Skyrim.esm'], {'Malachite Ore': ('skyrim.esm', 0x10)}, ranks, standing,
                   None, closed) is None)
yes('5 a master seam becomes an expert one, every master ore being rare',
    bl.seam_target(ores['e:Skyrim.esm'], others[('skyrim.esm', 0xe)], ranks, {}, None, closed) ==
    ('Gold Ore', ('skyrim.esm', 0xf)))
quests = '''
  var RARE = {
    'Ebony Ore': 'ebony',
    'Ruby': 'gem'
  };
  var RARE_PLACES = {
    ebony: { cell: '142fc:Dragonborn.esm' },
    gem: {
      cells: {
        Ruby: '3c7f5:Dragonborn.esm'
      }
    }
  };
'''
yes('5 the one places are read from the gamemode\'s own RARE and RARE_PLACES',
    bl.one_place_seams(quests) == {'Ebony Ore': {('dragonborn.esm', 0x142fc)},
                                   'Ruby': {('dragonborn.esm', 0x3c7f5)}})
yes('5 a rare seam with no place stops the build',
    stops(bl.one_place_seams, quests.replace("Ruby: '3c7f5:Dragonborn.esm'", "Emerald: '1:Dragonborn.esm'")))
real = bl.one_place_seams()
yes('5 the committed gamemode gives every rare seam its place (%d)' % len(real),
    set(real) == {'Ebony Ore', 'Amethyst', 'Emerald', 'Ruby', 'Sapphire', 'Garnet', 'Diamond', 'Stalhrim',
                  'Heart Stone'})
yes('5 garnet\'s place is Fort Frostmoth and diamond\'s White Ridge Barrow (#4674)',
    real.get('Garnet') == {('dragonborn.esm', 0x142f8)} and real.get('Diamond') == {('dragonborn.esm', 0x142ed)})

# 5b: the gem places (#4674). A gem with a geode in the ore table and none
# placed anywhere takes, in its one place, the other gems' geodes there, each
# that gem's geode of the same shape.
gores = {'28ea0:Dragonborn.esm': {'name': 'Ruby'}, '28ea1:Dragonborn.esm': {'name': 'Ruby'},
         '28e94:Dragonborn.esm': {'name': 'Emerald'},
         '1d000:Thornswood-Content.esp': {'name': 'Garnet'}, '1d001:Thornswood-Content.esp': {'name': 'Garnet'},
         '1d003:Thornswood-Content.esp': {'name': 'Diamond'}, '10:Skyrim.esm': {'name': 'Iron Ore'}}
gdetail = {'28ea0:Dragonborn.esm': {'editorId': 'DLC2MineGemRuby01'},
           '28ea1:Dragonborn.esm': {'editorId': 'DLC2MineGemRuby02'},
           '28e94:Dragonborn.esm': {'editorId': 'DLC2MineGemEmerald01'},
           '1d000:Thornswood-Content.esp': {'editorId': 'ThornswoodMineGemGarnet01'},
           '1d001:Thornswood-Content.esp': {'editorId': 'ThornswoodMineGemGarnet02'},
           '1d003:Thornswood-Content.esp': {'editorId': 'ThornswoodMineGemDiamond01'},
           '10:Skyrim.esm': {'editorId': 'MineOreIron01_W'}}
gc = bl.gem_counterparts(gores, gdetail)
yes('5b a geode\'s counterparts are the other gems\' geodes of its shape, Dragonborn\'s and the content plugin\'s',
    gc[('dragonborn.esm', 0x28ea0)] == {'Emerald': ('dragonborn.esm', 0x28e94),
                                         'Garnet': ('thornswood-content.esp', 0x1d000),
                                         'Diamond': ('thornswood-content.esp', 0x1d003)} and
    gc[('dragonborn.esm', 0x28ea1)] == {'Garnet': ('thornswood-content.esp', 0x1d001)})
yes('5b an ore vein is no geode', ('skyrim.esm', 0x10) not in gc)
dup = dict(gores, **{'1d009:Thornswood-Content.esp': {'name': 'Garnet'}})
yes('5b two geodes of one gem and one shape stop the build',
    stops(bl.gem_counterparts, dup, dict(gdetail, **{'1d009:Thornswood-Content.esp':
                                                     {'editorId': 'ThornswoodMineGemGarnet01'}})))
gplaces = {'Ruby': {('dragonborn.esm', 0x3c7f5)}, 'Emerald': {('dragonborn.esm', 0x1)},
           'Garnet': {('dragonborn.esm', 0x142f8)}, 'Diamond': {('dragonborn.esm', 0x142ed)}}
gstanding = {('Solstheim', 'Ruby'): 9, ('Solstheim', 'Emerald'): 2}
gnamed = {'Ruby', 'Emerald', 'Garnet', 'Diamond', 'Iron Ore'}
yes('5b garnet and diamond, with geodes and none placed, take their places',
    bl.unworked_gem_places(gplaces, gstanding, gc, gnamed) ==
    {('dragonborn.esm', 0x142f8): 'Garnet', ('dragonborn.esm', 0x142ed): 'Diamond'})
yes('5b a gem with a geode of its own placed anywhere takes nothing',
    bl.unworked_gem_places(gplaces, {**gstanding, ('Solstheim', 'Garnet'): 1}, gc, gnamed) ==
    {('dragonborn.esm', 0x142ed): 'Diamond'})
yes('5b a rare seam the ore table does not give stops the build (the table is built over the content plugin first)',
    'ore table' in stops(bl.unworked_gem_places, gplaces, gstanding, gc, gnamed - {'Diamond'}))
yes('5b two such gems in one place stop the build',
    stops(bl.unworked_gem_places, dict(gplaces, Diamond={('dragonborn.esm', 0x142f8)}), gstanding, gc, gnamed))


# 6: new seams (#7477, step 10c). Each new seam gets an ordinary ore with a
# vein of its shape, shared out over its hold as the hold's standing seams
# have them; a row is held to the load order as it was measured.
shapes = bl.shape_bases({'1:Skyrim.esm': {'name': 'Iron Ore'}, '2:Skyrim.esm': {'name': 'Gold Ore'},
                         '3:Skyrim.esm': {'name': 'Quicksilver Ore'}, '4:Skyrim.esm': {'name': 'Iron Ore'}},
                        {'1:Skyrim.esm': {'editorId': 'MineOreIron01_W'}, '2:Skyrim.esm': {'editorId': 'MineOreGold01_W'},
                         '3:Skyrim.esm': {'editorId': 'MineOreQuicksilver01_W'},
                         '4:Skyrim.esm': {'editorId': 'MineOreBlackreach03_L'}})
yes('6 a shape is what follows MineOre<ore> in a vein\'s editor id, and a vein named otherwise has none',
    shapes == {'01_W': {'Iron Ore': ('skyrim.esm', 1), 'Gold Ore': ('skyrim.esm', 2),
                        'Quicksilver Ore': ('skyrim.esm', 3)}})
nranks = {'Iron Ore': 'novice', 'Gold Ore': 'expert', 'Quicksilver Ore': 'advanced', 'Ebony Ore': 'master'}
rows6 = [{'id': 0x800 + i, 'shape': '01_W', 'hold': 'Rift' if i < 4 else 'Pale'} for i in range(6)]
standing = {('Rift', 'Iron Ore'): 5, ('Rift', 'Gold Ore'): 1, ('Rift', 'Quicksilver Ore'): 9,
            ('Pale', 'Gold Ore'): 2}
got = bl.new_seam_ores(rows6, lambda r: r['hold'], standing, shapes, nranks, {'Quicksilver Ore'})
yes('6 a hold\'s new seams follow its standing seams (Rift 5 iron to 1 gold: 3 and 1 of 4), never a closed ore',
    [n for n, _ in got[:4]] .count('Iron Ore') == 3 and [n for n, _ in got[:4]].count('Gold Ore') == 1)
yes('6 the Pale, with gold only, gets gold', [n for n, _ in got[4:]] == ['Gold Ore', 'Gold Ore'])
yes('6 the base given is that ore\'s vein of the shape', got[0][1] == ('skyrim.esm', 1) or got[0][1] == ('skyrim.esm', 2))
nowhere = bl.new_seam_ores([{'id': 0x900, 'shape': '01_W'}], lambda r: 'Reach', standing, shapes, nranks,
                           {'Quicksilver Ore'})
yes('6 a hold with no ordinary seam standing shares them as the whole load order has them (iron first)',
    nowhere[0][0] == 'Iron Ore')
yes('6 a shape no ordinary ore has stops the build',
    stops(bl.new_seam_ores, [{'id': 0x901, 'shape': '09_X'}], lambda r: 'Rift', standing, shapes, nranks, set()))

# A cave cell with a host piece, and a seam the row was measured from.
nrecords = {0x500: [], 0x501: [(b'NAME', fid4(0x600)), (b'XSCL', struct.pack('<f', 1.5)),
                               (b'DATA', struct.pack('<6f', 10, 20, 30, 0, 0, 1.25))],
            0x502: [(b'NAME', fid4(0x1)), (b'DATA', struct.pack('<6f', 0, 0, 0, 0, 0, 0))]}
nsky = FakePlugin('Skyrim.esm', 0, nrecords)
nwin = {(b'CELL', ('skyrim.esm', 0x500)): bl.Entry(b'CELL', 0, 0x500, 0, 0, (None, 0, 0, False), 0),
        (b'REFR', ('skyrim.esm', 0x501)): bl.Entry(b'REFR', 0, 0x501, 0, 0, (None, 0x500, 9, 0, 0), 0),
        (b'REFR', ('skyrim.esm', 0x502)): bl.Entry(b'REFR', 0, 0x502, 0, 0, (None, 0x500, 9, 0, 0), 0)}
f32 = lambda v: struct.unpack('<f', struct.pack('<f', v))[0]
row = {'id': 0x800, 'cell': '500:Skyrim.esm', 'host': '501:Skyrim.esm', 'hostBase': '600:Skyrim.esm',
       'hostAt': [10, 20, 30, 0, 0, round(f32(1.25), 5), 1.5], 'from': '502:Skyrim.esm', 'shape': '01_W',
       'pos': [1, 2, 3], 'rot': [0, 0, 0], 'scale': 1}
canon6 = {'skyrim.esm': 'Skyrim.esm'}
ok6 = bl.new_seam_places({'seams': [row]}, [nsky], nwin, canon6, set())
yes('6 a row whose host stands where it was measured is placed', len(ok6) == 1 and ok6[0][1] == ('skyrim.esm', 0x500))
yes('6 a host that moved stops the build',
    stops(bl.new_seam_places, {'seams': [dict(row, hostAt=[11, 20, 30, 0, 0, 1.25, 1.5])]}, [nsky], nwin, canon6, set()))
yes('6 a host that is another piece now stops the build',
    stops(bl.new_seam_places, {'seams': [dict(row, hostBase='601:Skyrim.esm')]}, [nsky], nwin, canon6, set()))
yes('6 an id outside a light plugin\'s own, or one used twice, stops the build',
    stops(bl.new_seam_places, {'seams': [dict(row, id=0x7FF)]}, [nsky], nwin, canon6, set()) and
    stops(bl.new_seam_places, {'seams': [row, dict(row)]}, [nsky], nwin, canon6, set()))
yes('6 a cell a never-copied plugin wins stops the build',
    stops(bl.new_seam_places, {'seams': [row]}, [nsky], nwin, canon6, {'skyrim.esm'}))
# A host at exactly a half (408.125, which a float32 holds exactly) is written
# by Measure-NewSeams.js's toFixed with the half away from zero, 408.13, and
# must be read the same way here, not as Python's round() gives it, 408.12
# (#7477: new seam 2523 stopped every content build on 30 Nov 2026).
nrecords_half = dict(nrecords)
nrecords_half[0x501] = [(b'NAME', fid4(0x600)), (b'XSCL', struct.pack('<f', 1.5)),
                        (b'DATA', struct.pack('<6f', 10, 408.125, -0.625, 0, 0, 1.25))]
half_row = dict(row, hostAt=[10, 408.13, -0.63, 0, 0, row['hostAt'][5], 1.5])
yes('6 a host at a half stands where Measure-NewSeams.js wrote it (408.125 is 408.13, -0.625 is -0.63)',
    not stops(bl.new_seam_places, {'seams': [half_row]}, [FakePlugin('Skyrim.esm', 0, nrecords_half)], nwin,
              canon6, set()))
yes('6 and the same host read as Python rounds it (408.12) still stops the build as moved',
    stops(bl.new_seam_places, {'seams': [dict(half_row, hostAt=[10, 408.12, -0.62, 0, 0, row['hostAt'][5], 1.5])]},
          [FakePlugin('Skyrim.esm', 0, nrecords_half)], nwin, canon6, set()))
yes('6 the rounding is toFixed\'s, a half away from zero and an inexact one by its exact value',
    [bl.js_fixed(v, 2) for v in (408.125, -0.625, -7659.875, 2.675, 0.125)] == [408.13, -0.63, -7659.88, 2.67, 0.13])
rn6 = bl.Renumber()
yes('6 a record of this plugin\'s own takes the index after its masters',
    rn6.own(0x800) == 0x800 and (setattr(rn6, 'masters', ['skyrim.esm', 'update.esm']) or rn6.own(0x800) == 0x02000800))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
