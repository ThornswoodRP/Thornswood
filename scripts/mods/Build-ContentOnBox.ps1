<#
.SYNOPSIS
  The deploy gate's Build-Content verb (#5191, stage 3): the content plugin and every table read out of the load order, built on the box from main as the gate reads it, and kept there by what they were built from, so a build whose inputs did not change is taken from the last one and not built again.

.DESCRIPTION
  The deploy gate's Build-Content verb (#5191, stage 3): the content plugin
  and every table read out of the load order, built on the box from main as
  the gate reads it, and kept there by what they were built from, so a build
  whose inputs did not change is taken from the last one and not built again.

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Server main'

  WHY. Patrick's B on #5191 (1 Nov 2026): nothing generated is committed; the
  box builds the content plugin, Thornswood-Last.esp's recipe and the tables
  at deploy. Measured 12 Nov: the plugin cannot be built on GitHub's runner,
  whose masters (se-data) are an older game release with no string tables,
  and the fine dishes wear Gourmet.esp's looks. The box has the whole load
  order (C:\Thornswood-GameData and each server's plugins, Run-OnBox.ps1).

  WHAT IT BUILDS. scripts\mods\Add-ContentRecords.py writes the plugin from
  its sources with the load order's plugins as its masters, then
  scripts\mods\Rebuild-ContentTables.ps1 runs the whole chain of
  content-tables.json over that plugin: every table, last-plugin.recipe and
  last-plugin.json among them. Each runs by Run-OnBox.ps1 -Collection, in a
  run folder of its own; this checkout, which the gate throws away after the
  run, takes what each wrote.

  WHAT IT IS BUILT FROM. The commit's record, never what a server runs
  (13 Nov 2026): the collection's plugins from the box's store of the
  revision records\collection-plugins.json names (CollectionStore.ps1, which
  fetches them through Nexus-Run when the store is not whole), over the
  server's plugins folder for what no collection installs, and the load order
  the commit records moved to that revision (ContentPaths.ps1,
  Get-ThornswoodContentOrder). The first build on the box, 12 Nov, read the
  dev server's folder and order, which are revision 7's, so it stopped at
  Build-BuildingHolds.py naming revision 8's Improved Eyes Skyrim.esp: no
  machine but One's Vortex game could move the recorded order (#5648).

  ORDER. The order is records\load-order.json's, which the pull request that
  moves the records to a new revision moves too (Set-LoadOrder.ps1). Until
  16 Nov 2026 it was game\data\npc-population.json's, a table this build
  writes, so a build read its order back from the build before it. So the
  catalogue, scripts\dev\Build-NpcPopulation.py, is built from the order
  first in every build, and the chain then reads that order. It reads none of
  Thornswood-Last.esp's records (#5191), which its folder has from the
  server; the chain's own catalogue step, after Build-LastPlugin.py, holds
  the bytes of the plugin that step made. Until 16 Nov 2026
  scripts\dev\Build-ResourceLocations.py was built here too, out of the
  server's Last plugin and the tables of the build before; it is a step of
  the chain now, after the catalogue.

  WHAT A BUILD IS KEPT BY. Its inputs: the server it was built against and
  every file Run-OnBox.ps1 sends for the chain (ContentPaths.ps1), by the
  git blob id each has in the commit, so the key is the same wherever the
  commit is read. The game data a build reads is the record's
  (records\collection-plugins.json, with each plugin's sha256, is among the
  inputs), so the same inputs read the same plugins.

  WHERE. C:\Thornswood-ContentBuilds\<server>\<key>: files\ holds the plugin
  and every file the chain writes at its repository path, and build.json
  names the commit, the key and each file's sha256. A build is written to
  <key>.part and renamed whole, so a folder named by its key is a finished
  build; one is used again only when every file in it is the sha256
  build.json names. The collection store is separate. A kept build needs
  the same plugins as a new one, so the store is checked and, if needed,
  fetched before taking a kept build, including one from the queue (#9605).
  The newest $Keep builds of each server are kept.

  WHAT COMES BACK. Every file of the build into -Out, the gate's out folder
  for the run, at its repository path, and build.json beside them; and the
  lines BUILT <key> or REUSED <key>, and FROM <commit>.

  THE STATIONS, WHEN THE ORDER MOVES (-Stations, #6192). Where the content
  plugin's stations stand is a measurement, game\data\station-sites.json,
  which a pull request commits with the docs page that names each site
  (docs\systems\station-placement.md). Build-StationSites.py measures over
  the load order last-plugin.json names, the woodworking benches and the
  harvests, which this chain writes after the plugin, and the benches are
  measured with the plugin's stations in the way, so neither can come first
  in a build: the sites are measured on purpose, as a step a person asks
  for, and every build places them from the committed table. When the order
  moves, test-2553-station-sites.js says the table was measured against
  another order, and

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Stations'

  lays the newest build of this server kept here over the checkout (the
  tables of the order it builds against), measures the stations over the
  record's plugins, then builds the plugin from the new table and runs the
  chain over it, as a build does, so every table is checked against them.
  Nothing is kept: every file comes back in -Out, station-sites.json among
  them, for that pull request, and the line MEASURED <key> says which build
  it measured over. A file the chain writes that git also holds as a source
  (content-tables.json, "committed") stays the commit's.

  A BRANCH'S STATION BUILDER, BEFORE IT MERGES (-Stations -Branch <commit>,
  #7190). Build-StationSites.py reads tables only a build holds, and every
  other line here runs main's builder, so a change to it could be tried on
  the box only by merging it: a bench search that stopped the build reached
  main that way. This measures with the branch's own builder, over the
  newest build of main kept here:

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Stations -Branch <commit>'

  The commit is the head of a branch of this repository on GitHub, as git
  ls-remote reads them with the gate's deploy key, so a fork's commit is
  never taken. It is laid out and run as a queued merge is (below): in a
  worktree, by main's own scripts, every tool of it as the box's limited
  account. The branch's plugin and the Last plugin over it are made first, so
  a kind of station the branch adds has its record to be measured by, and
  then its sites are measured. The Last plugin is made as a build makes it:
  the catalogue in the branch's load order, then the chain up to
  Build-LastPlugin.py, since it reads the recipes, ores and actors of the
  plugins it goes over, and main's newest build can be of an older order (the
  first try, 22 Dec 2026, stopped on a fishing quest the kept build's
  catalogue had no plugin for). The rest of the chain does not run, so the
  woodworking benches are that build's. Nothing is kept, and
  game\data\station-sites.json alone comes back in -Out.

  A MERGE THE QUEUE HOLDS (-Queued <commit>, #6879). Patrick's A on #6879
  (26 Nov 2026): a pull request that changes a content input is built and
  checked while the merge queue holds it, so a red content check drops it
  from the queue instead of stopping the release after it merged. The
  commit is built only when it is the head of one of the queue's
  gh-readonly-queue/main/ branches on GitHub, as git ls-remote reads them
  with the gate's deploy key. It is fetched and laid out in a worktree of
  this checkout, and main's own scripts (this one, Run-OnBox.ps1,
  ContentPaths.ps1, the collection's fetch) build it: none of the queued
  commit's files runs here. Every tool of it runs on the box as the box's
  limited account (Run-OnBox.ps1 -Limited; OnBox.ps1, THE LIMITED RUN),
  which reads the game data and changes only its run's folder. The build is
  kept apart, under <Cache>\queue-<server>. The deploy agent puts it on its
  own draft for the merge group's content checks (ContentBuild.cs).

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Queued <commit>'

  THE QUEUE'S BUILD FOR A RELEASE (#7624). Patrick's A on #7624 (27 Dec
  2026): once the merge is on main, the dev server's build of main takes the
  queue's finished build of the same key and builds nothing. The same key
  means every input file and build script is the same. Until then the release
  built it all again: be40fee, 24 Dec, 12:06 to 12:16 AM for the queue and
  12:17 to 12:27 AM for its release. It is taken here, and not by the release
  from the queue's draft, because the release often asks before the queue's
  build is done, as be40fee's did, and this runs after it in the gate's line;
  and because the deploys and a hotfix read main's own copy, which this keeps
  for them as every build does.
  A build of another key is never looked at. One with no build.json, a file
  missing or a file off its sha256 is not taken, and main's is built. The
  copy's build.json names main's commit as "commit", since a reader looks it up
  in main's history, and a queued merge can be made again before it lands. It
  names the queued merge as "queuedCommit", and keeps "queued", "limited" and
  the time it was "built". The main server's build and a hotfix's never take
  it.

  -Limited without -Queued builds main the same way, under
  <Cache>\limited-<server>, and says MATCHES or DIFFERS against the
  administrator's build of the same key: the measurement that the limited
  account makes the same build, taken on the box before the queue waits on
  it.

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Limited'

  A HOTFIX (-Hotfix <commit>, #9810). The live build plus one fix already on
  main, a commit hotfix.yml makes (scripts\release\HotfixCommit.ps1). It is
  on no branch, so before anything of it runs it is worked out again here
  from main's own commits and held to that, file for file: every line in it
  is one main has or had, and a commit with anything else in it is refused.
  So it is built as main is, by the administrator's run, in a worktree of its
  own with main's own scripts as the runner, and kept under
  <Cache>\hotfix-<server>. The deploy agent puts it on a draft of its own
  (ContentBuild.cs), which only hotfix.yml takes.

      pwsh scripts/vps/Box-Run.ps1 -Line 'Build-Content -Hotfix <commit>'

  WITHOUT THE LAST PLUGIN BEFORE IT IS MADE (#5191). Patrick's B on
  q-5191-last-plugin-loop (15 Nov 2026): the steps of the chain before
  Build-LastPlugin.py never read Thornswood-Last.esp, which is made from
  their own tables, and each takes what the Last plugin changes from the data
  that decides it. Rebuild-ContentTables.ps1 gives them the order without it
  on every build. Until 16 Nov 2026 that was a measurement,
  'Build-Content -WithoutLast', which built the commit so and held every file
  to the build kept for its key; its run that day found the four tables that
  read the plugin of the build before (doors, cast, crime and recipes), and
  each was changed on its own before the measurement became the build.
#>
[CmdletBinding()]
param(
    # Whose plugins: the dev server's (the load order dev runs) or live's.
    [ValidateSet('dev', 'main')]
    [string]$Server = 'dev',

    # Where the build's files are copied, at their repository paths.
    [string]$Out = '',

    # Where builds are kept. A test gives a folder of its own.
    [string]$Cache = 'C:\Thornswood-ContentBuilds',

    # How many builds of each server are kept.
    [ValidateRange(1, 100)]
    [int]$Keep = 8,

    # The script each tool is run by. A test gives a stand-in; on the box it
    # is Run-OnBox.ps1.
    [string]$Runner = '',

    # Measure the stations over the newest build kept here, then build over
    # them and keep nothing (THE STATIONS, above).
    [switch]$Stations,

    # With -Stations: measure with the station builder of a branch not on
    # main yet, by its commit, the head of a branch on GitHub. Its tools run
    # as the box's limited account (A BRANCH'S STATION BUILDER, above).
    [ValidatePattern('^([0-9a-f]{40})?$')]
    [string]$Branch = '',

    # A merge the queue holds, by its commit: the head of a
    # gh-readonly-queue/main/ branch on GitHub. Built as the box's limited
    # account and kept apart from main's builds (A MERGE THE QUEUE HOLDS,
    # above).
    [ValidatePattern('^([0-9a-f]{40})?$')]
    [string]$Queued = '',

    # Build main as the limited account, kept apart, and say whether every
    # file is the administrator's build of the same key: how the limited run
    # is measured on the box before the queue waits on it.
    [switch]$Limited,

    # A hotfix, by its commit: the live build plus a fix main has, held to
    # main's own commits before it is built, and kept apart from main's
    # builds (A HOTFIX, above).
    [ValidatePattern('^([0-9a-f]{40})?$')]
    [string]$Hotfix = ''
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here 'ContentPaths.ps1')
. (Join-Path $Here '..\release\HotfixCommit.ps1')
if (-not $Runner) { $Runner = Join-Path $Here 'Run-OnBox.ps1' }
$repo = (Resolve-Path -LiteralPath (Join-Path $Here '..\..')).ProviderPath
# The gate's checkout of main, whose scripts run; $repo is what is built,
# the queued merge's own checkout with -Queued and the hotfix's with -Hotfix.
$mainRepo = $repo
$Plugin = 'game/content/Thornswood-Content.esp'

function Invoke-BuildGit([string[]]$Words) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $repo @Words 2>&1 | ForEach-Object { "$_" }) } finally { $ErrorActionPreference = $was }
    return [pscustomobject]@{ Out = $o; Code = $LASTEXITCODE }
}
function Stop-Build([string]$Why) { Write-Output ('STOP. ' + $Why); exit 1 }
# Every way this ends 1 says why on a STOP line, which the deploy agent puts
# in the Deployment's status (ContentBuild.cs). An error nothing here caught,
# such as a throw from Run-OnBox.ps1 before it reaches the box, ended the
# script with exit 1 and no line at all, so #6351's status said only "ended
# with exit 1:" and the reason had to be read off the box.
trap {
    $at = [IO.Path]::GetFileName([string]$_.InvocationInfo.ScriptName)
    Stop-Build ($_.Exception.Message + $(if ($at) { " ($at line $($_.InvocationInfo.ScriptLineNumber))" } else { '' }) + ' Nothing was kept.')
}
function Get-Sha256([string]$Path) {
    $s = [IO.File]::OpenRead($Path)
    try { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($s)).ToLowerInvariant() } finally { $s.Dispose() }
}

