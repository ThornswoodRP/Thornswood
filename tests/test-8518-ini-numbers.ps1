<#
  test-8518-ini-numbers.ps1

      pwsh -NoProfile -File .\tests\test-8518-ini-numbers.ps1

  Issue #8518. Thornswood.ini's key codes were read four different ways:
  thornswood-front.js took the leading digits and turned 0 into its default,
  thornswood-voice.js took the leading digits and kept 0, thornswood-emotes.js
  used parseInt and let the last of two lines win, and launcher\app\Keys.cs
  wanted the whole value to be a number, so "35 ; H" was its default. After a
  hand edit the launcher could name a key the game did not use.

  Now every reader reads a line one way: iniNumber, carried word for word by
  the four plugins that read the file, and IniNumber in Keys.cs. This holds:

    1. each of thornswood-front.js, -voice.js, -emotes.js and -mark.js has
       one iniNumber, and the four are the same text;
    2. each reads its numbers through it and through nothing else: the
       front's keys, ChatFade and TextSize, voice's grab, the emote wheel's key
       and the mark key;
    3. one set of lines, written to files, read by all four plugins'
       iniNumber with node and by Keys.cs's IniNumber built with the .NET
       SDK the launcher builds with, gives the same number everywhere, and
       the number each line should give;
    4. Keys.cs names a key set to 0 or -1 "not bound", and the Settings
       panel in the game says "not set".

  Reads the repository; writes only its own folder under the temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$plugins = [ordered]@{}
foreach ($n in 'front', 'voice', 'emotes', 'mark') {
    $plugins[$n] = [IO.Path]::Combine($Repo, 'game', 'plugins', "thornswood-$n.js")
}
$keysCs = [IO.Path]::Combine($Repo, 'launcher', 'app', 'Keys.cs')
$settingsJs = [IO.Path]::Combine($Repo, 'game', 'ui', 'thornswood-settings.js')

# The function and the comment over it, with the indent it sits at taken off.
function Get-Reader([string]$src) {
    $head = 'function iniNumber(text, key, fallback) {'
    $lines = $src -split "`r?`n"
    $at = @(for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i].TrimStart() -ceq $head) { $i } })
    if ($at.Count -ne 1) { return $null }
    $i = $at[0]
    $indent = $lines[$i].Substring(0, $lines[$i].Length - $head.Length)
    $from = $i
    if ($from -gt 0 -and $lines[$from - 1] -ceq ($indent + '*/')) {
        while ($from -gt 0 -and $lines[$from] -cne ($indent + '/*')) { $from-- }
    }
    $to = $i + 1
    while ($to -lt $lines.Count -and $lines[$to] -cne ($indent + '}')) { $to++ }
    if ($to -ge $lines.Count) { return $null }
    return (@($lines[$from..$to] | ForEach-Object { if ($_.StartsWith($indent)) { $_.Substring($indent.Length) } else { $_ } }) -join "`n")
}

# ---- 1. one function, word for word ----------------------------------------
$texts = [ordered]@{}
foreach ($n in $plugins.Keys) { $texts[$n] = Get-Reader ([IO.File]::ReadAllText($plugins[$n])) }
foreach ($n in $plugins.Keys) {
    Yes "1. thornswood-$n.js has one iniNumber, with the comment that says what it reads" ($null -ne $texts[$n] -and $texts[$n].StartsWith('/*') -and $texts[$n] -match '#8518')
}
$first = $texts['front']
$differ = @($plugins.Keys | Where-Object { $texts[$_] -cne $first })
Yes ('   and the four are the same text' + $(if ($differ.Count) { ' (not: ' + ($differ -join ', ') + ')' } else { '' })) ($null -ne $first -and -not $differ.Count)

# ---- 2. read through it and nothing else -----------------------------------
$src = @{}
foreach ($n in $plugins.Keys) { $src[$n] = [IO.File]::ReadAllText($plugins[$n]) }
# The readers it replaced: a pattern that took the digits after "name =".
$oldWay = '\\s*=\\s*(\\d+)'
foreach ($n in $plugins.Keys) {
    Yes "2. thornswood-$n.js reads no number out of the file any other way" (-not $src[$n].Contains($oldWay) -and $src[$n] -notmatch 'parseInt\(raw')
}
Yes '   the front: every key with iniNumber, and ChatFade and TextSize too' ($src['front'] -match "const v = iniNumber\(text, 'ChatFade', 10\);" -and $src['front'] -match "const v = iniNumber\(text, 'TextSize', 100\);")
Yes '   voice: both of its grabs go to iniNumber' (([regex]::Matches($src['voice'], 'const grab = function \(key, fallback\) \{ return iniNumber\((ini|text), key, fallback\); \};')).Count -eq 2)
Yes '   the emote wheel: key() is iniNumber over the file''s text' ($src['emotes'] -match 'function key\(name, fallback\) \{ return iniNumber\(ini, name, fallback\); \}')
Yes '   the mark key: iniNumber' ($src['mark'] -match "markKey = iniNumber\(text, 'MarkKey', markKey\);")
$cs = [IO.File]::ReadAllText($keysCs)
Yes '   and Keys.cs reads each key with IniNumber, with nothing left of the reader it had' ($cs -match 'DikName\(IniNumber\(ReadText\(ThornIni\), key, fallback\)\)' -and $cs -notmatch 'ParseCode|ReadIni\(')

