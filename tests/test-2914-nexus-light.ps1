<#
  test-2914-nexus-light.ps1

      pwsh -NoProfile -File .\tests\test-2914-nexus-light.ps1

  The light part of test-2914-nexus-scripts.ps1 (#10196), which says what it
  holds: New-NexusRevision.ps1 and nexus-collection.js giving plugins the
  light flag, -Replicate, -Discard and -RefreshTag, from a revision 3 the
  scripts make and publish first, all against the stand-in Nexus
  (tests\fixtures\nexus-standin.js) and never the real one. A harness of its
  own, so it runs beside the other two parts.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-2914-nexus-scripts.ps1') -Part light
exit $LASTEXITCODE
