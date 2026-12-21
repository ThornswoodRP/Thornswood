<#
  test-8283-newest-content-name.ps1

      pwsh -NoProfile -File .\tests\test-8283-newest-content-name.ps1

  Issue #8283. Every check that reads the content tables found the newest
  build a merge release kept by listing the artifacts named content-dev in
  the middle of the check. On 26 Nov 2026 (#7115) and 7 Dec 2026 (run
  47760607926) that one list was answered HTTP 502 and the merge queue
  dropped the pull request. The merge release now names the build it kept in
  the repository variable CONTENT_DEV_NEWEST, which a job receives with its
  own start, so no check has to list the builds.

  This holds:
    1. Set-NewestContent.ps1 writes {"artifact":<id>,"run":<id>} when there
       is no variable, and over an older run's;
    2. it keeps a newer run's, or the same run's, and says KEPT, so a
       release that finishes late never puts an older build back;
    3. it refuses an id that is not a number, writing nothing;
    4. merge-release.yml's release job hands on the id of the build it kept
       (upload-artifact's artifact-id), and its name-content job runs
       Set-NewestContent.ps1 with it and the run's id, after the release,
       with the pin robot's token from engine-pin and no other token;
    5. records/github-apps.json gives the pin robot Variables write, with
       its reason, and records/github-settings.json names the variable.
  Runs the script with -VariableFile (no GitHub) and reads the files.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Script = Join-Path $Repo 'scripts/release/Set-NewestContent.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('test-8283-' + [Guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $work | Out-Null
function Run-Name([string]$File, [string]$Artifact, [string]$Run) {
    $out = & pwsh -NoProfile -File $Script -Server dev -Artifact $Artifact -Run $Run -VariableFile $File 2>&1
    return @{ Code = $LASTEXITCODE; Text = ($out | ForEach-Object { [string]$_ }) -join "`n" }
}

try {
    # 1. No variable: written. An older run's: written over.
    $f = Join-Path $work 'var1'
    $r = Run-Name $f '16691380597' '49142407676'
    Yes "1. with no variable it exits 0 and says NAMED ($($r.Code))" ($r.Code -eq 0 -and $r.Text -match 'NAMED: CONTENT_DEV_NEWEST is ')
    Yes '1. and writes {"artifact":<id>,"run":<id>}' ((Test-Path -LiteralPath $f) -and [IO.File]::ReadAllText($f) -ceq '{"artifact":16691380597,"run":49142407676}')
    $r = Run-Name $f '16700000000' '49150000000'
    Yes '1. a newer run writes over an older run''s' ($r.Code -eq 0 -and [IO.File]::ReadAllText($f) -ceq '{"artifact":16700000000,"run":49150000000}')

    # 2. A newer or the same run's is kept.
    $r = Run-Name $f '16691380597' '49142407676'
    Yes "2. an older run keeps the newer run's name and says KEPT ($($r.Code))" ($r.Code -eq 0 -and $r.Text -match 'KEPT: CONTENT_DEV_NEWEST names run 49150000000' -and [IO.File]::ReadAllText($f) -ceq '{"artifact":16700000000,"run":49150000000}')
    $r = Run-Name $f '16700000000' '49150000000'
    Yes '2. the same run says KEPT and writes nothing new' ($r.Code -eq 0 -and $r.Text -match 'KEPT' -and [IO.File]::ReadAllText($f) -ceq '{"artifact":16700000000,"run":49150000000}')

    # 3. Not a number: refused, nothing written.
    $g = Join-Path $work 'var3'
    $r = Run-Name $g '12ab' '49150000000'
    Yes "3. an artifact id that is not a number stops ($($r.Code))" ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Artifact 12ab is not an artifact id' -and -not (Test-Path -LiteralPath $g))
    $r = Run-Name $g '16700000000' '0'
    Yes "3. a run id of 0 stops ($($r.Code))" ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Run 0 is not a run id' -and -not (Test-Path -LiteralPath $g))
} finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }

# 4. The merge release names what it kept.
function Job([string]$wf, [string]$id) {
    $at = $wf.IndexOf("`n  ${id}:`n")
    if ($at -lt 0) { return '' }
    $body = $wf.Substring($at + 1)
    $end = [regex]::Match($body.Substring(3), '\n  [a-z][a-z-]*:\n')
    if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
    return $body
}
function Code([string]$t) { return (($t -split "`n") | Where-Object { $_ -notmatch '^\s*#' }) -join "`n" }
$wf = ([IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/merge-release.yml')) -replace "`r`n", "`n")
$rel = Code (Job $wf 'release')
$nam = Code (Job $wf 'name-content')
Yes '4. the release job keeps the build with id kept' ($rel -match '(?s)- name: Keep what was taken\n        id: kept\n        uses: actions/upload-artifact@[0-9a-f]{40}.*?name: content-dev\n')
Yes '4. and hands its artifact-id on as the output content' ($rel -match '(?m)^      content: \$\{\{ steps\.kept\.outputs\.artifact-id \}\}$')
Yes '4. name-content runs after the release, on main, when it kept a build' ($nam -match '(?m)^    needs: release$' -and $nam -match "(?m)^    if: .*github\.ref == 'refs/heads/main'.*needs\.release\.outputs\.content != ''")
Yes '4. with the pin robot''s token from engine-pin' ($nam -match '(?m)^    environment: engine-pin$' -and $nam -match '(?s)uses: actions/create-github-app-token@[0-9a-f]{40} # v\S+\n        with:\n          client-id: \$\{\{ vars\.PIN_APP_CLIENT_ID \}\}\n          private-key: \$\{\{ secrets\.PIN_APP_KEY \}\}\n')
Yes '4. and runs Set-NewestContent.ps1 with the kept id and this run''s id' ($nam -match '(?s)GH_TOKEN: \$\{\{ steps\.app\.outputs\.token \}\}\n          KEPT: \$\{\{ needs\.release\.outputs\.content \}\}\n        run: \|\n          \./scripts/release/Set-NewestContent\.ps1 -Server dev -Artifact \$env:KEPT -Run \$env:GITHUB_RUN_ID\n')
Yes '4. its own token reads contents only and it holds no other token' ($nam -match '(?m)^    permissions:\n      contents: read\n    steps:' -and $nam -notmatch 'github\.token' -and $nam -notmatch 'secrets\.GITHUB_TOKEN')

# 5. The records.
$apps = [IO.File]::ReadAllText((Join-Path $Repo 'records/github-apps.json')) | ConvertFrom-Json -AsHashtable
$pin = @($apps.apps | Where-Object { $_.slug -ceq 'thornswood-pin-robot' })[0]
Yes '5. the pin robot holds Variables write, with its reason' ($pin.permissions.actions_variables -ceq 'write' -and [string]$pin.why.actions_variables -match 'CONTENT_DEV_NEWEST')
$set = [IO.File]::ReadAllText((Join-Path $Repo 'records/github-settings.json')) | ConvertFrom-Json -AsHashtable
Yes '5. records/github-settings.json names CONTENT_DEV_NEWEST' (@($set.variables) -ccontains 'CONTENT_DEV_NEWEST')

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
