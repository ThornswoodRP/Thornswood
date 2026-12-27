<#
  test-5272-setup-stop.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5272-setup-stop.ps1

  The setup window has a Stop button the whole time it installs, worded for
  the step it is on (#5272).

  Not now was switched off for the whole install, and the window's X said
  the install could not be stopped, so there was no way out of a long copy.
  Now the same button is Stop, named for the step (InstallWindow.StopLabel),
  and the X, Alt+F4 and Esc ask the same stop. The install thread stops
  before its next step, or before the next file of its copy: the points
  where a failure already stops it and puts things back (InstallSteps).

  WHAT THIS HOLDS.
    The window, read: Stop stays on when Install is pressed; a press while
    installing asks the stop and does not close the window; closing while
    installing asks the stop and says nothing about being unable to stop;
    the steps are handed the stop and tell the window each step's name.
    The steps, run: InstallSteps.cs is built with a driver by the .NET SDK
    the launcher builds with (tests\Launcher-Csc.ps1) and run against a
    pretend Steam copy and package:
      1. Stop asked from the start: the install stops before Finding Skyrim
         and nothing is copied.
      2. Own folder chosen, Stop pressed after the first file: the install
         stops during the copy, says so, and leaves no Payload and no
         Payload-next behind.
      3. Into the Steam copy, Stop pressed after the first file: the copy
         that was made is recorded for uninstalling, and no staging folder
         is left beside it.
      4. Stop never pressed: the install finishes as before, and the window
         is told each step's name, the copy among them.
    The built half SKIPs, never passes, without the .NET SDK.

  Nothing outside its own scratch folder is written, beyond the build
  Launcher-Csc.ps1 keeps under out\harness.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }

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
function Body([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return '' }
    $open = $text.IndexOf('{', $at); $depth = 0
    for ($i = $open; $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ } elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($at, $i - $at + 1) } }
    }
    return ''
}
function Code([string]$s) { (($s -split "`n") | ForEach-Object { $_ -replace '//.*$', '' }) -join "`n" }

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
$win = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs')).Replace("`r", '')
$sep = [IO.Path]::DirectorySeparatorChar

# ---- the window, read -------------------------------------------------------------
$start = Code (Body $win 'void Start()')
Yes 'Install leaves the button on, as Stop, for the whole install' (
    $start -match 'installing = true;' -and $start -notmatch 'btnClose\.IsEnabled = false;' -and (Code (Body $win 'void SetStage(')) -match 'btnClose\.Content = value == Stage\.Installing && !stopped \? StopLabel\(null\)')
Yes 'a press while installing asks the stop, and closes the window only when not installing' (
    $win -match 'btnClose\.Click \+= delegate \{ NotNowOrClose\(\); \};' -and (Code (Body $win 'void NotNowOrClose()')) -match 'if \(installing\) AskStop\(\);')
$closing = Code (Body $win 'void OnClosing(')
Yes 'the X and Alt+F4 while installing ask the same stop, and keep the window up for what it did' (
    $closing -match 'if \(!installing\)\s*\{' -and $closing -match 'e\.Cancel = true;' -and $closing -match 'AskStop\(\);')
Yes 'nothing says the install cannot be stopped any more' ($win -notmatch 'cannot be stopped part way')
$ask = Code (Body $win 'void AskStop()')
Yes 'Stop says it is stopping, once, and switches off until the install has stopped' (
    $ask -match 'if \(stopAsked\) return;' -and $ask -match 'stopAsked = true;' -and $ask -match 'btnClose\.IsEnabled = false;' -and $ask -match 'btnClose\.Content = "Stopping";')
Yes 'the steps are handed the stop and tell the window each step' ($win -match 'new InstallSteps\([^;]*\(\) => stopAsked, OnStep, Log\);')
$label = Code (Body $win 'internal static string StopLabel(')
Yes 'the button is worded for the copy, and plain Stop for every other step' (
    $label -match 'InstallSteps\.CopyStep \? "Stop copying" : "Stop"')

# ---- the steps, run ---------------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using Thornswood;

namespace Thornswood
{
    static class Swallow { public static void Note(string where, Exception e) { } }
}

static class StopDriver
{
    static int Main(string[] a)
    {
        var c = new InstallChoice { Root = a[0], Package = a[1], SteamRoot = a[2], SteamGame = a[3], MakeOwnGame = a[4] == "1",
                                    AvailableSpace = d => long.MaxValue / 4 };
        string when = a[5];
        var lines = new List<string>();
        var steps = new List<string>();
        int copied = 0;
        bool inCopy = false;
        Func<bool> asked = () => when == "start" || (when == "copy1" && inCopy && copied >= 1);
        var s = new InstallSteps(c, lines.Add, f => { if (inCopy && f > 0.05 && f < 1) copied++; }, q => true, asked,
                                 n => { steps.Add(n); inCopy = n == InstallSteps.CopyStep; });
        var o = new MemoryStream();
        using (var w = new Utf8JsonWriter(o))
        {
            w.WriteStartObject();
            try { s.Run(); w.WriteNull("stop"); }
            catch (InstallStop e) { w.WriteString("stop", e.Message); }
            w.WriteNumber("copied", copied);
            w.WriteStartArray("steps");
            foreach (string n in steps) w.WriteStringValue(n);
            w.WriteEndArray();
            w.WriteStartArray("lines");
            foreach (string l in lines) w.WriteStringValue(l);
            w.WriteEndArray();
            w.WriteEndObject();
        }
        Console.Out.Write(Encoding.UTF8.GetString(o.ToArray()));
        return 0;
    }
}
'@

