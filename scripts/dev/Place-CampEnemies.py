"""
Place-CampEnemies.py

Where the enemies of the designer's outdoor camps stand (#9587), measured on
Skyrim's own navmesh and written into game/data/dungeon-camps.json, which the
server stands them from (game/gamemode/dungeon-camps.ts).

WHAT IT READS. Each camp in the file says where its middle is (at), how far
from it anybody may stand (reach), and who is there in each of its tiers
(wants: a count of each kind, the boss named apart). seeds are spots Skyrim
itself used there, taken first.

HOW THE SPOTS ARE SHARED. A kind that is in two tiers uses the same spots in
both, so the higher tier brings more and moves nobody: the bandits of tier 1
are the first of tier 2's. A kind that is only in one tier has spots of its
own, and may stand where a kind of another tier does, since the two are never
there together.

WHERE. On ground the first seed can be walked to from, CLEAR from the edge of
the mesh, APART from everybody of the same tiers, and not in water; one that
swims is under the water instead, over a bed deep enough for it. The spot
chosen is the one nearest the middle that a hash of the key puts next, so a
second run gives the same. A boss stands where Skyrim's did, (bossAt), or beside
the end chest (bossBy).

WHAT EACH IS. species comes from the NPC's own race, named as the catalogue
names it (Build-NpcPopulation.py), since who comes to a friend's call and who
runs goes by it.

WHERE STAFF ARE PUT. front is the spot the Teleport button of Staff, Content,
Dungeons goes to: dry ground on the shortest walk to the camp, just past where
its panel opens (ask) and past every other camp's, turned to face it.

Usage (from the repository root, with the masters in a folder):
    python scripts/dev/Place-CampEnemies.py --masters <folder>
    python scripts/dev/Place-CampEnemies.py --masters <folder> --check
"""

import argparse
import importlib.util
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
CAMPS = os.path.join(ROOT, 'game', 'data', 'dungeon-camps.json')
TAMRIEL = 0x3C
APART, CLEAR, STEP = 190, 48, 96
# The bed a swimmer needs under the water, and how far under the top it is put.
DEEP, UNDER = 260, 120
# How far from the end chest its boss stands at least, so the chest can be reached.
BESIDE = 100
# How far past ask the front of a camp may be, and the clear ground it needs.
PAST, ROOM = (150, 900), 96


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


sys.path.insert(0, os.path.join(ROOT, 'scripts', 'mods'))
import dungeon_copies as DC  # noqa: E402

PLACE = module('place_dungeon_things', os.path.join(HERE, 'Place-DungeonThings.py'))
LAST = module('build_last_plugin', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))
NPCS = module('build_npc_population', os.path.join(HERE, 'Build-NpcPopulation.py'))
USE_TRAITS = 1


def species_by_base(masters_dir):
    """What each NPC is, by the word the NPC catalogue has for its race: who
    comes when it is hit, whether it runs and how it fights as a boss go by it
    (npc-fight-moves.ts)."""
    names = [m.lower() for m in PLACE.MASTERS]
    npcs, lists, races = {}, {}, {}
    for i, m in enumerate(PLACE.MASTERS):
        src = LAST.Plugin(os.path.join(masters_dir, m), m, i)

        def ours(fid, src=src):
            g = src.gid(fid)
            return (names.index(g[0]) << 24) | g[1]
        for e in src.walk({b'NPC_', b'LVLN', b'RACE'}):
            subs = DC.subrecords(src.data(e))
            p, f = dict(subs), ours(e.fid)
            if e.tag == b'RACE':
                races[f] = p[b'EDID'].rstrip(b'\0').decode('latin-1')
            elif e.tag == b'LVLN':
                lists[f] = [ours(struct.unpack_from('<I', d, 4)[0]) for t, d in subs if t == b'LVLO']
            else:
                takes = struct.unpack_from('<H', p[b'ACBS'], 18)[0] & USE_TRAITS
                template = ours(struct.unpack('<I', p[b'TPLT'])[0]) if takes and b'TPLT' in p else 0
                npcs[f] = (ours(struct.unpack('<I', p[b'RNAM'])[0]), template)

    def of(desc):
        low, plugin = desc.split(':')
        f = (names.index(plugin.lower()) << 24) | int(low, 16)
        for _ in range(16):
            if f in lists:
                f = lists[f][0]
            elif npcs[f][1]:
                f = npcs[f][1]
            else:
                return NPCS.species_of(races[npcs[f][0]])
        raise ValueError('%s goes round in its templates' % desc)
    return of


