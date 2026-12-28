# Issue #2454: the outfits fitted to the covered bodies are built by
# Build-Generated from the collection's BodySlide projects, not shipped as
# meshes built on some other machine. Since 14 Dec 2026 (#4571) every set of
# the outfit projects records\generated.json names is built in the ship root
# and shipped, Immersive Armors' among them: its authors said yes to Patrick,
# which lifts his ruling of 17 Oct that nothing built from it is handed on.
# Its 18 .tri morphs still never ship: no build makes a morph file. No game
# folder needed; under a second.
$env:THORNSWOOD_HARNESS = '1'
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $Repo 'scripts\release\Ship-Rules.ps1')
. (Join-Path $Repo 'scripts\mods\Generated.ps1')
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) { if ($ok) { $script:pass++; Write-Host "PASS $what" } else { $script:fail++; Write-Host "FAIL $what" } }
function Refuses([string]$what, [scriptblock]$do, [string]$like = '*') {
    $msg = $null
    try { & $do | Out-Null } catch { $msg = $_.Exception.Message }
    Yes $what ($null -ne $msg -and $msg -like $like)
    if ($msg -and $msg -notlike $like) { Write-Host "      said: $msg" }
}

# The outfit projects are named in the list, Immersive Armors' and the
# travel clothes' and the executioner's among them, and the files they build
# are listed by path for Ship-Rules, which ships each as ours.
$folder = 'Data\meshes\armor\bosmerarmormaty743\'
$real = Get-GeneratedBuildList (Join-Path $Repo 'records\generated.json')
$listed = @([IO.File]::ReadAllLines((Join-Path $Repo 'records\generated-outfits.txt')) | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') })
Yes 'records\generated.json names no outfit set one by one: the projects build them' ($real.Outfits.Count -eq 0)
Yes '  and the bodies are unchanged' ($real.Sets.Count -eq 3 -and $real.Sets -contains 'CBBE 3BBB Amazing NeverNude')
Yes '  no slider is moved for an outfit' (@($real.Outfits | Where-Object { $real.Sliders.ContainsKey($_) }).Count -eq 0)
Yes ('Ship-Rules names every outfit file records\generated-outfits.txt lists ({0})' -f $listed.Count) ($listed.Count -gt 1000 -and $ShipGeneratedOutfitFiles.Count -eq $listed.Count)
foreach ($n in 'torsof_0.nif', 'cape\fullcapef_1.nif') {
    Yes "  Immersive Armors' $n ships as ours now" ((Test-ShipOurs ($folder + $n)) -and -not (Test-ShipNotOurs ($folder + $n)) -and -not (Test-ShipPermissionHeld ($folder + $n)))
}
foreach ($n in 'boots.tri', 'bracersengravedf.tri', 'cape\fullcapef.tri', '1stpersonarmortorso.tri', 'wildhunt\hunttorso.tri') {
    Yes "  but its morph $n never does" ((Test-ShipNotOurs ($folder + $n)) -and -not (Test-ShipOurs ($folder + $n)))
}
foreach ($n in 'Data\meshes\armor\travel clothes\clothes\3clothesf_0.nif', 'Data\meshes\MCE\clothes\executioner\f\body_1.nif') {
    Yes "  $n, which shipped until #1259 built on another machine, ships as built here" ((Test-ShipGenerated $n) -and (Test-ShipOurs $n))
}
Yes '  and the built-until-1259 list is gone' (-not (Test-Path -LiteralPath (Join-Path $Repo ('scripts\release\built-until-' + '1259.txt'))) -and -not (Get-Variable -Name ShipBuiltUntil1259 -ErrorAction SilentlyContinue))
Yes '  and no hold is left on the Bosmer folder' (@($ShipPermissionHeld | Where-Object { $_.Path -ieq $folder }).Count -eq 0)

# What a set writes, as Build-Generated and Ship-Rules both read it.
$set = [pscustomobject]@{ Name = 'Common Clothes 1'; OutputPath = 'meshes\armor\travel clothes\clothes'; OutputFile = '1clothesf'; GenWeights = $true }
$o = Get-BodySlideSetOutputs $set
Yes 'a weighted set writes _0 and _1 under its OutputPath' (($o -join '|') -eq 'Data\meshes\armor\travel clothes\clothes\1clothesf_0.nif|Data\meshes\armor\travel clothes\clothes\1clothesf_1.nif')
$one = [pscustomobject]@{ Name = 'x'; OutputPath = 'meshes\x'; OutputFile = 'y'; GenWeights = $false }
Yes 'an unweighted set writes one file' (((Get-BodySlideSetOutputs $one) -join '|') -eq 'Data\meshes\x\y.nif')
Refuses 'a set writing outside meshes is refused' { Get-BodySlideSetOutputs ([pscustomobject]@{ Name = 'x'; OutputPath = 'textures\x'; OutputFile = 'y'; GenWeights = $true }) } '*outside meshes*'
Refuses 'a set climbing out with .. is refused' { Get-BodySlideSetOutputs ([pscustomobject]@{ Name = 'x'; OutputPath = 'meshes\..\..\x'; OutputFile = 'y'; GenWeights = $true }) } '*outside meshes*'
Refuses 'a set with no output is refused' { Get-BodySlideSetOutputs ([pscustomobject]@{ Name = 'x'; OutputPath = ''; OutputFile = ''; GenWeights = $true }) } '*names no output*'
Yes 'a body path is told from an outfit' ((Test-GeneratedBodyPath 'Data\meshes\actors\character\character assets\femalebody_1.nif') -and -not (Test-GeneratedBodyPath $o[0]))

# The build list refuses what it cannot build safely.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-2454-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
function ListOf([string]$json) { $p = Join-Path $tmp ([guid]::NewGuid().ToString('N') + '.json'); [IO.File]::WriteAllText($p, $json); Get-GeneratedBuildList $p }
try {
    $ok = ListOf '{"bodyslide":{"sets":[],"outfits":["A"],"sliders":{"A":{"Waist":{"big":10}}}}}'
    Yes 'outfits alone are something to build, and their sliders may move' ($ok.Outfits.Count -eq 1 -and $ok.Sliders.ContainsKey('A'))
    Refuses 'a set named as body and outfit is refused' { ListOf '{"bodyslide":{"sets":["A"],"outfits":["A"]}}' } '*one or the other*'
    Refuses 'an outfit named twice is refused' { ListOf '{"bodyslide":{"sets":[],"outfits":["A","A"]}}' } '*more than once*'
    Refuses 'an empty outfit name is refused' { ListOf '{"bodyslide":{"sets":[],"outfits":[" "]}}' } '*outfit*'
    Refuses 'outfits that are not a list are refused' { ListOf '{"bodyslide":{"sets":[],"outfits":"A"}}' } '*bodyslide.outfits*'
    Refuses 'sliders of a set it does not build are refused' { ListOf '{"bodyslide":{"sets":[],"outfits":["A"],"sliders":{"B":{}}}}' } '*not one of the sets*'

    # The body rules (#1004, #405) apply to an outfit set as to a body.
    $osp = Join-Path $tmp 'SliderSets'
    New-Item -ItemType Directory -Path $osp | Out-Null
    [IO.File]::WriteAllText((Join-Path $osp 'o.osp'), '<SliderSetInfo><SliderSet name="Outfit"><OutputPath>meshes\o</OutputPath><OutputFile GenWeights="true">o</OutputFile><Shape>Top</Shape><Slider name="Breasts" big="0" small="0"/><Slider name="Waist" big="0" small="0"/></SliderSet></SliderSetInfo>')
    $s = Get-BodySlideSet $osp 'Outfit'
    Yes 'an outfit at its defaults keeps to the body rules' ((Test-BodySlideRules $s (Get-BodySlideValues $s $null) $null).Count -eq 0)
    $mv = @{ Breasts = @{ big = 50 } }
    Yes '  and one that shapes the breasts is refused (#1004)' ((Test-BodySlideRules $s (Get-BodySlideValues $s $mv) $mv).Count -gt 0)
} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }

# The build wires the outfits in: built after the bodies, checked for bodies
# they must not write, and for exactly the files their sets name. The build is
# the launcher's own since #3715 (launcher\app\GeneratedBuild.cs), which
# Build-Generated.ps1 runs.
$bg = [IO.File]::ReadAllText((Join-Path $Repo 'launcher\app\GeneratedBuild.cs'))
Yes 'the build builds the outfit sets from the list' ($bg.Contains('List.Outfits'))
Yes '  refuses an outfit that writes a body' ($bg.Contains('Generated.IsBodyPath(e)') -and $bg.Contains('writes a body'))
Yes '  refuses a missing or stray outfit file' ($bg.Contains('did not build every outfit file') -and $bg.Contains('built files no set names'))
Yes '  and still refuses any .tri morph' ($bg.Contains('Equals(".tri", StringComparison.OrdinalIgnoreCase)'))

# Each outfit group's permissions are recorded in the provenance register,
# read off the mod pages (#2454): who made it, the licence, the credit.
$prov = Get-Content -LiteralPath (Join-Path $Repo 'records\asset-provenance.json') -Raw | ConvertFrom-Json
$rows = @($prov.notInRepo)
function RowOf([string]$like) { @($rows | Where-Object { $_.path -like $like }) }
Yes 'the register no longer counts 140 built meshes as one row' ((RowOf 'The 140 outfit meshes*').Count -eq 0)
Yes '  nor the 122 built until #1259' ((RowOf 'The 120 travel clothes meshes*').Count -eq 0 -and (RowOf 'The 2 executioner meshes*').Count -eq 0)
$tc = @(RowOf 'The Common Clothes and Armors outfits*')
Yes '  Common Clothes and Armors has a row naming Nexus 83980 and 21305, on the authors'' word' ($tc.Count -eq 1 -and $tc[0].source -like '*83980*' -and $tc[0].source -like '*21305*' -and $tc[0].status -eq 'agreed-not-written')
$ex = @(RowOf 'The More Craftable Equipment outfits*')
Yes '  More Craftable Equipment has a row with its licence (Nexus 44666, CC BY-NC-SA 4.0) and its credit' ($ex.Count -eq 1 -and $ex[0].source -like '*44666*' -and $ex[0].licence -like '*Attribution-NonCommercial-ShareAlike 4.0*' -and $ex[0].attribution -like '*Parapets*')
# The 122 of these files releases name are not the ship root's (#10680): they
# have the bytes they had before 15 Dec, from another machine.
Yes '  both rows say the files released today are the older ones, not the ship root''s (#10680)' (@($tc[0], $ex[0] | Where-Object { $_.published -like '*no ship root build of them has gone out*' -and $_.evidence -like '*build-1.3.159*' }).Count -eq 2)
Yes '  Common Clothes and Armors names the mod the collection installs, Nexus 5063' ($tc[0].source -like '*Nexus SE 5063*')
Yes '  and More Craftable Equipment is not cleared: its licence cannot cover Bethesda''s part' ($ex[0].status -eq 'owner-decision' -and $ex[0].creator -like '*Bethesda*' -and $ex[0].licence -like '*cannot cover Bethesda''s part*')
$ia = @(RowOf 'The Immersive Armours outfits*')
Yes '  Immersive Armours has a row naming Hothtrooper44 and Jeir, on the authors'' word' ($ia.Count -eq 1 -and $ia[0].creator -like '*Hothtrooper44*' -and $ia[0].creator -like '*Jeir*' -and $ia[0].status -eq 'agreed-not-written')
$vn = @(RowOf "The refits of Skyrim's own armour and clothes*")
Yes '  and the refits of Skyrim''s own outfits are Patrick''s decision, with no leave from Bethesda' ($vn.Count -eq 1 -and $vn[0].status -eq 'owner-decision' -and $vn[0].creator -like '*Bethesda*')
$cover = @($listed | Where-Object { $r = $_; -not @(@($tc) + @($ex) + @($ia) + @($vn) | Where-Object { $e = $_; @($e.paths | Where-Object { $r -like $_ }).Count -gt 0 }).Count })
Yes ('  every outfit file is covered by one of those rows ({0} not)' -f $cover.Count) ($cover.Count -eq 0)

Write-Host ("{0} passed, {1} failed" -f $pass, $fail)
if ($fail) { exit 1 }
exit 0
