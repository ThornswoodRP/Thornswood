<#
.SYNOPSIS
  Builds the public game archive and the inventory signed by a merge release.

.DESCRIPTION
  The build starts from an empty staging folder (#7876). A normal release
  follows the previous published build and a hotfix follows its live base.
  Both carry the same game part, including its four upstream support files.

    1. Check the original catalog, manifest, game list and archive together.
       Copy just the two Tavern fonts, the platform module and the client
       script. Sync-Client takes the six recorded files from the engine build.
    2. Build-Front.ps1 builds the front from the pinned fork commit and holds
       it to records\front-build.json.
    3. Go.ps1 -Game <root>\Game -SkipServer puts the front, the overlays and
       the plugins in, from this checkout.
    4. Ensure-ShipRequiredData and Save-ShipUiHashedAssets (Ship-Rules.ps1)
       put game\required-data and the front's hashed asset list in, as
       Publish-Update.ps1 does before it packs.
    5. Every file under Game, but *.pdb and the locked files, goes into
       game.zip, and game-files.json lists each with its size and sha256.

  THE LOCKED FILES (#4571, Patrick, 15 Dec 2026). The files the ship root
  builds (Ship-Rules.ps1 Test-ShipLocked: the behaviour files, the bodies and
  the outfits) are part Bethesda's, and go out only from thornswood.net to a
  launcher the site lets in, never on GitHub. Keep their path, size and
  sha256 in the signed game-files.json. The launcher fetches them only
  after sign-in (launcher\app\LockedFiles.cs). A locked file in Game
  stops a release. The approved list comes from the previous signed build
  until the generated inventory replaces it (#10582).
  A locked path is never gone: the launcher would delete what it fetched.
  The zip carries Data/Platform/thornswood-locked.txt, one line a locked
  file (sha256, size, path), so a release that changes only locked files
  still changes the zip's sha256, which is what decides whether a new
  Velopack package is made (MergeRelease.ps1), and launchers are given the
  new list.

  Only the four named support files and this checkout's outputs enter the
  new directory. Debug symbols (*.pdb) stay off the public archive.

  THE ZIP IS THE SAME FOR THE SAME FILES. Entries sorted by path (ordinal),
  forward slashes, one fixed time (2000-01-01), ExternalAttributes = 0, Optimal
  compression, and one name, so the workflow can tell an unchanged game part
  from the zip's sha256 (MergeRelease.ps1) and a rebuild of the same files
  gives the same bytes. The list names the commit and the release it was built
  over, so it differs on every merge and is not what is compared.

  game-files.json:
      { schema: 1, commit, channel: "dev", from: <previous build tag>,
        files:  [ { path: "Data/...", size, sha256 } ],
        gone:   [ { path: "Data/...", value } ],
        locked: [ { path: "Data/...", size, sha256 } ] }

  WHAT IS GONE. On dev the launcher takes the game files out of the Velopack
  package (launcher/app/SyncPackage.cs), so the list also says which files
  the release no longer ships, in a release record's own words (Sync.cs,
  :gone:): "always" for a path taken out of every install, the sha256 of the
  bytes once shipped for a file taken out only while it still has them, and
  any other value for a file of ours left alone once Vortex deploys that
  path. Keep all three kinds across releases. Add each old path at its
  previous hash and subtract the newly shipped paths, locked paths and
  files made locally by the launcher. An installer that skipped a release
  must learn about removals too.

  The job downloads the four public inputs before calling this script.
  Build-Front and Go can fetch their pinned inputs from GitHub and npm.

.PARAMETER Out
  The folder the zip and game-files.json go in. Made when missing.

.PARAMETER Root
  A new or empty folder. The successful build leaves Game and channel.json
  there for Build-SetupFiles.

.PARAMETER PreviousDirectory
  Directory with signed/manifest.json, manifest.cat, game-files.json and
  game.zip as downloaded from PreviousTag.

.PARAMETER PreviousTag
  The channel release selected by the workflow.

.PARAMETER PreviousCommit
  Its original commit, before history mapping for release notes.

.PARAMETER HotfixOf
  Only a hotfix can use another hotfix as its base. Must name PreviousTag.

.PARAMETER PreviousList
  Fixtures only. A previous game-files.json for removal checks with -SkipStage.

.PARAMETER SkipStage
  Tests only. Pack a prepared Game with optional fixture record/locked.json.
  Never writes the completion record used to make setup files.

.EXAMPLE
  ./scripts/release/Build-GameFiles.ps1 -Out $out -Root $root -PreviousDirectory $dir -PreviousTag $tag -PreviousCommit $sha
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Out,
    [string]$Root,
    [string]$Commit,
    [string]$PreviousDirectory,
    [string]$PreviousTag,
    [string]$PreviousCommit,
    [string]$HotfixOf,
    [string]$PreviousList,
    [switch]$SkipStage
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Here = $PSScriptRoot
$RepoDir = (Resolve-Path (Join-Path $Here '..\..')).Path

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Stop-Build([string]$Why) { Write-Host "::error title=Game files::$Why"; Write-Host "STOPPED  $Why"; exit 1 }

if (-not $Commit) { $Commit = "$(git -C $RepoDir rev-parse HEAD)".Trim() }
if ($Commit -notmatch '^[0-9a-f]{40}$') { Stop-Build "the commit '$Commit' is not 40 hex" }
if (-not $Root) { $Root = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('thornswood-game-files-' + [guid]::NewGuid().ToString('N')) }
$game = Join-Path $Root 'Game'

. (Join-Path $Here 'ChannelInventory.ps1')
$from = ''
$prevDoc = $null
$lockedRows = @()
if (-not $SkipStage) {
    if ($PreviousList -or -not $PreviousDirectory -or -not $PreviousTag -or $PreviousCommit -cnotmatch '\A[0-9a-f]{40}\z') {
        Stop-Build 'The previous signed build directory, tag and commit are required.'
    }
    if ((Test-Path -LiteralPath $Root) -and ((Get-Item -LiteralPath $Root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint -or
        -not (Test-Path -LiteralPath $Root -PathType Container) -or (Get-ChildItem -LiteralPath $Root -Force | Select-Object -First 1))) {
        Stop-Build "Use an empty staging folder. $Root is already in use."
    }
    $inventory = Read-ThornswoodChannelInventory -Directory $PreviousDirectory -Tag $PreviousTag -RepoRoot $RepoDir
    if ($inventory.Manifest.commit -cne $PreviousCommit) { Stop-Build "$PreviousTag does not match the selected commit." }
    # The release title can be edited. The original signed manifest is
    # authoritative about whether this is a Main-only hotfix.
    if ($HotfixOf) {
        if ($HotfixOf -cne $PreviousTag) { Stop-Build 'The hotfix must follow its exact live base.' }
    } elseif ($inventory.Manifest.PSObject.Properties['hotfix']) {
        Stop-Build "The signed manifest names $PreviousTag as a hotfix. A regular build cannot inherit it."
    }
    $from = $PreviousTag
    $prevDoc = $inventory.List
    $lockedRows = $prevDoc.locked
    # These files come from this commit's content build. Go copies what
    # exists, so an incomplete build must stop before it looks like a removal.
    . (Join-Path $Here '..\mods\ContentPaths.ps1')
    foreach ($path in Get-ThornswoodBuiltPaths -Repo $RepoDir -NotCommitted) {
        if ($path -match '^game/(?:content/.*\.esp|plugins/.*\.js|ui/.*\.js|data/last-plugin\.recipe)$' -and
            -not (Test-Path -LiteralPath (Join-Path $RepoDir $path) -PathType Leaf)) {
            Stop-Build "The content build is missing $path."
        }
    }
    Copy-ThornswoodChannelSupport $inventory $game
    $dist = Join-Path (& (Join-Path $Here 'Where.ps1') EngineArtifact) 'build\dist\client'
    $global:LASTEXITCODE = 0
    & (Join-Path $Here 'Sync-Client.ps1') -Dist $dist -Game $game -NoPause
    if ($LASTEXITCODE -ne 0) { Stop-Build "The engine artifact does not supply the recorded client." }

    Say 'the front, from the pinned fork commit' 'Cyan'
    try { & (Join-Path $Here 'Build-Front.ps1') }
    catch { Stop-Build ('the front could not be built from the pinned fork commit: ' + $_.Exception.Message) }

    Say 'the front, the overlays and the plugins, from this checkout' 'Cyan'
    $global:LASTEXITCODE = 0
    & (Join-Path $Here 'Go.ps1') -Game $game -SkipServer 6>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { Stop-Build 'Go.ps1 could not find files this repository has (it exits 1 for a tracked file it cannot find); run it alone to see which' }

    try {
        $req = @(Ensure-ShipRequiredData $game $RepoDir)
        if ($req.Count) { Say ('  required data placed: ' + ($req -join ', ')) 'DarkGray' }
        $hashed = @(Save-ShipUiHashedAssets $game)
        Say ("  front hashed assets named by build.js: {0}" -f $hashed.Count) 'DarkGray'
    } catch { Stop-Build $_.Exception.Message }
    foreach ($path in $ShipClientFiles) {
        if (-not (Test-ShipClientRecorded $path (Join-Path $game $path))) { Stop-Build "Missing or changed recorded client file $path." }
    }
} else {
    $fixture = Join-Path $Root 'record/locked.json'
    if (Test-Path -LiteralPath $fixture -PathType Leaf) {
        $lockedRows = (ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($fixture)) $fixture).files
    }
    if ($PreviousList) {
        $prevDoc = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($PreviousList)) $PreviousList
        if ($null -eq $prevDoc -or [int]$prevDoc.schema -ne 1 -or -not $prevDoc.PSObject.Properties['files']) { Stop-Build "$PreviousList is not a game-files.json this reads" }
    }
}

if (-not (Test-Path -LiteralPath $game -PathType Container)) { Stop-Build "there is no game folder at $game" }

# ---- the list and the zip
$listed = (Get-Item -LiteralPath $game).FullName.TrimEnd([IO.Path]::DirectorySeparatorChar)
$entries = New-Object System.Collections.Generic.List[object]
# Keep private metadata separate from the archive.
$locked = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::OrdinalIgnoreCase)
foreach ($l in $lockedRows) {
    $lp = ([string]$l.path).Replace('\', '/')
    $ls = ([string]$l.sha256).ToLowerInvariant()
    if ($ls -notmatch '^[0-9a-f]{64}$' -or -not (Test-ShipLocked $lp)) { Stop-Build "Bad locked inventory entry for $lp." }
    $locked.Add($lp, [ordered]@{ path = $lp; size = [int64]$l.size; sha256 = $ls })
}
foreach ($f in @(Get-ChildItem -LiteralPath $listed -Recurse -File -Force)) {
    $rel = $f.FullName.Substring($listed.Length + 1).Replace('\', '/')
    if ($rel -like '*.pdb') { continue }
    if (-not $SkipStage -and (Test-ShipMadeFromRecipe $rel.Replace('/', '\'))) { Stop-Build "$rel must be built locally from its recipe." }
    if (Test-ShipLocked $rel) {
        if (-not $SkipStage) { Stop-Build "The public game stage unexpectedly contains a locked file." }
        $locked[$rel] = [ordered]@{ path = $rel; size = [int64]$f.Length; sha256 = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
        continue
    }
    $entries.Add([pscustomobject]@{ Path = $rel; Full = $f.FullName; Size = $f.Length })
}
# The locked list as a file of the zip (header, THE LOCKED FILES).
$lockedNote = 'Data/Platform/thornswood-locked.txt'
foreach ($e in @($entries | Where-Object { $_.Path -eq $lockedNote })) { [void]$entries.Remove($e) }
if ($locked.Count) {
    $noteFull = Join-Path $Root 'thornswood-locked.txt'
    [IO.File]::WriteAllText($noteFull, (Get-ThornswoodLockedNote -Files @($locked.Values)), (New-Object Text.UTF8Encoding($false)))
    $entries.Add([pscustomobject]@{ Path = $lockedNote; Full = $noteFull; Size = (Get-Item -LiteralPath $noteFull).Length })
}
if ($entries.Count -eq 0) { Stop-Build "the game folder at $game holds no files" }
# Ordinal, so every machine sorts the same; Sort-Object's culture order is not.
$arr = $entries.ToArray()
[Array]::Sort($arr, [Collections.Generic.Comparer[object]]::Create([Comparison[object]]{ param($a, $b) [string]::CompareOrdinal($a.Path, $b.Path) }))

$seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
foreach ($e in $arr) { if (-not $seen.Add($e.Path)) { Stop-Build "two files in the game folder differ only by case: $($e.Path)" } }

New-Item -ItemType Directory -Force -Path $Out | Out-Null
$zipName = 'game.zip'
$zipPath = Join-Path $Out $zipName
if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression
$fixed = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
$list = New-Object System.Collections.Generic.List[object]
$fs = [IO.File]::Open($zipPath, [IO.FileMode]::CreateNew)
try {
    $zip = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($e in $arr) {
            $sha = (Get-FileHash -LiteralPath $e.Full -Algorithm SHA256).Hash.ToLowerInvariant()
            $z = $zip.CreateEntry($e.Path, [IO.Compression.CompressionLevel]::Optimal)
            $z.LastWriteTime = $fixed
            $z.ExternalAttributes = 0
            $w = $z.Open()
            try { $r = [IO.File]::OpenRead($e.Full); try { $r.CopyTo($w) } finally { $r.Dispose() } } finally { $w.Dispose() }
            $list.Add([ordered]@{ path = $e.Path; size = [int64]$e.Size; sha256 = $sha })
        }
    } finally { $zip.Dispose() }
} finally { $fs.Dispose() }

# ---- what is gone (header, WHAT IS GONE)
$gone = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([StringComparer]::OrdinalIgnoreCase)
if ($prevDoc) {
    if ($prevDoc.PSObject.Properties['gone']) {
        foreach ($g in $prevDoc.gone) {
            $gp = ([string]$g.path).Replace('\', '/')
            $gv = ([string]$g.value).ToLowerInvariant()
            if (-not $gp -or $gv -notmatch '^(?:always|removed|[0-9a-f]{64})$') { Stop-Build "Invalid removal rule for $gp." }
            $gone[$gp] = $gv
        }
    }
    foreach ($kind in 'files','locked') {
        if (-not $prevDoc.PSObject.Properties[$kind]) { continue }
        foreach ($f in $prevDoc.$kind) {
            $fp = ([string]$f.path).Replace('\', '/')
            $fs256 = ([string]$f.sha256).ToLowerInvariant()
            if ($fs256 -notmatch '^[0-9a-f]{64}$') { Stop-Build "The previous build lists $fp without a sha256." }
            $gone[$fp] = $fs256
        }
    }
}
foreach ($e in $arr) { [void]$gone.Remove($e.Path) }
# What the launcher makes or builds on each computer is never gone (#4798),
# whichever list named it: the launcher would delete it at the update and make
# it again at the next Play. Publish-Update.ps1 holds its records to the same.
foreach ($gp in @($gone.Keys)) { if (Test-ShipMadeHere $gp) { [void]$gone.Remove($gp) } }
# Nor is a locked file (THE LOCKED FILES): it is in no zip, and the launcher
# would delete the copy it fetched from the site.
foreach ($gp in @($gone.Keys)) { if ($locked.ContainsKey($gp)) { [void]$gone.Remove($gp) } }
$goneList = New-Object System.Collections.Generic.List[object]
$gonePaths = [string[]]@($gone.Keys)
[Array]::Sort($gonePaths, [StringComparer]::Ordinal)
foreach ($gp in $gonePaths) { if ($gp) { $goneList.Add([ordered]@{ path = $gp; value = $gone[$gp] }) } }

$lockedPaths = [string[]]@($locked.Keys)
[Array]::Sort($lockedPaths, [StringComparer]::Ordinal)
$lockedList = @(foreach ($lp in $lockedPaths) { $locked[$lp] })
$doc = [ordered]@{ schema = 1; commit = $Commit; channel = 'dev'; from = $from; files = $list.ToArray(); gone = $goneList.ToArray(); locked = $lockedList }
$listPath = Join-Path $Out 'game-files.json'
[IO.File]::WriteAllText($listPath, ($doc | ConvertTo-Json -Depth 5 -Compress), (New-Object Text.UTF8Encoding($false)))
if (-not $SkipStage) {
    $source = [ordered]@{ schema = 1; tag = $from; commit = $Commit; sourceCommit = $prevDoc.commit }
    [IO.File]::WriteAllText((Join-Path $Root 'channel.json'), ($source | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false))
}
$mb = (Get-Item -LiteralPath $zipPath).Length / 1MB
Say ("game files: {0} file(s) in {1} ({2:N1} MB), previous channel release {3}" -f $list.Count, $zipName, $mb, $(if ($from) { $from } else { '(none staged)' })) 'Green'
Say ("  {0} path(s) the release no longer ships are listed as gone" -f $goneList.Count) 'DarkGray'
Say ("  {0} locked file(s) named, not zipped: the launcher takes them from thornswood.net" -f $lockedList.Count) 'DarkGray'
exit 0
