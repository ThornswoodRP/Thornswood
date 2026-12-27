<#
  test-7582-crash-snapshot.ps1

      pwsh -NoProfile -File .\tests\test-7582-crash-snapshot.ps1

  WHY THIS EXISTS. Issue #7582. On 29 Nov a tester's game crashed with crash
  snapshots turned on. Crash Logger wrote its crash log, and in it "Failed to
  write minidump": the snapshot's file it began was left beside the log, 0
  bytes. The launcher saw a file there and said "A full crash snapshot was
  saved ... 0 MB", and asked whether to keep it. The tester was right that no
  snapshot was saved.

  What it checks, on launcher\app\CrashDump.cs as it ships, compiled with
  stand-ins for the classes it calls (Files, Paths, Swallow, Failure,
  Enforce, Config) by the .NET SDK the launcher builds with
  (tests\Launcher-Csc.ps1), against a scratch SKSE folder:
    1. a crash log that says the write failed, with its empty file: the line
       says no snapshot was written, names the drive's free room, says the
       file was deleted, and no snapshot is handed on to ask about; the file
       is gone;
    2. an empty file with no such line: the same;
    3. a crash log that says the write failed beside a file with bytes in it
       (cut short): no offer, but leave the bytes beside the log;
    4. a whole snapshot: said as saved, with its size, and handed on;
    5. no snapshot, and snapshots off: the crash line alone, as before;
    6. NotWritten itself, for each of those.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Done {
    Write-Host ''
    Write-Host "$($script:pass) passed, $($script:fail) failed"
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$src = [IO.File]::ReadAllText((Join-Path $root 'launcher/app/CrashDump.cs'))
Yes 'CrashDump.cs has NotWritten' ($src.Contains('internal static string NotWritten(string crashLogText, long? dmpBytes)'))
Yes '  and AfterSession asks it before a snapshot is said as saved' ($src.IndexOf('NotWritten(ReadShared(log.FullName), dmpBytes)') -ge 0 -and
    $src.IndexOf('NotWritten(ReadShared(log.FullName), dmpBytes)') -lt $src.IndexOf('" A full crash snapshot was saved: "'))

$ns = 'CrashSnap' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$cs = $src -replace 'namespace Thornswood\b', "namespace $ns"
$stubs = @'
namespace __NS__
{
    static class Files { public static string SkseLogDir = ""; }
    static class Paths { public static string Game = ""; public static string ProfileDir = ""; }
    public class Config { public bool CrashSnapshots; public string CrashSnapshotFolder = ""; }
    static class Swallow { public static void Note(string where, System.Exception e) { } }
    static class Failure { public static string Why(string where, System.Exception e) { return e.Message; } }
    static class Enforce
    {
        public static bool Set(string file, string key, string value, string sep) { return false; }
        public static bool SetOrAdd(string file, string section, string key, string value, string sep) { return false; }
    }
    public static class Api
    {
        public static string NotWritten(string text, long bytes) { return CrashDump.NotWritten(text, bytes); }
        // AfterSession's line, then a tab, then the snapshot it hands on ("" for none).
        public static string After(string skse, bool want)
        {
            Files.SkseLogDir = skse;
            string snap;
            string line = CrashDump.AfterSession(System.DateTime.Now.AddHours(-1), want, "", out snap);
            return (line ?? "") + "\t" + (snap ?? "");
        }
    }
}
'@ -replace '__NS__', $ns

$api = $null
try {
    $asm = Add-LauncherType -Source $cs, $stubs
    $api = $asm.GetType($ns + '.Api')
} catch {
    Write-Host ('CrashDump.cs did not compile: ' + $_.Exception.Message)
}
Yes 'CrashDump.cs compiles with the launcher''s SDK and its stand-ins' ($null -ne $api)
if ($null -eq $api) { Done }

# ---- NotWritten --------------------------------------------------------------------------
$failedText = "Crash Logger SSE AE VR v1.25.0`nFailed to write minidump to: %USERPROFILE%\Documents\My Games\Skyrim Special Edition\SKSE\crash-2026-11-29-10-48-14.dmp`n"
$fine = "Crash Logger SSE AE VR v1.25.0`nUnhandled exception `"EXCEPTION_BREAKPOINT`" at 0x7FFB libcef.dll`n"
Yes 'the crash log says the write failed: not written' ($api::NotWritten($failedText, 0).Contains('says the write failed'))
Yes '  even with bytes in the file it began' ($null -ne $api::NotWritten($failedText, 4096))
Yes 'an empty file with no such line: not written' ($api::NotWritten($fine, 0).Contains('is empty'))
Yes 'a file that would not read: not written' ($null -ne $api::NotWritten($fine, -1))
Yes 'a whole snapshot: written (null)' ($null -eq $api::NotWritten($fine, 4096))
Yes 'a crash log that would not read, with a whole file: written (null)' ($null -eq $api::NotWritten($null, 4096))

# ---- AfterSession, on a scratch SKSE folder ----------------------------------------------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-7582-' + [Guid]::NewGuid().ToString('N'))
try {
    function New-Crash([string]$name, [string]$log, [long]$dmpBytes) {
        $dir = Join-Path $tmp $name
        $null = New-Item -ItemType Directory -Force -Path $dir
        [IO.File]::WriteAllText((Join-Path $dir 'crash-2026-11-29-10-48-14.log'), $log)
        if ($dmpBytes -ge 0) {
            $fs = [IO.File]::Create((Join-Path $dir 'crash-2026-11-29-10-48-14.dmp'))
            if ($dmpBytes -gt 0) { $fs.SetLength($dmpBytes) }
            $fs.Dispose()
        }
        return $dir
    }
    function Split-After([string]$r) { $i = $r.LastIndexOf("`t"); return @($r.Substring(0, $i), $r.Substring($i + 1)) }

    $d = New-Crash 'failed-empty' $failedText 0
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'the tester''s case: no snapshot is said as saved' ($line.StartsWith('The game crashed.') -and -not $line.Contains('was saved'))
    Yes '  it says Crash Logger could not write it, and why' ($line.Contains('Crash Logger could not write the full crash snapshot (its crash log says the write failed)'))
    Yes '  with the room left on its drive' ($line -match ' had \d+(\.\d)? (MB|GB) free\.')
    Yes '  the empty file is deleted, and the line says so' (-not (Test-Path -LiteralPath (Join-Path $d 'crash-2026-11-29-10-48-14.dmp')) -and $line.Contains('The file it began was deleted.'))
    Yes '  and no snapshot is handed on to ask about' ($snap -eq '')

    $d = New-Crash 'empty' $fine 0
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'an empty file with no line about it: not saved, and not handed on' ($line.Contains('(the file it began is empty)') -and $snap -eq '' -and -not $line.Contains('was saved'))

    $d = New-Crash 'cut-short' $failedText 65536
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'a file cut short stays on disk without an upload prompt' ($line.Contains('says the write failed') -and $snap -eq '' -and
        (Get-Item -LiteralPath (Join-Path $d 'crash-2026-11-29-10-48-14.dmp')).Length -eq 65536)

    $d = New-Crash 'whole' $fine (3 * 1024 * 1024)
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'a whole snapshot: said as saved, with its size' ($line.Contains('A full crash snapshot was saved: ') -and $line.Contains(', 3 MB.') -and -not $line.Contains('could not write'))
    Yes '  and handed on to ask about' ($snap -ne '' -and (Test-Path -LiteralPath $snap))

    $d = New-Crash 'none' $fine -1
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'no snapshot: the crash line alone' ($line -eq ('The game crashed. Its crash log is crash-2026-11-29-10-48-14.log in ' + $d + '.') -and $snap -eq '')

    $d = New-Crash 'failed-without-file' $failedText -1
    $line, $snap = Split-After ($api::After($d, $true))
    Yes 'a reported failure with no file still explains the failed write' ($line.Contains('says the write failed') -and $snap -eq '' -and -not $line.Contains('deleted'))

    $d = New-Crash 'off' $failedText 0
    $line, $snap = Split-After ($api::After($d, $false))
    Yes 'snapshots off: the crash line alone, the file left as Crash Logger left it' ($line -eq ('The game crashed. Its crash log is crash-2026-11-29-10-48-14.log in ' + $d + '.') -and
        $snap -eq '' -and (Test-Path -LiteralPath (Join-Path $d 'crash-2026-11-29-10-48-14.dmp')))
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Done
