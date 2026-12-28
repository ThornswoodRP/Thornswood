<#
  New-CollectionPublished.ps1

  Writes records\collection-published.json from a collection-record folder:
  the published revision's own collection.json (nexus-collection.json), kept
  byte for byte, under the records' and Nexus's numbers for it and the
  record's mods (collection.json), in the shape PublishedRevision.ps1 reads
  (#9906, #9922):

      pwsh scripts/release/New-CollectionPublished.ps1 -From <folder> -Out records/collection-published.json

  WHY. Check-CollectionRecord.ps1 runs a pull request's collection change on
  the published revision only when records holds that file.
  Publish-CollectionRecord.ps1 calls this on its -Out before a publish, and
  the same folder is the run's collection-record artifact, so a revision
  published before #9923 is kept the same way: from its artifact, downloaded
  with gh run download <run> -n collection-record -D <folder>.

  Stops, writing nothing, when the folder lacks either file, when
  nexus-collection.json is not a collection.json Vortex wrote (no mods), or
  when collection.json names no collection and revision, or when the kept
  copy does not belong to this layout.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$From,
    [Parameter(Mandatory = $true)][string]$Out
)
$ErrorActionPreference = 'Stop'
function Stop-Kept([string]$m) { Write-Host "STOP. $m Nothing was written." -ForegroundColor Red; exit 1 }

$recPath = Join-Path $From 'collection.json'
$pubPath = Join-Path $From 'nexus-collection.json'
foreach ($p in @($recPath, $pubPath)) { if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { Stop-Kept "$From has no $([IO.Path]::GetFileName($p)), which a collection-record folder holds." } }
try { $rec = ([IO.File]::ReadAllText($recPath) -replace ('^' + [char]0xFEFF), '') | ConvertFrom-Json } catch { Stop-Kept "$recPath does not read as JSON." }
$raw = ([IO.File]::ReadAllText($pubPath) -replace ('^' + [char]0xFEFF), '').Trim()
try { $pub = $raw | ConvertFrom-Json } catch { Stop-Kept "$pubPath does not read as JSON." }
$keys = @($rec.PSObject.Properties | ForEach-Object { $_.Name })
if (-not $rec.collection -or $keys -notcontains 'revision' -or $keys -notcontains 'mods') { Stop-Kept "$recPath names no collection, revision and mods, so it is not the record of a revision." }
if (@($pub.PSObject.Properties | ForEach-Object { $_.Name }) -notcontains 'mods') { Stop-Kept "$pubPath has no mods, so it is not a collection.json Vortex wrote." }
$dev = $keys -contains 'dev' -and $rec.dev
$slug = if ($dev) { [string]$rec.dev.collection } else { [string]$rec.collection }
$revision = if ($dev) { [int]$rec.revision - [int]$rec.dev.offset } else { [int]$rec.revision }
# Check both when staging the draft and when reading the retained artifact.
# Older receipts have no draft digest, but their mod and file IDs must agree.
$files = @($rec.mods | ForEach-Object { "$($_.modId)/$($_.fileId)" } | Sort-Object)
$fromArchive = @($pub.mods | ForEach-Object { "$($_.source.modId)/$($_.source.fileId)" } | Sort-Object)
if (-not $files.Count -or ($files -join ',') -cne ($fromArchive -join ',')) { Stop-Kept 'The Nexus mod and file IDs differ from the record.' }
$layoutPath = Join-Path $From 'layout.json'
if (Test-Path -LiteralPath $layoutPath -PathType Leaf) {
    $layout = ([IO.File]::ReadAllText($layoutPath) | ConvertFrom-Json).collection
    if ($layout.slug -cne $rec.collection -or $layout.domain -cne $rec.game -or $layout.revision -ne $rec.revision) {
        Stop-Kept 'The layout and record name different collections or revisions.'
    }
    if ($layout.PSObject.Properties['sourceSlug'] -or $layout.PSObject.Properties['sourceRevision'] -or $layout.PSObject.Properties['jsonSha256']) {
        if ($layout.sourceSlug -cne $slug -or $layout.sourceRevision -ne $revision) { Stop-Kept 'The layout names another Nexus revision.' }
        if ($layout.jsonSha256 -ne (Get-FileHash -LiteralPath $pubPath -Algorithm SHA256).Hash) { Stop-Kept 'The retained collection.json differs from the one the layout read.' }
    }
}
$head = [ordered]@{
    version       = 1
    what          = 'The collection.json of the revision the records follow, as Nexus hands it out, which Check-CollectionRecord.ps1 runs the change of a pull request on (#9906). New-CollectionPublished.ps1 writes it.'
    collection    = [string]$rec.collection
    revision      = [int]$rec.revision
    nexus         = $slug
    nexusRevision = $revision
    mods          = @(@($rec.mods) | ForEach-Object { [ordered]@{ modId = [long]$_.modId; fileId = [long]$_.fileId; plugins = [string[]]@($_.plugins) } })
}
$hj = ($head | ConvertTo-Json -Depth 6).TrimEnd()
$text = $hj.Substring(0, $hj.LastIndexOf('}')).TrimEnd() + ",`n  `"published`": " + $raw + "`n}`n"
$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
[IO.File]::WriteAllText($Out, $text, (New-Object Text.UTF8Encoding($false)))
Write-Host "  $Out is revision $($head.revision) of $($head.collection) (revision $($head.nexusRevision) of $($head.nexus) on Nexus), $(@($pub.mods).Count) entries"
exit 0
