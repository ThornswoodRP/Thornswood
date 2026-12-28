"""
model_shapes.py

What a placed thing really fills, read from the triangles its model draws,
for the station builder (scripts/dev/Build-StationSites.py). Read only.

WHY (#4673). The builder counted each thing near a station as the box of its
bounds (OBND), solid from the box's floor to its top. A model is often not
like its box. In Sybille Stentor's rooms in the Blue Palace the four
SLGCCeiCap01 pieces are each ceiling some 300 to 400 units up and a floor
tile about 32 units across (List-ModelNodes.py on the box, 23 Dec 2026: its
shapes' spheres round 384, 378 and 0 units up), and their bounds run from the
floor to 400. Counted as their box, they filled the whole room from floor to ceiling,
and no soul gem bench could stand there.

So a thing is now what its model draws: every triangle of every shape that
is shown, placed by the model's node tree and then by the reference's place,
turn and scale. A station is in its way only where one of those triangles,
cut to the heights the station is measured at, overlaps the station's
outline. The bounds are kept only for a model that cannot be read here, and
the builder says how many those are and why:

  - the model is in no archive of the Data folder and not loose in it. On
    the box the Data folder has only Skyrim's own archives
    (scripts/mods/OnBox.ps1), so a mod's own model is not there;
  - a shape this does not read: a skinned shape (its triangles sit where
    its bones put them), a dynamic one, Skyrim LE's NiTriShape and
    NiTriStrips, or one whose data does not add up.
The bounds are never smaller than what the model draws, so a thing that
cannot be read is never counted smaller than it is.

What is drawn and not solid (a hanging cloth, a cobweb's strands) is still
in the way, as it was by its bounds: a station drawn through it would look
broken. Nothing is written.
"""
import array
import importlib.util
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bsa  # noqa: E402


def _module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# The model lister's nif reader: its blocks, its node fields, which nodes hold
# children, and which archive the game loads a model from.
lm = _module('list_model_nodes', os.path.join(HERE, 'List-ModelNodes.py'))

# The shapes whose triangles are read: Skyrim SE's own (stream 100), each
# position three full floats at the start of its vertex.
READ = {'BSTriShape', 'BSMeshLODTriShape'}
# Drawn shapes this does not read. A model holding a shown one is counted by
# its bounds.
UNREAD = {'BSSubIndexTriShape', 'BSLODTriShape', 'BSDynamicTriShape', 'NiTriShape', 'NiTriStrips'}
# A BSVertexDesc's flags start at bit 44; VF_VERTEX says the vertex has a
# position.
VF_VERTEX = 1 << 44


class Unread(ValueError):
    pass


