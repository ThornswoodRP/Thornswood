"""
Build-DungeonPlaces.py (#10371)

Says which rooms, gates and ground are a dungeon's, out of the plugins, and
writes it down: game\\data\\dungeon-places.json and the gamemode's
DUNGEON_PLACE table (game\\gamemode-tables, #5191).

WHY (#10371)

Patrick, 23 December 2026: "yeah the dungeons that are perment dungeons and
not claimable afterwards people should not be able to claim the property or
any sotrage inside". The claim asked the loot tier table (dungeon-tiers.json)
alone, which names the rooms a dungeon is offered at. A dungeon with no tier,
a second room of one, and every gate that stands in one could be claimed like
a house: over 150 rooms and as many gates (measured 24 December).

THE RULE

  A room is a dungeon's when

    1. records\\npc-habitats.json, what people wrote down by hand about one
       room, calls it a dungeon, a cave or a sewer (the Midden, whose location
       is the College's); or
    2. its own location (the cell's XLCN) carries a DUNGEON keyword; or
    3. the population's dungeonCells names it (Build-NpcPopulation.py, which
       walks the location's parents too).

  and it is not one, whatever 2 and 3 say, when its own location carries a
  HOME keyword: people live or trade there (the miner's house at Soljund's
  Sinkhole). A WORKING MINE, a location with LocTypeMine and no DUNGEON
  keyword, is not one on any of the three: the Kynesgrove and Karthwasten
  mines are workplaces, and are claimed like one. Northwind Mine is marked
  LocTypeDungeon, so it is a dungeon.

  A square of ground is a dungeon's when the nearest location in its chain (its
  own XLCN, else its world's, then each PNAM) that carries a DUNGEON, HOME or
  LocTypeMine keyword carries a DUNGEON one and no HOME one.

  A worldspace is a dungeon's when it has a square with a location, or one of
  its own, and every one of them answers dungeon: Labyrinthian's five worlds,
  Blackreach, Skuldafn. Its ground needs no squares then. In any other world
  the squares are listed one by one ("3c:Skyrim.esm 12,-5").

  A gate (a building of doors.json named after its own door) is a dungeon's
  when any door of it stands in a dungeon's room, world or square.

  AUTHORED names the worlds and rooms the game gives no keyword at all: the
  Dawnguard and Dragonborn places reached only on their quests. The build
  stops when one of them is gone or the game marks it now.

THE CROSS-CHECK. A city's palace or jail can be no dungeon place, since its
hold's Steward claims it: the build stops on one (PALACE_BUILDING,
JAIL_BUILDING).

WHAT IT WRITES. game\\data\\dungeon-places.json: the rule, each room, gate and
world with why, the squares by world, and every plugin read with its size and
sha256. And the DUNGEON_PLACE table: each of those names to 1. --check writes
nothing and fails when either is not what the plugins give now.

Usage:
    python scripts/dev/Build-DungeonPlaces.py --check
    python scripts/dev/Build-DungeonPlaces.py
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
# the building holds' reading of locations, worlds and cells, and the town
# cells' reading of location keywords.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
bh = _module('build_building_holds', os.path.join(HERE, 'Build-BuildingHolds.py'))
tc = _module('build_town_cells', os.path.join(HERE, 'Build-TownCells.py'))
gamemode_tables = _module('gamemode_tables', os.path.join(HERE, 'gamemode_tables.py'))

DUNGEON = {'LocTypeDungeon', 'LocTypeSewer', 'LocTypeAnimalDen', 'LocTypeDragonLair'}
HOME = {'LocTypeDwelling', 'LocTypeHouse', 'LocTypePlayerHouse', 'LocTypeSettlement', 'LocTypeCity', 'LocTypeTown',
        'LocTypeInn', 'LocTypeHabitation', 'LocTypeHabitationHasInn', 'LocTypeStore', 'LocTypeJail', 'LocTypeTemple',
        'LocTypeCastle', 'LocTypeGuild', 'LocTypeOrcStronghold', 'LocTypeFarm', 'LocTypeBarracks',
        'LocTypeStewardsDwelling', 'LocTypeCemetery', 'LocTypeLumberMill'}
MINE = 'LocTypeMine'
DUNGEON_HABITATS = {'dungeon', 'cave', 'sewer'}

# Worlds and rooms by editor id whose location the game marks with nothing.
AUTHORED = {
    'DLC01SoulCairn': 'The Soul Cairn, its undead and its keepers.',
    'DLC01Boneyard': 'The Soul Cairn\'s Boneyard.',
    'DLC01FalmerValley': 'The Forgotten Vale, held by Falmer.',
    'DLC1DarkfallPassageWorld': 'Darkfall Passage, held by Falmer, the way to the Forgotten Vale.',
    'DLC1AncestorsGladeWorld': 'Ancestor Glade, a cave of its own.',
    'DLC1ForebearsHoldout': 'Forebears\' Holdout, held by vampires.',
    'DLC2ApocryphaWorld': 'Apocrypha, the Black Books\' realm.',
}


def key_of(d):
    """A doors.json key, '165a3:Skyrim.esm', as the plugin reader keys it, or
    None for a site that is no record of a plugin (gate:whiterun-main)."""
    h, f = d.split(':', 1)
    try:
        return (f.lower(), int(h, 16))
    except ValueError:
        return None


def measure(plugins, doors, dungeon_cells, habitats, authored=None):
    """The dungeon places of the load order: rooms, gates and worlds, each
    with why, the squares of ground by world, and what stops the build."""
    authored = AUTHORED if authored is None else authored
    names = {pl.name.lower(): pl.name for pl in plugins}
    buildings = doors['buildings']
    gates = {b: ds for b, ds in buildings.items() if b in doors['doors']}
    lctn, worlds, cells, refs = bh.read(plugins, set(key_of(d) for ds in gates.values() for d in ds))
    kywd, kws = tc.keywords(plugins)
    bad = []

    def loc_name(k):
        return (lctn.get(k) or {}).get('edid') or bh.desc(k, names)

    def words(loc):
        return set(kywd.get(x) for x in kws.get(loc, []))

    def ground_answer(loc):
        """(True, the location that says so) when the chain says dungeon,
        (False, it) when it says otherwise, (None, None) when nothing does."""
        seen = set()
        while loc and loc not in seen and lctn.get(loc):
            seen.add(loc)
            have = words(loc)
            if have & (DUNGEON | HOME | {MINE}):
                return bool(have & DUNGEON) and not have & HOME, loc
            loc = lctn[loc]['parent']
        return None, None

    # ------------------------------------------------------------- the rooms
    by_hand = {key_of(p['form']): p for p in habitats['places'] if p['recordType'] == 'CELL'}
    population = set(key_of(d) for d in dungeon_cells)
    rooms, found_authored = {}, set()
    for k, c in cells.items():
        if not c or not c['interior']:
            continue
        have = words(c['loc'])
        why = ''
        if c['edid'] in authored:
            found_authored.add(c['edid'])
            why = 'AUTHORED: ' + authored[c['edid']]
            if have & DUNGEON:
                bad.append('%s is in AUTHORED, and the game marks its location a dungeon now' % c['edid'])
        elif MINE in have and not have & DUNGEON:
            continue
        elif k in by_hand and by_hand[k]['habitat'] in DUNGEON_HABITATS:
            why = 'records/npc-habitats.json calls it a %s' % by_hand[k]['habitat']
        elif have & HOME:
            continue
        elif have & DUNGEON:
            why = 'its location %s carries %s' % (loc_name(c['loc']), ', '.join(sorted(have & DUNGEON)))
        elif k in population:
            why = 'the population\'s dungeonCells names it'
        if why:
            rooms[bh.desc(k, names)] = {'name': c['edid'], 'why': why}

    # ------------------------------------------------- the worlds and squares
    said, ground = {}, {}
    for w, v in worlds.items():
        if v and v['loc']:
            said.setdefault(w, []).append(ground_answer(v['loc']))
    for k, c in cells.items():
        if not c or c['interior'] or c['persistent'] or c['grid'] is None or not worlds.get(c['world']):
            continue
        loc = c['loc'] or worlds[c['world']]['loc']
        if not loc:
            continue
        answer = ground_answer(loc)
        said.setdefault(c['world'], []).append(answer)
        if answer[0]:
            ground.setdefault(c['world'], set()).add('%d,%d' % tuple(c['grid']))
    whole, squares = {}, {}
    for w, v in worlds.items():
        if not v:
            continue
        name = bh.desc(w, names)
        answers = said.get(w, [])
        if v['edid'] in authored:
            found_authored.add(v['edid'])
            whole[name] = {'name': v['edid'], 'why': 'AUTHORED: ' + authored[v['edid']]}
            if answers and all(a[0] for a in answers):
                bad.append('%s is in AUTHORED, and the game marks all of its ground a dungeon now' % v['edid'])
        elif answers and all(a[0] for a in answers):
            whole[name] = {'name': v['edid'], 'why': 'every location in it is a dungeon\'s: %s'
                           % ', '.join(sorted(set(loc_name(a[1]) for a in answers)))}
        elif ground.get(w):
            squares[name] = sorted(ground[w])
    for edid in sorted(set(authored) - found_authored):
        bad.append('%s is in AUTHORED, and no world or room of the load order has that name' % edid)

    # ------------------------------------------------------------- the gates
    gate_rows = {}
    for b, ds in sorted(gates.items()):
        for d in ds:
            r = refs.get(key_of(d))
            if not r:
                bad.append('door %s of doors.json is in no plugin of this load order. '
                           'Run scripts\\dev\\Build-DoorTable.py first' % d)
                continue
            c = cells.get(r['cell']) if r['cell'] else None
            if c and c['interior']:
                place = bh.desc(r['cell'], names)
                inside = place in rooms
            else:
                w = r['world'] or (c['world'] if c else None)
                place = bh.desc(w, names) if w else ''
                inside = place in whole
                if not inside and r['pos'] and place in squares:
                    sq = '%d,%d' % (int(r['pos'][0] // bh.GRID), int(r['pos'][1] // bh.GRID))
                    inside = sq in squares[place]
                    place += ' ' + sq
            if inside:
                gate_rows[b] = {'why': 'its door %s stands in %s' % (d, place)}
                break
    return {'rooms': rooms, 'worlds': whole, 'gates': gate_rows, 'squares': squares}, bad


def stewards_too(found, palaces, jails):
    """What stops the build: a dungeon place that is a hold's palace or jail."""
    return ['%s is a dungeon place (%s), and its hold\'s Steward claims it as a %s' % (b, found['rooms'][b]['why'], what)
            for what, table in (('palace', palaces), ('jail', jails)) for b in sorted(table) if b in found['rooms']]


