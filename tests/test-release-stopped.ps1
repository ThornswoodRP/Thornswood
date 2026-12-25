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
    5. merge-release.yml runs it in a last job that waits for every other,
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
function Reset-Fake {
    $script:Issues = New-Object System.Collections.ArrayList
    $script:Calls = New-Object System.Collections.ArrayList
    $script:Next = 2000
}
function Add-FakeIssue([int]$Number, [string]$Title, [switch]$Pr) {
    $i = [pscustomobject]@{ number = $Number; title = $Title; state = 'open'; comments = (New-Object System.Collections.ArrayList); pull_request = $null; state_reason = $null }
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
        return [pscustomobject]@{ number = $i.number }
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
Yes '  with a Done when line that says it closes by itself' ($mine[0].comments[0] -match '(?m)^Done when: a Merge release reaches Dev, which closes this by itself\.$')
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
Yes '  and the same Done when line' ($mine[0].comments[0] -match '(?m)^Done when: a Merge release reaches Dev, which closes this by itself\.$')
$said = Update-StoppedIssue -Result failure -Run $deploys -Build "  $err  " -Commit ''
Yes "a second failed build adds to it, never a second issue ($said)" (@($script:Issues | Where-Object { $_.title -eq $title }).Count -eq 1 -and $mine[0].comments.Count -eq 2 -and $mine[0].comments[1] -match "^The box's content build failed, so no Merge release started:")
$said = Update-StoppedIssue -Result success -Run ($run + '5') -Tag 'build-1.3.181'
Yes "the release the next build starts closes it once Dev has it ($said)" ($mine[0].state -eq 'closed')

# ---- 5. the workflow runs it -----------------------------------------------------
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
