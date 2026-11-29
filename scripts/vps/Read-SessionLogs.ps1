<#
  Read-SessionLogs.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-SessionLogs -Days 1'                       from any session with gh, a cloud thread included
      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-SessionLogs -Name lucky -Days 2'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-SessionLogs -Session 0f3c2a9e-...'
      pwsh scripts/vps/Remote.ps1 -File scripts/vps/Read-SessionLogs.ps1 -Arguments '-Days 1 -Out C:\Thornswood-Gate\x'   on the box, from One
      .\scripts\vps\Read-SessionLogs.ps1 -Folder <log sets> -Sessions <sessions.json> -Out <folder>                   anywhere, for the harness

  Brings back the whole log set one session's launcher sent at game close,
  with that session's row. Issue #6230.

  WHY THIS EXISTS. As the game closes, the launcher sends its own log, the
  game's (skyrim-platform.log, the page's, the load order) and Crash Logger's
  crash log when one was written, to the site, which keeps each set in
  C:\Thornswood-Docs\data\session-logs\<session>.json and the session's row
  in data\sessions.json. Those are on the box. A cloud thread holds no key to
  the box (#2841), and until this no verb of the gate read a set whole, so on
  15 Nov a tester's freeze, and on 29 Nov a tester's crash, could only be read
  from One, by hand. Read-CursorLines and the other readers take a few lines
  each for one question; the line that explains a crash is seldom one of them.

  WHAT IT DOES. Picks the sessions whose set was written in the last -Days
  days (1 unless said), newest first, and of those only the one named by
  -Session, the ones whose row's name holds -Name (any case), or the ones
  whose row played -Profile. For each, it prints the row (when, which
  server, launcher version, character, how long, how it ended, what the
  site's trouble rules found) and which logs the set holds with their sizes,
  and, given -Out, writes the set into a folder of its own there: row.json
  and each log under its own name. Twenty sets at most, newest first; it says
  so when there were more.

  WHO SEES IT. What it prints and writes names an account and holds a
  person's logs, so it is never put anywhere anybody else can read. Through
  the gate, Box-Run.ps1 seals both to the asker (the gate's "out" folder
  comes back sealed with the run), so the run's log carries none of it. The
  thread that reads one deletes its copy when it is done.

  Reads only. Opens the two places, writes only into -Out, connects to
  nothing. Runs in PowerShell 7 and Windows PowerShell 5.1, on the box and
  anywhere. tests\test-6230-session-logs.ps1 runs it against sets of its own.

  Exits 0 with what it found (or "no session log sets" and how many were
  read), 1 when the log folder is not there.
#>
[CmdletBinding()]
param(
    # The site's session log sets.
    [string]$Folder = 'C:\Thornswood-Docs\data\session-logs',
    # The site's session rows.
    [string]$Sessions = 'C:\Thornswood-Docs\data\sessions.json',
    # The window, in days, ending now, by when the set was written.
    [int]$Days = 1,
    # One session, by the id the launcher gave it.
    [string]$Session = '',
    # Sessions whose row's name holds this, in any case.
    [string]$Name = '',
    # Sessions that played this character (profile) number.
    [int]$Profile = 0,
    # Where each set is written, in a folder of its own. The gate sets it.
    [string]$Out = ''
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# The most sets one run brings back.
$Most = 20

if (-not (Test-Path -LiteralPath $Folder)) {
    Write-Host "STOP. There is no $Folder, so there are no session logs to read here."
    exit 1
}

function Get-Field($o, [string]$name) {
    if ($null -eq $o) { return $null }
    $p = $o.PSObject.Properties[$name]
    if ($p) { return $p.Value }
    return $null
}

# Milliseconds since 1970 as the box's own clock says it, or '' for none.
function Say-When($ms) {
    $n = 0.0
    if ($null -eq $ms -or -not [double]::TryParse([string]$ms, [ref]$n) -or $n -le 0) { return '' }
    $at = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$n).LocalDateTime
    return $at.ToString('yyyy-MM-dd h:mm:ss tt', [Globalization.CultureInfo]::InvariantCulture)
}

# The rows, by session id, newest last as the site keeps them.
$rows = @{}
if (Test-Path -LiteralPath $Sessions) {
    $list = $null
    try { $list = [IO.File]::ReadAllText($Sessions) | ConvertFrom-Json } catch { $list = $null }
    if ($null -eq $list) {
        Write-Host "The session rows in $Sessions would not read, so each set is shown without its row."
    } else {
        foreach ($r in @($list)) {
            $id = [string](Get-Field $r 'session')
            if ($id) { $rows[$id] = $r }
        }
    }
} else {
    Write-Host "There is no $Sessions, so each set is shown without its row."
}

$since = (Get-Date).AddDays(-$Days)
$read = 0
$bad = 0
$picked = New-Object System.Collections.Generic.List[object]
$sets = @(Get-ChildItem -LiteralPath $Folder -Filter '*.json' -File |
    Where-Object { $_.LastWriteTime -ge $since } | Sort-Object LastWriteTime -Descending)
foreach ($f in $sets) {
    $set = $null
    try { $set = [IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json } catch { $set = $null }
    if ($null -eq $set -or $null -eq (Get-Field $set 'logs')) { $bad++; continue }
    $read++
    $id = [string](Get-Field $set 'session')
    if (-not $id) { $id = [IO.Path]::GetFileNameWithoutExtension($f.Name) }
    $row = $null
    if ($rows.ContainsKey($id)) { $row = $rows[$id] }

    if ($Session -and $id -ne $Session) { continue }
    if ($Name) {
        $n = [string](Get-Field $row 'name')
        if (-not $n -or $n.IndexOf($Name, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
    }
    if ($Profile -gt 0) {
        $played = @()
        if ($row) {
            $played += @(Get-Field $row 'profiles') | Where-Object { $null -ne $_ } | ForEach-Object { [int]$_ }
            $played += [int](Get-Field $row 'profile')
        }
        if ($played -notcontains $Profile) { continue }
    }
    $picked.Add([pscustomobject]@{ Id = $id; Set = $set; Row = $row; File = $f })
}

$what = "From $($since.ToString('yyyy-MM-dd h:mm tt', [Globalization.CultureInfo]::InvariantCulture)): $read session log set(s) read, $bad that would not read."
if (-not $picked.Count) {
    Write-Host $what
    Write-Host 'No session log sets match.'
    exit 0
}
Write-Host $what
Write-Host ("{0} match{1}." -f $picked.Count, $(if ($picked.Count -gt $Most) { ", the newest $Most of them below" } else { '' }))

$n = 0
foreach ($p in $picked) {
    $n++
    if ($n -gt $Most) { break }
    $row = $p.Row
    $set = $p.Set
    Write-Host ''
    Write-Host ("Session {0}, set written {1}" -f $p.Id, (Say-When (Get-Field $set 'at')))
    if ($row) {
        $chan = [string](Get-Field $row 'channel'); if (-not $chan) { $chan = 'not said' }
        Write-Host ("  {0}, server {1}, launcher {2}" -f [string](Get-Field $row 'name'), $chan, [string](Get-Field $row 'version'))
        Write-Host ("  started {0}, ended {1}, {2} minute(s), {3}" -f (Say-When (Get-Field $row 'start')), (Say-When (Get-Field $row 'end')),
            [string](Get-Field $row 'minutes'), $(if ([string](Get-Field $row 'why')) { [string](Get-Field $row 'why') } else { 'no end said' }))
        $prof = @(@(Get-Field $row 'profiles') | Where-Object { $null -ne $_ })
        Write-Host ("  character {0}{1}" -f [string](Get-Field $row 'profile'), $(if ($prof.Count) { ', played ' + ($prof -join ', ') } else { '' }))
        $tr = [string](Get-Field $row 'trouble')
        if ($tr) {
            Write-Host ("  trouble ({0}): {1}" -f [string](Get-Field $row 'troubleAt'), $tr)
            $tf = [string](Get-Field $row 'troubleFile')
            if ($tf) { Write-Host ("    from {0}: {1}" -f $tf, [string](Get-Field $row 'troubleLine')) }
        } else {
            Write-Host '  trouble: none found'
        }
    } else {
        Write-Host '  no row for it in the session rows'
    }
    $names = @($set.logs.PSObject.Properties | ForEach-Object { $_.Name })
    foreach ($ln in $names) {
        Write-Host ("  {0,-30} {1,9} characters" -f $ln, ([string]$set.logs.$ln).Length)
    }
    if ($names -notcontains 'crash.log') { Write-Host '  no crash.log in the set: the launcher found none written by Crash Logger in this session' }
    $resent = Get-Field $set 'resent'
    if ($resent) { Write-Host "  sent again $resent time(s) after the first" }

    if ($Out) {
        $stamp = ''
        $atMs = Get-Field $set 'at'
        if ($atMs) { $stamp = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$atMs).LocalDateTime.ToString('yyyyMMdd-HHmm') + '-' }
        $safe = ($p.Id -replace '[^A-Za-z0-9-]', '')
        $dir = Join-Path $Out ($stamp + $safe)
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        if ($row) { [IO.File]::WriteAllText((Join-Path $dir 'row.json'), ($row | ConvertTo-Json -Depth 6), $utf8) }
        foreach ($ln in $names) {
            $file = ($ln -replace '[^A-Za-z0-9._-]', '_')
            [IO.File]::WriteAllText((Join-Path $dir $file), [string]$set.logs.$ln, $utf8)
        }
        Write-Host ("  written to {0}" -f $dir)
    }
}
if (-not $Out) { Write-Host ''; Write-Host 'Given -Out, each set is written there whole; the gate sets it.' }
exit 0
