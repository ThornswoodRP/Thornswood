"""
Build-TownCells.py (#8129)

Says which ground outdoors is a town's, out of the plugins, and writes it
down: game\\data\\town-cells.json and the gamemode's TOWN_CELLS table
(game\\gamemode-tables, #5191).

WHY (#8129)

Patrick, 6 December 2026, answer A on q-8129-outdoor-bedroll: a bedroll may be
laid anywhere outdoors outside towns, with no campfire needed. So the server
has to know, for a place outdoors, whether it is a town, and the game's own
records are the only answer that is not a guess.

WHERE A TOWN IS IN THE DATA, measured on 6 December over Skyrim.esm and the
four masters after it (the rule of scripts\\dev\\Build-BuildingHolds.py, which
says how a place's location is read):

  - A place outdoors is a square of a worldspace's ground, an exterior cell.
    Its location is the cell's own XLCN, or its worldspace's when the cell
    has none (WhiterunWorld is WhiterunLocation throughout).
  - Skyrim marks a town's location with one of two keywords, TOWN_KEYWORDS:
    LocTypeCity on the five walled cities and Raven Rock, LocTypeTown on
    Riverwood, Rorikstead, Dragon Bridge, Falkreath, Morthal, Dawnstar,
    Winterhold, Ivarstead, Shor's Stone, Karthwasten and Skaal Village. A
    place is a town's when its location, or one it is inside (PNAM), carries
    one, so a district of a city counts with the city.
  - LocTypeSettlement is not a town: Skyrim puts it on every farm, mill and
    mine, on the Abandoned Shack and on Soljund's Sinkhole as well as on the
    hamlets, so it would keep a bedroll off half the roads' farms.
  - Five worldspaces are a town throughout (Whiterun, Solitude, Markarth,
    Riften and Windhelm, with the worlds inside them). In Tamriel 147 of the
    11,186 squares of ground are a town's; in Solstheim 15 of 34,557. One of
    Tamriel's is the Dark Brotherhood Sanctuary's door, whose location Skyrim
    marks LocTypeTown.

WHAT IT WRITES. game\\data\\town-cells.json: the rule, the keywords, every
town location with how many squares it covers in which worldspace, and every
plugin read with its size and sha256. And the TOWN_CELLS table: for each
worldspace with any town in it, whether its ground is a town's where no
square says otherwise ("town"), and the squares that say otherwise
("except", as "x,y" of the exterior cell grid, 4096 units a square). A
worldspace that is not in the table has no town in it. --check writes nothing
and fails when either is not what the plugins give now.

Usage:
    python scripts/dev/Build-TownCells.py --check
    python scripts/dev/Build-TownCells.py
"""

import argparse
import importlib.util
import io
import json
import os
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
# and the building holds' reading of the locations, worldspaces and cells.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

# The location keywords Skyrim marks a town with. See the block above for why
# LocTypeSettlement is not one of them.
TOWN_KEYWORDS = ('LocTypeCity', 'LocTypeTown')


def text(b):
    return b.rstrip(b'\0').decode('latin1')