def corner(n):
    return int(math.floor(n / 4096.0))


class Ground(object):
    """Tamriel's navmeshes and land around the camps, as the last master that
    changes each has it."""

    def __init__(self, masters_dir, squares):
        self.names = [m.lower() for m in PLACE.MASTERS]
        self.navms, self.navm_cell, self.cells, lands = {}, {}, {}, {}
        self.water = {}
        for i, m in enumerate(PLACE.MASTERS):
            src = LAST.Plugin(os.path.join(masters_dir, m), m, i)
            grid = {}
            for e in src.walk({b'WRLD', b'CELL', b'LAND', b'NAVM'}):
                if e.tag == b'WRLD':
                    if self.ours(src, e.fid) == TAMRIEL:
                        self.sea = struct.unpack('<2f', dict(DC.subrecords(src.data(e)))[b'DNAM'])[1]
                    continue
                if e.tag == b'CELL':
                    if TAMRIEL not in [self.ours(src, x) for x in e.ctx or () if isinstance(x, int)]:
                        continue
                    p = dict(DC.subrecords(src.data(e)))
                    if b'XCLC' not in p:
                        continue
                    at = struct.unpack_from('<ii', p[b'XCLC'])
                    if at not in squares or e.fid & 0xFFFFFF == 0xD74:
                        continue
                    f = self.ours(src, e.fid)
                    grid[f], self.cells[at] = at, f
                    level = struct.unpack('<f', p[b'XCLW'])[0] if len(p.get(b'XCLW', b'')) == 4 else None
                    wet = bool(p.get(b'DATA', b'\0')[0] & 2)
                    self.water[at] = (level, wet)
                    continue
                if e.tag == b'NAVM':
                    # A navmesh says itself which world and square it is of.
                    nv = dict(DC.subrecords(src.data(e))).get(b'NVNM')
                    world, row, column = struct.unpack_from('<Ihh', nv, 8) if nv else (0, 0, 0)
                    if world and self.ours(src, world) == TAMRIEL and (column, row) in squares:
                        f = self.ours(src, e.fid)
                        self.navms[f], self.navm_cell[f] = (src, e), (column, row)
                    continue
                inside = [self.ours(src, x) for x in e.ctx or () if isinstance(x, int)]
                at = next((grid[c] for c in inside if c in grid), None)
                if at is None:
                    at = next((k for k, f in self.cells.items() if f in inside), None)
                if at is None:
                    continue
                lands[at] = dict(DC.subrecords(src.data(e))).get(b'VHGT')
        self.lands = {at: self.heights(b) for at, b in lands.items() if b}

    def ours(self, src, fid):
        g = src.gid(fid)
        return (self.names.index(g[0]) << 24) | g[1]

    def members(self, squares):
        return squares

    @staticmethod
    def heights(b):
        off, d, rows = struct.unpack_from('<f', b)[0], struct.unpack_from('<1089b', b, 4), []
        row = off
        for y in range(33):
            row += d[y * 33]
            h, line = row, [row * 8]
            for x in range(1, 33):
                h += d[y * 33 + x]
                line.append(h * 8)
            rows.append(line)
        return rows

    def land(self, x, y):
        at = (corner(x), corner(y))
        H = self.lands.get(at)
        if H is None:
            return None
        fx, fy = (x - at[0] * 4096) / 128.0, (y - at[1] * 4096) / 128.0
        i, j = min(31, int(fx)), min(31, int(fy))
        u, v = fx - i, fy - j
        return (H[j][i] * (1 - u) + H[j][i + 1] * u) * (1 - v) + (H[j + 1][i] * (1 - u) + H[j + 1][i + 1] * u) * v

    def top(self, x, y):
        """The height of the water over x, y, or None where the square has none."""
        level, wet = self.water.get((corner(x), corner(y)), (None, False))
        if not wet:
            return None
        return self.sea if level is None or level > 3e38 or level < -2e9 else level


