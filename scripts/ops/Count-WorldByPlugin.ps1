# What a server's saved world holds from the plugins the collection record takes out: forms of theirs, characters standing in their cells, and their containers that hold things (#9569). Reads only.
#
#   pwsh scripts/vps/Box-Run.ps1 -Line 'Count-WorldByPlugin -Server dev'
#   pwsh scripts/vps/Box-Run.ps1 -Line 'Count-WorldByPlugin -Server main'
#
# The world is read out of MongoDB the way the nightly backup reads it while
# the server runs (world.js export, live), into a folder of its own in the
# checkout's scratch folder (Get-ScratchDir.ps1), never beside the server, and
# that copy is deleted before this
# ends, whatever happened. A world kept in files is read where it is, file by
# file, and nothing there is opened for writing. CountWorldByPlugin.js says
# what each line means. It prints form descriptors, counts and profile ids,
# never a character's name.
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('dev', 'main')] [string]$Server
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$root = if ($Server -eq 'dev') { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' }
$port = if ($Server -eq 'dev') { 7787 } else { 7777 }
$config = [IO.File]::ReadAllText((Join-Path $root 'server-settings.json')) | ConvertFrom-Json
if ([string]$config.thornswoodServer -cne $Server -or $config.port -ne $port) {
    throw 'The installed server identity and port do not match the server asked for.'
}
. (Join-Path $repo 'scripts\deploy\World.ps1')
$w = Get-ThornswoodWorld $root
if ($w.Stop) { Write-Output ('STOP ' + $w.Stop); exit 1 }
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
$record = Join-Path $repo 'records\collection.json'
$js = Join-Path $PSScriptRoot 'CountWorldByPlugin.js'

if ($w.Driver -eq 'file') {
    & $node $js $w.Forms $record
    if ($LASTEXITCODE -ne 0) { exit 1 }
    exit 0
}

$dir = & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('thornswood-count-world-' + [Guid]::NewGuid().ToString('N'))
try {
    $forms = Join-Path $dir 'changeForms'
    $said = @(Invoke-ThornswoodWorldJs @{ op = 'export'; uri = $w.UriFile; db = $w.Db; to = $forms; manifest = (Join-Path $dir 'export.json'); live = $true })
    $done = @($said | Where-Object { $_ -like 'EXPORTED|*' })
    if (-not $done.Count) { Write-Output ('STOP the world in ' + $w.Db + ' could not be read out: ' + (($said | Where-Object { $_ }) -join ' ')); exit 1 }
    Write-Output ('READ ' + (($done[0] -split '\|')[1]) + ' forms out of ' + $w.Db + ' while the server runs, into a copy that is deleted next')
    & $node $js $forms $record
    if ($LASTEXITCODE -ne 0) { exit 1 }
} finally {
    # The copy holds every character's save, so a copy left behind is a
    # failure of this run, said as one.
    try { if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force } }
    catch { Write-Output ('STOP the copy in ' + $dir + ' was not deleted: ' + $_.Exception.Message); exit 1 }
}
exit 0
