<#
  test-5696-generated-here.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5696-generated-here.ps1

  Issue #5696, part of #4351. launcher\app\GeneratedHere.cs runs before every
  Play and from Fix, and decides whether the animation and body files are
  built on this computer. test-covered-bodies.ps1 read it as text, and the
  compiled harnesses built GeneratedBuild.cs and Generated.cs, never this.

  This builds the launcher with a driver and runs the shipped
  GeneratedHere.Ensure and GeneratedHere.Problem on scratch folders:

    1. the launcher carries its build list (records\generated.json), and
       GeneratedHere reads it with no error;
    2. a game that is not Thornswood's own folder: nothing to build, Ensure
       says nothing and returns nothing, Problem is quiet, nothing written;
    3. own folder, files current against the build list: nothing to build,
       Ensure says nothing and returns nothing, Problem is quiet;
    4. own folder, a built file changed since: a build is needed, Problem
       names the file, and Ensure says why before it builds;
    5. own folder, never built: a build is needed, and with no Skyrim in the
       folder the build fails, Ensure throws GeneratedStop with the build's
       reason, so Play does not start, and Problem still says so.

  A build that succeeds needs Pandora and BodySlide, which
  tests\test-build-generated.ps1 stands in for on Windows, where it runs the
  same GeneratedBuild. Reads the repository; writes only its own folder under
  the temp folder.
#>
[CmdletBinding()]
param([string]$Scratch)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $Repo 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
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
    if ($script:fail) { exit 1 } else { exit 0 }
}

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if ($script:fail) { Done }

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;

namespace Thornswood
{
    static class GeneratedHereTest
    {
        static int fail;
        static void Yes(string what, bool ok)
        {
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what);
            if (!ok) fail++;
        }

        // A scratch install: Paths at it, and the game folder either the
        // launcher's own (Game, with its record of what Vortex deployed) or
        // somewhere else.
        static string Install(string root, bool own)
        {
            Paths.Root = root;
            Paths.LauncherDir = root;
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Paths.Golden = Path.Combine(Paths.ProfileDir, "Default");
            Paths.LocalAD = Path.Combine(Paths.ProfileDir, "LocalAppData");
            Paths.MyGames = Path.Combine(Paths.ProfileDir, "MyGames");
            Paths.Personal = Path.Combine(root, "Your Mods");
            Paths.Collection = false;
            Paths.Game = own ? Path.Combine(root, "Game") : Path.Combine(root, "Steam copy");
            Directory.CreateDirectory(Paths.Game);
            Directory.CreateDirectory(Path.Combine(root, "Game"));
            if (own)
            {
                // The record OwnGame.Active reads, at the path it reads, and
                // at the path Generated reads: one file on Windows, two off it.
                string rec = "1|V|10|1|Data\\meshes\\a.nif\n";
                string under = Generated.Under(root, "Profile\\OwnGame\\files.txt");
                Directory.CreateDirectory(Path.GetDirectoryName(under));
                File.WriteAllText(under, rec);
                File.WriteAllText(Paths.OwnGameRecord(root), rec);
            }
            return root;
        }

        // Files as a build would leave them, with the record of that build.
        static string Built(string root)
        {
            string game = Generated.Under(root, "Game");
            string rel = "Data\\meshes\\actors\\character\\behaviors\\0_master.hkx";
            string p = Generated.Under(game, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(p));
            File.WriteAllText(p, "built");
            var files = new List<GeneratedFile> { new GeneratedFile { Rel = rel, Sha = Generated.FileSha(p) } };
            GeneratedRecord.Write(Generated.RecordPath(root), game, Generated.Inputs(root, GeneratedHere.List), files);
            return p;
        }

        static int Count(string dir)
        {
            return Directory.Exists(dir) ? Directory.GetFiles(dir, "*", SearchOption.AllDirectories).Length : 0;
        }

