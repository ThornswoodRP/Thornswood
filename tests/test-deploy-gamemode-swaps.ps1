<#
  test-deploy-gamemode-swaps.ps1

  NIGHTLY CLOCK: 600 seconds. The game swap cases use their own
  time budget. test-deploy-swaps.ps1 covers the site, voice and dirty inputs.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-deploy-swaps.ps1') -Part Game
exit $LASTEXITCODE
