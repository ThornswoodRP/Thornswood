<#
  test-release-stopped.ps1

      pwsh -NoProfile -File .\tests\test-release-stopped.ps1

  A Merge release that stops before Dev gets it says so on the board: one
  "The Dev release stopped" issue, never two, added to by each run that
  stops, closed by the first run whose Deployment the box ran on Dev. On 6
  Dec 2026 four runs stopped on red content checks after build-1.3.178
  while about a dozen fixes merged, and nothing but their own red marks
  said so.

  HOW. scripts\release\Release-Stopped.ps1 is dot-sourced with no -Result,
  so it only defines its functions, and Invoke-RestMethod is a stand-in that
  keeps issues in memory and answers as GitHub does: pages of 100, a JSON
  array handed down the pipe as one object, pull requests among the issues.
    1. 150 other open issues, two with the title and a pull request with
       it: a stopped run adds to the oldest, closes the other as its
       duplicate, opens nothing and leaves the pull request alone.
    2. With none open, a stopped run opens one naming the run and the jobs
       that failed, with a Done when line; a second adds to it.
    3. A release Dev took closes it, naming the tag and the run; with none
       open nothing is written.
    4. A failed content build (#8395) opens it, naming the commit, where
       the Deployment is and its error line; a second adds to it, and the
       release the next build starts closes it.
    5. An older release (#10177): a run that stops records its commit, and a
       release whose tag is behind that commit says so and leaves the issue
       open; one that holds every recorded commit closes it. Both orders:
       the newer release first closes it at once. Two stopped commits need
       a release that holds both. A failed build records its own -Commit,
       not the run's. With no tag it stays open. Without this, the older
       release closed it (23 Dec, #10174).
    6. merge-release.yml runs it in a last job that waits for every other,
       on main, not after a cancel and not when the content job was
       skipped: failure when any job failed, success only when the release
       job made a Deployment to Dev and succeeded, which it does only once
       the box ran it. A failed or errored Content Deployment of main that
       is not a queued merge's starts the same job, with every other job
       skipped, and it runs this with the Deployment's description.
  Never connects to anything.
#>
[CmdletBinding()]
param()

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

$script:Issues = $null
$script:Calls = $null
$script:Next = 0
# main's history, oldest first, and the tags on it, for GitHub's compare.
$script:History = $null
$script:Tags = $null
function Reset-Fake {
    $script:Issues = New-Object System.Collections.ArrayList
    $script:Calls = New-Object System.Collections.ArrayList
    $script:Next = 2000
    $script:History = @()
    $script:Tags = @{}
}
function Sha([int]$n) { return ('{0:x8}' -f $n) + ('c0ffee' * 5) + '00' }
function Add-FakeIssue([int]$Number, [string]$Title, [switch]$Pr) {
    # comments holds everything said on it, the body first when it has one.
    $i = [pscustomobject]@{ number = $Number; title = $Title; state = 'open'; comments = (New-Object System.Collections.ArrayList); pull_request = $null; state_reason = $null; body = ''; bodies = 0 }
    if ($Pr) { $i.pull_request = [pscustomobject]@{ url = 'x' } }
    [void]$script:Issues.Add($i)
    return $i
}
function Find-FakeIssue([int]$n) { return @($script:Issues | Where-Object { $_.number -eq $n })[0] }

# Stands in for GitHub. Answers only what Release-Stopped.ps1 asks.
function Invoke-RestMethod {
    param([string]$Method = 'GET', $Headers, [string]$Uri, $Body, [string]$ContentType)
    [void]$script:Calls.Add(("{0} {1}" -f $Method, $Uri))
    if (-not ($Uri -match '^https://api\.github\.com/repos/tester/thornswood/(.+)$')) { throw "unexpected uri $Uri" }
    $path = $Matches[1]
    $b = $null
    if ($Body) { $b = $Body | ConvertFrom-Json }
    if ($Method -eq 'GET' -and $path -match '^issues\?(.*)$') {
        $q = $Matches[1]
        if ($q -notmatch 'state=open') { throw 'asked for more than open issues' }
        $page = 1; if ($q -match '(?:^|&)page=(\d+)') { $page = [int]$Matches[1] }
        $per = 30; if ($q -match '(?:^|&)per_page=(\d+)') { $per = [int]$Matches[1] }
        $open = @($script:Issues | Where-Object { $_.state -eq 'open' })
        if ($q -match 'direction=asc') { $open = @($open | Sort-Object number) } else { $open = @($open | Sort-Object number -Descending) }
        $slice = @($open | Select-Object -Skip (($page - 1) * $per) -First $per)
        # GitHub's JSON array arrives as one object, the way the real one does.
        Write-Output -NoEnumerate $slice
        return
    }
    if ($Method -eq 'POST' -and $path -eq 'issues') {
        $script:Next++
        $i = Add-FakeIssue $script:Next ([string]$b.title)
        [void]$i.comments.Add([string]$b.body)
        $i.body = [string]$b.body
        $i.bodies = 1
        return [pscustomobject]@{ number = $i.number }
    }
    if ($Method -eq 'GET' -and $path -match '^issues/(\d+)/comments\?(.*)$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        $q = $Matches[2]
        $page = 1; if ($q -match '(?:^|&)page=(\d+)') { $page = [int]$Matches[1] }
        $per = 30; if ($q -match '(?:^|&)per_page=(\d+)') { $per = [int]$Matches[1] }
        $said = @($i.comments | Select-Object -Skip $i.bodies | ForEach-Object { [pscustomobject]@{ body = $_ } })
        Write-Output -NoEnumerate @($said | Select-Object -Skip (($page - 1) * $per) -First $per)
        return
    }
    if ($Method -eq 'GET' -and $path -match '^compare/([0-9a-f]{40})\.\.\.(.+)$') {
        $base = $Matches[1]
        $head = [uri]::UnescapeDataString($Matches[2])
        if ($script:Tags.ContainsKey($head)) { $head = $script:Tags[$head] }
        $bi = [array]::IndexOf($script:History, $base)
        $hi = [array]::IndexOf($script:History, $head)
        if ($bi -lt 0 -or $hi -lt 0) { throw 'HTTP 404: No common ancestor' }
        $st = $(if ($hi -gt $bi) { 'ahead' } elseif ($hi -eq $bi) { 'identical' } else { 'behind' })
        return [pscustomobject]@{ status = $st }
    }
    if ($Method -eq 'POST' -and $path -match '^issues/(\d+)/comments$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        [void]$i.comments.Add([string]$b.body)
        return [pscustomobject]@{ id = 1 }
    }
    if ($Method -eq 'PATCH' -and $path -match '^issues/(\d+)$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        $i.state = [string]$b.state
        $i.state_reason = [string]$b.state_reason
        return [pscustomobject]@{ number = $i.number }
    }
    throw "unexpected call $Method $path"
}

$env:GH_TOKEN = 'not-a-token'
# Parts 1 to 4 stand for runs that record no commit.
$env:GITHUB_SHA = ''
$env:REPO = 'tester/thornswood'
. (Join-Path $repo 'scripts\release\Release-Stopped.ps1')
$run = 'https://github.com/tester/thornswood/actions/runs/1'
$title = 'The Dev release stopped'

# ---- 1. a board with duplicates ------------------------------------------------
Reset-Fake
for ($n = 1; $n -le 150; $n++) { [void](Add-FakeIssue ($n + 300) "something else $n") }
$old = Add-FakeIssue 905 $title
$pr = Add-FakeIssue 906 $title -Pr
$dup = Add-FakeIssue 1120 $title
$said = Update-StoppedIssue -Result failure -Run $run -Jobs "Content checks (2 of 5)`nContent checks on Linux (1 of 4)"
Yes "a stopped run reads past the first page ($said)" (@($script:Calls | Where-Object { $_ -match '^GET .*page=2' }).Count -eq 1)
Yes '  and adds to the oldest, naming the run and what failed' ($old.state -eq 'open' -and @($old.comments | Where-Object { $_ -match [regex]::Escape($run) -and $_ -match 'Content checks \(2 of 5\); Content checks on Linux \(1 of 4\)' }).Count -eq 1)
Yes '  and closes the other as its duplicate' ($dup.state -eq 'closed' -and @($dup.comments | Where-Object { $_ -match 'duplicate of #905' }).Count -eq 1)
Yes '  and opens nothing' (@($script:Issues | Where-Object { $_.number -gt 2000 }).Count -eq 0)
Yes '  and leaves the pull request with the same title alone' ($pr.state -eq 'open' -and $pr.comments.Count -eq 0)

# ---- 2. none open, then two stopped runs ----------------------------------------
Reset-Fake
for ($n = 1; $n -le 120; $n++) { [void](Add-FakeIssue ($n + 300) "something else $n") }
$said = Update-StoppedIssue -Result failure -Run $run -Jobs 'Build, sign and release the merge'
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
Yes "with none open, a stopped run opens one ($said)" ($mine.Count -eq 1 -and $said -match '^opened #')
Yes '  naming the run and the job that failed' ($mine[0].comments[0] -match [regex]::Escape($run) -and $mine[0].comments[0] -match 'What failed: Build, sign and release the merge\.')
Yes '  with a Done when line that says it closes by itself' ($mine[0].comments[0] -match '(?m)^Done when: a Merge release of this commit or a newer one reaches Dev, which closes this by itself\.$')
$said = Update-StoppedIssue -Result failure -Run ($run + '2') -Jobs ''
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
Yes "a second stopped run adds to it, never a second issue ($said)" ($mine.Count -eq 1 -and $mine[0].comments.Count -eq 2 -and $mine[0].state -eq 'open')

# ---- 3. a release Dev took ------------------------------------------------------
$said = Update-StoppedIssue -Result success -Run ($run + '3') -Tag 'build-1.3.179'
Yes "a release Dev took closes it ($said)" ($mine[0].state -eq 'closed' -and $mine[0].state_reason -eq 'completed')
Yes '  naming the tag and the run' (@($mine[0].comments | Where-Object { $_ -match 'build-1\.3\.179 reached Dev' -and $_ -match [regex]::Escape($run + '3') }).Count -eq 1)
$before = $script:Calls.Count
$said = Update-StoppedIssue -Result success -Run ($run + '4') -Tag 'build-1.3.180'
Yes "with none open it writes nothing ($said)" (@($script:Calls | Select-Object -Skip $before | Where-Object { $_ -notmatch '^GET ' }).Count -eq 0)

# ---- 4. a failed content build (#8395) -------------------------------------------
Reset-Fake
for ($n = 1; $n -le 20; $n++) { [void](Add-FakeIssue ($n + 300) "something else $n") }
$deploys = 'https://github.com/tester/thornswood/deployments/Content'
$err = 'not built: Build-Content ended with exit 1: STOP. Build-NpcPopulation.py ended with exit 1: ValueError: Guild role'
$said = Update-StoppedIssue -Result failure -Run $deploys -Build $err -Commit '9516ab4c0ffee1234567890abcdef1234567890ab'
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
Yes "a failed content build opens the issue ($said)" ($mine.Count -eq 1 -and $said -match '^opened #')
Yes '  naming the commit and where the Deployment is' ($mine[0].comments[0] -match ([regex]::Escape("The box's content build of 9516ab4c0f failed, so no Merge release started: $deploys")))
Yes '  with its error line, and no jobs (none ran)' ($mine[0].comments[0] -match ('(?m)^Its error: ' + [regex]::Escape($err) + '$') -and $mine[0].comments[0] -notmatch 'What failed:')
Yes '  and the same Done when line' ($mine[0].comments[0] -match '(?m)^Done when: a Merge release of this commit or a newer one reaches Dev, which closes this by itself\.$')
$said = Update-StoppedIssue -Result failure -Run $deploys -Build "  $err  " -Commit ''
Yes "a second failed build adds to it, never a second issue ($said)" (@($script:Issues | Where-Object { $_.title -eq $title }).Count -eq 1 -and $mine[0].comments.Count -eq 2 -and $mine[0].comments[1] -match "^The box's content build failed, so no Merge release started:")
$said = Update-StoppedIssue -Result success -Run ($run + '5') -Tag 'build-1.3.181'
Yes "the release the next build starts closes it once Dev has it ($said)" ($mine[0].state -eq 'closed')

# ---- 5. an older release (#10177) ----------------------------------------------------
Reset-Fake
$script:History = @(1..8 | ForEach-Object { Sha $_ })
$script:Tags['build-1.3.278'] = Sha 3
$script:Tags['build-1.3.279'] = Sha 6
$script:Tags['build-1.3.280'] = Sha 8
$env:GITHUB_SHA = Sha 5
$said = Update-StoppedIssue -Result failure -Run ($run + '6') -Jobs 'Content checks (4 of 5)'
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
Yes "a stopped run records its commit ($said)" ($mine.Count -eq 1 -and $mine[0].comments[0].Contains('<!-- tw:stopped ' + (Sha 5) + ' -->'))
$before = $script:Calls.Count
$said = Update-StoppedIssue -Result success -Run ($run + '7') -Tag 'build-1.3.278'
Yes "a release of an older commit leaves it open ($said)" ($mine[0].state -eq 'open')
Yes '  and says it does not hold what stopped, naming the tag, the commit and its run' ($mine[0].comments[-1] -match '^build-1\.3\.278 reached Dev, but it does not hold ' -and $mine[0].comments[-1].Contains((Sha 5).Substring(0, 10)) -and $mine[0].comments[-1].Contains($run + '7'))
Yes '  having asked GitHub to compare the stopped commit with the tag' (@($script:Calls | Select-Object -Skip $before | Where-Object { $_ -match ('^GET .*/compare/' + (Sha 5) + '\.\.\.build-1\.3\.278$') }).Count -eq 1)
$env:GITHUB_SHA = Sha 7
$said = Update-StoppedIssue -Result failure -Run ($run + '8') -Jobs 'Content checks (1 of 5)'
$said = Update-StoppedIssue -Result success -Run ($run + '9') -Tag 'build-1.3.279'
Yes "with two stopped commits, a release that holds only the first leaves it open ($said)" ($mine[0].state -eq 'open' -and $mine[0].comments[-1] -match 'does not hold ' -and $mine[0].comments[-1].Contains((Sha 7).Substring(0, 10)) -and -not $mine[0].comments[-1].Contains((Sha 5).Substring(0, 10)))
$said = Update-StoppedIssue -Result success -Run ($run + '10') -Tag 'build-1.3.280'
Yes "a release that holds both closes it ($said)" ($mine[0].state -eq 'closed' -and $mine[0].state_reason -eq 'completed' -and $mine[0].comments[-1] -match '^build-1\.3\.280 reached Dev: ')

# The other order: the newer release comes first.
Reset-Fake
$script:History = @(1..8 | ForEach-Object { Sha $_ })
$script:Tags['build-1.3.279'] = Sha 6
$env:GITHUB_SHA = Sha 4
[void](Update-StoppedIssue -Result failure -Run ($run + '11') -Jobs 'Content checks (2 of 5)')
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
$said = Update-StoppedIssue -Result success -Run ($run + '12') -Tag 'build-1.3.279'
Yes "a release newer than what stopped closes it at once ($said)" ($mine[0].state -eq 'closed')
$script:Tags['build-1.3.4'] = Sha 4
[void](Update-StoppedIssue -Result failure -Run ($run + '13') -Jobs 'Content checks (2 of 5)')
$mine = @($script:Issues | Where-Object { $_.title -eq $title -and $_.state -eq 'open' })
$said = Update-StoppedIssue -Result success -Run ($run + '14') -Tag 'build-1.3.4'
Yes "a release of the very commit that stopped closes it ($said)" ($mine.Count -eq 1 -and $mine[0].state -eq 'closed')

# A failed build records the commit it was given, not the run's.
Reset-Fake
$script:History = @(1..8 | ForEach-Object { Sha $_ })
$script:Tags['build-1.3.279'] = Sha 6
$env:GITHUB_SHA = Sha 2
[void](Update-StoppedIssue -Result failure -Run $deploys -Build $err -Commit (Sha 7))
$mine = @($script:Issues | Where-Object { $_.title -eq $title })
Yes 'a failed content build records the commit it was given' ($mine[0].comments[0].Contains('<!-- tw:stopped ' + (Sha 7) + ' -->') -and -not $mine[0].comments[0].Contains((Sha 2)))
$said = Update-StoppedIssue -Result success -Run ($run + '15') -Tag 'build-1.3.279'
Yes "  and an older release leaves it open ($said)" ($mine[0].state -eq 'open')
$said = Update-StoppedIssue -Result success -Run ($run + '16') -Tag ''
Yes "  and with no tag it stays open, writing nothing ($said)" ($mine[0].state -eq 'open' -and $mine[0].comments[-1] -notmatch '^ reached Dev')
$env:GITHUB_SHA = ''

# ---- 6. the workflow runs it -----------------------------------------------------
. (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
$y = Get-MergeReleaseText
$jobIds = @([regex]::Matches(($y -split '(?m)^jobs:\s*$', 2)[1], '(?m)^  ([A-Za-z0-9_-]+):\s*$') | ForEach-Object { $_.Groups[1].Value })
$boardId = $(if ($jobIds.Count) { $jobIds[-1] } else { '' })
$others = @($jobIds | Where-Object { $_ -ne $boardId })
$boardJob = [regex]::Match($y, '(?s)(?m)^  ' + [regex]::Escape($boardId) + ':\s*$(.*)\z').Groups[1].Value
$needs = [regex]::Match($boardJob, '(?m)^    needs:\s*\[([^\]]*)\]').Groups[1].Value -split '\s*,\s*' | Where-Object { $_ }
Yes ("merge-release.yml: its last job ($boardId) waits for every other job ($($others -join ', '))") ($others.Count -ge 1 -and (@($others | Where-Object { $needs -notcontains $_ }).Count -eq 0))
$contentFailed = "github.event_name == 'deployment_status' && github.event.deployment.environment == 'Content' && (github.event.deployment_status.state == 'failure' || github.event.deployment_status.state == 'error') && !github.event.deployment.payload.queued && !github.event.deployment.payload.hotfix"
Yes '  on main, not after a cancel, when the content job ran or the content build failed' ($boardJob -match [regex]::Escape("if: `${{ !cancelled() && github.ref == 'refs/heads/main' && (needs.content.result != 'skipped' || ($contentFailed)) }}"))
$contentJob = [regex]::Match($y, '(?s)(?m)^  content:\s*$(.*?)(?=^  [A-Za-z0-9_-]+:\s*$)').Groups[1].Value
Yes '  and the content job runs on a Content Deployment only once it succeeded, so a failed one leaves every job but this skipped' ($contentJob -match [regex]::Escape("github.event.deployment.environment == 'Content' && github.event.deployment_status.state == 'success'"))
$step = [regex]::Match($boardJob, '(?s)- name: Put a failed content build on the board(.*?)(?=\n      - name:|\z)').Groups[1].Value
Yes '  a failed content build runs it with the Deployment''s description and commit' ($step -match [regex]::Escape("if: `${{ needs.content.result == 'skipped' }}") -and $step -match [regex]::Escape('BUILD_ERROR: ${{ github.event.deployment_status.description ||') -and $step -match [regex]::Escape('BUILD_COMMIT: ${{ github.event.deployment.sha }}') -and $step -match [regex]::Escape('Release-Stopped.ps1 -Result failure'))
Yes '  naming the Deployment''s log, or the Content Deployments' ($step -match [regex]::Escape("RUN: `${{ github.event.deployment_status.log_url || format('{0}/{1}/deployments/Content', github.server_url, github.repository) }}"))
Yes '  and reads the description from the environment, never written into the script' ($step -cnotmatch 'run:[^\n]*\$\{\{')
$failCond = 'if: ${{ ' + (($others | ForEach-Object { "needs.$_.result == 'failure'" }) -join ' || ') + ' }}'
Yes '  -Result failure when any job failed' ($boardJob -match [regex]::Escape($failCond) -and $boardJob -match [regex]::Escape('Release-Stopped.ps1 -Result failure -Jobs'))
Yes '  -Result success only when the release job succeeded with a Deployment to Dev' ($boardJob -match [regex]::Escape("if: `${{ needs.release.result == 'success' && needs.release.outputs.dev != '' }}") -and $boardJob -match [regex]::Escape('Release-Stopped.ps1 -Result success'))
Yes '  and the release job hands on its tag and its Dev Deployment' ($y -match [regex]::Escape('tag: ${{ steps.names.outputs.tag }}') -and $y -match [regex]::Escape('dev: ${{ steps.devdeploy.outputs.id }}'))
Yes '  and the release job succeeds only once the box ran each Deployment' ($y -match 'Wait-Deployment\.ps1')
Yes '  with the token, the repository and the run, and issues: write' ($boardJob -match 'GH_TOKEN: \$\{\{ github\.token \}\}' -and $boardJob -match 'REPO: \$\{\{ github\.repository \}\}' -and $boardJob -match 'RUN: \$\{\{ github\.server_url \}\}' -and $boardJob -match '(?m)^      issues: write')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
