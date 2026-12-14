<#
  test-4737-setup-log-times.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4737-setup-log-times.ps1

  Issue #4737. When somebody said setup was slow, nothing they could send
  showed which step took the time: Profile\setup-log.txt had no time on its
  lines and no end. Since #4824 the download is the browser's and the unpack
  is Velopack's, both before the install window opens, so this log cannot
  time them; Velopack's own log, %LocalAppData%\velopack\velopack_<app>.log,
  times the unpack, and the setup log now names it.

  This builds the real InstallLog.cs with a driver and holds that:
    1. every line of the log has the time it was said on this PC's clock, a
       blank line stays blank, and each line of a text that runs over several
       has its own time;
    2. the first line gives the date and the clock's UTC offset;
    3. the second names Velopack's log when it is there, and says it was not
       found when it is not, never naming a file that is not there;
    4. the last line says whether setup finished, and how long it took;
    5. InstallWindow writes every log line through that stamp, opens with
       those two lines, and ends with the total, the total in its finally so
       a stop has one too;
    6. the reader of InstallWindow finds nothing in the code before #4737.

  Read only apart from files under its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$app = [IO.Path]::Combine($Repo, 'launcher', 'app')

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

# ---- 5 and 6. what InstallWindow does with it ----------------------------------
# Comment lines out, so a call left only in a comment is not read as code.
function Code([string]$src) { return [regex]::Replace($src, '(?m)^\s*//.*$', '') }
function WindowChecks([string]$window) {
    $w = Code $window
    $log = [regex]::Match($w, 'void Log\(string s\)\s*\{[^}]*\{[^}]*\}[^}]*\}')
    $open = $w.IndexOf('logFile = InstallLog.Open(profile);')
    $opened = $w.IndexOf('logOpened = DateTime.UtcNow;')
    $header = $w.IndexOf('Log(InstallLog.Header(InstallPlace.SetupName, DateTimeOffset.Now));')
    $before = $w.IndexOf('Log(InstallLog.Before(Velo.OwnLog()));')
    $install = $w.IndexOf('Log("Install to "')
    $fin = $w.IndexOf('finally', [Math]::Max(0, $install))
    $took = $w.IndexOf('Log(InstallLog.Took(why == null, DateTime.UtcNow - logOpened));')
    $dispose = $w.IndexOf('logFile?.Dispose();', [Math]::Max(0, $fin))
    return [pscustomobject]@{
        Stamps  = $log.Success -and $log.Value.Contains('logFile.WriteLine(InstallLog.Stamped(DateTime.Now, s));')
        Opens   = $open -ge 0 -and $opened -gt $open -and $header -gt $opened -and $before -gt $header -and $install -gt $before
        Ends    = $fin -gt 0 -and $took -gt $fin -and $dispose -gt $took
    }
}
$window = [IO.File]::ReadAllText((Join-Path $app 'InstallWindow.cs'))
$now = WindowChecks $window
Yes '5. InstallWindow writes every log line with its time (InstallLog.Stamped)' $now.Stamps
Yes '   opens the log with the date and clock, then where the unpack is timed' $now.Opens
Yes '   and ends it in its finally with the total, so a stop has one too' $now.Ends

$old = @'
                lock (logLock) logFile = InstallLog.Open(profile);
                written = true;
                Log("Thornswood Setup, " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture));
                Log("Install to " + choice.Root);
            }
            finally
            {
                lock (logLock)
                {
                    logFile?.Dispose();
                    logFile = null;
                }
            }
        void Log(string s)
        {
            lock (logLock)
            {
                if (logFile != null) logFile.WriteLine(s);
            }
        }
'@
$was = WindowChecks $old
Yes '6. the code before #4737 fails all three' (-not $was.Stamps -and -not $was.Opens -and -not $was.Ends)
$commented = WindowChecks ($window.Replace('                Log(InstallLog.Took(', '                // Log(InstallLog.Took('))
Yes '   and a total left only in a comment is not read as code' (-not $commented.Ends)

# ---- 1 to 4. the real InstallLog ------------------------------------------------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('setup-log-times-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$driver = @'
using System;
using System.IO;

namespace Thornswood
{
    // What Swallow.cs, built beside InstallLog.cs for Failure's link to the
    // Discord (#4739), needs of Paths.
    static class Paths { public static string LogFile = null; }

    static class TimesTest
    {
        static int fail;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fail++;
        }

