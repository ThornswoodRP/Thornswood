<#
  test-8130-own-processes.ps1

      pwsh -NoProfile -File .\tests\test-8130-own-processes.ps1

  #8130. On the Windows gate on 6 Dec 2026, voice/tests/test-urls.js ended
  with exit -1 (Stop-Process's code) half a second in, between two of its
  checks. The only PowerShell harness running beside it was
  test-deploy-bot-swaps.ps1, whose stand-in scheduler stopped a service by
  the process number it wrote down when it started it, after that process
  had ended: Windows gives a freed number to the next process that starts.
  test-install-server.ps1 has the same stand-in. Both also stopped, at their
  end, every number they had written down that belonged to a process that
  began after they did, which a process given a freed number always is.

  So they know a process by tests\OwnProcesses.ps1's mark, its number and
  the moment it began, and stop what is left at their end through a job
  object every process they start is in.

  #8140. test-bot-service.ps1 did the same at its end with the numbers its
  stand-in bots wrote in bot.pid and child.pid, and on 6 Dec 2026 ended
  test-deploy-gamemode-swaps.ps1 with exit -1 beside it on the gate. It
  enters a run job too, ends with Stop-RunJob, and reads a bot's number as
  running only while the process holding it is in that job.

  HOW.
    1. Read, not run: neither harness stops a process by a number it wrote
       down, both stand-in schedulers stop and look up a task's process by
       its mark, and both end with Stop-RunJob; test-bot-service.ps1 stops
       no bot by its number, ends with Stop-RunJob, and asks the job.
    2. Run, wherever PowerShell runs: a process's mark finds it; a mark with
       its number and another start (the number given to someone else) does
       not, and stopping that mark leaves the process running, where
       stopping by the number, as the stand-ins did, ends it; a process that
       has ended is not found by its mark.
    3. On Windows: a Win32_Process from CIM has the same mark as the
       process; and in a shell that entered a run job, Stop-RunJob stops the
       process that shell started and the one that one started, and leaves
       a process the shell did not start running.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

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

# ---- 1. the two harnesses ---------------------------------------------------
foreach ($n in 'test-deploy-swaps.ps1', 'test-install-server.ps1') {
    $t = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $n))
    Yes "$n stops no process by a number it wrote down" (
        $t -notmatch 'Stop-Process -Id \(\[int\]\$t\.Pid\)' -and $t -notmatch 'TS_PIDLOG' -and $t -notmatch '\$pidLog')
    Yes "  its stand-in Stop-ScheduledTask stops the task's process by its mark" (
        $t.Contains('if ($t -and $t.Mark) { Stop-MarkedProcess $t.Mark }'))
    Yes "  its stand-in Start-ScheduledTask writes that mark down" (
        $t.Contains('Mark = (Get-ProcessMark $p) }'))
    Yes "  the stand-ins load OwnProcesses.ps1, and so does the harness" (
        $t.Contains(". '@@OWN@@'") -and $t.Contains("Replace('@@OWN@@', (Join-Path `$PSScriptRoot 'OwnProcesses.ps1')") -and
        $t.Contains(". (Join-Path `$PSScriptRoot 'OwnProcesses.ps1')"))
    Yes "  it enters a run job before it starts anything, and ends with Stop-RunJob" (
        $t.Contains('$runJob  = Enter-RunJob') -and $t.Contains('    Stop-RunJob $runJob') -and
        $t.IndexOf('$runJob  = Enter-RunJob') -lt $t.IndexOf('Start-Process'))
}
$swaps = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'test-deploy-swaps.ps1'))
Yes 'test-deploy-swaps.ps1 says a service is running only while its marked process is' (
    $swaps.Contains('if ($t.Mark) { $up = [bool](Find-MarkedProcess $t.Mark) }'))
Yes '  and its bot stop stops what it found by its mark' ($swaps.Contains('Stop-MarkedProcess (Get-ProcessMark $p)'))

# #8140: test-bot-service.ps1 stopped the numbers in its stand-in bots'
# bot.pid and child.pid at its end, after the bots had ended, and on 6 Dec
# 2026 that ended test-deploy-gamemode-swaps.ps1 with exit -1 on the gate.
$bs = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'test-bot-service.ps1'))
Yes 'test-bot-service.ps1 stops no process by a number its bots wrote down' (
    $bs -notmatch 'Stop-Process -Id \(\[int\]\(Get-Content')
Yes '  it enters a run job before it starts a bot, and ends with Stop-RunJob' (
    $bs.Contains(". (Join-Path `$PSScriptRoot 'OwnProcesses.ps1')") -and $bs.Contains('if ($OnWindows) { $script:runJob = Enter-RunJob }') -and
    $bs.Contains('    Stop-RunJob $script:runJob') -and
    $bs.IndexOf('$script:runJob = Enter-RunJob') -lt $bs.IndexOf('$h = StartHost'))
Yes '  and a bot''s number reads as running only while the process holding it is in that job' (
    $bs.Contains('[ThornswoodRunJob]::Holds($script:runJob, $q.Handle)'))

