# Where Thornswood stands its benches, kilns, salt quarries, hives and labs (#516, #2553)

Patrick, 16 Oct 2026, A on #2553: Thornswood measures its own spots for the charcoal kiln, the salt quarry, the beehive and the alchemy lab, the way the woodworking benches were placed ([Woodworking benches](#woodworking-benches-516), below), and `Thornswood-Content.esp` places them. Until then the only placed kilns, salt quarries, placed hives and Thornswood labs were 57 placements salvaged from another server's plugin, at the spots it chose. Those are gone.

## How it is done

- `scripts/dev/Build-StationSites.py` reads the collection's plugins in the load order of `game/data/last-plugin.json` and measures each spot. It writes `game/data/station-sites.json`: every site's anchor, its point and angle, the ground under it, the nearest solid thing, the cell it stands in and why the plugin's copy of that cell changes nothing, and every site left out with why.
- `scripts/mods/Add-ContentRecords.py` writes one placement for each row of that table, its base, point and turn and nothing else, under the form id the row gives (from `0x05015500`, which no version of the plugin ever used).
- `game/tests/test-2553-station-sites.js` holds the table to its rules, and on a machine with the game reads the plugins again. `game/tests/test-2553-salvaged-gone.js` holds the plugin to the table and proves nothing salvaged is left.

## The rule for each kind

The rulebook says what each station is for and who works it, and names no town. So each kind has one rule, chosen from what the station is for.

