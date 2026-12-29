"""
palace-cases.py

#5969. Patrick, 7 December 2026: "make the palace exteriors and interiors
claimable by a steward only in the same manner as the City entrances and
exits". scripts/dev/Build-PalaceTable.py reads which buildings are a hold's
palace out of the plugins and writes the gamemode's PALACE_BUILDING table.
This holds its reading to small plugins made here, without the game:

  1  a location the game marks LocTypeStewardsDwelling is its hold's palace,
     with every building whose location is it or inside it; a building whose
     location is the city's, or a dungeon's of its own, is not;
  2  in a hold where a location carries LocTypeStewardsDwelling, CWCapitalHQ
     on another (the Legion's keep) is no palace; in a hold where none does,
     the CWCapitalHQ location is;
  3  a room entered only from inside the palace is the palace's, two rooms
     deep too, and one also entered from outside it is not;
  4  the build stops on a palace building the BUILDING_HOLD table puts in
     another hold, on a hold with no palace NO_PALACE does not name, and on
     one it names that has a palace; and passes when they agree;
  5  the table is each palace building to its hold; a town gate site,
     named by doors.json and no plugin record, is read past.

    python tests/palace-cases.py

game/tests/test-5969-builder-cases.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import shutil
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_palace_table', os.path.join(ROOT, 'scripts', 'dev', 'Build-PalaceTable.py'))
pt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pt)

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


K_STEWARD, K_HQ, K_CITY = 0x101, 0x102, 0x103
L_WHITERUN_HOLD, L_WHITERUN, L_DRAGONSREACH, L_QUARTERS, L_DUNGEON = 0x201, 0x202, 0x203, 0x204, 0x205
L_HAAFINGAR_HOLD, L_SOLITUDE, L_BLUE_PALACE, L_DOUR = 0x211, 0x212, 0x213, 0x214
L_PALE_HOLD, L_DAWNSTAR, L_WHITE_HALL = 0x221, 0x222, 0x223
# Rooms: Dragonsreach, its Jarl's Quarters, the dungeon, a house, a wing
# with no location entered only from Dragonsreach, a closet entered only
# from the wing, a cellar entered from Dragonsreach and from the house, a jail
# entered only from Dragonsreach and a room entered only from the jail; the
# Blue Palace and Castle Dour; the White Hall.
C_DRAGONSREACH, C_QUARTERS, C_DUNGEON, C_HOUSE, C_WING, C_CLOSET, C_CELLAR = 0x301, 0x302, 0x303, 0x304, 0x305, 0x306, 0x307
C_JAIL, C_BEHIND = 0x308, 0x309
C_BLUE_PALACE, C_DOUR, C_WHITE_HALL = 0x311, 0x312, 0x321

MASTER = plugin([], [
    group(b'KYWD', 0, [kywd(K_STEWARD, 'LocTypeStewardsDwelling'), kywd(K_HQ, 'CWCapitalHQ'), kywd(K_CITY, 'LocTypeCity')]),
    group(b'LCTN', 0, [
        lctn(L_WHITERUN_HOLD, 'WhiterunHoldLocation'),
        lctn(L_WHITERUN, 'WhiterunLocation', L_WHITERUN_HOLD, [K_CITY]),
        lctn(L_DRAGONSREACH, 'WhiterunDragonsreachLocation', L_WHITERUN, [K_STEWARD, K_HQ]),
        lctn(L_QUARTERS, 'WhiterunJarlsQuartersLocation', L_DRAGONSREACH),
        lctn(L_DUNGEON, 'WhiterunDragonsreachBasementLocation', L_WHITERUN),
        lctn(L_HAAFINGAR_HOLD, 'HaafingarHoldLocation'),
        lctn(L_SOLITUDE, 'SolitudeLocation', L_HAAFINGAR_HOLD, [K_CITY]),
        lctn(L_BLUE_PALACE, 'SolitudeBluePalaceLocation', L_SOLITUDE, [K_STEWARD]),
        lctn(L_DOUR, 'SolitudeCastleDourLocation', L_SOLITUDE, [K_HQ]),
        lctn(L_PALE_HOLD, 'PaleHoldLocation'),
        lctn(L_DAWNSTAR, 'DawnstarLocation', L_PALE_HOLD),
        lctn(L_WHITE_HALL, 'DawnstarWhiteHallLocation', L_DAWNSTAR, [K_HQ]),
    ]),
    group(b'CELL', 0, [group(0, 2, [group(0, 3, [
        room(C_DRAGONSREACH, L_DRAGONSREACH), room(C_QUARTERS, L_QUARTERS), room(C_DUNGEON, L_DUNGEON),
        room(C_HOUSE, L_WHITERUN), room(C_WING), room(C_CLOSET), room(C_CELLAR, L_WHITERUN),
        room(C_JAIL), room(C_BEHIND),
        room(C_BLUE_PALACE, L_BLUE_PALACE), room(C_DOUR, L_DOUR), room(C_WHITE_HALL, L_WHITE_HALL),
    ])])]),
])


def key(fid):
    return '%x:Skyrim.esm' % fid


OUTSIDE = 'outside:Skyrim.esm'


class Doors:
    """doors.json as Build-PalaceTable.py reads it: each building and the
    doors that lead into it, each door with the cell it stands in."""

    def __init__(self):
        self.d = {'buildings': {}, 'doors': {}, 'cells': {}}
        self.n = 0

    def into(self, building, *froms):
        for f in froms:
            self.n += 1
            d = 'door%d:Skyrim.esm' % self.n
            self.d['doors'][d] = {'cell': f, 'base': 'b:Skyrim.esm'}
            self.d['buildings'].setdefault(key(building), []).append(d)


D = Doors()
D.into(C_DRAGONSREACH, OUTSIDE, OUTSIDE)
D.into(C_QUARTERS, key(C_DRAGONSREACH))
D.into(C_DUNGEON, OUTSIDE, key(C_DRAGONSREACH))
D.into(C_HOUSE, OUTSIDE)
D.into(C_WING, key(C_DRAGONSREACH))
D.into(C_CLOSET, key(C_WING))
D.into(C_CELLAR, key(C_DRAGONSREACH), key(C_HOUSE))
D.into(C_JAIL, key(C_DRAGONSREACH))
D.into(C_BEHIND, key(C_JAIL))
D.into(C_BLUE_PALACE, OUTSIDE)
D.into(C_DOUR, OUTSIDE)
D.into(C_WHITE_HALL, OUTSIDE)
# A town gate is a site of doors.json with a name of its own, no plugin record.
D.d['doors']['gate1:Skyrim.esm'] = {'cell': OUTSIDE, 'base': 'b:Skyrim.esm'}
D.d['buildings']['gate:whiterun-main'] = ['gate1:Skyrim.esm']

tmp = tempfile.mkdtemp(prefix='palace-cases-')
try:
    with open(os.path.join(tmp, 'Skyrim.esm'), 'wb') as f:
        f.write(MASTER)
    plugins = [pt.wb.Plugin(os.path.join(tmp, 'Skyrim.esm'), 'Skyrim.esm')]
    found, seats = pt.measure(plugins, D.d, {key(C_JAIL): 'whiterun'})

    def hold(c):
        return (found.get(key(c)) or {}).get('hold')

    # 1
    yes('1a the LocTypeStewardsDwelling location\'s own building is its hold\'s palace', hold(C_DRAGONSREACH) == 'whiterun')
    yes('1b a building whose location is inside the palace\'s is the palace\'s', hold(C_QUARTERS) == 'whiterun')
    yes('1c the city\'s buildings and a dungeon with a location of its own are not',
        key(C_HOUSE) not in found and key(C_DUNGEON) not in found)
    # 2
    yes('2a CWCapitalHQ is no palace in a hold where a location carries LocTypeStewardsDwelling',
        hold(C_BLUE_PALACE) == 'solitude' and key(C_DOUR) not in found
        and seats.get('solitude') == {'keyword': 'LocTypeStewardsDwelling', 'locations': ['SolitudeBluePalaceLocation']})
    yes('2b in a hold where none does, the CWCapitalHQ location is the palace',
        hold(C_WHITE_HALL) == 'dawnstar' and seats.get('dawnstar', {}).get('keyword') == 'CWCapitalHQ')
    yes('2c a hold with neither has no palace', 'markarth' not in seats and len(seats) == 3)
    yes('2d a town gate named by doors.json, no plugin record, is read past and is no palace', 'gate:whiterun-main' not in found)
    # 3
    yes('3a a room entered only from inside the palace is the palace\'s', hold(C_WING) == 'whiterun')
    yes('3b and one entered only from that room too', hold(C_CLOSET) == 'whiterun')
    yes('3c a cellar also entered from a house is not', key(C_CELLAR) not in found)
    yes('3e a hold\'s jail entered only from inside the palace is not the palace\'s, nor a room behind it',
        key(C_JAIL) not in found and key(C_BEHIND) not in found
        and pt.measure(plugins, D.d)[0][key(C_JAIL)]['hold'] == 'whiterun')
    yes('3d each says how it was found',
        'inside' in found[key(C_QUARTERS)]['how'] and 'entered only from' in found[key(C_WING)]['how'])
    # 4
    agree = {b: r['hold'] for b, r in found.items()}
    others = {h: 'not in these cases' for h in set(pt.bh.TOWN_OF_HOLD.values()) if h not in seats}
    yes('4a the build passes when the BUILDING_HOLD table agrees and every hold without one is named',
        pt.problems(found, seats, agree, others) == [])
    wrong = dict(agree)
    wrong[key(C_QUARTERS)] = 'falkreath'
    bad = pt.problems(found, seats, wrong, others)
    yes('4b it stops on a palace building the BUILDING_HOLD table puts in another hold: %s' % bad,
        len(bad) == 1 and key(C_QUARTERS) in bad[0])
    short = dict(others)
    short.pop('markarth')
    bad = pt.problems(found, seats, agree, short)
    yes('4c it stops on a hold with no palace that NO_PALACE does not name: %s' % bad,
        len(bad) == 1 and bad[0].startswith('markarth'))
    named = dict(others, dawnstar='none')
    bad = pt.problems(found, seats, agree, named)
    yes('4d it stops on a hold NO_PALACE names that has a palace: %s' % bad,
        len(bad) == 1 and bad[0].startswith('dawnstar'))
    yes('4e NO_PALACE names Raven Rock, and only Raven Rock', sorted(pt.NO_PALACE) == ['ravenrock'])
    # 5
    yes('5 the table is each palace building to its hold',
        pt.table_value(found) == {key(c): h for c, h in ((C_DRAGONSREACH, 'whiterun'), (C_QUARTERS, 'whiterun'),
                                                          (C_WING, 'whiterun'), (C_CLOSET, 'whiterun'),
                                                          (C_BLUE_PALACE, 'solitude'), (C_WHITE_HALL, 'dawnstar'))})
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# The builder writes the table and the content chain names it.
with open(os.path.join(ROOT, 'scripts', 'dev', 'Build-PalaceTable.py'), encoding='utf-8') as f:
    src = f.read()
with open(os.path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), encoding='utf-8') as f:
    chain = f.read()
yes('6 Build-PalaceTable.py writes PALACE_BUILDING, and the content chain lists it as one of its writes',
    "gamemode_tables.write('PALACE_BUILDING'" in src and 'game/gamemode-tables/PALACE_BUILDING.json' in chain)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
