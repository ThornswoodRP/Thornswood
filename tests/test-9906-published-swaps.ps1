<#
  test-9906-published-swaps.ps1

      pwsh -NoProfile -File tests\test-9906-published-swaps.ps1

  #9906: a pull request that changes records\collection.json runs the
  publisher's change on the published revision, with no Nexus key.

  WHY. On 22 Dec 2026 three publishes of one merged collection change
  stopped after their merge, one at a time, each found only by the real run
  on main: a new plugin with no load-after rule, plugins installed off the
  Dev collection's list that its draft did not know, and a mod carried as two
  files taken out by its number. The publisher's swaps (nexus-collection.js)
  need the published revision's collection.json, which only the Nexus key in
  the main-only desk environment could download. records\collection-published.json
  keeps it, written by Publish-CollectionRecord.ps1 with the records that
  follow a publish, and Check-CollectionRecord.ps1 runs the publisher's own
  applySwaps and applyPage on it.

  It checks, on a planted repository, the check run as a child process:
    P0  an unchanged record on its published revision: YES, no change
    P1  a new plugin with no load-after rule: NO in the publisher's words;
        one whose rule misses the end of the list: NO in the publisher's
        words; one that names the end: YES, and the publisher adds it
    P2  on the Dev collection, a new plugin loading after a plugin the
        revision installs off its list: YES; the kept file named by the Dev
        collection's own revision number: NO
    P3  a mod carried as two files taken out whole: NO in the publisher's
        words while the change set takes it out by its number, YES with both
        entries out once it goes file by file (#9905); one of its two files
        taken out: YES
    P4  a kept file of another revision than the record: NO
    P5  no kept file: YES, saying the change was not run on it
    P6  held to a base whose record names a FOMOD file no revision
        published, a move to its successor: YES, as the add the publish
        makes on the published revision (Crash Logger's symbol file 852843,
        archived on 25 Dec 2026 before revision 7 went out); with no kept
        file the base's NO stands
    P7  a change to deployAfter alone and alongside a move and an add:
        show each new ordering, and refuse missing files and cycles (#11185)
    W   Publish-CollectionRecord.ps1 writes the kept file with the records
        that follow a publish, from the published draft's own collection.json

  Builds everything under its own temp folder and removes it.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $Repo 'scripts/release/CollectionRecord.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}
$shell = (Get-Process -Id $PID).Path
$utf8 = New-Object Text.UTF8Encoding($false)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-9906-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

function M($modId, $fileId, $name, [string[]]$plugins) { [pscustomobject][ordered]@{ modId = $modId; fileId = $fileId; name = $name; plugins = @($plugins) } }
function P($name, [bool]$master, [string[]]$after, [bool]$enabled = $true) {
    $p = [pscustomobject][ordered]@{ name = $name }
    if (-not $enabled) { $p | Add-Member -NotePropertyName enabled -NotePropertyValue $false }
    $p | Add-Member -NotePropertyName master -NotePropertyValue $master
    $p | Add-Member -NotePropertyName light -NotePropertyValue ($name -match '\.esl$')
    $p | Add-Member -NotePropertyName masters -NotePropertyValue @('Skyrim.esm')
    $p | Add-Member -NotePropertyName after -NotePropertyValue @($after)
    $p
}

# The record of the published revision. Gamma installs U.esp off the list,
# as revision 6 installs RaceMenuMorphsCBBE.esp, and the servers load it
# (test-5189's C2b shape). Epsilon is one mod carried as two files with no
# plugin, as Engine Fixes' preloader and its main file are (#7524).
function New-Record([switch]$Dev) {
    $r = [pscustomobject][ordered]@{
        version = 1; issue = 5189; what = 'a planted record'; collection = '7essxf'; game = 'skyrimspecialedition'; revision = $(if ($Dev) { 18 } else { 6 })
        mods    = @(
            (M 100 1000 'Alpha' @('A.esm', 'L.esl')),
            (M 200 2000 'Beta' @('B.esp')),
            (M 300 3000 'Gamma' @('C.esp', 'U.esp')),
            (M 500 5000 'Epsilon Preloader' @()),
            (M 500 5001 'Epsilon' @()),
            (M 192001 829844 'Thornswood Content' @('Thornswood-Content.esp'))
        )
        plugins = @(
            (P 'A.esm' $true @()),
            (P 'L.esl' $true @('A.esm')),
            (P 'B.esp' $false @('A.esm')),
            (P 'C.esp' $false @('U.esp', 'B.esp')),
            (P 'Thornswood-Content.esp' $false @('C.esp')),
            (P 'U.esp' $false @('B.esp') $false)
        )
        dropped = @()
    }
    if ($Dev) { $r | Add-Member -NotePropertyName dev -NotePropertyValue ([pscustomobject][ordered]@{ collection = 'tyfwjk'; offset = 12 }) }
    $r
}

# records\collection-published.json for a record: its collection.json as
# Vortex writes it (each entry's source and the files it installs, the
# plugins on the list, their rules in lower case), and the record's mods.
function New-Kept($R) {
    $dev = (Get-CollectionKeys $R) -contains 'dev'
    $mods = @(@($R.mods) | ForEach-Object {
            $hashes = @(@(@($_.plugins) | ForEach-Object { [ordered]@{ path = [string]$_; md5 = ('0' * 32) } }) + @([ordered]@{ path = ('readme-' + $_.fileId + '.txt'); md5 = ('1' * 32) }))
            [ordered]@{ name = $_.name; version = '1.0'; optional = $false; domainName = 'skyrimspecialedition'
                source = [ordered]@{ type = 'nexus'; modId = $_.modId; fileId = $_.fileId; md5 = ('{0:x32}' -f [long]$_.fileId); fileSize = 10; logicalFilename = $_.name; updatePolicy = 'exact'; tag = ('t' + $_.fileId).PadRight(10, 'x').Substring(0, 10) }
                hashes = $hashes; author = 'a'; details = [ordered]@{ category = 'c'; type = '' }; phase = 0 } })
    $listed = @(@($R.plugins) | Where-Object { $_.enabled -ne $false } | ForEach-Object { [ordered]@{ name = $_.name; enabled = $true } })
    $rules = @(@($R.plugins) | Where-Object { @($_.after).Count } | ForEach-Object { [ordered]@{ name = ([string]$_.name).ToLowerInvariant(); after = @(@($_.after) | ForEach-Object { ([string]$_).ToLowerInvariant() }) } })
    [ordered]@{
        version = 1; what = 'a planted published revision'
        collection = [string]$R.collection; revision = [int]$R.revision
        nexus = $(if ($dev) { 'tyfwjk' } else { '7essxf' }); nexusRevision = $(if ($dev) { [int]$R.revision - 12 } else { [int]$R.revision })
        mods = @(@($R.mods) | ForEach-Object { [ordered]@{ modId = $_.modId; fileId = $_.fileId; plugins = @($_.plugins) } })
        published = [ordered]@{
            info = [ordered]@{ name = 'Thornswood'; domainName = 'skyrimspecialedition'; summary = 's'; description = 'd'; installInstructions = '' }
            mods = $mods; modRules = @(); plugins = $listed; pluginRules = [ordered]@{ plugins = $rules; groups = @() }
        }
    }
}

function New-Fixture([string]$name, [scriptblock]$change, [switch]$NoKept, [switch]$Dev) {
    $root = Join-Path $tmp $name
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'records'), (Join-Path $root 'game/data') | Out-Null
    $r = New-Record -Dev:$Dev
    $kept = New-Kept (New-Record -Dev:$Dev)
    $perm = [ordered]@{ version = 1; builtBy = 'planted'; collection = '7essxf'; revision = $r.revision
        mods = @(@(100, 'Alpha', @(1000), @('A.esm', 'L.esl')), @(200, 'Beta', @(2000), @('B.esp')), @(300, 'Gamma', @(3000), @('C.esp', 'U.esp')), @(400, 'Delta', @(4000), @('N.esp')),
            @(500, 'Epsilon', @(5000, 5001), @()), @(192001, 'Thornswood Content', @(829844), @('Thornswood-Content.esp'))) | ForEach-Object {
            [ordered]@{ modId = $_[0]; name = $_[1]; author = 'x'; files = @(@($_[2]) | ForEach-Object { @{ fileId = $_ } }); plugins = @($_[3])
                page = ('https://www.nexusmods.com/skyrimspecialedition/mods/' + $_[0] + '?tab=description'); ours = $true; reading = $null } } }
    $page = [ordered]@{ version = 1; issue = 4537; what = 'a planted page'; collection = '7essxf'; revision = $r.revision; name = 'Thornswood'
        dev = [ordered]@{ name = 'Thornswood Dev'; summary = 'The dev mod list.' }; summary = 'The mod list.'; description = "## The mod list`n`nA planted page."; installInstructions = ''; notSaid = @() }
    $plugins = [ordered]@{ version = 1; builtBy = 'planted'; collection = '7essxf'; revision = $r.revision; plugins = @(
            @($script:CollectionGameOwn + @('A.esm', 'L.esl', 'B.esp', 'U.esp', 'C.esp')) | ForEach-Object { [ordered]@{ name = $_; size = 1; sha256 = ('0' * 64) } }) }
    $last = [ordered]@{ version = 1; loadOrder = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm', '_ResourcePack.esl', 'A.esm', 'L.esl', 'B.esp', 'U.esp', 'C.esp', 'Thornswood-Content.esp') }
    $ctx = [pscustomobject]@{ Record = $r; Kept = $kept }
    if ($change) { & $change $ctx }
    $ctx.Record.mods = @(@($ctx.Record.mods) | Sort-Object { [long]$_.modId }, { [long]$_.fileId })
    [IO.File]::WriteAllText((Join-Path $root 'records/collection.json'), (ConvertTo-CollectionRecordText $ctx.Record), $utf8)
    [IO.File]::WriteAllText((Join-Path $root 'records/collection-permissions.json'), ($perm | ConvertTo-Json -Depth 8), $utf8)
    [IO.File]::WriteAllText((Join-Path $root 'records/collection-plugins.json'), ($plugins | ConvertTo-Json -Depth 6), $utf8)
    [IO.File]::WriteAllText((Join-Path $root 'records/collection-page.json'), ($page | ConvertTo-Json -Depth 6), $utf8)
    [IO.File]::WriteAllText((Join-Path $root 'game/data/last-plugin.json'), ($last | ConvertTo-Json -Depth 4), $utf8)
    if (-not $NoKept) { [IO.File]::WriteAllText((Join-Path $root 'records/collection-published.json'), ($ctx.Kept | ConvertTo-Json -Depth 12), $utf8) }
    return $root
}
function Invoke-Check([string]$root) {
    $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/Check-CollectionRecord.ps1') -Root $root -Record (Join-Path $root 'records/collection.json') 2>&1 | ForEach-Object { "$_" })
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = ($o -join "`n") }
}
# A new mod, Delta, with one plugin and the rule given.
function Add-Delta($c, [string[]]$after) {
    $c.Record.mods = @($c.Record.mods) + @(M 400 4000 'Delta' @('N.esp'))
    # On the list, above the plugins switched off, which go last.
    $on = @(@($c.Record.plugins) | Where-Object { $_.enabled -ne $false })
    $off = @(@($c.Record.plugins) | Where-Object { $_.enabled -eq $false })
    $c.Record.plugins = @($on) + @(P 'N.esp' $false $after) + @($off)
}

try {
    $r = Invoke-Check (New-Fixture 'p0' $null)
    Yes 'P0 an unchanged record on its published revision: YES' ($r.Code -eq 0 -and $r.Out -match 'YES') $r.Out
    Yes 'P0b and it says the publisher has no change to make on it' ($r.Out -match 'published revision 6 of 7essxf: no change') $r.Out

    # 1. A new plugin with no load-after rule (Bowgasm.esp, #9787).
    $r = Invoke-Check (New-Fixture 'p1-none' { param($c) Add-Delta $c @() })
    Yes 'P1 a new plugin with no load-after rule: NO, as the publisher says it' ($r.Code -eq 1 -and $r.Out -match 'N\.esp says nothing to load after, so Vortex and LOOT would place it where they liked') $r.Out
    $r = Invoke-Check (New-Fixture 'p1-tail' { param($c) Add-Delta $c @('C.esp') })
    Yes 'P1b a new plugin whose rule misses the end of the list: NO, as the publisher says it' ($r.Code -eq 1 -and $r.Out -match 'N\.esp must name the tail Thornswood-Content\.esp in its load-after rules') $r.Out
    $r = Invoke-Check (New-Fixture 'p1-good' { param($c) Add-Delta $c @('Thornswood-Content.esp') })
    Yes 'P1c a new plugin that loads after the end of the list: YES, and the publisher adds it' ($r.Code -eq 0 -and $r.Out -match 'Delta, added') $r.Out
    Yes 'P1d no mod rule is added without deployAfter' ($r.Out -notmatch ', mod rule:') $r.Out

    # 2. On the Dev collection the draft knew no plugin installed off the
    # list (CommonClothes.esp after RaceMenuMorphsCBBE.esp). The kept file
    # names the records' revision, and the swaps carry the record's context.
    $r = Invoke-Check (New-Fixture 'p2-dev' { param($c) Add-Delta $c @('U.esp', 'Thornswood-Content.esp') } -Dev)
    Yes 'P2 on Dev, a new plugin loading after one the revision installs off its list: YES, and the publisher adds it' ($r.Code -eq 0 -and $r.Out -match 'Delta, added' -and $r.Out -match 'revision 6 of tyfwjk') $r.Out
    $r = Invoke-Check (New-Fixture 'p2-numbered' { param($c) Add-Delta $c @('U.esp', 'Thornswood-Content.esp'); $c.Kept.revision = 6 } -Dev)
    Yes 'P2b a kept file named by the Dev collection''s own revision number: NO' ($r.Code -eq 1 -and $r.Out -match 'collection-published\.json is revision 6 of 7essxf, and the record follows revision 18') $r.Out

    # 3. A mod carried as two files, taken out whole. Until #9905 the change
    # set took it out by its number, and the publisher takes out one entry
    # for a number, so the publish stopped; since #9905 it goes file by file.
    # Either way the check says what the publish does.
    $gone = New-Record; $gone.mods = @(@($gone.mods) | Where-Object { $_.modId -ne 500 })
    $byNumber = @((Get-CollectionChangeSet $gone ([pscustomobject](New-Kept (New-Record) | ConvertTo-Json -Depth 12 | ConvertFrom-Json)).published).Remove) -contains 500
    $r = Invoke-Check (New-Fixture 'p3-whole' { param($c) $c.Record.mods = @(@($c.Record.mods) | Where-Object { $_.modId -ne 500 }) })
    if ($byNumber) {
        Yes 'P3 a mod carried as two files taken out whole, by its number: NO, as the publisher says it' ($r.Code -eq 1 -and $r.Out -match 'The revision has 2 entries for Nexus mod 500, so there is no one entry to take out') $r.Out
    } else {
        Yes 'P3 a mod carried as two files taken out whole, file by file: YES, and the publisher takes both entries out' ($r.Code -eq 0 -and $r.Out -match 'Epsilon Preloader, removed' -and $r.Out -match 'Epsilon, removed') $r.Out
    }
    $r = Invoke-Check (New-Fixture 'p3-one' { param($c) $c.Record.mods = @(@($c.Record.mods) | Where-Object { $_.fileId -ne 5000 }) })
    Yes 'P3b one of its two files taken out: YES, and the publisher takes that entry out' ($r.Code -eq 0 -and $r.Out -match 'Epsilon Preloader, removed') $r.Out

    # Nemesis on revision 18 has neither a hash list nor any plugins.
    $r = Invoke-Check (New-Fixture 'p3-no-list' { param($c)
        ($c.Kept.published.mods | Where-Object { $_.source.fileId -eq 5000 }).Remove('hashes')
        $c.Record.mods = @($c.Record.mods | Where-Object { $_.fileId -ne 5000 })
    })
    Yes 'P3c removing an archive without plugins or published hashes' ($r.Code -eq 0 -and $r.Out -match 'Epsilon Preloader, removed') $r.Out

    $r = Invoke-Check (New-Fixture 'p4' { param($c) $c.Kept.revision = 5 })
    Yes 'P4 a kept file of another revision than the record: NO' ($r.Code -eq 1 -and $r.Out -match 'collection-published\.json is revision 5 of 7essxf, and the record follows revision 6') $r.Out

    $r = Invoke-Check (New-Fixture 'p5' $null -NoKept)
    Yes 'P5 no kept file: YES, saying the change was not run on the published revision' ($r.Code -eq 0 -and $r.Out -match 'records/collection-published\.json is not here') $r.Out

    # #11185: check what the publisher actually applies. Printing the planned
    # change set alone would miss a rule lost on the way to applySwaps.
    $r = Invoke-Check (New-Fixture 'p7-order' { param($c)
        $c.Record.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(1000, 3000)
        $c.Record.mods[4] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(5000)
    })
    Yes 'P7 deployAfter alone orders multiple files and both files of one mod' ($r.Code -eq 0 -and
        [regex]::Matches($r.Out, ', mod rule:').Count -eq 3 -and
        $r.Out -match 'Beta, mod rule: deploys after Alpha' -and $r.Out -match 'Beta, mod rule: deploys after Gamma' -and
        $r.Out -match 'Epsilon, mod rule: deploys after Epsilon Preloader') $r.Out
    $r = Invoke-Check (New-Fixture 'p7-mixed' { param($c)
        Add-Delta $c @('Thornswood-Content.esp')
        $c.Record.mods[4].fileId = 5002
        $c.Record.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(4000, 5002)
    })
    Yes 'P7b ordering after both an added and a moved archive keeps their identities distinct' ($r.Code -eq 0 -and
        $r.Out -match 'Delta, added: file 4000' -and $r.Out -match 'N\.esp, plugin: after Thornswood-Content\.esp' -and
        $r.Out -match 'Epsilon, source\.fileId: 5001 -> 5002' -and
        $r.Out -match 'Beta, mod rule: deploys after Delta' -and $r.Out -match '(?m)Beta, mod rule: deploys after Epsilon\r?$') $r.Out
    $r = Invoke-Check (New-Fixture 'p7-missing' { param($c)
        $c.Record.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(9999)
    })
    Yes 'P7c a missing file stops the check' ($r.Code -eq 1 -and $r.Out -match 'deployAfter names file 9999, which the record does not have') $r.Out
    $r = Invoke-Check (New-Fixture 'p7-cycle' { param($c)
        $c.Record.mods[0] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(2000)
        $c.Record.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(1000)
    })
    Yes 'P7d the publisher rejects two opposing deployment rules' ($r.Code -eq 1 -and $r.Out -match 'the two rules would go round in a circle') $r.Out
    $r = Invoke-Check (New-Fixture 'p7-no-md5' { param($c)
        $c.Kept.published.mods[0].source.Remove('md5')
        $c.Record.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @(1000)
    })
    Yes 'P7e a published archive with no hash cannot be named in a new mod rule' ($r.Code -eq 1 -and $r.Out -match 'Alpha has no md5 for its archive') $r.Out

    $choices = [pscustomobject]@{ type = 'fomod'; options = @([pscustomobject]@{ name = 'Main'; groups = @([pscustomobject]@{ name = 'Pick'; choices = @([pscustomobject]@{ name = 'Full'; idx = 1 }) }) }) }
    $root = New-Fixture 'p6' { param($c) Add-Delta $c @('Thornswood-Content.esp'); $d = @($c.Record.mods | Where-Object { $_.modId -eq 400 })[0]; $d | Add-Member -NotePropertyName choices -NotePropertyValue $choices }
    $gitOk = $true
    try {
        foreach ($g in @(@('init', '-q'), @('add', '-A'), @('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base'))) { & git -C $root @g 2>&1 | Out-Null; if ($LASTEXITCODE -ne 0) { $gitOk = $false } }
    } catch { $gitOk = $false }
    if ($gitOk) {
        foreach ($f in @('records/collection.json', 'records/collection-permissions.json')) {
            $at = Join-Path $root $f
            $t = [IO.File]::ReadAllText($at)
            $t = if ($f -eq 'records/collection.json') { $t.Replace('"fileId": 4000', '"fileId": 4001') } else { $t -replace '"fileId":\s*4000', '"fileId": 4001' }
            [IO.File]::WriteAllText($at, $t, $utf8)
        }
        $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/Check-CollectionRecord.ps1') -Root $root -Record (Join-Path $root 'records/collection.json') -Base HEAD 2>&1 | ForEach-Object { "$_" }) -join "`n"
        Yes 'P6 a move off a file no revision published: YES, as the add the publish makes' ($LASTEXITCODE -eq 0 -and $o -match 'Delta, added: file 4001' -and $o -match 'against HEAD only, not what the publish makes: mod 400 moves to file 4001 with choices') $o
        [IO.File]::Delete((Join-Path $root 'records/collection-published.json'))
        $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/Check-CollectionRecord.ps1') -Root $root -Record (Join-Path $root 'records/collection.json') -Base HEAD 2>&1 | ForEach-Object { "$_" }) -join "`n"
        Yes 'P6b and with no kept file the base''s NO stands' ($LASTEXITCODE -eq 1 -and $o -match 'NO  mod 400 moves to file 4001 with choices') $o
    } else { Write-Host 'SKIP  P6 needs git' }

    $pub = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/Publish-CollectionRecord.ps1'))
    Yes 'W Publish-CollectionRecord.ps1 writes collection-published.json with the records that follow a publish' ($pub -match "Join-Path \`$Out 'collection-published\.json'")
    Yes 'W2 and makes it with New-CollectionPublished.ps1 from that folder, as it is made from a run''s artifact' ($pub -match "New-CollectionPublished\.ps1'\) -From \`$Out")

    # #9922: the kept file of a revision published before #9923, built from
    # its collection-record artifact as Publish-CollectionRecord.ps1 builds
    # one from -Out.
    . (Join-Path $Repo 'scripts/release/PublishedRevision.ps1')
    foreach ($dev in @($false, $true)) {
        $art = Join-Path $tmp ('artifact-' + $dev)
        New-Item -ItemType Directory -Force -Path $art | Out-Null
        $rec = New-Record -Dev:$dev
        [IO.File]::WriteAllText((Join-Path $art 'collection.json'), (ConvertTo-CollectionRecordText $rec), $utf8)
        $nexusText = ((New-Kept $rec).published | ConvertTo-Json -Depth 12)
        [IO.File]::WriteAllText((Join-Path $art 'nexus-collection.json'), $nexusText, $utf8)
        $root = New-Fixture ('built-' + $dev) $null -NoKept -Dev:$dev
        $made = Join-Path $root 'records/collection-published.json'
        $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/New-CollectionPublished.ps1') -From $art -Out $made 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $k = if (Test-Path -LiteralPath $made) { [IO.File]::ReadAllText($made) | ConvertFrom-Json } else { $null }
        $on = if ($dev) { 'Dev' } else { 'main' }
        Yes "B1 ($on) New-CollectionPublished.ps1 builds the kept file from a collection-record folder" ($LASTEXITCODE -eq 0 -and $k) $o
        Yes "B2 ($on) Get-CollectionPublishedProblem accepts it for the record's revision" ($k -and -not (Get-CollectionPublishedProblem $rec $k)) $(if ($k) { Get-CollectionPublishedProblem $rec $k })
        Yes "B3 ($on) its published is nexus-collection.json as it was" ($k -and (($k.published | ConvertTo-Json -Depth 12 -Compress) -eq ($nexusText | ConvertFrom-Json | ConvertTo-Json -Depth 12 -Compress)))
        $r = Invoke-Check $root
        Yes "B4 ($on) Check-CollectionRecord.ps1 says no change for Nexus on it" ($r.Code -eq 0 -and $r.Out -match 'no change for Nexus') $r.Out
    }
    # The workflow and publisher call the writer inside their own pwsh and
    # read $LASTEXITCODE. Running the writer with -File only checks the
    # shell's process exit code, which can be 0 even without an explicit exit.
    $probe = Join-Path $tmp 'writer-exit.ps1'
    @'
param($Writer, $From, $Out, [int]$PriorExit)
$ErrorActionPreference = 'Stop'
if ($PriorExit) {
    $PSNativeCommandUseErrorActionPreference = $false
    & (Get-Process -Id $PID).Path -NoProfile -Command "exit $PriorExit"
    if ($LASTEXITCODE -ne $PriorExit) { throw "Could not set the prior exit code to $PriorExit" }
} elseif ($null -ne $LASTEXITCODE) {
    throw 'Expected no exit code in a fresh shell'
}
& $Writer -From $From -Out $Out
$code = $LASTEXITCODE
if ($null -eq $code) { Write-Host 'Writer exit code: unset' }
else { Write-Host "Writer exit code: $code" }
if ($code -ne 0) { exit 1 }
exit 0
'@ | Set-Content -LiteralPath $probe
    $writer = Join-Path $Repo 'scripts/release/New-CollectionPublished.ps1'
    foreach ($prior in @(0, 23)) {
        $out = Join-Path $tmp "writer-exit-$prior.json"
        $o = @(& $shell -NoProfile -File $probe -Writer $writer -From $art -Out $out -PriorExit $prior 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $code = $LASTEXITCODE
        $case = if ($prior) { "after exit $prior" } else { 'in a fresh shell' }
        Yes "New-CollectionPublished.ps1 writes the file and returns 0 $case" ($code -eq 0 -and $o -match '(?m)^Writer exit code: 0\r?$' -and (Test-Path -LiteralPath $out -PathType Leaf)) $o
    }
    Remove-Item -LiteralPath (Join-Path $art 'nexus-collection.json')
    $lost = Join-Path $tmp 'lost.json'
    $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/New-CollectionPublished.ps1') -From $art -Out $lost 2>&1 | ForEach-Object { "$_" }) -join "`n"
    Yes 'B5 a folder with no nexus-collection.json stops it, and nothing is written' ($LASTEXITCODE -ne 0 -and $o -match 'has no nexus-collection\.json' -and -not (Test-Path -LiteralPath $lost)) $o
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
