<#
  test-4736-process-text.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4736-process-text.ps1

  Issue #4736. The old setup window read its script's output in the old
  console code page, so a folder under a Windows name with Polish, Czech,
  Chinese or Cyrillic letters came out as question marks. Setup has read no
  script since the move to Velopack (#4824), and its log is UTF-8. The same
  fault was left where the launcher reads another program's words:

    cmd's mklink, the second try at the save folder's junction (Junction.cs),
    and 7-Zip, which the modlist install unpacks with (ModlistFetch.cs),
    each write in the console's old code page (437 on an English Windows).
    The launcher has no console, and .NET read their bytes as UTF-8, so a
    name or a Windows message with such letters came back garbled in the
    reason the launcher shows and logs.

  Since #4736 cmd runs with /u and is read as UTF-16, 7-Zip is given
  -sccUTF-8 and read as UTF-8, and the local server's node output is read as
  the UTF-8 it is. This holds that:

    1. Junction.MkLink runs "cmd /u /c mklink /J" and reads both its output
       and its errors as UTF-16, and Junction.Create goes through it;
    2. every 7-Zip call in ModlistFetch.cs gives it -sccUTF-8 right after its
       command, and RunProcess reads its output and errors as UTF-8;
    3. SkyMp reads node's output and errors as UTF-8;
    4. no other launcher code reads another program's output (GeneratedBuild
       drains its tools' and keeps none), so a new reader has to be added here;
    5. the readers find nothing on the code before #4736;
  and, on Windows, with the shipped code built by the .NET SDK the launcher
  builds with and a driver that gives up its console as the launcher has none:
    6. mklink's own words name a folder called "Lodz" in Polish letters with
       a Chinese and a Greek letter exactly, and its refusal reads as words;
    7. the way before #4736, plain cmd /c, loses those letters;
    8. 7-Zip's reason for an archive it cannot open names that archive exactly
       through the shipped RunProcess, and without -sccUTF-8 it does not.
       7-Zip is the runner's, C:\Program Files\7-Zip\7z.exe; SKIP without it.

  Off Windows the driver is built and 6 to 8 print SKIP, which is not a pass.
  Writes only its scratch folder, and removes it.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
$App = Join-Path (Join-Path $Repo 'launcher') 'app'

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
function Read([string]$name) { return [IO.File]::ReadAllText((Join-Path $App $name)) }
# Comment lines out, so a call left only in a comment is not read as code.
function Code([string]$src) { return [regex]::Replace($src, '(?m)^\s*//.*$', '') }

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

function JunctionReads([string]$src) {
    $c = Code $src
    $create = Lift $c $c.IndexOf('public static bool Create(')
    $mk = Lift $c $c.IndexOf('internal static string MkLink(')
    return [pscustomobject]@{
        Unicode = [bool]($mk -and $mk.Contains('"/u /c mklink /J \"') -and
            $mk.Contains('psi.StandardOutputEncoding = Encoding.Unicode;') -and $mk.Contains('psi.StandardErrorEncoding = Encoding.Unicode;'))
        Through = [bool]($create -and $create.Contains('MkLink(link, target)') -and -not $create.Contains('ProcessStartInfo'))
    }
}
function SevenReads([string]$src) {
    $c = Code $src
    $calls = [regex]::Matches($c, 'new List<string> \{ "x",[^}]*\}')
    $run = Lift $c $c.IndexOf('static Tuple<int, string> RunProcess(')
    return [pscustomobject]@{
        Calls = $calls.Count
        Utf8Calls = @($calls | Where-Object { $_.Value.StartsWith('new List<string> { "x", "-sccUTF-8", ') }).Count
        Reads = [bool]($run -and $run.Contains('StandardOutputEncoding = new UTF8Encoding(false),') -and $run.Contains('StandardErrorEncoding = new UTF8Encoding(false),'))
        Run = $run
    }
}
function NodeReads([string]$src) {
    $c = Code $src
    return [bool]($c.Contains('psi.StandardOutputEncoding = new UTF8Encoding(false);') -and $c.Contains('psi.StandardErrorEncoding = new UTF8Encoding(false);'))
}

# ---- 1 to 3. the shipped code ---------------------------------------------------
$junction = Read 'Junction.cs'; $modlist = Read 'ModlistFetch.cs'; $skymp = Read 'SkyMp.cs'
$j = JunctionReads $junction
Yes '1. Junction.MkLink runs cmd /u /c mklink /J and reads its output and errors as UTF-16' $j.Unicode
Yes '   and Junction.Create goes through it, starting no cmd of its own' $j.Through
$s = SevenReads $modlist
Yes ("2. every 7-Zip call in ModlistFetch.cs gives it -sccUTF-8 right after x (" + $s.Utf8Calls + ' of ' + $s.Calls + ')') ($s.Calls -ge 2 -and $s.Utf8Calls -eq $s.Calls)
Yes '   and RunProcess reads its output and errors as UTF-8' $s.Reads
Yes '3. SkyMp reads node''s output and errors as UTF-8' (NodeReads $skymp)

# ---- 4. nothing else reads a program's output ------------------------------------
$known = @('Junction.cs', 'ModlistFetch.cs', 'SkyMp.cs', 'GeneratedBuild.cs')
$readers = @(Get-ChildItem -LiteralPath $App -Filter '*.cs' -File | Where-Object {
    (Code ([IO.File]::ReadAllText($_.FullName))) -match '\bRedirectStandard(Output|Error)\s*=\s*true' } | ForEach-Object Name)
$other = @($readers | Where-Object { $known -notcontains $_ })
Yes ('4. launcher code that reads another program''s output is these four and no other' + $(if ($other.Count) { ' (also: ' + ($other -join ', ') + ')' } else { '' })) ($other.Count -eq 0 -and $readers.Count -ge 4)
$gen = Code (Read 'GeneratedBuild.cs')
Yes '   GeneratedBuild drains what its tools print and keeps none of it' ($gen.Contains('p.OutputDataReceived += delegate { };') -and $gen.Contains('p.ErrorDataReceived += delegate { };'))

# ---- 5. the code before #4736 -------------------------------------------------
$oldJunction = @'
        public static bool Create(string link, string target, out string why)
        {
            string shell = null;
            try
            {
                var psi = new ProcessStartInfo("cmd.exe", "/c mklink /J \"" + link + "\" \"" + target + "\"");
                psi.RedirectStandardOutput = true;
            }
            catch (Exception ex) { shell = ex.Message; }
            return false;
        }
'@
$oldSeven = @'
        static Tuple<int, string> RunProcess(string exe, IList<string> args)
        {
            var psi = new ProcessStartInfo(exe)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            return null;
        }
        void A() { var args = new List<string> { "x", "-y", "-bso0", "-bsp0", "-o" + into, Path.Combine(work, Installer.Name) }; }
        void B() { Run(exe, new List<string> { "x", "-y", "-bso0", "-bsp0", "-o" + into, "--", archive }); }
'@
$oj = JunctionReads $oldJunction; $os = SevenReads $oldSeven
Yes '5. on the code before #4736 the readers find no UTF-16 mklink, no -sccUTF-8 and no UTF-8 read' (
    -not $oj.Unicode -and -not $oj.Through -and $os.Calls -eq 2 -and $os.Utf8Calls -eq 0 -and -not $os.Reads -and -not (NodeReads 'psi.RedirectStandardOutput = true;'))
$commented = SevenReads ($modlist.Replace('                StandardErrorEncoding = new UTF8Encoding(false),', '                // StandardErrorEncoding = new UTF8Encoding(false),'))
Yes '   and an encoding left only in a comment is not read as code' (-not $commented.Reads)

# ---- 6 to 8. run on Windows -----------------------------------------------------
if (-not $s.Run) { Done }
$runProcess = $s.Run.Replace('static Tuple<int, string> RunProcess(', 'internal static Tuple<int, string> RunProcess(')
$driver = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Thornswood;

namespace Thornswood
{
    // Stand in for launcher\app\Swallow.cs and Failure.cs: this driver has no
    // launcher.log, and only needs the reason as text.
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("note: " + where + ": " + e.Message); } }
    static class Failure { public static string Why(string where, Exception e) { return where + ": " + e.Message; } }

    // ModlistFetch's RunProcess, as shipped.
    static class Seven
    {
        $runProcess
    }
}

