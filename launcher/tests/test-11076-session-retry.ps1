<#
  A game ends offline, the next starts before that upload answers, and
  the launcher closes before sending the second set. Reopen in a separate
  process under another link, then under a fresh ticket for the first one.
  Real Discord capture, disk protection and retry, artificial files and HTTP.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
if (-not $OnWindows) {
    Write-Host 'SKIP  the launcher protects pending reports with Windows DPAPI'
    exit 0
}
$app = Join-Path $repo 'launcher/app'
$source = @'
using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Collections.Generic;

namespace Thornswood
{
    static class Paths { public static string Game, LogFile; }
    static class Files { public static string SkseLogDir; }
    static class Updater { public static string Version = "1.3.288"; }
    static class AutoJoin { public static int GetProfileId() => 0; }
    static class CrashDump
    {
        public static string Beside(string file) => null;
        public static string HeldSessions() => "";
        public static void NoteLookedAt(string csv) { }
        public static void Remember(string file, string id) { }
    }
    public class Config { }
    public class Issue
    {
        public string Text, Plugin;
        public bool Blocking, Absent;
        public long WantSize;
        public uint WantCrc;
        public int WantIndex;
    }
    public class Check { public bool Ok; public string Name, Detail; }
    static class Verify
    {
        public static Issue[] Run() => new[] { new Issue { Text = Driver.Label + " issue " + Driver.Secret } };
    }
    static class Checks
    {
        public static Check[] All(Config cfg) => new[] { new Check { Name = Driver.Label, Detail = Driver.Secret } };
    }
    static class Http
    {
        public const int DefaultReadMs = 1000;
        public static readonly List<JsonElement> Bodies = new();
        public static int Status = 200;
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
            using var body = JsonDocument.Parse(request.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult());
            Bodies.Add(body.RootElement.Clone());
            return new HttpResponseMessage((HttpStatusCode)Status) { Content = new StringContent("{}") };
        }
        public static byte[] Body(HttpResponseMessage res, int waitMs) => Encoding.UTF8.GetBytes("{}");
        public static void CopyBody(HttpResponseMessage res, Stream stream, int waitMs, Action<long> progress)
            => throw new InvalidOperationException("No downloads");
    }

    static class Driver
    {
        public static string Label = "replacement";
        public static string Secret => Key("123456", "old");
        static int errors;
        static string folder, marker, gameLog;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) errors++;
        }
        static string Key(string id, string nonce)
        {
            string body = "{\"d\":\"" + id + "\",\"n\":\"" + nonce + "\"}";
            return "tk1." + Convert.ToBase64String(Encoding.UTF8.GetBytes(body)).TrimEnd('=')
                .Replace('+', '-').Replace('/', '_') + ".artificial";
        }
        static void Link(string id, string nonce)
        {
            File.WriteAllText(Path.Combine(folder, "discord.txt"), Secrets.Protect(Key(id, nonce)));
            Discord.Folder = folder;
        }
        static string Start(string label)
        {
            Label = label;
            string id = Discord.NewSession(DateTime.UtcNow);
            File.WriteAllText(gameLog, label + " " + Secret);
            File.WriteAllText(Path.Combine(Files.SkseLogDir, "crash-synthetic.log"), "error " + label);
            return id;
        }
        static bool Original(string id, string label)
        {
            var matches = Http.Bodies.Where(b => b.GetProperty("session").GetString() == id).ToList();
            if (matches.Count != 1) return false;
            var b = matches[0];
            var logs = b.GetProperty("logs");
            return b.GetProperty("ticket").GetString() == Key("123456", "renewed")
                && logs.GetProperty("thornswood-front.log").GetString() == label + " tk1.[ticket removed]"
                && logs.GetProperty("crash.log").GetString().Contains("error " + label)
                && b.GetProperty("issues")[0].GetProperty("text").GetString() == label + " issue tk1.[ticket removed]"
                && b.GetProperty("checks")[0].GetProperty("name").GetString() == label
                && !b.GetRawText().Contains(Secret);
        }
        static string[] Reports() => Directory.GetFiles(folder, "logs-retry-*.dat");
        static bool Protected(string path)
        {
            string stored = File.ReadAllText(path);
            string clear = Secrets.Unprotect(stored);
            return stored.StartsWith("dpapi:") && clear.Contains("tk1.[ticket removed]")
                && !clear.Contains(Secret) && !clear.Contains("\"ticket\"") && !stored.Contains("error ");
        }
        public static int Main(string[] args)
        {
            folder = args[0];
            marker = Path.Combine(folder, "logs-pending.txt");
            Paths.Game = folder;
            Paths.LogFile = Path.Combine(folder, "launcher.log");
            Files.SkseLogDir = Directory.CreateDirectory(Path.Combine(folder, "SKSE")).FullName;
            gameLog = Path.Combine(Directory.CreateDirectory(Path.Combine(folder, "Data", "Platform")).FullName,
                                   "thornswood-front.log");
            string ids = Path.Combine(folder, "ids");
            if (args[1] == "capture")
            {
                Link("123456", "old");
                string first = Start("first");
                var sendFirst = Discord.CaptureSessionLogs(first);
                string second = Start("second");
                string keep = File.ReadAllText(marker);
                Yes("Play can start another game before any HTTP request", sendFirst != null && Http.Bodies.Count == 0);
                Http.Status = 503;
                sendFirst?.Invoke();
                Yes("a late error preserves the new session marker", Http.Bodies.Count == 1 && File.ReadAllText(marker) == keep);
                var sendSecond = Discord.CaptureSessionLogs(second);
                Yes("both captures survive before the second request", sendSecond != null && Reports().Length == 2
                    && Reports().All(Protected) && Http.Bodies.Count == 1);
                File.WriteAllLines(ids, new[] { first, second });
                File.WriteAllText(gameLog, "replacement");
                File.WriteAllText(Path.Combine(Files.SkseLogDir, "crash-synthetic.log"), "replacement");
            }
            if (args[1] == "other")
            {
                Link("987654", "different");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a different account cannot send either saved set", Http.Bodies.Count == 0 && Reports().Length == 2);
            }
            if (args[1] == "retry")
            {
                Link("123456", "renewed");
                var retry = Discord.CapturePendingLogs();
                Yes("recovery defers the network too", Http.Bodies.Count == 0);
                string third = Start("third");
                string keep = File.ReadAllText(marker);
                retry?.Invoke();
                var names = File.ReadAllLines(ids);
                Yes("the first crash and original checks arrive with a renewed ticket", Original(names[0], "first"));
                Yes("the interrupted upload keeps its own crash after restart", Original(names[1], "second"));
                Yes("only the two receipts clear, leaving the running marker", Http.Bodies.Count == 2
                    && Reports().Length == 0 && File.ReadAllText(marker) == keep);
                Discord.ResumePendingSession();
                Yes("a reopened launcher adopts the running session", Discord.SessionId == third);
            }
            if (args[1] == "ownership")
            {
                Link("987654", "different");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a marker alone cannot recapture a different account's logs", Http.Bodies.Count == 0);
                Http.Bodies.Clear();
                Link("123456", "renewed");
                var send = Discord.CapturePendingLogs();
                Link("987654", "changed");
                send?.Invoke();
                Yes("switching accounts during capture sends nothing", Http.Bodies.Count == 0);
                Link("123456", "renewed");
                Http.Status = 409;
                Discord.CapturePendingLogs()?.Invoke();
                Yes("already received is terminal", Http.Bodies.Count == 1 && !File.Exists(marker) && Reports().Length == 0);
                File.WriteAllText(marker, new string('a', 32));
                Discord.ResumePendingSession();
                Http.Status = 404;
                Discord.CapturePendingLogs()?.Invoke();
                Yes("legacy markers are adopted and a missing session is terminal", Discord.SessionId == new string('a', 32)
                    && Http.Bodies.Count == 2 && !File.Exists(marker) && Reports().Length == 0);
            }
            if (args[1] == "marker")
            {
                Link("123456", "old");
                // The profile is writable, but the atomic marker write fails.
                var blocker = Directory.CreateDirectory(WholeFile.Next(marker));
                string id = Start("unwritten");
                Discord.SessionStart(id, 7);
                var send = Discord.CaptureSessionLogs(id);
                Yes("a marker write failure still allows the original start, end and protected capture",
                    !File.Exists(marker) && Http.Bodies.Count == 1 && Http.Bodies[0].GetProperty("session").GetString() == id
                    && Discord.SessionEndBody(7, 1, "crash").Length != 0 && send != null && Reports().Length == 1);
                blocker.Delete();
                Http.Bodies.Clear();
                Link("987654", "other");
                Discord.SessionStart(id, 7);
                Discord.SessionEnd(Discord.SessionEndBody(7, 1, "crash"));
                send?.Invoke();
                Yes("no start, end or logs can switch accounts when the marker is absent", Http.Bodies.Count == 0);
                Http.Bodies.Clear();
                Link("123456", "renewed");
                File.WriteAllText(gameLog, "replacement");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("the original crash time and report survive independently of the marker",
                    Original(id, "unwritten") && Reports().Length == 0);

                string resumed = Start("resumed");
                Discord.ResumePendingSession();
                File.Delete(marker);
                Link("987654", "other");
                Yes("a resumed session keeps its original account after marker loss",
                    Discord.SessionId == resumed && Discord.SessionEndBody(7, 1, "quit").Length == 0);
                File.WriteAllText(marker, "../" + resumed);
                Discord.ResumePendingSession();
                Yes("a malformed restored id never becomes a report path",
                    Discord.SessionId == "" && Discord.CaptureSessionLogs("../" + resumed) == null
                    && Discord.CapturePendingLogs() == null && Reports().Length == 0);
                File.WriteAllText(marker, resumed);
                blocker = Directory.CreateDirectory(WholeFile.Next(marker));
                Start("another game");
                blocker.Delete();
                Yes("a failed replacement cannot leave a stale id pointing at new logs", !File.Exists(marker));
            }
            if (args[1] == "limits")
            {
                Link("123456", "renewed");
                for (int i = 0; i < 10; i++) Discord.CaptureSessionLogs(Start("item" + i));
                var reports = Reports();
                Yes("at most eight captured sessions wait on disk", reports.Length == 8);
                foreach (string report in reports) File.SetLastWriteTimeUtc(report, DateTime.UtcNow.AddDays(-8));
                File.WriteAllText(Path.Combine(folder, "logs-retry-other.dat"), "unrelated");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("expired sets cannot be recaptured from the marker or sent", Http.Bodies.Count == 0
                    && reports.All(p => !File.Exists(p)) && !File.Exists(marker));
                Yes("unrelated files are untouched", Reports().Length == 1);
            }
            if (args[1] == "wide")
            {
                Link("123456", "old");
                string id = Start("unicode");
                string many = new string('\u754c', 64 * 1024);
                foreach (var name in new[] { "front", "voice", "emotes", "input" })
                    File.WriteAllText(Path.Combine(Path.GetDirectoryName(gameLog), "thornswood-" + name + ".log"), many);
                File.WriteAllText(Paths.LogFile, many);
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(gameLog), "thornswood-loadorder.txt"),
                                  new string('\u754c', 20 * 1024));
                File.WriteAllText(Path.Combine(Files.SkseLogDir, "skyrim-platform.log"), "short");
                Discord.CaptureSessionLogs(id);
                string path = Path.Combine(folder, "logs-retry-" + id + ".dat");
                if (File.Exists(path))
                {
                    string saved = Secrets.Unprotect(File.ReadAllText(path));
                    Yes("the sealed file and its decoded report are bounded", new FileInfo(path).Length <= 1536 * 1024
                        && Encoding.UTF8.GetByteCount(saved) <= 1024 * 1024 && saved.Contains("thornswood-loadorder.txt"));
                }
                Link("123456", new string('x', 4096));
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a longer ticket still fits with the crash and a later short log", Http.Bodies.Count == 1
                    && Encoding.UTF8.GetByteCount(Http.Bodies[0].GetRawText()) <= 1024 * 1024
                    && Http.Bodies[0].GetProperty("logs").GetProperty("crash.log").GetString().Contains("error unicode")
                    && !Http.Bodies[0].GetProperty("logs").TryGetProperty("thornswood-loadorder.txt", out _)
                    && Http.Bodies[0].GetProperty("logs").GetProperty("skyrim-platform.log").GetString() == "short");
            }
            if (args[1] == "damaged")
            {
                Link("123456", "old");
                string id = Start("damaged");
                Discord.CaptureSessionLogs(id);
                string path = Path.Combine(folder, "logs-retry-" + id + ".dat");
                if (File.Exists(path))
                {
                    string clear = Secrets.Unprotect(File.ReadAllText(path));
                    File.WriteAllText(path, clear);
                    Discord.CapturePendingLogs()?.Invoke();
                    File.WriteAllText(path, "dpapi:" + new string('a', 1536 * 1024));
                    Discord.CapturePendingLogs()?.Invoke();
                    File.WriteAllText(path, Secrets.Protect(clear.Replace(id, new string('a', 32))));
                    Discord.CapturePendingLogs()?.Invoke();
                }
                Yes("plaintext, oversized and mismatched copies never reach HTTP or recapture changed files",
                    File.Exists(path) && Http.Bodies.Count == 0);
            }
            return errors == 0 ? 0 : 1;
        }
    }
}
'@
$files = @('Discord.cs','Secrets.cs','Swallow.cs','Failure.cs','WholeFile.cs') | ForEach-Object { Join-Path $app $_ }
$exe = Build-LauncherCode -Exe -Source $source -File $files
$dir = [IO.Directory]::CreateTempSubdirectory('tw-session-retry-')
$failed = 0
try {
    foreach ($stage in 'capture','other','retry','ownership','marker','wide','damaged','limits') {
        Invoke-LauncherExe $exe $dir.FullName $stage | ForEach-Object { Write-Host $_ }
        if ($LASTEXITCODE -ne 0) { $failed++ }
    }
} finally {
    $dir.Delete($true)
}
Write-Host "$failed failed"
exit $(if ($failed) { 1 } else { 0 })
