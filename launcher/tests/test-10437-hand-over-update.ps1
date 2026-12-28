# Build the update handoff and both automatic retry decisions without starting the UI.
[CmdletBinding()]
param([string]$Repo = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))

$ErrorActionPreference = 'Stop'
. (Join-Path $Repo 'tests/Launcher-Csc.ps1')
$app = Join-Path $Repo 'launcher/app'
$update = [IO.File]::ReadAllText((Join-Path $app 'ShellUpdate.cs'))
$fix = [IO.File]::ReadAllText((Join-Path $app 'ShellScanFix.cs'))

function Read-UpdateMember([string]$signature) {
    $start = $update.IndexOf($signature, [StringComparison]::Ordinal)
    if ($start -lt 0) { throw "Missing $signature" }
    $closing = "`n        }"
    $end = $update.IndexOf($closing, $start, [StringComparison]::Ordinal)
    if ($end -lt 0) { throw "Missing end of $signature" }
    return $update.Substring($start, $end - $start + $closing.Length)
}

$members = @(
    [regex]::Match($update, '(?m)^ +static string HandedFile .*').Value
    [regex]::Match($update, '(?m)^ +static string updateTried .*').Value
    Read-UpdateMember 'static void HandOverUpdate('
    Read-UpdateMember 'static void SayHandedUpdate('
    Read-UpdateMember 'static void UpdateBySelf('
)
$fixDecision = [regex]::Match($fix, '(?s)bool take\s*=\s*pendingLauncher\b[^;]+;')
if (!$fixDecision.Success) { throw 'Missing the automatic update decision at the end of Fix.' }

$driver = @'
using System;
using System.IO;

namespace Thornswood
{
    static class Paths { public static string ProfileDir; }
    static class Velo { public static string LastError() => "apply failed"; }
    static class Updater { public static string Version = "1.0.0"; }
    static class Checks { public static bool GameRunning() => false; }
    static class Swallow { public static void Note(string step, Exception ex) { throw new Exception(step, ex); } }

    static class Shell
    {
        static readonly Settings cfg = new Settings();
        class Settings { public bool AutoUpdate = true; }
        class Offer { public string Version; }
        static Offer pendingLauncher;
        static bool playing = false, updating = false, fixing = false, restartAfterFirstFix = false;
        static bool updatePending = true;
        static int attempts;
        static void UpdateNow() { attempts++; }
        static void Log(string message) { Console.WriteLine(message); }

        __MEMBERS__

        static int passed;

        static void Check(bool ok, string name)
        {
            if (!ok) throw new Exception(name);
            Console.WriteLine("PASS  " + name);
            passed++;
        }

        static void TryBoth(string candidate, bool expected)
        {
            pendingLauncher = new Offer { Version = candidate };
            attempts = 0;
            UpdateBySelf();
            __DECISION__
            Check(attempts == (expected ? 1 : 0) && take == expected,
                "automatic check and Fix " + (expected ? "allow " : "skip ") + candidate);
        }

        static void Main(string[] args)
        {
            Paths.ProfileDir = Directory.CreateDirectory(Path.Combine(args[0], "Profile")).FullName;
            string file = Path.Combine(Paths.ProfileDir, "launcher-update-handed.txt");
            string neighbour = Path.Combine(Paths.ProfileDir, "keep.txt");
            File.WriteAllText(neighbour, "untouched");
            HandOverUpdate("1.0.1");
            Check(File.ReadAllText(file) == "1.0.1", "handed version saved in Profile");
            SayHandedUpdate();
            Check(!File.Exists(file) && updateTried == "1.0.1", "failure consumed on the next start");
            TryBoth("1.0.1", false);
            TryBoth("1.0.2", true);

            updateTried = null;
            SayHandedUpdate();
            Check(updateTried == null, "a further start sees no stale failure");
            HandOverUpdate("1.0.2");
            Updater.Version = "1.0.2";
            SayHandedUpdate();
            Check(!File.Exists(file) && updateTried == null, "successful install clears the handoff");
            HandOverUpdate("1.0.3");
            HandOverUpdate(null);
            Check(!File.Exists(file) && File.ReadAllText(neighbour) == "untouched",
                "a cancelled handoff clears only the marker");
            Console.WriteLine(passed + " passed, 0 failed");
        }
    }
}
'@
$driver = $driver.Replace('__MEMBERS__', ($members -join "`n")).Replace('__DECISION__', $fixDecision.Value)
$dll = Build-LauncherCode -Exe -Source $driver
$handoverScratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-handover-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($handoverScratch)
try {
    Invoke-LauncherExe $dll $handoverScratch
    if ($LASTEXITCODE -ne 0) { throw "Update handoff check failed ($LASTEXITCODE)." }
} finally {
    Remove-Item -LiteralPath $handoverScratch -Recurse -Force
}
