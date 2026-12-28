"""
Build-PlaceTable.py (#10246)

Says what the game calls each place and which hold it is in, out of the
plugins, and writes it down: game\\data\\places.json and the gamemode's PLACES
table (game\\gamemode-tables, #5191).

WHY (#10246)

Patrick, 23 December 2026: "the locations are always off and it says tamriel
when I am clearly in Whitrun maybe that will also help with the respawns so we
respawn in the right place". Nothing told the server which ground outdoors is
whose. So a place's name was its worldspace's editor id, "Tamriel" for the
whole mainland, and the hold a death outdoors answered to was a guess, the
hold whose capital is nearest. Measured on 23 December over this load order:

  - 994 squares of Tamriel's ground carry a location in a hold, and the
    nearest capital is another hold's for 214 of them. Rorikstead is Whiterun
    Hold's and was Hjaalmarch's, so a death there woke in Solitude; Loreius
    Farm and Anga's Mill are the Pale's and were Whiterun Hold's and
    Eastmarch's; Ivarstead is the Rift's and was Whiterun Hold's.
  - 326 rooms carry a location in a hold that DATA.cellToHold does not name:
    every Dawnguard and Hearthfire room and every room a mod adds.

WHERE THE ANSWER IS IN THE DATA (scripts\\dev\\Build-BuildingHolds.py measured
it, and its reader is the one used here):

  - A place outdoors is a square of a worldspace's ground, an exterior cell,
    4096 units a side. Its location is the cell's own XLCN, or its
    worldspace's when the cell has none (WhiterunWorld is WhiterunLocation
    throughout). A room's is its own XLCN.
  - A location is in the hold its chain of parents (PNAM) reaches.
  - The name is the location's own FULL, the words the game shows. One with
    no name of its own answers with the nearest parent's, up to the hold.
  - Most of the wild (10,192 of Tamriel's 11,186 squares) carries nothing. It
    is in the hold of the nearest square that does, which the gamemode works
    out from this table (groundOf in respawn-resolution.ts), and has no name
    but its hold's.

THE CIVIL WAR'S CAMPS NAME NOTHING. Skyrim marks sixteen odd squares with an
Imperial or a Stormcloak camp's location (LocTypeMilitaryCamp), whose tents
stand only while its civil war is fought. The war here ended fifty years ago,
so such a square is told by its hold alone.

PAID CREATION CLUB ROOMS ARE LEFT OUT. Update.esm carries a few rooms of the
paid Creation Club (records\\update-creation-club.json, #479), which nobody is
ever sent to, so the table does not name them.

WHAT IT WRITES. game\\data\\places.json: the rule, the counts and every plugin
read with its size and sha256. And the PLACES table:

  names    each name, once;
  holds    each hold's location record, by editor id, the keys DATA.holds uses;
  grounds  each worldspace: name, its own words, "" for Tamriel; at, the
           [name, hold] of a square that says nothing, or null; and squares,
           the ones with a location of their own, "x,y" to [name, hold];
  rooms    each interior cell to [name, hold].

A name and a hold are places in names and in holds, -1 for none. The build
stops when a room's location names another hold than DATA.cellToHold
(game\\data\\data.json) does. --check writes nothing and fails when either file
is not what the plugins give now.

Usage:
    python scripts/dev/Build-PlaceTable.py --check
    python scripts/dev/Build-PlaceTable.py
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
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bsa  # noqa: E402


def _module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# One plugin reader and one load order for every measurement Thornswood takes,
# the building holds' reading of the locations, worldspaces and cells, and the
# town cells' reading of the locations' keywords.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
tc = _module('build_town_cells', os.path.join(HERE, 'Build-TownCells.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

HOLDS = sorted(bh.TOWN_OF_HOLD)
TAMRIEL = ('skyrim.esm', 0x3C)
CAMP = 'LocTypeMilitaryCamp'
CREATION_LIST = os.path.join(ROOT, 'records', 'update-creation-club.json')
# A plugin whose header has this bit keeps its words in a strings file.
LOCALISED = 0x80


def words(b):
    """A name written in the plugin itself: UTF-8 where it is, else the
    Windows code page the older tools wrote."""
    raw = b.rstrip(b'\0')
    try:
        return raw.decode('utf-8').strip()
    except UnicodeDecodeError:
        return raw.decode('cp1252', 'replace').strip()


def named(plugins, data):
    """The winning FULL of every location, worldspace and cell, by key."""
    out = {}
    for pl in plugins:
        strings = None
        if struct.unpack_from('<I', pl.buf, 8)[0] & LOCALISED:
            strings = bsa.load_strings(data, pl.name)
            if not strings:
                raise SystemExit('STOP. %s keeps its names in a strings file, and none was found in %s.' % (pl.name, data))

        def visit(tag, p, size, flags, fid, world, cell, pl=pl, strings=strings):
            if tag not in (b'LCTN', b'WRLD', b'CELL'):
                return
            full = next((b for t, b in wb.subs(pl.body(p, size, flags)) if t == b'FULL'), None)
            if full is None:
                out.pop(pl.key(fid), None)
            elif strings is None:
                out[pl.key(fid)] = words(full)
            else:
                out[pl.key(fid)] = strings.get(struct.unpack_from('<I', full)[0], '').strip() if len(full) >= 4 else ''
        pl.walk(visit, tops={b'LCTN', b'WRLD', b'CELL'})
    return out


def creation_records():
    """The key of each of Update.esm's own Creation Club records."""
    with io.open(CREATION_LIST, encoding='utf-8') as f:
        return set(('update.esm', int(k, 16)) for k in json.load(f)['records'])


