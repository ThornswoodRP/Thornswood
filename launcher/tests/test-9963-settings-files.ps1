<#
  test-9963-settings-files.ps1

      pwsh -NoProfile -File .\launcher\tests\test-9963-settings-files.ps1

  The two launcher files that handle settings files around Play, run (#9963,
  part of #4351). Before every Play launcher\app\ModMenuFiles.cs deletes the
  saved mod menu files from Thornswood's own game folder, and
  launcher\app\YourSettings.cs writes the account's settings over the files
  the game reads. When the game closes YourSettings reads them back and sends
  them to the site. Every other harness that names the two reads them as
  text; this one compiles them and runs them.

  HOW. It builds the shipped ModMenuFiles.cs, YourSettings.cs and ThornIni.cs
  (which says where Thornswood.ini is) with the .NET SDK the launcher builds
  with (Add-LauncherType, tests\Launcher-Csc.ps1), with stand-ins for what
  they call: Paths (a scratch folder), OwnGame, Config, Swallow, Failure, and
  Discord, which gives the answer a case sets and keeps what was sent, so
  nothing reaches the site.

  WHAT IT CHECKS, on a scratch game folder, every file in it read before and
  after:
    A  ModMenuFiles.TakeOut deletes the .ini files in Data\MCM\Settings and
       QuickLoot's DefaultConfig.json, and no other file; does nothing in a
       folder that is not Thornswood's own; and says nothing when there are
       none
    B  YourSettings.PutInPlace writes the account's copy over each of the
       three files the game reads. Separate cases check that it leaves a
       file that is already the same unwritten, leaves one the account has
       no copy of, and writes nothing for a name the launcher does not know
    C  with no sign-in, no answer or a refusal it throws and changes no file
    D  YourSettings.SendBack sends the files that are there, as they are, and
       changes none; sends nothing when there are none or with no sign-in;
       and throws the site's reason when it refuses
    E  YourSettings.TakeLauncher saves config.json when a choice changed, and
       leaves it alone when the site does not answer

  THE CHECKS BITE. The same build carries six copies, each with one thing
  broken, every one in a namespace of its own with its own stand-ins. Each
  must fail its named case, and each break must still find its text in the
  shipped file, so a change there that moves the text says so here instead of
  passing quietly. One build for all of them.

  The paths are built the way the launcher builds them, so it runs on Linux
  as well as on Windows. Writes only under its own temp folder, and the build
  under out\harness, which git ignores. Never connects to anything.
#>
[CmdletBinding()]
param([string]$AppPath)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Launcher-Csc.ps1')
if (-not $AppPath) { $AppPath = Join-Path $Repo (Join-Path 'launcher' 'app') }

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

$real = [ordered]@{}
foreach ($n in 'ModMenuFiles.cs', 'YourSettings.cs', 'ThornIni.cs') {
    $p = Join-Path $AppPath $n
    Yes "launcher\app\$n is there" (Test-Path -LiteralPath $p)
    if (-not (Test-Path -LiteralPath $p)) { Done }
    $real[$n] = [IO.File]::ReadAllText($p)
}

# ---- the breaks ----------------------------------------------------------------
# Each: what it breaks, the file, the text in it, and what goes in its place.
$breaks = [ordered]@{
    'M1' = @('every file in the mod menu folder is deleted', 'ModMenuFiles.cs', 'Directory.GetFiles(settings, "*.ini")', 'Directory.GetFiles(settings, "*")')
    'M2' = @('mod menu files are deleted from a folder that is not Thornswood''s own', 'ModMenuFiles.cs', 'if (!OwnGame.Active) return null;', '')
    'M3' = @('QuickLoot''s file is left behind', 'ModMenuFiles.cs', 'if (File.Exists(quickloot)) gone.Add(quickloot);', '')
    'M4' = @('a name the launcher does not know is written', 'YourSettings.cs', 'if (place == null || text == null) continue;', 'if (text == null) continue; if (place == null) place = Path.Combine(Paths.Game, "unknown.txt");')
    'M5' = @('the account''s copy is not written', 'YourSettings.cs', 'File.WriteAllText(place, text, new UTF8Encoding(false));', '')
    'M6' = @('one of the files is not sent back', 'YourSettings.cs', 'if (!File.Exists(kv.Value)) continue;', 'if (!File.Exists(kv.Value) || kv.Key == "game/favourite-groups.json") continue;')
}
# A different failure, including an exception, does not prove this break was caught.
$mustFail = @{
    M1 = 'A every other file is as it was'
    M2 = 'A in a folder that is not Thornswood''s own nothing is deleted'
    M3 = 'A the two saved mod menu files and QuickLoot''s are deleted'
    M4 = 'B a name the launcher does not know writes nothing'
    M5 = 'B the account''s copy is written over the game''s file, byte for byte'
    M6 = 'D the three files that are there are sent, as they are, and no other'
}
$good = @()
foreach ($id in $breaks.Keys) {
    $b = $breaks[$id]
    $found = $real[$b[1]].Contains($b[2])
    Yes ("the break '" + $b[0] + "' still finds its text in " + $b[1]) $found
    if ($found) { $good += $id }
}

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# ---- the stand-ins and the cases, one set for each namespace ---------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;

namespace Thornswood
{
    static class Paths { public static string Game = "", CfgFile = ""; }

    static class OwnGame
    {
        public static bool Active;
        public static void DropName(string path) { File.Delete(path); }
    }

    class Config
    {
        public string Theme = "", MusicLevel = "50";
        public string[] CustomColors;
        public bool CustomLight, MusicOff, KeepLauncherOpen, AutoJoin, AutoUpdate;
        public void Save(string path) { File.WriteAllText(path, "saved " + Theme); }
    }

    static class Swallow
    {
        public static readonly List<string> Notes = new List<string>();
        public static void Note(string where, Exception ex) { Notes.Add(where + ": " + ex.Message); }
    }

    static class Failure
    {
        public static string Say(string where, Exception ex, string what) { return ex.Message; }
    }

    static class Discord
    {
        public const string Site = "https://site.invalid";
        public static string Ticket;
        public static bool Linked { get { return Ticket != null; } }
        public static int Code;
        public static string Reply = "";
        public static readonly List<string> Sent = new List<string>();
        public static int PostJson(string url, string json, out string reply)
        {
            Sent.Add(json);
            reply = Reply;
            return Code;
        }
        public static int PostBytes(string url, byte[] data, string contentType, int timeoutMs, out string reply)
        {
            return PostJson(url, Encoding.UTF8.GetString(data), out reply);
        }
    }

    static class Cases
    {
        static readonly List<string> lines = new List<string>();
        static void Case(string name, bool ok) { lines.Add((ok ? "PASS  " : "FAIL  ") + name); }

        const string Ini = "Data\\SKSE\\Plugins\\Thornswood.ini";
        const string Intro = "Data\\Platform\\thornswood-intro.txt";
        const string Groups = "Data\\Platform\\thornswood-favourite-groups.json";

        static string At(string rel) { return Path.Combine(Paths.Game, rel); }
        static string InMenus(string name) { return Path.Combine(At("Data\\MCM\\Settings"), name); }

        static void Put(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, text, new UTF8Encoding(false));
        }

        static void Fresh(string root, string name)
        {
            string dir = Path.Combine(root, name);
            Paths.Game = Path.Combine(dir, "Game");
            Paths.CfgFile = Path.Combine(dir, "config.json");
            Directory.CreateDirectory(Paths.Game);
            OwnGame.Active = true;
            Discord.Ticket = "a-ticket";
            Discord.Code = 200;
            Discord.Reply = "";
            Discord.Sent.Clear();
        }

        /// <summary>Every file in the game folder and its bytes.</summary>
        static Dictionary<string, string> Snap()
        {
            var d = new Dictionary<string, string>();
            foreach (string f in Directory.GetFiles(Paths.Game, "*", SearchOption.AllDirectories))
                d[f] = Convert.ToBase64String(File.ReadAllBytes(f));
            return d;
        }

        static bool Same(Dictionary<string, string> a, Dictionary<string, string> b)
        {
            return a.Count == b.Count && a.All(x => b.ContainsKey(x.Key) && b[x.Key] == x.Value);
        }

        static string Files(params string[] pairs)
        {
            var files = new JsonObject();
            for (int i = 0; i < pairs.Length; i += 2) files[pairs[i]] = pairs[i + 1];
            var o = new JsonObject();
            o["files"] = files;
            return o.ToJsonString();
        }

        static string Threw(Action a)
        {
            try { a(); return null; } catch (Exception ex) { return ex.Message; }
        }

        static void Menus(string root)
        {
            Fresh(root, "menus");
            string[] go = { InMenus("TrueHUD.ini"), InMenus("Precision.ini"), At("Data\\SKSE\\Plugins\\QuickLootIE\\DefaultConfig.json") };
            string[] stay = { InMenus("notes.txt"), At("Data\\MCM\\Config\\TrueHUD\\settings.ini"), At("Data\\SKSE\\Plugins\\QuickLootIE.json"), At(Ini) };
            foreach (string f in go) Put(f, "one person's choice");
            foreach (string f in stay) Put(f, "Thornswood's");
            Dictionary<string, string> before = Snap();

            OwnGame.Active = false;
            string said = ModMenuFiles.TakeOut();
            Case("A in a folder that is not Thornswood's own nothing is deleted", said == null && Same(before, Snap()));

            OwnGame.Active = true;
            said = ModMenuFiles.TakeOut();
            Case("A the two saved mod menu files and QuickLoot's are deleted", go.All(f => !File.Exists(f)));
            foreach (string f in go) before.Remove(f);
            Case("A every other file is as it was", Same(before, Snap()));
            Case("A the line for the log counts three", said != null && said.StartsWith("Took out 3 saved mod menu files,"));
            Case("A with none left it says nothing", ModMenuFiles.TakeOut() == null && Same(before, Snap()));
        }

        static void PutBack(string root)
        {
            Fresh(root, "put");
            Put(At(Ini), "old ini");
            Put(At(Intro), "off");
            Put(At("Data\\Platform\\other.txt"), "not a setting");
            var old = new DateTime(2020, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            File.SetLastWriteTimeUtc(At(Intro), old);
            Dictionary<string, string> want = Snap();
            string ini = "[Keys]\r\nWheel = 47\r\n; caf\u00e9\r\n";
            string groups = "{\"a\":1}";
            Discord.Reply = Files("game/Thornswood.ini", ini, "game/favourite-groups.json", groups,
                                  "game/thornswood-intro.txt", "off", "launcher.json", "{}");
            string said = YourSettings.PutInPlace();
            want[At(Ini)] = Convert.ToBase64String(Encoding.UTF8.GetBytes(ini));
            want[At(Groups)] = Convert.ToBase64String(Encoding.UTF8.GetBytes(groups));
            Dictionary<string, string> now = Snap();
            Case("B the account's copy is written over the game's file, byte for byte", now.TryGetValue(At(Ini), out string iniBytes) && iniBytes == want[At(Ini)]);
            Case("B and made where there was none", now.TryGetValue(At(Groups), out string groupBytes) && groupBytes == want[At(Groups)]);
            Case("B a file that is already the same is not written again", File.GetLastWriteTimeUtc(At(Intro)) == old);
            Case("B no other file is written", Same(want, now));
            Case("B the line for the log counts the two it wrote", said == "Put your settings from your Discord account in place: 2 files.");

            Fresh(root, "omitted");
            Put(At(Groups), "this PC's groups");
            want = Snap();
            Discord.Reply = Files("game/thornswood-intro.txt", "off");
            YourSettings.PutInPlace();
            Case("B a file the account has no copy of stays", Snap().TryGetValue(At(Groups), out groupBytes) && groupBytes == want[At(Groups)]);

            Fresh(root, "unknown");
            want = Snap();
            Discord.Reply = Files("game/unknown.txt", "x");
            YourSettings.PutInPlace();
            Case("B a name the launcher does not know writes nothing", Same(want, Snap()));
        }

        static void PutBackRefusals(string root)
        {
            Fresh(root, "refused");
            Put(At(Ini), "this PC's ini");
            Dictionary<string, string> want = Snap();
            Discord.Ticket = null;
            Case("C with no sign-in it throws and changes nothing", Threw(() => YourSettings.PutInPlace()) != null && Same(want, Snap()));
            Discord.Ticket = "a-ticket";
            Discord.Code = 0;
            Discord.Reply = "";
            Case("C with no answer it throws and changes nothing", Threw(() => YourSettings.PutInPlace()) != null && Same(want, Snap()));
            Discord.Code = 403;
            Discord.Reply = "{\"message\":\"Sign in again.\"}";
            Case("C a refusal is thrown in the site's words and changes nothing", Threw(() => YourSettings.PutInPlace()) == "Sign in again." && Same(want, Snap()));
        }

        static void Back(string root)
        {
            Fresh(root, "back");
            YourSettings.SendBack();
            Case("D with no settings files nothing is sent", Discord.Sent.Count == 0);
            Put(At(Ini), "[Keys]\r\nWheel = 48\r\n");
            Put(At(Intro), "off");
            Put(At(Groups), "{\"a\":1}");
            Put(At("Data\\Platform\\other.txt"), "not a setting");
            Dictionary<string, string> before = Snap();
            Discord.Ticket = null;
            YourSettings.SendBack();
            Case("D with no sign-in nothing is sent", Discord.Sent.Count == 0);
            Discord.Ticket = "a-ticket";
            YourSettings.SendBack();
            JsonNode sent = Discord.Sent.Count == 1 ? JsonNode.Parse(Discord.Sent[0]) : null;
            JsonObject files = sent == null ? null : sent["files"] as JsonObject;
            Case("D the three files that are there are sent, as they are, and no other", files != null && files.Count == 3 &&
                (string)files["game/Thornswood.ini"] == "[Keys]\r\nWheel = 48\r\n" &&
                (string)files["game/thornswood-intro.txt"] == "off" &&
                (string)files["game/favourite-groups.json"] == "{\"a\":1}");
            Case("D as a put, with the sign-in", sent != null && (string)sent["op"] == "put" && (string)sent["ticket"] == "a-ticket");
            Case("D and no file changes", Same(before, Snap()));
            Discord.Code = 413;
            Discord.Reply = "{\"message\":\"Too big.\"}";
            Case("D a refusal is thrown in the site's words", Threw(() => YourSettings.SendBack()) == "Too big.");
        }

        static void Launcher(string root)
        {
            Fresh(root, "launcher");
            var c = new Config { Theme = "frost" };
            Discord.Code = 0;
            string said = YourSettings.TakeLauncher(c, 4000);
            Case("E with no answer config.json is left alone, and the line says why", said != null && !File.Exists(Paths.CfgFile) && c.Theme == "frost");
            Discord.Code = 200;
            Discord.Reply = Files("launcher.json", "{\"Theme\":\"ember\"}");
            said = YourSettings.TakeLauncher(c, 4000);
            Case("E a changed choice is saved to config.json", said != null && File.Exists(Paths.CfgFile) && File.ReadAllText(Paths.CfgFile) == "saved ember");
            File.Delete(Paths.CfgFile);
            said = YourSettings.TakeLauncher(c, 4000);
            Case("E the same choices again save nothing", said == null && !File.Exists(Paths.CfgFile));
        }

        public static string[] Run(string root)
        {
            foreach (Action<string> part in new Action<string>[] { Menus, PutBack, PutBackRefusals, Back, Launcher })
            {
                try { part(root); }
                catch (Exception ex) { Case(part.Method.Name + " ran to its end: " + ex.GetType().Name + ": " + ex.Message, false); }
            }
            Case("nothing was swallowed on the way (" + string.Join("; ", Swallow.Notes) + ")", Swallow.Notes.Count == 0);
            return lines.ToArray();
        }
    }
}
'@

$sources = @($driver) + @($real.Values)
foreach ($id in $good) {
    $b = $breaks[$id]
    $sources += $driver.Replace('namespace Thornswood', 'namespace Settings' + $id)
    foreach ($n in $real.Keys) {
        $text = $real[$n]
        if ($n -eq $b[1]) { $text = $text.Replace($b[2], $b[3]) }
        $sources += $text.Replace('namespace Thornswood', 'namespace Settings' + $id)
    }
}

$asm = $null
try { $asm = Add-LauncherType -Source $sources } catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'the three files build with their stand-ins, the way the project builds them' ($null -ne $asm)
if ($null -eq $asm) { Done }

$any = [Reflection.BindingFlags]'Static, Public, NonPublic'
function Run-Cases([string]$ns, [string]$work) {
    $dir = Join-Path $work $ns
    [void][IO.Directory]::CreateDirectory($dir)
    $asm.GetType($ns + '.Cases', $true).GetMethod('Run', $any).Invoke($null, [object[]]@([string]$dir))
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9963-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($work)
try {
    $lines = @(Run-Cases 'Thornswood' $work)
    Yes 'the cases ran' ($lines.Count -gt 0)
    foreach ($l in $lines) { Yes $l.Substring(6) ($l.StartsWith('PASS')) }

    Write-Host ''
    Write-Host 'each copy with one thing broken fails'
    foreach ($id in $good) {
        $f = @(Run-Cases ('Settings' + $id) $work | Where-Object { $_.StartsWith('FAIL') } | ForEach-Object { $_.Substring(6) })
        $case = $mustFail[$id]
        $caught = $f -ccontains $case
        $detail = if ($caught) { $case } else { "expected '$case'; saw: " + ($f -join '; ') }
        Yes ('  ' + $breaks[$id][0] + ': ' + $detail) $caught
    }
}
finally { Remove-Item -LiteralPath $work -Recurse -Force }
Done
