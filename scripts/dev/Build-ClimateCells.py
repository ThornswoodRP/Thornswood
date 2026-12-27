"""
Build-ClimateCells.py (#8984)

Says which squares of ground are the high mountains, out of the land the
plugins give, and writes it down: game\\data\\climate-cells.json and the
gamemode's CLIMATE_CELLS table (game\\gamemode-tables, #5191).

WHY (#8984)

On 13 Dec 2026 a tester saw the weather change "like 5 times in the span of a
few seconds". The server's sky lines (#9011) showed why, on 16 Dec near
Riften: the climate was the person's own height, rounded to 500 units, above
6,000 for the high mountains, and otherwise the hold capital nearest the
point they stood on, read again on every needs tick. Walking along a slope at
6,000 units, or along the line halfway between two capitals, changed the
climate at every step, and each change forced a new sky.

Patrick, 20 Dec 2026, A on q-8984-climate-edges: one climate for each square
of the map. A square (an exterior cell, 4,096 units a side) is the high
mountains when most of its land is above 6,000 units, and otherwise the
climate of the hold capital nearest the square's middle. So the climate, and
the sky with it, changes only where somebody walks into a square of another
climate.

WHAT IT READS. The winning LAND record of every exterior cell of Tamriel and
of Solstheim over the load order (game\\data\\last-plugin.json's, then
Thornswood's own plugins), last plugin wins. A LAND's VHGT holds 33 by 33
heights, a corner at each end of a row, so the square's own ground is the 32
by 32 heights that are not its neighbours' edge (the last row and the last
column are the next squares' first). A height is the running sum of the row
and column steps after the record's offset, times 8 (the Creation Kit's
unit). The line the mountains begin at is the gamemode's own HIGH, read out
of game\\gamemode\\season.ts, so the two never disagree.

The other worldspaces laid out in Tamriel's coordinates (the walled cities)
read Tamriel's squares by position, as the gamemode has always read their
climate by Tamriel's map; their own LAND is the ground inside the walls,
which is not a mountain.

WHAT IT WRITES. game\\data\\climate-cells.json: the rule, the line, the
mountain squares of each worldspace with how many squares of ground it has,
and every plugin read with its size and sha256. And the CLIMATE_CELLS table:
for Tamriel and Solstheim, by worldspace, the squares ("x,y" of the exterior
cell grid) that are the high mountains. A square not named is its nearest
capital's (Solstheim's own climate on Solstheim), which the gamemode works
out from the square's middle. --check writes nothing and fails when either is
not what the plugins give now.

Usage:
    python scripts/dev/Build-ClimateCells.py --check
    python scripts/dev/Build-ClimateCells.py
"""

import argparse
import importlib.util
import io
import json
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
# and the building holds' reading of the worldspaces and cells.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

# The two worldspaces with a climate of the map's: Tamriel, whose squares the
# walled cities read too, and Solstheim.
WORLDS = (('skyrim.esm', 0x3C), ('dragonborn.esm', 0x800))
SEASON = os.path.join(ROOT, 'game', 'gamemode', 'season.ts')
SIDE = 32


def high_line(path=SEASON):
    """The gamemode's HIGH: the height the high mountains begin above."""
    m = re.search(r'\bvar HIGH = (\d+);', io.open(path, encoding='utf-8').read())
    if not m:
        raise SystemExit('STOP. %s has no "var HIGH = <number>;" to read the mountains\' line from.' % path)
    return int(m.group(1))


def heights(vhgt):
    """The 33 by 33 heights of a VHGT, row by row, in game units."""
    offset = struct.unpack_from('<f', vhgt)[0]
    steps = struct.unpack_from('<1089b', vhgt, 4)
    out = []
    row_start = offset
    for y in range(33):
        row_start += steps[y * 33]
        h = row_start
        line = [h * 8.0]
        for x in range(1, 33):
            h += steps[y * 33 + x]
            line.append(h * 8.0)
        out.append(line)
    return out


def above(vhgt, line):
    """How many of the square's own 32 by 32 heights are above the line."""
    hs = heights(vhgt)
    return sum(1 for y in range(SIDE) for x in range(SIDE) if hs[y][x] > line)


