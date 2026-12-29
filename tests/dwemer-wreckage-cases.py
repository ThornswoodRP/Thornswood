"""
dwemer-wreckage-cases.py

#8415, part A. Patrick, 7 Dec 2026, A on q-8415-dwemer-scrap: a Miner
breaks Dwemer scrap off wreckage in the Dwemer ruins, as a seam at expert.
This holds the two builders' parts on small records made here, without the
game:

  1  scripts/mods/Add-ContentRecords.py writes the wreckage vein: an ACTI
     of Thornswood-Content.esp's own (0x018034) carrying MineOreScript with
     its one property, Ore, set to Skyrim's Large Dwemer Plate Metal, the
     way Skyrim's own veins carry it, with the rubble pile's model and
     bounds and the word Mine on its prompt;
  2  scripts/mods/Build-LastPlugin.py (step 10e) holds each wreckage row to
     the scrap it stands in place of: a row whose scrap is where it was
     measured passes, and an id outside the wreckage's own or used twice, a
     cell that is not an interior or is won by a plugin it does not copy,
     and scrap that went, was deleted, lies in another cell, is something
     else now or moved each stop the build.

    python tests/dwemer-wreckage-cases.py

tests/test-8415-dwemer-scrap.js runs it.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def load(name, rel):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, *rel.split('/')))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cr = load('content_records', 'scripts/mods/Add-ContentRecords.py')
bl = load('build_last', 'scripts/mods/Build-LastPlugin.py')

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


# ------------------------------------------------------------------ 1 --
rec = cr.dwemer_wreckage_record()
pairs = dict(bl.subrecords(rec.data))
yes('1a the wreckage vein is an ACTI of the content plugin\'s own, 0x018034',
    rec.tag == b'ACTI' and rec.fid == (len(cr.PLUGIN_MASTERS) << 24 | 0x018034) and rec.fid == cr.DWEMER_WRECKAGE)
yes('1b its editor id and name', pairs.get(b'EDID') == b'ThornswoodActivatorDwemerWreckage\0' and
    pairs.get(b'FULL') == b'Dwemer Wreckage\0' and pairs.get(b'RNAM') == b'Mine\0')
yes('1c the rubble pile\'s model and bounds',
    pairs.get(b'MODL') == b'Dungeons\\Dwemer\\Rubble\\DweRubblePile07.nif\0' and
    struct.unpack('<6h', pairs.get(b'OBND', b'\0' * 12)) == (-141, -131, 0, 138, 139, 124))
vmad = pairs.get(b'VMAD', b'')
# version 5, object format 2, one script: MineOreScript, status 0, one
# property: Ore, type object (1), status edited (1), then the object: a zero,
# alias -1 and the form id. Skyrim's own veins carry the same bytes.
want = (struct.pack('<hhH', 5, 2, 1) + struct.pack('<H', 13) + b'MineOreScript' + b'\0' + struct.pack('<H', 1) +
        struct.pack('<H', 3) + b'Ore' + bytes([1, 1]) + struct.pack('<Hhi', 0, -1, 0x000C8864))
yes('1d MineOreScript with Ore set to Large Dwemer Plate Metal (Skyrim.esm 0xC8864)', vmad == want)
yes('1e the plate is Skyrim.esm\'s, the scrap the smelter takes', cr.DWEMER_PLATE_LARGE == 0x000C8864)


# ------------------------------------------------------------------ 2 --
class P(object):
    """A plugin as wreckage_places reads one: its name, its form ids and
    each record's subrecords."""
    def __init__(self, name, masters):
        self.name, self.masters, self.recs = name, masters, {}

    def gid(self, fid):
        idx = fid >> 24
        return ((self.masters[idx] if idx < len(self.masters) else self.name).lower(), fid & 0xFFFFFF)

    def data(self, e):
        return self.recs[e.fid]


SKY = P('Skyrim.esm', [])
MOD = P('SomeRuins.esp', ['Skyrim.esm'])
PLUGINS = [SKY, MOD]
CELL, SCRAP, OTHER_CELL = 0x01523D, 0x0F745E, 0x0016DF2
AT = [-12803.84, 2999.51, -2058.7]


