<#
  test-4136-bridge-copy-updated.ps1

      pwsh -NoProfile -File .\tests\test-4136-bridge-copy-updated.ps1

  #4136. A machine's copy of the bridge client (.ssh\thornswood-bridge, the
  connect.js .ssh\config's ProxyCommand names) was made only by the four
  setup scripts, so a change to scripts\vps\bridge reached a machine only
  when one of them was run there again. Now every ssh and scp a script runs
  goes through Invoke-ThornswoodNative, which first brings a copy this
  machine has up to the checkout's (Update-ThornswoodBridgeClient), and the
  copy is kept as one folder per version with a top connect.js and
  listen.js that load it, so a new version is one rename.

  The checkout here is a copy of Vps.ps1 and vps.json in a scratch folder,
  with a stand-in bridge folder whose connect.js prints which version it is
  and what ws.js says. The machine's copy is a scratch folder too
  (THORNSWOOD_BRIDGE_CLIENT). node runs each connect.js, as ssh's
  ProxyCommand does.

    A  a machine with the old copy (the three files at the top) and a
       checkout with another client: the first Invoke-ThornswoodNative
       brings it up, and the connect.js the ssh config names runs the
       checkout's, with its own ws.js;
    B  a change to the checkout's client: the next call brings that one;
       the version before keeps its folder, and listen.js loads the new one;
    C  a call with nothing changed rewrites nothing;
    D  the checkout taken away: the copy still runs;
    E  a machine with no copy (a runner, the box) is given none.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Host 'NOT RUN  node is not on PATH, and the bridge client is node'; Write-Host '0 passed, 0 failed, 1 skipped'; exit 0 }

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4136-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = $env:THORNSWOOD_BRIDGE_CLIENT
try {
    $vps = Join-Path $T 'checkout/scripts/vps'
    $bridge = Join-Path $vps 'bridge'
    New-Item -ItemType Directory -Force -Path $bridge | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/vps/Vps.ps1') -Destination $vps
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/vps/vps.json') -Destination $vps
    function Client([string]$v) {
        [IO.File]::WriteAllText((Join-Path $bridge 'connect.js'), "const w = require('./ws.js');`nconsole.log('connect $v, ' + w.said);`n")
        [IO.File]::WriteAllText((Join-Path $bridge 'ws.js'), "module.exports = { said: 'ws $v' };`n")
        [IO.File]::WriteAllText((Join-Path $bridge 'listen.js'), "const path = require('path');`nconsole.log('listen $v, ' + path.join(__dirname, 'connect.js'));`n")
    }
    function Run([string]$file) { return ((& $node.Source $file 2>&1) -join ' ').Trim() }
    $mine = Join-Path $T 'ssh/thornswood-bridge'
    $env:THORNSWOOD_BRIDGE_CLIENT = $mine
    $connect = Join-Path $mine 'connect.js'
    . (Join-Path $vps 'Vps.ps1')

    # ---- A ------------------------------------------------------------------
    # What a setup script left before: the three files at the top.
    New-Item -ItemType Directory -Force -Path $mine | Out-Null
    [IO.File]::WriteAllText($connect, "const w = require('./ws.js');`nconsole.log('connect old, ' + w.said);`n")
    [IO.File]::WriteAllText((Join-Path $mine 'ws.js'), "module.exports = { said: 'ws old' };`n")
    [IO.File]::WriteAllText((Join-Path $mine 'listen.js'), "console.log('listen old');`n")
    Yes ('A  the old copy runs the old client (' + (Run $connect) + ')') ((Run $connect) -eq 'connect old, ws old')
    Client 'one'
    $said = Invoke-ThornswoodNative { & $node.Source $connect }
    Yes ('   and the first ssh after the checkout''s changes runs the checkout''s (' + ($said -join ' ') + ')') (($said -join ' ') -eq 'connect one, ws one')
    $one = Get-ThornswoodBridgeClientVersion $bridge
    Yes ('   from its own folder (' + $one + '), with its three files') (@($ThornswoodBridgeClientFiles | Where-Object { Test-Path -LiteralPath (Join-Path (Join-Path $mine $one) $_) }).Count -eq 3)

    # ---- B ------------------------------------------------------------------
    Client 'two'
    $said = Invoke-ThornswoodNative { & $node.Source $connect }
    $two = Get-ThornswoodBridgeClientVersion $bridge
    Yes ('B  a change to the checkout''s client: the next ssh runs it (' + ($said -join ' ') + ')') (($said -join ' ') -eq 'connect two, ws two' -and $two -ne $one)
    Yes '   the version before keeps its folder' (Test-Path -LiteralPath (Join-Path (Join-Path $mine $one) 'connect.js'))
    $l = Run (Join-Path $mine 'listen.js')
    Yes ('   and listen.js loads the new one, beside its own connect.js (' + $l + ')') ($l -eq ('listen two, ' + (Join-Path (Join-Path $mine $two) 'connect.js')))
    $half = @(Get-ChildItem -LiteralPath $mine -Force | Where-Object { $_.Name -like '.*' -or $_.Name -match '\.js\.[0-9a-f]{32}$' })
    Yes ('   and nothing half made is left (' + (@($half | ForEach-Object { $_.Name }) -join ', ') + ')') ($half.Count -eq 0)

    # ---- C ------------------------------------------------------------------
    $before = (Get-Item -LiteralPath $connect).LastWriteTimeUtc
    $dirs = @(Get-ChildItem -LiteralPath $mine -Directory | ForEach-Object { $_.Name } | Sort-Object)
    Start-Sleep -Milliseconds 50
    $null = Invoke-ThornswoodNative { & $node.Source $connect }
    $after = @(Get-ChildItem -LiteralPath $mine -Directory | ForEach-Object { $_.Name } | Sort-Object)
    Yes 'C  a call with nothing changed rewrites nothing' ((Get-Item -LiteralPath $connect).LastWriteTimeUtc -eq $before -and ($after -join ',') -eq ($dirs -join ','))

    # ---- D ------------------------------------------------------------------
    Remove-Item -LiteralPath (Join-Path $T 'checkout') -Recurse -Force
    Yes ('D  with the checkout gone, the copy still runs (' + (Run $connect) + ')') ((Run $connect) -eq 'connect two, ws two')

    # ---- E ------------------------------------------------------------------
    New-Item -ItemType Directory -Force -Path $bridge | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/vps/Vps.ps1') -Destination $vps
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/vps/vps.json') -Destination $vps
    Client 'three'
    . (Join-Path $vps 'Vps.ps1')
    $none = Join-Path $T 'runner/.ssh/thornswood-bridge'
    $env:THORNSWOOD_BRIDGE_CLIENT = $none
    $null = Invoke-ThornswoodNative { & $node.Source --version }
    Yes 'E  a machine with no copy is given none' (-not (Test-Path -LiteralPath $none))
} finally {
    $env:THORNSWOOD_BRIDGE_CLIENT = $saved
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
