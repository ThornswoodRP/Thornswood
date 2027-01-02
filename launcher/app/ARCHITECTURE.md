# How the launcher is put together

This page is for somebody opening `launcher\app` for the first time. It says how
the launcher starts, which class owns which files, and exactly what happens
between pressing Play and the game window appearing, with the file and line of
every step. It replaces a finished note about wiring Discord.cs in, which both
long-form documents used to point at as if it were this page.

## Which install this describes

Thornswood's own game folder, the settled design since 18 Sep. The game runs
from `<Root>\Game` (`C:\Thornswood\Game`, on the main and dev channels
alike since #5608), which OwnGame made from what
Vortex deployed into the Steam copy: big files as hard links, anything another
program rewrites in place as copies. It takes three kinds of file and nothing
else (#1232): Skyrim's own, by the pinned build's list, Vortex's, by Vortex's
record, and Thornswood's own, by its records; a mod the person put into the
Steam copy by hand stays there. In this shape `Paths.Collection` is false
and `Paths.Game` is `<Root>\Game`.

The older shared shape, where there is no `<Root>\Game` and the game would run
out of the Steam copy (`Paths.Collection` true), is still in the code for one
reason: so the launcher can recognise it and refuse to Play from it (step 3
below). Where a step behaves differently in that shape, the page says so in
one line. Nothing here describes it as something to run, and the two shapes
must never be mixed in one release.

Until the folder is made there are two ways in (#1226), chosen in the install
window (the launcher's first start, #4824). With Thornswood's own folder
ticked, the install (InstallSteps.cs) puts Thornswood's game files in
`Profile\Payload` and writes nothing into the Steam copy;
`Paths.OwnFirst` is true and `Paths.Game` is `Profile\Payload`, so every writer
below lands there, and Make takes it into `<Root>\Game` and removes it. Not
ticked, they go into the Steam copy with `Profile\installed-into-game.txt`
and `Paths.Game` is the Steam copy, as it always was; once the folder is made,
the next start takes Thornswood's files back out of the Steam copy, once
(`OwnGameClean.cs CleanSteamCopy()`).

`<Root>` is the install folder and `Profile` means `<Root>\Profile`. Every file
named below is in `launcher\app` unless the path says otherwise.

## Reading the references, and keeping them true

A reference looks like `ShellPlay.cs:167 Play()`: the file, the line, and the
name found on that line. A name ending in `()` is where that method is
declared. A name without them is the line that calls it, sets it, or wires it.

Lines move every time somebody edits a file above them. The name is the
anchor: if the line has moved, search the file for the name. Run
`node launcher\tests\test-architecture.js` and it prints where every moved reference is
now. It fails when this page names something that is no longer in its file,
or lists the steps of one method in an order the code no longer runs them in.
A line that has only moved is a NOTE, never a failure, however far it moved:
where a name is on more than one line, such as a method's declaration and a
call to it, the harness follows the one that moved with the references around
it, not the nearest.

Whoever changes a step on this page changes the page in the same pull
request. The Play sequence changes more than anything else here, so that is
the part to check first.

## 1. Starting up

### What the exe is

`scripts\release\Build-Launcher.ps1` runs `dotnet publish` on
`launcher\app\Thornswood.csproj` for win-x64 with Native AOT (#4823): every
`launcher\app\*.cs` and the compiled window are turned into native code, with
the .NET runtime and every library the project names linked in, so
`Thornswood.exe` needs nothing installed on the PC, no .NET and no WebView2.
Beside it go the native libraries Avalonia draws with (`libSkiaSharp.dll`,
`libHarfBuzzSharp.dll` and `av_libglesv2.dll`), which are DLLs of their own
and not linked in. It embeds, as resources: the emblems, the full Play backdrop
(`launcher-banner.jpg`) and its animated version (`launcher-banner.webp`), the
icons, the `Thornswood.ini` template from `launcher`, and
`records\client-build.json`, `skyrim-files.json`, `ui-gone.json` and
`generated.json`. The project file lists them, by the name the code asks for.
There is no ui.xaml, no voice page and no WebView2 or NLayer DLL to embed any
more: the window is compiled, voice is the launcher's own code, and NLayer is
a NuGet package compiled in like the rest.

A merge release packs that folder with Velopack (#4825,
`.github\workflows\merge-release.yml`): one package with the launcher and
Thornswood's game files, which Velopack's Setup.exe installs and the launcher
updates from (Velo, section 2). A launcher published by hand into a test root
is not a Velopack install and never updates itself.

### The compiled window

The window is `launcher\app\MainWindow.axaml`, compiled with the launcher
into the `MainWindow` class (`MainWindow.axaml.cs`), and `App.axaml` is the
application, which loads Avalonia's Fluent theme and nothing else
(`App.axaml.cs`). Every `x:Name` in the markup is a field of `MainWindow`, so
a control renamed there and not in the C# is a build error. The window has no
logic of its own and no event handlers in its markup. Its code file adds only
the two moments Shell waits for that Avalonia's `Window` does not name the way
WPF's did: `ContentRendered`, once, when the first frame with everything on it
has been drawn, and `StateChanged`. So:

- `Shell.cs:743 Bind()` takes each named control from the window's generated
  fields (`win.BtnPlay` and the rest) and keeps it in a static field.
- `Shell.cs:2186 Wire()` attaches every handler in code.
- `Shell` is therefore a static class, not a `Window` subclass, and it is
  split across every file that declares `partial class Shell`: Shell.cs,
  Pages.cs (the read-only pages), ShellOwnGame.cs (the game folder card and
  offer), ShellSteamUpdates.cs (the question about Steam's Updates setting at
  the start), ShellUninstall.cs (the launcher as Windows' Uninstall button
  opens it), ShellProgress.cs (the Play button as a progress bar),
  ShellScanFix.cs (Scan and Fix on Diagnostics), ShellUpdate.cs,
  ShellChars.cs, ShellPlay.cs, ShellNews.cs, ShellCollection.cs,
  ShellVortexWatch.cs, ShellAudioSettings.cs, Waiting.cs and Stall.cs.

  Opening Settings also refreshes the active recording-input list through
  `Mics.All`. `AudioDevicePicker` keeps an unavailable saved input selected;
  only an explicit selection saves `Config.MicrophoneName` through the usual
  config save path. It does not replace a running audio worker. The choice
  applies after restarting the launcher.

Message boxes use the active launcher's or installer's themed overlay in
`AskBox.cs`. `Ask.cs` awaits the response for confirmations, and dialog calls
from worker threads marshal to the window's dispatcher. Windows' own
message box is available while no visible overlay host exists, including
startup failure and a minimized launcher during a game.

### The startup order

In the order Main and Run take it. Everything happens on the window's thread
unless it says a pool thread.

| # | Where | What it does and what it leaves behind |
|---|---|---|
| 1 | `Shell.cs:203 Main()` | First `Shell.cs:207 Velo.Start`: when Velopack runs the exe to tell it about an install, an update or an uninstall, Velopack answers and the process ends there (`Velo.cs:52 Start()`). Then a mutex named for this install folder (`Shell.cs:307 MutexName()`), so the main and dev builds can both be open. A second copy of the same build says so and exits. Anything thrown out of Run is appended to the install's own `Profile\launcher.log` as COULD NOT START (Paths as Run made it; made from the recorded install only when Run did not get that far). Unless the window's own check already staged one, `Updater.AfterFailedStart` then asks this install's channel for a newer launcher with no window, fetches and checks it like any other and stages it, so a launcher whose window cannot open still reaches the one that fixes it (2 Nov 2026). With a newer launcher staged no box is shown, since a box held open keeps the process up and the newer one waits behind it; it goes in as the process ends and starts by itself. Only a start nothing newer can mend gets the box. After Run returns, `Shell.cs:296 Velo.ExitApply` is the last line: an update downloaded and checked while the launcher ran goes in now (Velo, section 2). |
| 2 | `Shell.cs:334 Run()` | Reads `-root` and `-uninstall` off the command line, then `Shell.cs:346 AppBuilder.Configure` sets Avalonia up without starting it, since no window can be made before that; Run keeps the message loop to itself (row 27). |
| 2a | `Shell.cs:361 Velo.InstallRoot` | The folder the install recorded beside Velopack's own (InstallPlace.cs), else `-root`, else the folder above the exe's. On the first start after Velopack's Setup.exe there is none, so `Shell.cs:367 installing.Show` opens the install window (InstallWindow.cs, #4824) and `Shell.cs:368 Pump` keeps it answering until it closes. Closed without installing, Run returns and the launcher ends. After success, setup keeps its next steps and focuses Close, then returns the installed folder when closed. Not on a start to uninstall. |
| 3 | `Shell.cs:373 Paths.Init` | `Paths.cs:71 Init()` works out Root, Game and every Profile path, and `Discord.Folder` is set to Profile at once, since `YourSettings.TakeLauncher`, before the window is made, already asks whether this copy is linked (before 29 Nov 2026 it was set in Bind, so an install outside C:\Thornswood read no ticket and said Not linked every start). Making the game folder runs it again for the new folder (`ShellOwnGame.cs FolderWork`), so the first setup's Fix runs in that folder in the same run, and the setup restarts the launcher once at its end, into a newer launcher when there is one (`ShellScanFix.cs FirstSetupRestart`, #5937). Then `Shell.cs:377 LocalKeep.Tidy` cuts `Profile\launcher.log` to its last 30 days and deletes support zips in `Profile\Reports` older than that (`LocalKeep.cs:44 Tidy()`, #3679), and takes away what the old menu music browser left, `Profile\MusicBrowser` and `Profile\Music\menu-music-host.html` (`LocalKeep.DropOldMusic`, #4814), before anything else writes the log. Terms acceptance starts false until the window can check it. |
| 4 | `Shell.cs:384 Config.Load` | Reads `<Root>\config.json` (`Config.cs:356 Load()`). Then `Stats.Load` reads `Profile\stats.txt`. |
| 5 | `Shell.cs:391 MainWindow` | Makes the compiled window. |
| 6 | `Shell.cs:393 Bind` | Takes the controls. |
| 7 | `Shell.cs:394 Themes.Apply` | Colours from config.json's theme. |
| 8 | `Shell.cs:395 Wire` | Attaches every handler, including the Play button, calls `WirePages` and `WireOwnGame`, and starts the two second timer (`Shell.cs:2513 DispatcherTimer`). |
| 9 | `Shell.cs:396 BuildThemeRow` | Then `Shell.cs:397 BuildThemeEditor`, `ShellDisplay.cs BuildDisplay`, `Shell.cs:399 BuildStatRow`, `Shell.cs:400 BuildPathRows`: the theme buttons and the colour editor, the display rows on Settings, the strip of figures from `Profile\stats.txt` (time played, sessions, last played, last update), and the install and game folder rows. They draw controls and write nothing. |
| 10 | `Shell.cs:406 OpenForUninstall` | Only when Windows sent `-uninstall`, which is what Uninstall under Installed apps runs. `ShellUninstall.cs:51 OpenForUninstall()` stops the two second timer before it has ticked, stands down the game folder check, opens on Settings with the Uninstall button in view, and runs the message loop itself. Run returns from here, so no row below this one happens: no update check, no server scan, no client repair, no voice, and the Installed apps entry is not written again. |
| 11 | `Shell.cs:408 RefreshDiscord` | The Discord card, then `Shell.cs:411 PullDiscordAvatarIfNeeded` and `Shell.cs:412 ShowPage`, which opens on Play. |
| 12 | `Shell.cs:417 Register.Ensure` | Writes this install's entry under `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall` (`Register.cs:78 Ensure()`). |
| 13 | `Discord.UseConfig` | Sets the configuration for the readiness checks in the session report. |
| 14 | `Shell.cs:436 AutoJoin.Ensure` | Makes `Game\Data\Platform\Plugins\skymp5-client-settings.txt` when there is none (`AutoJoin.cs:52 Ensure()`). |
| 15 | `Checks.GameStillRunning` | A running game keeps its original session ID and start marker. If the game already ended, `Discord.CapturePendingLogs` captures the old files before Play can truncate them. The upload runs in the background. |
| 16 | `Shell.cs:463 Leaks.Clean` | Deletes the one sign in file a 16 Sep installer shipped, matched by hash, and, in Thornswood's own folder only, each mod menu setting, window layout and note of the machine that ships that the dev records of 28 and 29 Sep handed out, while it is still the bytes they handed out (#1252). A pool thread runs `OwnGame.CleanSteamCopy`, which once the folder is made takes Thornswood's files out of the Steam copy, once, and removes a leftover `Profile\Payload`. Then `Shell.cs:472 ThornIni.Ensure` writes `Game\Data\SKSE\Plugins\Thornswood.ini` from the template if it is missing. Before the folder exists and when no downgrade is needed (`SteamUpdates.LooksAtStart`), `Shell.cs:474 HoldSteamUpdatesOnStart` logs Steam's Updates setting for the Steam copy of Skyrim and sets it when it does not hold the version (see SteamUpdates below). |
| 17 | `Shell.cs:476 Keep.Unpark` | Puts back plugins a crashed session left parked. Then `Shell.cs:480 Keep.Seed` fills `Profile\Keep` from the records of the files Thornswood wrote for files it has no copy of yet. |
| 18 | Not here since #10481 | The game's resolution used to be set to the screen here as well as at Play. The Display card's choices are written at Play only (`WriteDisplay`, below). |
| 19 | `Shell.cs:502 Icons.Ensure` | Pool thread. The shortcut icon follows the exe. `Shell.cs:519 ClearLeftovers` (pool) ends a windowless Skyrim over three minutes old. `Shell.cs:533 Uninstall.DropScratch` (pool) deletes the installer's leftover `Thornswood-setup` folder. |
| 20 | Not here since #4726 | The mod check, `StartupCheck` in Shell.cs, used to run here. It asks the server for its plugin list and reads every plugin's bytes, and before the window is on screen OffThread (Waiting.cs) runs its work on the window's thread, so a slow or down server kept the window off the screen. The window goes up first, its status line saying `Checking your mods against the server.` (row 27), and its first frame starts the check (row 24): `RunScanAsync`, which is `Verify.Run` against the server's manifest and Upkeep's quick checks (#2627), then the Scan and Fix card, awaited off the window's thread with the window held as for any wait. Then DrawStatus fills the checklist (on Diagnostics since #607), the Play summary and the button (see "The gate" below), and `LogFirstStatus` writes the first status line (row 24). A server that does not answer is said, and the start goes on. |
| 21 | `Shell.cs:557 HealClientBackground` | Pool thread, only when the six client runtime files are not the recorded build: `ClientRuntime.cs:223 Heal()` fetches them. Then `Shell.cs:559 StartPing` asks whether the server is up, and `Shell.cs:560 StartGallery` fills Play's spotlight. |
| 22 | `Shell.cs:563 CheckUpdatesBackground` | Pool thread: the launcher check, which asks GitHub for this channel's newest Release (see Updater in section 2). Always: config.json cannot switch it off, and Play shows CHECKING until GitHub's first answer (#937); a check GitHub does not answer frees Play, since only a found update holds it (#5608). Then `Shell.cs:564 StartLauncherPoll` asks again every half hour while the game is not running. |
| 23 | `Shell.cs Voice.Start` | The voice and chat bridge starts with the launcher. Native voice waits for a character to be chosen in running Skyrim. Then `StartMenuMusic` is queued until the window is idle on screen. |
| 24 | `Shell.cs:582 win.ContentRendered` | Once the window has drawn its first frame (MainWindow.axaml.cs), `Shell.cs:584 LogStartTime` writes one line to `Profile\launcher.log`, `Launcher start: the window was on screen <s> s after the launcher started, on launcher <version>.`, timed from the process's own start (#3534); the weekly review totals them with `scripts\vps\Read-LauncherStarts.ps1`. Then `Shell.cs:586 StartupCheck` runs the mod check (row 20). Once it has said Ready or what needs attention, `LogFirstStatus` writes `Launcher start: the first status was on screen <s> s after the launcher started, <s> s of it the mod check, on launcher <version>.`, once a start (#4726); the weekly review totals that line too (#7257). When `Velo.Restarted` says Velopack started this launcher straight after putting an update to it in, `AfterLauncherUpdate` brings the shortcut icons up to date on a pool thread (`Icons.Ensure`) and then, in Thornswood's own folder, Fix runs as it does after any update (`RunFix`, #3201), so the update that restarted the launcher ends the way Install now does, and after the mod check rather than beside it. Every other start skips that. Last, `Shell.cs:599 Ask.Owner` gives message boxes the window. |
| 25 | `Shell.cs:603 WindowFit.Keep` | The window inside the screen's work area at any display scale (#463), then `Shell.cs:604 CentreOnMainScreen`. |
| 26 | `Shell.cs:623 win.Closed` | Ends the message loop when this window closes, whatever else is open. `Shell.cs:630 Dispatcher.UIThread.UnhandledException` logs a fault, with each frame's offset into the native exe, and keeps the launcher up. `Shell.cs:663 StartStallWatch` logs when the window stops answering. `ShellLook.cs:13 CheckTerms()` checks the accepted record and asks about any page that changed after the launcher window opens. |
| 27 | `Shell.cs:692 win.Show` | The launcher window goes on screen, and `Shell.cs:694 Dispatcher.UIThread.MainLoop` is the message loop. Run does not go past it until the window closes; then voice, presence and the hold are let go (`Shell.cs:696 Voice.Stop`), and Main ends with the update waiting, if any (row 1). |
| 28 | `ShellOwnGame.cs:49 OnceOnScreen` | Once the window is on screen: `ShellOwnGame.cs:102 OwnGameAtStart()` refreshes the game folder by itself when Vortex has deployed since it was made (`OwnGame.cs:1197 NeedsRefresh()`), or offers to make it in the shared shape. When Vortex deploys into a Thornswood game folder it logs why nothing is refreshed and what to do (`OwnGame.RefusedSource`). Play also asks that same test now, through `OwnGameRefreshIfDue`. When the launcher closed between the make and its Fix (an update going in, or a close by hand), the next start's `OwnGame.TakeFixAfterMake` finds the note the make left in `Profile\OwnGame\fix-after-make.txt` (deleting it as it reads it) and Fix runs whole, after the bring-up-to-date when one is due (`RunFix(false, false, true)`, #5937): Thornswood-Last.esp and the other files made from the game, the plugin list in the server's order, and the animation and body files, so an install ends with no press of Fix. |

An install made before the terms lock has no Profile\accepted.json. Run asks
before it reads config, unless it was started to uninstall, and returns
without opening when the three boxes are not ticked. A record already on disk
is checked again from a pool thread once the window can show the same boxes
(row 26), and declining that change closes the launcher.

### Threads

There is one window thread, Avalonia's UI thread. Anything that waits on the
network or a large file runs on a pool thread and comes back with
`Dispatcher.UIThread.Post`. `Log` (`Shell.cs:1075 Log()`) writes a control as
well as `Profile\launcher.log`, so it throws off the window's thread; code on
a pool thread logs through `PresenceLog`, `SafeLog` or `LogOnly`. A caught
exception that nothing acts on goes to `Swallow.cs:26 Note()`, one record in
`launcher.log` from any thread. Every log caller uses `LauncherLog`, defined
beside `Swallow` in Swallow.cs. One gate covers appends, rollover, age pruning
and the report's snapshot. Each UTF-8 file is capped at 4 MiB; crossing that
limit moves the current file to `launcher.log.1`, replacing the previous older
file. An unusually large record spans bounded files without splitting UTF-8
code points. An old unbounded log keeps only its newest 4 MiB on its first
roll. Both files also follow LocalKeep's 30-day rule. There is no log retry.
A refused file write never becomes its caller's exception: fault handlers,
the stall watch and every catch at a Swallow call continue as written. The
record and the refusal reason go to two bounded 4 MiB memory generations for
this session, and the support report appends them to its copy of
`launcher.log`.
`Waiting.cs:53 OffThread()`
runs one piece of work on a pool thread, with the controls off and the wait
cursor up, for its caller to await: the window's own loop carries on while
it runs, and the caller comes back on the window's thread when it is done.
Most of the slow steps in Play, Scan and Fix go through it, so Play, Scan,
Fix and the update are awaited paths (`PlayAsync`, `RunScanAsync`,
`RunFixAsync`, `RunUpdateAsync`), and the buttons and callbacks start them
with `Waiting.cs:105 Begin()`. Until #4582 the wait was `Waiting`, a nested
dispatcher frame that Avalonia refuses during layout, after which the window
thread waited plainly and froze.
`Waiting.cs:124 Pump` runs the message loop until the install window at the
first start has answered, before the launcher's own loop exists; nothing in the
window's own life uses it, since a task is awaited there, Windows' own folder
picker among them (#4582). `Waiting.cs:144 OnceOnScreen()`
runs work once the window is first on screen and laid out. Voice runs on
threads of its own (VoiceSession.cs, VoiceAudio.cs) and never on the window's.
The HTTP requests of the launcher's own go through one shared client
(Http.cs), each with the two waits the old requests had. It keeps no number
of connections per host, so a check-in never waits behind other requests to
the site (#4518, test-4518-checkin-not-queued.ps1). Each of its connections
goes to the address `Reach.cs:321 Open()` looks the host up to, asking
Windows and Cloudflare's resolver at once, so no request stops when this PC's
own lookup fails alone (#8908).

### The two second timer

`Shell.cs:2515 timer.Tick` runs every two seconds for the life of the window,
except in a window opened to uninstall, which stops it before it ticks.
Every fifteenth tick it pings the server. While a game is running it reads the
character choice every tick; no update is looked for until it ends. The tick
that finds the game gone runs the whole close sequence (section 3, "When the
game closes").

## 2. What each part owns

One paragraph per class, naming the files it writes. Profile is
`<Root>\Profile`; Game is `<Root>\Game`.

**Shell** (Shell.cs, Pages.cs, ShellOwnGame.cs, ShellSteamUpdates.cs,
ShellUninstall.cs, ShellProgress.cs, ShellNews.cs, ShellCollection.cs, ShellScanFix.cs, ShellVortexWatch.cs, Waiting.cs, Stall.cs). The window and every flag that
decides the Play button: `playing`, `updatePending`, `updateAnswered`,
`collectionBarUp`, `ownGameBusy`, `doorCheckOut`, and `chosenId`, the
character picked at the game's menu this session. Writes `Profile\launcher.log` through Log and
`Profile\played.flag` at each Play.
While the collection card or the not-confirmed note is up, the two second
tick lists Vortex's state.v2 files and the plugin list (ShellVortexWatch.cs,
#5136); when they change it reads the revision again off the UI thread,
draws the card again, and asks GitHub for the channel's launcher again once
the card comes down, so an update finished in Vortex is picked up with
nothing pressed.

**Paths** (Paths.cs). Every path the launcher uses, worked out once in
`Paths.cs:71 Init()` from where the exe is. `Collection` says which shape the
install is; `OwnFirst` that its own folder was chosen at install and is not
made yet, when `Game` is `Profile\Payload` (#1226); `SteamCopy` is the Steam
copy, read for the game's build before the folder exists. `Skyrim` is the
folder the facts about the game are read from (its exe, the script extender,
their plugins with `SksePluginDirs`): the Steam copy while `OwnFirst`, `Game`
otherwise, and never a path anything writes to (#1235). Owns no files.

**Acceptance** (Acceptance.cs). `Profile\accepted.json`, the same file the
install window writes when the terms, the privacy policy and the rules are
ticked. `Acceptance.cs:113 Ensure()` asks when that file has no complete
record, which is an install made before the lock, and writes that file only
after all three are ticked. After that `Recheck()` asks again only when a
page's text has changed since it was accepted, shows only the changed pages,
and writes their new hash beside the others' stored ones (#2616, Patrick,
16 Oct 2026). Nothing changed asks nothing. The launcher has no age box, so
`Write()` carries the setup's age statement over from the record already
there (`AgeOf()`, #4417), and a record it writes from nothing has none.

**Config** (Config.cs). `<Root>\config.json`, read by `Config.cs:356 Load()`
and written by Save, which locks the file to this Windows account. The
channel (`Channel`, main or dev, which `DevBuild.Switch` sets from the
Server card's Main/Dev switch) and the person's own settings are in it. The
facts about the server are compiled in since #5608, when the update feed
that used to move them went: the collection link (`Config.Collection`), the
site, and the Skyrim build pin (`Config.PinnedExeBytes` and the depots
between the pin's markers in Downgrade.cs). A new collection or pin goes out
as a new launcher.

The thirty-five keys in `config.json` and what reads each:

| Key | Default | What reads it | Set by Settings |
|---|---|---|---|
| `ServerAddress` | `"play.thornswood.net"` | `Config.VoiceSocket()`, `Shell.cs` ping and status checks (through `Reach.cs`), `Checks.cs`, `SkyMp.cs`, `AutoJoin.cs` | No |
| `ServerPort` | `"7777"` | `Config.VoiceSocket()`, `AutoJoin.cs`, `Shell.cs` ping checks, `SkyMp.cs` | No |
| `CollectionUrl` | `Config.Collection` | `ShellCollection.cs` (opens the collection link in browser) | No |
| `ServerFolder` | `""` | `SkyMp.cs` (where it looks for a local server) | No |
| `VoicePort` | `"7778"` | `Config.VoiceSocket()`, `Voice.cs` proximity voice socket port | No |
| `VoiceUrl` | `""` | `Config.VoiceBase()`, `Config.VoiceSocket()`, `Voice.cs` | No |
| `MicrophoneName` | `""` | `Mics.cs` (the device voice opens), `ShellAudioSettings.cs` | Yes (recording input selector) |
| `AudioOutputId` | `""` | `AudioOutput.cs`, `ShellAudioSettings.cs` | Yes (audio output selector) |
| `AudioOutputName` | `""` | `AudioOutput.cs`, `ShellAudioSettings.cs` | Yes (audio output selector) |
| `AudioOutputConfigured` | `false` | `AudioOutput.cs`, `ShellAudioSettings.cs` | Yes (marked when output chosen) |
| `MaxOnline` | `0` | `Shell.cs` (format string for awake count) | No |
| `UpdateBranch` | `"main"` | `Velo.cs`, `Updater.cs` (fallback channel name) | No |
| `Theme` | `"Forge"` | `Themes.cs:Apply`, `Shell.cs` | Yes (theme selector buttons) |
| `CustomColors` | `null` | `Themes.cs:ApplyCustom` | Yes (custom theme color editor) |
| `CustomLight` | `false` | `Themes.cs:ApplyCustom` | Yes (custom theme light toggle) |
| `Channel` | `""` | `Config.cs` (`IsDev`, `BuildName`, `VoiceSocket()`), `DevBuild.cs`, `Updater.cs`, `Shell.cs` | Yes (server card dev switch) |
| `DiscordAppId` | `"1549251507361292418"` | `Discord.cs` (Discord RPC client initialization) | No |
| `SiteUrl` | `"https://thornswood.net"` | `Discord.cs` (presence links), `Shell.cs` | No |
| `PresenceImage` | `"https://thornswood.net/presence.png"` | `Discord.cs` (presence image link) | No |
| `KeepLauncherOpen` | `false` | `ShellPlay.cs` (keeps launcher open instead of minimizing during play) | Yes (checkbox) |
| `CrashSnapshots` | `true` | `CrashDump.cs`, `Shell.cs` (controls full memory crash dumps) | Yes (checkbox) |
| `CrashSnapshotFolder` | `""` | `CrashDump.cs` (folder for crash snapshots) | No |
| `DisplayMode` | `""` | `ShellDisplay.cs` (Borderless, Fullscreen or Windowed; blank until somebody chooses or plays, and then the game's own file is what the card shows) | Yes (buttons) |
| `LockResolution` | `false` | `ShellDisplay.cs` (true when a size was picked, false follows the screen) | Yes (dropdown) |
| `Resolution` | `""` | `ShellDisplay.cs` (the size that was picked) | Yes (dropdown) |
| `FrameLimit` | `0` | `ShellDisplay.cs` (0 is no limit) | Yes (dropdown) |
| `VSync` | `true` | `ShellDisplay.cs` | Yes (checkbox) |
| `MusicOff` | `false` | `Shell.cs` (`StartMenuMusic`), `AudioPlayer.cs` | Yes (music toggle) |
| `MusicLevel` | `"50"` | `Shell.cs` (`StartMenuMusic`), `AudioPlayer.cs` | Yes (volume slider) |
| `VortexGame` | `""` | `Paths.cs`, `OwnGame.cs` (override path for Vortex deployment staging) | No |
| `MakeOwnGame` | `true` | `ShellOwnGame.cs` (whether to make own game folder without prompting) | No |
| `BrowserBackend` | `""` | `Chars.cs` (written to `SkyrimPlatform.ini`), `YourSettings.cs`, `Diag.cs` | No |
| `StopServerOnExit` | `true` | `Shell.cs` (stops local server when launcher closes) | No |
| `AutoUpdate` | `true` | `Updater.cs`, `VeloUpdate.cs`, `ShellUpdate.cs` (downloads and stages updates) | Yes (checkbox) |
| `AutoJoin` | `true` | `AutoJoin.cs`, `ShellPlay.cs` (joins the server from the main menu); `Shell.cs` sets a false back to true at every start | No: forced on, since unticking it left people at a main menu with no way in |

Environment variables and registry reads outside `config.json`:
- Environment variables: `PATH` is read by `SkyMp.cs` to locate `node.exe` when launching a local server; `ProgramFiles(x86)` is read by `Uninstall.cs` as a fallback location for the Steam copy; `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` was previously used when menu music ran through WebView2 before the launcher migrated to Avalonia and native audio.
- Registry reads: `HKCU\Software\Valve\Steam` (`SteamExe`, `SteamPath`) and `HKLM\SOFTWARE\Wow6432Node\Valve\Steam` (`InstallPath`) are read by `Steam.cs` to find the Steam client and Skyrim installation; `HKCR\nxm\shell\open\command` is read by `Checks.cs` to check whether Vortex is registered for NXM links; `HKLM\SOFTWARE\Microsoft\Cryptography` (`MachineGuid`) is read by `Discord.cs` to build the machine identifier hash for join passes; and `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall` is managed by `Register.cs` for the Windows Installed apps entry.
- Command-line switches: `-root <path>` overrides the install root folder, and `-uninstall` opens the launcher in uninstall mode on the Settings page.

**Updater** (Updater.cs, Sync.cs, SyncPackage.cs, UpdateStages.cs,
VeloUpdate.cs, GitHub.cs, ReleaseNews.cs, MainVersion.cs). Every update, held
on GitHub (#5608, Patrick, 11 Nov 2026: the site or the VPS being down may
stop Play but never an update). There is one install and one kind of update:
the launcher's Velopack package for this install's channel, which carries the
game files too. The old update feed on the site (version.json, its packs and
release records, docs\FEED.md) is not read by the launcher any more.

GitHub.cs is the only door to GitHub, without a token (the repository is
public): the Release list, a Release by its tag, a file of one kept on disk
by its tag and name, a package downloaded and checked against its sha256, and
the News tab's Deployments. GitHub allows sixty calls an hour from one
address without a token; one read of the list serves every reader for a
minute, a file once read is kept, and when GitHub says the hour's calls are
spent nothing more is asked until the time it gives for the reset, and every
caller is told that time.

`VeloUpdate.cs:81 CheckLauncher()` asks this install's channel for its
release: `ChannelSource` reads the newest Releases that carry
`releases.<channel>.json` (the newest and the `MaxDeltas` before it, for
deltas) and hands Velopack the newest Release's package, up or down
(`ChannelRelease`, `AllowVersionDowngrade`), so a promotion of an older build
reaches the channel too. Only the Releases at or below the build Release the
channel's newest successful Deployment names count (`DeployedRelease`, Dev
for dev and Main for main, #6210): a Release is published before the box puts
it on its server, so until then the launchers stay on the release the server
runs, and a Deployment the box refuses leaves both on the release before.
`DeployedRelease` is read once a minute for every reader: the update check,
main's number and the News tab. Play asks past that minute
(`AskDeploymentsAgain`, #10247), and a kept Release list that lacks the
Release the Deployment names is read again (`GitHub.ListWith`). The collection revision the channel's servers run is
read from that Release's signed record at the same time
(`ServerCollectionRevision`, #5767). On the dev channel it is the Dev
collection's revision the record names in `devCollection`, and
`ServerCollectionSlug` sends Vortex, the collection page and every link to
the Dev collection instead of 7essxf (#7193); `ServerRecordRevision` is the
same revision in the records' numbers, which the Mod Organizer 2 modlist
names. `VeloUpdate.cs:145 FetchLauncher()`
downloads the package into Velopack's own folder and checks it (Velo,
below), and `VeloUpdate.cs:213 ApplyLauncher()` leaves it to go in once the
launcher has closed. `Version` at the top of Updater.cs is the launcher's
version, read from the exe: the build passes it as `-p:Version`. A merge
release supplies the Velopack package's version, and an unnumbered build
uses `0.0.0`. The merge compares a separate launcher source identifier
from `scripts\release\LauncherVersion.ps1` to decide whether to rebuild.

The game files come out of that same package (SyncPackage.cs, #4825), through
Sync.cs's compare and write: `PlanSync` reads the package's signed
game-files.json, compares every file of ours with it by size and sha256 and
takes only the ones that differ out of the package into `Profile\Sync`;
`WriteSync` puts them in place, settles the plugin list the package carries
(`profile\plugins.txt` and `loadorder.txt`), takes out what game-files.json
says is gone (and forgets it in Keep), and writes the release into
`Profile\release.txt` and its file list into `Profile\release-files.txt`. A
repair (`Updater.Resync`) runs the same compare against the installed
package's own folder; Fix's plugins come from it as well
(`Updater.ReleaseCopy`). A launcher Velopack did not install has no package
and does not update itself.

In the launcher, `ShellUpdate.cs:139 CheckUpdatesBackground()` asks, at the
start, every half hour while the game is not running
(`StartLauncherPoll`), after the game closes, from Check now and once Vortex
finishes the collection. Every Play asks too (`PlayWaitsForUpdate`, #10247):
a launcher behind its channel takes the update, or offers it when updates do
not go in by themselves, and does not start the game. The join holds the same
rule: the site gives a launcher behind its channel no pass to start a session
with. `LauncherAnswer` keeps what it found and
`ShowUpdate` draws the card above Play. `ShellUpdate.cs:675 RunUpdate()`
installs, in two halves (UpdateStages.cs, #2210): `FetchUpdate` downloads and
checks the package and plans its game files, writing nothing into Game or the
records a refresh reads, so it runs while the game folder is being prepared;
`WriteUpdate` then puts the files in under `OwnGame.Alone`, after any refresh
under way, and checks again any file a refresh changed in between; the new
launcher goes in last, when the window has closed (`ApplyLauncher`, then
`Velo.ExitApply` at the end of Main). Install now, on the card above Play and
in Settings, and the automatic update, go through `ShellUpdate.cs UpdateNow`
(#3201): the update, then Fix's whole path on the folder the update left
(`ShellScanFix.cs FixAfterUpdate`), which scans everything again, puts right
what the scan finds and never takes the update it just tried a second time.
A new launcher's first start runs the same Fix (row 24 of the startup
order). The automatic update is `ShellUpdate.cs UpdateBySelf` (#3202), run
after every check's answer when `Config.AutoUpdate` is on (the default; only
an explicit false in `config.json` turns it off). It leaves the update to the
check after the game closes while a game the launcher started runs, to the
card while a Skyrim it did not start is open, and never takes the update
`RunUpdate` tried last a second time by itself. `RunUpdate` runs one update
at a time (`updating`). A check GitHub does not answer leaves Play open and
is asked again ten minutes later; only an update found and not yet taken
holds Play (UPDATE FIRST), and the site's join pass refuses a launcher older
than the channel's.

ReleaseNews.cs is the News tab's half (#5187). On the update check's own
thread, `FillNews()` asks GitHub, through GitHub.cs, for the newest
successful Deployment to this channel's environment (Dev or Main) that names
a build Release (`payload.release`), and reads the Release list the update
check reads. Main's notes are one for each Main update (#10489): the Release
`main-news-1.3.<n>`, whose title names the build Main ran before it, so each
leads to the next older one, asked for by its tag when the list no longer has
it. A dev launcher has first each published build Release Main does not have
yet, at or before the one Dev runs. The first line of a body is the title,
each `### ` line a heading, each `- ` line one line of what changed, and the
time it was published the date. What only staff have ("Staff only") is left
out. On a dev launcher a note main's
Deployment has not reached is marked DEV. The answer is kept for the update
check's half hour (`NewsEvery`), and a Deployment that succeeded is not asked
again; a read that fails keeps the notes before and says why in
launcher.log. On a dev build the News tab's header says what main is on from
main's newest Release (#2434, #5385): each time the tab is shown,
`ShellNews.cs ReadMainVersion` asks `MainVersion.cs MainLauncherVersion()` on
a pool thread, which reads the newest Release carrying `releases.main.json`
that main's Deployment reached, through the update check's own `ChannelSource`, and puts the version of its
package into the header line. The header names this build by
`Updater.Version`.

**PlayProgress and PlayBar** (Progress.cs, painted by ShellProgress.cs).
The Play button as a progress bar (#1145). RunUpdate, the client repair and
StartOwnGame open it with `PlayProgress.Begin` and close it with `End`; in
between, `Updater.Download` reports the bytes of each download, Sync the files
it checks and the bytes it fetches, OwnGame.Make and Refresh the files they
bring over, and Verify.Bytes the plugins it checks. A report with nothing open
is dropped, so the same code run by Fix or a Scan leaves the button alone.
While the game folder is prepared (`FolderFirst`) the button is its own, and
an update downloading beside it (a thread marked `Second`) shows itself again
with its next report once the folder is done (#2210).
`PlayBar` turns the reports into the words and the fill, never backwards
within a phase, and a band that slides while the total is unknown;
ShellProgress.cs redraws it at most every `PlayBar.DrawEveryMs`. It writes
nothing. `launcher\tests\test-play-progress.ps1` compiles Progress.cs and drives it.

**Velo** (Velo.cs, VeloUpdate.cs, VeloRecord.cs, VeloPackage.cs, #4825).
Velopack installs the launcher and replaces it, which the launcher's own self
update and its swap script did until #4825 (SelfSwap.cs went with them).
Velopack keeps the app in a folder of its own under the person's profile
(`%LocalAppData%\Thornswood`: its `Update.exe`, a small starter, `current\`
with the package's files and `packages\` with the package it came from), and
Root is apart from it on Skyrim's drive, recorded by the install window
(InstallPlace.cs) and read back by `Velo.InstallRoot`. `Velo.cs:52 Start()` is
the first line of Main, with auto apply off, so a package downloaded and not
yet put in is checked like any other before it goes in. Before an update is
put in, Velopack checks the package against the sha256 its channel's feed
names, and the launcher checks that sha256 against the Release's signed record
(`VeloRecord.Vouches`, the manifest a catalog signed with ThornswoodRelease
vouches for), every file in the package against the signed game and setup
lists or, for a program, by `Signature.Refusal` (VeloPackage.cs), and the
`Update.exe` that will apply it by `Signature.Refusal` too. A refusal deletes
the package and leaves the running launcher alone. A checked package goes in
at `Velo.cs:178 ExitApply()`, the last line of Main, after the close has put
everything back: Velopack's Update.exe waits for the process to end, puts the
new launcher in and starts it, and `Velo.Restarted` tells that launcher so
(startup row 24). The way back to the version before is Velopack's, from its
packages folder.

**Signature** (Signature.cs). Whether a program is really Thornswood's, asked
of every program in a launcher update (VeloPackage.cs) and of Velopack's
`Update.exe` (VeloUpdate.cs), and of the signed release catalogs (issue
#912). `Signature.cs:113 Refusal()` has Windows verify the signature and its
chain (WinVerifyTrust, the call behind Get-AuthenticodeSignature's Valid),
takes the chain Windows built from `Signature.cs:315 Trust()`, and then pins
Microsoft's Artifact Signing: the root, an "ID Verified CS" issuer, a
timestamp, and Thornswood's durable identity value in the certificate, which
stays the same when the three day certificate renews. Only then does it look
for `ExpectedSigner` in the Subject. `scripts\release\Assert-PublishSigned.ps1`
runs the same class before a Ship publishes, and
`tests\test-signer-check.ps1` compiles it on its own and points it at signed,
unsigned, self-signed and changed files. When the file cannot be opened at
all, Refusal hands the exception back and never puts Windows' words in its
sentence (#6168); the launcher asks through `SignatureSaid.Refusal`
(SignatureSaid.cs), which has Failure say it.

**ReleaseManifest** (ReleaseManifest.cs). The catalog half of the signed
release record (#2163, docs\SIGNED-RELEASES.md): `CatalogDigests` lists the
sha256 digests a catalog signed with ThornswoodRelease holds (wintrust's
CryptCATEnumerateMember). `VeloRecord.Get` checks the catalog with
`Signature.Refusal` and finds release.json's sha256 among those digests
before it believes anything release.json says. Owns no files.
`launcher\tests\test-2163-manifest-check.ps1` checks it against a catalog
ThornswoodRelease signed.

**Keep** (Keep.cs). Thornswood's own files under `Game\Data\Platform`, kept
pristine in `Profile\Keep` and put back before every Play by
`Keep.cs:331 Restore()`. Which files are ours is learned from the packs that
wrote them (`Keep.cs:182 Remember()`), plus the fixed `Core` list and any
plugin named `thornswood-*.js`; `UnderPlatform` excludes the per-session
`Game\Data\Platform\UI\thornswood-characters.js` written by `Chars.Prepare`
so `Restore()` and `Hold.Take()` never overwrite or lock it. Any other script in
`Game\Data\Platform\Plugins` is parked in `Profile\Parked`, listed in
`Profile\Parked\parked.txt`, until `Keep.cs:480 Unpark()` puts it back. Also
writes and deletes the session note `Game\Data\Platform\thornswood-session.txt`
(`Keep.cs:548 LeaveNote()`), which the plugins read to know the session is
ours. `Changed()` and `PutBack()` are Restore's first half for Scan and Fix
(#2627): which kept files differ, and putting them back without parking
anything. `Profile\developer.flag` makes a newer game copy win over the kept one;
nothing writes it since 25 September, when `Go.ps1` started refreshing the kept
copies of what it installs, so the machine that ships repairs the way a
tester's does.

**Hold** (Hold.cs). Owns open file handles, not files. `Hold.cs:63 Take()`
opens every kept file and `skymp5-client-settings.txt` read only with read
sharing, so the game can read them and nothing can write, replace or delete
them. Where a parked plugin was, it stands an empty file and holds that too. A
watcher on Plugins and UI logs anything else that tries. The launcher's own
writes to a held file go through `Hold.cs:146 Around()`.
`Hold.cs:112 Release()` lets everything go.

**Swap** (Swap.cs). Where Skyrim keeps its settings and saves.
`Swap.cs:180 Apply()` moves `Documents\My Games\Skyrim Special Edition` and
`%LOCALAPPDATA%\Skyrim Special Edition` aside with `.st-backup` on the end and
puts junctions in their place pointing at `Profile\MyGames` and
`Profile\LocalAppData`, then writes `Profile\swap.json`.
`Swap.cs:41 Restore()` undoes it and is safe to call at any time, including
after a crash. `LeftRedirected()` says, reading only, whether a crash left
the folders pointed at Profile, which Scan asks while Skyrim is not running
(#2627); `MissingConfigs()` and `PutBackMissingConfigs()` are the shipped
settings files that are missing, found and put back.
In the shared shape Apply does nothing, because Vortex owns those folders
there.

**Verify and LoadOrder** (Verify.cs, LoadOrder.cs). Whether this install's
plugin list is the server's. `Verify.cs:148 Run()` reads, and writes nothing:
the shipped reference `Profile\Default\plugins.txt`, the live list
`Profile\LocalAppData\plugins.txt`, the server's manifest over HTTP on its
resources port (3000 for the main server, 7788 for dev), and the size and
CRC of each plugin (keyed on size, write time and NTFS file ID so a hard-link
swap with preserved size and timestamp is never served a stale CRC). Only the
Fix button writes: the reference list into the live one, non-served plugins
whose bytes differ synced from Vortex's staging copy when staging has changed
(`OwnGame.SyncChangedPlugins`, then remaking `Thornswood-Last.esp` if its
recipe is out of date), Thornswood's own plugins put in from the installed
launcher's package when their bytes differ from the server's or they are
missing, each held to the sha256 the package's signed game-files.json gives it,
and only when that copy is the one the server's manifest describes
(`Updater.ReleaseCopy`, #3386, #5608; recorded with `OwnGame.MarkFetched` so a
later Refresh keeps it; the old one kept in `Profile\Replaced`; no other
author's plugin, #1180), one of ours the server's order names switched on in
its place (`PutInServerOrder`), and other servers' files moved into
`Profile\Isolated`. When a locally made recipe plugin (`LastPlugin.Makes`)
cannot be built because a source plugin differs (`CanMakeLast`), Scan marks
that issue and any order mismatch on it as unfixable by Fix and names the
stopping plugin instead of claiming Fix will fetch it. With no folder of its
own yet (`Paths.Collection`) Run says only that, and Fix makes the folder and
writes nothing into the Steam copy (#2403). Each issue carries its kind, the
problem alone, whether Fix can do anything about it, and what will put it right
when Fix cannot. `Verify.cs:1691 DeployPersonal()` copies `<Root>\Your Mods`
into `Game\Data`.

**Upkeep** (Upkeep.cs, with ShellScanFix.cs for Scan and Fix on
Diagnostics, #2627). Everything Scan finds wrong that is not the plugin list:
a newer launcher waiting on the channel, the check GitHub did not answer,
Thornswood's own folder
behind Vortex or refused, files the folder lost (`OwnGameLost.cs`), this
build's own files changed or missing (Keep's kept files, `Thornswood.ini`,
the shipped settings files), Windows' Skyrim folders left pointed at
Profile, the shortcut icon, the client runtime and its third-party CEF/Node
distribution dependencies (`IssueKind.ClientDeps`, `Checks.MissingDistribution`,
restored from Vortex staging by `FixOnDisk` when staged), Steam not running, the
Skyrim build, and the three files made from the game (below). `Look()` reads and writes nothing in the game folder.
`FixOnDisk()` is Fix's steps that write files, with the folder to itself
(`OwnGame.Alone`); the shell's Fix brings the folder up to date from Vortex
first, then runs those steps, scans again and says only what is still wrong
and what will put it right, and then makes the own folder, takes the update
or starts the Downgrade, each of which asks first or restarts the launcher.

**MadeFromGame and FromGame** (MadeFromGame.cs, FromGame.cs,
FromGameArchive.cs, FromGameDeflate.cs, FromGameMath.cs, and the recipes
FromGameMenu.cs, FromGameBoard.cs and FromGameModMenus.cs, #2827, #3113, #3127). The main menu with no Bethesda
logo (`Data\Interface\startmenu.swf`) and the notice board and drop box
meshes (`Data\meshes\thornswood\noticeboard01.nif`, `dropbox01.nif`) are
Bethesda's files edited or put together, so Thornswood ships none of them:
FromGame reads the game's own `.bsa` archives under `Paths.Skyrim` and makes
each one, byte for byte the file that used to ship, from a recipe that
`scripts\mods\Build-StartMenu.py` and `Build-NoticeBoard.py` write on a
machine with the game. Each recipe names the sha256 of every game file it
reads, so a game on another build makes nothing and the reason names the
file that differs. MadeFromGame writes only the ones missing or changed in
`Game\Data`, before every Play and from Fix, taking the old name off first
(`OwnGame.DropName`) so a link into the Steam copy or Vortex's staging is
never written through. The own folder's refresh counts them as Thornswood's
(`OwnGameKinds.cs MadeInGame`), and `Ship-Rules.ps1 $ShipMadeFromGame` keeps
them out of every pack. `scripts\release\Go.ps1` compiles the same files to
make them for a hand-run install, and `scripts\mods\Check-FromGame.ps1`
says whether a game makes all of them.

Skyrim's one-handed weapons are made the same way (#9742): an axe held in
the left hand left its empty belt loop floating by the hip, because a model
only carries a loop for the right one. FromGameLoops.cs adds the loop's mirror
image for the left, which Simple Dual Sheath shows there, to every model in
FromGameLoopList.cs. A mod's models are its author's and stay as they are.
`scripts\mods\Build-HandLoops.py` writes that list, and the one in
Ship-Rules.ps1 that keeps the models out of every pack, from what
`scripts\dev\List-HandLoops.py` reads on the box.

The collection's menus are made the same way (#3113): an item on Thornswood
has no gold price, and SkyUI's item lists and item card
(`Data\Interface\skyui\config.txt`, `itemcard.swf`), SkyHUD's line under an
item somebody looks at (`Data\Interface\hudmenu.swf`) and moreHUD's value to
weight (`Data\Interface\AHZHudInfo.swf` and its copy under `exported`) draw
one. Those are their authors' files, so FromGame makes them from the mods'
own archives (`SkyUI_SE.bsa`, `SkyHUD.bsa`, `AHZmoreHUD.bsa`) with the edits
`scripts\mods\Build-ModMenus.py` wrote into FromGameModMenus.cs, each pinned
to the sha256 of the collection's version. `Ship-Rules.ps1
$ShipMadeFromMods` keeps them out of every pack. QuickLoot IE's columns are
set by its own settings file instead, which ships from `game\ours`. SkyUI's
journal (`Data\Interface\quest_journal.swf`, from `SkyUI_SE.bsa`) is made the
same way with Quick Save, Save, Load, Help and the Creation Club entries taken
off its System page (#3127), since a character lives on the server and the
help panel replaced Skyrim's help. The game still writes "disabled" into each
of those entries every time the journal opens (SetSaveDisabled), so the edit
hands it an empty object of its own in each one's place; handing it the
missing entry crashed the game on Escape (31 Oct 2026).

**LockedFiles and LockedList** (LockedFiles.cs, LockedList.cs, #4571). The
animation, body and outfit files are locked (Patrick, 15 Dec 2026): only
thornswood.net sends them, to a launcher it would give a join pass to, so no
Velopack package carries them. The signed game-files.json names each under
"locked"; a sync lists them among the release's own files and keeps the list
in Profile\locked-files.txt (LockedList, which ShipRoot builds with Sync.cs);
and Play fetches whatever is missing or changed (Discord.LockedFile, POST
/api/play/locked), checks each against its sha256, and does not start the game
while any is still missing. Scan counts them apart from the package's files, as
the Locked card, and Fix fetches them by the same `LockedFiles.Fetch` (#10587).
When it cannot, the card gives the reason word for word and the Fix button
stays, because the site may have the file the next time.

**GeneratedHere and GeneratedBuild** (GeneratedHere.cs, GeneratedBuild.cs,
Generated.cs, CoveredBodies.cs, #1247, #4571). The behavior files Pandora
Behaviour Engine+ makes, the bodies BodySlide builds and the outfits fitted
to them are built once, on the machine that ships, in the ship root, and
every release names them (Patrick, 14 Dec 2026: "every pc does not keep
building, we do it"); since 15 Dec they come from thornswood.net, not the
package (LockedFiles, above). From 27 Oct 2026 (#3715) until then every launcher
built them before Play. No launcher builds them now: GeneratedHere only asks
CoveredBodies whether a body in the folder is nude or cannot be read, which
stops Play (step 18a) and shows on Scan as the Generated card (#405). Fix is
offered there only when the release names a covered body that is not in the
folder, and fetches it as a locked file (#10587); a locked body that is not its
sha256 is fetched again at the next Play, before this check. GeneratedBuild
is the build, run by `scripts\mods\Build-Generated.ps1` (which compiles it
with Generated.cs and CoveredBodies.cs through `Generated.ps1`) from Ship:
Pandora from a copy in `Profile\OwnGame\build-generated` with its own
Settings.json naming this folder's Data, BodySlide into folders of its own at
each set's slider defaults under the body rules (#1004, #405), the bodies one
run each and every outfit set of `records\generated.json`'s outfit projects
in one run (Generated.Outfits picks one set for each file), each file put in
place as a new file of the folder's own so nothing is written through a link
into Vortex's staging or the Steam copy, and CoveredBodies reading every body
in the folder for its underwear before the record is written. Generated reads
`Profile\OwnGame\generated.txt`, the record of the last build, and says
whether the files are current: the files each tool reads (by files.txt), the
build list and every built file's sha256. `Ship-Rules.ps1 Test-ShipGenerated`
ships them as Thornswood's.

**LastPlugin** (LastPlugin.cs, #2791). `Data\Thornswood-Last.esp` copies
other authors' records out of the load order, so a release carries only its
recipe, `Data\Thornswood-Last.recipe` (written by
`scripts\mods\last_recipe.py`), and MadeFromGame makes the plugin from the
plugins and string tables in `Paths.Game`'s Data, pinned by the sha256 of each
and of the plugin, whenever a recipe is there and the plugin is missing or
other bytes. Verify never fetches that plugin from the server, and counts it
as ours when it puts the order right. A game folder with no recipe is left to
the release. `tests\test-2791-last-plugin.ps1` holds it to `last_recipe.py`.

**Vortex profile state** (VortexProfileState.cs). Checks and the PowerShell
load-order scripts share this reader for the named Skyrim profile and the
collection revision installed (#1582). The newest revision Vortex knows of
and the mod ids that name the collection's staging folder are read only by
the scripts, `Get-CollectionNewest` and `Get-CollectionModIds` in
`scripts\mods\LoadOrder.ps1` (#1902); the launcher's copies had no caller
and were removed (#1957). It reads
the current LevelDB manifest, compressed tables and sequenced log records
without opening or writing the database. Deleted, ambiguous, corrupt or
incomplete profile metadata is refused. Finish deployment and close Vortex
before a bake or Ship so its exclusively held database can be read.

**Checks** (Checks.cs). The rows on the Play page (`Checks.cs:977 All()`):
game build, script extender, Address Library, multiplayer (including
`MissingDistribution()`, which verifies the Thornswood Client
Runtime CEF/Node files under `Data\Platform\Distribution` when SkyrimPlatform
is installed), client, mods, mod list, other servers, auto load, Steam. A
failed row shuts Play unless it is advisory, which is drawn amber and leaves
Play alone. Address Library (`Checks.cs:58 AddressLibraryRow()`) is advisory,
because a new row that blocks and is wrong on somebody's machine locks them out
with nothing they can press. While Vortex runs it holds the MANIFEST and the
current log of `state.v2` with no sharing, so `VortexProfileState` reads the
tables, which hold everything Vortex had when it opened, and
`CollectionStateLocked` says the revision is that one. It confirms the server's
revision; any other is a note, never a hold, and its button opens Vortex rather
than a download, because the change may have been made in Vortex since it
opened. ShellVortexWatch watches `VortexRunning()` to read it again as soon as
Vortex exits. Finding and closing the game's processes
(`Checks.cs:1258 GameRunning()`, `Checks.cs:1456 CloseGame()`). Writes nothing
except when Fix moves a file aside.

**Door and Discord** (Door.cs, Discord.cs). Who is allowed in. The Discord
ticket lives in `Profile\discord.txt`, DPAPI encrypted and locked to this
account, with `discord-name.txt` and `dev-allowed.txt` beside it.
`Door.cs:106 Check()` asks thornswood.net at `/api/play/join` through
`Discord.cs:467 Join()`, holds a yes for five minutes, and writes the site's
last answer to `Profile\door.txt`; when the site cannot be reached, or
answers that it could not ask Discord, a yes in that file less than 72 hours
old still lets the person in. Discord.cs also
sends both ends of every session and its logs (`/api/play/start`, `/end`,
`/logs`). `Profile\logs-pending.txt` identifies the running session, its
account by a per-session hash, and its start time by the file's time.
The launcher also keeps these in memory so the same account can still
send its report if the marker write fails. An adopted game with no
known owner cannot create a session row. For older markers with just
the session id, only the site's account check on the logs can establish
ownership. A missing row for today's account leaves those copies pending.
Before another Play can replace the logs, the launcher saves the scrubbed files and
local checks together in `Profile\logs-retry-<session>.dat`. Windows
protects each copy for the current user. It holds no ticket. At the next
start with no game running, the launcher retries with a current ticket
for the same Discord account. Play waits only for local capture. A
storage receipt, a set already kept, or a known owner's missing session
retires that copy. On capture and recovery the launcher limits retries
to eight slots for seven days, each at most 1 MiB before encryption.
A locked file counts against that limit. If the marker cannot be removed,
an empty slot prevents capturing new logs under the retired id.

**Chars, AutoJoin and Roster** (Chars.cs, AutoJoin.cs, Roster.cs). Characters.
There is no class called Creation: the person picks or makes a character at
the game's own main menu, and these three prepare that menu and read its
answer. The account's character list (each character's slot, last played
and play time, the spare id for New character, the ids forgotten) is the
site's, kept under the Discord account, one list for each game server (`/api/play/characters`, #5938, #6904);
`Chars.cs:600 Prepare()` asks for it at every Play and holds the answer in
memory, and owns the saves folder `Profile\Characters\saves`, the menu's list
`Game\Data\Platform\thornswood-characters.json` and
`Game\Data\Platform\UI\thornswood-characters.js`, and the two files the menu
writes back, `thornswood-choice.txt` and `thornswood-forget.txt` in
`Game\Data\Platform`. AutoJoin owns what the launcher writes into
`skymp5-client-settings.txt`: the server address and port (the address the
server's name looked up to at Play, with the name beside it as
`thornswood-name` and that address as `thornswood-address`, #8908), the
manifest location, `gameData.profileId`, and `gameData.chooseAtMenu`. Roster asks the
site for this account's character names and keeps them in memory.

**Voice** (Voice.cs, VoiceSession.cs, VoiceAudio.cs, VoiceCom.cs,
VoiceIce.cs, VoiceStun.cs, VoicePeer.cs, VoiceMix.cs, VoiceHrtf.cs, VoiceWords.cs,
VoiceWordsEngine.cs). Proximity voice runs
in the launcher, not in the game, and since #4823 in the launcher's own code,
with no browser: until then it was `voice-host.html` in a hidden WebView2.
`Voice.Start()` starts the game bridge at startup. VoiceSession.cs
is that page in C#, on one thread of its own the way the page ran on a
browser's event loop, talking to the voice service over a WebSocket with the
same protocol. The microphone and speakers are WASAPI in shared mode
(VoiceAudio.cs, through the generated COM interfaces in VoiceCom.cs), the
connections are ICE with STUN and TURN (VoiceIce.cs, VoiceStun.cs) and
DTLS-SRTP through SharpSRTP on BouncyCastle (VoicePeer.cs), the codec is Opus
through Concentus (THIRD-PARTY.md), the page's gain is a mixer of our own
with the page's numbers (VoiceMix.cs), and its HRTF panner is Chromium's,
ported to C# with Chromium's impulse responses (VoiceHrtf.cs and
`launcher\hrtf-composite.wav`, embedded; #963 point 4), whose filters are
built once on the thread pool. Nothing is written beside
the exe and there is no browser data folder. Voice.cs is the launcher's side,
as it always was. It talks to the game through small files in both
`Game\Data\Platform` and Profile (`voice-status.txt`, and `voice-muted.txt`
written by the game, passed on to the session by `Voice.cs:707 PassMuted()`),
and reads push to talk and the voice mode from `voice-ptt.txt`, which the
game plugin writes. The Voice page of the game's Settings goes the same way
(VoicePage.cs): the game writes the volume, the noise filter and a picked
microphone to `voice-settings.txt`, and `voice-mics.txt` names the
microphones, the chosen one and what can be set. It opens no port for the game (#4667). The fifth
word of `voice-status.txt` says the microphone is silent: held for five
seconds with nothing over -100 dBFS in it (`MicSilence` in VoiceMeter.cs,
#6470), and the game's indicator then reads MIC SILENT.
Voice as words (#7844, for the captions of #4605): once the voice service
says this person turned "Show my voice as words" on in P and captions are on
for the server, VoiceWords.cs cuts what the microphone takes while the talk
key is held into phrases and hands each, at 16 kHz, to the words engine on a
thread of its own, and the session sends only the words, as
`{ t: 'caption', text }`. The engine is whisper.cpp on the CPU
(VoiceWordsEngine.cs, built by launcher\words), downloaded from its own
GitHub Release the first time the talk key is held with both on, into `Profile\Words` and held to
the sha256s in the embedded `records\words-build.json`. No audio and no
word is written anywhere.
`Voice.PlayCharacter()` opens the native voice session for the character the
game chooses, including when the launcher reconnects to running Skyrim. A join
token opens one connection and is good for two minutes (#1322), so nothing
keeps one: the session asks for a token before every try (`PageToken()`), and
the game's chat asks by writing `voice-token-ask.txt`, which `PassTokenAsk()`
answers by writing a token for that character to `voice-token.txt`. Both
files are emptied when the file channel starts. The join token is only asked
for over https, because the request carries the Discord ticket; with a voice
address that is not https there is no token. The voice session watches the
exact Skyrim process from this installation. Exit silences capture and
playback before the voice thread closes connections and releases the audio
devices, independently of the launcher's window timer. Closing the launcher
also ends voice.

**OwnGame** (OwnGame.cs, OwnGameShare.cs, OwnGameKinds.cs, OwnGameClean.cs and OwnGameLost.cs, with
ShellOwnGame.cs for its card and offer). `<Root>\Game` itself. `OwnGame.cs:1568 Make()` builds it in
`<Root>\Game.new` and moves it into place; `OwnGame.cs:1755 Refresh()` brings it
up to date with Vortex. A refresh looks only at what can have changed and
carries the rest of the record forward without opening it (#2210): when the
rules moved, the paths the new rules are about (RulesScope and RuleTouches in
OwnGame.cs, which every new rule number joins); when Vortex has deployed
since, the files whose entry in Vortex's record (its mod and time) is not the
one the folder last took in, which `Profile\OwnGame\vortex.txt` keeps
(VortexMoved), plus any deployed plugin whose staging folder changed
(`Profile\OwnGame\mods-seen.txt`) or whose NTFS file ID no longer matches the
link in `Game\Data` (`SameFile`), so reinstalling a mod with preserved file
size and timestamp never leaves a stale hard link behind. Release-fetched
served plugins recorded in `Profile\OwnGame\fetched.txt` (`MarkFetched`) stay
in place across unrelated Vortex deploys until Vortex updates that plugin
itself. A folder with no vortex.txt for that Vortex folder, files
still to sort into the three kinds, or a rule with no line, is walked whole.
The separations of rules 5, 6 and 11 are made once, by the refresh of a
folder whose record is older than the rule, and never at every refresh. Its
log line says which it did and how long it took. Vortex deploying into a
Thornswood game folder, this install's or another's, is refused
(`ThornswoodSource`, `RefusedSource`, said at every start), because Vortex
links what it deploys and the two folders would undo each other. One writer
at a time: Make, Refresh and the update's write all go through the folder's
lock, and `OwnGameKinds.cs Alone()` is how the update and the add-on packs
wait for it. Once made, the folder needs nothing from the Steam copy
(#1218): a refresh takes only the files Vortex's record lists, the game's own
files are the folder's own copies, and nothing writes into the Steam copy, so
it can be on any build and modded freely. Skyrim's archives are shared with the
Steam copy only while the bytes are the same (`OwnGameShare.cs:245 Share()`),
and checked before every Play (`OwnGameShare.cs:355 CheckShared()`).
Only three kinds of file go in (#1232, OwnGameKinds.cs): Skyrim's own, which
is a file on the pinned build's list (`records\skyrim-files.json`, read out of
the depot manifests the Downgrade asks Steam for and compiled into the
launcher), Vortex's by its record, and Thornswood's own by its records (packs,
Keep, the installer's list, Payload, the files it writes by name, and the game
files of the release the install synced to, `Profile\release-files.txt`, which
Sync.cs keeps). Make leaves anything else in the Steam copy out, and a refresh
takes it out of a folder made before this, logged, without touching the Steam
copy; on an install an older launcher synced, nothing is taken out until the
check against its release has kept that list (`made.txt` kinds=1 once sorted).
The records are in `Profile\OwnGame`: `files.txt` (every file, linked
or copied, and which kind it is, V Vortex's, O Skyrim's own, T Thornswood's;
Publish-Update reads the V lines), `installed-kept.txt` (the installer's list,
kept by the clean up before it empties it), `generated.txt` (what
GeneratedBuild made in the folder, the behavior files Pandora makes, the
BodySlide bodies and outfits, #1247: on the machine that ships since 14 Dec
2026, and left from the launcher's own builds of #3715 elsewhere; Thornswood's own, kept as made by a refresh even where Vortex deploys a file of the same
name (`Owned`), and forgotten when the folder is made anew),
`shared.txt`, `differs.txt` and `changed.txt` (the archives, OwnGameShare.cs),
`made.txt`, `left-out.txt`, `declined.txt`, and Vortex's `plugins.txt` and
`loadorder.txt`. `OwnGame.cs:850 WhyNot()` names the one thing stopping the
folder being made. Every writer into Game calls `OwnGame.cs:2704 Unshare()` or
Detach first, so a write never lands in Vortex's copy through a hard link.
Make takes `Profile\Payload` in too, Thornswood's own files when the folder was
chosen at install, and removes it (#1226). `OwnGameClean.cs CleanSteamCopy()`
runs at every start and, the first time it finds the folder made, takes
Thornswood's files out of the Steam copy: the installer's list and what packs
added to it, Thornswood.ini and the thornswood- files under Data\Platform, and
at paths other SkyMP servers write too (the client runtime, the client's page)
only a file whose bytes are Thornswood's. Nothing Vortex deployed, nothing of
Skyrim's own, the person's own mods and the client's shared settings file
stay. It notes what it did in `Profile\OwnGame\steam-copy-cleaned.txt` and
never runs again; a file it could not delete keeps it running at each start.
Once the collection's modlist installs into the portable Mod Organizer 2 in
`<Root>\Mods` (ModlistSetup.cs, #6244), the mods come from there in place of
Vortex: `DeploysInto` names `<Root>\Mods`, the game itself still comes from
the Steam copy or the Downgrade, and the install's record
`<Root>\Mods\thornswood-deployment.txt` (`ModlistSetup.Deployment`: each path
in the game folder, its mod, its path in the mod's folder and its xxHash64,
the mod higher in the profile's modlist.txt winning a shared path) stands
where Vortex's deployment record stood (`OwnGame.ModsStaged`). The record is
set aside (`thornswood-deployment-last.txt`) before a changed modlist is
installed and written once every file is in, so a folder is never made from
half an install; its V lines in `files.txt` are the modlist's mods. Pandora's
build reads the same record (`ModsDeployed` in Generated.cs). The last whole
install's record also says which of a mod's settings files (.ini, .toml) the
person changed in Mod Organizer 2 since: those are kept as they left them,
and the rest take the new modlist's copy (`ModlistInstall.Changed`). The
install itself starts from Diagnostics (ShellModlist.cs): a card beside
Vortex's offers it, and once the mods come from Mod Organizer 2 the
collection card and the bar's button are that install's, with the
revision its record names (`OwnGame.ModsRevision`, which
`Checks.CollectionRevision` reads in place of Vortex's). It installs the
modlist of the Release the channel is on (`Updater.ChannelOn`,
`ModlistSetup.FromRelease`), off the window's thread, with a Stop.

**ClientRuntime** (ClientRuntime.cs). The six files that are the SkyMP client,
checked by SHA-256 against `records\client-build.json`, which is compiled into
the exe (`ClientRuntime.cs:196 Good()`), and put back from a pack when they
are not (`ClientRuntime.cs:223 Heal()`).

**Downgrade** (Downgrade.cs). Gets Skyrim 1.6.1170's own files through
Steam's own console, after asking, since it takes over Steam's window and the
keyboard; the question shows the three console lines
(`Downgrade.cs:221 Commands()`). They go into Thornswood's own folder
(`OwnGameShare.cs:451 TakePinned()`), or, before it has one, the folder is
made from them. The Steam copy is never written (#1218). The ship root tool
(`scripts\release\ShipRoot`) has a third way for a new root's folder, which
the launcher does not offer: a folder that already holds those files, each
checked against the list and then copied (`OwnGameKinds.cs SkyrimFrom()`,
#2603).

**SteamUpdates** (SteamUpdates.cs, with ShellSteamUpdates.cs for its
question). Steam's Updates setting for Skyrim, `AutoUpdateBehavior` in
`steamapps\appmanifest_489830.acf` in the library that holds it.
At every start `ShellSteamUpdates.cs:27 HoldSteamUpdatesOnStart()` logs it
(`SteamUpdates.cs:270 Report()`) and, when it is not "Wait until I launch the
game" or the file is marked read only, sets it (#493): `SteamUpdates.cs:344
OnStart()` says write it at once when Steam is closed, or put
`ShellSteamUpdates.cs:63 AskToHoldSteamUpdates()`, whose Yes closes Steam,
waits for it to go, writes and starts Steam again, and starts Steam again
whatever happens once it was asked to exit. No means not now (#3600): nothing
is remembered, so a later start with Steam closed writes it and one with Steam
open asks again, and the question says so. `SteamUpdates.cs:465 Hold()` changes that one value,
takes off a read-only mark and never writes while Steam runs. The mark is not
what holds the version: Thornswood runs its own folder, whose exe is its own
copy, and Steam puts an update in by moving new files into its own copy. Since
#1218 a made folder does not read the Steam copy's game at all, so an update
costs it nothing; the setting only saves a download before the folder is
made, so it is only looked at until then (`SteamUpdates.LooksAtStart`, #1226):
once the folder exists the Steam copy is the person's to update as they like.
The question no longer follows a downgrade, which never writes the Steam
copy now.
Play is never held on it.

**The settings Play writes every time.** Enforce.cs (
`SKSEMenuFramework.ini`'s
keyboard and gamepad toggles off, so no mod settings window opens (#9209); `SkyrimPlatform.ini`'s
log level and text window, the actor draw distance in `SkyrimPrefs.ini`,
the Ultra distance that covers Whiterun streets with distant scenery (#9494),
and the startup movie setting in `SkyrimCustom.ini`), ThornIni.cs
(`Thornswood.ini` from the template when missing), Mics.cs (the microphone
name and voice address in `Thornswood.ini`), Display.cs
(`SSEDisplayTweaks.ini`, `SkyrimPrefs.ini`, SkyUI's `config.txt`). Key binds,
the field of view, the chat fade and the needs bars are written in the game,
by Settings in thornswood-front.js (#3126). The two Skyrim INIs are in
`Profile\MyGames`. The other files are in Game.

On a fast start Skyrim can finish loading the data and still wait several
seconds for the logo movie before it reads the mouse (#7763). The launcher
sets `sIntroSequence=0` under `[General]` in Thornswood's own
`SkyrimCustom.ini`. This overrides the movie setting copied from Skyrim.ini.
The movie stays on disk. The character scroll runs in the browser and both
the animated menu and the loading screen play `thornswood-menu.webm`.

CrashDump.cs (#2626, replacing #1191's rule) writes Crash Logger's
own `Crash Log Write Minidump` in `CrashLogger.ini` to match Settings, Crash
snapshots (`Config.CrashSnapshots`): on by default; people can turn it off in Settings.
The snapshot it turns on is the game's whole memory, which measured 9.2 GB
on 17 October; after a crash it is moved to the folder the person chose
(`Config.CrashSnapshotFolder`, blank leaves it beside the crash log in
`Profile\MyGames\SKSE`) and the launcher asks whether to keep it. Each is
kept until staff mark its crash looked at on the sessions page, two at most
(#2319): the session logs remember which session each one crashed in
(`Profile\crash-snapshots.txt`), the check in asks the site which of those
are marked (`snapshots` in, `lookedAt` out), and `CrashDump.Tidy` deletes
those and any past two. Turning it off deletes none, and nothing ever sends
one anywhere.

**SkyMp** (SkyMp.cs). Whether the server answers (`SkyMp.cs:73 Up()`, the
name looked up and a TCP connect to the resources port at its address,
through Reach), and on a machine whose address is this
machine, starting the server (`Profile\server.pid`, `Profile\server.log`).

**Reach** (Reach.cs). How the launcher finds a name's address, and which
step of reaching the game server failed (#8908). `Reach.cs:169 Lookup()`
asks Windows and Cloudflare's resolver (1.1.1.1, over HTTPS, by its
numbers, so no lookup stands in front of it) at the same moment, keeps the
first address either gives, and waits four seconds at most for both.
`Reach.cs:321 Open()` connects Http.cs's requests to that address, and Play
writes it, not the name, into the game's client settings (AutoJoin,
`Reach.cs:309 ForGame()`), so neither the launcher nor the game hangs on
this PC's own lookup (DNS). `Reach.cs:126 Look()` is the server test: the
name looked up, then that address's ports tried and pinged, so a failed
lookup reads as "name not found" and not as a server that did not answer.
Its line goes to the status line and launcher.log once per change
(`Shell.cs:4192 SayReach`). No files.

**Presence** (Presence.cs). "Playing Thornswood" on the person's Discord
profile, over the Discord app's local pipe. No files.

**Register** (Register.cs). This install's entry in Windows' Installed apps,
under `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall`, one key per
install folder, rewritten at every start.

**Uninstall** (Uninstall.cs). Removing the install. Swap.Restore always runs
first, because deleting Profile with the junctions live would follow them
into the person's real Skyrim folders. What it removes, and what an install
leaves on the PC that it does not, is one list: installer\README.md, What an install leaves on the PC (#4431).
The last part runs from a script in the temp folder after the launcher exits.
The whole uninstall, closing the game first, runs off the window's thread
(Shell.RunUninstall through OffThread, Uninstall.Run), each step on the
status line as it starts, and it ends with one message: the farewell once the
script has run, or, when it stops or the script cannot be made, the launcher
stays open and says what went and what is still there (#5271).
Uninstall under Windows' Installed apps runs the exe with `-uninstall`, and
the launcher opens on Settings without starting up to play (startup step 10,
ShellUninstall.cs).

**The install** (InstallWindow.cs, InstallSteps.cs, InstallPlace.cs,
InstallAgreements.cs, InstallSkyrim.cs, InstallShortcut.cs, #4824). Velopack's
Setup.exe puts the launcher and Thornswood's own game files on the PC and
starts the launcher; that first start finds no install recorded and shows the
install window before anything else (startup row 2a). The window has four
steps, each a wax seal down its spine (`InstallWindow.Stage`, #9224): Choices,
the drive, which has to be Skyrim's, because Root\Game is made with hard links
that cannot cross a drive (InstallPlace.cs), and Thornswood's own folder;
Ready, what was chosen and the boxes that lock Install, with the record
Acceptance reads (InstallAgreements.cs); Installing, with the log behind Show
the log, and the reason, Try again and Send the log when it stops; and
Installed, what was checked and what comes next. InstallSteps runs the steps on a
thread of its own, every line in the window and in `Profile\setup-log.txt`:
no Skyrim left running (InstallSkyrim.cs, which asks before it sends the game anything, #4705),
then Thornswood's game files from the package into `Profile\Payload` or the
Steam copy (#1226), Profile with the licence texts beside `SOURCE CODE.txt`,
`config.json`, a shortcut in Root (InstallShortcut.cs, through the shell's
own ShellLink object) and the checks at the end. InstallPlace records Root
beside Velopack's folder, which Velopack keeps across updates and removes on
an uninstall. The
installer script, its batch files and the setup program it ran in went with
#4824.

**LocalKeep** (LocalKeep.cs). How long the launcher keeps its own records on
the PC: `Profile\launcher.log` lines and the support zips for `Days` (30)
days, cut at every start, which is what the privacy page promises. Uninstall
removes all of Profile and config.json: the characters and settings a person
keeps are on the site under their Discord account (#5938, #5939). When the
game copy stays, Profile\OwnGame and Profile\Payload stay with it, so a
reinstall knows the copy, and the farewell names anything else in Profile it
could not remove.

**DevBuild** (DevBuild.cs). The dev build is a channel of the one install
(#5608, Patrick's answer B on 11 Nov 2026). The Server card's Main/Dev switch
(`Shell.cs DrawServerPick()`, `SwitchChannel()`) checks the person's Discord
roles before it offers Dev (#605), and `DevBuild.Switch` sets the channel and
the ports that go with it (game 7787, voice 7789) and saves config.json; the
update check then takes that channel's package from GitHub, the launcher and
the game files it carries, up or down, and restarts into it. The same
`Profile` and `Game` serve both. Until #5608 the dev build was a second copy
in `<Root>-DevBuild`, which read the dev update feed; `IsOldCopy` tells such
a copy, which has no update source now, and `RemoveSelf`, from its own Settings, takes it
away.

**Smaller pieces.** CapsText.cs (a label written in capitals with room between
the letters, whose real words are what a screen reader reads), CardGrid.cs (cards of one
width that fill the row, for the Gallery page, the setup window's drives and
its last step), Stats.cs (`Profile\stats.txt`), Leaks.cs (the shipped sign
in file, and what the 28 and 29 Sep dev records handed out), ModMenuFiles.cs
(a person's saved mod menu values, out of the own folder before Play, #9210), Icons.cs (the shortcut icon), Stall.cs and Waiting.cs
(section 1), Ask.cs (every question and notice, section 1), Http.cs (the one
HttpClient the launcher's own requests go through, with the wait for an
answer to start and the wait for each read that HttpWebRequest and WebClient
had before .NET 10), LooseString.cs (a number or true where a document's
JSON has a string reads as its text, as .NET Framework's serializer read it,
instead of refusing the whole document), Keys.cs (the few Thornswood keys the
Play page and the voice line name, read out of `Thornswood.ini`), Diag.cs (`Profile\Reports`), Files.cs (the logs and the newest crash
for the support report), Secrets.cs (DPAPI and locking a file to this account), Junction.cs
(making and reading junctions without cmd), Steam.cs (finding Steam and its
Skyrim), Online.cs (the headcount the server publishes), ReadTrace.cs (how far a failed game server read got, #8963), Reach.cs (above), Art.cs (the art inside the exe, and the
full animated backdrop, `launcher-banner.webp`, an animated WebP that
`HeaderFrames` decodes a frame at a time with SkiaSharp),
Themes.cs (every colour, the ones mixed from a theme's sixteen by
`LookRecipes`, and the setup window's own leather, vellum and wax in
`SetupColours`; the install window is drawn in its Forge too, #2851,
or in Contrast, the person's own colours, when Windows has a contrast theme
on, #4409), SystemLook.cs (what Windows asks of a window's look: its contrast
theme, that theme's colours and its text size, read once for the install
window, #4409), Gallery.cs (the pictures the site shows from the world, read
from `/api/public` for Play's rotating spotlight and the Gallery page; the
Gallery page uploads via `/api/gallery/submit` and then sends the picture's
800 and 1600 pixel JPEG copies to `/api/gallery/copy` (#3218), reports via
`/api/gallery/report`, and for staff Approves (naming the copies the card
showed beside the picture), Rejects and takes an approved shot down over the
same Discord ticket, with a clear message when an older
site still answers those doors 403 without why), GalleryAlt.cs (the short
description each picture is sent with, the site's alt text, 1 to 200
characters, #4575), MediaStrip.cs (what a
picture or recording says about where and when it was made, Exif and GPS
among it, taken out before the Gallery page sends it, by the site's rules,
#3648), Swallow.cs
(a caught exception written to `launcher.log` instead of dropped, section 1).

A new class gets a line on this page in the pull request that adds it.

**ChannelWait** (ChannelWait.cs). Waits for the game to write one of the named voice files, instead of opening those files ten times a second for the whole life of the launcher. When no watcher can be made it sleeps the old 100 ms, so push to talk is never slower than the poll it replaced.

**MenuMusic** (MenuMusic.cs). Plays the launcher menu theme from the launcher's own process: NLayer (the NuGet package, compiled into the exe, THIRD-PARTY.md) decodes the MP3 and waveOut plays it on a thread of its own, so the Windows Volume Mixer lists the sound as this build, by the name and icon MenuMusic gives its audio session ("Thornswood" or "Thornswood Dev", #3207). It used to play in a hidden WebView2, whose sound Windows put under Microsoft Edge WebView2; the WPF MediaPlayer before that needed a Windows Media component the ship PC does not have. The sound output is opened the first time the music is wanted and closed while the game runs.

**Watched** (Watched.cs). Remembers the processes the last full look found and asks only those, by the handle each already has, whether they are still running. A full look happens again only when all of them have gone, and that look is the same one Checks.GameRunning makes.

**PathFence** (PathFence.cs). The one rule for whether a resolved path is inside a folder: it compares against the folder plus its separator, so `C:\Thornswood2` is not inside `C:\Thornswood`. Every pack write and delete in Updater and Sync is fenced with it (#3561). The setup program compiled it too until #4824 retired that program.

**InstallRights** (InstallRights.cs). The install folder is the installing account's own (#4699): the install window and Fix's move make it with rights for that account, the system and administrators only, inheriting nothing from the drive root above, where every signed-in account could change files, and refuse a folder another account owns. A folder that is already there keeps its rights, since setting them would reach the Steam and Vortex files Game hard links to.

**WindowFit** (WindowFit.cs). Keeps a window inside the work area of the monitor it is on, at any display scale. The size and the minimum are clamped to that work area at startup and again when the window lands on a monitor with another scale (#463). The setup program compiled it too until #4824 retired that program; the install window is the launcher's own now.
## 3. The Play sequence

From the button to the game starting, in the order it runs, with what each
step leaves behind. The list of files at the end of it is the answer to
"what is written or locked between pressing Play and the game window
appearing".

### The gate

`Shell.cs:2743 DrawStatus()` runs on every page change, scan and recheck. It
draws a row for each check in `Checks.cs:977 All()`, and a failed row counts
against Play unless it is advisory (`Shell.cs:2762 c.Blocks`); an advisory row
that fails is drawn amber instead. The rows live in `StatusList` on the
Diagnostics page now (#607); the Play page shows a one line summary of them
(`DrawStatus.UpdateReadySummary`), and both are updated in place rather than
torn down and rebuilt, so an unchanged pass does not flash or re-say itself.
A failing summary names the problem in a few words, the first blocking row's
`Check.Problem` and how many more ("Steam not running", "Wrong Skyrim build and
2 more"), with every one listed on hover (#3203); each row that can block sets
its `Problem` where `Checks.cs` makes it. While the Steam row blocks, the card
shows Open Steam (`Shell.OpenSteam`, steam://open/main), and the window's two
second tick redraws the rows when Steam starts or closes
(`Checks.SteamStillRunning`, a watch on steam.exe's handle like
`GameStillRunning`), so the card cannot go on saying "running" about a closed
Steam or "Steam not running" after it has started (#3204).
`DrawStatus.StatusRow` builds a row once and `DrawStatus.FillStatusRow` fills
it. Then it sets
`Shell.cs:2899 btnPlay.IsEnabled`, which turns the button on only when no row
counts against Play, none of
`playing`, `updatePending`, `collectionBarUp` or `ownGameBusy` is set, no work
is showing on the button (`playBar.Active`, see PlayProgress in section 2). The
button's words say which one is holding it: while work shows, what it is doing
and how far it has got (UPDATING 41%, 310 OF 740 MB), otherwise PREPARING THE GAME FOLDER,
INSTALL THE MODS FIRST, UPDATE THE MODS FIRST, WAITING FOR THE SERVER (this
copy's collection revision is ahead of the server's, so nothing needs
installing, #4115), CHECKING... (before GitHub's first answer), UPDATE FIRST
(a newer launcher found and not yet taken), DOWNGRADE FIRST, or in the shared
shape MAKE THORNSWOOD'S OWN FOLDER. `updatePending` starts true and only the
launcher check clears it: an answer with nothing newer, or a check GitHub did
not answer, since the site or GitHub being down never holds Play on its own
(#5608); a launcher Velopack did not install has nothing to check and is
cleared at once.

### Pressing it

| # | Where | What happens | Left behind |
|---|---|---|---|
| 1 | `Shell.cs:2305 btnPlay.Click` | Wired in Wire. A game this launcher already started goes to Play; otherwise StartPlay. | |
| 2 | `ShellChars.cs:39 StartPlay()` | | |
| 3 | `ShellChars.cs:46 OwnGameRequired` | `ShellOwnGame.cs:304 OwnGameRequired()` returns straight away in this shape. In the shared shape it offers to make the folder, or says what is in the way, and Play stops. | nothing |
| 3b | `ShellChars.cs:49 OwnGameRefreshIfDue` | `ShellOwnGame.cs:210 OwnGameRefreshIfDue()` asks `OwnGame.NeedsRefresh` off the window's thread (OffThread, awaited), then reads `ownGameBusy` again, since a bring-up-to-date queued at startup can begin inside that wait. When Vortex has deployed since the folder was made, it runs the same bring-up-to-date as Diagnostics, Bring it up to date from Vortex, and Play stops for it. When that succeeds, StartPlay runs again from step 1 (awaited inside `ShellOwnGame.cs:269 PlayAfterRefresh()`, so a folder still due straight after is caught), so one press ends in the game; when it fails, nothing more runs and the reason is shown. A folder that still does not match straight after is said and not refreshed again. When NeedsRefresh cannot be answered, a log line says so and Play goes on. | the game folder, through OwnGame.Refresh, only when due |
| 4 | `ShellChars.cs:56 Door.RecentlyCleared` | A yes from the site in the last five minutes skips the next step. | |
| 5 | `ShellChars.cs:61 Door.Check` | `Door.cs:106 Check()` on a pool thread: `Discord.cs:467 Join()` posts the ticket and the profile id currently in `skymp5-client-settings.txt` to thornswood.net `/api/play/join`. A yes comes back through `ShellChars.cs:75 StartPlay`, which runs StartPlay again from the top and passes this step. A no shows why (`Door.cs:204 Explain()`) and nothing more runs. | `Profile\door.txt` (the answer and when); `discord-name.txt` and `dev-allowed.txt` when they changed |
| 6 | `ShellChars.cs:97 Checks.GameRunning` | If a leftover or hand-started Skyrim is running and no Play hold is up, `ClearStuckGame(true)` closes it (asking first if visible) before Prepare touches `Data\Platform`; saying No stops without touching `Data\`, and clearing it falls straight into step 7 so the new session still gets a fresh character list and cleared choice file. | |
| 7 | `ShellChars.cs:112 Chars.Prepare` | Off the window's thread, awaited (OffThread). `Chars.cs:600 Prepare()`, below in its own table. It throws when the client settings or the character list cannot be written, and Play stops. | see below |
| 8 | `ShellChars.cs:125 Chars.KnownIds` | Every profile id this install could pick, then `ShellChars.cs:131 CheckIn` for each on a pool thread, posting each one to `/api/play/join` so the server's allowed list has it before the person picks. A failure is a log line; the game still starts. | |
| 9 | `ShellChars.cs:138 PlayAsync` | Into PlayAsync in ShellPlay.cs, awaited. Its first lines check `updatePending`, `collectionBarUp`, `ownGameBusy` and `OwnGameRefreshIfDue` again, because the button is not the only way in: Play() starts the same PlayAsync for those. | |
| 9b | `ShellPlay.cs:184 OwnGameRefreshIfDue` | Same as step 3b, for the ways in that are not the button. | |
| 10 | `ShellPlay.cs:186 Paths.Loader` | `Game\skse64_loader.exe` has to exist, `ShellPlay.cs:187 Paths.MpClient` (`Game\Data\SKSE\Plugins\MpClientPlugin.dll`) has to exist, and `ShellPlay.cs:190 Checks.MissingDistribution` must find no missing Thornswood Client Runtime files under `Data\Platform\Distribution`. | |
| 11 | `ShellPlay.cs:208 ClearStuckGame` | A Skyrim with no window is closed; one on screen is asked about. Then, off the window's thread and awaited, `ShellPlay.cs:235 OwnGame.CheckShared`: every archive the folder shares with the Steam copy still has the bytes on record (the change time is read, and the bytes only when it moved). One that changed stops Play and brings up the Downgrade card. | `Profile\OwnGame\shared.txt` and `changed.txt`, when anything moved |
| 11a | `ShellPlay.cs PlayWaitsForUpdate` | The channel is asked for the release its server runs now (#10247). A launcher behind it does not start the game: the update goes in, or Install now is offered when automatic updates are off. A check GitHub does not answer does not stop Play. | the update, when there is one |
| 11b | `ShellPlay.cs:255 MadeFromGame.Ensure` | The main menu, the notice board's two meshes and the collection's menus with no gold values (#3113) made from this machine's game and mod archives, only those missing or changed. A game that cannot make them still plays, and the log line says which file differs. Before Verify.Run, because the server's plugin list names Thornswood-Last.esp: judged first, a game that had not made it yet was refused as a mod that is not installed (#6181). | `Game\Data\Interface\startmenu.swf`, `Game\Data\meshes\thornswood\noticeboard01.nif` and `dropbox01.nif`; `Game\Data\Interface\skyui\config.txt` and `itemcard.swf`, `Game\Data\Interface\hudmenu.swf`, `AHZHudInfo.swf` and `exported\AHZHudInfo.swf`; `Game\Data\Interface\quest_journal.swf` (#3127); `Game\Data\Thornswood-Last.esp` from the release's recipe and the person's own plugins (#2791) |
| 12 | `ShellPlay.cs:265 Verify.Run` | Off the window's thread, awaited. Reads the plugin list, the server's manifest and the plugins' bytes. Any problem that would get the person refused: the Diagnostics page (Scan and Fix) opens with a message saying what to do, and Play stops. | nothing |
| 13 | `ShellPlay.cs:347 Verify.DeployPersonal` | `<Root>\Your Mods` copied into `Game\Data`, never a plugin. | those files in `Game\Data` |
| 14 | `ShellPlay.cs WriteDisplay` | The Display card's choices out of config.json into the game's files (`Display.cs Write`), every line they need together, because Display Tweaks reads most of its lines in some modes only (#10481). The mode is always written as its own Fullscreen and Borderless lines: commented out, as the collection ships them, Display Tweaks takes Skyrim's bFull Screen instead, and the game ran in exclusive full screen while the launcher said borderless (#5946). A size nobody picked follows the screen. | `Game\Data\SKSE\Plugins\SSEDisplayTweaks.ini`, `Profile\MyGames\SkyrimPrefs.ini`, each only when it changes |
| 15 | `ShellPlay.cs:369 Enforce.Apply` | Settings a mod rewrites on the way out, put back; no key opens the mod settings window (#9209); SkyrimPlatform at its normal log level with no text window; one actor draw distance for everybody (#963), and the logo movie off in the private profile (#7763). The private profile also changes the Ultra value of `fBlockLevel0Distance` from 60000 to 57000 to keep Whiterun streets clear after travel (#9494). Then `ShellPlay.cs:373 CrashDump.Apply`: the full crash snapshot on only when the person ticked it in Settings (#2626), and with it on, those whose crash staff marked looked at deleted, and any past the newest two (#2319). Then `ModMenuFiles.TakeOut`, in Thornswood's own folder only: a person's saved mod menu values out, so every mod runs on Thornswood's (#9210). | `Game\Data\SKSE\Plugins\OpenAnimationReplacer.ini`, `SkyrimPlatform.ini`, `CrashLogger.ini`, `Profile\MyGames\SkyrimPrefs.ini`, `Profile\MyGames\SkyrimCustom.ini`; old `crash-*.dmp` in `Profile\MyGames\SKSE` deleted; `Game\Data\MCM\Settings\*.ini` and `Game\Data\SKSE\Plugins\QuickLootIE\DefaultConfig.json` deleted |
| 16 | `ShellPlay.cs:380 AutoJoin.Apply` | `AutoJoin.cs:124 Apply()`: the address the server's name looks up to now (`Reach.Lookup`, off the window's thread, #8908) with the name beside it, the port, and where the client fetches the server's load order, through Hold.Around. SkyMP has no join screen; this file is the whole of joining. | `skymp5-client-settings.txt` when it changes |
| 17 | `ShellPlay.cs:410 ThornIni.Ensure` | The template, if the file is missing. | `Game\Data\SKSE\Plugins\Thornswood.ini` |
| 18 | `ShellPlay.cs:413 Mics.Apply` | The voice port and the voice address, for the game's overlay; an old `MicrophoneName` line is taken out (#4667). | `Thornswood.ini` |
| 18a | `ShellPlay.cs:441 GeneratedHere.Problem` | Off the window's thread, awaited. Reads the six bodies in the folder; one that is nude or cannot be read stops Play with a message box saying why and what will put it right (#405, #10587). The behavior files, bodies and outfits come with the release, built on the machine that ships (14 Dec 2026); nothing is built here. | nothing |
| 19 | `ShellPlay.cs:444 EnsureServer` | `ShellPlay.cs:129 EnsureServer()`: `SkyMp.Up`, off the window's thread, looks the server's name up and connects to the resources port at the address it gave (`Reach.Look`, #8908). A server elsewhere that does not answer is said in a box that says whether the name did not look up or the address did not answer, with Try again; one on this machine is started. | `Profile\server.pid` and `server.log`, local server only |
| 20 | `ShellPlay.cs:462 Keep.Restore` | Last thing before the game that can still say no, so nothing is left parked by a refusal. Our Data\Platform files back from `Profile\Keep`; other servers' plugins parked. | changed files in `Game\Data\Platform`; `Profile\Parked\*` and `parked.txt` |
| 21 | `ShellPlay.cs:463 Keep.LeaveNote` | The note that says this session is ours. The plugins idle without it. | `Game\Data\Platform\thornswood-session.txt` |
| 22 | `ShellPlay.cs:470 Hold.Take` | Read only handles on every kept file and the client settings, and an empty held stand-in where each parked plugin was. | locks, and the stand-ins |
| 23 | `ShellPlay.cs:479 Swap.Apply` | Windows' two Skyrim folders pointed at Profile. Throws, with the folder named, when Windows will not let one go. On the next line `playing` goes true, the theme music and the video behind the title stop, the button reads RUNNING and Quit game appears. | two junctions, two `.st-backup` folders, `Profile\swap.json` |
| 24 | `ShellPlay.cs:501 ProcessStartInfo` | For `Game\skse64_loader.exe`, with Game as the working directory and no arguments, started at `ShellPlay.cs:529 Process.Start`. The loader starts `SkyrimSE.exe` beside it. Then one log line names the launcher version, the newest pack applied and the display mode. | |
| 25 | `ShellPlay.cs:555 Discord.NewSession` | An id for this session, then `ShellPlay.cs:559 Discord.SessionStart` on a pool thread posts it to `/api/play/start`. | `Profile\logs-pending.txt` |
| 26 | `ShellPlay.cs:566 Presence.Start` | The Discord card, on its own thread. | |
| 27 | `ShellPlay.cs:568 PlayedFile` | Then `ShellPlay.cs:570 Stats.StartedPlaying`, a pause of 1.2 seconds, and the window minimises unless Keep launcher open is ticked. | `Profile\played.flag`, `Profile\stats.txt` |

If anything in Play throws, the catch at the end of it undoes the work in
this order: `ShellPlay.cs:584 Swap.Restore`, `ShellPlay.cs:585 Hold.Release`,
`ShellPlay.cs:586 Keep.Unpark`, `ShellPlay.cs:587 Presence.Stop`,
`ShellPlay.cs:588 Keep.TakeNote`. A reason longer than one line is shown in a
box.

### Inside Chars.Prepare (step 7)

| Where | What happens | Left behind |
|---|---|---|
| `Chars.cs:600 Prepare()` | The saves folder Skyrim will see, `Profile\MyGames\Saves`, becomes a junction to `Profile\Characters\saves`. A real folder there with files in it is moved aside whole, never deleted. SkyrimPlatform's scaffolding saves are deleted. | `Profile\Characters\saves`, the junction, maybe `Saves-before-Thornswood-<time>` |
| `Chars.cs:610 Ask` | Before the saves folder: the account's characters from the site (`/api/play/characters`), which mints the spare, buries the dead, brings back a PK undone and tidies the slots. Throws, and Play stops, when the site cannot hand them over. | |
| `Chars.cs:690 AutoJoin.SetChooseAtMenu` | `AutoJoin.cs:262 SetChooseAtMenu()`: the id played last and `chooseAtMenu` inside `gameData`, read back, and a throw if the file does not say what was written. | `skymp5-client-settings.txt` |
| `Chars.cs:692 WriteBrowserBackend` | Which in-game browser SkyrimPlatform uses (its log level and text window are Enforce's, step 15). Edited, never rewritten, and only when a value changes. | `Game\Data\SKSE\Plugins\SkyrimPlatform.ini` |
| `Chars.cs:703 WriteCharacters` | Names from the site's roster, then the list the menu draws. Throws when it cannot be written. | `Game\Data\Platform\thornswood-characters.json`, `Game\Data\Platform\UI\thornswood-characters.js` |
| `Chars.cs:707 ChoiceFile` | Last session's choice and forget files deleted, so neither is read as this session's. | |

### What is on disk when the game window appears

Written or rewritten, when anything needed changing:

- `Profile`: `door.txt`, `Characters\saves`,
  `MyGames\Saves` (a junction), `MyGames\SkyrimPrefs.ini`, `MyGames\SkyrimCustom.ini`, `Parked\` and
  `parked.txt`, `swap.json`, `logs-pending.txt`, `logs-retry-<session>.dat`,
  `played.flag`, `stats.txt`,
  `launcher.log`, and with a local server `server.pid` and
  `server.log`.
- `Game\Data\Platform`: `Plugins\skymp5-client-settings.txt`, any kept file
  put back, `thornswood-session.txt`, `thornswood-characters.json`,
  `UI\thornswood-characters.js`.
- `Game\Data\SKSE\Plugins`: `SkyrimPlatform.ini`,
  `SSEDisplayTweaks.ini`,
  `SKSEMenuFramework.ini`, `Thornswood.ini`.
- The files made from the game and the collection's mods (MadeFromGame),
  the behavior files, bodies and outfits the release carries, built on the
  machine that ships (GeneratedBuild), and anything from `<Root>\Your Mods`.
- Windows' `Documents\My Games\Skyrim Special Edition` and
  `%LOCALAPPDATA%\Skyrim Special Edition` are junctions into Profile, with the
  real folders beside them as `.st-backup`.

Deleted: `Game\Data\Platform\thornswood-choice.txt` and `thornswood-forget.txt`.

Locked read only until the game closes: every file in `Game\Data\Platform`
that has a kept copy in `Profile\Keep`, `skymp5-client-settings.txt`, and the
empty stand-ins where parked plugins were.

### While the game runs

`ShellChars.StartChoiceWatch` watches only `Game\Data\Platform\thornswood-choice.txt`
while the game runs, including when this launcher takes over a running session.
A create, write or rename posts one pending read to the window thread. The
two-second timer still calls `PollChoice` there if notifications are missed
or unavailable. Both paths check the game process. `Chars.ReadChoice` waits
for the complete line with the profile id, pick time in milliseconds and
newline. Only a different id or pick time starts another join. Stopping the
watch invalidates pending reads, including at a failed start or launcher exit.

A new id is told to the site, which keeps the list (`Chars.Chose`), handed to
voice and checked in. The timer keeps a join pass for the character picked
(`JoinPass.cs:82 Tick()`, #937): fetched from the site at every pick, the same
character picked again too, and every minute after (a pass proves one session, #1320), and left in `Game\Data\Platform\thornswood-pass.txt`
for the front plugin to hand the game server, which ends a session without
one. The pass's own key goes beside it in `thornswood-pass-key.txt`, named by
the pass's mac, for the client to prove the pass on its own connection when
the game server challenges the login (#1320). Nothing in this loop writes the client settings: a write to that
file reloads every plugin in the running game.
No update is looked for while the game runs (`StartLauncherPoll` skips a
session): the check after the game closes finds one, and the site's join pass
refuses a launcher older than the channel's at the next Play.

### When the game closes

The first tick that finds no game runs, in order:
`Shell.cs:2562 Presence.Stop`, `Shell.cs:2563 Hold.Release`,
`Shell.cs:2564 Keep.TakeNote` (the session note goes),
`Shell.cs:2565 Swap.Restore` (Windows' folders back, `swap.json` gone),
`Shell.cs:2567 Keep.Unpark` (parked plugins home, or into `Profile\Isolated`
when their launcher has already written a new copy),
`Stats.StoppedPlaying`, then `Discord.CaptureSessionEnd` on a pool thread.
The same capture that selects this game's crash file also sets its end
reason. Either that file, even if empty, or a Windows exception marks a
crash. Play waits for this local capture. On a pool thread,
`Chars.AddPlaytime` records the character's time, `Discord.SessionEnd`
records the captured end, and the log upload sends its captured payload,
`Shell.cs:2618 CrashDump.AfterSession`
(when a crash log was written this session, a line naming it and the
snapshot beside it), `Shell.cs:2635 Checks.LastRunFrom` (a
warning if that session ran some other Skyrim), and `Shell.cs:2648 Verify.Run`
on a pool thread. A game closed for an update then fetches and installs it
(`Shell.cs:2684 CheckUpdatesBackground`).

`Discord.SendSessionLogs` counts UTF-8 bytes in the complete JSON request,
including the scan results, escaped log text and punctuation. It keeps the
launcher log and crash report first, skips a file that would take the request
over 1 MiB and tries the remaining files in order. This keeps a large log with
non-ASCII text from causing the site to reject the whole report (#9556).

The window then comes back to the front (`win.Activate`) with the keyboard
on its frame rather than on Play: the game's start moved it there
(`MainWindow.FocusOffButtons`), because the window gives the keyboard back
to the last control that had it, and a key still going to the game pressed
Play and started it again (#4550, `launcher\tests\test-4550-play-after-quit.ps1`).

### Closing the launcher

`Shell.cs:2493 win.Closing` asks first when a game is still running, then
runs Swap.Restore, Hold.Release and, when no game is running, Keep.Unpark.

## 4. The six shared files

docs/guide/how-work-moves.md asks for a line in #staff-updates before any of these is edited, because both
machines work in them.

| File | What it is | Why both machines are in it |
|---|---|---|
| `launcher\app\Shell.cs` | The window, startup and the whole Play sequence. | Nearly every change that adds a button or a step touches it. |
| `launcher\app\Checks.cs` | The rows that gate Play, and finding and closing the game. | A new requirement for Play is a new row here. |
| `launcher\app\Keep.cs` | Our Data\Platform files put back and other plugins parked. | Anything new the plugins ship under Data\Platform, and how the main and dev builds share a game. |
| `launcher\app\Hold.cs` | The read-only hold while the game runs. | It holds exactly what Keep keeps, so they change together. |
| `launcher\app\Updater.cs` | `Version` and what every update shares; the update itself, the launcher's Velopack package from GitHub with the game files in it, is the same class, in VeloUpdate.cs, SyncPackage.cs and Sync.cs. | Nothing in the source carries the launcher's number: `Version` is read from the exe, which the build numbers (`-p:Version`, #5179). |
| `scripts\release\Publish-Update.ps1` | Diffs the build, packs what belongs by Ship-Rules.ps1, uploads, writes the site's version.json, which only launchers from before #5608 read; it goes with #5783. | Ship runs it on whichever machine ships: main from Patrick's, dev from either. |
