<#
  test-4954-clock-change-spans.ps1

      pwsh -NoProfile -File .\tests\test-4954-clock-change-spans.ps1

  #4954: the launcher timed how long things took by subtracting one
  DateTime.Now from another (or from a local file or process time), and local
  time jumps when the clocks change. On the night they go back, a session
  from 1:30 AM to the second 1:40 AM ran 70 minutes and was sent to the site,
  added to the install's play time and to the character's as 10. The door's
  five-minute hold after a yes could last 65 minutes. A span is measured on
  the monotonic clock now (Stopwatch), a stored moment is a UTC one, and
  local time is used only to show a time to a person.

    1. No C# under launcher\ subtracts or compares DateTime.Now, subtracts a
       process's local StartTime, or compares a local LastWriteTime.
    2. The spans the issue names are on the monotonic clock: the door's hold,
       the session's length (the site's, the install's and the character's,
       and the line in the log), and the time a character played before a
       Change character.
    3. The fall-back night: the old arithmetic says 10 minutes for a session
       of 70, and Stats.StoppedPlaying, handed the 70 the monotonic clock
       measured, adds 70.
    4. When it was last played is kept as a UTC moment: StartedPlaying sets
       one, a stats.txt an older launcher wrote in local time with its offset
       is read back to the same moment, and "70 min ago" is said for a play
       70 minutes ago whatever the machine's zone.

  On main 1 and 2 fail, naming each place, and 3 does not compile:
  StoppedPlaying took the session's local start and read DateTime.Now itself.

  HOW. 1 and 2 read the source. 3 and 4 compile the shipped Stats.cs with
  stand-ins for Paths and Swallow, with the .NET SDK the launcher builds with
  (Add-LauncherType, tests\Launcher-Csc.ps1), against a scratch profile in a
  temp folder Get-ScratchDir.ps1 names. 3 reads the night from the zone
  database (America/Denver), not from this machine's own zone. Changes
  nothing outside that folder. Runs everywhere.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'launcher\app'
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Done {
    Write-Host ""
    Write-Host "$($script:pass) passed, $($script:fail) failed"
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}
function Read([string]$rel) { return [IO.File]::ReadAllText((Join-Path $root $rel)) }

# ---- 1. no local-clock span left -------------------------------------------
Write-Host 'local time in a span'
# A line's code, with what follows // taken off, so a comment that names the
# old way is not read as it.
function Code([string]$line) {
    $i = $line.IndexOf('//')
    if ($i -ge 0) { return $line.Substring(0, $i) }
    return $line
}
$rules = @(
    @{ Why = 'DateTime.Now in a subtraction or a comparison'; Re = 'DateTime\.Now\s*[-<>]|(?<!=)[-<>]=?\s*DateTime\.Now\b(?!\s*\.)' },
    @{ Why = 'a process''s local StartTime in a subtraction'; Re = '-\s*\(?[\w.]*\.StartTime\b(?!\s*\.ToUniversalTime)' },
    @{ Why = 'a local LastWriteTime in a comparison'; Re = '\bLastWriteTime\b\s*[<>]|(?<!=)[<>]=?\s*[\w.()]*\bLastWriteTime\b|GetLastWriteTime\([^)]*\)\s*[<>]' }
)
$found = New-Object System.Collections.Generic.List[string]
$launcher = Join-Path $root 'launcher'
$files = @(Get-ChildItem -LiteralPath $launcher -Recurse -File -Filter '*.cs' |
    Where-Object { $_.FullName -notmatch '[\\/](bin|obj)[\\/]' })
foreach ($f in $files) {
    $n = 0
    foreach ($line in [IO.File]::ReadAllLines($f.FullName)) {
        $n++
        $code = Code $line
        foreach ($r in $rules) {
            if ($code -match $r.Re) {
                $found.Add($f.FullName.Substring($root.Length + 1) + ':' + $n + ' ' + $r.Why)
            }
        }
    }
}
Yes ('1. C# read under launcher\ ({0} files)' -f $files.Count) ($files.Count -gt 50)
Yes ('1. nothing times a span on local time' + $(if ($found.Count) { ': ' + ($found -join '; ') } else { '' })) ($found.Count -eq 0)

