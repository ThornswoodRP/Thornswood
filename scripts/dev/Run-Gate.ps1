<#
.SYNOPSIS
  Runs the gate harnesses for build.yml's gate: picks and splits them for its
  shares, on a pull request only those its change can reach, and runs a
  share's part (#3114, #5183).

.DESCRIPTION
  build.yml's gate job runs this and nothing else, once in each of its
  five shares, each on a hosted runner of its own (-Of says why), after its
  job "Pick the gate harnesses" ran it once to pick and split (-Pick):

      .\scripts\dev\Run-Gate.ps1 -Pick 5
      .\scripts\dev\Run-Gate.ps1 -Shard 1 -Of 5 -Throttle 6 -BudgetSeconds 1200

  By hand, with no -Of, it is the whole gate on this machine, as below.

  THE GATE. Every harness scripts\dev\Gate-Harnesses.ps1 lists, run through
  scripts\dev\Nightly-Harnesses.ps1 -Throttle at once with this build's
  share of the cores: all of the machine's, up to six, since every build
  runs alone on its machine (#9159).

  ON A PULL REQUEST (#4009, #5183). It takes main's newest map, which the
  merge queue's build keeps for each tree it lands (#5961) and
  .github\workflows\gate-map.yml traces each night, on GitHub's Windows
  runner, as an artifact, through scripts\dev\Gate-Map.ps1 -Fetch, with
  the job's token in GATE_MAP_TOKEN. The token is taken out of the
  environment here, before any harness starts, and put back only around
  that call (#4079). Affected-Harnesses.js pick builds the map and measures
  the change from the traced tree to this checkout's HEAD, GitHub's merge
  of the pull request into main, and this runs only what that change can
  reach, printing why each one runs. Anything that goes wrong on the way
  (no map, a map that does not read, pick failing) runs the whole gate and
  says why; so does any change to the scripts that list, choose and run the
  harnesses.

  The box's old trace task, which traced main builds on the box's build
  runners and left each a map in <runner>\gate-map, was taken off the box
  on 9 Nov 2026 and out of this script (#5338): no build has run on the box
  since #5119.

  THE NOTE. It writes whole=true to the step's outputs only when every gate
  harness ran (with shares, when the pick's plan holds every one). Main's
  build skips (#3182, the job "tested") only a tree whose pull request ran
  the whole gate: scripts\dev\Tested-Tree.js counts a run's note only when
  every gate share's name says it was a share of the whole gate, and a
  share of what a change can reach says so in its name (build.yml). So a
  pull request that ran only what it reaches leaves main to run the whole
  gate, and the nightly runs it every night, so whatever a harness left out
  would have caught is still caught there.

  How the map is traced: .github\workflows\gate-map.yml. Why a map is
  enough: scripts\dev\Affected-Harnesses.js. tests\test-3114-run-gate.ps1 holds
  all of this.

.PARAMETER Shard
  Which share of the gate this runs, from 1, with -Of: its part of the
  pick's plan, or with none, harness number n of the gate list (from 0)
  when n mod Of is Shard - 1, the way nightly.yml splits its harnesses. So
  every harness to run is in exactly one share.

.PARAMETER Of
  How many shares the gate is split into. build.yml's gate job passes the
  length of its matrix. With more than one each share runs its part of the
  pick's plan.

  WHY SHARES (31 Oct 2026). Since #5119 nothing builds on the box, and
  every pull request ran the whole gate on one hosted runner's four cores:
  707 harnesses, 3741 s of processor, the gate step 18 to 20 minutes of a 21
  minute build (run 41231641217). Split five ways over five hosted runners,
  each share has about a fifth of that.

  SHARES OF WHAT A CHANGE REACHES (#5183). A share runs the part of the
  list build.yml's job "Pick the gate harnesses" (this, with -Pick) gave it
  in GATE_PLAN, and checks the plan first: made for this many shares, from
  this gate, each harness in one share. With no plan it runs its part of the
  whole gate by place in the list. It fetches no map itself.

.PARAMETER Pick
  How many shares to pick for. Runs no harness: on a pull request it picks
  what the change can reach from main's nightly map, as above, on main the
  whole gate; then splits the list into that many shares and writes the plan
  (plan=, shares=, whole=) to the step's outputs. On the merge queue's run
  and a run by hand it also says which harnesses run under the trace for
  that commit's map (#5961): trace=true, every harness the change from the
  map reaches on a share that traces (every share, Windows under ETW and
  Linux under eBPF since #8975), and base= the folder of the map it read,
  which build.yml hands to its job "map". With the map's seconds the
  split is by time, longest first to the share with least so far, so the
  shares end together (split by place, run 41260247002's took 175 to 327 s);
  with none, by place. One pick for every share, so all of them run their
  part of one list from one map: a share fetching for itself could read
  another map, a nightly trace having ended between them, or fail to fetch,
  and a harness would then run twice or in no share. A docs, site or bot
  change runs only the harnesses the map says read what it changed; none is
  skipped by its path alone, since many harnesses read docs.

.PARAMETER Content
  With -Pick, picks the content checks instead (#5191, stage 4): every
  gate harness a new content build can affect, from main's nightly map
  (Affected-Harnesses.js checks), and the whole gate with no map. The merge
  release runs them over the build of the merge before anything carries it
  (merge-release.yml, "Content checks").

  THE CONTENT BUILD ON A CHECKOUT (#5191, stage 4). Nothing the content
  build writes is committed: the pick and each share lay the newest build
  main kept over the checkout first (scripts\release\Get-ContentBuild.ps1
  -Newest), all the same one (the pick hands its build on). When this
  checkout's content inputs are not that build's (CONTENT_SAME=no, from
  -Newest), the pick leaves out the content checks that read an input
  changed since the build's commit (CONTENT_COMMIT) beside the build
  (Affected-Harnesses.js stale), but for an input that only the tables each
  share builds again itself are made of (Get-ThornswoodStaleInputs): until the box builds those inputs they hold
  new sources to old tables and say nothing of the change. It names each,
  and the run is not the whole gate. The merge release runs every content
  check over the merge's own build before anything carries it, so none is
  lost, only moved to where its build is. The merge queue lays the merge's
  own build instead (#6879), and its pick adds every content check to what
  the change reaches (#9629). Before any of that, each share
  builds the tables that need no game from the checkout itself
  (scripts\release\Rebuild-RunnerTables.ps1, #9629), so the code a pull
  request changes is not held to main's copies of those.

.PARAMETER Stale
  Runs no harness: names the content checks of the whole gate that the
  laid content build cannot judge (#8873), as the pick leaves them out
  above, from main's nightly map, and writes them to the step's output
  stale= (names split by spaces), none when CONTENT_SAME is yes.
  gate-map.yml's job "prepare" asks it once and hands the names to each
  trace share as -Unjudged.

  THE TRACE OVER AN OLDER BUILD (#8873). The trace runs every harness,
  since one left out has no reads in the map and runs on every pull request.
  After a merge that changed content inputs the newest build is of older
  ones, and the content checks that hold this checkout's inputs to that
  build failed under the trace: run 48960623234 (12 Dec 2026, OTHER KEY)
  failed test-install-server.ps1, which looked for this commit's build and
  found none, and so did runs 48926035094 and 48827035822, while the same
  share passed it over a build of its own inputs (run 49054904945). Main's
  own gate leaves those checks out over such a build, so the trace runs them
  for their reads and does not judge them.

.PARAMETER Unjudged
  Names, split by spaces, that this share runs but does not judge, as
  Nightly-Harnesses.ps1 -Unjudged takes them: -Stale's, in gate-map.yml.

.PARAMETER Throttle
  The most harnesses at once, as Nightly-Harnesses.ps1 takes it.

.PARAMETER BudgetSeconds
  As Nightly-Harnesses.ps1 takes it: a harness starts only when its whole
  clock still fits.

.PARAMETER StartLog
  Where Nightly-Harnesses.ps1 -StartLog writes which process was which
  harness's, for gate-map.yml's trace on GitHub's runner (#5183).

.PARAMETER NewSkipsOnWindows
  On a Linux share with a plan (#10783): every harness is compared with the
  SKIP and NOT RUN lines its measured run said, and one that passes and says
  another does not fail. The share names it in the step's output
  again_<share> (names split by spaces, empty for none), and build.yml's job
  "again" runs it on Windows in the same build. Without this a share fails
  one that can load a changed test helper and says another (#10734).

.PARAMETER Report
  A JUnit file for this share, as Nightly-Harnesses.ps1 -Report writes it:
  a test case for each check (#5295). build.yml's job "Gate report" merges
  every share's into one. A share with nothing to run writes one with no
  harnesses in it, so the merge still counts every share.

.PARAMETER Summary
  Where this run's checks go for a run's page, as Nightly-Harnesses.ps1
  -Summary writes them (#5295). The gate's shares leave that to the job
  "Gate report"; this is for a run of its own.
#>
[CmdletBinding()]
param(
    [int]$Shard = 1,
    [int]$Of = 1,
    [int]$Pick = 0,
    [int]$LinuxShares = 0,
    [switch]$Content,
    [switch]$Stale,
    [string]$Unjudged = '',
    [int]$Throttle = 6,
    [int]$BudgetSeconds = 1800,
    [string]$StartLog = '',
    [ValidateSet('Windows', 'Linux')]
    [string]$Platform = 'Windows',
    [switch]$NewSkipsOnWindows,
    [string]$Report = '',
    [string]$Summary = ''
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
$Affected = Join-Path $Here 'Affected-Harnesses.js'

function Say([string]$m) { Write-Host $m }
# For Gate-Map.ps1 -Fetch only: no harness gets it (#4009).
$mapToken = [string]$env:GATE_MAP_TOKEN
Remove-Item -LiteralPath Env:GATE_MAP_TOKEN -ErrorAction SilentlyContinue
# Only the shard selector needs the plan. A full plan can exceed the
# Windows process environment limit when a harness starts another program.
$planText = [string]$env:GATE_PLAN
Remove-Item -LiteralPath Env:GATE_PLAN -ErrorAction SilentlyContinue
function Set-StepOutput([string]$name, [string]$value) {
    if ($env:GITHUB_OUTPUT) { Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value ($name + '=' + $value) }
}

if ($Pick -lt 0 -or $Of -lt 1 -or $Shard -lt 1 -or $Shard -gt $Of) { Write-Host "::error::-Shard $Shard -Of $Of names no share of the gate"; exit 2 }
if ($NewSkipsOnWindows -and ($Platform -ne 'Linux' -or -not $planText)) { Write-Host '::error::-NewSkipsOnWindows needs a Linux share and the pick''s plan, which has the lines to compare with'; exit 2 }
$gate = @(& (Join-Path $Here 'Gate-Harnesses.ps1'))
if ($LASTEXITCODE -ne 0) { exit 1 }
# This build's share of the cores: all of the machine's, up to six, for every
# build runs alone on its machine. GitHub's hosted runner runs one job, and no
# build has gone to the box since every workflow moved to GitHub's runners
# (#5119), so the box's build cap and its record went (#7528). One's pull
# request runners, which shared its cores by the count the runner records'
# offBox lists gave (#3860: run 40455516666 had seven harnesses killed when
# One's five builds each took six of its 22 cores), went with One's runner
# drive (#9098), and their count with them (#9159).
$share = [Math]::Min(6, [Math]::Max(1, [Environment]::ProcessorCount))
Say ('1 build at once on this machine, so {0} of its {1} cores are this one''s.' -f $share, [Environment]::ProcessorCount)

# The folder holding main's nightly map, fetched (gate-map.yml, #5183).
# '' when there is none, with $script:MapWhy saying why.
$script:MapWhy = ''
function Find-Map {
    # Once a run: the pick may want it twice (what a change reaches, and the
    # content checks), and both must read the one map.
    if ($script:MapTried) { return $script:MapFound }
    $script:MapTried = $true
    $script:MapFound = Find-MapOnce
    return $script:MapFound
}
function Find-MapOnce {
    if (-not $env:RUNNER_TEMP) { $script:MapWhy = 'this is no GitHub run, so there is no map to fetch'; return '' }
    $maps = Join-Path $env:RUNNER_TEMP 'gate-map-fetched'
    # The token goes in the environment for this call only, never on a
    # command line (#4079); Gate-Map.ps1 takes it out again at once.
    $env:GATE_MAP_TOKEN = $mapToken
    try { & (Join-Path $Here 'Gate-Map.ps1') -Fetch $maps 2>&1 | ForEach-Object { Say ([string]$_) } }
    finally { Remove-Item -LiteralPath Env:GATE_MAP_TOKEN -ErrorAction SilentlyContinue }
    if ($LASTEXITCODE -ne 0) { $script:MapWhy = 'main''s gate map could not be fetched (the lines above say why)'; return '' }
    return $maps
}

# The map in a folder: its commit, the map main's nightly trace built
# (#4009) and its tree, with each harness's measured seconds in
# $script:Seconds. $null when it does not
# read, with $script:MapWhy saying why.
function Read-Map([string]$maps) {
    # Once a run, as Find-Map.
    if ($script:MapReadFrom -eq $maps) { return $script:MapRead }
    $script:MapReadFrom = $maps
    $script:MapRead = Read-MapOnce $maps
    return $script:MapRead
}
function Read-MapOnce([string]$maps) {
    $latest = Join-Path $maps 'latest.json'
    try {
        $m = [IO.File]::ReadAllText($latest) | ConvertFrom-Json
        if ([string]$m.commit -notmatch '^[0-9a-f]{40}$' -or [string]$m.key -notmatch '^\d+-\d+$') { $script:MapWhy = $latest + ' names no commit and run'; return $null }
        $traces = Join-Path $maps ([string]$m.key + '.map.json')
        $read = $m.read
        if ($read -is [datetime]) { $read = $read.ToUniversalTime().ToString('yyyy-MM-dd HH:mm') + ' UTC' }
        $built = [IO.File]::ReadAllText($traces) | ConvertFrom-Json
        foreach ($h in $built.harnesses.PSObject.Properties) { if ($null -ne $h.Value.seconds) { $script:Seconds[$h.Name] = [double]$h.Value.seconds } }
        Say ('The traced map: ' + ([string]$m.commit).Substring(0, 8) + ', run ' + $m.key + ', read ' + $read + '.')
        # Which harnesses Linux runs as fully as Windows (#5293): the same
        # night's Linux run beside the trace, by Affected-Harnesses.js
        # platforms. With none, every harness runs on Windows.
        $pf = Join-Path $maps ([string]$m.key + '.platforms.json')
        if (Test-Path -LiteralPath $pf) {
            $plat = [IO.File]::ReadAllText($pf) | ConvertFrom-Json
            if ([string]$plat.commit -eq [string]$m.commit) {
                # Each verdict is about the harness's file as it was measured,
                # so one whose file this checkout has otherwise runs on
                # Windows (#10718).
                $lf = Join-Path $env:RUNNER_TEMP 'gate-linux.txt'
                # One that can load a changed test helper keeps its verdict
                # and is marked in the plan (#10734), which carries the SKIP
                # lines every harness was measured with (#10783).
                $sf = Join-Path $env:RUNNER_TEMP 'gate-linux-skips.json'
                & node $Affected linux $pf (Join-Path $maps ([string]$m.key + '.tree.gz')) ([string]$m.commit) $lf $traces $sf 2>&1 | ForEach-Object { Say ([string]$_) }
                if ($LASTEXITCODE -eq 0) {
                    $measured = [IO.File]::ReadAllText($sf) | ConvertFrom-Json
                    foreach ($n in @($measured.held)) { $null = $script:LinuxHeld.Add([string]$n) }
                    foreach ($p in $measured.said.PSObject.Properties) { $script:LinuxSkips[$p.Name] = @($p.Value) }
                    foreach ($n in [IO.File]::ReadAllLines($lf)) { if ($n.Trim()) { $null = $script:OnLinux.Add($n.Trim()) } }
                    Say ('{0} of its harnesses run on Linux as fully as on Windows, so they run on Linux.' -f $script:OnLinux.Count)
                } else { Say ('Its platforms file could not be held to this checkout (exit ' + $LASTEXITCODE + ', the lines above say why), so every harness runs on Windows.') }
            } else { Say ('Its platforms file is of ' + [string]$plat.commit + ', not the map''s commit, so every harness runs on Windows.') }
        } else { Say 'It says nothing of Linux (no platforms file), so every harness runs on Windows.' }
        return [pscustomobject]@{ Commit = [string]$m.commit; Traces = $traces; Tree = (Join-Path $maps ([string]$m.key + '.tree.gz')) }
    } catch {
        $script:MapWhy = 'the traced map could not be used (' + $_.Exception.Message + ')'
        return $null
    }
}

# The harnesses a pull request's change can reach, or $null for the whole gate.
function Select-Affected {
    $maps = Find-Map
    if (-not $maps) { Say ('The whole gate runs: ' + $script:MapWhy + '.'); return $null }
    $map = Read-Map $maps
    if (-not $map) { Say ('The whole gate runs: ' + $script:MapWhy + '.'); return $null }
    try {
        $gateFile = Join-Path $env:RUNNER_TEMP 'gate.txt'
        $out = Join-Path $env:RUNNER_TEMP 'gate-picked.txt'
        [IO.File]::WriteAllLines($gateFile, [string[]]$gate)
        # Its lines to the log, not into this function's answer.
        & node $Affected pick $map.Traces $map.Tree $map.Commit $gateFile $out 2>&1 | ForEach-Object { Say ([string]$_) }
        if ($LASTEXITCODE -ne 0) { Say ('The whole gate runs: Affected-Harnesses.js pick failed (exit ' + $LASTEXITCODE + '), the lines above say why.'); return $null }
        $picked = @([IO.File]::ReadAllLines($out) | Where-Object { $_.Trim() })
        $strange = @($picked | Where-Object { $gate -notcontains $_ })
        if ($strange.Count) { Say ('The whole gate runs: pick named what is not on the gate: ' + ($strange -join ', ')); return $null }
        if ($picked.Count -ge $gate.Count) { return $null }
        return ,$picked
    } catch {
        Say ('The whole gate runs: the traced map could not be used (' + $_.Exception.Message + ').')
        return $null
    }
}

# The content checks (-Content), or with -Stale those of them this
# checkout's changed content inputs leave saying nothing (the parameter
# -Content says why), through Affected-Harnesses.js on main's nightly map,
# or with no map on the harnesses' own text. Each named with why in the
# log. Stops the pick on any failure: a content check left in by mistake
# fails on old tables, and one left out by mistake is not run here.
function Get-ContentList([switch]$Stale) {
    . (Join-Path $Repo 'scripts\mods\ContentPaths.ps1')
    $c = Get-ThornswoodContentPaths -Repo $Repo -Tool 'scripts/mods/Add-ContentRecords.py'
    # What a build holds: the plugin, the catalogue built in the order before
    # the chain (Build-ContentOnBox.ps1), and every file the chain writes.
    $writes = @('game/content/Thornswood-Content.esp', 'game/data/npc-population.json') + @($c.Writes)
    $tmp = $(if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('run-gate-content-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)) })
    $null = New-Item -ItemType Directory -Force -Path $tmp
    $gateFile = Join-Path $tmp 'content-gate.txt'
    $writesFile = Join-Path $tmp 'content-writes.txt'
    $inputsFile = Join-Path $tmp 'content-inputs.txt'
    $out = Join-Path $tmp 'content-picked.txt'
    [IO.File]::WriteAllLines($gateFile, [string[]]$gate)
    [IO.File]::WriteAllLines($writesFile, [string[]]@($writes | Select-Object -Unique))
    $mapFile = '-'; $commit = '-'
    $maps = Find-Map
    $map = $(if ($maps) { Read-Map $maps } else { $null })
    if ($map) { $mapFile = $map.Traces; $commit = $map.Commit } else { Say ('No map for the content checks: ' + $script:MapWhy + '. Each harness''s own text decides.') }
    if ($Stale) {
        $built = [string]$env:CONTENT_COMMIT
        if ($built -notmatch '^[0-9a-f]{40}$') { throw 'CONTENT_SAME is no and CONTENT_COMMIT names no commit, so there is no telling which inputs the build was made of' }
        # The build's commit, to measure the inputs from: a checkout of one
        # commit has no other. A public repository fetches it without a token.
        # Only a shallow checkout fetches it shallow: --depth on a whole
        # history cuts that history to the commits it names, and a gate
        # harness that reads the history (test-page-changed.js, the privacy
        # page's day) then stopped on a pull request's trial trace, which
        # checks out every commit (#8984). One that has it fetches nothing.
        $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try {
            $null = & git -C $Repo cat-file -e ($built + '^{commit}') 2>&1
            if ($LASTEXITCODE -ne 0) {
                $shallow = ([string](& git -C $Repo rev-parse --is-shallow-repository 2>&1)).Trim() -eq 'true'
                $depth = @(if ($shallow) { '--depth=1' })
                $f = @(& git -C $Repo fetch --quiet --no-tags @depth origin $built 2>&1 | ForEach-Object { "$_" })
            }
        } finally { $ErrorActionPreference = $was }
        if ($LASTEXITCODE -ne 0) { throw ('the build''s commit ' + $built + ' could not be fetched: ' + ($f -join ' ')) }
        # Not every input: the shares build some tables again themselves, and
        # a source only those read leaves nothing stale (ContentPaths.ps1).
        [IO.File]::WriteAllLines($inputsFile, (Get-ThornswoodStaleInputs $Repo 'scripts/mods/Add-ContentRecords.py' $built))
        $oldFile = Join-Path $tmp 'content-stale-writes.txt'
        [IO.File]::WriteAllLines($oldFile, (Get-ThornswoodStaleWrites $Repo 'scripts/mods/Add-ContentRecords.py' $built))
        & node $Affected stale $mapFile $built $commit $gateFile $writesFile $inputsFile $out $oldFile 2>&1 | ForEach-Object { Say ([string]$_) }
    } else {
        & node $Affected checks $mapFile '-' $commit $gateFile $writesFile $out 2>&1 | ForEach-Object { Say ([string]$_) }
    }
    if ($LASTEXITCODE -ne 0) { throw ('Affected-Harnesses.js ' + $(if ($Stale) { 'stale' } else { 'checks' }) + ' failed (exit ' + $LASTEXITCODE + '), the lines above say why') }
    $names = @([IO.File]::ReadAllLines($out) | Where-Object { $_.Trim() })
    $strange = @($names | Where-Object { $gate -notcontains $_ })
    if ($strange.Count) { throw ('Affected-Harnesses.js named what is not on the gate: ' + ($strange -join ', ')) }
    return , [string[]]$names
}

# The list split into $count shares: harness i to share (i mod count) + 1,
# or, with each harness's seconds from the map, the longest first, each to
# the share with the least so far (ties to the lowest share), so the shares
# end close together; a harness the map has no seconds for counts as the
# median. The loads go in $script:Loads.
#
# LONGEST FIRST IN EACH SHARE TOO (12 Nov 2026). Each share keeps its names
# in the order they were dealt, longest first, and Nightly-Harnesses.ps1
# -Only starts them in the order given. Until then each share was put in
# name order, and the longest started whenever its name came up: in run
# 43305303114, Linux share 3 of 4 started test-2821-launcher-compiler.ps1
# (148.6 s) about 40 s in and test-scenario-spoilage.js (94.8 s) about 150 s
# in, so the share took 257 s for about 160 s of its longest harness and
# the rest beside it, and every check waited for it. With no seconds the
# order is the list's.
function Split-Shares([string[]]$list, [int]$count) {
    $parts = New-Object 'System.Collections.Generic.List[string][]' $count
    for ($k = 0; $k -lt $count; $k++) { $parts[$k] = New-Object 'System.Collections.Generic.List[string]' }
    $load = New-Object double[] $count
    if (-not $script:Seconds.Count) {
        for ($i = 0; $i -lt $list.Count; $i++) { $parts[$i % $count].Add($list[$i]) }
    } else {
        $known = @($script:Seconds.Values | Sort-Object)
        $guess = $known[[int][Math]::Floor($known.Count / 2)]
        $sized = @($list | ForEach-Object { [pscustomobject]@{ Name = $_; Secs = $(if ($script:Seconds.ContainsKey($_)) { $script:Seconds[$_] } else { $guess }) } } |
            Sort-Object @{ Expression = 'Secs'; Descending = $true }, @{ Expression = 'Name'; Descending = $false })
        foreach ($h in $sized) {
            $to = 0
            for ($k = 1; $k -lt $count; $k++) { if ($load[$k] -lt $load[$to]) { $to = $k } }
            $load[$to] += $h.Secs
            $parts[$to].Add($h.Name)
        }
    }
    $script:Loads = $load
    $out = New-Object 'object[]' $count
    for ($k = 0; $k -lt $count; $k++) { $out[$k] = [string[]]@($parts[$k]) }
    return ,$out
}

$script:Seconds = @{}
$script:OnLinux = [System.Collections.Generic.HashSet[string]]::new()
$script:LinuxHeld = [System.Collections.Generic.HashSet[string]]::new()
$script:LinuxSkips = @{}
$run = $gate
$whole = $true
# What a run that is not the whole gate left out (#7101 thread, 29 Nov 2026):
# 'change' when the pick narrowed it to what a pull request's change reaches,
# 'content' when it is the whole gate but the content checks that read an
# input the newest content build is not of. Main's build left out the same
# content checks as the merge queue's run of the same tree, so it built
# again for nothing after every merge; scripts\dev\Tested-Tree.js reads
# this from the shares' names and takes a queue run that left out only those.
# -Stale (#8873): the content checks the laid build cannot judge, for the
# whole gate, by main's map as the pick measures them; none when the build
# is of this checkout's inputs.
if ($Stale) {
    $names = @()
    if ([string]$env:CONTENT_SAME -eq 'no') {
        try { $names = [string[]](Get-ContentList -Stale) }
        catch { Write-Host ('::error::' + $_.Exception.Message); exit 1 }
        Say ('{0} content checks the gate''s runs do not judge: the content build laid is not of this checkout''s inputs, and each reads one it changed (named above). They still run, so their reads are measured.' -f $names.Count)
    } elseif ([string]$env:CONTENT_SAME -eq 'yes') {
        Say 'The content build laid is of this checkout''s inputs, so the gate''s runs judge every content check.'
    } else {
        Write-Host '::error::CONTENT_SAME is neither yes nor no, so there is no telling whether the content build laid is of this checkout''s inputs'
        exit 1
    }
    Set-StepOutput 'stale' ($names -join ' ')
    exit 0
}

$left = ''
$measuredFile = ''
if ($Pick -gt 0) {
    # THE PICK (#5183): one job before the shares picks and splits, so every
    # share runs its part of one list from one map. Each share fetching the
    # map itself could read two maps (a nightly trace ending between them)
    # or one could fail to fetch, and then a harness would run twice or in
    # no share at all.
    $list = $gate
    # What runs under the trace, for this commit's map (#5961); $null for none.
    $traced = $null
    if ($env:GITHUB_EVENT_NAME -eq 'pull_request') {
        $picked = Select-Affected
        if ($null -ne $picked) { $list = $picked; $whole = $false; $left = 'change' }
    } else {
        # Main, the merge queue's run and a run by hand run the whole gate;
        # the map times it. The queue's commit is the one that lands on main
        # (#5296), so its run is main's build, early.
        $maps = Find-Map
        if ($maps) { $null = Read-Map $maps }
        # THE QUEUE'S MAP (#5961). The queue's run, and a run by hand, keep a
        # map of their tree for the pull requests after them: every harness
        # its change from the newest map reaches runs on a share under the
        # trace (on Linux when it runs there, #8975), and the rest keep that
        # map's entries
        # (Affected-Harnesses.js compose says why that holds). When the
        # change reaches the whole gate (no map, or a change to what runs the
        # gate), the queue keeps no map: tracing all of it would take
        # longer than the queue waits, and gate-map.yml traces again after
        # such a merge (#5296). A run by hand has no such wait, so it traces
        # every harness.
        # THE QUEUE'S NARROWED GATE (#5961, option 2). The queue's run then
        # runs only those, each on its platform's shares: every other
        # harness passed on the map's tree and reads nothing the change
        # touched, so it would pass again, and scripts\dev\Tested-Tree.js
        # counts the run as main's whole gate (its header says why). A run
        # by hand still runs the whole gate.
        if (@('merge_group', 'workflow_dispatch') -contains [string]$env:GITHUB_EVENT_NAME) {
            $reached = Select-Affected
            if ($null -ne $reached) {
                $traced = $reached
                if ($env:GITHUB_EVENT_NAME -eq 'merge_group') { $list = $reached; $whole = $false; $left = 'map' }
            }
            elseif ($env:GITHUB_EVENT_NAME -eq 'workflow_dispatch') { $traced = $gate; Say 'A run by hand traces the whole gate for its map.' }
            else { Say 'So this run keeps no map of its own: every gate harness would run under the trace.' }
        }
    }
    try {
        if ($Content -or [string]$env:CONTENT_SAME -eq 'yes') {
            # Check the laid tables even if selection below picks no harness.
            # OTHER KEY is deliberately held for the merge's own content run.
            . (Join-Path $Repo 'scripts\mods\ContentPaths.ps1')
            . (Join-Path $Repo 'scripts\dev\OwnPlugins.ps1')
            Assert-ThornswoodLaidTableOrders $Repo
        }
        if ($Content) {
            $list = Get-ContentList
            $whole = $list.Count -ge $gate.Count
            Say ('The content checks: ' + $list.Count + ' of the gate''s ' + $gate.Count + ' harnesses, each to run over the content build this run took.')
        } elseif ([string]$env:CONTENT_SAME -eq 'no') {
            $leftOut = Get-ContentList -Stale
            $before = $list.Count
            $list = @($list | Where-Object { $leftOut -notcontains $_ })
            if ($list.Count -lt $before) {
                $whole = $false
                if (-not $left) { $left = 'content' }
                Say ('{0} content checks do not run here: the newest content build is not of this checkout''s inputs, and each reads one it changed (named above). The merge release runs every content check over the merge''s own build before anything carries it.' -f ($before - $list.Count))
            }
        } elseif ([string]$env:CONTENT_SAME -eq 'yes' -and $env:GITHUB_EVENT_NAME -eq 'merge_group' -and $null -ne $traced) {
            # EVERY CONTENT CHECK IN THE QUEUE (#9629). The change from the
            # map is one between two trees, and git holds nothing the content
            # build writes, so the list above misses a check that reads only
            # what was built: a merge that changes a builder would land with
            # the checks of the table it now writes otherwise first run after
            # it. They run beside the rest, under the trace as they do: on 22
            # Dec 2026 about 30 more harnesses a merge, 220 s of them in all.
            $every = Get-ContentList
            $more = @($every | Where-Object { $list -notcontains $_ })
            if ($more.Count) {
                $list = @($list) + $more
                $traced = $list
                Say ('{0} content checks more run here, which the change from the map does not reach: each reads what the content build writes, and git does not hold that.' -f $more.Count)
            }
        }
    } catch {
        Write-Host ('::error::' + $_.Exception.Message)
        exit 1
    }
    # WHERE EACH RUNS (#5293). A harness the map says Linux runs as fully as
    # Windows goes to a Linux share, when there are any (-LinuxShares), and
    # every other to a Windows share. A Linux runner starts sooner and costs
    # nothing more on a public repository.
    # What the queue traces goes to either: the Linux shares run under an
    # eBPF trace of their own (#8975), as the Windows shares run under ETW.
    $toLinux = @()
    $mustTrace = [System.Collections.Generic.HashSet[string]]::new([string[]]@($(if ($null -ne $traced) { $traced })))
    if ($LinuxShares -gt 0) { $toLinux = @($list | Where-Object { $script:OnLinux.Contains($_) }) }
    $toWindows = @($list | Where-Object { $toLinux -notcontains $_ })
    # The queue's narrowed gate gets no more shares on either platform than
    # its seconds there need: a Windows share spends about a minute before its
    # harnesses start (20 queue shares of 7 Dec 2026: 52 to 72 s), and the
    # whole gate's shares then ran 267 to 660 s of harnesses each, so a share
    # of the narrowed gate gets at least 300 s, below most of those, and the
    # queue waits no longer than it did.
    $ShareSeconds = 300
    function Get-MostShares([string[]]$names, [int]$most, [string]$where) {
        if ($left -ne 'map' -or -not $names.Count -or -not $script:Seconds.Count) { return $most }
        $known = @($script:Seconds.Values | Sort-Object)
        $guess = $known[[int][Math]::Floor($known.Count / 2)]
        $total = 0.0
        foreach ($n in $names) { $total += $(if ($script:Seconds.ContainsKey($n)) { $script:Seconds[$n] } else { $guess }) }
        $need = [Math]::Max(1, [int][Math]::Ceiling($total / $ShareSeconds))
        if ($need -ge $most) { return $most }
        Say ('The queue''s narrowed gate is about {0:N0} s of harnesses on {4}, so {1} {4} share(s) of at least {2} s each, not {3}.' -f $total, $need, $ShareSeconds, $most, $where)
        return $need
    }
    # At most that many shares each, and no more than there are harnesses to
    # run (#5292): a share with nothing in it still waited for a runner of its
    # own, about a minute, to run nothing. A change that reaches none on a
    # platform gets no share there, [] for its matrix, and build.yml skips
    # that job.
    function Split-For([string[]]$names, [int]$most, [string]$where) {
        $n = [Math]::Min($most, $names.Count)
        if ($n -eq 0) {
            Say ('No gate harness of this change''s runs on ' + $where + ', so no ' + $where + ' runner is started for the gate.')
            return [pscustomobject]@{ Of = 0; Parts = @() }
        }
        $parts = Split-Shares $names $n
        if ($n -lt $most) { Say ('{0}: {1} share(s), not {2}: there are only {1} harness(es) to run there.' -f $where, $n, $most) }
        for ($k = 0; $k -lt $n; $k++) {
            $secs = $(if ($script:Seconds.Count) { (' about {0:N0} s' -f $script:Loads[$k]) } else { '' })
            Say ('{0} share {1} of {2}: {3} harnesses{4}.' -f $where, ($k + 1), $n, $parts[$k].Count, $secs)
        }
        return [pscustomobject]@{ Of = $n; Parts = $parts }
    }
    if ($script:Seconds.Count) { Say ('Split by the seconds each took when traced.') }
    else { Say ('Split by place in the list, with no seconds to split by: ' + $(if ($script:MapWhy) { $script:MapWhy } else { 'the map holds none' }) + '.') }
    $w = Split-For $toWindows (Get-MostShares $toWindows $Pick 'Windows') 'Windows'
    $l = Split-For $toLinux (Get-MostShares $toLinux $LinuxShares 'Linux') 'Linux'
    Say ('{0} of the gate''s {1} harnesses run, {2}: {3} on Windows, {4} on Linux.' -f $list.Count, $gate.Count, $(if ($whole) { 'the whole gate' } elseif ($left -eq 'map') { 'what the change from the map reaches' } else { 'what this change can reach' }), $toWindows.Count, $toLinux.Count)
    $plan = [ordered]@{ of = $w.Of; whole = $whole; gate = $gate.Count; shares = $w.Parts; linux = [ordered]@{ of = $l.Of; shares = $l.Parts } }
    # When a changed test helper leaves some to hold (#10734), for each Linux
    # share a 1 or a 0 a harness, in its order; and the SKIP lines of every
    # harness whose measured run said any (#10783). Not every name again: the
    # plan is one environment variable, which Linux keeps to 131,072
    # characters, and 2,162 names took 77,797 of them on 28 Dec 2026.
    if (@($toLinux | Where-Object { $script:LinuxHeld.Contains($_) }).Count) {
        $plan.linux.held = @(foreach ($part in $l.Parts) { -join @(foreach ($n in $part) { [int]$script:LinuxHeld.Contains($n) }) })
    }
    if ($toLinux.Count) {
        $lines = [ordered]@{}
        foreach ($n in $toLinux) { if ($script:LinuxSkips.ContainsKey($n)) { $lines[$n] = @($script:LinuxSkips[$n]) } }
        $plan.linux.skips = $lines
    }
    Set-StepOutput 'plan' ($plan | ConvertTo-Json -Compress -Depth 5)
    Set-StepOutput 'shares' $(if ($w.Of -eq 0) { '[]' } else { '[' + ((1..$w.Of) -join ',') + ']' })
    Set-StepOutput 'linux_shares' $(if ($l.Of -eq 0) { '[]' } else { '[' + ((1..$l.Of) -join ',') + ']' })
    Set-StepOutput 'left' $(if ($whole) { '' } elseif ($left) { $left } else { 'change' })
    # Whether the shares trace and the job "map" keeps this commit's map
    # (#5961), from the map this pick read, handed on in the folder below.
    # Every share traces, on Windows and on Linux (#8975).
    $trace = $null -ne $traced -and ($w.Of + $l.Of) -gt 0
    if ($trace) {
        $runs = $toWindows.Count + $toLinux.Count
        $tracedHere = @(@($toWindows) + @($toLinux) | Where-Object { $mustTrace.Contains($_) }).Count
        Say ('{0} harnesses run under the trace for this commit''s map, {1} on the Windows shares and {2} on the Linux shares: {3} the change from the map reaches or that always run, and {4} that run anyway; the other {5} keep the map''s entries.' -f $runs, $toWindows.Count, $toLinux.Count, $tracedHere, ($runs - $tracedHere), ($gate.Count - $runs))
    }
    Set-StepOutput 'trace' $(if ($trace) { 'true' } else { 'false' })
    Set-StepOutput 'base' $(if ($trace -and $script:MapFound) { $script:MapFound } else { '' })
    Set-StepOutput 'whole' $(if ($whole) { 'true' } else { 'false' })
    exit 0
}
if ($Of -gt 1 -or $planText) {
    # A share. With the pick's plan in GATE_PLAN, its part of that; without
    # one, its part of the whole gate by place in the list. A share never
    # fetches a map: the pick fetched one for all of them. Since #5292 the
    # pick makes one share when
    # the change reaches one harness, so a plan makes this a share whatever
    # -Of says: share 1 of 1 runs the plan's one part, and never fetches a
    # map for itself.
    if ($planText) {
        try { $plan = $planText | ConvertFrom-Json } catch { Write-Host ('::error::the pick''s plan does not read: ' + $_.Exception.Message); exit 1 }
        # This share's part: the plan's Windows shares, or with -Platform
        # Linux its Linux ones (#5293). A plan with no Linux part has none.
        $mine = $plan
        if ($Platform -eq 'Linux') { $mine = $(if ($plan.PSObject.Properties['linux']) { $plan.linux } else { [pscustomobject]@{ of = 0; shares = @() } }) }
        if ([int]$mine.of -ne $Of) { Write-Host ('::error::the pick''s plan is for ' + $mine.of + ' shares on ' + $Platform + ', and this is a share of ' + $Of); exit 1 }
        if ([int]$plan.gate -ne $gate.Count) { Write-Host ('::error::the pick''s plan was made from a gate of ' + $plan.gate + ' harnesses, and this checkout''s has ' + $gate.Count); exit 1 }
        $all = [System.Collections.Generic.List[string]]::new()
        foreach ($p in @($plan.shares)) { foreach ($n in @($p)) { if ($null -ne $n) { $all.Add([string]$n) } } }
        if ($plan.PSObject.Properties['linux']) { foreach ($p in @($plan.linux.shares)) { foreach ($n in @($p)) { if ($null -ne $n) { $all.Add([string]$n) } } } }
        $all = @($all)
        $strange = @($all | Where-Object { $gate -notcontains $_ })
        if ($strange.Count) { Write-Host ('::error::the pick''s plan names what is not on this checkout''s gate: ' + ($strange -join ', ')); exit 1 }
        if (@($all | Sort-Object -Unique).Count -ne $all.Count) { Write-Host '::error::the pick''s plan puts a harness in two shares'; exit 1 }
        $whole = [bool]$plan.whole
        if ($whole -and $all.Count -ne $gate.Count) { Write-Host ('::error::the pick''s plan says whole and holds ' + $all.Count + ' of the gate''s ' + $gate.Count); exit 1 }
        $run = @(foreach ($n in @(@($mine.shares)[$Shard - 1])) { if ($null -ne $n) { [string]$n } })
        # What a Linux share holds a harness to when a test helper it can
        # load changed (#10734): its part of the plan's, in a file, for the
        # lines are too long for a command line. With -NewSkipsOnWindows it
        # compares every one, whatever changed (#10783).
        $marks = ''
        if ($mine.PSObject.Properties['held']) {
            $marks = [string]@($mine.held)[$Shard - 1]
            if ($marks.Length -ne $run.Count) { Write-Host ('::error::the pick''s plan marks ' + $marks.Length + ' harnesses of this share, and it has ' + $run.Count); exit 1 }
        }
        if ($NewSkipsOnWindows) { $marks = '1' * $run.Count }
        if ($marks.Contains('1')) {
            $held = [ordered]@{}
            for ($i = 0; $i -lt $run.Count; $i++) {
                if ($marks[$i] -ne '1') { continue }
                $p = $mine.skips.PSObject.Properties[$run[$i]]
                $held[$run[$i]] = @(if ($p) { $p.Value })
            }
            $measuredFile = Join-Path $env:RUNNER_TEMP 'gate-measured-skips.json'
            [IO.File]::WriteAllText($measuredFile, ($held | ConvertTo-Json -Compress))
            if ($NewSkipsOnWindows) { Say 'One that says a SKIP line its measured run did not runs on Windows too, in this build.' }
            else { Say ('{0} of them can load a test helper that changed, so each is held to the SKIP lines its measured run said.' -f $held.Count) }
        }
        Say ('{0}Share {1} of {2} of {3}: {4} of its {5} harnesses, as the job "Pick the gate harnesses" split them (its log says why each runs).' -f $(if ($Platform -eq 'Linux') { 'Linux ' } else { '' }), $Shard, $Of, $(if ($whole) { 'the whole gate' } else { 'what this change can reach' }), $run.Count, $all.Count)
    } else {
        $run = (Split-Shares $gate $Of)[$Shard - 1]
        Say ('Share {0} of {1} of the whole gate: {2} of its {3} harnesses.' -f $Shard, $Of, $run.Count, $gate.Count)
        # A pull request's trial trace (gate-map.yml) over a build of other
        # inputs leaves out the content checks that build cannot check, as
        # the pick does for the pull request's own shares: over the old
        # build they say nothing of the change, and every one that boots
        # the gamemode stopped on a table the change adds (#8984).
        if ([string]$env:CONTENT_SAME -eq 'no') {
            try { $leftOut = Get-ContentList -Stale } catch { Write-Host ('::error::' + $_.Exception.Message); exit 1 }
            $before = @($run).Count
            $run = @($run | Where-Object { $leftOut -notcontains $_ })
            if ($run.Count -lt $before) {
                $whole = $false; $left = 'content'
                Say ('{0} content checks of this share do not run here: the newest content build is not of this checkout''s inputs, and each reads one it changed (named above). The merge release runs every content check over the merge''s own build before anything carries it.' -f ($before - $run.Count))
            }
        }
    }
} elseif ($env:GITHUB_EVENT_NAME -eq 'pull_request') {
    $picked = Select-Affected
    if ($null -ne $picked) { $run = $picked; $whole = $false }
}

# WHICH POWERSHELL AND .NET THIS SHARE RAN ON (#5752). On 10 Nov 2026 a
# Linux share's pwsh aborted (exit 134) on an assembly name garbled in
# memory, in a share that passed on main minutes before, on the same image.
# Which pwsh and .NET each ran was only in the job log, which no Bot can
# read. So every share says them in a notice, which the run's annotations
# carry: PowerShell, .NET, the OS, and on GitHub's runner the image
# (ImageOS and ImageVersion, which the image sets).
function Get-RunnerSaid([string]$where) {
    $image = ''
    if ($env:ImageOS -or $env:ImageVersion) { $image = ', image ' + ([string]$env:ImageOS + ' ' + [string]$env:ImageVersion).Trim() }
    $line = ('{0} ran on PowerShell {1}, {2}, {3}{4}' -f $where, $PSVersionTable.PSVersion,
        [System.Runtime.InteropServices.RuntimeInformation]::FrameworkDescription,
        [System.Runtime.InteropServices.RuntimeInformation]::OSDescription.Trim(), $image)
    return '::notice title=Gate runner::' + $line.Replace('%', '%25').Replace("`r", '%0D').Replace("`n", '%0A')
}

$code = 0
$title = $(if ($Of -gt 1) { 'Gate harnesses, share {0} of {1}' -f $Shard, $Of } else { 'Gate harnesses' })
Write-Host (Get-RunnerSaid ($(if ($Platform -eq 'Linux') { 'Linux ' } else { '' }) + $title))
if ($run.Count) {
    $with = @{ Only = ($run -join ' '); Throttle = $Throttle; Share = $share; BudgetSeconds = $BudgetSeconds }
    if ($StartLog) { $with.StartLog = $StartLog }
    if ($Unjudged.Trim()) { $with.Unjudged = $Unjudged }
    if ($measuredFile) { $with.MeasuredSkips = $measuredFile }
    $newFile = ''
    if ($NewSkipsOnWindows) { $newFile = Join-Path $env:RUNNER_TEMP 'gate-new-skips.txt'; $with.NewSkipsTo = $newFile }
    if ($Report) { $with.Report = $Report }
    if ($Summary) { $with.Summary = $Summary; $with.Title = $title }
    & (Join-Path $Here 'Nightly-Harnesses.ps1') @with
    $code = $LASTEXITCODE
    # A share that failed is red whatever it names, so only a passed one does.
    if ($newFile -and $code -eq 0) { Set-StepOutput ('again_' + $Shard) ([IO.File]::ReadAllLines($newFile) -join ' ') }
} else {
    Say 'No gate harness can be affected by this change, so none runs.'
    if ($Report) {
        $full = [IO.Path]::GetFullPath($Report)
        New-Item -ItemType Directory -Path (Split-Path -Parent $full) -Force | Out-Null
        [IO.File]::WriteAllText($full, '<?xml version="1.0" encoding="utf-8"?>' + "`n" + '<testsuites name="harnesses" tests="0" failures="0" skipped="0" time="0"></testsuites>' + "`n")
    }
    if ($Summary) { [IO.File]::AppendAllText([IO.Path]::GetFullPath($Summary), "## $title`n`nNo gate harness can be affected by this change, so none ran.`n") }
}
if ($whole) { Set-StepOutput 'whole' 'true' }
exit $code
