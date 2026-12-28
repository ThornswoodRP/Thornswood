<#
  test-4571-locked-folder.ps1

      pwsh -NoProfile -File tests/test-4571-locked-folder.ps1

  #4571. Check-LockedFiles.ps1, a gate verb that only reads, holds the site's
  locked folders to a Release's signed list. Checked here, on a stand-in site
  folder with a Release of its own:
    1. the gate takes it with -Release and nothing else, as a verb that only
       reads, and it looks in the folders in the order the site does;
    2. it counts and names files that are right, missing, there with other
       bytes, and in an open folder, and says what a launcher would be given;
    3. it changes nothing, and a second run says the same;
    4. it looks at nothing when the list is not the signed one.
  Nothing is downloaded: the harness stands in for the download, and for the
  signature check everywhere but in the check that a bad one is refused.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
$utf8 = New-Object Text.UTF8Encoding($false)
function ShaOf([byte[]]$b) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($b)).ToLowerInvariant() }

# ---- 1. the verb ----------------------------------------------------------------
. (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
$verbs = Read-ThornswoodGateVerbs (Join-Path $repo 'scripts/vps/gate/verbs.json')
function Asked([string]$line) { $r = Test-ThornswoodGateRequest -Line $line -Verbs $verbs; if ($r.Ok) { return ($r.Args -join '|') } else { return 'REFUSED' } }
$asked = Test-ThornswoodGateRequest -Line 'Check-LockedFiles -Release build-1.3.300' -Verbs $verbs
Yes 'the gate runs it with a Release, in the lane for verbs that only read' ($asked.Ok -and $asked.Script -ceq 'scripts/vps/Check-LockedFiles.ps1' -and $asked.Lane -eq 'read' -and ($asked.Args -join '|') -ceq '-Release|build-1.3.300')
Yes 'the gate refuses another tag, a path and any other parameter' ((Asked 'Check-LockedFiles -Release main-build-1.3.300') -eq 'REFUSED' -and
    (Asked 'Check-LockedFiles -Release build-1.3.300/x') -eq 'REFUSED' -and (Asked 'Check-LockedFiles -Release build-1.3.300 -SiteDir x') -eq 'REFUSED')
$serve = [IO.File]::ReadAllText((Join-Path $repo 'site/lib/serve.js'))
Yes 'the site looks in feed/locked and then feed-dev/locked, as the check says' ($serve -match "for \(const ch of \['feed', 'feed-dev'\]\) \{\s+const dir = path\.join\(ROOT, ch, 'locked'\);")

# ---- the stand-in Release and site ------------------------------------------------
. (Join-Path $repo 'scripts/vps/Check-LockedFiles.ps1')
$realRefusal = ${function:Get-LockedCatalogRefusal}
$realSha = ${function:Get-FeedStoreSha}
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-4571-' + [Guid]::NewGuid().ToString('N'))
$published = Join-Path $tmp 'published'
$site = Join-Path $tmp 'site'
$folders = 'feed/locked', 'feed-dev/locked', 'feed/assets', 'feed-dev/assets'
$tag = 'build-1.3.300'

function Save-LockedReleaseFile([string]$Tag, [string]$Name, [string]$To) { Copy-Item -LiteralPath (Join-Path $published $Name) -Destination $To }
function Get-LockedCatalogRefusal([string]$Catalog, [string]$SignedDir) { return '' }

$bytes = @{}; $shaOf = @{}
foreach ($n in 'one', 'two', 'three', 'four') { $bytes[$n] = $utf8.GetBytes("the $n file"); $shaOf[$n] = ShaOf $bytes[$n] }
function Publish([string[]]$names, [string]$saysTag = $tag) {
    New-Item -ItemType Directory -Force -Path $published | Out-Null
    $doc = [ordered]@{ schema = 1; commit = ('a' * 40); files = @(); locked = @($names | ForEach-Object { [ordered]@{ path = "Data/$_.nif"; size = $bytes[$_].Length; sha256 = $shaOf[$_] } }) }
    $list = $utf8.GetBytes(($doc | ConvertTo-Json -Depth 5))
    [IO.File]::WriteAllBytes((Join-Path $published 'game-files.json'), $list)
    $man = [ordered]@{ schema = 1; repo = 'ThornswoodRP/Thornswood'; commit = ('a' * 40); tag = $saysTag; parts = [ordered]@{ game = @([ordered]@{ name = 'game.zip'; sha256 = ('b' * 64) }, [ordered]@{ name = 'game-files.json'; sha256 = (ShaOf $list) }) } }
    [IO.File]::WriteAllText((Join-Path $published 'manifest.json'), ($man | ConvertTo-Json -Depth 6), $utf8)
    [IO.File]::WriteAllText((Join-Path $published 'manifest.cat'), 'not a catalog', $utf8)
}
function Reset-Site {
    if (Test-Path -LiteralPath $site) { Remove-Item -LiteralPath $site -Recurse -Force }
    foreach ($f in $folders) { New-Item -ItemType Directory -Force -Path (Join-Path $site $f) | Out-Null }
}
function Put([string]$folder, [string]$n, [string]$text = '') {
    $b = if ($text) { $utf8.GetBytes($text) } else { $bytes[$n] }
    [IO.File]::WriteAllBytes((Join-Path (Join-Path $site $folder) $shaOf[$n]), $b)
}
function Look([string]$with = $tag) {
    $all = @(Invoke-LockedFilesCheck $with $site 6>&1)
    return [pscustomobject]@{ Code = [int]$all[-1]; Said = (@($all | Select-Object -SkipLast 1 | ForEach-Object { [string]$_ }) -join "`n") }
}
function Row($r, [string]$folder) { return ([regex]::Match($r.Said, '(?m)^' + [regex]::Escape($folder) + '\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)').Groups[1..4].Value -join ',') }
function Named($r, [string]$n) { return $r.Said.Contains($shaOf[$n]) }
function Snapshot { return (@(Get-ChildItem -LiteralPath $site -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName + '|' + $_.LastWriteTimeUtc.Ticks + '|' + (ShaOf ([IO.File]::ReadAllBytes($_.FullName))) }) -join "`n") }
function Leftovers { return @(Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory -Filter 'thornswood-locked-files-*').Count }

