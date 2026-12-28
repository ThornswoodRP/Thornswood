<#
  test-10444-moved-aside.ps1

  Fix moves another server's menu files, and Creation Club plugins the game
  would load by itself, out of the game folder: Checks.IsolateForeign and
  Checks.IsolateCreations, both through Checks.MoveAside. They are somebody's
  own files, so they are moved and never deleted, and restore.txt says where
  each came from. Other tests run Fix, but none puts such a file there, so the
  move itself had never run in a test (#10444).

  The members are lifted out of Checks.cs and LoadOrder.cs as they are and
  built the way the launcher is, with stand-ins for the paths and the log, and
  run on scratch folders:
    1. a menu file, a folder of the same kind and a stray plugin are there,
       with one set aside earlier under the same name: all three end up in
       Isolated with their bytes, the earlier one is kept, restore.txt names
       both ends of each move, and nothing else is touched
    2. Isolated cannot be made: the file stays beside its place, renamed
  Then each broken copy in $breaks is run the same way, and has to fail the
  check named beside it.

  Runs on Windows and Linux. It writes only its own scratch folder, which it
  removes. No launcher or game is started.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $repo 'tests') 'Launcher-Csc.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host "$script:pass passed, $script:fail failed"
    exit $(if ($script:fail) { 1 } else { 0 })
}

# From the signature to the brace that closes it.
function Lift([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return $null }
    $depth = 0
    for ($i = $text.IndexOf('{', $at); $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ }
        elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($at, $i + 1 - $at) } }
    }
    return $null
}
function Lift-All([string]$file, [string[]]$signatures) {
    $app = Join-Path (Join-Path $repo 'launcher') 'app'
    $text = [IO.File]::ReadAllText((Join-Path $app $file)).Replace("`r`n", "`n")
    $all = foreach ($s in $signatures) {
        $m = Lift $text $s
        Yes ($file + ' has ' + $s) ($null -ne $m)
        # An array ends with a semicolon, which a member's brace does not.
        if ($null -ne $m) { if ($s.EndsWith('=')) { $m + ';' } else { $m } }
    }
    return (@($all) -join "`n")
}

$checks = Lift-All 'Checks.cs' @(
    'public static readonly string[] ForeignNames =',
    'public static readonly string[] ForeignPaths =',
    'public static string[] ForeignClients()',
    'static bool? HeaderLight(string path)',
    'static bool IsLight(string path)',
    'public static bool TakesNoPlace(string name)',
    'public static List<string> StrayCreations(ICollection<string> wanted, ICollection<string> serverLight)',
    'public static int IsolateForeign(Action<string> say)',
    'public static int IsolateCreations(ICollection<string> wanted, ICollection<string> serverLight, Action<string> say)',
    'static string MoveAside(string f, string bin, string stamp)',
    'static void NoteIsolated(string bin, string from, string to)'
)
$order = Lift-All 'LoadOrder.cs' @(
    'public static readonly string[] FreeCreation =',
    'public static bool IsCreation(string name)',
    'public static bool IsFreeCreation(string name)'
)
if ($script:fail) { Done }

$out = 'what another server left is out of the game folder'
$bytes = 'every byte of it is in Isolated'
$older = 'one set aside earlier under the same name is kept'
$note = 'restore.txt says where each came from and where it is'
$others = 'nothing else in the game folder is touched'
$said = 'Fix says where each one went'
$beside = 'when Isolated cannot be made, the file stays beside its place'

