<#
  MergeRelease.ps1

  What .github/workflows/merge-release.yml works out between steps (#5179):
  the release's names, the newest Release before it, and which parts the
  merge changed. Dot-sourced; defines functions and nothing else. ASCII, and
  PowerShell 7. tests\test-5179-merge-release.ps1 and
  tests\test-10659-release-events.ps1 drive these functions.

      . ./scripts/release/MergeRelease.ps1
      New-MergeReleaseNames [-Taken <tags>]
          @{ Tag = 'build-1.3.0'; Velopack = '1.3.0' }
      Resolve-MergeReleaseSince -Commit <sha> -Subject <scriptblock> [-RepoDir .]
          where this history's notes start: the Release before's commit, or
          the same merge in this history when the history was rewritten
      Get-MergeReleaseList [-Repo owner/name]
          every Release, all pages, in GitHub's order (which is not newest first)
      Get-MergeReleasePrevious [-Repo owner/name] [-Tag <tag>]
          the highest published build-1.3.<n> Release that is no hotfix, or the
          one -Tag names, and its manifest, or $null
      Get-HotfixReleaseOf <GitHub's Release>
          the build a hotfix's Release stands on, or '' for any other Release
          (HOTFIXES below)
      Resolve-ContentBuiltCommit -Event <obj> -Head <sha> -Releases <list>
                                 -After <scriptblock> [-HeadContentKey <key>]
          the merge a run releases: -Head when its content matches the build,
          or the merge the box built when main moved to other content inputs
      Find-ActiveContentCheck -Merge <sha> -Key <key> -Event <name> -Attempt <n> -RunId <id>
          the automatic run already checking this merge and build, if any
      Get-MergeReleasePrint -Manifest <obj> -Part <name>
          one line that changes exactly when the part's content does
      Get-MergeReleaseChanged -Manifest <obj> [-Previous <obj>]
          the parts whose print differs from the Release before
      Test-MergeReleaseVelopack -LauncherVersion <a.b.c> -GameZipSha256 <hex>
                                [-Previous <obj>]
          whether this merge makes a Velopack package, and so builds the
          launcher with the release's Velopack version
      Get-MergeReleaseDevPackage -Releases <GitHub's Releases>
          the Release dev's launchers are on: the newest published one
          with dev's feed, or $null
      Test-MergeReleaseSetupChanged -SetupFiles <obj> [-Before <obj>]
          whether the files a package carries beside Game differ from
          those of that package (setup-files.dev.json)
      Get-VelopackFullOf -Release <GitHub's Release> -Channel dev|main
          the channel's own full package on it, Name and Version, or $null
      Find-MainPackage -Tag <tag> -Manifest <obj> [-Repo owner/name]
          the main package a promotion of <tag> puts out, and whether its
          Release main-<tag> is out already (promote-main.yml)
      Get-MainPackageProblem -Record <obj> -Have <name to sha256>
          '' when the files are exactly the record's main package
      Push-MainPackage -Folder <dir> -Tag <tag> -Commit <sha>
      Save-MainPackage -Tag <tag> -Commit <sha> (-Into <dir> | -Look)
          main's package of a build kept on GitHub Packages, and read back
          (MAIN'S PACKAGE ON GITHUB PACKAGES below)

  THE NAMES. One number gives both: the tag the agent applies,
  build-1.3.<n>, and the Velopack version, 1.3.<n>, which must be SemVer and
  must grow with every release (Patrick, 8 Nov 2026: back to the three-part
  v1.2.16 style, starting at 1.3.0, from the date numbers
  build-<yyyyMMdd>.<n> and <yyyy>.<M*100+d>.<n> the releases had from 1
  Nov). n is one more than the highest any build-1.3. tag or Release (drafts
  too) already uses, and 0 when there is none: 1.3.0 is the first, a new
  minor after v1.2.16, the last launcher before Velopack. Runs never overlap (one
  concurrency group), so a name is never taken twice. Each part of a Windows
  file version is at most 65534, so n stops there and says so.

  WHERE THE NOTES START. The commit of the Release before, when this history
  holds it. The history was rewritten on 1 Nov (#5231), so a Release from
  before then names a commit this history does not hold, and GitHub can
  compare nothing to it. That Release's merge is still here under another
  id with the same title, ending in its pull request's number, (#N), so the
  first-parent commit of this history whose title ends the same is where
  the notes start. No such commit, or more than one, and it stops.

  WHAT COUNTS AS A CHANGE. Every Release carries every part, so any of them
  can be put back by its tag; only a part whose content changed asks for a
  Deployment of its own, and a merge that changed none publishes nothing. A
  part's print is its files' names and sha256, sorted, with three kinds left
  out: the gamemode's stamp (thornswood-build.json names the commit, so it
  differs on every merge), the server zip (ServerArtifact.ps1 zips it on
  each run; its record, server-build.json, says which build it is) and the
  game files' list (game-files.json names the commit; game.zip is the same
  bytes for the same files, Build-GameFiles.ps1 says how), and the gate's
  verbs.json in the steps after a deploy (it travels with them so the agent
  holds each step to the signed list, #5186, but a change to the gate alone
  is no reason for a Deployment; a step file that changes is). The
  velopack and main parts, dev's and main's Velopack packages, are made from
  the launcher and the game files, so neither is compared on its own.

  THE LAUNCHER'S PRINT is its source number (the manifest's launcherVersion,
  LauncherVersion.ps1), not its files (#4825). The exe carries the Velopack
  version it was packed as (-p:Version, Build-Launcher.ps1), so the same
  sources built for two packages are two different files; a launcher whose
  sources no merge touched is not a change, whatever its bytes.

  ONE NUMBER (#4825). A Velopack package is made when the launcher's sources
  or the game files changed, and the launcher in it is built for it, with
  the package's version, so the number the launcher says is the number
  Velopack installed. Otherwise no package is made and the launcher of the
  Release before is carried. Test-MergeReleaseVelopack makes that call from
  the same prints Get-MergeReleaseChanged compares, before the launcher is
  built, so the two cannot disagree.

  THE FILES BESIDE GAME (#6298). A package also carries what the install
  reads on its first start (Build-SetupFiles.ps1): the reference load order
  in profile\, config.json, the source note and the licence texts. They are
  made from the records, not from the launcher's sources or the game files,
  so a merge that changes only them changed neither part above, and until
  16 Nov 2026 it made no package: #6302's reference list, made from
  records\load-order.json, stayed out of every launcher while dev's server
  ran revision 8's order. So merge-release.yml builds them before the
  launcher step, and Test-MergeReleaseSetupChanged compares dev's list with
  the one in the package dev's launchers are on (Get-MergeReleaseDevPackage,
  the Release the delta is made from). When they differ, the launcher is
  built again for a new package, as for main's package with no tag, and the
  parts step counts the launcher as changed, so the one number holds.

  HOTFIXES (#9810). hotfix.yml makes a Release of its own: the build Main
  runs plus one fix, numbered above every build there is and titled "Hotfix
  <tag> on <the build it stands on>". It is on no line main's own builds are
  on, so nothing here takes it for the build before one of them: their notes,
  changed parts and packages run from main's build to main's build. A hotfix
  runs with its own main package or, when it made none, with that of the build
  it stands on. A hotfix that made one moves Main's launchers to its number,
  so the next merge makes main's package again, above it: a launcher never
  takes a lower number.
#>

$script:MergeReleaseFirst = 0

function New-MergeReleaseNames {
  param([string[]]$Taken = @())
  $n = $script:MergeReleaseFirst - 1
  foreach ($t in @($Taken)) {
    if ([string]$t -match '^(?:main-)?build-1\.3\.(\d{1,9})$') { $n = [Math]::Max($n, [long]$Matches[1]) }
  }
  $n++
  if ($n -gt 65534) { throw "the next release would be 1.3.$n, and a part of a Windows file version is at most 65534" }
  return [pscustomobject]@{
    Tag      = ('build-1.3.{0}' -f $n)
    Velopack = ('1.3.{0}' -f $n)
  }
}

function Resolve-MergeReleaseSince {
  param([Parameter(Mandatory = $true)][string]$Commit, [Parameter(Mandatory = $true)][scriptblock]$Subject, [string]$RepoDir = '.')
  if ($Commit -notmatch '^[0-9a-f]{40}$') { throw "the Release before names $Commit, which is not a commit" }
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    & git -C $RepoDir merge-base --is-ancestor $Commit HEAD 2>$null
    $inHistory = ($LASTEXITCODE -eq 0)
  } finally { $ErrorActionPreference = $eap }
  if ($inHistory) { return $Commit }
  $title = [string](& $Subject $Commit)
  if ($title -notmatch '\(#(\d+)\)\s*$') { throw "the Release before is commit $Commit, which this history does not hold, and its title ($title) names no pull request to find it by" }
  $end = '(#' + $Matches[1] + ')'
  $hits = @(& git -C $RepoDir log --first-parent --format='%H%x09%s' HEAD | Where-Object { ($_ -split "`t", 2)[1].TrimEnd().EndsWith($end) })
  if ($hits.Count -ne 1) { throw "the Release before is commit $Commit, which this history does not hold, and $($hits.Count) commits here end in $end, not one" }
  return ($hits[0] -split "`t", 2)[0]
}

function Get-MergeReleasePrint {
  param([Parameter(Mandatory = $true)]$Manifest, [Parameter(Mandatory = $true)][string]$Part)
  if ($null -eq $Manifest -or $null -eq $Manifest.parts) { return '' }
  $p = $Manifest.parts.PSObject.Properties[$Part]
  if ($null -eq $p) { return '' }
  if ($Part -eq 'launcher') {
    $v = $Manifest.PSObject.Properties['launcherVersion']
    return $(if ($null -eq $v) { '' } else { 'launcherVersion:' + [string]$v.Value })
  }
  $lines = foreach ($f in @($p.Value)) {
    $n = [string]$f.name
    if ($Part -eq 'gamemode' -and $n -eq 'thornswood-build.json') { continue }
    if ($Part -eq 'server' -and $n -ne 'server-build.json') { continue }
    if ($Part -eq 'game' -and $n -ne 'game.zip') { continue }
    if ($Part -eq 'after' -and $n -eq 'verbs.json') { continue }
    $n + ':' + ([string]$f.sha256).ToLowerInvariant()
  }
  $arr = [string[]]@($lines)
  [Array]::Sort($arr, [StringComparer]::Ordinal)
  return ($arr -join ';')
}

function Get-MergeReleaseChanged {
  param([Parameter(Mandatory = $true)]$Manifest, $Previous = $null)
  $changed = New-Object System.Collections.Generic.List[string]
  foreach ($p in @($Manifest.parts.PSObject.Properties)) {
    if ($p.Name -in 'velopack', 'main') { continue }
    if ($null -eq $Previous -or (Get-MergeReleasePrint $Manifest $p.Name) -ne (Get-MergeReleasePrint $Previous $p.Name)) { $changed.Add($p.Name) }
  }
  # Unrolled: callers take it as @(...), which gives an empty array for none.
  return $changed.ToArray()
}

# True when the launcher's source number or the game files differ from the
# Release before, or there is none: the merge makes a Velopack package and
# builds the launcher for it (header, ONE NUMBER). The game files are given
# as game.zip's sha256, the one file of the part that is compared.
function Test-MergeReleaseVelopack {
  param([Parameter(Mandatory = $true)][string]$LauncherVersion, [Parameter(Mandatory = $true)][string]$GameZipSha256, $Previous = $null)
  $m = [pscustomobject]@{
    launcherVersion = $LauncherVersion
    parts           = [pscustomobject]@{
      launcher = @()
      game     = @([pscustomobject]@{ name = 'game.zip'; sha256 = $GameZipSha256; size = 0 })
    }
  }
  $c = @(Get-MergeReleaseChanged -Manifest $m -Previous $Previous)
  return ($c -contains 'launcher' -or $c -contains 'game')
}

# The Release dev's launchers are on: the newest published Release with
# dev's feed (VeloUpdate.cs, THE CHANNEL'S RELEASE), the one dev's delta is
# made from, or $null when there is none. Newest by when it was published:
# GitHub's list is in no order (Get-MergeReleaseList).
function Get-MergeReleaseDevPackage {
  param([Parameter(Mandatory = $true)][AllowEmptyCollection()]$Releases)
  $on = @(@($Releases) | Where-Object { -not $_.draft -and @($_.assets | Where-Object name -eq 'releases.dev.json').Count } |
          Sort-Object { $_.published_at } -Descending)
  if ($on.Count) { return $on[0] }
  return $null
}

# One line that changes exactly when the files a package carries beside
# Game do: each path in a setup-files.<channel>.json and its sha256, sorted.
# '' for no list.
function Get-MergeReleaseSetupPrint {
  param($List)
  if ($null -eq $List -or $null -eq $List.PSObject.Properties['files']) { return '' }
  $arr = [string[]]@(@($List.files) | ForEach-Object { [string]$_.path + ':' + ([string]$_.sha256).ToLowerInvariant() })
  [Array]::Sort($arr, [StringComparer]::Ordinal)
  return ($arr -join ';')
}

# True when the files beside Game (this merge's setup-files.dev.json) differ
# from those in the package dev's launchers are on, or that package lists
# none (header, THE FILES BESIDE GAME).
function Test-MergeReleaseSetupChanged {
  param([Parameter(Mandatory = $true)]$SetupFiles, $Before = $null)
  $now = Get-MergeReleaseSetupPrint $SetupFiles
  if (-not $now) { throw 'the setup files list names no file' }
  return ($now -ne (Get-MergeReleaseSetupPrint $Before))
}

# The channel's own full package on a Release, as GitHub lists its assets:
# Name and Version, or $null when it has none. A Release's feed also names the
# full package its delta was made from, but that file is on the Release
# before, so only an asset of this Release counts, and of those the highest
# numbered (merge-release.yml, the delta's base).
function Get-VelopackFullOf {
  param([Parameter(Mandatory = $true)]$Release, [Parameter(Mandatory = $true)][string]$Channel)
  $best = $null
  foreach ($a in @($Release.assets)) {
    if ([string]$a.name -notmatch ('^Thornswood-(\d+\.\d+\.\d+)-' + [regex]::Escape($Channel) + '-full\.nupkg$')) { continue }
    $v = [version]$Matches[1]
    if ($null -eq $best -or $v -gt [version]$best.Version) { $best = [pscustomobject]@{ Name = [string]$a.name; Version = $Matches[1] } }
  }
  return $best
}

# Every Release of the repository, all pages, drafts too. GitHub's list is
# not in the order the Releases were made: on 9 Nov 2026 it gave
# build-1.3.9 before build-1.3.10 to build-1.3.13, and it puts every draft
# ahead of them, so neither its first entry nor its first page is "the
# newest". Whoever wants the newest of something reads all of them and
# orders them itself. Throws when a page cannot be read, so a failed read is
# never taken for a short list.
function Get-MergeReleaseList {
  param([string]$Repo = $env:GITHUB_REPOSITORY, [string]$ReleasesFile = '')
  if ($ReleasesFile) { return @(Get-Content -LiteralPath $ReleasesFile -Raw | ConvertFrom-Json) }
  $all = @()
  for ($page = 1; ; $page++) {
    $raw = gh api "repos/$Repo/releases?per_page=100&page=$page"
    if ($LASTEXITCODE -ne 0) { throw "GitHub did not list page $page of the Releases of $Repo (gh exit $LASTEXITCODE)" }
    $got = @(($raw -join "`n") | ConvertFrom-Json)
    $all += $got
    if ($got.Count -lt 100) { break }
  }
  return $all
}

# The build a hotfix's Release stands on, 'build-1.3.<n>', read from the
# title hotfix.yml gives it, or '' for every other Release (header, HOTFIXES).
function Get-HotfixReleaseOf {
  param($Release)
  if ($null -eq $Release) { return '' }
  $t = $Release.PSObject.Properties['name']
  if ($t -and [string]$t.Value -cmatch '^Hotfix (build-1\.3\.\d{1,9}) on (build-1\.3\.\d{1,9})$' -and $Matches[1] -ceq [string]$Release.tag_name) { return $Matches[2] }
  return ''
}

# The newest published build Release, the highest build-1.3.<n>, with its
# manifest.json read from its assets. By the number in the tag and never by
# GitHub's list order (Get-MergeReleaseList says why): taking the first one
# GitHub listed made build-1.3.10 to build-1.3.13 all start their notes and
# their changed parts from build-1.3.9, so each said "Site pages show
# sooner" again. Drafts are skipped: a run that stopped part way leaves one,
# and it was never applied; so is a hotfix, which no build of main comes
# after. $null when there is none yet. Throws when GitHub cannot be read, so a
# failed read is never taken for "no Release before". -Tag names the Release
# instead, for a hotfix, whose Release before is the build Main runs, and
# throws when it is not out.
function Get-MergeReleasePrevious {
  param([string]$Repo = $env:GITHUB_REPOSITORY, [string]$ReleasesFile = '', [string]$ManifestDir = '', [string]$Tag = '')
  $rels = Get-MergeReleaseList -Repo $Repo -ReleasesFile $ReleasesFile
  $builds = @($rels | Where-Object { -not $_.draft -and (Get-MergeReleaseOrder ([string]$_.tag_name)) -ge 0 } |
              Where-Object { if ($Tag) { [string]$_.tag_name -ceq $Tag } else { -not (Get-HotfixReleaseOf $_) } } |
              Sort-Object { Get-MergeReleaseOrder ([string]$_.tag_name) } -Descending)
  foreach ($r in $builds) {
    $asset = @($r.assets | Where-Object { $_.name -eq 'manifest.json' }) | Select-Object -First 1
    if ($null -eq $asset) { continue }
    if ($ManifestDir) { $m = Get-Content -LiteralPath (Join-Path $ManifestDir ([string]$r.tag_name + '.json')) -Raw | ConvertFrom-Json }
    else {
      $mraw = gh api -H 'Accept: application/octet-stream' ("repos/$Repo/releases/assets/" + $asset.id)
      if ($LASTEXITCODE -ne 0) { throw "GitHub did not hand over manifest.json of $($r.tag_name) (gh exit $LASTEXITCODE)" }
      $m = ($mraw -join "`n") | ConvertFrom-Json
    }
    if ([string]$m.tag -ne [string]$r.tag_name) { throw "$($r.tag_name)'s manifest.json says it is $($m.tag)" }
    return [pscustomobject]@{ Tag = [string]$r.tag_name; Commit = [string]$m.commit; Id = $r.id; Manifest = $m; Assets = @($r.assets) }
  }
  if ($Tag) { throw "$Tag is not a published build Release with a manifest.json" }
  return $null
}

# WHICH MERGE A FINISHED CONTENT BUILD RELEASES (#7050). The deploy agent
# builds main as it is when it takes a Content Deployment (ContentBuild.cs),
# and the run its success starts checks out main as it is when the status
# comes, which is not the same commit once a merge has landed during the
# build. Until 27 Nov 2026 that run looked for the key of main's newest
# merge, found no build of it, and asked the box again, so during a burst of
# merges each finished build was thrown away and Dev waited 20 to 45 minutes
# for a release: on 26 Nov the build of 0520022 came back at 00:11 UTC, its
# run checked out 961d07c, and nothing was released until 00:42.
#
# So that run releases the merge the build was made from. The agent's
# success says "built <key, 12 hex> from <commit>" (ContentBuild.Apply); the
# draft content-<server>-<key> it put up targets that commit, which names it
# whole. It is taken only when it is at or after the commit that asked and at
# or before -Head, so a build the box reused from older inputs never puts an
# older merge out. -After { param($Base, $Commit) } is $true when $Commit is
# $Base or comes after it. Anything else releases -Head, as before, and says
# why. Returns Commit and Why.
function Resolve-ContentBuiltCommit {
  param(
    [Parameter(Mandatory)] $Event,
    [Parameter(Mandatory)] [string]$Head,
    [object[]]$Releases = @(),
    [scriptblock]$After = { param($Base, $Commit) $false },
    [string]$HeadContentKey = ''
  )
  function Keep([string]$Why) { [pscustomobject]@{ Commit = $Head; Why = $Why } }
  # A push's event has neither, and strict mode refuses a property that is
  # not there.
  function Prop($o, [string]$n) { if ($null -ne $o -and $o.PSObject.Properties[$n]) { $o.$n } else { $null } }
  $d = Prop $Event 'deployment'; $st = Prop $Event 'deployment_status'
  if (-not $d -or -not $st -or [string](Prop $d 'environment') -cne 'Content' -or [string](Prop $st 'state') -cne 'success') {
    return Keep 'not started by a content build, so this run releases its own commit'
  }
  $p = Prop $d 'payload'
  if ($p -is [string]) { try { $p = $p | ConvertFrom-Json } catch { $p = $null } }
  $server = [string](Prop $p 'server')
  $asked = [string](Prop $p 'commit')
  if ($server -cnotin @('dev', 'main') -or $asked -cnotmatch '^[0-9a-f]{40}$') {
    return Keep 'the Content Deployment names no server and commit, so this run releases main as it is'
  }
  $desc = [string](Prop $st 'description')
  $m = [regex]::Match($desc, '^built ([0-9a-f]{12}) from ([0-9a-f]{7,40})\b')
  if (-not $m.Success) { return Keep "the build's status names no build (`"$desc`"), so this run releases main as it is" }
  $key12 = $m.Groups[1].Value; $short = $m.Groups[2].Value
  $drafts = @($Releases | Where-Object { (Prop $_ 'draft') -and [string](Prop $_ 'tag_name') -cmatch "^content-$server-$key12[0-9a-f]{52}$" })
  if ($drafts.Count -ne 1) { return Keep "$($drafts.Count) drafts are of the build $key12 for $server, not one, so this run releases main as it is" }
  $built = [string](Prop $drafts[0] 'target_commitish')
  if ($built -cnotmatch '^[0-9a-f]{40}$' -or -not $built.StartsWith($short)) {
    return Keep "the draft $($drafts[0].tag_name) targets $built, not the $short its status names, so this run releases main as it is"
  }
  if ($built -ceq $Head) { return [pscustomobject]@{ Commit = $Head; Why = "the box built $($Head.Substring(0, 7)), main as it is" } }
  if (-not (& $After $asked $built)) {
    return Keep "the build is of $($built.Substring(0, 7)), from before $($asked.Substring(0, 7)) that asked for it, so this run releases main as it is"
  }
  if (-not (& $After $built $Head)) {
    return Keep "the build is of $($built.Substring(0, 7)), which main $($Head.Substring(0, 7)) does not hold, so this run releases main as it is"
  }
  if ($HeadContentKey -and [string](Prop $drafts[0] 'tag_name') -ceq "content-$server-$HeadContentKey") {
    return Keep "main has the same content inputs as $($built.Substring(0, 7)), so this run releases the newer merge with that build"
  }
  return [pscustomobject]@{ Commit = $built; Why = "main moved on to $($Head.Substring(0, 7)) during the build, so this run releases $($built.Substring(0, 7)), the merge the box built, and main's newer merges come in the next release" }
}

# Two Content successes, or a push and a success, can take the same build
# (#10659). The pick jobs for a pair run one at a time. Only a completed
# pick and live work behind it count. A run that yielded to a winner has a
# skipped pick step and so cannot keep a later run from trying again.
function Find-ActiveContentCheck {
  param([string]$Merge, [string]$Key, [string]$Event, [string]$Attempt, [string]$RunId,
        [scriptblock]$Read = {
          param($Path)
          $uri = "https://api.github.com/repos/$($env:GITHUB_REPOSITORY)/actions/$Path"
          Invoke-RestMethod -Uri $uri -Headers @{ Authorization = "Bearer $env:GH_TOKEN" } -TimeoutSec 6 -OperationTimeoutSeconds 6 -ErrorAction Stop
        })
  if ($Event -cnotin 'push','deployment_status' -or $Attempt -cne '1' -or $RunId -cnotmatch '^[1-9]\d*$' -or
      $Merge -cnotmatch '^[a-f0-9]{40}$' -or $Key -cnotmatch '^[a-f0-9]{64}$') { return }
  function Active($r) {
    $r.path -ceq '.github/workflows/merge-release.yml' -and $r.head_branch -ceq 'main' -and
      $r.event -cin 'push','deployment_status' -and $r.run_attempt -eq 1 -and
      $r.status -ceq 'in_progress' -and $null -eq $r.conclusion
  }
  try {
    # The pick has five minutes. If the list is long or slow, do the checks.
    $elapsed = [Diagnostics.Stopwatch]::StartNew()
    $page = & $Read 'workflows/merge-release.yml/runs?branch=main&status=in_progress&per_page=100'
    if ($page.total_count -ne @($page.workflow_runs).Count) { return }
    :peers foreach ($peer in ($page.workflow_runs | Sort-Object id)) {
      $id = [string]$peer.id
      if ($id -ceq $RunId -or $id -cnotmatch '^[1-9]\d*$' -or !(Active $peer)) { continue }
      if ($elapsed.Elapsed.TotalSeconds -gt 12) { return }
      $snapshot = & $Read "runs/$id/attempts/1/jobs?per_page=100"
      if ($snapshot.total_count -ne @($snapshot.jobs).Count) { continue }
      $picked = $false
      $working = $false
      foreach ($job in $snapshot.jobs) {
        if ([string]$job.run_id -cne $id -or $job.run_attempt -ne 1) { continue peers }
        if ($job.status -ceq 'completed') {
          if ($job.conclusion -cnotin 'success','skipped') { continue peers }
          if ($job.name -ceq "Pick the content checks for $Merge" -and $job.conclusion -ceq 'success') {
            foreach ($step in $job.steps) {
              if ($step.name -ceq "Pick and split the checks for $Key" -and $step.status -ceq 'completed' -and $step.conclusion -ceq 'success') {
                $picked = $true
              }
            }
          }
        } elseif ($job.status -cin 'queued','in_progress' -and $null -eq $job.conclusion) {
          # A failed step may still have cleanup running.
          if ($job.steps | Where-Object { $_.conclusion -and $_.conclusion -cnotin 'success','skipped' }) { continue peers }
          if ($job.name -cmatch '^Content checks( on Linux)? \(\d+ of \d+\)$' -or
              $job.name -cin 'Starting save against the content build','Build, sign and release the merge') { $working = $true }
        } else { continue peers }
      }
      if (!$picked -or !$working) { continue }
      # A finished, cancelled or retried attempt must never own a later pick.
      $now = & $Read "runs/$id"
      if ([string]$now.id -ceq $id -and (Active $now)) { return $id }
    }
  } catch {
    Write-Warning "Could not confirm a matching run. Running this merge's checks."
  }
}

# ---- main's launcher package, put out by the promotion (#5181, #4825) ------------
#
# Every merge that makes dev's Velopack package makes main's too, lists it in
# the signed manifest as the part "main", and keeps its files with its run as
# the artifact main-<tag> (merge-release.yml, MAIN'S PACKAGE). They go out on
# a Release of their own, main-<tag> (VeloRecord.MainRelease; a main launcher
# reads its updates from the Releases that carry releases.main.json), when
# Patrick approves a promotion to main (promote-main.yml), so nothing reaches
# a main launcher unapproved.
#
# The package a promotion of <tag> puts out is the one <tag> runs with: its
# own, or, when its merge made none, that of the newest build Release before
# it that made one. A merge makes no package when neither the launcher's
# sources nor the game files changed (ONE NUMBER above), so every Release in
# between carries the same launcher number and game.zip, which is checked.

# A build Release tag's place in order, build-1.3.<n>, or -1. A tag from the
# date numbers before it (build-<yyyyMMdd>.<n>) is -1 too: the first 1.3.x
# release carries a package of its own, since its merge changed the launcher,
# so no promotion reaches back past it.
function Get-MergeReleaseOrder {
  param([string]$Tag)
  if ($Tag -notmatch '^build-1\.3\.(\d{1,9})$') { return [long]-1 }
  return [long]$Matches[1]
}

# '' when $Have (file name to sha256) is exactly the record's part "main", by
# name and sha256; otherwise why not, as the rest of a sentence about it.
function Get-MainPackageProblem {
  param([Parameter(Mandatory = $true)]$Record, [Parameter(Mandatory = $true)][hashtable]$Have)
  $p = $Record.parts.PSObject.Properties['main']
  if ($null -eq $p -or @($p.Value).Count -eq 0) { return "the record of $($Record.tag) lists no main package" }
  $want = @{}
  foreach ($f in @($p.Value)) { $want[[string]$f.name] = ([string]$f.sha256).ToLowerInvariant() }
  foreach ($n in $want.Keys) {
    if (-not $Have.ContainsKey($n)) { return "lacks $n, which the record of $($Record.tag) lists" }
    if (([string]$Have[$n]).ToLowerInvariant() -ne $want[$n]) { return "holds a $n that is not the one the record of $($Record.tag) lists" }
  }
  foreach ($n in $Have.Keys) {
    if (-not $want.ContainsKey($n)) { return "holds $n, which the record of $($Record.tag) does not list" }
  }
  return ''
}

# The published build Releases whose package $Tag may run with, nearest
# first: $Tag, for a hotfix the build it stands on (and so down), then every
# build of main before that one. No other hotfix is among them.
function Get-MainPackageLine {
  param([Parameter(Mandatory = $true)]$Releases, [Parameter(Mandatory = $true)][string]$Tag)
  $line = @()
  $of = $Tag
  while ($of) {
    $r = @($Releases | Where-Object { [string]$_.tag_name -ceq $of -and -not $_.draft }) | Select-Object -First 1
    if ($null -eq $r) { throw "$of is not among the published Releases" }
    $line += $r
    $at = Get-MergeReleaseOrder $of
    $of = Get-HotfixReleaseOf $r
    if ($of -and (Get-MergeReleaseOrder $of) -ge $at) { throw "the hotfix $($r.tag_name) says it stands on $of, which is not before it" }
  }
  return $line + @($Releases | Where-Object { -not $_.draft -and -not (Get-HotfixReleaseOf $_) } |
      Where-Object { $n = Get-MergeReleaseOrder ([string]$_.tag_name); $n -ge 0 -and $n -lt $at } |
      Sort-Object { Get-MergeReleaseOrder ([string]$_.tag_name) } -Descending)
}

# The package a promotion of $Tag puts out ($Manifest is $Tag's manifest):
# $null when no build Release up to $Tag made one; otherwise From (the build
# Release that made it), MainTag (main-<From>), Commit and Record (its
# manifest), and Published, true when main-<From> is out already and holds
# exactly those files. Throws when $Tag is not among the Releases read, when
# the Release that made the package carries another launcher or other game
# files than $Tag, and when main-<From> is a draft or holds other files.
function Find-MainPackage {
  param([Parameter(Mandatory = $true)][string]$Tag, [Parameter(Mandatory = $true)]$Manifest,
        [string]$Repo = $env:GITHUB_REPOSITORY, [string]$ReleasesFile = '', [string]$ManifestDir = '')
  $rels = Get-MergeReleaseList -Repo $Repo -ReleasesFile $ReleasesFile
  $at = Get-MergeReleaseOrder $Tag
  if ($at -lt 0) { throw "$Tag is not a build Release tag" }
  $builds = @(Get-MainPackageLine -Releases $rels -Tag $Tag)
  # Read by property, so a manifest from before a field existed reads as ''.
  $lvOf = { param($x) $v = $x.PSObject.Properties['launcherVersion']; if ($v) { [string]$v.Value } else { '' } }
  $gameOf = {
    param($x)
    $g = $x.parts.PSObject.Properties['game']
    if (-not $g) { return '' }
    @(@($g.Value) | Where-Object { $_.name -eq 'game.zip' } | ForEach-Object { ([string]$_.sha256).ToLowerInvariant() }) -join ';'
  }
  foreach ($r in $builds) {
    $t = [string]$r.tag_name
    if ($t -eq $Tag) { $m = $Manifest }
    else {
      $asset = @($r.assets | Where-Object { $_.name -eq 'manifest.json' }) | Select-Object -First 1
      if ($null -eq $asset) { continue }
      if ($ManifestDir) { $m = Get-Content -LiteralPath (Join-Path $ManifestDir ($t + '.json')) -Raw | ConvertFrom-Json }
      else {
        $mraw = gh api -H 'Accept: application/octet-stream' ("repos/$Repo/releases/assets/" + $asset.id)
        if ($LASTEXITCODE -ne 0) { throw "GitHub did not hand over manifest.json of $t (gh exit $LASTEXITCODE)" }
        $m = ($mraw -join "`n") | ConvertFrom-Json
      }
      if ([string]$m.tag -ne $t) { throw "$t's manifest.json says it is $($m.tag)" }
    }
    if ($null -eq $m.parts.PSObject.Properties['main']) { continue }
    if ($t -ne $Tag -and ((& $lvOf $m) -ne (& $lvOf $Manifest) -or (& $gameOf $m) -ne (& $gameOf $Manifest))) {
      throw ("$Tag made no main package, and $t, the newest Release before it that made one, carries launcher $(& $lvOf $m) and game.zip $(& $gameOf $m), " +
             "where $Tag carries launcher $(& $lvOf $Manifest) and game.zip $(& $gameOf $Manifest), so no package goes with $Tag")
    }
    $mainTag = 'main-' + $t
    $published = $false
    $out = @($rels | Where-Object { [string]$_.tag_name -eq $mainTag })
    if ($out.Count) {
      if ($out[0].draft) { throw "$mainTag is a draft: a promotion stopped while putting it out. Delete the draft and promote again" }
      $have = @{}
      # GitHub's own sha256 of each file, which it measured on upload.
      foreach ($a in @($out[0].assets)) {
        $d = $a.PSObject.Properties['digest']
        $have[[string]$a.name] = $(if ($d -and $d.Value) { ([string]$d.Value) -replace '^sha256:', '' } else { '' })
      }
      $why = Get-MainPackageProblem -Record $m -Have $have
      if ($why) { throw "$mainTag is out already and $why" }
      $published = $true
    }
    return [pscustomobject]@{ From = $t; MainTag = $mainTag; Commit = [string]$m.commit; Record = $m; Published = $published }
  }
  return $null
}

