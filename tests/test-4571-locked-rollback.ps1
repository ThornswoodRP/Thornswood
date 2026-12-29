<#
  test-4571-locked-rollback.ps1

      pwsh -NoProfile -File tests/test-4571-locked-rollback.ps1

  #4571. The files the ship root builds are in the site's locked folders and
  never at its open assets. Rollback-Feed.ps1 read and sent them as any other
  file. This runs whole rollbacks, each on a stand-in site of its own:
    1. a rollback works with the locked files in the locked folder alone, and
       puts none of them in the open one;
    2. one that this channel's locked folder lacks is taken from the other
       channel's, or from an older release's open copy, and goes in locked;
    3. one that can be had from nowhere, or only with other bytes, stops the
       rollback with nothing sent;
    4. a pack that is still sent carries none;
    5. a manual feed root can list locked files without staging their bytes.
       A merge release gets their metadata from the signed channel list.
  Nothing connects anywhere, and everything is in its own temp folder.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
$utf8 = New-Object Text.UTF8Encoding($false)
function ShaOf([byte[]]$b) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($b)).ToLowerInvariant() }
function Put([string]$path, [byte[]]$b) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    [IO.File]::WriteAllBytes($path, $b)
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-4571-rollback-' + [Guid]::NewGuid().ToString('N'))
$shell = (Get-Process -Id $PID).Path
$bodyRel = 'Data\meshes\actors\character\character assets\femalebody_0.nif'   # changed by the later release
$sameRel = 'Data\meshes\actors\character\character assets\malebody_0.nif'     # the same in both
$openRel = 'Data\Platform\UI\thornswood-hints.js'
$b = @{ bodyOld = $utf8.GetBytes('the older body'); bodyNew = $utf8.GetBytes('the newer body'); same = $utf8.GetBytes('a body in both')
        openOld = $utf8.GetBytes('the older plugin'); openNew = $utf8.GetBytes('the newer plugin') }
$sha = @{}; foreach ($k in @($b.Keys)) { $sha[$k] = ShaOf $b[$k] }
$lockedShas = @($sha.bodyOld, $sha.bodyNew, $sha.same)
function Entry([string]$k) { return ('{0}:{1}' -f $b[$k].Length, $sha[$k]) }

