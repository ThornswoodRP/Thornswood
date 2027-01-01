# #9970. Run the shipped Prepare against a fake account and scratch folders.
# No launcher window, game, real saves, sign-in or network.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')
. (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests/Launcher-Csc.ps1')
$driver = @"
using System;
using System.IO;
using System.Text.Json;

namespace Thornswood
{
    class Config {}
    static class Paths { public static string ProfileDir, Game; }
    static class Files { public static string SaveDir; }
    static class Swallow { public static void Note(string where, Exception ex) { Console.WriteLine(where); } }
    static class Failure { public static string Why(string where, Exception ex) => ex.Message; }
    static class AutoJoin
    {
        public static int Selected;
        public static void SetChooseAtMenu(int id) { Selected = id; }
    }
    static class Roster
    {
        public class Row { public string Name, Race = "", Trade = "", Town = "", Where = "", Preview = ""; }
        public static void Refresh(Config cfg) {}
        public static Row For(int id) => new Row { Name = "Name " + id };
        public static bool Barred(int id) => false;
        public static bool Dead(int id) => false;
        public static bool Gone(int id, DateTime played) => false;
    }
    static class Discord
    {
        public static bool Linked = true;
        public static string Ticket = "scratch", Channel = "dev", Site = "https://example.invalid", LastFailure = "";
        public static string Escape(string s) => s;
        public static int PostJson(string url, string body, out string reply)
        {
            reply = """{"chars":[{"id":88,"slot":2,"played":1765010101000},{"id":77,"slot":1,"played":1765010100000}],"slots":3,"spare":99}""";
            return 200;
        }
    }
    static class PrepareTest
    {
        static int passed;

        static void Check(bool okay, string what)
        {
            if (!okay) throw new InvalidOperationException(what);
            Console.WriteLine("PASS  " + what);
            passed++;
        }

        public static void Main(string[] args)
        {
            string root = args[0];
            Paths.Game = Path.Combine(root, "Game");
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Files.SaveDir = Path.Combine(root, "MyGames", "Saves");
            string own = Path.Combine(Chars.Home, "saves");
            string ini = Path.Combine(Paths.Game, @"Data\SKSE\Plugins\SkyrimPlatform.ini");
            string platform = Path.Combine(Paths.Game, @"Data\Platform");
            Directory.CreateDirectory(own);
            Directory.CreateDirectory(Files.SaveDir);
            Directory.CreateDirectory(platform);
            Directory.CreateDirectory(Path.GetDirectoryName(ini));
            File.WriteAllText(ini, "[Other]\nKeep = yes\n[Browser]\nBackendName = old\n");
            File.WriteAllText(Path.Combine(Files.SaveDir, "mine.ess"), "my save");
            File.WriteAllText(Path.Combine(Files.SaveDir, "mine.skse"), "my companion");
            File.WriteAllText(Path.Combine(own, "mine.ess"), "another save");
            File.WriteAllText(Path.Combine(own, "TESMODPLATFORM-old.ess"), "old save");
            File.WriteAllText(Path.Combine(own, "TESMODPLATFORM-old.skse"), "old companion");
            File.WriteAllText(Path.Combine(platform, "thornswood-choice.txt"), "99");
            File.WriteAllText(Path.Combine(platform, "thornswood-forget.txt"), "88");
            var cfg = new Config();
            Discord.Linked = false;
            bool stopped = false;
            try { Chars.Prepare(cfg); }
            catch (Exception ex) { stopped = ex.Message.Contains("Connect Discord"); }
            Check(stopped && File.ReadAllText(Path.Combine(Files.SaveDir, "mine.ess")) == "my save",
                  "A missing account stops Play before moving a save");
            Discord.Linked = true;
            Chars.Prepare(cfg);
            string backup = Directory.GetDirectories(Path.GetDirectoryName(Files.SaveDir), "Saves-before-*")[0];
            Check(File.ReadAllText(Path.Combine(backup, "mine.ess")) == "my save" &&
                  File.ReadAllText(Path.Combine(backup, "mine.skse")) == "my companion",
                  "Personal saves and companions are kept together");
            Check(Junction.IsLink(Files.SaveDir) && File.ReadAllText(Path.Combine(Files.SaveDir, "mine.ess")) == "another save",
                  "The live saves folder now points at the separate character saves");
            Check(Directory.GetFiles(own, "TESMODPLATFORM-*").Length == 0, "Neither stale platform save survives");
            Check(!File.Exists(Path.Combine(platform, "thornswood-choice.txt")) &&
                  !File.Exists(Path.Combine(platform, "thornswood-forget.txt")), "Last session's requests are cleared");
            var list = JsonDocument.Parse(File.ReadAllText(Path.Combine(platform, "thornswood-characters.json"))).RootElement;
            var rows = list.GetProperty("characters");
            Check(rows.GetArrayLength() == 2 && rows[0].GetProperty("profileId").GetInt32() == 77 &&
                  rows[1].GetProperty("name").GetString() == "Name 88" && list.GetProperty("slots").GetInt32() == 3 &&
                  list.GetProperty("spare").GetInt32() == 99 && list.GetProperty("last").GetInt32() == 88 &&
                  AutoJoin.Selected == 88, "The slot order, last played character and spare reach the menu");
            string settings = File.ReadAllText(ini);
            Check(settings.Contains("Keep = yes") && settings.Contains("BackendName = tilted") &&
                  !settings.Contains("BackendName = old"), "Only the browser setting changes");
            Chars.Prepare(cfg);
            Check(Directory.GetDirectories(Path.GetDirectoryName(Files.SaveDir), "Saves-before-*").Length == 1 &&
                  File.ReadAllText(Path.Combine(backup, "mine.ess")) == "my save" &&
                  File.ReadAllText(Path.Combine(own, "mine.ess")) == "another save", "A second Play preserves both sets");
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
"@
$app = Join-Path (Split-Path -Parent $PSScriptRoot) app
$real = @('Chars.cs', 'WholeFile.cs', 'Junction.cs') | ForEach-Object { Join-Path $app $_ }
$dll = Build-LauncherCode -Exe -Main 'Thornswood.PrepareTest' -Source $driver -File $real
if (-not $OnWindows) { Write-Host 'SKIP  the Saves folder link uses a Windows junction'; Write-Host '0 passed, 0 failed, 1 skipped'; exit 0 }
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-chars-9970-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
try {
    Invoke-LauncherExe $dll $work
    if ($LASTEXITCODE -ne 0) { throw 'Character preparation failed.' }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
