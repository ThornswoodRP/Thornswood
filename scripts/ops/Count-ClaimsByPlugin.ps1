# How many claims each plugin's buildings, farm cells and storage hold on a server, and which sit on a plugin the collection record takes out (#9757). Reads only.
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
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
& $node (Join-Path $PSScriptRoot 'CountClaimsByPlugin.js') $root (Join-Path $repo 'records/collection.json') $Server
if ($LASTEXITCODE -ne 0) { exit 1 }
