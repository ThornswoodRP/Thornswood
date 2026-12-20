<#
  test-4798-made-here-not-gone.ps1

      pwsh -NoProfile -File .\tests\test-4798-made-here-not-gone.ps1

  Issue #4798. The launcher makes some files on every install before every
  Play: the menus from the game and from the collection's mods, and
  Thornswood-Last.esp from the recipe. (Until 14 Dec 2026 it built the
  animation and body files from Pandora and BodySlide too; since #4571 the
  machine that ships builds them and every release carries them, so a release
  that drops one lists it as gone like any file of ours.) A release that lists one of them as gone has the
  launcher delete it at the update, by name or by its sha256, and the next
  Play make it again. Publish-Update.ps1 kept Bethesda's files, one machine's,
  backups, the built files and Thornswood-Last.esp off its #1261 loop, but not
  the menus made from the mods, and nothing took such an entry off once it was
  on the list: records\shipped-not-ours.json names RaceMenu's
  Data\Interface\racesex_menu.swf, which the launcher now makes from RaceMenu's
  archive, and build-1.3.181's list carried it as gone.

  This holds, against the real code:
    1. Ship-Rules' Test-ShipMadeHere says yes to every file the launcher makes
       or builds on each computer, in either slash and any case, and no to a
       file of ours or another author's file it does not make;
    2. Ship-Rules' delete list names none of them;
    3. Publish-Update's block, lifted out between its markers and run, takes
       every one off the gone list whatever its value and leaves the rest; it
       sits after everything that adds to the list and before the list goes
       into the record;
    4. run after the shipped-not-ours block, it leaves RaceMenu's menu off the
       list and every other file of that record on it.

  Build-GameFiles.ps1 is held to the same in tests\test-5179-merge-release.ps1.
  Offline and read only.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$PublishPath = [IO.Path]::Combine($Repo, 'scripts', 'release', 'Publish-Update.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
$script:said = @()
function Say($m, $c = 'Gray') { $script:said += [string]$m }

. ([IO.Path]::Combine($Repo, 'scripts', 'release', 'Ship-Rules.ps1'))

# ---- 1. Test-ShipMadeHere ---------------------------------------------------------
$made = @($ShipMadeFromGame) + @($ShipMadeFromMods) + @($ShipMadeFromRecipe)
$no = @($made | Where-Object { -not (Test-ShipMadeHere $_) })
Yes ("1. every file the launcher makes on each computer is made here ({0} named)" -f $made.Count) ($made.Count -ge 12 -and -not $no.Count)
if ($no.Count) { Write-Host ('      not: ' + ($no -join ', ')) }
Yes '   in forward slashes and any case too' (@($made | Where-Object { (Test-ShipMadeHere $_.Replace('\', '/').ToUpperInvariant()) }).Count -eq $made.Count)
Yes '   and no built body, behavior file or outfit, which ship now (#4571)' (@(@($ShipGeneratedBodyFiles) + @('Data\meshes\actors\character\behaviors\0_master.hkx', 'Data\meshes\animationdatasinglefile.txt', 'Data\Scripts\FNIS.pex') + @($ShipGeneratedOutfitFiles | Select-Object -First 5) | Where-Object { Test-ShipMadeHere $_ }).Count -eq 0)
foreach ($k in 'Data\Thornswood.esp', 'Data\Interface\vr\racesex_menu.swf', 'Data\Scripts\MCM.pex', 'Data\Thornswood-Last.recipe', '') {
    Yes "   and not $(if ($k) { $k } else { 'an empty path' })" (-not (Test-ShipMadeHere $k))
}

# ---- 2. the delete list -----------------------------------------------------------
$always = @(Get-ShipDeleteAlways)
Yes ("2. Ship-Rules' delete list ({0} paths) names nothing made here" -f $always.Count) ($always.Count -gt 0 -and -not @($always | Where-Object { Test-ShipMadeHere $_ }).Count)

# ---- 3. Publish-Update's block ----------------------------------------------------
function Get-Block([string]$src, [string]$name) {
    $a = $src.IndexOf("# ==== thornswood $name ====")
    $b = $src.IndexOf("# ==== end thornswood $name ====")
    if ($a -lt 0 -or $b -le $a) { return $null }
    return $src.Substring($a, $b - $a)
}
$pub = [IO.File]::ReadAllText($PublishPath)
$block = Get-Block $pub 'nothing made here is gone'
Yes '3. the block is in Publish-Update.ps1' ($null -ne $block)
if ($block) {
    $at = $pub.IndexOf('# ==== thornswood nothing made here is gone ====')
    Yes '   after the #1261 loop' ($at -gt $pub.IndexOf('# #1261: other authors'' files we once shipped leave as gone'))
    Yes '   after the shipped-not-ours block' ($at -gt $pub.IndexOf('# ==== end thornswood shipped not ours ===='))
    Yes '   before what is gone goes into the record' ($at -lt $pub.IndexOf('foreach ($k in @($gone.Keys)) { $now['':gone:'' + $k] = [string]$gone[$k] }'))
    Yes '   and before the record guards' ($at -lt $pub.IndexOf('# ==== thornswood no bethesda in the record ===='))

    $sha = 'ab' * 32
    $gone = @{
        'Data\Interface\skyui\config.txt' = $sha
        'Data\Interface\hudmenu.swf' = 'removed'
        'Data\Interface\startmenu.swf' = $sha
        'Data\Thornswood-Last.esp' = $sha
        'Data\meshes\actors\character\behaviors\0_master.hkx' = $sha
        'Data\Scripts\MCM.pex' = $sha
        'Data\meshes\old.nif' = 'removed'
        'Data\Scripts\IED.pex' = 'always'
    }
    $script:said = @()
    Invoke-Expression $block
    Yes '   it takes every file made here off the list, by sha256 or by name' (@($gone.Keys | Where-Object { Test-ShipMadeHere $_ }).Count -eq 0)
    Yes '   and leaves the rest as they were, a built behavior file among them' ($gone.Count -eq 4 -and $gone['Data\Scripts\MCM.pex'] -eq $sha -and $gone['Data\meshes\old.nif'] -eq 'removed' -and $gone['Data\Scripts\IED.pex'] -eq 'always' -and $gone['Data\meshes\actors\character\behaviors\0_master.hkx'] -eq $sha)
    Yes '   saying each one it took off' ($script:said.Count -eq 4 -and @($script:said | Where-Object { $_ -match 'skyui\\config\.txt is made on each computer' }).Count -eq 1)
}

# ---- 4. after the shipped-not-ours block ------------------------------------------
$notOurs = Get-Block $pub 'shipped not ours'
Yes '4. the shipped-not-ours block is in Publish-Update.ps1' ($null -ne $notOurs)
if ($block -and $notOurs) {
    $now = @{}
    $gone = @{}
    Invoke-Expression $notOurs
    $before = $gone.Count
    Yes '   it puts RaceMenu''s menu on the list by its sha256' ([string]$gone['Data\Interface\racesex_menu.swf'] -match '^[0-9a-f]{64}$')
    $script:said = @()
    Invoke-Expression $block
    Yes '   this block takes it off, as the launcher makes it from RaceMenu''s archive' (-not $gone.ContainsKey('Data\Interface\racesex_menu.swf'))
    Yes ("   and leaves every other file of that record on it ({0} of {1})" -f $gone.Count, $before) ($before -gt 1 -and $gone.Count -eq $before - 1)
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