$source = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace Thornswood
{
    static class Paths { public static string Game, Isolated; }
    static class Swallow { public static void Note(string where, Exception ex) { } }
    static class Failure { public static string Why(string where, Exception ex, string it = null) { return ex.Message; } }
    static class LoadOrder
    {
__ORDER__
    }
    static class Checks
    {
        const uint LightFlag = 0x200;
        public const string OffSuffix = ".thornswood-off";
__CHECKS__
    }

    static class AsideTest
    {
        static void Say(string what, bool ok) { Console.WriteLine((ok ? "1|" : "0|") + what); }

        static void Put(string file, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            File.WriteAllText(file, text);
        }

        static void Plugin(string file, bool light, string text)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            File.WriteAllBytes(file, Encoding.ASCII.GetBytes("TES4").Concat(new byte[4])
                .Concat(BitConverter.GetBytes(light ? 0x200u : 0u)).Concat(Encoding.ASCII.GetBytes(text)).ToArray());
        }

        static bool Has(string file, string text)
        {
            return File.Exists(file) && File.ReadAllText(file).EndsWith(text, StringComparison.Ordinal);
        }

        static void Scene(string root)
        {
            Paths.Game = Path.Combine(root, "Game");
            Paths.Isolated = Path.Combine(root, "Profile", "Isolated");
            Directory.CreateDirectory(Path.Combine(root, "Profile"));
        }

        public static int Main(string[] a)
        {
            // ---- 1. three to move, and what has to stay
            Scene(Path.Combine(a[0], "one"));
            string data = Path.Combine(Paths.Game, "Data");
            string menu = Path.Combine(Paths.Game, Checks.ForeignPaths[0]);
            string folder = Path.Combine(Paths.Game, Checks.ForeignPaths[1]);
            string stray = Path.Combine(data, "ccZZZSSE900-Stray.esm");
            string free = LoadOrder.FreeCreation.First(n => n.EndsWith(".esm", StringComparison.OrdinalIgnoreCase));
            Put(menu, "MENU");
            Put(Path.Combine(folder, "theirs.txt"), "FOLDER");
            Plugin(stray, false, "STRAY");
            Put(menu + Checks.OffSuffix, "OLDER");

            Put(Path.Combine(Path.GetDirectoryName(menu), "another.swf"), "ANOTHER");
            Put(Path.Combine(data, "Interface", "startmenu.swf"), "OURS");
            Plugin(Path.Combine(data, free), false, "FREE");
            Plugin(Path.Combine(data, "ccZZZSSE901-Light.esl"), true, "LIGHT");
            Plugin(Path.Combine(data, "Mine.esp"), false, "MINE");
            File.WriteAllLines(Path.Combine(Paths.Game, "Skyrim.ccc"),
                new[] { free, "ccZZZSSE900-Stray.esm", "ccZZZSSE901-Light.esl", "ccZZZSSE902-Gone.esm" });

            var told = new List<string>();
            int n = Checks.IsolateForeign(told.Add);
            n += Checks.IsolateCreations(new List<string> { free, "Mine.esp" }, null, told.Add);

            Say("__OUT__", n == 3 && !File.Exists(menu) && !Directory.Exists(folder) && !File.Exists(stray));
            string[] aside = Directory.Exists(Paths.Isolated)
                ? Directory.GetFiles(Paths.Isolated, "*", SearchOption.AllDirectories) : new string[0];
            Say("__BYTES__", new[] { "MENU", "FOLDER", "STRAY" }.All(t => aside.Count(f => Has(f, t)) == 1));
            Say("__OLDER__", Has(menu + Checks.OffSuffix, "OLDER"));

            var was = new List<string>();
            var now = new List<string>();
            foreach (string f in aside.Where(f => Path.GetFileName(f) == "restore.txt"))
                foreach (string line in File.ReadAllLines(f))
                {
                    int at = line.IndexOf("was: ", StringComparison.Ordinal);
                    if (at >= 0) { was.Add(line.Substring(at + 5)); continue; }
                    at = line.IndexOf("now: ", StringComparison.Ordinal);
                    if (at >= 0) now.Add(line.Substring(at + 5));
                }
            Say("__NOTE__", was.SequenceEqual(new[] { menu, folder, stray }) && now.Count == 3 &&
                Has(now[0], "MENU") && Has(Path.Combine(now[1], "theirs.txt"), "FOLDER") && Has(now[2], "STRAY"));
            Say("__SAID__", told.Count == 3 && now.Count == 3 && Enumerable.Range(0, 3).All(i => told[i].Contains(now[i])));
            Say("__OTHERS__", Has(Path.Combine(Path.GetDirectoryName(menu), "another.swf"), "ANOTHER") &&
                Has(Path.Combine(data, "Interface", "startmenu.swf"), "OURS") && Has(Path.Combine(data, free), "FREE") &&
                Has(Path.Combine(data, "ccZZZSSE901-Light.esl"), "LIGHT") && Has(Path.Combine(data, "Mine.esp"), "MINE"));

            // ---- 2. a file where the Isolated folder should be
            Scene(Path.Combine(a[0], "two"));
            menu = Path.Combine(Paths.Game, Checks.ForeignPaths[0]);
            Put(menu, "MENU");
            File.WriteAllText(Paths.Isolated, "in the way");
            n = Checks.IsolateForeign(null);
            Say("__BESIDE__", n == 1 && !File.Exists(menu) && Has(menu + Checks.OffSuffix, "MENU"));
            return 0;
        }
    }
}
'@
$words = @{ OUT = $out; BYTES = $bytes; OLDER = $older; NOTE = $note; SAID = $said; OTHERS = $others; BESIDE = $beside }
foreach ($w in $words.Keys) { $source = $source.Replace('__' + $w + '__', $words[$w]) }

