<#
  test-5854-checkin-fails.ps1

      pwsh -NoProfile -File .\tests\test-5854-checkin-fails.ps1

  WHY THIS EXISTS. Issue #5854, for #4518. A failed character check-in is a
  line in launcher.log, which the launcher sends to the site at game close,
  and no gate verb could find one without knowing whose game it was.
  scripts\vps\Read-CheckInFails.ps1 prints only those lines, from the games
  played on Dev in a window.

  What it checks:
    1. the reader's words are the launcher's and the site's: the two failure
       lines CheckIn writes (ShellChars.cs) and LauncherLog.Line's UTC stamp,
       the folder and sessions.json, a set's shape and file time, the row's
       channel; and the gate takes the verb as one that only reads, with
       -Days alone and no out folder;
    2. the reader, run against sets and rows made here: it prints both kinds
       of failure from a Dev game, once though two sets carry the line, and
       nothing else from any log; it leaves out a failure from a Main game on
       the same install, one older than the window, one older than the
       account's oldest row and one from a game with no row, and says how
       many; a set that will not read is counted; a window with nothing
       exits 0 and says so; and it stops on -Days outside 1 to 30, a missing
       folder and missing rows.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$reader = Join-Path $repo 'scripts/vps/Read-CheckInFails.ps1'
Yes 'the reader is there' (Test-Path -LiteralPath $reader)
if (-not (Test-Path -LiteralPath $reader)) { Done }
$readerText = [IO.File]::ReadAllText($reader)

# ---- 1. the words ---------------------------------------------------------------------
Write-Host 'the words'
$chars = [IO.File]::ReadAllText((Join-Path $repo 'launcher/app/ShellChars.cs'))
$swallow = [IO.File]::ReadAllText((Join-Path $repo 'launcher/app/Swallow.cs'))
$sessions = [IO.File]::ReadAllText((Join-Path $repo 'site/lib/sessions.js'))
$serverlogs = [IO.File]::ReadAllText((Join-Path $repo 'site/lib/serverlogs.js'))
Yes 'the launcher writes the not answering failure in the words the reader takes' (
    $chars -match '"thornswood\.net is not answering, so your characters were not " \+\s+"checked in\. The game still starts\. \(character " \+ id \+\s+\(st\.NetFailure\.Length > 0 \? ": " \+ st\.NetFailure : ""\) \+ "\)"\);' -and
    $readerText.Contains('thornswood\.net is not answering, so your characters were not checked in\. The game still starts\. \(character \d+(?:: .*)?\)'))
Yes 'the launcher writes the refused failure in the words the reader takes, both places it does' (
    ([regex]::Matches($chars, 'PresenceLog\("Could not check profile " \+ id \+ " in with thornswood\.net: " \+')).Count -eq 2 -and
    $readerText.Contains('Could not check profile \d+ in with thornswood\.net: .*?'))