# ---- 2. the spans the issue names -------------------------------------------
Write-Host ''; Write-Host 'the spans #4954 names'
$door = Read 'launcher\app\Door.cs'
$shell = Read 'launcher\app\Shell.cs'
$chars = Read 'launcher\app\ShellChars.cs'
$play = Read 'launcher\app\ShellPlay.cs'
$stats = Read 'launcher\app\Stats.cs'
Yes '2. the door''s hold after a yes is timed on the monotonic clock' (
    $door -match 'static long clearedAt;' -and
    $door -match 'clearedAt != 0 && Stopwatch\.GetElapsedTime\(clearedAt\)\.TotalSeconds < HoldSeconds' -and
    ([regex]::Matches($door, 'clearedAt = Stopwatch\.GetTimestamp\(\);')).Count -eq 2 -and
    $door -notmatch 'clearedAt = DateTime')
Yes '2. a session starts the monotonic clock, at Play and when one is taken over' (
    $play -match 'playStartedAt = Stopwatch\.GetTimestamp\(\);' -and $shell -match 'playStartedAt = Stopwatch\.GetTimestamp\(\);' -and
    $shell -match 'static long playStartedAt;')
Yes '2. its length goes to the site, the install and the log from that clock' (
    $shell -match 'double ranFor = Stopwatch\.GetElapsedTime\(playStartedAt\)\.TotalMinutes;' -and
    $shell -match 'Stats\.StoppedPlaying\(Stopwatch\.GetElapsedTime\(playStartedAt\)\);' -and
    $shell -match 'Log\("Game closed after " \+ \(int\)Stopwatch\.GetElapsedTime\(playStartedAt\)\.TotalMinutes')
Yes '2. and to the character, at close and at a Change character' (
    $shell -match 'TimeSpan counted = Stopwatch\.GetElapsedTime\(PlayCountedFrom\(\)\);' -and
    $chars -match 'TimeSpan beforeRan = Stopwatch\.GetElapsedTime\(PlayCountedFrom\(\)\);' -and
    $chars -match 'choseAt = Stopwatch\.GetTimestamp\(\);' -and $chars -match 'static long PlayCountedFrom\(\)')
Yes '2. the crash log is looked for since a UTC moment, against UTC file times' (
    $shell -match 'DateTime crashSince = playStartedUtc;' -and $play -match 'playStartedUtc = DateTime\.UtcNow;' -and
    (Read 'launcher\app\CrashDump.cs') -match 'fi\.LastWriteTimeUtc < sinceUtc')
Yes '2. StoppedPlaying is handed the span, and reads no clock itself' (
    $stats -match 'public static void StoppedPlaying\(TimeSpan ran\)' -and $stats -notmatch 'DateTime\.Now')

# ---- 3 and 4. Stats.cs, compiled ---------------------------------------------
Write-Host ''; Write-Host 'Stats.cs'
$cs = (Read 'launcher\app\Stats.cs') -replace 'namespace Thornswood\b', 'namespace Thornswood4954'
$stubs = @'
namespace Thornswood4954
{
    static class Paths { public static string ProfileDir = ""; }
    static class Swallow { public static void Note(string where, System.Exception e) { } }
    public static class Api
    {
        public static void SetProfile(string dir) { Paths.ProfileDir = dir; }
        public static void Reset() { Stats.Sessions = 0; Stats.Minutes = 0; Stats.LastPlayed = System.DateTime.MinValue; Stats.LastUpdate = ""; }
        public static double Minutes() { return Stats.Minutes; }
        public static System.DateTime LastPlayed() { return Stats.LastPlayed; }
        public static void SetLastPlayed(System.DateTime at) { Stats.LastPlayed = at; }
        public static string LastPlayedText() { return Stats.LastPlayedText; }
        public static void Load() { Stats.Load(); }
        public static void Started() { Stats.StartedPlaying(); }
        public static void Stopped(System.TimeSpan ran) { Stats.StoppedPlaying(ran); }
    }
}
'@
$built = $false
try { $null = Add-LauncherType -Source $cs, $stubs; $built = $true }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes "3. Stats.cs compiles with StoppedPlaying taking the span, with the .NET SDK the launcher builds with, C# $LauncherLangVersion" $built
if (-not $built) { Done }
$Api = [type]'Thornswood4954.Api'

