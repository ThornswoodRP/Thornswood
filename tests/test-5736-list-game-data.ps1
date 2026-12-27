<#
  test-5736-list-game-data.ps1

  The deploy gate's List-GameData verb runs only the read-only listers it
  names, each against the data folder of the server asked for (#5736).

  No verb ran a lister of Skyrim's own data on the box, so a cloud thread or
  a Bot could not start List-KillMoveIdles.py, and #4507's engine work waited
  on One (#5754). scripts\mods\List-GameDataOnBox.ps1 is that verb. This
  runs it with a stand-in for Run-OnBox.ps1 and proves:

    L1  each lister is run as scripts/dev/List-<name>.py --data '{data}', and
        that script is in the repository
    L2  the server asked for reaches the runner; main when none is asked
    L3  the lister's exit code is the verb's
    L4  a lister the script does not name is refused before anything runs,
        and the gate's rule for -Lister is the script's own list
    L5  CellRefs (#7483) runs List-CellRefs.py --near with the spot -Near
        gives; -Near goes with CellRefs only, CellRefs needs it, and the
        gate's rule for -Near is the script's own pattern
    L13 CellWater (#9494) runs List-CellWater.py --near with the spot -Near
        gives, reading the plugins as the server runs them; it needs -Near
        and takes no -Beside or -Cell
    L11 CellRefs with -Beside (#4672) runs List-CellRefs.py --beside with
        the pattern and reach it gives instead of --near; it takes -Near or
        -Beside, never both, a -Beside that is not <pattern>,<reach> is
        refused, and the gate's rule for -Beside is the script's own pattern
    L6  no lister opens a file of game/data that git does not hold: the gate
        runs a lister from a commit, where built content is not (#5191), and
        List-CellRefs.py stopped on a missing last-plugin.json on its first
        run there (#7483)
    L13 a lister that would read the load order the commit records is given
        the server's own (--plugins {plugins}): a server runs its last
        release's order until the next, and CellRefs stopped on both servers
        when main's record gained a plugin neither had yet (#9912)
    L7  every lister is run -AsTheServerRuns, so the run's Data folder keeps
        the server's own Thornswood-Content.esp: CellRefs stopped on it
        missing on its second run (#7483)
    L8  ModelNodes (#7483) runs List-ModelNodes.py --models with the paths
        -Models gives; -Models goes with ModelNodes only, ModelNodes needs
        it, a path out of meshes or with a backslash is refused, the gate's
        rule for -Models is the script's own pattern, and the verb reads
        the lister and bsa.py
    L9  Records (#8415) runs List-Records.js --data {data} --plugins
        {plugins} --edids with the patterns -Edids gives; -Edids goes with
        Records only, Records needs it, anything but up to ten patterns of
        letters, digits, _ and * is refused, and the gate's rule for -Edids
        is the script's own pattern
    L11 CellRefs -Cell (#8583) runs List-CellRefs.py --cell once for each
        of up to four interior cells; -Cell goes with CellRefs only, not
        beside -Near, anything but <hex id>:<plugin> is refused, and the
        gate's rule for -Cell is the script's own pattern
    L10 DwemerWreckage and NewSeams (#8415) run their measurement with the
        server's plugins.txt and --pack, so the table comes back as text and
        nothing is written on the box, and each measurement takes --plugins
    L11 ScriptCalls (#9022) runs List-ScriptCalls.py --plugins --scripts
        with the names -Scripts gives; -Scripts goes with ScriptCalls only,
        ScriptCalls needs it, a name with a path or a space is refused, the
        gate's rule for -Scripts is the script's own pattern, and the verb
        reads the lister and the script reader it loads
    L12 ModelTriggers (#8991) runs List-ModelTriggers.py --data {data}
        --plugins {plugins} and takes no other parameter, and the verb
        reads the lister
    L13 HandLoops (#9742) runs List-HandLoops.py --data {data} --plugins
        {plugins}, and the verb reads the lister and hand_loops.py

  Runs anywhere in PowerShell 7. Nothing connects to anything; the stand-in
  writes into a temp folder of its own.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$script = Join-Path $repo 'scripts/mods/List-GameDataOnBox.ps1'
$failed = 0
$passed = 0
function Yes([string]$What, [bool]$Ok) {
    if ($Ok) { $script:passed++; Write-Host "PASS  $What" } else { $script:failed++; Write-Host "FAIL  $What" }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('test-5736-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $work | Out-Null
try {
    $said = Join-Path $work 'said.json'
    $runner = Join-Path $work 'Runner.ps1'
    # Writes what it was given and exits with THORNSWOOD_TEST_EXIT.
    @"
param([string]`$Script, [string[]]`$Arguments = @(), [string]`$Server = 'dev', [switch]`$AsTheServerRuns)
@{ script = `$Script; arguments = @(`$Arguments); server = `$Server; asTheServerRuns = [bool]`$AsTheServerRuns } | ConvertTo-Json | Set-Content -LiteralPath '$said'
Write-Output 'a line the lister printed'
exit [int]`$env:THORNSWOOD_TEST_EXIT
"@ | Set-Content -LiteralPath $runner

    function Run([string[]]$Words, [int]$Exit = 0) {
        if (Test-Path -LiteralPath $said) { Remove-Item -LiteralPath $said }
        $env:THORNSWOOD_TEST_EXIT = "$Exit"
        $out = @(& pwsh -NoProfile -File $script @Words -Runner $runner 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        $got = if (Test-Path -LiteralPath $said) { Get-Content -LiteralPath $said -Raw | ConvertFrom-Json } else { $null }
        return [pscustomobject]@{ Code = $code; Out = $out; Got = $got }
    }

    foreach ($name in 'ArmourMaterials', 'AttackAnimations', 'CellFlags', 'KillMoveIdles', 'ToolRecords') {
        $r = Run @('-Lister', $name)
        $tool = "scripts/dev/List-$name.py"
        # ArmourMaterials reads the whole load order, so it takes the plugin list
        # too, and the crafting menu's config from the commit, which the run
        # sends because the argument names it under {repo}/ (#4650).
        $want = if ($name -ceq 'ArmourMaterials') { '--data {data} --plugins {plugins} --categories {repo}/game/ours/Data/SKSE/Plugins/CraftingCategories/Thornswood-Content.json' } elseif ($name -ceq 'CellFlags') { '--data {data} --plugins {plugins}' } else { '--data {data}' }
        Yes "L1 $name runs $tool with $want" ($r.Got -and $r.Got.script -ceq $tool -and
            (@($r.Got.arguments) -join ' ') -ceq $want)
        Yes "L1 $tool is in the repository" (Test-Path -LiteralPath (Join-Path $repo $tool))
        Yes "L2 $name reads the live server's plugins when no server is asked" ($r.Got -and $r.Got.server -ceq 'main')
        Yes "L3 $name prints what the lister printed and exits 0 with it" ($r.Code -eq 0 -and ($r.Out -contains 'a line the lister printed'))
        Yes "L7 $name reads the plugins as the server runs them (-AsTheServerRuns)" ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    }
    $r = Run @('-Lister', 'KillMoveIdles', '-Server', 'dev')
    Yes 'L2 -Server dev reaches the runner' ($r.Got -and $r.Got.server -ceq 'dev')
    Yes 'L1 the crafting menu config ArmourMaterials is pointed at is in the repository' (
        Test-Path -LiteralPath (Join-Path $repo 'game/ours/Data/SKSE/Plugins/CraftingCategories/Thornswood-Content.json'))
    $r = Run @('-Lister', 'KillMoveIdles') 3
    Yes 'L3 the lister''s exit code is the verb''s' ($r.Code -eq 3)

    $r = Run @('-Lister', 'NoSuchLister')
    Yes 'L4 a lister the script does not name is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'scripts/dev/List-KillMoveIdles.py')
    Yes 'L4 so is a path' ($r.Code -ne 0 -and -not $r.Got)

    $spot = '1a26f:Skyrim.esm,29255,-1992,2500'
    $r = Run @('-Lister', 'CellRefs', '-Near', $spot)
    Yes 'L5 CellRefs runs scripts/dev/List-CellRefs.py --data {data} --plugins {plugins} --near <the spot>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-CellRefs.py' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --near ' + $spot))
    Yes 'L7 CellRefs reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    Yes 'L5 scripts/dev/List-CellRefs.py is in the repository and has --near' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-CellRefs.py') -Raw).Contains("'--near'"))
    $r = Run @('-Lister', 'CellRefs')
    Yes 'L5 CellRefs without -Near is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'ToolRecords', '-Near', $spot)
    Yes 'L5 -Near with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'CellRefs', '-Near', '1a26f:Skyrim.esm,29255,-1992')
    Yes 'L5 a -Near that is not world,x,y,reach is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)

    $water = '37edf:Skyrim.esm,-57296,106448,8192'
    $r = Run @('-Lister', 'CellWater', '-Near', $water)
    Yes 'L13 CellWater runs scripts/dev/List-CellWater.py --data {data} --plugins {plugins} --near <the spot>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-CellWater.py' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --near ' + $water))
    Yes 'L13 CellWater reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    Yes 'L13 scripts/dev/List-CellWater.py is in the repository and has --near' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-CellWater.py') -Raw).Contains("'--near'"))
    $r = Run @('-Lister', 'CellWater')
    Yes 'L13 CellWater without -Near is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'CellWater', '-Near', $water, '-Beside', 'CommonWritingChair*,200')
    Yes 'L13 CellWater with -Beside is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)

    $beside = 'CommonWritingChair*,200'
    $r = Run @('-Lister', 'CellRefs', '-Beside', $beside)
    Yes 'L12 CellRefs -Beside runs scripts/dev/List-CellRefs.py --data {data} --plugins {plugins} --beside <pattern,reach>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-CellRefs.py' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --beside ' + $beside))
    Yes 'L12 scripts/dev/List-CellRefs.py has --beside' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-CellRefs.py') -Raw).Contains("'--beside'"))
    $r = Run @('-Lister', 'CellRefs', '-Near', $spot, '-Beside', $beside)
    Yes 'L12 CellRefs with both -Near and -Beside is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'Records', '-Edids', 'MineOre*', '-Beside', $beside)
    Yes 'L12 -Beside with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    foreach ($bad in 'CommonWritingChair*', 'Common.Chair,200', 'a b,200', 'Chair,-5', 'Chair,123456') {
        $r = Run @('-Lister', 'CellRefs', '-Beside', $bad)
        Yes "L12 -Beside $bad is refused and the runner is never started" ($r.Code -ne 0 -and -not $r.Got)
    }

    $cells = '803:Dawnguard.esm,4401b:Skyrim.esm'
    $r = Run @('-Lister', 'CellRefs', '-Cell', $cells)
    Yes 'L11 CellRefs -Cell runs scripts/dev/List-CellRefs.py --data {data} --plugins {plugins} --cell <each room>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-CellRefs.py' -and
        (@($r.Got.arguments) -join ' ') -ceq '--data {data} --plugins {plugins} --cell 803:Dawnguard.esm --cell 4401b:Skyrim.esm')
    Yes 'L11 scripts/dev/List-CellRefs.py takes --cell' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-CellRefs.py') -Raw).Contains("'--cell'"))
    $r = Run @('-Lister', 'CellRefs', '-Cell', $cells, '-Near', $spot)
    Yes 'L11 -Cell beside -Near is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'ToolRecords', '-Cell', $cells)
    Yes 'L11 -Cell with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    foreach ($bad in '803', '803:Dawnguard.esm,1:a.esm,2:b.esm,3:c.esm,4:d.esm', "803:JK's Castle Volkihar.esp", '../x:a.esm', '803:Dawnguard.esm;rm') {
        $r = Run @('-Lister', 'CellRefs', '-Cell', $bad)
        Yes "L11 -Cell $bad is refused and the runner is never started" ($r.Code -ne 0 -and -not $r.Got)
    }

    $models = 'Architecture/WhiteRun/WRTerrain/WRSkyForge01.nif,Effects/FXfireWithEmbers03.nif'
    $r = Run @('-Lister', 'ModelNodes', '-Models', $models)
    Yes 'L8 ModelNodes runs scripts/dev/List-ModelNodes.py --data {data} --plugins {plugins} --models <the paths>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-ModelNodes.py' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --models ' + $models))
    Yes 'L7 ModelNodes reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    Yes 'L8 scripts/dev/List-ModelNodes.py is in the repository and has --models' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-ModelNodes.py') -Raw).Contains("'--models'"))
    $names = 'defaultPuzzlePillarScript,HallofStoriesKeyholeScript'
    $r = Run @('-Lister', 'ScriptCalls', '-Scripts', $names)
    Yes 'L11 ScriptCalls runs scripts/dev/List-ScriptCalls.py --data {data} --plugins {plugins} --scripts <the names>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-ScriptCalls.py' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --scripts ' + $names))
    Yes 'L11 ScriptCalls reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    $r = Run @('-Lister', 'ScriptCalls')
    Yes 'L11 ScriptCalls without -Scripts is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'ModelNodes', '-Models', $models, '-Scripts', $names)
    Yes 'L11 -Scripts with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $tooMany = (@(1..41 | ForEach-Object { 'a' }) -join ',')
    foreach ($bad in @('../x', 'a b', 'Scripts/x', $tooMany)) {
        $r = Run @('-Lister', 'ScriptCalls', '-Scripts', $bad)
        Yes "L11 -Scripts $bad is refused and the runner is never started" ($r.Code -ne 0 -and -not $r.Got)
    }
    $r = Run @('-Lister', 'HandLoops')
    Yes 'L13 HandLoops runs scripts/dev/List-HandLoops.py --data {data} --plugins {plugins}' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-HandLoops.py' -and (@($r.Got.arguments) -join ' ') -ceq '--data {data} --plugins {plugins}')
    Yes 'L13 HandLoops reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    $r = Run @('-Lister', 'ModelTriggers')
    Yes 'L12 ModelTriggers runs scripts/dev/List-ModelTriggers.py --data {data} --plugins {plugins}' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-ModelTriggers.py' -and (@($r.Got.arguments) -join ' ') -ceq '--data {data} --plugins {plugins}')
    Yes 'L12 ModelTriggers reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    $r = Run @('-Lister', 'ModelTriggers', '-Models', $models)
    Yes 'L12 -Models with ModelTriggers is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'ModelNodes')
    Yes 'L8 ModelNodes without -Models is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'CellRefs', '-Near', $spot, '-Models', $models)
    Yes 'L8 -Models with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    foreach ($bad in '../Thornswood-Last.esp', 'Architecture/../../x.nif', 'Architecture\WRSkyForge01.nif', 'Architecture/WRSkyForge01.dds', ((@('a.nif') * 5) -join ',')) {
        $r = Run @('-Lister', 'ModelNodes', '-Models', $bad)
        Yes "L8 -Models $bad is refused and the runner is never started" ($r.Code -ne 0 -and -not $r.Got)
    }

    $edids = 'DwarvenScrap*,MineOreIron01,RecipeIngotDwarven*'
    $r = Run @('-Lister', 'Records', '-Edids', $edids)
    Yes 'L9 Records runs scripts/dev/List-Records.js --data {data} --plugins {plugins} --edids <the patterns>' ($r.Got -and
        $r.Got.script -ceq 'scripts/dev/List-Records.js' -and (@($r.Got.arguments) -join ' ') -ceq ('--data {data} --plugins {plugins} --edids ' + $edids))
    Yes 'L7 Records reads the plugins as the server runs them (-AsTheServerRuns)' ($r.Got -and $r.Got.asTheServerRuns -eq $true)
    Yes 'L9 scripts/dev/List-Records.js is in the repository and has --edids' (
        (Get-Content -LiteralPath (Join-Path $repo 'scripts/dev/List-Records.js') -Raw).Contains("'--edids'"))
    $r = Run @('-Lister', 'Records')
    Yes 'L9 Records without -Edids is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    $r = Run @('-Lister', 'ToolRecords', '-Edids', 'MineOre*')
    Yes 'L9 -Edids with another lister is refused and the runner is never started' ($r.Code -ne 0 -and -not $r.Got)
    foreach ($bad in 'Mine.Ore', '../x', 'a b', 'C:/x', ((@('a') * 11) -join ',')) {
        $r = Run @('-Lister', 'Records', '-Edids', $bad)
        Yes "L9 -Edids $bad is refused and the runner is never started" ($r.Code -ne 0 -and -not $r.Got)
    }
    $edidRule = @((Get-Command $script).Parameters['Edids'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })

    foreach ($pair in @(@('DwemerWreckage', 'scripts/dev/Measure-DwemerWreckage.js'), @('NewSeams', 'scripts/dev/Measure-NewSeams.js'))) {
        $r = Run @('-Lister', $pair[0])
        Yes "L10 $($pair[0]) runs $($pair[1]) --data {data} --plugins {plugins} --pack" ($r.Got -and
            $r.Got.script -ceq $pair[1] -and (@($r.Got.arguments) -join ' ') -ceq '--data {data} --plugins {plugins} --pack')
        Yes "L7 $($pair[0]) reads the plugins as the server runs them (-AsTheServerRuns)" ($r.Got -and $r.Got.asTheServerRuns -eq $true)
        Yes "L10 $($pair[1]) is in the repository and takes --plugins" (
            (Get-Content -LiteralPath (Join-Path $repo $pair[1]) -Raw).Contains("'--plugins'"))
    }

    # Which script each lister runs, read off what the stand-in was handed.
    $tracked = @(& git -C $repo ls-files -- game/data | ForEach-Object { "$_" })
    $given = @{ CellRefs = @('-Near', $spot); CellWater = @('-Near', $water); ModelNodes = @('-Models', $models); Records = @('-Edids', $edids) }
    foreach ($name in @((Get-Command $script).Parameters['Lister'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidateSetAttribute] } | ForEach-Object { $_.ValidValues })) {
        $words = @('-Lister', $name) + @(if ($given.ContainsKey($name)) { $given[$name] })
        $r = Run $words
        $tool = if ($r.Got) { [string]$r.Got.script } else { "scripts/dev/List-$name.py" }
        $text = Get-Content -LiteralPath (Join-Path $repo $tool) -Raw
        $opens = @([regex]::Matches($text, "'game',\s*'data',\s*'([^']+)'") | ForEach-Object { 'game/data/' + $_.Groups[1].Value })
        # A measurement given the server's plugins.txt reads the load order
        # from it; the catalogue (a content build table) is read only when it
        # is given neither --plugins nor --order, which the verb never does.
        if ((@($r.Got.arguments) -contains '--plugins') -and $tool -like 'scripts/dev/Measure-*') {
            $opens = @($opens | Where-Object { $_ -ne 'game/data/npc-population.json' })
        }
        $loose = @($opens | Where-Object { $tracked -notcontains $_ })
        if ($text -match "'records',\s*'load-order\.json'") {
            Yes "L13 $tool is given the server's own load order, not the one main records" (
                (@($r.Got.arguments) -join ' ') -match '--plugins \{plugins\}')
        }
        Yes "L6 $tool opens no file of game/data that git does not hold$(if ($loose.Count) { ' (' + ($loose -join ', ') + ')' })" ($loose.Count -eq 0)
    }

    $verbs = Get-Content -LiteralPath (Join-Path $repo 'scripts/vps/gate/verbs.json') -Raw | ConvertFrom-Json
    $rule = $verbs.verbs.'List-GameData'.params.Lister
    $set = @((Get-Command $script).Parameters['Lister'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidateSetAttribute] } | ForEach-Object { $_.ValidValues })
    Yes 'L4 the gate''s rule for -Lister is the script''s own list' ($rule -ceq ('^(' + ($set -join '|') + ')$'))
    Yes 'L4 the verb runs this script' ($verbs.verbs.'List-GameData'.script -ceq 'scripts/mods/List-GameDataOnBox.ps1')
    $near = @((Get-Command $script).Parameters['Near'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })
    Yes 'L5 the gate''s rule for -Near is the script''s own pattern' ($near.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Near -ceq $near[0])
    $besideRule = @((Get-Command $script).Parameters['Beside'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })
    Yes 'L12 the gate''s rule for -Beside is the script''s own pattern' ($besideRule.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Beside -ceq $besideRule[0])
    $cellRule = @((Get-Command $script).Parameters['Cell'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })
    Yes 'L11 the gate''s rule for -Cell is the script''s own pattern' ($cellRule.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Cell -ceq $cellRule[0])
    Yes 'L9 the gate''s rule for -Edids is the script''s own pattern' ($edidRule.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Edids -ceq $edidRule[0])
    Yes 'L9 L10 the verb names the new listers among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-Records.js' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/Measure-DwemerWreckage.js' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/Measure-NewSeams.js')
    Yes 'L5 the verb names List-CellRefs.py and the module it loads among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-CellRefs.py' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/Build-WoodworkingBenches.py')
    Yes 'L1 the verb names List-CellFlags.py (#6712) and the module it loads among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-CellFlags.py' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/own_plugins.py')
    $pattern = @((Get-Command $script).Parameters['Models'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })
    Yes 'L8 the gate''s rule for -Models is the script''s own pattern' ($pattern.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Models -ceq $pattern[0])
    Yes 'L8 the verb names List-ModelNodes.py and bsa.py among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-ModelNodes.py' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/bsa.py')
    $pattern = @((Get-Command $script).Parameters['Scripts'].Attributes | Where-Object { $_ -is [System.Management.Automation.ValidatePatternAttribute] } | ForEach-Object { $_.RegexPattern })
    Yes 'L11 the gate''s rule for -Scripts is the script''s own pattern' ($pattern.Count -eq 1 -and $verbs.verbs.'List-GameData'.params.Scripts -ceq $pattern[0])
    Yes 'L12 the verb names List-ModelTriggers.py among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-ModelTriggers.py')
    Yes 'L13 the verb names List-HandLoops.py and hand_loops.py among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-HandLoops.py' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/hand_loops.py')
    Yes 'L11 the verb names List-ScriptCalls.py and Audit-PapyrusEvents.py among what it reads' (
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/List-ScriptCalls.py' -and
        @($verbs.verbs.'List-GameData'.reads) -contains 'scripts/dev/Audit-PapyrusEvents.py')
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item Env:\THORNSWOOD_TEST_EXIT -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$passed passed, $failed failed"
exit $(if ($failed) { 1 } else { 0 })
