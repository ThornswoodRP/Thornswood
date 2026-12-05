# scripts/oneoff

Scripts that did one job once, kept rather than deleted. None of them is part
of a release or a deploy. The table names the tests that use scratch
repositories and fixtures to run the history, asset, feed and FormID
scripts, and the join card test that runs the art generator (#4551).

Other harnesses check the retired scripts and their documentation.

- `tests\test-hand-install-retired.ps1` and `scripts\tests\test-bodies-retired.ps1`
  check the retired installers' refusals and table rows.
- `tests\test-4740-mods-folder.ps1` checks the nine moved installers, and
  `tests\test-4811-dead-record-scripts.ps1` checks the two retired record scripts.
- `tests\test-4215-stops-next-step.js`, `tests\test-4688-one-load-order-rule.ps1`
  and `tests\test-sunhelm-gone.js` read installer source. The service principals
  test, `scripts\tests\test-2578-service-principals.ps1`, reads `Fix-Voice.ps1`.
- `tests\test-4346-secrets-one-reader.ps1` reads `Undo-DiscordBuild.ps1` and
  `Add-SkyrimUnbound.ps1` for the one secret prompt they share, and
  `tests\test-5165-checkout-moves-engine.ps1` holds `Reset-History.ps1` to its
  reason for not moving submodules (#4338).
- `tests\test-4535-rebuild-record.js` reads the collection rebuild page, which
  names `Fix-QuickLoot.ps1`, `Enable-MCM.ps1` and `Add-McmShortcut.ps1` as
  retired here.

Taking a script out of this folder means taking it out of each test named for
it above or in the table, in the same change. `tests\test-4338-oneoff-readme.js`
fails when a harness reads a script here and this page does not name it.

The first scripts moved here from `tools\` on 25 September. The nine retired
installers moved from `scripts\mods` in #4740.

They were written to sit in `tools\`, which is gone since 29 September, and
some of them reach the scripts beside them from there, so a script taken out to
run again needs its paths pointed at `scripts\<area>` first. Most of them were written for the old layout (the old build folder, the
build before the own game folder) and would do the wrong thing on a machine
set up today. Read the header before running anything.

| Script | What it did | Why it is here |
| --- | --- | --- |
| `Add-SkyrimUnbound.ps1` | Installed Skyrim Unbound Reborn into the old build and published. | The collection installs Unbound now. **It refuses to run** (#1179). |
| `Run-Everything.ps1` | Ran the old Add-* installers in one go and published once. | The collection installs the mods now. **It refuses to run** (#1179). |
| `Fix-Voice.ps1` | Got the voice service running on the VPS on 13 September. | `Install-Voice.ps1` does that job, and takes off the boot task this one left, which started voice with no auth. **It refuses to run** (#2008). |
| `Check-RosterScript.ps1` | Parsed the roster script before it was sent. | Named a path on one machine; `Check-Roster.ps1` is the live one. |
| `Add-TempleRespawn.ps1` | Installed Respawn - Death Overhaul. | That mod is out (the known issues page). **It refuses to run.** It throws at the top rather than putting a plugin back that no live load order carries. |
| `Add-JContainers.ps1` | Installed JContainers for SunHelm's meters. | SunHelm is out. **It refuses to run** (#768). |
| `Remove-FomodLeftovers.ps1` | Cleaned up after the 13 September body mod install. | Done. |
| `Fix-PluginProblems.ps1` | Removed CFTO-JK-Patch.esp and RaceMenuPlugin.esp. | **Do not run it.** The JK's patch went into the collection on 15 September, so this would now take out a plugin that belongs. **It refuses to run** (#1179). |
| `Add-Accuracy.ps1` | Hand-installed Core Impact Framework and Accuracy, then Shipped. | The collection installs them now. **It refuses to run** (#1179). |
| `Add-Bodies.ps1` | Poured the CBBE, 3BA, HIMBO and The New Gentleman bodies, the skeleton and CBPC into Game\Data. | It put the nude female body back over the build on every run, and wrote through Vortex's hard links into its staging copy. The bodies come from the collection. **It refuses to run** (#405). |
| `Add-CartTravel.ps1` | Hand-installed CFTO and its JK patch, rewrote the plugin lists, then Shipped. | The collection installs them now. **It refuses to run** (#1179). |
| `Add-McmShortcut.ps1` | Hand-installed MCM Shortcut NG, then Shipped. | The collection installs it now. **It refuses to run** (#1179). |
| `Enable-MCM.ps1` | Cleared SkyUI_SE.esp's light flag so MCMHelper.esp could load. | The collection's load order settles that now. **It refuses to run** (#1179). |
| `Fix-MaleBody.ps1` | Moved the slotted HIMBO male body aside in Game\Data. | The collection's meshes settle that now. **It refuses to run** (#1179). |
| `Fix-QuickLoot.ps1` | Switched MCMHelper.esp on in server-settings.json and plugins.txt. | It is on in the collection's load order on both sides now. **It refuses to run** (#1179). |
| `Remove-Plugin.ps1` | Took one plugin out of the build by hand. | A plugin leaves through a collection revision now. **It refuses to run** (#1179). |
| `Set-UnboundMenu.ps1` | Swapped Skyrim Unbound's MCM script between the locked and the full menu. | The locked script ships with the build now. **It refuses to run** (#1179). |
| `Install-Emotes.ps1` | Copied the emote wheel from `tools\emotes` into a game folder. | The wheel is `game\plugins` and `game\ui` now, and `Go.ps1` installs it; the copies it read were 13 September's and are deleted. |
| `Revert.ps1` | Put one day's game folder back after MCMHelper.esp shifted the load order. | Done, and it read the same deleted copies. Today it would switch off MCMHelper.esp, which the collection carries, and remove the live voice plugin. **It refuses to run** (#4713). |
| `Undo-DiscordBuild.ps1` | Reverses, from Discord's audit log, what the bot changed when Apply-Discord.ps1 was run on 25 September only to make a webhook that already existed. | Made on 25 September to be run once; it lists first and changes nothing without `-Apply`. |
| `Reset-History.ps1` | Replaced the repository's history with one commit of main's files, kept the hotfix branch live was built from, deleted the other branches, and saved the old history to a bundle first (issue #567). | Done on 25 September (#567). Run again, it would replace main and delete every other branch. **It refuses to run** (#4745). `scripts\tests\test-reset-history.ps1` checks the refusal. |
| `Copy-ReleaseAssets-ToSite.ps1` | Copies every download both live feeds name from Thornswood-Releases to the site's `/feed[-dev]/assets/<sha256>`, checking each against the feed's sha256, so updates come from thornswood.net (issue #897). | Made on 28 September to be run once, by Patrick; `-Check` first. It never writes a version.json: the next Ship on each channel, or `Repair-Manifest.ps1 -MoveToSite` and the remirror, moves the urls. `site\tests\test-site-assets.ps1` runs it against a local copy of the site. |
| `Move-FeedStore-ToVps.ps1` | Copies each channel's release baseline (`published.json`) and every launcher version its history named from the Thornswood-Releases clones to the VPS store beside the feed (`C:\Thornswood-Docs\feed` and `feed-dev`), reads them back byte for byte, and saves the whole repository as a git bundle under `%LOCALAPPDATA%\Thornswood\feed`, so Thornswood-Releases can be deleted (issue #907). | Made on 28 September to be run once, by Patrick, after the last Ship made with the clone-based scripts; `-Check` first. It refuses when the site's feed is not the clone's, the clone has anything uncommitted or unpushed, or the VPS already holds a different baseline. It never writes a clone or a version.json. `tests\test-feed-store.ps1` runs it against scratch clones. |
| `Move-LightFormIds.ps1` | Moves the light plugin form ids a world stored under each client's own light order (the head parts measured in docs\LIGHT-ORDER-DRIFT.md) to the server's light order, by plugin and local id (issue #1715). | Made on 5 October to be run once, by Patrick, on a copy of each world taken with its server stopped, after the engine that loads light plugins is deployed; a dry run first, `-Write` keeps every record it changes as it was. It refuses a server's own folder and moves only the ids its plan lists, so a second run moves nothing twice. `tests\test-move-light-form-ids.ps1` runs it on scratch copies. |
| `make-join-card.py` | Builds `bot/assets/join-card.png` from `bot/invite-splash-1920x1080.jpg`. | One-shot art generator, run by `bot/tests/test-join-card.py`; was parked in `bot/` and moved here so bot sweeps do not treat it as runtime (#4551). |
| `GourmetFishingVanilla.pas` | The xEdit script that repointed Gourmet's fishing ingredients at vanilla ones (docs\GOURMET-FISHING-PATCH.md). | Applied once; the patched plugin is what ships. |
| `Remove-DeadRecords.ps1` | Deleted the sixteen Writs of the old trade system, and then the rank manuals, from Thornswood-Content.esp on 21 September. | Nothing in the plugin matches its prefix any more (12 November), and its proof that nothing points at a record read the content plugin alone, not the gamemode's form id keys or the plugins that master it. **It refuses to run** (#4811). |
| `Remove-DeadConditions.py` | Took the three charcoal recipes' conditions on the rank manuals out of Thornswood-Content.esp, so Remove-DeadRecords.ps1 could delete them. | Nothing in the plugin matches its prefixes any more (12 November), and its default folder for the plugin was its own. **It refuses to run** (#4811). |
