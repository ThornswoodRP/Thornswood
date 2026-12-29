<#
  HotfixCommit.ps1

  The commit a hotfix is built from (#9810): what the live server runs plus
  one or more fixes already merged to main, and nothing else. Dot-sourced;
  defines functions and nothing else. ASCII, and PowerShell 7, on GitHub's
  runner and on the box. tests\test-9810-hotfix.ps1 drives every function
  against repositories of its own.

      . ./scripts/release/HotfixCommit.ps1
      New-HotfixCommit -Live <sha> -Main <sha> -Fix <sha>[,<sha>] [-RepoDir .]
          makes the commits and returns the last one, the commit to build
      Read-HotfixCommit -Commit <sha> [-RepoDir .]
          what its messages say: Base, BaseTime, Live, Main, Fixes
      Get-HotfixCommitProblem -Commit <sha> -MainRef <ref> [-RepoDir .]
          '' when it is exactly that, worked out again from main's own
          commits; otherwise why not
      Receive-HotfixCommit -Commit <sha> [-RepoDir .]
          the same, into a checkout that has neither: fetches the commit and
          as much of main as the look needs from origin first

  WHAT IT IS MADE OF. On the commit the live build was made from, in order:
    1. one commit that takes main's .github/workflows and changes no other
       file. GitHub runs what a Deployment's status starts from the workflow
       files of the Deployment's own commit, so without this the live build's
       older promote-on-dev.yml would decide what a hotfix's success starts,
       and its API refuses a run's own token a tag on a commit whose workflow
       files are not main's (#5398). No workflow is in what a build ships;
    2. one commit for each fix, the change its merge made on main, put on by
       git's own three-way merge, with its title, writer and both dates kept. The
       title keeps its pull request's (#N), which is what the release notes
       are read from; the date keeps the launcher's number
       (LauncherVersion.ps1) the one main gives the same change.
  Older live builds still ship a tracked game/gamemode.js. When the fix
  carries only parts, the merge and its independent replay both rebuild
  that one file from the merged parts with the trusted release builder.
  A fix that does not go on cleanly stops it and names the files: it needs
  something else main has and the live build does not, so main's next build
  carries it.

  WHY IT CAN BE CHECKED. Every commit says in its message which commit of
  main it was taken from, and the same three-way merge gives the same files
  wherever it is done. So whoever is asked to trust the commit (the box
  before it builds the content of it, promote-main.yml before Patrick is
  asked) works each step out again from main's commits and holds the files to
  it, and takes nobody's word: a commit with one more change in it is refused.

  A HOTFIX ON A HOTFIX. The live build may be a hotfix itself. The new one
  then stands on it, so it carries that one's fixes too, and it is checked all
  the way down to the first commit that is main's own.
#>

$script:HotfixFlows = '.github/workflows'

# git, its output lines and its exit code. -In is given to it as its input,
# and -Env set for this call alone.
function Invoke-HotfixGit {
  param([string]$RepoDir, [string[]]$Words, [string]$In = $null, [hashtable]$Env = @{})
  $si = New-Object Diagnostics.ProcessStartInfo
  $si.FileName = (Get-Command git -CommandType Application | Select-Object -First 1).Source
  foreach ($w in @('-C', $RepoDir) + $Words) { $si.ArgumentList.Add($w) }
  $si.UseShellExecute = $false
  $si.CreateNoWindow = $true
  $si.RedirectStandardInput = $true
  $si.RedirectStandardOutput = $true
  $si.RedirectStandardError = $true
  $utf8 = New-Object Text.UTF8Encoding($false)
  $si.StandardInputEncoding = $utf8
  $si.StandardOutputEncoding = $utf8
  $si.StandardErrorEncoding = $utf8
  foreach ($k in $Env.Keys) { $si.Environment[$k] = [string]$Env[$k] }
  $p = [Diagnostics.Process]::Start($si)
  $errs = $p.StandardError.ReadToEndAsync()
  $outs = $p.StandardOutput.ReadToEndAsync()
  if ($In) { $p.StandardInput.Write($In) }
  $p.StandardInput.Close()
  $p.WaitForExit()
  return [pscustomobject]@{ Code = $p.ExitCode; Text = $outs.Result; Err = $errs.Result.Trim() }
}

function Read-HotfixGit {
  param([string]$RepoDir, [string[]]$Words, [string]$In = $null, [hashtable]$Env = @{})
  $r = Invoke-HotfixGit -RepoDir $RepoDir -Words $Words -In $In -Env $Env
  if ($r.Code -ne 0) { throw ("git $($Words[0]) ended $($r.Code): " + $(if ($r.Err) { $r.Err } else { $r.Text.Trim() })) }
  return $r.Text.TrimEnd("`r", "`n")
}

# The tree of $Tree with .github/workflows as $Flows (a commit or a tree)
# has it, and every other file as it was.
function Get-HotfixTreeWithFlows {
  param([string]$RepoDir, [string]$Tree, [string]$Flows)
  $index = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('Thornswood-hotfix-index-' + [Guid]::NewGuid().ToString('N'))
  $e = @{ GIT_INDEX_FILE = $index }
  try {
    $null = Read-HotfixGit $RepoDir @('read-tree', $Tree) -Env $e
    # Its own workflow files out, by mode 0, then the others in: the index
    # alone, never the checkout's files.
    $of = { param($t) @((Read-HotfixGit $RepoDir @('ls-tree', '-r', $t, '--', ($script:HotfixFlows + '/'))) -split "`r?`n" | Where-Object { $_ }) }
    $lines = @(& $of $Tree | ForEach-Object { '0 ' + ('0' * 40) + "`t" + ($_ -split "`t", 2)[1] }) + @(& $of $Flows)
    if ($lines.Count) { $null = Read-HotfixGit $RepoDir @('update-index', '--index-info') -In (($lines -join "`n") + "`n") -Env $e }
    return (Read-HotfixGit $RepoDir @('write-tree') -Env $e)
  } finally { Remove-Item -LiteralPath $index -Force -ErrorAction SilentlyContinue }
}

# A pre-#5348 release copies the tracked file. A newer fix only changes
# source parts. Use the same builder as the deploy artifact on the merged
# tree so a later change that is on main alone cannot reach this release.
function Get-HotfixGamemodeTree {
  param([string]$RepoDir, [string]$On, [string]$Tree, [string]$Was, [string]$Now)
  $file = 'game/gamemode.js'
  $entry = Read-HotfixGit $RepoDir @('ls-tree', $Tree, '--', $file)
  if (-not $entry) { return $Tree }
  if (Read-HotfixGit $RepoDir @('ls-tree', $Now, '--', $file)) { return $Tree }
  if (Read-HotfixGit $RepoDir @('ls-tree', $Was, '--', $file)) { return $Tree }
  if (-not (Read-HotfixGit $RepoDir @('diff', '--name-only', $On, $Tree, '--', 'game/gamemode/'))) { return $Tree }
  if ($entry -cnotmatch '^100644 blob ') { throw 'The tracked gamemode must be a regular file.' }

  . (Join-Path $PSScriptRoot '..\deploy\Artifact.ps1')
  Initialize-ThornswoodArtifactType
  $git = (Get-Command git -CommandType Application | Select-Object -First 1).Source
  $index = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') ('Thornswood-hotfix-index-' + [Guid]::NewGuid().ToString('N'))
  $e = @{ GIT_INDEX_FILE = $index }
  try {
    $built = Get-ThornswoodArtifactGamemode -RepoDir $RepoDir -Commit $Tree -Git $git -OutDir (Split-Path -Parent $index)
    # The builder writes UTF-8. Preserve every line break, including the last.
    $text = [Text.UTF8Encoding]::new($false, $true).GetString($built)
    $blob = Read-HotfixGit $RepoDir @('hash-object', '-w', '--stdin') -In $text
    $null = Read-HotfixGit $RepoDir @('read-tree', $Tree) -Env $e
    $null = Read-HotfixGit $RepoDir @('update-index', '--cacheinfo', "100644,$blob,$file") -Env $e
    return (Read-HotfixGit $RepoDir @('write-tree') -Env $e)
  } finally { Remove-Item -LiteralPath $index -Force -ErrorAction SilentlyContinue }
}

# A commit that only stands for a tree while git merges it. Nothing names it
# afterwards.
function New-HotfixStandIn {
  param([string]$RepoDir, [string]$Tree, [string]$Parent = '')
  $who = @{
    GIT_AUTHOR_NAME = 'x'; GIT_AUTHOR_EMAIL = 'x@thornswood.invalid'; GIT_AUTHOR_DATE = '1700000000 +0000'
    GIT_COMMITTER_NAME = 'x'; GIT_COMMITTER_EMAIL = 'x@thornswood.invalid'; GIT_COMMITTER_DATE = '1700000000 +0000'
  }
  $words = @('commit-tree', $Tree, '-m', 'x')
  if ($Parent) { $words += @('-p', $Parent) }
  return (Read-HotfixGit $RepoDir $words -Env $who)
}

# The tree $On has once $Fix, one merge of main, is put on it: the change
# between $Fix's parent and $Fix, merged by git over $On. The workflow files
# take no part, since $On has main's already. Throws when it does not go on.
function Get-HotfixTree {
  param([string]$RepoDir, [string]$On, [string]$Fix)
  $flows = $On + ':' + $script:HotfixFlows
  $was = Get-HotfixTreeWithFlows $RepoDir ($Fix + '^1') $On
  $now = Get-HotfixTreeWithFlows $RepoDir $Fix $On
  $mine = Read-HotfixGit $RepoDir @('rev-parse', '--verify', ($On + '^{tree}'))
  if ($was -eq $now) { throw "$(Get-HotfixTitle $RepoDir $Fix) changes nothing but workflow files, and no workflow is in what Main runs" }
  $base = New-HotfixStandIn $RepoDir $was
  $ours = New-HotfixStandIn $RepoDir $mine $base
  $theirs = New-HotfixStandIn $RepoDir $now $base
  # Said here, not read from the machine's settings, so every machine merges
  # the same way.
  $r = Invoke-HotfixGit $RepoDir @('-c', 'merge.renames=true', '-c', 'merge.directoryRenames=false', '-c', 'merge.renormalize=false', '-c', 'merge.conflictStyle=merge',
    'merge-tree', '--write-tree', '--name-only', '--no-messages', $ours, $theirs)
  $lines = @($r.Text -split "`r?`n" | Where-Object { $_ })
  if ($r.Code -eq 1) {
    $files = @($lines | Select-Object -Skip 1 -Unique)
    throw ("$(Get-HotfixTitle $RepoDir $Fix) does not go on the live build by itself: it changes lines the live build does not have as main has them, in " +
      ((@($files | Select-Object -First 8)) -join ', ') + $(if ($files.Count -gt 8) { " and $($files.Count - 8) more" } else { '' }) +
      '. It stands on another change main has since the live build, so it goes to Main with the next build')
  }
  if ($r.Code -ne 0 -or $lines.Count -lt 1 -or $lines[0] -notmatch '^[0-9a-f]{40}$') { throw "git merge-tree ended $($r.Code): $($r.Err)" }
  if ($lines[0] -eq $mine) { throw "$(Get-HotfixTitle $RepoDir $Fix) is in the live build already" }
  return (Get-HotfixGamemodeTree $RepoDir $mine $lines[0] $was $now)
}

function Get-HotfixTitle {
  param([string]$RepoDir, [string]$Commit)
  return (Read-HotfixGit $RepoDir @('log', '-1', '--format=%s', $Commit))
}

function Test-HotfixAncestor {
  param([string]$RepoDir, [string]$Commit, [string]$Of)
  $r = Invoke-HotfixGit $RepoDir @('merge-base', '--is-ancestor', $Commit, $Of)
  if ($r.Code -gt 1) { throw "git merge-base ended $($r.Code): $($r.Err)" }
  return ($r.Code -eq 0)
}

# What a hotfix commit's own message says it is, or $null for a commit that
# is not one of these. The first step's words are
#   Hotfix on <live, 12>: main's workflow files
#   Hotfix-Live: <commit>    what the live server ran
#   Hotfix-Flows: <commit>   the commit of main the workflow files are from
#   Hotfix-Base: <commit> <time>   the newest commit under it that is main's
# and each fix's end in
#   Hotfix-Fix: <commit>     the merge on main the change is from
#   Hotfix-Base: <commit> <time>
function Read-HotfixStep {
  param([string]$RepoDir, [string]$Commit)
  $msg = Read-HotfixGit $RepoDir @('log', '-1', '--format=%B', $Commit)
  # Only the last lines count: a title or a body cannot say it for them.
  $tail = [ordered]@{}
  $last = [string[]]@(@($msg.TrimEnd() -split "`r?`n") | Select-Object -Last 4)
  [Array]::Reverse($last)
  foreach ($l in $last) {
    if ($l -cnotmatch '^Hotfix-(Live|Flows|Fix|Base): ([0-9a-f]{40})(?: (\d{1,12}))?$') { break }
    $tail[$Matches[1]] = $Matches[2]
    if ($Matches[1] -ceq 'Base') { $tail['Time'] = [string]$Matches[3] }
  }
  if (-not $tail['Base'] -or -not $tail['Time']) { return $null }
  if ($tail['Fix'] -and -not $tail['Live'] -and -not $tail['Flows']) { return [pscustomobject]@{ Kind = 'fix'; Fix = $tail['Fix']; Live = ''; Flows = ''; Base = $tail['Base']; BaseTime = [long]$tail['Time'] } }
  if ($tail['Live'] -and $tail['Flows'] -and -not $tail['Fix']) { return [pscustomobject]@{ Kind = 'flows'; Fix = ''; Live = $tail['Live']; Flows = $tail['Flows']; Base = $tail['Base']; BaseTime = [long]$tail['Time'] } }
  return $null
}

function New-HotfixCommit {
  param([Parameter(Mandatory = $true)][string]$Live, [Parameter(Mandatory = $true)][string]$Main,
        [Parameter(Mandatory = $true)][string[]]$Fix, [string]$RepoDir = '.')
  foreach ($c in @($Live, $Main) + $Fix) { if ($c -cnotmatch '^[0-9a-f]{40}$') { throw "'$c' is not a full commit" } }
  if (@($Fix | Select-Object -Unique).Count -ne $Fix.Count) { throw 'the same fix is named twice' }
  # What the live build stands on: a commit of main, or a hotfix, whose own
  # words name the one under it.
  $step = Read-HotfixStep $RepoDir $Live
  if (Test-HotfixAncestor $RepoDir $Live $Main) {
    $base = $Live
    $time = Read-HotfixGit $RepoDir @('log', '-1', '--format=%ct', $Live)
  } elseif ($step) {
    $why = Get-HotfixCommitProblem -Commit $Live -MainRef $Main -RepoDir $RepoDir
    if ($why) { throw "the live build's commit is not main's and is no hotfix either: $why" }
    $base = $step.Base; $time = [string]$step.BaseTime
  } else { throw "the live build's commit, $Live, is neither on main nor a hotfix" }
  # In the order main took them, whatever order they were named in.
  $order = @((Read-HotfixGit $RepoDir @('rev-list', '--first-parent', '--reverse', $Main)) -split "`r?`n")
  $at = @{}
  for ($i = 0; $i -lt $order.Count; $i++) { $at[$order[$i]] = $i }
  foreach ($f in $Fix) {
    if (-not $at.ContainsKey($f)) { throw "$f is not one of main's merges" }
    if (Test-HotfixAncestor $RepoDir $f $Live) { throw "$(Get-HotfixTitle $RepoDir $f) is in the live build already" }
  }
  $carried = if ($step) { @((Read-HotfixCommit -Commit $Live -RepoDir $RepoDir).Fixes) } else { @() }
  foreach ($f in $Fix) { if ($carried -ccontains $f) { throw "$(Get-HotfixTitle $RepoDir $f) is in the live build already, which is a hotfix with it" } }
  $sorted = @($Fix | Sort-Object { $at[$_] })

  # Made by the workflow, not by a person; each fix keeps its writer.
  $made = @{ GIT_COMMITTER_NAME = 'github-actions[bot]'; GIT_COMMITTER_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com' }
  $baseLine = "Hotfix-Base: $base $time"
  $when = Read-HotfixGit $RepoDir @('log', '-1', '--format=%ct +0000', $Live)
  $tree = Get-HotfixTreeWithFlows $RepoDir $Live $Main
  $msg = "Hotfix on $($Live.Substring(0, 12)): main's workflow files`n`nHotfix-Live: $Live`nHotfix-Flows: $Main`n$baseLine`n"
  $on = Read-HotfixGit $RepoDir @('commit-tree', $tree, '-p', $Live, '-F', '-') -In $msg -Env ($made + @{
      GIT_AUTHOR_NAME = $made.GIT_COMMITTER_NAME; GIT_AUTHOR_EMAIL = $made.GIT_COMMITTER_EMAIL; GIT_AUTHOR_DATE = $when; GIT_COMMITTER_DATE = $when })
  foreach ($f in $sorted) {
    $tree = Get-HotfixTree $RepoDir $on $f
    $of = (Read-HotfixGit $RepoDir @('log', '-1', '--format=%an%x00%ae%x00%ad%x00%cd', '--date=raw', $f)) -split "`0"
    $body = (Read-HotfixGit $RepoDir @('log', '-1', '--format=%B', $f)).TrimEnd()
    $on = Read-HotfixGit $RepoDir @('commit-tree', $tree, '-p', $on, '-F', '-') -In ($body + "`n`nHotfix-Fix: $f`n$baseLine`n") -Env ($made + @{
        GIT_AUTHOR_NAME = $of[0]; GIT_AUTHOR_EMAIL = $of[1]; GIT_AUTHOR_DATE = $of[2]; GIT_COMMITTER_DATE = $of[3] })
  }
  return $on
}

# What a hotfix commit is made of, read down from its messages: Live, what
# the live server ran when it was made; Main, where its workflow files are
# from; Fixes, every fix it carries, a hotfix's under it too, oldest first;
# Base and BaseTime, the newest commit under it that is main's own. Throws
# for a commit that is not one.
function Read-HotfixCommit {
  param([Parameter(Mandatory = $true)][string]$Commit, [string]$RepoDir = '.')
  $fixes = New-Object System.Collections.Generic.List[string]
  $live = ''; $main = ''
  $at = $Commit
  $top = Read-HotfixStep $RepoDir $at
  if (-not $top -or $top.Kind -ne 'fix') { throw "$Commit is not a hotfix commit" }
  while ($at -cne $top.Base) {
    $s = Read-HotfixStep $RepoDir $at
    if (-not $s -or $s.Base -cne $top.Base -or $s.BaseTime -ne $top.BaseTime) { throw "$at, under the hotfix $Commit, is not a step of one" }
    if ($s.Kind -eq 'fix') { $fixes.Insert(0, $s.Fix) }
    elseif (-not $live) { $live = $s.Live; $main = $s.Flows }
    $p = @((Read-HotfixGit $RepoDir @('log', '-1', '--format=%P', $at)) -split ' ' | Where-Object { $_ })
    if ($p.Count -ne 1) { throw "$at, under the hotfix $Commit, has $($p.Count) parents, not one" }
    $at = $p[0]
  }
  return [pscustomobject]@{ Live = $live; Main = $main; Fixes = $fixes.ToArray(); Base = $top.Base; BaseTime = $top.BaseTime }
}

# '' when $Commit is what a hotfix is: every step from it down to a commit
# of main holds exactly the files that step gives when it is worked out again
# from main's own commits. Otherwise why not, as a sentence.
function Get-HotfixCommitProblem {
  param([Parameter(Mandatory = $true)][string]$Commit, [Parameter(Mandatory = $true)][string]$MainRef, [string]$RepoDir = '.')
  try {
    $read = Read-HotfixCommit -Commit $Commit -RepoDir $RepoDir
    if (-not (Test-HotfixAncestor $RepoDir $read.Base $MainRef)) { return "it stands on $($read.Base), which is not on main" }
    $at = $Commit
    $above = 'top'
    while ($at -cne $read.Base) {
      $s = Read-HotfixStep $RepoDir $at
      $under = Read-HotfixGit $RepoDir @('log', '-1', '--format=%P', $at)
      $have = Read-HotfixGit $RepoDir @('rev-parse', '--verify', ($at + '^{tree}'))
      if ($s.Kind -eq 'fix') {
        if (-not (Test-HotfixAncestor $RepoDir $s.Fix $MainRef)) { return "it carries $($s.Fix), which is not on main" }
        $want = Get-HotfixTree $RepoDir $under $s.Fix
        $what = "main's $($s.Fix.Substring(0, 12)) put on it"
      } else {
        if ($above -ne 'fix') { return "its step $at carries no fix" }
        if (-not (Test-HotfixAncestor $RepoDir $s.Flows $MainRef)) { return "its workflow files are from $($s.Flows), which is not on main" }
        if ($s.Live -cne $under) { return "its step $at says it stands on $($s.Live) and stands on $under" }
        $want = Get-HotfixTreeWithFlows $RepoDir $under $s.Flows
        $what = "main's workflow files of $($s.Flows.Substring(0, 12))"
      }
      if ($have -cne $want) { return "its step $($at.Substring(0, 12)) holds other files than $what gives" }
      $above = $s.Kind
      $at = $under
    }
    if ($above -ne 'flows') { return 'it does not begin with main''s workflow files' }
    return ''
  } catch { return $_.Exception.Message }
}

# '' when $Commit, fetched from origin with main, is what a hotfix is;
# otherwise why not. For a checkout one commit deep: the box's, and
# promote-main.yml's.
#
# The commit alone first: its own words say how old the live build it stands
# on is, and main is fetched back to there, no further. The words are trusted
# for nothing else. Neither fetch names a ref to write: git asks for nothing
# about a ref that is already where it would be put, so a second fetch into
# the same name would leave the commit without the ones under it.
function Receive-HotfixCommit {
  param([Parameter(Mandatory = $true)][string]$Commit, [string]$RepoDir = '.')
  if ($Commit -cnotmatch '^[0-9a-f]{40}$') { return "'$Commit' is not a full commit" }
  try {
    $null = Read-HotfixGit $RepoDir @('fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', $Commit)
    $step = Read-HotfixStep $RepoDir $Commit
    if (-not $step -or $step.Kind -cne 'fix') { return 'it does not say it is a hotfix' }
    # A day more than the live build's own commit, which must be among them.
    $since = [DateTimeOffset]::FromUnixTimeSeconds($step.BaseTime).AddDays(-1).ToString('yyyy-MM-ddTHH:mm:ssZ')
    $null = Read-HotfixGit $RepoDir @('fetch', '--quiet', "--shallow-since=$since", '--no-tags', 'origin', 'refs/heads/main', $Commit)
    $main = Read-HotfixGit $RepoDir @('rev-parse', '--verify', 'FETCH_HEAD^{commit}')
  } catch { return $_.Exception.Message }
  return (Get-HotfixCommitProblem -Commit $Commit -MainRef $main -RepoDir $RepoDir)
}
