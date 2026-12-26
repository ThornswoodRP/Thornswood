"""
Build-AttackTimings.py

Writes the attack timing table the engine paces a server NPC's swing by: for
every behaviour project in the game's animation data, each attack event, and
for each weapon a server NPC can hold, how long the swing runs and when its
blows land.

WHY (#8986, #9000, #9553). A server NPC swung again as soon as the engine's
weapon speed floor allowed (0.77 s for a bite) and its blow landed the moment
the swing started, so on the 13 Dec Main playtest a frostbite spider's three
seen bites were seven, and a Falmer's blows came faster than its swings. The
game plays each attack as a clip its race's behaviour graph picks, which runs
longer and strikes partway through (the spider's attackStart_Bite1 runs
1.17 s and strikes at 0.63 s). The engine (ThornswoodRP/skymp, AttackTimings)
starts the next swing only when the clip is over and lands each blow at its
hit frame, from this table. scripts/dev/attack_timings.py says how a swing is
read out of the graphs; List-AttackAnimations.py prints the same reading line
by line, and its box run on 22 Dec 2026 timed 397 swings in 44 projects.

WHAT IT READS. The archives in --data, of which Skyrim - Animations.bsa holds
the behaviour graphs and meshes\\animationdatasinglefile.txt (the box keeps it
in C:\\Thornswood-GameData since 21 Dec, scripts/mods/OnBox.ps1); and the
races of the load order (the five masters, then the plugins --plugins marks
active, last one wins), for which behaviour graph each sex uses (NAM3) and
which attacks the race has (ATKD, ATKE, or its ATKR race's).

WHAT IT WRITES.
  game/gamemode-tables/ATTACK_TIMINGS.json, the table the gamemode hands the
    engine (setAttackTimings): {project: {event: {hand: {length, hits,
    speed}}}}. A project is its file under meshes as a race names it, in
    lower case; a hand is one of the engine's (fists, sword, dagger, waraxe,
    mace, greatsword, battleaxe, bow, staff, crossbow) or "any" when every
    hand plays the event alike; speed "weapon" when the clips play at the
    weapon's speed (the seconds are then at speed 1), "clip" when at their
    own.
    An archer's shot is two more events, with a row for the bow and one for
    the crossbow where the graph draws them (#10192): the draw
    (bowAttackStart, crossbowAttackStart), as long as it takes to be drawn,
    its hit the moment the arrow is in the hand; and attackRelease, its hit
    the moment the arrow goes. An NPC whose graph has no such rows cannot
    shoot, and fights with its bow in its hands as before.
  game/data/attack-timings.json, the same with each row's clips, each event
    and hand with no swing and why, and for each race of the load order the
    attacks the engine could pick (as ActionListener's
    PickServerNpcAttackEvent picks them) that have no row, with why. The
    engine passes those over and picks among the timed ones (#10007): an
    attack the graph strikes no blow with is one the game never shows.

STOP, writing nothing, when no archive in --data holds the animation data
or a project's behaviour graphs: an empty table stops every server NPC. And
STOP, naming them, when an NPC the server keeps in the world (--population,
game/data/npc-population.json, which Build-NpcPopulation.py writes earlier
in the chain) is of a race that has attacks but whose behaviour graph for
that NPC's sex has none of them timed, or is not in the animation data at
all: the engine
would never swing for it, and a creature added later would stand in a fight
without anybody knowing. A race that times some weapons and not others is
listed, not stopped on: the game's own graph has no swing there either (a
draugr's graph has none with a dagger), and the engine logs each such
attack once the first time it is asked to swing it.

Usage:
    python scripts/dev/Build-AttackTimings.py --data <Data> --plugins <plugins.txt> [--check]
"""
import argparse
import importlib.util
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import attack_timings as at  # noqa: E402
import gamemode_tables  # noqa: E402
import own_plugins  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
TABLE = 'ATTACK_TIMINGS'

_spec = importlib.util.spec_from_file_location('door_table', os.path.join(HERE, 'Build-DoorTable.py'))
dt = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dt)

# RACE ATKD flags, as libespm's RACE::Data names them.
BASH, POWER, LEFT = 0x02, 0x04, 0x08
NOT_STANDARD = BASH | POWER
# The attack families a race names its attacks by, by the weapon in hand,
# as PickServerNpcAttackEvent takes them.
FAMILY = {'fists': 'h2h', 'sword': '1hm', 'dagger': '1hm', 'waraxe': '1hm', 'mace': '1hm',
          'greatsword': 'gs', 'battleaxe': '2hm'}