# The build whose main package is the highest-numbered one put out, which is
# the one Main's launchers have (they never go back), or '' for none.
function Get-MainPackageOut {
  param([Parameter(Mandatory = $true)]$Releases)
  $out = @($Releases | Where-Object { -not $_.draft -and [string]$_.tag_name -cmatch '^main-build-1\.3\.\d{1,9}$' } |
      ForEach-Object { ([string]$_.tag_name) -creplace '^main-', '' } | Sort-Object { Get-MergeReleaseOrder $_ } -Descending)
  return $(if ($out.Count) { $out[0] } else { '' })
}

# True when a hotfix's main package is numbered above the package $From made,
# or a main-<tag> above it has no published Release yet.
function Test-MainPackageOutnumbered {
  param([Parameter(Mandatory = $true)][string]$From, [string]$Repo = $env:GITHUB_REPOSITORY, [string]$ReleasesFile = '',
        [string]$ManifestDir = '', [scriptblock]$MainTags = $null)
  if ($null -eq $MainTags) {
    $MainTags = {
      $out = gh api --paginate "repos/$Repo/git/matching-refs/tags/main-build-1.3." --jq '.[].ref'
      if ($LASTEXITCODE -ne 0) { throw "GitHub did not list the tags main-build-1.3. (gh exit $LASTEXITCODE)" }
      @($out) | Where-Object { $_ } | ForEach-Object { ([string]$_) -replace '^refs/tags/', '' }
    }
  }
  $over = Get-MergeReleaseOrder $From
  $rels = Get-MergeReleaseList -Repo $Repo -ReleasesFile $ReleasesFile
  foreach ($t in @(& $MainTags)) {
    $b = ([string]$t) -replace '^main-', ''
    if ((Get-MergeReleaseOrder $b) -le $over) { continue }
    $r = @($rels | Where-Object { [string]$_.tag_name -ceq $b -and -not $_.draft }) | Select-Object -First 1
    if ($null -eq $r) { return $true }
    if (-not (Get-HotfixReleaseOf $r)) { continue }
    $m = (Get-MergeReleasePrevious -Repo $Repo -ReleasesFile $ReleasesFile -ManifestDir $ManifestDir -Tag $b).Manifest
    if ($m.parts.PSObject.Properties['main']) { return $true }
  }
  return $false
}

