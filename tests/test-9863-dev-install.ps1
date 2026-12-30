<#
  test-9863-dev-install.ps1

  A real game run uses a Dev install of its own and never Main's (#9863).
  Until this, Run-RealClient.ps1 put the one shared install on the dev channel
  for a run and left its mods as they were, so a run after a new Dev
  collection revision met the launcher's hold and never reached Play.

  Two parts: what the runner's text does and in which order, and the checks
  of RealClientInstall.ps1 on a made-up install in a scratch folder, with
  GitHub's answers made up too. Starts nothing: no launcher, no game, no gh.
#>
$ErrorActionPreference = 'Stop'
$top = Split-Path -Parent $PSScriptRoot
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

# ------------------------------------------------------------ the runner --
$runner = [IO.File]::ReadAllText((Join-Path $top 'scripts/dev/Run-RealClient.ps1'))
$first = $runner.IndexOf('$launcherExe = Get-RealClientLauncher $Root $mainRoot $machineHome $pin')
$start = $runner.IndexOf('Start-Process -FilePath $launcherExe')
$again = $runner.IndexOf('[void](Get-RealClientLauncher $Root $mainRoot $machineHome $pin)')
$press = $runner.IndexOf('[System.Windows.Automation.InvokePattern]::Pattern).Invoke()', [Math]::Max($again, 0))
Yes 'R1 the runner checks the Dev install before it starts the launcher' ($first -ge 0 -and $first -lt $start)
Yes 'R2 and again after the launcher is up, right before it presses Play' ($again -gt $start -and $press -gt $again -and $press - $again -lt 200)
Yes 'R3 it never falls back to the install Where.ps1 finds, which is Main''s' (-not $runner.Contains('$Root = & $where Install'))
Yes 'R4 it writes no channel into any config.json' (-not $runner.Contains('Set-RunChannel') -and -not $runner.Contains('$cfgFile'))

$lib = Join-Path $top 'scripts/dev/RealClientInstall.ps1'
Yes 'I0 RealClientInstall.ps1, the checks of the Dev install, is there' (Test-Path -LiteralPath $lib)
if (-not (Test-Path -LiteralPath $lib)) { Write-Host "$script:passed passed, $script:failed failed"; exit 1 }
. $lib

