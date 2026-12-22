<#
  test-4704-no-steam-copy.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4704-no-steam-copy.ps1

  With no Steam copy of Skyrim found, the install window left Install on (#4704).
  Its gate read the four boxes and nothing else, so the window wrote its
  record of the answers into the install folder and started the install,
  which stopped at its first real step with "not found in any Steam library".
  The line under the drive buttons spoke only of drives, and nothing said
  that copies from GOG, the Microsoft Store, Game Pass or Epic do not work.

  What it holds:
    1. By text: the window's gate is InstallPlace.CanInstall with the Skyrim
       it found and the boxes.
    2. Built and run (InstallPlace.cs with a driver, the .NET SDK the
       launcher builds with, tests\Launcher-Csc.ps1):
       - with no Skyrim found, Install stays off with every box ticked;
       - with Steam's copy found, the boxes decide, as before;
       - the line says Thornswood needs Skyrim Special Edition from Steam,
         names the four stores that do not work, and is the warning colour.

  Velopack's Setup.exe unpacks the launcher's package before any Thornswood
  code runs, so this window is the first place that can say it.

  Nothing outside its own build is written, beyond reading the repository.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }
$App = Join-Path (Join-Path $Repo 'launcher') 'app'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

# ---- 1: by text ----------------------------------------------------------------
$window = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs'))
$gate = [regex]::Match($window, '(?s)void Gate\(\)\s*\{(.*?)\n        \}')
Yes '1. the window''s gate is found' $gate.Success
Yes '1. Install is on only through InstallPlace.CanInstall, with the Skyrim found and the boxes' (
    $gate.Groups[1].Value -match 'btnGo\.IsEnabled = InstallPlace\.CanInstall\(skyrimPath, InstallAgreements\.AllTicked\(all\)\);')
Yes '1. Next needs a Steam copy, and Back returns to the gate' (
    $gate.Groups[1].Value -match 'btnGo\.IsEnabled = InstallPlace\.CanInstall\(skyrimPath, true\);' -and
    $window -match 'btnBack\.Click \+= delegate \{ ShowChoices\(\); \};' -and
    $window -match '(?s)void ShowChoices\(\)\s*\{(?:(?!\r?\n        \}).)*?SetRoot\(installRoot\);' -and
    $window -match '(?s)void SetRoot\(string path\)\s*\{(?:(?!\r?\n        \}).)*?Gate\(\);')
Yes '1. the Skyrim line reads the same fact: no Steam copy is said as no Steam copy, whatever drive a Vortex folder is on' (
    $window.Contains('InstallPlace.SaySkyrim(skyrimPath.Length == 0 ? "" : skyrimDrive, root, out colour)'))

# ---- 2: built and run ----------------------------------------------------------
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;

namespace Thornswood
{
    // The fixture has no launcher log or real install path.
    static class Paths { public static string LogFile = null; }

    static class NoSteamCopyTest
    {
        static int fails;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fails++;
        }

        static int Main()
        {
            Yes("2. no Skyrim found: Install stays off with every box ticked", !InstallPlace.CanInstall("", true));
            Yes("2. and with a null path", !InstallPlace.CanInstall(null, true));
            Yes("2. Steam's copy found and every box ticked: Install is on", InstallPlace.CanInstall(@"D:\SteamLibrary\steamapps\common\Skyrim Special Edition", true));
            Yes("2. Steam's copy found and a box not ticked: Install stays off", !InstallPlace.CanInstall(@"D:\SteamLibrary\steamapps\common\Skyrim Special Edition", false));

            string colour;
            string said = InstallPlace.SaySkyrim("", @"C:\", out colour);
            Console.WriteLine("      said: " + said);
            Yes("2. the line says Thornswood needs Skyrim Special Edition from Steam", said.Contains("needs Skyrim Special Edition from Steam"));
            Yes("2. and names GOG, the Microsoft Store, Game Pass and Epic as not working",
                said.Contains("GOG") && said.Contains("Microsoft Store") && said.Contains("Game Pass") && said.Contains("Epic") && said.Contains("do not work"));
            Yes("2. in the warning colour", colour == "Warn");

            Console.WriteLine("driver: done, " + fails + " failed");
            return fails == 0 ? 0 : 1;
        }
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -Main 'Thornswood.NoSteamCopyTest' -File @(
        (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'), (Join-Path $App 'PathFence.cs'),
        (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'WholeFile.cs'), (Join-Path $App 'Swallow.cs')) `
        -Resource @{ 'skyrim-files.json' = (Join-Path (Join-Path $Repo 'records') 'skyrim-files.json') }
} catch { Write-Host ('      ' + $_.Exception.Message) }
Yes '2. InstallPlace builds with a driver' ($null -ne $dll)
if ($null -eq $dll) { Done }

$out = @(Invoke-LauncherExe $dll 2>&1 | ForEach-Object { "$_" })
foreach ($l in $out) {
    if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
    elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
    elseif ($l -match '^driver: ') { }
    else { Write-Host $l }
}
Yes '2. the driver ran and reported' (@($out | Where-Object { $_ -match '^driver: ' }).Count -eq 1)
Done
