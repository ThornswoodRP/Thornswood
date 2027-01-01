<#
  A game ends offline, the next starts before that upload answers, and
  the launcher closes before sending the second set. Reopen in a separate
  process under another link, then under a fresh ticket for the first one.
  Real Discord capture, disk protection and retry, artificial files and HTTP.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path (Join-Path $repo 'tests') 'Windows.ps1')
if (-not $OnWindows) {
    Write-Host 'SKIP  the launcher protects pending reports with Windows DPAPI'
    Write-Host '0 passed, 0 failed, 1 skipped'
    exit 0
}
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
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
        public static readonly Dictionary<string, string> Remembered = new();
        public static void Remember(string file, string id) => Remembered.Add(id, file);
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
        public static string Reply;
        public static HttpResponseMessage Send(HttpRequestMessage request, int waitMs)
        {
            using var body = JsonDocument.Parse(request.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult());
            Bodies.Add(body.RootElement.Clone());
            string reply = Reply ?? (Status switch {
                200 => "{\"ok\":true,\"stored\":true}",
                409 => "{\"ok\":false,\"why\":\"already sent\"}",
                404 => "{\"ok\":false,\"why\":\"no such session\"}",
                _ => "{\"ok\":false,\"why\":\"could not save\"}"
            });
            return new HttpResponseMessage((HttpStatusCode)Status) { Content = new StringContent(reply) };
        }
        public static byte[] Body(HttpResponseMessage res, int waitMs) =>
            res.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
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
            string body = "{\"d\":\"" + id + "\",\"n\":\"" + nonce + "\"" + (nonce == "past" ? ",\"x\":1" : "") + "}";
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
            // File timestamps may lag UtcNow on the runner. Give this
            // synthetic crash a known time inside this game.
            DateTime ended = DateTime.UtcNow;
            string id = Discord.NewSession(ended.AddSeconds(-1));
            File.WriteAllText(gameLog, label + " " + Secret);
            string crash = Path.Combine(Files.SkseLogDir, "crash-synthetic.log");
            File.WriteAllText(crash, "error " + label);
            File.SetLastWriteTimeUtc(crash, ended);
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
                && logs.TryGetProperty("crash.log", out var crash) && crash.GetString().Contains("error " + label)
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
            string group = args[1] is "capture" or "other" or "retry" or "ownership" ? "shared" : args[1];
            folder = Directory.CreateDirectory(Path.Combine(args[0], group)).FullName;
            marker = Path.Combine(folder, "logs-pending.txt");
            Paths.Game = folder;
            Paths.LogFile = Path.Combine(folder, "launcher.log");
            Files.SkseLogDir = Directory.CreateDirectory(Path.Combine(folder, "SKSE")).FullName;
            gameLog = Path.Combine(Directory.CreateDirectory(Path.Combine(folder, "Data", "Platform")).FullName,
                                   "thornswood-front.log");
            string ids = Path.Combine(folder, "ids");
            if (args[1] == "end")
            {
                // #9556. Windows can report an ordinary exit even though
                // Crash Logger wrote the report for this very game.
                Link("123456", "old");
                string first = Start("first");
                Discord.Played(41);
                Discord.Played(42);
                Action sendFirst = Discord.CaptureSessionEnd(first, 42, 1.5, false);
                string crash = Path.Combine(Files.SkseLogDir, "crash-synthetic.log");
                File.SetLastWriteTimeUtc(crash, DateTime.UtcNow.AddMinutes(-3));
                string next = Discord.NewSession(DateTime.UtcNow.AddMinutes(-1));
                Discord.Played(43);
                Action sendNext = Discord.CaptureSessionEnd(next, 43, 0.5, false);
                Yes("both local captures finish before posting either end", Http.Bodies.Count == 0);
                Discord.CaptureSessionEnd(first, 42, 1.5, true)();
                Yes("an old capture request cannot end the next game", Http.Bodies.Count == 0);
                sendFirst();
                Yes("a crash log alone marks its own game and its original characters before the upload",
                    Http.Bodies.Count == 2 && Http.Bodies[0].GetProperty("session").GetString() == first
                    && Http.Bodies[0].GetProperty("why").GetString() == "crash"
                    && Http.Bodies[0].GetProperty("profiles").GetRawText() == "[41,42]"
                    && Http.Bodies[1].GetProperty("session").GetString() == first
                    && Http.Bodies[1].GetProperty("logs").TryGetProperty("crash.log", out _));
                Http.Bodies.Clear();
                sendNext();
                Yes("a previous game's crash file leaves this game a quit",
                    Http.Bodies.Count == 2 && Http.Bodies[0].GetProperty("session").GetString() == next
                    && Http.Bodies[0].GetProperty("why").GetString() == "quit"
                    && !Http.Bodies[1].GetProperty("logs").TryGetProperty("crash.log", out _));
                Http.Bodies.Clear();
                File.Delete(crash);
                string windows = Discord.NewSession(DateTime.UtcNow.AddSeconds(-2));
                Discord.CaptureSessionEnd(windows, 43, 0.5, true)();
                Yes("a Windows exception still marks the end without a crash file",
                    Http.Bodies[0].GetProperty("why").GetString() == "crash"
                    && !Http.Bodies[1].GetProperty("logs").TryGetProperty("crash.log", out _));
                Http.Bodies.Clear();
                string empty = Start("empty");
                File.WriteAllText(crash, "");
                File.SetLastWriteTimeUtc(crash, DateTime.UtcNow);
                Discord.CaptureSessionEnd(empty, 0, 0.2, false)();
                Yes("a fresh empty crash report counts before the first character is selected",
                    Http.Bodies[0].GetProperty("why").GetString() == "crash"
                    && Http.Bodies[1].GetProperty("logs").GetProperty("crash.log").GetString().Contains("0 bytes"));
            }
            else if (args[1] == "capture")
            {
                Link("123456", "old");
                string first = Start("first");
                var sendFirst = Discord.CaptureSessionLogs(first);
                Yes("the original crash belongs to the first game before any send",
                    Http.Bodies.Count == 0 && CrashDump.Remembered.TryGetValue(first, out var crash)
                    && crash == Path.Combine(Files.SkseLogDir, "crash-synthetic.log"));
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
                Yes("a retry never binds a later crash to either old session", CrashDump.Remembered.Count == 0);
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
                Http.Bodies.Clear();
                string legacy = new string('a', 32);
                File.WriteAllText(marker, legacy);
                Link("987654", "changed");
                Discord.ResumePendingSession();
                Discord.SessionStart(legacy, 7);
                Discord.SessionEnd(Discord.SessionEndBody(legacy, 7, 1, "crash"));
                Yes("a legacy takeover never creates a row under the current account", Http.Bodies.Count == 0);
                Http.Bodies.Clear();
                Http.Status = 404;
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a legacy id missing for one account may belong to another", Discord.SessionId == legacy
                    && Http.Bodies.Count == 1 && Reports().Length == 1);
                File.WriteAllText(gameLog, "not the legacy game");
                Link("123456", "renewed");
                Http.Status = 200;
                Discord.CapturePendingLogs()?.Invoke();
                Yes("the site can still authenticate the original legacy session",
                    Http.Bodies.Count == 2 && Http.Bodies[1].GetProperty("session").GetString() == legacy
                    && Http.Bodies[1].GetProperty("logs").GetProperty("thornswood-front.log").GetString().StartsWith("third ")
                    && !File.Exists(marker) && Reports().Length == 0);
                foreach (string bad in new string[] { null, "invalid" })
                {
                    if (bad != null) File.WriteAllText(marker, bad);
                    Discord.ResumePendingSession();
                    string end = Discord.SessionEndBody(Discord.SessionId, 7, 1, "crash");
                    Yes("a takeover without a valid marker cannot create a fresh session or upload",
                        end.Length == 0 && Discord.SessionId == "" && Discord.CaptureSessionLogs(Discord.SessionId) == null);
                }
            }
            if (args[1] == "receipt")
            {
                Link("123456", "old");
                string id = Start("receipt");
                Discord.CaptureSessionLogs(id);
                foreach (var (code, reply) in new[] {
                    (200, "{\"ok\":true,\"stored\":false}"), (200, "<html>login</html>"),
                    (200, "{\"ok\":true,\"stored\":true"), (200, "{\"ok\":false,\"stored\":true}"),
                    (200, "{\"ok\":true,\"stored\":\"true\"}"), (404, "not found"), (409, "conflict"),
                    (404, "{\"ok\":false,\"why\":\"already sent\"}"), (409, "{\"ok\":true,\"why\":\"already sent\"}"),
                    (401, "{\"ok\":false,\"why\":\"link\"}") })
                {
                    Http.Status = code;
                    Http.Reply = reply;
                    int before = Http.Bodies.Count;
                    Discord.CapturePendingLogs()?.Invoke();
                    Yes("keep the report without a storage receipt, response " + code + " / " + before,
                        Http.Bodies.Count == before + 1 && Reports().Length == 1 && File.Exists(marker));
                }
                Http.Status = 200;
                Http.Reply = "{\"ok\":true,\"stored\":true,\"read\":false,\"noted\":false}";
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a stored set is final even if the bot notification failed", !File.Exists(marker) && Reports().Length == 0);
                Http.Status = 404;
                Http.Reply = null;
                Discord.CaptureSessionLogs(Start("missing"))?.Invoke();
                Yes("no such session is terminal for a known owner", !File.Exists(marker) && Reports().Length == 0);
            }
            if (args[1] == "expired")
            {
                Link("123456", "old");
                string id = Start("expired");
                File.Delete(Path.Combine(folder, "discord.txt"));
                Discord.Folder = folder;
                Discord.CaptureSessionLogs(id)?.Invoke();
                Yes("a missing ticket defers delivery without discarding the original capture",
                    Http.Bodies.Count == 0 && Reports().Length == 1 && Reports().All(Protected));
                Link("987654", "different");
                string second = Start("replacement");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a later account cannot send the saved capture", !Http.Bodies.Any(b => b.GetProperty("session").GetString() == id));
                Http.Bodies.Clear();
                Link("123456", "renewed");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("the recovered owner sends the pre-expiry game after another Play", Original(id, "expired"));
                Yes("another account's running game cannot be recaptured for this account",
                    Discord.CaptureSessionLogs(second) == null);
                Http.Bodies.Clear();
                string elapsed = Start("elapsed");
                Link("123456", "past");
                Discord.CaptureSessionLogs(elapsed)?.Invoke();
                Yes("an elapsed ticket cannot send its own protected capture", !Discord.Linked
                    && Http.Bodies.Count == 0 && Reports().Length == 1 && Reports().All(Protected));
                Link("123456", "renewed");
                Discord.CapturePendingLogs()?.Invoke();
                Yes("the renewed ticket can deliver the sealed game", Original(elapsed, "elapsed"));
            }
            if (args[1] == "locked")
            {
                Link("123456", "renewed");
                string id = Start("retired");
                var send = Discord.CaptureSessionLogs(id);
                File.SetAttributes(marker, FileAttributes.ReadOnly);
                try
                {
                    send?.Invoke();
                    File.WriteAllText(gameLog, "replacement");
                    Discord.CapturePendingLogs()?.Invoke();
                    Yes("a locked marker after receipt never sends any logs twice",
                        Http.Bodies.Count == 1 && Original(id, "retired"));
                }
                finally { File.SetAttributes(marker, FileAttributes.Normal); }
                Discord.CapturePendingLogs()?.Invoke();
                Yes("the retirement clears once the marker can be removed",
                    !File.Exists(marker) && Reports().Length == 0 && Http.Bodies.Count == 1);
                Start("stale");
                File.SetLastWriteTimeUtc(marker, DateTime.UtcNow.AddDays(-8));
                Discord.CapturePendingLogs()?.Invoke();
                Yes("a stale marker cannot start a new capture", !File.Exists(marker) && Http.Bodies.Count == 1);

                string old = Start("old");
                Discord.CaptureSessionLogs(old);
                string file = Path.Combine(folder, "logs-retry-" + old + ".dat");
                string partial = WholeFile.Next(file);
                File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-8));
                File.WriteAllText(partial, "unfinished");
                File.SetAttributes(file, FileAttributes.ReadOnly);
                File.SetAttributes(partial, FileAttributes.ReadOnly);
                try
                {
                    string good = Start("good");
                    Discord.CaptureSessionLogs(good);
                    Http.Bodies.Clear();
                    Discord.CapturePendingLogs()?.Invoke();
                    Yes("undeletable expired and partial files leave other retries working",
                        Http.Bodies.Count == 1 && Original(good, "good"));
                    for (int i = 0; i < 11; i++) Discord.CaptureSessionLogs(Start("more" + i));
                    Yes("undeletable copies still count against the physical limit",
                        Directory.GetFiles(folder, "logs-retry-*.dat*").Length <= 8);
                }
                finally
                {
                    File.SetAttributes(file, FileAttributes.Normal);
                    File.SetAttributes(partial, FileAttributes.Normal);
                }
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
                    && Discord.SessionEndBody(id, 7, 1, "crash").Length != 0 && send != null && Reports().Length == 1);
                blocker.Delete();
                Http.Bodies.Clear();
                Link("987654", "other");
                Discord.SessionStart(id, 7);
                Discord.SessionEnd(Discord.SessionEndBody(id, 7, 1, "crash"));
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
                    Discord.SessionId == resumed && Discord.SessionEndBody(resumed, 7, 1, "quit").Length == 0);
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
$passed = 0
$failed = 0
try {
    foreach ($stage in 'end','capture','other','retry','ownership','receipt','expired','locked','marker','wide','damaged','limits') {
        $before = $failed
        Invoke-LauncherExe $exe $dir.FullName $stage | ForEach-Object {
            Write-Host $_
            if ($_ -match '^PASS  ') { $passed++ }
            if ($_ -match '^FAIL  ') { $failed++ }
        }
        if ($LASTEXITCODE -ne 0 -and $failed -eq $before) { $failed++ }
    }
} finally {
    $dir.Delete($true)
}
Write-Host "$passed passed, $failed failed"
exit $(if ($failed) { 1 } else { 0 })
