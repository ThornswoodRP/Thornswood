<#
  Check-LockedFiles.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Check-LockedFiles -Release build-1.3.300'   from any session with gh, a cloud thread included

  Checks the site's locked folders against the signed list of one Release:
  whether each file the list names is there, and whether its bytes are the
  ones its name says. Issue #4571.

  WHY THIS EXISTS. The files the ship root builds go out only from
  thornswood.net's locked folder, to a launcher the site lets in
  (docs/DECIDED.md, 15 Dec 2026; Ship-Rules.ps1 Test-ShipLocked). A Release
  names them under "locked" in game-files.json and does not carry them, so a
  Release can be whole while the box lacks a file it names, and then nobody
  new can press Play. Nothing on the box compared the two.

  WHAT IT READS. manifest.json, manifest.cat and game-files.json of the
  Release, from GitHub. The catalog has to pass the launcher's own signature
  check and hold manifest.json, and game-files.json has to have the sha256
  the manifest gives it, or nothing on the box is looked at. Then, for each
  sha256 under "locked", the file of that name in four folders of the site:

      feed/locked   feed-dev/locked   the locked ones, which only
                                      POST /api/play/locked hands out
      feed/assets   feed-dev/assets   the open ones, where none belongs

  WHAT IT PRINTS. Counts first: for each folder, how many of the files are
  there with the right bytes, there with other bytes, and not there; and what
  /api/play/locked would hand out, which is the copy in feed/locked and, only
  when that folder has none, the one in feed-dev/locked. Then one line for
  each file that is not as it should be, with what each folder has.

  Reads only. It downloads the three files into a temp folder of its own and
  takes that away again, and changes nothing else. PowerShell 7, on the box
  through the gate. tests/test-4571-locked-folder.ps1 runs it on a stand-in
  site folder.

  Exits 0 when every file could be looked at, whatever was found; 1 when the
  list could not be trusted or a file could not be read.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    # The Release whose list is held against the box, by its tag.
    [string]$Release = '',
    # The site's folder, which holds feed and feed-dev. The gate never sets it.
    [string]$SiteDir = 'C:\Thornswood-Docs'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Here = $PSScriptRoot
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
# Get-FeedStorePrefix and Get-FeedStoreSha: the store's own names and read.
. (Join-Path $Here '..\release\Feed-Store.ps1')
# Get-PublishSignRefusal: the launcher's signature check.
. (Join-Path $Here '..\release\Assert-PublishSigned.ps1')

$LockedFilesRepo = 'ThornswoodRP/Thornswood'

# One file of the Release, to $To.
function Save-LockedReleaseFile([string]$Tag, [string]$Name, [string]$To) {
    Invoke-WebRequest -Uri "https://github.com/$LockedFilesRepo/releases/download/$Tag/$Name" -OutFile $To -TimeoutSec 120 | Out-Null
}

# '' when the catalog is signed as every launcher requires and holds the one
# file of $SignedDir, manifest.json, as it is; else why not.
function Get-LockedCatalogRefusal([string]$Catalog, [string]$SignedDir) {
    $why = Get-PublishSignRefusal -Path $Catalog -ExpectedSigner (Get-ExpectedSignerFragment -RepoRoot $Repo)
    if ($why) { return $why }
    try { $st = [string](Test-FileCatalog -Path $SignedDir -CatalogFilePath $Catalog) }
    catch { return ('manifest.cat could not be held against manifest.json: ' + $_.Exception.Message) }
    if ($st -ne 'Valid') { return "manifest.cat does not hold manifest.json as it arrived (Test-FileCatalog said $st)" }
    return ''
}

function Get-LockedField($o, [string]$k) {
    if ($null -ne $o -and $o.PSObject.Properties[$k]) { return $o.$k }
    return $null
}

