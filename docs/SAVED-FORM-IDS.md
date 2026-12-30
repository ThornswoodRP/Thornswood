# Form ids the gamemode saves

Every property the gamemode makes (`mp.makeProperty`) is kept in the form's
saved record and survives a restart, except a session property (`isSession:
true`, #8157), which the engine never saves and forgets when its person
disconnects or moves to another character; its row says session. A runtime
form id carries its plugin's place in the load order in its top byte (0xFE
and a 12 bit slot for a light plugin), so a number saved there points at
another record, or none, once a plugin is added in front of its own or taken
out. Since #6245 a property keeps a form id as its descriptor
(`3a4b:Skyrim.esm`), the way the engine keeps the ids inside a saved form
(#6237, `StableIds` in the fork). A form the server made (0xFF000000 and up:
a character, a dropped item, placed furniture, a brewed bottle) has no
plugin, and its descriptor is its low hex alone.

The helpers are the form ids by plugin block in `game/gamemode/small-helpers.ts`:

- `descOfForm(id)` is what a property keeps, and `idOf(desc)` turns it back
  into this load order's id.
- `descWord(id)` is the same as one word of a chat command, for a panel's
  view whose page sends the item back (`idOfWord`, `hexOfWord`), and
  `rowsByWord` puts it on a view's rows as the view is written. A panel's
  own code goes on working in this load order's ids.
- `clientFormOfDesc()`, `clientHexOfDesc()` and `clientIdOfDesc()` are the
  functions an owner's or neighbour's script finds a descriptor with, in its
  own game's load order (`Game.getModByName`, `Game.getLightModByName`).
- `packIds(mp, value, 'out' | 'in', where)` keeps every whole pack entry in
  a value by plugin, and `packText` does the same over a register's text.
  The engine does the work (`mp.encodeInventory`, `mp.decodeInventory`, the
  same StableIds the save driver uses), because a brewed bottle's baseId is
  a hash over its effects' raw ids that only the engine can work out again.
  A plain number reads as itself, an entry from a plugin in forgetPlugins is
  dropped with whatever holds it, and a plugin neither loaded nor forgotten
  stops the read, naming what was being read.

`tests/test-6245-saved-form-ids.js` fails when a property the gamemode makes
is not a row here, and when a script hands a value it was sent to
`Game.getFormEx`.

## The properties

Kind: **state** is read back by the server; a **view** is drawn by a page;
an **order** is acted on by the owner's or a neighbour's script. A
**session** property is never saved, so what it keeps never meets another
load order.

