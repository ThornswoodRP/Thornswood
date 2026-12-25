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
    foreach ($name in 'Build-SetupFiles', 'Read-JsonFile', 'Feed-Store', 'Feed-Json', 'RecordShape',
                      'Release-Baseline', 'Release-Name', 'Source-Notice', 'Reference-List', 'RepoPlugins') {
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
    Put (Join-Path $root 'records/load-order.json') (ConvertTo-Json -InputObject @{ loadOrder = @($ThornswoodRepoPlugins) })
    Put (Join-Path $root 'records/collection.json') '{"collection":"x","revision":1,"plugins":[]}'
    Put (Join-Path $root 'records/collection-plugins.json') ('{"version":1,"collection":"x","revision":1,"plugins":[{"name":"Skyrim.esm","size":1,"sha256":"' + ('0' * 64) + '"}]}')

    $site = Join-Path $scratch 'site'
    $assets = Join-Path $site 'feed-dev/assets'
    $baseline = @{ ':record:files' = '1' }
    foreach ($name in 'plugins.txt', 'loadorder.txt') {
        $list = Join-Path $scratch $name
        Put $list "# Fixture list`n"
        $hash = Sha $list
        $baseline[":golden:$name"] = "$((Get-Item -LiteralPath $list).Length):$hash"
        $null = New-Item -ItemType Directory -Force -Path $assets
        Copy-Item -LiteralPath $list -Destination (Join-Path $assets $hash)
    }
    $record = Join-Path $game 'record/record.json'
    Put $record (ConvertTo-Json -InputObject $baseline)
    $recordHash = Sha $record
    Copy-Item -LiteralPath $record -Destination (Join-Path $assets $recordHash)
    $releaseId = '20261116-120000-dev'
    Put (Join-Path $site 'feed-dev/version/00000001.json') (ConvertTo-Json -Depth 4 -InputObject @{
        baseline = @{ id = $releaseId; url = "https://fixture.invalid/feed-dev/assets/$recordHash"; sha256 = $recordHash; entries = $baseline.Count }
        serverAddress = 'dev.fixture.invalid'; packs = @(@{ id = 'dev-pack' })
    })
    Put (Join-Path $site 'feed/version/00000001.json') '{"serverAddress":"main.fixture.invalid","updateFeedUrl":"https://fixture.invalid/feed/version.json","packs":[{"id":"main-pack"}]}'

    $commit = 'a' * 40
    $out = Join-Path $scratch 'output'
    $builder = Join-Path $scripts 'Build-SetupFiles.ps1'
    $shell = (Get-Process -Id $PID).Path
    $child = Join-Path $scratch 'build.ps1'
    Put $child @'
param($Builder, $Out, $GameRoot, $Commit, $SiteDir)
$global:ErrorView = 'NormalView'
$ErrorActionPreference = 'Stop'
& $Builder -Out $Out -GameRoot $GameRoot -Channel main -Commit $Commit -SiteDir $SiteDir -SiteUrl 'https://fixture.invalid'
exit $LASTEXITCODE
'@
    function Build {
        $PSNativeCommandUseErrorActionPreference = $false
        $text = & $shell -NoProfile -NonInteractive -File $child $builder $out $game $commit $site 2>&1 | Out-String
        [pscustomobject]@{ Code = $LASTEXITCODE; Text = $text }
    }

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
    Check 'main config comes from main, not the dev baseline feed' (
        $config.ServerAddress -ceq 'main.fixture.invalid' -and $config.Channel -ceq '')
    # Nothing reads a feed address or applied.txt since #5796 (#7234).
    Check 'config.json carries no feed address, and no applied.txt is packed, though the feed has both' (
        -not $config.PSObject.Properties['UpdateFeedUrl'] -and -not (Test-Path -LiteralPath (Join-Path $files 'applied.txt')))
    Check 'the required library licence is packed unmodified' (
        [IO.File]::ReadAllText((Join-Path $files $required)) -ceq $licence)

    # Reuse the output to catch an old manifest surviving a refused build.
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
