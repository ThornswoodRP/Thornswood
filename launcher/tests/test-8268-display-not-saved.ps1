<#
  test-8268-display-not-saved.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8268-display-not-saved.ps1

  #8268: a display setting that could not be saved said nothing. Display.Set
  and SetPrefsSize answered a bool, so "written" and "the ini was locked"
  differed only by true and false, and the callers dropped it: the Settings
  page's Save said "Display settings written", a mode button said "Display
  mode set", and the start and Play checks read a failed write as "already
  right". Set now answers null when the line is written and otherwise why
  not, in a person's words with the file named, and the exception goes to
  launcher.log with the file.

  What it holds, with the shipped launcher\app\Display.cs and Failure.cs
  built by the .NET SDK the launcher builds with (tests\Launcher-Csc.ps1)
  and run on scratch ini files that another handle holds open, the way
  Skyrim, Vortex or an editor holds them on Windows:
    1. Set on an SSEDisplayTweaks.ini held open says why it did not write,
       naming the file; launcher.log (Swallow.Note) gets Display.Set, the
       file and the exception; the file is as it was.
    2. SetMode on that ini says why, and PinMode's line carries the reason.
    3. Set with no SSEDisplayTweaks.ini says it is not there, naming it.
    4. SetPrefsSize on a SkyrimPrefs.ini held open says why, naming the file,
       reports nothing changed, and launcher.log gets Display.SetPrefsSize,
       the file and the exception. With no SkyrimPrefs.ini it is not a
       failure (the game makes it on its first start).
    5. Every caller in launcher/app uses what Set, SetMode and MatchScreen
       answer, and shows it with Log: none calls them as a bare statement,
       and Save on the Settings page no longer says "written" after a write
       that failed. Read from the source.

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

# ---- 5. the callers, read from the source ------------------------------------
$calls = New-Object System.Collections.Generic.List[string]
$bare = New-Object System.Collections.Generic.List[string]
foreach ($f in Get-ChildItem -LiteralPath $App -Filter '*.cs' -File) {
    if ($f.Name -eq 'Display.cs') { continue }
    $n = 0
    foreach ($line in ([IO.File]::ReadAllText($f.FullName) -split "`n")) {
        $n++
        if ($line -notmatch '\bDisplay\.(Set|SetMode|MatchScreen)\(') { continue }
        $calls.Add($f.Name + ':' + $n)
        # A call whose answer is thrown away is a statement of its own.
        if ($line -match '^\s*Display\.(Set|SetMode|MatchScreen)\(') { $bare.Add($f.Name + ':' + $n + ': ' + $line.Trim()) }
    }
}
foreach ($b in $bare) { Write-Host ('      ' + $b) }
Yes ('5. launcher/app calls Display.Set, SetMode or MatchScreen (' + $calls.Count + ' places)') ($calls.Count -gt 0)
Yes ('5. none drops what it answers (' + $bare.Count + ' do)') ($bare.Count -eq 0)

foreach ($name in 'Shell.cs', 'ShellPlay.cs') {
    $text = [IO.File]::ReadAllText((Join-Path $App $name))
    $screens = [regex]::Matches($text, 'Display\.MatchScreen\(out (\w+)\);').Count
    $shown = [regex]::Matches($text, 'Display\.MatchScreen\(out (\w+)\);[^\n]*\n[^\n]*\n\s*if \(\1 != null\) Log\(\1\);').Count
    Yes ("5. $name shows each MatchScreen failure it is told ($shown of $screens)") ($screens -gt 0 -and $shown -eq $screens)
}
$shell = [IO.File]::ReadAllText((Join-Path $App 'Shell.cs'))
$save = [regex]::Match($shell, '(?s)static void SaveDisplay\(\)\s*\{.*?\n        \}')
Yes '5. Save on the Settings page tells the person when a line was not saved' ($save.Success -and $save.Value -match 'why = Display\.Set\(' -and $save.Value -match 'if \(why != null\)\s*\{\s*Log\(')
Yes '5. and says "written" only after that check' ($save.Success -and $save.Value.IndexOf('if (why != null)') -ge 0 -and $save.Value.IndexOf('Display settings written') -gt $save.Value.IndexOf('if (why != null)'))
Yes '5. a mode button tells the person when the mode was not set' ($shell -match 'string why = Display\.SetMode\(captured\);[\s\S]{0,120}if \(why != null\) Log\(')

# ---- 1 to 4. Display.cs on files it cannot write ------------------------------
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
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

        // 1. A held SSEDisplayTweaks.ini.
        string text = "[Render]\r\nFullscreen=false\r\nBorderless=true\r\nResolution=1920x1080\r\n";
        File.WriteAllText(ini, text);
        string why, pinned, modeWhy;
        Swallow.Notes.Clear();
        using (Hold(ini))
        {
            why = Display.Set("Resolution", "2560x1440");
            modeWhy = Display.SetMode("Fullscreen");
        }
        Yes("1. Set on a held SSEDisplayTweaks.ini says why it did not write", why != null, null);
        Yes("1. naming the file", why != null && why.Contains(ini), why);
        Yes("1. launcher.log gets Display.Set and the file", Swallow.Notes.Exists(n => n.Contains("Display.Set Resolution") && n.Contains(ini)), Notes());
        Yes("1. and the exception", Swallow.Notes.Exists(n => n.Contains("Display.Set Resolution") && n.Contains("Exception")), Notes());
        Yes("1. the file is as it was", File.ReadAllText(ini) == text, File.ReadAllText(ini));

        // 2. The mode on the same held file.
        Yes("2. SetMode on it says why, naming the file", modeWhy != null && modeWhy.Contains(ini), modeWhy);
        File.WriteAllText(ini, "[Render]\r\n#Fullscreen=false\r\n#Borderless=true\r\n");
        using (Hold(ini)) pinned = Display.PinMode();
        Yes("2. PinMode's line says the mode was not written and why, naming the file",
            pinned != null && pinned.StartsWith("Could not write the display mode") && pinned.Contains(ini), pinned);

        // 3. No SSEDisplayTweaks.ini.
        File.Delete(ini);
        why = Display.Set("Resolution", "2560x1440");
        Yes("3. Set with no SSEDisplayTweaks.ini says it is not there, naming it", why != null && why.Contains(ini) && why.Contains("not there"), why);
        Yes("3. and makes no ini", !File.Exists(ini), null);

        // 4. A held SkyrimPrefs.ini.
        MethodInfo size = typeof(Display).GetMethod("SetPrefsSize", BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public);
        Yes("4. Display has SetPrefsSize(width, height, out changed)", size != null && size.GetParameters().Length == 3 && size.ReturnType == typeof(string), size == null ? "none" : size.ToString());
        if (size != null && size.GetParameters().Length == 3)
        {
            string prefs = Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini");
            object[] args = { 1920, 1080, false };
            Yes("4. no SkyrimPrefs.ini is not a failure", size.Invoke(null, args) == null && !(bool)args[2], null);

            string before = "[Display]\niSize W=1280\niSize H=720\n";
            File.WriteAllText(prefs, before);
            Swallow.Notes.Clear();
            object said;
            args = new object[] { 1920, 1080, false };
            using (Hold(prefs)) said = size.Invoke(null, args);
            string prefsWhy = said as string;
            Yes("4. SetPrefsSize on a held SkyrimPrefs.ini says why, naming the file", prefsWhy != null && prefsWhy.Contains(prefs), prefsWhy);
            Yes("4. and says nothing changed", !(bool)args[2], null);
            Yes("4. launcher.log gets Display.SetPrefsSize, the file and the exception",
                Swallow.Notes.Exists(n => n.Contains("Display.SetPrefsSize") && n.Contains(prefs) && n.Contains("Exception")), Notes());
            Yes("4. the file is as it was", File.ReadAllText(prefs) == before, File.ReadAllText(prefs));
        }
        return failed > 0 ? 1 : 0;
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'Display.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'IniFile.cs'))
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
