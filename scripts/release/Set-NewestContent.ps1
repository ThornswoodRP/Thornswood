<#
  Set-NewestContent.ps1

  Names the newest content builds the merge releases kept, in the repository
  variable CONTENT_<SERVER>_NEWEST, so a check never has to list the builds
  to find the one it lays (#8283).

      pwsh scripts/release/Set-NewestContent.ps1 -Artifact <id> -Run <id> -Commit <sha>

  WHY. Every job that reads the content tables lays the newest build a merge
  release on main kept, the artifact content-<server> (Get-ContentBuild.ps1,
  NEWEST; .github/actions/lay-content). Until #8283 each such job found it by
  asking GitHub's API for the list of artifacts with that name, a call made
  in the middle of the check. On 26 Nov 2026 (#7115, the merge group for
  #7083) and on 7 Dec 2026 (run 47760607926, the merge group for #8247) that
  one call was answered HTTP 502, the check stopped, and the merge queue
  dropped the pull request. A repository variable reaches a job inside the
  job's own start, with its token and its workflow, so a check that reads
  the builds' names from it makes no call that can fail partway through.
  Taking the build from the box instead was measured and not done: every
  check would then wait on the box, whose own target is 99% a month.

  WHY A LIST, AND THE COMMIT. A check lays the newest build whose commit its
  checkout's history holds (Get-ContentBuild.ps1, IN THIS CHECKOUT'S
  HISTORY, #7799): a pull request's re-run keeps the merge commit of its
  first attempt, and a check that waited for a runner can start after a
  later main's release, so the newest build can be of a commit it does not
  hold, and it takes the one before. So the variable names the 50 newest
  builds, the same 50 the list call read, each with the commit it was
  built of, and the check decides with git alone.

  WHAT IT WRITES. A JSON list, newest run first:
  [{"artifact":<id>,"run":<id>,"commit":"<sha>"},...], what
  actions/download-artifact needs and the commit to hold it to. It puts this
  run's build in its place by run id (run ids only grow), so a release that
  finishes late never puts an older build first. An entry it cannot read
  (not those three fields) is dropped and said; a value that is no list at
  all is written over, and said. Prints NAMED, KEPT (the variable already
  names this run, or 50 newer ones) or STOP with GitHub's own words.

  The merge release runs it with the pin robot's token (Variables write,
  records/github-apps.json), right after it keeps the build, one run at a
  time (the name-content job's concurrency group), so no run writes over
  another's build.

  A test hands -VariableFile: the variable's value is read from that file
  (no file is no variable) and written there, and GitHub is not asked.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [ValidateSet('dev', 'main')][string]$Server = 'dev',
    [Parameter(Mandatory)][string]$Artifact,
    [Parameter(Mandatory)][string]$Run,
    [Parameter(Mandatory)][string]$Commit,
    [string]$GitHubRepo = $env:GITHUB_REPOSITORY,
    [string]$VariableFile = ''
)

$ErrorActionPreference = 'Stop'
function Stop-Name([string]$Why) { Write-Host ('::error::' + $Why); Write-Host ('STOP. ' + $Why); exit 1 }

# The builds the list call read (per_page=50) before #8283.
$Most = 50

if ($Artifact -cnotmatch '^[1-9][0-9]{0,18}$') { Stop-Name "-Artifact $Artifact is not an artifact id" }
if ($Run -cnotmatch '^[1-9][0-9]{0,18}$') { Stop-Name "-Run $Run is not a run id" }
if ($Commit -cnotmatch '^[0-9a-f]{40}$') { Stop-Name "-Commit $Commit is not a commit's full sha" }
if (-not $GitHubRepo) { $GitHubRepo = 'ThornswoodRP/Thornswood' }
$name = 'CONTENT_' + $Server.ToUpperInvariant() + '_NEWEST'

# What the variable names now: $null when there is no such variable.
$now = $null
if ($VariableFile) {
    if (Test-Path -LiteralPath $VariableFile -PathType Leaf) { $now = [IO.File]::ReadAllText($VariableFile) }
} else {
    $out = @(gh api "repos/$GitHubRepo/actions/variables/$name" --jq .value 2>&1)
    if ($LASTEXITCODE -eq 0) { $now = ($out | ForEach-Object { [string]$_ }) -join "`n" }
    elseif (($out -join ' ') -notmatch 'HTTP 404') { Stop-Name ("GitHub did not read the variable $name" + ': ' + (($out | ForEach-Object { [string]$_ }) -join ' ')) }
}

# Its entries, each held to its three fields.
$builds = New-Object 'Collections.Generic.List[object]'
if ($null -ne $now) {
    $was = $null
    try { $was = ConvertFrom-Json -InputObject $now -AsHashtable -NoEnumerate } catch { $was = $null }
    if ($was -isnot [Collections.IList]) { Write-Host "REPLACED: $name held no list of builds" }
    else {
        foreach ($e in $was) {
            $ok = $e -is [Collections.IDictionary] -and [string]$e.artifact -cmatch '^[1-9][0-9]{0,18}$' -and [string]$e.run -cmatch '^[1-9][0-9]{0,18}$' -and [string]$e.commit -cmatch '^[0-9a-f]{40}$'
            if ($ok) { $builds.Add([ordered]@{ artifact = [long]$e.artifact; run = [long]$e.run; commit = [string]$e.commit }) }
            else { Write-Host ("Dropped an entry of $name that is not an artifact, a run and a commit: " + (ConvertTo-Json -InputObject $e -Compress -Depth 3)) }
        }
    }
}

if (@($builds | Where-Object { $_.run -eq [long]$Run }).Count) {
    Write-Host "KEPT: $name already names run $Run"
    exit 0
}
$builds.Add([ordered]@{ artifact = [long]$Artifact; run = [long]$Run; commit = $Commit })
$list = @($builds | Sort-Object { $_.run } -Descending | Select-Object -First $Most)
$at = [array]::IndexOf([long[]]@($list | ForEach-Object { $_.run }), [long]$Run)
if ($at -lt 0) {
    Write-Host "KEPT: $name names $Most builds of runs newer than $Run"
    exit 0
}
$value = ConvertTo-Json -InputObject $list -Compress -Depth 3

if ($VariableFile) { [IO.File]::WriteAllText($VariableFile, $value) }
else {
    $out = if ($null -eq $now) { @(gh api --method POST "repos/$GitHubRepo/actions/variables" -f "name=$name" -f "value=$value" 2>&1) }
           else { @(gh api --method PATCH "repos/$GitHubRepo/actions/variables/$name" -f "value=$value" 2>&1) }
    if ($LASTEXITCODE -ne 0) { Stop-Name ("GitHub did not write the variable $name" + ': ' + (($out | ForEach-Object { [string]$_ }) -join ' ')) }
}
Write-Host "NAMED: $name names content-$Server artifact $Artifact of run $Run ($($Commit.Substring(0, 10))) as build $($at + 1) of $($list.Count), newest first"
if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "The checks can lay content-$Server artifact $Artifact of run $Run ($name, build $($at + 1) of $($list.Count), newest first)." }
exit 0
