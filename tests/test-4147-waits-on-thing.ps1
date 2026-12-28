<#
  test-4147-waits-on-thing.ps1

      pwsh -NoProfile -File .\tests\test-4147-waits-on-thing.ps1

  #4147. Five scripts slept a fixed time and then took the thing they had
  started or stopped to be ready. Set-Turnstile.ps1, Rotate-ServerPassword.ps1
  and Setup-Domain.ps1 ended the docs site with Stop-Process, slept, started
  its task, slept three seconds (Setup-Domain not at all) and called the site
  back if anything listened on 3001; Setup-Domain slept 12 seconds and called
  any caddy process up; Install-Gate.ps1 slept 5 seconds and took a task in
  Running for a broker that had started; Keep-RunnerLogs.ps1 slept 20 seconds
  and read the first run's log whether or not it had ended; and
  Read-ServerHolders.ps1 slept half a second before its marker instead of
  asking whether the trace was running.

  Each now waits on the thing itself. This runs what the scripts send to the
  box, taken out of them with PowerShell's parser or by the function that
  builds it, in a PowerShell of its own here, with the box's commands stood
  in. The stand-in clock moves only when the far side sleeps, so a wait of a
  minute takes a moment here.

    A  the site restart the three scripts send: the old site, a real process
       here, has exited before the task is started; a process of another
       site is left alone; the watchdog is held while the task starts and
       not after; a front page that refuses and then answers 503 is asked
       again until it answers 200, then 'site restarted';
    B  a front page that never answers ends with SITE DID NOT COME BACK at
       the deadline, and the hold is taken away;
    C  an old site that has not exited is not started over: no task start,
       the hold taken away, SITE DID NOT COME BACK and why;
    D  the three scripts send that restart and none of them ends a process
       with Stop-Process or sleeps a fixed time; Setup-Domain's Caddy restart
       waits for each caddy to exit and for one to listen on 443;
    E  Keep-RunnerLogs' first run is waited for until it has ended, its
       result said, and a run that does not start or does not end says so;
    F  Install-Gate waits for this commit's "BROKER started" line written
       after the start, not one already in the log or another commit's;
    G  Read-ServerHolders asks logman whether the trace is running before
       its marker, and does not sleep for it;
    H  the check sees the old state: the old restart calls a site that
       listens five seconds after its start "not back", and one that
       listens and answers 500 "restarted"; the new one gets both right.

  Nothing leaves this machine, and nothing on it is started or stopped but
  the test's own processes. Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]
