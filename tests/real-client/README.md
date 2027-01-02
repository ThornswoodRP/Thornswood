# The real game run

## What it is

A run of the real launcher and the real game on One, walked through a list of
steps by `game\plugins\thornswood-test.js` while
`scripts\dev\Run-RealClient.ps1` watches (#5197). It is for what only shows
in the real game: the choice page, the journal, the launcher's Play, the
menus, the load order. GitHub's runners have no graphics card or Skyrim, so
this is the in-game exception to keeping work off One.

Each `.json` here is one list. `dev-release.json` is the run after a dev
release: Play from the launcher, the scroll and the choice page, creation
when the character is new, the world, our journal, the inventory and the
game's menu, with a screenshot of each.

The run plays its own character: the slot named Adventurer, the name
creation gives it. It picks that slot by its name, never the slot the page
picks by itself, which is the last played: on 26 Nov a run that took the
page's pick joined as a person's own character. With no slot of that name the
run stops at the choice page and says so.

Creation comes only for a character the server has not got. The launcher
keeps one list of characters for both servers, so a character made on main
reads "not on this server" on dev, and playing it makes a new one there. The
race menu then opens in the creation cellar. The run presses R, the menu's Done,
answers its question with Enter, accepts the name with Enter (the name box is
inside the race menu and says no menu of its own). For a character the server
has, the race menu never opens, and those steps are skipped. Then a character
still in the creation cellar, new or made by an earlier run that stopped
there, goes through creation the way a person does: profession and class left
for later, the skill points placed, Go to the doors on Review, a face step that
stands it inside the cellar before the Whiterun door, E to open the door, and
Confirm on the question the door brings back. Then it waits for the trip to
the town. The page's
`thornswoodSkills.isCreating()` says which: a character the server has
already placed answers `placed`, and the shot and the trip are skipped.

## On your machine

On a PC with a Dev install of its own whose Profile holds `dev-allowed.txt`, the launcher
and the game closed, and the PC signed in and not on the lock screen (the
game reads keys only while its window is in front, and behind the lock
screen no window is, so a locked PC stops the run before the launcher
starts), from the repository folder:

```
pwsh scripts\dev\Run-RealClient.ps1 -Root <Dev install>
```

It writes `temp\real-client\<run>\`: `summary.md`, `run.log`, the plugin's
`results.jsonl`, the launcher's log for the run, a `.png` for each
screenshot, and under `game\` the game's own logs that the run's game wrote
(`skyrim-platform.log` with the engine's Trace lines, and the plugins' own
`thornswood-*.log`), which the next game start writes over. `-Root` must name a
Dev install of its own, outside Main's folder and outside the launcher's
shared home, `%LOCALAPPDATA%\Thornswood`. It holds its own `Launcher` (with
`install-root.txt` in it pointing back to that folder), `Game`, `Profile` and
`Mods`. `-Steps` names another list, and `-Publish` puts
the run on a draft Release of its own, `real-client-<run>`, named for the Dev
build it ran and made at that build's commit. It writes nothing on the Dev
Deployment, whose statuses only the box writes and every reader takes as the
box's (#9864). A build's own Release cannot take it,
because Releases here are immutable once published. A draft makes no tag and
only the team sees it, and the ten newest runs are kept. It ends 0 only when every step passed.

A game that has not taken the run file `-StallMinutes` (3) after it came up
is stuck before its steps (#8888: on 13 Dec its main thread waited before
the data load for four minutes, and its logs could not say on what). The run
then looks at it from outside before closing it: every thread's call stack
and Windows' wait chain go into `game-stacks.txt` with the run, main thread
first, and a dump of its stacks, threads and handles goes beside the run
folder, `temp\real-client\<run>-dump\`, which stays on the PC. The result
is `stalled`.

The game runs the build's own plugin. The launcher keeps its build's
`Data\Platform` files and puts them back before every Play, so a copy laid
in by hand never reaches the game (26 Nov: such a copy was put back, and the
run read the older plugin's miss as a failure of its steps). When the game's
plugin is not this checkout's, the run says so in `run.log` and its result,
with the build in place: run from that build's commit, whose steps are the
ones its plugin knows.

The run never changes an install's channel and never installs mods. It needs
the Dev launcher and the mods the launcher's Mod Organizer 2 path put in,
finished. The launcher's build, the collection revision and the modlist must
be the ones of the Dev Deployment the run is for, before the launcher starts
and again right before Play; otherwise the run stops and says which differs.
It never uses Main's install or Vortex's mods instead (#9863).

A Play the launcher could not start leaves it open with no game. The run
reads launcher.log from where it began, stops at the launcher's own "Failed
to start" line with its reason, and closes the launcher it started, instead of
waiting the whole `-Minutes` for a game that is not coming (26 Nov).

At the end the run closes the game, waits for the launcher's "Game closed
after" line, which it writes once it has put Windows' Skyrim folders back,
and then closes the launcher's window as a person does. A launcher ended by
force puts nothing back. If either folder still points at the build after
the run, the run fails and names it.

## Making the Dev install

Once per PC, with the launcher and the game closed. It needs Steam's Skyrim
Special Edition. On One each of these steps is done only on Patrick's yes for
it.

1. From the repository folder, name a folder that is not there yet, on the
   drive Steam keeps Skyrim on:

   ```
   pwsh scripts\dev\New-RealClientInstall.ps1 -Root <Dev install>
   ```

   It says how much room the whole install needs and what is free, and stops
   with nothing written when that is too little. The figure is read from the
   release: 29.2 GiB for build 1.3.312. It counts every mod archive as a copy
   and the 6 GiB the launcher asks for, so with the archives already on that
   drive, which are linked, it comes out lower. It refuses Main's folder, the
   launcher's shared home and any folder already there. It starts nothing.
2. Start `<Dev install>\Launcher\current\Thornswood.exe`. Accept the terms and
   connect Discord with an account that is on the dev list, which is what puts
   `dev-allowed.txt` in its Profile.
3. On Diagnostics, on the Mod Organizer 2 card, press Continue install. It
   links the archives Vortex has downloaded. One it finds in the Downloads
   folder is moved out of there. For one that is on neither it opens the Nexus
   page, where somebody presses Manual Download.
4. Press the Play button, which says MAKE THORNSWOOD'S OWN FOLDER. The
   launcher makes `Game` out of Steam's copy and these mods, starts again and
   runs Fix.
   Downgrade comes first when Steam's Skyrim is not 1.6.1170.
5. Close the launcher. A run with `-Root <Dev install>` now says what is still
   missing, if anything.

Until step 3 is whole the launcher makes no game folder: the empty `Mods\mods`
the script leaves tells it the mods come from there and not from Vortex, whose
mods are Main's.

A new Dev release needs step 2 again when it ships a new launcher, and
step 3 when its collection revision is new.

The server and launcher can have different build numbers. For example,
Dev 1.3.361 kept the launcher from 1.3.360. Keep the run pointed at the
Dev Deployment for 1.3.361. The installer and runner check the signed
records back to the first full Dev package on that build's line. Every
launcher file, the launcher source version, `game.zip`, the collection
revision and the modlist must match. The scripts also compare the two
`game-files.json` lists, including locked and removed files, after checking
each list's hash and setting aside its commit stamp. Both scripts refuse a broken record or a different
package. The launcher and its cached package keep their original version.
The modlist, test steps and results belong to the requested Dev build.

To take the install away, close its launcher and delete the folder. Do not use
Uninstall in it: that leaves `Mods`, the mods and their archives, behind
(#11035). A launcher from before #10719 also takes Main's launcher's uninstall
entry out of Windows.

## Only when asked

On One, `pwsh scripts\dev\Watch-RealClient.ps1 -Now -Root <Dev install>`
starts a run, and only that does: the game starts on One only after Patrick's
tick for that run (his answer A on q-one-standing-rule, 21 Dec). `-Root`
names the Dev install, as above, and goes with the request when a task makes
the run. The run is made from the newest
successful Dev Deployment's own commit, when no launcher or game is open, the
PC is not on the lock screen and no run of its own is going; otherwise it says
which of these is not so and stops. From inside the Claude app, `-Now` makes a
task with no times of its own and starts it, because a run has to be outside
any app; the task runs the script from `worktrees\real-client-watcher`, put at
origin/main first, and is taken off when the run ends. Until 26 Dec that task
stayed on and looked every five minutes, opening a window each time (#10248).
To ask for a run, run
`pwsh scripts\dev\Watch-RealClient.ps1 -Now -Root <Dev install> -Steps tests\real-client\<file>.json`
from a worktree at origin/main and keep off the keyboard and mouse while it
runs. `temp\real-client\watch.log` says how it went.

## How a step is written

One object per step, in order. Each takes `timeout` in milliseconds (30000
when not given) and may carry `why`, which nothing reads. The run stops at the
first step that fails, after a screenshot named `fail-<step>`.

| Step | Passes when |
|---|---|
| `{"do":"page","js":"<expression>"}` | the expression, run in the game's page every half second, gives true, a number other than 0 or a word. It may click things on the way, as a person would. |
| `{"do":"wait","for":"world"}` | the character stands in a cell with no loading screen, main menu or Fader Menu up. The Fader Menu closes about 2 s after the loading screen does, and until then the world is not drawn (29 Nov, Dev: shots in that gap were black and the crosshair found nothing). The world is read on update, which does not run while a loading screen is up, so the wait takes it only from an update after the last of those menus opened or closed. The cell wait goes by the same. |
| `{"do":"wait","for":"menu","menu":"InventoryMenu","open":true}` | the menu is open, or the game said it opened since the step before this one began (`"open":false`: closed). A loading screen can open and close between two of the plugin's ticks, which do not come while it is up. |
| `{"do":"page",...,"skip":2,"skipIf":"placed"}` | as a page step, but when the page answers exactly the `skipIf` word the next 2 steps, which deal with what is not there, are skipped. |
| `{"do":"wait",...,"skip":8}` | any wait with `skip` passes too when what it waits for does not come in its time, and the next 8 steps, which deal with it, are skipped. For what comes only sometimes, like creation. |
| `{"do":"wait","for":"message","match":["thornswood-front","journal:opened"]}` | the page sent a message starting with those words since the step before this one started. |
| `{"do":"key","code":36}` | Windows accepted a scan-code down, a 120 ms hold and a separate up, with game-window focus checks before and after (J is 36, I 23, Tab 15, Escape 1). A missing window, refused focus or incomplete input fails the step with its reason. |
| `{"do":"shot","name":"journal-open"}` | the runner saved a screenshot of the game window. |
| `{"do":"face","what":"bed"}` | (or `"door"`, or `"vein"`, an ore seam) the character stands beside the nearest bed in its cell, turned to it and looking down at it, in first person, as somebody walks up to use one. The spots on the bed's four sides, 45 units clear of its bounds, are tried nearest first, and the first from which the crosshair lands on the bed is kept; the note names the side and every side that did not see it. A bed is what `thornswood-front.js` clears the owner of (its `isBedRef`). No bed in the cell, or none of its sides seeing it, fails the step. A door's spots are 90 units from its own spot instead, and where the character already stands is tried as well when that is within 180 units: a mine's door is about 1200 units across with its rock frame, and spots clear of that were all in the cliff. |
| `{"do":"equip","form":"0E3C16","give":"/give pickaxe","draw":true}` | the item is equipped from the pack, and drawn with `draw`. With none in the pack, `give` is said in chat once, so a run never piles up copies. |
| `{"do":"sheathe"}` | the weapon is put away. |
| `{"do":"unequip","form":"0E3C16"}` | the item is unequipped with the game's own unequip, so the game sends its unequip event, and the step passes once it is no longer equipped. |
| `{"do":"stacks","forms":["15493:Thornswood-Content.esp"],"label":"..."}` | the pack as the game holds it, for each form (`<id>:<plugin>`): how many are held, and each container entry's count with every extra list's Count and display name, written as a `{"t":"stacks",...}` line (#7169: whether keys and deeds of two properties are two lists or one). With `"add":[{"form":"15493:Thornswood-Content.esp","count":1,"name":"Deed to Test A"}]` the game is first given those items with `TESModPlatform.addItemEx`, as the client gives them, and the pack is read two updates later. |
| `{"do":"key","code":56,"hold":2000,"with":[17]}` | keys held together: `with` go down first and come up last, all held `hold` ms (Alt with W, a sprint). |
| `{"do":"watch","what":"jump","ms":1500,"label":"..."}` | a measurement from the start of the step before (its key) for `ms`: how far the character rose (`jump`, 20 units or more is a jump) or how many frames it was sprinting (`sprint`). It writes a `{"t":"watch",...}` line and passes either way. |
| `{"do":"wait","for":"cell","name":"Bannered Mare"}` | the character is in a cell whose name holds that; with `"in": false`, in one whose name does not. With `"skip"` it passes over the trip to a place the character is in already. |
| `{"do":"wait","for":"shut","menus":["InventoryMenu"]}` | none of those menus is open. |
| `{"do":"wait","for":"crosshair","what":"bed"}` | a bed is under the crosshair, so the game shows its prompt. |
| `{"do":"face","what":"vein","other":true}` | as a face step, passing over every reference an earlier face step stood before: a second crop or seam the first did not empty. |
| `{"do":"face","what":"forge"}` | as a face step, before the nearest furniture in the cell whose name holds "forge". |
| `{"do":"face","what":"board"}` | as a face step, before the nearest notice board within 4000 units: the server's own reference of the content plugin's board (`BOARD_BASE_DESC` in the gamemode), which stands in the open and may be in the cell beside the character's, so it is looked for around the character and not in its cell. |
| `{"do":"face","what":"driver","ref":"bbf6d:CFTO.esp"}` | the character stands 100 units out from the carriage or ferry driver whose placed reference that is, on the side it was on, turned to him and looking level. He is named by his reference because a driver stands outside, where the nearest person is as likely a guard. A driver not loaded near the character, or one `thornswood-front.js` does not take for a driver (its `isRideDriverRef`, the rule E on a driver goes by), fails the step. |
| `{"do":"wait","for":"crosshair","what":"driver"}` | a driver is under the crosshair. |
| `{"do":"face","what":"ref","ref":"a9d96:Skyrim.esm","out":250,"side":1}` | the character stands `out` units (250 when not given) from that placed reference along its own facing, in front (`side` 1) or behind (-1), turned to it and looking level. The reference may be anywhere in the character's world space, not only loaded: a persistent one such as a town's gate is in memory before its cell loads, and the move loads it (#7480). The turn waits until the character stands within 64 units of the spot, and the note says where it stands: on 6 Dec a move that needed a loading screen, with the turn asked in the same update, left the character where it was. A move that does not land by the step's `timeout` fails the step with where the character stands. One in another world space fails the step. |
| `{"do":"face","what":"ref","ref":"a17d2:Skyrim.esm","across":true,"out":100,"side":1}` | Stand on the reference's local X axis, to its right (`side` 1) or left (-1), and look at it. Windhelm's docks gate has its leaves along Y, so this puts the character in front of a leaf instead of against the jamb. |
| `{"do":"face","what":"ref","ref":"a9d96:Skyrim.esm","stay":true,"up":256}` | with `stay` the character does not move: it turns where it stands to look at that reference, `up` units above its spot (0 when not given), and the note says how far off it is and the heading and pitch it turned to. For a picture of something the character cannot be moved to (#7480). One in another world space fails the step. |
| `{"do":"refs","refs":["a9d96:Skyrim.esm"],"label":"..."}` | what the game holds for each reference, what the console's `getdisabled` and `getopenstate` would say, since the console is switched off on Thornswood: disabled, open state (0 none, 1 open, 2 opening, 3 closed, 4 closing), 3D loaded, deleted, locked, base, spot, angle, scale, cell and distance, with what is under the crosshair and where the character stands, written as a `{"t":"refs",...}` line. Read on the first update in the world; it passes either way, and a reference not in the load order is a row that says so. With `"nodes":["DoorLeft"]` each reference whose 3D is loaded also gets those nodes of its model, read with the game's NetImmerse: whether the node is there, its scale, and its spot in the world and in its parent. `helgen-gate.json` is the Helgen gates (#7480): it reads from where `/tp helgen keep` puts the character, since the gates' 3D is loaded there. |
| `{"do":"refs","refs":["bbf6a:CFTO.esp"],"near":96,"up":132}` | as a refs step, and each row also gets the actor nearest the reference's spot raised `up` units, within `near` units: its id (one from ff000000 up is a copy this game spawned, not a placed reference), base, spot, how far off that spot, and what the game says it is doing: sit state (0 not sitting, 2 wants to sit, 3 sitting, 4 wants to stand), the furniture it uses, its AI package, its linked reference and whether its AI is on. A reference that is an actor gets those of its own as well. `driver-seat.json` reads Bjorlam's seat this way (#8934). After its last reading it presses E on him, as test task #4581 does, and says whether Skyrim's own Dialogue Menu opened, which it should not, before the fare panel. |
| `{"do":"weather","form":"c8220:Skyrim.esm","label":"rain"}` | the game has that weather on: the step forces it on this machine with the game's own ForceActive, as the server's sky does, and it holds until the server sends the next sky. Without `form` it reads the weather on and passes. Either way it writes a `{"t":"weather",...}` line naming the weather on. `map-weather.json` opens the world map under a clear sky and under a rainstorm from one spot this way (#9497). `madena-facing.json` reads where Madena faces in the White Hall over a minute and a half (#9511). |
| `{"do":"face","what":"crop","forms":["bcf48:Skyrim.esm"]}` | as a face step, before the nearest placed reference within 4000 units of any of those bases, a crop plot (#7472). With `"other": true` it passes over a plot an earlier face step stood before. |
| `{"do":"watch","what":"activate","ms":2500,"form":"64b3f:Skyrim.esm","label":"..."}` | a measurement of the press since the step before (its key) on the plot the last crop face step stood before: whether this game sent the activation for it, whether the game holds it picked, what is under the crosshair, and how many of `form` are in the pack, written as a `{"t":"watch","what":"activate",...}` line. It passes either way, and fails only with no crop faced. |
| `{"do":"watch","what":"bones","race":"Falmer","from":"NPC Pelvis [Pelv]","nodes":["NPC LoinCloth_F_04"],"above":-10,"jump":15,"every":1000,"shots":3,"ms":60000}` | a measurement of the creatures of that race in the character's cell for `ms` (#8603, `falmer-skirts.json`): on every update each named node against the `from` node, how far above it (`up`), ahead of it (`fwd`) and to its right (`side`) in the creature's own heading. A node that rises above `above` or moves more than `jump` units in one update writes a `{"t":"bones-event",...}` line with the creature's animation state and the last animation events the game sent for it, and the first `shots` of those ask for a picture, two seconds apart. Each creature gets a `bones-sample` line every `every` ms and one `bones` line at the end with the lowest, highest and mean height of each node. It passes either way. An empty `race` reads every actor in the cell, and only the character's own cell is read: `driver-seat.json` stands inside Bjorlam's cell for it (#8934). |
| `{"do":"face","what":"actor","ref":"1aa62:Skyrim.esm","out":90,"up":90}` | (or `"name":"Werewolf"` for the nearest living actor in the character's cell whose name holds that, as a creature `/spawn` made is found) the character stands `out` units (90 when not given) from the actor on the side it is on, in first person, turned to it and looking at `up` units above its feet (90 when not given), as somebody squares up to strike it (#9552). The turn is taken once the move lands, at where the actor stands then. An actor not in the character's cell, or dead, fails the step. A hit watch after it reads this actor's health. |
| `{"do":"click","button":"left","hold":150}` | Windows accepted a mouse button down, held `hold` ms (150 when not given), and a separate up, with the same focus checks as a key: the left button swings a weapon, and held long enough draws a bow and looses it on the up. The runner presses only a click that is the run's own step, once. |
| `{"do":"point","el":"<expression>","side":"left"}` | the mouse is on that element of the page (the expression gives it), `inside` pixels (4 when not given) inside its `left`, `right`, `top` or `bottom` edge, or in its middle without `side`. The runner moves Windows' mouse, the page says where that brought it, and so on until it is there, 40 moves at most. A thin cross is then drawn where the next click will land, for a `shot` step: the arrow's tip has to be on it (#10431). Something lying over the element, or no such element, fails the step and is named. After a `click` step a page step of `window.__tsPoint.clicked()` says what the click landed on and how long until that was drawn, and does not pass when it missed. `menu-clicks.json` goes through the choice page and the Esc menu this way, and writes a `{"t":"point",...}` line for each. |
| `{"do":"watch","what":"hit","ms":2500,"label":"..."}` | a measurement from the start of the step before (its click) for `ms` (2000 when not given): every blow of the character's the game reported (what it struck, the weapon, the arrow, whether it was a power, sneak or bash attack and whether it was blocked), and the health of the actor the last actor face step stood before, as this game holds it, before the click and at the end, written as a `{"t":"watch","what":"hit",...}` line. It passes either way. `blows.json` is the run for #9552 and #8592; the server's side of each blow is its line in the server log at that time. |
| `{"do":"wait","for":"running","ms":10000}` | the game kept sending updates for that long with no gap of a second, so the world was not paused (a menu that should leave the world running, #6408). |
| `{"do":"wait","for":"time","ms":1500}` | that long has gone by. Only before a shot of something the game shows for a moment and gives no event for, like its message when a bed refuses. |
| `{"do":"racemenu","what":"all","last":{"race":"Nord","sex":1},"shots":["Orc"]}` | every row of every tab of the open creation menu, for every race it lists and both sexes, changed the character when it was moved (#9531, `creation-options.json`). The rows are read off the menu itself. A slider that counts through parts or colours is put on each of them, one that shapes the face on one value, and a row that takes a colour gets one. The character's look is read before and after each: what the game holds, and RaceMenu's own save, the only place its extra shapes are. It writes `race`, `tab` and `option` lines, takes a picture of every tab for the races in `shots` and one for the others, ends on `last` with everything as it was left, and fails naming each row that changed nothing. It stops before the half hour after which the server gives the face step up, naming what it did not reach. |
| `{"do":"racemenu","what":"name","name":"Menu Check"}` | the name box after Done is up and holds that name. |
| `{"do":"look","as":"made"}` | the character's look is read and kept under that name. |
| `{"do":"look","same":"made","label":"..."}` | the character looks as it did then; it fails naming each value that is not the same, and writes them all in a `{"t":"look",...}` line. |
| `{"do":"look","what":"others","name":"...","count":8,"every":4000,"load":true}` | `count` pictures, `every` ms apart, of the character beside itself as everybody else sees it (the client's own `show-me` setting draws the character's form a second time from what the server sends), with the game's idle camera going round the two. With `load` RaceMenu's save of the character's face is then put on the copy and the pictures are taken again. The setting and the camera are put back after. |
| `{"do":"look","what":"paints"}` | war paints the creation menu listed for the face, two of the race, one of the race with one everybody has, and as many as the menu lets on, are drawn on the character and then on the copy others see, two pictures each. A `{"t":"paints",...}` line is written before and after each, so a crash names the set that did it (#10411). Nothing is sent to the server, and the face's own tints go back on. |
| `{"do":"look","what":"people","name":"..."}` | with nobody else on, two people are put in front of the character as the server puts somebody there (a form each in the client's world model, and the near list), first as strangers, then one as a friend. Each must have their name over their head and their own number under it both times (#10240). It reads the texts the game draws, takes a picture of each, writes a `{"t":"people",...}` line, and takes the two away. Nothing is sent to the server. |
| `{"do":"end"}` | always; the runner closes the game. |

A list may say `"minutes"` beside its steps, how long the game may take over
them; the runner's own is 20.

Any step may carry `"task": <issue>`, the test task it checks. A failing
step of a task takes its `fail-<step>` screenshot and ends that task only:
the run goes on at the next task's first step. Each task gets one results
line, `{"t":"task","task":"6408","ok":true}`, or with `ok` false the step
and why, and the run ends failed naming every failed task.
A key step with `"ifMenu": [names]` is pressed only while one of those
menus is open, and passes without a press otherwise. Every task but the
first starts with Escape that way, a `shut` wait for the same menus and a
page step that shuts our journal, so a task that failed with a menu up
leaves the next one where it should start. The dev release run's steps
after the world are tasks too (the journal, #1016; the inn bed, #6712; the
inventory, #7008; the game's menu, #5197), so one part failing no longer
stops the rest from running.
`tests\real-client\test-tasks.json` is the list of test tasks one character
checks alone; run it with `-Steps tests\real-client\test-tasks.json`.
`tests\real-client\farming.json` is #7472's measurement: a Master Farmer
with a shovel brings in a standing crop of each kind near Whiterun, then
presses the emptied plot again to sow it, with a shot before and after
each press and a watch line saying whether the game sent the press.
A step with `"tidy": true` and no task puts back what the tasks made (the
journal tasks' scratch journals are thrown away), whether they passed or
not; it comes after every task, and if it fails the run ends there.
Its journal steps press the Journal page's buttons and write on its page from
a page step, as a person would, and leave the run's own journals apart from the character's by the
ids it had before the first one.

Sitting down and getting up are results lines of their own,
`{"t":"furniture","enter":true,"bed":true,"ref":"..."}`, the character's
only, so a run says whether it lay down in a bed (#6712). The list goes to
the Bannered Mare with `/tp bannered`, sent once from a page step, which the
run's account may run because it is on the dev list.

Last before the end, test task #4581 presses E on a carriage driver: `/tp
whiterun` to the start spot outside the gate, Bjorlam at the stables by his
reference, E, then the server's answer (`ride:wants`) and the panel
(`ride:opened`), its screenshot `ride-panel`, and Escape to close it. No ride
is taken and no fare paid. The task's results line says whether E on a driver
opens his stops, and the game's `thornswood-front.log` beside it has the
press's own lines ("carriage and ferry drivers: ...", "asked the server where
driver ... goes").

`tests\test-5197-real-client.js` runs the plugin against a fake game and
checks every list here only uses these steps.

The two inventory key steps set `inventoryTrace` to record whether Skyrim
reported the scripted keyboard down and up. The result records menu state
and whether the game named the Inventory action. The Windows input receipt
and the following inventory open or close check are reported separately.

For #6721, a traced key immediately followed by an open wait for
`InventoryMenu` or `ContainerMenu` also writes one `inventory-timing` line.
The clock starts at the request to Windows. Compare `inputMs` (Skyrim's
key down), `openMs` (the menu event), `visibleMs` (the first world update
where SkyUI reports a visible menu with positive opacity), `dataMs` (the
first such update with entries loaded) and `populatedMs` (the first with
a visible list and at least one item after filtering). These observations come
from the movie itself. They do not time the monitor or read the names or
contents of items. An unseen event stays `null`. An empty container can
quite properly have no populated time.

The inventory wait in `dev-release.json` allows up to seven seconds after
opening for a first item before requesting the picture. The next I still
has to close the pack. The observation ends on close, a load, a repeated
open, a failed step, the end of the run or after fifteen seconds. Check
`updates` and `longestGapMs` for a pause even if the menu opened. A gap
of a second or more merits checking against the other game logs.

For a character switch, compare a fresh character, the same character
reopened and another existing character selected after logout. Use only
the agreed test slots. To measure storage separately, face a known
stocked container and use these two steps in a local test list before
the picture and close. No item transfer is needed.

```json
[
  {"do":"key","code":18,"inventoryTrace":true},
  {"do":"wait","for":"menu","menu":"ContainerMenu","open":true,"observeItemsMs":7000,"timeout":15000}
]
```

`camera-smoke.json` is a separate opt-in, local-only observation for the high
view report (#6593). It is never part of the normal release run. Use matching
runner/plugin bytes and an authorized test character. Run-RealClient selects
Dev; this list adds no Main route or environment switch. It reuses the normal
release run's entry steps and selects its existing named test character,
Adventurer. Keep hands off the controls: after the in-world screenshot it
requests one wheel detent forward and one backward, with a half-second pause
between completed attempts. Each request must match its unused opted-in plan
step. It never forces a camera or moves the actor.

An opted-in timed wait or wheel step enables `camera-trace` result lines only
while that step is active. Limits are thirty seconds from the first trace,
eight wheel observations/requests and sixty-four receipts per run. Ordinary runs do not
read camera state. `-Publish` is refused for any list with a camera trace:
coordinates and screenshots remain local, with no GitHub upload. Do not attach
these local results to a public issue. The existing dev permission and
whose-game checks are preserved.

The start sample includes actor XYZ, scale, cell/world, camera mode, browser
focus, camera/looking controls, known menus and the last native owner target
XYZ with its timestamp age and epoch. It copies no profile, name or inventory
contents from the native diagnostic. Missing APIs or target data are `null`.
`actorTargetZ` is reported only when the target location matches the actual
world/cell; an old target is not a current walking destination. Read its age.

For #4642, `sample.fov` records the current `world` and `firstPerson` angles
and the two Display settings, `defaultWorld` and `defaultFirstPerson`, in
degrees. A missing or invalid read gives `null`. A change between samples
gets a `fov` line even if the camera mode stays the same. Ordinary samples
are 250 ms apart, so they can miss a shorter change.

With the slider at Default, record both original settings. Choose 90, then
check both views after a door, a menu, the map, a horse ride and a load.
Use separate runs for checks that span more than 30 seconds. Both defaults
should stay at 90 through the transitions. A temporary zoom can change a
live angle. Check the view after the zoom ends. Returning to Default should
restore each original setting, even if they differed.

A game mouse-wheel down records the preceding update sample, then the next
update and a sample at least 250ms later. `beforeSampleAgeMs` makes the timing
explicit: the first sample is not a synchronous pre-native-input measurement.
`sameOwnerEpoch` compares process-local diagnostic epochs/location; it is not
proof of persistent actor identity across client/controller recreation.
`actorDeltaXYZ` is reported only within the same world/cell. Multiple attempts
may overlap; their numbered receipts remain separate. A trace ending may
truncate a late wheel's settled receipt. No game button event means no claim
about whether a physical wheel was moved or swallowed before game input.

The explicit `{"do":"wheel","delta":120,"cameraTrace":true}` step (or
`delta:-120`) captures a before sample on update before asking Windows, then
records the next update after its acknowledgment and another at least 250ms
after the acknowledgment. These three `platform-request` receipts exist even
when no game wheel event arrives. The Windows helper sends one wheel-only
event after checking game focus, checks its insertion count and focus again,
and never retries. A rejected acknowledgment fails the step after the after
samples. An accepted acknowledgment passes delivery only; it does not prove
Skyrim read it or changed view. A focus race between checks and insertion
remains possible. Game wheel receipts and platform request receipts are
separate observations and may describe the same physical input.
`platformAckAt` is when the plugin consumed the runner's acknowledgment, not
the exact Windows insertion time. Sampling and runner polling add latency.

Stable actor XYZ while zoom changes the apparent height separates a view
problem from actual actor movement. Changed actor Z must be investigated as
movement. Camera mode alone cannot measure camera height: the pinned public
API offers a screen projection and camera-state enum, but no camera world
position getter, so camera XYZ/distance are explicitly unavailable. These
receipts do not prove a camera displacement or a correction. Pair them with
the local before/after screenshots and exact server/build/load route. A
separately authorized Main observation is still needed for a Main report.

The runner replies with the request number, `ok` and `note` in
`thornswood-test-ack.txt`. Use the runner and plugin from the same checkout:
the old runner's numeric reply cannot pass a key step. Accepted input alone
does not prove the game or browser handled the key; follow it with a menu,
message or page check for the expected result. The focus checks and
Windows input are separate calls, so a focus change between those calls
cannot be ruled out by a successful acknowledgement. When the game window is
not in front, the note names the process and the title of the window that is
(26 Nov: Windows refused the focus at step 20 and nothing said what had it).

Keys stay down for 120 ms, a short human press below the repeat delay.
The pinned engine sends its browser listener changes in current keyboard
state, while native menus read buffered events. Sending down and up together
could open a native menu while the browser missed the entire pulse. The
runner always attempts key-up in `finally`, including after a failed press,
hold or focus check; a failed release fails the step too. It never retries
key-down. Native browser key capture and the resulting panel state remain
the acceptance checks for browser delivery.

`code` is a non-extended set-1 make code from 1 through 127. Extended/E1 keys
are unsupported and fail before any input is sent.

PowerShell 7 must be available to run the harness regression test, including
its fake Windows focus and input cases; missing PowerShell fails the test.

## Windhelm from the docks

In `gates-9520-9523.json`, the Solitude and Windhelm checks run as separate
tasks. From the Grey Quarter, the Windhelm task uses E to leave for the docks,
then uses E on the other side of the gate to enter the city. Both trips must
load a new world. Check the arrival pictures on both sides. The final turn
towards the city gate also checks that the character is in Windhelm. The
last reference reading includes its market puddle and building.

The old check used a gate removed with Capital Windhelm Expansion. The
December crash (#8752) happened while the city loaded, during a puddle
projection against that expansion's market roof. Its gate and roof are
gone, so keep the route on the city and docks gates from Skyrim itself.

## A dance and a bedroll

`dance-bedroll.json` reads two tester reports in the game on Dev. Each is a
task of its own, so one failing does not stop the other. The dance (#9548)
puts the weapon away, turns to third person with F, opens the wheel with G and
clicks Dance in its list as a person does. The first clip lasts about six
seconds. Compare the pictures at 1 and 4 seconds with those at 8, 14 and
21 seconds. The character should keep dancing through the later pictures
without another click.

For the bedroll (#9514), the character goes to Iron-Breaker Mine in Dawnstar
with `/tp`, faces the bedroll and presses E to lie down and again to get up.
The furniture entries in `results.jsonl` record those two events. Check the
third-person pictures `bedroll-lying`, `bedroll-getting-up` and `bedroll-up-5s`
for the pose and open eyes. If the face is out of view, the pictures cannot
confirm whether the eyes opened.

## A punch at nothing

`punch-air.json` is the reading for #9506, where a punch at the air played
the sound of a punch landing. A run cannot record sound, so it reads what the
game does with each punch. It stands outside Whiterun's gate (`/tp whiterun`)
with nothing in the hands, raises the fists with R, and throws three punches
at the air and then two at the gate. Each punch is a click followed by a hit
watch, so `results.jsonl` says whether the game reported a blow for a fist
that met nothing, and against what. A reported blow on a miss would explain
the impact sound. If there is none, the sound comes from the swing itself,
which on the server's plugins is Immersive Sounds - Compendium's.

`functions-dump.json` makes the game's function dump for #9061. Once in the
world it holds 9, O and L together for a second, the keys the engine's dump
listens for, and waits fifteen seconds while the game stops to write it. On
a build whose engine carries skymp 515 that writes
`Data\Platform\Output\FunctionsDump.txt` in the install's game folder, and
`skyrim-platform.log` says how many classes and functions it wrote, or why
it wrote nothing. The run does not copy the dump: it is taken from the game
folder afterwards and read for anything private before it goes on the issue.

`serpents-bluff.json` is #8589, a gate in Serpent's Bluff Redoubt found shut.
It goes in by the redoubt's door and the dungeon panel at the first tier,
which is the place as Skyrim has it, with god mode on, since the tester was
downed by a Forsworn and the Hagraven inside. It reads both gates, the wall
button and the altar plate, presses E on the button that opens the small
gate (26401), then stands on the plate the server runs for gate d2815, and
after each reads that gate's open state and takes its picture.

`falmer-skirts.json` (#8603) also takes pictures of the spawned Falmer's
skirt standing and walking, before the fight watch, and in the fight after
it, so the cause can be named from what it looks like as well as from the
bone lines.

## A minute in an ordinary seat

`bench-seat.json` is a separate Dev acceptance fixture for #6621. It is not
added to the automatic release run. It uses the canonical choice/world
steps and inn trip, faces the closest free ordinary chair, bench or stool
in that room, presses E once, observes sitting for a full minute and then
uses one movement key to get up. Launch remains an explicitly coordinated
real-game operation; preparing this file does not run it.

## Blows that take no health

`blows.json` is the measurement for #9552 and #8592, blows on NPCs that take
no health. It is not added to any automatic run, and runs only on a tick on
the shared game card. It strikes with real mouse clicks: Jonna in Moorside
Inn (`/tp morthal inn`) with an Iron Sword and a Hunting Bow, then outside
Morthal a spawned Restless Draugr and a spawned werewolf with both, godmode
off and then on, `/heal` before each. Each blow is a click and a hit watch,
so `results.jsonl` holds what the game reported for it and the target's
health before and after; the Dev server log holds the server's line for the
same blow, by its time. Each target is a task, so one that cannot be reached
leaves the others.

## A count in the harder tiers

`tier-hits.json` is the measurement for #8615, how much health a plain iron
sword takes from a dungeon's enemies. It is not added to any automatic run,
and runs only on a tick on the shared game card. It goes to Silverdrift
Lair, picks tier 2 on the dungeon panel and goes in, then does the same for
tier 3, and in each strikes the nearest draugr four times and the boss four
times with real mouse clicks. God mode is on for the trip and off for every
blow, with `/heal` before each. The Dev server log holds the server's line
for each blow (`weapon hit`), by its time: on an enemy with no armour an
iron sword takes 5.6 to 5.8. It needs a build whose harder tiers have their
enemies (#10100). Tier 2 is the task for #8615 and tier 3 the one for
#10100, so one that cannot be reached leaves the other.

## What a blow does, by weapon

`combat-count.json` is the counted fight for #8650. It is not added to any
automatic run, and runs only on a tick on the shared game card. Outside
Morthal it spawns a Restless Draugr of its own for each of seven iron weapons
and a bow, and strikes it with real mouse clicks: two swings and a power
attack, god mode off and `/heal` before each, then one blow in god mode to
clear it away. Six swings follow as fast as the button goes, for how many the
server refuses as too fast. Last the character stands still for a draugr:
twelve seconds in no armour, twelve in iron armour, and nine blocking with a
shield. The numbers are in the Dev server log, one line a blow (`weapon hit`,
and `weapon hit refused as too fast`), by their time. The task names begin
with the issue and name the weapon, so one that fails leaves the others.

## Archers

`archers.json` is the check for #10192. It is not added to any automatic
run, and runs only on a tick on the shared game card. Outside Morthal it
spawns a bandit with a bow and a dagger, then a skeleton with only a bow.
The character stands 300 units off for sixteen seconds and right beside it
for twelve, and strikes neither. Both are expected to shoot from a distance;
up close the bandit takes its dagger and the skeleton goes on shooting. The
Dev server log has each arrow and blow that hits (`weapon hit`), by its time,
and the server's own line in thornswood.log counts the shots.

## A throne's camera

`throne-camera.json` is the one #7468 reading Patrick asked for (29 Nov,
6:57 PM MT). It is not added to any automatic run. It goes to the Palace of
the Kings in Windhelm and tests looking while on the throne, while standing,
and while on an ordinary chair. Each test takes paired screenshots around
one `{"do":"turn","delta":96,"cameraTrace":true}` step. The runner sends one
relative horizontal mouse event to the focused game. The trace records
Windows acceptance and whether Skyrim reported a matching mouse movement.
Compare room landmarks in each screenshot pair to see whether the camera
actually turned. The plan tests the view key separately on each seat. Its
trace stays local, so run it without `-Publish`.

`face` with `what: seat` and `ref: "<id>:<plugin>"` stands before that placed
reference, whatever its name: a jarl's throne is no chair, bench or stool.
It must be loaded in the character's cell and free; no other seat is looked
at.

`face` with `what: seat` reuses the bed tooling's bounds and side checks.
It requires a named FURN seat, excludes beds and occupied furniture, and
uses the pinned native `getWorkbenchType` value of zero to exclude crafting
benches. A missing API, no valid seat or lost world is a verification error.
`wait` with `for: furniture` and `enter: true` requires a new own event for
that exact target after the normal key request, plus native sitting state.
`wait` with `for: seated` requires a positive interval, the same event epoch
and native sitting throughout, with no unobserved gap longer than a second.
Entry and every hold sample require the exact native furniture reference.
A null or different reference is a verification error even if sit state
remains seated; this does not claim a transient null is a gameplay defect.
`enter: false` requires the intentional exit's event, native standing and
a cleared native furniture reference. The production controls fallback for
a flickering furniture reference is unchanged.

The run records its existing furniture lines and one bounded
`seated-observation` receipt with the target, elapsed time, sample count and
largest sample gap. Review `seat-entered` and `seat-after-minute` screenshots
for the original standing-on-collision symptom: events/state alone do not
prove the rendered pose. If the first-person view hides the body, visual
acceptance needs an appropriate view or another observer. This fixture does not claim Rest recovery. The next
phase needs a safe before/after Body Rest observation for the same character
and session over the existing ten-minute recovery acceptance interval; it
must not replace missing furniture events with a manufactured rest report.

## A picture of the launcher's Scan

A steps file with `"scanShot": true` beside its steps asks the runner for a
picture of the launcher's Diagnostics page after a Scan, before Play
(`news-pictures.json`, for the wipe news of 29 Nov). The runner presses
Diagnostics, then Scan, waits for the launcher's "Scan finished." line in
launcher.log, which it writes after painting the card, and saves
`launcher-scan.png`. Then it goes back to the Play page and presses Play.
When the picture cannot be taken the run says why and goes on to Play. The
page can show folder paths, which carry the PC's user name, so the picture is
read before it goes anywhere.

### Khajiit claws (#9496)

Use claw.json only with permission for a Dev run, on a saved Khajiit with
both hands empty and default bindings. Keep the ground ahead clear outside
Whiterun. Have an observer stand off to the side. Compare both views for
three swings per mouse button standing still, then three each with W held
from 300 ms before each press until release. In results.jsonl match each
claw row by step index to the click and following hit watch. Check Speed
for actual motion and IsBeastRace before and during the swing. Null means
the graph read threw. A false read can also mean a missing variable. Only
the observer and local view can confirm which clip actually played.