        static int Main(string[] args)
        {
            string dir = args[0];
            DateTime at = new DateTime(2026, 12, 7, 14, 5, 9);

            // 1. each line
            string one = InstallLog.Stamped(at, "Copying the launcher");
            Console.WriteLine("      " + one);
            Yes("1. a line reads 14:05:09, two spaces, then what was said", one == "14:05:09  Copying the launcher");
            Yes("   a blank line stays blank", InstallLog.Stamped(at, "") == "" && InstallLog.Stamped(at, null) == "");
            string many = InstallLog.Stamped(at, "System.IO.IOException: full\r\n   at Copy()\n   at Run()");
            string[] lines = many.Split(new[] { Environment.NewLine }, StringSplitOptions.None);
            Yes("   each line of a text over three lines has its own time", lines.Length == 3 &&
                lines[0] == "14:05:09  System.IO.IOException: full" && lines[1] == "14:05:09     at Copy()" && lines[2] == "14:05:09     at Run()");
            Yes("   an hour after noon reads 24 hour, never AM or PM", InstallLog.Stamped(new DateTime(2026, 12, 7, 23, 0, 1), "x") == "23:00:01  x");

            // 2. the header
            string mt = InstallLog.Header("Thornswood Setup", new DateTimeOffset(2026, 12, 7, 7, 5, 9, TimeSpan.FromHours(-7)));
            Console.WriteLine("      " + mt);
            Yes("2. the header gives the date and the clock's offset, UTC-07:00", mt == "Thornswood Setup, 2026-12-07. Times are this PC's clock, UTC-07:00.");
            Yes("   UTC+05:30 and UTC+00:00 too", InstallLog.Header("Thornswood Setup", new DateTimeOffset(2026, 12, 7, 7, 5, 9, new TimeSpan(5, 30, 0))).EndsWith("UTC+05:30.") &&
                InstallLog.Header("Thornswood Setup", new DateTimeOffset(2026, 12, 7, 7, 5, 9, TimeSpan.Zero)).EndsWith("UTC+00:00."));

            // 3. Velopack's log
            string vlog = Path.Combine(dir, "velopack_Thornswood.log");
            File.WriteAllText(vlog, "[2026-12-07 14:01:00] [INFO] Extracting");
            string there = InstallLog.Before(vlog);
            Console.WriteLine("      " + there);
            Yes("3. with Velopack's log there, the line names it", there.Contains(vlog));
            string gone = InstallLog.Before(Path.Combine(dir, "nothing.log"));
            Yes("   with it not there, the line says so and names no file", !gone.Contains(dir) && gone.Contains("not found"));
            Yes("   with no path at all, the same, without throwing", InstallLog.Before("") == gone && InstallLog.Before(null) == gone);

            // 4. the end
            Yes("4. finished in 0 seconds", InstallLog.Took(true, TimeSpan.Zero) == "Setup finished in 0 seconds.");
            Yes("   1 second, 59 seconds", InstallLog.Took(true, TimeSpan.FromSeconds(1)) == "Setup finished in 1 second." &&
                InstallLog.Took(true, TimeSpan.FromSeconds(59.2)) == "Setup finished in 59 seconds.");
            Yes("   1 minute 0 seconds, 1 minute 1 second", InstallLog.Took(true, TimeSpan.FromSeconds(60)) == "Setup finished in 1 minute 0 seconds." &&
                InstallLog.Took(true, TimeSpan.FromSeconds(61)) == "Setup finished in 1 minute 1 second.");
            Yes("   a run that did not finish cleanly ended after 62 minutes 5 seconds", InstallLog.Took(false, TimeSpan.FromSeconds(3725)) == "Setup ended after 62 minutes 5 seconds.");
            Yes("   a clock moved back never gives a negative length", InstallLog.Took(true, TimeSpan.FromSeconds(-4)) == "Setup finished in 0 seconds.");

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$exe = $null
# InstallLog's stops name Failure.StaffDiscord (#4739), and Failure writes
# through Swallow: the real ones are built beside it.
try { $exe = Build-LauncherCode -Exe -Main 'Thornswood.TimesTest' -Source $driver -File @((Join-Path $app 'InstallLog.cs'), (Join-Path $app 'Failure.cs'), (Join-Path $app 'Swallow.cs')) }
catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
Yes 'InstallLog.cs builds with the driver, with the .NET SDK the launcher builds with' ($null -ne $exe)
if ($exe) {
    $ErrorActionPreference = 'Continue'
    $said = @(Invoke-LauncherExe $exe $tmp 2>&1 | ForEach-Object { [string]$_ })
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    foreach ($l in $said) {
        if ($l -like 'PASS  *') { $script:pass++ } elseif ($l -like 'FAIL  *') { $script:fail++ }
        Write-Host $l
    }
    Yes 'the driver ran to its end without throwing' ($code -eq 0 -or @($said | Where-Object { $_ -like 'FAIL  *' }).Count -gt 0)
}

try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
Done
