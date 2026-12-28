<#
.SYNOPSIS
  Runs one of the repository's content tools on the VPS box, against the game plugins a game server there already holds, and brings back what the tool wrote into the repository's game\, records\ and docs\systems\ folders.

.DESCRIPTION
  Runs one of the repository's content tools on the VPS box, against the game
  plugins a game server there already holds, and brings back what the tool
  wrote into the repository's game\, records\ and docs\systems\ folders.
  Issue #2899.

      pwsh scripts/mods/Run-OnBox.ps1 scripts/mods/Add-ContentRecords.py --check --masters '{data}' --plugins '{plugins}'
      pwsh scripts/mods/Run-OnBox.ps1 scripts/mods/Add-ContentRecords.py --masters '{data}' --plugins '{plugins}'
      pwsh scripts/release/Get-ContentBuild.ps1 -Take -Server dev
      pwsh scripts/mods/Run-OnBox.ps1 -WithContent scripts/mods/Build-LastPlugin.py --data '{data}'
      pwsh scripts/mods/Run-OnBox.ps1 scripts/mods/Rebuild-ContentTables.ps1 -Data '{data}' -PluginsTxt '{plugins}'

  A tool is a .py (run by the box's Python), a .js (its node) or a .ps1 (its
  PowerShell 7) under scripts\mods or scripts\dev. Until #3100 only a
  Python tool could run here, and the threads did not know the box held
  Skyrim's archives, so #2906's records and #3077's plugin ran on One on
  21 Oct 2026 though the box held what they read. The last line above runs
  the whole chain of scripts\mods\content-tables.json. Since #3105 its
  tables are the ones a game PC writes: every builder reads the load order
  the commit records (records\load-order.json since #5191), on the box and
  on a PC alike, and
  the crime table reads the script pack's two parts: the game's own
  (records\papyrus-scripts-base.json) and the recorded revision's, made from
  its own mods in the box's store of it (#9908).

  WHY. Patrick, 20 Oct 2026: "let's make the content plugin available in the
  cloud". The content plugin's tools read the game's Data folder, which was
  only on One (C:\Thornswood\Game\Data). Measured 20 Oct from a cloud
  session: both game servers on the box hold every plugin of the load order
  in their plugins folder (103 files, 383 MB), because a server loads them,
  and the box has Python 3.12. So the tool goes to the plugins, and no
  Bethesda or mod author's file is copied anywhere it was not already.
  Skyrim's own archives (.bsa) and the loose string tables a localized
  master needs are in C:\Thornswood-GameData on the box (Patrick's A on
  #2899; Send-GameArchives.ps1 puts them there), and every run links them
  into its data folder, so the tools that read names, meshes or the
  interface read them there too.

  -WithContent adds the generated files laid by Get-ContentBuild.ps1
  for this commit's inputs and this server. The tools artifact verifies the
  build key and file hashes before it goes up. Use it for one builder that
  needs earlier steps' output, never for building the chain from scratch.

  WHAT GOES UP. The tools and sources come from the commit: the tools, the plugins
  and the tables they read (scripts\mods, scripts\dev, game\content,
  game\data, records, layout.json, and every other file a builder of
  scripts\mods\content-tables.json reads, uses or writes, the gamemode's
  source in game\gamemode and the K panel's book in game\ui among them) as
  one artifact
  (Artifact.ps1, #459), so
  an uncommitted change under those folders refuses the run before the box
  is asked anything. Commit it first; what ran is then a commit anyone can
  name.

  ON THE BOX, one folder of the run's own under C:\Windows\Temp. It lives
  as long as one ssh session, the keeper's (scripts\mods\OnBox.ps1, #2999):
  the keeper makes it, holds it for the whole run and removes it when this
  says the run is over or the session drops. A keeper killed with its session
  cannot remove anything, but it stops holding the folder when it dies, and
  the next run's keeper removes every folder nobody holds before it makes its
  own. So nothing stays on the box past the next run, however a run ended:
    repo\         the artifact, laid out like the repository; the tool runs here
    data\         a copy of the server's plugins folder, with this commit's own
                  Thornswood plugins in place of the ones the server runs:
                  game\content's, and Thornswood-Last.esp made there from
                  this commit's recipe (#2791, Make-LastPlugin.py). A copy,
                  not links, so a tool given --data {data} that writes can
                  never reach the server's own files
    plugins.txt   the server's load order as the game's plugin list: a '*'
                  line for each plugin of its server-settings.json loadOrder
                  after Skyrim's five masters, which the game loads first and
                  never lists (own_plugins.py). The builders that take a
                  plugin list read the load order the server runs, not
                  whichever profile a PC last had
  With -Collection (Build-ContentOnBox.ps1, #5191) the run is built from
  the commit's record instead of the server: data\ takes the plugins of the
  collection's store at the record's revision (CollectionStore.ps1, the
  folder -Collection names) over the server's, and plugins.txt is the load
  order the commit records, moved to that revision (ContentPaths.ps1,
  Get-ThornswoodContentOrder). The server's folder then gives only what no
  collection installs, the game's own masters among them. A build for a
  revision no server runs yet reads that revision's plugins in its order.
  '{data}' in an argument is the data folder, '{plugins}' the plugin list and
  '{repo}' the repository folder, all on the box. An argument that is
  '{repo}/' and then a file of the commit sends that file up too, so a tool
  can be pointed at an input outside the folders above
  (List-ArmourMaterials.py's crafting menu config, #4650). THORNSWOOD_DATA names the
  data folder too, for the tools that read it. The tool runs at below normal
  priority, because the box is also where both game servers run.

  WHAT COMES BACK. Every file under game\, records\ and docs\systems\ that
  the tool wrote or changed, by sha256 against what was sent, and every
  other file a builder of the chain writes (Build-MerchantRetrievalSources.py
  writes tests\fixtures\merchant-retrieval-records.json, which until #3425
  a box run rewrote and never brought back), and nothing else
  (Rebuild-ContentTables.ps1 writes the cut item list into docs\systems).
  It is put into this checkout at the same path, and listed, so git diff
  shows what the run did. A tool that changed nothing brings nothing back.

  A COMMIT NOT ON MAIN (-From, -Limited; #6879). -From names the checkout
  whose commit goes up, a merge the queue holds (Build-ContentOnBox.ps1
  -Queued); this checkout's scripts send it and run none of its files here.
  A READER OF WHAT THE SERVER RUNS (-AsTheServerRuns, #7483). A content
  build makes Thornswood's own plugins, so its run leaves the server's copy
  of each out of the Data folder (OnBox.ps1, -Own). A lister of the game's
  data (List-GameDataOnBox.ps1) makes nothing: it measures the plugins the
  server runs, and without the server's Thornswood-Content.esp, which no
  commit holds since #5191, a lister of the whole load order stopped on it
  being missing. -AsTheServerRuns keeps the server's copy of every plugin.

  -Limited runs the tool on the box as its limited account, which reads the
  game data and changes only the run's folder (OnBox.ps1, THE LIMITED RUN),
  never as the administrator every other run is.

  The tools themselves are unchanged: run on One, they read
  C:\Thornswood\Game\Data as before.
#>
[CmdletBinding()]
param(
    # The tool, as a repository path: scripts/mods/<name> or scripts/dev/<name>, a .py, .js or .ps1.
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Script,

    # What the tool is run with, as it would be typed after its name.
    [Parameter(Position = 1, ValueFromRemainingArguments = $true)]
    [string[]]$Arguments = @(),

    # Whose plugins: the dev server's (the load order dev runs) or live's.
    [ValidateSet('dev', 'main')]
    [string]$Server = 'dev',

    [string]$VpsHost = '',
    [string]$VpsUser = '',

    # The box's store of the collection's plugins at the revision
    # records\collection-plugins.json names (CollectionStore.ps1): the run is
    # then built from the commit's record, the header says how.
    [string]$Collection = '',

    # The checkout whose commit goes up, when it is not this one: a commit
    # not on main yet, laid out by Build-ContentOnBox.ps1 -Queued, which this
    # checkout's scripts send and never run (#6879).
    [string]$From = '',

    # Run the tool as the box's limited account, not as its administrator
    # (OnBox.ps1, THE LIMITED RUN): every run of a commit not on main yet.
    [switch]$Limited,

    # A tool that reads the plugins as the server runs them and makes none:
    # the server's copy of each of Thornswood's own plugins stays in the
    # run's Data folder (A READER OF WHAT THE SERVER RUNS, above).
    [switch]$AsTheServerRuns,

    # Supply an individual builder with the verified plugin and tables.
    [switch]$WithContent
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\deploy\Artifact.ps1')
. (Join-Path $Here 'OnBox.ps1')
. (Join-Path $Here 'ContentPaths.ps1')
if (-not $VpsUser) { $VpsUser = Get-ThornswoodVpsUser }
if (-not $VpsHost) { $VpsHost = Get-ThornswoodVpsAddress }
$repo = (Resolve-Path -LiteralPath $(if ($From) { $From } else { Join-Path $Here '..\..' })).ProviderPath
$target = "$VpsUser@$VpsHost"
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }

# Only a tool of the repository's, named as the artifact will hold it.
$tool = $Script.Replace('\', '/').TrimStart('.', '/')
if ($tool -notmatch '^scripts/(mods|dev)/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(py|js|ps1)$') {
    throw "$Script is not a Python, node or PowerShell tool under scripts/mods or scripts/dev. Nothing was sent."
}
if (-not (Test-Path -LiteralPath (Join-Path $repo $tool))) { throw "There is no $tool in this checkout. Nothing was sent." }
foreach ($a in $Arguments) {
    # The far side quotes each argument for Windows; a double quote or a line
    # break inside one would end it early.
    if ($a -match '["\r\n]') { throw "An argument holds a double quote or a line break: $a. Nothing was sent." }
}

$serverRoot = $(if ($Server -eq 'main') { 'C:\Thornswood-Server' } else { 'C:\Thornswood-Server-Dev' })
# What goes up and what may come back: ContentPaths.ps1 says which, for
# this tool and every builder of scripts\mods\content-tables.json.
$content = Get-ThornswoodContentPaths -Repo $repo -Tool $tool
$paths = $content.Paths
$watch = $content.Watch
# A file of the commit that an argument names as '{repo}/<path>' goes up
# with it (#4650): the tool is pointed at that file, so the run needs it.
foreach ($a in $Arguments) {
    if (-not $a.StartsWith('{repo}/')) { continue }
    $p = $a.Substring('{repo}/'.Length)
    if ($p -match '(^|/)\.\.(/|$)' -or $p -match '[{}\\]' -or -not (Test-Path -LiteralPath (Join-Path $repo $p) -PathType Leaf)) {
        throw "$a does not name a file of this checkout. Nothing was sent."
    }
    if (-not @($paths | Where-Object { $p -eq $_ -or $p.StartsWith($_ + '/') }).Count) { $paths += $p }
}
$order = @()
if ($Collection) {
    $recordOrder = Get-ThornswoodContentOrder -Repo $repo
    $order = $recordOrder.Names
    Say ('the load order this commit records, at collection ' + $recordOrder.Slug + ' revision ' + $recordOrder.Revision + ': ' + $order.Count + ' plugins' +
        $(if ($recordOrder.Added.Count) { ', with ' + ($recordOrder.Added -join ', ') + ' added' } else { '' }) +
        $(if ($recordOrder.Dropped.Count) { ', without ' + ($recordOrder.Dropped -join ', ') } else { '' })) 'DarkGray'
}
# What a content build writes is not committed (#5191, stage 4e), so a
# written file the commit does not have yet, or a folder that holds only
# such files (game/content, #6351), is one an earlier step of this build has
# still to make, and goes up only once that step's run committed it
# (Build-ContentOnBox.ps1, Save-Step).
$artifactContent = ''
if ($WithContent) {
    if ($AsTheServerRuns -or $Collection -or $From) {
        throw '-WithContent needs this checkout and the selected server. It cannot be combined with -AsTheServerRuns, -Collection or -From. Nothing was sent.'
    }
    # Keep generated paths (including game/content) even when git has no
    # files there. New-ThornswoodArtifact verifies the laid build and reads
    # only its recorded outputs and the committed sources (#10378).
    $artifactContent = $Server
} else {
    $paths = Select-ThornswoodSentPaths -Repo $repo -Commit 'HEAD' -Paths $paths
}
# The plugins the build makes, whose server copies the run leaves out of its
# Data folder even while the commit has none of them yet (OnBox.ps1, #6351).
$own = @(if (-not $AsTheServerRuns) { Get-ThornswoodBuiltPaths -Repo $repo | Where-Object { $_ -cmatch '^game/content/[^/]+\.(esp|esm|esl)$' } | ForEach-Object { $_.Substring('game/content/'.Length) } })
if ($AsTheServerRuns -and ($Collection -or $From)) { throw '-AsTheServerRuns reads the plugins the server runs, so it takes neither -Collection nor -From. Nothing was sent.' }
$artifact = New-ThornswoodArtifact -Component tools -RepoDir $repo -Paths $paths -Content $artifactContent
Say ('artifact ' + (Format-ThornswoodArtifact $artifact)) 'DarkGray'

# Not named like the box's run folders, so a run on a machine whose temp
# folder is C:\Windows\Temp is never taken for one of them.
$local = & (Join-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'release') 'Get-ScratchDir.ps1') ('thornswood-runonbox-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
New-Item -ItemType Directory -Force -Path $local | Out-Null
$box = $null
$code = 1
try {
    # The run's folder, held by its keeper until the finally below (OnBox.ps1).
    $box = Open-ThornswoodOnBoxFolder -Target $target -SshArgs $ssh
    $run = $box.Run
    $runFar = $box.Far
    foreach ($l in $box.Said) { Say ('box  ' + $l) 'DarkGray' }
    if (-not $box.Made) { throw ('could not make ' + $run + ' on the box. What ssh said is above.') }
    $farRun = Get-ThornswoodOnBoxScript -Run $run -ServerRoot $serverRoot -Tool $tool -Arguments $Arguments -Watch $watch -Order $order -Collection $Collection -Own $own -Limited:$Limited
    # The run's own script goes into its folder, so it goes with the folder.
    $farFile = Join-Path $local 'run.ps1'
    [IO.File]::WriteAllText($farFile, $farRun, (New-Object Text.UTF8Encoding($true)))
    Send-ThornswoodArtifactFile $artifact.Zip $target $ssh ($runFar + '/tools.zip')
    Send-ThornswoodArtifactFile $farFile $target $ssh ($runFar + '/run.ps1')
    Say ("running $tool on the box" + $(if ($Limited) { ' as its limited account' } else { '' }) + ", against the $Server server's plugins" + $(if ($Collection) { ' with the collection''s store over them, in the order this commit records' } else { '' })) 'Cyan'
    $eap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $lines = @(Invoke-ThornswoodRemote -Target $target -SshArgs $ssh -Bypass -Script ("& '" + $run + "\run.ps1'") | Where-Object { $_ -is [string] } | ForEach-Object { $_.Trim() }) } finally { $ErrorActionPreference = $eap }
    $changed = @()
    $exit = $null
    foreach ($l in $lines) {
        if ($l -cmatch '^CHANGED (.+)$') { $changed += $Matches[1].Trim(); continue }
        if ($l -cmatch '^EXIT (-?\d+)\s*$') { $exit = [int]$Matches[1]; continue }
        Write-Host $l
    }
    if ($null -eq $exit) {
        # The run stopped before the tool ended; its STOP line says why
        # (OnBox.ps1), and goes on in what this throws, so a content build's
        # status carries it (#6351).
        $why = @($lines | Where-Object { $_ -cmatch '^STOP\. ' }) | Select-Object -Last 1
        if ($why) { throw ('the run on the box stopped before the tool ended, so nothing was brought back: ' + $why.Substring(6)) }
        throw 'the box did not say how the tool ended, so nothing was brought back.'
    }
    $code = $exit

    if ($changed.Count) {
        $back = Join-Path $local 'back.zip'
        $eap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try { Invoke-ThornswoodNative { & scp @ssh ($target + ':' + $runFar + '/back.zip') $back } 2>&1 | Out-Null; $got = $LASTEXITCODE } finally { $ErrorActionPreference = $eap }
        if ($got -ne 0) { throw ('scp could not bring back what the tool wrote (' + $changed.Count + ' file(s)). This checkout was not changed.') }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($back)
        try {
            # Only what the box listed, and only what it watches (game/,
            # records/, docs/systems/ and the chain's other writes).
            foreach ($e in $zip.Entries) {
                $p = $e.FullName.Replace('\', '/')
                if ($changed -notcontains $p -or -not @($watch | Where-Object { $p -eq $_ -or $p.StartsWith($_ + '/') }).Count -or $p -match '(^|/)\.\.(/|$)') {
                    throw ("the box sent back $p, which it did not list as written under " + ($watch -join ', ') + '. This checkout was not changed.')
                }
            }
            Say ''
            Say ('the tool wrote ' + $changed.Count + ' file(s), now in this checkout:') 'Green'
            foreach ($e in $zip.Entries) {
                $dest = Join-Path $repo $e.FullName
                New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
                [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $dest, $true)
                Say ('  ' + $e.FullName)
            }
        } finally { $zip.Dispose() }
    } else {
        Say ''
        Say ('the tool wrote nothing under ' + ($watch -join ', ')) 'DarkGray'
    }
} finally {
    if ($box) {
        $shut = Close-ThornswoodOnBoxFolder $box
        if (-not $shut.Gone) {
            $then = $(if ($shut.Told) { 'The next run removes it once nothing holds it.' } else { 'Its keeper could not be told to end, so it still holds it (#3063).' })
            Write-Host ($box.Run + ' is still on the box (' + $(if ($shut.Said.Count) { $shut.Said -join ' ' } else { 'the keeper''s session ended without a word' }) + '). ' + $then) -ForegroundColor Yellow
        }
    }
    Remove-Item -LiteralPath $local -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output ('the tool exited ' + $code)
# Why, on a STOP line of its own, last, so whoever ran this can carry it on:
# Build-ContentOnBox.ps1 puts it in the content build's status (#6351).
if ($code -ne 0) {
    $why = Get-ThornswoodToolReason $lines
    if ($why) { Write-Output ('STOP. ' + $why) }
}
exit $code
