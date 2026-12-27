<#
  test-10224-signal-proxy.ps1

      pwsh -NoProfile -File .\tests\test-10224-signal-proxy.ps1

  Issue #10224. The proxy on 44789 that carries voice and chat for Main and Dev
  was put on the box by hand, so nothing in the repository made it or knew it.
  scripts\deploy\Install-SignalProxy.ps1 does now, from
  scripts\deploy\Caddyfile.signal, and records\prod-parity.json knows its port,
  task, firewall rule and configuration.

  HOW. NEVER CONNECTS. Three parts.
    1. The configuration and the record: the names, the paths and the loopback
       ports the launcher, the chat and the voice services use; the same Caddy
       release as Setup-Domain.ps1; what the parity record lists.
    2. The script: it parses, runs only read words under Check-SignalProxy, and
       Install-SignalProxy is a live verb.
    3. The box half, run here in a scratch folder. The task, the port, the
       firewall, caddy.exe and curl.exe are stand-ins that keep what they are
       told; the certificates are real ones made for the run. A box that is
       right is left alone; one where a setting, a file or a certificate differs
       gets just that; people on voice, a missing certificate and files Caddy
       refuses stop it with nothing changed; files that do not work once started
       are put back and the proxy runs again.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Text([string]$p) { return [IO.File]::ReadAllText((Join-Path $repo $p)).Replace("`r`n", "`n") }

# ---- 1. the configuration and the record -------------------------------------
$cf = Text 'scripts/deploy/Caddyfile.signal'
$installer = Text 'scripts/deploy/Install-SignalProxy.ps1'
foreach ($c in @(@{ Name = 'main-signal.thornswood.net'; Path = '/voice/'; Port = 7778 }, @{ Name = 'dev-signal.thornswood.net'; Path = '/voice-dev/'; Port = 7789 })) {
    $m = [regex]::Match($cf, '(?s)https://' + [regex]::Escape($c.Name) + ':44789 \{\n(.*?)\n\}')
    Yes "$($c.Name) takes a WebSocket at $($c.Path) to voice on 127.0.0.1:$($c.Port), and nothing else" (
        $m.Success -and $m.Groups[1].Value.Contains('path ' + $c.Path + "`n") -and $m.Groups[1].Value.Contains('header Upgrade websocket') -and
        ([regex]::Matches($m.Groups[1].Value, 'reverse_proxy (\S+)') | ForEach-Object { $_.Groups[1].Value }) -eq ('127.0.0.1:' + $c.Port) -and
        $m.Groups[1].Value.Contains("`n    respond 404`n"))
    Yes '  its log leaves out the address asked for and every header' ($m.Groups[1].Value -match 'request>headers delete' -and $m.Groups[1].Value -match 'request>uri delete' -and $m.Groups[1].Value -match 'resp_headers delete')
    Yes "  the launcher connects there" ((Text 'launcher/app/Config.cs').Contains('wss://' + $c.Name + ':44789' + $c.Path))
}
Yes 'Caddy''s admin port is off' ($cf -match '(?m)^    admin off$')
$pin = { param($t, $n) [regex]::Match($t, '\$' + $n + '\s*=\s*''([^'']+)''').Groups[1].Value }
$domain = Text 'scripts/deploy/Setup-Domain.ps1'
foreach ($n in 'CaddyVersion', 'CaddySha512') { Yes "$n is the one Setup-Domain.ps1 pins" ((& $pin $installer $n) -and (& $pin $installer $n) -eq (& $pin $domain $n)) }

