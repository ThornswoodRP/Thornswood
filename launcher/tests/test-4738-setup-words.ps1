<#
  test-4738-setup-words.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4738-setup-words.ps1

  The setup window says its checks and last lines in plain words, and its
  bookkeeping goes to the log only (#4738).

  Every line the install said went to the window: into the log box and onto
  the status line, which a screen reader reads aloud. So the window showed
  "[next] Address library  the collection installs this", "[MISS] Launcher",
  and "1,234 files recorded, so uninstalling can take them back out"; a
  failed check ended "1 check failed" without naming it; and the last lines
  said "Install the collection in Vortex" without saying what the collection
  is or that Vortex is a program of its own.

  WHAT THIS HOLDS.
    Read from the code (runs anywhere):
      1. InstallSteps.cs says no [ok], [next] or [MISS] code.
      2. Its bookkeeping (what was recorded for uninstalling, how long the
         copy took, linked names replaced) goes through Note, the log only.
      3. The install window gives the steps its log as that note.
      4. A failed check stops the window with the steps' own sentence, which
         names what is missing.
      5. The last lines say what the mod collection is, and that Vortex is a
         separate program and where to get it.
      5b. The window's Installed page is drawn from the checks' results and
         not out of the lines, which carry no codes to find them by.
    Built and run (the .NET SDK the launcher builds with), the real
    InstallSteps against a pretend Steam copy and package, with the window's
    lines and the log's kept apart:
      6. Every check, in every state, is a plain sentence with no code.
      7. An install into the Steam copy: no line for the window holds a code
         or bookkeeping, and the log has the bookkeeping.
      8. The online client missing: the last line names it and says what to do.
#>
[CmdletBinding()]
param([string]$Repo, [string]$Scratch)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with (#498, #4823)
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }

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
$steps = [IO.File]::ReadAllText((Join-Path $App 'InstallSteps.cs')).Replace("`r", '')
$window = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs')).Replace("`r", '')
$code = '\[(ok|next|MISS)\]'

# ---- 1 to 5, read from the code -----------------------------------------------
# Strings in the code, with comment lines left out: a comment may quote the old codes.
$stepsCode = (($steps -split "`n") | Where-Object { $_.TrimStart() -notmatch '^//' }) -join "`n"
$literals = @([regex]::Matches($stepsCode, '"(?:[^"\\\n]|\\.)*"') | ForEach-Object { $_.Value } | Where-Object { $_ -match $code })
Yes '1. InstallSteps.cs says no [ok], [next] or [MISS] code' ($literals.Count -eq 0) ($literals -join ', ')
foreach ($line in @(
        'Note("  " + owned.Count.ToString("n0", CultureInfo.InvariantCulture) + " files recorded, so uninstalling can take them back out");',
        'Note(string.Format(CultureInfo.InvariantCulture, "  installing the mods, {0:mm\\:ss}", clock.Elapsed));',
        'if (n > 0) Note("  " + n + " linked file(s) replaced by copies of their own, so nothing was written through them");')) {
    Yes ('2. to the log only: ' + $line.Substring(0, [Math]::Min(60, $line.Length))) ($steps.Contains($line))
}
Yes '2. Note goes to the constructor''s note, which is say only for a caller with one place for lines' (
    $steps.Contains('void Note(string s) { note(s); }') -and $steps.Contains('this.note = note ?? say;'))
Yes '3. the install window gives the steps its log as the note' ($window.Contains('() => stopAsked, OnStep, Log);'))
Yes '4. a failed check stops the window with the steps'' own sentence' ($window.Contains('why = steps.FailedLine();') -and $steps.Contains('return FailedWords(Missed);'))
Yes '5. the last lines say what the mod collection is' ($steps.Contains('Install the Thornswood mod collection, the set of mods the server runs, from the card the launcher shows.'))
Yes '5. and that Vortex is a separate program, and where to get it' (
    $steps.Contains('It installs with Vortex, a free mod manager from Nexus Mods and a separate program: if you do not have it yet, download it from nexusmods.com/site/mods/1 first.'))

# When the lines lost their codes the page still looked for them, so its list
# of checks was empty after every install.
Yes '5b. the Installed page is drawn from the checks'' results' (
    $steps.Contains('Results.AddRange(checks);') -and $window.Contains('results = steps.Results;') -and
    $window.Contains('foreach (KeyValuePair<string, bool> check in results) Checked(ok, check.Value, check.Key);') -and
    -not ((($window -split "`n") | Where-Object { $_.TrimStart() -notmatch '^//' }) -join "`n" -match $code))
$first = [regex]::Match($window, 'said\.StartsWith\("(Install [^"]*)"').Groups[1].Value
Yes '5b. and knows the collection step by the words the steps say' ($first.Length -gt 0 -and $steps.Contains('". ' + $first)) $first

# ---- 6 to 8, built and run ------------------------------------------------------
if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  6 to 8, the install steps built and run: the .NET SDK the launcher builds with is not on this machine'
    Done
}

