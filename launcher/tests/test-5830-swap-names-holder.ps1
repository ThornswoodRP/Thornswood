<#
  test-5830-swap-names-holder.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5830-swap-names-holder.ps1

  Issue #5830. On 12 Nov test-2019-ship-roots failed on a hosted Windows
  runner: OwnGame.WriteRecord's swap of Profile\OwnGame\files.txt was refused
  ("could not be replaced by" its .new), which Windows does when something
  holds the record open without delete sharing. Nothing in the harness, the
  ship root tool or OwnGame holds files.txt open at the swap (every reader
  is File.ReadAllLines, closed before it returns), and the refusal said
  nothing about who did. So the refusal now names every process Windows
  lists as having the file open at that moment, and the next one says who.

  WHAT IT HOLDS IT TO.
    1. OwnGame.cs: SwapIn's refusal carries Holders(path), which asks
       Windows's own list for the file (NtQueryInformationFile, class 47,
       FileProcessIdsUsingFileInformation), and SwapIn renames once: no
       loop and no sleep around the swap.
    2. WriteRecord and what it calls, lifted out of OwnGame.cs as
       test-2586-atomic-records.ps1 lifts them, compile with the .NET SDK
       the launcher builds with.
    3. On Windows: the record held open by another process without delete
       sharing, WriteRecord is refused, the record is left as it was, and
       the refusal names that process by id and name. Held by this process,
       it names this one and says so. Off Windows this part says SKIP, which
       is not a pass: the Windows gate runs it.

  Nothing outside its own scratch folder is read or written, besides the
  repository's own sources.
