<#
.SYNOPSIS
  Moves a checkout that sits detached at origin/main, the shared clone on One, to the newest origin/main with engine\skymp at the commit it pins, or says why it cannot and moves nothing.

.DESCRIPTION
  Issue #2981. The shared clone on One (C:\Thornswood-Repo) sits detached at
  origin/main because the lanes build from it, and until this script nothing
  said how it got there: the step was the words "stays detached at
  origin/main", done by hand or by a lane with git checkout --detach
  origin/main. That never touches a submodule. So each time main's pin of
  engine\skymp moved, the clone kept the commit it had, git status showed a
  tracked change nobody made, and on 20 Oct the dev Ship refused it: the
  submodule was at cdd84651 through three pin moves (#2866, #2881, #2925),
  while main pinned b6c76e45. git pull on a branch does the same.

  So this is the move, and it does three things, refusing at the first that
  fails with one sentence and nothing moved:

    1. Fetches origin/main, and refuses when anything here would be left
       behind or carried along: a tracked change that is not a submodule
       behind its pin, a commit HEAD is on that no branch here or on GitHub
       holds, a submodule with uncommitted changes of its own, or a
       submodule at a commit no branch of the fork holds. Each of those
       would be in the reflog only, or land on the new commit unasked.
    2. Detaches at origin/main. On a branch it does not move, because git
       pull moves a branch; it only does the next step for that branch.
    3. Brings every submodule this checkout has fetched to the commit the
       checkout pins, with a fetch when the commit is not here and a git
       checkout in the submodule, which never overwrites a change. One that
       was never fetched, as in a new worktree, stays as it is: git status
       does not count it and Ship does not need it. The submodules a
       submodule has fetched of its own, the fork's vcpkg, go to the commits
       it pins in the same way, held to the same refusals.

  THE FORK'S OWN SUBMODULE (#9714). Until 21 Dec step 3 stopped at
  engine\skymp. On 20 Dec main's pin crossed the fork's move of vcpkg, so a
  run took engine\skymp along, left vcpkg at the commit before, and said all
  was well. The next run then read that as an uncommitted change in the fork
  and refused, though nobody had made one: this script had.

  IT CHANGES NO GIT CONFIG (#3046). Until 21 Oct it also set
  submodule.recurse in the clone's config, so a move by hand would take the
  submodule along. Every worktree reads that config, and in a worktree that
  never fetched engine\skymp a plain git checkout across a pin move then
  tried to fill it from a modules folder that worktree does not have, and
  stopped half moved (worktrees\claude-releases on One, 21 Oct 6:09 AM).
  The per-worktree config is no way out either: git worktree add copies the
  config.worktree of the tree it runs in into every new worktree. So the
  move is this script, which takes each submodule along itself, and Ship
  and Check-ShipReady name a submodule a move by hand left behind.
  Until 28 Dec step 3 was git submodule update, and that does write config
  (#10778): it sets core.worktree in the submodule's shared config when it is
  not there, and in a clone with extensions.worktreeConfig on it is not, since
  git keeps it in config.worktree. Every linked worktree of the fork then
  looked for its files in engine\skymp's folder, and git showed them all as
  deleted in 46 worktrees. A plain checkout in the submodule writes none.

  Then it asks what Ship asks (Fresh-Checkout.ps1) and prints the answer.

  AFTER A HISTORY REWRITE (#3684). On 30 Oct 2026 this repository's and the
  fork's histories were rewritten and force-pushed, so every commit got a new
  id. The shared clone then sat at the old main, which no branch held any
  more, and step 1 refused it with an archive branch as the way out: a
  branch that keeps the old history, the files the rewrite took out with it,
  in the clone. A commit the rewrite gave a new id is not work only this
  clone has. -RewriteMap names the rewrite's commit maps (git filter-repo's
  commit-map: a header, then one "old new" pair per line); a HEAD or a
  submodule commit that no branch holds moves on when a map gives it a new
  id that a branch here or on GitHub holds, and no archive branch is made.
  A commit no map names, or one whose new id nothing holds, is refused as
  before.

  It never deletes, resets, stashes or forces anything, and changes nothing
  outside the checkout and its submodules.

.PARAMETER RepoDir
  The checkout. The one this script is in unless said otherwise.

.PARAMETER Check
  Changes nothing: says where the checkout and its submodules are, and what
  a run would move. Exits 0 when there is nothing to move, 2 when a run would
  move something, 1 when a run would refuse.

.PARAMETER NoPause
  Exits without waiting for Enter.

.PARAMETER RewriteMap
  The commit maps of a history rewrite (#3684), one for this repository and
  one for the fork. A commit no branch holds moves on when one of them gives
  it a new id a branch holds.

.EXAMPLE
  .\scripts\release\Update-Checkout.ps1
  Moves the shared clone to the newest origin/main, engine\skymp with it.

.EXAMPLE
  .\scripts\release\Update-Checkout.ps1 -RewriteMap <ops>\issues\3684\after\commit-map.txt, <ops>\issues\3684\after\fork-commit-map.txt
  Moves a clone that was on the history before #3684's rewrite to the new main.

.EXAMPLE
  .\scripts\release\Update-Checkout.ps1 -Check
  Says what that would move, and moves nothing.
#>
[CmdletBinding()]
param(
    [string]$RepoDir,
    [switch]$Check,
    [switch]$NoPause,
    [string[]]$RewriteMap = @()
)
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\deploy\Fresh-Checkout.ps1')
if (-not $RepoDir) { $RepoDir = Split-Path -Parent (Split-Path -Parent $Here) }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Done([int]$code) { if (-not $NoPause) { [void](Read-Host 'Enter to exit') }; exit $code }
function Die($m) { Write-Host ''; Write-Host "STOP. $m Nothing was moved." -ForegroundColor Red; Write-Host ''; Done 1 }

# git with what it said kept, for the sentence a refusal prints. Under Stop,
# Windows PowerShell 5.1 turns a line git writes to stderr into a halt, so
# each call runs under Continue for itself only, judged by its exit code.
function Invoke-Git([string]$Dir, [string[]]$GitArgs) {
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & git -C $Dir @GitArgs 2>&1 | ForEach-Object { "$_" }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $old }
    return [pscustomobject]@{ Code = $code; Out = @($out | Where-Object { $_ }) }
}
function First($r) { if ($r.Out.Count) { return ([string]$r.Out[0]).Trim() } return '' }

# Whether any branch or remote branch holds the commit, so moving off it
# leaves nothing that is in the reflog only.
function Test-Held([string]$Dir, [string]$Sha) {
    $r = Invoke-Git $Dir @('for-each-ref', '--count=1', '--format=%(refname)', '--contains', $Sha, 'refs/heads', 'refs/remotes')
    return ($r.Code -eq 0 -and $r.Out.Count -gt 0)
}

# The rewrite's old id to new id, from every -RewriteMap (#3684). A map that
# cannot be read stops the run: a refusal it was meant to lift would read as
# work being lost.
$Rewritten = @{}
# pwsh -File hands "a,b" over as one string, so a comma separates maps too.
foreach ($m in @($RewriteMap | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
    if (-not (Test-Path -LiteralPath $m)) { Die "-RewriteMap $m is not there." }
    foreach ($l in [IO.File]::ReadAllLines($m)) {
        $p = $l.Trim() -split '\s+'
        if ($p.Count -eq 2 -and $p[0] -match '^[0-9a-f]{40}$' -and $p[1] -match '^[0-9a-f]{40}$') { $Rewritten[$p[0]] = $p[1] }
    }
}

# Whether a commit no branch holds was only given a new id by a history
# rewrite, the new one held: then moving off it leaves no work behind.
function Test-RewrittenHeld([string]$Dir, [string]$Sha) {
    $new = $Rewritten[$Sha]
    if (-not $new) { return '' }
    if (Test-Held $Dir $new) { return $new }
    return ''
}

# The submodules a checkout names in .gitmodules, and whether each is
# fetched here (a .git file or folder in it). Path is what git in that
# checkout calls it; Name is what a sentence here does, from the top.
function Get-Submodules([string]$Top, [string]$Under = '') {
    if (-not (Test-Path -LiteralPath (Join-Path $Top '.gitmodules'))) { return @() }
    $r = Invoke-Git $Top @('config', '--file', '.gitmodules', '--get-regexp', '^submodule\..*\.path$')
    $subs = @()
    foreach ($l in $r.Out) {
        $path = ($l -split '\s+', 2)[1]
        if (-not $path) { continue }
        $dir = Join-Path $Top $path
        $subs += [pscustomobject]@{ Path = $path; Name = $(if ($Under) { "$Under/$path" } else { $path }); Dir = $dir; Fetched = (Test-Path -LiteralPath (Join-Path $dir '.git')) }
    }
    return $subs
}

$t = Invoke-Git $RepoDir @('rev-parse', '--show-toplevel')
if ($t.Code -ne 0) { Die "$RepoDir is not a git checkout." }
$Top = [IO.Path]::GetFullPath((First $t))
$branch = First (Invoke-Git $Top @('rev-parse', '--abbrev-ref', 'HEAD'))
$detached = ($branch -eq 'HEAD')
$head = First (Invoke-Git $Top @('rev-parse', 'HEAD'))

Write-Host ''
Write-Host ('  The checkout, ' + $Top) -ForegroundColor Cyan
Say ('  ' + $(if ($detached) { 'detached at ' + (Get-FreshShort $head) } else { 'on ' + $branch + ' at ' + (Get-FreshShort $head) }))

# ---- 1. what would be left behind or carried along ---------------------------
$f = Invoke-Git $Top @('fetch', '--quiet', 'origin', 'main')
if ($f.Code -ne 0) { Die ("git fetch origin main failed (exited $($f.Code)): " + ($f.Out -join ' ') + '.') }
$main = First (Invoke-Git $Top @('rev-parse', 'refs/remotes/origin/main'))

$st = Invoke-Git $Top @('status', '--porcelain', '--untracked-files=no')
if ($st.Code -ne 0) { Die ("git status failed (exited $($st.Code)): " + ($st.Out -join ' ') + '.') }
$changed = @($st.Out | Where-Object { $_.Trim() })
$drift = @(Get-FreshSubmoduleDrift -RepoDir $Top -Lines $changed)
$driftPaths = @($drift | ForEach-Object { $_.Path })
$other = @($changed | Where-Object { $driftPaths -notcontains $_.Substring(3).Trim().Trim('"') })
if ($other.Count) {
    foreach ($o in $other | Select-Object -First 10) { Say "    $o" 'Yellow' }
    Die ("$($other.Count) tracked change(s) here that are not a submodule behind its pin. A move would carry them onto the new commit, or stop half way. " +
         'Put them on a branch in a worktree through a pull request, or put them back.')
}
if ($detached -and $head -and -not (Test-Held $Top $head)) {
    $new = Test-RewrittenHeld $Top $head
    if (-not $new) {
        Die ("HEAD is at $(Get-FreshShort $head), which no branch here or on GitHub holds, so after a move it would be in the reflog only. " +
             "git branch archive/$(Get-FreshShort $head) $head keeps it. After a history rewrite, -RewriteMap names the map that gives it its new id.")
    }
    Say "  HEAD at $(Get-FreshShort $head) is $(Get-FreshShort $new) since the history rewrite, which a branch holds, so nothing is left behind" 'DarkGray'
}

# A fetched submodule may move only when nothing in it would be left behind or
# carried along, and the same for each one it has fetched of its own. One of
# those behind its pin is not a change anybody made (#9714): step 3 moves it.
function Confirm-Submodule($s) {
    $ss = Invoke-Git $s.Dir @('status', '--porcelain', '--untracked-files=no')
    if ($ss.Code -ne 0) { Die ("git status in $($s.Name) failed (exited $($ss.Code)): " + ($ss.Out -join ' ') + '.') }
    $lines = @($ss.Out | Where-Object { $_.Trim() })
    $behind = @(Get-FreshSubmoduleDrift -RepoDir $s.Dir -Lines $lines | ForEach-Object { $_.Path })
    $mine = @($lines | Where-Object { $behind -notcontains $_.Substring(3).Trim().Trim('"') })
    if ($mine.Count) {
        foreach ($o in $mine | Select-Object -First 10) { Say "    $($s.Name): $o" 'Yellow' }
        Die ("$($s.Name) has $($mine.Count) uncommitted change(s) of its own. Commit them in the fork through a pull request, or put them back.")
    }
    $at = First (Invoke-Git $s.Dir @('rev-parse', 'HEAD'))
    if ($at -and -not (Test-Held $s.Dir $at)) {
        # The new id is fetched here or in step 3, so a map's
        # new commit is held when the fork's own branches hold it once fetched.
        $null = Invoke-Git $s.Dir @('fetch', '--quiet', 'origin')
        $new = Test-RewrittenHeld $s.Dir $at
        if (-not $new) {
            Die ("$($s.Name) is at $(Get-FreshShort $at), which no branch of the fork here or on GitHub holds, so after a move it would be in the reflog only. " +
                 "git -C $($s.Name) branch archive/$(Get-FreshShort $at) $at keeps it. After a history rewrite, -RewriteMap names the map that gives it its new id.")
        }
        Say "  $($s.Name) at $(Get-FreshShort $at) is $(Get-FreshShort $new) since the history rewrite, which a branch of the fork holds" 'DarkGray'
    }
    foreach ($n in @(Get-Submodules $s.Dir $s.Name)) { if ($n.Fetched) { Confirm-Submodule $n } }
}

$subs = @(Get-Submodules $Top)
foreach ($s in $subs) { if ($s.Fetched) { Confirm-Submodule $s } }

# ---- what a run moves -------------------------------------------------------
# One line for a fetched submodule that would go to $want, and one for each it
# has fetched of its own that would follow. Their pins are read from $want, so
# that commit is fetched when it is not here yet.
function Get-SubmoduleMoves($s, [string]$want) {
    if (-not $want) { return }
    $at = First (Invoke-Git $s.Dir @('rev-parse', 'HEAD'))
    if ($at -ne $want) { "$($s.Name) from $(Get-FreshShort $at) to the $(Get-FreshShort $want) it is pinned to" }
    $own = @(Get-Submodules $s.Dir $s.Name | Where-Object { $_.Fetched })
    if (-not $own.Count) { return }
    if ((Invoke-Git $s.Dir @('cat-file', '-e', "$want^{commit}")).Code -ne 0) { $null = Invoke-Git $s.Dir @('fetch', '--quiet', 'origin') }
    foreach ($n in $own) {
        $pin = Invoke-Git $s.Dir @('rev-parse', '--verify', '--quiet', "$($want):$($n.Path)")
        if ($pin.Code -eq 0) { Get-SubmoduleMoves $n (First $pin) }
    }
}
$moveTop = ($detached -and $head -ne $main)
$moves = @()
if ($moveTop) { $moves += "the checkout from $(Get-FreshShort $head) to origin/main at $(Get-FreshShort $main)" }
if (-not $detached) { Say "  on $branch, so not moved: git pull moves a branch. Its submodules are brought to its own pins." 'DarkGray' }
foreach ($s in $subs) {
    if (-not $s.Fetched) { Say "  $($s.Path) is not fetched in this checkout, so it stays as it is (git submodule update --init $($s.Path) fetches it)" 'DarkGray'; continue }
    $want = First (Invoke-Git $Top @('rev-parse', "$(if ($moveTop) { $main } else { 'HEAD' }):$($s.Path)"))
    $moves += @(Get-SubmoduleMoves $s $want)
}

if ($Check) {
    if (-not $moves.Count) { Say '  Nothing to move: origin/main, and every submodule at its pin.' 'Green'; Done 0 }
    Say '  A run would move:' 'Yellow'
    foreach ($m in $moves) { Say "    $m" 'Yellow' }
    Done 2
}

# ---- 2. the checkout ----------------------------------------------------------
if ($moveTop) {
    # The submodules move in step 3, one by one with their own refusals, so
    # this checkout leaves them alone whatever a config says.
    $c = Invoke-Git $Top @('-c', 'submodule.recurse=false', 'checkout', '--quiet', '--detach', $main)
    if ($c.Code -ne 0) { Die ("git checkout --detach origin/main refused (exited $($c.Code)): " + ($c.Out -join ' ') + '.') }
    Say "  moved to origin/main at $(Get-FreshShort $main)" 'Green'
}

# ---- 3. the submodules, to the commit the checkout pins ----------------------
# Each one first, then those it has fetched of its own, whose pins are the
# ones of the commit it is at by then.
function Move-Submodule([string]$In, $s, [string]$By) {
    $u = Invoke-Git $In @('rev-parse', '--verify', "HEAD:$($s.Path)")
    $want = First $u
    if ($u.Code -eq 0 -and (Invoke-Git $s.Dir @('cat-file', '-e', "$want^{commit}")).Code -ne 0) {
        $u = Invoke-Git $s.Dir @('fetch', '--quiet', 'origin')
        # A pin no branch holds is not in that fetch, and GitHub gives it by id.
        if ($u.Code -eq 0 -and (Invoke-Git $s.Dir @('cat-file', '-e', "$want^{commit}")).Code -ne 0) { $u = Invoke-Git $s.Dir @('fetch', '--quiet', 'origin', $want) }
    }
    if ($u.Code -eq 0) { $u = Invoke-Git $s.Dir @('-c', 'submodule.recurse=false', 'checkout', '--quiet', '--detach', $want) }
    if ($u.Code -ne 0) {
        Write-Host ''
        Write-Host ("STOP. $($s.Name) did not follow (git exited $($u.Code)): " + ($u.Out -join ' ') + '. git changed nothing in it; ' +
            $(if ($moveTop) { "the checkout itself is at origin/main $(Get-FreshShort $main)." } else { 'the checkout itself did not move.' })) -ForegroundColor Red
        Write-Host ''
        Done 1
    }
    Say ("  $($s.Name) at " + (Get-FreshShort (First (Invoke-Git $s.Dir @('rev-parse', 'HEAD')))) + ", the commit $By pins") 'Green'
    foreach ($n in @(Get-Submodules $s.Dir $s.Name)) { if ($n.Fetched) { Move-Submodule $s.Dir $n $s.Name } }
}
foreach ($s in $subs) { if ($s.Fetched) { Move-Submodule $Top $s 'the checkout' } }

# ---- what Ship will say ------------------------------------------------------
$fresh = Get-FreshCheckoutState -RepoDir $Top -NoFetch -AnyBranch:(-not $detached)
if (-not $fresh.Ok) { Write-Host ''; Write-Host ('STOP. Ship would still refuse: ' + $fresh.Message + '.') -ForegroundColor Red; Write-Host ''; Done 1 }
Say ('  ' + $fresh.Message + ', as Ship takes it') 'Green'
Done 0
