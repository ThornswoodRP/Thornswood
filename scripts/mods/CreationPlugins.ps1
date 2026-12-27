<#
.SYNOPSIS
  Reads records\creation-plugins.json, the Skyrim.ccc plugins the game loads straight after the five masters (docs\LOAD-ORDER-MOVE.md).

.DESCRIPTION
  records\creation-plugins.json, the Skyrim.ccc plugins the servers and
  everyone who plays load (docs\LOAD-ORDER-MOVE.md). Dot-sourced by
  scripts\deploy\Deploy-Gamemode.ps1, ContentPaths.ps1,
  scripts\release\CollectionRecord.ps1 and Rehearse-OnBox.ps1, each only
  when it is there beside them (a harness's scratch tree may hold none,
  which names no plugin, the refusal there always was); defines
  functions and nothing else. Runs in PowerShell 7.

      Read-ThornswoodCreationPlugins -Repo <checkout>

  Returns the rows in the record's order ({ Name; Size; Sha256; Sha1 }), or
  none when the checkout has no record. A record that is there and wrong
  throws, naming why: guessing which plugins the game loads first would
  write an order no game loads.

  THE FILES ON THE BOX. The box has no Skyrim. A Skyrim.ccc plugin and the
  archive of the same name (its strings and meshes) reach it from Patrick's
  PC by scripts\mods\Send-GameArchives.ps1, into the Creation folder of the
  game archive store (OnBox.ps1, $ThornswoodGameArchiveStore and
  $ThornswoodCreationFolder), held there to records\skyrim-files.json. What
  puts them in a server folder takes them from there, checked again:
  Rehearse-OnBox.ps1 -KeepWorldMove into the restored copy, and
  Deploy-DevGamemode.ps1 -LoadOrder -FromRecord and Deploy-Server.ps1
  -FromStore -FromRecord into the server's plugins folder (the deploy agent
  does the same in C#, tools\DeployAgent\ServerOrder.cs).

      Get-ThornswoodCreationFiles -Repo <checkout> [-Names <plugin>,...]
      Test-ThornswoodCreationFile <row> <path>
      Copy-ThornswoodCreationFiles <rows> -From <folder> -To <folder>
      Get-ThornswoodCreationSend -Repo <checkout> -Order <names> -There <sizes> -From <folder>

  A row is one file: the plugin, held to the record's sha256 when the record
  names it and to records\skyrim-files.json's sha1 when only -Names does
  (a move rehearsed before the record names it), and its archive when
  records\skyrim-files.json has one, held to that sha1. Each throws a plain
  line, naming the file and what to run, when a file is missing or wrong.
#>


function Read-ThornswoodCreationPlugins([string]$Repo) {
    $path = Join-Path $Repo 'records\creation-plugins.json'
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return @() }
    try { $doc = [IO.File]::ReadAllText($path) -replace '^\uFEFF', '' | ConvertFrom-Json }
    catch { throw "$path does not read as JSON: $($_.Exception.Message)" }
    if ([string]$doc.version -ne '1') { throw "$path is not a version 1 record of the Creation Club plugins the servers load" }
    $seen = @{}
    $out = @()
    foreach ($r in @($doc.plugins)) {
        $n = [string]$r.name
        if ($n -notmatch '^cc[a-z]{3}sse\d{3}.*\.es[ml]$') { throw "$path names $n, which is not a Creation Club plugin's name" }
        if ($seen.ContainsKey($n.ToLowerInvariant())) { throw "$path names $n twice" }
        $seen[$n.ToLowerInvariant()] = $true
        if ([string]$r.sha256 -notmatch '^[0-9a-f]{64}$' -or [string]$r.sha1 -notmatch '^[0-9a-f]{40}$' -or -not ([int64]$r.size -gt 0)) {
            throw "$path gives $n no size, sha256 and sha1"
        }
        $out += [pscustomobject]@{ Name = $n; Size = [int64]$r.size; Sha256 = [string]$r.sha256; Sha1 = [string]$r.sha1 }
    }
    return $out
}

