<#
  Install-Thornswood.ps1

  Everything the client needs, in one run, in the order it has to happen in.

  This replaces the sequence you have been typing by hand: the content plugin,
  the SkyMP client (the recorded build only, through Sync-Client.ps1), the
  gamemode, the preflight check and the launcher build. Each step names the
  files it must leave behind, and a step that exits
  cleanly without leaving them is treated as a failure, because those are the
  ones that reach five people before anybody notices.

  By default the run ends by publishing a dev release: Ship.ps1 -Channel dev,
  which needs this machine's VPS access and signing
  (docs/guide/set-up-a-machine.md, "Setting up a machine"). It never
  publishes to main. The Ship builds from the dev folder this machine
  records (Setup-ShipMachine.ps1 -Channel dev -Root <folder>), not from the
  play install this run installs into; -Root, when given, goes to both. Ship sends no launcher (#4825), so the launcher is built
  and put in place here either way. -NoShip only installs: the steps run, the
  launcher is built and put in place here, and nothing is published. A
  publish that does not finish stops the run with exit 1 (#4427).

  Nothing here starts a server or a game. When it finishes, press Play.

      .\Install-Thornswood.ps1              the lot, then a dev release
      .\Install-Thornswood.ps1 -NoShip      the lot, nothing published
      .\Install-Thornswood.ps1 -Only launcher,gamemode

  Step names for -Only and -Skip:
      content  client  gamemode  check  launcher
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [string]$Root   = (& (Join-Path $PSScriptRoot '..\release\Where.ps1') Install),
    [string]$Server = (& (Join-Path $PSScriptRoot '..\release\Where.ps1') ServerDist),
    [string]$Client = (& (Join-Path $PSScriptRoot '..\release\Where.ps1') ClientDist),
    [string]$ServerIp = '',
    [string]$ServerPort = '7777',
    [string[]]$Only = @(),
    [string[]]$Skip = @(),
    [switch]$SkipBody,
    # Publishing to the DEV channel is the default, not an extra step to remember.
    # docs/guide/release-to-dev.md: everything goes to the dev build first. A bare Ship.ps1 is
    # the live release, so this always passes -Channel dev (never main).
    # -NoShip skips publishing.
    [switch]$NoShip,
    [string]$Notes,
    [switch]$NoPause
)

# Deliberately NOT Set-StrictMode. Strict mode is inherited by every script
# this one calls, and the scripts below were written and tested without it, so
# turning it on here makes them fail on lines that have always been fine. The
# same goes for ErrorActionPreference: each of them sets its own.
Set-StrictMode -Off
$ErrorActionPreference = 'Stop'   # before any file loads, so one that is missing stops here (#3006)

$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here 'Close-Launcher.ps1')   # Test-GameRunning and the launcher's, asked below
$ErrorActionPreference = 'Continue'
if (-not $ServerIp) { $ServerIp = Get-ThornswoodVpsAddress }
$Data = Join-Path $Root 'Game\Data'

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('=' * $m.Length) -ForegroundColor DarkGray }
function Good($m) { Write-Host "  [ok]   $m" -ForegroundColor Green }
function Bad($m)  { Write-Host "  [FAIL] $m" -ForegroundColor Red }
function Note($m) { Write-Host "  $m" -ForegroundColor DarkGray }

Write-Host ''
Write-Host '  THORNSWOOD  -  install everything' -ForegroundColor White
Note $Root

if (-not (Test-Path -LiteralPath $Root)) {
    Write-Host ''
    Say "STOP. $Root does not exist. Point -Root at the build folder." 'Red'
    if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
    exit 1
}

# A game left running from this install holds the very files every step below
# writes, and the failure it produces says "access denied" rather than "close
# Skyrim". Only a game run from $Root\Game counts: until 12 Oct any SkyrimSE on
# the machine did, so another Windows account's game, or another build
# runner's stand-in, stopped this run (#2410). Close-Launcher.ps1 says how.
if (Test-GameRunning -Root $Root) {
    Write-Host ''
    Say "STOP. Skyrim is running from $(Join-Path $Root 'Game'). Close the game first, or these files cannot be written." 'Red'
    if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
    exit 1
}

