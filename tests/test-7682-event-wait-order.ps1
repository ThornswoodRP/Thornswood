<#
  test-7682-event-wait-order.ps1

      pwsh -NoProfile -File .\tests\test-7682-event-wait-order.ps1

  #7682: docs\guide\make-a-change.md waits for a pull request's checks with
  gh event listen instead of polling GitHub. The event stream never replays
  what happened before it attached ("Listening for events."), so a wait that
  listens first and reads after misses a check suite that ended before the
  stream opened, and sits out the listener's whole hour.

  This runs the guide's own block against a stand-in gh (a gh.ps1 first on
  PATH, so the listener's job finds it too) that writes down every call:
    - checks that ended before the stream attached: the checks are read
      right after "Listening for events.", the listener is stopped there,
      and it never runs out its hour;
    - checks pending when it attaches: read once after the line, once after
      the event, and the wait ends when nothing is pending;
    - two events before they are done: it listens again while pending;
    - an account without Event Streams (403): one listener, one read, and
      no listening again, so a refusal never becomes a loop of calls;
    - with a native stand-in (POSIX shell only; SKIP on Windows): the
      listener is stopped before its hour ran out and its process is gone.

  Nothing here reaches GitHub or the network.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$more = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what $more" }
}

# The guide's block: from the line that reads the pull request's address to
# the loop's last line.
$guide = Get-Content -Raw -LiteralPath (Join-Path $repo 'docs/guide/make-a-change.md')
$m = [regex]::Match($guide, '(?ms)^\$pr = gh pr view.*?^\} while \(.*?\)\s*$')
Yes 'make-a-change.md holds the wait block (from $pr = gh pr view to its } while line)' $m.Success
if (-not $m.Success) { Write-Host "`n$($script:pass) passed, $($script:fail) failed"; exit 1 }
$block = $m.Value

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-7682-' + [guid]::NewGuid().ToString('N'))
$bin = Join-Path $scratch 'bin'
$null = New-Item -ItemType Directory -Path $bin -Force

# The stand-in gh. FAKE_GH_DIR holds the call log, the exit codes gh pr
# checks gives in turn (checks.txt) and what each gh event listen does in turn
# (listen.txt): hold (attaches, then no event comes; after 15 seconds it ends
# 8 as gh's timeout would, and writes that down, so a wait that was not
# stopped shows in the log and costs this harness 15 seconds, not an hour),
# event (attaches, then one event) or 403 (refused).
@'
$d = $env:FAKE_GH_DIR
function Next([string]$name) {
    $f = Join-Path $d $name
    $all = @(Get-Content -LiteralPath $f | Where-Object { $_ })
    Set-Content -LiteralPath $f -Value @($all | Select-Object -Skip 1)
    return $all[0]
}
$what = ($args[0..1] -join ' ')
Add-Content -LiteralPath (Join-Path $d 'calls.txt') -Value $what
switch ($what) {
    'pr view' { 'https://github.com/o/r/pull/9'; exit 0 }
    'pr checks' { $c = [int](Next 'checks.txt'); "checks $c"; exit $c }
    'event listen' {
        $mode = Next 'listen.txt'
        if ($mode -eq '403') { Write-Error 'HTTP 403: Event subscriptions are not enabled for this account'; exit 1 }
        Add-Content -LiteralPath (Join-Path $d 'calls.txt') -Value 'attached'
        Write-Error 'Listening for events.'
        if ($mode -eq 'event') { '{"type":"com.github.pull_request.check_suite.status.changed.v1"}'; exit 0 }
        Start-Sleep -Seconds 15
        Add-Content -LiteralPath (Join-Path $d 'calls.txt') -Value 'timed out'
        exit 8
    }
}
exit 2
'@ | Set-Content -LiteralPath (Join-Path $bin 'gh.ps1')

