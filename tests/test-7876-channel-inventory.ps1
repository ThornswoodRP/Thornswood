# pwsh -NoProfile -File tests/test-7876-channel-inventory.ps1
# A tiny Release on disk. Stand in for the Windows signer and catalog,
# keeping the checks on the raw manifest, both public assets and every path.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'scripts/release/ChannelInventory.ps1')
$name = 'inventory-7876-' + [Guid]::NewGuid().ToString('N')
$dir = [IO.Path]::GetFullPath((& (Join-Path $repo 'scripts/release/Get-ScratchDir.ps1') $name))
$signed = Join-Path $dir 'signed'
$manifest = Join-Path $signed 'manifest.json'
$catalog = Join-Path $dir 'manifest.cat'
$index = Join-Path $dir 'game-files.json'
$archive = Join-Path $dir 'game.zip'
$tag = 'build-1.3.312'

function Get-PublishSignRefusal($Path, $ExpectedSigner) {
    if ($Path -cne $catalog -or -not $ExpectedSigner -or -not (Test-Path -LiteralPath $Path)) { return 'missing test signature' }
    return ''
}
function Test-FileCatalog($Path, $CatalogFilePath) {
    if ($Path -ceq $signed -and $CatalogFilePath -ceq $catalog -and
        (Get-ShipFileSha256 $manifest) -ceq [IO.File]::ReadAllText($catalog)) { return 'Valid' }
    return 'ValidationFailed'
}

$sha = 'a' * 64
$locked = @(
    @{ path = 'Data/meshes/animationdatasinglefile.txt'; size = 5; sha256 = $sha },
    @{ path = 'Data/Scripts/FNIS.pex'; size = 4; sha256 = $sha }
)
$note = "# The files Thornswood sends only from thornswood.net, to a launcher it lets in (#4571).`n" +
    "$sha 4 Data/Scripts/FNIS.pex`n$sha 5 Data/meshes/animationdatasinglefile.txt`n"
$bytes = [Text.Encoding]::UTF8.GetBytes($note)
$notePath = 'Data/Platform/thornswood-locked.txt'
$testPin = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()

$support = @('Data/Platform/Fonts/Tavern.ttf', 'Data/Platform/Fonts/Tavern.spritefont',
             'Data/Platform/Modules/skyrimPlatform.ts', 'Data/Scripts/MpClientPlugin.pex')
$previousFiles = $support + @('Data/old.js')
$fileBytes = [Text.Encoding]::UTF8.GetBytes('old')
$fileHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($fileBytes)).ToLowerInvariant()

function Write-TestInventory([scriptblock]$EditList, [scriptblock]$EditManifest, [string]$ZipCase) {
    $list = @{
        schema = 1; channel = 'dev'; commit = '1' * 40; locked = $locked
        files = @(@{ path = $notePath; size = $bytes.Length; sha256 = $testPin })
        gone = @(
            @{ path = 'Data/UI/one.js'; value = 'always' },
            @{ path = 'Data/UI/two.js'; value = 'removed' },
            @{ path = 'Data/UI/three.js'; value = $sha }
        )
    }
    foreach ($path in $previousFiles) { $list.files += @{ path = $path; size = $fileBytes.Length; sha256 = $fileHash } }
    if ($EditList) { & $EditList $list }
    [IO.File]::WriteAllText($index, ($list | ConvertTo-Json -Depth 6))

    [IO.File]::Delete($archive)
    $zip = [IO.Compression.ZipFile]::Open($archive, 'Create')
    try {
        if ($ZipCase -ne 'missing') {
            $stream = $zip.CreateEntry($notePath).Open()
            try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
        }
        foreach ($path in $previousFiles) {
            $stream = $zip.CreateEntry($path).Open()
            try { $stream.Write($fileBytes, 0, $fileBytes.Length) } finally { $stream.Dispose() }
        }
        if ($ZipCase -eq 'extra') { [void]$zip.CreateEntry('Data/other.js') }
        if ($ZipCase -eq 'repeat') { [void]$zip.CreateEntry($notePath) }
    } finally { $zip.Dispose() }
    $game = @(foreach ($p in $archive, $index) {
        @{ name = [IO.Path]::GetFileName($p); size = (Get-Item -LiteralPath $p).Length; sha256 = (Get-ShipFileSha256 $p) }
    })
    $m = @{ schema = 1; tag = $tag; version = '1.3.312'; repo = 'ThornswoodRP/Thornswood'; commit = '1' * 40; parts = @{ game = $game } }
    if ($EditManifest) { & $EditManifest $m }
    [IO.File]::WriteAllText($manifest, ($m | ConvertTo-Json -Depth 6))
    [IO.File]::WriteAllText($catalog, (Get-ShipFileSha256 $manifest))
}

