<#
  Read-CheckInFails.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-CheckInFails -Days 7'      from any session with gh, a cloud thread included
      .\scripts\vps\Read-CheckInFails.ps1 -Folder <session log sets> -Rows <sessions.json> -Days 7   anywhere, for the harness

  Prints the lines of launcher.log that name a failed character check-in,
  from the games played on Dev in the last -Days, and nothing else from any
  log. Issue #5854, for #4518.

  WHY THIS EXISTS. #4518 (a new character on Dev sometimes reads as a
  stranger) is settled by one failed check-in from a current launcher. When
  one fails, the launcher writes it to launcher.log (ShellChars.cs, CheckIn):

      2026-11-30T20:15:01Z  thornswood.net is not answering, so your characters were not checked in. The game still starts. (character 123456789: Timeout after 15000 ms)
      2026-11-30T20:15:01Z  Could not check profile 123456789 in with thornswood.net: <why>

  and the launcher sends its log to the site when the game closes, which
  keeps it on the box in C:\Thornswood-Docs\data\session-logs, one set a
  session, with the session's row (who, channel, start, end) in
  data\sessions.json. Read-SessionLogs brings down every log of one session,
  or of one profile on one day, so finding a failed check-in meant knowing
  whose game it was first. This looks through every Dev game in the window.

  WHICH GAME A LINE IS FROM. One install plays Main and Dev (#5608), and the
  launcher sends the last part of one launcher.log, so a set's log also holds
  lines of that account's earlier games, on either server, and the same line
  comes in more than one set. A line is counted once per account, line and
  time, and belongs to the account's first game, by when it ended, that
  ended at or after the line: the check-in at Play is written just before the
  game starts and the one at the character menu while it runs, so both come
  before that game's end and after the game before it ended. A line is
  printed only when that game's row says Dev. A line from before the
  account's oldest game the site still keeps a row for started, or whose game
  has no row, is counted and not printed, since its server can't be told. Only lines with the launcher's
  UTC time (#6844) are read; older logs gave the PC's own clock.

  WHAT IT PRINTS. For each line, oldest first: when it was written by the
  box's clock (Mountain), the session it belongs to (Read-SessionLogs
  -Session brings down the rest of that session's logs), and the line's own
  words. Nothing else from inside a log. Box-Run.ps1 seals what it prints to
  whoever asked.

  Reads only. Opens the folder's files, writes nothing, connects to nothing.
  Runs in PowerShell 7 and Windows PowerShell 5.1.
  tests\test-5854-checkin-fails.ps1 runs it against sets and rows of its own.

  Exits 0 with the lines, or with "no failed check-ins on Dev" and how many
  sets were read; 1 when -Days is not 1 to 30 or the folder is not there.
#>
[CmdletBinding()]
param(
    # The site's session log sets.
    [string]$Folder = 'C:\Thornswood-Docs\data\session-logs',
    # The site's session rows.
    [string]$Rows = 'C:\Thornswood-Docs\data\sessions.json',
    # The window, in days, ending now.
    [int]$Days = 7
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Stop([string]$why) {
    Write-Host "STOP. $why"
    exit 1
}

if ($Days -lt 1 -or $Days -gt 30) { Stop 'Say the window with -Days, 1 to 30.' }
if (-not (Test-Path -LiteralPath $Folder)) { Stop "There is no $Folder, so there are no session logs to read here." }

# The launcher's words: LauncherLog.Line (a UTC stamp, two spaces, the
# message) and the two failures CheckIn writes in ShellChars.cs. Change both
# together; tests\test-5854-checkin-fails.ps1 holds them to each other.
$FailLine = '^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)  (thornswood\.net is not answering, so your characters were not checked in\. The game still starts\. \(character \d+(?:: .*)?\)|Could not check profile \d+ in with thornswood\.net: .*?)\s*$'
# The site's rule for a session id (sessionKey in site/lib/sessions.js).
$KeyRule = '^[A-Za-z0-9-]{8,64}$'

$inv = [Globalization.CultureInfo]::InvariantCulture
$utcStyles = [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal

function Field($o, [string]$name) {
    if ($null -eq $o) { return $null }
    $p = $o.PSObject.Properties[$name]
    if ($p) { return $p.Value }
    return $null
}
function Num($v) {
    $n = 0.0
    if ($null -eq $v -or -not [double]::TryParse([string]$v, [Globalization.NumberStyles]::Float, $inv, [ref]$n)) { return 0.0 }
    return $n
}

# ---- the rows --------------------------------------------------------------------------
# Each account's games, as { session, channel, start, end }, end in ms by the
# site's clock. A game with no end yet ends when it started, until its own set
# says when its logs came in.
$games = @{}
function AddGame([string]$who, [string]$key, [string]$channel, [double]$start, [double]$end) {
    if (-not $games.ContainsKey($who)) { $games[$who] = New-Object System.Collections.Generic.List[object] }
    $games[$who].Add([pscustomobject]@{ Session = $key; Channel = $channel; Start = $start; End = [Math]::Max($end, $start) })
}
$rowCount = 0
if (Test-Path -LiteralPath $Rows) {
    # Into a variable first: Windows PowerShell 5.1 hands a JSON array down
    # the pipeline as one object.
    $parsed = $null
    try { $parsed = [IO.File]::ReadAllText($Rows) | ConvertFrom-Json } catch {
        Stop "sessions.json would not read ($($_.Exception.Message)), so no line can be told Dev from Main."
    }
    foreach ($r in @($parsed)) {
        if ($null -eq $r) { continue }
        $key = [string](Field $r 'session')
        $who = [string](Field $r 'who')
        if (-not $key -or -not $who) { continue }
        AddGame $who $key ([string](Field $r 'channel')) (Num (Field $r 'start')) (Num (Field $r 'end'))
        $rowCount++
    }
} else {
    Stop "There is no $Rows, so no line can be told Dev from Main."
}

# ---- the sets --------------------------------------------------------------------------
$until = Get-Date
$since = $until.AddDays(-$Days)
$sinceUtc = $until.ToUniversalTime().AddDays(-$Days)
$read = 0
$bad = 0
$found = New-Object System.Collections.Generic.List[object]
$seen = @{}
$files = @(Get-ChildItem -LiteralPath $Folder -Filter '*.json' -File | Where-Object { $_.LastWriteTime -ge $since })
$sets = New-Object System.Collections.Generic.List[object]
foreach ($f in $files) {
    $set = $null
    try { $set = [IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json } catch { $set = $null }
    $logs = Field $set 'logs'
    $key = [string](Field $set 'session')
    if ($null -eq $logs -or $key -notmatch $KeyRule) { $bad++; continue }
    $read++
    $who = [string](Field $set 'who')
    $at = Num (Field $set 'at')
    # A game whose logs came in has ended by then, whatever its row says.
    $mine = $null
    if ($games.ContainsKey($who)) { $mine = @($games[$who] | Where-Object { $_.Session -eq $key }) | Select-Object -First 1 }
    # A set whose game has no row: when it started is not known, and neither
    # is its server, so what falls in it is counted and never printed.
    if ($mine) { $mine.End = [Math]::Max($mine.End, $at) } else { AddGame $who $key '' 0 $at }
    $sets.Add([pscustomobject]@{ Who = $who; Logs = $logs })
}

$older = 0
$unknown = 0
foreach ($s in $sets) {
    $p = $s.Logs.PSObject.Properties['launcher.log']
    if (-not $p -or -not $p.Value) { continue }
    $mine = @($games[$s.Who] | Sort-Object End)
    foreach ($line in ([string]$p.Value -split "`r?`n")) {
        $m = [regex]::Match($line, $FailLine)
        if (-not $m.Success) { continue }
        $t = [DateTime]::MinValue
        if (-not [DateTime]::TryParseExact($m.Groups[1].Value, "yyyy-MM-dd'T'HH:mm:ss'Z'", $inv, $utcStyles, [ref]$t)) { continue }
        if ($t -lt $sinceUtc) { continue }
        $id = $s.Who + '|' + $m.Groups[1].Value + '|' + $m.Groups[2].Value
        if ($seen.ContainsKey($id)) { continue }
        $seen[$id] = $true
        $ms = ([DateTimeOffset]::new($t, [TimeSpan]::Zero)).ToUnixTimeMilliseconds()
        $game = $null
        for ($i = 0; $i -lt $mine.Count; $i++) {
            if ($mine[$i].End -ge $ms) { if ($i -gt 0) { $game = $mine[$i] } elseif ($mine[$i].Start -le $ms) { $game = $mine[$i] }; break }
        }
        if ($null -eq $game) { $older++; continue }
        if (-not $game.Channel) { $unknown++; continue }
        if ($game.Channel -ne 'dev') { continue }
        $found.Add([pscustomobject]@{ When = $t; Session = $game.Session; Words = $m.Groups[2].Value })
    }
}

Write-Host ("Failed check-ins on Dev from {0} to {1}: {2} session log set(s) read, {3} that would not read, {4} session row(s)." -f
    $since.ToString('yyyy-MM-dd h:mm tt', $inv), $until.ToString('yyyy-MM-dd h:mm tt', $inv), $read, $bad, $rowCount)
if ($older) { Write-Host "$older failed check-in line(s) are older than any game the site still keeps a row for, so their server can't be told; not printed." }
if ($unknown) { Write-Host "$unknown failed check-in line(s) are from a game with no row saying its server; not printed." }
if (-not $found.Count) {
    Write-Host 'No failed check-ins on Dev in the window.'
    exit 0
}
Write-Host ''
foreach ($f in @($found | Sort-Object When)) {
    Write-Host ('{0}  session {1}  {2}' -f $f.When.ToLocalTime().ToString('yyyy-MM-dd h:mm:ss tt', $inv), $f.Session, $f.Words)
}
exit 0
