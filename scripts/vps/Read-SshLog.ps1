<#
  Read-SshLog.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-SshLog'                                          from any session with gh, a cloud thread included
      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-SshLog -From 2026-12-22T02:30 -Minutes 10 -All'  every line of ten minutes, from a time in UTC
      .\scripts\vps\Read-SshLog.ps1 -Events <file> -Sshd <program>                              anywhere, for the harness

  Says what the box's ssh service wrote about the logins it took and turned away, and the limits it turns them away by.

  WHY THIS EXISTS. Issue #9789. Three box reads started together lost their
  login: sshd closed the connection before it said a word, and all the reads'
  own logs could say was that. What sshd decided is in its log on the box,
  the Windows event log OpenSSH/Operational, which nothing here read.

  WHAT IT PRINTS. The settings sshd counts connections by, from sshd -T
  (PerSourcePenalties and its exemptions, PerSourceMaxStartups, MaxStartups,
  LoginGraceTime, LogLevel). How far back the log goes, since Windows drops
  its oldest lines when it is full. Then, for the window: how many logins
  sshd took, how many connections ended without a login, how many it turned
  away and for what reason, and the lines that say so, each with its time in
  UTC. With -All, every line of the window. At most 400 lines either way,
  the count of the rest said.

  An address that is not the box's own (127.0.0.1 or ::1) is printed as
  [address], and a key by nothing but the word key.

  Reads only: it writes nothing and connects to nothing.
  tests\test-9789-ssh-log.ps1 runs it over a log of its own.

  Exits 0 with what it found, 1 when the log or sshd cannot be read.
