# NPC population catalogue

Generated from the winning records in the 107-plugin load order.
These are source policies and counts. Release proof is recorded separately.

14,668 placements inspected; 4,883 retained; 9,785 excluded.

Named pets and named enemies are excluded even when their source record lacks the Unique flag.
Merchant traders and exterior transport services remain available.

[All retained spawn coordinates](../game/data/NPC-SPAWNS.csv) and [animal habitat coordinates](../game/data/HUNTING-SPOTS.csv)
list source identities, species, location, tier, cap, return interval and home radius.
Each row is one authored identity, not a per-person spawn. A dead identity returns once after its
listed interval; the deadline persists through restart. A corpse yields one shared dressing per life.

| Hold | Retained NPCs |
|---|---:|
| Eastmarch | 475 |
| Falkreath | 401 |
| Haafingar | 349 |
| Hjaalmarch | 382 |
| Solstheim | 451 |
| Whiterun | 523 |
| Winterhold | 505 |
| no hold | 304 |
| the Pale | 377 |
| the Reach | 531 |
| the Rift | 585 |

City animals: at most six per location. Farm livestock: at most eight per location.
Bandit camps: at most seven enemies, 45-minute returns. Giant camps: at most two giants
and four mammoths, four-hour returns. Camps have separate type baselines, without location tiers.
Wilderness tiles are 4,096 units: at most four enemies, three wolves, two other large predators
and six of each other animal species per tile. Cave and dungeon caps are shared across their rooms.

| Tier | Cave/dungeon cap | Return minutes |
|---|---:|---:|
| 1 | 8 | 30 |
| 2 | 12 | 45 |
| 3 | 16 | 60 |
| 4 | 20 | 90 |

## Contents

