<#
.SYNOPSIS
  Puts Thornswood's TrueHUD.dll into the game folder, and refuses any bytes
  that are not the recorded build.

.DESCRIPTION
  The pack popup (#4555) is TrueHUD's recent loot widget, and both of its
  faults are in TrueHUD's code. Thornswood builds TrueHUD from Ersh's GPL
  source with its own patch (game\truehud), and .github\workflows\truehud.yml
  puts main's build on the Release records\truehud-build.json names. This
  takes TrueHUD.dll from that Release, holds it to the record's size and
  sha256, and puts it at Data\SKSE\Plugins\TrueHUD.dll in the game folder,
  over the collection's copy, from where the next Ship or merge release packs
  it. Ship-Rules.ps1 ships that path only when its bytes are the recorded
  build, so the collection's own TrueHUD.dll can never go out in a pack.

  When the game folder already holds the recorded build, nothing is fetched.
  The destination is removed before the copy: in an own game folder it can be
  a hard link into Vortex's staging copy, and writing through the link would
  change that copy too.

  Talks only to GitHub (https, a public Release). Writes only the one file
  and a scratch file beside it.

.PARAMETER Game
  The game folder. Defaults to Thornswood's own.

.PARAMETER Record
  The record. Defaults to records\truehud-build.json.

.PARAMETER Source
  A TrueHUD.dll already on this machine to take instead of the Release (a
  harness's, or a build just downloaded). It is held to the record the same
  way.

.PARAMETER Check
  Compare and report only. Nothing is fetched or copied.

.EXAMPLE
  .\scripts\release\Sync-TrueHud.ps1 -Check
  Says whether the game folder holds the recorded TrueHUD.dll.
#>
#Requires -Version 7
[CmdletBinding()]
param(
  [string]$Game = ((& (Join-Path $PSScriptRoot 'Where.ps1') Install) + '\Game'),
  [string]$Record,
  [string]$Source,
  [switch]$Check,
  [switch]$NoPause
)
$ErrorActionPreference = 'Stop'
if (-not $Record) { $Record = Join-Path $PSScriptRoot '..\..\records\truehud-build.json' }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Stop-Here($m) {
  Write-Host ''; Write-Host "STOP. $m" -ForegroundColor Red
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}
function Sha256([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }

if (-not (Test-Path -LiteralPath $Record)) { Stop-Here "no record at $Record." }
if (-not (Test-Path -LiteralPath $Game)) { Stop-Here "game folder not found: $Game" }
try { $rec = Get-Content -LiteralPath $Record -Raw | ConvertFrom-Json } catch { Stop-Here ("$Record is not valid JSON: " + $_.Exception.Message) }

$rel = 'Data\SKSE\Plugins\TrueHUD.dll'
$want = $rec.files.$rel
if (-not $want -or -not $want.sha256 -or -not $want.bytes) { Stop-Here "$Record names no size and sha256 for $rel." }
if (-not $rec.release -or -not $rec.release.url) { Stop-Here "$Record names no Release to take $rel from." }
$wantSha = ([string]$want.sha256).ToLowerInvariant()
$wantBytes = [long]$want.bytes

$dst = Join-Path $Game $rel
if ((Test-Path -LiteralPath $dst -PathType Leaf) -and (Get-Item -LiteralPath $dst).Length -eq $wantBytes -and (Sha256 $dst) -eq $wantSha) {
  Say "  $rel is the recorded build ($($wantSha.Substring(0, 12)))" 'Green'
  exit 0
}
if ($Check) {
  Say "  $rel is not the recorded build ($($wantSha.Substring(0, 12)))" 'Yellow'
  exit 2
}

$dir = Split-Path -Parent $dst
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$scratch = Join-Path $dir 'TrueHUD.dll.thornswood-new'
try {
  if ($Source) {
    if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) { Stop-Here "no file at $Source." }
    Copy-Item -LiteralPath $Source -Destination $scratch -Force
  } else {
    # One request, no retry: a failed download stops the run and says so.
    try { Invoke-WebRequest -Uri ([string]$rec.release.url) -OutFile $scratch -UseBasicParsing }
    catch { Stop-Here ("could not download $($rec.release.url): " + $_.Exception.Message) }
  }
  $gotBytes = (Get-Item -LiteralPath $scratch).Length
  $gotSha = Sha256 $scratch
  if ($gotBytes -ne $wantBytes -or $gotSha -ne $wantSha) {
    Stop-Here "the TrueHUD.dll taken is $gotBytes bytes, sha256 $gotSha; the record says $wantBytes bytes, sha256 $wantSha. Nothing was put in the game folder."
  }
  if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Force }
  Move-Item -LiteralPath $scratch -Destination $dst
} finally {
  if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Force }
}
Say "  $rel put in: the recorded build ($($wantSha.Substring(0, 12)))" 'Green'
exit 0
