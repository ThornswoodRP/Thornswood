<#
.SYNOPSIS
  Starts a published Thornswood.exe for real and holds it to opening its
  window and staying up (#5524).

.DESCRIPTION
      .\scripts\release\Test-LauncherStarts.ps1 -Exe <folder>\Thornswood.exe

  WHY THIS EXISTS. On 8 Nov 2026 a launcher went to dev and then to main
  that stopped at start with "Specified cast is not valid": the Play bar's
  slide was run on a transform, which Avalonia's transform animator cannot
  take. Every check passed it, because nothing started the native exe the
  release ships: the build published it and checked its bytes, and the
  window start harness ran the window in .NET on the headless platform.
  This starts the very exe, as it runs on a PC, before it can reach anybody.

  HOW. A root of its own under the temp folder (RUNNER_TEMP on a runner),
  given with -root, so no install is touched and the exe is not asked to
  install itself. Its Profile\accepted.json is written the way the setup
  writes one when the site does not answer, so the terms window at start
  (Acceptance.Ensure) is not asked; a later recheck may ask, after the
  window, which does not stop anything here. The supplied executable runs
  with HTTP directed to a loopback address that does not forward requests.
  A separate unsigned scratch publish has the fixture and short poll compiled
  in. Only that executable can read the fixture. It must read it at startup
  and on the poll, with no unexpected update request. For each executable:
    1. the exe starts, and within -WindowSeconds its launcher.log says
       "Launcher start: the window was on screen" (Shell.LogStartTime, on the
       window's first frame);
    2. it stays up for -StaySeconds more, with no "COULD NOT START" line
       (Shell.Main writes one for anything that ends Run) and the process
       still running;
    3. it is asked to close its window, and is ended if it does not within
       ten seconds.
  Any of those failing prints the log and exits 1. The root is deleted
  afterwards. Windows only: the exe is a Windows program.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [int]$WindowSeconds = 120,
    [int]$StaySeconds = 30
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Exe)) { Write-Host "FAIL  there is no launcher at $Exe"; exit 1 }
$Exe = (Resolve-Path -LiteralPath $Exe).Path

function Read-Log {
    if (-not (Test-Path -LiteralPath $log)) { return '' }
    # Shared with the launcher, which holds it open to write.
    $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite')
    try { return (New-Object IO.StreamReader($fs)).ReadToEnd() } finally { $fs.Dispose() }
}

# What the launcher has on screen: each top-level window of its process,
# shown or hidden, with its class and title, and for a Windows message box
# (class #32770, Ask.cs) the words in it. A launcher that stays up without
# its window line is waiting on something, and its log cannot say what
# (#5748); this does. Printed on every run, so a passing run shows it works.
if (-not ('LauncherStarts.OnScreen' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace LauncherStarts
{
    public static class OnScreen
    {
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);

        static string Text(IntPtr h) { var s = new StringBuilder(4096); GetWindowText(h, s, s.Capacity); return s.ToString().Replace("\r", " ").Replace("\n", " "); }
        static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, s.Capacity); return s.ToString(); }

        public static string[] Of(int processId)
        {
            var lines = new List<string>();
            EnumWindows(delegate (IntPtr h, IntPtr l)
            {
                uint pid;
                GetWindowThreadProcessId(h, out pid);
                if (pid != (uint)processId) return true;
                string cls = Class(h);
                string line = (IsWindowVisible(h) ? "shown  " : "hidden ") + "[" + cls + "] " + Text(h);
                if (cls == "#32770")
                    EnumChildWindows(h, delegate (IntPtr c, IntPtr l2)
                    {
                        string t = Text(c);
                        if (t.Length > 0) line += " | " + t;
                        return true;
                    }, IntPtr.Zero);
                lines.Add(line);
                return true;
            }, IntPtr.Zero);
            return lines.ToArray();
        }
    }
}
'@
}
function Write-OnScreen([System.Diagnostics.Process]$p, [string]$when) {
    $shown = @([LauncherStarts.OnScreen]::Of($p.Id))
    Write-Host "---- the launcher's windows $when ($($shown.Count)) ----"
    foreach ($w in $shown) { Write-Host "  $w" }
    return $shown
}

function Get-SmokeFeedProblem([string[]]$Requests) {
    $refused = @($Requests -like 'refused *')
    if ($refused.Count) { return ('unexpected update request: ' + ($refused -join '; ')) }
    if ($Requests -notcontains 'fixture startup deployments') { return 'no startup read from the smoke feed' }
    if ($Requests -notcontains 'fixture poll deployments') { return 'no poll read from the smoke feed' }
}