try {
    $before = Leftovers
    # ---- 2. what it finds -----------------------------------------------------------
    Publish @('one', 'two', 'three')
    Reset-Site
    foreach ($n in 'one', 'two', 'three') { Put 'feed/locked' $n }
    $r = Look
    Yes 'all of them in one locked folder: right, nothing named, exit 0' ($r.Code -eq 0 -and (Row $r 'feed/locked') -eq '3,0,0,0' -and (Row $r 'feed-dev/locked') -eq '0,0,3,0' -and
        $r.Said.Contains('gets: 3 right, 0 with wrong bytes, 0 not there, 0 not read.') -and $r.Said.Contains('and in no open one.') -and -not (Named $r 'one'))

    Reset-Site
    Put 'feed-dev/locked' 'one'
    Put 'feed/locked' 'two' 'other bytes'
    Put 'feed-dev/locked' 'two'
    Put 'feed/assets' 'three'; Put 'feed-dev/assets' 'three'
    [IO.File]::WriteAllText((Join-Path $site ('feed/locked/' + $shaOf['three'] + '.part')), 'half')
    [IO.File]::WriteAllText((Join-Path $site ('feed/assets/' + ('c' * 64))), 'a file the list does not name')
    $was = Snapshot
    $r = Look
    Yes 'each folder has its own counts, and a half sent file is not one' ((Row $r 'feed/locked') -eq '0,1,2,0' -and (Row $r 'feed-dev/locked') -eq '2,0,1,0' -and (Row $r 'feed/assets') -eq '1,0,2,0' -and (Row $r 'feed-dev/assets') -eq '1,0,2,0')
    Yes 'a file only dev''s locked folder has is one a launcher gets' (-not (Named $r 'one'))
    Yes 'wrong bytes in feed/locked are what a launcher gets, though feed-dev/locked is right' ($r.Said.Contains('gets: 1 right, 1 with wrong bytes, 1 not there, 0 not read.') -and (Named $r 'two'))
    Yes 'a file only the open folders have is named, with what each folder has' ($r.Said.Contains('In an open folder: 1.') -and $r.Said.Contains('In none of the four folders: 0.') -and
        $r.Said.Contains($shaOf['three'] + "  Data/three.nif`n    feed/locked: missing; feed-dev/locked: missing; feed/assets: right; feed-dev/assets: right"))
    Yes 'the counts come before the names' ($r.Said.IndexOf('In an open folder') -lt $r.Said.IndexOf($shaOf['two']) -and $r.Said.IndexOf('In an open folder') -gt 0)
    Yes 'a file the list does not name is not mentioned' (-not $r.Said.Contains('c' * 64))
    Yes 'finding something wrong is not a failed read: exit 0' ($r.Code -eq 0)

    # ---- 3. it changes nothing --------------------------------------------------------
    $again = Look
    Yes 'the site folder is as it was, and a second run says the same' ((Snapshot) -ceq $was -and $again.Said -ceq $r.Said)

    Remove-Item -LiteralPath (Join-Path $site 'feed/locked') -Recurse -Force
    Publish @('four')
    $r = Look
    Yes 'a folder that is not there is said, and a file that is nowhere is counted' ($r.Said -match '(?m)^feed/locked .*\(no such folder\)$' -and $r.Said.Contains('In none of the four folders: 1.') -and (Named $r 'four'))

    # A file that will not open is neither right nor missing.
    Reset-Site
    Put 'feed/locked' 'four'
    function Get-FeedStoreSha([string]$path) { if ($path.Contains($site) -and (Test-Path -LiteralPath $path)) { throw 'held open' } else { return (& $realSha $path) } }
    $r = Look
    Yes 'a file that could not be read is counted as that, and ends 1' ($r.Code -eq 1 -and (Row $r 'feed/locked') -eq '0,0,0,1' -and $r.Said.Contains('ENDED 1'))
    ${function:Get-FeedStoreSha} = $realSha

    # ---- 4. only the signed list ------------------------------------------------------
    $stopped = { param($x) $x.Code -eq 1 -and $x.Said.StartsWith('STOP.') -and -not $x.Said.Contains('feed/locked') }
    [IO.File]::AppendAllText((Join-Path $published 'game-files.json'), ' ')
    $r = Look
    Yes 'a list that is not the one the manifest names stops it' ((& $stopped $r) -and $r.Said.Contains('is not the one its signed manifest names'))
    Publish @('four') 'build-1.3.299'
    $r = Look
    Yes 'a manifest signed for another Release stops it' ((& $stopped $r) -and $r.Said.Contains('signed for another Release'))
    Publish @()
    $r = Look
    Yes 'a Release that names no locked file stops it, and is not called right' ((& $stopped $r) -and $r.Said.Contains('names no locked file'))
    Publish @('four')
    ${function:Get-LockedCatalogRefusal} = $realRefusal
    $r = Look
    Yes 'a catalog that is not signed stops it, by the launcher''s own check' ((& $stopped $r) -and $r.Said.Contains('the signature of build-1.3.300 does not hold: manifest.cat'))
    $r = Look 'build-1.3.300/../x'
    Yes 'a tag that is not a build''s stops it' (& $stopped $r)
    Yes 'nothing it downloaded is left behind' ((Leftovers) -eq $before)
} finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force } }

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
exit 0