def triangles(b):
    """Every triangle a model draws, in the model's own frame, as three
    (x, y, z) corners. Raises Unread with why when the model has a shown
    shape this does not read."""
    try:
        blocks, strings = lm.blocks_of(b)
    except (ValueError, struct.error, IndexError) as e:
        raise Unread('not read: %s' % e)
    kids = {}
    fields = {}
    try:
        for i, (kind, at, size) in enumerate(blocks):
            if kind in lm.NODES or kind in READ or kind in UNREAD:
                name, flags, t, rot, s, end = lm.av_object(b, at, strings)
                fields[i] = (name, flags, t, rot, s, end)
                if kind in lm.NODES:
                    n = struct.unpack_from('<I', b, end)[0]
                    kids[i] = [c for c in struct.unpack_from('<%di' % n, b, end + 4) if 0 <= c < len(blocks)]
    except struct.error as e:
        raise Unread('not read: %s' % e)
    if not blocks or 0 not in fields:
        raise Unread('no root node')
    out = []

    def place(i, m, t, s, depth):
        if depth > 64 or i not in fields:
            return
        kind, at, size = blocks[i]
        name, flags, lt, lrot, ls, end = fields[i]
        if flags & 1:
            return                                  # hidden, and all under it
        if name.lower().startswith('editormarker'):
            return                                  # drawn only in the Creation Kit
        m2 = lm.mul(m, lrot)
        w = lm.apply(m, lt)
        t2 = (t[0] + s * w[0], t[1] + s * w[1], t[2] + s * w[2])
        s2 = s * ls
        if kind in lm.NODES:
            for c in kids.get(i, ()):
                place(c, m2, t2, s2, depth + 1)
            return
        if kind in UNREAD:
            raise Unread('a %s (%s) is not read' % (kind, name))
        # BSTriShape, stream 100: the bounding sphere, the skin, shader and
        # alpha references, the vertex description, then the counts.
        q = end + 16
        skin = struct.unpack_from('<i', b, q)[0]
        if skin != -1:
            raise Unread('%s (%s) is skinned' % (kind, name))
        desc = struct.unpack_from('<Q', b, q + 12)[0]
        ntri, nv, dsize = struct.unpack_from('<HHI', b, q + 20)
        q += 28
        stride = (desc & 0xF) * 4
        if dsize == 0 and nv == 0:
            return                                  # draws nothing
        if not desc & VF_VERTEX or stride < 12 or dsize != stride * nv + 6 * ntri or q + dsize > at + size:
            raise Unread('%s (%s): its vertex data does not add up' % (kind, name))
        pts = []
        for v in range(nv):
            p = lm.apply(m2, struct.unpack_from('<3f', b, q + v * stride))
            pts.append((t2[0] + s2 * p[0], t2[1] + s2 * p[1], t2[2] + s2 * p[2]))
        q += stride * nv
        for k in range(ntri):
            a, bb, c = struct.unpack_from('<3H', b, q + 6 * k)
            if a < nv and bb < nv and c < nv:
                out.append((pts[a], pts[bb], pts[c]))

    ident = ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))
    try:
        place(0, ident, (0.0, 0.0, 0.0), 1.0, 0)
    except struct.error as e:
        raise Unread('not read: %s' % e)
    return out


class Models(object):
    """The models of one Data folder, read once each: a loose file under
    meshes wins over every archive, and of the archives the one of the latest
    plugin in order wins over Skyrim's own, as List-ModelNodes.py finds them."""

    def __init__(self, data, order):
        self.data, self.order = data, list(order)
        self.listing = None
        self.memo = {}
        self.unread = {}

    def _archives(self):
        """Each archive's index (bsa.index), by its name."""
        if self.listing is None:
            self.listing = {}
            names = sorted(os.listdir(self.data)) if os.path.isdir(self.data) else []
            for arch in names:
                if arch.lower().endswith('.bsa'):
                    try:
                        self.listing[arch] = bsa.index(os.path.join(self.data, arch))
                    except (ValueError, OSError, struct.error):
                        continue
        return self.listing

    def _bytes(self, model):
        rel = model.replace('/', '\\').lstrip('\\')
        loose = os.path.join(self.data, 'meshes', *rel.split('\\'))
        if os.path.isfile(loose):
            with open(loose, 'rb') as fh:
                return fh.read()
        key = ('meshes/' + rel.replace('\\', '/')).lower()
        listing = self._archives()
        holders = [a for a in listing if key in listing[a][2]]
        if not holders:
            return None
        arch = max(holders, key=lambda a: (lm.archive_rank(a, self.order), a))
        return bsa.read_one(os.path.join(self.data, arch), listing[arch], key)

    def get(self, model):
        """The model's Shape, its triangles in its own frame, or None when it
        is not read here (why is kept in self.unread, by model)."""
        k = model.lower()
        if k not in self.memo:
            tris, why = None, None
            b = self._bytes(model) if model else None
            if b is None:
                why = 'in no archive of the Data folder and not loose'
            else:
                try:
                    tris = triangles(b)
                except Unread as e:
                    why = str(e)
            self.memo[k] = None if tris is None else Shape(tris)
            if why:
                self.unread[k] = why
        return self.memo[k]


# ------------------------------------------------------------- the shapes --

