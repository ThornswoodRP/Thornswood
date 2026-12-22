"""
station-rules-cases.py

    python tests/station-rules-cases.py   (run by tests/test-9501-station-rules.js)

#9501. Testers walked into three of Thornswood's own stations: the alchemy
lab beside Skyrim's in Dawnstar's Mortar and Pestle and in Morthal's
Thaumaturgist's Hut stood out in the shop's floor, and Dawnstar's woodworking
bench stood on the boards people walk past Rustleif's forge. Neither builder
kept a station out of the way people walk: indoors the station builder had no
rule, and the bench builder lacked the road rule the station builder has had
since #8980. This holds both new rules over a made-up navmesh:

  W1  a bench sample on a triangle the navmesh marks as a preferred path
      (the roads and streets) is refused, and says so
  W2  the same spot off the road is clear
  W3  a bench whose wanted offset lies on the road stands at the clear spot
      nearest it, and says which offset it wanted and why it moved
  W4  a bench whose wanted offset is clear stands there and says nothing
      moved
  W5  a bench whose wanted offset is on the road and further from the forge
      than the search reaches is looked for round that offset, as
      Whiterun's, then 668 units out, had to be (#9902)
  W6  what is solid is read as far out as the search can put a bench
  W7  a bench whose only clear ground is by the forge, past the wanted
      offset's reach, stands there, as Falkreath's has to (#9902)
  W8  a spot clear only at a turn between the quarter turns is found, as
      Whiterun's nearest was not (#9902)
  L1  indoors a lab with navmesh behind its back is refused: its back is
      not against a wall
  L2  the same lab with the navmesh stopping behind it is clear
  L3  out of doors the wall rule asks nothing
  L4  a lab is tried every 15 degrees, so a room built at any angle to its
      anchor has a wall to give it, and every other kind in eight turns (#9902)
  L5  a cobweb is not in the way (#9902)
"""
import importlib.util
import math
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DEV = os.path.join(ROOT, 'scripts', 'dev')
sys.path.insert(0, DEV)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


wb = load('build_woodworking_benches', os.path.join(DEV, 'Build-WoodworkingBenches.py'))
st = load('build_station_sites', os.path.join(DEV, 'Build-StationSites.py'))

passed = failed = 0


def yes(what, cond, detail=''):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what + (('  (' + detail + ')') if detail else ''))


def square_mesh(x0, y0, x1, y1, z, step, preferred):
    """A flat navmesh of squares, each two triangles; preferred(cx, cy) says
       whether a square is a road."""
    verts, tris, index = [], [], {}

    def v(x, y):
        if (x, y) not in index:
            index[(x, y)] = len(verts) // 3
            verts.extend([x, y, z])
        return index[(x, y)]
    x = x0
    while x < x1:
        y = y0
        while y < y1:
            a, b, c, d = v(x, y), v(x + step, y), v(x + step, y + step), v(x, y + step)
            flag = st.PREFERRED if preferred(x + step / 2, y + step / 2) else 0
            tris.append((a, b, c, flag))
            tris.append((a, c, d, flag))
            y += step
        x += step
    return verts, tris


class FakeWorld(object):
    bases = {}

    def desc(self, k):
        return str(k)


# ------------------------------------------------------------- the bench --
forge = {'pos': [0.0, 0.0, 0.0], 'rot': [0.0, 0.0, 0.0], 'world': 'W', 'interior': False}
# A road runs north and south through x -300 to -100 of the forge.
verts, tris = square_mesh(-1400, -1400, 1400, 1400, 0.0, 50, lambda cx, cy: -300 <= cx <= -100)
site = wb.Site(FakeWorld(), forge, {}, {'nav': ('W', verts, tris)})

ok, z, lo, hi, why = site.check(-200.0, 300.0, 0.0)
yes('W1 a bench on the road is refused, and says why', not ok and 'preferred path' in why, why)
ok, z, lo, hi, why = site.check(300.0, 300.0, 0.0)
yes('W2 the same bench off the road is clear', ok, why)

got = wb.spot(site, forge, 0.0, {'offset': [-200, 300], 'turn': 0})
yes('W3 a bench wanted on the road stands at the nearest clear spot, and says why it moved',
    got[0] is not None and got[0] != [-200, 300] and 'preferred path' in got[-1]
    and site.check(got[2], got[3], got[4])[0], repr(got[:2]) + ' ' + str(got[-1]))
if got[0] is not None:
    yes('W3 it moved no further than it had to: within 200 units of the wanted offset',
        math.hypot(got[0][0] + 200, got[0][1] - 300) <= 200, repr(got[0]))
got = wb.spot(site, forge, 0.0, {'offset': [300, 300], 'turn': 0})
yes('W4 a bench wanted on clear ground stands there, with nothing moved',
    got[0] == [300, 300] and got[1] == 0 and got[-1] == '', repr(got[:2]))

