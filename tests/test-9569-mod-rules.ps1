<#
  test-9569-mod-rules.ps1

      pwsh -NoProfile -File .\tests\test-9569-mod-rules.ps1

  #9569: the record says which mod's files win where two mods put the same
  file (a mod's deployAfter), and a publish makes that the revision's mod
  rules.

  WHY. Revision 7's fourth publish run (29 Dec) stopped in the lay-out:
  mods it adds put files another mod puts too, and no mod rule said which
  copy Vortex keeps. Mod rules were made in Vortex on One, which is retired,
  and the record had no way to give one, so the stop could not be answered.

  It checks:
    S  the record's shape: deployAfter is a list of the record's other file
       ids, in order, each once; ConvertTo-CollectionRecordText writes it
       back as it was read; and the real record names the published
       revision's 11 ordering rules this way
    C  Get-CollectionChangeSet: a deployAfter the published revision has no
       rule for is a ModRule; one it has is nothing; a published rule the
       record leaves out is a problem; a file that moves keeps its rules
    J  nexus-collection.js applyModRule: an "after" rule naming both entries
       by md5 and logical file name, which NexusLayout.Match finds; it stops
       on a rule there already, a rule the other way, itself, and a file the
       revision does not carry
    L  the lay-out's record: New-CollectionRecordFromLayout reads
       layout.json's modRules as deployAfter, and Compare-CollectionRecord
       names a mod whose deployAfter the draft's rules do not give
    P  the path: Publish-CollectionRecord.ps1 hands ModRule to
       New-NexusRevision.ps1 -ModRule, which adds the swaps after the adds,
       and Install-NexusRevision.ps1 writes the rules it deployed by
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}
. (Join-Path $Repo 'scripts/release/CollectionRecord.ps1')
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('tw-9569-modrules-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
try {
    # ---------------------------------------------------------------- S ----
    $base = {
        param($after)
        $m2 = [ordered]@{ modId = 20; fileId = 200; name = 'Two'; plugins = @() }
        if ($null -ne $after) { $m2.deployAfter = $after }
        [pscustomobject][ordered]@{
            version = 1; issue = 9569; what = 'test'; collection = 'abc'; game = 'skyrimspecialedition'; revision = 3
            mods = @([pscustomobject][ordered]@{ modId = 10; fileId = 100; name = 'One'; plugins = @('One.esp') }, [pscustomobject]$m2, [pscustomobject][ordered]@{ modId = 30; fileId = 300; name = 'Three'; plugins = @() })
            plugins = @([pscustomobject][ordered]@{ name = 'One.esp'; master = $false; light = $false; masters = @(); after = @() })
            dropped = @()
        }
    }
    $sp = { param($r) @(Get-CollectionRecordShapeProblems $r | Where-Object { $_ -match 'deployAfter' }) }
    Yes 'S1 a deployAfter of the record''s other files, in order, is good' ((& $sp (& $base @([long]100, [long]300))).Count -eq 0) ((& $sp (& $base @([long]100, [long]300))) -join ' | ')
    Yes 'S2 one naming a file the record does not have is refused' ((& $sp (& $base @([long]999))) -match 'does not have').Count
    Yes 'S3 one naming its own file is refused' ((& $sp (& $base @([long]200))) -match 'its own file').Count
    Yes 'S4 one out of order is refused' ((& $sp (& $base @([long]300, [long]100))) -match 'order').Count
    Yes 'S5 an empty one is refused' ((& $sp (& $base @())) -match 'not a list').Count
    $txt = ConvertTo-CollectionRecordText (& $base @([long]100, [long]300))
    Yes 'S6 the record is written with it' ($txt -match '"name": "Two", "plugins": \[\], "deployAfter": \[100, 300\] \}') $txt
    $real = Read-CollectionRecord (Join-Path $Repo 'records/collection.json')
    $n = @(@($real.mods) | ForEach-Object { @($_.deployAfter | Where-Object { $null -ne $_ }) }).Count
    Yes 'S7 the real record names the 11 ordering rules of the published revision' ($n -eq 11) "$n"
    # A Windows checkout may give the file CRLF line ends; the writer writes LF.
    Yes 'S8 and is written back as it was, line for line' ((ConvertTo-CollectionRecordText $real) -ceq [IO.File]::ReadAllText((Join-Path $Repo 'records/collection.json')).Replace("`r`n", "`n"))

    # ---------------------------------------------------------------- C ----
    $md5 = @{ 100 = ('a' * 32); 200 = ('b' * 32); 300 = ('c' * 32); 301 = ('d' * 32) }
    $ent = { param($mid, $fid) [pscustomobject]@{ name = "mod $mid"; source = [pscustomobject]@{ type = 'nexus'; modId = $mid; fileId = $fid; md5 = $md5[$fid]; logicalFilename = "mod $mid" } } }
    $side = { param($fid) [pscustomobject]@{ fileMD5 = $md5[$fid]; logicalFileName = 'x'; versionMatch = '*' } }
    $col = [pscustomobject]@{
        mods = @((& $ent 10 100), (& $ent 20 200), (& $ent 30 300))
        modRules = @([pscustomobject]@{ type = 'before'; source = (& $side 100); reference = (& $side 300) })
        plugins = @([pscustomobject]@{ name = 'One.esp'; enabled = $true })
        pluginRules = [pscustomobject]@{ plugins = @() }
    }
    $r1 = & $base @([long]100)
    $r1.mods[2] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @([long]100)
    $cs = Get-CollectionChangeSet $r1 $col
    Yes 'C1 a deployAfter with no published rule is a ModRule' ($cs.ModRule.Count -eq 1 -and $cs.ModRule[0].fileId -eq 200 -and (@($cs.ModRule[0].after) -join ',') -eq '100') (ConvertTo-Json @($cs.ModRule) -Compress)
    Yes 'C2 one the published "before" rule gives is nothing more' (-not @($cs.ModRule | Where-Object { $_.fileId -eq 300 }).Count -and -not $cs.Problems.Count) ($cs.Problems -join ' | ')
    Yes 'C3 and the change set is not empty' (-not $cs.Empty)
    Yes 'C4 it is said in a line' ((@(Format-CollectionChangeSet $cs) -join ' | ') -match 'file 200 deploys after file 100')
    $cs2 = Get-CollectionChangeSet (& $base $null) $col
    Yes 'C5 a published rule the record leaves out is a problem' (@($cs2.Problems | Where-Object { $_ -match 'file 300 deploys after file 100' }).Count -eq 1) ($cs2.Problems -join ' | ')
    $r3 = & $base $null
    $r3.mods = @($r3.mods[0], $r3.mods[1], [pscustomobject][ordered]@{ modId = 30; fileId = 301; name = 'Three'; plugins = @(); deployAfter = @([long]100) })
    $cs3 = Get-CollectionChangeSet $r3 $col
    Yes 'C6 a file that moves keeps its rule' (-not $cs3.ModRule.Count -and -not @($cs3.Problems | Where-Object { $_ -match 'deploys after' }).Count -and $cs3.Move.Count -eq 1) ((@($cs3.Problems) + (ConvertTo-Json @($cs3.ModRule) -Compress)) -join ' | ')

    # ---------------------------------------------------------------- J ----
    $js = Join-Path $tmp 'j.js'
    [IO.File]::WriteAllText($js, @'
const nc = require(process.argv[2]);
const mk = () => ({ info: { domainName: 'skyrimspecialedition' }, mods: [
  { name: 'One', source: { type: 'nexus', modId: 10, fileId: 100, md5: 'a'.repeat(32), logicalFilename: 'One' } },
  { name: 'Two', source: { type: 'nexus', modId: 20, fileId: 200, md5: 'b'.repeat(32), logicalFilename: 'Two' } }], modRules: [] });
const out = {};
const c = mk(); const lines = [];
nc.applyModRule(c, { modRule: true, fileId: 200, after: [100] }, lines);
out.rule = c.modRules[0]; out.line = lines[0];
const tryIt = (f) => { try { f(); return ''; } catch (e) { return String(e.message); } };
out.again = tryIt(() => nc.applyModRule(c, { modRule: true, fileId: 200, after: [100] }, []));
out.back = tryIt(() => nc.applyModRule(c, { modRule: true, fileId: 100, after: [200] }, []));
out.self = tryIt(() => nc.applyModRule(mk(), { modRule: true, fileId: 200, after: [200] }, []));
out.none = tryIt(() => nc.applyModRule(mk(), { modRule: true, fileId: 200, after: [999] }, []));
out.swap = tryIt(() => { const d = mk(); nc.applySwaps(d, [{ modRule: true, fileId: 100, after: [200] }]); out.swapped = d.modRules.length; });
process.stdout.write(JSON.stringify(out));
'@)
    $o = (& node $js (Join-Path $Repo 'scripts/release/nexus-collection.js')) | ConvertFrom-Json
    Yes 'J1 the rule says Two deploys after One' ($o.rule.type -eq 'after' -and $o.rule.source.fileMD5 -eq ('b' * 32) -and $o.rule.reference.fileMD5 -eq ('a' * 32)) (ConvertTo-Json $o.rule -Compress)
    Yes 'J2 each side names its entry by logical file name, any version' ($o.rule.source.logicalFileName -eq 'Two' -and $o.rule.reference.versionMatch -eq '*')
    Yes 'J3 it says so in a line' ($o.line -match "Two\tmod rule\t\tdeploys after One") $o.line
    Yes 'J4 a rule there already stops' ($o.again -match 'already deploys after') $o.again
    Yes 'J5 a rule the other way stops' ($o.back -match 'circle') $o.back
    Yes 'J6 a rule to itself stops' ($o.self -match 'itself') $o.self
    Yes 'J7 a file the revision does not carry stops' ($o.none -match '0 entries for Nexus file 999') $o.none
    Yes 'J8 applySwaps applies a modRule swap' (-not $o.swap -and $o.swapped -eq 1) $o.swap

    # ---------------------------------------------------------------- L ----
    $lay = Join-Path $tmp 'lay'
    New-Item -ItemType Directory -Force -Path (Join-Path $lay 'plugins') | Out-Null
    $layout = [ordered]@{
        collection = [ordered]@{ slug = 'abc'; domain = 'skyrimspecialedition'; revision = 3 }
        mods = @([ordered]@{ name = 'One'; modId = 10; fileId = 100 }, [ordered]@{ name = 'Two'; modId = 20; fileId = 200 })
        plugins = @(); pluginRules = @()
        modRules = @([ordered]@{ fileId = 200; after = @(100) })
    }
    [IO.File]::WriteAllText((Join-Path $lay 'layout.json'), (ConvertTo-Json $layout -Depth 6))
    [IO.File]::WriteAllText((Join-Path $lay 'files.txt'), "# files`n")
    $got = New-CollectionRecordFromLayout $lay
    $two = @($got.mods | Where-Object { $_.fileId -eq 200 })[0]
    Yes 'L1 the lay-out''s rules become deployAfter' ((@($two.deployAfter) -join ',') -eq '100') (ConvertTo-Json $two -Compress)
    Yes 'L2 a mod with no rule gets none' (-not (@($got.mods | Where-Object { $_.fileId -eq 100 })[0].PSObject.Properties['deployAfter']))
    $want = [pscustomobject]@{ mods = @([pscustomobject]@{ modId = 10; fileId = 100; plugins = @() }, [pscustomobject]@{ modId = 20; fileId = 200; plugins = @() }); plugins = @() }
    $diff = @(Compare-CollectionRecord $want $got)
    Yes 'L3 a deployAfter the draft has and the record does not is named' (@($diff | Where-Object { $_ -match 'mod/file 20/200: the record says it deploys after files \[\], the draft''s mod rules \[100\]' }).Count -eq 1) ($diff -join ' | ')
    $want.mods[1] | Add-Member -NotePropertyName deployAfter -NotePropertyValue @([long]100)
    Yes 'L4 and the same rules are no difference' (-not @(Compare-CollectionRecord $want $got).Count) (@(Compare-CollectionRecord $want $got) -join ' | ')

    # ---------------------------------------------------------------- P ----
    $pub = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/Publish-CollectionRecord.ps1'))
    Yes 'P1 the publish hands the change set''s mod rules to New-NexusRevision' ($pub -match '\$params\.ModRule = ' -and $pub -match '\$cs\.ModRule')
    $nnr = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/New-NexusRevision.ps1'))
    $iAdd = $nnr.IndexOf('$swaps.Add($sw)'); $iMr = $nnr.IndexOf('modRule = $true')
    Yes 'P2 New-NexusRevision takes -ModRule and adds its swaps after the adds' ($nnr -match '\[string\]\$ModRule' -and $iAdd -gt 0 -and $iMr -gt $iAdd)
    $inst = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/Install-NexusRevision.ps1'))
    Yes 'P3 the lay-out writes the mod rules it deployed by' ($inst -match 'modRules = @\(for' -and $inst -match '\$edges\[\$i\]')
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
