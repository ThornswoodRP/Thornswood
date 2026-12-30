<#
  test-2351-wipe-registers.ps1

      pwsh -NoProfile -File .\scripts\tests\test-2351-wipe-registers.ps1

  Issue #2351: scripts\ops\Wipe-Saves.ps1 moved only the world, the character
  cards, property.json and farm-claims.json, and left every newer register
  the gamemode keeps naming characters that no longer exist after a wipe:
  the offices in law.json, the beds, the embassy rolls (by form id, which
  the new world hands to new characters), the books, when each character
  last left, the take counts, the dungeon chests' record, and a list of
  deleted characters the server had not let go of yet.

  Wipe-Saves runs its steps on the VPS over ssh. This lifts the three it
  sends (the survey, the stop and the move) out of the real script, fills
  them in as the script does, and runs each under PowerShell 7, which is
  what runs them there since #5356, against a stand-in server folder in a
  scratch folder:

    - the list of what moves names every register that names a character,
      and leaves the mod menu choices and the merchant ledger
    - the survey counts the characters in characters.json, and only there
    - the move puts each one aside under its own name with the date, the
      dungeon ledger's mark included, and touches nothing else
    - the stop ends a process running from a server folder and says
      stopped, and the script stops with nothing moved while one still runs

  Nothing leaves this machine. The one process it starts is a node that
  waits, and it is ended before this finishes.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
$Script = Join-Path $Repo 'scripts\ops\Wipe-Saves.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Script, [ref]$tokens, [ref]$errors)
Yes 'Wipe-Saves.ps1 parses' ($errors.Count -eq 0)
$text = [IO.File]::ReadAllText($Script)

# ---- what moves ----------------------------------------------------------------
$assign = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and "$($n.Left)" -eq '$Moves' }, $true))
Yes 'there is one list of what moves, $Moves' ($assign.Count -eq 1)
$Moves = @()
if ($assign.Count -eq 1) { $Moves = @(& ([scriptblock]::Create($assign[0].Right.Extent.Text))) }
foreach ($n in 'world', 'private\characters.json', 'private\property.json', 'private\farm-claims.json',
               'private\law.json', 'private\beds.json', 'private\embassy.json', 'private\books.json', 'private\office.json', 'private\courts.json', 'private\college.json',
               'private\last-left.json', 'private\take-limit.json', 'private\trade-cargo.json', 'private\market-stalls.json', 'private\trade-carts.json',
               'private\dungeon-rewards-ledger.json', 'private\dungeon-rewards-ledger.initialized', 'private\dungeon-claims.json', 'private\deleted-characters.json',
               'private\deleted-characters.taken.json', 'private\deleted-characters.taking.json',
               'private\contracts.json', 'private\written-books', 'private\hold-economy.json', 'private\orchard-plots.json',
               'private\orchard-plots.json.initialized', 'private\thalmor-patrol-slots.json', 'private\cargo-pack-debits.json') {
    Yes "  it moves $n" ($Moves -contains $n)
}
Yes '  and leaves the mod menu choices and the merchant ledger' (-not ($Moves -contains 'private\mod-settings.json') -and -not ($Moves -contains 'private\merchant-ledger.json'))
Yes 'the survey and the move both read that list, and no second copy of it is written out' (
    ([regex]::Matches($text, '@\(\$movesLit\)')).Count -eq 2 -and ([regex]::Matches($text, "'world', 'private")).Count -eq 1)

# ---- the stamp, as server-log.js reads it (#5169) ---------------------------------
# server-log.js deletes a set-aside copy 30 days after the stamp in its name,
# and only a stamp its rule reads, so a wipe stamped any other way is kept
# for good, against the privacy page (#3620).
$fmt = [regex]::Match($text, "\`$stamp = \(Get-Date\)\.ToString\('([^']+)'\)")
$logText = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/vps/Server-Log.js'))
$rule = [regex]::Match($logText, '\[dir, /(\^world-before-[^/]+)/, true\]')
Yes 'the wipe stamps what it sets aside in one format, and server-log.js has a rule for a wipe''s world' ($fmt.Success -and $rule.Success)
if ($fmt.Success -and $rule.Success) {
    $name = 'world-before-' + (Get-Date '2026-11-29T14:00:07').ToString($fmt.Groups[1].Value)
    Yes "  and the name it writes ($name) is one server-log.js expires" ([regex]::IsMatch($name, $rule.Groups[1].Value))
}

