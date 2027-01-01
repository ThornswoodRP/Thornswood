<#
  RUNS ALONE: these trials and test-6242-gate-turns.ps1 use the same
  Windows pipe names. Each starts and stops its own broker.

  #11242. Keep the trials together. They share the replies to the
  release requests and the list of merges still in the queue.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot '../../tests/test-6242-gate-turns.ps1') -Part Trials
exit $LASTEXITCODE
