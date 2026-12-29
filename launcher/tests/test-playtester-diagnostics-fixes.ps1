<#
  test-playtester-diagnostics-fixes.ps1

  End-to-end harness for launcher failure modes:
    1. Missing Thornswood Client Runtime distribution files (libcef.dll,
       libnode.dll, chrome_elf.dll, etc.) under Data\Platform\Distribution
       when SkyrimPlatform is installed: Checks.MissingDistribution, the
       Multiplayer row in Checks.All, Upkeep.Look (pressed=false) blocking
       with Fixable=false when absent from staging and Fixable=true when
       available in staging, and Upkeep.FixOnDisk restore.
    2. Vortex mod reinstall preserving exact file size, preserved archive
       timestamp, and identical source|time entry in vortex.deployment.json:
       OwnGame.Refresh replaces the stale hard link from staging, Verify.Fix
       syncs changed non-served plugins in-place even before a redeploy and
       rebuilds Thornswood-Last.esp, while OwnGame.MarkFetched keeps a
       locally-fetched served plugin across unrelated Vortex deploys.
    3. Local recipe plugin (Thornswood-Last.esp) diagnostics when a source
       plugin mismatches: NotMadeYet is Fixable=false naming the stopping
       plugin, order mismatch does not claim "fetches and adds" or trigger
       NotInRelease / ServerAheadOfRelease, and ServerAheadOfRelease never
       produces "a a plugin".
    4. Locked Vortex state.v2\MANIFEST-* handling: Checks.CollectionRevision
       returns 0 with Checks.CollectionStateLocked=true under an exclusive
       sharing lock and clears it once unlocked; Shell and ShellCollection say
       what Vortex had when it opened and that the launcher reads it again
       when Vortex closes (29 Nov: no download offered); ShellVortexWatch
       polls VortexRunning().
    5. A leftover legacy folder supplies a revision only when the Vortex
       database is absent.

  Builds the full launcher with a driver on .NET 10 SDK (Launcher-Csc.ps1)
  inside a temporary directory and cleans it up afterwards.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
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

function Src([string]$p) { [IO.File]::ReadAllText($p) -replace "`r`n", "`n" }
$App = [IO.Path]::Combine($Repo, 'launcher', 'app')
$shellSrc = Src (Join-Path $App 'Shell.cs')
$collSrc = Src (Join-Path $App 'ShellCollection.cs')
$watchSrc = Src (Join-Path $App 'ShellVortexWatch.cs')
$playSrc = Src (Join-Path $App 'ShellPlay.cs')
$charsSrc = Src (Join-Path $App 'ShellChars.cs')
$updSrc = Src (Join-Path $App 'ShellUpdate.cs')

Yes 'Shell.cs explains when Vortex holds state.v2 open and that it is read again once Vortex closes' (
    $shellSrc.Contains('? VortexOpenNote(collectionRevision)') -and $shellSrc.Contains('the launcher reads it again the moment Vortex closes'))
Yes 'ShellCollection.cs explains when Vortex holds state.v2 open the same way' (
    $collSrc.Contains('Checks.CollectionStateLocked') -and $collSrc.Contains('VortexOpenNote(have)'))
Yes 'ShellVortexWatch.cs checks VortexRunning in VortexOnDisk without touching the database' (
    $watchSrc.Contains('Checks.VortexRunning()'))
Yes 'ShellPlay.cs checks Checks.MissingDistribution before launching Skyrim' (
    $playSrc.Contains('Checks.MissingDistribution(Paths.Game)'))
Yes 'ShellChars.cs clears a running/stuck game before Chars.Prepare instead of skipping Prepare' (
    $charsSrc.IndexOf('if (!await ClearStuckGame(true)) return;') -gt $charsSrc.IndexOf('if (Checks.GameRunning())') -and
    $charsSrc.IndexOf('if (!await ClearStuckGame(true)) return;') -lt $charsSrc.IndexOf('Chars.Prepare(cfg)'))