# Lays $Sha out in a worktree of this checkout, for a build of a commit that
# is not main's. Returns its folder.
function New-BuildTree([string]$Sha, [string]$Kind) {
    $null = Invoke-BuildGit @('worktree', 'prune')
    $tree = Join-Path $mainRepo ("worktrees\$Kind-" + $Sha.Substring(0, 12))
    if (Test-Path -LiteralPath $tree) { $null = Invoke-BuildGit @('worktree', 'remove', '--force', $tree); if (Test-Path -LiteralPath $tree) { Remove-Item -LiteralPath $tree -Recurse -Force } }
    $w = Invoke-BuildGit @('worktree', 'add', '--quiet', '--detach', $tree, $Sha)
    if ($w.Code -ne 0) { throw ("git could not lay out $Sha in $tree" + ': ' + (@($w.Out | Select-Object -Last 2) -join ' ')) }
    return (Resolve-Path -LiteralPath $tree).ProviderPath
}

# Fetches $Sha, which has to be the head of a branch on GitHub now, its ref
# matching $Heads (git's pattern) and $Named (a regex), and lays it out in a
# worktree. Returns the ref; $repo is the worktree then. $NoHead says why a
# commit that is no such head is not taken.
function Receive-BranchHead([string]$Sha, [string]$Heads, [string]$Named, [string]$Kind, [string]$NoHead) {
    $list = Invoke-BuildGit @('ls-remote', 'origin', $Heads)
    if ($list.Code -ne 0) { throw ("git could not list $Heads on GitHub: " + (@($list.Out | Select-Object -Last 2) -join ' ')) }
    $ref = @($list.Out | ForEach-Object { if ($_ -cmatch ('^' + $Sha + '\t(' + $Named + ')$')) { $Matches[1] } }) | Select-Object -First 1
    if (-not $ref) { throw $NoHead }
    $f = Invoke-BuildGit @('fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', ('+' + $ref + ":refs/remotes/origin/$Kind"))
    $got = (Invoke-BuildGit @('rev-parse', '--verify', "refs/remotes/origin/$Kind^{commit}")).Out -join ''
    if ($f.Code -ne 0 -or $got -cne $Sha) { throw ("git could not fetch $ref as $Sha (it fetched '$got'): " + (@($f.Out | Select-Object -Last 2) -join ' ')) }
    $script:repo = New-BuildTree $Sha $Kind
    return $ref
}