$rec = (Text 'records/prod-parity.json') | ConvertFrom-Json
Yes 'the parity record lists the port, public, held by caddy' (@($rec.listeners | Where-Object { $_.port -eq 44789 -and $_.proto -eq 'tcp' -and $_.bind -eq 'public' -and $_.process -eq 'caddy' }).Count -eq 1)
Yes '  the task as LOCAL SERVICE, from boot' (@($rec.tasks | Where-Object { $_.name -eq 'Thornswood Dev Signal' -and $_.user -eq 'LOCAL SERVICE' -and (@($_.triggers) -join ',') -eq 'Boot' }).Count -eq 1)
Yes '  the firewall rule as required, so Set-InboundRules never turns it off' (@($rec.inboundRules | Where-Object { $_.rule -eq 'Thornswood Dev Signal TCP 44789' -and $_.required }).Count -eq 1 -and $installer.Contains('''Thornswood Dev Signal TCP 44789'''))
$live = 'C:\Thornswood-DevSignal\runtime\Caddyfile'
Yes '  and its configuration, which the box''s facts carry' (@($rec.files | Where-Object { $_.live -eq $live -and $_.repo -eq 'scripts/deploy/Caddyfile.signal' -and $_.compare -eq 'config' }).Count -eq 1 -and
    ([regex]::Matches((Text 'scripts/vps/Get-ProdFacts.ps1'), [regex]::Escape("'$live'"))).Count -eq 2)

# ---- 2. the script ------------------------------------------------------------
$errs = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($installer, [ref]$null, [ref]$errs)
Yes 'Install-SignalProxy.ps1 parses and is plain ASCII' (-not $errs.Count -and $installer -notmatch '[^\x00-\x7F]')
$box = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $n.StringConstantType -eq 'SingleQuotedHereString' }, $true) | ForEach-Object { $_.Value })
Yes 'the box half is one script' ($box.Count -eq 1)
$null = [System.Management.Automation.Language.Parser]::ParseInput($box[0], [ref]$null, [ref]$errs)
Yes '  and parses' (-not $errs.Count)
$verbs = ((Text 'scripts/vps/gate/verbs.json') | ConvertFrom-Json).verbs
Yes 'Install-SignalProxy is a live verb with no words of its own' ($verbs.'Install-SignalProxy'.build -eq $true -and -not @($verbs.'Install-SignalProxy'.params.PSObject.Properties).Count -and (@($verbs.'Install-SignalProxy'.fixed) -join ' ') -eq '-NoPause')
Yes 'Check-SignalProxy only reads' ((@($verbs.'Check-SignalProxy'.fixed) -join ' ') -eq '-Check -NoPause' -and -not @($verbs.'Check-SignalProxy'.params.PSObject.Properties).Count)

