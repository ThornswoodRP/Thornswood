<#
.SYNOPSIS
  Reads one file of a Nexus mod with Patrick's Nexus API key and says what a change to records\collection.json needs from it (#5189).

.DESCRIPTION
  Reads one file of a Nexus mod with Patrick's Nexus API key and says what a
  change to records\collection.json needs from it (#5189):

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 9141 -FileId 23215'
      pwsh scripts/release/Read-NexusFile.ps1 -Mod 9141 -FileId 23215

  WHY. Adding a mod to the collection is a pull request to the record
  (docs\COLLECTION-CHANGES.md). The record needs each plugin's line, read from
  the plugin's own header, and for a mod with a FOMOD installer the answers
  Vortex gives its questions (the mod's "choices"). Until now both were read
  from the mod as Vortex had downloaded it on One, and One is retired. This
  reads them from the file itself, on GitHub's runner through Nexus-Run.ps1,
  so a cloud thread can write the change.

  WHAT IT SAYS:
    - the mod (name, author, category) and the file (name, version, its
      category on the Files tab), its md5 and size;
    - which installer Vortex would run for it, and for one with no questions
      the plugins it puts in Data;
    - for a FOMOD, every step, group and option in the order Vortex shows
      them, with the idx a collection's choices give each option and the
      files each one installs (Fomod.Describe in NexusLayout.cs). The choices
      are written from this, as docs\COLLECTION-CHANGES.md says;
    - every plugin in the archive, where it sits, and its line for the
      record's plugins (New-CollectionRecord.ps1 -Plugin), with "after" left
      for the change to fill in;
    - with -Ini, one INI the file puts in Data: its sha256 and each section,
      key and value, so a default it ships can be recorded (#6993);
    - with -Rigs, each skeleton.hkx or skeleton.nif named, bone by bone, as
      scripts\dev\List-RigBones.py reads it (#8603): which bones a creature's
      rig animates, which the ragdoll holds, and where each rests, so a rig a
      mod puts over Skyrim's can be set beside Skyrim's own without One.
    - with -Plugins and -Records, the records of those plugins whose
      editor ids match the patterns, as scripts\dev\List-Records.js prints
      them (#9215): names, values, a script's properties, a form list's or a
      levelled list's entries, a recipe, an effect, a quest's flags, a
      message box's buttons. That is how a mod whose working runs in its
      scripts is read for what the server has to do in their place, without
      One and without the game: Skyrim's own masters are not on the runner,
      so a record of theirs is named by its id alone.
    - with -Plugins and -Places, everything each of those plugins places and
      changes in the world, as scripts\dev\List-PluginPlaces.py prints it
      (#10801): each cell, each placed thing with where it stands and what it
      does, each door and where it leads, and each record of a master it
      changes, so where a mod builds is known before the mod is published.
    - with -Movie and -Functions, what the named functions of one menu movie
      do, action by action, as scripts\dev\List-MovieActions.py lists them
      (#9531), and with -Made the same functions of the movie as the launcher
      makes it, and whether that is the file its recipe names. That is how a
      menu the launcher edits (scripts\mods\Build-ModMenus.py) is read
      against the author's own file without One.
    - with -HandLoops, every model in the archive that carries a belt loop or
      a sheath, with its size and sha256 and those of the same model with a
      left-hand loop in it, as scripts\dev\List-HandLoops.py makes it
      (#9742): what the launcher's list of a mod's weapons is written from.
  The archive and everything unpacked from it are deleted before it ends: the
  files are the mod author's, read and never kept.

  Writes nothing anywhere. Exit 0 when the file was read, 1 when it stopped.

.PARAMETER Mod
  The mod's number on the website.

.PARAMETER FileId
  The file id, the number in the file's download link on the mod's Files tab.

.PARAMETER Game
  The game's domain on Nexus. skyrimspecialedition unless said otherwise.

.PARAMETER Ini
  One INI the file puts in Data, by its path there with forward slashes
  (MCM/Config/TrueHUD/settings.ini; a leading Data/ is taken off). Prints its
  sha256 and size and each section, key and value, and nothing else of it:
  no comment and no other line (#6993). A file with a FOMOD installer is
  refused, since what it puts in Data hangs on the answers.

.PARAMETER Rigs
  Files of the archive to read as rigs, by their paths inside it with / or \
  between folders, comma separated (the nexus verb splits them), each an .hkx
  or a .nif:

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 1988 -FileId 469854 -Rigs "Creature Rig/HDT/meshes/actors/falmer/character assets/skeleton.hkx"'

  A path that leaves the archive, or names no file in it, stops the read.
  Only what List-RigBones.py prints comes back: bone names, numbers and rest
  poses, never the file.

.PARAMETER Plugins
  The plugins of the archive to read records from, by their paths inside it,
  comma separated, in the order they load. Goes with -Records or -Places.

.PARAMETER Records
  Up to ten editor id patterns, comma separated, * standing for any run of
  letters, as List-Records.js takes them; at most 500 records a pattern are
  printed:

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 7900 -FileId 24181 -Plugins "00 Core/Hunterborn.esp" -Records "_DS*"'

.PARAMETER Places
  Prints everything each plugin of -Plugins places and changes in the world,
  one JSON object a line:

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 7900 -FileId 24181 -Plugins "00 Core/Hunterborn.esp" -Places'

  With no masters on the runner, a master's record is named by its id.

.PARAMETER Movie
  One menu movie of the archive, by its path inside it, through the .bsa it
  is in when it is in one:

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 19080 -FileId 743640 -Movie RaceMenu.bsa/interface/racesex_menu.swf -Functions RaceMenu.Set* -Made'

  With no -Functions it names the functions there are. The movie itself never
  comes back.

.PARAMETER Functions
  Up to twenty function names of -Movie, comma separated, * standing for any
  run of letters: a class and the member, RaceMenu.SetSliders, or
  RaceMenuDefines.(top) for the code that makes a class.

.PARAMETER Made
  Reads -Movie as the launcher makes it, with Build-ModMenus.py's edit in it.
  When the launcher's recipe does not make that file yet, it prints the one
  that does, for Build-ModMenus.py --take.

.PARAMETER HandLoops
  Reads every .nif of the archive for a belt loop or a sheath (a shape named
  Scb). Prints names, sizes and sha256s only, never a model:

      pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 16788 -FileId 52498 -HandLoops'

.PARAMETER NoPause
  Does not wait for Enter at the end or on a stop.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Mod,
    [Parameter(Mandatory = $true)][string]$FileId,
    [string]$Game = 'skyrimspecialedition',
    [string]$Ini,
    [string[]]$Rigs = @(),
    [string[]]$Plugins = @(),
    [string[]]$Records = @(),
    [switch]$Places,
    [string]$Movie,
    [string[]]$Functions = @(),
    [switch]$Made,
    [switch]$HandLoops,
    [switch]$NoPause
)
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here 'Nexus.ps1')
. (Join-Path $Here 'NexusModPlan.ps1')
. (Join-Path $Here 'CollectionRecord.ps1')

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
$script:Scratch = ''
function Clear-Read {
    if ($script:Scratch -and (Test-Path -LiteralPath $script:Scratch)) {
        if ('Thornswood.Layout.NexusLayout' -as [type]) { [Thornswood.Layout.NexusLayout]::Forget((Join-Path $script:Scratch 'unpacked')) }
        Remove-Item -LiteralPath $script:Scratch -Recurse -Force
    }
}
function Die($m) {
    Write-Host ''
    Write-Host "STOP. $m" -ForegroundColor Red
    Clear-Read
    if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
    exit 1
}
function Step([scriptblock]$b) { try { return (& $b) } catch { Die $_.Exception.Message } }

Write-Host ''
Write-Host '  THORNSWOOD  -  one file of a Nexus mod, for the collection record' -ForegroundColor White
if ($Mod -notmatch '^\d{1,9}$') { Die ('-Mod ' + $Mod + ' is not a mod number.') }
if ($FileId -notmatch '^\d{1,12}$') { Die ('-FileId ' + $FileId + ' is not a file id.') }
if ($Game -notmatch '^[a-z0-9]+$') { Die ('-Game ' + $Game + ' is not a game domain.') }
if ($Ini) {
    $Ini = $Ini -replace '^Data/', ''
    if ($Ini -notmatch '^[A-Za-z0-9_][A-Za-z0-9 _.()+-]*(/[A-Za-z0-9_][A-Za-z0-9 _.()+-]*)*\.ini$' -or $Ini -match '(^|/)\.\.(/|$)') { Die ('-Ini ' + $Ini + ' is not a path in Data to an .ini file.') }
}
if ($PSVersionTable.PSVersion.Major -lt 7) { Die 'This needs PowerShell 7 (pwsh): NexusLayout.cs reads JSON with System.Text.Json.' }
[void](Step { Read-NexusKey })
Say ('  key from ' + $script:NexusKeyFrom) 'DarkGray'
$sz = Find-SevenZip
if (-not $sz) { Die ('7-Zip is not on this machine (it looked for ' + (Get-SevenZipLooked) + '), and mod archives are unpacked with it.') }

# The mod and the file, as New-NexusRevision.ps1 -Add reads them.
$lq = '{ legacyModsByDomain(ids: [{gameDomain: "' + $Game + '", modId: ' + $Mod + '}]) { nodes { modId name author modCategory { name } } } }'
$modNode = @(Get-NexusField (Get-NexusField (Step { Invoke-NexusGraph $lq $null ('Reading mod ' + $Mod) }) 'legacyModsByDomain') 'nodes') | Select-Object -First 1
if (-not $modNode) { Die ('Nexus has no mod ' + $Mod + ' on ' + $Game + '.') }
$info = Step { Get-NexusField (Invoke-NexusApi 'GET' ('/v3/games/' + $Game + '/mods/' + $Mod) '' ('Reading mod ' + $Mod)) 'data' }
$uid = [string](Get-NexusField $info 'id')
$v = Step { Get-NexusField (Invoke-NexusApi 'GET' ('/v3/games/' + $Game + '/mod-file-versions/' + $FileId) '' ('Reading file id ' + $FileId)) 'data' }
$vFile = [string](Get-NexusField (Get-NexusField $v 'file') 'id')
$files = @(@(Get-NexusField (Get-NexusField (Step { Invoke-NexusApi 'GET' ('/v3/mods/' + $uid + '/files') '' ('Reading the files of mod ' + $Mod) }) 'data') 'mod_files') | Where-Object { $_ })
if (-not @($files | Where-Object { [string](Get-NexusField $_ 'id') -eq $vFile }).Count) { Die ('File id ' + $FileId + ' is not a file of mod ' + $Mod + '.') }
Head ('Mod ' + $Mod + ', file ' + $FileId)
Say ('  "' + (Get-NexusField $modNode 'name') + '" by ' + (Get-NexusField $modNode 'author') + ', ' + (Get-NexusField (Get-NexusField $modNode 'modCategory') 'name'))
Say ('  file "' + (Get-NexusField $v 'name') + '" ' + (Get-NexusField $v 'version') + ', ' + (Get-NexusField $v 'category'))

$script:Scratch = Join-Path (& (Join-Path $Here 'Get-ScratchDir.ps1') ('nexus-file-' + $Mod)) $FileId
Clear-Read
New-Item -ItemType Directory -Force -Path $script:Scratch | Out-Null
$got = Step { Get-NexusFileArchive $Game $FileId $script:Scratch }
Say ('  ' + $got.Name + ', ' + $got.Size.ToString('N0') + ' bytes, md5 ' + $got.Md5Hex) 'DarkGray'

$mp = Step { Get-NexusModPlan -SevenZip $sz -Archive $got.Path -Work $script:Scratch -Choices $null }
Remove-Item -LiteralPath $got.Path -Force

Head 'How Vortex installs it'
if ($mp.Fomod) {
    Say '  a FOMOD script, so the collection gives its answers as the mod''s "choices":'
    foreach ($line in (Get-NexusFomodQuestions $mp)) { Say ('  ' + $line) }
}
elseif ($mp.Plan.Stop) { Say ('  not unattended: ' + $mp.Plan.Stop) 'Yellow' }
else {
    Say ('  ' + $(if ($mp.Plan.Installer) { $mp.Plan.Installer } else { 'the basic installer' }) + ', no questions; it puts these plugins in Data:')
    foreach ($p in (Get-NexusPlanPlugins $mp)) { Say ('    ' + $p.Name) }
}

Head 'Every plugin in the archive, with its line for the record'
$all = @(Get-ChildItem -LiteralPath $mp.Unpacked -Recurse -File | Where-Object { $_.Name -match '\.(esp|esm|esl)$' } | Sort-Object FullName)
if (-not $all.Count) { Say '  none' }
foreach ($f in $all) {
    Say ('  ' + $f.FullName.Substring($mp.Unpacked.Length + 1).Replace('/', '\'))
    $line = ConvertTo-CollectionPluginLine $f.FullName
    Say $(if ($line) { $line } else { '    (no TES4 header: placed by its name alone)' }) 'DarkGray'
}

if ($Ini) {
    Head 'The INI it puts in Data, its values only'
    if ($mp.Fomod) { Die ('-Ini: this file has a FOMOD installer, so what it puts in Data hangs on the answers, and Read-NexusFile gives it none.') }
    if ($mp.Plan.Stop) { Die ('-Ini: the installer does not run unattended (' + $mp.Plan.Stop + '), so nothing is in Data to read.') }
    if ($mp.Plan.SetModType) { Die ('-Ini: the installer makes this a mod of type ' + $mp.Plan.SetModType + ', so its folder is not Data.') }
    $rel = $Ini.Replace('/', '\')
    $hit = $null
    if (-not $mp.Plan.Files.TryGetValue($rel.ToLowerInvariant(), [ref]$hit)) { Die ('-Ini: this file puts no ' + $rel + ' in Data.') }
    foreach ($l in (Format-ShippedIni $hit.Rel (ConvertFrom-ShippedIni ([IO.File]::ReadAllBytes($hit.Full))))) { Say $l }
}

$rigFiles = @()
foreach ($r in @($Rigs | Where-Object { $_ })) {
    $rel = ([string]$r).Trim().Replace('\', '/').TrimStart('/')
    if (-not $rel -or ($rel.Split('/') -contains '..') -or $rel -match '^[A-Za-z]:' -or $rel -notmatch '\.(hkx|nif)$') {
        Die ('-Rigs ' + $r + ' is not a file of the archive: give its path inside it, ending .hkx or .nif, with no "..".')
    }
    $full = Join-Path $mp.Unpacked ($rel.Replace('/', [IO.Path]::DirectorySeparatorChar))
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { Die ('-Rigs ' + $r + ' is not a file of the archive.') }
    $rigFiles += $full
}
if ($rigFiles.Count) {
    Head 'Rigs, bone by bone (List-RigBones.py)'
    $py = @(Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $py.Count) { Die 'There is no Python on this machine to read the rigs with.' }
    $lister = Join-Path (Split-Path -Parent (Split-Path -Parent $Here)) 'scripts/dev/List-RigBones.py'
    $out = & $py[0].Source $lister @rigFiles 2>&1
    $code = $LASTEXITCODE
    foreach ($l in @($out)) { Write-Host ([string]$l).Replace($mp.Unpacked, '<archive>') }
    if ($code -ne 0) { Die ('List-RigBones.py could not read every rig (exit ' + $code + '); its lines above say which and why.') }
}

if ($HandLoops) {
    Head 'Models with a belt loop or a sheath (List-HandLoops.py)'
    $py = @(Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $py.Count) { Die 'There is no Python on this machine to read the models with.' }
    $lister = Join-Path (Split-Path -Parent (Split-Path -Parent $Here)) 'scripts/dev/List-HandLoops.py'
    $out = & $py[0].Source $lister --meshes $mp.Unpacked 2>&1
    $code = $LASTEXITCODE
    foreach ($l in @($out)) { Write-Host ([string]$l).Replace($mp.Unpacked, '<archive>') }
    if ($code -ne 0) { Die ('List-HandLoops.py could not read the models (exit ' + $code + '); its lines above say why.') }
}

$pluginFiles = @()
foreach ($r in @($Plugins | Where-Object { $_ })) {
    $rel = ([string]$r).Trim().Replace('\', '/').TrimStart('/')
    if (-not $rel -or ($rel.Split('/') -contains '..') -or $rel -match '^[A-Za-z]:' -or $rel -notmatch '\.(esp|esm|esl)$') {
        Die ('-Plugins ' + $r + ' is not a plugin of the archive: give its path inside it, ending .esp, .esm or .esl, with no "..".')
    }
    $full = Join-Path $mp.Unpacked ($rel.Replace('/', [IO.Path]::DirectorySeparatorChar))
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { Die ('-Plugins ' + $r + ' is not a file of the archive.') }
    $pluginFiles += $full
}
$patterns = @($Records | Where-Object { $_ } | ForEach-Object { ([string]$_).Trim() })
if ($pluginFiles.Count -ne 0 -and $patterns.Count -eq 0 -and -not $Places) { Die '-Plugins names plugins, -Records names no editor id pattern to read in them and -Places is not given.' }
if ($Places -and $pluginFiles.Count -eq 0) { Die '-Places is given and -Plugins names no plugin of the archive to read.' }
if ($patterns.Count -ne 0 -and $pluginFiles.Count -eq 0) { Die '-Records names patterns and -Plugins names no plugin of the archive to read them in.' }
if ($patterns.Count) {
    Head 'Records, by editor id (List-Records.js)'
    $node = @(Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $node.Count) { Die 'There is no Node on this machine to read the records with.' }
    # The plugins side by side in a folder of their own, in the order given:
    # two of a FOMOD's options can carry a plugin each in folders of their own.
    $data = Join-Path $script:Scratch 'records'
    New-Item -ItemType Directory -Force -Path $data | Out-Null
    $names = @()
    foreach ($f in $pluginFiles) {
        $n = [IO.Path]::GetFileName($f)
        if ($names -contains $n) { Die ('-Plugins names two plugins called ' + $n + '.') }
        Copy-Item -LiteralPath $f -Destination (Join-Path $data $n)
        $names += $n
    }
    $txt = Join-Path $script:Scratch 'records-plugins.txt'
    Set-Content -LiteralPath $txt -Value (($names | ForEach-Object { '*' + $_ }) -join "`n") -Encoding utf8NoBOM
    $lister = Join-Path (Split-Path -Parent (Split-Path -Parent $Here)) 'scripts/dev/List-Records.js'
    $out = & $node[0].Source $lister --data $data --plugins $txt --edids ($patterns -join ',') --most 500 2>&1
    $code = $LASTEXITCODE
    foreach ($l in @($out)) { Write-Host ([string]$l).Replace($data, '<archive>') }
    if ($code -ne 0) { Die ('List-Records.js could not read the records (exit ' + $code + '); its lines above say why.') }
}

if ($Places) {
    Head 'What each plugin places and changes in the world (List-PluginPlaces.py)'
    $py = @(Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $py.Count) { Die 'There is no Python on this machine to read the plugins with.' }
    $lister = Join-Path (Split-Path -Parent (Split-Path -Parent $Here)) 'scripts/dev/List-PluginPlaces.py'
    foreach ($f in $pluginFiles) {
        $out = & $py[0].Source $lister --plugin $f 2>&1
        $code = $LASTEXITCODE
        foreach ($l in @($out)) { Write-Host ([string]$l).Replace($mp.Unpacked, '<archive>') }
        if ($code -ne 0) { Die ('List-PluginPlaces.py could not read ' + [IO.Path]::GetFileName($f) + ' (exit ' + $code + '); its lines above say why.') }
    }
}

if (-not $Movie -and ($Made -or @($Functions | Where-Object { $_ }).Count)) { Die '-Functions and -Made say how to read a movie and -Movie names none.' }
if ($Movie) {
    $rel = $Movie.Trim().Replace('\', '/').TrimStart('/')
    if (-not $rel -or ($rel.Split('/') -contains '..') -or $rel -match '^[A-Za-z]:' -or $rel -notmatch '\.swf$') {
        Die ('-Movie ' + $Movie + ' is not a movie of the archive: give its path inside it, ending .swf, with no "..".')
    }
    # A movie packed in a .bsa: the path up to the .bsa is the file, the rest is inside it.
    $inside = ''
    if ($rel -match '^(.*?\.bsa)/(.+)$') { $rel = $Matches[1]; $inside = $Matches[2] }
    $full = Join-Path $mp.Unpacked ($rel.Replace('/', [IO.Path]::DirectorySeparatorChar))
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { Die ('-Movie: ' + $rel + ' is not a file of the archive.') }
    Head 'The movie''s functions, action by action (List-MovieActions.py)'
    $py = @(Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $py.Count) { Die 'There is no Python on this machine to read the movie with.' }
    $lister = Join-Path (Split-Path -Parent (Split-Path -Parent $Here)) 'scripts/dev/List-MovieActions.py'
    $ask = @($full)
    if ($inside) { $ask += @('--in', $inside) }
    $wanted = @($Functions | Where-Object { $_ } | ForEach-Object { ([string]$_).Trim() })
    if ($wanted.Count) { $ask += @('--names', ($wanted -join ',')) }
    if ($Made) { $ask += '--made' }
    $out = & $py[0].Source $lister @ask 2>&1
    $code = $LASTEXITCODE
    foreach ($l in @($out)) { Write-Host ([string]$l).Replace($mp.Unpacked, '<archive>') }
    if ($code -ne 0) { Die ('List-MovieActions.py could not read the movie (exit ' + $code + '); its last line above says why.') }
}

Clear-Read
Write-Host ''
Say 'Read. The archive and what was unpacked from it are deleted.' 'Green'
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
exit 0