# False when main's newest launcher package up to $Tag can never go out: it
# is not out on its Release main-<tag> already, and either it is not kept as
# a package (MAIN'S PACKAGE ON GITHUB PACKAGES below; a build before 8 Nov
# 2026 kept it as an artifact) or there is no tag main-<tag> for the
# promotion to put that Release on (merge-release.yml, Tag main's package
# for the approval; a run's own token cannot make that tag later, #5489). True when it can, or when no Release up to $Tag made
# one. Throws when GitHub cannot be read, so a failed read never makes a
# package nobody asked for.
#
# False too when a hotfix's package is numbered above it, or may yet be
# (header, HOTFIXES): Main's launchers are on that number, or will be, and
# take nothing lower. hotfix.yml pushes main-<tag> before it builds, so a tag
# with no published Release beside it is a hotfix still being made, or a run
# that stopped. $MainTags gives every main-build-1.3.<n> tag there is.
function Test-MainPackageReachable {
  param([Parameter(Mandatory = $true)][string]$Tag, [Parameter(Mandatory = $true)]$Manifest,
        [string]$Repo = $env:GITHUB_REPOSITORY, [string]$ReleasesFile = '', [string]$ManifestDir = '',
        [scriptblock]$TagCommit = $null, [scriptblock]$Kept = $null, [scriptblock]$MainTags = $null)
  $pkg = Find-MainPackage -Tag $Tag -Manifest $Manifest -Repo $Repo -ReleasesFile $ReleasesFile -ManifestDir $ManifestDir
  if ($null -eq $pkg) { return $true }
  if (Test-MainPackageOutnumbered -From $pkg.From -Repo $Repo -ReleasesFile $ReleasesFile -ManifestDir $ManifestDir -MainTags $MainTags) { return $false }
  if ($pkg.Published) { return $true }
  if ($null -eq $Kept) {
    $Kept = {
      param($p)
      $auth = Get-MainPackageAuth -Repo $Repo -Token $env:GH_TOKEN -Scope 'pull' -Registry 'ghcr.io' -Scheme 'https' -Http ${function:Invoke-MainPackageHttp}
      $m = Get-MainPackageManifest -Auth $auth -Tag $p.From -Http ${function:Invoke-MainPackageHttp}
      return ($null -ne $m)
    }
  }
  if (-not (& $Kept $pkg)) { return $false }
  if ($null -eq $TagCommit) {
    $TagCommit = {
      param($name)
      $out = gh api "repos/$Repo/git/matching-refs/tags/$name" --jq '.[] | .ref + " " + .object.type + " " + .object.sha'
      if ($LASTEXITCODE -ne 0) { throw "GitHub did not list the tags $name (gh exit $LASTEXITCODE)" }
      $hit = @(@($out) | Where-Object { $_ -like "refs/tags/$name *" })
      if ($hit.Count -eq 0) { return '' }
      return ($hit[0] -split ' ', 2)[1]
    }
  }
  return ([string](& $TagCommit $pkg.MainTag) -eq ('commit ' + $pkg.Commit))
}

