<#
  PublishedRevision.ps1

  The change a merge asks of Nexus, built for a pull request's check from the
  published revision records\collection-published.json keeps, with no key
  (#9906). Dot-sourced by Check-CollectionRecord.ps1 after CollectionRecord.ps1:

      . scripts/release/CollectionRecord.ps1
      . scripts/release/PublishedRevision.ps1

  WHY. Three publishes of the 22 Dec 2026 collection change stopped only
  after their merge, one at a time: a new plugin with no load-after rule,
  plugins installed off the Dev collection's list that its draft did not
  know, and a mod carried as two files taken out by its number. The
  publisher's swaps (nexus-collection.js) need the published revision's
  collection.json, which only the Nexus key in the main-only desk
  environment could download, so no pull request ran them.

  THE FILE. records\collection-published.json, which Publish-CollectionRecord.ps1
  writes with the records that follow a publish:

    { "version": 1, "what": "...",
      "collection": "7essxf", "revision": 18,     the records' numbers
      "nexus": "tyfwjk", "nexusRevision": 6,      the collection it is on
      "mods": [ { "modId", "fileId", "plugins" } ], the record of that revision
      "published": { ...its collection.json, as Nexus hands it out... } }

  The swaps are run by published-swaps.js, which calls nexus-collection.js's
  own applySwaps and applyPage. Nothing here is in the path of the
  New-NexusRevision verb, so the publish runs exactly the code it ran.
#>

# A server removal may be staged one revision ahead. Once the old plugin
# has left the published byte list the row is history. Until then, a
# missing receipt would silently discard its reviewed item conversions.
function Get-StagedRemovalProblems($Current, $Bytes, $Saved, $Staged, $Next, $Rows) {
    $was = @($Bytes.plugins | ForEach-Object { [string]$_.name })
    $kept = @($Next.plugins | ForEach-Object { [string]$_.name })
    $seen = @{}
    foreach ($row in @($Rows)) {
        if (-not $row) { continue }
        $name = [string]$row.name
        if ($seen.ContainsKey($name)) { "The removal of $name is listed twice." }
        if ((Test-CollectionName $script:CollectionGameOwn $name) -or $name -ieq 'Thornswood-Last.esp') {
            "$name is not a removable collection plugin."
        }
        $seen[$name] = $row
    }
    $checked = @{}
    foreach ($stop in @($Staged.dropped)) {
        if (-not $stop -or $was -notcontains $stop.name) { continue }
        $name = [string]$stop.name
        if ($Staged.version -ne 1 -or $Staged.collection -cne $Current.collection -or
            $Staged.revision -ne $Current.revision -or $checked.ContainsKey($name)) {
            "The staged removal of $name must appear once for revision $($Current.revision)."
            continue
        }
        $checked[$name] = $true
        if (-not $seen.ContainsKey($name) -or $kept -contains $name) {
            "The staged removal of $name is missing or the next revision still contains it."
            continue
        }
        $files = @($Saved.mods | Where-Object { $_.plugins -contains $name })
        $mod = [string]$seen[$name].mod
        if ($files.Count -ne 1 -or [string]$files[0].modId -ne $mod -or
            [string]$files[0].fileId -notmatch '^[1-9][0-9]*$' -or
            @($Saved.published.mods | Where-Object {
                $_.source.type -eq 'nexus' -and [string]$_.source.modId -eq $mod -and
                [string]$_.source.fileId -eq [string]$files[0].fileId
            }).Count -ne 1) {
            "The staged removal of $name must match its published mod and file."
        }
        if ($stop.PSObject.Properties['becomes'] -and
            ($stop.becomes -isnot [pscustomobject] -or -not @(Get-CollectionKeys $stop.becomes).Count -or
                [string]::IsNullOrWhiteSpace($stop.why))) {
            "The staged conversion for $name needs a mapping and its reason."
        }
    }
}

# What makes the kept file not the one the record follows, or ''.
function Get-CollectionPublishedProblem($R, $Kept) {
    $keys = Get-CollectionKeys $Kept
    foreach ($k in @('collection', 'revision', 'nexus', 'nexusRevision', 'mods', 'published')) {
        if ($keys -notcontains $k) { return "records/collection-published.json has no `"$k`"" }
    }
    if (-not $Kept.published -or -not ((Get-CollectionKeys $Kept.published) -contains 'mods')) { return 'records/collection-published.json keeps no collection.json under "published"' }
    $hasDev = (Get-CollectionKeys $R) -contains 'dev'
    $nx = if ($hasDev) { [string]$R.dev.collection } else { [string]$R.collection }
    $nr = if ($hasDev) { [int]$R.revision - [int]$R.dev.offset } else { [int]$R.revision }
    if ([string]$Kept.collection -ne [string]$R.collection -or [int]$Kept.revision -ne [int]$R.revision) {
        return "records/collection-published.json is revision $($Kept.revision) of $($Kept.collection), and the record follows revision $($R.revision) of $($R.collection); the records that follow a publish bring both"
    }
    if ([string]$Kept.nexus -ne $nx -or [int]$Kept.nexusRevision -ne $nr) {
        return "records/collection-published.json says it is revision $($Kept.nexusRevision) of $($Kept.nexus) on Nexus, and the record's revision $($R.revision) is revision $nr of $nx there"
    }
    return ''
}

# The swaps New-NexusRevision.ps1 builds for the change $Cs on the kept
# revision, in its order, with the record's facts where it reads Nexus or an
# archive. A new archive's md5, size and version are not known here.
# A file's list of what it installs is the one
# the revision gives it now, and a mod taken out with no list brings the
# plugins the record of that revision gives it. Its context (the plugins
# installed off the list, each plugin's master flag and masters) is the
# record's, as New-NexusRevision reads it when the record follows the
# revision, which Get-CollectionPublishedProblem holds.
function Get-CollectionPublishSwaps($R, $Kept, $Cs, $Page) {
    $pub = $Kept.published
    $stand = '0' * 32
    # Vortex identifies each side of a mod rule by archive md5. Give every
    # add and move its own placeholder, distinct from the published ones,
    # or two new files can look like the same dependency (#11185).
    $used = @{}
    foreach ($m in $pub.mods) { if ($m.source.md5) { $used[[string]$m.source.md5] = $true } }
    foreach ($rule in $pub.modRules) {
        if ($rule.source.fileMD5) { $used[[string]$rule.source.fileMD5] = $true }
        if ($rule.reference.fileMD5) { $used[[string]$rule.reference.fileMD5] = $true }
    }
    $archiveHash = {
        $n = $used.Count
        do { $hash = '{0:x32}' -f $n; $n++ } while ($used.ContainsKey($hash))
        $used[$hash] = $true
        $hash
    }
    $swaps = New-Object Collections.Generic.List[object]
    $byFile = @{}
    foreach ($m in @($R.mods)) { $byFile[[string]$m.fileId] = $m }
    $pluginBy = @{}
    foreach ($p in @($R.plugins)) { $pluginBy[([string]$p.name).ToLowerInvariant()] = $p }
    $entryOf = { param($mod, $file) @(@($pub.mods) | Where-Object { $_.source -and [string]$_.source.type -eq 'nexus' -and [string]$_.source.modId -eq [string]$mod -and (-not $file -or [string]$_.source.fileId -eq [string]$file) }) }
    $has = { param($o, $k) $o -and (Get-CollectionKeys $o) -contains $k -and $null -ne $o.$k }
    $listOf = { param($e) if (& $has $e 'hashes') { @(@($e.hashes) | ForEach-Object { [ordered]@{ path = [string]$_.path; md5 = [string]$_.md5 } }) } else { @() } }
    foreach ($mv in @($Cs.Move)) {
        $from = if ((Get-CollectionKeys $mv) -contains 'from' -and $mv.from) { [string]$mv.from } else { '' }
        $e = @(& $entryOf $mv.modId $from) | Select-Object -First 1
        $rm = $byFile[[string]$mv.fileId]
        $sw = [ordered]@{ modId = [string]$mv.modId; fileId = [string]$mv.fileId; version = $(if ($e -and $e.version) { [string]$e.version } else { 'record' }); md5 = (& $archiveHash); fileSize = 0
            logicalFilename = [string]$rm.name; fileExpression = $(if ($e -and (& $has $e.source 'fileExpression')) { [string]$e.source.fileExpression } else { [string]$rm.name }) }
        if ($from) { $sw.from = $from }
        if ($e -and (& $has $e 'patches')) {
            $crcs = [ordered]@{}
            foreach ($pp in $e.patches.PSObject.Properties) { $crcs[$pp.Name] = [string]$pp.Value }
            $sw.patchCrcs = $crcs
        }
        if (@($mv.dropPatch).Count) { $sw.dropPatches = [string[]]@($mv.dropPatch) }
        $list = @(& $listOf $e)
        if ($list.Count) { $sw.hashes = [object[]]$list }
        $swaps.Add($sw)
    }
    foreach ($a in @($Cs.Add)) {
        $rm = $byFile[[string]$a.fileId]
        $pl = @(@($a.plugins) | ForEach-Object {
                $rp = $pluginBy[([string]$_.name).ToLowerInvariant()]
                [ordered]@{ name = [string]$_.name; master = [bool]($rp -and $rp.master); after = [string[]]@(@($_.after) | Where-Object { $_ }) } })
        $sw = [ordered]@{ add = $true; modId = [string]$a.modId; fileId = [string]$a.fileId; version = 'record'; md5 = (& $archiveHash); fileSize = 0
            logicalFilename = [string]$rm.name; name = [string]$rm.name; author = 'record'; category = 'record'; plugins = [object[]]$pl }
        if ((Get-CollectionKeys $a) -contains 'choices') { $sw.choices = $a.choices }
        $swaps.Add($sw)
    }
    foreach ($an in @($Cs.Answers)) { $swaps.Add([ordered]@{ answers = $true; modId = [string]$an.modId; fileId = [string]$an.fileId; choices = $an.choices }) }
    foreach ($ru in @($Cs.Rule)) { $swaps.Add([ordered]@{ rule = $true; name = [string]$ru.name; after = [string[]]@(@($ru.after) | Where-Object { $_ }) }) }
    # Both files must be in the draft before New-NexusRevision applies the rule.
    foreach ($mr in $Cs.ModRule) { $swaps.Add([ordered]@{ modRule = $true; fileId = [long]$mr.fileId; after = [long[]]$mr.after }) }
    foreach ($dp in @($Cs.DropPlugin)) { $swaps.Add([ordered]@{ dropPlugin = $true; modId = [string]$dp.modId; fileId = [string]$dp.fileId; name = [string]$dp.name }) }
    $removals = @(@($Cs.Remove | ForEach-Object { [pscustomobject]@{ ModId = [string]$_; FileId = '' } }) + @($Cs.RemoveFile | ForEach-Object {
                $f = [string]$_; $h = @(@($pub.mods) | Where-Object { $_.source -and [string]$_.source.fileId -eq $f }) | Select-Object -First 1
                [pscustomobject]@{ ModId = $(if ($h) { [string]$h.source.modId } else { '' }); FileId = $f } }))
    $wasPlugins = @{}
    foreach ($m in @($Kept.mods)) { $wasPlugins[[string]$m.fileId] = @($m.plugins) }
    foreach ($rv in $removals) {
        $rmv = [ordered]@{ remove = $true; modId = $rv.ModId }
        if ($rv.FileId) { $rmv.fileId = $rv.FileId }
        $hits = @(& $entryOf $rv.ModId $rv.FileId)
        # More than one entry is the publisher's to refuse, by name.
        if ($hits.Count -eq 1) {
            $e = $hits[0]
            $rmv.fileExpression = if (& $has $e.source 'fileExpression') { [string]$e.source.fileExpression } else { [string]$e.source.logicalFilename }
            if (-not @(& $listOf $e).Count -and -not (& $has $e 'patches')) {
                $dinput = (& $has $e 'details') -and (Get-CollectionKeys $e.details) -contains 'type' -and [string]$e.details.type -eq 'dinput'
                $rmv.hashes = [object[]]@(@($wasPlugins[[string]$e.source.fileId]) | Where-Object { $_ } | ForEach-Object { [ordered]@{ path = $(if ($dinput) { 'Data\' } else { '' }) + [string]$_; md5 = $stand } })
                # The publisher reads a nonempty archive. For a plugin-free
                # entry, model one non-plugin file in this offline check only.
                if (-not $rmv.hashes.Count -and $wasPlugins.ContainsKey([string]$e.source.fileId)) {
                    $rmv.hashes = [object[]]@([ordered]@{ path = 'archive-file.txt'; md5 = $stand })
                }
            }
        }
        $swaps.Add($rmv)
    }
    if (@($Cs.Add).Count -or @($Cs.Rule).Count -or $removals.Count -or @($Cs.DropPlugin).Count) {
        if (@($Cs.Add).Count) {
            $flags = [ordered]@{}
            foreach ($p in @($R.plugins)) { if ($p -and $p.name -and $p.master -is [bool]) { $flags[[string]$p.name] = $p.master } }
            if ($flags.Count) { $swaps.Add([ordered]@{ masterFlags = $flags }) }
        }
        $unlisted = @(@($R.plugins) | Where-Object { $_ -and $_.enabled -eq $false } | ForEach-Object { [string]$_.name })
        if ($unlisted.Count) { $swaps.Add([ordered]@{ unlisted = [string[]]$unlisted }) }
        if ($removals.Count -or @($Cs.DropPlugin).Count) {
            $masters = [ordered]@{}
            foreach ($p in @($R.plugins | Where-Object { $_ -and $_.name })) { $masters[[string]$p.name] = [string[]]@(@($p.masters) | Where-Object { $_ } | ForEach-Object { [string]$_ }) }
            $swaps.Add([ordered]@{ masters = $masters })
        }
    }
    $swaps.Add([ordered]@{ page = $Page; dev = ((Get-CollectionKeys $R) -contains 'dev') })
    return , $swaps.ToArray()
}
