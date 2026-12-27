<#
  test-9742-launcher-loops.ps1

      pwsh -NoProfile -File .\tests\test-9742-launcher-loops.ps1

  #9742. An axe held in the left hand left its empty belt loop floating by the
  hip, because a weapon's model only carries a loop shaped for the right hip.
  The launcher puts a left-hand one into each of Skyrim's one-handed weapons,
  on each machine, from that machine's own game (launcher\app\FromGameLoops.cs).
  tests\test-9742-left-loops.py holds the mirror itself, in the Python that
  the list of models is read with (scripts\dev\hand_loops.py).

  WHAT THIS HOLDS.
    1. scripts\mods\Build-HandLoops.py writes the launcher's list and the one in
       Ship-Rules.ps1 from a reading of a made-up game
       (tests\fixtures\9742\loops-fixture.py); it leaves a mod's model out and
       counts it, and stops, and writes nothing, for a model that is refused.
    2. With that list, the launcher's code makes each model byte for byte what
       hand_loops.py makes.
    3. MadeFromGame.Ensure, the launcher's own, puts them in the game folder,
       leaves them alone the next time, and makes one again that was changed.
    4. A game of another version, or with no such archive, makes nothing, and
       the reason names what is wrong.
    5. The list that ships: the launcher's and Ship-Rules.ps1's name the same
       models, each a .nif under Data\meshes, and Ship-Rules never ships one
       and never lists one as removed.
    6. By the source: the own folder keeps them, Go.ps1 and Check-FromGame.ps1
       make them, and pwsh's Add-Type takes the code, as both load it.

  Reads the repository; writes only its own folder under the scratch folder
  and its builds under out\harness. Needs Python and the .NET SDK the launcher
  builds with, so all of it runs on every machine.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
if (-not $Repo) { $Repo = Split-Path -Parent $PSScriptRoot }
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }
$App = [IO.Path]::Combine($Repo, 'launcher', 'app')
$Fixture = [IO.Path]::Combine($Repo, 'tests', 'fixtures', '9742', 'loops-fixture.py')
$Builder = [IO.Path]::Combine($Repo, 'scripts', 'mods', 'Build-HandLoops.py')
$Lister = [IO.Path]::Combine($Repo, 'scripts', 'dev', 'List-HandLoops.py')
$RulesFile = [IO.Path]::Combine($Repo, 'scripts', 'release', 'Ship-Rules.ps1')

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
function Src([string]$path) { [IO.File]::ReadAllText($path) -replace "`r`n", "`n" }
function RowsOf([string]$text) { @([regex]::Matches($text, '(?m)^\s+@"([^"]+)",$') | ForEach-Object { $_.Groups[1].Value }) }
function ListOf([string]$text, [string]$name) {
    @([regex]::Matches([regex]::Match($text, '(?ms)^\$' + $name + ' = @\(\n(.*?)^\)').Groups[1].Value, "(?m)^    '([^']+)',?$") | ForEach-Object { $_.Groups[1].Value })
}

$python = $null
foreach ($n in 'python', 'python3') {
    $c = Get-Command $n -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($c) { $python = $c.Source; break }
}
Yes 'Python is on this machine, to write the made-up weapons' ([bool]$python)
Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet)
if ($script:fail) { Done }
function Py([string[]]$a) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = @(& $python @a 2>&1 | ForEach-Object { "$_" })
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $old
    [pscustomobject]@{ Rc = $rc; Out = $out }
}