def lands(plugins, worlds):
    """The winning LAND of every exterior cell of the worldspaces: the count
    of its own heights above nothing yet, kept as the raw VHGT, by cell key.
    None where the last plugin to touch it deletes it."""
    got = {}
    for pl in plugins:
        def visit(tag, p, size, flags, fid, world, cell, pl=pl):
            if tag != b'LAND' or world not in worlds or not cell:
                return
            if flags & bh.DELETED:
                got[cell] = None
                return
            v = next((b for t, b in wb.subs(pl.body(p, size, flags)) if t == b'VHGT'), None)
            got[cell] = v if v and len(v) >= 4 + 1089 else None
        pl.walk(visit, tops={b'WRLD'})
    return got


def measure(plugins, line):
    """The CLIMATE_CELLS table (worldspace desc: the mountain squares, in grid
    order) and each worldspace's count of squares of ground."""
    names = {pl.name.lower(): pl.name for pl in plugins}
    _, worlds, cells, _ = bh.read(plugins, set())
    land = lands(plugins, set(WORLDS))
    table, ground = {}, {}
    for w in WORLDS:
        table[bh.desc(w, names)] = []
        ground[bh.desc(w, names)] = 0
    for k, c in cells.items():
        if not c or c['interior'] or c['persistent'] or c['grid'] is None or c['world'] not in WORLDS:
            continue
        v = land.get(k)
        if not v:
            continue
        wd = bh.desc(c['world'], names)
        ground[wd] += 1
        if above(v, line) * 2 > SIDE * SIDE:
            table[wd].append(c['grid'])
    out = {}
    for wd, squares in table.items():
        out[wd] = ['%d,%d' % g for g in sorted(set(squares))]
    return out, ground


def table_text(table):
    """The CLIMATE_CELLS table's text, as the gamemode reads it."""
    return json.dumps({wd: rows for wd, rows in sorted(table.items())}, sort_keys=True, separators=(',', ':'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'climate-cells.json'))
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

    line = high_line()
    table, ground = measure(plugins, line)

    print('')
    print('The high mountains, squares with most of their land above %d units:' % line)
    for wd in sorted(table):
        print('  %-22s %d of %d squares of ground' % (wd, len(table[wd]), ground[wd]))

    payload = {
        'builtBy': 'scripts/dev/Build-ClimateCells.py',
        'issue': 8984,
        'decided': 'Patrick, 20 Dec 2026, A on q-8984-climate-edges: one climate for each square of the map.',
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('A square of ground (an exterior cell, 4096 units a side) of Tamriel or Solstheim is the high '
                 'mountains when more than half of its own 32 by 32 land heights (its winning LAND record\'s VHGT, '
                 'less the last row and column, which are the next squares\') are above %d units, the gamemode\'s '
                 'HIGH. Every other square is the climate of the hold capital nearest its middle, or Solstheim\'s '
                 'own on Solstheim. The walled cities read Tamriel\'s squares by position. The CLIMATE_CELLS table '
                 'gives each of the two worldspaces its mountain squares, as x,y of the exterior cell grid.' % line),
        'high': line,
        'worlds': {wd: {'mountainSquares': len(table[wd]), 'squares': ground[wd]} for wd in sorted(table)},
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    cells_text = table_text(table)

    if args.check:
        old = io.open(args.out, encoding='utf-8').read() if os.path.isfile(args.out) else ''
        bad = []
        if old != out_text:
            bad.append('game/data/climate-cells.json')
        if not gamemode_tables.is_current('CLIMATE_CELLS', cells_text, args.tables):
            bad.append('the CLIMATE_CELLS table')
        print('')
        if bad:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(bad))
            return 1
        print('--check: climate-cells.json and the CLIMATE_CELLS table are what the plugins give. Nothing was written.')
        return 0
    io.open(args.out, 'w', encoding='utf-8', newline='\n').write(out_text)
    gamemode_tables.write('CLIMATE_CELLS', cells_text, args.tables)
    print('')
    print('wrote %s and the CLIMATE_CELLS table' % args.out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
