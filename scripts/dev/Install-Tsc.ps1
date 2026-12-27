<#
  Install-Tsc.ps1

      pwsh -NoProfile -File scripts/dev/Install-Tsc.ps1 -Dir <folder>

  Puts typescript 7.0.2 in a folder on a CI runner, unless it runs from there
  already, for scripts\dev\Check-GamemodeTypes.js and
  tests\test-5346-gamemode-types.js (#5346), which refuse any other version.
  scripts\dev\Install-HarnessTools.ps1 runs it.

  WHY. Every share of the gate downloaded it from npm on every run, nine
  shares a pull request build and nine a merge queue build (22 Dec 2026). So
  main keeps a copy, as it keeps eslint's (Install-Eslint.ps1, #9855):
  .github\workflows\dotnet-cache.yml runs .github\actions\harness-tools on
  main and saves this folder in main's Actions cache, and the action
  restores it before this runs again. The copy it restored runs, so nothing
  is downloaded. The cache's key is this file's own hash, so a new version
  here is a new copy. Until main has kept that one, and wherever the cache
  has none, this downloads it as before.

  It runs when tsc starts from there and says the version below, as
  Check-GamemodeTypes.js asks it. A cache is restored as one archive or not
  at all, and npm's exit code says whether it put every package there.

  Prints npm's own error and exits 1 when npm does not hand it over.
#>
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$Dir)
$ErrorActionPreference = 'Stop'

# scripts\dev\Check-GamemodeTypes.js pins the same one (TYPESCRIPT there).
$TscVersion = '7.0.2'
$program = Join-Path $Dir 'node_modules/typescript/bin/tsc'

function Test-Runs {
    if (-not (Test-Path -LiteralPath $program -PathType Leaf)) { return $false }
    $said = (& node $program --version 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $said -ceq "Version $TscVersion") { return $true }
    Write-Host "the typescript in $Dir does not run as typescript ${TscVersion}. It said: $said"
    return $false
}

if (Test-Runs) { Write-Host "typescript $TscVersion was in $Dir already, so nothing is downloaded"; exit 0 }

Write-Host "downloading typescript $TscVersion from npm into $Dir"
& npm install --prefix $Dir --no-save --no-audit --no-fund --loglevel error "typescript@$TscVersion"
if ($LASTEXITCODE -ne 0) {
    Write-Host "::error::npm did not install typescript $TscVersion (exit $LASTEXITCODE), so the gamemode type check has no compiler; npm's own error is in the lines above"
    exit 1
}
if (-not (Test-Runs)) {
    Write-Host "::error::npm installed typescript $TscVersion into $Dir and it does not start there; the lines above say what it said"
    exit 1
}
exit 0
