<#
  test-4571-locked-files.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4571-locked-files.ps1

  THE LOCKED FILES (#4571, Patrick, 15 Dec 2026). The animation, body and
  outfit files the machine that ships builds are part Bethesda's, so they go
  out only from thornswood.net, to a launcher the site would give a join pass
  to: never on GitHub, so never in the Velopack package. The signed
  game-files.json names each under "locked", the sync keeps that list, and
  Play fetches what is missing (launcher\app\LockedFiles.cs) and does not
  start the game while any is still missing.

  WHAT THIS HOLDS THE LAUNCHER TO.
    1. game-files.json's "locked" reads into VeloRecord.GameList.Locked, and
       a list from before #4571 reads with none.
    2. LockedFiles, run for real in a scratch install with stand-ins for the
       site and the sign-in (LockedFiles.Get and SignedIn):
       - Record keeps the list (LockedList.cs); a path that would leave the game folder, or a
         sha256 that is not one, is dropped.
       - not signed in: nothing is fetched, nothing written, and the reason
         says to sign in with Discord;
       - signed in: every missing file is fetched, checked and put in place,
         and Missing is then empty; a second Play fetches nothing;
       - a file changed on disk is fetched again;
       - bytes that are not the sha256 the list names are never put in place;
       - the site's refusal is the reason Play gives, word for word;
       - with no folder of Thornswood's own, nothing goes into the Steam copy.
    3. By the source: the sync records the list and counts the files as the
       release's own, every way a package is read passes the list on, Play
       fetches under OwnGame.Alone before the body check and returns before
       the game starts when anything is missing, and Discord.LockedFile asks
       POST /api/play/locked with the ticket, the sha256, the channel and the
       launcher's number.

  HOW. The whole launcher and a driver are built the way the project builds
  them (tests\Launcher-Csc.ps1). The driver sets Paths' folders itself, never
  through Paths.Init, so the real Steam copy is never looked at. Nothing
  outside its scratch folder is written and nothing is sent anywhere. Off
  Windows the driver is built and not run, and says SKIP: a SKIP is not a
  pass.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # builds launcher code the way the project does (#4823)
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')        # $OnWindows (#2957)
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
function Read([string]$rel) { ([IO.File]::ReadAllText((Join-Path $Repo $rel))) -replace "`r`n", "`n" }

# ---- 3: by the source ----------------------------------------------------------
$sync = Read 'launcher\app\Sync.cs'
$pkg = Read 'launcher\app\SyncPackage.cs'
$play = Read 'launcher\app\ShellPlay.cs'
$discord = Read 'launcher\app\Discord.cs'
$locked = Read 'launcher\app\LockedFiles.cs'
$shipRoot = Read 'scripts\release\ShipRoot\ShipRoot.csproj'

Yes 'the sync counts the locked files among the release''s own' ($sync.Contains('LockedList.Rels(plan.Locked)'))
Yes '  and keeps their list before the release''s own files' ($sync -match 'LockedList\.Record\(r\.sha256, r\.id, plan\.Locked\);\s*WriteReleaseFiles\(r, listed\);')
Yes 'the list is LockedList.cs, apart from the sign-in, so ShipRoot builds Sync.cs with it' ($shipRoot.Contains('$(ThornswoodApp)LockedList.cs') -and -not $shipRoot.Contains('LockedFiles.cs'))
Yes 'every way a package is read passes the list on' (([regex]::Matches($pkg, 'plan\.Locked = (?:game|u\.Game)\.Locked;')).Count -eq 3 -and
    $pkg.Contains('LockedList.Rels('))
$at = $play.IndexOf('lockedWhy = LockedFiles.Fetch(lockedLog)')
$body = $play.IndexOf('GeneratedHere.Problem(')
Yes 'Play fetches them under OwnGame.Alone, before the body check' ($at -gt 0 -and $body -gt $at -and
    $play.Substring([Math]::Max(0, $at - 200), 200).Contains('OwnGame.Alone('))
$after = if ($at -gt 0) { $play.Substring($at, 1200) } else { '' }
Yes '  and returns, saying why, before the game starts when any is missing' ($after -match '(?s)if \(!string\.IsNullOrEmpty\(lockedWhy\)\)\s*\{\s*Log\("Not launching\. " \+ lockedWhy\);.*?return;')
$lf = [regex]::Match($discord, '(?s)public static bool LockedFile\(string sha, string dest, out string why\)\s*\{.*?\n        \}')
Yes 'Discord.LockedFile asks POST /api/play/locked' ($lf.Success -and $lf.Value.Contains('Site + "/api/play/locked"') -and $lf.Value.Contains('HttpMethod.Post'))
Yes '  with the ticket, the sha256, the channel and the launcher''s number' ($lf.Success -and
    $lf.Value -match 'ticket' -and $lf.Value -match 'sha256' -and $lf.Value -match 'channel' -and $lf.Value -match 'version')
Yes '  and is what LockedFiles fetches with, and Linked whether it may' ($locked.Contains('internal static Getter Get = Discord.LockedFile;') -and
    $locked.Contains('internal static Func<bool> SignedIn = () => Discord.Linked;'))

# ---- 1 and 2: the real code ------------------------------------------------------
$T = Join-Path $Scratch ('ts-locked-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $T -Force | Out-Null
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Thornswood
{
    public static class LockedFilesTest
    {
        static void Yes(string what, bool ok) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); }
        static string Sha(byte[] b) { return Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant(); }

        public static int Main(string[] args)
        {
            string root = args[0];
            try { Run(root); }
            catch (Exception ex) { Yes("the driver ran without throwing: " + ex, false); }
            Console.WriteLine("driver: done");
            return 0;
        }

        static void Run(string root)
        {
            // ---- 1: the list as game-files.json gives it
            string json = "{\"schema\":1,\"commit\":\"c\",\"channel\":\"dev\",\"from\":\"r\",\"files\":[],\"gone\":[]," +
                "\"locked\":[{\"path\":\"Data/meshes/actors/character/character assets/femalebody_0.nif\",\"size\":3,\"sha256\":\"" + new string('a', 64) + "\"}]}";
            VeloRecord.GameList g = JsonSerializer.Deserialize(json, VeloJson.Default.GameList);
            Yes("game-files.json's locked list reads, path, size and sha256", g != null && g.Locked != null && g.Locked.Length == 1 &&
                g.Locked[0].Size == 3 && g.Locked[0].Path.EndsWith("femalebody_0.nif") && g.Locked[0].Sha256 == new string('a', 64));
            VeloRecord.GameList old = JsonSerializer.Deserialize("{\"schema\":1,\"files\":[]}", VeloJson.Default.GameList);
            Yes("  and a list from before #4571 reads with none", old != null && old.Locked == null && LockedList.Rels(old.Locked).Count() == 0);

            // ---- 2: a scratch install, set by hand: never Paths.Init
            Paths.Root = root;
            Paths.Game = Path.Combine(root, "Game");
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Paths.Collection = false; Paths.OwnFirst = false;
            Directory.CreateDirectory(Paths.Game);
            Directory.CreateDirectory(Paths.ProfileDir);

            byte[] body = Encoding.UTF8.GetBytes("a built body");
            byte[] graph = Encoding.UTF8.GetBytes("a behaviour graph");
            var site = new Dictionary<string, byte[]> { { Sha(body), body }, { Sha(graph), graph } };
            string bodyRel = "Data\\meshes\\actors\\character\\character assets\\femalebody_0.nif";
            string graphRel = "Data\\meshes\\actors\\character\\behaviors\\0_master.hkx";
            var files = new[] {
                new VeloRecord.GameFile { Path = bodyRel.Replace('\\', '/'), Size = body.Length, Sha256 = Sha(body).ToUpperInvariant() },
                new VeloRecord.GameFile { Path = graphRel.Replace('\\', '/'), Size = graph.Length, Sha256 = Sha(graph) },
                new VeloRecord.GameFile { Path = "../outside.nif", Size = 1, Sha256 = new string('b', 64) },
                new VeloRecord.GameFile { Path = "Data/x.nif", Size = 1, Sha256 = "nope" } };
            LockedList.Record(new string('c', 64), "20261215-120000-dev", files);
            List<LockedList.Entry> listed = LockedList.Listed();
            Yes("Record keeps the list, in the game folder's own paths", listed.Count == 2 && listed[0].Rel == bodyRel && listed[1].Rel == graphRel &&
                listed[0].Sha == Sha(body) && listed[0].Bytes == body.Length);
            Yes("  and drops a path that leaves the game folder and a sha256 that is not one", !listed.Any(e => e.Rel.Contains("outside") || e.Rel.EndsWith("x.nif")));
            Yes("  and Rels gives the sync only the paths inside the game folder", LockedList.Rels(files).Count() == 3 && !LockedList.Rels(files).Any(r => r.Contains("outside")));
            Yes("Missing names both while neither is in the folder", LockedFiles.Missing().Count == 2);

            int asked = 0;
            string refuse = null;
            byte[] wrong = null;
            LockedFiles.Get = delegate (string sha, string dest, out string why)
            {
                asked++;
                why = "";
                if (refuse != null) { why = refuse; return false; }
                byte[] b;
                if (!site.TryGetValue(sha, out b)) { why = "missing"; return false; }
                File.WriteAllBytes(dest, wrong ?? b);
                return true;
            };
            var said = new List<string>();
            Action<string> log = m => said.Add(m);

            bool signedIn = false;
            LockedFiles.SignedIn = () => signedIn;
            string why1 = LockedFiles.Fetch(log);
            Yes("not signed in: Play is told to sign in with Discord, and nothing is fetched", why1.Contains("signed in with Discord") && asked == 0 &&
                !File.Exists(Path.Combine(Paths.Game, bodyRel)));

            signedIn = true;
            string why2 = LockedFiles.Fetch(log);
            Yes("signed in: both are fetched and put in place, each its own bytes", why2 == "" && asked == 2 &&
                Sha(File.ReadAllBytes(Path.Combine(Paths.Game, bodyRel))) == Sha(body) &&
                Sha(File.ReadAllBytes(Path.Combine(Paths.Game, graphRel))) == Sha(graph));
            Yes("  and Missing is empty after", LockedFiles.Missing().Count == 0);
            Yes("  and the log says what it fetched, from thornswood.net", said.Any(m => m.Contains("Fetching 2 of Thornswood's animation, body and outfit files") && m.Contains("thornswood.net")));
            Yes("  and no part file is left", !Directory.Exists(Path.Combine(Paths.ProfileDir, "Locked")) ||
                Directory.GetFiles(Path.Combine(Paths.ProfileDir, "Locked")).Length == 0);
            asked = 0;
            Yes("a second Play fetches nothing", LockedFiles.Fetch(log) == "" && asked == 0);

            File.WriteAllText(Path.Combine(Paths.Game, bodyRel), "a body somebody changed");
            Yes("a file changed on disk is missing again", LockedFiles.Missing().Count == 1);
            Yes("  and the next Play fetches it again, and only it", LockedFiles.Fetch(log) == "" && asked == 1 &&
                Sha(File.ReadAllBytes(Path.Combine(Paths.Game, bodyRel))) == Sha(body));

            File.Delete(Path.Combine(Paths.Game, graphRel));
            wrong = Encoding.UTF8.GetBytes("not the graph at all");
            string why3 = LockedFiles.Fetch(log);
            Yes("bytes that are not the sha256 the list names are never put in place", why3.Contains("do not match the checksum") &&
                !File.Exists(Path.Combine(Paths.Game, graphRel)));
            wrong = null;

            refuse = "That account is in the Discord, but it has no role that plays yet.";
            string why4 = LockedFiles.Fetch(log);
            Yes("the site's refusal is the reason Play gives, word for word", why4 == refuse && !File.Exists(Path.Combine(Paths.Game, graphRel)));
            refuse = null;

            Paths.Collection = true; Paths.OwnFirst = false;
            asked = 0;
            string why5 = LockedFiles.Fetch(log);
            Yes("with no folder of Thornswood's own, nothing goes into the Steam copy", why5.Contains("never into the Steam copy") && asked == 0 &&
                !File.Exists(Path.Combine(Paths.Game, graphRel)));
            Paths.Collection = false;
            Yes("  and once it is Thornswood's own folder again, the graph comes in", LockedFiles.Fetch(log) == "" && File.Exists(Path.Combine(Paths.Game, graphRel)));

            LockedList.Record(new string('d', 64), "20261216-120000-dev", null);
            Yes("a release with none keeps an empty list, and Play has nothing to fetch", LockedList.Listed().Count == 0 && LockedFiles.Fetch(log) == "");
        }
    }
}
'@

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.LockedFilesTest' }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the whole launcher and the driver build the way the project does' ($null -ne $dll)
if ($null -eq $dll) { Done }
if (-not $OnWindows) {
    Write-Host 'SKIP  1 and 2, the driver run: LockedList.Record renames through kernel32, which only Windows has'
    Remove-Item -LiteralPath $T -Recurse -Force
    Done
}

$out = Invoke-LauncherExe $dll $T 2>&1 | ForEach-Object { "$_" }
foreach ($l in $out) {
    if ($l -match '^PASS  ') { $script:pass++; Write-Host $l }
    elseif ($l -match '^FAIL  ') { $script:fail++; Write-Host $l }
    elseif ($l -match '^driver: ') { }
    else { Write-Host "      $l" }
}
Yes 'the driver ran and reported' (@($out | Where-Object { $_ -match '^driver: done' }).Count -eq 1)
try { Remove-Item -LiteralPath $T -Recurse -Force } catch { Write-Host "      (scratch left at $T)" }
Done