BASHES_WITH = {'bow', 'crossbow'}


def races(data, order):
    """{form id as <hex>:<plugin>: {'edid', 'from', 'graphs': [male, female],
    'attacks': [(event, flags)], 'attackRace': form id or None}} of every
    race in the load order, the last plugin's record winning."""
    out = {}
    for name in order:
        pl = dt.Plugin(own_plugins.plugin_path(data, name), name)
        for _tag, flags, fid, q, rs in top_groups(pl, (b'RACE',)):
            d = pl.desc(fid)
            if not d:
                continue
            row = {'edid': '', 'from': name, 'graphs': ['', ''], 'attacks': [], 'attackRace': None}
            graph = None
            for st, body in dt.subrecords(pl.data(q, rs, flags)):
                text = body.split(b'\0', 1)[0].decode('latin-1')
                if st == b'EDID':
                    row['edid'] = text
                # NAM3 opens the behaviour graphs: its MNAM, the male graph's
                # MODL, its FNAM and the female's, until NAM4. MNAM, FNAM and
                # MODL come earlier too (the skeletons, the body parts), as
                # libespm's RACE reads them.
                elif st == b'NAM3':
                    graph = 'opened'
                elif graph is not None and st == b'MNAM':
                    graph = 0
                elif graph is not None and st == b'FNAM':
                    graph = 1
                elif graph in (0, 1) and st == b'MODL' and not row['graphs'][graph]:
                    row['graphs'][graph] = text
                elif st == b'NAM4':
                    graph = None
                elif st == b'ATKD' and len(body) >= 16:
                    row['attacks'].append(['', struct.unpack_from('<I', body, 12)[0]])
                elif st == b'ATKE' and row['attacks'] and not row['attacks'][-1][0]:
                    row['attacks'][-1][0] = text
                elif st == b'ATKR' and len(body) >= 4:
                    row['attackRace'] = pl.desc(struct.unpack_from('<I', body, 0)[0])
            row['attacks'] = [(e, f) for e, f in row['attacks']]
            out[d] = row
    return out


def top_groups(pl, want):
    """Each record in the top groups named in want, as (tag, flags, fid,
    offset, size), as Build-CrimeTable.py reads them."""
    buf = pl.buf
    p = 24 + pl.header
    while p + 24 <= len(buf):
        size = struct.unpack_from('<I', buf, p + 4)[0]
        if buf[p:p + 4] != b'GRUP':
            break
        if buf[p + 8:p + 12] in want:
            q = p + 24
            while q + 24 <= p + size:
                tag = buf[q:q + 4]
                rs = struct.unpack_from('<I', buf, q + 4)[0]
                if tag == b'GRUP':
                    q += rs
                    continue
                flags, fid = struct.unpack_from('<II', buf, q + 8)
                yield tag, flags, fid, q, rs
                q += 24 + rs
        p += size


def picks(attacks, hand):
    """The events the engine swings with this hand, in turn: as
    ActionListener's PickServerNpcAttackEvent, the race's bashes that are not
    power bashes with a bow or a crossbow; otherwise attackStart (with fists
    AttackStartH2HRight) when the race has it as a standard attack, else its
    standard attacks of the weapon's family, else all its standard ones. A
    standard attack is neither a bash nor a power attack, and with a weapon,
    which a server NPC holds in its right hand, not a left one (a dual wield
    attack swings both); with fists every hand strikes. Rotating attacks are
    standard: the dwarven spider has no other (#10007)."""
    if hand in BASHES_WITH:
        return [e for e, f in attacks if e and f & BASH and not f & POWER]
    standard = [e for e, f in attacks if e and not f & NOT_STANDARD and
                (hand == 'fists' or not f & LEFT or 'dualwield' in e.lower())]
    preferred = 'attackstarth2hright' if hand == 'fists' else 'attackstart'
    for e in standard:
        if e.lower() == preferred:
            return [e]
    family = FAMILY.get(hand)
    of_family = [e for e in standard if family and family in e.lower()]
    return of_family or standard


