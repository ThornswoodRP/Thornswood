"""
dungeon-place-cases.py

#10371. Patrick, 23 December 2026: "the dungeons that are perment dungeons and
not claimable afterwards people should not be able to claim the property or
any sotrage inside". scripts/dev/Build-DungeonPlaces.py reads which rooms,
gates and ground are a dungeon's out of the plugins and writes the gamemode's
DUNGEON_PLACE table. This holds its reading to a small plugin made here,
without the game:

  1  a room whose own location carries a dungeon keyword is a dungeon's, and
     so is one the population's dungeonCells names; a house is not, nor a
     miner's house the population counts with its mine;
  2  a working mine is not one, whatever the hand-written habitat says; a
     mine the game marks as a dungeon is; the Midden is, by hand, though its
     location is the College's;
  3  a world whose every location is a dungeon's is one whole; Tamriel is
     not, and lists the squares a dungeon stands on;
  4  a gate is a dungeon's when a door of it stands in a dungeon's room,
     world or square, and is not in a town, on open ground or at a farm;
  5  a world in AUTHORED is a dungeon's; the build stops on one that is gone
     or that the game marks now, on a door no plugin has, and on a palace or
     a jail among the dungeon rooms;
  6  the table is each name to 1, and the content chain lists it.

    python tests/dungeon-place-cases.py

game/tests/test-10371-builder-cases.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import shutil
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_dungeon_places', os.path.join(ROOT, 'scripts', 'dev', 'Build-DungeonPlaces.py'))
dp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dp)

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


def lctn(fid, edid, parent=None, keywords=()):
    s = [sub(b'EDID', z(edid))]
    if parent:
        s.append(sub(b'PNAM', u32(parent)))
    if keywords:
        s.append(sub(b'KSIZ', u32(len(keywords))))
        s.append(sub(b'KWDA', u32(*keywords)))
    return record(b'LCTN', fid, s)


def room(fid, loc=None):
    s = [sub(b'EDID', z('Room%x' % fid)), sub(b'DATA', bytes([1, 0]))]
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return record(b'CELL', fid, s)


def world(fid, edid, loc=None, children=()):
    s = [sub(b'EDID', z(edid))]
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return [record(b'WRLD', fid, s), group(fid, 1, children)]


def square(fid, x, y, loc=None, refs=()):
    """An exterior cell of the grid with the doors that stand in it."""
    s = [sub(b'DATA', bytes([0, 0])), sub(b'XCLC', struct.pack('<iiI', x, y, 0))]
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return group(0, 4, [group(0, 5, [record(b'CELL', fid, s), group(fid, 6, [group(fid, 9, list(refs))])])])


def door(fid, x, y):
    return record(b'REFR', fid, [sub(b'NAME', u32(0x900)), sub(b'DATA', struct.pack('<6f', x * 4096 + 10, y * 4096 + 10, 0, 0, 0, 0))])


def room_with(fid, loc, refs):
    return [room(fid, loc), group(fid, 6, [group(fid, 9, list(refs))])]


K_DUNGEON, K_MINE, K_DWELLING, K_TOWN, K_FARM, K_GUILD = 0x101, 0x102, 0x103, 0x104, 0x105, 0x106
L_HOLD, L_BARROW, L_BARROW_PART, L_TOWN, L_HOUSE, L_MINE, L_BAD_MINE, L_COLLEGE, L_FARM, L_CAVE = range(0x201, 0x20b)
C_BARROW, C_HOUSE, C_MINERS, C_MINE, C_BAD_MINE, C_MIDDEN, C_LOOSE, C_NONE = range(0x301, 0x309)
W_TAMRIEL, W_BARROW, W_CAIRN = 0x401, 0x402, 0x403
D_ROOM, D_WORLD, D_SQUARE, D_PART, D_TOWN, D_OPEN, D_FARM = range(0x501, 0x508)

MASTER = plugin([], [
    group(b'KYWD', 0, [kywd(K_DUNGEON, 'LocTypeDungeon'), kywd(K_MINE, 'LocTypeMine'), kywd(K_DWELLING, 'LocTypeDwelling'),
                       kywd(K_TOWN, 'LocTypeTown'), kywd(K_FARM, 'LocTypeFarm'), kywd(K_GUILD, 'LocTypeGuild')]),
    group(b'LCTN', 0, [
        lctn(L_HOLD, 'PaleHoldLocation'),
        lctn(L_BARROW, 'BarrowLocation', L_HOLD, [K_DUNGEON]),
        lctn(L_BARROW_PART, 'BarrowPartLocation', L_BARROW),
        lctn(L_TOWN, 'TownLocation', L_HOLD, [K_TOWN]),
        lctn(L_HOUSE, 'HouseLocation', L_TOWN, [K_DWELLING]),
        lctn(L_MINE, 'MineLocation', L_TOWN, [K_MINE]),
        lctn(L_BAD_MINE, 'BadMineLocation', L_HOLD, [K_MINE, K_DUNGEON]),
        lctn(L_COLLEGE, 'CollegeMiddenLocation', L_TOWN, [K_DWELLING, K_GUILD]),
        lctn(L_FARM, 'FarmLocation', L_HOLD, [K_FARM]),
        lctn(L_CAVE, 'CaveLocation', L_HOLD),
    ]),
    group(b'CELL', 0, [group(0, 2, [group(0, 3, room_with(C_BARROW, L_BARROW, [door(D_ROOM, 0, 0)]) + [
        room(C_HOUSE, L_HOUSE), room(C_MINERS, L_HOUSE), room(C_MINE, L_MINE), room(C_BAD_MINE, L_BAD_MINE),
        room(C_MIDDEN, L_COLLEGE), room(C_LOOSE, L_CAVE), room(C_NONE),
    ])])]),
    group(b'WRLD', 0, world(W_TAMRIEL, 'Tamriel', None, [
        square(0x601, 0, 0), square(0x602, 1, -2, L_BARROW, [door(D_SQUARE, 1, -2)]),
        square(0x603, 2, -2, L_BARROW_PART, [door(D_PART, 2, -2)]), square(0x604, 5, 5, L_TOWN, [door(D_TOWN, 5, 5)]),
        square(0x605, 6, 6, None, [door(D_OPEN, 6, 6)]), square(0x606, 7, 7, L_FARM, [door(D_FARM, 7, 7)]),
    ]) + world(W_BARROW, 'BarrowWorld', L_BARROW, [square(0x611, 0, 0, None, [door(D_WORLD, 0, 0)]), square(0x612, 0, 1, L_BARROW)])
        + world(W_CAIRN, 'CairnWorld', L_CAVE, [square(0x621, 0, 0)])),
])


def key(fid):
    return '%x:Skyrim.esm' % fid


GATES = (D_ROOM, D_WORLD, D_SQUARE, D_PART, D_TOWN, D_OPEN, D_FARM)
DOORS = {'doors': {key(d): {} for d in GATES}, 'buildings': {key(d): [key(d)] for d in GATES}}
DOORS['buildings'][key(C_HOUSE)] = ['777:Skyrim.esm']
DOORS['buildings']['gate:whiterun-main'] = [key(D_TOWN)]
POPULATION = [key(C_BARROW), key(C_MINERS), key(C_MINE), key(C_LOOSE)]
HABITATS = {'places': [
    {'recordType': 'CELL', 'form': key(C_MINE), 'habitat': 'dungeon'},
    {'recordType': 'CELL', 'form': key(C_MIDDEN), 'habitat': 'dungeon'},
    {'recordType': 'CELL', 'form': key(C_HOUSE), 'habitat': 'city'},
    {'recordType': 'LCTN', 'form': key(L_CAVE), 'habitat': 'sewer'},
]}
CAIRN = {'CairnWorld': 'a realm with no keyword'}

tmp = tempfile.mkdtemp(prefix='dungeon-place-cases-')
try:
    with open(os.path.join(tmp, 'Skyrim.esm'), 'wb') as f:
        f.write(MASTER)
    plugins = [dp.wb.Plugin(os.path.join(tmp, 'Skyrim.esm'), 'Skyrim.esm')]
    found, bad = dp.measure(plugins, DOORS, POPULATION, HABITATS, CAIRN)
    rooms, gates, worlds, squares = found['rooms'], found['gates'], found['worlds'], found['squares']

    # 1
    yes('1a a room of a location the game marks LocTypeDungeon is a dungeon\'s', key(C_BARROW) in rooms)
    yes('1b so is one only the population\'s dungeonCells names', key(C_LOOSE) in rooms)
    yes('1c a house is not, nor a miner\'s house the population counts with its mine, nor a room nothing speaks of',
        key(C_HOUSE) not in rooms and key(C_MINERS) not in rooms and key(C_NONE) not in rooms)
    # 2
    yes('2a a working mine is not, though the habitat file calls it a dungeon', key(C_MINE) not in rooms)
    yes('2b a mine the game marks as a dungeon is', key(C_BAD_MINE) in rooms)
    yes('2c a room under the College is, by hand', 'npc-habitats' in rooms.get(key(C_MIDDEN), {}).get('why', ''))
    # 3
    yes('3a a world whose every location is a dungeon\'s is one whole', key(W_BARROW) in worlds and key(W_BARROW) not in squares)
    yes('3b Tamriel is not, and lists the dungeon\'s squares, a part with no keyword of its own among them: %s' % squares,
        key(W_TAMRIEL) not in worlds and squares == {key(W_TAMRIEL): ['1,-2', '2,-2']})
    # 4
    yes('4a a gate in a dungeon\'s room, world or square is a dungeon\'s',
        all(key(d) in gates for d in (D_ROOM, D_WORLD, D_SQUARE, D_PART)))
    yes('4b one in a town, on open ground or at a farm is not',
        not any(key(d) in gates for d in (D_TOWN, D_OPEN, D_FARM)))
    yes('4c a building and a town gate of doors.json are no gate of their own door',
        key(C_HOUSE) not in gates and 'gate:whiterun-main' not in gates)
    # 5
    yes('5a an AUTHORED world is a dungeon\'s, and the build passes: %s' % bad, key(W_CAIRN) in worlds and bad == [])
    _, bad = dp.measure(plugins, DOORS, POPULATION, HABITATS, {'BarrowWorld': 'x', 'GoneWorld': 'y'})
    yes('5b the build stops on one that is gone and on one the game marks: %s' % bad,
        len(bad) == 2 and any('GoneWorld' in b for b in bad) and any('BarrowWorld' in b for b in bad))
    lost = {'doors': dict(DOORS['doors'], **{key(0x5ff): {}}), 'buildings': dict(DOORS['buildings'], **{key(0x5ff): [key(0x5ff)]})}
    _, bad = dp.measure(plugins, lost, POPULATION, HABITATS, CAIRN)
    yes('5c and on a gate no plugin has: %s' % bad, len(bad) == 1 and key(0x5ff) in bad[0])
    bad = dp.stewards_too(found, {key(C_BARROW): 'dawnstar', key(C_HOUSE): 'dawnstar'}, {key(C_LOOSE): 'dawnstar'})
    yes('5d and on a palace or a jail among the dungeon rooms: %s' % bad,
        len(bad) == 2 and 'palace' in bad[0] and 'jail' in bad[1])
    # 6
    value = dp.table_value(found)
    yes('6a the table is each room, gate, world and square to 1: %s' % sorted(value),
        set(value.values()) == {1} and set(value) == set(rooms) | set(gates) | set(worlds)
        | {key(W_TAMRIEL) + ' 1,-2', key(W_TAMRIEL) + ' 2,-2'})
finally:
    shutil.rmtree(tmp, ignore_errors=True)

with open(os.path.join(ROOT, 'scripts', 'dev', 'Build-DungeonPlaces.py'), encoding='utf-8') as f:
    src = f.read()
with open(os.path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), encoding='utf-8') as f:
    chain = f.read()
yes('6b Build-DungeonPlaces.py writes DUNGEON_PLACE, and the content chain lists it as one of its writes',
    "gamemode_tables.write('DUNGEON_PLACE'" in src and 'game/gamemode-tables/DUNGEON_PLACE.json' in chain)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