function Test-NativeStart([string]$Exe, [string]$root, [string]$feed, [bool]$fixtureBuild) {
    $profileDir = Join-Path $root 'Profile'
    $log = Join-Path $profileDir 'launcher.log'
    $failed = $null
    $proc = $null
    try {
        $null = New-Item -ItemType Directory -Force -Path $profileDir
        # Acceptance's record when the site did not answer: one empty hash per page.
        $pages = @{}
        foreach ($p in 'terms', 'privacy', 'rules') { $pages[$p] = @{ url = "https://thornswood.net/$p"; sha256 = '' } }
        $accepted = @{ accepted = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"); pages = $pages } | ConvertTo-Json -Depth 4
        [IO.File]::WriteAllText((Join-Path $profileDir 'accepted.json'), $accepted)
        # The proxy is child-only, with no bypass and no external destination.
        # Pass the fixture variable to the ordinary exe too: it must ignore it.
        $proxy = 'http://127.0.0.1:1'
        $childEnv = @{ HTTP_PROXY = $proxy; HTTPS_PROXY = $proxy; ALL_PROXY = $proxy; NO_PROXY = ''; THORNSWOOD_SMOKE_FEED_DIR = $feed }
        Write-Host "starting $Exe -root $root"
        $proc = Start-Process -FilePath $Exe -ArgumentList @('-root', ('"' + $root + '"')) -Environment $childEnv -PassThru
        $until = (Get-Date).AddSeconds($WindowSeconds)
        $window = $false
        while ((Get-Date) -lt $until) {
            $text = Read-Log
            if ($text -match 'COULD NOT START') { $failed = 'the launcher wrote COULD NOT START before its window was up'; break }
            if ($text -match 'Launcher start: the window was on screen') { $window = $true; break }
            if ($proc.HasExited) { $failed = "the launcher ended (exit $($proc.ExitCode)) before its window was up"; break }
            Start-Sleep -Milliseconds 500
        }
        if (-not $failed -and -not $window) { $failed = "the launcher did not say its window was on screen within $WindowSeconds s" }
        if (-not $failed) {
            Write-Host 'PASS  the window was on screen'
            $shown = @(Write-OnScreen $proc 'once its window was up')
            if (@($shown | Where-Object { $_ -like 'shown *' }).Count -eq 0) { $failed = 'the launcher said its window was on screen, but Windows lists no shown window of its process' }
        }
        if (-not $failed) {
            $until = (Get-Date).AddSeconds($StaySeconds)
            while ((Get-Date) -lt $until) {
                if ((Read-Log) -match 'COULD NOT START') { $failed = 'the launcher wrote COULD NOT START after its window was up'; break }
                if ($proc.HasExited) { $failed = "the launcher ended (exit $($proc.ExitCode)) after its window was up"; break }
                Start-Sleep -Milliseconds 500
            }
            if (-not $failed) { Write-Host "PASS  it stayed up for $StaySeconds s with no COULD NOT START" }
        }
    } finally {
        if ($failed -and $proc -and -not $proc.HasExited) {
            try { $null = Write-OnScreen $proc 'when it failed' } catch { Write-Host "  could not list its windows: $($_.Exception.Message)" }
        }
        if ($proc -and -not $proc.HasExited) {
            $null = $proc.CloseMainWindow()
            if (-not $proc.WaitForExit(10000)) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue; $null = $proc.WaitForExit(10000) }
        }
        if ($proc -and $fixtureBuild) {
            $requests = Join-Path $feed 'requests.log'
            $reads = @(if (Test-Path -LiteralPath $requests) { Get-Content -LiteralPath $requests })
            Write-Host '---- the smoke feed requests ----'
            foreach ($read in $reads) { Write-Host "  $read" }
            $feedProblem = Get-SmokeFeedProblem $reads
            if (-not $failed) { $failed = $feedProblem }
            if (-not $feedProblem) { Write-Host 'PASS  startup and poll read the fixture, with no unexpected update request' }
        }
        if ($failed) {
            Write-Host "FAIL  $failed"
            Write-Host '---- the launcher''s log ----'
            Write-Host (Read-Log)
        }
    }
    return (-not $failed)
}

$name = 'launcher-starts-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$work = if ($env:RUNNER_TEMP) { Join-Path $env:RUNNER_TEMP $name } else { & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') $name }
try {
    $feed = Join-Path $work 'smoke-feed'
    $null = New-Item -ItemType Directory -Force -Path $feed
    foreach ($file in 'deployments.json', 'releases.json') { [IO.File]::WriteAllText((Join-Path $feed $file), '[]') }
    if (-not (Test-NativeStart $Exe (Join-Path $work 'ordinary') $feed $false)) { exit 1 }
    if (Test-Path -LiteralPath (Join-Path $feed 'requests.log')) {
        Write-Host 'FAIL  the ordinary published launcher used the smoke feed'
        exit 1
    }
    Write-Host 'PASS  the supplied published launcher ignored the fixture variable'

    # Same project and Native AOT target, but never written to the supplied
    # executable's folder or passed to signing or packaging.
    $project = Join-Path $PSScriptRoot '../../launcher/app/Thornswood.csproj'
    $out = Join-Path $work 'fixture-publish'
    $sep = [IO.Path]::DirectorySeparatorChar
    & dotnet publish $project -c Release -r win-x64 --self-contained true --disable-build-servers `
        -p:PublishAot=true -p:DefineConstants=THORNSWOOD_SMOKE `
        ('-p:BaseIntermediateOutputPath=' + (Join-Path $work 'obj') + $sep) `
        ('-p:BaseOutputPath=' + (Join-Path $work 'bin') + $sep) -o $out
    $fixtureExe = Join-Path $out 'Thornswood.exe'
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $fixtureExe)) {
        Write-Host 'FAIL  the scratch smoke publish did not make an executable'
        exit 1
    }
    if (-not (Test-NativeStart $fixtureExe (Join-Path $work 'fixture') $feed $true)) { exit 1 }
    Write-Host 'the launcher starts'
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
exit 0
