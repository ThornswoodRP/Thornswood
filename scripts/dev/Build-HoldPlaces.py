"""
Build-HoldPlaces.py (#9586)

Says whose each gate is, out of the plugins, and which buildings are the
hold's own, and writes it down:
game\\data\\hold-places.json and the gamemode's HOLD_PLACE table
(game\\gamemode-tables, #5191).

WHY (#9586)

Patrick, 27 December 2026: "only the hold's steward should be able to claim
Hold walls, entrances, pallaces, jails", and a minute later "yeah so that
means like gates and stuff too". A gate is a site of the door table named
after its own door, so each of them was a claim of its own that anybody could
make: 427 of them, a farm's fence and a city's docks gate alike (measured 27
December). The city entrances were a list written by hand in the gamemode,
which left out Windhelm's docks, west and east gates and one of Solitude's.

THE RULE, the first that answers

  1. A gate that leads from the world of a walled city (WALLED) to Tamriel, or
     back, is a CITY ENTRANCE.
  2. A town's own gate (TOWN_GATES, by the name of its door record, and a
     stockade gate in a town) and a market stall's door (STALLS) is the
     HOLD'S.
  3. A gate that stands nearer a city entrance than any building's street
     door, and within REACH of it, is part of the walls: the HOLD'S.
  4. A gate within reach of a building's street door is that BUILDING'S, the
     nearest one's. Reach is REACH, and CITY_REACH inside a walled city, where
     a gate further from every house than that closes a street, not a yard. A
     step up counts twice. A dungeon's door nearer than any building's makes
     it no building's, unless the dungeon has a claim rule
     (dungeon-claims.json): then it is that place's.
  5. Any other gate in a walled city or a town is the HOLD'S.
  6. A gate in the location of a building, outside a town, is the nearest such
     BUILDING'S, however far off it is (Volkihar Keep's bailey).
  7. The rest are NOBODY'S: lifts, shrines and gates in the wild.

  A gate that is a dungeon place already (DUNGEON_PLACE) is left to that.

  A hold's gate answers to the hold BUILDING_HOLD gives it, else to the hold
  of the nearest building. One with neither is nobody's. A gate on a road far
  from every building, where the nearest is another hold's, is listed by hand
  with its hold (kind gate, below).

  A gate whose every door is taken out of the world (Solitude's old front
  gate) is nobody's too: there is nothing to claim.

THE BUILDINGS. Patrick, the same afternoon, of temples and Halls of the Dead:
"those will be like the palace and gates and stuff tho so only stewards can
claim and than give them". No keyword tells a hold's temple from any other
room, so records\\hold-places.json lists them by hand, with the rooms in a
hold's walls, its guard buildings, its working buildings, the homes of guilds
and orders, and the tombs, sewers and holy ground that are nobody's. The build
stops when one is no building of that name and hold any more, and when a gate
listed there is no gate of the hold's own.

WHAT IT WRITES. game\\data\\hold-places.json: the rule, each gate and building
with whose it is and why, and every plugin read with its size and sha256. And
the HOLD_PLACE table: each gate to 'entrance:<hold>', 'hold:<hold>', 'nobody'
or the building it goes with, and each building to its kind and hold
('temple:<hold>', 'guild:<hold>') or 'nobody'. --check writes nothing and fails when either is
not what the plugins give now.

Usage:
    python scripts/dev/Build-HoldPlaces.py --check
    python scripts/dev/Build-HoldPlaces.py
"""

import argparse
import importlib.util
import io
import json
import math
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))