$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using Thornswood;

static class SetupWordsDriver
{
    static int Main(string[] a)
    {
        var o = new MemoryStream();
        using (var w = new Utf8JsonWriter(o))
        {
            w.WriteStartObject();
            if (a[0] == "words")
            {
                w.WriteStartArray("words");
                foreach (string key in new[] { "Game 1.6.1170", "Script Extender", "Multiplayer", "Address library", "Load order", "Launcher" })
                    foreach (InstallSteps.Check state in new[] { InstallSteps.Check.Found, InstallSteps.Check.Later, InstallSteps.Check.Missing })
                        w.WriteStringValue(InstallSteps.CheckWords(key, state));
                w.WriteEndArray();
            }
            else
            {
                var c = new InstallChoice { Root = a[1], Package = a[2], SteamRoot = a[3], SteamGame = a[4], MakeOwnGame = false };
                var shown = new List<string>();
                var logged = new List<string>();
                var s = new InstallSteps(c, shown.Add, f => { }, q => true, null, null, logged.Add);
                try { s.Run(); w.WriteNull("stop"); }
                catch (InstallStop e) { w.WriteString("stop", e.Message); }
                w.WriteNumber("bad", s.Bad);
                w.WriteString("failed", s.FailedLine());
                w.WriteStartArray("results");
                foreach (KeyValuePair<string, bool> r in s.Results) w.WriteStringValue(r.Key + "=" + r.Value);
                w.WriteEndArray();
                w.WriteStartArray("shown");
                foreach (string l in shown) w.WriteStringValue(l);
                w.WriteEndArray();
                w.WriteStartArray("logged");
                foreach (string l in logged) w.WriteStringValue(l);
                w.WriteEndArray();
            }
            w.WriteEndObject();
        }
        Console.Out.Write(Encoding.UTF8.GetString(o.ToArray()));
        return 0;
    }
}
'@
$swallow = @'
using System;
namespace Thornswood
{
    static class Swallow
    {
        public static void Note(string where, Exception ex) { }
    }
}
'@

