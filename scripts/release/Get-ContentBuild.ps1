<#
  Get-ContentBuild.ps1

  The merge release's side of the content build (#5191, stage 3). Nothing
  generated is committed (Patrick's B on #5191, 1 Nov 2026): the content
  plugin and every table read out of the load order are built on the box,
  where the whole load order is, and the box deploy agent puts each build on
  a draft Release named by its inputs, content-<server>-<key> (Patrick's B
  on q-5191-box-build-upload, 12 Nov 2026; docs/DEPLOY-AGENT.md, "The
  content build"). GitHub's runner has no game data, so it takes them from
  there.

      pwsh scripts/release/Get-ContentBuild.ps1 [-Ask [-Hotfix]]
      pwsh scripts/release/Get-ContentBuild.ps1 -Take

  FIND (the default). Works out the key of this checkout's commit
  (ContentPaths.ps1, the key Build-ContentOnBox.ps1 keeps the build by) and
  looks for its draft, whole: content.zip and content-build.json. Prints
  KEY <key>, then FOUND <tag> or MISSING. With -Ask, a missing build makes a
  Deployment to Content asking the agent for it; its status starts the
  merge release again (merge-release.yml, on deployment_status). Writes
  key= and found=yes|no to -Output (the step's GITHUB_OUTPUT), and asked= with
  the Deployment it made.

  With -Hotfix the commit is a hotfix's (hotfix.yml, #9810), which is on no
  branch: the Deployment says so, the box builds that commit and no other
  (Build-ContentOnBox.ps1, A HOTFIX), and its status starts no merge release;
  hotfix.yml waits on it itself. That build is on a draft of its own,
  content-hotfix-<server>-<key>, so no merge's release takes it. FIND and TAKE
  with -Hotfix read main's draft of the key first, since a fix that changes no
  content input has the live build's key, then the hotfix's.

  TAKE. Downloads the draft's two files, holds content-build.json to the key
  and the server, and every file in the zip to the sha256 it names (none
  more, none fewer, each at a repository path), then writes each over this
  checkout, so every part built after it carries the box's build. Prints
  TOOK <key> FROM <commit>. Stops, writing nothing, on any difference.

  NEWEST. The newest build a merge release on main took, from the artifact
  content-<server> it keeps (-Keep; merge-release.yml, "Keep what was
  taken"), whatever its key: what a harness or a developer's checkout reads
  now that the tables are not committed. Held and written the same way as
  TAKE, to the server but not to a key. Needs Actions read only, which every
  pull request's token has.

      pwsh scripts/release/Get-ContentBuild.ps1 -Newest

  It says whether that build is of this checkout's content inputs: SAME KEY,
  or OTHER KEY when the checkout changed one (a source, a builder, a script
  a builder loads), and writes same=yes|no, commit= (the commit the build
  was made of) and key= to -Output. Run-Gate.ps1's pick reads them (its
  -Content says why). Over OTHER KEY, scripts/release/Rebuild-RunnerTables.ps1
  then builds the tables that need no game from the checkout's own sources
  (#9629), as the gate's shares do after they lay the build. -Keep keeps the two files it took, which the pick
  hands to the gate's shares, so every share of one run lays the build its
  pick measured, even when a merge release keeps a newer one meanwhile, and
  no share holds a token. -BuildKey holds the build to that key, as the
  merge release's content checks lay the one it took.

  IN A WORKFLOW (#6359) the build comes down through GitHub's own download
  step, never this script's: .github/actions/lay-content runs -Newest -Find,
  which names the newest kept build and writes artifact= and run= to -Output,
  then actions/download-artifact takes it, and -Newest -ArtifactDir lays it.
  -Find asks GitHub nothing (#8283): -Builds is the repository variable
  CONTENT_<SERVER>_NEWEST, the 50 newest builds the merge releases kept,
  newest first, each with the commit it was built of (Set-NewestContent.ps1
  writes it), which a job receives with its own start. Until #8283 -Find
  listed the artifacts in the middle of the check, and one HTTP 502 on that
  list (26 Nov and 7 Dec 2026) stopped the check and the merge queue dropped
  its pull request. Only a merge release on main writes the variable, with
  the pin robot's token, so its builds need no WHOSE BUILD check, and the
  history check below is git's alone: the job checks out the whole history
  (fetch-depth: 0), and -Find stops in a shallow checkout rather than ask
  GitHub to compare.
  On 16 Nov 2026 the script's own single request to GitHub's artifact store
  (an Azure storage account many of GitHub's customers share) was answered
  503 "Egress is over the account limit" twice, while every job that took the
  build through download-artifact had it. So under GITHUB_ACTIONS the script
  refuses to download a build itself; its own download is for a developer's
  or a cloud session's checkout.

      pwsh scripts/release/Get-ContentBuild.ps1 -Newest -Find -Builds <the variable's value>

  -Keep <folder> keeps the two files TAKE took there, for the artifact.

  KEPT. On the box, the build Build-ContentOnBox.ps1 keeps for the key, with
  no GitHub: -Kept names where builds are kept (C:\Thornswood-ContentBuilds),
  and -Take lays <Kept>\<server>\<key>\files over this checkout, held to its
  build.json the same way. A box verb that sends a built file lays it so.

      pwsh scripts/release/Get-ContentBuild.ps1 -Take -Kept C:\Thornswood-ContentBuilds

  THE CUT DECISIONS (#6330). content-tables.json's "committed" names the few
  files the chain writes that are sources as well: the cut decisions, which
  Write-CutItems.js starts from and adds to when a plugin brings recipe rows
  neither file holds. Those rows are decided inside the box's build, where
  the whole load order is, so a build's copy can hold decisions git's does
  not. Every lay compares each of those files with this checkout's copy
  before it writes, and for each that differs prints DECIDED <path> with the
  rows the build holds that this checkout's copy lacks, the rows it lacks,
  and the rows whose mark changed, names them all in the run's summary and
  a warning, and writes decided=<paths> to -Output. Committing the build's
  copy puts those decisions in git, where a person can read and change them.
  With -Newest from a build of other content inputs, differing decision files
  stay as they are in the checkout and their paths stay out of the laid
  record (#9974): that build may be older than the checkout's decisions. A
  build of the checkout's own inputs started from these very decisions,
  whichever commit it was made of, so its copies are laid with its tables
  (#10503). A merge release's content checks lay such a build: the one it
  takes, made of an earlier merge with the same key. The build's own copy of
  each file left as it is goes under temp\content-decided, which every lay
  clears first: the build's tables were made from it, and a check that holds
  one to its sources reads it there (Build-MerchantRoleTables.py --check).

  THE LAID RECORD. Every lay (TAKE, KEPT, NEWEST) writes temp\content-laid.json
  in this checkout: the build's server, key and commit, and each file it wrote
  with its sha256 (ContentPaths.ps1, THE LAID BUILD). A deploy sends a built
  file only from a laid build of its own commit's key that still holds
  (New-ThornswoodArtifact -Content).

  WHOSE BUILD (#6420). An artifact's own record names only its run's id and
  branch, and anybody's run on a branch called main has one: a fork's
  pull request whose branch is named main, or another workflow that
  uploads an artifact of that name. So -Newest asks GitHub for each
  candidate's run, newest first, and takes the first that is
  merge-release.yml of this repository, on main, from a push or a Content
  Deployment's status, the runs that keep it; each one passed over is said
  with why. Tested-Tree.js and Gate-Map.ps1 hold the runs they pick the same
  way.

  IN THIS CHECKOUT'S HISTORY (#7799). A build is laid over a checkout to
  be read with it, and the merchant role check (Check-MerchantRoleCandidate.py)
  reads the sources the build was made from against the checkout's own, so
  the build's commit has to be in the checkout's history. A pull request's
  re-run keeps the merge commit of its first attempt, and a branch can be
  cut before main's newest build, so the newest build can be of a later main:
  on 30 Nov the re-runs of #7627, #7629 and #7635 laid the build of 1ab6342,
  which none of their merge commits held, and each failed Tree checks with
  a traceback. So -Newest also passes over a build whose run's commit is not
  -Commit or behind it, saying so, and takes the newest one that is. git
  answers in a full checkout; a shallow one (the gate's pick) asks GitHub to
  compare the two commits. With none, it stops and says to merge main in.

  A MERGE THE QUEUE HOLDS (#6879, Patrick's A). -Queued <commit> names the
  merge a merge group is testing, which is also -Commit. Its build is the
  draft of its key, main's (content-<server>-<key>: the same inputs make the
  same build) or one built for the queue (content-queue-<server>-<key>),
  and -Ask asks the agent for the queue's, the Deployment's payload naming
  the merge as "queued": the gate builds it as the box's limited account
  (Build-ContentOnBox.ps1 -Queued). The merge release never reads the
  queue's draft (merge-release.yml passes over a queued Deployment's
  status): it asks for main's, and the box answers with the queue's finished
  build when the key is the same (#7624, Build-ContentOnBox.ps1). -Ask writes
  asked=<the Deployment's id> to -Output for Wait-Deployment.ps1.
  .github/workflows/queue-content.yml runs these with main's scripts, holds
  what it took as the artifact content-queue-<server>-<commit>, and the
  merge group's pick names it with -Newest -Find -Queued <commit>: kept by
  queue-content.yml of this repository on main, from the queue run's
  request, waiting for it up to -Minutes. -Newest -ArtifactDir lays it like
  any build, held with -Queued to the checkout's own key before anything is
  laid, and stops with the words of the refused.txt that artifact holds
  instead when the box built nothing: a merge group with no build of its own
  inputs fails, as a red check does. .github/actions/lay-content does both
  with its input queued.

  queue-content.yml and the box make the merge's key with main's scripts,
  never with the merge's, and -Take -Queued -Keep keeps key-by.txt beside
  the two files, the commit of those scripts. A merge that changes how the
  key is made (ContentPaths.ps1) makes another key of itself with its own
  scripts, so the pick makes it again with that commit's scripts, and lays
  the build when they make its key and count every input the merge's own
  count, or when the build was made of the merge itself (#11023: the merge
  that named scripts/dev and records by what the chain reads was refused
  in the queue as a build "for dev <main's key>, not dev <its own>").

  A merge that changes no content input has its base's key, so its build is
  its base's, up already or on its way: the ask for it is answered with the
  build the box keeps for that key (REUSED), not a second one. So the pick
  waits for every merge the newest build is not of, not only for those that
  change an input (#9629): over an older build it would leave out each
  content check that reads an input changed since that build.

  A build of the checkout's own key can be of a commit the checkout does not
  hold: the queue makes its groups again when one ahead leaves it, and the
  first group's build then serves the second. Its inputs are the checkout's
  to the byte, so the laid record and commit= name the checkout's commit
  instead, which every reader of it can ask git about.

      pwsh scripts/release/Get-ContentBuild.ps1 -Newest -Find -Queued <commit> -Minutes 50
      pwsh scripts/release/Get-ContentBuild.ps1 -Newest -ArtifactDir <folder> -Queued <commit>

  A test hands -ArtifactsFile (the list of artifacts) and -RunsFile (the
  runs GitHub would answer for them, each with its head_sha; a shallow
  checkout's comparison asks gh, which a test stands in for), and with
  -Find they name what a checkout's -Newest would take from that list, or
  -ArtifactDir (the two files) for
  -Newest, -ReleasesFile (the list of Releases) and -AssetDir (the two
  files) for GitHub, and -DeploymentFile, where -Ask writes what it would
  send.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [ValidateSet('dev', 'main')][string]$Server = 'dev',
    [switch]$Take,
    [switch]$Ask,
    [switch]$Hotfix,
    [switch]$Newest,
    [switch]$Find,
    [string]$Keep = '',
    [string]$Repo = '',
    [string]$Commit = 'HEAD',
    [string]$GitHubRepo = $env:GITHUB_REPOSITORY,
    [string]$Output = $env:GITHUB_OUTPUT,
    [string]$ReleasesFile = '',
    [string]$AssetDir = '',
    [string]$DeploymentFile = '',
    [string]$ArtifactsFile = '',
    [string]$RunsFile = '',
    [string]$ArtifactDir = '',
    [string]$BuildKey = '',
    [string]$Kept = '',
    [string]$Queued = '',
    [int]$Minutes = 0,
    [string]$Builds = ''
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here 'MergeRelease.ps1')
. (Join-Path $Here '..\mods\ContentPaths.ps1')
if (-not $Repo) { $Repo = (Resolve-Path -LiteralPath (Join-Path $Here '..\..')).ProviderPath }
if (-not $GitHubRepo) { $GitHubRepo = 'ThornswoodRP/Thornswood' }

function Stop-Take([string]$Why) { Write-Host ('::error::' + $Why); Write-Host ('STOP. ' + $Why); exit 1 }
if ($Queued -and $Queued -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "-Queued names the queued merge's commit, 40 hex, not '$Queued'" }
function Say-Output([string]$Line) { if ($Output) { Add-Content -LiteralPath $Output -Value $Line } }
function Get-Sha256Bytes([byte[]]$B) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($B)).ToLowerInvariant() }

# THE CUT DECISIONS (#6330): the rows of a decision file, by id. A list of
# ids (cut-kept.json) is a row per id; a list of items (cut-items.json) is a
# row per item's id, marked by its disposition. $null when the bytes are not
# such a file, so only "differs" can be said of them.
function Get-DecidedRows([byte[]]$Bytes) {
    if ($null -eq $Bytes) { return @{} }
    try { $doc = [Text.Encoding]::UTF8.GetString($Bytes) | ConvertFrom-Json -AsHashtable -NoEnumerate } catch { return $null }
    if (-not ($doc -is [Collections.IDictionary])) { return $null }
    $rows = @{}
    if ($doc['ids'] -is [Collections.IList]) {
        foreach ($i in $doc['ids']) { $rows[[string]$i] = 'kept' }
        return $rows
    }
    if ($doc['items'] -is [Collections.IList]) {
        foreach ($i in $doc['items']) { if ($i -is [Collections.IDictionary] -and $i['id']) { $rows[[string]$i['id']] = [string]$i['disposition'] } }
        return $rows
    }
    return $null
}

# Says which of the committed sources a build writes differ from this
# checkout's copy, with the rows, before the lay writes over them. Returns
# the paths that differ.
function Show-DecidedSources([Collections.IDictionary]$Got, [string]$From, [string]$Commit, [switch]$KeepSources) {
    $tables = Join-Path $Repo 'scripts/mods/content-tables.json'
    if (-not (Test-Path -LiteralPath $tables)) { return @() }
    $doc = [IO.File]::ReadAllText($tables) | ConvertFrom-Json -AsHashtable
    if (-not $doc['committed']) { return @() }
    $differ = New-Object 'Collections.Generic.List[string]'
    $summary = New-Object 'Collections.Generic.List[string]'
    foreach ($n in @($doc['committed'].Keys | Sort-Object)) {
        if (-not $Got.Contains($n)) { continue }
        $at = Join-Path $Repo $n
        $mine = if (Test-Path -LiteralPath $at) { [IO.File]::ReadAllBytes($at) } else { $null }
        if ($null -ne $mine -and (Get-Sha256Bytes $mine) -ceq (Get-Sha256Bytes $Got[$n])) { continue }
        $differ.Add($n)
        $theirs = Get-DecidedRows $Got[$n]
        $ours = Get-DecidedRows $mine
        if ($null -eq $theirs -or $null -eq $ours) {
            Write-Host "DECIDED ${n}: the build's copy differs from this checkout's"
            $summary.Add("- ``$n``: the build's copy differs from this checkout's.")
            continue
        }
        $more = @($theirs.Keys | Where-Object { -not $ours.ContainsKey($_) } | Sort-Object)
        $less = @($ours.Keys | Where-Object { -not $theirs.ContainsKey($_) } | Sort-Object)
        $moved = @($theirs.Keys | Where-Object { $ours.ContainsKey($_) -and $ours[$_] -cne $theirs[$_] } | Sort-Object)
        $few = { param($L) (@($L | Select-Object -First 5) -join ', ') + $(if ($L.Count -gt 5) { ', ...' } else { '' }) }
        $line = "DECIDED ${n}: the build holds $($more.Count) row(s) this checkout's copy lacks"
        if ($more.Count) { $line += ' (' + (& $few $more) + ')' }
        $line += ", lacks $($less.Count)"
        if ($less.Count) { $line += ' (' + (& $few $less) + ')' }
        $line += ", and marks $($moved.Count) another way"
        if ($moved.Count) { $line += ' (' + (& $few @($moved | ForEach-Object { "$_ $($ours[$_]) to $($theirs[$_])" })) + ')' }
        Write-Host $line
        $summary.Add("- ``$n``: $($more.Count) row(s) the build holds and this checkout's copy lacks, $($less.Count) it lacks, $($moved.Count) marked another way.")
        if ($more.Count) { $summary.Add('  - holds: ' + ($more -join ', ')) }
        if ($less.Count) { $summary.Add('  - lacks: ' + ($less -join ', ')) }
        if ($moved.Count) { $summary.Add('  - marked: ' + (@($moved | ForEach-Object { "$_ $($ours[$_]) to $($theirs[$_])" }) -join ', ')) }
    }
    if ($differ.Count) {
        $why = "the build of $Commit decided cut rows git does not hold yet, in " + ($differ -join ', ') + ': commit the build''s copies so they are in git (#6330)'
        $intro = "The build from $From decided cut rows that git does not hold yet (#6330). Commit the build's copies of these files:"
        if ($KeepSources) {
            $why = "the build of $Commit differs in " + ($differ -join ', ') + ". Kept the checkout's decisions. Review the differences before carrying any new rows over (#9974)."
            $intro = "The build from $From differs. Kept the checkout's decisions. Review these rows before carrying any over:"
        }
        Write-Host ('::warning title=Cut decisions to commit::' + $why)
        Write-Host ('DECIDED: ' + $why)
        if ($env:GITHUB_STEP_SUMMARY) {
            Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value (@($intro) + $summary.ToArray())
        }
    }
    Say-Output ('decided=' + ($differ -join ','))
    return , $differ.ToArray()
}

# Holds content-build.json (to the server, and to the key when one is given)
# and every file in content.zip to the sha256 it names, none more and none
# fewer, each at a repository path; then writes each over this checkout.
# Writes nothing unless everything held. -Keep keeps the two files it took.
# -Mine and -Head are the checkout's own key and commit: a build of that key
# whose commit the checkout does not hold is laid as the checkout's (A MERGE
# THE QUEUE HOLDS, above).
function Use-ContentFiles([string]$Work, [string]$Key, [string]$From, [string[]]$Only = $null, [string]$FilesDir = '', [string]$Mine = '', [string]$Head = '') {
    if ($Keep -and $FilesDir) { Stop-Take '-Keep keeps a draft''s two files; a build kept on the box is kept there already' }
    $recName = if ($FilesDir) { 'build.json' } else { 'content-build.json' }
    try { $rec = [IO.File]::ReadAllText((Join-Path $Work $recName)) | ConvertFrom-Json -AsHashtable } catch { Stop-Take "$recName in $From does not read: $($_.Exception.Message)" }
    if ([string]$rec.server -cne $Server) { Stop-Take "content-build.json in $From is for the $($rec.server) server, not $Server" }
    if ($Key -and [string]$rec.key -cne $Key) { Stop-Take "content-build.json in $From is for $($rec.server) $($rec.key), not $Server $Key" }
    if ([string]$rec.key -cnotmatch '^[0-9a-f]{64}$') { Stop-Take "content-build.json in $From names no key" }
    if ([string]$rec.commit -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "content-build.json in $From names no commit" }
    $want = $rec.files
    if (-not ($want -is [Collections.IDictionary]) -or -not $want.Count) { Stop-Take "content-build.json in $From names no files" }

    $got = [ordered]@{}
    if ($FilesDir) {
        # A build kept on the box: files\ at repository paths, build.json beside.
        $root = (Resolve-Path -LiteralPath $FilesDir).ProviderPath.TrimEnd('\', '/')
        foreach ($f in @(Get-ChildItem -LiteralPath $root -Recurse -File -Force)) {
            $n = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
            if (-not $want.Contains($n)) { Stop-Take "the build in $From holds $n, which build.json does not name" }
            $b = [IO.File]::ReadAllBytes($f.FullName)
            if ((Get-Sha256Bytes $b) -cne [string]$want[$n]) { Stop-Take "$n in $From is not the sha256 build.json names" }
            $got[$n] = $b
        }
        $lack = @($want.Keys | Where-Object { -not $got.Contains($_) })
        if ($lack.Count) { Stop-Take ("the build in $From lacks " + ($lack -join ', ')) }
    } else {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $z = [IO.Compression.ZipFile]::OpenRead((Join-Path $Work 'content.zip'))
        try {
            foreach ($e in $z.Entries) {
                $n = $e.FullName
                if ($n.EndsWith('/')) { continue }
                if ($n.StartsWith('/') -or $n.Contains('\') -or $n.Contains(':') -or @($n.Split('/') | Where-Object { $_ -in @('', '.', '..') }).Count) { Stop-Take "content.zip in $From holds $n, which is not a repository path" }
                if (-not $want.Contains($n)) { Stop-Take "content.zip in $From holds $n, which content-build.json does not name" }
                $s = $e.Open(); $m = New-Object IO.MemoryStream
                try { $s.CopyTo($m) } finally { $s.Dispose() }
                $b = $m.ToArray()
                if ((Get-Sha256Bytes $b) -cne [string]$want[$n]) { Stop-Take "$n in content.zip in $From is not the sha256 content-build.json names" }
                $got[$n] = $b
            }
        } finally { $z.Dispose() }
        $lack = @($want.Keys | Where-Object { -not $got.Contains($_) })
        if ($lack.Count) { Stop-Take ("content.zip in $From lacks " + ($lack -join ', ')) }
    }

    # Held whole, then written: nothing is written unless everything held.
    # With -Only (-Newest), only what this checkout's chain says a build
    # writes: an older build can carry a file a later change took out of the
    # chain (#6195: builds before 6d2cf9d carry gamemode code), and laying it
    # would put that file back as it was.
    if ($null -ne $Only) {
        $left = @($got.Keys | Where-Object { $n = $_; -not @($Only | Where-Object { $n -ceq $_ -or $n.StartsWith($_ + '/') }).Count })
        foreach ($n in $left) { $got.Remove($n) }
        if ($left.Count) { Write-Host ("left $($left.Count) file(s) of the build that this checkout's chain does not write: " + (@($left | Select-Object -First 5) -join ', ') + $(if ($left.Count -gt 5) { ', ...' } else { '' })) }
    }
    # A build of other inputs supplies generated tables. Its cut decisions may
    # predate the checkout's. Compare before excluding changed sources from
    # both the write and its receipt. A build of this checkout's own key ($mine)
    # still supplies the rows it decided, whichever commit it was made of.
    $keepSources = $Newest -and [string]$rec.key -cne $mine
    $decided = Show-DecidedSources $got $From ([string]$rec.commit) -KeepSources:$keepSources
    # The build's own copy of each goes beside the laid record, for a check that
    # holds a table to the sources it was made from (Build-MerchantRoleTables.py).
    $own = Join-Path $Repo 'temp/content-decided'
    if (Test-Path -LiteralPath $own) { Remove-Item -LiteralPath $own -Recurse -Force }
    if ($keepSources) {
        foreach ($n in $decided) {
            $to = Join-Path $own $n
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
            [IO.File]::WriteAllBytes($to, $got[$n])
            $got.Remove($n)
        }
    }
    foreach ($n in $got.Keys) {
        $to = Join-Path $Repo $n
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
        [IO.File]::WriteAllBytes($to, $got[$n])
    }
    # What was laid, for a reader outside the chain (ContentPaths.ps1, THE
    # LAID BUILD): a deploy sends these only while each is still its sha256.
    $laid = [ordered]@{}
    foreach ($n in $got.Keys) { $laid[$n] = [string]$want[$n] }
    $of = [string]$rec.commit
    if ($Mine -and [string]$rec.key -ceq $Mine -and $of -cne $Head) {
        $null = & git -C $Repo cat-file -e ($of + '^{commit}') 2>$null
        $held = $LASTEXITCODE -eq 0
        if ($held) { $null = & git -C $Repo merge-base --is-ancestor $of $Head 2>$null; $held = $LASTEXITCODE -eq 0 }
        if (-not $held) {
            Write-Host "the build was made of $of, which this checkout does not hold, from the same content inputs as its own commit $Head, so it is laid as $Head's"
            $rec.commit = $Head
        }
    }
    Save-ThornswoodLaidBuild -Repo $Repo -Server $Server -Key ([string]$rec.key) -Commit ([string]$rec.commit) -From $From -Files $laid
    if ($Keep) {
        New-Item -ItemType Directory -Force -Path $Keep | Out-Null
        foreach ($n in 'content.zip', 'content-build.json') { Copy-Item -LiteralPath (Join-Path $Work $n) -Destination (Join-Path $Keep $n) -Force }
        # A queued merge's build is held to the key these scripts made, main's
        # (queue-content.yml runs main's, and so does the box), so the merge
        # group's pick makes the key again with the same ones (#11023).
        if ($Take -and $Queued) {
            $by = (& git -C (Join-Path $Here '..\..') rev-parse --verify 'HEAD^{commit}' 2>$null) -join ''
            if ($LASTEXITCODE -ne 0 -or $by -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "the commit of the scripts that made the key $($rec.key) could not be read, so the merge group could not make it again" }
            [IO.File]::WriteAllText((Join-Path $Keep 'key-by.txt'), $by + "`n")
        }
    }
    Write-Host "TOOK $($rec.key) FROM $($rec.commit): $($got.Count) files over this checkout"
    if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "The content plugin and tables are the box's build $(([string]$rec.key).Substring(0, 12)) of $($rec.commit) ($($got.Count) files), from $From." }
    return $rec
}

# ---- the newest build main took, for a harness or a developer's checkout ----
# The newest content-<server> build merge-release.yml kept on main, from the
# list of artifacts: the merge release keeps it 90 days; newest first, held
# to its run (WHOSE BUILD, above).
$script:MergeReleaseWorkflow = '.github/workflows/merge-release.yml'

# Null when the run is one that keeps the build, or why it is not.
function Get-ContentRunRefusal($Run) {
    if ($null -eq $Run) { return 'GitHub has no such run' }
    if ([string]$Run.path -notmatch ('^' + [regex]::Escape($script:MergeReleaseWorkflow) + '(@|$)')) { return "it is $($Run.path), not $($script:MergeReleaseWorkflow)" }
    if (@('push', 'deployment_status') -notcontains [string]$Run.event) { return "it ran on $($Run.event), not a push or a Content Deployment's status" }
    if ([string]$Run.head_branch -cne 'main') { return "it ran on $($Run.head_branch), not main" }
    if ([string]$Run.repository.full_name -cne $GitHubRepo -or [string]$Run.head_repository.full_name -cne $GitHubRepo) {
        return "it is a run of $($Run.head_repository.full_name) in $($Run.repository.full_name), not of $GitHubRepo"
    }
    return $null
}

function Get-ContentRun([string]$Id) {
    if ($RunsFile) { return @(([IO.File]::ReadAllText($RunsFile) | ConvertFrom-Json) | Where-Object { [string]$_.id -eq $Id })[0] }
    $json = (gh api "repos/$GitHubRepo/actions/runs/$Id") -join "`n"
    if ($LASTEXITCODE -ne 0) { Stop-Take "GitHub did not give run $Id" }
    return ($json | ConvertFrom-Json)
}

# Null when commit -Sha is -Head or behind it, or why it is not (IN THIS
# CHECKOUT'S HISTORY, above). git says so where it holds both and the whole
# history between them; a shallow checkout asks GitHub.
function Get-HistoryRefusal([string]$Sha, [string]$Head, [switch]$GitOnly) {
    if ($Sha -cnotmatch '^[0-9a-f]{40}$') { return 'GitHub names no commit for its run' }
    if ($Sha -ceq $Head) { return $null }
    $short = $Sha.Substring(0, 10) + ' is not in the history of this checkout''s ' + $Head.Substring(0, 10)
    $null = & git -C $Repo merge-base --is-ancestor $Sha $Head 2>$null
    $code = $LASTEXITCODE
    if ($code -eq 0) { return $null }
    # A whole history holds every ancestor of -Head, so a commit git does not
    # know (exit 128) is not one of them either.
    if ($GitOnly) { return "its commit $short" }
    $shallow = ((& git -C $Repo rev-parse --is-shallow-repository 2>$null) -join '') -ceq 'true'
    if ($code -eq 1 -and -not $shallow) { return "its commit $short" }
    # ${Head} in braces: PowerShell reads $Head? as a variable named Head?.
    $status = (gh api "repos/$GitHubRepo/compare/$Sha...${Head}?per_page=1" --jq '.status' 2>$null) -join ''
    if ($LASTEXITCODE -ne 0) { Stop-Take "GitHub did not compare commit $Sha with this checkout's $Head" }
    if (@('ahead', 'identical') -ccontains $status) { return $null }
    return "its commit $short (GitHub compares them: $status)"
}

function Get-NewestContentArtifact {
    $head = (& git -C $Repo rev-parse --verify ($Commit + '^{commit}') 2>$null) -join ''
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "there is no commit $Commit in $Repo" }
    $json = if ($ArtifactsFile) { [IO.File]::ReadAllText($ArtifactsFile) } else { (gh api "repos/$GitHubRepo/actions/artifacts?name=content-$Server&per_page=50") -join "`n" }
    if (-not $ArtifactsFile -and $LASTEXITCODE -ne 0) { Stop-Take "GitHub did not list the artifacts named content-$Server" }
    $list = @(($json | ConvertFrom-Json).artifacts | Where-Object { -not $_.expired -and [string]$_.workflow_run.head_branch -ceq 'main' } | Sort-Object { [DateTimeOffset]$_.created_at } -Descending)
    if (-not $list.Count) { Stop-Take "no merge release on main has kept a content-$Server build yet (merge-release.yml, Keep what was taken)" }
    $later = 0
    foreach ($a in $list) {
        $run = Get-ContentRun ([string]$a.workflow_run.id)
        $why = Get-ContentRunRefusal $run
        if (-not $why) {
            $why = Get-HistoryRefusal ([string]$run.head_sha) $head
            if ($why -and [string]$run.head_sha -cmatch '^[0-9a-f]{40}$') { $later++ }
        }
        if (-not $why) { return $a }
        Write-Host "Passed over artifact $($a.id) of run $($a.workflow_run.id): $why."
    }
    if ($later) { Stop-Take "every content-$Server build a merge release kept is of a commit this checkout's $($head.Substring(0, 10)) does not hold ($later passed over for that), so none can be read with it: merge main into the branch, or push again, and its build runs on a commit that holds one" }
    Stop-Take "no content-$Server build on main was kept by $($script:MergeReleaseWorkflow) of $GitHubRepo from a push or a Content Deployment's status (merge-release.yml, Keep what was taken)"
}

# The newest of the builds -Builds names whose commit this checkout's
# history holds (IN A WORKFLOW and IN THIS CHECKOUT'S HISTORY, above), with
# git alone: no list, no run, no comparison is asked of GitHub.
function Get-NamedContentArtifact {
    $var = 'CONTENT_' + $Server.ToUpperInvariant() + '_NEWEST'
    $head = (& git -C $Repo rev-parse --verify ($Commit + '^{commit}') 2>$null) -join ''
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "there is no commit $Commit in $Repo" }
    if (-not $Builds.Trim()) { Stop-Take "-Builds is empty: the repository variable $var names no build yet, so no merge release on main has named the build it kept (merge-release.yml, name-content)" }
    $list = $null
    try { $list = ConvertFrom-Json -InputObject $Builds -AsHashtable -NoEnumerate } catch { $list = $null }
    if ($list -isnot [Collections.IList] -or -not $list.Count) { Stop-Take "-Builds is not a list of builds, so $var is not what Set-NewestContent.ps1 writes: $Builds" }
    if (((& git -C $Repo rev-parse --is-shallow-repository 2>$null) -join '') -ceq 'true') {
        Stop-Take "this checkout is shallow, so git cannot say which build's commit it holds: check out the whole history (actions/checkout with fetch-depth: 0) before .github/actions/lay-content"
    }
    $later = 0
    foreach ($e in $list) {
        if (-not ($e -is [Collections.IDictionary] -and [string]$e.artifact -cmatch '^[1-9][0-9]{0,18}$' -and [string]$e.run -cmatch '^[1-9][0-9]{0,18}$' -and [string]$e.commit -cmatch '^[0-9a-f]{40}$')) {
            Stop-Take ("$var holds an entry that is not an artifact, a run and a commit, which Set-NewestContent.ps1 never writes: " + (ConvertTo-Json -InputObject $e -Compress -Depth 3))
        }
        $why = Get-HistoryRefusal ([string]$e.commit) $head -GitOnly
        if (-not $why) { return @{ id = [string]$e.artifact; workflow_run = @{ id = [string]$e.run } } }
        $later++
        Write-Host "Passed over artifact $($e.artifact) of run $($e.run): $why."
    }
    Stop-Take "every content-$Server build $var names is of a commit this checkout's $($head.Substring(0, 10)) does not hold ($later passed over for that), so none can be read with it: merge main into the branch, or push again, and its build runs on a commit that holds one"
}

# ---- the box's build of a merge the queue holds (#6879) ----------------------
$script:QueueContentWorkflow = '.github/workflows/queue-content.yml'

# Null when the run is queue-content.yml's of this repository on main, started
# by the queue run's request, or why it is not.
function Get-QueueRunRefusal($Run) {
    if ($null -eq $Run) { return 'GitHub has no such run' }
    if ([string]$Run.path -notmatch ('^' + [regex]::Escape($script:QueueContentWorkflow) + '(@|$)')) { return "it is $($Run.path), not $($script:QueueContentWorkflow)" }
    if ([string]$Run.event -cne 'workflow_run') { return "it ran on $($Run.event), not the queue run's request" }
    if ([string]$Run.head_branch -cne 'main') { return "it ran on $($Run.head_branch), not main" }
    if ([string]$Run.repository.full_name -cne $GitHubRepo -or [string]$Run.head_repository.full_name -cne $GitHubRepo) {
        return "it is a run of $($Run.head_repository.full_name) in $($Run.repository.full_name), not of $GitHubRepo"
    }
    return $null
}

# The artifact content-queue-<server>-<commit> queue-content.yml kept for the
# merge, the newest; $null while there is none. Each passed over is said.
function Find-QueuedContentArtifact {
    $name = "content-queue-$Server-$Queued"
    $json = if ($ArtifactsFile) { [IO.File]::ReadAllText($ArtifactsFile) } else { (gh api "repos/$GitHubRepo/actions/artifacts?name=$name&per_page=20") -join "`n" }
    if (-not $ArtifactsFile -and $LASTEXITCODE -ne 0) { Stop-Take "GitHub did not list the artifacts named $name" }
    $list = @(($json | ConvertFrom-Json).artifacts | Where-Object { -not $_.expired -and [string]$_.name -ceq $name } | Sort-Object { [DateTimeOffset]$_.created_at } -Descending)
    foreach ($a in $list) {
        $why = Get-QueueRunRefusal (Get-ContentRun ([string]$a.workflow_run.id))
        if (-not $why) { return $a }
        Write-Host "Passed over artifact $($a.id) of run $($a.workflow_run.id): $why."
    }
    return $null
}

# The key a queued merge's build is held to, when the scripts that made it
# make another key of this checkout than its own do (#11023). queue-content.yml
# and the box make the key with main's scripts, never with the merge's, and
# key-by.txt in the artifact names that commit of main. A merge that changes
# how the key is made (ContentPaths.ps1) has two keys, and the build is of
# the merge's inputs when the scripts of that commit, run over this
# checkout, make the build's key and count every input this checkout's own
# scripts count, or when the build was made of this very commit. $null when
# this checkout's own key is the build's, or there is no key-by.txt.
function Get-QueuedKeyBy([string]$Dir) {
    $byFile = Join-Path $Dir 'key-by.txt'
    $recFile = Join-Path $Dir 'content-build.json'
    if (-not (Test-Path -LiteralPath $byFile -PathType Leaf) -or -not (Test-Path -LiteralPath $recFile -PathType Leaf)) { return $null }
    try { $rec = [IO.File]::ReadAllText($recFile) | ConvertFrom-Json -AsHashtable } catch { return $null }
    if ([string]$rec.key -ceq $mine) { return $null }
    $by = ([IO.File]::ReadAllText($byFile)).Trim()
    if ($by -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "key-by.txt in the folder $Dir names no commit" }
    $null = & git -C $Repo cat-file -e ($by + '^{commit}') 2>$null
    if ($LASTEXITCODE -ne 0) { Stop-Take "the build's key $($rec.key) was made by the scripts of $by, which this checkout does not hold, so it cannot be made again here" }
    $scratch = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('content-key-by-' + [Guid]::NewGuid().ToString('n'))
    New-Item -ItemType Directory -Path $scratch | Out-Null
    try {
        $zip = Join-Path $scratch 'scripts.zip'
        $null = & git -C $Repo archive --format=zip -o $zip $by scripts 2>$null
        if ($LASTEXITCODE -ne 0) { Stop-Take "the scripts of $by could not be read out of this checkout" }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $scratch 'at'))
        $lib = Join-Path $scratch 'at/scripts/mods/ContentPaths.ps1'
        $said = Join-Path $scratch 'key.json'
        # Its own pwsh, so main's functions do not take the place of these.
        $run = Join-Path $scratch 'make-key.ps1'
        [IO.File]::WriteAllText($run, 'param($Lib, $Repo, $Commit, $Server, $Said)' + "`n" + '$ErrorActionPreference = ''Stop''; . $Lib; $c = Get-ThornswoodContentPaths -Repo $Repo -Tool ''scripts/mods/Add-ContentRecords.py''; $k = Get-ThornswoodContentKey -Repo $Repo -Commit $Commit -Server $Server -Paths $c.Paths; [IO.File]::WriteAllText($Said, (@{ key = $k.Key; paths = @($c.Paths) } | ConvertTo-Json -Compress))' + "`n")
        $out = @(& pwsh -NoProfile -NonInteractive -File $run -Lib $lib -Repo $Repo -Commit $sha -Server $Server -Said $said 2>&1 | ForEach-Object { "$_" })
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $said -PathType Leaf)) { Stop-Take ("the scripts of $by did not make a key of this checkout: " + ($out -join ' ')) }
        $made = [IO.File]::ReadAllText($said) | ConvertFrom-Json
    } finally { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue }
    if ([string]$made.key -cne [string]$rec.key) { return $null }
    $theirs = @($made.paths)
    $left = @($chain.Paths | Where-Object { $p = $_; -not ($theirs | Where-Object { $p -ceq $_ -or $p.StartsWith($_.TrimEnd('/') + '/') }) })
    if ($left.Count -and [string]$rec.commit -cne $sha) {
        Stop-Take ("the build of $($rec.commit) has the key main's scripts ($by) make of this merge, but this merge's own scripts count inputs those do not: " + ($left -join ', ') + ". So it is not held to them, and only a build of this merge itself is")
    }
    Write-Host ("KEY BY $by`: this merge changes how the key is made, so its build is held to the key main's scripts make of it, $($made.key)" + $(if ($left.Count) { ", and it is a build of this merge itself" } else { ", which counts every input this merge's own scripts count" }))
    return [string]$made.key
}

if ($Find -and $Queued) {
    if (-not $Newest -or $Take -or $Ask -or $Kept -or $ArtifactDir -or $Keep -or $BuildKey) { Stop-Take '-Find goes with -Newest alone: it names the newest kept build for actions/download-artifact and lays nothing' }
    # Waiting for the box: queue-content.yml keeps the artifact once the
    # build is taken, or once it is refused, so it always comes, and
    # -Minutes is how long a build may take (Build-Content's own limit).
    $until = (Get-Date).AddMinutes($Minutes)
    while ($true) {
        $a = Find-QueuedContentArtifact
        if ($a) { break }
        if ((Get-Date) -ge $until) { Stop-Take "no content-queue-$Server-$Queued after $Minutes minute(s): $($script:QueueContentWorkflow) kept no build of this merge, so its content checks cannot run, and the merge group fails" }
        Start-Sleep -Seconds 30
    }
    Write-Host "QUEUED artifact $($a.id) of run $($a.workflow_run.id)"
    Say-Output "artifact=$($a.id)"
    Say-Output "run=$($a.workflow_run.id)"
    exit 0
}

if ($Find) {
    if (-not $Newest -or $Take -or $Ask -or $Kept -or $ArtifactDir -or $Keep -or $BuildKey) { Stop-Take '-Find goes with -Newest alone: it names the newest kept build for actions/download-artifact and lays nothing' }
    if ($Builds -and $ArtifactsFile) { Stop-Take '-Find takes -Builds, or for a test -ArtifactsFile, not both' }
    $a = if ($ArtifactsFile) { Get-NewestContentArtifact } else { Get-NamedContentArtifact }
    Write-Host "NEWEST artifact $($a.id) of run $($a.workflow_run.id)"
    Say-Output "artifact=$($a.id)"
    Say-Output "run=$($a.workflow_run.id)"
    exit 0
}

if ($Newest) {
    if ($Take -or $Ask -or $Kept) { Stop-Take '-Newest takes the newest build main released, whatever its key, so it goes without -Take, -Ask and -Kept' }
    # This checkout's key, from git, before anything is written over it.
    $sha = (& git -C $Repo rev-parse --verify ($Commit + '^{commit}') 2>$null) -join ''
    if ($LASTEXITCODE -ne 0 -or $sha -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "there is no commit $Commit in $Repo" }
    $chain = Get-ThornswoodContentPaths -Repo $Repo -Tool 'scripts/mods/Add-ContentRecords.py'
    try { $mine = (Get-ThornswoodContentKey -Repo $Repo -Commit $sha -Server $Server -Paths $chain.Paths).Key } catch { Stop-Take $_.Exception.Message }
    # A queued merge's build (#6879) is of the merge itself: its key is this
    # checkout's own, held before anything is laid.
    if ($Queued) {
        if (-not $ArtifactDir -or $BuildKey) { Stop-Take '-Newest -Queued lays the queued merge''s build from -ArtifactDir, held to this checkout''s own key, so it goes without -BuildKey' }
        if ($sha -cne $Queued) { Stop-Take "-Queued $Queued is the queued merge, and this checkout is ${sha}: the build is of the merge itself" }
        $BuildKey = $mine
        $byMain = Get-QueuedKeyBy $ArtifactDir
        if ($byMain) { $mine = $byMain; $BuildKey = $byMain }
    }
    # What a build of this checkout writes (Build-ContentOnBox.ps1): the
    # plugin, the catalogue built in the order before the chain, and every
    # path the chain writes.
    $writes = Get-ThornswoodBuiltPaths -Repo $Repo
    $work = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('content-newest-' + [Guid]::NewGuid().ToString('n'))
    New-Item -ItemType Directory -Path $work | Out-Null
    try {
        $refused = $(if ($ArtifactDir) { Join-Path $ArtifactDir 'refused.txt' } else { '' })
        if ($refused -and (Test-Path -LiteralPath $refused -PathType Leaf)) { Stop-Take ((Get-Content -LiteralPath $refused -Raw).Trim()) }
        if ($ArtifactDir) { foreach ($n in 'content.zip', 'content-build.json') { Copy-Item -LiteralPath (Join-Path $ArtifactDir $n) -Destination (Join-Path $work $n) }; $from = "the folder $ArtifactDir" }
        else {
            $a = Get-NewestContentArtifact
            # A workflow takes it through actions/download-artifact (IN A
            # WORKFLOW, above, #6359); this download is for a checkout.
            if ($env:GITHUB_ACTIONS -eq 'true') { Stop-Take "in a workflow the content build comes down through actions/download-artifact, not this script: lay it with the action .github/actions/lay-content (#6359)" }
            $zip = Join-Path $work 'artifact.zip'
            # GitHub answers with a redirect to its file store, and
            # Invoke-WebRequest drops the token when it leaves the host. A
            # developer's checkout has no GH_TOKEN; gh's own sign-in serves.
            $tok = if ($env:GH_TOKEN) { $env:GH_TOKEN } else { (gh auth token) -join '' }
            try { Invoke-WebRequest -Uri "https://api.github.com/repos/$GitHubRepo/actions/artifacts/$($a.id)/zip" -OutFile $zip -Headers @{ Authorization = "Bearer $tok"; 'X-GitHub-Api-Version' = '2022-11-28' } | Out-Null }
            catch { Stop-Take "GitHub did not give artifact $($a.id): $($_.Exception.Message)" }
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $work 'a'))
            foreach ($n in 'content.zip', 'content-build.json') {
                $at = Join-Path (Join-Path $work 'a') $n
                if (-not (Test-Path -LiteralPath $at)) { Stop-Take "artifact $($a.id) has no $n" }
                Move-Item -LiteralPath $at -Destination (Join-Path $work $n)
            }
            $from = "artifact $($a.id) of run $($a.workflow_run.id)"
        }
        $rec = Use-ContentFiles $work $BuildKey $from $writes -Mine $mine -Head $sha
        Say-Output "key=$($rec.key)"
        Say-Output "commit=$($rec.commit)"
        if ($rec.key -ceq $mine) { Write-Host "SAME KEY: the build is of this checkout's content inputs"; Say-Output 'same=yes' }
        else {
            Write-Host "OTHER KEY: this checkout's content inputs are $mine, and the build's $($rec.key) of $($rec.commit); a harness that holds a table to a source this checkout changed is held to the old table until the box builds these inputs"
            Say-Output 'same=no'
        }
    } finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    exit 0
}

$sha = (& git -C $Repo rev-parse --verify ($Commit + '^{commit}') 2>$null) -join ''
if ($LASTEXITCODE -ne 0 -or $sha -cnotmatch '^[0-9a-f]{40}$') { Stop-Take "there is no commit $Commit in $Repo" }
$paths = (Get-ThornswoodContentPaths -Repo $Repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
try { $k = Get-ThornswoodContentKey -Repo $Repo -Commit $sha -Server $Server -Paths $paths } catch { Stop-Take $_.Exception.Message }
$key = $k.Key
# With -Hotfix, main's draft of these inputs or the hotfix's own. A queued
# merge's build is main's draft of the same key or the queue's own (A MERGE
# THE QUEUE HOLDS, above), and it is of the merge itself.
$tags = @("content-$Server-$key") + $(if ($Hotfix) { @("content-hotfix-$Server-$key") } else { @() })
if ($Queued) {
    if ($Kept -or $Newest) { Stop-Take '-Queued finds, asks for or takes the draft of a queued merge, so it goes without -Kept, and -Newest only with -Find' }
    if ($Hotfix) { Stop-Take '-Queued is a merge the queue holds and -Hotfix a fix for Main: one or the other' }
    if ($sha -cne $Queued) { Stop-Take "-Queued $Queued is the queued merge, and -Commit names ${sha}: the build is of the merge itself" }
    $tags += "content-queue-$Server-$key"
}
$tag = $tags[0]
Write-Host "KEY $key"
Write-Host "inputs: $($k.Files) files at $sha, against the $Server server's plugins"
Say-Output "key=$key"

# ---- a build kept on the box -------------------------------------------------
if ($Kept) {
    if ($Ask -or $Newest) { Stop-Take '-Kept takes the box''s own build of this commit''s inputs, so it goes with -Take only' }
    $dir = Join-Path (Join-Path $Kept $Server) $key
    if (-not (Test-Path -LiteralPath (Join-Path $dir 'build.json') -PathType Leaf)) {
        Write-Host 'MISSING'
        Say-Output 'found=no'
        Stop-Take "the box keeps no build of these inputs for the $Server server in $Kept (Build-ContentOnBox.ps1 keeps each by its key); the Build-Content verb makes it"
    }
    Write-Host "FOUND $dir"
    Say-Output 'found=yes'
    if (-not $Take) { exit 0 }
    $null = Use-ContentFiles $dir $key "the box's build $key" $null (Join-Path $dir 'files')
    exit 0
}

try { $rels = @(Get-MergeReleaseList -Repo $GitHubRepo -ReleasesFile $ReleasesFile) } catch { Stop-Take $_.Exception.Message }
$zipAsset = @(); $recAsset = @()
foreach ($t in $tags) {
    $draft = @($rels | Where-Object { $_.draft -and [string]$_.tag_name -ceq $t } | Select-Object -First 1)
    if (-not $draft.Count) { continue }
    $zipAsset = @($draft[0].assets | Where-Object { $_.name -ceq 'content.zip' } | Select-Object -First 1)
    $recAsset = @($draft[0].assets | Where-Object { $_.name -ceq 'content-build.json' } | Select-Object -First 1)
    if ($zipAsset.Count -and $recAsset.Count) { $tag = $t; break }
}

if (-not ($zipAsset.Count -and $recAsset.Count)) {
    Write-Host 'MISSING'
    Say-Output 'found=no'
    if ($Take) { Stop-Take "there is no whole draft $($tags -join ' or ') to take" }
    if ($Ask) {
        # To main, not the commit: the agent builds main as it is, and a
        # Deployment made with a branch keeps github.ref main for the run
        # its status starts. Kept as a record (not transient), never live.
        $body = [ordered]@{
            ref                    = 'main'
            environment            = 'Content'
            task                   = 'deploy'
            auto_merge             = $false
            required_contexts      = @()
            payload                = $(if ($Queued) { [ordered]@{ content = $key; server = $Server; commit = $sha; queued = $Queued } } else { [ordered]@{ content = $key; server = $Server; commit = $sha } })
            description            = $(if ($Queued) { "Build the content plugin and tables of the queued merge $($sha.Substring(0, 7)) on the box" } else { "Build the content plugin and tables for $(if ($Hotfix) { 'the hotfix ' })$($sha.Substring(0, 7)) on the box" })
            production_environment = $false
            transient_environment  = $false
        }
        if ($Hotfix) { $body.payload['hotfix'] = $true }
        $json = $body | ConvertTo-Json -Depth 4 -Compress
        if ($DeploymentFile) { [IO.File]::WriteAllText($DeploymentFile, $json); Write-Host "ASKED (written to $DeploymentFile)"; exit 0 }
        $f = New-TemporaryFile
        try {
            [IO.File]::WriteAllText($f.FullName, $json)
            $id = gh api --method POST "repos/$GitHubRepo/deployments" --input $f.FullName --jq .id
            if ($LASTEXITCODE -ne 0 -or -not $id) { Stop-Take 'the Deployment to Content could not be made' }
        } finally { Remove-Item -LiteralPath $f.FullName -Force }
        Write-Host "ASKED deployment $id"
        Say-Output "asked=$id"
        if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "The box has no content build for these inputs yet ($($key.Substring(0, 12))), so Deployment $id asks the deploy agent for one; $(if ($Hotfix) { 'this run waits for it' } else { 'its status starts this release again' })." }
    }
    exit 0
}
Write-Host "FOUND $tag"
Say-Output 'found=yes'
if (-not $Take) { exit 0 }

# ---- take it ---------------------------------------------------------------
$work = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('content-take-' + [Guid]::NewGuid().ToString('n'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    foreach ($a in @($zipAsset[0], $recAsset[0])) {
        $to = Join-Path $work $a.name
        if ($AssetDir) { Copy-Item -LiteralPath (Join-Path $AssetDir $a.name) -Destination $to }
        else {
            # GitHub answers with a redirect to its file store, and
            # Invoke-WebRequest drops the token when it leaves the host. A
            # machine with no GH_TOKEN (a deploy from a developer's PC) has
            # gh's own sign-in, which listed the draft above.
            $tok = if ($env:GH_TOKEN) { $env:GH_TOKEN } else { (gh auth token) -join '' }
            Invoke-WebRequest -Uri ([string]$a.url) -OutFile $to -Headers @{ Authorization = "Bearer $tok"; Accept = 'application/octet-stream'; 'X-GitHub-Api-Version' = '2022-11-28' } | Out-Null
        }
        if ((Get-Item -LiteralPath $to).Length -ne [long]$a.size) { Stop-Take "$($a.name) on $tag is not the $($a.size) bytes the Release says" }
    }
    $null = Use-ContentFiles $work $key "the draft $tag"
} finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
exit 0
