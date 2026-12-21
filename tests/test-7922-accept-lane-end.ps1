<#
  test-7922-accept-lane-end.ps1

      pwsh -NoProfile -File .\tests\test-7922-accept-lane-end.ps1

  #7922. The gate broker's lane that takes callers (GateBroker.ps1, -Lane
  accept) runs under $ErrorActionPreference Stop, in a try with no catch.
  When anything between a caller's connect and its "| waits its turn" line
  threw (making the pipe's next instance, or Step-Owed), the lane ended
  without a word in gate.log, and the caller it had taken was told nothing:
  its pipe was left unanswered, or closed under it. Why the lane ended was
  written only when the change lane next looked between turns, so a verb
  holding the change lane hid it, as in job 142249277345 on 30 Nov.

  This takes the lane's real block out of GateBroker.ps1 with PowerShell's
  parser and runs it here, in a runspace of its own, on .NET's own named
  pipe. Stand-ins: New-GatePipe (the real one makes the pipe through
  kernel32 for Windows' access list; here a plain pipe of the same name),
  Step-Owed and Log (a file). The change lane holds a verb, so a caller has
  to wait.

    A  nothing throws: the caller is told it waits its turn and for what,
       and goes in line; when the broker stops, the lane says it takes no
       more callers;
    B  the pipe's next instance cannot be made after a caller came: the
       caller is told the lane ended and nothing ran (@REFUSED, @END 65),
       gate.log names the exception at once, the caller is not put in line,
       and the lane's own error still carries it for the change lane;
    C  the same when Step-Owed throws.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$broker = Join-Path (Join-Path (Join-Path (Join-Path $repo 'scripts') 'vps') 'gate') 'GateBroker.ps1'
$ast = $L::ParseFile($broker, [ref]$null, [ref]$null)
$lane = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq "`$Lane -eq 'accept' -or `$Lane -eq 'readaccept'" }, $true))
Yes 'GateBroker.ps1 has one block for the lane that takes callers' ($lane.Count -eq 1)
if ($lane.Count -ne 1) { Write-Host "`n$($script:pass) passed, $($script:fail) failed"; exit 1 }
$block = $lane[0].Clauses[0].Item2.Extent.Text