def scrap_data(base=0x0C8864, at=None):
    return bl.pack_subrecords([(b'NAME', struct.pack('<I', base)),
                               (b'DATA', struct.pack('<6f', *((at or AT) + [0, 0, 0.002763])))])


def world(scrap=None, cell_pi=0, cell_ctx=None, scrap_cell=CELL, flags=0):
    SKY.recs = {SCRAP: scrap if scrap is not None else scrap_data()}
    win = {(b'CELL', ('skyrim.esm', CELL)): bl.Entry(b'CELL', 0, CELL, 0, 0, (cell_ctx, None), cell_pi)}
    if scrap is not False:
        win[(b'REFR', ('skyrim.esm', SCRAP))] = bl.Entry(b'REFR', flags, SCRAP, 0, 0, (None, scrap_cell), 0)
    return win


def row(**kw):
    r = {'id': 0xE00, 'cell': '1523d:Skyrim.esm', 'from': 'f745e:Skyrim.esm', 'fromBase': 'c8864:skyrim.esm',
         'fromAt': [-12803.84, 2999.51, -2058.7], 'pos': [-12803.84, 2999.51, -2058.7], 'rot': [0, 0, 0.002763]}
    r.update(kw)
    return r


got = bl.wreckage_places({'wreckage': [row()]}, PLUGINS, world(), set())
yes('2a a row whose scrap lies where it was measured is placed in its cell',
    len(got) == 1 and got[0][1] == ('skyrim.esm', CELL) and got[0][2].fid == SCRAP)
yes('2b an empty table places nothing', bl.wreckage_places({'wreckage': []}, PLUGINS, world(), set()) == [])
yes('2c the wreckage takes 0xE00 to 0xEFF, clear of the new seams and the fixed records, then 0x200000 up (#10186)',
    bl.DWEMER_WRECKAGE_IDS == ((0xE00, 0xEFF), (0x200000, 0x2FFFFF)) and bl.DWEMER_WRECKAGE_BASE == ('thornswood-content.esp', 0x018034))
yes('2d an id below 0xE00 stops the build', 'outside 0xE00 to 0xEFF' in
    stops(bl.wreckage_places, {'wreckage': [row(id=0xDFF)]}, PLUGINS, world(), set()))
yes('2e an id above 0xEFF (a fixed record\'s) stops the build', 'outside 0xE00 to 0xEFF' in
    stops(bl.wreckage_places, {'wreckage': [row(id=0xFF0)]}, PLUGINS, world(), set()))
yes('2e an id past them, from 0x200000, is placed (#10186)',
    len(bl.wreckage_places({'wreckage': [row(id=0x200000)]}, PLUGINS, world(), set())) == 1)
yes('2f an id used twice stops the build', 'used twice' in
    stops(bl.wreckage_places, {'wreckage': [row(), row()]}, PLUGINS, world(), set()))
yes('2g a cell that is not an interior stops the build', 'not an interior cell' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS, world(cell_ctx=('skyrim.esm', 0x3C)), set()))
yes('2h a cell won by a plugin this does not copy stops the build', 'which this plugin does not copy' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, [SKY, MOD], world(cell_pi=1), {'someruins.esp'}))
yes('2i scrap that went stops the build', 'is not in the load order' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS, world(scrap=False), set()))
yes('2j scrap a plugin deleted stops the build', 'is not in the load order' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS, world(flags=bl.DELETED), set()))
yes('2k scrap now in another cell stops the build', 'lies in another cell' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS, world(scrap_cell=OTHER_CELL), set()))
yes('2l scrap that is something else now stops the build', 'is no longer c8864:skyrim.esm' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS, world(scrap=scrap_data(base=0x0C8866)), set()))
yes('2m scrap that moved stops the build', 'no longer lies where it was measured' in
    stops(bl.wreckage_places, {'wreckage': [row()]}, PLUGINS,
          world(scrap=scrap_data(at=[-12803.84, 3010.0, -2058.7])), set()))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
