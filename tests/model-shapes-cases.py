"""
model-shapes-cases.py

    python tests/model-shapes-cases.py   (run by tests/test-4673-model-shapes.js)

#4673. No soul gem bench could stand in Sybille Stentor's rooms in the Blue
Palace, because the station builder counted the four SLGCCeiCap01 pieces
there as their bounds, a box from the floor to 400 units up. Each is really
ceiling some 300 to 400 units up and a floor tile at the floor
(List-ModelNodes.py on the box, 23 Dec 2026). scripts/dev/model_shapes.py
reads what a model draws, and scripts/dev/Build-StationSites.py counts each
thing as that. This holds both to made-up models in a made-up Data folder:

  S1  a model's triangles are placed by its node tree: a shape under a node
      moved, turned a quarter and doubled sits where the tree puts it
  S2  a hidden node's shapes and an editor marker are left out
  S3  a skinned shape, Skyrim LE's NiTriShape, a shape whose data does not
      add up and a model in no archive are not read, each says why, and
      Models.get gives None for them
  S4  a loose model under meshes wins over an archive's, and of two
      archives the later plugin's is read
  S5  a reference's model is placed as its bounds' corners are, by the
      same turn and scale (wb.rot3), tilted on all three axes or turned
      about the upright only (then looked at in the model's own frame)
  S6  Sybille's room: a soul gem bench under a ceiling cap, beside its
      floor tile, is clear by what the cap draws, and touches it counted
      as its bounds, as the builder did before
  S7  a column in the bench's outline is in its way by what it draws too
  S8  a screen whose corners are far off and whose edge passes 20 units from
      the bench is that near: the nearest solid thing is under the 30
      units the builder keeps, and the bench is refused
  S9  a model that draws nothing is in nobody's way, and where somebody
      stands at that furniture still is
  S10 cut to heights, a triangle keeps only its part between them; a flat
      piece at the floor is not in the way 6 units above it
  S11 a reference turned a quarter and scaled, looked at in its model's
      frame, is in the way where its bounds' corners put it and not on the
      other side, and its distance is in the world's units; so is one
      tilted on two axes, whose triangles are placed in the world
  S12 bsa.read_one, by bsa.index, gives a file the bytes bsa.read gives it,
      compressed, with its name in its data, or stored the other way from
      its archive
  S13 what makes the measure faster changes no answer: among a room of
      walls, floor and clutter, a reference's touches kept per height band
      is the shape's own test, the nearest thing found within 30 units is
      the one found looking everywhere, and a model's nearest triangle
      looked for within a bound is the one found without it
  S14 reusing a station's edge projections agrees with projecting both
      outlines from scratch, including at the edge tolerance

Read only, apart from its own temporary folder.
"""
import importlib.util
import math
import os
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DEV = os.path.join(ROOT, 'scripts', 'dev')
sys.path.insert(0, DEV)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


FX = load('from_game_fixture_4673', os.path.join(ROOT, 'tests', 'fixtures', '2827', 'from-game-fixture.py'))
ms = load('model_shapes', os.path.join(DEV, 'model_shapes.py'))
wb = load('build_woodworking_benches', os.path.join(DEV, 'Build-WoodworkingBenches.py'))
st = load('build_station_sites', os.path.join(DEV, 'Build-StationSites.py'))
IDENT = FX.IDENT

passed = failed = 0


def yes(what, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what + (('  (' + detail + ')') if detail else ''))


def near(a, b, tol=0.01):
    return all(abs(x - y) <= tol for x, y in zip(a, b))


# ----------------------------------------------------------- made-up models --

