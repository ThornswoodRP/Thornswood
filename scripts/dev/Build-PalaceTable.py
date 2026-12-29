"""
Build-PalaceTable.py (#5969)

Says which buildings are a hold's palace, out of the plugins, and writes it
down: game\\data\\palaces.json and the gamemode's PALACE_BUILDING table
(game\\gamemode-tables, #5191).

WHY (#5969)

Patrick, 7 December 2026, on #5969: "make the palace exteriors and interiors
claimable by a steward only in the same manner as the City entrances and
exits". So the server has to know which buildings are a palace, and the
game's own records are the only answer that is not a guess.

WHERE A PALACE IS IN THE DATA, measured on 7 December over the load order
of game\\data\\last-plugin.json (106 plugins), read only on One:

  - Skyrim marks the seat of a hold's court with a location keyword,
    LocTypeStewardsDwelling, on seven locations: Dragonsreach, the Blue
    Palace, Mistveil Keep, the Palace of the Kings, Understone Keep,
    Falkreath's Jarl's Longhouse and Highmoon Hall.
  - The White Hall (Dawnstar) and Winterhold's Jarl's Longhouse carry no such
    keyword. Each is its hold's CWCapitalHQ, the location the civil war
    holds as the hold's seat, and nothing else in those holds is.
  - CWCapitalHQ alone is not a palace where a hold has a Steward's dwelling:
    in Haafingar it is on Castle Dour, the Legion's keep, while the court
    sits in the Blue Palace.
  - Raven Rock has none of either. Morvayn Manor, where its councilor lives,
    carries only LocTypeHouse. So Raven Rock has no palace in the data.

THE RULE. A hold's palace is each location in it (its PNAM chain reaches the
hold's location, as scripts\\dev\\Build-BuildingHolds.py reads holds) that
carries PALACE_KEYWORD; or, in a hold where none does, each that carries
SEAT_KEYWORD. Its buildings (game\\data\\doors.json, an interior a door leads
into) are:

  1. every building whose own location (the cell's XLCN) is the palace's or
     is inside it (PNAM): Dragonsreach and its Jarl's Quarters, the Palace
     of the Kings with its upstairs and cellar;
  2. every building whose doors all stand in the palace's buildings, again
     until none is added: a room entered only from inside the palace is the
     palace's too, whatever location it carries (the Pelagius Wing).

A HOLD'S JAIL IS NOT ITS PALACE (Patrick, 23 December 2026: the jail is a
third kind of Steward's claim). Skyrim's own Windhelm Barracks is entered only
from the Palace of the Kings, so rule 2 made it a palace room from the day the
collection dropped Capital Windhelm, which gave it a street door: the hold's
hall read "Windhelm Barracks" and the court's coffer went there. So the rooms
of the JAIL_BUILDING table (Build-JailTable.py, earlier in the chain) are left
out, and a room entered from one is not a room entered only from the palace.

A palace is no exterior: no square of ground carries a palace's location,
and a building is claimed from the door outside it, so the door in from the
city is the palace's outside.

THE CROSS-CHECK. Each palace building's hold in the BUILDING_HOLD table
(Build-BuildingHolds.py, from where its doors open) has to be its palace's
hold, or the build stops: the gamemode asks the Steward of the building's
hold. A hold with no palace has to be in NO_PALACE with why, and one there
that has a palace now stops the build too.

WHAT IT WRITES. game\\data\\palaces.json: the rule, the keywords, each hold's
palace locations and the keyword that chose them, each palace building with
its name and how it was found, and every plugin read with its size and
sha256. And the PALACE_BUILDING table: each palace building to its hold, in
the town keys the offices use. --check writes nothing and fails when either
is not what the plugins give now.

Usage:
    python scripts/dev/Build-PalaceTable.py --check
    python scripts/dev/Build-PalaceTable.py
"""

import argparse
import importlib.util
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))


