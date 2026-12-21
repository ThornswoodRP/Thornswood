<#
.SYNOPSIS
  Writes records\truehud-build.json and records\truehud-licences from a
  TrueHUD build's Release.

.DESCRIPTION
  .github\workflows\truehud.yml puts each build of main on the Release
  truehud-<commit 12> (#4555): TrueHUD.dll, truehud-build.json (the file and
  the notices by sha256) and TrueHUD-licences.zip (TrueHUD's EXCEPTIONS,
  CommonLibSSE-NG's licence and each vcpkg library's copyright file). This
  reads that Release and writes what the pack takes from it:

    records\truehud-build.json   the build's list, with the Release's tag and
                                 the address of its TrueHUD.dll, which
                                 Sync-TrueHud.ps1 fetches and Ship-Rules.ps1
                                 and Source-Notice.ps1 read
    records\truehud-licences\    each notice, held to the list's sha256, which
                                 every pack that carries TrueHUD.dll carries

  With -Verify it also holds the list to the build attestation the run signed
  (gh attestation verify, which needs gh signed in), so the record names only
  a build this repository's workflow made from main.

  Talks only to GitHub. Writes only the record and that folder.

.PARAMETER Tag
  The Release, truehud-<commit 12>.

.PARAMETER Repository
  owner/name. Defaults to ThornswoodRP/Thornswood.

.EXAMPLE
  pwsh scripts/release/New-TrueHudRecord.ps1 -Tag truehud-0123456789ab -Verify
#>
#Requires -Version 7
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Tag,
  [string]$Repository = 'ThornswoodRP/Thornswood',
  [switch]$Verify
)
$ErrorActionPreference = 'Stop'
if ($Tag -notmatch '^truehud-[0-9a-f]{12}$') { throw "$Tag is not a TrueHUD build's tag (truehud-<commit 12>)." }

$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$recordPath = Join-Path $root 'records/truehud-build.json'
$licDir = Join-Path $root 'records/truehud-licences'
$base = "https://github.com/$Repository/releases/download/$Tag"
$work = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ("truehud-record-" + [guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Force $work | Out-Null
function Sha256([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }

try {
  foreach ($n in 'truehud-build.json', 'TrueHUD-licences.zip') {
    try { Invoke-WebRequest -Uri "$base/$n" -OutFile (Join-Path $work $n) -UseBasicParsing }
    catch { throw "Could not download $base/$n : $($_.Exception.Message)" }
  }
  $listPath = Join-Path $work 'truehud-build.json'
  if ($Verify) {
    gh attestation verify $listPath --repo $Repository --signer-workflow "$Repository/.github/workflows/truehud.yml" --source-ref refs/heads/main
    if ($LASTEXITCODE) { throw "The attestation of $Tag's truehud-build.json does not hold." }
  }
  $list = Get-Content -LiteralPath $listPath -Raw | ConvertFrom-Json
  if (-not ([string]$list.commit).StartsWith($Tag.Substring(8))) { throw "$Tag's list is the build of $($list.commit), not of $($Tag.Substring(8))." }
  $dll = @($list.files) | Where-Object { $_.path -eq 'Data\SKSE\Plugins\TrueHUD.dll' }
  if (@($dll).Count -ne 1 -or -not $dll.sha256 -or -not $dll.bytes) { throw "$Tag's list names no TrueHUD.dll by size and sha256." }
  if (-not @($list.licences).Count) { throw "$Tag's list names no notices; it was built before truehud.yml collected them." }

  $unzipped = Join-Path $work 'licences'
  Expand-Archive -LiteralPath (Join-Path $work 'TrueHUD-licences.zip') -DestinationPath $unzipped
  $want = @{}
  foreach ($l in @($list.licences)) {
    if ([string]$l.name -notmatch '^[A-Za-z0-9._+-]+\.txt$') { throw "$Tag's list names a notice called '$($l.name)'." }
    $f = Join-Path $unzipped $l.name
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "TrueHUD-licences.zip has no $($l.name)." }
    if ((Sha256 $f) -ne ([string]$l.sha256).ToLowerInvariant()) { throw "$($l.name) in TrueHUD-licences.zip is not the one the list names." }
    $want[[string]$l.name] = $f
  }
  $extra = @(Get-ChildItem -LiteralPath $unzipped -Recurse -File | Where-Object { -not $want.ContainsKey($_.Name) })
  if ($extra.Count) { throw "TrueHUD-licences.zip holds $($extra.Count) file(s) its list does not name, $($extra[0].Name) the first." }

  $record = [ordered]@{
    note       = "Thornswood's build of TrueHUD.dll (#4555), written by scripts/release/New-TrueHudRecord.ps1 from the Release below. Sync-TrueHud.ps1 puts that file in the game folder, Ship-Rules.ps1 packs the path only when its bytes are these, and Source-Notice.ps1 puts the notices in records/truehud-licences and where the source is in every pack that carries it."
    repository = "https://github.com/$Repository"
    commit     = [string]$list.commit
    run        = [string]$list.run
    release    = [ordered]@{ tag = $Tag; url = "$base/TrueHUD.dll"; licences = "$base/TrueHUD-licences.zip" }
    upstream   = $list.upstream
    commonlib  = $list.commonlib
    vcpkg      = $list.vcpkg
    patches    = @($list.patches)
    files      = [ordered]@{ 'Data\SKSE\Plugins\TrueHUD.dll' = [ordered]@{ bytes = [long]$dll.bytes; sha256 = ([string]$dll.sha256).ToLowerInvariant() } }
    licences   = @(@($list.licences) | Sort-Object name | ForEach-Object { [ordered]@{ name = [string]$_.name; sha256 = ([string]$_.sha256).ToLowerInvariant() } })
  }

  if (Test-Path -LiteralPath $licDir) { Get-ChildItem -LiteralPath $licDir -File | Remove-Item -Force }
  New-Item -ItemType Directory -Force $licDir | Out-Null
  foreach ($n in $want.Keys) { Copy-Item -LiteralPath $want[$n] -Destination (Join-Path $licDir $n) }
  $utf8 = New-Object Text.UTF8Encoding($false)
  [IO.File]::WriteAllText($recordPath, (($record | ConvertTo-Json -Depth 8) + "`n"), $utf8)
  Write-Host "records/truehud-build.json: $Tag, TrueHUD.dll $($dll.bytes) bytes, sha256 $(([string]$dll.sha256).Substring(0, 12)), $($want.Count) notices in records/truehud-licences" -ForegroundColor Green
} finally {
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
