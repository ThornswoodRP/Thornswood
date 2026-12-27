<#
  Install-Eslint.ps1

      pwsh -NoProfile -File scripts/dev/Install-Eslint.ps1 -Dir <folder>

  Puts eslint 9.39.5 in a folder on a CI runner, unless it runs from there already.

  WHY. Every share of the gate downloaded eslint and the 85 packages under it
  from npm on every run, for the one harness that needs it
  (tests\test-eslint-amp-path.ps1). On 21 Dec 2026 npm did not hand it over to
  one of a pull request's nine shares, and that turned the pull request red
  before a harness ran (#9855). The install ran with --silent, which hides
  npm's errors too, so the log did not say why.

  So main keeps a copy. .github\workflows\dotnet-cache.yml runs this on main
  and saves the folder in main's Actions cache, and
  .github\actions\harness-tools restores it before
  scripts\dev\Install-HarnessTools.ps1 runs this again. The copy it restored
  runs, so nothing is downloaded. The cache's key is this file's own hash, so
  a new version here is a new copy. Until main has kept that one, and wherever
  the cache has none, this downloads it as before.

  It runs when eslint starts from there and says the version below, which
  loads most of the packages under it. A cache is restored as one archive or
  not at all, and npm's exit code says whether it put every package there.

  Prints npm's own error and exits 1 when npm does not hand it over.
#>
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$Dir)
$ErrorActionPreference = 'Stop'

# scripts\dev\Lint.ps1 pins the same one (tests\test-9855-eslint-copy.ps1).
$EslintVersion = '9.39.5'
$program = Join-Path $Dir 'node_modules/eslint/bin/eslint.js'

function Test-Runs {
    if (-not (Test-Path -LiteralPath $program -PathType Leaf)) { return $false }
    $said = (& node $program --version 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $said -ceq "v$EslintVersion") { return $true }
    Write-Host "the eslint in $Dir does not run as eslint ${EslintVersion}. It said: $said"
    return $false
}

if (Test-Runs) { Write-Host "eslint $EslintVersion was in $Dir already, so nothing is downloaded"; exit 0 }

Write-Host "downloading eslint $EslintVersion from npm into $Dir"
& npm install --prefix $Dir --no-save --no-audit --no-fund --loglevel error "eslint@$EslintVersion"
if ($LASTEXITCODE -ne 0) {
    Write-Host "::error::npm did not install eslint $EslintVersion (exit $LASTEXITCODE); its own error is in the lines above"
    exit 1
}
if (-not (Test-Runs)) {
    Write-Host "::error::npm installed eslint $EslintVersion into $Dir and it does not start there; the lines above say what it said"
    exit 1
}
