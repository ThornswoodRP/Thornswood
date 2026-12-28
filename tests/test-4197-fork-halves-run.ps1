<#
  test-4197-fork-halves-run.ps1

      pwsh -NoProfile -File tests/test-4197-fork-halves-run.ps1

  Issue #4197. Harnesses that read THORNSWOOD_FORK_REQUIRED fail rather than
  skip when the fork is required. Any harness reading this environment variable
  must be run by a step that fetches engine/skymp and sets
  THORNSWOOD_FORK_REQUIRED: a nightly step in .github/workflows/nightly.yml,
  or, for a harness that also needs the content build a release takes, a step
  in .github/workflows/merge-release.yml, which runs at every release (#8366).
  A step runs a harness on a line that starts with node (a .js harness) or
  with pwsh and -File (a .ps1 harness, as tests/test-source-offer.ps1 is
  since #6065).
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'dev') 'Harness-Files.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$allHarnesses = Get-Harnesses $Repo
$forkHarnesses = @($allHarnesses | Where-Object {
    $_.Name -ne 'test-4197-fork-halves-run.ps1' -and
    ([IO.File]::ReadAllText($_.File.FullName) -match '\bTHORNSWOOD_FORK_REQUIRED\b')
})

$steps = @(foreach ($workflow in @('nightly.yml', 'merge-release.yml')) {
    [IO.File]::ReadAllText((Join-Path $Repo ".github/workflows/$workflow")) -split '(?m)^\s*- name:'
})
$forkSteps = @($steps | Where-Object { $_ -match '\$env:THORNSWOOD_FORK_REQUIRED\s*=\s*[''"]1[''"]' })

# Whether a step's text runs the harness named: a node line for a .js
# harness, a pwsh line with -File for a .ps1 one.
function Test-StepRuns([string]$step, [string]$name) {
    $file = "(?:[\\/]|\s)$([regex]::Escape($name))(?:\s|$)"
    return ($step -match "(?m)^\s*node\s+.*?$file") -or
        ($step -match "(?m)^\s*pwsh\b.*?\s-File\s+.*?$file")
}
Yes 'a node line runs its harness' (Test-StepRuns "  node scripts\tests\test-a.js`n" 'test-a.js')
Yes 'a pwsh -File line runs its harness' (Test-StepRuns "  pwsh -NoProfile -File tests\test-b.ps1`n" 'test-b.ps1')
Yes 'a line that only names the harness does not' (-not (Test-StepRuns "  # see tests\test-b.ps1`n" 'test-b.ps1'))
Yes 'nor does a harness whose name only starts the same' (-not (Test-StepRuns "  node tests\test-a.js.bak`n" 'test-a.js'))

$unrun = New-Object System.Collections.Generic.List[string]
foreach ($h in $forkHarnesses) {
    $name = [IO.Path]::GetFileName($h.Name)
    $inForkStep = $false
    foreach ($step in $forkSteps) {
        if (Test-StepRuns $step $name) {
            $inForkStep = $true
            break
        }
    }
    if (-not $inForkStep) {
        $unrun.Add($h.Name)
    }
}

foreach ($u in $unrun) {
    Write-Host "      $u reads THORNSWOOD_FORK_REQUIRED but is not run by a fork step in the nightly or the merge release"
}

Yes "every harness that reads THORNSWOOD_FORK_REQUIRED runs in a fork step of the nightly or the merge release ($($unrun.Count) unrun)" ($unrun.Count -eq 0)
Yes "found fork harnesses to check ($($forkHarnesses.Count) found)" ($forkHarnesses.Count -ge 4)

Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
