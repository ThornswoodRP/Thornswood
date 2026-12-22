# The covered bodies, the behavior files and the outfits fitted to the bodies
# are built once, in the ship root, and every release carries them as
# Thornswood's (Patrick, 14 Dec 2026, #4571: "every pc does not keep building,
# we do it"). From 27 Oct 2026 (#3715) until then every launcher built them and
# no release carried them. Ship-Rules calls each ours, by path or by
# records\generated-outfits.txt; Publish-Update ships only what the ship root's
# own build record names, even where Vortex deploys a file of the same name,
# so another mod's loose behavior file that fits a pattern never ships. A
# nearby file of the collection that nothing builds stays the collection's.
# Velopack's Setup.exe carries no game files: the game comes from the feed's
# packs, which Publish-Update makes, and on dev from the merge release's game
# files, built over the dev feed's last release (Build-GameFiles.ps1). So
# Publish-Update is the one that decides; the old installer's
# Package-Thornswood.ps1, read here until #4824, went with it.
# Scripts this runs whole go to a stand-in box, so the freshness guard lets them be (#2118).
$env:THORNSWOOD_HARNESS = '1'
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'scripts\release\Ship-Rules.ps1')
$pass=0; $fail=0
function Yes([string]$what,[bool]$ok){if($ok){$script:pass++;Write-Host "PASS $what"}else{$script:fail++;Write-Host "FAIL $what"}}
$bodies=@(@('femalebody_0.nif','femalebody_1.nif','femalebodyastrid_0.nif','femalebodyastrid_1.nif','malebody_0.nif','malebody_1.nif') | ForEach-Object {'Data\meshes\actors\character\character assets\'+$_})
$outfits=@($ShipGeneratedOutfitFiles | Select-Object -First 3)
$behaviors=@('Data\meshes\animationdatasinglefile.txt','Data\meshes\animationsetdatasinglefile.txt','Data\meshes\actors\character\behaviors\0_master.hkx','Data\meshes\actors\character\characters\defaultmale.hkx','Data\SKSE\Plugins\fnis_aa\config.json')
Yes ('records\generated-outfits.txt is read into Ship-Rules ({0} files)' -f $ShipGeneratedOutfitFiles.Count) ($ShipGeneratedOutfitFiles.Count -gt 1000)
foreach($b in $bodies + $outfits + $behaviors){
  Yes "$([IO.Path]::GetFileName($b)) is built in the ship root: ours, shipped, never a machine's own" ((Test-ShipGenerated $b) -and (Test-ShipOurs $b) -and -not (Test-ShipMachine $b) -and -not (Test-ShipNotOurs $b))
  Yes "  and in any letter case" ((Test-ShipGenerated $b.ToUpperInvariant()) -and (Test-ShipOurs $b.ToUpperInvariant()))
  Yes "  and an update that drops it lists it as gone like any file of ours" (-not (Test-ShipMadeHere $b))
}
$other='Data\meshes\actors\character\character assets\femalehands_0.nif'
Yes 'a file of the collection nothing builds is not taken for one built here' (-not (Test-ShipGenerated $other) -and -not (Test-ShipOurs $other))
Yes '  nor an outfit file beside the listed ones' (-not (Test-ShipGenerated 'Data\meshes\armor\travel clothes\clothes\notbuilt_0.nif'))
$rules=[IO.File]::ReadAllText((Join-Path $repo 'scripts\release\Ship-Rules.ps1'))
Yes 'Ship-Rules no longer reads the record to ship what it lists' ($rules -notmatch 'function Get-ShipGeneratedFiles' -and $rules -notmatch 'function Assert-ShipGeneratedBod')
Yes 'and the built-until-1259 list is gone' ($rules -notmatch 'built-until-1259\.txt''' -and -not (Test-Path -LiteralPath (Join-Path $repo 'scripts\release\built-until-1259.txt')))

# A game folder that lacks one, as a release from the feed whose last release
# predates 14 Dec 2026 would: Ship stops on it (Get-ShipGeneratedMissing).
$tmp=Join-Path ([IO.Path]::GetTempPath()) ('ts-gen-ship-'+[guid]::NewGuid().ToString('N'))
try {
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $m=Get-ShipGeneratedMissing $tmp
  Yes ('an empty game folder lacks every one ({0})' -f $m.Count) ($m.Count -eq (6 + 2 + $ShipGeneratedOutfitFiles.Count) -and $m.Some.Count -eq 5)
  foreach($rel in @($bodies) + @('Data\meshes\animationdatasinglefile.txt','Data\meshes\animationsetdatasinglefile.txt') + @($ShipGeneratedOutfitFiles)){
    $p=Join-Path $tmp $rel; [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p)); [IO.File]::WriteAllText($p,'x')
  }
  Yes 'one with all of them lacks none' ((Get-ShipGeneratedMissing $tmp).Count -eq 0)
} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }

foreach($scriptName in 'Publish-Update.ps1'){
  $tokens=$null; $errors=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $repo ('scripts\release\'+$scriptName)),[ref]$tokens,[ref]$errors)
  Yes "$scriptName parses" ($errors.Count -eq 0)
  $text=$ast.Extent.Text
  Yes "$scriptName reads the ship root's build record by its file lines, only for paths Ship-Rules names as built" ($text -match "generated\.txt" -and $text -match '\(Test-ShipGenerated \$bm\.Groups\[1\]\.Value\)')
  $fn=$ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-FromCollection'},$true) | Select-Object -First 1
  Yes "$scriptName has Test-FromCollection" ($null -ne $fn)
  if(-not $fn){continue}
  $vortexFiles=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  foreach($b in $bodies){[void]$vortexFiles.Add($b)}
  $loose='Data\meshes\actors\dog\behaviors\dogbehavior.hkx'
  [void]$vortexFiles.Add($other); [void]$vortexFiles.Add($loose)
  $builtHere=New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  [void]$builtHere.Add($bodies[0])
  . ([scriptblock]::Create($fn.Extent.Text))
  Yes "$scriptName ships a body the ship root built, though Vortex deploys one of the same name" (-not (Test-FromCollection $bodies[0]))
  Yes "  but not one the build record does not name" (Test-FromCollection $bodies[1])
  Yes "  nor another mod's loose behavior file that only fits a pattern" ((Test-ShipGenerated $loose) -and (Test-FromCollection $loose))
  Yes "$scriptName still counts a collection file as the collection's" (Test-FromCollection $other)
}
Write-Host "$pass passed, $fail failed"
if($fail){exit 1}
