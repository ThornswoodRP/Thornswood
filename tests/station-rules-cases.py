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

#4672. The writing desk is Skyrim's writing chair, set at the study desk of
the same hall the way Skyrim sets one at its NobleDesk01:

  C1  the chair stands 9 units left of the study desk's origin and 89 in
      front of it, turned the desk's way, whichever way the desk faces
  C2  the study desk it sits at is not in its way, but any other station
      there is
  C3  something beside the chair, where the writer steps in, is refused,
      and says what it touches
  C4  the study desk takes a spot only where its writing chair is clear
      too: with a crate where the chair would stand but clear of where
      somebody stands to press the desk, the desk moves to a spot where the
      chair's own rule then finds it clear; without the chair rule it would
      have stood at the first spot

#6623. A tester found Riften's notice board across the walkway. The station
builder judges each board of property.ts's BOARD_SITES by the boards' own
measure (board_check): the board itself on no street, its front on walkable
ground, its back free to overhang the navmesh's edge, and its reader on
walkable ground with the street allowed. It finds the nearest clear spot:

  B1  a board standing across a street is not clear, and counts how much of
      it and of its reader stands on the street
  B2  its nearest clear spot is off the street, clear by the same measure,
      and no further than the street makes it
  B3  a board off the street is clear where it stands, with nothing to move
  B4  the boards are read out of property.ts with their facings, the same
      towns the stations keep clear of, Riften's where #6623 moved it
  B5  a board at the street's edge, its reader standing in the street, is
      clear: a reader stops in the street to read it
  B6  a board whose back overhangs the navmesh's edge is clear, and one whose
      front, where its reader meets it, is off the navmesh is not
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


def forge_yard(*strips):
    """The yard and its north-south roads are flat. Two triangles per strip
    cover the same ground as the old 50-unit squares. Keep the strips in
    west-to-east order: a point on a shared edge meets the west strip first,
    as it did on the grid. Site.ground checks every triangle at each turn."""
    verts = [-1400, -1400, 0.0, -1400, 1400, 0.0]
    tris = []
    for right, road in strips:
        i = len(verts) // 3 - 2
        verts.extend([right, -1400, 0.0, right, 1400, 0.0])
        flag = wb.PREFERRED if road else 0
        tris.extend([(i, i + 2, i + 3, flag), (i, i + 3, i + 1, flag)])
    return wb.Site(FakeWorld(), forge, {}, {'nav': ('W', verts, tris)})


# ------------------------------------------------------------- the bench --
forge = {'pos': [0.0, 0.0, 0.0], 'rot': [0.0, 0.0, 0.0], 'world': 'W', 'interior': False}
# A road runs north and south through x -300 to -100 of the forge.
site = forge_yard((-300, False), (-100, True), (1400, False))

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
site = forge_yard((-800, False), (1400, True))
got = wb.spot(site, forge, 0.0, {'offset': [-668, -23], 'turn': 0})
yes('W5 a bench wanted on a road beyond the forge\'s 640 units stands at the clear spot nearest the one it wants',
    got[0] is not None and 'preferred path' in got[-1] and math.hypot(got[0][0] + 668, got[0][1] + 23) <= 300,
    repr(got[:2]))

yes('W6 what is solid and the navmesh are read as far as any site\'s search reaches',
    wb.AROUND >= max(math.hypot(*s['offset']) for s in wb.SITES.values()) + wb.SEARCH + wb.VOLUME)

# Falkreath's: the ground within the search's reach of the wanted spot is all
# road, and the yard on the other side of the forge is clear.
site = forge_yard((250, True), (1400, False))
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

# ------------------------------------------------------ the writing chair --
class FakeScan(object):
    def __init__(self, navms):
        self.navms = navms
        self.refs = {}
        self.cellinfo = {}


class FakeGate(object):
    def judge(self, tag, key):
        return True, 'the content plugin carries it'


write = st.KINDS['write']
chair_ob = (-62.0, -20.0, 0.0, 62.0, 64.0, 98.0)
hall = ('cell', 'C')
vs, ts = square_mesh(-800, -800, 800, 800, 0.0, 25, lambda cx, cy: False)