def table_value(found):
    """The DUNGEON_PLACE table: each room, gate, world and square to 1."""
    out = {name: 1 for part in ('rooms', 'worlds', 'gates') for name in found[part]}
    out.update({'%s %s' % (w, sq): 1 for w, sqs in found['squares'].items() for sq in sqs})
    return {k: out[k] for k in sorted(out)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--doors', default=os.path.join(ROOT, 'game', 'data', 'doors.json'))
    ap.add_argument('--population', default=os.path.join(ROOT, 'game', 'data', 'npc-population.json'))
    ap.add_argument('--habitats', default=os.path.join(ROOT, 'records', 'npc-habitats.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'dungeon-places.json'))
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

    found, bad = measure(plugins, read_json(args.doors), read_json(args.population)['dungeonCells'],
                         read_json(args.habitats))
    bad += stewards_too(found, gamemode_tables.read('PALACE_BUILDING', args.tables),
                        gamemode_tables.read('JAIL_BUILDING', args.tables))
    print('%d dungeon room(s), %d gate(s), %d world(s) whole and %d square(s) of others'
          % (len(found['rooms']), len(found['gates']), len(found['worlds']),
             sum(len(s) for s in found['squares'].values())))
    if bad:
        print('')
        for line in bad:
            print('STOP. ' + line)
        return 1

    payload = {
        'builtBy': 'scripts/dev/Build-DungeonPlaces.py',
        'issue': 10371,
        'readFrom': ('game/data/last-plugin.json loadOrder, then %s, last plugin wins; %s from game/content, '
                     '%s made in the Data folder from its recipe; the gates from game/data/doors.json, the rooms '
                     'the population keeps as a dungeon\'s from game/data/npc-population.json, and what people wrote '
                     'by hand from records/npc-habitats.json'
                     % (', '.join(wb.AFTER), ', '.join(wb.OURS), ', '.join(wb.AFTER))),
        'rule': ('Nobody claims one of these places, nor storage in it (#10371). A room is a dungeon\'s by hand, by a '
                 'dungeon keyword on its own location, or by the population\'s dungeonCells, unless people live there '
                 'or it is a working mine; a square of ground by the nearest location that says; a world when all of '
                 'its ground is; a gate when a door of it stands in any of them.'),
        'keywords': {'dungeon': sorted(DUNGEON), 'home': sorted(HOME), 'mine': MINE},
        'authored': AUTHORED,
        'rooms': found['rooms'],
        'worlds': found['worlds'],
        'gates': found['gates'],
        'squares': found['squares'],
        'builtAgainst': [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256} for pl in plugins],
    }
    out_text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    value = table_value(found)

    if args.check:
        old = ''
        if os.path.isfile(args.out):
            with io.open(args.out, encoding='utf-8') as f:
                old = f.read()
        differ = []
        if old != out_text:
            differ.append('game/data/dungeon-places.json')
        if not gamemode_tables.is_current('DUNGEON_PLACE', value, args.tables):
            differ.append('the DUNGEON_PLACE table')
        print('')
        if differ:
            print('--check: %s differ from what the plugins give now. Run this without --check.' % ' and '.join(differ))
            return 1
        print('--check: dungeon-places.json and the DUNGEON_PLACE table are what the plugins give. Nothing was written.')
        return 0
    with io.open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(out_text)
    gamemode_tables.write('DUNGEON_PLACE', value, args.tables)
    print('')
    print('wrote %s and the DUNGEON_PLACE table, %d name(s)' % (args.out, len(value)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
