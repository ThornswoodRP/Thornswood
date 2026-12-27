<#
  test-4814-old-music.ps1

      pwsh -NoProfile -File launcher\tests\test-4814-old-music.ps1

  Issue #4814. Until #3207 (PR #3427) the menu theme played in a hidden
  WebView2. It kept a browser profile of its own in Profile\MusicBrowser and
  wrote its page, menu-music-host.html, into Profile\Music beside the track.
  The theme plays from the launcher itself since, nothing reads either, and
  nothing removed them: every install that ran an older launcher kept a whole
  unused browser profile until an uninstall took Profile.

  LocalKeep.Tidy, the start's one look at the launcher's own files, takes
  them now (LocalKeep.DropOldMusic), quietly, with one line in launcher.log.
    1. From the code: Tidy asks DropOldMusic for Paths.ProfileDir, and no
       file in launcher\app but LocalKeep.cs names the folder or the page,
       so nothing makes them again.
    2. The real LocalKeep.cs, built with stand-ins for the paths, on a scratch
       Profile:
       - the folder, with what WebView2 left in it, and the page go, and the
         theme and anything else in Profile\Music stay;
       - a second start finds nothing and removes nothing;
       - Tidy says it once in launcher.log, and nothing on the next start;
       - no Profile at all is nothing to do;
       - a MusicBrowser that is a link goes as a link, and what it points at
         is kept.

  Nothing is started and nothing outside its scratch folder is touched.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $root 'tests/Launcher-Csc.ps1')
$app = Join-Path $root 'launcher/app'
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done { Write-Host ''; Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail); exit ([int]($script:fail -gt 0)) }

# ---- 1: the code -------------------------------------------------------------
$keep = [IO.File]::ReadAllText((Join-Path $app 'LocalKeep.cs'))
$tidyAt = $keep.IndexOf('public static void Tidy(DateTime now)')
$tidyEnd = if ($tidyAt -ge 0) { $keep.IndexOf('public const string OldMusicBrowser', $tidyAt) } else { -1 }
$tidy = if ($tidyAt -ge 0 -and $tidyEnd -gt $tidyAt) { $keep.Substring($tidyAt, $tidyEnd - $tidyAt) } else { '' }
Yes 'LocalKeep.Tidy asks DropOldMusic for the install''s Profile' ($tidy.Contains('DropOldMusic(Paths.ProfileDir)'))
Yes 'LocalKeep names the old folder MusicBrowser and the old page menu-music-host.html' (
    $keep.Contains('public const string OldMusicBrowser = "MusicBrowser";') -and $keep.Contains('public const string OldMusicPage = "menu-music-host.html";'))
$makers = @(Get-ChildItem -LiteralPath $app -Filter '*.cs' -File | Where-Object {
    $_.Name -ne 'LocalKeep.cs' -and ([IO.File]::ReadAllText($_.FullName) -match '"MusicBrowser"|menu-music-host\.html') } | ForEach-Object { $_.Name })
Yes ('no other launcher file names the folder or the page, so nothing makes them again (found: ' + ($makers -join ', ') + ')') ($makers.Count -eq 0)