def box_thing(name, x0, y0, x1, y1):
    return st.thing(name, name, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], -40.0, 300.0, True)


# The study desk as the run records it once placed at the origin facing +y:
# its outline is its bounds and the place somebody stands at its front.
DESK = box_thing('the study desk', -60.0, -110.0, 60.0, 12.0)


def chair_at(desk_x, desk_y, desk_a, stuff):
    desk = {'pos': (desk_x, desk_y, 0.0), 'rot': (0.0, 0.0, desk_a), 'space': hall, 'thing': DESK}
    taken = {hall: [DESK] + list(stuff)}
    return st.search({'kind': 'write'}, write, desk, FakeWorld(), FakeScan({'nav': (hall, vs, ts)}), FakeGate(),
                     {}, {}, st.taken_but(taken, desk), chair_ob, set())


ok = True
for dx, dy, a in ((0.0, 0.0, 0.0), (100.0, -50.0, math.pi / 2), (-30.0, 60.0, 2.5)):
    got = chair_at(dx, dy, a, [])
    if isinstance(got, str):
        ok = False
        detail = got
        break
    ex, ey = wb.turn_xy(-9, -89, a)
    if abs(got[0] - (dx + ex)) > 0.01 or abs(got[1] - (dy + ey)) > 0.01 or abs(got[3] - a) > 1e-9:
        ok = False
        detail = repr(got[:4])
        break
else:
    detail = ''
yes('C1 the chair stands 9 left and 89 in front of the study desk, turned its way', ok, detail)

got = chair_at(0.0, 0.0, 0.0, [])
yes('C2 the study desk it sits at is not in its way', not isinstance(got, str), str(got))
desk = {'pos': (0.0, 0.0, 0.0), 'rot': (0.0, 0.0, 0.0), 'space': hall, 'thing': DESK}
got = st.search({'kind': 'write'}, write, desk, FakeWorld(), FakeScan({'nav': (hall, vs, ts)}), FakeGate(),
                {}, {}, {hall: [DESK]}, chair_ob, set())
yes('C2 counted, that desk would be: it is left out only because the chair is set at it',
    isinstance(got, str) and 'touches' in got, str(got))
other = box_thing('another station', -80.0, -160.0, 80.0, -100.0)
got = chair_at(0.0, 0.0, 0.0, [other])
yes('C2 another station where the writer sits is in its way', isinstance(got, str) and 'touches' in got, str(got))

shelf = box_thing('a bookshelf', 40.0, -130.0, 90.0, -70.0)
got = chair_at(0.0, 0.0, 0.0, [shelf])
yes('C3 a bookshelf beside the chair, where the writer steps in, is refused and named',
    isinstance(got, str) and 'touches' in got, str(got))

study = dict(st.KINDS['study'], reach=96)
study_ob = (-60.0, -49.0, 0.0, 60.0, 12.0, 80.0)
anchor = {'pos': (0.0, 0.0, 0.0), 'rot': (0.0, 0.0, 0.0), 'space': hall}
crate = box_thing('a crate', 40.0, -130.0, 70.0, -100.0)


def desk_at(kind, stuff):
    return st.search({'kind': 'study'}, kind, anchor, FakeWorld(), FakeScan({'nav': (hall, vs, ts)}), FakeGate(),
                     {}, {}, {hall: list(stuff)}, study_ob, set(), chair_ob)


got = desk_at(dict(study, chair=None), [crate])
yes('C4 without the chair rule the desk would stand at the first spot, the crate in its chair\'s way',
    not isinstance(got, str) and got[8:11] == (0, 0, 0) and isinstance(chair_at(0.0, 0.0, 0.0, [crate]), str),
    str(got[8:11]) if not isinstance(got, str) else got)
got = desk_at(study, [crate])
ok = not isinstance(got, str) and got[8:11] != (0, 0, 0)
if ok:
    chair = chair_at(got[0], got[1], got[3], [crate])
    ok = not isinstance(chair, str)
    detail = 'desk at offset %s, chair %s' % (got[8:11], 'clear' if ok else chair)
