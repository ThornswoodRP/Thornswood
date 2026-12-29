<#
  LayoutFacts.ps1

  What a collection's lay-out measured in each mod's archive, kept from one
  publish to the next, so an unchanged mod is not downloaded again (#11021).

  WHY. collection-record.yml lays every draft out on a GitHub runner, which
  starts empty, so Install-NexusRevision.ps1's download cache never had a hit
  there and each publish downloaded every archive of the collection.

  WHAT IS KEPT. records\collection-facts.json has a row for each mod: names,
  sizes, hashes, what each plugin's header says and the names of the slider
  sets. No file of a mod, no part of one, no download address and no key.

  WHEN A ROW IS USED. Only when everything that decides the mod's lay-out is
  the same:
    - its Nexus file id, and its archive's md5 and size;
    - its whole entry in the collection's collection.json, which has the
      installer choices, the file list, the mod type and the patches;
    - the rules: the scripts that lay a mod out and
      records\skyrim-files.json, which answers a FOMOD's questions about the
      game, by the sha256 of their text, and whether the machine is Windows.
  Any other mod is downloaded and laid out in full, and the run says why.

  WHAT IS NEVER KEPT. A mod the collection patches: the modlist carries the
  patch as a delta, which is made from the archive's own bytes. Nor a mod
  whose installer gives a plugin another ending than the archive has, since
  the ending is part of what the header is read as.

  A facts file that is not whole stops the run. It is never passed over.

  Dot-sourced by Install-NexusRevision.ps1, Publish-CollectionRecord.ps1 and
  New-PublishedRecords.ps1. Keep it ASCII.
#>
#Requires -Version 7

$script:LayoutFactsSchema = 1
# The files that decide how an archive becomes a mod's files, from the
# repository's top.
$script:LayoutRuleFiles = @(
  'launcher/app/XxHash64.cs',
  'records/skyrim-files.json',
  'scripts/mods/PluginRuleLoops.ps1',
  'scripts/release/Install-NexusRevision.ps1',
  'scripts/release/LayoutFacts.ps1',
  'scripts/release/NexusLayout.cs',
  'scripts/release/SliderSets.ps1'
)

function Get-LayoutTextSha([string]$Text) {
  return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Text))).ToLowerInvariant()
}

# The version of the rules: the sha256 of the rule files' text, with the line
# ends git may change on a checkout made the same.
function Get-LayoutRules([string]$Repo) {
  $all = New-Object Text.StringBuilder
  [void]$all.Append($(if ($IsWindows) { 'windows' } else { 'not windows' })).Append("`n")
  foreach ($rel in $script:LayoutRuleFiles) {
    $text = [IO.File]::ReadAllText((Join-Path $Repo $rel)).Replace("`r`n", "`n")
    [void]$all.Append($rel).Append(' ').Append((Get-LayoutTextSha $text)).Append("`n")
  }
  return (Get-LayoutTextSha $all.ToString())
}

# The sha256 of each entry of a collection.json, in its order: every field
# the entry has, without the spaces between them.
function Get-LayoutEntryShas([string]$CollectionJson) {
  $doc = [Text.Json.JsonDocument]::Parse([IO.File]::ReadAllText($CollectionJson))
  try {
    $out = New-Object Collections.Generic.List[string]
    foreach ($m in $doc.RootElement.GetProperty('mods').EnumerateArray()) {
      $out.Add((Get-LayoutTextSha ([Text.Json.JsonSerializer]::Serialize($m, [Text.Json.JsonElement], [Text.Json.JsonSerializerOptions]$null))))
    }
    return , $out.ToArray()
  }
  finally { $doc.Dispose() }
}

# One mod's row. $Files are the files its installer places, each { Rel,
# Source, Size, Sha256, Xx }; $Heads its plugins' headers by Rel, $null for a
# file with none; $Sets the slider sets by Rel.
function New-LayoutFact($Entry, [string]$EntrySha, [string]$Archive, [uint64]$ArchiveXx, $Plan, $Files, [hashtable]$Heads, [hashtable]$Sets) {
  # In the installer's order, which is the order the modlist lists them in.
  $rows = @($Files | ForEach-Object { @($_.Sha256, [string]$_.Size, $_.Xx.ToString('x16'), $_.Source, $_.Rel) -join "`t" })
  return [ordered]@{
    fileId     = [long]$Entry.FileId
    md5        = [string]$Entry.Md5
    size       = [long]$Entry.Size
    entry      = $EntrySha
    archive    = $Archive
    xxHash64   = $ArchiveXx.ToString('x16')
    installer  = [string]$Plan.Installer
    warnings   = [string[]]@($Plan.Warnings)
    plugins    = [object[]]@($Heads.Keys | Sort-Object | ForEach-Object {
        $h = $Heads[$_]
        if ($null -eq $h) { [ordered]@{ path = $_; header = $false } }
        else { [ordered]@{ path = $_; header = $true; master = [bool]$h.Master; light = [bool]$h.Light; masters = [string[]]@($h.Masters) } }
      })
    sliderSets = [object[]]@($Sets.Keys | Sort-Object | ForEach-Object { [ordered]@{ path = $_; sets = [object[]]@($Sets[$_] | ForEach-Object { $_ }) } })
    files      = [string[]]$rows
  }
}