def _module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# One plugin reader and one load order for every measurement Thornswood takes,
# the building holds' reading of locations, worlds, cells and placed doors,
# and the town cells' reading of location keywords.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
tc = _module('build_town_cells', os.path.join(HERE, 'Build-TownCells.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

WALLED = {'WhiterunWorld', 'SolitudeWorld', 'RiftenWorld', 'MarkarthWorld', 'WindhelmWorld'}
OUTSIDE = 'Tamriel'
TOWN = {'LocTypeTown', 'LocTypeCity'}
TOWN_GATES = re.compile(r'^(HelgenGate|WinterholdGate|.*FrontGate|.*MainGate)', re.I)
STOCKADE = re.compile(r'^StockadeGate', re.I)
STALLS = re.compile(r'(MarketStallDoor|^DisplayCase)', re.I)
GATE = 'gate'        # a gate of records/hold-places.json: its hold, and no kind of building
KINDS = {'temple', 'hall', 'walls', 'guard', 'works', 'guild', 'nobody'}
OWN = re.compile(r'(entrance|hold|temple|hall|walls|guard|works|guild):')
REACH = 2500         # about 35 metres: the yard rule's (YARD_REACH in game/gamemode/property.ts)
CITY_REACH = 1000    # about 14 metres
DELETED = 0x20
DISABLED = 0x800


def key_of(d):
    """A doors.json key as the plugin reader keys it, or None for a site that is no record of a plugin."""
    h, f = d.split(':', 1)
    try:
        return (f.lower(), int(h, 16))
    except ValueError:
        return None


def apart(a, b):
    """How far apart two spots are, with a step up or down counted twice."""
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (2 * (a[2] - b[2])) ** 2)


def decide(gates, street, holds, dungeon=(), ruled=()):
    """Whose each gate is: {site: (value, why)}.

    gates   {site: [door]}, a door being {'ref', 'world', 'far', 'pos', 'base',
            'loc', 'town'}: the edid of the world it stands in and of the one
            it leads to, or None, its door record's name, its location and
            whether that is a town
    street  [door], the doors of buildings that stand outdoors, with 'b', the
            building
    holds   {building or gate: hold}
    """
    dungeon, ruled = set(dungeon), set(ruled)
    out = {}
    entrances = []
    for site, doors in sorted(gates.items()):
        for d in doors:
            if {d['world'], d['far']} & WALLED and OUTSIDE in (d['world'], d['far']):
                out[site] = ('entrance', 'its door %s leads between %s and %s' % (d['ref'], d['world'], d['far']))
        if site in out:
            entrances += [(d['world'], d['pos'], site) for d in doors]
    by_world = {}
    for s in street:
        by_world.setdefault(s['world'], []).append(s)

    def free(building):
        return building not in dungeon or building in ruled

    def near(door, among=lambda s: True):
        found = sorted((apart(door['pos'], s['pos']), s['b']) for s in by_world.get(door['world'], []) if among(s))
        return found[0] if found else (math.inf, '')

    for site, doors in sorted(gates.items()):
        door = min(doors, key=near)
        far, building = near(door)
        hold = holds.get(site) or holds.get(building)
        wall = min([apart(door['pos'], p) for w, p, _ in entrances if w == door['world']] or [math.inf])
        walled = door['world'] in WALLED
        yard = near(door, lambda s: s['loc'] and s['loc'] == door['loc'] and free(s['b']))[1]
        if site in out:
            value, why = out[site]
        elif (walled or door['world'] == OUTSIDE) and TOWN_GATES.match(door['base']) \
                or STOCKADE.match(door['base']) and door['town']:
            value, why = 'hold', 'its door is a town\'s gate (%s)' % door['base']
        elif STALLS.search(door['base']):
            value, why = 'hold', 'its door is a market stall\'s (%s)' % door['base']
        elif wall < far and wall <= REACH:
            value, why = 'hold', 'it is %d from a city entrance, nearer than any building' % wall
        elif far <= (CITY_REACH if walled else REACH) and free(building):
            value, why = building, 'it is %d from a street door of it' % far
        elif walled or door['town']:
            value, why = 'hold', 'it stands in a town, and is no building\'s'
        elif yard:
            value, why = yard, 'it stands in the location %s does' % yard
        else:
            value, why = 'nobody', 'it is %s from the nearest building' % ('%d' % far if building else 'in a world away')
        if value in ('entrance', 'hold'):
            value = '%s:%s' % (value, hold) if hold else 'nobody'
        out[site] = (value, why)
    return out


def door_names(plugins):
    """The editor id of every door record of the load order."""
    out = {}
    for pl in plugins:
        p, buf = pl.start, pl.buf
        while p + 24 <= len(buf):
            size = struct.unpack_from('<I', buf, p + 4)[0]
            if buf[p:p + 4] != b'GRUP':
                p += 24 + size
                continue
            if buf[p + 8:p + 12] == b'DOOR':
                q, end = p + 24, p + size
                while q + 24 <= end:
                    n = struct.unpack_from('<I', buf, q + 4)[0]
                    flags, fid = struct.unpack_from('<II', buf, q + 8)
                    for t, b in wb.subs(pl.body(q, n, flags)):
                        if t == b'EDID':
                            out[pl.key(fid)] = bh.text(b)
                    q += 24 + n
            p += size
    return out


def measure(plugins, doors, holds, dungeon, ruled):
    """decide() over the load order, and what stops the build."""
    names = {pl.name.lower(): pl.name for pl in plugins}
    placed, sites = doors['doors'], doors['sites']
    lctn, worlds, cells, refs = bh.read(plugins, set(key_of(d) for d in placed))
    kywd, kws = tc.keywords(plugins)
    edids = door_names(plugins)
    bad = []

    def door(d):
        r = refs.get(key_of(d))
        if not r:
            bad.append('door %s of doors.json is in no plugin of this load order. '
                       'Run scripts\\dev\\Build-DoorTable.py first' % d)
            return None
        c = cells.get(r['cell']) if r['cell'] else None
        if r['flags'] & (DELETED | DISABLED) or not r['pos'] or (c and c['interior']) or not worlds.get(r['world']):
            return None
        # A door kept in its world's persistent cell takes the location of the square it stands on.
        square = grid.get((r['world'], int(r['pos'][0] // bh.GRID), int(r['pos'][1] // bh.GRID)))
        loc = (square and square['loc']) or (c and c['loc']) or worlds[r['world']]['loc']
        return {'ref': d, 'world': worlds[r['world']]['edid'], 'far': None, 'pos': r['pos'],
                'base': edids.get(key_of(placed[d]['base']), ''), 'loc': loc and bh.desc(loc, names),
                'town': bool(TOWN & set(kywd.get(x) for x in kws.get(loc, [])))}

    grid = {(c['world'], c['grid'][0], c['grid'][1]): c for c in cells.values()
            if c and not c['interior'] and not c['persistent'] and c['grid']}
    stand = {d: door(d) for d in placed}
    for d, row in stand.items():
        other = stand.get(placed[d].get('to'))
        if row and other:
            row['far'] = other['world']
    by_site, street, gone = {}, [], {}
    for site, s in sites.items():
        if s['kind'] != 'interior':
            if site not in dungeon:
                rows = [stand[d] for d in doors['buildings'][site] if stand.get(d)]
                if rows:
                    by_site[site] = rows
                else:
                    gone[site] = ('nobody', 'none of its doors stands in the world')
            continue
        for d in doors['buildings'].get(site, []):
            if stand.get(d):
                street.append(dict(stand[d], b=site))
    return dict(decide(by_site, street, holds, dungeon, ruled), **gone), bad


def listed(places, names, holds, taken):
    """The buildings listed by hand, as decide() answers, and what stops the build."""
    out, bad = {}, []
    for p in places:
        if p['kind'] == GATE:
            continue
        what = '%s (%s) of records/hold-places.json' % (p['name'], p['id'])
        if p['kind'] not in KINDS:
            bad.append('%s is of no kind there is: %s' % (what, p['kind']))
        if names.get(p['id']) != p['name'] or holds.get(p['id']) != p['hold']:
            bad.append('%s is %s of %s in this load order' % (what, names.get(p['id']), holds.get(p['id'])))
        if p['id'] in taken:
            bad.append('%s is a palace, a jail or a dungeon place already' % what)
        out[p['id']] = (p['kind'] if p['kind'] == 'nobody' else '%s:%s' % (p['kind'], p['hold']),
                        'records/hold-places.json lists it')
    return out, bad


def gate_holds(places):
    """The hold of each gate listed by hand."""
    return {p['id']: p['hold'] for p in places if p['kind'] == GATE}


def problems(found, buildings, gates=None):
    """What stops the build: a walled city with no entrance, a gate that goes with no building there is, and
    a gate listed by hand that is not its hold's."""
    bad = ['gate %s of records/hold-places.json is %s in this load order, not %s\'s'
           % (g, found.get(g, ('no gate',))[0], hold)
           for g, hold in sorted((gates or {}).items()) if found.get(g, ('',))[0] != 'hold:' + hold]
    for hold in ('whiterun', 'solitude', 'riften', 'markarth', 'windhelm'):
        if not any(v == 'entrance:' + hold for v, _ in found.values()):
            bad.append('no gate is an entrance of %s, which has walls' % hold)
    for site, (value, why) in sorted(found.items()):
        if value != 'nobody' and not OWN.match(value) and value not in buildings:
            bad.append('gate %s goes with %s, which is no building of doors.json' % (site, value))
    return bad


def ruled_rooms(claims):
    """Every room of a dungeon somebody may claim by a rule (dungeon-claims.json)."""
    return set(r for p in claims['places'] for r in p.get('rooms', []))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--doors', default=os.path.join(ROOT, 'game', 'data', 'doors.json'))
    ap.add_argument('--claims', default=os.path.join(ROOT, 'game', 'data', 'dungeon-claims.json'))
    ap.add_argument('--places', default=os.path.join(ROOT, 'records', 'hold-places.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'hold-places.json'))
    ap.add_argument('--tables', default=None,
                    help='the folder of gamemode tables (#5191); game/gamemode-tables when not given')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()

    order = wb.load_order(args.data)
    missing = [n for p, n in order if not os.path.isfile(p)]
    if missing:
        print('STOP. %d plugin(s) of the load order are not there: %s' % (len(missing), ', '.join(missing[:6])))
        return 1
    plugins = [wb.Plugin(p, n) for p, n in order]
    stop = wb.collection_stop(plugins, wb.OURS + wb.AFTER, args.data)
    if stop:
        print(stop)
        return 2
    print('The load order: %d plugins, game\\data\\last-plugin.json\'s then %s; %s read from game\\content'
          % (len(plugins), ' and '.join(wb.AFTER), ', '.join(wb.OURS + wb.AFTER)))

    def read_json(path):
        with io.open(path, encoding='utf-8-sig') as f:
            return json.load(f)

    doors = read_json(args.doors)
    holds = gamemode_tables.read('BUILDING_HOLD', args.tables)
    dungeon = gamemode_tables.read('DUNGEON_PLACE', args.tables)
    places = read_json(args.places)['places']
    gates = gate_holds(places)
    found, bad = measure(plugins, doors, dict(holds, **gates), dungeon, ruled_rooms(read_json(args.claims)))
    tables = {n: gamemode_tables.read(n, args.tables) for n in ('BUILDING_NAME', 'PALACE_BUILDING', 'JAIL_BUILDING')}
    rows, wrong = listed(places, tables['BUILDING_NAME'], holds,
                         set(tables['PALACE_BUILDING']) | set(tables['JAIL_BUILDING']) | set(dungeon))
    found.update(rows)
    bad += wrong + problems(found, doors['buildings'], gates)
    kinds = {}
    for value, _ in found.values():
        kind = value.split(':')[0] if value == 'nobody' or OWN.match(value) else 'a building\'s'
        kinds[kind] = kinds.get(kind, 0) + 1
    print('%d gate(s) and building(s): %s' % (len(found), ', '.join('%d %s' % (kinds[k], k) for k in sorted(kinds))))
    if bad:
        print('')
        for line in bad:
            print('STOP. ' + line)
        return 1

    payload = {
        'builtBy': 'scripts/dev/Build-HoldPlaces.py',
        'issue': 9586,
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe; the gates and the buildings\' doors from '
                     'game/data/doors.json, the dungeons with a claim rule from game/data/dungeon-claims.json, and '
                     'the buildings listed by hand from records/hold-places.json'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('A gate between a walled city and Tamriel is a city entrance. A town\'s gate, a market stall\'s door, '
                 'and a gate nearer an entrance than any building are the hold\'s. Any other goes with the nearest '
                 'building within %d units (%d inside a walled city), or, outside a town, with the nearest of its '
                 'location. What is left is the hold\'s in a town, and nobody\'s in the wild.' % (REACH, CITY_REACH)),
        'places': {site: {'whose': value, 'why': why} for site, (value, why) in found.items()},
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    value = {site: found[site][0] for site in sorted(found)}

    if args.check:
        old = ''
        if os.path.isfile(args.out):
            with io.open(args.out, encoding='utf-8') as f:
                old = f.read()
        differ = []
        if old != out_text:
            differ.append('game/data/hold-places.json')
        if not gamemode_tables.is_current('HOLD_PLACE', value, args.tables):
            differ.append('the HOLD_PLACE table')
        print('')
        if differ:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(differ))
            return 1
        print('--check: hold-places.json and the HOLD_PLACE table are what the plugins give. Nothing was written.')
        return 0
    with io.open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(out_text)
    gamemode_tables.write('HOLD_PLACE', value, args.tables)
    print('')
    print('wrote %s and the HOLD_PLACE table, %d place(s)' % (args.out, len(value)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