# ---- 3. the box half ------------------------------------------------------------
. (Join-Path $repo 'scripts/vps/Get-ProdFacts.ps1') -Define
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-10224-' + [guid]::NewGuid().ToString('n'))
$null = New-Item -ItemType Directory -Path $scratch
# A certificate and key in PEM files, for one name.
function New-Pair([string]$At, [string]$Name, [int]$Days) {
    $k = [Security.Cryptography.ECDsa]::Create()
    $q = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=' + $Name, $k, [Security.Cryptography.HashAlgorithmName]::SHA256)
    $b = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new(); $b.AddDnsName($Name); $q.CertificateExtensions.Add($b.Build())
    $c = $q.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-90), [DateTimeOffset]::Now.AddDays($Days))
    [IO.File]::WriteAllText($At + '.crt', $c.ExportCertificatePem()); [IO.File]::WriteAllText($At + '.key', $k.ExportPkcs8PrivateKeyPem())
    $c.Dispose(); $k.Dispose()
}
# What stands in for Windows. $World is the box: what runs, and what was done.
$standIns = @'
function Get-NetTCPConnection { param($LocalPort, $State, $ErrorAction) if ($LocalPort -eq 44789) { if ($World.Up) { [pscustomobject]@{ OwningProcess = 5 } } } else { [pscustomobject]@{ OwningProcess = 6 } } }
function Get-Process { param($Id, $Name, $ErrorAction) if ($Name) { if ($World.Up) { [pscustomobject]@{ Path = $exe } } } else { [pscustomobject]@{ Path = $exe } } }
function Invoke-RestMethod { param($TimeoutSec, $Uri) [pscustomobject]@{ peers = $World.OnVoice } }
function curl.exe { $global:LASTEXITCODE = 0; if ((Test-Path -LiteralPath $file) -and $World.Works -and -not ($World.BadText -and [IO.File]::ReadAllText($file).Contains($World.BadText))) { '404' } else { '502' } }
function Start-ScheduledTask { param($TaskName) $World.Did += 'start'; $World.Up = $true }
function Stop-ScheduledTask { param($TaskName, $ErrorAction) $World.Did += 'stop'; $World.Up = $false }
function Get-ThornswoodTask($n) { return $World.Task }
function New-ScheduledTaskSettingsSet { param([switch]$AllowStartIfOnBatteries, [switch]$DontStopIfGoingOnBatteries, [switch]$StartWhenAvailable, $RestartCount, $RestartInterval, $ExecutionTimeLimit, $MultipleInstances, $Priority) [pscustomobject]@{ Priority = $Priority; RestartCount = $RestartCount; ExecutionTimeLimit = [Xml.XmlConvert]::ToString($ExecutionTimeLimit) } }
function New-ScheduledTaskTrigger { param([switch]$AtStartup) [pscustomobject]@{ CimClass = [pscustomobject]@{ CimClassName = 'MSFT_TaskBootTrigger' } } }
function New-ScheduledTaskAction { param($Execute, $Argument, $WorkingDirectory) [pscustomobject]@{ Execute = $Execute; Arguments = $Argument; WorkingDirectory = $WorkingDirectory } }
function New-ThornswoodServicePrincipal { [pscustomobject]@{ UserId = 'LOCAL SERVICE' } }
function Set-ScheduledTask { param($TaskName, $Settings, $Trigger) $World.Did += 'settings'; $World.Task.Settings = $Settings; $World.Task.Triggers = @($Trigger) }
function Register-ScheduledTask { param($TaskName, $Action, $Trigger, $Settings, $Principal, [switch]$Force) $World.Did += 'register'; $World.Task = [pscustomobject]@{ Actions = @($Action); Triggers = @($Trigger); Settings = $Settings; Principal = $Principal } }
function Get-ThornswoodTaskSid($n) { 'S-1-5-87-1-2-3-4-5' }
function Grant-ThornswoodServiceFolder { param($Root, $Sid, $Writable) $World.Did += 'grant ' + ($Writable -join '+') }
function Set-ThornswoodTaskOwner { param($TaskName, $Sid, $Action, $Roots) $World.Did += 'owner'; $World.Task.Actions = @([pscustomobject]@{ Execute = 'thornswood-owner-61061f842d12.exe'; Arguments = $Sid + ' "' + $Action.Execute + '" ' + $Action.Arguments }) }
function Test-ThornswoodServiceCannotReach($p) { return $World.Reach }
function Get-ThornswoodServiceNeverReach { 'x' }
function Get-NetFirewallRule { param($PolicyStore, $DisplayName, $ErrorAction) if ($PolicyStore -ne 'localhost') { throw 'not the policy store' }; if ($World.Rule) { [pscustomobject]@{ Enabled = 'True'; Direction = 'Inbound'; Action = 'Allow' } } }
function Get-NetFirewallPortFilter { param([Parameter(ValueFromPipeline)]$r) process { [pscustomobject]@{ Protocol = 'TCP'; LocalPort = '44789' } } }
function Get-NetFirewallApplicationFilter { param([Parameter(ValueFromPipeline)]$r) process { [pscustomobject]@{ Program = $exe } } }
function New-NetFirewallRule { param($PolicyStore, $Name, $DisplayName, $Direction, $Action, $Protocol, $LocalPort, $Program) if ($PolicyStore -ne 'localhost') { throw 'not the policy store' }; $World.Did += 'rule'; $World.Rule = $true }
function Sync-ThornswoodFirewall { $World.Did += 'gpupdate' }
function Invoke-WebRequest { param([switch]$UseBasicParsing, $TimeoutSec, $Uri, $OutFile) $World.Did += 'download'; [IO.File]::WriteAllText($OutFile, 'not caddy') }
'@
# caddy.exe: says its version, and refuses a Caddyfile that says REFUSED.
$caddy = "#!/bin/sh`nif [ `"`$1`" = version ]; then echo 'v2.11.4 h1:x'; exit 0; fi`nif grep -q REFUSED `"`$5`"; then echo 'no such directive'; exit 1; fi`nd=`$(dirname `"`$5`"); [ -f `"`$d/tls.crt`" ] && [ -f `"`$d/main-tls.key`" ]`n"
function New-Box([string]$Name) {
    $script:root = Join-Path $scratch $Name
    $rt = Join-Path $script:root 'runtime'
    foreach ($d in $rt, (Join-Path $rt 'logs'), (Join-Path $rt 'storage'), (Join-Path (Join-Path $script:root 'acme') 'certificates')) { $null = New-Item -ItemType Directory -Path $d -Force }
    New-Pair (Join-Path $rt 'tls') 'dev-signal.thornswood.net' 51
    New-Pair (Join-Path $rt 'main-tls') 'main-signal.thornswood.net' 51
    [IO.File]::WriteAllText((Join-Path $rt 'Caddyfile'), $script:config)
    [IO.File]::WriteAllText((Join-Path $rt 'caddy.exe'), $caddy); & chmod +x (Join-Path $rt 'caddy.exe')
    $exe = Join-Path $rt 'caddy.exe'
    $script:World = @{ Up = $true; Works = $true; BadText = ''; OnVoice = 0; Rule = $true; Did = @(); Reach = @()
        Task = [pscustomobject]@{
            Actions = @([pscustomobject]@{ Execute = 'thornswood-owner-61061f842d12.exe'; Arguments = 'S-1-5-87-1-2-3-4-5 "' + $exe + '" run --adapter caddyfile --config "' + (Join-Path $rt 'Caddyfile') + '"'; WorkingDirectory = $rt })
            Triggers = @([pscustomobject]@{ CimClass = [pscustomobject]@{ CimClassName = 'MSFT_TaskBootTrigger' } })
            Settings = [pscustomobject]@{ Priority = 4; RestartCount = 999; ExecutionTimeLimit = 'PT0S' }
            Principal = [pscustomobject]@{ UserId = 'LOCAL SERVICE' } } }
    return $rt
}
# The box half with the stand-ins, in a child scope of this process; its exit
# is read as a return.
$lib = Join-Path $repo 'scripts/deploy/ServiceAccount.ps1'
. (Join-Path $repo 'scripts/deploy/SignalCerts.ps1')
function Run([switch]$Check, [switch]$Only) {
    $script:World.Did = @()
    $code = [regex]::Replace($box[0], '(?<![\w-])exit (\d)', '$$World.Exit = $1; return').Replace('acme\certificates''', 'acme/certificates''')
    $sb = [scriptblock]::Create("param(`$World, `$check, `$only, `$root, `$config, `$version, `$sha512)`n. '$lib'`n" + (Get-ThornswoodSignalCertScript) + "`n" + $standIns + "`n" + $code)
    $script:said = (@(& $sb $script:World ([bool]$Check) ([bool]$Only) $script:root $script:config '2.11.4' ('0' * 128)) -join "`n")
    return [int]$script:World.Exit
}
# Every file under runtime but the logs, as one line, to see that nothing moved.
function Files([string]$rt) { return (@(Get-ChildItem -LiteralPath $rt -Recurse -File -Force | Sort-Object FullName | ForEach-Object { $_.Name + (Get-FileHash -LiteralPath $_.FullName).Hash }) -join ',') }