def shape(nif, at, name, flags, pts, tris, t=(0.0, 0.0, 0.0), rot=IDENT, sc=1.0, skin=-1, size=None):
    """A BSTriShape of these points (each three floats and a fourth for the
    bitangent, 16 bytes) and triangles."""
    data = b''.join(struct.pack('<4f', p[0], p[1], p[2], 0.0) for p in pts)
    data += b''.join(struct.pack('<3H', *k) for k in tris)
    dsize = len(data) if size is None else size
    nif.blocks[at] = ['BSTriShape', nif.av(name, flags, t, rot, sc) + bytes(16) + struct.pack('<3i', skin, -1, -1) +
                      struct.pack('<QHHI', 4 | 0x401 << 44, len(tris), len(pts), dsize) + data + bytes(4)]


def box_tris(x0, y0, z0, x1, y1, z1):
    """A closed box: eight corners, twelve triangles."""
    pts = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    tris = []
    for a, b, c, d in q:
        tris += [(a, b, c), (a, c, d)]
    return pts, tris


def flat(x0, y0, x1, y1, z):
    return [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2), (0, 2, 3)]


def model(parts, hidden=(), marker=False):
    """A root holding one node per part; parts: [(pts, tris, node t, rot, sc)]."""
    nif = FX.Nif()
    root = nif.add('BSFadeNode')
    kids = []
    for n, (pts, tris, t, rot, sc) in enumerate(parts):
        node, sh = nif.add('NiNode'), nif.add('BSTriShape')
        nif.node(node, 'NiNode', 'Part%d' % n, 1 if n in hidden else 0, t, rot, sc, [sh])
        shape(nif, sh, 'Part%d:0' % n, 0, pts, tris)
        kids.append(node)
    if marker:
        mk = nif.add('BSTriShape')
        shape(nif, mk, 'EditorMarker', 0, *box_tris(-500, -500, 0, 500, 500, 500))
        kids.append(mk)
    nif.node(root, 'BSFadeNode', 'Root', 0, (0.0, 0.0, 0.0), IDENT, 1.0, kids)
    return nif.bytes()


def cap():
    """SLGCCeiCap01 as the box read it: a ceiling piece round (144, -144)
    from 360 to 400 up, and a floor tile 32 across at the floor."""
    c = model([box_tris(78, -210, 360, 210, -78, 400) + ((0.0, 0.0, 0.0), IDENT, 1.0),
               flat(128, -160, 160, -128, 0.0) + ((0.0, 0.0, 0.0), IDENT, 1.0)])
    return c


# S1, S2: the node tree.
one = model([([(10.0, 0.0, 0.0), (10.0, 5.0, 0.0), (10.0, 0.0, 5.0)], [(0, 1, 2)], (100.0, 0.0, 0.0),
              FX.turn(0, 0, 90), 2.0)])
tris = ms.triangles(one)
# Turned a quarter about z, (10, 0, 0) goes to (0, 10, 0); doubled, 20; moved, 100 along x.
yes('S1 a shape under a node moved, turned a quarter and doubled sits where the node tree puts it',
    len(tris) == 1 and near(tris[0][0], (100.0, 20.0, 0.0)) and near(tris[0][1], (90.0, 20.0, 0.0))
    and near(tris[0][2], (100.0, 20.0, 10.0)), repr(tris))
two = model([box_tris(0, 0, 0, 10, 10, 10) + ((0.0, 0.0, 0.0), IDENT, 1.0),
             box_tris(50, 50, 0, 60, 60, 10) + ((0.0, 0.0, 0.0), IDENT, 1.0)], hidden=(1,), marker=True)
tris = ms.triangles(two)
yes('S2 a hidden node\'s shapes and an editor marker are left out',
    len(tris) == 12 and max(max(p[0] for p in t) for t in tris) <= 10.0, '%d triangles' % len(tris))

