"""
Build-StationSites.py

Works out where Thornswood-Content.esp places Thornswood's own stations, the
charcoal kiln, the salt quarry, the beehive and the alchemy lab, from the
plugins, and writes it down in game\\data\\station-sites.json.
scripts\\mods\\Add-ContentRecords.py places them from that table.

WHY (#2553)

Until 16 October the only placed kilns, salt quarries, placed hives and
Thornswood labs were 57 placements salvaged from another server's plugin,
each where that server put it. Patrick, 16 October 2026, A on #2553:
Thornswood measures its own spots for them, the way the woodworking benches
were placed (#516, scripts\\dev\\Build-WoodworkingBenches.py), and the content
plugin places them. The 57 go, and the plugin holds nothing of the other
server's.

WHERE EACH KIND GOES, AND WHY (docs\\systems\\station-placement.md says the
same in prose). The rulebook names what each station is for and who works it;
it names no town. So each kind has one rule, chosen from what the station is
for, and SITES below is that rule worked out. The builder checks each site
against its rule and stops on one that does not follow it.

  kiln     docs\\systems\\professions\\woodworker\\charburner.md: the kiln turns
           firewood, which a woodworker splits at a chopping block, into the
           charcoal every forge burns. So one kiln for each of the towns
           with a woodworking bench, outside the town: beside the chopping
           block in the open world (Tamriel, not a walled city's own
           worldspace) nearest that town's forge, among those 1,000 units or
           more from every bench (#2337), within 12,000 units (20,000 for
           Solitude and Markarth). A kiln is the size of Skyrim's smelter,
           and no walled city has that much clear ground by a block; like a
           smelter it may stand among small plants (Patrick, B on #2553).
  salt     docs\\systems\\classes\\miner.md: the salt quarry. Salt comes from
           the sea, so one quarry on the shore of each hold capital that
           stands on the Sea of Ghosts (Solitude, Windhelm, Dawnstar,
           Winterhold), beside the boat drawn up nearest the town: its forge
           for the first three, its smithing anvil for Winterhold, which has
           no forge. The quarry is an ore vein, set into rock the way
           Skyrim's veins are: only where the miner stands needs clear, dry,
           flat ground (Patrick, B on #2553).
  hive    docs\\systems\\classes\\farmer.md: a placed hive is a farmer verb.
           So one hive at each of Skyrim's own named farms (a location Skyrim
           marks as a farm) that has at least 5 crop plots of the farmer's
           table within 2,400 units, the farm claim's circle, of the farm:
           its map marker, or the farmhouse's outside door where that marker
           is inside the house. The hive stands beside the crop plot nearest
           that point.
  lab      docs\\systems\\professions\\alchemist\\physicker.md and injury.md:
           the poultice and the remedy are made only at Thornswood's lab.
           So one lab in the apothecary of each of the nine hold capitals,
           the shop Skyrim marks as a store that has Skyrim's own alchemy lab,
           beside that lab. Winterhold has no apothecary in town, so its lab
           is in the College's Hall of Countenance, beside the lab there.
  study    docs\\systems\\magic.md: a semester at the College is taken at a
           study desk in the College halls (Patrick, 22 October 2026, A on
           #1387). So one desk in each of the four halls, the Hall of the
           Elements, the Hall of Countenance, the Hall of Attainment and the
           Arcanaeum, beside the tables or benches SITES names in that hall,
           where the College's own reading furniture stands.
  altar    docs\\systems\\magic.md: a faction's own place is its semester and
           teaches its list's master spells without their tomes (Patrick,
           13 December 2026, A on q-8583-teachers, #8583). The Forsworn's
           is a hagraven altar in Druadach Redoubt Cave, the Reach's
           Forsworn and hagraven den, beside the hagravens' own dressing
           there that SITES names. No record in the load order is a
           hagraven's altar, so the plugin stands one (Add-ContentRecords.py).
  write    docs\\systems\\professions\\mage.md: a Mage writes the spell tomes
           of their school at a writing desk (Patrick, 26 October 2026, A
           on #4672), and the College is where a mage studies. So one
           writing desk in each of the same four halls: Skyrim's writing
           chair, set at the study desk there the way Skyrim sets it at a
           desk.

NO COORDINATE IN HERE IS TYPED FROM THE GAME. Each site's rule gives its
anchors, nearest first: the chopping blocks or boats nearest its town (within
TOWN_REACH), the crop plots nearest its farm, or the labs SITES names. Each is
a reference of Skyrim's or of a mod in the load order that never moves. For
each anchor in turn the builder searches round it, every step units out to
the kind's reach in eight turns of the anchor's own angle (every 15 degrees
for a lab, which stands against a wall), and takes the
nearest clear spot, a turn costing as much as 60 units of distance; the first
anchor with one wins, and the anchors passed over are written down with why.
When no anchor has a clear spot, the site is left out with every anchor tried
and why (skipped in the table), the way the benches skip a town (#516):
nothing is placed where the measure refuses every spot. The point, the height
and the angle come out of the anchor's winning record over the load order.

WHAT HOLDS A SPOT CLEAR, the same measure as the woodworking benches:

  The ground. The station's outline and the place somebody stands to use it
  are sampled every 16 units (32 for the kiln and the quarry, which are four
  times a bench's size). Every sample lies on the winning navmesh of that
  worldspace or cell, within the kind's flat of every other sample (the far
  side sinks that far into a slope, never floats) and within 60 units of the
  anchor's height; on the shore, between the sea and 240 units above it. The
  station stands on the lowest sample. Out of doors every sample lies above
  the water of its cell, and on no triangle the navmesh marks as a preferred
  path, the roads and streets Bethesda sets so people walk them (#8980: a
  kiln stood in Dawnstar's street). Indoors a lab's back, the side away from
  where its user stands, is against a wall: all along it, 24 units behind,
  there is no navmesh at its floor (#9501: labs stood out in a shop's floor).
  It is tried every 15 degrees, as the woodworking benches are, since a room's
  walls run at any angle to its anchor.

  Nothing in the way. No furniture, container, door, activator, plant, item
  or small static overlaps it between 6 and 140 units above its floor, and
  the nearest is at least 30 units away. Each one is what its model draws:
  every triangle of every shape it shows, placed as the reference is placed,
  turned and scaled, and cut to those heights (scripts\\dev\\model_shapes.py,
  #4673: a ceiling piece's bounds run from the floor to 400 units up, and
  counted as that box it filled a room in the Blue Palace). A model that is
  not read in --data counts as its bounds, which are never smaller; the run
  says how many and why. Nor the place somebody stands at any other furniture,
  the way through a door, a woodworking bench the server stands (#516), a
  notice board and its drop box (#2516), or another of these stations. A
  cobweb is not in the way: nobody bumps into one. Larger
  statics and anything over 600 units on a side are the navmesh's to answer
  for. Thornswood-Content.esp's own placements of these four stations are not
  obstacles: they are what this places. Nor is anything Thornswood-Last.esp
  switches off (the floor items, the hold-only plants and ores outside their
  hold, Elysium Estate's displays): the game never has it (#4673).

  A kiln stands at least 1,000 units from every woodworking bench (#2337).

  The cell. The plugin has to carry the cell a placement stands in, and the
  worldspace of an exterior, copied from Bethesda's own record. That copy
  must change nothing in the game: either a plugin after the content plugin
  carries the same record, so the copy never wins, or the record that wins
  without the content plugin is Bethesda's own, field for field. A spot in a
  cell a mod changes is refused, so the copy never undoes a mod's edit. A
  site that says stand: 'server' is stood by the server at start instead
  (#6893), and only where the plugin cannot place: a cell of a plugin that
  is not one of its masters, or one a mod before it changes (#4673).

WHAT IT READS. The collection's plugins in game\\data\\last-plugin.json's load
order, from --data, and from the repository's Thornswood-Content.esp only the
four station records: their bounds are the stations' outlines. It does not
read Thornswood-Last.esp into its measurements. It confirms the plugin changes only in-place door access,
the floor items it switches off and the hold-only plants and ores it switches off outside their
hold (#3150), where they stand. It reads the benches' spots out of
game\\data\\woodworking-benches.json and the boards' out of the gamemode's source,
game\\gamemode, as the server runs it (scripts\\dev\\gamemode_source.py, #5348).

WHAT IT WRITES. game\\data\\station-sites.json: every site's anchor, the spot,
its angle, the ground under it, the nearest solid thing, the cell and
worldspace records the plugin carries and why each copy changes nothing, the
placement's form id, and every plugin read with its size and sha256. It does
not hash Thornswood-Content.esp, which is written from this table.

Read only apart from that file. --check writes nothing and fails when the
table is not what the plugins give now.

Usage:
    python scripts/dev/Build-StationSites.py --check --data <the game's Data>
    python scripts/dev/Build-StationSites.py --data <the game's Data>
"""

import argparse
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
import importlib.util
import io
import json
import math
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import gamemode_source  # noqa: E402
import model_shapes  # noqa: E402
import own_plugins  # noqa: E402

sys.path.insert(1, os.path.join(HERE, '..', 'mods'))
import content_ids  # noqa: E402


def _module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


# The bench builder's plugin reader, load order and geometry, and the last
# plugin's record copier: one reader for every placement Thornswood measures.
wb = _module('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
last = _module('build_last_plugin', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))

CONTENT = 'Thornswood-Content.esp'
OWN = 'thornswood-content.esp'
OURS_AFTER = ['Thornswood-Last.esp']
MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']
DELETED, DISABLED = 0x20, 0x800

SAMPLE = 16.0
STOREY = 60.0
LAYER = 250.0
# A navmesh triangle's flag for a preferred path (#8980): the Creation Kit's
# "Preferred" (its P key), which Bethesda sets on the roads and streets so
# that people walk them. A station out of doors never stands on one: a kiln
# put on Dawnstar's street on 13 Dec 2026 stood in everybody's way.
PREFERRED = 0x40
MARGIN = 30.0
TURN_COST = 60.0
# The turns tried at each spot, from the anchor's own angle.
TURNS = (0, 45, 90, 135, 180, 225, 270, 315)
# A kind that stands against a wall turns by as little as the woodworking
# benches do: a room's walls run at any angle to the thing it is anchored to
# (#9902: in eight turns two of the nine shops had no spot).
WALL_TURNS = tuple(range(0, 360, wb.TURN_STEP))
# A cobweb hangs in a corner and nobody bumps into it (#9902).
COBWEB = re.compile('cobweb', re.I)
CLEAR_BELOW, CLEAR_ABOVE = 6.0, 140.0
DRY = 8.0
# A small plant, which a kiln may stand among: a TREE or FLOR record no larger
# than this on a side (thickets, shrubs, ferns, flowers), never a crop plot.
PLANT = 250.0
# The largest rock or cliff a salt vein is set into, on a side.
INTO_ROCK = 4000.0
# A salt vein's ground may fall this far under the miner's floor before the
# vein would float: its bounds reach 16 units below its origin.
VEIN_DEPTH = 16.0
KILN_FROM_BENCH = 1000.0
# A notice board the server stands, its drop box and room to read them (#2516):
# a square this far each way from the board's point.
BOARD_ROOM = 250.0
# Where somebody stands at a woodworking bench and its table, in its frame.
BENCH_OUTLINE = (-75.0, -55.0, 85.0, 88.0)

# THE FOUR KINDS. base: the station record in Thornswood-Content.esp. user:
# where somebody stands to work it, in its own frame (x right, y the way they
# face). Every one of the three furniture meshes has one furniture marker, at
# its origin and facing +y, read out of Furniture\\SmelterMarker.nif and
# Furniture\\AlchemyWorkbench.nif in Skyrim - Meshes0.bsa on 16 October: the
# kiln's user stands inside its bounds and walks in from behind. The quarry
# and the hive are worked from in front of them. flat: how far the ground may
# fall across the outline; the kiln's bounds reach 34 units below its origin,
# so its far side may sink that far. reach: how far from the anchor the
# search goes. step: how far apart the spots it tries are: 4 for a lab and a
# soul gem bench, whose furnished rooms have clear floor narrower than 16
# units of play (#9902: The Hag's Cure's and The White Phial's labs had a
# clear spot the 16 unit grid stepped over).
KINDS = {
    'kiln': {'base': 0x1547E, 'edid': 'ThornswoodCraftingCharcoalKilnMarker', 'name': 'charcoal kiln',
             'user': (-35.0, -230.0, 35.0, 8.0), 'flat': 48.0, 'reach': 1600, 'step': 48, 'sample': 32.0, 'plants': True},
    'salt': {'base': 0xDDE4EF, 'edid': 'ThornswoodFurnitureSaltMine', 'name': 'salt quarry',
             'user': (-35.0, -300.0, 35.0, -236.0), 'flat': 32.0, 'reach': 1600, 'step': 48, 'sample': 32.0, 'shore': 120.0, 'embedded': True},
    'hive': {'base': 0xDBF8B3, 'edid': 'ThornswoodFloraBeehive', 'name': 'beehive',
             'user': (-35.0, -180.0, 35.0, -115.0), 'flat': 40.0, 'reach': 1200, 'step': 32},
    # The lab stands with its back to a wall (#9501): out in a shop's floor
    # it stood where people walk (166 units out from Skyrim's lab in
    # Dawnstar's Mortar and Pestle, 124 in Morthal's Thaumaturgist's Hut). Its
    # floor may rise as much as a woodworking bench's: Elgrim's Elixirs' floor
    # is 14 to 16 units higher along its walls than in the middle (#9902).
    'lab': {'base': 0x42E69, 'edid': 'ThornswoodCraftingAlchemyWorkbench', 'name': 'alchemy lab',
            'user': (-35.0, -55.0, 35.0, 8.0), 'flat': 16.0, 'reach': 900, 'step': 4, 'wall': 24.0},
    # The well bucket (#1382) is an activator somebody walks up to and
    # presses: they stand in front of it, inside the game's reach of it.
    'well': {'base': 0x18030, 'edid': 'ThornswoodActivatorWellBucket', 'name': 'well bucket',
             'user': (-30.0, -80.0, 30.0, -18.0), 'flat': 8.0, 'reach': 400, 'step': 16},
    # The water bucket (#1382) stands on a river's or a lake's bank: its ground
    # no lower than the water and no more than two storeys above it.
    'river': {'base': 0x18031, 'edid': 'ThornswoodActivatorWaterBucket', 'name': 'water bucket',
              'user': (-30.0, -80.0, 30.0, -18.0), 'flat': 8.0, 'reach': 3000, 'step': 48, 'shore': 60.0,
              'river': True},
    # The study desk (#1387) is an activator wearing Skyrim's NobleDesk01,
    # whose origin is at its back edge (its bounds run from y -49 to 12), the
    # edge Skyrim stands against a wall: somebody stands at its open front,
    # inside the game's reach of it, to press it. The writing chair of its
    # hall stands at that front (chair), so a spot is the desk's only when the
    # chair would be clear there too, by the writing desk's own rule.
    'study': {'base': 0x18032, 'edid': 'ThornswoodActivatorStudyDesk', 'name': 'study desk',
              'user': (-35.0, -110.0, 35.0, -50.0), 'flat': 8.0, 'reach': 900, 'step': 16, 'chair': 'write'},
    # The writing desk (#4672) is the content plugin's furniture wearing
    # Skyrim's writing chair, CommonWritingChair01LR (FURN eaa4c): its mesh
    # Furniture\\Common\\CommonChair01.nif, bounds -62 to 62 across and -20 to
    # 64 deep, one marker facing +y, entered from its left and right but not
    # its front (FNPR points 0x0d, NAM0 0x0001), read on the box on 22
    # December 2026. Skyrim sets this chair at a desk for somebody to sit and
    # write at, so it stands at the study desk of the same hall, where Skyrim
    # stands one at its NobleDesk01: 9 units left of the desk's origin and 89
    # in front of it, turned the desk's way (at). Its outline reaches 64 units
    # forward, under the desk, so the desk itself does not count against it;
    # where the writer sits and steps in from either side (user) must be clear.
    'write': {'base': 0x24001, 'edid': 'ThornswoodCraftingWritingDeskWorkbench', 'name': 'writing desk',
              'user': (-62.0, -20.0, 62.0, 40.0), 'flat': 8.0, 'reach': 0, 'step': 16, 'at': (-9, -89)},
    # The inn's cooking pot (#6893) is Skyrim's own CraftingCookingPotSm, the
    # pot every inn's cook already uses (the bench table maps it to
    # CraftingCookpot), not a record of the content plugin. Its mesh,
    # Furniture\SmallCookingPot.nif in Skyrim - Meshes0.bsa, has one furniture
    # marker at its origin facing +y, entered from behind, read on 26 Nov 2026
    # the way the smelter's and the lab's were: the cook stands where the lab's
    # user does.
    # The Forsworn's hagraven altar (#8583) is an activator wearing Skyrim's
    # HagravenBloodbowl01, a stone bowl on a stand of branches (bounds 24 units
    # each way, 68 tall): somebody stands in front of it, inside the game's
    # reach of it, to press it, as at the study desk.
    'altar': {'base': 0x18033, 'edid': 'ThornswoodActivatorHagravenAltar', 'name': 'hagraven altar',
              'user': (-30.0, -85.0, 30.0, -25.0), 'flat': 8.0, 'reach': 900, 'step': 16},
    'cook': {'base': 0x1010B3, 'plugin': 'Skyrim.esm', 'edid': 'CraftingCookingPotSm', 'name': 'cooking pot',
             'user': (-35.0, -55.0, 35.0, 8.0), 'flat': 8.0, 'reach': 600, 'step': 16},
    # The Wardweaver's soul gem bench (#4673) wears Skyrim's arcane enchanter:
    # one furniture marker at its origin, entered from the front, as the lab's
    # is (Add-ContentRecords.py, THE WARDWEAVER'S SOUL GEMS), so its user stands
    # where the lab's does.
    'gem': {'base': 0x30001, 'edid': 'ThornswoodCraftingSoulGemWorkbench', 'name': 'soul gem bench',
            'user': (-35.0, -55.0, 35.0, 8.0), 'flat': 8.0, 'reach': 900, 'step': 4},
}

