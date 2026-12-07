<#
  test-deploy-bot-swaps.ps1

  NIGHTLY CLOCK: 600 seconds. The bot swap cases use their own
  time budget. test-deploy-swaps.ps1 covers the site, voice and dirty inputs.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-deploy-swaps.ps1') -Part Bot
exit $LASTEXITCODE