def build(store, say):
    """(table, detail, problems) from the archives."""
    raw = store.read(at.SINGLEFILE)
    if raw is None:
        return None, None, ['%s is in no archive' % at.SINGLEFILE]
    table, detail, problems = {}, {}, []
    for name, info, where in at.find_projects(store, at.single_file(raw.decode('latin-1'))):
        if isinstance(where, str):
            problems.append('%s: %s' % (name, where))
            continue
        project = at.Project(name, where['folder'], store.read)
        top = project.behaviour(where['root']) if where['root'] else None
        if top is None:
            problems.append('%s: no root behaviour (%s)' % (name, '; '.join(project.problems) or 'its character names none'))
            continue
        events = at.attack_events(project, info['files'])
        timed_clips = at.clips_of(project, info)
        rows, untimed, clips = {}, {}, {}
        for key in sorted(events):
            by_hand = at.swings(project, top, events[key], timed_clips)
            timed, missing = at.event_rows(by_hand)
            if timed:
                rows[events[key]] = timed
                clips[events[key]] = {at.HANDS[h]: r['clips'] for h, r in by_hand.items() if not isinstance(r, str)}
            if missing:
                untimed[events[key]] = missing
        for event, by_hand in at.shots(project, top, timed_clips).items():
            timed = {h: t for h, t in by_hand.items() if not isinstance(t, str)}
            if timed:
                rows[event] = {h: at.row(t) for h, t in timed.items()}
                clips[event] = {h: t['clips'] for h, t in timed.items()}
            # A graph that draws no such weapon has no shot to time.
            missing = {h: t for h, t in by_hand.items() if isinstance(t, str) and not t.endswith(' among nothing')}
            if missing:
                untimed[event] = missing
        problems += ['%s: %s' % (name, p) for p in project.problems]
        say('%-34s %-48s %3d timed, %3d with a hand untimed' % (name, where['file'], len(rows), len(untimed)))
        if rows:
            table[where['file']] = rows
        detail[where['file']] = {'project': name, 'clips': clips, 'untimed': untimed}
    return table, detail, problems


def coverage(table, race_rows):
    """{race edid: [{graph, hand, event, why}]} of the attacks the engine
    would swing with no row in the table."""
    out = {}
    for d, r in sorted(race_rows.items(), key=lambda kv: kv[1]['edid'].lower()):
        attacks = r['attacks']
        if not attacks and r['attackRace'] in race_rows:
            attacks = race_rows[r['attackRace']]['attacks']
        gaps = []
        for graph in sorted({at.norm(g) for g in r['graphs'] if g}):
            events = {e.lower(): hands for e, hands in table.get(graph, {}).items()}
            for hand in at.HANDS.values():
                for event in picks(attacks, hand):
                    hands = events.get(event.lower())
                    if hands is not None and (hand in hands or 'any' in hands):
                        continue
                    why = ('no project %s in the animation data' % graph if graph not in table
                           else 'no swing of %s with %s' % (event, hand))
                    gaps.append({'graph': graph, 'hand': hand, 'event': event, 'why': why})
        if gaps:
            out[r['edid'] or d] = gaps
    return out


def graph_for(r, female):
    """The behaviour graph a race's NPC of that sex swings with, as the
    engine's ActorCombatValues::BehaviorGraph picks it: the female graph of
    RACE NAM3 for a female when the race names one, else the male graph."""
    male, fem = r['graphs']
    graph = fem if female and fem else male
    return at.norm(graph) if graph else ''