- [Locations](#locations)

## Locations

One row for each hold, habitat and tier among a place's NPCs, so a place that spans more
than one is on more than one row, and the rows add up to the hold table.

### Eastmarch

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Abandoned Prison | Eastmarch | dungeon | 1 | 3 | enemy 3 | 30 |
| Ansilvund | Eastmarch | dungeon | 1 | 8 | enemy 8 | 30 |
| Bonestrewn Crest | Eastmarch | dungeon | 1 | 8 | animal 8 | 30 |
| Brandy-Mug Farm | Eastmarch | farm |  | 3 | animal 3 | 20 |
| Broken Limb Camp | Eastmarch | giant-camp |  | 2 | enemy 2 | 240 |
| Cradlecrush Rock | Eastmarch | giant-camp |  | 1 | enemy 1 | 240 |
| Cragslane Cavern | Eastmarch | bandit-camp |  | 3 | animal 3 | 45 |
| Cragslane Cavern | Eastmarch | cave | 1 | 3 | animal 3 | 30 |
| Cragwallow Slope | Eastmarch | dungeon | 1 | 8 | enemy 8 | 30 |
| Cronvangr Hall | Eastmarch | cave | 1 | 4 | animal 4 | 30 |
| Cronvangr Hall | Eastmarch | dungeon | 1 | 4 | animal 4 | 30 |
| Darkwater Crossing | Eastmarch | wilderness |  | 4 | animal 4 | 20 |
| Dockside Warehouse | Eastmarch | dungeon | 1 | 8 | enemy 8 | 30 |
| DragonMoundVolcanicTundra01 | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| Fort Amol | Eastmarch | wilderness |  | 6 | animal 2, enemy 4 | 20, 45 |
| Frozen Caverns | Eastmarch | cave | 1 | 8 | enemy 8 | 30 |
| Gallows Rock | Eastmarch | bandit-camp |  | 2 | animal 2 | 45 |
| Hlaalu Farm | Eastmarch | farm |  | 4 | animal 4 | 20 |
| Hollyfrost Farm | Eastmarch | farm |  | 5 | animal 5 | 20 |
| Imperial Military Camp | Eastmarch | dungeon | 1 | 2 | animal 2 | 30 |
| Kagrenzel | Eastmarch | dungeon | 2 | 5 | animal 2, enemy 3 | 45 |
| Kynesgrove | Eastmarch | wilderness |  | 5 | animal 5 | 20 |
| KynesgroveBurialMound09 | Eastmarch | wilderness |  | 4 | animal 4 | 20 |
| Lost Knife Hideout | Eastmarch | bandit-camp |  | 8 | animal 1, enemy 7 | 45 |
| Lost Knife Hideout | Eastmarch | cave | 1 | 8 | enemy 8 | 30 |
| Mara's Eye Pond | Eastmarch | dungeon | 1 | 7 | animal 5, enemy 2 | 30 |
| Mixwater Mill | Eastmarch | wilderness |  | 4 | animal 4 | 20 |
| Morvunskar | Eastmarch | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| Morvunskar Crypts | Eastmarch | dungeon | 2 | 12 | animal 6, enemy 6 | 45 |
| Mzulft | Eastmarch | dungeon | 2 | 12 | animal 6, enemy 6 | 45 |
| MzulftExterior02 | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| Narzulbur | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| POISnowy18 | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| POIVolcanicTundra02 | Eastmarch | wilderness |  | 3 | animal 3 | 30 |
| POIVolcanicTundra03 | Eastmarch | wilderness |  | 1 | enemy 1 | 45 |
| POIVolcanicTundra09 | Eastmarch | wilderness |  | 3 | enemy 3 | 45 |
| POIVolcanicTundra10 | Eastmarch | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| POIVolcanicTundra13 | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| POIVolcanicTundra14 | Eastmarch | wilderness |  | 1 | enemy 1 | 45 |
| POIVolcanicTundra15 | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| Refugees' Rest | Eastmarch | wilderness |  | 3 | animal 3 | 20, 30 |
| Riverside Shack | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| Skuldafn | Eastmarch | dungeon | 1 | 8 | enemy 8 | 30 |
| Snapleg Cave | Eastmarch | cave | 2 | 12 | animal 10, enemy 2 | 45 |
| Steamcrag Camp | Eastmarch | giant-camp |  | 2 | animal 1, enemy 1 | 240 |
| Stony Creek Cave | Eastmarch | cave | 1 | 5 | enemy 5 | 30 |
| TestVolcanicTundra | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| The Atronach Doomstone | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| Traitor's Post | Eastmarch | wilderness |  | 4 | enemy 4 | 45 |
| Uttering Hills Camp | Eastmarch | bandit-camp |  | 2 | enemy 2 | 45 |
| Uttering Hills Camp | Eastmarch | cave | 1 | 8 | enemy 8 | 30 |
| Windhelm | Eastmarch | city |  | 9 | trader 6, transport 3 | 45, 360 |
| Windhelm Sewers | Eastmarch | sewer | 1 | 8 | enemy 8 | 30 |
| WindhelmMarketplaceExterior | Eastmarch | city |  | 6 | animal 6 | 20 |
| Witchmist Grove | Eastmarch | dungeon | 3 | 1 | enemy 1 | 60 |

### Eastmarch, open ground

#### open ground in Tamriel, part 1 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |

#### open ground in Tamriel, part 2 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20, 60 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 4 | animal 3, enemy 1 | 20, 45 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 5 | animal 5 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Eastmarch | wilderness |  | 24 | animal 24 | 20, 30, 240 |

### Falkreath

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Ancient's Ascent | Falkreath | dungeon | 1 | 2 | animal 2 | 30 |
| Arkngthamz | Falkreath | dungeon | 2 | 12 | animal 7, enemy 5 | 45 |
| Bannermist Tower | Falkreath | wilderness |  | 4 | animal 1, enemy 3 | 20, 45 |
| Bilegulch Mine | Falkreath | bandit-camp |  | 3 | enemy 3 | 45 |
| Bilegulch Mine | Falkreath | dungeon | 1 | 1 | enemy 1 | 30 |
| Bleak Falls Barrow | Falkreath | dungeon | 1 | 8 | enemy 8 | 30 |
| BleakFallsTower | Falkreath | wilderness |  | 3 | enemy 3 | 45 |
| Bloated Man's Grotto | Falkreath | dungeon | 1 | 2 | animal 2 | 30 |
| Bloodlet Throne | Falkreath | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Bonechill Passage | Falkreath | dungeon | 1 | 2 | animal 2 | 30 |
| Brittleshin Pass | Falkreath | dungeon | 1 | 6 | enemy 6 | 30 |
| Cracked Tusk Keep | Falkreath | bandit-camp |  | 7 | animal 1, enemy 6 | 45 |
| Crossroads Watchtower | Falkreath | dungeon | 1 | 1 | enemy 1 | 30 |
| Darkshade Copse | Falkreath | dungeon | 1 | 6 | animal 6 | 30 |
| Dragon Lair 3 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| DragonMoundPineForest03 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| DragonMoundTundra01 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| E3 Bleak Falls Barrow | Falkreath | dungeon | 1 | 8 | enemy 8 | 30 |
| Embershard | Falkreath | bandit-camp |  | 2 | animal 1, enemy 1 | 45 |
| Embershard | Falkreath | dungeon | 1 | 6 | enemy 6 | 30 |
| Evergreen Grove | Falkreath | dungeon | 1 | 2 | enemy 2 | 30 |
| Falkreath | Falkreath | city |  | 10 | animal 5, trader 4, transport 1 | 20, 45, 360 |
| Fort Neugrad | Falkreath | wilderness |  | 5 | animal 1, enemy 4 | 20, 45 |
| Glenmoril Coven | Falkreath | dungeon | 2 | 3 | animal 2, enemy 1 | 45 |
| Granite Hill | Falkreath | city |  | 4 | animal 3, trader 1 | 20, 360 |
| Granite Hill Crawl Space | Falkreath | dungeon | 2 | 12 | enemy 12 | 45 |
| Greywater Grotto | Falkreath | dungeon | 1 | 5 | animal 5 | 30 |
| HHpathShrine05 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| Haemar's Shame | Falkreath | cave | 1 | 6 | enemy 6 | 30 |
| Haemar's Shame | Falkreath | dungeon | 1 | 2 | animal 1, enemy 1 | 30 |
| Half-moon Mill | Falkreath | wilderness |  | 4 | animal 4 | 20 |
| Halldir's Cairn | Falkreath | dungeon | 1 | 8 | enemy 8 | 30 |
| Helgen | Falkreath | interior |  | 5 | animal 5 | 20 |
| Helgen | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| Ilinalta's Deep | Falkreath | dungeon | 1 | 8 | animal 3, enemy 5 | 30 |
| Knifepoint Ridge | Falkreath | bandit-camp |  | 7 | enemy 7 | 45 |
| Knifepoint Ridge | Falkreath | dungeon | 1 | 1 | enemy 1 | 30 |
| Lakeview Manor | Falkreath | wilderness |  | 4 | animal 4 | 20 |
| Lost Echo Cave | Falkreath | cave | 1 | 6 | animal 3, enemy 3 | 30 |
| Lost Echo Cave | Falkreath | dungeon | 1 | 2 | animal 2 | 30 |
| Moss Mother Cavern | Falkreath | dungeon | 1 | 5 | animal 2, enemy 3 | 30 |
| North Skybound Watch | Falkreath | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Northkeep | Falkreath | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| Oakwood | Falkreath | city |  | 3 | animal 3 | 20 |
| Oakwood Sewer | Falkreath | sewer | 1 | 2 | animal 2 | 30 |
| POIPineForest02 | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| POIPineForest04 | Falkreath | wilderness |  | 2 | animal 2 | 30 |
| POIPineForest06 | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| POIPineForest10 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| POIPineForest11 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| POIPineForest12 | Falkreath | wilderness |  | 2 | enemy 2 | 45 |
| POIPineForest13 | Falkreath | wilderness |  | 1 | enemy 1 | 45 |
| POIPineForest17 | Falkreath | wilderness |  | 2 | enemy 2 | 45 |
| POIPineForest19 | Falkreath | wilderness |  | 2 | animal 2 | 60 |
| POIPineForest20 | Falkreath | wilderness |  | 2 | enemy 2 | 45 |
| POIPineForest21 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| POIPineForest23 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| POIPineForest24 | Falkreath | wilderness |  | 1 | enemy 1 | 45 |
| POIPineForest25 | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| POIPineForest29 | Falkreath | wilderness |  | 3 | animal 3 | 30 |
| POIPineForest33 | Falkreath | wilderness |  | 2 | enemy 2 | 45 |
| POITundra08 | Falkreath | wilderness |  | 4 | animal 4 | 20 |
| POITundra26 | Falkreath | wilderness |  | 2 | enemy 2 | 45 |
| Peak's Shade Tower | Falkreath | dungeon | 1 | 1 | enemy 1 | 30 |
| Pinewatch | Falkreath | dungeon | 1 | 8 | enemy 8 | 30 |
| Roadside Ruins | Falkreath | wilderness |  | 1 | enemy 1 | 45 |
| Secunda's Shelf | Falkreath | giant-camp |  | 2 | enemy 2 | 240 |
| Shriekwind Bastion | Falkreath | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| Sons of Skyrim Military Camp | Falkreath | dungeon | 1 | 2 | animal 2 | 30 |
| Southfringe Sanctum | Falkreath | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| Sunderstone Gorge | Falkreath | dungeon | 1 | 8 | enemy 8 | 30 |
| TestWispExt02 | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| The Estates' Edge | Falkreath | interior |  | 1 | trader 1 | 360 |
| Twilight Sepulcher | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| Warehouses | Falkreath | interior |  | 3 | animal 3 | 20 |

### Falkreath, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Falkreath | wilderness |  | 1 | transport 1 | 45 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 4 | animal 3, enemy 1 | 20, 45 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 3 | animal 3 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Falkreath | wilderness |  | 16 | animal 9, enemy 5, transport 2 | 20, 30, 45 |

### Haafingar

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Brinewater Grotto | Haafingar | wilderness |  | 5 | animal 4, transport 1 | 20, 45 |
| Broken Oar Grotto | Haafingar | bandit-camp |  | 7 | enemy 7 | 45 |
| Castle Volkihar | Haafingar | wilderness |  | 4 | enemy 4 | 45 |
| Clearpine Pond | Haafingar | dungeon | 1 | 5 | animal 2, enemy 3 | 30 |
| DLC1IcewaterJetty | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| Dainty Sload | Haafingar | wilderness |  | 2 | enemy 2 | 45 |
| Dragon Bridge Farm | Haafingar | farm |  | 1 | transport 1 | 45 |
| East Empire Company Warehouse | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| Fort Hraggstad | Haafingar | wilderness |  | 4 | enemy 4 | 45 |
| Ironback Hideout | Haafingar | wilderness |  | 3 | enemy 3 | 45 |
| IrontreeMillExterior | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| Katla's Farm | Haafingar | farm |  | 6 | animal 6 | 20 |
| Kilkreath Ruins | Haafingar | dungeon | 3 | 16 | animal 1, enemy 15 | 60 |
| Northwatch Keep | Haafingar | dungeon | 2 | 2 | animal 2 | 45 |
| Orphan's Tear | Haafingar | dungeon | 1 | 3 | enemy 3 | 30 |
| OrphansTearExterior02 | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| POINorthernCoast08 | Haafingar | wilderness |  | 2 | animal 2 | 60 |
| POINorthernCoast11 | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| POIReach09 | Haafingar | wilderness |  | 1 | animal 1 | 60 |
| POITundra39 | Haafingar | wilderness |  | 3 | animal 1, enemy 2 | 20, 45 |
| Pinefrost Tower | Haafingar | wilderness |  | 2 | animal 2 | 30 |
| Pinemoon Cave | Haafingar | cave | 1 | 5 | animal 2, enemy 3 | 30 |
| Potema's Catacombs | Haafingar | dungeon | 1 | 8 | enemy 8 | 30 |
| Ravenscar Hollow | Haafingar | dungeon | 2 | 6 | animal 3, enemy 3 | 45 |
| Reeking Cave | Haafingar | cave | 1 | 1 | animal 1 | 30 |
| Rimerock Burrow | Haafingar | dungeon | 2 | 2 | enemy 2 | 45 |
| Shadowgreen Cavern | Haafingar | dungeon | 1 | 8 | animal 4, enemy 4 | 30 |
| Solitude | Haafingar | city |  | 8 | trader 6, transport 2 | 45, 360 |
| Solitude Catacombs | Haafingar | dungeon | 1 | 3 | enemy 3 | 30 |
| Solitude Sawmill | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| Solitude Sewers | Haafingar | sewer | 1 | 8 | animal 8 | 30 |
| Sons of Skyrim Military Camp | Haafingar | dungeon | 1 | 2 | animal 2 | 30 |
| Steepfall Burrow | Haafingar | dungeon | 1 | 5 | animal 5 | 30 |
| Thalmor Embassy | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| The Katariah | Haafingar | dungeon | 1 | 2 | animal 2 | 30 |
| The Mind Of A Madman | Haafingar | interior |  | 1 | animal 1 | 20 |
| Volkihar Ruins | Haafingar | dungeon | 2 | 12 | enemy 12 | 45 |
| Volkihar Undercroft | Haafingar | dungeon | 2 | 12 | animal 2, enemy 10 | 45 |
| Volskygge | Haafingar | dungeon | 3 | 16 | animal 4, enemy 12 | 60 |
| Widow's Watch Ruins | Haafingar | wilderness |  | 1 | enemy 1 | 45 |
| Wolfskull Cave | Haafingar | cave | 1 | 8 | enemy 8 | 30 |

### Haafingar, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Haafingar | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 4 | enemy 4 | 45 |
| open ground in Tamriel | Haafingar | wilderness |  | 4 | enemy 4 | 45 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Haafingar | wilderness |  | 5 | animal 4, enemy 1 | 20, 30, 45 |

### Hjaalmarch

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Abandoned Shack | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| Brood Cavern | Hjaalmarch | cave | 1 | 3 | animal 3 | 30 |
| Brood Cavern | Hjaalmarch | dungeon | 1 | 2 | animal 2 | 30 |
| CWMission07ImperialCamp01 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| Chillwind Depths | Hjaalmarch | dungeon | 2 | 12 | animal 5, enemy 7 | 45 |
| Dead Men's Respite | Hjaalmarch | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| DragonMoundTundraMarsh03 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| Eldersblood Peak | Hjaalmarch | dungeon | 3 | 4 | animal 4 | 60 |
| Folgunthur | Hjaalmarch | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Fort Snowhawk | Hjaalmarch | wilderness |  | 4 | enemy 4 | 45 |
| Labyrinthian | Hjaalmarch | dungeon | 3 | 16 | animal 8, enemy 8 | 60 |
| LabyrinthianExterior04 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| LabyrinthianExterior05 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| Markarth Side | Hjaalmarch | city |  | 4 | animal 2, trader 2 | 20, 360 |
| Morthal | Hjaalmarch | city |  | 9 | animal 3, trader 4, transport 2 | 20, 45, 360 |
| Movarth's Lair | Hjaalmarch | dungeon | 1 | 8 | animal 3, enemy 5 | 30 |
| Mzinchaleft | Hjaalmarch | dungeon | 2 | 12 | enemy 12 | 45 |
| Orotheim | Hjaalmarch | bandit-camp |  | 5 | enemy 5 | 45 |
| POINorthernCoast07 | Hjaalmarch | wilderness |  | 6 | animal 6 | 20 |
| POINorthernCoast17 | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| POISnowy02 | Hjaalmarch | wilderness |  | 1 | enemy 1 | 45 |
| POISnowy09 | Hjaalmarch | wilderness |  | 3 | animal 3 | 30 |
| POISnowy27a | Hjaalmarch | wilderness |  | 1 | animal 1 | 30 |
| POITundra18 | Hjaalmarch | wilderness |  | 1 | enemy 1 | 45 |
| POITundra20 | Hjaalmarch | wilderness |  | 1 | animal 1 | 60 |
| POITundra23 | Hjaalmarch | wilderness |  | 1 | animal 1 | 60 |
| POITundra25 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| POITundra27 | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| POITundra28 | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| Robber's Gorge | Hjaalmarch | bandit-camp |  | 9 | animal 3, enemy 6 | 45 |
| Skyborn Altar | Hjaalmarch | dungeon | 1 | 5 | animal 1, enemy 4 | 30 |
| Sons of Skyrim Military Camp | Hjaalmarch | dungeon | 1 | 3 | animal 3 | 30 |
| Stonehill Bluff | Hjaalmarch | giant-camp |  | 1 | enemy 1 | 240 |
| StonehillBluffExterior04 | Hjaalmarch | wilderness |  | 1 | enemy 1 | 45 |
| Stonehills | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| Talking Stone Camp | Hjaalmarch | giant-camp |  | 4 | animal 2, enemy 2 | 240 |
| TestFrozenMarsh | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| The Apprentice Doomstone | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| The Icerunner | Hjaalmarch | dungeon | 1 | 4 | enemy 4 | 30 |
| The Lord Doomstone | Hjaalmarch | wilderness |  | 3 | enemy 3 | 45 |
| Ustengrav | Hjaalmarch | bandit-camp |  | 10 | animal 3, enemy 7 | 45 |
| Valkygg | Hjaalmarch | dungeon | 3 | 1 | animal 1 | 60 |
| Windstad Manor | Hjaalmarch | wilderness |  | 5 | animal 5 | 20 |

### Hjaalmarch, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 5 | animal 5 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Hjaalmarch | wilderness |  | 17 | animal 17 | 20, 30, 60 |

### Solstheim

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Ashfallow Citadel | Solstheim | dungeon | 3 | 1 | animal 1 | 60 |
| Beast Stone | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| Benkongerike | Solstheim | dungeon | 1 | 8 | enemy 8 | 30 |
| Bloodskal Barrow | Solstheim | bandit-camp |  | 4 | enemy 4 | 45 |
| Bloodskal Barrow | Solstheim | dungeon | 2 | 3 | enemy 3 | 45 |
| Bristleback Cave | Solstheim | cave | 1 | 8 | enemy 8 | 30 |
| Brodir Grove | Solstheim | bandit-camp |  | 3 | enemy 3 | 45 |
| Broken Tusk Mine | Solstheim | dungeon | 1 | 8 | enemy 8 | 30 |
| Castle Karstaag Ruins | Solstheim | cave | 1 | 5 | enemy 5 | 30 |
| Castle Karstaag Ruins | Solstheim | dungeon | 1 | 3 | enemy 3 | 30 |
| Colcinder Cave | Solstheim | cave | 3 | 7 | animal 4, enemy 3 | 60 |
| DLC2POIAsh01 | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| DLC2POIAsh01DB | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| DLC2POIAsh02 | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| DLC2POIAsh02DB | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| DLC2POIAsh03DB | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| DLC2POIAsh04DB | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| DLC2POIAshRJ01 | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| DLC2POIDragonMound01DB | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| DLC2POIEast01DB | Solstheim | wilderness |  | 3 | animal 2, enemy 1 | 20, 30, 45 |
| DLC2POIEast02DB | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| DLC2POIJS01 | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| DLC2POIJS03 | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| DLC2POIJS04 | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| DLC2POINorth01DB | Solstheim | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| DLC2POINorth03DB | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| DLC2POINorthRJ01 | Solstheim | wilderness |  | 4 | animal 4 | 20 |
| DLC2POINorthRJ02 | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| DLC2POINorthRJ03 | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| DLC2POISpider02 | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| DLC2POIWestRJ01 | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| DLC2TelMithrynGraveyard | Solstheim | wilderness |  | 3 | animal 2, enemy 1 | 20, 45 |
| DLC2ThirskMeadHallExterior01 | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| Damphall Mine | Solstheim | bandit-camp |  | 3 | enemy 3 | 45 |
| Damphall Mine | Solstheim | dungeon | 2 | 12 | enemy 12 | 45 |
| Fahlbtharz | Solstheim | dungeon | 3 | 16 | animal 10, enemy 6 | 60 |
| Fort Frostmoth | Solstheim | dungeon | 3 | 16 | animal 5, enemy 11 | 60 |
| Frossel | Solstheim | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| Glacial Cave | Solstheim | cave | 1 | 3 | enemy 3 | 30 |
| Glacial Cave | Solstheim | dungeon | 1 | 2 | animal 2 | 30 |
| Gyldenhul Barrow | Solstheim | dungeon | 4 | 2 | enemy 2 | 90 |
| Haknir's Shoal | Solstheim | bandit-camp |  | 2 | animal 2 | 45 |
| Headwaters of Harstrad | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| Highpoint Tower | Solstheim | dungeon | 3 | 16 | animal 6, enemy 10 | 60 |
| Horker Island | Solstheim | wilderness |  | 4 | animal 4 | 20 |
| Hrodulf's House | Solstheim | bandit-camp |  | 4 | enemy 4 | 45 |
| Hrothmund's Barrow | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| Kagrumez | Solstheim | dungeon | 3 | 1 | enemy 1 | 60 |
| Kolbjorn Barrow | Solstheim | dungeon | 4 | 7 | enemy 7 | 90 |
| Moesring Pass | Solstheim | dungeon | 1 | 6 | animal 1, enemy 5 | 30 |
| Nchardak | Solstheim | dungeon | 3 | 16 | animal 4, enemy 12 | 60 |
| Northshore Landing | Solstheim | wilderness |  | 5 | animal 5 | 20 |
| Raven Rock | Solstheim | city |  | 6 | trader 4, transport 2 | 45, 360 |
| Raven Rock Mine | Solstheim | dungeon | 4 | 20 | animal 5, enemy 15 | 90 |
| Saering's Watch | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| Skaal Village | Solstheim | city |  | 2 | animal 1, trader 1 | 20, 360 |
| Solstheim | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| Strident Squall | Solstheim | bandit-camp |  | 5 | enemy 5 | 45 |
| Sun Stone | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| Tel Mithryn | Solstheim | interior |  | 1 | trader 1 | 360 |
| Temple of Miraak | Solstheim | dungeon | 4 | 20 | enemy 20 | 90 |
| TestAsh01 | Solstheim | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| Vahlok's Tomb | Solstheim | dungeon | 4 | 20 | enemy 20 | 90 |
| Water Stone | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| White Ridge Barrow | Solstheim | dungeon | 4 | 17 | animal 16, enemy 1 | 90 |

### Solstheim, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 15 | animal 10, enemy 3, transport 2 | 20, 30, 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 4 | animal 2, enemy 2 | 30, 45, 60 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 30 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 30 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 30 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 30 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 60 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 4 | enemy 4 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 4 | animal 4 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | animal 3 | 20 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC2SolstheimWorld | Solstheim | wilderness |  | 2 | animal 2 | 20 |

### Whiterun

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Barleydark Farm | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| Battle-Born Farm | Whiterun | farm |  | 4 | animal 4 | 20 |
| Bleakwind Basin | Whiterun | giant-camp |  | 3 | animal 1, enemy 2 | 240 |
| Broken Fang Cave | Whiterun | cave | 1 | 5 | enemy 5 | 30 |
| Chillfurrow Farm | Whiterun | farm |  | 1 | animal 1 | 20 |
| Cold Rock Pass | Whiterun | dungeon | 1 | 1 | animal 1 | 30 |
| Cold Rock Pass | Whiterun | wilderness |  | 1 | enemy 1 | 45 |
| Drelas Cottage | Whiterun | wilderness |  | 5 | animal 5 | 20 |
| Fellglow Keep | Whiterun | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| Fort Greymoor | Whiterun | wilderness |  | 8 | enemy 8 | 45 |
| Graywinter Watch | Whiterun | dungeon | 1 | 2 | animal 2 | 30 |
| Greenspring Hollow | Whiterun | dungeon | 1 | 1 | animal 1 | 30 |
| Guldun Rock | Whiterun | giant-camp |  | 2 | enemy 2 | 240 |
| HHPathShrine03 | Whiterun | wilderness |  | 2 | animal 2 | 20, 30 |
| HHpathShrine02 | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| Halted Stream Camp | Whiterun | bandit-camp |  | 7 | enemy 7 | 45 |
| Hamvir's Rest | Whiterun | wilderness |  | 4 | enemy 4 | 45 |
| Imperial Military Camp | Whiterun | dungeon | 1 | 1 | animal 1 | 30 |
| Lund's Hut | Whiterun | interior |  | 2 | animal 2 | 20 |
| Lund's Hut | Whiterun | wilderness |  | 4 | animal 4 | 20 |
| Moldering Ruins | Whiterun | dungeon | 1 | 5 | enemy 5 | 30 |
| POITundra01 | Whiterun | wilderness |  | 1 | enemy 1 | 45 |
| POITundra06 | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| POITundra07 | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| POITundra10 | Whiterun | wilderness |  | 5 | animal 5 | 20 |
| POITundra11 | Whiterun | wilderness |  | 3 | animal 1, enemy 2 | 20, 45 |
| POITundra11b | Whiterun | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| POITundra12 | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| POITundra29 | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| POITundra32 | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| POITundra36 | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| Pelagia Farm | Whiterun | farm |  | 1 | animal 1 | 20 |
| Redoran's Retreat | Whiterun | bandit-camp |  | 4 | animal 1, enemy 3 | 45 |
| Riverwood | Whiterun | city |  | 6 | animal 6 | 20 |
| RiverwoodPath | Whiterun | wilderness |  | 1 | animal 1 | 30 |
| Rorikstead | Whiterun | city |  | 6 | animal 6 | 20 |
| Serpent's Bluff Redoubt | Whiterun | dungeon | 1 | 8 | enemy 8 | 30 |
| Shimmermist Cave | Whiterun | cave | 2 | 12 | animal 4, enemy 8 | 45 |
| Silent Moons Camp | Whiterun | bandit-camp |  | 7 | enemy 7 | 45 |
| Sleeping Tree Camp | Whiterun | cave | 1 | 1 | enemy 1 | 30 |
| Sleeping Tree Camp | Whiterun | giant-camp |  | 3 | animal 2, enemy 1 | 240 |
| Swindler's Den | Whiterun | bandit-camp |  | 1 | enemy 1 | 45 |
| Swindler's Den | Whiterun | dungeon | 1 | 8 | enemy 8 | 30 |
| The Ritual Doomstone | Whiterun | wilderness |  | 1 | enemy 1 | 45 |
| ThroatofTheWorldPath01 | Whiterun | wilderness |  | 6 | animal 3, enemy 3 | 20, 45 |
| Valtheim Keep | Whiterun | bandit-camp |  | 6 | enemy 6 | 45 |
| White River Watch | Whiterun | bandit-camp |  | 9 | animal 2, enemy 7 | 45 |
| Whiterun | Whiterun | city |  | 13 | animal 6, trader 6, transport 1 | 20, 45, 360 |
| Whiterun Catacombs | Whiterun | dungeon | 1 | 3 | enemy 3 | 30 |
| Whiterun Sewers | Whiterun | sewer | 1 | 8 | animal 4, enemy 4 | 30 |
| WhiterunPLainsDistrict03 | Whiterun | city |  | 6 | animal 6 | 20 |
| Wilderness | Whiterun | wilderness |  | 1 | animal 1 | 20 |

### Whiterun, open ground

#### open ground in Tamriel, part 1 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | enemy 3 | 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20, 240 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 5 | animal 5 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20, 30 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |

#### open ground in Tamriel, part 2 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 2, enemy 1 | 30, 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 1, enemy 2 | 20, 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 240 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 240 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 2 | enemy 2 | 45 |
| open ground in Tamriel | Whiterun | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Whiterun | wilderness |  | 38 | animal 36, enemy 2 | 20, 45, 240 |

### Winterhold

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Alftand | Winterhold | dungeon | 2 | 12 | animal 1, enemy 11 | 45 |
| Blackreach | Winterhold | dungeon | 2 | 12 | animal 7, enemy 5 | 45 |
| Bleakcoast Cave | Winterhold | cave | 1 | 4 | animal 4 | 30 |
| Driftshade Sanctuary | Winterhold | dungeon | 1 | 1 | animal 1 | 30 |
| Fort Fellhammer | Winterhold | bandit-camp |  | 4 | enemy 4 | 45 |
| Fort Fellhammer | Winterhold | dungeon | 1 | 4 | enemy 4 | 30 |
| Fort Kastav | Winterhold | wilderness |  | 4 | enemy 4 | 45 |
| Frostflow Lighthouse | Winterhold | dungeon | 2 | 12 | animal 9, enemy 3 | 45 |
| Hob's Fall Cave | Winterhold | cave | 1 | 8 | enemy 8 | 30 |
| Imperial Military Camp | Winterhold | dungeon | 1 | 2 | animal 2 | 30 |
| Ironbind Barrow | Winterhold | dungeon | 1 | 8 | animal 4, enemy 4 | 30 |
| Journeyman's Nook | Winterhold | wilderness |  | 1 | enemy 1 | 45 |
| KarliahCampsiteExterior | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| Mount Anthor | Winterhold | dungeon | 1 | 7 | animal 5, enemy 2 | 30 |
| POINorthernCoast05 | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| POINorthernCoast06a | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| POINorthernCoast06b | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| POINorthernCoast13 | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| POINorthernCoast18 | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| POINorthernCoast19 | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| POINorthernCoast21 | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| POISnowy12 | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| POISnowy20 | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| POISnowy24 | Winterhold | wilderness |  | 2 | enemy 2 | 45 |
| POISnowy31 | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| Pride of Tel Vos | Winterhold | dungeon | 1 | 4 | animal 1, enemy 3 | 30 |
| RockjointIslandExterior02 | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| RockjointIslandExteriorOld | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| Saarthal | Winterhold | dungeon | 1 | 8 | enemy 8 | 30 |
| Sea Cave | Winterhold | cave | 1 | 4 | animal 3, enemy 1 | 30 |
| Shrine of Azura | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| Sightless Pit | Winterhold | dungeon | 2 | 12 | animal 4, enemy 8 | 45 |
| Skytemple Ruins | Winterhold | wilderness |  | 7 | animal 1, enemy 6 | 20, 45 |
| Snow Veil Sanctum | Winterhold | dungeon | 1 | 8 | enemy 8 | 30 |
| Snowpoint Beacon | Winterhold | bandit-camp |  | 2 | enemy 2 | 45 |
| Sons of Skyrim Military Camp | Winterhold | dungeon | 1 | 1 | animal 1 | 30 |
| Stillborn Cave | Winterhold | cave | 2 | 11 | animal 4, enemy 7 | 45 |
| Stillborn Cave | Winterhold | dungeon | 2 | 1 | animal 1 | 45 |
| The Midden | Winterhold | dungeon | 1 | 2 | enemy 2 | 30 |
| The Midden Dark | Winterhold | dungeon | 1 | 5 | animal 2, enemy 3 | 30 |
| The Serpent Doomstone | Winterhold | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| The Tower Doomstone | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| Whistling Mine | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| Winter War | Winterhold | bandit-camp |  | 4 | enemy 4 | 45 |
| Winterhold | Winterhold | city |  | 11 | animal 5, trader 5, transport 1 | 20, 45, 360 |
| Winterhold College | Winterhold | interior |  | 1 | trader 1 | 360 |
| WinterholdCollegeJailExterior | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| WinterholdJailExteriorNew | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| Yngol Barrow | Winterhold | dungeon | 1 | 1 | enemy 1 | 30 |
| Yngvild | Winterhold | dungeon | 1 | 7 | enemy 7 | 30 |
| Ysgramor's Tomb | Winterhold | dungeon | 1 | 8 | animal 8 | 30 |

### Winterhold, open ground

#### open ground in Tamriel, part 1 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 5 | animal 5 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 4 | animal 4 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 6 | animal 6 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |

#### open ground in Tamriel, part 2 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 1, enemy 2 | 30, 45 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | Winterhold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | Winterhold | wilderness |  | 40 | animal 34, enemy 5, transport 1 | 30, 45 |

### no hold

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| 0BearQOrigin | no hold | wilderness |  | 2 | animal 2 | 20 |
| Apocrypha | no hold | dungeon | 3 | 7 | enemy 7 | 60 |
| Apocrypha | no hold | dungeon | 3 | 10 | enemy 10 | 60 |
| Apocrypha | no hold | dungeon | 3 | 14 | enemy 14 | 60 |
| Apocrypha | no hold | dungeon | 3 | 8 | enemy 8 | 60 |
| Apocrypha | no hold | dungeon | 3 | 6 | enemy 6 | 60 |
| Apocrypha | no hold | wilderness |  | 3 | enemy 3 | 45 |
| Apocrypha | no hold | wilderness |  | 3 | enemy 3 | 45 |
| BlackreachCity | no hold | wilderness |  | 1 | animal 1 | 20 |
| BlackreachOverpass | no hold | wilderness |  | 1 | enemy 1 | 45 |
| BlackreachTowers | no hold | wilderness |  | 1 | enemy 1 | 45 |
| BlackreachWeatherTest2 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| BlackreachWeatherTest3 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| BrinewaterGrottoOrigin | no hold | wilderness |  | 3 | animal 3 | 20 |
| BrinewaterGrottoStart | no hold | wilderness |  | 2 | animal 2 | 20 |
| DLC01SoulCairnCemetaryKeeper01 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| DLC01SoulCairnCraterKeeper | no hold | wilderness |  | 3 | enemy 3 | 45 |
| DLC01SoulCairnForestKeeper | no hold | wilderness |  | 2 | enemy 2 | 45 |
| DLC01SoulCairnOrigin | no hold | wilderness |  | 4 | enemy 4 | 45 |
| DLC1AncestorGladePortcullis | no hold | wilderness |  | 2 | enemy 2 | 45 |
| DLC1DarkfallPassageEndStart | no hold | wilderness |  | 1 | animal 1 | 60 |
| DLC1FVWayShrine01 | no hold | wilderness |  | 1 | animal 1 | 20 |
| DLC1FalmerValleyPOI02 | no hold | wilderness |  | 1 | animal 1 | 20 |
| DLC1FalmerValleyPOI04 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| DLC1FalmerValleyPOI06 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| DLC1FalmerValleyPOI07 | no hold | wilderness |  | 4 | animal 3, enemy 1 | 20, 45 |
| DLC1HunterWorldStart | no hold | wilderness |  | 1 | animal 1 | 20 |
| DLC2 WarehouseSpiders | no hold | interior |  | 13 | animal 13 | 20 |
| FalmerPlayground | no hold | wilderness |  | 2 | enemy 2 | 45 |
| FalmerTempleExterior01 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| FalmerValleyStart | no hold | wilderness |  | 3 | animal 3 | 20, 60 |
| Forgotten Vale Cave | no hold | cave | 2 | 5 | animal 5 | 45 |
| Glacial Crevice | no hold | interior |  | 1 | animal 1 | 20 |
| JaphetsFollyMarkers | no hold | wilderness |  | 2 | enemy 2 | 45 |
| JaphetsFollyOrigin | no hold | wilderness |  | 3 | enemy 3 | 45 |
| POIBlackreach07 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| Quick Test Cell | no hold | interior |  | 1 | animal 1 | 20 |
| Reaper's Lair | no hold | dungeon | 2 | 4 | enemy 4 | 45 |
| SCTest1 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| Sharpslope Cave | no hold | cave | 2 | 5 | animal 2, enemy 3 | 45 |
| SoulCairnHuskMerchant | no hold | wilderness |  | 1 | enemy 1 | 45 |
| SoulCairnPOI01 | no hold | wilderness |  | 4 | enemy 4 | 45 |
| SoulCairnPOI03 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| SoulCairnPOI04 | no hold | wilderness |  | 3 | enemy 3 | 45 |
| SoulCairnPOI05 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnPOI06 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| SoulCairnPOI08 | no hold | wilderness |  | 3 | enemy 3 | 45 |
| SoulCairnPOIMaze | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnPOIRJ02 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnPOIRJ05 | no hold | wilderness |  | 2 | animal 2 | 20 |
| SoulCairnPOIRJ07 | no hold | wilderness |  | 1 | enemy 1 | 45 |
| SoulCairnPOIRJ08 | no hold | wilderness |  | 4 | enemy 4 | 45 |
| SoulCairnPOIRJ09 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnStartAmbush | no hold | wilderness |  | 3 | enemy 3 | 45 |
| SoulCairnTest | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnTest2 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| SoulCairnTome02 | no hold | wilderness |  | 4 | enemy 4 | 45 |
| SoulCairnTome03 | no hold | wilderness |  | 2 | enemy 2 | 45 |
| TempleStart | no hold | wilderness |  | 4 | enemy 4 | 45 |

### no hold, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in 0WHMiniBearQuestWorld | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Blackreach | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in Blackreach | no hold | wilderness |  | 4 | animal 4 | 20 |
| open ground in BluePalaceWingWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in BrinewaterGrottoWorld | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in BrinewaterGrottoWorld | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC01Boneyard | no hold | wilderness |  | 15 | enemy 15 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 60 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 3 | animal 1, enemy 2 | 20, 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 60 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 2 | animal 2 | 20 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 60 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | animal 1 | 60 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01FalmerValley | no hold | wilderness |  | 5 | enemy 5 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 13 | enemy 13 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 4 | enemy 4 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 2 | enemy 2 | 45 |
| open ground in DLC01SoulCairn | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1AncestorsGladeWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 5 | animal 5 | 20 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 1 | enemy 1 | 45 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 4 | animal 4 | 20, 60 |
| open ground in DLC1DarkfallPassageWorld | no hold | wilderness |  | 3 | enemy 3 | 45 |
| open ground in DLC1HunterHQWorld | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC1HunterHQWorld | no hold | wilderness |  | 1 | animal 1 | 20 |
| open ground in DLC1HunterHQWorld | no hold | wilderness |  | 3 | animal 1, enemy 2 | 20, 45 |
| open ground in Tamriel | no hold | wilderness |  | 1 | animal 1 | 20 |

### the Pale

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Anga's Mill | the Pale | wilderness |  | 9 | animal 9 | 20 |
| Blizzard Rest | the Pale | giant-camp |  | 3 | animal 2, enemy 1 | 240 |
| Brinehammer | the Pale | dungeon | 1 | 7 | animal 7 | 30 |
| Bronze Water Cave | the Pale | cave | 1 | 2 | animal 2 | 30 |
| Dawnstar | the Pale | city |  | 12 | animal 4, trader 6, transport 2 | 20, 45, 360 |
| Dimhollow Crypt | the Pale | cave | 1 | 5 | enemy 5 | 30 |
| Dimhollow Crypt | the Pale | dungeon | 1 | 3 | animal 3 | 30 |
| DragonMoundSnowy01 | the Pale | wilderness |  | 2 | animal 2 | 20 |
| Duskglow Crevice | the Pale | dungeon | 2 | 11 | animal 4, enemy 7 | 45 |
| Forsaken Cave | the Pale | cave | 1 | 8 | enemy 8 | 30 |
| Fort Dunstad | the Pale | interior |  | 9 | animal 9 | 20 |
| Fort Dunstad | the Pale | wilderness |  | 4 | enemy 4 | 45 |
| Frostmere Crypt | the Pale | bandit-camp |  | 1 | enemy 1 | 45 |
| Frostmere Crypt | the Pale | dungeon | 1 | 8 | enemy 8 | 30 |
| Heljarchen Hall | the Pale | wilderness |  | 4 | animal 4 | 20 |
| High Gate Ruins | the Pale | dungeon | 3 | 16 | enemy 16 | 60 |
| Hillgrund's Tomb | the Pale | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Imperial Military Camp | the Pale | dungeon | 1 | 4 | animal 4 | 30 |
| Irkngthand | the Pale | cave | 2 | 7 | animal 4, enemy 3 | 45 |
| Irkngthand | the Pale | dungeon | 2 | 5 | animal 3, enemy 2 | 45 |
| Korvanjund | the Pale | dungeon | 2 | 12 | enemy 12 | 45 |
| Loreius Farm | the Pale | farm |  | 6 | animal 6 | 20 |
| Nightcaller Temple | the Pale | dungeon | 2 | 12 | animal 5, enemy 7 | 45 |
| POINorthernCoast01 | the Pale | wilderness |  | 1 | animal 1 | 20 |
| POINorthernCoast14 | the Pale | wilderness |  | 2 | animal 2 | 20 |
| POISnowy05 | the Pale | wilderness |  | 1 | animal 1 | 20 |
| POISnowy16 | the Pale | wilderness |  | 2 | enemy 2 | 45 |
| POISnowy25 | the Pale | wilderness |  | 3 | animal 3 | 20 |
| POISnowy28 | the Pale | wilderness |  | 1 | animal 1 | 20 |
| POITundra03 | the Pale | wilderness |  | 2 | enemy 2 | 45 |
| Raldbthar | the Pale | dungeon | 2 | 12 | animal 5, enemy 7 | 45 |
| Red Road Pass | the Pale | giant-camp |  | 2 | animal 1, enemy 1 | 240 |
| Shrouded Grove | the Pale | cave | 1 | 3 | animal 2, enemy 1 | 30 |
| Shrouded Grove | the Pale | dungeon | 1 | 2 | animal 1, enemy 1 | 30 |
| Silverdrift Lair | the Pale | dungeon | 1 | 8 | enemy 8 | 30 |
| Sons of Skyrim Military Camp | the Pale | dungeon | 1 | 1 | animal 1 | 30 |
| Tumble Arch Pass | the Pale | giant-camp |  | 2 | animal 1, enemy 1 | 240 |
| Volunruud | the Pale | dungeon | 2 | 12 | enemy 12 | 45 |
| Weynon Stones | the Pale | wilderness |  | 2 | enemy 2 | 45 |
| Windward Ruins | the Pale | wilderness |  | 2 | animal 2 | 20 |
| Yorgrim Overlook | the Pale | wilderness |  | 4 | animal 2, enemy 2 | 20, 45 |

### the Pale, open ground

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20, 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 6 | animal 6 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | the Pale | wilderness |  | 20 | animal 20 | 20, 30 |

### the Reach

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Bleakwind Bluff | the Reach | dungeon | 1 | 4 | enemy 4 | 30 |
| Blind Cliff Cave | the Reach | cave | 1 | 2 | enemy 2 | 30 |
| Blind Cliff Cave | the Reach | dungeon | 1 | 6 | enemy 6 | 30 |
| Broken Tower Redoubt | the Reach | dungeon | 2 | 11 | enemy 11 | 45 |
| Bruca's Leap Redoubt | the Reach | dungeon | 1 | 6 | animal 2, enemy 4 | 30 |
| Bthardamz | the Reach | dungeon | 2 | 12 | animal 8, enemy 4 | 45 |
| Cradle Stone Tower | the Reach | wilderness |  | 2 | animal 1, enemy 1 | 20, 45 |
| Darkfall Cave | the Reach | cave | 2 | 12 | animal 11, enemy 1 | 45 |
| Dead Crone Rock | the Reach | dungeon | 1 | 8 | animal 3, enemy 5 | 30 |
| Deepwood Redoubt | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Dragon Bridge Overlook | the Reach | wilderness |  | 2 | enemy 2 | 45 |
| DragonMoundReach03 | the Reach | wilderness |  | 2 | animal 2 | 20 |
| Dragontooth Crater | the Reach | dungeon | 1 | 3 | enemy 3 | 30 |
| Druadach Redoubt | the Reach | cave | 2 | 1 | animal 1 | 45 |
| Dushnikh Yal | the Reach | wilderness |  | 1 | animal 1 | 20 |
| Dustman's Cairn | the Reach | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Fort Sungard | the Reach | wilderness |  | 5 | enemy 5 | 45 |
| Fort Sungard, Underworks | the Reach | sewer | 1 | 2 | animal 2 | 30 |
| Four Skull Lookout | the Reach | bandit-camp |  | 3 | enemy 3 | 45 |
| Gloomreach | the Reach | cave | 2 | 4 | enemy 4 | 45 |
| Gloomreach | the Reach | dungeon | 2 | 8 | animal 1, enemy 7 | 45 |
| Hag Rock Redoubt | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Hag's End | the Reach | dungeon | 2 | 8 | animal 1, enemy 7 | 45 |
| Harmugstahl | the Reach | dungeon | 1 | 8 | animal 8 | 30 |
| HelgenRiverwoodCrossroads | the Reach | wilderness |  | 1 | animal 1 | 20 |
| Karthspire | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Karthwasten | the Reach | city |  | 5 | animal 5 | 20 |
| Kolskeggr Mine | the Reach | dungeon | 1 | 5 | enemy 5 | 30 |
| Kolskeggr Mine | the Reach | wilderness |  | 7 | animal 4, enemy 3 | 20, 45 |
| Liar's Retreat | the Reach | dungeon | 2 | 12 | animal 1, enemy 11 | 45 |
| Lost Valley Redoubt | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Markarth | the Reach | city |  | 13 | animal 6, trader 6, transport 1 | 20, 45, 360 |
| Markarth Ruins | the Reach | dungeon | 2 | 4 | animal 2, enemy 2 | 45 |
| Markarth Sewers | the Reach | sewer | 1 | 8 | animal 7, enemy 1 | 30 |
| MarkarthPass | the Reach | wilderness |  | 1 | animal 1 | 20 |
| MilitaryCampReachSonsOLD | the Reach | wilderness |  | 1 | animal 1 | 20 |
| Mor Khazgur | the Reach | wilderness |  | 1 | animal 1 | 20 |
| Nchuand-Zel | the Reach | dungeon | 2 | 12 | enemy 12 | 45 |
| Obscured Passage | the Reach | dungeon | 1 | 4 | animal 4 | 30 |
| Old Hroldan | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach01 | the Reach | wilderness |  | 1 | animal 1 | 30 |
| POIReach03 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach05 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach10 | the Reach | wilderness |  | 2 | enemy 2 | 45 |
| POIReach14b | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach16 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach17 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach22b | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach28 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach32 | the Reach | wilderness |  | 2 | animal 2 | 20 |
| POIReach33 | the Reach | wilderness |  | 1 | animal 1 | 20 |
| POIReach34 | the Reach | wilderness |  | 2 | enemy 2 | 45 |
| Ragnvald | the Reach | dungeon | 3 | 16 | enemy 16 | 60 |
| Reachcliff Cave | the Reach | cave | 1 | 8 | enemy 8 | 30 |
| Reachwater Rock | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Red Eagle Redoubt | the Reach | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Salvius Farm | the Reach | farm |  | 4 | animal 4 | 20 |
| Soljund's Sinkhole | the Reach | dungeon | 1 | 8 | enemy 8 | 30 |
| Sons of Skyrim Military Camp | the Reach | dungeon | 1 | 4 | animal 4 | 30 |
| TestReach | the Reach | wilderness |  | 2 | animal 2 | 20 |
| Valthume | the Reach | dungeon | 3 | 16 | animal 1, enemy 15 | 60 |
| aaLSDmaisonchamp | the Reach | wilderness |  | 1 | animal 1 | 20 |

### the Reach, open ground

#### open ground in Tamriel, part 1 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 60 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20, 60 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |

#### open ground in Tamriel, part 2 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 30 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 4 | animal 4 | 20, 30 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Reach | wilderness |  | 20 | animal 12, enemy 8 | 20, 30, 45 |

### the Rift

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| Angarvunde | the Rift | dungeon | 1 | 8 | enemy 8 | 30 |
| Arcwind Point | the Rift | wilderness |  | 9 | animal 2, enemy 7 | 30, 45 |
| Autumnshade Clearing | the Rift | dungeon | 1 | 4 | animal 3, enemy 1 | 30 |
| Autumnwatch Tower | the Rift | dungeon | 1 | 6 | animal 2, enemy 4 | 30 |
| Avanchnzel | the Rift | dungeon | 2 | 12 | animal 8, enemy 4 | 45 |
| Boulderfall Cave | the Rift | cave | 1 | 1 | enemy 1 | 30 |
| Boulderfall Cave | the Rift | dungeon | 1 | 1 | enemy 1 | 30 |
| Broken Helm Hollow | the Rift | bandit-camp |  | 5 | enemy 5 | 45 |
| Bthalft | the Rift | bandit-camp |  | 3 | enemy 3 | 45 |
| CWMission07SonsCamp02 | the Rift | wilderness |  | 3 | animal 3 | 20 |
| Clearspring Tarn | the Rift | cave | 1 | 1 | animal 1 | 30 |
| Clearspring Tarn | the Rift | dungeon | 1 | 3 | animal 3 | 30 |
| Crystaldrift Cave | the Rift | cave | 1 | 4 | animal 4 | 30 |
| Crystaldrift Cave | the Rift | dungeon | 1 | 3 | animal 3 | 30 |
| DLC1DawnguardHQExt01 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| DLC1RuunvaldExit | the Rift | wilderness |  | 1 | animal 1 | 20 |
| Darklight Tower | the Rift | dungeon | 1 | 8 | animal 1, enemy 7 | 30 |
| Darkwater Pass | the Rift | dungeon | 1 | 8 | animal 2, enemy 6 | 30 |
| DragonMoundFallForest01 | the Rift | wilderness |  | 2 | animal 2 | 20 |
| DragonMoundFallForest03 | the Rift | wilderness |  | 2 | animal 2 | 20 |
| Ebony Warrior's Camp | the Rift | wilderness |  | 1 | animal 1 | 30 |
| Faldar's Tooth | the Rift | bandit-camp |  | 20 | animal 13, enemy 7 | 45 |
| Fallowstone Cave | the Rift | dungeon | 1 | 8 | animal 7, enemy 1 | 30 |
| Forelhost | the Rift | dungeon | 3 | 16 | enemy 16 | 60 |
| Fort Greenwall | the Rift | wilderness |  | 7 | animal 3, enemy 4 | 20, 45 |
| Fort Greenwall, Underworks | the Rift | sewer | 1 | 5 | animal 4, enemy 1 | 30 |
| Froki's Shack | the Rift | wilderness |  | 3 | animal 3 | 20 |
| Geirmund's Hall | the Rift | dungeon | 1 | 8 | animal 5, enemy 3 | 30 |
| Goldenglow Estate | the Rift | wilderness |  | 1 | animal 1 | 20 |
| Goldenglow Estate Sewer | the Rift | sewer | 1 | 7 | animal 7 | 30 |
| Heartwood Mill | the Rift | wilderness |  | 3 | animal 2, transport 1 | 20, 45 |
| Honeystrand Grove | the Rift | cave | 1 | 2 | animal 2 | 30 |
| Honeystrand Grove | the Rift | dungeon | 1 | 1 | animal 1 | 30 |
| Imperial Military Camp | the Rift | dungeon | 1 | 3 | animal 3 | 30 |
| Ivarstead | the Rift | city |  | 6 | animal 5, transport 1 | 20, 45 |
| Largashbur | the Rift | wilderness |  | 2 | animal 2 | 20 |
| Lost Tongue Overlook | the Rift | dungeon | 1 | 3 | enemy 3 | 30 |
| Merryfair Farm | the Rift | farm |  | 5 | animal 5 | 20 |
| Mossy Glen Cave | the Rift | cave | 2 | 5 | animal 5 | 45 |
| Nilheim | the Rift | bandit-camp |  | 1 | animal 1 | 45 |
| Northwind Mine | the Rift | dungeon | 2 | 5 | animal 2, enemy 3 | 45 |
| Northwind Summit | the Rift | dungeon | 1 | 3 | enemy 3 | 30 |
| POIFallForest03 | the Rift | wilderness |  | 2 | animal 2 | 20 |
| POIFallForest04 | the Rift | wilderness |  | 1 | enemy 1 | 45 |
| POIFallForest06 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest10 | the Rift | wilderness |  | 2 | animal 2 | 20 |
| POIFallForest11 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest12b | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest17 | the Rift | wilderness |  | 2 | animal 2 | 30 |
| POIFallForest19 | the Rift | wilderness |  | 2 | enemy 2 | 45 |
| POIFallForest21 | the Rift | wilderness |  | 4 | animal 4 | 20 |
| POIFallForest24 | the Rift | wilderness |  | 1 | enemy 1 | 45 |
| POIFallForest25 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest26 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest27 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIFallForest29 | the Rift | wilderness |  | 1 | animal 1 | 20 |
| POIVolcanicTundra12 | the Rift | wilderness |  | 3 | animal 3 | 30 |
| Pinepeak Cavern | the Rift | cave | 2 | 1 | animal 1 | 45 |
| Pinepeak Cavern | the Rift | dungeon | 2 | 1 | animal 1 | 45 |
| Redbelly Mine | the Rift | dungeon | 1 | 6 | animal 6 | 30 |
| Redwater Den | the Rift | dungeon | 1 | 8 | enemy 8 | 30 |
| Rift Watchtower | the Rift | bandit-camp |  | 4 | animal 2, enemy 2 | 45 |
| Riften | the Rift | city |  | 11 | animal 3, trader 6, transport 2 | 20, 45, 360 |
| RiftenCitySoutheast | the Rift | city |  | 2 | animal 2 | 20 |
| Rkund | the Rift | wilderness |  | 3 | enemy 3 | 45 |
| Ruunvald Excavation | the Rift | dungeon | 2 | 3 | animal 3 | 45 |
| Sarethi Farm | the Rift | farm |  | 3 | animal 3 | 20 |
| Shor's Stone | the Rift | city |  | 4 | animal 4 | 20 |
| Shor's Watchtower | the Rift | wilderness |  | 1 | animal 1 | 20 |
| Shroud Hearth Barrow | the Rift | dungeon | 1 | 8 | enemy 8 | 30 |
| Snow-Shod Farm | the Rift | farm |  | 6 | animal 6 | 20 |
| SnowShodFarmExterior | the Rift | wilderness |  | 1 | animal 1 | 20 |
| Sons of Skyrim Military Camp | the Rift | dungeon | 1 | 1 | animal 1 | 30 |
| Stendarr's Beacon | the Rift | wilderness |  | 2 | animal 2 | 20 |
| TESTLOD | the Rift | wilderness |  | 1 | animal 1 | 20 |
| TestFallForest | the Rift | wilderness |  | 2 | animal 2 | 20 |
| The Ratway | the Rift | sewer | 1 | 2 | animal 2 | 30 |
| The Ratway Vaults | the Rift | sewer | 1 | 4 | animal 4 | 30 |
| The Shadow Doomstone | the Rift | wilderness |  | 1 | enemy 1 | 45 |
| Tolvald's Cave | the Rift | cave | 2 | 11 | animal 5, enemy 6 | 45 |
| Tolvald's Cave | the Rift | dungeon | 2 | 1 | animal 1 | 45 |
| Treva's Watch | the Rift | bandit-camp |  | 9 | animal 2, enemy 7 | 45 |

### the Rift, open ground

#### open ground in Tamriel, part 1 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 3 | animal 3 | 20, 60 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 30 |
| open ground in Tamriel | the Rift | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 60 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |

#### open ground in Tamriel, part 2 of 2

| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |
|---|---|---|---:|---:|---|---|
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 3 | animal 3 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 4 | animal 4 | 20, 30 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 30 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 4 | animal 4 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 60 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 2 | animal 2 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | enemy 1 | 45 |
| open ground in Tamriel | the Rift | wilderness |  | 1 | animal 1 | 20 |
| open ground in Tamriel | the Rift | wilderness |  | 38 | animal 37, enemy 1 | 20, 30, 45 |
