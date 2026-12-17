<#
  test-8485-gate-step-limit.ps1

      pwsh -NoProfile -File .\tests\test-8485-gate-step-limit.ps1

  Issue #8485. On 7 Dec Windows gate share 3 of 4 ran past its job's 30
  minutes and GitHub cancelled the job. A job ended by its own limit keeps no
  log of the step that was running, so nothing said which harness or step
  held it. A step ended by a limit of its own fails like any other: its log
  is kept and the steps after it that run on a failure still run.

  This reads .github\workflows\build-pr.yml and build.yml and holds, for
  every "Run the gate harnesses" step in them (Windows and Linux shares):

    1. the step has a timeout-minutes of its own;
    2. it is under its job's, so the step's limit comes first;
    3. it is over the budget the step hands Run-Gate.ps1, so a share that
       keeps to its budget is never cut short by it;
    4. the step later in its job that keeps the share's report still runs
       when the gate step fails (if: !cancelled()). Other steps may come
       between them, like the Windows share's trace steps (#5961); each of
       those is skipped or run on its own condition, and none holds the
       report step back.

  scripts\dev\Nightly-Harnesses.ps1 says when each harness starts, so the
  kept log names what was still running; tests\test-nightly-harnesses.ps1
  holds that. Read only.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$found = 0
foreach ($wf in 'build-pr.yml', 'build.yml') {
    $lines = [IO.File]::ReadAllLines([IO.Path]::Combine($Repo, '.github', 'workflows', $wf))
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -notmatch '^      - name: Run the gate harnesses\s*$') { continue }
        $found++
        # The step runs to the next step at the same indent.
        $end = $i + 1
        while ($end -lt $lines.Count -and $lines[$end] -notmatch '^      - name: ' -and $lines[$end] -notmatch '^  \S') { $end++ }
        $step = $lines[$i..($end - 1)]
        # Its job: the nearest job line above it, and that job's own limit.
        $j = $i
        while ($j -ge 0 -and $lines[$j] -notmatch '^  [\w-]+:\s*$') { $j-- }
        $jobName = ''
        $jobMinutes = 0
        for ($k = $j; $k -lt $i; $k++) {
            if ($lines[$k] -match '^    name: (.+)$' -and -not $jobName) { $jobName = $Matches[1] }
            if ($lines[$k] -match '^    timeout-minutes:\s*(\d+)\s*$') { $jobMinutes = [int]$Matches[1] }
        }
        $kind = $(if ($jobName -match 'on Linux') { 'Linux' } else { 'Windows' })
        $at = '{0}:{1} ({2} gate share)' -f $wf, ($i + 1), $kind
        $stepMinutes = 0
        foreach ($l in $step) { if ($l -match '^        timeout-minutes:\s*(\d+)\s*$') { $stepMinutes = [int]$Matches[1] } }
        $budget = 0
        $m = [regex]::Match(($step -join "`n"), '-BudgetSeconds (\d+)')
        if ($m.Success) { $budget = [int]$m.Groups[1].Value }
        Yes "1. $at has a limit of its own ($stepMinutes minutes)" ($stepMinutes -gt 0)
        Yes "2.   under its job's ($jobMinutes minutes)" ($jobMinutes -gt 0 -and $stepMinutes -lt $jobMinutes)
        Yes "3.   over the $budget s budget it hands Run-Gate.ps1" ($budget -gt 0 -and $stepMinutes * 60 -gt $budget)
        # The report step: the later step in the same job (to the next job
        # line) named for the share's report, and its lines.
        $next = @()
        $keeps = $false
        $n = $end
        while ($n -lt $lines.Count -and $lines[$n] -notmatch '^  \S') {
            if ($lines[$n] -match "^      - name: Keep this share's report") {
                $keeps = $true
                $n++
                while ($n -lt $lines.Count -and $lines[$n] -notmatch '^      - name: ' -and $lines[$n] -notmatch '^  \S') { $next += $lines[$n]; $n++ }
                break
            }
            $n++
        }
        Yes '4.   a later step in its job keeps the share''s report and runs when the gate step fails' ($keeps -and @($next | Where-Object { $_ -match '^        if: \$\{\{ !cancelled\(\) \}\}\s*$' }).Count -eq 1)
    }
}
Yes "the gate steps are found: two in each workflow ($found)" ($found -eq 4)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
