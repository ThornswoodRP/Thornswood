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
    6. The same choice applies to the launcher's Mod Organizer 2 install
       (#11035). Exercise the real modlist writer, installer and archive
       links with tiny files under this scratch folder. Never run Setup,
       the uninstall itself or its handover script.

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
Yes 'uninstall checks for an active modlist install before asking and again after the answer' (
    $d -match 'if \(WaitForModlist\(\)\) return;' -and
    $shellSrc -match '(?s)static bool WaitForModlist\(\)\s*\{\s*if \(!modlistRunning\) return false;.*?return true;' -and
    $shellSrc -match '(?s)Task RunUninstall\(bool dropMods\)\s*\{\s*if \(WaitForModlist\(\)\) return;.*?removing = true;.*?await OffThread')
Yes 'a new modlist install cannot start during removal' (
    (Read 'launcher\app\ShellModlist.cs') -match '(?s)static async void InstallModlist\(\)\s*\{\s*if \(removing\) return;.*?modlistRunning = true;')
Yes 'a direct Velopack uninstall holds the same install lock before touching the files' (
    (Read 'launcher\app\Uninstall.cs') -match '(?s)void FromVelopack\(\).*?new System.Threading.Mutex\(true, Shell.MutexName\(.*?out bool fresh\);.*?if \(!fresh\).*?return;.*?Begin\(cfg, true,.*?Finish\(rest, true, false\);.*?RemoveNow\(new\[\] \{ OwnGame.ModsFolder \}')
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
using System.Security.Cryptography;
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

        static void ModOrganizer(string t, bool windows)
        {
            string mods = OwnGame.ModsFolder;
            string file = Path.Combine(mods, ModlistSetup.ModlistName);
            string record = Path.Combine(mods, OwnGame.ModsRecordName);
            string downloads = Path.Combine(mods, "downloads");
            string archive = Path.Combine(downloads, "sample.zip");
            string settings = Path.Combine(mods, "mods", "Sample", "sample.ini");
            string source = Path.Combine(t, "Vortex", "sample.zip");
            string steam = Path.Combine(t, "Steam");
            string away = Path.Combine(t, "elsewhere");
            Put(Path.Combine(steam, "SkyrimSE.exe"), "steam");
            Put(source, "archive");
            Paths.Game = Paths.SteamCopy = steam;
            Paths.Collection = true;
            Paths.OwnFirst = false;

            string mine = Path.Combine(mods, "mods", "Private", "mine.txt");
            Put(mine, "mine");
            Yes("a Mods folder with another manager's mods is not ours", !Has(Uninstall.Targets(true), mods));
            Put(record, "revision=18");
            Put(file, "not a modlist");
            Yes("an unreadable modlist and an incomplete record prove nothing", !Has(Uninstall.Targets(true), mods));
            File.Delete(record);
            File.Delete(mine);
            Directory.Delete(Path.GetDirectoryName(mine));

            var w = new Layout.Modlist { Name = "Other", Version = "18.0.0.0" };
            w.Inline(Encoding.UTF8.GetBytes("+Sample\n"), @"profiles\Thornswood\modlist.txt", false);
            w.Inline(Encoding.UTF8.GetBytes("default"), @"mods\Sample\sample.ini", false);
            w.Inline(Encoding.UTF8.GetBytes("plugin"), @"mods\Sample\sample.esp", false);
            const string template = "{--||MO2_PATH_MAGIC_BACK||--} {--||GAME_PATH_MAGIC_DOUBLE_BACK||--}";
            w.Inline(Encoding.UTF8.GetBytes(template), "ModOrganizer.ini", true);
            w.AddNexusArchive("sample.zip", new FileInfo(source).Length, XxHash64.OfFile(source),
                              "skyrimspecialedition", 1, 1, "Sample", "1.0");
            // Use the revision writer's portable MO2 layout. A tiny local
            // ZIP stands in for the 7z, so this never runs a tool or fetches
            // the URL in the archive descriptor, even on Linux.
            const string package = "Mod.Organizer-2.5.2.7z";
            string app = Path.Combine(t, "mo2");
            Put(Path.Combine(app, "ModOrganizer.exe"), "organizer");
            Put(Path.Combine(app, "plugins", "installer_fomod.dll"), "fomod plugin");
            Directory.CreateDirectory(downloads);
            string local = Path.Combine(downloads, package);
            System.IO.Compression.ZipFile.CreateFromDirectory(app, local);
            ulong packageHash = XxHash64.OfFile(local);
            w.AddHttpArchive(package, new FileInfo(local).Length, packageHash,
                "https://github.com/ModOrganizer2/modorganizer/releases/download/v2.5.2/" + package);
            foreach (string path in Directory.EnumerateFiles(app, "*", SearchOption.AllDirectories))
            {
                string relative = Path.GetRelativePath(app, path).Replace('/', '\\');
                w.FromArchive(packageHash, relative, XxHash64.OfFile(path), new FileInfo(path).Length, relative);
            }
            w.Save(file);
            Yes("another collection under the same file name is not ours", !Has(Uninstall.Targets(true), mods));
            w.Name = "Thornswood";
            w.Save(file);
            CollectionModlist m = CollectionModlist.Read(file);
            var places = new[] { new ModlistFetch.Place { Folder = Path.GetDirectoryName(source), Move = false } };
            ModlistFetch.FromPlaces(m.Archives, places, downloads, null, () => false);
            Yes("a download interrupted before the first deployment is still the launcher's",
                File.Exists(archive) && Has(Uninstall.Targets(true), mods) && !Has(Uninstall.Targets(false), mods));
            ModlistInstall.Install(m, downloads, mods, steam, ModlistInstall.UnpackZip, null, null);
            Yes("the modlist unpacked both portable Mod Organizer 2 files",
                File.ReadAllText(Path.Combine(mods, "ModOrganizer.exe")) == "organizer" &&
                File.ReadAllText(Path.Combine(mods, "plugins", "installer_fomod.dll")) == "fomod plugin");
            string sha = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(file))).ToLowerInvariant();
            File.WriteAllLines(record, ModlistSetup.Deployment(m, sha));
            var remove = Uninstall.Targets(true);
            Yes("remove includes the modlist instance even before the game copy is made, never Steam",
                Has(remove, mods) && !Has(remove, steam) && Has(Uninstall.OursInRoot(true), "Mods"));
            Yes("keep leaves the entire instance and gives it its own reason",
                !Has(Uninstall.Targets(false), mods) && File.ReadAllText(Uninstall.WriteFarewell(false)).Contains("$why['Mods']"));
            Yes("the handover never gets a recursive delete of the modlist instance",
                !Uninstall.Script(remove, 123, null).Contains("\"" + CmdFile.Literal(mods) + "\""));
            if (!windows) return;

            // Use only the Mods entry from the plan, leaving the other scratch fixtures alone.
            void Apply(string[] plan)
            {
                if (Has(plan, mods)) Uninstall.RemoveNow(new[] { mods }, away);
            }
            Apply(Uninstall.Targets(false));
            Yes("keep preserves the deployment, mods and downloads",
                File.Exists(record) && File.Exists(settings) && File.Exists(archive));
            File.Copy(Uninstall.WriteFarewell(false), Path.Combine(t, "kept.ps1"));
            Put(record, "modlist=" + new string('0', 64) + " revision=18");
            Yes("a list contradicting the active deployment is never selected", !Has(Uninstall.Targets(true), mods));
            Yes("keep explains the choice even between collection revisions",
                File.ReadAllText(Uninstall.WriteFarewell(false)).Contains("$why['Mods'] = 'You chose to keep"));
            Apply(remove);
            Yes("replacing the record after selection leaves the instance alone",
                File.Exists(file) && File.Exists(archive) && File.Exists(settings) && File.Exists(record));
            File.WriteAllLines(record, ModlistSetup.Deployment(m, sha));
            string moved = Path.Combine(t, "moved");
            Directory.Move(mods, moved);
            Yes("made a scratch junction to the same valid instance", Junction.Create(mods, moved, out _));
            try
            {
                Yes("a linked Mods folder is never selected", !Has(Uninstall.Targets(true), mods));
                Apply(remove);
                Yes("replacing Mods after selection keeps the link and its destination",
                    Junction.IsLink(mods) && File.Exists(Path.Combine(moved, OwnGame.ModsRecordName)));
            }
            finally { if (Junction.IsLink(mods)) Directory.Delete(mods); }
            Directory.Move(moved, mods);

            // The unpacker's two production names, pinned to private text
            // fixtures. No executable in this fixture is ever started.
            string tools = Path.Combine(mods, "tools", SevenZip.Folder);
            var pins = SevenZip.Kept;
            SevenZip.Kept = Array.ConvertAll(pins, pin =>
            {
                byte[] bytes = Encoding.UTF8.GetBytes("test " + pin.Name);
                Put(Path.Combine(tools, pin.Name), "test " + pin.Name);
                return new SevenZip.Pin { Name = pin.Name, Size = bytes.Length,
                    Sha256 = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant() };
            });
            File.SetAttributes(source, FileAttributes.ReadOnly);
            try
            {
                Yes("the scratch Vortex archive is linked", (File.GetAttributes(archive) & FileAttributes.ReadOnly) != 0);
                Apply(remove);
                Yes("remove takes the modlist instance and archives away", !Directory.Exists(mods));
                Yes("the verified unpacker and portable application files go with it",
                    !Directory.Exists(tools) && !File.Exists(Path.Combine(mods, "ModOrganizer.exe")) &&
                    !Directory.Exists(Path.Combine(mods, "plugins")));
                Yes("Vortex's other name keeps its bytes and read-only mark, and Steam is untouched",
                    File.ReadAllText(source) == "archive" && (File.GetAttributes(source) & FileAttributes.ReadOnly) != 0 &&
                    File.ReadAllText(Path.Combine(steam, "SkyrimSE.exe")) == "steam");
            }
            finally { SevenZip.Kept = pins; File.SetAttributes(source, FileAttributes.Normal); }

            // A locked file must not be queued for a blanket delete. The
            // remaining list and record let a later attempt verify it again.
            if (Directory.Exists(mods)) Directory.Move(mods, Path.Combine(t, "previous-install"));
            Directory.CreateDirectory(mods);
            w.Save(file);
            Put(settings, "default");
            Put(archive, "archive");
            m = CollectionModlist.Read(file);
            sha = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(file))).ToLowerInvariant();
            File.WriteAllLines(record, ModlistSetup.Deployment(m, sha));
            string ini = Path.Combine(mods, "ModOrganizer.ini");
            Put(ini, ModlistInstall.Remap(template, steam, mods, downloads));
            using (File.OpenRead(settings))
            {
                Apply(Uninstall.Targets(true));
                Yes("a held file retains the list and record while the other files go",
                    File.Exists(settings) && File.Exists(file) && File.Exists(record) && !File.Exists(archive));
            }
            Put(ini, ModlistInstall.Remap(template, steam, mods, downloads));
            Paths.SteamCopy = "";
            try
            {
                Apply(Uninstall.Targets(true));
                Yes("without the Steam path a remapped setting keeps the list for a retry",
                    File.Exists(ini) && File.Exists(file) && File.Exists(record) && !File.Exists(settings));
            }
            finally { Paths.SteamCopy = steam; }
            Apply(Uninstall.Targets(true));
            Yes("retrying after closing the file and restoring the Steam path removes the rest", !Directory.Exists(mods));

            // An interrupted update, with a personal file, an edited setting and linked downloads.
            if (Directory.Exists(mods)) Directory.Move(mods, Path.Combine(t, "held-install"));
            Directory.CreateDirectory(mods);
            w.Version = "19.0.0.0";
            w.Save(file);
            Put(settings, "changed");
            string unchanged = Path.Combine(mods, "mods", "Sample", "sample.esp");
            Put(unchanged, "plugin");
            Put(mine, "personal");
            Put(Path.Combine(tools, "7z.exe"), "unknown");
            File.WriteAllLines(Path.Combine(mods, ModlistSetup.LastRecordName), ModlistSetup.Deployment(m, sha));
            Yes("made linked scratch downloads", Junction.Create(downloads, Path.GetDirectoryName(source), out _));
            try
            {
                Apply(Uninstall.Targets(true));
                Yes("an interrupted update still removes an unchanged listed file", !File.Exists(unchanged));
                Yes("an unverified tool survives", File.ReadAllText(Path.Combine(tools, "7z.exe")) == "unknown");
                Yes("a personal mod, an edited setting and linked downloads survive",
                    File.ReadAllText(mine) == "personal" && File.ReadAllText(settings) == "changed" &&
                    Junction.IsLink(downloads) && File.ReadAllText(source) == "archive");
            }
            finally { if (Junction.IsLink(downloads)) Directory.Delete(downloads); }

            // Even a collection with a familiar name must never own personal
            // profiles, saves, overwrite files or the launcher's records.
            string save = Path.Combine(mods, "profiles", "Thornswood", "saves", "mine.ess");
            string overwrite = Path.Combine(mods, "overwrite", "mine.txt");
            Put(save, "save");
            Put(overwrite, "my output");
            w.Inline(Encoding.UTF8.GetBytes("save"), @"profiles\Thornswood\saves\mine.ess", false);
            w.Inline(Encoding.UTF8.GetBytes("my output"), @"overwrite\mine.txt", false);
            w.Save(file);
            Apply(remove);
            Yes("a replacement list cannot claim personal files or saves",
                File.ReadAllText(save) == "save" && File.ReadAllText(overwrite) == "my output");
        }

        static int Main(string[] args)
        {
            string t = args[0];
            bool windows = args.Length > 1 && args[1] == "windows";
            Environment.SetEnvironmentVariable("TMP", t);
            Environment.SetEnvironmentVariable("TEMP", t);
            Environment.SetEnvironmentVariable("TMPDIR", t);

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
            }

            ModOrganizer(t, windows);
            if (windows) Console.WriteLine("farewell-kept: " + Path.Combine(t, "kept.ps1"));
            Console.WriteLine("driver: done, " + fails + " failed");
            return fails == 0 ? 0 : 1;
        }
    }
}
'@