function Run-Wait([string[]]$checks, [string[]]$listen) {
    $d = Join-Path $scratch ([guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $d
    Set-Content -LiteralPath (Join-Path $d 'checks.txt') -Value $checks
    Set-Content -LiteralPath (Join-Path $d 'listen.txt') -Value $listen
    Set-Content -LiteralPath (Join-Path $d 'calls.txt') -Value @()
    $oldPath = $env:PATH; $oldDir = $env:FAKE_GH_DIR
    $env:PATH = $bin + [IO.Path]::PathSeparator + $env:PATH
    $env:FAKE_GH_DIR = $d
    try {
        $said = & {
            $ErrorActionPreference = 'Continue'
            Set-StrictMode -Off
            . ([scriptblock]::Create($block)) 2>&1
        } | ForEach-Object { "$_" }
    } finally { $env:PATH = $oldPath; $env:FAKE_GH_DIR = $oldDir }
    [pscustomobject]@{
        Calls = @(Get-Content -LiteralPath (Join-Path $d 'calls.txt') | Where-Object { $_ })
        Said  = @($said)
    }
}

try {
    # 1. The checks ended before the stream attached: no event will come.
    $r = Run-Wait @('0', '0') @('hold')
    $c = $r.Calls -join ', '
    Yes 'checks that ended first are read right after the listener attached' ($c -like 'pr view, event listen, attached, pr checks*') $c
    Yes '  and the listener is stopped there, not left to run out its hour' (($r.Calls -notcontains 'timed out') -and -not ($r.Said -match '^gh event listen ended: 8$')) $c
    Yes '  and nothing listens again' (@($r.Calls | Where-Object { $_ -eq 'event listen' }).Count -eq 1) $c

    # 2. Pending when it attaches, done after the event.
    $r = Run-Wait @('8', '0') @('event')
    $c = $r.Calls -join ', '
    Yes 'pending checks are read after the line and again after the event, then the wait ends' ($c -eq 'pr view, event listen, attached, pr checks, pr checks') $c

    # 3. Two events before nothing is pending.
    $r = Run-Wait @('8', '8', '8', '0') @('event', 'event')
    $c = $r.Calls -join ', '
    Yes 'still pending after an event, it listens again and reads after each line' ($c -eq 'pr view, event listen, attached, pr checks, pr checks, event listen, attached, pr checks, pr checks') $c

    # 4. The account has no Event Streams.
    $r = Run-Wait @('8', '8') @('403', '403')
    $c = $r.Calls -join ', '
    Yes 'a refused listener (403) is one call and one read, never listening again' ($c -eq 'pr view, event listen, pr checks') $c

    # 5. Real gh is a native program, not a script in the job: stopping the
    #    job has to end that process too, or a listener outlives the wait.
    #    A native stand-in records its own process id; it must be gone once
    #    the block has ended. Needs a POSIX shell for the stand-in.
    #    Stop-Job ends a native program's children before the program, so
    #    its sleep dies first and the shell can run on for a moment: only a
    #    sleep that ran its whole time writes 'timed out'.
    if ($OnWindows) {
        Write-Host 'SKIP  a native listener ends with the wait (the stand-in needs a POSIX shell; the Linux share runs it)'
    } else {
        $nbin = Join-Path $scratch 'native'
        $null = New-Item -ItemType Directory -Path $nbin
        $sh = @(
            '#!/bin/sh',
            'd="$FAKE_GH_DIR"',
            'echo "$1 $2" >> "$d/calls.txt"',
            'case "$1 $2" in',
            '  "pr view") echo https://github.com/o/r/pull/9; exit 0 ;;',
            '  "pr checks") c=$(head -n 1 "$d/checks.txt"); tail -n +2 "$d/checks.txt" > "$d/c.tmp"; mv "$d/c.tmp" "$d/checks.txt"; echo "checks $c"; exit "$c" ;;',
            '  "event listen") echo attached >> "$d/calls.txt"; echo $$ > "$d/listener.pid"; echo "Listening for events." >&2; sleep 15 && echo "timed out" >> "$d/calls.txt"; exit 8 ;;',
            'esac',
            'exit 2'
        ) -join "`n"
        $ghPath = Join-Path $nbin 'gh'
        [IO.File]::WriteAllText($ghPath, $sh + "`n")
        & chmod +x $ghPath
        $keepBin = $bin; $bin = $nbin
        try { $r = Run-Wait @('0', '0') @('hold') } finally { $bin = $keepBin }
        $c = $r.Calls -join ', '
        $pidFile = @(Get-ChildItem -LiteralPath $scratch -Recurse -Filter 'listener.pid')[0]
        $listenerPid = [int](Get-Content -LiteralPath $pidFile.FullName)
        $alive = @(Get-Process | Where-Object { $_.Id -eq $listenerPid })
        Yes 'a native listener is read after it attached, and stopped before its hour ran out' (($c -like 'pr view, event listen, attached, pr checks*') -and ($r.Calls -notcontains 'timed out')) $c
        Yes '  and its process is gone once the wait ended' ($alive.Count -eq 0) "process $listenerPid still runs"
        foreach ($p in $alive) { $p.Kill() }
    }
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}

Write-Host "`n$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
