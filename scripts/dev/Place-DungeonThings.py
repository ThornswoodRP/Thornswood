"""
Place-DungeonThings.py

Where the enemies and chests a dungeon lacks go (#10368), measured on the
rooms' own navmeshes and written into game/data/dungeon-added.json, which the
content build stands them from (scripts/mods/dungeon_copies.py, WHAT A PLACE
IS GIVEN).

WHY. Patrick, 24 Dec 2026, on Redbelly Mine at tier 1: "only one chest and 3
skeevers". The tier table (game/data/dungeon-tiers.json) could swap and copy
what Skyrim placed and nothing more, so a place where Skyrim put six spiders
and one knapsack held no more than that at any tier, and a place with no boss
chest had no end chest at all. The designer's tables, which Patrick made the
template for every place, say how many enemies a chamber holds at each tier
and that every run ends at a final chest.

HOW MANY.
  - A chamber is a group of the place's own enemies, no two neighbours of it
    more than CHAMBER apart, and where that leaves more than CHAMBER_FLOOR of
    floor to each, the emptiest stretches of floor are chambers too. Each
    holds the middle of the designer's span for its tier (PER_CHAMBER), and a
    place never more than the tier's cap (TIERS in Build-NpcPopulation.py):
    what is already kept there counts. Where the designer's own list says how
    many a place holds in a tier (holds in the table), the tier is filled to
    the middle of that instead, its bosses counted with them. Whoever the
    chambers of a small place have no room for stands on the rest of its floor.
  - A place with no end chest gets one, in every tier, in the chamber
    farthest from its way in (or beside its boss, where it has one). A place
    where Skyrim marks nobody as its boss gets one beside the end chest in the
    tiers whose row in the tier table has one.
  - A place with fewer than CHESTS containers that pay gets ordinary chests
    until it has that many, in the chambers between the way in and the end.

WHERE. Everything stands on the room's navmesh, which is where the game's own
actors walk, on ground the way in leads to on foot
(through a place's doors, and over the stairs its row in the tier table names,
which have no navmesh of their own), and
  - an enemy: ENEMY_CLEAR from the edge of the mesh, APART from every other
    enemy, WAY_CLEAR from where a door puts people and off the small things of
    the room;
  - a chest: against an edge of the mesh, facing in, its whole foot on the
    mesh, on ground no more than CHEST_LEVEL out of level, CHEST_ROOM of open
    floor before it, and THING_CLEAR from every door,
    container, bench, lever and seam. Skyrim's own chests stand past that edge
    (the mesh is cut around them), so one on the mesh stands clear of the wall.
    An ordinary chest's lid faces its +Y and a boss chest's its -Y, measured
    over the 700 chests of the masters.

Every choice is made from the room's own numbers and a hash of the thing's
key, so a second run gives the same rows. A thing already in the file keeps
its row: its form id comes from its key, and saves know it by that. A row is
taken out by hand, on purpose, and its key is not used again.

Usage (from the repository root, with the five masters in a folder):
    python scripts/dev/Place-DungeonThings.py --masters <folder> --place "Redbelly Mine"
    python scripts/dev/Place-DungeonThings.py --masters <folder> --check
"""

import argparse
import collections
import hashlib
import heapq
import importlib.util
import json
import math
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
MODS = os.path.join(ROOT, 'scripts', 'mods')
sys.path.insert(0, MODS)
import dungeon_copies as DC  # noqa: E402

MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']
CONTENT = 'Thornswood-Content.esp'
POPULATION = os.path.join(ROOT, 'game', 'data', 'npc-population.json')

