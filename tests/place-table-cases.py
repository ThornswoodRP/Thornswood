"""
place-table-cases.py

#10246. A place outdoors was called by its worldspace, "Tamriel", and a death
there answered to the hold whose capital is nearest.
scripts/dev/Build-PlaceTable.py reads what the game calls each square of
ground and each room, and which hold it is in, out of the plugins and writes
the gamemode's PLACES table. This holds its reading to small plugins made
here, without the game:

  1  a square of ground has its own location's name and the hold its parents
     (PNAM) reach; one with no name of its own takes its nearest parent's, up
     to the hold, whose own square has no name but the hold's;
  2  a military camp of the game's civil war names nothing, and its square
     keeps its hold;
  3  a worldspace has its own words and what its own location says for every
     square that says nothing; Tamriel has no name of its own;
  4  a room has its own name, or its editor id as words when it has none, and
     its location's hold; a persistent cell is no square of ground;
  5  the last plugin to touch a record decides it;
  6  a name in a localised plugin is read out of its strings file, and a
     localised plugin with none stops the build;
  7  a room of the paid Creation Club (records/update-creation-club.json) is
     left out;
  8  a room that DATA.cellToHold puts in another hold is listed, which stops
     the build.

    python tests/place-table-cases.py

game/tests/test-10246-place-names.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import shutil
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_place_table', os.path.join(ROOT, 'scripts', 'dev', 'Build-PlaceTable.py'))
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
    return s.encode('utf-8') + b'\0'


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


def plugin(masters, groups, flags=0):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800)) + b''.join(sub(b'MAST', z(m)) + sub(b'DATA', b'\0' * 8) for m in masters)
    return record(b'TES4', 0, [head], flags) + b''.join(groups)


def full(name):
    """A FULL: the words, or in a localised plugin the number of them."""
    if name is None:
        return []
    return [sub(b'FULL', u32(name) if isinstance(name, int) else z(name))]


def lctn(fid, edid, name=None, parent=None, keywords=()):
    s = [sub(b'EDID', z(edid))] + full(name)
    if parent:
        s.append(sub(b'PNAM', u32(parent)))
    if keywords:
        s += [sub(b'KSIZ', u32(len(keywords))), sub(b'KWDA', u32(*keywords))]
    return record(b'LCTN', fid, s)


def cell(fid, grid=None, loc=None, name=None, edid=None, interior=False):
    s = [sub(b'EDID', z(edid or 'Cell%x' % fid))] + full(name) + [sub(b'DATA', bytes([1 if interior else 0, 0]))]
    if grid is not None:
        s.append(sub(b'XCLC', struct.pack('<iiI', grid[0], grid[1], 0)))
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return record(b'CELL', fid, s)


def world(fid, edid, name, loc, persistent, ground):
    s = [sub(b'EDID', z(edid))] + full(name)
    if loc:
        s.append(sub(b'XLCN', u32(loc)))
    return [record(b'WRLD', fid, s), group(fid, 1, [persistent, group(0, 4, [group(0, 5, ground)])])]


def rooms(cells):
    return group(b'CELL', 0, [group(0, 2, [group(0, 3, cells)])])


K_CAMP = 0x101
L_SKYRIM, L_WHITERUN, L_CITY, L_STABLES, L_CAMP, L_PALE, L_FARM, L_CAIRN = 0x201, 0x202, 0x203, 0x204, 0x205, 0x206, 0x207, 0x208
W_TAMRIEL, W_CITY, W_CAIRN, W_PLAIN = 0x3C, 0x301, 0x302, 0x303

MASTER = plugin([], [
    group(b'KYWD', 0, [record(b'KYWD', K_CAMP, [sub(b'EDID', z('LocTypeMilitaryCamp'))])]),
    group(b'LCTN', 0, [
        lctn(L_SKYRIM, 'TamrielLocation', 'Skyrim'),
        lctn(L_WHITERUN, 'WhiterunHoldLocation', 'Whiterun Hold', L_SKYRIM),
        lctn(L_CITY, 'WhiterunLocation', 'Whiterun', L_WHITERUN),
        lctn(L_STABLES, 'WhiterunStablesLocation', None, L_CITY),
        lctn(L_CAMP, 'MilitaryCampWhiterunLocation', 'Whiterun Imperial Camp', L_WHITERUN, [K_CAMP]),
        lctn(L_PALE, 'PaleHoldLocation', 'The Pale', L_SKYRIM),
        lctn(L_FARM, 'LoreiusFarmLocation', 'Loreius Farm', L_PALE),
        lctn(L_CAIRN, 'SoulCairnLocation', 'Soul Cairn'),
    ]),
    group(b'WRLD', 0,
          world(W_TAMRIEL, 'Tamriel', 'Skyrim', None, cell(0x400, loc=L_CITY), [
              cell(0x401, (4, -3), L_CITY),
              cell(0x402, (4, -4), L_STABLES),
              cell(0x403, (-1, -2), L_CAMP),
              cell(0x404, (6, 7), L_FARM),
              cell(0x405, (0, 0)),
              cell(0x406, (1, 1), L_WHITERUN),
          ]) +
          world(W_CITY, 'WhiterunWorld', 'Whiterun', L_CITY, cell(0x410), [cell(0x411, (4, 0)), cell(0x412, (5, 0), L_CITY)]) +
          world(W_CAIRN, 'DLC01SoulCairn', 'Soul Cairn', L_CAIRN, cell(0x420), [cell(0x421, (0, 0))]) +
          world(W_PLAIN, 'TestPlainWorld', None, None, cell(0x430), [cell(0x431, (0, 0))])),
    rooms([cell(0x501, loc=L_CITY, name='The Bannered Mare', interior=True),
           cell(0x502, loc=L_FARM, edid='LoreiusCellar', interior=True),
           cell(0x503, name='Nowhere', interior=True)]),
])
LATER = plugin(['Skyrim.esm'], [group(b'LCTN', 0, [lctn(L_FARM, 'LoreiusFarmLocation', 'Loreius\u2019s Farm', L_WHITERUN)])])


def strings(rows):
    """A .STRINGS file of these numbered words."""
    body, table = b'', b''
    for n, words in rows:
        table += u32(n, len(body))
        body += z(words)
    return u32(len(rows), len(body)) + table + body


LOCALISED = plugin(['Skyrim.esm'], [group(b'LCTN', 0, [lctn(L_FARM, 'LoreiusFarmLocation', 7, L_PALE)])], flags=pt.LOCALISED)

tmp = tempfile.mkdtemp(prefix='place-table-')
try:
    for name, b in (('Skyrim.esm', MASTER), ('Later.esp', LATER), ('Words.esp', LOCALISED), ('Mute.esp', LOCALISED)):
        with open(os.path.join(tmp, name), 'wb') as f:
            f.write(b)
    os.mkdir(os.path.join(tmp, 'Strings'))
    with open(os.path.join(tmp, 'Strings', 'words_english.strings'), 'wb') as f:
        f.write(strings([(3, 'Not this'), (7, 'The Farm of Loreius')]))

    def load(*names):
        return [pt.wb.Plugin(os.path.join(tmp, n), n) for n in names]

    paid = set()

    def read(*names):
        plugins = load(*names)
        return pt.measure(plugins, pt.named(plugins, tmp), paid)

    def said(table, row):
        if row is None:
            return None
        return (table['names'][row[0]] if row[0] >= 0 else '', table['holds'][row[1]] if row[1] >= 0 else '')

    t, count = read('Skyrim.esm')
    tam = t['grounds']['3c:Skyrim.esm']
    sq = {k: said(t, v) for k, v in tam['squares'].items()}
    # 1
    yes('1a a square has its location\'s name and hold (%r)' % (sq.get('4,-3'),), sq.get('4,-3') == ('Whiterun', 'WhiterunHoldLocation'))
    yes('1b a farm nearer another hold\'s capital is in the hold its location is in', sq.get('6,7') == ('Loreius Farm', 'PaleHoldLocation'))
    yes('1c a location with no name of its own takes its parent\'s', sq.get('4,-4') == ('Whiterun', 'WhiterunHoldLocation'))
    yes('1d ground that is only the hold\'s has no name but the hold\'s', sq.get('1,1') == ('', 'WhiterunHoldLocation'))
    yes('1e a square with no location is not in the table', '0,0' not in sq and len(sq) == 5)
    # 2
    yes('2 a civil war camp names nothing and keeps its hold', sq.get('-1,-2') == ('', 'WhiterunHoldLocation'))
    # 3
    city, cairn, plain = (t['grounds']['%x:Skyrim.esm' % w] for w in (W_CITY, W_CAIRN, W_PLAIN))
    yes('3a Tamriel has no name of its own', tam['name'] == '' and tam['at'] is None)
    yes('3b a city\'s worldspace is the city throughout, and a square that says so again is not kept',
        city['name'] == 'Whiterun' and said(t, city['at']) == ('Whiterun', 'WhiterunHoldLocation') and city['squares'] == {})
    yes('3c a world in no hold has its name and none', cairn['name'] == 'Soul Cairn' and said(t, cairn['at']) == ('Soul Cairn', ''))
    yes('3d a world the game names nowhere is its editor id as words', plain['name'] == 'Test Plain World' and plain['at'] is None)
    # 4
    room = {k: said(t, v) for k, v in t['rooms'].items()}
    yes('4a a room has its own name and its location\'s hold', room.get('501:Skyrim.esm') == ('The Bannered Mare', 'WhiterunHoldLocation'))
    yes('4b a room with no name is its editor id as words', room.get('502:Skyrim.esm') == ('Loreius Cellar', 'PaleHoldLocation'))
    yes('4c a room with no location is in no hold', room.get('503:Skyrim.esm') == ('Nowhere', ''))
    yes('4d the counts leave the persistent cells out', count == {'squares': 10, 'squaresWithAPlace': 5, 'rooms': 3, 'roomsInAHold': 2})
    # 5
    t2, _ = read('Skyrim.esm', 'Later.esp')
    yes('5 a later plugin\'s name and parent win',
        said(t2, t2['grounds']['3c:Skyrim.esm']['squares']['6,7']) == ('Loreius\u2019s Farm', 'WhiterunHoldLocation'))
    # 6
    t3, _ = read('Skyrim.esm', 'Words.esp')
    yes('6a a localised name is read out of the strings file',
        said(t3, t3['grounds']['3c:Skyrim.esm']['squares']['6,7']) == ('The Farm of Loreius', 'PaleHoldLocation'))
    try:
        read('Skyrim.esm', 'Mute.esp')
        stopped = ''
    except SystemExit as e:
        stopped = str(e)
    yes('6b a localised plugin with no strings file stops the build, by name', 'Mute.esp' in stopped)
    # 7
    listed = pt.creation_records()
    paid = {('skyrim.esm', 0x503)}
    t4, count4 = read('Skyrim.esm')
    yes('7 a paid Creation Club room is left out, by the list of Update.esm\'s own (%d)' % len(listed),
        '503:Skyrim.esm' not in t4['rooms'] and count4['rooms'] == 2 and 'Nowhere' not in t4['names']
        and ('update.esm', 0x2F98) in listed)
    # 8
    yes('8 a room DATA.cellToHold puts in another hold is listed, and one it agrees on is not',
        len(pt.against(t, {'501:Skyrim.esm': 'WhiterunHoldLocation', '502:Skyrim.esm': 'RiftHoldLocation'})) == 1)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
