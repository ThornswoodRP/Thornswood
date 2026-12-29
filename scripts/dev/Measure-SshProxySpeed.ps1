<#
.SYNOPSIS
  Times copies by Windows' own scp straight to a throwaway sshd, through a bare ProxyCommand pipe, and through the box bridge's connect.js and bridge.js, all on loopback, to say where a slow copy to the box loses its speed (#2932).

.DESCRIPTION
      pwsh -NoProfile -File .\scripts\dev\Measure-SshProxySpeed.ps1

  Run it by hand, on the Windows machine whose copies are slow. It is a
  measurement, not a check: no harness runs it, the gate and the nightly
  included. It was tests\test-2932-ssh-proxy-speed.ps1 until #4284, when the
  nightly ran it every night as if it were a harness, for a question #2932
  had settled. test-2932-bridge-throughput.js in scripts\tests, which holds
  the bridge's own code to a floor, is still a harness.

  Issue #2932. On 21 Oct 2026 One copied 50 MB to the box by scp through the
  bridge at 1.76 MB/s, while One's own line carried the same 50 MB over HTTPS
  at 11.1 MB/s, a cloud thread's scp through the same bridge ran at 12.5 MB/s,
  and the bridge's code alone runs at 250 MB/s on the box
  (test-2932-bridge-throughput.js). So the slow part is on One, between
  Windows' ssh client and connect.js, its ProxyCommand.

  This measures that here, on Windows, with Windows' own ssh and scp and a
  throwaway sshd on loopback that takes this account's throwaway key, so
  nothing leaves the machine and no real key is used. The same 32 MB file is
  copied up and down three ways:
    1. straight to the sshd's port, with no ProxyCommand;
    2. through a ProxyCommand that only joins standard input and output to
       the sshd's port (relay.js, written here), so what it adds is the pipe
       between ssh and its ProxyCommand and nothing of the bridge;
    3. through connect.js and bridge.js, the way One reaches the box.
  Then an 8 MB file the same ways across a link that holds every piece 20 ms
  each way (lag.js, written here), with scp's sftp and its old protocol
  (-O), since One reaches the box across the internet and not on loopback.
  It prints each rate, and a FAIL line for a copy that does not arrive whole.

  No port it uses is taken from the system and let go first (#1703, #9106):
  the bridge and lag.js listen on port 0 and say the port they got, and
  sshd, which takes no port 0, is given one this harness holds bound for it
  (both sides set SO_REUSEADDR, so sshd shares the number, and nothing that
  asks the system for a port is handed one still bound), and is used only
  once it says it listens there.

  Windows only: it says NOT RUN elsewhere. It puts the throwaway files
  in the repository's temp folder. It removes its folder and stops sshd
  and every other process it starts at the end.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')
if (-not $OnWindows) { Write-Host 'NOT RUN  this measures Windows'' own ssh client and its ProxyCommand pipe, which only Windows has'; exit 0 }

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$sshDir = Get-WindowsPath 'System32\OpenSSH'
$ssh = Join-Path $sshDir 'ssh.exe'; $scp = Join-Path $sshDir 'scp.exe'; $sshd = Join-Path $sshDir 'sshd.exe'; $keygen = Join-Path $sshDir 'ssh-keygen.exe'
$node = (Get-Command node -ErrorAction Stop).Source
Write-Host ("ssh: " + (& $ssh -V 2>&1) + "; node " + (& $node -v) + "; " + [Environment]::OSVersion.VersionString + "; " + $env:USERNAME)

# The first match of $pattern in the file a process writes, waiting up to
# 10 s for it; '' when it never says it.
function Wait-Said([string]$file, [string]$pattern) {
    $stop = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $stop) {
        $t = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
        if ($t -and $t -match $pattern) { return $Matches }
        Start-Sleep -Milliseconds 100
    }
    return $null
}
$tmp = & (Join-Path $Repo 'scripts/release/Get-ScratchDir.ps1') ('ts-2932-ssh-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $tmp
$script:procs = @()
$hold = $null
try {
    & $keygen -q -t ed25519 -N '' -f (Join-Path $tmp 'host') | Out-Null
    & $keygen -q -t ed25519 -N '' -f (Join-Path $tmp 'user') | Out-Null
    Copy-Item (Join-Path $tmp 'user.pub') (Join-Path $tmp 'authorized_keys')
    # Use the host key generated here for all three routes, including the
    # proxy runs whose target name and port differ from the direct run.
    $hostKey = Get-Content -LiteralPath (Join-Path $tmp 'host.pub') -Raw
    ('throwaway ' + $hostKey.Trim()) | Set-Content -LiteralPath (Join-Path $tmp 'known_hosts') -Encoding ascii
    # A port for sshd, held bound (not listening) to the end, so the system
    # hands it to nothing else; sshd binds it beside this with SO_REUSEADDR.
    # This socket sets SO_REUSEADDR too: Windows lets a second socket share a
    # port only when the first one also allows it (sshd was refused with
    # Permission denied without it).
    $hold = [Net.Sockets.Socket]::new([Net.Sockets.AddressFamily]::InterNetwork, [Net.Sockets.SocketType]::Stream, [Net.Sockets.ProtocolType]::Tcp)
    $hold.ExclusiveAddressUse = $false
    $hold.SetSocketOption([Net.Sockets.SocketOptionLevel]::Socket, [Net.Sockets.SocketOptionName]::ReuseAddress, $true)
    $hold.Bind([Net.IPEndPoint]::new([Net.IPAddress]::Loopback, 0))
    $port = ([Net.IPEndPoint]$hold.LocalEndPoint).Port
    $fwd = $tmp.Replace('\', '/')
    @(
        "Port $port", 'ListenAddress 127.0.0.1', "HostKey $fwd/host", "AuthorizedKeysFile $fwd/authorized_keys",
        "PidFile $fwd/sshd.pid", 'StrictModes no', 'PasswordAuthentication no', "Subsystem sftp $($sshDir.Replace('\', '/'))/sftp-server.exe",
        'LogLevel INFO'
    ) | Set-Content -LiteralPath (Join-Path $tmp 'sshd_config') -Encoding ascii
    $so = Join-Path $tmp 'sshd.out'
    $script:procs += Start-Process -FilePath $sshd -ArgumentList @('-D', '-e', '-f', "`"$tmp\sshd_config`"") -PassThru -WindowStyle Hidden -RedirectStandardError $so
    # Its own line, so what answers on the port is this sshd.
    $up = $null -ne (Wait-Said $so ('Server listening on 127\.0\.0\.1 port ' + $port + '\b'))
    Yes "a throwaway sshd listens on 127.0.0.1:$port as this account" $up
    if (-not $up) { Write-Host ('      sshd said: ' + ((Get-Content -LiteralPath $so -Raw -ErrorAction SilentlyContinue) -replace '\s+', ' ')); throw 'no sshd' }

    # The ProxyCommand that adds nothing but the pipe.
    $relay = Join-Path $tmp 'relay.js'
    [IO.File]::WriteAllText($relay, "const s=require('net').connect(Number(process.argv[2]),'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('close',()=>process.stdin.destroy());")
    # The bridge, on loopback, joined to the throwaway sshd.
    $tokens = Join-Path $tmp 'tokens'; $null = New-Item -ItemType Directory -Path $tokens
    $token = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $sha = [Security.Cryptography.SHA256]::Create()
    [IO.File]::WriteAllText((Join-Path $tokens 'speed'), (-join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($token)) | ForEach-Object { $_.ToString('x2') })))
    # On port 0, and the port it says it got.
    $env:THORNSWOOD_BRIDGE_PORT = '0'; $env:THORNSWOOD_BRIDGE_TOKENS = $tokens; $env:THORNSWOOD_BRIDGE_TARGET = "127.0.0.1:$port"
    $bout = Join-Path $tmp 'bridge.out'
    $script:procs += Start-Process -FilePath $node -ArgumentList @("`"$Repo\scripts\vps\bridge\bridge.js`"") -PassThru -WindowStyle Hidden -RedirectStandardOutput $bout
    $said = Wait-Said $bout 'box bridge listening on 127\.0\.0\.1:(\d+),'
    Yes 'bridge.js listens on a port the system picked for it' ($null -ne $said)
    if ($null -eq $said) { throw ('bridge.js never said its port: ' + (Get-Content -LiteralPath $bout -Raw -ErrorAction SilentlyContinue)) }
    $bport = [int]$said[1]
    $env:THORNSWOOD_BOX_TOKEN = $token
    Remove-Item Env:\HTTPS_PROXY -ErrorAction SilentlyContinue; Remove-Item Env:\https_proxy -ErrorAction SilentlyContinue

    # A link with a round trip, as the internet has: lag.js listens on port 0,
    # says the port it got, and joins each connection to another port, holding every piece LAG ms
    # each way, in order, with no limit on how much is in flight.
    $lag = Join-Path $tmp 'lag.js'
    [IO.File]::WriteAllText($lag, @'
const net=require('net');const [to,ms]=[Number(process.argv[2]),Number(process.argv[3])];
const srv=net.createServer((a)=>{const b=net.connect(to,'127.0.0.1');a.setNoDelay(true);b.setNoDelay(true);
for(const [x,y] of [[a,b],[b,a]]){x.on('data',(d)=>setTimeout(()=>y.write(d),ms));x.on('end',()=>setTimeout(()=>y.end(),ms));x.on('error',()=>y.destroy());}
}).listen(0,'127.0.0.1',()=>console.log('lag listening on 127.0.0.1:'+srv.address().port));
'@)
    function Start-Lag([int]$to, [int]$ms) {
        $out = Join-Path $tmp "lag-$to.out"
        $script:procs += Start-Process -FilePath $node -ArgumentList @("`"$lag`"", "$to", "$ms") -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError (Join-Path $tmp "lag-$to.err")
        $said = Wait-Said $out 'lag listening on 127\.0\.0\.1:(\d+)'
        if ($null -ne $said) { return [int]$said[1] }
        throw ('lag.js never said its port: ' + (Get-Content -LiteralPath (Join-Path $tmp "lag-$to.err") -Raw -ErrorAction SilentlyContinue))
    }
    $lagMs = 20
    $lagSshd = Start-Lag $port $lagMs
    $lagBridge = Start-Lag $bport $lagMs
    Write-Host "  a link with $lagMs ms each way: sshd behind 127.0.0.1:$lagSshd, the bridge behind 127.0.0.1:$lagBridge"

    $file = Join-Path $tmp 'r.bin'
    $b = New-Object byte[] (32MB); (New-Object Random 2932).NextBytes($b); [IO.File]::WriteAllBytes($file, $b)
    $want = (Get-FileHash -LiteralPath $file).Hash
    $small = Join-Path $tmp 's.bin'
    $s8 = New-Object byte[] (8MB); [Array]::Copy($b, $s8, $s8.Length); [IO.File]::WriteAllBytes($small, $s8)
    $wantSmall = (Get-FileHash -LiteralPath $small).Hash
    $common = @('-F', 'NUL', '-o', 'BatchMode=yes', '-o', "IdentityFile=$tmp\user", '-o', 'IdentitiesOnly=yes',
                '-o', "UserKnownHostsFile=$tmp\known_hosts", '-o', 'StrictHostKeyChecking=yes', '-o', 'LogLevel=ERROR',
                '-o', 'HostKeyAlias=throwaway')
    $connect = "$Repo\scripts\vps\bridge\connect.js"
    $ways = @(
        @{ Name = 'straight to the port';                        Args = @('-P', "$port");                                             Big = $true }
        @{ Name = 'through a plain pipe relay';                  Args = @('-o', "ProxyCommand=`"$node`" `"$relay`" $port");          Big = $true }
        @{ Name = 'through connect.js and bridge.js';            Args = @('-o', "ProxyCommand=`"$node`" `"$connect`"");              Big = $true }
        @{ Name = "$lagMs ms each way, straight";                  Args = @('-P', "$lagSshd");                                          Big = $false }
        @{ Name = "$lagMs ms each way, straight, scp -O";          Args = @('-O', '-P', "$lagSshd");                                    Big = $false }
        @{ Name = "$lagMs ms each way, plain pipe relay";          Args = @('-o', "ProxyCommand=`"$node`" `"$relay`" $lagSshd");       Big = $false }
        @{ Name = "$lagMs ms each way, connect.js and bridge.js";  Args = @('-o', "ProxyCommand=`"$node`" `"$connect`""); Url = "ws://127.0.0.1:$lagBridge/box/"; Big = $false }
        @{ Name = "$lagMs ms each way, connect.js and bridge.js, scp -O"; Args = @('-O', '-o', "ProxyCommand=`"$node`" `"$connect`""); Url = "ws://127.0.0.1:$lagBridge/box/"; Big = $false }
    )
    $n = 0
    foreach ($w in $ways) {
        $n++
        $env:THORNSWOOD_BOX_URL = $(if ($w.Url) { $w.Url } else { "ws://127.0.0.1:$bport/box/" })
        $src = $(if ($w.Big) { $file } else { $small }); $h = $(if ($w.Big) { $want } else { $wantSmall }); $MB = $(if ($w.Big) { 32 } else { 8 })
        $a = $common + $w.Args
        $dst = "$tmp\up-$n.bin"
        $sw = [Diagnostics.Stopwatch]::StartNew()
        & $scp @a -q $src ("$env:USERNAME@127.0.0.1:" + $dst.Replace('\', '/')) 2>&1 | ForEach-Object { Write-Host "      $_" }
        $upMs = $sw.ElapsedMilliseconds; $upOk = ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $dst) -and (Get-FileHash -LiteralPath $dst).Hash -eq $h)
        $back = "$tmp\down-$n.bin"
        $sw = [Diagnostics.Stopwatch]::StartNew()
        & $scp @a -q ("$env:USERNAME@127.0.0.1:" + $src.Replace('\', '/')) $back 2>&1 | ForEach-Object { Write-Host "      $_" }
        $dnMs = $sw.ElapsedMilliseconds; $dnOk = ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $back) -and (Get-FileHash -LiteralPath $back).Hash -eq $h)
        Write-Host ("  {0}: {1} MB up {2} ms, {3:N1} MB/s; down {4} ms, {5:N1} MB/s" -f $w.Name, $MB, $upMs, ($MB * 1000 / [Math]::Max(1, $upMs)), $dnMs, ($MB * 1000 / [Math]::Max(1, $dnMs)))
        Yes "$($w.Name): the copy up arrived whole" $upOk
        Yes "$($w.Name): the copy down arrived whole" $dnOk
        Remove-Item -LiteralPath $dst, $back -Force -ErrorAction SilentlyContinue
    }
} finally {
    if ($hold) { $hold.Dispose() }
    foreach ($p in $script:procs) { try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { Write-Host "      could not stop $($p.Id): $($_.Exception.Message)" } }
    Start-Sleep -Milliseconds 300
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
