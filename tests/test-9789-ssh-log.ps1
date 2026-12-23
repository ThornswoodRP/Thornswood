<#
  test-9789-ssh-log.ps1

      pwsh -NoProfile -File .\tests\test-9789-ssh-log.ps1

  WHY THIS EXISTS. Issue #9789. Box reads started together lost their login,
  and what the box's sshd wrote about it could not be read from here.
  scripts\vps\Read-SshLog.ps1 reads it, through the gate.

  What it checks:
    1. the gate takes the verb as one that only reads, with -From, -Minutes
       and -All alone, and holds -From to a time and -Minutes to a number;
    2. the reader, run over a log made here from the lines OpenSSH 10.4 wrote
       when three runs that each asked for the box's keys were started
       together: it prints the settings that turn an address away and none of
       the others; it counts the logins, the connections that never logged in
       and the ones turned away by reason; it prints the lines that say so
       and, with -All, every line; it keeps to its window; it prints no
       address but the box's own and no key; and it stops when sshd is not
       there or gives no settings.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# ---- 1. the verb ----------------------------------------------------------------------
. (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
$verbs = Read-ThornswoodGateVerbs (Join-Path $repo 'scripts/vps/gate/verbs.json')
function Asked([string]$line) { $r = Test-ThornswoodGateRequest -Line $line -Verbs $verbs; if ($r.Ok) { $r.Args -join '|' } else { 'REFUSED' } }
$v = $verbs.verbs.PSObject.Properties['Read-SshLog']
Yes 'the gate runs it as a verb that only reads' ($null -ne $v -and $v.Value.script -eq 'scripts/vps/Read-SshLog.ps1' -and $v.Value.onlyReads -eq $true -and -not $v.Value.PSObject.Properties['build'])
Yes '  with -From, -Minutes and -All' ((Asked 'Read-SshLog -From 2026-12-22T02:30 -Minutes 10 -All') -eq '-From|2026-12-22T02:30|-Minutes|10|-All' -and (Asked 'Read-SshLog') -eq '')
Yes '  and nothing else' ((Asked 'Read-SshLog -Events x') -eq 'REFUSED' -and (Asked 'Read-SshLog -Sshd x') -eq 'REFUSED' -and
    (Asked 'Read-SshLog -From yesterday') -eq 'REFUSED' -and (Asked 'Read-SshLog -Minutes ten') -eq 'REFUSED')

# ---- 2. the reader --------------------------------------------------------------------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9789-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $reader = Join-Path $repo 'scripts/vps/Read-SshLog.ps1'
    # sshd -T, as a script of its own.
    $sshd = Join-Path $tmp 'sshd.ps1'
    [IO.File]::WriteAllText($sshd, @'
if ("$args" -cne '-T') { exit 9 }
'port 22'
'maxstartups 10:30:100'
'persourcepenalties crash:90.000000 authfail:5.000000 noauth:1.000000 max:600.000000 min:15.000000'
'PerSourcePenaltyExemptList none'
'logingracetime 120'
'authorizedkeysfile .ssh/authorized_keys'
exit 0
'@)
    $bad = Join-Path $tmp 'bad.ps1'
    [IO.File]::WriteAllText($bad, "'no hostkeys available'`nexit 1`n")
    $log = @(
        @('2026-12-22T02:20:00Z', 'Accepted publickey for Administrator from 127.0.0.1 port 1 ssh2: ED25519 SHA256:beforethewindow'),
        @('2026-12-22T02:33:21Z', 'Connection closed by 127.0.0.1 port 58456 [preauth]'),
        @('2026-12-22T02:33:21Z', 'Unable to negotiate with 127.0.0.1 port 58484: no matching host key type found. Their offer: sk-ecdsa-sha2-nistp256@openssh.com [preauth]'),
        @('2026-12-22T02:33:21Z', 'Accepted publickey for thornswood-deploy from 127.0.0.1 port 58500 ssh2: ED25519 SHA256:F7dPK7bVO3UeG1dztMsnCkbXsjU+wbuznGKeF9Nfh4c'),
        @('2026-12-22T02:33:22Z', 'srclimit_penalise: 127.0.0.1/32: activating ipv4 penalty of 15.222 seconds for penalty: connections without attempting authentication'),
        @('2026-12-22T02:33:22Z', 'drop connection #1 from [127.0.0.1]:58640 on [127.0.0.1]:22 penalty: connections without attempting authentication'),
        @('2026-12-22T02:33:22Z', 'drop connection #0 from [127.0.0.1]:58642 on [127.0.0.1]:22 penalty: connections without attempting authentication'),
        @('2026-12-22T02:33:23Z', 'drop connection #12 from [203.0.113.9]:60400 on [127.0.0.1]:22 Maxstartups'),
        @('2026-12-22T02:33:24Z', 'error: kex_exchange_identification: 2001:db8::7 went away'),
        @('2026-12-22T02:50:00Z', 'drop connection #0 from [127.0.0.1]:9 on [127.0.0.1]:22 afterthewindow'))
    $events = Join-Path $tmp 'events.json'
    [IO.File]::WriteAllText($events, (ConvertTo-Json @($log | ForEach-Object { @{ at = $_[0]; text = 'sshd: ' + $_[1] } })))
    function Read-It([string[]]$more, [string]$with = $sshd) {
        $out = @(& (Get-Process -Id $PID).Path -NoProfile -File $reader -Events $events -Sshd $with @more 2>&1 | ForEach-Object { [string]$_ })
        return [pscustomobject]@{ Code = $LASTEXITCODE; Text = $out -join "`n" }
    }

    $r = Read-It @('-From', '2026-12-22T02:30', '-Minutes', '10')
    Yes 'it ends 0' ($r.Code -eq 0)
    Yes 'it prints the settings that turn an address away' ($r.Text.Contains('persourcepenalties crash:90') -and $r.Text.Contains('PerSourcePenaltyExemptList none') -and
        $r.Text.Contains('maxstartups 10:30:100') -and $r.Text.Contains('logingracetime 120'))
    Yes '  and none of the others' (-not $r.Text.Contains('authorizedkeysfile') -and $r.Text -notmatch '(?m)^\s*port 22')
    Yes 'it counts the logins and the connections that never logged in' ($r.Text.Contains('1 logins taken') -and $r.Text.Contains('2 connections ended without a login'))
    Yes '  and the ones turned away, by reason' ($r.Text.Contains('3 connections turned away') -and $r.Text.Contains('2  penalty: connections without attempting authentication') -and $r.Text.Contains('1  Maxstartups'))
    Yes 'it prints the lines that say so, with their time' ($r.Text.Contains('2026-12-22 02:33:22.000  sshd: srclimit_penalise: 127.0.0.1/32: activating ipv4 penalty of 15.222 seconds') -and
        $r.Text.Contains('drop connection #1 from [127.0.0.1]:58640'))
    Yes '  and not the rest' (-not $r.Text.Contains('Accepted publickey') -and -not $r.Text.Contains('port 58456'))
    Yes 'it keeps to its window' ($r.Text.Contains('8 lines') -and -not $r.Text.Contains('afterthewindow'))
    Yes 'it prints no address but the box''s own' (-not $r.Text.Contains('203.0.113.9') -and -not $r.Text.Contains('2001:db8') -and $r.Text.Contains('from [[address]]:60400') -and $r.Text.Contains('[address] went away'))

    $r = Read-It @('-From', '2026-12-22T02:30', '-Minutes', '10', '-All')
    Yes 'with -All it prints every line of the window' ($r.Text.Contains('Accepted publickey for thornswood-deploy') -and $r.Text.Contains('port 58456') -and -not $r.Text.Contains('beforethewindow'))
    Yes '  and no key' ($r.Text.Contains('ED25519 key') -and -not $r.Text.Contains('F7dPK7b'))

    $r = Read-It @()
    Yes 'with nothing asked it reads the last day' ($r.Code -eq 0 -and $r.Text -match '(?m)^From .* UTC: \d+ lines')
    $r = Read-It @() $bad
    Yes 'an sshd that gives no settings stops it, with what sshd said' ($r.Code -eq 1 -and $r.Text.Contains('no hostkeys available'))
    $r = Read-It @() (Join-Path $tmp 'nothing.exe')
    Yes '  and so does one that is not there' ($r.Code -eq 1 -and $r.Text.Contains('STOP.'))
}
finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
