<#
  test-load-order-move.ps1

      pwsh -NoProfile -File .\tests\test-load-order-move.ps1

  The keep-the-world move (docs\LOAD-ORDER-MOVE.md): a Skyrim.ccc plugin the
  game loads straight after the five masters goes in there on a server whose
  world is already keyed, ccBGSSSE001-Fish.esm first, and the world is kept.

  WHAT THIS HOLDS:
    A. The one rule, ServerOrder.ps1's Get-ThornswoodServerOrder -Insert:
       a full Skyrim.ccc plugin goes after the masters and every kept full
       plugin after it moves up one, a light one goes ahead of the light
       plugins Skyrim.ccc lists after it, several go in Skyrim.ccc's order,
       and what it still refuses it refuses: without -Insert, a plugin
       -Insert names that Skyrim.ccc does not list, and any other new master.
    B. Deploy-Gamemode.ps1 -OrderOnly, a copy in a scratch tree laid out
       like the repository: a keyed order with Fish.esm in Data stops
       without -KeepWorldMove, naming what moves and writing nothing; with
       it the order has Fish.esm at full index 5 and the rest kept in
       order; a tree with no records\creation-plugins.json refuses it as
       before; -NewOrder is untouched.
    C. The records, once records\creation-plugins.json is there (before, C0:
       nothing goes in ahead): it names Fish.esm only, at the
       bytes records\skyrim-files.json gives it, in Skyrim.ccc's order where
       this machine has one; records\load-order.json has it at position 6
       and is the order Set-LoadOrder.ps1 gives; collection-plugins.json
       holds its bytes; the content order puts it after the masters in a
       scratch copy, and keeps a revision's new plugin on the end.
    D. The release's lists (Ship-Rules.ps1): plugins.txt enables Fish.esm, so
       the launcher keeps it in Thornswood's folder, loadorder.txt has it
       after the masters, and the order check passes the server's order.
    E. The world check, scripts\deploy\Test-WorldByPlugin.js, over fixtures:
       a keyed world and private registers naming forms of plugins that move
       come back as the same records at their new ids (none lost, none
       mis-pointed), through the check's own decoder and through the
       gamemode's own packIds with an engine on each order; and every way it
       could fail is a STOP: a raw id of a plugin that moves in a register, a
       raw id in a saved form's own fields, a raw id that only the new order
       gives a plugin, a descriptor of a plugin neither loaded nor forgotten.
    F. Rehearse-OnBox.ps1 -KeepWorldMove and its gate verb: the check runs on
       the restored copy before node starts on the new order (read), and its
       order step, lifted out of the script, writes the one rule's order on a
       server folder, keeps the order before, and stops when the plugin is
       loaded already. A plugin the restored copy does not hold comes with
       its archive from a planted store of the game's own files, into the
       copy's plugins folder beside its Skyrim.esm and nowhere else, each
       checked first: a store without them, or with other bytes, stops it
       naming Send-GameArchives.ps1, and a Skyrim.esm outside the copy stops
       it with nothing copied.
    G. Send-GameArchives.ps1 -Insert: the plugin and its archive are wanted
       in the store's Creation folder, held to records\skyrim-files.json,
       and missing or wrong ones stop it before it asks the box anything; a
       name that is not a Creation Club plugin's is refused.
    H. CreationPlugins.ps1 over planted records and a planted store: the rows
       a plugin brings, and what a deploy that moves a server's order from
       the record sends (Get-ThornswoodCreationSend): both files when the
       server lacks them, none when it holds them, a refusal naming
       Send-GameArchives.ps1 when the store lacks them.
    I. The deploys that place them: Deploy-DevGamemode.ps1 -FromRecord and
       Deploy-Server.ps1 -FromRecord take them from the store and send them
       after the collection check, the box's content build links them, the
       deploy agent takes them from its game data store (its own tests run
       them), and the gate verbs send the records and scripts they read.
    J. docs\LOAD-ORDER-MOVE.md steps 3 and 7 say how the box and the players
       get the plugin. The launcher's own side, which copies it from the
       player's Steam copy, is the free Creation Club rule's (#9182) and its
       tests.

  Nothing leaves this machine. Windows PowerShell 5.1 is not needed.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Skip([string]$what) { Write-Host "SKIP  $what" }
function Same([string]$what, $got, $want) { Yes $what ((@($got) -join '|') -ceq (@($want) -join '|')) }
$utf8 = New-Object Text.UTF8Encoding($false)
function Put([string]$file, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    [IO.File]::WriteAllText($file, $text, $utf8)
}
function New-Plugin([string]$dir, [string]$name, [uint32]$flags, [string[]]$masters = @()) {
    $body = New-Object Collections.Generic.List[byte]
    foreach ($m in $masters) {
        $z = [Text.Encoding]::ASCII.GetBytes($m + [char]0)
        $body.AddRange([Text.Encoding]::ASCII.GetBytes('MAST')); $body.AddRange([BitConverter]::GetBytes([uint16]$z.Length)); $body.AddRange($z)
        $body.AddRange([Text.Encoding]::ASCII.GetBytes('DATA')); $body.AddRange([BitConverter]::GetBytes([uint16]8)); $body.AddRange((New-Object byte[] 8))
    }
    $b = New-Object Collections.Generic.List[byte]
    $b.AddRange([Text.Encoding]::ASCII.GetBytes('TES4')); $b.AddRange([BitConverter]::GetBytes([uint32]$body.Count))
    $b.AddRange([BitConverter]::GetBytes($flags)); $b.AddRange((New-Object byte[] 12)); $b.AddRange($body)
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    [IO.File]::WriteAllBytes((Join-Path $dir $name), $b.ToArray())
}
$masters5 = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm')
$fish = 'ccBGSSSE001-Fish.esm'
$Scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-order-move-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Force -Path $Scratch | Out-Null
# The fixtures' own creation record, Fish.esm at the game's bytes, so the
# scripts are held the same before and after the repository names it.
$fixtureRecord = Join-Path $Scratch 'creation-plugins.json'
[IO.File]::WriteAllText($fixtureRecord, ([ordered]@{ version = 1; what = 'a harness fixture'
    plugins = @([ordered]@{ name = 'ccBGSSSE001-Fish.esm'; size = 1425176; sha256 = '0036c3bb38754d1681529f6f828987506efbecc97fe6008753ac05e7c6738fff'; sha1 = '3bb605c3f110702790838c9d13a6490e5d5096a8' }) } | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))
# The record is in git before any plugin is named in it; the Fish.esm checks
# below run once it names one.
$repoFile = Test-Path -LiteralPath (Join-Path $Repo 'records\creation-plugins.json')
$repoRecord = $repoFile -and @(([IO.File]::ReadAllText((Join-Path $Repo 'records\creation-plugins.json')) | ConvertFrom-Json).plugins).Count -gt 0

try {
    # ---- A. the one rule -----------------------------------------------------
    Write-Host 'A. ServerOrder.ps1'
    . (Join-Path $Repo 'scripts\deploy\ServerOrder.ps1')
    # $Info is what Data holds: each plugin and whether it is light.
    function Get-Info([string[]]$names) {
        $h = @{}
        foreach ($n in $names) {
            $light = $n -match '\.esl$' -or $n -eq 'Beard.esp'
            $h[$n] = [pscustomobject]@{ Light = $light; Master = ($n -match '\.es[ml]$') }
        }
        return $h
    }
    function Show-Moves($r, [bool]$light) {
        @($r.Moved | Where-Object { [bool]$_.Light -eq $light } | ForEach-Object { '{0} {1}>{2}' -f $_.Name, $_.From, $_.To })
    }
    $ccc = @('ccASVSSE001-ALMSIVI.esm', $fish, 'ccQDRSSE001-SurvivalMode.esl', 'ccBGSSSE025-AdvDSGS.esm', '_ResourcePack.esl')
    $prior = $masters5 + @('_ResourcePack.esl', 'cheddars.esl', 'Water.esm', 'Jk.esp', 'Beard.esp', 'Sword.esp')
    $wanted = $masters5 + @('cheddars.esl', 'Water.esm', 'Jk.esp', 'Beard.esp', 'Sword.esp')
    $kept = @('_ResourcePack.esl', 'cheddars.esl', 'Water.esm', 'Jk.esp', 'Beard.esp', 'Sword.esp')

    $o = Get-ThornswoodServerOrder $wanted $ccc (Get-Info ($masters5 + $kept + $fish)) $prior @($fish)
    Same 'A1 Fish.esm goes in at full index 5, every other full plugin kept in order' $o.Full ($masters5 + @($fish, 'Water.esm', 'Jk.esp', 'Sword.esp'))
    Same 'A1   the light plugins are as they were' $o.Light @('_ResourcePack.esl', 'cheddars.esl', 'Beard.esp')
    Same 'A1   it is inserted, nothing is added on the end, nothing refused' (@($o.InsertedFull) + '|' + @($o.AddedFull) + '|' + @($o.NewFullMasters) + '|' + @($o.LightOutOfPlace)) @($fish, '|', '|', '|')
    Same 'A1   every kept full plugin after it moves up one, no light one moves' ((Show-Moves $o $false) + '|' + (Show-Moves $o $true)) @('Water.esm 5>6', 'Jk.esp 6>7', 'Sword.esp 7>8', '|')
    $none = Get-ThornswoodServerOrder $wanted $ccc (Get-Info ($masters5 + $kept + $fish)) $prior
    Same 'A2 without -Insert it is refused as before: a new master on the end' $none.NewFullMasters @($fish)
    $notCcc = Get-ThornswoodServerOrder ($wanted + 'Other.esm') $ccc (Get-Info ($masters5 + $kept + 'Other.esm')) $prior @('Other.esm')
    Same 'A3 -Insert of a master Skyrim.ccc does not list goes on the end and is refused' (@($notCcc.InsertedFull) + '|' + @($notCcc.NewFullMasters)) @('|', 'Other.esm')
    $both = Get-ThornswoodServerOrder ($wanted + 'Other.esm') $ccc (Get-Info ($masters5 + $kept + $fish + 'Other.esm')) $prior @($fish)
    Same 'A4 with Fish.esm inserted, another new master is still refused' (@($both.InsertedFull) + '|' + @($both.NewFullMasters)) @($fish, '|', 'Other.esm')
    $all = $masters5 + $kept + @($fish, 'ccBGSSSE025-AdvDSGS.esm', 'ccQDRSSE001-SurvivalMode.esl')
    $many = Get-ThornswoodServerOrder $wanted $ccc (Get-Info $all) $prior @('ccBGSSSE025-AdvDSGS.esm', $fish, 'ccQDRSSE001-SurvivalMode.esl')
    Same 'A5 several go in by Skyrim.ccc''s order after the masters' $many.Full ($masters5 + @($fish, 'ccBGSSSE025-AdvDSGS.esm', 'Water.esm', 'Jk.esp', 'Sword.esp'))
    Same 'A5   a light one ahead of _ResourcePack.esl, which Skyrim.ccc lists after it' $many.Light @('ccQDRSSE001-SurvivalMode.esl', '_ResourcePack.esl', 'cheddars.esl', 'Beard.esp')
    Same 'A5   every light plugin moves up one light index, every full one two' ((Show-Moves $many $true) + '|' + (Show-Moves $many $false)) @('_ResourcePack.esl 0>1', 'cheddars.esl 1>2', 'Beard.esp 2>3', '|', 'Water.esm 5>7', 'Jk.esp 6>8', 'Sword.esp 7>9')
    $withFish = $masters5 + @($fish) + $kept
    $al = Get-ThornswoodServerOrder $wanted $ccc (Get-Info ($withFish + 'ccASVSSE001-ALMSIVI.esm')) $withFish @('ccASVSSE001-ALMSIVI.esm')
    Same 'A6 one Skyrim.ccc lists before a kept one goes in ahead of it' $al.Full ($masters5 + @('ccASVSSE001-ALMSIVI.esm', $fish, 'Water.esm', 'Jk.esp', 'Sword.esp'))
    $again = Get-ThornswoodServerOrder $wanted $ccc (Get-Info $withFish) $o.Order @($fish)
    Yes 'A7 once it is in, the next deploy moves nothing' ((@($again.Order) -join '|') -eq (@($o.Order) -join '|') -and -not @($again.Moved).Count -and -not @($again.InsertedFull).Count)

    # ---- B. Deploy-Gamemode.ps1 -OrderOnly ----------------------------------------
    Write-Host ''
    Write-Host 'B. Deploy-Gamemode.ps1'
    $shell = (Get-Command pwsh).Source
    function New-Tree([string]$name, [bool]$record) {
        $t = Join-Path $Scratch $name
        foreach ($rel in 'scripts\deploy\Deploy-Gamemode.ps1', 'scripts\deploy\MaxOnline.ps1', 'scripts\deploy\ServerOrder.ps1', 'scripts\deploy\LastPluginRecipe.ps1',
                         'scripts\mods\CreationPlugins.ps1', 'scripts\release\BuildStamp.ps1', 'scripts\release\Read-JsonFile.ps1', 'scripts\release\RecordShape.ps1',
                         'scripts\mods\LoadOrder.ps1', 'scripts\release\SevenZip.ps1', 'records\most-online.json') {
            $from = Join-Path $Repo $rel
            if (-not (Test-Path -LiteralPath $from)) { continue }
            $to = Join-Path $t $rel
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
            Copy-Item -LiteralPath $from -Destination $to
        }
        if ($record) { Copy-Item -LiteralPath $fixtureRecord -Destination (Join-Path $t 'records\creation-plugins.json') }
        $h = 'ab' * 32
        Put (Join-Path $t 'records\server-build.json') ([ordered]@{ binary = 'scam_native.node'; sha256 = $h; bytes = 1; source = [ordered]@{ commit = ('cd' * 20) }
                         files = [ordered]@{ 'scam_native.node' = [ordered]@{ sha256 = $h; bytes = 1 } }; lightPlugins = $true } | ConvertTo-Json -Depth 5)
        [IO.File]::AppendAllText((Join-Path $t 'scripts\mods\LoadOrder.ps1'),
            "`nfunction Get-CollectionState([string]`$Url) { [pscustomobject]@{ Slug = 'tsmove'; Have = 4; Newest = 4; Behind = `$false; Known = `$true } }`n", $utf8)
        Put (Join-Path $t 'game\gamemode.js') "var thornswoodMove = 1;`n"
        Put (Join-Path $t 'game\gamemode-tables\WAY_OUT.json') "{}`n"
        $data = Join-Path $t 'Game\Data'
        foreach ($m in $masters5) { New-Plugin $data $m 0x1 }
        New-Plugin $data $fish 0x81 $masters5
        New-Plugin $data '_ResourcePack.esl' 0x201
        New-Plugin $data 'A.esm' 0x1 @('Skyrim.esm')
        New-Plugin $data 'B.esp' 0x0 @('Skyrim.esm')
        New-Plugin $data 'Light.esp' 0x200
        New-Plugin $data 'C.esp' 0x0
        Put (Join-Path $t 'Game\Skyrim.ccc') ((@('ccASVSSE001-ALMSIVI.esm', $fish, 'ccQDRSSE001-SurvivalMode.esl', '_ResourcePack.esl') -join "`r`n") + "`r`n")
        Put (Join-Path $t 'Game\config.json') '{"CollectionUrl":"https://next.nexusmods.com/skyrimspecialedition/collections/tsmove"}'
        Put (Join-Path $t 'plugins.txt') ((@('# a list') + @('A.esm', 'B.esp', 'Light.esp', 'C.esp' | ForEach-Object { '*' + $_ })) -join "`r`n")
        # The order the server already runs: no Fish.esm, the world keyed to it.
        $was = @($masters5 + @('_ResourcePack.esl', 'A.esm', 'B.esp', 'Light.esp', 'C.esp') | ForEach-Object { 'data/' + $_ })
        Put (Join-Path $t 'dist\server-settings.json') ([ordered]@{ port = 7777; name = 'Thornswood'; loadOrder = $was } | ConvertTo-Json)
        New-Item -ItemType Directory -Force -Path (Join-Path $t 'appdata'), (Join-Path $t 'localappdata') | Out-Null
        return $t
    }
    function Invoke-Order([string]$t, [string[]]$more = @()) {
        $saved = @{ APPDATA = $env:APPDATA; LOCALAPPDATA = $env:LOCALAPPDATA }
        $env:APPDATA = Join-Path $t 'appdata'; $env:LOCALAPPDATA = Join-Path $t 'localappdata'
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try {
            $out = @(& $shell -NoProfile -File (Join-Path $t 'scripts\deploy\Deploy-Gamemode.ps1') `
                       -Gamemode (Join-Path $t 'game\gamemode.js') -Dist (Join-Path $t 'dist') `
                       -Data (Join-Path $t 'Game\Data') -Plugins (Join-Path $t 'plugins.txt') -OrderOnly (Join-Path $t 'order\server-settings.json') @more 2>&1 |
                     ForEach-Object { [string]$_ })
            $code = $LASTEXITCODE
        } finally { $ErrorActionPreference = $eap; $env:APPDATA = $saved.APPDATA; $env:LOCALAPPDATA = $saved.LOCALAPPDATA }
        $file = Join-Path $t 'order\server-settings.json'
        $leaves = $null
        if (Test-Path -LiteralPath $file) { $leaves = [string[]]@(([IO.File]::ReadAllText($file) | ConvertFrom-Json).loadOrder | ForEach-Object { @(([string]$_) -split '[\\/]')[-1] }) }
        return [pscustomobject]@{ Code = $code; Text = ($out -join "`n"); Order = $leaves }
    }
    $t = New-Tree 'refused' $true
    $r = Invoke-Order $t
    Yes 'B1 a keyed order that Fish.esm goes in ahead of stops without -KeepWorldMove' ($r.Code -ne 0 -and $r.Text -match 'STOP\. ccBGSSSE001-Fish\.esm goes in ahead of plugins the world already holds' -and $r.Text -match '-KeepWorldMove')
    Yes 'B1   naming each plugin that moves and its new index' ($r.Text -match 'A\.esm\s+full index 0x05 to 0x06' -and $r.Text -match 'C\.esp\s+full index 0x07 to 0x08')
    Yes 'B1   and writing no order' ($null -eq $r.Order)
    $t = New-Tree 'kept' $true
    $r = Invoke-Order $t @('-KeepWorldMove')
    if ($r.Code -ne 0) { Write-Host $r.Text }
    Yes 'B2 with -KeepWorldMove the order is written' ($r.Code -eq 0 -and $null -ne $r.Order)
    Same 'B2   Fish.esm after the masters, every other plugin where it was' $r.Order ($masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp', 'Light.esp', 'C.esp'))
    Yes 'B2   and it says the world is kept' ($r.Text -match '-KeepWorldMove: the world is kept')
    $t = New-Tree 'no-record' $false
    $r = Invoke-Order $t @('-KeepWorldMove')
    Yes 'B3 with no records\creation-plugins.json it is refused as before, even with -KeepWorldMove' ($r.Code -ne 0 -and $r.Text -match 'cannot go on the end of an order the world is already keyed to' -and $null -eq $r.Order)
    $t = New-Tree 'new-order' $true
    $r = Invoke-Order $t @('-NewOrder')
    Yes 'B4 -NewOrder, for a wiped world, is untouched: the game''s order, no -KeepWorldMove asked' ($r.Code -eq 0 -and (@($r.Order) -join '|') -eq (($masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp', 'Light.esp', 'C.esp')) -join '|') -and $r.Text -notmatch '-KeepWorldMove:')

    # ---- C. the records ------------------------------------------------------------
    Write-Host ''
    Write-Host 'C. the records'
    . (Join-Path $Repo 'scripts\mods\CreationPlugins.ps1')
    $lo = @(([IO.File]::ReadAllText((Join-Path $Repo 'records\load-order.json')) | ConvertFrom-Json).loadOrder)
    $cp = [IO.File]::ReadAllText((Join-Path $Repo 'records\collection-plugins.json')) | ConvertFrom-Json
    if ($repoRecord) {
        $rows = @(Read-ThornswoodCreationPlugins $Repo)
        Same 'C1 records\creation-plugins.json names ccBGSSSE001-Fish.esm and nothing else (Patrick, 14 Dec 2026)' @($rows.Name) @($fish)
        $files = [IO.File]::ReadAllText((Join-Path $Repo 'records\skyrim-files.json')) | ConvertFrom-Json
        $sf = $files.files.PSObject.Properties["Data\$fish"].Value
        Yes 'C2 at the bytes and sha1 records\skyrim-files.json gives the game''s own copy' ($null -ne $sf -and [int64]$sf.bytes -eq $rows[0].Size -and [string]$sf.sha1 -eq $rows[0].Sha1)
        $cp = [IO.File]::ReadAllText((Join-Path $Repo 'records\collection-plugins.json')) | ConvertFrom-Json
        $cpr = @($cp.plugins | Where-Object { $_.name -eq $fish })
        Yes 'C3 records\collection-plugins.json holds the same bytes, which the deploys and the Last plugin are held to' ($cpr.Count -eq 1 -and [int64]$cpr[0].size -eq $rows[0].Size -and [string]$cpr[0].sha256 -eq $rows[0].Sha256)
        $lo = @(([IO.File]::ReadAllText((Join-Path $Repo 'records\load-order.json')) | ConvertFrom-Json).loadOrder)
        Yes 'C4 records\load-order.json has it at position 6, straight after the masters' ($lo[5] -eq $fish -and (($lo[0..4]) -join '|') -eq ($masters5 -join '|') -and $lo[6] -eq '_ResourcePack.esl')
        $chk = @(& pwsh -NoProfile -File (Join-Path $Repo 'scripts\mods\Set-LoadOrder.ps1') -Check 2>&1 | ForEach-Object { "$_" })
        Yes 'C5 and it is the order Set-LoadOrder.ps1 gives' ($LASTEXITCODE -eq 0)
        $survival = 'ccQDRSSE001-SurvivalMode.esl'
        Yes 'C6 ccQDRSSE001-SurvivalMode.esl loads nowhere: not in the record, the order or collection-plugins.json' (
            -not @($rows | Where-Object { $_.Name -eq $survival }).Count -and $lo -notcontains $survival -and -not @($cp.plugins | Where-Object { $_.name -eq $survival }).Count)
        $local = 'C:\Thornswood\Game\Skyrim.ccc'
        if (Test-Path -LiteralPath $local) {
            $lines = @(Get-Content -LiteralPath $local | ForEach-Object { $_.Trim() } | Where-Object { $_ })
            $at = @($rows | ForEach-Object { [Array]::IndexOf($lines, $_.Name) })
            Yes 'C7 the record is in Skyrim.ccc''s order, every name on a line of this machine''s copy' (-not ($at -contains -1) -and ((@($at) -join ',') -eq (@($at | Sort-Object) -join ',')))
        } else { Skip 'C7 the record is in Skyrim.ccc''s order (this machine has no C:\Thornswood\Game\Skyrim.ccc)' }
    } else {
        # Before the pull request that names the plugins: nothing moves.
        Yes 'C0 with no plugin in records\creation-plugins.json yet, nothing goes in ahead: load-order.json''s sixth is _ResourcePack.esl' ($lo[5] -eq '_ResourcePack.esl' -and -not @($lo | Where-Object { $_ -match '^cc[a-z]{3}sse\d{3}-' }).Count)
        $chk = @(& pwsh -NoProfile -File (Join-Path $Repo 'scripts\mods\Set-LoadOrder.ps1') -Check 2>&1 | ForEach-Object { "$_" })
        Yes 'C0   and it is the order Set-LoadOrder.ps1 gives' ($LASTEXITCODE -eq 0)
    }
    # The content order in a scratch copy: a revision that adds a plugin keeps
    # it on the end, and the record's plugin goes after the masters.
    $root = Join-Path $Scratch 'content'
    foreach ($f in 'scripts/mods/Set-LoadOrder.ps1', 'scripts/mods/ContentPaths.ps1', 'scripts/mods/CreationPlugins.ps1', 'scripts/release/RecordShape.ps1', 'scripts/release/Read-JsonFile.ps1') {
        Put (Join-Path $root $f) ([IO.File]::ReadAllText((Join-Path $Repo $f)))
    }
    . (Join-Path $root 'scripts/mods/ContentPaths.ps1')
    $three = $masters5 + @('_ResourcePack.esl', 'A.esm', 'B.esp', 'Thornswood-Content.esp', 'Thornswood-Last.esp')
    Put (Join-Path $root 'records/load-order.json') (Format-ThornswoodLoadOrderRecord -Slug abc -Revision 3 -Order $three)
    Put (Join-Path $root 'records/collection.json') '{"collection":"abc","revision":4,"plugins":[{"name":"A.esm","master":true},{"name":"B.esp","master":false},{"name":"New.esp","master":false}]}'
    Put (Join-Path $root 'records/collection-plugins.json') ('{"version":1,"collection":"abc","revision":4,"plugins":[{"name":"A.esm","size":12,"sha256":"' + ('0' * 64) + '"},{"name":"B.esp","size":12,"sha256":"' + ('0' * 64) + '"},{"name":"New.esp","size":12,"sha256":"' + ('0' * 64) + '"}]}')
    Copy-Item -LiteralPath $fixtureRecord -Destination (Join-Path $root 'records\creation-plugins.json')
    $co = Get-ThornswoodContentOrder -Repo $root
    Same 'C8 the content order: Fish.esm after the masters, the revision''s new plugin on the end of the rest' $co.Names ($masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp', 'Thornswood-Content.esp', 'New.esp', 'Thornswood-Last.esp'))
    Put (Join-Path $root 'records/collection-plugins.json') ('{"version":1,"collection":"abc","revision":4,"plugins":[{"name":"A.esm","size":12,"sha256":"' + ('0' * 64) + '"},{"name":"B.esp","size":12,"sha256":"' + ('0' * 64) + '"}]}')
    Yes 'C8 a plugin the record names before its revision is published stays out of the content order' ((Get-ThornswoodContentOrder -Repo $root).Names -notcontains 'New.esp')
    Remove-Item -LiteralPath (Join-Path $root 'records\creation-plugins.json')
    $co2 = Get-ThornswoodContentOrder -Repo $root
    Yes 'C9 without the record nothing goes in ahead' ($co2.Names -notcontains $fish -and $co2.Names[5] -eq '_ResourcePack.esl')

    # ---- D. the release's lists ----------------------------------------------------
    Write-Host ''
    Write-Host 'D. Ship-Rules.ps1'
    . (Join-Path $Repo 'scripts\release\Ship-Rules.ps1')
    $mv = Join-Path $Scratch 'feed'
    $order = $masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp')
    Put (Join-Path $mv 'game\data\last-plugin.json') (([ordered]@{ loadOrder = $order } | ConvertTo-Json))
    Copy-Item -LiteralPath $fixtureRecord -Destination (Join-Path (New-Item -ItemType Directory -Force -Path (Join-Path $mv 'records')).FullName 'creation-plugins.json')
    $prevP = Join-Path $mv 'prev-plugins.txt'; $prevL = Join-Path $mv 'prev-loadorder.txt'
    Put $prevP "# list`r`n*A.esm`r`n*B.esp`r`n"
    Put $prevL ("# list`r`n" + (($masters5 + @('_ResourcePack.esl', 'A.esm', 'B.esp')) -join "`r`n") + "`r`n")
    $lists = New-ShipFeedMoveLists $mv $prevP $prevL (Join-Path $mv 'out')
    $pl = @([IO.File]::ReadAllLines($lists.Plugins) | Where-Object { $_ -and -not $_.StartsWith('#') })
    $ll = @([IO.File]::ReadAllLines($lists.LoadOrder) | Where-Object { $_ -and -not $_.StartsWith('#') })
    Yes 'D1 plugins.txt enables Fish.esm, so the launcher keeps it in Thornswood''s folder' ($pl -contains "*$fish")
    Same 'D2 loadorder.txt has it after the masters, with what the game loads on its own' $ll ($masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp', 'Thornswood-Last.esp'))
    $enabled = @($pl | ForEach-Object { $_.TrimStart('*') })
    $server = $order + 'Thornswood-Last.esp'
    $fo = Get-ShipFeedOrderProblem $server $enabled @($fish)
    Yes 'D3 the order check passes the server''s order, reading Fish.esm with what the game loads first' (-not $fo.Problem -and ((@($fo.Ccc) -join '|') -eq "$fish|_ResourcePack.esl"))
    $fo2 = Get-ShipFeedOrderProblem $server $enabled
    Yes 'D4 told nothing of it, the check would read Fish.esm where the list puts it and refuse' ([bool]$fo2.Problem)

    # ---- E. the world check ----------------------------------------------------------
    Write-Host ''
    Write-Host 'E. Test-WorldByPlugin.js'
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $node) { Yes 'node is on this machine, which the world check needs' $false; throw 'no node' }
    $W = Join-Path $Scratch 'world'
    $was = $masters5 + @('_ResourcePack.esl', 'Water.esm', 'JKs Skyrim.esp', 'Beards.esp', 'Sword.esp')
    $now = $masters5 + @($fish, '_ResourcePack.esl', 'Water.esm', 'JKs Skyrim.esp', 'Beards.esp', 'Sword.esp')
    Put (Join-Path $W 'was.json') (@{ loadOrder = $was; light = @('_ResourcePack.esl', 'Beards.esp') } | ConvertTo-Json)
    Put (Join-Path $W 'now.json') (@{ loadOrder = $now; light = @('_ResourcePack.esl', 'Beards.esp') } | ConvertTo-Json)
    $js = @'
'use strict';
const fs = require('fs'), path = require('path');
const [repo, W, mode] = process.argv.slice(2);
const C = require(path.join(repo, 'scripts', 'deploy', 'Test-WorldByPlugin.js'));
const was = C.readOrder(path.join(W, 'was.json')), now = C.readOrder(path.join(W, 'now.json'));
const out = [];
function yes(what, cond) { out.push((cond ? 'PASS  ' : 'FAIL  ') + what); }
// The world as World.ps1 exports it: a file name and its document.
function asFiles(list) { return list.map((d) => ({ name: d.formDesc, doc: d })); }
// A keyed world: a character, a chest from a plugin that moves, a dropped
// bottle. Every id a plugin owns is a descriptor, as StableIds writes it.
const forms = [
  { formDesc: 'abc', baseDesc: '7:Skyrim.esm', worldOrCellDesc: '3c:Skyrim.esm', profileId: 1909688825,
    inv: { entries: [ { baseId: '801:Sword.esp', count: 1, poisonId: '1d4:JKs Skyrim.esp', poisonCount: 2 },
                      { baseId: 'made', count: 1, made: { effects: [ { effectId: '900:Water.esm' } ] } },
                      { baseId: 'f:Skyrim.esm', count: 120 } ] },
    equipmentDump: { inv: { entries: [ { baseId: '801:Sword.esp', count: 1, worn: true } ] }, rightSpell: '12fcd:Skyrim.esm' },
    learnedSpells: ['a26e3:JKs Skyrim.esp', '12fcd:Skyrim.esm'],
    appearanceDump: { raceId: '13746:Skyrim.esm', headpartIds: ['812:Beards.esp', '804:Water.esm'], headTextureSetId: 0 },
    spawnPoint: { cellOrWorldDesc: '3c:Skyrim.esm' },
    dynamicFields: { thornswoodDoor: { door: '1f00:JKs Skyrim.esp', cell: '2f00:JKs Skyrim.esp', at: 1781000000000 },
                     thornswoodMerchant: { stock: [ { baseId: '801:Sword.esp', count: 2, entry: { baseId: '801:Sword.esp', count: 2 } } ] },
                     thornswoodRepairView: { rows: [ { base: encodeURIComponent('801:Sword.esp'), nth: 0 } ] },
                     thornswoodNear: { ids: [4278190081] } } },
  { formDesc: '5a00:Water.esm', baseDesc: '5b00:Water.esm', worldOrCellDesc: '2f00:JKs Skyrim.esp', isOpen: true,
    inv: { entries: [ { baseId: '801:Sword.esp', count: 3 } ] } },
];
const registers = [
  { name: 'private/merchant-ledger.json', doc: { traders: { 'abc': { stock: [ { baseId: '801:Sword.esp', count: 1 } ] } } } },
  { name: 'private/property.json', doc: { claims: { '1f00:JKs Skyrim.esp': { holder: 1909688825, deed: 3 } }, at: 1781000000 } },
  { name: 'private/furniture.json', doc: { pieces: [ { ref: 4278190337, base: '5b00:Water.esm', cell: '2f00:JKs Skyrim.esp' } ] } },
  { name: 'private/thalmor-patrol-slots.json', doc: { roads: { r1: { '0': 'ff000103' } } } },
  { name: 'private/beds.json', doc: { guests: { 'x': { '1909688825': { by: 1909688825, at: 1781000000000 } } } } },
];
if (mode === 'clean') {
  const r = C.scan(asFiles(forms), registers, was, now, []);
  yes('E1 the keyed world and its registers pass the check: ' + r.descs + ' descriptors, ' + r.kept + ' raw numbers that name the same record either way', r.stops.length === 0);
  if (r.stops.length) { r.stops.forEach((s) => out.push('      ' + s)); }
  yes('E2 it finds the moved plugins the world names: Water.esm, JKs Skyrim.esp and Sword.esp', ['Water.esm', 'JKs Skyrim.esp', 'Sword.esp'].every((p) => r.follows.get(p) > 0) && !r.follows.has('Beards.esp'));
  // The translation: every descriptor the engine reads comes back as the same
  // record under the new order, at its new id.
  let checked = 0, movedIds = 0, bad = [];
  for (const f of forms) {
    const a = C.decodeForm(f, was), b = C.decodeForm(f, now);
    (function cmp(x, y, where, key) {
      if (Array.isArray(x)) { x.forEach((v, i) => cmp(v, y[i], where + '[' + i + ']', key)); return; }
      if (x && typeof x === 'object') { Object.keys(x).forEach((k) => cmp(x[k], y[k], where + '.' + k, k)); return; }
      if (typeof x !== 'number' || !/(Id|Ids|Spell|Spells|Enchantments)$/.test(key || '')) { return; }
      checked++;
      const ra = C.ownerOf(x, was), rb = C.ownerOf(y, now);
      if (x !== y) { movedIds++; }
      if (!!ra !== !!rb || (ra && (ra.plugin !== rb.plugin || ra.local !== rb.local))) { bad.push(where + ' ' + x.toString(16) + ' ' + y.toString(16)); }
    })(a, b, 'form ' + f.formDesc, '');
  }
  yes("E3 the engine's reading: " + checked + ' saved ids, every one the same record under the new order (none lost, none mis-pointed)', checked >= 12 && bad.length === 0);
  yes('E4   and ' + movedIds + ' of them are at another id: 801:Sword.esp was ' + C.idOfDesc('801:Sword.esp', was).toString(16) + ' and is ' + C.idOfDesc('801:Sword.esp', now).toString(16), movedIds >= 6 && C.idOfDesc('801:Sword.esp', now) === C.idOfDesc('801:Sword.esp', was) + 0x01000000);
  yes('E5   a light plugin and a base master stay where they were', C.idOfDesc('812:Beards.esp', now) === C.idOfDesc('812:Beards.esp', was) && C.idOfDesc('13746:Skyrim.esm', now) === 0x13746);
  // The gamemode's own packIds, with an engine on each order.
  const helpers = require(path.join(repo, 'tests', 'fixtures', 'form-desc-helpers'));
  const packed = new Function(helpers + 'return { packIds: packIds };')();
  function engine(order) {
    const enc = (id) => { const o = C.ownerOf(id, order); return o ? o.local.toString(16) + ':' + o.plugin : id; };
    return {
      encodeInventory(inv) { return { entries: inv.entries.map((e) => Object.assign({}, e, { baseId: typeof e.baseId === 'number' ? enc(e.baseId) : e.baseId })) }; },
      decodeInventory(inv) { return { entries: inv.entries.map((e) => Object.assign({}, e, { baseId: typeof e.baseId === 'string' ? C.idOfDesc(e.baseId, order) : e.baseId })) }; },
    };
  }
  const ledger = { stock: [ { baseId: C.idOfDesc('801:Sword.esp', was), count: 2 }, { baseId: C.idOfDesc('a26e3:JKs Skyrim.esp', was), count: 1 } ] };
  const kept = packed.packIds(engine(was), ledger, 'out', 'a ledger');
  const back = packed.packIds(engine(now), kept, 'in', 'a ledger');
  yes("E6 the gamemode's packIds: a ledger kept under the old order reads back under the new as the same records",
    back.stock.every((s, i) => { const a = C.ownerOf(ledger.stock[i].baseId, was), b = C.ownerOf(s.baseId, now); return a && b && a.plugin === b.plugin && a.local === b.local && s.baseId !== ledger.stock[i].baseId; }));
} else {
  const r0 = C.scan(asFiles(forms), registers.concat([{ name: 'private/old-cargo.json', doc: { entries: [ { baseId: C.idOfDesc('801:Sword.esp', was), count: 1 } ] } }]), was, now, []);
  yes('E7 a raw id of a plugin that moves, in a register, stops the check, naming it', r0.stops.some((s) => /old-cargo\.json\.entries\[0\]\.baseId is the raw id 07000801, 801:Sword\.esp before the move and 801:JKs Skyrim\.esp after it/.test(s)));
  const f1 = JSON.parse(JSON.stringify(forms)); f1[1].inv.entries[0].baseId = C.idOfDesc('1:Skyrim.esm', was) || 1;
  const r1 = C.scan(asFiles(f1), [], was, now, []);
  yes("E8 a raw id in a saved form's own fields stops it, even a base master's: the engine refuses it at start", r1.stops.some((s) => /refuses a raw id/.test(s)));
  const r2 = C.scan(asFiles(forms), [{ name: 'private/x.json', doc: { refId: ((was.full.length) << 24 | 0x812) >>> 0 } }], was, now, []);
  yes('E9 a raw id no plugin owned before and one owns after stops it', r2.stops.some((s) => /nothing before the move/.test(s)));
  const f3 = JSON.parse(JSON.stringify(forms)); f3[0].learnedSpells.push('800:Gone.esp');
  const r3 = C.scan(asFiles(f3), [], was, now, []);
  yes('E10 a descriptor of a plugin neither loaded nor forgotten stops it', r3.stops.some((s) => /Gone\.esp/.test(s)));
  const r4 = C.scan(asFiles(f3), [], was, now, ['Gone.esp']);
  yes('E11 and passes once forgetPlugins names that plugin', r4.stops.length === 0);
  const r5 = C.scan(asFiles(forms), [{ name: 'private/y.json', doc: { baseId: 0x0001a26f, guard: 'ff000abc', '0001a26f': 1 } }], was, now, []);
  yes('E12 a raw base master id in a register names the same record either way and is let be', r5.stops.length === 0 && r5.kept >= 2);
  // #9874: a character's number and an old needs record's weather look like
  // raw ids of a plugin that moves. 0x07000801 is Sword.esp's before the move.
  const sword = C.idOfDesc('801:Sword.esp', was);
  const f6 = JSON.parse(JSON.stringify(forms));
  f6[0].profileId = sword;
  f6[0].dynamicFields.thornswoodSocialView = { letterTo: [ { pid: sword } ], owner: { profileId: sword } };
  f6[0].dynamicFields.thornswoodNeeds = { sky: sword.toString(16).padStart(8, '0') };
  const eight = '13230601';   // a character's number in decimal, eight digits
  const wide = C.makeOrder(was.all.concat(Array.from({ length: 24 }, (x, i) => 'Pad' + i + '.esp')), (n) => (was.at.get(n.toLowerCase()) || {}).light);
  const wideNow = C.makeOrder(now.all.concat(Array.from({ length: 24 }, (x, i) => 'Pad' + i + '.esp')), (n) => (now.at.get(n.toLowerCase()) || {}).light);
  const r6 = C.scan(asFiles(f6), [{ name: 'private/characters.json', doc: { who: { [eight]: { name: 'A' } } } },
    { name: 'private/x.json', doc: { guests: { [eight]: 1 }, by: eight, masterPid: sword } }], wide, wideNow, []);
  yes("E15 a character's number is no form id, under a key that names a person or as somebody the registers know", r6.stops.length === 0 && r6.people >= 7);
  if (r6.stops.length) { r6.stops.forEach((s) => out.push('      ' + s)); }
  yes('E16 a weather an old needs record kept as a bare number is counted apart', r6.skies === 1);
  const r7 = C.scan(asFiles(forms), [{ name: 'private/x.json', doc: { guests: { [eight]: 1 } } }], wide, wideNow, []);
  yes('E17 the same eight digits nobody is known by still stop it', r7.stops.some((s) => /key 13230601 is the raw id 13230601/.test(s)));
  const f8 = JSON.parse(JSON.stringify(forms)); f8[0].dynamicFields.thornswoodOther = { sky: '07000801', grid: sword };
  const r8 = C.scan(asFiles(f8), [], was, now, []);
  yes('E18 and so does a bare number anywhere else, or under a word that only ends like one', r8.stops.length === 2);
  // #9569: a form that is itself a forgotten plugin's. The engine drops it
  // whole or moves the character, and refuses only a character with no place
  // left when the server names no start point (StableIds, skymp 467).
  const own = [
    { formDesc: 'a1:Gone.esp', baseDesc: 'b1:Gone.esp', worldOrCellDesc: 'c1:Gone.esp', inv: { entries: [ { baseId: '800:Gone.esp', count: 1 } ] } },
    { formDesc: 'ff000900', baseDesc: 'd1:Gone.esp', worldOrCellDesc: '3c:Skyrim.esm' },
    { formDesc: '30:Skyrim.esm', baseDesc: '30:Skyrim.esm', worldOrCellDesc: '3c:Skyrim.esm', templateChain: [ 'e1:Gone.esp' ] },
    { formDesc: '20:Skyrim.esm', baseDesc: '20:Skyrim.esm', worldOrCellDesc: 'c1:Gone.esp' },
  ];
  const r9 = C.scan(asFiles(own), [], was, now, []);
  yes('E19 a form of a plugin neither loaded nor forgotten still stops it', r9.stops.length > 0 && r9.forgets.length === 0);
  const r10 = C.scan(asFiles(own), [], was, now, ['Gone.esp']);
  yes('E20 a forgotten plugin\'s own form, one made on its base, one templated on it and one in its cell are each dropped, said once', r10.stops.length === 0 && r10.forgets.length === 4 && r10.forgets.every((s) => /is dropped with all it held/.test(s)));
  const person = (cell, spawn) => ({ formDesc: 'ff000801', baseDesc: '7:Skyrim.esm', profileId: 42, worldOrCellDesc: cell, spawnPoint_cellOrWorldDesc: spawn });
  const r11 = C.scan(asFiles([ person('c2:Gone.esp', '3c:Skyrim.esm') ]), [], was, now, ['Gone.esp']);
  yes('E21 a character in a forgotten cell is put at their spawn point', r11.stops.length === 0 && r11.forgets.length === 1 && /their spawn point/.test(r11.forgets[0]));
  const r12 = C.scan(asFiles([ person('c2:Gone.esp', 'c1:Gone.esp') ]), [], was, now, ['Gone.esp']);
  yes('E22 a character whose spawn point is gone too stops it when no start point is given', r12.stops.some((s) => /no start point was given/.test(s)));
  const r13 = C.scan(asFiles([ person('c2:Gone.esp', 'c1:Gone.esp') ]), [], was, now, ['Gone.esp'], { start: true });
  yes('E23 and is put at the start point when the server names one', r13.stops.length === 0 && r13.forgets.length === 2);
}
console.log(out.join('\n'));
'@
    $jsFile = Join-Path $W 'check.js'
    Put $jsFile $js
    foreach ($mode in 'clean', 'bad') {
        $lines = @(& $node $jsFile $Repo $W $mode 2>&1 | ForEach-Object { "$_" })
        foreach ($l in $lines) {
            if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
            elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
            else { Write-Host $l }
        }
        if (-not @($lines | Where-Object { $_ -match '^(PASS|FAIL)  ' }).Count) { Yes "the world check's $mode part ran" $false }
    }
    # The command line, over a world laid out the way World.ps1 reads one out.
    $forms = Join-Path $W 'changeForms'
    Put (Join-Path $forms 'a.json') '{"formDesc":"abc","inv":{"entries":[{"baseId":"801:Sword.esp","count":1}]},"learnedSpells":["a26e3:JKs Skyrim.esp"]}'
    Put (Join-Path $W 'private\stalls.json') '{"lines":[{"goods":{"baseId":"801:Sword.esp","count":1}}]}'
    $said = @(& $node (Join-Path $Repo 'scripts\deploy\Test-WorldByPlugin.js') --was (Join-Path $W 'was.json') --now (Join-Path $W 'now.json') --forms $forms --private (Join-Path $W 'private') 2>&1 | ForEach-Object { "$_" })
    $rc = $LASTEXITCODE
    Yes 'E13 the command passes a clean world, saying what moves and what follows' ($rc -eq 0 -and ($said -join "`n") -match "INSERTED $([regex]::Escape($fish)) at index 0x5" -and ($said -join "`n") -match 'MOVE Sword\.esp full 0x7 to 0x8' -and ($said -join "`n") -match 'FOLLOWS Sword\.esp: 2 kept descriptor\(s\), e\.g\. .* read as 07000801 before and 08000801 after' -and ($said -join "`n") -match 'KEEP-THE-WORLD CHECK PASSED')
    Put (Join-Path $W 'private\cargo.json') ('{"entries":[{"baseId":' + [uint32]0x07000801 + ',"count":1}]}')
    $said = @(& $node (Join-Path $Repo 'scripts\deploy\Test-WorldByPlugin.js') --was (Join-Path $W 'was.json') --now (Join-Path $W 'now.json') --forms $forms --private (Join-Path $W 'private') 2>&1 | ForEach-Object { "$_" })
    $rc = $LASTEXITCODE
    Yes 'E14 and fails, exit 1, on a register that kept a raw id of a plugin that moves' ($rc -eq 1 -and ($said -join "`n") -match 'STOP private/cargo\.json\.entries\[0\]\.baseId is the raw id 07000801, 801:Sword\.esp before the move and 801:JKs Skyrim\.esp after it' -and ($said -join "`n") -match 'KEEP-THE-WORLD CHECK FAILED')

    # ---- F. the rehearsal --------------------------------------------------------------
    Write-Host ''
    Write-Host 'F. Rehearse-OnBox.ps1 -KeepWorldMove'
    $rt = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\vps\Rehearse-OnBox.ps1'))
    $i7 = [regex]::Match($rt, 'Invoke-Check \$json\r?\n').Index; $iMove = $rt.IndexOf('if ($KeepWorldMove) {'); $iFin = $rt.LastIndexOf("`nfinally {")  # the whole run's own clean up, not the copy's
    Yes 'F1 the move runs only after the first character check passed, and before the clean up' ($i7 -gt 0 -and $iMove -gt $i7 -and $iMove -lt $iFin)
    $iCheck = $rt.IndexOf('Test-WorldByPlugin.js', $iMove); $iStart = $rt.IndexOf('Start-Rehearsal -Own', $iMove)
    Yes 'F2 the world check runs on the restored copy before node starts on the new order, and must pass' ($iCheck -gt $iMove -and $iStart -gt $iCheck -and $rt.IndexOf('KEEP-THE-WORLD CHECK PASSED', $iMove) -gt 0)
    Yes 'F3 the new order is made by the one rule, -Insert of the record''s plugins' ($rt -match 'Get-ThornswoodServerOrder \(@\(\$names\) \+ \$new\) \(@\(\$creation\) \+ ''_ResourcePack\.esl''\) \$kinds \$names \$creation')
    $verb = ([IO.File]::ReadAllText((Join-Path $Repo 'scripts\vps\gate\verbs.json')) | ConvertFrom-Json).verbs.'Rehearse-Restore'
    $needs = @('scripts/deploy/Test-WorldByPlugin.js', 'scripts/mods/CreationPlugins.ps1') + @(if ($repoFile) { 'records/creation-plugins.json' })
    $lacks = @($needs | Where-Object { $verb.reads -notcontains $_ })
    Yes 'F4 the gate''s Rehearse-Restore takes -KeepWorldMove and sends what it reads' ($verb.params.KeepWorldMove -eq 'switch' -and -not $lacks.Count)
    $rx = [string]$verb.params.Insert
    Yes 'F5 and -Insert, held to Creation Club names, comma apart' ('ccBGSSSE001-Fish.esm' -cmatch $rx -and 'ccBGSSSE001-Fish.esm,ccQDRSSE001-SurvivalMode.esl' -cmatch $rx -and 'Other.esm' -cnotmatch $rx -and 'ccBGSSSE001-Fish.esm Other.esm' -cnotmatch $rx)
    # Set-RehearsalMove itself, lifted out of the script, on a server folder
    # laid out the way the rehearsal restores one. ServerOrder.ps1 again, as
    # the script loads it: ContentPaths.ps1 (C) has a function of the same
    # name for the content build's order.
    . (Join-Path $Repo 'scripts\deploy\ServerOrder.ps1')
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $Repo 'scripts\vps\Rehearse-OnBox.ps1'), [ref]$null, [ref]$null)
    foreach ($fn in 'Fail', 'Set-RehearsalMove') {
        $def = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fn }, $true) | Select-Object -First 1
        . ([scriptblock]::Create($def.Extent.Text))
    }
    # The store of the game's own files and the records the files are held
    # to, planted: the plugin and its archive at bytes of the harness's own,
    # the records naming those bytes, in a scratch repository the lifted
    # function reads as its $Repo.
    . (Join-Path $Repo 'scripts\mods\OnBox.ps1')
    . (Join-Path $Repo 'scripts\mods\CreationPlugins.ps1')
    $bsa = 'ccBGSSSE001-Fish.bsa'
    $gameStore = Join-Path $Scratch 'gamedata'
    $ThornswoodGameArchiveStore = $gameStore
    $cre = Join-Path $gameStore $ThornswoodCreationFolder
    $good = Join-Path $Scratch 'good-fish'
    New-Plugin $good $fish 0x81 $masters5
    Put (Join-Path $good $bsa) 'the fish archive, strings and meshes'
    function New-FakeRepo([string]$dir, [bool]$named) {
        $esm = Join-Path $good $fish; $arc = Join-Path $good $bsa
        $files = [ordered]@{}
        $files["Data\$fish"] = [ordered]@{ bytes = (Get-Item $esm).Length; sha1 = (Get-ThornswoodCreationHash $esm 'sha1') }
        $files["Data\$bsa"] = [ordered]@{ bytes = (Get-Item $arc).Length; sha1 = (Get-ThornswoodCreationHash $arc 'sha1') }
        Put (Join-Path $dir 'records\skyrim-files.json') ([ordered]@{ build = '1.6.1170'; files = $files } | ConvertTo-Json -Depth 5)
        $rows = @(if ($named) { [ordered]@{ name = $fish; size = (Get-Item $esm).Length; sha256 = (Get-ThornswoodCreationHash $esm 'sha256'); sha1 = (Get-ThornswoodCreationHash $esm 'sha1') } })
        Put (Join-Path $dir 'records\creation-plugins.json') ([ordered]@{ version = 1; what = 'a harness fixture'; plugins = $rows } | ConvertTo-Json -Depth 5)
        return $dir
    }
    $fakeInsert = New-FakeRepo (Join-Path $Scratch 'repo-insert') $false
    $fakeNamed = New-FakeRepo (Join-Path $Scratch 'repo-named') $true
    function Invoke-Move([string]$folder, [string]$repoAt, [string]$insertAs) {
        $Repo = $repoAt; $Insert = $insertAs
        try { return @(Set-RehearsalMove $folder) } catch { return @('THREW ' + "$_") }
    }
    $srv = Join-Path $Scratch 'rehearsal'
    $sd = Join-Path $srv 'data'
    foreach ($m in $masters5) { New-Plugin $sd $m 0x1 }
    New-Plugin $sd '_ResourcePack.esl' 0x201; New-Plugin $sd 'A.esm' 0x1; New-Plugin $sd 'B.esp' 0x0; New-Plugin $sd 'Light.esp' 0x200
    $before = @($masters5 + @('_ResourcePack.esl', 'A.esm', 'B.esp', 'Light.esp') | ForEach-Object { $_ })
    Put (Join-Path $srv 'server-settings.json') ([ordered]@{ dataDir = 'data'; loadOrder = $before; forgetPlugins = @() } | ConvertTo-Json)
    $noFish = { -not (Test-Path -LiteralPath (Join-Path $sd $fish)) -and -not (Test-Path -LiteralPath (Join-Path $sd $bsa)) -and -not (Test-Path -LiteralPath (Join-Path $srv 'server-settings.json.before-reorder')) }
    $said = Invoke-Move $srv $fakeInsert $fish
    Yes 'F6 a plugin the restored copy does not hold, and the store does not either, stops the rehearsal naming both files and Send-GameArchives.ps1' (
        ($said -join ' ') -match "ccBGSSSE001-Fish\.esm is not in the restored copy's .*does not hold ccBGSSSE001-Fish\.esm is not there; ccBGSSSE001-Fish\.bsa is not there\. Send them from Patrick's PC with scripts\\mods\\Send-GameArchives\.ps1" -and (& $noFish))
    New-Item -ItemType Directory -Force -Path $cre | Out-Null
    Put (Join-Path $cre $fish) 'another fish'
    Copy-Item -LiteralPath (Join-Path $good $bsa) -Destination $cre
    $said = Invoke-Move $srv $fakeInsert $fish
    Yes 'F6   and so does a store with other bytes, before either file is copied' (($said -join ' ') -match 'does not hold ccBGSSSE001-Fish\.esm is 12 bytes, the record says' -and (& $noFish))
    Copy-Item -LiteralPath (Join-Path $good $fish) -Destination $cre -Force
    $said = Invoke-Move $srv $fakeInsert $fish
    $afterOrder = @(([IO.File]::ReadAllText((Join-Path $srv 'server-settings.json')) | ConvertFrom-Json).loadOrder)
    Yes 'F7 from the store, the plugin and its archive go into the copy''s plugins folder, beside its Skyrim.esm, at the recorded bytes' (
        @($said | Where-Object { $_ -like "PLACED $fish from *sha1 *" }).Count -eq 1 -and @($said | Where-Object { $_ -like "PLACED $bsa from *" }).Count -eq 1 -and
        (Get-ThornswoodCreationHash (Join-Path $sd $fish) 'sha1') -eq (Get-ThornswoodCreationHash (Join-Path $good $fish) 'sha1') -and
        (Get-ThornswoodCreationHash (Join-Path $sd $bsa) 'sha1') -eq (Get-ThornswoodCreationHash (Join-Path $good $bsa) 'sha1'))
    Same 'F7   and the rehearsal writes the order the one rule gives, Fish.esm after the masters' $afterOrder ($masters5 + @($fish, '_ResourcePack.esl', 'A.esm', 'B.esp', 'Light.esp'))
    Same 'F7   keeping the order before for the world check, and saying what moved' (@(([IO.File]::ReadAllText((Join-Path $srv 'server-settings.json.before-reorder')) | ConvertFrom-Json).loadOrder) + @($said | Where-Object { $_ -like 'MOVED *' })) ($before + @('MOVED A.esm full 0x05 to 0x06', 'MOVED B.esp full 0x06 to 0x07'))
    $said = Invoke-Move $srv $fakeInsert $fish
    Yes 'F8 and on a server that already loads it, there is nothing to rehearse' (($said -join ' ') -match 'already loads ccBGSSSE001-Fish\.esm')
    # The copy as Restore-Server.ps1 leaves it: every entry a full path into
    # its own plugins folder, and the record naming the plugin.
    $srv2 = Join-Path $Scratch 'rehearsal-full'
    $pd2 = Join-Path $srv2 'plugins'
    foreach ($m in $masters5) { New-Plugin $pd2 $m 0x1 }
    New-Plugin $pd2 'A.esm' 0x1
    $fwd2 = $pd2.Replace('\', '/')
    Put (Join-Path $srv2 'server-settings.json') ([ordered]@{ dataDir = 'data'; loadOrder = @($masters5 + 'A.esm' | ForEach-Object { $fwd2 + '/' + $_ }) } | ConvertTo-Json)
    $said = Invoke-Move $srv2 $fakeNamed ''
    $order2 = @(([IO.File]::ReadAllText((Join-Path $srv2 'server-settings.json')) | ConvertFrom-Json).loadOrder)
    Yes 'F9 named by the record, it is held to the record''s sha256 and goes beside the copy''s Skyrim.esm, its entry written the way that one''s is' (
        @($said | Where-Object { $_ -like "PLACED $fish from *sha256 *" }).Count -eq 1 -and (Test-Path -LiteralPath (Join-Path $pd2 $fish)) -and (Test-Path -LiteralPath (Join-Path $pd2 $bsa)) -and
        -not (Test-Path -LiteralPath (Join-Path $srv2 "data\$fish")) -and $order2[5] -ceq ($fwd2 + '/' + $fish))
    # A copy whose Skyrim.esm is a server's: nothing goes there.
    $srv3 = Join-Path $Scratch 'rehearsal-pointing-out'
    $live = Join-Path $Scratch 'Thornswood-Server\plugins'
    foreach ($m in $masters5) { New-Plugin $live $m 0x1 }
    Put (Join-Path $srv3 'server-settings.json') ([ordered]@{ dataDir = 'data'; loadOrder = @($masters5 | ForEach-Object { $live.Replace('\', '/') + '/' + $_ }) } | ConvertTo-Json)
    $said = Invoke-Move $srv3 $fakeInsert $fish
    Yes 'F10 a copy whose Skyrim.esm is outside it stops, and nothing is copied into that server''s folder' (
        ($said -join ' ') -match 'outside .*a plugin put beside it would go into a server''s folder\. Nothing was copied' -and -not (Test-Path -LiteralPath (Join-Path $live $fish)) -and -not (Test-Path -LiteralPath (Join-Path $live $bsa)))

    # ---- G. Send-GameArchives.ps1 -Insert --------------------------------------------
    Write-Host ''
    Write-Host 'G. Send-GameArchives.ps1'
    $send = Join-Path $Repo 'scripts\mods\Send-GameArchives.ps1'
    $empty = Join-Path $Scratch 'empty-data'
    New-Item -ItemType Directory -Force -Path $empty | Out-Null
    $out = (& pwsh -NoProfile -File $send -Data $empty -Creations $empty -Insert $fish -VpsHost 127.0.0.1 -VpsUser nobody 2>&1 | Out-String)
    Yes 'G1 -Insert wants the plugin and its archive in the store''s Creation folder, and stops before the box when they are not there' (
        $LASTEXITCODE -ne 0 -and $out -match 'STOP  Creation\\ccBGSSSE001-Fish\.esm is not there' -and $out -match 'STOP  Creation\\ccBGSSSE001-Fish\.bsa is not there' -and $out -match 'nothing was sent' -and $out -notmatch 'On the box')
    Put (Join-Path $empty $fish) 'not the fish'
    $out = (& pwsh -NoProfile -File $send -Data $empty -Creations $empty -Insert $fish -VpsHost 127.0.0.1 -VpsUser nobody 2>&1 | Out-String)
    Yes 'G2 held to records\skyrim-files.json''s size and sha1, as the archives are' ($LASTEXITCODE -ne 0 -and $out -match 'STOP  Creation\\ccBGSSSE001-Fish\.esm is 12 bytes, the record says 1,425,176' -and $out -notmatch 'On the box')
    $out = (& pwsh -NoProfile -File $send -Data $empty -Insert 'Other.esm' -VpsHost 127.0.0.1 -VpsUser nobody 2>&1 | Out-String)
    Yes 'G3 a name that is not a Creation Club plugin''s is refused, nothing sent' ($LASTEXITCODE -ne 0 -and $out -match 'Other\.esm is not a Creation Club plugin''s name\. Nothing was sent' -and $out -notmatch 'On the box')
    $out = (& pwsh -NoProfile -File $send -Data $empty -Creations $empty -VpsHost 127.0.0.1 -VpsUser nobody 2>&1 | Out-String)
    if ($repoRecord) { Yes 'G4 without -Insert it sends the plugins the record names' ($out -match 'STOP  Creation\\ccBGSSSE001-Fish\.esm') }
    else { Yes 'G4 without -Insert, and with no plugin in the record, it wants no Creation Club file' ($out -notmatch 'Creation\\cc') }
    $sendText = [IO.File]::ReadAllText($send)
    Yes 'G5 they come from -Creations, else -Data, else the Steam copy''s Data' ($sendText.Contains('Get-SteamSkyrim') -and $sendText.Contains("`$want[`$ThornswoodCreationFolder + '\' + `$r.File]") -and $sendText.Contains("Algo = 'sha1'; Hash = `$r.Sha1"))

    # ---- H. CreationPlugins.ps1 ---------------------------------------------------------
    Write-Host ''
    Write-Host 'H. CreationPlugins.ps1'
    $rows = @(Get-ThornswoodCreationFiles $Repo @($fish))
    Yes 'H1 Fish.esm brings its archive, each at the bytes records\skyrim-files.json gives' (
        $rows.Count -eq 2 -and $rows[0].File -eq $fish -and $rows[0].Bytes -eq 1425176 -and $rows[0].Sha1 -eq '3bb605c3f110702790838c9d13a6490e5d5096a8' -and
        $rows[1].File -eq $bsa -and $rows[1].Bytes -eq 377675522 -and $rows[1].Sha1 -eq '2435b2895c8d60350306e5aa8af8c1521f9ea506')
    $threw = ''
    try { Get-ThornswoodCreationFiles $Repo @('ccXYZSSE999-None.esm') | Out-Null } catch { $threw = "$_" }
    Yes 'H2 a plugin records\skyrim-files.json does not have is refused' ($threw -match 'records\\skyrim-files\.json has no size and sha1 for Data\\ccXYZSSE999-None\.esm')
    $order = $masters5 + @($fish, 'A.esm')
    $s1 = Get-ThornswoodCreationSend $fakeNamed $order @{ 'Skyrim.esm' = 1 } $cre
    Yes 'H3 a server that lacks them is sent both, from the store' ((@($s1.Names) -join '|') -eq $fish -and (@($s1.Send | ForEach-Object { Split-Path -Leaf $_ }) -join '|') -eq "$fish|$bsa" -and @($s1.Changed).Count -eq 2)
    $there = @{ $fish = (Get-Item (Join-Path $good $fish)).Length; $bsa = (Get-Item (Join-Path $good $bsa)).Length }
    $s2 = Get-ThornswoodCreationSend $fakeNamed $order $there $cre
    Yes 'H4 a server that holds them at those sizes is sent nothing, and the plugin is still the record''s' ((@($s2.Names) -join '|') -eq $fish -and -not @($s2.Send).Count)
    $s3 = Get-ThornswoodCreationSend $fakeNamed ($masters5 + 'A.esm') @{} $cre
    Yes 'H5 an order that does not name it sends nothing' (-not @($s3.Names).Count -and -not @($s3.Send).Count)
    $threw = ''
    try { Get-ThornswoodCreationSend $fakeNamed $order @{} (Join-Path $Scratch 'no-store') | Out-Null } catch { $threw = "$_" }
    Yes 'H6 a store without them is refused, naming the files and Send-GameArchives.ps1' ($threw -match 'ccBGSSSE001-Fish\.esm is not there; ccBGSSSE001-Fish\.bsa is not there\. Send it from Patrick''s PC with scripts\\mods\\Send-GameArchives\.ps1')

    # ---- I. the deploys that place them -------------------------------------------------
    Write-Host ''
    Write-Host 'I. the deploys'
    foreach ($d in @(@{ F = 'scripts\deploy\Deploy-DevGamemode.ps1'; O = '$pluginNames' }, @{ F = 'scripts\deploy\Deploy-Server.ps1'; O = '$recordOrder' })) {
        $t = [IO.File]::ReadAllText((Join-Path $Repo $d.F))
        $iSend = $t.IndexOf('Get-ThornswoodCreationSend $repoRoot ' + $d.O + ' $thereAll (Join-Path $ThornswoodGameArchiveStore $ThornswoodCreationFolder)')
        $iFrom = $t.IndexOf('if ($FromRecord) {')
        $iAssert = $t.IndexOf('Assert-ThornswoodCollectionPlugins', $iSend)
        $iAdd = $t.IndexOf('$sendPlugins += @($creationSend.Send)')
        Yes ('I1 ' + (Split-Path -Leaf $d.F) + ' -FromRecord takes them from the store, held to their records, and sends them after the collection''s check') (
            $iFrom -gt 0 -and $iSend -gt $iFrom -and $iAssert -gt $iSend -and $iAdd -gt $iAssert -and $t.Contains('if (@($creationSend.Names) -contains $n) { continue }'))
    }
    $onBox = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\mods\OnBox.ps1'))
    Yes 'I2 the box''s content build links them from the store''s Creation folder when the recorded order names them (tests\test-2899-run-on-box.ps1 runs it)' ($onBox.Contains('`$storeCreation = Join-Path `$store ''$ThornswoodCreationFolder''') -and $ThornswoodCreationFolder -eq 'Creation')
    $so = [IO.File]::ReadAllText((Join-Path $Repo 'tools\DeployAgent\ServerOrder.cs')); $ag = [IO.File]::ReadAllText((Join-Path $Repo 'tools\DeployAgent\Agent.cs'))
    Yes 'I3 the deploy agent takes them from its game data store, held to the commit''s records (tools\DeployAgent.Tests runs it)' (
        $so.Contains('public const string CreationFolder = "Creation";') -and $so.Contains('static bool IsGame(string path, GameFile g)') -and $ag.Contains('ServerOrder.ReadCreation(creationDoc, skyrimDoc)') -and $ag.Contains('mayDrop, creation, srv.Env.GameData, ServerOrder.ReadStart(chargenDoc), since)'))
    $verbs = ([IO.File]::ReadAllText((Join-Path $Repo 'scripts\vps\gate\verbs.json')) | ConvertFrom-Json).verbs
    $lack = @()
    foreach ($v in 'Rehearse-Restore', 'Deploy-DevGamemode', 'Deploy-Server') {
        foreach ($f in 'records/creation-plugins.json', 'records/skyrim-files.json', 'scripts/mods/CreationPlugins.ps1', 'scripts/mods/OnBox.ps1') { if (@($verbs.$v.reads) -notcontains $f) { $lack += "$v $f" } }
    }
    Yes ('I4 the gate verbs that place them read the records and scripts they are held by' + $(if ($lack.Count) { ': not ' + ($lack -join ', ') } else { '' })) (-not $lack.Count)

    # ---- J. the page ---------------------------------------------------
    Write-Host ''
    Write-Host 'J. docs\LOAD-ORDER-MOVE.md'
    $page = [IO.File]::ReadAllText((Join-Path $Repo 'docs\LOAD-ORDER-MOVE.md'))
    $s3at = $page.IndexOf("`n3. "); $s4at = $page.IndexOf("`n4. "); $s7at = $page.IndexOf("`n7. "); $s8at = $page.IndexOf("`n8. ")
    $step3 = $page.Substring($s3at, $s4at - $s3at); $step7 = $page.Substring($s7at, $s8at - $s7at)
    Yes 'J1 step 3 sends them from Patrick''s PC with Send-GameArchives.ps1, into the store''s Creation folder' (
        $step3 -match 'From Patrick''s PC' -and $step3.Contains('Send-GameArchives.ps1 -Insert ccBGSSSE001-Fish.esm') -and $step3.Contains('C:\Thornswood-GameData\Creation') -and $page -notmatch 'own Skyrim install')
    Yes 'J2 step 7: "we supply Fish.esm" from each player''s own Steam copy, and no download carries it' (
        $step7.Contains('"we supply Fish.esm"') -and $step7 -match 'No\s+Thornswood download carries it' -and $step7 -match 'own Steam\s+copy' -and $step7 -match 'Nobody is turned away')
}
finally {
    Remove-Item -LiteralPath $Scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ('{0} passed, {1} failed' -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
