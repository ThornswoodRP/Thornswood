<#
  test-3534-clone-report.ps1

      pwsh -NoProfile -File .\tests\test-3534-clone-report.ps1

  WHY THIS EXISTS. Issue #3534. The weekly review could not read One's
  worktrees and stashes, and when the Local Desk read them by hand on 26 Oct
  2026 the shared clone held 29 worktrees, 7 stashes and about 96 dead
  branches (#3537). scripts\dev\Report-Clone.ps1 on One reports them through
  .github\workflows\clone-report.yml's log, and -Read reads them anywhere.

  What it checks:
    1. clone-report.yml: started by hand only, with one report input; its
       token has no permissions; on GitHub's runner once public (a VPS
       runner only while private), main only, with a timeout; the report
       through the environment, nothing pasted into the script; no checkout
       and no action;
    2. the report, from a scratch clone made here with a bare origin: the
       clone detached, a worktree on a branch GitHub no longer has, one with
       changes nobody committed, one on a branch still there, a stash, an
       archived stash, a folder in worktrees\ no worktree owns and one in
       temp\; each is in the report as it is;
    3. the rules: the stash, the gone branch (the branch and its worktree),
       the changes left, the unowned folder and an old report are each named,
       and the worktree on a live branch and a fresh report are not; a clone
       on a branch is named;
    4. the hand-back: the report packed as Report-Clone.ps1 packs it, put
       through clone-report.yml's own step lifted out and run here, and read
       back with Read-ReportFromLog, with and without GitHub's timestamps,
       is the same report; a changed line, a missing end line and an input
       that is not a clone report are each refused;
    5. -Read against a stand-in gh: the newest run that ended well, exit 3
       with what breaks the rules, and exit 2 when there is no run yet;
    6. finished work goes (#8915): a worktree whose pull request finished
       and whose branch GitHub deleted goes with its branch once it has been
       quiet three days, and a finished branch with no worktree goes; one
       with changes nobody committed, one on a branch GitHub still has, a
       branch with no pull request, a detached worktree and the clone stay;
       a worktree git cannot read (#10393) stays, named by the run and by
       the rules, and the rest goes on; one with a commit GitHub does not
       have (#10779) stays, named, and one whose commits its pull request has,
       under other ids or never fetched here, goes; one with a node_modules
       that leads to another folder goes whole, and that folder stays as it
       was; an origin that cannot be read stops
       it; the morning send fetches
       with --prune and removes before it reports, in the engine fork too,
       and -OutFile removes nothing.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$script = Join-Path $repo 'scripts/dev/Report-Clone.ps1'
$wf = Join-Path $repo '.github/workflows/clone-report.yml'
foreach ($p in $script, $wf) { Yes ((Split-Path -Leaf $p) + ' is there') (Test-Path -LiteralPath $p) }
if (-not (Test-Path -LiteralPath $script) -or -not (Test-Path -LiteralPath $wf)) { Done }
$e = $null
[void][System.Management.Automation.Language.Parser]::ParseFile($script, [ref]$null, [ref]$e)
Yes 'Report-Clone.ps1 parses' (@($e).Count -eq 0)

# ---- 1. the workflow -----------------------------------------------------------
Write-Host ''; Write-Host 'the workflow'
$y = [IO.File]::ReadAllText($wf) -replace "`r`n", "`n"
$code = (@($y -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n")
$on = [regex]::Match($code, '(?ms)^on:\n(.*?)^\S').Groups[1].Value
Yes 'started by hand only' ($on -match '(?m)^  workflow_dispatch:' -and @([regex]::Matches($on, '(?m)^  \S')).Count -eq 1)
Yes '  with one required string input, report' ($on -match '(?ms)inputs:\n\s+report:\n\s+description:[^\n]*\n\s+required: true\n\s+type: string\s*$')
Yes 'its token is given no permissions' ($code -match '(?m)^permissions:\s*\{\}\s*$' -and $code -notmatch '(?m)^\s+permissions:')
Yes 'on GitHub''s Windows runner (#4983), with a timeout' ($code.Contains("    runs-on: windows-latest`n") -and $code -match '(?m)^    timeout-minutes: \d+$')
Yes '  and main only' ($code -match "(?m)^    if: github\.ref == 'refs/heads/main'$")
Yes 'no checkout, no action, no environment, no secret' ($code -notmatch 'uses:' -and $code -notmatch '(?m)^\s+environment:' -and $code -notmatch 'secrets\.')
Yes 'the report comes in through the environment' ($code.Contains('CLONE_REPORT: ${{ inputs.report }}'))
$step = [regex]::Match($code, '(?ms)- name: Check the report and print it\n.*?run: \|\n(.*)$').Groups[1].Value
Yes '  and nothing is pasted into the script' ($step.Length -gt 0 -and $step -notmatch '\$\{\{')
$stepScript = (@($step -split "`n" | ForEach-Object { $_ -replace '^          ', '' }) -join "`n")

# ---- 2. the report -------------------------------------------------------------------
Write-Host ''; Write-Host 'the report'
. $script -Load
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-3534c-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
function G([string]$Where) { $o = @(& git -C $Where @args 2>&1 | ForEach-Object { "$_" }); if ($LASTEXITCODE -ne 0) { throw ("git " + ($args -join ' ') + ': ' + ($o -join ' ')) }; return $o }
try {
    $origin = Join-Path $tmp 'origin.git'
    $clone = Join-Path $tmp 'clone'
    G $tmp init -q --bare $origin | Out-Null
    G $tmp init -q -b main $clone | Out-Null
    G $clone config user.email t@example.com | Out-Null
    G $clone config user.name t | Out-Null
    G $clone config commit.gpgsign false | Out-Null
    [IO.File]::WriteAllText((Join-Path $clone 'a.txt'), 'one')
    G $clone add a.txt | Out-Null
    G $clone commit -q -m one | Out-Null
    G $clone remote add origin $origin | Out-Null
    G $clone push -q origin main | Out-Null
    foreach ($b in 'claude/merged', 'claude/live') { G $clone branch $b | Out-Null; G $clone push -q -u origin $b | Out-Null }
    G $clone fetch -q origin | Out-Null
    # GitHub deleted claude/merged after its pull request merged.
    G $origin branch -D claude/merged | Out-Null
    G $clone fetch -q --prune origin | Out-Null
    G $clone worktree add -q (Join-Path $clone 'worktrees/claude-merged') claude/merged | Out-Null
    G $clone worktree add -q (Join-Path $clone 'worktrees/claude-live') claude/live | Out-Null
    G $clone worktree add -q --detach (Join-Path $clone 'worktrees/scratch') | Out-Null
    [IO.File]::WriteAllText((Join-Path $clone 'worktrees/scratch/b.txt'), 'nobody committed this')
    [IO.File]::WriteAllText((Join-Path $clone 'a.txt'), 'two')
    G $clone stash push -q -m 'wip before main refresh' | Out-Null
    $stashSha = @(G $clone rev-parse 'stash@{0}')[0]
    G $clone update-ref refs/stash-archive/one $stashSha | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $clone 'worktrees/left-behind') | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $clone 'temp/private-temp-fixture-2573') -Force | Out-Null
    G $clone checkout -q --detach origin/main | Out-Null

    $out = Join-Path $tmp 'report.json'
    $o = @(& $script -Clone $clone -OutFile $out 6>&1 2>&1 | ForEach-Object { "$_" })
    Yes ("-OutFile writes the report and sends nothing (exit $LASTEXITCODE)") ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $out) -and ($o -join ' ') -match 'nothing sent')
    $r = [IO.File]::ReadAllText($out) | ConvertFrom-Json
    $c = @($r.clones)[0]
    $rawText = [IO.File]::ReadAllText($out)
    Yes 'it is a clone report, with when it was made' ($r.kind -eq 'thornswood-clone-report' -and ($rawText -match '"made_at":"\d{4}-\d\d-\d\dT[\d:]+Z"'))
    Yes 'it names no machine and no path on the machine (the log is public)' (-not $r.PSObject.Properties['machine'] -and -not $rawText.Contains([Environment]::MachineName) -and -not $rawText.Contains($clone.Replace('\', '\\')) -and -not $rawText.Contains($tmp.Replace('\', '\\')))
    Yes 'the clone is detached at origin/main' ($null -eq $c.branch -and $c.head -eq $c.origin_main)
    $wt = @($c.worktrees)
    $by = @{}; foreach ($w in $wt) { $by[(Split-Path -Leaf $w.path)] = $w }
    Yes ("three worktrees, the clone itself not among them ($($wt.Count))") ($wt.Count -eq 3 -and $by.ContainsKey('claude-merged') -and $by.ContainsKey('claude-live') -and $by.ContainsKey('scratch'))
    Yes '  each with its branch, or detached' ($by['claude-merged'].branch -eq 'claude/merged' -and $by['scratch'].detached -and $null -eq $by['scratch'].branch)
    Yes '  and its uncommitted changes counted' ($by['scratch'].dirty -eq 1 -and $by['claude-live'].dirty -eq 0)
    Yes 'the stash, without its message, and the archived one counted' (@($c.stashes).Count -eq 1 -and -not @($c.stashes)[0].PSObject.Properties['message'] -and -not $rawText.Contains('wip before main refresh') -and $c.stash_archive -eq 1)
    $bm = @($c.branches | Where-Object { $_.name -eq 'claude/merged' })
    $bl = @($c.branches | Where-Object { $_.name -eq 'claude/live' })
    Yes 'the branch GitHub deleted is gone, the live one is not' ($bm.Count -eq 1 -and $bm[0].gone -and $bl.Count -eq 1 -and -not $bl[0].gone -and $bl[0].behind_main -eq 0)
    Yes 'the folder in worktrees\ no worktree owns, and temp\ counted without its names' (@($c.unowned_worktree_folders | ForEach-Object { $_.name }) -join ',' -eq 'left-behind' -and $c.temp_count -eq 1 -and -not $rawText.Contains('private-temp-fixture-2573'))

    # ---- 3. the rules ----
    Write-Host ''; Write-Host 'the rules'
    $d = Find-CloneDrift $r (Get-Date)
    Yes 'the stash is named' ($d['stash'].Count -eq 1)
    Yes 'the gone branch is named, and its worktree' ($d['branch gone'].Count -eq 2 -and @($d['branch gone'] | Where-Object { $_ -match 'worktree .*claude-merged on claude/merged' }).Count -eq 1)
    Yes 'the changes nobody committed are named' ($d['changes left'].Count -eq 1 -and $d['changes left'][0] -match 'scratch: 1 changed')
    Yes 'the unowned folder is named' ($d['folder unowned'].Count -eq 1 -and $d['folder unowned'][0] -match 'left-behind')
    Yes 'the worktree on a live branch is not, nor a fresh report, nor a detached clone' (@($d['branch gone'] + $d['changes left'] | Where-Object { $_ -match 'claude-live' }).Count -eq 0 -and $d['old report'].Count -eq 0 -and $d['clone on a branch'].Count -eq 0)
    $d = Find-CloneDrift $r (Get-Date).AddDays(3)
    Yes 'a report three days old is named' ($d['old report'].Count -eq 1)
    $r2 = [IO.File]::ReadAllText($out) | ConvertFrom-Json
    @($r2.clones)[0].branch = 'claude/live'
    Yes 'a clone on a branch is named' ((Find-CloneDrift $r2 (Get-Date))['clone on a branch'].Count -eq 1)

    # ---- 4. the hand-back ----
    Write-Host ''; Write-Host 'the hand-back'
    $json = [IO.File]::ReadAllText($out)
    $packed = ConvertTo-Packed $json
    $runStep = {
        param([string]$value)
        $was = $env:CLONE_REPORT
        $env:CLONE_REPORT = $value
        try {
            $o = @(& ([scriptblock]::Create($stepScript)) 6>&1 2>&1 | ForEach-Object { "$_" })
            return [pscustomobject]@{ Ok = $true; Lines = $o }
        } catch { return [pscustomobject]@{ Ok = $false; Lines = @($_.Exception.Message) } }
        finally { $env:CLONE_REPORT = $was }
    }
    $s = & $runStep $packed
    Yes 'the workflow''s step takes the packed report' ($s.Ok -and ($s.Lines -join ' ') -match 'a clone report made')
    Yes '  and its own text never holds the marker' ($stepScript -notmatch 'CLONE-JSON')
    $back = Read-ReportFromLog $s.Lines
    Yes 'read back from the log, it is the same report' (($back | ConvertTo-Json -Depth 8 -Compress) -eq ($r | ConvertTo-Json -Depth 8 -Compress))
    $stamped = @($s.Lines | ForEach-Object { '2026-10-26T18:00:00.1234567Z ' + $_ })
    Yes '  with GitHub''s timestamps on every line too' ((Read-ReportFromLog $stamped).made_at -eq $r.made_at)
    $refused = { param($lines) try { Read-ReportFromLog $lines | Out-Null; return '' } catch { return $_.Exception.Message } }
    $mid = [array]::IndexOf($s.Lines, @($s.Lines | Where-Object { $_ -match '^CLONE-JSON [A-Za-z0-9+/=]+$' })[0])
    $bent = @($s.Lines); $bent[$mid] = 'CLONE-JSON ' + ('A' * ($bent[$mid].Length - 11))
    Yes 'a changed line is refused' ((& $refused $bent) -match 'sha256|bytes')
    Yes 'a log with no end line is refused' ((& $refused @($s.Lines | Where-Object { $_ -ne 'CLONE-JSON end' })) -match 'no CLONE-JSON end line')
    $notReport = ConvertTo-Packed '{"kind":"something else"}'
    Yes 'an input that is not a clone report fails the run' (-not (& $runStep $notReport).Ok -and -not (& $runStep 'not base64!').Ok)

    # ---- 5. -Read ----
    Write-Host ''; Write-Host '-Read'
    $global:TSlog = ($s.Lines -join "`n")
    $global:TSruns = '{"workflow_runs":[{"id":77}]}'
    function gh {
        $a = @($args | ForEach-Object { [string]$_ })
        $p = @($a | Where-Object { $_ -match '^repos/' }) | Select-Object -First 1
        $global:LASTEXITCODE = 0
        if ($p -match '/actions/workflows/clone-report\.yml/runs\?status=success') { return $global:TSruns }
        if ($p -match '/actions/runs/77/jobs$') { return '{"jobs":[{"id":5}]}' }
        if ($p -match '/actions/jobs/5/logs$') { return $global:TSlog }
        $global:LASTEXITCODE = 1
        return 'gh: Not Found (HTTP 404)'
    }
    $o = @(& $script -Read 6>&1 2>&1 | ForEach-Object { "$_" })
    $rc = $LASTEXITCODE
    $t = $o -join "`n"
    Yes ("the newest report that ended well, read: exit 3 with what breaks the rules ($rc)") ($rc -eq 3 -and $t -match '(?m)^stash: 1$' -and $t -match '(?m)^branch gone: 2$' -and $t -match '3 worktree\(s\), 1 stash\(es\), 1 archived')
    $global:TSruns = '{"workflow_runs":[]}'
    $o = @(& $script -Read 6>&1 2>&1 | ForEach-Object { "$_" })
    Yes 'no report yet: exit 2, saying how One sends one' ($LASTEXITCODE -eq 2 -and ($o -join ' ') -match '-Install')
    Remove-Item Function:\gh

    # ---- 6. finished work goes (#8915) ----
    Write-Host ''; Write-Host 'finished work goes'
    # claude/dirty: its pull request merged and GitHub deleted it, but a file
    # nobody committed is in its worktree. claude/spent: merged, no worktree.
    # claude/local: never pushed, no pull request.
    foreach ($b in 'claude/dirty', 'claude/spent') { G $clone branch $b origin/main | Out-Null; G $clone push -q -u origin $b | Out-Null; G $origin branch -D $b | Out-Null }
    G $clone branch claude/local origin/main | Out-Null
    G $clone fetch -q --prune origin | Out-Null
    G $clone worktree add -q (Join-Path $clone 'worktrees/claude-dirty') claude/dirty | Out-Null
    [IO.File]::WriteAllText((Join-Path $clone 'worktrees/claude-dirty/c.txt'), 'nobody committed this either')
    $live = Get-LiveHeads $clone
    Yes 'the live heads are what origin has' ($live.ContainsKey('main') -and $live.ContainsKey('claude/live') -and -not $live.ContainsKey('claude/merged') -and -not $live.ContainsKey('claude/dirty'))
    # GitHub says these pull requests merged or were closed. claude/live's
    # is among them, but its branch is still on GitHub, so it is not done.
    $at = { param($b) ,@([pscustomobject]@{ Oid = @(G $clone rev-parse "refs/heads/$b")[0]; Number = '1' }) }
    $finished = @{}; foreach ($b in 'claude/merged', 'claude/dirty', 'claude/spent', 'claude/live') { $finished[$b] = & $at $b }
    $res = Remove-FinishedWork $clone $finished $live (Get-Date)
    $wtNow = @(G $clone worktree list --porcelain | Where-Object { $_ -match '^worktree ' })
    Yes 'a worktree changed in the last three days is kept: a lane may be in it' (@($wtNow | Where-Object { $_ -match 'claude-merged' }).Count -eq 1 -and @($res.Removed | Where-Object { $_ -match 'claude-merged' }).Count -eq 0)
    Yes '  and its branch with it' (@(G $clone branch --list claude/merged).Count -eq 1)
    Yes 'a finished branch with no worktree goes the same morning' (@(G $clone branch --list claude/spent).Count -eq 0 -and @($res.Removed) -contains 'branch claude/spent')
    $res = Remove-FinishedWork $clone $finished $live (Get-Date).AddDays(4)
    $wtNow = @(G $clone worktree list --porcelain | Where-Object { $_ -match '^worktree ' })
    Yes 'three quiet days on, the finished worktree goes' (@($wtNow | Where-Object { $_ -match 'claude-merged' }).Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $clone 'worktrees/claude-merged')))
    Yes '  and so does its branch' (@(G $clone branch --list claude/merged).Count -eq 0 -and @($res.Removed | Where-Object { $_ -match 'worktree worktrees/claude-merged on claude/merged' }).Count -eq 1)
    Yes 'a finished worktree with changes nobody committed is kept, and named' (@($wtNow | Where-Object { $_ -match 'claude-dirty' }).Count -eq 1 -and (Test-Path -LiteralPath (Join-Path $clone 'worktrees/claude-dirty/c.txt')) -and @($res.Refused | Where-Object { $_ -match 'claude-dirty: 1 changed' }).Count -eq 1 -and @(G $clone branch --list claude/dirty).Count -eq 1)
    Yes 'a branch still on GitHub is kept, its pull request closed or not' (@($wtNow | Where-Object { $_ -match 'claude-live' }).Count -eq 1 -and @(G $clone branch --list claude/live).Count -eq 1)
    Yes 'a branch with no pull request is kept' (@(G $clone branch --list claude/local).Count -eq 1)
    Yes 'the detached worktree and the clone itself are kept' (@($wtNow | Where-Object { $_ -match 'scratch' }).Count -eq 1 -and (Test-Path -LiteralPath (Join-Path $clone 'a.txt')))
    # #10393: finished, and its .git leads nowhere, so git status fails in it.
    # One finished after it still goes, and the report is still made.
    foreach ($b in 'claude/broken', 'claude/late') {
        G $clone branch $b origin/main | Out-Null; G $clone push -q -u origin $b | Out-Null; G $origin branch -D $b | Out-Null
        G $clone worktree add -q (Join-Path $clone ('worktrees/' + $b.Replace('/', '-'))) $b | Out-Null
    }
    G $clone fetch -q --prune origin | Out-Null
    $brokenGit = Join-Path $clone 'worktrees/claude-broken/.git'
    $wasGit = [IO.File]::ReadAllText($brokenGit)
    # Git for Windows hides a .git, and Windows refuses to write a hidden
    # file afresh: a new one takes its place.
    [IO.File]::Delete($brokenGit)
    [IO.File]::WriteAllText($brokenGit, 'gitdir: ../nowhere')
    $threw = $null
    try { $res = Remove-FinishedWork $clone @{ 'claude/broken' = (& $at 'claude/broken'); 'claude/late' = (& $at 'claude/late') } (Get-LiveHeads $clone) (Get-Date).AddDays(4) } catch { $threw = $_.Exception.Message }
    Yes 'a finished worktree git cannot read does not stop the run' ($null -eq $threw)
    Yes '  it is kept, named with what git said' ((Test-Path -LiteralPath $brokenGit) -and @(G $clone branch --list claude/broken).Count -eq 1 -and @($res.Refused | Where-Object { $_ -match 'claude-broken: git could not read it, kept: .*status' }).Count -eq 1)
    Yes '  and the finished one after it goes' (@($res.Removed | Where-Object { $_ -match 'claude-late on claude/late' }).Count -eq 1)
    $named = Find-CloneDrift (New-CloneReport $clone | ConvertTo-Json -Depth 8 | ConvertFrom-Json) (Get-Date)
    Yes '  and the report is made and names it' (@($named['not readable'] | Where-Object { $_ -match 'claude-broken' }).Count -eq 1)
    [IO.File]::WriteAllText($brokenGit, $wasGit)

    # #10393: finished, with an ignored node_modules that leads elsewhere. Git
    # for Windows leaves a junction, and the folder it is in, behind.
    $shared = Join-Path $tmp 'shared modules'
    New-Item -ItemType Directory -Path $shared | Out-Null
    [IO.File]::WriteAllText((Join-Path $shared 'kept.txt'), 'the other checkout needs this')
    $windows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
    $link = { param($path) New-Item -ItemType $(if ($windows) { 'Junction' } else { 'SymbolicLink' }) -Path $path -Value $shared | Out-Null }
    [IO.File]::AppendAllText((Join-Path $clone '.git/info/exclude'), "`nnode_modules`n")
    G $clone branch claude/linked origin/main | Out-Null; G $clone push -q -u origin claude/linked | Out-Null; G $origin branch -D claude/linked | Out-Null
    $linked = Join-Path $clone 'worktrees/claude-linked'
    G $clone worktree add -q $linked claude/linked | Out-Null
    G $clone fetch -q --prune origin | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $linked 'client') | Out-Null
    & $link (Join-Path $linked 'client/node_modules')
    $res = Remove-FinishedWork $clone @{ 'claude/linked' = (& $at 'claude/linked') } (Get-LiveHeads $clone) (Get-Date).AddDays(4)
    Yes 'a finished worktree whose node_modules leads elsewhere goes, its folder too' (@($res.Removed | Where-Object { $_ -match 'claude-linked on claude/linked' }).Count -eq 1 -and -not (Test-Path -LiteralPath $linked) -and @($res.Refused | Where-Object { $_ -match 'claude-linked' }).Count -eq 0)
    Yes '  and what it leads to is left whole' ([IO.File]::Exists((Join-Path $shared 'kept.txt')))
    # What git leaves, made by hand, so this part runs on any machine.
    $rest = Join-Path $tmp 'left behind'
    New-Item -ItemType Directory -Path (Join-Path $rest 'a/b'), (Join-Path $rest 'c') -Force | Out-Null
    & $link (Join-Path $rest 'a/b/node_modules')
    [IO.File]::WriteAllText((Join-Path $rest 'c/mine.txt'), 'somebody wrote this')
    Yes '  a file git left is counted and stays, and only the link and its empty folders go' ((Remove-LinkLeftover $rest) -eq 1 -and [IO.File]::Exists((Join-Path $rest 'c/mine.txt')) -and -not (Test-Path -LiteralPath (Join-Path $rest 'a')))
    $gone = Join-Path $tmp 'gone modules'
    New-Item -ItemType Directory -Path $gone | Out-Null
    [IO.File]::Delete((Join-Path $rest 'c/mine.txt'))
    New-Item -ItemType $(if ($windows) { 'Junction' } else { 'SymbolicLink' }) -Path (Join-Path $rest 'c/node_modules') -Value $gone | Out-Null
    [IO.Directory]::Delete($gone, $false)
    Yes '  and a link that leads nowhere any more goes as well' ((Remove-LinkLeftover $rest) -eq 0 -and -not (Test-Path -LiteralPath $rest) -and [IO.File]::Exists((Join-Path $shared 'kept.txt')))

    # #10779: finished, and GitHub deleted the branch. Each pull request's last
    # commit is what origin has under refs/pull/<number>/head.
    $commit = { param($dir, $file, $text) [IO.File]::WriteAllText((Join-Path $dir $file), $text); G $dir add $file | Out-Null; G $dir commit -q -m $text | Out-Null; @(G $dir rev-parse HEAD)[0] }
    $work = Join-Path $clone 'worktrees/claude-more'
    G $clone worktree add -q -b claude/more $work origin/main | Out-Null
    $sent = & $commit $work 'm.txt' 'sent'
    G $clone push -q origin "${sent}:refs/pull/21/head" | Out-Null
    $unsent = & $commit $work 'm.txt' 'never sent'
    G $clone branch claude/more-spent $unsent | Out-Null
    # The same change under another id, as after a rebase on GitHub.
    G $clone branch claude/rebased $sent | Out-Null
    # GitHub's branch went on after this clone last had it: "Update branch".
    G $clone branch claude/behind $sent | Out-Null
    $other = Join-Path $tmp 'other'
    G $tmp clone -q $origin $other | Out-Null
    foreach ($kv in @('user.email', 't@example.com'), @('user.name', 't'), @('commit.gpgsign', 'false')) { G $other config $kv[0] $kv[1] | Out-Null }
    & $commit $other 'n.txt' 'something before it' | Out-Null
    $rebased = & $commit $other 'm.txt' 'sent'
    G $other push -q origin "${rebased}:refs/pull/22/head" | Out-Null
    G $other fetch -q origin refs/pull/21/head | Out-Null
    G $other checkout -q --detach FETCH_HEAD | Out-Null
    $further = & $commit $other 'o.txt' 'pushed from elsewhere'
    G $other push -q origin "${further}:refs/pull/23/head" | Out-Null
    $pull = { param($oid, $number) ,@([pscustomobject]@{ Oid = $oid; Number = $number }) }
    $done = @{ 'claude/more' = (& $pull $sent '21'); 'claude/more-spent' = (& $pull $sent '21'); 'claude/rebased' = (& $pull $rebased '22'); 'claude/behind' = (& $pull $further '23') }
    $res = Remove-FinishedWork $clone $done (Get-LiveHeads $clone) (Get-Date).AddDays(4)
    $names = @(G $clone for-each-ref '--format=%(refname:short)' refs/heads)
    Yes 'a finished worktree with a commit GitHub does not have is kept, with its branch, and named' ((Test-Path -LiteralPath (Join-Path $work 'm.txt')) -and $names -contains 'claude/more' -and @($res.Refused | Where-Object { $_ -eq 'claude/more: 1 commit(s) GitHub does not have, kept' }).Count -eq 1)
    Yes '  and so is such a branch with no worktree' ($names -contains 'claude/more-spent' -and @($res.Refused | Where-Object { $_ -match '^claude/more-spent: 1 commit' }).Count -eq 1)
    Yes '  one whose change its pull request has under another id goes' ($names -notcontains 'claude/rebased')
    Yes '  and one its pull request went on from, never fetched here' ($names -notcontains 'claude/behind')
    $res = Remove-FinishedWork $clone @{ 'claude/more-spent' = (& $pull ('0' * 40) '99') } (Get-LiveHeads $clone) (Get-Date).AddDays(4)
    Yes '  and one whose pull request cannot be fetched is kept, saying so' (@(G $clone branch --list claude/more-spent).Count -eq 1 -and @($res.Refused | Where-Object { $_ -match '^claude/more-spent: its commits could not be compared' }).Count -eq 1)
    # What gh says, read into that.
    function gh { $global:LASTEXITCODE = 0; if (@($args) -contains 'merged') { return @("claude/a`t$('a' * 40)`t5", "claude/a`t$('b' * 40)`t7") }; return "claude/c`t$('c' * 40)`t6" }
    $heads = Get-FinishedHeads 'x/y'
    Remove-Item Function:\gh
    Yes 'the finished heads carry each pull request''s last commit and number' ($heads.Count -eq 2 -and (@($heads['claude/a'] | ForEach-Object { $_.Number }) -join ',') -eq '5,7' -and $heads['claude/c'][0].Oid -eq ('c' * 40))

    $refusedLive = $null
    try { Get-LiveHeads (Join-Path $tmp 'not-a-clone') | Out-Null } catch { $refusedLive = $_.Exception.Message }
    Yes 'origin that cannot be read stops it, never reads as every branch gone' ($null -ne $refusedLive)

    $text = [IO.File]::ReadAllText($script) -replace "`r`n", "`n"
    $send = $text.Substring($text.IndexOf('# =============================================================== send ==='))
    $iRemove = $send.IndexOf('Remove-FinishedWork $s.Dir'); $iReport = $send.IndexOf('$report = New-CloneReport $dir')
    Yes 'the morning send fetches with --prune, then removes, then reports' ($send.Contains("@('fetch', '--prune', '--quiet', 'origin')") -and $iRemove -gt 0 -and $iReport -gt $iRemove)
    Yes '  in the engine fork too, against its own repository' ($send.Contains("Repo = 'ThornswoodRP/skymp'"))
    Yes '  and -OutFile removes nothing' ($send -match '(?s)if \(-not \$OutFile\) \{.*Remove-FinishedWork')
    Yes 'git worktree remove is never forced' ($text -notmatch "worktree', 'remove', '--force'" -and $text -notmatch 'worktree remove --force')
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Done