def keywords(plugins):
    """Every location's keywords, by key, and every keyword's editor id, last
    plugin wins."""
    kywd, kws = {}, {}
    for pl in plugins:
        def visit(tag, p, size, flags, fid, world, cell, pl=pl):
            k = pl.key(fid)
            if tag == b'KYWD':
                kywd[k] = next((text(b) for t, b in wb.subs(pl.body(p, size, flags)) if t == b'EDID'), '')
            elif tag == b'LCTN':
                if flags & bh.DELETED:
                    kws.pop(k, None)
                    return
                kws[k] = []
                for t, b in wb.subs(pl.body(p, size, flags)):
                    if t == b'KWDA':
                        kws[k] = [pl.key(x) for x in struct.unpack_from('<%dI' % (len(b) // 4), b)]
        pl.walk(visit, tops={b'KYWD', b'LCTN'})
    return kywd, kws


def measure(plugins):
    """The town ground of the load order: the TOWN_CELLS table by worldspace,
    the town squares and squares of ground in each, and each town location's
    squares by worldspace's name."""
    names = {pl.name.lower(): pl.name for pl in plugins}
    lctn, worlds, cells, _ = bh.read(plugins, set())
    kywd, kws = keywords(plugins)

    def loc_name(k):
        v = lctn.get(k)
        return v['edid'] if v and v['edid'] else bh.desc(k, names)

    towns = {}

    def town_of(loc):
        """The town location this location is, or is inside, or None."""
        seen = set()
        while loc and loc not in seen:
            seen.add(loc)
            v = lctn.get(loc)
            if not v:
                return None
            if any(kywd.get(x) in TOWN_KEYWORDS for x in kws.get(loc, [])):
                return loc
            loc = v['parent']
        return None

    # Each worldspace: is its ground a town's where a square says nothing
    # of its own, and the squares that say otherwise.
    table, counts, ground = {}, {}, {}
    for k, c in cells.items():
        if not c or c['interior'] or c['persistent'] or c['grid'] is None or not c['world']:
            continue
        w = c['world']
        wv = worlds.get(w) or {}
        whole = town_of(wv.get('loc')) is not None
        t = town_of(c['loc'] or wv.get('loc'))
        wd = bh.desc(w, names)
        ground[wd] = ground.get(wd, 0) + 1
        row = table.setdefault(wd, {'town': whole, 'except': [], 'name': wv.get('edid') or wd})
        if (t is not None) != whole:
            row['except'].append('%d,%d' % (c['grid'][0], c['grid'][1]))
        if t is not None:
            towns.setdefault(loc_name(t), {}).setdefault(row['name'], 0)
            towns[loc_name(t)][row['name']] += 1
            counts[wd] = counts.get(wd, 0) + 1
    for wd in list(table):
        if not table[wd]['town'] and not table[wd]['except']:
            del table[wd]
    for row in table.values():
        row['except'].sort(key=lambda s: tuple(int(v) for v in s.split(',')))
    return table, counts, ground, towns


def table_text(table):
    """The TOWN_CELLS table's text, as the gamemode reads it."""
    return json.dumps({wd: {'town': row['town'], 'except': row['except']} for wd, row in sorted(table.items())},
                      sort_keys=True, separators=(',', ':'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'town-cells.json'))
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

    table, counts, ground, towns = measure(plugins)

    print('')
    print('Town ground, by the keywords %s on a place\'s location or one it is inside:' % ' and '.join(TOWN_KEYWORDS))
    for wd, row in sorted(table.items(), key=lambda kv: kv[1]['name']):
        print('  %-28s %s: %d of %d squares of ground%s'
              % (row['name'], wd, counts.get(wd, 0), ground.get(wd, 0), ', a town throughout' if row['town'] else ''))
    print('%d town location(s):' % len(towns))
    for t in sorted(towns):
        print('  %-36s %s' % (t, ', '.join('%s %d' % kv for kv in sorted(towns[t].items()))))

    payload = {
        'builtBy': 'scripts/dev/Build-TownCells.py',
        'issue': 8129,
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('A place outdoors is a town\'s when its location (the exterior cell\'s XLCN, or its worldspace\'s '
                 'when the cell has none) or a location it is inside (PNAM) carries %s. The TOWN_CELLS table gives '
                 'each worldspace with any town in it: town, whether a square is a town\'s when it says nothing of '
                 'its own, and except, the squares (x,y of the exterior cell grid, 4096 units a square) that say '
                 'otherwise. A worldspace not in the table has no town.' % ' or '.join(TOWN_KEYWORDS)),
        'keywords': list(TOWN_KEYWORDS),
        'worlds': {wd: {'name': row['name'], 'townThroughout': row['town'], 'townSquares': counts.get(wd, 0),
                        'squares': ground.get(wd, 0)} for wd, row in sorted(table.items())},
        'towns': {t: towns[t] for t in sorted(towns)},
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    town_text = table_text(table)

    if args.check:
        old = io.open(args.out, encoding='utf-8').read() if os.path.isfile(args.out) else ''
        bad = []
        if old != out_text:
            bad.append('game/data/town-cells.json')
        if not gamemode_tables.is_current('TOWN_CELLS', town_text, args.tables):
            bad.append('the TOWN_CELLS table')
        print('')
        if bad:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(bad))
            return 1
        print('--check: town-cells.json and the TOWN_CELLS table are what the plugins give. Nothing was written.')
        return 0
    io.open(args.out, 'w', encoding='utf-8', newline='\n').write(out_text)
    gamemode_tables.write('TOWN_CELLS', town_text, args.tables)
    print('')
    print('wrote %s and the TOWN_CELLS table, %d worldspace(s) with a town' % (args.out, len(table)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
