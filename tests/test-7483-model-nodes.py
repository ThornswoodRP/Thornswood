"""
test-7483-model-nodes.py

#7483. A tester wrote "skyforge dont burn" from beside the Skyforge, and no
fire reference stands near it (List-CellRefs.py --near, on the box, 30 Nov
2026), so where its flames are drawn has to be read out of its model. The
deploy gate's List-GameData verb runs scripts/dev/List-ModelNodes.py on the
box for that. This runs it over a made-up data folder, and checks the change
to List-CellRefs.py that came with it:

  M1  a node inside a turned and scaled node is placed in the model with
      every parent's turn, scale and move ("inModel"), and its own "at";
  M2  a particle system says so, names its shader, and the shader's
      texture is listed; a hidden node says it is hidden;
  M6  a drawn shape's bounding sphere is placed in the model with its
      parents' turn, scale and move, its radius scaled ("sphere");
  M3  of two archives holding a model, the later plugin's is read, and a
      loose file under meshes wins over both; every holder is named;
  M4  a model in no archive says NOT FOUND and the run exits 1;
  M5  a path with "..", a path that is no .nif and five models are refused;
  M7  a furniture marker lists each position's place, heading in degrees,
      animation and entry points, and a collision object says so (#4672);
  C1  a reference a later plugin deletes bare (no NAME, no DATA) keeps the
      base and place the plugin before gave it, says which plugin placed
      it, and so is still listed as deleted when in reach.
  B1  --beside (#4672) lists every placed reference of the bases the
      pattern names, indoors, with what stands within reach of it in the
      same cell and nothing from another cell or out of reach; each
      neighbour's "inFrame" is its place in the matched reference's own
      frame (x right, y the way it faces) and its turn from it.

Read only, apart from its own temporary folder.
"""

import importlib.util
import json
import math
import os
import re
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-ModelNodes.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


FX = module('from_game_fixture_7483', os.path.join('tests', 'fixtures', '2827', 'from-game-fixture.py'))
IDENT = FX.IDENT


def forge_nif(mark):
    """A forge: a root turned 90 degrees about z, a node of it moved and
    scaled, and in that a particle system with an effect shader; a hidden
    node beside. mark names the copy, so the test can tell which was read."""
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    fire = nif.add('NiNode')
    embers = nif.add('NiParticleSystem')
    flame = nif.add('BSTriShape')
    shader = nif.add('BSEffectShaderProperty')
    hidden = nif.add('NiNode')
    nif.node(root, 'BSFadeNode', mark, 0, (100.0, 0.0, 0.0), FX.turn(0, 0, 90), 1.0, [fire, hidden])
    nif.node(fire, 'NiNode', 'ForgeFire', 0, (10.0, 0.0, 5.0), IDENT, 2.0, [embers, flame])
    nif.blocks[flame] = ['BSTriShape', nif.av('Flames', 0, (0.0, 0.0, 0.0), IDENT, 1.0) +
                         struct.pack('<4f', 0, 0, 10, 30) + struct.pack('<iii', -1, shader, -1) + bytes(16)]
    nif.blocks[embers] = ['NiParticleSystem', nif.av('Embers', 0, (0.0, 3.0, 1.0), IDENT, 1.0) +
                          struct.pack('<4f', 0, 0, 0, 50) + struct.pack('<iii', -1, shader, -1) + bytes(12)]
    tex = 'textures\\effects\\fxfireembers01.dds'
    nif.blocks[shader] = ['BSEffectShaderProperty', struct.pack('<iIi', nif.string(''), 0, -1) +
                          struct.pack('<II', 0, 0) + struct.pack('<4f', 0, 0, 1, 1) +
                          struct.pack('<I', len(tex)) + tex.encode('ascii') + bytes(16)]
    nif.node(hidden, 'NiNode', 'Unlit', 1, (0.0, 0.0, 0.0), IDENT, 1.0, [])
    # A seat in front of the forge, facing back at it, and its collision.
    seat = nif.add('BSFurnitureMarkerNode')
    nif.blocks[seat] = ['BSFurnitureMarkerNode', struct.pack('<iI', nif.string('FRN'), 2) +
                        struct.pack('<4fHH', 0.0, -40.0, 0.0, math.pi, 1, 3) +
                        struct.pack('<4fHH', 12.5, -40.0, 0.0, 0.0, 2, 1)]
    nif.add('bhkCollisionObject', struct.pack('<iHi', 0, 1, -1))
    return nif.bytes()


