<#
  test-4861-collection-refusals.ps1

      pwsh -NoProfile -File .\tests\test-4861-collection-refusals.ps1

  #4861. Install-NexusRevision.ps1 refuses a collection it would not lay out
  the way Vortex does, before anything is downloaded, with what
  NexusLayout.Unsupported lists. Taking out any one of those refusals, one at
  a time, failed no test but two (optional and phase), so a refusal could go
  and every test still pass.

  This compiles the real scripts\release\NexusLayout.cs, reads a
  collection.json that is laid out here and finds nothing to refuse, then
  changes it one way at a time and holds that Unsupported names exactly that
  change, and only it:
    the collection's game, a section Vortex does not write, a source that is
    not Nexus, an optional mod, a later phase, fileOverrides, instructions, a
    mod for another game, a mod type not deployed here, installer choices
    that are not FOMOD, FOMOD choices with no options, hashes beside choices,
    a hashes item with no md5, an entry with no md5 or size or ids, one
    archive listed twice, a mod rule of a type not done here, a rule naming a
    mod by name rather than its archive (either side), a conflicts rule
    between two mods of the collection, LOOT groups, a plugin rule with more
    than after, and no plugins list.
  Offline: no Nexus, no 7-Zip, nothing laid out.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')   # the build's SDK and C# version (#2821, #4823)
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Done { Write-Host ''; Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail); if ($script:fail) { exit 1 } else { exit 0 } }

[void](Add-LauncherType -File (Join-Path $repo 'scripts/release/NexusLayout.cs'))
Yes 'the real NexusLayout.cs compiles' ([bool]('Thornswood.Layout.NexusLayout' -as [type]))
if (-not ('Thornswood.Layout.NexusLayout' -as [type])) { Done }

