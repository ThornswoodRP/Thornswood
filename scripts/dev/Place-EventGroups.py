"""
Place-EventGroups.py

Where the members of a world event's groups stand (#10494), measured on the
walkable ground the server itself uses and written into
game/data/world-events.json, which the server stands them from
(game/gamemode/world-events.ts).

WHAT IT READS. Only a group with a place of its own: at, the middle its members
stand round (a height may be left out where the ground has only one), reach,
how far from it anybody may stand, and apart, how far from each other. A group
without one keeps the points it has: they came from elsewhere, as its from says.

WHERE. On ground that can be walked to from the middle, CLEAR from its edge, out
of the water, DOOR away from every load door, and apart from everybody already
placed in that world. The first member of a group that says first is put as near
the middle as it goes: a boss, or somebody with a post. The rest take the spots
a hash of the group's id picks, so a second run gives the same. Where a group's
boss hides is written by hand and only checked: it can be walked to.

THE GROUND IS THE LOAD ORDER'S. A mod that builds in a town cuts its walkable
ground anew, so --plugins names the server's load order and the last plugin
that has a piece of ground is the one read. With the masters alone it reads
Skyrim's own. Every record a placed member is made from must be there too, and
be somebody; one of a plugin the masters alone do not hold is only read with
--plugins.

Usage (from the repository root):
    python scripts/dev/Place-EventGroups.py --data <folder> [--plugins <plugins.txt>] [--event <id>]
    python scripts/dev/Place-EventGroups.py --data <folder> --check
    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/Place-EventGroups.py --data '{data}' --plugins '{plugins}' --check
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
EVENTS = os.path.join(ROOT, 'game', 'data', 'world-events.json')
CLEAR, STEP, DOOR = 48, 64, 220
MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


sys.path.insert(0, os.path.join(ROOT, 'scripts', 'mods'))
import dungeon_copies as DC  # noqa: E402

PLACE = module('place_dungeon_things', os.path.join(HERE, 'Place-DungeonThings.py'))
LAST = module('build_last_plugin', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))


def gid_of(desc):
    obj, plugin = desc.split(':')
    return (plugin.lower(), int(obj, 16))


def corner(n):
    return int(math.floor(n / 4096.0))


def order_of(plugins):
    if not plugins:
        return list(MASTERS)
    with open(plugins, encoding='utf-8-sig') as f:
        rest = [line.strip()[1:] for line in f if line.strip().startswith('*')]
    return MASTERS + [p for p in rest if p.lower() not in [m.lower() for m in MASTERS]]


class Ground(object):
    """The walkable ground and the load doors of some worlds' squares and some
    rooms, as the last plugin that has each piece left it. A square is
    (world, column, row) and a room is its own id; both are places here."""

    def __init__(self, folder, order, places):
        self.navms, self.navm_cell, self.doors, self.people = {}, {}, {}, set()
        worlds = {p[0] for p in places if len(p) == 3}
        for i, name in enumerate(order):
            path = os.path.join(folder, name)
            if not os.path.isfile(path):
                raise SystemExit('STOP. %s is in the load order and not in %s. Nothing was written.' % (name, folder))
            src = LAST.Plugin(path, name, i)
            for e in src.walk({b'NAVM', b'REFR', b'NPC_'}):
                if e.tag == b'NPC_':
                    self.people.add(src.gid(e.fid))
                    continue
                if e.tag == b'NAVM':
                    nv = dict(DC.subrecords(src.data(e))).get(b'NVNM')
                    if not nv:
                        continue
                    world, b = struct.unpack_from('<II', nv, 8)
                    if world:
                        row, column = struct.unpack_from('<hh', nv, 12)
                        at = (src.gid(world), column, row)
                    else:
                        at = src.gid(b)
                    f = src.gid(e.fid)
                    if at in places:
                        self.navms[f], self.navm_cell[f] = (src, e), at
                    elif f in self.navms:
                        del self.navms[f], self.navm_cell[f]
                    continue
                world, cell = (e.ctx[0], e.ctx[1]) if e.ctx else (None, None)
                home = src.gid(world) if isinstance(world, int) else src.gid(cell) if isinstance(cell, int) else None
                if home not in worlds and home not in places:
                    continue
                p = dict(DC.subrecords(src.data(e)))
                if b'XTEL' in p and len(p.get(b'DATA', b'')) >= 12:
                    self.doors[src.gid(e.fid)] = (home, struct.unpack_from('<3f', p[b'DATA']))

    @staticmethod
    def ours(src, fid):
        return src.gid(fid)

    @staticmethod
    def members(places):
        return places


def places_of(group):
    """The squares or the room a group's ground is read from."""
    world, x, y = gid_of(group['world']), group['place']['at'][0], group['place']['at'][1]
    if not group['place'].get('outside', False):
        return {world}
    r = group['place']['reach'] + 512
    return {(world, i, j) for i in range(corner(x - r), corner(x + r) + 1) for j in range(corner(y - r), corner(y + r) + 1)}