else:
    detail = str(got)
yes('C4 with it the desk moves to where its chair is clear by the chair\'s own rule', ok, detail)
# ------------------------------------------------------------ the boards --
# A street runs east and west through y -100 to 100; the board's reader
# stands 80 to 140 units in front of it, on its +y side once it is turned.
board_ob = (-168.0, -71.0, 0.0, 140.0, 71.0, 246.0)
bvs, bts = square_mesh(-1400, -1400, 1400, 1400, 0.0, 25, lambda cx, cy: -100 <= cy <= 100)
bspace = ('world', 'W')
bground = st.Ground({'nav': (bspace, bvs, bts)}, bspace, 0.0, 0.0, 1600)
row = st.judge_board('town', 'W', [0.0, 0.0, 0.0], 180.0, board_ob, bground, [], None)
yes('B1 a board across a street is not clear, and counts its samples on the street',
    not row['clear'] and 'preferred path' in row['asItStands'] and row['boardOnStreet'][0] > 0
    and row['readerOnStreet'][0] > 0, repr({k: row[k] for k in ('asItStands', 'boardOnStreet', 'readerOnStreet')}))
nc = row.get('nearestClear')
ok = bool(nc)
if nc:
    spot = st.Spot(st.BOARD, bground, [], 0.0, None, True)
    got, why, _ = st.board_check(spot, nc['pos'][0], nc['pos'][1], math.radians(nc['facing'] + 180.0), board_ob)
    on, off, n = st.street_share(bground, nc['pos'][0], nc['pos'][1], math.radians(nc['facing'] + 180.0), 0.0,
                                 (board_ob[0], board_ob[1], board_ob[3], board_ob[4]))
    ok = got is not None and on == 0 and nc['fromSpot'] <= 100 + 175 + 2 * st.BOARD['step']
    why = '%s, %d away, %d of %d of it on the street' % (why, nc['fromSpot'], on, n)
else:
    why = 'no clear spot'
yes('B2 its nearest clear spot is off the street, clear, and no further than the street makes it', ok, why)
row = st.judge_board('town', 'W', [0.0, 600.0, 0.0], 0.0, board_ob, bground, [], None)
yes('B3 a board off the street is clear where it stands', row['clear'] and 'nearestClear' not in row
    and row['boardOnStreet'][0] == 0, repr(row))
gm = st.gamemode_source.built(st.gamemode_source.SOURCE)
sites, kept = st.board_sites_from(gm), st.boards_from(gm)
yes('B4 the boards are read out of property.ts with their facings, the same towns the stations keep clear of',
    len(sites) >= 9 and set(sites) == set(kept) and all(len(p) == 3 for _, p, _ in sites.values())
    and sites['riften'][1] == [174623.5, -94305.0, 11133.8] and sites['riften'][2] == 38.0, repr(sorted(sites)))


def toward_street(y):
    """The facing whose reader, in front of a board at y south of the street,
    stands toward the street (north)."""
    for f in (0.0, 180.0):
        dx, dy = st.wb.turn_xy(0.0, 110.0, math.radians(f + 180.0))
        if dy > 0:
            return f
    return None


f = toward_street(-200.0)
row = st.judge_board('town', 'W', [0.0, -100.0 - 71.0 - 20.0, 0.0], f, board_ob, bground, [], None)
yes('B5 a board at the street\'s edge, its reader standing in the street, is clear',
    f is not None and row['clear'] and row['boardOnStreet'][0] == 0 and row['readerOnStreet'][0] > 0,
    repr({k: row.get(k) for k in ('asItStands', 'boardOnStreet', 'readerOnStreet')}))
