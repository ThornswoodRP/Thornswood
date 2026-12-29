# Offline fixtures for the verified layout's server order and publish files.
# Never run the scripts that talk to Nexus or GitHub.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'scripts/release/CollectionRecord.ps1')
$root = Join-Path ([IO.Path]::GetTempPath()) ('ts-5189-handoff-' + [guid]::NewGuid())
$records = Join-Path $root 'records'
$null = New-Item -ItemType Directory -Path $records
$path = Join-Path $records 'load-order.json'
$old = @($script:CollectionBaseMasters) + @('Old.esp', 'CBBE.esp', 'Thornswood-Last.esp')
$want = [pscustomobject]@{ collection = '7essxf'; game = 'skyrimspecialedition'; revision = 11; dropped = @(@{name='Old.esp'}) }
$got = [pscustomobject]@{ collection = '7essxf'; game = 'skyrimspecialedition'; revision = 12; plugins = @(
    @{name='New.esm';master=$true}, @{name='New.esp';master=$false}, @{name='CBBE.esp';master=$false;enabled=$false}, @{name='Unused.esp';master=$false;enabled=$false}
) }
$expected = @($script:CollectionBaseMasters) + @('New.esm', 'CBBE.esp', 'New.esp', 'Thornswood-Last.esp')
$passed = 0
function Refuses($label, $reason) {
    $why = ''
    try { $null = Get-PublishedCollectionOrderText $root $want $got 12 } catch { $why = $_.Exception.Message }
    if ($why -notlike "*$reason*") { throw "${label}: expected $reason, got $why" }
    Write-Host "PASS $label"
    $script:passed++
}
try {
    Refuses 'missing server order stops the handoff' 'load-order.json'
    [IO.File]::WriteAllText($path, (Format-ThornswoodLoadOrderRecord -Slug '7essxf' -Revision 10 -Order $old))
    Refuses 'stale server order stops the handoff' 'revision 11'
    [IO.File]::WriteAllText($path, (Format-ThornswoodLoadOrderRecord -Slug '7essxf' -Revision 11 -Order $old))
    $got.revision = 13
    Refuses 'a different layout revision stops the handoff' 'verified layout'
    $got.revision = 12; $got.collection = 'other'
    Refuses 'a different collection stops the handoff' 'verified layout'
    $got.collection = '7essxf'
    $before = (Get-FileHash -LiteralPath $path).Hash
    # The snapshot reader also runs on old artifacts. It must reject a
    # changed file from the same draft and a file from another revision.
    $art = Join-Path $root 'handoff'
    $null = New-Item -ItemType Directory -Path $art
    $json = Join-Path $art 'nexus-collection.json'
    $layout = Join-Path $art 'layout.json'
    $raw = '{"mods":[{"source":{"type":"nexus","modId":2,"fileId":3}}]}'
    $record = '{"collection":"main","game":"game","revision":15,"dev":{"collection":"dev","offset":12},"mods":[{"modId":2,"fileId":3}]}'
    [IO.File]::WriteAllText((Join-Path $art 'collection.json'), $record)
    [IO.File]::WriteAllText($json, $raw)
    $identity = @{slug='main';revision=15;domain='game';sourceSlug='dev';sourceRevision=3;jsonSha256=(Get-FileHash -LiteralPath $json).Hash}
    function Snapshot($label, $expected) {
        [IO.File]::WriteAllText($layout, (@{collection=$identity} | ConvertTo-Json))
        $dest = Join-Path $root 'snapshot.json'
        & (Join-Path $repo 'scripts/release/New-CollectionPublished.ps1') -From $art -Out $dest
        if (($LASTEXITCODE -eq 0) -ne $expected -or (Test-Path -LiteralPath $dest) -ne $expected) { throw $label }
        if ($expected) {
            $kept = [IO.File]::ReadAllText($dest) | ConvertFrom-Json
            if ($kept.nexus -cne 'dev' -or $kept.nexusRevision -ne 3 -or $kept.published.mods[0].source.fileId -ne 3) { throw $label }
            Remove-Item -LiteralPath $dest
        }
        Write-Host "PASS $label"
        $script:passed++
    }
    Snapshot 'the draft and the records use their own numbering' $true
    [IO.File]::WriteAllText($json, $raw + ' ')
    Snapshot 'a changed collection file with the same mods is refused' $false
    [IO.File]::WriteAllText($json, $raw)
    $identity.sourceRevision = 4
    Snapshot 'another Dev revision is refused' $false
    $identity.sourceRevision = 3
    $identity.slug = 'other'
    Snapshot 'another collection is refused' $false
    $identity.slug = 'main'
    $identity.Remove('jsonSha256')
    Snapshot 'a new receipt without its digest is refused' $false
    $identity.Remove('sourceSlug')
    $identity.Remove('sourceRevision')
    Snapshot 'an older receipt without a digest can still be read' $true
    [IO.File]::WriteAllText($json, $raw.Replace('"fileId":3', '"fileId":4'))
    Snapshot 'an old receipt with the wrong file is refused' $false

    # Do not let an unreadable release or a board API error suppress the
    # artifact or turn the publish red. The revision check retries hourly.
    $wf = [IO.File]::ReadAllText((Join-Path $repo '.github/workflows/collection-record.yml'))
    $upload = $wf.IndexOf('uses: actions/upload-artifact@')
    $issue = $wf.IndexOf('Check-CollectionRevisions.ps1 -Issue', $wf.IndexOf('jobs:'))
    $board = $wf.IndexOf('id: board')
    $report = $wf.IndexOf("if: steps.board.outcome == 'failure'")
    if ($upload -lt 0 -or $upload -gt $board -or $board -gt $issue -or $issue -gt $report -or
        $wf -notmatch 'if-no-files-found: error' -or $wf.Substring(0, $upload).Contains('continue-on-error: true') -or
        -not $wf.Substring($board, $issue-$board).Contains('continue-on-error: true') -or
        -not $wf.Substring($issue, $report-$issue).Contains('exit $LASTEXITCODE')) { throw 'The required upload must precede an independent board check' }
    $summary = $env:GITHUB_STEP_SUMMARY; $prior = $env:REVISION
    try {
        $env:GITHUB_STEP_SUMMARY = Join-Path $root 'summary.md'; $env:REVISION = '12'
        $run = $wf.Substring($wf.IndexOf('run: |', $report)+6)
        $annotation = & ([scriptblock]::Create($run)) 6>&1
        if ("$annotation" -notmatch '::error::.*revision 12' -or [IO.File]::ReadAllText($env:GITHUB_STEP_SUMMARY) -notmatch 'failed.*collection-revision\.yml') {
            throw 'A failed board check must report the revision and how to retry it'
        }
    } finally { $env:GITHUB_STEP_SUMMARY = $summary; $env:REVISION = $prior }
    Write-Host 'PASS publication keeps its required artifact before a separately reported board failure'
    $script:passed++
    # Exercise the two statements that retain the input and no other part
    # of the installer. In particular, there is no network or game folder.
    $installer = [IO.File]::ReadAllText((Join-Path $repo 'scripts/release/Install-NexusRevision.ps1'))
    $keep = @(([scriptblock]::Create($installer)).Ast.FindAll({
        param($node)
        $node -is [Management.Automation.Language.IfStatementAst] -and $node.Clauses[0].Item1.Extent.Text -eq '$KeepCollection'
    }, $true))
    $read = $installer.IndexOf('[Thornswood.Layout.NexusLayout]::ReadCollection($cj)')
    if ($keep.Count -ne 2 -or $keep[0].Extent.StartOffset -gt $read -or $keep[1].Extent.StartOffset -lt $read) { throw 'The digest must identify the collection the layout read' }
    $KeepCollection = $true; $Record = $lay = Join-Path $root 'layout'
    $cj = Join-Path $root 'archive.json'; $Slug = 'dev'; $Revision = 3
    [IO.File]::WriteAllText($cj, $raw)
    $layoutRecord = [ordered]@{collection=[ordered]@{
        slug='7essxf';revision=12;domain='skyrimspecialedition'
        status='draft';revisionId='900003';archiveSize=123;archiveMd5=('a' * 32)
    }}
    foreach ($node in $keep) { . ([scriptblock]::Create($node.Extent.Text)) }
    [IO.File]::WriteAllText((Join-Path $lay 'layout.json'), ($layoutRecord | ConvertTo-Json))
    foreach ($file in 'files.txt','plugins.txt','loadorder.txt','thornswood.wabbajack') { [IO.File]::WriteAllText((Join-Path $lay $file), '# fixture') }
    $source = [IO.File]::ReadAllText((Join-Path $repo 'scripts/release/Publish-CollectionRecord.ps1'))
    $plan = [regex]::Match($source, '\$rebuildOrder = Get-PublishedCollectionOrderText[^\r\n}]+')
    $publish = $source.IndexOf('Head "Publishing revision $draft"')
    $prepare = $source.LastIndexOf('try {', $source.IndexOf('Join-Path $Out ''load-order.json'''))
    if (-not $plan.Success -or -not $source.Contains('KeepCollection = $true') -or $prepare -lt $plan.Index -or
        $publish -lt $prepare -or $source.Substring($prepare).Contains('Receive-NexusRevisionArchive')) { throw 'Do not fetch a second archive after verification' }
    # The extracted publish stage invokes New-CollectionPublished.ps1 relative to $Here.
    # Capture the real script folder before pointing $Repo at the fixture.
    $Here = Join-Path $repo 'scripts/release'
    $Repo = $root; $draft = 3; $draftRec = 12; $Out = Join-Path $root 'artifact'; $utf8 = [Text.UTF8Encoding]::new($false)
    $null = New-Item -ItemType Directory -Path $Out
    $hasDev = $true; $nx = $Slug
    $want | Add-Member -NotePropertyName dev -NotePropertyValue @{collection=$nx;offset=9}
    $got | Add-Member -NotePropertyName mods -NotePropertyValue @(@{modId=2;fileId=3;name='Fake';plugins=@()})
    . ([scriptblock]::Create($plan.Value))
    # Execute the publisher's final block with an in-memory publish stand-in.
    $stages = [scriptblock]::Create($source.Substring($prepare, $source.LastIndexOf('exit 0') - $prepare))
    function Say {}
    function Head {}
    function Stop-Record($why) { throw $why }
    function Invoke-RecordStep($name, $p) {
        if ($name -ne 'New-NexusRevision' -or $p.Publish -ne 3 -or $p.Slug -cne 'dev') { throw 'Wrong publish target' }
        if (-not $p.VerifiedLayout -or [IO.File]::ReadAllText($p.VerifiedLayout) -cne [IO.File]::ReadAllText((Join-Path $lay 'layout.json'))) {
            throw 'The final publish must check the draft against the verified layout'
        }
        foreach ($file in 'nexus-collection.json','collection-published.json','load-order.json','last-rebuild.txt','collection-modlist.wabbajack') {
            if (-not (Test-Path -LiteralPath (Join-Path $Out $file) -PathType Leaf)) { throw "Missing $file at publish" }
        }
        $script:calls++
        return $resultCode
    }
    $script:calls = 0; $script:OnNexus = [Collections.Generic.List[string]]::new()
    $outputBefore = $env:GITHUB_OUTPUT
    try {
        $env:GITHUB_OUTPUT = Join-Path $root 'signal.txt'
        $resultCode = 0
        $copy = Join-Path $lay 'nexus-collection.json'
        [IO.File]::AppendAllText($copy, ' ')
        $why = ''; try { & $stages } catch { $why = $_.Exception.Message }
        if ($why -notlike '*Could not keep its records*' -or $script:calls -ne 0 -or (Test-Path $env:GITHUB_OUTPUT)) { throw 'A broken receipt reached publish' }
        Write-Host 'PASS a changed draft never reaches publication'
        $script:passed++
        [IO.File]::Copy($cj, $copy, $true)
        $resultCode = 1
        $why = ''; try { & $stages } catch { $why = $_.Exception.Message }
        if ($why -notlike '*-Publish 3 stopped*' -or $script:calls -ne 1 -or (Test-Path $env:GITHUB_OUTPUT)) { throw "Failed publish signalled a revision ($why)" }
        Write-Host 'PASS a failed publish leaves no signal'
        $script:passed++
        $resultCode = 0
        & $stages
        if ($script:calls -ne 2 -or [IO.File]::ReadAllText($env:GITHUB_OUTPUT).Trim() -cne 'published=12') { throw 'Wrong published revision' }
        Write-Host 'PASS only a confirmed publish signals its record revision'
        $script:passed++
    } finally { $env:GITHUB_OUTPUT = $outputBefore }
    $text = [IO.File]::ReadAllText((Join-Path $Out 'load-order.json'))
    $result = $text | ConvertFrom-Json
    if ($result.collection -ne '7essxf' -or $result.revision -ne 12 -or ($result.loadOrder -join '|') -cne ($expected -join '|')) { throw 'The handoff did not carry the new revision and canonical server order' }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $before) { throw 'The handoff modified its source' }
    Write-Host 'PASS revision 12 carries the server order, excluding the drop and the unused disabled plugin'; $passed++
    # The rebuild consumes records after review, not the Vortex list or artifact directly.
    [IO.File]::WriteAllText($path, $text)
    [IO.File]::WriteAllText((Join-Path $records 'collection.json'), ($got | ConvertTo-Json -Depth 8))
    [IO.File]::WriteAllText((Join-Path $records 'collection-plugins.json'), ('{"version":1,"collection":"7essxf","revision":12,"plugins":[{"name":"Old.esp","size":12,"sha256":"' + ('0' * 64) + '"}]}'))
    $build = Get-ThornswoodContentOrder -Repo $root
    if ($build.Revision -ne 12 -or $build.Moved -or ($build.Names -join '|') -cne ($expected -join '|')) { throw 'The rebuild would use a different order' }
    Write-Host 'PASS the normal rebuild reader takes the same revision and order'; $passed++
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
Write-Host "$passed passed, 0 failed"
