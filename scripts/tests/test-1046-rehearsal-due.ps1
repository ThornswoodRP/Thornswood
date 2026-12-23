<#
  test-1046-rehearsal-due.ps1

      pwsh -NoProfile -File .\scripts\tests\test-1046-rehearsal-due.ps1

  THE MONTHLY RESTORE REHEARSAL (issue #1046). Patrick ruled on 18 October
  2026 that the hands-on restore rehearsal runs monthly. Since #5953 the ops
  repository's rehearsal.yml runs it on the first of each month, and
  scripts\vps\Check-RehearsalDue.ps1 -Runs reads that workflow's runs, which
  the ops repository's nightly lists and hands to it.

  It proves, on made-up answers of GitHub's runs list for rehearsal.yml,
  with -Today:
    1. The newest finished run that succeeded is the last rehearsal: 35 days
       after its start is ok and 36 is overdue (exit 1), saying the schedule
       did not run it; -Days moves that line.
    2. A newest finished run that failed or was cancelled is exit 1 naming
       it, even with an older pass; runs still going are not read.
    3. Unread (exit 3), never ok: no finished run, a file that is not the
       list, a missing file, no -Runs at all, a run that starts after today,
       a bad -Today and -Days 0.
    4. It reads no hand-written line any more (no -Doc), and scripts\README.md
       lists it.
  The ops repository's tests\test-ops-runbooks.ps1 holds its nightly to it.

  Writes nothing but a scratch folder under the temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
$Check = Join-Path $Repo 'scripts\vps\Check-RehearsalDue.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$shell = (Get-Process -Id $PID).Path
function Run([string[]]$argv) {
    $out = & $shell -NoProfile -ExecutionPolicy Bypass -File $Check @argv 2>&1 | Out-String
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $out }
}