def standing(table, race_rows, kept):
    """{race edid (and sex when it is the female graph): why} of the races of
    kept NPCs that have attacks and whose graph for the kept NPCs' sex times
    none of them: the engine would never swing for those NPCs. kept is a set
    of (race form id, female). A race's graph for a sex no kept NPC has is not
    asked about: the gargoyle's and the chaurus hunter's female graph is
    another creature's, and no kept one is female."""
    by_id = {k.lower(): v for k, v in race_rows.items()}
    out = {}
    for race, female in sorted(kept):
        r = by_id.get(race.lower())
        if r is None:
            out[race] = 'no race %s in the load order' % race
            continue
        attacks = r['attacks']
        if not attacks and r['attackRace'] and r['attackRace'].lower() in by_id:
            attacks = by_id[r['attackRace'].lower()]['attacks']
        if not any(e for e, _f in attacks):
            continue
        name = (r['edid'] or race) + (' (female)' if female and r['graphs'][1] else '')
        graph = graph_for(r, female)
        if not graph:
            out[name] = 'it names no behaviour graph'
            continue
        if graph not in table:
            out[name] = 'its graph %s is not in the animation data' % graph
            continue
        events = {e.lower(): hands for e, hands in table[graph].items()}
        if not any(h in events.get(e.lower(), {}) or 'any' in events.get(e.lower(), {})
                   for h in at.HANDS.values() for e in picks(attacks, h)):
            out[name] = 'none of its attacks has a swing in %s' % graph
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--data', required=True, help='the Data folder, with the game archives and plugins in it')
    ap.add_argument('--plugins', required=True, help='plugins.txt of the load order')
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'attack-timings.json'))
    ap.add_argument('--tables', default=None, help='the folder of gamemode tables, game/gamemode-tables unless named')
    ap.add_argument('--population', default=os.path.join(ROOT, 'game', 'data', 'npc-population.json'),
                    help='the NPCs the server keeps, as Build-NpcPopulation.py writes them')
    ap.add_argument('--check', action='store_true', help='say what it found, write nothing')
    args = ap.parse_args()

    if not os.path.isdir(args.data) or not os.path.isfile(args.plugins):
        print('STOP. no load order here: %s, %s' % (args.data, args.plugins))
        return 1
    print('The archives')
    store = at.Archives(args.data, lambda archive, got: print('  %s: %s' % (archive, got)))
    print('')
    print('The projects')
    table, detail, problems = build(store, lambda line: print('  ' + line))
    if table is None or not table:
        print('STOP. no attack is timed: %s' % ('; '.join(problems) or 'no project has any'))
        return 1
    for p in problems:
        print('  NOT READ %s' % p)

    order = own_plugins.load_order(args.plugins)
    missing = [n for n in order if not os.path.isfile(own_plugins.plugin_path(args.data, n))]
    if missing:
        print('STOP. %d active plugin(s) are not in %s: %s' % (len(missing), args.data, ', '.join(missing[:6])))
        return 1
    race_rows = races(args.data, order)
    gaps = coverage(table, race_rows)
    print('')
    print('The races')
    print('  %d races in %d plugins; %d have an attack the engine would swing with no timing, so it does not:'
          % (len(race_rows), len(order), len(gaps)))
    for edid, rows in gaps.items():
        by_why = {}
        for g in rows:
            by_why.setdefault((g['event'], g['why'] if 'no project' in g['why'] else 'untimed'), []).append(g['hand'])
        print('    %-32s %s' % (edid, '; '.join('%s with %s%s' % (e, ','.join(h), '' if w == 'untimed' else ' (%s)' % w)
                                                  for (e, w), h in by_why.items())))

    if not os.path.isfile(args.population):
        print('STOP. no NPC population at %s: Build-NpcPopulation.py writes it earlier in the chain' % args.population)
        return 1
    with open(args.population, encoding='utf-8') as fh:
        npcs = [n for n in json.load(fh).get('npcs', []) if n.get('keep')]
    if any(not n.get('race') or 'female' not in n for n in npcs):
        print('STOP. %s names no race or sex for some kept NPCs: it was written before it recorded them' % args.population)
        return 1
    kept = {(n['race'], bool(n['female'])) for n in npcs}
    still = standing(table, race_rows, kept)
    print('')
    print('The kept NPCs')
    print('  %d races among the NPCs the server keeps' % len({r for r, _f in kept}))
    if still:
        print('STOP. %d race(s) of kept NPCs would never swing: %s' % (
            len(still), '; '.join('%s (%s)' % kv for kv in still.items())))
        return 1

    payload = {
        'builtBy': 'scripts/dev/Build-AttackTimings.py',
        'readFrom': own_plugins.load_order_name(order),
        'what': 'Each attack event of each behaviour project, as a server NPC swings it with each weapon: '
                'its length and its blows in seconds (at speed 1 when speed is weapon), the clips it plays, '
                'the hands with no swing and why, and the attacks of each race with no timing, which the '
                'engine passes over for its timed ones.',
        # As a path in the repository, so the file is the same on every
        # machine and every box run (the box builds in a folder of its own).
        'table': os.path.relpath(gamemode_tables.table_file(TABLE, args.tables), ROOT).replace(os.sep, '/'),
        'projects': detail,
        'notRead': problems,
        'racesUntimed': gaps,
    }
    if args.check:
        print('')
        print('--check: nothing written')
        return 0
    with open(args.out, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(payload, fh, indent=1, sort_keys=True)
        fh.write('\n')
    gamemode_tables.write(TABLE, table, args.tables)
    print('')
    print('Wrote %s and %s: %d projects, %d events' % (
        os.path.relpath(args.out, ROOT), os.path.relpath(gamemode_tables.table_file(TABLE, args.tables), ROOT),
        len(table), sum(len(v) for v in table.values())))
    return 0


if __name__ == '__main__':
    sys.exit(main())