RULES = {
    'kiln': ('One for each town with a woodworking bench, outside the town: beside the chopping '
             'block in the open world nearest that town\'s forge, among those 1,000 units or more from every bench '
             '(#2337), within 12,000 units of the forge, or 20,000 for Solitude and Markarth, whose nearest blocks '
             'are at Katla\'s Farm and Salvius Farm. It may stand among small plants, the way Skyrim\'s smelters do '
             '(Patrick, B on #2553). The kiln turns the firewood split at a chopping block into the charcoal every '
             'forge burns (charburner.md, smith.md).'),
    'salt': ('One on the shore of each hold capital on the Sea of Ghosts (Solitude, Windhelm, Dawnstar, '
             'Winterhold), beside the boat drawn up nearest the town within 12,000 units of its forge, or in '
             'Winterhold, which has no forge of Skyrim\'s own, within 15,000 units of the Jarl\'s Longhouse door, '
             'since the town stands on a cliff above the sea. '
             'The quarry is an ore vein, so it is set into rock the way Skyrim\'s veins are: only the place the '
             'miner stands needs clear, dry, flat ground, and the vein lies on ground no lower than its underside '
             'or inside a rock or cliff (Patrick, B on #2553). Salt comes from the sea (miner.md, the salt quarry).'),
    'hive': ('One at each of Skyrim\'s own named farms that has at least 5 crop plots of the farmer\'s table '
             'within 2,400 units, the farm claim\'s circle, of the farm\'s point: its map marker, or the '
             'farmhouse\'s outside door where that marker is inside the house. It stands beside the crop plot '
             'nearest that point. A placed hive is a farmer verb (farmer.md).'),
    'well': ('One beside each of the placed wells in game/data/wells.json (#1382): the wells are statics and '
             'raise no activation, so the bucket is what somebody activates to draw water there (Patrick, 12 '
             'October 2026, approved on #1382). A well in a cell no master of the content plugin carries is left '
             'out, because the plugin can only place into its masters\' cells.'),
    'river': ('One on the river nearest each town with a forge (#1382), the nearest clear spot to '
              'the forge within 3,000 units whose cell\'s water is river water by game/data/waters.json, and one '
              'on Lake Honrich at Riften, whose water the records call deep. At the edge: ground no lower than '
              'that water and no more than 120 units above it, and navmesh under the water within 160 units, so '
              'the water is there to reach. Patrick, 12 October 2026, approved '
              'drawing spots at rivers and lakes on #1382, and 20 October 2026: lake water is worth what river '
              'water is, so one bucket serves both, and both must be boiled.'),
    'study': ('One in each of the four halls of the College of Winterhold, the Hall of the Elements, the Hall of '
              'Countenance, the Hall of Attainment and the Arcanaeum, beside the tables, or in the Hall of the '
              'Elements the benches, that the site names in that hall: a semester at the College is taken at a '
              'study desk in the College halls, not a command (Patrick, 22 October 2026, A on #1387; magic.md). Its '
              'spot leaves room at its front for the hall\'s writing chair, clear by the writing desk\'s own rule '
              '(#4672).'),
    'altar': ('One in Druadach Redoubt Cave, the Reach\'s Forsworn and hagraven den, beside the hagravens\' own '
              'dressing there that the site names: a faction\'s own place is its semester and teaches its list\'s '
              'master spells without their tomes, and the Forsworn\'s is a hagraven altar (Patrick, 13 December '
              '2026, A on q-8583-teachers, #8583; magic.md). No record in the load order is one, so the content '
              'plugin stands it.'),
    'write': ('One in each of the four halls of the College of Winterhold, a writing chair at the study desk '
              'there, where Skyrim sets one at that desk, with its seat and both its sides clear: a Mage writes '
              'the spell tomes of their school at a writing desk (Patrick, 26 October 2026, A on #4672; '
              'mage.md).'),
    'cook': ('One in each inn that has no cooking station of its own (#6893): a room the game counts as an inn '
             '(its location carries LocTypeInn) with no pot, spit or oven anybody can cook at. It stands beside '
             'the room\'s own cooking scenery, or its fireplace where it has none, so a keeper can hire a cook '
             'to work there (cook.md). Measured 26 Nov 2026 over the 33 inn rooms: only the New Gnisis '
             'Cornerclub in Windhelm and North Keep\'s inn had none, and North Keep left the collection on 20 '
             'Dec 2026 (#9569).'),
    'gem': ('One beside the court wizard\'s arcane enchanter in each of the nine hold capitals: the Jarl\'s '
            'own hall, Falion\'s house in Morthal, whose Jarl keeps no wizard at court, and the College\'s Hall of '
            'Countenance in Winterhold. Skyrim\'s arcane enchanter opens the enchanting menu, which lists no recipe, '
            'so the Wardweaver makes soul gems, a size up by rank, at this bench beside it (Patrick, 26 October '
            '2026, A on #3132; #4673; wardweaver.md).'),
    'lab': ('One in the apothecary of each of the nine hold capitals, the shop Skyrim marks as a store that holds '
            'Skyrim\'s own alchemy lab, beside that lab; Winterhold has no apothecary in town, so the College\'s '
            'Hall of Countenance. The poultice and the remedy are made only at Thornswood\'s lab (physicker.md, '
            'injury.md).'),
}

def site_ref(name, site):
    """The placement's form id: the one the row was given, or its name's. A
    site the server stands is no placement of the plugin's and has none."""
    if site.get('stand') == 'server':
        return None
    held = content_ids.own_id('site ' + name) & 0xFFFFFF
    return '%x:%s' % (site.get('ref', held), CONTENT)


