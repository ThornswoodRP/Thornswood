<#
.SYNOPSIS
  Says whether the gamemode running on the VPS is the one in this repo.

.DESCRIPTION
  Read only. It hashes game\gamemode.js here, hashes C:\Thornswood-Server\gamemode.js
  up there, and compares them, and the same for the tables the gamemode
  reads as it loads (#5191), game\gamemode-tables here and gamemode-tables
  beside it there, by their git tree id. Nothing is copied and nothing is
  restarted.

  WHICH IS NEWER (#4829). Two hashes only say that the files differ. To say
  which side is newer it reads the server's build record, thornswood-build.json
  beside gamemode.js (BuildStamp.ps1), for the commit it was deployed from, and
  asks git whether that commit comes before this checkout's. Only when it does
  is the advice to run Deploy-Gamemode.ps1 and Deploy-Server.ps1: from a
  checkout that is behind, or on another branch, those would put an older
  gamemode over the live one. When the record is missing, does not describe the
  file the server runs, or names a commit this checkout cannot place, it says
  the files differ and that it cannot tell which is newer, and gives no deploy.

  It exists because this question came up three times on 20 September and was
  guessed at each time. Ship.ps1 does not carry gamemode.js: grep it and the
  word does not appear. The gamemode only travels by Deploy-Gamemode.ps1, which
  copies it into the server build on this machine, and then Deploy-Server.ps1,
  which is what actually sends it up. So a release can go out, twice, with the
  gamemode fix still sitting on the shipping machine and nothing saying so.

  On that day the fix for characters meeting creation a second time was
  committed, built into the local server dist, and not up there, while 1.1.58
  and 1.1.59 both shipped. Testers kept reporting it.

.PARAMETER Vps
  The server. Defaults to the live one.

.EXAMPLE
  .\Check-LiveGamemode.ps1
  Prints a match or a mismatch, says which side is newer when the server's build
  record and git can tell, and names what to run only when this checkout is.
#>
[CmdletBinding()]
param(
  [string]$Vps  = '',
  [string]$User = '',
  [string]$Remote = 'C:\Thornswood-Server\gamemode.js',
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) {
  Write-Host ''
  Write-Host $m -ForegroundColor Cyan
  Write-Host ('-' * $m.Length) -ForegroundColor DarkGray
}

$Here = $PSScriptRoot
. (Join-Path $Here 'Vps.ps1')
# Get-ThornswoodFarCommand: the far command line, with -OutputFormat Text (#4140, #7674).
. (Join-Path $Here 'Send-Script.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }
$local = Join-Path $Here '..\..\game\gamemode.js'
if (-not (Test-Path -LiteralPath $local)) { throw "not found: $local" }

Head 'Here'
$localHash = (Get-FileHash -LiteralPath $local -Algorithm SHA256).Hash.ToLowerInvariant()
$localSize = (Get-Item -LiteralPath $local).Length
Say ("  game\gamemode.js  {0:N0} bytes" -f $localSize)
Say "  $localHash"
. (Join-Path $Here '..\deploy\GamemodeId.ps1')
$localTree = Get-ThornswoodTablesTree (Join-Path $Here '..\..\game\gamemode-tables')
Say "  game\gamemode-tables  git tree $localTree"

Head 'There'
# Base64 and -EncodedCommand, because nesting quotes inside the ssh argument
# makes the remote shell re-parse the line and try to run the answer as a
# command. Deploy-Server.ps1 has done it this way since 17 September.
# $ProgressPreference or PowerShell wraps the answer in CLIXML progress records.
# The tables' tree is worked out there by GamemodeId.ps1's own function, sent
# with the question, so both ends count it the same way. It goes with every
# function it calls (Get-ThornswoodFunctionText, Send-Script.ps1): sent alone,
# its call to Get-ThornswoodGamemodeBlob had nothing behind it on the box
# (#9668).
$remoteTables = Join-Path (Split-Path -Parent $Remote) 'gamemode-tables'
$remoteStamp = Join-Path (Split-Path -Parent $Remote) 'thornswood-build.json'
# Only the functions, not the file's comments, so the line ssh carries stays
# short of cmd.exe's 8191 characters.
$script = (Get-ThornswoodFunctionText 'Get-ThornswoodTablesTree') + @"
`$ProgressPreference = 'SilentlyContinue'
`$tree = Get-ThornswoodTablesTree '$remoteTables'
`$stamp = '||'
if (Test-Path -LiteralPath '$remoteStamp') {
  try {
    `$b = Get-Content -LiteralPath '$remoteStamp' -Raw -ErrorAction Stop | ConvertFrom-Json
    `$stamp = ([string]`$b.commit -replace '[^0-9a-fA-F]', '') + '|' + ([string]`$b.gamemodeSha256 -replace '[^0-9a-fA-F]', '') + '|' + [string]`$b.gamemodeMatchesCommit
  } catch { `$stamp = 'UNREADABLE||' }
}
if (Test-Path -LiteralPath '$Remote') {
  `$f = Get-Item -LiteralPath '$Remote'
  (Get-FileHash -LiteralPath '$Remote' -Algorithm SHA256).Hash + '|' + `$f.Length + '|' + `$f.LastWriteTimeUtc.ToString('s') + '|' + `$tree + '|' + `$stamp
} else { 'MISSING|||' + `$tree + '|' + `$stamp }
"@
$farLine = Get-ThornswoodFarCommand -Script $script
$answer = (Invoke-ThornswoodNative { & ssh @ssh "$User@$Vps" $farLine } 2>&1) -join ''
if ($LASTEXITCODE -ne 0) {
  Say "  could not reach the server: $answer" 'Yellow'
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}

$parts = ($answer.Trim() -split '\|')
$remoteHash = $parts[0].Trim().ToLowerInvariant()
$remoteTree = if ($parts.Count -gt 3) { $parts[3].Trim() } else { '' }

if ($remoteHash -eq 'missing') {
  Say "  $Remote is not there at all." 'Red'
  Head 'Verdict'
  Say '  The server has no gamemode.js. Run:' 'Red'
  Say '      .\scripts\deploy\Deploy-Gamemode.ps1' 'Red'
  Say '      .\scripts\deploy\Deploy-Server.ps1' 'Red'
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}

$size = 0L
if ($parts.Count -gt 1 -and [int64]::TryParse($parts[1].Trim(), [ref]$size)) { Say ("  $Remote  {0:N0} bytes" -f $size) }
else { Say "  $Remote  its size did not read: the server answered '$($answer.Trim())'" 'Yellow' }
Say "  $remoteHash"
if ($parts.Count -gt 2 -and $parts[2]) { Say "  written $($parts[2]) UTC" 'DarkGray' }
if ($remoteTree) { Say "  $remoteTables  git tree $remoteTree" } else { Say "  $remoteTables is not there" 'Yellow' }
$recCommit = if ($parts.Count -gt 4) { $parts[4].Trim() } else { '' }
if ($recCommit -eq 'UNREADABLE') { Say "  $remoteStamp will not parse" 'Yellow' } elseif ($recCommit) { Say "  $remoteStamp  commit $recCommit" } else { Say "  $remoteStamp is not there, or names no commit" 'Yellow' }

Head 'Verdict'
if ($remoteHash -eq $localHash -and $remoteTree -eq $localTree) {
  Say '  MATCH. The server is running the gamemode in this repo.' 'Green'
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 0
}

# Which side is newer, from the server's build record and git (#4829).
$stampCommit = if ($parts.Count -gt 4) { $parts[4].Trim().ToLowerInvariant() } else { '' }
$stampSha    = if ($parts.Count -gt 5) { $parts[5].Trim().ToLowerInvariant() } else { '' }
$stampExact  = if ($parts.Count -gt 6) { $parts[6].Trim() } else { '' }
$repoDir = Join-Path $Here '..\..'
function Ask-Git([string[]]$words) {
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $o = @(& git -C $repoDir @words 2>$null) } finally { $ErrorActionPreference = $eap }
  return [pscustomobject]@{ Code = $LASTEXITCODE; Out = (($o | ForEach-Object { [string]$_ }) -join "`n").Trim() }
}
$why = ''
$order = ''
$head = ''
if ($stampCommit -eq 'unreadable') {
  $why = "the server's build record ($remoteStamp) is there but will not parse, so the commit it runs is not known"
} elseif (-not $stampCommit) {
  $why = "the server has no build record ($remoteStamp) naming the commit it runs"
} elseif ($stampSha -ne $remoteHash) {
  $why = "the server's build record does not describe the gamemode.js it runs"
} elseif ($stampExact -ne 'True') {
  $why = "the server's build record says its gamemode.js had edits that are not in commit $stampCommit"
} elseif (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  $why = 'git is not on this machine, so the commits cannot be compared'
} else {
  $head = (Ask-Git @('rev-parse', '--short', 'HEAD')).Out
  $full = Ask-Git @('rev-parse', '--verify', '--quiet', ($stampCommit + '^{commit}'))
  if ($full.Code -ne 0 -or -not $full.Out) {
    $why = "this checkout does not have commit $stampCommit, which the server runs (git fetch, then run this again)"
  } elseif ((Ask-Git @('merge-base', '--is-ancestor', $full.Out, 'HEAD')).Code -eq 0) {
    $order = if ((Ask-Git @('rev-parse', 'HEAD')).Out -eq $full.Out) { 'same' } else { 'newer' }
  } elseif ((Ask-Git @('merge-base', '--is-ancestor', 'HEAD', $full.Out)).Code -eq 0) {
    $order = 'older'
  } else {
    $why = "the server runs commit $stampCommit and this checkout is $head, and neither comes before the other"
  }
}

if ($remoteHash -eq $localHash) {
  Say '  DIFFERENT TABLES. The server runs this gamemode.js with other tables than game\gamemode-tables (#5191).' 'Yellow'
} else {
  Say '  DIFFERENT. The server''s gamemode.js is not the one in this checkout.' 'Yellow'
}
if ($stampCommit) { Say "  The server was deployed from commit $stampCommit; this checkout is $(if ($head) { $head } else { 'at a commit git did not name' })." 'Yellow' }

if ($order -eq 'newer') {
  Say '  This checkout is newer. Anything committed since then is not live, however' 'Yellow'
  Say '  many launcher releases have gone out: Ship.ps1 does not carry it.' 'Yellow'
  Say ''
  Say '  Put it right with, in this order:' 'Yellow'
  Say '      .\scripts\deploy\Deploy-Gamemode.ps1' 'Yellow'
  Say '      .\scripts\deploy\Deploy-Server.ps1' 'Yellow'
  Say '  The second one stops and starts the task, so it bounces the process too.' 'Yellow'
} elseif ($order -eq 'older') {
  Say '  The server is newer than this checkout. Do not deploy from here: it would' 'Yellow'
  Say '  put an older gamemode over the live one. Bring this checkout up to date first.' 'Yellow'
} elseif ($order -eq 'same') {
  Say '  The server runs this checkout''s commit, so the difference is in this checkout''s' 'Yellow'
  Say '  own files: an edit not committed, or a file git has not been asked about.' 'Yellow'
  Say '  Commit or put back the change before deciding what goes up.' 'Yellow'
} else {
  Say "  Which is newer cannot be told: $why." 'Yellow'
  Say '  Nothing should be deployed on this check alone.' 'Yellow'
}
if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
exit 2
