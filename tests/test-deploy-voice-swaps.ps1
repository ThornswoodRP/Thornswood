<#
  test-deploy-voice-swaps.ps1

  The voice swap cases of test-deploy-swaps.ps1, on a clock of their own.
  That one covers the site and the dirty inputs. These took 111 s on
  GitHub's Windows runner (29 Dec 2026), so they need no longer clock than
  every harness has. A named one of 600 s kept them from starting at all in
  a share that had 384 s left.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-deploy-swaps.ps1') -Part Voice
exit $LASTEXITCODE
