# scripts/tests/test-5014-rehearse-deletion.ps1
#
# #5014. Rehearse-OnBox.ps1 -Deletion: a backup from before a deletion is
# restored, the recorded request is reapplied, and the person is gone again
# and stays gone once the server has started. This holds the check itself to
# its word: it fails when the reapply is left out, when the gamemode does not
# let go, and when the person was never there to delete.
#
# The rehearsal's own functions, Rehearse-Person.js and Delete-Person.ps1 run
# as they are, on a made-up world in a scratch folder. Stand-ins: the restore
# (the zip unpacked, what was there set aside, as Restore-Server.ps1 does),
# the server (what the release block and the engine's Delete leave) and the
# bot. The release block itself is game/tests/test-2351-release-registers.js.
#
# pwsh -NoProfile -File scripts/tests/test-5014-rehearse-deletion.ps1
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
# The rehearsal's own folder, which its functions below read as $Here.
$Here = Join-Path $Repo 'scripts/vps'
$path = Join-Path $Repo 'scripts/vps/Rehearse-OnBox.ps1'
$src = [IO.File]::ReadAllText($path) -replace "`r`n", "`n"
$script:fails = 0; $script:passes = 0
function Yes([string]$what, [bool]$ok) {
  if ($ok) { $script:passes++; Write-Host "PASS  $what" } else { $script:fails++; Write-Host "FAIL  $what" }
}

# ---- the run's own lines, read ----
$verb = (Get-Content -LiteralPath (Join-Path $Repo 'scripts/vps/gate/verbs.json') -Raw | ConvertFrom-Json).verbs.'Rehearse-Restore'
Yes 'the gate''s Rehearse-Restore takes -Deletion, and names what it runs for it' ($verb.params.Deletion -eq 'switch' -and
  $verb.reads -contains 'scripts/vps/Delete-Person.ps1' -and $verb.reads -contains 'scripts/vps/Rehearse-Person.js')
$again = $src.IndexOf('Invoke-DeletedRestore $restoreIt')
$start = $src.IndexOf("Step '6. start the rehearsal server'")
$bot = $src.IndexOf("Invoke-Check `$json`n")
$gone = $src.IndexOf("    Wait-PersonGone`n")
$second = $src.IndexOf('Start-Rehearsal -Own', $gone)
$last = $src.IndexOf("Invoke-Person @('gone'", $second)
Yes 'the request is reapplied before node starts, and the person read back after it, then after a second start' (
  $again -gt 0 -and $again -lt $start -and $start -lt $bot -and $bot -lt $gone -and $gone -lt $second -and $second -lt $last)
Yes 'it goes with no load order change' ($src.Contains('if ($Deletion -and ($Reorder -or $KeepWorldMove)) { Fail'))

