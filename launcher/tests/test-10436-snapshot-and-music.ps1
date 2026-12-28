# Compile the file operations in Shell with a fixed answer and a silent player.
[CmdletBinding()]
param([string]$Repo = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
$ErrorActionPreference = 'Stop'
. (Join-Path $Repo 'tests/Launcher-Csc.ps1')
$app = Join-Path $Repo 'launcher/app'
$shell = [IO.File]::ReadAllText((Join-Path $app 'Shell.cs'))

function Read-ShellMethod([string]$name) {
    $method = [regex]::Match($shell, "(?s)static (?:async )?void $name\(.*?\n        }")
    if (!$method.Success) { throw "Missing Shell.$name" }
    return $method.Value
}

$driver = @'
using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace Thornswood
{
    static class Paths { public static string ProfileDir, LiveMyGames, Game; }
    static class Files { public static string SkseLogDir => Path.Combine(Paths.LiveMyGames, "SKSE"); }
    static class Swallow { public static void Note(string step, Exception ex) { throw new Exception(step, ex); } }
    static class LauncherLog { public static void Line(string text) { Console.WriteLine(text); } }
    class Config
    {
        public bool CrashSnapshots = true;
        public string CrashSnapshotFolder = "";
        public int MusicVolume = 25;
        public string BuildName = "test", AudioOutputId = "";
    }
    static class Ask
    {
        public enum Icon { Question }
        public static string Answer;
        public static Task<bool> YesNoAsync(string text, string title, Icon icon, string yes, string no, bool waitForOverlay)
        {
            if (Answer != yes && Answer != no) throw new Exception("Unknown choice");
            return Task.FromResult(Answer == yes);
        }
    }
    static class Enforce
    {
        public static bool SetOrAdd(string file, string section, string key, string value, string sep) => throw new NotSupportedException();
        public static bool Set(string file, string key, string value, string sep) => throw new NotSupportedException();
    }
    static class Icons { public static string IconFile() => ""; }
    static class MenuMusic
    {
        public static string Opened;
        public static void Start(string path, double volume, string build, string icon, Action<string> log, string output)
        {
            Opened = path;
        }
    }
    static class Shell
    {
        static Config cfg = new Config();
        static bool askedToUninstall = false;
        class Window { public Action StateChanged; }
        static Window win = new Window();
        static void MusicDecide() {}
        static void Stamp(string line) { Console.WriteLine(line); }
        static void Log(string line) { Console.WriteLine(line); }

        __ASK__
        __MUSIC__

        static int passed;
        static void Check(bool ok, string name)
        {
            if (!ok) throw new Exception(name);
            passed++;
            Console.WriteLine("PASS  " + name);
        }

        static void Main(string[] args)
        {
            Paths.ProfileDir = Directory.CreateDirectory(Path.Combine(args[0], "Profile")).FullName;
            Paths.LiveMyGames = Path.Combine(args[0], "My Games");
            Paths.Game = Path.Combine(args[0], "Game");
            string folder = Directory.CreateDirectory(Path.Combine(args[0], "Kept")).FullName;
            string first = Path.Combine(folder, "crash-2026-12-20-12-00-00.dmp");
            string selected = Path.Combine(folder, "crash-2026-12-21-12-00-00.dmp");
            string log = Path.ChangeExtension(selected, ".log");
            File.WriteAllText(first, "earlier");
            File.WriteAllText(selected, "current");
            File.WriteAllText(log, "report");
            Ask.Answer = "Keep it";
            AskKeepSnapshot(selected, folder);
            Check(File.ReadAllText(first) == "earlier" && File.ReadAllText(selected) == "current" &&
                File.ReadAllText(log) == "report", "Keep it retains both dumps and the log");
            Ask.Answer = "Delete it";
            AskKeepSnapshot(selected, folder);
            Check(!File.Exists(selected) && File.ReadAllText(first) == "earlier" &&
                File.ReadAllText(log) == "report", "Delete it removes only the selected dump");

            string source = Directory.CreateDirectory(Path.Combine(Paths.Game, "Data", "Platform", "UI")).FullName;
            string primary = Path.Combine(source, "thornswood-theme.mp3");
            string alternate = Path.Combine(source, "thornswood-dev-theme.mp3");
            string cache = Path.Combine(Paths.ProfileDir, "Music");
            StartMenuMusic();
            Check(MenuMusic.Opened == null && !Directory.Exists(cache), "no source leaves Profile alone");
            File.WriteAllText(alternate, "fixture A");
            StartMenuMusic();
            Check(MenuMusic.Opened == Path.Combine(cache, Path.GetFileName(alternate)) &&
                File.ReadAllText(MenuMusic.Opened) == "fixture A" && File.ReadAllText(alternate) == "fixture A",
                "Dev fallback uses its own Profile copy");
            File.WriteAllText(primary, "fixture B");
            var originalTime = File.GetLastWriteTimeUtc(primary);
            string target = Path.Combine(cache, Path.GetFileName(primary));
            File.WriteAllText(target, "stale");
            StartMenuMusic();
            Check(MenuMusic.Opened == target && File.ReadAllText(target) == "fixture B",
                "the main file wins and replaces a stale copy");
            File.WriteAllText(target, "modified in Profile");
            Check(File.ReadAllText(primary) == "fixture B" && File.GetLastWriteTimeUtc(primary) == originalTime &&
                File.ReadAllText(alternate) == "fixture A", "the game files stay independent of the copy");
            Console.WriteLine("");
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
'@
$driver = $driver.Replace('__ASK__', (Read-ShellMethod 'AskKeepSnapshot')).Replace('__MUSIC__', (Read-ShellMethod 'StartMenuMusic'))
$driver = $driver.Replace('static async void AskKeepSnapshot', 'static async Task AskKeepSnapshot').Replace('AskKeepSnapshot(selected, folder);', 'AskKeepSnapshot(selected, folder).GetAwaiter().GetResult();')
$files = foreach ($name in 'CrashDump.cs', 'Failure.cs') { Join-Path $app $name }
$dll = Build-LauncherCode -Exe -Source $driver -File $files
$snapshotScratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-snapshot-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($snapshotScratch)
try {
    Invoke-LauncherExe $dll $snapshotScratch
    if ($LASTEXITCODE -ne 0) { throw "File check failed ($LASTEXITCODE)." }
} finally {
    Remove-Item -LiteralPath $snapshotScratch -Recurse -Force
}