# -------------------------------------------------------- a made-up install --
$scratch = & (Join-Path $top 'scripts/release/Get-ScratchDir.ps1') ('dev-install-' + [guid]::NewGuid().ToString('N'))
$main = Join-Path $scratch 'Main'
$dev = Join-Path $scratch 'Dev'
$machine = Join-Path $scratch 'MachineData'
$cfg = '{"Channel":"dev","UpdateBranch":"dev","ServerPort":"7787","VoicePort":"7789","VoiceUrl":"","MakeOwnGame":true}'
function Put($root, $rel, $text) {
    $p = Join-Path $root $rel
    [IO.Directory]::CreateDirectory((Split-Path $p)) | Out-Null
    [IO.File]::WriteAllText($p, $text)
}
# Every file under Main and the shared launcher home, with its hash.
function Get-Picture {
    @(Get-ChildItem -LiteralPath $main, $machine -File -Recurse -Force | Sort-Object FullName |
        ForEach-Object { $_.FullName + ' ' + (Get-FileHash -LiteralPath $_.FullName).Hash }) -join "`n"
}
try {
    Put $main 'config.json' '{"Channel":"","UpdateBranch":"main","ServerPort":"7777"}'
    Put $main 'Game/Data/vortex.deployment.json' 'Main''s Vortex deployment'
    Put $machine 'install-root.txt' $main
    $before = Get-Picture

    Put $dev 'config.json' $cfg
    Put $dev 'Launcher/install-root.txt' $dev
    Put $dev 'Launcher/Update.exe' 'scratch only'
    Put $dev 'Launcher/current/Thornswood.exe' 'scratch only'
    $sq = '<package><version>1.3.268</version><channel>dev</channel></package>'
    Put $dev 'Launcher/current/sq.version' $sq
    Put $dev 'Game/SkyrimSE.exe' 'scratch only'
    Put $dev 'Profile/OwnGame/files.txt' 'own game'
    Put $dev 'Mods/profiles/Thornswood/modlist.txt' '+Fixture'
    Put $dev 'Mods/mods/Fixture/fixture.txt' 'scratch mod'
    Put $dev 'Mods/collection-modlist.wabbajack' 'scratch modlist'
    $sha = (Get-FileHash -LiteralPath (Join-Path $dev 'Mods/collection-modlist.wabbajack')).Hash.ToLowerInvariant()
    $record = "modlist=$sha revision=18`nData\fixture.txt|Fixture|fixture.txt|0123456789abcdef|11"
    Put $dev 'Mods/thornswood-deployment.txt' $record

    # ---------------------------------------- what the Dev Deployment pins --
    $repo = 'ThornswoodRP/Thornswood'
    $dep = [pscustomobject]@{ id = 42; environment = 'Dev'; sha = ('a' * 40); payload = [pscustomobject]@{ release = 'build-1.3.268' } }
    $manifest = [pscustomobject]@{
        schema = 1; repo = $repo; tag = 'build-1.3.268'; commit = $dep.sha; version = '1.3.268'; collectionRevision = 18
        devCollection = [pscustomobject]@{ revision = 6 }
        parts = [pscustomobject]@{ modlist = @([pscustomobject]@{ name = 'collection-modlist.wabbajack'; sha256 = $sha }) }
    }
    # A stand-in for a release with its own Dev package.
    $manifest.parts | Add-Member NoteProperty velopack @([pscustomobject]@{name='Thornswood-1.3.268-dev-full.nupkg'; sha256=('c' * 64)})
    function BuildRelease($m) {
        $assets = @(foreach ($file in 'manifest.json','manifest.cat') { [pscustomobject]@{ name=$file; state='uploaded'; id=7 } })
        foreach ($pkg in $m.parts.velopack) {
            $assets += [pscustomobject]@{ name=$pkg.name; state='uploaded'; digest=('sha256:' + $pkg.sha256) }
        }
        [pscustomobject]@{ tag_name=$m.tag; name="Release $($m.tag)"; target_commitish=$m.commit; draft=$false; immutable=$true; assets=$assets }
    }
    $script:releases = @(BuildRelease $manifest)
    $script:manifests = @{ $manifest.tag = $manifest }
    $script:refuseSignature = ''; $script:badCatalog = ''; $script:asked = @()
    $script:games = @{}
    function Get-PublishSignRefusal($Path, $ExpectedSigner) {
        if (-not $ExpectedSigner -or [IO.File]::ReadAllText($Path) -ceq $script:refuseSignature) { 'bad signer' }
    }
    function Test-FileCatalog($Path, $CatalogFilePath) {
        $tag = [IO.File]::ReadAllText($CatalogFilePath)
        $m = [IO.File]::ReadAllText((Join-Path $Path 'manifest.json')) | ConvertFrom-Json
        if ($tag -ceq $script:badCatalog -or $tag -cne $m.tag) { 'ValidationFailed' } else { 'Valid' }
    }
    # GitHub only answers these reads. No network, signer or game required.
    $script:state = 'success'
    function gh {
        $global:LASTEXITCODE = 0
        $path = [string]$args[1]
        if ($args[0] -eq 'release' -and $path -eq 'download') {
            $t = $args[2]
            $dir = $args[[array]::IndexOf($args, '-D') + 1]
            if ($args -ccontains 'game-files.json') {
                Put $dir 'game-files.json' $script:games[$t]
                return
            }
            $script:asked += $t
            if (-not $script:manifests.ContainsKey($t) -or $args -cnotcontains 'manifest.cat' -or $args -cnotcontains 'manifest.json') { throw "unexpected download of $t" }
            Put $dir 'manifest.cat' $t
            Put $dir 'manifest.json' ($script:manifests[$t] | ConvertTo-Json -Depth 7)
            return
        }
        if ($path -like '*/statuses?per_page=1') { return ('[{"state":"' + $script:state + '"}]') }
        if ($path -like '*/deployments/42') { return ($dep | ConvertTo-Json -Depth 5) }
        if ($path -like '*/deployments?environment=Dev&per_page=1') { return ('[' + ($dep | ConvertTo-Json -Depth 5) + ']') }
        if ($path -match '/releases/tags/(.+)$') { $t = $Matches[1]; return ($script:releases | Where-Object tag_name -ceq $t | ConvertTo-Json -Depth 7) }
        if ($path -eq "repos/$repo/releases?per_page=100&page=1") { return (ConvertTo-Json -InputObject $script:releases -Depth 7) }
        throw "a read nobody expected: $path"
    }
    $pin = Get-RealClientPin $repo (Get-RealClientDeployment $repo '42')
    Yes 'P1 the pin is the release''s own revision and modlist, not the number of the Dev collection on Nexus' ($pin.Tag -ceq 'build-1.3.268' -and $pin.Revision -eq 18 -and $pin.ModlistHash -ceq $sha)
    Yes 'P2 with no Deployment named it takes the newest' ((Get-RealClientDeployment $repo '').id -eq 42)
    $script:state = 'in_progress'
    Refuses 'P3 a Deployment that has not succeeded pins nothing' { Get-RealClientDeployment $repo '42' } 'has not succeeded'
    $script:state = 'success'
    $manifest.commit = 'b' * 40
    Refuses 'P4 nor does a manifest of another commit' { Get-RealClientPin $repo $dep } 'exact Dev Deployment'
    $manifest.commit = $dep.sha

    # ------------------------------------------------- the install checked --
    $said = ''
    try { $said = Get-RealClientLauncher $dev $main $machine $pin } catch { $said = $_.Exception.Message }
    Yes 'I1 the matching Dev install gives its own launcher' ($said -ceq (Join-Path $dev 'Launcher/current/Thornswood.exe')) $said
    Refuses 'I2 no install named: refused, never Main''s instead' { Get-RealClientLauncher '' $main $machine $pin } 'Name a separate Dev'
    Refuses 'I3 Main''s own folder, also by another spelling: refused' { Get-RealClientLauncher (Join-Path $dev '../Main') $main $machine $pin } 'overlaps'
    Refuses 'I4 a folder inside Main''s: refused' { Get-RealClientLauncher (Join-Path $main 'Dev') $main $machine $pin } 'overlaps'
    Refuses 'I5 a folder that holds Main''s: refused' { Get-RealClientLauncher $scratch $main $machine $pin } 'overlaps'
    Refuses 'I6 the shared launcher home: refused' { Get-RealClientLauncher $machine $main $machine $pin } 'overlaps'

    Put $dev 'Launcher/install-root.txt' $main
    Refuses 'I7 a launcher that serves Main''s folder: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'does not point back'
    Put $dev 'Launcher/install-root.txt' $dev
    Put $dev 'config.json' ($cfg.Replace('7787', '7777'))
    Refuses 'I8 an install that joins Main''s server: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not configured for Dev'
    Put $dev 'config.json' ($cfg.Replace('7789', '7778'))
    Refuses 'V1 Main''s voice port: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not set to Dev''s voice service'
    Put $dev 'config.json' ($cfg.Replace('"VoicePort":"7789",', ''))
    Refuses 'V2 no voice port, which the launcher reads as Main''s: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not set to Dev''s voice service'
    Put $dev 'config.json' ($cfg.Replace('"VoiceUrl":""', '"VoiceUrl":"https://thornswood.net/voice/"'))
    Refuses 'V3 Main''s voice address: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not set to Dev''s voice service'
    Put $dev 'config.json' ($cfg.Replace('"VoiceUrl":""', '"VoiceUrl":" https://thornswood.net/voice-DEV// "'))
    $said = ''
    try { $said = Get-RealClientLauncher $dev $main $machine $pin } catch { $said = $_.Exception.Message }
    Yes 'V4 Dev''s own voice address passes, read as DevBuild.DevVoiceUrl reads it' ($said -ceq (Join-Path $dev 'Launcher/current/Thornswood.exe')) $said
    Put $dev 'config.json' $cfg
    Put $dev 'Launcher/current/sq.version' ($sq.Replace('dev', 'main'))
    Refuses 'I9 Main''s launcher in it: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not the Dev launcher'
    Put $dev 'Launcher/current/sq.version' ($sq.Replace('268', '269'))
    Refuses 'I10 another build''s launcher in it: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'not the Dev launcher'
    Put $dev 'Launcher/current/sq.version' $sq

    Put $dev 'Mods/thornswood-deployment.txt' ($record.Replace('revision=18', 'revision=17'))
    Refuses 'M1 mods of another revision: refused, naming both' { Get-RealClientLauncher $dev $main $machine $pin } 'has revision 17, expected 18'
    Put $dev 'Mods/thornswood-deployment.txt' 'not a record'
    Refuses 'M2 a record that does not read: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'no complete Mod Organizer 2 record'
    Remove-Item -LiteralPath (Join-Path $dev 'Mods/thornswood-deployment.txt')
    Refuses 'M3 no record at all: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'thornswood-deployment.txt'
    Put $dev 'Mods/thornswood-deployment.txt' $record
    Put $dev 'Mods/collection-modlist.wabbajack' 'other bytes'
    Refuses 'M4 a modlist that is not the release''s, whatever its record says: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'does not match the Dev release'
    Put $dev 'Mods/collection-modlist.wabbajack' 'scratch modlist'
    Put $dev 'Mods/thornswood-deployment.txt.part' 'half'
    Refuses 'M5 an install of mods that never finished: refused' { Get-RealClientLauncher $dev $main $machine $pin } 'unfinished'
    Remove-Item -LiteralPath (Join-Path $dev 'Mods/thornswood-deployment.txt.part')
    $said = ''
    try { $said = Get-RealClientLauncher $dev $main $machine $pin } catch { $said = $_.Exception.Message }
    Yes 'M6 put right, it passes again' ($said -ceq (Join-Path $dev 'Launcher/current/Thornswood.exe')) $said

    # #11187. .361 changed the server. The package is on .360, and only
    # game-files.json got a new stamp. Keep the two builds distinct.
    $dep.payload.release = 'build-1.3.361'
    $dep.sha = 'f4a43e12878b2e0badf4767c6958cff1af1de576'
    $target = [pscustomobject]@{
        schema=1; repo=$repo; tag=$dep.payload.release; commit=$dep.sha; version='1.3.361'
        launcherVersion='2026.1229.1847'; collectionRevision=18
        parts=[pscustomobject]@{
            launcher=@(
                [pscustomobject]@{name='Thornswood.exe'; sha256=('1' * 64)}
                [pscustomobject]@{name='libSkiaSharp.dll'; sha256=('2' * 64)}
            )
            game=@(
                [pscustomobject]@{name='game.zip'; sha256=('3' * 64)}
                [pscustomobject]@{name='game-files.json'; sha256=('4' * 64)}
            )
            modlist=@([pscustomobject]@{name='collection-modlist.wabbajack'; sha256=$sha})
        }
    }
    $source = $target | ConvertTo-Json -Depth 7 | ConvertFrom-Json
    $source.tag='build-1.3.360'; $source.version='1.3.360'; $source.commit='385005780d4680c9124bbdb9384ce7cb9a11d1fb'
    function GameList($build, [string]$locked = 'a') {
        $list = [ordered]@{schema=1;channel='dev';commit=$build.commit;files=@([ordered]@{path='A';sha256=('3' * 64)})
            gone=@();locked=@([ordered]@{path='B';sha256=($locked * 64)})} | ConvertTo-Json -Depth 5 -Compress
        $script:games[$build.tag] = $list
        Put $scratch 'game-files.json' $list
        $build.parts.game[1].sha256 = (Get-FileHash -LiteralPath (Join-Path $scratch 'game-files.json')).Hash.ToLowerInvariant()
    }
    GameList $target
    GameList $source
    [array]::Reverse($source.parts.launcher)
    $full = 'Thornswood-1.3.360-dev-full.nupkg'
    $source.parts | Add-Member NoteProperty velopack @([pscustomobject]@{name=$full; sha256=('6' * 64)})
    $published = BuildRelease $source
    $current = BuildRelease $target
    $future = $published.PSObject.Copy(); $future.tag_name='build-1.3.362'
    $draft = $published.PSObject.Copy(); $draft.tag_name='build-1.3.359'; $draft.draft=$true
    $script:releases = @($future,$draft,$published,$current)
    $script:manifests = @{ $target.tag=$target; $source.tag=$source }
    $script:asked = @()
    function ReadPin { Get-RealClientPin $repo $dep }
    $carried = ReadPin
    Yes 'C1 .361 pins .360 only for its full Dev package, keeping the live version, revision and modlist' (
        $carried.Tag -ceq $target.tag -and $carried.Version -ceq $target.version -and $carried.PackageTag -ceq $source.tag -and
        $carried.PackageVersion -ceq $source.version -and $carried.Package -ceq $full -and $carried.PackageHash -ceq ('6' * 64) -and
        $carried.Revision -eq 18 -and $carried.ModlistHash -ceq $sha) ($carried | ConvertTo-Json -Compress)
    Yes 'C2 only the published target and preceding package were downloaded' (($script:asked -join ',') -ceq 'build-1.3.361,build-1.3.360')
    Put $dev 'Launcher/current/sq.version' ($sq.Replace('268','360'))
    $said = ''
    try { $said = Get-RealClientLauncher $dev $main $machine $carried } catch { $said = $_.Exception.Message }
    Yes 'C3 .360 is the required launcher for .361' ($said -ceq (Join-Path $dev 'Launcher/current/Thornswood.exe')) $said
    Put $dev 'Launcher/current/sq.version' ($sq.Replace('268','361'))
    Refuses 'C4 a launcher stamped with the server number instead is refused' { Get-RealClientLauncher $dev $main $machine $carried } 'not the Dev launcher'
    $script:refuseSignature = $target.tag
    Refuses 'C5 the target must be signed' { ReadPin } 'bad signer'
    $script:refuseSignature = $source.tag
    Refuses 'C6 the package source must be signed' { ReadPin } 'bad signer'
    $script:refuseSignature = ''; $script:badCatalog = $source.tag
    Refuses 'C7 a catalog for other manifest bytes is refused' { ReadPin } 'catalog'
    $script:badCatalog = ''
    $source.parts.launcher[0].sha256 = '7' * 64
    Refuses 'C8 even a changed library with the same launcher number is refused' { ReadPin } 'launcher'
    $source.parts.launcher[0].sha256 = '2' * 64
    $source.parts.game[0].sha256 = '8' * 64
    Refuses 'C9 different game files are refused' { ReadPin } 'game.zip'
    $source.parts.game[0].sha256 = '3' * 64
    $source.parts.modlist[0].sha256 = '9' * 64
    Refuses 'C10 a package for another collection list is refused' { ReadPin } 'modlist'
    $source.parts.modlist[0].sha256 = $sha
    $source.collectionRevision = 17
    Refuses 'C11 a different collection revision is refused' { ReadPin } 'revision'
    $source.collectionRevision = 18
    $source.commit = 'f' * 40
    Refuses 'C12 the signed package source must name the published commit' { ReadPin } 'commit'
    $source.commit = $published.target_commitish
    $published.assets[-1].digest = 'sha256:' + ('7' * 64)
    Refuses 'C13 a substituted package is refused' { ReadPin } 'package'
    $published.assets[-1].digest = 'sha256:' + ('6' * 64)
    $published.name = 'Hotfix build-1.3.360 on build-1.3.358'
    Refuses 'C14 a hotfix cannot provide a regular build with its package' { ReadPin } 'no full Dev'
    $published.name = "Release $($source.tag)"
    $source.parts.velopack += $source.parts.velopack[0]
    Refuses 'C15 duplicate full packages cannot be disambiguated' { ReadPin } 'package'
    $source.parts.velopack = @($source.parts.velopack[0])
    $script:games[$source.tag] += ' '
    Refuses 'C17 an inventory with a bad hash is refused' { ReadPin } 'game-files.json'
    GameList $source 'b'
    Refuses 'C18 identical game archives cannot hide a different locked outfit' { ReadPin } 'game-files.json'
    GameList $source
    $source.parts.launcher += $source.parts.launcher[0]
    Refuses 'C19 a repeated library makes the list ambiguous' { ReadPin } 'launcher'
    $source.parts.launcher = @($source.parts.launcher[0],$source.parts.launcher[1])
    $source.launcherVersion = '2026.1229.1848'
    Refuses 'C20 different launcher source versions are refused' { ReadPin } 'launcher'
    $source.launcherVersion = $target.launcherVersion
    $published.immutable = $false
    Refuses 'C21 a mutable release is refused' { ReadPin } 'published'
    $published.immutable = $true
    $source.parts.velopack[0].name = $full.Replace('-dev-', '-main-')
    Refuses 'C22 a Main package cannot stand in for a Dev package' { ReadPin } 'package'
    $source.parts.velopack[0].name = $full
    Yes 'C23 after restoring the original records the runner accepts .360 again' ((ReadPin).PackageTag -ceq $source.tag)
    $target.parts | Add-Member NoteProperty velopack @([pscustomobject]@{name='Thornswood-1.3.361-dev-delta.nupkg'; sha256=('c' * 64)})
    Refuses 'C16 a broken package on the target does not fall back' { ReadPin } 'package'

    Yes 'S1 Main''s folder, its Vortex record and the shared launcher home are byte for byte as they were' ((Get-Picture) -ceq $before)
} finally { Remove-Item -LiteralPath $scratch -Recurse -Force }

Write-Host ''
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
