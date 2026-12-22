<#
  test-4855-remove-says-why.ps1

      pwsh -NoProfile -File .\tests\test-4855-remove-says-why.ps1

  #4855. Keep-RunnerLogs.ps1, Watch-Services.ps1, Watch-Load.ps1 and
  Forecast-Storage.ps1 each take their task off the box with -Remove. Each ran
  schtasks /delete there and took any exit but 0 for a task that was not
  there, then ended 0. schtasks ends 1 for a task it may not delete as well,
  so a refused delete was told as "there was no task called ..." while the
  task kept running.

  Each script runs whole here, from a copy of scripts\vps, with one stand-in:
  Invoke-ThornswoodRemote, which in the real one sends the far side over ssh.
  The stand-in runs the far side's script with this PowerShell, behind
  stand-ins for Get-ScheduledTask and Unregister-ScheduledTask that act out
  the box a case names and change nothing. Refresh-RunnerFirewall.ps1
  (#4141) takes its task off the same way and is held here with them. For
  each:

    A  a task that is there and comes off: "the task is gone", exit 0, and
       only that task in the root folder was asked to come off;
    B  no task by that name in the root folder (one of the same name in
       another folder does not count): "there was no task called", exit 0;
    C  a removal Windows refuses (access denied): what Windows said, in a
       FAILED line, never "there was no task called", and exit 1;
    D  a task still there after a removal that raised no error: exit 1;
    E  a box that will not list its tasks: exit 1;
    F  a box ssh cannot reach (exit 255): exit 1.

  Nothing leaves this machine. Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4855-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = @{ M = $env:TS4855_MODE; D = $env:TS4855_DIR }
try {
    New-Item -ItemType Directory -Force -Path (Join-Path $T 'scripts') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts\vps') -Destination (Join-Path $T 'scripts\vps') -Recurse
    $vps = Join-Path $T 'scripts\vps'
    $env:TS4855_DIR = $T

    # The far side's tasks, as the case in TS4855_MODE has them. asked.txt
    # takes down each removal asked for, by name and folder.
    $prelude = @'
$global:mode = $env:TS4855_MODE
$global:asked = Join-Path $env:TS4855_DIR 'asked.txt'
$global:took = $false
function Get-ScheduledTask {
    [CmdletBinding()] param()
    if ($global:mode -eq 'nolist') { throw 'The RPC server is unavailable.' }
    $name = $env:TS4855_TASK
    $list = @([pscustomobject]@{ TaskName = $name; TaskPath = '\Elsewhere\' })
    $there = switch ($global:mode) { 'gone' { -not $global:took } 'denied' { $true } 'stays' { $true } default { $false } }
    if ($there) { $list += [pscustomobject]@{ TaskName = $name; TaskPath = '\' } }
    return $list
}
function Unregister-ScheduledTask {
    [CmdletBinding()] param([string]$TaskName, [string]$TaskPath, [switch]$Confirm)
    [IO.File]::AppendAllText($global:asked, $TaskName + '|' + $TaskPath + "`n")
    if ($global:mode -eq 'denied') { throw 'Access is denied.' }
    $global:took = $true
}

'@
    $standIn = @'

function Invoke-ThornswoodRemote {
    param([string]$Target, [string[]]$SshArgs, [string]$Script, [switch]$Bypass)
    if ($env:TS4855_MODE -eq 'unreachable') {
        $global:LASTEXITCODE = 255
        return @('ssh: Could not resolve hostname box.invalid: Name or service not known')
    }
    $m = [regex]::Match($Script, "Unregister-ScheduledTask -TaskName '([^']+)'")
    $env:TS4855_TASK = $m.Groups[1].Value
    $f = Join-Path $env:TS4855_DIR ('far-' + [Guid]::NewGuid().ToString('N') + '.ps1')
    [IO.File]::WriteAllText($f, [IO.File]::ReadAllText((Join-Path $env:TS4855_DIR 'prelude.ps1')) + $Script)
    try { $o = @(& (Get-Process -Id $PID).Path -NoProfile -File $f 2>&1 | ForEach-Object { [string]$_ }); $rc = $LASTEXITCODE }
    finally { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
    $global:LASTEXITCODE = $rc
    return $o
}
'@
    [IO.File]::WriteAllText((Join-Path $T 'prelude.ps1'), $prelude)
    [IO.File]::AppendAllText((Join-Path $vps 'Send-Script.ps1'), $standIn)

    function Run([string]$file, [string]$mode) {
        $env:TS4855_MODE = $mode
        $asked = Join-Path $T 'asked.txt'
        Remove-Item -LiteralPath $asked -Force -ErrorAction SilentlyContinue
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(& $pwshExe -NoProfile -NonInteractive -File (Join-Path $vps $file) -Remove -Vps 'box.invalid' -User 'nobody' -NoPause 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Text = ($o -join "`n")
            Asked = $(if (Test-Path -LiteralPath $asked) { @([IO.File]::ReadAllLines($asked) | Where-Object { $_ }) } else { @() })
        }
    }
    function Show($r) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

    $scripts = [ordered]@{
        'Keep-RunnerLogs.ps1'  = 'Thornswood Runner Logs'
        'Watch-Services.ps1'   = 'Thornswood Watch'
        'Watch-Load.ps1'       = 'Thornswood Load'
        'Forecast-Storage.ps1' = 'Thornswood Disk History'
        'Refresh-RunnerFirewall.ps1' = 'Thornswood Runner Firewall'
    }
    foreach ($file in $scripts.Keys) {
        $task = $scripts[$file]
        Write-Host ''
        Write-Host "--- $file" -ForegroundColor Cyan

        $r = Run $file 'gone'
        $ok = $r.Code -eq 0 -and $r.Text -match 'the task is gone' -and $r.Text -notmatch 'FAILED|STOP' -and
            @($r.Asked).Count -eq 1 -and @($r.Asked)[0] -eq ($task + '|\')
        Yes "A  $file, a task that comes off: the task is gone, exit $($r.Code)" $ok
        if (-not $ok) { Show $r; Write-Host ('      asked: ' + (@($r.Asked) -join ', ')) }

        $r = Run $file 'absent'
        $ok = $r.Code -eq 0 -and $r.Text -match ('there was no task called ' + [regex]::Escape($task)) -and @($r.Asked).Count -eq 0
        Yes "B  $file, no task in the root folder: there was no task, exit $($r.Code), nothing asked to come off" $ok
        if (-not $ok) { Show $r }

        $r = Run $file 'denied'
        $ok = $r.Code -eq 1 -and $r.Text -match 'FAILED\s+Windows would not take .*Access is denied' -and $r.Text -notmatch 'there was no task called'
        Yes "C  $file, a removal Windows refuses: says what Windows said, exit $($r.Code)" $ok
        if (-not $ok) { Show $r }

        $r = Run $file 'stays'
        $ok = $r.Code -eq 1 -and $r.Text -match 'is still there' -and $r.Text -notmatch 'the task is gone'
        Yes "D  $file, a task still there after the removal: exit $($r.Code)" $ok
        if (-not $ok) { Show $r }

        $r = Run $file 'nolist'
        $ok = $r.Code -eq 1 -and $r.Text -match 'would not list the scheduled tasks' -and $r.Text -notmatch 'there was no task called'
        Yes "E  $file, a box that will not list its tasks: exit $($r.Code)" $ok
        if (-not $ok) { Show $r }

        $r = Run $file 'unreachable'
        $ok = $r.Code -eq 1 -and $r.Text -match 'not shown to be gone \(the box ended 255\)'
        Yes "F  $file, a box ssh cannot reach: exit $($r.Code)" $ok
        if (-not $ok) { Show $r }
    }
} finally {
    $env:TS4855_MODE = $saved.M; $env:TS4855_DIR = $saved.D
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
