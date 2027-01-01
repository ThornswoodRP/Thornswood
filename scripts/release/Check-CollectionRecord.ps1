<#
  Check-CollectionRecord.ps1

  Holds records\collection.json, the collection as it should be, to the load
  order, each mod's page and the servers' order, from the repository alone
  (#5189):

      pwsh scripts/release/Check-CollectionRecord.ps1
      pwsh scripts/release/Check-CollectionRecord.ps1 -Base origin/main    and what it changes

  WHY. A mod change is a pull request to that record (docs\COLLECTION-CHANGES.md),
  and its merge drafts the revision on Nexus and publishes it
  (Publish-CollectionRecord.ps1). So what a revision used to be refused for
  after it was drafted, or worse after it was published, is refused here,
  in the pull request, where nothing has gone to Nexus yet:
    - the record's own shape: every file's plugins on the list, every plugin
      put in Data by one file, each plugin's facts as its name allows;
    - the load order: every rule names a plugin the list enables, the list
      keeps every rule, no rule goes round with the order the game sets
      (PluginRuleLoops.ps1, the cheddars_mashups.esl loop of revision 5), and
      a chain of rules holds every full plugin under the one above it, so
      LOOT cannot swap two (Check-CollectionRules.ps1's five);
    - each mod's page: every mod is Thornswood's own or its page, read into
      records\collection-permissions.json, allows it in a collection
      (collection-permissions.js check);
    - the servers: a plugin they load that the record takes out is named
      under dropped with why, and no full plugin they load moves to another
      index, which would point every form it stored at another plugin
      (#2320). An index change requires a migration that preserves existing characters;
    - the record and records\collection-plugins.json name the same revision;
    - the publish itself: the change the merge asks of Nexus, built by
      PublishedRevision.ps1 and run by published-swaps.js with
      nexus-collection.js's own applySwaps on the published revision's
      collection.json, which records\collection-published.json keeps
      (#9906). Whatever the publish would stop on is refused here, with the
      publisher's own words. What only the mods' archives say (md5, the
      files an installer puts out) is still the merge's to check.
  It says too, without failing, which plugins the change adds and takes out,
  and which of those the Last plugin's recipe reads, so its rebuild on the
  new revision is expected.

  The plugins' headers are read from the record, not from the files, which
  no repository holds. The merge lays the draft out and holds it to this
  record, the facts included, before anything is published.

  -Base names a git revision whose records\collection.json this is held
  against, and says what the change asks of Nexus, as the merge will do it.

  Exit 0 when the record passes, 1 when it does not, 2 when something it
  reads is not there or does not read. tests\test-5189-collection-record.ps1
  holds all of this.
#>
[CmdletBinding()]
param(
    [string]$Record = '',
    [string]$Base = '',
    [string]$Root = ''
)
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $Here) }
. (Join-Path $Here 'CollectionRecord.ps1')
. (Join-Path $Here 'PublishedRevision.ps1')
function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Fail2($m) { Write-Host "STOP. $m" -ForegroundColor Red; exit 2 }

if (-not $Record) { $Record = Join-Path $Root 'records/collection.json' }
try { $r = Read-CollectionRecord $Record } catch { Fail2 $_.Exception.Message }
$ctx = [pscustomobject]@{ Plugins = $null; Last = $null; Refusals = @(); RecipeSources = @() }
try {
    $ctx.Plugins = Read-CollectionRecord (Join-Path $Root 'records/collection-plugins.json')
    $ctx.Last = Read-CollectionRecord (Join-Path $Root 'game/data/last-plugin.json')
    $recipe = Join-Path $Root 'game/data/last-plugin.recipe'
    if (Test-Path -LiteralPath $recipe -PathType Leaf) { $ctx.RecipeSources = @(Read-CollectionLastRecipeSources $recipe) }
} catch { Fail2 $_.Exception.Message }

Say ''
Say "  THORNSWOOD  -  the collection record, $([IO.Path]::GetFileName($Record))" 'White'
Say ''

$shape = @(Get-CollectionRecordShapeProblems $r)
if (-not $shape.Count) {
    # Each mod's page, as collection-permissions.js reads it.
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { Fail2 'node is not on this machine, and collection-permissions.js says what each mod''s page allows.' }
    $ids = (@(@($r.mods) | ForEach-Object { [long]$_.modId } | Sort-Object -Unique) -join ',')
    $out = @(& $node.Source (Join-Path $Here 'collection-permissions.js') check --record (Join-Path $Root 'records/collection-permissions.json') --mods $ids 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    if ($code -ne 0 -and $code -ne 1) { Fail2 ('collection-permissions.js could not check the mods: ' + ($out -join ' ')) }
    $ctx.Refusals = @($out | Where-Object { $_ } | ForEach-Object { $c = $_.Split("`t"); [pscustomobject]@{ modId = $c[0]; name = $c[1]; why = $c[2] } })
}
$problems = @(Get-CollectionRecordProblems $r $ctx)
Say ("  collection $($r.collection) as revision $($r.revision) and the change on it: " + @($r.mods).Count + ' files, ' + @($r.plugins).Count + ' plugins (' + @(@($r.plugins) | Where-Object { $_.enabled -ne $false }).Count + ' on)')

if ($Base) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $text = & git -C $Root show ($Base + ':records/collection.json') 2>&1
    $gc = $LASTEXITCODE
    $ErrorActionPreference = $old
    if ($gc -ne 0) {
        Say "  $Base has no records/collection.json, so the whole record is new" 'Yellow'
    } else {
        $b = ($text -join "`n") | ConvertFrom-Json
        # The base record as the collection.json the merge reads from Nexus.
        $asCollection = [pscustomobject]@{
            # A FOMOD file's answers go with it, as Vortex writes them in its
            # entry, so a file the base already has keeps them (#4603).
            mods        = @(@($b.mods) | ForEach-Object {
                    $e = [pscustomobject][ordered]@{ name = $_.name; source = [pscustomobject]@{ type = 'nexus'; modId = $_.modId; fileId = $_.fileId }; plugins = @($_.plugins) }
                    if ($_.PSObject.Properties['choices'] -and $_.choices) { $e | Add-Member -NotePropertyName choices -NotePropertyValue $_.choices }
                    $e })
            pluginRules = [pscustomobject]@{ plugins = @(@($b.plugins) | Where-Object { @($_.after).Count } | ForEach-Object { [pscustomobject]@{ name = ([string]$_.name).ToLowerInvariant(); after = @(@($_.after) | ForEach-Object { ([string]$_).ToLowerInvariant() }) } }) }
        }
        $cs = Get-CollectionChangeSet $r $asCollection
        Say ''
        if ($cs.Empty -and -not $cs.Problems.Count) { Say "  against ${Base}: no change for Nexus" }
        else {
            Say "  against $Base, the merge asks Nexus for:" 'White'
            foreach ($l in (Format-CollectionChangeSet $cs)) { Say "    $l" }
            # What the publish makes is the change on the published revision
            # (below), when records\collection-published.json keeps it. The
            # base's record can name a file no revision ever published, as
            # revision 7's Crash Logger symbol file 852843 was when Nexus
            # archived it on 25 Dec 2026: against the base its successor is
            # a move, which the publish never makes, since on the published
            # revision it is an add. So the base's problems stand only when
            # there is no published revision to run the change on.
            if (Test-Path -LiteralPath (Join-Path $Root 'records/collection-published.json') -PathType Leaf) {
                foreach ($l in $cs.Problems) { Say "    (against $Base only, not what the publish makes: $l)" 'DarkGray' }
            } else { foreach ($l in $cs.Problems) { $problems += $l } }
        }
    }
}

# The change the merge asks of Nexus, run by the publisher's own
# nexus-collection.js's applySwaps on the revision the records follow, which
# records\collection-published.json keeps (#9906): whatever the publish
# would stop on stops the pull request.
$kept = Join-Path $Root 'records/collection-published.json'
if (-not (Test-Path -LiteralPath $kept -PathType Leaf)) {
    Say ''
    Say '  NOTE  records/collection-published.json is not here, so the change was not run on the published revision as the publish runs it' 'Yellow'
} elseif (-not $shape.Count) {
    try { $k = Read-CollectionRecord $kept } catch { Fail2 $_.Exception.Message }
    $why = Get-CollectionPublishedProblem $r $k
    Say ''
    if ($why) { $problems += $why }
    else {
        $staged = Join-Path $Root 'records/collection-dropped.json'
        if (Test-Path -LiteralPath $staged -PathType Leaf) {
            try { $stops = Read-CollectionRecord $staged } catch { Fail2 $_.Exception.Message }
            $problems += @(Get-StagedRemovalProblems $r $ctx.Plugins $k $stops $r $r.dropped)
        }
        $pcs = Get-CollectionChangeSet $r $k.published
        $on = "published revision $($k.revision) of $($k.collection)" + $(if ([string]$k.nexus -ne [string]$k.collection) { " (revision $($k.nexusRevision) of $($k.nexus))" } else { '' })
        if ($pcs.Problems.Count) { foreach ($l in $pcs.Problems) { $problems += $l } }
        elseif ($pcs.Empty) { Say "  on ${on}: no change for Nexus" }
        else {
            try { $page = Read-CollectionRecord (Join-Path $Root 'records/collection-page.json') } catch { Fail2 $_.Exception.Message }
            $swaps = Get-CollectionPublishSwaps $r $k $pcs $page
            $swapsFile = & (Join-Path $Here 'Get-ScratchDir.ps1') ('thornswood-swaps-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.json')
            [IO.File]::WriteAllText($swapsFile, (ConvertTo-Json -InputObject @($swaps) -Depth 12), (New-Object Text.UTF8Encoding($false)))
            $node = Get-Command node -ErrorAction SilentlyContinue
            if (-not $node) { Fail2 'node is not on this machine, and published-swaps.js runs the change with the publisher''s nexus-collection.js.' }
            $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            $said = @(& $node.Source (Join-Path $Here 'published-swaps.js') $kept $swapsFile 2>&1 | ForEach-Object { "$_" })
            $code = $LASTEXITCODE
            $ErrorActionPreference = $old
            [IO.File]::Delete($swapsFile)
            if ($code -ne 0) { $problems += ('the publish would stop on ' + $on + ': ' + (($said | Where-Object { $_ }) -join ' ')) }
            else {
                Say "  on $on, the publisher's change:" 'White'
                foreach ($line in ($said | Where-Object { $_ })) {
                    $c = $line.Split("`t")
                    if ($c[1] -in @('added', 'removed', 'plugin', 'patch', 'dropPlugin', 'mod rule')) { Say ('    ' + $c[0] + ', ' + $c[1] + ': ' + $c[3]) }
                    else { Say ('    ' + $c[0] + ', ' + $c[1] + ': ' + $c[2] + ' -> ' + $c[3]) }
                }
            }
        }
    }
}

foreach ($n in (Get-CollectionRecordNotes $r $ctx)) { Say "  NOTE  $n" 'Cyan' }
Say ''
if ($problems.Count) {
    foreach ($p in $problems) { Say "  NO  $p" 'Red' }
    Say ''
    Say "  $($problems.Count) thing(s) to fix in $Record before it can be drafted." 'Red'
    exit 1
}
Say '  YES  the record holds: load order, permissions and the servers'' order' 'Green'
exit 0
