"""
climate-cells-cases.py

#8984. Patrick, 20 December 2026, A on q-8984-climate-edges: one climate for
each square of the map. scripts/dev/Build-ClimateCells.py reads which squares
are the high mountains out of the plugins' land and writes the gamemode's
CLIMATE_CELLS table. This holds its reading to small plugins made here,
without the game:

  1  a square is the high mountains when more than half of its own 32 by 32
     heights are above the line; exactly half is not, and a square all below
     is not;
  2  the 33rd row and column are the next squares' edge and do not count: a
     square whose only high ground is that edge is no mountain;
  3  a height is the running sum of the VHGT's steps after its offset, times 8;
  4  the last plugin to touch a LAND decides it, and a deleted LAND is no
     ground;
  5  only Tamriel and Solstheim are read; interior cells, the persistent cell
     and other worldspaces are not;
  6  the line is the gamemode's own HIGH, read out of season.ts;
  7  the table's text is the gamemode's: each of the two worldspaces with its
     mountain squares as "x,y" in grid order, negative ones included.

    python tests/climate-cells-cases.py

game/tests/test-8984-climate-cells.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import json
import os
import shutil
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_climate_cells', os.path.join(ROOT, 'scripts', 'dev', 'Build-ClimateCells.py'))
cc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cc)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


# ------------------------------------------------------- a plugin, by hand

def sub(tag, data):
    return tag + struct.pack('<H', len(data)) + data


def z(s):
    return s.encode('latin1') + b'\0'


def record(tag, fid, subs, flags=0):
    data = b''.join(subs)
    return tag + struct.pack('<IIIII', len(data), flags, fid, 0, 0) + data


def group(label, gtype, children):
    body = b''.join(children)
    if isinstance(label, int):
        label = struct.pack('<I', label)
    return b'GRUP' + struct.pack('<I', len(body) + 24) + label + struct.pack('<iII', gtype, 0, 0) + body


def plugin(masters, groups):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800)) + b''.join(sub(b'MAST', z(m)) + sub(b'DATA', b'\0' * 8) for m in masters)
    return record(b'TES4', 0, [head]) + b''.join(groups)


def vhgt(at):
    """A VHGT whose height at (x, y) is at(x, y), a multiple of 8 within
    the steps' reach."""
    want = [[int(at(x, y) // 8) for x in range(33)] for y in range(33)]
    offset = float(want[0][0])
    steps = []
    prev_row = want[0][0]
    for y in range(33):
        steps.append(want[y][0] - prev_row)
        prev_row = want[y][0]
        for x in range(1, 33):
            steps.append(want[y][x] - want[y][x - 1])
    assert all(-128 <= s <= 127 for s in steps)
    return struct.pack('<f', offset) + struct.pack('<1089b', *steps) + b'\0\0\0'


def land(fid, at, flags=0):
    return record(b'LAND', fid, [sub(b'VHGT', vhgt(at))], flags)


def square(cell_fid, grid, land_rec=None, interior=False):
    s = [sub(b'EDID', z('Cell%x' % cell_fid)), sub(b'DATA', bytes([1 if interior else 0, 0]))]
    if grid is not None:
        s.append(sub(b'XCLC', struct.pack('<iiI', grid[0], grid[1], 0)))
    out = [record(b'CELL', cell_fid, s)]
    if land_rec is not None:
        out.append(group(cell_fid, 6, [group(cell_fid, 9, [land_rec])]))
    return out


def world(fid, edid, persistent, squares):
    return [record(b'WRLD', fid, [sub(b'EDID', z(edid))]),
            group(fid, 1, persistent + [group(0, 4, [group(0, 5, [r for sq in squares for r in sq])])])]


LINE = 6000
HIGH = 6400        # a multiple of 8 above the line
LOW = 5600
FLAT_HIGH = lambda x, y: HIGH
FLAT_LOW = lambda x, y: LOW
# 513 of the 1024 own heights above: rows 0 to 15 high, and one more.
MOST = lambda x, y: HIGH if (y < 16 or (y == 16 and x == 0)) else LOW
HALF = lambda x, y: HIGH if y < 16 else LOW
EDGE = lambda x, y: HIGH if (x == 32 or y == 32) else LOW

TAMRIEL, SOLSTHEIM, OTHER = 0x3C, 0x800, 0x500
MASTER = plugin([], [group(b'WRLD', 0,
    world(TAMRIEL, 'Tamriel', square(0x100, None, land(0x200, FLAT_HIGH)), [
        square(0x101, (0, 0), land(0x201, FLAT_HIGH)),
        square(0x102, (1, 0), land(0x202, FLAT_LOW)),
        square(0x103, (-2, -3), land(0x203, MOST)),
        square(0x104, (2, 0), land(0x204, HALF)),
        square(0x105, (3, 0), land(0x205, EDGE)),
        square(0x106, (4, 0), land(0x206, FLAT_HIGH)),
        square(0x107, (5, 0), land(0x207, FLAT_LOW)),
        square(0x108, (6, 0)),
    ]) +
    world(OTHER, 'OtherWorld', [], [square(0x110, (0, 0), land(0x210, FLAT_HIGH))])),
    group(b'CELL', 0, [group(0, 2, [group(0, 3, square(0x120, None, land(0x220, FLAT_HIGH), interior=True))])])])
# A later plugin raises 5,0 and deletes 4,0's land.
LATER = plugin(['Skyrim.esm'], [group(b'WRLD', 0,
    world(TAMRIEL, 'Tamriel', [], [
        square(0x106, (4, 0), land(0x206, FLAT_HIGH, flags=0x20)),
        square(0x107, (5, 0), land(0x207, FLAT_HIGH)),
    ]))])
# Solstheim, a worldspace of Dragonborn.esm's own.
DRAGONBORN = plugin(['Skyrim.esm'], [group(b'WRLD', 0,
    world(0x01000800, 'DLC2SolstheimWorld', [], [
        square(0x01000900, (1, 1), land(0x01000a00, FLAT_HIGH)),
        square(0x01000901, (-1, 2), land(0x01000a01, FLAT_LOW)),
    ]))])

tmp = tempfile.mkdtemp(prefix='climate-cells-')
try:
    for name, b in (('Skyrim.esm', MASTER), ('Later.esp', LATER), ('Dragonborn.esm', DRAGONBORN)):
        with open(os.path.join(tmp, name), 'wb') as f:
            f.write(b)

    def pl(n):
        return cc.wb.Plugin(os.path.join(tmp, n), n)

    one = [pl('Skyrim.esm'), pl('Dragonborn.esm')]
    two = [pl('Skyrim.esm'), pl('Dragonborn.esm'), pl('Later.esp')]
    table, ground = cc.measure(one, LINE)
    tam = table.get('3c:Skyrim.esm', [])
    sol = table.get('800:Dragonborn.esm', [])

    # 1
    yes('1a a square all above the line is the high mountains', '0,0' in tam)
    yes('1b a square with 513 of its 1024 heights above is the high mountains', '-2,-3' in tam)
    yes('1c exactly half above is not, and all below is not', '2,0' not in tam and '1,0' not in tam)
    # 2
    yes('2  the 33rd row and column are the next squares\', not this one\'s', '3,0' not in tam)
    # 3
    h = cc.heights(vhgt(MOST))
    yes('3  the heights come back as the running sum of the steps times 8',
        h[0][0] == HIGH and h[16][0] == HIGH and h[16][1] == LOW and h[32][32] == LOW and cc.above(vhgt(MOST), LINE) == 513)
    # 4
    table2, ground2 = cc.measure(two, LINE)
    tam2 = table2.get('3c:Skyrim.esm', [])
    yes('4a the last plugin to touch a LAND decides it', '5,0' not in tam and '5,0' in tam2)
    yes('4b a deleted LAND is no ground and no mountain', '4,0' in tam and '4,0' not in tam2 and
        ground['3c:Skyrim.esm'] == 7 and ground2['3c:Skyrim.esm'] == 6)
    # 5
    yes('5a Solstheim is read too, by its own squares', sol == ['1,1'] and ground['800:Dragonborn.esm'] == 2)
    yes('5b no other worldspace, no interior cell and no persistent cell is read, and a square with no LAND is no ground',
        sorted(table) == ['3c:Skyrim.esm', '800:Dragonborn.esm'] and ground['3c:Skyrim.esm'] == 7)
    # 6
    season = os.path.join(tmp, 'season.ts')
    with open(season, 'w') as f:
        f.write('  var HIGH = 7000;\n')
    yes('6a the line is the HIGH written in season.ts', cc.high_line(season) == 7000)
    yes('6b the gamemode\'s own season.ts holds it', cc.high_line() > 0)
    with open(season, 'w') as f:
        f.write('  var LOW = 7000;\n')
    try:
        cc.high_line(season)
        stopped = False
    except SystemExit:
        stopped = True
    yes('6c a season.ts with no HIGH stops the build', stopped)
    # 7
    text = cc.table_text(table)
    yes('7  the table text is each worldspace\'s mountain squares in grid order',
        text == json.dumps({'3c:Skyrim.esm': ['-2,-3', '0,0', '4,0'], '800:Dragonborn.esm': ['1,1']},
                           sort_keys=True, separators=(',', ':')))
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