# The locked list of a Release: Commit, and Files, each Sha and Path. Throws
# with the reason when any step of the signature chain does not hold.
function Get-LockedReleaseList([string]$Tag, [string]$Work) {
    $signed = Join-Path $Work 'signed'
    New-Item -ItemType Directory -Force -Path $signed | Out-Null
    $manifest = Join-Path $signed 'manifest.json'
    $catalog = Join-Path $Work 'manifest.cat'
    $listFile = Join-Path $Work 'game-files.json'
    Save-LockedReleaseFile $Tag 'manifest.json' $manifest
    Save-LockedReleaseFile $Tag 'manifest.cat' $catalog
    $why = Get-LockedCatalogRefusal $catalog $signed
    if ($why) { throw "the signature of $Tag does not hold: $why" }

    $m = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($manifest)) $manifest
    if ([string](Get-LockedField $m 'schema') -ne '1') { throw "manifest.json of $Tag is not one this reads" }
    if ([string](Get-LockedField $m 'repo') -cne $LockedFilesRepo -or [string](Get-LockedField $m 'tag') -cne $Tag) {
        throw "manifest.json of $Tag was signed for another Release"
    }
    $game = @(@(Get-LockedField (Get-LockedField $m 'parts') 'game') | Where-Object { [string](Get-LockedField $_ 'name') -ceq 'game-files.json' })
    if ($game.Count -ne 1) { throw "manifest.json of $Tag does not name one game-files.json" }

    Save-LockedReleaseFile $Tag 'game-files.json' $listFile
    if ((Get-FeedStoreSha $listFile) -cne [string](Get-LockedField $game[0] 'sha256')) { throw "game-files.json of $Tag is not the one its signed manifest names" }
    $doc = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($listFile)) $listFile
    if ([string](Get-LockedField $doc 'schema') -ne '1') { throw "game-files.json of $Tag is not one this reads" }

    $bySha = [ordered]@{}
    foreach ($f in @(Get-LockedField $doc 'locked' | Where-Object { $null -ne $_ })) {
        $sha = [string](Get-LockedField $f 'sha256')
        $path = [string](Get-LockedField $f 'path')
        if ($sha -cnotmatch '^[0-9a-f]{64}$' -or -not $path) { throw "game-files.json of $Tag names a locked file without a path and a sha256" }
        if ($bySha.Contains($sha)) { $bySha[$sha] += (', ' + $path) } else { $bySha[$sha] = $path }
    }
    if (-not $bySha.Count) { throw "$Tag names no locked file, so there is nothing to look for" }
    return [pscustomobject]@{
        Commit = [string](Get-LockedField $m 'commit')
        Files  = @($bySha.Keys | ForEach-Object { [pscustomobject]@{ Sha = $_; Path = $bySha[$_] } })
    }
}

# What a folder has under a sha256: right, wrong bytes, missing, or not read.
function Get-LockedState([string]$Folder, [string]$Sha) {
    $file = Join-Path $Folder $Sha
    try { $got = Get-FeedStoreSha $file }
    catch { return 'not read' }
    if (-not $got) { return 'missing' }
    if ($got -ceq $Sha) { return 'right' }
    return 'wrong bytes'
}

