<#
  test-9937-published-records.ps1

      pwsh -NoProfile -File .\tests\test-9937-published-records.ps1

  #9937: ten files name the collection revision the repository is on, and the
  gate holds them to each other. After a publish a person moved nine of them by
  hand; the job made only collection-published.json, whose pull request could
  not pass alone. New-PublishedRecords.ps1 moves all ten.

  This runs it on copies of this repository's own records, as the revision
  after theirs, from a planted collection-record folder:
    1. the publish of what the record asks for: every file is on the new
       revision, the publisher's own check passes with nothing left to
       publish, and the load order is the one the records give;
    2. a change merged after that publish stays: its mod, its page reading and
       its dropped row, and the run says a change waits;
    3. the same artifact again changes nothing;
    4. an artifact two revisions on, a damaged one, or a page with no place for
       the revision stops it with nothing written;
    5. collection-published.json moved alone fails the check, which is why
       they move together;
    6. auto-merge leaves the robot's pull request of these files alone.

  Builds everything under its own temp folder and removes it.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $Repo 'scripts/release/CollectionRecord.ps1')
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}
$shell = (Get-Process -Id $PID).Path
$utf8 = New-Object Text.UTF8Encoding($false)
$files = @('THIRD-PARTY.md', 'docs/COLLECTION-REVISIONS.md', 'records/collection-dropped.json', 'records/collection-modlist.wabbajack', 'records/collection-page.json',
    'records/collection-permissions.json', 'records/collection-plugins.json', 'records/collection-published.json', 'records/collection.json', 'records/load-order.json')
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9937-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

function Json([string]$root, [string]$rel) { return ([IO.File]::ReadAllText((Join-Path $root $rel)) | ConvertFrom-Json) }
function Put([string]$root, [string]$rel, [string]$text) { [IO.File]::WriteAllText((Join-Path $root $rel), $text, $utf8) }
function Bytes([string]$root) { return (@($files | ForEach-Object { $_ + ' ' + (Get-FileHash -LiteralPath (Join-Path $root $_) -Algorithm SHA256).Hash }) -join "`n") }
function New-Root([string]$name) {
    $root = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'records'), (Join-Path $root 'docs'), (Join-Path $root 'game/data') | Out-Null
    foreach ($f in $files + 'records/creation-plugins.json') { Copy-Item -LiteralPath (Join-Path $Repo $f) -Destination (Join-Path $root $f) }
    return $root
}
function Move-Records([string]$root, [string]$from) {
    $out = Join-Path $tmp 'github-output.txt'
    [IO.File]::WriteAllText($out, '')
    $had = $env:GITHUB_OUTPUT
    $env:GITHUB_OUTPUT = $out
    try { $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/New-PublishedRecords.ps1') -From $from -Root $root -Run 123456 -Published '2026-12-29T03:15:00.0000000Z' 2>&1 | ForEach-Object { "$_" }) -join "`n"; $code = $LASTEXITCODE }
    finally { $env:GITHUB_OUTPUT = $had }
    return [pscustomobject]@{ Code = $code; Out = $o; Said = [IO.File]::ReadAllText($out) }
}
function Check([string]$root) {
    $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/Check-CollectionRecord.ps1') -Root $root 2>&1 | ForEach-Object { "$_" }) -join "`n"
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $o }
}
# The order the servers run, which the box's build names, once it is built on
# the records in $root.
function Lay-Order([string]$root) { Put $root 'game/data/last-plugin.json' (([ordered]@{ version = 1; loadOrder = @((Json $root 'records/load-order.json').loadOrder) }) | ConvertTo-Json -Depth 4) }

$now = Json $Repo 'records/collection.json'
$was = [int]$now.revision
$n = $was + 1
$takenOut = @(@($now.dropped) | Where-Object { $_ } | ForEach-Object { [string]$_.name })
$bytesNow = Json $Repo 'records/collection-plugins.json'

