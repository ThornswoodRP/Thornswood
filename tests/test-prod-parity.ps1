# tests\test-prod-parity.ps1
# Issues #2165 and #7710. Offline: scripts\vps\Check-ProdParity.ps1 against made-up box
# facts, and scripts\vps\Get-ProdFacts.ps1's redaction against stand-in tasks
# and settings. Nothing reaches the VPS.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$boxPs = Get-BoxPowerShell
$repo = Split-Path -Parent $PSScriptRoot
$check = Join-Path $repo 'scripts\vps\Check-ProdParity.ps1'
$collector = Join-Path $repo 'scripts\vps\Get-ProdFacts.ps1'
$pass = 0; $fail = 0
function T([bool]$ok, [string]$what) { if ($ok) { Write-Host "PASS  $what"; $script:pass++ } else { Write-Host "FAIL  $what"; $script:fail++ } }

foreach ($s in $check, $collector) {
    $errs = $null; [void][Management.Automation.Language.Parser]::ParseFile($s, [ref]$null, [ref]$errs)
    T ($errs.Count -eq 0) ((Split-Path -Leaf $s) + ' parses')
}
$craw = Get-Content -LiteralPath $collector -Raw
T ($craw -notmatch '(?m)^\s*[^#\n]*\b(Set-|Remove-|New-Item|Stop-|Start-|Restart-|Register-|Unregister-|Disable-|Enable-)\w+') 'the collector calls no cmdlet that changes anything'

# ---- redaction in the collector ------------------------------------------
. $collector -Define
$fakeTask = [pscustomobject]@{
    TaskName = 'Thornswood Fake'; State = 'Ready'
    Principal = [pscustomobject]@{ UserId = 'SYSTEM'; RunLevel = 'Highest' }
    Triggers = @()
    Actions = @([pscustomobject]@{ Execute = 'node.exe'; Arguments = 'server.js --key hunter2-PLANTED-SECRET' })
}
$tf = ConvertTo-TaskFact $fakeTask | ConvertTo-Json -Compress
T ($tf -notmatch 'PLANTED') 'a task argument never leaves the collector'
T ($tf -match '"argsSha256":"[0-9a-f]{64}"') 'only its sha256 does'
# A task with no trigger: Windows PowerShell gives $null for its triggers
# (#4822). It reads as none, and a task with one reads as that one.
$bare = [pscustomobject]@{ TaskName = 'Thornswood Fake Bare'; State = 'Ready'; Principal = [pscustomobject]@{ UserId = 'SYSTEM'; RunLevel = 'Highest' }; Triggers = $null; Actions = $null }
$bf = ConvertTo-TaskFact $bare | ConvertTo-Json -Compress
T ($bf -match '"triggers":\[\]') ('a task whose triggers are $null reads as no trigger (' + $bf + ')')
$daily = [pscustomobject]@{ CimClass = [pscustomobject]@{ CimClassName = 'MSFT_TaskDailyTrigger' } }
$boot = [pscustomobject]@{ CimClass = [pscustomobject]@{ CimClassName = 'MSFT_TaskBootTrigger' } }
$one = [pscustomobject]@{ TaskName = 'Thornswood Fake One'; State = 'Ready'; Principal = [pscustomobject]@{ UserId = 'SYSTEM'; RunLevel = 'Highest' }; Triggers = $daily; Actions = $null }
$of = ConvertTo-TaskFact $one | ConvertTo-Json -Compress
T ($of -match '"triggers":\["Daily"\]') ('a task with one trigger reads as that one (' + $of + ')')
$two = [pscustomobject]@{ TaskName = 'Thornswood Fake Two'; State = 'Ready'; Principal = [pscustomobject]@{ UserId = 'SYSTEM'; RunLevel = 'Highest' }; Triggers = @($boot, $daily); Actions = $null }
$wf = ConvertTo-TaskFact $two | ConvertTo-Json -Compress
T ($wf -match '"triggers":\["Boot","Daily"\]') ('and a task with two reads as both (' + $wf + ')')
$shape = ConvertTo-SettingShape ([pscustomobject]@{ botKey = 'PLANTED-SECRET-VALUE'; port = 3001; on = $true; list = @(1, 2); blank = '' }) | ConvertTo-Json -Compress
T ($shape -notmatch 'PLANTED') 'a setting value never leaves the collector'
T ($shape -match '"botKey":"string"' -and $shape -match '"port":"number"' -and $shape -match '"on":"bool"' -and $shape -match '"blank":"empty"') 'only key names and value types do'

