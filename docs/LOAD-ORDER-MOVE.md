# Moving the load order and keeping the world

Patrick, 14 Dec 2026: `ccBGSSSE001-Fish.esm`, a free Creation Club master,
loads on the servers and for everyone who plays, and the live world and its saves are
kept. ccQDRSSE001-SurvivalMode.esl does not load; its data is read at build
time. This note says how a move like that works for any list of Skyrim.ccc
plugins, and how it is checked and undone.

## Why it moves anything

The game loads every Skyrim.ccc plugin it finds in Data straight after the
five masters, in Skyrim.ccc's order, whatever plugins.txt says, and a
client compares its order with the server's position by position. So
Fish.esm takes full index 05, and every full plugin after it moves up one:
`801:Sword.esp` at index 08 was the id 08000801 and is now 09000801. A light
Skyrim.ccc plugin moves the light plugins Skyrim.ccc lists after it up one
light index in the same way. Base masters (00 to 04) never move.

## What is translated, where and when

Nothing on disk is rewritten. Everything the server keeps names a form by
its plugin, and the engine and the gamemode turn that name into the id under
the order they start with:

- The world store (MongoDB) keys each saved form on `formDesc`, `hex:Plugin`.
  Inside a form, the engine's StableIds writes every id a plugin owns
  (inventory, equipment, spells, enchantments, appearance, effects) as a
  descriptor and reads it back under the current order. The other fields
  (factions, cell, base, spawn point) already hold descriptors.
- Gamemode properties keep descriptors (`docs\SAVED-FORM-IDS.md`), and the
  private registers keep their packs by plugin since #8005.

So the translation happens each time a form is read, at the server's first
start on the new order. That is why no one-shot migration is needed:
DECIDED.md asks for one when the shape of saved data changes, and this
changes none.

What does not follow its plugin: a plain number kept where an id belongs.
The engine refuses a raw id in a saved form's own fields, but a gamemode
pack reads a number as itself, so a raw id of a plugin that moves would
point at another record without a word. The world check below finds every
one before anything live changes. Logs and old backups also hold raw ids;
they read by the order they were written under.

## The pieces

- `records\creation-plugins.json` names the plugins, at the game's own bytes
  (`records\skyrim-files.json`). `records\load-order.json` and
  `records\collection-plugins.json` include them, so the content build makes
  Thornswood-Last.esp and every table for the new order, and the release's
  plugins.txt enables them, which is what the launcher keeps.
- `scripts\deploy\ServerOrder.ps1`, `Get-ThornswoodServerOrder -Insert`: the
  one rule. It puts the named Skyrim.ccc plugins where the game loads them
  and lists every plugin that moves. Any other new master on a keyed world is
  still refused, and so is a name Skyrim.ccc does not list.
- `scripts\deploy\Deploy-Gamemode.ps1 -KeepWorldMove`: without it, a deploy
  that would insert one stops and lists what moves. `-NewOrder`, for a wiped
  world, is unchanged.
- `scripts\deploy\Test-WorldByPlugin.js`: the world check. It reads the
  world as `World.ps1` exports it, and the private registers, under the
  order before and after. Each descriptor of a plugin that moves is counted
  as following it. Each raw id that would name another record after the move
  is a STOP, and so is a descriptor of a plugin that is neither loaded nor
  in `forgetPlugins`. It ends `KEEP-THE-WORLD CHECK PASSED` or `FAILED`.
- `scripts\vps\Rehearse-OnBox.ps1 -KeepWorldMove` (the gate's
  `Rehearse-Restore -KeepWorldMove`): on a restored copy of the live or dev
  world, it makes the new order, runs the world check, starts node on the new
  order and runs the character check again.

The deploy agent and `Deploy-DevGamemode -LoadOrder -FromRecord` move a
server to the order the records name the way they move any order: they hold
it to what it drops, not to where a plugin goes in. So the merge that puts
Fish.esm in `records\load-order.json` is the step that moves dev, and the
rehearsal has to pass before it.

## Before anything live changes

The gate runs a verb from main, so the move lands in two pull requests: the
first brings the scripts and changes no order, and the second names the
plugins in the records, which moves dev when it merges.

1. The live server runs a gamemode with #8005 under the old order, so its
   registers are packed by plugin.
2. The first pull request: everything but `records\creation-plugins.json`
   and the plugin's lines in `records\load-order.json` and
   `records\collection-plugins.json`.
3. Copy `ccBGSSSE001-Fish.esm` and `ccBGSSSE001-Fish.bsa` (its strings are
   in the archive) from the box's own Skyrim install into
   `C:\Thornswood-GameData\Data` and into each server's own plugin folder,
   beside its Skyrim.esm. The collection store does not hold a game file,
   so the deploy agent and `Deploy-DevGamemode -LoadOrder -FromRecord` take
   it from there, and stop when it is not there. A server ignores a plugin
   its order does not name.
4. `Start-Backup`, then
   `Rehearse-Restore -Which live -KeepWorldMove -Insert ccBGSSSE001-Fish.esm`,
   then the same with `-Which dev`. Both must end
   `KEEP-THE-WORLD MOVE PASSED`.
5. The second pull request, the records. Its content build makes
   Thornswood-Last.esp and the tables for the new order.
6. The dev Deployment moves dev's order (the deploy agent, as for any order
   change: `docs\DEPLOY-AGENT.md`), with its bot pass.
7. Ship the release. Each person's launcher keeps Fish.esm from their own
   Steam copy; one without it cannot join until it is back.
8. The live Deployment.

## Undoing it

The world on disk is not changed by the move, so the old order reads it as
it did. A rollback is the gate's `Deploy-Release` of the previous tag: the
deploy agent puts the previous build and its order back, and keeps what it
replaced in `.prev-<stamp>`. Forms saved after the move are kept by plugin
too, so they read back under the old order, all but one that names a Fish.esm
form, which the server refuses at start until `forgetPlugins` names
Fish.esm. The rehearsal's restored copy is never the live one.