# name, the check it has to fail, then what each piece is found by and becomes
$breaks = @(
    @('another server''s files are passed over', $out,
        'foreach (string f in ForeignClients())', 'foreach (string f in new string[0])'),
    @('a file is deleted, not moved', $bytes,
        'if (isDir) Directory.Move(off, dest); else File.Move(off, dest);', 'if (isDir) Directory.Move(off, dest); else File.Delete(off);'),
    @('one set aside earlier is written over', $older,
        'if (File.Exists(off) || Directory.Exists(off)) off = off + "-" + stamp;', '',
        'File.Move(f, off);', 'File.Move(f, off, true);'),
    @('restore.txt names the new place twice', $note, '"  was: " + from', '"  was: " + to'),
    @('a plugin the list names is moved too', $others,
        'if ((wanted.Contains(n) && !paid) || l.Contains(n)) continue;', 'if (l.Contains(n)) continue;'),
    @('Fix names the place it came from', $said, 'return landed;', 'return f;'),
    @('a file Isolated cannot take is deleted', $beside,
        'catch (Exception ex) { Swallow.Note("Checks.MoveAside", ex); }', 'catch (Exception) { File.Delete(off); }')
)

function Build([string]$body) {
    Build-LauncherCode -Exe -Main 'Thornswood.AsideTest' -Source ($source.Replace('__ORDER__', $order).Replace('__CHECKS__', $body))
}

# Every check by name, as one build's run came out.
function Get-Run([string]$dll) {
    $at = Join-Path $scratch ([Guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $at
    $lines = @(Invoke-LauncherExe $dll $at)
    if ($LASTEXITCODE -ne 0) { throw ('the program ended with ' + $LASTEXITCODE + ': ' + ($lines -join ' | ')) }
    $r = [ordered]@{}
    foreach ($l in $lines) { if ($l -match '^([01])\|(.+)$') { $r[$Matches[2]] = $Matches[1] -eq '1' } }
    if ($r.Count -ne $words.Count) { throw ('the program said ' + $r.Count + ' checks, not ' + $words.Count) }
    return $r
}

$dll = $null
try { $dll = Build $checks }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'the lifted code builds the way the launcher does' ($null -ne $dll)
if (-not $dll) { Done }

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-10444-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $scratch
try {
    $r = Get-Run $dll
    foreach ($k in $r.Keys) { Yes $k $r[$k] }

    foreach ($b in $breaks) {
        $body = $checks
        $found = $true
        for ($i = 2; $i -lt $b.Count; $i += 2) {
            if (($body.Split([string[]]@($b[$i]), [StringSplitOptions]::None).Count - 1) -ne 1) { $found = $false }
            $body = $body.Replace($b[$i], $b[$i + 1])
        }
        Yes ('broken, ' + $b[0] + ': the code to break is there once') $found
        if (-not $found) { continue }
        $broken = $null
        try { $broken = Build $body }
        catch { Write-Host ('      ' + $_.Exception.Message) }
        if (-not $broken) { Yes ('broken, ' + $b[0] + ': it builds') $false; continue }
        $r = Get-Run $broken
        $failed = @($r.Keys | Where-Object { -not $r[$_] })
        Yes ('broken, ' + $b[0] + ': fails "' + $b[1] + '" (failed: ' + ($failed -join '; ') + ')') ($failed -ccontains $b[1])
    }
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Done
