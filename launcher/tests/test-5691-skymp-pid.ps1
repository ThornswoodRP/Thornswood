<#
  test-5691-skymp-pid.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5691-skymp-pid.ps1

  SkyMp.Stop stops the local server only when SkyMp.Ours says the process
  behind Profile\server.pid is the one the launcher started (#5691, part of
  #4351). Nothing compiled SkyMp.cs before. Ours took any running process
  named node with that pid, and a pid is handed to another process once its
  own is gone, so Stop could end somebody else's node.

  What it holds, with the shipped launcher\app\SkyMp.cs built by the .NET SDK
  the launcher builds with (tests\Launcher-Csc.ps1) and run on a scratch
  profile, with node processes this harness starts and ends itself:
    1. no server.pid: Ours is none and Stop does nothing;
    2. a server.pid that does not read as one: the same;
    3. another node's pid, written bare or with a start time that is not
       its own: Ours is none, Stop does nothing, and that node keeps running;
    4. the server's own record, written by SkyMp.WritePid as Start does:
       Ours is that process, Stop ends it and takes server.pid away.

  It runs node and asks Windows for process start times, so the driver runs
  on Windows only; elsewhere it is built and then prints SKIP, which is not a
  pass. Writes only its scratch folder, and removes it, beyond the build
  Launcher-Csc.ps1 keeps under out\harness.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host ("FAIL  $what" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using Thornswood;

namespace Thornswood
{
    // Stand in for Paths, Config, Swallow and Failure: this driver has a
    // scratch profile, no settings and no launcher.log.
    static class Paths { public static string ProfileDir = ""; public static string Root = ""; }
    sealed class Config { public string ServerPort = ""; public string ServerAddress = ""; public string ServerFolder = ""; }
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("note: " + where + ": " + e.GetType().Name); } }
    static class Failure { public static string Say(string where, Exception e) { return where + ": " + e.Message; } }
}

static class PidDriver
{
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    static Process Node()
    {
        var psi = new ProcessStartInfo("node", "-e \"setTimeout(function () {}, 120000)\"");
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        return Process.Start(psi);
    }

    static void End(Process p)
    {
        if (!p.HasExited) { p.Kill(); p.WaitForExit(5000); }
    }

    static int Main(string[] a)
    {
        Paths.ProfileDir = a[0];
        string pid = SkyMp.PidFile;

        Process none = SkyMp.Ours();
        Yes("1. no server.pid: Ours is none", !File.Exists(pid) && none == null, null);
        Yes("1. and Stop does nothing", !SkyMp.Stop(), null);

        File.WriteAllText(pid, "not a pid");
        Yes("2. a server.pid that does not read: Ours is none", SkyMp.Ours() == null, null);
        Yes("2. and Stop does nothing", !SkyMp.Stop() && File.Exists(pid), null);

        Process other = Node();
        try
        {
            File.WriteAllText(pid, other.Id.ToString());
            Process got = SkyMp.Ours();
            Yes("3. another node's bare pid: Ours is none", got == null, got == null ? null : "Ours took pid " + got.Id);
            bool stopped = SkyMp.Stop();
            Yes("3. Stop does nothing", !stopped, null);
            Yes("3. and that node keeps running", !other.HasExited, null);

            long wrong = other.StartTime.ToUniversalTime().Ticks - TimeSpan.TicksPerSecond;
            if (!other.HasExited) File.WriteAllText(pid, other.Id + " " + wrong);
            Yes("3. another node's pid with a start time not its own: Ours is none", SkyMp.Ours() == null, null);
            Yes("3. and Stop leaves it running", !SkyMp.Stop() && !other.HasExited, null);
        }
        finally { End(other); }

        MethodInfo write = typeof(SkyMp).GetMethod("WritePid", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
        Yes("4. SkyMp.WritePid records the server Start starts", write != null, null);
        if (write != null)
        {
            Process own = Node();
            try
            {
                write.Invoke(null, new object[] { own });
                Process got = SkyMp.Ours();
                Yes("4. the server's own record: Ours is that process", got != null && got.Id == own.Id, null);
                Yes("4. Stop ends it", SkyMp.Stop() && own.WaitForExit(5000), null);
                Yes("4. and takes server.pid away", !File.Exists(pid), null);
            }
            finally { End(own); }
        }
        return failed > 0 ? 1 : 0;
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'SkyMp.cs'), (Join-Path $App 'Reach.cs'))
    Yes 'the shipped SkyMp.cs builds with a driver' $true
} catch { Yes 'the shipped SkyMp.cs builds with a driver' $false $_.Exception.Message }
if (-not $dll) { Done }

if (-not $OnWindows) {
    Write-Host 'SKIP  1 to 4, SkyMp.Ours and Stop run against node processes: Stop ends Windows processes by pid and start time, so it runs on Windows only'
    Done
}
$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
Yes 'node is on this machine for the stand-in servers' ($null -ne $node)
if (-not $node) { Done }

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-5691-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $out = @(Invoke-LauncherExe $dll $tmp 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    foreach ($l in $out) {
        if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
        elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
        else { Write-Host "      $l" }
    }
    Yes 'the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -match '^FAIL  ' }).Count -gt 0) ($out -join ' / ')
}
finally { Remove-Item -LiteralPath $tmp -Recurse -Force }

Done
