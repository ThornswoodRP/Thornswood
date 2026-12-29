<#
  Report-Clone.ps1

      pwsh scripts/dev/Report-Clone.ps1             on One: list this clone's worktrees, stashes and branches and hand them to GitHub
      pwsh scripts/dev/Report-Clone.ps1 -Install    on One: do that every morning, as a scheduled task of this account
      pwsh scripts/dev/Report-Clone.ps1 -Uninstall  on One: take that task off
      pwsh scripts/dev/Report-Clone.ps1 -Read       anywhere with gh, a cloud thread included: the latest report and what breaks the rules
      pwsh scripts/dev/Report-Clone.ps1 -Read -Run <id>   one report in particular

  Says what One's clone holds that only One can see: every worktree, with its
  branch, whether it has changes nobody committed and when it last changed;
  every stash; every local branch, with whether GitHub still has it and how
  far behind main it is; the folders in temp\ and worktrees\ that no worktree
  owns. The same for the engine fork inside it. Issue #3534.

  FIRST IT REMOVES WHAT HAS FINISHED (#8915). Before it reports, the
  morning run fetches with --prune and removes each worktree whose branch's
  pull request merged or was closed and that GitHub no longer has, with
  nothing changed or untracked in it and unchanged for three days, and each
  such local branch, in both clones. Pull requests land through the merge
  queue after their session has ended, so nobody else is there to do it,
  and on 13 Dec 2026 289 such worktrees had filled One's drive. A worktree
  with changes, one git cannot read (#10393), and a worktree or branch with a
  commit GitHub does not have (#10779) are kept and named. A fetched
  submodule has its own changes, history and stashes to check (#10931).
  Only the local clean-up log names the full path of an outside worktree.
  -OutFile removes nothing.

  WHY THIS EXISTS. The 25 Oct 2026 weekly review listed "One's worktrees and
  stashes" under "Could not read": a cloud thread cannot reach One, and the
  rules about them (CLAUDE.md in the private ops repo, "On the shipping
  machine"; docs/guide/how-work-moves.md,
  "No stray branches, worktrees or pull requests") were checked by nobody.
  When the Local Desk read them by hand on 26 Oct (#3534), the shared clone
  held 29 worktrees, 7 stashes and about 96 dead branches (#3537). So One
  reports them itself, and anything with gh reads the report.

  HOW IT GETS OFF ONE. The report is JSON, gzipped and in base64, handed to
  .github/workflows/clone-report.yml on main as its one input. That run
  checks it is a report and prints it between CLONE-JSON begin and end lines
  in its log, the way board-read.yml hands the board back (#3410): a log
  takes no artifact storage and GitHub keeps it 90 days. -Read finds the
  latest run that ended well and reads its log. Only gh is needed on either
  side, signed in as the person whose account runs it, and no secret is
  made or kept. The run takes a light VPS runner for a few seconds.

  WHAT -Read HOLDS IT TO, one line each under its rule:
    clone on a branch   the shared clone is on a branch; it stays detached at
                        origin/main (CLAUDE.md in the ops repo)
    stash               any stash at all; never git stash in the shared clone (#992)
    branch gone         a worktree or local branch whose branch GitHub no
                        longer has: its pull request merged or closed, so it goes
    changes left        a worktree with changes nobody committed
    not readable        a worktree git cannot read, which the morning run
                        keeps, finished or not
    folder unowned      a folder in worktrees\ that no worktree owns
    old report          the report is more than two days old, so One has
                        not sent one since; said first
  A worktree on a branch GitHub still has is listed with its age and left to
  the review to judge: lanes may be mid-run in it (CLAUDE.md in the ops
  repo).

  WHAT IT NEVER HOLDS. The repository is public (#3721), so the run's log is
  too. The report names no machine and no path on it: the clone is "clone"
  or "engine/skymp", a worktree is its path inside the clone, and one
  outside it is "outside the clone: <its folder's name>". A stash is its ref
  and time, never its message, and temp\ is a count, never its names.

  Exits: 0 sent, installed, or read with nothing against the rules; 3 read,
  with lines against them; 1 stopped, with why; 2 no report to read yet.
#>
[CmdletBinding(DefaultParameterSetName = 'Send')]
param(
    [Parameter(ParameterSetName = 'Install', Mandatory = $true)][switch]$Install,
    [Parameter(ParameterSetName = 'Uninstall', Mandatory = $true)][switch]$Uninstall,
    [Parameter(ParameterSetName = 'Read', Mandatory = $true)][switch]$Read,
    [Parameter(ParameterSetName = 'Read')][long]$Run,
    # Write the report to this file and send nothing (the harness, and a
    # look before the first send).
    [Parameter(ParameterSetName = 'Send')][string]$OutFile,
    # The clone to report; the one this script is in when unsaid.
    [Parameter(ParameterSetName = 'Send')][string]$Clone,
    # Define the functions and stop, which is how the harness loads them.
    [Parameter(ParameterSetName = 'Load', Mandatory = $true)][switch]$Load,
    [string]$GitHubRepo = 'ThornswoodRP/Thornswood'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\ops\WorkflowRun.ps1')
. (Join-Path $PSScriptRoot '..\release\LogHandBack.ps1')   # Get-GhLogFlags (#5202)

$workflow = 'clone-report.yml'
$taskName = 'Thornswood Clone Report'
# The input clone-report.yml takes, and GitHub's limit on every input of one
# run together.
$maxInput = 60000

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Die($m) { Write-Host "STOP. $m" -ForegroundColor Red; exit 1 }

# One git call in a folder; its lines, or throws with what git said.
function Invoke-Git([string]$dir, [string[]]$gitArgs) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $o = @(& git -c core.longpaths=true -C $dir @gitArgs 2>&1 | ForEach-Object { "$_" })
    $c = $LASTEXITCODE
    $ErrorActionPreference = $old
    if ($c -ne 0) { throw ("git " + ($gitArgs -join ' ') + " in $dir said: " + (($o | Select-Object -Last 2) -join ' ')) }
    return $o
}

function Get-IsoTime([DateTime]$t) { return $t.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') }

# One clone as the report holds it.
# A worktree's path as the report shows it: inside the clone, its path there;
# outside it, only its folder's name, so no path on One leaves it.
function Get-ShownPath([string]$root, [string]$p) {
    $r = [IO.Path]::GetFullPath($root).TrimEnd('\', '/')
    $f = [IO.Path]::GetFullPath($p).TrimEnd('\', '/')
    if ($f.StartsWith($r + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $f.StartsWith($r + '/', [StringComparison]::OrdinalIgnoreCase)) { return $f.Substring($r.Length + 1).Replace('\', '/') }
    return 'outside the clone: ' + (Split-Path -Leaf $f)
}

# One clone, as the report holds it. name is how the report calls it.
function Get-CloneReport([string]$dir, [string]$name = 'clone') {
    $root = (Resolve-Path -LiteralPath $dir).Path
    $head = @(Invoke-Git $root @('rev-parse', 'HEAD'))[0]
    $branch = @(Invoke-Git $root @('branch', '--show-current'))
    $branch = if ($branch.Count -and $branch[0]) { $branch[0] } else { $null }
    $main = $null
    try { $main = @(Invoke-Git $root @('rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'))[0] } catch { $main = $null }

    $worktrees = New-Object System.Collections.Generic.List[object]
    $cur = $null
    foreach ($l in @(Invoke-Git $root @('worktree', 'list', '--porcelain')) + @('')) {
        if ($l -match '^worktree (.+)$') { $cur = [ordered]@{ path = $Matches[1]; branch = $null; sha = $null; detached = $false }; continue }
        if ($null -eq $cur) { continue }
        if ($l -match '^HEAD ([0-9a-f]+)$') { $cur.sha = $Matches[1]; continue }
        if ($l -match '^branch refs/heads/(.+)$') { $cur.branch = $Matches[1]; continue }
        if ($l -eq 'detached') { $cur.detached = $true; continue }
        if ($l -eq '') {
            $p = $cur.path
            $here = (Test-Path -LiteralPath $p)
            $cur.missing = (-not $here)
            $cur.dirty = 0
            $cur.changed_at = $null
            if ($here) {
                try { $cur.dirty = @(Invoke-Git $p @('status', '--porcelain') | Where-Object { $_ }).Count } catch { $cur.dirty = -1 }
                $cur.changed_at = Get-IsoTime (Get-Item -LiteralPath $p).LastWriteTime
            }
            # The clone itself is the first entry; it is reported as the clone.
            if ([IO.Path]::GetFullPath($p).TrimEnd('\', '/') -ne [IO.Path]::GetFullPath($root).TrimEnd('\', '/')) { $worktrees.Add($cur) }
            else { $cur = $null; continue }
            # Kept for the folder check below, then shown without One's paths.
            $cur.full = [IO.Path]::GetFullPath($p).TrimEnd('\', '/').ToLowerInvariant()
            $cur.path = Get-ShownPath $root $p
            $cur = $null
        }
    }

    $stashes = @(Invoke-Git $root @('stash', 'list', '--format=%gd%x09%cI') | Where-Object { $_ } | ForEach-Object {
            $f = $_ -split "`t", 2
            [ordered]@{ ref = $f[0]; at = $f[1] }
        })
    $archived = @(Invoke-Git $root @('for-each-ref', '--format=%(refname)', 'refs/stash-archive') | Where-Object { $_ }).Count

    $branches = @(Invoke-Git $root @('for-each-ref', '--format=%(refname:short)%09%(committerdate:iso-strict)%09%(upstream:short)%09%(upstream:track)', 'refs/heads') | Where-Object { $_ } | ForEach-Object {
            $f = $_ -split "`t", 4
            $behind = $null
            if ($main) { try { $behind = [int]@(Invoke-Git $root @('rev-list', '--count', ($f[0] + '..' + $main)))[0] } catch { $behind = $null } }
            [ordered]@{ name = $f[0]; at = $f[1]; upstream = $(if ($f[2]) { $f[2] } else { $null }); gone = ($f.Count -gt 3 -and $f[3] -eq '[gone]'); behind_main = $behind }
        })

    $owned = @($worktrees | ForEach-Object { $_.full })
    foreach ($w in $worktrees) { $w.Remove('full') }
    $unowned = @()
    $wtDir = Join-Path $root 'worktrees'
    if (Test-Path -LiteralPath $wtDir) {
        $unowned = @(Get-ChildItem -LiteralPath $wtDir -Directory | Where-Object { $owned -notcontains $_.FullName.TrimEnd('\', '/').ToLowerInvariant() } | ForEach-Object {
                [ordered]@{ name = $_.Name; changed_at = (Get-IsoTime $_.LastWriteTime) } })
    }
    $temp = 0
    $tempDir = Join-Path $root 'temp'
    if (Test-Path -LiteralPath $tempDir) { $temp = @(Get-ChildItem -LiteralPath $tempDir -Force).Count }

    return [ordered]@{
        path = $name; head = $head; branch = $branch; origin_main = $main
        worktrees = $worktrees.ToArray(); stashes = $stashes; stash_archive = $archived
        branches = $branches; unowned_worktree_folders = $unowned; temp_count = $temp
    }
}

# The whole report: this clone and the engine fork in it.
function New-CloneReport([string]$dir) {
    $clones = @(Get-CloneReport $dir 'clone')
    $engine = Join-Path $dir 'engine/skymp'
    if (Test-Path -LiteralPath (Join-Path $engine '.git')) { $clones += Get-CloneReport $engine 'engine/skymp' }
    return [ordered]@{ kind = 'thornswood-clone-report'; made_at = (Get-IsoTime (Get-Date)); clones = $clones }
}

# The report as clone-report.yml's input: gzip, then base64.
function ConvertTo-Packed([string]$json) {
    $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($json)
    $ms = New-Object IO.MemoryStream
    $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionLevel]::Optimal)
    $gz.Write($bytes, 0, $bytes.Length)
    $gz.Dispose()
    return [Convert]::ToBase64String($ms.ToArray())
}

# A report from the lines of a clone-report job's log: the CLONE-JSON begin
# line gives its length and sha256, the lines after it the JSON in base64, up
# to the end line. A line may start with GitHub's timestamp. Throws, saying
# what is wrong.
function Read-ReportFromLog([string[]]$Lines) {
    $mark = 'CLONE' + '-JSON'
    $re = '^(?:\d{4}-\d\d-\d\dT[\d:.]+Z )?' + $mark + ' (.*)$'
    $begin = $null; $ended = $false; $parts = New-Object System.Text.StringBuilder
    foreach ($l in @($Lines | ForEach-Object { ([string]$_) -split "`r?`n" })) {
        $m = [regex]::Match($l.TrimEnd(), $re)
        if (-not $m.Success) { continue }
        $rest = $m.Groups[1].Value
        if ($rest -match '^begin (\d+) ([0-9a-f]{64})$') {
            if ($begin) { throw "the log has two $mark begin lines" }
            $begin = [pscustomobject]@{ Length = [long]$Matches[1]; Sha = $Matches[2] }
            continue
        }
        if (-not $begin) { continue }
        if ($rest -eq 'end') { $ended = $true; break }
        if ($rest -notmatch '^[A-Za-z0-9+/=]+$') { throw "a $mark line between begin and end is not base64" }
        [void]$parts.Append($rest)
    }
    if (-not $begin) { throw "the log has no $mark begin line" }
    if (-not $ended) { throw "the log has no $mark end line after its begin line" }
    $bytes = [Convert]::FromBase64String($parts.ToString())
    if ($bytes.Length -ne $begin.Length) { throw ("it is {0} bytes, and the begin line says {1}" -f $bytes.Length, $begin.Length) }
    $sha = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
    if ($sha -ne $begin.Sha) { throw "its sha256 is $sha, and the begin line says $($begin.Sha)" }
    return ([Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json)
}

# Every line against the rules, as an ordered table rule -> lines. now is
# when it is read.
function Find-CloneDrift($report, [DateTime]$now) {
    $out = [ordered]@{}
    foreach ($k in 'old report', 'clone on a branch', 'stash', 'branch gone', 'changes left', 'not readable', 'folder unowned') { $out[$k] = New-Object System.Collections.Generic.List[string] }
    # pwsh's ConvertFrom-Json hands an ISO time back as a DateTime already.
    $made = if ($report.made_at -is [DateTime]) { $report.made_at.ToUniversalTime() } else { [DateTime]::Parse([string]$report.made_at, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal) }
    $age = $now.ToUniversalTime() - $made
    if ($age.TotalDays -gt 2) { $out['old report'].Add(('made {0:N1} days ago, at {1}: One has sent none since' -f $age.TotalDays, $report.made_at)) }
    $first = $true
    foreach ($c in @($report.clones)) {
        if ($first -and $c.branch) { $out['clone on a branch'].Add(('{0} is on {1}' -f $c.path, $c.branch)) }
        $first = $false
        foreach ($s in @($c.stashes)) { if ($s) { $out['stash'].Add(('{0}: {1} ({2})' -f $c.path, $s.ref, $s.at)) } }
        $gone = @{}
        foreach ($b in @($c.branches)) { if ($b -and $b.gone) { $gone[[string]$b.name] = $true; $out['branch gone'].Add(('{0}: branch {1}' -f $c.path, $b.name)) } }
        foreach ($w in @($c.worktrees)) {
            if (-not $w) { continue }
            if ($w.branch -and $gone.ContainsKey([string]$w.branch)) { $out['branch gone'].Add(('{0}: worktree {1} on {2}' -f $c.path, $w.path, $w.branch)) }
            if ([int]$w.dirty -gt 0) { $out['changes left'].Add(('{0}: {1} changed file(s), last changed {2}' -f $w.path, $w.dirty, $w.changed_at)) }
            if ([int]$w.dirty -lt 0) { $out['not readable'].Add(('{0}: git status fails in it, last changed {1}' -f $w.path, $w.changed_at)) }
        }
        foreach ($u in @($c.unowned_worktree_folders)) { if ($u) { $out['folder unowned'].Add(('{0}: worktrees\{1}, last changed {2}' -f $c.path, $u.name, $u.changed_at)) } }
    }
    return $out
}

# What the report holds, a few lines a clone.
function Format-CloneReport($report) {
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add(('report made {0}' -f $report.made_at))
    foreach ($c in @($report.clones)) {
        $wt = @($c.worktrees | Where-Object { $_ })
        $br = @($c.branches | Where-Object { $_ })
        $lines.Add(('{0}: {1}, {2} worktree(s), {3} stash(es), {4} archived, {5} local branch(es) ({6} gone from GitHub), {7} unowned folder(s) in worktrees, {8} in temp' -f
                $c.path, $(if ($c.branch) { 'on ' + $c.branch } else { 'detached at ' + ([string]$c.head).Substring(0, [Math]::Min(8, ([string]$c.head).Length)) + $(if ($c.origin_main -and $c.head -eq $c.origin_main) { ' (origin/main)' } else { '' }) }),
                $wt.Count, @($c.stashes | Where-Object { $_ }).Count, $c.stash_archive, $br.Count, @($br | Where-Object { $_.gone }).Count,
                @($c.unowned_worktree_folders | Where-Object { $_ }).Count, [int]$c.temp_count))
        foreach ($w in $wt) {
            $lines.Add(('  worktree {0}: {1}, {2} changed, last changed {3}' -f $w.path, $(if ($w.branch) { $w.branch } else { 'detached' }), $w.dirty, $w.changed_at))
        }
    }
    return $lines.ToArray()
}

# ================================================= finished worktrees ===
# Every pull request lands through the merge queue, often hours after the
# session that opened it has ended, so nobody is there when it merges to
# remove its worktree and branch on One, as docs/guide/how-work-moves.md
# says (#8915). On 13 Dec 2026 One's drive was full: 655 worktrees, 289 of
# them on branches whose pull request had merged. Until then this report
# only listed them, and only those whose branch it saw gone: One's clone
# fetched without --prune, so 415 of its branches still showed GitHub's
# deleted copies as there. So the morning run fetches with --prune and
# removes what the rule says goes before it reports.

# The branches GitHub has now, as a set: from git ls-remote, one call.
# Throws when origin cannot be read, so a network failure never reads as
# "every branch is gone".
function Get-LiveHeads([string]$root) {
    $set = @{}
    foreach ($l in @(Invoke-Git $root @('ls-remote', '--heads', 'origin'))) {
        if ($l -match '^[0-9a-f]+\s+refs/heads/(.+)$') { $set[$Matches[1]] = $true }
    }
    return $set
}

# The head branches of the repository's pull requests that merged or were
# closed, each with those pull requests' numbers and last commits, from gh.
# Throws when gh fails.
function Get-FinishedHeads([string]$repo) {
    $set = @{}
    foreach ($state in 'merged', 'closed') {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $o = @(& gh pr list -R $repo --state $state --limit 100000 --json headRefName,headRefOid,number --jq '.[] | [.headRefName, .headRefOid, (.number | tostring)] | @tsv' 2>&1 | ForEach-Object { "$_" })
        $c = $LASTEXITCODE
        $ErrorActionPreference = $old
        if ($c -ne 0) { throw ("gh pr list --state $state for $repo said: " + (($o | Select-Object -Last 2) -join ' ')) }
        foreach ($l in $o) {
            $name, $oid, $number = $l -split "`t"
            if (-not $name) { continue }
            if ($oid -notmatch '^[0-9a-f]{40}$' -or $number -notmatch '^\d+$') { throw "gh pr list for $repo gave a line that is not a branch, its last commit and its number: $l" }
            $set[$name] = @($set[$name] | Where-Object { $_ }) + [pscustomobject]@{ Oid = $oid; Number = $number }
        }
    }
    return $set
}

# How many commits of a local branch GitHub does not have: none when its last
# commit is one of its pull requests' or before it, or on a branch GitHub has,
# and none for a commit whose change is in the pull request under another id,
# as after a rebase. A merge has no such id, so one that is not there counts.
# A pull request keeps its commits on GitHub after its branch is deleted; one
# this clone never fetched is fetched to compare.
function Get-UnsentCount([string]$root, [string]$branch, $pulls) {
    $tip = @(Invoke-Git $root @('rev-parse', '--verify', "refs/heads/$branch"))[0]
    if (@($pulls | Where-Object { $_.Oid -eq $tip }).Count) { return 0 }
    $least = @(Invoke-Git $root @('rev-list', $tip, '--not', '--remotes=origin')).Count
    foreach ($p in @($pulls)) {
        if (-not $least) { break }
        $here = $true
        try { Invoke-Git $root @('cat-file', '-e', ($p.Oid + '^{commit}')) | Out-Null } catch { $here = $false }
        if (-not $here) { Invoke-Git $root @('fetch', '--quiet', '--no-tags', 'origin', "refs/pull/$($p.Number)/head") | Out-Null }
        $more = @(Invoke-Git $root @('rev-list', $tip, '--not', $p.Oid, '--remotes=origin'))
        $same = @(Invoke-Git $root @('cherry', $p.Oid, $tip) | Where-Object { $_ -match '^- ' } | ForEach-Object { $_.Substring(2) })
        $least = [Math]::Min($least, @($more | Where-Object { $same -notcontains $_ }).Count)
    }
    return $least
}

# Git for Windows takes a worktree away but for its junctions (a node_modules
# that leads to another checkout's) and the folders they stand in, and ends
# well (#10393). This takes those: each link itself, never what it leads to,
# and each folder that is then empty. Returns how many other files it found,
# which stay.
function Remove-LinkLeftover([string]$folder) {
    $files = 0
    foreach ($e in @(Get-ChildItem -LiteralPath $folder -Force)) {
        if (@('Junction', 'SymbolicLink') -contains $e.LinkType) { $e.Delete(); continue }
        if ($e.PSIsContainer) { $files += Remove-LinkLeftover $e.FullName } else { $files++ }
    }
    if (-not $files) { [IO.Directory]::Delete($folder, $false) }
    return $files
}

# Older engine worktrees cloned vcpkg --shared from the primary engine's
# module. Its local origin is a lender, never proof that work was published.
function Get-BorrowedVcpkgSource([string]$dir) {
    $engine = Split-Path -Parent $dir
    $canonical = 'https://github.com/microsoft/vcpkg.git'
    $common = @(Invoke-Git $engine @('rev-parse', '--path-format=absolute', '--git-common-dir'))
    if ((Split-Path -Leaf $dir) -cne 'vcpkg' -or $common.Count -ne 1 -or
        (@(Invoke-Git $engine @('config', '-f', '.gitmodules', '--get-all', 'submodule.vcpkg.url')) -join ',') -cne $canonical) {
        throw 'cannot verify the embedded vcpkg checkout'
    }
    $lender = Join-Path ([IO.Path]::GetFullPath($common[0])) 'modules/vcpkg'
    $objects = Join-Path $lender 'objects'
    $dot = Join-Path $dir '.git'
    $local = Join-Path $dot 'objects'
    $info = Join-Path $local 'info'
    $file = Join-Path $info 'alternates'
    foreach ($path in $dot, $local, $info, $file, (Split-Path -Parent $lender), $lender, $objects) {
        if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'linked vcpkg storage' }
    }
    $origin = @(Invoke-Git $dir @('remote', 'get-url', '--all', 'origin'))
    $borrowed = @([IO.File]::ReadAllLines($file))
    if ($origin.Count -ne 1 -or $borrowed.Count -ne 1 -or
        -not [IO.Path]::IsPathFullyQualified($origin[0]) -or [IO.Path]::GetFullPath($origin[0]) -cne $lender -or
        -not [IO.Path]::IsPathFullyQualified($borrowed[0]) -or [IO.Path]::GetFullPath($borrowed[0]) -cne $objects) {
        throw 'unexpected vcpkg origin or borrowed objects'
    }
    foreach ($path in (Join-Path $dot 'info/grafts'), (Join-Path $dot 'shallow'), (Join-Path $lender 'commondir')) {
        if (Test-Path -LiteralPath $path) { throw 'cannot verify the borrowed vcpkg history' }
    }
    # No hidden work can live behind an ignore rule. The public fetch
    # writes into the borrower, so keep it away from linked object folders.
    if (@(Invoke-Git $dir @('ls-files', '--others', '--ignored', '--exclude-standard', '--directory')).Count) {
        throw 'ignored files in the embedded checkout'
    }
    foreach ($entry in @(Get-ChildItem -LiteralPath $local -Force)) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'linked object storage' }
    }
    $remote = @(Invoke-Git $lender @('remote', 'get-url', '--all', 'origin'))
    $resolved = @(Invoke-Git $dir @('ls-remote', '--get-url', $canonical))
    if ($remote.Count -ne 1 -or $remote[0] -cne $canonical -or $resolved.Count -ne 1 -or $resolved[0] -cne $canonical) {
        throw 'cannot verify the public vcpkg origin'
    }
    return $canonical
}

# A linked worktree owns its fetched modules' Git directories as well as the
# checkouts. Git refuses normal removal even when they are clean (#10931).
# Inspect every repository that would disappear, including skymp's vcpkg.
function Get-ModuleSource([string]$dir) {
    if (Test-Path -LiteralPath (Join-Path $dir '.git') -PathType Container) { return Get-BorrowedVcpkgSource $dir }
    $url = @(Invoke-Git $dir @('remote', 'get-url', 'origin'))
    # The engine used to live in the owner's fork. Never follow a URL from
    # an unknown checkout in an unattended run.
    if ($url.Count -ne 1 -or $url[0] -notmatch '^https://github\.com/((ThornswoodRP|EvilPatrick06)/skymp|microsoft/vcpkg)(\.git)?$') {
        throw 'cannot verify the submodule origin'
    }
    return $url[0]
}

function Get-ModuleRemote([string]$dir) {
    $source = Get-ModuleSource $dir
    $heads = @{}
    $tags = [hashtable]::new([StringComparer]::Ordinal)
    foreach ($l in @(Invoke-Git $dir @('ls-remote', '--refs', '--heads', '--tags', $source))) {
        if ($l -notmatch '^([a-f0-9]{40})\s+refs/(heads|tags)/(.+)$') { throw 'cannot read the published refs' }
        if ($Matches[2] -eq 'heads') { $heads[$Matches[1]] = $true }
        else { $tags[$Matches[3]] = $Matches[1] }
    }
    if (-not $heads.Count) { throw 'origin advertised no branches' }
    # A cached origin branch can be stale, and the public branch may have
    # advanced. Bring in its objects without changing any ref or FETCH_HEAD.
    $tips = @($heads.Keys)
    Invoke-Git $dir (@('fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head', '--refmap=', $source) + $tips) | Out-Null
    return @{ Heads = $tips; Tags = $tags }
}

# Check private refs only after the last network read. A new branch or
# stash can appear while we wait for another module's history.
function Assert-ModulePublished([string]$dir, $remote) {
    $tips = @($remote.Heads)
    $tags = $remote.Tags
    foreach ($l in @(Invoke-Git $dir @('for-each-ref', '--format=%(objectname) %(refname)'))) {
        if ($l -cmatch '^[a-f0-9]{40} refs/(heads|remotes)/') { continue }
        if ($l -cmatch '^([a-f0-9]{40}) refs/tags/(.+)$' -and $tags[$Matches[2]] -ceq $Matches[1]) {
            $tips += $Matches[1]
            continue
        }
        throw 'has a stash, an unpublished tag or another private ref'
    }
    # A stale tracking ref can hold a commit even after its reflog expires.
    # Also include detached commits after a checkout back to the pin.
    $missing = @(Invoke-Git $dir (@('--no-replace-objects', 'rev-list', '-1', 'HEAD', '--all', '--reflog', '--not') + $tips))
    if ($missing.Count) { throw "has a commit GitHub does not have ($($missing[0]))" }
}

# The only things allowed below modules/ are the private repositories of
# these checkouts and their parent folders. Never discard a deinitialized
# module's repository, a linked checkout or a stash along with its parent.
function Assert-ModuleLayout([string]$folder, [string[]]$expected) {
    if (-not (Test-Path -LiteralPath $folder)) { return }
    if ((Get-Item -Force -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'linked module folder' }
    foreach ($item in @(Get-ChildItem -Force -LiteralPath $folder)) {
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'unexpected file or link in module storage' }
        if ($expected -ccontains $item.FullName) { continue }
        $prefix = $item.FullName + [IO.Path]::DirectorySeparatorChar
        if (-not @($expected | Where-Object { $_.StartsWith($prefix, [StringComparison]::Ordinal) }).Count) { throw 'unaccounted submodule repository' }
        Assert-ModuleLayout $item.FullName $expected
    }
}

function Get-ModuleCheckouts([string]$dir, [string]$gitDir, [DateTime]$cutoff) {
    $storage = Join-Path $gitDir 'modules'
    $children = @()
    foreach ($l in @(Invoke-Git $dir @('ls-files', '-v', '--stage'))) {
        if ($l -cnotmatch '^H ') { throw 'index hides files or has unresolved changes' }
        if ($l -notmatch '^H 160000 ([a-f0-9]{40}) 0\s(.+)$') { continue }
        $pin = $Matches[1]
        $path = $Matches[2]
        if ($path -notmatch '^[a-z0-9_ -]+(/[a-z0-9_ -]+)*$') { throw 'unexpected submodule path' }
        $child = $dir
        foreach ($part in ($path -split '/')) {
            $child = Join-Path $child $part
            if ((Test-Path -LiteralPath $child) -and ((Get-Item -LiteralPath $child -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "$path is a link" }
        }
        $dot = Join-Path $child '.git'
        if (-not (Test-Path -LiteralPath $dot)) {
            if ((Test-Path -LiteralPath $child) -and @(Get-ChildItem -LiteralPath $child -Force).Count) { throw "$path has files without a checkout" }
            continue
        }
        $item = Get-Item -LiteralPath $dot -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "$path has separate Git storage" }
        $private = [IO.Path]::GetFullPath((Join-Path $storage $path))
        if ($item.PSIsContainer) {
            if ($path -cne 'vcpkg') { throw "$path has separate Git storage" }
            $private = $dot
        }
        $identity = @(Invoke-Git $child @('rev-parse', '--show-toplevel', '--absolute-git-dir', 'HEAD'))
        if ($identity.Count -ne 3 -or [IO.Path]::GetFullPath($identity[0]) -cne $child -or [IO.Path]::GetFullPath($identity[1]) -cne $private) { throw "$path is not this worktree's own checkout" }
        if ($identity[2] -cne $pin) { throw "$path differs from the recorded commit" }
        if (Test-Path -LiteralPath (Join-Path $private 'worktrees')) { throw "$path owns another worktree" }
        if (Test-Path -LiteralPath (Join-Path $private 'commondir')) { throw "$path shares its Git directory" }
        foreach ($file in 'HEAD', 'index') {
            if ((Get-Item -Force -LiteralPath (Join-Path $private $file)).LastWriteTimeUtc -gt $cutoff) { throw "$path was changed recently" }
        }
        if ($item.PSIsContainer) { Get-BorrowedVcpkgSource $child | Out-Null }
        else { $children += $private }
        $child
        Get-ModuleCheckouts $child $private $cutoff
    }
    Assert-ModuleLayout $storage $children
}

# Only this local log may name outside paths. Get-ShownPath also feeds
# the public report, which must never carry a machine path.
function Get-CleanupPath([string]$root, [string]$path) {
    $shown = Get-ShownPath $root $path
    if ($shown.StartsWith('outside the clone: ')) { return [IO.Path]::GetFullPath($path) }
    return $shown
}

function Get-CheckoutGitDir([string]$here) {
    $identity = @(Invoke-Git $here @('rev-parse', '--show-toplevel', '--absolute-git-dir'))
    # A shared core.worktree once pointed 46 checkouts at another folder
    # (#10778). A clean status from there proves nothing about this one.
    if ($identity.Count -ne 2 -or [IO.Path]::GetFullPath($identity[0]) -cne $here -or
        ((Get-Item -Force -LiteralPath $here).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'git is inspecting a different checkout'
    }
    return [IO.Path]::GetFullPath($identity[1])
}

function Remove-CleanWorktree([string]$root, [string]$here, [string]$gitDir, [string]$branch, [string]$tip, [datetime]$cutoff) {
    if ((Get-CheckoutGitDir $here) -cne $gitDir) { throw 'Git directory changed' }
    # A shared clone can have vcpkg/.git but no private modules folder.
    $modules = @(Get-ModuleCheckouts $here $gitDir $cutoff)
    if (-not $modules.Count) {
        # Plain removal still lets Git make its own final check.
        Invoke-Git $root @('worktree', 'remove', $here) | Out-Null
        return
    }
    # One --force is necessary even after deinit. It also turns off Git's
    # dirt check, so prove that each checkout and its private storage are
    # safe before using it. A lock still prevents removal.
    $published = @{}
    foreach ($dir in $modules) {
        try { $published[$dir] = Get-ModuleRemote $dir }
        catch { throw "$dir kept. $($_.Exception.Message)" }
    }
    foreach ($dir in $modules) {
        try { Assert-ModulePublished $dir $published[$dir] }
        catch { throw "$dir kept. $($_.Exception.Message)" }
    }
    # A file can change while Git walks the borrowed history. Inspect the
    # current checkouts and their contents after that walk.
    if ((Get-CheckoutGitDir $here) -cne $gitDir) { throw 'Git directory changed' }
    $latest = @(Get-ModuleCheckouts $here $gitDir $cutoff)
    if (Compare-Object $modules $latest -CaseSensitive) { throw 'submodule checkouts changed during the check' }
    foreach ($dir in ($modules + @($here))) {
        if (@(Invoke-Git $dir @('--no-optional-locks', 'status', '--porcelain', '--ignore-submodules=none', '--untracked-files=all')).Count) {
            throw "$dir has changes"
        }
    }
    if (@(Invoke-Git $here @('branch', '--show-current'))[0] -cne $branch -or @(Invoke-Git $here @('rev-parse', 'HEAD'))[0] -cne $tip) {
        throw 'the branch or tip changed during the check'
    }
    Invoke-Git $root @('worktree', 'remove', '--force', $here) | Out-Null
}

# Removes, in one clone, each worktree whose branch's pull request merged or
# was closed (finished) and that GitHub no longer has (not in live), with
# nothing changed or untracked in it and unchanged for quietDays (a lane may
# still be in one it touched since), then that branch; and each other local
# branch finished and not live. A worktree with changes or a commit GitHub
# does not have is kept with its branch, and named (#10779, #10931).
# Returns what it removed and what it could not, a line each.
function Remove-FinishedWork([string]$root, [hashtable]$finished, [hashtable]$live, [DateTime]$now, [int]$quietDays = 3) {
    $removed = New-Object System.Collections.Generic.List[string]
    $refused = New-Object System.Collections.Generic.List[string]
    $kept = @{}
    # The branch's commits GitHub does not have, said once: "" when none.
    $unsent = {
        param([string]$b)
        try { $n = Get-UnsentCount $root $b $finished[$b] }
        catch { return ('{0}: its commits could not be compared with GitHub''s, kept: {1}' -f $b, $_.Exception.Message) }
        if ($n) { return ('{0}: {1} commit(s) GitHub does not have, kept' -f $b, $n) }
        return ''
    }
    $cur = $null
    $trees = New-Object System.Collections.Generic.List[object]
    foreach ($l in @(Invoke-Git $root @('worktree', 'list', '--porcelain')) + @('')) {
        if ($l -match '^worktree (.+)$') { $cur = @{ path = $Matches[1]; branch = $null; sha = $null }; continue }
        if ($null -eq $cur) { continue }
        if ($l -match '^branch refs/heads/(.+)$') { $cur.branch = $Matches[1]; continue }
        if ($l -match '^HEAD ([0-9a-f]+)$') { $cur.sha = $Matches[1]; continue }
        if ($l -eq '') { $trees.Add($cur); $cur = $null }
    }
    $top = [IO.Path]::GetFullPath($root).TrimEnd('\', '/')
    foreach ($t in $trees) {
        $b = $t.branch
        if (-not $b) { continue }
        $here = [IO.Path]::GetFullPath($t.path).TrimEnd('\', '/')
        if ($here -eq $top) { $kept[$b] = $true; continue }
        if (-not $finished.ContainsKey($b) -or $live.ContainsKey($b)) { $kept[$b] = $true; continue }
        if (-not (Test-Path -LiteralPath $t.path)) {
            # Its folder is gone already: prune takes the entry away.
            continue
        }
        # What git cannot read is not known to be finished: it stays, named,
        # and the rest and the report go on (#10393).
        $shown = Get-CleanupPath $root $here
        try {
            $dirty = @(Invoke-Git $here @('--no-optional-locks', 'status', '--porcelain', '--ignore-submodules=none', '--untracked-files=normal') | Where-Object { $_ }).Count
            $gitDir = Get-CheckoutGitDir $here
        }
        catch { $kept[$b] = $true; $refused.Add(('{0}: git could not read it, kept: {1}' -f $shown, $_.Exception.Message)); continue }
        if ($dirty) { $kept[$b] = $true; $refused.Add(('{0}: {1} changed file(s), kept' -f $shown, $dirty)); continue }
        $last = @('HEAD', 'index' | ForEach-Object { Join-Path $gitDir $_ } | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc }) + @((Get-Item -LiteralPath $t.path).LastWriteTimeUtc) | Sort-Object | Select-Object -Last 1
        if (($now.ToUniversalTime() - $last).TotalDays -lt $quietDays) { $kept[$b] = $true; continue }
        $why = & $unsent $b
        if ($why) { $kept[$b] = $true; $refused.Add("${shown}: $why"); continue }
        try { Remove-CleanWorktree $root $here $gitDir $b $t.sha ($now.ToUniversalTime().AddDays(-$quietDays)) }
        catch { $kept[$b] = $true; $refused.Add(('{0}: git would not remove it: {1}' -f $shown, $_.Exception.Message)); continue }
        $removed.Add(('worktree {0} on {1}' -f $shown, $b))
        if (Test-Path -LiteralPath $t.path) {
            try {
                $files = Remove-LinkLeftover $t.path
                if ($files) { $refused.Add(('{0}: git removed the worktree and left {1} file(s) in its folder' -f $shown, $files)) }
            } catch { $refused.Add(('{0}: git removed the worktree, but not all of its folder: {1}' -f $shown, $_.Exception.Message)) }
        }
    }
    Invoke-Git $root @('worktree', 'prune') | Out-Null
    foreach ($b in @(Invoke-Git $root @('for-each-ref', '--format=%(refname:short)', 'refs/heads') | Where-Object { $_ })) {
        if ($kept.ContainsKey($b) -or -not $finished.ContainsKey($b) -or $live.ContainsKey($b)) { continue }
        $why = & $unsent $b
        if ($why) { $refused.Add($why); continue }
        # A squash merge leaves the branch looking unmerged to -d.
        try { Invoke-Git $root @('branch', '-D', $b) | Out-Null; $removed.Add("branch $b") }
        catch { $refused.Add(('branch {0}: {1}' -f $b, $_.Exception.Message)) }
    }
    return [pscustomobject]@{ Removed = $removed.ToArray(); Refused = $refused.ToArray() }
}

if ($Load) { return }

# =============================================================== read ===
if ($Read) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die 'there is no gh here to read the report with.' }
    $id = $Run
    if (-not $id) {
        $g = Get-ThornswoodGitHub "repos/$GitHubRepo/actions/workflows/$workflow/runs?status=success&per_page=1"
        if (-not $g.Body) {
            if ($g.NotFound) { Say "There is no $workflow on main yet, so One has sent no report." 'Yellow'; exit 2 }
            Die $g.Why
        }
        $runs = @($g.Body.workflow_runs)
        if (-not $runs.Count) { Say 'One has sent no report yet: pwsh scripts/dev/Report-Clone.ps1 on One sends one, and -Install sends one every morning.' 'Yellow'; exit 2 }
        $id = [long]$runs[0].id
    }
    $jobs = Get-ThornswoodGitHub "repos/$GitHubRepo/actions/runs/$id/jobs"
    if (-not $jobs.Body) { Die $jobs.Why }
    $j = @($jobs.Body.jobs)
    if ($j.Count -ne 1) { Die ("run $id has $($j.Count) jobs, not the one $workflow runs.") }
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    # The log keeps the runner's colours, which a newer gh hands over only
    # when told (Get-GhLogFlags, #5202).
    $flags = @(Get-GhLogFlags)
    $log = @(& gh api "repos/$GitHubRepo/actions/jobs/$($j[0].id)/logs" @flags 2>&1 | ForEach-Object { "$_" })
    $c = $LASTEXITCODE
    $ErrorActionPreference = $old
    if ($c -ne 0) { Die ("GitHub did not hand over run $id's log: " + ((($log | Select-Object -Last 2) -join ' ') -replace "`e", '')) }
    try { $report = Read-ReportFromLog $log } catch { Die ("run $id's log does not hold a report whole: " + $_.Exception.Message) }
    if ($report.kind -ne 'thornswood-clone-report') { Die "run $id's log holds something that is not a clone report." }
    foreach ($l in (Format-CloneReport $report)) { Say $l }
    $drift = Find-CloneDrift $report (Get-Date)
    $named = 0
    foreach ($k in $drift.Keys) {
        $lines = $drift[$k]
        if (-not $lines.Count) { Say ("  {0}: none" -f $k) 'DarkGray'; continue }
        $named += $lines.Count
        Say ("{0}: {1}" -f $k, $lines.Count) 'Yellow'
        foreach ($l in $lines) { Say "  $l" }
    }
    if ($named) { exit 3 }
    Say 'Nothing in the report is against the rules.' 'Green'
    exit 0
}

# ======================================================== the task on One ===
if ($Install -or $Uninstall) {
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { Die 'the scheduled task is for One, which is Windows.' }
    $have = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($Uninstall) {
        if ($have) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false; Say "took off the task $taskName" 'Green' } else { Say "there is no task $taskName" }
        exit 0
    }
    . (Join-Path $PSScriptRoot 'New-WindowlessAction.ps1')
    Assert-OwnShell
    $pwsh = (Get-Command pwsh -ErrorAction SilentlyContinue)
    if (-not $pwsh) { Die 'there is no pwsh here for the task to run this with.' }
    $self = (Resolve-Path -LiteralPath $PSCommandPath).Path
    $root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $self))
    # What each morning's run said, kept until the next: nobody sees it run.
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'temp') | Out-Null
    $log = Join-Path $root 'temp\clone-report.log'
    $action = New-WindowlessAction -Pwsh $pwsh.Source -Argument ('-NoProfile -NonInteractive -Command "& ''' + $self + ''' *> ''' + $log + '''"') -WorkingDirectory $root
    # Every morning, and as soon as One is on when it was off at that time.
    $trigger = New-ScheduledTaskTrigger -Daily -At '7:40 AM'
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew
    # As this account, only while it is signed in: gh's sign in is this
    # account's, and nothing here needs a password stored.
    $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
    if ($have) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false }
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Removes this clone''s finished worktrees and branches (#8915), then hands its worktrees, stashes and branches to GitHub for the weekly review (#3534). scripts\dev\Report-Clone.ps1.' | Out-Null
    Say "the task $taskName runs $self every day at 7:40 AM as $me, and when One comes on after a missed time" 'Green'
    Say '  sending the first report now' 'DarkGray'
}

# =============================================================== send ===
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Die 'there is no git here.' }
$dir = if ($Clone) { $Clone } else { Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
# Before the report, what has finished goes (#8915). -OutFile is a look
# before sending, so it changes nothing.
if (-not $OutFile) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die 'there is no gh here to read which pull requests have finished.' }
    $sets = @(@{ Dir = $dir; Repo = $GitHubRepo })
    $engineDir = Join-Path $dir 'engine/skymp'
    if (Test-Path -LiteralPath (Join-Path $engineDir '.git')) { $sets += @{ Dir = $engineDir; Repo = 'ThornswoodRP/skymp' } }
    foreach ($s in $sets) {
        try {
            Invoke-Git $s.Dir @('fetch', '--prune', '--quiet', 'origin') | Out-Null
            $done = Remove-FinishedWork $s.Dir (Get-FinishedHeads $s.Repo) (Get-LiveHeads $s.Dir) (Get-Date)
        } catch { Die ('finished work in ' + $s.Repo + ' could not be cleared: ' + $_.Exception.Message) }
        Say ('{0}: removed {1} finished worktree(s) and branch(es)' -f $s.Repo, $done.Removed.Count) 'Green'
        foreach ($l in $done.Removed) { Say "  $l" 'DarkGray' }
        foreach ($l in $done.Refused) { Say "  kept $l" 'Yellow' }
    }
}
try { $report = New-CloneReport $dir } catch { Die ('the clone could not be read: ' + $_.Exception.Message) }
$json = $report | ConvertTo-Json -Depth 8 -Compress
if ($OutFile) {
    [IO.File]::WriteAllText([IO.Path]::GetFullPath($OutFile), $json, (New-Object System.Text.UTF8Encoding $false))
    Say "written to $OutFile, and nothing sent" 'Green'
    exit 0
}
$packed = ConvertTo-Packed $json
if ($packed.Length -gt $maxInput) { Die ("the report is {0} characters packed, past the {1} GitHub takes in one run's inputs, so nothing was sent. Most of it is branches: #3537 is clearing them." -f $packed.Length, $maxInput) }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die 'there is no gh here to hand the report to GitHub with.' }
try { $started = Start-ThornswoodWorkflow -Repo $GitHubRepo -Workflow $workflow -Inputs ([ordered]@{ report = $packed }) }
catch { Die ($_.Exception.Message + '. Nothing was sent.') }
foreach ($l in (Format-CloneReport $report)) { Say $l }
Say ("sent to $workflow" + $(if ($started.Url) { ': ' + $started.Url } else { '' })) 'Green'
exit 0