def clip(tri, zlo, zhi):
    """The part of a triangle from zlo to zhi high, seen from above: its
    corners' x, y, or [] when none of it is at those heights."""
    poly = list(tri)
    for keep_above, z0 in ((True, zlo), (False, zhi)):
        if not poly:
            return []
        out = []
        for i in range(len(poly)):
            p, q = poly[i], poly[(i + 1) % len(poly)]
            pin = p[2] >= z0 if keep_above else p[2] <= z0
            qin = q[2] >= z0 if keep_above else q[2] <= z0
            if pin:
                out.append(p)
            if pin != qin:
                f = (z0 - p[2]) / (q[2] - p[2])
                out.append((p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1]), z0))
        poly = out
    return [(p[0], p[1]) for p in poly]


def _axes(poly):
    n = len(poly)
    for i in range(n):
        ex, ey = poly[(i + 1) % n][0] - poly[i][0], poly[(i + 1) % n][1] - poly[i][1]
        if abs(ex) > 1e-9 or abs(ey) > 1e-9:
            yield -ey, ex


def _span(poly, ax, ay):
    """The interval the outline covers along this axis."""
    points = iter(poly)
    p = next(points)
    lo = hi = p[0] * ax + p[1] * ay
    for p in points:
        d = p[0] * ax + p[1] * ay
        if d < lo:
            lo = d
        elif d > hi:
            hi = d
    return lo, hi


def _projections(poly):
    # Keep each edge's own normal, including the opposite edges. The
    # tolerance below applies to the projection on that unscaled normal.
    for ax, ay in _axes(poly):
        lo, hi = _span(poly, ax, ay)
        yield ax, ay, lo, hi


def overlap(A, B, projections_a=None):
    """Whether two convex outlines overlap by more than their edges. Either
    may be flat (a wall's triangle seen from above is a line) or a point.
    When testing many triangles against A, its projections can be reused."""
    if not A or not B:
        return False
    if projections_a is None:
        projections_a = _projections(A)
    have_axis = False
    for ax, ay, alo, ahi in projections_a:
        have_axis = True
        blo, bhi = _span(B, ax, ay)
        if ahi <= blo + 1e-9 or bhi <= alo + 1e-9:
            return False
    # Most misses end on a station edge, before any triangle axes are needed.
    for ax, ay in _axes(B):
        have_axis = True
        alo, ahi = _span(A, ax, ay)
        blo, bhi = _span(B, ax, ay)
        if ahi <= blo + 1e-9 or bhi <= alo + 1e-9:
            return False
    return have_axis


def _point_box(px, py, box):
    dx = max(box[0] - px, 0.0, px - box[2])
    dy = max(box[1] - py, 0.0, py - box[3])
    return math.hypot(dx, dy)


def _point_seg(px, py, a, b):
    ex, ey = b[0] - a[0], b[1] - a[1]
    L = ex * ex + ey * ey
    f = 0.0 if L == 0 else max(0.0, min(1.0, ((px - a[0]) * ex + (py - a[1]) * ey) / L))
    return math.hypot(px - (a[0] + f * ex), py - (a[1] + f * ey))


def box_distance(poly, box):
    """How far a convex outline is from an upright box (x0, y0, x1, y1): 0
    when they overlap."""
    x0, y0, x1, y1 = box
    rect = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    if overlap(rect, poly):
        return 0.0
    best = min(_point_box(p[0], p[1], box) for p in poly)
    n = len(poly)
    if n >= 2:
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]
            for cx, cy in rect:
                best = min(best, _point_seg(cx, cy, a, b))
    return best


def _hull(pts):
    pts = sorted(set(pts))
    if len(pts) <= 2:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


