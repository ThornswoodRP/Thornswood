<#
.SYNOPSIS
  Moves every record that follows a publish to the published revision, from a collection-record folder (#9937).

.DESCRIPTION
  Moves every record that follows a publish to the published revision, from
  the collection-record folder Publish-CollectionRecord.ps1 leaves (its run's
  artifact of that name):

      pwsh scripts/release/New-PublishedRecords.ps1 -From <folder> -Run <run id> -Published <time>

  WHY. These files name one revision between them and the gate holds them to
  each other, so they move in one pull request or not at all. Only
  collection-published.json had a job. The rest were changed by hand after
  each publish, and until they were, the job's own pull request named a
  revision the record did not follow and could not pass.

  WHAT IT WRITES, for revision n:
    records/collection.json              revision n. A plugin the publish took
                                         out leaves dropped. Nothing else: a
                                         change merged since and not yet
                                         published stays as it is
    records/collection-plugins.json      New-CollectionPluginRecord.ps1 -Layout
    records/collection-dropped.json      what the publish took out, and why
    records/collection-permissions.json  collection-permissions.js update, with
                                         the readings a waiting change brought
    records/collection-page.json         revision n
    records/collection-modlist.wabbajack the artifact's, byte for byte
    records/collection-published.json    New-CollectionPublished.ps1
    records/load-order.json              Set-LoadOrder.ps1, on the records above
    docs/COLLECTION-REVISIONS.md         the revision it is on, and a section
    THIRD-PARTY.md                       the newest published revision

  The published collection.json is never copied over records/collection.json,
  because main's may already hold the next change.

  It goes from revision n - 1 to n. When the records follow n already, only
  collection-published.json is written. Any other revision stops it. What it
  can check, it checks before it writes.

  -Root is the checkout it writes to, this one unless said. With GITHUB_OUTPUT
  set it adds revision=<n> and waiting=yes or no: yes when
  records/collection.json asks for a change past revision n, which merging the
  records publishes (collection-record.yml).

  Exit 0 when the records are revision n, 1 when it stopped.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$From,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]{1,20}$')][string]$Run,
    [Parameter(Mandatory)][DateTimeOffset]$Published,
    [string]$Root = ''
)
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $Here) }
$Root = (Resolve-Path -LiteralPath $Root).ProviderPath
$From = (Resolve-Path -LiteralPath $From).ProviderPath
. (Join-Path $Here 'CollectionRecord.ps1')
$shell = (Get-Process -Id $PID).Path
function Stop-Records([string]$m) { Write-Host "STOP. $m" -ForegroundColor Red; exit 1 }
function At([string]$rel) { return (Join-Path $Root $rel) }

# One of this checkout's writers, in a process of its own. Its exit code is
# the answer, and what it printed is shown.
function Invoke-Writer([string]$What, [string]$Exe, [string[]]$Arguments) {
    $PSNativeCommandUseErrorActionPreference = $false
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host "$_" }
    if ($LASTEXITCODE -ne 0) { Stop-Records "$What stopped (exit $LASTEXITCODE), so the records are not whole. Do not commit them." }
}

# The text of $rel with the one place $pattern finds made $with. The rest of
# the file keeps its bytes, line ends and byte order mark too.
$script:edits = [ordered]@{}
function Set-One([string]$rel, [string]$pattern, [string]$with, [string]$what) {
    if (-not $script:edits.Contains($rel)) {
        $b = [IO.File]::ReadAllBytes((At $rel))
        $mark = $b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF
        $script:edits[$rel] = @{ Text = [IO.File]::ReadAllText((At $rel)); Mark = $mark }
    }
    $hits = [regex]::Matches($script:edits[$rel].Text, $pattern)
    if ($hits.Count -ne 1) { Stop-Records "$rel has $($hits.Count) places that say $what, not one. Nothing was written." }
    $script:edits[$rel].Text = $script:edits[$rel].Text.Remove($hits[0].Index, $hits[0].Length).Insert($hits[0].Index, $with)
}

