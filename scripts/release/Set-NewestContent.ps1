<#
  Set-NewestContent.ps1

  Names the newest content build a merge release kept, in the repository
  variable CONTENT_<SERVER>_NEWEST, so a check never has to list the
  builds to find it (#8283).

      pwsh scripts/release/Set-NewestContent.ps1 -Artifact <id> -Run <id>

  WHY. Every job that reads the content tables lays the newest build a merge
  release on main kept, the artifact content-<server> (Get-ContentBuild.ps1,
  NEWEST; .github/actions/lay-content). Until #8283 each such job found it by
  asking GitHub's API for the list of artifacts with that name, a call made
  in the middle of the check. On 26 Nov 2026 (#7115, the merge group for
  #7083) and on 7 Dec 2026 (run 47760607926, the merge group for #8247) that
  one call was answered HTTP 502, the check stopped, and the merge queue
  dropped the pull request. A repository variable reaches a job inside the
  job's own start, with its token and its workflow, so a check that reads
  the build's name from it makes no call that can fail partway through.
  Taking the build from the box instead was measured and not done: every
  check would then wait on the box, whose own target is 99% a month.

  WHAT IT WRITES. {"artifact":<id>,"run":<id>}: the artifact's id and the id
  of the run that kept it, what actions/download-artifact needs. Run ids
  only grow, so it writes only when its run is newer than the one the
  variable names: a release that finishes late never puts an older build
  back over a newer one. Prints NAMED, KEPT (the variable already names this
  run or a newer one) or STOP with GitHub's own words.

  The merge release runs it with the pin robot's token (Variables write,
  records/github-apps.json), right after it keeps the build.

  A test hands -VariableFile: the variable's value is read from that file
  (no file is no variable) and written there, and GitHub is not asked.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [ValidateSet('dev', 'main')][string]$Server = 'dev',
    [Parameter(Mandatory)][string]$Artifact,
    [Parameter(Mandatory)][string]$Run,
    [string]$GitHubRepo = $env:GITHUB_REPOSITORY,
    [string]$VariableFile = ''
)

$ErrorActionPreference = 'Stop'
function Stop-Name([string]$Why) { Write-Host ('::error::' + $Why); Write-Host ('STOP. ' + $Why); exit 1 }

if ($Artifact -cnotmatch '^[1-9][0-9]{0,18}$') { Stop-Name "-Artifact $Artifact is not an artifact id" }
if ($Run -cnotmatch '^[1-9][0-9]{0,18}$') { Stop-Name "-Run $Run is not a run id" }
if (-not $GitHubRepo) { $GitHubRepo = 'ThornswoodRP/Thornswood' }
$name = 'CONTENT_' + $Server.ToUpperInvariant() + '_NEWEST'
$value = [ordered]@{ artifact = [long]$Artifact; run = [long]$Run } | ConvertTo-Json -Compress

# What the variable names now: $null when there is no such variable.
$now = $null
if ($VariableFile) {
    if (Test-Path -LiteralPath $VariableFile -PathType Leaf) { $now = [IO.File]::ReadAllText($VariableFile) }
} else {
    $out = @(gh api "repos/$GitHubRepo/actions/variables/$name" --jq .value 2>&1)
    if ($LASTEXITCODE -eq 0) { $now = ($out | ForEach-Object { [string]$_ }) -join "`n" }
    elseif (($out -join ' ') -notmatch 'HTTP 404') { Stop-Name ("GitHub did not read the variable $name" + ': ' + (($out | ForEach-Object { [string]$_ }) -join ' ')) }
}

if ($null -ne $now) {
    $was = $null
    try { $was = $now | ConvertFrom-Json -AsHashtable } catch { $was = $null }
    $wasRun = if ($was -is [Collections.IDictionary] -and [string]$was.run -cmatch '^[0-9]+$') { [long]$was.run } else { 0 }
    if ($wasRun -ge [long]$Run) {
        Write-Host "KEPT: $name names run $wasRun, which is this run $Run or newer"
        exit 0
    }
}

if ($VariableFile) { [IO.File]::WriteAllText($VariableFile, $value) }
else {
    $out = if ($null -eq $now) { @(gh api --method POST "repos/$GitHubRepo/actions/variables" -f "name=$name" -f "value=$value" 2>&1) }
           else { @(gh api --method PATCH "repos/$GitHubRepo/actions/variables/$name" -f "value=$value" 2>&1) }
    if ($LASTEXITCODE -ne 0) { Stop-Name ("GitHub did not write the variable $name" + ': ' + (($out | ForEach-Object { [string]$_ }) -join ' ')) }
}
Write-Host "NAMED: $name is $value"
if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "The checks lay content-$Server artifact $Artifact of run $Run from now on ($name)." }
exit 0
