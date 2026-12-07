<#
.SYNOPSIS
  The skymp fork's own check that a fork pull request says, for each
  Thornswood issue it names, whether it finishes it (#8339).

.DESCRIPTION
  The fork's .github/workflows/thornswood-pr-body.yml runs this from
  Thornswood main, never from the pull request, beside the Release note
  check. A fork change reaches people only through Thornswood's engine pin,
  and the pin names every issue the fork pull requests name with "Refs #N".
  Refs alone moves nothing on the issue (done-on-merge.yml, #8144), so each
  issue the fork pull request names gets one of these in its body:

      Test task for Thornswood #N: <title>            (and its steps under it)
      No test task for Thornswood #N: nobody would notice this fix.
      More to come on Thornswood #N: <what is left>

  The pin carries the line over (Get-EnginePinNotes), and for "No test task"
  the merge writes the Fixed by line the main release closes the issue with.
  Until #8339 a fork pull request could not say the second, and #6255 sat
  open on Main with its fix shipped. Read-EnginePinBody in EnginePin.ps1
  reads the body, the one copy of the rules the pin reads it by.

  Exit 0: every issue named is said. 1: one or more is not, each named.

.EXAMPLE
  pwsh scripts/release/Check-ForkPrBody.ps1 -BodyFile body.md -Title "A fix (Thornswood #6255)"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BodyFile,
    [string]$Title = ''
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'EnginePin.ps1')
$body = [IO.File]::ReadAllText($BodyFile)
$read = Read-EnginePinBody $Title $body
if (-not $read.Issues.Count) {
    Write-Host 'PASS  the pull request names no Thornswood issue, so there is nothing to say of one'
    exit 0
}
foreach ($i in $read.Issues) {
    $p = @($read.Problems | Where-Object { $_ -match ('^Thornswood #{0}\b' -f $i) })
    if ($p.Count) {
        Write-Host ('FAIL  Thornswood #{0}' -f $i)
        foreach ($l in $p) {
            Write-Host ('        ' + $l)
            if ($env:GITHUB_ACTIONS -eq 'true') { Write-Host ('::error title=Thornswood #{0}::{1}' -f $i, $l) }
        }
    } else {
        Write-Host ('PASS  Thornswood #{0}' -f $i)
    }
}
$bad = @($read.Issues | Where-Object { $n = $_; @($read.Problems | Where-Object { $_ -match ('^Thornswood #{0}\b' -f $n) }).Count }).Count
if ($read.Problems.Count) {
    Write-Host ''
    Write-Host ('{0} of {1} Thornswood issue(s) the pull request names break a rule. Edit the pull request body; this check runs again on the edit. The fork''s pull request template has the three lines.' -f $bad, $read.Issues.Count)
    exit 1
}
exit 0