Yes 'a launcher.log line is the UTC stamp, two spaces and the message' (
    $swallow.Contains('Text(Stamp(DateTime.UtcNow) + "  " + message + Environment.NewLine);') -and
    $swallow.Contains("ToString(`"yyyy-MM-dd'T'HH:mm:ss'Z'`", CultureInfo.InvariantCulture)") -and
    $readerText.Contains("'^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)  (") -and $readerText.Contains("`"yyyy-MM-dd'T'HH:mm:ss'Z'`""))
Yes 'the site keeps the sets in data\session-logs and the rows in data\sessions.json' (
    $sessions.Contains("const SLOGS = path.join(DATA, 'session-logs');") -and
    $sessions.Contains("const SESSIONS = path.join(DATA, 'sessions.json');") -and
    $readerText.Contains("'C:\Thornswood-Docs\data\session-logs'") -and $readerText.Contains("'C:\Thornswood-Docs\data\sessions.json'"))
Yes 'a set is { session, who, at, logs } and its file carries its own time' (
    $sessions -match 'session: key,\s+who: String\(who\),' -and $sessions -match 'at: Date\.now\(\),' -and
    $sessions.Contains('fs.utimesSync(file, new Date(at), new Date(at));'))
Yes 'a row says dev, main or nothing for its server' ($serverlogs.Contains("return (s === 'dev' || s === 'main') ? s : '';") -and
    $readerText.Contains("`$game.Channel -ne 'dev'"))
$verbs = [IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/gate/verbs.json')) | ConvertFrom-Json
$verb = $verbs.verbs.PSObject.Properties['Read-CheckInFails']
Yes 'the gate runs it as a verb that only reads, with -Days alone and no out folder' (
    $null -ne $verb -and $verb.Value.script -eq 'scripts/vps/Read-CheckInFails.ps1' -and $verb.Value.onlyReads -eq $true -and
    $null -eq $verb.Value.PSObject.Properties['out'] -and (@($verb.Value.params.PSObject.Properties.Name) -join ',') -eq 'Days')
if ($null -ne $verb) {
    $rule = $verb.Value.params.Days
    Yes 'the gate''s -Days rule takes 1 to 30 and nothing else' (
        @(1..30 | Where-Object { "$_" -notmatch $rule }).Count -eq 0 -and
        @('0', '31', '100', '07', '-1', '7 ', '') | Where-Object { $_ -match $rule } | Measure-Object | ForEach-Object { $_.Count -eq 0 })
}

# ---- 2. the reader --------------------------------------------------------------------
Write-Host ''
Write-Host 'the reader'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-5854-' + [guid]::NewGuid().ToString('N'))
$logs = Join-Path $tmp 'session-logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
$rows = Join-Path $tmp 'sessions.json'

$now = [DateTime]::UtcNow
$now = $now.AddTicks(-($now.Ticks % [TimeSpan]::TicksPerSecond))
function Ms([datetime]$t) { [DateTimeOffset]::new($t.ToUniversalTime(), [TimeSpan]::Zero).ToUnixTimeMilliseconds() }
function Stamp([datetime]$t) { $t.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", [Globalization.CultureInfo]::InvariantCulture) }
function PutSet([string]$key, [string]$who, [datetime]$at, [string]$launcher, [string]$other) {
    $file = Join-Path $logs ($key + '.json')
    $set = [ordered]@{ session = $key; who = $who; at = (Ms $at); bytes = 10
        logs = [ordered]@{ 'launcher.log' = $launcher; 'skyrim-platform.log' = $other } }
    [IO.File]::WriteAllText($file, ($set | ConvertTo-Json -Depth 5))
    (Get-Item -LiteralPath $file).LastWriteTime = $at.ToLocalTime()
}
$secret = 'INSIDE-A-LOG-' + [guid]::NewGuid().ToString('N')
$notAnswering = 'thornswood.net is not answering, so your characters were not checked in. The game still starts. (character {0}: Timeout after 15000 ms)'
$refused = 'Could not check profile {0} in with thornswood.net: The site says this character belongs to another account.'

# One install, account 111: Main games three and two days ago, then a Dev game a day
# ago, then a Dev game three hours ago. Each set's launcher.log carries the
# tail of the one log, so the newer sets repeat the older lines.
$mainStart = $now.AddDays(-2); $mainEnd = $mainStart.AddHours(1)
$dev1Start = $now.AddDays(-1); $dev1End = $dev1Start.AddHours(1)
$dev2Start = $now.AddHours(-3); $dev2End = $dev2Start.AddHours(1)
$beforeRows = $now.AddDays(-4)
$oldDev = $now.AddDays(-12)
$lineBeforeRows = (Stamp $beforeRows) + '  ' + ($notAnswering -f 9001)
$lineMain = (Stamp $mainStart.AddSeconds(-5)) + '  ' + ($notAnswering -f 9002)
$lineMainOk = (Stamp $mainStart.AddSeconds(-4)) + '  checked character 9003 in with thornswood.net'
$lineDev1 = (Stamp $dev1Start.AddSeconds(-5)) + '  ' + ($notAnswering -f 9004)
$lineDev1Menu = (Stamp $dev1Start.AddMinutes(20)) + '  ' + ($refused -f 9005)
$lineDev1Other = (Stamp $dev1Start.AddMinutes(21)) + "  Starting the game on launcher 1.3.200, game files of 1.3.200, windowed. $secret"
$lineDev2 = (Stamp $dev2Start.AddSeconds(-5)) + '  ' + ($notAnswering -f 9006) + "`r"
$log1 = @($lineBeforeRows, $lineMain, $lineMainOk) -join "`n"
$log2 = @($log1, $lineDev1, $lineDev1Menu, $lineDev1Other) -join "`n"
$log3 = @($log2, $lineDev2) -join "`n"
PutSet 'main000000001' '111' $mainEnd.AddMinutes(1) $log1 "game line $secret"
PutSet 'dev0000000001' '111' $dev1End.AddMinutes(1) $log2 "game line $secret"
PutSet 'dev0000000002' '111' $dev2End.AddMinutes(1) $log3 "game line $secret"
# Account 222 played Dev twelve days ago, outside a 7 day window, and a set
# came in for a game of 333 that has no row.
PutSet 'dev0000000003' '222' $oldDev.AddHours(1) ((Stamp $oldDev.AddMinutes(10)) + '  ' + ($notAnswering -f 9007)) ''
$noRow = $now.AddHours(-6)
PutSet 'norow00000001' '333' $noRow.AddHours(1) ((Stamp $noRow) + '  ' + ($refused -f 9008)) ''
$badFile = Join-Path $logs 'broken000001.json'
[IO.File]::WriteAllText($badFile, '{ not json')
(Get-Item -LiteralPath $badFile).LastWriteTime = $now.AddHours(-1).ToLocalTime()

$rowsList = @(
    [ordered]@{ session = 'main000000000'; who = '111'; profile = 9003; channel = 'main'; start = (Ms $now.AddDays(-3)); end = (Ms $now.AddDays(-3).AddHours(1)) },
    [ordered]@{ session = 'main000000001'; who = '111'; profile = 9003; channel = 'main'; start = (Ms $mainStart); end = (Ms $mainEnd) },
    [ordered]@{ session = 'dev0000000001'; who = '111'; profile = 9004; channel = 'dev'; start = (Ms $dev1Start); end = (Ms $dev1End) },
    [ordered]@{ session = 'dev0000000002'; who = '111'; profile = 9006; channel = 'dev'; start = (Ms $dev2Start); end = 0 },
    [ordered]@{ session = 'dev0000000003'; who = '222'; profile = 9007; channel = 'dev'; start = (Ms $oldDev); end = (Ms $oldDev.AddHours(1)) }
)
[IO.File]::WriteAllText($rows, (ConvertTo-Json -InputObject $rowsList -Depth 5))

function Run([string[]]$extra, [string]$folder = $logs, [string]$rowFile = $rows) {
    $args2 = @('-NoProfile', '-File', $reader, '-Folder', $folder, '-Rows', $rowFile) + $extra
    $text = (& pwsh @args2 2>&1 | Out-String)
    return [pscustomobject]@{ Code = $LASTEXITCODE; Text = $text }
}
function Count([string]$text, [string]$what) { ([regex]::Matches($text, [regex]::Escape($what))).Count }

$r = Run @('-Days', '7')
Yes 'a 7 day window exits 0' ($r.Code -eq 0)
Yes 'it prints the not answering failure from Play on Dev, once, as its own game''s' (
    (Count $r.Text ($notAnswering -f 9004)) -eq 1 -and $r.Text -match 'session dev0000000001  thornswood\.net is not answering[^\n]*9004')
Yes 'it prints the refused failure from the character menu on Dev, once' (
    (Count $r.Text ($refused -f 9005)) -eq 1 -and $r.Text -match 'session dev0000000001  Could not check profile 9005')
Yes 'it prints a failure from a game still running, by when its logs came in' (
    (Count $r.Text ($notAnswering -f 9006)) -eq 1 -and $r.Text -match 'session dev0000000002  thornswood\.net is not answering[^\n]*9006')
Yes 'it prints them oldest first, by the box''s clock' (
    $r.Text.IndexOf('(character 9004') -lt $r.Text.IndexOf('profile 9005') -and $r.Text.IndexOf('profile 9005') -lt $r.Text.IndexOf('(character 9006') -and
    $r.Text.Contains($dev1Start.AddSeconds(-5).ToLocalTime().ToString('yyyy-MM-dd h:mm:ss tt', [Globalization.CultureInfo]::InvariantCulture)))
Yes 'it leaves out the failure from the Main game on the same install' (-not $r.Text.Contains('character 9002'))
Yes 'it prints nothing else from any log' (-not $r.Text.Contains($secret) -and -not $r.Text.Contains('checked character 9003') -and
    -not $r.Text.Contains('Starting the game') -and -not $r.Text.Contains('game line'))
Yes 'a failure older than the window is left out' (-not $r.Text.Contains('character 9007'))
Yes 'a failure from before the account''s oldest kept game is counted, not printed' (
    -not $r.Text.Contains('character 9001') -and $r.Text.Contains('1 failed check-in line(s) are older than any game'))
Yes 'a failure from a game with no row is counted, not printed' (
    -not $r.Text.Contains('profile 9008') -and $r.Text.Contains('1 failed check-in line(s) are from a game with no row'))
Yes 'a set that will not read is counted' ($r.Text -match '4 session log set\(s\) read, 1 that would not read, 5 session row\(s\)')

$r = Run @('-Days', '30')
Yes 'a 30 day window takes the older Dev game too' ($r.Code -eq 0 -and (Count $r.Text ($notAnswering -f 9007)) -eq 1 -and
    $r.Text -match 'session dev0000000003  thornswood')

$quiet = Join-Path $tmp 'quiet'
New-Item -ItemType Directory -Force -Path $quiet | Out-Null
PutSet 'main000000009' '111' $now.AddHours(-1) $lineMain ''
Copy-Item -LiteralPath (Join-Path $logs 'main000000009.json') -Destination $quiet
Remove-Item -LiteralPath (Join-Path $logs 'main000000009.json')
(Get-Item -LiteralPath (Join-Path $quiet 'main000000009.json')).LastWriteTime = $now.AddHours(-1).ToLocalTime()
$r = Run @('-Days', '7') $quiet
Yes 'a window with no Dev failure exits 0 and says so' ($r.Code -eq 0 -and $r.Text.Contains('No failed check-ins on Dev in the window.') -and
    -not $r.Text.Contains('character 9002'))

$r = Run @('-Days', '0')
Yes '-Days 0 is refused' ($r.Code -eq 1 -and $r.Text.Contains('1 to 30'))
$r = Run @('-Days', '31')
Yes '-Days 31 is refused' ($r.Code -eq 1 -and $r.Text.Contains('1 to 30'))
$r = Run @('-Days', '7') (Join-Path $tmp 'nothing-here')
Yes 'a missing session log folder exits 1 and says so' ($r.Code -eq 1 -and $r.Text.Contains('there are no session logs to read here'))
$r = Run @('-Days', '7') $logs (Join-Path $tmp 'no-rows.json')
Yes 'missing rows exit 1, since Dev can''t be told from Main' ($r.Code -eq 1 -and $r.Text.Contains('no line can be told Dev from Main'))

Remove-Item -LiteralPath $tmp -Recurse -Force
Done