# A verge with no navmesh south of y -300: the board backs onto it, or faces it.
evs, ets = square_mesh(-1400, -300, 1400, 1400, 0.0, 25, lambda cx, cy: -100 <= cy <= 100)
eground = st.Ground({'nav': (bspace, evs, ets)}, bspace, 0.0, 0.0, 1600)
espot = st.Spot(st.BOARD, eground, [], 0.0, None, True)
f = toward_street(-300.0)
a = math.radians(f + 180.0)
back, why_b, _ = st.board_check(espot, 0.0, -300.0 + 40.0, a, board_ob)
on, off, n = st.street_share(eground, 0.0, -300.0 + 40.0, a, 0.0, (board_ob[0], board_ob[1], board_ob[3], board_ob[4]))
front, why_f, _ = st.board_check(espot, 0.0, -300.0 - 40.0, a + math.pi, board_ob)
yes('B6 a board whose back overhangs the navmesh\'s edge is clear, and one whose front is off it is not',
    back is not None and off > 0 and front is None and 'front' in why_f, '%s (%d of %d off); %s' % (why_b, off, n, why_f))

# #10628. Compare every position with a small exhaustive sort, including
# the 60-unit tie between a straight offset and a turn at the anchor.
for reach, step, indoors in [(64, 4, True), (17, 8, False), (60, 12, False)]:
    spec = {'reach': reach, 'step': step, 'wall': 24}
    turns = st.turns_of(spec, indoors)
    steps = range(-reach, reach + 1, step)
    expected = sorted((math.hypot(dx, dy) + (st.TURN_COST if t else 0), t, dx, dy)
                      for t in turns for dx in steps for dy in steps if math.hypot(dx, dy) <= reach)
    yes('S1 candidate order, reach %d, step %d, %d turns' % (reach, step, len(turns)),
        list(st.station_tries(spec, indoors)) == expected)
yes('S2 a fixed offset is tried once even when outside the grid',
    list(st.station_tries({'reach': 0, 'step': 8, 'at': (-9, -89)}, True)) == [(0.0, 0, -9, -89)])

# A candidate with no ground can still touch something first. If every
# candidate fails, the recorded reasons must include all those touches.
blocked = st.thing('block', 'cabinet', wb.rect(0, 0, 0, (-250, -250, 250, 250)), -100, 200, True)
spec = {'reach': 8, 'step': 4, 'user': (-10, -25, 10, -5), 'flat': 8}
anchor = {'pos': (0, 0, 0), 'rot': (0, 0, 0), 'space': hall}
answer = st.search({'kind': 'test'}, spec, anchor, FakeWorld(), FakeScan({}), FakeGate(),
                   {}, {}, {hall: [blocked]}, ob, set())
yes('S3 an exhausted search records the first refusal at every position',
    answer == 'no clear spot within 8 units (104 touches cabinet)', answer)

# The exact comparison is (highest - lowest) > flat. Subtracting flat
# from the highest first rounds differently at this boundary.
class EdgeFloor:
    def at(self, x, y, z):
        return -0.3 if x <= 0 else 7.7

    def under(self, x, y, z):
        return self.at(x, y, z), False


edge = st.Spot({'flat': 8.0, 'user': (-4, -8, 4, 0)}, EdgeFloor(), [], 0, None, False)
edge_ob = (-6, -6, 0, 6, 6, 4)
yes('S4 the exact slope limit survives the early floor check',
    edge.check(0, 0, 0, edge_ob)[0] and edge.floor_possible(0, 0, 0, edge_ob))

# For answers from parallel workers a previous station may obstruct
# the user, change a refusal, or only change the nearest named thing.
def earlier_station(x):
    return st.thing('earlier', 'station', wb.rect(x, 0, 0, (-3, -3, 3, 3)), -40, 300, True)


winner = (0, 0, 0, 0, 0, 0, 200)
yes('S5 a far station cannot change the result, a nearby one can change a refusal',
    st.independent(spec, anchor, edge_ob, [earlier_station(400)], winner)
    and not st.independent(spec, anchor, edge_ob, [earlier_station(20)], 'no room'))
yes('S6 include a distant station when it could be the new nearest neighbour',
    st.independent(spec, anchor, edge_ob, [earlier_station(140)], 'no room')
    and not st.independent(spec, anchor, edge_ob, [earlier_station(140)], winner))