def middle_of(mesh, at):
    """The triangle under the middle: the one there is, or the nearest in height."""
    x, y = at[0], at[1]
    z = at[2] if len(at) > 2 else 0.0
    hit = mesh.height(x, y, z, slack=300 if len(at) > 2 else 1e6)
    return hit[1] if hit else min((math.dist(mesh.middle(i)[:2], (x, y)), i) for i in range(len(mesh.t)) if mesh.ok[i])[1]


def points_for(group, mesh, doors, taken):
    place = group['place']
    start = middle_of(mesh, place['at'])
    middle, walk = mesh.middle(start), mesh.walk([start])
    x0, y0 = place['at'][0], place['at'][1]
    apart, reach = place.get('apart', 160), place['reach']
    spots, n = [], int(reach // STEP)
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, y = x0 + i * STEP, y0 + j * STEP
            if math.hypot(x - x0, y - y0) > reach:
                continue
            best = None
            for t in mesh.grid.get((int(x // 256), int(y // 256)), ()):
                hit = mesh.height(x, y, mesh.middle(t)[2], slack=200)
                # On the middle's own floor: a way round to it no longer than three times the reach.
                if hit and hit[1] == t and walk.get(t, 1e9) <= reach * 3 and (best is None or abs(hit[0] - middle[2]) < abs(best - middle[2])):
                    best = hit[0]
            if best is None or not mesh.clear(x, y, best, CLEAR) or any(math.dist((x, y, best), d) < DOOR for d in doors):
                continue
            spots.append((x, y, best))
    out = []
    for slot in range(len(group['bases'])):
        free = [p for p in spots if all(math.dist(p, q) >= apart for q in taken + out)]
        if not free:
            raise SystemExit('STOP. %s has no room for member %d of %d (%d spots). Nothing was written.' % (
                group['id'], slot + 1, len(group['bases']), len(spots)))
        if slot == 0 and place.get('first'):
            out.append(min(free, key=lambda p: math.dist(p[:2], (x0, y0))))
        else:
            out.append(min(free, key=lambda p: PLACE.chance('%s %d %d' % (group['id'], p[0], p[1]), slot)))
    return [[round(p[0], 1), round(p[1], 1), round(p[2], 1)] for p in out], len(spots)


def text_of(doc):
    return json.dumps(doc, ensure_ascii=False, indent=1) + '\n'


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--plugins')
    ap.add_argument('--event')
    ap.add_argument('--check', action='store_true', help='fail when a member stands where this would not put it')
    args = ap.parse_args(argv)
    with open(EVENTS, encoding='utf-8') as f:
        doc = json.load(f)
    todo = [(e, g) for e in doc['events'] if not args.event or e['id'] == args.event for g in e['groups'] if 'place' in g]
    order = order_of(args.plugins)
    ground = Ground(args.data, order, set().union(*[places_of(g) for _, g in todo]) if todo else set())
    made = {b for _, g in todo for b in g['bases']}
    elsewhere = sorted({b.split(':')[1] for b in made} - set(order)) if not args.plugins else []
    if elsewhere:
        print('NOTE Skyrim\'s own files alone do not hold %s: whether its people are there is only read with --plugins.' % ', '.join(elsewhere))
    nobody = sorted(b for b in made if gid_of(b) not in ground.people and b.split(':')[1] not in elsewhere)
    if nobody:
        raise SystemExit('STOP. %s: no such enemy in the load order. Nothing was written.' % ', '.join(nobody))
    bad, taken = 0, {}
    for e, g in todo:
        mesh = PLACE.Mesh(ground, places_of(g))
        if not any(mesh.ok):
            raise SystemExit('STOP. %s/%s has no walkable ground. Nothing was written.' % (e['id'], g['id']))
        near = taken.setdefault((e['id'], g['world']), [])
        doors = [p for home, p in ground.doors.values() if home == gid_of(g['world'])]
        points, free = points_for(g, mesh, doors, near)
        near += points
        if 'hides' in g:
            at = g['hides']
            hit = mesh.height(at[0], at[1], at[2], slack=50)
            if not hit or hit[1] not in mesh.walk([middle_of(mesh, points[0])]) or not mesh.clear(at[0], at[1], hit[0], CLEAR):
                raise SystemExit('STOP. %s/%s hides where nobody can walk. Nothing was written.' % (e['id'], g['id']))
        far = max((math.dist(a, b) for a, b in zip(points, g.get('points') or [])), default=0.0)
        same = len(points) == len(g.get('points') or []) and far < 1
        bad += not same
        print('%s %-22s %d members, %4d spots to choose from%s' % (
            'PASS' if same else 'FAIL' if args.check else 'DONE', g['id'], len(points), free,
            '' if same else ', %s' % json.dumps(points)))
        g['points'] = points
    if args.check:
        return 1 if bad else 0
    with open(EVENTS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text_of(doc))
    return 0


if __name__ == '__main__':
    sys.exit(main())