$work = Join-Path $Scratch ('thornswood-9742-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
$utf8 = New-Object Text.UTF8Encoding($false)
try {
    # ---- 1. the list ------------------------------------------------------------------
    # The game, and what hand_loops.py makes of its weapons, to compare with.
    $write = Join-Path $work 'write.py'
    [IO.File]::WriteAllText($write, @'
import importlib.util, os, sys
def module(name, path):
    s = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m
fixture, maker, work = sys.argv[1:]
FX, HL = module('fx', fixture), module('hl', maker)
FX.game(os.path.join(work, 'game'))
os.makedirs(os.path.join(work, 'want'))
os.makedirs(os.path.join(work, 'older'))
# The same axe with one other number in it: a game of another version.
FX.FX.archive(os.path.join(work, 'older', 'Skyrim - Meshes0.bsa'),
              [('meshes\\weapons\\iron', 'waraxe.nif', FX.model(FX.strap(**FX.PLACED), seed=9745))], compressed=True)
def put(path, data):
    with open(os.path.join(work, path), 'wb') as fh:
        fh.write(data)
put('want/waraxe.nif', HL.made(FX.axe()))
put('want/sword.nif', HL.made(FX.sword()))
'@, $utf8)
    $made = Py @($write, $Fixture, ([IO.Path]::Combine($Repo, 'scripts', 'dev', 'hand_loops.py')), $work)
    if ($made.Rc) { $made.Out | ForEach-Object { Write-Host "      $_" } }
    Yes 'the fixture writes the made-up game' ($made.Rc -eq 0)
    if ($made.Rc) { Done }
    $game = Join-Path $work 'game'
    $data = Join-Path $game 'Data'
    $readGame = Py @($Lister, '--data', $data, '--plugins', (Join-Path $game 'plugins.txt'))
    $gameTxt = Join-Path $work 'game.txt'; $okTxt = Join-Path $work 'game-ok.txt'
    [IO.File]::WriteAllLines($gameTxt, [string[]]$readGame.Out, $utf8)
    # A run prints lines of its own round the reading.
    [IO.File]::WriteAllLines($okTxt, [string[]](@('  run 1, waiting for a runner') + @($readGame.Out | Where-Object { $_ -notmatch 'Skinned' })), $utf8)
    $list = Join-Path $work 'FromGameLoopList.cs'; $rules = Join-Path $work 'Ship-Rules.ps1'
    Copy-Item -LiteralPath $RulesFile -Destination $rules
    $before = Src $rules
    $to = @('--list', $list, '--rules', $rules)

    $r = Py (@($Builder, $gameTxt) + $to)
    Yes '1. a model the mirror refuses stops the list, by name, and nothing is written' ($r.Rc -eq 1 -and ($r.Out -join "`n") -match 'Skinned\.nif: its loop is skinned' -and -not (Test-Path -LiteralPath $list) -and (Src $rules) -ceq $before)
    $r = Py (@($Builder, $okTxt) + $to)
    if ($r.Rc) { $r.Out | ForEach-Object { Write-Host "      $_" } }
    Yes '   without it, it writes them' ($r.Rc -eq 0 -and (Test-Path -LiteralPath $list))
    if ($r.Rc) { Done }
    $rows = RowsOf (Src $list)
    Yes '   the axe and the sword, and not the club, which has no loop' ($rows.Count -eq 2 -and
        @($rows | Where-Object { $_ -match '^Data\\meshes\\Weapons\\Iron\\(WarAxe|Sword)\.nif\|Skyrim - Meshes0\.bsa\|' }).Count -eq 2)
    Yes "   nor the mod's axe, which is in no archive of the game, and it says so" (($r.Out -join "`n") -match "2 model\(s\) with a loop\. 1 have none, and 1 are a mod's and are left as they are")
    Yes '   Ship-Rules gets the same two' (((ListOf (Src $rules) 'ShipMadeGameLoops') -join '|') -eq (@($rows | ForEach-Object { $_.Split('|')[0] }) -join '|'))
    $r = Py (@($Builder, $okTxt, '--check') + $to)
    Yes '   and --check says they are what it writes' ($r.Rc -eq 0 -and @($r.Out | Where-Object { $_ -match '^  ok ' }).Count -eq 2)
    [IO.File]::WriteAllText($rules, (Src $rules).Replace('\Iron\Sword.nif', '\Iron\Sword2.nif'), $utf8)
    $r = Py (@($Builder, $okTxt, '--check') + $to)
    Yes '   or that one differs, exit 1' ($r.Rc -eq 1 -and @($r.Out | Where-Object { $_ -match '^  DIFFERS ' }).Count -eq 1)

    # ---- 2 to 4. the launcher's code --------------------------------------------------
    $driver = @'
using System;
using System.Collections.Generic;
using System.IO;

namespace Thornswood
{
    static class Paths { public static string Game, Skyrim; }
    static class Failure { public static string Why(string where, Exception ex, string what = null) { return ex.Message; } }
    static class OwnGame
    {
        public static void DropName(string path) { File.Delete(path); }
    }

    static class LoopsTest
    {
        static int failed;
        static void Yes(string what, bool ok) { Console.WriteLine((ok ? "PASS  " : "FAIL  ") + what); if (!ok) failed++; }
        static bool Same(string path, byte[] b) { return File.Exists(path) && File.ReadAllBytes(path).AsSpan().SequenceEqual(b); }

        static int Main(string[] a)
        {
            string work = a[0];
            string axe = @"Data\meshes\Weapons\Iron\WarAxe.nif", sword = @"Data\meshes\Weapons\Iron\Sword.nif";
            Func<string, byte[]> want = delegate(string n) { return File.ReadAllBytes(Path.Combine(work, "want", n)); };
            Paths.Skyrim = Path.Combine(work, "game");
            Paths.Game = Path.Combine(work, "own");
            Directory.CreateDirectory(Paths.Game);
            Func<string, string> at = delegate(string rel) { return Path.Combine(Paths.Game, rel); };
            string data = Path.Combine(Paths.Skyrim, "Data");

            List<FromGameFile> l = HandLoops.Build(data, HandLoopList.Files);
            var by = new Dictionary<string, FromGameFile>();
            foreach (FromGameFile f in l) { by[f.Rel] = f; if (f.Problem != null) Console.WriteLine("      " + f.Rel + ": " + f.Problem + " " + f.Error); }
            Yes("2. the axe comes out byte for byte what hand_loops.py makes", by[axe].Bytes != null && by[axe].Bytes.AsSpan().SequenceEqual(want("waraxe.nif")));
            Yes("   so does the sword, whose sheath is a node with two shapes under it", by[sword].Bytes != null && by[sword].Bytes.AsSpan().SequenceEqual(want("sword.nif")));

            string said = MadeFromGame.Ensure();
            Yes("3. the launcher puts both in the game folder: " + said.Split('.')[0], said.Contains("the left-hand belt loop of 2 weapons") &&
                Same(at(axe), want("waraxe.nif")) && Same(at(sword), want("sword.nif")));
            List<string> off = MadeFromGame.OutOfDate();
            Yes("   and neither is out of date after that", !off.Contains(axe) && !off.Contains(sword));
            DateTime was = File.GetLastWriteTimeUtc(at(axe));
            File.WriteAllBytes(at(sword), new byte[] { 1, 2, 3 });
            said = MadeFromGame.Ensure();
            Yes("   one that was changed is made again", said.Contains("the left-hand belt loop of 1 weapon ") && Same(at(sword), want("sword.nif")));
            Yes("   and the other is not written again", File.GetLastWriteTimeUtc(at(axe)) == was);
            var loops = new List<string> { axe, sword };
            Yes("   what the game shows without them: " + MadeFromGame.Shows(loops), MadeFromGame.Shows(loops) == "a weapon held in the left hand leaves its belt loop hanging beside the hip");
            Yes("   and they are not a mod's, to be put right in Vortex", !MadeFromGame.FromMod(axe));

            string older = Path.Combine(work, "older");
            FromGameFile o = HandLoops.Build(older, new[] { axe })[0];
            Yes("4. a game of another version makes nothing, and the reason says so: " + o.Problem, o.Bytes == null && o.Problem != null && o.Problem.Contains("is not the one Thornswood's file is made from"));
            o = HandLoops.Build(Path.Combine(work, "own"), new[] { axe })[0];
            Yes("   a game with no archive says which: " + o.Problem, o.Bytes == null && o.Problem.Contains("Skyrim - Meshes0.bsa") && o.Error != null);
            File.Delete(at(axe));
            File.Delete(at(sword));
            Paths.Skyrim = Path.Combine(work, "own");
            said = MadeFromGame.Ensure();
            Yes("   and the launcher's line says it once for them all", said.Contains("the left-hand belt loop of 2 weapons: could not read meshes") && said.Split("Weapons\\Iron").Length == 2 && !File.Exists(at(axe)));
            return failed == 0 ? 0 : 1;
        }
    }
}
'@
    $code = @(Get-ChildItem -LiteralPath $App -Filter 'FromGame*.cs' -File | Where-Object Name -ne 'FromGameLoopList.cs' | ForEach-Object FullName)
    $exe = $null
    try { $exe = Build-LauncherCode -Exe -Main 'Thornswood.LoopsTest' -Source $driver -File ($code + @($list, (Join-Path $App 'MadeFromGame.cs'), (Join-Path $App 'LastPlugin.cs'))) }
    catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
    Yes "the launcher's code compiles with the made-up list, as the build does" ($null -ne $exe)
    if ($exe) {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $out = @(Invoke-LauncherExe $exe $work 2>&1 | ForEach-Object { "$_" })
        $rc = $LASTEXITCODE
        $ErrorActionPreference = $old
        foreach ($l in $out) {
            if ($l -match '^PASS  ') { $script:pass++ } elseif ($l -match '^FAIL  ') { $script:fail++ }
            Write-Host $l
        }
        Yes 'the driver ran to the end' ($rc -le 1 -and @($out | Where-Object { $_ -match 'says it once for them all' }).Count -eq 1)
    }

    # ---- 5. the list that ships -------------------------------------------------------
    $shipped = RowsOf (Src (Join-Path $App 'FromGameLoopList.cs'))
    $paths = @($shipped | ForEach-Object { $_.Split('|')[0] })
    Yes ('5. the launcher ships with a list ({0} models)' -f $paths.Count) ($paths.Count -gt 0)
    $shipRules = Src $RulesFile
    Yes '   Ship-Rules.ps1 names the same' (((ListOf $shipRules 'ShipMadeGameLoops') -join '|') -ceq ($paths -join '|'))
    Yes "   each is from one of Skyrim's own archives" (-not @($shipped | Where-Object { $_.Split('|')[1] -notmatch '^Skyrim - Meshes\d\.bsa$' }).Count)
    Yes '   each is a model under Data\meshes with both sizes and both sha256s' (-not @($shipped | Where-Object { $_ -notmatch '^Data\\meshes\\[^|]+\.nif\|[^|]+\|\d+\|[0-9a-f]{64}\|\d+\|[0-9a-f]{64}$' }).Count)
    Yes '   and named once' (@($paths | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object -Unique).Count -eq $paths.Count)
    . $RulesFile
    Yes '   none of them ships, or is listed as removed' (-not @($paths | Where-Object { (Test-ShipOurs $_) -or -not (Test-ShipMachine $_) -or -not (Test-ShipMadeHere $_) }).Count)
    Yes "   and they count as Bethesda's" (-not @($paths | Where-Object { -not (Test-ShipBethesda $_) }).Count)

    # ---- 6. by the source ---------------------------------------------------------------
    Yes "6. the own folder's refresh leaves them alone" ((Src (Join-Path $App 'OwnGame.cs')) -match 'foreach \(string rel in HandLoopList\.Files\) set\.Add\(rel\);')
    Yes '   and knows them for Thornswood''s by name' ((Src (Join-Path $App 'OwnGameKinds.cs')) -match 'return HandLoopList\.Has\(rel\);')
    Yes '   Go.ps1 and Check-FromGame.ps1 make them too' ((Src ([IO.Path]::Combine($Repo, 'scripts', 'release', 'Go.ps1'))) -match '\[Thornswood\.HandLoops\]::Build\(' -and
        (Src ([IO.Path]::Combine($Repo, 'scripts', 'mods', 'Check-FromGame.ps1'))) -match '\[Thornswood\.HandLoops\]::Build\(')
    $took = $false
    try { Test-ScriptAddType -File @(Get-ChildItem -LiteralPath $App -Filter 'FromGame*.cs' -File | ForEach-Object FullName); $took = $true }
    catch { ($_.Exception.Message -split "`n") | Where-Object { $_ -match 'error' } | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
    Yes ('   and the Add-Type of pwsh ' + $PSVersionTable.PSVersion + ' takes the code, as they load it') $took
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
