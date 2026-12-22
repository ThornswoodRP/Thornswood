<#
.SYNOPSIS
  Says whether the monthly restore rehearsal is due, from the ops repo's rehearsal.yml runs, and fails once the newest failed or is overdue.

.DESCRIPTION
  Issue #1046. Patrick ruled on 18 October 2026 that the hands-on restore
  rehearsal (restore a backup, start it, connect, load a character from the
  backup, delete it) runs monthly. Since Thornswood #5953 (Patrick's answer
  A on q-5953-monthly-rehearsal, 6 Dec 2026) it runs by itself, from the ops
  repository's rehearsal.yml on the first of each month, and its record is
  that workflow's own runs, not a line anybody writes. -Runs names a file
  holding GitHub's answer to

      GET repos/ThornswoodRP/Thornswood-Ops/actions/workflows/rehearsal.yml/runs?branch=main&status=completed

  which the ops repo's nightly check (check.yml) writes with its own token
  and hands to this script. The newest finished run is the record:

    ok        exit 0  it succeeded, and started -Days (35) days ago or less.
    failed    exit 1  it did not succeed: the line names the run. Its output
                      stays on the box; a session sends the same two lines
                      with Box-Run.ps1 to read it.
    overdue   exit 1  it succeeded, but longer ago than that: the schedule
                      did not run it. The nightly fails, so the board's
                      "Nightly checks failed" issue says so until one runs.
    unread    exit 3  the file is not there, is not the runs list, or holds
                      no finished run, or -Runs is not given. No record
                      is not a pass.

  35 days is a month with a few days' slack, so a run on the first of each
  month never shows as overdue. It is a number, -Days.

  It reads one file and writes nothing. -Today stands in for today so
  scripts\tests\test-1046-rehearsal-due.ps1 can run it offline.
#>
param(
  [string]$Runs = '',
  [string]$Today = '',
  [int]$Days = 35
)
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture

function Unread([string]$why) {
  Write-Host ('rehearsal: ' + $why)
  exit 3
}

if ($Days -lt 1) { Unread ("-Days is {0}; it must be 1 or more" -f $Days) }
if ($Today) {
  $day = [datetime]::MinValue
  if (-not [datetime]::TryParseExact($Today, 'yyyy-MM-dd', $inv, [Globalization.DateTimeStyles]::None, [ref]$day)) {
    Unread ("-Today {0} is not a yyyy-MM-dd date" -f $Today)
  }
  $now = $day.Date
} else {
  $now = (Get-Date).Date
}

# A run's start in UTC. ConvertFrom-Json makes an ISO time a [datetime]
# already, so it is taken as one, and read from the text only otherwise.
function Get-RunStart($run) {
  $v = $run.run_started_at
  if ($v -is [datetime]) { return $v.ToUniversalTime() }
  return [datetimeoffset]::Parse([string]$v, $inv).UtcDateTime
}

if (-not $Runs) { Unread "-Runs names no file: give it GitHub's list of rehearsal.yml's runs" }
if (-not (Test-Path -LiteralPath $Runs)) { Unread ("{0} is not there" -f $Runs) }
$answer = $null
try { $answer = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Runs).Path) | ConvertFrom-Json } catch { $answer = $null }
if (-not $answer -or -not $answer.PSObject.Properties['workflow_runs']) { Unread ("{0} is not GitHub's list of workflow runs" -f $Runs) }
$done = @($answer.workflow_runs | Where-Object { $_.status -eq 'completed' -and $_.run_started_at } |
          Sort-Object -Property @{ Expression = { Get-RunStart $_ }; Descending = $true })
if (-not $done.Count) { Unread 'rehearsal.yml has no finished run yet' }
$newest = $done[0]
$at = Get-RunStart $newest
$said = $at.ToString('d MMMM yyyy', $inv)
if ([string]$newest.conclusion -ne 'success') {
  Write-Host ("rehearsal: FAILED, the newest rehearsal run, started {0} UTC, ended {1}: {2}. Send its two lines with Box-Run.ps1 to read what they said, and put the finding on the board." -f $at.ToString('d MMMM yyyy HH:mm', $inv), $newest.conclusion, $newest.html_url)
  exit 1
}
$last = $at.Date
if ($last -gt $now) { Unread ("the newest rehearsal run started {0}, which is after today ({1})" -f $said, $now.ToString('d MMMM yyyy', $inv)) }

$age = [int]($now - $last).TotalDays
$dueSaid = $last.AddDays($Days).ToString('d MMMM yyyy', $inv)
if ($age -le $Days) {
  Write-Host ("rehearsal: ok, last rehearsed {0}, {1} day(s) ago; the next is due by {2} ({3} days)" -f $said, $age, $dueSaid, $Days)
  exit 0
}
Write-Host ("rehearsal: OVERDUE, last rehearsed {0}, {1} day(s) ago, due by {2} ({3} days). rehearsal.yml's schedule did not run it: find why, and start it by hand in the ops repository." -f $said, $age, $dueSaid, $Days)
exit 1
