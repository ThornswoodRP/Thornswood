<#
  test-4761-ship-ready-vortex-rows.ps1

      pwsh -NoProfile -File .\tests\test-4761-ship-ready-vortex-rows.ps1

  #4761. Check-ShipReady.ps1's rows for the collection's revision, the Vortex
  profile and the record of what came from Vortex could each be switched off
  with every harness still passing: none ran them against a Vortex state.
  And the collection row kept a rule of its own for which collection to ask
  about, which named none without a config.json, so on a ship root, whose
  launcher is never started and which has none (#2603), the revision was
  never asked. Ship asks Get-ShipCollectionUrl, which takes the launcher's
  own collection there, and stops on a config.json that does not read.

  Check-ShipReady.ps1 runs whole here, from a copy of the repository, against
  a ship root and a Vortex of the harness's own (APPDATA), with a
  NexusPublished.ps1 in the copy that says revision 5, as
  tests\fixtures\collection-revision.ps1 does, so nothing asks Nexus.

    A  the collection row: a ship root with no config.json is asked about
       the launcher's own collection, and is a gap when Vortex has an older
       revision than Nexus, and passes on the newest;
    B  a config.json naming another collection is asked about that one;
    C  a config.json that does not read is a gap, as it stops a Ship, and
       no revision is asked in its place;
    D  the profile row: no profile, and a profile Vortex never deployed into,
       are gaps; a deployed one passes;
    E  the record row: a game folder with no record is a gap, one with a
       record passes;
    F  each check, switched off in a copy of the script, fails the part
       above that holds it, and so does the rule this replaced.

  Writes only under the temp folder.
#>
# Scripts this runs whole go to a stand-in box, so the freshness guard lets them be (#2118).
$env:THORNSWOOD_HARNESS = '1'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$utf8 = New-Object Text.UTF8Encoding($false)
$shell = (Get-Process -Id $PID).Path
function Put([string]$file, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    [IO.File]::WriteAllText($file, $text, $utf8)
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4761-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$oldLocal = $env:LOCALAPPDATA
$oldApp = $env:APPDATA
try {
    # ---- the copy of the repository --------------------------------------------
    $copy = Join-Path $T 'repo'
    New-Item -ItemType Directory -Force -Path (Join-Path $copy 'launcher\app') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts') -Destination (Join-Path $copy 'scripts') -Recurse
    Copy-Item -LiteralPath (Join-Path $repo 'records') -Destination (Join-Path $copy 'records') -Recurse
    Copy-Item -LiteralPath (Join-Path $repo 'launcher\app\VortexProfileState.cs') -Destination (Join-Path $copy 'launcher\app')
    Put (Join-Path $copy 'scripts\release\NexusPublished.ps1') "param([string]`$Slug, [string]`$Game)`r`nreturn 5`r`n"
    $real = Join-Path $copy 'scripts\release\Check-ShipReady.ps1'
    $src = [IO.File]::ReadAllText($real)
    $env:LOCALAPPDATA = Join-Path $T 'localappdata'
    New-Item -ItemType Directory -Force -Path $env:LOCALAPPDATA | Out-Null

    # One machine: a Vortex under its own APPDATA and a ship root.
    #   $installed  slug = revision Vortex has installed, as the folders
    #               LoadOrder.ps1 reads where Vortex keeps no database
    #   $vprofile   'none', 'empty' (a profile never deployed into) or 'deployed'
    #   $config     config.json's text, or $null for none
    #   $record     lines of Profile\OwnGame\files.txt, or $null for none
    $n = 0
    function Machine([hashtable]$installed, [string]$vprofile, $config, $record) {
        $script:n++
        $m = Join-Path $T ('m' + $script:n)
        $vortex = Join-Path $m 'appdata\Vortex'
        foreach ($slug in $installed.Keys) {
            New-Item -ItemType Directory -Force -Path (Join-Path $vortex ('skyrimse\mods\collection_' + $slug + '_' + $installed[$slug] + '_2026-11-29T00-00-00Z')) | Out-Null
        }
        if ($vprofile -ne 'none') {
            Put (Join-Path $vortex 'state.v2\000003.log') '"profileId":"p4761","profileName":"Thornswood"'
            New-Item -ItemType Directory -Force -Path (Join-Path $vortex 'skyrimse\profiles\p4761') | Out-Null
            if ($vprofile -eq 'deployed') { Put (Join-Path $vortex 'skyrimse\profiles\p4761\plugins.txt') "*Thornswood.esp`r`n" }
        }
        $root = Join-Path $m 'root'
        New-Item -ItemType Directory -Force -Path (Join-Path $root 'Game') | Out-Null
        if ($null -ne $config) { Put (Join-Path $root 'config.json') $config }
        if ($null -ne $record) { Put (Join-Path $root 'Profile\OwnGame\files.txt') (($record -join "`r`n") + "`r`n") }
        return [pscustomobject]@{ AppData = (Join-Path $m 'appdata'); Root = $root }
    }
    # What Check-ShipReady.ps1, or a copy of it, says on that machine.
    function Ready($machine, [string]$script = $real) {
        $env:APPDATA = $machine.AppData
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(& $shell -NoProfile -File $script -NoVps -NoPause -Root $machine.Root 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        return ($o -join "`n")
    }
    $ess = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/'

    $behind = Machine @{ '7essxf' = 3 } 'empty' $null $null
    $current = Machine @{ '7essxf' = 5 } 'deployed' $null @('Data\Skyrim.esm', 'Data\Thornswood.esp')
    $other = Machine @{ '7essxf' = 3; 'tyfwjk' = 5 } 'deployed' ('{ "CollectionUrl": "' + $ess + 'tyfwjk" }') @('Data\Skyrim.esm')
    $broken = Machine @{ '7essxf' = 5 } 'none' '{ not json' @('Data\Skyrim.esm')

    # Each part is a test of what a run said, kept so F can run it again.
    $parts = [ordered]@{
        'A  with no config.json, the launcher''s own collection behind Nexus is a gap' = @($behind, {
            param($o) $o -match 'NO\s+the collection here is the newest published on Nexus\s+\(7essxf, revision 3, newest 5\)' })
        'A  and on the newest it passes' = @($current, {
            param($o) $o -match 'yes\s+the collection here is the newest published on Nexus\s+\(7essxf, revision 5, newest 5\)' })
        'B  a config.json naming another collection is asked about that one' = @($other, {
            param($o) $o -match 'yes\s+the collection here is the newest published on Nexus\s+\(tyfwjk, revision 5, newest 5\)' })
        'C  a config.json that does not read is a gap, naming the file' = @($broken, {
            param($o) $o -match 'NO\s+its config\.json reads\s+\(\S*config\.json does not read' })
        'C  and no revision is asked in its place' = @($broken, {
            param($o) $o -match 'NO\s+its config\.json reads' -and $o -notmatch 'the collection here is the newest published on Nexus' })
        'D  no Vortex profile named Thornswood is a gap' = @($broken, {
            param($o) $o -match 'NO\s+Vortex has a profile named Thornswood, deployed' })
        'D  nor is one Vortex never deployed into enough' = @($behind, {
            param($o) $o -match 'NO\s+Vortex has a profile named Thornswood, deployed' })
        'D  and a deployed one passes' = @($current, {
            param($o) $o -match 'yes\s+Vortex has a profile named Thornswood, deployed\s+\(\S*p4761\)' })
        'E  a game folder with no record of what came from Vortex is a gap' = @($behind, {
            param($o) $o -match 'NO\s+the record of what came from Vortex exists\s+\(0 lines\)' })
        'E  and one with a record passes' = @($current, {
            param($o) $o -match 'yes\s+the record of what came from Vortex exists\s+\(2 lines\)' })
    }
    $said = @{}
    foreach ($what in $parts.Keys) {
        $machine = $parts[$what][0]
        if (-not $said.ContainsKey($machine.Root)) { $said[$machine.Root] = Ready $machine }
        $ok = [bool](& $parts[$what][1] $said[$machine.Root])
        Yes $what $ok
        if (-not $ok) { Write-Host ('      it said: ' + (($said[$machine.Root] -split "`n" | Where-Object { $_ -match 'collection|Vortex|config' }) -join ' | ')) }
    }

    # ---- F: each check switched off ---------------------------------------------
    # Each copy changes one check, and the part named must fail on it. The text
    # it replaces has to be there, or the copy would test nothing.
    $off = @(
        @('the revision forced to pass', '(-not $cs.Behind)', '$true', 'A  with no config.json, the launcher''s own collection behind Nexus is a gap'),
        @('config.json''s collection not passed', 'Get-CollectionState $colUrl', 'Get-CollectionState ''''', 'B  a config.json naming another collection is asked about that one'),
        @('a config.json that does not read let through', 'catch { $colWhy = $_.Exception.Message }', 'catch { }', 'C  a config.json that does not read is a gap, naming the file'),
        @('the rule this replaced: config.json''s collection or none', '$colUrl = Get-ShipCollectionUrl $Root',
          '$c = Join-Path $Root ''config.json''; if (Test-Path -LiteralPath $c) { $colUrl = [string](Get-Content -LiteralPath $c -Raw | ConvertFrom-Json).CollectionUrl }',
          'A  with no config.json, the launcher''s own collection behind Nexus is a gap'),
        @('the profile forced to pass', '([bool]$vpDir)', '$true', 'D  nor is one Vortex never deployed into enough'),
        @('the record forced to pass', '($recLines -gt 0)', '$true', 'E  a game folder with no record of what came from Vortex is a gap')
    )
    $i = 0
    foreach ($o in $off) {
        $i++
        $there = $src.Contains($o[1])
        Yes ('F  ' + $o[0] + ': the script has the check') $there
        if (-not $there) { continue }
        $mutant = Join-Path $copy ('scripts\release\Check-ShipReady-off' + $i + '.ps1')
        Put $mutant ($src.Replace($o[1], $o[2]))
        $part = $parts[$o[3]]
        Yes ('F    and with it off, "' + $o[3].Substring(3) + '" fails') (-not [bool](& $part[1] (Ready $part[0] $mutant)))
    }
}
finally {
    $env:LOCALAPPDATA = $oldLocal
    $env:APPDATA = $oldApp
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
