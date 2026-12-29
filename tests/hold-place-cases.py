"""
hold-place-cases.py

#9586. Patrick, 27 December 2026: "only the hold's steward should be able to
claim Hold walls, entrances", "yeah so that means like gates and stuff too",
and of what is a hold's own that he "should be able to give any place to
someone else". scripts/dev/Build-HoldPlaces.py decides whose each gate is and
reads the hold's own buildings from records/hold-places.json. This holds its
rule to gates and doors made here, without the game:

  1  a gate between a walled city and Tamriel is the city's entrance, whichever
     side the door stands on;
  2  a town's own gate and a market stall's door are the hold's, a stockade
     gate only in a town;
  3  a gate nearer an entrance than any building is part of the walls;
  4  a gate goes with the nearest building within reach, less far inside a
     walled city, a step up counting twice, and with no dungeon that has no
     claim rule;
  5  what is left is the hold's in a town, a building's of its location outside
     one, and nobody's in the wild or with no hold;
  6  a building listed by hand is its kind's of its hold, or nobody's, and the
     build stops on a name, a hold or a kind that is not so, and on one that is
     a palace, a jail or a dungeon place already;
  7  the build stops when a walled city has no entrance, and on a gate that
     goes with no building;
  8  a gate listed by hand answers to the hold written there, and the build
     stops when it is no gate of the hold's own;
  9  records/hold-places.json lists each place once, each of a kind there is.

    python tests/hold-place-cases.py

game/tests/test-9586-builder-cases.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import io
import json
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_hold_places', os.path.join(ROOT, 'scripts', 'dev', 'Build-HoldPlaces.py'))
hp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hp)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


CITY, LAND = 'WhiterunWorld', 'Tamriel'


def door(ref, x, world=LAND, far=None, base='FenceGate01', loc=None, town=False, z=0):
    return {'ref': ref, 'world': world, 'far': far, 'pos': (x, 0, z), 'base': base, 'loc': loc, 'town': town}


def street(b, x, world=LAND, loc=None):
    return dict(door('street-' + b, x, world, loc=loc), b=b)


HOLDS = {'main': 'whiterun', 'house': 'whiterun', 'cave': 'whiterun', 'ruled': 'whiterun'}


def whose(gate, doors, dungeon=(), ruled=(), holds=None, more=None):
    gates = dict({'g': [gate]}, **(more or {}))
    return hp.decide(gates, doors, HOLDS if holds is None else holds, dungeon, ruled)['g'][0]


main = [door('out', 0, LAND, CITY), door('in', 0, CITY, LAND)]
house = [street('house', 1000)]

yes('1  a gate out of the city is an entrance', hp.decide({'main': main}, house, HOLDS)['main'][0] == 'entrance:whiterun')
yes('1  and so is one read from its inside leaf alone', hp.decide({'main': main[1:]}, [], HOLDS)['main'][0] == 'entrance:whiterun')
yes('1  one between two spots of the land is not', whose(door('g', 1100, LAND, LAND), house) == 'house')
yes('2  a town\'s gate by the name of its record is the hold\'s, beside a house too',
    whose(door('g', 1100, base='HelgenGate01'), house) == 'hold:whiterun')
yes('2  so is a market stall\'s door', whose(door('g', 1100, CITY, base='RTMarketStallDoor01'), [street('house', 1000, CITY)]) == 'hold:whiterun')
yes('2  a stockade gate is in a town, and not at a farm',
    whose(door('g', 1100, base='StockadeGate01', town=True), house) == 'hold:whiterun' and
    whose(door('g', 1100, base='StockadeGate01'), house) == 'house')
yes('3  a gate nearer the entrance than any house is the walls\'', whose(door('g', 300), house, more={'main': main}) == 'hold:whiterun')
yes('3  and one nearer the house is the house\'s', whose(door('g', 800), house, more={'main': main}) == 'house')
yes('4  within 2,500 units in the country it is the house\'s, and beyond that nobody\'s',
    whose(door('g', 3400), house) == 'house' and whose(door('g', 3600), house) == 'nobody')
yes('4  inside a walled city within 1,000, and beyond that the hold\'s',
    whose(door('g', 1900, CITY), [street('house', 1000, CITY)]) == 'house' and
    whose(door('g', 2100, CITY), [street('house', 1000, CITY)]) == 'hold:whiterun')
yes('4  a step up counts twice', whose(door('g', 1000, z=1300), house) == 'nobody' and whose(door('g', 1000, z=1200), house) == 'house')
yes('4  the nearest door has it', whose(door('g', 1100), house + [street('other', 1150)]) == 'other')
yes('4  a dungeon\'s door nearer than any house makes it no house\'s',
    whose(door('g', 1500), house + [street('cave', 1600)], dungeon=['cave']) == 'nobody')
yes('4  unless the dungeon has a claim rule', whose(door('g', 1500), house + [street('ruled', 1600)], dungeon=['ruled'], ruled=['ruled']) == 'ruled')
yes('5  a gate in a town by no house is the hold\'s', whose(door('g', 9000, town=True), house) == 'hold:whiterun')
yes('5  one in the location of a building is that building\'s, however far',
    whose(door('g', 9000, loc='keep'), house + [street('keep', 1100, loc='keep')]) == 'keep')
yes('5  and one with no hold is nobody\'s', whose(door('g', 9000, town=True), house, holds={}) == 'nobody')

NAMES, OF = {'t': 'Temple of Kynareth', 'x': 'Old Tomb'}, {'t': 'whiterun', 'x': 'raven-rock'}
row = {'id': 't', 'name': 'Temple of Kynareth', 'hold': 'whiterun', 'kind': 'temple'}
found, bad = hp.listed([row, {'id': 'x', 'name': 'Old Tomb', 'hold': 'raven-rock', 'kind': 'nobody'}], NAMES, OF, set())
yes('6  a temple is its hold\'s, and a tomb nobody\'s', not bad and found['t'][0] == 'temple:whiterun' and found['x'][0] == 'nobody')
for what, change, taken in [('name', {'name': 'Temple of Mara'}, set()), ('hold', {'hold': 'riften'}, set()), ('kind', {'kind': 'shop'}, set()),
                            ('palace, jail or dungeon place', {}, {'t'})]:
    yes('6  the build stops on a wrong %s' % what, len(hp.listed([dict(row, **change)], NAMES, OF, taken)[1]) == 1)

ENTRANCES = {h: ('entrance:' + h, '') for h in ('whiterun', 'solitude', 'riften', 'markarth', 'windhelm')}
yes('7  with an entrance to each walled city nothing stops it', not hp.problems(dict(ENTRANCES, g=('house', '')), {'house': []}))
yes('7  a walled city with none does', len(hp.problems({k: v for k, v in ENTRANCES.items() if k != 'windhelm'}, {})) == 1)
yes('7  and so does a gate that goes with no building', len(hp.problems(dict(ENTRANCES, g=('gone', '')), {'house': []})) == 1)

road = {'id': 'g', 'name': 'The gate on the road', 'hold': 'whiterun', 'kind': 'gate'}
far = [street('house', 20000)]
named = whose(door('g', 1000, base='HelgenGate01'), far, holds=dict({'house': 'dawnstar'}, **hp.gate_holds([road, row])))
yes('8  a gate listed by hand is its hold\'s, whatever hold the nearest building is in', named == 'hold:whiterun' and
    whose(door('g', 1000, base='HelgenGate01'), far, holds={'house': 'dawnstar'}) == 'hold:dawnstar')
yes('8  it is no building, and stops nothing while it is the hold\'s', hp.listed([road], NAMES, OF, set()) == ({}, []) and
    not hp.problems(dict(ENTRANCES, g=(named, '')), {}, hp.gate_holds([road])))
yes('8  the build stops when it is gone, or no gate of the hold\'s own any more',
    all(len(hp.problems(dict(ENTRANCES, **more), {'house': []}, hp.gate_holds([road]))) == 1 for more in ({}, {'g': ('house', '')})))

with io.open(os.path.join(ROOT, 'records', 'hold-places.json'), encoding='utf-8') as f:
    places = json.load(f)['places']
yes('9  the list by hand has each place once, of a kind there is (%d)' % len(places),
    len(places) == len(set(p['id'] for p in places)) and all(p['kind'] in hp.KINDS | {hp.GATE} and p['name'] and p['hold'] for p in places))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
