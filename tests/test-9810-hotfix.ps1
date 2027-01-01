<#
  test-9810-hotfix.ps1

      pwsh -NoProfile -File .\tests\test-9810-hotfix.ps1

  Issue #9810. An urgent fix had no way to Main by itself: launchers have
  taken their updates from GitHub since #5608, and the written way, a branch
  shipped by hand, wrote a feed none of them reads. hotfix.yml now releases
  the build Main runs plus the fix and nothing else, and promote-main.yml
  waits for Patrick with it. This drives the pieces it is made of against
  repositories of its own, with a stand-in for GitHub's answers:

    A. scripts\release\HotfixCommit.ps1: the commit is the live build, main's
       workflow files and each fix, with nothing else of main's; a fix that
       does not go on cleanly stops it, naming the files; a commit with
       anything more in it is refused; a hotfix may stand on a hotfix; and a
       checkout one commit deep can check one;
    B. scripts\release\New-Hotfix.ps1: takes merged pull requests only, takes
       the next number with both its tags in one push, counts again when
       another release took it, and refuses a live build that cannot be built
       this way;
    C. scripts\release\MergeRelease.ps1: main's builds never come after a
       hotfix, and Main's launcher package is found through the build a
       hotfix stands on;
    D. scripts\release\HotfixPromotion.ps1: a hotfix on anything but what Main
       runs, or not made of main's merges, never reaches Patrick, nor does a
       build made before the fix while Main runs the hotfix;
    E. New-SignedManifest.ps1 writes what a hotfix is into the signed record;
    F. hotfix.yml releases only what passed every check, asks the box to try it
       and nothing else to run it, and hands the build action what it takes.

  Nothing here reaches GitHub. Exit 1 when any check fails.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$rel = Join-Path $Repo 'scripts/release'
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Why([scriptblock]$do) { try { $null = & $do; return '' } catch { return $_.Exception.Message } }

