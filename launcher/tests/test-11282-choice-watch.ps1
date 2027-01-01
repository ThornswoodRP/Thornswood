# #11282. Run the launcher's watcher, character reader and poll on a scratch
# file. A hand-pumped window queue makes a callback left by a prior game
# deterministic. No game, window, account or network.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $root 'tests/Launcher-Csc.ps1')
$app = Join-Path $root 'launcher/app'
$chars = [IO.File]::ReadAllText((Join-Path $app 'Chars.cs'))
$picker = [IO.File]::ReadAllText((Join-Path $app 'ShellChars.cs'))
$play = [IO.File]::ReadAllText((Join-Path $app 'ShellPlay.cs'))
$shell = [IO.File]::ReadAllText((Join-Path $app 'Shell.cs'))
if ($play -notmatch 'Discord\.NewSession\(startedUtc\);\s*StartChoiceWatch\(\);' -or
    $shell -notmatch 'Discord\.ResumePendingSession\(\);\s*StartChoiceWatch\(\);' -or
    $shell -notmatch 'timer\.Stop\(\);\s*StopChoiceWatch\(\);\s*Swap\.Restore\(\);' -or
    $play -notmatch 'StopChoiceWatch\(\);\s*playing = false;' -or
    $shell -notmatch '(?s)static void FinishGameSession\(\)\s*\{[^}]*StopChoiceWatch\(\);' -or
    $shell -notmatch '(?s)timer\.Tick \+= delegate.*?if \(Checks\.GameStillRunning\(\)\).*?PollChoice\(\);') {
    throw 'The choice watcher must follow the game session and keep the timer fallback.'
}
$reader = [regex]::Match($chars, '(?ms)^        public static int ReadChoice\(.*?^        }').Value
$watch = [regex]::Match($picker, '(?ms)^        sealed class ChoiceWatch .*?^        static void PollChoice\(\).*?^        }').Value
if (!$reader -or !$watch) { throw 'The launcher choice reader or watcher is missing.' }
$driver = @"
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Threading;

namespace Thornswood
{
    static class Chars
    {
        public static string ChoiceFile;
        public class Deletion { public string Key = ""; public int Id = 0; }
        public static List<Deletion> ReadForgets() => null;
        public static void Forget(Deletion d) {}
        public static void Relist(object cfg) {}
        public static int SpareId() => 0;
        public static void Chose(int id) {}
        public static void AddPlaytime(int id, TimeSpan ran) {}
        $reader
    }
    static class Swallow { public static void Note(string where, Exception ex) {} }
    static class Failure { public static string Say(string name, Exception ex, string site = "") => name; }
    static class Voice { public static bool Playing => true; public static void PlayCharacter(int id, long stamp) {} }
    static class Checks
    {
        public static bool Game = true, Skyrim = true;
        public static bool GameStillRunning() => Game;
        public static bool SkyrimStillRunning() => Skyrim;
    }
    static class JoinPass
    {
        public static int Count;
        public static void Tick(Action<string> say) {}
        public static void For(int id, Action<string> say) { Count++; }
    }
    static class Discord { public static void Played(int id) {} }
    static class Dispatcher
    {
        public static class UIThread
        {
            public static readonly BlockingCollection<Action> Queue = new();
            public static void Post(Action callback) => Queue.Add(callback);
        }
    }
    static class Shell
    {
        static int chosenId;
        static long choseAt;
        static bool playing = true, quitting = false;
        static object cfg = new();
        static void Log(string line) {}
        static void PresenceLog(string line) {}
        static long PlayCountedFrom() => Stopwatch.GetTimestamp();
        static bool CheckIn(int id) => true;
        $watch

        static void Check(bool ok, string name)
        {
            if (!ok) throw new InvalidOperationException(name);
            Console.WriteLine("PASS  " + name);
        }
        static Action Next()
        {
            if (!Dispatcher.UIThread.Queue.TryTake(out var action, 30000))
                throw new TimeoutException("No notification for the choice file");
            return action;
        }
        static void Drain()
        {
            while (Dispatcher.UIThread.Queue.TryTake(out var action)) action();
        }
        public static void Main(string[] args)
        {
            string path = Chars.ChoiceFile = Path.Combine(args[0], "thornswood-choice.txt");
            foreach (string bad in new[] {"", "9", "93\n", "93 1", "93 x\n", "0 17\n", "1 0\n", "1 2 3\n"})
            {
                File.WriteAllText(path, bad);
                Check(Chars.ReadChoice(out long stamp) == 0 && stamp == 0, "incomplete or invalid pick ignored");
            }
            File.Delete(path);
            try
            {
                StartChoiceWatch();
                File.WriteAllText(path, "42 1800");
                Next()();
                Check(JoinPass.Count == 0, "a partial write starts no join");
                File.AppendAllText(path, "000000001\n");
                Next()();
                Check(JoinPass.Count == 1 && chosenId == 42 && passPickedAt == 1800000000001L, "a completed pick reaches the dispatcher without a tick");
                File.WriteAllText(path, "42 1800000000001\n");
                Next()(); Drain(); PollChoice();
                Check(JoinPass.Count == 1, "duplicate writes and the timer start no second join");
                File.WriteAllText(path, "42 1800000000002\n");
                Next()();
                Check(JoinPass.Count == 2, "a fresh pick of the same profile gets its own pass");
                string temp = path + ".tmp";
                File.WriteAllText(temp, "43 1800000000002\n");
                File.Move(temp, path, true);
                Next()();
                Check(JoinPass.Count == 3 && chosenId == 43, "replacement with another profile at the same time is a pick");
                Checks.Game = false;
                File.WriteAllText(path, "44 1800000000003\n");
                Next()();
                Check(JoinPass.Count == 3, "no poll after game exit");
                Checks.Game = true;
                Checks.Skyrim = false;
                File.WriteAllText(path, "45 1800000000004\n");
                Next()();
                Check(JoinPass.Count == 3, "a browser helper cannot start a join");
                Checks.Skyrim = true;
                playing = false;
                File.WriteAllText(path, "45 1800000000005\n");
                Next()();
                Check(JoinPass.Count == 3, "the launcher has ended this game");
                playing = true;
                quitting = true;
                File.WriteAllText(path, "45 1800000000006\n");
                Next()();
                Check(JoinPass.Count == 3, "a closing launcher does not request a pass");
                quitting = false;
                File.WriteAllText(path, "46 1800000000005\n");
                var old = Next();
                StopChoiceWatch();
                StartChoiceWatch();
                old();
                Check(JoinPass.Count == 3, "a posted read from a previous session is inert");
                StopChoiceWatch();
                Chars.ChoiceFile = Path.Combine(args[0], "missing", "thornswood-choice.txt");
                StartChoiceWatch();
                Check(choiceWatch == null, "a missing folder leaves the timer in charge");
                Chars.ChoiceFile = path;
                File.WriteAllText(path, "47 1800000000006\n");
                Drain(); PollChoice();
                Check(JoinPass.Count == 4 && chosenId == 47, "the timer covers a missed notification");
            }
            finally { StopChoiceWatch(); }
        }
    }
}
"@
$dll = Build-LauncherCode -Exe -Main 'Thornswood.Shell' -Source $driver
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-choice-' + [Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratch)
try {
    Invoke-LauncherExe $dll $scratch
    if ($LASTEXITCODE -ne 0) { throw 'Choice watcher checks failed.' }
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
