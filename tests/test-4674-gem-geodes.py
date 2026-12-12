"""
test-4674-gem-geodes.py

#4674. Patrick, 26 Oct 2026, A: garnet and diamond come from the master
Miner's gem geodes like the other four. Skyrim has no garnet or diamond
geode, so scripts/mods/Add-ContentRecords.py makes them: each of the six is
Dragonborn's ruby geode of its shape copied whole, with its own editor id,
name, model and Ore. This holds that copier on small plugins made here from
the ruby geodes' own bytes, read on One on 7 Dec 2026, without the game:

  1  the six geodes are made, a garnet and a diamond of each of the three
     shapes, under their own form ids, with their names, the garnet in the
     ruby's model and the diamond in the white crystal model of its shape;
  2  every other subrecord is the ruby's, in the ruby's order, its form ids
     in the content plugin's numbering and its names written in plain, and
     the Ore property is the geode's gem and nothing else of the scripts
     changes;
  3  a ruby geode that is not the record it was read as (another editor id,
     another model or another Ore) or is missing stops the build;
  4  the header's description names them once and still fits its 512 bytes,
     and no other record has their form ids (read over the laid content
     plugin when there is one).

    python tests/test-4674-gem-geodes.py

Prints PASS, FAIL or SKIP per check and exits 1 when any fails.
"""
import importlib.util
import os
import shutil
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('acr', os.path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'))
acr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acr)
last = acr.last_plugin_module()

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
        return str(x) or 'stopped'
    return ''


def z(s):
    return s.encode('latin1') + b'\x00'


# The ruby geode's script block, byte for byte as Dragonborn.esm has it
# (DLC2MineGemRuby01 to 03 carry the same one): MineOreScript, twelve
# properties, Ore = Skyrim's ruby (0x00063B42), lItemGems10 = Dragonborn's
# own list (0x0202930F in its numbering, after its two masters).
VMAD = bytes.fromhex(
    '0500020001000d004d696e654f7265536372697074000c0012005265736f75726365436f756e74546f74616c0301010000'
    '001100416368696576656d656e7473517565737401010000ffff5dc80f0003004f726501010000ffff423b06000b0044'
    '7253634f72654f70656e01010000ffffae9501001600436964686e614d696e65506c6179657242656452454601010000'
    'ffff3e920d000b006c4974656d47656d73313001010000ffff0f93020210006d696e654f7265546f6f6c734c69737401'
    '010000ffffc4ac10001200436964686e614d696e654c6f636174696f6e01010000ffff918c010012004469616c6f6775'
    '65436964686e614d696e6501010000ffffac62030004004d53303201010000ffff5e0a04000e004661696c7572654d65'
    '737361676501010000ffffaadd0d000f004465706c657465644d65737361676501010000ffffc92b0e00')
# Per shape: object id, bounds, name string, worked out model, activate string.
SHAPES = {
    1: (0x28EA0, 'c0ff9dffc2ff48005c004700', 0x1A83, 'DLC02\\Effects\\GemMine01empty.nif', 0x1544),
    2: (0x28EA1, 'ccffcfffe6ff310045004c00', 0x1C10, 'DLC02\\Effects\\GemMine02Empty.nif', 0x1E18),
    3: (0x28EA2, 'deffd3fff2ff37002b007a00', 0x1BE0, 'DLC02\\Effects\\GemMine03empty.nif', 0x147E),
}
STRINGS = {0x1A83: b'Ruby Geode', 0x1C10: b'Ruby Geode', 0x1BE0: b'Ruby Geode',
           0x1544: b'Mine', 0x1E18: b'Mine', 0x147E: b'Mine'}


def ruby(n, edid=None, model=None, vmad=VMAD):
    obj, box, full, empty, rnam = SHAPES[n]
    return [(b'EDID', z(edid or 'DLC2MineGemRuby0%d' % n)), (b'VMAD', vmad), (b'OBND', bytes.fromhex(box)),
            (b'FULL', struct.pack('<I', full)),
            (b'MODL', z(model or 'DLC02\\Effects\\GemMineOrange0%d.nif' % n)),
            (b'MODT', b'\x02' + bytes(11)), (b'DEST', bytes.fromhex('6400000001000000')),
            (b'DSTD', bytes.fromhex('3200000900000000000000000000000000000000')), (b'DMDL', z(empty)),
            (b'DMDT', b'\x02' + bytes(11)), (b'DSTF', b''), (b'PNAM', bytes.fromhex('cc4c3300')),
            (b'RNAM', struct.pack('<I', rnam)), (b'FNAM', b'\x00\x00')]


