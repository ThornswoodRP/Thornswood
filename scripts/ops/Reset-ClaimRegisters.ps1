# One-time ownership reset for #7996. The gate fixes the server name.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('dev', 'main')] [string]$Server,
    [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$root = if ($Server -eq 'dev') { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' }
$task = if ($Server -eq 'dev') { 'Thornswood Dev Server' } else { 'Thornswood Server' }
$port = if ($Server -eq 'dev') { 7787 } else { 7777 }
$config = [IO.File]::ReadAllText((Join-Path $root 'server-settings.json')) | ConvertFrom-Json
if ([string]$config.thornswoodServer -cne $Server -or $config.port -ne $port) {
    throw 'The installed server identity and port do not match the reset target.'
}
$private = Join-Path $root 'private'
if ($config.privDir -and [IO.Path]::GetFullPath([string]$config.privDir, $root) -ine $private) {
    throw 'The installed server uses a different private register directory.'
}
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
$worker = Join-Path $PSScriptRoot 'ResetClaimRegisters.js'
$source = (git -C $repo rev-parse HEAD)
if ($LASTEXITCODE -ne 0 -or $source -cnotmatch '^[a-f0-9]{40}$') { throw 'The reset checkout cannot be identified.' }

& $node $worker $Server $source preview
if ($LASTEXITCODE -ne 0) { exit 1 }
if (-not $Apply) { exit 0 }
if (Test-Path -LiteralPath (Join-Path $private 'claim-reset-7996')) {
    throw 'This reset ID already has a recovery record. Check its receipt before taking further action.'
}

. (Join-Path $repo 'scripts/deploy/ServerFolderTurn.ps1')
. (Join-Path $repo 'scripts/deploy/ServerReadyWait.ps1')
. (Join-Path $repo 'scripts/deploy/StopAndMove.ps1')
. (Join-Path $repo 'scripts/vps/ServerHold.ps1')
$resourcePort = if ($port -eq 7777) { 3000 } else { $port + 1 }
function Get-ServerPids {
    @(Get-NetUDPEndpoint -ErrorAction Stop | Where-Object { $_.LocalPort -eq $port } | ForEach-Object { [int]$_.OwningProcess })
}
function Get-OnlineCount {
    $status = Invoke-RestMethod -Uri "http://127.0.0.1:$resourcePort/online.json" -TimeoutSec 10
    if ($status.now -isnot [int] -and $status.now -isnot [long]) {
        throw 'The server did not report how many players are connected.'
    }
    $status.now
}

$turn = Enter-ThornswoodServerFolderTurn 'C:\Thornswood-Backup' "claim reset $Server #7996" 90 { param($line) Write-Host $line }
if (-not $turn) { throw 'The server folder lock is unavailable.' }
$ownHold = $false
$disabled = $false
$safeToStart = $true
$resetCode = 1
try {
    $scheduledTask = Get-ScheduledTask -TaskName $task -TaskPath '\'
    $holdPath = Get-ThornswoodHoldFile -Target $task
    if ($scheduledTask.State -ne 'Running' -or (Test-Path -LiteralPath $holdPath)) {
        throw 'The game task must already be running without another maintenance hold.'
    }
    if ((Get-OnlineCount) -ne 0) { throw 'Wait for an empty server before resetting ownership.' }
    $pids = @(Get-ServerPids)
    if (-not $pids.Count) { throw 'The game process could not be identified on its UDP port.' }
    $held = @(Get-ThornswoodProcessHeld $pids)
    if ($ThornswoodNotHeld.Count -or -not $held.Count) { throw 'The game process could not be opened safely.' }
    $hold = Set-ThornswoodHold -Target $task -Why 'Resetting claim ownership' -By 'Claim reset #7996'
    if ($hold -notlike 'held *') { throw 'The watchdog hold could not be started.' }
    $ownHold = $true
    if ((Get-OnlineCount) -ne 0) { throw 'A player connected while the reset was being prepared.' }

    # Leave automatic restarts disabled if a crash interrupts the two-file update.
    Disable-ScheduledTask -TaskName $task -TaskPath '\' | Out-Null
    $disabled = $true
    # Every save written first (#9056), so nothing of the world is half written.
    foreach ($l in @(Request-ThornswoodSavedStop $held $root)) { Write-Host $l }
    Stop-ScheduledTask -TaskName $task -TaskPath '\'
    $still = @(Stop-ThornswoodProcessHeld $held)
    if ($still.Count -or @(Get-ServerPids).Count) { throw 'The game process did not exit. The registers were untouched.' }
    $registerAcl = @{}
    foreach ($name in 'property.json', 'farm-claims.json') {
        $file = Join-Path $private $name
        if (Test-Path -LiteralPath $file) { $registerAcl[$file] = Get-Acl -LiteralPath $file }
    }
    $safeToStart = $false
    & $node $worker $Server $source apply
    $resetCode = $LASTEXITCODE
    if ($resetCode -in 0,1) {
        foreach ($file in $registerAcl.Keys) { Set-Acl -LiteralPath $file -AclObject $registerAcl[$file] }
        $safeToStart = $true
    }
} finally {
    try {
        if ($disabled -and $safeToStart) {
            Enable-ScheduledTask -TaskName $task -TaskPath '\' | Out-Null
            if ((Get-ScheduledTask -TaskName $task -TaskPath '\').State -ne 'Running') {
                Start-ScheduledTask -TaskName $task -TaskPath '\'
            }
        }
        if ($ownHold -and $safeToStart) { Clear-ThornswoodHold -Target $task }
    } finally { $turn.Dispose() }
}

if (-not $safeToStart) { throw 'The game task remains disabled. Verify the private recovery files before starting it.' }
$until = (Get-Date).AddSeconds((Get-ThornswoodServerReadyWait))
do {
    if (@(Get-ServerPids).Count) {
        try {
            $null = Get-OnlineCount
            Write-Output "Claim reset server check answered on $Server."
            exit $resetCode
        } catch { Write-Verbose 'Waiting for game resources.' }
    }
    Start-Sleep -Milliseconds 700
} until ((Get-Date) -ge $until)
throw 'The server did not answer after the restart. Check the recovery receipt and server status.'
