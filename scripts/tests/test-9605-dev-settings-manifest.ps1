<#
  pwsh -NoProfile -File scripts/tests/test-9605-dev-settings-manifest.ps1

  The Dev settings file in a signed gamemode is public (#9605). Exercise
  the manifest writer and the change detector on synthetic inputs. No
  signing, server connection or real server settings are involved.
#>
$ErrorActionPreference = 'Stop'
$release = Join-Path (Split-Path -Parent $PSScriptRoot) 'release'
. (Join-Path $release 'MergeRelease.ps1')
$writer = Join-Path $release 'New-SignedManifest.ps1'
$scratch = [IO.Directory]::CreateTempSubdirectory('tw-9605-').FullName
$gm = Join-Path $scratch 'gamemode.js'
$record = Join-Path $scratch 'dev-settings.json'
$outDir = Join-Path $scratch 'output'
$argsForBuild = @{
    Out = $outDir
    Tag = 'build-1.3.123'
    Commit = 'a' * 40
    Part = 'gamemode'
    Files = @($gm, $record)
    Repo = 'O/R'
    NoCatalog = $true
}
$sample = @'
{"schema":1,"thornswoodRequirePass":true,"npcEnabled":false,"thornswoodLoadOrderRefuse":true,
 "equipmentSlotCheckEnabled":false,"equipmentSpellCheckEnabled":true,"equipmentInventoryCheckEnabled":false,
 "npcAllowCrimeFaction":true,"npcAllowEssential":false,"thornswoodVoicePort":7901,"thornswoodMostOnline":20,"maxPlayers":24}
'@

function Assert-Record([string]$what, [bool]$ok) {
    if (-not $ok) { throw "FAIL  $what" }
    Write-Host "PASS  $what"
}
function New-Probe([hashtable]$options) {
    & $writer @options 6>$null
    if ($LASTEXITCODE -ne 0) { throw "Manifest writer exited $LASTEXITCODE" }
    Get-Content -LiteralPath (Join-Path $outDir 'files/manifest.json') -Raw | ConvertFrom-Json
}
function Assert-Refused([string]$what, [hashtable]$options, [string]$expectedFile = 'dev-settings.json') {
    $why = ''
    try { $null = New-Probe $options } catch { $why = $_.Exception.Message }
    # The refusal calls server-settings.json private. Check for the actual
    # fixture key and value so that ordinary wording cannot match either.
    Assert-Record $what ($why.Contains($expectedFile) -and $why -notmatch 'TW9605-HIDDEN-(KEY|VALUE)' -and
        -not (Test-Path -LiteralPath (Join-Path $outDir 'assets/manifest.json')) -and
        -not @(Get-ChildItem -LiteralPath $outDir -Recurse -File | Where-Object { $_.Name -like '*settings.json' }).Count)
}

try {
    [IO.File]::WriteAllText($gm, '// example')
    [IO.File]::WriteAllText($record, $sample)
    $legacy = $argsForBuild.Clone()
    $legacy.Files = @($gm)
    $old = New-Probe $legacy
    Assert-Record 'an omitted record adds no default settings' (@($old.parts.gamemode).Count -eq 1)
    $a = New-Probe $argsForBuild
    $entry = $a.parts.gamemode[1]
    $sha = (Get-FileHash -LiteralPath $record -Algorithm SHA256).Hash.ToLowerInvariant()
    Assert-Record 'the gamemode lists the very bytes copied into assets once' (
        @($a.parts.gamemode).Count -eq 2 -and $entry.name -ceq 'dev-settings.json' -and
        $entry.sha256 -ceq $sha -and $entry.size -eq (Get-Item -LiteralPath $record).Length -and
        (Get-FileHash -LiteralPath (Join-Path $outDir 'assets/dev-settings.json')).Hash -eq $sha)
    $again = New-Probe $argsForBuild
    Assert-Record 'unchanged settings do not trigger another release' (@(Get-MergeReleaseChanged $again $a).Count -eq 0)
    [IO.File]::WriteAllText($record, $sample.Replace('"npcEnabled":false', '"npcEnabled":true'))
    $b = New-Probe $argsForBuild
    Assert-Record 'a setting alone changes the gamemode part' ((@(Get-MergeReleaseChanged $b $a) -join ',') -eq 'gamemode')

    foreach ($case in @(
        @('another schema', '"schema":1', '"schema":2'),
        @('unknown fields', '}', ',"TW9605-HIDDEN-KEY":"TW9605-HIDDEN-VALUE"}'),
        @('malformed input', '}', ',"TW9605-HIDDEN-KEY":TW9605-HIDDEN-VALUE}'),
        @('missing fields', '"npcEnabled":false,', ''),
        @('case aliases', '"npcEnabled"', '"NpcEnabled"'),
        @('repeated fields', '"schema":1', '"schema":1,"schema":1'),
        @('string booleans', '"npcEnabled":false', '"npcEnabled":"false"'),
        @('string ports', '7901', '"7901"'),
        @('zero ports', '7901', '0'),
        @('fractional ports', '7901', '10.5'),
        @('out of range ports', '7901', '65536'),
        @('more visitors than seats', ':20,', ':25,'),
        @('zero capacity', ':20,', ':0,'),
        @('out of range seats', ':24}', ':1001}')
    )) {
        [IO.File]::WriteAllText($record, $sample.Replace($case[1], $case[2]))
        Assert-Refused ("no published bytes or private detail for " + $case[0]) $argsForBuild
    }

    [IO.File]::WriteAllText($record, $sample)
    $private = Join-Path $scratch 'server-settings.json'
    [IO.File]::WriteAllText($private, '{"TW9605-HIDDEN-KEY":"TW9605-HIDDEN-VALUE"}')
    $privateOptions = $argsForBuild.Clone()
    $privateOptions.Files = @($gm, $private)
    Assert-Refused 'refuse the private server settings file' $privateOptions 'server-settings.json'
    $aliasDir = [IO.Directory]::CreateDirectory((Join-Path $scratch 'alias'))
    $alias = Join-Path $aliasDir.FullName 'DEV-SETTINGS.JSON'
    [IO.File]::WriteAllText($alias, $sample)
    $misplaced = [ordered]@{
        'a filename alias' = @{ Files = @($gm, $alias) }
        'the bot part' = @{ Files = @($gm); BotFiles = @($record) }
        'the held Main package' = @{ Files = @($gm); Add = @("main=$record") }
        'the agent release' = @{ Part = 'agent'; Tag = 'agent-v1.0.1'; Version = '1.0.1' }
        'a hotfix' = @{ HotfixOf = 'build-1.3.122'; HotfixFixes = @(('b' * 40)) }
    }
    foreach ($caseName in $misplaced.Keys) {
        $change = $misplaced[$caseName]
        $options = $argsForBuild.Clone()
        foreach ($key in $change.Keys) { $options[$key] = $change[$key] }
        Assert-Refused "refuse Dev settings in $caseName" $options
    }
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
