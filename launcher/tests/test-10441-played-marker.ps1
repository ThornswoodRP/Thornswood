# Run the marker write from PlayAsync in a scratch profile, without starting a client.
[CmdletBinding()]
param([string]$Repo = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))

$ErrorActionPreference = 'Stop'
. (Join-Path $Repo 'tests/Launcher-Csc.ps1')
$app = Join-Path $Repo 'launcher/app'
$play = [IO.File]::ReadAllText((Join-Path $app 'ShellPlay.cs'))
$start = $play.IndexOf('Process.Start(psi);', [StringComparison]::Ordinal)
if ($start -lt 0) { throw 'Play no longer starts the game at the expected call.' }
$step = [regex]::Match($play.Substring($start), '(?s)Presence\.Start\([^\n]*\n(?<write>.*?)\bplayStartedAt\s*=\s*Stopwatch\.GetTimestamp\(')
if (!$step.Success) { throw 'Could not locate the step between presence and the play clock.' }

$driver = @'
using System;
using System.IO;
using System.Globalization;

namespace Thornswood
{
    static class Steam { public static string SkyrimPath() => ""; }
    static class Swallow
    {
        public static Exception Error;
        public static void Note(string where, Exception ex) { Error = ex; }
    }

    static class CheckPlayed
    {
        static bool PlayStep()
        {
            __WRITE__
            return true;
        }

        static int passed;

        static void Check(bool ok, string what)
        {
            if (!ok) throw new Exception(what);
            Console.WriteLine("PASS  " + what);
            passed++;
        }

        static void Main(string[] args)
        {
            Paths.Init(args[0]);
            string profile = Path.Combine(args[0], "Profile");
            Directory.CreateDirectory(profile);
            string flag = Path.Combine(profile, "played.flag");
            Check(Paths.PlayedFile == flag, "Play uses the selected profile");
            foreach (bool replace in new[] { false, true })
            {
                if (replace) File.WriteAllText(flag, "old session");
                DateTime before = DateTime.UtcNow;
                bool continued = PlayStep();
                DateTime after = DateTime.UtcNow;
                string stamp = File.ReadAllText(flag);
                DateTime time;
                Check(continued && Swallow.Error == null &&
                    DateTime.TryParseExact(stamp, "o", CultureInfo.InvariantCulture,
                        DateTimeStyles.RoundtripKind, out time) &&
                    time.Kind == DateTimeKind.Utc && time >= before && time <= after,
                    replace ? "Play replaces the old time" : "First Play records the current UTC time");
            }

            // A directory at the file path refuses a write even when CI runs as root.
            File.Delete(flag);
            Directory.CreateDirectory(flag);
            Check(PlayStep() && Swallow.Error is IOException or UnauthorizedAccessException,
                "Play continues after a refused write and records the exception");
            Check(Directory.Exists(flag) && Directory.GetFileSystemEntries(profile).Length == 1,
                "The refusal leaves the directory in place and no extra marker");
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
'@
$driver = $driver.Replace('__WRITE__', $step.Groups['write'].Value)
$dll = Build-LauncherCode -Exe -Source $driver -File (Join-Path $app 'Paths.cs')
$playedScratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-played-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($playedScratch)
try {
    Invoke-LauncherExe $dll $playedScratch
    if ($LASTEXITCODE -ne 0) { throw "Played marker check failed ($LASTEXITCODE)." }
} finally {
    Remove-Item -LiteralPath $playedScratch -Recurse -Force
}