<#
  MAIN'S PACKAGE ON GITHUB PACKAGES (Patrick, 30 Oct and 8 Nov 2026: use
  GitHub's Releases, Deployments and Packages). Every merge that makes main's
  launcher package keeps its files as one package version of this
  repository, ghcr.io/<owner>/thornswood-launcher-main:<build tag>, until
  promote-main.yml puts them out on the Release main-<tag> once Patrick
  approves. Until 8 Nov they were an Actions artifact, kept 90 days at most
  and counted against the artifact storage that was already full (#3399); a
  package version is kept until somebody deletes it.

  One OCI artifact: each file a layer of its own, named by its
  org.opencontainers.image.title, the empty config, and annotations that link
  it to this repository and name the build and its commit. Written and read
  through the registry's own HTTP API with the run's token (packages: write
  to push, read to pull), so no tool is installed. A version already there is
  left as it is when it holds the same files and refused when it holds other
  ones: a build's package is never replaced. Every file read back is held to
  the layer's sha256 here, and to the build's signed record by the caller
  (Get-MainPackageProblem).

  $Http is called as & $Http <method> <url> <headers> <in file> <out file>
  <body bytes> <content type> and returns @{ Status; Location; Text }; a
  harness hands in a stand-in registry.
#>
$script:MainPackageName = 'thornswood-launcher-main'
$script:OciEmpty = '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a'

# An exception and every one under it, each with its type, so a failure that
# only says "An error occurred while sending the request." also says why.
function Get-ExceptionChain([Exception]$Exception) {
  $parts = @()
  for ($e = $Exception; $null -ne $e; $e = $e.InnerException) { $parts += ($e.Message + ' (' + $e.GetType().Name + ')') }
  return ($parts -join ' <- ')
}

function Invoke-MainPackageHttp {
  param([string]$Method, [string]$Uri, [hashtable]$Headers, [string]$InFile = '', [string]$OutFile = '', [byte[]]$Body = $null, [string]$ContentType = '')
  $a = @{ Method = $Method; Uri = $Uri; Headers = $Headers; SkipHttpErrorCheck = $true }
  if ($InFile) { $a.InFile = $InFile }
  if ($OutFile) { $a.OutFile = $OutFile; $a.PassThru = $true }
  if ($null -ne $Body) { $a.Body = $Body }
  if ($ContentType) { $a.ContentType = $ContentType }
  # A request that gets no answer at all (#8862: build-1.3.204's push ended
  # after two minutes on "An error occurred while sending the request." and
  # nothing else) says which request it was, what it sent, how long it ran
  # and every reason under the top one. Never the query: an upload's address
  # carries the registry's upload state there.
  $clock = [Diagnostics.Stopwatch]::StartNew()
  try { $r = Invoke-WebRequest @a }
  catch {
    $u = [uri]$Uri
    $sent = ''
    if ($InFile) { $sent = ', sending ' + (Split-Path -Leaf $InFile) + ' (' + (Get-Item -LiteralPath $InFile).Length + ' bytes)' }
    elseif ($null -ne $Body) { $sent = ', sending ' + $Body.Length + ' bytes' }
    throw ('{0} {1}{2}{3} got no answer after {4:0.0} s: {5}' -f $Method, $u.Host, $u.AbsolutePath, $sent, $clock.Elapsed.TotalSeconds, (Get-ExceptionChain $_.Exception))
  }
  $loc = ''
  if ($r.Headers -and $r.Headers['Location']) { $loc = [string]@($r.Headers['Location'])[0] }
  $text = ''
  if (-not $OutFile -and $null -ne $r.Content) {
    # A manifest's media type is not text to PowerShell, so it comes back as bytes.
    $text = $(if ($r.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content })
  }
  return [pscustomobject]@{ Status = [int]$r.StatusCode; Location = $loc; Text = $text }
}

function Get-MainPackageRef([string]$Repo, [string]$Tag) {
  return ($Repo.Split('/')[0].ToLowerInvariant() + '/' + $script:MainPackageName + ':' + $Tag)
}

function Get-MainPackageAuth {
  param([string]$Repo, [string]$Token, [string]$Scope, [string]$Registry, [string]$Scheme, [scriptblock]$Http)
  if (-not $Repo -or -not $Token) { throw 'GITHUB_REPOSITORY and GH_TOKEN are needed to reach main''s package' }
  $owner = $Repo.Split('/')[0].ToLowerInvariant()
  $name = "$owner/$($script:MainPackageName)"
  $basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("${owner}:$Token"))
  $r = & $Http 'GET' "${Scheme}://$Registry/token?scope=repository:${name}:$Scope&service=$Registry" @{ Authorization = "Basic $basic" } '' '' $null ''
  if ($r.Status -ne 200) { throw "the registry gave no $Scope token for $Registry/$name (HTTP $($r.Status))" }
  $tok = [string](($r.Text | ConvertFrom-Json).token)
  if (-not $tok) { throw "the registry's answer for $Registry/$name holds no token" }
  return [pscustomobject]@{ Base = "${Scheme}://$Registry/v2/$name"; Headers = @{ Authorization = "Bearer $tok" }; Name = $name }
}