# The whole check. Returns the exit code.
function Invoke-LockedFilesCheck([string]$Tag, [string]$Site) {
    if ($Tag -cnotmatch '^build-1\.3\.[0-9]{1,9}$') { Write-Host 'STOP. Name the Release with -Release build-1.3.<number>. Nothing was looked at.'; return 1 }
    if (-not (Test-Path -LiteralPath $Site -PathType Container)) { Write-Host "STOP. There is no $Site here. Nothing was looked at."; return 1 }

    $work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-locked-files-' + [Guid]::NewGuid().ToString('N'))
    try {
        try { $list = Get-LockedReleaseList $Tag $work }
        catch { Write-Host ('STOP. ' + $_.Exception.Message + '. Nothing on the box was looked at.'); return 1 }
    } finally { if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force } }

    # In the order the site looks: main's folder, then dev's.
    $places = @(foreach ($kind in 'locked', 'assets') {
        foreach ($channel in 'main', 'dev') {
            $prefix = Get-FeedStorePrefix $channel
            [pscustomobject]@{ Name = "$prefix/$kind"; Locked = ($kind -eq 'locked'); Dir = (Join-Path (Join-Path $Site $prefix) $kind) }
        }
    })
    $rows = @(foreach ($f in $list.Files) {
        $has = [ordered]@{}
        foreach ($p in $places) { $has[$p.Name] = Get-LockedState $p.Dir $f.Sha }
        # serve.js hands out the first copy it finds and does not hash it.
        $served = 'missing'
        foreach ($p in @($places | Where-Object Locked)) { if ($has[$p.Name] -ne 'missing') { $served = $has[$p.Name]; break } }
        $open = @($places | Where-Object { -not $_.Locked -and $has[$_.Name] -ne 'missing' }).Count
        $odd = @($has.Values | Where-Object { $_ -in 'wrong bytes', 'not read' }).Count
        [pscustomobject]@{ Sha = $f.Sha; Path = $f.Path; Has = $has; Served = $served; Open = $open; Fine = ($served -eq 'right' -and -not $open -and -not $odd) }
    })

    Write-Host ('{0}, commit {1}: {2} locked file(s) in its signed list.' -f $Tag, $list.Commit, $rows.Count)
    Write-Host ''
    Write-Host ('{0,-18}{1,8}{2,14}{3,10}{4,10}' -f 'folder', 'right', 'wrong bytes', 'missing', 'not read')
    foreach ($p in $places) {
        $n = @{ 'right' = 0; 'wrong bytes' = 0; 'missing' = 0; 'not read' = 0 }
        foreach ($r in $rows) { $n[$r.Has[$p.Name]]++ }
        Write-Host ('{0,-18}{1,8}{2,14}{3,10}{4,10}{5}' -f $p.Name, $n['right'], $n['wrong bytes'], $n['missing'], $n['not read'],
            $(if (Test-Path -LiteralPath $p.Dir -PathType Container) { '' } else { '   (no such folder)' }))
    }
    Write-Host ''
    $count = { param([string]$what) @($rows | Where-Object Served -eq $what).Count }
    Write-Host ('A launcher the site lets in gets: {0} right, {1} with wrong bytes, {2} not there, {3} not read.' -f (& $count 'right'), (& $count 'wrong bytes'), (& $count 'missing'), (& $count 'not read'))
    Write-Host ('In an open folder: {0}.' -f @($rows | Where-Object Open).Count)
    $nowhere = @($rows | Where-Object { @($_.Has.Values | Where-Object { $_ -ne 'missing' }).Count -eq 0 }).Count
    Write-Host ('In none of the four folders: {0}.' -f $nowhere)

    $wrong = @($rows | Where-Object { -not $_.Fine })
    Write-Host ''
    if (-not $wrong.Count) { Write-Host 'Every file is in the locked folder with the right bytes, and in no open one.' }
    else {
        Write-Host ('Not as they should be: {0}' -f $wrong.Count)
        foreach ($r in $wrong) {
            Write-Host ('  {0}  {1}' -f $r.Sha, $r.Path)
            Write-Host ('    ' + (@($r.Has.Keys | ForEach-Object { $_ + ': ' + $r.Has[$_] }) -join '; '))
        }
    }
    $unread = @($rows | Where-Object { @($_.Has.Values) -contains 'not read' }).Count
    if ($unread) { Write-Host ''; Write-Host "ENDED 1: $unread file(s) could not be read in every folder, so the counts above are not whole."; return 1 }
    return 0
}

# Dot-sourced by the harness, which wants the functions and not a run.
if ($MyInvocation.InvocationName -eq '.') { return }
exit (Invoke-LockedFilesCheck $Release $SiteDir)
