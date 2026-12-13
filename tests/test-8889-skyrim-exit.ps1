<#
  test-8889-skyrim-exit.ps1

      pwsh -NoProfile -File .\tests\test-8889-skyrim-exit.ps1

  The launcher reads how Skyrim ended (#8889).

  WHY. #8741 made the launcher record a Windows crash code when Skyrim ends
  without a Crash Logger file. It never recorded one: the launcher finds
  Skyrim by name (skse64_loader starts it), so the Process object it watches
  holds no handle, and once the game has gone Process.ExitCode throws
  "Process was not started by this object". 37 session logs from 25 Nov to
  13 Dec 2026 carry that line, and none carries a crash code.

  WHAT IT CHECKS.
    1. The cause, on this runtime: a Process found by id answers HasExited
       and then throws on ExitCode once the process has ended.
    2. launcher\app\ProcessExit.cs, built the way the launcher builds
       (tests\Launcher-Csc.ps1): a handle held by process id while the
       process runs gives no code and no reason, and after the process ends
       on 0xC0000005 (the access violation Skyrim's crashes end on) it gives
       exactly that code.
    3. A process that has already ended cannot be held, and Hold says why.
    4. Checks.cs holds Skyrim's handle when the watch finds the game and
       reads the code through ProcessExit, and reads Process.ExitCode
       nowhere (the other launcher files read it only for processes they
       start themselves, which hold their handle).

  Starts cmd.exe twice; checks 1 to 3 need Windows and say SKIP elsewhere.
  Writes nothing outside the build folder Launcher-Csc.ps1 keeps.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
$Repo = Split-Path -Parent $PSScriptRoot
$App = Join-Path $Repo 'launcher\app'

$pass = 0; $fail = 0
function Yes($what, $cond) {
  if ($cond) { $script:pass++; Write-Host "PASS  $what" -ForegroundColor Green }
  else       { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

# A cmd.exe that waits about two seconds and then ends on the code given.
function Start-Ending([long]$code) {
  Start-Process -FilePath (Get-WindowsPath 'System32\cmd.exe') -WindowStyle Hidden -PassThru `
    -ArgumentList '/c', "ping -n 3 127.0.0.1 >nul & exit $code"
}

$crash = -1073741819   # 0xC0000005 as the signed number Windows hands back

if ($OnWindows) {
  # 1. The cause.
  $started = Start-Ending 7
  $found = [Diagnostics.Process]::GetProcessById($started.Id)
  $started.WaitForExit()
  $threw = ''
  try { $null = $found.get_ExitCode() } catch { $threw = $_.Exception.InnerException.Message }
  Yes 'a Process found by id knows it has exited' ($found.HasExited)
  Yes 'and cannot give its exit code, the line the session logs carry' ($threw -match 'not started by this object')
  $found.Dispose(); $started.Dispose()

  # 2. ProcessExit by process id, as the watch holds Skyrim.
  $asm = Add-LauncherType -File (Join-Path $App 'ProcessExit.cs')
  $PE = $asm.GetType('Thornswood.ProcessExit')
  $hold = $PE.GetMethod('Hold')
  $codeOf = $PE.GetMethod('Code')

  $game = Start-Ending $crash
  $args1 = [object[]]@($game.Id, $null)
  $handle = $hold.Invoke($null, $args1)
  Yes 'a running process can be held by its id' ($null -ne $handle)
  Yes 'holding it gives no reason' ($args1[1] -eq '')
  $args2 = [object[]]@($handle, $null)
  $running = $codeOf.Invoke($null, $args2)
  Yes 'while it runs there is no code' ($null -eq $running)
  Yes 'and no reason, because nothing went wrong' ($args2[1] -eq '')
  $game.WaitForExit()
  $args3 = [object[]]@($handle, $null)
  $ended = $codeOf.Invoke($null, $args3)
  Yes "after it ends on 0xC0000005 the held handle gives $crash (got '$ended')" ($ended -eq $crash)
  $handle.Dispose()

  $game.Dispose()

  # 3. A process that has ended, with no handle left open anywhere, cannot
  # be held. Started through .NET and its handle let go at once, so nothing
  # keeps the ended process's record alive.
  $psi = [Diagnostics.ProcessStartInfo]::new((Get-WindowsPath 'System32\cmd.exe'), '/c exit 0')
  $psi.CreateNoWindow = $true
  $short = [Diagnostics.Process]::Start($psi)
  $gone = $short.Id
  $short.Dispose()
  $until = [DateTime]::UtcNow.AddSeconds(20)
  while ((Get-Process -Id $gone -ErrorAction SilentlyContinue) -and [DateTime]::UtcNow -lt $until) { Start-Sleep -Milliseconds 200 }
  Yes 'the short process has ended' (-not (Get-Process -Id $gone -ErrorAction SilentlyContinue))
  $args4 = [object[]]@($gone, $null)
  $none = $hold.Invoke($null, $args4)
  Yes 'an ended process cannot be held' ($null -eq $none)
  Yes "and Hold says why ($($args4[1]))" ($args4[1] -match 'refused a query handle')
} else {
  Write-Host 'SKIP  the cause and ProcessExit against real processes: they need cmd.exe and the Windows process calls'
}

# 4. The launcher uses it.
$checks = Get-Content -Raw -LiteralPath (Join-Path $App 'Checks.cs')
$remember = [regex]::Match($checks, '(?s)static void RememberSkyrimExit\(Process process\).*?\n        }\r?\n').Value
$watch = [regex]::Match($checks, '(?s)static List<Process> WatchGameProcesses\(\).*?\n        }\r?\n').Value
Yes 'the watch holds Skyrim''s handle the moment it finds the game' ($watch -match 'watchedSkyrim = process;\s*HoldWatchedSkyrim\(process\.Id\);')
Yes 'HoldWatchedSkyrim opens it through ProcessExit.Hold' ($checks -match 'watchedSkyrimHandle = ProcessExit\.Hold\(')
Yes 'RememberSkyrimExit reads the code through the held handle' ($remember -match 'ProcessExit\.Code\(handle')
Yes 'and disposes the handle once it has read it' ($remember -match 'using \(handle\)')
Yes 'Checks.cs reads Process.ExitCode nowhere (it only watches processes it did not start)' ($checks -notmatch '\.ExitCode\b')

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 } else { exit 0 }