# A dev feed on release two, with release one before it.
function New-Site([string]$minLauncher = '2026.1102.716') {
    $script:site = Join-Path $tmp ('site-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    $ptrs = @(foreach ($r in @(@('20261204-195230-dev', 'New'), @('20261201-120000-dev', 'Old'))) {
        $m = [ordered]@{ ':record:files' = '1'; $openRel = (Entry ('open' + $r[1])); $bodyRel = (Entry ('body' + $r[1])); $sameRel = (Entry 'same') }
        $rec = $utf8.GetBytes(($m | ConvertTo-Json))
        $s = ShaOf $rec
        Put (Join-Path $site "feed-dev/assets/$s") $rec
        if ($r[1] -eq 'New') { Put (Join-Path $site 'feed-dev/published.json') $rec }
        [ordered]@{ id = $r[0]; sha256 = $s; url = "https://thornswood.net/feed-dev/assets/$s"; entries = 3 }
    })
    $feed = [ordered]@{ launcherVersion = $minLauncher; minLauncher = $minLauncher; packs = @(); news = @(); baseline = $ptrs[0] }
    Put (Join-Path $site 'feed-dev/version/00000001.json') $utf8.GetBytes(($feed | ConvertTo-Json -Depth 5 -Compress))
    $list = @($ptrs | ForEach-Object { $o = [ordered]@{}; foreach ($k in $_.Keys) { $o[$k] = $_[$k] }; $o['lastPack'] = ''; $o })
    Put (Join-Path $site 'feed-dev/releases.json') $utf8.GetBytes((ConvertTo-Json -InputObject $list -Depth 4))
    foreach ($k in 'openOld', 'openNew') { Put (Join-Path $site ('feed-dev/assets/' + $sha[$k])) $b[$k] }
}
function At([string]$folder, [string]$k, [string]$other = '') { Put (Join-Path $site ($folder + '/' + $sha[$k])) $(if ($other) { $utf8.GetBytes($other) } else { $b[$k] }) }
function Has([string]$folder, [string]$k) { $p = Join-Path $site ($folder + '/' + $sha[$k]); return ((Test-Path -LiteralPath $p) -and (ShaOf ([IO.File]::ReadAllBytes($p))) -ceq $sha[$k]) }
function Open-Locked { return @(foreach ($f in 'feed/assets', 'feed-dev/assets') { foreach ($s in $lockedShas) { if (Test-Path -LiteralPath (Join-Path $site "$f/$s")) { "$f/$s" } } }) }
function Snapshot { return (@(Get-ChildItem -LiteralPath $site -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName + '|' + (ShaOf ([IO.File]::ReadAllBytes($_.FullName))) }) -join "`n") }
function Roll {
    $w = Join-Path $tmp ('work-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $out = (& $shell -NoProfile -NonInteractive -File (Join-Path $repo 'scripts/release/Rollback-Feed.ps1') -Channel dev -Back 1 -NoPause -SiteDir $site -WorkDir (Join-Path $w 'pack') -ReleaseDir (Join-Path $w 'feed') 2>&1 | Out-String); $code = $LASTEXITCODE }
    finally { $ErrorActionPreference = $old }
    return [pscustomobject]@{ Code = $code; Out = $out }
}
function Said($r) { if ($r.Code -ne 0) { Write-Host $r.Out } }
function Feed { $f = @(Get-ChildItem -LiteralPath (Join-Path $site 'feed-dev/version') -File | Sort-Object Name)[-1]; return ([IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json) }
function Feed-Record { $s = [string](Feed).baseline.sha256; return ([IO.File]::ReadAllText((Join-Path $site "feed-dev/assets/$s")) | ConvertFrom-Json -AsHashtable) }

try {
    # ---- 1. in the locked folder alone ----------------------------------------------
    New-Site
    foreach ($k in 'bodyOld', 'bodyNew', 'same') { At 'feed-dev/locked' $k }
    $r = Roll; Said $r
    Yes 'a rollback works with every locked file in the locked folder alone' ($r.Code -eq 0)
    $rec = Feed-Record
    Yes '  the feed names the older release''s files, locked and open' ($rec[$bodyRel] -ceq (Entry 'bodyOld') -and $rec[$openRel] -ceq (Entry 'openOld') -and $rec[$sameRel] -ceq (Entry 'same') -and $rec[':record:files'] -eq '1')
    Yes '  and no locked file went to an open folder' (@(Open-Locked).Count -eq 0)

    # ---- 2. found elsewhere ------------------------------------------------------------
    New-Site
    At 'feed-dev/locked' 'bodyNew'; At 'feed/locked' 'bodyOld'; At 'feed/locked' 'same'
    $r = Roll; Said $r
    Yes 'what this channel''s locked folder lacks comes from the other channel''s, changed or not' ($r.Code -eq 0 -and (Has 'feed-dev/locked' 'bodyOld') -and (Has 'feed-dev/locked' 'same') -and @(Open-Locked).Count -eq 0)

    New-Site
    At 'feed-dev/locked' 'bodyNew'; At 'feed-dev/assets' 'bodyOld'; At 'feed-dev/assets' 'same'
    $r = Roll; Said $r
    Yes 'an older release''s file that only the open folder has goes into the locked one' ($r.Code -eq 0 -and (Has 'feed-dev/locked' 'bodyOld') -and (Has 'feed-dev/locked' 'same'))

    # ---- 3. not to be had ----------------------------------------------------------------
    # The file that changed is where the rollback before #10684 looked, so that
    # one got to its end, sent the record and said it was done.
    New-Site
    At 'feed-dev/locked' 'bodyNew'; At 'feed-dev/assets' 'bodyOld'
    $was = Snapshot
    $r = Roll
    Yes 'a locked file both releases name and no folder has stops it, with nothing sent' ($r.Code -eq 1 -and $r.Out.Contains('1 locked file(s) of 20261201-120000-dev are in no folder of the site') -and (Snapshot) -ceq $was)

    New-Site
    At 'feed-dev/locked' 'bodyNew'; At 'feed-dev/locked' 'same'; At 'feed-dev/locked' 'bodyOld' 'other bytes'
    $was = Snapshot
    $r = Roll
    Yes 'so does one that is there only with other bytes' ($r.Code -eq 1 -and $r.Out.Contains('Nothing was sent') -and (Snapshot) -ceq $was)

    # ---- 4. a feed that still carries packs ---------------------------------------------
    New-Site '1.0.0'
    foreach ($k in 'bodyOld', 'bodyNew', 'same') { At 'feed-dev/locked' $k }
    $r = Roll; Said $r
    $packs = @((Feed).packs)
    $names = @()
    if ($packs.Count -eq 1) {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $z = [IO.Compression.ZipFile]::OpenRead((Join-Path $site ('feed-dev/assets/' + $packs[0].sha256)))
        try { $names = @($z.Entries | ForEach-Object { $_.FullName }) } finally { $z.Dispose() }
    }
    Yes 'a pack that is sent carries the open file and no locked one' ($r.Code -eq 0 -and $names -ccontains 'game/Data/Platform/UI/thornswood-hints.js' -and @($names | Where-Object { $_ -like '*femalebody_0.nif' }).Count -eq 0 -and @(Open-Locked).Count -eq 0)

    # ---- 5. a manual feed root and a merge release --------------------------------------------
    New-Site
    $clientRec = Join-Path $tmp 'client-build.json'
    Put $clientRec $utf8.GetBytes((@{ forkCommit = 'b6c76e45'; files = @{ $openRel = @{ sha256 = $sha.openNew; bytes = $b.openNew.Length } } } | ConvertTo-Json -Depth 4))
    $root = Join-Path $tmp 'root'
    $out = (& $shell -NoProfile -NonInteractive -File (Join-Path $repo 'scripts/release/New-FeedRoot.ps1') -Channel dev -Root $root -SiteDir $site -ClientRecord $clientRec -EngineDist (Join-Path $tmp 'none') -Locked Skip 2>&1 | Out-String)
    $code = $LASTEXITCODE
    if ($code -ne 0) { Write-Host $out }
    $listed = @()
    if ($code -eq 0) { $listed = @(([IO.File]::ReadAllText((Join-Path $root 'record/locked.json')) | ConvertFrom-Json).files | ForEach-Object { $_.sha256 }) }
    Yes 'a manual feed root lists the locked files with no copy of them anywhere' ($code -eq 0 -and $listed.Count -eq 2 -and $listed -ccontains $sha.bodyNew -and $listed -ccontains $sha.same)
    # test-7876-channel-inventory.ps1 builds both kinds of merge release and opens their zips.
    $build = [IO.File]::ReadAllText((Join-Path $repo 'scripts/release/Build-GameFiles.ps1'))
    Yes 'a merge release takes the locked list from the signed channel inventory' (
        [regex]::Matches($build, '(?m)^\s*\$inventory\s*=\s*Read-ThornswoodChannelInventory\b').Count -eq 1 -and
        $build -match '(?m)^\s*\$prevDoc\s*=\s*\$inventory\.List\b' -and
        $build -match '(?m)^\s*\$lockedRows\s*=\s*\$prevDoc\.locked\b')
    Yes 'a merge release needs no website feed or locked asset' ($build -notmatch 'New-FeedRoot|Feed-Store|Get-FeedAssetFile|Read-SiteFeed')
} finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force } }

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
exit 0