if ($OnWindows) { Write-Host 'SKIP  the box half with stand-ins: its caddy.exe here is a shell script' }
else {
  try {
    $config = $cf
    $rt = New-Box 'right'; $was = Files $rt
    Yes 'a box that is right: nothing is changed, and it says both names answer' ((Run) -eq 0 -and $said -match 'SIGNAL OK: as the repository says' -and -not $World.Did.Count -and (Files $rt) -eq $was)
    Yes '  -Check says the same' ((Run -Check) -eq 0 -and -not $World.Did.Count)
    [IO.File]::WriteAllText((Join-Path $rt 'Caddyfile'), ($cf -replace '(?m)^#.*\n', ''))
    Yes '  and a copy with no comments, as the box has it, is the same configuration' ((Run) -eq 0 -and -not $World.Did.Count)
    $World.Works = $false
    Yes 'right on paper and not answering is a failure, not an OK' ((Run) -eq 1 -and $said -match 'does not work: dev-signal' -and -not $World.Did.Count)

    $rt = New-Box 'settings'; $World.Task.Settings.Priority = 7; $World.Task.Settings.RestartCount = 4; $was = Files $rt; $World.OnVoice = 3
    Yes 'the box as it was set up by hand: -Check names the task''s settings and nothing else' ((Run -Check) -eq 2 -and ([regex]::Matches($said, '(?m)^differs')).Count -eq 1 -and $said -match 'settings' -and -not $World.Did.Count)
    Yes '  a run sets them with the proxy left running, people on voice or not' ((Run) -eq 0 -and ($World.Did -join ',') -eq 'settings' -and $World.Task.Settings.Priority -eq 4 -and (Files $rt) -eq $was)
    Yes '  and the next finds nothing' ((Run) -eq 0 -and -not $World.Did.Count)

    $rt = New-Box 'config'; [IO.File]::WriteAllText((Join-Path $rt 'Caddyfile'), "old`n"); $World.OnVoice = 2; $was = Files $rt
    Yes 'a new configuration with people on voice: nothing is stopped or written' ((Run) -eq 1 -and $said -match '2 on voice|4 on voice' -and -not $World.Did.Count -and (Files $rt) -eq $was)
    $World.OnVoice = 0
    Yes '  with nobody there it goes in, and only the proxy is restarted' ((Run) -eq 0 -and ($World.Did -join ',') -eq 'stop,start' -and [IO.File]::ReadAllText((Join-Path $rt 'Caddyfile')) -eq $cf -and -not (Test-Path (Join-Path $rt '.before')) -and -not (Test-Path (Join-Path $rt '.try')))

    $rt = New-Box 'refused'; $config = $cf + "REFUSED`n"; $was = Files $rt
    Yes 'a configuration Caddy refuses: nothing is stopped, nothing is written' ((Run) -eq 1 -and $said -match 'Caddy refuses' -and -not $World.Did.Count -and (Files $rt) -eq $was)
    $rt = New-Box 'broken'; [IO.File]::WriteAllText((Join-Path $rt 'Caddyfile'), $cf); $config = $cf + "respond BROKEN`n"; $World.BadText = 'BROKEN'; $was = Files $rt
    Yes 'one that validates and does not work once started is put back, and the proxy runs as it was' ((Run) -eq 1 -and $said -match 'files that were there are back' -and $said -match 'runs again as it was' -and (Files $rt) -eq $was -and $World.Up)
    $config = $cf

    $rt = New-Box 'renewed'; $new = Join-Path $root 'acme/certificates/main-signal.thornswood.net'; New-Pair $new 'main-signal.thornswood.net' 89
    Yes 'a renewed certificate in acme\certificates goes in, with its key' ((Run) -eq 0 -and ($World.Did -join ',') -eq 'stop,start' -and
        [IO.File]::ReadAllText((Join-Path $rt 'main-tls.crt')) -eq [IO.File]::ReadAllText($new + '.crt') -and [IO.File]::ReadAllText((Join-Path $rt 'main-tls.key')) -eq [IO.File]::ReadAllText($new + '.key'))
    New-Pair $new 'main-signal.thornswood.net' 20
    Yes '  one that ends sooner does not' ((Run) -eq 0 -and -not $World.Did.Count)
    New-Pair $new 'dev-signal.thornswood.net' 95
    Yes '  nor one for another name' ((Run) -eq 0 -and -not $World.Did.Count)

    # Renew-SignalCerts.ps1's half (#6574), on a box where more than that differs.
    $rt = New-Box 'only'; $World.Task.Settings.Priority = 7; $World.Rule = $false; [IO.File]::WriteAllText((Join-Path $rt 'Caddyfile'), "older`n"); $was = Files $rt
    Yes '-CertificatesOnly with none waiting: it says so and looks no further' ((Run -Only) -eq 0 -and $said -match 'no newer certificate waits' -and -not $World.Did.Count -and (Files $rt) -eq $was)
    $new = Join-Path $root 'acme/certificates/main-signal.thornswood.net'; New-Pair $new 'main-signal.thornswood.net' 89; $World.OnVoice = 1
    Yes '  with one waiting and somebody on voice, it waits, which is not a failure' ((Run -Only) -eq 0 -and $said -match '(?m)^SIGNAL WAITS$' -and -not $World.Did.Count -and (Files $rt) -eq $was)
    $World.OnVoice = 0
    Yes '  with nobody there that certificate goes in, and the settings, the rule and the live configuration stay' ((Run -Only) -eq 0 -and $said -match 'SIGNAL OK' -and ($World.Did -join ',') -eq 'stop,start' -and
        [IO.File]::ReadAllText((Join-Path $rt 'main-tls.crt')) -eq [IO.File]::ReadAllText($new + '.crt') -and [IO.File]::ReadAllText((Join-Path $rt 'Caddyfile')) -eq "older`n" -and $World.Task.Settings.Priority -eq 7 -and -not $World.Rule)
    $rt = New-Box 'onlybad'; New-Pair (Join-Path $root 'acme/certificates/main-signal.thornswood.net') 'main-signal.thornswood.net' 89
    $World.BadText = [IO.File]::ReadAllText((Join-Path $rt 'Caddyfile')).Substring(0, 20); $was = Files $rt
    Yes '  one the proxy does not work with is put back, and the run fails' ((Run -Only) -eq 1 -and $said -match 'SIGNAL REFUSED' -and (Files $rt) -eq $was -and $World.Up)
    $rt = New-Box 'onlydown'; New-Pair (Join-Path $root 'acme/certificates/main-signal.thornswood.net') 'main-signal.thornswood.net' 89; $World.Up = $false; $was = Files $rt
    Yes '  and with the proxy not running it is a failure that says what puts that right' ((Run -Only) -eq 1 -and $said -match 'the proxy is not running' -and -not $World.Did.Count -and (Files $rt) -eq $was)

    $rt = New-Box 'onlynew'; Remove-Item (Join-Path $rt '*') -Recurse -Force; $World.Up = $false; $World.Task = $null; $World.Rule = $false
    Yes '  on a new box there is no proxy yet, which is not a failure: the certificates come first' ((Run -Only) -eq 0 -and $said -match 'no proxy here yet' -and -not $World.Did.Count)

    $rt = New-Box 'nocert'; Remove-Item (Join-Path $rt 'tls.key'); $was = Files $rt
    Yes 'a name with no certificate stops it, and says where one goes' ((Run) -eq 1 -and $said -match 'no certificate to serve for dev-signal' -and $said -match 'acme\\certificates' -and -not $World.Did.Count -and (Files $rt) -eq $was)

    $rt = New-Box 'caddy'; [IO.File]::WriteAllText((Join-Path $rt 'caddy.exe'), $caddy.Replace('v2.11.4', 'v2.11.40')); $was = Files $rt
    Yes 'another Caddy, and a download that is not the recorded one: none of it is used' ((Run) -eq 1 -and $said -match 'not the recorded SHA-512' -and ($World.Did -join ',') -eq 'download' -and (Files $rt) -eq $was -and -not (Test-Path (Join-Path $root 'caddy.zip')))

    $rt = New-Box 'new'; $World.Up = $false; $World.Task = $null; $World.Rule = $false; Remove-Item (Join-Path $rt 'Caddyfile')
    $World.Reach = @('C:\x may be read')
    Yes 'a new box where LOCAL SERVICE could read a secret: nothing is made' ((Run) -eq 1 -and $said -match 'could read what no service may' -and -not $World.Did.Count)
    $World.Reach = @()
    Yes '  and otherwise the task, its folders, the rule and a proxy that answers' ((Run) -eq 0 -and ($World.Did -join ',') -eq 'register,grant logs+storage,owner,rule,gpupdate,start' -and $said -match 'SIGNAL OK')
    Yes '  which the next run finds right' ((Run) -eq 0 -and -not $World.Did.Count)
  } finally { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue }
}

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