# S3: what is not read.
nif = FX.Nif()
root, sh = nif.add('BSFadeNode'), nif.add('BSTriShape')
nif.node(root, 'BSFadeNode', 'Root', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [sh])
shape(nif, sh, 'Body', 0, *box_tris(0, 0, 0, 1, 1, 1), skin=5)
skinned = nif.bytes()
nif = FX.Nif()
root, sh = nif.add('BSFadeNode'), nif.add('NiTriShape')
nif.node(root, 'BSFadeNode', 'Root', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [sh])
nif.blocks[sh] = ['NiTriShape', nif.av('Old', 0, (0.0, 0.0, 0.0), IDENT, 1.0) + bytes(32)]
legacy = nif.bytes()
nif = FX.Nif()
root, sh = nif.add('BSFadeNode'), nif.add('BSTriShape')
nif.node(root, 'BSFadeNode', 'Root', 0, (0.0, 0.0, 0.0), IDENT, 1.0, [sh])
shape(nif, sh, 'Short', 0, *box_tris(0, 0, 0, 1, 1, 1), size=7)
short = nif.bytes()

tmp = tempfile.mkdtemp(prefix='tw-4673-shapes-')
data = os.path.join(tmp, 'Data')
loose = os.path.join(data, 'meshes', 'test')
os.makedirs(loose)
for name, b in (('skinned.nif', skinned), ('legacy.nif', legacy), ('short.nif', short), ('cap.nif', cap())):
    with open(os.path.join(loose, name), 'wb') as fh:
        fh.write(b)
models = ms.Models(data, ['Skyrim.esm'])
got = [models.get('test\\' + n) for n in ('skinned.nif', 'legacy.nif', 'short.nif', 'none.nif')]
why = [models.unread.get('test\\' + n, '') for n in ('skinned.nif', 'legacy.nif', 'short.nif', 'none.nif')]
yes('S3 a skinned shape, an NiTriShape, data that does not add up and a missing model are not read, each with why',
    got == [None] * 4 and 'skinned' in why[0] and 'NiTriShape' in why[1] and 'does not add up' in why[2]
    and 'no archive' in why[3], repr(why))

# S4: which copy is read.
small = model([box_tris(0, 0, 0, 1, 1, 1) + ((0.0, 0.0, 0.0), IDENT, 1.0)])
big = model([box_tris(0, 0, 0, 2, 2, 2) + ((0.0, 0.0, 0.0), IDENT, 1.0)])
huge = model([box_tris(0, 0, 0, 3, 3, 3) + ((0.0, 0.0, 0.0), IDENT, 1.0)])
FX.archive(os.path.join(data, 'Skyrim - Meshes0.bsa'),
           [('meshes\\test', 'both.nif', small), ('meshes\\test', 'archived.nif', small)])
FX.archive(os.path.join(data, 'ModA.bsa'), [('meshes\\test', 'archived.nif', big)])
with open(os.path.join(loose, 'both.nif'), 'wb') as fh:
    fh.write(huge)
models = ms.Models(data, ['Skyrim.esm', 'ModA.esp'])
top = lambda t: max(t.box(i)[3] for i in range(t.n)) if t else None
yes('S4 a loose model wins over an archive\'s, and the later plugin\'s archive over Skyrim\'s',
    top(models.get('test\\both.nif')) == 3.0 and top(models.get('test/archived.nif')) == 2.0,
    '%r %r' % (top(models.get('test\\both.nif')), top(models.get('test/archived.nif'))))

# S5: placed as the bounds' corners are.
ob = (-20.0, -10.0, 0.0, 30.0, 40.0, 50.0)
pts, ts = box_tris(*ob)
r = {'pos': [500.0, -300.0, 64.0], 'rot': [0.3, -0.2, 1.1], 'scale': 1.5}
shape_ = ms.Shape([tuple(pts[i] for i in t) for t in ts])
placed = ms.Placed(shape_, r['pos'], wb.rot3(*r['rot']), r['scale'])
upright = dict(r, rot=[0.0, 0.0, 1.1])
flat_placed = ms.Placed(shape_, upright['pos'], wb.rot3(*upright['rot']), upright['scale'])
corners = wb.corners(r, ob)
flat_corners = wb.corners(upright, ob)
yes('S5 a reference\'s model is placed by the same turn and scale as its bounds\' corners, tilted or upright',
    placed.tilted and not flat_placed.tilted
    and all(any(near(c, placed._out(p), 0.001) for i in range(placed.shape.n) for p in placed.shape.tri(i))
            for c in corners)
    and abs(placed.lo - min(c[2] for c in corners)) < 0.001
    and all(any(near(c[:2], p, 0.001) for p in flat_placed.points) for c in flat_corners)
    and abs(flat_placed.hi - max(c[2] for c in flat_corners)) < 0.001, repr(corners[:2]))