# ---- comparison ------------------------------------------------------------
$sha = [Security.Cryptography.SHA256]::Create()
function RepoSha([string]$rel) { $t = ([IO.File]::ReadAllText((Join-Path $repo $rel))) -replace "`r`n", "`n"; -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($t)) | ForEach-Object { $_.ToString('x2') }) }
$now = '2026-10-11T12:00:00Z'
$head = (& git -C $repo rev-parse HEAD 2>$null | Out-String).Trim()
# Only the scratch checkouts change. Hash this checkout once and give
# each set of facts its own editable list of those files (#6088).
$voiceHash = RepoSha 'voice/voice-server.js'
$checkoutFiles = [ordered]@{
    'C:\Thornswood-Caddy\Caddyfile' = (RepoSha 'scripts/deploy/Caddyfile')
    'C:\Thornswood-DevSignal\runtime\Caddyfile' = (RepoSha 'scripts/deploy/Caddyfile.signal')
    'C:\Thornswood-Docs\server.js' = (RepoSha 'site/server.js')
    'C:\Thornswood-Voice\voice-server.js' = $voiceHash
    'C:\Thornswood-Voice-Dev\voice-server.js' = $voiceHash
}
foreach ($m in Get-ChildItem -LiteralPath (Join-Path $repo 'site/lib') -Filter *.js -File) {
    $checkoutFiles[('C:\Thornswood-Docs\lib\' + $m.Name)] = RepoSha ('site/lib/' + $m.Name)
}
function Facts { $x = [ordered]@{
    takenUtc = '2026-10-11T12:00:00Z'; host = 'STANDIN'
    listeners = @(
        @{ proto = 'tcp'; address = '0.0.0.0'; port = 443; process = 'caddy' }, @{ proto = 'tcp'; address = '0.0.0.0'; port = 80; process = 'caddy' },
        @{ proto = 'tcp'; address = '0.0.0.0'; port = 22; process = 'sshd' }, @{ proto = 'tcp'; address = '127.0.0.1'; port = 3001; process = 'node' },
        @{ proto = 'tcp'; address = '127.0.0.1'; port = 7778; process = 'node' }, @{ proto = 'tcp'; address = '127.0.0.1'; port = 7789; process = 'node' },
        @{ proto = 'udp'; address = '0.0.0.0'; port = 7777; process = 'node' }, @{ proto = 'tcp'; address = '0.0.0.0'; port = 3000; process = 'node' },
        @{ proto = 'udp'; address = '0.0.0.0'; port = 7787; process = 'node' }, @{ proto = 'tcp'; address = '0.0.0.0'; port = 7788; process = 'node' },
        @{ proto = 'udp'; address = '0.0.0.0'; port = 443; process = 'caddy' }, @{ proto = 'tcp'; address = '0.0.0.0'; port = 135; process = 'svchost' },
        @{ proto = 'tcp'; address = '::'; port = 445; process = 'System' }, @{ proto = 'udp'; address = '0.0.0.0'; port = 123; process = 'svchost' },
        @{ proto = 'udp'; address = '0.0.0.0'; port = 5353; process = 'svchost' }, @{ proto = 'udp'; address = '::'; port = 5355; process = 'svchost' },
        @{ proto = 'tcp'; address = '::'; port = 44789; process = 'caddy' },
        # #10224: on the box's own addresses, as the box has them.
        @{ proto = 'tcp'; address = '203.0.113.5'; port = 139; process = 'System' }, @{ proto = 'udp'; address = '203.0.113.5'; port = 137; process = 'System' },
        @{ proto = 'udp'; address = '203.0.113.5'; port = 138; process = 'System' }, @{ proto = 'udp'; address = '203.0.113.5'; port = 3478; process = 'thornswood-turn' },
        @{ proto = 'udp'; address = '203.0.113.5'; port = 3479; process = 'thornswood-turn' })
    tasks = @(
        @{ name = 'Thornswood Server'; user = 'LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Dev Server'; user = 'LOCAL SERVICE'; triggers = @('Boot') },
        @{ name = 'Thornswood Voice'; user = 'LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Dev Voice'; user = 'LOCAL SERVICE'; triggers = @('Boot') },
        @{ name = 'Thornswood Docs'; user = 'NT AUTHORITY\LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Web'; user = 'LOCAL SERVICE'; triggers = @('Boot', 'Time') },
        @{ name = 'Thornswood Watch'; user = 'SYSTEM'; triggers = @('Time') }, @{ name = 'Thornswood Backup'; user = 'LOCAL SERVICE'; triggers = @('Daily') },
        @{ name = 'Thornswood Load'; user = 'SYSTEM'; triggers = @('Time') }, @{ name = 'Thornswood Disk History'; user = 'SYSTEM'; triggers = @('Daily') },
        @{ name = 'Thornswood Runner Logs'; user = 'SYSTEM'; triggers = @('Daily') }, @{ name = 'Thornswood Bridge'; user = 'LOCAL SERVICE'; triggers = @('Boot') },
        @{ name = 'Thornswood Gate'; user = 'SYSTEM'; triggers = @('Boot') }, @{ name = 'Thornswood Tunnel'; user = 'LOCAL SERVICE'; triggers = @('Event') },
        @{ name = 'Thornswood Bot Pass'; user = 'LOCAL SERVICE'; triggers = @() }, @{ name = 'Thornswood Admin'; user = 'LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Runner Firewall'; user = 'SYSTEM'; triggers = @('Weekly') },
        @{ name = 'Thornswood Dev TURN'; user = 'LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Main TURN'; user = 'LOCAL SERVICE'; triggers = @('Boot') },
        @{ name = 'Thornswood Send Backups'; user = 'SYSTEM'; triggers = @('Event') },
        @{ name = 'Thornswood Mongo'; user = 'LOCAL SERVICE'; triggers = @('Boot') }, @{ name = 'Thornswood Dev Signal'; user = 'LOCAL SERVICE'; triggers = @('Boot') })
    services = @(
        @{ name = 'sshd'; account = 'LocalSystem'; state = 'Running' }, @{ name = 'ThornswoodBot'; account = 'NT SERVICE\ThornswoodBot'; state = 'Running' },
        @{ name = 'actions.runner.X.thornswood-vps'; account = '.\thornswood-runner'; state = 'Running' })
    files = [ordered]@{}
    certStore = 'C:\Thornswood-Caddy\data'
    certs = @(@{ subject = 'CN=thornswood.net'; ca = 'acme-v02.api.letsencrypt.org-directory'; notBeforeUtc = '2026-09-02T00:00:00Z'; notAfterUtc = '2026-12-01T00:00:00Z' },
              @{ subject = 'CN=www.thornswood.net'; ca = 'acme-v02.api.letsencrypt.org-directory'; notBeforeUtc = '2026-09-02T00:00:00Z'; notAfterUtc = '2026-12-01T00:00:00Z' })
    versions = [ordered]@{ node = '22.11.0'; caddy = '2.8.4' }
    settings = [ordered]@{ 'C:\Thornswood-Docs\config.json' = [ordered]@{ botKey = 'string'; port = 'number' } }
    machineEnvNames = @()
    # #3807: the required rules from the record, as the box had them on 26 Oct.
    inboundRules = @(@((Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json).inboundRules | Where-Object { $_.required }) |
        ForEach-Object { @{ name = ('{' + [guid]::NewGuid().ToString() + '}'); displayName = [string]$_.rule; protocol = 'TCP'; ports = @('1'); remote = @('Any') } })
    # #3896: the box's policy holds the rules, and Edge is gone.
    firewallProfiles = @(@{ name = 'Domain'; allowLocalRules = 'False' }, @{ name = 'Private'; allowLocalRules = 'False' }, @{ name = 'Public'; allowLocalRules = 'False' })
    edgeVersion = ''
    edgeInstallBlocked = $true
}
foreach ($path in $checkoutFiles.Keys) { $x.files[$path] = $checkoutFiles[$path] }
# The site and each voice folder deployed from this checkout's commit (#6581, #7564).
$x.deployed = [ordered]@{ 'C:\Thornswood-Docs' = @{ name = 'build-1'; commit = $head }; 'C:\Thornswood-Voice' = @{ name = 'build-1'; commit = $head }; 'C:\Thornswood-Voice-Dev' = @{ name = 'build-1'; commit = $head } }
$x }

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('prod-parity-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
function Run($facts, [string]$record, [string]$script = $check, [switch]$Cli) {
    $fp = Join-Path $scratch 'facts.json'; $rp = Join-Path $scratch 'report.md'
    Remove-Item $rp -EA SilentlyContinue
    $facts | ConvertTo-Json -Depth 6 | Set-Content $fp -Encoding utf8
    # Exercise all three exit codes through pwsh -File. For the other
    # cases give the actual script a fresh session in this same PowerShell
    # version. Each session has its own functions, commit cache and exit code.
    if ($Cli) {
        $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script, '-Facts', $fp, '-Report', $rp, '-Now', $now, '-Strict')
        if ($record) { $a += @('-Record', $record) }
        $o = & $boxPs @a 2>&1 | Out-String
        $code = $LASTEXITCODE
    } else {
        $options = @{ Facts = $fp; Report = $rp; Now = $now; Strict = $true }
        if ($record) { $options.Record = $record }
        $shell = [PowerShell]::Create()
        try {
            $null = $shell.AddCommand($script).AddParameters($options).AddStatement().AddScript('$LASTEXITCODE')
            $result = $shell.Invoke()
            if ($shell.HadErrors) { throw ($shell.Streams.Error | Out-String) }
            if ($result.Count -ne 1 -or $result[0] -isnot [int]) { throw "Expected an exit code from $script" }
            $code = $result[0]
            $o = $shell.Streams.Information -join [Environment]::NewLine
        } finally { $shell.Dispose() }
    }
    @{ Code = $code; Out = $o; Report = $(if (Test-Path $rp) { Get-Content $rp -Raw } else { '' }) }
}
try {
    $clean = Run (Facts) '' -Cli
    $x = $clean
    T ($x.Code -eq 0) 'a box that matches the record has nothing to review'
    T ($x.Report -match '\| file \| C:\\Thornswood-Caddy\\Caddyfile \|[^\n]*\| same \| ok \|') 'the live Caddyfile is compared with scripts\deploy\Caddyfile'
    T ($x.Report -match 'botKey \(string\)' -and $x.Report -notmatch 'PLANTED') 'the report carries setting names and types only'

    # The deploy gate's verb names one folder for both files (-Out), which the
    # broker sends back to a cloud thread.
    $od = Join-Path $scratch 'out'
    New-Item -ItemType Directory -Path $od | Out-Null
    Copy-Item (Join-Path $scratch 'facts.json') (Join-Path $od 'prod-facts.json')
    $o = & $boxPs -NoProfile -ExecutionPolicy Bypass -File $check -Out $od -Now '2026-10-11T12:00:00Z' 2>&1 | Out-String
    T ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $od 'prod-parity.md'))) '-Out reads prod-facts.json from the folder and writes prod-parity.md beside it'

    $b = Facts
    ($b.listeners | Where-Object { $_.port -eq 3001 }).address = '0.0.0.0'
    $b.listeners += @{ proto = 'tcp'; address = '0.0.0.0'; port = 8080; process = 'node' }
    ($b.tasks | Where-Object { $_.name -eq 'Thornswood Docs' }).user = 'SYSTEM'
    $b.machineEnvNames = @('THORNSWOOD_DOCS_EXPOSE')
    $b.certs[0].notBeforeUtc = '2026-07-18T00:00:00Z'; $b.certs[0].notAfterUtc = '2026-10-16T00:00:00Z'
    $b.files.'C:\Thornswood-Caddy\Caddyfile' = ('0' * 64)
    ($b.services | Where-Object { $_.name -eq 'ThornswoodBot' }).state = 'Stopped'
    $x = Run $b '' -Cli
    T ($x.Code -eq 1) 'with -Strict, any difference to review fails'
    T ($x.Out -match 'REVIEW  listener tcp 3001: expected loopback node, found public node') 'the site on every address is caught'
    T ($x.Out -match 'REVIEW  listener tcp 8080: expected not listed in the record') 'a public port nobody wrote down is caught'
    T ($x.Out -match 'REVIEW  task Thornswood Docs: expected as LOCAL SERVICE, found as SYSTEM') 'a task running as the wrong account is caught'

    T ($x.Out -match 'REVIEW  env THORNSWOOD_DOCS_EXPOSE') 'an exposing environment variable is caught by name'
    T ($x.Out -match 'REVIEW  tls thornswood.net: expected valid, 14\+ days, found 4 days left') 'a certificate close to lapsing is caught'
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Caddy\\Caddyfile') 'a live Caddyfile that differs is caught'
    T ($x.Out -match 'REVIEW  service ThornswoodBot') 'a stopped bot service is caught'

    # ---- #7710: the certificates Caddy serves, each name, and their renewal
    # On 6 Dec 2026 the facts held the copy Caddy left in the SYSTEM profile,
    # not the folder its Caddyfile names, so a renewed certificate read as
    # one about to lapse.
    . $collector -Define
    T ((Get-CaddyStore "{`n`tstorage file_system C:/Thornswood-Caddy/data`n}") -eq 'C:\Thornswood-Caddy\data') 'the collector reads Caddy''s folder from the Caddyfile''s storage line'
    T ((Get-CaddyStore "{`n  storage file_system {`n    root D:/CaddyStore`n  }`n}") -eq 'D:\CaddyStore') 'and from the block form''s root line'
    T ((Get-CaddyStore "thornswood.net {`n  reverse_proxy 127.0.0.1:3001`n}") -eq '') 'a Caddyfile with no storage line names no folder'
    $ccode = (($craw -split "`r?`n") | Where-Object { -not $_.TrimStart().StartsWith('#') }) -join "`n"
    T ($ccode -notmatch 'systemprofile' -and $ccode -notmatch 'data\\caddy\\certificates') 'the collector no longer reads the folders Caddy does not serve from'
    T ($craw -match "Join-Path \`$certStore 'certificates'") 'it reads the certificates under the folder the Caddyfile names'
    $live = (Get-Content (Join-Path $repo 'scripts\deploy\Caddyfile') -Raw)
    T ((Get-CaddyStore $live) -eq 'C:\Thornswood-Caddy\data') 'the tracked Caddyfile names C:\Thornswood-Caddy\data, the folder Setup-Domain fills'

    $x = $clean
    T ($x.Report -match '\| tls \| www\.thornswood\.net \|[^\n]*\| ok \|') 'www has a row of its own'
    T ($x.Report -match '\| renewal \| thornswood\.net \|[^\n]*issued 39 days ago, 56% of its 90 days left \| ok \|') 'a certificate inside its renewal time is ok'
    T ($x.Report -match '\| tls \| store \|[^\n]*C:\\Thornswood-Caddy\\data \| ok \|') 'the folder read is said'

    $v = Facts; $v.certs[1].notBeforeUtc = '2026-08-01T00:00:00Z'; $v.certs[1].notAfterUtc = '2026-10-30T00:00:00Z'
    $x = Run $v ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  renewal www\.thornswood\.net: expected renewed by Caddy before less than 25% of its life is left, found issued 71 days ago, 21% of its 90 days left') 'a certificate Caddy has failed to renew is caught while it has 18 days left'
    T ($x.Out -notmatch 'REVIEW  tls www') 'before the days-left row would say anything'
    T ($x.Out -notmatch 'REVIEW  renewal thornswood\.net') 'and only for the name that failed'
    $v.certs += @{ subject = 'CN=www.thornswood.net'; ca = 'acme-v02.api.letsencrypt.org-directory'; notBeforeUtc = '2026-10-01T00:00:00Z'; notAfterUtc = '2026-12-30T00:00:00Z' }
    $x = Run $v ''
    T ($x.Code -eq 0) 'once renewed, the newest certificate for the name is the one read'

    $v = Facts; $v.certs = @($v.certs[0])
    $x = Run $v ''
    T ($x.Out -match 'REVIEW  tls www\.thornswood\.net: expected valid, 14\+ days, found no certificate found') 'a name with no certificate is caught'
    $v = Facts; $v.certs = @(@{ subject = 'CN=dev-signal.thornswood.net'; notBeforeUtc = '2026-10-01T00:00:00Z'; notAfterUtc = '2026-12-30T00:00:00Z' })
    $x = Run $v ''
    T ($x.Out -match 'REVIEW  tls thornswood\.net: expected valid') 'another name''s certificate does not stand in for it'
    $v = Facts; $v.certStore = ''
    $x = Run $v ''
    T ($x.Out -match 'REVIEW  tls store: expected .*found the live Caddyfile names no storage folder') 'a Caddyfile with no storage line is caught'
    $v = Facts; $v.Remove('certStore'); foreach ($c in $v.certs) { $c.Remove('notBeforeUtc') }
    $x = Run $v ''
    T ($x.Out -match 'REVIEW  tls store: expected .*found facts from before #7710' -and $x.Out -match 'REVIEW  renewal thornswood\.net: expected .*found facts from before #7710 carry no start date') 'facts from the old collector are said, not judged ok'
    foreach ($l in @($x.Out -split "`r?`n" | Where-Object { $_ -match '^REVIEW  (tls|renewal) ' })) {
        T ($l -match '^REVIEW  (\S+) (.+?): expected (.*?), found (.*)$') ("the deploy agent's row pattern reads: " + $l)
    }

    # #4246: a listener on one of the box's own addresses is as reachable as
    # an any-address one; only loopback, in any form, stays out of the sweep.
    $n = Facts
    $n.listeners += @{ proto = 'tcp'; address = '203.0.113.5'; port = 8081; process = 'node' }
    $n.listeners += @{ proto = 'udp'; address = 'fe80::1'; port = 8082; process = 'node' }
    $n.listeners += @{ proto = 'tcp'; address = '127.0.0.2'; port = 8083; process = 'node' }
    $n.listeners += @{ proto = 'tcp'; address = '::1'; port = 8084; process = 'node' }
    $x = Run $n ''
    T ($x.Out -match 'REVIEW  listener tcp 8081: expected not listed in the record, found address node') 'an unlisted listener on one of the box''s own addresses is caught'
    T ($x.Out -match 'REVIEW  listener udp 8082: expected not listed in the record, found address node') 'an unlisted listener on an IPv6 address is caught'
    T ($x.Out -notmatch 'listener tcp 8083' -and $x.Out -notmatch 'listener tcp 8084') 'an unlisted loopback listener, 127.0.0.2 or ::1, gives no row'

    # #8953: the TURN relay opens one port for each voice allocation, inside
    # each role's minPort to maxPort in records\turn\relay-policy.json. A port
    # it holds there is no row, open or not; anything else on one of those
    # ports is a row, and the relay outside its range is still unlisted.
    $pol = Get-Content (Join-Path $repo 'records\turn\relay-policy.json') -Raw | ConvertFrom-Json
    $rng = @((Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json).listenerRanges)
    T ($rng.Count -eq 1 -and $rng[0].proto -eq 'udp' -and $rng[0].process -eq 'thornswood-turn' -and $rng[0].from -eq 'records/turn/relay-policy.json' -and $rng[0].why) 'records\prod-parity.json reads the TURN relay range from the relay policy, with a reason'
    $tr = Facts
    foreach ($port in @($pol.roles.dev.minPort, ($pol.roles.dev.minPort + 7), $pol.roles.dev.maxPort, $pol.roles.main.minPort, $pol.roles.main.maxPort)) {
        $tr.listeners += @{ proto = 'udp'; address = '0.0.0.0'; port = [int]$port; process = 'thornswood-turn' }
    }
    $tr.listeners += @{ proto = 'udp'; address = '203.0.113.5'; port = ($pol.roles.main.minPort + 3); process = 'thornswood-turn' }
    $x = Run $tr ''
    T ($x.Code -eq 0 -and $x.Out -cnotmatch 'REVIEW  ') ('relay ports the TURN server opened inside both roles'' ranges give no row (' + (($x.Out -split "`n" | Where-Object { $_ -match 'REVIEW' }) -join '; ') + ')')
    T ($x.Report -notmatch ('udp ' + $pol.roles.dev.minPort + ' ')) '  and are not in the report at all, so the next deploy that finds other ports open files nothing'
    $x = $clean
    T ($x.Code -eq 0 -and $x.Out -cnotmatch 'REVIEW  ') 'with no allocation open, the range gives no row either'
    $tr = Facts
    $tr.listeners += @{ proto = 'udp'; address = '0.0.0.0'; port = ($pol.roles.dev.minPort + 2); process = 'node' }
    $tr.listeners += @{ proto = 'udp'; address = '0.0.0.0'; port = ($pol.roles.main.maxPort + 1); process = 'thornswood-turn' }
    $tr.listeners += @{ proto = 'tcp'; address = '0.0.0.0'; port = ($pol.roles.dev.minPort + 4); process = 'thornswood-turn' }
    $x = Run $tr ''
    T ($x.Code -eq 1 -and $x.Out -match ('REVIEW  listener udp ' + ($pol.roles.dev.minPort + 2) + ': expected thornswood-turn only, in dev''s ' + $pol.roles.dev.minPort + ' to ' + $pol.roles.dev.maxPort + ' \(records/turn/relay-policy\.json\), found public node')) 'another program on a port in the relay range is a row'
    T ($x.Out -match ('REVIEW  listener udp ' + ($pol.roles.main.maxPort + 1) + ': expected not listed in the record, found public thornswood-turn')) 'the relay on a udp port past its range is still a port nobody wrote down'
    T ($x.Out -match ('REVIEW  listener tcp ' + ($pol.roles.dev.minPort + 4) + ': expected not listed in the record')) 'a tcp port with a relay port''s number is not in the udp range'

    # #10224: the relay's own two ports, tasks and firewall rules, by the names
    # and ports the relay policy and Install-PionRelay.ps1 give them.
    $rt = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json
    $pion = Get-Content (Join-Path $repo 'scripts\turn\Install-PionRelay.ps1') -Raw
    T ($pion.Contains('$ruleName=''Thornswood-''+$Role+''-TURN-UDP''')) 'Install-PionRelay.ps1 names its rule Thornswood-<role>-TURN-UDP'
    $tr = Facts
    foreach ($role in 'dev', 'main') {
        $q = $pol.roles.$role
        T (@($rt.listeners | Where-Object { $_.proto -eq 'udp' -and $_.port -eq $q.udpPort -and $_.process -eq 'thornswood-turn' -and $_.why }).Count -eq 1) "the record lists the $role relay's port, udp $($q.udpPort), as the relay policy has it"
        T (@($rt.tasks | Where-Object { $_.name -eq $q.taskName -and $_.user -eq 'LOCAL SERVICE' -and $_.why }).Count -eq 1) "  and its task, $($q.taskName), as LOCAL SERVICE"
        $tr.inboundRules += @{ name = "Thornswood-$role-TURN-UDP"; displayName = "Thornswood-$role-TURN-UDP"; protocol = 'UDP'; ports = @([string]$q.udpPort, "$($q.minPort)-$($q.maxPort)"); remote = @('Any') }
    }
    $x = Run $tr ''
    T ($x.Code -eq 0 -and $x.Out -cnotmatch 'REVIEW  ') 'a box with both relays'' firewall rules on has nothing to review'
    $tr = Facts; ($tr.listeners | Where-Object { $_.port -eq $pol.roles.main.udpPort }).process = 'node'
    $x = Run $tr ''
    T ($x.Out -match ('REVIEW  listener udp ' + $pol.roles.main.udpPort + ': expected any thornswood-turn, found address node')) 'another program on the main relay''s port is caught'

    # #7303: a limited content run makes its task and takes it away again, so
    # the check finds it only while one is going. Facts, above, has no run
    # going, and a box that matches the record has nothing to review.
    $lt = 'Thornswood Limited Build'
    $onBox = Get-Content (Join-Path $repo 'scripts\mods\OnBox.ps1') -Raw
    T ($onBox.Contains("`$ThornswoodLimitedTask = '$lt'") -and $onBox.Contains("-UserId 'NT AUTHORITY\LOCAL SERVICE'")) 'OnBox.ps1 still makes the limited run''s task by the record''s name, as LOCAL SERVICE'
    T (@((Facts).tasks | Where-Object { $_.name -eq $lt }).Count -eq 0) 'the box with nothing to review has no limited run going'
    $g = Facts; $g.tasks += @{ name = $lt; user = 'LOCAL SERVICE'; triggers = @() }
    $x = Run $g ''
    T ($x.Code -eq 0 -and $x.Out -cnotmatch 'REVIEW  ') 'with a limited run going its task gives no row either'
    $g = Facts; $g.tasks += @{ name = $lt; user = 'SYSTEM'; triggers = @() }
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match "REVIEW  task ${lt}: expected as LOCAL SERVICE, found as SYSTEM") 'a limited run''s task as another account is caught'
    T (@((Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json).tasks | Where-Object { $_.comesAndGoes }).name -join ',' -eq $lt) 'no other task may be missing'
    $g = Facts; $g.tasks = @($g.tasks | Where-Object { $_.name -ne 'Thornswood Mongo' })
    $x = Run $g ''
    T ($x.Out -match 'REVIEW  task Thornswood Mongo: expected as LOCAL SERVICE, found missing') 'a task that stays, gone, is still caught'

    # #5357: the site's modules, each held by name, and one only the box has.
    $m = Facts
    $m.files.'C:\Thornswood-Docs\lib\serve.js' = ('0' * 64)
    $m.files.'C:\Thornswood-Docs\lib\dropped.js' = ('1' * 64)
    $m.files.Remove('C:\Thornswood-Docs\lib\news.js')
    $x = Run $m ''
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\serve\.js') 'a site module that differs on the box is caught'
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\news\.js') 'a site module missing on the box is caught'
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\dropped\.js') 'a module on the box the repository does not have is caught'

    $rec = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json
    $rec.intentional = @([pscustomobject]@{ area = 'listener'; item = 'tcp 8080'; why = 'stand-in reason' })
    $rp2 = Join-Path $scratch 'record.json'; $rec | ConvertTo-Json -Depth 6 | Set-Content $rp2 -Encoding utf8
    $c = Facts; $c.listeners += @{ proto = 'tcp'; address = '0.0.0.0'; port = 8080; process = 'node' }
    $x = Run $c $rp2
    T ($x.Code -eq 0 -and $x.Report -match 'intentional: stand-in reason') 'a difference listed as intentional is classed so, with its reason'

    $d = Facts; $d.versions.node = 'password=hunter2PLANTED'
    $x = Run $d '' -Cli
    T ($x.Code -eq 2 -and -not $x.Report) 'a report holding something shaped like a secret is refused and not written'

    # ---- #2165 first live run: expected box state and the comment-blind Caddyfile
    $body = 'thornswood.net {' + "`n" + '    reverse_proxy 127.0.0.1:3001' + "`n" + '}'
    $h1 = Get-ConfigBodyHash ("# header line one`n#`n# header line three`n`n" + $body + "`n")
    T ($h1 -eq (Get-ConfigBodyHash $body)) 'comment and blank lines do not change a config body hash'
    T ($h1 -eq (Get-ConfigBodyHash (($body -replace "`n", "`r`n") + "   `r`n"))) 'line endings and trailing spaces do not either'
    T ($h1 -ne (Get-ConfigBodyHash ($body -replace '3001', '3002'))) 'a changed directive does'

    $repoBody = Get-ConfigBodyHash ([IO.File]::ReadAllText((Join-Path $repo 'scripts\deploy\Caddyfile')))
    $e = Facts; $e.files.'C:\Thornswood-Caddy\Caddyfile' = ('0' * 64); $e.fileBodies = [ordered]@{ 'C:\Thornswood-Caddy\Caddyfile' = $repoBody }
    $x = Run $e ''
    T ($x.Code -eq 0 -and $x.Report -match '\| file \| C:\\Thornswood-Caddy\\Caddyfile \|[^\n]*comments aside \| same \| ok \|') 'a live Caddyfile without the comment header is ok'
    $e.fileBodies.'C:\Thornswood-Caddy\Caddyfile' = ('1' * 64)
    $x = Run $e ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  file C:\\Thornswood-Caddy\\Caddyfile') 'a live Caddyfile whose body differs is still caught'

    $x = $clean
    T ($x.Code -eq 0 -and $x.Out -cnotmatch 'REVIEW  ') 'the Oct 11 run''s ten rows (3 tasks, udp 443, Windows ports) are recorded and pass'
    T ($x.Report -match '\| listener \| udp 443 \|[^\n]*\| ok \|') 'udp 443 for Caddy HTTP/3 is an expected listener'
    $h = Facts; ($h.listeners | Where-Object { $_.proto -eq 'udp' -and $_.port -eq 443 }).process = 'node'
    $x = Run $h ''
    T ($x.Out -match 'REVIEW  listener udp 443') 'udp 443 held by anything but Caddy is caught'
    $rj = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json
    $new2165 = @(@($rj.listeners | Where-Object { "$($_.proto) $($_.port)" -in 'udp 443', 'tcp 135', 'tcp 445', 'udp 123', 'udp 5353', 'udp 5355' }) + @($rj.tasks | Where-Object { $_.name -eq 'Thornswood Load' }))
    T ($new2165.Count -eq 7 -and -not @($new2165 | Where-Object { -not $_.why })) 'the seven rows from the Oct 11 run that stay are recorded, each with a reason'
    # Maint Update and Dev Crash Capture were made by hand and are off the box (#3288, Remove-HandMadeTasks.ps1).
    T (-not @($rj.tasks | Where-Object { $_.name -in 'Thornswood Maint Update', 'Thornswood Dev Crash Capture' })) 'the two hand made tasks are not recorded as wanted'
    T (-not @($rj.intentional)) 'expected state is recorded as expected, not as an ignore list'
    # ---- #4979 the admin service's task, as Install-AdminService.ps1 makes it
    $adm = @($rj.tasks | Where-Object { $_.name -eq 'Thornswood Admin' })
    $ai = Get-Content (Join-Path $repo 'scripts\deploy\Install-AdminService.ps1') -Raw
    T ($adm.Count -eq 1 -and $adm[0].user -eq 'LOCAL SERVICE' -and "$($adm[0].triggers)" -eq 'Boot' -and $adm[0].why) 'records\prod-parity.json lists the Thornswood Admin task as LOCAL SERVICE from boot, with a reason'
    T ($ai -match "\[string\]\`$TaskName = 'Thornswood Admin'" -and $ai -match 'New-ScheduledTaskTrigger -AtStartup' -and $ai -match 'WHAT IT RUNS AS\. LOCAL SERVICE') '  which is the task Install-AdminService.ps1 registers: that name, at startup, as LOCAL SERVICE'
    $g = Facts; ($g.tasks | Where-Object { $_.name -eq 'Thornswood Admin' }).user = 'SYSTEM'
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  task Thornswood Admin: expected as LOCAL SERVICE, found as SYSTEM') '  and the admin task put back as SYSTEM (-AsSystem) is a row to review'
    T (-not @($rj.tasks | Where-Object { $_.name -eq 'Thornswood Gate Trace' })) 'the gate trace task, taken off the box on 8 Nov (#5356), is not recorded as wanted'
    # ---- #3807 inbound firewall rules
    $g = Facts; $g.inboundRules += @{ name = '{7606AA2C-8B97-43D0-AB9E-BF57D54DF1A7}'; displayName = 'Allow WinRM HTTPS'; protocol = 'TCP'; ports = @('5986'); remote = @('Any') }
    $g.inboundRules += @{ name = 'OpenSSH-Server-In-TCP'; displayName = 'OpenSSH SSH Server (sshd)'; protocol = 'TCP'; ports = @('22'); remote = @('127.0.0.1') }
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall Allow WinRM HTTPS: expected not listed in the record, found on, TCP 5986 from Any') 'an inbound rule on the box that the record does not list is caught'
    T ($x.Out -notmatch 'REVIEW  firewall OpenSSH') 'one the record lists by its Name is not'
    $g = Facts; $g.inboundRules = @($g.inboundRules | Where-Object { $_.displayName -ne 'Thornswood game (UDP)' })
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall Thornswood game \(UDP\): expected on \(required\), found off, or not on the box') 'a required rule that is off or gone is caught'
    $g = Facts; $g.Remove('inboundRules')
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall inbound rules') 'facts that carry no inbound rules are not taken for a clean firewall'
    T (@($rj.inboundRules).Count -ge 10 -and -not @($rj.inboundRules | Where-Object { -not $_.why })) 'records\prod-parity.json lists the inbound rules the box keeps, each with a reason'
    # ---- #3896 the box's own firewall policy, and Edge
    $g = Facts; $g.firewallProfiles[2] = @{ name = 'Public'; allowLocalRules = 'NotConfigured' }
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall Public profile, local rules: expected ignored \(AllowLocalFirewallRules False\), found taken \(NotConfigured\)') 'a profile that still takes local rules is caught'
    $g = Facts; $g.edgeVersion = '156.0.4314.42'; $g.edgeInstallBlocked = $false
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  program Microsoft Edge: .*found installed, 156\.0\.4314\.42, and nothing stops the updater') 'Edge back on the box, with nothing stopping its updater, is caught'
    $g = Facts; $g.edgeVersion = '156.0.4314.42'
    $x = Run $g ''
    T ($x.Out -notmatch 'REVIEW  program Microsoft Edge') 'Edge kept because its setup refused the uninstall, with its updater told never to install it, is expected (q-3896-edge-uninstall-refused, A)'
    $g = Facts; $g.Remove('firewallProfiles'); $g.Remove('edgeVersion')
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall local rules' -and $x.Out -match 'REVIEW  program Microsoft Edge') 'facts that carry neither are not taken for a clean box'
    # The active store still lists a rule an installer put in the local store
    # after the firewall was told to ignore local rules (8 Nov). Such a rule
    # opens nothing, so it is not a door, and it does not hold a required one
    # open either.
    $craw2 = Get-Content -LiteralPath $collector -Raw
    T ($craw2 -match 'store = \[string\]\$fw\.PolicyStoreSourceType' -and $craw2 -match 'profiles = \[string\]\$fw\.Profile') 'the collector says which store each rule came from and which profiles it covers'
    $mdns = @{ name = '{AAAA0000-1111-2222-3333-444455556666}'; displayName = 'Microsoft Edge (mDNS-In)'; protocol = 'UDP'; ports = @('5353'); remote = @('Any'); store = 'Local'; profiles = 'Any' }
    $g = Facts; $g.inboundRules += $mdns
    $x = Run $g ''
    T ($x.Code -eq 0 -and $x.Out -notmatch 'REVIEW  firewall Microsoft Edge') 'a local rule an installer added is not to review while every profile ignores local rules'
    T ($x.Report -match '\| firewall \| Microsoft Edge \(mDNS-In\) \|[^\n]*\| ignored: a local rule, UDP 5353 from Any \| ok \|') 'the report names it as ignored'
    $g = Facts; $g.inboundRules += $mdns; $g.firewallProfiles[2] = @{ name = 'Public'; allowLocalRules = 'NotConfigured' }
    $x = Run $g ''
    T ($x.Out -match 'REVIEW  firewall Microsoft Edge \(mDNS-In\): expected not listed in the record, found on, UDP 5353 from Any') 'it is still caught where a profile it covers takes local rules'
    $g = Facts; $g.inboundRules += ($mdns.Clone()); $g.inboundRules[-1].profiles = 'Public'; $g.firewallProfiles[0] = @{ name = 'Domain'; allowLocalRules = 'NotConfigured' }
    $x = Run $g ''
    T ($x.Out -notmatch 'REVIEW  firewall Microsoft Edge') 'a local rule for the Public profile alone is ignored when Public ignores local rules'
    $g = Facts; ($g.inboundRules | Where-Object { $_.displayName -eq 'Thornswood game (UDP)' }) | ForEach-Object { $_.store = 'Local'; $_.profiles = 'Any' }
    $x = Run $g ''
    T ($x.Code -eq 1 -and $x.Out -match 'REVIEW  firewall Thornswood game \(UDP\): expected on \(required\), found off, or not on the box') 'a required rule held only in the ignored local store is not taken as on'
    $g = Facts; $g.inboundRules += @{ name = 'x'; displayName = 'Microsoft Edge (mDNS-In)'; protocol = 'UDP'; ports = @('5353'); remote = @('Any') }
    $x = Run $g ''
    T ($x.Out -match 'REVIEW  firewall Microsoft Edge \(mDNS-In\)') 'a rule from facts that do not say its store is judged as before'

    $rec2 = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw
    T ($rec2 -notmatch '(?i)password\s*[=:]|BEGIN ') 'records\prod-parity.json holds no secret'

    # ---- #6581 a voice folder is held to the commit it was deployed from ----
    # The gate runs the check from a checkout of main, and live voice goes in
    # only with main's Deployment, so main is ahead of it whenever voice
    # changed since: build-1.3.107 reached dev at 1:54 AM UTC on 19 Nov with
    # voice-server.js changed on main 31 minutes before (6a1a686f), and the
    # check said live voice differs though it ran what was deployed. A copy
    # of the check in a repository of its own, with two commits: the one
    # deployed, and one after it that changes voice-server.js.
    $dr = Join-Path $scratch 'deployed-repo'
    foreach ($rel in 'scripts/vps/Check-ProdParity.ps1', 'scripts/vps/Get-ProdFacts.ps1', 'records/prod-parity.json', 'records/turn/relay-policy.json', 'scripts/deploy/Caddyfile', 'scripts/deploy/Caddyfile.signal', 'site/server.js', 'voice/voice-server.js') {
        $to = Join-Path $dr $rel; New-Item -ItemType Directory -Path (Split-Path -Parent $to) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $repo $rel) -Destination $to
    }
    Copy-Item -LiteralPath (Join-Path $repo 'site/lib') -Destination (Join-Path $dr 'site/lib') -Recurse
    function G { & git -C $dr -c user.name=test -c user.email=test@invalid -c core.autocrlf=false @args 2>&1 | Out-String }
    $null = G init -q; $null = G add -A; $null = G commit -q -m deployed
    $deployedAt = (G rev-parse HEAD).Trim()
    $vPath = Join-Path $dr 'voice/voice-server.js'
    $deployedBytes = [IO.File]::ReadAllBytes($vPath)
    $deployedSha = -join ($sha.ComputeHash($deployedBytes) | ForEach-Object { $_.ToString('x2') })
    # The change on main ends one line in CR LF and the next in LF alone, so
    # the file at main's commit has mixed endings on every machine, as it had
    # on the Windows runners, whose checkout is CR LF (core.autocrlf): a
    # folder running exactly those bytes is still the same file.
    [IO.File]::AppendAllText($vPath, "// changed on main after the deploy`r`n// and a line that ends in LF alone`n")
    # And the site after its own deploy (#7564): one module changed, one
    # added and one taken out, and server.js changed.
    [IO.File]::AppendAllText((Join-Path $dr 'site/server.js'), "// changed on main after the deploy`n")
    [IO.File]::AppendAllText((Join-Path $dr 'site/lib/serve.js'), "// changed on main after the deploy`n")
    [IO.File]::WriteAllText((Join-Path $dr 'site/lib/added-on-main.js'), "// new on main`n")
    Remove-Item -LiteralPath (Join-Path $dr 'site/lib/news.js')
    $null = G add -A; $null = G commit -q -m 'voice and the site changed on main'
    $mainAt = (G rev-parse HEAD).Trim()
    T ($deployedAt -match '^[0-9a-f]{40}$' -and $mainAt -match '^[0-9a-f]{40}$' -and $deployedAt -ne $mainAt) 'the stand-in repository has the deployed commit and a later one'
    $dcheck = Join-Path $dr 'scripts\vps\Check-ProdParity.ps1'
    function DFacts($commit) {
        $v = Facts
        $v.deployed.'C:\Thornswood-Docs' = @{ name = 'build-1.3.107'; commit = $deployedAt }
        $v.files.'C:\Thornswood-Voice\voice-server.js' = $deployedSha
        $v.deployed.'C:\Thornswood-Voice' = @{ name = 'build-1.3.107'; commit = $commit }
        $v.deployed.'C:\Thornswood-Voice-Dev' = @{ name = 'build-1.3.107'; commit = $mainAt }
        $v.files.'C:\Thornswood-Voice-Dev\voice-server.js' = -join ($sha.ComputeHash([IO.File]::ReadAllBytes($vPath)) | ForEach-Object { $_.ToString('x2') })
        $v
    }
    $x = Run (DFacts $deployedAt) '' $dcheck
    T ($x.Out -notmatch 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js' -and
       $x.Report -match ('\| file \| C:\\Thornswood-Voice\\voice-server\.js \| same as voice/voice-server\.js at ' + $deployedAt.Substring(0, 12) + ', the commit it was deployed from \| same \| ok \|')) 'live voice that runs what was deployed is ok while main has moved on (#6581)'
    T ($x.Out -notmatch 'REVIEW  file C:\\Thornswood-Voice-Dev\\voice-server\.js') 'and dev voice deployed from main''s commit, its line endings mixed, is ok too'
    $x = Run (DFacts $mainAt) '' $dcheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected same as voice/voice-server\.js at [0-9a-f]{12}, the commit it was deployed from, found differs from what was deployed') 'a voice file that is not what its deploy record says is still caught'
    $nr = DFacts $deployedAt; $nr.deployed.Remove('C:\Thornswood-Voice')
    $x = Run $nr '' $dcheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected [^\n]*, found no deploy record in C:\\Thornswood-Voice names a commit') 'a voice folder with no deploy record is caught, not taken as the checkout'
    $x = Run (DFacts ('a' * 40)) '' $dcheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected [^\n]*, found could not fetch aaaaaaaa from origin') 'a deployed commit that cannot be had is said so, with git''s reason'

    # The gate's checkout is a depth 1 clone of main's tip
    # (GateBroker.ps1, Update-Checkout), so the deployed commit is not in it
    # once main has moved on. The check fetches that one commit from origin
    # by its id; before it did, this row read "this checkout does not have
    # voice/voice-server.js at ..." and stayed on the review list.
    $shallow = Join-Path $scratch 'gate-checkout'
    $null = & git -c core.autocrlf=false clone -q --depth 1 --no-tags ('file:///' + ($dr -replace '\\', '/').TrimStart('/')) $shallow 2>&1
    $isShallow = (& git -C $shallow rev-parse --is-shallow-repository 2>$null | Out-String).Trim()
    $null = & git -C $shallow cat-file -e ($deployedAt + '^{commit}') 2>&1; $hasDeployed = ($LASTEXITCODE -eq 0)
    T ($isShallow -eq 'true' -and -not $hasDeployed) 'the stand-in gate checkout is depth 1 and lacks the deployed commit, as the gate''s does'
    $scheck = Join-Path $shallow 'scripts\vps\Check-ProdParity.ps1'
    $x = Run (DFacts $deployedAt) '' $scheck
    T ($x.Out -notmatch 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js' -and
       $x.Report -match ('\| file \| C:\\Thornswood-Voice\\voice-server\.js \| same as voice/voice-server\.js at ' + $deployedAt.Substring(0, 12) + ', the commit it was deployed from \| same \| ok \|')) 'from a depth 1 checkout, live voice that runs what was deployed is ok while main has moved on'
    T ($x.Out -notmatch 'REVIEW  file C:\\Thornswood-Voice-Dev\\voice-server\.js') 'and dev voice deployed from main''s tip is ok there too'
    $x = Run (DFacts $mainAt) '' $scheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected [^\n]*, found differs from what was deployed') 'from a depth 1 checkout, a voice file that is not what was deployed is still caught'
    $x = Run (DFacts ('b' * 40)) '' $scheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected [^\n]*, found could not fetch bbbbbbbb from origin') 'from a depth 1 checkout, a commit origin does not have is said so'
    $old = Facts; $old.Remove('deployed'); $old.files.'C:\Thornswood-Voice\voice-server.js' = $deployedSha
    $x = Run $old '' $dcheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Voice\\voice-server\.js: expected [^\n]*, found no deploy record') 'facts from before the collector sent deploy records are not taken for a match'

    # ---- #7564 the site is held to the commit it was deployed from too -----
    # On 22 Dec 2026 the site was on build-1.3.263 and the check listed 12 of
    # its files, the same 12 main had changed since that build's commit.
    foreach ($where in @(@('a full checkout', $dcheck), @('a depth 1 checkout', $scheck))) {
        $x = Run (DFacts $deployedAt) '' $where[1]
        T ($x.Report -and $x.Out -notmatch 'REVIEW  file C:\\Thornswood-Docs') ('from ' + $where[0] + ', a site that runs what was deployed is ok while main changed, added and removed modules')
        T ($x.Report -match ('\| file \| C:\\Thornswood-Docs\\lib\\serve\.js \| same as site/lib/serve\.js at ' + $deployedAt.Substring(0, 12) + ', the commit it was deployed from \| same \| ok \|')) '  and the report names the commit a module is held to'
        $s = DFacts $deployedAt; $s.deployed.'C:\Thornswood-Docs' = @{ name = 'build-1.3.108'; commit = $mainAt }
        $x = Run $s '' $where[1]
        T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\server\.js: expected [^\n]*, found differs from what was deployed') '  server.js that is not what its record says is caught'
        T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\serve\.js: expected [^\n]*, found differs from what was deployed') '  so is a module that differs'
        T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\added-on-main\.js: expected [^\n]*, found missing on the box') '  one the deployed commit has and the box does not'
        T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib\\news\.js: expected [^\n]*, found on the box, not in the repository') '  and one the box has and the deployed commit does not'
    }
    $s = DFacts $deployedAt; $s.deployed.Remove('C:\Thornswood-Docs')
    $x = Run $s '' $dcheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\server\.js: expected [^\n]*, found no deploy record in C:\\Thornswood-Docs names a commit' -and
       $x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib: expected [^\n]*, found no deploy record in C:\\Thornswood-Docs names a commit') 'a site with no deploy record is caught, not taken as the checkout'
    $s = DFacts $deployedAt; $s.deployed.'C:\Thornswood-Docs' = @{ name = 'x'; commit = ('c' * 40) }
    $x = Run $s '' $scheck
    T ($x.Out -match 'REVIEW  file C:\\Thornswood-Docs\\lib: expected [^\n]*, found could not fetch cccccccc from origin') 'a site commit that cannot be had is said once for its modules, with the reason'
    T ($craw -match "foreach \(\`$d in 'C:\\Thornswood-Docs', 'C:\\Thornswood-Voice', 'C:\\Thornswood-Voice-Dev'\)") 'the collector reads the site''s deploy record as well as each voice folder''s'
    $rj7564 = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json
    T (@($rj7564.files | Where-Object { $_.live -like 'C:\Thornswood-Docs\*' -and $_.at -eq 'deployed' -and $_.why }).Count -eq 2) 'records\prod-parity.json holds server.js and the modules to the commit the site was deployed from, with the reason'

    # The collector sends only the Release name and a full commit from a record.
    $rf = Join-Path $scratch 'thornswood-deploy.json'
    [IO.File]::WriteAllText($rf, ('{ "name": "build-1.3.107", "commit": "' + $deployedAt + '", "from": "someone@box", "root": "C:/Thornswood-Voice" }'))
    $df = Get-DeployedFrom $rf | ConvertTo-Json -Compress
    T ($df -eq ('{"name":"build-1.3.107","commit":"' + $deployedAt + '"}')) ('the collector reads the Release and commit off a deploy record, and nothing else (' + $df + ')')
    [IO.File]::WriteAllText($rf, '{ "name": "x", "commit": "not-a-commit" }')
    T ((Get-DeployedFrom $rf).commit -eq '' -and (Get-DeployedFrom (Join-Path $scratch 'none.json')).commit -eq '') 'a record with no full commit, or none at all, gives no commit'
    $rj6581 = Get-Content (Join-Path $repo 'records\prod-parity.json') -Raw | ConvertFrom-Json
    T (@($rj6581.files | Where-Object { $_.live -like 'C:\Thornswood-Voice*\voice-server.js' -and $_.at -eq 'deployed' -and $_.why }).Count -eq 2) 'records\prod-parity.json holds both voice folders to the commit they were deployed from, with the reason'
} finally { Remove-Item -LiteralPath $scratch -Recurse -Force -EA SilentlyContinue }

Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
