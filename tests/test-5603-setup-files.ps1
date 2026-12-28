<#
  The merge-release workflow check looks for the builder by name. The
  plugin-list harness reaches profile staging, but does not check a finished
  setup-files list. Run the real builder to completion here, then withhold a
  required licence in a disposable copy. No network, game or publishing.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$release = Join-Path $repo 'scripts/release'
. (Join-Path $release 'RepoPlugins.ps1')

function Put([string]$Path, [string]$Text) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path)
    [IO.File]::WriteAllText($Path, $Text)
}
function Sha([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Check([string]$What, [bool]$Ok) {
    if (-not $Ok) { throw "FAIL  $What" }
    Write-Host "PASS  $What"
    $script:passed++
}

$script:passed = 0
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-5603-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $scratch
try {
    $scripts = Join-Path $scratch 'repo/scripts/release'
    $null = New-Item -ItemType Directory -Force -Path $scripts
    foreach ($name in 'Build-SetupFiles', 'Read-JsonFile', 'RecordShape', 'Source-Notice', 'Reference-List', 'RepoPlugins') {
        Copy-Item -LiteralPath (Join-Path $release "$name.ps1") -Destination $scripts
    }
    # The reference list is the servers' order (Reference-List.ps1, #9569).
    $mods = Join-Path $scratch 'repo/scripts/mods'
    $null = New-Item -ItemType Directory -Force -Path $mods
    foreach ($name in 'ContentPaths', 'CreationPlugins') {
        Copy-Item -LiteralPath (Join-Path $release "..\mods\$name.ps1") -Destination $mods
    }
    $root = Join-Path $scratch 'repo'
    $lic = Join-Path $root 'installer/licences'
    $required = 'Fixture-LICENSE.txt'
    $licence = 'Required library licence text.'
    Put (Join-Path $lic $required) $licence
    Put (Join-Path $lic 'GPL-3.0.txt') 'Fixture GPL text.'
    Put (Join-Path $lic 'AGPL-3.0.txt') 'Fixture AGPL text.'
    # Only the declaration the builder reads from InstallSteps.cs is needed.
    Put (Join-Path $root 'launcher/app/InstallSteps.cs') ('static readonly string[] LicenceFiles = { "' + $required + '" };')

    $forkCommit = 'b' * 40
    $program = 'Data/Scripts/TESModPlatform.pex'
    $recordPath = $program.Replace('/', '\')
    $game = Join-Path $scratch 'game-root'
    Put (Join-Path $game "Game/$program") 'Not an executable.'
    Put (Join-Path $root 'records/client-build.json') (ConvertTo-Json -Depth 4 -InputObject @{
        fork = 'https://fixture.invalid/skymp'; forkCommit = $forkCommit; forkBranch = 'fixture'; upstreamBase = 'c' * 40
        files = @{ $recordPath = @{} }
    })
    Put (Join-Path $root 'records/client-licences.json') (ConvertTo-Json -Depth 4 -InputObject @{
        forkCommit = $forkCommit; files = @{}; ports = @{}
    })
    $masters = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm')
    Put (Join-Path $root 'records/load-order.json') (ConvertTo-Json -InputObject @{ loadOrder = $masters + @($ThornswoodRepoPlugins) })
    Put (Join-Path $root 'records/collection.json') '{"collection":"7essxf","game":"skyrimspecialedition","revision":1,"plugins":[]}'
    Put (Join-Path $root 'records/collection-plugins.json') ('{"version":1,"collection":"7essxf","revision":1,"plugins":[{"name":"Skyrim.esm","size":1,"sha256":"' + ('0' * 64) + '"}]}')
    $vps = Join-Path $root 'scripts/vps/vps.json'
    $vpsDefaults = [IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/vps.json'))
    Put $vps $vpsDefaults
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/vps/Vps.ps1') -Destination (Split-Path -Parent $vps)
    $settings = Join-Path $root 'launcher/setup-channels.json'
    Copy-Item -LiteralPath (Join-Path $repo 'launcher/setup-channels.json') -Destination $settings

    # Importing the old store or asking it for a file must fail this test.
    Put (Join-Path $scripts 'Feed-Store.ps1') "throw 'Setup tried to use the site store'"
    $commit = 'a' * 40
    $releaseId = 'build-1.3.312'
    $stage = Join-Path $game 'channel.json'
    $inventory = @{ schema = 1; tag = $releaseId; commit = $commit; sourceCommit = 'd' * 40 }
    Put $stage (ConvertTo-Json $inventory)
    $out = Join-Path $scratch 'output'
    $builder = Join-Path $scripts 'Build-SetupFiles.ps1'
    $shell = (Get-Process -Id $PID).Path
    $child = Join-Path $scratch 'build.ps1'
    Put $child @'
param($Builder, $Out, $GameRoot, $Commit, $Channel)
$global:ErrorView = 'NormalView'
$ErrorActionPreference = 'Stop'
$env:THORNSWOOD_VPS = 'runner.invalid'
function Read-SiteFeed { throw 'Unexpected site read' }
function Get-FeedAssetFile { throw 'Unexpected site asset' }
function Invoke-WebRequest { throw 'Unexpected web request' }
function Invoke-RestMethod { throw 'Unexpected web request' }
& $Builder -Out $Out -GameRoot $GameRoot -Channel $Channel -Commit $Commit
exit $LASTEXITCODE
'@
    function Build([string]$Channel = 'main') {
        $PSNativeCommandUseErrorActionPreference = $false
        $text = & $shell -NoProfile -NonInteractive -File $child $builder $out $game $commit $Channel 2>&1 | Out-String
        [pscustomobject]@{ Code = $LASTEXITCODE; Text = $text }
    }

    # The launcher checks the exact bytes against these signed lists.
    $dev = Build 'dev'
    if ($dev.Code -ne 0) { Write-Host $dev.Text }
    Check 'dev builds without any site or previous profile' ($dev.Code -eq 0)
    $configPath = Join-Path $out 'files/config.json'
    Check 'dev config matches build-1.3.312' ((Sha $configPath) -ceq 'af797decf5bc78589ab8160288722dde69040e9259769cb465999ab9fe3c43f5')
    $devList = [IO.File]::ReadAllText((Join-Path $out 'setup-files.dev.json')) | ConvertFrom-Json
    Check 'dev binds the profile to the same staging receipt' ($devList.from -ceq $releaseId -and $devList.commit -ceq $commit -and $devList.channel -ceq 'dev')

    $good = Build
    if ($good.Code -ne 0) { Write-Host $good.Text }
    Check 'builder succeeds with all inputs' ($good.Code -eq 0)
    $manifest = Join-Path $out 'setup-files.main.json'
    $doc = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json -AsHashtable
    Check 'manifest has schema 1, the requested commit and channel, and the staged release id' (
        ($doc.schema -is [long] -or $doc.schema -is [int]) -and $doc.schema -eq 1 -and
        $doc.commit -ceq $commit -and $doc.channel -ceq 'main' -and $doc.from -ceq $releaseId)
    $expected = @('AGPL-3.0.txt', 'Fixture-LICENSE.txt', 'GPL-3.0.txt', 'SOURCE CODE.txt',
                  'config.json', 'profile/loadorder.txt', 'profile/plugins.txt')
    Check 'manifest lists every expected file once, in ordinal order, with slash paths' (
        $doc.files -is [array] -and ($doc.files.path -join '|') -ceq ($expected -join '|'))
    $files = Join-Path $out 'files'
    Check 'the manifest accounts for every staged file' (
        @(Get-ChildItem -LiteralPath $files -Recurse -File -Force).Count -eq $expected.Count)
    foreach ($entry in $doc.files) {
        $path = Join-Path $files $entry.path
        Check "$($entry.path) has the staged byte length and lowercase SHA-256" (
            ($entry.size -is [long] -or $entry.size -is [int]) -and
            $entry.size -eq (Get-Item -LiteralPath $path).Length -and $entry.sha256 -ceq (Sha $path))
    }
    $config = Get-Content -LiteralPath (Join-Path $files 'config.json') -Raw | ConvertFrom-Json
    Check 'main config matches main-build-1.3.288' ((Sha $configPath) -ceq 'aed8ad6d1e38ad42c434d66c977454ba70e4123e6f202c153a33615f616bea86')
    Check 'both channels carry the same reference lists' (
        (($doc.files | Where-Object path -like 'profile/*').sha256 -join '|') -ceq (($devList.files | Where-Object path -like 'profile/*').sha256 -join '|'))
    Check 'no feed address, branch override or applied.txt is packed' (
        -not $config.PSObject.Properties['UpdateFeedUrl'] -and -not $config.PSObject.Properties['UpdateBranch'] -and
        -not (Test-Path -LiteralPath (Join-Path $files 'applied.txt')))
    Check 'the required library licence is packed unmodified' (
        [IO.File]::ReadAllText((Join-Path $files $required)) -ceq $licence)

    Put $vps '{"address":"moved.invalid"}'
    Check 'a move changes the packaged address even on a runner with a local override' (
        (Build 'dev').Code -eq 0 -and (Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json).ServerAddress -ceq 'moved.invalid')
    Put $vps '{"address":" "}'
    $bad = Build
    Check 'no usable server address stops setup' ($bad.Code -ne 0 -and $bad.Text -match 'vps\.json')
    Put $vps $vpsDefaults

    # Reuse the output to catch an old manifest surviving a refused build.
    Put $stage ('[' + (ConvertTo-Json $inventory) + ']')
    $bad = Build
    Check 'a single-item array cannot stand for the staging receipt' ($bad.Code -ne 0 -and $bad.Text -match 'one JSON object')
    foreach ($field in 'commit', 'schema', 'tag', 'sourceCommit') {
        $wrong = $inventory.Clone()
        $wrong[$field] = switch ($field) {
            'commit' { 'e' * 40 }
            'schema' { 2 }
            'tag' { 'not-a-release' }
            'sourceCommit' { 'truncated' }
        }
        Put $stage (ConvertTo-Json $wrong)
        $bad = Build
        Check "incorrect $field in channel.json stops setup" ($bad.Code -ne 0 -and $bad.Text -match 'channel\.json' -and -not (Test-Path -LiteralPath $manifest))
    }
    foreach ($badShape in @('schema', 'tag', 'commit', 'sourceCommit')) {
        $wrong = $inventory.Clone()
        if ($badShape -eq 'schema') { $wrong.schema = '1' }
        else { $wrong[$badShape] = @($wrong[$badShape]) }
        Put $stage (ConvertTo-Json $wrong)
        $bad = Build
        Check "wrong type for $badShape refuses setup" ($bad.Code -ne 0 -and $bad.Text -match 'channel\.json')
    }
    Remove-Item -LiteralPath $stage
    $bad = Build
    Check 'missing channel.json stops setup' ($bad.Code -ne 0 -and $bad.Text -match 'channel\.json')
    Put $stage (ConvertTo-Json $inventory)
    $saved = [IO.File]::ReadAllText($settings)
    Put $settings '{}'
    $bad = Build
    Check 'missing channel settings stop setup' ($bad.Code -ne 0 -and $bad.Text -match 'setup-channels\.json')
    $options = $saved | ConvertFrom-Json
    $options.main.PSObject.Properties.Remove('VoiceUrl')
    Put $settings (ConvertTo-Json $options)
    $bad = Build
    Check 'missing VoiceUrl differs from the intentional empty Main setting' ($bad.Code -ne 0 -and $bad.Text -match 'VoiceUrl')
    Put $settings $saved

    Check 'valid inputs restore the build' ((Build).Code -eq 0 -and (Test-Path -LiteralPath $manifest))
    Remove-Item -LiteralPath (Join-Path $lic $required)
    $bad = Build
    Check "builder refuses the missing licence (exit $($bad.Code))" ($bad.Code -ne 0)
    $named = $bad.Text -match 'Fixture-LICENSE\.txt is missing'
    if (-not $named) { Write-Host $bad.Text }
    Check 'refusal names the missing required text' $named
    Check 'no setup-files JSON remains after refusal' (-not (Test-Path -LiteralPath $manifest))
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
Write-Host "$script:passed passed, 0 failed"