# S6 to S9: a room.
class World(object):
    def __init__(self, bases, shapes):
        self.bases, self.shapes = bases, shapes

    def desc(self, k):
        return str(k)


CAP_OB = (77.0, -210.0, 0.0, 210.0, -77.0, 400.0)
COL_OB = (-20.0, -20.0, 0.0, 20.0, 20.0, 300.0)
bases = {'cap': ('STAT', 'SLGCCeiCap01', CAP_OB, None, 'Skyrim.esm', 'test\\cap.nif'),
         'col': ('STAT', 'Column', COL_OB, None, 'Skyrim.esm', 'test\\col.nif'),
         'wall': ('STAT', 'Wall', (-250.0, -1.0, 0.0, 250.0, 1.0, 300.0), None, 'Skyrim.esm', 'test\\wall.nif'),
         'seat': ('FURN', 'NobleChair01', (-25.0, -25.0, 0.0, 25.0, 25.0, 90.0), None, 'Skyrim.esm',
                  'test\\nothing.nif')}
with open(os.path.join(loose, 'col.nif'), 'wb') as fh:
    fh.write(model([box_tris(*COL_OB) + ((0.0, 0.0, 0.0), IDENT, 1.0)]))
# A screen seen side on: one tall triangle from (-250, 0) to (250, 0), its
# top corner far off too, every corner over 200 units from the bench.
with open(os.path.join(loose, 'wall.nif'), 'wb') as fh:
    fh.write(model([([(-250.0, 0.0, 0.0), (250.0, 0.0, 0.0), (0.0, 0.0, 300.0)], [(0, 1, 2)],
                     (0.0, 0.0, 0.0), IDENT, 1.0)]))
with open(os.path.join(loose, 'nothing.nif'), 'wb') as fh:
    fh.write(model([box_tris(-25, -25, 0, 25, 25, 90) + ((0.0, 0.0, 0.0), IDENT, 1.0)], hidden=(0,)))

hall = ('cell', 'C')


def placed_ref(base, x, y):
    return {'space': hall, 'flags': 0, 'pos': [x, y, 0.0], 'rot': [0.0, 0.0, 0.0], 'scale': 1.0, 'base': base}


def square_mesh(x0, y0, x1, y1, z, step):
    verts, tris, index = [], [], {}

    def v(x, y):
        if (x, y) not in index:
            index[(x, y)] = len(verts) // 3
            verts.extend([x, y, z])
        return index[(x, y)]
    x = x0
    while x < x1:
        y = y0
        while y < y1:
            a, b, c, d = v(x, y), v(x + step, y), v(x + step, y + step), v(x, y + step)
            tris += [(a, b, c, 0), (a, c, d, 0)]
            y += step
        x += step
    return verts, tris


vs, nts = square_mesh(-800, -800, 800, 800, 0.0, 25)
ground = st.Ground({'nav': (hall, vs, nts)}, hall, 0.0, 0.0, 1600)
gem = st.KINDS['gem']
bench = (-40.0, -25.0, 0.0, 40.0, 25.0, 90.0)


def check(refs, x, y, shapes=True):
    world = World(bases, ms.Models(data, ['Skyrim.esm']) if shapes else None)
    stuff = st.things_round(world, refs, hall, 0.0, 0.0, 1500.0, set())
    spot = st.Spot(gem, ground, stuff, 0.0, None, False)
    got, why = spot.check(x, y, 0.0, bench)
    if not got:
        return got, why, stuff
    dist, nearest = spot.nearest(x, y, 0.0, got[0], bench)
    if nearest and dist < st.MARGIN:
        return None, 'under %d units from %s (%.1f)' % (st.MARGIN, nearest['edid'], dist), stuff
    return got, 'clear, nearest %s at %.1f' % (nearest['edid'] if nearest else None, dist), stuff


