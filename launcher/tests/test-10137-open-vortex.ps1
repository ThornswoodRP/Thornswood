<#
  test-10137-open-vortex.ps1

      pwsh -NoProfile -File .\launcher\tests\test-10137-open-vortex.ps1

  Who puts a Scan and Fix problem right, and the button its row gets (#10137).

  WHAT HAPPENED. 23 Dec 2026, Dev 1.3.274: the servers loaded
  ccBGSSSE001-Fish.esm, which that release's plugin list did not name
  (#10133). Scan said Fix or Vortex would put it right, though Fix adds only
  our own plugins to the list and the file is Skyrim's own, which Vortex never
  has. And a problem that is put right in Vortex had no button that opens
  Vortex: since the rows got a button each (#9428, build-1.3.245) one showed
  only for a missing mod Fix never could restore, picked by looking for the
  word Vortex in the text.

  WHAT IT CHECKS, on a scratch install, a stand-in for the server's manifest
  and the whole launcher:
    1. The server names a plugin the release's list lacks and that is not
       ours, one of Skyrim's own or another author's: Fix does not offer
       itself, nothing sends the person to Vortex, the line names the plugin
       and the update, and the channel is asked for a newer release.
    2. An order that is only shuffled is still Fix's.
    3. Thornswood-Last.esp stopped by Fish.esm is Steam's or the release's to
       put right; stopped by a mod's plugin it is Vortex's; and so on for each
       kind of file its recipe reads.
    4. A missing mod, another author's wrong copy and a wrong light flag get
       Open Vortex; ours gets Fix; one Fix tried and could not put right gets
       Open Vortex when Vortex is where it is put right.
    5. The Mods and Mod list rows on Play offer the same as Scan and Fix.
    6. After a session (#10156): the game starts, loads the plugins its own
       Skyrim.ccc names whatever the list says, and writes plugins.txt again
       without them. On Dev 1.3.277 the scan after every session called
       ccBGSSSE001-Fish.esm turned off and held Play. A list the game wrote
       has no problem, with the server answering or not; any other plugin the
       game dropped, and an order it changed, are still said.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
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

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace Thornswood
{
    static class OpenVortexTest
    {
        const string Fish = "ccBGSSSE001-Fish.esm";
        const BindingFlags Any = BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
        static void Yes(string what, bool ok) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); }

        // ---- the server's manifest, on this machine
        static byte[] manifest = new byte[0];
        static int Serve()
        {
            var l = new TcpListener(IPAddress.Loopback, 0);
            l.Start();
            var t = new Thread(delegate ()
            {
                while (true)
                {
                    using (TcpClient c = l.AcceptTcpClient())
                    using (NetworkStream s = c.GetStream())
                    {
                        var head = new StringBuilder();
                        int b;
                        while (!head.ToString().EndsWith("\r\n\r\n") && (b = s.ReadByte()) >= 0) head.Append((char)b);
                        byte[] h = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: " + manifest.Length + "\r\nConnection: close\r\n\r\n");
                        s.Write(h, 0, h.Length);
                        s.Write(manifest, 0, manifest.Length);
                    }
                }
            });
            t.IsBackground = true;
            t.Start();
            return ((IPEndPoint)l.LocalEndpoint).Port;
        }

        static byte[] PluginBytes(string name, bool light)
        {
            var b = new byte[64];
            Encoding.ASCII.GetBytes("TES4").CopyTo(b, 0);
            BitConverter.GetBytes((uint)(b.Length - 24)).CopyTo(b, 4);
            BitConverter.GetBytes(light ? 0x200u : 0u).CopyTo(b, 8);
            Encoding.ASCII.GetBytes(name.Length > 32 ? name.Substring(0, 32) : name).CopyTo(b, 24);
            return b;
        }

        static int Crc(byte[] data)
        {
            uint crc = 0xFFFFFFFFu;
            foreach (byte x in data) { crc ^= x; for (int k = 0; k < 8; k++) crc = (crc & 1) != 0 ? 0xEDB88320u ^ (crc >> 1) : crc >> 1; }
            return (int)(crc ^ 0xFFFFFFFFu);
        }

        static readonly string[] Masters = { "Skyrim.esm", "Update.esm", "Dawnguard.esm", "HearthFires.esm", "Dragonborn.esm" };
        static int port, installs;
        static string work, data;
        static Config cfg;

        /// <summary>
        /// An install with a folder of its own. list: the release's and the
        /// game's plugin list. here: what is in Data besides the masters.
        /// full and light: the server's plugins after the masters.
        /// </summary>
        static List<Issue> Scan(string[] list, string[] here, string[] full, string[] light)
        {
            string root = Path.Combine(work, "i" + installs++);
            Paths.Root = root;
            Paths.Game = Path.Combine(root, "Game");
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Paths.MyGames = Path.Combine(Paths.ProfileDir, "MyGames");
            Paths.LocalAD = Path.Combine(Paths.ProfileDir, "LocalAppData");
            Paths.Golden = Path.Combine(Paths.ProfileDir, "Default");
            Paths.Personal = Path.Combine(root, "Your Mods");
            Paths.Isolated = Path.Combine(Paths.ProfileDir, "Isolated");
            Paths.LogFile = Path.Combine(Paths.ProfileDir, "launcher.log");
            Paths.SteamCopy = Path.Combine(root, "Steam");
            Paths.Collection = false;
            Paths.OwnFirst = false;
            Paths.Live = Paths.LocalAD;
            data = Path.Combine(Paths.Game, "Data");
            foreach (string d in new[] { data, Paths.Golden, Paths.LocalAD }) Directory.CreateDirectory(d);
            string text = "*" + string.Join("\n*", list) + "\n";
            File.WriteAllText(Path.Combine(Paths.Golden, "plugins.txt"), text);
            File.WriteAllText(Path.Combine(Paths.LocalAD, "plugins.txt"), text);
            File.WriteAllText(Path.Combine(Paths.Game, "Skyrim.ccc"), Fish + "\n");
            foreach (string m in Masters) File.WriteAllBytes(Path.Combine(data, m), PluginBytes(m, false));
            foreach (string p in here) File.WriteAllBytes(Path.Combine(data, p), PluginBytes(p, Array.IndexOf(light, p) >= 0));
            var mods = new List<string>(Masters);
            mods.AddRange(full);
            var all = new List<string>(mods);
            all.AddRange(light);
            manifest = Encoding.UTF8.GetBytes("{\"versionMajor\":1,\"mods\":[" + Entries(mods, false) + "],\"light\":[" + Entries(light, true) +
                "],\"loadOrder\":[\"" + string.Join("\",\"", all) + "\"],\"served\":[\"Thornswood-Content.esp\",\"Thornswood-Last.esp\"]}");
            cfg = new Config { ServerAddress = "127.0.0.1", ServerPort = (port - 1).ToString(), VortexGame = "" };
            return Again();
        }

        static string Entries(IEnumerable<string> names, bool light)
        {
            var l = new List<string>();
            foreach (string n in names)
            {
                byte[] b = PluginBytes(n, light);
                l.Add("{\"filename\":\"" + n + "\",\"size\":" + b.Length + ",\"crc32\":" + Crc(b) + "}");
            }
            return string.Join(",", l);
        }

        /// <summary>Another build of a plugin in Data: its size already tells the two apart.</summary>
        static void Longer(string name)
        {
            var b = new List<byte>(PluginBytes(name, false));
            b.AddRange(new byte[8]);
            File.WriteAllBytes(Path.Combine(data, name), b.ToArray());
        }

        static List<Issue> Again()
        {
            // The manifest is kept for a minute; each case is another server.
            typeof(Verify).GetField("manifestCache", Any).SetValue(null, null);
            List<Issue> l = Verify.Run(cfg);
            foreach (Issue i in l) Console.WriteLine("      found: [" + i.Kind + "] " + i.Text);
            return l;
        }

        static readonly string[] None = new string[0];

        /// <summary>A recipe whose one step reads a record of this plugin, held to a copy nobody has.</summary>
        static void Recipe(string source)
        {
            var r = new List<byte>(Encoding.ASCII.GetBytes("TSLR"));
            r.Add(1);
            r.AddRange(new byte[4 + 32]);
            r.Add(1);
            r.Add(0);
            r.Add((byte)source.Length);
            r.AddRange(Encoding.ASCII.GetBytes(source));
            r.Add(9);
            r.AddRange(new byte[32]);
            r.AddRange(new byte[] { 1, 0, 0 });
            File.WriteAllBytes(Path.Combine(data, "Thornswood-Last.recipe"), r.ToArray());
        }

        static object Shell_(string method, params object[] args) { return typeof(Shell).GetMethod(method, Any).Invoke(null, args); }
        static string Button(Issue i) { return (string)Shell_("IssueAction", i); }
        static string Row(string name) { return (string)Shell_("CheckAction", new Check(name, false, "")); }
        static bool ToVortex(Issue i) { return i.InVortex || i.Text.IndexOf("in Vortex", StringComparison.OrdinalIgnoreCase) >= 0 || i.WhatWill.IndexOf("in Vortex", StringComparison.OrdinalIgnoreCase) >= 0; }
        static Issue Only(List<Issue> l) { return l.Count == 1 ? l[0] : null; }

        static int Main(string[] args)
        {
            work = args[0];
            port = Serve();

            // 1. A plugin the server runs and this release's list does not name.
            List<Issue> l = Scan(new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { Fish, "TsOne.esp" }, None);
            Issue i = Only(l);
            Yes("the server names Skyrim's own fishing plugin and the release's list does not: one problem, which holds Play", i != null && i.Blocking);
            Yes("  Fix does not say it can put that right, because it cannot", i != null && !i.Fixable);
            Yes("  and nothing sends the person to Vortex for it", i != null && !ToVortex(i) && Button(i) == "What to do");
            Yes("  it names the plugin the list lacks, and the update", i != null && i.WhatWill.Contains("does not name " + Fish) && i.WhatWill.Contains("take the update when one is waiting"));
            Yes("  and GitHub is asked for a newer release at once", Verify.ServerAheadOfRelease(l, delegate(string p) { return null; }) == Fish);
            Yes("  the Mod list row on Play says the same", Row("Mod list") == "What to do");

            i = Only(Scan(new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { "Hair.esp" }));
            Yes("another author's light plugin the list lacks: the same, and it is named", i != null && !i.Fixable && !ToVortex(i) && i.WhatWill.Contains("does not name Hair.esp"));

            // 2. Only shuffled.
            i = Only(Scan(new[] { "TsTwo.esp", "TsOne.esp" }, new[] { "TsOne.esp", "TsTwo.esp" }, new[] { "TsOne.esp", "TsTwo.esp" }, None));
            Yes("an order that is only shuffled is Fix's", i != null && i.Fixable && Button(i) == "Fix" && i.Ahead == null);
            i = Only(Scan(new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { "TsOne.esp", "Thornswood-Content.esp" }, None));
            Yes("and so is a plugin of ours the list lacks", i != null && i.Fixable && Button(i) == "Fix" && i.Ahead == null);

            // 3. What stops the plugin made here.
            Scan(new[] { "TsOne.esp", "Thornswood-Last.esp" }, new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { "Thornswood-Last.esp" });
            Recipe(Fish);
            i = Only(Again());
            Yes("Thornswood-Last.esp stopped by " + Fish + ", which the list does not name: the update's, not Vortex's", i != null && i.Kind == IssueKind.MadeFromGame &&
                i.Problem.Contains(Fish + " is not on this machine") && !i.Fixable && !ToVortex(i) && i.WhatWill.Contains("take the update"));
            Recipe("TsOne.esp");
            i = Only(Again());
            Yes("stopped by another copy of a mod's plugin: Vortex's, with the button", i != null && i.Problem.Contains("TsOne.esp is not the copy") && i.InVortex && Button(i) == "Open Vortex");
            File.WriteAllText(Path.Combine(Paths.Golden, "plugins.txt"), "*" + Fish + "\n");
            Verify.LastNeed need = Verify.LastNeeds(new LastPlugin.CannotMake("x", false, Fish));
            Yes("stopped by " + Fish + ", which the list names and Steam does not have: verify the game files in Steam", need.WhatWill == OwnGame.VerifyInSteam && !need.InVortex && need.FixDoes == null);
            need = Verify.LastNeeds(new LastPlugin.CannotMake("x", true, "skyrim_english.strings"));
            Yes("stopped by the game's language: Steam's", need.WhatWill.Contains("pick English") && !need.InVortex);
            foreach (string own in new[] { "Skyrim.esm", "Dragonborn.esm", "skyrim_english.strings" })
            {
                need = Verify.LastNeeds(new LastPlugin.CannotMake("x", false, own));
                Yes("stopped by another build's " + own + ": the Downgrade", need.WhatWill.Contains("the Downgrade") && !need.InVortex);
            }
            foreach (string ours in new[] { null, "Thornswood-Content.esp" })
            {
                need = Verify.LastNeeds(new LastPlugin.CannotMake("x", false, ours));
                Yes("stopped by " + (ours ?? "the recipe itself") + ": the release's", need.WhatWill.Contains("not from Vortex") && !need.InVortex);
            }
            need = Verify.LastNeeds(new IOException("held"));
            Yes("stopped by a file another program holds: Fix's, once it is closed", need.FixDoes != null && !need.InVortex);

            // 4. The button.
            i = Only(Scan(new[] { "TsOne.esp", "TsTwo.esp" }, new[] { "TsOne.esp" }, new[] { "TsOne.esp", "TsTwo.esp" }, None));
            Yes("a missing mod Vortex has to deploy gets Open Vortex", i != null && i.FileMissing && Button(i) == "Open Vortex");
            Yes("  and so do the Mods and the Mod list rows on Play", Row("Mods") == "Open Vortex" && Row("Mod list") == "Open Vortex");

            Scan(new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { "TsOne.esp" }, None);
            Longer("TsOne.esp");
            i = Only(Again());
            Yes("another author's wrong copy gets Open Vortex", i != null && !i.Served && Button(i) == "Open Vortex");
            Yes("  and so does the Mod list row on Play", Row("Mod list") == "Open Vortex");

            Scan(new[] { "TsOne.esp", "TsHat.esp" }, new[] { "TsOne.esp", "TsHat.esp" }, new[] { "TsOne.esp" }, new[] { "TsHat.esp" });
            File.WriteAllBytes(Path.Combine(data, "TsHat.esp"), PluginBytes("TsHat.esp", false));
            l = Again();
            i = l.Count > 0 ? l[0] : null;
            Yes("a wrong light flag gets Open Vortex", i != null && i.Text.Contains("not flagged light") && Button(i) == "Open Vortex");

            Scan(new[] { "Thornswood-Content.esp" }, new[] { "Thornswood-Content.esp" }, new[] { "Thornswood-Content.esp" }, None);
            Longer("Thornswood-Content.esp");
            i = Only(Again());
            Yes("ours gets Fix", i != null && i.Served && Button(i) == "Fix" && Row("Mod list") == "Fix");

            var tried = (HashSet<string>)typeof(Shell).GetField("triedByFix", Any).GetValue(null);
            Issue back = Issue.Of(IssueKind.Lost, "Lost.", "Fix puts it back.", "In Vortex, press Deploy Mods, then press Scan.", true, true);
            Issue closed = Issue.Of(IssueKind.BuildFiles, "Held.", "Fix puts it back.", "Close Skyrim and Vortex.", true);
            Yes("what Fix can do is Fix's first", Button(back) == "Fix" && Button(closed) == "Fix");
            foreach (Issue t in new[] { back, closed }) tried.Add((string)Shell_("FixKey", t));
            Yes("once Fix tried and could not, Vortex's gets Open Vortex", Button(back) == "Open Vortex");
            Yes("  and one that only mentions Vortex does not", Button(closed) == "What to do");

            // 5. A file of Skyrim's own missing on Play.
            i = Only(Scan(new[] { Fish, "TsOne.esp" }, new[] { "TsOne.esp" }, new[] { Fish, "TsOne.esp" }, None));
            Yes("Skyrim's own file missing never offers the collection, on Scan or on Play", i != null && i.FileMissing && !ToVortex(i) &&
                Button(i) == "What to do" && Row("Mods") == "What to do" && Row("Mod list") == "What to do");
            // 6. The list as the game writes it when it starts.
            var three = new[] { Fish, "TsOne.esp", "TsTwo.esp" };
            l = Scan(three, three, three, None);
            Yes("before Play, with Skyrim's own plugin on the list: nothing is wrong", l.Count == 0);
            string live = Path.Combine(Paths.LocalAD, "plugins.txt");
            const string Own = "# This file is used by Skyrim to keep track of your downloaded content.\r\n# Please do not modify this file.\r\n";
            File.WriteAllText(live, Own + "*TsOne.esp\r\n*TsTwo.esp\r\n");
            l = Again();
            Yes("after a session, on the list the game wrote without it: nothing is wrong", l.Count == 0);
            File.WriteAllText(live, Own + "*TsOne.esp\r\n");
            i = Only(Again());
            Yes("  a mod's plugin the game dropped is still turned off, and Fix's", i != null && i.Problem == "TsTwo.esp is turned off." && i.Blocking && Button(i) == "Fix");
            File.WriteAllText(live, Own + "*TsTwo.esp\r\n*TsOne.esp\r\n");
            i = Only(Again());
            Yes("  and an order the game changed is still said", i != null && i.Problem.Contains("not the server's from position 6"));

            byte[] answer = manifest;
            manifest = Encoding.UTF8.GetBytes("no manifest");
            File.WriteAllText(live, Own + "*TsOne.esp\r\n*TsTwo.esp\r\n");
            Yes("with a server that does not answer, the list the game wrote has no problem either", Again().Count == 0);
            File.WriteAllText(live, Own + "*TsTwo.esp\r\n*TsOne.esp\r\n");
            i = Only(Again());
            Yes("  and an order it changed is held to this build's list", i != null && i.Problem.Contains("does not match this build's from TsOne.esp"));
            manifest = answer;

            File.WriteAllText(live, Own + "*TsOne.esp\r\n*TsTwo.esp\r\n");
            File.WriteAllText(Path.Combine(Paths.Game, "Skyrim.ccc"), "");
            i = Only(Again());
            Yes("with a Skyrim.ccc that does not name it, the game does not load it, and it is turned off", i != null && i.Problem == Fish + " is turned off.");

            Verify.LastIssues = new List<Issue>();
            Yes("a Mods row about the collection's revision still opens the collection", Row("Mods") == "Open collection");
            return 0;
        }
    }
}
'@

$work = Join-Path $Scratch ('thornswood-10137-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    try { $exe = Build-LauncherCode -Launcher -Exe -Main 'Thornswood.OpenVortexTest' -Source $driver }
    catch { Yes ('the driver compiles with the launcher: ' + $_.Exception.Message) $false; Done }
    Yes 'the driver compiles with the launcher' $true
    $out = Invoke-LauncherExe $exe $work 2>&1
    $rc = $LASTEXITCODE
    foreach ($line in $out) {
        $s = [string]$line
        if ($s.StartsWith('PASS  ')) { $script:pass++; Write-Host $s }
        elseif ($s.StartsWith('FAIL  ')) { $script:fail++; Write-Host $s }
        else { Write-Host "      $s" }
    }
    Yes 'the driver ran to its end' ($rc -eq 0)
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
