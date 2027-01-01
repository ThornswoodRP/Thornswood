# The test harnesses

Run `node tests/test-7071-claim-eligibility.js` for the real door compiler's
general claim-site rule over synthetic plugins: stable existing holdings,
exterior pairs, standalone gates, exact protected doors and safe passage.
`node game/tests/test-502-jail-rules.js`, `node game/tests/test-502-jail-cells.js`
and `node game/tests/test-scenario-offices.js` retain actual guard-cell controls
while ordinary ownership no longer depends on a Jarl office.

Run `node game/tests/test-7071-riften-gate-claim.js` for claiming Riften's
existing gates from either side, the normal deed and holder flow, safe inside
egress, active guard cell controls and unrelated door mappings. It executes the actual
door-map and property sources against an isolated engine and storage fixture.

Run `python tests/claimable-door-unlocks-cases.py` for the three individually
reviewed authored-lock records. These controls use synthetic plugin fixtures,
the actual door-table builder, record reader/writer and recipe reconstruction.
They do not open an installed game. A full content build must still pass the
exact source/record/dependency guards before the change can be released.

Run `python tests/riftweald-unlock-cases.py` for the exact Riftweald door and
bolt record controls. It uses synthetic plugins, the real record writer and
reader, and the real door-table builder; no installed game or native build is
needed. The real content build must separately pass the strict winning-record
guards before this change can be accepted for release.

## What they are