# ---- the three steps it sends, as it fills them in --------------------------------
function Body([string]$after) {
    $at = $text.IndexOf($after)
    if ($at -lt 0) { return $null }
    $open = $text.IndexOf('Remote @"', $at)
    $start = $text.IndexOf("`n", $open) + 1
    $end = $text.IndexOf("`n" + '"@', $start)
    if ($open -lt 0 -or $end -lt 0) { return $null }
    return $text.Substring($start, $end - $start)
}
$survey = Body "Head 'What would go'"
$stop = Body "Head 'Stopping the servers'"
$move = Body "Head 'Moving the old storage aside'"
Yes 'the survey, the stop and the move are found in the script' ($survey -and $stop -and $move)

. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')
$boxPs = Get-BoxPowerShell

$T = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-2351-wipe-' + [Guid]::NewGuid().ToString('N'))
$Root = Join-Path $T 'Thornswood-Server'
$waiter = $null
function Put([string]$path, [string]$body) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
    [IO.File]::WriteAllText($path, $body)
}
function Lit($a) { return (($a | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" }) -join ',') }
# Filled in the way the script fills them: its own variables, expanded.
# The move sends the release list's writer too (#2668), so it is loaded here
# as the script loads it, with the parts a wipe marks done.
. (Join-Path $Repo 'scripts\ops\Release-List.ps1')
# The stop and the start send the watchdog's hold too (#5155), loaded the
# same way, its folder a scratch one that is never made, so no hold is written.
. (Join-Path $Repo 'scripts\vps\ServerHold.ps1')
$ThornswoodHoldRoot = Join-Path $T 'no-watchdog-here'
$wd = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and "$($n.Left)" -eq '$WipeDone' }, $true))
$WipeDone = @()
if ($wd.Count -eq 1) { $WipeDone = @(& ([scriptblock]::Create($wd[0].Right.Extent.Text))) }
# The fresh merchant ledger's two functions, sent with the survey and the move.
$fl = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and "$($n.Left)" -eq '$FreshLedger' }, $true))
Yes 'there is one text of the fresh merchant ledger''s functions, $FreshLedger' ($fl.Count -eq 1)
$FreshLedgerText = ''
if ($fl.Count -eq 1) { $FreshLedgerText = [string](& ([scriptblock]::Create($fl[0].Right.Extent.Text))) }
function Fill([string]$body, [string]$stamp) {
    $rootsLit = Lit @($Root)
    $movesLit = Lit $Moves
    $wipeDoneLit = Lit $WipeDone
    $FreshLedger = $FreshLedgerText
    $tasksLit = ''
    $stamp = $stamp
    return $ExecutionContext.InvokeCommand.ExpandString($body)
}
function RunBox([string]$body) {
    $f = Join-Path $T ('step-' + [Guid]::NewGuid().ToString('N') + '.ps1')
    [IO.File]::WriteAllText($f, $body)
    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { return @(& $boxPs -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $f 2>&1 | ForEach-Object { "$_" }) }
    finally { $ErrorActionPreference = $eap; Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
}

try {
    Put (Join-Path $Root 'server-settings.json') '{}'
    Put (Join-Path $Root 'world\changeForms\a01.json') '{"formDesc":"a01","profileId":5001}'
    # A character's change form is named by its slot number (0.json); the new release list names it (#2668).
    Put (Join-Path $Root 'world\changeForms\0.json') '{"formDesc":"a01","profileId":5001}'
    Put (Join-Path $Root 'private\characters.json') '{"who":{"5001":{"name":"A"},"6001":{"name":"B"},"7001":{"name":"C"}}}'
    $book = '{"version":1,"id":"123456789012","title":"Winter","text":"Snow fell."}'
    Put (Join-Path $Root 'private\written-books\123456789012.json') $book
    foreach ($f in 'property.json', 'farm-claims.json', 'law.json', 'beds.json', 'embassy.json', 'books.json', 'office.json', 'courts.json', 'college.json', 'last-left.json',
                   'take-limit.json', 'trade-cargo.json', 'market-stalls.json', 'trade-carts.json', 'dungeon-rewards-ledger.json', 'deleted-characters.json', 'mod-settings.json',
                   'season.json', 'benches.json', 'door.json', 'war.json', 'company-terms.json') {
        Put (Join-Path $Root "private\$f") ('{"file":"' + $f + '"}')
    }
    Put (Join-Path $Root 'private\dungeon-rewards-ledger.initialized') '1'
    Put (Join-Path $Root 'private\merchant-ledger.initialized') '1'
    # A real version 2 ledger: two traders with a purse and goods, one not
    # traded with yet, its sha256 as the gamemode writes it. And the NPC table
    # as a deploy lays it, its roster in the alpha world mode.
    $ledgerBytes = & node -e @'
const c=require('crypto');const entries={"1a66d:Skyrim.esm":{version:1,reference:"1a66d:Skyrim.esm",base:"1a66f:Skyrim.esm",revision:4,purse:610,stock:[{baseId:4096,count:2}]},
"e24:JKs Skyrim.esp":null,"31efc3:Riften Expansion.esp":{version:1,reference:"31efc3:Riften Expansion.esp",base:"31efc4:Riften Expansion.esp",purse:12,stock:[]}};
const d={version:2,entries};d.sha256=c.createHash('sha256').update(JSON.stringify([d.version,d.entries])).digest('hex');process.stdout.write(JSON.stringify(d));
'@
    Put (Join-Path $Root 'private\merchant-ledger.json') $ledgerBytes
    Put (Join-Path $Root 'gamemode-tables\NPC_POPULATION_DATA.json') '{"merchantRoster":{"version":1,"worldMode":"alpha"}}'
    $controlBytes = '{"version":1,"revision":7,"frozen":{"5001":{"desc":"3c:Skyrim.esm","pos":[1,2,3],"rot":[0,0,0],"by":1001}},"silenced":{"5001":{"until":1893456000000,"by":1001}},"clearedWipes":[]}'
    Put (Join-Path $Root 'private\staff-restraints.json') $controlBytes

    # ---- the survey
    # The survey finds server folders under C:\ on the box; here, under the scratch folder.
    # The server's scheduled task, as a stand-in: one task whose action runs
    # out of the server folder. A deploy's set-aside copy beside it, with its
    # own server-settings.json, has no task.
    $copy = Join-Path $T 'Thornswood-Server.prev-20261102-121226'
    Put (Join-Path $copy 'server-settings.json') '{"thornswoodServer":"main"}'
    Put (Join-Path $copy 'private\characters.json') '{"who":{"1":{"name":"Z"}}}'
    $task = "function Get-ScheduledTask { [pscustomobject]@{ TaskName = 'Thornswood Server'; Actions = @([pscustomobject]@{ Execute = 'node'; Arguments = 'dist_back/skymp5-server.js'; WorkingDirectory = '" + $Root + "' }) } }`n"
    $out = RunBox ($task + (Fill $survey '').Replace("Get-ChildItem 'C:\'", "Get-ChildItem '" + $T + "'"))
    Yes 'the survey names the server folder its task runs' (@($out | Where-Object { $_ -eq ('ROOT|' + $Root) }).Count -eq 1 -and @($out | Where-Object { $_ -eq ('TASK|' + $Root + '|Thornswood Server') }).Count -eq 1)
    Yes '  and leaves a deploy''s set-aside copy no task runs, saying so, and counting nothing in it (29 Nov 2026)' (
        @($out | Where-Object { $_ -eq ('COPY|' + $copy) }).Count -eq 1 -and @($out | Where-Object { $_ -eq ('ROOT|' + $copy) }).Count -eq 0)
    $chars = @($out | Where-Object { $_ -like 'CHARS|*' })
    Yes ('the survey counts the 3 characters in characters.json, and only there (' + ($chars -join ' ') + ')') ($chars.Count -eq 1 -and $chars[0] -eq 'CHARS|3')
    $items = @($out | Where-Object { $_ -like 'ITEM|*' })
    $bookPath = Join-Path $Root 'private\written-books'
    Yes 'the survey counts the written books folder once and finds its single book' (
        @($items | Where-Object { ($_ -split '\|')[1] -eq $bookPath -and ($_ -split '\|')[3] -eq '1' }).Count -eq 1)
    Yes ('the survey lists all 20 entries including the books (' + $items.Count + ')') (
        $items.Count -eq 20 -and @($out | Where-Object { $_ -like '*|data\*' }).Count -eq 0)

    # ---- the stop, with a process running from the folder
    $node = (Get-Command node -ErrorAction SilentlyContinue)
    if ($OnWindows -and $node) {
        $hold = Join-Path $Root 'hold.js'
        Put $hold 'setTimeout(function () {}, 120000);'
        $waiter = Start-Process -FilePath $node.Source -ArgumentList ('"' + $hold + '"') -PassThru -WindowStyle Hidden
        # Until Windows shows its command line, five seconds at most.
        for ($i = 0; $i -lt 50; $i++) {
            $seen = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $waiter.Id) -ErrorAction SilentlyContinue
            if ($seen -and $seen.CommandLine) { break }
            Start-Sleep -Milliseconds 100
        }
        $out = RunBox (Fill $stop '')
        Yes ('the stop ends what runs from a server folder and says stopped (' + ($out -join ' / ') + ')') (
            @($out | Where-Object { $_ -eq ('ended process ' + $waiter.Id) }).Count -eq 1 -and ($out -contains 'stopped'))
        Yes '  and that process is gone' ($null -eq (Get-Process -Id $waiter.Id -ErrorAction SilentlyContinue))
    } elseif (-not $OnWindows) { Write-Host 'SKIP  the stop: it finds the server through Win32_Process, which only Windows has' }
    else { Write-Host 'SKIP  the stop needs node to stand in for the server' }
    Yes 'the script stops with nothing moved while a server is still running, and takes its holds away first (#5155)' (
        $text -match "(?s)if \(\`$running\) \{.{0,400}?Clear-ThornswoodHold.{0,300}?Die 'A server is still running, so nothing was moved\." -and
        $text.IndexOf("if (`$running) {") -lt $text.IndexOf("Head 'Moving the old storage aside'"))
    Yes 'and no longer sleeps and looks for the server by the program''s path' ($text -notmatch "Start-Sleep -Seconds 3" -and $text -notmatch "Path\)`" -like '\*Thornswood-Server\*'")

    # ---- the move
    $stamp = '20261017-010000'
    $out = RunBox (Fill $move $stamp)
    Yes 'the move succeeds for every surveyed entry plus the merchant ledger' (
        @($out | Where-Object { $_ -like 'FAILED*' }).Count -eq 0 -and
        @($out | Where-Object { $_ -like 'moved*' }).Count -eq ($items.Count + 1))
    $P = Join-Path $Root 'private'
    $bookAside = Join-Path $P "written-books-before-$stamp\123456789012.json"
    Yes 'the books go aside with the world that holds them, their words unchanged' (
        -not (Test-Path -LiteralPath (Join-Path $P 'written-books')) -and
        (Test-Path -LiteralPath $bookAside) -and [IO.File]::ReadAllText($bookAside) -ceq $book)
    Yes 'the world goes aside as world-before-<date>' ((Test-Path (Join-Path $Root "world-before-$stamp\changeForms\a01.json")) -and -not (Test-Path (Join-Path $Root 'world')))
    $ok = $true
    foreach ($f in 'characters', 'property', 'farm-claims', 'law', 'beds', 'embassy', 'books', 'office', 'courts', 'college', 'last-left', 'take-limit', 'trade-cargo', 'market-stalls', 'trade-carts', 'dungeon-rewards-ledger') {
        if (-not (Test-Path (Join-Path $P "$f-before-$stamp.json")) -or (Test-Path (Join-Path $P "$f.json"))) { $ok = $false; Write-Host "      not moved: $f.json" }
    }
    Yes 'every register naming a character goes aside under its own name with the date' $ok
    # The waiting list goes aside as it was, and a new one names the wiped
    # character by form id (#2668; test-2668-reset-wipe-release.ps1 has the rest).
    $newList = Join-Path $P 'deleted-characters.json'
    $release = $null
    if (Test-Path -LiteralPath $newList) { $release = [IO.File]::ReadAllText($newList) | ConvertFrom-Json }
    Yes 'the waiting list goes aside as it was, and the new release list names the wiped character' (
        (Test-Path (Join-Path $P "deleted-characters-before-$stamp.json")) -and
        [IO.File]::ReadAllText((Join-Path $P "deleted-characters-before-$stamp.json")) -eq '{"file":"deleted-characters.json"}' -and
        $release -and @($release.profiles).Count -eq 0 -and @($release.actors).Count -eq 1 -and $release.actors[0] -eq 4278192641 -and
        $release.clearFreezes -eq $true -and @($release.freezeWipeIds).Count -eq 1 -and $release.freezeWipeIds[0] -cmatch '^[0-9a-f]{32}$' -and
        $release.done.property -gt 0 -and $null -eq $release.done.restraints)
    Yes 'the control book is unchanged until startup processes the explicit freeze-only request' (
        [IO.File]::ReadAllText((Join-Path $P 'staff-restraints.json')) -ceq $controlBytes)
    Yes 'the dungeon ledger''s mark goes with it under its own name, so the next start makes a fresh ledger' (
        (Test-Path (Join-Path $P "dungeon-rewards-ledger.initialized-before-$stamp")) -and -not (Test-Path (Join-Path $P 'dungeon-rewards-ledger.initialized')))
    $kept = $true
    foreach ($f in 'mod-settings.json', 'merchant-ledger.json', 'merchant-ledger.initialized', 'season.json', 'benches.json', 'door.json',
                   'war.json', 'company-terms.json') {
        if (-not (Test-Path (Join-Path $P $f))) { $kept = $false; Write-Host "      gone: $f" }
    }
    Yes 'the mod menu choices, the merchant ledger and its mark, the season, the benches, the door, the world stage and the company''s terms stay' $kept

    # ---- the merchant ledger starts over (29 Nov 2026)
    $aside = Join-Path $P "merchant-ledger-before-$stamp.json"
    Yes 'the old merchant ledger goes aside as it was' ((Test-Path $aside) -and [IO.File]::ReadAllText($aside) -ceq $ledgerBytes)
    # The gamemode's own loader reads the fresh one: its checksum, its version,
    # and the evidence the merchant code needs (createPrivateMerchantLedger).
    $env:TW_LEDGER_DIR = $P
    $env:TW_LEDGER_DATA = (Join-Path $T 'served')
    [void](New-Item -ItemType Directory -Force -Path $env:TW_LEDGER_DATA)
    $read = & node -e @'
const vm=require('vm'),fs=require('fs'),path=require('path');
const src=fs.readFileSync(process.argv[1],'utf8');const ctx={require,console,globalThis:{}};vm.createContext(ctx);
vm.runInContext(src+';this.__f=createPrivateMerchantLedger;',ctx);
const refs=["1a66d:Skyrim.esm","e24:JKs Skyrim.esp","31efc3:Riften Expansion.esp"];
try{const doc=ctx.__f(fs,path,{privDir:process.env.TW_LEDGER_DIR,dataDir:process.env.TW_LEDGER_DATA},refs,null).load();
process.stdout.write('READ|'+doc.version+'|'+Object.keys(doc.entries).join(',')+'|'+Object.values(doc.entries).filter(v=>v!==null).length);}
catch(e){process.stdout.write('REFUSED|'+e.message);}
'@ (Join-Path $Repo 'game/gamemode/npc-merchant-purses.ts')
    Yes "the gamemode's own loader reads the fresh ledger: version 2, the same traders in order, none holding a purse or goods ($read)" (
        "$read" -ceq 'READ|2|1a66d:Skyrim.esm,e24:JKs Skyrim.esp,31efc3:Riften Expansion.esp|0')
    Yes '  and its mark stays, which the merchant code needs to start' (Test-Path (Join-Path $P 'merchant-ledger.initialized'))
    # The survey names the ledger, and an existing-world roster stops the wipe,
    # since a null purse for an active trader would stop that server starting.
    $alt = Join-Path $T 'existing'
    Put (Join-Path $alt 'gamemode-tables\NPC_POPULATION_DATA.json') '{"merchantRoster":{"version":1,"worldMode":"existing"}}'
    Put (Join-Path $alt 'private\merchant-ledger.json') $ledgerBytes
    $chk = RunBox ($FreshLedgerText + "`nRead-ThornswoodMerchantStart '" + $Root + "'`nRead-ThornswoodMerchantStart '" + $alt + "'")
    Yes "the survey's merchant line reads the fresh ledger ($($chk[0]))" ("$($chk[0])" -ceq ('LEDGER|' + $Root + '|3|0'))
    Yes "  and refuses a roster in the existing world mode ($($chk[1]))" ("$($chk[1])" -like ('LEDGERERR|' + $alt + '|*worldMode*existing*'))
}
catch {
    Yes ('the harness ran to the end: ' + $_.Exception.Message) $false
}
finally {
    if ($waiter -and -not $waiter.HasExited) { Stop-Process -Id $waiter.Id -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue }
}
Done