def _module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# One plugin reader and one load order for every measurement Thornswood takes,
# the building holds' reading of locations and cells, and the town cells'
# reading of location keywords.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
tc = _module('build_town_cells', os.path.join(HERE, 'Build-TownCells.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

# The keyword Skyrim marks the seat of a hold's court with, and the one that
# stands in for it in a hold where no location carries it. See the block
# above for why CWCapitalHQ does not count where a Steward's dwelling is.
PALACE_KEYWORD = 'LocTypeStewardsDwelling'
SEAT_KEYWORD = 'CWCapitalHQ'

# A hold the plugins give no palace, and why. The build stops on any other.
NO_PALACE = {
    'ravenrock': 'No location in Solstheim carries %s or %s: Morvayn Manor, where Raven Rock\'s councilor lives, '
                 'is marked LocTypeHouse.' % (PALACE_KEYWORD, SEAT_KEYWORD),
}


def key_of(d):
    """A doors.json key, '165a3:Skyrim.esm', as the plugin reader keys it, or
    None for a site that is no record of a plugin (gate:whiterun-main, the
    town gates Build-DoorTable.py groups under one name)."""
    h, f = d.split(':', 1)
    try:
        return (f.lower(), int(h, 16))
    except ValueError:
        return None


def measure(plugins, doors, jails=()):
    """The palaces of the load order over doors.json's buildings: each
    building to its hold and how it was found, each hold's palace locations
    and the keyword that chose them, and the holds with none. jails is every
    building that is a hold's jail, and none of them is a palace's."""
    names = {pl.name.lower(): pl.name for pl in plugins}
    lctn, worlds, cells, _ = bh.read(plugins, set())
    kywd, kws = tc.keywords(plugins)

    def loc_name(k):
        v = lctn.get(k)
        return v['edid'] if v and v['edid'] else bh.desc(k, names)

    def chain(loc):
        """The location and every one it is inside, nearest first."""
        out, seen = [], set()
        while loc and loc not in seen and lctn.get(loc):
            seen.add(loc)
            out.append(loc)
            loc = lctn[loc]['parent']
        return out

    def hold_of(loc):
        for k in chain(loc):
            if lctn[k]['edid'] in bh.TOWN_OF_HOLD:
                return bh.TOWN_OF_HOLD[lctn[k]['edid']]
        return None

    marked = {PALACE_KEYWORD: {}, SEAT_KEYWORD: {}}
    for k, v in lctn.items():
        if not v:
            continue
        have = set(kywd.get(x) for x in kws.get(k, []))
        for word in marked:
            if word in have:
                h = hold_of(k)
                if h:
                    marked[word].setdefault(h, []).append(k)
    seats = {}
    for h in sorted(set(bh.TOWN_OF_HOLD.values())):
        word = PALACE_KEYWORD if marked[PALACE_KEYWORD].get(h) else SEAT_KEYWORD
        locs = marked[word].get(h)
        if locs:
            seats[h] = {'keyword': word, 'locations': sorted(locs, key=loc_name)}
    palace_of = {}
    for h, s in seats.items():
        for k in s['locations']:
            palace_of[k] = h

    buildings = doors['buildings']
    found = {}
    for b in sorted(buildings):
        k = key_of(b)
        c = cells.get(k) if k else None
        if not c or not c['interior'] or b in jails:
            continue
        for k in chain(c['loc']):
            if k in palace_of:
                found[b] = {'hold': palace_of[k], 'how': 'its location %s is %s or inside it'
                            % (loc_name(c['loc']), loc_name(k))}
                break
    # A room every door of which stands in the palace is the palace's.
    added = True
    while added:
        added = False
        for b in sorted(buildings):
            if b in found or b in jails or not buildings[b]:
                continue
            at = sorted(set(doors['doors'][d]['cell'] for d in buildings[b]))
            holds = set(found[c]['hold'] for c in at if c in found)
            if len(holds) == 1 and all(c in found for c in at):
                found[b] = {'hold': holds.pop(), 'how': 'entered only from %s' % ', '.join(at)}
                added = True
    seat_names = {h: {'keyword': s['keyword'], 'locations': [loc_name(k) for k in s['locations']]}
                  for h, s in seats.items()}
    return found, seat_names


def problems(found, seats, building_hold, no_palace=None):
    """What stops the build: a palace building whose hold the gamemode reads
    otherwise, a hold with no palace that NO_PALACE does not name, and one it
    names that has a palace."""
    no_palace = NO_PALACE if no_palace is None else no_palace
    out = []
    for b, row in sorted(found.items()):
        if building_hold.get(b) != row['hold']:
            out.append('%s is %s\'s palace, and the BUILDING_HOLD table gives it %s'
                       % (b, row['hold'], building_hold.get(b) or 'no hold'))
    for h in sorted(set(bh.TOWN_OF_HOLD.values())):
        if h not in seats and h not in no_palace:
            out.append('%s has no location carrying %s or %s, and NO_PALACE does not say why'
                       % (h, PALACE_KEYWORD, SEAT_KEYWORD))
        if h in seats and h in no_palace:
            out.append('%s has a palace now (%s), and NO_PALACE says it has none'
                       % (h, ', '.join(seats[h]['locations'])))
    return out


def table_value(found):
    """The PALACE_BUILDING table: each palace building to its hold."""
    return {b: found[b]['hold'] for b in sorted(found)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--doors', default=os.path.join(ROOT, 'game', 'data', 'doors.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'palaces.json'))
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

    with io.open(args.doors, encoding='utf-8-sig') as f:
        doors = json.load(f)
    building_hold = gamemode_tables.read('BUILDING_HOLD', args.tables)
    found, seats = measure(plugins, doors, gamemode_tables.read('JAIL_BUILDING', args.tables))

    print('')
    print('Each hold\'s palace, by %s on a location, or %s where no location in the hold carries it:'
          % (PALACE_KEYWORD, SEAT_KEYWORD))
    for h in sorted(set(bh.TOWN_OF_HOLD.values())):
        if h in seats:
            print('  %-11s %s (%s)' % (h, ', '.join(seats[h]['locations']), seats[h]['keyword']))
        else:
            print('  %-11s none: %s' % (h, NO_PALACE.get(h, 'not in NO_PALACE')))
    print('%d palace building(s):' % len(found))
    cell_names = doors.get('cells', {})
    for b, row in sorted(found.items(), key=lambda kv: (kv[1]['hold'], kv[0])):
        c = cell_names.get(b) or {}
        print('  %-11s %-26s %-36s %s' % (row['hold'], b, c.get('name') or c.get('edid') or '', row['how']))

    bad = problems(found, seats, building_hold)
    if bad:
        print('')
        for line in bad:
            print('STOP. ' + line)
        return 1

    payload = {
        'builtBy': 'scripts/dev/Build-PalaceTable.py',
        'issue': 5969,
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe; the buildings from game/data/doors.json'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('A hold\'s palace is each location in it carrying %s, or %s in a hold where none carries the first. '
                 'Its buildings are each whose own location is the palace\'s or inside it, and each whose doors all '
                 'stand in palace buildings; a hold\'s jail is none of them. Only the Steward of the hold claims one, as a city entrance (#5969).'
                 % (PALACE_KEYWORD, SEAT_KEYWORD)),
        'keywords': [PALACE_KEYWORD, SEAT_KEYWORD],
        'palaces': seats,
        'noPalace': {h: NO_PALACE[h] for h in sorted(NO_PALACE)},
        'buildings': {b: {'hold': row['hold'], 'name': (cell_names.get(b) or {}).get('name') or '',
                          'how': row['how']} for b, row in sorted(found.items())},
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    value = table_value(found)

    if args.check:
        old = ''
        if os.path.isfile(args.out):
            with io.open(args.out, encoding='utf-8') as f:
                old = f.read()
        bad = []
        if old != out_text:
            bad.append('game/data/palaces.json')
        if not gamemode_tables.is_current('PALACE_BUILDING', value, args.tables):
            bad.append('the PALACE_BUILDING table')
        print('')
        if bad:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(bad))
            return 1
        print('--check: palaces.json and the PALACE_BUILDING table are what the plugins give. Nothing was written.')
        return 0
    with io.open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(out_text)
    gamemode_tables.write('PALACE_BUILDING', value, args.tables)
    print('')
    print('wrote %s and the PALACE_BUILDING table, %d palace building(s)' % (args.out, len(found)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