if ($Hotfix -and ($Stations -or $Queued -or $Limited)) { Stop-Build '-Hotfix builds the live build plus a fix, as main is built, so it goes with none of -Stations, -Queued and -Limited. Nothing was built.' }
if ($Hotfix) {
    $why = Receive-HotfixCommit -Commit $Hotfix -RepoDir $repo
    if ($why) { Stop-Build "$Hotfix is not the live build plus fixes main has: $why. Nothing was built." }
    $of = Read-HotfixCommit -Commit $Hotfix -RepoDir $repo
    $repo = New-BuildTree $Hotfix 'hotfix'
    Write-Host ("the hotfix $Hotfix on $($of.Live), with main's " + ($of.Fixes -join ', ') + ", held to main's own commits and laid out in $repo")
}
if ($Queued -and $Stations) { Stop-Build '-Queued builds a merge the queue holds, and -Stations measures over main''s builds; they do not go together. Nothing was built.' }
if ($Queued) {
    # Only the head of one of the merge queue's branches, as GitHub has it
    # now: a commit nobody may push there but the queue.
    $queueRef = Receive-BranchHead $Queued 'refs/heads/gh-readonly-queue/main/*' 'refs/heads/gh-readonly-queue/main/[A-Za-z0-9._/-]+' 'queued' "$Queued is the head of no branch of the merge queue, so it is not built: the queue has moved on or never held it."
    $Limited = $true
    Write-Host ("the merge queue's $queueRef, at $Queued, laid out in $repo; its tools run as the box's limited account")
}
if ($Branch -and (-not $Stations -or $Queued -or $Limited -or $Hotfix)) { Stop-Build '-Branch measures the stations with a branch''s builder, so it goes with -Stations and with none of -Queued, -Limited and -Hotfix. Nothing was measured.' }
if ($Branch) {
    $branchRef = Receive-BranchHead $Branch 'refs/heads/*' 'refs/heads/\S+' 'branch' "$Branch is the head of no branch of this repository on GitHub: push it, or name the branch's newest commit."
    $Limited = $true
    Write-Host ("the branch's $branchRef, at $Branch, laid out in $repo; its tools run as the box's limited account")
}
$commit = (Invoke-BuildGit @('rev-parse', '--verify', 'HEAD^{commit}')).Out -join ''
if ($Queued -and $commit -cne $Queued) { Stop-Build "the queued merge's checkout is at $commit, not $Queued. Nothing was built." }
if ($Branch -and $commit -cne $Branch) { Stop-Build "the branch's checkout is at $commit, not $Branch. Nothing was measured." }
if ($Hotfix -and $commit -cne $Hotfix) { Stop-Build "the hotfix's checkout is at $commit, not $Hotfix. Nothing was built." }
if ($commit -cnotmatch '^[0-9a-f]{40}$') { Stop-Build 'this checkout has no commit to build. Nothing was built.' }
$dirty = Invoke-BuildGit @('status', '--porcelain', '--untracked-files=no')
if ($dirty.Code -ne 0 -or $dirty.Out.Count) { Stop-Build ('this checkout has uncommitted changes, so its commit is not what would be built: ' + ($dirty.Out | Select-Object -First 3) -join ' ') }

