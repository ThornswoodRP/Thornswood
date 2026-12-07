<#
  test-1046-rehearsal-due.ps1

      pwsh -NoProfile -File .\scripts\tests\test-1046-rehearsal-due.ps1

  THE MONTHLY RESTORE REHEARSAL (issues #1046, #5953). It runs once a
  month by itself, as the ops repo's rehearsal.yml, and
  scripts\vps\Check-RehearsalDue.ps1 reads that workflow's own runs, as
  GitHub lists them, in the ops repo's nightly check. Until #5953 it read a
  Last rehearsed line somebody wrote by hand after running it.

  It proves:
    1. On made-up run lists, with -Today: a run that passed 35 days ago is
       ok and 36 is overdue (exit 1), naming the due date; a newest run that
       failed or timed out is exit 1 even when an older one passed; a
       cancelled or skipped run, a run still going and a run on another
       branch are passed over; no run at all is overdue; -Days moves the
       line; a missing file, a file that is not the list and a bad -Today
       are unread (exit 3), never ok.
    2. It reads no RESTORING.md and no Last rehearsed line.
    3. scripts\README.md lists it.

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
Yes 'it reads no Last rehearsed line' ($src -notmatch 'RESTORING\.md' -and $src -notmatch '\*\*Last rehearsed')

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-1046due-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Force -Path $work | Out-Null
try {
    $n = 0
    function Run1([string]$conclusion, [string]$at, [string]$status = 'completed', [string]$branch = 'main') {
        $script:n++
        return [ordered]@{ id = $script:n; status = $status; conclusion = $(if ($conclusion) { $conclusion } else { $null }); head_branch = $branch
                           created_at = $at; updated_at = $at; html_url = ('https://example.invalid/runs/' + $script:n) }
    }
    function List([string]$name, $runs) {
        $p = Join-Path $work $name
        [IO.File]::WriteAllText($p, (@{ total_count = @($runs).Count; workflow_runs = @($runs) } | ConvertTo-Json -Depth 5))
        return $p
    }
    $passed = List 'passed.json' @((Run1 'success' '2026-12-01T10:41:00Z'), (Run1 'success' '2026-11-01T10:40:00Z'))

    $r = Run @('-Runs', $passed, '-Today', '2026-12-21')
    Yes ('20 days after a pass: ok (exit {0})' -f $r.Code) ($r.Code -eq 0)
    Yes '  saying how old it is, which run and when the next is due' ($r.Out -match '20 day\(s\) ago' -and $r.Out -match 'runs/1' -and $r.Out -match 'due by 5 January 2027')

    $r = Run @('-Runs', $passed, '-Today', '2027-01-05')
    Yes ('35 days after: still ok (exit {0})' -f $r.Code) ($r.Code -eq 0)

    $r = Run @('-Runs', $passed, '-Today', '2027-01-06')
    Yes ('36 days after: overdue (exit {0})' -f $r.Code) ($r.Code -eq 1)
    Yes '  saying OVERDUE and the due date' ($r.Out -match 'OVERDUE' -and $r.Out -match 'due by 5 January 2027')

    $r = Run @('-Runs', $passed, '-Today', '2026-12-31', '-Days', '28')
    Yes ('-Days 28 moves the line: 30 days is overdue (exit {0})' -f $r.Code) ($r.Code -eq 1)
    $r = Run @('-Runs', $passed, '-Today', '2026-12-29', '-Days', '28')
    Yes ('  and 28 days is ok (exit {0})' -f $r.Code) ($r.Code -eq 0)

    $script:n = 0
    $r = Run @('-Runs', (List 'failed.json' @((Run1 'success' '2026-11-01T10:40:00Z'), (Run1 'failure' '2026-12-01T10:20:00Z'))), '-Today', '2026-12-02')
    Yes ('a newest run that failed: exit 1 though the one before passed ({0})' -f $r.Code) ($r.Code -eq 1)
    Yes '  saying FAILED and which run' ($r.Out -match 'FAILED' -and $r.Out -match 'ended failure' -and $r.Out -match 'runs/2')

    $script:n = 0
    $r = Run @('-Runs', (List 'timeout.json' @((Run1 'timed_out' '2026-12-01T11:40:00Z'), (Run1 'success' '2026-11-01T10:40:00Z'))), '-Today', '2026-12-02')
    Yes ('a newest run that timed out: exit 1 ({0})' -f $r.Code) ($r.Code -eq 1)

    $script:n = 0
    $other = List 'other.json' @((Run1 'cancelled' '2026-12-02T10:00:00Z'), (Run1 'skipped' '2026-12-03T10:00:00Z'), (Run1 '' '2026-12-04T10:00:00Z' 'in_progress'),
                                 (Run1 'failure' '2026-12-05T10:00:00Z' 'completed' 'claude/try'), (Run1 'success' '2026-12-01T10:41:00Z'))
    $r = Run @('-Runs', $other, '-Today', '2026-12-06')
    Yes ('cancelled, skipped, unfinished and other-branch runs are passed over: ok ({0})' -f $r.Code) ($r.Code -eq 0 -and $r.Out -match 'runs/5')

    $script:n = 0
    $r = Run @('-Runs', (List 'none.json' @()), '-Today', '2026-12-06')
    Yes ('no run at all: overdue (exit {0})' -f $r.Code) ($r.Code -eq 1 -and $r.Out -match 'OVERDUE')

    $r = Run @('-Runs', (Join-Path $work 'gone.json'), '-Today', '2026-12-06')
    Yes ('a file that is not there: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)

    $bad = Join-Path $work 'bad.json'; [IO.File]::WriteAllText($bad, '{"message":"Not Found"}')
    $r = Run @('-Runs', $bad, '-Today', '2026-12-06')
    Yes ('a file that is not the list: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)

    $r = Run @('-Runs', $passed, '-Today', '06/12/2026')
    Yes ('a -Today that is not yyyy-MM-dd: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)

    $r = Run @('-Runs', $passed, '-Today', '2026-12-06', '-Days', '0')
    Yes ('-Days 0: unread (exit {0})' -f $r.Code) ($r.Code -eq 3)
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -EA SilentlyContinue
}

# The ops repo's nightly check (.github/workflows/check.yml there) saves the
# list from GitHub and runs this on it.

$readme = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\README.md'))
Yes 'scripts\README.md lists it' ($readme -match '\[vps/Check-RehearsalDue\.ps1\]')

Done
