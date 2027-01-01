<#
  test-6242-gate-turns.ps1

      pwsh -NoProfile -File tests\test-6242-gate-turns.ps1

  RUNS ALONE: the first caller starts two checkouts and a string of git
  processes in 60 s. In the failed run three other tests took 3.4 of the
  four cores between them while the second checkout took 20 s (#10006).

  #11242. This file runs 1 to 5. scripts/tests/test-6242-gate-trials.ps1
  runs 6 and 7 with a fresh broker. The last trial needs a full minute
  with an empty line. The earlier cases used up its time on a busy runner.

  #6242. The gate's pipe for verbs that change the box takes every caller as
  it comes and runs them one at a time, in the order they came, so a verb
  asked while another runs (a content build of about six minutes after each
  merge to main) runs after it instead of being refused after Gate.ps1's 20
  seconds. This runs the real GateBroker.ps1 and Gate.ps1 of this checkout,
  as this account, against a scratch repository whose verbs.json has two
  stand-in verbs, and holds:

    1. a verb that holds the lane runs, and a ping beside it says so;
    2. two verbs asked while it runs each say they wait their turn, the
       second that one more waits before it, and both run after it, in the
       order they were asked, each ending 0;
    3. a caller that goes away while it waits has nothing run for it, and
       gate.log says so;
    4. once the line is through, a ping says nothing runs;
    5. the read lane takes its callers in turn too: while a read holds it,
       a ping and a verb that changes the box (every line comes to the read
       lane first) each say they wait their turn, and for what, and both
       are answered once the read ends, instead of being refused after
       Gate.ps1's 20 seconds (13 Dec 2026);
    6. a trial (Build-Content -Stations) lets what waits go first, then
       runs to its end (#10833): a release's ask on GitHub that no caller has
       brought yet, or a build in line before it. Others in line run
       meanwhile, it runs as soon as those have ended, though one is still
       being put up, and a newer ask waits behind it. Under a steady stream
       of builds (main's again, a held merge's, a new ask, all asked after
       its first turn) it runs next and they run after it. A queued merge's
       ask does not hold it while the queue holds no group of that merge,
       and when GitHub does not answer it is refused. GitHub here is a
       stand-in on this machine;
    7. a merge group's build goes first too (#9130): a trial steps behind the
       ask of a merge the queue holds and runs once that build has ended. A
       trial that runs is never ended for a build that comes into line; a
       limited measurement (Build-Content -Limited) is a trial too (#7624).
       An ask it let go first that the deploy agent answers with no turn
       here frees it within a minute of an empty line.

  WHAT HELD IT (#10006). On 23 Dec 2026 one clone here took 1.8 s and the
  next 20.3 s, and 16 s passed in no step gate.log names. So git's own trace
  times every git process the broker starts, those gate.log does not name
  among them, and every 2 s a sample says which processes had the processor
  and how the disk did. A run that fails prints both; one that passes prints
  how long the first verb took to start and git's slowest process. Keep
  both clones and the calls between them in the log on a pass too: the
  first wait can come close to its limit even on a passing run.

  Windows only: the broker's pipes carry an access list of Windows
  accounts. Elsewhere it says SKIP and passes. It uses the gate's real pipe
  names, which only a broker on the box holds, and writes only under the
  system's temp folder, which it removes; the broker it starts is ended.
#>
[CmdletBinding()]
param([ValidateSet('Turns', 'Trials')] [string]$Part = 'Turns')
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'OwnProcesses.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  a verb''s turns through the gate broker happen only on Windows: its pipes carry an access list of Windows accounts'; Write-Host '0 passed, 0 failed, 1 skipped'; exit 0 }

$pwsh = (Get-Process -Id $PID).Path
$git = (Get-Command git -ErrorAction Stop).Source
$ssh = (Get-Command ssh -ErrorAction SilentlyContinue)
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-6242-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$root = Join-Path $scratch 'gate'
$seen = Join-Path $scratch 'seen'
$bare = Join-Path $scratch 'origin.git'
$work = Join-Path $scratch 'work'
$broker = $null
# GitHub's answers for the Deployments to Content: the asks, newest first,
# and the ids of those that have a status.
$hub = [hashtable]::Synchronized(@{ Asks = @(); Said = @(); Ended = @(); Heads = @(); Down = $false; Stop = $false; Ready = $false })
$utf8 = New-Object Text.UTF8Encoding($false)

# Until $test is true or $seconds pass; returns whether it came true.
function Wait-Until([scriptblock]$test, [int]$seconds = 60) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) { if (& $test) { return $true }; Start-Sleep -Milliseconds 100 }
    return [bool](& $test)
}
# A step the rest stands on: when it fails, the run stops and says why.
function Must([string]$what, [bool]$cond) { Yes $what $cond; if (-not $cond) { throw ('stopped at: ' + $what) } }
# A caller's thread appends to its output file a line at a time, and the
# broker writes gate.log, while this reads them. File.ReadAllText will not
# share a file with a writer, so it is opened here letting others write (#7910).
function Read-Text([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return '' }
    $fs = [IO.FileStream]::new($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try { return ([IO.StreamReader]::new($fs)).ReadToEnd() } finally { $fs.Dispose() }
}

# Git's trace (GIT_TRACE2_EVENT) as one row a process, in the order they
# began: when, for how long by git's own clock, how deep under the git the
# broker started, and its words without this run's folders. A child's row
# (Child) is how long its parent had it, so the time Windows took to start
# it is that less the child's own row.
function Get-GitTimes([string]$text) {
    $rows = [ordered]@{}
    foreach ($l in $text -split "`r?`n") {
        if ($l -notmatch '^\{.*\}$') { continue }
        $e = $l | ConvertFrom-Json
        $key = [string]$e.sid
        $child = $e.event -in 'child_start', 'child_exit'
        if ($child) { $key += '#' + $e.child_id }
        if ($e.event -in 'start', 'child_start') {
            $words = (@($e.argv) -join ' ').Replace('\', '/').Replace($scratch.Replace('\', '/') + '/', '')
            $rows[$key] = [pscustomobject]@{ At = ([DateTime]$e.time).ToUniversalTime(); Ms = $null; Depth = ([string]$e.sid).Split('/').Count - 1; Child = $child; What = $words }
        }
        elseif ($e.event -eq 'atexit' -and $rows.Contains($key)) { $rows[$key].Ms = [int](1000 * $e.t_abs) }
        elseif ($e.event -eq 'child_exit' -and $rows.Contains($key)) { $rows[$key].Ms = [int](1000 * $e.t_rel) }
    }
    return @($rows.Values | Sort-Object At)
}
function Format-GitTime($r) { return ('{0} {1}{2} {3}{4}' -f $r.At.ToString('HH:mm:ss.fff'), ('  ' * $r.Depth), $(if ($null -ne $r.Ms) { '' + $r.Ms + ' ms' } else { 'not ended' }), $(if ($r.Child) { 'waited on: ' } else { '' }), $r.What) }

# Every 2 s: the processors' time each process took since the last sample,
# the five that took most, and the disk's queue and time a transfer. It runs
# in a runspace of its own, since thread jobs run five at a time and the
# callers need them.
$sampler = {
    param($machine)
    $disk = @()
    try { $disk = @('Current Disk Queue Length', 'Avg. Disk sec/Transfer' | ForEach-Object { [Diagnostics.PerformanceCounter]::new('PhysicalDisk', $_, '_Total', $true) }) }
    catch { $machine.Lines.Enqueue('the disk''s counters could not be read: ' + $_.Exception.Message) }
    $was = $null
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not $machine.Stop) {
        $now = @{}
        $unread = 0
        foreach ($p in [Diagnostics.Process]::GetProcesses()) {
            if ($p.Id -eq 0) { $p.Dispose(); continue }   # Idle
            try { $now['' + $p.Id + ' ' + $p.ProcessName] = $p.TotalProcessorTime.TotalMilliseconds } catch { $unread++ } finally { $p.Dispose() }
        }
        $ms = [Math]::Max(1, $clock.ElapsedMilliseconds)
        $clock.Restart()
        if ($was) {
            $took = @(foreach ($k in $now.Keys) { [pscustomobject]@{ Name = $k.Split(' ', 2)[1] + ' ' + $k.Split(' ', 2)[0]; Cores = ($now[$k] - [double]$was[$k]) / $ms } }) | Sort-Object Cores -Descending
            $line = '{0} {1:N1} of {2} cores: {3}' -f [DateTime]::UtcNow.ToString('HH:mm:ss.fff'), ($took | Measure-Object Cores -Sum).Sum, [Environment]::ProcessorCount, (@($took | Select-Object -First 5 | ForEach-Object { '{0} {1:N2}' -f $_.Name, $_.Cores }) -join ', ')
            if ($disk) { $line += '; disk queue {0:N0}, {1:N1} ms a transfer' -f $disk[0].NextValue(), (1000 * $disk[1].NextValue()) }
            $machine.Lines.Enqueue($line + '; ' + $unread + ' processes not read')
        }
        $was = $now
        Start-Sleep -Seconds 2
    }
}
$machine = [hashtable]::Synchronized(@{ Stop = $false; Lines = (New-Object 'Collections.Concurrent.ConcurrentQueue[string]') })
$watching = $null
$gitTrace = Join-Path $scratch 'git-trace.txt'

# One caller through Gate.ps1, as sshd's forced command starts it, in the
# background: each line it prints goes to <name>.out as it comes, its
# mark (its number and when it began, tests\OwnProcesses.ps1) to <name>.mark
# and its exit code to <name>.code.
$callerBlock = {
    param($pwsh, $gate, $line, $out)
    $si = New-Object Diagnostics.ProcessStartInfo($pwsh)
    foreach ($a in '-NoProfile', '-NonInteractive', '-File', $gate) { $si.ArgumentList.Add($a) }
    $si.Environment['SSH_ORIGINAL_COMMAND'] = $line
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.RedirectStandardOutput = $true
    $si.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($si)
    [IO.File]::WriteAllText($out + '.mark', ('{0}@{1}' -f $p.Id, $p.StartTime.ToUniversalTime().Ticks))
    $err = $p.StandardError.ReadToEndAsync()
    while ($null -ne ($l = $p.StandardOutput.ReadLine())) { [IO.File]::AppendAllText($out, $l + "`n") }
    $p.WaitForExit()
    [void]$err.Wait(5000)
    if ($err.Result) { [IO.File]::AppendAllText($out, 'STDERR ' + $err.Result + "`n") }
    [IO.File]::WriteAllText($out + '.code', [string]$p.ExitCode)
}
function Start-Caller([string]$name, [string]$line) {
    $out = Join-Path $scratch $name
    return (Start-ThreadJob -ScriptBlock $callerBlock -ArgumentList $pwsh, (Join-Path $root 'Gate.ps1'), $line, $out)
}
function Out-Of([string]$name) { return (Read-Text (Join-Path $scratch $name)) }
function Code-Of([string]$name) { $t = Read-Text (Join-Path $scratch ($name + '.code')); if ($t) { return [int]$t } else { return $null } }
function Order { return @((Read-Text (Join-Path $seen 'order.txt')) -split "`r?`n" | Where-Object { $_ }) }
function Ping {
    $env:SSH_ORIGINAL_COMMAND = 'ping'
    try { $o = @(& $pwsh -NoProfile -NonInteractive -File (Join-Path $root 'Gate.ps1') 2>&1 | ForEach-Object { "$_" }); return [pscustomobject]@{ Out = $o; Code = $LASTEXITCODE } }
    finally { Remove-Item Env:SSH_ORIGINAL_COMMAND -ErrorAction SilentlyContinue }
}

try {
    foreach ($d in $root, $seen, $work) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    # ---- reading a file while a caller's thread writes it --------------------
    $busy = Join-Path $scratch 'busy'
    $held = [IO.FileStream]::new($busy, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try {
        $held.Write([byte[]](0x6f, 0x6e, 0x65, 0x0a), 0, 4); $held.Flush()
        $readBusy = $null
        try { $readBusy = Read-Text $busy } catch { $readBusy = $_.Exception.Message }
        Must 'a caller''s output is read while its thread holds the file open to append' ($readBusy -ceq "one`n")
    } finally { $held.Dispose() }
    $seenFwd = $seen.Replace('\', '/')
    # ---- the scratch main: verbs.json and two stand-in verbs ----------------
    # Hold runs until its <name>.go appears, as a content build holds the
    # lane; Note runs at once. Each writes "<name> started" in order.txt.
    $verbs = [ordered]@{
        issue = 6242; what = 'stand-in verbs'; text = '^[a-z ]{0,40}$'
        verbs = [ordered]@{
            Hold = [ordered]@{ script = 'scripts/t/Hold.ps1'; reads = @(); timeoutMinutes = 5; fixed = @(); params = [ordered]@{ Name = '^[a-z]{1,10}$' } }
            Note = [ordered]@{ script = 'scripts/t/Note.ps1'; reads = @(); timeoutMinutes = 5; fixed = @(); params = [ordered]@{ Name = '^[a-z]{1,10}$' } }
            Peek = [ordered]@{ script = 'scripts/t/Hold.ps1'; reads = @(); timeoutMinutes = 5; fixed = @(); onlyReads = $true; params = [ordered]@{ Name = '^[a-z]{1,10}$' } }
            'Build-Content' = [ordered]@{ script = 'scripts/t/Hold.ps1'; reads = @(); timeoutMinutes = 5; fixed = @(); params = [ordered]@{ Name = '^[a-z]{1,10}$'; Stations = 'switch'; Limited = 'switch'; Queued = '^[0-9a-f]{40}$' } }
        }
    }
    New-Item -ItemType Directory -Path (Join-Path $work 'scripts\vps\gate'), (Join-Path $work 'scripts\t') -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $work 'scripts\vps\gate\verbs.json'), ($verbs | ConvertTo-Json -Depth 6), $utf8)
    $started = 'Add-Content -LiteralPath ''' + $seenFwd + '/order.txt'' -Value ($Name + '' started'')'
    [IO.File]::WriteAllText((Join-Path $work 'scripts\t\Hold.ps1'), ("param([string]`$Name, [switch]`$Stations, [switch]`$Limited, [string]`$Queued)`n" + $started + "`nwhile (-not (Test-Path -LiteralPath ('" + $seenFwd + "/' + `$Name + '.go'))) { Start-Sleep -Milliseconds 100 }`nWrite-Output ('ran ' + `$Name)`n"), $utf8)
    [IO.File]::WriteAllText((Join-Path $work 'scripts\t\Note.ps1'), ("param([string]`$Name)`n" + $started + "`nWrite-Output ('ran ' + `$Name)`n"), $utf8)
    $g = { param([string[]]$a) & $git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false -c core.autocrlf=false @a 2>&1 | Out-Null; if ($LASTEXITCODE) { throw ('git ' + ($a -join ' ') + ' ended ' + $LASTEXITCODE) } }
    & $g @('init', '-q', '--bare', '-b', 'main', $bare)
    & $g @('-C', $work, 'init', '-q', '-b', 'main')
    & $g @('-C', $work, 'add', '-A')
    & $g @('-C', $work, 'commit', '-qm', 'stand-in verbs')
    & $g @('-C', $work, 'push', '-q', $bare, 'main')

    # ---- the stand-in for GitHub ---------------------------------------------
    $free = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $free.Start(); $port = $free.LocalEndpoint.Port; $free.Stop()
    [void](Start-ThreadJob -ArgumentList $hub, $port -ScriptBlock {
        param($hub, $port)
        $l = [Net.HttpListener]::new()
        $l.Prefixes.Add("http://localhost:$port/")
        $l.Start()
        $hub.Ready = $true
        while (-not $hub.Stop) {
            $c = $l.GetContext()
            $at = $c.Request.Url.AbsolutePath
            $body = '[]'
            if ($hub.Down) { $c.Response.StatusCode = 503 }
            elseif ($at -eq '/deployments') { $body = ConvertTo-Json @($hub.Asks) -Depth 4 }
            elseif ($at -eq '/git/matching-refs/heads/gh-readonly-queue/main/') { $body = ConvertTo-Json @($hub.Heads | ForEach-Object { @{ ref = 'refs/heads/gh-readonly-queue/main/pr-1-' + $_; object = @{ sha = $_ } } }) -Depth 4 }
            elseif ($at -match '^/deployments/(\d+)/statuses$' -and $hub.Ended -contains [int]$Matches[1]) { $body = '[{"state":"success"}]' }
            elseif ($at -match '^/deployments/(\d+)/statuses$' -and $hub.Said -contains [int]$Matches[1]) { $body = '[{"state":"in_progress"}]' }
            $b = [Text.Encoding]::UTF8.GetBytes($body)
            $c.Response.ContentType = 'application/json'
            $c.Response.OutputStream.Write($b, 0, $b.Length)
            $c.Response.Close()
        }
    })
    Must 'the stand-in for GitHub answers' (Wait-Until { $hub.Ready } 30)

    # ---- the gate, as Install-Gate lays it out, for this account -------------
    foreach ($n in 'Gate.ps1', 'GateBroker.ps1', 'GateRules.ps1') { Copy-Item -LiteralPath (Join-Path $Repo "scripts\vps\gate\$n") -Destination $root }
    $cfg = [ordered]@{
        git = $git; remote = ('file:///' + $bare.Replace('\', '/')); pwsh = $pwsh
        ssh = $(if ($ssh) { $ssh.Source } else { 'ssh' })
        deploySid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        commit = 'test-6242'
        api = "http://localhost:$port"
    }
    [IO.File]::WriteAllText((Join-Path $root 'gate.json'), ($cfg | ConvertTo-Json), $utf8)
    $log = Join-Path $root 'log\gate.log'
    $bsi = New-Object Diagnostics.ProcessStartInfo($pwsh)
    foreach ($a in '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $root 'GateBroker.ps1'), '-Root', $root) { $bsi.ArgumentList.Add($a) }
    $bsi.UseShellExecute = $false
    $bsi.CreateNoWindow = $true
    $bsi.Environment['GIT_TRACE2_EVENT'] = $gitTrace
    $watching = [powershell]::Create()
    [void]$watching.AddScript($sampler.ToString()).AddArgument($machine)
    $watched = $watching.BeginInvoke()
    $broker = [Diagnostics.Process]::Start($bsi)
    $up = Wait-Until { (Read-Text $log) -match 'BROKER takes callers in turn' -and (Read-Text $log) -match 'BROKER read lane started' } 40
    Must 'the broker starts, with its read lane and the lane that takes callers in turn' $up

    if ($Part -eq 'Turns') {
        # ---- 1. a verb holds the lane --------------------------------------------
        $asked = [Diagnostics.Stopwatch]::StartNew()
        [void](Start-Caller 'a' 'Hold -Name a')
        $aRuns = Wait-Until { (Order) -contains 'a started' } 60
        $firstVerb = $asked.ElapsedMilliseconds
        Must 'a verb that holds the lane runs' $aRuns
        $p = Ping
        $pinged = $p.Out -join "`n"
        Yes '  and a ping beside it, through the read lane, says what it runs' ($p.Code -eq 0 -and $pinged -match '\| GATE RUNS Hold -Name a \(run [0-9a-f-]+, since [0-9:]+ UTC\)')

        # ---- 2. two verbs asked while it runs ------------------------------------
        [void](Start-Caller 'b' 'Note -Name b')
        # Every line comes to the read lane first, and it takes its callers in
        # turn too, so a caller can say it waits there before it waits here.
        $bWaits = Wait-Until { (Out-Of 'b') -match 'waits its turn: the gate runs' } 40
        Must 'the next caller is in line' $bWaits
        [void](Start-Caller 'c' 'Note -Name c')
        $cWaits = Wait-Until { (Out-Of 'c') -match 'waits its turn: the gate runs' } 40
        Yes 'a verb asked while it runs says it waits its turn, and for what' ($bWaits -and (Out-Of 'b') -match '(?m)^\| waits its turn: the gate runs Hold -Name a \(run [0-9a-f-]+, since [0-9:]+ UTC\)$')
        Yes '  and the next says one more waits before it' ($cWaits -and (Out-Of 'c') -match '(?m)^\| waits its turn: the gate runs Hold -Name a \(run [^)]+\), and 1 more wait before this one$')
        Yes '  and neither runs while it does' ((@(Order) -join ',') -eq 'a started')
        $p = Ping
        Yes '  and a ping says two wait their turn' ($p.Code -eq 0 -and ($p.Out -join "`n") -match 'GATE RUNS Hold -Name a \(run [^)]+\), and 2 more wait their turn')

        # ---- 3. a caller that goes away while it waits ---------------------------
        [void](Start-Caller 'd' 'Note -Name d')
        $dWaits = Wait-Until { (Out-Of 'd') -match 'waits its turn: the gate runs [^\n]*, and 2 more wait before this one' } 40
        Must 'a third waits behind two' $dWaits
        Stop-MarkedProcess (Read-Text (Join-Path $scratch 'd.mark'))
        [void](Wait-Until { $null -ne (Code-Of 'd') } 30)

        # ---- the hold ends: the line runs in turn --------------------------------
        [IO.File]::WriteAllText((Join-Path $seen 'a.go'), 'go')
        $through = Wait-Until { $null -ne (Code-Of 'a') -and $null -ne (Code-Of 'b') -and $null -ne (Code-Of 'c') -and (Read-Text $log) -match 'GONE ' } 60
        Yes 'once it ends, the line runs through' $through
        Yes '  in the order it was asked, with nothing run for the caller that went away' ((@(Order) -join ',') -eq 'a started,b started,c started')
        foreach ($n in 'a', 'b', 'c') { Yes "  $n ends 0 and printed its run" ((Code-Of $n) -eq 0 -and (Out-Of $n) -match "(?m)^\| ran $n$" -and (Out-Of $n) -match '(?m)^@END 0$') }
        Yes '  and a caller that waited is told its turn came before its run starts' ((Out-Of 'b') -match '(?s)waits its turn.*\| its turn has come.*\| gate run ')
        Yes 'gate.log says nothing was run for the caller that went away' ((Read-Text $log) -match 'GONE a caller went away while it waited its turn; nothing was run for it')
        Yes 'gate.log says how long each git step and each verb took (#8859)' ((Read-Text $log) -match '(?m)^\S+ STEP git fetch --quiet --depth 1 --no-tags origin \S+ ended 0 after \d+ ms\r?$' -and (Read-Text $log) -match '(?m)^\S+ STEP pwsh .*Hold\.ps1 -Name a ended 0 after \d+ ms\r?$')
        $times = @(Get-GitTimes (Read-Text $gitTrace))
        $own = @($times | Where-Object { -not $_.Child -and $_.Depth -eq 0 -and $null -ne $_.Ms })
        Yes 'git''s trace times the git steps gate.log does not name too (#10006)' (@($own | Where-Object { $_.What -match ' rev-parse refs/remotes/origin/main$' }).Count -gt 0 -and @($own | Where-Object { $_.What -match ' cat-file blob \S+verbs\.json$' }).Count -gt 0 -and @($own | Where-Object { $_.What -match ' clone ' }).Count -eq 2)
        Yes '  and the samples say which processes had the processor' (@($machine.Lines.ToArray() | Where-Object { $_ -match ' of \d+ cores: \S+ \d+ ' }).Count -gt 0)
        Write-Host ('the first verb started ' + $firstVerb + ' ms after it was asked; git''s slowest of ' + $own.Count + ' until the line was through: ' + (Format-GitTime ($own | Sort-Object Ms -Descending | Select-Object -First 1)))

        $clones = 0
        foreach ($step in $own) {
            Write-Host (Format-GitTime $step)
            if ($step.What -match ' clone ') { $clones++ }
            if ($clones -eq 2) { break }
        }

        # ---- 4. nothing runs -----------------------------------------------------
        $p = Ping
        Yes 'once the line is through, a ping says nothing runs and nobody waits' ($p.Code -eq 0 -and ($p.Out -join "`n") -match '(?m)^\| GATE RUNS nothing that changes the box now$' -and ($p.Out -join "`n") -notmatch 'wait their turn')

        # ---- 5. a read holds the read lane ---------------------------------------
        [void](Start-Caller 'r' 'Peek -Name r')
        Must 'a read that holds the read lane runs' (Wait-Until { (Order) -contains 'r started' } 60)
        [void](Start-Caller 'p' 'ping')
        $pWaits = Wait-Until { (Out-Of 'p') -match 'waits its turn: the read lane runs' } 40
        Yes 'a ping asked while it runs says it waits its turn, and for what' ($pWaits -and (Out-Of 'p') -match '(?m)^\| waits its turn: the read lane runs Peek -Name r \(run [0-9a-f-]+, since [0-9:]+ UTC\)$')
        [void](Start-Caller 'e' 'Note -Name e')
        $eWaits = Wait-Until { (Out-Of 'e') -match 'waits its turn: the read lane runs' } 40
        Yes '  and so does a verb that changes the box, one more waiting before it' ($eWaits -and (Out-Of 'e') -match '(?m)^\| waits its turn: the read lane runs Peek -Name r \(run [^)]+\), and 1 more wait before this one$')
        # Past Gate.ps1's 20 seconds to connect: before 13 Dec both were refused here.
        Start-Sleep -Seconds 22
        Yes '  and neither is refused while it waits' ($null -eq (Code-Of 'p') -and $null -eq (Code-Of 'e') -and (Out-Of 'p') -notmatch '@REFUSED' -and (Out-Of 'e') -notmatch '@REFUSED')
        [IO.File]::WriteAllText((Join-Path $seen 'r.go'), 'go')
        $readThrough = Wait-Until { $null -ne (Code-Of 'r') -and $null -ne (Code-Of 'p') -and $null -ne (Code-Of 'e') } 90
        Yes 'once the read ends, the ping and the verb are answered in turn' $readThrough
        Yes '  the read ends 0' ((Code-Of 'r') -eq 0 -and (Out-Of 'r') -match '(?m)^\| ran r$')
        Yes '  the ping says the gate is ready, after its turn came' ((Code-Of 'p') -eq 0 -and (Out-Of 'p') -match '(?s)\| its turn has come.*\| GATE READY')
        Yes '  and the verb runs on the other lane and ends 0' ((Code-Of 'e') -eq 0 -and (Out-Of 'e') -match '(?m)^\| ran e$' -and ((@(Order) -join ',') -match 'r started,e started$'))
    } else {
        # ---- 6. a trial lets what waits go first, then runs to its end ----------
        $ask = { param([int]$id, $more) $p = @{ content = 'a' * 64; server = 'dev' }; if ($more) { $p += $more }; return @{ id = $id; task = 'deploy'; payload = $p } }
        $go = { param([string]$n) [IO.File]::WriteAllText((Join-Path $seen ($n + '.go')), 'go') }
        $since = { param([string]$n) $o = @(Order); return ($o[([Math]::Max(0, [Array]::IndexOf($o, $n + ' started')))..($o.Count - 1)] -join ',') }
        $count = { param([string]$n) @(Order | Where-Object { $_ -eq ($n + ' started') }).Count }
        $qa = 'a' * 40; $qb = 'b' * 40
        # As on 22 Dec: a build holds the lane, a trial comes, and main's ask
        # is on GitHub, where only the deploy agent reads it. A queued merge's
        # ask whose group is not in the queue holds nothing up.
        [void](Start-Caller 'ha' 'Hold -Name ha')
        Must 'a verb holds the lane again' (Wait-Until { (Order) -contains 'ha started' } 60)
        [void](Start-Caller 'ta' 'Build-Content -Stations -Name ta')
        Must 'a trial waits in line' (Wait-Until { (Out-Of 'ta') -match 'waits its turn: the gate runs' } 40)
        $hub.Asks = @((& $ask 12 @{ queued = $qb }), (& $ask 11), (& $ask 10))
        & $go 'ta'; & $go 'ha'
        Yes 'a trial whose turn comes while main''s ask has no answer yet steps behind it, and says so' (Wait-Until { (Out-Of 'ta') -match '(?m)^\| steps behind the content build a release asked for \(Deployment 11\), which the deploy agent has yet to bring here; it lets the builds that waited go first, then runs to its end, and builds asked after this wait behind it$' } 60)
        Yes '  and not behind the ask of a merge whose group is not in the queue' ((Out-Of 'ta') -notmatch 'Deployment 12' -and (Out-Of 'ta') -notmatch 'more build')
        [void](Start-Caller 'na' 'Note -Name na')
        Yes '  others run meanwhile' ((Wait-Until { $null -ne (Code-Of 'na') } 60) -and (Code-Of 'na') -eq 0)
        $p = Ping
        Yes '  and a ping says it stands there' (($p.Out -join "`n") -match '(?m)^\| GATE RUNS nothing that changes the box now, and 1 behind the builds that waited before it$')
        # The agent takes ask 11 and brings its build.
        $hub.Said = @(11)
        [void](Start-Caller 'ma' 'Build-Content -Name ma')
        Must '  main''s build runs before it' (Wait-Until { (Order) -contains 'ma started' } 60)
        # Main asks again while its build runs, and one more waits in line.
        $hub.Asks = @((& $ask 13)) + $hub.Asks
        [void](Start-Caller 'nb' 'Note -Name nb')
        [void](Wait-Until { (Out-Of 'nb') -match 'waits its turn: the gate runs' } 40)
        & $go 'ma'
        Yes '  then it runs, though ask 11''s build is still being put up, and a newer ask waits behind it' ((Wait-Until { $null -ne (Code-Of 'ta') } 60) -and (Code-Of 'ta') -eq 0 -and (Out-Of 'ta') -match '(?m)^\| ran ta$' -and (Out-Of 'ta') -match '(?m)^\| the builds that waited before it have ended; it runs now, to its end$' -and (Out-Of 'ta') -notmatch 'Deployment 13')
        $ok = (Wait-Until { $null -ne (Code-Of 'nb') } 60)
        $ran = & $since 'ha'
        Yes ('  in that order' + $(if ($ran -ne 'ha started,na started,ma started,ta started,nb started') { ' (the gate ran: ' + $ran + ')' } else { '' })) ($ok -and $ran -eq 'ha started,na started,ma started,ta started,nb started')
        $hub.Said = @(); $hub.Ended = @(10, 11, 13)

        # A steady stream (#10833): main's build is in line behind the trial when
        # its turn comes, and builds keep coming while that build runs: another of
        # main's, a held merge's, and an ask on GitHub. None goes before the trial.
        $hub.Heads = @($qa)
        [void](Start-Caller 'hc' 'Hold -Name hc')
        Must 'a verb holds the lane once more' (Wait-Until { (Order) -contains 'hc started' } 60)
        & $go 'tc'; & $go 'mx'; & $go 'my'
        [void](Start-Caller 'tc' 'Build-Content -Stations -Name tc')
        [void](Wait-Until { (Out-Of 'tc') -match 'waits its turn: the gate runs' } 40)
        [void](Start-Caller 'mc' 'Build-Content -Name mc')
        Must 'main''s build waits in line behind a trial' (Wait-Until { (Out-Of 'mc') -match 'waits its turn: the gate runs [^\n]*, and 1 more wait before this one' } 40)
        & $go 'hc'
        Yes 'a trial steps behind a build in line before it' (Wait-Until { (Out-Of 'tc') -match '(?m)^\| steps behind the content build a release waits for, which is in line here; it lets the builds that waited go first' } 60)
        Must '  which runs' (Wait-Until { (Order) -contains 'mc started' } 60)
        [void](Start-Caller 'mx' 'Build-Content -Name mx')
        [void](Wait-Until { (Out-Of 'mx') -match 'waits its turn: the gate runs' } 40)
        [void](Start-Caller 'my' ('Build-Content -Queued ' + $qa + ' -Name my'))
        [void](Wait-Until { (Out-Of 'my') -match 'waits its turn: the gate runs' } 40)
        $hub.Asks = @((& $ask 14)) + $hub.Asks
        & $go 'mc'
        Yes 'builds asked after a trial let what waited go first do not go before it: it runs next, to its end' ((Wait-Until { $null -ne (Code-Of 'tc') } 60) -and (Code-Of 'tc') -eq 0 -and (Out-Of 'tc') -notmatch 'still steps behind')
        $ok = (Wait-Until { $null -ne (Code-Of 'my') } 60) -and (Code-Of 'mx') -eq 0 -and (Code-Of 'my') -eq 0
        $ran = & $since 'hc'
        Yes ('  and they run after it, in the order they came' + $(if ($ran -ne 'hc started,mc started,tc started,mx started,my started') { ' (the gate ran: ' + $ran + ')' } else { '' })) ($ok -and $ran -eq 'hc started,mc started,tc started,mx started,my started')
        $hub.Ended = @($hub.Ended) + 14

        # ---- 7. a merge group's build goes first too (#9130) ---------------------
        # A trial's turn comes while a merge the queue holds has asked for its build.
        $hub.Asks = @((& $ask 21 @{ queued = $qa })) + $hub.Asks
        [void](Start-Caller 'hq' 'Hold -Name hq')
        Must 'a verb holds the lane for the queued merge''s turn' (Wait-Until { (Order) -contains 'hq started' } 60)
        [void](Start-Caller 'tq' 'Build-Content -Stations -Name tq')
        [void](Wait-Until { (Out-Of 'tq') -match 'waits its turn: the gate runs' } 40)
        & $go 'tq'; & $go 'hq'
        Yes 'a trial steps behind the ask of a merge the queue holds, and says so' (Wait-Until { (Out-Of 'tq') -match '(?m)^\| steps behind the content build of a merge the merge queue holds \(Deployment 21\), which the deploy agent has yet to bring here; it lets the builds that waited go first' } 60)
        $hub.Said = @(21)
        & $go 'mq'
        [void](Start-Caller 'mq' ('Build-Content -Queued ' + $qa + ' -Name mq'))
        $ok = (Wait-Until { $null -ne (Code-Of 'tq') } 60) -and (Code-Of 'tq') -eq 0 -and (Code-Of 'mq') -eq 0
        $ran = & $since 'hq'
        Yes ('  and runs once that merge''s build has ended' + $(if ($ran -ne 'hq started,mq started,tq started') { ' (the gate ran: ' + $ran + ')' } else { '' })) ($ok -and $ran -eq 'hq started,mq started,tq started')
        $hub.Said = @(); $hub.Ended = @($hub.Ended) + 21

        # A trial that runs is never ended: a release's build and a held merge's
        # that come into line wait behind it. A limited measurement is a trial too.
        [void](Start-Caller 'te' 'Build-Content -Limited -Name te')
        Must 'a limited measurement runs' (Wait-Until { (Order) -contains 'te started' } 60)
        # Each caller is its own process, so the next starts only once this one
        # is in line: the gate takes them in the order they come.
        [void](Start-Caller 'me' 'Build-Content -Name me')
        Must '  a release''s build comes into line' (Wait-Until { (Out-Of 'me') -match 'waits its turn: the gate runs' } 40)
        [void](Start-Caller 'mf' ('Build-Content -Queued ' + $qa + ' -Name mf'))
        Must '  and a held merge''s behind it' (Wait-Until { (Out-Of 'mf') -match 'waits its turn: the gate runs [^\n]*, and 1 more wait before this one' } 40)
        Start-Sleep -Seconds 12
        Yes 'a running trial is not ended when a release''s build or a held merge''s comes into line' ((& $count 'te') -eq 1 -and $null -eq (Code-Of 'te') -and (Out-Of 'te') -notmatch 'the gate ended it' -and (Order) -notcontains 'me started')
        & $go 'te'; & $go 'me'; & $go 'mf'
        $ok = (Wait-Until { $null -ne (Code-Of 'mf') } 60) -and (Code-Of 'te') -eq 0 -and (Code-Of 'me') -eq 0 -and (Code-Of 'mf') -eq 0
        $ran = & $since 'te'
        Yes ('  it ends, and they run after it' + $(if ($ran -ne 'te started,me started,mf started') { ' (the gate ran: ' + $ran + ')' } else { '' })) ($ok -and $ran -eq 'te started,me started,mf started')

        # An ask a trial let go first that the agent answers with no turn here
        # (made inactive by a newer ask) frees it within a minute of an empty line.
        [void](Start-Caller 'hg' 'Hold -Name hg')
        Must 'a verb holds the lane for the last trial' (Wait-Until { (Order) -contains 'hg started' } 60)
        [void](Start-Caller 'tg' 'Build-Content -Stations -Name tg')
        [void](Wait-Until { (Out-Of 'tg') -match 'waits its turn: the gate runs' } 40)
        $hub.Asks = @((& $ask 22)) + $hub.Asks
        & $go 'tg'; & $go 'hg'
        Must 'the trial steps behind main''s ask' (Wait-Until { (Out-Of 'tg') -match 'steps behind the content build a release asked for \(Deployment 22\)' } 60)
        $hub.Ended = @($hub.Ended) + 22
        Yes 'once that ask is answered with no build, the trial runs within a minute of an empty line' ((Wait-Until { $null -ne (Code-Of 'tg') } 90) -and (Code-Of 'tg') -eq 0 -and (Out-Of 'tg') -match '(?m)^\| ran tg$')

        $hub.Down = $true
        [void](Start-Caller 'td' 'Build-Content -Stations -Name td')
        Yes 'when GitHub does not answer, a trial is refused with that reason and nothing runs' ((Wait-Until { $null -ne (Code-Of 'td') } 60) -and (Code-Of 'td') -eq 66 -and (Out-Of 'td') -match '(?m)^@REFUSED GitHub did not say whether a release waits.*Nothing was run\.' -and (Order) -notcontains 'td started')
        & $go 'md'
        [void](Start-Caller 'md' 'Build-Content -Name md')
        Yes '  and main''s build asks GitHub nothing' ((Wait-Until { $null -ne (Code-Of 'md') } 60) -and (Code-Of 'md') -eq 0)
    }
}
catch { Yes ('the run itself: ' + $_.Exception.Message) $false }
finally {
    if ($broker -and -not $broker.HasExited) { & (Get-WindowsPath 'System32\taskkill.exe') /T /F /PID $broker.Id 2>&1 | Out-Null }
    # Its next request, answered or not, lets the stand-in see it is to stop.
    $hub.Stop = $true
    if ($hub.Ready) { try { [void](Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 "http://localhost:$port/") } catch { Write-Host ('the stand-in for GitHub: ' + $_.Exception.Message) } }
    $machine.Stop = $true
    if ($watching) {
        try { [void]$watching.EndInvoke($watched) } catch { Write-Host ('the samples stopped: ' + $_.Exception.Message) }
        foreach ($e in $watching.Streams.Error) { Write-Host ('the samples: ' + $e) }
        $watching.Dispose()
    }
    if ($script:fail) {
        Write-Host '--- every git process the broker ran, by git''s own trace (UTC)'
        try { foreach ($r in Get-GitTimes (Read-Text $gitTrace)) { Write-Host (Format-GitTime $r) } } catch { Write-Host ('git''s trace could not be read: ' + $_.Exception.Message) }
        Write-Host '--- what had the machine, every 2 s (UTC)'
        foreach ($l in $machine.Lines.ToArray()) { Write-Host $l }
    }
    Get-Job | Remove-Job -Force -ErrorAction SilentlyContinue
    if ($script:fail) { foreach ($r in Get-ChildItem -LiteralPath (Join-Path $root 'runs') -Directory -ErrorAction SilentlyContinue) { Write-Host ('--- run ' + $r.Name); Get-Content -LiteralPath (Join-Path $r.FullName 'output.txt') -ErrorAction SilentlyContinue | Write-Host } }
    if ($script:fail -and (Test-Path -LiteralPath (Join-Path $root 'log\gate.log'))) { Write-Host '--- gate.log'; Get-Content -LiteralPath (Join-Path $root 'log\gate.log') | Write-Host }
    # Each caller's exit code with what it printed. One that printed no @END
    # and ended -1 was ended from outside, by Stop-Process or a kill (#7922):
    # Gate.ps1 always says how it ended unless its process is ended.
    if ($script:fail) { foreach ($n in 'a', 'b', 'c', 'd', 'r', 'p', 'e', 'ha', 'ta', 'na', 'ma', 'nb', 'hc', 'tc', 'mc', 'mx', 'my', 'hq', 'tq', 'mq', 'te', 'me', 'mf', 'hg', 'tg', 'td', 'md') { $c = Code-Of $n; Write-Host ("--- $n, " + $(if ($null -ne $c) { 'exit ' + $c } else { 'not ended' })); Write-Host (Out-Of $n) } }
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
