<#
  pwsh -NoProfile -File tests\test-5178-gate-handover.ps1

  #5178. Four Box-Run callers each see the old gate, ask for Update-Gate,
  ping once as soon as it answers, then run their own verb. Only the restart
  and the verbs are stand-ins. Each test uses a private pair of Windows
  pipes, a local file remote and the current account.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'OwnProcesses.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  Windows gate pipes require Windows account ACLs'; exit 0 }

$pwsh = Get-BoxPowerShell
$git = (Get-Command git -CommandType Application | Select-Object -First 1).Source
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts\vps\gate'
$tag = 'tw-5178-' + [guid]::NewGuid().ToString('N')
$temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$scratch = Join-Path $temp $tag
$root = Join-Path $scratch 'gate'
$main = Join-Path $scratch 'main'
$files = Join-Path $main 'scripts\vps\gate'
$children = [Collections.Generic.List[object]]::new()

function Start-Isolated([string]$File, [string[]]$Words, [string]$Line = '') {
    $si = [Diagnostics.ProcessStartInfo]::new($File)
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    $si.WorkingDirectory = $scratch
    $si.RedirectStandardOutput = $si.RedirectStandardError = $true
    foreach ($word in $Words) { $si.ArgumentList.Add($word) }
    foreach ($key in @($si.Environment.Keys)) {
        if ($key -like 'GIT_*') { [void]$si.Environment.Remove($key) }
    }
    $si.Environment['GIT_CONFIG_NOSYSTEM'] = '1'
    $si.Environment['GIT_CONFIG_GLOBAL'] = 'NUL'
    $si.Environment['GIT_ALLOW_PROTOCOL'] = 'file'
    $si.Environment['TW_5178'] = $scratch
    $si.Environment['SSH_ORIGINAL_COMMAND'] = $Line
    $p = [Diagnostics.Process]::Start($si)
    $children.Add($p)
    return @{ Process = $p; Out = $p.StandardOutput.ReadToEndAsync(); Err = $p.StandardError.ReadToEndAsync() }
}
function Receive-Answer($Run, [string]$What) {
    if (-not $Run.Process.WaitForExit(25000)) { throw "$What timed out" }
    $text = $Run.Out.Result
    if ($Run.Process.ExitCode -ne 0 -or $text -match '(?m)^@REFUSED') {
        throw "$What ended $($Run.Process.ExitCode) $text $($Run.Err.Result)"
    }
    return $text
}
function Start-Line([string]$Line) {
    Start-Isolated $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $root 'Gate.ps1')) $Line
}
function Start-Broker {
    Start-Isolated $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $root 'GateBroker.ps1'), '-Root', $root)
}
function Wait-Started([string]$Name) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not [IO.File]::Exists((Join-Path $scratch "$Name.started"))) {
        if ($clock.Elapsed.TotalSeconds -gt 60) { throw "$Name never started" }
        Start-Sleep -Milliseconds 50
    }
}
function Read-GateLog {
    # Let the broker append its next line even while this read holds the file.
    $stream = [IO.File]::Open($gateLog, 'Open', 'Read', 'ReadWrite')
    try { return [IO.StreamReader]::new($stream).ReadToEnd() }
    finally { $stream.Dispose() }
}
function Wait-Line([string]$Holds, [int]$Count) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    do {
        $ping = Receive-Answer (Start-Line 'ping') "queue check for $Holds"
        if ($ping -match "GATE RUNS $Holds .*and $Count more wait their turn") { return }
    } while ($clock.Elapsed.TotalSeconds -lt 50)
    throw "Expected $Count callers behind $Holds. Last ping $ping"
}
function Assert-Ping([string]$Answer, [string]$Version, [string]$Files) {
    $lines = $Answer -split '\r?\n'
    if ($lines -cnotcontains "| GATE FILES $Files" -or $Answer -notmatch "GATE READY, installed from $Version," -or
        $lines -cnotcontains '@END 0') { throw "Expected a $Version gate ping. Received $Answer" }
}