# The lane's block, with its stand-ins, as a runspace runs it. -Fail names
# what throws: 'pipe' (the instance made after the first caller came) or
# 'owed' (Step-Owed taking a caller).
$runner = @'
param($Shared, $PipeName, $LogPath, $Fail, $Lane = 'accept')
$ErrorActionPreference = 'Stop'
$Utf8 = New-Object Text.UTF8Encoding($false)
$script:made = 0
function Log([string]$m) { [IO.File]::AppendAllText($LogPath, $m + "`n") }
function Step-Owed([int]$By, [string]$Key = 'Owed') {
    if ($Fail -eq 'owed' -and $By -gt 0) { throw 'stand-in: Step-Owed could not take its lock' }
    [Threading.Monitor]::Enter($Shared.TurnLock)
    try { $was = [int]$Shared[$Key]; $Shared[$Key] = $was + $By; return $was }
    finally { [Threading.Monitor]::Exit($Shared.TurnLock) }
}
function New-GatePipe([string]$Name, [uint32]$Instances = 1, [bool]$First = $true) {
    $script:made++
    if ($Fail -eq 'pipe' -and $script:made -eq 2) { throw 'stand-in: the next instance of the pipe could not be made' }
    return (New-Object IO.Pipes.NamedPipeServerStream($Name, [IO.Pipes.PipeDirection]::InOut, [IO.Pipes.NamedPipeServerStream]::MaxAllowedServerInstances, [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous))
}
'@ + "`n& " + $block + "`n"

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-7922-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null

# One caller against a lane started with -Fail $fail. The test's own reads
# are bounded so a lane that never answers fails here instead of hanging.
function Ask-Lane([string]$fail, [string]$lane = 'accept') {
    $name = 'ts-7922-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $log = Join-Path $T ($fail + '.log')
    $shared = [hashtable]::Synchronized(@{
        Stop = $false; Holds = 'Hold -Name a (run r1, since 12:00:00 UTC)'; Owed = 1
        TurnLock = (New-Object object); Line = (New-Object 'Collections.Concurrent.BlockingCollection[object]')
        ReadHolds = 'Get-Logs -Days 1 (run r2, since 12:01:00 UTC)'; ReadOwed = 1; ReadLine = (New-Object 'Collections.Concurrent.BlockingCollection[object]')
    })
    $ps = [powershell]::Create()
    [void]$ps.AddScript($runner).AddParameter('Shared', $shared).AddParameter('PipeName', $name).AddParameter('LogPath', $log).AddParameter('Fail', $fail).AddParameter('Lane', $lane)
    $run = $ps.BeginInvoke()
    $said = New-Object System.Collections.Generic.List[string]
    $client = New-Object IO.Pipes.NamedPipeClientStream('.', $name, [IO.Pipes.PipeDirection]::InOut)
    try {
        $client.Connect(15000)
        $reader = New-Object IO.StreamReader($client, (New-Object Text.UTF8Encoding($false)))
        foreach ($wait in 5000, 2000) {
            $t = $reader.ReadLineAsync()
            if (-not $t.Wait($wait)) { break }
            if ($null -eq $t.Result) { break }
            $said.Add($t.Result)
        }
    }
    catch { $said.Add('CLIENT ' + $_.Exception.Message) }
    $inLine = $shared.Line.Count
    $inReadLine = $shared.ReadLine.Count
    $shared.Stop = $true
    $ended = $run.AsyncWaitHandle.WaitOne(15000)
    $errors = (@($ps.Streams.Error | ForEach-Object { $_.ToString() }) + @($(if ($ps.InvocationStateInfo.Reason) { $ps.InvocationStateInfo.Reason.Message }))) -join ' '
    $client.Dispose()
    $left = $null
    while ($shared.Line.TryTake([ref]$left)) { $left.Pipe.Dispose() }
    while ($shared.ReadLine.TryTake([ref]$left)) { $left.Pipe.Dispose() }
    $ps.Dispose()
    return [pscustomobject]@{
        Said = @($said); InLine = $inLine; InReadLine = $inReadLine; Ended = $ended; Errors = $errors
        Log = $(if (Test-Path -LiteralPath $log) { [IO.File]::ReadAllText($log) } else { '' })
    }
}

try {
    # ---- A: nothing throws ---------------------------------------------------
    $a = Ask-Lane 'none'
    Yes 'A  a caller while a verb holds the lane is told it waits its turn, and for what' ($a.Said.Count -ge 1 -and $a.Said[0] -eq '| waits its turn: the gate runs Hold -Name a (run r1, since 12:00:00 UTC)')
    Yes '   and goes in line' ($a.InLine -eq 1)
    Yes '   and when the broker stops, the lane ends and says it takes no more callers' ($a.Ended -and $a.Log -match '(?m)^BROKER takes no more callers$')

    # ---- D: the same block takes the read lane's callers ---------------------
    $d = Ask-Lane 'none' 'readaccept'
    Yes 'D  a caller while a read holds the read lane is told it waits its turn, and for what' ($d.Said.Count -ge 1 -and $d.Said[0] -eq '| waits its turn: the read lane runs Get-Logs -Days 1 (run r2, since 12:01:00 UTC)')
    Yes '   and goes in the read lane''s line, not the other' ($d.InReadLine -eq 1 -and $d.InLine -eq 0)
    Yes '   and when the broker stops, it says the read lane takes no more callers' ($d.Ended -and $d.Log -match '(?m)^BROKER read lane takes no more callers$')

    foreach ($case in @(@('B', 'pipe', 'the next instance of the pipe could not be made'), @('C', 'owed', 'Step-Owed could not take its lock'))) {
        $r = Ask-Lane $case[1]
        $k = $case[0]
        Write-Host ('   (' + $k + ': the caller read ' + $(if ($r.Said.Count) { ($r.Said | ForEach-Object { '"' + $_ + '"' }) -join ', ' } else { 'nothing' }) + ')')
        Yes ($k + '  when ' + $case[2] + ', the caller is told the lane ended and nothing ran') ($r.Said.Count -ge 1 -and $r.Said[0] -match '^@REFUSED .*lane that takes callers ended.*Nothing was run' -and $r.Said[0].Contains($case[2]))
        Yes '   and its exit is the broker-not-there code, 65' ($r.Said.Count -ge 2 -and $r.Said[1] -eq '@END 65')
        Yes '   gate.log names the exception when it happens' ($r.Log -match ('(?m)^ERROR the lane that takes callers ended: .*' + [regex]::Escape($case[2])))
        Yes '   the caller is not put in line' ($r.InLine -eq 0)
        Yes '   the lane ends, and its own error still carries the exception for the change lane' ($r.Ended -and $r.Errors.Contains($case[2]))
    }
}
finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "`n$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
