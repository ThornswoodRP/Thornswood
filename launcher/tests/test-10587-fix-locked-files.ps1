<#
  test-10587-fix-locked-files.ps1

      pwsh -NoProfile -File .\launcher\tests\test-10587-fix-locked-files.ps1

  #10587. Scan counted the animation, body and outfit files among Thornswood's
  own files, so it offered Fix for a missing one. Fix took files only from the
  installed launcher's package, which never carries these (#4571), and then the
  card blamed the package. Fix now fetches them the way Play does, through
  LockedFiles.Fetch.

  WHAT THIS HOLDS THE LAUNCHER TO.
    1. By the source: Fix fetches with the game folder to itself, there is one
       way to fetch them, and the box Play shows when it cannot get one sends
       nobody to Fix.
    2. A file the site has: Scan names what is missing and what is changed,
       Fix fetches both, and the scan after finds nothing.
    3. A file the site lacks: the card and the log give the reason, word for
       word, also when the other files went in. The Fix button stays, and a
       second Fix puts the file in once the site has it, with no new Scan.
    4. Not signed in: nothing is asked for, the reason says to sign in, and Fix
       works once this copy is.
    5. Wrong bytes are never put in, and a fetch that throws is a reason too.
    6. Nothing goes into the Steam copy.
    7. A nude or unreadable body: Fix is offered only when the release names a
       covered one that is not in the folder. Neither Scan nor Play promises
       Fix otherwise, and the game still does not start on it.

  HOW. The whole launcher and a driver are built the way the project builds
  them (tests\Launcher-Csc.ps1). The driver runs the shipped Scan and Fix steps
  on scratch folders with stand-ins for the site and the sign-in. The launcher
  is never started and nothing is sent anywhere. Off Windows the driver is
  built and not run, and says SKIP: a SKIP is not a pass.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
$Tests = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests'
. (Join-Path $Tests 'Launcher-Csc.ps1')   # builds launcher code the way the project does (#4823)
. (Join-Path $Tests 'Windows.ps1')        # $OnWindows (#2957)
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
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
function Read([string]$rel) { ([IO.File]::ReadAllText((Join-Path $Repo $rel))) -replace "`r`n", "`n" }

# ---- 1: by the source ------------------------------------------------------------
$upkeep = Read 'launcher/app/Upkeep.cs'
$play = Read 'launcher/app/ShellPlay.cs'
$locked = Read 'launcher/app/LockedFiles.cs'
$scanFix = Read 'launcher/app/ShellScanFix.cs'
$serve = Read 'site/lib/serve.js'

Yes 'Fix fetches them through LockedFiles.Fetch, with the game folder to itself' (
    $upkeep -match '(?s)OwnGame\.Alone\(delegate\s*\{(?:(?!\n            \}, delegate).)*LockedFiles\.Fetch\(say\)')
$callers = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'launcher/app') -Filter '*.cs' |
    Where-Object { [IO.File]::ReadAllText($_.FullName) -match '=\s*Discord\.LockedFile;|Discord\.LockedFile\(' } | ForEach-Object Name)
Yes "and nothing but LockedFiles.cs asks the site for one ($($callers -join ', '))" ($callers.Count -eq 1 -and $callers[0] -eq 'LockedFiles.cs')
$box = [regex]::Match($play, '(?s)if \(!string\.IsNullOrEmpty\(lockedWhy\)\)\s*\{(.*?)return;').Groups[1].Value -replace '(?m)^\s*//.*$', ''
Yes 'the box Play shows when one cannot be fetched gives the reason, with no button to Diagnostics' (
    $box -match 'Ask\.TellAsync\(lockedWhy,' -and $box -notmatch 'SayStopped|PageDiag|Diagnostics')
