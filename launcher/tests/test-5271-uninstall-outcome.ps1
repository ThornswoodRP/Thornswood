<#
  test-5271-uninstall-outcome.ps1

  WHY THIS EXISTS. The uninstall ran on the window's own thread (#5271).
  DoUninstall called Uninstall.Begin there, and Begin closes the game through
  Checks.CloseGame, which waits up to a minute for a stuck one, so the window
  froze and none of the status lines Begin said were drawn. When it worked
  there was no last message: the farewell ended with exit 0 when the install
  folder was gone. When Begin stopped after the shortcut and the Installed
  apps entry were gone it still said "Nothing was removed". And when the
  handover script could not be made, Finish returned as if it had been and
  the launcher closed with the rest undone and nothing said.

  WHAT IT CHECKS.
    1. By text: DoUninstall only asks, and starts RunUninstall. RunUninstall
       runs Uninstall.Run through OffThread, posts each line said back to
       the window, and quits only when Run says the script is running.
       Begin writes down each thing it takes away.
    2. Built and run, the whole launcher and a driver:
       a. a stop with nothing gone says "Nothing was removed"; a stop after
          the shortcut and the Installed apps entry names both and does not;
       b. a script that cannot be made (Root a drive's root, which the
          script's fence refuses) is a reason from Finish, not a return as
          if it ran, and its unused farewell is cleared;
       c. the message for that names what went and what is still there,
          read off the disk;
       d. a farewell that cannot be written is a reason from Finish too,
          with no handover script: handing over without it would end the
          uninstall with no last word.
    3. The farewell, run by this PowerShell with its one MessageBox line
       swapped for printing: with the install folder gone it still says
       Thornswood is uninstalled, and what went outside it.

  Off Windows the farewell's Windows Forms line is not loaded, which it
  goes past ($ErrorActionPreference SilentlyContinue), and the swap means it
  is never called. Nothing outside its own scratch folder is read or
  written, beyond reading the repository.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # builds launcher code the way the project does (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }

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
function Read([string]$rel) { [IO.File]::ReadAllText((Join-Path $Repo $rel)) }
function Body([string]$src, [string]$head) {
    $i = $src.IndexOf($head)
    if ($i -lt 0) { return '' }
    $open = $src.IndexOf('{', $i)
    $depth = 0
    for ($j = $open; $j -lt $src.Length; $j++) {
        if ($src[$j] -eq '{') { $depth++ }
        elseif ($src[$j] -eq '}') { $depth--; if ($depth -eq 0) { return $src.Substring($open, $j - $open + 1) } }
    }
    return ''
}

# ---- 1: by text ----------------------------------------------------------------
$shell = Read 'launcher/app/Shell.cs'
$un = Read 'launcher/app/Uninstall.cs'

$du = Body $shell 'static async void DoUninstall()'
Yes 'DoUninstall is found' ($du.Length -gt 0)
Yes 'DoUninstall does no uninstall work on the window''s thread: no Begin, RemoveNow or Finish in it' (
    $du.Length -gt 0 -and $du -notmatch 'Uninstall\.(Begin|RemoveNow|Finish|Run)\(')
Yes 'it starts RunUninstall once the question is answered' ($du -match '(?s)if \(!uninstall\) return;\s*Begin\(RunUninstall\(dropMods\)\);')

$ru = Body $shell 'static async System.Threading.Tasks.Task RunUninstall(bool dropMods)'
Yes 'RunUninstall runs Uninstall.Run, the closing of the game among it, through OffThread' ($ru -match 'await OffThread\(delegate \{ done = Uninstall\.Run\(cfg, dropMods, say, runningFrom\); \}\);')
Yes 'each line said goes back to the window''s thread as it is said' ($ru -match 'Action<string> say = delegate\(string m\) \{ Dispatcher\.UIThread\.Post\(new Action\(delegate \{ Log\(m\); \}\)\); \};')
Yes 'a close while it runs is refused with what it is doing (stallDoing)' ($ru -match 'stallDoing = "uninstalling";')
Yes 'the two second tick is stopped before it starts' ($ru -match '(?s)if \(timer != null\) timer\.Stop\(\);.*await OffThread')
$q = $ru.IndexOf('Quit();')
Yes 'it quits only when the script is running' ($q -gt 0 -and $ru -match 'if \(done\.Handed\) \{ Quit\(\); return; \}' -and $ru.IndexOf('Quit();', $q + 1) -lt 0)
Yes 'and otherwise stays open with the one message Run wrote' ($ru -match '(?s)btnUninstall\.IsEnabled = true;.*Ask\.Tell\(done\.Message,')

$run = Body $un 'public static Outcome Run(Config cfg, bool deleteMods, Action<string> say, string runningFrom)'
Yes 'Run gives Begin the list it writes what went into' ($run -match 'rest = Begin\(cfg, deleteMods, say, removed\);')
Yes 'a stop in Begin ends in Stopped, with that list' ($run -match 'return new Outcome \{ Message = Stopped\(stopped, removed\) \};')
Yes 'Finish''s reason ends in NotHanded, with what was there before RemoveNow' ($run -match '(?s)string\[\] there = Present\(rest\);.*RemoveNow\(rest, runningFrom\).*string why = Finish\(later, deleteMods, true, removed\);.*NotHanded\(why, removed, there\)')

$begin = Body $un 'public static string[] Begin(Config cfg, bool deleteMods, Action<string> say, List<string> removed = null)'
Yes 'Begin writes down the shortcuts it removed' ($begin -match 'int shortcuts = DropShortcuts\(\);\s*if \(shortcuts > 0\) Went\(removed,')
Yes 'and the Installed apps entry, when there was one' ($begin -match 'if \(Register\.Forget\(\)\) Went\(removed, "its entry in Installed apps"\);')
Yes 'and the setup leftovers, and its files in the Steam copy' ($begin -match 'DropScratch\(say, removed\);' -and $begin -match 'Went\(removed, gone\.ToString\("n0"\) \+ " of its files in your Skyrim on Steam"\);')
Yes 'Begin''s own stops no longer say nothing has been removed, which the end message now says truly' ($un -notmatch 'Nothing has been removed')

# ---- 2 and 3: the launcher, built and run --------------------------------------
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$T = Join-Path $Scratch ('uninstall-outcome-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $T

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    static class UninstallOutcomeTest
    {
        static int fails;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fails++;
        }
        static void Put(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, text, new UTF8Encoding(false));
        }

        static int Main(string[] args)
        {
            string t = args[0];
            Environment.SetEnvironmentVariable("TMP", t);
            Environment.SetEnvironmentVariable("TEMP", t);
            // Off Windows the temp folder is read from TMPDIR alone.
            Environment.SetEnvironmentVariable("TMPDIR", t);

            // a: a stop in Begin.
            string none = Uninstall.Stopped("Windows' Skyrim folder is still redirected.", new List<string>());
            Yes("a stop with nothing gone says nothing was removed", none.EndsWith("Nothing was removed."));
            var early = new List<string> { "the launcher's shortcut", "its entry in Installed apps" };
            string some = Uninstall.Stopped("Could not clear the setup leftovers.", early);
            Yes("a stop after the shortcut and the Installed apps entry does not say nothing was removed", !some.Contains("Nothing was removed"));
            Yes("and names both as removed", some.Contains("It had already removed:") && some.Contains("    the launcher's shortcut") && some.Contains("    its entry in Installed apps"));

            // b: the script cannot be made. Root a drive's root is what the
            // script's last fence refuses; nothing is deleted or started.
            string root = Path.Combine(t, "Thornswood");
            Paths.Init(root);
            Paths.Root = Path.GetPathRoot(t);
            string why = Uninstall.Finish(new string[0], true, false, early);
            Yes("a script that cannot be made is a reason from Finish, not a return as if it ran", !string.IsNullOrEmpty(why));
            Yes("and the farewell it would have run is cleared", !File.Exists(Path.Combine(t, "thornswood-farewell.ps1")));
            Yes("and no handover script was written", !File.Exists(Path.Combine(t, "thornswood-uninstall.cmd")));

            // c: the message for it, read off the disk.
            string went = Path.Combine(root, "Your Mods");
            string still = Path.Combine(root, "Launcher");
            Put(Path.Combine(went, "a.esp"), "x");
            Put(Path.Combine(still, "Thornswood.exe"), "exe");
            string[] there = { went, still };
            Directory.Delete(went, true);
            string said = Uninstall.NotHanded(why ?? "no reason", early, there);
            Yes("it does not say nothing was removed", !said.Contains("Nothing was removed"));
            Yes("it names what went: Begin's steps and the folder that is gone", said.Contains("Removed:") && said.Contains("    the launcher's shortcut") && said.Contains("    " + went));
            int s = said.IndexOf("Still there:");
            Yes("and what is still there, after it", s > 0 && said.IndexOf("    " + still, s) > s && said.IndexOf("    " + went, s) < 0);
            Yes("and that the launcher stayed open", said.Contains("The launcher has stayed open."));
            string nothing = Uninstall.NotHanded("why", new List<string>(), new string[] { still });
            Yes("with nothing gone at all it says so", nothing.Contains("Nothing was removed.") && !nothing.Contains("Removed:"));

            // d: the farewell cannot be written. A folder where its file goes
            // makes the write fail; Root is a folder the script would take.
            string farewellPath = Path.Combine(t, "thornswood-farewell.ps1");
            Directory.CreateDirectory(farewellPath);
            Paths.Init(Path.Combine(t, "kept", "Thornswood"));
            Directory.CreateDirectory(Paths.Root);
            string noWord = Uninstall.Finish(new string[0], true, false, early);
            Yes("a farewell that cannot be written is a reason from Finish, not a handover with no last word", !string.IsNullOrEmpty(noWord) && noWord.Contains("could not write the message the uninstall ends with"));
            Yes("and no handover script was written for it", !File.Exists(Path.Combine(t, "thornswood-uninstall.cmd")));
            Yes("and the install folder is still there", Directory.Exists(Paths.Root));
            string shown = Uninstall.NotHanded(noWord ?? "no reason", early, new string[] { Paths.Root });
            Yes("the message for it says why, and that the launcher stayed open", shown.StartsWith(noWord ?? "\0") && shown.Contains("The launcher has stayed open."));
            Directory.Delete(farewellPath);

            // 3: the farewell with the install folder gone.
            Paths.Init(Path.Combine(t, "gone", "Thornswood"));
            string note = Uninstall.WriteFarewell(true, early);
            Console.WriteLine("farewell-gone: " + note);

            Console.WriteLine("driver: done, " + fails + " failed");
            return fails == 0 ? 0 : 1;
        }
    }
}
'@

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.UninstallOutcomeTest' }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the whole launcher and the driver build the way the project does' ($null -ne $dll)
if ($null -eq $dll) { Done }

