<#
  Wipe-Saves.ps1

      .\scripts\ops\Wipe-Saves.ps1

  Starts the world over. Everybody begins again, nothing is claimed, nothing
  has been looted, and every container in the province is holding what
  Bethesda put in it.

  Patrick, 21 September: "we also need an easy way to start the world from
  scratch so all of the property is unclamied, things arent looted, etc so when
  we test things and when launch out of Alpha". This is that, and it is this
  script rather than a second one beside it, because a second one would have
  overlapped this by three quarters and the two would have drifted apart.

  THESE MOVE, and between them they are the whole of what the world
  remembers about the characters in it:

    world                    the changeform database. Every reference the
                             server has ever written to: what is in each
                             container, what has been picked up, which chests
                             it emptied of weapons, who has had their starting
                             purse. Take this away and every chest in Skyrim is
                             full again and untouched.
    private\characters.json  who everybody is.
    private\property.json    who holds which building, which are locked, and
                             the ground each one covers; the notice boards'
                             posts, the hold ledgers and the drop boxes.
    private\farm-claims.json the farms on ground with no building on it.
    private\law.json         which character holds each hold office, and the
                             cell doors guards have turned.
    private\beds.json        who may sleep where tonight, and takings kept.
    private\embassy.json     the embassy and remnant rolls, by character.
    private\books.json       the faction and business books: owners, members,
                             their chat and the prices they sent the guild.
    private\office.json      each group's coffer chest, its history and its
                             board, for the books that go with it.
    private\courts.json     each hold's taxes and shifts, and who has a seat
                             or a rank in its court.
    private\college.json    who is a member of the College, and its Master
                             Wizards.
    private\last-left.json   when each character last left the world.
    private\take-limit.json  how much each character has taken from each
                             container lately.
    private\dungeon-rewards-ledger.json and its .initialized mark, every
                             dungeon chest's reservation and the character it
                             paid. Both go, so the next start makes a fresh
                             one, as on a first deploy: one without the other
                             stops the dungeon rewards.
    private\dungeon-claims.json how often each dungeon with a claim rule
                             was cleared, in the world set aside (#9586).
    private\deleted-characters.json, a list of deleted characters the server
                             has not let go of yet (#2351). It names entries in
                             the registers above, so it goes aside with them
                             and comes back with them if the wipe is undone.
                             The new list this writes (below) carries its ids
                             over, so a deletion still waiting is not lost.
    private\trade-cargo.json the trade ships' register (#511): what each
                             hold carries and for which character, and the
                             staff list of ports and routes in force beside
                             it. The goods aboard came out of packs in the
                             world set aside, so they go aside with it, every
                             piece kept, and come back with it if the wipe is
                             undone. The staff list is in that copy too, for
                             staff to confirm again on the fresh world.
    private\trade-carts.json the trade carts' register (#3158), the same
                             shape for the carts, their cart stops and
                             roads, and who drives each cart on the road.
                             It goes aside with the ships' for the same
                             reason.
    private\furniture.json   the furniture set down in held buildings (#2679).
                             The pieces are references in the world, so the
                             register goes aside with it, or a fresh world
                             would stand last world's furniture again.
    private\market-stalls.json the market stalls (#3160): who keeps each
                             stall and what is laid out on it. The goods came
                             out of packs in the world set aside, so they go
                             aside with it, every piece kept; left, the
                             release list would end those stalls and put last
                             world's goods in the fresh world's drop boxes.

    private\contracts.json   the signed contracts and the offers waiting
                             (#4529), both names on each, so a fresh world
                             would show the old world's characters' words.
    private\written-books    the pages of the books in this world (#4566).
                             They go aside with the packs that hold them
                             and come back with them if the wipe is undone.
    private\hold-economy.json the hold economy counts (what was gathered,
                             crafted, bought, sold and hauled, by day and hold).
                             They name nobody, but every count is the old
                             world's, and a full wipe starts the economy over.
    private\orchard-plots.json and its .initialized mark, the orchard plots
                             and what grows in each. Both go together, as the
                             dungeon ledger's do: the mark without the file
                             stops the orchards ("Saved orchard plots are
                             missing"), and the next start makes a fresh one.
    private\thalmor-patrol-slots.json the form id standing in each patrol
                             slot. The forms are in the world set aside, so
                             the register goes with them and the next start
                             stands its patrols again on the fresh world.
    private\cargo-pack-debits.json the takes from packs still being written
                             down for fares, stall trades and ship and cart
                             loads (#5908), one row per character. Each row
                             names a character in the world set aside, so it
                             goes aside with it; left, the fresh world would
                             hold takes for characters that no longer exist.

  The first two were here from the start. property.json and farm-claims.json
  were added on 21 September: without them a fresh world would have come up
  with every house still claimed by somebody who no longer exists. The rest
  were added on 17 October (#2351), and contracts, the hold economy, the
  orchards, the patrol slots and the pack debits on 29 November 2026, for the full wipe of
  Main and Dev Patrick asked for on 28 November: each is a register the gamemode keeps
  that names characters, and a wipe that left them came up with offices, bed
  nights, roll places, book memberships and chest records held by
  characters that no longer exist, and with the embassy rolls pointing at
  form ids the new world hands to new characters.

  THREE STAY. private\staff-restraints.json keeps timed silences. The wipe's
  explicit release request clears only freeze/pending anchors at next start,
  with a durable request receipt so a failed acknowledgement cannot clear a
  later freeze. An unreadable book refuses that release and new admissions.
  private\mod-settings.json is each person's mod menu choices,
  not the world, and a profile keeps its id through a wipe, so the menu
  stays as they set it. private\merchant-ledger.json is the guild traders'
  purses and shelves, and the merchant code refuses to start without it
  (requireMerchantEvidence), so it is never only moved: since 29 Nov 2026
  it is put aside and a fresh one written in its place (FreshLedger, below),
  and only its .initialized mark stays. A deleted
  character's supply waits, commission promises and waiting trade are let
  go by the purse service from the list (#2351, #2652), and so are a wiped
  character's (#2668): once everything is moved, each server gets a new
  private\deleted-characters.json (Release-List.ps1, the list Delete-Person
  writes) naming every character in the world it set aside, by form id only,
  since a profile keeps its id through a wipe and is never named. The parts
  whose registers were just set aside ($WipeDone: farms, property, embassy,
  dungeon, cargo, stalls, carts, books, office, courts, college, contracts, furniture) are marked done in it. 'saves', the
  gamemode's last part (the characters themselves, #9567), is not among
  them; it takes only what a profile holds, so Release-List marks it done when the list names
  no profile, which is so unless a deletion still waiting was carried over.
  The merchant ledger and the explicit freeze-only clear wait on it; the
  first start commits both before deleting it. The fresh world hands those form ids to new characters, which
  is why it is written before that start and not left to chance. A server
  whose move did not finish gets no list. Season, the benches and the door
  are the server's, not anybody's, and so are the world stage
  (private\war.json, #513) and the company's terms
  (private\company-terms.json, #2695): both name nobody, because who moved
  or changed them is in the staff log (#2860, #2687).

  THE LAUNCHER'S LISTS GO TOO (#7498). The site keeps each account's list of
  each server's characters in its linked.json (site\lib\characters.js),
  which draws the launcher's menu and says whom the door lets in. Until 13
  Dec 2026 nothing here touched it, so after the 29 Nov wipe every menu
  still offered the wiped characters with their old play time and the door
  let each one into a world where it was gone. The site writes that file
  all day, so this never does: for each server whose move finished it
  leaves a request in the site's data\wipe-requests (WipeRequest, below),
  and the site empties every account's list for that server from it before
  the door or the menu next reads one (site\lib\wipes.js), keeping what
  went under the wipe's stamp so no old id is handed out again. A server
  whose settings name neither dev nor main gets no request, and says so.
  The site keeps each list as it was beside it for the 30 days the world
  set aside is kept, so an undo (below) puts the lists back too (#8959).

  UNDOING ONE (#8959). Until 21 Dec 2026 a wipe was "a rename away from
  being undone", by hand, which left every account's list for that server
  empty (the menu showed none of the characters that came back, and the
  door refused them), and a world kept in MongoDB had no step that put it
  back at all. -Undo <stamp> is that step, the wipe's own:

    .\Wipe-Saves.ps1 -Server dev -Undo 20261213-140500

  It stops the server as a wipe does, sets the world it is running now
  aside under this run's stamp by the same move (so this too can be undone,
  with -Undo and that stamp), and puts back what the wipe of <stamp> set
  aside, by the same names, MongoDB included (WipeUndo, below). Then it
  leaves the site a request naming the stamp it undoes, and the site puts
  each account's list back as it was, slots and play time included, and
  keeps what the fresh world made the way a wipe does. Only the newest
  world set aside on that server can come back, and only within the 30
  days it is kept. The deploy gate runs it as Undo-Wipe-Dev and
  Undo-Wipe-Main (#9766), each with -Yes, -NoPause and -UndoOnly fixed and
  -Undo the only thing a caller gives. Undo-Wipe-Main is a live verb, like
  Wipe-Main, so it runs only on Patrick's answer to a card:

    pwsh scripts/vps/Box-Run.ps1 -Line 'Undo-Wipe-Dev -Undo 20261213-140500'
    pwsh scripts/vps/Box-Run.ps1 -Line 'Undo-Wipe-Main -Undo 20261213-140500 -Build <main's full commit>' -Answer q-<card>

  -UndoOnly stops before anything is touched when no -Undo stamp is given,
  so an undo line that leaves the stamp out can never run as a wipe, whatever
  the gate that reads it checks.

  It does NOT delete anything. It stops the server, renames the storage out of
  the way with today's date on it, and starts the server again on an empty one.
  The old storage sits beside the new one for 30 days, and -Undo (above)
  puts it back. A server that keeps its world in MongoDB (#6237) has it read
  out into the same world-before-<stamp>\changeForms folder, one file per
  form, before the database is emptied (World.ps1), and -Undo puts that
  folder back into the database (Restore-ThornswoodWorld). Then
  the game server's server-log.js deletes it, by the date in its name, and
  says so in server.log (#3620, Patrick's B: the privacy page says a
  character is kept until a wipe, and the copy is a character too).

  Why a wipe is on the table at all: taking a plugin out of the middle of the
  load order shifts the index of every plugin below it, and SkyMP turns a form
  id into a plugin by that index. Stored character references made under the
  old numbering then point at the wrong plugin. A wipe is the version of that
  problem with no half broken characters in it.

  Stop before you run this if people are on. It puts them out.

  It asks you to type WIPE before it does anything. -Yes answers that, for a
  release being run start to finish without somebody sitting at it:

    .\Wipe-Saves.ps1          asks
    .\Wipe-Saves.ps1 -Yes     does not ask

  -Server dev or -Server main wipes only that server: the folder whose
  server-settings.json says thornswoodServer is that name (Deploy-DevGamemode
  writes dev, Deploy-Gamemode main). Without it every server on the box goes,
  as before. Added for #3078, where Patrick chose to wipe dev and leave main
  to its next wipe:

    .\Wipe-Saves.ps1 -Server dev

  The deploy gate runs that one as its Wipe-Dev verb (#3649), with -Yes and
  -NoPause and nothing a caller can add, so a cloud session starts dev over
  for a load order change without a key to the box:

    pwsh scripts/vps/Box-Run.ps1 -Line 'Wipe-Dev'

  And Main the same way, as its Wipe-Main verb (29 Nov 2026), which is a
  live verb ("build" in verbs.json), so it runs only on Patrick's answer
  to a card on the report page that names the commit and the line:

    pwsh scripts/vps/Box-Run.ps1 -Line 'Wipe-Main -Build <main's full commit>' -Answer q-<card>

  -Survey only says what would go, with the counts (the world's forms in
  MongoDB, the character records, each register's size), and stops before
  anything is stopped, held or moved, so it is safe with people on. It is
  the dry run before a wipe. It is its own verb, Wipe-Survey, which only
  reads, so a cloud session runs it for either server without a card:

    pwsh scripts/vps/Box-Run.ps1 -Line 'Wipe-Survey -Server dev'
    pwsh scripts/vps/Box-Run.ps1 -Line 'Wipe-Survey -Server main'

  Read-Host reads the console rather than standard input, so a wipe run from a
  script or from an agent cannot answer the question however it is fed: it comes
  back empty and the script stops with "Left alone.". That is the whole reason
  this switch exists, and it is a switch rather than the question going away,
  because the question is what stops a wipe nobody meant to run.
#>
[CmdletBinding()]
param(
  [string]$Vps  = '',
  [string]$User = '',
  # There was a -Task here naming one scheduled task. It is gone because the
  # tasks are now read off the box, one per server folder found, and a
  # parameter that no longer decides anything is worse than no parameter: it
  # reads like it works.
  [switch]$NoPause,
  # Only the server whose settings name it (thornswoodServer); every one when
  # left out. See the header.
  [ValidateSet('', 'dev', 'main')]
  [string]$Server = '',
  # Skip the typed confirmation. The list of what would go is still printed
  # first, so an unattended run still leaves a record of exactly what it took.
  [switch]$Yes,
  # Only say what would go, the counts included, and stop: nothing is
  # stopped, held or moved, so it runs with people on. See the header.
  [switch]$Survey,
  # Undo the wipe of this stamp (#8959): the world it started is set aside
  # under a stamp of its own and the one it set aside is put back. Needs
  # -Server, and only the newest world set aside on that server. See the header.
  [ValidatePattern('^(\d{8}-\d{6})?$')]
  [string]$Undo = '',
  # This run only undoes (#9766): with no -Undo stamp it stops before anything
  # is touched, rather than running as a wipe. The gate's undo verbs fix it.
  [switch]$UndoOnly
)


$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$ErrorActionPreference = 'Stop'   # before any file loads, so one that is missing stops here (#3006)
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here '..\vps\Send-Script.ps1')
. (Join-Path $Here 'Release-List.ps1')
# Where each server keeps its world (#6237): its world folder, or MongoDB.
. (Join-Path $Here '..\deploy\World.ps1')
# The hold it writes while the servers are stopped (#5155), so the watchdog
# does not start them while their saves are moved.
. (Join-Path $Here '..\vps\ServerHold.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }
$ssh = @('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Die($m) {
  Write-Host ''
  Write-Host "STOP. $m" -ForegroundColor Red
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}
function Remote($script) {
  # Send-Script.ps1 (issue #1070): a long script goes by scp and its run takes
  # it off the box before it runs, and the far side's exit code comes back.
  return Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script $script
}

# yyyyMMdd-HHmmss, the stamp server-log.js reads to delete a set-aside copy
# 30 days on (#3620). This was yyyyMMdd-HHmm until 29 Nov 2026, which that
# rule never matched, so every wipe's copies were kept for good (#5169).
$stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
# What a wipe moves aside, in each server folder: the header says why each one.
$Moves = @('world', 'private\characters.json', 'private\property.json', 'private\furniture.json', 'private\farm-claims.json',
           'private\law.json', 'private\beds.json', 'private\embassy.json', 'private\books.json', 'private\office.json', 'private\courts.json', 'private\college.json',
           'private\last-left.json', 'private\take-limit.json', 'private\trade-cargo.json', 'private\market-stalls.json',
           'private\trade-carts.json', 'private\contracts.json', 'private\written-books', 'private\hold-economy.json',
           'private\orchard-plots.json', 'private\orchard-plots.json.initialized', 'private\thalmor-patrol-slots.json', 'private\cargo-pack-debits.json',
           'private\dungeon-rewards-ledger.json', 'private\dungeon-rewards-ledger.initialized', 'private\dungeon-claims.json',
           'private\deleted-characters.json', 'private\deleted-characters.taken.json', 'private\deleted-characters.taking.json',
           'private\deleted-purse-marks.json')
# The release parts (game\gamemode.js PARTS) whose registers are all in
# $Moves, so a fresh start has nothing of anybody's in them: the new release
# list marks them done and only 'merchants', the ledger a wipe keeps, waits.
# Not 'saves', the characters themselves (#9567): Release-List.ps1 marks it
# done for a list that names no profile, the only thing that part acts on. Nor
# 'social' (#7835): it keeps no register file, its records are on the
# characters in 'world', and on the fresh world it runs and finds nothing.
$WipeDone = @('farms', 'property', 'embassy', 'dungeon', 'cargo', 'stalls', 'carts', 'books', 'office', 'courts', 'college', 'contracts', 'furniture')
# Both lists go across as literals. A single quote inside either would end the
# string early on the far side, so it is doubled first.
function Lit($a) { return (($a | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" }) -join ',') }
$movesLit = Lit $Moves
$wipeDoneLit = Lit $WipeDone

<#
  THE MERCHANT LEDGER STARTS OVER TOO (29 Nov 2026, the full wipe). It used
  to be one of the registers a wipe keeps, and the merchant code refuses to
  start without it (requireMerchantEvidence), so it is never just moved. But
  kept, every guild trader came up on the fresh world with the old world's
  purse and the goods people sold it, keys and deeds included, and its
  pending transfers and commissions. So the wipe puts it aside like the rest
  and writes a fresh one in its place, with the same entries, every one null:
  a null entry is a trader nobody has traded with yet, and the first trade
  gives it its starting purse (250) and an empty shelf (prepareState in
  npc-merchant-purses.ts). That is allowed only when the deployed roster's
  worldMode is 'alpha' (gamemode-tables\NPC_POPULATION_DATA.json): an
  'existing' roster refuses a null purse for an active trader and the server
  would not start, so on one the wipe stops before it stops anything. Its
  .initialized mark stays, since the ledger is still there. The sha256 is the
  one the gamemode checks: of JSON.stringify([version, entries]), which for
  keys holding no quote, backslash or control character (refused here) is
  exactly the text built below.
#>
$FreshLedger = @'
function Read-ThornswoodMerchantStart([string]$Root) {
  $mode = ''
  foreach ($t in @((Join-Path $Root 'gamemode-tables\NPC_POPULATION_DATA.json'), (Join-Path $Root 'game\gamemode-tables\NPC_POPULATION_DATA.json'))) {
    if (Test-Path -LiteralPath $t) {
      try { $mode = [string]((Get-Content -LiteralPath $t -Raw | ConvertFrom-Json).merchantRoster.worldMode) } catch { return ('LEDGERERR|' + $Root + '|the NPC table at ' + $t + ' does not read') }
      break
    }
  }
  if ($mode -ne 'alpha') { return ('LEDGERERR|' + $Root + '|the deployed merchant roster''s worldMode is ''' + $mode + ''', not ''alpha'', so a fresh merchant ledger would stop the server starting') }
  $f = Join-Path $Root 'private\merchant-ledger.json'
  if (-not (Test-Path -LiteralPath $f)) { return ('LEDGERERR|' + $Root + '|there is no private\merchant-ledger.json, which the merchant code needs to start') }
  try { $doc = Get-Content -LiteralPath $f -Raw -Encoding utf8 | ConvertFrom-Json } catch { return ('LEDGERERR|' + $Root + '|private\merchant-ledger.json does not read') }
  if ($doc.version -ne 2 -or -not $doc.entries) { return ('LEDGERERR|' + $Root + '|private\merchant-ledger.json is not a version 2 ledger with entries') }
  $keys = @($doc.entries.PSObject.Properties | ForEach-Object { $_.Name })
  foreach ($k in $keys) { if ($k -notmatch '^[^"\\\x00-\x1f]+$') { return ('LEDGERERR|' + $Root + '|a merchant ledger entry is named with a quote, backslash or control character') } }
  $held = @($doc.entries.PSObject.Properties | Where-Object { $null -ne $_.Value }).Count
  return ('LEDGER|' + $Root + '|' + $keys.Count + '|' + $held)
}
function New-ThornswoodFreshMerchantLedger([string]$Root, [string]$Stamp) {
  $f = Join-Path $Root 'private\merchant-ledger.json'
  $doc = Get-Content -LiteralPath $f -Raw -Encoding utf8 | ConvertFrom-Json
  $keys = @($doc.entries.PSObject.Properties | ForEach-Object { $_.Name })
  $entries = '{' + (($keys | ForEach-Object { '"' + $_ + '":null' }) -join ',') + '}'
  $utf8 = New-Object Text.UTF8Encoding $false
  $sha = ([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($utf8.GetBytes('[2,' + $entries + ']')))).ToLowerInvariant()
  $tmp = $f + '.fresh'
  [IO.File]::WriteAllText($tmp, ('{"version":2,"entries":' + $entries + ',"sha256":"' + $sha + '"}'), $utf8)
  $aside = Join-Path (Split-Path -Parent $f) ('merchant-ledger-before-' + $Stamp + '.json')
  Move-Item -LiteralPath $f -Destination $aside -EA Stop
  Move-Item -LiteralPath $tmp -Destination $f -EA Stop
  return ('moved  ' + $f + '  ->  ' + $aside + ', and a fresh one with ' + $keys.Count + ' traders and no purse yet put in its place')
}
'@

<#
  THE REQUEST THE SITE TAKES (#7498, the header says why). One file for each
  server set aside, named for the server and this run's stamp, so two wipes
  before the site next asks are two requests. It is written beside its name
  and then renamed onto it, so the site never reads half of one. at is the
  box's clock, which is the site's: a character picked at the menu after it
  belongs to the new world and stays.
#>
$SiteData = 'C:\Thornswood-Docs\data'
$WipeRequest = @'
function Write-ThornswoodWipeRequest([string]$Data, [string]$Root, [string]$Server, [string]$Stamp, [string]$Undoes = '') {
  if ($Server -ne 'main' -and $Server -ne 'dev') {
    return ('WIPEREQNOTE|' + $Root + ': its server-settings.json names no server the site keeps lists for (''' + $Server + '''), so no account''s list was asked to ' + $(if ($Undoes) { 'come back' } else { 'empty' }))
  }
  # What is left on the launcher's lists if the request is not there, for the two lines below.
  $left = $(if ($Undoes) { 'every account''s ' + $Server + ' list stays empty of the characters put back' } else { 'every account''s ' + $Server + ' list still names the wiped characters' })
  if (-not (Test-Path -LiteralPath $Data -PathType Container)) {
    return ('WIPEREQBAD|' + $Root + ': the site''s data folder ' + $Data + ' is not there, so ' + $left)
  }
  try {
    $dir = Join-Path $Data 'wipe-requests'
    [void][IO.Directory]::CreateDirectory($dir)
    $f = Join-Path $dir ($Server + '-' + $Stamp + '.json')
    $at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $undoes = $(if ($Undoes) { ',"undoes":"' + $Undoes + '"' } else { '' })
    [IO.File]::WriteAllText($f + '.writing', ('{"server":"' + $Server + '","stamp":"' + $Stamp + '","at":' + $at + $undoes + '}'), (New-Object Text.UTF8Encoding $false))
    Move-Item -LiteralPath ($f + '.writing') -Destination $f -Force -EA Stop
    return ('WIPEREQ|' + $Root + '|' + $Server + '|' + $f)
  } catch {
    return ('WIPEREQBAD|' + $Root + ': the request for the site could not be written (' + ("$($_.Exception.Message)" -replace '[|\r\n]', ' ') + '), so ' + $left)
  }
}
'@

<#
  PUTTING A WIPE'S WORLD BACK (#8959, -Undo). By the time this runs on a
  root, the move above has set the world the wipe started aside under this
  run's stamp, exactly as a wipe does, so nothing the fresh world made is
  lost and an undo can itself be undone (-Undo with this run's stamp). This
  then puts back everything the wipe of $Undo set aside, by the same name
  rule the move uses: world-before-<stamp> as world, and each register's
  <name>-before-<stamp>.json (or <name>-before-<stamp>) as itself. A world
  in MongoDB is put back into the database from
  world-before-<stamp>\changeForms (Restore-ThornswoodWorld, the step
  Restore-Server takes), and that folder then goes, as a file world's does
  when it is renamed back. The merchant ledger the wipe started over is set
  aside and the one it put aside comes back. No release list is written:
  every register comes back whole, the release list that wipe set aside
  included. The first failure stops it with a FAILED line, and the caller
  leaves the servers stopped and asks the site nothing.
#>
$WipeUndo = @'
function Get-ThornswoodAsideName([string]$Path, [string]$Stamp) {
  $leaf = Split-Path -Leaf $Path
  $dir = Split-Path -Parent $Path
  if ($leaf -like '*.json') { return (Join-Path $dir (($leaf -replace '[.]json$', '') + '-before-' + $Stamp + '.json')) }
  if ($leaf -eq 'world') { return (Join-Path $dir ('world-before-' + $Stamp)) }
  return (Join-Path $dir ($leaf + '-before-' + $Stamp))
}
function Restore-ThornswoodWipeAside([string]$Root, [string]$Undo, [string]$Stamp, $World, [string[]]$Moves) {
  $out = @()
  $ml = Join-Path $Root 'private\merchant-ledger.json'
  $mlBack = Join-Path $Root ('private\merchant-ledger-before-' + $Undo + '.json')
  if (Test-Path -LiteralPath $mlBack) {
    try {
      if (Test-Path -LiteralPath $ml) {
        $mlAside = Join-Path $Root ('private\merchant-ledger-before-' + $Stamp + '.json')
        Move-Item -LiteralPath $ml -Destination $mlAside -EA Stop
        $out += ('moved  ' + $ml + '  ->  ' + $mlAside)
      }
      Move-Item -LiteralPath $mlBack -Destination $ml -EA Stop
      $out += ('back   ' + $mlBack + '  ->  ' + $ml)
    } catch { return ($out + ('FAILED ' + $ml + '  ' + $_.Exception.Message)) }
  }
  foreach ($n in $Moves) {
    $p = Join-Path $Root $n
    $from = Get-ThornswoodAsideName $p $Undo
    if ($n -eq 'world' -and $World.Driver -eq 'mongodb') {
      $forms = Join-Path $from 'changeForms'
      if (-not (Test-Path -LiteralPath $forms)) { return ($out + ('FAILED ' + $forms + '  is not there, so the world the wipe of ' + $Undo + ' set aside cannot be put back')) }
      $saved = Restore-ThornswoodWorld $World $forms
      if ($saved -like 'STOP|*') { return ($out + ('FAILED ' + $World.Db + ' in MongoDB  ' + $saved.Substring(5))) }
      $out += ('back   ' + $forms + '  ->  ' + $World.Db + ' in MongoDB (' + $saved + ')')
      try { Remove-Item -LiteralPath $from -Recurse -Force -EA Stop }
      catch { $out += ('NOTE   ' + $from + ' is in the database again but its folder did not all go (' + $_.Exception.Message + '); server-log.js deletes it on its 30th day') }
      continue
    }
    if (-not (Test-Path -LiteralPath $from)) {
      if ($n -eq 'world') { return ($out + ('FAILED ' + $from + '  is not there, so the world the wipe of ' + $Undo + ' set aside cannot be put back')) }
      continue
    }
    if (Test-Path -LiteralPath $p) { return ($out + ('FAILED ' + $p + '  is still there, so ' + $from + ' was not put back over it')) }
    try { Move-Item -LiteralPath $from -Destination $p -EA Stop; $out += ('back   ' + $from + '  ->  ' + $p) }
    catch { return ($out + ('FAILED ' + $from + '  ' + $_.Exception.Message)) }
  }
  return $out
}
'@

Write-Host ''
Write-Host '  THORNSWOOD  -  wipe the characters' -ForegroundColor White
Say "  on $Vps" 'DarkGray'
if ($UndoOnly -and -not $Undo) { Die '-UndoOnly runs only an undo, and no -Undo stamp was given, so this would be a wipe. Nothing was touched.' }
if ($Undo -and -not $Server) { Die '-Undo puts one server''s world back, so it needs -Server dev or -Server main. Nothing was touched.' }
if ($Undo -and $Survey) { Die '-Undo and -Survey are two different runs. Nothing was touched.' }
if ($Undo) { Say "  undoing the wipe of $Undo on $Server" 'Yellow' }

# ------------------------------------------------------------ what is there ---
Head 'What would go'
$lines = Remote @"
`$ErrorActionPreference = 'Continue'
$ThornswoodWorld
$FreshLedger
`$roots = @()
foreach (`$d in (Get-ChildItem 'C:\' -Directory -EA SilentlyContinue)) {
  if (Test-Path (Join-Path `$d.FullName 'server-settings.json')) { `$roots += `$d.FullName }
}
if (`$roots.Count -eq 0) { 'NOROOT'; exit }
# Which scheduled task runs out of which folder, read off the task's own action
# rather than guessed from the folder name. The live one is 'Thornswood Server'
# and the dev one is 'Thornswood Dev Server', which no transform of
# 'Thornswood-Server-Dev' produces, so guessing it would stop the wrong server.
#
# Each task takes the LONGEST root its action mentions, not the first one that
# matches. C:\Thornswood-Server is a prefix of C:\Thornswood-Server-Dev, so a
# plain contains test gives the dev task the live folder, and on 22 September
# that stopped the dev server twice and moved the live world out from under a
# server that was still running.
`$taskOf = @{}
foreach (`$t in (Get-ScheduledTask -EA SilentlyContinue)) {
  foreach (`$a in @(`$t.Actions)) {
    `$line = "`$(`$a.Execute) `$(`$a.Arguments) `$(`$a.WorkingDirectory)"
    `$best = ''
    foreach (`$r in `$roots) {
      if (`$line -like ('*' + `$r + '*') -and `$r.Length -gt `$best.Length) { `$best = `$r }
    }
    if (`$best -ne '' -and -not `$taskOf.ContainsKey(`$best)) { `$taskOf[`$best] = `$t.TaskName }
  }
}
foreach (`$r in `$roots) {
  # ONLY A FOLDER A SERVER TASK RUNS IS A SERVER (29 Nov 2026). A deploy
  # turns the old folder aside with its server-settings.json in it
  # (C:\Thornswood-Server.prev-<stamp>, C:\Thornswood-Server-Dev.failed-<stamp>),
  # and the first survey of the full wipe found five of them answering to
  # dev and main beside the two real servers. No task runs them, and a wipe
  # that took them would move a copy nobody plays on and call it a server.
  # So a folder no task runs is said, and left as it is.
  if (-not `$taskOf.ContainsKey(`$r)) { 'COPY|' + `$r; continue }
  'ROOT|' + `$r
  # Which server this is, as its own settings say (-Server). Settings that
  # cannot be read are said, with why, so -Server never guesses past them.
  try {
    'NAME|' + `$r + '|' + [string]((Get-Content (Join-Path `$r 'server-settings.json') -Raw | ConvertFrom-Json).thornswoodServer)
  } catch {
    'NAMEERR|' + `$r + '|' + ("`$(`$_.Exception.Message)" -replace '[|\r\n]', ' ')
  }
  'TASK|' + `$r + '|' + `$taskOf[`$r]
  # The worlds set aside there, by stamp, for -Undo (#8959).
  'ASIDE|' + `$r + '|' + ((@(Get-ChildItem -LiteralPath `$r -Directory -Filter 'world-before-*' -EA SilentlyContinue | ForEach-Object { `$_.Name.Substring(13) }) | Sort-Object) -join ',')
  # A world in MongoDB is counted there; its server keeps no world folder.
  `$w = Get-ThornswoodWorld `$r
  if (`$w.Driver -eq 'mongodb') {
    `$c = Get-ThornswoodWorldCount `$w
    if (`$c -like 'COUNT|*') { 'ITEM|' + `$w.Db + ' in MongoDB|0|' + (`$c -split '\|')[1] } else { 'WORLDERR|' + `$r + '|' + (`$c.Substring(5) -replace '[|\r\n]', ' ') }
  }
  foreach (`$n in @($movesLit)) {
    if (`$n -eq 'world' -and `$w.Driver -eq 'mongodb') { continue }
    `$p = Join-Path `$r `$n
    if (-not (Test-Path `$p)) { 'NONE|' + `$n; continue }
    `$b = 0; `$c = 0
    if ((Get-Item `$p).PSIsContainer) {
      foreach (`$f in (Get-ChildItem `$p -Recurse -File -EA SilentlyContinue)) { `$b += `$f.Length; `$c++ }
    } else {
      `$b = (Get-Item `$p).Length; `$c = 1
      # The cards are each character's row under who; any other file is not counted as people.
      if ((Split-Path -Leaf `$p) -eq 'characters.json') {
        try { 'CHARS|' + @((Get-Content `$p -Raw | ConvertFrom-Json).who.PSObject.Properties).Count } catch { }
      }
    }
    'ITEM|' + `$p + '|' + `$b + '|' + `$c
  }
  Read-ThornswoodMerchantStart `$r
}
"@

# Every root, not the last one. This held a single $root until 22 September,
# and the survey emits a ROOT line per server, so it kept whichever came last.
# On the VPS that is C:\Thornswood-Server-Dev, so every wipe ever run took the
# dev world, left the live world alone, and printed a list of both as though it
# had taken both. Nothing said otherwise and the live characters stayed.
$roots  = @()
$taskOf = @{}
$items  = @()
# -Server: which folders are that server, read before anything is listed, so
# the list says only what this run takes. Every line after a ROOT line is that
# root's, until the next.
$nameOf = @{}
foreach ($l in $lines) {
  $bits = "$l" -split '\|'
  if ($bits[0] -eq 'NAME') { $nameOf[$bits[1]] = $bits[2] }
  if ($bits[0] -eq 'WORLDERR') { Die "The world of the server at $($bits[1]) could not be counted ($($bits[2])), so it is not known what a wipe would take. Nothing was wiped." }
  if ($bits[0] -eq 'NAMEERR') {
    # Unreadable settings could be the server asked for, so -Server stops
    # rather than leave it; with no -Server every folder goes anyway.
    if ($Server) { Die "The server settings at $($bits[1]) could not be read ($($bits[2])), so it is not known whether that folder is $Server. Nothing was wiped." }
    Say "  the server settings at $($bits[1]) could not be read ($($bits[2]))" 'Yellow'
  }
}
$keep = $true
$ledgerBad = @()
$asideOf = @{}
foreach ($l in $lines) {
  $s = "$l"
  if ($s -eq 'NOROOT') { Die 'No server-settings.json anywhere under C:\ on that machine, so there is no server to wipe.' }
  $bits = $s -split '\|'
  if ($bits[0] -eq 'COPY') { Say "  left as it is: $($bits[1]), which no scheduled task runs (a deploy's set-aside copy, not a server)" 'DarkGray'; $keep = $false; continue }
  if ($bits[0] -eq 'ROOT') {
    $keep = (-not $Server) -or ($nameOf[$bits[1]] -eq $Server)
    if (-not $keep) { Say "  server at $($bits[1]) is not $Server, so it is left as it is" 'DarkGray'; continue }
  }
  if (-not $keep) { continue }
  switch ($bits[0]) {
    'ROOT'   { $roots += $bits[1]; Say "  server at $($bits[1])" 'DarkGray' }
    'TASK'   { $taskOf[$bits[1]] = $bits[2]; Say ("    run by the '{0}' task" -f $bits[2]) 'DarkGray' }
    'ASIDE'  { $asideOf[$bits[1]] = @($bits[2] -split ',' | Where-Object { $_ }) }
    'ITEM'  { $items += $bits[1]; Say ("  {0,8:n1} MB  {1}   ({2} file(s))" -f ([int64]$bits[2] / 1MB), $bits[1], $bits[3]) 'Yellow' }
    'CHARS' { Say ("  {0} character record(s) in characters.json" -f $bits[1]) 'Yellow' }
    'LEDGER' { Say ("  merchant ledger: {0} trader(s), {1} with a purse or goods, starts over with none" -f $bits[2], $bits[3]) 'Yellow' }
    'LEDGERERR' { $ledgerBad += ("  " + $bits[1] + ': ' + $bits[2]) ; Say ("  merchant ledger at {0}: {1}" -f $bits[1], $bits[2]) 'Red' }
    'NONE'  { Say ("  not there: {0}" -f $bits[1]) 'DarkGray' }
  }
}
if ($Server -and -not $roots.Count) { Die "No server on that machine says thornswoodServer is $Server in its server-settings.json, so nothing was wiped." }
# An undo sets aside whatever is there now, even nothing, and starts no merchant ledger over.
if ($items.Count -eq 0) { if ($Undo) { Say '  nothing is there now to set aside' 'DarkGray' } else { Die 'Nothing to wipe. Either it is already empty or the paths moved.' } }
if ($ledgerBad.Count -and -not $Undo) { Die ("The merchant ledger cannot start over on every server named, so nothing was stopped or moved:`n" + ($ledgerBad -join "`n")) }
if ($Undo) {
  <#
    ONLY THE NEWEST WORLD SET ASIDE COMES BACK (#8959). Each later wipe or
    undo set aside the world before it, so bringing back an older one would
    skip over a world people played in, and the site would put back lists
    for a world that is not the one coming back. So -Undo takes the newest
    world-before-<stamp> on every root it names, and stops before anything
    is stopped when that is not the one asked for.
  #>
  foreach ($r in $roots) {
    $a = @($asideOf[$r] | Where-Object { $_ } | Sort-Object)
    if ($a -notcontains $Undo) { Die "$r has no world-before-$Undo, so there is no world from that wipe to put back. Nothing was stopped or moved." }
    if ($a[-1] -ne $Undo) { Die "$r has a newer world set aside than $Undo (world-before-$($a[-1])), so putting $Undo back would skip it. Undo that one first. Nothing was stopped or moved." }
  }
}

if ($Survey) {
  Write-Host ''
  Say ("  -Survey: {0} thing(s) would go from {1} server folder(s). Nothing was stopped, held or moved." -f $items.Count, $roots.Count) 'Green'
  if (-not $NoPause) { [void](Read-Host 'Enter to close the survey') }
  exit 0
}

# ------------------------------------------------------------------- ask it ---
Write-Host ''
if ($Undo) {
  Say "  The world on $Server now is set aside, and the one the wipe of $Undo set aside comes back." 'Red'
  Say '  Anything made since that wipe goes with the world set aside; it is renamed,' 'DarkGray'
  Say '  not deleted, so this run can itself be undone with -Undo and its own stamp.' 'DarkGray'
}
else {
  Say '  Every character anybody has made on this server goes back to nothing.' 'Red'
  Say '  They are renamed rather than deleted, so this is undoable today, but' 'DarkGray'
  Say '  anybody who logs in after it starts over and that part is not.' 'DarkGray'
}
Write-Host ''
$word = $(if ($Undo) { 'UNDO' } else { 'WIPE' })
if ($Yes) {
  Say '  -Yes was passed, so it is not asking. Going ahead.' 'Yellow'
}
else {
  $typed = Read-Host "  Type $word to go ahead"
  if ($typed -cne $word) { Die 'Left alone.' }
}

# ------------------------------------------------------------------- do it ---
$rootsLit = Lit $roots
# Each root's server, as its settings said (NAME above), for the site's request.
$serverOfLit = (@($roots | ForEach-Object { (Lit @($_)) + ' = ' + (Lit @([string]$nameOf[$_])) }) -join '; ')
$siteDataLit = Lit @($SiteData)
$tasksLit = Lit @($roots | Where-Object { $taskOf.ContainsKey($_) } | ForEach-Object { $taskOf[$_] })

Head 'Stopping the servers'
<#
  NOTHING MOVES UNDER A SERVER THAT IS STILL RUNNING. A game server writes
  world and private while it runs, so a file moved from under it is written
  straight back, and the wipe is half done. Until 17 October this slept three
  seconds after ending the tasks and printed what it found still running by
  the program's path, which for the server is node.exe in Program Files and
  never matched, and moved everything anyway. Now: each task is ended, then
  every node or cmd whose command line names a server folder (with its
  trailing backslash, since C:\Thornswood-Server is a prefix of
  C:\Thornswood-Server-Dev), and the node each of those started, is ended
  too, the way Delete-Person.ps1 finds what runs from a folder. It is then
  asked again until none is left, ten seconds at most, and if any still is,
  the wipe stops here with nothing moved.
#>
$out = Remote @"
`$ErrorActionPreference = 'Continue'
$(Get-ThornswoodHoldScript -Script 'Wipe-Saves.ps1')
foreach (`$t in @($tasksLit)) {
  # Held until "Starting them again" below takes it away (#5155).
  Set-ThornswoodHold -Target `$t -Why 'wiping the saves' -By `$HoldBy
  `$null = & schtasks /end /tn `$t 2>&1
  'ended ' + `$t
}
function Holders {
  `$all = @(Get-CimInstance Win32_Process -EA SilentlyContinue | Where-Object { `$_.CommandLine })
  `$ids = @()
  foreach (`$r in @($rootsLit)) {
    `$mark = `$r.TrimEnd('\') + '\'
    foreach (`$p in `$all) {
      if (`$p.Name -match '^(node|cmd)(\d|\.)*\.exe$' -and `$p.CommandLine.IndexOf(`$mark, [StringComparison]::OrdinalIgnoreCase) -ge 0) { `$ids += [int]`$p.ProcessId }
    }
  }
  # A node started after the one its parent id names: a parent id outlives its process (#8384).
  `$started = @{}
  foreach (`$p in `$all) { `$started[[int]`$p.ProcessId] = `$p.CreationDate }
  foreach (`$p in `$all) { `$up = [int]`$p.ParentProcessId; if (`$p.Name -match '^node(\d|\.)*\.exe$' -and `$ids -contains `$up -and `$p.CreationDate -ge `$started[`$up]) { `$ids += [int]`$p.ProcessId } }
  return @(`$ids | Where-Object { `$_ -gt 0 -and `$_ -ne `$PID } | Sort-Object -Unique)
}
foreach (`$id in @(Holders)) { Stop-Process -Id `$id -Force -EA SilentlyContinue; 'ended process ' + `$id }
for (`$i = 0; `$i -lt 20 -and @(Holders).Count; `$i++) { Start-Sleep -Milliseconds 500 }
`$still = @(Holders)
if (`$still.Count) { 'STILLRUNNING|' + (`$still -join ',') } else { 'stopped' }
"@
$running = $false
foreach ($l in $out) {
  if ("$l" -like 'STILLRUNNING|*') { $running = $true; Say ("  still running from a server folder after being stopped: process " + "$l".Substring(13)) 'Red' }
  else { Say "  $l" }
}
if ($running) {
  # Nothing was moved and nothing will start them from here, so the watchdog
  # watches them again at once (#5155).
  Remote @"
$(Get-ThornswoodHoldScript)
foreach (`$t in @($tasksLit)) { Clear-ThornswoodHold -Target `$t }
"@ | ForEach-Object { Say "  $_" }
  Die 'A server is still running, so nothing was moved. Find what holds the folder (the process above) and run this again.' }

Head 'Moving the old storage aside'
$moved = Remote @"
`$ErrorActionPreference = 'Continue'
$ThornswoodReleaseList
$ThornswoodWorld
$FreshLedger
$WipeRequest
$WipeUndo
`$serverOf = @{ $serverOfLit }
# -Undo's stamp, or none for a wipe (#8959): checked digits and a dash, so it goes across as it is.
`$undo = '$Undo'
# What moves aside, read once here for the move and the undo.
`$moveNames = @($movesLit)
foreach (`$r in @($rootsLit)) {
`$failed = `$false
# A world in MongoDB (#6237) is read out into world-before-<stamp>\changeForms,
# the folder a file world is renamed to, and only then taken out of the
# database (World.ps1), so the set-aside world is in the same place either way.
`$w = Open-ThornswoodWorld `$r '$stamp'
if (`$w.Stop) { `$failed = `$true; 'FAILED ' + `$r + '  ' + `$w.Stop }
elseif (`$w.Driver -eq 'mongodb') {
  `$before = Join-Path `$r 'world-before-$stamp\changeForms'
  try {
    [void][IO.Directory]::CreateDirectory(`$before)
    foreach (`$f in @(Get-ChildItem -LiteralPath `$w.Forms -Filter *.json -File)) { Move-Item -LiteralPath `$f.FullName -Destination (Join-Path `$before `$f.Name) -EA Stop }
    `$saved = Save-ThornswoodWorld `$w
    if (`$saved -like 'STOP|*') { throw `$saved.Substring(5) }
    Remove-Item -LiteralPath (Split-Path -Parent `$w.Forms) -Recurse -Force
    'moved  ' + `$w.Db + ' in MongoDB  ->  ' + `$before + ' (' + `$saved + ')'
  } catch { `$failed = `$true; 'FAILED ' + `$w.Db + ' in MongoDB  ' + `$_.Exception.Message }
}
foreach (`$n in `$moveNames) {
  if (`$n -eq 'world' -and `$w.Driver -eq 'mongodb') { continue }
  `$p = Join-Path `$r `$n
  if (-not (Test-Path `$p)) { continue }
  `$leaf = Split-Path -Leaf `$p
  `$dir  = Split-Path -Parent `$p
  if (`$leaf -like '*.json') {
    # Each json file keeps its own name, or a fresh world would
    # come up with the property register saved as characters-before-<stamp>.
    `$to = Join-Path `$dir ((`$leaf -replace '[.]json$', '') + '-before-$stamp.json')
  }
  elseif (`$leaf -eq 'world') { `$to = Join-Path `$dir ('world-before-$stamp') }
  # The written books folder and each .initialized mark keep their own names too.
  else { `$to = Join-Path `$dir (`$leaf + '-before-$stamp') }
  try { Move-Item -LiteralPath `$p -Destination `$to -Force -EA Stop; 'moved  ' + `$p + '  ->  ' + `$to }
  catch { `$failed = `$true; 'FAILED ' + `$p + '  ' + `$_.Exception.Message }
}
# Undoing a wipe (#8959): the fresh world just went aside under this run's
# stamp, and the world the wipe of `$undo set aside comes back (WipeUndo), so
# no fresh ledger and no release list: every register comes back whole.
if (`$undo) {
  if (`$failed) { 'UNDONOTE|' + `$r + ': nothing was put back, because the world now did not all move aside' }
  else {
    `$back = @(Restore-ThornswoodWipeAside -Root `$r -Undo `$undo -Stamp '$stamp' -World `$w -Moves `$moveNames)
    `$back
    if (@(`$back | Where-Object { "`$_" -like 'FAILED*' }).Count) { 'UNDONOTE|' + `$r + ': the site was not asked to put the lists back, because the world did not all come back' }
    # The site's lists for this server (#8959): a request that puts them back.
    else { Write-ThornswoodWipeRequest -Data $siteDataLit -Root `$r -Server ([string]`$serverOf[`$r]) -Stamp '$stamp' -Undoes `$undo }
  }
  continue
}
# The merchant ledger starts over in its place (the comment above FreshLedger).
if (-not `$failed) {
  try { New-ThornswoodFreshMerchantLedger `$r '$stamp' }
  catch { `$failed = `$true; 'FAILED ' + (Join-Path `$r 'private\merchant-ledger.json') + '  ' + `$_.Exception.Message }
}
# The release list (#2668): every character in the world just set aside, by
# form id, with the ids of a list set aside carried over. Not on a server
# whose move did not finish, where a register marked done would still be there.
if (`$failed) { 'RELEASENOTE|' + `$r + ': no release list, because the move did not finish' }
else {
  `$cf = Join-Path `$r 'world-before-$stamp\changeForms'
  # The characters by the one rule (#5168): a runtime form's hex name and a
  # profileId above 0, so 1f.json is named as 12.json is.
  `$chars = Get-ThornswoodCharacterForms `$cf
  `$chars.notes
  `$found = Get-ThornswoodCharacterIds `$chars.files
  `$found.notes
  # The lists set aside are carried: the requests, and what a server took and
  # had not finished (deleted-characters.taken.json, #4920), or was taking.
  Write-ThornswoodReleaseList -Root `$r -Actors `$found.ids -Carry @((Join-Path `$r 'private\deleted-characters-before-$stamp.json'), (Join-Path `$r 'private\deleted-characters.taken-before-$stamp.json'), (Join-Path `$r 'private\deleted-characters.taking-before-$stamp.json')) -Done @($wipeDoneLit) -ClearFreezes
  # The site's lists for this server (#7498): a request the site takes.
  Write-ThornswoodWipeRequest -Data $siteDataLit -Root `$r -Server ([string]`$serverOf[`$r]) -Stamp '$stamp'
}
}
"@
$bad = $false
foreach ($l in $moved) {
  $b = "$l" -split '\|'
  if ("$l" -match '^FAILED') { $bad = $true; Say "  $l" 'Red' }
  elseif ($b[0] -eq 'RELEASE') {
    if ($b[1] -eq 'none') { Say '  release list: nobody to name' 'DarkGray' }
    else { Say ("  release list: {0}, {1} character(s) and {2} profile(s) carried over; the first start lets the merchant ledger go of them" -f $b[1], $b[3], $b[2]) 'Green' }
  }
  elseif ($b[0] -eq 'RELEASENOTE') { Say "  $($b[1])" 'Yellow' }
  # The site's request (#7498): every account's list for that server empties
  # as the site next answers the door or the menu.
  elseif ($b[0] -eq 'WIPEREQ') {
    if ($Undo) { Say ("  the launcher's lists: every account's {0} characters from before the wipe of {1} come back to its menu and the door as the site next reads them ({2})" -f $b[2], $Undo, $b[3]) 'Green' }
    else { Say ("  the launcher's lists: every account's {0} characters go from its menu and the door as the site next reads them ({1})" -f $b[2], $b[3]) 'Green' }
  }
  elseif ($b[0] -eq 'UNDONOTE') { Say "  $($b[1])" 'Red' }
  elseif ("$l" -like 'NOTE   *') { Say "  $l" 'Yellow' }
  elseif ($b[0] -eq 'WIPEREQNOTE') { Say "  $($b[1])" 'Yellow' }
  elseif ($b[0] -eq 'WIPEREQBAD') { Say "  $($b[1])" 'Red' }
  # Everything moved, so the wipe stands; what holds the list is said in red.
  elseif ($b[0] -eq 'RELEASEBAD') { Say "  $($b[1])" 'Red' }
  else { Say "  $l" 'Green' }
}
if ($bad) {
  # A half-moved world never starts (#4196). Started, it came up with the
  # characters gone and the other registers still the old world's, and a run
  # again moved that fresh world aside too. So the servers stay stopped and
  # held, the lines above say what moved and what did not, and the run ends 1.
  $didMove = @($moved | Where-Object { "$_" -match '^moved  ' }).Count
  $didNot = @($moved | Where-Object { "$_" -match '^FAILED' }).Count
  Say ("  {0} moved aside and {1} not, so the servers are left stopped and held: none is started on a half-moved world." -f $didMove, $didNot) 'Red'
  Say '  Put back what moved (each moved line above says where it went), let go of' 'Yellow'
  Say '  whatever holds the files that failed, and run this again.' 'Yellow'
  Die 'The move did not finish, so no server was started.'
}

Head 'Starting them again'
$out = Remote @"
`$ErrorActionPreference = 'Continue'
$(Get-ThornswoodHoldScript)
foreach (`$t in @($tasksLit)) { `$null = & schtasks /run /tn `$t 2>&1 }
Start-Sleep -Seconds 12
# Started: the watchdog watches them again (#5155).
foreach (`$t in @($tasksLit)) { Clear-ThornswoodHold -Target `$t }
foreach (`$r in @($rootsLit)) {
  `$r
  `$cf = Join-Path `$r 'private\characters.json'
  if (Test-Path `$cf) {
    try { `$j = Get-Content `$cf -Raw | ConvertFrom-Json; '  now  ' + @(`$j.who.PSObject.Properties).Count + ' character record(s)' } catch { '  now  characters.json is there but unreadable yet' }
  } else { '  now  no characters.json yet, which is what empty looks like' }
  # The tail is read per server and only two lines each, because six lines of
  # one server's log was what made a wipe that touched one of them read as
  # though it had done the lot.
  `$lg = Join-Path `$r 'server.log'
  if (Test-Path `$lg) { Get-Content `$lg -Tail 2 | ForEach-Object { '  log  ' + `$_ } }
}
"@
foreach ($l in $out) { Say "  $l" 'DarkGray' }

Head 'Done'
if ($Undo) { Say "  The world the wipe of $Undo set aside is back, and the one it replaced is beside it with today's stamp ($stamp)." 'Green' }
else { Say '  The old storage is beside the new one with today''s date on it.' 'Green' }
Say '  The game server deletes it 30 days from today and says so in server.log;' 'DarkGray'
Say '  until then it can be put back with -Undo and its stamp.' 'DarkGray'
Write-Host ''
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