def dragonborn(folder, records):
    """A Dragonborn.esm with Skyrim's and Update's masters, localised, whose
    ACTI group holds records ({object id: subrecords}), and its strings."""
    head = acr.pack_subrecords([(b'HEDR', struct.pack('<fiI', 0.94, len(records), 0x800)),
                                (b'MAST', z('Skyrim.esm')), (b'DATA', bytes(8)),
                                (b'MAST', z('Update.esm')), (b'DATA', bytes(8))])
    out = b'TES4' + struct.pack('<III', len(head), 0x81, 0) + bytes(8) + head
    body = b''
    for obj, pairs in records.items():
        data = acr.pack_subrecords(pairs)
        body += b'ACTI' + struct.pack('<III', len(data), 0, 0x02000000 | obj) + bytes(8) + data
    out += b'GRUP' + struct.pack('<I', 24 + len(body)) + b'ACTI' + struct.pack('<i', 0) + bytes(8) + body
    with open(os.path.join(folder, 'Dragonborn.esm'), 'wb') as f:
        f.write(out)
    os.makedirs(os.path.join(folder, 'Strings'), exist_ok=True)
    ids = sorted(STRINGS)
    blob, index = b'', b''
    for sid in ids:
        index += struct.pack('<II', sid, len(blob))
        blob += STRINGS[sid] + b'\x00'
    with open(os.path.join(folder, 'Strings', 'dragonborn_english.strings'), 'wb') as f:
        f.write(struct.pack('<II', len(ids), len(blob)) + index + blob)


def ore_of(vmad):
    tree = last.vmad_parse(vmad, False)
    return {p['name'].decode(): p['value']['fid'] for s in tree['scripts'] for p in s['props'] if p['type'] == 1}