| Property | Part | Keeps | Kind |
|---|---|---|---|
| `thornswoodAlchemy` | alchemy.ts | descriptors (eaten, known, recipes) | state |
| `thornswoodAlchemyLearn` | alchemy.ts | descriptors (the ingredients to teach), since #6245 | order |
| `thornswoodRideView` | carriages.ts | no form id | view |
| `thornswoodLastRide` | carriages.ts | no form id (stop key) | state |
| `thornswoodFerryDeckMarker` | carriages.ts | no form id (private sailing and leg UUID) | state |
| `thornswoodDungeonView` | dungeon-entry.ts | no form id | view |
| `thornswoodCarcassView` | carcass.ts | no form id | view |
| `thornswoodEventWork` | event-story.ts | no form id (the world event whose work somebody took, and which run of it), since #10494 | state |
| `thornswoodDelves` | dungeon-quests.ts | no form id (the finished quest ids, by when), since #8108 | state |
| `thornswoodLootView` | dungeon-loot.ts | no form id | view |
| `thornswoodClawGateOpened` | dragon-claws.ts | no form id (true on a claw's pedestal once its gate was opened) | state |
| `thornswoodChestGlow` | dungeon-loot.ts | descriptors of the chests around the person that glow, since #10368 | view |
| `thornswoodDungeonRune` | dungeon-loot.ts | local ids of a room and a static in Thornswood-Content.esp, read through Game.getFormFromFile (#10158) | view |
| `thornswoodDungeonDark` | dungeon-omens.ts | descriptors (the rooms whose lights are out) | order |
| `thornswoodLegend` | legends.ts | no form id (titles by place name, and renown), since #8111 | state |
| `thornswoodDungeons` | dungeons.ts | no form id (the dungeon panel; chest ids as descriptors) | view |
| `thornswoodDungeonZone` | dungeons.ts | no form id (the zone title) | view |
| `thornswoodKeptCharacters` | character-creation.ts | server-made ids (the characters kept aside) | state |
| `thornswoodCharacterHeight` | character-creation.ts | no form id (RaceMenu height scale) | order |
| `thornswoodChargen` | respawn-resolution.ts | descriptors (faceWas marks the race and head parts by plugin), since #6245 | state |
| `thornswoodCharacter` | character.ts | descriptors (staff spells, spell history), server-made ids (masters, apprentices) | state |
| `thornswoodPlayerBase` | character.ts | no form id; owner-only derived original and effective base values | state |
| `thornswoodEmoteSlots` | emote-slots.ts | no form id (the names on the emote wheel) | state |
| `thornswoodPlayTime` | character.ts | no form id, timestamps and duration | state |
| `thornswoodCommittedActivity` | native inventory transactions | no form id | state |
| `thornswoodBowReservation` | merchant-trading-bundle.ts | no form id (private native inventory receipt sequence) | state |
| `thornswoodPersonalRecord` | character.ts | no form id, activity counts and hold identifiers | state |
| `thornswoodRieklingSkirmish` | character.ts | no form id (sprint window and cooldown timestamps) | state |
| `thornswoodTakeSpell` | college.ts | descriptors (the spells to take back), since #6245 | order |
| `thornswoodLaidDown` | college.ts | no form id | order |
| `thornswoodWithered` | college.ts | no form id | state |
| `thornswoodShrineBlessing` | scripted-activators.ts | descriptor (active altar spell) and expiry | state |
| `thornswoodCuffed` | cuffs.ts | descriptor (the cuffs), since #6245 | state |
| `thornswoodCuffsUsed` | cuffs.ts | descriptor (the cuffs), since #6245 | order |
| `thornswoodQuests` | merchant-trading-bundle.ts | descriptors (items, kills, sources) | state |
| `thornswoodWrittenQuests` | written-quests.ts | descriptors (each quest held, as it was taken: its items, NPCs and places) | state |
| `thornswoodSpellFeel` | spell-holds.ts | no form id | view |
| `thornswoodWardBroke` | spell-holds.ts | no form id | order |
| `thornswoodStaffGuild` | staff-guild.ts | descriptors (the traders and goods on the page) | view |
| `thornswoodStaffQuests` | staff-quests.ts | descriptors (the traders, NPCs, items and places of the quest on the page) | view |
| `thornswoodEventRewards` | events-register.ts | event ids, no form id | state |
| `thornswoodEventsView` | events-register.ts | private owner view, no form id | view |
| `thornswoodDull` | durability.ts | no form id | state |
| `thornswoodRepairView` | durability.ts | descriptor words (each row's item), since #6245 | view |
| `thornswoodPlot` | farming.ts | descriptor (the crop) | state |
| `thornswoodPlotLine` | farming.ts | descriptor (the crop), since #6245 | view |
| `thornswoodFirstSteps` | first-steps.ts | no form id | state |
| `thornswoodFishingNode` | fishing.ts | no form id (the catches left at a spot and when they come back) | state |
| `thornswoodFishingView` | fishing.ts | no form id (the rod's own number in Fish.esm); a session property, never saved | view |
| `thornswoodFurnitureLine` | furniture.ts | descriptor (the cell), server-made ids (the pieces) | view |
| `thornswoodFurnitureView` | furniture.ts | no form id | view |
| `thornswoodFurniturePlacement` | furniture.ts | no form id (a marker) | state |
| `thornswoodFurnitureDebit` | furniture.ts | no form id (a marker) | state |
| `thornswoodHairMade` | hair-dye.ts | no form id | state |
| `thornswoodHurt` | injury-and-disease.ts | server-made ids (brewed bottles) | state |
| `thornswoodConsumedAnimation` | injury-and-disease.ts | no form id (animation name and timestamp) | order |
| `thornswoodDown` | injury-and-disease.ts | no form id | order |
| `thornswoodTreatView` | injury-and-disease.ts | server-made id (the one treated) | view |
| `thornswoodCalendar` | map-calendar.ts | no form id | view |
| `thornswoodStallView` | market-stalls-bundle.ts | descriptor words (pack, found, goods prices), since #6245 | view |
| `thornswoodMerchantView` | merchant-trading-bundle.ts | no form id, since #6245 | view |
| `thornswoodModSettings` | mod-settings.ts | plugin and local id pairs | order |
| `thornswoodPing` | small-helpers.ts | no form id | view |
| `thornswoodBurnVisual` | needs.ts | no form id | order |
| `thornswoodBurn` | needs.ts | no form id | order |
| `thornswoodNeeds` | needs.ts | descriptors (the wells, and the weather since #9874) | state |
| `thornswoodMenu` | server-menu.ts | no form id (the Esc menu's settings tabs) | view |
| `thornswoodMerchant` | npc-merchant-purses.ts | whole pack entries by plugin (stock, commissions, a pending trade), through the engine's converter (`packIds`), the copy of private/merchant-ledger.json | state |
| `thornswoodNpcHome` | npc-population-policy.ts | descriptor (the cell), since #6245 | state |
| `thornswoodNpcCommanded` | npc-population-policy.ts | no form id | state |
| `thornswoodNpcSummon` | summons.ts | a server-made id (the caster) | state |
| `thornswoodNpcPatrol` | npc-population-policy.ts | no form id | state |
| `thornswoodWorldEvent` | npc-population-policy.ts | no form id | state |
| `thornswoodWorldEventGone` | world-events.ts | no form id | state |
| `thornswoodNpcCamp` | npc-population-policy.ts | no form id (the camp, and the key of the enemy's spot), since #9587 | state |
| `thornswoodNpcPet` | npc-population-policy.ts | server-made id (the owner's character); gone at a restart with the pet | state |
| `thornswoodPet` | pets.ts | no form id (the kind of pet, its dungeon, when) | state |
| `thornswoodPetView` | pets.ts | no form id | view |
| `thornswoodNpcActivity` | npc-server-runtime.ts | no form id, since #6245 | state |
| `thornswoodDoor` | property.ts | descriptors (the door, the ground's cell) | state |
| `thornswoodBench` | property.ts | descriptors (the bench keyword and the bench), since #6245 | state |
| `thornswoodOwnCells` | property.ts | descriptors (the interior cells of the buildings a character may pass), since #9062 | order |
| `thornswoodDoorLine` | property.ts | descriptors (the doors), since #6245 | view |
| `thornswoodStorageLine` | property.ts | descriptor (the container), since #7471 | view |
| `thornswoodStorageEmptied` | property.ts | no form id (the owed row a chest was emptied for) | state |
| `thornswoodBoxView` | property.ts | no form id | view |
| `thornswoodOfficeView` | office.ts | no form id | view |
| `thornswoodLogos` | office.ts | no form id | view |
| `thornswoodHallBoard` | office.ts | no form id | view |
| `thornswoodShrinePrayer` | asking-staff.ts | no form id | order |
| `thornswoodBoardOpen` | property.ts | no form id | order |
| `thornswoodPropertyDebit` | property.ts | no form id (a marker) | state |
| `thornswoodCourtPoured` | property.ts | no form id (gold put into a court's chest) | state |
| `thornswoodLostMark` | property.ts | no form id (the number of the row that emptied this chest, #10494) | state |
| `thornswoodDeadLeft` | property.ts | no form id (the number of the row for what the dead carried, #10494) | state |
| `thornswoodCameIn` | respawn-resolution.ts | descriptors (the door, the world) | state |
| `thornswoodSoulCairnFrom` | soul-cairn.ts | descriptor (the world or room the dead were taken from, #7475) | state |
| `thornswoodSwing` | respawn-resolution.ts | descriptor (the tool), since #6245 | order |
| `thornswoodPicked` | respawn-resolution.ts | descriptor (the plant), since #6245 | order |
| `thornswoodAlert` | respawn-resolution.ts | no form id | order |
| `thornswoodDeposit` | respawn-resolution.ts | no form id | state |
| `thornswoodFishTraps` | scripted-activators.ts | descriptors (the water and its base), since #6245 | state |
| `thornswoodWaterLine` | scripted-activators.ts | descriptor (the water), since #6245 | view |
| `thornswoodSky` | season.ts | descriptor (the weather), since #6245; the season file keeps the descriptor only | order |
| `thornswoodResourceStock` | shared-resource-stock.ts | no form id | state |
| `thornswoodPerks` | skill-perks.ts | no form id | state |
| `castsQuietly` | skill-perks.ts | no form id (true while Quiet Casting is held) | view |
| `thornswoodNear` | social.ts | server-made ids (people near) | view, session |
| `thornswoodSocial` | social.ts | no form id | state |
| `thornswoodSocialCommands` | social.ts | no form id | view, session |
| `thornswoodSocialJournals` | social.ts | no form id | view, session |
| `thornswoodPartyAt` | social.ts | descriptors (cells), server-made ids (members) | view, session |
| `thornswoodSocialView` | social.ts | descriptor (a journal's owner), descriptor words (the notice board's parcel pack, from property.ts), since #6245; server-made ids (people) | view, session |
| `thornswoodSpoilPack` | spoilage.ts | no form id | state |
| `thornswoodSpoilChest` | spoilage.ts | no form id | state |
| `thornswoodPreserveView` | spoilage.ts | descriptor words (each row's item), since #6245 | view |
| `thornswoodPreserveLine` | spoilage.ts | no form id | view |
| `thornswoodPurse` | spoils.ts | no form id | state |
| `thornswoodPurseHistory` | purse.ts | no form id (amounts, times and names) | state |
| `thornswoodAnnouncement` | staff-world.ts | no form id | view |
| `thornswoodStaffPeople` | staff-people.ts | descriptors (an item to give, a cell or world a page points at); no transient form ids | view |
| `thornswoodStaffWorld` | staff-world.ts | descriptors (merchant and habitat identities); no transient form ids | view |
| `thornswoodStaffTools` | staff-tools.ts | no form id | order |
| `thornswoodStaffVisible` | staff-tools.ts | no form id | order |
| `thornswoodTakenBack` | take-back.ts | no form id | state |
| `thornswoodMapMarkers` | map-markers.ts | descriptors (the map markers found), since #9059 | state |
| `thornswoodFavorites` | favourites.ts | descriptors (the items, spells and shouts marked favourite), since #9059 | state |
| `thornswoodFavoritesShow` | favourites.ts | descriptors (the favourites to mark again), since #9059 | order |
| `thornswoodMapMarkersShow` | map-markers.ts | descriptors (the map markers to put back on the map), since #9059 | order |
| `thornswoodEnchantSlots` | the-benches.ts | no form id | order |
| `thornswoodDisguise` | disguise.ts | descriptors: the own face's race, head parts and textures under Alter Body (#10549) | state |
| `thornswoodRituals` | rituals.ts | no form id (when each ritual was last finished) | state |
| `thornswoodRecipesHidden` | the-benches.ts | plugin and local id pairs, descriptors | order |
| `thornswoodRecipeCounts` | the-benches.ts | descriptors | order |
| `thornswoodCartView` | trade-carts-bundle.ts | descriptor words (the pack), server-made ids (people), since #6245 | view |
| `thornswoodCartJourney` | trade-carts-bundle.ts | no form id | view |
| `thornswoodShipView` | trade-dock-bundle.ts | descriptor words (the pack), server-made ids (people), since #6245 | view |
| `thornswoodTrade` | trade.ts | descriptors (each piece's item), since #6245 | view |
| `thornswoodTradeReceipts` | trade.ts | no form id; transaction identities, names and quantities | state |
| `thornswoodWrittenBookRead` | written-book-reader.ts | no form id, a request number, the named copy and its words | view, session |

## The engine's own, and the registers

The engine's own properties (`inventory`, `equipment`, `appearance`,
`spawnPoint`, `locationalData` and the rest) are the engine's to keep, and
`StableIds` keeps them by plugin. A bound book carries its title and
book number on the inventory entry. The file for that number in
`private/written-books` keeps the title and words without any form ids. `craftStock`, `craftOutput` and `craftWork`
are held in memory and never saved.

The `property.json` register keeps plugin-dependent dropbox items, parcel
contents, unsettled debits and owed entries by plugin. Its startup migration
reads older entries under the order that wrote them. A payout or parcel
delivery waits if the complete stack is unavailable, so an item and its
effects can still be recovered when the plugin returns.

The registers in the `private` folder that keep whole pack entries keep
them by plugin, through `packIds` and `packText`: `merchant-ledger.json` (its
checksum is over what is kept), `market-stalls.json` (with each price's goods
base), `trade-cargo.json` and `trade-carts.json`. The hashes a waiting
merchant trade keeps in its terms are over its pieces by plugin too, so a
trade saved under one load order finishes under another. On startup the
server upgrades existing stall, ship and cart registers after validation, and
upgrades the current ledger and loaded merchant copies. Deploy this first
under the existing order. A pending trade from before plugin-based hashes must
finish under the order that wrote it.
`dungeon-rewards-ledger.json` keeps descriptors already.

## Registers outside the properties

`cargo-pack-debits.json` also keeps items by plugin while a ship or cart load
waits for the character's pack save. Upgrade legacy debits under the order
that wrote them. If a paid debit's item, poison, or enchantment cannot be
restored, the debit remains in the register until the plugin is available.
