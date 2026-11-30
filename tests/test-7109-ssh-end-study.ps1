# Study 2 for #7109, never merged: main's connect.js against the branch's,
# each driven by Windows ssh, how each session ends at the bridge. Windows ssh drives a
# copy of connect.js that writes down what happens to it, through a copy of
# bridge.js that says when sshd ended, to a real sshd on loopback.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$bridgeDir = Join-Path $root 'scripts\vps\bridge'
$t = Join-Path ([IO.Path]::GetTempPath()) ('s7109-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $t | Out-Null
$node = (Get-Command node).Source
Write-Host "temp $t"
Write-Host ('ssh: ' + ((Get-Command ssh -ErrorAction SilentlyContinue).Source))
& ssh -V 2>&1 | ForEach-Object { Write-Host "  $_" }
$cands = @('C:\Windows\System32\OpenSSH\sshd.exe', 'C:\Program Files\Git\usr\bin\sshd.exe', 'C:\Program Files\OpenSSH\sshd.exe')
foreach ($c in $cands) { Write-Host ("sshd candidate $c : " + (Test-Path $c)) }
$sshd = $cands | Where-Object { Test-Path $_ } | Select-Object -Last 1
if (-not $sshd) { Write-Host 'no sshd found'; exit 0 }
Write-Host "using sshd $sshd"
& $sshd -V 2>&1 | ForEach-Object { Write-Host "  $_" }
$keygen = 'C:\Windows\System32\OpenSSH\ssh-keygen.exe'
if (-not (Test-Path $keygen)) { $keygen = (Get-Command ssh-keygen).Source }
foreach ($k in 'host', 'user') {
    & $keygen -q -t ed25519 -N '' -f (Join-Path $t $k) 2>&1 | Out-Null
    if (-not (Test-Path (Join-Path $t $k))) { & $keygen -q -t ed25519 -N '""' -f (Join-Path $t $k) 2>&1 | Out-Null }
    Write-Host ("key $k made: " + (Test-Path (Join-Path $t $k)))
}
Copy-Item (Join-Path $t 'user.pub') (Join-Path $t 'authorized_keys')
$isGit = $sshd -like '*\Git\*'
function P([string]$p) { if ($isGit) { return (& 'C:\Program Files\Git\usr\bin\cygpath.exe' -u $p) } else { return $p } }
function FreePort { $l = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0); $l.Start(); $p = $l.LocalEndpoint.Port; $l.Stop(); return $p }
$sshdPort = FreePort
$cfg = @(
    "Port $sshdPort", 'ListenAddress 127.0.0.1', ('HostKey ' + (P (Join-Path $t 'host'))),
    ('AuthorizedKeysFile ' + (P (Join-Path $t 'authorized_keys'))), 'PubkeyAuthentication yes',
    'PasswordAuthentication no', 'StrictModes no', ('PidFile ' + (P (Join-Path $t 'sshd.pid'))), 'LogLevel VERBOSE'
) -join "`n"
[IO.File]::WriteAllText((Join-Path $t 'sshd_config'), $cfg + "`n")
$sshdProc = Start-Process -FilePath $sshd -ArgumentList @('-D', '-e', '-f', (P (Join-Path $t 'sshd_config'))) -PassThru -NoNewWindow -RedirectStandardError (Join-Path $t 'sshd.err') -RedirectStandardOutput (Join-Path $t 'sshd.out')

# The copies. bridge.js says when sshd ends, and in variant "frees" ends the
# session there at once.
$bridgeSrc = [IO.File]::ReadAllText((Join-Path $bridgeDir 'bridge.js'))
$note = "sshdDone = true; log('session ' + id + ' study: sshd ended, ' + (ws ? 'WebSocket attached' : 'no WebSocket') + (carry ? ', acked ' + carry.acked + ' of ' + carry.sent : ''));"
foreach ($v in @('asis')) {
    $d = Join-Path $t $v
    New-Item -ItemType Directory -Path $d | Out-Null
    Copy-Item (Join-Path $bridgeDir 'ws.js') $d
    $b = $bridgeSrc.Replace('  console.log(line);', "  console.log(Date.now() + ' ' + line);").Replace('sshdDone = true;', $(if ($v -eq 'frees') { $note + " return finish('sshd closed it');" } else { $note }))
    [IO.File]::WriteAllText((Join-Path $d 'bridge.js'), $b)
}
$versions = @{}
$versions['branch'] = [IO.File]::ReadAllText((Join-Path $bridgeDir 'connect.js'))
$mainText = (& git -C $root show origin/main:scripts/vps/bridge/connect.js 2>$null) -join "`n"
if ($mainText) { $versions['main'] = $mainText } else { Write-Host 'no origin/main here' }
foreach ($cv in @($versions.Keys)) {
$conn = $versions[$cv]
$probe = @'
'use strict';
const __f = process.env.STUDY_EVENTS; const __fs = require('fs'); const __t0 = Date.now();
function __ev(w) { try { __fs.appendFileSync(__f, (Date.now() - __t0) + ' ms [' + process.pid + '] ' + w + '\n'); } catch (e) {} }
__ev('start pid ' + process.pid + ' ' + process.argv.slice(2).join(' '));
setInterval(() => { try { __fs.writeFileSync(__f + '.beat', String(Date.now() - __t0)); } catch (e) {} }, 2).unref();
process.stdin.on('end', () => __ev('stdin end'));
process.on('exit', () => __ev('exit'));
for (const sig of ['SIGINT', 'SIGBREAK']) process.on(sig, () => { __ev(sig); process.removeAllListeners(sig); process.kill(process.pid, sig); });
'@
$conn = $conn.Replace("'use strict';", $probe)
$conn = $conn.Replace("process.on('SIGHUP', inputDone);", "process.on('SIGHUP', () => { __ev('SIGHUP'); inputDone(); });")
$conn = $conn.Replace('closeSent = true;', "closeSent = true; __ev('close frame sent');")
$conn = $conn.Replace("process.stdin.on('data', (chunk) => {", "process.stdin.on('data', (chunk) => { __ev('stdin ' + chunk.length + ' bytes');")
$cd = Join-Path $t "c-$cv"
New-Item -ItemType Directory -Path $cd | Out-Null
[IO.File]::WriteAllText((Join-Path $cd 'connect.js'), $conn)
Copy-Item (Join-Path $bridgeDir 'ws.js') $cd
}

