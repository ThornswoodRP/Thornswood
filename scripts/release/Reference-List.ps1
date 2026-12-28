<#
.SYNOPSIS
  The reference load order a release carries (profile\plugins.txt and
  loadorder.txt), made from the commit's records.

.DESCRIPTION
  A launcher compares the game's plugin list with its reference list
  (Profile\Default\plugins.txt, the package's profile\, Verify.cs), and its
  Fix switches on only what that list enables. The server's order is the
  Release's catalogue order (ServerOrder.cs, #6209), which the box's content
  build reads from records\load-order.json (ContentPaths.ps1). So the
  reference list is made from the same record (#6298).

  Until 16 Nov 2026 every merge release packed the :golden: lists of the
  last Ship from One, recorded on 10 Nov at collection revision 7. Dev's
  server moved to revision 8's 107 plugins with build-1.3.75, and every dev
  launcher refused Play at Improved Eyes Skyrim.esp: its list did not
  enable it, so Fix could not.

  plugins.txt uses the Vortex header and enables each plugin of
  the servers' own order (Get-ThornswoodContentOrder, ContentPaths.ps1)
  that the collection puts in Data (records\collection.json "plugins", or
  its "dropped" while the published revision still installs them), that
  is Thornswood's own (RepoPlugins.ps1) or that is a Creation Club plugin
  the servers load (records\creation-plugins.json), in that order, enabled,
  as Vortex writes it. The game's own masters and the other storefront files
  are not in it, as Vortex leaves them out.

  The Creation Club ones are in it because the launcher copies such a
  plugin from the person's own Steam copy only when this list names it
  (OwnGame.PlaceFreeCreations), and keeps it out of the game folder when it
  does not (OwnGame.UnwantedCreation). build-1.3.274 was the first Release
  for a server that loads ccBGSSSE001-Fish.esm, and its list left the plugin
  out: every launcher stopped at LOAD ORDER ERROR on position 5, with
  nothing Fix or Vortex could do (#10133).

  The servers' order, never records\load-order.json read again here. Until
  23 Dec 2026 this read load-order.json and kept the record's "plugins",
  while the servers' order kept every plugin the published revision
  installs. #9787 recorded collection revision 7 before its publish, so
  the record's "plugins" no longer named the 36 plugins it takes out, and
  every Release from then on packed a list without them for a server that
  still loaded them: Play stopped at LOAD ORDER ERROR and Fix, which
  switches on only what this list enables, could not put it right. The two
  lists now come from one order, so they cannot part again.

  loadorder.txt lists the full server order, including the masters and
  _ResourcePack.esl. Both files are generated together from these records,
  so a name removed from the order cannot survive in either file (#7876).

  Defines functions and nothing else.
#>

. (Join-Path $PSScriptRoot 'Read-JsonFile.ps1')
. (Join-Path $PSScriptRoot 'RepoPlugins.ps1')
. (Join-Path $PSScriptRoot '..\mods\ContentPaths.ps1')

# The five the game loads before any list (LoadOrder.Masters in the launcher).
$ThornswoodGameMasters = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm')

function Get-ThornswoodReferenceLists([string]$RepoDir) {
    $collPath = Join-Path $RepoDir 'records/collection.json'
    $coll = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($collPath)) $collPath
    if (-not $coll.PSObject.Properties['plugins']) { throw "$collPath has no plugins." }
    $theirs = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $dropped = if ($coll.PSObject.Properties['dropped']) { @($coll.dropped) } else { @() }
    foreach ($p in @($coll.plugins) + $dropped) { if ($p -and $p.PSObject.Properties['name'] -and $p.name) { [void]$theirs.Add([string]$p.name) } }
    foreach ($c in @(Read-ThornswoodCreationPlugins $RepoDir)) { [void]$theirs.Add([string]$c.Name) }
    # The servers' order: the published revision's plugins in the record's
    # order, less what collection-dropped.json lets the servers stop loading.
    $serverOrder = @((Get-ThornswoodContentOrder -Repo $RepoDir).Names)
    $names = @($serverOrder | ForEach-Object { [string]$_ } | Where-Object { $_ -and ($theirs.Contains($_) -or (Test-ThornswoodRepoPlugin $_)) })
    foreach ($o in $ThornswoodRepoPlugins) {
        if (-not (@($names) -icontains $o)) { throw "records\load-order.json does not name $o, so the reference load order would not load it." }
    }
    foreach ($name in $serverOrder) {
        if ($name -notin $ThornswoodGameMasters -and $name -ine '_ResourcePack.esl' -and $name -notin $names) {
            throw "$name is in the server order but no collection, creation or repository record enables it."
        }
    }
    return [pscustomobject]@{ Plugins = $names; LoadOrder = $serverOrder }
}

# The launcher check asks for just the enabled names.
function Get-ThornswoodReferencePlugins([string]$RepoDir) {
    return (Get-ThornswoodReferenceLists $RepoDir).Plugins
}

function Set-ThornswoodReferenceList([string]$ProfileDir, [string]$RepoDir) {
    $lists = Get-ThornswoodReferenceLists $RepoDir
    $enabled = @($lists.Plugins | ForEach-Object { '*' + $_ })
    $header = "# Automatically generated by Vortex`r`n"
    $utf8 = [Text.UTF8Encoding]::new($false)
    $null = New-Item -ItemType Directory -Force -Path $ProfileDir
    [IO.File]::WriteAllText((Join-Path $ProfileDir 'plugins.txt'), $header + ($enabled -join "`r`n") + "`r`n", $utf8)
    [IO.File]::WriteAllText((Join-Path $ProfileDir 'loadorder.txt'), $header + ($lists.LoadOrder -join "`r`n") + "`r`n", $utf8)
}