# The middle of the designer's enemies per chamber: 1 to 2, 2 to 4, 3 to 5 and
# 4 to 6, and 5 to 7 at tier 5, which takes the same step again.
PER_CHAMBER = {1: 1.5, 2: 3, 3: 4, 4: 5, 5: 6}
CHAMBER = 512
# How much floor a chamber has at most: the middle of the table's places is
# about 1,300,000 square units to each group of their own enemies.
CHAMBER_FLOOR = 900000
CHESTS = 4
ENEMY_CLEAR, BOSS_CLEAR, APART, WAY_CLEAR = 60, 130, 160, 600
CHEST_IN, CHEST_HALF, CHEST_ROOM, CHEST_LEVEL, THING_CLEAR = 30, 42, 130, 14, 110
ALONG = (0.5, 0.35, 0.65, 0.2, 0.8)
# What a container's editor id has to say to pay, as dungeon-loot.ts reads it.
LOOT = re.compile(r'chest|urn|coffin|sarcophag|strongbox|coffer|safe|knapsack', re.I)
NOT_LOOT = re.compile(r'barrel|sack|cupboard|dresser|endtable|wardrobe|shelf|crate|basket|drawer|nightstand|corpse', re.I)
# The chest and the boss chest of each theme: what the game's own rooms of
# that kind hold.
CHEST_OF = {'bandit': ('3ac21', '2064f'), 'barrow': ('20670', '20671'), 'warlock': ('5418e', '2065d'),
            'vampire': ('20662', '20664'), 'falmer': ('20659', '2065b'), 'dwemer': ('2069a', '20652'),
            'forsworn': ('20654', '20658'), 'hagraven': ('20665', '20667')}


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# The tiers' caps are the catalogue's own (Build-NpcPopulation.py).
CAP = {t: row['cap'] for t, row in module('npc_population', os.path.join(HERE, 'Build-NpcPopulation.py')).TIERS.items()}


def fid_of(desc):
    obj, plugin = desc.split(':')
    names = [m.lower() for m in MASTERS + [CONTENT]]
    return (names.index(plugin.lower()) << 24) | int(obj, 16)


def desc_of(fid):
    return '%x:%s' % (fid & 0xFFFFFF, (MASTERS + [CONTENT])[fid >> 24])


def chance(key, n):
    """A number from 0 to 1 that key and n alone decide."""
    return int.from_bytes(hashlib.sha256(('%s %d' % (key, n)).encode()).digest()[:6], 'big') / float(1 << 48)


