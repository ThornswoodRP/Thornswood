<#
  test-8268-display-not-saved.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8268-display-not-saved.ps1

  #8268: a display setting that could not be saved said nothing. What wrote
  the game's ini files answered a bool, so "written" and "the ini was locked"
  differed only by true and false, and the callers dropped it. Display.Write
  answers null when every line is written and otherwise why not, in a
  person's words with the file named, and the exception goes to launcher.log
  with the file.

  What it holds, with the shipped launcher\app\Display.cs and Failure.cs
  built by the .NET SDK the launcher builds with (tests\Launcher-Csc.ps1)
  and run on scratch ini files that another handle holds open, the way
  Skyrim, Vortex or an editor holds them on Windows:
    1. Write on an SSEDisplayTweaks.ini held open says why it did not write,
       naming the file; launcher.log (Swallow.Note) gets Display.Write, the
       file and the exception; the file is as it was; and SkyrimPrefs.ini,
       which nothing holds, is still written.
    2. Write with no SSEDisplayTweaks.ini is not a failure and makes none:
       the Display card says the build has none.
    3. Write on a SkyrimPrefs.ini held open says why, naming the file, and
       launcher.log gets it too. With no SkyrimPrefs.ini it is not a failure
       (the game makes it on its first start). With both held it names both.
    4. Every caller in launcher/app uses what Write answers and shows it with
       Log. Read from the source.

  Runs everywhere the SDK is. Writes only its scratch folder, and removes
  it, beyond the build Launcher-Csc.ps1 keeps under out\harness.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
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

# ---- 4. the callers, read from the source ------------------------------------
$calls = 0; $shown = 0
foreach ($f in Get-ChildItem -LiteralPath $App -Filter '*.cs' -File) {
    $text = [IO.File]::ReadAllText($f.FullName)
    $calls += [regex]::Matches($text, '\bDisplay\.Write\(').Count
    $shown += [regex]::Matches($text, 'string (\w+) = Display\.Write\([^\n]*\n\s*if \(\1 != null\) Log\([^\n]*\1\);').Count
}
Yes "4. launcher/app calls Display.Write, and each call shows why it failed ($shown of $calls)" ($calls -gt 0 -and $shown -eq $calls)

# ---- 1 to 3. Display.cs on files it cannot write ------------------------------
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using Thornswood;

namespace Thornswood
{
    // Stand in for Paths and Swallow: this driver has scratch folders and no
    // launcher.log, so Swallow keeps each note where the driver can read it.
    static class Paths { public static string Game = ""; public static string LiveMyGames = ""; }
    static class Swallow
    {
        public static readonly List<string> Notes = new List<string>();
        public static void Note(string where, Exception e) { Notes.Add(where + " | " + e); }
    }
}

static class NotSavedDriver
{
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    static string Notes() { return string.Join(" / ", Swallow.Notes); }

    // Held open with no sharing, as Skyrim, Vortex or an editor can hold it.
    static FileStream Hold(string file) { return new FileStream(file, FileMode.Open, FileAccess.ReadWrite, FileShare.None); }

    static int Main(string[] a)
    {
        Paths.Game = Path.Combine(a[0], "Game");
        Paths.LiveMyGames = Path.Combine(a[0], "MyGames");
        string ini = Display.IniPath;
        Directory.CreateDirectory(Path.GetDirectoryName(ini));
        Directory.CreateDirectory(Paths.LiveMyGames);

        var c = new Display.Choice { Mode = "Fullscreen", Size = Display.ScreenMode.Parse("2560x1440") };
        string prefs = Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini");
        string text = "[Render]\r\nFullscreen=false\r\nBorderless=true\r\nResolution=1920x1080\r\n";
        string size = "[Display]\niSize W=1280\niSize H=720\n";
        string why; bool changed;
        bool Noted(string file) { return Swallow.Notes.Exists(n => n.Contains("Display.Write") && n.Contains(file) && n.Contains("Exception")); }

        // 1. A held SSEDisplayTweaks.ini.
        File.WriteAllText(ini, text); File.WriteAllText(prefs, size);
        Swallow.Notes.Clear();
        using (Hold(ini)) why = Display.Write(c, null, out changed);
        Yes("1. Write on a held SSEDisplayTweaks.ini says why it did not write", why != null, null);
        Yes("1. naming the file", why != null && why.Contains(ini), why);
        Yes("1. launcher.log gets Display.Write, the file and the exception", Noted(ini), Notes());
        Yes("1. the file is as it was", File.ReadAllText(ini) == text, File.ReadAllText(ini));
        Yes("1. SkyrimPrefs.ini is still written", File.ReadAllText(prefs).Contains("iSize W=2560") && changed, File.ReadAllText(prefs));

        // 2. No SSEDisplayTweaks.ini.
        File.Delete(ini);
        why = Display.Write(c, null, out changed);
        Yes("2. Write with no SSEDisplayTweaks.ini is not a failure", why == null, why);
        Yes("2. and makes no ini", !File.Exists(ini), null);

        // 3. A held SkyrimPrefs.ini.
        File.WriteAllText(ini, text); File.WriteAllText(prefs, size);
        Swallow.Notes.Clear();
        using (Hold(prefs)) why = Display.Write(c, null, out changed);
        Yes("3. Write on a held SkyrimPrefs.ini says why, naming the file", why != null && why.Contains(prefs), why);
        Yes("3. launcher.log gets Display.Write, the file and the exception", Noted(prefs), Notes());
        Yes("3. the file is as it was", File.ReadAllText(prefs) == size, File.ReadAllText(prefs));
        File.WriteAllText(ini, text);
        using (Hold(ini)) using (Hold(prefs)) why = Display.Write(c, null, out changed);
        Yes("3. with both held it names both, and says nothing changed", why != null && why.Contains(ini) && why.Contains(prefs) && !changed, why);
        File.Delete(prefs);
        why = Display.Write(c, null, out changed);
        Yes("3. no SkyrimPrefs.ini is not a failure", why == null && !File.Exists(prefs), why);
        return failed > 0 ? 1 : 0;
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'Display.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'IniFile.cs'), (Join-Path $App 'WholeFile.cs'))
    Yes 'the shipped Display.cs and Failure.cs build with a driver' $true
} catch { Yes 'the shipped Display.cs and Failure.cs build with a driver' $false $_.Exception.Message }
if (-not $dll) { Done }

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-8268-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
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
