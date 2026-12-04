# Form ids the gamemode saves

Every property the gamemode makes (`mp.makeProperty`) is kept in the form's
saved record and survives a restart. A runtime form id carries its plugin's
place in the load order in its top byte (0xFE and a 12 bit slot for a light
plugin), so a number saved there points at another record, or none, once a
plugin is added in front of its own or taken out. Since #6245 a property
keeps a form id as its descriptor (`3a4b:Skyrim.esm`), the way the engine
keeps the ids inside a saved form (#6237, `StableIds` in the fork). A form
the server made (0xFF000000 and up: a character, a dropped item, placed
furniture, a brewed bottle) has no plugin, and its descriptor is its low hex
alone.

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

`tests/test-6245-saved-form-ids.js` fails when a property the gamemode makes
is not a row here, and when a script hands a value it was sent to
`Game.getFormEx`.

Kind: **state** is read back by the server; a **view** is drawn by a page;
an **order** is acted on by the owner's or a neighbour's script.

| Property | Part | Keeps | Kind |
|---|---|---|---|
| `thornswoodAlchemy` | alchemy.ts | descriptors (eaten, known, recipes) | state |
| `thornswoodAlchemyLearn` | alchemy.ts | descriptors (the ingredients to teach), since #6245 | order |
| `thornswoodRideView` | carriages.ts | no form id | view |
| `thornswoodKeptCharacters` | character-creation.ts | server-made ids (the characters kept aside) | state |
| `thornswoodChargen` | respawn-resolution.ts | descriptors (faceWas marks the race and head parts by plugin), since #6245 | state |
| `thornswoodCharacter` | character.ts | descriptors (staff spells, spell history), server-made ids (masters, apprentices) | state |
| `thornswoodTakeSpell` | college.ts | descriptors (the spells to take back), since #6245 | order |
| `thornswoodLaidDown` | college.ts | no form id | order |
| `thornswoodWithered` | college.ts | no form id | state |
| `thornswoodCuffed` | cuffs.ts | descriptor (the cuffs), since #6245 | state |
| `thornswoodCuffsUsed` | cuffs.ts | descriptor (the cuffs), since #6245 | order |
| `thornswoodCuffsIssued` | cuffs.ts | no form id | state |
| `thornswoodQuests` | merchant-trading-bundle.ts | descriptors (items, kills, sources) | state |
| `thornswoodDull` | durability.ts | no form id | state |
| `thornswoodRepairView` | durability.ts | descriptor words (each row's item), since #6245 | view |
| `thornswoodPlot` | farming.ts | descriptor (the crop) | state |
| `thornswoodPlotLine` | farming.ts | descriptor (the crop), since #6245 | view |
| `thornswoodFirstSteps` | first-steps.ts | no form id | state |
| `thornswoodFurnitureLine` | furniture.ts | descriptor (the cell), server-made ids (the pieces) | view |
| `thornswoodFurnitureView` | furniture.ts | no form id | view |
| `thornswoodFurniturePlacement` | furniture.ts | no form id (a marker) | state |
| `thornswoodFurnitureDebit` | furniture.ts | no form id (a marker) | state |
| `thornswoodHairMade` | hair-dye.ts | no form id | state |
| `thornswoodHurt` | injury-and-disease.ts | server-made ids (brewed bottles) | state |
| `thornswoodDown` | injury-and-disease.ts | no form id | order |
| `thornswoodTreatView` | injury-and-disease.ts | server-made id (the one treated) | view |
| `thornswoodCalendar` | map-calendar.ts | no form id | view |
| `thornswoodStallView` | market-stalls-bundle.ts | descriptor words (pack, found, goods prices), since #6245 | view |
| `thornswoodMerchantView` | merchant-trading-bundle.ts | no form id, since #6245 | view |
| `thornswoodModSettings` | mod-settings.ts | plugin and local id pairs | order |
| `thornswoodBurnVisual` | needs.ts | no form id | order |
| `thornswoodBurn` | needs.ts | no form id | order |
| `thornswoodNeeds` | needs.ts | descriptors (the wells) | state |
| `thornswoodMerchant` | npc-merchant-purses.ts | raw ids in whole pack entries (stock, commissions, a pending trade), the mirror of private/merchant-ledger.json; these wait on the engine's own converter for a whole pack entry (#6245, part two) | state |
| `thornswoodNpcHome` | npc-population-policy.ts | descriptor (the cell), since #6245 | state |
| `thornswoodNpcCommanded` | npc-population-policy.ts | no form id | state |
| `thornswoodNpcPatrol` | npc-population-policy.ts | no form id | state |
| `thornswoodNpcRoutine` | npc-server-runtime.ts | descriptor (the navmesh), since #6245 | state |
| `thornswoodNpcActivity` | npc-server-runtime.ts | no form id, since #6245 | state |
| `thornswoodDoor` | property.ts | descriptors (the door, the ground's cell) | state |
| `thornswoodBench` | property.ts | descriptors (the bench keyword and the bench), since #6245 | state |
| `thornswoodLocks` | property.ts | descriptors (doors and held cells), since #6245 | order |
| `thornswoodDoorLine` | property.ts | descriptors (the doors), since #6245 | view |
| `thornswoodStorageLine` | property.ts | descriptor (the container), since #7471 | view |
| `thornswoodBoxView` | property.ts | no form id | view |
| `thornswoodShrinePrayer` | asking-staff.ts | no form id | order |
| `thornswoodBoardOpen` | property.ts | no form id | order |
| `thornswoodPropertyDebit` | property.ts | no form id (a marker) | state |
| `thornswoodCameIn` | respawn-resolution.ts | descriptors (the door, the world) | state |
| `thornswoodSoulCairnFrom` | soul-cairn.ts | descriptor (the world or room the dead were taken from, #7475) | state |
| `thornswoodTools` | respawn-resolution.ts | no form id | state |
| `thornswoodSwing` | respawn-resolution.ts | descriptor (the tool), since #6245 | order |
| `thornswoodPicked` | respawn-resolution.ts | descriptor (the plant), since #6245 | order |
| `thornswoodAlert` | respawn-resolution.ts | no form id | order |
| `thornswoodDeposit` | respawn-resolution.ts | no form id | state |
| `thornswoodFishTraps` | scripted-activators.ts | descriptors (the water and its base), since #6245 | state |
| `thornswoodWaterLine` | scripted-activators.ts | descriptor (the water), since #6245 | view |
| `thornswoodSky` | season.ts | descriptor (the weather), since #6245; the season file keeps the descriptor only | order |
| `thornswoodResourceStock` | shared-resource-stock.ts | no form id | state |
| `thornswoodPerks` | skill-perks.ts | no form id | state |
| `thornswoodNear` | social.ts | server-made ids (people near) | view |
| `thornswoodSocial` | social.ts | no form id | state |
| `thornswoodPartyAt` | social.ts | descriptors (cells), server-made ids (members) | view |
| `thornswoodSocialView` | social.ts | descriptor (a journal's owner), descriptor words (the notice board's parcel pack, from property.ts), since #6245; server-made ids (people) | view |
| `thornswoodSpoilPack` | spoilage.ts | no form id | state |
| `thornswoodSpoilChest` | spoilage.ts | no form id | state |
| `thornswoodPreserveView` | spoilage.ts | descriptor words (each row's item), since #6245 | view |
| `thornswoodPreserveLine` | spoilage.ts | no form id | view |
| `thornswoodPurse` | spoils.ts | no form id | state |
| `thornswoodStaffTools` | staff-tools.ts | no form id | order |
| `thornswoodStaffVisible` | staff-tools.ts | no form id | order |
| `thornswoodTakenBack` | take-back.ts | no form id | state |
| `thornswoodEnchantSlots` | the-benches.ts | no form id | order |
| `thornswoodRecipesHidden` | the-benches.ts | plugin and local id pairs, descriptors | order |
| `thornswoodRecipeCounts` | the-benches.ts | descriptors | order |
| `thornswoodCartView` | trade-carts-bundle.ts | descriptor words (the pack), server-made ids (people), since #6245 | view |
| `thornswoodShipView` | trade-dock-bundle.ts | descriptor words (the pack), server-made ids (people), since #6245 | view |
| `thornswoodTrade` | trade.ts | descriptors (each piece's item), since #6245 | view |

The engine's own properties (`inventory`, `equipment`, `appearance`,
`spawnPoint`, `locationalData` and the rest) are the engine's to keep, and
`StableIds` keeps them by plugin. `craftStock`, `craftOutput` and `craftWork`
are held in memory and never saved.

The registers in the `private` folder that keep whole pack entries
(`merchant-ledger.json`, `market-stalls.json`, `trade-cargo.json`,
`trade-carts.json`) keep raw ids in them the same way as `thornswoodMerchant`,
and go with it (#6245, part two).
