<#
  test-9629-runner-tables.ps1

      pwsh -NoProfile -File .\tests\test-9629-runner-tables.ps1

  Issue #9629: a pull request that changes a source of the content chain is
  tested over the newest content build, which is of main's inputs. The steps
  of the chain that read nothing of the game are built on the runner from
  the pull request's own files instead (Rebuild-RunnerTables.ps1), so its
  new code is not held to main's tables. It checks:
    1. on this checkout's chain, Get-ThornswoodRunnerSteps names only steps
       with no Data folder and no load order, Build-MerchantTables.js among
       them (PR 8914's commission rows), in the chain's order, and leaves out
       each such step whose files a step of the game reads;
    2. on a chain of its own, a step is left out when a game step reads one
       of its files, or the folder it writes into, and kept when none does;
    3. on a repository of its own, with a build of other inputs laid, the
       script runs each kept step, never a left-out one, writes the table
       from this checkout's source, says which files changed, and records
       them in temp/content-laid.json under "rebuilt"; run again, it says
       they are the same as the build's;
    4. with a build of this checkout's own inputs laid, it rebuilds nothing
       and says SAME KEY;
    5. a step that fails stops it with the step's words and exit 1, and with
       no build laid it stops and says how to lay one;
    6. when this checkout changed a source of a game step since the build's
       commit, a runner step that reads that game step's table is left as
       the build's (LEFT, naming the table, the game step and the source),
       so is a runner step reading what the left one writes, both are
       recorded under "left", and the steps that read no such table are
       still rebuilt (PR 9606: Build-MerchantTables.js over the box's
       merchant-retrievals.json of the old merchant-roster.json); a build
       commit git does not have stops it; but a step whose table the build
       does not hold runs over the build's copy of what it reads (NEW), a
       step it feeds whose table the build holds stays left, and its table
       still counts as stale (PR 10013: Build-NpcNames.js);
    7. the inputs that leave a harness's tables stale (the gate's pick,
       Get-ThornswoodStaleInputs) hold no source that only rebuilt steps
       read, and hold the source of a game step and of each left step;
    8. on this checkout, a change to a gamemode part no game step names
       leaves no table stale (#9804 changed one, and every scenario harness
       was left out of its merge, #9824), and one to a part a game step names does;
       a change to the load order leaves every table a game step writes
       stale, as the step reads the plugins in it (#9569);
    9. every workflow a pull request starts that lays the build also builds
       these tables, and the load test does it before it copies them to its
       server (PR 10013 added a table, and its load server started without it).

  Writes only under its own folder in TEMP, which it removes. Exit 1 when
  any check fails.
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$script = Join-Path $root 'scripts/release/Rebuild-RunnerTables.ps1'
$pass = 0; $fail = 0
function Check([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
function TGit([string]$Dir, [string[]]$Words) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $Dir -c user.name=t -c user.email=t@t -c commit.gpgsign=false @Words 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
    if ($c -ne 0) { throw ('git ' + ($Words -join ' ') + ' in ' + $Dir + ' ended ' + $c + ': ' + (($o | Where-Object { $_ }) -join ' / ')) }
    return , $o
}
function Run([string]$Repo) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& pwsh -NoProfile -File $script -Repo $Repo 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
    return [pscustomobject]@{ Code = $c; Out = $o; Text = ($o -join "`n") }
}
function Put([string]$Path, [string]$Text) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path)
    [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

. (Join-Path $root 'scripts/mods/ContentPaths.ps1')

# 1. This checkout's chain.
$chain = [IO.File]::ReadAllText((Join-Path $root 'scripts/mods/content-tables.json')) | ConvertFrom-Json -AsHashtable
$kept = Get-ThornswoodRunnerSteps $chain
$tools = @($kept | ForEach-Object { [string]$_['tool'] })
Check "the real chain has runner steps ($($tools -join ', '))" ($kept.Count -gt 0)
Check 'none of them takes a Data folder or a load order' (-not @($kept | Where-Object { $_['data'] -or $_['plugins'] }).Count)
Check 'Build-MerchantTables.js is one of them (the commission rows PR 8914 changed)' ($tools -contains 'scripts/dev/Build-MerchantTables.js')
$all = @(@($chain['steps']) | ForEach-Object { [string]$_['tool'] })
$at = @($tools | ForEach-Object { [array]::IndexOf($all, $_) })
Check "they come in the chain's order" ((($at | Sort-Object) -join ',') -ceq ($at -join ','))
$box = @(@($chain['steps']) | Where-Object { $_['data'] -or $_['plugins'] })
$boxReads = @($box | ForEach-Object { @($_['reads']) + @($_['readsBack']) + @($_['uses']) } | Where-Object { $_ } | ForEach-Object { [string]$_ })
$meets = { param([string]$A, [string]$B) $A -ceq $B -or $A.StartsWith($B + '/') -or $B.StartsWith($A + '/') }
$left = @(@($chain['steps']) | Where-Object { -not ($_['data'] -or $_['plugins']) -and $tools -notcontains [string]$_['tool'] })
$why = @($left | Where-Object { $s = $_; -not @(@($s['writes']) | Where-Object { $w = [string]$_; @($boxReads | Where-Object { & $meets $w $_ }).Count }).Count })
Check "each runner step left out has a file a game step reads ($(@($left | ForEach-Object { [string]$_['tool'] }) -join ', '))" (-not $why.Count)
$kWrites = @($kept | ForEach-Object { @($_['writes']) } | Where-Object { $_ } | ForEach-Object { [string]$_ })
Check 'no game step reads a file a kept step writes' (-not @($kWrites | Where-Object { $w = $_; @($boxReads | Where-Object { & $meets $w $_ }).Count }).Count)

# 2. A chain of its own.
$fx = @{ steps = @(
        @{ tool = 'scripts/mods/Free.js'; writes = @('game/tables/free.json') },
        @{ tool = 'scripts/mods/ReadFile.js'; writes = @('game/tables/read.json') },
        @{ tool = 'scripts/mods/ReadFolder.js'; writes = @('game/folder/x.json') },
        @{ tool = 'scripts/mods/Game.py'; data = $true; reads = @('game/tables/read.json'); uses = @('game/folder') },
        @{ tool = 'scripts/mods/Order.py'; plugins = $true; writes = @('game/o.json') },
        @{ tool = 'scripts/mods/Late.js'; reads = @('game/o.json'); writes = @('game/tables/late.json') }
    ) }
$got = @((Get-ThornswoodRunnerSteps $fx) | ForEach-Object { [string]$_['tool'] })
Check "a fixture chain keeps the free step and the one reading a game step's table, in order ($($got -join ', '))" (($got -join '|') -ceq 'scripts/mods/Free.js|scripts/mods/Late.js')

# 8. This checkout's chain: the parts of the gamemode the game steps name.
$under = { param([string]$P, [string[]]$In) [bool]@($In | Where-Object { $P -ceq $_ -or $P.StartsWith($_ + '/') }).Count }
# #4208. A new parcel must rebuild the real commission rows and prices.
# A hunt edit still has to wait for the population that places its targets.
$merchant = 'scripts/dev/Build-MerchantTables.js'
$parcels = Get-ThornswoodRunnerPlan $chain @('game/data/merchant-commission-activation.json','game/data/merchant-ranked-quests.json')
Check 'fresh parcel hashes and definitions build together on the runner' ($parcels.Run.tool -contains $merchant)
$hunts = Get-ThornswoodRunnerPlan $chain @('game/data/merchant-quest-activation.json')
$populationTool = 'scripts/dev/Build-MerchantPopulationTables.js'
Check 'a changed hunt still needs new population records for its retrieval and scarce sources' ($hunts.Left.Contains($populationTool))
# Include the original manifest split and the content chain change: these
# were both present in the hosted check over the previous release (#4208).
$migration = Get-ThornswoodRunnerPlan $chain @('game/data/merchant-quest-activation.json','game/data/merchant-commission-activation.json','game/data/merchant-ranked-quests.json','scripts/mods/content-tables.json','scripts/dev/Build-MerchantTables.js','scripts/dev/Build-MerchantPopulationTables.js')
Check 'the actual transition rebuilds both prices and orders while leaving only the population proofs to the box' (($migration.Run.tool -contains $merchant) -and $migration.Left.Contains($populationTool))
# #9569: the load order is read by every step that needs the game, through
# the plugins, so a change to it leaves each such step's tables of the old plugins.
$order = Get-ThornswoodRunnerPlan $chain @('records/collection-dropped.json')
$gameSteps = @(@($chain['steps']) | Where-Object { $_['data'] -or $_['plugins'] })
$gameWrites = @($gameSteps | ForEach-Object { @($_['writes']) } | Where-Object { $_ } | ForEach-Object { [string]$_ })
$missed = @($gameWrites | Where-Object { -not $order.Stale.Contains($_) })
Check "a change to the load order leaves every table a game step writes stale ($($gameWrites.Count) tables, missed: $($missed -join ', '))" ($gameWrites.Count -gt 0 -and $missed.Count -eq 0 -and $order.Stale.Contains('game/data/harvests.json'))
Check '  and a change to a page leaves none' ((Get-ThornswoodRunnerPlan $chain @('docs/GAMEMODE.md')).Stale.Count -eq 0)
$here = Get-ThornswoodStaleInputs $root 'scripts/mods/Add-ContentRecords.py' 'HEAD'
Check 'a change to game/gamemode/map-calendar.ts leaves no table of the build stale' (-not (& $under 'game/gamemode/map-calendar.ts' $here))
Check '  and it is no input of the build at all, so the box builds nothing new for it (#11023)' (-not (& $under 'game/gamemode/map-calendar.ts' (Get-ThornswoodContentPaths -Repo $root -Tool 'scripts/mods/Add-ContentRecords.py').Paths))
Check 'a change to game/gamemode/header.ts does, for the recipe table reads it' (& $under 'game/gamemode/header.ts' $here)
$whole = @(@($chain['steps']) | Where-Object { @(@($_['reads']) + @($_['uses'])) -ccontains 'game/gamemode' } | ForEach-Object { [string]$_['tool'] })
Check "no step reads all of game/gamemode, only the parts it names ($($whole -join ', '))" ($whole.Count -eq 0)

# 3 to 5. A repository of its own.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-9629-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
try {
    $repo = Join-Path $tmp 'repo'
    $null = New-Item -ItemType Directory -Force -Path $repo
    $null = TGit $repo @('init', '-q')
    $steps = @(
        [ordered]@{ tool = 'scripts/mods/Rows.js'; reads = @('game/rows-source.json'); writes = @('game/tables/ROWS.json') },
        [ordered]@{ tool = 'scripts/mods/Fed.js'; reads = @('game/rows-source.json'); writes = @('game/tables/FED.json') },
        [ordered]@{ tool = 'scripts/mods/Game.py'; data = $true; reads = @('game/tables/FED.json', 'game/game-source.json'); writes = @('game/tables/GAME.json') },
        [ordered]@{ tool = 'scripts/mods/Late.js'; reads = @('game/tables/GAME.json'); writes = @('game/tables/LATE.json') },
        [ordered]@{ tool = 'scripts/mods/Later.js'; reads = @('game/tables/LATE.json'); writes = @('game/tables/LATER.json') }
    )
    Put (Join-Path $repo 'scripts/mods/content-tables.json') ((@{ steps = $steps } | ConvertTo-Json -Depth 5) + "`n")
    Put (Join-Path $repo 'scripts/mods/Rows.js') @'
const fs = require('fs');
if (process.env.TEST_9629_FAIL) {
  console.error('Rows.js: the source has no rows');
  process.exitCode = 3;
} else {
  const src = JSON.parse(fs.readFileSync('game/rows-source.json', 'utf8'));
  fs.mkdirSync('game/tables', { recursive: true });
  fs.writeFileSync('game/tables/ROWS.json', JSON.stringify(src.rows) + '\n');
}
'@
    Put (Join-Path $repo 'scripts/mods/Fed.js') "require('fs').writeFileSync('ran-fed', 'yes');`n"
    Put (Join-Path $repo 'scripts/mods/Game.py') "raise SystemExit('the game step ran')`n"
    Put (Join-Path $repo 'scripts/mods/Late.js') "require('fs').writeFileSync('ran-late', 'yes');`n"
    Put (Join-Path $repo 'scripts/mods/Later.js') "require('fs').writeFileSync('ran-later', 'yes');`n"
    Put (Join-Path $repo 'game/game-source.json') '{"game":"old"}'
    Put (Join-Path $repo 'game/rows-source.json') '{"rows":["new"]}'
    Put (Join-Path $repo '.gitignore') "temp/`ngame/tables/`nran-fed`nran-late`nran-later`n"
    $null = TGit $repo @('add', '-A')
    $null = TGit $repo @('commit', '-q', '-m', 'fixture')
    $sha = (TGit $repo @('rev-parse', 'HEAD'))[0]
    $rows = Join-Path $repo 'game/tables/ROWS.json'
    $laidAt = Join-Path $repo 'temp/content-laid.json'
    function Lay([string]$Key, [string]$Commit = $sha, [string[]]$Held = @('game/tables/ROWS.json', 'game/tables/LATE.json', 'game/tables/LATER.json')) {
        Put $rows "[`"old`"]`n"
        $files = [ordered]@{}; foreach ($h in $Held) { $files[$h] = 'x' }
        Put $laidAt (([ordered]@{ server = 'dev'; key = $Key; commit = $Commit; from = 'test'; files = $files } | ConvertTo-Json -Depth 5) + "`n")
    }

    Lay ('a' * 64)
    $r = Run $repo
    Check "over a build of other inputs it ends 0 (it ended $($r.Code))" ($r.Code -eq 0)
    Check 'it says OTHER KEY' ($r.Text -match 'OTHER KEY')
    Check "the table is built from this checkout's source" ((Test-Path -LiteralPath $rows) -and ([IO.File]::ReadAllText($rows).Trim() -ceq '["new"]'))
    Check "it says the table is now this checkout's" ($r.Text -match "REBUILT scripts/mods/Rows\.js: game/tables/ROWS\.json now this checkout's")
    Check 'the step whose table a game step reads does not run' (-not (Test-Path -LiteralPath (Join-Path $repo 'ran-fed')))
    Check 'the game step does not run' ($r.Text -notmatch 'the game step ran')
    $rec = [IO.File]::ReadAllText($laidAt) | ConvertFrom-Json -AsHashtable
    Check 'temp/content-laid.json records what was rebuilt' ($rec['rebuilt'] -is [Collections.IDictionary] -and (@($rec['rebuilt']['scripts/mods/Rows.js']) -join ',') -ceq 'game/tables/ROWS.json' -and $rec['rebuilt'].Count -eq 3 -and -not $rec.Contains('left'))
    Check 'and keeps what was laid' ($rec['key'] -ceq ('a' * 64) -and $rec['files'].Contains('game/tables/ROWS.json'))
    $r = Run $repo
    Check "run again, it says the table is the same as the build's" ($r.Code -eq 0 -and $r.Text -match "REBUILT scripts/mods/Rows\.js: the same as the build's")

    $paths = (Get-ThornswoodContentPaths -Repo $repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
    Lay ((Get-ThornswoodContentKey -Repo $repo -Commit 'HEAD' -Server 'dev' -Paths $paths).Key)
    $r = Run $repo
    Check "over a build of this checkout's inputs it ends 0 and says SAME KEY" ($r.Code -eq 0 -and $r.Text -match 'SAME KEY')
    Check 'and rebuilds nothing' ([IO.File]::ReadAllText($rows).Trim() -ceq '["old"]' -and $r.Text -cnotmatch 'REBUILT ')

    Lay ('b' * 64)
    $env:TEST_9629_FAIL = '1'
    try { $r = Run $repo } finally { Remove-Item Env:TEST_9629_FAIL }
    Check "a step that fails ends it 1 (it ended $($r.Code))" ($r.Code -eq 1)
    Check "with the step's own words and a STOP naming it" ($r.Text -match 'the source has no rows' -and $r.Text -match 'STOP\. scripts/mods/Rows\.js ended 3')
    Check 'and records nothing as rebuilt' (-not ([IO.File]::ReadAllText($laidAt) | ConvertFrom-Json -AsHashtable).Contains('rebuilt'))

    Remove-Item -LiteralPath $laidAt
    $r = Run $repo
    Check 'with no build laid it ends 1 and says how to lay one' ($r.Code -eq 1 -and $r.Text -match 'STOP\. no content build is laid' -and $r.Text -match 'Get-ContentBuild\.ps1 -Newest')

    # 6. A source of the game step changed since the build's commit.
    Put (Join-Path $repo 'game/game-source.json') '{"game":"new"}'
    Put (Join-Path $repo 'game/rows-source.json') '{"rows":["newer"]}'
    $null = TGit $repo @('commit', '-q', '-am', 'change a game source and a runner source')
    foreach ($m in @('ran-late', 'ran-later')) { if (Test-Path -LiteralPath (Join-Path $repo $m)) { Remove-Item -LiteralPath (Join-Path $repo $m) } }
    Lay ('c' * 64) $sha
    $r = Run $repo
    Check "with a game step's source changed since the build it still ends 0 (it ended $($r.Code))" ($r.Code -eq 0)
    Check 'the step reading nothing of the game is rebuilt from the new source' ([IO.File]::ReadAllText($rows).Trim() -ceq '["newer"]')
    Check 'the step reading the game step''s table is LEFT, naming the table, the game step and the source' ($r.Text -match 'LEFT scripts/mods/Late\.js: it reads game/tables/GAME\.json, which scripts/mods/Game\.py builds on the box from game/game-source\.json')
    Check 'and so is the step reading what the left one writes' ($r.Text -match 'LEFT scripts/mods/Later\.js: it reads game/tables/LATE\.json, which scripts/mods/Late\.js was left to build from')
    Check 'neither left step ran' (-not (Test-Path -LiteralPath (Join-Path $repo 'ran-late')) -and -not (Test-Path -LiteralPath (Join-Path $repo 'ran-later')))
    $rec = [IO.File]::ReadAllText($laidAt) | ConvertFrom-Json -AsHashtable
    Check 'temp/content-laid.json records both under "left" and only the free step as rebuilt' ($rec['left'] -is [Collections.IDictionary] -and $rec['left'].Count -eq 2 -and $rec['left'].Contains('scripts/mods/Late.js') -and $rec['rebuilt'].Count -eq 1 -and $rec['rebuilt'].Contains('scripts/mods/Rows.js'))

    Lay ('e' * 64) $sha @('game/tables/ROWS.json', 'game/tables/LATER.json')
    $r = Run $repo
    Check "a step whose table the build does not hold runs, and is said NEW with why (it ended $($r.Code))" ($r.Code -eq 0 -and (Test-Path -LiteralPath (Join-Path $repo 'ran-late')) -and $r.Text -match 'NEW scripts/mods/Late\.js: game/tables/LATE\.json is not in the build, and it reads game/tables/GAME\.json')
    Check 'the step it feeds, whose table the build holds, stays LEFT' ($r.Text -match 'LEFT scripts/mods/Later\.js' -and -not (Test-Path -LiteralPath (Join-Path $repo 'ran-later')))
    $rec = [IO.File]::ReadAllText($laidAt) | ConvertFrom-Json -AsHashtable
    Check 'temp/content-laid.json records it under "new" and the other under "left"' ($rec['new'].Count -eq 1 -and $rec['new'].Contains('scripts/mods/Late.js') -and $rec['left'].Count -eq 1 -and $rec['left'].Contains('scripts/mods/Later.js'))

    # 7. What the gate's pick counts as stale, over the same commits.
    $in = Get-ThornswoodStaleInputs $repo '' $sha
    Check 'a source only a rebuilt step reads leaves nothing stale' ($in -cnotcontains 'game/tables/ROWS.json' -and $in -ccontains 'game/rows-source.json')
    Check 'the game step''s source does, and what the left steps read' ($in -ccontains 'game/game-source.json' -and $in -ccontains 'game/tables/GAME.json' -and $in -ccontains 'game/tables/LATE.json')
    $said = ''
    try { $null = Get-ThornswoodStaleInputs $repo '' ('0' * 40) } catch { $said = $_.Exception.Message }
    Check 'and a build commit git does not have stops the pick' ($said -match "git could not compare the build's commit")

    Lay ('d' * 64) ('0' * 40)
    $r = Run $repo
    Check 'a build commit git does not have stops it with exit 1, saying so' ($r.Code -eq 1 -and $r.Text -match "STOP\. git could not compare the build's commit")
} catch {
    Check ('the fixture runs: ' + $_.Exception.Message) $false
} finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
}

# 9. The workflows a pull request starts.
$laying = @(Get-ChildItem -LiteralPath (Join-Path $root '.github/workflows') -Filter '*.yml' | ForEach-Object {
    $text = [IO.File]::ReadAllText($_.FullName) -replace "`r`n", "`n"
    if ($text -match '(?m)^  (pull_request|merge_group):' -and $text -match '(?m)^\s+uses: \./\.github/actions/lay-content') { [pscustomobject]@{ Name = $_.Name; Text = $text } }
})
Check "there are such workflows ($(($laying | ForEach-Object Name) -join ', '))" ($laying.Count -ge 2 -and @($laying | Where-Object Name -EQ 'load-test.yml').Count -eq 1)
foreach ($w in $laying) { Check "$($w.Name) builds the tables that need no game" ($w.Text -match '(?m)^\s+\./scripts/release/Rebuild-RunnerTables\.ps1$') }
$load = [string](@($laying | Where-Object Name -EQ 'load-test.yml') | ForEach-Object Text)
$steps = @('uses: ./.github/actions/lay-content', './scripts/release/Rebuild-RunnerTables.ps1', 'node scripts/bot/New-LoadServer.js' | ForEach-Object { $load.IndexOf($_, [StringComparison]::Ordinal) })
Check 'load-test.yml does it after laying the build and before laying out the server' ($steps[0] -ge 0 -and $steps[0] -lt $steps[1] -and $steps[1] -lt $steps[2])

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
exit 0