class Mesh(object):
    """The navmeshes of one room as one floor: its corners, its triangles, which
    triangle each edge leads to, and what of it can be walked to."""

    DELETED, WATER = 0x0008, 0x0200

    def __init__(self, w, room):
        self.v, self.t, self.links, at = [], [], [], {}
        bodies = []
        mine = set(w.members(room))
        for f in sorted(f for f, c in w.navm_cell.items() if c in mine):
            src, e = w.navms[f]
            nv = dict(DC.subrecords(src.data(e)))[b'NVNM']
            verts, tris, outs = self.read(nv)
            at[f] = len(self.t)
            bodies.append((len(self.v), len(self.t), tris, outs, src))
            self.v += verts
            self.t += [(a, b, c) for a, b, c in ((t[0], t[1], t[2]) for t in tris)]
        self.t, flags = [], []
        for v0, t0, tris, outs, src in bodies:
            for t in tris:
                self.t.append((t[0] + v0, t[1] + v0, t[2] + v0))
                flags.append(t[6])
                nxt = []
                for i in range(3):
                    to = t[3 + i]
                    if to < 0:
                        nxt.append(None)
                    elif t[6] & (1 << i):
                        mesh, tri = outs[to]
                        mesh = w.ours(src, mesh)
                        nxt.append(at[mesh] + tri if mesh in at else None)
                    else:
                        nxt.append(to + t0)
                self.links.append(nxt)
        # Nothing stands in water, and people wade through it: Fellglow Keep's
        # cellars begin under it, and all but its first room lies past it (#9582).
        self.ok = [not f & (self.DELETED | self.WATER) for f in flags]
        self.open = [not f & self.DELETED for f in flags]
        self.grid = collections.defaultdict(list)
        for i, t in enumerate(self.t):
            if not self.ok[i]:
                continue
            xs, ys = [self.v[k][0] for k in t], [self.v[k][1] for k in t]
            for gx in range(int(min(xs) // 256), int(max(xs) // 256) + 1):
                for gy in range(int(min(ys) // 256), int(max(ys) // 256) + 1):
                    self.grid[(gx, gy)].append(i)

    @staticmethod
    def read(nv):
        p = 16
        n = struct.unpack_from('<I', nv, p)[0]
        p += 4
        verts = [struct.unpack_from('<3f', nv, p + 12 * i) for i in range(n)]
        p += 12 * n
        n = struct.unpack_from('<I', nv, p)[0]
        p += 4
        tris = [struct.unpack_from('<3H3h2H', nv, p + 16 * i) for i in range(n)]
        p += 16 * n
        n = struct.unpack_from('<I', nv, p)[0]
        p += 4
        outs = [struct.unpack_from('<Ih', nv, p + 10 * i + 4) for i in range(n)]
        return verts, tris, outs

    def height(self, x, y, near, slack=90):
        """The floor's height at x, y nearest to near, and its triangle, or None."""
        best = None
        for i in self.grid.get((int(x // 256), int(y // 256)), ()):
            a, b, c = (self.v[k] for k in self.t[i])
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-6:
                continue
            u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
            v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
            if min(u, v, 1 - u - v) < -1e-4:
                continue
            z = u * a[2] + v * b[2] + (1 - u - v) * c[2]
            if abs(z - near) <= slack and (best is None or abs(z - near) < abs(best[0] - near)):
                best = (z, i)
        return best

    def clear(self, x, y, z, r):
        """Whether the floor runs r every way from x, y."""
        return all(self.height(x + r * math.cos(a), y + r * math.sin(a), z)
                   for a in (k * math.pi / 6 for k in range(12)))

    def middle(self, i):
        return tuple(sum(self.v[k][j] for k in self.t[i]) / 3.0 for j in range(3))

    def nearest(self, pos):
        return min((math.dist(self.middle(i), pos), i) for i in range(len(self.t)) if self.ok[i])[1]


class Room(object):
    """One room: its floor, what stands in it, and where people come in."""

    def __init__(self, w, room, bases):
        self.room, self.mesh = room, Mesh(w, room)
        self.things, self.doors, self.solid = [], [], []
        for f in (f for c in w.members(room) for f in w.by_cell[c]):
            if f not in w.refs:
                continue
            src, e, _, _ = w.refs[f]
            pairs = dict(w.pairs(src, e))
            if b'NAME' not in pairs or len(pairs.get(b'DATA', b'')) < 24:
                continue
            tag, edid, size = bases.get(struct.unpack('<I', pairs[b'NAME'])[0], (b'', '', None))
            pos = struct.unpack_from('<6f', pairs[b'DATA'])
            if f in w.tels:
                self.doors.append(pos[:3])
            if tag in (b'CONT', b'DOOR', b'FURN', b'ACTI', b'LIGH', b'FLOR', b'TREE'):
                self.things.append(pos[:3])
            elif tag in (b'STAT', b'MSTT') and size:
                scale = struct.unpack('<f', pairs[b'XSCL'])[0] if b'XSCL' in pairs else 1.0
                lo, hi = size
                wide = max(abs(lo[0]), abs(hi[0]), abs(lo[1]), abs(hi[1])) * scale
                # A kit piece is the room itself, and the mesh is cut to it.
                if wide <= 160 and hi[2] * scale > 12:
                    self.solid.append((pos[:3], wide, lo[2] * scale, hi[2] * scale))

    def free(self, x, y, z, r):
        return all(math.dist((x, y), p[:2]) >= r + wide * 0.8 or p[2] + low > z + 90 or p[2] + high < z + 8
                   for p, wide, low, high in self.solid)


def bases_of(last, masters_dir):
    """{form id: (type, editor id, its bounds)} of what stands in rooms."""
    out = {}
    for i, m in enumerate(MASTERS):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)
        for e in src.walk({b'CONT', b'DOOR', b'FURN', b'ACTI', b'LIGH', b'FLOR', b'TREE', b'STAT', b'MSTT'}):
            g = src.gid(e.fid)
            pairs = dict(DC.subrecords(src.data(e)))
            size = None
            if len(pairs.get(b'OBND', b'')) == 12:
                b = struct.unpack('<6h', pairs[b'OBND'])
                size = (b[:3], b[3:])
            out[([x.lower() for x in MASTERS].index(g[0]) << 24) | g[1]] = (
                e.tag, pairs.get(b'EDID', b'').rstrip(b'\x00').decode('latin-1'), size)
    return out


def chambers(spots):
    """The spots, [(room, position)], in groups whose neighbours are CHAMBER apart at most."""
    left, out = list(range(len(spots))), []
    while left:
        group, todo = [], [left.pop(0)]
        while todo:
            a = todo.pop()
            group.append(a)
            for b in [b for b in left if spots[b][0] == spots[a][0] and math.dist(spots[a][1], spots[b][1]) < CHAMBER]:
                left.remove(b)
                todo.append(b)
        out.append(sorted(group))
    return out


class Place(object):
    def __init__(self, w, table, place, bases, keep, added):
        self.w, self.place, self.bases = w, place, bases
        self.cells = [fid_of(c) for c in place['cells']]
        self.room_of = {m: c for c in self.cells for m in w.members(c)}
        self.rooms = {c: Room(w, c, bases) for c in self.cells}
        self.rooms = {c: r for c, r in self.rooms.items() if r.mesh.t}
        self.enemies, self.kept = [], collections.Counter()
        self.boss_at = None
        copy_of = {fid_of(b): (int(t), fid_of(a)) for t, c in (place.get('copies') or {}).items()
                   for a, b in c['cells'].items()}
        own = {fid_of(c): place['tiers'][0] for c in place['cells']}
        mine = {DC.added_id(place, r, t) for r in added for t in r['tiers']}
        seen = {}
        stays = {d.lower() for d in place.get('stays') or {}}
        listed = {(row.get('world') or row.get('cell') or '').lower() for row in keep}
        young = [int(t) for t, c in (place.get('copies') or {}).items()
                 if not listed & {b.lower() for b in c['cells'].values()}]
        for row in keep:
            at = row.get('world') or row.get('cell')
            cell = fid_of(at) if at and at.split(':')[1].lower() in [m.lower() for m in MASTERS + [CONTENT]] else None
            if cell in own:
                tier, room = own[cell], cell
            elif cell in copy_of:
                tier, room = copy_of[cell]
            else:
                continue
            if fid_of(row['ref']) in mine or row['ref'].lower() in stays:
                continue
            # A copy younger than the catalogue holds who its lowest tier holds.
            for t in [tier] + (young if cell in own else []):
                self.kept[t] += 1
                if room in self.rooms:
                    key = (room, tuple(round(v) for v in row['pos']))
                    seen.setdefault(key, (room, tuple(row['pos']), set()))[2].add(t)
        self.enemies = [seen[k] for k in sorted(seen)]
        self.pays, self.end = 0, None
        for c in self.cells:
            for f in (f for m in w.members(c) for f in w.by_cell[m]):
                if f not in w.refs or w.refs[f][1].tag not in (b'REFR', b'ACHR'):
                    continue
                pairs = w.pairs(w.refs[f][0], w.refs[f][1])
                kinds = DC.types_of(pairs)
                pairs = dict(pairs)
                pos = struct.unpack_from('<3f', pairs[b'DATA'])
                tag, edid, _ = bases.get(struct.unpack('<I', pairs[b'NAME'])[0], (b'', '', None))
                if tag == b'CONT' and LOOT.search(edid.replace('Burnt', '')) and not NOT_LOOT.search(edid.replace('Knapsack', '')):
                    self.pays += 1
                    if 'boss' in edid.lower() and desc_of(f) not in (place.get('plainChests') or {}):
                        self.end = (c, pos)
                if w.refs[f][1].tag == b'ACHR' and (DC.BOSS_TYPE in kinds or desc_of(f) == place.get('bossRef')) \
                        and desc_of(f).lower() not in stays and desc_of(f) not in (place.get('notBoss') or {}):
                    self.boss_at = (c, pos)
        if place.get('bossChest'):
            # The table names its end chest, whatever Skyrim calls it.
            src, e, cell, _ = w.refs[fid_of(place['bossChest']['ref'])]
            self.end = (self.room_of[cell], struct.unpack_from('<3f', dict(w.pairs(src, e))[b'DATA']))
        self.far = self.walked()

    def walked(self):
        """{room: {triangle: distance on foot from the way in}}, through the doors between the rooms."""
        entry = collections.defaultdict(list)
        for way in (self.place.get('waysIn') or {}).values():
            entry[fid_of(way['room'])].append((0.0, tuple(way['pos'])))
        if not entry:
            # A place its lowest tier alone offers has no ways in on the table:
            # any door from outside into it will do.
            for room, at in DC.ways_in(self.w, set(self.room_of)).values():
                entry[self.room_of[room]].append((0.0, struct.unpack('<6f', at)[:3]))
        todo = sorted((d, r, p) for r, ps in entry.items() for d, p in ps)
        doors = collections.defaultdict(list)
        for f, (to, tel, cell) in self.w.tels.items():
            here, there = self.room_of.get(cell), self.room_of.get(self.w.refs[to][2]) if to in self.w.refs else None
            if here in self.rooms and there in self.rooms:
                src, e, _, _ = self.w.refs[f]
                at = struct.unpack_from('<3f', dict(self.w.pairs(src, e))[b'DATA'])
                doors[here].append((at, there, struct.unpack_from('<3f', tel, 4)))
        # Stairs that rise in the game carry no navmesh: the table says where they lead (stairs).
        for way in self.place.get('stairs') or []:
            room = fid_of(way['room'])
            doors[room].append((tuple(way['from']), room, tuple(way['to'])))
        self.landings = collections.defaultdict(list)
        for r, ps in entry.items():
            self.landings[r] += [p for _, p in ps]
        # One walk over every room at once: a door may lead back into a room
        # already walked, onto a floor of it nothing else there leads to
        # (Bthardamz's second hall, and the ledge to Nchuand-Zel's last, #10508).
        near = {room: [(self.rooms[room].mesh.nearest(at), to, there) for at, to, there in ds]
                for room, ds in doors.items()}
        for ds in near.values():
            for _, to, there in ds:
                if there not in self.landings[to]:
                    self.landings[to].append(there)
        steps = [(d, room, self.rooms[room].mesh.nearest(pos)) for d, room, pos in todo if room in self.rooms]
        heapq.heapify(steps)
        far, out_of = {}, collections.defaultdict(list)
        for room, ds in near.items():
            for tri, to, there in ds:
                out_of[(room, tri)].append((to, self.rooms[to].mesh.nearest(there)))
        while steps:
            d, room, i = heapq.heappop(steps)
            if i in far.setdefault(room, {}):
                continue
            far[room][i] = d
            mesh = self.rooms[room].mesh
            for j in mesh.links[i]:
                if j is not None and mesh.open[j] and j not in far[room]:
                    heapq.heappush(steps, (d + math.dist(mesh.middle(i), mesh.middle(j)), room, j))
            for to, j in out_of.get((room, i), ()):
                heapq.heappush(steps, (d, to, j))
        return far

    def floor(self):
        """How much floor the ways in lead to, in square units."""
        out = 0.0
        for room, far in self.far.items():
            mesh = self.rooms[room].mesh
            for i in (i for i in far if mesh.ok[i]):
                a, b, c = (mesh.v[k] for k in mesh.t[i])
                out += abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
        return out

    def reach(self, room, pos):
        mesh = self.rooms[room].mesh
        return self.far.get(room, {}).get(mesh.nearest(pos))


def spot_for_enemy(p, room, middle, key, taken, clear, spread):
    """A place for one enemy in the chamber around middle: of the places the hash
    tries, the one farthest from everybody else."""
    r, best = p.rooms[room], None
    far = p.far.get(room, {})
    for n in range(500):
        a, d = 2 * math.pi * chance(key, 2 * n), spread * math.sqrt(chance(key, 2 * n + 1))
        x, y = middle[0] + d * math.cos(a), middle[1] + d * math.sin(a)
        got = r.mesh.height(x, y, middle[2], 260)
        if not got or got[1] not in far or not r.mesh.clear(x, y, got[0], clear) or not r.free(x, y, got[0], clear * 0.6):
            continue
        at = (x, y, got[0])
        if any(math.dist(at, q) < WAY_CLEAR for q in p.landings[room]) or any(math.dist(at, q) < 260 for q in r.doors):
            continue
        if any(math.dist(at, q) < 90 for q in r.things):
            continue
        gap = min([math.dist(at, q) for c, q in taken if c == room] or [9999.0])
        if gap >= APART and (best is None or gap > best[0]):
            best = (gap, at)
    return best and best[1]


def spot_for_chest(p, room, middle, key, taken, spread, boss):
    """A place for a chest in the chamber around middle, against its wall: (the
    place, its turn in degrees), the nearest to the middle that fits."""
    r, far, found = p.rooms[room], p.far.get(room, {}), []
    mesh = r.mesh
    for i in far:
        t = mesh.t[i]
        for k in range(3):
            if mesh.links[i][k] is not None:
                continue
            a, b, c = mesh.v[t[k]], mesh.v[t[(k + 1) % 3]], mesh.v[t[(k + 2) % 3]]
            long = math.dist(a[:2], b[:2])
            if long < 20:
                continue
            nx, ny = (b[1] - a[1]) / long, (a[0] - b[0]) / long
            if (c[0] - a[0]) * nx + (c[1] - a[1]) * ny < 0:
                nx, ny = -nx, -ny
            for along in ALONG:
                x, y = (a[j] + (b[j] - a[j]) * along + n * CHEST_IN for j, n in ((0, nx), (1, ny)))
                got = mesh.height(x, y, a[2] + (b[2] - a[2]) * along)
                if not got or got[1] not in far or math.dist((x, y, got[0]), middle) > spread or \
                        abs(got[0] - middle[2]) > 300:
                    continue
                z, tx, ty = got[0], -ny, nx
                foot = [mesh.height(x + tx * s * CHEST_HALF + nx * d, y + ty * s * CHEST_HALF + ny * d, z)
                        for s in (-1, 0, 1) for d in (4 - CHEST_IN, 0, 30)]
                if not all(foot) or not all(mesh.height(x + nx * d, y + ny * d, z) for d in (CHEST_ROOM / 2, CHEST_ROOM)):
                    continue
                low, high = min(f[0] for f in foot), max(f[0] for f in foot)
                if high - low > CHEST_LEVEL:
                    continue
                # On ground that falls a little it sits into the high side.
                at = (x, y, low + (high - low) / 4)
                if any(math.dist(at, q) < THING_CLEAR for q in r.things) or any(math.dist(at, q) < 300 for q in r.doors) or \
                        any(math.dist(at, q) < 300 for q in p.landings[room]) or not r.free(x, y, z, CHEST_HALF) or \
                        any(c2 == room and math.dist(at, q) < 130 for c2, q in taken):
                    continue
                turn = math.degrees(math.atan2(nx, ny)) + (180 if boss else 0)
                found.append((round(math.dist(at, middle), 1), at, round(turn % 360, 2)))
    if not found:
        return None
    return min(found)[1:]


def place_things(p, table, theme, have):
    """The rows place p lacks, after the ones it has (have)."""
    place, out = p.place, list(have)
    slug = re.sub(r'[^a-z0-9]+', '-', place['name'].lower()).strip('-')
    used = {r['key'] for r in have}
    chest, end = CHEST_OF[theme]
    taken = [(c, q) for c, q, _ in p.enemies] + [(fid_of(r['room']), tuple(r['pos'])) for r in have]

    def row(kind, room, pos, turn, tiers, **more):
        n = 1
        while '%s-%s-%d' % (slug, kind, n) in used:
            n += 1
        key = '%s-%s-%d' % (slug, kind, n)
        used.add(key)
        taken.append((room, pos))
        out.append(dict(key=key, room=desc_of(room), pos=[round(v, 1) for v in pos], turn=turn, tiers=tiers, **more))

    spots = [(c, q) for c, q, _ in p.enemies]
    groups = []
    for g in chambers(spots):
        room = spots[g[0]][0]
        middle = tuple(sum(spots[i][1][k] for i in g) / len(g) for k in range(3))
        near = min(g, key=lambda i: math.dist(spots[i][1], middle))
        far = p.reach(room, spots[near][1])
        if far is None:
            continue
        wide = max(math.dist(spots[i][1], spots[near][1]) for i in g)
        groups.append({'room': room, 'middle': spots[near][1], 'far': far, 'spread': min(1100, wide + 450),
                       'has': collections.Counter(t for i in g for t in p.enemies[i][2])})
    # The floor nobody of Skyrim's stands near: the farthest from every chamber
    # there is, until each has its share of the floor.
    floor, chambers_due = [], int(round(p.floor() / CHAMBER_FLOOR))
    for room, far in sorted(p.far.items()):
        floor += [(room, p.rooms[room].mesh.middle(i), far[i]) for i in sorted(far) if p.rooms[room].mesh.ok[i]]
    while len(groups) < chambers_due and floor:
        gap, room, at, far = max((min([math.dist(q, g['middle']) for g in groups if g['room'] == c] +
                                      [2 * math.dist(q, l) for l in p.landings[c]] or [9999.0]), c, q, d)
                                 for c, q, d in floor)
        if gap < CHAMBER:
            break
        groups.append({'room': room, 'middle': at, 'far': far, 'spread': 700, 'has': collections.Counter()})
    groups.sort(key=lambda g: g['far'])
    tiers = place['tiers']
    bosses = [t for t in tiers if (place.get('bosses') or {}).get(str(t))]

    # The end chest and its boss.
    ended = any(r.get('chest') == 'end' for r in have)
    beside = p.end
    if not p.end and not ended:
        order = sorted(groups, key=lambda g: -g['far'])
        if p.boss_at and p.boss_at[0] in p.rooms:
            order.insert(0, {'room': p.boss_at[0], 'middle': p.boss_at[1], 'spread': 1100})
        for g in order:
            got = spot_for_chest(p, g['room'], g['middle'], slug, taken, g['spread'], True)
            if got:
                row('end', g['room'], got[0], got[1], tiers, chest='end', base='%s:Skyrim.esm' % end)
                beside = (g['room'], got[0])
                break
        else:
            raise ValueError('%s has no wall its end chest fits against' % place['name'])
    # A boss row may name others that stand beside the first, whether Skyrim or this places that one.
    side = {t: 1 + len(place['bosses'][str(t)].get('with', [])) for t in bosses}
    stands = 'with' if p.boss_at else 'boss'
    beside = beside or p.boss_at
    if beside and not any(r.get('stands') == stands for r in have):
        room, chest_at = beside
        for n in range(1 if p.boss_at else 0, max(side.values(), default=0)):
            name = slug + ' boss' + (' %d' % n if n else '')
            # Before its chest, and in front of the alcove where the chest has one to itself (Korvanjund).
            at = next((at for at in (spot_for_enemy(p, room, chest_at, name, taken, clear, wide)
                                     for clear, wide in ((BOSS_CLEAR, 900), (ENEMY_CLEAR, 900), (ENEMY_CLEAR, 1500))) if at), None)
            if not at:
                raise ValueError('%s has no room for its bosses beside its end chest' % place['name'])
            row('boss', room, at, facing(at, p.landings[room] or [chest_at]),
                [t for t in bosses if n < side[t]], stands=stands)

    # Ordinary chests, spread over the chambers before the end.
    lacks = CHESTS - p.pays - sum(1 for r in out if r.get('chest'))
    order = groups[:]
    step = max(1, len(order) // max(1, lacks))
    order = order[step // 2::step] + [g for g in order if g not in order[step // 2::step]]
    for g in order:
        if lacks <= 0:
            break
        got = spot_for_chest(p, g['room'], g['middle'], slug, taken, g['spread'], False)
        if got:
            row('chest', g['room'], got[0], got[1], tiers, chest='chest', base='%s:Skyrim.esm' % chest)
            lacks -= 1

    # Enemies: each round gives one more to each chamber still short.
    held = {t: p.kept[t] + sum(1 for r in out if r.get('stands') and t in r['tiers']) for t in tiers}
    want = {t: int(math.ceil(PER_CHAMBER[t] * len(groups))) for t in tiers}
    for t, (low, high) in (place.get('holds') or {}).items():
        want[int(t)] = (low + high) // 2
    room_for = {t: max(0, min(want[t], CAP[t]) - held[t]) for t in tiers}
    has = [collections.Counter(g['has']) for g in groups]
    for r in out:
        if r.get('stands') and groups:
            i = min(range(len(groups)), key=lambda i: (groups[i]['room'] != fid_of(r['room']), math.dist(groups[i]['middle'], r['pos'])))
            has[i].update(r['tiers'])
    full = set()
    while any(room_for.values()) and len(full) < len(groups):
        i = min((i for i in range(len(groups)) if i not in full),
                key=lambda i: (min(has[i][t] / PER_CHAMBER[t] for t in tiers if room_for[t] > 0), i))
        g = groups[i]
        share = {t: math.ceil(max(PER_CHAMBER[t], want[t] / len(groups))) + 1 for t in tiers}
        these = [t for t in tiers if room_for[t] > 0 and has[i][t] < share[t]]
        at = these and spot_for_enemy(p, g['room'], g['middle'], '%s %d' % (slug, len(out)), taken, ENEMY_CLEAR, g['spread'])
        if not at:
            full.add(i)
            continue
        # One in three stands back and shoots or casts where its kind can.
        role = ('melee1h', 'melee2h', 'missile')[len([r for r in out if r.get('stands') in DC.ROLES]) % 3]
        row('enemy', g['room'], at, facing(at, [g['middle']]), these, stands=role)
        for t in these:
            room_for[t] -= 1
            has[i][t] += 1
    # Whoever a small place's chambers had no room for stands on the rest of its
    # floor, the emptiest first (the Shrine of Mehrunes Dagon is one hall, #9584).
    rest = [(c, q) for c, q, _ in floor if all(math.dist(q, l) > WAY_CLEAR for l in p.landings[c])]
    while any(room_for.values()) and rest:
        gap, room, near = max((min([math.dist(q, at) for c2, at in taken if c2 == c] or [9999.0]), c, q) for c, q in rest)
        these = [t for t in tiers if room_for[t] > 0]
        at = spot_for_enemy(p, room, near, '%s %d' % (slug, len(out)), taken, ENEMY_CLEAR, 300)
        if not at:
            rest.remove((room, near))
            continue
        role = ('melee1h', 'melee2h', 'missile')[len([r for r in out if r.get('stands') in DC.ROLES]) % 3]
        row('enemy', room, at, facing(at, p.landings[room] or [near]), these, stands=role)
        for t in these:
            room_for[t] -= 1
    return out, {t: held[t] + sum(1 for r in out[len(have):] if r.get('stands') in DC.ROLES and t in r['tiers']) for t in tiers}


def facing(at, points):
    to = min(points, key=lambda q: math.dist(at, q))
    return round(math.degrees(math.atan2(to[0] - at[0], to[1] - at[1])) % 360, 2)


def wrong(p, rows):
    """What a row's place gets wrong on the room's own floor, a line each."""
    out = []
    for r in rows:
        room, at = fid_of(r['room']), r['pos']
        if room not in p.rooms:
            out.append('%s: %s stands in %s, which is no room of it with a floor' % (p.place['name'], r['key'], r['room']))
            continue
        got = p.rooms[room].mesh.height(at[0], at[1], at[2], 12)
        if not got:
            out.append('%s: %s does not stand on the floor' % (p.place['name'], r['key']))
        elif got[1] not in p.far.get(room, {}):
            out.append('%s: %s stands where no way in leads' % (p.place['name'], r['key']))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description='Where the enemies and chests a dungeon lacks go.')
    ap.add_argument('--masters', required=True)
    ap.add_argument('--place', action='append', default=[])
    ap.add_argument('--catalogue', default=POPULATION, help='the NPC catalogue that says who is kept now')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args(argv)
    last = module('last_plugin', os.path.join(MODS, 'Build-LastPlugin.py'))
    table, doc = DC.load(), DC.load_added()
    names = [p['name'] for p in table['places']]
    for n in a.place + list(doc['places']):
        if n not in names:
            print('STOP. %s is no place of game/data/dungeon-tiers.json.' % n)
            return 1
    chosen = [p for p in table['places'] if p['name'] in (a.place or doc['places'])]
    with open(a.catalogue, encoding='utf-8') as f:
        catalogue = json.load(f)
    keep = [r for r in catalogue['npcs'] if r['keep'] and r['role'] in ('enemy', 'animal')]
    themes = {k.lower(): v for k, v in (catalogue.get('themes') or {}).items()}
    w = DC.Walked(last, a.masters, MASTERS, DC.table_rooms(table, fid_of))
    bases = bases_of(last, a.masters)
    bad = []
    for place in chosen:
        have = (doc['places'].get(place['name']) or {}).get('things') or []
        p = Place(w, table, place, bases, keep, have)
        if a.check:
            bad += wrong(p, have)
            continue
        theme = themes.get(place['cells'][0].lower(), '')
        rows, held = place_things(p, table, theme if theme in CHEST_OF else 'bandit', have)
        bad += wrong(p, rows)
        doc['places'][place['name']] = dict(doc['places'].get(place['name']) or {}, things=rows)
        print('%s: %d rows, %d of them new; enemies a tier %s; %d containers paid before'
              % (place['name'], len(rows), len(rows) - len(have), held, p.pays))
    for line in bad:
        print('STOP. ' + line)
    if bad:
        return 1
    if a.check:
        print('Every added enemy and chest stands on its room\'s floor, where a way in leads.')
        return 0
    DC.save_added(doc)
    return 0


if __name__ == '__main__':
    sys.exit(main())
