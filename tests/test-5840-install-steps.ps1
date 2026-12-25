<#
  test-5840-install-steps.ps1

      pwsh -NoProfile -File .\tests\test-5840-install-steps.ps1

  Issue #5840. tests\test-4824-install.py builds the install's compiled
  steps (launcher\app\InstallSteps.cs and the files beside it), runs them
  against stand-in folders and holds the install window to its rules. The
  gate and the nightly take only test-*.js and test-*.ps1, and build-pr.yml
  names no step for it, so it ran nowhere: on main a change to the install
  could break every rule it holds and stay green, and it had already gone
  red twice unseen (the Steam copy it built held a Thornswood.esp setup no
  longer replaces, and the install's closing lines grew after its steps).

  This puts it on the gate as it is: it runs the Python harness with the
  Python the runner has, prints what it prints, and passes only when it says
  "0 failed" and ends 0. With no Python it fails, since the gate's runners
  all have one and a gate that skipped it would be the silence #5840 is about.

  Writes only what test-4824-install.py writes, under a temp folder it removes.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$py = $null
foreach ($c in 'python3', 'python') { if (Get-Command $c -ErrorAction SilentlyContinue) { $py = $c; break } }
$harness = Join-Path $Here 'tests\test-4824-install.py'
Yes 'tests\test-4824-install.py is in the repository' (Test-Path -LiteralPath $harness)
Yes 'this runner has Python to run it with' ($null -ne $py)
if ($py -and (Test-Path -LiteralPath $harness)) {
    $was = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $out = @(& $py $harness 2>&1 | ForEach-Object { [string]$_ }) } finally { $ErrorActionPreference = $was }
    $code = $LASTEXITCODE
    foreach ($l in $out) { Write-Host "      $l" }
    $last = @($out | Where-Object { $_ -match '^\d+ passed, \d+ failed$' } | Select-Object -Last 1)
    Yes ('test-4824-install.py passes on this runner (' + $(if ($last.Count) { $last[0] } else { 'it printed no count' }) + ', exit ' + $code + ')') `
        ($code -eq 0 -and $last.Count -eq 1 -and $last[0] -match ' 0 failed$')
    Yes '  and none of its install checks were skipped for want of the .NET SDK' (-not ($out | Where-Object { $_ -match '^SKIP' }))
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