$tmp = & (Join-Path $root 'scripts\release\Get-ScratchDir.ps1') ('test-4954-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $Api::SetProfile((Join-Path $tmp 'Profile'))

    # The night the clocks go back in Denver, 1 Nov 2026: 2:00 AM MDT
    # becomes 1:00 AM MST, at 8:00 AM UTC.
    $zone = $null
    foreach ($id in @('America/Denver', 'Mountain Standard Time')) {
        if ($null -eq $zone) { try { $zone = [TimeZoneInfo]::FindSystemTimeZoneById($id) } catch { $zone = $null } }
    }
    Yes '3. the zone database has Mountain time' ($null -ne $zone)
    $startUtc = [datetime]::new(2026, 11, 1, 7, 30, 0, [DateTimeKind]::Utc)
    $endUtc = $startUtc.AddMinutes(70)
    $startLocal = [TimeZoneInfo]::ConvertTimeFromUtc($startUtc, $zone)
    $endLocal = [TimeZoneInfo]::ConvertTimeFromUtc($endUtc, $zone)
    $old = ($endLocal - $startLocal).TotalMinutes
    Yes ("3. a session from {0:h:mm tt} to the second {1:h:mm tt} ran 70 minutes, and local time minus local time says {2}" -f $startLocal, $endLocal, $old) (
        $startLocal.Hour -eq 1 -and $endLocal.Hour -eq 1 -and $old -eq 10)

    $Api::Reset()
    $Api::Stopped(($endUtc - $startUtc))
    Yes ("3. StoppedPlaying adds the 70 the monotonic clock measured ({0})" -f $Api::Minutes()) ($Api::Minutes() -eq 70)
    $Api::Stopped([TimeSpan]::Zero)
    $Api::Stopped([TimeSpan]::FromHours(25))
    Yes '3. and still adds nothing for none, or for more than a day' ($Api::Minutes() -eq 70)

    # ---- 4. when it was last played ---------------------------------------
    $Api::Reset()
    $Api::Started()
    $lp = $Api::LastPlayed()
    Yes ('4. StartedPlaying keeps a UTC moment ({0})' -f $lp.Kind) ($lp.Kind -eq [DateTimeKind]::Utc -and ([DateTime]::UtcNow - $lp).TotalMinutes -lt 1)

    $file = Join-Path (Join-Path $tmp 'Profile') 'stats.txt'
    [IO.File]::WriteAllLines($file, [string[]]@('sessions=1', 'minutes=5.0', 'lastPlayed=2026-11-01T01:30:00.0000000-06:00', 'lastUpdate=1.3.40'))
    $Api::Reset()
    $Api::Load()
    $read = $Api::LastPlayed()
    Yes ("4. a stats.txt written in local time with its offset reads back to the same moment ({0:o})" -f $read) (
        $read.Kind -eq [DateTimeKind]::Utc -and $read -eq [datetime]::new(2026, 11, 1, 7, 30, 0, [DateTimeKind]::Utc))

    $Api::SetLastPlayed([DateTime]::UtcNow.AddMinutes(-70))
    $said = $Api::LastPlayedText()
    Yes ("4. a play 70 minutes ago is said as such ({0})" -f $said) ($said -eq '70 min ago')
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Done
