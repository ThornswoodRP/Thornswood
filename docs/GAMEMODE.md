# How gamemode.js is put together

This page is for somebody opening `game\gamemode.js` for the first time. It
is the whole of Thornswood's server side: 75,053 lines and 3.5 MB in one file on
27 November (about 24,000 when this page was written), loaded by skymp5-server. It says where each system lives, which generated
table each script writes into it, how it reaches the server, how it talks to
the plugins, what it keeps on disk, and which tests read it.

References look like `gamemode.js:chargenTick` or `gamemode.js:// character creation`:
the file, a colon, and a name it declares or its own words, never a line
number (#1075, #2416). Search the file for what follows the colon.
`tests\test-1075-script-citations.js` fails when a cited name goes away.

## Contents

- [Why it is one file](#why-it-is-one-file)
- [Where its source is](#where-its-source-is)
- [How the blocks find each other](#how-the-blocks-find-each-other)
- [The map](#the-map)
- [Startup and settings](#startup-and-settings)
- [Character creation](#character-creation)
- [The door](#the-door)
- [Professions, benches and BENCH_ACCESS](#professions-benches-and-bench_access)
- [Spells, tomes and staff spells](#spells-tomes-and-staff-spells)
- [Property, offices, rent and gold](#property-offices-rent-and-gold)
- [Needs](#needs)
- [Chat and commands](#chat-and-commands)
- [How it talks to the plugins](#how-it-talks-to-the-plugins)
- [Where its data lives on the VPS](#where-its-data-lives-on-the-vps)
- [Generated tables](#generated-tables)
- [Deploying it](#deploying-it)
- [Tests that read it](#tests-that-read-it)

## Why it is one file

`requireTemp()` in skymp5-server copies the file to a temp folder and requires
the copy, so a relative `require` would look beside the copy and fail. So
every rule and every table is inlined (`gamemode.js:Loaded by skymp5-server through requireTemp()` header). The server
watches the file and reloads it on change after `mp.clear()`, so every block
registers its handlers at load and keeps timers and state on `globalThis`
(`g.__thornswood*`) so a reload does not lose them or double them.

The tables read out of the load order are the one exception (#5191). Each is
its own file, `game\gamemode-tables\<NAME>.json`, and `const <NAME> =
table('<NAME>')` reads it when the gamemode loads, from `gamemode-tables` in
the server's working folder, where `server-settings.json` is read from too
(`gamemode.js:THE TABLES READ OUT OF THE LOAD ORDER ARE FILES BESIDE THE GAMEMODE`).
Pasted into this file, every content change rewrote the same lines here and
no two content pull requests could merge side by side. The load reads the
whole folder once and logs it as a git tree id beside the git blob of
`gamemode.js`, so a deploy can tell which tables a load ran.

## Where its source is

`game\gamemode.js` is built. Its source is `game\gamemode\*.ts`, one
TypeScript part per section of the file below, in the load order
`game\gamemode\order.json` lists. `node scripts\dev\Build-Gamemode.js`
strips each part's types (Node's own strip, which leaves spaces where the
types were, so every line keeps its number) and joins the parts with nothing
between them into the one file. A part is a script, not a module: no import
or export, and every part shares the file's one top-level scope, so the
banners and `gamemode.js:name` citations below still find code by name.

Change a part, then build. Commit the source parts and their order. Git ignores
`game\gamemode.js`. `Build-Gamemode.js --check` checks the source and compares
any existing output. `Build-Gamemode.js --where <line>` names the part an error's line
is in. The builders that still write into the code (the bundles, the staff
data, the NPC population data) edit the parts the same way, through
`scripts\dev\gamemode-source.js` (and `gamemode_source.py` for Python). The
design, the loader's limits read from the fork and the stages still to come
are [GAMEMODE-SOURCE.md](GAMEMODE-SOURCE.md) (#2181).

A handler returns `false` to block an event and anything else to let it
through. Most handlers are wrapped in `guard()` (`gamemode.js:guard`), so a throw
is logged and the event goes on. The door sets `mp.onThornswoodLogin` to
`onLogin` directly. The flora pick wrapper around `mp.onActivate`
(`gamemode.js:answerFlora`) and the craft count wrapper around `mp.onCraft`
(`gamemode.js:countCrafts`) each call a guarded handler. Their own lines
run outside `guard()`. At reload, `event-handlers.ts` restores the handler
under the previous pair of `mp.onEquipItemAttempt` wrappers before the two
parts install fresh guarded wrappers. This lets the previous load's tables
go and keeps any earlier handler. `tests\test-4451-gamemode-coverage.js` fails when
another handler is set without `guard()` and this paragraph does not name it.
Form ids cross the boundary as descriptors,
`"<low 24 bits in hex>:<plugin>"`, never as load order positions.

## How the blocks find each other

The file runs top to bottom. The early part is plain functions and the `mp.on*`
handlers. From the voice feed block (`gamemode.js:path: '/positions'`) on, each system is an immediately run function
between `// ==== thornswood X ====` and `// ==== end thornswood X ====`,
which publishes its interface on `globalThis`, for example
`g.__thornswoodProgression` (`gamemode.js:g.__thornswoodProgression = {`),
`g.__thornswoodProperty` (`gamemode.js:g.__thornswoodProperty = {`) and
`g.__thornswoodSpoils` (`gamemode.js:g.__thornswoodSpoils = {`). A handler defined earlier, such
as `mp.onActivate` (`gamemode.js:mp.onActivate = guard('onActivate'`), looks those up when it is called, not
at load, which is why it can reach blocks that sit below it.

## The map

In file order, top to bottom. Search for a name to find it; the sections have no fixed lines.

| Section | What is there |
|---|---|
| Header and one-line tables | The contract, then `DATA`, `STATIONS`, `ITEMS`, `WATERS`, `WEATHER`, `WARMTH`, `FOODS`, `RACES`, each one line. See "Generated tables". |
| Small helpers and logging | `rollLog`, `sayLogState`, `logPath`, `log`; `gamemodeId`, which logs the git blob id of the loading file; `voicePort`, `guard`, `notify`, `say`. |
| Respawn resolution | A port of `respawnResolver.ts`: `arrive`, `resolveArrival`. `ensureProperties` declares the actor properties the early blocks use. |
| Gathering stations | `ORES_BY_BASE`, the stations' cooldown (`COOLDOWN_MS`), `addItem`, `takeItem`. |
| Class and profession gates | `classGate`, `halfGate`, `creditWork`, `rankStep`. |
| Starting tools, mining, chopping, charcoal | `TOOLS` and tool wear; salt (`mineSalt`); the swing animation; ore deposits (`DEPOSIT_SIZE`); `mineOre`; chopping blocks (`chopWood`). The kiln is a bench since #2337, answered by nothing here. |
| Character creation (chargen) | See "Character creation" below. |
| Event handlers | `mp.onDying`, `mp.onDeath`, `mp.onRespawn`. `ensureProperties()` and `startChargenTimer()` run at load here. |
| What a hit takes | `game\gamemode\warrior-maneuvers.ts`: the engine asks `mp.onBlow` once it has worked out a hit and before the target loses anything. The skill perks and the maneuvers each say how many health points they add or take off, and the sum goes back as `blowDamage`. A block's stamina is a quarter of the `stopped` the engine gives. `combat-blows.ts` is asked last: staggers, being thrown down, an axe's bleeding, a swing without the stamina for it, who had a part in a kill, whose fist it was, and a character whose owner leaves in the middle of a fight (`__thornswoodSpawn.leaving`). `mp['onPapyrusEvent:OnHit']` hears of every hit, also one that takes nothing. |
| Scripted activators, harvesting, fishing, hunting | The generated `HARVESTS_BY_BASE`, `FISH_BY_BASE`, `GAME_BY_BASE`, `CROPS_BY_BASE`, `HUNTS_BY_BASE` blocks; `harvest`, `fish`, `game`, `loot` and `huntGate` for carcasses, `farmActivate`; `mp.onActivate`, which routes every press. |
| Fishing | `game\gamemode\fishing.ts` (the Server Mechanics package's fishing, 21 Dec 2026): E on a set of fishing supplies casts a line, a bite comes, and the page plays a short catch game. The page sends what was held at each step and the server plays the same steps again (`fishingReplay`), so nothing the page says about the result is read. A spot holds five catches an hour, the season's share of them, in `thornswoodFishingNode` on the reference. The spots are the supplies of `ccBGSSSE001-Fish.esm` (`FISHING_SPOT_BASES`) and the ones staff place with `/fishingspot`, kept in `private\fishing-spots.json`; without that plugin the block answers no press and the eight fishing skills (`fisher_1` to `fisher_8`, unlocks in `progression.ts`) are not for sale. `/fishing` lines from `game\ui\thornswood-fishing.js`; the view goes out as `thornswoodFishingView`, and `thornswood-front.js` stands the rod. The fish traps and the two quest waters stay in Scripted activators. `game\tests\test-package-fishing.js`. |
| The carcass panel | `game\gamemode\carcass.ts` (#9215): a Hunter's E on an animal body opens a panel of Hunterborn's four steps, Field dress, Skin, Harvest and Butcher. Each step takes a few seconds by the animal's size and the Hunter's rank and is taken once a life on the shared resource stock (`stock.dress`, `stock.part`). `/carcass` lines from `game\ui\thornswood-carcass.js`; the view goes out as `thornswoodCarcassView` with its updateOwner script. `game\tests\test-9215-carcass.js`. |
| Crafting | `RECIPES_BY_ID`, `isRecipe`, `professionName`. |
| Property doors | `BUILDING_BY_DOOR`, `BUILDING_NAME`, `BUILDING_CODE`, `WAY_OUT`. |
| Benches | `BENCH_BY_BASE`, `raceOf`, `raceGate`, `BENCH_ACCESS`, `benchGate`, `craftAnswer`, `madeFromNothing`, `recipelessCraft`. |
| `mp.onCraft` | How long a craft takes at the bench (`CRAFT_WORK_MS`, `craftSize`, `mp.onCraftWork`, which the engine asks first and holds the craft for, #3161), key recipe, the handler, and the "gamemode loaded" line. |
| Voice feed | Positions to the voice service; the `online.json` writer. |
| Character roster | `private\characters.json`, sent to the site. |
| The door | The allowed list, and `mp.onThornswoodLogin`. See "The door". |
| Server manifest | `data\manifest.json`, `publish`. |
| Progression | The rulebook: `RANKS`, `SPELL_IDS`, `TUNING`, state, rules, the spell book, `TABLE`, `canDo`, and `mp.onSpellCast`. |
| Farming | Plots, rank and time, the land, claims in `private\farm-claims.json`, pressing, commands `/plant`, `/claim`, `/plot`. |
| Property | See "Property, offices and rent". `mp.onLockOpened` (the engine says who opened a lock, and how: a lockpick or its key, #9062) brings a pick to the holder's word. |
| Spoils | Nothing the world placed is handed over: a container starts empty (`forbiddenBaseContainer` in the server settings, #3078) and nothing lies on the floor (Thornswood-Last.esp, #3077); where gold comes from (`purse`). |
| Character | Stores the answer as `thornswoodCharacter` and pushes the panel; `gate`, `gateHalf`, `credit`, `/pick` and `/spend` in `command`. |
| Chat commands | See "Chat and commands". |
| Containers and the audit | `mp.onPutItem`, `mp.onTakeItem`, `mp.onDropItem`, `mp.onPickUpItem`, audit helpers, lines `take:` and `drop:` in `thornswood.log`. |
| Accepted loot | `mp.onLootTaken` receives the exact container and item after the native move commits, for owner feedback and dungeon accounting. |
| Robbery alert | The server calls `mp.onRobberyCompleted` after moving the items. The victim gets a private alert. |
| Needs | See "Needs". |
| Server menu | `game\gamemode\server-menu.ts`: the Esc menu's settings tabs (the Server Mechanics package's admin panels, 14 Dec 2026). Roles: admin is level 2, staff (the Gamemaster tier) level 3, anybody else nothing; an unknown permission is refused. XP multiplies how fast each class and profession ranks (`TUNING.xp`, dividing the work a rank needs), and the work per rank and study are `TUNING.workPerRank` and `TUNING.study`; Rest is `NEEDS.drain.rest`, `NEEDS.work`, `NEEDS.workBy` (by class or profession), `NEEDS.recover` and `NEEDS.bard`. Staff change them with `/menustaff` lines from the menu, checked against the session and revision they were drawn from, kept in `private\gameplay-settings.json` and laid over the tables at every load; a file that does not read is kept as it is and saving stops until it is fixed. Each save goes in the staff log. The view goes out as `thornswoodMenu` with its updateOwner script. `game\tests\test-mechanics-admin-esc-menu.js`. |
| Character base rules | Admin Rules page for engine-supported base values. Global and winning race descriptor overrides are kept in the realm-local private settings, with a revision and an audited save. The native engine applies the complete map atomically, restores the previous map if the durable save fails and reports the effective owner base for the existing relative skill effects. Without native and owner refresh support, the page is unavailable. Carry weight and movement speed are gated on additional native and owner-client support. |
| Fares and fees | Staff Rules authorization gates the Economy editor's real current realm fare settings and all five per-hold board fees. Board fee shares are captured in the durable posting debit, and the court portion is credited to the court's coffer (`courtCredit`) in the same settlement as the notice and any held reward. The remaining fee is removed. Older pending debits retain their former ledger rule. Edits compare the displayed values, save in the respective existing registers and are audited. |
| Staff pages | `game/gamemode/staff-people.ts`: every page under Staff, People, the notice boards and Themes and loot, sent to the one who has it open and followed while it is; the trade log and the reports are asked of the site, which checks the staff member's role and realm itself. The right to a page and who is on the actor are asked again at every send, so an answer that comes late is not shown. `staff-gifts.ts` holds a gift over the limit for the Council, `staff-loot.ts` has what an admin may set of the dungeon loot (`dungeon-loot.ts` checks and keeps it). `game/tests/test-staff-people-pages.js`, `game/tests/test-staff-loot.js`. |
| Skill tree rules | The Rules / Skill tree editor writes the existing progression tables through `server-menu.ts`: per-point modifiers, future point grants, skill cap, future unlock costs and paid-change pricing. Held unlocks and the historical creation grant remain on the character; pausing purchases cannot enable unsupported native capabilities. These realm settings use the existing `private/gameplay-settings.json` revision and audit. |
| Server menu, the engine's tabs | `game\gamemode\server-menu-engine.ts`: the Esc menu's Recipes, Weapon damage and Spell damage tabs, admins only, the package's craftingEditorSystem, equipmentBalanceSystem and spellDamageSystem over the fork's natives (`mp.getSpellDamageCatalog`, `setSpellDamageOverrides`, `getEquipmentBaseCatalog`, `setEquipmentBaseOverrides`, `getCraftingEditorCatalog`, `setCraftingEditorOverrides`). The page talks to it with the package's `ownerPanel*` custom packets, which the engine hands to `mp.onCustomPacket` (other blocks add a type to `__thornswoodCustomPackets`); clients ask `equipmentBalanceSync` and `craftingEditorSync` and are sent the snapshots, everybody again after each save. Kept in `private\spell-damage.json`, `private\equipment-balance.json` and `private\crafting-editor.json`; the engine changes first and is put back when the file cannot be written; a file that does not read, or names a record the load order lacks, is kept and the tab saves nothing. Each save goes in the staff log. Without the natives each tab keeps the menu's own words. `game\tests\test-mechanics-engine-panels.js`. |
| Social | Friends, parties, mutes, journals, the panel, `thornswoodNear`. |
| Magic for others | `game\gamemode\magic-for-others.ts` (#10541): the work a mage is given for a spell taught, somebody healed (`mp.onSpellHealed`, the engine's word that a spell gave back missing health) and a dungeon cleared where they cast, all through `creditWork`. |
| College lessons | `game\gamemode\college-lessons.ts` (#10543): a master's lesson in a hall, the 15 minutes and the semester it gives, in memory alone. |
| The Archmage's College | `game\gamemode\college-office.ts` (#10546): the College's row under Office, its members and Master Wizards in `private\college.json`, and whether a member may pass one of its halls (`opens`, asked by the property block). |
| Trade | Two people, two offers, both confirm: `begin`, `gold`, `confirm`, `swap`. |
| Mod settings | Issues #488 and #9209. The 78 GLOB records of four classic mod menus (`MOD_GLOBALS`), set for everybody from the staff table `game\data\mod-settings.json` (carried as STAFF_DATA) through `thornswoodModSettings` and its updateOwner script. Nobody opens a mod settings menu; a `/modset` line from an older front plugin is refused, and `private\mod-settings.json` is no longer read or written. `game\tests\test-mod-settings.js`. |
| Dungeons that may be claimed | `game\gamemode\dungeon-claims.ts` (#9586): the designer's claim rules out of `game\data\dungeon-claims.json` (carried as STAFF_DATA), the clears counted in `private\dungeon-claims.json`, and what fights in a held place switched off. The property block asks it at every claim. `game\tests\test-9586-dungeon-claims.js`. |
| Built dungeons | `game\gamemode\dungeons.ts`: the Server Mechanics package's dungeons (14 Dec 2026). Anybody makes a dungeon where they stand (five each), adds enemy points and picks the chests that pay, walks it once and turns it on; on the walk their own game is asked whether each enemy point near them has floor, headroom and space for the monster that waits there, and whether somebody can stand beside each chest, and what has no room is left out with the reason in the panel (#10574); admins run anybody's, the themes, the loot tiers, many at once, the draft of the dungeon places and the close of a failed run; staff go to one. Somebody coming in starts a run: the chests are emptied and marked, the server places the pool's creatures two a tick with the dungeon's tier, the world's own enemies near a point are switched off, and a section nobody is near goes to sleep. The last kill rolls the run's grant once from a seed, puts it in the chests, opens them and starts the cooldown. Over a place of `game\data\dungeon-tiers.json` each tier is a run of its own, the higher ones in that tier's copy, its spots and chests mapped through the `DUNGEON_COPY_REFS` table that `scripts\dev\Build-DungeonCopyRefs.py` writes (20 Dec 2026, #8100). `mp.onActivate` keeps a reward chest shut until then, and the spoils block pays no pile in it. `/dungeons` lines from `game\ui\thornswood-dungeons.js`; the panel goes out as `thornswoodDungeons` and the zone title as `thornswoodDungeonZone`, each with its updateOwner script. Kept whole in `private\dungeons.json`; a file that does not read is kept as it is and the block stays off until it is fixed. `game\tests\test-mechanics-dungeons.js`. |

Eight handlers are set in blocks the rows above do not name:
`mp.onEffectPlacedActor` in the summons block (`game\gamemode\summons.ts`),
which makes a creature a magic effect's script placed its caster's, and
`mp.onEffectBanish` beside it, which sends a banished one away;
`mp.onSpellHold` in the spell holds block (`game\gamemode\spell-holds.ts`),
which says how long Calm, Fear, Frenzy or Paralyze may hold somebody, and
`mp.onWardHit` beside it, which staggers whoever's ward broke;
`mp.onUpdateEquipmentAttempt` in the college block (`game\gamemode\college.ts`),
which takes back a spell the book does not list; `mp.onEquipItemAttempt`, set
twice, by the strength gate (`strength-weapons.ts`) and then by the cuffs gate
(`cuffs.ts`), each asking the gate it was set over first; `mp.onEatItem` in
injury and disease (`injury-and-disease.ts`), which hears a potion of cure
disease and anything eaten or drunk for the needs; and `mp.onWeaponPoisoned`
beside it, which counts a poison put on a weapon for the needs and quests as
one that is drunk.

In `injury-and-disease.ts`, `mp.onFallDamage` receives the share of maximum
health the server took for one fall, before the downed health floor applies.
A loss of half or more breaks a leg. Separate falls and other sources of
damage never add to that amount. See [Injury](systems/injury.md#the-wounds).

Which tests drive each handler is in
[GAMEMODE-COVERAGE.md](GAMEMODE-COVERAGE.md).

## Startup and settings

At load, in file order: the generated tables at the top; the git blob id and SHA256 are logged
(`gamemode.js:gamemode.js is git blob`); the respawn properties are declared and the chargen timer
starts (`gamemode.js:g.__thornswoodChargenTimer = setInterval(guard('chargenTick', chargenTick),`); `gamemode.js:log('gamemode loaded:',` logs
"gamemode loaded" with cell, station and town counts; then each later block
runs its own start. The last log line of a load is the list of chat words
(`gamemode.js:[thornswood] chat commands running:`).

Settings come from `server-settings.json` in the server's own folder, the
working directory (`gamemode.js:logPath`). The gamemode reads `dataDir`
(`gamemode.js:dataDir`), `privDir` (`gamemode.js:privDir`), `thornswoodVoicePort`
(`gamemode.js:voicePort`), `thornswoodChargen` (`gamemode.js:s.thornswoodChargen === false`),
`thornswoodAdmins` (`gamemode.js:cfg.thornswoodAdmins`) and `loadOrder`
(`gamemode.js:Array.isArray(doc.loadOrder)`). `Deploy-Gamemode.ps1` writes that file on every deploy
(`scripts\deploy\Deploy-Gamemode.ps1:-NotePropertyName dataDir -NotePropertyValue 'data'`).

The trade ships (issue #511) and the trade carts (issue #3158) are on wherever the
gamemode runs, with no setting to switch them (issue #5558); the load says
`[ships] ready, on:` and `[carts] ready, on:` with their counts. A port's crate opens the
dock and staff keep the ports and routes on Routes and roads, under Staff in the Esc menu (issue #2700); who may
load or sail is the Trading Company's charter. At a docked hold anybody may take what is
aboard, written on the manifest as taken by their character and shown to staff; a hold at
sea opens for nobody; and what nobody collects goes into that port's hold drop box under
the recipient's name once the staff list's `uncollectedDays` have passed since it landed,
7 unless staff set it (`gamemode.js:function uncollectedNow`), freeing its line. A cart
stop's crate opens the stop and staff keep the stops and roads from the same page.

## Character creation

`gamemode.js:// character creation` explains why there is a timer and no menu: SkyMP gives the
gamemode no connect event. `chargenTick` (`gamemode.js:chargenTick`) runs every
`CHARGEN_TICK_MS` (`gamemode.js:CHARGEN_TICK_MS`) and moves each person through the
stages kept in the actor property `thornswoodChargen` (`gamemode.js:CHARGEN_PROPERTY`):

1. `appearance`, set by `beginAppearance` (`gamemode.js:beginAppearance`) in the hall
   (`HALL`, `sendToHall`), while the face is made.
2. `choosing`, set by `beginChoosing` (`gamemode.js:beginChoosing`): the choice is made
   on the character panel.
3. `done`, set by `arriveAt` (`gamemode.js:arriveAt`), which moves the person to
   the start spot of the town they picked (`CHARGEN.towns` as `PASSAGES`, the
   `start` of each town; #2622), and welcomes them: "Welcome to (hold), Safe
   Travels." The inn spot (`arrival`) is staff's `/tp <town> inn`.

`"thornswoodChargen": false` in `server-settings.json` switches the hall off.

A saved character the server cannot read at start (its base form or race not
in the load order, or an appearance that will not parse) is kept on disk as
it was, and its id is never given to a new form (fork PR 33, #1269). The
profile then has no character, so spawn makes it a new one and calls
`created()`, where `tellKeptCharacter` asks the engine
(`mp.getUnreadableChangeForms(profileId)`) which of the profile's records were
kept, writes them on the new character in `thornswoodKeptCharacters`, and
says one line to the person once: the earlier character was kept, ask staff
with `/helpme`. It runs whether the hall is on or off. An engine build without
the binding is said once in the gamemode log, and nobody is told.

Body shape is height and weight only (#993, "BODY SHAPE" in `gamemode.js`).
`mp.onUpdateAppearanceAttempt` holds the weight in a sent appearance to 0 to
100 and drops any field the engine does not know. `thornswoodBodyReset` in
`server-settings.json` puts every character made before this through the same
check once when it comes online; it is on unless it is `false`.

## The door

`gamemode.js:no allowed.json, door is off`. It compares each connection's profile id with
`private\allowed.json` (`gamemode.js:path.join(privDir, 'allowed.json')`), fetched from the site with the
key in `private\door.json` (`gamemode.js:path.join(privDir, 'door.json')`) and refreshed on a timer
(`gamemode.js:refresh`). It turns somebody away only when that file says
`"enforce": true`; otherwise it writes WOULD TURN AWAY in `private\door.log`
(`gamemode.js:WOULD TURN AWAY profile`). `scripts\ops\Set-Door.ps1` sets both. docs/guide/secrets.md,
"Who gets into the game", says what it can and cannot keep out.

Turning somebody away (`turnAway`, #1894) is the same as every other end on
purpose (#1157): the sentence in their chat (`TURNED_AWAY`: not on the list,
and thornswood.net/join to apply; on the dev server, that it is for staff and
to play from the Thornswood launcher instead), the same sentence as
`{ end }` on their line so their game closes its own connection and goes back
to the character choice with it, and the kick five seconds later, the join
pass refusal's wait, for a game that does not close itself. Somebody off the
list because they are banned (the `bans` in the same `allowed.json`) is left
to the staff block's ban sweep, which ends the session with the ban and its
reason. A character dead for good (`pk`) stays on the list and is kept in the
Soul Cairn by the Soul Cairn block (`soul-cairn.ts`, #7475). Somebody staff
`/banish` is kept in a realm for a set time the same way (`banish.ts`, #9812);
its `__thornswoodBoundTo` is what everything that moves people asks for both.

## Professions, benches and BENCH_ACCESS

The rulebook is `TABLE` in progression (`gamemode.js:TABLE`). Stations ask
`classGate`/`halfGate` early in the file and `gate`/`gateHalf` in the
character block. A crafting bench is allowed or refused by `benchGate`
(`gamemode.js:benchGate`): `BENCH_BY_BASE` turns a furniture base into its bench
keyword, and `BENCH_ACCESS` says for each keyword whether anyone may use it
and otherwise which profession halves may, from which rank. `craftAnswer`
(`gamemode.js:craftAnswer`) then checks the recipe in `RECIPES_BY_ID`, and
`raceGate` (`gamemode.js:raceGate`) the race lock on a people's own dress.

## Spells, tomes and staff spells

The rules are in progression and the three blocks after the character block.

- **A mage's spells.** Spell points are `spells.points` (two to start, one per
  rank of a school, two at Master). `pickSpell` (Esc menu, `/pick spell`) and
  `learnFromTome` (reading a tome) ask the same three things: a point, the
  rank in the spell's school, and a spell of that school one rank down.
  Somebody a Master mage taught (`teach`) needs both points (earned from College
  semesters) and a free place under `LIMITS.outsiderSpells`, and their school
  never leaves Novice.
- **Spell tomes** (`thornswood spell tomes`). `mp.onReadBook` asks `read`,
  which resolves the tome's spell from the records and runs `learnFromTome`;
  answering false keeps the tome and takes the spell back.
- **Staff spells** (`thornswood staff spells`, #1128). What a staff binds is
  unlocked into `staffSpells` (spell descs), and `craftAnswer` refuses a staff
  whose spell is not there. An Enchanter unlocks in the Esc menu with staff spell points
  (`staffPoints`: two to start, one per Bladebinder rank, two at Master),
  their Bladebinder rank capping the spell's rank and a staff spell of the
  rank below needed (`pickStaffSpell`, `/pick staffspell <desc or name>`), no
  tome. Somebody a Master Bladebinder taught learns one only from its tome,
  under `LIMITS.outsiderSpells` and Novice only (`learnStaffFromTome`). Each
  staff spell's rank is the rulebook's when `SPELLS` lists it, else the one
  `Build-RecipeTable.ps1` read from the records into `STAFF_SPELLS`. An
  unlocked staff spell is put on the character with `spellOn` (and again on
  every spawn in `grantKnown`), because Skyrim's crafting menu lists a staff
  only for somebody who knows its spell.

## Property, offices, rent and gold

The register is `private\property.json` (`gamemode.js:registerPath`;
`save`). A claim is made at the door (`touched`, `claim`)
and carried by the deed (`giveDeed`). Locks and keys follow
(`setLock`, the one lock the server keeps for everybody, #9062; `mold`, `cutKey`). The offices are Discord roles the
door reads from the site (`__thornswoodOffices`, read through `officeOf`,
#2551): a Jarl gives their hold's Court, Steward and Guard on the
court's pages (`game/gamemode/courts.ts`, through `officeCmd`, which asks the site to set the role), and only a
steward can `evict`. A hold's box is the drop box on its board
(`dropboxCmd`), where rent (`rentDue`, `rentCmd`) is paid and trade ship
cargo nobody collected waits for a steward to hand out (`boxShipped`, #511). The courts' shares of fares (`payFare`, #5908) and board fees, and their taxes, are counted in `courtBook` and put into the coffer's chest (`courtPour`, #9846); a job's reward is counted on the hold's ledger (`funds`) until it is paid out (`payHeld`). Notice boards come after them. Coin enters the world at
the starting purse (`purse`, `test-one-mint.js`), a guild trader's first 250, a scene quest's
reward, guild work's pay and a dungeon chest's or a body's coin
([Gold](systems/gold.md)), and otherwise moves by trade (`gold`). No container holds gold the world put there,
and nothing lies on the floor (Thornswood-Last.esp, #3077), so a coin
purse a person has was handed to them and counts as gold.

## Needs

Hunger, thirst and exhaustion, with warmth, in one block. The whole balance
is `NEEDS` (`gamemode.js:NEEDS`), `COST` (`gamemode.js:COST`) and `TEMP_COST` (`gamemode.js:TEMP_COST`).
Warmth: `warmthTarget`, `fireWarmth`, `exposure`,
`weatherRow` off `WEATHER`, `insulation` off `WARMTH`. Food
and drink: `foodKind` off `FOODS`, `waterKind` off `WATERS`,
`consumed`. The bard, which the tick reads off the emote
wheel (`bardSeen`, #1631), `/rest`, the tick, the HUD script and burning. State
is `thornswoodNeeds`.

## Chat and commands

`WORDS` (`gamemode.js:WORDS`) is every word the server answers, and
`gamemode.js:PLAYER_WORDS` is the part everybody is told about.
What each command does and who may use it is one list, in
`game/gamemode/command-tools.ts`; `/help` and the chat box's suggestions
read it. `handle`
(`gamemode.js:handle`) answers each one. The teleport is here
(`gamemode.js:coc does nothing on this server and never did`), because the client forwards only five console commands
and `coc` is not one of them. Roles are `admins`, `isDev`, `isPlaytester`
(`gamemode.js:isDev`, `gamemode.js:isPlaytester`). The restart countdown is `gamemode.js:checkRequest`: Ship and
the Deploy scripts drop `restart.json` in the data folder
(`gamemode.js:Request-Restart.ps1 drop restart.json over ssh`), and the gamemode warns at the marks in `MARKS`
(`gamemode.js:MARKS`), on screen at 60 and 30 seconds.

## How it talks to the plugins

There is no custom packet. Two paths:

- **Commands in.** A line typed in the game's chat starting with `/` goes up
  the voice socket, and the voice service queues it
  (`voice\voice-server.js:GET /commands used to empty this queue in one splice`). Every 1.5 seconds the gamemode
  asks `GET /commands?ack=1` on `127.0.0.1:<voice port>`
  (`gamemode.js:poll`), runs each one through `dispatch`
  (`gamemode.js:dispatch`), which holds a line for a character not yet back in
  the world, and acknowledges with `POST /commands/ack`. Ids already run are
  remembered so a command offered twice runs once (`gamemode.js:pollSaid`).
- **Answers and state out.** Chat replies go back through the same service,
  `POST /say` (`toProfile`, `gamemode.js:toProfile`). Everything a panel or HUD
  draws is an actor property made with `mp.makeProperty`
  (`thornswoodCharacter`, `thornswoodNeeds`, `thornswoodTrade` and the rest),
  which the client scripts in the property read.

The voice feed (`gamemode.js:path: '/positions'`) posts every position to
`POST /positions` every 200 ms. `voicePort()` reads the port from
`server-settings.json`, so the dev server talks to the dev voice service.
This block is the only copy: the older one beside the voice service, and the
deploy script that wrote it in, went in #2736.

## Where its data lives on the VPS

In the server's folder, `C:\Thornswood-Server` live and
`C:\Thornswood-Server-Dev` dev:

| Folder | What the gamemode keeps there | Served to anybody? |
|---|---|---|
| `data` | `online.json`, `manifest.json`, `thornswood-log.json`, `restart.json` | Yes: the resources port (3000 live, 7788 dev) hands out anything under it over plain HTTP (`gamemode.js:The resources server hands out anything under data over plain HTTP`) |
| `private` | `characters.json`, `allowed.json`, `door.json`, `door.log`, `property.json`, `farm-claims.json`, `mod-settings.json` (the first six moved from `data` on 25 September, issue #541, because they carry profile ids), and the books, `books.json` (with what Discord was last told of who is in each faction, issue #9838) and `last-left.json` (moved from `data` on 16 October, issue #2582, for the same reason); and `office.json`, each group's coffer chest, its history and its notes (issue #9838), and `courts.json`, each hold's taxes, titles, ranks and shifts (issue #9846), and `college.json`, the College's members and Master Wizards (issue #10546); the gamemode never reads, moves or removes a copy in `data`, because the alpha carries no data over a change (issue #3094); and the other registers naming characters, `law.json`, `beds.json`, `embassy.json`, `take-limit.json` and `dungeon-rewards-ledger.json`; and `deleted-characters.json`, a list of deleted characters that `Delete-Person.ps1` writes and the game server takes at its next start, into `deleted-characters.taken.json`, its own, which it marks as it lets go and deletes once every part is done; the server never writes `deleted-characters.json`, so a request merged in while it runs is taken at the start after (issues #2351 and #4920); `Reset-Character.ps1`, `Wipe-Saves.ps1` and `New-Character.ps1` write it too, naming the characters they throw away by form id and never a profile (issues #2668 and #2673); and `trade-cargo.json`, the trade ships' register of ports, routes and what each hold carries, naming characters by form id and profile and never by name (issue #511); and `trade-carts.json`, the trade carts' register of the same shape, with who drives each cart on the road (issue #3158); and `gameplay-settings.json`, the Esc menu's XP and Rest settings, naming the staff member who last saved them (the Server Mechanics package, 14 Dec 2026); and `dungeons.json`, the built dungeons, their runs and the themes and loot tiers, naming each builder by profile and name, with `dungeon-run-backup-<hash>.json` for a failed run an admin closed (the Server Mechanics package, 14 Dec 2026) | No |
| `world` | Not the gamemode's: SkyMP's changeform database, every reference the server has written to (`scripts\ops\Wipe-Saves.ps1:the changeform database. Every reference the server has ever written to`; `scripts\release\Where.ps1 ChangeForms` names its folder in the server build) | No |
| the folder itself | `thornswood.log`, rolled at 4 MB with five kept (`gamemode.js:LOG_MAX_BYTES`) | No |

`scripts\ops\Wipe-Saves.ps1` starts the world over by moving `world`,
`private\characters.json`, `private\property.json`, `private\farm-claims.json`
and, since 17 October (issue #2351), every other register naming a character:
`law.json`, `beds.json`, `embassy.json`, `books.json`, `office.json`, `courts.json`, `college.json`,
`last-left.json`, `take-limit.json`, the trade ships' `trade-cargo.json` (issue #511, with the
staff list of ports and routes in force beside the goods aboard), the trade
carts' `trade-carts.json` (issue #3158), the dungeon
chests' ledger with its `.initialized` mark,
and a waiting `deleted-characters.json`. It leaves `mod-settings.json`, each
person's menu choices, and `merchant-ledger.json`, which the merchant code
needs to start. Once everything has moved it writes a new
`deleted-characters.json` (`scripts\ops\Release-List.ps1`, issue #2668)
naming every character in the world it set aside, by form id only, with the
ids of a list it set aside carried over and every part whose register it
moved marked done, so the first start lets the merchant ledger go of a wiped
character's supply waits, commission promises and waiting trade and deletes
the list. `scripts\ops\Reset-Character.ps1` and, on a local test server,
`scripts\ops\New-Character.ps1` (issue #2673) write the same list for the
characters they throw away, with nothing marked done; a profile keeps its id
and what it holds either way. The part `saves` (`server-log.js`, on the VPS)
acts only on the profiles a list names, and a server on this machine does
not start under `server-log.js` at all, so the writer marks `saves` done
whenever the list it writes names no profile.

Every one of these names a character by one shape of form id, the runtime
id, `0xff000000 | local` (`game\form-id.js`, issue #2870): the list's
`actors`, and in `merchant-ledger.json` (version 2, its `sha256` over the
rest) the supply waits' keys and the commission owners. No other shape is
read: the gamemode, `server-log.js`, `Release-List.ps1` and
`Delete-Person.ps1` refuse a list holding anything but runtime ids and leave
it as it is, and the merchant code reads only a version 2 ledger. Both
servers were wiped on 29 Nov 2026, after which nothing in the old shape is
left (#7490).

### Checking a deletion at the traders

Use `node scripts/ops/Check-MerchantRelease.js <folder>` on private, offline
copies from the same Main build and trader roster. Use an already authorized
deletion and its next ordinary restart. Confirm the restart in the log and
take both snapshots while trading is quiet. Put a copy of the original
`deleted-characters.json` in the folder before the merchants step runs. In
each of `before/` and `after/`, put `private/merchant-ledger.json`, its
`private/merchant-ledger.initialized` marker, and the matching `changeForms/`
and `export.json` from `scripts/vps/world.js`.

The check only reads files. Exit 0 requires a match for the same customer
at the same trader in both records beforehand, with no references left
afterwards. Exit 1 means unreadable or inconsistent evidence, 2 means a
reference remains, and 3 means the evidence cannot prove the deletion.

A world export can still include copies of the 97 traders removed in
revision 7. The check matches both the reference and base against the old
roster in `scripts/ops/merchant-copies-revision-7.json`. It lists those
copies under `dropped`. A customer left on one gives exit 2. Those copies
have no ledger row, so they cannot prove a deletion. An unrelated copy
must appear unchanged in both exports. An unknown trader or a ledger from
a different roster still gives exit 1.

Share only the counts and exit code. Keep the files private.

## Generated tables

Never hand edit these. Each script writes its json in `game\data` and then
its table's file in `game\gamemode-tables`, or, for `STATIONS`, `ITEMS`,
`CHARGEN`, its own line in `game\gamemode.js`, and for `STAFF_DATA` its own
block there, each file it carries line for line as `game\data` has it, so git
merges the copy as it merges the file (#9899). The tables
the content builders write are listed in `scripts\mods\content-tables.json`.
Run the Build-Recipe step
after the ore, harvest, hunt and race tables, and Build-Bench after it,
because each reads the one before.

| Table | Script | Json | Where the script installs it |
|---|---|---|---|
| `WATERS` | `Build-WaterTable.js` | `waters.json` | `Build-WaterTable.js:install` |
| `FIRE_SPOTS` | `Build-FireTable.js`: every placed reference of a lit fire base, by the cell or worldspace it stands in (#4940) | `fires.json` | `Build-FireTable.js:TABLES.write('FIRE_SPOTS'` |
| `TENT_SPOTS` | `Build-TentTable.js`: every placed tent, by the cell or worldspace it stands in, turned and scaled, with the box its model fills (#6479) | `tents.json` | `Build-TentTable.js:TABLES.write('TENT_SPOTS'` |
| `GROUND` | `Build-GroundTable.js`: the snow on the ground of every exterior cell, every cell's and worldspace's water plane and every placed water, so the server measures the snow underfoot and the water itself (#8318) | `ground.json` | `Build-GroundTable.js:TABLES.write('GROUND'` |
| `WEATHER` | `Build-WeatherTable.js` | `weather.json` | `Build-WeatherTable.js:install` |
| `WARMTH` | `Build-WarmthTable.js` | `warmth.json` | `Build-WarmthTable.js:install` |
| `FOODS` | `Build-FoodTable.js` | `food.json` | `Build-FoodTable.js:install` |
| `RACES` | `Build-RaceTable.js` | `races.json` | `Build-RaceTable.js:install` |
| `STAFF_DATA` | `Build-StaffData.js` (#2873): the staff files the gamemode reads at run time, carried because the server's copy has no `game\data` beside it. A reader that takes a file out of `STAFF_DATA` by name has it carried | `dungeon-quests.json` (#10116), `dungeon-tiers.json`, `furniture.json`, `merchant-traders.json` (first steps' Cook, #5137), `mod-settings.json` (#9209), `pets.json`, `property-word.json`, `thalmor-patrols.json` | `Build-StaffData.js:const BLOCK` |
| `ORES_BY_BASE` | `Build-OreTable.ps1` | `ores.json` | `Build-OreTable.ps1:Write-GamemodeTable 'ORES_BY_BASE'` |
| `HARVESTS_BY_BASE`, `FISH_BY_BASE`, `GAME_BY_BASE`, `CROPS_BY_BASE` | `Build-HarvestTable.ps1` | `harvests.json` | `Build-HarvestTable.ps1:Write-GamemodeTable 'HARVESTS_BY_BASE'`, one file for each of the four |
| `HUNTS_BY_BASE` | `Build-HuntTable.ps1` | `hunts.json` | `Build-HuntTable.ps1:Write-GamemodeTable 'HUNTS_BY_BASE'` |
| `RECIPES_BY_ID` | `Build-RecipeTable.ps1`, which also reads `game/data/cut-items.json` for what leaves the open book | `recipes.json` | `Build-RecipeTable.ps1:Write-GamemodeTable 'RECIPES_BY_ID'` |
| `STAFF_SPELLS` (staff spells block) | `Build-RecipeTable.ps1`, with each spell's school and rank | none | `Build-RecipeTable.ps1:Write-GamemodeTable 'STAFF_SPELLS'` |
| `BUILDING_BY_DOOR`, `BUILDING_NAME`, `WAY_OUT`, `BUILDING_CODE` (the code on a newer site's key, #8931) | `Build-DoorTable.py` | `doors.json` | `Build-DoorTable.py:changed = gamemode_tables.write(name` |
| `TOWN_CELLS` | `Build-TownCells.py`: by worldspace, whether its ground is a town's and the squares that say otherwise, from the LocTypeCity and LocTypeTown keywords on each exterior cell's location (#8129) | `town-cells.json` | `Build-TownCells.py:gamemode_tables.write('TOWN_CELLS'` |
| `CLIMATE_CELLS` | `Build-ClimateCells.py`: for Tamriel and Solstheim, the squares of the map whose land is mostly above the gamemode's HIGH, the high mountains' climate; every other square is its nearest capital's (#8984) | `climate-cells.json` | `Build-ClimateCells.py:gamemode_tables.write('CLIMATE_CELLS'` |
| `PLACES` | `Build-PlaceTable.py`: what the game calls each place and which hold it is in, by the 4096 unit square of ground outdoors and by the room, from each cell's location (#10246) | `places.json` | `Build-PlaceTable.py:gamemode_tables.write('PLACES'` |
| `PALACE_BUILDING` | `Build-PalaceTable.py`: each hold's palace buildings to the hold, from the LocTypeStewardsDwelling keyword (CWCapitalHQ in a hold with none) on a building's location, and the rooms entered only from inside it, a hold's jail aside; only the hold's Steward claims one (#5969) | `palaces.json` | `Build-PalaceTable.py:gamemode_tables.write('PALACE_BUILDING'` |
| `HOLD_PLACE` | `Build-HoldPlaces.py`: whose each gate is (a city entrance, the hold's, a building's or nobody's), measured from the plugins, and the hold's own buildings `records/hold-places.json` lists (#9586) | `hold-places.json` | `Build-HoldPlaces.py:gamemode_tables.write('HOLD_PLACE'` |
| `DUNGEON_PLACE` | `Build-DungeonPlaces.py`: every room, gate, world and outdoor square that is a dungeon's, from the dungeon keywords on its location, the hand-written habitats and the population's dungeon rooms, leaving out working mines and rooms people live in; nobody claims one or storage in it (#10371) | `dungeon-places.json` | `Build-DungeonPlaces.py:gamemode_tables.write('DUNGEON_PLACE'` |
| `BENCH_BY_BASE`, `BENCH_ACCESS` | `Build-BenchTable.py`, from `recipes.json` | none | `Build-BenchTable.py:gamemode_tables.write('BENCH_BY_BASE'` |
| `SPELL_IDS` | `Build-SpellTable.ps1` | `spells.json` | `Build-SpellTable.ps1:Write-GamemodeTable 'SPELL_IDS'` |
| `DATA` | `Build-WakeTable.js`, `data.json` as written with `worldspaces.json` and `own-worlds.json` after it (`DataTable.js`) | `data.json`, `worldspaces.json`, `own-worlds.json` | `Build-WakeTable.js:TABLES.write('DATA'` |
| `DATA.worldspaces`, inside `DATA` | `Build-WorldspaceTable.js`, from the WRLD records of the load order | `worldspaces.json` | `Build-WorldspaceTable.js:install` |
| `DATA.ownWorlds` and `DATA.ownWorldDoors`, inside `DATA` | `Build-WakeTable.js`, from the doors, rooms and locations of the load order | `own-worlds.json` | `Build-WakeTable.js:install` |
| `STATIONS` | `Install-GamemodeConsts.js` | `stations.json` | `Install-GamemodeConsts.js` |
| `ITEMS` | `Install-GamemodeConsts.js` | `items.json` | `Install-GamemodeConsts.js` |
| `CHARGEN` | `Install-GamemodeConsts.js` | `chargen.json` | `Install-GamemodeConsts.js` |

`STATIONS`, `ITEMS` (`gamemode.js:STATIONS`, `gamemode.js:ITEMS`, at the top) and `CHARGEN` (`gamemode.js:CHARGEN`)
are installed from checked-in JSON by `scripts\dev\Install-GamemodeConsts.js`
(`stations.json`, `items.json`, `chargen.json` under `game\data`), and its
`--check` also holds `DATA` (`gamemode.js:DATA`) to `data.json` with the built
parts after it.
They are not read out of the plugins: the values were recovered into JSON when
`tools\thornswood-src` was retired (5d1f3f0). Edit the JSON, then run the
installer. `--check` proves the gamemode matches.

The one part of them that is read out of the plugins is `DATA.worldspaces`,
the set `WORLDSPACES` reads as a worldspace rather than a room (#1896): every
WRLD record of the load order, overrides counted as the record they override.
`scripts\dev\Build-WorldspaceTable.js` writes it into `game\data\worldspaces.json`,
and `--check` says whether that holds the load order's list. `data.json` is
written by hand only: `DATA` is `data.json` as written with `worldspaces.json`
and `own-worlds.json` after it, which `Build-WakeTable.js` writes
(`scripts\dev\DataTable.js`, #5191). Run it when
a plugin that adds a worldspace comes into the load order. A worldspace out of
the set is taken for a room, so a death there has no ground to answer for it
and wakes at the fallback temple as `unmapped-interior`.

A death outdoors wakes by whose ground it is (`groundOf`, #10246): `location`
in the death log when the game gives that square of ground to a hold, and
`nearest-place` in the wild, where the nearest square that has a hold answers.
The name anybody is shown for a place (`__thornswoodPlaceName`, which takes
the position as well as the worldspace) is read from the same function.

`DATA.ownWorlds` is read out of the plugins as well (#1909):
`scripts\dev\Build-WakeTable.js` keys every worldspace with coordinates of its
own (one whose doors do not land within a cell of the doors they lead to in
Tamriel's coordinates) to the Halls of the Dead, temples and inns whose front
door stands in it. `resolveArrival` wakes a death in one of those at the
nearest of them, and never measures it against the mainland. It also writes
`DATA.ownWorldDoors`, every door into such a worldspace from outside it (the
doors of a room whose only ways out lead back into it are left out).
`onActivate` writes the one a person presses on the character
(`CAME_IN_PROPERTY`, `nextCameIn`) with the hold they pressed it from, and a
worldspace with no place of its own wakes them where a death in that hold
would (`came-in-by`); with no door written down it is the hold they were last
in (`last-hold`), and with no hold written down at all the fallback temple,
logged `own-world-no-door` or `own-world-no-hold`. `climateOf` still
measures such a worldspace against the mainland's map. Run it with
Build-WorldspaceTable.js; it writes `game\data\own-worlds.json` and the DATA
table, and `--check` says whether both hold what the load order says. Older comments named
`respawn-holds.json`; that file never lived in this repository.
`fires.json`'s rows, the fire bases, are not in the gamemode: they go into
`thornswood-front.js`. Where those bases are placed is: `FIRE_SPOTS`, which
the needs block measures the fire from (#4722, #4940).

## Deploying it

A merged change goes on by itself: `merge-release.yml` puts it in a signed
Release, the box deploy agent reloads the dev server with it, and Patrick's
approval of the promotion puts the same Release on main
([DEPLOY-AGENT.md](DEPLOY-AGENT.md)). What follows is the hand way, dev first.

- **Dev:** `.\scripts\deploy\Deploy-DevGamemode.ps1`. It checks the file parses with
  `node --check` (`scripts\deploy\Deploy-DevGamemode.ps1:& node --check $Gamemode`)
  before anything leaves the machine, and on a machine without node it refuses,
  as the live deploys do
  (`scripts\deploy\Deploy-DevGamemode.ps1:node is not on this machine, so gamemode.js cannot be checked`). It reads how many are
  on, warns them, sends `gamemode.js` and its `gamemode-tables` folder to
  `C:\Thornswood-Server-Dev`, puts the folder in before the file and waits
  for the load to log both (`scripts\deploy\Reload.ps1:The tables go in first`). `-LoadOrder` brings the dev load
  order up to the built server's; a change to the CHARGEN records needs
  `Deploy-Gamemode.ps1 -Vortex` first (`scripts\deploy\Deploy-DevGamemode.ps1:changes the CHARGEN records needs Deploy-Gamemode.ps1 -Vortex first`).
- **Live:** `.\scripts\deploy\Deploy-Gamemode.ps1` copies `gamemode.js` into the local
  server build (`scripts\release\Where.ps1 ServerDist`, `scripts\deploy\Deploy-Gamemode.ps1:Copy-Item -LiteralPath $Gamemode -Destination (Join-Path $Dist 'gamemode.js')`)
  and writes `server-settings.json` and the load order; it does not talk to
  the VPS (`scripts\deploy\Deploy-Gamemode.ps1:This script does not stop the live server and does not talk to the VPS`). Then `.\scripts\deploy\Deploy-Server.ps1`
  stages the build on the VPS, warns, swaps and restarts
  (`scripts\deploy\Deploy-Server.ps1:game\gamemode.js built from the commit`).
  That pair needs the fork built on the machine running it. A gamemode
  change alone needs no build: `.\scripts\deploy\Deploy-Server.ps1 -GamemodeOnly`,
  from any machine, sends the built `gamemode.js`, its build stamp and
  `Thornswood-Content.esp` when its size changed, and keeps the live server's
  own settings with no key allowed to move. It refuses before anything is sent
  unless the live server runs the server build the commit records
  (`scripts\deploy\Deploy-Server.ps1:refuses unless the box's server-build.json is the record the commit holds`, issue #1089).

`.\scripts\vps\Check-LiveGamemode.ps1` builds the parts in a temporary file
and checks the installed bytes and tables. A load match also requires a completed
load in `server.log` with the same SHA256 as the file and its build record. An
older server or expired log can only give a file match. When files differ, the
check reads `thornswood-build.json` for the commit the gamemode was
deployed from and asks git which side is newer, and it names the deploy steps
only when this checkout is (issue #4829).

## Tests that read it

The runner builds once before starting the selected harnesses. For a single
harness, run `node tests\harness-gamemode.js .` first. It checks the build
against `game\gamemode.js` and puts the current bytes there if needed.

The build check runs every `test-*.js` and `test-*.ps1` harness in `tests\`
and in each product's own tests folder that `tests\gate-excluded.txt` does
not name (`scripts\dev\Gate-Harnesses.ps1`). The ones that read only the
game are beside it in `game\tests\`; the ones that read the game and another
product as well, the launcher or the site, are in `tests\`. These read
`gamemode.js`, most by running one block against a stubbed `mp`.

A harness gets its `mp` from `tests\stand-in-engine.js`: it writes the calls
it is about, and every other call the engine has answers quietly. A pull
request that has the gamemode use a new engine call, or that moves the engine
pin to one, adds the call's name and its quiet answer to the list there, and
nowhere else. `game\tests\test-9753-stand-in-engine.js` is red, naming the
call, until it does (#9753). The harnesses written before it are being moved
over; one that still makes its own `mp` moves when it is next changed.

| Area | Tests |
|---|---|
| Logging and identity | `test-thornswood-log.js`, `test-gamemode-id.js`, `test-build-stamp.ps1` |
| Chargen and arrival | `test-arrivals.js`, `test-arrival-line.js`, `test-creation-close.js`, `test-creation-lines.js`, `test-creation-quiet.js`, `test-dressed-at-creation.js`, `test-new-character.js`, `test-stuck-in-the-hall.js`, `test-1269-kept-character.js` |
| Gathering and mining | `test-deposit.js`, `test-chopping-gate.js`, `test-cooldown-sweep.js`, `test-mine-buildings.js`, `test-farming.js`, `test-eggs.js` |
| Crafting and rules | `test-rulebook.js`, `test-nobody-makes.js`, `test-race-gate.js`, `test-race-table.js`, `test-recipeless-craft.js`, `test-bard-instruments.js`, `test-staff-spells.js`, `test-spell-tomes.js`, `test-enchanter-staff-spells.js`, `test-classes-page.js` |
| Property and economy | `test-deed-title.js`, `test-locks.js`, `test-key-chain.js`, `test-mold-key.js`, `test-cut-key.js`, `test-offices.js`, `test-coffers.js`, `test-2298-box-retired.js`, `test-boards.js`, `test-unpin.js`, `test-spoils.js`, `test-one-mint.js` |
| Needs | `test-needs.js`, `test-temp.js`, `test-food-table.js`, `test-hud.js` |
| Chat, commands, door | `test-command-ack.js`, `test-held-commands.js`, `test-help.js`, `test-tp.js`, `test-dice.js`, `test-door.js`, `test-allowed-failed.js`, `test-audit-handlers.js` |
| Social | `test-social.js`, `test-party-markers.js`, `test-2474-heads.js`, `test-10240-ids-over-everybody.js` |
