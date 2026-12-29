<#
  test-own-folder-stuck.ps1

      pwsh -NoProfile -File .\launcher\tests\test-own-folder-stuck.ps1

  29 November 2026, a tester's help ticket. Their Skyrim and Vortex are on
  D:, Thornswood is in C:\Thornswood, and the launcher said only "1 thing is
  still wrong after Fix": Thornswood's animation and body files were not
  built, because Vortex's record in C:\SteamLibrary\steamapps\common\Skyrim
  Special Edition, an old copy, did not name one mod for Pandora. The game
  would not start and nothing said why it read C:.

  The build reads Vortex's record in the folder Profile\OwnGame\made.txt
  names (source=), which each bring-up-to-date writes. OwnGame.NeedsRefresh
  asked WhyNot first and answered "not due" whenever WhyNot refused, so a
  folder that could not follow Vortex to its new folder (Thornswood on C:,
  Vortex's folder on D:, which no hard link crosses, is one refusal) read as
  current: Scan said nothing about it, Play went on from it, and made.txt
  kept naming the folder it was last brought up to date from.

  WHAT IT HOLDS THE LAUNCHER TO. OwnGame.Behind, Due, BehindWords,
  NeedsRefresh, MadeFrom and SameFolder are lifted out of
  launcher\app\OwnGame.cs, and Upkeep.Folder out of launcher\app\Upkeep.cs,
  and built the way the project builds with stand-ins for what they read
  (which folder Vortex deploys into, WhyNot's answer, made.txt):
    1. the tester's case: made.txt names the C: copy, Vortex deploys into
       D:, and WhyNot refuses. The folder is behind and says why it cannot
       catch up; NeedsRefresh is false, so no bring-up-to-date is started;
       Scan has one issue for it, blocking, not for Fix, naming both
       folders and WhyNot's sentence, and says the folder is stuck.
    2. a folder current with the folder Vortex deploys into is not behind,
       and WhyNot is not asked (it reads Vortex's records).
    3. Vortex deployed again into the same folder and nothing stops it:
       behind, NeedsRefresh true, and Scan's issue is Fix's, as before.
    4. Vortex deploys into another folder, the two records' times
       notwithstanding: behind, and brought up to date when it can be.
    5. a folder current with Vortex is not called behind because WhyNot
       has something to say about it.
    7. when Vortex keeps the folder and the mods on one other drive
       (OwnGame.DriveToFollow), the issue is Fix's: it moves Thornswood
       there (InstallMove); a launcher that cannot move gets case 1.
    6. from the source, everywhere: Scan does not judge the animation and
       body files while the folder is stuck (Upkeep.Look); the quick path of
       a bring-up-to-date also asks that Vortex deploys into the folder the
       last one came from (OwnGame.RefreshNow); Play stops on a stuck folder
       with what stops it (ShellOwnGame.OwnGameRefreshIfDue).

  Fails on main, where OwnGame.Behind does not exist. Read only apart from
  its build under out\harness, which git ignores. Nothing leaves this machine.
#>
[CmdletBinding()]
param([string]$AppDir)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's compiler and C# version (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
if (-not $AppDir) { $AppDir = Join-Path $Repo (Join-Path 'launcher' 'app') }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host "$script:pass passed, $script:fail failed"
    exit $(if ($script:fail) { 1 } else { 0 })
}
# The member that starts at $start, through its closing brace, with the doc
# comment left behind.
function Body([string]$src, [string]$start) {
    $at = $src.IndexOf($start)
    if ($at -lt 0) { return '' }
    $open = $src.IndexOf('{', $at)
    $depth = 0
    for ($i = $open; $i -lt $src.Length; $i++) {
        if ($src[$i] -eq '{') { $depth++ }
        elseif ($src[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $src.Substring($at, $i - $at + 1) } }
    }
    return ''
}

$own = [IO.File]::ReadAllText((Join-Path $AppDir 'OwnGame.cs'), [Text.Encoding]::UTF8).Replace("`r`n", "`n")
$upkeep = [IO.File]::ReadAllText((Join-Path $AppDir 'Upkeep.cs'), [Text.Encoding]::UTF8).Replace("`r`n", "`n")
$shellOwn = [IO.File]::ReadAllText((Join-Path $AppDir 'ShellOwnGame.cs'), [Text.Encoding]::UTF8).Replace("`r`n", "`n")

$ownSigs = @(
    'public static bool NeedsRefresh(Config cfg)',
    'public static string MadeFrom',
    'public static bool Behind(Config cfg, out string src, out string cannot)',
    'public static string BehindWords(string src)',
    'static bool Due(string src)',
    'static bool SameFolder(string a, string b)')
$ownBodies = @()
foreach ($sig in $ownSigs) {
    $b = Body $own $sig
    Yes "OwnGame.cs has $sig" ($b.Length -gt 0)
    $ownBodies += $b
}
$folder = Body $upkeep 'static bool Folder(Config cfg, List<Issue> l, out bool stuck)'
Yes 'Upkeep.cs has Folder(cfg, l, out stuck)' ($folder.Length -gt 0)

# ---- 6. from the source -----------------------------------------------------
$look = Body $upkeep 'public static List<Issue> Look(Config cfg, bool pressed)'
Yes '6. Scan does not judge the animation and body files while the folder is stuck' (
    $look -match 'behind = Folder\(cfg, l, out stuck\)' -and $look -match 'if \(OwnGame\.Active && !stuck\)\s*\{\s*try \{ Built\(l\); \}')
$refreshNow = Body $own 'static string RefreshNow(Config cfg, Action<string> say)'
$quick = if ($refreshNow) { $refreshNow.Substring(0, [Math]::Max(0, $refreshNow.IndexOf('string why = WhyNot(cfg, src);'))) } else { '' }
Yes '6. a bring-up-to-date takes its quick path only when Vortex deploys into the folder the last one came from' (
    $quick -match 'SameFolder\(RecordedText\("source"\), src\)' -and $quick -match 'DeploymentStamp\(src\) == Recorded\("deployment"\)')
$due = Body $shellOwn 'static async Task<bool> OwnGameRefreshIfDue()'
$stuckAt = $due.IndexOf('if (cannot != null)')
Yes '6. Play asks OwnGame.Behind and stops on a stuck folder with what stops it, before any bring-up-to-date' (
    $due -match 'OwnGame\.Behind\(cfg, out src, out cannot\)' -and $stuckAt -gt $due.IndexOf('if (!due) return false;') -and
    $stuckAt -lt $due.IndexOf('StartOwnGame(false, true,') -and
    $due.Substring([Math]::Max(0, $stuckAt)) -match '^if \(cannot != null\)\s*\{[^}]*Log\("Not starting: " \+ OwnGame\.BehindWords\(src\)[^;]*cannot\);\s*return true;')

if (@($ownBodies | Where-Object { $_.Length -eq 0 }).Count -gt 0 -or $folder.Length -eq 0) { Done }

# ---- 1 to 5. lifted and built -------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;

namespace Thornswood
{
    class Config { }
    static class IssueKind { public const string Behind = "behind-vortex"; public const string VortexInto = "vortex-into-thornswood"; public const string MoveDrive = "move-to-vortex-drive"; }
    class Issue
    {
        public string Kind = "", Problem, WhatWill, Text, MoveTo;
        public bool Fixable, Blocking;
        public static Issue Of(string kind, string problem, string fixDoes, string whatWill, bool blocking, bool inVortex = false)
        {
            string then = fixDoes ?? whatWill;
            return new Issue { Kind = kind, Problem = problem, Fixable = fixDoes != null, WhatWill = whatWill, Blocking = blocking, Text = then == null ? problem : problem + " " + then };
        }
    }
    static class Failure { public static string Why(string where, Exception ex) { return ex.Message; } }
    static class Swallow { public static void Note(string where, Exception ex) { } }
    static class Paths { public static string Root = @"C:\Thornswood"; }
    static class InstallMove
    {
        public static bool CanMove = true;
        public static string Target(string drive) { return drive + @"\Thornswood"; }
    }

    static class OwnGame
    {
        public static bool Active = true;
        // What the stand-ins answer: made.txt, Vortex's folder, WhyNot.
        public static string Into = "", Made = "", Refusal, Drive = "";
        public static long Stamp, Deployment;
        public static int WhyAsked;
        const int Rules = 18;
        static string DeploysInto(Config cfg) { return Into; }
        static string WhyNot(Config cfg, string src) { WhyAsked++; return Refusal; }
        static string RecordedText(string key) { return key == "source" ? Made : ""; }
        static long Recorded(string key) { return key == "rules" ? Rules : key == "deployment" ? Deployment : 0; }
        static bool KindsDue() { return false; }
        static long DeploymentStamp(string src) { return Stamp; }
        public static string RefusedSource(Config cfg) { return null; }
        public static string DriveToFollow(Config cfg, string src) { return Drive; }

__OWN__
    }

    static class Upkeep
    {
        const string CloseAndRetry = "Close Skyrim and Vortex, then press Fix again.";

__FOLDER__

        static int pass, fail;
        static void Yes(string what, bool ok)
        {
            if (ok) { pass++; Console.WriteLine("PASS  " + what); }
            else { fail++; Console.WriteLine("FAIL  " + what); }
        }

        static void Set(string made, string into, long deployment, long stamp, string refusal)
        {
            OwnGame.Made = made; OwnGame.Into = into; OwnGame.Deployment = deployment; OwnGame.Stamp = stamp;
            OwnGame.Refusal = refusal; OwnGame.WhyAsked = 0; OwnGame.Drive = ""; InstallMove.CanMove = true;
        }

        static int Main()
        {
            var cfg = new Config();
            const string C = @"C:\SteamLibrary\steamapps\common\Skyrim Special Edition";
            const string D = @"D:\SteamLibrary\steamapps\common\Skyrim Special Edition";
            const string Apart = @"Skyrim is in D:\SteamLibrary\steamapps\common\Skyrim Special Edition, on D:, and Thornswood is in C:\Thornswood, on C:. A hard link is the same file under a second name, and Windows cannot make one across two drives.";
            string src, cannot;
            bool stuck;

            // 1. the tester's case.
            Set(C, D, 100, 200, Apart);
            bool behind = OwnGame.Behind(cfg, out src, out cannot);
            Yes("1. made from the C: copy, Vortex deploying into D:, and refused: the folder is behind", behind);
            Yes("1. and says why it cannot be brought up to date, naming the folder Vortex deploys into", cannot == Apart && src == D);
            Yes("1. NeedsRefresh is false, so no bring-up-to-date is started that would fail", !OwnGame.NeedsRefresh(cfg));
            var l = new List<Issue>();
            bool seen = Folder(cfg, l, out stuck);
            Yes("1. Scan finds the folder behind and stuck", seen && stuck);
            Issue i = l.Count == 1 ? l[0] : null;
            Yes("1. with one issue, of kind Behind, that blocks Play and is not Fix's", i != null && i.Kind == IssueKind.Behind && i.Blocking && !i.Fixable);
            Yes("1. naming the folder Vortex deploys into now and the one the folder holds",
                i != null && i.Problem.Contains("Vortex deploys into " + D + " now") && i.Problem.Contains("deployed into " + C));
            Yes("1. and what stops it, WhyNot's own sentence, with what to do after",
                i != null && i.Problem.Contains("It cannot be brought up to date: " + Apart) && i.WhatWill != null && i.WhatWill.Contains("press Scan"));

            // 2. current.
            Set(D, D, 200, 200, null);
            Yes("2. current with the folder Vortex deploys into: not behind", !OwnGame.Behind(cfg, out src, out cannot) && cannot == null);
            Yes("2. and WhyNot, which reads Vortex's records, is not asked", OwnGame.WhyAsked == 0);
            l = new List<Issue>();
            Yes("2. Scan says nothing about the folder", !Folder(cfg, l, out stuck) && !stuck && l.Count == 0);

            // 3. Vortex deployed again into the same folder.
            Set(D, D, 200, 300, null);
            Yes("3. Vortex deployed again: behind, nothing stops it, NeedsRefresh true",
                OwnGame.Behind(cfg, out src, out cannot) && cannot == null && OwnGame.NeedsRefresh(cfg));
            l = new List<Issue>();
            seen = Folder(cfg, l, out stuck);
            Yes("3. Scan's issue is Fix's, and the folder is not stuck",
                seen && !stuck && l.Count == 1 && l[0].Fixable && l[0].Blocking && l[0].Problem.StartsWith("Vortex has deployed since"));

            // 4. another folder, whatever the times say.
            Set(C, D, 200, 200, null);
            Yes("4. Vortex deploys into another folder with the same record time: still behind, and brought up to date",
                OwnGame.Behind(cfg, out src, out cannot) && cannot == null && OwnGame.NeedsRefresh(cfg));

            // 5. current, though WhyNot would refuse.
            Set(D, D, 200, 200, Apart);
            l = new List<Issue>();
            Yes("5. a folder current with Vortex is not called behind because WhyNot has something to say",
                !OwnGame.Behind(cfg, out src, out cannot) && !Folder(cfg, l, out stuck) && l.Count == 0);

            // 7. the tester's case, where moving Thornswood is the way out.
            Set(C, D, 100, 200, Apart);
            OwnGame.Drive = "D:";
            l = new List<Issue>();
            seen = Folder(cfg, l, out stuck);
            i = l.Count == 1 ? l[0] : null;
            Yes("7. Vortex keeps it all on D: and Thornswood is on C:: one issue, Fix's, that moves Thornswood to D:",
                seen && stuck && i != null && i.Kind == IssueKind.MoveDrive && i.Fixable && i.Blocking && i.MoveTo == @"D:\Thornswood");
            Yes("7. it names both folders and says Fix moves Thornswood and makes the folder there",
                i != null && i.Problem.Contains("Vortex deploys into " + D + " now") && i.Problem.Contains(C) &&
                i.Text.Contains("Fix moves Thornswood to " + @"D:\Thornswood") && i.Text.Contains("makes its own Skyrim folder there"));
            InstallMove.CanMove = false;
            l = new List<Issue>();
            Folder(cfg, l, out stuck);
            Yes("7. a launcher setup did not install, which cannot move, gets the plain issue with WhyNot's sentence",
                l.Count == 1 && l[0].Kind == IssueKind.Behind && !l[0].Fixable && l[0].Problem.Contains(Apart));

            Console.WriteLine();
            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$src = $driver.Replace('__OWN__', ($ownBodies -join "`n`n")).Replace('__FOLDER__', $folder)
$built = $null
try { $built = Build-LauncherCode -Source $src -Exe }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'OwnGame.Behind and Upkeep.Folder, lifted, build the way the project builds' ($null -ne $built)
if ($built) {
    foreach ($line in @(Invoke-LauncherExe $built | ForEach-Object { "$_" })) {
        if ($line -like 'PASS  *') { $script:pass++; Write-Host $line }
        elseif ($line -like 'FAIL  *') { $script:fail++; Write-Host $line }
    }
}
Done