# The collection-record folder of revision $rev: what the record asks for.
function New-Artifact([string]$name, [int]$rev) {
    $dir = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $rec = Json $Repo 'records/collection.json'
    $rec.revision = $rev
    $rows = @(@($rec.dropped) | Where-Object { $_ })
    $rec.dropped = @()
    Put $dir 'collection.json' (ConvertTo-CollectionRecordText $rec)
    Put $dir 'dropped.json' (([ordered]@{ collection = $rec.collection; revision = $rev; dropped = $rows }) | ConvertTo-Json -Depth 4)
    # Nexus's own collection.json for it: the entries both keep, and a plain
    # one for each file the record adds.
    $pub = (Json $Repo 'records/collection-published.json').published
    $have = @{}; foreach ($e in @($pub.mods)) { $have[[string]$e.source.fileId] = $e }
    $pub.mods = @(@($rec.mods) | ForEach-Object {
            if ($have.ContainsKey([string]$_.fileId)) { $e = $have[[string]$_.fileId] } else {
                $e = [pscustomobject][ordered]@{ name = $_.name; version = '1'; optional = $false; domainName = $rec.game; author = 'someone'
                    source = [pscustomobject][ordered]@{ type = 'nexus'; modId = $_.modId; fileId = $_.fileId; md5 = ('0' * 32); fileSize = 1; logicalFilename = $_.name; updatePolicy = 'exact' } } }
            # What the entry installs is what the record says it puts in Data.
            if ($e.PSObject.Properties['hashes'] -and @($e.hashes).Count) {
                $keep = @($_.plugins)
                $e.hashes = @(@($e.hashes) | Where-Object { $_.path -notmatch '^[^\\/]+\.es[mpl]$' -or $keep -contains $_.path })
            }
            if ((Get-CollectionKeys $_) -contains 'choices' -and -not ($e.PSObject.Properties['hashes'] -and @($e.hashes).Count)) { $e | Add-Member -NotePropertyName choices -NotePropertyValue $_.choices -Force }
            $e
        })
    $pub.plugins = @(@($rec.plugins) | Where-Object { $_.enabled -ne $false } | ForEach-Object { [ordered]@{ name = $_.name; enabled = $true } })
    $pub.pluginRules.plugins = @(@($rec.plugins) | Where-Object { @($_.after).Count } | ForEach-Object { [ordered]@{ name = ([string]$_.name).ToLowerInvariant(); after = @(@($_.after) | ForEach-Object { ([string]$_).ToLowerInvariant() }) } })
    Put $dir 'nexus-collection.json' ($pub | ConvertTo-Json -Depth 20)
    $size = @{}; foreach ($p in @($bytesNow.plugins)) { $size[[string]$p.name] = $p }
    $lines = @('# sha256, size, file id, path') + @(@($rec.plugins) | ForEach-Object {
            $p = $size[[string]$_.name]
            $(if ($p) { "$($p.sha256)`t$($p.size)" } else { ('ab' * 32) + "`t321" }) + "`t1`tData\$($_.name)" }) + @((('cd' * 32) + "`t9`t1`tData\textures\a.dds"))
    Put $dir 'files.txt' (($lines -join "`r`n") + "`r`n")
    [IO.File]::WriteAllBytes((Join-Path $dir 'collection-modlist.wabbajack'), [byte[]](80, 75, 0, 255, 13, 10, 7))
    return $dir
}