yes('S7 the place for a user counts even outside the station footprint',
    not st.independent(dict(spec, user=(-125, -10, 125, 0)), anchor, edge_ob, [earlier_station(115)], 'no room'))
yes('S8 paired furniture rechecks earlier stations in its cell',
    not st.independent(dict(spec, chair='write'), anchor, edge_ob, [earlier_station(400)], winner))

# A worker sees no prior stations. The footprint and the nearest object
# are both clear, but a previous station 299 units away rules out its spot.
close = dict(earlier_station(299), at=(299, 0))
yes('S9 a previous station can rule out the winner by centre distance alone',
    not st.independent(spec, anchor, edge_ob, [close], winner))

# With reach 8 only (8, 0) enters the 300-unit circle around (307, 0).
# Even without a floor, that changes the recorded reason for every turn.
def empty_room(prior):
    return st.search({'kind': 'test'}, spec, anchor, FakeWorld(), FakeScan({}), FakeGate(),
                     {}, {}, {hall: prior}, edge_ob, set())


empty = empty_room([])
inside = dict(earlier_station(307), at=(307, 0))
boundary = dict(earlier_station(308), at=(308, 0))
outside = dict(earlier_station(309), at=(309, 0))
yes('S10 a rejected offset changes the report even when the anchor clears the earlier station',
    '8 within 300 units of another station' in empty_room([inside])
    and not st.independent(spec, anchor, edge_ob, [inside], empty))
yes('S11 a spot exactly 300 units from the previous station keeps its original result',
    empty_room([boundary]) == empty)
yes('S12 beyond the search radius and the spacing rule the worker result still applies',
    empty_room([outside]) == empty and st.independent(spec, anchor, edge_ob, [outside], empty))

# Adding a station by the anchor cannot make a previously refused
# position win. A winner reports only the final position and its neighbour.
wide = dict(spec, reach=900)
far_winner = (850, 0, 0, 0, 0, 0, 120)
by_anchor = dict(earlier_station(10), at=(10, 0))
yes('S13 a station by the anchor leaves the far winner alone but can change a failed search',
    st.independent(wide, anchor, edge_ob, [by_anchor], far_winner)
    and not st.independent(wide, anchor, edge_ob, [by_anchor], empty))
yes('S14 previous stations are checked around the actual winner for spacing and nearest distance',
    not st.independent(wide, anchor, edge_ob, [dict(earlier_station(1149), at=(1149, 0))], far_winner)
    and not st.independent(wide, anchor, edge_ob, [earlier_station(959)], far_winner))

# Reuse a rotated outline across both sides of a negative grid edge.
# Neighbour order has to agree with an uncached search, even on a tie.
overlap = [earlier_station(-256), dict(earlier_station(-255), edid='second'), earlier_station(258)]
cached = st.Spot(spec, EdgeFloor(), overlap, 0, None, False)
matches = True
for a in (0.0, math.radians(37), -math.pi / 2):
    for x in (-259.5, -255.0, -250.75, 0.0, 255.5, -257.0):
        for shape in (edge_ob, (-4, -5, 0, 5, 8, 4)):
            parts = [wb.rect(x, 0, a, box) for box in cached.boxes(shape)]
            bounds = [st.box_of(part) for part in parts]
            expected = cached.touching(overlap, parts, bounds, -40, 120)
            result, why = cached.check(x, 0, a, shape)
            matches = matches and (why if why.startswith('touches') else None) == expected
            matches = matches and cached.near(bounds) == [overlap[i] for i in cached.ids(bounds)]
yes('S15 moving and turning both footprints preserves the first collision at grid edges', matches)

# Even a shared rejection at one outdoor centre counts once per turn.
yard = FakeWorld()
yard.cells = {}
outside_anchor = dict(anchor, space=('world', 'unmapped'))
without_cell = st.search({'kind': 'test'}, spec, outside_anchor, yard, FakeScan({}), FakeGate(),
                         {}, {}, {}, edge_ob, set())
yes('S16 every heading still counts when there is no cell under the centre',
    without_cell == 'no clear spot within 8 units (104 in no cell)', without_cell)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