Yes 'ShellUpdate.AskForServersRelease does not produce double indefinite articles' (
    $updSrc.Contains('Log("The server runs a " + plugin'))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$T = Join-Path $Scratch ('playtester-fixes-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $T

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Thornswood
{
    static class PlaytesterFixesTest
    {
        static int pass, fail;
        static void Yes(string what, bool cond)
        {
            Console.WriteLine((cond ? "PASS  " : "FAIL  ") + what);
            if (cond) pass++; else fail++;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct Info
        {
            public uint Attributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME C, A, W;
            public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
        }
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle h, out Info info);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CreateHardLink(string newName, string existing, IntPtr security);

        static string Id(string path)
        {
            if (!File.Exists(path)) return "missing:" + path;
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                Info i;
                if (!GetFileInformationByHandle(fs.SafeFileHandle, out i)) return "err";
                return i.Volume + ":" + i.IndexHigh + ":" + i.IndexLow;
            }
        }

        static string T;
        static TcpListener listener;
        static readonly object servedLock = new object();
        static readonly Dictionary<string, byte[]> served = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);

        // The stand-in site holds its port from the moment the system gives it
        // (#9106): a port taken, let go and taken again could be somebody
        // else's in between.
        static int StartServer()
        {
            listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            var thread = new System.Threading.Thread(delegate()
            {
                while (true)
                {
                    TcpClient c;
                    try { c = listener.AcceptTcpClient(); }
                    catch { break; }
                    using (c)
                    {
                        try
                        {
                            c.ReceiveTimeout = 15000;
                            NetworkStream ns = c.GetStream();
                            // The request line, then its headers up to the blank line.
                            var r = new StreamReader(ns, Encoding.ASCII, false, 1024, true);
                            string first = r.ReadLine() ?? "";
                            string line;
                            while (!string.IsNullOrEmpty(line = r.ReadLine())) { }
                            string[] parts = first.Split(' ');
                            string target = parts.Length > 1 ? parts[1] : "";
                            byte[] body = null;
                            lock (servedLock) served.TryGetValue(target, out body);
                            string head = body == null
                                ? "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                                : "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + body.Length + "\r\nConnection: close\r\n\r\n";
                            byte[] h = Encoding.ASCII.GetBytes(head);
                            ns.Write(h, 0, h.Length);
                            if (body != null) ns.Write(body, 0, body.Length);
                            ns.Flush();
                        }
                        catch (Exception e) { Console.WriteLine("      stand-in: " + e.Message); }
                    }
                }
            });
            thread.IsBackground = true;
            thread.Start();
            return port;
        }

        static void Put(string path, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, text, new UTF8Encoding(false));
        }

        static void PutBytes(string path, byte[] bytes)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllBytes(path, bytes);
        }

        static byte[] PluginBytes(bool light, string mark)
        {
            // Valid 24-byte TES4 header (dataSize=8) + 8-byte data = 32 bytes
            var b = new List<byte>(Encoding.ASCII.GetBytes("TES4"));
            b.AddRange(BitConverter.GetBytes((uint)8));
            b.AddRange(BitConverter.GetBytes(light ? (uint)0x200 : 0u));
            b.AddRange(new byte[12]);
            b.AddRange(Encoding.ASCII.GetBytes(mark.PadRight(8, '.').Substring(0, 8)));
            return b.ToArray();
        }

        static uint[] crcTable;
        static int Crc(byte[] data)
        {
            if (crcTable == null)
            {
                crcTable = new uint[256];
                for (uint i = 0; i < 256; i++) { uint c = i; for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1; crcTable[i] = c; }
            }
            uint crc = 0xFFFFFFFFu;
            foreach (byte x in data) crc = crcTable[(crc ^ x) & 0xFF] ^ (crc >> 8);
            return (int)(crc ^ 0xFFFFFFFFu);
        }

        static byte[] Sha(byte[] b)
        {
            using (var s = SHA256.Create()) return s.ComputeHash(b);
        }

        static string Entry(string name, byte[] b)
        {
            return "{\"filename\":\"" + name + "\",\"size\":" + b.Length + ",\"crc32\":" + Crc(b) + "}";
        }

        static void WriteVarint(Stream s, long v)
        {
            ulong u = (ulong)v;
            while (u >= 0x80) { s.WriteByte((byte)((u & 0x7f) | 0x80)); u >>= 7; }
            s.WriteByte((byte)u);
        }

        static byte[] BuildRecipe(string sourcePluginName, byte[] sourcePluginBytes, byte[] outLastBytes)
        {
            var ms = new MemoryStream();
            ms.Write(Encoding.ASCII.GetBytes("TSLR"), 0, 4);
            ms.WriteByte(1);
            ms.Write(BitConverter.GetBytes((uint)outLastBytes.Length), 0, 4);
            byte[] outSha = Sha(outLastBytes);
            ms.Write(outSha, 0, 32);
            WriteVarint(ms, 1);
            ms.WriteByte(0); // PluginSource
            byte[] nm = Encoding.UTF8.GetBytes(sourcePluginName);
            WriteVarint(ms, nm.Length);
            ms.Write(nm, 0, nm.Length);
            WriteVarint(ms, sourcePluginBytes.Length);
            byte[] srcSha = Sha(sourcePluginBytes);
            ms.Write(srcSha, 0, 32);
            // Step 1: Rec(source 0, offset 0) to hold sourcePluginBytes to size+sha256
            ms.WriteByte(1); WriteVarint(ms, 0); WriteVarint(ms, 0);
            // Step 2: Lit(outLastBytes)
            ms.WriteByte(0); WriteVarint(ms, outLastBytes.Length); ms.Write(outLastBytes, 0, outLastBytes.Length);
            return ms.ToArray();
        }

        static Config InitScene(string name, int port, out string steam, out string staging, out string game)
        {
            string dir = Path.Combine(T, name);
            string ts = Path.Combine(dir, "Thornswood");
            steam = Path.Combine(dir, "steam\\steamapps\\common\\Skyrim Special Edition");
            staging = Path.Combine(dir, "vortex\\mods");
            string steamRoot = Path.Combine(dir, "steam");
            Put(Path.Combine(steamRoot, "config\\libraryfolders.vdf"),
                "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"" + steamRoot.Replace("\\", "\\\\") + "\"\n\t}\n}\n");
            Steam.RootForTest = steamRoot;

            Paths.Root = ts;
            Paths.LauncherDir = Path.Combine(ts, "Launcher");
            Paths.ProfileDir = Path.Combine(ts, "Profile");
            Paths.MyGames = Path.Combine(Paths.ProfileDir, "MyGames");
            Paths.LocalAD = Path.Combine(Paths.ProfileDir, "LocalAppData");
            Paths.Golden = Path.Combine(Paths.ProfileDir, "Default");
            Paths.Personal = Path.Combine(ts, "Your Mods");
            Paths.Isolated = Path.Combine(Paths.ProfileDir, "Isolated");
            Paths.Replaced = Path.Combine(Paths.ProfileDir, "Replaced");
            Paths.StateFile = Path.Combine(Paths.ProfileDir, "swap.json");
            Paths.PlayedFile = Path.Combine(Paths.ProfileDir, "played.flag");
            Paths.PacksDir = Path.Combine(Paths.ProfileDir, "Packs");
            Paths.LogFile = Path.Combine(Paths.ProfileDir, "launcher.log");
            Paths.CfgFile = Path.Combine(ts, "config.json");
            Paths.WinMyGames = Path.Combine(dir, "windows\\My Games\\Skyrim Special Edition");
            Paths.WinLocalAD = Path.Combine(dir, "windows\\LocalAppData\\Skyrim Special Edition");
            Paths.SteamCopy = steam;
            Paths.Collection = false;
            Paths.OwnFirst = false;
            game = Path.Combine(ts, "Game");
            Paths.Game = game;
            Paths.Live = Paths.LocalAD;
            Paths.LiveMyGames = Paths.MyGames;
            Directory.CreateDirectory(Paths.ProfileDir);
            Directory.CreateDirectory(game);

            var cfg = new Config();
            cfg.ServerAddress = port > 0 ? "127.0.0.1" : "";
            cfg.ServerPort = port > 0 ? (port - 1).ToString() : "7777";
            cfg.ExpectedExeBytes = 4096;
            cfg.NewerExeBytes = 5000;
            cfg.VortexGame = steam;

            PutBytes(Path.Combine(steam, "SkyrimSE.exe"), new byte[4096]);
            PutBytes(Path.Combine(game, "SkyrimSE.exe"), new byte[4096]);
            Put(Path.Combine(game, "skse64_loader.exe"), "LOADER");
            Put(Path.Combine(game, "skse64_1_6_1170.dll"), "SKSE");
            byte[] masterBytes = PluginBytes(false, "MASTER");
            foreach (string m in LoadOrder.Masters)
            {
                PutBytes(Path.Combine(steam, "Data\\" + m), masterBytes);
                PutBytes(Path.Combine(game, "Data\\" + m), masterBytes);
            }
            return cfg;
        }

        static void WriteDeploy(string steam, string staging, List<string[]> files, DateTime stamp)
        {
            var sb = new StringBuilder();
            sb.Append("{\n  \"instance\": \"t\",\n  \"version\": 1,\n  \"deploymentMethod\": \"hardlink_activator\",\n  \"gameId\": \"skyrimse\",\n");
            sb.Append("  \"stagingPath\": \"" + staging.Replace("\\", "\\\\") + "\",\n");
            sb.Append("  \"targetPath\": \"" + Path.Combine(steam, "Data").Replace("\\", "\\\\") + "\",\n  \"files\": [\n");
            for (int i = 0; i < files.Count; i++)
            {
                string relUnderData = files[i][0];
                string mod = files[i][1];
                string time = files[i][2];
                string staged = Path.Combine(staging, mod + "\\" + relUnderData);
                string deployedAt = Path.Combine(steam, "Data\\" + relUnderData);
                if (!File.Exists(deployedAt))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(deployedAt));
                    CreateHardLink(deployedAt, staged, IntPtr.Zero);
                }
                sb.Append("    { \"relPath\": \"" + relUnderData.Replace("\\", "\\\\") + "\", \"source\": \"" + mod + "\", \"target\": \"\", \"time\": " + time + " }" + (i + 1 < files.Count ? "," : "") + "\n");
            }
            sb.Append("  ]\n}\n");
            string rec = Path.Combine(steam, "Data\\vortex.deployment.json");
            Put(rec, sb.ToString());
            File.SetLastWriteTimeUtc(rec, stamp);
        }

        static Issue FindKind(List<Issue> l, string kind)
        {
            if (l == null) return null;
            foreach (Issue i in l) if (i.Kind == kind) return i;
            return null;
        }

        // ---- Scenario 1: Missing Thornswood Client Runtime distribution files ----
        static void TestMissingDistribution()
        {
            string steam, staging, game;
            Config cfg = InitScene("dist", 0, out steam, out staging, out game);
            Put(Path.Combine(game, "Data\\SKSE\\Plugins\\MpClientPlugin.dll"), "MP");
            Put(Path.Combine(game, "Data\\SKSE\\Plugins\\SkyrimPlatform.dll"), "SP");
            Put(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\SkyrimPlatformImpl.dll"), "IMPL");
            Put(Path.Combine(Paths.Golden, "plugins.txt"), "*Skyrim.esm\r\n");
            Put(Path.Combine(Paths.LocalAD, "plugins.txt"), "*Skyrim.esm\r\n");

            var stagedList = new List<string[]>();
            foreach (string rel in Checks.DistributionFiles)
            {
                string underData = rel.Substring("Data\\".Length);
                Put(Path.Combine(staging, "ThornswoodClientRuntime\\" + underData), "RUNTIME-" + Path.GetFileName(rel));
                Put(Path.Combine(game, rel), "RUNTIME-" + Path.GetFileName(rel));
                stagedList.Add(new[] { underData, "ThornswoodClientRuntime", "100" });
            }
            WriteDeploy(steam, staging, stagedList, DateTime.UtcNow.AddMinutes(-5));

            Yes("1a. Checks.MissingDistribution is empty when all files are present", Checks.MissingDistribution(game).Count == 0);
            List<Check> rowsOk = Checks.All(cfg);
            Check mpOk = null;
            foreach (Check c in rowsOk) if (c.Name == "Multiplayer") mpOk = c;
            Yes("1b. Multiplayer row is green when distribution files exist", mpOk != null && mpOk.Ok);
            Yes("1c. Upkeep.Look finds no ClientDeps issue when distribution files exist", FindKind(Upkeep.Look(cfg, false), IssueKind.ClientDeps) == null);

            // Simulate disabling/removing Thornswood Client Runtime in Vortex (removed from game AND staging)
            File.Delete(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\libcef.dll"));
            File.Delete(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\libnode.dll"));
            File.Delete(Path.Combine(staging, "ThornswoodClientRuntime\\Platform\\Distribution\\RuntimeDependencies\\libcef.dll"));
            File.Delete(Path.Combine(staging, "ThornswoodClientRuntime\\Platform\\Distribution\\RuntimeDependencies\\libnode.dll"));

            List<string> missing = Checks.MissingDistribution(game);
            Yes("1d. Checks.MissingDistribution spots missing libcef.dll and libnode.dll",
                missing.Count == 2 && missing[0].EndsWith("libcef.dll") && missing[1].EndsWith("libnode.dll"));
            Check mpBad = null;
            foreach (Check c in Checks.All(cfg)) if (c.Name == "Multiplayer") mpBad = c;
            Yes("1e. Multiplayer row turns red with Client runtime dependencies missing",
                mpBad != null && !mpBad.Ok && mpBad.Problem == "Client runtime dependencies missing");
            Issue depNoStage = FindKind(Upkeep.Look(cfg, false), IssueKind.ClientDeps);
            Yes("1f. Upkeep.Look(pressed=false) emits blocking Fixable=false ClientDeps issue when not in staging",
                depNoStage != null && depNoStage.Blocking && !depNoStage.Fixable && depNoStage.WhatWill.IndexOf("Thornswood Client Runtime", StringComparison.Ordinal) >= 0);

            // Now simulate Vortex staging having them back while Thornswood\Game is still missing them
            Put(Path.Combine(staging, "ThornswoodClientRuntime\\Platform\\Distribution\\RuntimeDependencies\\libcef.dll"), "RUNTIME-libcef.dll");
            Put(Path.Combine(staging, "ThornswoodClientRuntime\\Platform\\Distribution\\RuntimeDependencies\\libnode.dll"), "RUNTIME-libnode.dll");
            List<Issue> lookStage = Upkeep.Look(cfg, false);
            Issue depStage = FindKind(lookStage, IssueKind.ClientDeps);
            Yes("1g. Upkeep.Look marks ClientDeps Fixable=true when Vortex staging has the missing files",
                depStage != null && depStage.Blocking && depStage.Fixable);
            var said = new List<string>();
            Upkeep.FixOnDisk(cfg, lookStage, delegate(string m) { said.Add(m); });
            Yes("1h. Upkeep.FixOnDisk restores missing distribution files from staging and Scan clears",
                File.Exists(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\libcef.dll")) &&
                File.Exists(Path.Combine(game, "Data\\Platform\\Distribution\\RuntimeDependencies\\libnode.dll")) &&
                FindKind(Upkeep.Look(cfg, false), IssueKind.ClientDeps) == null);
        }

        // ---- Scenario 2: Stale hard link with identical size + archive timestamp ----
        static void TestStaleHardLinkRefreshAndSync(int port)
        {
            string steam, staging, game;
            Config cfg = InitScene("stale", port, out steam, out staging, out game);

            byte[] masterBytes = File.ReadAllBytes(Path.Combine(game, "Data\\Skyrim.esm"));
            byte[] badIw = PluginBytes(false, "IW-BROKEN-COPY-1");
            byte[] goodIw = PluginBytes(false, "IW-GOOD-COPY-002");
            byte[] syncedIw = PluginBytes(false, "IW-SYNCED-COPY-3");
            // Ensure all three Immersive Weapons copies have identical byte length!
            byte[] contentVortex = PluginBytes(false, "CONTENT-VORTEX");
            byte[] contentRelease = PluginBytes(false, "CONTENT-SERVER");

            string modIw = Path.Combine(staging, "Immersive Weapons-16788-2\\Immersive Weapons.esp");
            string modContent = Path.Combine(staging, "Thornswood-Mod\\Thornswood-Content.esp");
            PutBytes(modIw, badIw);
            PutBytes(modContent, contentVortex);
            DateTime preservedMtime = new DateTime(2024, 5, 1, 12, 0, 0, DateTimeKind.Utc);
            File.SetLastWriteTimeUtc(modIw, preservedMtime);
            File.SetLastWriteTimeUtc(modContent, preservedMtime);

            var deployList = new List<string[]> {
                new[] { "Immersive Weapons.esp", "Immersive Weapons-16788-2", "1714564800000" },
                new[] { "Thornswood-Content.esp", "Thornswood-Mod", "1714564800000" }
            };
            WriteDeploy(steam, staging, deployList, DateTime.UtcNow.AddMinutes(-10));

            byte[] lastBytes = PluginBytes(true, "LAST-MADE-001");
            string golden = "*Immersive Weapons.esp\r\n*Thornswood-Content.esp\r\n";
            Put(Path.Combine(Paths.Golden, "plugins.txt"), golden);
            Put(Path.Combine(Paths.LocalAD, "plugins.txt"), golden);

            // Make own folder while staging still holds badIw (hard-linked!)
            Paths.Collection = true;
            Paths.Game = steam;
            Paths.Live = Paths.WinLocalAD;
            Paths.LiveMyGames = Paths.WinMyGames;
            Put(Path.Combine(Paths.WinLocalAD, "plugins.txt"), golden);
            OwnGame.Make(cfg, null);
            Paths.Collection = false;
            Paths.Game = OwnGame.Folder;
            Paths.Live = Paths.LocalAD;
            Paths.LiveMyGames = Paths.MyGames;
            game = OwnGame.Folder;
            PutBytes(Path.Combine(game, "Data\\Thornswood-Last.recipe"), BuildRecipe("Immersive Weapons.esp", syncedIw, lastBytes));

            string gameIw = Path.Combine(game, "Data\\Immersive Weapons.esp");
            string oldId = Id(gameIw);
            Yes("2a. Initial Make links Immersive Weapons.esp to staging", Id(modIw) == oldId && File.ReadAllBytes(gameIw).Length == goodIw.Length);

            // Reinstall mod in staging into a NEW inode with IDENTICAL size & IDENTICAL archive mtime,
            // and write vortex.deployment.json with the IDENTICAL source & time fields, bumping DeploymentStamp!
            File.Delete(Path.Combine(steam, "Data\\Immersive Weapons.esp"));
            File.Delete(modIw);
            PutBytes(modIw + ".tmp", goodIw);
            File.Move(modIw + ".tmp", modIw);
            File.SetLastWriteTimeUtc(modIw, preservedMtime);
            WriteDeploy(steam, staging, deployList, DateTime.UtcNow);

            Yes("2b. Reinstalled staging copy is a new inode with identical size & mtime",
                Id(modIw) != oldId && new FileInfo(modIw).Length == badIw.Length && File.GetLastWriteTimeUtc(modIw) == preservedMtime);
            string refOut = OwnGame.Refresh(cfg, null);
            Yes("2c. OwnGame.Refresh replaces stale link despite matching size, mtime and vortex.deployment.json entry",
                Id(gameIw) == Id(modIw) && BitConverter.ToString(File.ReadAllBytes(gameIw)) == BitConverter.ToString(goodIw));

            // Now test Verify.Fix SyncChangedPlugins WITHOUT bumping vortex.deployment.json,
            // and test FetchPlugin + MarkFetched followed by another Vortex deploy!
            File.Delete(Path.Combine(steam, "Data\\Immersive Weapons.esp"));
            File.Delete(modIw);
            PutBytes(modIw + ".tmp", syncedIw);
            File.Move(modIw + ".tmp", modIw);
            File.SetLastWriteTimeUtc(modIw, preservedMtime);
            Yes("2d. NeedsRefresh is false before a Vortex redeploy", !OwnGame.NeedsRefresh(cfg));

            // Server expects syncedIw + contentRelease + lastBytes
            lock (servedLock)
            {
                served.Clear();
                string mastersJson = Entry("Skyrim.esm", masterBytes) + "," + Entry("Update.esm", masterBytes) + "," + Entry("Dawnguard.esm", masterBytes) + "," + Entry("HearthFires.esm", masterBytes) + "," + Entry("Dragonborn.esm", masterBytes);
                served["/api/servers/thornswood/manifest.json"] = Encoding.UTF8.GetBytes(
                    "{\"versionMajor\":1,\"mods\":[" + mastersJson + "," + Entry("Immersive Weapons.esp", syncedIw) + "," + Entry("Thornswood-Content.esp", contentRelease) + "]," +
                    "\"light\":[" + Entry("Thornswood-Last.esp", lastBytes) + "]," +
                    "\"loadOrder\":[\"Skyrim.esm\",\"Update.esm\",\"Dawnguard.esm\",\"HearthFires.esm\",\"Dragonborn.esm\",\"Immersive Weapons.esp\",\"Thornswood-Content.esp\",\"Thornswood-Last.esp\"]," +
                    "\"served\":[\"Thornswood-Content.esp\",\"Thornswood-Last.esp\"]}");
            }
            typeof(Verify).GetField("manifestCache", BindingFlags.Static | BindingFlags.NonPublic).SetValue(null, null);

            Func<string, byte[]> release = delegate(string p)
            {
                return string.Equals(p, "Thornswood-Content.esp", StringComparison.OrdinalIgnoreCase) ? contentRelease : null;
            };
            var said = new List<string>();
            Verify.Fix(cfg, delegate(string m) { said.Add(m); }, release);
            Yes("2e. Verify.Fix syncs reinstalled Immersive Weapons.esp from staging even without redeploy, builds Thornswood-Last.esp, and enables it",
                BitConverter.ToString(File.ReadAllBytes(gameIw)) == BitConverter.ToString(syncedIw) &&
                File.Exists(Path.Combine(game, "Data\\Thornswood-Last.esp")) &&
                File.ReadAllText(Path.Combine(Paths.LocalAD, "plugins.txt")).Contains("*Thornswood-Last.esp") &&
                Verify.Run(cfg).Count == 0);

            // Deploy an unrelated new mod in Vortex and run OwnGame.Refresh: release-fetched Thornswood-Content.esp must NOT revert!
            Put(Path.Combine(staging, "ModB\\textures\\ts\\new.dds"), "NEW-TEX");
            deployList.Add(new[] { "textures\\ts\\new.dds", "ModB", "2000" });
            WriteDeploy(steam, staging, deployList, DateTime.UtcNow.AddMinutes(1));
            OwnGame.Refresh(cfg, null);
            Yes("2f. OwnGame.Refresh preserves release-fetched Thornswood-Content.esp across unrelated Vortex deploys",
                BitConverter.ToString(File.ReadAllBytes(Path.Combine(game, "Data\\Thornswood-Content.esp"))) == BitConverter.ToString(contentRelease));
        }

        // ---- Scenario 3: Thornswood-Last.esp blocked recipe diagnostics & typo ----
        static void TestLastPluginDiagnostics(int port)
        {
            string steam, staging, game;
            Config cfg = InitScene("lastdiag", port, out steam, out staging, out game);
            byte[] masterBytes = File.ReadAllBytes(Path.Combine(game, "Data\\Skyrim.esm"));
            byte[] goodIw = PluginBytes(false, "IW-GOOD-RECIPE");
            byte[] badIw = PluginBytes(false, "IW-BAD-ON-DISK");
            byte[] lastBytes = PluginBytes(true, "LAST-MADE-002");

            PutBytes(Path.Combine(game, "Data\\Immersive Weapons.esp"), badIw);
            PutBytes(Path.Combine(game, "Data\\Thornswood-Last.recipe"), BuildRecipe("Immersive Weapons.esp", goodIw, lastBytes));
            // 3a: with Thornswood-Last.esp listed in plugins.txt (NotMadeYet path)
            string listWithLast = "*Skyrim.esm\r\n*Immersive Weapons.esp\r\n*Thornswood-Last.esp\r\n";
            Put(Path.Combine(Paths.Golden, "plugins.txt"), listWithLast);
            Put(Path.Combine(Paths.LocalAD, "plugins.txt"), listWithLast);

            lock (servedLock)
            {
                served.Clear();
                string mastersJson = Entry("Skyrim.esm", masterBytes) + "," + Entry("Update.esm", masterBytes) + "," + Entry("Dawnguard.esm", masterBytes) + "," + Entry("HearthFires.esm", masterBytes) + "," + Entry("Dragonborn.esm", masterBytes);
                served["/api/servers/thornswood/manifest.json"] = Encoding.UTF8.GetBytes(
                    "{\"versionMajor\":1,\"mods\":[" + mastersJson + "," + Entry("Immersive Weapons.esp", goodIw) + "]," +
                    "\"light\":[" + Entry("Thornswood-Last.esp", lastBytes) + "]," +
                    "\"loadOrder\":[\"Skyrim.esm\",\"Update.esm\",\"Dawnguard.esm\",\"HearthFires.esm\",\"Dragonborn.esm\",\"Immersive Weapons.esp\",\"Thornswood-Last.esp\"]," +
                    "\"served\":[\"Thornswood-Last.esp\"]}");
            }
            typeof(Verify).GetField("manifestCache", BindingFlags.Static | BindingFlags.NonPublic).SetValue(null, null);

            List<Issue> scanWith = Verify.Run(cfg);
            Issue notMade = null;
            foreach (Issue i in scanWith)
                if (i.Kind == IssueKind.MadeFromGame && i.Plugin == "Thornswood-Last.esp") notMade = i;
            Yes("3a. NotMadeYet is Blocking and Fixable=false when Immersive Weapons.esp stops the recipe, naming Immersive Weapons.esp",
                notMade != null && notMade.Blocking && !notMade.Fixable && notMade.Text.Contains("Immersive Weapons.esp"));

            // 3b: without Thornswood-Last.esp in plugins.txt (light order mismatch path, exact playtester case)
            string listNoLast = "*Skyrim.esm\r\n*Immersive Weapons.esp\r\n";
            Put(Path.Combine(Paths.Golden, "plugins.txt"), listNoLast);
            Put(Path.Combine(Paths.LocalAD, "plugins.txt"), listNoLast);
            List<Issue> scan = Verify.Run(cfg);
            Issue order = null;
            foreach (Issue i in scan)
                if (i.Kind == IssueKind.Plugins && i.Text.Contains("light position 0")) order = i;
            Yes("3b. Light order mismatch on Thornswood-Last.esp is Fixable=false when recipe is blocked, and never says fetches",
                order != null && !order.Fixable && !order.Text.Contains("fetches") && !order.WhatWill.Contains("GitHub"));
            string ahead = Verify.ServerAheadOfRelease(scan, delegate { return null; });
            Yes("3c. Verify.ServerAheadOfRelease returns null for locally made Thornswood-Last.esp", ahead == null);

            // Check ServerAheadOfRelease return value when i.Plugin is null on a genuine NotInRelease line
            string notInRel = (string)typeof(Verify).GetField("NotInRelease", BindingFlags.Static | BindingFlags.NonPublic).GetValue(null);
            var synth = new List<Issue> { Issue.Of(IssueKind.Plugins, "missing served plugin", "Fix", notInRel, true) };
            string aheadNullPlugin = Verify.ServerAheadOfRelease(synth, delegate { return null; });
            Yes("3d. ServerAheadOfRelease does not prepend 'a ' before 'plugin of Thornswood's'",
                aheadNullPlugin == "plugin of Thornswood's");
        }

        // ---- Scenario 4: Locked Vortex state.v2 MANIFEST-* tracking ----
        static void TestLockedVortexState()
        {
            string stateDir = Path.Combine(T, "appdata\\Vortex\\state.v2");
            Directory.CreateDirectory(stateDir);
            string manifest = Path.Combine(stateDir, "MANIFEST-000001");
            Put(Path.Combine(stateDir, "CURRENT"), "MANIFEST-000001\n");
            PutBytes(manifest, new byte[] { 1, 2, 3, 4 });

            var cfg = new Config();
            cfg.CollectionUrl = "https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf";

            string oldDir = Checks.VortexStateDirForTest;
            Checks.VortexStateDirForTest = stateDir;
            try
            {
                using (var held = new FileStream(manifest, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                {
                    int revLocked = Checks.CollectionRevisionFromState(Checks.CollectionSlug(cfg));
                    Yes("4a. Locked MANIFEST returns revision 0 and sets Checks.CollectionStateLocked",
                        revLocked == 0 && Checks.CollectionStateLocked);
                }
                int revUnlocked = Checks.CollectionRevisionFromState(Checks.CollectionSlug(cfg));
                Yes("4b. Once unlocked, Checks.CollectionStateLocked resets to false",
                    revUnlocked == 0 && !Checks.CollectionStateLocked);
            }
            finally
            {
                Checks.VortexStateDirForTest = oldDir;
            }
        }

        static void TestVortexRevisionFallback()
        {
            string oldDir = Checks.VortexStateDirForTest;
            string fixtures = Path.Combine(T, "revision-fixtures");
            var cfg = new Config();
            cfg.CollectionUrl = "https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf";
            try
            {
                foreach (string name in new[] { "compressed", "revision-deleted", "other-slug", "corrupt", "legacy" })
                {
                    string vortex = Path.Combine(fixtures, "collection-" + name, "Vortex");
                    Directory.CreateDirectory(Path.Combine(vortex, "skyrimse", "mods", "collection_7essxf_99_legacy"));
                    Checks.VortexStateDirForTest = Path.Combine(vortex, "state.v2");
                    int expected = name == "compressed" ? 2 : name == "legacy" ? 99 : 0;
                    Yes("Vortex installed revision with a stale revision 99 folder: " + name,
                        Checks.CollectionRevision(cfg) == expected && !Checks.CollectionStateLocked);
                    if (name == "other-slug")
                    {
                        string manifest = Path.Combine(Checks.VortexStateDirForTest, "MANIFEST-000002");
                        using (var held = new FileStream(manifest, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                            Yes("Held Vortex database with no matching revision keeps its locked status",
                                Checks.CollectionRevision(cfg) == 0 && Checks.CollectionStateLocked);
                    }
                }
            }
            finally
            {
                Checks.VortexStateDirForTest = oldDir;
            }
        }

        static void TestKeepSkipsPerSessionCharactersList()
        {
            string root = Path.Combine(T, "case5-keep");
            string game = Path.Combine(root, "Game");
            string prof = Path.Combine(root, "Profile");
            Paths.Root = root;
            Paths.Game = game;
            Paths.ProfileDir = prof;

            string rel = "Data\\Platform\\UI\\thornswood-characters.js";
            string live = Path.Combine(game, rel);
            string kept = Path.Combine(Keep.Dir, rel);
            Put(live, "window.THORNSWOOD_SELECT={\"v\":1,\"characters\":[]};\n");
            int remembered = Keep.Remember(new[] { rel });
            Yes("5a. Keep.Remember refuses to keep per-session Data\\Platform\\UI\\thornswood-characters.js",
                remembered == 0 && !File.Exists(kept));

            // Even if a stale copy somehow sat under Profile\Keep, Keep.Restore must not overwrite live.
            Put(kept, "window.THORNSWOOD_SELECT={\"stale\":true};\n");
            Keep.Restore();
            string after = File.ReadAllText(live);
            Yes("5b. Keep.Restore leaves per-session thornswood-characters.js untouched",
                after.IndexOf("stale", StringComparison.Ordinal) < 0 && !Keep.Held().Contains(rel));
        }

        // ---- Scenario 6: Missing light plugins (not in Vortex vs in Vortex with unchanged deploy stamp) ----
        static void TestMissingLightPluginsFixabilityAndRestore(int port)
        {
            string steam, staging, game;
            Config cfg = InitScene("missing-light", port, out steam, out staging, out game);
            byte[] masterBytes = File.ReadAllBytes(Path.Combine(game, "Data\\Skyrim.esm"));
            byte[] lightA = PluginBytes(true, "LIGHT-A");
            byte[] lightB = PluginBytes(true, "LIGHT-B");

            PutBytes(Path.Combine(staging, "ModB\\LightB.esp"), lightB);
            PutBytes(Path.Combine(steam, "Data\\LightB.esp"), lightB);
            PutBytes(Path.Combine(game, "Data\\LightB.esp"), lightB);

            // Only LightB.esp is in Vortex's deployment record; LightA.esp is absent from Vortex and Data.
            var deployList = new List<string[]> { new[] { "LightB.esp", "ModB", "1000" } };
            WriteDeploy(steam, staging, deployList, DateTime.UtcNow.AddMinutes(-2));

            string list = "*LightA.esp\r\n*LightB.esp\r\n";
            Put(Path.Combine(Paths.Golden, "plugins.txt"), list);
            Put(Path.Combine(Paths.LocalAD, "plugins.txt"), list);
            Put(Path.Combine(Paths.Golden, "loadorder.txt"), "Skyrim.esm\r\nUpdate.esm\r\nDawnguard.esm\r\nHearthFires.esm\r\nDragonborn.esm\r\nLightA.esp\r\nLightB.esp\r\n");

            lock (servedLock)
            {
                served.Clear();
                string mastersJson = Entry("Skyrim.esm", masterBytes) + "," + Entry("Update.esm", masterBytes) + "," + Entry("Dawnguard.esm", masterBytes) + "," + Entry("HearthFires.esm", masterBytes) + "," + Entry("Dragonborn.esm", masterBytes);
                served["/api/servers/thornswood/manifest.json"] = Encoding.UTF8.GetBytes(
                    "{\"versionMajor\":1,\"mods\":[" + mastersJson + "]," +
                    "\"light\":[" + Entry("LightA.esp", lightA) + "," + Entry("LightB.esp", lightB) + "]," +
                    "\"loadOrder\":[\"Skyrim.esm\",\"Update.esm\",\"Dawnguard.esm\",\"HearthFires.esm\",\"Dragonborn.esm\",\"LightA.esp\",\"LightB.esp\"]," +
                    "\"served\":[]}");
            }
            typeof(Verify).GetField("manifestCache", BindingFlags.Static | BindingFlags.NonPublic).SetValue(null, null);

            // 6a: LightA.esp is in plugins.txt but missing from Data and Vortex.
            List<Issue> scanNoCopy = Verify.Run(cfg);
            Issue missingA = null, bogusLightOrder = null;
            foreach (Issue i in scanNoCopy)
            {
                if (string.Equals(i.Plugin, "LightA.esp", StringComparison.OrdinalIgnoreCase) && i.FileMissing) missingA = i;
                if (i.Text != null && i.Text.IndexOf("light position", StringComparison.OrdinalIgnoreCase) >= 0) bogusLightOrder = i;
            }
            Yes("6a. Missing light plugin absent from Vortex is not Fixable and emits no bogus light order mismatch",
                missingA != null && !missingA.Fixable && bogusLightOrder == null);

            // 6b: Now Vortex has LightA.esp in staging and deployed, OwnGame is Active with the exact same
            // deployment stamp (so Refresh short-circuits as "already matches"), yet Game\Data lost LightA.esp.
            PutBytes(Path.Combine(staging, "ModA\\LightA.esp"), lightA);
            PutBytes(Path.Combine(steam, "Data\\LightA.esp"), lightA);
            deployList.Add(new[] { "LightA.esp", "ModA", "2000" });
            WriteDeploy(steam, staging, deployList, DateTime.UtcNow.AddMinutes(-1));
            Directory.CreateDirectory(OwnGame.Dir);
            Put(Path.Combine(OwnGame.Dir, "files.txt"), "L|V|" + lightB.Length + "|0|Data\\LightB.esp\r\n");
            long stamp = new FileInfo(Path.Combine(steam, "Data\\vortex.deployment.json")).LastWriteTimeUtc.Ticks;
            var rules = typeof(OwnGame).GetField("Rules", BindingFlags.NonPublic | BindingFlags.Static).GetValue(null);
            Put(Path.Combine(OwnGame.Dir, "made.txt"), "source=" + steam + "\r\ngame=" + steam + "\r\ndeployment=" + stamp + "\r\nrules=" + rules + "\r\nkinds=1\r\n");

            List<Issue> scanWithCopy = Verify.Run(cfg);
            Issue fixableA = null, bogusOrder2 = null;
            foreach (Issue i in scanWithCopy)
            {
                if (string.Equals(i.Plugin, "LightA.esp", StringComparison.OrdinalIgnoreCase) && i.FileMissing) fixableA = i;
                if (i.Text != null && i.Text.IndexOf("light position", StringComparison.OrdinalIgnoreCase) >= 0) bogusOrder2 = i;
            }
            Yes("6b. Missing light plugin present in Vortex is Fixable and still emits no bogus light order mismatch",
                fixableA != null && fixableA.Fixable && bogusOrder2 == null);

            int restored = OwnGame.RestoreMissingPlugins(cfg, delegate { });
            List<Issue> scanAfter = Verify.Run(cfg);
            Yes("6c. RestoreMissingPlugins falls through after no-op Refresh, restores LightA.esp, and Scan clears",
                restored == 1 && File.Exists(Path.Combine(game, "Data\\LightA.esp")) && scanAfter.Count == 0);
        }

        static int Main(string[] args)
        {
            T = args[0];
            int port = StartServer();
            try
            {
                TestMissingDistribution();
                TestStaleHardLinkRefreshAndSync(port);
                TestLastPluginDiagnostics(port);
                TestLockedVortexState();
                TestVortexRevisionFallback();
                TestKeepSkipsPerSessionCharactersList();
                TestMissingLightPluginsFixabilityAndRestore(port);
            }
            catch (Exception ex)
            {
                Yes("driver completed without unhandled exception (" + ex.GetType().Name + ": " + ex.Message + ")", false);
                Console.WriteLine(ex.StackTrace);
            }
            finally
            {
                try { if (listener != null) listener.Stop(); } catch { }
            }
            Console.WriteLine("driver: " + pass + " passed, " + fail + " failed");
            return fail > 0 ? 1 : 0;
        }
    }
}
'@

$skyrimList = Join-Path $T 'skyrim-files.json'
[IO.File]::WriteAllText($skyrimList, "{`n  ""build"": ""1.6.1170"",`n  ""files"": {`n    ""SkyrimSE.exe"": { ""bytes"": 4096, ""sha1"": ""0"", ""depot"": ""1"" }`n  }`n}`n", (New-Object Text.UTF8Encoding($false)))

$dll = $null
try { $dll = Build-LauncherCode -Launcher -Source $driver -Exe -Main 'Thornswood.PlaytesterFixesTest' -Resource @{ 'skyrim-files.json' = $skyrimList } }
catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'the whole launcher and the regression driver build with the .NET SDK' ($null -ne $dll)
if ($null -eq $dll) { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue; Done }
if (-not $OnWindows) {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host 'SKIP  the runtime regression driver uses Win32 NTFS hard links and Windows paths, so it runs on Windows only'
    Done
}

try {
    & python (Join-Path $Repo 'tests\fixtures\vortex-collection-state.py') (Join-Path $T 'revision-fixtures')
    if ($LASTEXITCODE -ne 0) { throw 'Vortex collection fixture generation failed' }
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = Invoke-LauncherExe $dll $T 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $old
    foreach ($l in @($out)) {
        if ($l.StartsWith('PASS  ')) { $script:pass++; Write-Host $l }
        elseif ($l.StartsWith('FAIL  ')) { $script:fail++; Write-Host $l }
        elseif ($l -notmatch '^driver: ') { Write-Host $l }
    }
    Yes 'all regression driver assertions succeeded' ($code -eq 0)
}
finally {
    try { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction Stop } catch { }
}
Done
