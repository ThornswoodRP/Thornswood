<#
  test-4370-placed-by-bytes.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4370-placed-by-bytes.ps1

  The launcher puts its shortcut icon beside itself from its own resources
  (Icons.IconFile), and the shortcut check says when it is missing. Both held
  the file there to be the right one when its length matched (#4370), so an
  icon of the same size with other bytes in it, damaged on the disk, was kept
  and never written again.

  Holds that both now ask WholeFile.Holds, and drives the real Holds, built
  with the .NET SDK the launcher builds with: the same bytes are held, and a
  copy the same size with one byte changed, a shorter copy and no file are
  not. Then it proves itself: it builds WholeFile.cs again with Holds
  comparing lengths only, as the launcher did, and holds that the same
  driver fails on the same-size copy.

  Writes only under its own temp folder.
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
$wholePath = Join-Path $app 'WholeFile.cs'
$whole = [IO.File]::ReadAllText($wholePath)
$icons = [IO.File]::ReadAllText((Join-Path $app 'Icons.cs'))

# ---- what reads it ----------------------------------------------------------
Yes 'Icons.IconFile writes the icon again unless the file holds its bytes' ($icons.Contains('if (!WholeFile.Holds(want, bytes))'))
Yes 'the shortcut check says so unless the file holds its bytes' ($icons.Contains('if (!WholeFile.Holds(icon, bytes)) l.Add('))
Yes 'and Icons.cs holds no placed file to its length any more' (-not ($icons -match 'Length != bytes\.Length'))

# The line that decides. The copy below is made from it, so it has to be
# there as it is.
$check = 'return File.ReadAllBytes(path).AsSpan().SequenceEqual(bytes);'
Yes 'WholeFile.Holds compares every byte' ($whole.Contains($check))

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('placed-by-bytes-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

$driver = @'
using System;
using System.IO;

namespace Thornswood
{
    static class HoldsTest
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
            var want = new byte[3000];
            for (int i = 0; i < want.Length; i++) want[i] = (byte)(i * 7 + 3);
            string path = Path.Combine(dir, "icon-made-up.ico");

            Yes("no file is not held", !WholeFile.Holds(path, want));

            File.WriteAllBytes(path, want);
            Yes("the same bytes are held", WholeFile.Holds(path, want));

            var same = (byte[])want.Clone();
            same[1500] ^= 0xFF;
            File.WriteAllBytes(path, same);
            Yes("a copy the same size with one byte changed is not held", !WholeFile.Holds(path, want));

            File.WriteAllBytes(path, new byte[100]);
            Yes("a shorter copy is not held", !WholeFile.Holds(path, want));

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

function Build-With([string]$wholeFile) {
    try { return Build-LauncherCode -Exe -Main 'Thornswood.HoldsTest' -Source $driver -File @($wholeFile) }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" }; return $null }
}

function Run-In([string]$exe, [string]$name) {
    $dir = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $said = @(Invoke-LauncherExe $exe $dir)
    [pscustomobject]@{ Said = $said; Exit = $LASTEXITCODE }
}

# The real Holds.
$exe = Build-With $wholePath
Yes 'WholeFile.cs compiles with Holds under the .NET SDK the launcher builds with' ($null -ne $exe)
if (-not $exe) { Done }
$real = Run-In $exe 'Real'
$real.Said | ForEach-Object { Write-Host "   $_" }
Yes 'the real Holds keeps only the same bytes' ($real.Exit -eq 0)

# The same driver against Holds comparing lengths only. It must fail.
$copyDir = Join-Path $tmp 'Length-src'
New-Item -ItemType Directory -Force -Path $copyDir | Out-Null
$copy = Join-Path $copyDir 'WholeFile.cs'
[IO.File]::WriteAllText($copy, $whole.Replace($check, 'return new FileInfo(path).Length == bytes.Length;'), (New-Object Text.UTF8Encoding($false)))
$lenExe = Build-With $copy
Yes 'WholeFile.cs with Holds comparing lengths only still compiles' ($null -ne $lenExe)
if ($lenExe) {
    $r = Run-In $lenExe 'Length'
    $r.Said | ForEach-Object { Write-Host "   [Length] $_" }
    Yes 'with Holds comparing lengths only, this test fails on the same-size copy' (($r.Exit -ne 0) -and ($r.Said -contains 'FAIL  a copy the same size with one byte changed is not held'))
}

# Every exe this ran is its own process and has exited, so nothing should
# hold the folder: one that cannot be removed is something still running or
# still open, and is a failure, said with what was left and why.
$left = $null
try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop }
catch { $left = $_.Exception.Message }
Yes ('its scratch folder is removed' + $(if ($left) { ', but ' + $tmp + ' is left: ' + $left } else { '' })) ($null -eq $left)
Done