# ---- 2. marks -----------------------------------------------------------------
. (Join-Path $PSScriptRoot 'OwnProcesses.ps1')
. (Join-Path $PSScriptRoot 'Windows.ps1')
$ps = Get-BoxPowerShell
# A sleeper shares this harness's console. Start-Process -WindowStyle Hidden
# gave each its own, and so a conhost of its own in the gate's job: killing
# the sleeper left that conhost to end on its own, and when the harness ended
# first the gate found it still running ("left conhost running", 21 Dec,
# Build check run 50783113649, share 3 of 4).
function Sleeper {
    $si = [Diagnostics.ProcessStartInfo]::new($ps)
    foreach ($w in '-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 120') { $si.ArgumentList.Add($w) }
    $si.UseShellExecute = $false
    [Diagnostics.Process]::Start($si)
}
$started = New-Object System.Collections.Generic.List[object]
try {
    $a = Sleeper; $started.Add($a)
    $mark = Get-ProcessMark $a
    Yes ('a started process has a mark: its number and when it began (' + $mark + ')') ($mark -match ('^' + $a.Id + '@\d+$'))
    Yes '  the mark of its number now is the same' ((Get-ProcessMark $a.Id) -eq $mark)
    $found = Find-MarkedProcess $mark
    Yes '  and finds it, running' ($found -and $found.Id -eq $a.Id)
    $other = '{0}@{1}' -f $a.Id, ([long]($mark -replace '^\d+@') + 10000000)
    Yes 'a mark with its number and another start, the number given to someone else, does not find it' (-not (Find-MarkedProcess $other))
    Stop-MarkedProcess $other
    Yes '  and stopping that mark leaves it running' (-not $a.HasExited -and -not $a.WaitForExit(500))
    Yes 'no mark is made of 0 or of nothing' ((Get-ProcessMark 0) -eq '' -and (Get-ProcessMark $null) -eq '')
    Stop-MarkedProcess $mark
    Yes 'stopping its own mark ends it' ($a.WaitForExit(10000))
    Yes '  and then its mark finds nothing' (-not (Find-MarkedProcess $mark))

    # What the stand-ins did until #8130: the book said a number, and the
    # stop ended whatever held it. Here that number is b's, held by this
    # harness, so it can be nobody else's (#7922).
    $b = Sleeper; $started.Add($b)
    Stop-Process -Id $b.Id -Force -ErrorAction SilentlyContinue
    Yes 'by the number alone, as the stand-ins stopped, whatever holds it is ended' ($b.WaitForExit(10000))
} finally {
    foreach ($p in $started) { try { if (-not $p.HasExited) { $p.Kill(); $null = $p.WaitForExit(10000) } } catch { } }
}

if (-not $OnWindows) {
    Write-Host 'SKIP  3: a CIM process and a job object are Windows only'
    Done
}

# ---- 3. CIM, and the run job ---------------------------------------------------
$started = New-Object System.Collections.Generic.List[object]
$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-8130-' + [Guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($work)
try {
    $c = Sleeper; $started.Add($c)
    $cim = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $c.Id)
    $cimMark = Get-ProcessMark $cim
    Yes ('a Win32_Process from CIM has a mark that finds the same process (' + $cimMark + ')') (
        $cimMark -match ('^' + $c.Id + '@\d+$') -and (Find-MarkedProcess $cimMark) -and (Find-MarkedProcess $cimMark).Id -eq $c.Id)

    # Outside: started here, not by the shell in the job.
    $outside = Sleeper; $started.Add($outside)
    $said = Join-Path $work 'said.txt'
    # The shell in the job starts a child, which starts a grandchild and
    # prints its number; reading that line is what orders Stop-RunJob after
    # the grandchild is there.
    # Each shell's script is a file of its own and takes what it needs as
    # parameters, so nothing in one is quoted inside another.
    $kidFile = Join-Path $work 'kid.ps1'
    [IO.File]::WriteAllText($kidFile, @'
param([string]$ps)
$g = Start-Process -FilePath $ps -ArgumentList '-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 120' -WindowStyle Hidden -PassThru
[Console]::Out.WriteLine($g.Id)
[Console]::Out.Flush()
Start-Sleep -Seconds 120
'@)
    $f = Join-Path $work 'in-job.ps1'
    [IO.File]::WriteAllText($f, @'
param([string]$own, [string]$ps, [string]$kidFile, [string]$said)
. $own
$job = Enter-RunJob
$si = New-Object Diagnostics.ProcessStartInfo $ps
foreach ($w in '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $kidFile, $ps) { $si.ArgumentList.Add($w) }
$si.UseShellExecute = $false; $si.RedirectStandardOutput = $true; $si.CreateNoWindow = $true
$kid = [Diagnostics.Process]::Start($si)
$g = Get-Process -Id ([int]$kid.StandardOutput.ReadLine().Trim()); $null = $g.Handle
Stop-RunJob $job
Set-Content -LiteralPath $said -Value ('{0} {1} {2} {3}' -f $kid.Id, $kid.HasExited, $g.Id, $g.HasExited)
'@)
    $out = @(& $ps -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $f (Join-Path $PSScriptRoot 'OwnProcesses.ps1') $ps $kidFile $said 2>&1 | ForEach-Object { "$_" })
    foreach ($l in $out) { Write-Host ('      ' + $l) -ForegroundColor DarkGray }
    $words = if (Test-Path -LiteralPath $said) { @(((Get-Content -LiteralPath $said -Raw).Trim()) -split ' ') } else { @() }
    Yes ('a shell in a run job stops the process it started with Stop-RunJob (' + ($words -join ' ') + ')') ($words.Count -eq 4 -and $words[1] -eq 'True')
    Yes '  and the one that one started' ($words.Count -eq 4 -and $words[3] -eq 'True')
    Yes '  and leaves a process it did not start running' (-not $outside.HasExited)
} finally {
    foreach ($p in $started) { try { if (-not $p.HasExited) { $p.Kill(); $null = $p.WaitForExit(10000) } } catch { } }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
