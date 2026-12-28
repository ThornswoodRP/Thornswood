# The previous build supplies a signed inventory, never a folder to copy
# wholesale (#7876). The caller brings the four files. Nothing here fetches
# a feed, unpacks the game or reads a file behind sign-in.
. (Join-Path $PSScriptRoot 'Assert-PublishSigned.ps1')
. (Join-Path $PSScriptRoot 'Read-JsonFile.ps1')
. (Join-Path $PSScriptRoot 'Ship-Rules.ps1')

# One check on the approved list, without a second copy of its paths. The
# note in build-1.3.312 commits to every path, size and sha256. Change this
# only when the replacement files are ready behind sign-in (#10582).
$ThornswoodLockedNoteSha = '8bbec3bae06e9d9fe043e4a2e896a559e4665763286a76bcaf5eea7cc6cd3ebc'

function Get-ThornswoodLockedNote {
    param([Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Files)
    if (-not $Files.Count) { return '' }
    $rows = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
    foreach ($f in $Files) { $rows.Add($f.path, "$($f.sha256) $($f.size) $($f.path)") }
    $header = '# The files Thornswood sends only from thornswood.net, to a launcher it lets in (#4571).'
    return $header + "`n" + ($rows.Values -join "`n") + "`n"
}

function Assert-ThornswoodInventorySizeAndHash($File, [string]$Name) {
    if (($File.size -isnot [long] -and $File.size -isnot [int]) -or $File.size -lt 0 -or
        $File.sha256 -isnot [string] -or $File.sha256 -cnotmatch '\A[0-9a-f]{64}\z') {
        throw "The inventory has an invalid size or sha256 for $Name."
    }
}

function Assert-ThornswoodInventoryPath($Path) {
    # All three lists land on Windows. Reject names that resolve elsewhere
    # or have more than one spelling on disk, including alternate streams.
    if ($Path -isnot [string] -or -not $Path.StartsWith('Data/', [StringComparison]::Ordinal) -or
        $Path -match '[\x00-\x1f<>:"\\|?*]') { throw 'The inventory has an unsafe game path.' }
    foreach ($part in $Path.Split('/')) {
        if (-not $part -or $part -match '[. ]\z' -or
            $part -match '\A(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9\u00b9\u00b2\u00b3]) *(?:\.|\z)') {
            throw 'The inventory has an unsafe game path.'
        }
    }
}

function Read-ThornswoodChannelInventory {
    param(
        [Parameter(Mandatory)][string]$Directory,
        [Parameter(Mandatory)][string]$Tag,
        [Parameter(Mandatory)][string]$RepoRoot
    )
    Set-StrictMode -Version Latest
    $ErrorActionPreference = 'Stop'
    if ($Tag -cnotmatch '\Abuild-1\.3\.[0-9]+\z') { throw 'The previous Release needs a build-1.3 tag.' }
    $root = (Resolve-Path -LiteralPath $Directory).ProviderPath
    $signed = Join-Path $root 'signed'
    $catalog = Join-Path $root 'manifest.cat'
    $why = Get-PublishSignRefusal -Path $catalog -ExpectedSigner (Get-ExpectedSignerFragment -RepoRoot $RepoRoot)
    if ($why) { throw "$Tag failed the signature check. $why" }
    if ((Test-FileCatalog -Path $signed -CatalogFilePath $catalog) -ne 'Valid') {
        throw "The signed catalog for $Tag does not hold manifest.json as received."
    }

    $manifestPath = Join-Path $signed 'manifest.json'
    $m = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($manifestPath)) $manifestPath -RequireObject
    if ($m.schema -isnot [long] -or $m.schema -ne 1 -or $m.repo -isnot [string] -or $m.repo -cne 'ThornswoodRP/Thornswood' -or
        $m.tag -isnot [string] -or $m.tag -cne $Tag -or $m.version -isnot [string] -or $m.version -cne $Tag.Substring(6) -or
        $m.commit -isnot [string] -or $m.commit -cnotmatch '\A[0-9a-f]{40}\z') {
        throw "The signed manifest is not for Thornswood Release $Tag."
    }
    $game = $m.parts.game
    if ($game -isnot [array] -or $game.Count -ne 2) { throw "The game part of $Tag must name exactly two files." }
    foreach ($name in 'game-files.json', 'game.zip') {
        $parts = @($game | Where-Object { $_.name -is [string] -and $_.name -ceq $name })
        if ($parts.Count -ne 1) { throw "The game part of $Tag must name one $name." }
        $part = $parts[0]
        Assert-ThornswoodInventorySizeAndHash $part $name
        $path = Join-Path $root $name
        if ((Get-Item -LiteralPath $path).Length -ne $part.size -or (Get-ShipFileSha256 $path) -cne $part.sha256) {
            throw "$name differs from the signed manifest for $Tag."
        }
    }

    $listPath = Join-Path $root 'game-files.json'
    $list = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($listPath)) $listPath -RequireObject
    if ($list.schema -isnot [long] -or $list.schema -ne 1 -or $list.channel -isnot [string] -or $list.channel -cne 'dev' -or
        $list.commit -isnot [string] -or $list.commit -cne $m.commit -or $list.files -isnot [array] -or -not $list.files.Count -or
        $list.gone -isnot [array] -or $list.locked -isnot [array] -or -not $list.locked.Count) {
        throw "game-files.json is not a complete Dev inventory for $Tag."
    }
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $public = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    foreach ($kind in 'files', 'locked', 'gone') {
        foreach ($row in $list.$kind) {
            Assert-ThornswoodInventoryPath $row.path
            if (-not $seen.Add($row.path)) { throw "A game path occurs twice in the inventory for $Tag." }
            if ($kind -eq 'gone') {
                if ($row.value -isnot [string] -or $row.value -cnotmatch '\A(?:always|removed|[0-9a-f]{64})\z') {
                    throw "The inventory for $Tag has an unknown removal rule."
                }
                continue
            }
            Assert-ThornswoodInventorySizeAndHash $row $row.path
            if ((Test-ShipLocked $row.path) -ne ($kind -eq 'locked')) {
                throw "The inventory for $Tag disagrees with Ship-Rules about which files require sign-in."
            }
            if ($kind -eq 'files') { $public.Add($row.path, $row) }
        }
    }

    $note = 'Data/Platform/thornswood-locked.txt'
    $bytes = [Text.Encoding]::UTF8.GetBytes((Get-ThornswoodLockedNote -Files $list.locked))
    $sha = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
    if ($sha -cne $ThornswoodLockedNoteSha -or -not $public.ContainsKey($note) -or
        $public[$note].size -ne $bytes.Length -or $public[$note].sha256 -cne $sha) {
        throw "The locked list or its note for $Tag differs from the approved inventory."
    }

    # Account for every public entry once, without extracting any of it.
    # The caller verifies each file it actually retains as it copies it.
    $archive = Join-Path $root 'game.zip'
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        foreach ($entry in $zip.Entries) {
            if (-not $public.ContainsKey($entry.FullName) -or $public[$entry.FullName].size -ne $entry.Length) {
                throw "A game.zip entry disagrees with the public inventory for $Tag."
            }
            [void]$public.Remove($entry.FullName)
        }
        if ($public.Count) { throw "game.zip lacks a file listed for $Tag." }
    } finally { $zip.Dispose() }
    return [pscustomobject]@{ Manifest = $m; List = $list; Archive = $archive }
}

# Four upstream support files predate the pinned client build. The game
# list tells us their exact bytes. No other prior payload path is inherited.
function Copy-ThornswoodChannelSupport($Inventory, [string]$Game) {
    $paths = @(
        'Data/Platform/Fonts/Tavern.spritefont',
        'Data/Platform/Fonts/Tavern.ttf',
        'Data/Platform/Modules/skyrimPlatform.ts',
        'Data/Scripts/MpClientPlugin.pex'
    )
    $zip = [IO.Compression.ZipFile]::OpenRead($Inventory.Archive)
    try {
        foreach ($path in $paths) {
            $listed = @($Inventory.List.files | Where-Object path -CEQ $path)
            $entry = $zip.GetEntry($path)
            if ($listed.Count -ne 1 -or -not $entry -or $entry.Length -ne $listed[0].size) {
                throw "$path is missing or differs in the previous channel build."
            }
            $to = Join-Path $Game $path
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $to, $false)
            if ((Get-ShipFileSha256 $to) -cne $listed[0].sha256) { throw "The previous $path does not match its signed sha256." }
        }
    } finally { $zip.Dispose() }
}