- **Charcoal kiln** ([charburner.md](professions/woodworker/charburner.md)): the kiln turns the firewood a woodworker splits at a chopping block into the charcoal every forge burns. One for each town with a woodworking bench, outside the town: beside the chopping block in the open world nearest that town's forge, among those 1,000 units or more from every bench (#2337) and within 12,000 units of the forge, or 20,000 for Solitude and Markarth, whose nearest blocks are at Katla's Farm and Salvius Farm. Dawnstar's stands by the town's woodyard, since both its blocks stand in yards with no room (#8980). A kiln may stand among small plants, the way Skyrim's smelters do: thickets, shrubs, ferns and flowers no larger than 250 units a side, never a crop plot (Patrick, 17 Oct, B on #2553).
- **Salt quarry** ([miner.md](classes/miner.md)): salt comes from the sea. One on the shore of each hold capital on the Sea of Ghosts (Solitude, Windhelm, Dawnstar, Winterhold), beside the boat drawn up nearest the town, within 12,000 units of its forge. Winterhold has no forge of Skyrim's own, so its point is the Jarl's Longhouse door, on the cliff above the sea, and its nearest boat, at the quarry's old spot, lies 14,591 units below it, inside the 15,000 units Winterhold searches (read on the box on 27 Dec 2026). The quarry is an ore vein, so it is set into rock the way Skyrim's veins are (Patrick, 17 Oct, B on #2553): only the place the miner stands needs clear, dry, flat navmesh, no more than 240 units above the sea. The vein may run into rocks, cliffs and plants, but nothing else, and every part of it lies on ground no more than 16 units under it and above the water, or inside a rock or cliff, so it never hangs over a drop or the sea.
- **Beehive** ([farmer.md](classes/farmer.md)): a placed hive is a farmer verb. One at each of Skyrim's own named farms (a location Skyrim marks as a farm) with at least 5 crop plots of the farmer's table within 2,400 units, the farm claim's circle, of the farm's point: its map marker, or the farmhouse's outside door where that marker is inside the house. It stands beside the crop plot nearest that point.
- **Alchemy lab** ([physicker.md](professions/alchemist/physicker.md), [injury.md](injury.md)): the poultice and the remedy are made only at Thornswood's lab. One in the apothecary of each of the nine hold capitals, beside Skyrim's own lab there; Winterhold has no apothecary in town, so the College's Hall of Countenance; Windhelm's Palace of the Kings is tried after the White Phial.
- **Soul gem bench** ([wardweaver.md](professions/enchanter/wardweaver.md)): the Wardweaver makes soul gems, a size up by rank, at the arcane enchanter (Patrick, 26 Oct, A on #3132; #4673), and Skyrim's arcane enchanter opens the enchanting menu, which lists no recipe. So the plugin stands a create-object bench wearing the arcane enchanter beside the court wizard's own arcane enchanter in each of the nine hold capitals: the Jarl's hall in seven, Falion's house in Morthal, whose Jarl keeps no wizard at court, and the College's Hall of Countenance in Winterhold, the nearest clear spot within 900 units, in the same room. The nine enchanters were read out of Skyrim.esm on 7 Dec 2026; the five that have room beside them were measured on 22 Dec 2026, Morthal's and Windhelm's on 23 Dec, and Solitude's on 23 Dec once the measure read what each model draws. Falkreath's has no room. Embers XD.esp changes Wuunferth's quarters in Windhelm before the content plugin, so the plugin cannot place there without undoing that edit, and the server stands that bench once at startup instead, the way it stands North Keep's cooking pot.
- **Well bucket** ([drink.md](drink.md)): water is drawn at a well by activating it (Patrick, 12 Oct, #1382), and every placed well in the load order is a static, which the game never lets anybody activate. So one bucket beside each placed well in `game/data/wells.json`, the nearest clear spot within 400 units of the well. Activating it fills an empty bottle with well water. A well in a cell that no master of the content plugin carries is left out, since the plugin can only place into its masters' cells. The eight wells that JK's Skyrim, Elysium Estate, Granite Hill, North Keep, Oar's Rest and Skyrim Sewers placed left with those mods on 20 Dec 2026 (#9569), which leaves 22.
- **Water bucket** ([drink.md](drink.md)): drawing spots at rivers and lakes (Patrick, 12 Oct, #1382). One for each town with a forge, on the river nearest it, or for Riften on Lake Honrich: the nearest clear spot to the forge within 3,000 units whose cell's water `game/data/waters.json` classes as a river (for Riften, the deep water of the lake), at its edge: ground no lower than the water and no more than 120 units above it, with navmesh under the water within 160 units, so the water is there to reach. Lake water is worth what river water is (Patrick, 20 Oct), so one bucket serves both, and the water drawn there must be boiled.
- **Cooking pot** ([cook.md](professions/cook.md)): a keeper hires a cook to work at the inn's own cooking station (#6893). Of the 33 rooms the game counts as inns (a location carrying LocTypeInn), measured 26 Nov 2026, every inn has a pot, spit or oven somebody can cook at except two: the New Gnisis Cornerclub in Windhelm and North Keep's inn, and North Keep left the collection on 20 Dec 2026 (#9569). The placement plan uses Skyrim's own CraftingCookingPotSm, the pot every other inn's cook already uses, the nearest clear spot within 600 units of the room's own cooking scenery (New Gnisis's spit stone). Its mesh has one furniture marker at its origin facing +y, read out of Skyrim - Meshes0.bsa, so the cook stands where a lab's user does.
- **Study desk** ([magic.md](magic.md)): a semester at the College is taken at a study desk in the College halls, not a command (Patrick, 22 Oct, A on #1387). Skyrim's desks are statics, which nobody can activate, so the plugin stands an activator wearing Skyrim's NobleDesk01. One in each of the four halls, the Hall of the Elements, the Hall of Countenance, the Hall of Attainment and the Arcanaeum, the nearest clear spot within 900 units of the hall's own reading tables (the Hall of the Elements has only benches), measured off the cells by `scripts/dev/List-CellRefs.py`. A spot is the desk's only when the hall's writing chair, which stands at the desk's front, is clear there too by the writing desk's own rule (#4672). Pressing E at it is the semester.
- **Hagraven altar** ([magic.md](magic.md)): a faction's own place is its semester and teaches its list's master spells without their tomes (Patrick, 13 Dec, A on q-8583-teachers, #8583). The Forsworn's is a hagraven altar in Druadach Redoubt Cave, the Reach's Forsworn and hagraven den. No record in the load order is a hagraven's altar (read on the box, 21 Dec), and Skyrim's hagraven dressing is all statics, so the plugin stands an activator wearing Skyrim's HagravenBloodbowl01, the stone bowl on a stand of branches the hagravens set out at Hag's End. It wears no body, since every placed prop with a body model goes (Patrick, 10 Dec, #8646). One, the nearest clear spot within 900 units of the skeever's head the hagravens set out by the cave's water, or else of the bones over the hagraven's hut, measured off the cell by `scripts/dev/List-CellRefs.py`. Pressing E at it opens the Forsworn's study window.
- **Writing desk** ([mage.md](professions/mage.md)): a Mage writes the spell tomes of their school at a writing desk, from paper, ink and a soul gem (Patrick, 26 Oct, A on #4672). Skyrim's standing writing table is an editor marker with nothing drawn (read on the box, 14 Dec), so the desk is the content plugin's furniture wearing Skyrim's writing chair, CommonWritingChair01LR, sat in from its left or right (read on the box, 22 Dec). One in each of the four halls of the College, at the study desk there, where Skyrim sets this chair at its NobleDesk01: 9 units left of the desk's origin and 89 in front of it, turned the desk's way. The chair runs under the desk, so that desk is not in its way, but where the writer sits and steps in from either side must be clear like any station's, and the study desk's spot is chosen with that room. Measured on the box on 23 Dec 2026, all four stand there.

Each rule gives its anchors nearest first. The builder searches round each in turn, every step out to the kind's reach in eight turns, and takes the nearest clear spot; the first anchor with one wins. A lab is tried every 15 degrees, as the woodworking benches are, because it stands against a wall and a room's walls run at any angle to the anchor. A lab and a soul gem bench are tried every 4 units: in a furnished room the clear floor can be narrower than the 16 units the other indoor kinds step, and a coarser grid leaves a shop out by chance (22 Dec 2026, #9902).

## What holds a spot clear

The same measure as the benches, but where the rule above lets a kiln stand among plants or sets a vein into rock. The station's outline and the place somebody stands to use it lie on the winning navmesh, on ground flat to the kind's tolerance (a bench and a lab 16 units, the other indoor kinds and the buckets 8, a hive 40, a kiln 48, a quarry 32: the far side sinks into a slope, never floats), within 60 units of the anchor's height, out of doors above the water and on none of the navmesh's preferred paths, the roads and streets Bethesda marks so people walk them (#8980: a kiln stood in Dawnstar's street, in everybody's way). Nothing overlaps it, by what each thing's model draws: no furniture, container, door, plant, item or small static, nor where somebody stands at other furniture, the way through a door, a woodworking bench, a notice board and its drop box, or another station, with 30 units to the nearest solid thing. A cobweb is not in the way, since nobody bumps into one. The cell it stands in is copied from Bethesda's own record, and only where that copy changes nothing: a later plugin carries the cell too, or the record that wins without the content plugin is Bethesda's own, field for field. A spot in a cell a mod changes before the content plugin is refused. Indoors an alchemy lab stands with its back to a wall (#9501, 22 Dec 2026): all along the side away from where its user stands, 24 units behind it, there is no navmesh at its floor, because the navmesh is cut round every wall and everything solid. Out in a shop's floor a lab stood where people walk: 166 units out from Skyrim's lab in Dawnstar's Mortar and Pestle, 124 in Morthal's Thaumaturgist's Hut. No two stations stand within 300 units of each other, centre to centre, but a writing desk at its own study desk: Cowflop Farm's and Lemkil's Farm's hives took plots 207 units apart in Rorikstead once the JK's Skyrim carrot plots they stood by left with that mod (#10781), so the measure keeps that distance itself.

## What a model draws is what is in the way, 23 Dec 2026

Until now each thing near a station counted as the box of its bounds, solid from the box's floor to its top. A model is often not shaped like its box. In Sybille Stentor's rooms in the Blue Palace, each of the four ceiling caps the room is built of (SLGCCeiCap01) is pieces of ceiling some 300 to 400 units up and a floor tile about 32 units across. Their bounds run from the floor to 400 units up, so as boxes they filled the room, and no soul gem bench could stand there (#4673). Now a thing is what its model draws: every triangle of every shape it shows, placed, turned and scaled as the reference is, and cut to the heights a station is measured at, 6 to 140 units above its floor. The nearest solid thing is measured to those triangles too, so a long wall counts as near along its whole length, and not only at its corners. A model that cannot be read where the measure runs still counts as its bounds, which are never smaller than the model. That covers a model in no archive of the game's Data folder (on the box, a mod's own meshes), a skinned shape and the old shape kinds. The run says how many there are and why (scripts/dev/model_shapes.py). Measured so on the box on 23 Dec over main's newest build, 20,018 things near the stations by what their models draw and 1,975 by their bounds, from 160 models not read there: Sybille Stentor's soul gem bench stands 212 units from her enchanter, the writing desks stand at the Arcanaeum's, the Hall of Attainment's and the Hall of the Elements' study desks, those study desks and 29 other stations moved nearer their anchors or to a spot whose nearest thing is further off, and no station lost its spot.

## Measured again with the fishing plugin, 22 Dec 2026

The load order gained the game's own fishing plugin, `ccBGSSSE001-Fish.esm` (#9886), and the table was measured again over all 105 plugins (#9902), with the wall rule for labs (#9501), the first soul gem benches (#4673), the hagraven altar (#8583) and Dawnstar's kiln at the woodyard (#8980) in it for the first time. All nine labs have a spot with their backs to a wall, the White Phial's among them, which had none before. Fellglow Keep's well lost its bucket, since its courtyard has no clear flat spot within 400 units.

## What the last plugin switches off is in nobody's way, 23 Dec 2026

The measure counted every floor item Thornswood-Last.esp switches off as solid: the things lying about that nobody can pick up since #3077, the hold-only plants and ores outside their hold and Elysium Estate's displays. The game never has any of them, so none is in a station's way any more (#4673). A pair of shoes on Falion's floor in Morthal had kept the only clear floor in his house, beside his bed, from his soul gem bench. Measured again over the dev build of 23 Dec, the soul gem benches at Morthal and Windhelm stand, and eight other stations moved nearer their anchors or to a better spot: five labs, Madena's soul gem bench in Dawnstar, North Keep's cooking pot and the Arcanaeum's study desk. Two wells' buckets moved too. The writing desk at the Hall of Countenance's study desk (#4672) is placed by this measurement for the first time.

## Off the roads, 16 Dec 2026

The table was measured again with the road rule (#8980, #9007) on 16 December. Six stations had no spot off the roads within their kind's reach, and Patrick chose to keep them in the game (16 Dec). A site may widen its own search with `widen` in `scripts/dev/Build-StationSites.py`, and the table records it:

- the kilns at Morthal and Riverwood search 3,000 units, and Salvius Farm's hive 3,200;
- the well buckets at Raven Rock's well and in Riften's plaza may stand on the street, since every spot beside those wells is street;
- the kiln at Dawnstar searches out from Rustleif's forge, its town having no other chopping block, and was left out: within 3,000 units every spot was off the navmesh, too steep, on the street or within 1,000 units of the woodworking bench. Since 20 December it searches from the woodyard (below).

## Dawnstar's kiln, 20 Dec 2026

Dawnstar's kiln searches out from the town's woodyard instead, the five firewood piles on its east edge, about 4,400 units from Rustleif's forge (#8980). Measured over Skyrim's navmesh with the collection's references read on the box, the nearest clear spot is 417 units from the largest pile, and it stands there since 22 December. Its two chopping blocks are both in the yards JK's Skyrim builds in the town, and round each of them every spot at the block's height out to 4,000 units is a street, a fence, a shed, a thicket or off the navmesh, and the forge stands on the shore below the town. The search from Rustleif's forge on 16 December was the wrong anchor, not the wrong reach.

## Where they stand, 23 Dec 2026

68 sites. `game/data/station-sites.json` has every number, and every row below is read from it.

### Charcoal kilns (5)

| Where | Beside | Cell | From its anchor |
| --- | --- | --- | --- |
| Dawnstar | the largest firewood pile in the town's woodyard | DawnstarExterior01 | 369 units |
| Morthal | the chopping block at the lumber mill | `937b:Skyrim.esm` | 2,233 units |
| Riverwood | a chopping block in the village | Riverwood04 | 1,581 units |
| Whiterun | the chopping block outside the walls | WhiterunExterior14 | 945 units |
| Windhelm | the chopping block by the bridge | WindhelmBridge01 | 998 units |

### Salt quarries (4)

| Where | Beside | Cell | From its anchor |
| --- | --- | --- | --- |
| Dawnstar | a rowboat on the shore by the town | Dawnstar03Exterior | 1,286 units |
| Solitude | a longboat at the docks | `929a:Skyrim.esm` | 1,506 units |
| Windhelm | a rowboat at the docks | WindhelmDocksExterior01 | 714 units |
| Winterhold | a rowboat on the shore below the town | `8e66:Skyrim.esm` | 1,235 units |

### Beehives (12)

| Where | Cell | From its anchor plot |
| --- | --- | --- |
| Brandy-Mug Farm | BrandyMugFarmExterior | 272 units |
| Chillfurrow Farm | `9617:Skyrim.esm` | 439 units |
| Corpselight Farm, Falkreath | FalkreathExterior01 | 1,152 units |
| Cowflop Farm, Rorikstead | RoriksteadExterior03 | 272 units |
| Hlaalu Farm | `b4d9:Skyrim.esm` | 432 units |
| Hollyfrost Farm | HollyfrostFarmExterior | 446 units |
| Katla's Farm | KatlasFarmExterior | 623 units |
| Lemkil's Farm, Rorikstead | RoriksteadExterior03 | 318 units |
| Loreius Farm | LoreiusFarmExterior | 626 units |
| Pelagia Farm | WhiterunExterior16 | 496 units |
| Salvius Farm | LeftHandMineExterior02 | 2,792 units |
| Snow-Shod Farm | SnowShodFarmExterior | 766 units |

### Alchemy labs (9)

Each stands with its back to a wall.

| Where | From Skyrim's own lab | Nearest solid thing |
| --- | --- | --- |
| Angeline's Aromatics, Solitude | 711 units | a shelf, 34 units |
| Arcadia's Cauldron, Whiterun | 131 units | Skyrim's own lab, 61 units |
| Elgrim's Elixirs, Riften | 206 units | a small crate, 36 units |
| Grave Concoctions, Falkreath | 279 units | the shop counter, 31 units |
| Thaumaturgist's Hut, Morthal | 249 units | a pile of firewood, 31 units |
| The College's Hall of Countenance, Winterhold | 368 units | a floor candle, 138 units |
| The Hag's Cure, Markarth | 178 units | a chopping block, 44 units |
| The Mortar and Pestle, Dawnstar | 290 units | a pile of firewood, 33 units |
| The White Phial, Windhelm | 812 units | a hand cart, 30 units |

### Soul gem benches (8) (#4673)

| Where | From the wizard's own enchanter | Nearest solid thing | Placed by |
| --- | --- | --- | --- |
| Calcelmo's quarters, Understone Keep, Markarth | 301 units | a Dwemer bench, 67 units | the content plugin |
| Falion's house, Morthal | 156 units | a child's bed, 34 units | the content plugin |
| Farengar's study, Dragonsreach, Whiterun | 134 units | his own enchanter, 33 units | the content plugin |
| Madena's corner, the White Hall, Dawnstar | 189 units | a weapon rack, 35 units | the content plugin |
| Sybille Stentor's rooms, the Blue Palace, Solitude | 212 units | a crate, 34 units | the content plugin |
| Wuunferth's quarters, the Palace of the Kings, Windhelm | 116 units | an end table, 54 units | the server at startup |
| Wylandriah's quarters, Mistveil Keep, Riften | 268 units | a bar counter, 31 units | the content plugin |
| the College's Hall of Countenance, Winterhold | 268 units | a floor candle, 50 units | the content plugin |

### Hagraven altar (1) (#8583)

| Where | Beside | From its anchor | Nearest solid thing |
| --- | --- | --- | --- |
| Druadach Redoubt Cave, the Reach | the bones over the hagraven's hut | 63 units | a hide on the floor, 39 units |

The skeever's head by the water, which the rule tries first, has no clear spot: the ground round it is off the navmesh or more than 60 units above or below it.

### Well buckets (17)

Each row is the well the bucket stands beside, by its base and cell, as the table names it.

| Well | From the well |
| --- | --- |
| FarmBWellEnt01 in DLC2HrodulfsHouse | 16 units |
| FarmBWellEnt01 in FalkreathBarracksJail | 0 units |
| FarmWell01 in DLC1RedwaterDen01 | 158 units |
| FarmWell01 in FalkreathExterior02 | 182 units |
| FarmWell01 in POITundra08 | 80 units |
| GenericWell01 in DushnikhYalExterior02 | 115 units |
| ImpExtIceWell01 in FortDunstadExterior02 | 113 units |
| ImpExtIceWell01 in FortNeugradExterior04 | 145 units |
| ImpExtIceWell01 in FrostflowLighthouseExterior01 | 112 units |
| ImpWell01 in 9722:Skyrim.esm | 113 units |
| ImpWell01 in BloatedMansRuins | 115 units |
| ImpWell01 in FortSnowhawkExterior04 | 173 units |
| ImpWell01 in FortSungardExterior01 | 112 units |
| ImpWell01 in POIPineForest08 | 143 units |
| ImpWell01 in TrevasWatchExterior01 | 222 units |
| RTPlazaWell01 in RiftenOrigin | 308 units |
| RedoranWell01 in DLC2RavenRock02 | 272 units |

### Water buckets (2)

| Where | Cell | From the forge |
| --- | --- | --- |
| Lake Honrich at Riften | RiftenOrigin | 754 units |
| the river at Riverwood | Riverwood02 | 2,338 units |

### Study desks (4), 26 Oct 2026 (#1387)

| Where | Beside | From its anchor | Nearest solid thing |
| --- | --- | --- | --- |
| the Arcanaeum, the College of Winterhold | a square reading table | 92 units | that table, 33 units |
| the Hall of Attainment, the College of Winterhold | the round table | 109 units | that table, 36 units |
| the Hall of Countenance, the College of Winterhold | the square table on the lower floor | 138 units | a wall shelf, 33 units |
| the Hall of the Elements, the College of Winterhold | a bench | 167 units | that bench, 45 units |

### Writing desks (4), 23 Dec 2026 (#4672)

Each at its hall's study desk, where Skyrim sets the writing chair at a NobleDesk01: 89 units from the desk.

| Where | Nearest solid thing |
| --- | --- |
| the Arcanaeum, the College of Winterhold | a square reading table, 70 units |
| the Hall of Attainment, the College of Winterhold | a bench, 39 units |
| the Hall of Countenance, the College of Winterhold | a wall shelf, 57 units |
| the Hall of the Elements, the College of Winterhold | a bench, 82 units |

### Cooking pots (2), 27 Nov 2026 (#6893)

| Where | Beside | From its anchor | Nearest solid thing | Placed by |
| --- | --- | --- | --- | --- |
| the New Gnisis Cornerclub, Windhelm | the room's cooking stone and spit | 120 units | the cooking stone, 31 units | the content plugin |
| the inn at North Keep | the fireplace | 281 units | a bench, 36 units | the server at startup |

Skyrim's own small cooking pot (CraftingCookingPotSm, 1010b3), the one the other inns' cooks work at. Measured on the box on 27 Nov over main once the cook kind merged (#7191).

Measured on the box on 26 Oct, when the station table first read the floor items Thornswood-Last.esp switches off (#3077) as nothing in the way. Three spots measured before that moved within their cells: Arcadia's Cauldron's lab, and the well buckets at Hrodulf's House and in POITundra08.

### Where the rule led to the other server's spot

As first measured on 17 October 2026, Elgrim's Elixirs' lab stood 114 units from where the other server's stood, Arcadia's Cauldron's 610 and Angeline's Aromatics' 569: the rule puts a lab beside Skyrim's own, and so did that server. Riverwood's kiln was 829 units from that server's Riverwood kiln and Chillfurrow's hive 950 from one of its two there; Rorikstead's two hives stood in the cell where it had one, 1,355 and 2,215 units from it. The four salt quarries were nowhere near its salt quarries, and every other spot was somewhere it never placed anything. The labs have since moved to their walls.

## Left out, and why

Nothing is placed where the measure refuses every spot. Measured on 23 Dec 2026; `game/data/station-sites.json` lists every anchor tried and the counts of what refused it.

- Charcoal kiln, Markarth: no usable chopping block stands in the open world within 20,000 units of the forge. Salvius Farm's (15,707 units) has an enable parent, so it is not always there.
- Charcoal kiln, Solitude: Katla's Farm's chopping block, the only one within 20,000 units, has no clear, flat navmesh of the kiln's 441 by 535 units beside it, even among plants: refused mostly for off the navmesh, the wheat field, and the farm's own furniture.
- Charcoal kiln, Falkreath and Riften: none of the chopping blocks nearest the town has that ground beside it; refused mostly for off the navmesh, slopes, rocks and fences, and at Falkreath the bench's 1,000 units.
- Beehive, Battle-Born Farm, Dragon Bridge Farm, Merryfair Farm and Sarethi Farm: none of the crop plots nearest the farm has clear, flat ground beside it; refused for thickets, fences, slopes and, at Battle-Born and Sarethi, cells that JK's Whiterun's Outskirts and Water for ENB change before the content plugin.
- Soul gem bench, the Jarl's Longhouse, Falkreath: on the enchanter's floor there is no clear spot within 900 units. Measured by what the models draw, the elk heads mounted on the posts still hang over what floor is flat, and the rest is off the navmesh or a storey away.
- Well buckets, 13 of the 30 wells left without one of their own. A spot in a cell a mod changes before the content plugin is refused, so the copy of the cell never undoes the mod's edit; two wells side by side share one bucket:
  - DLC2SkaalVilFarmWell01 in 142ec:Dragonborn.esm: no clear spot within 400 units beside it (4161 off the navmesh; 3773 the ground runs # to #; 3267 on a road or street#; 3129 its cell eda3:Dragonborn.esm: Embers XD.esp changes it before the content plugin).
  - FarmWell01 in 965b:Skyrim.esm: no clear spot within 400 units beside it (4972 its cell 965b:Skyrim.esm: ElysiumEstate.esp changes it before the content plugin; 3483 off the navmesh; 1322 touches DLC1TreeFloraMountainFlower01Yellow; 990 touches WaterPuddleDefaultIntAnkleStill).
  - FarmWell01 in 9ad9:Skyrim.esm: no clear spot within 400 units beside it (12105 on a road or street#; 1209 off the navmesh; 841 touches CommonBench01, where its user stands; 729 touches WallLeanMarker, where its user stands).
  - FarmBWell01 in FalkreathBarracksJail: no clear spot within 400 units beside it (15431 off the navmesh; 257 touches PortGatePole01).
  - ImpWell01 in FellglowKeepExterior02: no clear spot within 400 units beside it (9530 off the navmesh; 3455 the ground runs # to #; 1000 touches ImpExtBldgStraight03; 707 touches FarmBench01F, where its user stands).
  - ImpWell01 in FortGreenwall04: no clear spot within 400 units beside it (12503 off the navmesh; 3185 touches RiftenRWHallLadderDoor01, its way through).
  - ImpWell01 in FortGreymoorExterior03: no clear spot within 400 units beside it (10989 its cell 99e8:Skyrim.esm: Embers XD.esp changes it before the content plugin; 3868 off the navmesh; 767 touches ImpDoorDoubleLoad01, its way through; 64 the ground runs # to #).
  - ImpWell01 in FortSungardCourtyard: the well 352a9:Skyrim.esm is not placed, or is switched off or has an enable parent.
  - FarmWell01 in POITundra08: it shares the bucket of well-23, 80 units away.
  - GenericWell01 in SSewersSolitude02: the well 27172:SkyrimSewers.esp stands in a cell of skyrimsewers.esp, which is not a master of Thornswood-Content.esp.
  - FarmBWell01 in SSewersWRBurrow: the well 3907d:SkyrimSewers.esp stands in a cell of skyrimsewers.esp, which is not a master of Thornswood-Content.esp.
  - FarmBWell01 in WindhelmMarketplaceExterior: no clear spot within 400 units beside it (10897 off the navmesh; 2588 touches ImpExtBlocks01SnowLight; 844 its ground is more than # from the anchor's height; 676 touches TreeFloraHangingMoss01).
  - RTPlazaWell01 in bcd0:Skyrim.esm: no clear spot within 400 units beside it (15688 off the navmesh).
- Water buckets, 7 of the 9 left out: no river water, or for Riften lake water, within 3,000 units of the forge that has a clear spot at its edge. Whiterun's and Markarth's streams are placed water the records do not class as a river cell, and Windhelm's and Solitude's nearest water is the sea's:
  - the river at Dawnstar: 98048 not by river or lake water.
  - the river at Falkreath: 97936 not by river or lake water; 65 off the navmesh; 45 touches TreeThicket01; 2 not at the water's edge.
  - the river at Markarth: 98048 not by river or lake water.
  - the river at Morthal: 98048 not by river or lake water.
  - the river at Solitude: 98048 not by river or lake water.
  - the river at Whiterun: 98048 not by river or lake water.
  - the river at Windhelm: 98048 not by river or lake water.
- Lod's house in Falkreath, which Skyrim marks as a farm, has 3 crop plots near its door: a smith's yard, not a field, so no hive.

To change one: edit the kind's rule or a site in `SITES` in `scripts/dev/Build-StationSites.py` on a branch with main merged in, push it, and measure its sites on the box before it merges (#7190): `pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Stations -Branch <the branch's newest commit>'`. It lays main's newest content build under the branch, makes the branch's own plugins and the tables the last plugin is made from, measures with the branch's builder, and hands back `game/data/station-sites.json` alone, or says which site stopped it. The table goes in the same pull request, with this page's sites. The content plugin and the tables are not committed (#5191): the box builds them over the new sites at the next merge, `scripts/mods/Rebuild-ContentTables.ps1` running every builder in the order `scripts/mods/content-tables.json` gives.

When the collection's load order moves, `game/tests/test-2553-station-sites.js` says the table was measured against another order, and the stations are measured again over it: `pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Stations'` lays the newest content build the box keeps (the tables of the order it builds against) over main, measures the stations over the record's plugins, then builds the plugin and every table over the new sites, and hands back every file, keeping nothing. Its `game/data/station-sites.json` goes in a pull request with this page's sites, and the next build places them. The sites are measured on purpose rather than in every build because the woodworking benches are measured with the stations in the way and the stations keep clear of the benches (#6192).

## Woodworking benches (#516)

Patrick, 12 Oct 2026: our own woodworking bench, at least one in every major hold and some minor towns, placed by Claude.

### Base records

- KYWD `ThornswoodCraftingWoodworking` (0x050154E1) in `Thornswood-Content.esp`
- FURN `ThornswoodCraftingWoodworkingWorkbench` (0x050154E2), mesh `_BYOH\Furniture\CraftingWorkbench01.nif` (Hearthfire carpenter workbench), create-object bench, carries the keyword above

### Where they stand, 16 Oct 2026

The server stands the benches, once, when it starts, beside a fixed forge read out of the plugins: the same way the notice boards stand (#2516). No plugin places them, and nothing on a timer moves them back.

- `scripts/dev/Build-WoodworkingBenches.py` reads each forge's winning record over the whole load order in `game/data/last-plugin.json`, and works out the bench's point, height and angle from an offset in that forge's own frame. It stops on a site whose spot is not clear: the bench and the place its woodworker stands must lie on the town's navmesh, on ground flat to 16 units and within 60 of the forge's own height, touch no furniture, container, door, item or small static, and keep 30 units from the nearest of them.
- `game/data/woodworking-benches.json` is what it measured at each spot: the forge and every plugin that touches it, the point and angle, the ground under the bench, the nearest solid thing and why the spot was chosen.
- The gamemode's `WOODWORKING_BENCHES` block is that table; `standBenches()` in the property block stands them at start.
- `game/tests/test-516-woodworking-benches.js` holds all of it together, and on a machine with the game reads the plugins again.

| Town | Forge | Bench from the forge | Nearest solid thing |
| --- | --- | --- | --- |
| Whiterun | Warmaiden's, `c430a:Skyrim.esm` (not the Skyforge) | 906 units, across the street from the smithy | 32 units away |
| Solitude | Beirand's, `4e3e9:Skyrim.esm` | 201 units, behind the smith in the open yard | the smelter, 34 units |
| Windhelm | the blacksmith yard by the gate, `f7798:Skyrim.esm` | 260 units, behind the smith | the grindstone, 53 units |
| Markarth | Ghorza's, `514d8:Skyrim.esm` | 743 units, on the walk a step below the forge | a fern, 34 units |
| Riften | The Scorched Hammer, `53481:Skyrim.esm` | 260 units, to the smith's right on the same boards | a signpost, 70 units |
| Falkreath | Lod's, `99b8a:Skyrim.esm` | 388 units, to the smith's left | a lean spot on the wall, 40 units |
| Dawnstar | Rustleif's, `cadf6:Skyrim.esm` | 449 units, behind the smith | a barrel, 31 units |
| Riverwood | Alvor's, `d6987:Skyrim.esm` | 400 units, to the smith's left, nowhere near the kiln | a lean spot on the wall, 44 units |

Three sites moved on 16 Oct (#2553). Until then the other server's records in Thornswood-Content.esp moved and turned Whiterun's and Riften's forges and shrank and moved Windhelm's tanning rack. With those records gone, Skyrim's own forges and rack stand where Skyrim puts them: Whiterun's bench kept its spot, measured from the forge where it now stands; Riften's forge stands on the old spot, so the bench is beside it; Windhelm's rack is back beside the old spot, so the bench is behind the smith.

No bench, and why, measured over the same load order:

- Winterhold: no forge and no anvil of Skyrim's own. JK's Skyrim gave it an anvil, and it left the collection on 20 Dec 2026 (#9569).
- Morthal: no forge and no anvil of Skyrim's own. JK's Skyrim gave it an anvil, and it left the collection on 20 Dec 2026 (#9569). Thornswood places Skyrim's own anvil and forge where JK's stood (Patrick, 27 Dec 2026, A on q-9569-morthal-forge, [DECIDED.md](../DECIDED.md)), and Morthal's bench, kiln and water bucket come back beside them once that spot is measured over the new load order.
- Rorikstead: no forge and no anvil of Skyrim's own. JK's Skyrim gave it an anvil yard, and it left the collection on 20 Dec 2026 (#9569).
- Ivarstead: no forge and no anvil at all.
- Dragon Bridge: no forge of Skyrim's own. JK's Skyrim gave it one, and it left the collection on 20 Dec 2026 (#9569).

Never at the charcoal kiln (#2337): the harness refuses any bench within 1,000 units of one.

Never on a road or street (#9501, 22 Dec 2026): no part of a bench or the place its woodworker stands lies on a triangle the navmesh marks as a preferred path, the roads and streets Bethesda sets so people walk them, the same rule the stations keep (#8980). Dawnstar's bench stood on the boards people walk past Rustleif's forge. A town's offset and turn in SITES are where its bench is wanted; when that spot breaks a rule, the bench stands at the clear spot nearest it, tried every 15 degrees, a turn costing as much as 60 units, within 640 units of the forge or of the spot it wants, and the table records the offset it wanted and why it moved. Measured 22 Dec 2026, Whiterun's old spot was on the main street and nothing within 800 units of its forge is clear, so its bench is wanted across the street now. Riften's and Falkreath's benches move by the search, so their rows above say where they were wanted; `game/data/woodworking-benches.json` says where they stand.

To move one: `python scripts/dev/Build-WoodworkingBenches.py --search <town>` lists the clear spots the build picks from, nearest the forge first. Change the town's offset or turn in SITES, run the builder without `--search`, and run the harness.

### Still to do

Nothing for the woodworking recipes. The Woodwright's recipes that sat at the forge in plugins loading after Thornswood-Content.esp are moved to the woodworking bench by Thornswood-Last.esp (#3120); the trailing plugin once planned for them never shipped and is gone.