class Shape(object):
    """A model's triangles in one frame, kept small (nine floats a triangle
    and six for its box) and indexed by where they lie seen from above, so a
    model is held once however many references place it."""
    CELL = 32.0

    def __init__(self, tris):
        self.v, self.b = array.array('d'), array.array('d')
        self.grid = {}
        self.n = 0
        pts = []
        lo = hi = None
        for tri in tris:
            xs, ys, zs = [p[0] for p in tri], [p[1] for p in tri], [p[2] for p in tri]
            for p in tri:
                self.v.extend(p[:3])
                pts.append((p[0], p[1]))
            bb = (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))
            self.b.extend(bb)
            lo = bb[2] if lo is None else min(lo, bb[2])
            hi = bb[5] if hi is None else max(hi, bb[5])
            for gx in range(int(math.floor(bb[0] / self.CELL)), int(math.floor(bb[3] / self.CELL)) + 1):
                for gy in range(int(math.floor(bb[1] / self.CELL)), int(math.floor(bb[4] / self.CELL)) + 1):
                    self.grid.setdefault((gx, gy), array.array('l')).append(self.n)
            self.n += 1
        self.hull = _hull(pts)
        self.lo, self.hi = (lo or 0.0), (hi or 0.0)
        xs, ys = [q[0] for q in pts] or [0.0], [q[1] for q in pts] or [0.0]
        self.aabb = (min(xs), min(ys), self.lo, max(xs), max(ys), self.hi)

    def tri(self, i):
        v = self.v
        o = 9 * i
        return ((v[o], v[o + 1], v[o + 2]), (v[o + 3], v[o + 4], v[o + 5]), (v[o + 6], v[o + 7], v[o + 8]))

    def box(self, i):
        o = 6 * i
        return self.b[o:o + 6]

    def near(self, box):
        seen = set()
        for gx in range(int(math.floor(box[0] / self.CELL)), int(math.floor(box[2] / self.CELL)) + 1):
            for gy in range(int(math.floor(box[1] / self.CELL)), int(math.floor(box[3] / self.CELL)) + 1):
                seen.update(self.grid.get((gx, gy), ()))
        return seen

    def touches(self, poly, box, zlo, zhi):
        """Whether any of it from zlo to zhi high overlaps the outline poly,
        whose upright box is box (x0, y0, x1, y1), in this shape's frame."""
        b = self.b
        for i in self.near(box):
            o = 6 * i
            if (b[o + 5] < zlo or b[o + 2] > zhi or b[o + 3] <= box[0] or b[o] >= box[2]
                    or b[o + 4] <= box[1] or b[o + 1] >= box[3]):
                continue
            part = clip(self.tri(i), zlo, zhi)
            if part and overlap(poly, part):
                return True
        return False


def _tilted(R):
    return abs(R[2][2] - 1.0) > 1e-6 or abs(R[0][2]) > 1e-6 or abs(R[1][2]) > 1e-6


def _box_of(pts):
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return (min(xs), min(ys), max(xs), max(ys))