        static int Main(string[] args)
        {
            string work = args[0];

            // 1. the list
            Yes("1. the launcher carries its build list and reads it with no error",
                GeneratedHere.List != null && GeneratedHere.ListError == null && GeneratedHere.List.Text.Length > 0);

            // 2. not the own folder
            string root = Install(Path.Combine(work, "steam"), false);
            int before = Count(root);
            var said = new List<string>();
            string r = GeneratedHere.Ensure(delegate(string m) { said.Add(m); });
            Yes("2. not Thornswood's own folder: Ensure builds nothing, says nothing, returns nothing", r == null && said.Count == 0);
            Yes("   Problem is quiet, and nothing was written", GeneratedHere.Problem() == null && Count(root) == before);

            // 3. own folder, current
            root = Install(Path.Combine(work, "current"), true);
            string built = Built(root);
            string why;
            GeneratedState st = GeneratedHere.State(out why);
            Yes("3. own folder with the files as built: State is current", st != null && st.Current && why == null);
            said.Clear();
            before = Count(root);
            r = GeneratedHere.Ensure(delegate(string m) { said.Add(m); });
            Yes("   Ensure builds nothing, says nothing, returns nothing", r == null && said.Count == 0 && Count(root) == before);
            Yes("   and Problem is quiet", GeneratedHere.Problem() == null);

            // 4. a built file changed
            File.WriteAllText(built, "changed by hand");
            string p4 = GeneratedHere.Problem();
            Console.WriteLine("      " + p4);
            Yes("4. a built file changed: Problem says a build is needed and names the file",
                p4 != null && p4.StartsWith("Thornswood's animation and body files are not built") && p4.Contains("0_master.hkx is not as built") &&
                p4.Contains("the game does not start"));
            said.Clear();
            Exception e4 = null;
            try { GeneratedHere.Ensure(delegate(string m) { said.Add(m); }); } catch (Exception ex) { e4 = ex; }
            Yes("   Ensure starts a build and first says why", said.Count > 0 && said[0].StartsWith("Building Thornswood's animation and body files") &&
                said[0].Contains("0_master.hkx is not as built"));
            Yes("   and with no Skyrim in the folder it stops with GeneratedStop", e4 is GeneratedStop && e4.Message.StartsWith("There is no Skyrim in"));

            // 5. never built
            root = Install(Path.Combine(work, "never"), true);
            string p5 = GeneratedHere.Problem();
            Yes("5. never built: Problem says they have never been built here", p5 != null && p5.Contains("they have never been built in"));
            said.Clear();
            Exception e5 = null;
            string r5 = "not returned";
            try { r5 = GeneratedHere.Ensure(delegate(string m) { said.Add(m); }); } catch (Exception ex) { e5 = ex; }
            Console.WriteLine("      " + (e5 == null ? "(nothing thrown)" : e5.Message));
            Yes("   Ensure says why, then the failed build throws GeneratedStop with its reason, so Play does not start",
                said.Count > 0 && said[0].Contains("they have never been built") && e5 is GeneratedStop && r5 == "not returned" &&
                e5.Message.Contains(Path.Combine(root, "Game")));
            Yes("   and the build wrote no record, so Problem still says so", File.Exists(Generated.RecordPath(root)) == false && GeneratedHere.Problem() != null);

            return fail == 0 ? 0 : 1;
        }
    }
}
'@

$work = Join-Path $Scratch ('thornswood-5696-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    $exe = $null
    try { $exe = Build-LauncherCode -Launcher -Exe -Main 'Thornswood.GeneratedHereTest' -Source $driver }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
    Yes 'the driver builds with the launcher' ($null -ne $exe)
    if ($exe) {
        $ErrorActionPreference = 'Continue'
        $said = @(Invoke-LauncherExe $exe $work 2>&1 | ForEach-Object { [string]$_ })
        $code = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        foreach ($l in $said) {
            if ($l -like 'PASS  *') { $script:pass++; Write-Host $l }
            elseif ($l -like 'FAIL  *') { $script:fail++; Write-Host $l }
            else { Write-Host "      $l" }
        }
        Yes 'the driver ran to its end without throwing' ($code -eq 0 -or @($said | Where-Object { $_ -like 'FAIL  *' }).Count -gt 0)
    }
}
finally {
    try { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction Stop } catch { }
}
Done