function Read-TestInventory {
    # Pin the tiny stand-in's note only inside the harness.
    $ThornswoodLockedNoteSha = $testPin
    Read-ThornswoodChannelInventory -Directory $dir -Tag $tag -RepoRoot $repo
}
function Test-Refusal([string]$What, [string]$Reason, [scriptblock]$Prepare) {
    & $Prepare
    try { $null = Read-TestInventory }
    catch {
        if ($_.Exception.Message -notmatch $Reason) { throw }
        Write-Host "PASS  refused $What"
        return
    }
    throw "FAIL  accepted $What"
}

try {
    [void][IO.Directory]::CreateDirectory($signed)
    if ((Get-ThornswoodLockedNote -Files $locked) -cne $note -or (Get-ThornswoodLockedNote -Files @()) -cne '') {
        throw 'FAIL  the note needs ordinal paths, LF and a final newline, or no text for an empty fixture'
    }
    Write-TestInventory
    # This complete note and the signed manifest agree with each other. The
    # real pin must still refuse them before the test supplies its own pin.
    try {
        $null = Read-ThornswoodChannelInventory -Directory $dir -Tag $tag -RepoRoot $repo
        throw 'FAIL  accepted a replacement for the sign-in list'
    } catch {
        if ($_.Exception.Message -notmatch 'approved inventory') { throw }
        Write-Host 'PASS  refused a self-consistent replacement for the approved list'
    }
    $result = Read-TestInventory
    if ($result.Manifest.tag -cne $tag -or $result.Archive -cne $archive -or
        $result.List.locked.Count -ne 2 -or $result.List.gone.Count -ne 3) { throw 'FAIL  the signed inventory changed' }
    Write-Host 'PASS  read the signed list, including two separate paths with the same sha256 and all three removal rules'

    # Run the real staging path offline. Only the build tools, Windows
    # signature provider and tiny fixture's approved note are stood in.
    # Importing or calling any old site helper is fatal here.
    $scripts = Join-Path $dir 'fixture/scripts/release'
    $mods = Join-Path $dir 'fixture/scripts/mods'
    [void][IO.Directory]::CreateDirectory($scripts)
    [void][IO.Directory]::CreateDirectory($mods)
    $builder = Join-Path $scripts 'Build-GameFiles.ps1'
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/release/Build-GameFiles.ps1') -Destination $builder
    foreach ($old in 'Feed-Store','New-FeedRoot','Release-Baseline') {
        [IO.File]::WriteAllText((Join-Path $scripts "$old.ps1"), "throw 'Unexpected access to the old site feed'")
    }
    [IO.File]::WriteAllText((Join-Path $scripts 'ChannelInventory.ps1'), @'
. (Join-Path $fixtureRepo 'scripts/release/ChannelInventory.ps1')
$ThornswoodLockedNoteSha = $fixturePin
function Get-ExpectedSignerFragment { return 'test' }
function Get-PublishSignRefusal { return '' }
function Test-FileCatalog($Path, $CatalogFilePath) {
    if ((Get-ShipFileSha256 (Join-Path $Path 'manifest.json')) -eq [IO.File]::ReadAllText($CatalogFilePath)) { return 'Valid' }
    return 'ValidationFailed'
}
function Ensure-ShipRequiredData { }
function Save-ShipUiHashedAssets { }
$ShipClientFiles = @()
'@)
    [IO.File]::WriteAllText((Join-Path $mods 'ContentPaths.ps1'), 'function Get-ThornswoodBuiltPaths { return "game/plugins/required.js" }')
    $required = Join-Path $dir 'fixture/game/plugins/required.js'
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($required))
    [IO.File]::WriteAllText($required, 'current')
    [IO.File]::WriteAllText((Join-Path $scripts 'Where.ps1'), 'return $PSScriptRoot')
    [IO.File]::WriteAllText((Join-Path $scripts 'Sync-Client.ps1'), @'
param($Dist, $Game, [switch]$NoPause)
if (-not $Dist -or -not $Game -or -not $NoPause) { throw 'Missing client source' }
exit 0
'@)
    [IO.File]::WriteAllText((Join-Path $scripts 'Build-Front.ps1'), 'exit 0')
    [IO.File]::WriteAllText((Join-Path $scripts 'Go.ps1'), @'
param($Game, [switch]$SkipServer)
if (-not $SkipServer) { throw 'The package cannot contact a server.' }
[IO.File]::WriteAllText((Join-Path $Game 'Data/current.js'), 'current')
exit 0
'@)
    $run = Join-Path $dir 'test-stage.ps1'
    [IO.File]::WriteAllText($run, @'
param($fixtureRepo, $fixturePin, $Builder, $Stage, $Previous, $Before, $Hotfix)
$ErrorActionPreference = 'Stop'
function Read-SiteFeed { throw 'Unexpected site feed' }
function Get-FeedAssetFile { throw 'Unexpected site asset' }
function Invoke-WebRequest { throw 'Unexpected download' }
function Invoke-RestMethod { throw 'Unexpected download' }
& $Builder -Out (Join-Path $Stage 'out') -Root (Join-Path $Stage 'root') -Commit ('2' * 40) -PreviousTag 'build-1.3.312' -PreviousDirectory $Previous -PreviousCommit $Before -HotfixOf $Hotfix
exit $LASTEXITCODE
'@)
    function Test-Stage([string]$Case, [string]$Reason = '', [string]$Before = ('1' * 40), [string]$Hotfix = '') {
        $stage = Join-Path $dir $Case
        $PSNativeCommandUseErrorActionPreference = $false
        $output = & pwsh -NoProfile -NonInteractive -File $run $repo $testPin $builder $stage $dir $Before $Hotfix 2>&1 | Out-String
        $code = $LASTEXITCODE
        if ($Reason) {
            if ($code -eq 0 -or $output -notmatch $Reason) { throw "Expected refusal for $Case ($Reason). $output" }
            Write-Host "PASS  refused $Case ($Reason)"
            return
        }
        if ($code -ne 0) { throw "Clean game stage failed. $output" }
        $j = Get-Content -LiteralPath (Join-Path $stage 'out/game-files.json') -Raw | ConvertFrom-Json
        $receipt = Get-Content -LiteralPath (Join-Path $stage 'root/channel.json') -Raw | ConvertFrom-Json
        if ($receipt.commit -cne ('2' * 40) -or $receipt.sourceCommit -cne $Before -or $receipt.tag -cne $tag -or
            $j.from -cne $tag -or $j.files.Count -ne 6 -or $j.locked.Count -ne 2 -or $j.gone.Count -ne 4 -or
            'Data/current.js' -cnotin $j.files.path -or 'Data/old.js' -in $j.files.path -or
            @($j.gone | Where-Object { $_.path -ceq 'Data/old.js' -and $_.value -ceq $fileHash }).Count -ne 1) {
            throw 'FAIL  stale payload or wrong job, receipt, locked or removal list'
        }
        foreach ($path in $support) {
            if ($path -cnotin $j.files.path) { throw "FAIL  did not carry $path" }
        }
        $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $stage 'out/game.zip'))
        try {
            foreach ($expected in $locked) {
                $path = $expected.path
                $rows = @($j.locked | Where-Object { $_.path -ceq $path })
                if ($rows.Count -ne 1 -or $rows[0].size -ne $expected.size -or $rows[0].sha256 -cne $expected.sha256) {
                    throw "FAIL  $Case changed the locked entry for $path"
                }
                if ($path -in $j.files.path -or $path -in $j.gone.path -or $path -in $zip.Entries.FullName -or
                    (Test-Path -LiteralPath (Join-Path $stage "root/Game/$path"))) {
                    throw "FAIL  $Case staged, published or removed the locked file $path"
                }
            }
        } finally { $zip.Dispose() }
        Write-Host 'PASS  build stages the four public files only, leaves the old script gone and carries sign-in metadata offline'
    }
    Test-Stage 'clean'
    Test-Stage 'clean' 'empty staging folder'
    Write-TestInventory -EditManifest { $args[0].hotfix = @{ of = 'build-1.3.310'; fixes = @('b' * 40) } }
    Test-Stage 'renamed-Main-hotfix' 'regular build cannot inherit'
    Test-Stage 'wrong-hotfix-base' 'exact live base' -Hotfix 'build-1.3.310'
    Test-Stage 'next-hotfix' -Hotfix $tag
    Write-TestInventory
    Test-Stage 'different-commit' 'selected commit' ('3' * 40)
    [IO.File]::Delete($required)
    Test-Stage 'missing-content' 'missing game/plugins/required.js'
    [IO.File]::WriteAllText($required, 'current')
    Write-TestInventory { $args[0].files[1].sha256 = $sha }
    Test-Stage 'different-bytes' 'does not match its signed'
    Write-TestInventory
    Test-Refusal 'no signer' 'signature' { [IO.File]::Delete($catalog) }
    Test-Refusal 'changed manifest bytes' 'catalog' { Write-TestInventory; [IO.File]::AppendAllText($manifest, ' ') }
    Test-Refusal 'an array around a single manifest' 'one JSON object' {
        Write-TestInventory
        [IO.File]::WriteAllText($manifest, '[' + [IO.File]::ReadAllText($manifest) + ']')
        [IO.File]::WriteAllText($catalog, (Get-ShipFileSha256 $manifest))
    }
    Test-Refusal 'an array around the file list' 'one JSON object' {
        Write-TestInventory -EditManifest {
            [IO.File]::WriteAllText($index, '[' + [IO.File]::ReadAllText($index) + ']')
            $args[0].parts.game[1].size = (Get-Item -LiteralPath $index).Length
            $args[0].parts.game[1].sha256 = Get-ShipFileSha256 $index
        }
    }
    Test-Refusal 'another project' 'not for Thornswood' { Write-TestInventory -EditManifest { $args[0].repo = 'other/project' } }
    Test-Refusal 'another version' 'not for Thornswood' { Write-TestInventory -EditManifest { $args[0].version = '1.3.311' } }
    Test-Refusal 'another tag' 'not for Thornswood' { Write-TestInventory -EditManifest { $args[0].tag = 'build-1.3.320' } }
    Test-Refusal 'a duplicate asset' 'must name one' { Write-TestInventory -EditManifest { $args[0].parts.game[0].name = 'game-files.json' } }
    Test-Refusal 'a wrong ZIP size' 'game.zip differs' { Write-TestInventory -EditManifest { $args[0].parts.game[0].size++ } }
    Test-Refusal 'a wrong list hash' 'game-files.json differs' { Write-TestInventory -EditManifest { $args[0].parts.game[1].sha256 = $sha } }
    Test-Refusal 'a wrong ZIP hash' 'game.zip differs' { Write-TestInventory -EditManifest { $args[0].parts.game[0].sha256 = $sha } }
    Test-Refusal 'a wrong list size' 'game-files.json differs' { Write-TestInventory -EditManifest { $args[0].parts.game[1].size++ } }
    Test-Refusal 'a list from another commit' 'complete Dev' { Write-TestInventory { $args[0].commit = '2' * 40 } }
    Test-Refusal 'a list from another channel' 'complete Dev' { Write-TestInventory { $args[0].channel = 'main' } }
    Test-Refusal 'another list schema' 'complete Dev' { Write-TestInventory { $args[0].schema = 2 } }
    Test-Refusal 'no locked list' 'complete Dev' { Write-TestInventory { $args[0].locked = @() } }
    Test-Refusal 'a shortened locked list' 'approved inventory' { Write-TestInventory { $args[0].locked = @($locked[0]) } }
    Test-Refusal 'a wrong note' 'approved inventory' { Write-TestInventory { $args[0].files[0].sha256 = $sha } }
    Test-Refusal 'a locked file made public' 'sign-in' { Write-TestInventory { $args[0].files += $locked[0] } }
    Test-Refusal 'a public file listed as locked' 'sign-in' { Write-TestInventory { $args[0].locked += @{ path = 'Data/foo.js'; size = 1; sha256 = $sha } } }
    Test-Refusal 'a file listed twice under different case' 'twice' { Write-TestInventory { $args[0].gone[0].path = 'Data/Platform/Thornswood-locked.txt' } }
    Test-Refusal 'a locked file marked gone' 'twice' { Write-TestInventory { $args[0].gone[1].path = $locked[1].path } }
    Test-Refusal 'an unknown removal rule' 'removal rule' { Write-TestInventory { $args[0].gone[0].value = 'all' } }
    Test-Refusal 'a fractional size' 'invalid size' { Write-TestInventory { $args[0].files[0].size = 1.5 } }
    Test-Refusal 'an invalid hash' 'invalid size or sha256' { Write-TestInventory { $args[0].files[0].sha256 = 'abcd' } }
    foreach ($bad in 'Data/../other', 'Data/.', 'Data//x', 'Data/test\file', 'Data/x:y', 'Data/aux.js', 'Data/x.', 'C:/temp/x') {
        Test-Refusal "the path $bad" 'unsafe game path' { Write-TestInventory { $args[0].gone[0].path = $bad } }
    }
    Test-Refusal 'an unlisted file in the ZIP' 'entry disagrees' { Write-TestInventory -ZipCase extra }
    Test-Refusal 'a duplicate file in the ZIP' 'entry disagrees' { Write-TestInventory -ZipCase repeat }
    Test-Refusal 'an incomplete ZIP' 'lacks a file' { Write-TestInventory -ZipCase missing }
} finally {
    $resolved = (Resolve-Path -LiteralPath $dir).ProviderPath
    if ($resolved -cne $dir -or (Split-Path -Leaf $resolved) -cne $name) { throw 'Unexpected test folder.' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
