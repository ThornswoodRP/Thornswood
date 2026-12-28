<#
  test-5696-generated-here.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5696-generated-here.ps1

  Issue #5696, part of #4351. launcher\app\GeneratedHere.cs runs before every
  Play and from Scan. test-covered-bodies.ps1 read it as text, and the
  compiled harnesses built GeneratedBuild.cs and Generated.cs, never this.

  Since 14 Dec 2026 (#4571) no launcher builds the animation, body and
  outfit files: the machine that ships builds them once and every release
  carries them. GeneratedHere keeps one question, Problem: is a body in
  Thornswood's own folder nude or unreadable, so the game must not start
  (#405)? This builds the launcher with a driver and runs the shipped
  GeneratedHere.Problem on scratch folders:

    1. GeneratedHere builds nothing: it has no Ensure, State or List;
    2. a game that is not Thornswood's own folder: Problem is quiet, even
       with a nude body in it, and nothing is written;
    3. own folder with no body loose in Data (the game's archive has them,
       with underwear): Problem is quiet;
    4. own folder, covered bodies (as the release ships them): quiet;
    5. own folder, a nude body: Problem names it and says the game does not
       start, and reads without writing;
    6. own folder, a body that is not a mesh: Problem says it cannot be read.

  Reads the repository; writes only its own folder under the temp folder.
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
using System.Text;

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
            Directory.CreateDirectory(Path.Combine(Paths.Game, "Data"));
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

        // A nif with these shapes, in the shape CoveredBodies reads.
        static void Nif(string path, params string[] shapes)
        {
            var names = new List<string> { "Scene Root" };
            names.AddRange(shapes);
            int longest = 0;
            foreach (string n in names) longest = Math.Max(longest, n.Length);
            using (var ms = new MemoryStream())
            using (var w = new BinaryWriter(ms))
            {
                w.Write(Encoding.ASCII.GetBytes("Gamebryo File Format, Version 20.2.0.7\n"));
                w.Write((uint)0x14020007); w.Write((byte)1); w.Write((uint)12);
                w.Write((uint)names.Count); w.Write((uint)100);
                for (int k = 0; k < 3; k++) { w.Write((byte)1); w.Write((byte)0); }
                string[] types = { "NiNode", "BSTriShape" };
                w.Write((ushort)types.Length);
                foreach (string t in types) { w.Write((uint)t.Length); w.Write(Encoding.ASCII.GetBytes(t)); }
                for (int i = 0; i < names.Count; i++) w.Write((ushort)(i == 0 ? 0 : 1));
                for (int i = 0; i < names.Count; i++) w.Write((uint)12);
                w.Write((uint)names.Count); w.Write((uint)longest);
                foreach (string n in names) { w.Write((uint)n.Length); w.Write(Encoding.ASCII.GetBytes(n)); }
                w.Write((uint)0);
                for (int k = 0; k < names.Count; k++) { w.Write((int)k); w.Write((ulong)0); }
                w.Flush();
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                File.WriteAllBytes(path, ms.ToArray());
            }
        }

        static string Body(string name)
        {
            return Path.Combine(Paths.Game, "Data", "meshes", "actors", "character", "character assets", name);
        }

        static int Count(string dir)
        {
            return Directory.Exists(dir) ? Directory.GetFiles(dir, "*", SearchOption.AllDirectories).Length : 0;
        }

        static int Main(string[] args)
        {
            string work = args[0];

            // 1. nothing that builds
            var members = new List<string>();
            foreach (var m in typeof(GeneratedHere).GetMembers(System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.DeclaredOnly))
                members.Add(m.Name);
            Yes("1. GeneratedHere builds nothing: no Ensure, State or List (" + string.Join(", ", members.ToArray()) + ")",
                members.Contains("Problem") && !members.Contains("Ensure") && !members.Contains("State") && !members.Contains("List"));

            // 2. not the own folder
            string root = Install(Path.Combine(work, "steam"), false);
            Nif(Body("femalebody_0.nif"), "3BA", "3BA_Vagina");
            int before = Count(root);
            Yes("2. not Thornswood's own folder: Problem is quiet, even on a nude body, and writes nothing", GeneratedHere.Problem() == null && Count(root) == before);

            // 3. own folder, no body loose
            root = Install(Path.Combine(work, "vanilla"), true);
            Yes("3. own folder with no body loose in Data: Problem is quiet", GeneratedHere.Problem() == null);

            // 4. covered
            root = Install(Path.Combine(work, "covered"), true);
            Nif(Body("femalebody_0.nif"), "3BA", "3BA_Vagina", "Bra", "Panty");
            Nif(Body("femalebody_1.nif"), "3BA", "3BA_Vagina", "Bra", "Panty");
            Nif(Body("malebody_0.nif"), "HIMBO - Body", "HIMBO - Boxers");
            Yes("4. own folder with covered bodies, as the release ships them: Problem is quiet", GeneratedHere.Problem() == null);

            // 5. nude
            Nif(Body("femalebody_1.nif"), "3BA", "3BA_Vagina", "3BA_Anus");
            before = Count(root);
            string p5 = GeneratedHere.Problem();
            Console.WriteLine("      " + p5);
            Yes("5. a nude body: Problem names it and says the game does not start",
                p5 != null && p5.StartsWith("A body in Thornswood's game folder is nude") && p5.Contains("(femalebody_1.nif)") && p5.Contains("the game does not start"));
            Yes("   and, on a release that names no covered body, promises no Fix and builds nothing (#10587)", p5 != null && p5.Contains("names no covered one for Fix to fetch") && Count(root) == before);

            // 6. unreadable
            File.WriteAllText(Body("femalebody_1.nif"), "not a mesh");
            string p6 = GeneratedHere.Problem();
            Console.WriteLine("      " + p6);
            Yes("6. a body that is not a mesh: Problem says it cannot be read, and names it", p6 != null && p6.Contains("cannot be read (femalebody_1.nif)"));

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
