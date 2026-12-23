<#
  test-5821-parked-game.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5821-parked-game.ps1

  An install that finds a Game folder the launcher did not make moves it
  aside, after asking, as <install folder>\Game-old-<minute> (InstallSteps.Run,
  #4705), and tells the person they can delete it once Thornswood starts. The
  uninstall did not know that name: Uninstall.Targets left it, the install
  folder was never empty, and the farewell called it "not Thornswood's, so it
  was left alone", though Thornswood put it there (#5821).

  WHAT THIS HOLDS THE LAUNCHER TO.
    1. Uninstall.Parked finds the folders the install parks, by the exact name
       InstallSteps.ParkedName gives them, and nothing looser: a folder named
       Game-old-mine, a file with the parked shape, and a Game-old- name with
       a stamp that is not a minute are not among them.
    2. Told to remove the game files, Targets names every parked folder, so
       the uninstall removes it, and OursInRoot names it, so a parked folder
       that would not go is called Thornswood's in the farewell. Told to keep
       them, Targets leaves it.
    3. Kept, the farewell gives it a reason of its own: Thornswood's old game
       folder, kept because the game files were.
    4. The uninstall's first question names each parked folder with its size,
       among what goes when the game files go and among what stays when not.
    5. On Windows, RemoveNow on Targets(true) deletes the parked folder and
       leaves the one named Game-old-mine, and the farewell, run as the
       uninstall runs it with its message box swapped for printing, calls a
       kept parked folder Thornswood's and never "not Thornswood's".

  HOW. The whole launcher and a driver are built into one program the way the
  project builds (the .NET 10 SDK, tests\Launcher-Csc.ps1) and run on a
  scratch install. The deletes and the farewell are Windows' (the fence in
  RemoveNow is written in Windows paths, and the farewell is Windows
  PowerShell), so part 5 says SKIP elsewhere.

  Nothing outside its own scratch folder is read or written, beyond reading
  the repository.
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

# ---- 4: by text, the uninstall's first question --------------------------------
$shellSrc = Read 'launcher\app\Shell.cs'
$do = [regex]::Match($shellSrc, '(?s)static async void DoUninstall\(\)\s*\{(.*?)bool uninstall = await Ask\.YesNoAsync\(')
Yes 'Shell.DoUninstall and its first question are found' $do.Success
$d = $do.Groups[1].Value
Yes 'the first question names each parked folder with its size' ($d -match '(?s)foreach \(string parked in Uninstall\.Parked\(\)\).*?Uninstall\.Measure\(parked, ref pf\).*?the old Game folder an earlier install moved aside')
Yes 'among what goes with the game files, and what stays without them' ($d -match 'if \(dropMods\) goes\.AppendLine\(line\); else stays\.AppendLine\(line\);')
$installSrc = Read 'launcher\app\InstallSteps.cs'
Yes 'the install parks the old Game folder under ParkedName, the name the uninstall looks for' ($installSrc.Contains('string parked = Path.Combine(Root, ParkedName(DateTime.Now));'))