# THE KEY. The server, then every input file's mode, blob id and path in the
# commit, in ordinal order, one a line (Get-ThornswoodContentKey).
$content = Get-ThornswoodContentPaths -Repo $repo -Tool 'scripts/mods/Add-ContentRecords.py'
try { $k = Get-ThornswoodContentKey -Repo $repo -Commit $commit -Server $Server -Paths $content.Paths } catch { Stop-Build $_.Exception.Message }
$key = $k.Key
Write-Host ("inputs: $($k.Files) files at $commit, against the $Server server's plugins; key $key")

# A queued merge's builds, the limited measurement's and a hotfix's are kept
# apart from main's. A release takes the queue's only through
# Copy-QueuedBuild, below, and never the other two. A branch's stations are
# measured over main's builds, and keep none.
$home_ = Join-Path $Cache $(if ($Queued) { 'queue-' + $Server } elseif ($Hotfix) { 'hotfix-' + $Server } elseif ($Limited -and -not $Branch) { 'limited-' + $Server } else { $Server })
if ($Queued -or $Limited -or $Hotfix) { $Keep = [Math]::Min($Keep, 4) }
New-Item -ItemType Directory -Force -Path $home_ | Out-Null
$done = Join-Path $home_ $key

# A finished build is used again only when every file is what it names.
function Test-Build([string]$Dir, [string]$Key = $key) {
    $rec = Join-Path $Dir 'build.json'
    if (-not (Test-Path -LiteralPath $rec -PathType Leaf)) { return $null }
    try { $b = [IO.File]::ReadAllText($rec) | ConvertFrom-Json } catch { return $null }
    if ($b.key -cne $Key -or $b.server -cne $Server) { return $null }
    foreach ($f in $b.files.PSObject.Properties) {
        $p = Join-Path (Join-Path $Dir 'files') $f.Name
        if (-not (Test-Path -LiteralPath $p -PathType Leaf) -or (Get-Sha256 $p) -cne $f.Value) { return $null }
    }
    return $b
}

