<#
  test-10481-display-settings.ps1

      pwsh -NoProfile -File .\launcher\tests\test-10481-display-settings.ps1

  #10481: most of the launcher's Display card did nothing. Each choice was
  written to one line of SSE Display Tweaks' ini, and Display Tweaks reads
  most of its lines in some modes only, or needs a second one beside them.
  The Display card itself is worked in test-window-starts.ps1.

  What it holds, with the shipped launcher\app\Display.cs built by the .NET
  SDK the launcher builds with (tests\Launcher-Csc.ps1), written over the
  lines the collection ships and then read back, for a 3440x1440 screen at
  144 Hz:
    1. Borderless that follows the screen is the screen's size, not stretched.
    2. A smaller pick in Borderless is stretched over the screen
       (BorderlessUpscale), not left a small window in the corner.
    3. A pick in Fullscreen reaches SkyrimPrefs.ini, where exclusive full
       screen takes its size from.
    4. Windowed that follows the screen has room for its frame and sits in
       the middle (AutoCenter); a pick that fits is kept, and one as big as
       the screen is not used.
    5. VSync off turns EnableTearing on, without which it does nothing
       outside exclusive full screen; VSync on turns it off again.
    6. The frame limit writes FramerateLimit alone. MaximumRefreshRate is the
       screen's, whatever the limit.
    7. With a screen that cannot be read, a pick is still written and nothing
       is guessed about the rest.
    8. What the file says is read back as the same choices.

  Runs everywhere the SDK is. Writes only its scratch folder, and removes
  it, beyond the build Launcher-Csc.ps1 keeps under out\harness.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }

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
using System.IO;
using System.Linq;
using Thornswood;

namespace Thornswood
{
    // Stand in for Paths and Swallow: this driver has scratch folders and no launcher.log.
    static class Paths { public static string Game = ""; public static string LiveMyGames = ""; }
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("note: " + where + ": " + e.Message); } }
}

static class SettingsDriver
{
    static int failed;
    static string ini, prefs;

    // The lines these choices touch, as the collection ships them.
    const string Shipped = "[Render]\r\n#Fullscreen=false\r\n#Borderless=true\r\nBorderlessUpscale=false\r\n#Resolution=1920x1080\r\n#ResolutionScale=0.75\r\n" +
        "EnableVSync=true\r\nEnableTearing=false\r\nMaximumRefreshRate=240\r\nFramerateLimit=240\r\n[HAVOK]\r\nMaximumFramerate=240\r\n[Window]\r\nAutoCenter=false\r\n";

    static readonly Display.ScreenMode Screen = new Display.ScreenMode { Width = 3440, Height = 1440, Hz = 144 };

    // Written over the shipped file, then every "key=value" looked for as the one live line of its key.
    static void Gives(string name, Display.Choice c, Display.ScreenMode screen, params string[] want)
    {
        File.WriteAllText(ini, Shipped);
        File.WriteAllText(prefs, "[Display]\r\nbFull Screen=1\r\niSize W=800\r\niSize H=600\r\n");
        bool changed;
        string why = Display.Write(c, screen, out changed);
        string[] lines = File.ReadAllLines(ini).Concat(File.ReadAllLines(prefs)).ToArray();
        var wrong = want.Where(w => lines.Count(l => l.StartsWith(w.Substring(0, w.IndexOf('=') + 1))) != 1 || !lines.Contains(w)).ToList();
        bool ok = why == null && wrong.Count == 0;
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok ? "" : " | " + why + " wrong: " + string.Join(", ", wrong) + " in " + string.Join(" ; ", lines)));
        if (!ok) failed++;
    }

    static Display.Choice Of(string mode, string size = null, int limit = 0, bool vsync = true)
    {
        return new Display.Choice { Mode = mode, Size = Display.ScreenMode.Parse(size), FrameLimit = limit, VSync = vsync };
    }

    static int Main(string[] a)
    {
        Paths.Game = Path.Combine(a[0], "Game");
        Paths.LiveMyGames = Path.Combine(a[0], "MyGames");
        ini = Display.IniPath;
        prefs = Path.Combine(Paths.LiveMyGames, "SkyrimPrefs.ini");
        Directory.CreateDirectory(Path.GetDirectoryName(ini));
        Directory.CreateDirectory(Paths.LiveMyGames);

        Gives("1. Borderless follows the screen, not stretched", Of("Borderless"), Screen,
            "Fullscreen=false", "Borderless=true", "Resolution=3440x1440", "BorderlessUpscale=false", "AutoCenter=false", "iSize W=3440", "iSize H=1440");
        Gives("2. a smaller pick in Borderless is stretched over the screen", Of("Borderless", "1920x1080"), Screen,
            "Borderless=true", "Resolution=1920x1080", "BorderlessUpscale=true");
        Gives("3. a pick in Fullscreen reaches SkyrimPrefs.ini", Of("Fullscreen", "2560x1080"), Screen,
            "Fullscreen=true", "Borderless=false", "BorderlessUpscale=false", "iSize W=2560", "iSize H=1080");
        Gives("4. Windowed follows the screen with room for its frame, in the middle", Of("Windowed"), Screen,
            "Fullscreen=false", "Borderless=false", "BorderlessUpscale=false", "Resolution=2580x1080", "AutoCenter=true");
        Gives("4. a window size that fits is kept", Of("Windowed", "1920x1080"), Screen, "Resolution=1920x1080", "AutoCenter=true");
        Gives("4. one as big as the screen is not used", Of("Windowed", "3440x1440"), Screen, "Resolution=2580x1080");
        Gives("5. VSync off turns tearing on", Of("Borderless", null, 0, false), Screen, "EnableVSync=false", "EnableTearing=true");
        Gives("5. VSync on leaves it off", Of("Borderless"), Screen, "EnableVSync=true", "EnableTearing=false");
        Gives("6. a frame limit of 30 does not slow the screen", Of("Fullscreen", null, 30), Screen, "FramerateLimit=30", "MaximumRefreshRate=145", "MaximumFramerate=240");
        Gives("6. no frame limit does not leave the screen at 60 Hz", Of("Fullscreen"), Screen, "FramerateLimit=0", "MaximumRefreshRate=145");
        Gives("7. with no screen to read, a pick is written and the rest is left", Of("Borderless", "1920x1080"), null,
            "Resolution=1920x1080", "BorderlessUpscale=false", "MaximumRefreshRate=240", "iSize W=1920");
        Gives("7. and with no pick either, no size is", Of("Windowed"), null, "Borderless=false", "#Resolution=1920x1080", "iSize W=800");

        Gives("8. a last set of choices is written", Of("Fullscreen", "1920x1080", 90, false), Screen, "FramerateLimit=90");
        Display.Choice back = Display.InFile();
        bool same = back.Mode == "Fullscreen" && back.Size.ToString() == "1920x1080" && back.FrameLimit == 90 && !back.VSync;
        Console.WriteLine((same ? "PASS  " : "FAIL  ") + "8. and reads back as the same ones");
        if (!same) failed++;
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

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-10481-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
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