# ---- 1, 2, 3, 5: the launcher, built and run -----------------------------------
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$T = Join-Path $Scratch ('parked-game-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $T

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    static class ParkedGameTest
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
        static bool Has(string[] list, string path)
        {
            foreach (string s in list)
                if (string.Equals(Path.GetFullPath(s).TrimEnd('\\', '/'), Path.GetFullPath(path).TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        static int Main(string[] args)
        {
            string t = args[0];
            bool windows = args.Length > 1 && args[1] == "windows";
            Environment.SetEnvironmentVariable("TMP", t);
            Environment.SetEnvironmentVariable("TEMP", t);

            string root = Path.Combine(t, "Thornswood");
            Directory.CreateDirectory(root);
            Put(Path.Combine(root, "Launcher", "Thornswood.exe"), "exe");
            Put(Path.Combine(root, "config.json"), "{}");
            Paths.Init(root);

            // What an install leaves when it moves an old Game folder aside,
            // and what it never makes.
            string name = InstallSteps.ParkedName(new DateTime(2026, 9, 17, 16, 23, 0));
            string parked = Path.Combine(root, name);
            string second = Path.Combine(root, InstallSteps.ParkedName(new DateTime(2026, 10, 2, 9, 5, 0)));
            Put(Path.Combine(parked, "Data", "Skyrim.esm"), "an old game");
            Put(Path.Combine(parked, "SkyrimSE.exe"), "exe");
            Put(Path.Combine(second, "SkyrimSE.exe"), "exe");
            string mine = Path.Combine(root, "Game-old-mine");
            Put(Path.Combine(mine, "notes.txt"), "mine");
            string notMinute = Path.Combine(root, "Game-old-20261399-9999");
            Directory.CreateDirectory(notMinute);
            Put(Path.Combine(root, "Game-old-20261001-1200"), "a file, not a folder");

            // ---- 1
            Yes("ParkedName is Game-old- and the minute", name == "Game-old-20260917-1623");
            string[] found = Uninstall.Parked();
            Yes("Uninstall.Parked finds both parked folders", found.Length == 2 && Has(found, parked) && Has(found, second));
            Yes("and not Game-old-mine, a stamp that is not a minute, or a file", !Has(found, mine) && !Has(found, notMinute) && !Has(found, Path.Combine(root, "Game-old-20261001-1200")));

            // ---- 2
            string[] gone = Uninstall.Targets(true);
            Yes("told to remove the game files, Targets names every parked folder", Has(gone, parked) && Has(gone, second));
            Yes("and not the folder somebody else named Game-old-mine", !Has(gone, mine));
            var names = new List<string>(Uninstall.OursInRoot(true));
            Yes("OursInRoot names it, so the farewell calls one that would not go Thornswood's", names.Contains(name));
            string[] kept = Uninstall.Targets(false);
            Yes("told to keep the game files, Targets leaves every parked folder", !Has(kept, parked) && !Has(kept, second));

            // ---- 3
            string keptNote = File.ReadAllText(Uninstall.WriteFarewell(false));
            Yes("kept, the farewell gives it a reason of its own",
                keptNote.Contains("$why['" + name + "'] = 'Thornswood''s old game folder, which an earlier install moved aside. You chose to keep the game files, so it was kept.'"));
            Yes("and not to Game-old-mine", !keptNote.Contains("$why['Game-old-mine']"));
            string goneNote = File.ReadAllText(Uninstall.WriteFarewell(true));
            Yes("removed, the farewell's reason for it is the one for Thornswood's own that would not go",
                goneNote.Contains("$why['" + name + "'] = 'Thornswood''s own. It should have gone, but could not be removed.'"));

            if (windows)
            {
                // ---- 5
                string[] later = Uninstall.RemoveNow(gone, Path.Combine(t, "elsewhere"));
                Yes("RemoveNow on Targets(true) deletes both parked folders", !Directory.Exists(parked) && !Directory.Exists(second));
                Yes("and leaves Game-old-mine, with what is in it", File.Exists(Path.Combine(mine, "notes.txt")));

                Put(Path.Combine(parked, "SkyrimSE.exe"), "exe");
                Console.WriteLine("farewell-kept: " + Uninstall.WriteFarewell(false));
            }

            Console.WriteLine("driver: done, " + fails + " failed");
            return fails == 0 ? 0 : 1;
        }
    }
}
'@

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.ParkedGameTest' }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the whole launcher and the driver build the way the project does' ($null -ne $dll)
if ($null -eq $dll) { Done }

$out = Invoke-LauncherExe $dll $T $(if ($OnWindows) { 'windows' } else { 'elsewhere' }) 2>&1 | ForEach-Object { "$_" }
$farewell = $null
foreach ($l in $out) {
    if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
    elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
    elseif ($l -match '^farewell-kept: (.+)$') { $farewell = $Matches[1] }
    elseif ($l -match '^driver: ') { }
    else { Write-Host $l }
}
Yes 'the driver ran and reported' (@($out | Where-Object { $_ -match '^driver: ' }).Count -eq 1)
if (-not $OnWindows) {
    Write-Host 'SKIP  5, the deletes and the farewell run: RemoveNow''s fence is written in Windows paths, and the farewell is Windows PowerShell''s'
    try { Remove-Item -LiteralPath $T -Recurse -Force } catch { Write-Host "      (scratch left at $T)" }
    Done
}

# ---- 5: the farewell, run with its message printed instead of shown -----------
$winps = Get-WindowsPowerShell
Yes 'the driver wrote the farewell into its own temp folder' ($farewell -and $farewell.StartsWith($T) -and (Test-Path -LiteralPath $farewell))
if ($farewell -and (Test-Path -LiteralPath $farewell)) {
    $src = [IO.File]::ReadAllText($farewell)
    $show = '[void][System.Windows.Forms.MessageBox]::Show($msg, ''Thornswood'', ''OK'', ''Information'')'
    Yes 'the farewell shows its message with one line, which this swaps for printing it' $src.Contains($show)
    $copy = Join-Path $T 'farewell-printed.ps1'
    [IO.File]::WriteAllText($copy, $src.Replace($show, 'Write-Output $msg'), (New-Object Text.UTF8Encoding($false)))
    $said = (& $winps -NoProfile -ExecutionPolicy Bypass -File $copy 2>&1 | Out-String)
    Write-Host ($said.Trim() -replace '(?m)^', '      ')
    Yes 'it calls the kept parked folder Thornswood''s old game folder' ($said -match 'Game-old-20260917-1623  -  Thornswood''s old game folder')
    Yes 'and never "not Thornswood''s"' (-not ($said -match 'Game-old-20260917-1623  -  not Thornswood'))
    Yes 'Game-old-mine is still not Thornswood''s' ($said -match 'Game-old-mine  -  not Thornswood''s')
}

try { Remove-Item -LiteralPath $T -Recurse -Force } catch { Write-Host "      (scratch left at $T)" }
Done