# The queue's finished build of this key, kept again as main's (THE QUEUE'S
# BUILD FOR A RELEASE, above). Only the files its build.json names are
# copied, and the copy is held to them before it is used. $null when the
# queue has no whole build of this key.
function Copy-QueuedBuild {
    $from = Join-Path (Join-Path $Cache ('queue-' + $Server)) $key
    $was = Test-Build $from
    if (-not $was -or -not $was.queued -or -not @($was.files.PSObject.Properties).Count) { return $null }
    $part = $done + '.part'
    foreach ($d in @($part, $done)) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
    foreach ($f in $was.files.PSObject.Properties) {
        $to = Join-Path (Join-Path $part 'files') $f.Name
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
        Copy-Item -LiteralPath (Join-Path (Join-Path $from 'files') $f.Name) -Destination $to
    }
    $was | Add-Member -NotePropertyName queuedCommit -NotePropertyValue ([string]$was.commit)
    $was.commit = $commit
    [IO.File]::WriteAllText((Join-Path $part 'build.json'), ($was | ConvertTo-Json -Depth 4) + "`n", (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $part -Destination $done
    return (Test-Build $done)
}

# ServerOrder.Stage needs the collection's bytes even when the plugin and
# tables are already built. Resolve them before promoting a queued build or
# returning one kept here. As in ServerOrder.ReadGameOwn, Skyrim's own files
# can be in the plugin record but need not be installed by the collection.
try {
    $order = Get-ThornswoodContentOrder -Repo $repo
    . (Join-Path $Here '..\deploy\CollectionStore.ps1')
    $game = Read-ThornswoodRecord -Path (Join-Path $repo 'records/skyrim-files.json') -Kind skyrim-files
    $required = @($order.Names | Where-Object { $_ -notin $ThornswoodRepoPlugins -and -not $game.files.PSObject.Properties["Data\$_"] })
    # The record is the built commit's. Only main's own scripts may fetch it.
    $Store = (Get-ThornswoodCollectionStore -RecordPath (Join-Path $repo 'records\collection-plugins.json') -RequiredPlugins $required -CheckIdentity:($Server -eq 'dev') -Fetch {
        param($w, $h) Invoke-ThornswoodCollectionFetch -Work $w -Head $h -Repo $mainRepo
    } -Say { param($m) Write-Host $m }).Dir
} catch { Stop-Build ('the record''s plugins are not on the box: ' + $_.Exception.Message + ' Nothing was built or reused.') }

$built = if ($Stations) { $null } else { Test-Build $done }
if (-not $built -and $Server -eq 'dev' -and -not ($Stations -or $Queued -or $Limited -or $Hotfix)) {
    $built = Copy-QueuedBuild
    if ($built) { Write-Host ("the merge queue's build of $($built.queuedCommit) has the same inputs, so it is kept as main's and nothing is built") }
}
if ($built) {
    # Used again, so it is the newest to keep.
    (Get-Item -LiteralPath $done).LastWriteTimeUtc = [DateTime]::UtcNow
    Write-Host ("REUSED $key")
    Write-Host ("FROM $($built.commit)")
    Write-Host ("the build of $($built.commit) on $($built.built) has the same inputs; $(@($built.files.PSObject.Properties).Count) files")
} else {
    if (-not $Stations -and (Test-Path -LiteralPath $done)) {
        Write-Host "the build kept as $key is not whole or not what its build.json says, so it is built again" -ForegroundColor Yellow
        Remove-Item -LiteralPath $done -Recurse -Force
    }
    # What each tool wrote came back into this checkout. Run-OnBox.ps1 sends
    # a commit, never the tree, so it is committed here, in a commit the
    # gate's next run throws away. What a build writes is ignored by git
    # (#5191, stage 4e), so it is added by name, past the ignore.
    $builtHere = Get-ThornswoodBuiltPaths -Repo $repo
    function Save-Step([string]$Tool) {
        $c = Invoke-BuildGit @('add', '--all')
        $made = @($builtHere | Where-Object { Test-Path -LiteralPath (Join-Path $repo $_) })
        if ($c.Code -eq 0 -and $made.Count) { $c = Invoke-BuildGit (@('add', '--force', '--') + $made) }
        if ($c.Code -eq 0) { $c = Invoke-BuildGit @('-c', 'user.name=Thornswood Gate', '-c', 'user.email=gate@thornswood.invalid', 'commit', '--quiet', '--allow-empty', '-m', "what $Tool wrote") }
        if ($c.Code -ne 0) { Stop-Build ("what $Tool wrote could not be committed in the checkout: " + ($c.Out -join ' ') + ' Nothing was kept.') }
    }
    # The files -Names as the checkout's HEAD holds them, written under -Into
    # at their repository paths: the bytes of each blob, as Run-OnBox.ps1
    # sends a commit's (Artifact.ps1). Returns each name with its sha256.
    function Save-CommittedFiles([string[]]$Names, [string]$Into) {
        . (Join-Path $Here '..\deploy\Artifact.ps1')
        Initialize-ThornswoodArtifactType
        $ids = @{}
        $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $lines = @(& git -C $repo ls-tree -r --full-tree HEAD -- @Names 2>&1 | ForEach-Object { "$_" }) } finally { $ErrorActionPreference = $was }
        foreach ($l in $lines) { if ($l -match '^\d{6} blob ([0-9a-f]{40})\t(.+)$') { $ids[$Matches[2]] = $Matches[1] } }
        $lost = @($Names | Where-Object { -not $ids.ContainsKey($_) })
        if ($lost.Count) { throw ("the build's commit does not hold " + (@($lost | Select-Object -First 5) -join ', ') + ', which the chain wrote.') }
        $git = (Get-Command git -CommandType Application | Select-Object -First 1).Source
        $datas = [ThornswoodArtifactZip]::ReadBlobs($git, $repo, [string[]]@($Names | ForEach-Object { $ids[$_] }))
        for ($i = 0; $i -lt $Names.Count; $i++) {
            $to = Join-Path $Into $Names[$i]
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
            [IO.File]::WriteAllBytes($to, $datas[$i])
            [pscustomobject]@{ Name = $Names[$i]; Sha = Get-Sha256 $to }
        }
    }
    Write-Host ("the load order: collection $($order.Slug) revision $($order.Revision), $($order.Names.Count) plugins" +
        $(if ($order.Moved) { ', moved from the ' + $order.Recorded.Count + ' records\load-order.json records' + $(if ($order.Added.Count) { ', adding ' + ($order.Added -join ', ') } else { '' }) + $(if ($order.Dropped.Count) { ', taking out ' + ($order.Dropped -join ', ') } else { '' }) } else { ', as records\load-order.json records it' }) +
        "; the collection's plugins from $Store")
    # Quoted, so each goes to the runner as one of the tool's words and never
    # as a parameter of its own.
    # A step that ends other than 0 stops the build with the step's own
    # reason: the runner's last STOP line (Run-OnBox.ps1 says the tool's
    # last, #6351). What the runner says is passed on as it is said.
    function Invoke-Step([string]$Tool, [string[]]$Words, [string]$Then) {
        $as = @{ Server = $Server; Collection = $Store }
        if ($repo -cne $mainRepo) { $as.From = $repo }
        if ($Limited) { $as.Limited = $true }
        $said = @(& $Runner $Tool @Words @as 6>&1 | ForEach-Object { $t = [string]$_; Write-Host $t; $t })
        $code = $LASTEXITCODE
        if ($code -ne 0) {
            $why = @($said | Where-Object { $_ -cmatch '^STOP\. ' }) | Select-Object -Last 1
            Stop-Build ("$(Split-Path -Leaf $Tool) ended with exit $code" + $(if ($why) { ': ' + $why.Substring(6).TrimEnd('.') } else { '' }) + ". $Then")
        }
        Save-Step (Split-Path -Leaf $Tool)
    }
    if ($Stations) {
        # The newest whole build of this server, whatever its key: the tables
        # of the order it builds against, which the stations are measured over.
        $from = @(Get-ChildItem -LiteralPath $home_ -Directory | Where-Object { $_.Name -match '^[0-9a-f]{64}$' } |
                Sort-Object LastWriteTimeUtc -Descending | ForEach-Object { $b = Test-Build $_.FullName $_.Name; if ($b) { [pscustomobject]@{ Dir = $_.FullName; Build = $b } } } |
                Select-Object -First 1)
        if (-not $from.Count) { Stop-Build "no whole build of the $Server server is kept here, so there are no tables of its order to measure the stations over. Run Build-Content first. Nothing was measured." }
        # A source the chain also writes stays the commit's own: the build
        # holds it as it was at the commit it was built from.
        $sources = @(([IO.File]::ReadAllText((Join-Path $repo 'scripts/mods/content-tables.json')) | ConvertFrom-Json -AsHashtable)['committed'].Keys)
        foreach ($f in $from[0].Build.files.PSObject.Properties) {
            if ($sources -ccontains $f.Name) { continue }
            $to = Join-Path $repo $f.Name
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
            Copy-Item -LiteralPath (Join-Path (Join-Path $from[0].Dir 'files') $f.Name) -Destination $to -Force
        }
        Save-Step ('the build ' + $from[0].Build.key)
        Write-Host ("the stations are measured over the build $($from[0].Build.key) of $($from[0].Build.commit), $(@($from[0].Build.files.PSObject.Properties).Count) files")
        if ($Branch) {
            # The build laid is main's, of the order main had then: the
            # branch's own station records, and the Last plugin over them with
            # every table it is made from, as a build makes them.
            Invoke-Step 'scripts/mods/Add-ContentRecords.py' @('--masters', '{data}', '--plugins', '{plugins}') 'Nothing was measured.'
            Invoke-Step 'scripts/dev/Build-NpcPopulation.py' @('--settings', '{settings}') 'Nothing was measured.'
            Invoke-Step 'scripts/mods/Rebuild-ContentTables.ps1' @('-Data', '{data}', '-PluginsTxt', '{plugins}', '-Through', 'scripts/mods/Build-LastPlugin.py') 'Nothing was measured.'
        }
        Invoke-Step 'scripts/dev/Build-StationSites.py' @('--data', '{data}') 'The plugin was not built and nothing was measured.'
        if ($Branch) {
            if ($Out) { $null = Save-CommittedFiles @('game/data/station-sites.json') $Out }
            Write-Host ("MEASURED $($from[0].Build.key)")
            Write-Host ("FROM $commit")
            Write-Host 'game/data/station-sites.json is the branch''s; nothing was kept'
            exit 0
        }
    }
    # The plugin names its fine dishes from the load order (#6351), so it is
    # given the order's plugin list as well as its data folder.
    Invoke-Step 'scripts/mods/Add-ContentRecords.py' @('--masters', '{data}', '--plugins', '{plugins}') 'The chain did not run and nothing was kept.'
    # The catalogue first, in the build's order; the chain holds its plugin
    # list to the catalogue's order (Rebuild-ContentTables.ps1). Every build,
    # since the order is records\load-order.json's and not the last build's
    # catalogue (ORDER, above).
    Invoke-Step 'scripts/dev/Build-NpcPopulation.py' @('--settings', '{settings}') 'The chain did not run and nothing was kept.'
    $moves = @('game/data/npc-population.json')
    Invoke-Step 'scripts/mods/Rebuild-ContentTables.ps1' @('-Data', '{data}', '-PluginsTxt', '{plugins}') 'Nothing was kept.'

    # The build: the plugin and every file the chain writes, a folder it
    # writes taken whole.
    $part = $done + '.part'
    if (Test-Path -LiteralPath $part) { Remove-Item -LiteralPath $part -Recurse -Force }
    # Each file is taken from the commit the last step made, as git holds it,
    # never from this checkout's working tree. A file no step changed is
    # one the gate's checkout wrote, with whatever line endings that checkout
    # gave it when its blob last changed: a .gitattributes rule added later
    # does not rewrite it, so on the box (core.autocrlf true) the build of
    # 29e6a4c carried docs/FISHING-SPOTS.csv and HANGING-GAME-SPOTS.csv CRLF,
    # which git and their builder hold LF, and every merge release after it
    # stopped on test-3029-builder-eol.js (16 Nov 2026).
    $names = New-Object 'Collections.Generic.List[string]'
    foreach ($w in @($Plugin) + @($moves) + @($content.Writes)) {
        $full = Join-Path $repo $w
        $each = @()
        if (Test-Path -LiteralPath $full -PathType Leaf) { $each = @($w) }
        elseif (Test-Path -LiteralPath $full -PathType Container) {
            $each = @(Get-ChildItem -LiteralPath $full -Recurse -File | ForEach-Object {
                    $w + '/' + [IO.Path]::GetRelativePath($full, $_.FullName).Replace('\', '/') })
        } else { Stop-Build "the chain says it writes $w, and there is no such file after it ran. Nothing was kept." }
        foreach ($f in $each) { if (-not $names.Contains($f)) { $names.Add($f) } }
    }
    $files = [ordered]@{}
    try { Save-CommittedFiles $names.ToArray() (Join-Path $part 'files') | ForEach-Object { $files[$_.Name] = $_.Sha } }
    catch { Stop-Build ($_.Exception.Message + ' Nothing was kept.') }
    if ($Stations) {
        # Kept nowhere: the measurement goes back for a pull request.
        if ($Out) {
            try { $null = Save-CommittedFiles ([string[]]@(@($files.Keys) + @('game/data/station-sites.json'))) $Out }
            catch { Stop-Build ($_.Exception.Message + ' Nothing was handed back.') }
        }
        Remove-Item -LiteralPath $part -Recurse -Force
        Write-Host ("MEASURED $($from[0].Build.key)")
        Write-Host ("FROM $commit")
        Write-Host ("$($files.Count + 1) files, station-sites.json among them; nothing was kept")
        exit 0
    }
    $record = [ordered]@{
        issue  = 5191
        what   = 'A content build on the box (scripts/mods/Build-ContentOnBox.ps1): the content plugin and every file the chain of scripts/mods/content-tables.json writes, built from the commit against the collection''s plugins at the record''s revision, in the load order the commit records.'
        server = $Server
        collection = [ordered]@{ slug = $order.Slug; revision = $order.Revision; plugins = $order.Names.Count; moved = [bool]$order.Moved }
        key    = $key
        commit = $commit
        queued = [bool]$Queued
        limited = [bool]$Limited
        hotfix = [bool]$Hotfix
        built  = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
        files  = $files
    }
    [IO.File]::WriteAllText((Join-Path $part 'build.json'), ($record | ConvertTo-Json -Depth 4) + "`n", (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $part -Destination $done
    $built = Test-Build $done
    if (-not $built) { Stop-Build "the build kept as $key does not read back as written." }
    Write-Host ("BUILT $key")
    Write-Host ("FROM $commit")
    Write-Host ("$($files.Count) files")
}

# The newest $Keep builds of this server stay.
$old = @(Get-ChildItem -LiteralPath $home_ -Directory | Where-Object { $_.Name -match '^[0-9a-f]{64}$' } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -Skip $Keep)
foreach ($o in $old) { Remove-Item -LiteralPath $o.FullName -Recurse -Force; Write-Host ("removed the older build $($o.Name)") }

if ($Limited -and -not $Queued) {
    # The measurement: the administrator's build of the same key, file by file.
    $admin = Test-Build (Join-Path (Join-Path $Cache $Server) $key)
    if ($admin -and $admin.limited) { Write-Host "no administrator's build of $key is kept here to hold this one to: the one kept for main is the merge queue's, which the limited account made (#7624)" }
    elseif (-not $admin) { Write-Host "no administrator's build of $key is kept here to hold this one to; Build-Content makes it" }
    else {
        $mine = $built.files
        $differ = @(@($mine.PSObject.Properties.Name) + @($admin.files.PSObject.Properties.Name) | Sort-Object -Unique | Where-Object { [string]$mine.$_ -cne [string]$admin.files.$_ })
        if ($differ.Count) { Write-Host ("DIFFERS from the administrator's build of $key in $($differ.Count) file(s): " + (@($differ | Select-Object -First 10) -join ', ')) }
        else { Write-Host ("MATCHES the administrator's build of $key, every one of its $(@($mine.PSObject.Properties).Count) files") }
    }
}

if ($Out) {
    foreach ($f in $built.files.PSObject.Properties) {
        $to = Join-Path $Out $f.Name
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
        Copy-Item -LiteralPath (Join-Path (Join-Path $done 'files') $f.Name) -Destination $to -Force
    }
    Copy-Item -LiteralPath (Join-Path $done 'build.json') -Destination (Join-Path $Out 'content-build.json') -Force
}
exit 0
