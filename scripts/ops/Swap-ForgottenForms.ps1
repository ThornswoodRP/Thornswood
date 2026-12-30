# The one-time swap of an item from a plugin the collection takes out for a kept one, in a server's saved world and its gamemode registers (#9569). Patrick, 27 Dec 2026: "just the clean water exchange".
#
#   pwsh scripts/vps/Box-Run.ps1 -Line 'Swap-ForgottenForms -Server dev -Swap 13f598:WindhelmSSE.esp=18042:Thornswood-Content.esp -Look'
#
# -Look reads only, while the server runs: the world is read out of MongoDB
# the way the nightly backup reads it (world.js export, live) into a folder
# of its own in the checkout's scratch folder, which is deleted before this
# ends, and the private folder is read where it is. It says what the swap
# would change and whether anything would be left.
#
# Without -Look it changes the world, and only the way the deploy agent runs
# it (#9569): between the stop of a Deployment whose load order takes the
# plugin out and its start, after the new server-settings.json is in. So it
# refuses while anything holds the server's game port, and while that
# server-settings.json still loads a from plugin or does not name it in
# forgetPlugins. The world is read out (Open-ThornswoodWorld), swapped, and
# written back (Save-ThornswoodWorld, which refuses when a form changed
# meanwhile), then the registers. The original of every file it changes
# goes into the read-out's _discarded-<stamp> folder first, which
# server-log.js deletes after 30 days, as beside what the other world tools
# throw away. A register that could not be written is put back from there.
# SwapForgottenForms.js says what each line means. It prints form files,
# counts and descriptors, never a character's name.
#
# ONE SHOT: this, its verb and the agent's hook go once Dev and Main have
# both run it.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('dev', 'main')] [string]$Server,
    [Parameter(Mandatory)] [string]$Swap,
    [ValidatePattern('^[1-9][0-9]{0,18}$')] [string]$Deployment,
    [switch]$Look,
    # A harness's own server folder, never the box's.
    [string]$Root = ''
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$port = if ($Server -eq 'dev') { 7787 } else { 7777 }
$box = if ($Root) { $Root } else { 'C:\' }
if (-not $Root) { $Root = if ($Server -eq 'dev') { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' } }
$config = [IO.File]::ReadAllText((Join-Path $Root 'server-settings.json')) -replace '^\uFEFF', '' | ConvertFrom-Json
if ([string]$config.thornswoodServer -cne $Server -or $config.port -ne $port) {
    Write-Output 'STOP the installed server identity and port do not match the server asked for. Nothing was changed.'; exit 1
}
. (Join-Path $repo 'scripts\deploy\World.ps1')
$node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$js = Join-Path $PSScriptRoot 'SwapForgottenForms.js'
$privDir = if ($config.PSObject.Properties['privDir'] -and $config.privDir) { [string]$config.privDir } else { 'private' }
$private = if ([IO.Path]::IsPathRooted($privDir)) { $privDir } else { Join-Path $Root $privDir }

# The plugins the swap takes items out of.
$from = @(($Swap -split ',') | ForEach-Object { (($_ -split '=')[0] -split ':', 2)[1] } | Where-Object { $_ } | Sort-Object -Unique)
if (-not $from.Count) { Write-Output 'STOP -Swap names no item to swap. Nothing was changed.'; exit 1 }

$w = Get-ThornswoodWorld $Root
if ($w.Stop) { Write-Output ('STOP ' + $w.Stop + '. Nothing was changed.'); exit 1 }

if ($Look) {
    if ($w.Driver -eq 'file') {
        & $node $js --forms $w.Forms --private $private --swap $Swap --look
        exit $LASTEXITCODE
    }
    $dir = & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('thornswood-swap-look-' + [Guid]::NewGuid().ToString('N'))
    try {
        $forms = Join-Path $dir 'changeForms'
        $said = @(Invoke-ThornswoodWorldJs @{ op = 'export'; uri = $w.UriFile; db = $w.Db; to = $forms; manifest = (Join-Path $dir 'export.json'); live = $true })
        $done = @($said | Where-Object { $_ -like 'EXPORTED|*' })
        if (-not $done.Count) { Write-Output ('STOP the world in ' + $w.Db + ' could not be read out: ' + (($said | Where-Object { $_ }) -join ' ')); exit 1 }
        Write-Output ('READ ' + (($done[0] -split '\|')[1]) + ' forms out of ' + $w.Db + ' while the server runs, into a copy that is deleted next')
        & $node $js --forms $forms --private $private --swap $Swap --look
        if ($LASTEXITCODE -ne 0) { exit 1 }
    } finally {
        # The copy holds every character's save, so a copy left behind is a
        # failure of this run, said as one.
        try { if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force } }
        catch { Write-Output ('STOP the copy in ' + $dir + ' was not deleted: ' + $_.Exception.Message); exit 1 }
    }
    exit 0
}

# The change, only inside a Deployment's stop: nothing on the game port, and
# the new settings in, which load none of the from plugins and forget each.
# A filtered lookup also errors when there is no listener. List the ports
# first, so a failed lookup cannot be mistaken for a stopped server.
try { $held = @(Get-NetUDPEndpoint -ErrorAction Stop | Where-Object { $_.LocalPort -eq $port }) }
catch { Write-Output ('STOP could not check the ' + $Server + ' game port ' + $port + '. Nothing was changed.'); exit 1 }
if ($held.Count) { Write-Output ('STOP something holds the ' + $Server + ' server''s game port ' + $port + ', so the server runs; the swap runs only while a Deployment has it stopped. Nothing was changed.'); exit 1 }
$loads = @($config.loadOrder | ForEach-Object { if ($_ -is [string]) { Split-Path -Leaf $_ } else { Split-Path -Leaf ([string]$_.path) } })
$forgets = @($config.forgetPlugins | ForEach-Object { [string]$_ })
foreach ($p in $from) {
    if ($loads -contains $p) { Write-Output ('STOP ' + $p + ' is in the server''s load order, so its items stay what they are. Nothing was changed.'); exit 1 }
    if ($forgets -notcontains $p) { Write-Output ('STOP ' + $p + ' is not in the server''s forgetPlugins, so this is not the Deployment that takes it out. Nothing was changed.'); exit 1 }
}

# The gate and this writer may outlive the agent. Use the original request's
# id for every write, including a put-back. Exit 75 tells the agent it must
# leave both builds stopped until the saves have been checked (#10775).
$main = @()
function Stop-MainSaveSwap {
    Write-Output 'STOP Could not confirm the Main save hold or the write. Check the world and registers before restarting.'
    exit 75
}
function Confirm-MainSaveHold {
    if ($Server -eq 'main') {
        & $node $hold $box $Deployment
        if ($LASTEXITCODE -ne 0) { Stop-MainSaveSwap }
    }
}
if ($Server -eq 'main') {
    if (!$Deployment) {
        Write-Output 'STOP the Main save hold needs the requesting Deployment number. Nothing was changed.'
        exit 1
    }
    $hold = Join-Path $PSScriptRoot 'MainSaveHold.js'
    $main = @('--main', $box, $Deployment)
    Confirm-MainSaveHold
}
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$world = Open-ThornswoodWorld $Root $stamp
if ($world.Stop) { Write-Output ('STOP ' + $world.Stop + '. Nothing was changed.'); exit 1 }
$aside = Join-Path $world.Forms ('_discarded-' + $stamp)
function Remove-ReadOut { if ($world.Driver -eq 'mongodb') { Remove-Item -LiteralPath (Split-Path -Parent $world.Forms) -Recurse -Force } }

# The world first, the registers kept as they are: the forms only, then the
# world written back, then the registers.
$out = @(& $node $js --forms $world.Forms --aside $aside --swap $Swap @main 2>&1 | ForEach-Object { "$_" })
$out | ForEach-Object { Write-Output $_ }
if ($LASTEXITCODE -eq 75) { Stop-MainSaveSwap }
if ($LASTEXITCODE -ne 0) {
    # Nothing written when it stops before writing; a form written and then
    # found wrong is put back from the aside folder before the read-out goes.
    $kept = Join-Path $aside 'forms'
    if (Test-Path -LiteralPath $kept) { Get-ChildItem -LiteralPath $kept -Recurse -File | ForEach-Object { Confirm-MainSaveHold; Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $world.Forms $_.FullName.Substring($kept.Length).TrimStart('\', '/')) -Force } }
    if ($world.Driver -eq 'mongodb') { Remove-ReadOut }
    Write-Output 'STOP the world was not swapped, and nothing was written to it.'; exit 1
}
if ($main) {
    Confirm-MainSaveHold
    $world.MainSwap = @{ root = $box; deployment = $Deployment; reader = $hold }
}
$saved = Save-ThornswoodWorld $world
if ($main -and $saved -like 'STOP|*') { Write-Output $saved.Substring(5); Stop-MainSaveSwap }
if ($saved -like 'STOP|*') { Write-Output ('STOP ' + $saved.Substring(5) + '. The world is as it was, and the registers were not touched.'); exit 1 }
Write-Output ('world written: ' + $saved)

if (Test-Path -LiteralPath $private) {
    $regAside = Join-Path $aside 'registers'
    $out = @(& $node $js --private $private --aside $regAside --swap $Swap @main 2>&1 | ForEach-Object { "$_" })
    $out | ForEach-Object { Write-Output $_ }
    if ($LASTEXITCODE -eq 75) { Stop-MainSaveSwap }
    if ($LASTEXITCODE -ne 0) {
        $kept = Join-Path $regAside 'private'
        if (Test-Path -LiteralPath $kept) { Get-ChildItem -LiteralPath $kept -Recurse -File | ForEach-Object { Confirm-MainSaveHold; Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $private $_.FullName.Substring($kept.Length).TrimStart('\', '/')) -Force } }
        Write-Output ('STOP the registers were not swapped and are as they were; the world is swapped, which the server before this one loads the same. The originals of the forms are in ' + $aside + '.'); exit 1
    }
}
Write-Output ('SWAP DONE on ' + $Server + '; the originals of what changed are in ' + $aside)
exit 0
