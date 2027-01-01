# The in-game page and overlays

## What it is

What the game's browser shows: the page Skyrim Platform opens over the game
and the overlays drawn into it, plain JavaScript and HTML with nothing built.
`index.html` is the page. It is the front's own page, whose `build.js` comes
from `local\thornswood-front.zip`, plus `thornswood-bridge.js`, which supplies
what that page expects from a browser this one is not, and the character
choice at the main menu, `thornswood-select.js`, which draws itself before any
plugin runs. `thornswood-front.js` in `game\plugins` then fetches the
overlays into that one page:
- the chat (`thornswood-chat.js`, which holds the one socket to the voice service),
- the emote wheel (`thornswood-emotes.js`),
- voice (`thornswood-voice.js`),
- profession guides (generated as `thornswood-profession-guides.js`),
- what a character is, for the pages that show it (`thornswood-skills.js`),
- character creation, full screen, from the first time in until Confirm (`thornswood-creation.js`),
- who is on, the party, friends and requests, for the Esc menu's People pages (`thornswood-party.js`),
- the journals the server sent, for the Esc menu's Journal page (`thornswood-journal.js`),
- the notice board (`thornswood-board.js`),
- the trade panel (`thornswood-trade.js`),
- the guild trader and merchant panel (`thornswood-merchant.js`),
- the repair panel that a key in the inventory opens while a repair kit is carried (`thornswood-repair.js`),
- the wounds panel that a key in the inventory, or X on somebody hurt, opens (`thornswood-treat.js`),
- combat maneuvers (`thornswood-maneuvers.js`, #1386),
- carriage and ferry rides that E on a driver opens (`thornswood-ride.js`),
- the panel E on a door into a dungeon with a tier opens, Enter or Turn back (`thornswood-dungeon.js`, #8088),
- the list E on a dungeon container or body opens, Take, Take all or Close (`thornswood-loot.js`, #8989),
- built dungeons: the panel `/dungeons` opens, where anybody makes a dungeon, and the title shown on coming into one (`thornswood-dungeons.js`, the Server Mechanics package),
- the carcass panel a Hunter's E on an animal body opens, Field dress, Skin, Harvest and Butcher (`thornswood-carcass.js`, #9215),
- fishing: E on a set of fishing supplies casts a line, then the catch game and what came of it (`thornswood-fishing.js`, the Server Mechanics package),
- the panel E on a stray in a dungeon den, or on your own pet, opens: Tame, Stay here, Follow me, Let it go (`thornswood-pet.js`, #8109),
- the board in a group's hall, which E opens for anybody (`thornswood-hallboard.js`, #9838),
- the hold's drop box on a notice board (`thornswood-box.js`),
- trade ships and trade carts (`thornswood-ship.js`, #2700, #3158),
- food preservation for cooks (`thornswood-preserve.js`, #3163),
- the furniture panel that the lock key in the inventory opens inside a building you may arrange (`thornswood-furniture.js`),
- market stalls (`thornswood-stall.js`, #3160),
- Help, a tab of the Esc menu, with the profession guides and Report a problem, and the shrine's window (`thornswood-help.js`),
- the colours, letters and shared controls every panel draws with, the themes, and the sizes picked in Settings; its `title(words)` writes a title, a tab, a button or a row's label as a book's title is written (`thornswood-theme.js`),
- the small picture beside every page's name in the menus' lists, by its tab's key (`thornswood-icons.js`),
- the Esc menu, which Escape opens for anybody holding an office or on staff: the Office tab, staff's XP and Rest settings, and the admin-only Recipes, Weapon damage and Spell damage editors (the Server Mechanics package's admin panels). The editor requests go through the engine's `OwnerPanelService`, and are disabled on engine builds without the required natives. It is one file for each page, listed under [The Esc menu's files](#the-esc-menus-files),
- Settings, a tab of the Esc menu: keys, panel keys, the look, chat, voice, the screen and the connection, all changed with the game running (`thornswood-settings.js`, #3126), and
- the "Are you still here?" window after 15 minutes idle, and the idle clock in the corner from five (`thornswood-afk.js`).

### The Esc menu's files

`thornswood-menu-kit.js` goes in first: the state, the colours, the buttons, rows
and boxes every page uses, and at its top what a page file has to say about
itself. `thornswood-menu-parts.js` is next: the tiles, tables, tags, bars and
clocks a page is put together from, and `thornswood-menu-choices.js` after it: the lists
and search boxes a page picks from. `thornswood-menu.js`, the frame (title, search, tabs, opening and
closing), goes in last. `thornswood-menu-tabs.js` lists the tabs, with the group
and section each stands in. Each page between them is a file of its own:

| File | Page |
| --- | --- |
| `thornswood-menu-start.js` | You, First steps |
| `thornswood-menu-character.js` | You, Character, with the live portrait |
| `thornswood-menu-purse.js` | You, Purse |
| `thornswood-menu-records.js` | You, Records |
| `thornswood-menu-class.js` | You, Class and profession |
| `thornswood-menu-tree.js` | You, Skill tree |
| `thornswood-menu-spells.js` | You, Spells and recipes |
| `thornswood-menu-alchemy.js` | You, Alchemy journal |
| `thornswood-menu-masters.js` | You, Masters and apprentices |
| `thornswood-menu-contracts.js` | You, Contracts |
| `thornswood-menu-health.js` | You, Needs and Health |
| `thornswood-menu-dye.js` | You, Hair dye |
| `thornswood-menu-claims.js` | You, Claims |
| `thornswood-menu-online.js` | People, Online |
| `thornswood-menu-party.js` | People, Party |
| `thornswood-menu-friends.js` | People, Friends |
| `thornswood-menu-journal.js` | People, Journal: the pages, their tools, sharing and the map pin |
| `thornswood-menu-quests.js` | People, Quests, the destination map and the compass mark |
| `thornswood-menu-quest-editor.js` | Staff's Quests: every guild job, and the editor for the ones staff write |
| `thornswood-menu-guild.js` | Staff's Merchant's Guild: the traders, their purses, wares and prices, and what guild work pays |
| `thornswood-menu-events.js` | Events, and staff's page for them |
| `thornswood-menu-letters.js` | The inbox's letters, to read again or delete |
| `thornswood-menu-office.js` | Office: Your office and Drop box in a hold's court, and which office has which tab there |
| `thornswood-menu-group.js` | Office, a group: Coffer, Board, Events and Chat, and what a business, a faction and a court share |
| `thornswood-menu-college.js` | Office, The College: the Archmage, the Master Wizards, the members, the halls and the open lessons |
| `thornswood-menu-business.js` | Office, a business or faction: Overview, People, Roles, Prices, New group, and staff's Businesses and factions, and Courts |
| `thornswood-menu-court.js` | Office, a hold's court: Seats, Guards, Taxes, and its proclamations on Board |
| `thornswood-menu-doors.js` | Office, Places in a hold's court: what a hold has to claim, its rent, who holds it, and giving it, taking it back or evicting |
| `thornswood-menu-boards.js` | Office, Notice board in a hold's court: where it stands, turning it into place, and its fees |
| `thornswood-menu-jail.js` | Office, Jails in a hold's court: who is in each cell and who locked it |
| `thornswood-menu-company.js` | Staff, Trading company: its terms |
| `thornswood-menu-transport.js` | Staff, Carriages and Routes and roads: the ships' ports, the carts' stops |
| `thornswood-menu-war.js` | Staff, War stage |
| `thornswood-menu-staff-front.js` | Staff: the page with all of theirs on it, and the list beside every staff page |
| `thornswood-menu-staff-pages.js` | No page: what the staff pages below share, and how one asks the server (`staff-people.ts`) |
| `thornswood-menu-staff-online.js` | Staff, People, Online, and the strip while staff watch somebody |
| `thornswood-menu-down.js` | Who is down, and the down clock's length on Rules, Death |
| `thornswood-menu-staff-claims.js` | Claims: property, farms, storage and stalls |
| `thornswood-menu-staff-rents.js` | Doors and rent |
| `thornswood-menu-staff-progression.js` | Progression |
| `thornswood-menu-staff-give.js` | Give back, and the gifts waiting for the Council |
| `thornswood-menu-staff-contracts.js` | Contracts |
| `thornswood-menu-staff-reports.js` | Reports |
| `thornswood-menu-staff-record.js` | Record: the staff log, and any character's own record |
| `thornswood-menu-staff-trades.js` | Trade log. Editing a search hides the previous entries. Committing the search asks the site for matching entries. Only the current search shows results or a failure. |
| `thornswood-menu-staff-boards.js` | Staff, World, Notice boards |
| `thornswood-menu-staff-loot.js` | Staff, World, Themes and loot |
| `thornswood-menu-rules.js` | The number settings, and the Crafting and Combat rows |
| `thornswood-menu-rule-tables.js` | No page: which heading and row each of those numbers stands on |
| `thornswood-menu-race-base.js` | What each race starts with |
| `thornswood-menu-combat.js` | Combat, Whole server |
| `thornswood-menu-fees.js` | Fares and fees |
| `thornswood-menu-engine.js` | Recipes, Weapon damage and Spell damage |
| `thornswood-menu-world.js` | No page: the banner, and what the World pages below share |
| `thornswood-menu-world-activity.js` | Economy, Activity: what each hold sold, bought and was taxed |
| `thornswood-menu-world-patrols.js` | World, Patrols |
| `thornswood-menu-world-events.js` | World, World events: the undead uprising and the occupied cities, switched on and off |
| `thornswood-menu-world-npcs.js` | Rules, World NPCs |
| `thornswood-menu-world-dungeons.js` | Content, Dungeons: the ones people walk into, their cooldowns and chests |
| `thornswood-menu-world-time.js` | World, Time and weather |
| `thornswood-menu-world-spawns.js` | World, Spawns |
| `thornswood-menu-world-announce.js` | World, Announcements, and the restart |
| `thornswood-menu-server.js` | Server health |
| `thornswood-menu-roles.js` | Roles |

A new page is a new `thornswood-menu-<page>.js`, its tab in
`thornswood-menu-tabs.js`, its name in `OVERLAYS` before `thornswood-menu.js`, and
a row here. Harnesses load them all through `tests/fixtures/esc-menu.js`.

`thornswood-theme.mp3` is the theme the main menu plays, and the launcher plays
it too while it is open.

The loading screen, `thornswood-loadscreen.js`, is in the page from its start
like the choice, because the plugins hear of a load only after it: the engine
tells the page itself when the game's Loading Menu opens and closes (the
`skyrimPlatform:loading` event) and draws the page while it is open. It plays
the menu's loop with one of Thornswood's hints over it, from
`Data\Platform\UI\thornswood-hints.js` in the game folder, which is not in
this folder: Go.ps1 writes it from `site\data\site\lines.md`, the one copy
of the hints (#3130, #3147).

Play and Enter also bring up this screen immediately (#11282). The choice
keeps the slot until the front can check for a seat. A full world hands
control back to the line. Once a pick is acknowledged the front keeps the
document, including the loop, while it adds the world panels. The last
ordered script tells the front when the panels are ready. The screen waits
for both the engine's arrival signal for the chosen character and the end
of any native load. The old character being present when the connection
reopens does not count.

### Dialogs when opening

The journal, board, party, character, trade, drop box, ride, wounds, repair,
furniture, maneuvers, help, merchant and ship panels call
`window.thornswoodDialog.open(dialog, title)` from the bridge after drawing a
closed panel into view. It names the dialog from its mounted title and focuses
the first visible, enabled control. If there are no controls, it focuses the
named dialog itself. The merchant and ship keep their existing modal
attributes.

Call it only when a panel changes from closed to open.

### One look for the panels in the world (#9817)

`thornswood-kit.js` is in the page before every panel. The board, the box, the
stall, the trade, the trader, rides, ships and carts, repair, preserving and
the wounds panel take their frame, colours, buttons and tables from its
`css(id, width)` and `frame(...)`, and `esc` for every word that came from
somebody. The colours are CSS variables on the panel's root, so a page theme
sets them there. `until(ms)` writes a time left and `live(root, due)` counts
every one of them down, turns off the `data-lapses` buttons of a row that has
run out, and asks the server once what is so now.

### The thorn border (#10377)

`thornswood-thorns.js` is in the page from its start and draws D'ren's thorn
border round a box of any size: `window.thornswoodThorns.put(box)`, once, for a
box that has a position of its own and cuts nothing off at its edge. The vine
runs along the box's edge; leave 26 pixels inside it for the thorns. Outside it
wants 46, which the box says as `--over:46px` so `thornswood-scale.js` keeps them
on the screen. Nothing is stretched, on a wide screen either: a longer side gets more
vine, and the gems stay in the middle. The picture is
`thornswood-thorns.webp`. The character choice puts its own, and the
green colours that go with it are `window.thornswoodTheme.GREEN` in
`thornswood-theme.js`. `thornswood-scale.js` puts it on every other panel. A box over a menu gets it
through `K.over(layer, card)`.

### The size of a menu (#10372)

`thornswood-scale.js` draws every panel as large as the screen asks for; its
header is the rule. A panel's css is written for 1920 by 1080 and never with
`vw` or `vh`: the page gives it `--sw` and `--sh`, the screen in the panel's own
pixels, and `--wide`, `--big` and `--tall` for an ultrawide screen and the width
and height picked in Settings. Words are `calc(var(--size) + Npx)`, inside
`max(12px, ...)` where they are smaller than the usual ones, so the font size
picked in Settings moves them all. What lies on the world itself is in `--hud`.
`game/tests/test-10372-panels-in-the-game-browser.js` opens every menu and page
in the page the game has, at every end of the four choices.

### The words over the world

The window is see-through, so its words are read over whatever is behind it.
`thornswood-theme.js` works out the lightest the window can get over a white
world and lifts the words of the theme until they stand out from it at 4.5 to 1
(`readable`). The veil behind a menu counts in that, so change `VEIL` there and
nowhere else.

### Updates change what changed (#4475)

A panel puts each update from the server in with
`window.thornswoodDialog.patch(host, html, subject)`, never `innerHTML`. It
changes the nodes already there to match the new markup, so a control that is
still drawn stays the same element and keeps its focus, what was typed in it,
its caret and its scroll. Children match by `id`, `data-focus-key` or
`data-row-key` (and an option by its value), otherwise by their place, tag and
class; a button or field only matches one with the same `data-`, `name` and
`type` attributes, so focus never ends up on another row's action. Give a row
whose controls belong to one thing a `data-row-key` naming that thing. When
the focused control is gone, focus goes to the dialog. `subject` names what
the controls are for (a trade, a trader's session, a journal page, a hold's
box); when it changes the markup goes in whole, so nothing typed for the last
one shows for this one. A panel that decides what a field holds (the trade's
gold after a send) sets that field's value itself after the patch. The Esc menu
draws the open page again only when what that page is drawn from moves,
which each page file says itself (`drawnFrom`): the Office tab only when the
office part of the view moves, and a settings tab keeps what was typed in it
until it is saved. The character section rows and
maneuvers use native buttons so Enter and Space activate the same actions as
clicking. Repeated keydown does not trigger another action. The away prompt
keeps its separate alert-dialog and focus-restoration behavior.

`game/tests/test-4601-panel-dialog-focus.js` renders the actual pages with the
bridge and checks their names, initial focus, reopening, owner updates and
native-button event boundaries. Chrome accessibility-tree and keyboard checks
also verify the native browser behavior before shipping.

## On your machine

From the repo folder, with the game closed:

```
.\scripts\release\Go.ps1 -SkipServer
```

unpacks the front from `local\thornswood-front.zip` into `Data\Platform\UI` in
the game folder Where.ps1 finds (or `-Game` to name another folder), copies
every `.js`, every `.mp3`, every `.webp` (the scroll pictures in front of the
character choice) and `index.html` from here over it so ours wins, copies the
site's banner from `site\public` (`banner.webm` and `banner.jpg` as
`thornswood-menu.webm` and `thornswood-menu.jpg`) as the menu's painting, with
no `.mp4` because the game's browser has no H.264 (#4732), and writes the
loading screen's hints there from the site's `lines.md`. It copies nothing else
from this folder.

The front build, skymp5-front from the pinned fork commit, is built into
`local\thornswood-front.zip` by `scripts\release\Build-Front.ps1` and checked
against `records\front-build.json` (#2754). It is not in git. A missing front
zip, a zip that does not match the recorded build, a missing menu banner file
or a missing `index.html` fails the run and stops Ship. Without `-SkipServer`
Go.ps1 also asks the live server and voice whether they answer; it changes
nothing there.

The plugins' two rules apply here too: the launcher holds these files read
only while the game runs, and Keep puts its copy back at Play, so Go.ps1 makes
what it installs the kept copy and a file copied in by hand is undone. A new
overlay has to be called `thornswood-*.js`, like every other file of ours under
`Data\Platform`, and named in the `OVERLAYS` list at the top of
`thornswood-front.js`, or nothing loads it. Authored overlays are copied
directly. The content-table build runs `scripts\dev\Build-ProfessionGuides.js`
to generate the profession guides overlay. The `tests\test-*.js` harnesses read
several of these files and check them.

## Where it runs

In `Data\Platform\UI` in every person's game folder, drawn by the browser
Skyrim Platform runs over the game. The files reach people the same way as the
plugins: the merge of a change here builds the game files and packs them with
the launcher as dev's next release (`merge-release.yml`), and main gets the same
files when the promotion is approved. Each launcher takes them from
GitHub, keeps a copy and holds the files read only while the game runs.
[Release to dev](../../docs/guide/release-to-dev.md) has the whole path.
