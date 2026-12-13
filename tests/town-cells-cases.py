"""
town-cells-cases.py

#8129. Patrick, 6 December 2026, answer A on q-8129-outdoor-bedroll: a
bedroll may be laid anywhere outdoors outside towns. scripts/dev/Build-TownCells.py
reads which ground outdoors is a town's out of the plugins and writes the
gamemode's TOWN_CELLS table. This holds its reading to small plugins made
here, without the game:

  1  a square of ground is a town's when its location carries LocTypeCity or
     LocTypeTown, or a location it is inside (PNAM) does; LocTypeSettlement,
     a location with no keyword and a square with no location of its own in a
     world with none are not;
  2  a worldspace whose own location is a town's is a town throughout, and a
     square in it whose own location is no town's is the exception;
  3  interior cells and a world's persistent cell are no square of ground,
     and a worldspace with no town ground is not in the table;
  4  the last plugin to touch a record decides it: an override that takes a
     town's keyword off takes its squares out, and a deleted cell is no
     square of ground;
  5  the table's text is the gamemode's: each worldspace in it with town and
     except, the squares as "x,y" in grid order, negative ones included.

    python tests/town-cells-cases.py

game/tests/test-8129-town-cells.js runs it on the build check.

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
spec = importlib.util.spec_from_file_location('build_town_cells', os.path.join(ROOT, 'scripts', 'dev', 'Build-TownCells.py'))
tc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tc)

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


def u32(*v):
    return struct.pack('<%dI' % len(v), *v)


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


def kywd(fid, edid):
    return record(b'KYWD', fid, [sub(b'EDID', z(edid))])


def lctn(fid, edid, parent=None, keywords=(), flags=0):
    s = [sub(b'EDID', z(edid))]
    if parent:
        s.append(sub(b'PNAM', u32(parent)))
    if keywords:
        s.append(sub(b'KSIZ', u32(len(keywords))))
        s.append(sub(b'KWDA', u32(*keywords)))
    return record(b'LCTN', fid, s, flags)


def cell(fid, grid=None, loc=None, interior=False, flags=0):
    s = [sub(b'EDID', z('Cell%x' % fid)), sub(b'DATA', bytes([1 if interior else 0, 0]))]
    if grid is not None:
        s.append(sub(b'XCLC', struct.pack('<iiI', grid[0], grid[1], 0)))
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return record(b'CELL', fid, s, flags)


def world(fid, edid, loc, persistent, ground):
    """A worldspace with its persistent cell and its squares of ground, the
    squares in one block and sub-block as the game files them."""
    s = [sub(b'EDID', z(edid))]
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return [record(b'WRLD', fid, s),
            group(fid, 1, [persistent, group(0, 4, [group(0, 5, ground)])])]


# The keywords and the locations, as Skyrim.esm holds them here.
K_CITY, K_TOWN, K_SETTLE, K_HOLD = 0x101, 0x102, 0x103, 0x104
L_HOLD, L_CITY, L_DISTRICT, L_TOWN, L_FARM, L_PLAIN = 0x201, 0x202, 0x203, 0x204, 0x205, 0x206
W_TAMRIEL, W_CITY, W_EMPTY = 0x301, 0x302, 0x303

KEYWORDS = group(b'KYWD', 0, [kywd(K_CITY, 'LocTypeCity'), kywd(K_TOWN, 'LocTypeTown'),
                              kywd(K_SETTLE, 'LocTypeSettlement'), kywd(K_HOLD, 'LocTypeHold')])
LOCATIONS = group(b'LCTN', 0, [
    lctn(L_HOLD, 'TestHoldLocation', keywords=[K_HOLD]),
    lctn(L_CITY, 'TestCityLocation', parent=L_HOLD, keywords=[K_CITY]),
    lctn(L_DISTRICT, 'TestDistrictLocation', parent=L_CITY),
    lctn(L_TOWN, 'TestTownLocation', parent=L_HOLD, keywords=[K_TOWN]),
    lctn(L_FARM, 'TestFarmLocation', parent=L_HOLD, keywords=[K_SETTLE]),
    lctn(L_PLAIN, 'TestRuinLocation', parent=L_HOLD),
])
WORLDS = group(b'WRLD', 0,
               world(W_TAMRIEL, 'TestTamriel', None, cell(0x400, loc=L_TOWN), [
                   cell(0x401, (0, 0), L_TOWN),
                   cell(0x402, (-3, -7), L_DISTRICT),
                   cell(0x403, (2, 0), L_FARM),
                   cell(0x404, (3, 0), L_PLAIN),
                   cell(0x405, (4, 0)),
                   cell(0x406, (-3, 2), L_TOWN),
               ]) +
               world(W_CITY, 'TestCityWorld', L_CITY, cell(0x410), [
                   cell(0x411, (0, 0)),
                   cell(0x412, (1, 0), L_DISTRICT),
                   cell(0x413, (5, 5), L_PLAIN),
                   cell(0x414, (-1, 0)),
               ]) +
               world(W_EMPTY, 'TestEmptyWorld', None, cell(0x420), [
                   cell(0x421, (0, 0), L_FARM),
                   cell(0x422, (1, 1)),
               ]))
INTERIORS = group(b'CELL', 0, [group(0, 2, [group(0, 3, [cell(0x430, loc=L_TOWN, interior=True)])])])

MASTER = plugin([], [KEYWORDS, LOCATIONS, WORLDS, INTERIORS])
# A later plugin takes the town's keyword off its location and deletes one
# of the city world's squares.
LATER = plugin(['Skyrim.esm'], [
    group(b'LCTN', 0, [lctn(L_TOWN, 'TestTownLocation', parent=L_HOLD)]),
    group(b'WRLD', 0, world(W_CITY, 'TestCityWorld', L_CITY, cell(0x410), [cell(0x413, (5, 5), L_PLAIN, flags=0x20)])),
])

tmp = tempfile.mkdtemp(prefix='town-cells-')
try:
    for name, b in (('Skyrim.esm', MASTER), ('Later.esp', LATER)):
        with open(os.path.join(tmp, name), 'wb') as f:
            f.write(b)
    one = [tc.wb.Plugin(os.path.join(tmp, 'Skyrim.esm'), 'Skyrim.esm')]
    two = one + [tc.wb.Plugin(os.path.join(tmp, 'Later.esp'), 'Later.esp')]

    table, counts, ground, towns = tc.measure(one)
    tam = table.get('%x:Skyrim.esm' % W_TAMRIEL)
    city = table.get('%x:Skyrim.esm' % W_CITY)

    # 1
    yes('1a a square whose location carries LocTypeTown is a town\'s',
        tam is not None and not tam['town'] and '0,0' in tam['except'] and '-3,2' in tam['except'])
    yes('1b a square whose location is inside one carrying LocTypeCity is a town\'s',
        tam is not None and '-3,-7' in tam['except'])
    yes('1c LocTypeSettlement, a location with no keyword and no location at all are no town\'s',
        tam is not None and not ({'2,0', '3,0', '4,0'} & set(tam['except'])))
    yes('1d the town squares are counted: 3 of 6 in TestTamriel',
        counts.get('%x:Skyrim.esm' % W_TAMRIEL) == 3 and ground.get('%x:Skyrim.esm' % W_TAMRIEL) == 6)
    yes('1e each town location names its squares by worldspace',
        towns.get('TestTownLocation') == {'TestTamriel': 2} and towns.get('TestCityLocation') == {'TestTamriel': 1, 'TestCityWorld': 3})
    # 2
    yes('2a a worldspace whose own location is a city\'s is a town throughout',
        city is not None and city['town'] is True)
    yes('2b a square there whose own location is no town\'s is the exception, and only that one',
        city is not None and city['except'] == ['5,5'])
    # 3
    yes('3a the interior cell and the persistent cells are no square of ground',
        ground.get('%x:Skyrim.esm' % W_TAMRIEL) == 6 and ground.get('%x:Skyrim.esm' % W_CITY) == 4)
    yes('3b a worldspace with no town ground is not in the table',
        '%x:Skyrim.esm' % W_EMPTY not in table and len(table) == 2)

    # 4
    table2, counts2, ground2, towns2 = tc.measure(two)
    tam2 = table2.get('%x:Skyrim.esm' % W_TAMRIEL)
    city2 = table2.get('%x:Skyrim.esm' % W_CITY)
    yes('4a a later plugin that takes LocTypeTown off a location takes its squares out',
        tam2 is not None and tam2['except'] == ['-3,-7'] and 'TestTownLocation' not in towns2)
    yes('4b a cell a later plugin deletes is no square of ground',
        city2 is not None and city2['except'] == [] and ground2.get('%x:Skyrim.esm' % W_CITY) == 3)

    # 5
    text = tc.table_text(table)
    back = json.loads(text)
    yes('5a the table text holds each worldspace with town and except only',
        sorted(back) == sorted(table) and all(sorted(v) == ['except', 'town'] for v in back.values()))
    yes('5b the squares are "x,y" in grid order, negative ones first',
        back['%x:Skyrim.esm' % W_TAMRIEL]['except'] == ['-3,-7', '-3,2', '0,0'])
    yes('5c the text is one compact line, as gamemode_tables lays it out',
        '\n' not in text and ' ' not in text)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
