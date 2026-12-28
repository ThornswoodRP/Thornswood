<#
  Renew-SignalCerts.ps1

  Renews the two certificates the voice and chat signaling proxy serves on
  TCP 44789, dev-signal and main-signal.thornswood.net (#6574). The Ops
  signal-certs.yml runs it every day; nobody has to.

      pwsh scripts/vps/Box-Run.ps1 -Line 'Renew-SignalCerts -Check'
          how long each has left, whether it is due, and why the last run
          failed if it did. Only reads

  WHY IT IS NOT CADDY'S OWN. The site's Caddy renews its certificates by
  itself, because Let's Encrypt's check reaches it through the Cloudflare
  tunnel. These two names point straight at the box, which takes nothing on 80
  or 443, so that check cannot reach it. The way left is a DNS record at
  Cloudflare, which needs an API token. The two were made that way by hand on
  18 Nov 2026 and nothing renewed them.

  THE TOKEN is the one Install-Tunnel.ps1 uses (CLOUDFLARE_TUNNEL_API_TOKEN,
  an Actions secret of Thornswood-Ops), and it reaches the box the same way:
  sealed to the box's own key inside one run (scripts\vps\Seal.ps1). It is used
  for that run, is in no file and no command line, and is asked for only when a
  certificate is due. It touches one record, _acme-challenge of the name.

  THE RUN, two gate lines in one workflow run:
    -SealKey   puts in a certificate that already waits, then says whether one
               is due: the box's public seal key when it is, SEAL KEY NONE when
               not, and the run ends there.
    -Sealed    gets the new certificate from Let's Encrypt with lego into
               C:\Thornswood-DevSignal\acme, then has Install-SignalProxy.ps1
               -CertificatesOnly put it in: checked first, the old one kept and
               put back when the new one does not work, and only with nobody on
               voice. With somebody there it waits for the next day's run.
  -Rehearse with -Sealed does the asking part alone, against Let's Encrypt's
  staging server and into a folder of its own that goes afterwards. What is
  served is not touched. -Rehearse with -SealKey gives the key with nothing
  due, so a rehearsal can be asked for on any day.

  DUE is less than a third of the certificate's life left, the point Caddy
  renews at too: 30 days for one of 90, 21 for one of 64, which Let's Encrypt
  gives from 10 Feb 2027. Watch-Outside.ps1 tells staff when less than a
  quarter is left, which only a renewal that has been failing leaves.
#>
[CmdletBinding()]
param(
  [string]$Vps  = '',
  [string]$User = '',
  [switch]$Check,
  [switch]$SealKey,
  [ValidatePattern('^$|^[A-Za-z0-9+/]{400,560}={0,2}$')][string]$Sealed = '',
  [switch]$Rehearse,
  [string]$LegoVersion = '5.6.0',
  # The release's own lego_5.6.0_checksums.txt says the first; the second is
  # lego.exe inside it.
  [string]$LegoZipSha256 = '9c4e5f77996ef2ebbcb1ea270fa7e94190b531057e02a645b124b38f66c12755',
  [string]$LegoExeSha256 = '7f09952fa21cb16f69fbe20b332ea434696cecfa2dbc30cefd3698e6ea5cb3bc',
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here '..\vps\Send-Script.ps1')
. (Join-Path $Here '..\vps\Seal.ps1')
. (Join-Path $Here 'SignalCerts.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Die($m) { Write-Host ''; Write-Host "STOP. $m" -ForegroundColor Red; if (-not $NoPause) { [void](Read-Host 'Enter to exit') }; exit 1 }
if (@($Check, $SealKey, [bool]$Sealed | Where-Object { $_ }).Count -ne 1) { Die 'One of -Check, -SealKey or -Sealed. Nothing was sent.' }
if ($Rehearse -and $Check) { Die '-Rehearse goes with -SealKey or -Sealed. Nothing was sent.' }
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')
function Remote($script) { return Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script $script }

$zone = [string]([IO.File]::ReadAllText((Join-Path $Here '..\..\records\cloudflare-tunnel.json')) | ConvertFrom-Json).zone
if ($zone -notmatch '^[0-9a-f]{32}$') { Die 'records\cloudflare-tunnel.json names no zone. Nothing was sent.' }
$asked = @"
`$root = 'C:\Thornswood-DevSignal'
`$zone = '$zone'
`$rehearse = [bool]$([int][bool]$Rehearse)
`$lego = @{ Version = '$LegoVersion'; Zip = '$LegoZipSha256'; Exe = '$LegoExeSha256' }

"@

# ---- what the box runs -------------------------------------------------------
# How long each certificate has, in $state: what is served or waits in
# acme\certificates, whichever ends later.
$read = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$runtime = Join-Path $root 'runtime'
$acme = Join-Path $root 'acme'
function Get-Kept([string]$In, [string]$Name) { $at = Join-Path (Join-Path $In 'certificates') $Name; return (Read-Pair ($at + '.crt') ($at + '.key') $Name) }
$state = @(foreach ($n in $names) {
    $served = Read-Pair (Join-Path $runtime $n.Crt) (Join-Path $runtime $n.Key) $n.Host
    $kept = Get-Kept $acme $n.Host
    $waits = [bool]($kept.Ends -and (-not $served.Ends -or $kept.Ends -gt $served.Ends))
    $last = if ($waits) { $kept } else { $served }
    $due = (-not $last.Ends -or ($last.Ends - (Get-Date)).TotalSeconds -lt ($last.Ends - $last.Began).TotalSeconds / 3)
    [pscustomobject]@{ Name = $n.Host; Ends = $last.Ends; Why = $served.Why; Waits = $waits; Due = $due }
})
foreach ($s in $state) {
    $s.Name + $(if ($s.Ends) { ' ends ' + $s.Ends.ToString('d MMM yyyy') + ', ' + [int][math]::Floor(($s.Ends - (Get-Date)).TotalDays) + ' days left' } else { ' has no certificate (' + $s.Why + ')' }) +
        $(if ($s.Waits) { ', waiting to go in' } else { '' }) + $(if ($s.Due) { ', DUE' } else { ', not due' })
}
# Why the last run failed, which that run's own page cannot show; gone after
# one that works.
$failed = Join-Path $root 'renewal-failed.txt'
if (Test-Path -LiteralPath $failed) { 'the last run failed. It said:'; [IO.File]::ReadAllLines($failed) | ForEach-Object { '  ' + $_ } }

'@

# lego asks a program to write and take away the record. That program is these
# two files, in a folder that goes when the run ends. The token is in lego's
# environment and theirs, never in either file.
$renew = @'
$work = Join-Path $root '.renew'
$into = if ($rehearse) { Join-Path $work 'staging' } else { $acme }
$exe = Join-Path (Join-Path $root 'tools') 'lego.exe'
$hook = Join-Path $work 'dns.cmd'
$hookText = "@set `"TW_DNS_DO=%~1`"`r`n@set `"TW_DNS_NAME=%~2`"`r`n@set `"TW_DNS_VALUE=%~3`"`r`n@`"" + [Diagnostics.Process]::GetCurrentProcess().MainModule.FileName + "`" -NoProfile -NonInteractive -File `"%~dp0dns.ps1`"`r`n@exit /b %errorlevel%`r`n"
$dnsText = @"
`$ErrorActionPreference = 'Stop'; `$ProgressPreference = 'SilentlyContinue'
try {
    `$name = ([string]`$env:TW_DNS_NAME).TrimEnd('.')
    if (@($(($names | ForEach-Object { "'_acme-challenge." + $_.Host + "'" }) -join ', ')) -cnotcontains `$name) { throw ('not a name this may write: ' + `$name) }
    if (`$env:TW_DNS_VALUE -cnotmatch '\A[A-Za-z0-9_-]{43}\z') { throw 'not a value Let''s Encrypt asks for' }
    `$text = '"' + `$env:TW_DNS_VALUE + '"'
    `$at = `$env:TW_CF_API + '/zones/' + `$env:TW_CF_ZONE + '/dns_records'
    `$ask = @{ TimeoutSec = 30; Headers = @{ Authorization = 'Bearer ' + `$env:TW_CF_TOKEN } }
    if (`$env:TW_DNS_DO -ceq 'present') {
        `$r = Invoke-RestMethod @ask -Method Post -Uri `$at -ContentType 'application/json' -Body (@{ type = 'TXT'; name = `$name; content = `$text; ttl = 60 } | ConvertTo-Json -Compress)
        if (-not `$r.success) { throw 'Cloudflare did not take the record' }
    } elseif (`$env:TW_DNS_DO -ceq 'cleanup') {
        `$r = Invoke-RestMethod @ask -Method Get -Uri (`$at + '?type=TXT&name=' + `$name)
        foreach (`$x in @(`$r.result | Where-Object { `$_ -and `$_.name -eq `$name -and ([string]`$_.content).Trim('"') -ceq `$env:TW_DNS_VALUE })) { `$null = Invoke-RestMethod @ask -Method Delete -Uri (`$at + '/' + `$x.id) }
    } else { throw 'present or cleanup, nothing else' }
    exit 0
} catch {
    `$code = ''; if (`$_.Exception.PSObject.Properties['Response'] -and `$_.Exception.Response) { `$code = ' (HTTP ' + [int]`$_.Exception.Response.StatusCode + ')' }
    'the DNS record: ' + `$_.Exception.Message + `$code; exit 1
}
"@
$bad = @(); $why = @()
try {
    $ask = @(if ($rehearse) { $state } else { $state | Where-Object { $_.Due } })
    if (-not $ask.Count) { 'nothing is due'; 'RENEW OK'; exit 0 }
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    $null = New-Item -ItemType Directory -Path $work
    if (-not (Test-Path -LiteralPath $exe) -or (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $lego.Exe) {
        $zip = Join-Path $work 'lego.zip'
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 600 -Uri ('https://github.com/go-acme/lego/releases/download/v' + $lego.Version + '/lego_v' + $lego.Version + '_windows_amd64.zip') -OutFile $zip
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $lego.Zip) { throw ('lego ' + $lego.Version + ' is not the recorded download, so none of it was used') }
        Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $work 'lego')
        $null = New-Item -ItemType Directory -Path (Split-Path -Parent $exe) -Force
        Copy-Item -LiteralPath (Join-Path (Join-Path $work 'lego') 'lego.exe') -Destination $exe -Force
        if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $lego.Exe) { throw 'lego.exe is not the recorded one' }
        'downloaded lego ' + $lego.Version + ', SHA-256 matched'
    }
    [IO.File]::WriteAllText($hook, $hookText); [IO.File]::WriteAllText((Join-Path $work 'dns.ps1'), $dnsText)
    $env:EXEC_PATH = $hook; $env:TW_CF_API = 'https://api.cloudflare.com/client/v4'; $env:TW_CF_ZONE = $zone; $env:TW_CF_TOKEN = $cfToken
    $server = if ($rehearse) { 'letsencrypt-staging' } else { 'letsencrypt' }
    foreach ($n in $ask) {
        'asking ' + $server + ' for ' + $n.Name
        # Due was decided above, so lego does not decide it again.
        # It looks for the record where Let's Encrypt does, on Cloudflare's own
        # name servers, and asks 1.1.1.1 which those are. By itself lego waits for
        # every name server in the box's network settings to show it. One of those
        # is an IPv6 address, and the box has no IPv6, so that wait never ended.
        $said = @(& $exe --log.format text run --accept-tos --server $server --path $into --account-id thornswood-dev-signal --dns exec --dns.resolvers 1.1.1.1:53 --dns.propagation.disable-rns --domains $n.Name --renew-force --no-random-sleep 2>&1 | ForEach-Object { "$_" })
        $rc = $LASTEXITCODE
        $got = Get-Kept $into $n.Name
        if ($rc -ne 0 -or -not $got.Ends -or (-not $rehearse -and $n.Ends -and $got.Ends -le $n.Ends)) {
            $one = @($said | Select-Object -Last 12) + ('NOT RENEWED ' + $n.Name + ' (lego ended ' + $rc + $(if ($got.Why) { '; ' + $got.Why } else { '' }) + '). What is served is as it was')
            $bad += $n.Name; $why += $one; $one
        } else { 'got one that ends ' + $got.Ends.ToString('d MMM yyyy') + ' for ' + $n.Name }
    }
    if ($bad.Count) { 'RENEW FAILED'; exit 1 }
    if ($rehearse) { 'REHEARSED: both names were proven through Cloudflare, and nothing served was touched' }
    'RENEW OK'; exit 0
} catch { $one = 'STOPPED: ' + $_.Exception.Message; $why += $one; $one; 'RENEW FAILED'; exit 1 }
finally {
    $cfToken = $null
    if ($why.Count) { [IO.File]::WriteAllLines($failed, [string[]]@((Get-Date).ToString('d MMM yyyy HH:mm') + $(if ($rehearse) { ', a rehearsal' }); $why)) }
    elseif (Test-Path -LiteralPath $failed) { Remove-Item -LiteralPath $failed -Force }
    foreach ($v in 'EXEC_PATH', 'TW_CF_API', 'TW_CF_ZONE', 'TW_CF_TOKEN') { Remove-Item -LiteralPath ('Env:\' + $v) -EA SilentlyContinue }
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
'@

# Puts a waiting certificate in; its own lines say what happened.
function Install-Waiting {
    $pwsh = [Diagnostics.Process]::GetCurrentProcess().MainModule.FileName
    & $pwsh -NoProfile -File (Join-Path $Here 'Install-SignalProxy.ps1') -CertificatesOnly -NoPause -Vps $Vps -User $User 2>&1 | ForEach-Object { Say "$_" }
    if ($LASTEXITCODE -ne 0) { Die 'the new certificate did not go in. The lines above say why, and what is served.' }
}

if ($Check -or $SealKey) {
    if ($SealKey -and -not $Rehearse) { Install-Waiting }
    $out = @(Remote ($asked + (Get-ThornswoodSignalCertScript) + $read + "if (@(`$state | Where-Object { `$_.Due }).Count) { 'RENEW DUE' } else { 'RENEW NOT DUE' }") | ForEach-Object { Say "  $_"; "$_".Trim() })
    if ($out -notcontains 'RENEW DUE' -and $out -notcontains 'RENEW NOT DUE') { Die 'the box did not say how its certificates stand. The lines above say why.' }
    if ($Check) { exit 0 }
    # No key, so the run's next job, which seals the token, does not start.
    if ($out -contains 'RENEW NOT DUE' -and -not $Rehearse) { Write-Host 'SEAL KEY NONE'; exit 0 }
    $k = @(Remote ("`$ErrorActionPreference = 'Stop'`r`n" + (Get-ThornswoodSealLockFunction) + "`r`n" + (Get-ThornswoodSealKeyBlock)) | ForEach-Object { "$_".Trim() })
    $key = @($k | Where-Object { $_ -like 'SEAL KEY <RSAKeyValue>*' }) | Select-Object -Last 1
    if (-not $key) { Die ('the box gave no seal key: ' + ($k -join ' ')) }
    Write-Host $key
    exit 0
}

$open = @"
`$sealed = '$Sealed'
$(Get-ThornswoodUnsealBlock)
`$cfToken = `$ThornswoodSecret; `$ThornswoodSecret = `$null
if (-not `$cfToken) { 'THE API TOKEN DID NOT ARRIVE. Nothing was changed.'; exit 1 }

"@
$out = @(Remote ($asked + (Get-ThornswoodSignalCertScript) + $read + $open + $renew) | ForEach-Object { Say "  $_"; "$_".Trim() })
# One name's failure does not keep the other's new certificate out.
if (-not $Rehearse) { Install-Waiting }
if ($out -notcontains 'RENEW OK') { Die 'A certificate was not renewed. The lines above say why; tomorrow''s run asks again.' }
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
exit 0