$pwshExe = (Get-Process -Id $PID).Path
. (Join-Path $PSScriptRoot 'Windows.ps1')
# On a desktop a started program opens a window of its own unless told not to (#10248).
$hidden = if ($OnWindows) { @{ WindowStyle = 'Hidden' } } else { @{} }

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Show($lines) { Write-Host ('      it said: ' + (@($lines) -join ' | ')) }

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4147-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
$kids = New-Object System.Collections.Generic.List[System.Diagnostics.Process]
try {
    # Runs $text in a PowerShell of its own and gives back what it printed.
    $script:n = 0
    function Far([string]$text) {
        $script:n++
        $f = Join-Path $T ('far' + $script:n + '.ps1')
        [IO.File]::WriteAllText($f, $text)
        $o = @(& $pwshExe -NoProfile -NonInteractive -File $f 2>&1 | ForEach-Object { [string]$_ })
        return $o
    }
    function Kid {
        $p = Start-Process -FilePath $pwshExe -ArgumentList @('-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 120') -PassThru @hidden
        $kids.Add($p)
        return $p
    }
    function Q([string]$s) { return "'" + $s.Replace("'", "''") + "'" }

    # The clock and the sleep the far side sees. Get-Date is the stand-in
    # clock; Start-Sleep moves it on by what was asked and sleeps a moment.
    $clock = @'
$ErrorActionPreference = 'Continue'
$script:clock = [datetime]'2026-11-30T12:00:00'
function Get-Date { $script:clock }
function Start-Sleep { param([int]$Seconds, [int]$Milliseconds) $script:clock = $script:clock.AddMilliseconds($Milliseconds + 1000 * $Seconds); [Threading.Thread]::Sleep(10) }

'@

    # ---- the restart the three scripts send -------------------------------
    . (Join-Path $repo 'scripts\vps\ServerHold.ps1')
    $haveRestart = Test-Path -LiteralPath (Join-Path $repo 'scripts\deploy\SiteRestart.ps1')
    Yes 'SiteRestart.ps1, the restart that waits, is there' $haveRestart
    if ($haveRestart) { . (Join-Path $repo 'scripts\deploy\SiteRestart.ps1') }
    else { function Get-ThornswoodSiteRestartScript { param($Script) "function Restart-ThornswoodSite { 'no SiteRestart.ps1' }" } }
    $watch = Join-Path $T 'watch'
    New-Item -ItemType Directory -Force -Path $watch | Out-Null
    $ThornswoodHoldRoot = $watch
    $sent = Get-ThornswoodSiteRestartScript -Script 'test-4147'
    $holdFile = Join-Path $watch 'holds\Thornswood-Docs.json'

    # The box for a restart: node's processes as Get-CimInstance gives them,
    # the task, and the front page, which answers each ask with the next of
    # $answers (a number, or 'refused'), the last one again once they run out.
    function Box([int]$old, [int]$other, [string[]]$answers, [string]$after) {
        return $clock + @"
`$old = $old; `$other = $other; `$hold = $(Q $holdFile)
`$script:answers = @($((@($answers) | ForEach-Object { Q $_ }) -join ', '))
`$script:asked = 0
`$script:started = `$false
function Get-CimInstance {
  [pscustomobject]@{ ProcessId = `$old; CommandLine = 'node C:\Thornswood-Docs\server.js' }
  [pscustomobject]@{ ProcessId = `$other; CommandLine = 'node C:\Thornswood-Docs-Dev\server.js' }
}
function Get-NetTCPConnection { }
function Stop-ScheduledTask { 'BOX stop asked' }
function Start-ScheduledTask {
  `$script:started = `$true
  'BOX start asked; the old site ' + `$(if (Get-Process -Id `$old -EA SilentlyContinue) { 'still running' } else { 'gone' }) + '; held ' + (Test-Path -LiteralPath `$hold)
}
function Invoke-WebRequest {
  if (-not `$script:started) { throw 'nothing listens' }
  `$a = `$script:answers[[Math]::Min(`$script:asked, `$script:answers.Count - 1)]
  `$script:asked++
  if (`$a -eq 'refused') { throw 'No connection could be made because the target machine actively refused it.' }
  if ([int]`$a -ge 500) { `$e = New-Object Exception ('answered ' + `$a); `$e | Add-Member -NotePropertyName Response -NotePropertyValue ([pscustomobject]@{ StatusCode = [int]`$a }); throw `$e }
  [pscustomobject]@{ StatusCode = [int]`$a }
}
$sent
$after
'BOX asked ' + `$script:asked + ' time(s); held after ' + (Test-Path -LiteralPath `$hold); 'BOX other ' + `$(if (Get-Process -Id `$other -EA SilentlyContinue) { 'running' } else { 'gone' })
"@
    }

    # ---- A ------------------------------------------------------------------
    $old = Kid; $other = Kid
    $a = Far (Box $old.Id $other.Id @('refused', 'refused', '503', '200') "Restart-ThornswoodSite -Root 'C:\Thornswood-Docs' -Why 'the test'")
    $restartLines = @($a | Where-Object { $_ -notlike 'BOX *' })
    Yes 'A  the old site has exited before its task is started, and the watchdog is held then' (@($a | Where-Object { $_ -eq 'BOX start asked; the old site gone; held True' }).Count -eq 1)
    Yes '   it says which process it stopped' (@($a | Where-Object { $_ -eq ('stopped pid ' + $old.Id) }).Count -eq 1)
    Yes '   a node of another site is left running' (@($a | Where-Object { $_ -eq 'BOX other running' }).Count -eq 1)
    Yes '   the front page is asked until it answers under 500, a 503 not taken for up (4 asks)' (@($a | Where-Object { $_ -like 'BOX asked 4 time(s);*' }).Count -eq 1)
    Yes '   then site restarted, and the hold is gone' ($restartLines.Count -and $restartLines[-1] -eq 'site restarted' -and @($a | Where-Object { $_ -like '*held after False' }).Count -eq 1)
    if ($restartLines.Count -eq 0 -or $restartLines[-1] -ne 'site restarted') { Show $a }

    # ---- B ------------------------------------------------------------------
    $old = Kid
    $b = Far (Box $old.Id $other.Id @('refused') "Restart-ThornswoodSite -Root 'C:\Thornswood-Docs' -Why 'the test' -Seconds 20")
    $last = @($b | Where-Object { $_ -notlike 'BOX *' })
    $ok = $last.Count -and $last[-1] -match '^SITE DID NOT COME BACK: port 3001 did not answer within 20 seconds of the start \(No connection could be made' -and @($b | Where-Object { $_ -like '*held after False' }).Count -eq 1
    Yes 'B  a front page that never answers: SITE DID NOT COME BACK at the deadline, with why, and the hold taken away' $ok
    if (-not $ok) { Show $b }
    $asks = [int]((@($b | Where-Object { $_ -like 'BOX asked *' }) -replace '^BOX asked (\d+) .*$', '$1') + @('0'))[0]
    Yes ('   asked every half second until then (' + $asks + ' asks)') ([int]$asks -ge 40 -and [int]$asks -le 42)

    # ---- C ------------------------------------------------------------------
    $old = Kid
    $stuck = "function Stop-ThornswoodProcessHeld(`$Held) { `$script:ThornswoodStillRunning = @(4242); 'pid 4242 (node) was ended and had not exited after 30 seconds' }"
    $c = Far (Box $old.Id $other.Id @('200') ($stuck + "`nRestart-ThornswoodSite -Root 'C:\Thornswood-Docs' -Why 'the test'"))
    $last = @($c | Where-Object { $_ -notlike 'BOX *' })
    $ok = -not @($c | Where-Object { $_ -like 'BOX start asked*' }).Count -and $last.Count -and $last[-1] -like 'SITE DID NOT COME BACK: the old site had not exited*' -and @($c | Where-Object { $_ -like '*held after False' }).Count -eq 1 -and @($c | Where-Object { $_ -like 'pid 4242*' }).Count -eq 1
    Yes 'C  an old site that has not exited: not started over, the hold taken away, and it says so' $ok
    if (-not $ok) { Show $c }
    Stop-Process -Id $old.Id -Force -ErrorAction SilentlyContinue

    # ---- D ------------------------------------------------------------------
    # A sleep that is a wait's pause, in a loop that asks again, is not a
    # fixed wait; one on its own is. On the box: any sleep of whole seconds
    # in what a script sends, where every pause left is in milliseconds.
    function Fixed([string]$text) {
        $ast = $L::ParseInput($text, [ref]$null, [ref]$null)
        $here = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Start-Sleep' }, $true) | Where-Object {
            $p = $_.Parent
            while ($p -and -not ($p -is [System.Management.Automation.Language.LoopStatementAst])) { $p = $p.Parent }
            -not $p })
        $far = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -or $n -is [System.Management.Automation.Language.ExpandableStringExpressionAst] }, $true) | Where-Object { $_.Extent.Text -match 'Start-Sleep -Seconds' })
        return ($here.Count + $far.Count)
    }
    foreach ($name in 'Set-Turnstile.ps1', 'Rotate-ServerPassword.ps1', 'Setup-Domain.ps1') {
        $text = [IO.File]::ReadAllText((Join-Path $repo ('scripts\deploy\' + $name)))
        $ok = $text.Contains("Get-ThornswoodSiteRestartScript -Script '" + $name + "'") -and $text -match "Restart-ThornswoodSite -Root '\`$(docsWin|rootWin)'" -and
            $text.Contains(". (Join-Path `$Here 'SiteRestart.ps1')") -and $text -notmatch 'Stop-Process' -and (Fixed $text) -eq 0
        Yes ('D  ' + $name + ' sends the restart, and ends nothing with Stop-Process nor sleeps a fixed time') $ok
    }
    $sd = [IO.File]::ReadAllText((Join-Path $repo 'scripts\deploy\Setup-Domain.ps1'))
    $i = $sd.IndexOf('$(Get-ThornswoodProcessWaitScript)')
    $caddy = $(if ($i -ge 0) { $sd.Substring($i) } else { '' })
    Yes '   Setup-Domain waits for each caddy to exit before it moves Caddy, and for one to listen on 443 after' (
        $caddy.IndexOf('Stop-ThornswoodProcessHeld') -gt 0 -and $caddy.IndexOf('Stop-ThornswoodProcessHeld') -lt $caddy.IndexOf('New-ScheduledTaskAction') -and
        $caddy -match 'Get-NetTCPConnection -LocalPort 443 -State Listen' -and $caddy -match "caddy up, pid ' \+ ``\`$on\.Id")
    Yes '   and says, on the docs restart, whether the site came back' ($sd.Contains('-eq ''site restarted''') -and $sd.Contains('The docs site did not come back on loopback'))

    # ---- E ------------------------------------------------------------------
    $krText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Keep-RunnerLogs.ps1'))
    $kra = $L::ParseInput($krText, [ref]$null, [ref]$null)
    $here = @($kra.FindAll({ param($n) $n -is [System.Management.Automation.Language.ExpandableStringExpressionAst] -and $n.Extent.Text.Contains('schtasks /run') }, $true))
    Yes 'E  Keep-RunnerLogs has one far script that runs the task' ($here.Count -eq 1)
    $Task = 'Thornswood Runner Logs'; $Root = 'C:\Thornswood-RunnerLogs'; $Days = 14
    # The far script's lines from the start of the first run to the log
    # read, as Keep-RunnerLogs fills them in: its own text, backticks and all.
    $kr = $here[0].Extent.Text
    $i = $kr.IndexOf('`$now = Get-Date')
    $part = $(if ($i -ge 0) { $kr.Substring($i) } else { $kr.Substring($kr.IndexOf('`$null = & schtasks /run')) })
    $part = $ExecutionContext.InvokeCommand.ExpandString($part.Substring(0, $part.IndexOf("if (Test-Path '")))
    # The task as Windows would say it: each ask gives the next of $runs,
    # 'before' (its last run is yesterday's), 'running', or an exit code.
    function Runs([string[]]$runs, [int]$runCode) {
        return $clock + @"
`$script:runs = @($((@($runs) | ForEach-Object { Q $_ }) -join ', '))
`$script:i = -1
function schtasks { `$global:LASTEXITCODE = $runCode }
function Get-ScheduledTaskInfo {
  `$script:i++
  `$r = `$script:runs[[Math]::Min(`$script:i, `$script:runs.Count - 1)]
  if (`$r -eq 'before') { return [pscustomobject]@{ LastRunTime = `$script:clock.AddDays(-1); LastTaskResult = 0 } }
  [pscustomobject]@{ LastRunTime = [datetime]'2026-11-30T12:00:00'; LastTaskResult = `$(if (`$r -eq 'running') { 267009 } else { [int]`$r }) }
}
function Get-ScheduledTask { [pscustomobject]@{ State = `$(if (`$script:runs[[Math]::Min(`$script:i, `$script:runs.Count - 1)] -eq 'running') { 'Running' } else { 'Ready' }) } }
$part
'BOX asked ' + (`$script:i + 1) + ' time(s)'
"@
    }
    $e1 = Far (Runs @('before', 'before', 'running', 'running', 'running', '0') 0)
    Yes 'E  a first run that starts late and runs a while is waited for until it ends, and its 0 said' (@($e1 | Where-Object { $_ -eq 'ran       the first run, which ended with 0' }).Count -eq 1 -and @($e1 | Where-Object { $_ -eq 'BOX asked 6 time(s)' }).Count -eq 1)
    if (-not @($e1 | Where-Object { $_ -like 'ran *' }).Count) { Show $e1 }
    $e2 = Far (Runs @('running', '1') 0)
    Yes '   one that ends with 1 says FAILED and the 1' (@($e2 | Where-Object { $_ -eq 'FAILED    the first run ended with 1' }).Count -eq 1)
    $e3 = Far (Runs @('running') 0)
    Yes '   one that is still running after ten minutes says so' (@($e3 | Where-Object { $_ -eq 'FAILED    the first run had not ended ten minutes after it was started' }).Count -eq 1)
    $e4 = Far (Runs @('0') 1)
    Yes '   and one schtasks did not start says so, and is not waited for' (@($e4 | Where-Object { $_ -like 'FAILED    schtasks /run exited with 1*' }).Count -eq 1 -and @($e4 | Where-Object { $_ -eq 'BOX asked 0 time(s)' }).Count -eq 1)

    # ---- F ------------------------------------------------------------------
    $igText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\deploy\Install-Gate.ps1'))
    $iga = $L::ParseInput($igText, [ref]$null, [ref]$null)
    $fn = @($iga.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-GateInstallScript' }, $true))
    $igHere = @($fn[0].FindAll({ param($n) $n -is [System.Management.Automation.Language.ExpandableStringExpressionAst] -and $n.Extent.Text.Contains('BROKER started, installed from') }, $true))
    Yes 'F  Install-Gate''s install script waits for the broker''s start line' ($fn.Count -eq 1 -and $igHere.Count -eq 1)
    if ($igHere.Count -eq 1) {
        $Commit = 'c0ffee0123456789c0ffee0123456789c0ffee01'
        $ig = $igHere[0].Extent.Text
        $from = $ig.IndexOf('`$gateLog = Join-Path')
        if ($from -lt 0) { $from = $ig.IndexOf('Start-ScheduledTask -TaskName `$task') }
        $to = $ig.IndexOf("'CHANGED the task")
        $gatePart = $ExecutionContext.InvokeCommand.ExpandString($ig.Substring($from, $to - $from))
        $gateRoot = Join-Path $T 'gate'
        New-Item -ItemType Directory -Force -Path (Join-Path $gateRoot 'log') | Out-Null
        $gateLog = Join-Path (Join-Path $gateRoot 'log') 'gate.log'
        # The broker writes $line to the log a second after the task is
        # started, on the far side's own clock. It was a process of its own
        # that slept a real second, against a wait whose stand-in clock lets
        # a minute pass in about a second of real time (each Start-Sleep
        # moves the clock on and sleeps 10 ms): on a Windows runner the
        # process start and its second came after the minute, and the wait
        # said STOP (PR #7759's build, 30 Nov). So the line is written when
        # the stand-in clock passes a second after the start, which is the
        # order being checked and nothing else.
        function Gate([string]$line) {
            [IO.File]::WriteAllText($gateLog, ("2026-11-30T11:00:00Z BROKER started, installed from " + $Commit + "`r`n"))
            return $clock + @"
    `$root = $(Q $gateRoot); `$task = 'Thornswood Gate'
    function Clear-ThornswoodHold { param(`$Target) }
    function Get-ScheduledTask { [pscustomobject]@{ State = 'Running' } }
    function Start-ScheduledTask { `$script:brokerAt = `$script:clock.AddSeconds(1) }
    function Start-Sleep { param([int]`$Seconds, [int]`$Milliseconds)
        `$script:clock = `$script:clock.AddMilliseconds(`$Milliseconds + 1000 * `$Seconds)
        if (`$script:brokerAt -and `$script:clock -ge `$script:brokerAt) {
            `$script:brokerAt = `$null
            [IO.File]::AppendAllText($(Q $gateLog), $(Q ('2026-11-30T12:00:01Z ' + $line + "`r`n")))
        } }
    $($gatePart.Replace('\', [IO.Path]::DirectorySeparatorChar))
    'BOX up ' + `$up
"@
        }
        $f1 = Far (Gate ('BROKER started, installed from ' + $Commit))
        Yes 'F  a broker that says it started on this commit after the start: up, and no STOP' (@($f1 | Where-Object { $_ -eq 'BOX up True' }).Count -eq 1 -and -not @($f1 | Where-Object { $_ -like 'STOP*' }).Count)
        if (-not @($f1 | Where-Object { $_ -eq 'BOX up True' }).Count) { Show $f1 }
        $f2 = Far (Gate 'BROKER started, installed from 0000000000000000000000000000000000000000')
        Yes '   one that says another commit: STOP, though the log already had this commit''s line from before' (@($f2 | Where-Object { $_ -like 'STOP the broker did not say it started on c0ffee*within a minute*' }).Count -eq 1)
    } else {
        Yes 'F  a broker that says it started on this commit after the start: up, and no STOP' $false
        Yes '   one that says another commit: STOP, though the log already had this commit''s line from before' $false
    }

    # ---- G ------------------------------------------------------------------
    $rsText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Read-ServerHolders.ps1'))
    $mark = $rsText.IndexOf('[ThornswoodOpeners]::Of([IO.Path]::GetFullPath($Root))')
    $query = $rsText.IndexOf('& $trace.Logman query $trace.Name -ets')
    # From the try that holds the trace's run to the marker.
    $start = $rsText.LastIndexOf('try {', $mark)
    $between = $rsText.Substring($start, $mark - $start)
    Yes 'G  Read-ServerHolders asks logman whether the trace is running before its marker' ($query -gt 0 -and $query -lt $mark -and $between.Contains("'^Status:\s+Running$'"))
    Yes '   and does not sleep for it' (-not ($between -match 'Start-Sleep'))

    # ---- H ------------------------------------------------------------------
    # The restart as the three scripts sent it until 30 Nov, from
    # Set-Turnstile.ps1, with the site started at the stand-in clock's 12:00.
    $oldRestart = @'
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*Thornswood-Docs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue }
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskName 'Thornswood Docs' -EA SilentlyContinue
Start-Sleep -Seconds 3
if (-not (Get-NetTCPConnection -LocalPort 3001 -State Listen -EA SilentlyContinue)) { 'SITE DID NOT COME BACK'; return }
'site restarted'
'@
    # A site that listens $listen seconds after its start, then answers $code.
    function Slow([int]$listen, [int]$code, [string]$run) {
        return $clock + @"
`$script:at = `$null
function Get-CimInstance { }
function Stop-Process { }
function Stop-ScheduledTask { }
function Start-ScheduledTask { `$script:at = `$script:clock }
function Up { `$script:at -and (`$script:clock - `$script:at).TotalSeconds -ge $listen }
function Get-NetTCPConnection { if (Up) { [pscustomobject]@{ OwningProcess = 0 } } }
function Invoke-WebRequest {
  if (-not (Up)) { throw 'No connection could be made because the target machine actively refused it.' }
  if ($code -ge 500) { `$e = New-Object Exception ('answered $code'); `$e | Add-Member -NotePropertyName Response -NotePropertyValue ([pscustomobject]@{ StatusCode = $code }); throw `$e }
  [pscustomobject]@{ StatusCode = $code }
}
$run
"@
    }
    $newRun = $sent + "`nRestart-ThornswoodSite -Root 'C:\Thornswood-Docs' -Why 'the test'"
    $h1 = @(Far (Slow 5 200 $oldRestart))
    $h2 = @(Far (Slow 5 200 $newRun))
    Yes 'H  a site that listens five seconds after its start: the old restart says not back, the new one restarted' ($h1[-1] -eq 'SITE DID NOT COME BACK' -and $h2[-1] -eq 'site restarted')
    $h3 = @(Far (Slow 0 500 $oldRestart))
    $h4 = @(Far (Slow 0 500 $newRun))
    Yes '   one that listens and answers 500: the old says restarted, the new one not back' ($h3[-1] -eq 'site restarted' -and $h4[-1] -like 'SITE DID NOT COME BACK: port 3001 did not answer within 60 seconds of the start (it answered 500)')
    if ($h4[-1] -notlike 'SITE DID NOT COME BACK*') { Show $h4 }
} finally {
    foreach ($k in $kids) { Stop-Process -Id $k.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