#>
[CmdletBinding()]
param(
    # The window's start, in UTC. Without it the window ends now.
    [ValidatePattern('^$|^20[0-9]{2}-[01][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]$')][string]$From = '',
    [ValidateRange(1, 20160)][int]$Minutes = 1440,
    [switch]$All,
    # The harness's own: a JSON list of { at, text } in place of the event
    # log, and the program asked for its settings in place of the box's sshd.
    [string]$Events = '',
    [string]$Sshd = (Join-Path ([string]$env:ProgramFiles) 'OpenSSH\sshd.exe')
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$LogName = 'OpenSSH/Operational'
$Most = 400

$utc = [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal'
$start = if ($From) { [DateTime]::ParseExact($From, 'yyyy-MM-ddTHH:mm', [Globalization.CultureInfo]::InvariantCulture, $utc) }
         else { [DateTime]::UtcNow.AddMinutes(-$Minutes) }
$end = $start.AddMinutes($Minutes)

# ---- the limits --------------------------------------------------------------------
if (-not (Get-Command $Sshd -ErrorAction SilentlyContinue)) { Write-Host "STOP. There is no $Sshd here, so its settings cannot be read."; exit 1 }
$ErrorActionPreference = 'Continue'
$settings = @(& $Sshd -T 2>&1 | ForEach-Object { [string]$_ })
$rc = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($rc -ne 0) { Write-Host ("STOP. sshd -T ended $rc and gave no settings: " + (($settings | Select-Object -Last 2) -join ' ')); exit 1 }
Write-Host 'What sshd counts connections by (sshd -T)'
foreach ($s in $settings) { if ($s -match '^(?i:persource\w*|maxstartups|logingracetime|loglevel)\s') { Write-Host ('  ' + $s) } }

# ---- the log -----------------------------------------------------------------------
$lines = New-Object System.Collections.Generic.List[object]
Write-Host ''
if ($Events) {
    foreach ($e in @([IO.File]::ReadAllText($Events) | ConvertFrom-Json -DateKind String)) {
        $at = [DateTime]::Parse([string]$e.at, [Globalization.CultureInfo]::InvariantCulture, $utc)
        if ($at -ge $start -and $at -lt $end) { $lines.Add([pscustomobject]@{ At = $at; Text = [string]$e.text }) }
    }
} else {
    try { $log = Get-WinEvent -ListLog $LogName }
    catch { Write-Host ("STOP. The event log $LogName does not open: " + $_.Exception.Message); exit 1 }
    # An empty log has no oldest event, and Get-WinEvent says that as an
    # error of this one kind, as it does for a window with nothing in it.
    $none = 'NoMatchingEventsFound*'
    try { $first = Get-WinEvent -LogName $LogName -Oldest -MaxEvents 1 }
    catch { if ($_.FullyQualifiedErrorId -notlike $none) { throw }; $first = $null }
    Write-Host ('The log {0}: {1}, {2} lines, at most {3:0.0} MB, from {4}' -f $LogName, $(if ($log.IsEnabled) { 'on' } else { 'OFF' }), $log.RecordCount,
        ($log.MaximumSizeInBytes / 1MB), $(if ($first) { $first.TimeCreated.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss') + ' UTC' } else { 'nothing' }))
    try { $found = @(Get-WinEvent -FilterHashtable @{ LogName = $LogName; StartTime = $start.ToLocalTime(); EndTime = $end.ToLocalTime() }) }
    catch { if ($_.FullyQualifiedErrorId -notlike $none) { throw }; $found = @() }
    [array]::Reverse($found)
    foreach ($e in $found) {
        # The program and its words, as sshd hands them over, or the message
        # of an event that carries neither.
        $words = @($e.Properties | ForEach-Object { [string]$_.Value })
        $lines.Add([pscustomobject]@{ At = $e.TimeCreated.ToUniversalTime(); Text = $(if ($words.Count) { $words -join ': ' } else { [string]$e.Message }) })
    }
}

# sshd's own words (sshd.c drop_connection and child_reap, srclimit.c
# srclimit_penalise, auth.c auth_log, packet.c), at OpenSSH 10.4.
$took = 0; $noLogin = 0; $away = @{}
$shown = New-Object System.Collections.Generic.List[string]
foreach ($l in $lines) {
    $t = ($l.Text -replace '\s+', ' ').Trim()
    $why = ''
    $tells = $false
    if ($t -match '\bAccepted \S+ for ') { $took++ }
    elseif ($t -match 'drop connection #\d+ from \S+ on \S+ (.+)$') { $why = $Matches[1]; $tells = $true }
    elseif ($t -match '\[preauth\]' -and $t -match 'Connection (closed|reset)|Unable to negotiate|Disconnected|Received disconnect') { $noLogin++ }
    elseif ($t -match 'penalty|rate-limited|Timeout before authentication|MaxStartups|crash|terminated abnormally|\b(error|fatal):') { $tells = $true }
    if ($why) { $away[$why] = 1 + $(if ($away.ContainsKey($why)) { $away[$why] } else { 0 }) }
    if (-not ($All -or $tells)) { continue }
    $t = $t -replace 'SHA256:[A-Za-z0-9+/=]+', 'key'
    $t = [regex]::Replace($t, '(?<![\w.:])(?:\d{1,3}(?:\.\d{1,3}){3}|(?=[0-9A-Fa-f:]*:[0-9A-Fa-f:]*:)[0-9A-Fa-f:]{3,39}(?:\.\d{1,3}){0,3})(?![\w:])', {
        param($m) if ($m.Value -match '^(127\.\d+\.\d+\.\d+|::1)$' -or $m.Value -match '^\d\d:\d\d:\d\d$') { $m.Value } else { '[address]' } })
    $shown.Add(('  {0:yyyy-MM-dd HH:mm:ss.fff}  {1}' -f $l.At, $t))
}
Write-Host ('From {0:yyyy-MM-dd HH:mm} to {1:yyyy-MM-dd HH:mm} UTC: {2} lines' -f $start, $end, $lines.Count)
Write-Host "  $took logins taken"
Write-Host "  $noLogin connections ended without a login"
$total = 0; foreach ($k in $away.Keys) { $total += $away[$k] }
Write-Host "  $total connections turned away"
foreach ($k in ($away.Keys | Sort-Object)) { Write-Host ('    {0}  {1}' -f $away[$k], $k) }
if ($shown.Count) {
    Write-Host ''
    foreach ($s in ($shown | Select-Object -First $Most)) { Write-Host $s }
    if ($shown.Count -gt $Most) { Write-Host ('  ... and {0} more' -f ($shown.Count - $Most)) }
}
exit 0