$dll = $null
try {
    $dll = Build-LauncherCode -Exe -Source @($driver, $swallow) -File @(
        (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'), (Join-Path $App 'PathFence.cs'),
        (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'WholeFile.cs')) `
        -Resource @{ 'skyrim-files.json' = (Join-Path (Join-Path $Repo 'records') 'skyrim-files.json') }
} catch { Yes 'the install steps build with a driver' $false $_.Exception.Message; Done }
Yes 'the install steps build with a driver' ($null -ne $dll)
if (-not $dll) { Done }

function Json([object[]]$out) {
    $text = ($out -join "`n")
    try { return $text | ConvertFrom-Json } catch { return [pscustomobject]@{ stop = ('the driver said: ' + $text); bad = -1; shown = @(); results = @(); logged = @(); failed = ''; words = @() } }
}

# 6. every check in every state
$w = Json @(Invoke-LauncherExe $dll 'words')
$coded = @($w.words | Where-Object { $_ -match $code -or $_ -notmatch '\.$' })
Yes '6. every check, in every state, is a plain sentence with no code' ($w.words.Count -eq 18 -and $coded.Count -eq 0) ($coded -join ' / ')

$sep = [IO.Path]::DirectorySeparatorChar
function Under([string]$dir, [string]$rel) { return [IO.Path]::Combine($dir, $rel.Replace('\', [string]$sep)) }
function Put([string]$path, [string]$text) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path)
    [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false)))
}
$T = Join-Path $Scratch ('setup-words-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
function Fixture([string]$name, [bool]$client) {
    $base = Join-Path $T $name
    $steam = Join-Path $base 'Steam'
    $game = Under $steam 'steamapps\common\Skyrim Special Edition'
    Put (Join-Path $game 'SkyrimSE.exe') 'not 1.6.1170'
    Put (Under $game 'Data\Skyrim.esm') 'bethesda'
    $pkg = Join-Path $base 'package'
    Put (Under $pkg 'Game\Data\Fixture-4738.esp') 'ours'
    if ($client) { Put (Under $pkg 'Game\Data\SKSE\Plugins\MpClientPlugin.dll') 'client' }
    $root = Join-Path $base 'Thornswood'
    Put (Under $root 'Profile\accepted.json') '{}'
    return [pscustomobject]@{ Steam = $steam; Game = $game; Package = $pkg; Root = $root }
}
function Install($f) {
    $oldXdg = $env:XDG_DATA_HOME
    $env:XDG_DATA_HOME = (Join-Path $T 'LocalAppData')
    try { return Json @(Invoke-LauncherExe $dll 'install' $f.Root $f.Package $f.Steam $f.Game) }
    finally { $env:XDG_DATA_HOME = $oldXdg }
}
$bookkeeping = 'files recorded, so uninstalling|installing the mods, \d|linked file\(s\) replaced'

try {
    # 7. into the Steam copy: the shape that records files for uninstalling
    $r = Install (Fixture 'steam-copy' $true)
    Yes '7. the install ran to its checks' ($null -eq $r.stop -and $r.bad -eq 0) ([string]$r.stop + ' bad=' + $r.bad)
    $badShown = @($r.shown | Where-Object { $_ -match $code -or $_ -match $bookkeeping })
    Yes '7. no line for the window holds a check code or bookkeeping' ($badShown.Count -eq 0) ($badShown -join ' / ')
    Yes '7. the log has what was recorded for uninstalling, and how long the copy took' (
        @($r.logged | Where-Object { $_ -match 'files recorded, so uninstalling' }).Count -eq 1 -and
        @($r.logged | Where-Object { $_ -match 'installing the mods, \d' }).Count -eq 1) ($r.logged -join ' / ')
    Yes '7. the window says the collection brings the script extender' (
        @($r.shown | Where-Object { $_ -eq '  The script extender, which lets Skyrim load Thornswood, is not here yet. The mod collection brings it.' }).Count -eq 1)

    Yes '7. the results name every check, for the Installed page' (
        ($r.results -join ',') -match '^Game 1\.6\.1170=False,Script Extender=False,Multiplayer=True,Address library=False,Load order=(True|False),Launcher=True$') ($r.results -join ',')

    # 8. the online client missing
    $r = Install (Fixture 'no-client' $false)
    Yes '8. a missing online client fails the install' ($r.bad -eq 1) ('bad=' + $r.bad)
    Yes '8. its last line names it and says what to do' (
        $r.failed.StartsWith("Thornswood is installed but not ready to play: Thornswood's online client is missing. Send staff a screenshot of this window in ") -and
        @($r.shown)[-1] -eq $r.failed) $r.failed
}
finally {
    if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force }
}
Done
