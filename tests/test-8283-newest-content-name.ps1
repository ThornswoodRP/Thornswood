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

  The variable names the 50 newest builds, each with its run's commit, so a
  check can take the newest its checkout's history holds with git alone.

  This holds:
    1. Set-NewestContent.ps1 writes [{"artifact":<id>,"run":<id>,
       "commit":"<sha>"}] when there is no variable, and puts a newer run's
       build first;
    2. a release that finishes late goes in its place by run id, never
       first; the same run again says KEPT and writes nothing; a list of 50
       newer builds keeps them;
    3. it keeps at most 50, drops an entry it cannot read and writes over
       a value that is no list, saying each;
    4. it refuses an id that is not a number and a commit that is not a
       full sha, writing nothing;
    5. merge-release.yml's release job hands on the id of the build it kept
       (upload-artifact's artifact-id), and its name-content job runs
       Set-NewestContent.ps1 with it, the run's id and the merge the box
       built (the content job's, never the run's own commit), after the
       release, one run at a time, with the pin robot's token from
       engine-pin and no other token;
    6. records/github-apps.json gives the pin robot Variables write, with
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
function Run-Name([string]$File, [string]$Artifact, [string]$Run, [string]$Commit = ('ab' * 20)) {
    $out = & pwsh -NoProfile -File $Script -Server dev -Artifact $Artifact -Run $Run -Commit $Commit -VariableFile $File 2>&1
    return @{ Code = $LASTEXITCODE; Text = ($out | ForEach-Object { [string]$_ }) -join "`n" }
}
function Runs([string]$File) { return @((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($File)) -NoEnumerate) | ForEach-Object { [long]$_.run }) -join ',' }
$c1 = '1111111111111111111111111111111111111111'
$c2 = '2222222222222222222222222222222222222222'
$c3 = '3333333333333333333333333333333333333333'

try {
    # 1. No variable: written. A newer run: first.
    $f = Join-Path $work 'var1'
    $r = Run-Name $f '16691380597' '49142407676' $c1
    Yes "1. with no variable it exits 0 and says NAMED ($($r.Code))" ($r.Code -eq 0 -and $r.Text -match 'NAMED: CONTENT_DEV_NEWEST names content-dev artifact 16691380597 of run 49142407676 \(1111111111\) as build 1 of 1')
    Yes '1. and writes [{"artifact":<id>,"run":<id>,"commit":"<sha>"}]' ((Test-Path -LiteralPath $f) -and [IO.File]::ReadAllText($f) -ceq ('[{"artifact":16691380597,"run":49142407676,"commit":"' + $c1 + '"}]'))
    $r = Run-Name $f '16700000000' '49150000000' $c3
    Yes '1. a newer run''s build goes first, the older one kept after it' ($r.Code -eq 0 -and [IO.File]::ReadAllText($f) -ceq ('[{"artifact":16700000000,"run":49150000000,"commit":"' + $c3 + '"},{"artifact":16691380597,"run":49142407676,"commit":"' + $c1 + '"}]'))

    # 2. Late, the same, and older than all 50.
    $r = Run-Name $f '16695000000' '49145000000' $c2
    Yes "2. a release that finishes late goes in its place, not first ($($r.Code))" ($r.Code -eq 0 -and $r.Text -match 'as build 2 of 3' -and (Runs $f) -ceq '49150000000,49145000000,49142407676')
    $before = [IO.File]::ReadAllText($f)
    $r = Run-Name $f '16695000000' '49145000000' $c2
    Yes '2. the same run again says KEPT and writes nothing' ($r.Code -eq 0 -and $r.Text -match 'KEPT: CONTENT_DEV_NEWEST already names run 49145000000' -and [IO.File]::ReadAllText($f) -ceq $before)
    $full = Join-Path $work 'var-full'
    $fifty = @(1..50 | ForEach-Object { [ordered]@{ artifact = 17000000000 + $_; run = 50000000000 + $_; commit = $c3 } })
    [IO.File]::WriteAllText($full, (ConvertTo-Json -InputObject $fifty -Compress -Depth 3))
    $before = [IO.File]::ReadAllText($full)
    $r = Run-Name $full '16695000000' '49145000000' $c2
    Yes '2. a run older than 50 named builds says KEPT and writes nothing' ($r.Code -eq 0 -and $r.Text -match 'KEPT: CONTENT_DEV_NEWEST names 50 builds of runs newer than 49145000000' -and [IO.File]::ReadAllText($full) -ceq $before)

    # 3. At most 50; unreadable entries and values.
    $r = Run-Name $full '18000000000' '51000000000' $c2
    Yes "3. a newer run over 50 keeps 50, its own first and the oldest gone ($($r.Code))" ($r.Code -eq 0 -and @((Runs $full) -split ',').Count -eq 50 -and (Runs $full).StartsWith('51000000000,50000000050,') -and (Runs $full) -notmatch '50000000001')
    $bad = Join-Path $work 'var-bad'
    [IO.File]::WriteAllText($bad, ('[{"artifact":16691380597,"run":49142407676,"commit":"' + $c1 + '"},{"artifact":"x","run":5}]'))
    $r = Run-Name $bad '16700000000' '49150000000' $c3
    Yes '3. an entry it cannot read is dropped and said' ($r.Code -eq 0 -and $r.Text -match 'Dropped an entry of CONTENT_DEV_NEWEST' -and (Runs $bad) -ceq '49150000000,49142407676')
    $old = Join-Path $work 'var-old'
    [IO.File]::WriteAllText($old, '{"artifact":16691380597,"run":49142407676}')
    $r = Run-Name $old '16700000000' '49150000000' $c3
    Yes '3. a value that is no list is written over and said' ($r.Code -eq 0 -and $r.Text -match 'REPLACED: CONTENT_DEV_NEWEST held no list of builds' -and (Runs $old) -ceq '49150000000')

    # 4. Not a number, not a sha: refused, nothing written.
    $g = Join-Path $work 'var4'
    $r = Run-Name $g '12ab' '49150000000'
    Yes "4. an artifact id that is not a number stops ($($r.Code))" ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Artifact 12ab is not an artifact id' -and -not (Test-Path -LiteralPath $g))
    $r = Run-Name $g '16700000000' '0'
    Yes "4. a run id of 0 stops ($($r.Code))" ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Run 0 is not a run id' -and -not (Test-Path -LiteralPath $g))
    $r = Run-Name $g '16700000000' '49150000000' 'abc1234'
    Yes "4. a short commit stops ($($r.Code))" ($r.Code -eq 1 -and $r.Text -match 'STOP\. -Commit abc1234 is not a commit''s full sha' -and -not (Test-Path -LiteralPath $g))
} finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }

# 5. The merge release names what it kept.
function Job([string]$wf, [string]$id) {
    $at = $wf.IndexOf("`n  ${id}:`n")
    if ($at -lt 0) { return '' }
    $body = $wf.Substring($at + 1)
    $end = [regex]::Match($body.Substring(3), '\n  [a-z][a-z-]*:\n')
    if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
    return $body
}
function Code([string]$t) { return (($t -split "`n") | Where-Object { $_ -notmatch '^\s*#' }) -join "`n" }
. (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
$wf = Get-MergeReleaseText
$rel = Code (Job $wf 'release')
$nam = Code (Job $wf 'name-content')
Yes '5. the release job keeps the build with id kept' ($rel -match '(?s)- name: Keep what was taken\n        id: kept\n        uses: actions/upload-artifact@[0-9a-f]{40}.*?name: content-dev\n')
Yes '5. and hands its artifact-id on as the output content' ($rel -match '(?m)^      content: \$\{\{ steps\.kept\.outputs\.artifact-id \}\}$')
Yes '5. name-content runs after the release, on main, when it kept a build' ($nam -match '(?m)^    needs: \[content, release\]$' -and $nam -match "(?m)^    if: .*github\.ref == 'refs/heads/main'.*needs\.release\.outputs\.content != ''")
Yes '5. with the pin robot''s token from engine-pin' ($nam -match '(?m)^    environment:\r?\n      name: engine-pin\r?\n      deployment: false\r?$' -and $nam -match '(?s)uses: actions/create-github-app-token@[0-9a-f]{40} # v\S+\n        with:\n          client-id: \$\{\{ vars\.PIN_APP_CLIENT_ID \}\}\n          private-key: \$\{\{ secrets\.PIN_APP_KEY \}\}\n')
Yes '5. and runs Set-NewestContent.ps1 with the kept id, this run''s id and the merge the box built, never the run''s own commit' ($nam -match '(?s)GH_TOKEN: \$\{\{ steps\.app\.outputs\.token \}\}\n          KEPT: \$\{\{ needs\.release\.outputs\.content \}\}\n          BUILT: \$\{\{ needs\.content\.outputs\.merge \}\}\n        run: \|\n          \./scripts/release/Set-NewestContent\.ps1 -Server dev -Artifact \$env:KEPT -Run \$env:GITHUB_RUN_ID -Commit \$env:BUILT\n')
Yes '5. one run at a time, never cancelling one that writes' ($nam -match '(?m)^    concurrency:\n      group: name-content\n      cancel-in-progress: false$')
Yes '5. its own token reads contents only and it holds no other token' ($nam -match '(?m)^    permissions:\n      contents: read\n    steps:' -and $nam -notmatch 'github\.token' -and $nam -notmatch 'secrets\.GITHUB_TOKEN')

# 6. The records.
$apps = [IO.File]::ReadAllText((Join-Path $Repo 'records/github-apps.json')) | ConvertFrom-Json -AsHashtable
$pin = @($apps.apps | Where-Object { $_.slug -ceq 'thornswood-pin-robot' })[0]
Yes '6. the pin robot holds Variables write, with its reason' ($pin.permissions.actions_variables -ceq 'write' -and [string]$pin.why.actions_variables -match 'CONTENT_DEV_NEWEST')
$set = [IO.File]::ReadAllText((Join-Path $Repo 'records/github-settings.json')) | ConvertFrom-Json -AsHashtable
Yes '6. records/github-settings.json names CONTENT_DEV_NEWEST' (@($set.variables) -ccontains 'CONTENT_DEV_NEWEST')

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