# The bench stands under the cap, 40 units clear of its floor tile.
refs = {'c1': placed_ref('cap', 0.0, 0.0)}
got, why, stuff = check(refs, 100.0, -100.0 + 0.0, shapes=True)
gone, why2, _ = check(refs, 100.0, -100.0, shapes=False)
yes('S6 a bench under a ceiling cap, beside its floor tile, is clear by what the cap draws, and touches it by its bounds',
    got is not None and gone is None and 'SLGCCeiCap01' in why2, '%s / %s' % (why, why2))

refs = {'k1': placed_ref('col', 110.0, -100.0)}
got, why, _ = check(refs, 100.0, -100.0)
yes('S7 a column in the bench\'s outline is in its way by what it draws', got is None and 'Column' in why, why)

# The screen's edge runs along y = 0 at x -250 to 250; the bench's back edge
# is 25 from its middle, and the one who uses it stands in front, so a bench
# at y -45 has its back 20 from the screen.
refs = {'w1': placed_ref('wall', 0.0, 0.0)}
got, why, stuff = check(refs, 0.0, -45.0)
yes('S8 a screen whose corners are far off is as near as its edge: 20 units, under the 30 kept, and refused',
    got is None and 'Wall' in why and '(20.0)' in why, why)

refs = {'s1': placed_ref('seat', 0.0, 0.0)}
stuff = st.things_round(World(bases, ms.Models(data, ['Skyrim.esm'])), refs, hall, 0.0, 0.0, 1500.0, set())
yes('S9 a model that draws nothing is in nobody\'s way, and where its user stands still is',
    [t['edid'] for t in stuff] == ['NobleChair01, where its user stands'] and not stuff[0]['solid'],
    repr([t['edid'] for t in stuff]))

tri = ((0.0, 0.0, 0.0), (100.0, 0.0, 0.0), (0.0, 0.0, 200.0))
part = ms.clip(tri, 50.0, 100.0)
xs = sorted(round(p[0], 3) for p in part)
yes('S10 cut to heights a triangle keeps only its part between them, and a floor tile is not in the way above it',
    xs and min(xs) == 0.0 and max(xs) == 75.0 and ms.clip(((0, 0, 0), (1, 0, 0), (0, 1, 0)), 6.0, 140.0) == [],
    repr(part))


# A column 100 units out along the model's x, in a reference turned a
# quarter and doubled: it stands where its bounds' corners put it, and not
# where a frame turned the other way would.
bases['far'] = ('STAT', 'FarColumn', (80.0, -20.0, 0.0, 120.0, 20.0, 300.0), None, 'Skyrim.esm', 'test\\far.nif')
with open(os.path.join(loose, 'far.nif'), 'wb') as fh:
    fh.write(model([box_tris(80, -20, 0, 120, 20, 300) + ((0.0, 0.0, 0.0), IDENT, 1.0)]))