# THE SITES. kind, where, anchor (the reference the spot is measured from),
# the space it stands in (a worldspace, or the interior cell), ref: the
# placement's form id in Thornswood-Content.esp, which never changes once
# given. A new site leaves ref out and gets the one its name works out to
# (site_ref, scripts\mods\content_ids.py), so nobody picks the next number. point: what the rule measures the anchor against (a kiln's town
# forge, a quarry's town forge or anvil, a hive's farm point).
SITES = {
    # Kilns: the chopping block nearest the town's forge, 1,000 units or more from its bench.
    'kiln-whiterun': {'kind': 'kiln', 'where': 'Whiterun', 'point': 'c430a:Skyrim.esm', 'ref': 0x15500},
    'kiln-solitude': {'kind': 'kiln', 'where': 'Solitude', 'point': '4e3e9:Skyrim.esm', 'ref': 0x15501,
                      'townReach': 20000.0},
    'kiln-windhelm': {'kind': 'kiln', 'where': 'Windhelm', 'point': 'f7798:Skyrim.esm', 'ref': 0x15502},
    'kiln-markarth': {'kind': 'kiln', 'where': 'Markarth', 'point': '514d8:Skyrim.esm', 'ref': 0x15503,
                      'townReach': 20000.0},
    'kiln-riften': {'kind': 'kiln', 'where': 'Riften', 'point': '53481:Skyrim.esm', 'ref': 0x15504},
    'kiln-falkreath': {'kind': 'kiln', 'where': 'Falkreath', 'point': '99b8a:Skyrim.esm', 'ref': 0x15505},
    # Dawnstar's two chopping blocks stand in the yards JK's Skyrim builds
    # round them, where every spot at their height out to 4,000 units is
    # street, a fence, a shed, a thicket or off the navmesh (#8980, measured
    # 20 Dec 2026 over Skyrim's navmesh with the collection's references read
    # on the box). Its kiln stands by the woodyard on the town's east edge
    # instead: three of the five firewood piles there, the largest first.
    'kiln-dawnstar': {'kind': 'kiln', 'where': 'Dawnstar', 'point': 'cadf6:Skyrim.esm', 'ref': 0x15506,
                      'anchors': ['d6810:Skyrim.esm', 'd6811:Skyrim.esm', 'd6814:Skyrim.esm']},
    # Morthal's kiln and water bucket stood by JK's Skyrim's anvil, which left
    # the collection on 20 Dec 2026 (#9569). They come back beside the anvil
    # and forge Thornswood places there (Patrick, 27 Dec 2026, A on
    # q-9569-morthal-forge) once that spot is measured over the new order.
    'kiln-riverwood': {'kind': 'kiln', 'where': 'Riverwood', 'point': 'd6987:Skyrim.esm', 'ref': 0x15508,
                       'widen': {'reach': 3000}},
    # Salt quarries: the boat nearest the town on the Sea of Ghosts.
    'salt-solitude': {'kind': 'salt', 'where': 'Solitude', 'point': '4e3e9:Skyrim.esm', 'ref': 0x15510},
    'salt-windhelm': {'kind': 'salt', 'where': 'Windhelm', 'point': 'f7798:Skyrim.esm', 'ref': 0x15511},
    'salt-dawnstar': {'kind': 'salt', 'where': 'Dawnstar', 'point': 'cadf6:Skyrim.esm', 'ref': 0x15512},
    # Winterhold has no forge of Skyrim's own, and JK's Skyrim, whose anvil
    # was its point, left the collection on 20 Dec 2026 (#9569). The town's
    # point is the Jarl's Longhouse door instead, and the nearest boat drawn
    # up below its cliff, CFTO's at the old quarry, stands 14,591 units from
    # it (read on the box over the collection's references, 27 Dec 2026).
    'salt-winterhold': {'kind': 'salt', 'where': 'Winterhold', 'point': '177fd:Skyrim.esm', 'ref': 0x15513,
                        'townReach': 15000.0},
    # Hives: the crop plot nearest each named farm's point.
    'hive-battleborn': {'kind': 'hive', 'where': 'Battle-Born Farm', 'farm': '18c8d:Skyrim.esm',
                        'point': '16332:Skyrim.esm', 'ref': 0x15520},
    'hive-brandymug': {'kind': 'hive', 'where': 'Brandy-Mug Farm', 'farm': '18c8f:Skyrim.esm',
                       'point': '16339:Skyrim.esm', 'ref': 0x15521},
    'hive-chillfurrow': {'kind': 'hive', 'where': 'Chillfurrow Farm', 'farm': '18c90:Skyrim.esm',
                         'point': '1633c:Skyrim.esm', 'ref': 0x15522},
    'hive-dragonbridge': {'kind': 'hive', 'where': 'Dragon Bridge Farm', 'farm': '20006:Skyrim.esm',
                          'point': '1775b:Skyrim.esm', 'ref': 0x15523},
    'hive-corpselight': {'kind': 'hive', 'where': 'Corpselight Farm, Falkreath', 'farm': '200bd:Skyrim.esm',
                         'point': '1776a:Skyrim.esm', 'ref': 0x15524},
    'hive-hlaalu': {'kind': 'hive', 'where': 'Hlaalu Farm', 'farm': '18e35:Skyrim.esm',
                    'point': '16355:Skyrim.esm', 'ref': 0x15525},
    'hive-hollyfrost': {'kind': 'hive', 'where': 'Hollyfrost Farm', 'farm': '18e36:Skyrim.esm',
                        'point': '16358:Skyrim.esm', 'ref': 0x15526},
    'hive-katla': {'kind': 'hive', 'where': 'Katla\'s Farm', 'farm': '18e38:Skyrim.esm',
                   'point': '1635e:Skyrim.esm', 'ref': 0x15527},
    'hive-loreius': {'kind': 'hive', 'where': 'Loreius Farm', 'farm': '18e3b:Skyrim.esm',
                     'point': '284c7:Skyrim.esm', 'ref': 0x15528},
    'hive-merryfair': {'kind': 'hive', 'where': 'Merryfair Farm', 'farm': '18e3c:Skyrim.esm',
                       'point': '268fe:Skyrim.esm', 'ref': 0x15529},
    'hive-pelagia': {'kind': 'hive', 'where': 'Pelagia Farm', 'farm': '18e3f:Skyrim.esm',
                     'point': '16373:Skyrim.esm', 'ref': 0x1552A},
    'hive-cowflop': {'kind': 'hive', 'where': 'Cowflop Farm, Rorikstead', 'farm': '1f882:Skyrim.esm',
                     'point': '177cf:Skyrim.esm', 'ref': 0x1552B},
    'hive-lemkil': {'kind': 'hive', 'where': 'Lemkil\'s Farm, Rorikstead', 'farm': '1f884:Skyrim.esm',
                    'point': '177cd:Skyrim.esm', 'ref': 0x1552C},
    'hive-salvius': {'kind': 'hive', 'where': 'Salvius Farm', 'farm': '18e40:Skyrim.esm',
                     'point': '20521:Skyrim.esm', 'ref': 0x1552D, 'widen': {'reach': 3200}},
    'hive-sarethi': {'kind': 'hive', 'where': 'Sarethi Farm', 'farm': '18e41:Skyrim.esm',
                     'point': '16377:Skyrim.esm', 'ref': 0x1552E},
    'hive-snowshod': {'kind': 'hive', 'where': 'Snow-Shod Farm', 'farm': '18e43:Skyrim.esm',
                      'point': '1634a:Skyrim.esm', 'ref': 0x1552F},
    # Labs: beside Skyrim's own lab in each capital's apothecary.
    'lab-whiterun': {'kind': 'lab', 'where': 'Arcadia\'s Cauldron, Whiterun', 'anchors': ['c6e45:Skyrim.esm'],
                     'ref': 0x15540},
    'lab-solitude': {'kind': 'lab', 'where': 'Angeline\'s Aromatics, Solitude', 'anchors': ['c6ce9:Skyrim.esm'],
                     'ref': 0x15541},
    'lab-windhelm': {'kind': 'lab', 'where': 'The White Phial, Windhelm', 'anchors': ['c6dff:Skyrim.esm', '10e3b6:Skyrim.esm'],
                     'ref': 0x15542},
    'lab-riften': {'kind': 'lab', 'where': 'Elgrim\'s Elixirs, Riften', 'anchors': ['16dc1:Skyrim.esm'],
                   'ref': 0x15543},
    'lab-markarth': {'kind': 'lab', 'where': 'The Hag\'s Cure, Markarth', 'anchors': ['c76e5:Skyrim.esm'],
                     'ref': 0x15544},
    'lab-falkreath': {'kind': 'lab', 'where': 'Grave Concoctions, Falkreath', 'anchors': ['c6cea:Skyrim.esm'],
                      'ref': 0x15545},
    'lab-dawnstar': {'kind': 'lab', 'where': 'The Mortar and Pestle, Dawnstar', 'anchors': ['c76e1:Skyrim.esm'],
                     'ref': 0x15546},
    'lab-morthal': {'kind': 'lab', 'where': 'Thaumaturgist\'s Hut, Morthal', 'anchors': ['c6c3b:Skyrim.esm'],
                    'ref': 0x15547},
    'lab-winterhold': {'kind': 'lab', 'where': 'The College\'s Hall of Countenance, Winterhold',
                       'anchors': ['86775:Skyrim.esm'], 'ref': 0x15548},
    # Study desks (#1387): in each hall of the College, beside its own tables, or the
    # Hall of the Elements' benches, which is all the furniture it has to read at.
    'study-arcanaeum': {'kind': 'study', 'where': 'the Arcanaeum, the College of Winterhold',
                        'hall': '13810:Skyrim.esm',
                        'anchors': ['77da3:Skyrim.esm', '77f9c:Skyrim.esm', '78014:Skyrim.esm'], 'ref': 0x18150},
    'study-attainment': {'kind': 'study', 'where': 'the Hall of Attainment, the College of Winterhold',
                         'hall': 'cab91:Skyrim.esm',
                         'anchors': ['83316:Skyrim.esm', '83317:Skyrim.esm', '8334c:Skyrim.esm', '8319d:Skyrim.esm'],
                         'ref': 0x18151},
    'study-countenance': {'kind': 'study', 'where': 'the Hall of Countenance, the College of Winterhold',
                          'hall': '1380f:Skyrim.esm',
                          'anchors': ['8661e:Skyrim.esm', '86708:Skyrim.esm', '866a5:Skyrim.esm'], 'ref': 0x18152},
    'study-elements': {'kind': 'study', 'where': 'the Hall of the Elements, the College of Winterhold',
                       'hall': '1380e:Skyrim.esm',
                       'anchors': ['10cea6:Skyrim.esm', '10cea9:Skyrim.esm', '10ceaa:Skyrim.esm'], 'ref': 0x18153},
    # Writing desks (#4672): at the study desk of each hall of the College.
    'write-arcanaeum': {'kind': 'write', 'where': 'the Arcanaeum, the College of Winterhold',
                        'desk': 'study-arcanaeum'},
    'write-attainment': {'kind': 'write', 'where': 'the Hall of Attainment, the College of Winterhold',
                         'desk': 'study-attainment'},
    'write-countenance': {'kind': 'write', 'where': 'the Hall of Countenance, the College of Winterhold',
                          'desk': 'study-countenance'},
    'write-elements': {'kind': 'write', 'where': 'the Hall of the Elements, the College of Winterhold',
                       'desk': 'study-elements'},
    # Water buckets (#1382): on the river shore nearest each town's forge, and on
    # Lake Honrich at Riften. lake: a town Skyrim's own map sets on a lake, whose
    # deep water is that lake. Every other deep water is the sea or a marsh's.
    'river-dawnstar': {'kind': 'river', 'where': 'the river at Dawnstar', 'point': 'cadf6:Skyrim.esm', 'ref': 0x18140},
    'river-falkreath': {'kind': 'river', 'where': 'the river at Falkreath', 'point': '99b8a:Skyrim.esm', 'ref': 0x18141},
    'river-markarth': {'kind': 'river', 'where': 'the river at Markarth', 'point': '514d8:Skyrim.esm', 'ref': 0x18142},
    'river-riften': {'kind': 'river', 'where': 'Lake Honrich at Riften', 'lake': True, 'point': '53481:Skyrim.esm', 'ref': 0x18144},
    'river-riverwood': {'kind': 'river', 'where': 'the river at Riverwood', 'point': 'd6987:Skyrim.esm', 'ref': 0x18145},
    'river-solitude': {'kind': 'river', 'where': 'the river at Solitude', 'point': '4e3e9:Skyrim.esm', 'ref': 0x18146},
    'river-whiterun': {'kind': 'river', 'where': 'the river at Whiterun', 'point': 'c430a:Skyrim.esm', 'ref': 0x18147},
    'river-windhelm': {'kind': 'river', 'where': 'the river at Windhelm', 'point': 'f7798:Skyrim.esm', 'ref': 0x18148},
    # Well buckets (#1382): beside each placed well of game/data/wells.json, by its cell.
    'well-01': {'kind': 'well', 'where': 'DLC2SkaalVilFarmWell01 in 142ec:Dragonborn.esm', 'anchors': ['2b245:Dragonborn.esm'], 'ref': 0x18100},
    'well-03': {'kind': 'well', 'where': 'ImpWell01 in 9722:Skyrim.esm', 'anchors': ['10aaa6:Skyrim.esm'], 'ref': 0x18102},
    'well-05': {'kind': 'well', 'where': 'ImpWell01 in BloatedMansRuins', 'anchors': ['95342:Skyrim.esm'], 'ref': 0x18104},
    'well-06': {'kind': 'well', 'where': 'FarmWell01 in DLC1RedwaterDen01', 'anchors': ['8c34:Dawnguard.esm'], 'ref': 0x18105},
    'well-07': {'kind': 'well', 'where': 'FarmBWellEnt01 in DLC2HrodulfsHouse', 'anchors': ['21093:Dragonborn.esm'], 'ref': 0x18106},
    'well-08': {'kind': 'well', 'where': 'RedoranWell01 in DLC2RavenRock02', 'anchors': ['1caff:Dragonborn.esm'], 'ref': 0x18107,
                'widen': {'roads': True}},
    'well-09': {'kind': 'well', 'where': 'GenericWell01 in DushnikhYalExterior02', 'anchors': ['5a646:Skyrim.esm'], 'ref': 0x18108},
    'well-10': {'kind': 'well', 'where': 'FarmBWellEnt01 in FalkreathBarracksJail', 'anchors': ['ef416:Skyrim.esm'], 'ref': 0x18109},
    'well-11': {'kind': 'well', 'where': 'FarmBWell01 in FalkreathBarracksJail', 'anchors': ['ef43d:Skyrim.esm'], 'ref': 0x1810A},
    'well-12': {'kind': 'well', 'where': 'FarmWell01 in FalkreathExterior02', 'anchors': ['ef327:Skyrim.esm'], 'ref': 0x1810B},
    'well-13': {'kind': 'well', 'where': 'ImpWell01 in FellglowKeepExterior02', 'anchors': ['71a9a:Skyrim.esm'], 'ref': 0x1810C},
    'well-14': {'kind': 'well', 'where': 'ImpExtIceWell01 in FortDunstadExterior02', 'anchors': ['2088b:Skyrim.esm'], 'ref': 0x1810D},
    'well-15': {'kind': 'well', 'where': 'ImpWell01 in FortGreenwall04', 'anchors': ['5c535:Skyrim.esm'], 'ref': 0x1810E},
    'well-16': {'kind': 'well', 'where': 'ImpWell01 in FortGreymoorExterior03', 'anchors': ['51762:Skyrim.esm'], 'ref': 0x1810F},
    'well-17': {'kind': 'well', 'where': 'ImpExtIceWell01 in FortNeugradExterior04', 'anchors': ['33ed9:Skyrim.esm'], 'ref': 0x18110},
    'well-18': {'kind': 'well', 'where': 'ImpWell01 in FortSnowhawkExterior04', 'anchors': ['6f3de:Skyrim.esm'], 'ref': 0x18111},
    'well-19': {'kind': 'well', 'where': 'ImpWell01 in FortSungardCourtyard', 'anchors': ['352a9:Skyrim.esm'], 'ref': 0x18112},
    'well-20': {'kind': 'well', 'where': 'ImpWell01 in FortSungardExterior01', 'anchors': ['798a0:Skyrim.esm'], 'ref': 0x18113},
    'well-21': {'kind': 'well', 'where': 'ImpExtIceWell01 in FrostflowLighthouseExterior01', 'anchors': ['cd4cc:Skyrim.esm'], 'ref': 0x18114},
    'well-25': {'kind': 'well', 'where': 'RTPlazaWell01 in RiftenOrigin', 'anchors': ['f0ebc:Skyrim.esm'], 'ref': 0x18118,
                'widen': {'roads': True}},
    'well-28': {'kind': 'well', 'where': 'ImpWell01 in TrevasWatchExterior01', 'anchors': ['69f82:Skyrim.esm'], 'ref': 0x1811B},
    'well-30': {'kind': 'well', 'where': 'RTPlazaWell01 in bcd0:Skyrim.esm', 'anchors': ['10060d:Skyrim.esm'], 'ref': 0x1811D},
    # Soul gem benches (#4673): beside the court wizard's own arcane enchanter in
    # each capital, read out of Skyrim.esm on 7 Dec 2026 (every placed
    # CraftingEnchantingWorkbench and its tabletop, by cell). room: its cell.
    'gem-whiterun': {'kind': 'gem', 'where': 'Farengar\'s study, Dragonsreach, Whiterun', 'room': '165a3:Skyrim.esm',
                     'anchors': ['c6e44:Skyrim.esm'], 'ref': 0x18170},
    'gem-solitude': {'kind': 'gem', 'where': 'Sybille Stentor\'s rooms, the Blue Palace, Solitude',
                     'room': '16a04:Skyrim.esm', 'anchors': ['c6c95:Skyrim.esm'], 'ref': 0x18171},
    # Embers XD.esp changes Wuunferth's quarters before the content plugin, so
    # the server stands this one (#4673).
    'gem-windhelm': {'kind': 'gem', 'where': 'Wuunferth\'s quarters, the Palace of the Kings, Windhelm',
                     'room': '97299:Skyrim.esm', 'anchors': ['d643b:Skyrim.esm'], 'ref': 0x18172, 'stand': 'server'},
    'gem-riften': {'kind': 'gem', 'where': 'Wylandriah\'s quarters, Mistveil Keep, Riften', 'room': '16bd2:Skyrim.esm',
                   'anchors': ['c6fbe:Skyrim.esm'], 'ref': 0x18173},
    'gem-markarth': {'kind': 'gem', 'where': 'Calcelmo\'s quarters, Understone Keep, Markarth', 'room': '16df2:Skyrim.esm',
                     'anchors': ['c76e6:Skyrim.esm'], 'ref': 0x18174},
    'gem-falkreath': {'kind': 'gem', 'where': 'the Jarl\'s Longhouse, Falkreath', 'room': '13a79:Skyrim.esm',
                      'anchors': ['10cd69:Skyrim.esm'], 'ref': 0x18175},
    'gem-dawnstar': {'kind': 'gem', 'where': 'Madena\'s corner, the White Hall, Dawnstar', 'room': '13a80:Skyrim.esm',
                     'anchors': ['c76e4:Skyrim.esm'], 'ref': 0x18176},
    'gem-morthal': {'kind': 'gem', 'where': 'Falion\'s house, Morthal', 'room': '138d0:Skyrim.esm',
                    'anchors': ['c6c3f:Skyrim.esm'], 'ref': 0x18177},
    'gem-winterhold': {'kind': 'gem', 'where': 'the College\'s Hall of Countenance, Winterhold',
                       'room': '1380f:Skyrim.esm', 'anchors': ['86d3e:Skyrim.esm'], 'ref': 0x18178},
    # Cooking pots (#6893): beside the room's own cooking scenery, or its
    # fireplace. room: the inn's cell. stand: 'server' where the content
    # plugin cannot place into that cell (a cell of a plugin that is not one
    # of its masters, or one a mod before it changes), which the builder checks.
    # The Forsworn's hagraven altar (#8583): beside the skeever's head the
    # hagravens set out by the cave's water, or else the bones over the
    # hagraven's hut by the boss chest (read on the box, CellRefs, 21 Dec).
    'altar-forsworn': {'kind': 'altar', 'where': 'Druadach Redoubt Cave, the Reach', 'room': '4401b:Skyrim.esm',
                       'anchors': ['83b9b:Skyrim.esm', '78700:Skyrim.esm'], 'ref': 0x18158},
    'cook-newgnisis': {'kind': 'cook', 'where': 'the New Gnisis Cornerclub, Windhelm', 'room': '1677f:Skyrim.esm',
                       'anchors': ['10e3a7:Skyrim.esm'], 'ref': 0x18160},
}

# What a study desk's anchor is: the halls' own reading tables and benches
# (measured on #1387 by scripts\\dev\\List-CellRefs.py over the four cells).
STUDY_ANCHOR = re.compile(r'^Noble(Table(Square|Round|Thin)01|Bench01)$')

# Farms the rule leaves out, measured over the same load order.
LEFT_OUT = {
    'FalkreathLodsHouseLocation': 'Lod\'s house in Falkreath, which Skyrim marks as a farm, has 3 crop plots within '
                                  '2,400 units of its door: a smith\'s yard, not a field.',
}


def key_of(desc):
    obj, owner = desc.split(':', 1)
    return (owner.lower(), int(obj, 16))


# ------------------------------------------------------------------ reading --

