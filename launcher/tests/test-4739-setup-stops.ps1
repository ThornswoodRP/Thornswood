<#
  test-4739-setup-stops.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4739-setup-stops.ps1

  #4739. When setup stops, the window says why and where to go next. It sent
  people to "the Discord" with no link, though someone stuck at setup may
  not be in it yet, and some stops ("Steam is not installed on this PC.",
  "Invalid setup ownership record: ...") gave no next step at all. Now every
  stop that sends people to staff names the Thornswood Discord with the
  site's /discord link (Failure.StaffDiscord), and every stop says what to
  do next. The setup log lives in the install's own Profile, never a temp
  folder (#4711, #4746).

  This reads the real setup code and holds:
    1. Failure.StaffDiscord names the Thornswood Discord and its link;
    2. no string in setup, or in Failure, sends people to "the Discord" bare;
    3. every stop setup throws (Die and new InstallStop in InstallSteps,
       InstallWindow, InstallAgreements and InstallSkyrim) carries a next
       step, or hands its next step to Failure.Say; a stop whose sentence
       is a named one, or is built by a method of the same file, is read
       there (#5555);
    4. no setup file names a temp folder, and the setup log is made in the
       install's Profile;
    5. compiled for real (Swallow.cs, Failure.cs and InstallLog.cs, with
       Paths cut down to LogFile), each of InstallLog.Where's four answers
       and Failure's two fallbacks give the link.
  Offline. No setup or launcher is started.
#>
$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path -Parent $PSScriptRoot) 'app'
$pass = 0; $fail = 0
function Yes([string]$name, [bool]$ok) { if ($ok) { $script:pass++; Write-Host "PASS  $name" } else { $script:fail++; Write-Host "FAIL  $name" } }
function Done { Write-Host "$pass passed, $fail failed"; if ($fail) { exit 1 }; exit 0 }
function Src([string]$name) { [IO.File]::ReadAllText((Join-Path $app $name)) }

# Every string literal in C# source, comments left out: "..." with \" escapes.
function Literals([string]$code) {
    $noComments = [regex]::Replace($code, '(?m)^\s*//.*$', '')
    foreach ($m in [regex]::Matches($noComments, '"((?:[^"\\\r\n]|\\.)*)"')) { $m.Groups[1].Value }
}

$link = 'thornswood.net/discord'
$failureSrc = Src 'Failure.cs'

# ---- 1. the one place the link is ------------------------------------------------
$const = [regex]::Match($failureSrc, 'internal const string StaffDiscord = "([^"]+)";')
Yes '1. Failure.StaffDiscord is there' $const.Success
Yes ('   and names the Thornswood Discord with its link: ' + $const.Groups[1].Value) ($const.Groups[1].Value -like '*Thornswood Discord*' -and $const.Groups[1].Value.Contains($link))

# ---- 2. no bare "the Discord" ----------------------------------------------------
$setup = 'InstallSteps.cs', 'InstallWindow.cs', 'InstallAgreements.cs', 'InstallSkyrim.cs', 'InstallLog.cs', 'InstallPlace.cs', 'Failure.cs'
$bare = @()
foreach ($f in $setup) {
    foreach ($l in (Literals (Src $f))) {
        if ($l -match '\bthe Discord\b') { $bare += "$f`: $l" }
    }
}
Yes ("2. no string in setup or Failure sends people to ""the Discord"" with no link ({0} files)" -f $setup.Count) ($bare.Count -eq 0)
foreach ($b in $bare) { Write-Host "      $b" }

# ---- 3. every stop says what to do next ------------------------------------------
# The argument of each Die( and new InstallStop(, to its closing bracket,
# brackets inside strings left alone.
function Stops([string]$code) {
    foreach ($m in [regex]::Matches($code, '(?<![\w.])(Die|new InstallStop)\(')) {
        $i = $m.Index + $m.Length
        $depth = 1; $inStr = $false
        $start = $i
        while ($i -lt $code.Length -and $depth -gt 0) {
            $c = $code[$i]
            if ($inStr) {
                if ($c -eq '\') { $i++ } elseif ($c -eq '"') { $inStr = $false }
            } elseif ($c -eq '"') { $inStr = $true }
            elseif ($c -eq '(') { $depth++ } elseif ($c -eq ')') { $depth-- }
            $i++
        }
        $code.Substring($start, $i - 1 - $start)
    }
}
# What a method of the same file builds, such as InstallSkyrim's
# LeftOpenAfterRequest (#5555): its body, from the { after its name to the
# } that closes it, brackets inside strings left alone.
function Body([string]$code, [string]$name) {
    $m = [regex]::Match($code, 'static string ' + $name + '\(')
    if (-not $m.Success) { return '' }
    $i = $code.IndexOf('{', $m.Index)
    if ($i -lt 0) { return '' }
    $start = $i
    $i++
    $depth = 1; $inStr = $false
    while ($i -lt $code.Length -and $depth -gt 0) {
        $c = $code[$i]
        if ($inStr) {
            if ($c -eq '\') { $i++ } elseif ($c -eq '"') { $inStr = $false }
        } elseif ($c -eq '"') { $inStr = $true }
        elseif ($c -eq '{') { $depth++ } elseif ($c -eq '}') { $depth-- }
        $i++
    }
    $code.Substring($start, $i - $start)
}
$next = '(?i)\b(run this again|run \S+ again|setup again|try again|open it again|open Thornswood again|close and reopen|restart your PC|send staff|move or delete|choose Thornswood)'
$checked = 0
$bad = @()
foreach ($f in 'InstallSteps.cs', 'InstallWindow.cs', 'InstallAgreements.cs', 'InstallSkyrim.cs') {
    $code = Src $f
    foreach ($arg in (Stops $code)) {
        $a = $arg.Trim()
        # Die itself: static InstallStop Die(string m) { return new InstallStop(m); }
        if ($a -eq 'm' -or $a -eq 'string m') { continue }
        if ($a -match '^[A-Z]\w*$') {
            # A named sentence, such as InstallSkyrim's LeftOpen: read it.
            $c = [regex]::Match($code, 'const string ' + $a + ' = ((?:\s*"(?:[^"\\]|\\.)*"\s*\+?)+);')
            $a = $c.Groups[1].Value
        } elseif ($a -match '^([A-Z]\w*)\(') {
            # A sentence built by a method of the same file: read the method,
            # and keep what the argument adds after it, such as InstallSteps'
            # StoppedLine(step) + " Run ... again".
            $a = (Body $code $Matches[1]) + "`n" + $a
        }
        $checked++
        $words = (@(Literals $a) -join '')
        if (-not ($a.Contains('Failure.Say(') -or $words -match $next)) { $bad += "$f`: $words" }
    }
}
Yes ("3. every stop setup throws says what to do next ({0} stops)" -f $checked) ($checked -ge 15 -and $bad.Count -eq 0)
foreach ($b in $bad) { Write-Host "      no next step: $b" }
$steps = Src 'InstallSteps.cs'
Yes '   no Steam says to install Steam and Skyrim, then run this again' ($steps.Contains('"Steam is not installed on this PC. Install Steam and Skyrim Special Edition in it, then run this again."'))
Yes '   an unreadable ownership line says what to do, not "Invalid setup ownership record"' (-not $steps.Contains('Invalid setup ownership record') -and $steps.Contains('"The setup ownership list has a line setup cannot read: "'))

# ---- 4. no temp folder -----------------------------------------------------------
$temp = @()
foreach ($f in $setup) { if ((Src $f) -match 'GetTempPath|%TEMP%|\\Temp\\') { $temp += $f } }
Yes '4. no setup file names a temp folder' ($temp.Count -eq 0)
Yes '   and the setup log is made in the install''s Profile' ((Src 'InstallWindow.cs').Contains('string log = Path.Combine(profile, "setup-log.txt");'))

# ---- 5. compiled, what people read -----------------------------------------------
$paths = @"
namespace Thornswood
{
    static class Paths { public static string LogFile = null; }
    public static class Probe4739
    {
        public static string Where(string log, bool written, string launcherLog) { return InstallLog.Where(log, written, launcherLog); }
        public static string NoWhy() { return Failure.Say("test-4739", null); }
        public static string Other(System.Exception e) { return Failure.Say("test-4739", e, "Thornswood.esp"); }
    }
}
"@
$src = @((Src 'Swallow.cs'), $failureSrc, (Src 'InstallLog.cs'), $paths)
$usings = New-Object System.Collections.Generic.SortedSet[string]
$bodies = foreach ($s in $src) {
    foreach ($m in [regex]::Matches($s, '(?m)^using [A-Za-z0-9_.]+;\r?$')) { [void]$usings.Add($m.Value.Trim()) }
    [regex]::Replace($s, '(?m)^using [A-Za-z0-9_.]+;\r?\n', '')
}
$compileError = ''
try { Add-Type -TypeDefinition ((@(@($usings) -join "`n") + $bodies) -join "`n") -Language CSharp }
catch { $compileError = $_.Exception.Message }
Yes ('5. the real Swallow.cs, Failure.cs and InstallLog.cs compile' + $(if ($compileError) { ': ' + $compileError } else { '' })) (-not $compileError)
if ($compileError -or -not ('Thornswood.Probe4739' -as [type])) { Done }

$dir = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-4739-' + [Guid]::NewGuid().ToString('n'))
try {
    [void][IO.Directory]::CreateDirectory($dir)
    $log = Join-Path $dir 'setup-log.txt'
    $launcher = Join-Path $dir 'launcher.log'
    'x' | Set-Content -LiteralPath $log
    'x' | Set-Content -LiteralPath $launcher
    $answers = @(
        @('both logs', [Thornswood.Probe4739]::Where($log, $true, $launcher)),
        @('setup-log.txt only', [Thornswood.Probe4739]::Where($log, $true, (Join-Path $dir 'none.log'))),
        @('launcher.log only', [Thornswood.Probe4739]::Where($log, $false, $launcher)),
        @('no log at all', [Thornswood.Probe4739]::Where($null, $false, $null))
    )
    foreach ($a in $answers) {
        Yes ("   a stop with {0} sends people to the Thornswood Discord with its link" -f $a[0]) ($a[1].Contains('Thornswood Discord') -and $a[1].Contains($link) -and $a[1].EndsWith('.'))
    }
    Yes '   a failure with no reason says where to send the launcher log, with the link' ([Thornswood.Probe4739]::NoWhy().Contains($link))
    $odd = [Thornswood.Probe4739]::Other((New-Object System.InvalidOperationException 'odd'))
    Yes '   so does one Windows gives no plain reason for' ($odd.Contains($link) -and $odd.Contains('Try again'))
} finally {
    if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
}
Done