# Run through powershell -File, -Only content,client arrives as one string
# rather than two, because -File does not parse arrays. Splitting here means it
# behaves the same whether it was typed in a session or into a shortcut.
$Only = @($Only | ForEach-Object { $_ -split ',' } | Where-Object { $_ } | ForEach-Object { $_.Trim() })
$Skip = @($Skip | ForEach-Object { $_ -split ',' } | Where-Object { $_ } | ForEach-Object { $_.Trim() })

if ($SkipBody) { $Skip += 'body' }

# A launcher open on this install holds its own program, which the launcher
# step below replaces, and that step came last: the content, the client and
# the gamemode were already written when it closed the launcher, without
# asking, and when the program could still not be written the run stopped
# part way, the new game files beside the old launcher (#4758). So it is
# looked for here, beside the Skyrim check, before any step writes: asked
# about, closed on yes, and on no, or with nobody there to ask (-NoPause),
# the run stops with nothing changed. Only a run whose steps write needs it;
# the preflight alone writes nothing.
$writes = @('content', 'client', 'gamemode', 'launcher' | Where-Object { (@($Only).Count -eq 0 -or $Only -contains $_) -and $Skip -notcontains $_ })
if ($writes.Count -gt 0) {
    $open = Get-LauncherProcesses -Root $Root
    $mine = @($open.Mine | Where-Object { $null -ne $_ })
    if ($mine.Count -gt 0) {
        Write-Host ''
        Say "The Thornswood launcher is open from $($open.Exe)." 'Yellow'
        Say 'It has to close before anything is written, or its program cannot be replaced and this stops part way.' 'Yellow'
        if ($NoPause) {
            Say 'STOP. Nothing was changed. Close the launcher, then run this again.' 'Red'
            exit 1
        }
        $answer = Read-Host '  Close the launcher now? (y/n)'
        if ($answer -notmatch '^\s*(y|yes)\s*$') {
            Say 'STOP. Nothing was changed. Close the launcher, then run this again.' 'Red'
            [void](Read-Host 'Enter to exit')
            exit 1
        }
        $null = Stop-Launcher -Root $Root
        if (@((Get-LauncherProcesses -Root $Root).Mine).Count -gt 0 -or -not (Test-LauncherExeWritable -Path $open.Exe)) {
            Say "STOP. The launcher did not close, so nothing was changed. End Thornswood.exe in Task Manager, then run this again." 'Red'
            [void](Read-Host 'Enter to exit')
            exit 1
        }
    }
}