# EnginePin.ps1, HotfixCommit.ps1 and MergeRelease.ps1 come with it.
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $rel 'HotfixPromotion.ps1')

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-9810-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$null = New-Item -ItemType Directory -Path $tmp
$utf8 = New-Object Text.UTF8Encoding($false)
try {
    # ---- the repository: main, with the live build a few merges back -------------
    $origin = Join-Path $tmp 'origin'
    $work = Join-Path $tmp 'work'
    function G([string[]]$words, [string]$in = $work) { return (Read-HotfixGit $in $words) }
    function Put([string]$path, [string]$text) {
        $f = Join-Path $work $path
        $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $f)
        [IO.File]::WriteAllText($f, $text, $utf8)
    }
    $script:clock = [DateTimeOffset]::Parse('2026-12-01T00:00:00Z').ToUnixTimeSeconds()
    function Merge([string]$title, [string]$who = 'Patrick') {
        $script:clock += 86400
        $null = G @('add', '-A')
        $null = Read-HotfixGit $work @('commit', '--quiet', '-m', $title) -Env @{
            GIT_AUTHOR_NAME = $who; GIT_AUTHOR_EMAIL = "$who@thornswood.invalid"; GIT_AUTHOR_DATE = "$($script:clock) +0000"
            GIT_COMMITTER_NAME = 'GitHub'; GIT_COMMITTER_EMAIL = 'x@thornswood.invalid'; GIT_COMMITTER_DATE = "$($script:clock) +0000" }
        return (G @('rev-parse', 'HEAD'))
    }
    $null = New-Item -ItemType Directory -Path $origin
    $null = G @('init', '--quiet', '--bare', '--initial-branch', 'main') $origin
    # What GitHub lets a run fetch: any commit a branch or a tag reaches.
    $null = G @('config', 'uploadpack.allowReachableSHA1InWant', 'true') $origin
    $null = New-Item -ItemType Directory -Path $work
    $null = G @('init', '--quiet', '--initial-branch', 'main')
    $null = G @('config', 'core.autocrlf', 'false')
    $null = G @('remote', 'add', 'origin', $origin)

    $lines = 1..40 | ForEach-Object { "line $_" }
    Put 'game/gamemode.js' (($lines -join "`n") + "`n")
    Put 'launcher/app/Program.cs' "one`n"
    Put 'records/server-build.json' ('{"source":{"commit":"' + ('e' * 40) + '"}}')
    Put '.github/workflows/promote.yml' "old flow`n"
    Put '.github/workflows/gone.yml' "a flow main took away since`n"
    $before = Merge 'Before the build action (#1)'
    Put '.github/actions/build-release/action.yml' "name: Build a Release`n"
    $live = Merge 'The live build (#2)'
    # Main moves on: another change to the same file, the workflows, the fixes.
    $lines[4] = 'line 5, another change'
    Put 'game/gamemode.js' (($lines -join "`n") + "`n")
    $other = Merge 'Something Main is not to have yet (#3)'
    $lines[29] = 'line 30, fixed'
    Put 'game/gamemode.js' (($lines -join "`n") + "`n")
    Put 'game/new-file.js' "new`n"
    $fix = Merge 'The gate opens again (#4)' 'Djinn'
    Put '.github/workflows/promote.yml' "new flow`n"
    $null = G @('rm', '--quiet', '.github/workflows/gone.yml')
    $flowsOnly = Merge 'A workflow only (#5)'
    Put 'launcher/app/Program.cs' "two`n"
    $fix2 = Merge 'The launcher starts again (#6)'
    $lines[4] = 'line 5, a change to the change'
    Put 'game/gamemode.js' (($lines -join "`n") + "`n")
    $needs = Merge 'A fix to something Main does not have (#7)'
    $main = $needs
    $null = G @('push', '--quiet', 'origin', 'main')

    # ---- A. the commit -------------------------------------------------------------
    $c = New-HotfixCommit -Live $live -Main $main -Fix $fix -RepoDir $work
    $names = @((G @('diff', '--name-only', $live, $c)) -split "`n" | Sort-Object)
    Yes ('A. the hotfix changes the live build by the fix and main''s workflow files (' + ($names -join ', ') + ')') (
        ($names -join '|') -ceq '.github/workflows/gone.yml|.github/workflows/promote.yml|game/gamemode.js|game/new-file.js')
    $text = G @('show', ($c + ':game/gamemode.js'))
    Yes '   it has the fix and not the change beside it that Main is not to have yet' ($text.Contains("line 30, fixed") -and $text.Contains("line 5`n") -and -not $text.Contains('another change'))
    Yes '   its workflow files are main''s, one main took away gone too' ((G @('rev-parse', ($c + ':.github/workflows'))) -ceq (G @('rev-parse', ($main + ':.github/workflows'))))
    Yes '   it keeps the fix''s title, which the notes are read from, its writer and its dates' (
        (G @('log', '-1', '--format=%s|%an|%at|%ct', $c)) -ceq (G @('log', '-1', '--format=%s|%an|%at|%ct', $fix)) -and (G @('log', '-1', '--format=%an', $c)) -ceq 'Djinn')
    Yes '   and the same commit is made again from the same commits' ((New-HotfixCommit -Live $live -Main $main -Fix $fix -RepoDir $work) -ceq $c)
    $r = Read-HotfixCommit -Commit $c -RepoDir $work
    Yes '   its words name the live build, the fix and the commit of main under it' ($r.Live -ceq $live -and (@($r.Fixes) -join ' ') -ceq $fix -and $r.Base -ceq $live)
    $why = Get-HotfixCommitProblem -Commit $c -MainRef $main -RepoDir $work
    Yes "   worked out again from main it holds ($why)" ($why -ceq '')

    $two = New-HotfixCommit -Live $live -Main $main -Fix $fix2, $fix -RepoDir $work
    Yes 'A. two fixes go on in the order main took them, whatever order they were named in' ((@((Read-HotfixCommit -Commit $two -RepoDir $work).Fixes) -join ' ') -ceq "$fix $fix2" -and
        (Get-HotfixCommitProblem -Commit $two -MainRef $main -RepoDir $work) -ceq '' -and (G @('show', ($two + ':launcher/app/Program.cs'))) -ceq 'two')

    $why = Why { New-HotfixCommit -Live $live -Main $main -Fix $needs -RepoDir $work }
    Yes "A. a fix that needs another change main has stops it, naming the file: $why" ($why -match 'does not go on the live build by itself' -and $why -match 'game/gamemode\.js')
    $why = Why { New-HotfixCommit -Live $live -Main $main -Fix $flowsOnly -RepoDir $work }
    Yes "   a merge of workflow files alone has nothing for Main: $why" ($why -match 'changes nothing but workflow files')
    $why = Why { New-HotfixCommit -Live $live -Main $main -Fix $before -RepoDir $work }
    Yes "   one the live build has is refused: $why" ($why -match 'is in the live build already')
    $why = Why { New-HotfixCommit -Live $live -Main $main -Fix $fix, $fix -RepoDir $work }
    Yes "   and so is one named twice: $why" ($why -match 'named twice')
    # A commit no merge to main made.
    $null = G @('checkout', '--quiet', '-b', 'side', $live)
    Put 'game/side.js' "side`n"
    $side = Merge 'Never merged'
    $null = G @('checkout', '--quiet', 'main')
    $why = Why { New-HotfixCommit -Live $live -Main $main -Fix $side -RepoDir $work }
    Yes "   and a commit main never took: $why" ($why -match 'is not one of main''s merges')

    # A commit that says it is a hotfix and holds something more.
    function Forge([string]$of, [string]$swapFrom = '', [string]$swapTo = '', [string]$extraFile = 'game/gamemode-extra.js') {
        $null = G @('checkout', '--quiet', '--detach', $of)
        if (-not $swapFrom) { Put $extraFile "nobody merged this`n"; $null = G @('add', '-A') }
        $msg = G @('log', '-1', '--format=%B', $of)
        if ($swapFrom) { $msg = $msg.Replace($swapFrom, $swapTo) }
        $f = Read-HotfixGit $work @('commit-tree', (G @('write-tree')), '-p', (G @('rev-parse', "$of^1")), '-F', '-') -In $msg -Env @{ GIT_AUTHOR_NAME = 'x'; GIT_AUTHOR_EMAIL = 'x@thornswood.invalid'; GIT_COMMITTER_NAME = 'x'; GIT_COMMITTER_EMAIL = 'x@thornswood.invalid' }
        $null = G @('reset', '--quiet', '--hard'); $null = G @('checkout', '--quiet', 'main')
        return $f
    }
    $why = Get-HotfixCommitProblem -Commit (Forge $c) -MainRef $main -RepoDir $work
    Yes "A. a commit with one more file in it is refused: $why" ($why -match 'holds other files than')
    $why = Get-HotfixCommitProblem -Commit (Forge $c $fix $side) -MainRef $main -RepoDir $work
    Yes "   one that names a fix main never took is: $why" ($why -match 'which is not on main')
    $why = Get-HotfixCommitProblem -Commit (Forge $c $fix $fix2) -MainRef $main -RepoDir $work
    Yes "   and one that names another fix than it holds: $why" ($why -match 'holds other files than')
    $why = Get-HotfixCommitProblem -Commit $main -MainRef $main -RepoDir $work
    Yes "   main's own commit is no hotfix: $why" ($why -match 'is not a hotfix commit')

    $on = New-HotfixCommit -Live $c -Main $main -Fix $fix2 -RepoDir $work
    $r = Read-HotfixCommit -Commit $on -RepoDir $work
    Yes 'A. a hotfix on a live hotfix carries that one''s fix too, and holds all the way down' ($r.Live -ceq $c -and (@($r.Fixes) -join ' ') -ceq "$fix $fix2" -and $r.Base -ceq $live -and
        (Get-HotfixCommitProblem -Commit $on -MainRef $main -RepoDir $work) -ceq '')
    $why = Why { New-HotfixCommit -Live $c -Main $main -Fix $fix -RepoDir $work }
    Yes "   and does not take the fix it has: $why" ($why -match 'which is a hotfix with it')

    # The box and promote-main.yml have one commit of main and nothing more.
    $null = G @('push', '--quiet', 'origin', "${on}:refs/tags/try-1", "$(Forge $on):refs/tags/try-2", "${main}:refs/tags/try-3")
    $forged = G @('rev-parse', 'refs/tags/try-2^{commit}') $origin
    $shallow = Join-Path $tmp 'shallow'
    $null = G @('clone', '--quiet', '--depth', '1', '--branch', 'main', ('file://' + $(if ($OnWindows) { '/' } else { '' }) + $origin.Replace('\', '/')), $shallow) $tmp
    $why = Receive-HotfixCommit -Commit $on -RepoDir $shallow
    Yes "A. a checkout one commit deep fetches what the look needs and holds it ($why)" ($why -ceq '')
    $why = Receive-HotfixCommit -Commit $forged -RepoDir $shallow
    Yes "   and refuses the one with more in it: $why" ($why -match 'holds other files than')
    $why = Receive-HotfixCommit -Commit $main -RepoDir $shallow
    Yes "   and a commit that is no hotfix: $why" ($why -match 'does not say it is a hotfix')

    # An older build action still copies the tracked file. Later fixes
    # change only the parts. Keep an unrelated edit out of both builds.
    $null = G @('checkout', '--quiet', '-b', 'parts', $main)
    Put 'game/gamemode/order.json' '{"parts":["start.ts","end.ts"]}'
    $startText = "const start = 1;`n"
    $endText = "const end = 2;`n"
    Put 'game/gamemode/start.ts' $startText
    Put 'game/gamemode/end.ts' $endText
    Put 'game/gamemode.js' ($startText + $endText)
    $oldBuild = Merge 'The last tracked gamemode (#21)'
    $null = G @('rm', '-q', 'game/gamemode.js')
    $sourceBuild = Merge 'Build the joined file in the release (#22)'
    Put 'game/gamemode/end.ts' "const end = 99;`n"
    $null = Merge 'An unrelated change on main (#23)'
    $firstText = "const start = 3;`n"
    Put 'game/gamemode/start.ts' $firstText
    $partFix = Merge 'A fix to the first part (#24)'
    $secondText = "const start = 4;`n"
    Put 'game/gamemode/start.ts' $secondText
    $partFix2 = Merge 'A second fix to the first part (#25)'
    $oldTree = G @('write-tree')
    $partHotfix = New-HotfixCommit -Live $oldBuild -Main $partFix2 -Fix $partFix -RepoDir $work
    $got = Invoke-HotfixGit $work @('show', ($partHotfix + ':game/gamemode.js'))
    Yes 'A. an older release carries the rebuilt file with just the selected change and its final newline' (
        $got.Code -eq 0 -and $got.Text -ceq ($firstText + $endText) -and
        (G @('diff', '--name-only', $oldBuild, $partHotfix)) -ceq "game/gamemode.js`ngame/gamemode/start.ts" -and
        (Get-HotfixCommitProblem -Commit $partHotfix -MainRef $partFix2 -RepoDir $work) -ceq '')
    $nextHotfix = New-HotfixCommit -Live $partHotfix -Main $partFix2 -Fix $partFix2 -RepoDir $work
    Yes '   a later fix builds on the previous hotfix without changing the checkout or its index' (
        (Invoke-HotfixGit $work @('show', ($nextHotfix + ':game/gamemode.js'))).Text -ceq ($secondText + $endText) -and
        (Get-HotfixCommitProblem -Commit $nextHotfix -MainRef $partFix2 -RepoDir $work) -ceq '' -and
        (G @('write-tree')) -ceq $oldTree -and -not (Test-Path -LiteralPath (Join-Path $work 'game/gamemode.js')))
    $plain = New-HotfixCommit -Live $sourceBuild -Main $partFix2 -Fix $partFix -RepoDir $work
    Yes '   a source-only release stays source-only' (
        -not (G @('ls-tree', $plain, '--', 'game/gamemode.js')) -and
        (Get-HotfixCommitProblem -Commit $plain -MainRef $partFix2 -RepoDir $work) -ceq '')
    Put 'game/gamemode/start.ts' 'no final newline'
    $badPart = Merge 'A broken source part (#26)'
    $why = Why { New-HotfixCommit -Live $oldBuild -Main $badPart -Fix $partFix, $partFix2, $badPart -RepoDir $work }
    Yes '   the build stops before any tag for a bad source part' ($why -match 'does not end with a line break')
    $altered = Forge $partHotfix -extraFile 'game/gamemode.js'
    $why = Get-HotfixCommitProblem -Commit $altered -MainRef $partFix2 -RepoDir $work
    Yes '   replay refuses a hotfix with an altered copy of just the joined file' ($why -match 'holds other files than')

    # ---- B. New-Hotfix.ps1 -----------------------------------------------------------
    $world = @{ ran = @(); pulls = @{} }
    $world.pulls = @{
        '4' = [pscustomobject]@{ merged = $true; base = [pscustomobject]@{ ref = 'main' }; merge_commit_sha = $fix; title = 'The gate opens again' }
        '6' = [pscustomobject]@{ merged = $true; base = [pscustomobject]@{ ref = 'main' }; merge_commit_sha = $fix2; title = 'The launcher starts again' }
        '8' = [pscustomobject]@{ merged = $false; base = [pscustomobject]@{ ref = 'main' }; merge_commit_sha = ('a' * 40); title = 'Still open' }
    }
    # What each server ran, newest first: environment, tag, commit, state.

    $api = {
        param($path)
        if ($path -match '^repos/[^/]+/[^/]+/deployments\?environment=(\w+)&') {
            $e = $Matches[1]; $i = 0
            return @($world.ran | ForEach-Object { $i++; if ($_[0] -ceq $e) { [pscustomobject]@{ id = $i; sha = $_[2]; payload = [pscustomobject]@{ release = $_[1] } } } })
        }
        if ($path -match '/deployments/(\d+)/statuses') { return @([pscustomobject]@{ state = $world.ran[[int]$Matches[1] - 1][3] }) }
        if ($path -match '/contents/records/server-build\.json\?ref=([0-9a-f]{40})$') {
            return [pscustomobject]@{ encoding = 'base64'; content = [Convert]::ToBase64String($utf8.GetBytes('{"source":{"commit":"' + ('e' * 40) + '"}}')) }
        }
        if ($path -match '/pulls/(\d+)$') { return $world.pulls[$Matches[1]] }
        if ($path -match '/compare/([0-9a-f]{40})\.\.\.([0-9a-f]{40})') {
            return [pscustomobject]@{ status = $(if (Test-HotfixAncestor $work $Matches[1] $Matches[2]) { 'ahead' } else { 'behind' }) }
        }
        throw "the stand-in was asked $path"
    }
    $null = G @('push', '--quiet', 'origin', "${live}:refs/tags/build-1.3.20", "${other}:refs/tags/build-1.3.21")
    $list = Join-Path $tmp 'releases.json'
    # A draft has its number and no tag yet.
    '[{"id":1,"tag_name":"build-1.3.20","draft":false,"assets":[]},{"id":2,"tag_name":"build-1.3.22","draft":true,"assets":[]}]' | Set-Content -LiteralPath $list
    $world.ran = @(, @('Main', 'build-1.3.20', $live, 'success'))
    function Make([string]$which) {
        $o = Join-Path $tmp ('out-' + [Guid]::NewGuid().ToString('N').Substring(0, 6)); [IO.File]::WriteAllText($o, '')
        $was = $env:GITHUB_STEP_SUMMARY, $env:GH_TOKEN; $env:GITHUB_STEP_SUMMARY = ''; $env:GH_TOKEN = ''
        try { $said = @(& (Join-Path $rel 'New-Hotfix.ps1') -Fix $which -Repo 'O/R' -RepoDir $work -Main 'origin/main' -Output $o -Api $api -ReleasesFile $list 6>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE }
        finally { $env:GITHUB_STEP_SUMMARY, $env:GH_TOKEN = $was }
        $v = @{}; foreach ($l in [IO.File]::ReadAllLines($o)) { $k, $x = $l -split '=', 2; $v[$k] = $x }
        return [pscustomobject]@{ Code = $code; Said = ($said -join "`n"); Out = $v }
    }
    $m = Make '#4'
    Yes "B. it makes the hotfix of what Main runs, under the next number, drafts counted ($($m.Out['tag']))" ($m.Code -eq 0 -and $m.Out['tag'] -ceq 'build-1.3.23' -and $m.Out['version'] -ceq '1.3.23' -and
        $m.Out['of'] -ceq 'build-1.3.20' -and $m.Out['of_commit'] -ceq $live -and $m.Out['fixes'] -ceq $fix -and $m.Out['commit'] -ceq $c)
    if ($m.Code -ne 0) { Write-Host $m.Said }
    Yes '   both its tags are on the commit' ((G @('rev-parse', 'refs/tags/build-1.3.23', 'refs/tags/main-build-1.3.23') $origin) -ceq "$c`n$c")

    # Another release takes the number between the count and the push: git runs
    # this once it has read what is there, before anything is sent.
    $hook = Join-Path $work '.git/hooks/pre-push'
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hook)
    [IO.File]::WriteAllText($hook, "#!/bin/sh`nif [ ! -f .git/raced ]; then : > .git/raced; git --git-dir='$($origin.Replace('\', '/'))' update-ref refs/tags/build-1.3.24 $other; fi`nexit 0`n", $utf8)
    if (-not $OnWindows) { & chmod +x $hook }
    $m = Make '4, 6'
    Remove-Item -LiteralPath $hook -Force
    Yes "B. when another release took the number first, it counts again ($($m.Out['tag']))" ($m.Code -eq 0 -and $m.Out['tag'] -ceq 'build-1.3.25' -and $m.Said -match 'build-1\.3\.24 was taken by another release just now' -and $m.Out['fixes'] -ceq "$fix $fix2")
    if ($m.Code -ne 0) { Write-Host $m.Said }
    Yes '   the taken tag is not moved, and no half of the refused push stays' ((G @('rev-parse', 'refs/tags/build-1.3.24') $origin) -ceq $other -and
        (Invoke-HotfixGit $origin @('rev-parse', '--verify', '--quiet', 'refs/tags/main-build-1.3.24')).Code -ne 0)

    $tagsBefore = G @('tag') $origin
    $m = Make '8'
    Yes 'B. a pull request that is not merged stops it' ($m.Code -eq 1 -and $m.Said -match '#8 is not merged to main')
    $m = Make 'the gate one'
    Yes '   and so do words that are no numbers' ($m.Code -eq 1 -and $m.Said -match 'names no pull requests')
    $world.ran = @(, @('Main', 'build-1.3.20', $before, 'success'))
    $m = Make '4'
    Yes '   and a live build from before the build action' ($m.Code -eq 1 -and $m.Said -match 'is from before hotfixes could be built')
    Yes '   none of them leaves a tag' ((G @('tag') $origin) -ceq $tagsBefore)

    # ---- C. MergeRelease.ps1 -------------------------------------------------------------
    $md = Join-Path $tmp 'manifests'; $null = New-Item -ItemType Directory -Path $md
    $script:rid = 100
    function Build([string]$tag, [string]$name = '', [bool]$draft = $false) {
        $script:rid++
        return [ordered]@{ id = $script:rid; tag_name = $tag; name = $(if ($name) { $name } else { "Release $tag" }); draft = $draft; assets = @([ordered]@{ id = $script:rid; name = 'manifest.json'; digest = $null }) }
    }
    $sha = @{ pkg = ('1' * 64); feed = ('2' * 64); game = ('3' * 64) }
    # A build's signed manifest, with a main package of its own or none.
    function Signed([string]$tag, [string]$commit, [bool]$package, [string]$of = '', [string[]]$fixes = @()) {
        $parts = [ordered]@{ game = @([ordered]@{ name = 'game.zip'; sha256 = $sha.game; size = 1 }) }
        if ($package) { $parts['main'] = @([ordered]@{ name = "Thornswood-$($tag -replace '^build-', '')-full.nupkg"; sha256 = $sha.pkg; size = 1 }, [ordered]@{ name = 'releases.main.json'; sha256 = $sha.feed; size = 1 }) }
        $x = [ordered]@{ tag = $tag; commit = $commit; launcherVersion = '2026.1201.1200'; parts = $parts }
        if ($of) { $x['hotfix'] = [ordered]@{ of = $of; fixes = $fixes } }
        $j = $x | ConvertTo-Json -Depth 6
        [IO.File]::WriteAllText((Join-Path $md "$tag.json"), $j)
        return ($j | ConvertFrom-Json)
    }
    function Out-Main([string]$build) {
        $script:rid += 10
        return [ordered]@{ id = $script:rid; tag_name = "main-$build"; name = "Main $build"; draft = $false; assets = @(
                [ordered]@{ id = $script:rid + 1; name = "Thornswood-$($build -replace '^build-', '')-full.nupkg"; digest = "sha256:$($sha.pkg)" },
                [ordered]@{ id = $script:rid + 2; name = 'releases.main.json'; digest = "sha256:$($sha.feed)" }) }
    }
    function Rels($items) { $f = Join-Path $tmp ('rels-' + [Guid]::NewGuid().ToString('N').Substring(0, 6) + '.json'); [IO.File]::WriteAllText($f, (ConvertTo-Json @($items) -Depth 6)); return $f }
    $hotName = 'Hotfix build-1.3.23 on build-1.3.20'
    $m20 = Signed 'build-1.3.20' $live $true
    $m21 = Signed 'build-1.3.21' $other $true
    $m23 = Signed 'build-1.3.23' $c $false 'build-1.3.20' @($fix)
    $r20 = Build 'build-1.3.20'; $r21 = Build 'build-1.3.21'; $r23 = Build 'build-1.3.23' $hotName
    $h = $r23 | ConvertTo-Json -Depth 6 | ConvertFrom-Json
    Yes 'C. a hotfix is told by its title, and the build it stands on read from it' ((Get-HotfixReleaseOf $h) -ceq 'build-1.3.20' -and (Get-HotfixReleaseOf ($r21 | ConvertTo-Json -Depth 6 | ConvertFrom-Json)) -ceq '')
    $h.tag_name = 'build-1.3.29'
    Yes '   a title that names another tag than its Release''s says nothing' ((Get-HotfixReleaseOf $h) -ceq '')
    $rf = Rels @($r23, $r21, $r20)
    Yes 'C. the build before main''s next one is main''s, never the hotfix, so its notes and changed parts miss nothing' ((Get-MergeReleasePrevious -Repo 'O/R' -ReleasesFile $rf -ManifestDir $md).Tag -ceq 'build-1.3.21')
    Yes '   and the build before a hotfix is the one named' ((Get-MergeReleasePrevious -Repo 'O/R' -ReleasesFile $rf -ManifestDir $md -Tag 'build-1.3.20').Commit -ceq $live)
    $p = Find-MainPackage -Tag 'build-1.3.23' -Manifest $m23 -Repo 'O/R' -ReleasesFile $rf -ManifestDir $md
    Yes 'C. a hotfix that made no launcher package runs with its live build''s, never that of a build Main is not to have' ($p -and $p.From -ceq 'build-1.3.20')
    $m23p = Signed 'build-1.3.23' $c $true 'build-1.3.20' @($fix)
    $p = Find-MainPackage -Tag 'build-1.3.23' -Manifest $m23p -Repo 'O/R' -ReleasesFile $rf -ManifestDir $md
    Yes '   and with its own when it made one' ($p -and $p.From -ceq 'build-1.3.23')
    $m24 = Signed 'build-1.3.24' $main $false
    $p = Find-MainPackage -Tag 'build-1.3.24' -Manifest $m24 -Repo 'O/R' -ReleasesFile (Rels @((Build 'build-1.3.24'), $r23, $r21, $r20)) -ManifestDir $md
    Yes '   main''s next build never takes the hotfix''s package for its own' ($p -and $p.From -ceq 'build-1.3.21')
    $names23 = New-MergeReleaseNames -Taken @('build-1.3.21', 'build-1.3.23')
    Yes "   and is numbered above the hotfix ($($names23.Tag))" ($names23.Tag -ceq 'build-1.3.24')

    # ---- D. what promote-main.yml asks ----------------------------------------------------
    # $null for the package is none; the Release and manifest as GitHub gives them.
    function Ask-Main($release, $manifest, $rels, $runs) {
        $world.ran = @($runs)
        $f = Rels $rels
        $o = $release | ConvertTo-Json -Depth 6 | ConvertFrom-Json
        $pkg = Find-MainPackage -Tag $o.tag_name -Manifest $manifest -Repo 'O/R' -ReleasesFile $f -ManifestDir $md
        return (Get-HotfixPromotionProblem -Release $o -Manifest $manifest -Package $pkg -Repo 'O/R' -RepoDir $shallow -Api $api -ReleasesFile $f -ManifestDir $md)
    }
    $null = G @('push', '--quiet', 'origin', "${c}:refs/tags/try-4")
    $on20 = , @('Main', 'build-1.3.20', $live, 'success')
    $m23 = Signed 'build-1.3.23' $c $false 'build-1.3.20' @($fix)
    $all = @($r23, $r21, $r20, (Out-Main 'build-1.3.20'))
    $why = Ask-Main $r23 $m23 $all $on20
    Yes "D. a hotfix on what Main runs may go to Patrick ($why)" ($why -ceq '')
    $why = Ask-Main $r23 $m23 $all @(@('Main', 'build-1.3.21', $other, 'success'), @('Main', 'build-1.3.20', $live, 'success'))
    Yes "   one on a build Main no longer runs may not: $why" ($why -match 'and Main runs build-1\.3\.21 now')
    $why = Ask-Main $r23 $m23 $all @(@('Main', 'build-1.3.21', $other, 'failure'), @('Main', 'build-1.3.20', $live, 'success'))
    Yes "   a newer build that failed on Main is not what Main runs ($why)" ($why -ceq '')
    $why = Ask-Main (Build 'build-1.3.23') $m23 $all $on20
    Yes "   a title that hides it is a hotfix is refused: $why" ($why -match 'says it is no hotfix, and its signed manifest says it is one on build-1\.3\.20')
    $why = Ask-Main $r23 (Signed 'build-1.3.23' $c $false) $all $on20
    Yes "   and one that says so when the signed manifest does not: $why" ($why -match 'its signed manifest says it is none')
    $null = G @('push', '--quiet', 'origin', "$(Forge $c):refs/tags/try-5")
    $bad = G @('rev-parse', 'refs/tags/try-5^{commit}') $origin
    $why = Ask-Main $r23 (Signed 'build-1.3.23' $bad $false 'build-1.3.20' @($fix)) $all $on20
    Yes "   a build of a commit with anything more in it is refused: $why" ($why -match 'is not build-1\.3\.20 plus fixes main has')
    $why = Ask-Main $r23 (Signed 'build-1.3.23' $c $false 'build-1.3.20' @($fix, $fix2)) $all $on20
    Yes "   and one whose manifest names another fix: $why" ($why -match 'and its signed manifest names')
    $why = Ask-Main $r23 (Signed 'build-1.3.23' $c $false 'build-1.3.20' @($fix)) ($all + @(Out-Main 'build-1.3.21')) $on20
    Yes "   Main's launchers on a newer package than it runs with stops it: $why" ($why -match 'a launcher takes no lower number')
    $why = Ask-Main $r23 (Signed 'build-1.3.23' $c $true 'build-1.3.20' @($fix)) ($all + @(Out-Main 'build-1.3.21')) $on20
    Yes "   and with a package of its own above that one it goes ($why)" ($why -ceq '')

    $m23 = Signed 'build-1.3.23' $c $false 'build-1.3.20' @($fix)
    $on23 = @(@('Main', 'build-1.3.23', $c, 'success'), @('Main', 'build-1.3.20', $live, 'success'))
    $why = Ask-Main $r21 $m21 $all $on23
    Yes "D. while Main runs the hotfix, a build from before its fix may not go: $why" ($why -match 'was made before its fix' -and $why -match 'Promote a newer build')
    $r24 = Build 'build-1.3.24'; $m24 = Signed 'build-1.3.24' $main $false
    $why = Ask-Main $r24 $m24 (@($r24) + $all) $on23
    Yes "   main's next build, which has the fix, may ($why)" ($why -ceq '')
    $why = Ask-Main $r20 $m20 $all $on23
    Yes "   and so may the build Main ran before: going back is somebody's own choice ($why)" ($why -ceq '')
    $m23p = Signed 'build-1.3.23' $c $true 'build-1.3.20' @($fix)
    $why = Ask-Main $r24 $m24 (@($r24) + $all + @(Out-Main 'build-1.3.23')) $on23
    Yes "   but not with a package numbered below the hotfix's, which no launcher would take: $why" ($why -match 'have the package of build-1\.3\.23, and build-1\.3\.24 runs with that of build-1\.3\.21')
    $why = Ask-Main $r24 (Signed 'build-1.3.24' $main $true) (@($r24) + $all + @(Out-Main 'build-1.3.23')) $on23
    Yes "   with one made above it, as the merge release does, it may ($why)" ($why -ceq '')
    $world.ran = @(@('Hotfix', 'build-1.3.23', $c, 'success'), @('Hotfix', 'build-1.3.25', $c, 'failure'))
    Yes 'D. only a Deployment that ended in success counts as passed on the copy' ((Test-ReleaseRan -Tag 'build-1.3.23' -Environment 'Hotfix' -Repo 'O/R' -Api $api) -and
        -not (Test-ReleaseRan -Tag 'build-1.3.25' -Environment 'Hotfix' -Repo 'O/R' -Api $api) -and -not (Test-ReleaseRan -Tag 'build-1.3.23' -Environment 'Dev' -Repo 'O/R' -Api $api))

    # ---- E. the signed record -----------------------------------------------------------------
    $gm = Join-Path $tmp 'gamemode.js'; [IO.File]::WriteAllText($gm, 'x')
    $nsm = Join-Path $rel 'New-SignedManifest.ps1'
    $sign = { param($out, $extra) $null = & pwsh -NoProfile -Command "& '$nsm' -Out '$out' -Tag build-1.3.23 -Commit $c -Part gamemode -Files '$gm' -Repo O/R -NoCatalog $extra" 2>&1; $LASTEXITCODE }
    $o1 = Join-Path $tmp 'signed-1'; $o2 = Join-Path $tmp 'signed-2'; $o3 = Join-Path $tmp 'signed-3'
    $code = & $sign $o1 "-HotfixOf build-1.3.20 -HotfixFixes $fix,$fix2"
    $mf = @(Get-ChildItem -LiteralPath $o1 -Recurse -Filter 'manifest.json' -File -ErrorAction SilentlyContinue) | Select-Object -First 1
    $j = if ($mf) { [IO.File]::ReadAllText($mf.FullName) | ConvertFrom-Json } else { $null }
    Yes 'E. the signed manifest names the build a hotfix stands on and every fix' ($code -eq 0 -and $j -and $j.hotfix.of -ceq 'build-1.3.20' -and (@($j.hotfix.fixes) -join ' ') -ceq "$fix $fix2")
    $code = & $sign $o2 ''
    $mf = @(Get-ChildItem -LiteralPath $o2 -Recurse -Filter 'manifest.json' -File -ErrorAction SilentlyContinue) | Select-Object -First 1
    Yes '   any other Release has no such field' ($code -eq 0 -and $mf -and -not ([IO.File]::ReadAllText($mf.FullName) | ConvertFrom-Json).PSObject.Properties['hotfix'])
    Yes '   and a hotfix that names no fix is not signed' ((& $sign $o3 '-HotfixOf build-1.3.20') -ne 0)

    # ---- F. the workflow -----------------------------------------------------------------------
    $wf = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/hotfix.yml')).Replace("`r", '')
    $act = [IO.File]::ReadAllText((Join-Path $Repo '.github/actions/build-release/action.yml')).Replace("`r", '')
    $jobsAt = $wf.IndexOf("`njobs:`n")
    $jobs = @{}
    foreach ($x in [regex]::Matches($wf.Substring($jobsAt + 6), '(?ms)^  ([\w-]+):\n(.*?)(?=^  [\w-]+:\n|\z)')) { $jobs[$x.Groups[1].Value] = $x.Groups[2].Value }
    Yes 'F. hotfix.yml is started by hand on main, one at a time, never cancelled' ($wf -match '(?m)^on:\n  workflow_dispatch:' -and $wf -notmatch '(?m)^  (push|pull_request\w*|schedule|workflow_run|deployment_status):' -and
        $jobs['make'].Contains("if: `${{ github.ref == 'refs/heads/main' }}") -and $wf -match '(?m)^concurrency:\n  group: hotfix\n  cancel-in-progress: false$')
    Yes '   what was typed reaches the script through env alone' (([regex]::Matches($wf.Substring($jobsAt), 'inputs\.fix')).Count -eq 1 -and $jobs['make'].Contains('FIX: ${{ inputs.fix }}'))
    Yes '   nothing is built or signed until every check has passed' ($jobs['release'] -match '(?m)^    needs: \[make, content, checks, checks-linux\]$' -and $jobs['release'] -notmatch '(?m)^    if:' -and
        $jobs['checks'].Contains('Run-Gate.ps1 -Shard') -and $jobs['checks-linux'].Contains('-Platform Linux') -and $wf -notmatch 'continue-on-error|always\(\)')
    $envs = @([regex]::Matches($wf, "(?m)^\s+environment = '(\w+)'") | ForEach-Object { $_.Groups[1].Value })
    Yes ('   it asks for one Deployment, to Hotfix, and never one to Main or Dev (' + ($envs -join ', ') + ')') (($envs -join ',') -ceq 'Hotfix' -and $wf.Substring($jobsAt) -notmatch '/dispatches|gh workflow run')
    Yes '   its title is the one everything knows a hotfix by' ($jobs['release'].Contains('--title "Hotfix $($env:TAG) on $($env:OF)"') -and $jobs['release'].Contains('--verify-tag') -and $jobs['release'] -notmatch '--target')
    Yes '   it refuses a fix that changes nothing Main runs' ($jobs['release'].IndexOf('- name: The fix changes what Main runs') -gt $jobs['release'].IndexOf('- name: Build, sign and attest') -and
        $jobs['release'].IndexOf('- name: The fix changes what Main runs') -lt $jobs['release'].IndexOf('- name: Keep main''s package'))
    $takes = @([regex]::Matches([regex]::Match($act, '(?s)\ninputs:\n(.*?)\noutputs:\n').Groups[1].Value, '(?m)^  ([\w-]+):$') | ForEach-Object { $_.Groups[1].Value } | Sort-Object)
    $given = @([regex]::Matches([regex]::Match($jobs['release'], '(?s)uses: \./\.github/actions/build-release\n        with:\n((?:          [^\n]*\n)+)').Groups[1].Value, '(?m)^          ([\w-]+): ') | ForEach-Object { $_.Groups[1].Value } | Sort-Object)
    Yes ('   it hands the build action everything it takes (' + ($given -join ', ') + ')') ($takes.Count -gt 5 -and ($takes -join ',') -ceq ($given -join ','))
    $gives = @([regex]::Matches([regex]::Match($act, '(?s)\noutputs:\n(.*?)\nruns:\n').Groups[1].Value, '(?m)^  ([\w-]+):$') | ForEach-Object { $_.Groups[1].Value })
    $reads = @([regex]::Matches($jobs['release'], 'steps\.build\.outputs\.([\w-]+)') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    Yes ('   and reads only what it gives (' + ($reads -join ', ') + ')') ($reads.Count -gt 2 -and @($reads | Where-Object { $gives -notcontains $_ }).Count -eq 0)
    # CodeQL takes a checkout whose ref reads such a name for a pull request's
    # head (#8380).
    $named = @([regex]::Matches($wf, 'ref: \$\{\{\s*([^}]+?)\s*\}\}') | ForEach-Object { $_.Groups[1].Value } | Where-Object { ($_ -split '\.') | Select-Object -Skip 1 | Where-Object { $_ -match 'head|ref|branch|sha|commit' } })
    Yes '   no checkout reads a name CodeQL takes for a pull request''s head (#8380)' ($named.Count -eq 0)
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
