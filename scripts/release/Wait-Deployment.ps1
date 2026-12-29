<#
  Wait-Deployment.ps1

      pwsh scripts/release/Wait-Deployment.ps1 -Repo ThornswoodRP/Thornswood -Id 7648693742 [-Id ...] [-Minutes 15] [-Tried | -Queued]

  A release counts as shipped only when the box says it is running it. Holds
  each Deployment named to the box deploy agent's status on it, and ends 0
  only when every one is "success" (or "inactive": the agent applied a newer
  Deployment of that environment instead, tools/DeployAgent/Agent.cs).
  "failure" or "error" ends 1 with the agent's own words, and so does a
  Deployment that still has no status from the agent after -Minutes.

  With -Tried, "inactive" ends 1 as well: a Deployment to Trial asks whether a
  Release passed on a copy of dev before it is published (#10109), and one the
  agent passed over for a newer was never tried.

  With -Queued, wait for one merge's content build. A dropped merge ends
  2 so queue-content.yml can pass the agent's reason to the gate and skip
  the draft lookup. GitHub also adds a blank inactive after success when
  another build succeeds. That earlier build still needs its draft (#11034).

  WHY (9 Nov 2026). promote-main.yml made a Deployment to Main and finished
  green, and so did merge-release.yml with its Deployment to Dev, whatever the
  box did next. The agent's agent.json named dev, site and discord and never
  main (#5181 said "Done when ... Install-DeployAgent -Main has run on the
  box", and it had not), so the Main Deployments of build-20261108.5,
  build-1.3.0 and build-1.3.4 sat with no status at all: the live server
  never took them, #news never heard of them, and every run said success.
  The agent marks a Deployment within about a minute of seeing it (dev took
  build-1.3.4 in 79 s), so silence past -Minutes means nobody on the box is
  looking after that environment.

  Read only: it asks GitHub through gh, signed in with GH_TOKEN.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Repo,
    [Parameter(Mandatory = $true)][long[]]$Id,
    [int]$Minutes = 15,
    [int]$EverySeconds = 15,
    [switch]$Tried,
    [switch]$Queued
)

$ErrorActionPreference = 'Stop'
if ($Queued -and ($Tried -or $Id.Count -ne 1)) { throw '-Queued takes one Deployment and cannot be used with -Tried' }

# GitHub lists statuses newest first. Read both in one request for a queued
# build so a change between reads cannot pair unrelated answers.
function Get-DeploymentState([string]$Repo, [long]$Id) {
    $limit = if ($Queued) { 2 } else { 1 }
    try {
        $raw = gh api "repos/$Repo/deployments/$Id/statuses?per_page=$limit" 2>$null
        $body = $raw -join "`n"
        if ($LASTEXITCODE -ne 0 -or $body -notmatch '^\s*\[') { throw 'No status list' }
        $list = @($body | ConvertFrom-Json)
        if ($list.Count -eq 0) { return $null }
        $latest = $list[0]
        if (!$latest.state) { throw 'No state' }
    } catch {
        # The queue passes this on in an artifact. Never copy an API error
        # body, gh's stderr or a JSON parser's excerpt into it.
        Write-Host "::error::deployment ${Id}: could not read the status from GitHub"
        exit 1
    }
    if ($Queued -and $latest.state -eq 'inactive' -and [string]::IsNullOrWhiteSpace($latest.description) -and
        $list.Count -gt 1 -and $list[1].state -in 'success', 'failure', 'error') {
        $latest = $list[1]
    }
    return [pscustomobject]@{ State = [string]$latest.state; Description = [string]$latest.description; By = [string]$latest.creator.login }
}

$until = (Get-Date).AddMinutes($Minutes)
$left = [System.Collections.Generic.List[long]]::new()
foreach ($d in $Id) { $left.Add($d) }
$bad = 0
$finalRead = $false
while ($left.Count -gt 0) {
    foreach ($d in @($left)) {
        $s = Get-DeploymentState $Repo $d
        if ($null -eq $s -or $s.State -in @('queued', 'pending', 'in_progress', 'waiting')) {
            if (!$finalRead) { continue }
            $now = if ($null -eq $s) { 'no status at all' } else { "only ""$($s.State)"" ($($s.Description))" }
            # Not a failure of the Deployment: it did not end in time. The
            # agent takes one at a time, so one behind others waits (#9130).
            $state = if ($null -eq $s) { 'the box had not started it' } else { 'the box had not finished it' }
            Write-Host "::error::deployment ${d} has $now after $Minutes minutes: $state. Either the box deploy agent was still busy with Deployments ahead of it, or it is not looking after its environment (C:\Thornswood-Agent\agent.json), or it is not running. scripts\deploy\Install-DeployAgent.ps1 -Status says what the box sees."
            $bad++
            continue
        }
        [void]$left.Remove($d)
        switch ($s.State) {
            'success'  { Write-Host "deployment ${d}: success by $($s.By): $($s.Description)" }
            { $_ -eq 'inactive' -and $Queued } {
                Write-Host "deployment ${d}: inactive by $($s.By): $($s.Description)"
                exit 2
            }
            { $_ -eq 'inactive' -and $Tried } { $bad++; Write-Host "::error::deployment ${d}: inactive by $($s.By), so it was never tried: $($s.Description)"; break }
            'inactive' { Write-Host "deployment ${d}: inactive by $($s.By), a newer one of its environment was applied instead: $($s.Description)" }
            default    { $bad++; Write-Host "::error::deployment ${d}: $($s.State) by $($s.By): $($s.Description)" }
        }
    }
    if ($left.Count -eq 0 -or $finalRead) { break }
    # Give the existing last read the same status handling as every poll.
    if ((Get-Date) -ge $until) { $finalRead = $true; continue }
    Start-Sleep -Seconds $EverySeconds
}
if ($bad -gt 0) { exit 1 }
exit 0