try {
    $art = New-Artifact 'artifact' $n

    # 1. The publish of what the record asks for.
    $root = New-Root 'all'
    $r = Move-Records $root $art
    Yes "1 the records move from revision $was to $n" ($r.Code -eq 0) $r.Out
    $off = @(@('collection.json', 'collection-plugins.json', 'collection-dropped.json', 'collection-permissions.json', 'collection-page.json', 'collection-published.json', 'load-order.json') | Where-Object { [int](Json $root "records/$_").revision -ne $n })
    Yes "1 every record says revision $n" (-not $off.Count) ($off -join ', ')
    $want = Json $Repo 'records/collection.json'; $want.revision = $n; $want.dropped = @()
    Yes '1 the record changes in its revision and what it took out, and nothing else' ([IO.File]::ReadAllText((Join-Path $root 'records/collection.json')) -ceq (ConvertTo-CollectionRecordText $want))
    $d = @(@((Json $root 'records/collection-dropped.json').dropped) | Where-Object { $_ })
    Yes "1 what it took out is in collection-dropped.json, each with why ($($takenOut.Count))" ((@($d | ForEach-Object { $_.name }) -join '|') -ceq ($takenOut -join '|') -and -not @($d | Where-Object { -not $_.why }).Count)
    $rows = @((Json $root 'records/collection-plugins.json').plugins)
    $names = @($rows | ForEach-Object { [string]$_.name })
    $lost = @($script:CollectionGameOwn | Where-Object { $names -notcontains $_ })
    Yes '1 the plugin record keeps the game''s own plugins, which no collection installs' (-not $lost.Count) ($lost -join ', ')
    $theirs = @(@($want.plugins) | ForEach-Object { [string]$_.name } | Where-Object { $script:CollectionOurs -notcontains $_ })
    Yes '1 and has each plugin the revision installs once, and none of ours' ($names.Count -eq $theirs.Count + $script:CollectionGameOwn.Count -and -not @($theirs | Where-Object { $names -notcontains $_ }).Count)
    $old = @{}; foreach ($p in @($bytesNow.plugins)) { $old[[string]$p.name] = "$($p.size) $($p.sha256)" }
    Yes '1 a plugin with the same bytes keeps the same row' (-not @($rows | Where-Object { $old.ContainsKey([string]$_.name) -and $old[[string]$_.name] -cne "$($_.size) $($_.sha256)" }).Count)
    Yes '1 the modlist is the artifact''s, byte for byte' ((Get-FileHash -LiteralPath (Join-Path $root 'records/collection-modlist.wabbajack')).Hash -eq (Get-FileHash -LiteralPath (Join-Path $art 'collection-modlist.wabbajack')).Hash)
    $order = @((Json $root 'records/load-order.json').loadOrder)
    Yes '1 the load order drops what the publish took out' (-not @($takenOut | Where-Object { $order -contains $_ }).Count)
    $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/mods/Set-LoadOrder.ps1') -Repo $root -Check 2>&1 | ForEach-Object { "$_" }) -join "`n"
    Yes '1 and is the order the records give (Set-LoadOrder.ps1 -Check)' ($LASTEXITCODE -eq 0) $o
    $page = [IO.File]::ReadAllText((Join-Path $root 'docs/COLLECTION-REVISIONS.md'))
    $heads = @([regex]::Matches($page, '(?m)^## Revision (\d+)\b') | ForEach-Object { [int]$_.Groups[1].Value })
    Yes "1 the revisions page is on $n and gives every revision to 1, newest first" ($page -match "(?m)^The collection is on revision $n in the repository and revision $($n - $now.dev.offset) on the Dev" -and ($heads -join ',') -eq (@($n..1) -join ','))
    Yes '1 with the publish''s day in Mountain time and its run' ($page.Contains('28 December 2026') -and $page.Contains('actions/runs/123456)'))
    Yes '1 THIRD-PARTY.md names it as the newest published revision' ([IO.File]::ReadAllText((Join-Path $root 'THIRD-PARTY.md')) -match "Revision $n, the newest published revision")
    Lay-Order $root
    $c = Check $root
    Yes '1 Check-CollectionRecord.ps1 passes on it, with no change left for Nexus' ($c.Code -eq 0 -and $c.Out -match "on published revision $n of .*: no change for Nexus") $c.Out
    Yes '1 so it says no change waits' ($r.Said -match "(?m)^revision=$n\r?$" -and $r.Said -match '(?m)^waiting=no\r?$') $r.Said

    # 3. Again.
    $b = Bytes $root
    $r = Move-Records $root $art
    Yes '3 the same artifact again changes nothing' ($r.Code -eq 0 -and (Bytes $root) -ceq $b) $r.Out

    # 2. A change merged after the publish.
    $root = New-Root 'waiting'
    $rec = Json $root 'records/collection.json'
    $rec.mods = @($rec.mods) + [pscustomobject][ordered]@{ modId = 99999999; fileId = 99999999; name = 'A Mod That Waits'; plugins = @() }
    Put $root 'records/collection.json' (ConvertTo-CollectionRecordText $rec)
    $perm = Json $root 'records/collection-permissions.json'
    $reading = [ordered]@{ read = '2026-12-28'; by = 'the test'; collections = 'not stated'; terms = [ordered]@{ 'Upload permission' = 'ask first' } }
    $perm.mods = @($perm.mods) + [pscustomobject][ordered]@{ modId = 99999999; name = 'A Mod That Waits'; author = 'someone'; files = @([ordered]@{ fileId = 99999999; name = 'f'; version = '1' }); plugins = @(); page = 'https://www.nexusmods.com/skyrimspecialedition/mods/99999999?tab=description'; reading = $reading }
    Put $root 'records/collection-permissions.json' ($perm | ConvertTo-Json -Depth 12)
    $r = Move-Records $root $art
    $after = Json $root 'records/collection.json'
    Yes '2 a mod merged after the publish stays in the record' ($r.Code -eq 0 -and [int]$after.revision -eq $n -and @($after.mods | Where-Object { $_.modId -eq 99999999 }).Count -eq 1) $r.Out
    Yes '2 and so does the reading of its page' (@((Json $root 'records/collection-permissions.json').mods | Where-Object { $_.modId -eq 99999999 -and $_.reading.collections -eq 'not stated' }).Count -eq 1)
    Yes '2 the published record does not have it' (-not @((Json $root 'records/collection-published.json').mods | Where-Object { $_.modId -eq 99999999 }).Count)
    Yes '2 and the run says a change waits' ($r.Said -match '(?m)^waiting=yes\r?$') $r.Said
    Lay-Order $root
    $c = Check $root
    Yes '2 Check-CollectionRecord.ps1 passes, and names that mod as what the merge publishes' ($c.Code -eq 0 -and $c.Out -match 'A Mod That Waits, added') $c.Out

    $root = New-Root 'waiting-drop'
    $rec = Json $root 'records/collection.json'
    $rec.dropped = @(@($rec.dropped) | Where-Object { $_ }) + [pscustomobject][ordered]@{ name = 'Waits.esp'; mod = 99999999; why = 'taken out by a change merged after the publish' }
    Put $root 'records/collection.json' (ConvertTo-CollectionRecordText $rec)
    $r = Move-Records $root $art
    Yes '2 a row a later change dropped stays, and the published ones leave' ($r.Code -eq 0 -and (@(@((Json $root 'records/collection.json').dropped) | ForEach-Object { $_.name }) -join '|') -ceq 'Waits.esp') $r.Out
    Yes '2 and is not in collection-dropped.json before it is published' (@(@((Json $root 'records/collection-dropped.json').dropped) | Where-Object { $_ } | ForEach-Object { $_.name }) -notcontains 'Waits.esp')

    # A server can stop loading a plugin before Nexus drops it. The
    # approved exchange lives in the server record, not the publish.
    $root = New-Root 'staged-removal'
    $removed = New-Artifact 'staged-artifact' $n
    $oldPlugins = Json $root 'records/collection-plugins.json'
    $oldPlugins.plugins += [pscustomobject]@{ name = 'OldWells.esp'; sha256 = ('aa' * 32); size = 123 }
    Put $root 'records/collection-plugins.json' ($oldPlugins | ConvertTo-Json -Depth 8)
    $staged = Json $root 'records/collection-dropped.json'
    $staged.dropped += [pscustomobject]@{ name = 'OldWells.esp'; why = 'Replace existing bottles'; becomes = @{ 'abc:OldWells.esp' = 'def:Skyrim.esm' } }
    Put $root 'records/collection-dropped.json' ($staged | ConvertTo-Json -Depth 8)
    $saved = Json $root 'records/collection-published.json'
    $saved.mods += [pscustomobject]@{ modId = 99999998; fileId = 99999997; plugins = @('OldWells.esp') }
    $saved.published.mods += [pscustomobject]@{ source = @{ type = 'nexus'; modId = 99999998; fileId = 99999997 } }
    Put $root 'records/collection-published.json' ($saved | ConvertTo-Json -Depth 32)
    $b = Bytes $root
    $r = Move-Records $root $removed
    Yes 'a publish missing a staged conversion leaves every record untouched' (
        $r.Code -eq 1 -and $r.Out -match 'removal of OldWells\.esp is missing' -and (Bytes $root) -ceq $b) $r.Out
    $gone = Json $removed 'dropped.json'
    $gone.dropped += [pscustomobject]@{ name = 'OldWells.esp'; mod = 99999998; why = 'No bottles'; becomes = @{ 'abc:OldWells.esp' = 'bad:Other.esp' } }
    $row = $gone.dropped[-1]
    $row.mod = 99999996
    Put $removed 'dropped.json' ($gone | ConvertTo-Json -Depth 8)
    $r = Move-Records $root $removed
    Yes 'a removal naming the wrong published mod writes nothing' (
        $r.Code -eq 1 -and $r.Out -match 'OldWells\.esp must match its published mod and file' -and (Bytes $root) -ceq $b) $r.Out
    $row.mod = 99999998
    $gone.dropped += $row
    Put $removed 'dropped.json' ($gone | ConvertTo-Json -Depth 8)
    $r = Move-Records $root $removed
    Yes 'a duplicate receipt cannot duplicate a conversion' (
        $r.Code -eq 1 -and $r.Out -match 'OldWells\.esp is listed twice' -and (Bytes $root) -ceq $b) $r.Out
    $gone.dropped = @($gone.dropped[0..($gone.dropped.Count - 2)])
    Put $removed 'dropped.json' ($gone | ConvertTo-Json -Depth 8)
    $r = Move-Records $root $removed
    $prior = @((Json $root 'records/collection-dropped.json').dropped | Where-Object { $_.name -eq 'OldWells.esp' })
    Yes 'the staged exchange survives publication with the reviewed reason and the published mod number' (
        $r.Code -eq 0 -and $prior.Count -eq 1 -and $prior[0].mod -eq 99999998 -and $prior[0].why -ceq 'Replace existing bottles' -and
        $prior[0].becomes.'abc:OldWells.esp' -ceq 'def:Skyrim.esm') $r.Out
    $root = New-Root 'no-staged-removal'
    Put $root 'records/collection-plugins.json' ($oldPlugins | ConvertTo-Json -Depth 8)
    $r = Move-Records $root $removed
    $plain = @((Json $root 'records/collection-dropped.json').dropped | Where-Object { $_.name -eq 'OldWells.esp' })
    Yes 'a publish cannot invent a save conversion' (
        $r.Code -eq 0 -and $plain.Count -eq 1 -and -not $plain[0].PSObject.Properties['becomes']) $r.Out

    # 4. What stops it.
    $root = New-Root 'stops'
    $b = Bytes $root
    $r = Move-Records $root (New-Artifact 'ahead' ($n + 1))
    Yes '4 an artifact two revisions on stops it, and nothing is written' ($r.Code -eq 1 -and $r.Out -match 'one revision at a time' -and (Bytes $root) -ceq $b) $r.Out
    $bad = New-Artifact 'no-modlist' $n
    [IO.File]::Delete((Join-Path $bad 'collection-modlist.wabbajack'))
    $r = Move-Records $root $bad
    Yes '4 so does one with a file missing' ($r.Code -eq 1 -and $r.Out -match 'has no collection-modlist\.wabbajack' -and (Bytes $root) -ceq $b) $r.Out
    $bad = New-Artifact 'bad-row' $n
    Put $bad 'files.txt' "nothash`t1`t1`tData\A.esp`r`n"
    $r = Move-Records $root $bad
    Yes '4 so does a plugin with no sha256' ($r.Code -eq 1 -and $r.Out -match 'New-CollectionPluginRecord\.ps1 stopped \(exit 1\)' -and (Bytes $root) -ceq $b) $r.Out
    $t = [IO.File]::ReadAllText((Join-Path $root 'THIRD-PARTY.md'))
    Put $root 'THIRD-PARTY.md' ($t.Replace(', the newest published revision', ', a published revision'))
    $b = Bytes $root
    $r = Move-Records $root $art
    Yes '4 so does a page with no place for the revision' ($r.Code -eq 1 -and $r.Out -match 'THIRD-PARTY\.md has 0 places' -and (Bytes $root) -ceq $b) $r.Out

    # 5. Why they move together.
    $root = New-Root 'alone'
    & $shell -NoProfile -File (Join-Path $Repo 'scripts/release/New-CollectionPublished.ps1') -From $art -Out (Join-Path $root 'records/collection-published.json') 2>&1 | Out-Null
    Lay-Order $root
    $c = Check $root
    Yes '5 collection-published.json moved alone fails the check' ($c.Code -eq 1 -and $c.Out -match 'the records that follow a publish bring both') $c.Out

    # 6. Who merges it: auto-merge's own rule, on main's own verb lists.
    $probe = Join-Path $tmp 'judge.js'
    Put $tmp 'judge.js' @'
const path = require('path');
const a = require(path.join(process.argv[2], 'scripts', 'ops', 'Auto-Merge.js'));
const pr = { baseRefName: 'main', headRefName: 'collection-published/run-1', headRefOid: 'x', author: { login: 'thornswood-pin-robot' }, paths: process.argv.slice(3) };
console.log(JSON.stringify(a.judge(pr, 'main', a.boxScripts(process.argv[2]))));
'@
    $o = @(& node $probe $Repo @files 2>&1 | ForEach-Object { "$_" }) -join "`n"
    Yes '6 auto-merge leaves the robot''s pull request of these files for a card' ($LASTEXITCODE -eq 0 -and $o -match '^\[false,' -and $o -match 'records/collection\.json') $o
} finally { [IO.Directory]::Delete($tmp, $true) }

Write-Host "`n$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
