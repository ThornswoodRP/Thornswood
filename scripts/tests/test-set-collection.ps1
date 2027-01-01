<#
  test-set-collection.ps1

      pwsh -NoProfile -File .\scripts\tests\test-set-collection.ps1

  scripts\ops\Set-Collection.ps1, which writes the collection address into
  this machine's config.json and the feed's version.json, then sends the feed.
  The real script runs as a child from a scratch copy of the repo whose
  scripts\release\Feed-Store.ps1 is a stub: it logs what would be received or
  sent and touches nothing else, so nothing leaves the machine. The scratch
  root has [ ], & and spaces in its name.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Shell = (Get-Process -Id $PID).Path
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-setcoll-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '\[Root] A & B')
$Fake = Join-Path $T 'repo'
$Root = Join-Path $T 'Thornswood [main]'
$Rel = Join-Path $T 'feed [main]'
$Store = Join-Path $T 'store'
$Log = Join-Path $T 'feed-store.log'
$Url = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf'

function W([string]$p, [string]$t, [bool]$bom = $false) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $p))
    [IO.File]::WriteAllText($p, $t, (New-Object Text.UTF8Encoding($bom)))
}
function J([string]$p) {
    $b = [IO.File]::ReadAllBytes($p); $s = if ($b.Length -ge 3 -and $b[0] -eq 0xEF) { 3 } else { 0 }
    return ([Text.Encoding]::UTF8.GetString($b, $s, $b.Length - $s) | ConvertFrom-Json)
}
function Bom([string]$p) { $b = [IO.File]::ReadAllBytes($p); return ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB) }
function Reset {
    W (Join-Path $Root 'config.json') '{"Server":"thornswood.net","Port":7777,"Nested":{"a":[1,2]}}' $true
    W (Join-Path $Rel 'version.json') '{"launcherVersion":"1.2.1","packs":[{"id":"p1"}],"news":[]}'
    W (Join-Path $Store 'version.json') '{"launcherVersion":"1.2.1","packs":[],"news":[],"collectionUrl":"https://old"}'
    if (Test-Path -LiteralPath $Log) { Remove-Item -LiteralPath $Log -Force }
    Remove-Item -LiteralPath (Join-Path $T 'receive-fails') -Force -ErrorAction SilentlyContinue
}
function Run([string[]]$a) {
    $ErrorActionPreference = 'Continue'
    $out = & $Shell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $Fake 'scripts\ops\Set-Collection.ps1') @a -Root $Root -NoPause 2>&1 | Out-String
    return @{ Code = $LASTEXITCODE; Out = $out }
}
function Logged { if (Test-Path -LiteralPath $Log) { return @([IO.File]::ReadAllLines($Log)) } return @() }