Every `test-*.js` and `test-*.ps1` here checks one thing the scripts, the
launcher, the plugins, the gamemode or the site promise, by reading the files
or by running a piece of them against a scratch copy. None of them talks to
the VPS or to GitHub unless it says so at the top (`test-branch-rules.js
--live` is one that does; `test-collection-revision-2.ps1 -Live` reads both
servers' manifests over plain HTTP). One that asks a
GitHub repository which commits a branch has asks git, through
`tests\fork-git.js`, and not GitHub's REST API: signed out, that allows 60
requests an hour per address, and a cloud thread's address is shared (#3052).
The nightly checks (`.github/workflows/nightly.yml`) run every one of them
on the VPS each night and open an issue when one fails; on a pull request,
run the ones your change touches yourself.

Most of them run on every pull request as well, in the build check
(`.github/workflows/build.yml`, the job "gate", in five shares on five
runners at once): every
`test-*.js` and `test-*.ps1` here that `gate-excluded.txt` does not name, as
`scripts\dev\Gate-Harnesses.ps1` lists them when the build runs (issue
#3009). A new harness is on that gate the moment it is in this folder or in
a product's own tests folder, and touches no shared line; say in its header
why it exists. One that reads only one product goes beside that product
("Beside their product" below), and one that reads two or more goes here.
To keep one off the gate, add a line to `gate-excluded.txt`, `name  reason`, in name order. A
harness build.yml runs in a step of its own (`test-old-name-gone.js`, issue #497)
has a line there too, "own step in build.yml", so the gate does not run it
twice. The "not sorted yet" lines are minutes together, which is why they
come onto the gate a few at a time.

The voice service's own harnesses are beside it in `voice\tests\`, and the
bot's Python ones in `bot\tests\`, because they are run from there.

## Beside their product

The repository's folders are grouped by product, with each product's
harnesses beside its code (plan line 42, 1 Nov 2026). A product's harnesses
go in a `tests` folder of its own, one folder below the top:
`launcher\tests\`, `site\tests\`. This folder keeps the checks that are
about the whole repository (the gate, the words, the secrets, the scripts'
paths), the harnesses that read two products or more, the shared helpers
(`Windows.ps1`, `Launcher-Csc.ps1`, `launcher-csc.js`, `fork-git.js` and the
rest) and `fixtures\`. Moved on 1 Nov 2026: the launcher's
(`launcher\tests\`), voice's (`voice\tests\`) and the site's
(`site\tests\`). Moved on 12 Nov 2026: the game's (`game\tests\`), every
harness that reads only the game: the gamemode and its parts, the game's
plugins, data and pages, and the builders in `scripts\dev` and
`scripts\mods` that make its tables; and the scripts' (`scripts\tests\`),
every harness that reads only the box, release and developer scripts. A
harness that reads two products, the game and the launcher say, stays here,
because it checks how they fit together. A pull request that adds a harness
here is held to that before it merges (#9702): the check "New harnesses are
in the right folder" runs each new one under the gate's Windows trace, and
fails, naming the folder it belongs in, when the trace shows it read only
one product. The few that open pull requests
were changing on 12 Nov stay here until those merge (#5341).

A product's harnesses are no part of it. `LauncherVersion.ps1` and Ship's
launcher fingerprint leave `launcher\tests` out, so a change to one gives no
launcher a new number, and the merge release leaves `launcher\tests` and
`game\tests` out, so a change to a check starts no release.

The gate and the nightly find both kinds through one list,
`scripts\dev\Harness-Files.ps1`. A harness here goes by its file name, as
before; one beside its product goes by its path from the repository with
forward slashes, `launcher/tests/test-498-msbuild.ps1`, in the gate's report,
in a pull request's pick, in `gate-excluded.txt` and in
`Nightly-Harnesses.ps1 -Only`. A shared helper stays here. A `.ps1` harness
beside its product reaches it from the repository folder, the shape
`test-2957-windows-one-way.ps1` looks for, and a `.js` one two folders up:

```
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
const lc = require('../../tests/launcher-csc');
```

A check that reads a whole product folder for something its code must never
do leaves that folder's `tests` out, since a harness names the very thing it
looks for (`test-browser-args.ps1`, `test-3003-one-install-rule.ps1`, and
the checks that read every script, which leave `scripts\tests` out).

Moving a product's harnesses is one pull request for that product, and only
while no open pull request changes any of them: a moved file and an edit to
it in another pull request conflict. The move changes, in that same pull
request, every line that names a moved harness by its old path, here, in the
workflows, in the scripts' comments and in the docs.

## Where they look

They moved here from `tools\` on 25 September (issue #440, phase 5), and
`tools\` itself went on 29 September (phase 10). Each one finds the repository
folder from here, one folder up: a `.js` harness usually through `REPO_DIR`,
`ROOT` or `REPO`, declared at its top as `path.join(__dirname, '..')`, and a
`.ps1` harness through the line after its `$Here = $PSScriptRoot` that points
`$Here` at the repository folder. One beside its product is two folders below the
top, so its path goes up twice (`path.join(__dirname, '..', '..')` and its `$Here`
goes up twice). A new harness does the same; copying the top of an existing one
is the easy way.

## Running them

From the repository folder:

```
node game\tests\test-farming.js
pwsh -NoProfile -File tests\test-ship-rules.ps1
```

and one beside its product by its path, `pwsh -NoProfile -File
launcher\tests\test-498-msbuild.ps1`.

A harness prints a PASS or FAIL line per check and exits 1 when anything
failed. Every harness ends on its count: after its last check it prints
`N passed, M failed` to its output, which its name may lead
(`test-512-trading-company: 26 passed, 0 failed`) and more may follow
(`, 1 skipped`). One that stops at its first failure, with node's
`assert` say, still prints its count once its checks are through. The gate and
the nightly fail a harness that exits 0 with no count, with a check after its
count, or whose count says something failed (#10531): exit 0 says only that
nothing threw, and on 28 Dec 2026 a harness that stopped after 4 of its 33
checks passed that way. What it writes to its errors is no part of this, and
neither is a line that is no check after the count, such as one a module it
loaded logs from its own timer. A harness that
reads something only one machine has, such as the game folder, says SKIP
for that part and checks the rest.

Those lines are what the gate's report is made of (#5295). Every line that
starts PASS, FAIL, SKIP or NOT RUN, after any spaces, is one check, named
by the rest of the line, in the report scripts\dev\Nightly-Harnesses.ps1
-Report writes and on the run's page. When a harness exits non-zero without
printing a FAIL line (such as an uncaught assertion failure or crash), the
runner records a failing check from its exit. Where a harness prints checks, give
each check a line of its own that names it, and print nothing else that starts
with one of those words.

## Run by hand

Every script in this folder is a harness, run by a workflow step, used by
another script, or listed here with the command that runs it;
`test-4195-every-test-script-runs.ps1` fails on one that is none of those
(#4195). These check code against a built server addon, installed records and
the game's own plugins, which no gate or nightly machine has, so they are run
by hand on a machine that has them. None connects to Main or Dev: each
starts an offline server of its own on a port the system picks.

```
node tests/native-merchant-settlement.js <built addon .node> <installed record .json>
node tests/native-retrieval-sources.js <built addon .node> <Skyrim Data folder> <scratch folder> [mammoth|orchard]
node game/tests/test-npc-merchant-native.js <built addon .node> <installed record .json>
node game/tests/test-npc-shared-native.js <built addon .node> <installed record .json>
```

- `native-merchant-settlement.js` runs merchant sales and a quest payment
  through the addon itself: the private economy ledger written and read back
  after a reload, each saved debit and credit, a quest record that cannot pay
  twice, and a ledger write refused through a folder the site serves. It
  leaves its scratch folder in the temp folder, since the addon may still
  hold files there.
- `native-retrieval-sources.js` holds the seven retrieval sources in
  `game/data/merchant-retrievals.json` to the addon's own record lookup:
  winning plugin, raw id and the hash of every field. `mammoth` adds the
  three mammoth placements and `orchard` those and the ten orchard ones,
  with a write and read back of the orchard plots. Each plugin must match
  its pinned sha256, and the scratch folder must be inside `temp` two
  folders above the repository.
- `test-npc-merchant-native.js` loads NPC population data and tests merchant
  purses and stock initialization against the built server addon.
- `test-npc-shared-native.js` verifies shared NPC runtime population batches,
  callback limits, and memory usage against the built server addon.

The compiled seasoning check reads the locally built
`game/content/Thornswood-Content.esp` and `game/content/Thornswood-Last.esp`,
with `game/data/recipes.json` and `game/data/last-plugin.json` generated from
the same source and load order. The normal compiler reads the installed
master plugins without changing them. Run it after the normal content
compiler has built both plugins:

```
python tests/test-4610-compiled-records.py
```

It checks all the garlic and salt recipe overrides, their ingredients,
yields, conditions and unique identifiers, the five Content masters, and
the disabled shells left without Last. This runs on a machine with those
built plugins because releases distribute Last only as its recipe and
manifest. The hosted source-stage and generated-table checks remain on
the gate.

## Parts that need the game's own files

These harnesses run on the gate and the nightly like any other, but one part
of each reads the game's own files: Skyrim.esm and the collection's plugins
in the Data folder, the load order, Thornswood-Last.esp made from its recipe
(`tests/last-plugin-made.js`), or the launcher's installed game and its
records. No gate or nightly machine has the game, so there that part prints
a SKIP line, and the nightly's summary lists the harness under those that
passed with parts skipped (#4197). To run that part too, run them on a
computer where the launcher has installed the game, from pwsh at the
repository root. Each reads the game where the launcher puts it
(`C:\Thornswood`, or where `scripts\release\Where.ps1 Install` says); the
lines that set a variable point the ones that read one there.

```
$env:THORNSWOOD_DATA = 'C:\Thornswood\Game\Data'
$env:THORNSWOOD_PLUGINS = 'C:\Thornswood\Profile\Default\plugins.txt'
$env:TS_DATA = $env:THORNSWOOD_DATA
$env:TS_PLUGINS = $env:THORNSWOOD_PLUGINS
$env:THORNSWOOD_GAME_DATA = $env:THORNSWOOD_DATA
$env:SKYRIM_ESM = 'C:\Thornswood\Game\Data\Skyrim.esm'
$env:THORNSWOOD_GAME = 'C:\Thornswood\Game'
$env:THORNSWOOD_SERVER_DIST = '<built server folder with scam_native.node>'
node game/tests/test-1896-worldspaces.js
node game/tests/test-1909-own-worlds.js
node game/tests/test-2258-house-parts-hidden.js
node game/tests/test-2484-gates-unlocked.js
node game/tests/test-2551-place-holds.js
node game/tests/test-2553-station-sites.js
node game/tests/test-2622-start-spots.js
node game/tests/test-2675-hair-dye.js
node game/tests/test-3150-hold-only.js
node game/tests/test-502-no-bounty.js
node game/tests/test-516-woodworking-benches.js
node game/tests/test-other-server-name-gone.js
node game/tests/test-papyrus-events.js
node game/tests/test-2468-last-plugin.js
node tests/test-2551-building-holds.js
node tests/test-2679-furniture.js
node tests/test-3077-floor-items.js
node tests/test-5191-content-from-sources.js
node tests/test-arrivals.js
node tests/test-third-party.js
pwsh -NoProfile -File launcher/tests/test-client-by-hash.ps1
pwsh -NoProfile -File launcher/tests/test-covered-bodies.ps1
pwsh -NoProfile -File launcher/tests/test-steam-updates.ps1
pwsh -NoProfile -File scripts/tests/test-bodies-retired.ps1
pwsh -NoProfile -File scripts/tests/test-master-flag.ps1
pwsh -NoProfile -File scripts/tests/test-npc-settings.ps1
pwsh -NoProfile -File tests/test-2177-platform-unused.ps1
pwsh -NoProfile -File tests/test-address-library.ps1
pwsh -NoProfile -File tests/test-chargen-gone.ps1
pwsh -NoProfile -File tests/test-mustcopy-distribution.ps1 -FilesList (Join-Path (& .\scripts\release\Where.ps1 Install) 'Profile\OwnGame\files.txt')
pwsh -NoProfile -File tests/test-no-bethesda-files.ps1
pwsh -NoProfile -File tests/test-not-ours.ps1
pwsh -NoProfile -File tests/test-ship-lists.ps1
pwsh -NoProfile -File tests/test-ship-rules.ps1
```

- `test-2258-house-parts-hidden.js` also needs HearthFires.esm and
  `test-5191-content-from-sources.js` Gourmet.esp in that Data folder.
- `test-steam-updates.ps1` and `test-chargen-gone.ps1` also read Skyrim's own
  Steam copy, and `test-npc-settings.ps1` the built server's
  `scam_native.node`; without them those parts still say SKIP.
- `test-4197-game-halves.js` holds this list: every harness that reads one
  of these variables, or makes Thornswood-Last.esp, is in it; every one in
  it can say SKIP, so a run without the game is never counted as checked;
  and every variable a harness here reads is set above.

## A harness that runs box code, or needs Windows

The box runs its scripts in PowerShell 7 (#5356), the same pwsh that runs the
harnesses, on Windows and on Linux. A `.ps1` harness that runs a box script
in a child shell dot-sources `tests\Windows.ps1` and asks it for that shell,
which works on every OS:

```
. (Join-Path $PSScriptRoot 'Windows.ps1')
$boxPs = Get-BoxPowerShell
$o = & $boxPs -NoProfile -NonInteractive -File $script 2>&1
```

cmd.exe, a scheduled task, a folder's ACL, WMI and the .NET Framework are
only on Windows. A harness that needs one asks `$OnWindows` before it names a
Windows path, and its SKIP line names what Windows has that it needs:

```
if (-not $OnWindows) {
    Write-Host 'SKIP  the task check: it registers a scheduled task, which only Windows has'
    Done
}
$cmd = Get-WindowsPath 'System32\cmd.exe'
```

Off Windows it says SKIP for that part and checks the rest, or, when the
whole harness is about Windows, prints one `NOT RUN` line saying why and
exits 0. Every script runs in PowerShell 7 (#5356), so a harness that
runs one in a child shell asks `Get-BoxPowerShell`. `Get-WindowsPowerShell`
is only for what the launcher leaves a person's PC to run in Windows
PowerShell 5.1 (the uninstall's farewell), and only a launcher harness asks
for it. A harness that loads `tests\Launcher-Csc.ps1` has
`$OnWindows` from it too.

Before issue #2957 each harness found these itself, by joining onto
`$env:SystemRoot` or asking `Get-Command` for powershell.exe, and copied the
line from the harness before it; off Windows the join stopped harness after
harness on its first lines. `test-2957-windows-one-way.ps1` fails on a
harness that names `$env:SystemRoot` or `$env:WINDIR`, runs powershell or cmd
by name, asks `$IsWindows` (which 5.1 does not have), or uses `$OnWindows`
without loading `Windows.ps1`.

The temp folder is `[IO.Path]::GetTempPath()`, never a path built on
`$env:TEMP` or `$env:TMP`, which only Windows sets (#2965). A harness may set
TEMP for a script it runs and put the old value back; `test-temp-folder.ps1`
fails on any other read of them.

A path a harness compares with what a script prints is built with
`Join-Path` or `[IO.Path]::Combine`, and a key written with `\`, like the
swallow baseline's, is made from a path by replacing
`[IO.Path]::DirectorySeparatorChar`. Off Windows `\` is part of a file name.

A `.js` harness does the same with `process.platform === 'win32'`: off
Windows it says SKIP for the part that needs Windows, with why, and checks
the rest. A path it builds from a name written with `\` splits the name
first (`path.join.apply(path, [dir].concat(rel.split('\\')))`), and a script
that reads the game folder matches each folder and file in any case, as
Windows does (`Check-SkyUIMenus.js` `looseFile`). Launcher C# is built by
`tests\launcher-csc.js` (`build`, `run`, `buildProject`), which works on any
machine with the .NET SDK; the bot's Python is `tests\bot-python.js` (#3005).

## A harness that compiles launcher code

A `.ps1` harness that compiles C# out of `launcher\app` dot-sources
`tests\Launcher-Csc.ps1`, which builds it the way
`launcher\app\Thornswood.csproj` does: the .NET 10 SDK, the project's target
framework, `LangVersion` and packages (#4823). That works on Linux as well as
on Windows, so the harness builds and runs the code everywhere, and says SKIP
only for a part where the code under test itself does something only Windows
has (a kernel32 call, an NTFS hard link). `Add-LauncherType` loads a library
into this PowerShell, which runs on .NET 10 too; `Build-LauncherCode -Exe`
with `Invoke-LauncherExe` runs a driver as a program; `-Launcher` builds the
whole launcher beside it; `Add-LauncherAssembly` builds the project itself.
The file's header has every switch. A build throws with the compiler's words
when the code does not build:

```
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
$asm = Add-LauncherType -Source $configSrc, $stub
$T = $asm.GetType('Thornswood.Updater')
```

A few launcher files are also loaded by scripts with `Add-Type`
(`scripts\mods\LoadOrder.ps1` loads `VortexProfileState.cs`,
`scripts\mods\Generated.ps1` loads `Generated.cs` and the files beside it,
`scripts\release\Go.ps1` loads the `FromGame*.cs` files). Every script runs
in pwsh 7 (#5356), whose `Add-Type` compiles with its own Roslyn against the
.NET it runs on, with none of the project's packages. A harness for such a
file loads it through the script itself (`test-vortex-profile-state`), or
calls `Test-ScriptAddType` from `tests\Launcher-Csc.ps1`, which makes the
script's own `Add-Type` call in a pwsh of its own and throws with what the
compiler said (`test-2827-from-game`, #5968):

```
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
Test-ScriptAddType -File (Join-Path $App 'VortexProfileState.cs')
```

Before issue #2821 eighteen harnesses compiled launcher code with `Add-Type`
or a `CSharpCodeProvider`, copied from one to the next: C# 5 under Windows
PowerShell and .NET 8's libraries under pwsh, never the build's compiler.
`test-2821-launcher-compiler.ps1` fails on a harness that names launcher or
setup code and gives `Add-Type` anything but C# written out in full in the
harness itself (a stand-in server or a probe of a Windows call is that), or
makes a `CSharpCodeProvider`.

## A harness that reads a child's error

pwsh's default error view wraps a script error's message at the console's
width, at a space, and starts the next line with `     | `. A check that looks
for a phrase in that text then passes or fails by how long the temp folder's
path is and how wide the console is: on 20 October two checks failed only on
the runners whose profile folder names are 16 characters longer (#2933). A
child whose error a check reads runs with `$global:ErrorView = 'NormalView'`,
which prints the message as written: as the first line of the script it
writes, or through a launcher like `Child` in `test-bad-json-records.ps1`.

## A harness that starts a service

Several builds run at once on the VPS and share its 127.0.0.1, so a harness
never gives a service a fixed port. It asks the system for one nothing holds
(listen on 0 and read the port back) and passes it in through the setting the
service already reads, `THORNSWOOD_VOICE_PORT` or `THORNSWOOD_DOCS_PORT`. A
server in the harness's own process listens on 0 and is asked on the port it
got. One that starts the voice service or the site asks nothing of the port
until that copy has printed its own `[voice] listening on` or
`[thornswood-docs] listening on` line for it, and fails saying so when the
service stops first because something else took the port. Before issue #1703
a run read another run's `/health` as its own, and before #1727 twelve site
harnesses polled the port they had let go until anything answered.
A `.ps1` harness does the same with its `Wait-OwnLine`, which reads the
child's output up to that line, and so does any stand-in it starts on a port
it let go (the GitHub stand-in in `test-site-assets.ps1`); before #1755 five
of them drained the output unread
and polled the port. `test-1703-test-ports.js` fails on any `.js` harness here
or in a product's tests folder that names a fixed port, or on any `.js` or `.ps1` harness that
starts the site without waiting for that line.

## A harness that stops a process

Six harnesses run at once on a gate machine, and Windows gives a process
number that has come free to the next process that starts, within seconds.
So a harness never stops a process by a number alone: not one it wrote down
when the process started, not one a pid file or a log line gave it, and not
CIM's `ProcessId`, since by the time it stops that number the process may
have ended and the number may be another harness's. It stops what it started
through the Process object it holds (an open handle keeps the number its
own), or with `tests\OwnProcesses.ps1`: `Stop-MarkedProcess` for a process
known by its mark, its number and the moment it began, and `Enter-RunJob`
with `Stop-RunJob` for everything it and its children started. Stop-Process
and `taskkill /PID` are given only the `Id` of a Process object the harness
holds. Before #8130, #8140 and #7922 three harnesses ended other harnesses'
processes this way, and those failed on changes that never reached them.
`test-7922-stop-own-processes.ps1` fails on any PowerShell harness here or
in a product's tests folder that stops a process by a number alone.

## A harness that runs the launcher's voice

Since #4823 the launcher's voice is C# (`launcher\app\VoiceSession.cs` and
the `Voice*.cs` beside it), not the page `voice-host.html` that harnesses ran
in node's vm. A `.js` harness runs it with `tests\voice-launcher.js`, which
builds `tests\voice-launcher\VoiceDriver.csproj` with the .NET 10 SDK on any
machine, into the temp folder, and starts one copy per launcher. The driver
compiles the launcher's own voice files with a stand-in only for the Windows
audio (a tone for a microphone, and the session's own mixer read back for the
speakers), and is driven by JSON lines: `clock: 'manual'` with `wire: 'fake'`
runs the session's jobs and timers only when the harness says, against
sockets the harness answers for the service, and `clock: 'real'` with
`wire: 'ws'` connects it to a voice service the harness started, with real
connections between launchers. The header of `voice-launcher.js` has the
calls.

`test-voice-hrtf.js` holds the launcher's HRTF panner (`launcher\app\VoiceHrtf.cs`)
to Chrome's own: the driver's `--hrtf` tool renders a signal through it, and
`tests\chrome-audio.js` renders the same signal through a PannerNode in a
headless Chrome over the DevTools protocol, with node's own WebSocket and no
packages. `chrome-audio.js` finds Chrome on its own (CHROME names one); with
none on the machine those checks say SKIP. Its cost check reads the bench
thread's own CPU clock, not a wall clock, so other harnesses busy on the same
cores don't count against the mix (#5654).
