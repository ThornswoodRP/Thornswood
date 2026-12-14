<#
  test-4750-install-folder.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4750-install-folder.ps1

  The install window let a person pick a network folder, a share with no
  drive letter or a mapped network drive, and checked nothing about it: the
  room line read nothing there and let Install go on, and the install stopped
  late on a raw error (#4750). And it gave a button only to fixed drives, so a
  Steam library on a removable drive had none, though the window starts there.

  What it holds:
    1. Read from the code: the folder picker and Install both turn a folder
       away by InstallPlace.FolderProblem before anything is written, saying
       why, and the drive buttons come from InstallPlace.Offered.
    2. The rule (InstallPlace.cs, built with a driver by the .NET SDK the
       launcher builds with, tests\Launcher-Csc.ps1), with what Windows says
       of each drive given to it:
       a. a share (\\server\share\Thornswood) and a path with no drive are
          turned away, in words that say what to do;
       b. a mapped network drive is turned away, naming its letter;
       c. a fixed drive, a removable one, and one Windows cannot read are let
          through;
       d. fixed drives get a button, and a removable drive only when Skyrim
          is on it; network drives, CD drives and drives with no disk in
          them get none.

  Nothing outside its own scratch is written, beyond the build Launcher-Csc.ps1
  keeps under out\harness. No window is opened.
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
$window = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs'))

function Body([string]$text, [string]$sig) {
    $i = $text.IndexOf($sig)
    if ($i -lt 0) { return '' }
    $open = $text.IndexOf('{', $i)
    $depth = 0
    for ($j = $open; $j -lt $text.Length; $j++) {
        if ($text[$j] -eq '{') { $depth++ }
        elseif ($text[$j] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($i, $j - $i + 1) } }
    }
    return ''
}

# ---- 1. read from the code ---------------------------------------------------------
$pick = Body $window 'async Task PickFolder()'
$start = Body $window 'void Start()'
$drives = Body $window 'void BuildDrives()'
Yes '1. the folder picker turns a folder away by InstallPlace.FolderProblem, saying why' (
    $pick -match 'InstallPlace\.FolderProblem\(root, KindOf\)' -and $pick -match 'Ask\.Tell\(why' -and
    $pick.IndexOf('FolderProblem') -lt $pick.IndexOf('SetRoot(root)'))
Yes '1. Install holds the same rule first, before the room check and before the work starts' (
    $start -match 'InstallPlace\.FolderProblem\(installRoot, KindOf\)' -and
    $start.IndexOf('FolderProblem') -lt $start.IndexOf('InstallPlace.Short(') -and
    $start.IndexOf('FolderProblem') -lt $start.IndexOf('Work('))
Yes '1. the drive buttons come from InstallPlace.Offered, with Skyrim''s drive' ($drives -match 'InstallPlace\.Offered\(d\.Name, d\.DriveType, d\.IsReady, skyrimDrive\)')
Yes '1.   and no longer only from DriveType.Fixed' ($drives -notmatch 'DriveType\.Fixed')

# ---- 2. the rule ------------------------------------------------------------------
$driver = @'
using System;
using System.IO;
using Thornswood;

namespace Thornswood
{
    // Stands in for launcher\app\Swallow.cs, which Failure.cs writes the
    // whole exception through (#4633). This driver has no launcher.log.
    static class Swallow { public static void Note(string where, Exception e) { } }
}

static class InstallFolderDriver
{
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    // What Windows says of each drive on the made-up PC: C: and D: fixed, E:
    // removable, Z: a mapped network drive, Q: one it cannot read.
    static DriveType? Kind(string drive)
    {
        switch (drive.ToUpperInvariant())
        {
            case @"C:\": case @"D:\": return DriveType.Fixed;
            case @"E:\": return DriveType.Removable;
            case @"Z:\": return DriveType.Network;
            default: return null;
        }
    }

    static int Main()
    {
        string share = InstallPlace.FolderProblem(@"\\nas\games\Thornswood", Kind);
        Yes("2a. a network share is turned away", share != null, null);
        Yes("2a.   saying it needs a drive with a letter, and what to do",
            share != null && share.Contains(@"\\nas\games\Thornswood") && share.Contains("drive of this PC with a letter") && share.Contains("Pick a drive"), share);
        Yes("2a. a share written with forward slashes is turned away too", InstallPlace.FolderProblem("//nas/games/Thornswood", Kind) != null, null);
        Yes("2a. a path that names no drive is turned away", InstallPlace.FolderProblem(@"Thornswood", Kind) != null && InstallPlace.FolderProblem("", Kind) != null, null);

        string mapped = InstallPlace.FolderProblem(@"Z:\Thornswood", Kind);
        Yes("2b. a mapped network drive is turned away", mapped != null, null);
        Yes("2b.   naming its letter and that it is a network drive", mapped != null && mapped.Contains("Z:") && mapped.Contains("network drive"), mapped);
        Yes("2b. in lower case too", InstallPlace.FolderProblem(@"z:\Thornswood", Kind) != null, null);

        Yes("2c. a fixed drive is let through", InstallPlace.FolderProblem(@"D:\Thornswood", Kind) == null, InstallPlace.FolderProblem(@"D:\Thornswood", Kind));
        Yes("2c. a removable drive is let through", InstallPlace.FolderProblem(@"E:\Games\Thornswood", Kind) == null, null);
        Yes("2c. a drive Windows cannot read is not a reason to refuse", InstallPlace.FolderProblem(@"Q:\Thornswood", Kind) == null, null);

        Yes("2d. a ready fixed drive gets a button", InstallPlace.Offered(@"C:\", DriveType.Fixed, true, @"D:\"), null);
        Yes("2d. Skyrim's removable drive gets a button", InstallPlace.Offered(@"E:\", DriveType.Removable, true, @"E:\"), null);
        Yes("2d.   also when the letters differ in case", InstallPlace.Offered(@"E:\", DriveType.Removable, true, @"e:"), null);
        Yes("2d. another removable drive gets none", !InstallPlace.Offered(@"F:\", DriveType.Removable, true, @"E:\"), null);
        Yes("2d. a removable drive gets none when Skyrim was not found", !InstallPlace.Offered(@"E:\", DriveType.Removable, true, ""), null);
        Yes("2d. a network drive gets none, Skyrim on it or not", !InstallPlace.Offered(@"Z:\", DriveType.Network, true, @"Z:\"), null);
        Yes("2d. a CD drive gets none", !InstallPlace.Offered(@"R:\", DriveType.CDRom, true, @"R:\"), null);
        Yes("2d. a drive with no disk in it gets none", !InstallPlace.Offered(@"E:\", DriveType.Removable, false, @"E:\") && !InstallPlace.Offered(@"C:\", DriveType.Fixed, false, @"C:\"), null);
        return failed > 0 ? 1 : 0;
    }
}
'@

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @(
        (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'), (Join-Path $App 'PathFence.cs'),
        (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'WholeFile.cs')) `
        -Resource @{ 'skyrim-files.json' = (Under $Repo 'records\skyrim-files.json') }
} catch { Yes '2. the folder rule builds with a driver' $false $_.Exception.Message; Done }
Yes '2. the folder rule builds with a driver' ($null -ne $dll)

$out = @(Invoke-LauncherExe $dll 2>&1 | ForEach-Object { "$_" })
$code = $LASTEXITCODE
foreach ($l in $out) {
    if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
    elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
}
Yes '2. the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -match '^FAIL  ' }).Count -gt 0) ($out -join ' / ')
Done
