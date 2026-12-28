<#
  Rehearse-OnBox.ps1

  The monthly restore rehearsal (#5020, #5175), run on the box from the cloud
  through the deploy gate's Rehearse-Restore verb, with a bot loading the
  character (#5196) where a person used to load it on One:

      pwsh scripts/vps/Box-Run.ps1 -Line 'Start-Backup'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which dev -ProfileId 1909688825'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which dev -ProfileId 1909688825 -Reorder'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which live'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which live -KeepWorldMove'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which live -KeepWorldMove -Insert ccBGSSSE001-Fish.esm'
      pwsh scripts/vps/Box-Run.ps1 -Line 'Rehearse-Restore -Which dev -Deletion'

  With no -ProfileId the bot loads the character with the most in its
  record (#5953): Restore-Server.ps1 lists the restored world's living
  characters in rehearsal.json, that one first. So the monthly run, which
  the ops repository's rehearsal.yml starts on its schedule, needs nobody to
  name a character, and a wipe or a deleted character never leaves it
  naming one the backup does not hold.

  Until now it ran on One: the backup was fetched there, the server put
  together there by hand, and somebody at the game loaded a character. The
  box already holds everything it needs (the nightly backups, their key, the
  server program and its plugins), so here it is one run, in this order, and
  it stops at the first thing that is not right:

    1. The folder, C:\Thornswood-Rehearsal, and the work folder beside it.
       What an earlier run left there goes first, but only when it is one
       (its rehearsal.json or this script's mark is in it); anything else
       there stops the run.
    2. The backup: the newest C:\Thornswood-Backup\thornswood-*.zip.enc, or
       -Backup. Its name and age are printed. Start-Backup takes one now.
    3. The server program and plugins: the server folder of -Which
       (C:\Thornswood-Server-Dev for dev) copied as it is, without its world,
       its private folder, its logs and its world-before-* folders. That is
       what a real restore puts the backup into, so its own settings and
       gamemode stay and the backup's world goes on top. The copy holds the
       server folders' turn (#3247), as the nightly backup and every deploy
       do, so a Release never swaps the files while they are read.
    4. Restore-Server.ps1 -Rehearse -Expect <ProfileId>: the world and private
       folder back, the load order checked against the folder's plugins, the
       character there, then free ports from 7800 up, no door.json and no
       join pass hold. With no -ProfileId, -Expect is left out and the
       character is the first rehearsal.json names, the one with the most
       in its record.
    5. The firewall, read before node starts: every profile on with inbound
       blocked by default, and no enabled inbound Allow rule taking the game,
       resources or voice port from anywhere but this machine. A rehearsal
       server has no join pass hold, so it never starts on a port the
       internet can reach.
    6. node dist_back/skymp5-server.js in the folder, waited for until it
       listens on its game port (5 minutes at most).
    7. scripts\bot\Check-Character.js --host 127.0.0.1: the bot reads the
       character from the restored world, logs in as it and compares what
       the server sends. CHARACTER CHECK OK is the rehearsal's pass.
    7b. With -Reorder, a load order change (#6237): node is stopped,
       Check-Character.js --pick names the earliest full plugin no other
       plugin needs as a master and that is no master itself, and the one
       rule, ServerOrder.ps1, takes it out of server-settings.json's
       loadOrder and puts it back on the end of the full plugins (#6313),
       so every full plugin after it loads a slot earlier, node
       starts again on that order and the bot checks the character again.
       It passes only when the check passes again and a plugin the
       character's ids name is at another slot than in step 7: a world
       that kept raw load order ids would send items and the cell from the
       wrong plugin and fail it. LOAD ORDER CHECK PASSED says which moved.
       Ids the gamemode keeps in its own properties are not checked here
       (#6245).
    7c. With -KeepWorldMove instead, the keep-the-world move itself
       (docs\LOAD-ORDER-MOVE.md): node is stopped, the Skyrim.ccc plugins
       records\creation-plugins.json names go into the order where the game
       loads them (the one rule, ServerOrder.ps1 -Insert), each read from
       the restored copy's plugins folder, beside its Skyrim.esm. One the
       copy does not hold is copied there, with the archive of the same
       name, from the box's store of the game's own files
       (C:\Thornswood-GameData\Creation, which Send-GameArchives.ps1 fills
       from Patrick's PC), after each is held to its record: the plugin to
       records\creation-plugins.json's sha256, or records\skyrim-files.json's
       sha1 while only -Insert names it, and the archive to that sha1. A
       store without them stops the run, saying so. Only the restored copy
       gets them, never a server folder; scripts\deploy\Test-WorldByPlugin.js reads
       the restored world and private folder against the order before and
       after, and has to end KEEP-THE-WORLD CHECK PASSED; then node starts
       on the new order and the bot checks the character again, as in 7b.
       -Insert names the plugins instead of the record, comma apart in
       Skyrim.ccc's order, so the move is rehearsed on main before the pull
       request that puts them in the records lands (that merge moves dev).
    7d. With -Deletion instead, that a restore keeps a deleted person
       deleted (#5014), with a made-up person and nobody real
       (Rehearse-Person.js). Step 4 opens the backup, puts them into the
       copy, restores that copy, and runs Delete-Person.ps1 on the restored
       folder, which writes the request into a record of the rehearsal's own.
       It restores the same copy again, which brings them back, and runs
       Delete-Person.ps1 -Reapply before node starts, as Restore-Box.ps1
       does. Once the bot's check in step 7 passed, the gamemode has to have
       let go of them: their record holds only the deletion mark, and nothing
       else saved names them. Then node starts again, the bot checks its
       character again, and the person has to be gone still.
       Every folder Delete-Person.ps1 is given is the rehearsal's own, and a
       world in MongoDB has to be the rehearsal's database. The site, voice
       and the bot are not started here, so what each takes out of its own
       files at a start is not checked.
    8. node is stopped with its tree and both folders are deleted, whatever
       happened above: the unpacked backup holds the bot token and the site
       keys. The end of the server's own log is printed first.

  Prints REHEARSAL PASSED and exits 0 only when every step passed; anything
  else exits 1. -Out (the gate fills it) gets character-check.json (and
  character-check-reordered.json with -Reorder) and rehearsal.json, which
  hold no secret. It never writes the Last rehearsed
  line of RESTORING.md in the ops repo: the session that ran it does, from
  what this printed.

  Nothing else on the box is touched: the live and dev servers keep running,
  and Restore-Server.ps1 refuses either server folder as -Root.
  PowerShell 7, as the gate runs it.
#>
[CmdletBinding()]
param(
  [ValidatePattern('^[0-9]{1,10}$')][string]$ProfileId = '',
  [ValidateSet('live', 'dev')][string]$Which = 'dev',
  [string]$Backup = '',
  [string]$Backups = 'C:\Thornswood-Backup',
  [string]$KeyFile = 'C:\Thornswood-Backup\key.txt',
  [string]$Root = 'C:\Thornswood-Rehearsal',
  [string]$Work = 'C:\Thornswood-Rehearsal-Work',
  [int]$ListenMinutes = 5,
  [switch]$Reorder,
  [switch]$KeepWorldMove,
  [string]$Insert = '',
  [switch]$Deletion,
  # With -Deletion: how long the gamemode has to let go of the person.
  [double]$LetGoMinutes = 5,
  [string]$Out = '',
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
# The one rule for the server's load order (#4688), which -Reorder's change
# is made by (Set-RehearsalOrder, #6313).
. (Join-Path $Repo 'scripts\deploy\ServerOrder.ps1')
# The turn at the server folders (#3247), which step 3 holds while it copies.
. (Join-Path $Repo 'scripts\deploy\ServerFolderTurn.ps1')
# The box's store of the game's own files ($ThornswoodGameArchiveStore and
# its $ThornswoodCreationFolder), where -KeepWorldMove takes a Skyrim.ccc
# plugin the restored copy does not hold, and the checks it holds each to.
. (Join-Path $Repo 'scripts\mods\OnBox.ps1')
. (Join-Path $Repo 'scripts\mods\CreationPlugins.ps1')
$Mark = '.thornswood-rehearsal'
$ServerRoots = @{ live = 'C:\Thornswood-Server'; dev = 'C:\Thornswood-Server-Dev' }
$Source = $ServerRoots[$Which]
# The rehearsal server's process. Not $script:Node: PowerShell names are not
# case sensitive, so that was the same variable as the $node path below, and
# step 8 called WaitForExit on a string (1 Nov 2026).
$script:Server = $null
$script:Failed = ''
$started = Get-Date

function Say($m) { Write-Host $m }
function Step($m) { Write-Host ''; Write-Host ('== ' + $m + ' (' + [int]((Get-Date) - $started).TotalSeconds + ' s)') }
function Fail($m) { $script:Failed = $m; throw ('STOP. ' + $m) }

# Whether a folder may be cleared: missing, empty, or one this script made.
function Test-Ours([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return $true }
  if (-not @(Get-ChildItem -LiteralPath $dir -Force).Count) { return $true }
  return ((Test-Path -LiteralPath (Join-Path $dir $Mark)) -or (Test-Path -LiteralPath (Join-Path $dir 'rehearsal.json')))
}
function Clear-Ours([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return }
  if (-not (Test-Ours $dir)) { Fail ($dir + ' holds something this script did not make, so it was left as it is and nothing ran.') }
  Remove-Item -LiteralPath $dir -Recurse -Force
}
function New-Ours([string]$dir) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  # SYSTEM's and Administrators' only: the world and the private folder go in.
  $acl = New-Object Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($who in 'S-1-5-18', 'S-1-5-32-544') {
    $sid = New-Object Security.Principal.SecurityIdentifier($who)
    $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  }
  [IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo](Get-Item -LiteralPath $dir), $acl)
  Set-Content -LiteralPath (Join-Path $dir $Mark) -Value ('made by Rehearse-OnBox.ps1 ' + (Get-Date -Format o)) -Encoding ASCII
}

# Whether an inbound Allow rule lets a port in from anywhere but this machine.
# A rule bound to a Store app's container or to a service other than Any
# never carries node's traffic; a rule for another program does not either.
function Test-RuleTakes($r, [string]$proto, [int]$port) {
  if ($r.Protocol -ne 'Any' -and $r.Protocol -ne $proto) { return $false }
  if ($r.Package) { return $false }
  if ($r.Service -and $r.Service -ne 'Any') { return $false }
  if ($r.Program -and $r.Program -ne 'Any' -and $r.Program -notmatch '(?i)\\node\.exe$') { return $false }
  $remote = @($r.Remote | Where-Object { $_ -and $_ -notmatch '^(127\.0\.0\.1|::1|127\.0\.0\.0/8|127\.0\.0\.0/255\.0\.0\.0)$' })
  if (-not $remote.Count) { return $false }
  if (-not $r.Ports.Count) { return $true }
  foreach ($p in $r.Ports) {
    if ($p -eq 'Any' -or $p -eq [string]$port) { return $true }
    if ($p -match '^(\d+)-(\d+)$' -and [int]$Matches[1] -le $port -and $port -le [int]$Matches[2]) { return $true }
  }
  return $false
}
function Get-InboundAllow {
  foreach ($r in @(Get-NetFirewallRule -PolicyStore ActiveStore -Direction Inbound -Action Allow -Enabled True -ErrorAction SilentlyContinue)) {
    $pf = $r | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue
    $af = $r | Get-NetFirewallAddressFilter -ErrorAction SilentlyContinue
    $ap = $r | Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue
    $sf = $r | Get-NetFirewallServiceFilter -ErrorAction SilentlyContinue
    [pscustomobject]@{
      Name = [string]$r.Name; DisplayName = [string]$r.DisplayName
      Protocol = [string]$pf.Protocol
      Ports = @(@($pf.LocalPort) | ForEach-Object { [string]$_ })
      Remote = @(@($af.RemoteAddress) | ForEach-Object { [string]$_ })
      Program = [string]$ap.Program; Package = [string]$ap.Package; Service = [string]$sf.Service
    }
  }
}

# node and every child it started, then the folder's own node processes.
function Stop-Rehearsal {
  if ($script:Server -is [Diagnostics.Process] -and -not $script:Server.HasExited) {
    & "$env:SystemRoot\System32\taskkill.exe" /T /F /PID ([string]$script:Server.Id) 2>&1 | Out-Null
    $script:Server.WaitForExit(30000) | Out-Null
    Say ('  node ' + $script:Server.Id + ' stopped')
  }
  $esc = [regex]::Escape($Root)
  foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match $esc })) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    Say ('  node ' + $p.ProcessId + ' in ' + $Root + ' stopped')
  }
}

# node on the folder, waited for until it listens on the game port. -Own
# takes only an endpoint of this process, for a start after a stop, where
# the last one's endpoint could still be read.
function Start-Rehearsal([switch]$Own) {
  $so = Join-Path $Work 'node.out.txt'; $se = Join-Path $Work 'node.err.txt'
  $script:Server = Start-Process -FilePath $nodeExe -ArgumentList 'dist_back/skymp5-server.js' -WorkingDirectory $Root -RedirectStandardOutput $so -RedirectStandardError $se -WindowStyle Hidden -PassThru
  Say ('  node ' + $script:Server.Id + ' started in ' + $Root)
  $until = (Get-Date).AddMinutes($ListenMinutes)
  $up = $false
  while ((Get-Date) -lt $until) {
    Start-Sleep -Seconds 2
    if ($script:Server.HasExited) { break }
    $udp = @(Get-NetUDPEndpoint -LocalPort ([int]$rh.port) -ErrorAction SilentlyContinue | Where-Object { -not $Own -or $_.OwningProcess -eq $script:Server.Id })
    if ($udp.Count) { $up = $true; break }
  }
  if (-not $up) {
    Get-Content -LiteralPath $so, $se -Tail 20 -ErrorAction SilentlyContinue | ForEach-Object { Say ('  | ' + $_) }
    if ($script:Server.HasExited) { Fail ('node ended with ' + $script:Server.ExitCode + ' before it listened on ' + $rh.port + '.') }
    Fail ('node did not listen on UDP ' + $rh.port + ' within ' + $ListenMinutes + ' minutes.')
  }
  Say ('  listening on UDP ' + $rh.port + ' after ' + [int]((Get-Date) - $script:Server.StartTime).TotalSeconds + ' s')
}

# The bot's check, its lines said and its record copied to -Out. Fails the
# run unless it ends CHARACTER CHECK OK.
function Invoke-Check([string]$json) {
  $o = & $nodeExe $check --root $Root --profile $ProfileId --host 127.0.0.1 --port ([string]$rh.port) --out $json 2>&1
  $rc = $LASTEXITCODE
  $o | ForEach-Object { Say ('  ' + $_) }
  if ($Out) {
    if (-not (Test-Path -LiteralPath $Out)) { New-Item -ItemType Directory -Path $Out -Force | Out-Null }
    foreach ($f in @($json, (Join-Path $Root 'rehearsal.json'))) { if (Test-Path -LiteralPath $f) { Copy-Item -LiteralPath $f -Destination $Out -Force } }
  }
  if ($rc -ne 0 -or ($o | Out-String) -notmatch 'CHARACTER CHECK OK') { Fail ('Check-Character.js did not end CHARACTER CHECK OK (exit ' + $rc + ').') }
}

# -Reorder's load order change (#6237), made by the one rule (#4688, #6313):
# the plugin Check-Character.js --pick named is taken out of the order the
# rehearsal server runs, and Get-ThornswoodServerOrder puts it back as a new
# plugin, on the end of the full plugins, so every full plugin after it
# loads a slot earlier and the light order is kept. Thornswood-Last.esp is
# held out and put last again, as every deploy does (#10186). The settings
# from before stay as server-settings.json.before-reorder, and a second change is
# refused, so they are never lost. Returns the REORDERED line.
function Set-RehearsalOrder([string]$Folder, [string]$Name) {
  $file = Join-Path $Folder 'server-settings.json'
  $s = [IO.File]::ReadAllText($file) -replace '^\uFEFF', '' | ConvertFrom-Json
  $entries = @($s.loadOrder | ForEach-Object { [string]$_ })
  if (-not $entries.Count) { Fail ($file + ' names no loadOrder, so there is no order to change.') }
  $dataDir = if ($s.dataDir) { [string]$s.dataDir } else { 'data' }
  $names = @(); $byName = @{}; $kinds = @{}
  foreach ($e in $entries) {
    $n = @($e -split '[\\/]')[-1]
    $p = if ([IO.Path]::IsPathRooted($e)) { $e } else { Join-Path (Join-Path $Folder $dataDir) $e }
    $names += $n
    $byName[$n.ToLowerInvariant()] = $e
    $kinds[$n] = Get-ThornswoodPluginKind $p
  }
  if (-not $byName.ContainsKey($Name.ToLowerInvariant())) { Fail ($Name + ' is not in ' + $file + '''s loadOrder.') }
  $held = @($names | Where-Object { $_ -eq 'Thornswood-Last.esp' })
  $names = @($names | Where-Object { $_ -ne 'Thornswood-Last.esp' })
  $o = Get-ThornswoodServerOrder $names @() $kinds @($names | Where-Object { $_ -ne $Name })
  if ((@($o.AddedFull) -join '|') -ne $Name -or $o.Removed.Count -or $o.NewFullMasters.Count -or $o.LightOutOfPlace.Count) {
    Fail ('the rule did not put ' + $Name + ' back on the end alone (added ' + (@($o.AddedFull) -join ', ') + '; removed ' + (@($o.Removed) -join ', ') + '; new masters ' + (@($o.NewFullMasters) -join ', ') + ').')
  }
  [IO.File]::Copy($file, ($file + '.before-reorder'), $false)
  $s.loadOrder = [string[]]@((@($o.Order) + $held) | ForEach-Object { $byName[$_.ToLowerInvariant()] })
  [IO.File]::WriteAllText($file, ($s | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding($false)))
  $isLight = { param($x) [bool]$kinds[$x].Light }.GetNewClosure()
  return ('REORDERED {0} from slot 0x{1:x2} to 0x{2:x2}' -f $Name, (Get-ThornswoodFullIndex $names $isLight $Name), (Get-ThornswoodFullIndex $o.Order $isLight $Name))
}

# -KeepWorldMove's load order change (docs\LOAD-ORDER-MOVE.md), by the same
# rule: the Skyrim.ccc plugins records\creation-plugins.json names go in where
# the game loads them, from the folder's own plugins folder, the one its
# Skyrim.esm is in. One that folder does not hold comes from the box's store
# of the game's own files with its archive, each checked there and again
# once copied (CreationPlugins.ps1), into the folder and never anywhere
# else: a plugins folder outside it (a server's) stops the run. The settings
# from before stay as server-settings.json.before-reorder for the world
# check. Returns what was placed and the moved plugins, one line each.
function Set-RehearsalMove([string]$Folder) {
  if ($Insert) {
    $creation = @($Insert -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    foreach ($n in $creation) { if ($n -notmatch '^cc[a-z]{3}sse\d{3}-[A-Za-z0-9_-]+\.es[ml]$') { Fail ($n + ' is not a Creation Club plugin''s name.') } }
  } else {
    $creation = @(Read-ThornswoodCreationPlugins $Repo | ForEach-Object { $_.Name })
  }
  if (-not $creation.Count) { Fail 'records\creation-plugins.json names no plugin and -Insert none, so there is no move to rehearse.' }
  $file = Join-Path $Folder 'server-settings.json'
  $s = [IO.File]::ReadAllText($file) -replace '^\uFEFF', '' | ConvertFrom-Json
  $entries = @($s.loadOrder | ForEach-Object { [string]$_ })
  $dataDir = if ($s.dataDir) { [string]$s.dataDir } else { 'data' }
  $names = @(); $byName = @{}; $kinds = @{}
  $pathOf = { param($e) if ([IO.Path]::IsPathRooted($e)) { $e } else { Join-Path (Join-Path $Folder $dataDir) $e } }
  foreach ($e in $entries) {
    $n = @($e -split '[\\/]')[-1]
    $names += $n
    $byName[$n.ToLowerInvariant()] = $e
    $kinds[$n] = Get-ThornswoodPluginKind (& $pathOf $e)
  }
  $new = @($creation | Where-Object { -not $byName.ContainsKey($_.ToLowerInvariant()) })
  if (-not $new.Count) { Fail ('the server already loads ' + ($creation -join ', ') + ', so there is no move to rehearse.') }
  # Where the copy keeps its plugins: beside its Skyrim.esm, and an entry for
  # a new one is written the way that one's is (Restore-Server.ps1 points
  # every entry at the copy's own plugins folder).
  $sky = $byName['skyrim.esm']
  if (-not $sky) { Fail ($file + '''s loadOrder names no Skyrim.esm, so there is no telling where the copy keeps its plugins.') }
  $skyPath = & $pathOf $sky
  $pluginDir = [IO.Path]::GetFullPath((Split-Path -Parent $skyPath))
  # The separator this machine's paths use: the harness runs this on Linux.
  $sep = [IO.Path]::DirectorySeparatorChar
  $inside = [IO.Path]::GetFullPath($Folder).TrimEnd('\', '/') + $sep
  if (-not ($pluginDir.TrimEnd('\', '/') + $sep).StartsWith($inside, [StringComparison]::OrdinalIgnoreCase)) {
    Fail ('the copy''s Skyrim.esm is in ' + $pluginDir + ', outside ' + $Folder + ', so a plugin put beside it would go into a server''s folder. Nothing was copied.')
  }
  $entryOf = { param($n) if ([IO.Path]::IsPathRooted($sky)) { $sky.Substring(0, $sky.Length - 'Skyrim.esm'.Length) + $n } else { $n } }
  $placed = @()
  foreach ($n in $new) {
    $f = Join-Path $pluginDir $n
    if (-not (Test-Path -LiteralPath $f)) {
      $store = Join-Path $ThornswoodGameArchiveStore $ThornswoodCreationFolder
      try { $placed += @(Copy-ThornswoodCreationFiles @(Get-ThornswoodCreationFiles $Repo @($n)) $store $pluginDir) }
      catch { Fail ($n + ' is not in the restored copy''s ' + $pluginDir + ': ' + ($_.Exception.Message -replace '^STOP\. ', '')) }
    }
    $kinds[$n] = Get-ThornswoodPluginKind $f
    $byName[$n.ToLowerInvariant()] = & $entryOf $n
  }
  $o = Get-ThornswoodServerOrder (@($names) + $new) (@($creation) + '_ResourcePack.esl') $kinds $names $creation
  $went = (@(@($o.InsertedFull) + @($o.InsertedLight)) | Sort-Object) -join '|'
  if ($went -ne ((@($new) | Sort-Object) -join '|') -or @($o.Removed).Count -or @($o.NewFullMasters).Count -or @($o.LightOutOfPlace).Count) {
    Fail ('the rule did not put ' + ($new -join ', ') + ' in where the game loads it (inserted ' + (@(@($o.InsertedFull) + @($o.InsertedLight)) -join ', ') + '; removed ' + (@($o.Removed) -join ', ') + ').')
  }
  [IO.File]::Copy($file, ($file + '.before-reorder'), $false)
  $s.loadOrder = [string[]]@($o.Order | ForEach-Object { $byName[$_.ToLowerInvariant()] })
  [IO.File]::WriteAllText($file, ($s | ConvertTo-Json -Depth 20), (New-Object Text.UTF8Encoding($false)))
  return @(@($placed) + @($o.Moved | ForEach-Object { 'MOVED {0} {1} 0x{2:x2} to 0x{3:x2}' -f $_.Name, $(if ($_.Light) { 'light' } else { 'full' }), $_.From, $_.To }))
}

# ---- -Deletion (#5014) ----
# Rehearse-Person.js, its lines said; whether it ended 0. Exit 3 is its no;
# anything else stops the run.
function Invoke-Person([string[]]$Words) {
  $o = @(& $nodeExe $personJs @Words 2>&1 | ForEach-Object { "$_" })
  $rc = $LASTEXITCODE
  $o | ForEach-Object { Say ('  ' + $_) }
  if ($rc -ne 0 -and $rc -ne 3) { Fail ('Rehearse-Person.js ended ' + $rc + '.') }
  return ($rc -eq 0)
}
# The backup's half of -Which with the made-up person in it, as a zip in the
# work folder. The rest of the unpacked backup goes at once.
function New-PlantedBackup([string]$From) {
  $opened = Join-Path $Work 'opened'
  $o = @(& pwsh -NoProfile -File (Join-Path $Here 'Restore-Backup.ps1') -Backup $From -To $opened -KeyFile $KeyFile -Work $Work -NoPause 2>&1 | ForEach-Object { "$_" })
  if ($LASTEXITCODE -ne 0) { $o | ForEach-Object { Say ('  ' + $_) }; Fail 'Restore-Backup.ps1 did not open the backup.' }
  $tag = if ($Which -eq 'dev') { 'game-dev' } else { 'game' }
  $planted = Join-Path $Work 'planted'
  New-Item -ItemType Directory -Path $planted | Out-Null
  Move-Item -LiteralPath (Join-Path $opened $tag) -Destination (Join-Path $planted $tag)
  Remove-Item -LiteralPath $opened -Recurse -Force
  if (-not (Invoke-Person @('plant', (Join-Path $planted $tag), (Join-Path $Work 'stores/site'), $personFile))) { Fail 'the made-up person was not put into the backup''s copy.' }
  $zip = Join-Path $Work 'planted.zip'
  [IO.Compression.ZipFile]::CreateFromDirectory($planted, $zip)
  Remove-Item -LiteralPath $planted -Recurse -Force
  return $zip
}
# Delete-Person.ps1 on the restored folder. Every root it takes is named, so
# none falls back to a real one, and its record is the rehearsal's own. It
# has to end 0 and say $Expected.
function Invoke-DeletePerson([hashtable]$Words, [string]$Expected) {
  . (Join-Path $Repo 'scripts/deploy/World.ps1')
  $w = Get-ThornswoodWorld $Root
  if ($w.Stop) { Fail ($w.Stop + '. Nothing was deleted.') }
  if ($w.Driver -eq 'mongodb' -and $w.Db -ne 'thornswood-rehearsal') { Fail ('the restored folder names ' + $w.Db + ', not the rehearsal''s database. Nothing was deleted.') }
  $stores = Join-Path $Work 'stores'
  $roots = @{ BackupTask = ''; RecordRoot = (Join-Path $Work 'deletions'); SiteRoot = (Join-Path $stores 'site'); BotRoot = (Join-Path $stores 'bot')
    VoiceRoot = (Join-Path $stores 'voice'); DevVoiceRoot = (Join-Path $stores 'voice-dev'); GameRoot = (Join-Path $stores 'game'); DevGameRoot = (Join-Path $stores 'game-dev') }
  $roots[$(if ($Which -eq 'dev') { 'DevGameRoot' } else { 'GameRoot' })] = $Root
  New-Item -ItemType Directory -Path $roots.RecordRoot -Force | Out-Null
  $global:LASTEXITCODE = 0
  $o = @(& $deletePerson @roots @Words 2>&1 | ForEach-Object { "$_" })
  $rc = $LASTEXITCODE
  $o | ForEach-Object { Say ('  | ' + $_) }
  if ($rc -ne 0 -or -not @($o | Where-Object { $_.StartsWith($Expected) }).Count) { Fail ('Delete-Person.ps1 did not end ' + $Expected + ' (exit ' + $rc + ').') }
}
# The person restored, deleted, restored again from the same copy, and the
# recorded request reapplied before anything starts. $RestoreCopy is step 4's
# restore of that copy.
function Invoke-DeletedRestore([scriptblock]$RestoreCopy) {
  & $RestoreCopy
  if (-not (Invoke-Person @('there', $Root, $personFile))) { Fail 'the made-up person is not in the restored folder, so deleting them would prove nothing.' }
  Say '  deleting them, which records the request'
  $id = (Get-Content -LiteralPath $personFile -Raw | ConvertFrom-Json).discordId
  Invoke-DeletePerson @{ DiscordId = $id; Delete = $true; By = 'Rehearsal' } 'RECORDED,'
  Say '  restoring the same backup again, from before that deletion'
  & $RestoreCopy
  if (-not (Invoke-Person @('there', $Root, $personFile))) { Fail 'the second restore did not bring the made-up person back, so reapplying the request would prove nothing.' }
  Say '  reapplying the recorded request, before anything starts'
  Invoke-DeletePerson @{ Reapply = $true; Delete = $true } 'REAPPLIED:'
}
# Waits for the gamemode to let go of the person. It takes its list as it
# starts and on every turn after, and the engine saves a moment later, so the
# saved world is read until it says so or the time is up.
function Wait-PersonGone {
  $until = (Get-Date).AddMinutes($LetGoMinutes)
  $lists = @('deleted-characters.json', 'deleted-characters.taking.json', 'deleted-characters.taken.json' | ForEach-Object { Join-Path (Join-Path $Root 'private') $_ })
  while ($true) {
    $waiting = @($lists | Where-Object { Test-Path -LiteralPath $_ }).Count
    if (-not $waiting -and (Invoke-Person @('gone', $Root, $personFile))) { return }
    if ((Get-Date) -ge $until) { break }
    Start-Sleep -Seconds 2
  }
  $log = Join-Path $Root 'thornswood.log'
  if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log | Where-Object { $_ -match 'release: ' } | Select-Object -Last 20 | ForEach-Object { Say ('  | ' + $_) } }
  Fail ('the made-up person was not let go within ' + $LetGoMinutes + ' minutes' + $(if ($waiting) { ': the gamemode still holds the list' } else { '' }) + '.')
}

$result = 1
$moved = ''
$letGo = $false
try {
  if ($ServerRoots.Values -contains $Root.TrimEnd('\') -or $ServerRoots.Values -contains $Work.TrimEnd('\')) { Fail ('-Root and -Work are never a server folder.') }
  if ($Reorder -and $KeepWorldMove) { Fail '-Reorder and -KeepWorldMove are two load order changes; rehearse one at a time.' }
  if ($Insert -and -not $KeepWorldMove) { Fail '-Insert names the plugins of a -KeepWorldMove, so it goes with -KeepWorldMove.' }
  if ($Deletion -and ($Reorder -or $KeepWorldMove)) { Fail '-Deletion is a check of its own; rehearse it without -Reorder and -KeepWorldMove.' }
  $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $nodeExe) { Fail 'node is not on PATH here.' }
  $check = Join-Path $Repo 'scripts\bot\Check-Character.js'
  if (-not (Test-Path -LiteralPath $check)) { Fail ('main has no scripts\bot\Check-Character.js (Thornswood #5213), so nothing can load the character.') }
  $personJs = Join-Path $Here 'Rehearse-Person.js'
  $personFile = Join-Path $Work 'person.json'
  $deletePerson = Join-Path $Here 'Delete-Person.ps1'

  Step '1. the folders'
  Clear-Ours $Root
  Clear-Ours $Work
  New-Ours $Root
  New-Ours $Work
  Say ('  ' + $Root + ' and ' + $Work + ', SYSTEM''s and Administrators'' only')

  Step '2. the backup'
  if (-not $Backup) {
    $b = Get-ChildItem -LiteralPath $Backups -Filter 'thornswood-*.zip.enc' -File -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $b) { Fail ('no thornswood-*.zip.enc in ' + $Backups + '.') }
    $Backup = $b.FullName
  }
  if (-not (Test-Path -LiteralPath $Backup)) { Fail ($Backup + ' is not there.') }
  if (-not (Test-Path -LiteralPath $KeyFile)) { Fail ('the backup key, ' + $KeyFile + ', is not there.') }
  $bi = Get-Item -LiteralPath $Backup
  Say ('  ' + $bi.Name + ', written ' + $bi.LastWriteTime.ToString('yyyy-MM-dd HH:mm') + ' box time, ' + [math]::Round(((Get-Date) - $bi.LastWriteTime).TotalHours, 1) + ' hours ago, ' + $bi.Length + ' bytes')

  Step ('3. the ' + $Which + ' server''s program and plugins')
  if (-not (Test-Path -LiteralPath (Join-Path $Source 'server-settings.json'))) { Fail ($Source + ' has no server-settings.json.') }
  $free = (Get-PSDrive -Name ($Root.Substring(0, 1))).Free
  $need = (Get-ChildItem -LiteralPath $Source -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(world|private|world-before-[^\\]*|world-mongo-[^\\]*|logs)\\' -and $_.Name -notmatch '\.log(\.\d+)?$' } | Measure-Object Length -Sum).Sum
  Say ('  ' + [math]::Round($need / 1MB) + ' MB to copy, ' + [math]::Round($free / 1MB) + ' MB free')
  if ($need * 1.2 + 2GB -gt $free) { Fail 'not enough free disk for the copy, the world and 2 GB to spare.' }
  # The deploy agent swaps files here outside the gate, so the gate's lanes do
  # not keep it off: the turn does, for the copy alone. Nothing later in the
  # run reads a server folder.
  try { $turn = Enter-ThornswoodServerFolderTurn $Backups ('a rehearsal copying ' + $Source) 1200 { param($m) Say ('  ' + $m) } }
  catch { Fail ($_.Exception.Message + '. Nothing was copied.') }
  try {
    & robocopy $Source $Root /E /XD world private "world-before-*" "world-mongo-*" logs /XF *.log *.log.* /NFL /NDL /NJH /NJS /NP | Out-Null
    $rc = $LASTEXITCODE
  } finally { if ($turn) { $turn.Dispose() } }
  if ($rc -ge 8) { Fail ('robocopy ended ' + $rc + ' copying ' + $Source + '.') }
  Say ('  copied (robocopy ' + $rc + ')')

  Step '4. restore as a rehearsal'
  # -Expect only with a profile id: an empty argument would not reach the
  # restore as one, and -Work would be read as the id.
  $expect = @(if ($ProfileId) { '-Expect'; $ProfileId })
  $restoreFrom = if ($Deletion) { New-PlantedBackup $Backup } else { $Backup }
  $restoreIt = {
    $out4 = & pwsh -NoProfile -File (Join-Path $Here 'Restore-Server.ps1') -Backup $restoreFrom -Root $Root -Which $Which -KeyFile $KeyFile @expect -Work $Work -Rehearse -NoPause 2>&1
    $rc = $LASTEXITCODE
    $out4 | ForEach-Object { Say ('  ' + $_) }
    $said = ($out4 | Out-String)
    if ($rc -ne 0 -or $said -notmatch 'RESTORE OK' -or $said -notmatch 'REHEARSAL READY') { Fail ('Restore-Server.ps1 did not end RESTORE OK and REHEARSAL READY (exit ' + $rc + ').') }
  }
  if ($Deletion) { Invoke-DeletedRestore $restoreIt } else { & $restoreIt }
  $rh = Get-Content -LiteralPath (Join-Path $Root 'rehearsal.json') -Raw | ConvertFrom-Json
  if (-not $ProfileId) {
    # Never the made-up person of -Deletion, who is gone by then.
    $madeUp = if ($Deletion) { [string](Get-Content -LiteralPath $personFile -Raw | ConvertFrom-Json).profileId } else { '' }
    $ids = @($rh.characters | Where-Object { [string]$_ -match '^[0-9]{1,10}$' -and [string]$_ -ne $madeUp })
    if (-not $ids.Count) { Fail 'rehearsal.json names no living character for the bot to load, and no -ProfileId was given.' }
    $ProfileId = [string]$ids[0]
    Say ('  no -ProfileId given, so the bot loads ' + $ProfileId + ', the one of ' + $ids.Count + ' character(s) with the most in its record')
  }
  $ports = @([int]$rh.port, [int]$rh.resources, [int]$rh.voicePort)
  if ($ports -contains 0) { Fail 'rehearsal.json does not name the game, resources and voice ports.' }
  if (Test-Path -LiteralPath (Join-Path $Root 'private\door.json')) { Fail 'private\door.json is still in the folder.' }
  Say ('  game ' + $rh.port + ', resources ' + $rh.resources + ', voice ' + $rh.voicePort)

  Step '5. the firewall, before node starts'
  foreach ($fp in @(Get-NetFirewallProfile -PolicyStore ActiveStore)) {
    Say ('  profile ' + $fp.Name + ': on ' + $fp.Enabled + ', inbound ' + $fp.DefaultInboundAction)
    if ([string]$fp.Enabled -ne 'True' -or [string]$fp.DefaultInboundAction -ne 'Block') { Fail ('the firewall''s ' + $fp.Name + ' profile does not block inbound by default, so the rehearsal ports could be open.') }
  }
  $rules = @(Get-InboundAllow)
  $open = @()
  foreach ($r in $rules) {
    foreach ($pp in @(@('UDP', $rh.port), @('TCP', $rh.port), @('TCP', $rh.resources), @('TCP', $rh.voicePort))) {
      if (Test-RuleTakes $r $pp[0] ([int]$pp[1])) { $open += ("'" + $r.DisplayName + "' (" + $r.Name + ') takes ' + $pp[0] + ' ' + $pp[1] + ' from ' + ($r.Remote -join ',')) }
    }
  }
  if ($open.Count) { $open | ForEach-Object { Say ('  OPEN ' + $_) }; Fail 'an inbound rule lets a rehearsal port in from outside this machine. Nothing was started.' }
  Say ('  ' + $rules.Count + ' enabled inbound Allow rules read; none takes a rehearsal port from outside this machine')

  Step '6. start the rehearsal server'
  $mem = [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1KB)
  Say ('  ' + $mem + ' MB of memory free before it starts')
  Start-Rehearsal

  Step '7. the bot loads the character'
  $json = Join-Path $Work 'character-check.json'
  Invoke-Check $json

  if ($Reorder) {
    Step '7b. a load order change, and the same check again'
    Stop-Rehearsal
    $script:Server = $null
    $said = @(& $nodeExe $check --root $Root --pick 2>&1 | ForEach-Object { "$_" })
    $picked = $LASTEXITCODE
    $said | ForEach-Object { Say ('  ' + $_) }
    $pick = @($said | Where-Object { $_ -like 'PICK * from slot *' })
    if ($picked -ne 0 -or $pick.Count -ne 1) { Fail 'Check-Character.js --pick named no plugin to move.' }
    Say ('  ' + (Set-RehearsalOrder $Root ($pick[0] -replace '^PICK (.+) from slot .*$', '$1')))
    Start-Rehearsal -Own
    $json2 = Join-Path $Work 'character-check-reordered.json'
    Invoke-Check $json2
    $a = (Get-Content -LiteralPath $json -Raw | ConvertFrom-Json).plugins
    $b = (Get-Content -LiteralPath $json2 -Raw | ConvertFrom-Json).plugins
    $changed = @()
    if ($a) { foreach ($n in $a.PSObject.Properties.Name) { if ($b -and [string]$b.$n -ne [string]$a.$n) { $changed += ($n + ' ' + $a.$n + ' to ' + $b.$n) } } }
    if (-not $changed.Count) { Fail ('no plugin character ' + $ProfileId + '''s ids name moved, so the check after the change proved nothing about ids by plugin. Run it with a character that carries items from a plugin after the one that moved.') }
    $moved = $changed -join ', '
    Say ('  LOAD ORDER CHECK PASSED: the character loaded the same with ' + $moved)
  }
  if ($KeepWorldMove) {
    Step '7c. the keep-the-world move: the world check, the new order, and the same check again'
    Stop-Rehearsal
    $script:Server = $null
    Set-RehearsalMove $Root | ForEach-Object { Say ('  ' + $_) }
    . (Join-Path $Repo 'scripts\deploy\World.ps1')
    $w = Open-ThornswoodWorld $Root ('move-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    if ($w.Stop) { Fail ('the restored world could not be read for the world check: ' + $w.Stop) }
    $settings = Join-Path $Root 'server-settings.json'
    $cfg = [IO.File]::ReadAllText($settings) -replace '^\uFEFF', '' | ConvertFrom-Json
    $dataDir = Join-Path $Root $(if ($cfg.dataDir) { [string]$cfg.dataDir } else { 'data' })
    $forget = @(@($cfg.forgetPlugins) | Where-Object { $_ } | ForEach-Object { '--forget'; [string]$_ })
    $said = @(& $nodeExe (Join-Path $Repo 'scripts\deploy\Test-WorldByPlugin.js') --was ($settings + '.before-reorder') --now $settings --forms $w.Forms --private (Join-Path $Root 'private') --data $dataDir @forget 2>&1 | ForEach-Object { "$_" })
    $rc = $LASTEXITCODE
    $said | ForEach-Object { Say ('  ' + $_) }
    if ($rc -ne 0 -or -not @($said | Where-Object { $_ -like 'KEEP-THE-WORLD CHECK PASSED*' }).Count) { Fail 'Test-WorldByPlugin.js did not end KEEP-THE-WORLD CHECK PASSED: the world keeps a form that would not follow its plugin.' }
    Start-Rehearsal -Own
    $json2 = Join-Path $Work 'character-check-moved.json'
    Invoke-Check $json2
    $a = (Get-Content -LiteralPath $json -Raw | ConvertFrom-Json).plugins
    $b = (Get-Content -LiteralPath $json2 -Raw | ConvertFrom-Json).plugins
    $changed = @()
    if ($a) { foreach ($n in $a.PSObject.Properties.Name) { if ($b -and [string]$b.$n -ne [string]$a.$n) { $changed += ($n + ' ' + $a.$n + ' to ' + $b.$n) } } }
    if (-not $changed.Count) { Fail ('no plugin character ' + $ProfileId + '''s ids name moved, so the check after the move proved nothing. Run it with a character that carries items from a plugin after the five masters.') }
    $moved = $changed -join ', '
    Say ('  KEEP-THE-WORLD MOVE PASSED: the character loaded the same with ' + $moved)
  }
  if ($Deletion) {
    Step '7d. the deleted person is gone, and still gone after another start'
    Wait-PersonGone
    Stop-Rehearsal
    $script:Server = $null
    Start-Rehearsal -Own
    Invoke-Check (Join-Path $Work 'character-check-deletion.json')
    if (-not (Invoke-Person @('gone', $Root, $personFile))) { Fail 'the made-up person came back at the second start.' }
    $letGo = $true
    Say '  DELETION CHECK PASSED: the restore brought them back, the reapplied request removed them, and a second start kept them gone'
  }
  $result = 0
}
catch {
  if (-not $script:Failed) { $script:Failed = $_.Exception.Message }
  Say ''
  Say ('STOP. ' + ($script:Failed -replace '^STOP\. ', ''))
}
finally {
  Step '8. stop and clean up'
  # Each part on its own, so one that throws never keeps the folders, which
  # hold the unpacked world, from being deleted.
  try { Stop-Rehearsal } catch { $result = 1; Say ('  node could not be stopped: ' + $_.Exception.Message) }
  try {
    $log = Join-Path $Root 'thornswood.log'
    if (Test-Path -LiteralPath $log) { Say '  the end of its thornswood.log:'; Get-Content -LiteralPath $log -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Say ('  | ' + $_) } }
  } catch { Say ('  its log could not be read: ' + $_.Exception.Message) }
  # A world in MongoDB went into the rehearsal's own database (#6237,
  # Restore-Server.ps1), a copy of everybody's characters: emptied here as
  # the folders are deleted.
  try {
    if (Test-Path -LiteralPath (Join-Path $Root 'server-settings.json')) {
      . (Join-Path $Here '..\deploy\World.ps1')
      $rw = Get-ThornswoodWorld $Root
      if ($rw.Driver -eq 'mongodb') {
        $e = Clear-ThornswoodScratchWorld $rw
        if ($e -like 'STOP|*') { $result = 1; Say ('  ' + $e.Substring(5) + '. It holds the restored world; empty it.') }
        else { Say ('  ' + $rw.Db + ' emptied, ' + ($e -split '\|')[1] + ' form(s)') }
      }
    }
  } catch { $result = 1; Say ('  the rehearsal''s database could not be emptied: ' + $_.Exception.Message) }
  foreach ($d in $Root, $Work) {
    try { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force }; Say ('  ' + $d + ' deleted') }
    catch { $result = 1; Say ('  ' + $d + ' could not be deleted: ' + $_.Exception.Message + ' It holds the unpacked world; delete it.') }
  }
}

Say ''
if ($result -eq 0) { Say ('REHEARSAL PASSED: ' + (Split-Path -Leaf $Backup) + ' restored on the box and character ' + $ProfileId + ' loaded by the bot as the backup holds it' + $(if ($moved) { ', and again after a load order change moved ' + $moved } else { '' }) + $(if ($letGo) { ', and a person deleted after that backup was removed again and stayed gone' } else { '' }) + ', in ' + [int]((Get-Date) - $started).TotalSeconds + ' s') }
else { Say ('REHEARSAL FAILED: ' + $script:Failed) }
exit $result
