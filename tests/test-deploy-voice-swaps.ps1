<#
  test-deploy-voice-swaps.ps1

  NIGHTLY CLOCK: 600 seconds. The voice swap cases use their own
  time budget. test-deploy-swaps.ps1 covers the site and dirty inputs.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-deploy-swaps.ps1') -Part Voice
exit $LASTEXITCODE