class Scan(object):
    """One pass over every plugin for what the sites need: the anchors and
    the points, every placed thing and navmesh round them, and which plugins
    carry each cell and worldspace record."""

    def __init__(self, plugins, world, keys, regions, interiors, pool_bases):
        self.refs, self.navms, self.carriers, self.cellinfo = {}, {}, {}, {}
        self.pool = {}
        for pi, pl in enumerate(plugins):
            def visit(tag, p, size, flags, fid, w, c, pl=pl, pi=pi):
                if tag in (b'CELL', b'WRLD'):
                    k = pl.key(fid)
                    self.carriers.setdefault((tag, k), []).append(pi)
                    ss = wb.subs(pl.body(p, size, flags))
                    info = self.cellinfo.setdefault((tag, k), {})
                    info['edid'] = next((b.rstrip(b'\0').decode('latin1') for t, b in ss if t == b'EDID'),
                                        info.get('edid', ''))
                    for t, b in ss:
                        if tag == b'CELL' and t == b'XCLW' and len(b) >= 4:
                            info['water'] = struct.unpack_from('<f', b)[0]
                        elif tag == b'WRLD' and t == b'DNAM' and len(b) >= 8:
                            info['water'] = struct.unpack_from('<2f', b)[1]
                    return
                if tag == b'NAVM':
                    if not c:
                        return
                    ci = world.cells.get(c)
                    if not ci:
                        return
                    if ci[2]:
                        if c not in interiors:
                            return
                        space = ('cell', c)
                    else:
                        if not ci[1] or (ci[0], ci[1][0], ci[1][1]) not in regions:
                            return
                        space = ('world', ci[0])
                    k = pl.key(fid)
                    if flags & DELETED:
                        self.navms[k] = None
                        return
                    for t, b in wb.subs(pl.body(p, size, flags)):
                        if t == b'NVNM':
                            nv = struct.unpack_from('<I', b, 16)[0]
                            verts = struct.unpack_from('<%df' % (nv * 3), b, 20)
                            q = 20 + nv * 12
                            nt = struct.unpack_from('<I', b, q)[0]
                            # Each triangle: its three corners, its three
                            # edges' links, then its flags (#8980 reads
                            # PREFERRED there).
                            tris = [struct.unpack_from('<3H6xH', b, q + 4 + i * 16) for i in range(nt)]
                            self.navms[k] = (space, verts, tris)
                    return
                if tag != b'REFR':
                    return
                k = pl.key(fid)
                ci = world.cells.get(c) if c else None
                interior = bool(ci and ci[2])
                wk = None if interior else (w or (ci[0] if ci else None))
                d = pl.body(p, size, flags)
                base, pos, scale, xesp = None, None, 1.0, None
                for t, b in wb.subs(d):
                    if t == b'NAME':
                        base = pl.key(struct.unpack_from('<I', b)[0])
                    elif t == b'DATA' and len(b) >= 24:
                        pos = struct.unpack_from('<6f', b)
                    elif t == b'XSCL':
                        scale = struct.unpack_from('<f', b)[0]
                    elif t == b'XESP':
                        xesp = pl.key(struct.unpack_from('<I', b)[0])
                if pos is None:
                    return
                if interior:
                    space = ('cell', c)
                    wanted = k in keys or c in interiors
                else:
                    space = ('world', wk)
                    wanted = k in keys or (wk, int(pos[0] // 4096), int(pos[1] // 4096)) in regions
                pooled = base in pool_bases and not interior
                if not wanted and not pooled:
                    return
                prev = self.refs.get(k) or self.pool.get(k)
                row = dict(base=base, pos=list(pos[:3]), rot=list(pos[3:]), scale=scale, flags=flags,
                           xesp=xesp, space=space, cell=c, by=pl.name, pi=pi,
                           touched=(prev['touched'] if prev else []) + [pl.name])
                if pooled:
                    self.pool[k] = row
                if wanted:
                    self.refs[k] = row
            pl.walk(visit, tops={b'WRLD', b'CELL'})


CROPS = set()
BOAT = re.compile(r'(Row|Long)Boat', re.I)
BLOCK = ('WoodChoppingBlock', 'DLC2WoodChoppingBlock')
# The worldspaces whose coordinates are Tamriel's: Tamriel and its five walled cities.
TAMRIEL = ('skyrim.esm', 0x3C)
SHARED = {('skyrim.esm', x) for x in (0x3C, 0x1A26F, 0x37EDF, 0x1691D, 0x16D71, 0x16BB4)}


# ---------------------------------------------------------------- geometry --

class Ground(object):
    """The navmesh of one worldspace or cell round a site, bucketed so a
    sample looks at a handful of triangles."""
    CELL = 128.0

    def __init__(self, navms, space, cx, cy, radius):
        self.buckets = {}
        for k, v in navms.items():
            if not v or v[0] != space:
                continue
            _, vs, ts = v
            if (not ts or max(vs[0::3]) < cx - radius or min(vs[0::3]) > cx + radius or
                    max(vs[1::3]) < cy - radius or min(vs[1::3]) > cy + radius):
                continue
            for t in ts:
                P = [(vs[i * 3], vs[i * 3 + 1], vs[i * 3 + 2]) for i in t[:3]]
                path = bool(t[3] & PREFERRED)
                x0, x1 = min(p[0] for p in P), max(p[0] for p in P)
                y0, y1 = min(p[1] for p in P), max(p[1] for p in P)
                if x1 < cx - radius or x0 > cx + radius or y1 < cy - radius or y0 > cy + radius:
                    continue
                # Only x and y change between samples of this triangle.
                a, b, c = P
                bx, by = b[0] - c[0], b[1] - c[1]
                ax, ay = a[0] - c[0], a[1] - c[1]
                d = by * ax - bx * ay
                if abs(d) < 1e-9:
                    continue
                tri = (x0, x1, y0, y1, path, ax, ay, bx, by, d, c[0], c[1], a[2], b[2], c[2])
                for bx in range(int(math.floor(x0 / self.CELL)), int(math.floor(x1 / self.CELL)) + 1):
                    for by in range(int(math.floor(y0 / self.CELL)), int(math.floor(y1 / self.CELL)) + 1):
                        self.buckets.setdefault((bx, by), []).append(tri)

    def at(self, x, y, zref):
        return self.under(x, y, zref)[0]

    def under(self, x, y, zref):
        """The height of the navmesh at x, y nearest zref, and whether the
        triangle there is a preferred path: (None, False) off the navmesh."""
        best, path = None, False
        bucket = self.buckets.get((math.floor(x / self.CELL), math.floor(y / self.CELL)), ())
        for x0, x1, y0, y1, on, ax, ay, bx, by, d, cx, cy, az, bz, cz in bucket:
            if x < x0 or x > x1 or y < y0 or y > y1:
                continue
            dx, dy = x - cx, y - cy
            l1 = (by * dx - bx * dy) / d
            l2 = (ax * dy - ay * dx) / d
            l3 = 1 - l1 - l2
            if l1 < -1e-6 or l2 < -1e-6 or l3 < -1e-6:
                continue
            z = l1 * az + l2 * bz + l3 * cz
            if abs(z - zref) < LAYER and (best is None or abs(z - zref) < abs(best - zref)):
                best, path = z, on
        return best, path


def box_of(outline):
    xs = [p[0] for p in outline]
    ys = [p[1] for p in outline]
    return (min(xs), min(ys), max(xs), max(ys))


def thing(ref, edid, outline, lo, hi, solid, plant=False, rock=False, into=False, shape=None):
    """Something near a site. plant: a small plant (a TREE or FLOR under
    PLANT units a side that is not a crop plot). rock: one of Skyrim's rocks
    or cliffs (a static whose mesh is under Landscape). into: a rock too large
    to be an obstacle, kept only so a salt vein can be set into it. shape:
    what its model draws, placed (model_shapes.Placed), when it was read;
    without it the thing is its outline from lo to hi."""
    return dict(ref=ref, edid=edid, outline=outline, box=box_of(outline), lo=lo, hi=hi, solid=solid,
                plant=plant, rock=rock, into=into, shape=shape)


def turns_of(kind, indoors):
    """The turns a kind is tried in, from its anchor's own angle."""
    return WALL_TURNS if kind.get('wall') and indoors else TURNS


def shape_of(world, k, r, model):
    """Reference k's model placed where r stands (model_shapes.Placed), or
    None when the world reads no models or this one is not read: it is then
    counted by its bounds. world.shapes is the Data folder's models
    (model_shapes.Models), each model read once; world.shaped says, by
    reference, whether it was."""
    shapes = getattr(world, 'shapes', None)
    if shapes is None or not model:
        return None
    shape = shapes.get(model)
    world.__dict__.setdefault('shaped', {})[k] = shape is not None
    return None if shape is None else model_shapes.Placed(shape, r['pos'], wb.rot3(*r['rot']), r['scale'])


def things_round(world, refs, space, cx, cy, radius, skip):
    """Everything solid near a site, as the bench builder counts it."""
    out = []
    for k, r in refs.items():
        if r['space'] != space or (r['flags'] & (DELETED | DISABLED)) or k in skip:
            continue
        if math.hypot(r['pos'][0] - cx, r['pos'][1] - cy) > radius:
            continue
        b = world.bases.get(r['base'])
        if not b or b[0] not in wb.SOLID or b[1] in wb.NOT_SOLID or not b[2]:
            continue
        if b[0] != 'FURN' and (not b[5] or b[5].lower().startswith('markers' + chr(92))):
            continue
        if b[0] in ('STAT', 'MSTT') and COBWEB.search(b[1] + ' ' + b[5]):
            continue
        ob = b[2]
        area = (ob[3] - ob[0]) * (ob[4] - ob[1]) * r['scale'] ** 2
        if area == 0:
            continue
        side = max(ob[3] - ob[0], ob[4] - ob[1]) * r['scale']
        rock = b[0] in ('STAT', 'SCOL', 'MSTT') and (b[5] or '').lower().startswith('landscape' + chr(92))
        if (b[0] in wb.LARGE and area > wb.BIG_STATIC) or side > wb.VOLUME:
            # The navmesh's to answer for, but a rock or a cliff still holds a
            # salt vein set into it.
            if rock and side <= INTO_ROCK:
                cs = wb.corners(r, ob)
                zs = [c[2] for c in cs]
                out.append(thing(world.desc(k), b[1], wb.hull([(c[0], c[1]) for c in cs]), min(zs), max(zs),
                                 False, rock=True, into=True))
            continue
        name = world.desc(k)
        plant = b[0] in ('TREE', 'FLOR') and r['base'] not in CROPS and side <= PLANT
        placed = shape_of(world, k, r, b[5])
        if placed is not None:
            # What its model draws (#4673); a model that draws nothing is in
            # nobody's way, though where its user stands still is.
            if placed.tris:
                out.append(thing(name, b[1], wb.hull(placed.points), placed.lo, placed.hi, True,
                                 plant=plant, rock=rock, shape=placed))
        else:
            cs = wb.corners(r, ob)
            zs = [c[2] for c in cs]
            out.append(thing(name, b[1], wb.hull([(c[0], c[1]) for c in cs]), min(zs), max(zs), True,
                             plant=plant, rock=rock))
        if b[0] == 'FURN':
            out.append(thing(name, b[1] + ', where its user stands',
                             wb.rect(r['pos'][0], r['pos'][1], r['rot'][2], wb.FURN_USER),
                             r['pos'][2] - 20, r['pos'][2] + 150, False))
        elif b[0] == 'DOOR':
            out.append(thing(name, b[1] + ', its way through',
                             wb.rect(r['pos'][0], r['pos'][1], r['rot'][2], wb.DOOR_WAY),
                             r['pos'][2] - 20, r['pos'][2] + 150, False))
    return out


def overlaps(a, b):
    A, B = a, b['box']
    if A[2] <= B[0] or B[2] <= A[0] or A[3] <= B[1] or B[3] <= A[1]:
        return False
    return True


class Spot(object):
    BUCKET = 256.0

    def __init__(self, kind, ground, things, anchor_z, water, outdoors):
        self.k = kind
        self.ground = ground
        self.outdoors = outdoors
        self.things = things
        self.probes = {}
        self.sample_offsets = {}
        self.footprints = {}
        self.neighbours = {}
        self.zref = anchor_z
        self.water = water
        self.storey = kind.get('shore') or STOREY
        # Each thing under every square of the floor its bounds cover, so a
        # spot looks at what is near it and not at the whole town.
        self.buckets = {}
        for i, t in enumerate(things):
            x0, y0, x1, y1 = t['box']
            for bx in range(int(math.floor(x0 / self.BUCKET)), int(math.floor(x1 / self.BUCKET)) + 1):
                for by in range(int(math.floor(y0 / self.BUCKET)), int(math.floor(y1 / self.BUCKET)) + 1):
                    self.buckets.setdefault((bx, by), []).append(i)

    def near(self, boxes):
        # Many adjacent tries cover exactly the same squares. Keep the
        # original order of things, which decides the first refusal.
        key = tuple(tuple(math.floor(v / self.BUCKET) for v in box) for box in boxes)
        if key not in self.neighbours:
            self.neighbours[key] = [self.things[i] for i in self.ids(boxes)]
        return self.neighbours[key]

    def ids(self, boxes):
        """The places in things of every thing whose bounds may meet one of
        the upright boxes (x0, y0, x1, y1), in order."""
        seen = set()
        for x0, y0, x1, y1 in boxes:
            for bx in range(int(math.floor(x0 / self.BUCKET)), int(math.floor(x1 / self.BUCKET)) + 1):
                for by in range(int(math.floor(y0 / self.BUCKET)), int(math.floor(y1 / self.BUCKET)) + 1):
                    seen.update(self.buckets.get((bx, by), ()))
        return sorted(seen)

    def boxes(self, ob):
        return [(ob[0], ob[1], ob[3], ob[4]), self.k['user']]

    def ignores(self, t, part):
        """Whether part (0 the station, 1 where its user stands) may overlap t.
        A kiln stands among small plants (Patrick, B on #2553). A salt vein is
        set into rock, as Skyrim's veins are, and may run through plants; the
        miner's standing place takes nothing."""
        if t['into']:
            return True
        if self.k.get('plants') and t['plant']:
            return True
        if self.k.get('embedded') and part == 0 and (t['rock'] or t['plant']):
            return True
        return False

    def touching(self, close, mine, boxes, zlo, zhi):
        for t in close:
            if t['into'] or t['hi'] < zlo or t['lo'] > zhi:
                continue
            for part, (m, mb) in enumerate(zip(mine, boxes)):
                if self.ignores(t, part) or not overlaps(mb, t):
                    continue
                if (t['shape'].touches(m, mb, zlo, zhi) if t.get('shape') else wb.overlap(m, t['outline'])):
                    return 'touches %s (%s)' % (t['edid'], t['ref'])
        return None

    def inside_rock(self, close, px, py, z):
        for t in close:
            if not t['rock'] or t['hi'] < z or t['lo'] > z + CLEAR_ABOVE:
                continue
            x0, y0, x1, y1 = t['box']
            if px < x0 or px > x1 or py < y0 or py > y1:
                continue
            if wb.overlap([(px - 1, py - 1), (px + 1, py - 1), (px + 1, py + 1), (px - 1, py + 1)], t['outline']):
                return True
        return False

    def floor_possible(self, x, y, a, ob):
        """Cheap necessary conditions for indoor positions. Use only
        points checked by check() itself, even on a non-centred grid."""
        key = (a, tuple(ob))
        samples = self.probes.get(key)
        if samples is None:
            boxes = [self.k['user']] if self.k.get('embedded') else self.boxes(ob)
            floors = []
            for box in boxes:
                points = list(grid(*box, self.k.get('sample', SAMPLE)))
                floors.extend(wb.turn_xy(*points[i], a) for i in (0, -1))
            back = []
            if self.k.get('wall'):
                by = ob[4] + self.k['wall']
                back = [wb.turn_xy(lx, by, a) for lx, _ in grid(ob[0] + 8.0, by, ob[3] - 8.0, by, SAMPLE)]
            samples = self.probes[key] = (floors, back)

        floors, back = samples
        flat = self.k['flat']
        lo, hi = math.inf, -math.inf
        for dx, dy in floors:
            g = self.ground.at(x + dx, y + dy, self.zref)
            if g is None:
                return False
            lo = min(lo, g)
            hi = max(hi, g)
            # Keep check()'s order of subtraction even at the slope limit.
            if hi - lo > flat or lo < self.zref - self.storey or hi > self.zref + self.storey + flat:
                return False

        # The final floor may be lower than lo by at most flat. If a
        # point behind the station is walkable for that whole interval,
        # the back cannot be against a wall. Leave ties to the full check.
        for dx, dy in back:
            g = self.ground.at(x + dx, y + dy, lo)
            if g is not None and abs(g - lo) + flat < self.storey:
                return False
        return True

    def check(self, x, y, a, ob):
        # Rotate once per heading. Translation preserves the extrema
        # and uses the same addition as wb.rect, even across a cell edge.
        key = (a, tuple(ob))
        if key not in self.footprints:
            corners = [wb.rect(0, 0, a, bx) for bx in self.boxes(ob)]
            self.footprints[key] = corners, [box_of(m) for m in corners]
        corners, bounds = self.footprints[key]
        mine = [[(x + dx, y + dy) for dx, dy in part] for part in corners]
        boxes = [(x + l, y + b, x + r, y + t) for l, b, r, t in bounds]
        close = self.near(boxes)
        # A thing high and low enough to be in the way at any floor the spot
        # may have is looked at before the ground, which costs far more. The
        # same test runs again below at the floor the spot has.
        hit = self.touching(close, mine, boxes, self.zref + self.storey + CLEAR_BELOW,
                            self.zref - self.storey + CLEAR_ABOVE)
        if hit:
            return None, hit
        lo = hi = None
        flat = self.k['flat']
        storey = self.storey
        step = self.k.get('sample', SAMPLE)
        embedded = self.k.get('embedded')
        # A vein's ground is only the miner's standing place; the vein itself
        # is looked at after, against that floor.
        key = (a, tuple(ob))
        samples = self.sample_offsets.get(key)
        if samples is None:
            sampled = [self.k['user']] if embedded else self.boxes(ob)
            samples = self.sample_offsets[key] = [wb.turn_xy(lx, ly, a) for box in sampled
                                                  for lx, ly in grid(*box, step)]
        for dx, dy in samples:
            z, path = self.ground.under(x + dx, y + dy, self.zref)
            if z is None:
                return None, 'off the navmesh'
            if path and self.outdoors and not self.k.get('roads'):
                return None, 'on a road or street (a preferred path of the navmesh)'
            if self.water is not None and z < self.water + DRY:
                return None, 'in the water'
            if lo is None or z < lo:
                lo = z
            if hi is None or z > hi:
                hi = z
            if hi - lo > flat:
                return None, 'the ground runs %.0f to %.0f' % (lo, hi)
            if lo < self.zref - storey or hi > self.zref + storey + flat:
                return None, 'its ground is more than %d from the anchor\'s height' % storey
        z = lo
        if abs(z - self.zref) > storey:
            return None, 'its ground is %.0f from the anchor\'s height' % (z - self.zref)
        if embedded:
            # Every part of the vein lies on ground no lower than its own
            # underside and above the water, or inside a rock or cliff.
            x0, y0, x1, y1 = ob[0], ob[1], ob[3], ob[4]
            for lx, ly in grid(x0, y0, x1, y1, step):
                dx, dy = wb.turn_xy(lx, ly, a)
                px, py = x + dx, y + dy
                g = self.ground.at(px, py, z)
                if g is None or abs(g - z) > self.storey:
                    if not self.inside_rock(close, px, py, z):
                        return None, 'the vein hangs over nothing'
                    continue
                if g < z - VEIN_DEPTH:
                    return None, 'the vein hangs over a drop'
                if self.water is not None and g < self.water + DRY:
                    return None, 'the vein lies in the water'
        if self.k.get('wall') and not self.outdoors and not self.against_wall(x, y, a, ob, z):
            return None, 'its back is not against a wall'
        hit = self.touching(close, mine, boxes, z + CLEAR_BELOW, z + CLEAR_ABOVE)
        if hit:
            return None, hit
        return (z, lo, hi), 'clear'

    def against_wall(self, x, y, a, ob, z):
        """Whether the station's back, the side away from where its user
        stands, is against a wall (#9501): all along it, the kind's wall
        units behind it, there is no navmesh at its floor. The navmesh is cut
        round every wall and everything solid, so where it stops nobody
        walks."""
        back = ob[4] + self.k['wall']
        for lx, _ in grid(ob[0] + 8.0, back, ob[3] - 8.0, back, SAMPLE):
            dx, dy = wb.turn_xy(lx, back, a)
            g = self.ground.at(x + dx, y + dy, z)
            if g is not None and abs(g - z) <= self.storey:
                return False
        return True

    def nearest(self, x, y, a, z, ob):
        """The nearest solid thing to a station at x, y turned a on floor z,
        and how far: (distance, thing), or (1e9, None) with none. Looked
        for within MARGIN first, which is all a refused spot needs and far
        cheaper among models' triangles; the same answer as looking
        everywhere, which only a spot with nothing that near needs (#4673)."""
        got = self._nearest(x, y, a, z, ob, MARGIN)
        return got if got[1] is not None else self._nearest(x, y, a, z, ob, 1e9)

    def _nearest(self, x, y, a, z, ob, bound):
        best, best_i = (bound, None), None
        x0, y0, x1, y1 = ob[0], ob[1], ob[3], ob[4]
        c, s = math.cos(a), math.sin(a)
        # Nothing is nearer the station than it is to the station's upright
        # box in the world, so the things are looked at nearest that box
        # first, and none further off than the nearest found so far: a
        # model's triangles cost far more to measure than an outline's
        # corners (#4673). Of two as near, the one listed first is named, as
        # when every thing was looked at in turn.
        wx = [x + lx * c + ly * s for lx, ly in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        wy = [y - lx * s + ly * c for lx, ly in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        bx0, by0, bx1, by1 = min(wx), min(wy), max(wx), max(wy)
        # Within a bound, only the things whose bounds come that near, by the
        # spot's index of the floor.
        ids = (self.ids([(bx0 - bound, by0 - bound, bx1 + bound, by1 + bound)]) if bound < 1e8
               else range(len(self.things)))
        order = []
        for i in ids:
            t = self.things[i]
            if not t['solid'] or self.ignores(t, 0) or t['hi'] < z + CLEAR_BELOW or t['lo'] > z + CLEAR_ABOVE:
                continue
            b = t['box']
            order.append((math.hypot(max(b[0] - bx1, 0, bx0 - b[2]), max(b[1] - by1, 0, by0 - b[3])), i, t))
        order.sort(key=lambda o: (o[0], o[1]))
        for low, i, t in order:
            if low > best[0]:
                break
            if t.get('shape'):
                # The nearest of what its model draws at the heights the
                # station is measured at (#4673).
                d = t['shape'].distance(x, y, a, (x0, y0, x1, y1), z + CLEAR_BELOW, z + CLEAR_ABOVE, best[0] + 1e-9)
                if d is not None and (d < best[0] or (d == best[0] and (best_i is None or i < best_i))):
                    best, best_i = (d, t), i
                continue
            for p in t['outline']:
                dx, dy = p[0] - x, p[1] - y
                lx, ly = dx * c - dy * s, dx * s + dy * c
                ex = max(x0 - lx, 0, lx - x1)
                ey = max(y0 - ly, 0, ly - y1)
                d = math.hypot(ex, ey)
                if d < best[0] or (d == best[0] and (best_i is None or i < best_i)):
                    best, best_i = (d, t), i
        return best


def grid(x0, y0, x1, y1, step):
    nx, ny = max(2, int((x1 - x0) / step) + 1), max(2, int((y1 - y0) / step) + 1)
    for i in range(nx):
        for j in range(ny):
            yield x0 + (x1 - x0) * i / (nx - 1), y0 + (y1 - y0) * j / (ny - 1)


# ------------------------------------------------------------ the cell gate --

class CellGate(object):
    """Whether a copy of Bethesda's own CELL or WRLD record in the content
    plugin changes anything in the game."""

    def __init__(self, order, data, scan):
        self.order, self.data, self.scan = order, data, scan
        self.ci = [n for _, n in order].index(CONTENT)
        self.readers, self.tables, self.memo = {}, {}, {}

    def reader(self, pi):
        if pi not in self.readers:
            path, name = self.order[pi]
            src = last.Plugin(path, name, pi)
            self.readers[pi] = (src, {(e.tag, src.gid(e.fid)): e for e in src.walk({b'CELL', b'WRLD'})})
        return self.readers[pi]

    def strings(self, src, kind):
        if (src.name, kind) not in self.tables:
            self.tables[(src.name, kind)] = last.string_table(self.data, src.name, kind)
        return self.tables[(src.name, kind)]

    def canon(self, pi, tag, k):
        src, entries = self.reader(pi)
        e = entries.get((tag, k))
        rn = last.Renumber()
        rn.masters = [m.lower() for m in MASTERS]
        try:
            return sorted(last.copy_record(src, e, rn, self.strings, '%s %s' % (src.name, tag.decode())))
        except (ValueError, SystemExit):
            return None

    def judge(self, tag, k):
        """(ok, words)."""
        if (tag, k) in self.memo:
            return self.memo[(tag, k)]
        names = [n for _, n in self.order]
        carriers = [pi for pi in self.scan.carriers.get((tag, k), []) if names[pi] != CONTENT]
        if k[0] not in [m.lower() for m in MASTERS]:
            out = (False, 'a record of %s, which is not a master of the content plugin' % k[0])
        elif not carriers:
            out = (False, 'in no plugin')
        else:
            later = [names[pi] for pi in carriers if pi > self.ci]
            if later:
                out = (True, 'carried after the content plugin by %s, so the copy never wins' % later[-1])
            else:
                masters = [pi for pi in carriers if names[pi] in MASTERS]
                win = carriers[-1]
                if names[win] in MASTERS:
                    out = (True, 'won by %s, Bethesda\'s own' % names[win])
                else:
                    mine = self.canon(masters[-1], tag, k)
                    theirs = self.canon(win, tag, k)
                    if mine is not None and mine == theirs:
                        out = (True, 'won by %s, the same as %s field for field' % (names[win], names[masters[-1]]))
                    else:
                        out = (False, '%s changes it before the content plugin' % names[win])
        self.memo[(tag, k)] = out
        return out


# ------------------------------------------------------------------- main ----

def boards_from(gm_text):
    """The notice boards the server stands (#2516): {town: (space key, x, y)}."""
    out = {}
    block = gm_text[gm_text.find('var BOARD_SITES = {'):]
    block = block[:block.find('};')]
    for m in re.finditer(r"(\w+):\s*\{ cell: '([0-9a-f]+):([^']+)', pos: \[([^\]]+)\]", block):
        x, y = [float(v) for v in m.group(4).split(',')[:2]]
        out[m.group(1)] = ((m.group(3).lower(), int(m.group(2), 16)), x, y)
    return out


# THE NOTICE BOARDS (#6623). The server stands a board at each spot in
# property.ts's BOARD_SITES (#2516), the points Djinn read off in the game on
# 22 September; nobody checked them against the ground (property.ts: "The
# verification is somebody standing on each one, and it is not done"). A
# tester found Riften's across the walkway. The board is ThornswoodMessageBoard,
# turned facing + 180 so that it faces its reader (boardAngle), which puts its
# reader on its own +y side; its drop box sits on its shelf, inside its outline.
#
# A board is not a station, so it has its own measure (board_check). A
# station's user works at it and must not stand in the road; a board's reader
# stops to read it, and a town's readers stand in its street, as they do at
# every board in Skyrim. So the board itself stands on no street, which is what
# the tester saw wrong, and its reader stands on walkable ground, the street
# allowed. Its back may overhang the navmesh's edge, as a board set against a
# wall or a verge does, but its front, where it meets its reader, is on
# walkable ground; it stands among small plants, the way the kiln may. Judged
# by the stations' own measure, every one of the nine failed, Riften's nearest
# clear spot was 1,296 units off in a backyard, and five had none within
# 1,600. Nothing here moves a board: property.ts does, from this measure.
BOARD_BASE = 0x593B
BOARD = {'user': (-35.0, 80.0, 35.0, 140.0), 'flat': 16.0, 'lean': 24.0, 'reach': 1600, 'step': 32,
         'plants': True}


def board_sites_from(gm_text):
    """The notice boards' spots: {town: (space key, [x, y, z], reader's facing)}."""
    out = {}
    block = gm_text[gm_text.find('var BOARD_SITES = {'):]
    block = block[:block.find('};')]
    for g in re.finditer(r"(\w+):\s*\{ cell: '([0-9a-f]+):([^']+)', pos: \[([^\]]+)\], facing: ([-0-9.]+)", block):
        out[g.group(1)] = ((g.group(3).lower(), int(g.group(2), 16)), [float(v) for v in g.group(4).split(',')],
                           float(g.group(5)))
    return out


def street_share(ground, x, y, a, z, box):
    """How many of the samples under box, turned a at x, y, lie on a preferred
    path of the navmesh, and how many lie on no navmesh: (on a path, off, samples)."""
    on = off = n = 0
    for lx, ly in grid(box[0], box[1], box[2], box[3], SAMPLE):
        dx, dy = wb.turn_xy(lx, ly, a)
        g, path = ground.under(x + dx, y + dy, z)
        n += 1
        if g is None:
            off += 1
        elif path:
            on += 1
    return on, off, n


def board_check(spot, x, y, a, ob):
    """Whether a board turned a at x, y stands clear by the boards' measure:
    ((z,), 'clear', the nearest solid thing) or (None, why, None)."""
    ground, zref = spot.ground, spot.zref
    zs = []
    for lx, ly in grid(ob[0], ob[1], ob[3], ob[4], SAMPLE):
        dx, dy = wb.turn_xy(lx, ly, a)
        g, path = ground.under(x + dx, y + dy, zref)
        if path:
            return None, 'on a road or street (a preferred path of the navmesh)', None
        if g is not None:
            zs.append(g)
    front = []
    for lx, ly in grid(ob[0], ob[4], ob[3], ob[4], SAMPLE):
        dx, dy = wb.turn_xy(lx, ly, a)
        g, path = ground.under(x + dx, y + dy, zref)
        if g is None:
            return None, 'its front is off the navmesh', None
        front.append(g)
    if max(front) - min(front) > BOARD['flat'] or max(zs) - min(zs) > BOARD['lean']:
        return None, 'the ground runs %.0f to %.0f' % (min(zs), max(zs)), None
    z = min(front)
    if abs(z - zref) > STOREY:
        return None, 'its ground is more than %d from the board\'s height' % STOREY, None
    if spot.water is not None and z < spot.water + DRY:
        return None, 'in the water', None
    for lx, ly in grid(*BOARD['user'], SAMPLE):
        dx, dy = wb.turn_xy(lx, ly, a)
        g, path = ground.under(x + dx, y + dy, z)
        if g is None or abs(g - z) > BOARD['flat']:
            return None, 'its reader would stand off walkable ground', None
    dist, near = spot.nearest(x, y, a, z, ob)
    if near and dist < MARGIN:
        return None, 'under %d units from %s (%s)' % (MARGIN, near['edid'], near['ref']), None
    return (z,), 'clear', ({'edid': near['edid'], 'ref': near['ref'], 'units': round(dist)} if near else None)


def judge_board(town, sp, pos, facing, ob, ground, stuff, water, cell_water=None):
    """One board: what its spot is now, and the nearest clear one, by
    board_check. cell_water(x, y) gives the water at a spot, or None for the
    world's."""
    x, y, z = pos
    spot = Spot(BOARD, ground, stuff, z, water, True)
    box = (ob[0], ob[1], ob[3], ob[4])

    def one(px, py, a):
        if cell_water:
            w = cell_water(px, py)
            spot.water = w if w is not None else water
        return board_check(spot, px, py, a, ob)

    a0 = math.radians(facing + 180.0)
    got, why, near = one(x, y, a0)
    b_on, b_off, b_n = street_share(ground, x, y, a0, z, box)
    r_on, r_off, r_n = street_share(ground, x, y, a0, z, BOARD['user'])
    row = {'where': town, 'pos': [round(v, 1) for v in pos], 'facing': norm_deg(facing),
           'asItStands': why, 'boardOnStreet': [b_on, b_n], 'boardOffNavmesh': [b_off, b_n],
           'readerOnStreet': [r_on, r_n], 'readerOffNavmesh': [r_off, r_n]}
    if got:
        row['clear'] = True
        row['nearest'] = near
        return row
    row['clear'] = False
    reach, step = BOARD['reach'], BOARD['step']
    tries = []
    for t in TURNS:
        for dx in range(-reach, reach + 1, step):
            for dy in range(-reach, reach + 1, step):
                d = math.hypot(dx, dy)
                if 0 < d <= reach or (d == 0 and t):
                    tries.append((d + (0 if t == 0 else TURN_COST), t, dx, dy))
    tries.sort()
    refused = {}
    for score, t, dx, dy in tries:
        px, py = x + dx, y + dy
        g2, w2, n2 = one(px, py, a0 + math.radians(t))
        if g2:
            row['nearestClear'] = {'pos': [round(px, 1), round(py, 1), round(g2[0], 1)],
                                   'facing': norm_deg(facing + t), 'fromSpot': round(math.hypot(dx, dy)),
                                   'nearest': n2}
            break
        k = re.sub(r' \(.*\)$|[-0-9]+', '#', w2) if not w2.startswith('touches') else w2.split(' (')[0]
        refused[k] = refused.get(k, 0) + 1
    else:
        row['nearestClear'] = None
    row['refusedOnTheWay'] = dict(sorted(refused.items(), key=lambda kv: (-kv[1], kv[0]))[:8])
    return row


def norm_deg(a):
    return round(((a % 360) + 360) % 360, 2)


def start_worker(names, bases, cells, order, data, scan, crops, benches, boards, skip):
    # Only the decoded tables cross process boundaries. Each worker opens
    # its own model archives and cell readers when it first needs them.
    global worker
    world = wb.World([])
    world.names, world.bases, world.cells = names, bases, cells
    world.shapes = model_shapes.Models(data, [name for path, name in order])
    CROPS.update(crops)
    worker = world, scan, CellGate(order, data, scan), benches, boards, skip


def try_site(job):
    s, kind, anchors, ob, chair_ob = job
    world, scan, gate, benches, boards, skip = worker
    answers = []
    world.shaped = {}
    for k, r in anchors:
        r = scan.refs.get(k, r)
        answer = search(s, kind, r, world, scan, gate, benches, boards, {}, ob, skip, chair_ob)
        if isinstance(answer, str):
            answers.append(answer)
            continue
        # The table only names the neighbour. Leave its model here.
        near = answer[7]
        if near:
            answer = answer[:7] + ({'edid': near['edid'], 'ref': near['ref']},) + answer[8:]
        answers.append(answer)
        break
    # The archive cache outlives one job. A shared well might later be
    # skipped, so return diagnostics only for this site's measurements.
    missed = {world.bases[scan.refs[k]['base']][5].lower() for k, ok in world.shaped.items() if not ok}
    return answers, world.shaped, {m: world.shapes.unread[m] for m in missed if m in world.shapes.unread}


def measure_sites(candidates, world, gate, bases, benches, boards, skip):
    jobs = {}
    for site, anchors in candidates.items():
        s = SITES[site]
        if not anchors or s.get('desk'):
            continue
        kind = dict(KINDS[s['kind']], **s.get('widen', {}))
        chair = bases[kind['chair']][2] if kind.get('chair') else None
        jobs[site] = s, kind, anchors, bases[s['kind']][2], chair
    cpus = getattr(os, 'process_cpu_count', os.cpu_count)() or 1
    if hasattr(os, 'sched_getaffinity'):
        cpus = min(cpus, len(os.sched_getaffinity(0)))
    count = min(8, len(jobs), cpus)
    if count < 2:
        return {}
    # Start the widest grids first so a large search at one anchor
    # does not hold up the pool after the smaller ones finish. The caller
    # still chooses stations in their original order.
    def trials(site):
        _, kind, anchors, _, _ = jobs[site]
        turns = sum(len(turns_of(kind, r['space'][0] == 'cell')) for _, r in anchors)
        return (1 + 2 * kind['reach'] // kind['step']) ** 2 * turns

    sites = sorted(jobs, key=trials, reverse=True)
    inputs = (world.names, world.bases, world.cells, gate.order, gate.data, gate.scan,
              CROPS, benches, boards, skip)
    with ProcessPoolExecutor(count, initializer=start_worker, initargs=inputs) as pool:
        return dict(zip(sites, pool.map(try_site, (jobs[site] for site in sites))))


def independent(kind, r, ob, prior, answer):
    """Could an earlier station change any rejection, or the winner's
    nearest neighbour? Enclose both rotated footprints at every offset,
    plus the required gap. If in doubt, repeat with prior stations in
    place. A desk also has to clear its own offset chair."""
    if not prior:
        return True
    if kind.get('chair') or kind.get('at'):
        return False
    boxes = ((ob[0], ob[1], ob[3], ob[4]), kind['user'])
    radius = max(math.hypot(x, y) for box in boxes for x in box[::2] for y in box[1::2])
    # Adding a station can rule out a spot but cannot turn an earlier
    # refusal into a winner. Only a failed search reports every refusal.
    if isinstance(answer, str):
        ax, ay = r['pos'][:2]
        reach, gap = kind['reach'], MARGIN
    else:
        ax, ay = answer[:2]
        reach, gap = 0, max(MARGIN, answer[6])
    limit = reach + radius + gap + 1
    for t in prior:
        if 'at' in t and math.hypot(t['at'][0] - ax, t['at'][1] - ay) <= reach + STATION_APART:
            return False
        x0, y0, x1, y1 = t['box']
        if math.hypot(max(0, x0 - ax, ax - x1), max(0, y0 - ay, ay - y1)) <= limit:
            return False
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--out', default=os.path.join(ROOT, 'game', 'data', 'station-sites.json'))
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()

    lo_doc = json.load(io.open(os.path.join(ROOT, 'game', 'data', 'last-plugin.json'), encoding='utf-8'))
    lo = lo_doc['loadOrder']
    order = [(own_plugins.plugin_path(args.data, n), n) for n in lo]
    missing = [n for p, n in order if not os.path.isfile(p)]
    if missing:
        print('STOP. %d plugin(s) of the load order are not there: %s' % (len(missing), ', '.join(missing[:6])))
        return 1
    plugins = [wb.Plugin(p, n) for p, n in order]
    stop = wb.collection_stop(plugins, [CONTENT], args.data)
    if stop:
        print(stop)
        return 2
    # Last's verified door edits retain the placement and may disable an old
    # bar. Measure the world as if the original obstacles were still present.
    # Floor items and hold-only resources switched off by Last are counted
    # separately. Any unaccounted placement stops the measurement.
    door_fields = ('gatesUnlocked', 'riftwealdUnlocked', 'claimableDoorsUnlocked',
                   'authoredDoorsUnlocked', 'authoredDoorsDirectActivation')
    door_edits = {ref for key in door_fields for ref in (lo_doc.get(key) or [])}
    passage = lo_doc.get('cisternPassage') or {}
    door_edits.update(passage.get('enabled') or [])
    door_edits.update(passage.get('disabled') or [])
    # What Kolbjorn Barrow's dig leaves on and off (#9740, #9928).
    door_edits.update(ref for refs in (lo_doc.get('kolbjornDig') or {}).values() for ref in refs)
    # The Dawnstar Sanctuary's black door and the talking door in front of it (#9516).
    door_edits.update(ref for refs in (lo_doc.get('dawnstarSanctuary') or {}).values() for ref in refs)
    # The pine Update.esm stands in the road outside Solitude (#9520).
    door_edits.update(ref for refs in (lo_doc.get('keptSwitchOffs') or {}).values() for ref in refs)
    # The gates only a stopped quest opens (#9953).
    door_edits.update(ref for refs in (lo_doc.get('questGates') or {}).values() for ref in refs)
    floor_off = int((lo_doc.get('floorItems') or {}).get('off') or 0) + len((lo_doc.get('holdOnly') or {}).get('off') or [])
    ore_swaps = {row['ref'] for key in ('holdOnly', 'onePlace')
                 for row in (lo_doc.get(key) or {}).get('swapped', [])}
    with open(os.path.join(ROOT, 'game', 'data', 'new-seams.json'), encoding='utf-8') as f:
        seam_ids = {row['id'] for row in json.load(f)['seams']}
    # The Dwemer wreckage (#8415) is placed new, where a scrap piece lay in a Dwarven
    # ruin's room; no station is measured there, and one that is stops below.
    # What Thornswood-Last.esp switches off, the floor items (#3077), the
    # hold-only plants and ores outside their hold (#3150), is never in the game: the server's reader
    # never makes an initially disabled reference. So none of it is in a
    # station's way (#4673: a pair of shoes on Falion's floor in Morthal, the
    # bottles on the Jarl of Falkreath's shelf, counted as solid).
    last_off = set()
    wreckage = {row['ref']: row['cell'] for row in (lo_doc.get('dwemerWreckage') or {}).get('wreckage', [])}
    for n in OURS_AFTER:
        # Made in the Data folder from its recipe since #2791 (own_plugins.py).
        pl = wb.Plugin(own_plugins.plugin_path(args.data, n), n)
        placed = []
        pl.walk(lambda tag, p, size, flags, fid, w, c: placed.append((fid, flags)) if tag == b'REFR' else None,
                tops={b'WRLD', b'CELL'})
        named, off, seen_doors, seen_swaps, seen_seams = [], 0, set(), set(), set()
        seen_wreckage = set()
        other_live = set(lo_doc[key]['ref'] for key in ('harmugstahlChestLight', 'folgunthurIvoryClaw', 'harmugstahlCollision')
                         if lo_doc.get(key))
        seen_live = set()
        gate_off = lo_doc.get('ysgramorGateOff')
        seen_gate = False
        for fid, flags in placed:
            i = fid >> 24
            desc = '%x:%s' % (fid & 0xFFFFFF, pl.masters[i]) if i < len(pl.masters) else None
            if n == 'Thornswood-Last.esp' and desc in door_edits and not flags & DELETED:
                seen_doors.add(desc)
                continue
            if n == 'Thornswood-Last.esp' and not flags & (DELETED | DISABLED):
                identity = desc or ('%x:%s' % (fid & 0xFFFFFF, n) if i == len(pl.masters) else None)
                if identity in other_live and identity not in seen_live:
                    seen_live.add(identity)
                    continue
                if desc in ore_swaps:
                    seen_swaps.add(desc)
                    continue
                if i == len(pl.masters) and (fid & 0xFFFFFF) in seam_ids:
                    seen_seams.add(fid & 0xFFFFFF)
                    continue
                if identity in wreckage:
                    seen_wreckage.add(identity)
                    continue
            if n == 'Thornswood-Last.esp' and desc and flags & DISABLED and not flags & DELETED:
                if desc == gate_off and not seen_gate:
                    seen_gate = True
                    continue
                off += 1
                last_off.add(desc)
                continue
            named.append(desc or '%08X (its own)' % fid)
        if named:
            print('STOP. %s has %d unaccounted placed reference(s) (%s); this table would have to read it.'
                  % (n, len(named), ', '.join(named[:6])))
            return 1
        if n == 'Thornswood-Last.esp' and seen_doors != door_edits:
            print('STOP. %s is missing door edits recorded in last-plugin.json (%s); rebuild it first.'
                  % (n, ', '.join(sorted(door_edits - seen_doors)[:6])))
            return 1
        if n == 'Thornswood-Last.esp' and (seen_swaps != ore_swaps or seen_seams != seam_ids):
            print('STOP. %s does not match the recorded ore swaps and placed seams; rebuild it first.' % n)
            return 1
        if n == 'Thornswood-Last.esp' and seen_wreckage != set(wreckage):
            print('STOP. %s does not match the recorded Dwemer wreckage; rebuild it first.' % n)
            return 1
        if n == 'Thornswood-Last.esp' and gate_off and not seen_gate:
            print('STOP. %s is missing the disabled Ysgramor gate.' % n)
            return 1
        if n == 'Thornswood-Last.esp' and seen_live != other_live:
            print('STOP. %s is missing active placements (%s).' % (n, ', '.join(sorted(other_live - seen_live))))
            return 1
        if n == 'Thornswood-Last.esp' and off != floor_off:
            print('STOP. %s switches off %d floor item(s) or hold-only plant(s) and ore(s), and last-plugin.json '
                  'says %d; rebuild it first.'
                  % (n, off, floor_off))
            return 1
    print('The load order: %d plugins, game\\data\\last-plugin.json\'s; %s read from game\\content for its '
          'station records only' % (len(plugins), CONTENT))
    world = wb.World(plugins)
    # Each thing near a station is what its model draws, read from the Data
    # folder's archives and loose meshes (#4673, model_shapes.py).
    world.shapes = model_shapes.Models(args.data, lo)

    bases = {}
    for kind, k in KINDS.items():
        src = k.get('plugin', CONTENT)
        b = world.bases.get((src.lower(), k['base']))
        if not b or b[1] != k['edid'] or b[4] != src or not b[2]:
            print('STOP. %x:%s is not %s in %s' % (k['base'], src, k['edid'], src))
            return 1
        bases[kind] = b
    station_bases = {(k.get('plugin', CONTENT).lower(), k['base']) for k in KINDS.values()}

    harvests = json.load(io.open(os.path.join(ROOT, 'game', 'data', 'harvests.json'), encoding='utf-8'))
    CROPS.update(key_of(c) for c in harvests['crops'])
    benches = json.load(io.open(os.path.join(ROOT, 'game', 'data', 'woodworking-benches.json'),
                                encoding='utf-8'))['benches']
    gm_text = gamemode_source.built(gamemode_source.SOURCE)
    boards = boards_from(gm_text)
    board_sites = board_sites_from(gm_text)
    if set(board_sites) != set(boards):
        print('STOP. property.ts\'s BOARD_SITES gives %d boards with a facing and %d in all.'
              % (len(board_sites), len(boards)))
        return 1

    # Every chopping block, boat and crop plot out of doors, which the rules
    # choose anchors among, and the explicit anchors and points.
    pool_bases = set(CROPS)
    for k, b in world.bases.items():
        if (b[0] == 'FURN' and b[1].startswith(BLOCK)) or BOAT.search(b[1]):
            pool_bases.add(k)
    keys = set()
    for s in SITES.values():
        for f in ('point',):
            if s.get(f):
                keys.add(key_of(s[f]))
        for a in s.get('anchors', ()):
            keys.add(key_of(a))
    first = Scan(plugins, world, keys, set(), set(), pool_bases)
    fails = []
    skipped = {}
    candidates = {}
    for site, s in sorted(SITES.items()):
        got = anchors_for(site, s, world, first, benches)
        if isinstance(got, str) and got.startswith('left out: '):
            got = got[len('left out: '):]
            skipped[site] = {'kind': s['kind'], 'where': s['where'], 'triedAnchors': [], 'why': got}
            print('  %-18s LEFT OUT. %s' % (site, got))
            continue
        if isinstance(got, str) and got.startswith('no ') and ' stands in the open world within ' in got:
            # The rule gives this town no anchor at all: left out, and why.
            skipped[site] = {'kind': s['kind'], 'where': s['where'], 'triedAnchors': [], 'why': got}
            print('  %-18s LEFT OUT. %s' % (site, got))
            continue
        if isinstance(got, str):
            fails.append('%s: %s' % (site, got))
            print('  %-18s STOP. %s' % (site, got))
            continue
        candidates[site] = got
    regions, interiors = set(), set()
    for site, cands in candidates.items():
        for k, r in cands:
            if r['space'][0] == 'world':
                gx, gy = int(r['pos'][0] // 4096), int(r['pos'][1] // 4096)
                for x in range(gx - 1, gx + 2):
                    for y in range(gy - 1, gy + 2):
                        regions.add((r['space'][1], x, y))
            else:
                interiors.add(r['space'][1])
    for site in candidates:
        for k, r in candidates[site]:
            keys.add(k)
    for sp, pos, _ in board_sites.values():
        gx, gy = int(pos[0] // 4096), int(pos[1] // 4096)
        for x in range(gx - 1, gx + 2):
            for y in range(gy - 1, gy + 2):
                regions.add((sp, x, y))
    wrecked = sorted(ref for ref, cell in wreckage.items() if key_of(cell) in interiors)
    if wrecked:
        print('STOP. Thornswood-Last.esp places Dwemer wreckage in a room a station is measured in (%s); '
              'this table would have to read it.' % ', '.join(wrecked[:6]))
        return 1
    del first
    scan = Scan(plugins, world, keys, regions, interiors, set())
    # The two scans are complete. Keep the provenance for the table, but
    # free the raw plugin bytes before workers open their model archives.
    built_against = [{'name': pl.name, 'size': pl.size, 'sha256': pl.sha256}
                     for pl in plugins if pl.name != CONTENT]
    world.plugins = []
    del plugins
    gate = CellGate(order, args.data, scan)
    skip = {k for k, x in scan.refs.items() if k[0] == OWN and x['base'] in station_bases} | {key_of(d) for d in last_off}

    trials = measure_sites(candidates, world, gate, bases, benches, boards, skip)
    rows = {}
    taken = {}   # space -> the stations already chosen
    placed = {}   # site -> where it stands, as an anchor for a site set at it
    buckets = []   # (space, x, y, site) of each well bucket already chosen
    for site in sorted(candidates):
        s = SITES[site]
        # A site may widen its kind's search for itself (widen), as the six the
        # no-road rule (#9007) left with no spot do.
        kind = dict(KINDS[s['kind']], **s.get('widen', {}))
        say = '  %-18s ' % site
        passed = []
        found = None
        if s['kind'] == 'well':
            # Two wells side by side are one place to draw water: the second
            # shares the first one's bucket rather than standing another beside it.
            r = candidates[site][0][1]
            near = [(math.hypot(r['pos'][0] - x, r['pos'][1] - y), other) for sp, x, y, other in buckets
                    if sp == r['space']]
            near = [n for n in near if n[0] < WELL_SHARED]
            if near:
                d, other = min(near)
                why = 'it shares the bucket of %s, %d units away' % (other, round(d))
                skipped[site] = {'kind': s['kind'], 'where': s['where'], 'triedAnchors': [], 'why': why}
                print(say + 'LEFT OUT. ' + why)
                continue
        if s.get('desk'):
            # A writing chair stands at the study desk this run placed in its
            # hall (sorted, 'study' comes before 'write'), and that desk is
            # not in its way: the chair's outline runs under it.
            r = placed.get(s['desk'])
            if not r:
                why = 'the study desk it stands at, %s, is left out' % s['desk']
                skipped[site] = {'kind': s['kind'], 'where': s['where'], 'triedAnchors': [], 'why': why}
                print(say + 'LEFT OUT. ' + why)
                continue
            got = search(s, kind, r, world, scan, gate, benches, boards, taken_but(taken, r), bases[s['kind']][2],
                         skip)
            if isinstance(got, str):
                passed.append({'anchor': r['label'], 'why': got})
            else:
                found = (None, r, got)
        answers = []
        if site in trials:
            answers, measured, unread = trials[site]
            world.__dict__.setdefault('shaped', {}).update(measured)
            world.shapes.unread.update(unread)
        ob = bases[s['kind']][2]
        for i, (k, r) in enumerate(candidates[site]):
            r = scan.refs.get(k, r)
            if i < len(answers) and independent(kind, r, ob, taken.get(r['space']), answers[i]):
                got = answers[i]
            else:
                got = search(s, kind, r, world, scan, gate, benches, boards, taken, ob, skip,
                             bases[kind['chair']][2] if kind.get('chair') else None)
            if isinstance(got, str):
                passed.append({'anchor': world.desc(k), 'why': got})
                continue
            found = (k, r, got)
            break
        if not found:
            # Left out, and why, measured: the same as a town the benches skip
            # (#516). Nothing is placed where the measure refuses every spot.
            skipped[site] = {'kind': s['kind'], 'where': s['where'], 'triedAnchors': passed}
            print(say + 'LEFT OUT. no anchor of its rule has a clear spot beside it')
            for p in passed:
                print('      %s: %s' % (p['anchor'], p['why']))
            continue
        k, r, (x, y, z, a, glo, ghi, dist, near, dx, dy, t, ck, words, outline) = found
        b = world.bases.get(r['base'])
        space = r['space']
        mine = thing('the %s at %s' % (kind['name'], s['where']), 'another station (#2553)', outline, z - 40, z + 300,
                     True)
        mine['at'] = (x, y)
        taken.setdefault(space, []).append(mine)
        placed[site] = {'pos': (x, y, z), 'rot': (0.0, 0.0, a), 'space': space, 'thing': mine,
                        'base': (KINDS[s['kind']].get('plugin', CONTENT).lower(), KINDS[s['kind']]['base']),
                        'by': KINDS[s['kind']].get('plugin', CONTENT), 'touched': [],
                        'label': site_ref(site, s)}
        if s['kind'] == 'well':
            buckets.append((space, x, y, site))
        cinfo = scan.cellinfo.get((b'CELL', ck), {})
        row = {
            'kind': s['kind'],
            'where': s['where'],
            'ref': site_ref(site, s),
            'base': '%x:%s' % (KINDS[s['kind']]['base'], KINDS[s['kind']].get('plugin', CONTENT)),
            'anchor': world.desc(k) if k else r['label'],
            'anchorEdid': b[1] if b else '',
            'anchorRecordFrom': r['by'],
            'anchorTouchedBy': r['touched'],
            'anchorAt': [round(v, 1) for v in r['pos']],
            'anchorAngle': norm_deg(math.degrees(r['rot'][2])),
            'passedOver': passed,
            'space': world.desc(space[1]),
            'spaceEdid': (world.worlds.get(space[1], '') if space[0] == 'world'
                          else scan.cellinfo.get((b'CELL', space[1]), {}).get('edid', '')),
            'interior': space[0] == 'cell',
            'cell': world.desc(ck),
            'cellEdid': cinfo.get('edid', ''),
            'cellCopy': words,
            'offset': [dx, dy],
            'turn': t,
            'pos': [round(x, 1), round(y, 1), round(z, 1)],
            'angle': norm_deg(math.degrees(a)),
            'groundUnder': [round(glo, 1), round(ghi, 1)],
            'fromAnchor': round(math.hypot(dx, dy)),
            'nearest': {'edid': near['edid'], 'ref': near['ref'], 'units': round(dist)} if near else None,
        }
        for f in ('point', 'farm', 'plotsWithin2400', 'townReach', 'widen'):
            if s.get(f) is not None:
                row[f] = s[f]
        if space[0] == 'world':
            row['worldCopy'] = gate.judge(b'WRLD', space[1])[1]
        if s.get('stand') == 'server':
            # The server moves a new reference into a cell only next to one it
            # already has there (property.ts, standStation): the furniture of
            # the room nearest the spot, a reference the server loads.
            near_furn = sorted((math.hypot(v['pos'][0] - x, v['pos'][1] - y), world.desc(fk))
                               for fk, v in scan.refs.items()
                               if v['space'] == space and usable(v) and fk[0] != OWN and
                               (world.bases.get(v['base']) or ('',))[0] == 'FURN')
            if not near_furn:
                fails.append('%s: no furniture in %s for the server to stand it beside' % (site, world.desc(ck)))
                continue
            row['standBy'] = 'server'
            row['beside'] = near_furn[0][1]
        rows[site] = row
        print(say + '%-26s %-16s at %s turned %s, %d from its anchor, ground %.0f to %.0f, nearest %s %d%s'
              % ((b[1] if b else '?')[:26], row['cellEdid'][:16] or row['cell'], row['pos'], row['angle'],
                 row['fromAnchor'], glo, ghi, near['edid'] if near else 'nothing', dist if near else 0,
                 (', %d anchor(s) passed over' % len(passed)) if passed else ''))

    if fails:
        print('')
        for f in fails:
            print('  ' + f)
        print('%d site(s) failed; nothing was written.' % len(fails))
        return 1

    board_base = world.bases.get((OWN, BOARD_BASE))
    if not board_base or board_base[1] != 'ThornswoodMessageBoard' or not board_base[2]:
        print('STOP. %x:%s is not ThornswoodMessageBoard with bounds' % (BOARD_BASE, CONTENT))
        return 1
    board_rows = {}
    for town, (sp, pos, facing) in sorted(board_sites.items()):
        space = ('world', sp)
        ground = Ground(scan.navms, space, pos[0], pos[1], BOARD['reach'] + 700)
        stuff = things_round(world, scan.refs, space, pos[0], pos[1], BOARD['reach'] + 900, skip)
        for v in benches.values():
            if space == ('world', key_of(v['cell'])):
                stuff.append(thing('the woodworking bench in ' + v['where'], 'a woodworking bench (#516)',
                                   wb.rect(v['pos'][0], v['pos'][1], math.radians(v['angle']), BENCH_OUTLINE),
                                   v['pos'][2] - 20, v['pos'][2] + 150, True))
        stuff += taken.get(space, [])
        water = scan.cellinfo.get((b'WRLD', sp), {}).get('water')

        def cell_water(px, py, sp=sp):
            ck = cell_at(world, sp, px, py)
            cw = scan.cellinfo.get((b'CELL', ck), {}).get('water') if ck is not None else None
            return cw if cw is not None and abs(cw) < 1e8 else None
        row = judge_board(town, sp, pos, facing, board_base[2], ground, stuff, water, cell_water)
        row['space'] = world.desc(sp)
        board_rows[town] = row
        nc = row.get('nearestClear')
        print('  board %-11s %s; board on the street %d of %d samples, its reader %d of %d%s'
              % (town, row['asItStands'], row['boardOnStreet'][0], row['boardOnStreet'][1],
                 row['readerOnStreet'][0], row['readerOnStreet'][1],
                 '' if row['clear'] else ('; nearest clear spot %s facing %s, %d away' % (nc['pos'], nc['facing'], nc['fromSpot'])
                                          if nc else '; no clear spot within %d' % BOARD['reach'])))

    shaped = world.__dict__.get('shaped', {})
    by_shape = sum(1 for v in shaped.values() if v)
    print('')
    print('%d thing(s) near the stations measured by what their models draw, %d by their bounds, from %d model(s) '
          'not read here:' % (by_shape, len(shaped) - by_shape, len(world.shapes.unread)))
    for model, why in sorted(world.shapes.unread.items())[:40]:
        print('  by its bounds: %s: %s' % (model, why))
    if len(world.shapes.unread) > 40:
        print('  and %d more' % (len(world.shapes.unread) - 40))

    counts = {}
    for v in rows.values():
        counts[v['kind']] = counts.get(v['kind'], 0) + 1
    payload = {
        'builtBy': 'scripts/dev/Build-StationSites.py',
        'issue': 2553,
        'decided': ('Patrick, 16 October 2026, A on #2553: Thornswood measures its own spots for the kilns, salt '
                    'quarries, beehives and alchemy labs, the way the woodworking benches were placed, and the '
                    'content plugin places them.'),
        'readFrom': ('game/data/last-plugin.json loadOrder, the collection\'s bytes; from %s only its four station '
                     'records; %s place nothing' % (CONTENT, ' and '.join(OURS_AFTER))),
        'kinds': {kind: {'base': '%x:%s' % (k['base'], k.get('plugin', CONTENT)), 'edid': k['edid'], 'name': k['name'],
                         'bounds': list(bases[kind][2]), 'user': list(k['user']), 'flat': k['flat'],
                         'reach': k['reach'], 'rule': RULES[kind], 'count': counts.get(kind, 0),
                         'amongPlants': bool(k.get('plants')), 'setIntoRock': bool(k.get('embedded'))}
                  for kind, k in KINDS.items()},
        'measure': ('Each station stands at the nearest clear spot to its anchor, tried every step units out to its '
                    'reach in eight turns of the anchor\'s angle, or every 15 degrees indoors for a lab, whose back '
                    'is against a wall, a turn costing %d units. Its outline and its '
                    'user\'s place lie on the navmesh, on ground flat to the kind\'s flat and within %d units of the '
                    'anchor\'s height, out of doors above the water and off the navmesh\'s preferred paths (the '
                    'roads and streets), and touch no furniture, container, door, item, '
                    'plant or static under %d by %d, nor where anybody stands at other furniture, the way through a '
                    'door, a woodworking bench, a notice board, or another station, from %g to %g units above the '
                    'floor, with %d units to the nearest solid thing. Each thing is what its model draws, its '
                    'triangles as the reference places them, or its bounds where the model is not read in the Data '
                    'folder (model_shapes.py). A kiln stands %d units or more from every '
                    'woodworking bench. A kiln may stand among small plants, and a salt vein is set into rock: '
                    'only its miner\'s place needs the ground (Patrick, B on #2553). The cell and worldspace '
                    'records the plugin carries are Bethesda\'s and '
                    'change nothing in the game.'
                    % (TURN_COST, STOREY, int(math.sqrt(wb.BIG_STATIC)), int(math.sqrt(wb.BIG_STATIC)), CLEAR_BELOW,
                       CLEAR_ABOVE, MARGIN, KILN_FROM_BENCH)),
        'leftOut': LEFT_OUT,
        'skipped': skipped,
        'sites': rows,
        'boards': board_rows,
        'boardMeasure': ('Each notice board of property.ts\'s BOARD_SITES (#2516), judged where it stands: the board '
                         'itself on no road or street (a preferred path of the navmesh), its front on walkable ground '
                         'flat to %g and the rest of it flat to %g where it is on the navmesh (its back may overhang '
                         'the navmesh\'s edge), within %d of its own height and above the water, nothing solid within '
                         '%d (small plants allowed), and its reader, %g to %g units in front of it, on walkable ground '
                         'flat to %g, the street allowed. When it is not clear, the nearest clear spot within %d units, '
                         'tried every %d units in eight turns of its facing. The server stands the boards; this only '
                         'measures them (#6623).'
                         % (BOARD['flat'], BOARD['lean'], STOREY, MARGIN, BOARD['user'][1], BOARD['user'][3],
                            BOARD['flat'], BOARD['reach'], BOARD['step'])),
        'builtAgainst': built_against,
    }
    text = json.dumps(payload, indent=1, sort_keys=True) + '\n'
    if args.check:
        old = io.open(args.out, encoding='utf-8').read() if os.path.isfile(args.out) else ''
        print('')
        if old != text:
            print('--check: game/data/station-sites.json differs from what the plugins give now. Run this without '
                  '--check, then scripts/mods/Add-ContentRecords.py.')
            return 1
        print('--check: the table is what the plugins give. Nothing was written.')
        return 0
    io.open(args.out, 'w', encoding='utf-8', newline='\n').write(text)
    print('')
    print('wrote %s, %d station(s): %s' % (args.out, len(rows), ', '.join('%d %s' % (n, k) for k, n in sorted(counts.items()))))
    return 0


GRID = {}
MASTER_KEYS = frozenset(m.lower() for m in MASTERS)


def cell_at(world, wk, x, y):
    """The exterior cell of worldspace wk under x, y: a master's own when a
    mod adds another at the same grid."""
    if not GRID:
        for k, v in sorted(world.cells.items()):
            if v[0] is not None and v[1] is not None and not v[2]:
                GRID.setdefault((v[0], v[1][0], v[1][1]), []).append(k)
    found = GRID.get((wk, int(math.floor(x / 4096)), int(math.floor(y / 4096))))
    if not found:
        return None
    for k in found:
        if k[0] in MASTER_KEYS:
            return k
    return found[0]


# How many of a rule's anchors are tried, nearest first, before a site stops.
MAX_ANCHORS = 8
# Two of a hive's candidate plots stand at least this far apart, so a second
# try looks at other ground and not the next plot of the same row.
PLOT_APART = 400.0
# How far from its town a kiln's chopping block or a quarry's boat may be and
# still be that town's: three cells. Morthal's lumber mill is 6,706 units from
# its anvil and Winterhold's nearest boat 8,778 below the town; a block further
# off stands by another town or farm (Markarth's nearest is Salvius Farm's,
# 15,707 units out, and Solitude's Katla's Farm's, 18,204).
TOWN_REACH = {'kiln': 12000.0, 'salt': 12000.0}
# What water a cell holds, by game/data/waters.json: the cell's own, else its worldspace's.
WATERS = json.load(io.open(os.path.join(ROOT, 'game', 'data', 'waters.json'), encoding='utf-8'))


# A water bucket stands at the edge: within this far of it the navmesh runs
# under the water, so the water is there to reach.
EDGE = 160.0


def at_the_edge(ground, x, y, water):
    for r in (64.0, 112.0, EDGE):
        for i in range(16):
            t = i * math.pi / 8
            g = ground.at(x + r * math.cos(t), y + r * math.sin(t), water)
            if g is not None and g < water - DRY:
                return True
    return False


def water_class(cell_desc, world_desc):
    w = WATERS['where'].get(cell_desc) or WATERS['where'].get(world_desc)
    return (WATERS['waters'].get(w) or {}).get('c') if w else None


# A well this close to one that already has its bucket shares that bucket.
WELL_SHARED = 300.0
# No two stations stand closer than this, centre to centre, in one space, but
# a writing desk at its own study desk (#2553 C1). Two hives of neighbouring
# farms took plots 207 units apart in Rorikstead once the JK's Skyrim plots
# they stood by left with that mod (#10781).
STATION_APART = 300.0
# The well bases, by editor id: game/data/wells.json's.
WELL_BASES = set(json.load(io.open(os.path.join(ROOT, 'game', 'data', 'wells.json'), encoding='utf-8'))['wells'])


def usable(r):
    return not (r['flags'] & (DELETED | DISABLED)) and not r['xesp']


def anchors_for(site, s, world, first, benches):
    """The anchors a site's rule gives, nearest first: [(key, reference)], or
    why there are none."""
    kind = s['kind']
    if kind == 'lab':
        out = []
        for a in s['anchors']:
            r = first.refs.get(key_of(a))
            b = world.bases.get(r['base']) if r else None
            if not r or not usable(r):
                return 'the lab %s is not placed, or is switched off or has an enable parent' % a
            if not b or b[0] != 'FURN' or 'WICraftingAlchemy' not in [world.kywd.get(x, '') for x in b[3]]:
                return '%s is not one of Skyrim\'s alchemy labs' % a
            if r['space'][0] != 'cell':
                return 'the lab %s is not indoors' % a
            out.append((key_of(a), r))
        return out
    if kind == 'gem':
        out = []
        for a in s['anchors']:
            r = first.refs.get(key_of(a))
            b = world.bases.get(r['base']) if r else None
            if not r or not usable(r):
                return 'the arcane enchanter %s is not placed, or is switched off or has an enable parent' % a
            if not b or b[0] != 'FURN' or 'WICraftingEnchanting' not in [world.kywd.get(x, '') for x in b[3]]:
                return '%s is not one of Skyrim\'s arcane enchanters' % a
            if r['space'] != ('cell', key_of(s['room'])):
                return 'the arcane enchanter %s is not in the room %s' % (a, s['room'])
            out.append((key_of(a), r))
        return out
    if kind == 'cook':
        out = []
        for a in s['anchors']:
            r = first.refs.get(key_of(a))
            if not r or not usable(r):
                return 'the anchor %s is not placed, or is switched off or has an enable parent' % a
            if r['space'] != ('cell', key_of(s['room'])):
                return 'the anchor %s is not in the inn %s' % (a, s['room'])
            out.append((key_of(a), r))
        return out
    if kind == 'altar':
        out = []
        for a in s['anchors']:
            r = first.refs.get(key_of(a))
            b = world.bases.get(r['base']) if r else None
            if not r or not usable(r):
                return 'the anchor %s is not placed, or is switched off or has an enable parent' % a
            if not b or not b[1].startswith('Hagraven'):
                return '%s is not one of the hagravens\' own dressing' % a
            if r['space'] != ('cell', key_of(s['room'])):
                return 'the anchor %s is not in the room %s' % (a, s['room'])
            out.append((key_of(a), r))
        return out
    if kind == 'write':
        # Its anchor is the study desk this run places in that hall (search).
        return []
    if kind == 'study':
        out = []
        for a in s['anchors']:
            r = first.refs.get(key_of(a))
            b = world.bases.get(r['base']) if r else None
            if not r or not usable(r):
                return 'the anchor %s is not placed, or is switched off or has an enable parent' % a
            if not b or not STUDY_ANCHOR.match(b[1]):
                return '%s is not one of the College\'s tables or benches' % a
            if r['space'] != ('cell', key_of(s['hall'])):
                return 'the anchor %s is not in the hall %s' % (a, s['hall'])
            out.append((key_of(a), r))
        return out
    if kind == 'well':
        a = s['anchors'][0]
        r = first.refs.get(key_of(a))
        b = world.bases.get(r['base']) if r else None
        if not r or not usable(r):
            return 'left out: the well %s is not placed, or is switched off or has an enable parent' % a
        if not b or b[1] not in WELL_BASES:
            return '%s is not one of the wells in game/data/wells.json' % a
        if r['cell'] and r['cell'][0] not in [m.lower() for m in MASTERS]:
            return ('left out: the well %s stands in a cell of %s, which is not a master of %s'
                    % (a, r['cell'][0], CONTENT))
        return [(key_of(a), r)]
    pt = first.refs.get(key_of(s['point']))
    if not pt or pt['space'][0] != 'world':
        return 'its point %s is not placed out of doors' % s['point']
    if kind == 'river':
        # The search goes out from the forge itself, to the river bank nearest it.
        return [(key_of(s['point']), pt)]
    px, py = pt['pos'][0], pt['pos'][1]
    rows = []
    if kind == 'kiln':
        if not [v for v in benches.values() if v['forge'] == s['point']]:
            return 'no woodworking bench stands at the forge %s' % s['point']
        # A kiln whose town has no chopping block with room may name its own
        # anchors (Dawnstar: its woodyard, since #8980 moved it off the street).
        if s.get('anchors'):
            for a in s['anchors']:
                r = first.refs.get(key_of(a))
                if not r or not usable(r) or r['space'] != ('world', TAMRIEL):
                    return 'the anchor %s is not placed in the open world, or is switched off or has an enable parent' % a
                rows.append((0, a, key_of(a), r))
            return [(k, x) for d, n, k, x in rows]
        for k, x in first.pool.items():
            xb = world.bases.get(x['base'])
            if not xb or xb[0] != 'FURN' or not xb[1].startswith(BLOCK) or not usable(x):
                continue
            if x['space'] != ('world', TAMRIEL):
                continue
            if any(math.hypot(x['pos'][0] - v['pos'][0], x['pos'][1] - v['pos'][1]) < KILN_FROM_BENCH
                   for v in benches.values()):
                continue
            d = math.hypot(x['pos'][0] - px, x['pos'][1] - py)
            if d <= s.get('townReach', TOWN_REACH['kiln']):
                rows.append((d, world.desc(k), k, x))
        rows.sort()
        return [(k, x) for d, n, k, x in rows[:MAX_ANCHORS]] or 'no chopping block stands in the open world within %d units of the forge' % s.get('townReach', TOWN_REACH['kiln'])
    if kind == 'salt':
        for k, x in first.pool.items():
            xb = world.bases.get(x['base'])
            if not xb or not BOAT.search(xb[1]) or not usable(x) or x['space'] != ('world', TAMRIEL):
                continue
            d = math.hypot(x['pos'][0] - px, x['pos'][1] - py)
            if d <= s.get('townReach', TOWN_REACH['salt']):
                rows.append((d, world.desc(k), k, x))
        rows.sort()
        return [(k, x) for d, n, k, x in rows[:MAX_ANCHORS]] or 'no boat stands in the open world within %d units of the town' % s.get('townReach', TOWN_REACH['salt'])
    if kind == 'hive':
        for k, x in first.pool.items():
            if x['base'] not in CROPS or not usable(x) or x['space'] != pt['space']:
                continue
            d = math.hypot(x['pos'][0] - px, x['pos'][1] - py)
            if d <= 2400:
                rows.append((d, world.desc(k), k, x))
        rows.sort()
        if len(rows) < 5:
            return '%d crop plots within 2,400 units of %s, under 5' % (len(rows), s['point'])
        s['plotsWithin2400'] = len(rows)
        out = []
        for d, n, k, x in rows:
            if all(math.hypot(x['pos'][0] - y['pos'][0], x['pos'][1] - y['pos'][1]) >= PLOT_APART for _, y in out):
                out.append((k, x))
            if len(out) == MAX_ANCHORS:
                break
        return out
    return 'no rule for %s' % kind


def taken_but(taken, r):
    """The stations already chosen, but the one placed at r, which a station
    set at it stands against (a writing chair under its study desk)."""
    out = dict(taken)
    out[r['space']] = [t for t in taken.get(r['space'], []) if t is not r['thing']]
    return out


def chair_clear(ckind, cob, ground, stuff, water, spot, x, y, z, a):
    """Why the chair a station carries (the writing chair at a study desk)
    would not be clear where the writing desk's rule sets it at a station
    standing at x, y, z turned a, or None when it is. The station itself is
    not among stuff yet, as it is not in the chair's way when the chair's own
    search runs (taken_but)."""
    cx, cy = wb.turn_xy(ckind['at'][0], ckind['at'][1], a)
    cspot = Spot(ckind, ground, stuff, z, spot.water if spot.water is not None else water, spot.outdoors)
    got, w = cspot.check(x + cx, y + cy, a, cob)
    if not got:
        return w.split(' (')[0] if w.startswith('touches') else re.sub(r' \(.*\)$|[-0-9]+', '#', w)
    dist, near = cspot._nearest(x + cx, y + cy, a, got[0], cob, MARGIN)
    if near and dist < MARGIN:
        return 'under %d units from %s' % (MARGIN, near['edid'])
    return None


@lru_cache(maxsize=8)
def offset_groups(reach, step):
    """Sort offsets once per grid, not once per angle and anchor (#10628).
    Group on the actual score after the turn cost. On a tie the facing
    wins before the offset, just as in sorted((score, turn, dx, dy))."""
    straight, turned = {}, {}
    steps = range(-reach, reach + 1, step)
    for dx in steps:
        for dy in steps:
            d = math.hypot(dx, dy)
            if d <= reach:
                offset = (dx, dy)
                straight.setdefault(d, []).append(offset)
                turned.setdefault(d + TURN_COST, []).append(offset)
    return sorted([(d, False, pairs) for d, pairs in straight.items()] +
                  [(d, True, pairs) for d, pairs in turned.items()])


def station_tries(kind, indoors):
    if kind.get('at'):
        # A writing chair has a single offset, not a search radius.
        yield (0.0, 0, kind['at'][0], kind['at'][1])
        return
    other = turns_of(kind, indoors)[1:]
    for score, turned, pairs in offset_groups(kind['reach'], kind['step']):
        for t in (other if turned else (0,)):
            for dx, dy in pairs:
                yield score, t, dx, dy


def search(s, kind, r, world, scan, gate, benches, boards, taken, ob, skip, chair_ob=None, screen=True):
    """The nearest clear spot beside one anchor, or why there is none. A
    kind with a chair (the study desk) takes a spot only where that chair,
    of bounds chair_ob, is clear at it too."""
    space = r['space']
    ax, ay, az = r['pos']
    reach = kind['reach']
    ground = Ground(scan.navms, space, ax, ay, reach + 700)
    stuff = things_round(world, scan.refs, space, ax, ay, reach + 900, skip)
    # The server's benches and boards, and the stations already chosen.
    for town, v in benches.items():
        if space == ('world', key_of(v['cell'])):
            stuff.append(thing('the woodworking bench in ' + v['where'], 'a woodworking bench (#516)',
                               wb.rect(v['pos'][0], v['pos'][1], math.radians(v['angle']), BENCH_OUTLINE),
                               v['pos'][2] - 20, v['pos'][2] + 150, True))
    for town, (sp, bx, by) in boards.items():
        if space == ('world', sp):
            stuff.append(thing('the notice board in ' + town, 'a notice board and its drop box (#2516)',
                               [(bx - BOARD_ROOM, by - BOARD_ROOM), (bx + BOARD_ROOM, by - BOARD_ROOM),
                                (bx + BOARD_ROOM, by + BOARD_ROOM), (bx - BOARD_ROOM, by + BOARD_ROOM)],
                               -1e9, 1e9, True))
    stuff += taken.get(space, [])
    # Where the stations already chosen here stand (taken_but leaves out the
    # study desk a writing desk is set at).
    others = [t['at'] for t in taken.get(space, []) if 'at' in t and
              (kind.get('at') or math.hypot(t['at'][0] - ax, t['at'][1] - ay) <= reach + STATION_APART + 1)]
    water = None
    if space[0] == 'world':
        water = scan.cellinfo.get((b'WRLD', space[1]), {}).get('water')
    # On the shore the anchor is a boat on the water, so the ground is measured
    # from the sea: dry, and no higher above it than a storey and a half.
    zref = (water + kind['shore']) if kind.get('shore') and water is not None else az
    spot = Spot(kind, ground, stuff, zref, water, space[0] == 'world')
    fa = r['rot'][2]
    indoors = space[0] == 'cell'
    screen = screen and indoors and not kind.get('at')
    screened = False
    refused = {}
    # For an outdoor anchor each heading tries the same centres. A
    # refusal before the footprint check applies at every heading.
    rejected = {}
    headings = {t: fa + math.radians(t) for t in turns_of(kind, indoors)}

    def say_no(why):
        refused[why] = refused.get(why, 0) + 1
    for score, t, dx, dy in station_tries(kind, indoors):
        if not indoors and (dx, dy) in rejected:
            say_no(rejected[dx, dy])
            continue
        ox, oy = wb.turn_xy(dx, dy, fa)
        x, y = ax + ox, ay + oy
        a = headings[t]
        if screen and not spot.floor_possible(x, y, a, ob):
            screened = True
            continue
        # The walled cities share Tamriel's coordinates, so every bench counts.
        if s['kind'] == 'kiln' and any(math.hypot(v['pos'][0] - x, v['pos'][1] - y) < KILN_FROM_BENCH
                                      for v in benches.values()):
            rejected[dx, dy] = 'within 1,000 units of a woodworking bench'
            say_no(rejected[dx, dy])
            continue
        if others and any(math.hypot(px - x, py - y) < STATION_APART for px, py in others):
            say_no('within 300 units of another station')
            continue
        if space[0] == 'world':
            ck = cell_at(world, space[1], x, y)
            if ck is None:
                rejected[dx, dy] = 'in no cell'
                say_no(rejected[dx, dy])
                continue
            # The cell's own water over the world's.
            cw = scan.cellinfo.get((b'CELL', ck), {}).get('water')
            spot.water = cw if cw is not None and abs(cw) < 1e8 else water
            if kind.get('river'):
                # A water bucket's water is its cell's: a river's, or inland a lake's.
                wc = water_class(world.desc(ck), world.desc(space[1]))
                if wc != 'river' and not (wc == 'deep' and s.get('lake')):
                    rejected[dx, dy] = 'not by river or lake water'
                    say_no(rejected[dx, dy])
                    continue
                if spot.water is None:
                    rejected[dx, dy] = 'no water in its cell'
                    say_no(rejected[dx, dy])
                    continue
                spot.zref = spot.water + kind['shore']
        got, w = spot.check(x, y, a, ob)
        if not got:
            say_no(re.sub(r' \(.*\)$|[-0-9]+', '#', w) if not w.startswith('touches') else w.split(' (')[0])
            continue
        z, glo, ghi = got
        if kind.get('river') and not at_the_edge(ground, x, y, spot.water):
            say_no('not at the water\'s edge')
            continue
        dist, near = spot._nearest(x, y, a, z, ob, MARGIN)
        if near and dist < MARGIN:
            say_no('under %d units from %s' % (MARGIN, near['edid']))
            continue
        if kind.get('chair'):
            why = chair_clear(KINDS[kind['chair']], chair_ob, ground, stuff, water, spot, x, y, z, a)
            if why:
                say_no('no room for the %s at it: %s' % (KINDS[kind['chair']]['name'], why))
                continue
        ck = cell_at(world, space[1], x, y) if space[0] == 'world' else space[1]
        ok, words = gate.judge(b'CELL', ck)
        if s.get('stand') == 'server':
            # The server stands it (#6893), and only because the plugin cannot:
            # measured here, so a cell the plugin could take gets the plugin's.
            # The plugin cannot place into a cell of a plugin that is not one of
            # its masters, nor into one a mod before it changes, since its copy
            # of that cell would undo the mod's edit (#4673: Embers XD.esp
            # changes Wuunferth's quarters in the Palace of the Kings).
            if ok or not words.endswith(('which is not a master of the content plugin',
                                         'changes it before the content plugin')):
                return ('the server stands it only where the content plugin cannot place, and %s: %s'
                        % (world.desc(ck), words))
            ok, words = True, 'stood by the server at start: %s' % words
        if not ok:
            say_no('its cell %s: %s' % (world.desc(ck), words))
            continue
        if space[0] == 'world':
            okw, wwords = gate.judge(b'WRLD', space[1])
            if not okw:
                return 'its worldspace %s: %s' % (world.desc(space[1]), wwords)
        if near is None:
            dist, near = spot._nearest(x, y, a, z, ob, 1e9)
        outline = wb.hull([p for bx in spot.boxes(ob) for p in wb.rect(x, y, a, bx)])
        return (x, y, z, a, glo, ghi, dist, near, dx, dy, t, ck, words, outline)
    if screened:
        # A site with no winner records its first reason at each position.
        # Collision takes priority over missing ground in that report.
        return search(s, kind, r, world, scan, gate, benches, boards, taken, ob, skip, chair_ob, screen=False)
    most = sorted(refused.items(), key=lambda x: (-x[1], x[0]))[:4]
    return 'no clear spot within %d units (%s)' % (reach, '; '.join('%d %s' % (n, w) for w, n in most))


if __name__ == '__main__':
    sys.exit(main())