try {
    [void][IO.Directory]::CreateDirectory((Join-Path $Fake 'scripts\ops'))
    [IO.File]::Copy((Join-Path $Repo 'scripts\ops\Set-Collection.ps1'), (Join-Path $Fake 'scripts\ops\Set-Collection.ps1'))
    # The stub sends nothing, but writes the feed the real way: the real
    # Feed-Json.ps1, which Feed-Store.ps1 dot-sources (#1050).
    $stub = @"
. '$((Join-Path $Repo 'scripts\release\Feed-Json.ps1').Replace("'", "''"))'
`$script:StubLog = '$($Log.Replace("'", "''"))'
`$script:StubStore = '$($Store.Replace("'", "''"))'
`$script:StubFail = '$((Join-Path $T 'receive-fails').Replace("'", "''"))'
function Get-FeedStoreDir([string]`$Channel) { return `$script:StubStore }
function Receive-FeedStore([string]`$Channel, [string]`$Dir) {
    Add-Content -LiteralPath `$script:StubLog -Value ("receive|`$Channel|`$Dir")
    if (Test-Path -LiteralPath `$script:StubFail) { throw 'stub: the VPS did not answer' }
    return @{}
}
function Send-FeedStore([string]`$Channel, [string]`$Dir, [string[]]`$Files) {
    Add-Content -LiteralPath `$script:StubLog -Value ("send|`$Channel|`$Dir|" + (`$Files -join ','))
    # The receipt the real Send-FeedStore gives (Feed-Store.ps1): the setter
    # confirms the feed write only when Sent names it (#4242).
    return @{ Sent = @(`$Files); Same = @() }
}
"@
    W (Join-Path $Fake 'scripts\release\Feed-Store.ps1') $stub
    $settings = Join-Path $Fake 'launcher\setup-channels.json'
    $installerSource = '{"CollectionUrl":"https://www.nexusmods.com/games/skyrimspecialedition/collections/other"}'
    W $settings $installerSource
    Yes 'the scratch root has [ ], & and spaces' ($T -match '\[Root\] A & B')

    # 1. A folder, not pushed: both files get the address, nothing is sent.
    Reset
    $r = Run @('-Url', $Url, '-ReleaseDir', $Rel, '-NoPush')
    $cfg = J (Join-Path $Root 'config.json'); $v = J (Join-Path $Rel 'version.json')
    Yes ("-ReleaseDir -NoPush exits 0 ({0})" -f $r.Code) ($r.Code -eq 0)
    Yes '  config.json gains CollectionUrl' ($cfg.CollectionUrl -eq $Url)
    Yes '  and keeps everything else, nested values included' ($cfg.Server -eq 'thornswood.net' -and $cfg.Port -eq 7777 -and (@($cfg.Nested.a) -join ',') -eq '1,2')
    Yes '  written with no byte order mark, though it was read with one' (-not (Bom (Join-Path $Root 'config.json')))
    Yes '  version.json gains collectionUrl and keeps its packs' ($v.collectionUrl -eq $Url -and @($v.packs)[0].id -eq 'p1' -and $v.launcherVersion -eq '1.2.1')
    Yes '  with no byte order mark' (-not (Bom (Join-Path $Rel 'version.json')))
    Yes '  nothing received or sent' ((Logged).Count -eq 0)
    $downloads = 'Downloads uses the collection and revision deployed on Main. This command leaves that link unchanged.'
    Yes '  the local edit leaves Downloads on the deployed collection' ($r.Out.Contains('Not pushed, as asked. Both files changed locally.') -and $r.Out.Contains($downloads))
    # #4505: no launcher reads the feed (#5608), so it never says one picks it up.
    Yes '  other installed launchers keep their own address' ($r.Out -match 'Other launchers' -and $r.Out -match 'installed ones: unchanged, each keeps the address in its own config\.json')
    $installerNotice = 'New installers use CollectionUrl from launcher/setup-channels.json. This command leaves it unchanged.'
    Yes '  new installers still use the versioned settings, even without a push' ($r.Out.Contains($installerNotice))
    Yes '  and names no tab or update check that would pick it up' ($r.Out -notmatch 'Add-ons' -and $r.Out -notmatch 'update check' -and $r.Out -notmatch 'Everybody')

    # 2. Run again with another address: replaced, not added twice.
    $r = Run @('-Url', ($Url + '/'), '-ReleaseDir', $Rel, '-NoPush')
    $raw = [IO.File]::ReadAllText((Join-Path $Root 'config.json'))
    Yes 'a second address replaces the first in both files' ((J (Join-Path $Root 'config.json')).CollectionUrl -eq ($Url + '/') -and (J (Join-Path $Rel 'version.json')).collectionUrl -eq ($Url + '/'))
    Yes '  with one CollectionUrl in config.json' (([regex]::Matches($raw, '"CollectionUrl"')).Count -eq 1)

    # 3. The live feed: received into the store, edited, sent back.
    Reset
    $r = Run @('-Url', ('"' + $Url + '"'))
    $sent = Logged
    Yes ("the live feed path exits 0 ({0})" -f $r.Code) ($r.Code -eq 0)
    Yes '  receives main into the store folder first' ($sent.Count -ge 1 -and $sent[0] -eq "receive|main|$Store")
    Yes '  then sends only version.json for main' ($sent.Count -eq 2 -and $sent[1] -eq "send|main|$Store|version.json")
    Yes '  with the quotes around a pasted address taken off, and the old address replaced' ((J (Join-Path $Store 'version.json')).collectionUrl -eq $Url)
    Yes '  and the folder given to -ReleaseDir untouched' ($null -eq (J (Join-Path $Rel 'version.json')).PSObject.Properties['collectionUrl'])
    Yes '  the receipt confirms the feed only, and Downloads stays on Main' ($r.Out.Contains('Sent version.json to the Main feed.') -and $r.Out.Contains($downloads) -and $r.Out -notmatch 'within a minute|until a release is made')
    Yes '  sending the main feed leaves the installer source alone and says so' ($r.Out.Contains($installerNotice) -and [IO.File]::ReadAllText($settings) -ceq $installerSource)
    Yes '  and that installed launchers keep their own' ($r.Out -match 'installed ones: unchanged, each keeps the address in its own config\.json')
    Reset
    W (Join-Path $Store 'version.json') ('{"launcherVersion":"1.2.1","packs":[],"news":[],"collectionUrl":"' + $Url + '"}')
    $r = Run @('-Url', $Url)
    Yes 'repeating the address never promises a different revision' ($r.Code -eq 0 -and $r.Out.Contains($downloads) -and $r.Out -notmatch 'until a release is made')

    # 4. Receiving fails: nothing changed on either side, and it says so (#4242:
    #    until then this machine's config.json was written first).
    Reset
    $cfgBefore = [IO.File]::ReadAllText((Join-Path $Root 'config.json'))
    W (Join-Path $T 'receive-fails') 'x'
    $r = Run @('-Url', $Url)
    Yes 'a failed receive stops it (exit 1), with this machine untouched too' ($r.Code -eq 1 -and $r.Out -match 'Nothing has been changed' -and [IO.File]::ReadAllText((Join-Path $Root 'config.json')) -eq $cfgBefore)
    Yes '  the store''s version.json is untouched and nothing is sent' ((J (Join-Path $Store 'version.json')).collectionUrl -eq 'https://old' -and @(Logged | Where-Object { $_ -like 'send|*' }).Count -eq 0)

    # 5. There is no -Clear (#4505): the launcher gives an empty address the
    #    built-in one when it loads its config, and reads no feed, so an
    #    empty address cleared nothing a launcher uses.
    Reset
    $before = [IO.File]::ReadAllText((Join-Path $Root 'config.json'))
    $r = Run @('-Clear', '-ReleaseDir', $Rel, '-NoPush')
    Yes '-Clear is refused and nothing is written' ($r.Code -ne 0 -and $r.Out -match 'Clear' -and [IO.File]::ReadAllText((Join-Path $Root 'config.json')) -eq $before -and $null -eq (J (Join-Path $Rel 'version.json')).PSObject.Properties['collectionUrl'])
    $cfgCs = [IO.File]::ReadAllText((Join-Path $Repo 'launcher\app\Config.cs'))
    Yes '  because a launcher keeps the built-in address when its config has none (Config.cs)' ($cfgCs -match 'if \(string\.IsNullOrEmpty\(CollectionUrl\)\) CollectionUrl = Collection;')
    $readers = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'launcher\app') -Filter '*.cs' | Where-Object { [IO.File]::ReadAllText($_.FullName) -cmatch 'collectionUrl' })
    Yes '  and no launcher code reads the feed''s collectionUrl' ($readers.Count -eq 0)
    # #7876: the installer builds its config from the versioned settings.
    # Publishing the feed changes neither Downloads nor the installer.
    $setup = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\release\Build-SetupFiles.ps1'))
    Yes '  setup takes CollectionUrl from launcher/setup-channels.json, independent of the feed' (
        $setup.Contains('launcher/setup-channels.json') -and $setup.Contains("'CollectionUrl'") -and
        $setup -notmatch 'Read-SiteFeed|Receive-FeedStore')
    $steps = [IO.File]::ReadAllText((Join-Path $Repo 'launcher\app\InstallSteps.cs'))
    Yes '  and the install writes it into its own config.json (InstallSteps.Merge)' ($steps -match '"PresenceImage" or "CollectionUrl" or "Channel"')
    $mergers = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'launcher\app') -Filter '*.cs' | Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'MergeConfig\(' })
    Yes '  only the install merges the package''s config.json, so an update leaves an installed launcher''s own' ($mergers.Count -eq 1 -and $mergers[0].Name -eq 'InstallSteps.cs')

    # 6. Refusals write nothing.
    foreach ($c in @(@{ L = 'a blank address'; U = '   '; W = 'Nothing given' }, @{ L = 'a non web address'; U = 'ftp://x/y'; W = 'not a Nexus collection page' },
                     @{ L = 'an address off nexusmods.com (#4729)'; U = 'https://example.com/c'; W = 'not a Nexus collection page' },
                     @{ L = 'a Nexus page that is not a collection (#4729)'; U = 'https://www.nexusmods.com/skyrimspecialedition/mods/12604'; W = 'not a Nexus collection page' })) {
        Reset
        $before = [IO.File]::ReadAllText((Join-Path $Root 'config.json'))
        $r = Run @('-Url', $c.U, '-ReleaseDir', $Rel, '-NoPush')
        Yes ("{0} is refused and nothing is written" -f $c.L) ($r.Code -eq 1 -and $r.Out -match $c.W -and [IO.File]::ReadAllText((Join-Path $Root 'config.json')) -eq $before -and $null -eq (J (Join-Path $Rel 'version.json')).PSObject.Properties['collectionUrl'])
    }

    # 7. No config.json: stop before the feed.
    Reset
    Remove-Item -LiteralPath (Join-Path $Root 'config.json') -Force
    $r = Run @('-Url', $Url, '-ReleaseDir', $Rel, '-NoPush')
    Yes 'no config.json stops it before the feed is touched' ($r.Code -eq 1 -and $r.Out -match 'not found: .*config\.json' -and $null -eq (J (Join-Path $Rel 'version.json')).PSObject.Properties['collectionUrl'])
}
finally {
    Remove-Item -LiteralPath (Split-Path -Parent $T) -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }