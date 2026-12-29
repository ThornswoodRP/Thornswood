<#
  test-5692-display-ini.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5692-display-ini.ps1

  Display.cs reads and rewrites two of a person's own ini files: SSE
  Display Tweaks' SSEDisplayTweaks.ini (resolution, window mode, frame
  limit) and Skyrim's SkyrimPrefs.ini (iSize W and iSize H). The launcher
  owns only the lines it sets; every other line, their order, each line's
  end, a byte order mark and bytes that are not UTF-8 are the person's and
  must come back as they were (#5692, part of #4351). Nothing compiled
  Display.cs before.

  What it holds, with the shipped launcher\app\Display.cs built by the .NET
  SDK the launcher builds with (tests\Launcher-Csc.ps1) and run on scratch
  ini files:
    1. Get reads a live line and takes a commented one as not set;
    2. Write on a CRLF file with a byte order mark, a byte that is not UTF-8
       and no end on its last line changes only its own lines: a live one in
       place, a commented one uncommented in place, a missing one under its
       section with the file's own line end; the same key in another section
       is left; the file is otherwise byte for byte the same;
    3. Write on an LF file with neither section keeps LF, and adds them after
       an unended last line without running the two together;
    4. Write changes iSize W and iSize H and nothing else in an LF
       SkyrimPrefs.ini, and adds them to one that has neither;
    5. Write on a read-only ini says why it did not write, notes what threw
       through Swallow.Note (Display.Write and the file), and leaves the file
       as it was.
       Where the account can write a read-only file anyway it says SKIP.

  None of it needs Windows, so it runs wherever the SDK is. Writes only its
  scratch folder, and removes it, beyond the build Launcher-Csc.ps1 keeps
  under out\harness.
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
using System.Collections.Generic;
using System.IO;
using System.Text;
using Thornswood;

namespace Thornswood
{
    // Stand in for Paths and Swallow: this driver has scratch folders and no
    // launcher.log, so Swallow keeps each note where the driver can read it.
    static class Paths { public static string Game = ""; public static string LiveMyGames = ""; }
    static class Swallow
    {
        public static readonly List<string> Notes = new List<string>();
        public static void Note(string where, Exception e) { Notes.Add(where + ": " + e.GetType().Name); Console.WriteLine("note: " + where + ": " + e.Message); }
    }
}

static class IniDriver
{
    static int failed;
    static readonly byte[] Mark = { 0xEF, 0xBB, 0xBF };

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    // The bytes of the text, every character one byte, after the mark when asked.
    static byte[] Bytes(string text, bool mark)
    {
        byte[] body = Encoding.Latin1.GetBytes(text);
        if (!mark) return body;
        var all = new byte[Mark.Length + body.Length];
        Mark.CopyTo(all, 0);
        body.CopyTo(all, Mark.Length);
        return all;
    }

    static string Show(byte[] b)
    {
        return Encoding.Latin1.GetString(b).Replace("\r", "\\r").Replace("\n", "\\n");
    }

    static void Same(string name, string file, byte[] want)
    {
        byte[] got = File.ReadAllBytes(file);
        bool ok = got.Length == want.Length;
        for (int i = 0; ok && i < got.Length; i++) ok = got[i] == want[i];
        Yes(name, ok, ok ? null : "got " + Show(got) + " wanted " + Show(want));
    }

    static int Main(string[] a)
    {
        Paths.Game = Path.Combine(a[0], "Game");
        Paths.LiveMyGames = Path.Combine(a[0], "MyGames");
        string ini = Display.IniPath;
        Directory.CreateDirectory(Path.GetDirectoryName(ini));
        Directory.CreateDirectory(Paths.LiveMyGames);

        var c = new Display.Choice { Mode = "Fullscreen", FrameLimit = 60, VSync = true, Size = Display.ScreenMode.Parse("1920x1080") };
        bool changed;

        // \u00e9 is one byte, 0xE9, which is not UTF-8 on its own.
        string head = "; Display Tweaks, caf\u00e9 notes\r\n[Render]\r\n";
        string tail = "#Fullscreen=false\r\n  Borderless = true\r\nResolution=1920x1080\r\nEnableVSync=true\r\n[Misc]\r\nFullscreen=mine\r\nkeep=this   ; as typed";
        File.WriteAllBytes(ini, Bytes(head + tail, true));

        Yes("1. Get reads a live line", Display.Get("Borderless") == "true", Display.Get("Borderless"));
        Yes("1. and takes a commented one as not set", Display.Get("Fullscreen") == null, Display.Get("Fullscreen"));

        Yes("2. Write says it wrote", Display.Write(c, null, out changed) == null && changed, null);
        Same("2. only its own lines, in a CRLF file with a mark, a byte that is not UTF-8 and an unended last line", ini, Bytes(
            head + "FramerateLimit=60\r\nEnableTearing=false\r\n" +
            tail.Replace("#Fullscreen=false", "Fullscreen=true").Replace("  Borderless = true", "Borderless=false") +
            "\r\n[Window]\r\nAutoCenter=false", true));
        Yes("2. a second Write says nothing changed", Display.Write(c, null, out changed) == null && !changed, null);

        File.WriteAllBytes(ini, Bytes("[Display]\nFullscreen=mine\nkeep=\u00e9", false));
        Yes("3. Write on an LF file with neither section", Display.Write(c, null, out changed) == null && changed, null);
        Same("3. keeps LF, adds no mark, and adds them after the unended last line", ini, Bytes(
            "[Display]\nFullscreen=mine\nkeep=\u00e9\n[Render]\nFramerateLimit=60\nEnableTearing=false\nEnableVSync=true\nResolution=1920x1080\nBorderless=false\nFullscreen=true\n[Window]\nAutoCenter=false", false));

        string prefs = Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini");
        File.WriteAllBytes(prefs, Bytes("[Display]\n\tfGamma=1.0000\niSize W=1280\niSize H=720\n;iSize W=640\nbFull Screen=0\n", false));
        Yes("4. Write writes the new size", Display.Write(c, null, out changed) == null && changed, null);
        Same("4. and changes only iSize W and iSize H", prefs, Bytes("[Display]\n\tfGamma=1.0000\niSize W=1920\niSize H=1080\n;iSize W=640\nbFull Screen=0\n", false));
        File.WriteAllBytes(prefs, Bytes("[Display]\nbFull Screen=0\n", false));
        Yes("4. Write on one with no size in it", Display.Write(c, null, out changed) == null && changed, null);
        Same("4. adds both under [Display]", prefs, Bytes("[Display]\niSize H=1080\niSize W=1920\nbFull Screen=0\n", false));

        // 5. A write that cannot happen says why. Made read-only, the ini still
        // reads; Write's write throws, and that is noted, not passed off as
        // "not set". An account that writes a read-only file anyway (root on
        // Linux) cannot make the refusal, so it says SKIP there.
        string locked = "[Render]\r\nFullscreen=false\r\n";
        File.WriteAllBytes(ini, Bytes(locked, false));
        File.SetAttributes(ini, File.GetAttributes(ini) | FileAttributes.ReadOnly);
        bool refused = false;
        try { using (new FileStream(ini, FileMode.Open, FileAccess.Write)) { } }
        catch (UnauthorizedAccessException) { refused = true; }
        if (!refused)
            Console.WriteLine("SKIP  5. this account writes a read-only file anyway, so a refused write cannot be made here");
        else
        {
            Swallow.Notes.Clear();
            Yes("5. Write on a read-only ini says why it did not write", Display.Write(c, null, out changed) != null && !changed, null);
            Yes("5. and notes what threw, naming Display.Write and the file",
                Swallow.Notes.Exists(n => n.Contains("Display.Write") && n.Contains(ini)), string.Join(" / ", Swallow.Notes));
            Same("5. and leaves the file as it was", ini, Bytes(locked, false));
        }
        File.SetAttributes(ini, FileAttributes.Normal);
        return failed > 0 ? 1 : 0;
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'Display.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'IniFile.cs'), (Join-Path $App 'WholeFile.cs'))
    Yes 'the shipped Display.cs builds with a driver' $true
} catch { Yes 'the shipped Display.cs builds with a driver' $false $_.Exception.Message }
if (-not $dll) { Done }

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-5692-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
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
