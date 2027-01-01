<#
  test-5191-content-build.ps1

      pwsh -NoProfile -File .\tests\test-5191-content-build.ps1

  scripts\mods\Build-ContentOnBox.ps1, the gate's Build-Content verb (#5191,
  stage 3), builds the content plugin and the chain's tables on the box and
  keeps each build by its inputs. This runs it, as the gate does, in a
  stand-in checkout of its own with a stand-in for Run-OnBox.ps1 that writes
  what the tools would, and holds it to that:

  1. A first build runs the plugin's tool and then the chain, keeps the
     plugin and every file the chain says it writes (a folder it writes
     whole) with build.json naming each file's sha256, the commit and the
     key, and copies them all into -Out with build.json as
     content-build.json.
  2. The same commit again runs no build tool. The collection store must
     still hold the recorded plugins, including on a queue handoff (#9605).
     Only the Nexus fetch is a stand-in for the store tests.
  3. A kept build whose file no longer has its sha256 is built again.
  4. A change to an input is a new key and a new build; only the newest
     -Keep builds stay. The other server's build of the same commit has a
     key of its own.
  5. A tool that fails stops the run with nothing kept for its key, and a
     checkout with an uncommitted change is refused before anything runs. A
     runner that throws stops it on a STOP line saying what it threw, which
     the deploy agent puts in its status (#6351).
  6. The key is held to what ContentPaths.ps1 lists: a file outside the
     inputs (a harness) changes no key.
  7. Every tool runs from the commit's record: the runner is given the
     collection's store (-Collection), never the server's plugins alone.
  8. The catalogue's two builders run in every build, between the plugin's
     tool and the chain, with the build's order as their settings, and the
     build keeps what they wrote. A record whose revision adds a plugin
     records\load-order.json does not load moves the order. The order is moved by
     ContentPaths.ps1's rule: the new plugin on the end of its kind, a
     master on the end of the masters, a dropped plugin taken out only for
     its revision, Thornswood-Last.esp last.
  9. Records of two revisions stop the build before any tool runs.
  11. The order is records\load-order.json's: a catalogue in the checkout
      that records another order moves nothing (#5191, 4e).
  10. -Stations (#6192) lays the newest whole build of the server kept here
      over the checkout, measures the stations over its tables, then builds
      the plugin from the new sites and runs the chain, keeps nothing, and
      hands every file back, station-sites.json among them; with no build
      kept it stops before any tool runs.
  12. -WithoutLast (#5191, Patrick's B on q-5191-last-plugin-loop) was the
      measurement of what the steps before Build-LastPlugin.py took from the
      Last plugin of the build before. Rebuild-ContentTables.ps1 leaves the
      plugin out of their order on every build since 16 Nov 2026, so the
      switch is gone: asked for, it stops before any tool runs.
  14. -Queued (#6879) builds a merge the queue holds: only the head of a
      gh-readonly-queue/main/ branch, from that commit's own checkout, every
      tool as the limited account, kept apart from main's builds; the gate's
      checkout stays at main. A commit that heads no queue branch, and
      -Queued with -Stations, stop before any tool runs. -Limited builds
      main as the limited account, kept apart, and says whether it MATCHES
      the administrator's build of the key.
  17. The dev server's build of main takes the queue's finished build of the
      same key (#7624) and runs no tool. Its record names main's commit and
      the queued merge that built it. Another key, a file off its sha256, a
      file missing, a build not finished or naming no files, and the main
      server's build are built as before; and -Limited is not held to a build
      the limited account made.
  15. -Hotfix (#9810) builds the live build plus a fix main has: its commit
      is worked out again from main's own commits, fetched back to the live
      build's and no further, then built as main is in a checkout of its own
      and kept apart from main's builds. A commit with one more change in it,
      one that says it is no hotfix, and -Hotfix with -Queued stop before any
      tool runs.
  16. -Stations -Branch (#7190) measures with the station builder of a branch
      not on main yet: only the head of a branch on GitHub, laid out in a
      checkout of its own, every tool as the limited account, over the newest
      build of main kept here, with the branch's own plugin, the catalogue in
      its load order and the chain through the Last plugin made first. The table alone comes back and nothing is kept. A source
      the chain also writes stays the branch's. A commit that heads no
      branch, and -Branch without -Stations or with -Queued, stop before any
      tool runs.
  13. Every file of the build is the bytes git holds at the build's commit,
      not the checkout's copy: a file committed LF that the checkout holds
      CRLF (core.autocrlf, an eol rule added later) is kept and handed back
      LF.
#>
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Sha([string]$p) { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([IO.File]::ReadAllBytes($p))).ToLowerInvariant() }

$tmpRoot = $(if ($env:TEST_TMP) { $env:TEST_TMP } else { [IO.Path]::GetTempPath() })
$root = Join-Path $tmpRoot ('ts-5191-build-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$co = Join-Path $root 'checkout'
$cache = Join-Path $root 'cache'
$out = Join-Path $root 'out'
$calls = Join-Path $root 'calls.log'
New-Item -ItemType Directory -Force -Path $co | Out-Null

function Put([string]$rel, [string]$text) {
    $p = Join-Path $co $rel
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p) | Out-Null
    [IO.File]::WriteAllText($p, $text)
}
function TGit([string[]]$w) {
    $o = @(& git -C $co @w 2>&1 | ForEach-Object { "$_" })
    if ($LASTEXITCODE -ne 0) { throw ('git ' + ($w -join ' ') + ': ' + ($o -join ' ')) }
    return $o
}

# The layout returned by Nexus. The record also names Skyrim.esm and the
# disabled Off.esp, neither of which this order needs from the store.
function Put-Layout([int]$Revision, [string[]]$Plugins) {
    $layout = Join-Path $root "layout-$Revision"
    foreach ($dir in 'plugins', 'scripts', 'menus') {
        New-Item -ItemType Directory -Path (Join-Path $layout $dir) -Force | Out-Null
    }
    $rows = foreach ($name in $Plugins) {
        $file = Join-Path $layout "plugins/$name"
        [IO.File]::WriteAllText($file, "$Revision-$name")
        @{ name = $name; size = (Get-Item -LiteralPath $file).Length; sha256 = (Sha $file) }
    }
    foreach ($name in 'Skyrim.esm', 'Off.esp') { $rows += @{ name = $name; size = 12; sha256 = ('0' * 64) } }
    Put 'records/collection-plugins.json' (@{ version = 1; collection = 'abc'; revision = $Revision; plugins = $rows } | ConvertTo-Json -Depth 4)
    [IO.File]::WriteAllText((Join-Path $layout 'layout.json'), (@{ collection = @{ slug = 'abc'; revision = $Revision } } | ConvertTo-Json))
    [IO.File]::WriteAllText((Join-Path $layout 'files.txt'), '')
    $part = Join-Path $layout 'scripts/papyrus-scripts-collection.zip'
    [IO.File]::WriteAllBytes($part, [byte[]](1, 2, 3))
    $meta = @{ part = 'collection'; file = 'papyrus-scripts-collection.zip'; revision = $Revision; bytes = 3; sha256 = (Sha $part); scripts = 1; modlist = ('a' * 64) }
    [IO.File]::WriteAllText([IO.Path]::ChangeExtension($part, '.json'), ($meta | ConvertTo-Json))
}

# The stand-in runner: says what it was asked, and writes what the tool
# would into the checkout, from the commit's own source file.
$runner = Join-Path $root 'runner.ps1'
[IO.File]::WriteAllText($runner, @'
param([Parameter(Position = 0)][string]$Script, [Parameter(Position = 1, ValueFromRemainingArguments = $true)][string[]]$Arguments, [string]$Server, [string]$Collection, [string]$From, [switch]$Limited)
$co = if ($From) { $From } else { $env:TS5191_CHECKOUT }
Add-Content -LiteralPath $env:TS5191_CALLS -Value ($(if ($Limited) { 'limited ' } else { '' }) + "$Server $Script " + ($Arguments -join ' '))
Add-Content -LiteralPath ($env:TS5191_CALLS + '.from') -Value $From
Add-Content -LiteralPath ($env:TS5191_CALLS + '.store') -Value $Collection
if ($env:TS5191_FAIL -and $Script -like "*$($env:TS5191_FAIL)*") { if ($env:TS5191_SAYS) { Write-Host 'a line before'; Write-Host ('STOP. ' + $env:TS5191_SAYS) -ForegroundColor Yellow; Write-Host 'the tool exited 3' }; exit 3 }
if ($env:TS5191_THROW -and $Script -like "*$($env:TS5191_THROW)*") { throw "the stand-in threw before it reached the box for $Script" }
$src = [IO.File]::ReadAllText((Join-Path $co 'game/data/source.json'))
function W($rel, $text) { $p = Join-Path $co $rel; New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p) | Out-Null; [IO.File]::WriteAllText($p, $text) }
$sitesAt = Join-Path $co 'game/data/station-sites.json'
$sites = if (Test-Path -LiteralPath $sitesAt) { ' with ' + [IO.File]::ReadAllText($sitesAt) } else { '' }
if ($Script -eq 'scripts/mods/Add-ContentRecords.py') { W 'game/content/Thornswood-Content.esp' ("plugin for $Server from $src$sites") }
elseif ($Script -eq 'scripts/dev/Build-StationSites.py') { W 'game/data/station-sites.json' ('sites over ' + [IO.File]::ReadAllText((Join-Path $co 'game/data/x.json'))) }
elseif ($Script -eq 'scripts/dev/Build-NpcPopulation.py') { W 'game/data/npc-population.json' $env:TS5191_MOVED }
elseif ($Script -eq 'scripts/mods/Rebuild-ContentTables.ps1' -and $Arguments -contains '-Through') { W 'game/content/Thornswood-Last.esp' ('Last over ' + [IO.File]::ReadAllText((Join-Path $co 'game/data/npc-population.json'))) }
elseif ($Script -eq 'scripts/mods/Rebuild-ContentTables.ps1') {
    $plugin = [IO.File]::ReadAllText((Join-Path $co 'game/content/Thornswood-Content.esp'))
    W 'game/data/x.json' ("table of $plugin")
    W 'game/gamemode-tables/X.json' ("gamemode table of $plugin")
    W 'docs/systems/lists/a.md' 'list a'
    W 'docs/systems/lists/deep/b.md' 'list b'
}
exit 0
'@)

try {
    # The stand-in checkout: the scripts under test (and Artifact.ps1, which
    # reads the build's files out of git), a chain of one step,
    # its source and the outputs as committed.
    foreach ($f in @('scripts/mods/Build-ContentOnBox.ps1', 'scripts/mods/ContentPaths.ps1', 'scripts/deploy/Artifact.ps1',
            'scripts/deploy/CollectionPlugins.ps1', 'scripts/release/RepoPlugins.ps1',
            'scripts/release/RecordShape.ps1', 'scripts/release/Read-JsonFile.ps1', 'scripts/release/HotfixCommit.ps1',
            'scripts/release/Get-ScratchDir.ps1',
            'scripts/vps/Vps.ps1', 'scripts/vps/Send-Script.ps1', 'scripts/vps/Lock-Folder.ps1')) {
        Put $f ([IO.File]::ReadAllText((Join-Path $Repo $f)))
    }
    # Use the real resolver, isolating the store and the fetch from the box.
    $resolver = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/deploy/CollectionStore.ps1'))
    Put 'scripts/deploy/CollectionStore.ps1' ($resolver + [Environment]::NewLine + @'
$ThornswoodCollectionStoreRoot = Join-Path (Split-Path -Parent $env:TS5191_CALLS) 'store'
function Invoke-ThornswoodCollectionFetch($Work, $Head, $Repo) {
    Add-Content -LiteralPath ($env:TS5191_CALLS + '.fetch') -Value $Head.Revision
    return (Join-Path (Split-Path -Parent $env:TS5191_CALLS) ("layout-" + $Head.Revision))
}
'@)
    Put 'scripts/mods/content-tables.json' '{"steps":[{"tool":"scripts/dev/Build-X.js","reads":[],"writes":["game/data/x.json","game/gamemode-tables/X.json","docs/systems/lists"]}],"notInChain":[]}'
    Put 'scripts/dev/Build-X.js' '// stand-in'
    Put 'game/data/source.json' '{"v":1}'
    Put 'game/content/Thornswood-Content.esp' 'as committed'
    Put 'game/data/x.json' 'as committed'
    Put 'game/gamemode-tables/X.json' 'as committed'
    Put 'docs/systems/lists/a.md' 'as committed'
    Put 'records/r.json' '{}'
    # The records of a revision whose order records\load-order.json already is.
    $loadOrder = '{"collection":"abc","revision":3,"loadOrder":[' + ((@('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm', 'A.esm', 'B.esp', 'Thornswood-Content.esp', 'Thornswood-Last.esp') | ForEach-Object { '"' + $_ + '"' }) -join ',') + ']}'
    Put 'records/load-order.json' $loadOrder
    Put 'records/collection.json' '{"collection":"abc","revision":3,"plugins":[{"name":"A.esm","master":true},{"name":"B.esp","master":false},{"name":"Off.esp","master":false,"enabled":false}]}'
    $game = @{}
    foreach ($name in 'Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm') {
        $game["Data\$name"] = @{ bytes = 12; sha1 = ('a' * 40); depot = '489832' }
    }
    Put 'records/skyrim-files.json' (@{ build = '1.6.1170'; appId = 489830; files = $game } | ConvertTo-Json -Depth 3)
    Put-Layout 3 @('A.esm', 'B.esp')
    $store = Join-Path $root 'store/abc-3'
    Put 'layout.json' '{}'
    Put 'tests/test-x.js' '// a harness, not an input'
    TGit @('init', '-q') | Out-Null
    TGit @('add', '--all') | Out-Null
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-m', 'base') | Out-Null
    $base = (TGit @('rev-parse', 'HEAD')) -join ''
    $env:TS5191_CHECKOUT = $co
    $env:TS5191_CALLS = $calls
    $env:TS5191_FAIL = ''
    $env:TS5191_THROW = ''
    $env:TS5191_SAYS = ''
    $env:TS5191_MOVED = 'the catalogue'
    $build = Join-Path $co 'scripts/mods/Build-ContentOnBox.ps1'

    function Run([string]$Server = 'dev', [int]$Keep = 8, [switch]$Stations, [switch]$WithoutLast, [string]$Queued = '', [switch]$Limited, [string]$Hotfix = '', [string]$Branch = '') {
        foreach ($f in @($calls, ($calls + '.store'), ($calls + '.from'), ($calls + '.fetch'))) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f } }
        if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }
        # Give each checkout its own session without launching pwsh for
        # every case. Keep progress, STOP lines and the script exit code.
        $params = @{ Server = $Server; Out = $out; Cache = $cache; Keep = $Keep; Runner = $runner }
        foreach ($name in 'Stations', 'WithoutLast', 'Queued', 'Limited', 'Hotfix', 'Branch') {
            if ($PSBoundParameters.ContainsKey($name)) { $params[$name] = $PSBoundParameters[$name] }
        }
        $shell = [PowerShell]::Create()
        try {
            $null = $shell.AddScript('param($file,$options)
                try { & $file @options 6>&1 2>&1 }
                catch [System.Management.Automation.ParameterBindingException] {
                    # The retired -WithoutLast switch is refused at binding.
                    $_.Exception.Message
                    return 1
                }
                $LASTEXITCODE
            ').AddArgument($build).AddArgument($params)
            $result = $shell.Invoke()
            if ($shell.Streams.Error.Count) { throw ($shell.Streams.Error | Out-String) }
            $code = $result[-1]
            $o = @($result | Select-Object -SkipLast 1 | ForEach-Object { "$_" })
        } finally { $shell.Dispose() }
        $asked = $(if (Test-Path -LiteralPath $calls) { @(Get-Content -LiteralPath $calls) } else { @() })
        $script:stores = $(if (Test-Path -LiteralPath ($calls + '.store')) { @(Get-Content -LiteralPath ($calls + '.store')) } else { @() })
        $script:froms = $(if (Test-Path -LiteralPath ($calls + '.from')) { @(Get-Content -LiteralPath ($calls + '.from')) } else { @() })
        $key = @($o | Where-Object { $_ -match '^(BUILT|REUSED) ([0-9a-f]{64})$' } | ForEach-Object { $Matches[2] }) | Select-Object -First 1
        return [pscustomobject]@{ Code = $code; Text = ($o -join "`n"); Lines = $o; Calls = $asked; Key = $key }
    }
    # The gate's next run: a fresh checkout of the same commit.
    function Fresh([string]$At = $base) { TGit @('reset', '-q', '--hard', $At) | Out-Null; TGit @('clean', '-q', '-fdx') | Out-Null }

    # ---- 1. a first build ----------------------------------------------------
    $r1 = Run
    if ($r1.Code -ne 0) { Write-Host $r1.Text }
    Yes '1 a first build ends 0 and says BUILT with its key, and the commit it is from' ($r1.Code -eq 0 -and $r1.Key -and ($r1.Lines -contains "FROM $base"))
    Yes '1 it runs the plugin''s tool with the load order''s plugins as its masters, the catalogue in that order, then the chain' (
        $r1.Calls.Count -eq 3 -and $r1.Calls[0] -eq 'dev scripts/mods/Add-ContentRecords.py --masters {data} --plugins {plugins}' -and
        $r1.Calls[1] -eq 'dev scripts/dev/Build-NpcPopulation.py --settings {settings}' -and
        $r1.Calls[2] -eq 'dev scripts/mods/Rebuild-ContentTables.ps1 -Data {data} -PluginsTxt {plugins}')
    $kept = Join-Path (Join-Path $cache 'dev') $r1.Key
    $rec = [IO.File]::ReadAllText((Join-Path $kept 'build.json')) | ConvertFrom-Json
    $names = @($rec.files.PSObject.Properties | ForEach-Object { $_.Name })
    $want = @('game/content/Thornswood-Content.esp', 'game/data/npc-population.json', 'game/data/x.json', 'game/gamemode-tables/X.json', 'docs/systems/lists/a.md', 'docs/systems/lists/deep/b.md')
    Yes ('1 the build keeps the plugin and every file the chain writes, a folder whole: ' + ($names -join ', ')) (
        $names.Count -eq $want.Count -and -not @($want | Where-Object { $names -notcontains $_ }).Count)
    Yes '1 the plugin kept is the one the tool wrote, not the one committed' (
        [IO.File]::ReadAllText((Join-Path $kept 'files/game/content/Thornswood-Content.esp')) -eq 'plugin for dev from {"v":1}')
    Yes '1 build.json names the server, the key, the commit and each file''s sha256' (
        $rec.server -eq 'dev' -and $rec.key -eq $r1.Key -and $rec.commit -eq $base -and $rec.issue -eq 5191 -and
        -not @($rec.files.PSObject.Properties | Where-Object { (Sha (Join-Path $kept ('files/' + $_.Name))) -ne $_.Value }).Count)
    Yes '1 -Out gets every file of the build and build.json as content-build.json' (
        -not @($want | Where-Object { -not (Test-Path -LiteralPath (Join-Path $out $_)) }).Count -and
        (Sha (Join-Path $out 'content-build.json')) -eq (Sha (Join-Path $kept 'build.json')))
    Yes '7 every tool is given the collection''s store' ($script:stores.Count -eq 3 -and -not @($script:stores | Where-Object { $_ -ne $store }).Count)
    Yes '7 an order records\load-order.json already is is not moved, and the line says so' ($r1.Text -match 'collection abc revision 3, 9 plugins, as records\\load-order\.json records it' -and $rec.collection.moved -eq $false)
    Yes '1 no .part folder is left' (-not @(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | Where-Object { $_.Name -like '*.part' }).Count)

    # ---- 2. the same commit again ------------------------------------------
    Fresh
    $r2 = Run
    Yes '2 the same commit again is REUSED under the same key, and no tool runs' ($r2.Code -eq 0 -and $r2.Key -eq $r1.Key -and ($r2.Lines -contains "REUSED $($r1.Key)") -and $r2.Calls.Count -eq 0)
    Yes '2 -Out gets the same files' ((Sha (Join-Path $out 'game/content/Thornswood-Content.esp')) -eq (Sha (Join-Path $kept 'files/game/content/Thornswood-Content.esp')) -and
        (Test-Path -LiteralPath (Join-Path $out 'docs/systems/lists/deep/b.md')))
    Yes '2 a whole store takes no fetch' (-not (Test-Path -LiteralPath ($calls + '.fetch')))

    # The content build and the collection store are kept separately. Losing
    # the latter used to leave the Release without its replacement plugins.
    Rename-Item -LiteralPath $store -NewName 'old-abc-3'
    $plugin3 = Join-Path $store 'B.esp'
    $source3 = Join-Path $root 'layout-3/plugins/B.esp'
    $r2a = Run
    Yes '2 a kept build restores a lost store before REUSED, without rebuilding' (
        $r2a.Code -eq 0 -and $r2a.Calls.Count -eq 0 -and $r2a.Lines -contains "REUSED $($r1.Key)" -and
        (Test-Path -LiteralPath $plugin3) -and (Sha $plugin3) -eq (Sha $source3))
    if (Test-Path -LiteralPath $plugin3) { Remove-Item -LiteralPath $plugin3 }
    Rename-Item -LiteralPath $source3 -NewName 'unavailable'
    $r2b = Run
    Yes '2 even with A.esm present, a missing B.esp in both store and fetch stops reuse and leaves the build intact' (
        $r2b.Code -ne 0 -and $r2b.Text -match 'STOP\..*plugins' -and $r2b.Text -match 'B\.esp' -and
        -not $r2b.Key -and $r2b.Calls.Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $out 'content-build.json')) -and
        (Test-Path -LiteralPath (Join-Path $kept 'build.json')))
    Rename-Item -LiteralPath (Join-Path $root 'layout-3/plugins/unavailable') -NewName 'B.esp'
    $r2c = Run
    Yes '2 a complete fetch restores the missing plugin before the same build is returned' (
        $r2c.Code -eq 0 -and $r2c.Key -eq $r1.Key -and $r2c.Calls.Count -eq 0 -and
        (Test-Path -LiteralPath $plugin3) -and (Sha $plugin3) -eq (Sha $source3))

    # ---- 3. a kept file that changed ----------------------------------------
    [IO.File]::WriteAllText((Join-Path $kept 'files/game/data/x.json'), 'tampered')
    Fresh
    $r3 = Run
    Yes '3 a kept build whose file is not its sha256 is built again' ($r3.Code -eq 0 -and $r3.Key -eq $r1.Key -and ($r3.Lines -contains "BUILT $($r1.Key)") -and $r3.Calls.Count -eq 3)
    Yes '3   and the file is right again' ([IO.File]::ReadAllText((Join-Path $kept 'files/game/data/x.json')) -eq 'table of plugin for dev from {"v":1}')

    # ---- 6. a file outside the inputs ---------------------------------------
    Fresh
    Put 'tests/test-x.js' '// changed'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'a harness') | Out-Null
    $harness = (TGit @('rev-parse', 'HEAD')) -join ''
    $r6 = Run
    Yes '6 a commit that changes only a harness has the same key, and is REUSED' ($r6.Code -eq 0 -and $r6.Key -eq $r1.Key -and $r6.Calls.Count -eq 0)

    # ---- 4. a changed input, the other server, and what is kept --------------
    Fresh $harness
    Put 'game/data/source.json' '{"v":2}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'source v2') | Out-Null
    $v2 = (TGit @('rev-parse', 'HEAD')) -join ''
    $r4 = Run -Keep 1
    Yes '4 a changed input is a new key and a new build' ($r4.Code -eq 0 -and $r4.Key -and $r4.Key -ne $r1.Key -and $r4.Calls.Count -eq 3 -and ($r4.Lines -contains "FROM $v2"))
    Yes '4   built from the new source' ([IO.File]::ReadAllText((Join-Path $out 'game/content/Thornswood-Content.esp')) -eq 'plugin for dev from {"v":2}')
    Yes '4 with -Keep 1, only the newest build of the server stays' (
        @(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | ForEach-Object { $_.Name }) -join ',' -eq $r4.Key)
    Fresh $v2
    $r4m = Run -Server main
    Yes '4 the main server''s build of the same commit has a key of its own, built against main''s plugins' (
        $r4m.Code -eq 0 -and $r4m.Key -ne $r4.Key -and $r4m.Calls.Count -eq 3 -and $r4m.Calls[0] -like 'main *' -and
        (Test-Path -LiteralPath (Join-Path (Join-Path $cache 'main') $r4m.Key)) -and (Test-Path -LiteralPath (Join-Path (Join-Path $cache 'dev') $r4.Key)))

    # ---- 12. the measurement is the build now -------------------------------
    Fresh $v2
    $r12 = Run -WithoutLast
    Yes '12 -WithoutLast is not a switch any more, and stops before any tool runs' ($r12.Code -ne 0 -and $r12.Text -match 'WithoutLast' -and $r12.Calls.Count -eq 0)

    # ---- 5. a failing tool, and an uncommitted change -----------------------
    Fresh $v2
    Put 'game/data/source.json' '{"v":3}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'source v3') | Out-Null
    $env:TS5191_FAIL = 'Rebuild-ContentTables'
    $r5 = Run
    $env:TS5191_FAIL = ''
    Yes '5 a tool that fails stops the run' ($r5.Code -ne 0 -and $r5.Text -match 'STOP\. Rebuild-ContentTables\.ps1 ended with exit 3' -and -not $r5.Key)
    Yes '5   and nothing is kept for its key, finished or not' (
        @(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | ForEach-Object { $_.Name }) -join ',' -eq $r4.Key)
    Fresh $v2
    Put 'game/data/source.json' '{"v":"not committed"}'
    $r5b = Run
    Yes '5 a checkout with an uncommitted change is refused before any tool runs' ($r5b.Code -ne 0 -and $r5b.Text -match 'uncommitted' -and $r5b.Calls.Count -eq 0)
    # A runner that throws (Run-OnBox.ps1 refusing its artifact, #6351)
    # ended the build 1 with no STOP line, so the agent's status had no reason.
    Fresh $v2
    Put 'game/data/source.json' '{"v":4}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'source v4') | Out-Null
    $env:TS5191_THROW = 'Add-ContentRecords'
    $r5c = Run
    $env:TS5191_THROW = ''
    Yes '5 a runner that throws stops the run on a STOP line naming what it threw' (
        $r5c.Code -eq 1 -and @($r5c.Lines | Where-Object { $_ -match '^STOP\. the stand-in threw before it reached the box for scripts/mods/Add-ContentRecords\.py .*Nothing was kept\.$' }).Count -eq 1 -and -not $r5c.Key)
    # A step that ends other than 0 after saying why (Run-OnBox.ps1 says the
    # tool's last STOP line, or its last line, #6351) stops the build on a
    # STOP line that carries that reason, so the agent's status has it.
    Fresh $v2
    Put 'game/data/source.json' '{"v":5}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'source v5') | Out-Null
    $env:TS5191_FAIL = 'Add-ContentRecords'
    $env:TS5191_SAYS = "FileNotFoundError: [Errno 2] No such file or directory: 'recipes.json'."
    $r5d = Run
    $env:TS5191_FAIL = ''
    $env:TS5191_SAYS = ''
    $last5d = @($r5d.Lines | Where-Object { $_ -match '^STOP\. ' }) | Select-Object -Last 1
    Yes '5 a step that says why it stopped stops the build on a last STOP line carrying that reason' (
        $r5d.Code -eq 1 -and -not $r5d.Key -and
        $last5d -ceq "STOP. Add-ContentRecords.py ended with exit 3: FileNotFoundError: [Errno 2] No such file or directory: 'recipes.json'. The chain did not run and nothing was kept.")
    Yes '5   and what the step said is still shown, in its order' (
        @($r5d.Lines | Where-Object { $_ -ceq 'a line before' }).Count -eq 1 -and @($r5d.Lines | Where-Object { $_ -ceq 'the tool exited 3' }).Count -eq 1)

    # ---- 8. a revision that adds plugins ------------------------------------
    Fresh $v2
    Put 'records/collection.json' '{"collection":"abc","revision":4,"plugins":[{"name":"A.esm","master":true},{"name":"New.esp","master":false,"after":["B.esp"]},{"name":"B.esp","master":false},{"name":"M.esp","master":true},{"name":"Off.esp","master":false,"enabled":false}]}'
    Put-Layout 4 @('A.esm', 'New.esp', 'B.esp', 'M.esp')
    $env:TS5191_MOVED = 'the moved catalogue'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'revision 4') | Out-Null
    $rev4 = (TGit @('rev-parse', 'HEAD')) -join ''
    $r8 = Run
    if ($r8.Code -ne 0) { Write-Host $r8.Text }
    Yes '8 a revision that adds plugins moves the order, and the catalogue runs in it between the plugin''s tool and the chain' (
        $r8.Code -eq 0 -and $r8.Calls.Count -eq 3 -and $r8.Calls[0] -like 'dev scripts/mods/Add-ContentRecords.py *' -and
        $r8.Calls[1] -eq 'dev scripts/dev/Build-NpcPopulation.py --settings {settings}' -and
        $r8.Calls[2] -like 'dev scripts/mods/Rebuild-ContentTables.ps1 *')
    Yes '8   and says what it adds' ($r8.Text -match 'revision 4, 11 plugins, moved from the 9 records\\load-order\.json records, adding M\.esp, New\.esp')
    $k8 = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $cache 'dev') $r8.Key) 'build.json')) | ConvertFrom-Json
    Yes '8   and keeps what the catalogue wrote' (
        [IO.File]::ReadAllText((Join-Path $out 'game/data/npc-population.json')) -eq 'the moved catalogue' -and
        $k8.collection.revision -eq 4 -and $k8.collection.moved -eq $true)

    # The rule itself, on the records alone.
    Fresh $rev4
    . (Join-Path $co 'scripts/mods/ContentPaths.ps1')
    $o8 = Get-ThornswoodContentOrder -Repo $co
    Yes ('8 a new master goes on the end of the masters and a new plugin on the end, Thornswood-Last.esp last: ' + ($o8.Names -join ', ')) (
        ($o8.Names -join ',') -eq 'Skyrim.esm,Update.esm,Dawnguard.esm,HearthFires.esm,Dragonborn.esm,A.esm,M.esp,B.esp,Thornswood-Content.esp,New.esp,Thornswood-Last.esp')
    Yes '8 a plugin the record switches off is not added' ($o8.Names -notcontains 'Off.esp')
    Put 'records/collection-plugins.json' ('{"version":1,"collection":"abc","revision":4,"plugins":[' + ((@('A.esm', 'B.esp', 'M.esp') | ForEach-Object { '{"name":"' + $_ + '","size":12,"sha256":"' + ('0' * 64) + '"}' }) -join ',') + ']}')
    Yes '8 a plugin the record names before its revision is published is not added' ((Get-ThornswoodContentOrder -Repo $co).Names -notcontains 'New.esp')
    Fresh $rev4
    Put 'records/collection-dropped.json' '{"collection":"abc","revision":3,"dropped":[{"name":"B.esp"}]}'
    Yes '8 collection-dropped.json for another revision takes nothing out' ((Get-ThornswoodContentOrder -Repo $co).Names -contains 'B.esp')
    Put 'records/collection-dropped.json' '{"collection":"abc","revision":4,"dropped":[{"name":"B.esp"}]}'
    $d8 = Get-ThornswoodContentOrder -Repo $co
    Yes '8 collection-dropped.json for this revision takes its plugin out' ($d8.Names -notcontains 'B.esp' -and ($d8.Dropped -join ',') -eq 'B.esp')
    Fresh $rev4

    # ---- 10. the stations, when the order moves ----------------------------
    $before = @(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | ForEach-Object { $_.Name } | Sort-Object) -join ','
    $r10 = Run -Stations
    if ($r10.Code -ne 0) { Write-Host $r10.Text }
    Yes '10 -Stations measures the stations first, then builds the plugin and runs the chain' (
        $r10.Code -eq 0 -and $r10.Calls.Count -ge 3 -and $r10.Calls[0] -eq 'dev scripts/dev/Build-StationSites.py --data {data}' -and
        $r10.Calls[1] -like 'dev scripts/mods/Add-ContentRecords.py *' -and $r10.Calls[-1] -like 'dev scripts/mods/Rebuild-ContentTables.ps1 *')
    Yes '10   over the tables of the newest build kept, and says which' (
        [IO.File]::ReadAllText((Join-Path $out 'game/data/station-sites.json')) -eq ('sites over table of plugin for dev from {"v":2}') -and
        ($r10.Lines -contains "MEASURED $($r8.Key)"))
    Yes '10   the plugin it hands back is built from the new sites' (
        [IO.File]::ReadAllText((Join-Path $out 'game/content/Thornswood-Content.esp')) -eq 'plugin for dev from {"v":2} with sites over table of plugin for dev from {"v":2}')
    Yes '10   and nothing is kept: the builds of the server are the ones before it' (
        (@(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | ForEach-Object { $_.Name } | Sort-Object) -join ',') -eq $before -and
        -not ($r10.Lines | Where-Object { $_ -match '^(BUILT|REUSED) ' }))
    Fresh $rev4
    Remove-Item -LiteralPath (Join-Path $cache 'main') -Recurse -Force
    $r10b = Run -Server main -Stations
    Yes '10 with no build of the server kept, -Stations stops before any tool runs' ($r10b.Code -ne 0 -and $r10b.Text -match 'no whole build of the main server is kept here' -and $r10b.Calls.Count -eq 0)
    Fresh $rev4

    # ---- 11. the order is load-order.json's, not a catalogue's --------------
    Fresh $rev4
    $other = '{"loadOrder":[' + ((@('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm', 'A.esm', 'B.esp', 'M.esp', 'New.esp', 'Thornswood-Content.esp', 'Thornswood-Last.esp') | ForEach-Object { '{"name":"' + $_ + '","sha256":"0"}' }) -join ',') + ']}'
    Put 'game/data/npc-population.json' $other
    $o11 = Get-ThornswoodContentOrder -Repo $co
    Yes '11 a catalogue in the checkout with another order moves nothing: the order is records\load-order.json''s, moved to the record' (
        ($o11.Names -join ',') -eq ($o8.Names -join ',') -and ($o11.Recorded -join ',') -eq 'Skyrim.esm,Update.esm,Dawnguard.esm,HearthFires.esm,Dragonborn.esm,A.esm,B.esp,Thornswood-Content.esp,Thornswood-Last.esp')
    Fresh $rev4

    # ---- 13. the files as git holds them, not as the checkout wrote them ----
    # The box's checkout has core.autocrlf true: a file whose eol=lf rule
    # came after its blob last changed stays CRLF there, and git calls it
    # clean (29e6a4c's CSVs, 16 Nov 2026). The build takes git's bytes.
    Fresh $rev4
    Put 'scripts/mods/content-tables.json' '{"steps":[{"tool":"scripts/dev/Build-X.js","reads":[],"writes":["game/data/x.json","game/gamemode-tables/X.json","docs/systems/lists","docs/SPOTS.csv"]}],"notInChain":[]}'
    Put 'docs/SPOTS.csv' "a,b`nc,d`n"
    TGit @('add', '--all') | Out-Null
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-m', 'spots') | Out-Null
    # The box's checkout writes it, then the rule comes in a commit that
    # leaves its blob alone.
    TGit @('config', 'core.autocrlf', 'true') | Out-Null
    Remove-Item -LiteralPath (Join-Path $co 'docs/SPOTS.csv')
    TGit @('checkout', '--', 'docs/SPOTS.csv') | Out-Null
    Put '.gitattributes' "*.csv text eol=lf`n"
    TGit @('add', '.gitattributes') | Out-Null
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-m', 'the rule') | Out-Null
    $clean = ([IO.File]::ReadAllText((Join-Path $co 'docs/SPOTS.csv')) -eq "a,b`r`nc,d`r`n") -and -not @(TGit @('status', '--porcelain')).Count
    $r13 = Run
    TGit @('config', 'core.autocrlf', 'false') | Out-Null
    if ($r13.Code -ne 0) { Write-Host $r13.Text }
    $k13 = Join-Path (Join-Path (Join-Path $cache 'dev') $r13.Key) 'files/docs/SPOTS.csv'
    Yes '13 a file git holds LF whose checkout copy is CRLF, which git calls clean, is built' ($clean -and $r13.Code -eq 0 -and $r13.Key)
    Yes '13   and the build keeps it LF, as git holds it, and hands it back LF' (
        (Test-Path -LiteralPath $k13) -and [IO.File]::ReadAllText($k13) -eq "a,b`nc,d`n" -and
        [IO.File]::ReadAllText((Join-Path $out 'docs/SPOTS.csv')) -eq "a,b`nc,d`n")
    Fresh $rev4

    # ---- 14. a merge the queue holds (#6879) ---------------------------------
    # The queued commit is on a gh-readonly-queue/main/ branch of a stand-in
    # GitHub; the gate's checkout stays at main.
    $origin = Join-Path $root 'origin.git'
    $null = & git init -q --bare $origin 2>&1
    TGit @('remote', 'add', 'origin', $origin) | Out-Null
    $main14 = (TGit @('rev-parse', 'HEAD')) -join ''
    Put 'game/data/source.json' '{"v":9}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'a queued change') | Out-Null
    $queued = (TGit @('rev-parse', 'HEAD')) -join ''
    TGit @('push', '-q', 'origin', ('HEAD:refs/heads/gh-readonly-queue/main/pr-7-' + $main14)) | Out-Null
    Put 'game/data/source.json' '{"v":8}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'never queued') | Out-Null
    $unqueued = (TGit @('rev-parse', 'HEAD')) -join ''
    Fresh $main14
    $r14 = Run -Queued $queued
    if ($r14.Code -ne 0) { Write-Host $r14.Text }
    $k14 = Join-Path (Join-Path (Join-Path $cache 'queue-dev') $r14.Key) 'build.json'
    Yes '14 a queued merge is built from its own commit and says so' ($r14.Code -eq 0 -and $r14.Key -and ($r14.Lines -contains "FROM $queued"))
    Yes '14   every tool runs as the limited account, from the queued merge''s own checkout' (
        $r14.Calls.Count -eq 3 -and -not @($r14.Calls | Where-Object { $_ -notlike 'limited dev *' }).Count -and
        $script:froms.Count -eq 3 -and -not @($script:froms | Where-Object { $_ -notlike (Join-Path $co 'worktrees') + '*' }).Count)
    Yes '14   it is kept apart from main''s builds, with the queued merge''s own plugin' (
        (Test-Path -LiteralPath $k14) -and -not (Test-Path -LiteralPath (Join-Path (Join-Path $cache 'dev') $r14.Key)) -and
        [IO.File]::ReadAllText((Join-Path $out 'game/content/Thornswood-Content.esp')) -eq 'plugin for dev from {"v":9}')
    $rec14 = [IO.File]::ReadAllText($k14) | ConvertFrom-Json
    Yes '14   its build.json says it was a queued merge, built limited' ($rec14.queued -eq $true -and $rec14.limited -eq $true -and $rec14.commit -eq $queued)
    Yes '14   the gate''s checkout is left at main' (((TGit @('rev-parse', 'HEAD')) -join '') -eq $main14 -and [IO.File]::ReadAllText((Join-Path $co 'game/data/source.json')) -ne '{"v":9}')
    Fresh $main14
    $r14b = Run -Queued $unqueued
    Yes '14 a commit that heads no branch of the queue is refused before any tool runs' ($r14b.Code -ne 0 -and $r14b.Text -match 'head of no branch of the merge queue' -and $r14b.Calls.Count -eq 0)
    Fresh $main14
    $r14c = Run -Queued $queued -Stations
    Yes '14 -Queued with -Stations is refused before any tool runs' ($r14c.Code -ne 0 -and $r14c.Text -match 'do not go together' -and $r14c.Calls.Count -eq 0)
    Fresh $main14
    $r14d = Run -Limited
    if ($r14d.Code -ne 0) { Write-Host $r14d.Text }
    Yes '14 -Limited builds main as the limited account, kept apart, and holds it to the administrator''s build of the key' (
        $r14d.Code -eq 0 -and -not @($r14d.Calls | Where-Object { $_ -notlike 'limited dev *' }).Count -and
        (Test-Path -LiteralPath (Join-Path (Join-Path $cache 'limited-dev') $r14d.Key)) -and
        ($r14d.Text -match "(MATCHES|DIFFERS from|no administrator's build of)"))
    Fresh $main14
    $r14e = Run
    Fresh $main14
    $r14f = Run -Limited
    Yes '14   with the administrator''s build kept, the same files MATCH it' ($r14e.Code -eq 0 -and $r14f.Code -eq 0 -and $r14f.Key -eq $r14e.Key -and $r14f.Text -match 'MATCHES the administrator''s build')
    Fresh $rev4

    # ---- 17. the queue's build of the same inputs (#7624) --------------------
    # A queued merge is built, then lands: the release's build of main has the
    # same key, so it takes the finished build and runs no tool.
    function Queue17([string]$Source) {
        Fresh $main14
        Put 'game/data/source.json' $Source
        TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', ('queued ' + $Source)) | Out-Null
        $sha = (TGit @('rev-parse', 'HEAD')) -join ''
        TGit @('push', '-q', '-f', 'origin', ('HEAD:refs/heads/gh-readonly-queue/main/pr-17-' + $main14)) | Out-Null
        return $sha
    }
    function Kept17([string]$Home17, [string]$Key) { return (Join-Path (Join-Path $cache $Home17) $Key) }
    $q17 = Queue17 '{"v":17}'
    Fresh $main14
    $b17 = Run -Queued $q17
    # What lands may be another commit of the same inputs: the queue made the
    # group again, or a merge that changes no input came after it.
    Fresh $q17
    Put 'tests/test-x.js' '// landed'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'landed') | Out-Null
    $land17 = (TGit @('rev-parse', 'HEAD')) -join ''
    # Same name and length, different bytes. A failed fetch cannot promote
    # the queued build or publish a REUSED line for this merge.
    $plugin4 = Join-Path $root 'store/abc-4/New.esp'
    $source4 = Join-Path $root 'layout-4/plugins/New.esp'
    [IO.File]::WriteAllText($plugin4, '3-New.esp')
    [IO.File]::WriteAllText($source4, '5-New.esp')
    $bad17 = Run
    Yes '17 a wrong hash in the store and the fetch stops before promoting the queue build' (
        $bad17.Code -ne 0 -and $bad17.Text -match 'New\.esp .*sha256' -and -not $bad17.Key -and
        $bad17.Calls.Count -eq 0 -and -not (Test-Path -LiteralPath (Kept17 'dev' $b17.Key)) -and
        [IO.File]::ReadAllText($plugin4) -eq '3-New.esp')
    [IO.File]::WriteAllText($source4, '4-New.esp')
    $r17 = Run
    if ($r17.Code -ne 0) { Write-Host $r17.Text }
    Yes '17 the release restores the recorded bytes before reusing a queued build' ((Sha $plugin4) -eq (Sha $source4))
    Yes '17 a release whose inputs the queue built already runs no tool, and is REUSED under the same key' (
        $b17.Code -eq 0 -and $b17.Calls.Count -eq 3 -and $r17.Code -eq 0 -and $r17.Key -eq $b17.Key -and $r17.Calls.Count -eq 0 -and ($r17.Lines -contains "REUSED $($b17.Key)"))
    Yes '17   it names main''s commit, which a checkout of main holds, and says which queued merge built it' (
        ($r17.Lines -contains "FROM $land17") -and $r17.Text -match "the merge queue's build of $q17")
    $at17 = Join-Path (Kept17 'dev' $b17.Key) 'build.json'
    $rec17 = if (Test-Path -LiteralPath $at17) { [IO.File]::ReadAllText($at17) | ConvertFrom-Json } else { $null }
    $was17 = [IO.File]::ReadAllText((Join-Path (Kept17 'queue-dev' $b17.Key) 'build.json')) | ConvertFrom-Json
    Yes '17   and so does the record kept for main: built for the queue, limited, when, and from which commit' (
        $rec17 -and $rec17.commit -eq $land17 -and $rec17.queuedCommit -eq $q17 -and $rec17.queued -eq $true -and $rec17.limited -eq $true -and $rec17.built -eq $was17.built)
    Yes '17   every file is the queue''s, at its sha256, kept for main and handed back' (
        $rec17 -and (($rec17.files | ConvertTo-Json -Compress) -ceq ($was17.files | ConvertTo-Json -Compress)) -and
        -not @($rec17.files.PSObject.Properties | Where-Object { (Sha (Join-Path (Kept17 'dev' $b17.Key) ('files/' + $_.Name))) -ne $_.Value -or (Sha (Join-Path $out $_.Name)) -ne $_.Value }).Count)
    Yes '17   the queue''s own build stays as it was' ($was17.commit -eq $q17 -and -not $was17.PSObject.Properties['queuedCommit'])
    Remove-Item -LiteralPath (Kept17 'queue-dev' $b17.Key) -Recurse -Force
    Fresh $land17
    $r17b = Run
    Yes '17   and once taken it is main''s: the queue''s can go' ($r17b.Code -eq 0 -and $r17b.Key -eq $b17.Key -and $r17b.Calls.Count -eq 0)
    Fresh $land17
    $r17c = Run -Limited
    Yes '17 -Limited is never held to a build the limited account made itself' ($r17c.Code -eq 0 -and $r17c.Text -match 'no administrator''s build of' -and $r17c.Text -notmatch 'MATCHES|DIFFERS')

    # Another key: the release builds its own.
    $q17d = Queue17 '{"v":18}'
    Fresh $main14
    $b17d = Run -Queued $q17d
    Fresh $q17d
    Put 'game/data/source.json' '{"v":19}'
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'another input') | Out-Null
    $r17d = Run
    Yes '17 a release of other inputs builds its own' ($r17d.Code -eq 0 -and $r17d.Key -ne $b17d.Key -and $r17d.Calls.Count -eq 3 -and ($r17d.Lines -contains "BUILT $($r17d.Key)") -and
        [IO.File]::ReadAllText((Join-Path $out 'game/content/Thornswood-Content.esp')) -eq 'plugin for dev from {"v":19}')
    # Off by one file, short of one, not finished, naming no files, or
    # recorded for another key: never taken.
    $dir17 = Kept17 'queue-dev' $b17d.Key
    $good17 = Join-Path $root 'good17'
    Copy-Item -LiteralPath $dir17 -Destination $good17 -Recurse
    foreach ($case in @(
            @('a file that is not its sha256', { [IO.File]::WriteAllText((Join-Path $dir17 'files/game/data/x.json'), 'tampered') }),
            @('a file missing', { Remove-Item -LiteralPath (Join-Path $dir17 'files/game/data/x.json') }),
            @('no build.json, as a build that stopped part way', { Remove-Item -LiteralPath (Join-Path $dir17 'build.json') }),
            @('only its .part folder', { Move-Item -LiteralPath $dir17 -Destination ($dir17 + '.part') }),
            @('a build.json naming no files', { $p = Join-Path $dir17 'build.json'; $j = [IO.File]::ReadAllText($p) | ConvertFrom-Json; $j.files = [pscustomobject]@{}; [IO.File]::WriteAllText($p, ($j | ConvertTo-Json -Depth 4)) }),
            @('a build.json for another key', { $p = Join-Path $dir17 'build.json'; [IO.File]::WriteAllText($p, [IO.File]::ReadAllText($p).Replace($b17d.Key, ('e' * 64))) }))) {
        foreach ($d in @($dir17, ($dir17 + '.part'), (Kept17 'dev' $b17d.Key))) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
        Copy-Item -LiteralPath $good17 -Destination $dir17 -Recurse
        & $case[1]
        Fresh $q17d
        $r = Run
        Yes "17 a queued build with $($case[0]) is not taken: the release builds its own" ($r.Code -eq 0 -and $r.Key -eq $b17d.Key -and $r.Calls.Count -eq 3 -and ($r.Lines -contains "BUILT $($b17d.Key)"))
    }
    if (Test-Path -LiteralPath $dir17) { Remove-Item -LiteralPath $dir17 -Recurse -Force }
    Copy-Item -LiteralPath $good17 -Destination $dir17 -Recurse
    # A kept build of main's own that is not whole is replaced by the queue's.
    [IO.File]::WriteAllText((Join-Path (Kept17 'dev' $b17d.Key) 'files/game/data/x.json'), 'tampered')
    Fresh $q17d
    $r17e = Run -Keep 1
    Yes '17 a build kept for main that is not whole gives way to the queue''s whole one' ($r17e.Code -eq 0 -and $r17e.Calls.Count -eq 0 -and ($r17e.Lines -contains "REUSED $($b17d.Key)") -and
        [IO.File]::ReadAllText((Join-Path (Kept17 'dev' $b17d.Key) 'files/game/data/x.json')) -eq 'table of plugin for dev from {"v":18}')
    Yes '17   and only the newest -Keep builds stay then too' ((@(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | ForEach-Object { $_.Name }) -join ',') -eq $b17d.Key)
    # Dev only: the main server's build is made as it always was.
    Fresh $main14
    $b17m = Run -Server main -Queued $q17d
    Fresh $q17d
    $r17m = Run -Server main
    Yes '17 the main server''s build is never the queue''s' ($b17m.Code -eq 0 -and $r17m.Code -eq 0 -and $r17m.Key -eq $b17m.Key -and $r17m.Calls.Count -eq 3)
    Fresh $rev4

    # ---- 16. a branch's station builder (#7190) ------------------------------
    # The branch changes a source, and holds X.json as a source the chain also
    # writes. main's newest whole build is laid under it.
    Fresh $main14
    $builds16 = { @(Get-ChildItem -LiteralPath $cache -Recurse -Directory -Depth 1 | ForEach-Object { $_.FullName } | Sort-Object) -join ',' }
    $newest16 = @(Get-ChildItem -LiteralPath (Join-Path $cache 'dev') -Directory | Sort-Object LastWriteTimeUtc -Descending)[0]
    $x16 = [IO.File]::ReadAllText((Join-Path $newest16.FullName 'files/game/data/x.json'))
    Put 'game/data/source.json' '{"v":"branch"}'
    Put 'game/gamemode-tables/X.json' 'the branch''s own'
    $tables16 = [IO.File]::ReadAllText((Join-Path $co 'scripts/mods/content-tables.json'))
    Put 'scripts/mods/content-tables.json' ($tables16.TrimEnd().TrimEnd('}') + ',"committed":{"game/gamemode-tables/X.json":"a source"}}')
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'a branch''s station builder') | Out-Null
    $branch = (TGit @('rev-parse', 'HEAD')) -join ''
    TGit @('push', '-q', 'origin', 'HEAD:refs/heads/claude/new-station+kind') | Out-Null
    TGit @('push', '-q', 'origin', ($unqueued + ':refs/pull/9/head')) | Out-Null
    Fresh $main14
    $before16 = & $builds16
    $r16 = Run -Stations -Branch $branch
    if ($r16.Code -ne 0) { Write-Host $r16.Text }
    Yes '16 a branch''s station builder measures before it merges: its plugin, the catalogue in its order, the chain through the Last plugin, then its sites' (
        $r16.Code -eq 0 -and ($r16.Calls -join '|') -eq (@('limited dev scripts/mods/Add-ContentRecords.py --masters {data} --plugins {plugins}',
                'limited dev scripts/dev/Build-NpcPopulation.py --settings {settings}',
                'limited dev scripts/mods/Rebuild-ContentTables.ps1 -Data {data} -PluginsTxt {plugins} -Through scripts/mods/Build-LastPlugin.py', 'limited dev scripts/dev/Build-StationSites.py --data {data}') -join '|'))
    $tree16 = Join-Path $co ('worktrees/branch-' + $branch.Substring(0, 12))
    Yes '16   every tool runs from the branch''s own checkout, as the limited account' (
        $script:froms.Count -eq 4 -and -not @($script:froms | Where-Object { $_.Replace('\', '/') -ne $tree16.Replace('\', '/') }).Count)
    Yes '16   over the tables of main''s newest build, and it says which build and which commit' (
        [IO.File]::ReadAllText((Join-Path $out 'game/data/station-sites.json')) -eq ('sites over ' + $x16) -and
        ($r16.Lines -contains "MEASURED $($newest16.Name)") -and ($r16.Lines -contains "FROM $branch"))
    Yes '16   with the branch''s own plugin, not the build''s' ([IO.File]::ReadAllText((Join-Path $tree16 'game/content/Thornswood-Content.esp')) -like '*{"v":"branch"}*')
    Yes '16   a source the chain also writes stays the branch''s' ([IO.File]::ReadAllText((Join-Path $tree16 'game/gamemode-tables/X.json')) -eq 'the branch''s own')
    Yes '16   the table alone comes back, and no build is kept or changed' (
        @(Get-ChildItem -LiteralPath $out -Recurse -File).Count -eq 1 -and (& $builds16) -eq $before16 -and
        -not @($r16.Lines | Where-Object { $_ -match '^(BUILT|REUSED) ' }).Count)
    Yes '16   the gate''s checkout is left at main' (((TGit @('rev-parse', 'HEAD')) -join '') -eq $main14 -and -not (TGit @('status', '--porcelain', '--untracked-files=no')))
    $env:TS5191_FAIL = 'Build-StationSites'; $env:TS5191_SAYS = 'no bench has a clear spot.'
    Fresh $main14
    $r16b = Run -Stations -Branch $branch
    $env:TS5191_FAIL = ''; $env:TS5191_SAYS = ''
    Yes '16 a branch''s builder that stops says why, and hands nothing back' ($r16b.Code -eq 1 -and $r16b.Text -match 'STOP\. Build-StationSites\.py ended with exit 3: no bench has a clear spot\.' -and
        -not (Test-Path -LiteralPath (Join-Path $out 'game/data/station-sites.json')))
    Fresh $main14
    $r16c = Run -Stations -Branch $unqueued
    Yes '16 a commit that heads no branch, a pull request''s from a fork included, is refused before any tool runs' (
        $r16c.Code -ne 0 -and $r16c.Text -match 'head of no branch of this repository' -and $r16c.Calls.Count -eq 0)
    Fresh $main14
    $r16d = Run -Branch $branch
    $r16e = Run -Stations -Branch $branch -Queued $queued
    Yes '16 -Branch without -Stations, or with -Queued, is refused before any tool runs' (
        $r16d.Code -ne 0 -and $r16d.Text -match 'goes with -Stations' -and $r16d.Calls.Count -eq 0 -and $r16e.Code -ne 0 -and $r16e.Calls.Count -eq 0)
    Fresh $rev4

    # ---- 15. a hotfix (#9810) -------------------------------------------------
    # main moves on twice after the live build: a change to the source, and a
    # fix beside it. The hotfix is the live build plus the fix alone.
    . (Join-Path $Repo 'scripts/release/HotfixCommit.ps1')
    TGit @('config', 'uploadpack.allowAnySHA1InWant', 'true') | Out-Null
    $null = & git -C $origin config uploadpack.allowAnySHA1InWant true 2>&1
    function Commit15([string]$Title) { TGit @('add', '--all') | Out-Null; TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-m', $Title) | Out-Null; return (TGit @('rev-parse', 'HEAD')) -join '' }
    Put '.github/workflows/x.yml' 'live'
    Put 'game/data/other.json' '{"o":1}'
    $live15 = Commit15 'the live build'
    Put '.github/workflows/x.yml' 'newer'
    Put 'game/data/source.json' '{"v":15}'
    $null = Commit15 'not for Main yet (#1)'
    Put 'game/data/other.json' '{"o":2}'
    $fix15 = Commit15 'the fix (#2)'
    TGit @('push', '-q', '-f', 'origin', 'HEAD:refs/heads/main') | Out-Null
    $hot = New-HotfixCommit -Live $live15 -Main $fix15 -Fix $fix15 -RepoDir $co
    TGit @('push', '-q', 'origin', ($hot + ':refs/tags/build-1.3.9')) | Out-Null
    # The same words over one file more.
    $index = Join-Path $root 'index15'
    $env:GIT_INDEX_FILE = $index
    TGit @('read-tree', $hot) | Out-Null
    $blob = (TGit @('hash-object', '-w', 'layout.json')) -join ''
    TGit @('update-index', '--add', '--cacheinfo', "100644,$blob,scripts/dev/Extra.js") | Out-Null
    $tree15 = (TGit @('write-tree')) -join ''
    $env:GIT_INDEX_FILE = $null
    $words = Join-Path $root 'words15'
    [IO.File]::WriteAllText($words, ((TGit @('log', '-1', '--format=%B', $hot)) -join "`n"))
    $more15 = (TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit-tree', $tree15, '-p', ($hot + '^'), '-F', $words)) -join ''
    TGit @('push', '-q', 'origin', ($more15 + ':refs/tags/build-1.3.10')) | Out-Null
    # The gate's own checkout: main alone, one commit deep.
    $was15 = $co
    $co = Join-Path $root 'gate15'
    $null = & git clone --quiet --depth 1 --no-tags --branch main ('file://' + $origin.Replace('\', '/')) $co 2>&1
    $build = Join-Path $co 'scripts/mods/Build-ContentOnBox.ps1'
    $r15 = Run -Hotfix $hot
    if ($r15.Code -ne 0) { Write-Host $r15.Text }
    Yes '15 a hotfix is built from its own commit and says so' ($r15.Code -eq 0 -and $r15.Key -and ($r15.Lines -contains "FROM $hot"))
    Yes '15   every tool runs as main''s do, from the hotfix''s own checkout' (
        $r15.Calls.Count -eq 3 -and -not @($r15.Calls | Where-Object { $_ -notlike 'dev *' }).Count -and
        $script:froms.Count -eq 3 -and -not @($script:froms | Where-Object { $_ -notlike (Join-Path $co 'worktrees') + '*' }).Count)
    $k15 = Join-Path (Join-Path $cache 'hotfix-dev') $r15.Key
    Yes '15   it has the live build''s source with the fix, not main''s, and is kept apart from main''s builds' (
        (Test-Path -LiteralPath (Join-Path $k15 'build.json')) -and -not (Test-Path -LiteralPath (Join-Path (Join-Path $cache 'dev') $r15.Key)) -and
        [IO.File]::ReadAllText((Join-Path $out 'game/content/Thornswood-Content.esp')) -notmatch '"v":15' -and
        (([IO.File]::ReadAllText((Join-Path $k15 'build.json')) | ConvertFrom-Json).hotfix -eq $true))
    Yes "15   the gate's checkout stays at main" (((TGit @('rev-parse', 'HEAD')) -join '') -eq $fix15)
    # The gate's next run: main one commit deep again, the build kept.
    TGit @('fetch', '-q', '--depth', '1', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main') | Out-Null
    $r15e = Run -Hotfix $hot
    Yes '15   and asked for again, over the same clone, it is held again and REUSED' ($r15e.Code -eq 0 -and $r15e.Key -eq $r15.Key -and $r15e.Text -match 'held to main''s own commits' -and $r15e.Calls.Count -eq 0)
    $r15b = Run -Hotfix $more15
    Yes '15 a hotfix with one more file in it is refused before any tool runs' ($r15b.Code -ne 0 -and $r15b.Text -match 'holds other files than' -and $r15b.Calls.Count -eq 0)
    $r15c = Run -Hotfix $live15
    Yes '15 a commit that says it is no hotfix is refused before any tool runs' ($r15c.Code -ne 0 -and $r15c.Text -match 'it does not say it is a hotfix' -and $r15c.Calls.Count -eq 0)
    $r15d = Run -Hotfix $hot -Queued $queued
    Yes '15 -Hotfix with -Queued is refused before any tool runs' ($r15d.Code -ne 0 -and $r15d.Text -match 'goes with none of' -and $r15d.Calls.Count -eq 0)
    $co = $was15
    $build = Join-Path $co 'scripts/mods/Build-ContentOnBox.ps1'
    Fresh $rev4

    # ---- 9. records of two revisions ---------------------------------------
    Put 'records/collection-plugins.json' ('{"version":1,"collection":"abc","revision":5,"plugins":[{"name":"A.esm","size":12,"sha256":"' + ('0' * 64) + '"}]}')
    TGit @('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-q', '-am', 'half a revision') | Out-Null
    $r9 = Run
    Yes '9 records of two revisions stop the build before any tool runs' ($r9.Code -ne 0 -and $r9.Text -match 'they move together' -and $r9.Calls.Count -eq 0 -and -not $r9.Key)
} finally {
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
