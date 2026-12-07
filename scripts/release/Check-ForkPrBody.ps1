<#
.SYNOPSIS
  The skymp fork's own check that a fork pull request says, for each open
  Thornswood issue it names, whether it finishes it (#8339).

.DESCRIPTION
  The fork's .github/workflows/thornswood-pr-body.yml runs this from
  Thornswood main, never from the pull request, beside the Release note
  check. A fork change reaches people only through Thornswood's engine pin,
  and the pin names every issue the fork pull requests name with "Refs #N".
  Refs alone moves nothing on the issue (done-on-merge.yml, #8144), so each
  open issue the fork pull request names gets one of these in its body:

      Test task for Thornswood #N: <title>            (and its steps under it)
      No test task for Thornswood #N: nobody would notice this fix.
      More to come on Thornswood #N: <what is left>

  The pin carries the line over (Get-EnginePinNotes), and for "No test task"
  the merge writes the Fixed by line the main release closes the issue with.
  Until #8339 a fork pull request could not say the second, and #6255 sat
  open on Main with its fix shipped. Read-EnginePinBody in EnginePin.ps1
  reads the body, the one copy of the rules the pin reads it by.

  Each issue named with none of the three is read from GitHub with gh, and a
  closed one, or a pull request, is passed over, as bot/pr_tasks.py passes
  them over here: a closed issue has nothing left for the line to do. A read
  that fails stops the check red, so nothing passes unread. -Offline reads
  nothing and asks it of every issue named.

  Exit 0: every open issue named is said, once. 1: not, each named.

.EXAMPLE
  pwsh scripts/release/Check-ForkPrBody.ps1 -BodyFile body.md -Title "A fix (Thornswood #6255)"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BodyFile,
    [string]$Title = '',
    [switch]$Offline,
    [string]$Gh = 'gh'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'EnginePin.ps1')
$read = Read-EnginePinBody $Title ([IO.File]::ReadAllText($BodyFile))
if (-not $read.Issues.Count) {
    Write-Host 'PASS  the pull request names no Thornswood issue, so there is nothing to say of one'
    exit 0
}
$bad = 0
foreach ($i in $read.Issues) {
    $p = @($read.Problems | Where-Object { $_.Issue -eq $i })
    if (@($p | Where-Object { $_.Kind -eq 'unsaid' }).Count -and -not $Offline) {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $out = @(& $Gh api ("repos/{0}/issues/{1}" -f $EnginePinThornswood, $i) 2>&1 | ForEach-Object { [string]$_ }); $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
        if ($code -ne 0) {
            Write-Host ('FAIL  Thornswood #{0} could not be read from GitHub, so the check did not finish: {1}' -f $i, (($out | Select-Object -Last 2) -join ' '))
            exit 1
        }
        $is = ($out -join "`n") | ConvertFrom-Json
        if ($is.PSObject.Properties['pull_request'] -or [string]$is.state -ne 'open') {
            Write-Host ('PASS  Thornswood #{0}, which is no open issue, so nothing need be said of it' -f $i)
            continue
        }
    }
    if ($p.Count) {
        $bad++
        Write-Host ('FAIL  Thornswood #{0}' -f $i)
        foreach ($l in $p) {
            Write-Host ('        ' + $l.Text)
            if ($env:GITHUB_ACTIONS -eq 'true') { Write-Host ('::error title=Thornswood #{0}::{1}' -f $i, $l.Text) }
        }
    } else {
        Write-Host ('PASS  Thornswood #{0}' -f $i)
    }
}
if ($bad) {
    Write-Host ''
    Write-Host ('{0} of {1} Thornswood issue(s) the pull request names break a rule. Edit the pull request body; this check runs again on the edit. The fork''s pull request template has the three lines.' -f $bad, $read.Issues.Count)
    exit 1
}
exit 0
