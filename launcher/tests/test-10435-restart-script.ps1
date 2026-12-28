# #10435. A windowless stand-in runs the actual restart method. Its second
# invocation only records the OS start time so there is no restart loop.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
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
            File.WriteAllText(Marker("started.tmp"), process.StartTime.ToUniversalTime().Ticks.ToString());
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
    [IO.File]::WriteAllText((Join-Path $scratchRoot 'allow-exit'), '')
    if (-not $old.WaitForExit(5000) -or $old.ExitCode -ne 0) { throw 'The old process did not exit cleanly.' }
    $clock.Restart()
    while ((-not [IO.File]::Exists($stamp) -or [IO.File]::Exists($batch)) -and $clock.Elapsed.TotalSeconds -lt 15) {
        Start-Sleep -Milliseconds 75
    }
    if ([IO.File]::Exists($batch)) { throw 'The script left itself behind.' }
    if (-not [IO.File]::Exists($stamp)) { throw 'The stand-in did not restart.' }
    if ([long][IO.File]::ReadAllText($stamp) -lt $old.ExitTime.ToUniversalTime().Ticks) { throw 'The new process started too early.' }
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
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force
}