# ------------------------------------------------------------ what it is from --
foreach ($f in @('collection.json', 'dropped.json', 'files.txt', 'nexus-collection.json', 'collection-modlist.wabbajack')) {
    if (-not (Test-Path -LiteralPath (Join-Path $From $f) -PathType Leaf)) { Stop-Records "$From has no $f, which a collection-record folder holds. Nothing was written." }
}
try {
    $got = Read-CollectionRecord (Join-Path $From 'collection.json')
    $gone = Read-CollectionRecord (Join-Path $From 'dropped.json')
    $onNexus = Read-CollectionRecord (Join-Path $From 'nexus-collection.json')
    $now = Read-CollectionRecord (At 'records/collection.json')
} catch { Stop-Records ($_.Exception.Message + ' Nothing was written.') }
foreach ($r in @(@('the published record', $got), @('records/collection.json', $now))) {
    $bad = @(Get-CollectionRecordShapeProblems $r[1])
    if ($bad.Count) { Stop-Records "$($r[0]) is not a collection record: $($bad -join '; '). Nothing was written." }
}
$n = [int]$got.revision
$was = [int]$now.revision
if ($got.collection -cne $now.collection -or $gone.collection -cne $got.collection -or [int]$gone.revision -ne $n) { Stop-Records "$From is not one revision of $($now.collection), the collection the records follow. Nothing was written." }
$publishedArgs = @('-NoProfile', '-File', (Join-Path $Here 'New-CollectionPublished.ps1'), '-From', $From, '-Out', (At 'records/collection-published.json'))
if ($n -eq $was) {
    Write-Host "  the records follow revision $n already, so only its published collection is written"
    Invoke-Writer 'New-CollectionPublished.ps1' $shell $publishedArgs
    if ($env:GITHUB_OUTPUT) { [IO.File]::AppendAllText($env:GITHUB_OUTPUT, "revision=$n`nwaiting=no`n") }
    exit 0
}
if ($n -ne $was + 1) { Stop-Records "The artifact is revision $n and the records follow revision $was, and they move one revision at a time. Nothing was written." }
if ((Get-CollectionKeys $now) -notcontains 'dev') { Stop-Records 'records/collection.json names no Dev collection, and docs/COLLECTION-REVISIONS.md says which of its revisions this is. Nothing was written.' }
$node = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $node) { Stop-Records 'node is not on this machine, and collection-permissions.js writes the readings. Nothing was written.' }

# ------------------------------------------------------------- what it changes --
$before = Read-CollectionRecord (At 'records/collection-published.json')
$bytesBefore = Read-CollectionRecord (At 'records/collection-plugins.json')
foreach ($r in @(@('records/collection-published.json', $before), @('records/collection-plugins.json', $bytesBefore))) {
    if ([int]$r[1].revision -ne $was) { Stop-Records "$($r[0]) is revision $($r[1].revision) and records/collection.json follows revision $was. Nothing was written." }
}
$hadFile = @{}; foreach ($m in @($before.mods)) { $hadFile[[string]$m.fileId] = [string]$m.modId }
$hasFile = @{}; foreach ($m in @($got.mods)) { $hasFile[[string]$m.fileId] = [string]$m.modId }
$added = @($hasFile.Keys | Where-Object { -not $hadFile.ContainsKey($_) }).Count
$taken = @($hadFile.Keys | Where-Object { -not $hasFile.ContainsKey($_) }).Count
$own = [string[]]@($script:CollectionGameOwn)
$skip = @($own + $script:CollectionOurs)
$hadPlugin = @(@($bytesBefore.plugins) | ForEach-Object { [string]$_.name } | Where-Object { -not (Test-CollectionName $skip $_) })
$hasPlugin = @(@($got.plugins) | ForEach-Object { [string]$_.name } | Where-Object { -not (Test-CollectionName $skip $_) })
$pluginsIn = @($hasPlugin | Where-Object { $hadPlugin -notcontains $_ }).Count
$pluginsOut = @($hadPlugin | Where-Object { $hasPlugin -notcontains $_ }).Count

$rows = @(@($gone.dropped) | Where-Object { $_ })
$goneNames = @($rows | ForEach-Object { [string]$_.name })
$now.revision = $n
$now.dropped = @(@($now.dropped) | Where-Object { $_ -and -not (Test-CollectionName $goneNames ([string]$_.name)) })
$waiting = -not (Get-CollectionChangeSet $now $onNexus).Empty