turned = dict(placed_ref('far', 300.0, 0.0), rot=[0.0, 0.0, math.pi / 2], scale=2.0)
cs = wb.corners(turned, bases['far'][2])
cx, cy = sum(c[0] for c in cs) / 8.0, sum(c[1] for c in cs) / 8.0
at, why_at, _ = check({'f1': turned}, cx, cy)
off, why_off, _ = check({'f1': turned}, 600.0 - cx, -cy)
# The same column leaning, tilted on two axes: in the way where its bounds'
# corners stand at the bench's heights, clear on the other side.
leaning = dict(placed_ref('far', 300.0, 0.0), rot=[0.15, -0.1, math.pi / 2], scale=2.0)
cs = [c for c in wb.corners(leaning, bases['far'][2])]
lx, ly = sum(c[0] for c in cs) / 8.0, sum(c[1] for c in cs) / 8.0
lean_at, why_lean, _ = check({'f2': leaning}, lx, ly)
lean_off, why_lean_off, _ = check({'f2': leaning}, 600.0 - lx, -ly)
# The screen doubled: its edge still runs along y = 0, and 20 units off is 20.
wide = dict(placed_ref('wall', 0.0, 0.0), scale=1.2)
got8, why8, _ = check({'w2': wide}, 0.0, -45.0)
yes('S11 a reference turned a quarter and scaled is looked at in its own frame: in the way where its bounds are, '
    'clear on the other side, and as far off in the world\'s units',
    at is None and 'FarColumn' in why_at and off is not None and got8 is None and '(20.0)' in why8
    and lean_at is None and 'FarColumn' in why_lean and lean_off is not None,
    '%s / %s / %s / %s / %s' % (why_at, why_off, why8, why_lean, why_lean_off))

# S12: one file read from the archive's index is the file a whole read gives.
bsa = load('bsa_4673', os.path.join(DEV, 'bsa.py'))
same = []
for n, kw in enumerate(({'compressed': True}, {'embed': True}, {'compressed': True, 'toggle': ('meshes\\t\\b.nif',)})):
    path = os.path.join(tmp, 'kinds%d.bsa' % n)
    FX.archive(path, [('meshes\\t', 'a.nif', small), ('meshes\\t', 'b.nif', big), ('meshes\\u', 'c.nif', huge)], **kw)
    whole = bsa.read(path)
    idx = bsa.index(path)
    same.append(all(bsa.read_one(path, idx, k) == v for k, v in whole.items()) and len(whole) == 3
                and bsa.read_one(path, idx, 'meshes/t/none.nif') is None)
yes('S12 a file read alone from an archive\'s index is what reading the archive whole gives, '
    'compressed, with names in its data, or stored the other way', all(same), repr(same))

# S13: the same answers, faster.
import random  # noqa: E402
rnd = random.Random(4673)


def blob(n, r, h):
    return [tuple((cx + rnd.uniform(-8, 8), cy + rnd.uniform(-8, 8), cz + rnd.uniform(-8, 8)) for _ in range(3))
            for cx, cy, cz in [(rnd.uniform(-r, r), rnd.uniform(-r, r), rnd.uniform(0, h)) for _ in range(n)]]


def slab(x0, y0, x1, y1, z0, z1, n):
    out = []
    for i in range(n):
        for j in range(n):
            ax, bx = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            az, bz = z0 + (z1 - z0) * j / n, z0 + (z1 - z0) * (j + 1) / n
            ay, by = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
            q = [(ax, ay, az), (bx, by, az), (bx, by, bz), (ax, ay, bz)]
            out += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    return out


room = ms.Shape(slab(-256, 256, 256, 256, 0, 380, 8) + slab(256, -256, 256, 256, 0, 380, 8)
                + [((-256, -256, 0), (256, -256, 0), (256, 256, 0)), ((-256, -256, 0), (256, 256, 0), (-256, 256, 0))])