# ---- the run's own functions, on a made-up world ----
$ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$null)
foreach ($n in 'Fail', 'Invoke-Person', 'New-PlantedBackup', 'Invoke-DeletePerson', 'Invoke-DeletedRestore', 'Wait-PersonGone') {
  $f = @($ast.FindAll({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $n }, $false))
  if ($f.Count -ne 1) { throw ('Rehearse-OnBox.ps1 has no one ' + $n) }
  . ([scriptblock]::Create($f[0].Extent.Text))
}
$script:said = @()
function Say($m) { $script:said += "$m" }
$realDelete = ${function:Invoke-DeletePerson}
$nodeExe = (Get-Command node).Source
$personJs = Join-Path $Repo 'scripts/vps/Rehearse-Person.js'
$T = Join-Path ([IO.Path]::GetTempPath()) ('tw-5014-' + [Guid]::NewGuid().ToString('N'))
$KeyFile = Join-Path $T 'no-key'
$LetGoMinutes = 0.02
$P1 = 1909688825
function Put([string]$file, [string]$text) {
  [void][IO.Directory]::CreateDirectory((Split-Path -Parent $file))
  [IO.File]::WriteAllText($file, $text)
}
function Text([string]$file) { return [IO.File]::ReadAllText($file) }
# What the gamemode and the engine leave of the characters on the list.
$letGoJs = @'
const fs = require('fs'), path = require('path');
const root = process.argv[2], priv = path.join(root, 'private'), list = path.join(priv, 'deleted-characters.json');
if (fs.existsSync(list)) {
  const { profiles, actors } = JSON.parse(fs.readFileSync(list, 'utf8'));
  const mine = (n) => profiles.includes(Number(n));
  for (const a of actors) {
    const desc = (a - 0xff000000).toString(16), f = path.join(root, 'world', 'changeForms', desc + '.json');
    fs.writeFileSync(f, JSON.stringify({ recType: 1, formDesc: desc, baseDesc: '7:Skyrim.esm', profileId: -1, isDeleted: true, dynamicFields: {}, appearanceDump: null }));
  }
  const edit = (n, change) => { const f = path.join(priv, n), d = JSON.parse(fs.readFileSync(f, 'utf8')); change(d); fs.writeFileSync(f, JSON.stringify(d)); };
  const drop = (o, of) => { for (const k of Object.keys(o)) if (mine(of(k))) delete o[k]; };
  edit('characters.json', (d) => drop(d.who, (k) => k));
  edit('take-limit.json', (d) => drop(d.counts, (k) => k.split('|')[0]));
  edit('last-left.json', (d) => drop(d, (k) => k));
  if (process.argv[3] !== 'keep-farm') edit('farm-claims.json', (d) => { drop(d.claims, (k) => k); drop(d.seeded, (k) => k); });
  fs.unlinkSync(list);
}
'@
# One rehearsal from the backup to the read back; '' or why it stopped.
# $Server is what starts: 'whole', 'keep-farm', or 'none'.
function Rehearse([string]$Name, [string]$Server = 'whole', [scriptblock]$Before = {}) {
  $script:said = @()
  $script:restores = 0
  $script:Root = Join-Path $T ($Name + '/root'); $script:Work = Join-Path $T ($Name + '/work')
  $script:personFile = Join-Path $script:Work 'person.json'
  foreach ($d in $script:Root, $script:Work) { [void][IO.Directory]::CreateDirectory($d) }
  Put (Join-Path $script:Root 'server-settings.json') '{}'
  $restore = {
    $script:restores++
    foreach ($n in 'world', 'private') {
      $was = Join-Path $Root $n
      if (-not (Test-Path -LiteralPath $was)) { continue }
      $aside = Join-Path $Root ('world-before-restore-20261227-00000' + $script:restores)
      [void][IO.Directory]::CreateDirectory($aside)
      Move-Item -LiteralPath $was -Destination (Join-Path $aside $n)
    }
    $to = Join-Path $Work ('unzipped-' + $script:restores)
    [IO.Compression.ZipFile]::ExtractToDirectory($restoreFrom, $to)
    foreach ($n in 'world', 'private') { Move-Item -LiteralPath (Join-Path $to "game-dev/$n") -Destination (Join-Path $Root $n) }
    Remove-Item -LiteralPath $to -Recurse -Force
  }
  try {
    $script:restoreFrom = New-PlantedBackup $backup
    & $Before
    Invoke-DeletedRestore $restore
    if ($Server -ne 'none') { & $nodeExe $serverJs $script:Root $Server }
    Wait-PersonGone
    return ''
  } catch { return $_.Exception.Message }
}

