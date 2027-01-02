<#
  Find-HarnessFailures.ps1

      pwsh scripts/dev/Find-HarnessFailures.ps1 -Harness test-2308-content-before-ship.ps1 -Since 2026-12-14
      pwsh scripts/dev/Find-HarnessFailures.ps1 -Harness launcher/tests/test-2599-whole-swaps.ps1 -Since 2026-12-20
      pwsh scripts/dev/Find-HarnessFailures.ps1 -Harness test-1352-site-answer-limit -Since 2026-12-21 -Workflow build-pr.yml, nightly.yml

  Lists every gate share where one harness failed since a date, run and job,
  with the FAIL lines it printed, without opening a single log (#9755).

  Each gate share says a failed harness in an annotation on its own check
  run: "harness failed (exit n)" and the harness's FAIL lines (FailSaid.ps1,
  #5660), or that it timed out, ran out of the share's time or left
  processes behind (Nightly-Harnesses.ps1). GitHub keeps those on the job,
  and the annotations are a small read where the job's log is too big for a
  Bot to read (Ops #266). Each share's harness report (#5295) is an artifact,
  which nothing gathers and a cloud session cannot download, so before this
  the only way to find every run where a rare failure happened, such as
  test-2308's case a (#5463), was to open each failed share's log.

  For each -Workflow and each UTC day from -Since through today, it reads the
  runs that ended in failure that day, then each run's newest jobs, then the
  annotations of each failed job whose name says it runs harnesses ("Gate
  harnesses", "Test harnesses" or "Bot harnesses"). A day is asked on its
  own because GitHub answers at most 1,000 runs for one search. A run whose
  newer attempt passed is not a failed run, so an earlier attempt's failure
  in it is not found.

  -Harness is the name the harness goes by (Harness-Files.ps1): a file in
  tests\ by its file name, test-gate-list.ps1, and any other by its path
  from the repository, launcher/tests/test-498-msbuild.ps1. The extension
  may be left off.

  Every read goes out through WorkflowRun.ps1's reader, so it spends the
  signed-in account's calls, which every cloud thread shares (#7682). It
  says how many it made. A day has a few hundred failed runs at most, so ask
  only as far back as the question needs.

  Read only. Nothing on GitHub changes.

  Exits:
    0  read; every failure found is printed, and the last line counts them
    1  stopped: a read failed or a parameter was wrong, and the line before
       says why
#>
param(
    [Parameter(Mandatory = $true)][string]$Harness,
    [Parameter(Mandatory = $true)][datetime]$Since,
    [string]$Repo = 'ThornswoodRP/Thornswood',
    [string[]]$Workflow = @('build-pr.yml', 'build.yml')
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

. (Join-Path $PSScriptRoot '..\ops\WorkflowRun.ps1')

function Die([string]$m) { Write-Host "STOP. $m" -ForegroundColor Red; exit 1 }

# The paths an annotation can name the harness by: its path from the
# repository, with forward slashes. A name with no slash is in tests\.
$want = ($Harness.Trim() -replace '\\', '/').TrimStart('.', '/')
if (-not $want -or $want -notmatch '(^|/)test-[^/]+$') { Die "-Harness $Harness names no harness: a harness is a test-*.ps1 or test-*.js file (Harness-Files.ps1)" }
if ($want -notmatch '/') { $want = 'tests/' + $want }
$paths = if ($want -match '\.(ps1|js)$') { @($want) } else { @(($want + '.ps1'), ($want + '.js')) }

$today = (Get-Date -AsUTC).Date
$from = $Since.Date
if ($from -gt $today) { Die "-Since $($Since.ToString('yyyy-MM-dd')) is after today" }

# Times are said in Mountain time on the 12-hour clock.
$mountain = [TimeZoneInfo]::FindSystemTimeZoneById($(if ($IsWindows) { 'Mountain Standard Time' } else { 'America/Denver' }))
function Mountain([string]$utc) {
    $t = [DateTime]::Parse($utc, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal)
    [TimeZoneInfo]::ConvertTimeFromUtc($t, $mountain).ToString('d MMM h:mm tt', [Globalization.CultureInfo]::InvariantCulture) + ' MT'
}

$script:calls = 0
function Get-Read([string]$Path) {
    $script:calls++
    $g = Get-ThornswoodGitHub $Path
    if ($null -eq $g.Body -and $g.Why) { Die $g.Why }
    return $g.Body
}

# Every page of one list: GitHub answers 100 rows a page at most, and a
# shorter page is the last.
function Get-Pages([string]$Path, [string]$Key) {
    $rows = @()
    for ($page = 1; ; $page++) {
        $sep = if ($Path.Contains('?')) { '&' } else { '?' }
        $body = Get-Read ($Path + $sep + 'per_page=100&page=' + $page)
        $got = @(if ($Key) { if ($body -and $body.PSObject.Properties[$Key]) { $body.$Key } } else { $body | Where-Object { $_ } })
        $rows += $got
        if ($got.Count -lt 100) { return $rows }
    }
}

$found = 0; $runsRead = 0; $sharesRead = 0
$sinceSaid = $from.ToString('d MMM yyyy', [Globalization.CultureInfo]::InvariantCulture)
Write-Host ('Failures of {0} in {1} since {2}' -f ($paths -join ' or '), ($Workflow -join ', '), $sinceSaid)
foreach ($wf in $Workflow) {
    for ($day = $from; $day -le $today; $day = $day.AddDays(1)) {
        $d = $day.ToString('yyyy-MM-dd')
        $runs = @(Get-Pages ("repos/$Repo/actions/workflows/$wf/runs?status=failure&created=$d") 'workflow_runs')
        foreach ($run in ($runs | Sort-Object { [string]$_.created_at })) {
            $runsRead++
            $jobs = @(Get-Pages ("repos/$Repo/actions/runs/" + $run.id + '/jobs?filter=latest') 'jobs')
            foreach ($job in $jobs) {
                if ([string]$job.conclusion -ne 'failure' -or [string]$job.name -notmatch '^(Gate|Test|Bot) harnesses') { continue }
                $sharesRead++
                $notes = @(Get-Pages ('repos/' + $Repo + '/check-runs/' + $job.id + '/annotations') '')
                $mine = @($notes | Where-Object { [string]$_.annotation_level -eq 'failure' -and $paths -contains (([string]$_.path) -replace '\\', '/') })
                if (-not $mine.Count) { continue }
                $found++
                $what = [string]$run.event
                if ($run.PSObject.Properties['pull_requests'] -and @($run.pull_requests).Count) { $what += ' of #' + (@($run.pull_requests)[0].number) }
                elseif ($run.PSObject.Properties['head_branch'] -and $run.head_branch) { $what += ' on ' + $run.head_branch }
                Write-Host ''
                Write-Host ('{0}, {1}: run {2}, job {3} ({4})' -f (Mountain ([string]$run.created_at)), $what, $run.id, $job.id, $job.name)
                Write-Host ('  ' + [string]$job.html_url)
                foreach ($n in $mine) {
                    foreach ($line in (([string]$n.message) -split "`r?`n")) { if ($line.Trim()) { Write-Host ('  ' + $line.TrimEnd()) } }
                }
            }
        }
    }
}
Write-Host ''
Write-Host ('{0} failed share(s) of {1}, in {2} failed harness share(s) of {3} failed run(s) read, with {4} reads of GitHub' -f $found, ($paths -join ' or '), $sharesRead, $runsRead, $script:calls)
exit 0
