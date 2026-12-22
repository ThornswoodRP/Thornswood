"""
test-8991-model-triggers.py

#8991. A pressure plate's trigger is a phantom inside its model, not an
XPRM, so the engine is to make the trigger from the model, and
scripts/dev/List-ModelTriggers.py lists every activator's model trigger for
it. This runs the lister over a made-up data folder:

  T1  a plate's phantom on L_TRIGGER is listed as a box: its centre in the
      model (the bhkTransformShape's move), its half sizes, not turned;
  T2  the plate's activators are counted by the record that wins: a later
      plugin that gives an activator the plate's model adds it, and one that
      takes the model away takes it off the old model;
  T3  a body on another layer (a blade's rigid body, ANIMSTATIC) is no
      trigger, and its model prints nothing;
  T4  a phantom hung on a node that is turned and moved is placed with that
      node's turn and move, and says it is turned;
  T5  a convex phantom gives its points' bounds and its planes in the model;
  T6  a model in no archive and not loose is named missing;
  T7  the last line counts activators, models and those with a trigger;
  N1  List-ModelNodes.py gives each node's turn and scale in the model and a
      phantom's and a transform shape's transform.

Read only, apart from its own temporary folder.
"""

import importlib.util
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-ModelTriggers.py')
NODES = os.path.join(ROOT, 'scripts', 'dev', 'List-ModelNodes.py')
HAVOK = 69.99124
passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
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


FX = module('from_game_fixture_8991', os.path.join('tests', 'fixtures', '2827', 'from-game-fixture.py'))
IDENT = FX.IDENT


def h(v):
    return v / HAVOK


def matrix(turn=((1, 0, 0), (0, 1, 0), (0, 0, 1)), move=(0, 0, 0)):
    """hkTransform: three columns of the turn, then the move in Havok units."""
    cols = []
    for c in range(3):
        cols += [turn[0][c], turn[1][c], turn[2][c], 0.0]
    return struct.pack('<16f', *(cols + [h(move[0]), h(move[1]), h(move[2]), 0.0]))


def phantom(nif, shape, layer=12, turn=((1, 0, 0), (0, 1, 0), (0, 0, 1)), move=(0, 0, 0)):
    body = struct.pack('<iBBH', shape, layer, 0, 0) + bytes(28) + matrix(turn, move)
    return nif.add('bhkSimpleShapePhantom', body)


def box(nif, half):
    return nif.add('bhkBoxShape', struct.pack('<If', 0, 0.01) + bytes(8) +
                   struct.pack('<4f', h(half[0]), h(half[1]), h(half[2]), 0))


def moved(nif, shape, move):
    return nif.add('bhkTransformShape', struct.pack('<i', shape) + bytes(16) + matrix(move=move))


def plate_nif(name, node_t=(0.0, 0.0, 0.0), node_rot=IDENT):
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    holder = nif.add('NiNode')
    nif.node(root, 'BSFadeNode', name, 0, (0.0, 0.0, 0.0), IDENT, 1.0, [holder])
    nif.node(holder, 'NiNode', name + 'Trigger', 0, node_t, node_rot, 1.0, [])
    b = box(nif, (40, 30, 7))
    t = moved(nif, b, (0, 0, 7))
    ph = phantom(nif, t)
    nif.add('bhkSPCollisionObject', struct.pack('<iHi', holder, 129, ph))
    return nif.bytes()


def blade_nif():
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    nif.node(root, 'BSFadeNode', 'Blade', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [])
    b = box(nif, (4, 1, 72))
    body = nif.add('bhkRigidBody', struct.pack('<iBBH', b, 2, 0, 0) + bytes(200))
    nif.add('bhkCollisionObject', struct.pack('<iHi', root, 129, body))
    return nif.bytes()


def wall_nif():
    """A convex phantom: the cube 0..10 on each axis."""
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    nif.node(root, 'BSFadeNode', 'Wall', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [])
    pts = [(x, y, z) for x in (0, 10) for y in (0, 10) for z in (0, 10)]
    normals = [(1, 0, 0, -10), (-1, 0, 0, 0), (0, 1, 0, -10), (0, -1, 0, 0), (0, 0, 1, -10), (0, 0, -1, 0)]
    body = struct.pack('<If', 0, 0.05) + bytes(24) + struct.pack('<I', len(pts))
    body += b''.join(struct.pack('<4f', h(x), h(y), h(z), 0) for x, y, z in pts)
    body += struct.pack('<I', len(normals))
    body += b''.join(struct.pack('<4f', nx, ny, nz, h(d)) for nx, ny, nz, d in normals)
    shape = nif.add('bhkConvexVerticesShape', body)
    ph = phantom(nif, shape)
    nif.add('bhkSPCollisionObject', struct.pack('<iHi', root, 129, ph))
    return nif.bytes()


def sub(tag, value):
    return tag + struct.pack('<H', len(value)) + value


def record(sig, fid, subs):
    data = b''.join(subs)
    return sig + struct.pack('<III', len(data), 0, fid) + bytes(8) + data


def acti(fid, edid, model=None):
    subs = [sub(b'EDID', edid.encode() + b'\0')]
    if model is not None:
        subs.append(sub(b'MODL', model.encode() + b'\0'))
    return record(b'ACTI', fid, subs)


def plugin(path, masters, records):
    head = [sub(b'HEDR', struct.pack('<fII', 1.7, len(records), 0x800))]
    for m in masters:
        head += [sub(b'MAST', m.encode() + b'\0'), sub(b'DATA', bytes(8))]
    body = b''.join(records)
    grup = b'GRUP' + struct.pack('<I', 24 + len(body)) + b'ACTI' + struct.pack('<I', 0) + bytes(8) + body
    with open(path, 'wb') as fh:
        fh.write(record(b'TES4', 0, head) + grup)