$md5A = 'a' * 32; $md5B = 'b' * 32
function Mod([string]$name, [int]$id, [string]$md5) {
    return [ordered]@{
        name = $name; version = '1.0'; optional = $false; domainName = 'skyrimspecialedition'; phase = 0
        source = [ordered]@{ type = 'nexus'; modId = $id; fileId = (900000 + $id); md5 = $md5; fileSize = 1234; logicalFilename = $name; updatePolicy = 'exact' }
        author = 'Someone'; details = [ordered]@{ category = 'Misc'; type = '' }
    }
}
function Base {
    return [ordered]@{
        info = [ordered]@{ author = 'Someone'; name = 'Made Up'; domainName = 'skyrimspecialedition'; gameVersions = @('1.6.1170.0') }
        mods = @((Mod 'Alpha' 101 $md5A), (Mod 'Beta' 102 $md5B))
        modRules = @([ordered]@{ type = 'after'; source = [ordered]@{ fileMD5 = $md5B; logicalFileName = 'Beta' }; reference = [ordered]@{ fileMD5 = $md5A; logicalFileName = 'Alpha' } })
        tools = @()
        plugins = @([ordered]@{ name = 'Alpha.esp'; enabled = $true }, [ordered]@{ name = 'Beta.esp'; enabled = $true })
        pluginRules = [ordered]@{ plugins = @([ordered]@{ name = 'beta.esp'; after = @('alpha.esp') }); groups = @() }
        collectionConfig = [ordered]@{ recommendNewProfile = $true }
    }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4861-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Force -Path $T | Out-Null
$script:n = 0
function Refusals($c) {
    $script:n++
    $f = Join-Path $T ('collection-' + $script:n + '.json')
    [IO.File]::WriteAllText($f, ($c | ConvertTo-Json -Depth 12))
    $col = [Thornswood.Layout.NexusLayout]::ReadCollection($f)
    return , @([Thornswood.Layout.NexusLayout]::Unsupported($col, 'skyrimspecialedition'))
}
try {
    $none = Refusals (Base)
    Yes 'a collection laid out here has nothing refused' ($none.Count -eq 0)
    foreach ($x in $none) { Write-Host "      refused: $x" }

    # Each: what it is, how the base is changed, the one line Unsupported must give.
    $cases = @(
        @('a collection for another game', { param($c) $c.info.domainName = 'skyrim'; foreach ($m in $c.mods) { $m.domainName = 'skyrim' } }, 'the collection is for skyrim, not skyrimspecialedition'),
        @('a section Vortex does not write', { param($c) $c['extras'] = @(1) }, 'collection.json has a "extras" section, which Vortex at 2e29b16d does not write'),
        @('a mod whose source is not Nexus', { param($c) $c.mods[0].source.type = 'direct' }, 'Alpha: its source is direct, and only Nexus mods are downloaded here'),
        @('an optional mod', { param($c) $c.mods[0].optional = $true }, 'Alpha (mod 101, file 900101) is optional, and Vortex asks which optional mods to install'),
        @('a mod in a later phase', { param($c) $c.mods[1].phase = 2 }, 'Beta (mod 102, file 900102) is in phase 2; Vortex deploys between phases, which changes what a later installer sees'),
        @('a mod with fileOverrides', { param($c) $c.mods[0]['fileOverrides'] = @('Data\Alpha.esp') }, 'Alpha (mod 101, file 900101) has fileOverrides'),
        @('a mod with instructions', { param($c) $c.mods[0]['instructions'] = 'Read me first' }, 'Alpha (mod 101, file 900101) has instructions for the person installing it'),
        @('a mod for another game', { param($c) $c.mods[1].domainName = 'skyrim' }, 'Beta (mod 102, file 900102) is for skyrim'),
        @('a mod type not deployed here', { param($c) $c.mods[0].details.type = 'enb' }, 'Alpha (mod 101, file 900101) is mod type "enb", which is not deployed here'),
        @('installer choices that are not FOMOD', { param($c) $c.mods[0]['choices'] = [ordered]@{ type = 'other'; options = @() } }, 'Alpha (mod 101, file 900101) has installer choices of type other'),
        @('FOMOD choices with no options list', { param($c) $c.mods[0]['choices'] = [ordered]@{ type = 'fomod' } }, 'Alpha (mod 101, file 900101) has FOMOD choices with no options list'),
        @('hashes beside choices', { param($c) $c.mods[0]['choices'] = [ordered]@{ type = 'fomod'; options = @() }; $c.mods[0]['hashes'] = @([ordered]@{ path = 'Alpha.esp'; md5 = $md5A }) }, 'Alpha (mod 101, file 900101) has both hashes and choices'),
        @('a hashes item with no md5', { param($c) $c.mods[0]['hashes'] = @([ordered]@{ path = 'Alpha.esp'; xxh64 = '1' }) }, 'Alpha (mod 101, file 900101) has a hashes item without a path and an md5 (an xxh64 list is not done here)'),
        @('a mod with no md5', { param($c) $c.mods[0].source.md5 = ''; $c.modRules = @() }, 'Alpha (mod 101, file 900101) does not give a file id, an md5 and a size to check the archive against'),
        @('a mod with no size', { param($c) $c.mods[0].source.fileSize = 0 }, 'Alpha (mod 101, file 900101) does not give a file id, an md5 and a size to check the archive against'),
        @('one archive listed twice', { param($c) $c.mods[1].source.md5 = $md5A; $c.modRules = @() }, 'Beta (mod 102, file 900102) and Alpha (mod 101, file 900101) are the same archive'),
        @('a mod rule of a type not done here', { param($c) $c.modRules[0].type = 'requires' }, 'a mod rule of type requires (Beta, Alpha)'),
        @('a rule naming its source by name, not its archive', { param($c) $c.modRules[0].source.fileMD5 = ''; $c.modRules[0].source['versionMatch'] = '1.0' }, 'a mod rule names Beta (mod 102, file 900102) by its name and version (1.0) rather than by the archive the collection lists'),
        @('a rule naming its reference by name, not its archive', { param($c) $c.modRules[0].reference.fileMD5 = '' }, 'a mod rule names Alpha (mod 101, file 900101) by its name and version (any) rather than by the archive the collection lists'),
        @('a conflicts rule between two mods of the collection', { param($c) $c.modRules[0].type = 'conflicts' }, 'Beta (mod 102, file 900102) has a conflicts rule against Alpha (mod 101, file 900101), which are both in the collection'),
        @('LOOT groups', { param($c) $c.pluginRules.groups = @([ordered]@{ name = 'Early' }) }, 'pluginRules has 1 LOOT groups, and LOOT''s group order is not done here'),
        @('a plugin rule with more than after', { param($c) $c.pluginRules.plugins[0]['group'] = 'Early' }, 'the plugin rule for beta.esp has group, and only after is checked here'),
        @('no plugins list', { param($c) $c.Remove('plugins') }, 'collection.json has no plugins list, so there is no order to write')
    )
    foreach ($k in $cases) {
        $c = Base
        & $k[1] $c
        $got = Refusals $c
        Yes ('{0} is refused, and nothing else is' -f $k[0]) ($got.Count -eq 1 -and $got[0] -eq $k[2])
        if (-not ($got.Count -eq 1 -and $got[0] -eq $k[2])) { foreach ($x in $got) { Write-Host "      refused: $x" } }
    }
}
finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Done
