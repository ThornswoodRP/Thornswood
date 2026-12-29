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

Two numbers only look like one (#9874), and the check counts them apart. A
character's number (`pid`, `profileId`) is drawn at random and names no
form. And the needs record kept the weather overhead as a bare number until
#9874; it keeps it by plugin now, and an old record's number is read as no
weather until the next report, under any order.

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
- `Count-WorldByPlugin -Server dev` or `-Server main` surveys the saved
  world before item exchanges, assuming every plugin on the removal list
  will be forgotten. It counts each skipped form once, with all its contents.
  A character may both move and need a new respawn, so those columns overlap.
  The server needs a start point when a character's respawn goes away. A
  nonplayer whose respawn alone goes away respawns where it stands. The
  survey excludes deleted records. Keep its detailed output private.
- `scripts\deploy\Test-WorldByPlugin.js`: the world check. It reads the
  world as `World.ps1` exports it, and the private registers, under the
  order before and after. Each descriptor of a plugin that moves is counted
  as following it. Each raw id that would name another record after the move
  is a STOP, and so is a descriptor of a plugin that is neither loaded nor
  in `forgetPlugins`. It ends `KEEP-THE-WORLD CHECK PASSED` or `FAILED`.
- `scripts\vps\Rehearse-OnBox.ps1 -KeepWorldMove` (the gate's
  `Rehearse-Restore -KeepWorldMove`): on a restored copy of the live or dev
  world, it makes the new order, runs the world check, starts node on the new
  order and runs the character check again. A plugin the copy does not hold
  it copies into the copy's plugins folder, and nowhere else, from the box's
  store (below).

### Where the box gets the plugin

The box has no Skyrim. Skyrim's own files reach it from Patrick's PC by
`scripts\mods\Send-GameArchives.ps1`, into `C:\Thornswood-GameData`, each
held to `records\skyrim-files.json` before it goes and again when it lands.
It sends every plugin `records\creation-plugins.json` names, and those
`-Insert` names before the record does, each with the archive of the same
name (`ccBGSSSE001-Fish.bsa` holds the plugin's strings), into that store's
`Creation` folder. It takes them from Thornswood's game folder, or, for a
file that folder does not have, from the Steam copy: Thornswood's folder
keeps no Creation Club plugin its release does not enable yet.

Everything that puts the plugin in a server folder takes it from there and
checks it again first: the plugin against the record's sha256 (or
`records\skyrim-files.json`'s sha1 while only `-Insert` names it), and the
archive against `records\skyrim-files.json`'s sha1
(`scripts\mods\CreationPlugins.ps1`). Each one stops, saying which file is
missing or wrong and to run Send-GameArchives, when the store does not hold
them:

- the rehearsal, into the restored copy;
- the deploy agent, when a Release's order adds the plugin
  (`tools\DeployAgent\ServerOrder.cs`), into that server's `plugins` folder
  in the same stop, swap and start as the order. It writes `startPoints`,
  the settings' one plain form id, again for the new order (#10064);
- `Deploy-DevGamemode -LoadOrder -FromRecord` and
  `Deploy-Server -FromStore -FromRecord`, the gate's order moves, the same
  way;
- the box's content build of a commit whose recorded order names it, which
  links it into its run's data folder (`scripts\mods\OnBox.ps1`).

`Deploy-Gamemode.ps1 -KeepWorldMove` only writes an order into a build on
the machine that runs it, from that machine's game folder, and puts no file
on a server.

The deploy agent and `Deploy-DevGamemode -LoadOrder -FromRecord` move a
server to the order the records name the way they move any order: they hold
it to what it drops, not to where a plugin goes in. So the merge that puts
Fish.esm in `records\load-order.json` is the step that moves dev, and the
rehearsal has to pass before it.

## Before anything live changes

The gate runs a verb from main, so the move lands in pull requests of its
own: the first ones bring the scripts and change no order (#9167, and the
one that places the plugin from the box's store), and the last names the
plugins in the records, which moves dev when it merges.

1. The live server runs a gamemode with #8005 under the old order, so its
   registers are packed by plugin.
2. The first pull requests: everything but `records\creation-plugins.json`
   and the plugin's lines in `records\load-order.json` and
   `records\collection-plugins.json`. The deploy agent updates itself from
   main (`docs\DEPLOY-AGENT.md`), so it takes the plugin from the store once
   its build of them is in.
3. From Patrick's PC:
   `.\scripts\mods\Send-GameArchives.ps1 -Insert ccBGSSSE001-Fish.esm`. It
   sends `ccBGSSSE001-Fish.esm` and `ccBGSSSE001-Fish.bsa` into
   `C:\Thornswood-GameData\Creation` on the box, each held to
   `records\skyrim-files.json` here and there, and leaves every server
   folder alone. Once the records name the plugin, a run without `-Insert`
   sends it too. `-Check` says what the box holds and sends nothing.
4. `Start-Backup`, then
   `Rehearse-Restore -Which live -KeepWorldMove -Insert ccBGSSSE001-Fish.esm`,
   then the same with `-Which dev`. Both must end
   `KEEP-THE-WORLD MOVE PASSED`.
   The rehearsal copies the plugin and its archive from the store into the
   restored copy only.
5. The last pull request, the records. Its content build makes
   Thornswood-Last.esp and the tables for the new order, with the plugin
   from the store.
6. The dev Deployment moves dev's order (the deploy agent, as for any order
   change: `docs\DEPLOY-AGENT.md`), with its bot pass, and puts the plugin
   and its archive in dev's `plugins` folder from the store.
7. Ship the release. Patrick, 15 Dec 2026: "we supply Fish.esm". No
   Thornswood download carries it, or any file of Bethesda's: the launcher
   checks that the person owns Skyrim Special Edition on Steam, every
   1.6.1170 copy has the file, and the release's plugins.txt enables it, so
   the launcher keeps it in Thornswood's folder from the person's own Steam
   copy, as it keeps the five masters. Nobody is turned away. If a person's
   Steam copy has lost it, the launcher's check says the file is part of
   Skyrim itself and to verify the game files in Steam, then press Fix.
   That launcher side is the free Creation Club rule's (#9182:
   `launcher\app\OwnGame.cs` and `launcher\app\Verify.cs`).
8. The live Deployment puts the plugin and its archive in the live
   server's `plugins` folder from the store the same way.

## Undoing it

The world on disk is not changed by the move, so the old order reads it as
it did. A rollback is the gate's `Deploy-Release` of the previous tag: the
deploy agent puts the previous build and its order back, and keeps what it
replaced in `.prev-<stamp>`. No record of the older commit takes Fish.esm
out, so the agent reads from the two commits' own records that the build it
leaves added it since, and refuses a plugin that is neither (#10059). Forms
saved after the move are kept by plugin too, so they read back under the old
order, all but one that names a Fish.esm form: the agent puts Fish.esm in
`forgetPlugins`, so the save loads without it. The rehearsal's restored copy
is never the live one.
