# #10435. A windowless stand-in runs the actual restart method. Its second
# invocation only records its number and start time, so there is no restart loop.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'OwnProcesses.ps1')
$app = Join-Path (Split-Path -Parent $PSScriptRoot) app
$source = [IO.File]::ReadAllText((Join-Path $app 'ShellOwnGame.cs'))
$restart = [regex]::Match($source, '(?ms)^        static void RestartLauncher\(\)\s*\{.*?^        \}')
if (-not $restart.Success) { throw 'Could not find RestartLauncher' }
$driver = @"
using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

namespace Thornswood
{
    static class Failure { public static string Why(string where, Exception ex, string name) => ex.Message; }
    static class Shell
    {
        static bool restarting;
        static string Marker(string name) => Path.Combine(Path.GetTempPath(), name);
        static void Log(string reason) { File.WriteAllText(Marker("error.txt"), reason); }
        sealed class Window
        {
            public void Close()
            {
                File.WriteAllText(Marker("closing"), "");
                // Hold the old process alive beyond the former two-second delay.
                for (int i = 0; i < 300 && !File.Exists(Marker("allow-exit")); i++)
                    Thread.Sleep(50);
            }
        }
        static readonly Window win = new Window();
        $($restart.Value)
        public static int Main(string[] args)
        {
            if (args.Length == 1 && args[0] == "original")
            {
                RestartLauncher();
                return restarting ? 0 : 1;
            }
            using var process = Process.GetCurrentProcess();
            File.WriteAllText(Marker("started.tmp"), process.Id + "@" + process.StartTime.ToUniversalTime().Ticks);
            File.Move(Marker("started.tmp"), Marker("new-start"));
            return 0;
        }
    }
}
"@
$dll = Build-LauncherCode -Source $driver -File (Join-Path $app 'CmdFile.cs') -Main 'Thornswood.Shell' -Exe -Property @{ UseAppHost = 'true'; OutputType = 'WinExe' }
if (-not $OnWindows) { Write-Host 'SKIP  the restart script needs Windows'; Write-Host '0 passed, 0 failed'; return }
$scratchRoot = Join-Path ([IO.Path]::GetTempPath()) ('tw restart 10435-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratchRoot)
$old = $null
$theirs = [Collections.Generic.List[Diagnostics.Process]]::new()
try {
    $exe = [IO.Path]::ChangeExtension($dll, '.exe')
    $start = [Diagnostics.ProcessStartInfo]::new($exe, 'original')
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.Environment['TEMP'] = $scratchRoot
    $start.Environment['TMP'] = $scratchRoot
    $old = [Diagnostics.Process]::Start($start)
    $batch = Join-Path $scratchRoot ("ts-restart-{0}.cmd" -f $old.Id)
    $closing = Join-Path $scratchRoot 'closing'
    $stamp = Join-Path $scratchRoot 'new-start'
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not [IO.File]::Exists($closing) -and -not $old.HasExited -and $clock.Elapsed.TotalSeconds -lt 10) {
        Start-Sleep -Milliseconds 50
    }
    $errorFile = Join-Path $scratchRoot 'error.txt'
    if ([IO.File]::Exists($errorFile)) { throw [IO.File]::ReadAllText($errorFile) }
    if ($old.HasExited -or -not [IO.File]::Exists($batch)) { throw 'The old process failed to start the restart script.' }
    Start-Sleep -Milliseconds 2600
    if ($old.HasExited -or [IO.File]::Exists($stamp)) { throw 'The launcher restarted before the old process exited.' }
    # The script runs in a hidden console of its own, and deletes its file while
    # its cmd still runs. So the file being gone does not say that cmd and the
    # console's host have ended, and the gate fails a harness that leaves one
    # running (#10826). Both are found here, where the script still waits for the
    # old process, and waited for below.
    $cmd = @(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains([IO.Path]::GetFileName($batch)) })
    if ($cmd.Count -ne 1) { throw ('The restart script runs in ' + $cmd.Count + ' cmd processes, not in one.') }
    $console = @(Get-CimInstance Win32_Process -Filter ("Name='conhost.exe' AND ParentProcessId=" + $cmd[0].ProcessId) | Where-Object { $_.CreationDate -ge $cmd[0].CreationDate })
    if ($console.Count -ne 1) { throw ('The restart script has ' + $console.Count + ' console hosts, not one.') }
    foreach ($p in $cmd[0], $console[0]) {
        $running = Find-MarkedProcess (Get-ProcessMark $p)
        if ($null -eq $running) { throw ('The restart script''s ' + $p.Name + ' ended while the old process still ran.') }
        $theirs.Add($running)
    }
    [IO.File]::WriteAllText((Join-Path $scratchRoot 'allow-exit'), '')
    if (-not $old.WaitForExit(5000) -or $old.ExitCode -ne 0) { throw 'The old process did not exit cleanly.' }
    $clock.Restart()
    while ((-not [IO.File]::Exists($stamp) -or [IO.File]::Exists($batch)) -and $clock.Elapsed.TotalSeconds -lt 15) {
        Start-Sleep -Milliseconds 75
    }
    if ([IO.File]::Exists($batch)) { throw 'The script left itself behind.' }
    if (-not [IO.File]::Exists($stamp)) { throw 'The stand-in did not restart.' }
    $mark = [IO.File]::ReadAllText($stamp)
    if ([long]($mark -replace '^\d+@') -lt $old.ExitTime.ToUniversalTime().Ticks) { throw 'The new process started too early.' }
    $new = Find-MarkedProcess $mark
    if ($null -ne $new) { $theirs.Add($new) }
    foreach ($p in $theirs) {
        if (-not $p.WaitForExit(10000)) { throw ('Process ' + $p.Id + ' of the restart still ran 10 seconds after the new one started.') }
    }
    Write-Host 'PASS  The old process exited before the new one started and the script removed itself'
    Write-Host '1 passed, 0 failed'
} finally {
    if ($null -ne $old) {
        if (-not $old.HasExited) {
            [IO.File]::WriteAllText((Join-Path $scratchRoot 'allow-exit'), '')
            [void]$old.WaitForExit(5000)
        }
        $old.Dispose()
    }
    foreach ($p in $theirs) { $p.Dispose() }
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force
}
