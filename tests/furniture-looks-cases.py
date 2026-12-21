"""
furniture-looks-cases.py

#9215. Patrick, 21 Dec 2026, A on q-9215-hb-scrimshawlook: Hunterborn's
Scrimshaw stands beside each town's tanning rack on Skyrim's armour workbench
model, named Scrimshaw, and the Hunter stands at it to carve. Hunterborn gives
it Skyrim's sitting spot, SitCrossLeggedMarker.nif, which the box's model
lister found has a furniture marker and no collision, so as Hunterborn made it
nobody could see it or press E on it.

scripts/mods/Build-LastPlugin.py gives each furniture the policy names under
furnitureLooks the look of another. This holds that on small records made
here, without the game:

  1  the furniture takes the look's model, model data, bounds and markers,
     keeps its own editor id, name, bench keyword and workbench type, and
     carries the look's keywords but the ones the row leaves, after its own
     and each once;
  2  over a load order: a furniture or a look no plugin has, one deleted,
     and one whose editor id is not the policy's each stop the build;
  3  the policy names Hunterborn's Scrimshaw and Skyrim's armour workbench,
     leaving the workbench's own bench keyword.

    python tests/furniture-looks-cases.py

tests/test-9215-furniture-looks.js runs it on the build check.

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


def kw(*ids):
    return [(b'KSIZ', struct.pack('<I', len(ids))), (b'KWDA', struct.pack('<%dI' % len(ids), *ids))]


has = all(hasattr(bl, n) for n in ('furniture_look_sources', 'furniture_look_override'))
yes('the builder has furniture_look_sources and furniture_look_override', has)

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

    def entry(fid, pi, flags=0):
        return bl.Entry(b'FURN', flags, fid, 0, 0, None, pi)

    SPECIAL, SMITH, ARMOUR_TABLE, TEMPER, CAMERA = 0x6E9C7, 0xD932E, 0xADB78, 0x4F6FD, 0xA56D8
    workbench = [(b'EDID', b'CraftingBlacksmithArmorWorkbench\x00'), (b'OBND', struct.pack('<6h', -71, -72, -34, 26, 72, 69)),
                 (b'FULL', b'Workbench\x00'), (b'MODL', b'Furniture\\BlacksmithWorkbench01.nif\x00'), (b'MODT', b'\x02' * 60)] + \
        kw(CAMERA, SPECIAL, SMITH, ARMOUR_TABLE, TEMPER) + \
        [(b'PNAM', b'\x00' * 4), (b'FNAM', b'\x00\x00'), (b'KNAM', b'\x00' * 4), (b'MNAM', bytes.fromhex('01000040')),
         (b'WBDT', bytes.fromhex('070a')), (b'FNPR', bytes.fromhex('01000200'))]
    SCRIM_KW = 0x01025C09
    scrimshaw = [(b'EDID', b'_DS_FURN_Scrimshaw\x00'), (b'OBND', struct.pack('<6h', -59, -41, -42, 56, 84, 73)),
                 (b'FULL', b'Scrimshaw\x00'), (b'MODL', b'Furniture\\SitCrossLeggedMarker.nif\x00'), (b'MODT', b'\x01' * 12)] + \
        kw(SPECIAL, SCRIM_KW) + \
        [(b'PNAM', b'\x00' * 4), (b'FNAM', b'\x00\x00'), (b'KNAM', b'\x00' * 4), (b'MNAM', bytes.fromhex('01000040')),
         (b'WBDT', bytes.fromhex('0100')), (b'FNPR', bytes.fromhex('01000300'))]
    sky = FakePlugin('Skyrim.esm', 0, [], {0xD932F: workbench})
    hb = FakePlugin('Hunterborn.esp', 1, ['Skyrim.esm'], {0x01025C08: scrimshaw, 0x01025C10: scrimshaw})
    plugins = [sky, hb]
    win = {
        (b'FURN', ('skyrim.esm', 0xD932F)): entry(0xD932F, 0),
        (b'FURN', ('hunterborn.esp', 0x25C08)): entry(0x01025C08, 1),
        (b'FURN', ('hunterborn.esp', 0x25C10)): entry(0x01025C10, 1, bl.DELETED),
    }
    row = {'furniture': '25c08:Hunterborn.esp', 'edid': '_DS_FURN_Scrimshaw', 'look': 'd932f:Skyrim.esm',
           'lookEdid': 'CraftingBlacksmithArmorWorkbench', 'lookKeywordsLeft': ['adb78:Skyrim.esm']}

    def policy(*rows):
        return {'furnitureLooks': {'why': 'test', 'furniture': list(rows)}}

    # 1
    got = bl.furniture_look_sources(policy(row), plugins, win)
    yes('2 a named furniture and its look are found as their winners',
        [(f.fid, l.fid) for f, l, _ in got] == [(0x01025C08, 0xD932F)])
    rn = bl.Renumber()
    rn.masters = ['skyrim.esm', 'hunterborn.esp']
    fid, flags, data, _ = bl.furniture_look_override(plugins, got[0][0], got[0][1], row, rn, None)
    made = bl.subrecords(data)
    fields = dict(made)
    yes('1 it is Hunterborn\'s own record, its id in this plugin\'s numbering', fid == 0x01025C08 and flags == 0)
    yes('1 it takes the workbench\'s model, model data, bounds and markers',
        fields[b'MODL'] == b'Furniture\\BlacksmithWorkbench01.nif\x00' and fields[b'MODT'] == b'\x02' * 60 and
        fields[b'OBND'] == struct.pack('<6h', -71, -72, -34, 26, 72, 69) and
        fields[b'MNAM'] == bytes.fromhex('01000040') and fields[b'FNPR'] == bytes.fromhex('01000200'))
    yes('1 it keeps its own editor id, name and workbench type',
        fields[b'EDID'] == b'_DS_FURN_Scrimshaw\x00' and fields[b'FULL'] == b'Scrimshaw\x00' and
        fields[b'WBDT'] == bytes.fromhex('0100'))
    ids = list(struct.unpack('<%dI' % (len(fields[b'KWDA']) // 4), fields[b'KWDA']))
    yes('1 its own keywords first, then the workbench\'s but its bench keyword, each once',
        ids == [SPECIAL, SCRIM_KW, CAMERA, SMITH, TEMPER] and fields[b'KSIZ'] == struct.pack('<I', 5))
    yes('1 the fields are in Bethesda\'s order',
        [t for t, _ in made] == [b'EDID', b'OBND', b'FULL', b'MODL', b'MODT', b'KSIZ', b'KWDA', b'PNAM', b'FNAM',
                                 b'KNAM', b'MNAM', b'WBDT', b'FNPR'])

    # 2
    yes('2 a policy with none names nothing', bl.furniture_look_sources({}, plugins, win) == [])
    yes('2 a furniture no plugin has stops the build',
        'no plugin has' in stops(bl.furniture_look_sources, policy(dict(row, furniture='9999:Hunterborn.esp')), plugins, win))
    yes('2 a look no plugin has stops the build',
        'no plugin has' in stops(bl.furniture_look_sources, policy(dict(row, look='9999:Skyrim.esm')), plugins, win))
    yes('2 one deleted stops the build',
        'no plugin has' in stops(bl.furniture_look_sources, policy(dict(row, furniture='25c10:Hunterborn.esp')), plugins, win))
    yes('2 one whose editor id is not the policy\'s stops the build',
        'not the furniture' in stops(bl.furniture_look_sources, policy(dict(row, lookEdid='CraftingTanningRack')), plugins, win))

# 3
doc = json.load(open(os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), encoding='utf-8'))
looks = (doc.get('furnitureLooks') or {})
rows = [(r.get('furniture'), r.get('edid'), r.get('look'), r.get('lookEdid'), tuple(r.get('lookKeywordsLeft', [])))
        for r in looks.get('furniture', [])]
yes('3 the policy gives Hunterborn\'s Scrimshaw the armour workbench\'s look, leaving its bench keyword, with the reason',
    ('25c08:Hunterborn.esp', '_DS_FURN_Scrimshaw', 'd932f:Skyrim.esm', 'CraftingBlacksmithArmorWorkbench',
     ('adb78:Skyrim.esm',)) in rows and bool(looks.get('why')))

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
