<#
.SYNOPSIS
  Says whether the gamemode running on the VPS is the one in this repo.

.DESCRIPTION
  Build the local parts in a temporary file. Compare their hash with the
  installed file and its thornswood-build.json, and the tables by git tree
  (#5191). Compare the last completed load in server.log with that same
  SHA256 (#5348). Older builds and aged-out logs can only prove a file
  match. No files on the server change.

  WHICH IS NEWER (#4829). Two hashes only say that the files differ. To say
  which side is newer it reads the server's build record, thornswood-build.json
  beside gamemode.js (BuildStamp.ps1), for the commit it was deployed from, and
  asks git whether that commit comes before this checkout's. Only when it does
  is the advice to run Deploy-Gamemode.ps1 and Deploy-Server.ps1: from a
  checkout that is behind, or on another branch, those would put an older
  gamemode over the live one. When the record is missing, does not describe the
  file the server runs, or names a commit this checkout cannot place, it says
  the files differ and that it cannot tell which is newer, and gives no deploy.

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
if ($Remote -match "['`r`n]") { throw 'Unexpected remote path.' }
Head 'Here'
$local = [IO.Path]::GetTempFileName()
try {
  & node (Join-Path $Here '..\dev\Build-Gamemode.js') --built $local
  if ($LASTEXITCODE -ne 0) { throw 'Could not build the local gamemode.' }
  $localHash = (Get-FileHash -LiteralPath $local -Algorithm SHA256).Hash.ToLowerInvariant()
  $localSize = (Get-Item -LiteralPath $local).Length
} finally { Remove-Item -LiteralPath $local -Force }
Say ("  game\gamemode.js  {0:N0} bytes" -f $localSize)
Say "  $localHash"
. (Join-Path $Here '..\deploy\GamemodeId.ps1')
$localTree = Get-ThornswoodTablesTree (Join-Path $Here '..\..\game\gamemode-tables')
Say "  game\gamemode-tables  git tree $localTree"

# Read just the current log and its most recent roll. A load can straddle
# midnight. A newer start or error invalidates the last success, even when
# the older script had the right hash. No player lines leave the server.
function Get-ThornswoodLoadedHash([string]$Root) {
  $file = Join-Path $Root 'server.log'
  $rolled = Get-ChildItem -LiteralPath $Root -Filter 'server.log.*' -File |
    Where-Object { $_.Name -match '^server\.log\.\d+$' } | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
  $start = ''
  $proof = 'UNKNOWN'
  foreach ($part in @($rolled, $file)) {
    if (-not $part -or -not (Test-Path -LiteralPath $part)) { continue }
    $share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
    $h = [IO.File]::Open($part, 'Open', 'Read', $share)
    $reader = $null
    try {
      $reader = [IO.StreamReader]::new($h)
      while ($null -ne ($line = $reader.ReadLine())) {
        if ($line -notmatch '^\[[0-9T:.Z-]+\] \[[0-9 :.-]+\] \[[^]]+\] \[[a-z]+\] (.+)$') { continue }
        $msg = $Matches[1]
        if ($msg -match '^Bad syntax, ignoring|^\[thornswood\] (gamemode did not load|could not name this gamemode\.js)') {
          $start = ''
          $proof = 'FAILED'
          continue
        }
        if ($msg -notmatch '^\[thornswood\] (gamemode\S* .+)$') { continue }
        $msg = $Matches[1]
        if ($msg -match '^gamemode\.js is git blob\b') {
          $proof = 'PENDING'
          $start = if ($msg -notmatch '^gamemode\.js is git blob [0-9a-f]{40}, \d+ bytes(?:, sha256 ([0-9a-f]{64}))?$') {
            'FAILED'
          } elseif ($Matches[1]) { $Matches[1] } else { 'LEGACY' }
        } elseif ($msg -match '^gamemode client scripts [a-f0-9]+') {
          if ($start) { $proof = $start } elseif ($proof -ne 'FAILED') { $proof = 'UNKNOWN' }
          $start = ''
        }
      }
    } finally {
      if ($reader) { $reader.Dispose() }
      $h.Dispose()
    }
  }
  $proof
}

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
# Stay under cmd.exe's 8191 characters without copying a script to the
# server. The two commands return only a tree id and a fixed summary.
function Read-Box([string]$Code) {
  $farLine = Get-ThornswoodFarCommand -Script $Code
  if ($farLine.Length -gt 8150) { throw 'The read command is too long to send.' }
  $answer = (Invoke-ThornswoodNative { & ssh @ssh "$User@$Vps" $farLine } 2>&1) -join ''
  if ($LASTEXITCODE -ne 0) { throw "Could not reach the server. $answer" }
  $answer.Trim()
}
$remoteRoot = Split-Path -Parent $Remote
$remoteTree = Read-Box ((Get-ThornswoodFunctionText 'Get-ThornswoodTablesTree') + "Get-ThornswoodTablesTree '$remoteTables'")
$script = (Get-ThornswoodFunctionText 'Get-ThornswoodLoadedHash') + @"
`$ErrorActionPreference = 'Stop'
`$r = '$remoteRoot'
`$path = '$Remote'
`$s = Join-Path `$r 'thornswood-build.json'
`$stamp = '||'
if (Test-Path -LiteralPath `$s) {
  try {
    `$b = [IO.File]::ReadAllText(`$s) | ConvertFrom-Json
    `$stamp = (([string]`$b.commit -replace '[^0-9a-fA-F]', ''), ([string]`$b.gamemodeSha256 -replace '[^0-9a-fA-F]', ''), [string]`$b.gamemodeMatchesCommit) -join '|'
  } catch { `$stamp = 'UNREADABLE||' }
}
if (Test-Path -LiteralPath `$path) {
  `$f = Get-Item -LiteralPath `$path
  ((Get-FileHash -LiteralPath `$path).Hash, `$f.Length, `$f.LastWriteTimeUtc.ToString('s'), (Get-ThornswoodLoadedHash `$r), `$stamp) -join '|'
} else { 'MISSING||||' + `$stamp }
"@
$answer = Read-Box $script
$parts = ($answer.Trim() -split '\|')
$remoteHash = $parts[0].Trim().ToLowerInvariant()
$loaded = if ($parts.Count -gt 3) { $parts[3].Trim() } else { '' }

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

$stampCommit = if ($parts.Count -gt 4) { $parts[4].Trim().ToLowerInvariant() } else { '' }
$stampSha    = if ($parts.Count -gt 5) { $parts[5].Trim().ToLowerInvariant() } else { '' }
$stampExact  = if ($parts.Count -gt 6) { $parts[6].Trim() } else { '' }
Head 'Verdict'
if ($loaded -eq 'LEGACY' -or $loaded -eq 'UNKNOWN') {
  Say '  No completed load with a SHA256 remains in the log. Only files can be compared.' 'Yellow'
} elseif ($loaded -notmatch '^[0-9a-f]{64}$' -or $loaded -ne $remoteHash -or $loaded -ne $stampSha) {
  Say "  LOAD UNVERIFIED. Last load ($loaded), installed file and build record must agree." 'Yellow'
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 2
} else {
  Say "  LOAD MATCH. The last completed load, installed file and build record agree on $loaded." 'Green'
}
if ($remoteHash -eq $localHash -and $remoteTree -eq $localTree) {
  if ($stampSha -ne $remoteHash) {
    Say '  The build record does not describe the installed gamemode.' 'Yellow'
    if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
    exit 2
  }
  Say '  FILE MATCH. The installed gamemode and tables match this checkout.' 'Green'
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 0
}

# Which side is newer, from the server's build record and git (#4829).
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