$tokens = $null; $errors = $null
[void][System.Management.Automation.Language.Parser]::ParseFile($Check, [ref]$tokens, [ref]$errors)
Yes 'Check-RehearsalDue.ps1 parses' ($errors.Count -eq 0)
$src = [IO.File]::ReadAllText($Check)
Yes 'its cadence is a number, 35 days by default' ($src -match '\[int\]\$Days = 35')
Yes 'it writes nothing' (-not ($src -match 'WriteAllText|Set-Content|Out-File|Add-Content|Remove-Item|New-Item'))

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-1046due-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Force -Path $work | Out-Null
try {
    function Page([string]$name, [string]$body) {
        $p = Join-Path $work $name
        [IO.File]::WriteAllText($p, $body)
        return $p
    }
    # -Runs (#5953): GitHub's answer for rehearsal.yml's runs.
    function RunsFile([string]$name, [object[]]$runs) {
        return Page $name ((@{ total_count = $runs.Count; workflow_runs = $runs } | ConvertTo-Json -Depth 5))
    }
    function RunAt([string]$at, [string]$status, [string]$conclusion, [int]$id) {
        return [ordered]@{ id = $id; status = $status; conclusion = $conclusion; run_started_at = $at; html_url = "https://github.com/x/y/actions/runs/$id" }
    }
    $passed = RunsFile 'passed.json' @((RunAt '2026-12-01T09:46:02Z' 'completed' 'success' 11), (RunAt '2026-11-01T09:46:00Z' 'completed' 'failure' 10))
    $r = Run @('-Runs', $passed, '-Today', '2026-12-20')
    Yes ('-Runs: the newest finished run passed 19 days ago: ok (exit {0})' -f $r.Code) ($r.Code -eq 0)
    Yes '  dated by that run''s start, the next due 35 days on' ($r.Out -match 'last rehearsed 1 December 2026, 19 day\(s\) ago' -and $r.Out -match 'due by 5 January 2027')
    $r = Run @('-Runs', $passed, '-Today', '2027-01-06')
    Yes ('  36 days after it: overdue (exit {0}), saying to find why the schedule did not run it' -f $r.Code) ($r.Code -eq 1 -and $r.Out -match 'OVERDUE' -and $r.Out -match 'schedule did not run it')
    $r = Run @('-Runs', $passed, '-Today', '2027-01-05')
    Yes ('  35 days after it: still ok (exit {0})' -f $r.Code) ($r.Code -eq 0)
    $r = Run @('-Runs', $passed, '-Today', '2026-12-31', '-Days', '30')
    Yes ('  -Days 30 moves the line: 30 days is ok (exit {0})' -f $r.Code) ($r.Code -eq 0)
    $r = Run @('-Runs', $passed, '-Today', '2027-01-01', '-Days', '30')
    Yes ('  and 31 days is overdue (exit {0})' -f $r.Code) ($r.Code -eq 1)

    $failed = RunsFile 'failed.json' @((RunAt '2026-12-01T09:46:02Z' 'completed' 'failure' 21), (RunAt '2026-11-01T09:46:00Z' 'completed' 'success' 20))
    $r = Run @('-Runs', $failed, '-Today', '2026-12-02')
    Yes ('-Runs: the newest finished run failed, an older one passed: FAILED (exit {0}), naming the run' -f $r.Code) ($r.Code -eq 1 -and $r.Out -match 'FAILED' -and $r.Out -match 'ended failure' -and $r.Out -match 'runs/21')
    $r = Run @('-Runs', (RunsFile 'cancelled.json' @((RunAt '2026-12-01T09:46:02Z' 'completed' 'cancelled' 31))), '-Today', '2026-12-02')
    Yes ('  a cancelled one too (exit {0})' -f $r.Code) ($r.Code -eq 1 -and $r.Out -match 'ended cancelled')

    $going = RunsFile 'going.json' @((RunAt '2026-12-01T09:46:02Z' 'in_progress' '' 41), (RunAt '2026-11-01T09:46:00Z' 'completed' 'success' 40))
    $r = Run @('-Runs', $going, '-Today', '2026-12-01')
    Yes ('-Runs: a run still going is not read; the finished one before it is (exit {0})' -f $r.Code) ($r.Code -eq 0 -and $r.Out -match 'last rehearsed 1 November 2026')

    $r = Run @('-Runs', (RunsFile 'none.json' @()), '-Today', '2026-12-01')
    Yes ('-Runs: no finished run: unread (exit {0})' -f $r.Code) ($r.Code -eq 3 -and $r.Out -match 'no finished run')
    $r = Run @('-Runs', (Page 'notlist.json' '{"message":"Not Found"}'), '-Today', '2026-12-01')
    Yes ('-Runs: an answer that is not the runs list: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
    $r = Run @('-Runs', (Join-Path $work 'gone.json'), '-Today', '2026-12-01')
    Yes ('-Runs: a file that is not there: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
    $r = Run @('-Today', '2026-12-01')
    Yes ('no -Runs at all: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
    $r = Run @('-Runs', $passed, '-Today', '2026-11-20')
    Yes ('a newest run that starts after today: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
    $r = Run @('-Runs', $passed, '-Today', '20/12/2026')
    Yes ('a -Today that is not yyyy-MM-dd: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
    $r = Run @('-Runs', $passed, '-Today', '2026-12-20', '-Days', '0')
    Yes ('-Days 0: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -EA SilentlyContinue
}

# The nightly that runs it, and the pages that name it, are in the private
# ops repository; its tests\test-ops-runbooks.ps1 holds them.
Yes 'it reads no hand-written line any more: no -Doc, no Last rehearsed, no RESTORING.md' ($src -notmatch '\$Doc' -and $src -cnotmatch 'Last rehearsed' -and $src -notmatch 'RESTORING\.md')

$readme = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\README.md'))
Yes 'scripts\README.md lists it' ($readme -match '\[vps/Check-RehearsalDue\.ps1\]')

Done
