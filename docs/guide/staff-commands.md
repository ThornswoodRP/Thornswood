# Staff commands

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

Press Enter to open the game's chat box. Type `/help` or `/commands` to see the tools available to your role. [In-game commands](../systems/commands.md) lists all commands and their server handlers. The staff commands use `game/gamemode/staff.ts` and the queued router in `game/gamemode/teleport.ts`.

## Contents

- [Who may run them](#who-may-run-them)
- [Find your commands](#find-your-commands)
- [Repair equipment for testing](#repair-equipment-for-testing)
- [Set needs for testing](#set-needs-for-testing)
- [For yourself](#for-yourself)
- [Restore vitals for testing](#restore-vitals-for-testing)
- [At somebody else](#at-somebody-else)
- [Inspect a character](#inspect-a-character)
- [Claims](#claims)
- [Spawned creatures](#spawned-creatures)
- [Scene tools](#scene-tools)
- [Buildings, stalls and carts](#buildings-stalls-and-carts)
- [Built dungeons](#built-dungeons)
- [The world and the company](#the-world-and-the-company)
- [Fishing spots](#fishing-spots)
- [Test progression](#test-progression)
- [Groups and hold offices](#groups-and-hold-offices)
- [Guild work](#guild-work)
- [Watching, and the staff pages](#watching-and-the-staff-pages)
- [Crafting](#crafting)
- [Somebody down](#somebody-down)
- [Keeping order](#keeping-order)
- [Rename a character](#rename-a-character)
- [Bans, PKs and notes](#bans-pks-and-notes)
- [Wounds for a scene](#wounds-for-a-scene)
- [The embassy and remnant rolls](#the-embassy-and-remnant-rolls)
- [From the site's Live page](#from-the-sites-live-page)
- [Restarts](#restarts)
- [In Discord](#in-discord)

## Who may run them

| Tier | Who | Runs |
| --- | --- | --- |
| Tester | Staff, and the profiles in `thornswoodPlaytesters` in the game server's `server-settings.json` on the VPS. Since the full wipe of 29 Nov 2026 the Playtester role on Discord (the door's allowed list) lets a person play and no longer gives these tools | [For yourself](#for-yourself) |
| Staff | The Discord staff roles (the site's access.dev list, in `site/config.example.json`), and the profiles in `thornswoodDevs` | Everything a tester runs, and everything below except the admin rows |
| Admin | The Owner and Dev roles, and the profiles in `thornswoodAdmins` | Everything, and `/unpk`, `/embassy` and `/remnant` |

An admin is staff and staff are testers, so nobody is listed twice. Anybody else is told "That one is not yours to run." Every tier also needs the launcher's join pass, so leave the Thornswood launcher open while you play.

A staff command also needs the chat to have proved who you are. When it has not, the answer says so: "Staff commands need the chat to have proved who you are" means close the game, open the launcher and press Play; "Staff commands need your launcher's pass" means the launcher was closed, so open it and wait a minute.

A person, wherever these say `<person>`, is their name, a unique start of their name, the form ID the crosshair gives, or the character number displayed as `#123456789`. The leading `#` selects only that character. Commands that already work offline, such as a ban, a note or `/unsilence`, can use a known offline character's number. `/unpk #123456789 <reason>` selects the exact permanent-death record.

Each staff command answers you in your chat, tells the person it was done to, writes a line to `thornswood.log`, and writes a line to `for-bot\moderation.log` beside the server. The bot says the Main server's lines in the staff channel; the Dev server's stay in its log, since Dev sends Discord only crashes and real problems (Patrick, 13 Dec 2026).

## Find your commands

| Command | Who | What it shows |
| --- | --- | --- |
| `/help`, `/commands` | Everyone | Every command you can type, by who it is for. `/help <command>` says how that one is used |
| `/testhelp` | Playtesters, staff and admins | How each testing command is used, on both Dev and Main |
| `/staffhelp` | Staff and admins | How each staff and testing command is used |
| `/adminhelp` | Admins | How every command is used |

The chat box also suggests your commands while you type one: Tab fills one in, Tab again is the next, and after the command it says how it is used. The up arrow goes back through the commands you typed before.

Each of the last three requires the proven chat connection, a current launcher pass and your character in the world. New tool entries appear when their implementation is running on the server. [Playtest and admin commands](../systems/playtest-and-admin-commands.md) records the agreed capabilities and permissions.

## Repair equipment for testing

Playtesters, staff and admins can use `/repairgear` on themselves on both Dev and Main. Admins can use `/repairgear for <person>` on somebody else. A playtester may also name their own character unambiguously.

The command restores every carried weapon, armour piece and garment below 100% to sound condition. Pieces above 100% keep their condition. Jewellery and tools keep their ordinary rules. Custom names, tempering, enchantments, charges, poisons, counts and ownership remain with each piece; no repair kits are spent. The worn record and pack change together, and the action is recorded.

The command requires the server's equipment repair support. If the equipment changed while the repair was being prepared, it refuses rather than guessing which piece was meant. If the server cannot confirm a repair, staff should check that problem before repeating the command.

## Set needs for testing

Playtesters, staff and admins can use `/setneeds <hunger|thirst|rest|temperature> <value>` on themselves on both Dev and Main. Admins can add `for <person>` to change another character. An unambiguous explicit self target also works for a playtester.

Use a decimal number from 0 to 100, including both bounds. Hunger, thirst and rest are full at 100; temperature is comfortable at 50, colder below and hotter above. For example, `/setneeds thirst 25` sets your drink meter to 25, while `/setneeds temperature 50 for Aldis` sets Aldis to comfortable warmth.

The other needs first account for their elapsed time. The selected value is then saved exactly, its penalties and displays refresh, and the change is recorded. Injuries, carried items and ongoing effects retain their ordinary rules. Existing invalid needs are refused; a character with no needs record starts with the ordinary full meters and comfortable temperature before the requested change.

## For yourself

On Dev, staff with movement permission can use `/testroom` to enter QASmoke.
Use `/testroom back` inside to return to the same spot and facing.
Bring your trade's tools. Your usual profession, rank, fees and claim
limit still apply here. The command moves only the staff member using it.

| Where | What you can test |
| --- | --- |
| West end | Forge, smelter and cooking spit |
| Middle | Alchemy and enchanting, each with a standing and a tabletop version |
| North wall, between the tabletop stations | Loom |
| South wall, either side of the closed pot | Oven to the west, woodworking bench to the east |
| Near the entrance, west of the marker | Anvil and tanning rack |
| Northeast corner | Test house with a door and a single bed |
| Southeast corner | Notice board with a drop box on its post |

The grindstone and armour bench should both refuse tempering. The closed
pot beside the anvil is scenery.

Between the benches, a Miner can work the iron seam with a pickaxe.
A Fisher can cast with a rod at the fishing supplies west of the entrance.
Bring a shovel for the farm plots. After the first harvest, press the plant
again to sow what you picked.

| Farmer rank | What grows here |
| --- | --- |
| Novice | Cabbage and potatoes beside the seam, carrots and gourds beside the cooking spit, and a leek near the middle |
| Advanced | Wheat and ash yams either side of the leek, then tomatoes towards the fishing supplies |

The house uses the same claim, deed, master key and guest rules as other
homes. Use a character without a house to claim it. Other benches, crops
and chests in the room stay outside the claim. When you finish, give up
the test house on the property page of K so the next person can claim it.

Pin notices or post paid jobs here. A second member of staff can take
a job and collect the reward. Leave an item in the drop box for them
while they are online, or deposit gold and take it back. The board stays
here and has no court or town ledger. For letters, parcels, business,
bounties, hauls, taxes or rent, visit a town board.

Use an orchard for red and green apples and a town kiln to burn charcoal.
The trees and kiln are too wide for the gaps between the benches.

| Command | What it does |
| --- | --- |
| `/setneeds` | Set your own hunger, thirst, rest or temperature. Admins may name another character. |
| `/repairgear` | Repair your carried gear. Admins may name another character. |
| `/resetprogression class\|profession\|tree <person>` | Admin | Restore a free choice or return every spent tree point. |
| `/rankup class`, `/rankup profession [school]` | Advance your current class, or the chosen half or school of your profession, by one rank. Admins may add `for <person>`. See [Test progression](#test-progression) |
| `/setclass <class>`, `/setprofession <profession> <half or school,school>` | Replace your gathering class or your profession at Novice. Admins may add `for <person>` |
| `/tp` | Lists the towns you can name |
| `/tp <place>`, `/goto <place>` | Moves you to a town, a carriage or ferry stop (where the ride puts you down), or any inn, keep, shop or house by its name. Part of the name is enough: `/tp bannered mare`, `/tp mixwater`. A building puts you in front of its street door, on the spot the game puts somebody walking out of it (#8306); a room reached only through another building, like a cellar, in front of that building's street door. Inside only when no street door can be found and you may pass its doors, so a locked house stays locked (#4935). `/tp misty grove` and `/tp pelagius' mind` go into the two realms no open door leads to, where the game puts somebody who arrives, and `/tp sovngarde` onto the steps outside the Hall of Valor (#9175). Use `/tp apocrypha`, `/tp forgotten vale` or `/tp solitude arena floor` for the Black Book starting point, the Vale or the fighting floor respectively; `/tp <person> <place>` sends somebody there or back out (#9767) |
| `/give <item> [count]` | Puts it in your pack. Any named item in the load order, gold included, or a form id: `/give iron ore 5`, `/give 12eb7:Skyrim.esm`. Up to 100,000 |
| `/spawn <creature> [count] [keep]` | Puts it a few steps in front of you, several spread round you. Any named actor, or a form id: `/spawn troll`, `/spawn skeleton 3`, `/spawn 23aba`. Up to 40. It is temporary unless the line ends in `keep`: when it dies its body lies the usual time and then it is gone, and a restart takes it too. `/spawn troll keep` stays (#2623) |
| `/where` | Your cell, position and facing, for a bug report or a new place. Refused to anybody who is not a tester (#1633) |
| `/tpto <person>` | Teleports your own living character to an unambiguous online person, by name, prefix, profile or character id. Playtesters may use it on Dev and Main; frozen, cuffed and locked-jail movement is refused. It never moves the other person |

The count is the last word, and only when it is a number with a name in front of it.

## Restore vitals for testing

| Command | Who | What it does |
| --- | --- | --- |
| `/heal` | Playtesters, staff and admins, on Dev and Main | Restores your current health, magicka and stamina, stands you up if you are down, and clears your wounds and diseases |
| `/heal for <person>` | Admins for another character; the self-only permission still permits your own named character | The same for the named online character |

Healing stands somebody down back up and clears every cut, bite, burn and break, a crooked heal, every disease and a hangover (#7705). It does not undo death, change progression, repair equipment or remove an agreed loss (a hand, an eye, a scar). It uses the current character's actual vitals and records a successful change. An invalid command or a refused write never reports a successful heal.

## At somebody else

Staff. With no person named, `/give`, `/spawn` and `/tp` are the ones for yourself, above.

| Command | What it does |
| --- | --- |
| `/give <person> <item> [count]` | Puts it in their pack |
| `/spawn <creature> [count] on <person> [keep]`, `/spawnat <person> <creature> [count] [keep]` | Puts it beside them, temporary unless the line ends in `keep`, as above |
| `/to <place or person>` | Moves you to a named place or an online character |
| `/to <person> <place, person or here>` | Sends an online character to a named place, another online character, or your current location |
| `/tp <person> <place or person>` | Sends them to a place, or to somebody else |
| `/bring <person>` | Moves them to you |
| `/testroom`, `/testroom back` | Staff with movement permission on Dev only. Visit the test room and return to where you left. |
| `/goto <person>` | Moves you to them |

For example, `/to #123456789 Whiterun` sends that character to Whiterun, `/to #123456789 #234567890` moves the first character to the second, and `/to #234567890` moves you to the second character. Use the displayed number when a name matches more than one character. `/tp`, `/goto` and `/bring` still work as shown above.

Somebody frozen stays frozen where another staff member sends them. Their own teleport commands are refused until they are released.

## Inspect a character

| Command | Who | What it shows |
| --- | --- | --- |
| `/inspect` | Playtesters, staff and admins, on Dev or Main | Your character's name and form id, location, vitals, last recorded needs, class, profession and ranks |
| `/inspect for <person>` | Playtesters for their own unambiguous character; admins for somebody else | The same report for the selected character, using a name, unique name prefix, form id or profile number |

The report reads gameplay state without advancing needs or migrating a character. Positions and percentages are rounded to one decimal place. Missing or invalid values say unavailable, including god mode when the engine does not expose its flag. Private account and Discord data are excluded. Each report uses several short chat lines, so all ranks fit.

## Claims

Staff, on a proven connection with a join pass (#7471).

| Command | What it does |
| --- | --- |
| `/unclaim <person>` | Says what that character holds: their buildings, their farm and their storage |
| `/unclaim <person> property`, `farm`, `storage` or `all` | Ends that part of it, from anywhere, the way they would give it up in the Esc menu. A building's doors unlock and what is inside stays, and rent they owed stays owed; a farm's ground is anybody's to claim; storage opens for anybody, with what is in it left in it. They are told when they are in the world, and each claim ended is a line in the staff log |

A profile number reaches somebody who is not in the world. Evict on
Doors and rent, under Staff in the Esc menu, ends the claim on a building too.

## Spawned creatures

Staff.

| Command | What it does |
| --- | --- |
| `/despawn` | Takes the creature a spawn command made that is nearest you, within about 20 m in your cell, out of the world for good, kept or not, alive or dead. Never a creature or person the world put there (#2623) |

## Scene tools

These scene tools work for Playtesters on Dev and Main. Modes end when the
session loses its current pass or role, or the actor's authority changes.
They accept no other person's name. [Staff scene tools](../systems/staff-tools.md)
describes their native dependency, lifecycle and game acceptance checks.

| Command | What it does |
| --- | --- |
| `/fly [on\|off]` | Toggles collision-free flight for yourself. Frozen, cuffed or locked-jail movement remains refused |
| `/phase` | Moves you 256 units forward in the same cell, unless frozen, cuffed or held in a locked jail |
| `/godmode [on\|off]` | Toggles flight, damage protection, lethal validated attacks and paused hunger, thirst, Rest and temperature. Existing needs values resume on exit; dead characters cannot enable it |
| `/godmode speed on\|off` | Toggles the optional 50-point movement speed bonus while god mode is active. Restraints end the boost |
| `/invisible [on\|off]` | Hides or shows your body, nearby name tags and party markers. While hidden you appear away on Friends and Party. Staff with access to the staff roster can still see you there. NPC perception stays as it was |
| `/cleareffects` | Clears your alcohol and drug effects, pending crashes, hangover and withdrawal. Existing injuries, disease and unrelated magic remain |

The cleanup command requires the Admin role.

| Command | What it does |
| --- | --- |
| `/killall` (admin only) | Ends up to 40 ordinary hostile encounters or hostile staff spawns within about 20 m in the same cell. Excludes people and protected, essential, unique, town or unreadable actors. Reports counts and logs target IDs for staff. |

## Buildings, stalls and carts

A steward runs `/evict`, `/rent` and `/stall end` in their own hold only; staff run them at any building or stall. The cart stops and roads are staff's alone. The panels send these lines rather than anybody typing them; [docs/systems/commands.md](../systems/commands.md) names each button.

| Command | What it does |
| --- | --- |
| `/evict`, `/rent <gold>`, `/rent -`, `/rent paid <profile> <gold>` | Ends the claim on the door opened in the last minute, sets its rent, takes the rent off, or marks rent paid, at any building. Logged for staff (#2551). Evict, Set rent, No rent and Rent paid on Doors and rent, under Staff in the Esc menu, send them with the building picked |
| `/board reopen <hold> <n> <at>` | Puts a bounty somebody has taken back up on a notice board, at the board. A Guard or Steward of the hold can too. Put it back up, under Taken bounties on the board, sends it (#9817) |
| `/furniture` and its presses | Arranges the furniture in a held building somebody else holds, from inside it, and picks up anybody's bedroll left out of doors. X in the inventory opens the panel, and its buttons send the rest. Each change is proved and logged (#2679) |
| `/stall end` | Ends somebody's keeping of a market stall, logged. End this claim on the stall's panel sends it (#3160) |
| `/cart staff`, `/cart draft`, `/cart confirm <base>`, `/cart add <stop>`, `/cart bring <cart>` | The cart stops and roads: opens them, drafts and confirms a change, puts a new cart at a stop, and brings in a cart on the road. Cart stops and roads, on Routes and roads under Staff in the Esc menu, sends them (#3158) |
| `/ship staff`, `/ship draft`, `/ship confirm <base>`, `/ship add <port>`, `/ship move <ship> <port>`, `/ship settle <ship> <piece> have\|back` | The ports and routes of the trade ships: opens them, drafts and confirms a change, puts a new hold at a port, and moves a ship to another port (one at sea is sent there instead, its cargo and time to arrive kept), so a port with a ship at it can be removed. A piece a server stop or a failed write left being handed out keeps its ship from sailing; it is listed under Being handed out, and staff look in the person's pack, then press They have it or Put it back aboard. Ports and routes, on Routes and roads under Staff in the Esc menu, sends them (#2700, #4686, #4885) |

## Built dungeons

Anybody builds their own dungeons on the dungeon panel, which typed `/dungeons` opens (the Server Mechanics package, 14 Dec 2026). Staff may also go straight to one, and admins see and change everybody's. The panel sends these lines rather than anybody typing them; [docs/systems/commands.md](../systems/commands.md) names each button.

| Command | What it does |
| --- | --- |
| `/dungeons teleport <id>` | Staff: goes to a dungeon's first enemy point. Go there on the panel sends it |
| `/dungeons recover <id> <revision> yes` | Admins: backs up a failed run whole in the server's private folder, closes it with no reward and turns the dungeon off, with everybody out of it. Back up and close the failed run on the panel sends it |
| `/dungeons bulk <search> <setting>=<value> ...`, `/dungeons scan` | Admins: sets the tier, multipliers, loot tiers or on and off for every dungeon the search finds, for their next run; drafts every interior the dungeon loot gives a tier. Set them and Draft the dungeon places on the panel send them |
| `/dungeons themesave`, `/dungeons themedelete`, `/dungeons tiersave` | Admins: the themes (which creatures a dungeon draws from) and the loot tiers (what its chests and barrels roll). The Themes and Loot tiers parts of the panel send them |

## The world and the company

Two pages under Staff in the Esc menu, War stage and Trading company, are for the world's stage in the Thalmor war (#513), and the Trading Company's terms (#512, #2695). On each, one press proposes and another confirms or drops what is waiting, and nothing moves by itself. Every press is in the staff log, and a confirm made against something that changed since the proposal is refused. The pages send these lines rather than anybody typing them.

| Command | What it does |
| --- | --- |
| `/world propose <stage>`, `/world confirm <stage> <when>`, `/world drop <when>` | Proposes moving the whole province to another war stage, confirms the move, or drops it |
| `/companyterms propose <terms>`, `/companyterms confirm <when>`, `/companyterms drop <when>` | Proposes a change to the company's terms, confirms it, or drops it |

## Fishing spots

Staff. Typed in chat.

| Command | What it does |
| --- | --- |
| `/fishingspot add <name>`, `/fishingspot remove <name>`, `/fishingspot list` | Stands a set of fishing supplies where you are and names it, takes one away, or lists them. Only a Fisher can fish there |

## Test progression

`/rankup`, `/setclass` and `/setprofession` change ranks, a class or a profession through the same rules play uses. Playtesters use them on themselves on Dev and Main; admins add `for <person>`. Examples are on [Testing progression](../systems/testing-progression.md).

## Groups and hold offices

Nothing is typed. Both are in the Esc menu, under Staff.

| Sent by | What it does |
| --- | --- |
| `/group-v1` | Groups: every business and faction, with their own pages. [Factions](../systems/factions.md) says what each page does. |
| `/office` | Courts, under Staff in the Esc menu: names or removes a hold's Court, Steward and Guards. [Offices](../systems/offices.md) says who holds each. |

## Guild work

Staff. Typed in chat.

| Command | What it does |
| --- | --- |
| `/book reward <good>`, `/book reward <good> <gold>`, `/book reward <good> start` | Reads, sets or puts back on its starting price what a good pays each in guild commissions (#6180). Name the good as the panel does, or by its record: `/book reward fur boots 12`, `/book reward 86983:Skyrim.esm 9`. Work already taken keeps the pay it was taken at. A hold's submitted price list still sets only what its traders buy and sell |
| `/questsettings leave <seconds>`, `/questsettings pay <quest-id> <gold> <new or live>` | Sets the wait after leaving guild work and the reward for a kill job; the Quests page of the Esc menu has both. `new` preserves existing terms; `live` changes current and future agreements within their reward caps. |
| `/event-v1` | Staff approve, start, change and cancel [events](../systems/events.md), put on their own, and give the reward to who came, from the Events page. Sent by the panel, never typed. |

## Watching, and the staff pages

Staff.

| Command | What it does |
| --- | --- |
| `/spectate #<character number>` | Watches a character from their own view, with your microphone and chat shut until you press Stop spectating or close the menu. Also a button on Staff, People, Online |
| `/staffpage` | How the pages under Staff, People, and World, Notice boards, ask the server for what they show and make their changes. Sent by those pages, never typed |

## Crafting

Staff.

| Command | What it does |
| --- | --- |
| `/craftstaff pick`, `raise`, `recipe`, `recipes`, `give` | Behind Staff, People, Progression and Give back on the Esc menu (#3167): raises one of somebody's ranks one step, checks why an owned recipe or kept smelt is stuck for them (unowned recipes are outside the check), and gives back an item with a count and a reason. Never on yourself for `raise` and `give`. Over the limit (1,000 gold, which the Council changes on Give back) a gift waits for a yes from the Council. Sent by the pages' buttons, never typed |

## Somebody down

Staff.

| Command | What it does |
| --- | --- |
| `/downstaff up`, `wake`, `hold`, `run`, `minutes` | Who is down, under Staff in the Esc menu (#6409): everybody down in the world, where, the time left and who put them down. Stand up, Wake now (asked twice), Hold the clock while the question is asked and Let the clock run, never on your own down; and on Death, under Rules, the downed clock, up to 30 minutes, for the next person to go down, kept by the server with no release. Staff in the world are told when a person puts somebody down. Sent by the card's buttons, never typed |
| `/menustaff view`, `save`, `reset` | The XP and Needs tabs of the Esc menu and Council-only Server health: how fast each class and profession ranks, the work each rank needs, study, how fast rest runs down, what work costs in rest and how much each place gives back. Save asks the server to keep what was typed; a page drawn before somebody else's save is refused, and Draw again shows the newer numbers. Each save is in the staff log. Sent by the tab's buttons, never typed |
| `/staffguild <action>` | What the Merchant's Guild page of the Esc menu (Staff, Economy) sends: the guild traders' purses, wares and prices, and what guild work pays. Use the page. |
| `/staffquests <action>` | What the Quests page of the Esc menu (Staff, Content) sends: the guild quests, and the editor for the ones staff write. Use the page. |
| `/staffworld <tab> <action>` | What the pages under Staff, World in the Esc menu send. Time and weather sets how fast the day goes, the time, the season, how cold winter is and the sky over each hold. Spawns sets how many stand in each place and when they are back. Announcements says one thing on Main, on Dev, in Discord and on a banner, now or at a time. Dungeons lists the dungeons people walk into, with how each stands and who is inside; staff go to the door of one, and an admin opens or closes one or all of them, or shuts one or all of them down until staff open them. |

## Keeping order

Staff.

| Command | What it does |
| --- | --- |
| `/warn <person> <why>` | Tells them that staff have warned them, why, and that the next step is being removed from the world |
| `/freeze <person> [why]` | Holds them where they stand, across reconnects, reloads and server restarts |
| `/unfreeze <person>` | Lets them go |
| `/silence <person> [length] [why]` | Stops their voice, what they type, the words above their head and the speaking mark. Takes minutes or the same length forms as `/ban`, such as `30m`, `2h` or `1d`, capped at one day. Defaults to 30 minutes when no length is given; invalid or permanent lengths are refused. Their name stays |
| `/unsilence <person>` | Lets them speak again |
| `/kick <person> [why]` | Tells them, then ends their session four seconds later |
| `/watchtrade <person>` | Admins, or a role given Trade log: opens the trade they are in, to read only, and follows it until it ends or you press Close. The two are not told. Each watch is on the staff record with both names (Patrick, 21 Dec) |

A freeze and a silence are on the person, not only the character staff named (#4640). A silence covers every character of their account on this server. While one of their characters is frozen, any other character of theirs that comes into the world has its session ended with a line telling them to come back on the frozen one and wait. `/unfreeze` or `/unsilence` on any of their characters lifts it, and nobody can lift one on themselves from another of their own characters. Freezes and timed silences are saved before a command reports success. A restart does not renew a silence: its original deadline still applies. A profile number works for `/unfreeze` and `/unsilence` while that person is offline; you cannot release your own restraint.

Moving a frozen character with `/bring` or `/tp` saves the new frozen position. If a move or its save cannot be confirmed, staff are told it may already have happened. Only that character's session is ended and its next login is refused until staff repair the storage problem and explicitly `/unfreeze <profile>`. The server does not retry the move or return them to the old position.

The private `staff-restraints.json` is the control authority. An unreadable or invalid book refuses new logins and restraint changes; a reload keeps the last validated controls for people already online. Repair that book rather than replacing it with an empty file. Normal character resets keep profile controls. Person deletion removes the target's active controls; a world wipe clears frozen positions and banishments while retaining timed silences. Opaque wipe receipts stay in the same book to prevent an unacknowledged old wipe from clearing a newer freeze. Historical moderation records are unchanged.

## Rename a character

Admins only, including when renaming yourself. Playtesters and staff without the admin role cannot use either form.

| Command | What it does |
| --- | --- |
| `/rename self <new name>` | Renames your current saved character |
| `/rename <person> <new name>` | Renames another character who is in the world; names, unique name prefixes, form ids and profile numbers work |

Names use 1 to 60 characters: Unicode letters and numbers, spaces, apostrophes, hyphens or periods, with at least one letter or number. Accents are normalized to NFC, outer spaces are trimmed and repeated spaces become one. Controls, invisible direction marks and markup are refused. Existing duplicate names remain allowed; use the character's form id or profile number when a name is ambiguous. The character, account and profile stay the same, the new name survives reconnecting, and the staff record keeps the old and new names.

What the character holds now takes the new name at once: its house and storage claims (the door line), its farm, an office, a seat or Thaneship at court, its place in the College or a group, the events it hosts or joined, its row on the embassy rolls, and its place on the list of who may arrange a room's furniture and on a bedroll it laid on the road. What was written at the time keeps the name it was written under: a signed contract, a notice board post, a letter, the drop box and the staff record. If one of those could not be written, you are told which, and it still says the old name; tell the dev channel.

## Bans, PKs and notes

Staff, apart from `/unpk`. These are kept on the site, on the staff pages at https://thornswood.net/hub, and a ban ends the session at once. A ban lifted there stops counting in the game once the door has fetched and read a newer ban list.

| Command | What it does |
| --- | --- |
| `/ban <person> <how long> <why>` | Bans this character. How long is `30m`, `2h`, `3d`, `1w`, a number of minutes, or `forever`: `/ban Aela 3d spamming the market`. Their other characters can still play |
| `/unban <person>` | Lifts the ban on this character |
| `/banaccount <person> <how long> <why>` | Bans the whole Discord account: every character on it, and any new one |
| `/unbanaccount <person>` | Lifts the ban on the account |
| `/pk <person> <why>` | The character dies for good. Its owner can play it only in the Soul Cairn, where it is taken at once if it is in the world; the account can make a new one, and nobody but you and its owner is told. What it carried stays where it fell, and its home, storage and farm are free for anybody at once |
| `/unpk <person or character> <why>` | Admins only. Undoes a PK made by mistake: a profile number, the start of the dead character's name, or its owner. It comes back into a free slot on the account, and back from the Soul Cairn to where it was taken from, with what is still in its knapsack and every claim nobody else has made since; with no slot free, the site says so and nothing changes. The PK stays on the record with your reason |
| `/banish <person> <realm> <how long> <why>` | Holds this character in the Misty Grove or Pelagius' Mind, on the real clock and with `/ban`'s lengths: `/banish Aela misty grove 3d spamming the market`. Dying and `/stuck` leave them there, the way out does not open for them, and nobody can move them out. Their other characters can still play. When it ends they go back to where they were taken from. The reason goes on their record |
| `/unbanish <person>` | Ends it now; somebody who has left is taken back when that character next joins |
| `/note <person> <text>` | Keeps a note against them, for staff to read on the site |

A banishment is saved before the command reports success and holds across logging out, reloads and server restarts; for somebody who has left, it starts counting at once and they are taken there when they next join. `/banish` again on the same person sets a new realm, length and reason. Somebody frozen has to be let go first, and a character dead for good stays in the Soul Cairn.

When several bans apply, the message uses an account ban first. Among bans of the same kind, it uses the longest one, with forever lasting longest.

## Wounds for a scene

Staff. For a Gamemaster's scene, or an agreed loss the person said yes to out of character. [docs/systems/injury.md](../systems/injury.md) says what each one does.

| Command | What it does |
| --- | --- |
| `/hurt <person>` | What they have now |
| `/hurt <person> cut`, `bite`, `break arm`, `break leg` | A wound |
| `/hurt <person> chill`, `food`, `fouled`, `fever`, `bitesick` | A disease, caught now with no roll |
| `/hurt <person> plague` | The plague at its first stage, while a world event spreads one |
| `/hurt <person> agreed hand`, `eye`, `scar <what people are told>` | An agreed loss |
| `/hurt <person> unagree hand`, `eye`, `scar` | Takes back an agreed loss written down by mistake |
| `/hurt <person> clear` | Every wound and disease, but not an agreed loss |

## The embassy and remnant rolls

Admins only.

| Command | What it does |
| --- | --- |
| `/embassy` | The roll, how many are on it, and which building it is |
| `/embassy add <person>`, `/embassy add <person> armed` | Onto the roll, marked armed or not. 20 at most, 6 of them armed |
| `/embassy arm <person>`, `/embassy disarm <person>` | Marks them armed, or not |
| `/embassy remove <person>` | Off the roll |
| `/remnant`, `/remnant add <person>`, `/remnant remove <person>` | The Thalmor remnant roll, once an application is accepted |

## From the site's Live page

Staff can do some of these without being in the game, on the Live page of the staff hub at https://thornswood.net/hub: pick somebody in the world with Act in their row, pick what to do, and send it. The game server does it within a few seconds with the same code as the command, tells the person the same words, writes the same line in the staff log, and the page shows whether it was done or why not.

| On the page | The same as | Who |
| --- | --- | --- |
| Warn, Kick, Silence, Lift a silence, Message | `/warn`, `/kick`, `/silence`, `/unsilence`, and a private line | Staff |
| Give | `/give <person> <item> [count]`: an item by the names `/give` knows or a form id, 1 to 100000 | Staff |
| Teleport | `/tp <person> <place or person>`: a town, a stop or a building by the names `/tp` knows, such as `whiterun`, `bannered` or `hall of valor`, or another person in the world | Staff |
| Freeze, Unfreeze | `/freeze` and `/unfreeze` | Staff |
| Heal | `/heal for <person>`: full health, magicka and stamina, up from down, wounds and diseases cleared | Admins |

The game server checks each one again: the rank the site read from Discord and the rank its own list gives your Discord account must both allow it, the person must still be in the world (an unfreeze also reaches somebody who has left), and a character on your own account is refused. When a name matches several things, the page shows the same "Which one" answer the command gives.

## Restarts

The Council can request a Dev restart from Staff, World, Announcements when the box capability is current. The box receives a reason and countdown, and confirms the actual restart and health check in its receipt. `/restart` and `/shutdown` remain unavailable from chat. A developer counts the server down from a machine the VPS knows, with `scripts\vps\Request-Restart.ps1` (the list under [After a pull request is merged](after-a-merge.md)).

## In Discord

| Command | Who | What it does |
| --- | --- | --- |
| `/close [why]` | Staff (`STAFF_ROLES`, by ID or name), or a role ID in `UPPER_STAFF_ROLES` for a Faction Leader ticket. Manage Threads alone does not qualify | Archives and locks the ticket from inside its own thread |
| `/test-task title body [tag]` | Owner, Dev and Lead Gamemaster (`TEST_TASK_ROLES`) | Posts one thread: tagged Main (the default) in the #test-tasks forum, for testers on main, or tagged Dev in the staff-only #dev-test-tasks, for something someone on dev has to measure (Patrick, 12 Oct). The Live smoke checklist and `/live-smoke` were taken out on 11 October |
