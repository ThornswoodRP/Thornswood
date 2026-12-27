<#
  test-6448-skse-version.ps1

      pwsh -NoProfile -File .\tests\test-6448-skse-version.ps1

  Issue #6448. The Script Extender row on the Play page and Diagnostics said
  "skse64 2.2.6" whatever was in the game folder: its only check was whether
  skse64_1_6_1170.dll was there, and the version was a fixed string. The
  collection installs 2.2.8 (Ops issues/6429.md, the runtime on One).

  SKSE builds its runtime with skse_version.rc, whose FILEVERSION is 0, then
  its major, minor and beta numbers (2.2.8 is 0.2.2.8). Since #6448 the row
  reads that from the file. This proves, on the shipped Checks.cs:

    1. a runtime that says 0.2.2.8 reads "skse64 2.2.8", and one that says
       0.2.2.6 reads "skse64 2.2.6", so the detail follows the file;
    2. a file with no version in it, or one that is not a program at all, is
       green but says its version is not readable, never a number;
    3. no runtime, or no game folder yet, is red and says the file is not
       found, never a version;
    4. Checks.All adds this row, and Checks.cs names no fixed SKSE version.

  The fake runtimes are assemblies built the way the launcher builds
  (tests\Launcher-Csc.ps1) with the file version under test, which
  FileVersionInfo reads on Windows and Linux alike, as test-address-library
  does for SkyrimSE.exe.

  Read only apart from files under its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
$Repo = Split-Path -Parent $PSScriptRoot
$checksSrc = [IO.File]::ReadAllText((Join-Path $Repo 'launcher/app/Checks.cs'))

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
  if ($cond) { $script:pass++; Write-Host "PASS  $what" }
  else       { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
  Write-Host ''
  Write-Host "$script:pass passed, $script:fail failed"
  if ($script:fail) { exit 1 } else { exit 0 }
}

# From the start of $at to the brace that closes the first block after it.
function Lift([string]$src, [int]$at) {
  if ($at -lt 0) { return $null }
  $open = $src.IndexOf('{', $at)
  if ($open -lt 0) { return $null }
  $depth = 0
  for ($i = $open; $i -lt $src.Length; $i++) {
    if ($src[$i] -eq [char]'{') { $depth++ }
    elseif ($src[$i] -eq [char]'}') { $depth--; if ($depth -eq 0) { return $src.Substring($at, $i - $at + 1) } }
  }
  return $null
}

$m = [regex]::Match($checksSrc, '(?m)^[ \t]*class Check[ \t]*\r?$')
$checkClass = if ($m.Success) { Lift $checksSrc $m.Index } else { $null }
$row = Lift $checksSrc $checksSrc.IndexOf('public static Check ScriptExtenderRow(')
$ver = Lift $checksSrc $checksSrc.IndexOf('public static string ScriptExtenderVersion(')
Yes 'Checks.cs has class Check, ScriptExtenderRow and ScriptExtenderVersion' ($checkClass -and $row -and $ver)
if (-not ($checkClass -and $row -and $ver)) { Done }

$root = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-6448-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $root

# A game folder whose skse64_1_6_1170.dll says this file version, or holds
# text that is not a program, or is not there.
function New-Game([string]$label, [string]$version, [switch]$NotAProgram, [switch]$NoRuntime) {
  $game = Join-Path $root $label
  $null = New-Item -ItemType Directory -Force -Path $game
  $dll = Join-Path $game 'skse64_1_6_1170.dll'
  if ($NoRuntime) { return $game }
  if ($NotAProgram) { [IO.File]::WriteAllText($dll, 'not a program'); return $game }
  $attr = if ($version) { '[assembly: System.Reflection.AssemblyFileVersion("' + $version + '")] ' } else { '' }
  $built = Build-LauncherCode -Source ($attr + 'class FakeScriptExtender { }') -Property @{ GenerateAssemblyInfo = 'false' }
  Copy-Item -LiteralPath $built -Destination $dll -Force
  return $game
}

try {
  $lifted = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
namespace TsTest6448
{
    public static class Swallow
    {
        public static readonly List<Exception> Noted = new List<Exception>();
        public static void Note(string where, Exception e) { Noted.Add(e); }
    }

    public $checkClass

    public static class Checks
    {
        $row

        $ver
    }
}
"@
  $null = Add-LauncherType -Source $lifted

  # ---- 1. the version the file says ---------------------------------------
  foreach ($c in @(@{ V = '0.2.2.8'; Says = 'skse64 2.2.8' }, @{ V = '0.2.2.6'; Says = 'skse64 2.2.6' }, @{ V = '0.2.3.1'; Says = 'skse64 2.3.1' })) {
    $r = [TsTest6448.Checks]::ScriptExtenderRow((New-Game ('v' + $c.V) $c.V))
    Write-Host ('      ' + $c.V + ': ' + $r.Detail)
    Yes ('a runtime that says ' + $c.V + ' is green and reads "' + $c.Says + '"') ($r.Ok -and $r.Name -eq 'Script Extender' -and $r.Detail -eq $c.Says)
  }

  # ---- 2. no version in it ------------------------------------------------
  $r = [TsTest6448.Checks]::ScriptExtenderRow((New-Game 'none' ''))
  Write-Host ('      no version: ' + $r.Detail)
  Yes 'a runtime with no version in it is green and says so, naming no number' ($r.Ok -and $r.Detail -eq 'installed, version not readable')
  $r = [TsTest6448.Checks]::ScriptExtenderRow((New-Game 'text' '' -NotAProgram))
  Write-Host ('      not a program: ' + $r.Detail)
  Yes 'a runtime that is not a program says its version is not readable, without throwing' ($r.Ok -and $r.Detail -eq 'installed, version not readable')
  Yes '  and a version that is not SKSE''s own shape, 1.6.1170.0, is not read as one' (
    [TsTest6448.Checks]::ScriptExtenderVersion((Join-Path (New-Game 'game-shaped' '1.6.1170.0') 'skse64_1_6_1170.dll')) -eq 'installed, version not readable')

  # ---- 3. not there -------------------------------------------------------
  $r = [TsTest6448.Checks]::ScriptExtenderRow((New-Game 'gone' '' -NoRuntime))
  Yes 'no runtime: red, "skse64_1_6_1170.dll not found", and it shuts Play as before' (
    -not $r.Ok -and $r.Detail -eq 'skse64_1_6_1170.dll not found' -and $r.Problem -eq 'Script Extender missing' -and $r.Blocks)
  $r = [TsTest6448.Checks]::ScriptExtenderRow($null)
  Yes 'no game folder yet: red and not found, without throwing' (-not $r.Ok -and $r.Detail -eq 'skse64_1_6_1170.dll not found')

  # ---- 4. how the launcher uses it ----------------------------------------
  $all = Lift $checksSrc $checksSrc.IndexOf('public static List<Check> All(Config cfg, int collectionRevision = -1)')
  Yes 'Checks.All adds ScriptExtenderRow for the game the other rows read' ($all -and $all.Contains('l.Add(ScriptExtenderRow(game));'))
  $code = [regex]::Replace($checksSrc, '(?m)^\s*//.*$', '')
  Yes 'Checks.cs code, comments aside, names no fixed script extender version ("skse64 2.")' (-not [regex]::IsMatch($code, '"skse64 \d'))
}
finally {
  try { Remove-Item -Recurse -Force $root -ErrorAction Stop } catch { }
}
Done