$siteSays = [regex]::Match($serve, "'(thornswood\.net does not have one of the animation, body or outfit files[^']*)'").Groups[1].Value
Yes "the site's own sentence sends people to staff, and not to Fix" ($siteSays -match 'Tell staff in the Discord' -and $siteSays -notmatch '\bFix\b|Diagnostics')
Yes "and no reason in LockedFiles.cs names Fix or Diagnostics" ($locked -notmatch '(?m)^(?!\s*//).*"[^"\n]*\b(Fix|Diagnostics)\b[^"\n]*"')
$body = [regex]::Match($play, '(?s)string notBuilt = null;.*?if \(notBuilt != null\)\s*\{').Value
Yes 'Play adds no promise about Fix to the message for a nude or unreadable body' ($body.Length -gt 0 -and $body -notmatch 'Press Fix')
Yes 'the Fix button stays on for what the site may answer differently next time' ($scanFix -match 'if \(askAgain > 0 && !fixing\) btnFix\.IsEnabled = true;')

# ---- 2 to 7: the real code -------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;

namespace Thornswood
{
    public static class FixLockedTest
    {
        const BindingFlags Any = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
        const string Lacks = "@@SITE@@";
        static void Yes(string what, bool ok) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); }
        static string Sha(byte[] b) { return Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant(); }
        static byte[] B(string s) { return Encoding.UTF8.GetBytes(s); }

        const string Assets = "Data\\meshes\\actors\\character\\character assets\\";
        const string Hat = "Data\\meshes\\fixture\\hat_0.nif";
        const string Boots = "Data\\meshes\\fixture\\boots_0.nif";

        static Config cfg = new Config();
        static readonly Dictionary<string, byte[]> site = new Dictionary<string, byte[]>();
        static readonly List<string> said = new List<string>();
        static bool signedIn = true, throws;
        static byte[] wrong;
        static int asked;

        public static int Main(string[] args)
        {
            LockedFiles.SignedIn = () => signedIn;
            LockedFiles.Get = delegate (string sha, string dest, out string why)
            {
                asked++;
                why = "";
                if (throws) throw new IOException("the fixture's disk is gone");
                byte[] b;
                if (!site.TryGetValue(sha, out b)) { why = Lacks; return false; }
                File.WriteAllBytes(dest, wrong ?? b);
                return true;
            };
            foreach (var part in new Action<string>[] { Has, LacksOne, NotSignedIn, WrongBytes, SteamCopy, Bodies })
            {
                try { part(Path.Combine(args[0], part.Method.Name)); }
                catch (Exception ex) { Yes(part.Method.Name + " ran without throwing: " + ex, false); }
            }
            Console.WriteLine("driver: done");
            return 0;
        }

        // A scratch install whose game folder is Thornswood's own, on a
        // release that names these locked files.
        static void Install(string root, params KeyValuePair<string, byte[]>[] names)
        {
            Paths.Root = root;
            Paths.LauncherDir = root;
            Paths.Game = Path.Combine(root, "Game");
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Paths.Golden = Path.Combine(Paths.ProfileDir, "Default");
            Paths.LocalAD = Path.Combine(Paths.ProfileDir, "LocalAppData");
            Paths.MyGames = Path.Combine(Paths.ProfileDir, "MyGames");
            Paths.Personal = Path.Combine(root, "Your Mods");
            Paths.Collection = false;
            Paths.OwnFirst = false;
            Directory.CreateDirectory(Path.Combine(Paths.Game, "Data"));
            Directory.CreateDirectory(Path.GetDirectoryName(Paths.OwnGameRecord(root)));
            File.WriteAllText(Paths.OwnGameRecord(root), "");
            LockedList.Record(new string('c', 64), "fixture", names.Select(n =>
                new VeloRecord.GameFile { Path = n.Key.Replace('\\', '/'), Size = n.Value.Length, Sha256 = Sha(n.Value) }).ToArray());
            site.Clear();
            signedIn = true; throws = false; wrong = null; asked = 0;
            Tried.Clear();
        }
        static KeyValuePair<string, byte[]> F(string rel, byte[] b) { return new KeyValuePair<string, byte[]>(rel, b); }
        static void SiteHas(params byte[][] files) { foreach (byte[] b in files) site[Sha(b)] = b; }
        static string At(string rel) { return Path.Combine(Paths.Game, rel); }
        static bool Is(string rel, byte[] b) { return File.Exists(At(rel)) && Sha(File.ReadAllBytes(At(rel))) == Sha(b); }
        static void Put(string rel, byte[] b) { Directory.CreateDirectory(Path.GetDirectoryName(At(rel))); File.WriteAllBytes(At(rel), b); }
        static bool NoParts() { string d = Path.Combine(Paths.ProfileDir, "Locked"); return !Directory.Exists(d) || Directory.GetFiles(d).Length == 0; }

        // ---- Scan, Fix and the card, as Shell runs them
        static HashSet<string> Tried { get { return (HashSet<string>)typeof(Shell).GetField("triedByFix", Any).GetValue(null); } }
        static string Shell_(string method, Issue i) { return (string)typeof(Shell).GetMethod(method, Any).Invoke(null, new object[] { i }); }
        static string Says(Issue i) { return Shell_("Says", i); }
        static string Button(Issue i) { return Shell_("IssueAction", i); }

        static List<Issue> Scan()
        {
            var l = new List<Issue>();
            typeof(Upkeep).GetMethod("LostFiles", Any).Invoke(null, new object[] { cfg, true, false, l });
            typeof(Upkeep).GetMethod("Built", Any).Invoke(null, new object[] { l });
            l.RemoveAll(i => i.Kind != "locked-files" && i.Kind != "lost-ours" && i.Kind != "generated");
            foreach (Issue i in l) Console.WriteLine("      found: [" + i.Kind + "] " + i.Text);
            return l;
        }

        // Shell.FixRest: scan, the steps that write, scan again, and what was
        // tried and is still there.
        static List<Issue> Fix()
        {
            said.Clear();
            List<Issue> found = Scan();
            Upkeep.FixOnDisk(cfg, found, m => { said.Add(m); Console.WriteLine("      Fix said: " + m); });
            List<Issue> left = Scan();
            var keys = new HashSet<string>(found.Where(i => i.Fixable).Select(i => Shell_("FixKey", i)));
            Tried.Clear();
            foreach (Issue i in left) if (keys.Contains(Shell_("FixKey", i))) Tried.Add(Shell_("FixKey", i));
            foreach (Issue i in left) Console.WriteLine("      card: " + Says(i) + " [" + Button(i) + "]");
            return left;
        }
        static Issue One(List<Issue> l, string kind) { return l.Count(i => i.Kind == kind) == 1 ? l.First(i => i.Kind == kind) : null; }

        // ---- 2
        static void Has(string root)
        {
            byte[] hat = B("the hat"), boots = B("the boots");
            Install(root, F(Hat, hat), F(Boots, boots));
            SiteHas(hat, boots);
            Put(Boots, B("boots somebody changed"));
            List<Issue> l = Scan();
            Issue i = One(l, "locked-files");
            Yes("2. Scan names the missing file and the changed one, and offers Fix", i != null && l.Count == 1 && i.Fixable && i.Blocking &&
                i.Text.Contains("hat_0.nif") && i.Text.Contains("boots_0.nif") && Button(i) == "Fix");
            Yes("   and says they come from thornswood.net, not from the package", i != null && i.Text.Contains("thornswood.net") && !i.Text.Contains("package"));
            Yes("   Fix fetches both, and the scan after finds nothing", Fix().Count == 0 && Is(Hat, hat) && Is(Boots, boots) && asked == 2);
            Yes("   and leaves no part file", NoParts());
            Yes("   a second Fix asks the site for nothing", Fix().Count == 0 && asked == 2);
        }

        // ---- 3
        static void LacksOne(string root)
        {
            byte[] hat = B("the hat"), boots = B("the boots");
            Install(root, F(Hat, hat), F(Boots, boots));
            SiteHas(hat);
            Issue i = One(Fix(), "locked-files");
            Yes("3. the site lacks one: the other goes in, and the card still names the missing one", Is(Hat, hat) && !File.Exists(At(Boots)) &&
                i != null && i.Text.Contains("boots_0.nif") && !i.Text.Contains("hat_0.nif"));
            Yes("   the card gives the site's reason, word for word, and never blames the package", i != null && Says(i).EndsWith(Lacks) && !Says(i).Contains("package"));
            Yes("   and so does the log", said.Contains(Lacks));
            Yes("   the Fix button stays", i != null && Button(i) == "Fix");
            i = One(Fix(), "locked-files");
            Yes("   Fix again with nothing changed says the same", i != null && Says(i).EndsWith(Lacks) && Button(i) == "Fix");
            SiteHas(boots);
            Yes("   once the site has it, the next Fix puts it in, with no new Scan pressed", Fix().Count == 0 && Is(Boots, boots));
        }

        // ---- 4
        static void NotSignedIn(string root)
        {
            byte[] hat = B("the hat");
            Install(root, F(Hat, hat));
            SiteHas(hat);
            signedIn = false;
            Issue i = One(Fix(), "locked-files");
            Yes("4. not signed in: nothing is asked for, and the card says to sign in", asked == 0 && !File.Exists(At(Hat)) &&
                i != null && Says(i).Contains("signed in with Discord") && said.Any(m => m.Contains("signed in with Discord")));
            signedIn = true;
            Yes("   signed in, the next Fix puts it in", i != null && Button(i) == "Fix" && Fix().Count == 0 && Is(Hat, hat));
        }

        // ---- 5
        static void WrongBytes(string root)
        {
            byte[] hat = B("the hat");
            Install(root, F(Hat, hat));
            SiteHas(hat);
            wrong = B("not the hat");
            Issue i = One(Fix(), "locked-files");
            Yes("5. wrong bytes are never put in, and the card says they did not match", asked == 1 && !File.Exists(At(Hat)) && NoParts() &&
                i != null && Says(i).Contains("do not match the checksum") && said.Any(m => m.Contains("do not match the checksum")));
            wrong = null; throws = true;
            i = One(Fix(), "locked-files");
            Yes("   a fetch that throws ends in a reason too, on the card and in the log", asked == 2 && i != null &&
                Says(i).Contains("files could not be fetched (") && said.Any(m => m.Contains("files could not be fetched (")));
            throws = false;
            Yes("   and the next Fix puts it in", Fix().Count == 0 && Is(Hat, hat));
        }

        // ---- 6
        static void SteamCopy(string root)
        {
            byte[] hat = B("the hat");
            Install(root, F(Hat, hat));
            SiteHas(hat);
            List<Issue> found = Scan();
            Paths.Collection = true;
            said.Clear();
            Upkeep.FixOnDisk(cfg, found, m => said.Add(m));
            Yes("6. with no folder of Thornswood's own, Fix writes nothing into the Steam copy and asks for nothing", found.Count == 1 && asked == 0 && !File.Exists(At(Hat)) &&
                said.Any(m => m.Contains("never into the Steam copy")));
            Paths.Collection = false;
        }

        // ---- 7
        static void Bodies(string root)
        {
            const string rel = Assets + "femalebody_1.nif";
            byte[] nude = Nif("3BA", "3BA_Vagina", "3BA_Anus"), covered = Nif("3BA", "3BA_Vagina", "Bra", "Panty");

            Install(root + "-named-none");
            Put(rel, nude);
            Issue i = One(Scan(), "generated");
            string play = GeneratedHere.Problem();
            Console.WriteLine("      Play: " + play);
            Yes("7. a nude body and a release that names no covered one: Scan does not offer Fix", i != null && !i.Fixable && i.Blocking && Button(i) != "Fix");
            Yes("   and neither Scan nor Play promises it", i != null && NoPromise(i.Text) && play != null && NoPromise(play));
            Yes("   the game still does not start on it, and nothing was asked for", play != null && play.Contains("the game does not start") && asked == 0);
            Put(rel, B("not a mesh"));
            i = One(Scan(), "generated");
            play = GeneratedHere.Problem();
            Yes("   the same for one that cannot be read", i != null && !i.Fixable && NoPromise(i.Text) && play != null && NoPromise(play));

            Install(root + "-named", F(rel, covered));
            Put(rel, nude);
            List<Issue> left = Fix();
            i = One(left, "generated");
            Yes("   a release that names a covered one the site lacks: the card gives the site's reason, and Fix stays", i != null && i.Fixable &&
                Says(i).EndsWith(Lacks) && Button(i) == "Fix" && GeneratedHere.Problem() != null);
            SiteHas(covered);
            Yes("   once the site has it, Fix puts the covered body in, and the game may start", Fix().Count == 0 && Is(rel, covered) && GeneratedHere.Problem() == null);

            Install(root + "-names-nude", F(rel, nude));
            Put(rel, nude);
            i = One(Scan(), "generated");
            play = GeneratedHere.Problem();
            Yes("   a nude body that is the one the release names still stops Play, and Fix is not offered", i != null && !i.Fixable && i.Blocking &&
                NoPromise(i.Text) && play != null && NoPromise(play) && play.Contains("Tell staff"));
        }

        static bool NoPromise(string s) { return !s.Contains("Press Fix") && !s.Contains("Fix checks") && !s.Contains("Fix puts") && !s.Contains("Fix asks") && !s.Contains("come with each release"); }

        // A nif with these shapes, in the shape CoveredBodies reads
        // (test-5696-generated-here.ps1).
        static byte[] Nif(params string[] shapes)
        {
            var names = new List<string> { "Scene Root" };
            names.AddRange(shapes);
            using (var ms = new MemoryStream())
            using (var w = new BinaryWriter(ms))
            {
                w.Write(Encoding.ASCII.GetBytes("Gamebryo File Format, Version 20.2.0.7\n"));
                w.Write((uint)0x14020007); w.Write((byte)1); w.Write((uint)12);
                w.Write((uint)names.Count); w.Write((uint)100);
                for (int k = 0; k < 3; k++) { w.Write((byte)1); w.Write((byte)0); }
                string[] types = { "NiNode", "BSTriShape" };
                w.Write((ushort)types.Length);
                foreach (string t in types) { w.Write((uint)t.Length); w.Write(Encoding.ASCII.GetBytes(t)); }
                for (int k = 0; k < names.Count; k++) w.Write((ushort)(k == 0 ? 0 : 1));
                for (int k = 0; k < names.Count; k++) w.Write((uint)12);
                w.Write((uint)names.Count); w.Write((uint)names.Max(n => n.Length));
                foreach (string n in names) { w.Write((uint)n.Length); w.Write(Encoding.ASCII.GetBytes(n)); }
                w.Write((uint)0);
                for (int k = 0; k < names.Count; k++) { w.Write((int)k); w.Write((ulong)0); }
                w.Flush();
                return ms.ToArray();
            }
        }
    }
}
'@
$driver = $driver.Replace('@@SITE@@', $siteSays)

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.FixLockedTest' }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the whole launcher and the driver build the way the project does' ($null -ne $dll)
if ($null -eq $dll) { Done }
if (-not $OnWindows) {
    Write-Host 'SKIP  2 to 7, the driver run: LockedList.Record renames through kernel32, which only Windows has'
    Done
}

$T = Join-Path $Scratch ('ts-fix-locked-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $T -Force
try {
    $out = Invoke-LauncherExe $dll $T 2>&1 | ForEach-Object { "$_" }
    foreach ($l in $out) {
        if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
        elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
        elseif ($l -notmatch '^driver: ') { Write-Host "      $l" }
    }
    Yes 'the driver ran to its end' (@($out | Where-Object { $_ -match '^driver: done' }).Count -eq 1)
}
finally { Remove-Item -LiteralPath $T -Recurse -Force }
Done