root = tempfile.mkdtemp(prefix='test-4674-')
try:
    masters = list(acr.PLUGIN_MASTERS)
    good = os.path.join(root, 'good')
    os.makedirs(good)
    dragonborn(good, {SHAPES[n][0]: ruby(n) for n in (1, 2, 3)})
    made = acr.gem_geode_records(good, masters)
    by = {r.editor_id(): r for r in made}

    # 1
    want = ['ThornswoodMineGem%s0%d' % (g, n) for g in ('Garnet', 'Diamond') for n in (1, 2, 3)]
    yes('1 six geodes, a garnet and a diamond of each shape', sorted(by) == sorted(want) and len(made) == 6)
    yes('1 under form ids 0x501D000 to 0x501D005, ACTI, in the content plugin\'s own index',
        [r.fid for r in made] == list(range(0x501D000, 0x501D006)) and all(r.tag == b'ACTI' for r in made)
        and all(r.fid >> 24 == len(masters) for r in made))
    yes('1 named Garnet Geode and Diamond Geode',
        all(dict(acr.subrecords(by[e].data))[b'FULL'] == z(e[17:-2] + ' Geode') for e in want))
    yes('1 the garnet keeps the ruby\'s model and the diamond wears the white crystal of its shape',
        all(dict(acr.subrecords(by['ThornswoodMineGemGarnet0%d' % n].data))[b'MODL'] ==
            z('DLC02\\Effects\\GemMineOrange0%d.nif' % n) and
            dict(acr.subrecords(by['ThornswoodMineGemDiamond0%d' % n].data))[b'MODL'] ==
            z('DLC02\\Effects\\GemMineWhite0%d.nif' % n) for n in (1, 2, 3)))

    # 2
    same = True
    for e in want:
        n = int(e[-1])
        src, got = ruby(n), acr.subrecords(by[e].data)
        if [t for t, _ in src] != [t for t, _ in got]:
            same = False
            continue
        for (t, a), (_, b) in zip(src, got):
            if t in (b'EDID', b'FULL', b'MODL', b'VMAD', b'RNAM'):
                continue
            same = same and a == b
    yes('2 every other subrecord is the ruby\'s of the same shape, in the ruby\'s order', same)
    yes('2 the activate words are written in plain, out of Dragonborn\'s strings',
        all(dict(acr.subrecords(r.data))[b'RNAM'] == b'Mine\x00' for r in made))
    ores = {e: ore_of(dict(acr.subrecords(by[e].data))[b'VMAD']) for e in want}
    before = ore_of(VMAD)
    yes('2 Ore is the geode\'s gem: Skyrim\'s garnet 0x63B45 and diamond 0x63B47',
        all(ores[e]['Ore'] == (0x63B45 if 'Garnet' in e else 0x63B47) for e in want))
    yes('2 Dragonborn\'s own form ids move to its index among the five masters (lItemGems10 0x0402930F)',
        all(ores[e]['lItemGems10'] == 0x0402930F for e in want))
    yes('2 nothing else of the scripts changes',
        all({k: v for k, v in ores[e].items() if k not in ('Ore', 'lItemGems10')} ==
            {k: v for k, v in before.items() if k not in ('Ore', 'lItemGems10')} for e in want) and
        all(len(dict(acr.subrecords(by[e].data))[b'VMAD']) == len(VMAD) for e in want))

    # 3
    def stops_with(name, records):
        folder = os.path.join(root, name)
        os.makedirs(folder)
        dragonborn(folder, records)
        return stops(acr.gem_geode_records, folder, masters)
    rubies = {SHAPES[n][0]: ruby(n) for n in (1, 2, 3)}
    yes('3 a ruby geode under another editor id stops the build',
        'not DLC2MineGemRuby02' in stops_with('edid', {**rubies, 0x28EA1: ruby(2, edid='DLC2MineGemRuby09')}))
    yes('3 a ruby geode in another model stops the build',
        'GemMineOrange03' in stops_with('model', {**rubies, 0x28EA2: ruby(
            3, model='DLC02\\Effects\\GemMineRed03.nif')}))
    amethyst = VMAD.replace(struct.pack('<I', 0x00063B42), struct.pack('<I', 0x00063B46))
    yes('3 a ruby geode whose Ore is another gem stops the build',
        'is the ruby' in stops_with('ore', {**rubies, 0x28EA0: ruby(1, vmad=amethyst)}))
    yes('3 a missing ruby geode stops the build',
        'has no' in stops_with('gone', {k: v for k, v in rubies.items() if k != 0x28EA2}))
finally:
    shutil.rmtree(root, ignore_errors=True)

# 4
geode_keys = ['ACTI ThornswoodMineGem%s0%d' % (g, n) for g in ('Garnet', 'Diamond') for n in (1, 2, 3)]
text, unnamed = acr.description_of(geode_keys)
yes('4 the geodes are named by a row of their own', not unnamed and b'gem geodes' in text)
laid = os.path.join(ROOT, 'game', 'content', 'Thornswood-Content.esp')
if os.path.isfile(laid):
    with open(laid, 'rb') as f:
        buf = f.read()
    head = 24 + struct.unpack_from('<I', buf, 4)[0]
    keys = ['%s %s' % (r.tag.decode(), r.editor_id()) for r in acr.every_record(acr.parse(buf, head, len(buf)))
            if r.tag not in (b'REFR', b'CELL', b'WRLD')]
    keys = [k for k in keys if k not in geode_keys] + geode_keys
    taken = {r.fid for r in acr.every_record(acr.parse(buf, head, len(buf)))
             if r.editor_id() not in [k[5:] for k in geode_keys]}
    yes('4 no other record of the laid content plugin has one of the geodes\' form ids',
        not taken & {g[0] for g in acr.GEM_GEODES})
    text, unnamed = acr.description_of(keys + ['CELL ', 'WRLD ', 'REFR '])
    yes('4 with every record of the laid content plugin the description names the geodes once and fits '
        '%d bytes (%d)' % (acr.DESCRIPTION_MOST, len(text) + 1),
        not unnamed and text.count(b'gem geodes') == 1 and len(text) + 1 <= acr.DESCRIPTION_MOST)
else:
    print('SKIP  4 no laid content plugin to read the description over')

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