# ---- 3. one set of lines through every reader -------------------------------
# Name, the key, its fallback, the file's text and the number it should give.
$cases = @(
    @('a plain line', 'WheelKey', 34, "WheelKey = 35`n", 35),
    @('a comment after the number', 'WheelKey', 34, "WheelKey = 35 ; H`n", 35),
    @('a # comment with no spaces', 'WheelKey', 34, "WheelKey=35#H`n", 35),
    @('a ; comment with no space', 'WheelKey', 34, "WheelKey = 35;H`n", 35),
    @('-1, not bound', 'WheelKey', 34, "WheelKey = -1`n", -1),
    @('0, not bound', 'WheelKey', 34, "WheelKey = 0`n", 0),
    @('-0', 'WheelKey', 34, "WheelKey = -0`n", 0),
    @('leading zeros', 'WheelKey', 34, "WheelKey = 007`n", 7),
    @('spaces round everything', 'WheelKey', 34, "   WheelKey   =   47   `n", 47),
    @('tabs round everything', 'WheelKey', 34, "`tWheelKey`t=`t48`t`n", 48),
    @('the name in another case', 'WheelKey', 34, "wheelkey = 18`n", 18),
    @('a letter', 'WheelKey', 34, "WheelKey = G`n", 34),
    @('no value', 'WheelKey', 34, "WheelKey =`n", 34),
    @('a number run into a letter', 'WheelKey', 34, "WheelKey = 35H`n", 34),
    @('two numbers', 'WheelKey', 34, "WheelKey = 3 5`n", 34),
    @('a plus sign', 'WheelKey', 34, "WheelKey = +35`n", 34),
    @('a decimal', 'WheelKey', 34, "WheelKey = 35.5`n", 34),
    @('ten digits', 'WheelKey', 34, "WheelKey = 1234567890`n", 34),
    @('a no-break space before the number', 'WheelKey', 34, "WheelKey =$([char]0xA0)35`n", 34),
    @('digits that are not 0 to 9', 'WheelKey', 34, "WheelKey = $([char]0x663)$([char]0x665)`n", 34),
    @('commented lines, then the line', 'WheelKey', 34, "; WheelKey = 16`n# WheelKey = 17`n  ;WheelKey = 30`nWheelKey = 18`n", 18),
    @('two lines: the first', 'WheelKey', 34, "WheelKey = 18`nWheelKey = 19`n", 18),
    @('two lines, the first unreadable: the fallback', 'WheelKey', 34, "WheelKey = G`nWheelKey = 19`n", 34),
    @('a name that is not the key', 'WheelKey', 34, "WheelKeys = 20`nWheel Key = 21`nXWheelKey = 22`n", 34),
    @('a byte order mark before the first line', 'WheelKey', 34, "$([char]0xFEFF)WheelKey = 21`n", 21),
    @('CRLF and a section', 'WheelKey', 34, "[Emotes]`r`nPageKey = 15`r`nWheelKey = 22`r`n", 22),
    @('lines ended by CR alone', 'WheelKey', 34, "PageKey = 1`rWheelKey = 23`r", 23),
    @('a line separator inside the comment', 'WheelKey', 34, "WheelKey = 35 ; a$([char]0x2028)b`n", 35),
    @('an empty file', 'WheelKey', 34, '', 34),
    @('a dotless i in the name', 'Microphone', 1, "M$([char]0x131)crophone = 0`n", 1),
    @('a Kelvin sign in the name', 'WheelKey', 34, "Wheel$([char]0x212A)ey = 0`n", 34),
    @('the voice port with a comment', 'VoicePort', 7778, "VoicePort = 7779 ; dev`n", 7779)
)

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ini-numbers-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $tmp
try {
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $list = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $cases.Count; $i++) {
        [IO.File]::WriteAllText((Join-Path $tmp "case-$i.txt"), [string]$cases[$i][3], $utf8)
        $list.Add(('{0}|{1}|{2}' -f $i, $cases[$i][1], $cases[$i][2]))
    }
    [IO.File]::WriteAllLines((Join-Path $tmp 'cases.txt'), $list, $utf8)

    # Each plugin's own iniNumber, lifted out and run on the files' bytes.
    $js = @'
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const out = [];
for (const file of process.argv.slice(3)) {
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split(/\r?\n/);
  const head = 'function iniNumber(text, key, fallback) {';
  const at = lines.findIndex((l) => l.trim() === head);
  const indent = lines[at].slice(0, lines[at].length - head.length);
  let to = at + 1;
  while (lines[to] !== indent + '}') { to++; }
  const iniNumber = new Function(lines.slice(at, to + 1).join('\n') + '\nreturn iniNumber;')();
  const name = path.basename(file);
  for (const row of fs.readFileSync(path.join(dir, 'cases.txt'), 'utf8').split(/\r?\n/)) {
    if (!row) { continue; }
    const p = row.split('|');
    const text = fs.readFileSync(path.join(dir, 'case-' + p[0] + '.txt'), 'utf8');
    out.push(name + '|' + p[0] + '|' + String(iniNumber(text, p[1], Number(p[2]))));
  }
}
console.log(out.join('\n'));
'@
    $jsPath = Join-Path $tmp 'run.js'
    [IO.File]::WriteAllText($jsPath, $js, $utf8)

    $got = @{}
    $ErrorActionPreference = 'Continue'
    $said = @(& node $jsPath $tmp @($plugins.Values) 2>&1 | ForEach-Object { [string]$_ })
    $nodeCode = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    Yes '3. node ran the four plugins'' iniNumber over the lines' ($nodeCode -eq 0)
    if ($nodeCode -ne 0) { $said | Select-Object -First 10 | ForEach-Object { Write-Host "      $_" } }
    foreach ($l in $said) {
        $p = $l -split '\|'
        if ($p.Count -eq 3) { $got[($p[0] -replace '^thornswood-|\.js$', '') + '#' + $p[1]] = $p[2] }
    }

    # Keys.cs's own IniNumber, built with a driver, on the same files as
    # Keys.cs reads them (File.ReadAllText), and the names All() gives.
    $driver = @'