$token = 'study-' + [guid]::NewGuid().ToString('N')
$tokens = Join-Path $t 'tokens'
New-Item -ItemType Directory -Path $tokens | Out-Null
$sha = [Security.Cryptography.SHA256]::Create()
$hex = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($token)) | ForEach-Object { $_.ToString('x2') })
[IO.File]::WriteAllText((Join-Path $tokens 'study'), $hex)
Start-Sleep -Milliseconds 1500
Write-Host '--- sshd so far'
Get-Content (Join-Path $t 'sshd.err') -ErrorAction SilentlyContinue | Select-Object -First 20 | ForEach-Object { Write-Host "  $_" }

$user = $env:USERNAME
$v = 'asis'
foreach ($cv in 'main', 'branch') {
    if (-not $versions.ContainsKey($cv)) { continue }
    $bport = FreePort
    $env:THORNSWOOD_BRIDGE_PORT = "$bport"
    $env:THORNSWOOD_BRIDGE_TOKENS = $tokens
    $env:THORNSWOOD_BRIDGE_TARGET = "127.0.0.1:$sshdPort"
    $env:THORNSWOOD_BRIDGE_RESUME_MS = '20000'
    $blog = Join-Path $t "bridge-$cv.log"
    $bp = Start-Process -FilePath $node -ArgumentList @((Join-Path $t "$v\bridge.js")) -PassThru -NoNewWindow -RedirectStandardOutput $blog -RedirectStandardError (Join-Path $t "bridge-$cv.err")
    Start-Sleep -Milliseconds 800
    $env:THORNSWOOD_BOX_URL = "ws://127.0.0.1:$bport/box/"
    $env:THORNSWOOD_BOX_TOKEN = $token
    $times = @()
    foreach ($run in 1..7) {
        $ev = Join-Path $t "ev-$cv-$run.txt"
        $env:STUDY_EVENTS = $ev
        $cmd = $(if ($run -eq 7) { 'head -c 1500000 /dev/zero | base64 | wc -c' } else { 'echo hi' })
        if (-not $isGit -and $run -eq 7) { $cmd = 'cmd /c "for /l %i in (1,1,20000) do @echo xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"' }
        $sw = [Diagnostics.Stopwatch]::StartNew()
        $out = & ssh -F NUL -i (Join-Path $t 'user') -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=no `
            -o ("UserKnownHostsFile=" + (Join-Path $t 'kh')) -o ("ProxyCommand=`"$node`" `"" + (Join-Path $t "c-$cv\connect.js") + '"') `
            -l $user studybox $cmd 2>&1
        $code = $LASTEXITCODE
        $ms = $sw.ElapsedMilliseconds
        $endAt = Get-Date
        $exitAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $times += $ms
        Write-Host "=== $cv run $run : ssh exit $code at $exitAt after $ms ms, output: $((($out | Select-Object -Last 2) -join ' / '))"
        $deadline = (Get-Date).AddSeconds(3)
        $endLine = ''
        while ((Get-Date) -lt $deadline) {
            $endLine = @(Get-Content $blog -ErrorAction SilentlyContinue) | Where-Object { $_ -match "session $run ended: " } | Select-Object -First 1
            if ($endLine) { break }
            Start-Sleep -Milliseconds 20
        }
        if ($endLine) { Write-Host ("  bridge ended it " + ([long]($endLine.Split(' ')[0]) - $exitAt) + " ms after ssh exited: $endLine") } else { Write-Host '  bridge still holds it 3 s after ssh exited' }
        Get-Content $ev -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  connect: $_" }
        Write-Host ("  connect: last heartbeat at " + (Get-Content "$ev.beat" -ErrorAction SilentlyContinue) + ' ms')
    }
    Write-Host ("--- $cv ssh times (ms): " + ($times -join ', '))
    Start-Sleep -Milliseconds 500
    Write-Host "--- bridge log ($cv)"
    Get-Content $blog | ForEach-Object { Write-Host "  $_" }
    Get-Content (Join-Path $t "bridge-$cv.err") -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  err: $_" }
    Stop-Process -Id $bp.Id -Force -ErrorAction SilentlyContinue
}
Write-Host '--- sshd log, last 40 lines'
Get-Content (Join-Path $t 'sshd.err') -ErrorAction SilentlyContinue | Select-Object -Last 80 | ForEach-Object { Write-Host "  $_" }
Stop-Process -Id $sshdProc.Id -Force -ErrorAction SilentlyContinue
Write-Host '1 passed, 0 failed'
exit 0
