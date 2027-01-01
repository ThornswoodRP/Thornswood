<#
  Run with pwsh -NoProfile -File scripts/tests/test-10773-server-settings.ps1.
  #10773. The gate may read a small, fixed set of switches and numbers from
  the chosen server. Neither its output nor its errors may repeat secrets.
  All files are made here in a temporary copy of the two server folders.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
$verbs = Read-ThornswoodGateVerbs
$reader = Join-Path $repo 'scripts/vps/Read-ServerSettings.ps1'
$script:passed = 0
$script:failed = 0
function Check([string]$name, [bool]$ok) {
    if ($ok) { Write-Host "PASS  $name"; $script:passed++ }
    else { Write-Host "FAIL  $name"; $script:failed++ }
}

$verb = $verbs.verbs.'Read-ServerSettings'
Check 'Server is the only parameter callers may choose' (
    $null -ne $verb -and (@($verb.params.PSObject.Properties.Name) -join ',') -ceq 'Server')
foreach ($server in 'dev', 'main') {
    $request = Test-ThornswoodGateRequest -Line "Read-ServerSettings -Server $server" -Verbs $verbs
    Check "the gate passes only -Server $server on the read lane" ($request.Ok -and
        $request.Lane -ceq 'read' -and $request.Script -ceq 'scripts/vps/Read-ServerSettings.ps1' -and
        ($request.Args -join ' ') -ceq "-Server $server" -and -not $request.Out)
}
foreach ($extra in '-Key token', '-Root other', '-Server live', '-Server dev -Server main', '-Out other', '-Server') {
    $request = Test-ThornswoodGateRequest -Line "Read-ServerSettings $extra" -Verbs $verbs
    Check "the gate refuses $extra" (-not $request.Ok)
}
if (-not (Test-Path -LiteralPath $reader)) { Write-Host 'FAIL  missing settings reader'; exit 1 }

# Include stderr. A parser error can contain the offending input.
function Read-Fixture([string]$server) {
    $PSNativeCommandUseErrorActionPreference = $false
    $options = if ($server) { @('-Server', $server) } else { @() }
    $lines = @(& pwsh -NoProfile -NonInteractive -File $reader -Root $root @options 2>&1)
    [pscustomobject]@{ Code = $LASTEXITCODE; Text = $lines -join [char]10 }
}
$root = Join-Path ([IO.Path]::GetTempPath()) ('tw-10773-' + [guid]::NewGuid().ToString('N'))
try {
    $dev = Join-Path $root 'Thornswood-Server-Dev/server-settings.json'
    $main = Join-Path $root 'Thornswood-Server/server-settings.json'
    foreach ($path in $dev, $main) { [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path)) }
    $missing = Read-Fixture dev
    Check 'no settings file is a failed read' ($missing.Code -eq 1 -and $missing.Text -ceq 'Cannot read server-settings.json.')
    $sample = @"
{
  "ContainsKey":6, "Add":12, "token":"secret-example", "otherSwitch":true, "port":5317,
  "thornswoodRequirePass":true, "npcEnabled":false, "thornswoodLoadOrderRefuse":true,
  "thornswoodVoicePort":4200, "thornswoodMostOnline":0, "maxPlayers":123,
  "equipmentSlotCheckEnabled":false, "equipmentSpellCheckEnabled":true,
  "equipmentInventoryCheckEnabled":true, "npcAllowCrimeFaction":false, "npcAllowEssential":true,
  "npcSettings":{"secret-name":{"secret-nested":9001},"Count":"secret-token"}
}
"@
    [IO.File]::WriteAllText($dev, $sample, [Text.UTF8Encoding]::new($true))
    [IO.File]::WriteAllText($main, '{"npcEnabled":true,"npcSettings":{},"unlisted":"secret-example"}')
    $result = Read-Fixture dev
    $expected = @(
        'thornswoodRequirePass=true', 'npcEnabled=false', 'thornswoodLoadOrderRefuse=true',
        'thornswoodVoicePort=4200', 'thornswoodMostOnline=0', 'maxPlayers=123',
        'equipmentSlotCheckEnabled=false', 'equipmentSpellCheckEnabled=true',
        'equipmentInventoryCheckEnabled=true', 'npcAllowCrimeFaction=false',
        'npcAllowEssential=true', 'npcSettings.keys=2'
    )
    Check 'Dev gives exactly eleven values and the number of NPC keys, with no other output' (
        $result.Code -eq 0 -and $result.Text -ceq ($expected -join [char]10))
    $result = Read-Fixture
    Check 'an omitted server reads only the Dev folder' (
        $result.Code -eq 0 -and $result.Text -ceq ($expected -join [char]10))
    $result = Read-Fixture main
    $absent = $expected -replace '=.*$', '=missing'
    $absent[1] = 'npcEnabled=true'
    $absent[11] = 'npcSettings.keys=0'
    Check 'Main reports each missing setting and distinguishes an empty object' (
        $result.Code -eq 0 -and $result.Text -ceq ($absent -join [char]10))
    Check 'reading either file leaves it intact' ([IO.File]::ReadAllText($dev) -ceq $sample -and
        [IO.File]::ReadAllText($main) -ceq '{"npcEnabled":true,"npcSettings":{},"unlisted":"secret-example"}')

    [IO.File]::WriteAllText($dev, '{"thornswoodRequirePass":"true","npcEnabled":null,"NPCENABLED":true,"thornswoodLoadOrderRefuse":[1],"thornswoodVoicePort":{"password":"secret-example"},"thornswoodMostOnline":"5317","maxPlayers":1e999,"npcSettings":["secret-name"]}')
    $result = Read-Fixture dev
    $hidden = $expected -replace '=.*$', '=missing'
    foreach ($i in 0, 1, 2, 3, 4, 5, 11) { $hidden[$i] = $hidden[$i] -replace 'missing$', 'withheld' }
    Check 'strings, arrays, objects, null and non-finite numbers cannot supply or reveal a value' (
        $result.Code -eq 0 -and $result.Text -ceq ($hidden -join [char]10))

    [IO.File]::WriteAllText($dev, '{"MAXPLAYERS":12,"npcAllowEssential":false,"thornswoodVoicePort":1.25}')
    $result = Read-Fixture dev
    $sparse = $expected -replace '=.*$', '=missing'
    $sparse[3] = 'thornswoodVoicePort=1.25'
    $sparse[10] = 'npcAllowEssential=false'
    Check 'names are exact, decimals are plain and an absent npcSettings is missing' (
        $result.Code -eq 0 -and $result.Text -ceq ($sparse -join [char]10))

    $invalid = @{
        'invalid JSON' = '{"maxPlayers":777,"secret-example":bad}'
        'a list in place of an object' = '[{"maxPlayers":777}]'
        'a repeated setting' = '{"maxPlayers":777,"max\u0050layers":123}'
        'a repeated NPC key' = '{"npcSettings":{"secret-name":1,"secret-name":2}}'
    }
    foreach ($kind in $invalid.Keys) {
        [IO.File]::WriteAllText($dev, $invalid[$kind])
        $result = Read-Fixture dev
        Check "$kind fails without a fragment, key or partial report" (
            $result.Code -eq 1 -and $result.Text -ceq 'Cannot read server-settings.json.')
    }
} finally {
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
