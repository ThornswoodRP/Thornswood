<#
  test-9863-dev-install-made.ps1

  The separate Dev install New-RealClientInstall.ps1 lays out (#9863): made in
  a scratch folder from a stand-in package and modlist, and put through the
  check a real game run makes of it. Main's folder, the shared launcher home
  and a folder in use are refused with nothing written.

  test-9863-dev-install.ps1 holds that check itself. This is a harness of its
  own because the folder's rights are made only on Windows, so all of it has
  to run there. Starts nothing: no launcher, no game, no gh.
#>
$ErrorActionPreference = 'Stop'
$top = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:passed = 0; $script:failed = 0
function Yes([string]$label, [bool]$ok, [string]$saw = '') {
    if ($ok) { $script:passed++; Write-Host "PASS  $label" }
    else { $script:failed++; Write-Host "FAIL  $label"; if ($saw) { Write-Host "      saw: $saw" } }
}
function Refuses([string]$label, [scriptblock]$action, [string]$why) {
    $said = '(it was accepted)'
    try { & $action | Out-Null } catch { $said = $_.Exception.Message }
    Yes $label ($said -like "*$why*") $said
}

# The maker starts nothing, and refuses the folder before it downloads.
$maker = [IO.File]::ReadAllText((Join-Path $top 'scripts/dev/New-RealClientInstall.ps1'))
$placed = $maker.IndexOf('$Root = Assert-RealClientNew $Root $mainRoot $machineHome')
Yes 'R5 New-RealClientInstall.ps1 refuses a wrong folder before it downloads anything' ($placed -ge 0 -and $placed -lt $maker.IndexOf('gh release download'))
Yes 'R6 and starts no program' ($maker -notmatch 'Start-Process|& \$exe|Invoke-Item')

. (Join-Path $top 'scripts/dev/RealClientInstall.ps1')

$scratch = & (Join-Path $top 'scripts/release/Get-ScratchDir.ps1') ('dev-install-made-' + [guid]::NewGuid().ToString('N'))
$main = Join-Path $scratch 'Main'
$used = Join-Path $scratch 'Used'
$machine = Join-Path $scratch 'MachineData'
$new = Join-Path $scratch 'New'
function Put($root, $rel, $text) {
    $p = Join-Path $root $rel
    [IO.Directory]::CreateDirectory((Split-Path $p)) | Out-Null
    [IO.File]::WriteAllText($p, $text)
}
# Every file under the folders the making must leave alone, with its hash.
function Get-Picture {
    @(Get-ChildItem -LiteralPath $main, $machine, $used -File -Recurse -Force | Sort-Object FullName |
        ForEach-Object { $_.FullName + ' ' + (Get-FileHash -LiteralPath $_.FullName).Hash }) -join "`n"
}
function New-Zip([string]$path, $entries) {
    $z = [IO.Compression.ZipFile]::Open($path, 'Create')
    try {
        foreach ($k in $entries.Keys) {
            $s = $z.CreateEntry($k).Open()
            try { $b = [Text.Encoding]::UTF8.GetBytes([string]$entries[$k]); $s.Write($b, 0, $b.Length) } finally { $s.Dispose() }
        }
    } finally { $z.Dispose() }
    (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant()
}
try {
    Put $main 'config.json' '{"Channel":"","UpdateBranch":"main","ServerPort":"7777"}'
    Put $main 'Game/Data/vortex.deployment.json' 'Main''s Vortex deployment'
    Put $machine 'install-root.txt' $main
    Put $used 'notes.txt' 'somebody''s folder'
    $before = Get-Picture

    # A stand-in Dev package in the shape vpk packs, and a stand-in modlist.
    $name = 'Thornswood-1.3.268-dev-full.nupkg'
    $address = ([IO.File]::ReadAllText((Join-Path $top 'scripts/vps/vps.json')) | ConvertFrom-Json).address
    $sq = '<package><version>1.3.268</version><channel>dev</channel></package>'
    $files = [ordered]@{
        'Thornswood.nuspec' = 'bookkeeping'
        'lib/app/Squirrel.exe' = 'the updater'
        'lib/app/Thornswood_ExecutionStub.exe' = 'the starter'
        'lib/app/Thornswood.exe' = 'the launcher'
        'lib/app/libSkiaSharp.dll' = 'a library'
        'lib/app/sq.version' = $sq
        'lib/app/SOURCE%20CODE.txt' = 'where the source is'
        'lib/app/config.json' = '{"ServerAddress":"' + $address + '","ServerPort":"7787","VoicePort":"7789","VoiceUrl":"https://thornswood.net/voice-dev","Channel":"dev"}'
        'lib/app/profile/plugins.txt' = '*Fixture.esp'
        'lib/app/Game/Data/SKSE/Plugins/MpClientPlugin.dll' = 'the client'
    }
    $kit = Join-Path $scratch 'Kit'
    [void][IO.Directory]::CreateDirectory($kit)
    $package = Join-Path $kit $name
    $listFile = Join-Path $kit 'collection-modlist.wabbajack'
    $packageSha = New-Zip $package $files
    $listSha = New-Zip $listFile @{ modlist = '{"Archives":[{"Size":1000},{"Size":24}],"Directives":[{"Size":2000},{"Size":48}]}' }
    $repo = 'ThornswoodRP/Thornswood'
    $dep = [pscustomobject]@{ id = 42; environment = 'Dev'; sha = ('a' * 40); payload = [pscustomobject]@{ release = 'build-1.3.268' } }
    $manifest = [pscustomobject]@{
        schema = 1; repo = $repo; tag = 'build-1.3.268'; commit = $dep.sha; version = '1.3.268'; collectionRevision = 18
        parts = [pscustomobject]@{
            modlist = @([pscustomobject]@{ name = 'collection-modlist.wabbajack'; sha256 = $listSha })
            velopack = @([pscustomobject]@{ name = $name; sha256 = $packageSha }, [pscustomobject]@{ name = 'Thornswood-1.3.268-dev-delta.nupkg'; sha256 = ('c' * 64) })
        }
    }
    $makePin = ConvertTo-RealClientPin $dep $manifest $repo
    Yes 'N0 the pin names the full Dev package too' ($makePin.Package -ceq $name -and $makePin.PackageHash -ceq $packageSha)
    $placeCs = Join-Path $top 'launcher/app/InstallPlace.cs'
    $script:asked = @()
    function Make([string]$root = $new, $with = $makePin, [string]$from = $package, [scriptblock]$sign = { param($f) $script:asked += [IO.File]::ReadAllText($f); '' }, [long]$free = 100GB) {
        New-RealClientInstallFolder -Root $root -MainRoot $main -MachineHome $machine -Pin $with -Package $from -Modlist $listFile `
            -InstallPlaceCs $placeCs -SignRefusal $sign -Scratch (Join-Path $scratch 'Try') -FreeOn { param($d) $free }.GetNewClosure() 6>$null
    }
    function Refused([string]$label, [scriptblock]$action, [string]$why) {
        Refuses $label $action $why
        Yes "$label, with nothing written" (-not (Test-Path -LiteralPath $new) -and (Get-Picture) -ceq $before)
    }
    $need = Get-RealClientNeed $package $listFile $placeCs
    $unpacked = (@($files.Values | ForEach-Object { [Text.Encoding]::UTF8.GetByteCount([string]$_) }) | Measure-Object -Sum).Sum
    Yes 'N1 the room it asks for is the package, what it unpacks to with the game files twice, the archives, the mods and the launcher''s own figure' (
        $need.Archives -eq 1024 -and $need.Mods -eq 2048 -and $need.Game -eq 6GB -and
        $need.Launcher -eq [IO.FileInfo]::new($package).Length + $unpacked + 'the client'.Length -and
        $need.Total -eq $need.Archives + $need.Mods + $need.Game + $need.Launcher) ($need | ConvertTo-Json -Compress)
    Refused 'N2 Main''s own folder: refused' { Make $main } 'overlaps'
    Refused 'N3 a folder inside Main''s: refused' { Make (Join-Path $main 'Dev') } 'overlaps'
    Refused 'N4 the shared launcher home: refused' { Make $machine } 'overlaps'
    Refused 'N5 a folder in use: refused' { Make $used } 'already there'
    Refused 'N6 a byte too little room: refused' { Make -free ($need.Total - 1) } 'Not enough room'
    Refused 'N7 a program that is not signed by Thornswood: refused' { Make -sign { param($f) if ([IO.File]::ReadAllText($f) -eq 'a library') { 'is not signed' } } } 'libSkiaSharp.dll of build-1.3.268 is not taken: is not signed'
    $other = Join-Path $kit 'other.nupkg'
    [void](New-Zip $other @{ 'lib/app/Thornswood.exe' = 'something else' })
    Refused 'N8 a package that is not the release''s: refused' { Make -from $other } 'is not the file build-1.3.268 lists'
    # A package the pin vouches for and that is wrong inside.
    function With-Package([scriptblock]$change) {
        $f = [ordered]@{}; foreach ($k in $files.Keys) { $f[$k] = $files[$k] }
        & $change $f
        $p = Join-Path $kit ([guid]::NewGuid().ToString('N') + '.nupkg')
        $q = $makePin.PSObject.Copy(); $q.PackageHash = New-Zip $p $f
        Make -with $q -from $p
    }
    Refused 'N9 a path that climbs out of the package: refused' { With-Package { param($f) $f['lib/app/..%2F..%2Fout.txt'] = 'x' } } 'no path inside it'
    Refused 'N10 no game files, which would leave the launcher in the Steam copy: refused' { With-Package { param($f) $f.Remove('lib/app/Game/Data/SKSE/Plugins/MpClientPlugin.dll') } } 'carries no game files'
    Refused 'N11 Main''s launcher in the package: refused by the run''s own check' { With-Package { param($f) $f['lib/app/sq.version'] = $sq.Replace('dev', 'main') } } 'not the Dev launcher'
    Refused 'N12 a package with no updater: refused by the run''s own check' { With-Package { param($f) $f.Remove('lib/app/Squirrel.exe') } } 'Update.exe'

    # A later Dev build still uses .268's package. The installed version
    # and Velopack's delta base both belong to the package (#11187).
    $later = $makePin.PSObject.Copy()
    $later.Tag = 'build-1.3.269'; $later.Version = '1.3.269'
    $carried = Join-Path $scratch 'Carried'
    $said = ''
    try { $said = Make -root $carried -with $later } catch { $said = $_.Exception.Message }
    Yes 'N21 the original version is kept for the launcher and its cached package' (
        $said -ceq (Join-Path $carried 'Launcher/current/Thornswood.exe') -and
        (Test-Path -LiteralPath (Join-Path $carried 'Launcher/packages/Thornswood-1.3.268-full.nupkg')) -and
        -not (Test-Path -LiteralPath (Join-Path $carried 'Launcher/packages/Thornswood-1.3.269-full.nupkg'))) $said

    $script:asked = @()
    $exe = Make
    Yes 'N13 made, it gives its own launcher' ($exe -ceq [IO.Path]::GetFullPath((Join-Path $new 'Launcher/current/Thornswood.exe'))) ([string]$exe)
    Yes 'N14 every program but the game files was asked for its signature' ((($script:asked | Sort-Object) -join '|') -ceq 'a library|the launcher|the starter|the updater') ($script:asked -join '|')
    $made = @(Get-ChildItem -LiteralPath $new -File -Recurse -Force | ForEach-Object { [IO.Path]::GetRelativePath($new, $_.FullName).Replace('\', '/') } | Sort-Object)
    $want = @('config.json', 'Launcher/.portable', 'Launcher/install-root.txt', 'Launcher/Thornswood.exe', 'Launcher/Update.exe',
        'Launcher/current/config.json', 'Launcher/current/Game/Data/SKSE/Plugins/MpClientPlugin.dll', 'Launcher/current/libSkiaSharp.dll',
        'Launcher/current/profile/plugins.txt', 'Launcher/current/SOURCE CODE.txt', 'Launcher/current/sq.version', 'Launcher/current/Thornswood.exe',
        'Launcher/packages/Thornswood-1.3.268-full.nupkg', 'Profile/Default/plugins.txt', 'Profile/LocalAppData/plugins.txt',
        'Profile/Payload/Data/SKSE/Plugins/MpClientPlugin.dll' | Sort-Object)
    Yes 'N15 the files are these and no others: no accepted terms, no game folder, no mods' (($made -join '|') -ceq ($want -join '|')) ($made -join '|')
    Yes 'N16 the mods folder is there and empty, so the launcher never builds the game from Vortex''s' (
        (Test-Path -LiteralPath (Join-Path $new 'Mods/mods') -PathType Container) -and
        [IO.File]::ReadAllText((Join-Path $top 'launcher/app/OwnGame.cs')).Contains('Directory.Exists(Path.Combine(ModsFolder, "mods"))'))
    Refuses 'N17 a run does not take it yet: the game folder is the launcher''s to make' { Get-RealClientLauncher $new $main $machine $makePin } 'SkyrimSE.exe'
    if ($OnWindows) {
        $acl = Get-Acl -LiteralPath $new
        $sids = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | ForEach-Object { $_.IdentityReference.Value } | Sort-Object)
        $ours = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544' | Sort-Object)
        Yes 'N18 only this account, the system and administrators may change it, and nothing is inherited' ($acl.AreAccessRulesProtected -and ($sids -join '|') -ceq ($ours -join '|')) ($acl.AccessToString)
    } else { Write-Host 'SKIP  N18 the folder''s rights: Windows only' }

    # What the launcher then adds, stood in for.
    Put $new 'Game/SkyrimSE.exe' 'scratch only'
    Put $new 'Profile/OwnGame/files.txt' 'own game'
    Put $new 'Mods/profiles/Thornswood/modlist.txt' '+Fixture'
    [IO.File]::Copy($listFile, (Join-Path $new 'Mods/collection-modlist.wabbajack'))
    Put $new 'Mods/thornswood-deployment.txt' "modlist=$listSha revision=18`nData\fixture.txt|Fixture|fixture.txt|0123456789abcdef|11"
    $said = ''
    try { $said = Get-RealClientLauncher $new $main $machine $makePin } catch { $said = $_.Exception.Message }
    Yes 'N19 with the game folder and mods in, the run''s check accepts it' ($said -ceq $exe) $said
    foreach ($part in 'config.json', 'Launcher/install-root.txt', 'Launcher/Update.exe', 'Launcher/current/Thornswood.exe', 'Launcher/current/sq.version',
        'Game/SkyrimSE.exe', 'Profile/OwnGame/files.txt', 'Mods/thornswood-deployment.txt', 'Mods/collection-modlist.wabbajack', 'Mods/profiles/Thornswood/modlist.txt') {
        $at = Join-Path $new $part
        Move-Item -LiteralPath $at -Destination (Join-Path $kit 'aside')
        Refuses "N20 without $part it refuses it" { Get-RealClientLauncher $new $main $machine $makePin } ([IO.Path]::GetFileName($part))
        Move-Item -LiteralPath (Join-Path $kit 'aside') -Destination $at
    }

    Yes 'S1 Main''s folder, its Vortex record, the shared launcher home and the folder in use are byte for byte as they were' ((Get-Picture) -ceq $before)
} finally { if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force } }

Write-Host ''
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
