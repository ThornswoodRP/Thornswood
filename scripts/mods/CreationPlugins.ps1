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
