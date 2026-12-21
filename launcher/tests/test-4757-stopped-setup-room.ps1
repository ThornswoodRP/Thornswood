<#
  test-4757-stopped-setup-room.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4757-stopped-setup-room.ps1

  A setup stopped part way can start again when the room is there (#4757).
  An install that stops after it has copied some of Thornswood's own content
  leaves it in the install folder's Profile\Payload. The next run takes that
  folder away before it copies anything (InstallSteps.DropOldPayload, #4180),
  but its room check ran first and counted those bytes as used, asking for
  the whole of InstallPlace.Needed free again. So a drive with the room for
  what is still to be written was refused, and the person was sent to another
  drive. The room the install folder's drive needs is now Needed less what is
  left in Profile\Payload-next (InstallPlace.Leftover), in the window and in
  InstallSteps alike. Since #5598 setup copies into Profile\Payload-next and
  leaves an earlier install's Profile\Payload until every copy is whole, so a
  stopped run leaves its bytes there, and only there.

  What it holds:
    1. Read from the code: InstallSteps' space step gives InstallPlace.Rooms
       InstallPlace.Leftover(Root); it runs before the copy, which clears
       Profile\Payload-next before it copies anything, and nothing takes
       Profile\Payload away first; and the window reads the leftover when the
       folder is set, before its room line, and gives Rooms the same.
    2. The rule (InstallPlace.cs, built with a driver by the .NET SDK the
       launcher builds with, tests\Launcher-Csc.ps1), on scratch folders:
       a. no Profile\Payload-next is no leftover, nor is an earlier
          install's Profile\Payload;
       b. a part-filled Payload-next is the bytes of every file in it, in
          folders too;
       c. the install folder's drive needs Needed less the leftover, Steam's
          drive what it needed before;
       d. a drive short of Needed but with the room once the leftover goes is
          let through, and the window's line says so; with none left it is
          refused, as before;
       e. a leftover bigger than Needed needs nothing, never below 0.

  On main as it was, 1 fails and 2 does not build (Rooms takes no leftover,
  and there is no Leftover).

  Writes only its scratch folder, and removes it, beyond the build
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

$sep = [IO.Path]::DirectorySeparatorChar
function Under([string]$dir, [string]$rel) { return [IO.Path]::Combine($dir, $rel.Replace('\', [string]$sep)) }
$App = Under $Repo 'launcher\app'
$steps = [IO.File]::ReadAllText((Join-Path $App 'InstallSteps.cs')).Replace("`r`n", "`n")
$window = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs')).Replace("`r`n", "`n")

# ---- 1. read from the code ----------------------------------------------------
$roomsAt = $steps.IndexOf('InstallPlace.Rooms(InstallPlace.DriveOf(Root), InstallPlace.DriveOf(steamGame), !ownFirst && !madeOwn, InstallPlace.Leftover(Root));')
$shortAt = $steps.IndexOf('InstallPlace.Short(rooms, freeOn, out shortOn)')
$copyAt = $steps.IndexOf('CopyPayload(payload, files, gameDir);')
$c = $steps.IndexOf('        void CopyPayload(')
$copyBody = if ($c -ge 0) { $steps.Substring($c) } else { '' }
$clearAt = $copyBody.IndexOf('if (Directory.Exists(staged)) RemoveTree(staged);')
$loopAt = $copyBody.IndexOf('var prepared = new List<string>();')
Yes '1. InstallSteps'' space step counts what Profile\Payload-next holds (InstallPlace.Leftover(Root))' ($roomsAt -ge 0)
Yes '1. the room is checked before the copy, which clears Profile\Payload-next first' ($roomsAt -ge 0 -and $shortAt -gt $roomsAt -and $copyAt -gt $shortAt -and $clearAt -ge 0 -and $loopAt -gt $clearAt)
Yes '1. and nothing in Run takes Profile\Payload away before the copy (#5598)' ($steps.Substring(0, [Math]::Max(0, $copyAt)).IndexOf('DropOldPayload();') -lt 0)
$s = $window.IndexOf('void SetRoot(string path)')
$setRoot = if ($s -ge 0) { $window.Substring($s, [Math]::Min(2400, $window.Length - $s)) } else { '' }
$leftAt = $setRoot.IndexOf('leftover = Leftover(installRoot);')
Yes '1. the window reads the leftover when the folder is set, before its room line' ($leftAt -ge 0 -and $setRoot.IndexOf('SayRoom();') -gt $leftAt)
Yes '1. and its room line and Install button read Rooms with it' ($window.Contains('InstallPlace.Rooms(InstallPlace.DriveOf(installRoot), InstallPlace.DriveOf(skyrimPath), intoSteam, leftover)'))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# ---- 2. the rule ------------------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using Thornswood;

namespace Thornswood
{
    // Stands in for launcher\app\Swallow.cs. This driver has no launcher.log.
    static class Swallow { public static void Note(string where, Exception e) { } }
}

static class StoppedSetupDriver
{
    const long G = 1073741824L;
    const string C = @"C:\", D = @"D:\";
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    static void Write(string path, int bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllBytes(path, new byte[bytes]);
    }

    static int Main(string[] a)
    {
        string root = Path.Combine(a[0], "Thornswood");
        Directory.CreateDirectory(root);
        long got = InstallPlace.Leftover(root);
        Yes("2a. no Profile\\Payload is no leftover", got == 0, got.ToString());
        Yes("2a. nor is no folder at all", InstallPlace.Leftover(Path.Combine(a[0], "nowhere")) == 0 && InstallPlace.Leftover("") == 0, null);
        // The window's folder box can hold any text while a person types
        // (window-starts/SetupReader.cs sets one with a null character in it).
        Yes("2a. and text that cannot name a whole folder counts nothing and throws nothing",
            InstallPlace.Leftover(a[0] + "\0planted") == 0 && InstallPlace.Leftover("Thornswood") == 0, null);

        string payload = Path.Combine(root, "Profile", "Payload");
        Write(Path.Combine(payload, "Data", "Thornswood-Content.bsa"), 7000);
        got = InstallPlace.Leftover(root);
        Yes("2a. an earlier install's Profile\\Payload is no leftover: it stays until the new copy is whole (#5598)", got == 0, got.ToString());

        string next = Path.Combine(root, "Profile", "Payload-next");
        Write(Path.Combine(next, "Data", "Thornswood-Content.bsa"), 3000);
        Write(Path.Combine(next, "Data", "Scripts", "a.pex"), 2000);
        Write(Path.Combine(next, "skse64_loader.exe"), 1000);
        Write(Path.Combine(root, "Profile", "launcher.log"), 500);
        got = InstallPlace.Leftover(root);
        Yes("2b. a part-filled Profile\\Payload-next is the bytes of every file in it, in folders too, and nothing else in Profile", got == 6000, got.ToString());

        long left = 5 * G;
        List<InstallPlace.Room> rooms = InstallPlace.Rooms(C, D, true, left);
        Yes("2c. the install folder's drive needs Needed less the leftover, Steam's drive what it needed before",
            rooms.Count == 2 && rooms[0].Need == InstallPlace.Needed - left && rooms[1].Steam && rooms[1].Need == InstallPlace.NeededOnSteam,
            rooms.Count + " " + rooms[0].Need);

        Func<string, long> free = drive => string.Equals(drive, C, StringComparison.OrdinalIgnoreCase) ? InstallPlace.Needed - 4 * G : 100 * G;
        InstallPlace.Room which;
        string colour;
        string refused = InstallPlace.Short(InstallPlace.Rooms(C, C, false, left), free, out which);
        string line = InstallPlace.SayRoom(InstallPlace.Rooms(C, C, false, left), free, out colour);
        Yes("2d. 4 GB short of Needed, with 5 GB left by a stopped run, is let through", refused == null, refused);
        Yes("2d. and the window does not refuse it", colour != "Bad", colour + ": " + line);
        refused = InstallPlace.Short(InstallPlace.Rooms(C, C, false, 0), free, out which);
        Yes("2d. the same drive with nothing left is refused, as before", refused != null, null);

        rooms = InstallPlace.Rooms(C, C, false, InstallPlace.Needed + G);
        Yes("2e. a leftover bigger than Needed needs nothing, never below 0", rooms[0].Need == 0, rooms[0].Need.ToString());
        rooms = InstallPlace.Rooms(C, C, false, -G);
        Yes("2e. and a leftover below 0 is none", rooms[0].Need == InstallPlace.Needed, rooms[0].Need.ToString());
        return failed > 0 ? 1 : 0;
    }
}
'@

$tmp = & (Under $Repo 'scripts\release\Get-ScratchDir.ps1') ('test-4757-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $dll = $null
    try {
        $dll = Build-LauncherCode -Exe -Source $driver -File @(
            (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'), (Join-Path $App 'PathFence.cs'),
            (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'WholeFile.cs')) `
            -Resource @{ 'skyrim-files.json' = (Under $Repo 'records\skyrim-files.json') }
    } catch { Yes '2. the room rule builds with a driver' $false $_.Exception.Message }
    if ($dll) {
        Yes '2. the room rule builds with a driver' $true
        $out = @(Invoke-LauncherExe $dll $tmp 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        foreach ($l in $out) {
            if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
            elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
        }
        Yes '2. the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -match '^FAIL  ' }).Count -gt 0) ($out -join ' / ')
    }
}
finally { Remove-Item -LiteralPath $tmp -Recurse -Force }

Done