class Placed(object):
    """One reference's model in the world: the model's Shape at the
    reference's place, turn and scale (R the turn wb.rot3 gives), with
    nothing of the model copied. Turned about the upright only, as nearly
    every reference is, a station is looked at in the model's own frame:
    the heights stay heights there. A reference tilted any other way has the
    triangles near a station placed in the world one at a time, and cut to
    the heights there."""

    def __init__(self, shape, pos, R, scale):
        self.shape, self.pos, self.R, self.s = shape, pos, R, scale
        self.tilted = _tilted(R)
        self.tris = shape.n
        self._bands = {}
        if self.tilted:
            # Its outline and heights from its model's box placed: what is
            # looked at near a station is its triangles.
            a = shape.aabb
            cs = [self._out((x, y, z)) for x in (a[0], a[3]) for y in (a[1], a[4]) for z in (a[2], a[5])]
            self.points = _hull([(c[0], c[1]) for c in cs])
            self.lo, self.hi = min(c[2] for c in cs), max(c[2] for c in cs)
        else:
            self.points = [self._out2(p) for p in shape.hull]
            self.lo, self.hi = pos[2] + scale * shape.lo, pos[2] + scale * shape.hi

    def _out(self, p):
        R, s, q = self.R, self.s, self.pos
        x, y, z = p[0] * s, p[1] * s, p[2] * s
        return (q[0] + R[0][0] * x + R[0][1] * y + R[0][2] * z,
                q[1] + R[1][0] * x + R[1][1] * y + R[1][2] * z,
                q[2] + R[2][0] * x + R[2][1] * y + R[2][2] * z)

    def _in(self, p):
        R, s, q = self.R, self.s, self.pos
        d = ((p[0] - q[0]) / s, (p[1] - q[1]) / s, (p[2] - q[2]) / s)
        return tuple(R[0][k] * d[0] + R[1][k] * d[1] + R[2][k] * d[2] for k in range(3))

    def _out2(self, p):
        R, s, q = self.R, self.s, self.pos
        return (q[0] + s * (R[0][0] * p[0] + R[0][1] * p[1]), q[1] + s * (R[1][0] * p[0] + R[1][1] * p[1]))

    def _in2(self, p):
        R, s, q = self.R, self.s, self.pos
        dx, dy = (p[0] - q[0]) / s, (p[1] - q[1]) / s
        return (R[0][0] * dx + R[1][0] * dy, R[0][1] * dx + R[1][1] * dy)

    def _near(self, box, zlo, zhi):
        """The triangles that may lie over the upright box (x0, y0, x1, y1)
        of the world from zlo to zhi high, by the model's index: the box's
        corners taken into the model's frame. None for all of them."""
        if box is None:
            return range(self.shape.n)
        if self.tilted:
            cs = [self._in((x, y, z)) for x in (box[0], box[2]) for y in (box[1], box[3]) for z in (zlo, zhi)]
            m = (min(c[0] for c in cs), min(c[1] for c in cs), min(c[2] for c in cs),
                 max(c[0] for c in cs), max(c[1] for c in cs), max(c[2] for c in cs))
        else:
            cs = [self._in2((x, y)) for x in (box[0], box[2]) for y in (box[1], box[3])]
            m = (min(c[0] for c in cs), min(c[1] for c in cs), (zlo - self.pos[2]) / self.s,
                 max(c[0] for c in cs), max(c[1] for c in cs), (zhi - self.pos[2]) / self.s)
        b = self.shape.b
        out = []
        for i in self.shape.near((m[0], m[1], m[3], m[4])):
            o = 6 * i
            if (b[o + 5] < m[2] or b[o + 2] > m[5] or b[o + 3] < m[0] or b[o] > m[3]
                    or b[o + 4] < m[1] or b[o + 1] > m[4]):
                continue
            out.append(i)
        out.sort()
        return out

    def _part(self, i, zlo, zhi):
        """Triangle i cut to zlo to zhi high in the world, seen from above,
        in the world."""
        sh = self.shape
        if self.tilted:
            return clip(tuple(self._out(p) for p in sh.tri(i)), zlo, zhi)
        k, q = self.s, self.pos[2]
        part = clip(sh.tri(i), (zlo - q) / k, (zhi - q) / k)
        return [self._out2(p) for p in part]

    def touches(self, poly, box, zlo, zhi):
        """Whether any of it from zlo to zhi high overlaps the outline poly
        (upright box box), all in the world."""
        if not self.tilted:
            mp = [self._in2(p) for p in poly]
            k, q = self.s, self.pos[2]
            return self._touches_band(mp, _box_of(mp), (zlo - q) / k, (zhi - q) / k)
        for i in self._near(box, zlo, zhi):
            part = self._part(i, zlo, zhi)
            if part and overlap(poly, part):
                return True
        return False

    def _touches_band(self, poly, box, zlo, zhi):
        """Shape.touches, in the model's frame, with what each square of the
        model holds from zlo to zhi high kept for the next stations tried
        at the same heights: a search tries thousands of spots at its anchor's
        heights, and each would cut the same triangles again (#4673)."""
        band = self._bands.get((zlo, zhi))
        if band is None:
            # The anchor's band and the floors of the spots near it, a few
            # at a time.
            if len(self._bands) >= 4:
                self._bands.clear()
            band = self._bands[(zlo, zhi)] = {}
        sh, b, C = self.shape, self.shape.b, Shape.CELL
        seen = set()
        projections = None
        for gx in range(int(math.floor(box[0] / C)), int(math.floor(box[2] / C)) + 1):
            for gy in range(int(math.floor(box[1] / C)), int(math.floor(box[3] / C)) + 1):
                held = band.get((gx, gy))
                if held is None:
                    held = []
                    for i in sh.grid.get((gx, gy), ()):
                        o = 6 * i
                        if b[o + 5] < zlo or b[o + 2] > zhi:
                            continue
                        part = clip(sh.tri(i), zlo, zhi)
                        if part:
                            held.append((i, b[o], b[o + 1], b[o + 3], b[o + 4], part))
                    band[(gx, gy)] = held
                for i, x0, y0, x1, y1, part in held:
                    if x1 <= box[0] or x0 >= box[2] or y1 <= box[1] or y0 >= box[3] or i in seen:
                        continue
                    seen.add(i)
                    # Only this query shares a station outline. Wait until
                    # a triangle passes the box check before projecting it.
                    if projections is None:
                        projections = tuple(_projections(poly))
                    if overlap(poly, part, projections):
                        return True
        return False

    def distance(self, x, y, a, box, zlo, zhi, best):
        """How far the nearest of it from zlo to zhi high is from a box (x0,
        y0, x1, y1) in the frame of a thing at x, y turned a, or None when
        none of it is at those heights or nearer than best. The triangles
        are looked at nearest first, by their index's squares and then their
        own boxes, and none further than the nearest found so far."""
        c, s = math.cos(a), math.sin(a)
        corners = [(x + lx * c + ly * s, y - lx * s + ly * c)
                   for lx, ly in ((box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3]))]
        got = None

        def measure(i, best):
            part = self._part(i, zlo, zhi)
            if not part:
                return None
            local = [((px - x) * c - (py - y) * s, (px - x) * s + (py - y) * c) for px, py in part]
            return box_distance(local, box)

        if self.tilted:
            wb_ = _box_of(corners)
            region = None if best >= 1e8 else (wb_[0] - best, wb_[1] - best, wb_[2] + best, wb_[3] + best)
            for i in self._near(region, zlo, zhi):
                d = measure(i, best)
                if d is not None and d < best:
                    best, got = d, d
            return got
        # Upright: a distance in the model's frame is the world's over the
        # scale, and the station's box there holds the station.
        k = self.s
        m = _box_of([self._in2(p) for p in corners])
        mlo, mhi = (zlo - self.pos[2]) / k, (zhi - self.pos[2]) / k
        sh, b, C = self.shape, self.shape.b, Shape.CELL

        def apart(x0, y0, x1, y1):
            return k * math.hypot(max(x0 - m[2], 0.0, m[0] - x1), max(y0 - m[3], 0.0, m[1] - y1))
        # Only the squares within best of the station's box can hold a nearer
        # triangle: with a bound, those are looked up, not every square of the
        # model (a room's walls and floor are hundreds of them).
        if best < 1e8:
            r = best / k
            gx0, gx1 = int(math.floor((m[0] - r) / C)), int(math.floor((m[2] + r) / C))
            gy0, gy1 = int(math.floor((m[1] - r) / C)), int(math.floor((m[3] + r) / C))
            keys = ([(gx, gy) for gx in range(gx0, gx1 + 1) for gy in range(gy0, gy1 + 1) if (gx, gy) in sh.grid]
                    if (gx1 - gx0 + 1) * (gy1 - gy0 + 1) < len(sh.grid) else sh.grid)
        else:
            keys = sh.grid
        cells = sorted((apart(gx * C, gy * C, gx * C + C, gy * C + C), g) for g in keys
                       for gx, gy in (g,))
        seen = set()
        for low, g in cells:
            if low >= best:
                break
            near = []
            for i in sh.grid[g]:
                if i in seen:
                    continue
                seen.add(i)
                o = 6 * i
                if b[o + 5] < mlo or b[o + 2] > mhi:
                    continue
                far = apart(b[o], b[o + 1], b[o + 3], b[o + 4])
                if far < best:
                    near.append((far, i))
            near.sort()
            for far, i in near:
                if far >= best:
                    break
                d = measure(i, best)
                if d is not None and d < best:
                    best, got = d, d
        return got