try {
  $Which = 'dev'
  # Delete-Person.ps1 asks Windows whether this is the box; its own switch
  # for a harness answers that, and nothing else about it changes.
  $deletePerson = Join-Path $T 'delete.ps1'
  Put $deletePerson ('param($DiscordId, [switch]$Delete, $By, [switch]$Reapply, $SiteRoot, $GameRoot, $DevGameRoot, $VoiceRoot, $DevVoiceRoot, $BotRoot, $RecordRoot, $BackupTask)' +
    "`n& '" + (Join-Path $Repo 'scripts/vps/Delete-Person.ps1') + "' @PSBoundParameters -AllowGamingPc`nexit `$LASTEXITCODE")
  $serverJs = Join-Path $T 'server.js'; Put $serverJs $letGoJs
  $b = Join-Path $T 'backup'
  $mine = '{"recType":1,"formDesc":"1f","profileId":' + $P1 + ',"isDeleted":false,"dynamicFields":{"a":1},"appearanceDump":{"name":"Somebody"}}'
  Put (Join-Path $b 'game-dev/world/changeForms/1f.json') $mine
  Put (Join-Path $b 'game-dev/private/characters.json') ('{"who":{"' + $P1 + '":{"name":"Somebody"}}}')
  Put (Join-Path $b 'game-dev/private/farm-claims.json') ('{"at":1,"claims":{"' + $P1 + '":{"by":' + $P1 + ',"at":1,"cell":"3c:Skyrim.esm","x":1,"y":1}},"seeded":{}}')
  Put (Join-Path $b 'bot/bot.env.json') '{"inert":true}'
  $backup = Join-Path $T 'backup.zip'
  [IO.Compression.ZipFile]::CreateFromDirectory($b, $backup)

  $why = Rehearse 'whole'
  if ($why) { $script:said | ForEach-Object { Write-Host ('      ' + $_) } }
  Yes ('restored, deleted, restored again, reapplied and started: the person is gone ' + $why) ($why -eq '')
  $log = $script:said -join "`n"
  Yes '  they were back after the second restore' ($script:restores -eq 2 -and [regex]::Matches($log, 'PERSON THERE').Count -eq 2)
  Yes '  the request is recorded once, in the rehearsal''s own record' (@([IO.File]::ReadAllLines((Join-Path $script:Work 'deletions/requests.jsonl'))).Count -eq 1)
  Yes '  somebody else''s character, card and farm are as the backup had them' ((Text (Join-Path $script:Root 'world/changeForms/1f.json')) -ceq $mine -and
    (Text (Join-Path $script:Root 'private/characters.json')).Contains("$P1") -and (Text (Join-Path $script:Root 'private/farm-claims.json')).Contains("$P1"))
  Yes '  the rest of the unpacked backup is not left in the work folder' (-not (Test-Path -LiteralPath (Join-Path $script:Work 'opened')) -and -not (Test-Path -LiteralPath (Join-Path $script:Work 'planted')))

  # The reapply left out: everything else runs, and the check has to fail.
  function Invoke-DeletePerson([hashtable]$Words, [string]$Need) { if (-not $Words.Reapply) { & $realDelete $Words $Need } }
  $why = Rehearse 'no-reapply'
  Yes ('with the reapply left out it fails: ' + $why) ($why -match 'was not let go' -and ($script:said -join "`n").Contains('STILL|the character, in the world'))
  ${function:Invoke-DeletePerson} = $realDelete

  $why = Rehearse 'not-taken' 'none'
  Yes ('a server that never takes the list fails it: ' + $why) ($why -match 'still holds the list')
  $why = Rehearse 'farm-kept' 'keep-farm'
  Yes ('one register that still names them fails it: ' + $why) ($why -match 'was not let go' -and ($script:said -join "`n").Contains('STILL|private/farm-claims.json'))

  # The backup without the person: nothing would be proved, so it stops.
  $why = Rehearse 'never-there' 'whole' { $script:restoreFrom = $backup }
  Yes ('a person who was never restored stops it: ' + $why) ($why -match 'deleting them would prove nothing')

  # A folder that still names a server's own database is never touched.
  $script:Root = Join-Path $T 'whole/root'
  Put (Join-Path $script:Root 'server-settings.json') '{"databaseDriver":"mongodb","databaseName":"thornswood-dev","databaseUriFile":"x"}'
  $why = ''; try { Invoke-DeletePerson @{ Reapply = $true; Delete = $true } 'REAPPLIED:' } catch { $why = $_.Exception.Message }
  Yes ('a server''s own database is refused: ' + $why) ($why -match 'thornswood-dev, not the rehearsal''s database')
} finally { if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force } }

Write-Host ''
Write-Host "$($script:passes) passed, $($script:fails) failed"
if ($script:fails) { exit 1 }