$q = { param($s) ConvertTo-CollectionJsonString ([string]$s) }
# A staged removal can carry a one-time save conversion (#9569). The
# collection has only the name and reason. Read conversions from the
# reviewed server record, never from the publication artifact.
$staged = Read-CollectionRecord (At 'records/collection-dropped.json')
$swaps = @{}
foreach ($row in @($staged.dropped)) {
    if (-not $row -or -not $row.PSObject.Properties['becomes']) { continue }
    $name = [string]$row.name
    if ($goneNames -notcontains $name -or $hadPlugin -notcontains $name) { continue }
    if ($staged.collection -cne $now.collection -or $staged.revision -ne $was -or
        $staged.version -ne 1 -or $hasPlugin -contains $name -or $swaps.ContainsKey($name) -or
        $row.becomes -isnot [pscustomobject] -or -not @(Get-CollectionKeys $row.becomes).Count) {
        Stop-Records "The staged conversion for $name does not match revision $was and its removal. Nothing was written."
    }
    $swaps[$name] = $row
}
$lines = foreach ($row in $rows) {
    $swap = $swaps[[string]$row.name]
    $why = if ($swap) { $swap.why } else { $row.why }
    $extra = if ($swap) { ', "becomes": ' + ($swap.becomes | ConvertTo-Json -Compress) } else { '' }
    '    { "name": ' + (& $q $row.name) + ', "mod": ' + [long]$row.mod + ', "why": ' + (& $q $why) + $extra + ' }'
}
$dropText = if ($rows.Count) { "[`n" + ($lines -join ",`n") + "`n  ]" } else { '[]' }
Set-One 'records/collection-dropped.json' "(?m)(?<=^  `"revision`": )$was(?=,)" "$n" "revision $was"
Set-One 'records/collection-dropped.json' '(?s)(?<=\n  "dropped": )\[.*\](?=\s*\}\s*$)' $dropText 'what is dropped'
Set-One 'records/collection-page.json' "(?m)(?<=^  `"revision`": )$was(?=,)" "$n" "revision $was"
Set-One 'THIRD-PARTY.md' "\bRevision $was(?=, the newest published revision\b)" "Revision $n" 'the newest published revision'

$offset = [int]$now.dev.offset
$day = [TimeZoneInfo]::ConvertTime($Published, [TimeZoneInfo]::FindSystemTimeZoneById('America/Denver')).ToString('d MMMM yyyy', [Globalization.CultureInfo]::InvariantCulture)
$page = 'docs/COLLECTION-REVISIONS.md'
Set-One $page "(?m)^The collection is on revision $was in the repository and revision $($was - $offset) on the Dev collection page" "The collection is on revision $n in the repository and revision $($n - $offset) on the Dev collection page" 'the revision it is on'
$end = if ($script:edits[$page].Text.Contains("`r`n")) { "`r`n" } else { "`n" }
$section = @(
    "## Revision $n", '',
    "The Dev collection published this revision on $day through the",
    "[collection record workflow](https://github.com/ThornswoodRP/Thornswood/actions/runs/$Run).",
    "Files against revision ${was}: $added added, $taken taken out.",
    "Plugins: $pluginsIn added, $pluginsOut taken out.", '', ''
) -join $end
Set-One $page "(?m)^(?=## Revision $was\b)" $section "revision $was's heading"

# ----------------------------------------------------------------- written --
# The plugin record first: it reads the rest of the artifact, and stops with
# nothing written when a row is not one.
Invoke-Writer 'New-CollectionPluginRecord.ps1' $shell @('-NoProfile', '-Command', ("& '{0}' -Layout '{1}' -Own @({2}) -Out '{3}' -Collection '{4}' -Revision {5}" -f
        (Join-Path $Here '../mods/New-CollectionPluginRecord.ps1').Replace("'", "''"), $From.Replace("'", "''"),
        (@($own | ForEach-Object { "'" + $_.Replace("'", "''") + "'" }) -join ','), (At 'records/collection-plugins.json').Replace("'", "''"), $now.collection, $n))
Invoke-Writer 'collection-permissions.js' $node @((Join-Path $Here 'collection-permissions.js'), 'update', (Join-Path $From 'nexus-collection.json'),
    '--revision', "$n", '--record', (At 'records/collection-permissions.json'), '--keep', (At 'records/collection.json'))
[IO.File]::WriteAllText((At 'records/collection.json'), (ConvertTo-CollectionRecordText $now), (New-Object Text.UTF8Encoding($false)))
foreach ($rel in $script:edits.Keys) { [IO.File]::WriteAllText((At $rel), $script:edits[$rel].Text, (New-Object Text.UTF8Encoding($script:edits[$rel].Mark))) }
[IO.File]::Copy((Join-Path $From 'collection-modlist.wabbajack'), (At 'records/collection-modlist.wabbajack'), $true)
Invoke-Writer 'New-CollectionPublished.ps1' $shell $publishedArgs
Invoke-Writer 'Set-LoadOrder.ps1' $shell @('-NoProfile', '-File', (Join-Path $Here '../mods/Set-LoadOrder.ps1'), '-Repo', $Root)

if ($env:GITHUB_OUTPUT) { [IO.File]::AppendAllText($env:GITHUB_OUTPUT, "revision=$n`nwaiting=$(if ($waiting) { 'yes' } else { 'no' })`n") }
Write-Host ("  the records follow revision $n" + $(if ($waiting) { '; records/collection.json asks for a change past it, which merging them publishes' } else { '' }))
exit 0
