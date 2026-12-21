<#
  test-4746-setup-logs-kept.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4746-setup-logs-kept.ps1

  When setup stops it tells the person to send staff its log (#4746). Each
  run opened Profile\setup-log.txt to write from nothing, so the run after a
  stop wrote over the log staff were asked for. And the stop named
  setup-log.txt and launcher.log whether or not either had been written.

  Holds that InstallWindow.Work opens its log through InstallLog.Open and
  says where the logs are through InstallLog.Where, and drives the real
  InstallLog, built with the .NET SDK the launcher builds with:
    1. two runs one after the other: the second run's log is setup-log.txt
       and the first run's is setup-log-previous.txt, both whole;
    2. a run whose log was never written, with an older setup-log.txt
       still there and no launcher.log: the stop names no file;
    3. only launcher.log there: only it is named;
    4. both written: both are named.
  Then it proves itself: it builds InstallLog.cs again with Open writing
  over the last run's log, as the install did, and holds that 1 fails, by
  its FAIL lines with every check run, never by a throw. Each build's errors
  are read with what it prints (#7905): a throw from the copy used to reach
  the job log after this harness's "0 failed", so a job that another
  harness failed read as though this one had.

  Writes only under its own temp folder. No setup is run.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}

$app = [IO.Path]::Combine($Repo, 'launcher', 'app')
$logPath = Join-Path $app 'InstallLog.cs'
$window = [IO.File]::ReadAllText((Join-Path $app 'InstallWindow.cs'))

# ---- what the install does ----------------------------------------------------
Yes 'the install opens its log through InstallLog.Open, keeping the last run''s' ($window.Contains('logFile = InstallLog.Open(profile);'))
Yes '  and no longer opens setup-log.txt to write over it' (-not $window.Contains('new StreamWriter(log, false'))
Yes 'a stop says where the logs are through InstallLog.Where, with whether this run wrote its own' ($window.Contains('InstallLog.Where(log, written, Paths.LogFileFor(choice.Root))'))
Yes '  and written is set only once the log is open' ($window.IndexOf('written = true;') -gt $window.IndexOf('logFile = InstallLog.Open(profile);') -and $window.IndexOf('logFile = InstallLog.Open(profile);') -gt 0)

Yes 'InstallLog.cs is there' (Test-Path -LiteralPath $logPath)
if (-not (Test-Path -LiteralPath $logPath)) { Done }
$source = [IO.File]::ReadAllText($logPath)
# The line that keeps the last run's log. The copy below is made without it.
$keep = 'if (File.Exists(log)) File.Move(log, Path.Combine(profile, PreviousName), true);'
Yes 'InstallLog.Open moves the last run''s log aside before it opens a new one' ($source.Contains($keep))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('setup-logs-kept-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$driver = @'
using System;
using System.IO;

namespace Thornswood
{
    // What Swallow.cs, built beside InstallLog.cs for Failure's link to the
    // Discord (#4739), needs of Paths.
    static class Paths { public static string LogFile = null; }

    static class LogsTest
    {
        static int fail;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fail++;
        }

        static void Run(string profile, string said)
        {
            using (StreamWriter w = InstallLog.Open(profile)) w.WriteLine(said);
        }

        static int Main(string[] args)
        {
            string dir = args[0];

            // 1. two runs
            string profile = Path.Combine(dir, "twice", "Profile");
            Directory.CreateDirectory(profile);
            Run(profile, "the run that stopped");
            Run(profile, "the run after it");
            string now = Path.Combine(profile, InstallLog.Name), before = Path.Combine(profile, InstallLog.PreviousName);
            Yes("after two runs setup-log.txt is the second run's", File.Exists(now) && File.ReadAllText(now).Trim() == "the run after it");
            Yes("and the first run's is kept beside it, whole", File.Exists(before) && File.ReadAllText(before).Trim() == "the run that stopped");
            Run(profile, "a third run");
            // Read only what is there: the copy built below without the move
            // has no setup-log-previous.txt, and must say FAIL, not throw.
            Yes("a third run keeps the second's, the one just before it", File.Exists(before) && File.ReadAllText(before).Trim() == "the run after it" && File.ReadAllText(now).Trim() == "a third run");

            // 2. no log written: an older one is there, no launcher.log
            string bare = Path.Combine(dir, "bare", "Profile");
            Directory.CreateDirectory(bare);
            string stale = Path.Combine(bare, InstallLog.Name);
            File.WriteAllText(stale, "an earlier run");
            string launcherLog = Path.Combine(bare, "launcher.log");
            string none = InstallLog.Where(stale, false, launcherLog);
            Yes("with no log written this run, the stop names no file", !none.Contains(".txt") && !none.Contains(".log") && !none.Contains(bare));
            Yes("  and says it could not be saved, and to send a screenshot", none.Contains("could not be saved") && none.Contains("screenshot"));

            // 3. only launcher.log
            File.WriteAllText(launcherLog, "what Windows said");
            string one = InstallLog.Where(stale, false, launcherLog);
            Yes("with only launcher.log there, only it is named", one.Contains(launcherLog) && !one.Contains(stale));

            // 4. both
            string both = InstallLog.Where(stale, true, launcherLog);
            Yes("with both written, both are named", both.Contains(stale) && both.Contains(launcherLog));

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

function Build-With([string]$file) {
    # InstallLog's stops name Failure.StaffDiscord (#4739), and Failure writes
    # through Swallow: the real ones are built beside it.
    $with = @($file, (Join-Path $app 'Failure.cs'), (Join-Path $app 'Swallow.cs'))
    try { return Build-LauncherCode -Exe -Main 'Thornswood.LogsTest' -Source $driver -File $with }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" }; return $null }
}

function Run-In([string]$exe, [string]$name) {
    $dir = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    # A native program's error lines are records, not a stop, here.
    $ErrorActionPreference = 'Continue'
    # Its errors too, so a throw is printed here under this run's name and
    # counted, not left for the job log to show after this harness's result
    # as though this harness had failed (#7905).
    $said = @(Invoke-LauncherExe $exe $dir 2>&1 | ForEach-Object { [string]$_ })
    [pscustomobject]@{ Said = $said; Exit = $LASTEXITCODE }
}
function Threw($run) {
    return @($run.Said | Where-Object { $_ -match 'Unhandled exception' }).Count -gt 0
}

$exe = Build-With $logPath
Yes 'InstallLog.cs compiles with the .NET SDK the launcher builds with' ($null -ne $exe)
if (-not $exe) { Done }
$real = Run-In $exe 'Real'
$real.Said | ForEach-Object { Write-Host "   $_" }
Yes 'the real InstallLog keeps both runs'' logs and names only what was written' ($real.Exit -eq 0 -and -not (Threw $real))

# The same driver against Open writing over the last run's log. It must fail.
$copyDir = Join-Path $tmp 'Over-src'
New-Item -ItemType Directory -Force -Path $copyDir | Out-Null
$copy = Join-Path $copyDir 'InstallLog.cs'
[IO.File]::WriteAllText($copy, $source.Replace($keep, ''), (New-Object Text.UTF8Encoding($false)))
$overExe = Build-With $copy
Yes 'InstallLog.cs with Open writing over the last run''s log still compiles' ($null -ne $overExe)
if ($overExe) {
    $r = Run-In $overExe 'Over'
    $r.Said | ForEach-Object { Write-Host "   [Over] $_" }
    Yes 'with the last run''s log written over, this test fails' (($r.Exit -ne 0) -and ($r.Said -contains 'FAIL  and the first run''s is kept beside it, whole'))
    Yes '  by its own FAIL lines, every check run, and not by a throw' ((-not (Threw $r)) -and
        ($r.Said -contains 'FAIL  a third run keeps the second''s, the one just before it') -and
        ($r.Said -contains 'PASS  with both written, both are named'))
}

# Every exe this ran is its own process and has exited, so nothing should
# hold the folder: one that cannot be removed is something still running or
# still open, and is a failure, said with what was left and why.
$left = $null
try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop }
catch { $left = $_.Exception.Message }
Yes ('its scratch folder is removed' + $(if ($left) { ', but ' + $tmp + ' is left: ' + $left } else { '' })) ($null -eq $left)
Done
