<#
  test-9045-nightly-unjudged.ps1

      pwsh -NoProfile -File .\tests\test-9045-nightly-unjudged.ps1

  Issues #9045 and #9761. The nightly's harness shares lay the newest
  content build a merge release kept and ran every content check over it,
  judging each, though that build is of older content inputs whenever the
  box has built nothing of main's newest: on 14 Dec a gamemode table added
  after the build failed a dozen checks, and on 21 Dec CLIMATE_CELLS failed
  about 300, none of them saying anything of main. Main's gate leaves those
  checks out over such a build, and gate-map.yml runs them unjudged
  (Run-Gate.ps1 -Stale, Nightly-Harnesses.ps1 -Unjudged, #8873); the
  nightly took neither.

  This reads .github/workflows/nightly.yml and holds, for its harness job:
    1. the lay step is named (id content), so its same and commit can be read;
    2. a step after the harness tools (which set up Node, for
       Affected-Harnesses.js) and before the run names the content checks the
       build cannot judge with Run-Gate.ps1 -Stale, handed the lay's same and
       commit and the run's token for main's map, and ends with its exit code;
    3. the run hands that list to Nightly-Harnesses.ps1 -Unjudged, so each of
       those still runs and says what it said, and a failure of one is a
       warning, not a failed harness;
    4. the job may read the run's artifacts (actions: read), which -Stale
       needs for main's map.
  Reads the file only.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$w = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/nightly.yml')) -replace "`r`n", "`n"
$at = $w.IndexOf("`n  harnesses:`n")
Yes 'nightly.yml has its harnesses job' ($at -ge 0)
$job = ''
if ($at -ge 0) {
    $job = $w.Substring($at + 1)
    $end = [regex]::Match($job.Substring(3), '\n  [a-z-]+:\n')
    if ($end.Success) { $job = $job.Substring(0, $end.Index + 3) }
}

# 1.
Yes '1. the lay step is named content' ($job -match '(?s)- name: Lay the newest content build\n\s+id: content\n\s+uses: \./\.github/actions/lay-content\n')

# 2.
$tools = $job.IndexOf('uses: ./.github/actions/harness-tools')
$stale = $job.IndexOf('- name: Name the content checks the build cannot judge')
$run = $job.IndexOf('- name: Run the test harnesses')
Yes '2. the stale step comes after the harness tools and before the run' ($tools -ge 0 -and $stale -gt $tools -and $run -gt $stale)
Yes '2. it is handed the lay''s same and commit and the run''s token, runs Run-Gate.ps1 -Stale and ends with its exit code' (
    $job -match '(?s)- name: Name the content checks the build cannot judge\n\s+id: stale\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+shell: pwsh\n\s+env:\n\s+CONTENT_SAME: \$\{\{ steps\.content\.outputs\.same \}\}\n\s+CONTENT_COMMIT: \$\{\{ steps\.content\.outputs\.commit \}\}\n\s+GATE_MAP_TOKEN: \$\{\{ github\.token \}\}\n\s+run: \|\n\s+\./scripts/dev/Run-Gate\.ps1 -Stale\n\s+exit \$LASTEXITCODE\n')

# 3.
Yes '3. the run hands the list to Nightly-Harnesses.ps1 -Unjudged' (
    $job -match '(?s)- name: Run the test harnesses\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+shell: pwsh\n\s+env:\n\s+UNJUDGED: \$\{\{ steps\.stale\.outputs\.stale \}\}\n' -and
    $job -match '\.\\scripts\\dev\\Nightly-Harnesses\.ps1 -Shard \$\{\{ matrix\.shard \}\} -Of \$\{\{ strategy\.job-total \}\} -Unjudged "\$env:UNJUDGED" ')
$ng = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/dev/Nightly-Harnesses.ps1'))
Yes '3. Nightly-Harnesses.ps1 takes -Unjudged and does not count a failure of one' ($ng -match '\[string\]\$Unjudged' -and $ng -match 'not judged here')
$rg = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/dev/Run-Gate.ps1'))
Yes '3. Run-Gate.ps1 -Stale names them as stale= for the step''s output' ($rg -match "Set-StepOutput 'stale'")

# 4.
Yes '4. the job reads the run''s artifacts' ($job -match '(?s)permissions:\n\s+contents: read\n(?:\s+#[^\n]*\n)*\s+actions: read\n')

Write-Host ''
Write-Host ('{0} passed, {1} failed' -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