static class TextDriver
{
    [DllImport("kernel32.dll")] static extern bool FreeConsole();
    static int failed;

    static void Yes(string name, bool ok, string said)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || said == null ? "" : " | " + Escaped(said)));
        if (!ok) failed++;
    }
    // What a program said, with letters outside ASCII as \u numbers, so the
    // log shows what came back whatever it is read in.
    static string Escaped(string s)
    {
        var b = new StringBuilder();
        foreach (char ch in s) { if (ch >= 32 && ch < 127) b.Append(ch); else b.Append("\\u" + ((int)ch).ToString("x4")); }
        return b.ToString();
    }

    static int Main(string[] a)
    {
        string root = a[0];
        string sevenZip = a.Length > 1 ? a[1] : "";
        // The launcher is a window program with no console; this driver
        // starts with the harness's, so it gives it up, and the programs it
        // starts get a console of their own, as the launcher's do.
        FreeConsole();

        string odd = Path.Combine(root, "\u0141\u00f3d\u017a \u5f20 \u03a8");
        string target = Path.Combine(odd, "target");
        Directory.CreateDirectory(target);

        string link = Path.Combine(odd, "link");
        string said = Junction.MkLink(link, target);
        Yes("6. mklink makes the junction, and its words name that folder exactly", Junction.IsLink(link) && said.Contains(link), said);
        string again = Junction.MkLink(link, target);
        Yes("   and its refusal of a second one reads as words", again.Contains("already exists") && again.IndexOf('\uFFFD') < 0, again);

        string old = Path.Combine(odd, "link-old");
        var psi = new ProcessStartInfo("cmd.exe", "/c mklink /J \"" + old + "\" \"" + target + "\"")
        { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        string before;
        using (var pr = Process.Start(psi))
        {
            var e = pr.StandardError.ReadToEndAsync();
            before = (e.GetAwaiter().GetResult() + " " + pr.StandardOutput.ReadToEnd()).Trim();
            pr.WaitForExit();
        }
        Yes("7. the way before #4736, plain cmd /c, made the junction and lost those letters", Junction.IsLink(old) && !before.Contains(old) && before.Contains("Junction created"), before);

        if (sevenZip.Length == 0 || !File.Exists(sevenZip))
        {
            Console.WriteLine("SKIP  8, 7-Zip's reason through RunProcess: no 7-Zip at C:\\Program Files\\7-Zip\\7z.exe here");
            return failed > 0 ? 1 : 0;
        }
        string arc = Path.Combine(odd, "\u0141\u00f3d\u017a \u5f20.7z");
        File.WriteAllText(arc, "not an archive");
        string into = Path.Combine(odd, "out");
        Tuple<int, string> now = Seven.RunProcess(sevenZip, new List<string> { "x", "-sccUTF-8", "-y", "-bso0", "-bsp0", "-o" + into, "--", arc });
        Yes("8. 7-Zip told -sccUTF-8 names the archive it cannot open exactly", now.Item1 != 0 && now.Item2.Contains(arc), now.Item2);
        Tuple<int, string> was = Seven.RunProcess(sevenZip, new List<string> { "x", "-y", "-bso0", "-bsp0", "-o" + into, "--", arc });
        Yes("   and without it, as before #4736, it does not", was.Item1 != 0 && !was.Item2.Contains(arc) && was.Item2.Length > 0, was.Item2);
        return failed > 0 ? 1 : 0;
    }
}
"@

