<#
  test-2914-nexus-revisions.ps1

      pwsh -NoProfile -File .\tests\test-2914-nexus-revisions.ps1

  The revisions part of test-2914-nexus-scripts.ps1 (#10196), which says what
  it holds: New-NexusRevision.ps1 and nexus-collection.js moving, adding,
  answering and taking out mods, what each mod's page allows, the draft and
  its publish, and Read-NexusFile.ps1, all against the stand-in Nexus
  (tests\fixtures\nexus-standin.js) and never the real one. A harness of its
  own, so it runs beside the other two parts.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'test-2914-nexus-scripts.ps1') -Part revisions
exit $LASTEXITCODE
