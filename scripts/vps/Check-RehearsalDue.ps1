<#
.SYNOPSIS
  Says whether the monthly restore rehearsal is due, from the ops repo's own record of its monthly runs, and fails once it is overdue or its last run failed.

.DESCRIPTION
  Issues #1046 and #5953. Patrick ruled on 18 October 2026 that the restore
  rehearsal runs monthly, and on 6 December 2026 that it runs on the live
  box by itself. The ops repository's rehearsal.yml does that: on the 1st of
  each month it sends Start-Backup and then Rehearse-Restore -Which live
  through the gate, and the run ends green only when the rehearsal printed
  REHEARSAL PASSED (Rehearse-OnBox.ps1 exits 0 only then). So the record is
  that workflow's own runs, which nobody writes by hand. Until #5953 it was a
  date in the restore runbook, written by whoever remembered to run the
  rehearsal.

  -Runs is the file the ops repo's nightly check saved from GitHub's list of
  rehearsal.yml's runs on main (the REST API's actions/workflows/rehearsal.yml/runs,
  completed only). It reads the newest run that ran the rehearsal, one
  that ended success, failure or timed_out; a cancelled or skipped run says
  nothing about the backup, so it is passed over.

    ok        exit 0  that run passed and finished -Days (35) days ago or less.
    overdue   exit 1  it failed, or it passed more than -Days days ago, or
                      no run ever ended. The ops nightly fails on it, which
                      the board shows, until a run passes.
    unread    exit 3  the file is not there or is not that list.

  35 days is a month with a few days' slack, so a run on the 1st of each
  month never shows as overdue.

  It reads one file and writes nothing. -Today stands in for the real day so
  scripts\tests\test-1046-rehearsal-due.ps1 can run it offline.
#>
param(
  [string]$Runs = '',
  [string]$Today = '',
  [int]$Days = 35
)
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture

# A time from the list. PowerShell 7's ConvertFrom-Json turns an ISO time
# into a DateTime already; anything else is read as ISO text.
function When($v) {
  if ($v -is [datetime]) { return $v.ToUniversalTime() }
  return [datetime]::Parse([string]$v, $inv, [Globalization.DateTimeStyles]::AdjustToUniversal)
}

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
  $now = [datetime]::UtcNow.Date
}

if (-not $Runs) { Unread '-Runs names no file' }
if (-not (Test-Path -LiteralPath $Runs)) { Unread ("{0} is not there" -f $Runs) }
$list = $null
try { $list = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Runs).Path) | ConvertFrom-Json } catch { $list = $null }
if (-not $list -or -not ($list.PSObject.Properties.Name -contains 'workflow_runs')) { Unread ("{0} is not GitHub's list of a workflow's runs" -f $Runs) }

$ran = @($list.workflow_runs | Where-Object {
    $_.status -eq 'completed' -and $_.head_branch -eq 'main' -and @('success', 'failure', 'timed_out') -contains [string]$_.conclusion
  } | Sort-Object { When $_.created_at } -Descending)
if (-not $ran.Count) {
  Write-Host 'rehearsal: OVERDUE, no rehearsal.yml run on main has ended. It runs on the 1st of each month; start one now from the ops repository''s Actions tab.'
  exit 1
}

$last = $ran[0]
$when = When $last.updated_at
$said = $when.ToString('d MMMM yyyy', $inv)
if ([string]$last.conclusion -ne 'success') {
  Write-Host ("rehearsal: FAILED, the last rehearsal run ended {0} on {1}: {2}. Its log says which step stopped it." -f $last.conclusion, $said, $last.html_url)
  exit 1
}
$age = [int]($now - $when.Date).TotalDays
$dueSaid = $when.Date.AddDays($Days).ToString('d MMMM yyyy', $inv)
if ($age -le $Days) {
  Write-Host ("rehearsal: ok, last passed {0}, {1} day(s) ago ({2}); the next is due by {3} ({4} days)" -f $said, $age, $last.html_url, $dueSaid, $Days)
  exit 0
}
Write-Host ("rehearsal: OVERDUE, last passed {0}, {1} day(s) ago, due by {2} ({3} days). rehearsal.yml has not passed since; its runs on the ops repository's Actions tab say why." -f $said, $age, $dueSaid, $Days)
exit 1