$exe = $null
try {
    $exe = Build-LauncherCode -Exe -Source $driver -File @((Join-Path $App 'Junction.cs'))
    Yes 'the shipped Junction.cs and RunProcess build with a driver' $true
} catch { Yes 'the shipped Junction.cs and RunProcess build with a driver' $false $((($_.Exception.Message -split "`n") | Select-Object -First 8) -join ' ') }
if (-not $exe) { Done }

if (-not $OnWindows) {
    Write-Host 'SKIP  6 to 8, mklink and 7-Zip run with no console: a junction, cmd and the console code page are Windows'' own'
    Done
}

$tmp = & (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'release') 'Get-ScratchDir.ps1') ('test-4736-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $seven = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
    $ErrorActionPreference = 'Continue'
    $out = @(Invoke-LauncherExe $exe $tmp $seven 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    foreach ($l in $out) {
        if ($l -like 'PASS  *') { $script:pass++ } elseif ($l -like 'FAIL  *') { $script:fail++ }
        Write-Host $l
    }
    Yes 'the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -like 'FAIL  *' }).Count -gt 0) ("exit " + $code)
}
finally {
    # The junctions first, so removing the folder never walks into the target through them.
    Get-ChildItem -LiteralPath $tmp -Recurse -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } |
        ForEach-Object { try { [IO.Directory]::Delete($_.FullName) } catch { } }
    try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
}
Done
