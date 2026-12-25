<#
  test-5690-junction.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5690-junction.ps1

  Junction.Create makes the save folder's junction (Chars.cs) and the
  Windows Skyrim folders' junctions (Swap.cs). When it cannot, it deletes
  the empty folder it made for the link, so the person's own folder can be
  put back under that name (#5690, part of #4351). Nothing compiled
  Junction.cs before, so nothing held that it deletes only the folder it
  made, and only when it made it.

  What it holds, with the shipped launcher\app\Junction.cs built by the .NET
  SDK the launcher builds with (tests\Launcher-Csc.ps1) and run on a scratch
  folder:
    1. a new junction: the link is made, reads the target's files, and the
       target is unchanged;
    2. an existing folder with a file in it is not made a link, and keeps
       its file;
    3. a junction that fails on a name that was not there says why in
       Windows' words, with no second try through cmd's mklink (#8238), and
       removes the folder it made for it, and nothing beside it;
    4. a junction that fails on an empty folder that was already there
       leaves that folder where it was.

  Junctions are Windows' own, so the driver runs on Windows only; elsewhere
  it is built and then prints SKIP, which is not a pass. Writes only its
  scratch folder, and removes it, beyond the build Launcher-Csc.ps1 keeps
  under out\harness.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host ("FAIL  $what" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.IO;
using Thornswood;

namespace Thornswood
{
    // Stand in for launcher\app\Swallow.cs and Failure.cs: this driver has no
    // launcher.log, and only needs the reason as text.
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("note: " + where + ": " + e.Message); } }
    static class Failure { public static string Why(string where, Exception e) { return where + ": " + e.Message; } }
}

static class JunctionDriver
{
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    static int Main(string[] a)
    {
        string root = a[0];
        string target = Path.Combine(root, "target");
        Directory.CreateDirectory(target);
        File.WriteAllText(Path.Combine(target, "save.ess"), "target bytes");
        string beside = Path.Combine(root, "beside.txt");
        File.WriteAllText(beside, "beside bytes");
        // Longer than a junction's names can hold, so Set refuses it.
        string tooLong = root;
        for (int i = 0; i < 42; i++) tooLong = Path.Combine(tooLong, new string((char)('a' + i % 26), 200));
        string why;

        string link = Path.Combine(root, "new-link");
        bool ok = Junction.Create(link, target, out why);
        Yes("1. a new junction is made", ok && Junction.IsLink(link), why);
        Yes("1. it reads the target's files", File.Exists(Path.Combine(link, "save.ess")) && File.ReadAllText(Path.Combine(link, "save.ess")) == "target bytes", null);
        Yes("1. and the target is a plain folder still", !Junction.IsLink(target) && File.ReadAllText(Path.Combine(target, "save.ess")) == "target bytes", null);

        string full = Path.Combine(root, "own-folder");
        Directory.CreateDirectory(full);
        File.WriteAllText(Path.Combine(full, "mine.ess"), "own bytes");
        ok = Junction.Create(full, target, out why);
        Yes("2. a folder with a file in it is not made a link", !ok && !Junction.IsLink(full), why);
        Yes("2. and keeps its file", Directory.Exists(full) && File.ReadAllText(Path.Combine(full, "mine.ess")) == "own bytes", null);

        string made = Path.Combine(root, "failed-link");
        ok = Junction.Create(made, tooLong, out why);
        Yes("3. a junction that fails says why, in Windows' words alone with no second try through cmd (#8238)", !ok && !string.IsNullOrEmpty(why) && why.IndexOf("mklink", StringComparison.OrdinalIgnoreCase) < 0, why);
        Yes("3. the folder it made for it is gone", !Directory.Exists(made) && !File.Exists(made), null);
        Yes("3. and nothing beside it changed", File.ReadAllText(beside) == "beside bytes" && File.ReadAllText(Path.Combine(target, "save.ess")) == "target bytes" && Directory.Exists(full), null);

        string empty = Path.Combine(root, "empty-folder");
        Directory.CreateDirectory(empty);
        ok = Junction.Create(empty, tooLong, out why);
        Yes("4. a junction that fails on a folder already there says why", !ok && !string.IsNullOrEmpty(why), why);
        Yes("4. and leaves that folder where it was", Directory.Exists(empty) && !Junction.IsLink(empty), null);
        return failed > 0 ? 1 : 0;
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'Junction.cs'))
    Yes 'the shipped Junction.cs builds with a driver' $true
} catch { Yes 'the shipped Junction.cs builds with a driver' $false $_.Exception.Message }
if (-not $dll) { Done }

if (-not $OnWindows) {
    Write-Host 'SKIP  1 to 4, Junction.Create run on a scratch folder: a junction is an NTFS reparse point made through kernel32, so it runs on Windows only'
    Done
}

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-5690-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $out = @(Invoke-LauncherExe $dll $tmp 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    foreach ($l in $out) {
        if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
        elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
        else { Write-Host "      $l" }
    }
    Yes 'the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -match '^FAIL  ' }).Count -gt 0) ($out -join ' / ')
}
finally {
    # The junction goes as a link, so nothing behind it is touched.
    $link = Join-Path $tmp 'new-link'
    if (Test-Path -LiteralPath $link) { [IO.Directory]::Delete($link) }
    Remove-Item -LiteralPath $tmp -Recurse -Force
}

Done