$out = Invoke-LauncherExe $dll $T 2>&1 | ForEach-Object { "$_" }
$farewell = $null
foreach ($l in $out) {
    if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
    elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
    elseif ($l -match '^farewell-gone: (.+)$') { $farewell = $Matches[1] }
    elseif ($l -match '^driver: ') { }
    else { Write-Host $l }
}
Yes 'the driver ran and reported' (@($out | Where-Object { $_ -match '^driver: ' }).Count -eq 1)

# ---- 3: the farewell, run with its message printed instead of shown -----------
Yes 'the driver wrote the farewell into its own temp folder' ($farewell -and $farewell.StartsWith($T) -and (Test-Path -LiteralPath $farewell))
if ($farewell -and (Test-Path -LiteralPath $farewell)) {
    $src = [IO.File]::ReadAllText($farewell)
    $show = '[void][System.Windows.Forms.MessageBox]::Show($msg, ''Thornswood'', ''OK'', ''Information'')'
    Yes 'the farewell shows its message with one line, which this swaps for printing it' $src.Contains($show)
    $copy = Join-Path $T 'farewell-printed.ps1'
    [IO.File]::WriteAllText($copy, $src.Replace($show, 'Write-Output $msg'), (New-Object Text.UTF8Encoding($false)))
    $said = (& (Get-Process -Id $PID).Path -NoProfile -ExecutionPolicy Bypass -File $copy 2>&1 | Out-String)
    Write-Host ($said.Trim() -replace '(?m)^', '      ')
    Yes 'with the install folder gone it still says Thornswood is uninstalled, and that nothing is left' ($said -match 'Thornswood is uninstalled\. Nothing of it is left in')
    Yes 'and what went outside it' ($said -match 'Also removed:' -and $said -match 'the launcher''s shortcut' -and $said -match 'its entry in Installed apps')
}

try { Remove-Item -LiteralPath $T -Recurse -Force } catch { Write-Host "      (scratch left at $T)" }
Done