# ---- 2: the real LocalKeep.cs on a scratch Profile ---------------------------
$driver = @'
using System;
using System.IO;
using System.Text;
namespace Thornswood
{
    static class Paths { public static string LogFile; public static string ProfileDir; }
    static class Diag { public static string ReportDir; }
    public static class OldMusicTest
    {
        static int failed;
        static void Yes(string name, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name);
            if (!ok) failed++;
        }
        static void Put(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, text, new UTF8Encoding(false));
        }
        static string Read(string path) { return File.Exists(path) ? File.ReadAllText(path) : ""; }
        static int Count(string text, string what)
        {
            int n = 0, at = 0;
            while ((at = text.IndexOf(what, at, StringComparison.Ordinal)) >= 0) { n++; at += what.Length; }
            return n;
        }

        public static int Main(string[] args)
        {
            string t = args[0];
            string profile = Path.Combine(t, "Profile");
            Paths.ProfileDir = profile;
            Paths.LogFile = Path.Combine(profile, "launcher.log");
            Diag.ReportDir = Path.Combine(profile, "Reports");
            string browser = Path.Combine(profile, "MusicBrowser");
            string page = Path.Combine(profile, "Music", "menu-music-host.html");
            string theme = Path.Combine(profile, "Music", "thornswood-theme.mp3");
            string other = Path.Combine(profile, "Music", "notes.txt");
            Put(Path.Combine(browser, "EBWebView", "Local State"), "state");
            Put(Path.Combine(browser, "EBWebView", "Default", "Preferences"), "{}");
            Put(page, "<!doctype html>");
            Put(theme, "ID3");
            Put(other, "mine");

            int gone = LocalKeep.DropOldMusic(profile);
            Yes("an install with both says it removed the two (" + gone + ")", gone == 2);
            Yes("  Profile\\MusicBrowser is gone, with what WebView2 left in it", !Directory.Exists(browser));
            Yes("  Profile\\Music\\menu-music-host.html is gone", !File.Exists(page));
            Yes("  the theme and anything else in Profile\\Music stay", Read(theme) == "ID3" && Read(other) == "mine");
            Yes("a second look finds nothing and removes nothing", LocalKeep.DropOldMusic(profile) == 0 && Read(theme) == "ID3");

            Put(Path.Combine(browser, "EBWebView", "Local State"), "state");
            Put(page, "<!doctype html>");
            LocalKeep.Tidy(DateTime.Now);
            string log = Read(Paths.LogFile);
            Yes("the start's Tidy takes them", !Directory.Exists(browser) && !File.Exists(page));
            Yes("  and says so once in launcher.log", Count(log, "Removed what the old menu music browser left in Profile (MusicBrowser, menu-music-host.html)") == 1);
            LocalKeep.Tidy(DateTime.Now);
            Yes("the next start says nothing more", Read(Paths.LogFile) == log);

            Yes("no Profile at all is nothing to do", LocalKeep.DropOldMusic(Path.Combine(t, "none")) == 0 && LocalKeep.DropOldMusic(null) == 0);

            string outside = Path.Combine(t, "outside");
            Put(Path.Combine(outside, "keep.txt"), "theirs");
            bool linked = false;
            try { Directory.CreateSymbolicLink(browser, outside); linked = true; }
            catch (Exception ex) { Console.WriteLine("SKIP  a MusicBrowser that is a link: this account may not make one here (" + ex.GetType().Name + ")"); }
            if (linked)
            {
                int n = LocalKeep.DropOldMusic(profile);
                Yes("a MusicBrowser that is a link goes as a link (" + n + ")", n == 1 && !Directory.Exists(browser) && !File.Exists(browser));
                Yes("  and what it pointed at is kept", Read(Path.Combine(outside, "keep.txt")) == "theirs");
            }

            Console.WriteLine("driver: " + failed + " failed");
            return failed == 0 ? 0 : 1;
        }
    }
}
'@
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-4814-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    $exe = $null
    try { $exe = Build-LauncherCode -File (Join-Path $app 'Swallow.cs'), (Join-Path $app 'LocalKeep.cs') -Source $driver -Exe -Main 'Thornswood.OldMusicTest' }
    catch { Yes ('the real LocalKeep.cs builds with the launcher''s SDK: ' + $_.Exception.Message) $false }
    if ($exe) {
        $null = New-Item -ItemType Directory -Force -Path $work
        $out = @(Invoke-LauncherExe $exe $work)
        foreach ($l in $out) {
            if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
            elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
            else { Write-Host $l }
        }
        Yes 'the driver ran and reported' (@($out | Where-Object { $_ -match '^driver: ' }).Count -eq 1)
    }
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
Done