def run(data, models):
    p = subprocess.run([sys.executable, LISTER, '--data', data, '--models', models],
                       capture_output=True, text=True, timeout=60, cwd=ROOT)
    rows = []
    for line in p.stdout.splitlines():
        if line.startswith('{'):
            rows.append(json.loads(line))
    return p.returncode, rows, p.stdout + p.stderr


FOLDER = 'meshes\\architecture\\fixture'
MODEL = 'Architecture\\Fixture\\Forge01.nif'

with tempfile.TemporaryDirectory(prefix='tw-7483-') as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    # Skyrim's own archive and a later plugin's both hold the model.
    FX.archive(os.path.join(data, 'Skyrim - Meshes0.bsa'), [(FOLDER, 'forge01.nif', forge_nif('Vanilla'))])
    FX.archive(os.path.join(data, 'JKs Skyrim.bsa'), [(FOLDER, 'forge01.nif', forge_nif('Later'))], compressed=True)

    code, rows, out = run(data, MODEL)
    head = rows[0] if rows else {}
    byname = {r.get('name'): r for r in rows if 'name' in r}
    yes('M3 the later plugin\'s archive is the copy read (%s)' % head.get('read'),
        head.get('read') == 'JKs Skyrim.bsa' and 'Later' in byname)
    yes('M3 both archives are named as holders, Skyrim\'s first (%s)' % head.get('foundIn'),
        head.get('foundIn') == ['Skyrim - Meshes0.bsa', 'JKs Skyrim.bsa'])
    yes('the run exits 0 when the model is read (%d)' % code, code == 0)

    fire, embers = byname.get('ForgeFire', {}), byname.get('Embers', {})
    # The nine floats of a nif's rotation are the turn's columns (nif.xml
    # Matrix33, the reading scripts/mods/Build-NoticeBoard.py takes, M = the
    # floats' rows turned over), so FX.turn(0, 0, 90) written as rows turns
    # x to -y. Root at (100, 0, 0): ForgeFire at (10, 0, 5) lands at
    # (100, -10, 5). Embers at (0, 3, 1) inside ForgeFire, scale 2, is
    # (10, 6, 7) in the root, turned (6, -10, 7), so (106, -10, 7).
    yes('M1 ForgeFire\'s own translation is "at" (%s)' % fire.get('at'), fire.get('at') == [10.0, 0.0, 5.0])
    yes('M1 ForgeFire is placed with the root\'s turn and move (%s)' % fire.get('inModel'),
        fire.get('inModel') == [100.0, -10.0, 5.0])
    yes('M1 Embers is placed through two parents, turned and scaled (%s)' % embers.get('inModel'),
        embers.get('inModel') == [106.0, -10.0, 7.0])
    yes('M1 each names its parent block', fire.get('parent') == 0 and embers.get('parent') == 1)
    shader = next((r for r in rows if r.get('type') == 'BSEffectShaderProperty'), {})
    yes('M2 the particle system says so and names its shader (%s)' % embers.get('shader'),
        embers.get('particles') is True and embers.get('shader') == shader.get('block'))
    yes('M2 the shader\'s texture is listed (%s)' % shader.get('textures'),
        shader.get('textures') == ['textures\\effects\\fxfireembers01.dds'])
    yes('M2 a hidden node says so, a shown one does not',
        byname.get('Unlit', {}).get('hidden') is True and fire.get('hidden') is False)

    flames = byname.get('Flames', {})
    # Flames sits at ForgeFire's own place, (100, -10, 5) in the model, its
    # sphere 10 up and 30 round inside a node of scale 2: (100, -10, 25), 60.
    yes('M6 a shape\'s bounding sphere is placed and scaled in the model (%s)' % flames.get('sphere'),
        flames.get('sphere') == [100.0, -10.0, 25.0, 60.0])
    yes('M6 a node and a particle system carry no sphere', 'sphere' not in fire and 'sphere' not in embers)

    seat = next((r for r in rows if r.get('type') == 'BSFurnitureMarkerNode'), {})
    yes('M7 a furniture marker lists each position, heading in degrees, animation and entry (%s)' % seat.get('markers'),
        seat.get('name') == 'FRN' and seat.get('markers') == [
            {'at': [0.0, -40.0, 0.0], 'heading': 180.0, 'animation': 1, 'entry': 3},
            {'at': [12.5, -40.0, 0.0], 'heading': 0.0, 'animation': 2, 'entry': 1}])
    yes('M7 a collision object says so', any(r.get('type') == 'bhkCollisionObject' and r.get('collision') is True
                                             for r in rows))

    loose = os.path.join(data, 'meshes', 'Architecture', 'Fixture')
    os.makedirs(loose)
    with open(os.path.join(loose, 'Forge01.nif'), 'wb') as f:
        f.write(forge_nif('Loose'))
    code, rows, out = run(data, MODEL)
    head = rows[0] if rows else {}
    yes('M3 a loose file wins over every archive (%s)' % head.get('read'),
        head.get('read') == 'loose' and any(r.get('name') == 'Loose' for r in rows))

    code, rows, out = run(data, MODEL + ',Architecture\\Fixture\\Nowhere01.nif')
    yes('M4 a model in no archive says NOT FOUND and exits 1 (%d)' % code,
        code == 1 and 'NOT FOUND Architecture\\Fixture\\Nowhere01.nif' in out and
        any(r.get('name') == 'Loose' for r in rows))

    for bad, what in (('..\\..\\Thornswood-Last.esp', 'a path out of meshes'),
                      ('Architecture\\..\\Forge01.nif', 'a path with ..'),
                      ('Architecture\\Fixture\\Forge01.dds', 'a path that is no .nif'),
                      (','.join([MODEL] * 5), 'five models')):
        code, rows, out = run(data, bad)
        yes('M5 %s is refused (%d)' % (what, code), code == 2 and 'STOP.' in out and not rows)

    # C1: List-CellRefs over two made-up plugins.
    R = module('rift_fixture_7483', os.path.join('tests', 'riftweald-unlock-cases.py'))
    CR = module('list_cell_refs_7483', os.path.join('scripts', 'dev', 'List-CellRefs.py'))
    WB = module('wb_7483', os.path.join('scripts', 'dev', 'Build-WoodworkingBenches.py'))

    def world_plugin(refs, masters):
        cell = R.record(b'CELL', 0x200, [(b'DATA', b'\x02\x00')]) + R.group(struct.pack('<I', 0x200), 6,
                R.group(struct.pack('<I', 0x200), 9, b''.join(refs)))
        world = R.record(b'WRLD', 0x3c, [(b'EDID', b'FixtureWorld\0')]) + R.group(struct.pack('<I', 0x3c), 1, cell)
        return R.plugin([R.group(b'WRLD', 0, world)], masters)

    placed = R.record(b'REFR', 0x100, [(b'NAME', struct.pack('<I', 0x50)),
                                       (b'DATA', struct.pack('<6f', 10.0, 20.0, 0.0, 0.0, 0.0, 0.0))])
    bare = R.record(b'REFR', 0x100, [], 0x20)
    paths = []
    for name, body in (('A.esm', world_plugin([placed], [])), ('B.esp', world_plugin([bare], ['A.esm']))):
        paths.append(os.path.join(tmp, name))
        with open(paths[-1], 'wb') as f:
            f.write(body)
    plugins = [WB.Plugin(p, os.path.basename(p)) for p in paths]
    refs = CR.walk_refs(plugins, lambda k, w, r: bool(r['pos']) and (r['pos'][0] - 10) ** 2 + (r['pos'][1] - 20) ** 2 < 100)
    r = refs.get(('a.esm', 0x100), {})
    yes('C1 the bare delete is the winning record (by %s, flags %s)' % (r.get('by'), r.get('flags')),
        r.get('by') == 'B.esp' and (r.get('flags', 0) & 0x20) != 0)
    yes('C1 it keeps the base and place A.esm gave it (%s, %s)' % (r.get('base'), r.get('pos') and r['pos'][:3]),
        r.get('base') == ('a.esm', 0x50) and r.get('pos') and tuple(r['pos'][:3]) == (10.0, 20.0, 0.0))
    yes('C1 it says which plugin placed it (%s)' % r.get('placedBy'), r.get('placedBy') == 'A.esm')

    # B1: --beside over a made-up interior: a writing chair turned 90
    # degrees, a desk 60 units ahead of it, a cup 500 units off, and a desk
    # in another cell at the same spot.
    import contextlib
    import io as _io

    def base(tag, fid, edid):
        return R.record(tag, fid, [(b'EDID', edid.encode() + b'\0'), (b'OBND', struct.pack('<6h', -30, -20, 0, 30, 60, 90))])

    def ref(fid, b, x, y, z, rz):
        return R.record(b'REFR', fid, [(b'NAME', struct.pack('<I', b)),
                                       (b'DATA', struct.pack('<6f', x, y, z, 0.0, 0.0, math.radians(rz)))])

    def interior(cid, refs):
        cell = R.record(b'CELL', cid, [(b'DATA', b'\x01\x00')])
        return R.group(struct.pack('<I', 0), 2, R.group(struct.pack('<I', 0), 3,
               cell + R.group(struct.pack('<I', cid), 6, R.group(struct.pack('<I', cid), 9, b''.join(refs)))))

    # Turned 90 degrees, the chair faces world +x, so ahead of it is +x.
    hall = interior(0x300, [ref(0x301, 0x60, 100.0, 100.0, 0.0, 90.0), ref(0x302, 0x61, 160.0, 100.0, 0.0, 90.0),
                            ref(0x303, 0x62, 600.0, 100.0, 0.0, 0.0)])
    other = interior(0x310, [ref(0x311, 0x61, 100.0, 100.0, 0.0, 0.0)])
    beside = os.path.join(tmp, 'Beside.esm')
    with open(beside, 'wb') as f:
        f.write(R.plugin([R.group(b'FURN', 0, base(b'FURN', 0x60, 'CommonWritingChair01R')),
                          R.group(b'STAT', 0, base(b'STAT', 0x61, 'NobleDesk01') + base(b'STAT', 0x62, 'Cup01')),
                          R.group(b'CELL', 0, hall + other)]))
    bp = [WB.Plugin(beside, 'Beside.esm')]
    bw = WB.World(bp)
    said = _io.StringIO()
    with contextlib.redirect_stdout(said):
        CR.list_beside(bp, bw, (re.compile('^CommonWritingChair[A-Za-z0-9_]*$', re.I), 200.0, 'CommonWritingChair*'))
    lines = [json.loads(x) for x in said.getvalue().splitlines() if x.startswith('{')]
    heads = [x['beside'] for x in lines if 'beside' in x]
    near = [x for x in lines if 'beside' not in x]
    yes('B1 the one placed writing chair is listed, in its cell (%s)' % heads,
        len(heads) == 1 and heads[0]['ref'] == '301:Beside.esm' and heads[0]['where'] == '300:Beside.esm')
    yes('B1 only the desk in its own cell and reach stands beside it (%s)' % [x['ref'] for x in near],
        [x['ref'] for x in near] == ['302:Beside.esm'])
    yes('B1 the desk stands 60 ahead of the chair, square to it (%s)' % (near[0]['inFrame'] if near else None),
        bool(near) and near[0]['inFrame'] == [0.0, 60.0, 0.0, 0.0] and near[0]['away'] == 60)
    yes('B1 the desk\'s bounds are given (%s)' % (near[0]['bounds'] if near else None),
        bool(near) and near[0]['bounds'] == [-30, -20, 0, 30, 60, 90])
    yes('B1 the count line says how many were matched', '1 placed reference(s) of CommonWritingChair*' in said.getvalue())

print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
