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
    # gh, made up: the runner's four reads and nothing else.
    $script:state = 'success'
    function gh {
        $global:LASTEXITCODE = 0
        $path = [string]$args[1]
        if ($path -like '*/statuses?per_page=1') { return ('[{"state":"' + $script:state + '"}]') }
        if ($path -like '*/deployments/42') { return ($dep | ConvertTo-Json -Depth 5) }
        if ($path -like '*/deployments?environment=Dev&per_page=1') { return ('[' + ($dep | ConvertTo-Json -Depth 5) + ']') }
        if ($path -like '*/releases/tags/build-1.3.268') { return '{"draft":false,"tag_name":"build-1.3.268","assets":[{"id":7,"name":"manifest.json","state":"uploaded"}]}' }
        if ($path -like '*/releases/assets/7') { return ($manifest | ConvertTo-Json -Depth 5) }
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

    Yes 'S1 Main''s folder, its Vortex record and the shared launcher home are byte for byte as they were' ((Get-Picture) -ceq $before)
} finally { Remove-Item -LiteralPath $scratch -Recurse -Force }

Write-Host ''
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
