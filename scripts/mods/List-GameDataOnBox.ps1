<#
.SYNOPSIS
  The deploy gate's List-GameData verb (#5736): runs one of the repository's read-only listers of Skyrim's own data on the box, where the masters are, and prints what it found.

.DESCRIPTION
  The deploy gate's List-GameData verb (#5736): runs one of the repository's
  read-only listers of Skyrim's own data on the box, where the masters are,
  and prints what it found.

      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister KillMoveIdles'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ToolRecords -Server dev'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Near 1a26f:Skyrim.esm,29255,-1992,2500'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellWater -Near 37edf:Skyrim.esm,-57296,106448,8192'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Beside CommonWritingChair*,200'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Cell 803:Dawnguard.esm,4401b:Skyrim.esm'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ModelNodes -Models Architecture/WhiteRun/WRTerrain/WRSkyForge01.nif'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellFlags'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ScriptCalls -Scripts defaultPuzzlePillarScript,HallofStoriesKeyholeScript'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ModelTriggers'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister AttackAnimations'
      pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister HandLoops'

  WHY. The listers in scripts\dev (List-KillMoveIdles.py for #4507,
  List-ToolRecords.py, List-ArmourMaterials.py for #4650) measure the game's records, which are in the game
  servers' plugins folders on the box and nowhere a cloud session can read.
  They ran through Run-OnBox.ps1 from a machine with ssh to the box, and no
  verb of the gate ran one, so a cloud thread or a Bot could not start one
  and #4507's engine work waited on One (#5754). The killmove fix has to
  follow the IDLE records' conditions as the masters hold them, not form
  ids from memory.

  CellRefs (#7483) is List-CellRefs.py --near: every reference outdoors
  within a reach of a spot, with whether it starts disabled, the enable
  parent it follows and whether the game server keeps it. -Near is
  <world hex id>:<plugin>,<x>,<y>,<reach>, the spot a tester's report gives,
  and CellRefs is the only lister that takes it.
  -Cell, in place of -Near (#8583), is up to four interior cells, each
  <cell hex id>:<plugin>, and is List-CellRefs.py --cell: everything that
  stands in each room, with its base, model and bounds, the measurement a
  placement indoors starts from (a faction's altar in its hall).
  Or -Beside (#4672), in place of -Near, is List-CellRefs.py --beside: every
  placed reference, indoors or out, of the bases an editor id pattern names,
  with what stands within a reach of each and where it stands in that
  reference's own frame. -Beside is <pattern>,<reach>, the pattern written
  as -Edids' are. CellRefs takes one of -Near, -Cell and -Beside.

  ModelNodes (#7483) is List-ModelNodes.py --models: every node, shape and
  light in up to four models (.nif), where each sits in the model, the
  textures its shaders draw with, and its Havok collision (the layer, so a
  trigger volume shows as TRIGGER, and each shape's size, #9022), read from Skyrim's archives the run links
  in (OnBox.ps1). -Models is the paths a base record's MODL gives, under
  meshes, with / for \ (the gate takes no backslash), comma separated, and
  ModelNodes is the only lister that takes it.

  AttackAnimations (#8986) is List-AttackAnimations.py: for every behaviour
  project in the game's animation data, the clip each attack event plays,
  how long it runs and when its blows land, read out of the behaviour
  graphs, so a server NPC's swings can be paced by the attack the game
  plays; a behaviour file where an event found no clip or more than one is
  dumped whole.

  HandLoops (#9742) is List-HandLoops.py: every model a sword, dagger, axe or
  mace of the load order wears, whether it carries a belt loop or a sheath,
  and the size and sha256 of the model with the left-hand loop the launcher
  puts in it (hand_loops.py), which is what the launcher's list is written
  from.

  Records (#8415) is List-Records.js --edids: every record of the server's
  load order whose editor id matches one of up to ten patterns (* for any
  run of letters, digits or _), as the game uses it, with its name, model,
  bounds, value, scripts and their properties, a recipe's inputs and its
  subrecords. -Edids is the patterns, comma separated, and Records is the
  only lister that takes it. A cloud thread that needs a record reads it
  here, not on One (Patrick, 13 Dec 2026: "Dude why can't you do this in
  the cloud").

  DwemerWreckage (#8415) is Measure-DwemerWreckage.js --pack: where the
  Dwemer wreckage a Miner works goes, measured over the server's load
  order, printed as game/data/dwemer-wreckage.json gzipped in base64. NewSeams
  (#7477) is Measure-NewSeams.js --pack, the same for
  game/data/new-seams.json, which was measured on One until this. Each reads
  the table committed beside it for the ids it keeps, and writes nothing.

  CellFlags (#6712) is List-CellFlags.py: every cell and worldspace whose
  record carries the Can't Wait flag, the one that makes Skyrim answer a bed
  with "You cannot sleep in this location", and the plugin that put it on.

  CellWater (#9494) is List-CellWater.py --near: for the worldspace and
  spot -Near names (<world hex id>:<plugin>,<x>,<y>,<reach>), the
  worldspace's default ground and water heights, its parent's when it takes
  its water from it, and every exterior cell within the reach with the
  height its water stands at, its ground's lowest and highest point, how
  much of its ground lies under the water, and the plugin that sets each.
  CellRefs and CellWater are the listers that take -Near.

  ScriptCalls (#9022) is List-ScriptCalls.py --scripts: what each game
  script named does, read out of its .pex in Skyrim's archives and the
  script pack the run links in (OnBox.ps1): its properties, its states, the
  calls each function and event makes, the words it passes, and every engine
  function the scripts reach. The server is to run the game's scripts
  (#5035), and a function it lacks stops a script, so the gamemode blocks
  that answered puzzles, traps and plates by hand come out only once their
  scripts' functions are measured against the fork. -Scripts is up to forty
  script names, comma separated, and ScriptCalls is the only lister that
  takes it.

  ModelTriggers (#8991) is List-ModelTriggers.py: every activator of the
  load order whose model carries a trigger volume (a phantom or a body on a
  layer a person sets off), and where that volume is in the model. A
  pressure plate's or a tripwire's trigger is in its model, not an XPRM, and
  the engine makes it from there; this lists all of them at once. It takes
  nothing but the server.

  WHAT RUNS. Only a lister named here, by its short name, never a path: the
  gate's rule for -Lister is the same list. Each is run by Run-OnBox.ps1
  with --data '{data}', so it reads a copy of the chosen server's plugins in
  a run folder of its own under C:\Windows\Temp, which its keeper removes
  (OnBox.ps1). It is run -AsTheServerRuns: the copy keeps the server's own
  Thornswood-Content.esp, which a content build would make instead (#7483).
  A lister that reads the whole load order is given the server's own
  ('{plugins}'), never the one main records: a server runs its last release's
  until the next, and CellRefs stopped on both servers from the hour main's
  record gained a plugin neither had yet (#9912). A lister writes nothing, so nothing comes back into this
  checkout and nothing of the box is changed but that run folder.

  WHAT COMES BACK. Every line the lister printed, then "the tool exited N".
  The gate seals the run's output to the session that asked (Box-Run.ps1).

  Exits with the lister's own code, or 1 when it could not be run.
#>
[CmdletBinding()]
param(
    # Which lister, by the end of its name: scripts/dev/List-<Lister>.py.
    [Parameter(Mandatory = $true)]
    [ValidateSet('ArmourMaterials', 'AttackAnimations', 'CellFlags', 'CellRefs', 'CellWater', 'DwemerWreckage', 'HandLoops', 'KillMoveIdles', 'ModelNodes', 'ModelTriggers', 'NewSeams', 'Records', 'ScriptCalls', 'ToolRecords')]
    [string]$Lister,

    # CellRefs and CellWater: <world hex id>:<plugin>,<x>,<y>,<reach>.
    [ValidatePattern('^[0-9a-f]{1,8}:[A-Za-z0-9._-]{1,64}\.es[mpl],-?[0-9]{1,7},-?[0-9]{1,7},[0-9]{1,5}$')]
    [string]$Near = '',

    # CellRefs only: <editor id pattern>,<reach>, * for any run of letters.
    [ValidatePattern('^[A-Za-z0-9_*]{1,64},[0-9]{1,5}$')]
    [string]$Beside = '',

    # CellRefs only, in place of -Near: up to four interior cells, each
    # <cell hex id>:<plugin>, comma separated (#8583: the rooms an altar
    # stands in are interiors, which -Near, a worldspace's spot, cannot name).
    [ValidatePattern('^[0-9a-f]{1,8}:[A-Za-z0-9._-]{1,64}\.es[mpl](,[0-9a-f]{1,8}:[A-Za-z0-9._-]{1,64}\.es[mpl]){0,3}$')]
    [string]$Cell = '',

    # ModelNodes only: up to four model paths under meshes, / between folders.
    [ValidatePattern('^([A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}/){0,7}[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}\.nif(,([A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}/){0,7}[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}\.nif){0,3}$')]
    [string]$Models = '',

    # Records only: up to ten editor id patterns, * for any run of letters.
    [ValidatePattern('^[A-Za-z0-9_*]{1,64}(,[A-Za-z0-9_*]{1,64}){0,9}$')]
    [string]$Edids = '',
    # ScriptCalls only: up to forty game script names, comma separated.
    [ValidatePattern('^[A-Za-z0-9_]{1,64}(,[A-Za-z0-9_]{1,64}){0,39}$')]
    [string]$Scripts = '',

    # Whose plugins: the live server's or the dev server's.
    [ValidateSet('dev', 'main')]
    [string]$Server = 'main',

    # The script the lister is run by. A test gives a stand-in; on the box it
    # is Run-OnBox.ps1.
    [string]$Runner = ''
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Runner) { $Runner = Join-Path $Here 'Run-OnBox.ps1' }

# The lister and what it is run with. Each reads the data folder it is given
# and writes nothing (its own header says so).
$Listers = @{
    # The crafting menu's own config is the commit's, not the server's, and
    # outside the folders a run sends unless named (#4650).
    'ArmourMaterials' = @('scripts/dev/List-ArmourMaterials.py', '--data', '{data}', '--plugins', '{plugins}',
                          '--categories', '{repo}/game/ours/Data/SKSE/Plugins/CraftingCategories/Thornswood-Content.json')
    'AttackAnimations' = @('scripts/dev/List-AttackAnimations.py', '--data', '{data}')
    'CellFlags'     = @('scripts/dev/List-CellFlags.py', '--data', '{data}', '--plugins', '{plugins}')
    'DwemerWreckage' = @('scripts/dev/Measure-DwemerWreckage.js', '--data', '{data}', '--plugins', '{plugins}', '--pack')
    'CellRefs'      = if ($Cell) {
                          @('scripts/dev/List-CellRefs.py', '--data', '{data}', '--plugins', '{plugins}') + @($Cell -split ',' | ForEach-Object { '--cell'; $_ })
                      } elseif ($Beside) { @('scripts/dev/List-CellRefs.py', '--data', '{data}', '--plugins', '{plugins}', '--beside', $Beside) }
                      else { @('scripts/dev/List-CellRefs.py', '--data', '{data}', '--plugins', '{plugins}', '--near', $Near) }
    'CellWater'     = @('scripts/dev/List-CellWater.py', '--data', '{data}', '--plugins', '{plugins}', '--near', $Near)
    'HandLoops'     = @('scripts/dev/List-HandLoops.py', '--data', '{data}', '--plugins', '{plugins}')
    'KillMoveIdles' = @('scripts/dev/List-KillMoveIdles.py', '--data', '{data}')
    'ModelNodes'    = @('scripts/dev/List-ModelNodes.py', '--data', '{data}', '--plugins', '{plugins}', '--models', $Models)
    'ModelTriggers' = @('scripts/dev/List-ModelTriggers.py', '--data', '{data}', '--plugins', '{plugins}')
    'NewSeams'      = @('scripts/dev/Measure-NewSeams.js', '--data', '{data}', '--plugins', '{plugins}', '--pack')
    'Records'       = @('scripts/dev/List-Records.js', '--data', '{data}', '--plugins', '{plugins}', '--edids', $Edids)
    'ScriptCalls'   = @('scripts/dev/List-ScriptCalls.py', '--data', '{data}', '--plugins', '{plugins}', '--scripts', $Scripts)
    'ToolRecords'   = @('scripts/dev/List-ToolRecords.py', '--data', '{data}')
}
if ($Lister -ceq 'CellWater') {
    if (-not $Near -or $Cell -or $Beside) {
        Write-Host 'STOP. CellWater needs -Near, a worldspace and a spot in it, and takes no -Cell or -Beside. Nothing was run.'
        exit 1
    }
    $cellRefsBy = 0
} else {
    $cellRefsBy = @($Near, $Cell, $Beside | Where-Object { $_ }).Count
}
if (($Lister -ceq 'CellRefs') -ne ($cellRefsBy -gt 0)) {
    Write-Host 'STOP. -Near, -Cell or -Beside goes with -Lister CellRefs, and CellRefs needs one of them. Nothing was run.'
    exit 1
}
if ($cellRefsBy -gt 1) {
    Write-Host 'STOP. CellRefs takes one of -Near, -Cell and -Beside. Nothing was run.'
    exit 1
}
if (($Lister -ceq 'ModelNodes') -ne [bool]$Models) {
    Write-Host 'STOP. -Models goes with -Lister ModelNodes, and ModelNodes needs it. Nothing was run.'
    exit 1
}
if (($Lister -ceq 'Records') -ne [bool]$Edids) {
    Write-Host 'STOP. -Edids goes with -Lister Records, and Records needs it. Nothing was run.'
    exit 1
}
if (($Lister -ceq 'ScriptCalls') -ne [bool]$Scripts) {
    Write-Host 'STOP. -Scripts goes with -Lister ScriptCalls, and ScriptCalls needs it. Nothing was run.'
    exit 1
}
$run = $Listers[$Lister]
Write-Host ("listing with $($run[0]) against the $Server server's plugins")
# A lister measures the plugins the server runs and makes none, so the
# server's own copy of Thornswood-Content.esp stays in its Data folder
# (Run-OnBox.ps1 -AsTheServerRuns, #7483).
& $Runner -Script $run[0] -Arguments ([string[]]$run[1..($run.Count - 1)]) -Server $Server -AsTheServerRuns
exit $LASTEXITCODE
