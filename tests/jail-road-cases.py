"""
jail-road-cases.py

#5969. Anybody could claim and lock Falkreath Barracks, the only way into
Falkreath Jail, and shut the hold's guards out of their own cells.
scripts/dev/Build-JailTable.py now writes the road in to each jail
(roads_to, the JAIL_ROAD table): the buildings on the shortest ways from
open ground to the jail, door by door, which the hold's guards pass whatever
lock a claim put on them. This holds roads_to to door layouts shaped like
the ones measured on 7 December, without the game:

  1  a jail with a door of its own to open ground has no road (Dragonsreach
     Dungeon, Riften Jail, The Chill and the rest);
  2  a jail reached only through one building has that building (Falkreath
     Barracks, Dawnstar Barracks, Morthal's Guardhouse);
  3  a jail reached through two buildings, each a door from open ground, has
     both (Windhelm Barracks: the Palace of the Kings and the Palace
     Underworks), and a longer way round through other rooms is not road;
  4  a road two rooms deep has both rooms;
  5  a door with no teleport, or one whose other half is not placed, is no
     step, and a jail no door reaches from open ground has no road at all
     (None), which stops the builder;
  6  doors are steps either way round: a jail whose only pair is written
     from the inside still has its road;
  9  the hidden teleport from inside a jail to its crime faction's jail
     marker, out in the world's persistent cell, is no step either way
     round (#8966): counted as one, it gave every jail of the real load
     order its own way out, and the road came out empty.

    python tests/jail-road-cases.py

game/tests/test-5969-builder-cases.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_jail_table', os.path.join(ROOT, 'scripts', 'dev', 'Build-JailTable.py'))
jt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(jt)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


class Layout:
    """Cells and door pairs, as Build-JailTable.py reads them: each door its
    cell and the door its teleport leads to."""

    def __init__(self):
        self.cells = {}
        self.doors = {}
        self.n = 0

    def room(self, name):
        self.cells[name] = {'edid': name, 'name': name, 'interior': True}
        return name

    def ground(self, name):
        self.cells[name] = {'edid': name, 'name': name, 'interior': False}
        return name

    def pair(self, a, b, one_way=False):
        """A door in a and its other half in b."""
        self.n += 1
        da, db = 'd%da' % self.n, 'd%db' % self.n
        self.doors[da] = {'cell': a, 'to': db, 'lock': None, 'base': 'door'}
        self.doors[db] = {'cell': b, 'to': None if one_way else da, 'lock': None, 'base': 'door'}

    def road(self, jail, markers=()):
        return jt.roads_to(jail, self.doors, self.cells, markers)


# 1  a jail with its own door to open ground.
L = Layout()
town, jail, keep = L.ground('WhiterunWorld'), L.room('Dungeon'), L.room('Dragonsreach')
L.pair(town, jail)
L.pair(town, keep)
L.pair(keep, jail)
yes('1 a jail with a door of its own to open ground has no road: %s' % L.road(jail), L.road(jail) == [])

# 2  reached only through its barracks.
L = Layout()
town, jail, barracks = L.ground('Tamriel'), L.room('FalkreathJail'), L.room('FalkreathBarracks')
L.pair(town, barracks)
L.pair(town, barracks)
L.pair(barracks, jail)
yes('2 a jail reached only through its barracks has the barracks: %s' % L.road(jail), L.road(jail) == ['FalkreathBarracks'])

# 3  two ways in from open ground, and a longer one round through rooms.
L = Layout()
city = L.ground('WindhelmWorld')
jail, palace, works = L.room('WindhelmBarracks'), L.room('PalaceOfTheKings'), L.room('PalaceUnderworks')
cellar, sewer = L.room('PalaceCellar'), L.room('PlazaSewers')
L.pair(city, palace)
L.pair(city, works)
L.pair(palace, jail)
L.pair(works, jail)
L.pair(palace, cellar)
L.pair(cellar, works)
L.pair(city, sewer)
L.pair(sewer, works)
yes('3 two buildings each from open ground straight into the jail are both road, the rooms round about are not: %s'
    % L.road(jail), L.road(jail) == ['PalaceOfTheKings', 'PalaceUnderworks'])

# 4  two rooms deep.
L = Layout()
ground, jail, hall, stair = L.ground('Tamriel'), L.room('Jail'), L.room('Hall'), L.room('Stair')
L.pair(ground, hall)
L.pair(hall, stair)
L.pair(stair, jail)
yes('4 a road two rooms deep has both rooms: %s' % L.road(jail), L.road(jail) == ['Hall', 'Stair'])

# 5  no teleport, an unplaced other half, and no way at all.
L = Layout()
ground, jail, barracks = L.ground('Tamriel'), L.room('Jail'), L.room('Barracks')
L.pair(ground, barracks)
L.doors['cell-door'] = {'cell': jail, 'to': None, 'lock': None, 'base': 'door'}
L.doors['lost'] = {'cell': barracks, 'to': 'nowhere', 'lock': None, 'base': 'door'}
yes('5 a jail no door reaches from open ground has no road (None), so the builder stops', L.road(jail) is None)
L.pair(barracks, jail)
yes('5b and once a door pair joins it, its road is the barracks: %s' % L.road(jail), L.road(jail) == ['Barracks'])

# 6  a pair written from the inside only.
L = Layout()
ground, jail, guardhouse = L.ground('Tamriel'), L.room('MorthalJail'), L.room('Guardhouse')
L.pair(guardhouse, ground, one_way=True)
L.pair(jail, guardhouse, one_way=True)
yes('6 doors are steps either way round: %s' % L.road(jail), L.road(jail) == ['Guardhouse'])

# 9  the jail marker's hidden teleport (#8966). Every jail of the game has a
#    pair from inside it to its crime faction's jail marker, which stands in
#    the world's persistent cell, as measured in the box's build of 13
#    December (Falkreath Jail's 3ef07 to the marker 3ef17).
L = Layout()
world, jail, barracks = L.ground('TamrielPersistent'), L.room('FalkreathJail'), L.room('FalkreathBarracks')
town = L.ground('Falkreath')
L.pair(town, barracks)
L.pair(barracks, jail)
L.pair(jail, world)
marker = 'd%db' % L.n
yes('9 with the jail marker named, its hidden pair is no step and the road is the barracks: %s'
    % L.road(jail, {marker}), L.road(jail, {marker}) == ['FalkreathBarracks'])
yes('9b named by either half the same: %s' % L.road(jail, {'d%da' % L.n}),
    L.road(jail, {'d%da' % L.n}) == ['FalkreathBarracks'])
yes('9c and without it the marker would be a way out, the empty road of 13 December: %s' % L.road(jail),
    L.road(jail) == [])
with open(os.path.join(ROOT, 'scripts', 'dev', 'Build-JailTable.py'), encoding='utf-8') as f:
    src9 = f.read()
yes('9d the builder hands roads_to every crime faction\'s jail marker',
    "markers = {f['jail'] for f in factions.values() if f['jail']}" in src9 and
    'roads_to(jc, doors, cells, markers)' in src9)

# The builder writes the table and names it where the content build looks.
with open(os.path.join(ROOT, 'scripts', 'dev', 'Build-JailTable.py'), encoding='utf-8') as f:
    src = f.read()
with open(os.path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), encoding='utf-8') as f:
    chain = f.read()
yes('7 Build-JailTable.py writes JAIL_ROAD, and the content chain lists it as one of its writes',
    "('JAIL_ROAD'," in src and 'game/gamemode-tables/JAIL_ROAD.json' in chain)
yes('8 and stops on a jail its road does not reach', 'cannot be reached from open ground' in src)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