if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  1 to 4, the install steps run with Stop: the .NET SDK the launcher builds with is not on this machine'
    Done
}

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @(
        (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'),
        (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'PathFence.cs'), (Join-Path $App 'WholeFile.cs')) `
        -Resource @{ 'skyrim-files.json' = (Join-Path (Join-Path $Repo 'records') 'skyrim-files.json') }
} catch { Yes 'the install steps build with a driver' $false $_.Exception.Message; Done }
Yes 'the install steps build with a driver' ($null -ne $dll)

function Under([string]$dir, [string]$rel) { return [IO.Path]::Combine($dir, $rel.Replace('\', [string]$sep)) }
function Put([string]$path, [string]$text) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path)
    [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false)))
}
$T = Join-Path $Scratch ('setup-stop-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $T
$build = [ordered]@{
    'Data\A-First.esp'                      = 'first'
    'Data\B-Second.esp'                     = 'second'
    'Data\SKSE\Plugins\MpClientPlugin.dll'  = 'client'
}
function Fixture([string]$name) {
    $base = Join-Path $T $name
    $steam = Join-Path $base 'Steam'
    $game = Under $steam 'steamapps\common\Skyrim Special Edition'
    Put (Join-Path $game 'SkyrimSE.exe') 'not 1.6.1170'
    Put (Under $game 'Data\Skyrim.esm') 'bethesda'
    $pkg = Join-Path $base 'package'
    foreach ($k in $build.Keys) { Put (Under (Join-Path $pkg 'Game') $k) $build[$k] }
    $root = Join-Path $base 'Thornswood'
    Put (Under $root 'Profile\accepted.json') '{}'
    return [pscustomobject]@{ Steam = $steam; Game = $game; Package = $pkg; Root = $root; Profile = (Join-Path $root 'Profile') }
}
function Install($f, [bool]$own, [string]$when) {
    $out = @(Invoke-LauncherExe $dll $f.Root $f.Package $f.Steam $f.Game $(if ($own) { '1' } else { '0' }) $when)
    $code = $LASTEXITCODE
    $text = ($out -join "`n")
    try { $r = $text | ConvertFrom-Json } catch { $r = $null }
    if ($code -ne 0 -or $null -eq $r) { return [pscustomobject]@{ stop = ('the driver exited ' + $code + ': ' + $text); copied = -1; steps = @(); lines = @() } }
    return $r
}
function Staging([string]$dir) { @(Get-ChildItem -LiteralPath $dir -Recurse -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '.tw-setup-*' }).Count }

try {
    $f1 = Fixture 'from-the-start'
    $r1 = Install $f1 $true 'start'
    Yes '1. Stop from the start stops before Finding Skyrim' ([string]$r1.stop -match '^You pressed Stop, so the install stopped before "Finding Skyrim"') ([string]$r1.stop)
    Yes '1. and nothing was copied' ($r1.copied -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $f1.Profile 'Payload')) -and -not (Test-Path -LiteralPath (Join-Path $f1.Profile 'Payload-next')))

    $f2 = Fixture 'own-folder'
    $r2 = Install $f2 $true 'copy1'
    Yes '2. Stop during the copy stops it there, and says so' ([string]$r2.stop -match 'stopped while it copied Thornswood''s own files' -and $r2.copied -eq 1) ([string]$r2.stop + ' / copied ' + $r2.copied)
    Yes '2. no Payload-next is left, as after a copy that failed' (-not (Test-Path -LiteralPath (Join-Path $f2.Profile 'Payload-next')))
    Yes '2. and no Payload, so the launcher does not take the own folder for made' (-not (Test-Path -LiteralPath (Join-Path $f2.Profile 'Payload')))
    Yes '2. nothing was written into the Steam copy' (-not (Test-Path -LiteralPath (Under $f2.Game 'Data\A-First.esp')))

    $f3 = Fixture 'steam-copy'
    $r3 = Install $f3 $false 'copy1'
    Yes '3. Stop during the copy into the Steam copy stops it there' ([string]$r3.stop -match 'stopped while it copied' -and $r3.copied -eq 1) ([string]$r3.stop)
    $manifest = Join-Path $f3.Profile 'installed-into-game.txt'
    $listed = if (Test-Path -LiteralPath $manifest) { @([IO.File]::ReadAllLines($manifest)) } else { @() }
    Yes '3. the file it copied is recorded for uninstalling, under its own name' (
        (Test-Path -LiteralPath (Under $f3.Game 'Data\A-First.esp')) -and @($listed | Where-Object { $_ -match 'A-First\.esp$' -and $_ -notmatch '^setup\|' }).Count -eq 1) ($listed -join ' / ')
    Yes '3. the files it did not reach are not there' (-not (Test-Path -LiteralPath (Under $f3.Game 'Data\B-Second.esp')))
    Yes '3. no staging folder is left beside the game files' ((Staging $f3.Game) -eq 0)

    $f4 = Fixture 'never'
    $r4 = Install $f4 $true 'never'
    Yes '4. never pressed, the install finishes as before' ($null -eq $r4.stop) ([string]$r4.stop)
    Yes '4. every file is in Payload' (@($build.Keys | Where-Object { Test-Path -LiteralPath (Under (Join-Path $f4.Profile 'Payload') $_) }).Count -eq $build.Count)
    $names = @($r4.steps)
    Yes '4. the window is told each step, the copy after Finding Skyrim' (
        $names.Count -ge 3 -and $names[0] -eq 'Finding Skyrim' -and $names -contains 'Installing the mods') ($names -join ', ')
}
finally { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue }

Done