#>
[CmdletBinding()]
param([string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's compiler and C# version (#498)
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$App = Join-Path $Repo 'launcher\app'
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

# ---- 1: the refusal names who holds the record ----------------------------------
$og = [IO.File]::ReadAllText((Join-Path $App 'OwnGame.cs')) -replace "`r`n", "`n"
$swap = [regex]::Match($og, '(?s)\n        static void SwapIn\(string next, string path\)\n        \{\n(.*?)\n        \}\n')
Yes 'SwapIn is in OwnGame.cs' $swap.Success
$body = $swap.Groups[1].Value
Yes 'its refusal says the Windows error and who had the record open, Holders(path)' (
    $body -match 'new System\.ComponentModel\.Win32Exception\(err\)\.Message \+ " " \+ Holders\(path\)' -and $body -match 'int err = Marshal\.GetLastWin32Error\(\);')
Yes '  and it renames once: no loop, no sleep, no second MoveFileEx around the swap' (
    ([regex]::Matches($body, 'MoveFileEx\(')).Count -eq 1 -and $body -notmatch '\b(for|while|do)\b' -and $body -notmatch 'Sleep')
$holders = [regex]::Match($og, '(?s)\n        internal static string Holders\(string path\)\n        \{\n.*?\n        \}\n')
Yes 'Holders asks Windows''s own list for the file (class 47) through a handle that shares everything' (
    $holders.Success -and $holders.Value -match 'NtQueryInformationFile\(h, io, buf, len, 47\)' -and $holders.Value -match 'CreateFileW\(path, 0x80, 7,')
Yes '  and names each process by id and name, this one marked' ($holders.Success -and $holders.Value -match '"pid " \+ id \+ " " \+ ProcessName\(id\)' -and $holders.Value -match '\(this process\)')
# A holder that ended before it is named is said in the launcher's words, with
# no exception caught: Windows' list of processes carries each name, so a catch
# that turns Windows' message into the name is never needed (#4633).
$named = [regex]::Match($og, '(?s)\n        static string ProcessName\(long id\)\n        \{\n(.*?)\n        \}\n')
Yes '  and a holder''s name comes from Windows'' list of processes, with no catch and no exception''s words' (
    $named.Success -and $named.Groups[1].Value -match 'Process\.GetProcesses\(\)' -and $named.Groups[1].Value -notmatch '\bcatch\b' -and
    $named.Groups[1].Value -notmatch '\.Message\b' -and $named.Groups[1].Value -match '"\(ended before it could be named\)"')

# ---- 2: WriteRecord, with Holders, compiled ---------------------------------------
$m = [regex]::Match($og, '(?s)\n(        (?:internal )?static void WriteRecord\(string path, IEnumerable<string> lines\)\n        \{\n.*?\n        \}\n.*?private static partial bool MoveFileEx\([^)]*\);\n)')
Yes 'WriteRecord, SwapIn and Holders are one block of OwnGame.cs, with the MoveFileEx they call' ($m.Success -and $m.Groups[1].Value -match 'internal static string Holders\(string path\)')
if (-not $m.Success) { Done }

$work = Join-Path $Scratch ('thornswood-5830-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    $driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace Thornswood
{
    // WriteRecord logs through LauncherLog (launcher/app/Swallow.cs), which
    // this extracted compile unit does not carry, so it is supplied here as
    // the other WriteRecord harnesses do (test-2599-whole-swaps.ps1).
    static class LauncherLog { public static void Line(string text) { Console.WriteLine("LOG " + text); } }

    static partial class HolderTest
    {
__WRITERECORD__

        static int Try(Action a) { try { a(); return 0; } catch (IOException e) { Console.WriteLine(e.Message); return 3; } }

        static int Main(string[] args)
        {
            string mode = args[0], path = args[1];
            var lines = new List<string> { "L|V|1|638650000000000000|Data\\new.esp" };
            if (mode == "write") return Try(delegate { WriteRecord(path, lines); });
            if (mode == "heldhere")
            {
                // Read sharing only: no delete sharing, which the swap needs.
                using (var held = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
                    return Try(delegate { WriteRecord(path, lines); });
            }
            return 2;
        }
    }
}
'@
    $driver = $driver.Replace('__WRITERECORD__', $m.Groups[1].Value.TrimEnd())
    $dll = $null
    try { $dll = Build-LauncherCode -Source $driver -Exe }
    catch { Write-Host ('      ' + $_.Exception.Message) }
    Yes "WriteRecord with Holders compiles with the .NET SDK the launcher builds with, C# $LauncherLangVersion" ($null -ne $dll)
    if (-not $dll) { Done }

    if (-not $OnWindows) {
        Write-Host 'SKIP  3, run: WriteRecord renames through kernel32''s MoveFileEx and Holders asks ntdll, which only Windows has'
        Done
    }

    function Text([string]$p) { if (Test-Path -LiteralPath $p) { return [IO.File]::ReadAllText($p) } else { return $null } }
    $rec = Join-Path $work 'OwnGame\files.txt'
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $rec)
    [IO.File]::WriteAllText($rec, "OLD`r`n")

    # 3a: held by another process. It opens the record for reading with read
    # sharing only, says so, and lets go when its input closes.
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = (Get-Process -Id $PID).Path
    foreach ($a in @('-NoProfile', '-NonInteractive', '-Command',
        ('$f = [IO.File]::Open(''' + $rec.Replace("'", "''") + ''', ''Open'', ''Read'', ''Read''); [Console]::Out.WriteLine(''held''); [Console]::Out.Flush(); $null = [Console]::In.ReadLine(); $f.Close()'))) { $psi.ArgumentList.Add($a) }
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $holder = [Diagnostics.Process]::Start($psi)
    try {
        $ready = $holder.StandardOutput.ReadLine()
        Yes 'another process holds the record open, read sharing only' ($ready -eq 'held')
        $out = (Invoke-LauncherExe $dll @('write', $rec)) -join "`n"
        $code = $LASTEXITCODE
        Write-Host ('      it said: ' + $out)
        Yes ('WriteRecord is refused ({0}) and the record is as it was' -f $code) ($code -eq 3 -and (Text $rec) -eq "OLD`r`n")
        Yes ('  the refusal names the holder: pid {0} {1}' -f $holder.Id, $holder.ProcessName) (
            $out -match 'could not be replaced by' -and $out -match ('Open at that moment in: [^\n]*pid ' + $holder.Id + ' ' + [regex]::Escape($holder.ProcessName) + '\b'))
    } finally {
        $holder.StandardInput.Close()
        $holder.WaitForExit()
        $holder.Dispose()
    }

    # 3b: held by this very process: named, and marked as itself.
    $out = (Invoke-LauncherExe $dll @('heldhere', $rec)) -join "`n"
    $code = $LASTEXITCODE
    Yes ('held by the writer itself: refused ({0}), and named as this process' -f $code) ($code -eq 3 -and $out -match 'pid \d+ [^;\n]*\(this process\)')

    # 3c: let go, the same write goes in.
    $out = (Invoke-LauncherExe $dll @('write', $rec)) -join "`n"
    Yes ('with nothing holding it, the record is replaced ({0})' -f $LASTEXITCODE) ($LASTEXITCODE -eq 0 -and (Text $rec) -eq "L|V|1|638650000000000000|Data\new.esp`r`n" -and -not (Test-Path -LiteralPath ($rec + '.new')))
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