# ---------------------------------------------------------------- the steps --
$launcherBuild = & (Join-Path $Here '..\release\Get-ScratchDir.ps1') ('Thornswood-launcher-' + (Split-Path -Leaf $Root.TrimEnd('\')))
$steps = @(
    @{
        Key = 'content'; Name = 'ThornsWood content plugin'
        Script = '..\deploy\Install-ThornswoodContent.ps1'
        Args = @{}
        Wants = @('Thornswood-Content.esp')
        Why = 'the books, the writs and the creation menus'
    },
    # Sync-Client.ps1, the one way the client goes into the game folder: the
    # six files records\client-build.json names, each checked by sha256, and
    # a build that is not the recorded one stops the run with nothing copied.
    # Until #1001 this step ran a script that copied the whole client build
    # over Data with no look at the record, so this run could
    # put in a client Ship then refused. The server address it also wrote is
    # the launcher's to write, on every Play.
    @{
        Key = 'client'; Name = 'SkyMP client'
        Script = '..\release\Sync-Client.ps1'
        Args = @{ Dist = $Client }
        Wants = @('SKSE\Plugins\MpClientPlugin.dll', 'Platform\Plugins\skymp5-client.js')
        Why = 'the multiplayer layer itself'
    },
    # Male body fix (Fix-MaleBody.ps1) was a step here until issue #1179
    # retired that script: the collection owns the body meshes now, and the
    # hand move wrote into Game\Data (and Vortex staging where those files
    # are hard links). Pass -SkipBody is kept so old shortcuts still parse.

    # Load order alignment was a step here until #4688 retired its script:
    # it checked the plugin list by a rule of its own and, with -Fix,
    # switched off on this machine a plugin new to the collection before the
    # gamemode step below rebuilt the server's order to take it. The order
    # is Deploy-Gamemode.ps1's alone, and the launcher puts each machine's
    # list into it on Play.
    @{
        Key = 'gamemode'; Name = 'Gamemode'
        Script = '..\deploy\Deploy-Gamemode.ps1'
        Args = @{ Dist = $Server }
        Wants = @()
        Why = 'the server side of creation, respawn and the shop'
        NeedsServer = $true
    },
    @{
        Key = 'check'; Name = 'Preflight'
        Script = '..\ops\Check-Chargen.ps1'
        Args = @{ Dist = $Server }
        Wants = @()
        Why = 'proves the menus, the books and the load order all line up before you launch'
        NeedsServer = $true
    },
    # Two steps under one key since 24 September, when Build-Launcher.ps1
    # stopped closing anything or touching the Desktop (To Do List entry 243).
    # The build goes to a folder of its own, so csc never meets a launcher
    # still open from $Root, and Install-Launcher.ps1 closes it and puts the
    # exe and the shortcut in place, which is what this step always did.
    @{
        Key = 'launcher'; Name = 'Launcher'
        Script = '..\release\Build-Launcher.ps1'
        Args = @{ OutDir = $launcherBuild }
        Wants = @()
        Why = 'compiles the exe with the new settings page in it'
    },
    @{
        Key = 'launcher'; Name = 'Launcher in place'
        Script = '..\release\Install-Launcher.ps1'
        Args = @{ From = $launcherBuild }
        Wants = @()
        Why = 'closes the old one, puts the new exe in and points the shortcut at it'
    }
)

$ran = 0; $done = @(); $skipped = @()

foreach ($s in $steps) {
    $key = $s.Key
    if (@($Only).Count -gt 0 -and $Only -notcontains $key) { continue }
    if ($Skip -contains $key) { $skipped += $s.Name; continue }

    $path = Join-Path $Here $s.Script
    if (-not (Test-Path -LiteralPath $path)) {
        Head $s.Name
        Bad "$($s.Script) is not in this folder, so this step was skipped."
        $skipped += $s.Name
        continue
    }

    if ($s.ContainsKey('NeedsServer') -and $s.NeedsServer -and -not (Test-Path -LiteralPath $Server)) {
        Head $s.Name
        Note "no server build at $Server, so this step does not apply on this machine"
        $skipped += $s.Name
        continue
    }

    Head $s.Name
    Note $s.Why

    $splat = @{}
    foreach ($k in $s.Args.Keys) { $splat[$k] = $s.Args[$k] }

    # Every one of these takes -NoPause, and none of them should be stopping a
    # batch run to wait for a keypress nobody is there to give.
    $help = Get-Command $path
    if ($help.Parameters.ContainsKey('NoPause')) { $splat['NoPause'] = $true }
    if ($help.Parameters.ContainsKey('Root'))    { $splat['Root'] = $Root }
    if ($help.Parameters.ContainsKey('NoShip'))  { $splat['NoShip'] = $true }

    # Any step that writes the server address is handed the one this run is
    # for. The launcher rewrites it on every Play anyway.
    if ($help.Parameters.ContainsKey('ServerIp'))   { $splat['ServerIp'] = $ServerIp }
    if ($help.Parameters.ContainsKey('ServerPort')) { $splat['ServerPort'] = $ServerPort }

    # These scripts each default to the install Where.ps1 finds, which is
    # right until somebody passes -Root. Handing them the folder this run is
    # actually working on is what makes -Root mean anything.
    if ($help.Parameters.ContainsKey('Data')) { $splat['Data'] = $Data }
    if ($help.Parameters.ContainsKey('Game')) { $splat['Game'] = (Join-Path $Root 'Game') }
    # Deliberately not -Dist. Three of these take a parameter by that name and
    # it does not mean the same folder in all three: the client installer wants
    # dist\client, the gamemode and the preflight want dist\server. Handing it
    # out by name pointed the client installer at the server build, which copied
    # nothing and said so quietly. Each step names its own instead.

    $failed = $false
    $global:LASTEXITCODE = 0
    try {
        Set-StrictMode -Off
        $ErrorActionPreference = 'Continue'
        & $path @splat
        if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { $failed = $true }
    }
    catch {
        Bad $_.Exception.Message
        $failed = $true
    }

    # A script can exit 0 and still not have written what it promised.
    $missing = @()
    foreach ($w in @($s.Wants)) {
        if (-not (Test-Path -LiteralPath (Join-Path $Data $w))) { $missing += $w }
    }

    if ($failed -or @($missing).Count) {
        foreach ($m in $missing) { Bad "$m was not written" }
        Write-Host ''
        Say "STOP. $($s.Name) did not finish. Nothing after this point was run," 'Red'
        Say 'because a half installed build is worse than an old one.' 'Red'
        if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
        exit 1
    }

    $wants = @($s.Wants)
    foreach ($w in $wants) { Good $w }
    if (-not $wants.Count) { Good 'done' }
    $done += $s.Name
    $ran++
}

# ---------------------------------------------------------------- summary ----
Head 'Done'
foreach ($d in $done) { Good $d }
foreach ($k in $skipped) { Note "skipped: $k" }

# ---------------------------------------------------------------- publish ---
# Unless told otherwise, and only after a run that reached the launcher, the
# last step: an -Only run of one other step publishes nothing. Ship sends no
# launcher (#4825), so the launcher steps above always build and install it
# here; until #4427 they were skipped for Ship, which no longer builds it.
$shipped = $false
$publishing = (-not $NoShip -and ($done -contains 'Launcher'))
if ($publishing) {
    $ship = Join-Path $Here '..\release\Ship.ps1'
    if (Test-Path -LiteralPath $ship) {
        Head 'Publishing'
        if (-not $Notes) { $Notes = 'Build from ' + (Get-Date -Format 'd MMM HH:mm') }
        Note 'to the dev build, so others can try it. -NoShip skips it.'

        # Only parameters Ship actually has. Passing one it does not know is a
        # binding error, not an exit code, so $LASTEXITCODE stays 0 from the
        # last thing that did run and this reported a publish that never
        # happened. Which is the exact failure this block exists to prevent.
        $shipArgs = @{}
        $shipCmd = Get-Command $ship
        # The folder this run installs into is the play install unless -Root
        # named another, and a Ship builds from its own folder: the dev folder
        # ship-roots.json records for this machine, with the dev build check
        # that goes with it (Ship.ps1, Get-DevRootRefusal). Handing it the
        # play install skipped both and built the dev release in the folder
        # Patrick plays from (#4425; decided 15 Oct: the launchers he plays
        # from stay apart from the build folders). So -Root goes on to Ship
        # only when it was given here.
        if ($PSBoundParameters.ContainsKey('Root') -and $shipCmd.Parameters.ContainsKey('Root')) { $shipArgs['Root'] = $Root }
        if ($shipCmd.Parameters.ContainsKey('NoPause')) { $shipArgs['NoPause'] = $true }
        # Never the live channel. Ship.ps1 defaults to main; docs/guide/release-to-dev.md
        # sends every ordinary change to the dev build first (#1171).
        if ($shipCmd.Parameters.ContainsKey('Channel')) { $shipArgs['Channel'] = 'dev' }

        $global:LASTEXITCODE = 0
        try {
            & $ship $Notes @shipArgs
            $shipped = ($null -eq $LASTEXITCODE -or $LASTEXITCODE -eq 0)
        }
        catch {
            Bad $_.Exception.Message
            $shipped = $false
        }
    }
    else { Note 'Ship.ps1 is not here, so nothing was published.' }
}

# A publish that was asked for and did not finish is a failed run (#4427):
# whatever ran this reads the exit code, and "press Play" would say it worked.
# Ship.ps1 being absent is said above and is not a publish that failed.
if ($publishing -and (Test-Path -LiteralPath (Join-Path $Here '..\release\Ship.ps1')) -and -not $shipped) {
    Write-Host ''
    Say 'STOP. Publishing to the dev build did not finish. The install here is done, but nothing was published.' 'Red'
    Say 'What Ship.ps1 printed above says why. Fix that, then run .\scripts\release\Ship.ps1 -Channel dev "what changed".' 'Red'
    if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
    exit 1
}

Write-Host ''
Say 'Open the launcher and press Play.' 'Green'
if ($shipped) { Note 'Published on the dev channel, so your friends on that build get it on their next launcher start.' }
Write-Host ''
Write-Host ''
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
exit 0