$dll = $null
try { $dll = Build-LauncherCode -Launcher -File (Join-Path $Repo 'scripts/release/WabbajackModlist.cs') -Source $driver -Exe -Main 'Thornswood.ParkedGameTest' }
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
    $printed = $src.Replace($show, 'Write-Output $msg')
    if (-not $src.Contains($show) -or $printed.Contains('MessageBox')) { throw 'The test could not disable the farewell window.' }
    $copy = Join-Path $T 'farewell-printed.ps1'
    [IO.File]::WriteAllText($copy, $printed, (New-Object Text.UTF8Encoding($false)))
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $winps
    $psi.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $copy + '"'
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $psi.RedirectStandardOutput = $true
    $process = [System.Diagnostics.Process]::Start($psi)
    try {
        $said = $process.StandardOutput.ReadToEnd()
        $process.WaitForExit()
        Yes 'the hidden farewell finished' ($process.ExitCode -eq 0)
    }
    finally { $process.Dispose() }
    Write-Host ($said.Trim() -replace '(?m)^', '      ')
    Yes 'it calls the kept parked folder Thornswood''s old game folder' ($said -match 'Game-old-20260917-1623  -  Thornswood''s old game folder')
    Yes 'and never "not Thornswood''s"' (-not ($said -match 'Game-old-20260917-1623  -  not Thornswood'))
    Yes 'Game-old-mine is still not Thornswood''s' ($said -match 'Game-old-mine  -  not Thornswood''s')
    Yes 'the farewell says the Mod Organizer 2 mods were kept by choice' ($said -match 'Mods  -  .*Mod Organizer 2.*chose to keep')
}

try { Remove-Item -LiteralPath $T -Recurse -Force } catch { Write-Host "      (scratch left at $T)" }
Done
