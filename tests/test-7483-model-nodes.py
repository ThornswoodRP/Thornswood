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
  R1  a part turned a quarter to the left goes to the left in both readers,
      this one and List-ToolRecords.py's box of a carried item (#9933: both
      turned every part the other way, so a trap's trigger on a turned part
      lay where nothing was);
  M3  of two archives holding a model, the later plugin's is read, and a
      loose file under meshes wins over both; every holder is named;
  M4  a model in no archive says NOT FOUND and the run exits 1;
  M5  a path with "..", a path that is no .nif and five models are refused;
  M7  a furniture marker lists each position's place, heading in degrees,
      animation and entry points, and a collision object says so (#4672);
  M8  a model's Havok collision is listed (#9022): the collision object's
      node and body, the body's layer by name (TRIGGER for a trigger
      volume) and shape, and a box shape's half sizes in Skyrim's units;
      every Havok block carries its first bytes in hex;
  M9  each animation a model carries is listed (#9928): its name, its length,
      the events it sends, and where each node it moves starts and ends;
  M10 a bounding box a model carries as extra data (BSBound, the BBX of a
      creature's skeleton.nif) gives its name, centre and half sizes
      (#10574);
  C1  a reference a later plugin deletes bare (no NAME, no DATA) keeps the
      base and place the plugin before gave it, says which plugin placed
      it, and so is still listed as deleted when in reach.
  C4  a reference prints what works it: what activates it, its links and
      the scripts on it with their values (#9928);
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


def tool_nif():
    """A part turned a quarter to the left, with a flat shape under it from
    the middle to (10, 1, 0) and a node at its end, (10, 0, 0)."""
    nif = FX.Nif()
    root, part, end, shape = nif.add('BSFadeNode'), nif.add('NiNode'), nif.add('NiNode'), nif.add('BSTriShape')
    nif.node(root, 'BSFadeNode', 'Tool', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [part])
    nif.node(part, 'NiNode', 'Part', 0, (0.0, 0.0, 0.0), FX.turn(0, 0, 90), 1.0, [end, shape])
    nif.node(end, 'NiNode', 'End', 0, (10.0, 0.0, 0.0), IDENT, 1.0, [])
    corners = b''.join(struct.pack('<4f', x, y, 0.0, 0.0) for x, y in ((0.0, 0.0), (10.0, 0.0), (10.0, 1.0)))
    nif.blocks[shape] = ['BSTriShape', nif.av('Handle', 0, (0.0, 0.0, 0.0), IDENT, 1.0) + bytes(16) + struct.pack('<3i', -1, -1, -1) +
                         struct.pack('<QHHI', 4 | 0x401 << 44, 1, 3, 54) + corners + struct.pack('<3H', 0, 1, 2) + bytes(4)]
    return nif.bytes()


def plate_nif():
    """A plate: a node holding a collision object whose body is on the
    TRIGGER layer, its shape a box 0.4 by 0.3 by 0.1 Havok units across."""
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    plate = nif.add('NiNode')
    coll = nif.add('bhkCollisionObject')
    body = nif.add('bhkRigidBody')
    box = nif.add('bhkBoxShape')
    nif.node(root, 'BSFadeNode', 'Plate01', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [plate])
    nif.node(plate, 'NiNode', 'TriggerPlate01', 0, (0.0, 0.0, 3.9), IDENT, 1.0, [])
    nif.blocks[coll] = ['bhkCollisionObject', struct.pack('<iHi', plate, 129, body)]
    nif.blocks[body] = ['bhkRigidBody', struct.pack('<iBBH', box, 12, 0, 0) + bytes(200)]
    nif.blocks[box] = ['bhkBoxShape', struct.pack('<If', 0, 0.01) + bytes(8) + struct.pack('<4f', 0.2, 0.15, 0.05, 0)]
    return nif.bytes()


def stair_nif():
    """A stair whose "Down05" lowers its steps 640 units in a second and a
    half, sending "TransDown05" at the end."""
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    steps = nif.add('NiNode')
    down = nif.add('NiControllerSequence')
    interp = nif.add('NiTransformInterpolator')
    move = nif.add('NiTransformData')
    text = nif.add('NiTextKeyExtraData')
    nif.node(root, 'BSFadeNode', 'Stairs01', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [steps])
    nif.node(steps, 'NiNode', 'Steps', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [])
    nif.blocks[down] = ['NiControllerSequence', struct.pack('<iII', nif.string('Down05'), 1, 1) +
                        struct.pack('<iiB5i', interp, -1, 0, nif.string('Steps'), -1, -1, -1, -1) +
                        struct.pack('<fiIfffii', 1.0, text, 2, 1.0, 0.0, 1.5, -1, -1) + bytes(2)]
    nif.blocks[interp] = ['NiTransformInterpolator', struct.pack('<8fi', 0, 0, 0, 1, 0, 0, 0, 1, move)]
    # Two turns first, so the moves are found behind them.
    nif.blocks[move] = ['NiTransformData', struct.pack('<II', 2, 1) + struct.pack('<10f', 0, 1, 0, 0, 0, 1.5, 1, 0, 0, 0) +
                        struct.pack('<II', 2, 1) + struct.pack('<8f', 0, 0, 0, 0, 1.5, 0, 0, -640) + struct.pack('<I', 0)]
    nif.blocks[text] = ['NiTextKeyExtraData', struct.pack('<iI', -1, 2) +
                        struct.pack('<fifi', 0.0, nif.string('start'), 1.5, nif.string('TransDown05'))]
    return nif.bytes()


def skeleton_nif():
    """A creature's skeleton: a root node carrying a BSBound named BBX,
    centred 60 units up, 30 by 40 by 60 units to each side."""
    nif = FX.Nif()
    root = nif.add('NiNode')
    box = nif.add('BSBound')
    nif.blocks[root] = ['NiNode', nif.av('NPC Root', 0, (0.0, 0.0, 0.0), IDENT, 1.0, extra=(box,)) +
                        struct.pack('<II', 0, 0)]
    nif.blocks[box] = ['BSBound', struct.pack('<i3f3f', nif.string('BBX'), 0.0, 0.0, 60.0, 30.0, 40.0, 60.0)]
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
    # The nine floats of a nif's rotation are the turn's rows (#9933), so
    # FX.turn(0, 0, 90) turns x to y. Root at (100, 0, 0): ForgeFire at
    # (10, 0, 5) lands at (100, 10, 5). Embers at (0, 3, 1) inside ForgeFire,
    # scale 2, is (10, 6, 7) in the root, turned (-6, 10, 7), so (94, 10, 7).
    yes('M1 ForgeFire\'s own translation is "at" (%s)' % fire.get('at'), fire.get('at') == [10.0, 0.0, 5.0])
    yes('M1 ForgeFire is placed with the root\'s turn and move (%s)' % fire.get('inModel'),
        fire.get('inModel') == [100.0, 10.0, 5.0])
    yes('M1 Embers is placed through two parents, turned and scaled (%s)' % embers.get('inModel'),
        embers.get('inModel') == [94.0, 10.0, 7.0])
    yes('M1 each names its parent block', fire.get('parent') == 0 and embers.get('parent') == 1)
    shader = next((r for r in rows if r.get('type') == 'BSEffectShaderProperty'), {})
    yes('M2 the particle system says so and names its shader (%s)' % embers.get('shader'),
        embers.get('particles') is True and embers.get('shader') == shader.get('block'))
    yes('M2 the shader\'s texture is listed (%s)' % shader.get('textures'),
        shader.get('textures') == ['textures\\effects\\fxfireembers01.dds'])
    yes('M2 a hidden node says so, a shown one does not',
        byname.get('Unlit', {}).get('hidden') is True and fire.get('hidden') is False)

    flames = byname.get('Flames', {})
    # Flames sits at ForgeFire's own place, (100, 10, 5) in the model, its
    # sphere 10 up and 30 round inside a node of scale 2: (100, 10, 25), 60.
    yes('M6 a shape\'s bounding sphere is placed and scaled in the model (%s)' % flames.get('sphere'),
        flames.get('sphere') == [100.0, 10.0, 25.0, 60.0])
    yes('M6 a node and a particle system carry no sphere', 'sphere' not in fire and 'sphere' not in embers)

    # A handle 10 along x with nothing round it, on a part turned a quarter to
    # the left: it has to end 10 along y.
    nodes, tools = module('list_model_nodes_7483', LISTER), module('list_tool_records_7483', os.path.join('scripts', 'dev', 'List-ToolRecords.py'))
    turned = nodes.nodes(tool_nif())
    end = next((r for r in turned if r.get('name') == 'End'), {})
    yes('R1 List-ModelNodes.py puts the end of a part turned left on the left (%s)' % end.get('inModel'),
        end.get('inModel') == [0.0, 10.0, 0.0])
    facts = tools.mesh_facts(tool_nif())
    yes('R1 so does List-ToolRecords.py\'s box (%s)' % facts, 'box (-1, 0, 0, 0, 10, 0)' in facts)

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

    traps = os.path.join(data, 'meshes', 'Traps')
    os.makedirs(traps)
    with open(os.path.join(traps, 'Plate01.nif'), 'wb') as f:
        f.write(plate_nif())
    code, rows, out = run(data, 'Traps\\Plate01.nif')
    coll = next((r for r in rows if r.get('type') == 'bhkCollisionObject'), {})
    body = next((r for r in rows if r.get('type') == 'bhkRigidBody'), {})
    box = next((r for r in rows if r.get('type') == 'bhkBoxShape'), {})
    yes('M8 the collision object names its node and body (%s %s %s)' % (coll.get('node'), coll.get('nodeName'), coll.get('body')),
        coll.get('nodeName') == 'TriggerPlate01' and coll.get('body') == body.get('block'))
    yes('M8 the body is on the TRIGGER layer and names its shape (%s %s)' % (body.get('layerName'), body.get('shape')),
        body.get('layer') == 12 and body.get('layerName') == 'TRIGGER' and body.get('shape') == box.get('block'))
    yes('M8 the box\'s half sizes are in Skyrim\'s units (%s)' % box.get('halfExtents'),
        box.get('halfExtents') == [14.0, 10.5, 3.5])

    with open(os.path.join(traps, 'Stairs01.nif'), 'wb') as f:
        f.write(stair_nif())
    code, rows, out = run(data, 'Traps\\Stairs01.nif')
    down = next((r for r in rows if r.get('type') == 'NiControllerSequence'), {})
    yes('M9 an animation gives its name, length and events (%s %s %s)' % (down.get('name'), down.get('to'), down.get('keys')),
        code == 0 and down.get('name') == 'Down05' and down.get('to') == 1.5 and
        down.get('keys') == [[0.0, 'start'], [1.5, 'TransDown05']])
    yes('M9 and where the node it moves starts and ends (%s)' % down.get('moves'),
        down.get('moves') == {'Steps': {'still': [0.0, 0.0, 0.0], 'first': [0.0, 0.0, 0.0],
                                        'last': [0.0, 0.0, -640.0], 'keys': 2}})
    yes('M8 every Havok block carries its first bytes in hex',
        all(r.get('hex') for r in (coll, body, box)) and coll.get('hex', '').startswith(struct.pack('<i', 1).hex()))
    yes('M8 the run exits 0 (%d)' % code, code == 0)

    creatures = os.path.join(data, 'meshes', 'Actors', 'Fixture', 'Character Assets')
    os.makedirs(creatures)
    with open(os.path.join(creatures, 'skeleton.nif'), 'wb') as f:
        f.write(skeleton_nif())
    code, rows, out = run(data, 'Actors\\Fixture\\Character Assets\\skeleton.nif')
    bound = next((r for r in rows if r.get('type') == 'BSBound'), {})
    yes('M10 a BSBound gives its name, centre and half sizes (%s %s %s)' % (bound.get('name'), bound.get('center'), bound.get('halfExtents')),
        code == 0 and bound.get('name') == 'BBX' and bound.get('center') == [0.0, 0.0, 60.0] and
        bound.get('halfExtents') == [30.0, 40.0, 60.0])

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

    # C5 (#9524): each plugin's own copy, in load order. A.esm places it,
    # B.esp moves it and starts it off with a parent, C.esp deletes it.
    moved = R.record(b'REFR', 0x100, [(b'NAME', struct.pack('<I', 0x50)),
                                      (b'DATA', struct.pack('<6f', 11.0, 21.0, 5.0, 0.0, 0.0, 0.0)),
                                      (b'XESP', struct.pack('<II', 0x70, 1))], 0x800)
    cpaths = [paths[0]]
    for name, body in (('Moves.esp', world_plugin([moved], ['A.esm'])), ('Drops.esp', world_plugin([bare], ['A.esm']))):
        cpaths.append(os.path.join(tmp, name))
        with open(cpaths[-1], 'wb') as f:
            f.write(body)
    cplugins = [WB.Plugin(p, os.path.basename(p)) for p in cpaths]
    copies = CR.copies_of(cplugins, {('a.esm', 0x100), ('a.esm', 0x999)})
    yes('C5 every copy of it, in load order (%s)' % copies.get(('a.esm', 0x100)),
        copies.get(('a.esm', 0x100)) == [
            {'by': 'A.esm', 'pos': [10.0, 20.0, 0.0]},
            {'by': 'Moves.esp', 'pos': [11.0, 21.0, 5.0], 'disabled': True, 'parent': ('a.esm', 0x70), 'opposite': True},
            {'by': 'Drops.esp', 'pos': None, 'deleted': True}])
    yes('C5 a reference no plugin carries has no copies (%s)' % copies.get(('a.esm', 0x999)),
        copies.get(('a.esm', 0x999)) == [])

    # C2 (#9508): a locked, owned chest says its lock and its owner.
    chest = R.record(b'REFR', 0x101, [(b'NAME', struct.pack('<I', 0x51)),
                                      (b'DATA', struct.pack('<6f', 12.0, 20.0, 0.0, 0.0, 0.0, 0.0)),
                                      (b'XLOC', bytes([50, 0, 0, 0]) + struct.pack('<I', 0x52) + bytes(12)),
                                      (b'XOWN', struct.pack('<I', 0x53))])
    path = os.path.join(tmp, 'C.esm')
    with open(path, 'wb') as f:
        f.write(world_plugin([chest], []))
    got = CR.walk_refs([WB.Plugin(path, 'C.esm')], lambda k, w, r: True).get(('c.esm', 0x101), {})
    yes('C2 the chest has its lock level and key (%s)' % got.get('lock'),
        got.get('lock') == {'level': 50, 'key': ('c.esm', 0x52)})
    yes('C2 the chest has its owner (%s)' % (got.get('owner'),), got.get('owner') == ('c.esm', 0x53))

    class FakeWorld:
        bases = {}
        def desc(self, k):
            return '%x:%s' % (k[1], k[0])
    out = CR.describe(FakeWorld(), ('c.esm', 0x101), got)
    yes('C2 the printed line names the lock and the owner (%s, %s)' % (out.get('lock'), out.get('owner')),
        out.get('lock') == {'level': 50, 'key': '52:c.esm'} and out.get('owner') == '53:c.esm')

    # C6 (#9523): a door says where it leads, and so does each copy of it.
    door = R.record(b'REFR', 0x105, [(b'NAME', struct.pack('<I', 0x54)),
                                     (b'DATA', struct.pack('<6f', 14.0, 20.0, 0.0, 0.0, 0.0, 0.0)),
                                     (b'XTEL', struct.pack('<I6fI', 0x106, 100.5, -200.25, 30.0, 0.0, 0.0, math.pi / 2, 0))])
    path = os.path.join(tmp, 'Door.esm')
    with open(path, 'wb') as f:
        f.write(world_plugin([door], []))
    dp = [WB.Plugin(path, 'Door.esm')]
    got = CR.walk_refs(dp, lambda k, w, r: True).get(('door.esm', 0x105), {})
    out = CR.describe(FakeWorld(), ('door.esm', 0x105), got)
    yes('C6 the door says the door it leads to, the spot and the way you face (%s)' % out.get('teleport'),
        out.get('teleport') == {'door': '106:door.esm', 'to': [100.5, -200.2, 30.0], 'turn': 90.0})
    dc = CR.copies_of(dp, {('door.esm', 0x105)})[('door.esm', 0x105)]
    yes('C6 its copy names the same teleport (%s)' % [CR.named(FakeWorld(), c) for c in dc],
        [CR.named(FakeWorld(), c) for c in dc] == [{'by': 'Door.esm', 'pos': [14.0, 20.0, 0.0],
                                                    'teleport': {'door': '106:door.esm', 'to': [100.5, -200.2, 30.0]}}])

    # C4 (#9928): what works a reference: the two that activate it, its
    # links and the scripts on it, each value as the record has it.
    def word(s):
        return struct.pack('<H', len(s)) + s

    def prop(name, kind, body):
        return word(name) + bytes([kind, 1]) + body
    vmad = (struct.pack('<hhH', 5, 2, 2) + word(b'GateScript') + b'\0' + struct.pack('<H', 5) +
            prop(b'Gate', 1, struct.pack('<HhI', 0, -1, 0x60)) + prop(b'Tiles', 11, struct.pack('<IHhIHhI', 2, 0, -1, 0x61, 0, -1, 0)) +
            prop(b'Count', 3, struct.pack('<i', -2)) + prop(b'Open', 5, b'\1') + prop(b'Wait', 4, struct.pack('<f', 1.5)) +
            word(b'Plain') + b'\0' + struct.pack('<H', 0))
    fields = [(b'VMAD', vmad), (b'NAME', struct.pack('<I', 0x51)), (b'XAPR', struct.pack('<If', 0x62, 0.5)),
              (b'XAPR', struct.pack('<If', 0x63, 0.0)), (b'XLKR', struct.pack('<II', 0x64, 0x65)),
              (b'XLKR', struct.pack('<II', 0, 0x66)), (b'DATA', struct.pack('<6f', 12.0, 20.0, 0.0, 0.0, 0.0, 0.0))]

    def gate(pairs, name):
        path = os.path.join(tmp, name)
        with open(path, 'wb') as f:
            f.write(world_plugin([R.record(b'REFR', 0x102, pairs)], []))
        return CR.walk_refs([WB.Plugin(path, name)], lambda k, w, r: True).get((name.lower(), 0x102), {})
    out = CR.describe(FakeWorld(), ('d.esm', 0x102), gate(fields, 'D.esm'))
    yes('C4 what activates it, with each delay (%s)' % out.get('activatedBy'),
        out.get('activatedBy') == [{'ref': '62:d.esm', 'after': 0.5}, {'ref': '63:d.esm', 'after': 0.0}])
    yes('C4 what it is linked to, with each keyword (%s)' % out.get('links'),
        out.get('links') == [{'keyword': '64:d.esm', 'ref': '65:d.esm'}, {'keyword': None, 'ref': '66:d.esm'}])
    yes('C4 the scripts on it, with their values (%s)' % out.get('scripts'),
        out.get('scripts') == {'GateScript': {'Gate': '60:d.esm', 'Tiles': ['61:d.esm', None], 'Count': -2, 'Open': True, 'Wait': 1.5},
                               'Plain': {}})
    try:
        CR.describe(FakeWorld(), ('e.esm', 0x102), gate([(b'VMAD', vmad + b'\0')] + fields[1:], 'E.esm'))
        said = ''
    except ValueError as e:
        said = str(e)
    yes('C4 scripts that do not read to their end stop it (%s)' % said, 'bytes' in said)

    # C3 (#9547): the deploy gate's line splits on spaces, so a plugin with
    # spaces in its name is written with _ for each, and the lister reads it
    # back as the load order names it. A name the load order has as written
    # is taken as written.
    lo = ['Skyrim.esm', 'Populated Cities Towns Villages Legendary.esp', 'Odd_Name.esp']
    yes('C3 underscores name the plugin with spaces (%s)' % (CR.key_of('23cd0:Populated_Cities_Towns_Villages_Legendary.esp', lo),),
        CR.key_of('23cd0:Populated_Cities_Towns_Villages_Legendary.esp', lo) == ('populated cities towns villages legendary.esp', 0x23cd0))
    yes('C3 a plugin whose own name has _ keeps it (%s)' % (CR.key_of('801:Odd_Name.esp', lo),),
        CR.key_of('801:Odd_Name.esp', lo) == ('odd_name.esp', 0x801))
    yes('C3 a name the load order lacks either way is left as written (%s)' % (CR.key_of('801:No_Such.esp', lo),),
        CR.key_of('801:No_Such.esp', lo) == ('no_such.esp', 0x801))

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
