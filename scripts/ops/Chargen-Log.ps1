<#
  Chargen-Log.ps1 - what the server thinks is happening to your character.

  The gamemode logs every step of creation: which stage each character is at,
  every item it hands over, and every form it could not resolve. That log is on
  the VPS and it is the only place the whole story is written down. The client
  side plugin can only report what it can see in your pack, which is the last
  link in the chain rather than the first.

      .\Chargen-Log.ps1                 the live server, the last 2 days
      .\Chargen-Log.ps1 -Dev            the dev server, the last 2 days
      .\Chargen-Log.ps1 -Days 7         the live server, the last 7 days
      .\Chargen-Log.ps1 -Days 0         every day the live server keeps
      .\Chargen-Log.ps1 -Lines 200      more creation lines than the 60 it shows

  Which log: server.log in the server's own folder, C:\Thornswood-Server for
  the live server and C:\Thornswood-Server-Dev with -Dev, as Get-Logs.ps1 reads
  them. The gamemode's creation lines are in it, among the engine's.

  Which days: the server rolls server.log by its time since #2349
  (server.log.<when>, up to 30 days kept), so one file holds only the days
  since the last roll and a creation from before it is in an older one. This
  reads the current server.log and every rolled one the box last wrote inside
  the last -Days days (2 unless said; 0 is every one it keeps), oldest first,
  so the lines run in the order they were written. Before it reads, it says
  which server, which files, and when the box last wrote each, in Mountain
  time.

  Nothing is changed. This reads.
#>

[CmdletBinding()]
param(
  [string] $Vps  = '',
  [string] $User = '',
  [int]    $Lines = 60,
  # The dev server's log, C:\Thornswood-Server-Dev, in place of the live one's.
  [switch] $Dev,
  # The rolled logs the box last wrote in the last this many days, as well as
  # the current one. 0 is every one it keeps.
  [int]    $Days = 2
)


$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$ErrorActionPreference = 'Stop'   # before any file loads, so one that is missing stops here (#3006)
. (Join-Path $Here '..\vps\Vps.ps1')
# Get-ThornswoodFarCommand: the far command line, with -OutputFormat Text (#4140, #7674).
. (Join-Path $Here '..\vps\Send-Script.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }
Set-StrictMode -Off
$ErrorActionPreference = 'Continue'
$ProgressPreference    = 'SilentlyContinue'

function Head($t) { Write-Host ''; Write-Host $t -ForegroundColor Cyan }

$root = if ($Dev) { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' }

$remote = @'
$ProgressPreference = 'SilentlyContinue'
$root = 'ROOT'
$days = DAYS
$log = Join-Path $root 'server.log'
'=== which log ==='
"the WHICH server, {0}" -f $log
if (-not (Test-Path -LiteralPath $log -PathType Leaf)) { 'no server.log there'; exit }

# The current file and its rolled generations (server.log.<when> since #2349,
# and the .1 to .5 the rollers kept before it) that the box last wrote inside
# the window, oldest first, the current one last.
$since = if ($days -gt 0) { (Get-Date).ToUniversalTime().AddDays(-$days) } else { [datetime]::MinValue }
$rolled = @(Get-ChildItem -LiteralPath $root -File |
  Where-Object { $_.Name -match '^server\.log\.\d+$' -and $_.LastWriteTimeUtc -ge $since } |
  Sort-Object LastWriteTimeUtc)
$files = @($rolled) + @(Get-Item -LiteralPath $log)
$mt = [TimeZoneInfo]::FindSystemTimeZoneById($(if ($IsWindows) { 'Mountain Standard Time' } else { 'America/Denver' }))
"{0}, {1} file(s):" -f $(if ($days -gt 0) { "the last $days day(s)" } else { 'every day the box keeps' }), $files.Count
foreach ($f in $files) {
  "  {0,-30} last written {1}" -f $f.Name, [TimeZoneInfo]::ConvertTimeFromUtc($f.LastWriteTimeUtc, $mt).ToString('MMM d, h:mm tt', [Globalization.CultureInfo]::InvariantCulture)
}
$all = @(foreach ($f in $files) { Get-Content -LiteralPath $f.FullName })

'=== who connected, and as what ==='
$all | Select-String -Pattern 'logged as|Loading character|Connecting a user|disconnect' |
  Select-Object -Last 12 | ForEach-Object { $_.Line }

'=== every creation step the server took ==='
$c = $all | Select-String -Pattern 'chargen' | Select-Object -Last LINES
if ($c) { $c | ForEach-Object { $_.Line } } else { 'the gamemode has not logged a single chargen line in these files' }

'=== forms it could not resolve ==='
$m = $all | Select-String -Pattern 'no form for|did not resolve|unresolved' | Select-Object -Last 20
if ($m) { $m | ForEach-Object { $_.Line } } else { 'none' }

'=== errors ==='
$e = $all | Select-String -Pattern '\[error\]|threw' | Select-Object -Last 15
if ($e) { $e | ForEach-Object { $_.Line } } else { 'none' }
'@
$remote = $remote.Replace('ROOT', $root.Replace("'", "''")).Replace('DAYS', [string][Math]::Max(0, $Days)).
  Replace('WHICH', $(if ($Dev) { 'dev' } else { 'live' })).Replace('LINES', [string]$Lines)

$farLine = Get-ThornswoodFarCommand -Script $remote
Invoke-ThornswoodNative { & ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$User@$Vps" $farLine }