# The package's manifest for $Tag, or $null when there is none.
function Get-MainPackageManifest {
  param($Auth, [string]$Tag, [scriptblock]$Http)
  $h = @{ Accept = 'application/vnd.oci.image.manifest.v1+json' } + $Auth.Headers
  $r = & $Http 'GET' "$($Auth.Base)/manifests/$Tag" $h '' '' $null ''
  if ($r.Status -eq 404) { return $null }
  if ($r.Status -ne 200) { throw "the registry answered $($r.Status) for $($Auth.Name):$Tag" }
  return ($r.Text | ConvertFrom-Json)
}

# name -> sha256 of every layer of a manifest, each a plain file name with a
# sha256 digest. Throws on any other layer.
function Get-MainPackageLayers {
  param($Manifest, [string]$Ref)
  $have = [ordered]@{}
  foreach ($l in @($Manifest.layers)) {
    $t = $null
    if ($l.PSObject.Properties['annotations'] -and $l.annotations) { $t = $l.annotations.PSObject.Properties['org.opencontainers.image.title'] }
    $name = $(if ($t) { [string]$t.Value } else { '' })
    if ($name -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$') { throw "$Ref has a layer that names no plain file ('$name')" }
    if ([string]$l.digest -notmatch '^sha256:([0-9a-f]{64})$') { throw "$Ref names $name by '$($l.digest)', not a sha256" }
    if ($have.Contains($name)) { throw "$Ref holds two files named $name" }
    $have[$name] = [pscustomobject]@{ Sha256 = $Matches[1]; Size = [long]$l.size }
  }
  if (-not $have.Count) { throw "$Ref holds no files" }
  return $have
}

# Keeps every file of $Folder as main's package of $Tag, built at $Commit.
# Returns 'pushed' or 'already'; throws when the version holds other files.
function Push-MainPackage {
  param([Parameter(Mandatory = $true)][string]$Folder, [Parameter(Mandatory = $true)][string]$Tag, [Parameter(Mandatory = $true)][string]$Commit,
        [string]$Repo = $env:GITHUB_REPOSITORY, [string]$Token = $env:GH_TOKEN, [string]$Registry = 'ghcr.io', [string]$Scheme = 'https',
        [scriptblock]$Http = ${function:Invoke-MainPackageHttp})
  if ((Get-MergeReleaseOrder $Tag) -lt 0) { throw "$Tag is not a build Release tag" }
  if ($Commit -notmatch '^[0-9a-f]{40}$') { throw "'$Commit' is not a full commit" }
  $files = @(Get-ChildItem -LiteralPath $Folder -File -Recurse | Sort-Object Name)
  if (-not $files.Count) { throw "$Folder holds no files of main's package" }
  $ref = "$Registry/" + (Get-MainPackageRef $Repo $Tag)
  $want = [ordered]@{}
  foreach ($f in $files) {
    if ($want.Contains($f.Name)) { throw "$Folder holds two files named $($f.Name)" }
    $want[$f.Name] = [pscustomobject]@{ Sha256 = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant(); Size = [long]$f.Length; Path = $f.FullName }
  }
  $auth = Get-MainPackageAuth -Repo $Repo -Token $Token -Scope 'pull,push' -Registry $Registry -Scheme $Scheme -Http $Http
  $old = Get-MainPackageManifest -Auth $auth -Tag $Tag -Http $Http
  if ($null -ne $old) {
    $was = Get-MainPackageLayers -Manifest $old -Ref $ref
    $same = ($was.Count -eq $want.Count)
    foreach ($k in $want.Keys) { if (-not $was.Contains($k) -or $was[$k].Sha256 -ne $want[$k].Sha256) { $same = $false } }
    if ($same) { return 'already' }
    throw "$ref holds other files already; a build's package is never replaced"
  }
  $send = {
    param([string]$Sha, [string]$Path, [byte[]]$Bytes)
    $digest = "sha256:$Sha"
    $have = & $Http 'HEAD' "$($auth.Base)/blobs/$digest" $auth.Headers '' '' $null ''
    if ($have.Status -eq 200) { return }
    $start = & $Http 'POST' "$($auth.Base)/blobs/uploads/" $auth.Headers '' '' $null ''
    if ($start.Status -ne 202 -or -not $start.Location) { throw "the registry refused an upload of $digest (HTTP $($start.Status))" }
    $loc = $start.Location
    if ($loc -notmatch '^https?://') { $loc = "${Scheme}://$Registry$loc" }
    $sep = $(if ($loc.Contains('?')) { '&' } else { '?' })
    $put = & $Http 'PUT' ($loc + $sep + 'digest=' + [uri]::EscapeDataString($digest)) $auth.Headers $Path '' $Bytes 'application/octet-stream'
    if ($put.Status -ne 201) { throw "the registry did not take $digest (HTTP $($put.Status))" }
  }
  & $send $script:OciEmpty '' ([Text.Encoding]::UTF8.GetBytes('{}'))
  $layers = @()
  foreach ($k in $want.Keys) {
    & $send $want[$k].Sha256 $want[$k].Path $null
    $layers += [ordered]@{ mediaType = 'application/octet-stream'; digest = 'sha256:' + $want[$k].Sha256; size = $want[$k].Size
                           annotations = [ordered]@{ 'org.opencontainers.image.title' = $k } }
  }
  $manifest = [ordered]@{
    schemaVersion = 2
    mediaType = 'application/vnd.oci.image.manifest.v1+json'
    artifactType = 'application/vnd.thornswood.launcher-main.v1'
    config = [ordered]@{ mediaType = 'application/vnd.oci.empty.v1+json'; digest = "sha256:$($script:OciEmpty)"; size = 2 }
    layers = $layers
    annotations = [ordered]@{
      'org.opencontainers.image.source' = "https://github.com/$Repo"
      'org.opencontainers.image.revision' = $Commit
      'org.opencontainers.image.version' = $Tag
      'org.opencontainers.image.description' = "Main's launcher package of $Tag, held for the promotion to main that puts it out on the Release main-$Tag"
    }
  }
  $body = [Text.Encoding]::UTF8.GetBytes(($manifest | ConvertTo-Json -Depth 8 -Compress))
  $put = & $Http 'PUT' "$($auth.Base)/manifests/$Tag" $auth.Headers '' '' $body 'application/vnd.oci.image.manifest.v1+json'
  if ($put.Status -ne 201) { throw "the registry did not take the manifest of $ref (HTTP $($put.Status))" }
  return 'pushed'
}

# Main's package of $Tag, built at $Commit: with -Look, name -> sha256 of its
# files as its manifest names them; otherwise each file saved into $Into
# (made here, empty) and held to its layer's size and sha256, and the same
# map returned. Throws when there is none, or it names another build.
function Save-MainPackage {
  param([Parameter(Mandatory = $true)][string]$Tag, [Parameter(Mandatory = $true)][string]$Commit, [string]$Into = '', [switch]$Look,
        [string]$Repo = $env:GITHUB_REPOSITORY, [string]$Token = $env:GH_TOKEN, [string]$Registry = 'ghcr.io', [string]$Scheme = 'https',
        [scriptblock]$Http = ${function:Invoke-MainPackageHttp})
  $ref = "$Registry/" + (Get-MainPackageRef $Repo $Tag)
  $auth = Get-MainPackageAuth -Repo $Repo -Token $Token -Scope 'pull' -Registry $Registry -Scheme $Scheme -Http $Http
  $m = Get-MainPackageManifest -Auth $auth -Tag $Tag -Http $Http
  if ($null -eq $m) { throw "there is no package ${ref}: main's packages are kept there since 8 Nov 2026 (before, as an artifact), so promote a newer build" }
  $ann = $m.PSObject.Properties['annotations']
  $rev = $(if ($ann -and $ann.Value) { $ann.Value.PSObject.Properties['org.opencontainers.image.revision'] } else { $null })
  if (-not $rev -or [string]$rev.Value -ne $Commit) { throw "$ref names another commit than $Commit, the one that built $Tag" }
  $layers = Get-MainPackageLayers -Manifest $m -Ref $ref
  $map = @{}
  foreach ($k in $layers.Keys) { $map[$k] = $layers[$k].Sha256 }
  if ($Look) { return $map }
  if (-not $Into) { throw 'Save-MainPackage needs -Into or -Look' }
  if ((Test-Path -LiteralPath $Into) -and @(Get-ChildItem -LiteralPath $Into -Force).Count) { throw "$Into is not empty" }
  New-Item -ItemType Directory -Force -Path $Into | Out-Null
  foreach ($k in $layers.Keys) {
    $file = Join-Path $Into $k
    $r = & $Http 'GET' "$($auth.Base)/blobs/sha256:$($layers[$k].Sha256)" $auth.Headers '' $file $null ''
    if ($r.Status -ne 200) { throw "the registry answered $($r.Status) for $k in $ref" }
    $sha = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if ((Get-Item -LiteralPath $file).Length -ne $layers[$k].Size -or $sha -ne $layers[$k].Sha256) { throw "$k fetched from $ref is not the file its manifest names" }
  }
  return $map
}
