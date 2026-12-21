<#
  ServerOrder.ps1

  The server's load order once the engine loads light plugins (#1715), and
  the full index a form id is computed from. Dot-sourced by
  Deploy-Gamemode.ps1, Publish-Server.ps1 and Check-Chargen.ps1, and by
  tests\test-light-order.ps1, which holds it to the measured lists.

  WHY. A light plugin's forms have ids 0xFE000000 | (light index << 12) |
  local id, the light index being the plugin's place among the light plugins
  the game loads. Until the engine loaded them the server left every light
  plugin out and the light order was whatever each machine's Vortex and LOOT
  gave it. Measured on 5 Oct over the 133 session logs on the VPS since
  24 Sep: ten different light orders, KhisartinBeards.esp anywhere from light
  index 0x1E to 0x29, 0x29 in the main sessions of 5 Oct and 0x27 in the
  last dev one. The server then stored the id the client sent, so a beard
  stored on dev on 25 Sep under light index 0x20 (0xFE020827) named another
  plugin under the dev order of 5 Oct. docs\LIGHT-ORDER-DRIFT.md has the
  measurement. Since #6237 the saves keep every such id by its plugin's name,
  so a light order that moves no longer moves what is saved (#7318).

  THE RULE IS THE ONE THE FULL ORDER ALREADY HAS. A game sends the server
  the ids its own order gives, and every machine is held to the server's
  order, so the order the server already runs is kept: its full
  plugins in their order and its light plugins in theirs, a plugin that is
  new on the end of its own kind, and one that is gone said out loud, because
  every plugin of its kind after it moves up one. The first time light
  plugins are listed there is no light order to keep, and it is taken from
  the plugin list the way the game takes it: Skyrim.ccc's entries that are in
  Data straight after the five masters (_ResourcePack.esl is light index 0),
  then the list with master flagged plugins first.

  THE SETTING. loadOrder lists every plugin the game loads, full and light,
  in the game's own order, so a light patch overrides the same records on
  the server as in the game. Lightness is not written down: the engine reads
  it from each plugin's header (0x200, or an .esl name), the same rule as
  Test-LoadOrderLight. A full plugin's index is its place among the full
  ones, so code that turns a plugin into a form id counts full plugins only
  (Get-ThornswoodFullIndex), never the position in the list.

  ONLY WITH AN ENGINE THAT LOADS THEM. An engine that does not gives every
  listed plugin a full index, and a light plugin in its list would move every
  full plugin after it. records\server-build.json says which engine a build
  is (lightPlugins, written by New-ServerBuildRecord.ps1 from the fork's
  source), and Deploy-Gamemode lists light plugins only when it says so.

  Keep it ASCII. It runs in PowerShell 7.
#>

. (Join-Path $PSScriptRoot '..\release\Read-JsonFile.ps1')   # ConvertFrom-ThornswoodJson: a bad JSON file named

$script:ThornswoodBaseMasters = 'Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'

# Whether the engine a server build record describes loads light plugins.
# False for a record that does not say, which is every record before #1715.
# A record that is there and does not read stops the caller: guessing either
# way would write a load order for an engine nobody knows.
function Test-ThornswoodEngineLoadsLight([string]$Record) {
    if (-not $Record) { throw 'no server build record was named, so it is not known whether the engine loads light plugins' }
    if (-not (Test-Path -LiteralPath $Record)) { throw "there is no server build record at $Record, so it is not known whether the engine loads light plugins" }
    try { $r = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($Record)) $Record }
    catch { throw "the server build record at $Record does not read ($($_.Exception.Message)), so it is not known whether the engine loads light plugins" }
    return ($r.PSObject.Properties.Name -contains 'lightPlugins' -and $r.lightPlugins -eq $true)
}

# The game loads an .esl as a master whatever its header says, the same as an
# .esm. Read-PluginHeader in Deploy-Gamemode.ps1 reads the extension .esm and
# the 0x1 flag; this adds the .esl half for the light plugins.
function Test-ThornswoodLoadsAsMaster([string]$Name, $Header) {
    if ($Name -match '\.esl$') { return $true }
    return [bool]($null -ne $Header -and $Header.Master)
}