$silent = $null
$job = Enter-RunJob
try {
    [void][IO.Directory]::CreateDirectory($files)
    [void][IO.Directory]::CreateDirectory($root)
    foreach ($name in 'Gate.ps1', 'GateBroker.ps1', 'GateRules.ps1') {
        $text = [IO.File]::ReadAllText((Join-Path $source $name)).Replace('thornswood-gate', $tag)
        [IO.File]::WriteAllText((Join-Path $root $name), $text)
        [IO.File]::WriteAllText((Join-Path $files $name), $text)
    }
    [IO.File]::AppendAllText((Join-Path $files 'GateRules.ps1'), [Environment]::NewLine + '# New gate')
    . (Join-Path $root 'GateRules.ps1')
    $old = Get-ThornswoodGateFileLine $root
    $want = Get-ThornswoodGateFileLine $files
    if ($old -ceq $want) { throw 'The two gate versions must differ' }

    $standIn = @'
$ErrorActionPreference = 'Stop'
$Name = [IO.Path]::GetFileNameWithoutExtension($PSCommandPath)
$base = $env:TW_5178
[IO.File]::AppendAllText((Join-Path $base 'runs.txt'), $Name + [Environment]::NewLine)
if ($Name -eq 'Update-Gate') {
    [IO.File]::Copy((Join-Path $PSScriptRoot 'GateRules.ps1'), (Join-Path $base 'gate\GateRules.ps1'), $true)
}
if ($Name -in 'Hold', 'Update-Gate', 'Read-Held') {
    [IO.File]::WriteAllText((Join-Path $base "$Name.started"), 'ready')
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not [IO.File]::Exists((Join-Path $base "$Name.go"))) {
        if ($clock.Elapsed.TotalSeconds -gt 75) { throw "Wait for $Name expired" }
        Start-Sleep -Milliseconds 50
    }
}
Write-Output "ran $Name"
'@
    $names = 'Alpha', 'Bravo', 'Charlie', 'Delta'
    $verbs = @{}
    foreach ($name in @('Hold', 'Update-Gate', 'Read-Held') + $names) {
        $verbs[$name] = @{ script = "scripts/vps/gate/$name.ps1"; reads = @()
            timeoutMinutes = 2; fixed = @(); params = @{} }
        if ($name -eq 'Read-Held') { $verbs[$name].onlyReads = $true }
        [IO.File]::WriteAllText((Join-Path $files "$name.ps1"), $standIn)
    }
    [IO.File]::WriteAllText((Join-Path $files 'verbs.json'), (@{ verbs = $verbs } | ConvertTo-Json -Depth 6))

    foreach ($words in @(@('init', '-q', '-b', 'main'), @('add', '-A'),
        @('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Test gate'))) {
        $null = Receive-Answer (Start-Isolated $git (@('-C', $main) + $words)) "git $words"
    }
    $cfg = @{ git = $git; pwsh = $pwsh; remote = ([uri]$main).AbsoluteUri; ssh = 'unused'
        deploySid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value; commit = 'old' }
    $config = Join-Path $root 'gate.json'
    [IO.File]::WriteAllText($config, ($cfg | ConvertTo-Json))
    $broker = Start-Broker
    $hold = Start-Line 'Hold'
    Wait-Started 'Hold'
    $initial = foreach ($name in $names) { Start-Line 'ping' }
    foreach ($ping in $initial) { Assert-Ping (Receive-Answer $ping 'initial ping') 'old' $old }

    # One update waits behind an unrelated verb. Two arrive while it runs
    # and the last one arrives while the old broker finishes its read.
    $updates = @{ Alpha = Start-Line 'Update-Gate' }
    Wait-Line 'Hold' 1
    [IO.File]::WriteAllText((Join-Path $scratch 'Hold.go'), 'go')
    $null = Receive-Answer $hold 'Hold'
    Wait-Started 'Update-Gate'
    foreach ($name in $names[1..2]) { $updates[$name] = Start-Line 'Update-Gate' }
    Wait-Line 'Update-Gate' 2
    # Disk already holds the new file, but the process still runs the old one.
    Assert-Ping (Receive-Answer (Start-Line 'ping') 'while updating') 'old' $old
    $pinned = Start-Line ('Update-Gate -Commit ' + ('1' * 40))
    Wait-Line 'Update-Gate' 3
    # Connect but never supply LINE or read a reply. Waiting for this pipe
    # to drain would strand every caller until its owner went away.
    $silent = [IO.Pipes.NamedPipeClientStream]::new('.', $tag, [IO.Pipes.PipeDirection]::InOut)
    $silent.Connect(5000)
    Wait-Line 'Update-Gate' 4
    $reader = Start-Line 'Read-Held'
    Wait-Started 'Read-Held'
    [IO.File]::WriteAllText((Join-Path $scratch 'Update-Gate.go'), 'go')
    $gateLog = Join-Path $root 'log\gate.log'
    $clock = [Diagnostics.Stopwatch]::StartNew()
    do {
        if ($clock.Elapsed.TotalSeconds -gt 30) { throw 'The broker did not begin its handover' }
        Start-Sleep -Milliseconds 20
        $trace = Read-GateLog
    } until ($trace.Contains('BROKER finishing the current read before handover'))
    # The fourth caller reaches the read pipe after the update finished
    # writing, while an existing read still holds that lane. Wait for its
    # actual place in line, even on slow runners, then let the read finish.
    $updates.Delta = Start-Line 'Update-Gate'
    do {
        if ($clock.Elapsed.TotalSeconds -gt 30) { throw 'The last update could not join during a read' }
        Start-Sleep -Milliseconds 20
    } until ((Read-GateLog).Contains('BROKER queued a caller during handover'))
    if ($updates.Alpha.Process.HasExited) { throw 'Update answered while the old broker still runs a read' }
    [IO.File]::WriteAllText((Join-Path $scratch 'Read-Held.go'), 'go')
    $null = Receive-Answer $reader 'read already in progress'

    # Restart only after the old broker exits. Each completed update sends
    # its first ping immediately, even if no replacement has started yet.
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $pings = @{}
    $failures = [Collections.Generic.List[string]]::new()
    $replacement = $null
    while ($pings.Count -lt 4 -or -not $replacement) {
        if ($clock.Elapsed.TotalSeconds -gt 45) { throw 'Gate handover timed out' }
        foreach ($name in $names) {
            if (-not $pings.ContainsKey($name) -and $updates[$name].Process.HasExited) {
                try {
                    $answer = Receive-Answer $updates[$name] "$name Update-Gate"
                    if ($answer -notmatch '(?m)^@END 0\r?$') { throw "No success for $name. $answer" }
                    $pings[$name] = Start-Line 'ping'
                } catch {
                    # Still check the winning caller's ping if a follower failed.
                    $failures.Add($_.Exception.Message)
                    $pings[$name] = $null
                }
            }
        }
        if (-not $replacement -and $broker.Process.HasExited) {
            $null = Receive-Answer $broker 'old broker'
            $cfg.commit = 'new'
            [IO.File]::WriteAllText($config, ($cfg | ConvertTo-Json))
            $replacement = Start-Broker
        }
        Start-Sleep -Milliseconds 15
    }
    foreach ($name in $names) {
        if ($pings[$name]) {
            try { Assert-Ping (Receive-Answer $pings[$name] "$name first ping") 'new' $want }
            catch { $failures.Add($_.Exception.Message) }
        }
    }
    if ($failures.Count) { throw ($failures -join [Environment]::NewLine) }
    $trace = Read-GateLog
    if (-not $trace.Contains('REFUSED no complete request at handover')) { throw 'The incomplete caller did not reach handover' }
    $ended = $trace.IndexOf('BROKER handing over')
    if ($ended -lt 0 -or ([regex]::Matches($trace, 'JOIN Update-Gate \S+ 0')).Count -ne 3) {
        throw 'The three plain requests did not share the single handover'
    }
    if (-not $pinned.Process.WaitForExit(10000) -or $pinned.Process.ExitCode -ne 65 -or
        $pinned.Out.Result -notmatch '(?m)^@REFUSED ' -or $pinned.Out.Result -match 'shared Update-Gate') {
        throw 'A request naming another commit must never share success'
    }
    $runs = @{}
    foreach ($name in $names) { $runs[$name] = Start-Line $name }
    foreach ($name in $names) {
        $answer = Receive-Answer $runs[$name] $name
        if (($answer -split '\r?\n') -cnotcontains "| ran $name") { throw "Missing $name. $answer" }
    }
    $ran = [IO.File]::ReadAllLines((Join-Path $scratch 'runs.txt'))
    if ($ran.Count -ne 7 -or $ran[0] -cne 'Hold' -or $ran[1] -cne 'Update-Gate' -or $ran[2] -cne 'Read-Held' -or
        (($ran[3..6] | Sort-Object) -join ',') -cne ($names -join ',')) { throw "Unexpected verb order or repeats. $ran" }
    Write-Host 'PASS  Four callers saw old files, shared one update, reached main on their first ping and each ran once.'
} finally {
    if ($silent) { $silent.Dispose() }
    Stop-RunJob $job
    foreach ($child in $children) { $child.Dispose() }
    $target = [IO.Path]::GetFullPath($scratch)
    if ($target -ceq (Join-Path $temp $tag) -and [IO.Directory]::Exists($target)) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
}