def squares_of(camp, past=512):
    x, y = camp['at'][:2]
    r = camp['reach'] + past
    return {(i, j) for i in range(corner(x - r), corner(x + r) + 1) for j in range(corner(y - r), corner(y + r) + 1)}


def spots_for(camp, kinds, ground, species):
    """The rows of one camp, from its wants."""
    mesh = PLACE.Mesh(ground, squares_of(camp))
    middle, reach = camp['at'], camp['reach']
    starts = []
    for p in camp.get('seeds') or [camp['at']]:
        hit = mesh.height(p[0], p[1], p[2], slack=400)
        if hit is None:
            near = min((i for i in range(len(mesh.t)) if mesh.ok[i]), key=lambda i: math.dist(mesh.middle(i), p))
            starts.append(near)
        else:
            starts.append(hit[1])
    walk = mesh.walk(starts[:1])
    grid, water = [], []
    n = int(reach // STEP)
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, y = middle[0] + i * STEP, middle[1] + j * STEP
            if math.hypot(x - middle[0], y - middle[1]) > reach:
                continue
            top = ground.top(x, y)
            bed = ground.land(x, y)
            if top is not None and bed is not None and top - bed >= DEEP:
                water.append((x, y, top - UNDER))
            for t in mesh.grid.get((int(x // 256), int(y // 256)), ()):
                z = sum(mesh.v[k][2] for k in mesh.t[t]) / 3
                hit = mesh.height(x, y, z)
                if not hit or hit[1] != t or t not in walk or not mesh.clear(x, y, hit[0], CLEAR):
                    continue
                if top is not None and hit[0] < top - 20:
                    continue
                grid.append((x, y, hit[0]))
                break
    # Who there is to place: each kind's first, second and so on, with every
    # tier that has that many of it. The bosses are placed first, then the
    # easiest tier's.
    wants = {int(t): w for t, w in camp['wants'].items()}
    people = {}
    for tier in sorted(wants):
        for name, count in wants[tier].items():
            boss = name == 'boss'
            for n in range(1 if boss else count):
                people.setdefault((count if boss else name, boss, n), []).append(tier)
    seeds = [tuple(p) for p in camp.get('seeds') or []]
    rows = []
    for (kind, boss, n), tiers in sorted(people.items(), key=lambda kv: (not kv[0][1], kv[1][0])):
        key = '%s-%s%s-%d' % (camp['id'], kind, '-boss' if boss else '', n + 1)
        swims = kinds[kind].get('swims', False)
        taken = [r['pos'] for r in rows if set(r['tiers']) & set(tiers)] + ([camp['made']['pos']] if 'made' in camp else [])
        free = [p for p in (water if swims else grid) if all(math.dist(p, q) >= APART for q in taken)]
        first = [p for p in seeds if not swims and all(math.dist(p, q) >= APART for q in taken)]
        pos = None
        if boss and camp.get('bossAt'):
            at = camp['bossAt']
            hit = mesh.height(at[0], at[1], at[2], slack=60)
            pos = (at[0], at[1], hit[0] if hit else at[2])
        elif boss and camp.get('bossBy'):
            pos = min((p for p in free if math.dist(p, camp['bossBy']) >= BESIDE), key=lambda p: math.dist(p, camp['bossBy']))
        elif first:
            hit = mesh.height(*first[0], slack=60)
            pos = first[0][:2] + (hit[0] if hit else first[0][2],)
        elif free:
            pos = min(free, key=lambda p: math.dist(p[:2], middle[:2]) / reach +
                      0.9 * PLACE.chance('%s %d %d' % (key, p[0], p[1]), 1))
        else:
            raise ValueError('%s has no room for %s' % (camp['name'], key))
        base = kinds[kind]['base'][n % len(kinds[kind]['base'])]
        row = {'key': key, 'kind': kind, 'base': base, 'species': species(base), 'tiers': tiers,
               'pos': [round(v, 1) for v in pos]}
        if boss:
            row['boss'] = True
        rows.append(row)
    return rows, len(grid), len(water)


def off(camp, x, y):
    """How far x, y is from the camp as the server measures it: along the farther axis, from the nearest spot."""
    return min(max(abs(s['pos'][0] - x), abs(s['pos'][1] - y)) for s in camp['spots'])


def front_of(camp, doc, ground):
    """Where staff are put to walk up to the camp, and the way they face, in degrees."""
    ask = doc['ask']
    mesh = PLACE.Mesh(ground, squares_of(camp, ask + 4096))
    first = camp['spots'][0]['pos']
    walk = mesh.walk([mesh.nearest(first)])
    others = [c for c in doc['camps'] if c is not camp]
    for t, _ in sorted(walk.items(), key=lambda kv: (kv[1], kv[0])):
        if not mesh.ok[t]:
            continue
        x, y, z = mesh.middle(t)
        if not PAST[0] <= off(camp, x, y) - ask <= PAST[1] or any(off(c, x, y) < ask + PAST[0] for c in others):
            continue
        # The mesh cuts through the land's bumps, and nobody is put down under one.
        land, top = ground.land(x, y), ground.top(x, y)
        z = z if land is None else max(z, land)
        if top is not None and z < top or not mesh.clear(x, y, z, ROOM):
            continue
        turn = math.degrees(math.atan2(first[0] - x, first[1] - y)) % 360
        return {'pos': [round(x, 1), round(y, 1), round(z, 1)], 'rot': [0, 0, round(turn, 1)]}
    raise ValueError('%s has no ground to walk up from' % camp['name'])


def text_of(doc):
    """The file as it is written: one spot a line, so two camps never conflict."""
    camps = doc['camps']
    head = dict(doc, camps=[])
    out = json.dumps(head, ensure_ascii=False, indent=2)[:-len('[]\n}')] + '[\n'
    parts = []
    for c in camps:
        body = dict(c)
        spots = body.pop('spots', [])
        lines = ['      %s: %s' % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in body.items()]
        lines.append('      "spots": [\n%s\n      ]' % ',\n'.join('        ' + json.dumps(s, ensure_ascii=False) for s in spots))
        parts.append('    {\n%s\n    }' % ',\n'.join(lines))
    return out + ',\n'.join(parts) + '\n  ]\n}\n'


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--masters', required=True)
    ap.add_argument('--check', action='store_true', help='fail when the file is not what this writes')
    args = ap.parse_args(argv)
    with open(CAMPS, encoding='utf-8') as f:
        before = f.read()
    doc = json.loads(before)
    squares = set()
    for c in doc['camps']:
        squares |= squares_of(c, doc['ask'] + 4096)
    ground, species = Ground(args.masters, squares), species_by_base(args.masters)
    for c in doc['camps']:
        c['spots'], dry, wet = spots_for(c, doc['kinds'], ground, species)
        print('%-24s %3d spots, %4d dry and %4d wet to choose from; %s' % (
            c['name'], len(c['spots']), dry, wet,
            ', '.join('tier %s: %d' % (t, sum(int(t) in s['tiers'] for s in c['spots'])) for t in c['wants'])))
    for c in doc['camps']:
        c['front'] = front_of(c, doc, ground)
        print('%-24s front %s, %d m from its nearest spot' % (c['name'], c['front'], off(c, *c['front']['pos'][:2]) / 70))
    after = text_of(doc)
    if args.check:
        print('PASS' if after == before else 'FAIL the file is not what this writes')
        return 0 if after == before else 1
    with open(CAMPS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(after)
    return 0


if __name__ == '__main__':
    sys.exit(main())
