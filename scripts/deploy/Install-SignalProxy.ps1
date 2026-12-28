<#
  Install-SignalProxy.ps1

  Puts the voice and chat signaling proxy on the box, or brings it to what the
  repository says (#10224): a Caddy of its own on TCP 44789, as the task
  Thornswood Dev Signal, which the launcher and the in-game chat connect to
  for Main (main-signal.thornswood.net) and Dev (dev-signal.thornswood.net).
  The task kept its first name when Main joined it.

      pwsh scripts/vps/Box-Run.ps1 -Line 'Check-SignalProxy'
          what differs; only reads. Ends 0 when nothing does, 2 when something does
      pwsh scripts/vps/Box-Run.ps1 -Line 'Install-SignalProxy -Build <commit>' -Answer <card>
          installs it, or brings it to the repository. It carries live voice,
          so it is a live verb

  From a machine with the box's ssh it runs the same way without the gate:

      .\scripts\deploy\Install-SignalProxy.ps1 [-Check]

  WHY. It was set up by hand on 18 Nov 2026 (#6552, #6565) and nothing in the
  repository made it, so the parity check could only call its port, its task
  and its firewall rule unknown, Set-InboundRules.ps1 would have turned the
  rule off, and a new box would have come up without voice.

  WHAT A RUN DOES, on the box, stopping at the first thing that is not right:
    1. Makes C:\Thornswood-DevSignal and locks it (Lock-Folder.ps1).
    2. Takes the certificate for each name. The one served stays, unless
       acme\certificates holds one for the same name that ends later, which is
       where a renewal leaves it (#6574). Each must be for that name alone, go
       with its key and not have ended. A name with none stops the run: this
       asks nobody for a certificate.
    3. Downloads Caddy when the one there is not the recorded version, and
       checks its SHA-512 before anything is unpacked.
    4. Compares scripts\deploy\Caddyfile.signal, the task and the firewall rule.
  With nothing different it says so and touches nothing. Otherwise:
    5. The files go in, the ones they replace kept beside them, and Caddy
       validates the lot before anything stops. Files it refuses are put back.
    6. When the running proxy has to stop, it does so only with nobody on voice
       on either server; with somebody there it puts the files back and says so.
    7. Registers the task as LOCAL SERVICE, Limited, with a SID of its own
       (ServiceAccount.ps1, #2578), logs and storage its only writable folders,
       after the fail-safe that no service can read what none may.
    8. Makes the firewall rule in the box's policy store (BoxFirewall.ps1), for
       Caddy's program and this port only.
    9. Starts it and asks each name over TLS, on the box: the certificate must
       be trusted and a plain request must get the 404. When that fails the
       files are put back and the proxy is started as it was.
  There is no way back to SYSTEM here: this one answers the internet, so when
  it cannot run as LOCAL SERVICE the run stops.
#>
[CmdletBinding()]
param(
  [string]$Vps  = '',
  [string]$User = '',
  # The same release Setup-Domain.ps1 pins for the site's Caddy
  # (tests\test-10224-signal-proxy.ps1 holds the two together).
  [string]$CaddyVersion = '2.11.4',
  [string]$CaddySha512  = 'cd5ccfd86a4b40732cf715890d0dca5bf3f63adefec5a7914de85adf240c60ce7e5d2791631b88ef9758e46b23bb1730e020b9c5d696889740b284ffd4788e35',
  [switch]$Check,
  # Renew-SignalCerts.ps1's half: a newer certificate goes in and nothing else
  # is looked at or changed, and with somebody on voice it waits.
  [switch]$CertificatesOnly,
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here '..\vps\Send-Script.ps1')
. (Join-Path $Here '..\vps\Lock-Folder.ps1')
. (Join-Path $Here '..\vps\BoxFirewall.ps1')
. (Join-Path $Here '..\vps\Get-ProdFacts.ps1') -Define
. (Join-Path $Here 'ServiceAccount.ps1')
. (Join-Path $Here 'SignalCerts.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Die($m) { Write-Host ''; Write-Host "STOP. $m" -ForegroundColor Red; if (-not $NoPause) { [void](Read-Host 'Enter to exit') }; exit 1 }

$tracked = Join-Path $Here 'Caddyfile.signal'
if (-not (Test-Path -LiteralPath $tracked)) { Die "not found: $tracked. Nothing was sent." }
$config = [IO.File]::ReadAllText($tracked).Replace("`r`n", "`n")
if ($CaddyVersion -notmatch '^\d+\.\d+\.\d+$' -or $CaddySha512 -notmatch '^[0-9a-f]{128}$') { Die 'the Caddy version or its SHA-512 is not one. Nothing was sent.' }
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')
function Remote($script) { return Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script $script }

# ---- what the box runs -------------------------------------------------------
# What this run was asked, as the box half's first lines.
$asked = @"
`$check = [bool]$([int][bool]$Check)
`$only = [bool]$([int][bool]$CertificatesOnly)
`$root = 'C:\Thornswood-DevSignal'
`$config = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($config)))'))
`$version = '$CaddyVersion'
`$sha512 = '$CaddySha512'
"@
$helpers = (Get-ThornswoodServiceAccountScript) + (Get-ThornswoodSignalCertScript) + (Get-ThornswoodFirewallScript) +
  'function Get-ConfigBodyHash {' + ${function:Get-ConfigBodyHash}.ToString() + "}`r`n"
$lock = Get-ThornswoodLockedFolderScript 'C:\Thornswood-DevSignal'

$box = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$task = 'Thornswood Dev Signal'
$port = 44789
$rule = 'Thornswood Dev Signal TCP 44789'
$runtime = Join-Path $root 'runtime'
$exe = Join-Path $runtime 'caddy.exe'
$file = Join-Path $runtime 'Caddyfile'
$before = Join-Path $runtime '.before'
$arg = 'run --adapter caddyfile --config "' + $file + '"'

function Get-OurCaddy { return @(Get-Process -Name caddy -EA SilentlyContinue | Where-Object { $_.Path -eq $exe }) }
function Get-Listener { return @(Get-NetTCPConnection -LocalPort $port -State Listen -EA SilentlyContinue | ForEach-Object { [int]$_.OwningProcess } | Sort-Object -Unique) }
# How many are on voice, on both servers. A voice service that is not running
# has nobody on it; one that answers without a count stops the run.
function Get-OnVoice {
    $n = 0
    foreach ($p in 7778, 7789) {
        if (-not @(Get-NetTCPConnection -LocalPort $p -State Listen -EA SilentlyContinue).Count) { continue }
        $h = Invoke-RestMethod -TimeoutSec 5 ('http://127.0.0.1:' + $p + '/health')
        if ($null -eq $h.peers) { throw ('the voice service on ' + $p + ' does not say how many are on it') }
        $n += [int]$h.peers
    }
    return $n
}
# '' when each name answers over a trusted certificate with the 404 a plain
# request gets, or what it said instead.
function Test-Names {
    foreach ($n in $names) {
        $at = $n.Host + ':' + $port
        $code = & curl.exe --silent --show-error --noproxy '*' --connect-timeout 5 --max-time 10 --resolve ($at + ':127.0.0.1') -o NUL -w '%{http_code}' ('https://' + $at + '/') 2>&1
        if ($LASTEXITCODE -ne 0 -or [string]$code -ne '404') { return ($n.Host + ' answered ' + (@($code) -join ' ')) }
    }
    return ''
}
# Started and listening, by this Caddy, within half a minute; '' or why not.
function Start-Proxy {
    Start-ScheduledTask -TaskName $task
    $until = (Get-Date).AddSeconds(30)
    while (-not @(Get-Listener).Count -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 300 }
    $on = @(Get-Listener)
    if (-not $on.Count) { return ('nothing listened on ' + $port + ' within 30 seconds') }
    if ((Get-Process -Id $on[0]).Path -ne $exe) { return ('something else holds ' + $port + ': ' + (Get-Process -Id $on[0]).Path) }
    return (Test-Names)
}
function Stop-Proxy {
    Stop-ScheduledTask -TaskName $task -EA SilentlyContinue
    $until = (Get-Date).AddSeconds(30)
    # Until the process has ended too: Windows holds caddy.exe while it runs.
    while ((@(Get-Listener).Count -or @(Get-OurCaddy).Count) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 300 }
    if (@(Get-Listener).Count -or @(Get-OurCaddy).Count) { throw ('the proxy still runs half a minute after its task was stopped') }
}

$put = @()        # the files that go in: @{ To; From } or @{ To; Text }
$gone = @()       # files put in where there was none, to take out again
$stopped = $false
try {
    # 1 to 4: what differs. Nothing is changed here.
    $differs = @()
    # A new box gets its certificates before it has a proxy to put them in.
    if ($only -and -not (Get-ThornswoodTask $task)) { 'SIGNAL OK: there is no proxy here yet, so nothing goes in. Install-SignalProxy makes it, with what is in acme\certificates.'; exit 0 }
    foreach ($n in $names) {
        $have = Read-Pair (Join-Path $runtime $n.Crt) (Join-Path $runtime $n.Key) $n.Host
        $src = Join-Path (Join-Path $root 'acme\certificates') $n.Host
        $new = Read-Pair ($src + '.crt') ($src + '.key') $n.Host
        if ($new.Ends -and (-not $have.Ends -or $new.Ends -gt $have.Ends)) {
            $put += @{ To = Join-Path $runtime $n.Crt; From = $src + '.crt' }
            $put += @{ To = Join-Path $runtime $n.Key; From = $src + '.key' }
            $differs += 'the certificate for ' + $n.Host + ': one that ends ' + $new.Ends.ToString('d MMM yyyy') + ' is in acme\certificates'
        }
        elseif ($have.Ends) { 'certificate  ' + $n.Host + ', ends ' + $have.Ends.ToString('d MMM yyyy') + ', ' + [int][math]::Floor(($have.Ends - (Get-Date)).TotalDays) + ' days left' }
        else { throw ('no certificate to serve for ' + $n.Host + ' (' + $have.Why + '; in acme\certificates, ' + $new.Why + '). Put one there first (#6574). Nothing was changed.') }
    }
    if ($only) {
        # The live Caddyfile stays, so the new certificate is tried with that one.
        if (-not $differs.Count) { 'SIGNAL OK: no newer certificate waits. Nothing was changed.'; exit 0 }
        if (-not @(Get-OurCaddy).Count -or -not @(Get-Listener).Count) { throw 'the proxy is not running, so a new certificate has nothing to go into. Install-SignalProxy puts the proxy right. Nothing was changed.' }
        $on = Get-OnVoice
        if ($on) { 'waits        ' + $on + ' on voice, and a new certificate needs the proxy started again'; 'SIGNAL WAITS'; exit 0 }
        $config = [IO.File]::ReadAllText($file)
    }
    $has = if (Test-Path -LiteralPath $exe) { [string](& $exe version 2>&1 | Select-Object -First 1) } else { 'none' }
    $fetch = (-not $only -and $has -notmatch ('^v' + [regex]::Escape($version) + '(\s|$)'))
    if ($fetch) { $differs += 'caddy.exe: ' + $has + ', not ' + $version }
    if (-not (Test-Path -LiteralPath $file) -or (Get-ConfigBodyHash ([IO.File]::ReadAllText($file))) -ne (Get-ConfigBodyHash $config)) {
        $put += @{ To = $file; Text = $config }
        $differs += 'the Caddyfile is not scripts\deploy\Caddyfile.signal'
    }
    # What the running proxy has to stop for ends here.
    $restart = [bool]($put.Count -or $fetch)

    $have = Get-ThornswoodTask $task
    $sameRun = $false; $sameSet = $false
    if ($have) {
        $a = Get-ThornswoodPlainAction @($have.Actions)[0]
        $sameRun = ($a.Execute -eq $exe -and $a.Argument -eq $arg -and [string]$have.Principal.UserId -match '^(NT AUTHORITY\\)?LOCAL SERVICE$|^S-1-5-19$' -and
                    (Split-Path -Leaf ([string]@($have.Actions)[0].Execute)) -like 'thornswood-owner-*.exe')
        # Priority 4, as every other service here (#1968): Task Scheduler's own
        # 7 runs it, its disk and its memory below normal.
        $sameSet = ([int]$have.Settings.Priority -eq 4 -and [string]$have.Settings.ExecutionTimeLimit -eq 'PT0S' -and [int]$have.Settings.RestartCount -eq 999 -and
                    @($have.Triggers).Count -eq 1 -and @($have.Triggers)[0].CimClass.CimClassName -eq 'MSFT_TaskBootTrigger')
    }
    if (-not $sameRun) { $differs += 'the task ' + $(if ($have) { 'runs something else, or as someone else' } else { 'is not there' }); $restart = $true }
    elseif (-not $sameSet) { $differs += 'the task''s settings (priority, restarts, time limit or trigger)' }
    $running = [bool]@(Get-Listener).Count
    if (-not $running) { $differs += 'nothing listens on ' + $port }

    $fw = @(Get-NetFirewallRule -PolicyStore localhost -DisplayName $rule -EA SilentlyContinue)
    $fwRight = $false
    if ($fw.Count -eq 1) {
        $pf = $fw[0] | Get-NetFirewallPortFilter; $af = $fw[0] | Get-NetFirewallApplicationFilter
        $fwRight = ([string]$fw[0].Enabled -eq 'True' -and [string]$fw[0].Direction -eq 'Inbound' -and [string]$fw[0].Action -eq 'Allow' -and
                    [string]$pf.Protocol -eq 'TCP' -and (@($pf.LocalPort) -join ',') -eq [string]$port -and [string]$af.Program -eq $exe)
    }
    if (-not $fwRight) { $differs += 'the firewall rule ' + $(if ($fw.Count) { 'is off, or not for caddy.exe and TCP ' + $port } else { 'is not there' }) }

    if ($only) { $differs = @($differs | Where-Object { $_ -like 'the certificate for *' }); $sameRun = $true; $sameSet = $true; $fwRight = $true; $restart = $true }
    foreach ($d in $differs) { 'differs      ' + $d }
    if (-not $differs.Count) {
        $said = Test-Names
        if ($said) { throw ('everything is as the repository says and it does not work: ' + $said) }
        'SIGNAL OK: as the repository says, and both names answer. Nothing was changed.'; exit 0
    }
    if ($check) { 'SIGNAL DIFFERS'; exit 2 }

    # The fail-safe, before anything is changed.
    if (-not $sameRun) {
        $cannot = @(Test-ThornswoodServiceCannotReach (Get-ThornswoodServiceNeverReach))
        if ($cannot.Count) { $cannot; throw 'LOCAL SERVICE could read what no service may (above). Lock those first (scripts\vps\Lock-VpsFolders.ps1). Nothing was changed.' }
    }
    if ($restart -and $running) {
        $on = Get-OnVoice
        if ($on) { throw ('' + $on + ' on voice, and this stops the proxy they are connected through. Run it again when nobody is. Nothing was changed.') }
    }

    # 5: the files.
    foreach ($d in $runtime, (Join-Path $runtime 'logs'), (Join-Path $runtime 'storage')) { if (-not (Test-Path -LiteralPath $d)) { $null = New-Item -ItemType Directory -Path $d -Force } }
    if ($fetch) {
        $zip = Join-Path $root 'caddy.zip'; $un = Join-Path $root '.caddy'
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 900 -Uri ('https://github.com/caddyserver/caddy/releases/download/v' + $version + '/caddy_' + $version + '_windows_amd64.zip') -OutFile $zip
        $got = (Get-FileHash -LiteralPath $zip -Algorithm SHA512).Hash
        if ($got -ne $sha512) { Remove-Item -LiteralPath $zip -Force; throw ('caddy ' + $version + ' came down as ' + $got + ', not the recorded SHA-512, so none of it was used. Nothing was changed.') }
        Expand-Archive -LiteralPath $zip -DestinationPath $un -Force
        $put += @{ To = $exe; From = Join-Path $un 'caddy.exe' }
        'downloaded caddy ' + $version + ', SHA-512 matched'
    }
    # The new files checked together from a folder of their own, by the Caddy
    # that will run them, while the old ones are still served.
    if ($put.Count) {
        $try = Join-Path $runtime '.try'
        if (Test-Path -LiteralPath $try) { Remove-Item -LiteralPath $try -Recurse -Force }
        $null = New-Item -ItemType Directory -Path $try
        foreach ($n in $names) { foreach ($l in $n.Crt, $n.Key) { if (Test-Path -LiteralPath (Join-Path $runtime $l)) { Copy-Item -LiteralPath (Join-Path $runtime $l) -Destination $try } } }
        foreach ($p in $put) {
            if ($p.To -eq $file -or $p.To -eq $exe) { continue }
            Copy-Item -LiteralPath $p.From -Destination (Join-Path $try (Split-Path -Leaf $p.To)) -Force
        }
        $slash = $runtime.Replace('\', '/')
        [IO.File]::WriteAllText((Join-Path $try 'Caddyfile'), $config.Replace($slash + '/', $slash + '/.try/'))
        $with = if ($fetch) { Join-Path (Join-Path $root '.caddy') 'caddy.exe' } else { $exe }
        $said = @(& $with validate --adapter caddyfile --config (Join-Path $try 'Caddyfile') 2>&1 | ForEach-Object { "$_" })
        $rc = $LASTEXITCODE
        Remove-Item -LiteralPath $try -Recurse -Force
        if ($rc -ne 0) { $said | Select-Object -Last 5; throw 'Caddy refuses these files (above). Nothing was changed.' }
        'caddy validates the new files'
    }

    # 6: the stop, then the files, the old ones kept until the new ones work.
    if ($restart -and $running) { $stopped = $true; Stop-Proxy; 'stopped the proxy' }
    if ($put.Count) {
        if (Test-Path -LiteralPath $before) { Remove-Item -LiteralPath $before -Recurse -Force }
        $null = New-Item -ItemType Directory -Path $before
        foreach ($p in $put) {
            if (Test-Path -LiteralPath $p.To) { Move-Item -LiteralPath $p.To -Destination $before } else { $gone += $p.To }
            if ($p.ContainsKey('Text')) { [IO.File]::WriteAllText($p.To, $p.Text) } else { Copy-Item -LiteralPath $p.From -Destination $p.To }
            'wrote ' + (Split-Path -Leaf $p.To)
        }
    }

    # 7: the task.
    if (-not $sameRun -or -not $sameSet) {
        $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -Priority 4
        $boot = New-ScheduledTaskTrigger -AtStartup
        if ($sameRun) {
            # Read again when the task next starts; the running proxy is left alone.
            $null = Set-ScheduledTask -TaskName $task -Settings $set -Trigger $boot
            'the task''s settings are the repository''s'
        } else {
            $act = New-ScheduledTaskAction -Execute $exe -Argument $arg -WorkingDirectory $runtime
            $null = Register-ScheduledTask -TaskName $task -Action $act -Trigger $boot -Settings $set -Principal (New-ThornswoodServicePrincipal) -Force
            $sid = Get-ThornswoodTaskSid $task
            if (-not $sid) { throw ('the task SID NT TASK\' + $task + ' could not be looked up') }
            Grant-ThornswoodServiceFolder -Root $runtime -Sid $sid -Writable 'logs', 'storage'
            Set-ThornswoodTaskOwner -TaskName $task -Sid $sid -Action $act -Roots $runtime
            'the task runs as LOCAL SERVICE, Limited, as NT TASK\' + $task
        }
    }

    # 8: the firewall.
    if (-not $fwRight) {
        if ($fw.Count) { Remove-NetFirewallRule -PolicyStore localhost -DisplayName $rule }
        $null = New-NetFirewallRule -PolicyStore localhost -Name 'ThornswoodDevSignalTcp44789' -DisplayName $rule -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Program $exe
        Sync-ThornswoodFirewall
        'the firewall takes TCP ' + $port + ' for caddy.exe'
    }

    # 9: started, and asked.
    $said = if ($restart -or -not $running) { Start-Proxy } else { Test-Names }
    if ($said) { throw ('the proxy does not work: ' + $said) }
    if (Test-Path -LiteralPath $before) { Remove-Item -LiteralPath $before -Recurse -Force }
    'SIGNAL OK: both names answer over their own certificates'
    exit 0
} catch {
    'STOPPED: ' + $_.Exception.Message
    try {
        $back = @(if (Test-Path -LiteralPath $before) { Get-ChildItem -LiteralPath $before -File -Force })
        if ($back.Count -or $gone.Count) {
            if (@(Get-Listener).Count) { Stop-Proxy; $stopped = $true }
            foreach ($g in $gone) { Remove-Item -LiteralPath $g -Force -EA SilentlyContinue }
            foreach ($b in $back) { Move-Item -LiteralPath $b.FullName -Destination (Join-Path $runtime $b.Name) -Force }
            Remove-Item -LiteralPath $before -Recurse -Force
            'the files that were there are back'
        }
        if ($stopped) {
            $said = Start-Proxy
            if ($said) { 'AND THE PROXY IS DOWN: ' + $said } else { 'the proxy runs again as it was, and both names answer' }
        }
    } catch { 'AND PUTTING IT BACK FAILED, so voice may be down: ' + $_.Exception.Message }
    'SIGNAL REFUSED'; exit 1
} finally {
    if (-not $check) { foreach ($x in 'caddy.zip', '.caddy') { $p = Join-Path $root $x; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } } }
}
'@

$out = @(Remote ($asked + "`r`n" + $helpers + $(if (-not $Check -and -not $CertificatesOnly) { $lock + "`r`n" }) + $box) | ForEach-Object { Say "  $_"; "$_".Trim() })
if ($out -contains 'SIGNAL WAITS') { Say '  The new certificate goes in on the next run with nobody on voice. Nothing was changed.' 'Yellow'; exit 0 }
if ($out -contains 'SIGNAL DIFFERS') { Say '  The box is not as the repository says; the lines above say where. Nothing was changed.' 'Yellow'; exit 2 }
if (-not @($out | Where-Object { $_ -like 'SIGNAL OK*' }).Count) { Die 'The signaling proxy is not as it should be. The lines above say why.' }
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
exit 0
