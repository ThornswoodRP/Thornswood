<#
.SYNOPSIS
  Fetches the newest map of which gate harnesses a change can reach: the
  gate-map artifact of the merge queue's newest build or of main's nightly
  trace, whichever is newer (#5961, #5183, #4009).

.DESCRIPTION
      .\scripts\dev\Gate-Map.ps1 -Fetch <dir>      (the token in GATE_MAP_TOKEN)

  .github\workflows\gate-map.yml traces the whole gate every night on
  GitHub's hosted Windows runner and keeps latest.json, <key>.map.json and
  <key>.tree.gz as an artifact named gate-map, and since #5293
  <key>.platforms.json, which harnesses its Linux run ran as fully. Since
  #5961 the merge queue's build (build-pr.yml on a merge_group event) keeps
  the same artifact for the tree it lands: its own traces joined to the map
  it started from (scripts\dev\Affected-Harnesses.js, compose). This reads
  the newest finished runs of both, newest first by when each started, and
  from the first that is main's own (below) and still holds a gate-map
  artifact, writes those files into <dir>, the shape scripts\dev\Run-Gate.ps1
  and Check-Change.ps1 read. Exit 0 with a map in <dir>, 1 without, saying
  why.

  WHY THE NEWEST. A pull request's change is measured from the traced tree
  to its own, so every merge between the two counts as its own change. Until
  #5961 only the nightly kept a map, main took about four merges an hour,
  and a pull request that changed two site files ran 1,533 of 1,785 gate
  harnesses (run 47763933919). The queue's newest map is of the main the
  pull request was merged onto, or a merge or two from it.

  WHY ONLY MAIN'S RUNS. A pull request's code runs in its own workflow and
  can upload anything; a pull request that changes the trace's own scripts
  runs gate-map.yml too, and keeps gate-map-trial, which this never reads.
  So a map counts only from a run GitHub says is gate-map.yml on main from
  the schedule, a push to main or workflow_dispatch, or build-pr.yml on the
  merge queue's own branch (gh-readonly-queue/main/) from a merge_group
  event that passed, of this repository, read back for each run; and only an
  artifact named gate-map whose latest.json names that run's own key. The
  queue's run is the code main's ruleset already passed for landing, and
  the build of main trusts it the same way: build.yml's job "tested" skips
  main's build on its word (scripts\dev\Tested-Tree.js). A queue run that
  did not pass is never read, so its tree is one that landed on main.

  A CANCELLED TRACE IS NOT WHOLE (#10808). gate-map.yml keeps gate-map from
  its job "map" and keeps it again with <key>.platforms.json from its last
  job, "platforms", which says which harnesses run on Linux. When the run
  is cancelled before that job ends (its checkout stood ten minutes, its
  time, in run 52381910743 on 28 Dec 2026), the artifact is the Windows half
  alone, and a pull request reading it put all 1,683 of the gate's
  harnesses it could reach on four Windows shares of about 3,776 s each,
  past their 1,200 s, so the merge queue dropped it. A run that finished
  with no Linux run still keeps a whole map, which says nothing of Linux; a
  cancelled one is passed over, and the one before it is read.

  BEFORE #5183. Until #4983 an administrator task on the box traced each
  main build and main's build printed the map into its log (-Hand, gone with
  it), which this read back; since then no build ran on the box, no map was
  made, and every pull request ran the whole gate.

  The token needs actions: read (an artifact's download needs a token even
  on a public repository). -Fetch reads it from GATE_MAP_TOKEN and takes it
  out of the environment before anything else, so it is never typed or on a
  command line (#4079, scripts\tests\test-secrets-off-command-lines.ps1). Run-Gate.ps1
  takes it out of the step's environment before any harness starts and sets
  it only around this call. tests\test-4009-gate-map.ps1 holds this.

.PARAMETER Fetch
  The folder to write the newest map into. Whatever is there goes.

.PARAMETER Repository
  owner/name, GITHUB_REPOSITORY by default, else ThornswoodRP/Thornswood.

.PARAMETER Api
  GitHub's API, https://api.github.com by default (the harness stands in).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Fetch,
    [string]$Repository = $env:GITHUB_REPOSITORY,
    [string]$Api = 'https://api.github.com'
)

$ErrorActionPreference = 'Stop'
# How many of each workflow's newest finished runs are read before giving up.
$Look = 8
$Artifact = 'gate-map'
function Say([string]$m) { Write-Host $m }
# Where main's maps come from, and what makes a run one of them.
$Sources = @(
    [pscustomobject]@{ Workflow = 'gate-map.yml'; Query = 'branch=main&status=completed'; What = 'main''s gate trace'
        Events = @('schedule', 'push', 'workflow_dispatch'); Branch = '^main$'; Says = 'gate-map.yml on main from the schedule, a push or by hand' },
    [pscustomobject]@{ Workflow = 'build-pr.yml'; Query = 'event=merge_group&status=success'; What = 'the merge queue''s build'
        Events = @('merge_group'); Branch = '^gh-readonly-queue/main/'; Says = 'build-pr.yml on the merge queue''s branch from a merge_group event that passed' }
)

# A token that may read this repository's Actions runs and artifacts, out of
# the environment at once (#4079).
$Token = [string]$env:GATE_MAP_TOKEN
Remove-Item -LiteralPath Env:GATE_MAP_TOKEN -ErrorAction SilentlyContinue

if (-not $Repository) { $Repository = 'ThornswoodRP/Thornswood' }
if (-not $Token) { Say 'No token to read main''s gate map on GitHub with.'; exit 1 }
if ($Repository -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') { Say ('No repository to look in (' + $Repository + ').'); exit 1 }
$headers = @{ Authorization = ('Bearer ' + $Token); Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
$base = $Api.TrimEnd('/') + '/repos/' + $Repository + '/actions'
$ProgressPreference = 'SilentlyContinue'

# When a run started, in UTC: PowerShell reads GitHub's time as a date, a
# stand-in may give the text. A run that gives none sorts last.
function Get-StartedAt($run) {
    $t = $run.run_started_at
    if ($t -is [DateTime]) { return $t.ToUniversalTime() }
    $o = [DateTimeOffset]::MinValue
    if ([DateTimeOffset]::TryParse([string]$t, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal, [ref]$o)) { return $o.UtcDateTime }
    return [DateTime]::MinValue
}
# Both workflows' newest finished runs, newest first by when each started:
# a map is of the tree its run started on. One listing GitHub will not give
# leaves the other's maps, said; neither leaves none.
$runs = @()
$listed = 0
foreach ($src in $Sources) {
    try {
        $list = Invoke-RestMethod -Method Get -Uri ($base + '/workflows/' + $src.Workflow + '/runs?' + $src.Query + '&per_page=' + $Look) -Headers $headers
        $listed++
    } catch {
        Say ('GitHub would not list ' + $src.What + 's: ' + $_.Exception.Message)
        continue
    }
    foreach ($run in @($list.workflow_runs)) { $runs += [pscustomobject]@{ Run = $run; Source = $src; At = (Get-StartedAt $run) } }
}
if (-not $listed) { exit 1 }
$runs = @($runs | Sort-Object -Stable -Property @{ Expression = 'At'; Descending = $true })
if (-not $runs.Count) { Say 'GitHub lists no finished run of gate-map.yml on main, or of the merge queue''s build.'; exit 1 }
foreach ($entry in $runs) {
    $run = $entry.Run; $src = $entry.Source
    $what = $src.What + ', run ' + $run.id
    if ($src.Events -notcontains [string]$run.event -or [string]$run.head_branch -notmatch $src.Branch -or
        [string]$run.path -notmatch ('^\.github/workflows/' + [regex]::Escape($src.Workflow) + '(@|$)') -or [string]$run.head_repository.full_name -ne $Repository -or
        ($src.Workflow -eq 'build-pr.yml' -and [string]$run.conclusion -ne 'success')) {
        Say ('Passed over run ' + $run.id + ': it is ' + $run.path + ' on ' + $run.event + ' to ' + $run.head_branch + ' (' + $run.conclusion + '), not ' + $src.Says + '.')
        continue
    }
    if ($src.Workflow -eq 'gate-map.yml' -and [string]$run.conclusion -eq 'cancelled') {
        Say ('Passed over ' + $what + ': it was cancelled, so its map may lack the Linux half (A CANCELLED TRACE IS NOT WHOLE above).')
        continue
    }
    try {
        $arts = Invoke-RestMethod -Method Get -Uri ($base + '/runs/' + $run.id + '/artifacts?name=' + $Artifact) -Headers $headers
    } catch {
        Say ('Passed over ' + $what + ': GitHub would not list its artifacts (' + $_.Exception.Message + ').')
        continue
    }
    $art = @($arts.artifacts | Where-Object { [string]$_.name -eq $Artifact -and -not $_.expired } | Select-Object -First 1)
    if (-not $art.Count) { Say ('Passed over ' + $what + ': it kept no ' + $Artifact + ' artifact that has not expired (the trace was refused, or the gate did not finish).'); continue }
    $zip = & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('gate-map-' + $art[0].id + '.zip')
    $into = & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('gate-map-' + $art[0].id)
    try {
        # The answer is a redirect to the zip, and PowerShell 7 drops the
        # token on it, as it should.
        Invoke-WebRequest -Method Get -Uri ($base + '/artifacts/' + $art[0].id + '/zip') -Headers $headers -OutFile $zip -UseBasicParsing
        if (Test-Path -LiteralPath $into) { Remove-Item -LiteralPath $into -Recurse -Force }
        Expand-Archive -LiteralPath $zip -DestinationPath $into -Force
        $m = [IO.File]::ReadAllText((Join-Path $into 'latest.json')) | ConvertFrom-Json
        $key = [string]$m.key; $commit = [string]$m.commit
        if ($commit -notmatch '^[0-9a-f]{40}$' -or $key -notmatch ('^' + $run.id + '-\d+$')) { throw ('its latest.json names ' + $key + ' of ' + $commit + ', not this run') }
        foreach ($f in ($key + '.map.json'), ($key + '.tree.gz')) {
            if (-not (Test-Path -LiteralPath (Join-Path $into $f))) { throw ('it holds no ' + $f) }
        }
        $map = [IO.File]::ReadAllText((Join-Path $into ($key + '.map.json'))) | ConvertFrom-Json
        if ([string]$map.commit -ne $commit) { throw ('its map is of ' + $map.commit + ', not ' + $commit) }
    } catch {
        Say ('Passed over ' + $what + ': ' + $_.Exception.Message + '.')
        Remove-Item -LiteralPath $zip, $into -Recurse -Force -ErrorAction SilentlyContinue
        continue
    }
    if (Test-Path -LiteralPath $Fetch) { Remove-Item -LiteralPath $Fetch -Recurse -Force }
    $null = New-Item -ItemType Directory -Force -Path $Fetch
    foreach ($f in 'latest.json', ($key + '.map.json'), ($key + '.tree.gz')) { Copy-Item -LiteralPath (Join-Path $into $f) -Destination (Join-Path $Fetch $f) }
    # Which harnesses Linux runs as fully as Windows (#5293), when that
    # night's Linux run finished; without it every harness runs on Windows.
    $pf = $key + '.platforms.json'
    if (Test-Path -LiteralPath (Join-Path $into $pf)) { Copy-Item -LiteralPath (Join-Path $into $pf) -Destination (Join-Path $Fetch $pf) }
    else { Say ('It holds no ' + $pf + ', so every harness runs on Windows.') }
    Remove-Item -LiteralPath $zip, $into -Recurse -Force -ErrorAction SilentlyContinue
    Say ('The map of ' + $what + ': the gate traced on ' + $commit.Substring(0, 8) + ', read ' + $m.read + '.')
    exit 0
}
Say ('None of the ' + $runs.Count + ' newest finished runs of gate-map.yml on main and the merge queue''s build kept a map that could be read.')
exit 1