using System;
using System.IO;
using System.Linq;

namespace Thornswood
{
    static class Paths { public static string Game; }
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("noted " + where + ": " + e.Message); } }

    static class IniNumbersTest
    {
        static int Main(string[] args)
        {
            string dir = args[0];
            foreach (string row in File.ReadAllLines(Path.Combine(dir, "cases.txt")))
            {
                if (row.Length == 0) continue;
                string[] p = row.Split('|');
                string text = File.ReadAllText(Path.Combine(dir, "case-" + p[0] + ".txt"));
                Console.WriteLine("keys|" + p[0] + "|" + Keys.IniNumber(text, p[1], int.Parse(p[2])));
            }
            string game = Path.Combine(dir, "game");
            string ini = Path.Combine(game, "Data\\SKSE\\Plugins\\Thornswood.ini");
            Directory.CreateDirectory(Path.GetDirectoryName(ini));
            File.WriteAllText(ini, "WheelKey = 35 ; H\nPushToTalk = 0\nLookActionInvite = -1\n");
            Paths.Game = game;
            Console.WriteLine("all|" + string.Join(",", Keys.All().Select(b => b.Id + "=" + b.Value)));
            return 0;
        }
    }
}
'@
    $exe = $null
    try { $exe = Build-LauncherCode -Exe -Main 'Thornswood.IniNumbersTest' -Source $driver -File @($keysCs) }
    catch { ($_.Exception.Message -split "`n") | Select-Object -First 20 | ForEach-Object { Write-Host "      $_" } }
    Yes '   Keys.cs builds with the driver, with the .NET SDK the launcher builds with' ($null -ne $exe)
    $all = ''
    if ($exe) {
        $ErrorActionPreference = 'Continue'
        $said = @(Invoke-LauncherExe $exe $tmp 2>&1 | ForEach-Object { [string]$_ })
        $code = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        Yes '   and ran Keys.cs''s IniNumber over the same lines' ($code -eq 0)
        foreach ($l in $said) {
            $p = $l -split '\|'
            if ($p.Count -eq 3 -and $p[0] -eq 'keys') { $got['keys#' + $p[1]] = $p[2] }
            elseif ($p.Count -eq 2 -and $p[0] -eq 'all') { $all = $p[1] }
            else { Write-Host "      $l" }
        }
    }

    $readers = @($plugins.Keys) + @('keys')
    for ($i = 0; $i -lt $cases.Count; $i++) {
        $want = [string]$cases[$i][4]
        $each = @($readers | ForEach-Object { '{0} {1}' -f $_, $(if ($got.ContainsKey("$_#$i")) { $got["$_#$i"] } else { 'nothing' }) })
        $wrong = @($readers | Where-Object { $got["$_#$i"] -ne $want })
        Yes ("   {0}: {1}, in all five" -f $cases[$i][0], $want) (-not $wrong.Count)
        if ($wrong.Count) { Write-Host ('      ' + ($each -join ', ')) }
    }

    # ---- 4. 0 and -1 are not bound ------------------------------------------
    Write-Host "      $all"
    Yes '4. Keys.cs names a key set to 0 or -1 "not bound", and reads past a comment' ($all -match '(^|,)emotewheel=H(,|$)' -and $all -match '(^|,)ptt=not bound(,|$)' -and $all -match '(^|,)party=not bound(,|$)')
    Yes '   and the Settings panel in the game says not set' ([IO.File]::ReadAllText($settingsJs).Contains("if (!(n > 0)) { return 'not set'; }"))
}
finally {
    try { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction Stop } catch { }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
