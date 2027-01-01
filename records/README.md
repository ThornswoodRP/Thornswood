# Records

What a release, the build, the box and GitHub are checked against, kept apart
from the scripts that write and read it (issue #440, phase 8). Every file and
folder here is named below, under the heading it belongs to.

- `turn/`: the voice relay on the box. `pion-windows.json` pins the Pion TURN source, the Go toolchain and their hashes that `scripts/turn/New-PionPackage.ps1` builds from; `relay-policy.json` holds each channel's ports and limits. No script writes either: they change in a reviewed pull request.

## Builds, the game and the content tools

- `client-build.json`: the six SkyMP client files built from the fork, by
  hash, and the fork commit they came from. `scripts\release\New-ClientBuildRecord.ps1`
  writes it; Build-Launcher puts it inside the launcher, and Sync-Client and
  Ship refuse a client that is not this build.
- `front-build.json`: the front, skymp5-front built by webpack from the same
  fork commit, every file by hash (#2754). `scripts\release\Build-Front.ps1
  -Record` writes it when the pin moves; Build-Front puts the build in
  `local\thornswood-front.zip` only when it is this one, and Go.ps1 refuses a
  zip that is not. Its `packages` are the npm packages webpack put in
  build.js, each with its licence text in `front-licences\<name>.txt`
  (#3751); the installer and every update that carries build.js carry those
  texts.
- `server-build.json`: every server file the fork builds the same way (the
  binary, the JavaScript half the server runs, its map and the rest
  `scripts\deploy\ServerBuild.ps1` names), and the one fork commit.
  `scripts\release\New-ServerBuildRecord.ps1` writes it (Build-Server runs it),
  and Export-ServerPayload, Publish-Server, Deploy-Server and the installer on
  the box refuse any server file that is not this build. `"lightPlugins": true`
  says the recorded fork loads light plugins (it has espm::IsLightPlugin), and
  only then does Deploy-Gamemode list them in the server's load order (#1715).
- `steam-build.json`: the public Steam build of Skyrim last looked at and
  accepted. `scripts\dev\Check-Outside.ps1` goes red when Steam moves past it,
  which is the day to try the downgrade on one machine.
- `skyrim-pin.json`: the build of Skyrim a release is pinned to, its
  SkyrimSE.exe size, the size of the newer build Steam hands out, and the
  three depot manifests the Downgrade button asks Steam for (issue #471).
  Publish-Update writes it into version.json and launchers take it from
  there. No script writes this one: it is changed by hand, in the same pull
  request as the script extender, the collection revision, the launcher's
  compiled fallback (Downgrade.cs, Config.cs), because a pin move is one
  release; the install reads the exe size from records\skyrim-files.json. `launcher\tests\test-skyrim-pin.ps1` fails while
  they disagree.
- `ui-gone.json`: the 37 Daedric Online menu files (name and sha256) and the
  41 unused skymp5-front svgs, bg.png, and the four Futura PT and DIN Pro
  faces main's older front build named (#1317), that must never ship and that
  every pack deletes (issue #1318). `Ship-Rules.ps1` loads it; Build-Launcher puts
  it inside the launcher; OwnGame.Foreign reads that copy so a refresh cannot
  copy those files back. No script writes this one: it is changed by hand, in
  a pull request. `tests\test-ship-rules.ps1` fails while Ship-Rules and
  OwnGame disagree with it.
- `shipped-not-ours.json`: 165 of the 166 loose files of other authors
  (67.6 MB) that our packs shipped as ours until the scrub of 29 September,
  each with the bytes and sha256 it had, measured on 12 October 2026 on the
  shipping machine's main install (#1178). The 166th, the other server's
  haybale, would name that server, which no tracked file may (#400), so the
  launcher's `Leaks.cs` takes it out of Thornswood's own folder by its shape
  and bytes instead. `Ship-Rules.ps1` reads it and stops on any
  path it does not call another author's; Publish-Update puts every one in
  each release record as gone at its sha256, and the launcher deletes one only
  while it still has those bytes and Vortex does not deploy the path. No
  script writes this one: it is changed by hand, in a pull request.
  `tests\test-shipped-not-ours.ps1` holds it.
- `skyrim-files.json`: every file of the pinned build, 46 on 1.6.1170, with
  its bytes, SHA-1 and depot, read out of Steam's own manifests of the three
  depots `skyrim-pin.json` names by `scripts\release\New-SkyrimFilesRecord.ps1`
  (issue #1232). Build-Launcher puts it inside the launcher, and Thornswood's
  own folder takes a file from the Steam copy as Skyrim's own only when it is
  on this list, so a mod put into the Steam copy by hand never gets in. Run
  the script again in the same pull request as a pin move;
  `launcher\tests\test-skyrim-pin.ps1` fails while the two disagree.
- `npc-habitats.json`: versioned authored CELL and LCTN habitats for rooms
  whose location records lack a usable underground type. Each entry names
  an existing record and explains its habitat; a shared group must be that
  room's actual location or a parent. `scripts/dev/Build-NpcPopulation.py`
  validates and reads it before writing the catalogue. No script writes it:
  annotations change in a reviewed pull request, with admission, cap and
  existing kill-target compatibility checks.
- `recipe-owners.json`: the recipes whose owner or rank is a decision rather
  than a reading, each with the measured reason it cannot be derived:
  `"owner"` is RECIPE_OWNER and `"rank"` is RECIPE_RANK in
  `scripts\dev\Build-RecipeTable.ps1`, which reads them from here. No script
  writes this one: it is changed by hand, in the pull request that adds the
  recipe it names. It is data so that a recipe's owner and rank are a change
  to a file and not to a builder (Patrick, 30 Oct 2026, B on the report
  page, #3470). The box builds the content plugin and the tables from the
  sources at the merge, and neither is committed (#5191).
- `game-strings.json`: the loose string tables of the localized masters the
  content tools read whose names are in no Skyrim archive, by size and
  sha256 (#2899): RaceCompatibility.esm's three, measured 20 Oct 2026.
  `scripts\mods\Send-GameArchives.ps1` sends them to the box beside Skyrim's
  archives, and `Run-OnBox.ps1` links them into a run, so Build-LastPlugin
  runs there. No script writes this one: it is changed by hand, in a pull
  request, when such a master joins `game\data\last-plugin.json`'s masters;
  Build-LastPlugin says "no strings for <plugin>" until it is.
- `update-creation-club.json`: the Creation Club records Bethesda keeps in
  Update.esm (354 on build 1.6.1170, editor ids starting cc). Every Special
  Edition has them, but their art comes with the Creation Club files
  Thornswood leaves out, so the harvest, hunt and /give and /spawn table
  scripts skip them and `tests\test-special-edition-only.js` fails when a
  gamemode table hands one out (issue #479). `node
  scripts\mods\Check-CreationForms.js --write records\update-creation-club.json`
  writes it; run it again when the Skyrim pin moves.
- `generated.json`: what the machine that ships builds in the ship root, once,
  and every release names, sent only from thornswood.net (issues #1247 and #4571,
  `launcher\app\GeneratedBuild.cs`, run by `scripts\mods\Build-Generated.ps1`
  from Ship): the behavior patch codes Pandora Behaviour Engine+ generates the
  behavior files with, the BodySlide slider sets built into the bodies, and
  the outfit projects whose every set is built as an outfit fitted to them,
  each at its own slider defaults. No script writes this one: it is changed by hand, in a pull
  request. The build refuses a set or a slider move that shapes the
  breasts, the seat, the genitals or the nipples (#1004) or takes the
  underwear off (#405); after a change the next Ship builds the files again,
  and stops first when the collection installed on the shipping machine
  cannot build them.
- `outfit-slider-sets.json`: the BodySlide projects in each verified
  archive, with its Nexus mod and file numbers and the size and SHA-256
  of each slider set file. `tests/test-5888-slider-sets.ps1` checks the
  projects against the outfit build.
- `generated-outfits.txt`: every file the outfit sets of `generated.json`
  build, one path a line. Ship-Rules.ps1 ships each as Thornswood's, and Ship
  stops when the ship root would build a different list. After a collection
  revision changes an outfit project, `scripts\mods\Build-Generated.ps1
  -DryRun -WriteOutfitList` writes it again, and it is committed in a pull
  request.
- `most-online.json`: the most people in the world at once (`people`) and
  the seats over it that only the Discord staff roles may take
  (`staffSeats`), with Patrick's decisions in its `note` (issue #481), and
  the most people who hold a voice place at once (`voice`), never fewer than
  the two together, so everybody seated has one. Only somebody in the world
  holds one: somebody waiting in line at the menu holds a socket for text
  chat and the line, and no voice place (#3570). Those are main's. Its `dev` object holds the
  same three for the dev server and dev voice (Patrick, 12 Oct: 5, 0 and 5),
  and a record without one gives dev main's numbers.
  `scripts\deploy\MaxOnline.ps1` reads it for Deploy-Gamemode,
  Deploy-DevGamemode (dev), Publish-Server and Publish-Update (each for its
  channel) and Install-Voice (dev for `C:\Thornswood-Voice-Dev`), and
  `site\lib\game.js` reads `people` and `staffSeats` when the site runs from
  the repository. What people are shown, the M of "N of M awake", is the
  seats, people and staffSeats together: 30 on main, 5 on dev. No script writes
  this one: it is changed by hand in a pull request, then each server is
  deployed and a Ship carries it to the feed.
- `upstream-not-taken.json`: the upstream SkyMP commits the fork is not
  taking, each by its full sha with the reason and who decided (issue
  #1791). `tests\test-fork-upstream.js` is red every night upstream `main`
  has a commit `thornswood/engine-changes` lacks that is not listed here.
  No script writes this one: it is changed by hand in a pull request.
- `papyrus-events.json`: the fork's Papyrus event list, both halves (issue
  #503). The client half is what the blocker in skyrim-platform's
  FridaHooks.cpp lets through on each person's machine: the event names
  and the script names that free an object. The server half is the event
  names the server's own Papyrus machine is sent, what it attaches scripts
  to (`attachesTo`: placed references and, since fork #282, quests, their
  aliases and magic effects on actors, with `objectSends`, the events each
  of those is sent by name, and `forwards`, which of them a reference's or
  an actor's events are passed on to), the scripts its storage can load (built in,
  data\scripts, the folders of loose game scripts the "scriptFolders"
  setting names once the fork reads it, `loads.foldersSetting`, #5035, and
  the archives the "archives" setting names), and what InitScripts drops.
  `loads.archives` and `loads.scriptFolders` are the two settings
  Thornswood's deploys write, and the harness holds each to the scripts
  that write it. `readAt` is the fork
  commit it was read at. `node scripts\dev\PapyrusEventList.js --write`
  writes it from the fork at the pin; `scripts\dev\Audit-PapyrusEvents.py`
  judges the load order against it. `game\tests\test-papyrus-event-list.js`
  holds it to the rest of this repository on every pull request, and the
  nightly fetches the fork and reads it against the pin. The check is the
  list, not the commit: a pin moved over fork work that leaves the list
  alone passes, and one that changes it fails there, naming what changed.
- `papyrus-missing.json`: the scripts the load order's records attach that
  no archive or loose file carries on a PC with the game, measured there
  with `scripts\dev\Audit-PapyrusEvents.py --json` (#3105). The game skips
  them. `scripts\dev\Build-CrimeTable.py` stops when a folder lacks any
  other attached script, so a folder with only some of the archives (the
  box) cannot write a crime table that calls the scripts it lacks harmless.
  Written by hand from that measurement, again when the load order changes.
- `signing\`: the code signing setup, with its own README. On since
  27 September: Ship refuses a launcher that is not signed (Developer-Guide.md).
- `papyrus-scripts-base.json`: the script pack's base part,
  `scripts\mods\New-ScriptPack.py --base`, the scripts of the archives
  `skyrim-files.json` pins, by bytes and sha256 (#3105, #9908).
  `scripts\mods\Send-GameArchives.ps1 -ScriptPack` sends it to the box only
  when it is these bytes. Made again only when the game build changes. The
  mods' scripts have no record here: each collection revision's part is made
  from that revision's own mods when the box's store of it is filled
  (`scripts\deploy\CollectionStore.ps1`), so a collection change can no
  longer leave the box on an old pack, as it did from 26 Oct to 23 Dec 2026
  (#10103). The deploy agent lays each server's scripts from both parts, and
  `scripts\mods\OnBox.ps1` links both into a content build's run.

## Licences and sources

- `client-licences.json`: the libraries whose code is in each native client
  file, read from its program database by the fork's build, the fork's own
  folders under a notice of their own, and the npm packages in
  skymp5-client.js, each with its licence text in `client-licences\<name>.txt`
  (#3099, #3751). `scripts\release\New-ClientLicenceRecord.ps1` writes it
  when the pin moves.
- `client-licences\`: those licence texts, one file per library.
- `front-licences\`: the licence texts of the npm packages in the front's
  build.js, one file per package, named by `front-build.json`'s `packages`
  above.
- `frida-sources.json`: the source of what is inside frida-gum.lib, which
  SkyrimPlatformImpl.dll links (#3287). The LGPL parts go out under the GPL
  with that file, so one permanent Release of this repository holds each part
  as an archive of its commit (Patrick's answer C, 26 Oct 2026); this names
  each archive by commit, sha256 and bytes.
  `scripts\release\Publish-FridaSources.ps1` makes the Release from it and
  checks it, and `tests\test-3287-frida-sources.ps1` holds it to the notice
  and `THIRD-PARTY.md`. No script writes this one: it is changed by hand in
  a pull request.
- `words-build.json`: the voice as words engine (#7844): each file by size and
  sha256, the model and the licences, and the Release `words-<commit>` they are
  on. `.github/workflows/words.yml` writes it onto that Release and it is
  committed from there. The launcher carries it, downloads those files the
  first time somebody talks with their voice as words on, and uses no other.
- `truehud-build.json`: Thornswood's build of TrueHUD.dll (#4555), from
  Ersh's GPL source with the patch in `game\truehud`: the Release
  `.github\workflows\truehud.yml` put it on, the file by size and sha256,
  the source commits and the notices that go with it.
  `scripts\release\Sync-TrueHud.ps1` puts that file in the game folder,
  `Ship-Rules.ps1` packs the path only when its bytes are these, and
  `Source-Notice.ps1` says where its source is in every download that carries
  it. `scripts\release\New-TrueHudRecord.ps1` writes it from a build's Release.
- `truehud-licences\`: those notices, one file each, as the build collected
  them: TrueHUD's and CommonLibSSE-NG's exceptions, the MIT notice
  CommonLibSSE-NG keeps, OpenVR's licence and each vcpkg library's.
- `access-expiry.json`: when each token the automation holds stops working,
  by name and place, never by value, and how it is replaced (#4175). The outside
  watcher reads it once a day and tells #staff-updates two weeks before a
  written date, or when a token has none; `tests\test-4175-access-expiry.ps1`
  holds every secret a workflow here names to an entry.
- `banner-loop.sha256` holds the hashes of the menu picture and the video
  made from it (#11214). `python scripts/dev/Build-Logo.py` writes it after
  ffmpeg finishes. Commit it with the two files. Add `--check` to verify
  the pair without writing anything or needing ffmpeg.
- `asset-provenance.json`: the asset provenance register (issue #2177). Every
  picture, video, sound, font, mesh, texture, interface file and plugin
  Thornswood hands to people or shows them: where it came from, who made it,
  its licence or permission, the credit it asks for, who approved it and
  when, where it is published and its sha256, or which of those is not
  recorded and who can answer. Files that ship from the game folder but are
  not in the repository are in it by name, and gallery uploads and the
  collection's mods are dispositioned. Operator only: nothing that builds a
  pack, the installer, the launcher or the site reads it. A permission itself
  is never written in it; an entry says where it is kept. A picture for the
  News has its entry in a file of its own in `news-pictures\`, written by
  `scripts\dev\News-Picture.py`, so two pull requests can each bring one. No
  script writes the register itself: it is changed by hand in the pull request that adds or changes an
  asset, and `tests\test-asset-provenance.js` fails on a tracked asset with
  no entry or a changed hash.

## The collection

- `mo2.json`: the Mod Organizer 2 the Thornswood modlist installs (#6244):
  its version, its release asset on GitHub and that asset's size and sha256.
  `scripts\release\Install-NexusRevision.ps1 -Modlist` downloads it, refuses
  any other bytes, and names each of its files in the modlist.
- `collection-modlist.wabbajack`: the published revision as a Wabbajack
  modlist (#6244), which every merge release carries in its signed record
  as the part `modlist` and the launcher installs from. Written by
  `Install-NexusRevision.ps1 -Record -Modlist` (Publish-CollectionRecord.ps1
  puts it in the records that follow a publish), and it moves with
  `collection-plugins.json`: `tests\test-6244-collection-modlist.ps1` holds
  it to that revision and to `mo2.json`. It holds names, hashes and sizes,
  our own MO2 files, and the collection's own patches as deltas; no other
  author's file.
- `collection-facts.json`: what the last publish's lay-out measured in each
  mod's archive (#11021), so the next publish downloads only the archives of
  the mods that changed. For each mod: its file id, its archive's md5, size,
  xxHash64 and name, the sha256 of its collection entry, its installer, and
  each file's sha256, size, xxHash64 and paths, with what each plugin's
  header says and the names of its slider sets. It holds no file of a mod, no
  part of one, no download address and no key. Written by
  `Install-NexusRevision.ps1 -KeepFacts`; `scripts\release\LayoutFacts.ps1`
  says when a mod's facts are used. It starts
  empty, and the first publish after #11021 fills it.
- `collection.json`: the collection as it should be (issue #5189): each
  Nexus file it installs with the plugins that file puts in Data, every
  plugin in the collection's order with its load-after rule and what its
  header says, and the plugins the servers load that a change takes out. A
  mod change is a pull request to this file (`docs\COLLECTION-CHANGES.md`).
  `scripts\release\Check-CollectionRecord.ps1` holds it to the load order,
  `collection-permissions.json` and the servers' order with no key, and
  `tests\test-5189-collection-record.ps1` runs it in the gate. Its merge runs
  `.github\workflows\collection-record.yml`, which drafts the revision it
  describes, holds the draft to it and publishes it
  (`Publish-CollectionRecord.ps1`). Made from a laid out revision by
  `New-CollectionRecord.ps1`, and its `revision` moves with the records
  that follow a publish. The offline check uses `collection-published.json`
  when available. It contains the last published collection and the plugins
  each Nexus file installed. `scripts/release/New-CollectionPublished.ps1`
  reads them from the collection-record artifact. The offline check runs
  the changes requested by `collection.json` against that published copy.
- `collection-plugins.json`: every plugin the published revision installs,
  by name, size and sha256, and the revision it is.
  `scripts\mods\New-CollectionPluginRecord.ps1` writes it from the
  revision's plugins, in the pull request that moves the records to a new
  revision. The content table builders and `game\data\last-plugin.json` are
  held to it, and `docs\COLLECTION-REVISIONS.md` names its revision.
- `collection-page.json`: the text of the collection's page on Nexus Mods,
  its summary, description and install steps (issue #4537). Each mod it
  names is written `[[the words|its Nexus mod id]]`, and `notSaid` is what
  the build has made untrue, each with why. `New-NexusRevision.ps1` sends it
  with every revision in place of the text the revision before carried;
  `scripts\release\collection-page.js` holds it to `collection.json` (every
  mod it names installed, nothing `notSaid` lists, real headings, the same
  `revision`), and `tests\test-4537-collection-page.js` runs that in the
  gate. Changed by hand, and read again in the pull request that moves
  `collection.json` to a new revision.
- `client-runtime-page.md`: the text the Thornswood Client Runtime's page on
  Nexus Mods (mod 192762) should carry: the files and versions of the pinned
  1.0.1 download, its credits and licence texts, and the shader compiler's
  Windows SDK terms (issue #4596). `tests\test-4596-runtime-revision.js` holds
  it to `THIRD-PARTY.md`'s 1.0.1 inventory and to `collection.json`. Changed
  by hand; nothing sends it to Nexus yet.
- `collection-permissions.json`: what each mod in the Nexus collection says
  on its own page's Permissions and credits about being put in a collection,
  one entry per Nexus mod of the revision `collection-plugins.json` is, with
  the files and plugins it brings, when the page was read, by whom, and the
  page's own words (issue #3649). `collections` is `allowed`, `not stated` or
  `not allowed`; Thornswood's own two mods are `ours` and need no reading.
  Only a line against being in a collection is `not allowed`; one against
  uploading or redistributing the files is `not stated` (Patrick, 27 Oct,
  q-3649-no-upload-lines).
  Nexus added two terms to its list of permissions in late 2026: `AI
  Modification & Training permission` and `Forks/Parallel versions
  permission`. A page that shows the list shows both, so a reading of one
  copies both, and the test fails a reading since 20 Dec 2026 without them
  (#10518). A page with the author's own instructions in place of the list
  shows neither.
  What makes a reading `allowed` (#4190): the page grants the mod's own
  files more than a collection asks, in one of three ways the reading
  records. `licence`: an open licence covering all of the mod's own files,
  named on the page or in a licence file the page points to as its terms;
  one the page only points to also says where it is (`at`) and who opened
  it and when (`by`, `read`). `upload`: the page's Upload permission line
  lets the files go to other sites, with or without credit. `grant`: the
  page's own words letting anyone do anything with the files, copied as
  they stand in a term. A licence for part of the mod (a program but not
  its assets) is none of these, nor is "open source" with no licence named.
  Any other reading is `not stated`. `collection-permissions.js ruled()` is
  the same rule, and the record's own shape check fails a reading it does
  not give; `allowed` and `not stated` both pass a revision, so the rule
  says what a reading means and lets nothing new through.
  An entry that is not a Nexus mod (a bundle packed into the collection's own
  archive, or a direct, browse or manual one) goes in `others`, by its source
  type and its name, with `ours` or a reading held to the same rule (#4278);
  check refuses one the list does not have, has not read, or reads as not
  allowed.
  `node scripts\release\collection-permissions.js update <collection.json>
  --revision <n>` takes the list of mods from a new revision and keeps every
  reading, so a new mod comes in unread. `New-NexusRevision.ps1` makes and
  publishes no revision with a mod that has no reading or whose page says no,
  and `scripts\tests\test-collection-permissions.js` fails on a page not read or a
  plugin from a mod the record does not list. The pages answer a cloud
  session with a 403, so they are read in a browser on One.
- `truehud-recent-loot.md`: where TrueHUD reads its recent loot settings,
  each key with the source's fallback value, and what the mod's page lets
  Thornswood do with its files (#6019). The values are from the source, not
  yet checked against the Nexus archive. No script reads it.
- `collection-dropped.json`: the plugins a server may stop loading when it
  moves to the revision `collection-plugins.json` names, because that
  revision takes them out, each with why every form it added can go from a
  running world (issue #4069). `Deploy-DevGamemode.ps1 -LoadOrder
  -FromRecord` lets its order leave out these and no other plugin the
  running server loads, and only while the two name the same revision.
  Changed by hand in the pull request that moves the records to a new
  revision.
- `creation-plugins.json`: the free Creation Club plugins the servers and
  everyone who plays load, by name, size, sha256 and sha1, in Skyrim.ccc's
  order: since 22 Dec 2026 `ccBGSSSE001-Fish.esm` only (Patrick, 14 Dec:
  Fish loads, Survival Mode does not). The game loads them straight after the five masters, so
  each moves the plugins after it up one index on a world already keyed;
  `docs\LOAD-ORDER-MOVE.md` says how that world is kept.
  `scripts\mods\CreationPlugins.ps1` reads it, and
  `tests\test-load-order-move.ps1` holds it to `skyrim-files.json` and
  `collection-plugins.json`.
- `collection-revision-6-rule.json`: the plugin rule passed to
  `New-NexusRevision -Rule` for collection revision 6, putting cheddars_mashups.esl
  after RaceCompatibility.esm (#3649, #4070, #6299).
- `hold-places.json`: the buildings that are a hold's own and only its steward
  claims (temples, Halls of the Dead, guard buildings, working buildings,
  guild homes), the places nobody claims, and the hold of a gate on a road far
  from any of its buildings, by hand (#9586).
  `scripts\dev\Build-HoldPlaces.py` reads it and stops when one is not so any
  more.
- `load-order.json`: the load order the servers run and every content
  build reads, at the revision `collection-plugins.json` names, the five
  masters first and `Thornswood-Last.esp` last (issue #5191). A plugin a
  revision adds goes on the end of its kind and none moves to another index
  (`docs\LIGHT-ORDER-DRIFT.md`), but for a Skyrim.ccc plugin
  `creation-plugins.json` names, which goes in straight after the masters,
  where the game loads it (`docs\LOAD-ORDER-MOVE.md`). Until 16 Nov 2026 the order was
  `game\data\npc-population.json`'s, a table the box's build writes, so a
  build read it back from the build before. `scripts\mods\Set-LoadOrder.ps1`
  writes it in the pull request that moves the records to a new revision,
  and `tests\test-5191-load-order.ps1` fails while it is another
  revision's.

## The box, GitHub and Cloudflare

What each of these should be, read against the real thing by the script
named. Names only: no secret or token is in any of them.

- `runner-isolation.json`: what a runner account on the VPS must not reach
  (production paths, groups), the crash dump folder it may only write, the
  age limit for files left in its temp folder, and differences agreed as
  intentional. `scripts\vps\Check-RunnerIsolation.ps1` compares the runners
  against it (issue #2161). It also names the only workflows that may run on
  `pull_request_target` and the limits each keeps to, which
  `tests\test-1306-pr-workflow.js` reads too (#5111).
- `pr-build-runners.json`: which runners take the pull request build's
  fallback, on the box and on One (#4010, #3860).
  `scripts\deploy\Set-BuildRunners.ps1` makes GitHub's runner labels match
  it, and Install-Runner.ps1 registers a listed runner with the label. The
  box's build cap, `build-runners.json`, went once no build ran on the box
  (#5119, #7528).
- `remote-commands.json`: every call under `scripts\` that reaches the VPS
  (ssh, scp, Invoke-ThornswoodRemote and its wrappers, Remote.ps1), what it
  sends, and the class it needs: a gate verb, admin, or transport. Read from
  the code; the ops repo's `DEPLOY-IDENTITIES.md` section 2a is its summary.
  `tests\test-remote-command-map.ps1` fails when a remote call has no row or
  a row has no call (issue #2182). A row names its call by script, function,
  command and an anchor, a line of text from the call (or just above it),
  never by its place in the file, so a call put in elsewhere moves no row
  (#2498).
- `prod-parity.json`: what the VPS should look like (which ports listen
  where and as which program, each task's account and triggers, the
  services' accounts, which live files must match which repository file, the
  TLS margin, environment variables that must not be set) and the
  differences agreed as intentional, each with its reason.
  `scripts\vps\Check-ProdParity.ps1` compares the box against it (issue
  #2165).
- `github-apps.json`: what each GitHub App that works on Thornswood's
  repositories may do, permission by permission and event by event, each
  with its reason. Every night `scripts\dev\Check-AppPermissions.js` checks
  the full catalog and reads every public registration from GitHub.
  Patrick can run it with `-Private` and his local GitHub sign-in to
  check private registrations. He changes App permissions after a pull
  request updates this file.
- `github-repo-settings.json`: the rulesets, vulnerability reporting,
  immutable releases, secret scanning, auto-merge and merge methods of this
  repository, the engine fork and the ops repository (#3683, #3691). After a
  merge, `scripts\deploy\Set-BuildRunners.ps1 -RepoSettings` has the box's
  admin service make GitHub match it.
- `github-settings.json`: this repository's Actions settings, environments,
  and the names of its secrets and variables (#3534).
  `scripts\deploy\Check-GitHubSettings.ps1` reads GitHub and names every
  difference; a change is a pull request to this file and the change on
  GitHub together.
- `repo-about.json`: what GitHub shows in this repository's About box: the
  line under its name, the website and the topics (Patrick's A, 26 Oct 2026,
  #3682). After a merge, `scripts\deploy\Set-RepoAbout.ps1` has the box's
  admin service make GitHub match it.
- `cloudflare-pages.json`: the Cloudflare Pages project that serves the
  site's plain pages from Cloudflare at its pages.dev address (#5190): built
  by Cloudflare from this repository with `scripts\deploy\Export-Pages.js`,
  no custom domain (thornswood.net stays the box's).
  `tests\test-5190-pages-export.js` holds it to the script.
- `cloudflare-cache-rules.json`: the cache rule on the thornswood.net zone
  that lets Cloudflare's free plan keep the site's public pages, and only
  those (#5190). The site marks each public page with
  `Cloudflare-CDN-Cache-Control` and nothing else; the rule caches only what
  is marked. `tests\test-5190-cloudflare-cache.js` holds its paths to
  `PUBLIC_PAGES` in `site\server.js`.
- `cloudflare-tunnel.json`: the Cloudflare Tunnel the site reaches
  Cloudflare through (#5334): the account, the zone, the tunnel's name, the
  cloudflared release by SHA-256, the tunnel's routes to Caddy on
  127.0.0.1:443 and the two DNS names with the box's address.
  `scripts\deploy\Install-Tunnel.ps1` reads it and makes Cloudflare and the
  box match it, and `Renew-SignalCerts.ps1` takes the zone from it; nothing
  writes it. A new cloudflared is its version, URL and
  SHA-256 changed together, from the release page.
- `mongodb.json`: the MongoDB the game servers keep their worlds in (#6237):
  mongod, the database tools and mongosh, each by version, URL and SHA-256
  from MongoDB's own download records, the address and port mongod listens
  on (loopback only), its cache, and the user each game server, the backup
  and the admin signs in as. `scripts\deploy\Install-Mongo.ps1` reads it and
  makes the box match it; nothing writes it. A new version is its URL and
  SHA-256 changed together, and the server stays on the 8.0 series the
  engine's driver is held to.

## Provenance notes

Each of these says how one engine build was made when it was not a plain
build of the pinned commit: which files were built again, which kept the
bytes of an earlier build and why that is the same source, and what was run
to check it. They are evidence for the records above at the commit each
names, and each file is named by a hash of its own, not by that commit. No
script reads them.

No provenance note names the fork commit the records pin today (the
`forkCommit` of `client-build.json`), so none backs
the current pin, and `THIRD-PARTY.md` and `site\data\site\credits.md` point
at none. A new note is written only for a build that is not a plain build of
its commit.

- `client-provenance-e84a91f1.md` (fork commit 4952dbb6),
  `client-provenance-663686af.md` (e0135f5a),
  `client-provenance-6725fc77.md` (df1a6c39) and
  `client-provenance-df2ae1f1.md` (d6c99400): the six client files at those
  fork commits (30 September to 2 October). The d6c99400 note sends you to
  the df1a6c39 one by that commit's name; it is
  `client-provenance-6725fc77.md`.
- `creation-clothes-provenance.md`: the client and SkyrimPlatformImpl.dll
  built for the starting clothes in character creation (fork commit
  bd1d80e2, 3 October).
- `merchant-runtime-provenance.md`: the server module built for merchant
  settlement, and why the six client files kept their e6534129 bytes (fork
  commit a247ef27, 4 October).

`client-inputs-4952dbb6.json`, the hashes of the cached build inputs behind
`client-provenance-4952dbb6.md`, was removed on 5 October (issue #1347):
nothing read it, the engine has been pinned to other commits since, and it
named folders on the machine that built it. It is in the history at 9e4ba70.

A record a script writes is changed only by running that script, in the same
pull request as the build, the fork commit or the measurement it describes.
One no script writes is changed by hand in a pull request, as its entry
says. `scripts\tests\test-4377-records-readme.js` fails on a file or folder here
that this readme does not name, on a name here that is not a file, and on a
control character in it.