kinds = [room] + [ms.Shape(blob(n, r, h)) for n, r, h in ((120, 30, 40), (300, 50, 90), (80, 20, 160))]
things, refs = [], []
for k in range(40):
    sh = room if k < 4 else kinds[1 + k % 3]
    x, y = ((k % 2) * 512 - 256, (k // 2) * 512 - 256) if k < 4 else (rnd.uniform(-500, 500), rnd.uniform(-500, 500))
    tilt = (0.0, 0.0) if k % 7 else (0.12, -0.08)
    P = ms.Placed(sh, [x, y, rnd.uniform(-4, 4)], wb.rot3(tilt[0], tilt[1], rnd.uniform(0, 6.28)), rnd.choice((1.0, 0.8, 1.3)))
    refs.append(P)
    things.append(st.thing('r%d' % k, 'T%d' % k, wb.hull(P.points), P.lo, P.hi, True, shape=P))
kind = st.KINDS['gem']


class FineSpot(st.Spot):
    BUCKET = 16.0       # squares smaller than the 30 units, so a lookup short of them shows


spot = FineSpot(kind, None, things, 0.0, None, False)
ob = (-40.0, -25.0, 0.0, 40.0, 25.0, 90.0)
bad = []
for n in range(600):
    x, y, a, z = rnd.uniform(-500, 500), rnd.uniform(-500, 500), rnd.uniform(0, 6.28), rnd.choice((0.0, 0.0, 3.5, -2.0))
    poly = wb.rect(x, y, a, (ob[0], ob[1], ob[3], ob[4]))
    box = st.box_of(poly)
    for zlo, zhi in ((66.0, 80.0), (z + 6.0, z + 140.0)):
        for P in refs:
            if P.tilted:
                continue
            k, q = P.s, P.pos[2]
            mp = [P._in2(c) for c in poly]
            if P.touches(poly, box, zlo, zhi) != P.shape.touches(mp, ms._box_of(mp), (zlo - q) / k, (zhi - q) / k):
                bad.append(('touches', n, zlo))
    d1, t1 = spot.nearest(x, y, a, z, ob)
    d2, t2 = spot._nearest(x, y, a, z, ob, 1e9)
    if (round(d1, 9), t1 and t1['ref']) != (round(d2, 9), t2 and t2['ref']):
        bad.append(('nearest', n, d1, d2))
    for P in refs[:12]:
        far = P.distance(x, y, a, (ob[0], ob[1], ob[3], ob[4]), z + 6.0, z + 140.0, 1e9)
        within = P.distance(x, y, a, (ob[0], ob[1], ob[3], ob[4]), z + 6.0, z + 140.0, 30.0 + 1e-9)
        if far is not None and far < 30.0 and (within is None or abs(within - far) > 1e-9):
            bad.append(('distance', n, far, within))
yes('S13 kept height bands, the nearest thing within 30 units and a bounded nearest triangle give the answers '
    'looking everywhere gives', not bad, repr(bad[:4]))

# S14: the old separating axis test, independent of the reused intervals.
def full_overlap(a, b):
    if not a or not b:
        return False
    axes = []
    for poly in (a, b):
        for p, q in zip(poly, poly[1:] + poly[:1]):
            dx, dy = q[0] - p[0], q[1] - p[1]
            if abs(dx) > 1e-9 or abs(dy) > 1e-9:
                axes.append((-dy, dx))
    for ax, ay in axes:
        pa = [x * ax + y * ay for x, y in a]
        pb = [x * ax + y * ay for x, y in b]
        if max(pa) <= min(pb) + 1e-9 or max(pb) <= min(pa) + 1e-9:
            return False
    return bool(axes)


unit = [(0., 0.), (1., 0.), (1., 1.), (0., 1.)]
outlines = [[], [(0.5, 0.5)], [(0., 0.)] * 3, [(0.5, -1.), (0.5, 2.)], unit,
            [(0.8, 1.4), (1.4, 0.8), (1.4, 1.4)]]  # only a triangle edge separates these from the unit square
for gap in (0., 0.5e-9, 1e-9, 2e-9):
    outlines.append([(x + 1. - gap, y) for x, y in unit])
outlines.extend(wb.rect(0., 0., a, (-4., -1., 4., 1.)) for a in (0.2, 0.7, 1.3))
clips = [ms.clip(tri, -2., 3.) for tri in blob(100, 6., 6.)]
bad = []
for i, a in enumerate(outlines):
    saved = tuple(ms._projections(a))
    for j, b in enumerate(outlines + clips):
        expected = full_overlap(a, b)
        if ms.overlap(a, b, saved) != expected or ms.overlap(a, b) != expected:
            bad.append((i, j))
yes('S14 reused and fresh projections match every original edge test for clipped and flat outlines',
    not bad, repr(bad[:4]))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
