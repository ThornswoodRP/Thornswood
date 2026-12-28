# scripts/mods

Scripts that build, verify and manage Thornswood's plugins, recipes and mod assets.

The records of Thornswood-Content.esp are in [content_records](content_records/README.md), a file for each topic, so two pull requests that add content change no line in common.

| Script | Purpose |
| --- | --- |
| [Add-ContentRecords.py](Add-ContentRecords.py) | Writes Thornswood-Content.esp from its sources, Bethesda override records and station placements (#5191). |
| [Audit-ArmorSlots.py](Audit-ArmorSlots.py) | Reads armor records straight out of plugins and reports conflicting biped slots that cause unequipping. |
| [Audit-ModMenus.js](Audit-ModMenus.js) | Audits mod settings menu persistence across MCM Helper ini files, global variables and scripts. |
| [Audit-Mods.ps1](Audit-Mods.ps1) | Measures the build and says which parts carry a plugin and which are pure assets. |
| [authored_doors.py](authored_doors.py) | Selects and verifies the default door overrides that Thornswood-Last.esp applies. |
| [Build-ContentOnBox.ps1](Build-ContentOnBox.ps1) | The deploy gate's Build-Content verb: builds content plugin and tables on the VPS box (#5191). |
| [Build-Generated.ps1](Build-Generated.ps1) | Builds Thornswood's animation and body files with Pandora Behaviour Engine+ and BodySlide. |
| [Build-HandLoops.py](Build-HandLoops.py) | Writes the list of Skyrim's one-handed weapons the launcher gives a left-hand belt loop, launcher\app\FromGameLoopList.cs and Ship-Rules.ps1 (#9742). |
| [Build-LastPlugin.py](Build-LastPlugin.py) | Builds Thornswood-Last.esp from the installed plugins and repository tables (#2468). |
| [Build-ModMenus.py](Build-ModMenus.py) | Writes launcher\app\FromGameModMenus.cs with byte patches for SkyUI, SkyHUD and moreHUD menus (#3113, #3127). |
| [Build-NoticeBoard.py](Build-NoticeBoard.py) | Generates launcher\app\FromGameBoard.cs recipe for notice board and drop box meshes (#2298, #2827). |
| [Build-SpriteFont.py](Build-SpriteFont.py) | Builds Barlow-SemiBold.spritefont from Barlow SemiBold font for on-screen text (#1317). |
| [Build-StartMenu.py](Build-StartMenu.py) | Writes launcher\app\FromGameMenu.cs with byte patches for Skyrim's main menu without Bethesda logo (#2827). |
| [Check-CleanInstall.ps1](Check-CleanInstall.ps1) | Checks that installing the Nexus collection into a clean Vortex profile produces the expected load order. |
| [Check-CollectionRules.ps1](Check-CollectionRules.ps1) | Whether the plugin rules the Nexus collection carries hold a clean install to a plugin list's order. |
| [Check-CoveredBodies.ps1](Check-CoveredBodies.ps1) | Says whether every character body in the game folder is covered by underwear. |
| [Check-CreationForms.js](Check-CreationForms.js) | Checks whether plugins or gamemode require Creation Club records not in base Special Edition (#479). |
| [Check-Editions.ps1](Check-Editions.ps1) | Does anything in the load order need the paid Anniversary upgrade? |
| [Check-FromGame.ps1](Check-FromGame.ps1) | Verifies menus and notice board meshes made from game archives match byte for byte (#2827, #3113). |
| [Check-Manifest.ps1](Check-Manifest.ps1) | Says what load order the game server is actually handing out, and how it compares to local files. |
| [Check-PluginClean.py](Check-PluginClean.py) | Verifies Thornswood plugins have no identical overrides, deleted references or format errors (#2790). |
| [Check-Plugins.ps1](Check-Plugins.ps1) | What is enabled that should not be, and what is missing that should be there. |
| [Check-SkyUIMenus.js](Check-SkyUIMenus.js) | Verifies SkyUI menu files carry the version expected by ski_main.pex (#960). |
| [content_ids.py](content_ids.py) | The form id of every record of Thornswood-Content.esp, worked out from its editor id, and the check that no id is taken twice; content-ids.json holds the ones picked by hand before 22 December 2026. |
| [ContentPaths.ps1](ContentPaths.ps1) | What a content build on the box reads and writes, worked out from content-tables.json (#5191). |
| [CreationPlugins.ps1](CreationPlugins.ps1) | Reads records\creation-plugins.json, the Skyrim.ccc plugins the game loads straight after the five masters (docs\LOAD-ORDER-MOVE.md). |
| [Find-MissingMasters.ps1](Find-MissingMasters.ps1) | Reads the TES4 header of every plugin in Data and reports any master that is no longer present. |
| [Generated.ps1](Generated.ps1) | Shared helpers for building and checking Thornswood's animation and body files. |
| [character_colors.py](character_colors.py) | Defines the character creation palettes and verifies compatible race and eye records in the collection (#8008). |
| [cistern_passage.py](cistern_passage.py) | Verifies the retired Cistern passage roles and dependencies before enabling its ordinary pair and disabling only the old Riften cover and hidden leaves. |
| [dawnstar_sanctuary.py](dawnstar_sanctuary.py) | Switches on the Dawnstar Sanctuary's black door and switches off the talking door in front of it, so the Sanctuary is open to everyone (#9516). |
| [kept_switch_offs.py](kept_switch_offs.py) | Switches off the pine growing through the Solitude road (#9520) and keeps off Windhelm's old fire brazier under Capital Windhelm's dragon statue (#9524). |
| [own_rooms.py](own_rooms.py) | Copies a room of Skyrim's into one of Thornswood's own, and hangs the doors and hatches that lead to it (game/data/own-rooms.json), for dungeon_copies.py (#10494). |
| [quest_gates.py](quest_gates.py) | Opens the ways on in dungeons that only a stopped Skyrim quest opens, from Geirmund's Hall to Dimhollow Crypt (#9953), and takes out what shuts people in at the end of Kilkreath and Halldir's Cairn (#8628). |
| [dungeon_copies.py](dungeon_copies.py) | Writes each dungeon tier's copy of a place's rooms, with everything that stands in them, and the enemies and chests game/data/dungeon-added.json gives a place (#10368), into Thornswood-Content.esp for Add-ContentRecords.py, and checks the masters' rooms and ways in against game/data/dungeon-tiers.json (#8100). |
| [kolbjorn_dig.py](kolbjorn_dig.py) | Switches the markers of Kolbjorn Barrow's dig quest as the finished quest leaves them, so its entrance and every floor are open (#9740, #9928), and tells the cast and the catalogue the same. |
| [last_recipe.py](last_recipe.py) | Recipe generator for Thornswood-Last.esp from installed plugins (#2791). |
| [List-GameDataOnBox.ps1](List-GameDataOnBox.ps1) | The deploy gate's List-GameData verb: runs a read-only lister of the game's records against a server's plugins on the box (#5736). |
| [List-SalvagedRecords.py](List-SalvagedRecords.py) | Writes content-salvaged.json tracking records remade from the salvaged plugin (#2553). |
| [LoadOrder.ps1](LoadOrder.ps1) | The load order as the game counts it, and how to put a plugin list into the server's order. |
| [Make-LastPlugin.py](Make-LastPlugin.py) | Makes Thornswood-Last.esp from its recipe on the box or client (#2791). |
| [New-CollectionPluginRecord.ps1](New-CollectionPluginRecord.ps1) | Writes records\collection-plugins.json with size and sha256 for collection plugins (#2019). |
| [New-ScriptPack.py](New-ScriptPack.py) | Packs Papyrus scripts for the box in two parts: the game's own pinned archives (--base) and a collection revision's mods (--collection), #3105, #9908. |
| [OnBox.ps1](OnBox.ps1) | Helper scripts sent to the box by Run-OnBox.ps1 (#2899). |
| [PluginRuleLoops.ps1](PluginRuleLoops.ps1) | The plugin rules of a collection that LOOT can never keep because of game load order constraints. |
| [Read-PexCalls.js](Read-PexCalls.js) | Lists the native functions each compiled script of a collection layout calls, for Install-NexusRevision -Scripts (#7000). |
| [Compare-PexNatives.js](Compare-PexNatives.js) | Holds the native calls in a scripts.json to the fork's registered natives, sorted into #5035's four groups (#5792). |
| [Rebuild-ContentTables.ps1](Rebuild-ContentTables.ps1) | Rebuilds tables read out of load order plugins after content changes. |
| [Run-OnBox.ps1](Run-OnBox.ps1) | Runs content tools on the VPS box and brings back generated files. |
| [Send-GameArchives.ps1](Send-GameArchives.ps1) | Puts Skyrim game archives and string tables into the VPS store. |
| [Set-LoadOrder.ps1](Set-LoadOrder.ps1) | Writes records\load-order.json, the load order the servers run and every content build reads (#5191). |
| [SteamLibrary.ps1](SteamLibrary.ps1) | Finds the Steam copy of Skyrim Special Edition without changing any files. |