# The facts file's text: one line for what a mod is and one for each of its
# files, so a revision that changes one mod changes that mod's lines. sum is
# the sha256 of every line after its own.
function ConvertTo-LayoutFactsText([string]$Rules, $Rows) {
  $mods = @($Rows | Where-Object { $_ } | Sort-Object { [long]$_.fileId } | ForEach-Object {
      $head = [ordered]@{}
      foreach ($k in $_.Keys) { if ($k -ne 'files') { $head[$k] = $_[$k] } }
      $files = @($_.files | ForEach-Object { '      ' + (ConvertTo-Json -InputObject ([string]$_) -Compress) })
      $open = ConvertTo-Json -InputObject $head -Depth 8 -Compress
      '    ' + $open.Substring(0, $open.Length - 1) + ",`"files`":[" + $(if ($files.Count) { "`n" + ($files -join ",`n") + "`n    " } else { '' }) + ']}'
    })
  $rest = "  `"rules`": `"$Rules`",`n  `"mods`": [" + $(if ($mods.Count) { "`n" + ($mods -join ",`n") + "`n  " } else { '' }) + "]`n}`n"
  return "{`n  `"schema`": $script:LayoutFactsSchema,`n  `"what`": `"What the collection's lay-out measured in each mod's archive: names, sizes, hashes and plugin headers, and no file of a mod (scripts/release/LayoutFacts.ps1, #11021)`",`n  `"sum`": `"" + (Get-LayoutTextSha $rest) + "`",`n" + $rest
}

# A facts file as { Rules, Mods }, Mods by file id. Throws when it is not
# whole: its sum, a field or a row that is not what the writer writes.
function Read-LayoutFacts([string]$Path) {
  $text = [IO.File]::ReadAllText($Path).Replace("`r`n", "`n")
  $m = [regex]::Match($text, '\A\{\n  "schema": (\d+),\n  "what": "[^\n]*",\n  "sum": "([0-9a-f]{64})",\n')
  if (-not $m.Success) { throw ($Path + ' is not a facts file LayoutFacts.ps1 wrote.') }
  if ([int]$m.Groups[1].Value -ne $script:LayoutFactsSchema) { throw ($Path + ' has schema ' + $m.Groups[1].Value + ', and this reads schema ' + $script:LayoutFactsSchema + '.') }
  $sum = Get-LayoutTextSha $text.Substring($m.Length)
  if ($sum -cne $m.Groups[2].Value) { throw ($Path + ' is not whole: its lines have sha256 ' + $sum + ', and its sum says ' + $m.Groups[2].Value + '.') }
  $j = $text | ConvertFrom-Json -AsHashtable
  $mods = @{}
  foreach ($r in @($j.mods)) {
    $id = [string]$r.fileId
    if ($mods.ContainsKey($id)) { throw ($Path + ' has file ' + $id + ' twice.') }
    $files = New-Object Collections.Generic.List[object]
    foreach ($line in @($r.files)) {
      $c = ([string]$line).Split("`t")
      if ($c.Count -ne 5 -or $c[0] -cnotmatch '^[0-9a-f]{64}$' -or $c[1] -notmatch '^\d+$' -or $c[2] -cnotmatch '^[0-9a-f]{16}$' -or -not $c[3] -or -not $c[4]) { throw ($Path + ' has a line for file ' + $id + ' that is not sha256, size, xxHash64, path in the archive and path in the mod.') }
      $files.Add([pscustomobject]@{ Sha256 = $c[0]; Size = [long]$c[1]; Xx = [Convert]::ToUInt64($c[2], 16); Source = $c[3]; Rel = $c[4] })
    }
    $mods[$id] = [pscustomobject]@{ Row = $r; Files = $files }
  }
  return [pscustomobject]@{ Rules = [string]$j.rules; Mods = $mods }
}

# Why a mod's kept row is not used, or '' when it is.
function Get-LayoutFactMiss($Facts, [string]$Rules, $Entry, [string]$EntrySha) {
  if ($Entry.Patches.Count) { return 'the collection patches it' }
  if (-not $Facts) { return 'no facts were given' }
  $f = $Facts.Mods[[string]$Entry.FileId]
  if (-not $f) { return 'no facts are kept for its file' }
  if ($Facts.Rules -cne $Rules) { return 'the lay-out rules changed' }
  if ([string]$f.Row.md5 -cne $Entry.Md5 -or [long]$f.Row.size -ne $Entry.Size) { return 'its archive is another one' }
  if ([string]$f.Row.entry -cne $EntrySha) { return 'its entry in the collection changed' }
  return ''
}

# headers.json: what the header of each plugin the lay-out places says, with
# files.txt's sha256 for it. New-CollectionRecordFromLayout reads it in place
# of the plugins themselves. $Heads is by the entry and the placed file's Rel.
function New-LayoutHeadersText($Placed, [hashtable]$Heads) {
  $rows = @(foreach ($x in $Placed) {
      if ($x.Rel -notmatch '^Data\\([^\\]+\.(esp|esm|esl))$') { continue }
      $name = $Matches[1]
      $key = [string]$x.Entry + '|' + $x.Rel.ToLowerInvariant()
      if (-not $Heads.ContainsKey($key)) { throw ($x.Rel + ' was not read before its unpacked copy went, so what its header says is not known.') }
      $h = $Heads[$key]
      if ($null -eq $h) { [ordered]@{ name = $name; sha256 = $x.Sha256; header = $false } }
      else { [ordered]@{ name = $name; sha256 = $x.Sha256; header = $true; master = [bool]$h.Master; light = [bool]$h.Light; masters = [string[]]@($h.Masters) } }
    })
  return (ConvertTo-Json -InputObject ([ordered]@{ schema = 1; plugins = [object[]]@($rows | Sort-Object { $_.name }) }) -Depth 5)
}