# Whiterun's: every spot within the search's reach of the forge is road, and
# so is the wanted one, just beyond it. The ground past x -800 is clear.
verts, tris = square_mesh(-1400, -1400, 1400, 1400, 0.0, 50, lambda cx, cy: cx > -800)
site = wb.Site(FakeWorld(), forge, {}, {'nav': ('W', verts, tris)})
got = wb.spot(site, forge, 0.0, {'offset': [-668, -23], 'turn': 0})
yes('W5 a bench wanted on a road beyond the forge\'s 640 units stands at the clear spot nearest the one it wants',
    got[0] is not None and 'preferred path' in got[-1] and math.hypot(got[0][0] + 668, got[0][1] + 23) <= 300,
    repr(got[:2]))

yes('W6 what is solid and the navmesh are read as far as any site\'s search reaches',
    wb.AROUND >= max(math.hypot(*s['offset']) for s in wb.SITES.values()) + wb.SEARCH + wb.VOLUME)

# Falkreath's: the ground within the search's reach of the wanted spot is all
# road, and the yard on the other side of the forge is clear.
verts, tris = square_mesh(-1400, -1400, 1400, 1400, 0.0, 50, lambda cx, cy: cx < 250)
site = wb.Site(FakeWorld(), forge, {}, {'nav': ('W', verts, tris)})
got = wb.spot(site, forge, 0.0, {'offset': [-380, 80], 'turn': 0})
yes('W7 a bench with clear ground only on the forge\'s other side stands there, by the forge',
    got[0] is not None and math.hypot(got[0][0] + 380, got[0][1] - 80) > wb.SEARCH
    and math.hypot(*got[0]) <= wb.SEARCH, repr(got[:2]))

# Whiterun's nearest clear spot is clear at 255 degrees and at no quarter turn.
wants = {'offset': [-668, -23], 'turn': 315}
yes('W8 the search tries the wanted turn and every 15 degrees round from the forge\'s',
    {c[4] for c in wb.candidates(wants)} == set(range(0, 360, 15))
    and 37 in {c[4] for c in wb.candidates({'offset': [0, 0], 'turn': 37})})

# --------------------------------------------------------------- the lab --
lab = st.KINDS['lab']
ob = (-40.0, -10.0, 0.0, 40.0, 30.0, 90.0)


def lab_spot(wall_y, outdoors):
    """A room whose navmesh stops at y = wall_y."""
    vs, ts = square_mesh(-600, -600, 600, wall_y, 0.0, 25, lambda cx, cy: False)
    space = ('world', 'W') if outdoors else ('cell', 'C')
    ground = st.Ground({'nav': (space, vs, ts)}, space, 0.0, 0.0, 1200)
    return st.Spot(lab, ground, [], 0.0, None, outdoors)


got, why = lab_spot(400.0, False).check(0.0, 0.0, 0.0, ob)
yes('L1 indoors a lab out in the floor is refused: its back is not against a wall',
    got is None and 'wall' in why, why)
got, why = lab_spot(50.0, False).check(0.0, 0.0, 0.0, ob)
yes('L2 indoors a lab with the navmesh stopping behind its back is clear', got is not None, why)
got, why = lab_spot(400.0, True).check(0.0, 0.0, 0.0, ob)
yes('L3 out of doors the wall rule asks nothing', got is not None, why)
yes('L4 a lab is tried every 15 degrees indoors, and in eight turns outdoors as every other kind is',
    st.turns_of(lab, True) == tuple(range(0, 360, 15)) and st.turns_of(lab, False) == st.TURNS
    and all(st.turns_of(k, True) == st.TURNS for n, k in st.KINDS.items() if n != 'lab'))


class RoomWorld(FakeWorld):
    """A room with a crate and a cobweb hung in its corner."""
    BOX = (-20.0, -20.0, 0.0, 20.0, 20.0, 40.0)
    bases = {'crate': ('STAT', 'CrateSmall01', BOX, None, 'Skyrim.esm', 'Clutter' + chr(92) + 'CrateSmall01.nif'),
             'web': ('MSTT', 'FXcobwebDangle01', BOX, None, 'Skyrim.esm', 'Effects' + chr(92) + 'FXCobwebDangle01.nif')}


def placed(base):
    return {'space': ('cell', 'C'), 'flags': 0, 'pos': [0.0, 0.0, 0.0], 'rot': [0.0, 0.0, 0.0], 'scale': 1.0, 'base': base}


got = st.things_round(RoomWorld(), {'r1': placed('crate'), 'r2': placed('web')}, ('cell', 'C'), 0.0, 0.0, 500.0, set())
yes('L5 a crate is in the way and a cobweb is not', [t['edid'] for t in got] == ['CrateSmall01'], repr(got))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