# Whether the plugin file at $Path is light, by the rule the engine and the
# game use: an .esl name, or 0x200 in the TES4 record's flags. A file that is
# not there, or not a plugin, cannot be told and stops the caller. Its text is
# sent up to the box on its own (Check-Chargen.ps1, the dev start point), so
# it calls nothing else here.
function Test-ThornswoodPluginLight([string]$Path) {
    if ($Path -match '\.esl$') { return $true }
    if (-not (Test-Path -LiteralPath $Path)) { throw "$Path is not on this machine, so whether it is a light plugin cannot be read" }
    $fs = [IO.File]::OpenRead($Path)
    try {
        $b = New-Object byte[] 12
        $n = $fs.Read($b, 0, 12)
    } finally { $fs.Close() }
    if ($n -lt 12 -or [Text.Encoding]::ASCII.GetString($b, 0, 4) -ne 'TES4') { throw "$Path is not a plugin (no TES4 header), so whether it is light cannot be read" }
    return (([BitConverter]::ToUInt32($b, 8) -band 0x200) -ne 0)
}

# A plugin file's kind as Get-ThornswoodServerOrder takes it in $Info: Light
# (an .esl name or the 0x200 flag) and Master (an .esm name or the 0x1 flag;
# Test-ThornswoodLoadsAsMaster adds the .esl half), read from its TES4
# record. A file that is not there, or not a plugin, stops the caller.
function Get-ThornswoodPluginKind([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { throw "$Path is not on this machine, so whether it is a light plugin cannot be read" }
    $fs = [IO.File]::OpenRead($Path)
    try {
        $b = New-Object byte[] 12
        $n = $fs.Read($b, 0, 12)
    } finally { $fs.Close() }
    if ($n -lt 12 -or [Text.Encoding]::ASCII.GetString($b, 0, 4) -ne 'TES4') { throw "$Path is not a plugin (no TES4 header), so whether it is light cannot be read" }
    $flags = [BitConverter]::ToUInt32($b, 8)
    return [pscustomobject]@{
        Light = ($Path -match '\.esl$') -or (($flags -band 0x200) -ne 0)
        Master = ($Path -match '\.esm$') -or (($flags -band 0x1) -ne 0)
    }
}

# The full index of each plugin in a server-settings.json loadOrder, by the
# engine the record names: with one that loads light plugins they take no
# full index, read from each file's header; otherwise every entry has one.
# Returns a script block for Get-ThornswoodFullIndex, or $null.
function Get-ThornswoodLightTest([string[]]$Paths, [string]$Record) {
    if (-not (Test-ThornswoodEngineLoadsLight $Record)) { return $null }
    $light = @{}
    # Each path as written: Windows reads / and \ alike, and anywhere else \
    # is part of a file name, which .NET's open would look for in the
    # working folder.
    foreach ($p in @($Paths)) {
        $f = [string]$p
        $light[[IO.Path]::GetFileName($f)] = Test-ThornswoodPluginLight $f
    }
    return { param($n) [bool]$light[$n] }.GetNewClosure()
}

# WHERE A NEW CHARACTER FIRST STANDS: the creation cellar, a copy of the
# Frozen Hearth's cellar that Thornswood-Content.esp holds since Skyrim
# Unbound left (Patrick, 20 Dec 2026), on the spot game\data\chargen.json
# "hall" names (tests\test-creation-cellar.js holds the two to each other).
# The start point is the whole of it, written over whatever was there: a
# form id is the plugin's full index times 0x01000000 plus the cell's own id,
# so the index is the load order's and the rest is this. $Index is
# Get-ThornswoodFullIndex's for Thornswood-Content.esp. Self-contained, as
# Deploy-DevGamemode.ps1 sends its text to the box.
function Get-ThornswoodCreationStart([int]$Index) {
    return [pscustomobject]@{
        pos = @(1568, -224, 0)
        worldOrCell = ('0x{0:X8}' -f (([int64]$Index * 0x01000000) + 0x2A000))
        angleZ = 180
    }
}

# Whether a startPoints entry is that start, read back from settings JSON.
function Test-ThornswoodCreationStart($Point, [int]$Index) {
    if ($null -eq $Point -or $Index -lt 0) { return $false }
    $want = Get-ThornswoodCreationStart $Index
    $raw = ([string]$Point.worldOrCell).Trim()
    $have = -1
    if ($raw -match '^0[xX][0-9a-fA-F]+$') { $have = [Convert]::ToInt64($raw.Substring(2), 16) }
    elseif ($raw -match '^[0-9]+$') { $have = [int64]$raw }
    $pos = @($Point.pos)
    return ($have -eq [Convert]::ToInt64($want.worldOrCell.Substring(2), 16)) -and $pos.Count -eq 3 -and
        [double]$pos[0] -eq 1568 -and [double]$pos[1] -eq -224 -and [double]$pos[2] -eq 0 -and
        [double]$Point.angleZ -eq 180
}

# A plugin's index among the full plugins of a load order, the index the
# engine puts in a full form id's top byte, or -1 when it is not there or is
# light. $IsLight takes a name.
function Get-ThornswoodFullIndex([string[]]$Order, [scriptblock]$IsLight, [string]$Name) {
    $n = 0
    foreach ($raw in @($Order)) {
        $leaf = @("$raw".Trim() -split '[\\/]')[-1]
        $light = ($null -ne $IsLight) -and (& $IsLight $leaf)
        if ([string]::Equals($leaf, $Name, [StringComparison]::OrdinalIgnoreCase)) {
            if ($light) { return -1 }
            return $n
        }
        if (-not $light) { $n++ }
    }
    return -1
}

# The game's own order for a plugin list: the five masters, the Skyrim.ccc
# entries that are present, then the list's entries with the ones the game
# loads as masters first (Test-ThornswoodLoadsAsMaster), each kept in the
# order it has. $Info maps a present plugin to its header (Light, Master); a
# name with no entry is not in Data and is left out.
function Get-ThornswoodGameSequence([string[]]$Wanted, [string[]]$Ccc, [hashtable]$Info) {
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $out = New-Object Collections.Generic.List[string]
    foreach ($m in $script:ThornswoodBaseMasters) {
        $hit = @($Wanted | Where-Object { [string]::Equals("$_", $m, [StringComparison]::OrdinalIgnoreCase) })
        if ($Info.ContainsKey($m) -or $hit.Count) { [void]$out.Add($m); [void]$seen.Add($m) }
    }
    foreach ($c in @($Ccc)) {
        $n = "$c".Trim()
        if ($n.Length -eq 0 -or $seen.Contains($n) -or -not $Info.ContainsKey($n)) { continue }
        [void]$out.Add($n); [void]$seen.Add($n)
    }
    $first = New-Object Collections.Generic.List[string]
    $rest = New-Object Collections.Generic.List[string]
    foreach ($w in @($Wanted)) {
        $n = "$w".Trim()
        if ($n.Length -eq 0 -or $seen.Contains($n) -or -not $Info.ContainsKey($n)) { continue }
        [void]$seen.Add($n)
        if (Test-ThornswoodLoadsAsMaster $n $Info[$n]) { [void]$first.Add($n) } else { [void]$rest.Add($n) }
    }
    foreach ($n in $first) { [void]$out.Add($n) }
    foreach ($n in $rest) { [void]$out.Add($n) }
    return ,[string[]]$out.ToArray()
}

<#
  The server's load order with light plugins in it.

    $Wanted   the plugin list's enabled names, the five masters in front
    $Ccc      Skyrim.ccc's names
    $Info     name to header (Light, Master) for each plugin that is in Data
    $Prior    the names the server's own list has now, empty for a new order

  Returns Order (every plugin, full and light, in the game's order), and for
  saying what happened: Full and Light (each kind in its index order),
  AddedFull, AddedLight, Removed (the server had them, the list does not),
  NewFullMasters (new master flagged full plugins, which the game hoists to
  the front, so they cannot go on the end of an order a world is keyed to),
  LightOutOfPlace (light plugins that the game would load before a light
  plugin the kept order puts in front of them, so their light index would
  not be the server's), and LightKept (false when there was no light order
  to keep and this one was taken from the list).

    $Insert   Skyrim.ccc plugins a keep-the-world move puts in where the
              game loads them (docs\LOAD-ORDER-MOVE.md), empty for none

  A KEEP-THE-WORLD MOVE. The saves keep every form by its plugin's name
  (#6237, #6245), so a plugin the game loads ahead of plugins the world
  already holds no longer has to go on the end. A new plugin that $Insert
  names and Skyrim.ccc lists goes where the game puts it: a full one after
  the five masters and any kept Skyrim.ccc plugin that file lists before it,
  a light one among the kept light plugins the same way (_ResourcePack.esl
  is Skyrim.ccc's last line). It is in InsertedFull or InsertedLight, never
  in NewFullMasters or LightOutOfPlace. Moved lists every kept plugin whose
  index this changes ({ Name, Light, From, To }), which is what the saves
  and the clients have to follow. One $Insert names that Skyrim.ccc does not
  list goes on the end as before, and is refused as before when it is a
  master.
#>
function Get-ThornswoodServerOrder([string[]]$Wanted, [string[]]$Ccc, [hashtable]$Info, [string[]]$Prior, [string[]]$Insert = @()) {
    $game = Get-ThornswoodGameSequence $Wanted $Ccc $Info
    $isLight = @{}
    foreach ($n in $game) { $isLight[$n.ToLowerInvariant()] = [bool]$Info[$n].Light }
    $gameFull = @($game | Where-Object { -not $isLight[$_.ToLowerInvariant()] })
    $gameLight = @($game | Where-Object { $isLight[$_.ToLowerInvariant()] })
    $cccSet = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($c in @($Ccc)) { $t = "$c".Trim(); if ($t.Length) { [void]$cccSet.Add($t) } }

    $byLower = @{}
    foreach ($n in $game) { $byLower[$n.ToLowerInvariant()] = $n }
    $priorFull = New-Object Collections.Generic.List[string]
    $priorLight = New-Object Collections.Generic.List[string]
    $removed = New-Object Collections.Generic.List[string]
    $placed = @{}
    foreach ($raw in @($Prior)) {
        $p = @("$raw".Trim() -split '[\\/]')[-1]
        if ($p.Length -eq 0) { continue }
        $k = $p.ToLowerInvariant()
        if ($placed.ContainsKey($k)) { continue }
        $placed[$k] = $true
        if (-not $byLower.ContainsKey($k)) { [void]$removed.Add($p); continue }
        if ($isLight[$k]) { [void]$priorLight.Add($byLower[$k]) } else { [void]$priorFull.Add($byLower[$k]) }
    }

    # A keep-the-world move's plugins (see above): named in $Insert and
    # listed in Skyrim.ccc, each with its line in that file.
    $cccRank = @{}
    $line = 0
    foreach ($c in @($Ccc)) { $t = "$c".Trim(); if ($t.Length -and -not $cccRank.ContainsKey($t.ToLowerInvariant())) { $cccRank[$t.ToLowerInvariant()] = $line }; $line++ }
    $insertSet = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($n in @($Insert)) { $t = "$n".Trim(); if ($t.Length -and $cccRank.ContainsKey($t.ToLowerInvariant())) { [void]$insertSet.Add($t) } }
    $baseSet = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($m in $script:ThornswoodBaseMasters) { [void]$baseSet.Add($m) }
    # Where the game puts $Name in $List: after every entry ahead of it, the
    # five masters and the Skyrim.ccc plugins that file lists first.
    $placeOf = {
        param($List, [string]$Name)
        $mine = $cccRank[$Name.ToLowerInvariant()]
        $i = 0
        while ($i -lt $List.Count) {
            $k = ([string]$List[$i]).ToLowerInvariant()
            if ($baseSet.Contains($k) -or ($cccRank.ContainsKey($k) -and $cccRank[$k] -lt $mine)) { $i++ } else { break }
        }
        return $i
    }

    $full = New-Object Collections.Generic.List[string]
    $addedFull = New-Object Collections.Generic.List[string]
    $insertedFull = New-Object Collections.Generic.List[string]
    if ($priorFull.Count) {
        foreach ($n in $priorFull) { [void]$full.Add($n) }
        foreach ($n in $gameFull) {
            if ($placed.ContainsKey($n.ToLowerInvariant())) { continue }
            if ($insertSet.Contains($n)) { $full.Insert((& $placeOf $full $n), $n); [void]$insertedFull.Add($n) }
            else { [void]$full.Add($n); [void]$addedFull.Add($n) }
        }
    } else {
        foreach ($n in $gameFull) { [void]$full.Add($n) }
    }
    $newFullMasters = @($addedFull | Where-Object { Test-ThornswoodLoadsAsMaster $_ $Info[$_] })
    if (-not $priorFull.Count) { $newFullMasters = @() }

    $light = New-Object Collections.Generic.List[string]
    $addedLight = New-Object Collections.Generic.List[string]
    $insertedLight = New-Object Collections.Generic.List[string]
    $kept = $priorLight.Count -gt 0
    if ($kept) {
        foreach ($n in $priorLight) { [void]$light.Add($n) }
        foreach ($n in $gameLight) {
            if ($placed.ContainsKey($n.ToLowerInvariant())) { continue }
            if ($insertSet.Contains($n)) { $light.Insert((& $placeOf $light $n), $n); [void]$insertedLight.Add($n) }
            else { [void]$light.Add($n); [void]$addedLight.Add($n) }
        }
    } else {
        foreach ($n in $gameLight) { [void]$light.Add($n) }
    }

    # Every kept plugin whose index the move changes, each kind on its own.
    $moved = New-Object Collections.Generic.List[object]
    $addMoves = {
        param($Was, $NowList, [bool]$IsLight)
        $now = @{}
        for ($i = 0; $i -lt $NowList.Count; $i++) { $now[([string]$NowList[$i]).ToLowerInvariant()] = $i }
        for ($i = 0; $i -lt $Was.Count; $i++) {
            $to = $now[([string]$Was[$i]).ToLowerInvariant()]
            if ($null -ne $to -and $to -ne $i) { [void]$moved.Add([pscustomobject]@{ Name = [string]$Was[$i]; Light = $IsLight; From = $i; To = $to }) }
        }
    }
    & $addMoves $priorFull $full $false
    & $addMoves $priorLight $light $true

    # The game's own rule over the kept light order: the Skyrim.ccc ones
    # first, then the ones it loads as masters (an .esl always), then the
    # rest. A light plugin that comes after one of a later group would be
    # given an earlier light index by the game than by the server: a new
    # one of those cannot go on the end of a light order a world is keyed to,
    # the same as a new full master.
    $outOfPlace = New-Object Collections.Generic.List[string]
    $rank = 0
    foreach ($n in $light) {
        $r = if ($cccSet.Contains($n)) { 0 } elseif (Test-ThornswoodLoadsAsMaster $n $Info[$n]) { 1 } else { 2 }
        if ($r -lt $rank) { [void]$outOfPlace.Add($n) } else { $rank = $r }
    }

    # Into the game's order: each place the list gives a full plugin is
    # filled from the full order, each place it gives a light plugin from the
    # light order. So light and full plugins sit among each other where the
    # game puts them, and each kind is in the order its indices come from.
    $order = New-Object Collections.Generic.List[string]
    $fi = 0; $li = 0
    foreach ($n in $game) {
        if ($isLight[$n.ToLowerInvariant()]) { [void]$order.Add($light[$li]); $li++ }
        else { [void]$order.Add($full[$fi]); $fi++ }
    }

    return [pscustomobject]@{
        Order = [string[]]$order.ToArray()
        Full = [string[]]$full.ToArray()
        Light = [string[]]$light.ToArray()
        AddedFull = [string[]]$addedFull.ToArray()
        AddedLight = [string[]]$addedLight.ToArray()
        Removed = [string[]]$removed.ToArray()
        NewFullMasters = [string[]]$newFullMasters
        LightOutOfPlace = [string[]]$outOfPlace.ToArray()
        LightKept = $kept
        InsertedFull = [string[]]$insertedFull.ToArray()
        InsertedLight = [string[]]$insertedLight.ToArray()
        Moved = [object[]]$moved.ToArray()
    }
}

<#
  The plugin list in the order Thornswood-Last.esp was built against (#2468).

    $Wanted    the plugin list's enabled names
    $Recorded  game\data\last-plugin.json's loadOrder

  Get-ThornswoodServerOrder keeps each kind's order but takes the places
  full and light plugins hold among each other from the list it is given,
  and that is the order every machine loads: the launcher puts the named
  plugins into the server's whole order (LoadOrder.ReorderWhole). Which of
  two plugins wins a record depends on those places, and the last plugin
  copies the winners of one order. On One on 17 Oct Vortex sorted its list
  again at 6:32 PM: the same full order and the same light order, 26 places
  between them changed, and the live deploy took them from the list, so
  the main Ship refused the plugin ("at position 10 this release loads
  RaceCompatibility.esm and the plugin was built with
  AHZmoreHUDInventory.esl"). The list given here is in the recorded order,
  so the places come from the plugin's own record and never from a
  machine's sort.

  Returns Wanted (the recorded names the list enables, in the recorded
  order, then any it enables that the record does not name) and NotRecorded
  (those last ones, which mean the plugin was built for another list).
#>
function Get-ThornswoodRecordedSequence([string[]]$Wanted, [string[]]$Recorded) {
    $byLower = @{}
    foreach ($w in @($Wanted)) { $t = "$w".Trim(); if ($t.Length -and -not $byLower.ContainsKey($t.ToLowerInvariant())) { $byLower[$t.ToLowerInvariant()] = $t } }
    $out = New-Object Collections.Generic.List[string]
    $placed = @{}
    foreach ($r in @($Recorded)) {
        $k = "$r".Trim().ToLowerInvariant()
        if ($k.Length -eq 0 -or $placed.ContainsKey($k) -or -not $byLower.ContainsKey($k)) { continue }
        $placed[$k] = $true
        [void]$out.Add($byLower[$k])
    }
    $notRecorded = New-Object Collections.Generic.List[string]
    foreach ($w in @($Wanted)) {
        $t = "$w".Trim(); $k = $t.ToLowerInvariant()
        if ($t.Length -eq 0 -or $placed.ContainsKey($k)) { continue }
        $placed[$k] = $true
        [void]$out.Add($t); [void]$notRecorded.Add($t)
    }
    return [pscustomobject]@{
        Wanted = [string[]]$out.ToArray()
        NotRecorded = [string[]]$notRecorded.ToArray()
    }
}
