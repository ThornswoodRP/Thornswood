<#
  test-move-to-vortex-drive.ps1

      pwsh -NoProfile -File .\launcher\tests\test-move-to-vortex-drive.ps1

  29 November 2026. A tester's Skyrim and Vortex are on D:, Thornswood was in
  C:\Thornswood, and Thornswood's own folder, hard links to Vortex's files,
  could not follow Vortex across the drive. The way out was a sentence: run
  the setup again and choose D:. Patrick: "it would be nice for a way to fix
  this other than just documentation". Two causes and their fixes:

  - The install window put Thornswood on the drive of the first Steam copy
    of Skyrim it found, not the drive Vortex deploys into. Now it starts on
    the folder Vortex deploys into (InstallPlace.SkyrimForInstall, with
    OwnGame.VortexFolderAtInstall).
  - Fix had no way to move an install. Now Scan's MoveDrive issue has Fix
    move Thornswood itself (InstallMove): the install's own steps in a new
    folder on that drive, the person's settings, sign-in and own mods with
    them, the record of where Thornswood is pointed there, a restart, and
    the old folder removed once the new own folder is made (TidyOld).

  WHAT IT HOLDS THE LAUNCHER TO. launcher\app\InstallMove.cs is built whole,
  and InstallPlace.SkyrimForInstall and Uninstall.DeleteTree lifted, the way
  the project builds, with stand-ins for the install's steps, Velopack and
  the paths, over folders in a scratch folder:
    1. the window: with a Vortex folder found it starts on that folder's
       drive, and reads the game from it when it is a Steam copy, else from
       the first Steam copy; with none found, the first Steam copy as before.
    2. the folder a move goes to is Thornswood on that drive, or the next
       free "Thornswood (n)" when that one has anything in it.
    3. a move copies config.json, Profile and Your Mods, never Game,
       Profile\OwnGame or Profile\Payload; runs the install's steps there
       with the own folder chosen and the Steam copy and Vortex folder the
       launcher reads; notes the old folder; and points the record at the
       new one.
    4. a move whose steps fail, or whose checks at the end fail, takes the
       new folder away whole and leaves the record where it was.
    5. a move refuses a folder with files in it, and a launcher setup did
       not install, and writes nothing. The folder it makes lets only this
       account, the system and administrators in (InstallRights, #4699).
    6. once the own folder is made in the new place, TidyOld removes the
       names Thornswood put in the old folder and nothing else, the folder
       too once empty, and the note; with the own folder not made yet it
       does nothing.
    7. from the source: Fix starts the move before bringing the folder up
       to date (ShellScanFix), the move holds the folder and restarts the
       launcher when it is done (ShellMove), the start and the make after a
       move run TidyOld (ShellOwnGame), and the window uses
       SkyrimForInstall (InstallWindow).

  Fails on main, where none of these exist. Read only apart from its scratch
  folder and its build under out\harness. Nothing leaves this machine.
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
function Read-App([string]$name) {
    $p = Join-Path $AppDir $name
    if (-not (Test-Path -LiteralPath $p)) { return '' }
    return [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8).Replace("`r`n", "`n")
}

$move = Read-App 'InstallMove.cs'
$place = Read-App 'InstallPlace.cs'
$uninstall = Read-App 'Uninstall.cs'
$scanFix = Read-App 'ShellScanFix.cs'
$shellMove = Read-App 'ShellMove.cs'
$shellOwn = Read-App 'ShellOwnGame.cs'
$window = Read-App 'InstallWindow.cs'
$rights = Read-App 'InstallRights.cs'

Yes 'launcher\app\InstallMove.cs is there' ($move.Length -gt 0)
Yes 'launcher\app\InstallRights.cs is there' ($rights.Length -gt 0)
$skyrimFor = Body $place 'public static string SkyrimForInstall('
Yes 'InstallPlace has SkyrimForInstall' ($skyrimFor.Length -gt 0)
$deleteTree = Body $uninstall 'internal static void DeleteTree(string dir)'
Yes 'Uninstall.DeleteTree can be called from InstallMove' ($deleteTree.Length -gt 0)

# ---- 7. from the source -----------------------------------------------------
$runFixAt = $scanFix.IndexOf('if (StartMove(rest, delegate { Begin(FixRest(afterUpdate, afterVortex)); }))')
Yes '7. Fix starts the move before it brings the folder up to date, and carries on with the rest if the move fails' (
    $runFixAt -gt 0 -and $runFixAt -lt $scanFix.IndexOf('if (Has(rest, IssueKind.Behind) &&'))
$start = Body $shellMove 'static bool StartMove(List<Issue> found, Action failed)'
Yes '7. the move runs with the folder to itself, says a failure, and restarts the launcher once it is done' (
    $start -match 'OwnGame\.Alone\(' -and $start -match 'InstallMove\.Run\(c, to, say\)' -and
    $start -match 'RestartLauncher\(\);' -and $start -match 'if \(failed != null\) failed\(\);' -and
    $start -match 'IssueKind\.MoveDrive')
Yes '7. the first start after a move, and the make after it, remove the old folder (TidyOld)' (
    ([regex]::Matches($shellOwn, 'InstallMove\.TidyOld\(\)')).Count -ge 2)
Yes '7. the install window starts on the drive Vortex deploys into' (
    $window -match 'vortexFound = OwnGame\.VortexFolderAtInstall\(\);' -and
    $window -match 'InstallPlace\.SkyrimForInstall\(Steam\.SkyrimPath\(\), vortexFound, Steam\.IsSkyrimCopy, out skyrimDrive\)' -and
    $window -match 'installRoot = InstallPlace\.StartRoot\(skyrimDrive\);')

if ($move.Length -eq 0 -or $rights.Length -eq 0 -or $skyrimFor.Length -eq 0 -or $deleteTree.Length -eq 0) { Done }

# ---- 1 to 6. built ------------------------------------------------------------
$stubs = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace Thornswood
{
    class Config { public string VortexGame = ""; }
    sealed class InstallStop : Exception { public InstallStop(string m) : base(m) { } }
    static class Failure { public static string Why(string where, Exception ex) { return ex.Message; } }
    static class Swallow { public static void Note(string where, Exception ex) { } }
    static class Velo { public static bool Installed = true; }
    static class Steam { public static string Path_() { return "STEAMROOT"; } }
    static class Paths
    {
        public static string Root = "";
        public static string ProfileDir { get { return Path.Combine(Root, "Profile"); } }
    }
    static class OwnGame
    {
        public static bool Active;
        public static string Source(Config cfg) { return "STEAMCOPY"; }
    }
    static class Uninstall
    {
__DELETETREE__
    }
    static class InstallPlace
    {
        public static string Recorded;
        public static void Record(string root) { Recorded = root.TrimEnd('\\'); }
        // The window's folder on a drive, written for a scratch folder: the
        // drive here is a folder, and Thornswood goes inside it.
        public static string StartRoot(string drive) { return Path.Combine(drive.TrimEnd('\\'), "Thornswood"); }
        public static string DriveOf(string path) { return string.IsNullOrEmpty(path) ? "" : path.Substring(0, 2) + "\\"; }
__SKYRIMFOR__
    }
    sealed class InstallChoice { public string Root = "", VortexGame = "", SteamRoot = "", SteamGame = "", Package = ""; public bool MakeOwnGame; }
    sealed class InstallSteps
    {
        public static InstallChoice Last;
        public static string Throw;
        public static int BadNext;
        public int Bad;
        public readonly List<string> Missed = new List<string>();
        readonly InstallChoice choice;
        public InstallSteps(InstallChoice c, Action<string> say, Action<double> progress, Func<string, bool> ask) { choice = c; }
        public void Run()
        {
            Last = choice;
            Directory.CreateDirectory(Path.Combine(choice.Root, "Profile", "Payload"));
            File.WriteAllText(Path.Combine(choice.Root, "Profile", "Payload", "Thornswood-Content.esp"), "OURS");
            if (Throw != null) throw new InstallStop(Throw);
            Bad = BadNext;
            for (int i = 0; i < BadNext; i++) Missed.Add(i == 0 ? "Thornswood's online client" : "Skyrim's list of mods to load");
        }
    }
'@

$driver = @'
    static class Driver
    {
        static int pass, fail;
        static void Yes(string what, bool ok)
        {
            if (ok) { pass++; Console.WriteLine("PASS  " + what); }
            else { fail++; Console.WriteLine("FAIL  " + what); }
        }
        static void Put(string path, string text) { Directory.CreateDirectory(Path.GetDirectoryName(path)); File.WriteAllText(path, text); }
        static string Text(string path) { return File.Exists(path) ? File.ReadAllText(path) : null; }

        // Whether only this account, the system and administrators are let
        // into the folder, with nothing taken from the folder above (#4699).
        static bool OnlyOurs(string dir)
        {
            if (!OperatingSystem.IsWindows()) return true;
            var acl = new DirectoryInfo(dir).GetAccessControl();
            if (!acl.AreAccessRulesProtected) return false;
            var who = new HashSet<string>();
            foreach (System.Security.AccessControl.FileSystemAccessRule r in acl.GetAccessRules(true, true, typeof(System.Security.Principal.SecurityIdentifier)))
                who.Add(r.IdentityReference.Value);
            var want = new HashSet<string> { System.Security.Principal.WindowsIdentity.GetCurrent().User.Value, "S-1-5-18", "S-1-5-32-544" };
            return who.SetEquals(want);
        }

        static string Old(string work)
        {
            string old = Path.Combine(work, "C", "Thornswood");
            Put(Path.Combine(old, "config.json"), "{\"VortexGame\":\"\"}");
            Put(Path.Combine(old, "Profile", "discord.txt"), "SIGNED-IN");
            Put(Path.Combine(old, "Profile", "accepted.json"), "{}");
            Put(Path.Combine(old, "Profile", "MyGames", "Skyrim.ini"), "INI");
            Put(Path.Combine(old, "Profile", "OwnGame", "made.txt"), "source=C");
            Put(Path.Combine(old, "Profile", "Payload", "old.esp"), "OLD");
            Put(Path.Combine(old, "Your Mods", "mine.esp"), "MINE");
            Put(Path.Combine(old, "Game", "SkyrimSE.exe"), "GAME");
            Put(Path.Combine(old, "Thornswood.lnk"), "LNK");
            return old;
        }

        static int Main(string[] args)
        {
            string work = args[0];
            string vortexD = @"D:\SteamLibrary\steamapps\common\Skyrim Special Edition";
            string oldC = @"C:\SteamLibrary\steamapps\common\Skyrim Special Edition";
            string drive;

            // 1. the install window.
            string sky = InstallPlace.SkyrimForInstall(oldC, vortexD, delegate(string p) { return true; }, out drive);
            Yes("1. Vortex deploys into a Steam copy on D:: the window starts on D: and reads the game there", drive == @"D:\" && sky == vortexD);
            sky = InstallPlace.SkyrimForInstall(oldC, vortexD, delegate(string p) { return false; }, out drive);
            Yes("1. Vortex deploys into another folder on D:: the window starts on D:, the game still from the first Steam copy", drive == @"D:\" && sky == oldC);
            sky = InstallPlace.SkyrimForInstall(oldC, "", delegate(string p) { return true; }, out drive);
            Yes("1. no Vortex folder found yet: the first Steam copy and its drive, as before", drive == @"C:\" && sky == oldC);

            // 2. the folder a move goes to.
            string d = Path.Combine(work, "D");
            Directory.CreateDirectory(d);
            Yes("2. Thornswood on that drive when it is not there", InstallMove.Target(d) == Path.Combine(d, "Thornswood"));
            Directory.CreateDirectory(Path.Combine(d, "Thornswood"));
            Yes("2. or when it is there and empty", InstallMove.Target(d) == Path.Combine(d, "Thornswood"));
            Put(Path.Combine(d, "Thornswood", "someone.txt"), "THEIRS");
            Yes("2. the next free Thornswood (2) when it has anything in it", InstallMove.Target(d) == Path.Combine(d, "Thornswood") + " (2)");

            // 3. a move.
            string old = Old(work);
            Paths.Root = old;
            InstallPlace.Recorded = old;
            var cfg = new Config { VortexGame = vortexD };
            string to = InstallMove.Target(d);
            string said = null;
            try { said = InstallMove.Run(cfg, to, null); } catch (Exception ex) { Console.WriteLine("      Run threw: " + ex.Message); }
            Yes("3. the move ends with a sentence naming both folders", said != null && said.Contains(to) && said.Contains(old));
            Yes("3. config.json, the Discord sign-in, the settings and Your Mods are in the new folder",
                Text(Path.Combine(to, "config.json")) != null && Text(Path.Combine(to, "Profile", "discord.txt")) == "SIGNED-IN" &&
                Text(Path.Combine(to, "Profile", "MyGames", "Skyrim.ini")) == "INI" && Text(Path.Combine(to, "Your Mods", "mine.esp")) == "MINE");
            Yes("3. Game and the old folder's records of it are not copied",
                !Directory.Exists(Path.Combine(to, "Game")) && !Directory.Exists(Path.Combine(to, "Profile", "OwnGame")));
            Yes("3. nor the old Payload: what waits there is the install's own, laid by its steps",
                !File.Exists(Path.Combine(to, "Profile", "Payload", "old.esp")) && Text(Path.Combine(to, "Profile", "Payload", "Thornswood-Content.esp")) == "OURS");
            InstallChoice c = InstallSteps.Last;
            Yes("3. the install's steps ran there with the own folder chosen, the Steam copy and Vortex folder the launcher reads",
                c != null && c.Root == to && c.MakeOwnGame && c.VortexGame == vortexD && c.SteamGame == "STEAMCOPY" && c.SteamRoot == "STEAMROOT");
            Yes("3. the new Profile notes the old folder, and the record names the new one",
                Text(Path.Combine(to, "Profile", InstallMove.MovedFromName)).Trim() == old && InstallPlace.Recorded == to);
            Yes("3. the new folder lets only this account, the system and administrators in", OnlyOurs(to));
            Yes("3. the old folder is untouched until the new own folder is made",
                Text(Path.Combine(old, "Game", "SkyrimSE.exe")) == "GAME" && Text(Path.Combine(old, "Profile", "discord.txt")) == "SIGNED-IN");

            // 4. a move that fails.
            string old2 = Old(Path.Combine(work, "second"));
            Paths.Root = old2;
            InstallPlace.Recorded = old2;
            string d2 = Path.Combine(work, "second", "D");
            Directory.CreateDirectory(d2);
            string to2 = InstallMove.Target(d2);
            InstallSteps.Throw = "the steps stopped";
            string threw = null;
            try { InstallMove.Run(cfg, to2, null); } catch (Exception ex) { threw = ex.Message; }
            InstallSteps.Throw = null;
            Yes("4. steps that stop: the stop comes out, the new folder is taken away, the record stays",
                threw == "the steps stopped" && !Directory.Exists(to2) && InstallPlace.Recorded == old2);
            InstallSteps.BadNext = 2;
            threw = null;
            try { InstallMove.Run(cfg, to2, null); } catch (Exception ex) { threw = ex.Message; }
            InstallSteps.BadNext = 0;
            Yes("4. checks at the end that fail: said with how many and which (#5274), the new folder taken away, the record stays",
                threw != null && threw.StartsWith("2 checks") && threw.EndsWith(" failed: Thornswood's online client, Skyrim's list of mods to load.") && !Directory.Exists(to2) && InstallPlace.Recorded == old2);

            // 5. refusals.
            Put(Path.Combine(to2, "x.txt"), "THEIRS");
            threw = null;
            try { InstallMove.Run(cfg, to2, null); } catch (Exception ex) { threw = ex.Message; }
            Yes("5. a folder with files in it is refused and kept as it was", threw != null && Text(Path.Combine(to2, "x.txt")) == "THEIRS" && InstallPlace.Recorded == old2);
            File.Delete(Path.Combine(to2, "x.txt"));
            Velo.Installed = false;
            threw = null;
            try { InstallMove.Run(cfg, to2, null); } catch (Exception ex) { threw = ex.Message; }
            Velo.Installed = true;
            Yes("5. a launcher setup did not install cannot move, and writes nothing", threw != null && !File.Exists(Path.Combine(to2, "config.json")) && InstallPlace.Recorded == old2);

            // 6. the old folder after the move.
            Paths.Root = to;
            Put(Path.Combine(old, "notes-of-theirs.txt"), "THEIRS");
            OwnGame.Active = false;
            Yes("6. before the own folder is made in the new place, the old one is left", InstallMove.TidyOld() == null && Directory.Exists(Path.Combine(old, "Game")));
            OwnGame.Active = true;
            string tidied = InstallMove.TidyOld();
            Yes("6. once it is made, Thornswood's names in the old folder go",
                tidied != null && !Directory.Exists(Path.Combine(old, "Game")) && !Directory.Exists(Path.Combine(old, "Profile")) &&
                !Directory.Exists(Path.Combine(old, "Your Mods")) && !File.Exists(Path.Combine(old, "config.json")) && !File.Exists(Path.Combine(old, "Thornswood.lnk")));
            Yes("6. a file that is not Thornswood's stays, with the folder, and the line says so",
                Text(Path.Combine(old, "notes-of-theirs.txt")) == "THEIRS" && tidied.Contains("not Thornswood's"));
            Yes("6. the note goes, so nothing is tried again", !File.Exists(Path.Combine(to, "Profile", InstallMove.MovedFromName)) && InstallMove.TidyOld() == null);

            string old3 = Old(Path.Combine(work, "third"));
            Put(Path.Combine(to, "Profile", InstallMove.MovedFromName), old3 + "\r\n");
            tidied = InstallMove.TidyOld();
            Yes("6. an old folder with only Thornswood's in it goes whole", tidied != null && !Directory.Exists(old3) && tidied.Contains("Removed the old Thornswood folder"));

            Console.WriteLine();
            return fail == 0 ? 0 : 1;
        }
    }
}
'@

# InstallMove.cs as it is, with its namespace closed by the driver's.
$moveBody = $move.Substring(0, $move.LastIndexOf('}')).Replace('using System;', '').Replace('using System.Collections.Generic;', '').Replace('using System.IO;', '').Replace('using System.Text;', '').Replace('namespace Thornswood', '').Trim()
$moveBody = $moveBody.Substring($moveBody.IndexOf('{') + 1)
# InstallRights.cs the same way (#4699).
$rightsBody = $rights.Substring(0, $rights.LastIndexOf('}')).Replace('using System;', '').Replace('using System.IO;', '').Replace('namespace Thornswood', '').Trim()
$rightsBody = $rightsBody.Substring($rightsBody.IndexOf('{') + 1)
$src = $stubs.Replace('__DELETETREE__', $deleteTree).Replace('__SKYRIMFOR__', $skyrimFor) + "`n" + $rightsBody + "`n" + $moveBody + "`n" + $driver

$built = $null
try { $built = Build-LauncherCode -Source $src -Exe }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'InstallMove.cs, with SkyrimForInstall and DeleteTree, builds the way the project builds' ($null -ne $built)
if ($built) {
    $work = Join-Path ([IO.Path]::GetTempPath()) ('ts-move-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    try {
        foreach ($line in @(Invoke-LauncherExe $built $work | ForEach-Object { "$_" })) {
            if ($line -like 'PASS  *') { $script:pass++; Write-Host $line }
            elseif ($line -like 'FAIL  *') { $script:fail++; Write-Host $line }
            elseif ($line.Trim().Length -gt 0) { Write-Host $line }
        }
    }
    finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}
Done
