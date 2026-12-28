<#
  test-6574-signal-renewal.ps1

      pwsh -NoProfile -File .\tests\test-6574-signal-renewal.ps1

  Issue #6574. The two certificates voice and chat signaling is served over
  were made by hand and nothing renewed them.
  scripts\deploy\Renew-SignalCerts.ps1 does, once a day through the gate, with
  the Cloudflare token the tunnel already uses.

  HOW. NEVER CONNECTS. Three parts.
    1. The box half, in a scratch folder, with a stand-in for lego that asks
       for its DNS record and writes a real certificate: which are due, which
       are asked for, a refusal, a rehearsal, and what is left behind.
    2. The program lego asks for the DNS record: only the two names, only a
       value of the right shape, only its own record taken away again.
    3. This side: the words it takes, and that a run with nothing due asks for
       no key and hands over no token.
  Where Windows is not there to run a .cmd, a shell script stands in for it.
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
$file = Join-Path $repo 'scripts/deploy/Renew-SignalCerts.ps1'
$text = [IO.File]::ReadAllText($file).Replace("`r`n", "`n")
$errs = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errs)
Yes 'Renew-SignalCerts.ps1 parses and is plain ASCII' (-not $errs.Count -and $text -notmatch '[^\x00-\x7F]')
$box = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $n.StringConstantType -eq 'SingleQuotedHereString' }, $true) | ForEach-Object { $_.Value })
Yes 'the box half is two scripts, the reading and the renewing' ($box.Count -eq 2)
. (Join-Path $repo 'scripts/deploy/SignalCerts.ps1')
$zone = 'a' * 32
$dev = 'dev-signal.thornswood.net'; $main = 'main-signal.thornswood.net'

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-6574-' + [guid]::NewGuid().ToString('n'))
$null = New-Item -ItemType Directory -Path $scratch
# A certificate and key in PEM files, for one name, of 90 days unless said.
function New-Pair([string]$At, [string]$Name, [int]$Left, [int]$Life = 90) {
    $null = New-Item -ItemType Directory -Path (Split-Path -Parent $At) -Force
    $k = [Security.Cryptography.ECDsa]::Create()
    $q = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=' + $Name, $k, [Security.Cryptography.HashAlgorithmName]::SHA256)
    $b = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new(); $b.AddDnsName($Name); $q.CertificateExtensions.Add($b.Build())
    $c = $q.CreateSelfSigned([DateTimeOffset]::Now.AddDays($Left - $Life), [DateTimeOffset]::Now.AddDays($Left))
    [IO.File]::WriteAllText($At + '.crt', $c.ExportCertificatePem()); [IO.File]::WriteAllText($At + '.key', $k.ExportPkcs8PrivateKeyPem())
    $c.Dispose(); $k.Dispose()
}
function New-Box([string]$Name, [int]$DevLeft, [int]$MainLeft) {
    $r = Join-Path $scratch $Name
    New-Pair (Join-Path $r 'runtime/tls') $dev $DevLeft
    New-Pair (Join-Path $r 'runtime/main-tls') $main $MainLeft
    $null = New-Item -ItemType Directory -Path (Join-Path $r 'tools')
    [IO.File]::WriteAllText((Join-Path $r 'tools/lego.exe'), 'the recorded lego')
    return $r
}
function Files([string]$r) { return (@(Get-ChildItem -LiteralPath $r -Recurse -File -Force | Sort-Object FullName | ForEach-Object { $_.FullName + (Get-FileHash -LiteralPath $_.FullName).Hash }) -join ',') }
# lego, as the box half calls it: it keeps its words, has the hook write the
# record and take it away, and leaves the certificate made for the name.
$lego = @'
function Invoke-Lego {
    $a = @($args); $of = { param($w) $a[[array]::IndexOf($a, $w) + 1] }
    $name = & $of '--domains'; $path = & $of '--path'
    $World.Asked += @{ Name = $name; Path = $path; Server = & $of '--server'; Words = $a -join ' '; Token = $env:TW_CF_TOKEN; Zone = $env:TW_CF_ZONE; Api = $env:TW_CF_API }
    $World.Dns = [IO.File]::ReadAllText((Join-Path (Split-Path -Parent $env:EXEC_PATH) 'dns.ps1')); $World.Cmd = [IO.File]::ReadAllText($env:EXEC_PATH)
    if ($World.Refuse -contains $name) { 'the CA said no'; $global:LASTEXITCODE = 1; return }
    $null = New-Item -ItemType Directory -Path (Join-Path $path 'certificates') -Force
    foreach ($x in '.crt', '.key') { Copy-Item -LiteralPath (Join-Path $World.New ($name + $x)) -Destination (Join-Path $path 'certificates') -Force }
    $global:LASTEXITCODE = 0
}
function Invoke-WebRequest { param([switch]$UseBasicParsing, $TimeoutSec, $Uri, $OutFile) $World.Got = $Uri; [IO.File]::WriteAllText($OutFile, 'something else') }
'@
function Run([string]$Root, [switch]$Rehearse, [string]$Exe = '', [switch]$ReadOnly) {
    $script:World = @{ Asked = @(); Refuse = @($script:refuse); New = $script:newCerts; Exit = -1; Got = ''; Dns = ''; Cmd = '' }
    if (-not $Exe) { $Exe = (Get-FileHash -LiteralPath (Join-Path $Root 'tools/lego.exe') -Algorithm SHA256).Hash }
    $code = $box[0] + $(if (-not $ReadOnly) { [regex]::Replace($box[1], '(?m)(?<=^|; |\{ )exit (\d)(?= \}|$)(?<!`)', '$$World.Exit = $1; return').Replace('& $exe --log', 'Invoke-Lego --log') })
    # dns.ps1's own exits are inside its text, and stay.
    $a = $code.IndexOf('$dnsText = @"'); if ($a -ge 0) { $b = $code.IndexOf("`n`"@", $a); $o = $box[1]; $oa = $o.IndexOf('$dnsText = @"'); $ob = $o.IndexOf("`n`"@", $oa); $code = $code.Substring(0, $a) + $o.Substring($oa, $ob - $oa) + $code.Substring($b) }
    $sb = [scriptblock]::Create("param(`$World, `$root, `$zone, `$rehearse, `$lego, `$cfToken)`n" + (Get-ThornswoodSignalCertScript) + $lego + "`n" + $code + $(if ($ReadOnly) { "`n`$World.State = `$state" }))
    $script:said = (@(& $sb $script:World $Root $zone ([bool]$Rehearse) @{ Version = '5.6.0'; Zip = '0' * 64; Exe = $Exe } 'the-token') -join "`n")
}

try {
    # ---- 1. the box half ---------------------------------------------------------
    $refuse = @()
    $newCerts = Join-Path $scratch 'new'
    New-Pair (Join-Path $newCerts $dev) $dev 90; New-Pair (Join-Path $newCerts $main) $main 90
    $r = New-Box 'fresh' 51 31; $was = Files $r
    Run $r
    Yes 'with 51 and 31 of 90 days left nothing is due, and nobody is asked' ($World.Exit -eq 0 -and $said -match 'nothing is due' -and -not $World.Asked.Count -and (Files $r) -eq $was)
    $r = New-Box 'one' 51 29; $was = Files (Join-Path $r 'runtime')
    Run $r
    Yes 'with less than a third left, that name alone is asked for, at Let''s Encrypt' ($World.Exit -eq 0 -and $World.Asked.Count -eq 1 -and $World.Asked[0].Name -eq $main -and $World.Asked[0].Server -eq 'letsencrypt' -and $World.Asked[0].Path -eq (Join-Path $r 'acme'))
    Yes '  it lies in acme\certificates, and what is served is not touched' ((Test-Path (Join-Path $r "acme/certificates/$main.crt")) -and (Files (Join-Path $r 'runtime')) -eq $was)
    Yes '  lego has the token and the zone in its environment and not among its words, the record''s zone and Cloudflare''s own address' ($World.Asked[0].Token -eq 'the-token' -and $World.Asked[0].Zone -eq $zone -and $World.Asked[0].Api -eq 'https://api.cloudflare.com/client/v4' -and $World.Asked[0].Words -notmatch 'the-token' -and $World.Dns -notmatch 'the-token' -and $World.Cmd -notmatch 'the-token')
    Yes '  lego asks a name server the box can reach which ones are Cloudflare''s, and none of the box''s own whether the record is there' ($World.Asked[0].Words -match ' --dns\.resolvers 1\.1\.1\.1:53 --dns\.propagation\.disable-rns ' -and $World.Asked[0].Words -notmatch 'disable-ans|propagation\.wait')
    Yes '  nothing of it is left: no folder, no variable, and no token in what was said' (-not (Test-Path (Join-Path $r '.renew')) -and -not (Test-Path Env:\TW_CF_TOKEN) -and -not (Test-Path Env:\EXEC_PATH) -and $said -notmatch 'the-token')
    Run $r
    Yes '  the next run knows it waits to go in, and does not ask again' ($World.Exit -eq 0 -and -not $World.Asked.Count -and $said -match "$main ends .*waiting to go in, not due")
    $r = New-Box 'short' 51 51; New-Pair (Join-Path $r 'runtime/tls') $dev 20 64; New-Pair (Join-Path $r 'runtime/main-tls') $main 22 64; Run $r -ReadOnly
    Yes 'a third is of the certificate''s own life: one of 64 days is due with 20 left and not with 22' ((@($World.State | Where-Object { $_.Due } | ForEach-Object { $_.Name }) -join ',') -eq $dev)

    $r = New-Box 'refused' 5 5; $refuse = @($dev); $was = Files (Join-Path $r 'runtime')
    Run $r
    Yes 'one name refused: the run fails and says which, and the other name is still renewed' ($World.Exit -eq 1 -and $said -match "NOT RENEWED $dev" -and $said -match 'the CA said no' -and $said -notmatch 'RENEW OK' -and (Test-Path (Join-Path $r "acme/certificates/$main.crt")) -and (Files (Join-Path $r 'runtime')) -eq $was)
    Run $r -ReadOnly
    Yes '  what lego said is kept, so -Check can say it, and has no token in it' ($said -match '(?s)the last run failed\. It said:.*the CA said no.*NOT RENEWED dev-signal' -and $said -notmatch 'the-token')
    $refuse = @()
    Run $r
    Yes '  and goes with the first run that works' ($World.Exit -eq 0 -and -not (Test-Path (Join-Path $r 'renewal-failed.txt')))
    $newCerts = Join-Path $scratch 'old'; New-Pair (Join-Path $newCerts $dev) $dev 3; New-Pair (Join-Path $newCerts $main) $main 3
    $r = New-Box 'sooner' 5 51; Run $r
    Yes 'one that ends no later than what is served is not a renewal' ($World.Exit -eq 1 -and $said -match "NOT RENEWED $dev")
    $newCerts = Join-Path $scratch 'new'

    $r = New-Box 'rehearse' 51 51; $was = Files $r
    Run $r -Rehearse
    Yes 'a rehearsal asks for both names at the staging server, and leaves nothing' ($World.Exit -eq 0 -and @($World.Asked | Where-Object { $_.Server -eq 'letsencrypt-staging' -and $_.Path -eq (Join-Path (Join-Path $r '.renew') 'staging') }).Count -eq 2 -and $said -match 'REHEARSED' -and (Files $r) -eq $was -and -not (Test-Path (Join-Path $r '.renew')))

    $r = New-Box 'lego' 5 51; $was = Files (Join-Path $r 'runtime')
    Run $r -Exe ('1' * 64)
    Yes 'another lego.exe, and a download that is not the recorded one: neither is run' ($World.Exit -eq 1 -and $World.Got -match '^https://github\.com/go-acme/lego/releases/download/v5\.6\.0/lego_v5\.6\.0_windows_amd64\.zip$' -and $said -match 'not the recorded download' -and -not $World.Asked.Count -and (Files (Join-Path $r 'runtime')) -eq $was -and -not (Test-Path (Join-Path $r 'acme')))

    # ---- 2. the DNS record ---------------------------------------------------------
    $r = New-Box 'dns' 5 51; Run $r
    $hook = Join-Path $scratch 'hook'; $null = New-Item -ItemType Directory -Path $hook
    # The file as it is written, after a stand-in that keeps each call.
    $stand = "function Invoke-RestMethod { param(`$TimeoutSec, `$Headers, `$Method, `$Uri, `$ContentType, `$Body) [IO.File]::AppendAllText('" + (Join-Path $hook 'calls') + "', `$Method + ' ' + `$Uri + ' ' + `$Headers.Authorization + ' ' + `$Body + `"``n`"); if (`$env:TW_TEST_NO) { throw 'refused' }; [pscustomobject]@{ success = `$true; result = @([pscustomobject]@{ id = 'mine'; name = '_acme-challenge.$dev'; content = '`"-' + ('A' * 42) + '`"' }, [pscustomobject]@{ id = 'theirs'; name = '_acme-challenge.$dev'; content = '`"' + ('B' * 43) + '`"' }) } }`n"
    [IO.File]::WriteAllText((Join-Path $hook 'dns.ps1'), $stand + $World.Dns)
    if ($OnWindows) { $prog = Join-Path $hook 'dns.cmd'; [IO.File]::WriteAllText($prog, $World.Cmd) }
    else { $prog = Join-Path $hook 'dns.sh'; [IO.File]::WriteAllText($prog, "#!/bin/sh`nexport TW_DNS_DO=`"`$1`" TW_DNS_NAME=`"`$2`" TW_DNS_VALUE=`"`$3`"`nexec pwsh -NoProfile -NonInteractive -File `"`$(dirname `"`$0`")/dns.ps1`"`n"); & chmod +x $prog }
    Yes 'dns.cmd hands its three words on by environment, since a value may start with a dash, and ends as dns.ps1 did' ($World.Cmd -match '(?s)TW_DNS_DO=%~1.*TW_DNS_NAME=%~2.*TW_DNS_VALUE=%~3.*-File "%~dp0dns\.ps1"\r\n@exit /b %errorlevel%')
    $env:TW_CF_TOKEN = 'the-token'; $env:TW_CF_ZONE = $zone; $env:TW_CF_API = 'https://api.example'
    function Hook([string]$Do, [string]$Name, [string]$Value) {
        Remove-Item -LiteralPath (Join-Path $hook 'calls') -EA SilentlyContinue
        $script:out = (@(& $prog $Do $Name $Value 2>&1) -join ' '); $script:code = $LASTEXITCODE
        $c = Join-Path $hook 'calls'; return $(if (Test-Path -LiteralPath $c) { @([IO.File]::ReadAllLines($c)) } else { @() })
    }
    $value = '-' + ('A' * 42)
    $c = @(Hook 'present' "_acme-challenge.$dev." $value)
    Yes 'present writes one TXT record of that name, in the zone, with the token as its bearer' ($code -eq 0 -and $c.Count -eq 1 -and $c[0].StartsWith("Post https://api.example/zones/$zone/dns_records Bearer the-token ") -and $c[0] -match ('"_acme-challenge\.' + [regex]::Escape($dev) + '"') -and $c[0].Contains($value) -and $c[0] -match '"TXT"')
    $c = @(Hook 'cleanup' "_acme-challenge.$dev." $value)
    Yes 'cleanup takes away the record with that value and no other' ($code -eq 0 -and $c.Count -eq 2 -and $c[1] -match '^Delete .*/dns_records/mine ')
    $c = @(Hook 'present' '_acme-challenge.thornswood.net.' $value)
    Yes 'another name is refused before Cloudflare is asked' ($code -eq 1 -and -not $c.Count)
    $c = @(Hook 'present' "_acme-challenge.$dev." 'v=spf1')
    Yes '  as is a value that is not a challenge''s' ($code -eq 1 -and -not $c.Count)
    $c = @(Hook 'delete' "_acme-challenge.$dev." $value)
    Yes '  and any word but present and cleanup' ($code -eq 1 -and -not $c.Count)
    $env:TW_TEST_NO = '1'; $null = Hook 'present' "_acme-challenge.$dev." $value
    Yes 'Cloudflare''s refusal is a failure, said without the token' ($code -eq 1 -and $out -match 'the DNS record: ' -and $out -notmatch 'the-token')

    # ---- 3. this side -----------------------------------------------------------------
    # The script itself, beside stand-ins for the box and the installer.
    $side = Join-Path $scratch 'side'
    foreach ($d in 'scripts/deploy', 'scripts/vps', 'records') { $null = New-Item -ItemType Directory -Path (Join-Path $side $d) -Force }
    foreach ($f in 'scripts/deploy/Renew-SignalCerts.ps1', 'scripts/deploy/SignalCerts.ps1', 'scripts/vps/Seal.ps1', 'scripts/vps/Vps.ps1', 'scripts/vps/vps.json', 'records/cloudflare-tunnel.json') { Copy-Item -LiteralPath (Join-Path $repo $f) -Destination (Join-Path $side $f) }
    [IO.File]::WriteAllText((Join-Path $side 'scripts/vps/Send-Script.ps1'), "function Invoke-ThornswoodRemote { param(`$Target, `$SshArgs, `$Script) [IO.File]::AppendAllText(`$env:TW_TEST_LOG, `$(if (`$Script.Contains('letsencrypt-staging')) { 'renew' } elseif (`$Script.Contains('RENEW DUE')) { 'read' } elseif (`$Script.Contains('SEAL KEY ')) { 'key' } else { 'other' }) + ','); if (`$Script.Contains('letsencrypt-staging')) { `$env:TW_TEST_RENEW } elseif (`$Script.Contains('RENEW DUE')) { `$env:TW_TEST_READ } else { 'SEAL KEY <RSAKeyValue><Modulus>AA==</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>' } }")
    [IO.File]::WriteAllText((Join-Path $side 'scripts/deploy/Install-SignalProxy.ps1'), "param([switch]`$CertificatesOnly, [switch]`$NoPause, `$Vps, `$User) [IO.File]::AppendAllText(`$env:TW_TEST_LOG, 'install' + `$(if (`$CertificatesOnly) { ' certificates only' }) + ','); exit [int]`$env:TW_TEST_INSTALL")
    $env:TW_TEST_LOG = Join-Path $side 'log'
    function Side([string[]]$Words, [string]$Read = 'RENEW DUE', [string]$Renew = 'RENEW OK', [int]$Install = 0) {
        [IO.File]::WriteAllText($env:TW_TEST_LOG, ''); $env:TW_TEST_READ = $Read; $env:TW_TEST_RENEW = $Renew; $env:TW_TEST_INSTALL = $Install
        $script:out = (@(& pwsh -NoProfile -File (Join-Path $side 'scripts/deploy/Renew-SignalCerts.ps1') @Words -NoPause 2>&1) -join "`n"); $script:code = $LASTEXITCODE
        return [IO.File]::ReadAllText($env:TW_TEST_LOG)
    }
    $sealed = 'A' * 512
    Yes '-Check only reads' ((Side '-Check') -eq 'read,' -and $code -eq 0)
    Yes '-SealKey puts in what waits, and with nothing due says SEAL KEY NONE and asks for no key' ((Side '-SealKey' 'RENEW NOT DUE') -eq 'install certificates only,read,' -and $code -eq 0 -and $out -match '(?m)^SEAL KEY NONE$')
    Yes '  with one due it prints the box''s public key' ((Side '-SealKey') -eq 'install certificates only,read,key,' -and $code -eq 0 -and $out -match '(?m)^SEAL KEY <RSAKeyValue>')
    Yes '  a rehearsal gets the key with nothing due, and puts nothing in' ((Side @('-SealKey', '-Rehearse') 'RENEW NOT DUE') -eq 'read,key,' -and $code -eq 0 -and $out -match '(?m)^SEAL KEY <RSAKeyValue>')
    Yes '  and a box that does not say how they stand is a failure' ((Side '-SealKey' 'nonsense') -and $code -eq 1 -and $out -notmatch 'SEAL KEY')
    Yes '-Sealed renews, then has the installer put it in' ((Side '-Sealed', $sealed) -eq 'renew,install certificates only,' -and $code -eq 0)
    Yes '  one name''s failure still puts the other''s in, and the run fails' ((Side '-Sealed', $sealed -Renew 'RENEW FAILED') -eq 'renew,install certificates only,' -and $code -eq 1)
    Yes '  a certificate that did not go in is a failure too' ((Side '-Sealed', $sealed -Install 1) -and $code -eq 1)
    Yes '-Rehearse never reaches the installer' ((Side '-Sealed', $sealed, '-Rehearse') -eq 'renew,' -and $code -eq 0)
    Yes 'no words, two words, or -Rehearse with no token: nothing is sent' ((Side @()) -eq '' -and $code -eq 1 -and (Side '-Check', '-SealKey') -eq '' -and $code -eq 1 -and (Side '-Check', '-Rehearse') -eq '' -and $code -eq 1)

    $verb = ([IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/gate/verbs.json')) | ConvertFrom-Json).verbs.'Renew-SignalCerts'
    Yes 'the gate takes those four words and no other' ((@($verb.params.PSObject.Properties.Name) -join ',') -eq 'Check,SealKey,Sealed,Rehearse' -and (@($verb.fixed) -join ' ') -eq '-NoPause')
    $run = [IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/Box-Run.ps1'))
    Yes 'Box-Run.ps1 takes SEAL KEY NONE as no key to hand on, and any other silence as a failure' ($run.IndexOf('-ccontains ''SEAL KEY NONE''') -gt 0 -and $run.IndexOf('-ccontains ''SEAL KEY NONE''') -lt $run.IndexOf('the verb printed no SEAL KEY line'))
} finally {
    foreach ($v in 'TW_CF_TOKEN', 'TW_CF_ZONE', 'TW_CF_API', 'TW_TEST_NO', 'TW_TEST_LOG', 'TW_TEST_READ', 'TW_TEST_RENEW', 'TW_TEST_INSTALL') { Remove-Item -LiteralPath ('Env:\' + $v) -EA SilentlyContinue }
    Remove-Item -LiteralPath $scratch -Recurse -Force -EA SilentlyContinue
}
Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
