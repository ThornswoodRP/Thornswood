<#
  vps-nightly-backup.ps1

  Runs on the VPS, once a night, as the scheduled task that Install-Backup.ps1
  puts there. Not meant to be run from this machine; Install-Backup.ps1 sends
  it up. After the nightly task ends, Send-Backups.ps1 sends encrypted
  copies to the Oracle VM, which copies them to Google Drive (#5965).

  What it takes, and why each one:
    world                 the characters. Every person who plays here is a
                          change form in that folder and nowhere else. It is
                          about 2 MB. This is the only thing here that people
                          would grieve over.
    private               the door list, who is allowed in, the door log
    data                  the door's own records and the online count
    server-settings.json  the port, the name, the load order
    gamemode.js           so a restore is a working server and not a puzzle
    gamemode-tables       the tables gamemode.js reads as it loads (#5191),
                          which it cannot start without
    the site's uploads    the gallery's pictures and what staff put up;
                          every upload, including larger recordings
    the feed's store      each channel's feed generations (version\, #2727),
                          published.json, launchers.txt, releases.txt and
                          history, not assets
    the site's data       linked Discord accounts, the boards, the documents
    the bot's config      bot.env.json
    the bot's join record joins.json, which arrival each person was
    the deletion record   requests.jsonl, every deletion request carried out
                          (Delete-Person.ps1, #2351), so a restore reapplies
                          them before anything starts
    the Caddyfile         whatever is answering on 443 for thornswood.net

    the dev server        its world, private, data, server-settings.json,
                          gamemode.js and gamemode-tables, under game-dev. Since issue #401: dev
                          is where new work is tested before it goes live, so
                          the characters there are somebody's afternoon too,
                          and it is a few MB.

  What it leaves: node_modules, the installer under the site's public folder,
  the dev voice service, and anything over the size cap. All of those come
  back from the repo. Uploads are always taken in full.

  A server that keeps its world in MongoDB (#6237) has it read out instead,
  with the backup user (MongoUri), into the same place in the backup:
  game\world\changeForms, one file per form, named and laid out as the
  file driver lays out a world, so a restore, a rehearsal and a deletion
  read either alike (World.ps1, beside this on the box as world.ps1, which
  Install-Backup.ps1 sends with it). MongoDB keeps each document whole, so
  none is torn; one saved while it is read may be the newer save or the one
  before. A world that could not be read out is said, and the run ends
  non-zero once the rest is taken.

  The server writes world while this runs, so a file can be caught half
  written. Every .json taken from a world folder is read back, and one that
  does not parse is copied again a moment later; one that still does not is
  counted as torn in the log and in NOTES.txt, so a backup that caught the
  server mid-save says so instead of looking whole.

  Encrypted, because the point of a backup is that it lives somewhere other
  than the box, and everything above is either somebody's account or a
  password. AES-256-CBC with an HMAC-SHA256 over the ciphertext, the key
  stretched out of a passphrase with PBKDF2. The passphrase lives in a file
  whose location is set below and never appears in this script, in the task
  definition, or in the log.

  Kept: seven daily and four weekly. A weekly is whichever run lands on a
  Sunday. A copy made without the game servers is marked .incomplete when it
  is made and never pushes a whole copy out (#4205). Nothing else is deleted,
  ever, including anything a person put in that folder by hand.

  A -Plain run is never one of them (#4848). Its zip is not encrypted, so it
  goes in the plain folder under the backup folder, as
  thornswood-plain-<stamp>.zip, where retention and Send-Backups.ps1 never
  look, and it never takes a daily or weekly place. It is for working out
  what is wrong now, so that folder holds the newest one only: a -Plain run
  deletes the plain copies an earlier one left there, with their marks, and
  nothing else.

  Restoring one is RESTORING.md in the ops repo, which is also how you check that any of
  this works. A backup nobody has restored is a guess.
#>
[CmdletBinding()]
param(
  [string]$GameRoot   = 'C:\Thornswood-Server',
  [string]$DevGameRoot = 'C:\Thornswood-Server-Dev',
  [string]$SiteRoot  = 'C:\Thornswood-Docs',
  [string]$BotRoot    = 'C:\Thornswood-Bot',
  [string]$CaddyRoot  = 'C:\Thornswood-Caddy',
  [string]$VoiceRoot  = 'C:\Thornswood-Voice',
  # The record of completed deletion requests (Delete-Person.ps1, #2351).
  [string]$DeletionRoot = 'C:\Thornswood-Deletions',
  [string]$Out        = 'C:\Thornswood-Backup',
  # The backup user's connection file (Install-Mongo.ps1, #6237), which this
  # task alone of the tasks may read: a server that keeps its world in
  # MongoDB is read out with it. Its role reads every world and changes none.
  [string]$MongoUri   = 'C:\Thornswood-Mongo\access\backup.uri',
  # The passphrase. Created by Install-Backup.ps1 if it is not already there,
  # and the one thing in all of this that has to be kept somewhere else as
  # well: lose it and the backups are noise.
  [string]$KeyFile    = 'C:\Thornswood-Backup\key.txt',
  [int]$KeepDaily     = 7,
  [int]$KeepWeekly    = 4,
  # Per file. The installer is the only thing that goes near it.
  [int]$MaxFileMB     = 200,
  # Warn at this total size, but always take every upload. Kept as an option
  # for existing tasks; it no longer discards larger recordings.
  [int]$MaxUploadsMB  = 300,
  # Take the copy but do not encrypt it. For working out what is wrong, never
  # for a backup that is kept: it goes in <Out>\plain, apart from the kept
  # copies (#4848).
  [switch]$Plain
)

$ErrorActionPreference = 'Stop'

# The task's own places, set before any command is looked up (#4309). It runs
# as LOCAL SERVICE (#2612), and every LOCAL SERVICE task on the box, the game
# servers, voice and Caddy among them, shares that account's one profile.
# PowerShell looks for a module in that profile's Documents\PowerShell\Modules
# before its own folders, and keeps temporary files in its AppData\Local\Temp.
# So any of those tasks could put a module there for this one to load, or
# open what it stages. Modules come only from PowerShell's own folder and the
# machine's, which only administrators may write, and temp is a folder in
# $Out, which only this task, SYSTEM and Administrators may open.
$env:PSModulePath = (@(
    [IO.Path]::Combine($PSHOME, 'Modules'),
    [IO.Path]::Combine($env:ProgramFiles, 'PowerShell', 'Modules'),
    [IO.Path]::Combine($env:SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'Modules')
  ) -join [IO.Path]::PathSeparator)
$ownTemp = [IO.Path]::GetFullPath([IO.Path]::Combine($Out, 'temp'))
$env:TEMP = $ownTemp
$env:TMP = $ownTemp

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log   = Join-Path $Out 'backup.log'

function Note($m) {
  $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m
  Write-Host $line
  try { Add-Content -LiteralPath $log -Value $line -Encoding UTF8 } catch { }
}

$pass = $null
if (-not $Plain) {
  if (-not (Test-Path -LiteralPath $KeyFile)) { throw 'No backup passphrase file. No archive was created.' }
  # "$()": an empty file reads as $null (even through [string](...)), and a method on $null throws. Without it the
  # line below, which says the file is empty, was never reached.
  $pass = ("$(Get-Content -LiteralPath $KeyFile -Raw)").Trim()
  if (-not $pass) { throw 'The backup passphrase file is empty. No archive was created.' }
}

if (-not (Test-Path $Out)) { [void](New-Item -ItemType Directory -Path $Out -Force) }
# The temp folder set above, made once the passphrase has read, so a run
# that stops on it leaves no folder behind.
[void][IO.Directory]::CreateDirectory($ownTemp)
Note "---- nightly backup $stamp ----"

# The server folders' turn, which the server installs and deploys take too
# (#3247). A copy of scripts\deploy\ServerFolderTurn.ps1 below its header:
# this script runs on its own on the box, from the task Install-Backup.ps1
# makes. scripts\tests\test-3247-server-folder-turn.ps1 fails when the two differ.
# ---- ServerFolderTurn.ps1 (copy) ----

# The server folders' turn (#3247). The nightly backup reads each game
# server's folder while it runs, and a server install or deploy stops that
# server and renames its folder or its files. On 22 Oct 2026 at 2:21 AM a dev
# publish stopped dev and was refused the folder swap ("Access to the path is
# denied"), because the backup, started 2:15 AM, still had files open under
# it: its log has game-dev\world taken from 2:19:33 to 2:22:00 AM, and the
# dev folders done at 2:27:01 AM. Nothing made the two take turns.
#
# So each takes the turn first: the backup for as long as it reads the server
# folders, an install or a deploy before it stops a server, held until the
# script ends. The turn is server-folders.turn in the backup's own folder
# (C:\Thornswood-Backup on the box, beside the server folders), opened with
# no sharing, so only one process at a time has it open, and Windows gives
# it back when that process ends however it ends: no turn is ever left taken
# by a run that died. Whoever has it writes who and since when beside it, in
# server-folders.turn.who, for the one waiting to say. With no backup folder
# beside the server folders (a scratch root in a harness, a box the backup
# was never installed on) there is nothing to take turns with, and it hands
# back $null.
#
# Hands back the open file, which the caller keeps until it is done; throws
# when the turn has not come in $WaitSeconds, naming who has it, so the
# caller refuses with nothing stopped. $Tell says the one line about waiting.
function Enter-ThornswoodServerFolderTurn([string]$Folder, [string]$Who, [int]$WaitSeconds, [scriptblock]$Tell) {
  if (-not (Test-Path -LiteralPath $Folder -PathType Container)) { return $null }
  $turn = Join-Path $Folder 'server-folders.turn'
  $note = Join-Path $Folder 'server-folders.turn.who'
  $until = (Get-Date).AddSeconds($WaitSeconds)
  $told = $false
  while ($true) {
    try {
      $held = [IO.File]::Open($turn, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
      [IO.File]::WriteAllText($note, ($Who + ', pid ' + $PID + ', since ' + (Get-Date).ToString('h:mm:ss tt')))
      return $held
    } catch [IO.IOException] {
      # Only "another process has it open" is a wait: 0x80070020 or 21 on
      # Windows, 11 where .NET locks with flock. Anything else is thrown.
      $e = $_.Exception
      if ($e.GetType() -ne [IO.IOException] -or @(0x80070020, 0x80070021, 11) -notcontains $e.HResult) { throw }
      $who = ''
      try { $who = [IO.File]::ReadAllText($note).Trim() } catch { $who = 'a run that has not said who it is (' + $_.Exception.Message + ')' }
      if ((Get-Date) -ge $until) { throw ('the server folders are still taken after ' + $WaitSeconds + ' s, by ' + $who) }
      if (-not $told) { [void](& $Tell ('waiting for the server folders, which ' + $who + ' has')); $told = $true }
      Start-Sleep -Seconds 2
    }
  }
}
# ---- end ServerFolderTurn.ps1 ----

# ---------------------------------------------------------------- gather ----
$ownedStage = Join-Path $ownTemp ("thornswood-backup-" + $stamp + "-" + [Guid]::NewGuid().ToString("N"))
$ownedStage = [IO.Path]::GetFullPath($ownedStage)
$stageRoot = $ownTemp.TrimEnd("\") + "\"
if (-not $ownedStage.StartsWith($stageRoot, [StringComparison]::OrdinalIgnoreCase)) { throw "Backup stage is outside the backup's own temp folder." }
$stage = Join-Path $ownedStage 'payload'
$zip = Join-Path $ownedStage 'archive.zip'
$archive = Join-Path $Out ("thornswood-$stamp.zip")
# Where a -Plain run's zip goes: a folder of its own under Out, under a name
# of its own, so retention below and the fetch on the other machine, which
# list Out itself for thornswood-<stamp>.zip(.enc), never see it (#4848).
$plainDir = Join-Path $Out 'plain'
$plainCopy = Join-Path $plainDir ("thornswood-plain-$stamp.zip")
$stageOwned = $false
$cap = $MaxFileMB * 1MB
$took = 0
$skipped = 0
# Places the task could not read (#2612). It runs as LOCAL SERVICE with a SID
# of its own, so a folder that never got its read rule is said, by name, and
# the run ends non-zero, rather than a smaller backup that looks whole.
$denied = 0
# Uploads a -Complete Grab could not take whole (#4849): a file held or
# unreadable, or a folder that would not list. Each is said by name as NOT
# TAKEN, left out of the archive, and fails the run at the end like NO
# ACCESS; the rest of the night, the characters first, is still written.
$notTaken = 0

try {
  # The temporary copies include credentials, so the stage is made with its
  # rules already on it, taking nothing from the folder above (#4309). Made
  # first and locked after, it was open for that moment to whoever the temp
  # folder lets in. Everything under it takes these rules.
  $acl = [Security.AccessControl.DirectorySecurity]::new()
  $acl.SetAccessRuleProtection($true, $false)
  $me = [Security.Principal.WindowsIdentity]::GetCurrent()
  $currentSid = $me.User
  # As LOCAL SERVICE (#2612) the account is shared with every other LOCAL
  # SERVICE task, the game servers, voice and Caddy among them, so the stage
  # goes to the task's own SID instead, never to LOCAL SERVICE as a whole.
  if ($currentSid.Value -eq 'S-1-5-19') {
    $taskSid = @($me.Groups | Where-Object { $_.Value -like 'S-1-5-87-*' }) | Select-Object -First 1
    if (-not $taskSid) { throw 'Running as LOCAL SERVICE without a SID of its own, so the stage would be open to every LOCAL SERVICE task. Run Install-Backup.ps1 again.' }
    $currentSid = [Security.Principal.SecurityIdentifier]::new($taskSid.Value)
  }
  foreach ($sid in @($currentSid, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'), [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
    [void]$acl.AddAccessRule($rule)
  }
  if ([IO.Directory]::Exists($ownedStage)) { throw "Backup stage $ownedStage is already there." }
  [void][IO.FileSystemAclExtensions]::Create([IO.DirectoryInfo]::new($ownedStage), $acl)
  $stageOwned = $true
  [void](New-Item -ItemType Directory -Path $stage)
function Grab($from, $to, [switch]$Complete) {
  # A place inside a folder the task may not list makes Test-Path throw
  # under Stop instead of saying no: the deletion record once Delete-Person.ps1
  # has locked C:\Thornswood-Deletions, measured on the runners on 19 Oct
  # (#2833). That is NO ACCESS like a copy refused below, counted for the
  # failure at the end, and the rest of the night is still backed up.
  try { $there = Test-Path -LiteralPath $from -ErrorAction Stop }
  catch {
    if ($_.Exception -is [UnauthorizedAccessException]) { Note "  NO ACCESS $from"; $script:denied++; return }
    throw
  }
  if (-not $there) { Note "  missing   $from"; return }
  $dest = Join-Path $stage $to
  $item = Get-Item -LiteralPath $from
  if (-not $item.PSIsContainer) {
    if (-not $Complete -and $item.Length -gt $cap) { Note ("  too big   $from"); $script:skipped++; return }
    $parent = Split-Path -Parent $dest
    if (-not (Test-Path $parent)) { [void](New-Item -ItemType Directory -Path $parent -Force) }
    try { Copy-Item -LiteralPath $from -Destination $dest -Force -ErrorAction Stop }
    catch {
      if ($_.Exception -is [UnauthorizedAccessException]) { Note "  NO ACCESS $from"; $script:denied++; return }
      throw
    }
    $script:took++
    return
  }
  $n = 0
  # Listed from the long path. $from may be the short 8.3 form, and
  # FullName is not: cutting by the short length takes the wrong relative
  # path (issue #1156).
  $listedFrom = $item.FullName
  $listErr = $null
  $files = @(Get-ChildItem -LiteralPath $listedFrom -Recurse -File -EA SilentlyContinue -ErrorVariable listErr)
  foreach ($e in @($listErr)) {
    if ($e.Exception -is [UnauthorizedAccessException]) { Note "  NO ACCESS $($e.TargetObject)"; $script:denied++ }
    elseif ($Complete) { Note "  NOT TAKEN $($e.TargetObject): $($e.Exception.Message)"; $script:notTaken++ }
  }
  foreach ($f in $files) {
    if ($f.FullName -match '\\node_modules\\') { continue }
    if (-not $Complete -and $f.Length -gt $cap) { $script:skipped++; continue }
    $rel = $f.FullName.Substring($listedFrom.Length).TrimStart('\')
    $d = Join-Path $dest $rel
    $parent = Split-Path -Parent $d
    if (-not (Test-Path $parent)) { [void](New-Item -ItemType Directory -Path $parent -Force) }
    # The server writes into world while this runs. A file that moves under us
    # is one character, and stopping the whole backup over it would be worse
    # than missing it, so it is counted and the rest carries on.
    try {
      if ($Complete) {
        # Hold the source against concurrent writing for this copy. A busy or
        # unreadable upload is left out whole, never half copied, and fails
        # the run at the end; it no longer ends the run here (#4849).
        $inputFile = $null; $outputFile = $null
        try {
          $inputFile = [IO.File]::Open($f.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
          $outputFile = [IO.File]::Create($d)
          $inputFile.CopyTo($outputFile)
          if ($outputFile.Length -ne $inputFile.Length) { throw 'Incomplete upload copy.' }
        } finally {
          if ($null -ne $outputFile) { $outputFile.Dispose() }
          if ($null -ne $inputFile) { $inputFile.Dispose() }
        }
      } else { Copy-Item -LiteralPath $f.FullName -Destination $d -Force }
      $n++
    }
    catch {
      if ($_.Exception -is [UnauthorizedAccessException]) { Note "  NO ACCESS $($f.FullName)"; $script:denied++ }
      elseif ($Complete) { Note "  NOT TAKEN $($f.FullName): $($_.Exception.Message)"; $script:notTaken++ }
      else { $script:skipped++ }
      # A copy that stopped part way is not put in the archive as if whole.
      if ($Complete -and (Test-Path -LiteralPath $d)) { Remove-Item -LiteralPath $d -Force }
    }
  }
  $script:took += $n
  Note ("  {0,-42} {1} files" -f $to, $n)
}

# A world file the server was halfway through writing when it was copied.
# Read back every .json taken from a world folder; one that does not parse
# is copied again after a moment, and one that still does not is counted.
$torn = @{}
function Mend($from, $to) {
  $dest = Join-Path $stage $to
  if (-not (Test-Path -LiteralPath $dest)) { return }
  $bad = 0
  # $dest is under TEMP. TEMP is often the short 8.3 form, and the
  # file's FullName is the long one. Cut off that long path, the string
  # the files were listed from (issue #1156).
  $destListed = (Get-Item -LiteralPath $dest).FullName
  foreach ($f in (Get-ChildItem -LiteralPath $destListed -Recurse -File -Filter *.json -EA SilentlyContinue)) {
    $ok = $false
    for ($try = 0; $try -lt 3 -and -not $ok; $try++) {
      try { [void]((Get-Content -LiteralPath $f.FullName -Raw -Encoding UTF8) | ConvertFrom-Json); $ok = $true }
      catch {
        Start-Sleep -Milliseconds 400
        $src = Join-Path $from $f.FullName.Substring($destListed.Length).TrimStart('\')
        try { Copy-Item -LiteralPath $src -Destination $f.FullName -Force } catch { }
      }
    }
    if (-not $ok) { $bad++ }
  }
  $script:torn[$to] = $bad
  if ($bad) { Note ("  TORN      {0}: {1} file(s) would not parse after three copies" -f $to, $bad) }
}

# A server's world, wherever it keeps it (#6237): its world folder, taken
# and mended as above, or read out of MongoDB into the same place.
$worldsNotTaken = @()
$worldPs = Join-Path $PSScriptRoot 'world.ps1'
if (Test-Path -LiteralPath $worldPs) { . $worldPs }
function TakeWorld($root, $to) {
  $settings = Join-Path $root 'server-settings.json'
  if (-not (Get-Command Get-ThornswoodWorld -ErrorAction SilentlyContinue)) {
    # Without world.ps1 a server's settings are not read; its world folder
    # is taken as before, and one in MongoDB is said below.
    $w = @{ Stop = ''; Driver = 'file'; Forms = (Join-Path $root 'world\changeForms') }
    $cfgText = ''
    if (Test-Path -LiteralPath $settings) {
      try { $cfgText = [IO.File]::ReadAllText($settings) }
      catch { $w = @{ Stop = ($settings + ' could not be read (' + $_.Exception.Message + '), so where the world is kept is not known') } }
    }
    if (-not $w.Stop -and $cfgText -match '"databaseDriver"\s*:\s*"mongodb"') { $w = @{ Stop = ('world.ps1 is not beside this script, so ' + $root + '''s world in MongoDB could not be read out. Run Install-Backup.ps1 again') } }
  } else { $w = Get-ThornswoodWorld $root }
  if ($w.Stop) { Note ('  WORLD NOT TAKEN ' + $to + ': ' + $w.Stop); $script:worldsNotTaken += $to; return }
  if ($w.Driver -eq 'file') {
    Grab (Split-Path -Parent $w.Forms) $to
    Mend (Split-Path -Parent $w.Forms) $to
    return
  }
  $dest = Join-Path $stage ($to + '\changeForms')
  $manifest = Join-Path $ownedStage (($to -replace '[\\/]', '-') + '.export.json')
  $said = @(Invoke-ThornswoodWorldJs @{ op = 'export'; uri = $MongoUri; db = $w.Db; to = $dest; manifest = $manifest; live = $true })
  $done = @($said | Where-Object { $_ -like 'EXPORTED|*' })
  if (-not $done.Count) {
    Note ('  WORLD NOT TAKEN ' + $to + ': ' + $w.Db + ' in MongoDB could not be read out: ' + (($said | Where-Object { $_ }) -join ' '))
    $script:worldsNotTaken += $to
    return
  }
  $n = [int](($done[0] -split '\|')[1])
  $script:took += $n
  Note ("  {0,-42} {1} forms, read out of {2} in MongoDB" -f $to, $n, $w.Db)
}

# How many people a world folder holds: the runtime change forms, named with
# their form id in lowercase hex and no plugin (the engine's
# FormDesc::ToString, %x, so a.json and 1f.json as well as 3.json), are
# character slots when their profileId is above 0; everything else in there
# describes the world. Digits alone missed every id with a letter (#5168). A deleted
# character keeps its slot with profileId -1 and isDeleted true, so only a
# slot with a profile id that is not deleted is a person (#401: the first
# rehearsal found 18 slots on live and 11 people).
function People($to) {
  $forms = Join-Path $stage ($to + '\changeForms')
  if (-not (Test-Path -LiteralPath $forms)) { return 0 }
  $n = 0
  foreach ($f in @(Get-ChildItem -LiteralPath $forms -File -Filter *.json -EA SilentlyContinue |
                   Where-Object { $_.BaseName -cmatch '^[0-9a-f]{1,16}$' })) {
    try { $o = [IO.File]::ReadAllText($f.FullName) -replace '^\uFEFF', '' | ConvertFrom-Json } catch { continue }
    if ($null -ne $o.profileId -and [long]$o.profileId -gt 0 -and $o.isDeleted -ne $true) { $n++ }
  }
  return $n
}

# The live server, then the dev one, the same five things from each, with
# the server folders' turn held (#3247): a server install or deploy that
# comes now waits until these are taken, and one already swapping a folder
# is waited for. Given back the moment the servers are done, so an install
# waits on the server folders alone and not on the uploads and the rest.
# A turn that does not come in half an hour leaves the servers out of
# tonight's backup, and the run says so and ends non-zero.
$serversNotTaken = ''
$serverTurn = $null
try { $serverTurn = Enter-ThornswoodServerFolderTurn $Out 'the nightly backup' 1800 { param($m) Note ('  ' + $m) } }
catch { $serversNotTaken = $_.Exception.Message }
if ($serversNotTaken) { Note ('  SERVERS NOT TAKEN: ' + $serversNotTaken) }
else {
  try {
    $servers = @(@{ Root = $GameRoot; Tag = 'game' }, @{ Root = $DevGameRoot; Tag = 'game-dev' })
    foreach ($sv in $servers) {
      TakeWorld $sv.Root                               ($sv.Tag + '\world')
      Grab (Join-Path $sv.Root 'private')              ($sv.Tag + '\private')
      Grab (Join-Path $sv.Root 'data')                 ($sv.Tag + '\data')
      Grab (Join-Path $sv.Root 'server-settings.json') ($sv.Tag + '\server-settings.json')
      Grab (Join-Path $sv.Root 'gamemode.js')          ($sv.Tag + '\gamemode.js')
      Grab (Join-Path $sv.Root 'gamemode-tables')      ($sv.Tag + '\gamemode-tables')
    }
  } finally {
    if ($serverTurn) { $serverTurn.Dispose() }
  }
}
Grab (Join-Path $SiteRoot 'data')                 'site\data'
Grab (Join-Path $SiteRoot 'config.json')          'site\config.json'
# Issue #454: a restore onto a new box came back without these. uploads is
# the gallery's pictures and everything staff put up through the site, which
# gallery.json in data only names. The feed's store is each channel's
# feed, every generation of it (version\, #2727), the baseline the next Ship
# compares against, the launcher and release lists and their history (#907),
# which live nowhere else since the releases repository went. Not the feed's
# assets: they are every release's
# downloads, and Remirror-Site-Feed.ps1 sends them again from the machine that
# shipped them.
# The old budget omitted larger recordings. Encryption now streams, so size
# is an advisory warning rather than permission to lose gallery media.
$up = Join-Path $SiteRoot 'uploads'
$upBytes = 0
if (Test-Path -LiteralPath $up) {
  # Only for the advisory size line. A folder that will not list is said
  # by Grab below, by name, so it does not end the run here (#4849).
  $upBytes = [long](Get-ChildItem -LiteralPath $up -Recurse -File -EA SilentlyContinue | Measure-Object Length -Sum).Sum
}
if ($upBytes -gt ([long]$MaxUploadsMB * 1MB)) {
  Note ('  uploads exceed the advisory threshold of ' + $MaxUploadsMB + ' MB; every file will be taken')
}
Grab $up 'site\uploads' -Complete
foreach ($feed in 'feed', 'feed-dev') {
  foreach ($n in 'version', 'published.json', 'launchers.txt', 'releases.txt', 'history') {
    Grab (Join-Path $SiteRoot "$feed\$n")         "site\$feed\$n"
  }
}
# bot.env.json, not config.json. The first nightly run reported the bot config
# missing because this asked for a name the bot has never used.
Grab (Join-Path $BotRoot  'bot.env.json')         'bot\bot.env.json'
# joins.json is which arrival each person was, written by the bot on every
# join since the join card fix (#318). Without it a restored bot has no
# numbers to go on: the next card is numbered from the member count, which is
# how two cards came to say "The 28th to walk in", and anybody coming back is
# given a new number. Only Backup-Server.ps1, which takes the whole bot
# folder, had it until 24 September. A bot that has seen no join since that
# fix has none yet, and that is a "missing" line, not a failure. In the
# bot's data folder since #1104; beside the code on a box whose bot install
# is older. The name in the backup stays bot\joins.json either way.
$joins = Join-Path $BotRoot 'data\joins.json'
if (-not (Test-Path -LiteralPath $joins) -and (Test-Path -LiteralPath (Join-Path $BotRoot 'joins.json'))) { $joins = Join-Path $BotRoot 'joins.json' }
Grab $joins                                       'bot\joins.json'
# Every deletion request carried out (#2351). A backup put back holds the
# people who asked before it was taken; this line is how a restore knows to
# remove them again, and the copy here is the one that survives the box.
# A box where nobody has asked yet has none, and that is a "missing" line.
Grab (Join-Path $DeletionRoot 'requests.jsonl')  'deletions\requests.jsonl'
# THE CHARACTER REGISTER IS GONE, 23 September, and so are the two files this
# used to fetch for it: secret.txt, the shared secret it checked against, and
# owners.json, the register itself. Nothing reads either any more, so backing
# them up would be backing up a secret with no reader, which is worse than
# having neither.
#
# token-key.txt is still deliberately not here, for its own reason: it makes
# itself on first run and losing it only expires join tokens that were good
# for an hour anyway.
# Whatever is terminating TLS. RESTORING.md in the ops repo needs it on a fresh box.
Grab (Join-Path $CaddyRoot 'Caddyfile')           'web\Caddyfile'
# What was running and how, so a restore onto a fresh box is not archaeology.
$notes = @("taken    $stamp", "host     $env:COMPUTERNAME", "windows  $([Environment]::OSVersion.Version)", '', 'scheduled tasks:')
foreach ($t in (Get-ScheduledTask -EA SilentlyContinue | Where-Object { $_.TaskName -match 'Thornswood' } | Sort-Object TaskName)) {
  $notes += ("  {0,-30} {1}" -f $t.TaskName, $t.State)
}
# What is in it, said where Restore-Backup.ps1 prints it. The private files
# are named one by one because each is a different thing lost: the character
# cards, the mod menu choices, the take limits, and the door and its list.
$notes += ''
foreach ($sv in $servers) {
  $n = People ($sv.Tag + '\world')
  $t = 0; if ($torn.ContainsKey($sv.Tag + '\world')) { $t = $torn[$sv.Tag + '\world'] }
  $notes += ("{0,-9}{1} character(s), {2} torn world file(s), from {3}" -f $sv.Tag, $n, $t, $sv.Root)
  Note ("  {0,-42} {1} character(s)" -f ($sv.Tag + '\world'), $n)
  $have = @(); $lack = @()
  foreach ($p in 'characters.json', 'mod-settings.json', 'take-limit.json', 'door.json', 'allowed.json') {
    if (Test-Path -LiteralPath (Join-Path $stage ($sv.Tag + '\private\' + $p))) { $have += $p } else { $lack += $p }
  }
  $notes += ('         private has: ' + $(if ($have.Count) { $have -join ', ' } else { 'none of them' }))
  if ($lack.Count) { $notes += ('         private lacks: ' + ($lack -join ', ')) }
}
$notes += ''
$notes += 'this backup does NOT contain: node_modules, the installer, the'
$notes += 'Skyrim data files. All of those come back from the repo.'
Set-Content -LiteralPath (Join-Path $stage 'NOTES.txt') -Value ($notes -join "`r`n") -Encoding UTF8

Note "  $took files taken, $skipped skipped"
if ($took -eq 0) { Note '  NOTHING WAS TAKEN. Stopping rather than writing an empty backup.'; Remove-Item -LiteralPath $stage -Recurse -Force -EA SilentlyContinue; exit 1 }

# ------------------------------------------------------------------ zip ----
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)
Remove-Item -LiteralPath $stage -Recurse -Force
$zipMB = [math]::Round((Get-Item $zip).Length / 1MB, 2)
Note "  zipped    $([IO.Path]::GetFileName($zip))  $zipMB MB"

# -------------------------------------------------------------- encrypt ----
if ($Plain) {
  # Not the kept copies' name or folder (#4848): there it was counted as a
  # daily or a weekly, pushed an encrypted copy out, and was brought down
  # with the rest. The plain folder holds only the newest plain copy; the
  # ones an earlier -Plain run left, and their .incomplete marks, are
  # deleted, by their own names only.
  if (-not (Test-Path -LiteralPath $plainDir)) { [void](New-Item -ItemType Directory -Path $plainDir -Force) }
  foreach ($old in @(Get-ChildItem -LiteralPath $plainDir -File | Where-Object { $_.Name -match '^thornswood-plain-\d{8}-\d{6}\.zip(\.incomplete)?$' })) {
    Remove-Item -LiteralPath $old.FullName -Force -ErrorAction Stop
    Note "  deleted   plain\$($old.Name), an earlier -Plain run's"
  }
  # File.Move refuses an existing destination, so failure cleanup never
  # removes a copy that this run did not create.
  [IO.File]::Move($zip, $plainCopy)
  Note "  NOT ENCRYPTED, -Plain was passed: plain\$([IO.Path]::GetFileName($plainCopy)). It is not one of the kept copies and does not belong anywhere but here."
} else {
  $enc = $archive + '.enc'
  $partial = $enc + '.' + [Guid]::NewGuid().ToString('N') + '.partial'
  $rng = $null; $kdf = $null; $aes = $null; $hmac = $null
  $inputFile = $null; $outputFile = $null; $cryptoStream = $null; $encryptor = $null
  $partialOwned = $false; $operationFailure = $null
  try {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $salt = New-Object byte[] 16; $rng.GetBytes($salt)
    $iv = New-Object byte[] 16; $rng.GetBytes($iv)
    $kdf = [Security.Cryptography.Rfc2898DeriveBytes]::new($pass, $salt, 200000, [Security.Cryptography.HashAlgorithmName]::SHA256)
    $kEnc = $kdf.GetBytes(32); $kMac = $kdf.GetBytes(32)
    $aes = [Security.Cryptography.Aes]::Create()
    $aes.KeySize = 256; $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'; $aes.Key = $kEnc; $aes.IV = $iv
    $outputFile = [IO.File]::Open($partial, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    $partialOwned = $true
    $magic = [Text.Encoding]::ASCII.GetBytes('TSBK1')
    $outputFile.Write($magic, 0, 5); $outputFile.Write($salt, 0, 16); $outputFile.Write($iv, 0, 16)
    $encryptor = $aes.CreateEncryptor()
    $cryptoStream = [Security.Cryptography.CryptoStream]::new($outputFile, $encryptor, [Security.Cryptography.CryptoStreamMode]::Write, $true)
    $inputFile = [IO.File]::OpenRead($zip)
    $inputFile.CopyTo($cryptoStream); $cryptoStream.FlushFinalBlock()
    $cryptoStream.Dispose(); $cryptoStream = $null
    $inputFile.Dispose(); $inputFile = $null
    # Same TSBK1 signature as existing archives: salt, IV and ciphertext.
    # A second bounded pass authenticates the ciphertext, never the plaintext.
    $hmac = [Security.Cryptography.HMACSHA256]::new($kMac)
    $outputFile.Position = 5
    $left = $outputFile.Length - 5
    $chunk = New-Object byte[] 1MB
    while ($left -gt 0) {
      $n = $outputFile.Read($chunk, 0, [int][Math]::Min([long]$chunk.Length, [long]$left))
      if ($n -eq 0) { throw 'Encrypted archive ended before its signature was complete.' }
      [void]$hmac.TransformBlock($chunk, 0, $n, $chunk, 0); $left -= $n
    }
    [void]$hmac.TransformFinalBlock([byte[]]@(), 0, 0)
    $mac = $hmac.Hash; $outputFile.Write($mac, 0, $mac.Length)
    $outputFile.Flush($true); $outputFile.Dispose(); $outputFile = $null
    [IO.File]::Move($partial, $enc)
    Note "  encrypted $([IO.Path]::GetFileName($enc))  $([math]::Round((Get-Item $enc).Length / 1MB, 2)) MB"
  } catch { $operationFailure = $_; throw } finally {
    $cleanupFailure = $null
    foreach ($resource in @($cryptoStream, $encryptor, $inputFile, $outputFile, $hmac, $aes, $kdf, $rng)) {
      if ($null -ne $resource) {
        try { $resource.Dispose() } catch { if (-not $cleanupFailure) { $cleanupFailure = $_ } }
      }
    }
    if ($partialOwned -and (Test-Path -LiteralPath $partial)) {
      try { Remove-Item -LiteralPath $partial -Force } catch { if (-not $cleanupFailure) { $cleanupFailure = $_ } }
    }
    if ($cleanupFailure -and -not $operationFailure) { throw $cleanupFailure }
  }
}

# ------------------------------------------------------------ marked ----
# A copy made without the game servers is marked now, as it is made (#4205),
# so retention below never counts it as a daily or a weekly; the run still
# ends non-zero at the end, as before. A plain copy is never counted (#4848);
# its mark only says what it lacks, and goes with it.
$made = $(if ($Plain) { $plainCopy } else { $archive + '.enc' })
if ($serversNotTaken) { Set-Content -LiteralPath ($made + '.incomplete') -Value ('made without the game servers: ' + $serversNotTaken) -Encoding UTF8; Note ('  marked    ' + [IO.Path]::GetFileName($made) + ' as made without the game servers') }

# ------------------------------------------------------------ retention ----
# A weekly is a run that landed on a Sunday. Everything is matched by name, so
# nothing anybody put in this folder by hand is ever considered.
# A copy made without the game servers (#4205) has <archive>.incomplete
# beside it, written when it was made, and never pushes a whole copy out:
# counted as a daily, a week of nights without the servers left no copy with
# the world in it. It takes only a daily place no whole daily needs, and only
# while it is newer than the newest whole copy, so the server still keeps no
# more than seven daily and four weekly copies (site/data/site/privacy.md).
# Its mark goes with it.
$all = Get-ChildItem -LiteralPath $Out -File |
       Where-Object { $_.Name -match '^thornswood-(\d{8})-(\d{6})\.zip(\.enc)?$' } |
       Sort-Object Name -Descending
$weekly = @(); $daily = @(); $partial = @()
foreach ($f in $all) {
  if (Test-Path -LiteralPath ($f.FullName + '.incomplete')) { $partial += $f; continue }
  $d = [datetime]::ParseExact($f.Name.Substring(11, 8), 'yyyyMMdd', $null)
  if ($d.DayOfWeek -eq 'Sunday') { $weekly += $f } else { $daily += $f }
}
$drop = @()
if ($daily.Count  -gt $KeepDaily)  { $drop += $daily[$KeepDaily..($daily.Count - 1)] }
if ($weekly.Count -gt $KeepWeekly) { $drop += $weekly[$KeepWeekly..($weekly.Count - 1)] }
# The stamp, yyyyMMdd-HHmmss, orders copies whatever their ending.
$newestWhole = @($daily + $weekly | ForEach-Object { $_.Name.Substring(11, 15) } | Sort-Object -Descending | Select-Object -First 1)
$room = $KeepDaily - [Math]::Min($daily.Count, $KeepDaily)
$keepPartial = @($partial | Where-Object { -not $newestWhole.Count -or $_.Name.Substring(11, 15) -gt $newestWhole[0] } |
                 Select-Object -First $room | ForEach-Object { $_.Name })
$drop += @($partial | Where-Object { $keepPartial -notcontains $_.Name })
# A copy that will not delete is said, by name and the kind of error, never
# logged as dropped (#2354). It used to be Remove-Item -EA SilentlyContinue
# and then "dropped" whatever happened, so a copy past the seven daily and
# four weekly that site/data/site/privacy.md promises could stay with the log
# saying it went. The names that would not go are written to
# retention-failed.txt beside the backups, which Watch-Services.ps1 reads and
# says, and the task ends non-zero so its last result says so too. The file
# goes again on the first run where every drop went.
$stuck = @()
foreach ($f in $drop) {
  try {
    Remove-Item -LiteralPath $f.FullName -Force -ErrorAction Stop
    if (Test-Path -LiteralPath $f.FullName) { throw [IO.IOException]::new('still there after the delete') }
    $mark = $f.FullName + '.incomplete'
    if (Test-Path -LiteralPath $mark) { Remove-Item -LiteralPath $mark -Force -ErrorAction Stop }
    Note "  dropped   $($f.Name)"
  } catch {
    $ex = $_.Exception
    $kind = $ex.GetType().Name
    if ($ex.HResult) { $kind += (' 0x{0:X8}' -f $ex.HResult) }
    $stuck += ($f.Name + '|' + $kind)
    Note "  NOT DROPPED $($f.Name): $kind. It is past the seven daily and four weekly kept and is still here."
  }
}
$failedList = Join-Path $Out 'retention-failed.txt'
if ($stuck.Count) {
  Set-Content -LiteralPath $failedList -Value ($stuck -join "`r`n") -Encoding UTF8
} elseif (Test-Path -LiteralPath $failedList) {
  Remove-Item -LiteralPath $failedList -Force -ErrorAction Stop
  Note '  every copy past retention went this time, so retention-failed.txt is gone'
}
Note ("  kept      {0} daily, {1} weekly, {2} made without the game servers" -f [Math]::Min($daily.Count, $KeepDaily), [Math]::Min($weekly.Count, $KeepWeekly), $keepPartial.Count)
if ($stuck.Count) {
  throw ("Retention failed: {0} backup(s) past the seven daily and four weekly would not delete (listed in {1}). Tonight's backup itself was made." -f $stuck.Count, $failedList)
}
if ($serversNotTaken) {
  throw ("The game servers were not taken (" + $serversNotTaken + "). Tonight's backup was made without them (#3247).")
}
if ($worldsNotTaken.Count) {
  throw ("The world of " + ($worldsNotTaken -join ' and ') + " was not taken (WORLD NOT TAKEN above). Tonight's backup was made without it (#6237).")
}
if ($notTaken) {
  throw ("{0} upload(s) could not be taken (NOT TAKEN above). Tonight's backup was made without them, and with everything else (#4849)." -f $notTaken)
}
if ($denied) {
  throw ("{0} place(s) could not be read by the backup task (NO ACCESS above). Tonight's backup was made without them. Run Install-Backup.ps1 again, which gives the task read there (#2612)." -f $denied)
}
if ($Plain) {
  Note '  done. This plain copy stays on the box.'
} else {
  Note '  done. After the task ends, Send-Backups.ps1 checks encrypted copies and sends them to the Oracle VM. The VM copies them to Google Drive.'
}

} finally {
  if ($stageOwned -and (Test-Path -LiteralPath $ownedStage)) { Remove-Item -LiteralPath $ownedStage -Recurse -Force }
}