def spaced(edid):
    """An editor id as words, for a room the game gives no name."""
    out = ''
    for i, c in enumerate(edid):
        if i and 'A' <= c <= 'Z' and not 'A' <= edid[i - 1] <= 'Z':
            out += ' '
        out += c
    return out.strip()


def measure(plugins, full, paid):
    """The PLACES table, without the rooms in paid, and what was counted."""
    names = {pl.name.lower(): pl.name for pl in plugins}
    lctn, worlds, cells, _ = bh.read(plugins, set())
    kywd, kws = tc.keywords(plugins)
    said, at = [], {}

    def name_no(name):
        if not name:
            return -1
        if name not in at:
            at[name] = len(said)
            said.append(name)
        return at[name]

    def answer(loc):
        """[name, hold] of a location, as words and an editor id."""
        name, seen = '', set()
        while loc and loc not in seen:
            seen.add(loc)
            v = lctn.get(loc)
            if not v:
                break
            if v['edid'] in bh.TOWN_OF_HOLD:
                return name, v['edid']
            if not name and CAMP not in [kywd.get(x) for x in kws.get(loc, [])]:
                name = full.get(loc, '')
            loc = v['parent']
        return name, None

    def pair(name, hold):
        return [name_no(name), HOLDS.index(hold) if hold else -1]

    grounds, rooms = {}, {}
    count = {'squares': 0, 'squaresWithAPlace': 0, 'rooms': 0, 'roomsInAHold': 0}
    for w, v in sorted(worlds.items()):
        if not v:
            continue
        name, hold = answer(v['loc'])
        own = '' if w == TAMRIEL else (full.get(w) or name or spaced(v['edid']))
        grounds[bh.desc(w, names)] = {'name': own, 'at': pair(own, hold) if v['loc'] else None, 'squares': {}}
    for k, c in sorted(cells.items(), key=lambda kv: (kv[0], (kv[1] or {}).get('grid') or ())):
        if not c or k in paid:
            continue
        if c['interior']:
            name, hold = answer(c['loc'])
            # The room's own name first: "Volkihar Keep", not "Castle Volkihar".
            rooms[bh.desc(k, names)] = pair(full.get(k) or spaced(c['edid']) or name, hold)
            count['rooms'] += 1
            count['roomsInAHold'] += 1 if hold else 0
            continue
        if c['persistent'] or c['grid'] is None or not c['world']:
            continue
        g = grounds.get(bh.desc(c['world'], names))
        if g is None:
            continue
        count['squares'] += 1
        if not c['loc']:
            continue
        name, hold = answer(c['loc'])
        # A square that only says again what its worldspace says is not kept.
        row = pair(name or g['name'], hold)
        wv = worlds.get(c['world']) or {}
        if c['loc'] == wv.get('loc') or (row == [-1, -1]):
            continue
        g['squares']['%d,%d' % (c['grid'][0], c['grid'][1])] = row
        count['squaresWithAPlace'] += 1
    for g in grounds.values():
        g['squares'] = dict(sorted(g['squares'].items(), key=lambda kv: tuple(int(n) for n in kv[0].split(','))))
    table = {'names': said, 'holds': HOLDS, 'grounds': dict(sorted(grounds.items())), 'rooms': dict(sorted(rooms.items()))}
    return table, count


def against(table, cell_to_hold):
    """Every room the table and DATA.cellToHold put in two holds."""
    was = {k.lower(): v for k, v in cell_to_hold.items()}
    out = []
    for d, (name, hold) in table['rooms'].items():
        said = was.get(d.lower())
        if said and hold >= 0 and HOLDS[hold] != said:
            out.append('%s %s: cellToHold %s, its own location %s'
                       % (d, table['names'][name] if name >= 0 else '', said, HOLDS[hold]))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--holds', default=os.path.join(ROOT, 'game', 'data', 'data.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'places.json'))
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

    table, count = measure(plugins, named(plugins, args.data), creation_records())
    print('%(squares)d squares of ground, %(squaresWithAPlace)d with a place of their own; '
          '%(rooms)d rooms, %(roomsInAHold)d in a hold' % count)
    apart = against(table, json.load(io.open(args.holds, encoding='utf-8-sig')).get('cellToHold', {}))
    if apart:
        print('STOP. %d room(s) are in one hold by DATA.cellToHold and in another by their own location:' % len(apart))
        for line in apart[:20]:
            print('  ' + line)
        return 1

    payload = {
        'builtBy': 'scripts/dev/Build-PlaceTable.py',
        'issue': 10246,
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('A place\'s location is its cell\'s own XLCN, or outdoors its worldspace\'s when the cell has none. '
                 'Its name is the room\'s own, or outdoors the location\'s FULL (a parent\'s when it has none, and '
                 'none for a %s), and its hold the one its parents (PNAM) reach. Ground with no location is in the '
                 'hold of the nearest square that has one, which the gamemode works out. No room of '
                 'records/update-creation-club.json is in it.' % CAMP),
        'counts': count,
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    table_text = json.dumps(table, ensure_ascii=False, separators=(',', ':'))

    if args.check:
        old = io.open(args.out, encoding='utf-8').read() if os.path.isfile(args.out) else ''
        bad = []
        if old != out_text:
            bad.append('game/data/places.json')
        if not gamemode_tables.is_current('PLACES', table_text, args.tables):
            bad.append('the PLACES table')
        print('')
        if bad:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(bad))
            return 1
        print('--check: places.json and the PLACES table are what the plugins give. Nothing was written.')
        return 0
    io.open(args.out, 'w', encoding='utf-8', newline='\n').write(out_text)
    gamemode_tables.write('PLACES', table_text, args.tables)
    print('')
    print('wrote %s and the PLACES table' % args.out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