def write(folder):
    data = os.path.join(folder, 'Data')
    traps = os.path.join(data, 'meshes', 'Traps')
    os.makedirs(traps)
    # Named as the records name them: a loose file is found by its path, and
    # on Linux case counts.
    for name, b in (('Plate.nif', plate_nif('Plate')),
                    ('TurnedPlate.nif', plate_nif('Turned', (100.0, 0.0, 0.0), FX.turn(0, 0, 90))),
                    ('Blade.nif', blade_nif()), ('Wall.nif', wall_nif())):
        with open(os.path.join(traps, name), 'wb') as fh:
            fh.write(b)
    plugin(os.path.join(data, 'Skyrim.esm'), [], [
        acti(0x100, 'PlateA', 'Traps\\Plate.nif'),
        acti(0x101, 'Blade', 'Traps\\Blade.nif'),
        acti(0x102, 'WasBlade', 'Traps\\Blade.nif'),
        acti(0x103, 'WasPlate', 'Traps\\Plate.nif'),
        acti(0x104, 'Turned', 'Traps\\TurnedPlate.nif'),
        acti(0x105, 'Wall', 'Traps\\Wall.nif'),
        acti(0x106, 'Gone', 'Traps\\Gone.nif'),
        acti(0x107, 'NoModel'),
    ])
    plugin(os.path.join(data, 'Mod.esp'), ['Skyrim.esm'], [
        acti(0x102, 'WasBlade', 'Traps\\Plate.nif'),
        acti(0x103, 'WasPlate', 'Traps\\Blade.nif'),
    ])
    with open(os.path.join(folder, 'plugins.txt'), 'w') as fh:
        fh.write('*Mod.esp\n')


def run(folder):
    p = subprocess.run([sys.executable, LISTER, '--data', os.path.join(folder, 'Data'),
                        '--plugins', os.path.join(folder, 'plugins.txt')],
                       capture_output=True, text=True, timeout=60, cwd=ROOT)
    rows = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')]
    return p.returncode, rows, p.stdout + p.stderr


def near(a, b, tol=0.05):
    return a is not None and len(a) == len(b) and all(abs(x - y) <= tol for x, y in zip(a, b))


work = tempfile.mkdtemp(prefix='test-8991-')
try:
    write(work)
    code, rows, out = run(work)
    by = {}
    for r in rows:
        by.setdefault(r['model'].lower(), []).append(r)
    plate = (by.get('traps\\plate.nif') or [{}])[0]
    yes('T1 the plate is a box on L_TRIGGER, 7 up, 40 by 30 by 7, not turned (%s)' % json.dumps(plate),
        plate.get('shape') == 'box' and plate.get('layer') == 12 and plate.get('body') == 'bhkSimpleShapePhantom'
        and near(plate.get('center'), [0, 0, 7]) and near(plate.get('halfExtents'), [40, 30, 7])
        and plate.get('turned') is False)
    yes('T2 the plate counts the activators whose winning record has its model (%s)' % plate.get('edids'),
        plate.get('activators') == 2 and plate.get('edids') == ['PlateA', 'WasBlade'])
    yes('T3 the blade, on ANIMSTATIC, is no trigger', 'traps\\blade.nif' not in by)
    turned = (by.get('traps\\turnedplate.nif') or [{}])[0]
    yes('T4 a turned, moved node places the box (%s)' % json.dumps(turned),
        near(turned.get('center'), [100, 0, 7]) and near(turned.get('halfExtents'), [40, 30, 7])
        and turned.get('turned') is True)
    yes('T4 it is turned the way the node is, a quarter to the left (#9933: %s)' % turned.get('turn'),
        turned.get('turn') == [[0, -1, 0], [1, 0, 0], [0, 0, 1]])
    wall = (by.get('traps\\wall.nif') or [{}])[0]
    planes = wall.get('planes') or []
    yes('T5 a convex phantom gives its bounds and planes (%s)' % json.dumps(wall),
        wall.get('shape') == 'convex' and near(wall.get('min'), [0, 0, 0]) and near(wall.get('max'), [10, 10, 10])
        and len(planes) == 6 and near(planes[0], [1, 0, 0, -10]))
    gone = (by.get('traps\\gone.nif') or [{}])[0]
    yes('T6 a model nowhere is named missing', gone.get('missing') is True and gone.get('edids') == ['Gone'])
    last = [l for l in out.splitlines() if l.endswith('unreadable')]
    yes('T7 the last line counts them (%s)' % (last[-1] if last else out),
        code == 0 and bool(last) and last[-1].startswith('8 activator(s), 5 model(s), 3 with a trigger, 0 unreadable'))

    p = subprocess.run([sys.executable, NODES, '--data', os.path.join(work, 'Data'), '--models', 'Traps\\TurnedPlate.nif'],
                       capture_output=True, text=True, timeout=60, cwd=ROOT)
    nrows = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')]
    node = [r for r in nrows if r.get('name') == 'TurnedTrigger']
    ph = [r for r in nrows if r.get('type') == 'bhkSimpleShapePhantom']
    tr = [r for r in nrows if r.get('type') == 'bhkTransformShape']
    yes('N1 the nodes lister gives a node\'s turn and scale, and the transforms',
        bool(node) and 'turnInModel' in node[0] and node[0].get('scaleInModel') == 1.0
        and bool(ph) and ph[0].get('transform', {}).get('move') == [0, 0, 0]
        and bool(tr) and near(tr[0].get('transform', {}).get('move'), [0, 0, 7]))
finally:
    shutil.rmtree(work, ignore_errors=True)

print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