# The files each named plugin brings: the plugin, and the archive of the
# same name when records\skyrim-files.json has one. -Names are the plugins a
# move names before the record does (Rehearse-Restore -Insert,
# Send-GameArchives.ps1 -Insert); with none, the record's. Every row is held
# to records\skyrim-files.json, the game's own bytes, and a plugin the record
# names to its sha256 as well. Rows: { Plugin; File; Bytes; Sha1; Sha256 },
# Sha256 empty where only the sha1 is known.
function Get-ThornswoodCreationFiles([string]$Repo, [string[]]$Names = @()) {
    $record = @(Read-ThornswoodCreationPlugins $Repo)
    $Names = @(@($Names) | ForEach-Object { ([string]$_) -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    if (-not $Names.Count) { $Names = @($record | ForEach-Object { $_.Name }) }
    if (-not $Names.Count) { return @() }
    $filesPath = Join-Path $Repo 'records\skyrim-files.json'
    if (-not (Test-Path -LiteralPath $filesPath -PathType Leaf)) { throw "there is no $filesPath, so a Creation Club plugin has no recorded bytes to be held to" }
    $files = ([IO.File]::ReadAllText($filesPath) -replace ('^' + [char]0xFEFF), '' | ConvertFrom-Json).files
    $out = @()
    foreach ($n in $Names) {
        if ($n -notmatch '^cc[a-z]{3}sse\d{3}-[A-Za-z0-9_-]+\.es[ml]$') { throw "$n is not a Creation Club plugin's name" }
        $sf = $files.PSObject.Properties["Data\$n"]
        if (-not $sf -or [string]$sf.Value.sha1 -notmatch '^[0-9a-f]{40}$' -or -not ([int64]$sf.Value.bytes -gt 0)) {
            throw "records\skyrim-files.json has no size and sha1 for Data\$n, so it is not a file of the Skyrim build the servers run"
        }
        $r = @($record | Where-Object { $_.Name -ieq $n }) | Select-Object -First 1
        if ($r -and ($r.Size -ne [int64]$sf.Value.bytes -or $r.Sha1 -ne [string]$sf.Value.sha1)) {
            throw "records\creation-plugins.json gives $n other bytes than records\skyrim-files.json does"
        }
        $out += [pscustomobject]@{ Plugin = $n; File = $n; Bytes = [int64]$sf.Value.bytes; Sha1 = [string]$sf.Value.sha1; Sha256 = $(if ($r) { $r.Sha256 } else { '' }) }
        $bsa = [IO.Path]::GetFileNameWithoutExtension($n) + '.bsa'
        $sb = $files.PSObject.Properties["Data\$bsa"]
        if ($sb) {
            if ([string]$sb.Value.sha1 -notmatch '^[0-9a-f]{40}$' -or -not ([int64]$sb.Value.bytes -gt 0)) { throw "records\skyrim-files.json gives Data\$bsa no size and sha1" }
            $out += [pscustomobject]@{ Plugin = $n; File = $bsa; Bytes = [int64]$sb.Value.bytes; Sha1 = [string]$sb.Value.sha1; Sha256 = '' }
        }
    }
    return $out
}

function Get-ThornswoodCreationHash([string]$Path, [string]$Algo) {
    $h = if ($Algo -eq 'sha1') { [Security.Cryptography.SHA1]::Create() } else { [Security.Cryptography.SHA256]::Create() }
    $s = [IO.File]::OpenRead($Path)
    try { return ([BitConverter]::ToString($h.ComputeHash($s)) -replace '-', '').ToLowerInvariant() } finally { $s.Close(); $h.Dispose() }
}

# Null when the file at $Path is the row's bytes, otherwise why not, in a
# few words: "is not there", "is 15 bytes, the record says 1,425,176", or the
# hash it has. The size goes first, so a wrong file is told without reading it.
function Test-ThornswoodCreationFile($Row, [string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return 'is not there' }
    $len = (Get-Item -LiteralPath $Path).Length
    if ($len -ne $Row.Bytes) { return ('is {0:N0} bytes, the record says {1:N0}' -f $len, $Row.Bytes) }
    $algo = if ($Row.Sha256) { 'sha256' } else { 'sha1' }
    $want = if ($Row.Sha256) { $Row.Sha256 } else { $Row.Sha1 }
    $got = Get-ThornswoodCreationHash $Path $algo
    if ($got -ne $want) { return "has $algo $got, the record says $want" }
    return $null
}

# Puts each row's file from -From (the store's Creation folder) into -To, a
# server folder's plugins, checking it in the store first and in -To after.
# A file -To holds at the row's bytes already stays. Throws, naming every
# file that is missing or wrong in the store, before anything is copied.
# Returns one line for each file.
function Copy-ThornswoodCreationFiles($Rows, [string]$From, [string]$To) {
    $bad = @()
    foreach ($r in @($Rows)) {
        $why = Test-ThornswoodCreationFile $r (Join-Path $From $r.File)
        if ($why) { $bad += ($r.File + ' ' + $why) }
    }
    if ($bad.Count) {
        throw ('the box''s store of the game''s own files, ' + $From + ', does not hold ' + ($bad -join '; ') +
               '. Send them from Patrick''s PC with scripts\mods\Send-GameArchives.ps1 (docs\LOAD-ORDER-MOVE.md, step 3).')
    }
    New-Item -ItemType Directory -Force -Path $To | Out-Null
    $said = @()
    foreach ($r in @($Rows)) {
        $at = Join-Path $To $r.File
        if (-not (Test-ThornswoodCreationFile $r $at)) { $said += ('HAS {0}, the recorded bytes' -f $r.File); continue }
        $part = $at + '.incoming'
        Copy-Item -LiteralPath (Join-Path $From $r.File) -Destination $part -Force
        $why = Test-ThornswoodCreationFile $r $part
        if ($why) { Remove-Item -LiteralPath $part -Force; throw ($r.File + ' copied into ' + $To + ' ' + $why + ', so it was deleted there.') }
        Move-Item -LiteralPath $part -Destination $at -Force
        $said += ('PLACED {0} from {1}, {2:N0} bytes, {3}' -f $r.File, $From, $r.Bytes, $(if ($r.Sha256) { 'sha256 ' + $r.Sha256.Substring(0, 12) } else { 'sha1 ' + $r.Sha1.Substring(0, 12) }))
    }
    return $said
}

# For a deploy that moves a server to the recorded order from the box
# (Deploy-DevGamemode.ps1 -LoadOrder -FromRecord, Deploy-Server.ps1
# -FromStore -FromRecord): of the plugins -Order names, the ones the record
# names, with their archives, that the server's plugins folder does not hold
# at the recorded size (-There, a name to size table of every file in it),
# each from -From after it is checked there. Returns { Names, Send, Changed }:
# the record's plugins the order names, the files to send, and one line for
# each. Throws, naming what is missing or wrong in the store and what to run,
# before anything is sent.
function Get-ThornswoodCreationSend([string]$Repo, [string[]]$Order, [hashtable]$There, [string]$From) {
    $named = @(Read-ThornswoodCreationPlugins $Repo | ForEach-Object { $_.Name })
    $names = @(@($Order) | Where-Object { $o = $_; @($named | Where-Object { $_ -ieq $o }).Count })
    $send = @(); $changed = @(); $bad = @()
    if ($names.Count) {
        foreach ($r in @(Get-ThornswoodCreationFiles $Repo $names)) {
            $has = $There.ContainsKey($r.File)
            if ($has -and [int64]$There[$r.File] -eq $r.Bytes) { continue }
            $p = Join-Path $From $r.File
            $why = Test-ThornswoodCreationFile $r $p
            if ($why) { $bad += ($r.File + ' ' + $why); continue }
            $send += $p
            $changed += ('{0}  {1} -> {2:N0} bytes, the game''s own, from {3}' -f $r.File, $(if ($has) { '{0:N0} bytes' -f [int64]$There[$r.File] } else { 'not on the box' }), $r.Bytes, $From)
        }
    }
    if ($bad.Count) {
        throw ('the order names ' + ($names -join ', ') + ', a file of Skyrim itself that the server does not hold, and the box''s store of them, ' + $From +
               ', does not hold ' + ($bad -join '; ') + '. Send it from Patrick''s PC with scripts\mods\Send-GameArchives.ps1 (docs\LOAD-ORDER-MOVE.md, step 3).')
    }
    return [pscustomobject]@{ Names = $names; Send = $send; Changed = $changed }
}
