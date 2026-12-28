<#
  test-promote-waits.ps1

      pwsh -NoProfile -File .\tests\test-promote-waits.ps1

  A promotion to main that waits for Patrick's approval says so on the board
  by itself: one issue labelled "notice: main approval", opened (or reopened)
  with a comment naming the build and linking the run when the run starts
  waiting in the Main environment, and closed with how the wait ended once it
  is over. On 6 Dec 2026 build-1.3.178 waited over an hour before anybody put
  it on Patrick's report page. Every comment also goes on one standing draft
  pull request with that label, which never merges and never closes: a
  Claude session is woken by a pull request's events, not an issue's, so the
  Desk follows that pull request.

  HOW. scripts\release\Promote-Waits.ps1 is dot-sourced with no -State, so it
  only defines its functions, and Invoke-RestMethod is a stand-in that keeps
  labels, issues and pull requests in memory and answers as GitHub does:
  pages of 100, a JSON array handed down the pipe as one object, pull
  requests among the issues, the labels filter, open and closed, and a pull
  request opened only from a branch that is there.
    1. No label and no issue: a waiting run makes the label and opens the
       issue with it, naming the build, the run and the clicks, with a Done
       when line; the standing pull request gets the same words.
    2. Approved: a comment says so on both, the issue is closed as
       completed, and the pull request stays open.
    3. The next build waits: the same issue is reopened and told, never a
       second issue, and the label is not made again.
    4. Rejected, and cancelled by a newer build's promotion: each says so
       and closes the issue as not planned; with nothing open, nothing is
       written anywhere.
    5. Two open issues with the label and two pull requests with it: the
       oldest issue is kept, the other closed as its duplicate; only the
       oldest open pull request is told, and none is closed.
    6. The pull request was closed: it is reopened and told. There is none:
       it is opened again from its branch as a draft with the label and
       "held", and told. Its branch is gone too: the run fails and names the
       branch, after the issue is told.
    7. promote-main.yml runs it: a job beside the waiting one, once the
       check passed, and a job after the wait that runs even when the run
       was cancelled, each with only contents: read, issues: write and
       pull-requests: write, and no secret.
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
$script:Labels = $null
$script:Calls = $null
$script:Next = 0
$script:Branches = $null
function Reset-Fake {
    $script:Issues = New-Object System.Collections.ArrayList
    $script:Labels = New-Object System.Collections.ArrayList
    $script:Calls = New-Object System.Collections.ArrayList
    $script:Next = 2000
    $script:Branches = @('claude/project-thread-x4o1e1-notice-main-approval')
    for ($n = 1; $n -le 130; $n++) { [void]$script:Labels.Add([pscustomobject]@{ name = "label $n" }) }
}
function Add-FakeIssue([int]$Number, [string]$Title, [string[]]$Labels = @(), [switch]$Pr) {
    $i = [pscustomobject]@{ number = $Number; title = $Title; state = 'open'; labels = @($Labels); comments = (New-Object System.Collections.ArrayList); body = ''; pull_request = $null; state_reason = $null; draft = $false; head = $null }
    if ($Pr) { $i.pull_request = [pscustomobject]@{ url = 'x' } }
    [void]$script:Issues.Add($i)
    return $i
}
function Find-FakeIssue([int]$n) { return @($script:Issues | Where-Object { $_.number -eq $n })[0] }
function Writes([int]$From) { return @($script:Calls | Select-Object -Skip $From | Where-Object { $_ -notmatch '^GET ' }) }

# Stands in for GitHub. Answers only what Promote-Waits.ps1 asks.
function Invoke-RestMethod {
    param([string]$Method = 'GET', $Headers, [string]$Uri, $Body, [string]$ContentType)
    [void]$script:Calls.Add(("{0} {1}" -f $Method, $Uri))
    if (-not ($Uri -match '^https://api\.github\.com/repos/tester/thornswood/(.+)$')) { throw "unexpected uri $Uri" }
    $path = $Matches[1]
    $b = $null
    if ($Body) { $b = $Body | ConvertFrom-Json }
    $page = 1; if ($path -match '[?&]page=(\d+)') { $page = [int]$Matches[1] }
    $per = 30; if ($path -match '[?&]per_page=(\d+)') { $per = [int]$Matches[1] }
    if ($Method -eq 'GET' -and $path -match '^labels\?') {
        Write-Output -NoEnumerate @($script:Labels | Select-Object -Skip (($page - 1) * $per) -First $per)
        return
    }
    if ($Method -eq 'POST' -and $path -eq 'labels') {
        if (@($script:Labels | Where-Object { $_.name -eq [string]$b.name }).Count) { throw 'HTTP 422: the label already exists' }
        [void]$script:Labels.Add([pscustomobject]@{ name = [string]$b.name })
        return [pscustomobject]@{ name = [string]$b.name }
    }
    if ($Method -eq 'GET' -and $path -match '^issues\?(.*)$') {
        $q = $Matches[1]
        if ($q -notmatch '(?:^|&)labels=([^&]+)') { throw 'read issues without the label filter' }
        $want = [uri]::UnescapeDataString($Matches[1])
        if ($q -notmatch 'state=all') { throw 'asked for open issues only' }
        $hit = @($script:Issues | Where-Object { $_.labels -contains $want })
        if ($q -match 'direction=asc') { $hit = @($hit | Sort-Object number) } else { $hit = @($hit | Sort-Object number -Descending) }
        # GitHub's JSON array arrives as one object, the way the real one does.
        Write-Output -NoEnumerate @($hit | Select-Object -Skip (($page - 1) * $per) -First $per)
        return
    }
    if ($Method -eq 'POST' -and $path -eq 'issues') {
        $script:Next++
        $i = Add-FakeIssue $script:Next ([string]$b.title) @($b.labels)
        [void]$i.comments.Add([string]$b.body)
        return [pscustomobject]@{ number = $i.number }
    }
    if ($Method -eq 'POST' -and $path -match '^issues/(\d+)/comments$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        [void]$i.comments.Add([string]$b.body)
        return [pscustomobject]@{ id = 1 }
    }
    if ($Method -eq 'POST' -and $path -eq 'pulls') {
        if ($script:Branches -notcontains [string]$b.head) { throw 'HTTP 422: Validation Failed (head invalid)' }
        if ([string]$b.base -ne 'main') { throw 'a pull request against something other than main' }
        $script:Next++
        $i = Add-FakeIssue $script:Next ([string]$b.title) @() -Pr
        $i.draft = [bool]$b.draft
        $i.head = [string]$b.head
        return [pscustomobject]@{ number = $i.number }
    }
    if ($Method -eq 'POST' -and $path -match '^issues/(\d+)/labels$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        $i.labels = @($i.labels) + @($b.labels)
        return @()
    }
    if ($Method -eq 'PATCH' -and $path -match '^pulls/(\d+)$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        if (-not $i.pull_request) { throw 'pulls/ for an issue' }
        $i.state = [string]$b.state
        return [pscustomobject]@{ number = $i.number }
    }
    if ($Method -eq 'PATCH' -and $path -match '^issues/(\d+)$') {
        $i = Find-FakeIssue ([int]$Matches[1])
        $i.state = [string]$b.state
        $i.state_reason = [string]$b.PSObject.Properties['state_reason']?.Value
        if ($b.PSObject.Properties['body']) { $i.body = [string]$b.body }
        return [pscustomobject]@{ number = $i.number }
    }
    throw "unexpected call $Method $path"
}

$env:GH_TOKEN = 'not-a-token'
$env:REPO = 'tester/thornswood'
. (Join-Path $repo 'scripts\release\Promote-Waits.ps1')
$run = 'https://github.com/tester/thornswood/actions/runs/'
$label = 'notice: main approval'
function Mine { return @($script:Issues | Where-Object { $_.labels -contains $label -and -not $_.pull_request }) }
function Standing { return @($script:Issues | Where-Object { $_.labels -contains $label -and $_.pull_request }) }

# ---- 1. nothing yet ---------------------------------------------------------------
Reset-Fake
for ($n = 1; $n -le 40; $n++) { [void](Add-FakeIssue ($n + 300) "something else $n" @('bug')) }
$said = Update-WaitsIssue -State waiting -Run ($run + '1') -Tag 'build-1.3.179'
Yes "a waiting run reads every page of labels and makes its own ($said)" (@($script:Calls | Where-Object { $_ -match '^GET .*/labels\?.*page=2' }).Count -eq 1 -and @($script:Labels | Where-Object { $_.name -eq $label }).Count -eq 1)
$m = @(Mine)
Yes '  and opens one issue with that label' ($m.Count -eq 1 -and $m[0].state -eq 'open' -and $m[0].title -eq 'Main approval waits for Patrick')
Yes '  naming the build and linking the run' ($m[0].comments[0] -match '\*\*build-1\.3\.179\*\* waits for Patrick''s approval' -and $m[0].comments[0].Contains($run + '1'))
Yes '  with the clicks on the run' ($m[0].comments[0] -match 'Review deployments, tick Main, then Approve and deploy')
Yes '  and a Done when line that says it closes by itself' ($m[0].comments[0] -match '(?m)^Done when: .*closes this by itself\.$')
Yes '  and touches no other issue' (@($script:Issues | Where-Object { $_.number -lt 2000 -and ($_.comments.Count -or $_.state -ne 'open') }).Count -eq 0)
$s = @(Standing)
Yes '  with no pull request yet, it opens one from its branch, a draft labelled for the notice and held' ($s.Count -eq 1 -and $s[0].draft -and $s[0].head -eq 'claude/project-thread-x4o1e1-notice-main-approval' -and $s[0].labels -contains 'held' -and $s[0].title -eq 'Main approval waits for Patrick')
Yes '  and tells it the same words as the issue' ($s[0].comments.Count -eq 1 -and $s[0].comments[0] -match '\*\*build-1\.3\.179\*\* waits for Patrick''s approval' -and $s[0].comments[0].Contains($run + '1') -and $s[0].comments[0] -match 'Review deployments, tick Main, then Approve and deploy')

# ---- 2. approved ------------------------------------------------------------------
$said = Update-WaitsIssue -State decided -Run ($run + '1') -Tag 'build-1.3.179' -Outcome success
Yes "approved: it says so and closes as completed ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'completed' -and $m[0].comments[-1] -match 'build-1\.3\.179\*\* was approved' -and $m[0].comments[-1].Contains($run + '1'))
Yes '  the pull request is told the same and stays open' ($s[0].state -eq 'open' -and $s[0].comments.Count -eq 2 -and $s[0].comments[-1] -match 'build-1\.3\.179\*\* was approved' -and @(Standing).Count -eq 1)

# ---- 3. the next build waits --------------------------------------------------------
$before = $script:Calls.Count
$said = Update-WaitsIssue -State waiting -Run ($run + '2') -Tag 'build-1.3.180'
$m = @(Mine)
Yes "the next wait reopens the same issue, never a second ($said)" ($m.Count -eq 1 -and $m[0].state -eq 'open' -and $m[0].comments[-1] -match 'build-1\.3\.180' -and $m[0].comments[-1].Contains($run + '2'))
Yes '  and tells the same pull request, never opening a second' (@(Standing).Count -eq 1 -and $s[0].comments[-1] -match 'build-1\.3\.180' -and $s[0].comments[-1].Contains($run + '2'))
Yes '  and does not make the label again' (@(Writes $before | Where-Object { $_ -match '/labels$' }).Count -eq 0)

# ---- 4. rejected, cancelled, and nothing open ------------------------------------------
$said = Update-WaitsIssue -State decided -Run ($run + '2') -Tag 'build-1.3.180' -Outcome failure
Yes "rejected: it says so and closes as not planned ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'not_planned' -and $m[0].comments[-1] -match 'build-1\.3\.180\*\* was rejected')
[void](Update-WaitsIssue -State waiting -Run ($run + '3') -Tag 'build-1.3.181')
$said = Update-WaitsIssue -State decided -Run ($run + '3') -Tag 'build-1.3.181' -Outcome cancelled
Yes "cancelled: it says a newer build's promotion may have taken its place, and closes ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'not_planned' -and $m[0].comments[-1] -match 'build-1\.3\.181\*\* no longer waits: its promotion was cancelled')
Yes '  the pull request heard each: rejected, the next wait, cancelled' ($s[0].comments.Count -eq 6 -and $s[0].comments[3] -match 'build-1\.3\.180\*\* was rejected' -and $s[0].comments[4] -match 'build-1\.3\.181\*\* waits' -and $s[0].comments[5] -match 'build-1\.3\.181\*\* no longer waits' -and $s[0].state -eq 'open')
$before = $script:Calls.Count
$said = Update-WaitsIssue -State decided -Run ($run + '4') -Tag 'build-1.3.182' -Outcome success
Yes "with nothing open, a decided run writes nothing ($said)" ((Writes $before).Count -eq 0)

# ---- 5. duplicates ---------------------------------------------------------------------
Reset-Fake
[void]$script:Labels.Add([pscustomobject]@{ name = $label })
$old = Add-FakeIssue 905 'Main approval waits for Patrick' @($label)
$old.state = 'closed'
$shut = Add-FakeIssue 904 'Main approval waits for Patrick' @($label) -Pr
$shut.state = 'closed'
$pr = Add-FakeIssue 906 'Main approval waits for Patrick' @($label) -Pr
$dup = Add-FakeIssue 1120 'Main approval waits for Patrick' @($label)
$pr2 = Add-FakeIssue 1121 'Main approval waits for Patrick' @($label) -Pr
$said = Update-WaitsIssue -State waiting -Run ($run + '5') -Tag 'build-1.3.183'
Yes "the oldest issue is kept and reopened ($said)" ($old.state -eq 'open' -and $old.comments[-1] -match 'build-1\.3\.183')
Yes '  the other open one is closed as its duplicate' ($dup.state -eq 'closed' -and @($dup.comments | Where-Object { $_ -match 'duplicate of #905' }).Count -eq 1)
Yes '  only the oldest open pull request is told, and no pull request is closed or reopened' ($pr.comments.Count -eq 1 -and $pr.comments[0] -match 'build-1\.3\.183' -and $pr2.comments.Count -eq 0 -and $pr2.state -eq 'open' -and $shut.state -eq 'closed' -and $shut.comments.Count -eq 0)

# ---- 6. the pull request closed, gone, and its branch gone ------------------------------
Reset-Fake
[void]$script:Labels.Add([pscustomobject]@{ name = $label })
$shut = Add-FakeIssue 910 'Main approval waits for Patrick' @($label, 'held') -Pr
$shut.state = 'closed'
$before = $script:Calls.Count
$said = Update-WaitsIssue -State waiting -Run ($run + '6') -Tag 'build-1.3.184'
Yes "a closed pull request is reopened and told ($said)" ($shut.state -eq 'open' -and $shut.comments[-1] -match 'build-1\.3\.184' -and @(Writes $before | Where-Object { $_ -match '^PATCH .*/pulls/910$' }).Count -eq 1 -and @(Standing).Count -eq 1)
Reset-Fake
[void]$script:Labels.Add([pscustomobject]@{ name = $label })
$script:Branches = @()
$threw = ''
try { [void](Update-WaitsIssue -State waiting -Run ($run + '7') -Tag 'build-1.3.185') } catch { $threw = $_.Exception.Message }
Yes "with no pull request and its branch gone, the run fails and names the branch ($threw)" ($threw -match 'could not be opened from claude/project-thread-x4o1e1-notice-main-approval')
$m = @(Mine)
Yes '  after the issue was told, so the record is there' ($m.Count -eq 1 -and $m[0].comments[0] -match 'build-1\.3\.185')

# ---- a hotfix (#9810) ---------------------------------------------------------------------
Reset-Fake
[void](Update-WaitsIssue -State waiting -Run ($run + '8') -Tag 'build-1.3.187' -HotfixOf 'build-1.3.180')
[void](Update-WaitsIssue -State waiting -Run ($run + '9') -Tag 'build-1.3.188')
$told = @(@(Standing)[0].comments)
Yes 'a hotfix that waits says it is one, what it stands on and that Dev does not run it, and no other build does' ($told.Count -eq 2 -and
    $told[0] -match 'It is a hotfix: \*\*build-1\.3\.180\*\*, which Main runs now, plus the fix and nothing else' -and $told[1] -notmatch 'hotfix')

# ---- what it changes, at one address (23 Dec 2026) ----------------------------------------
function Rel([int]$n, [string]$body, [bool]$draft = $false, [string]$name = '') { [pscustomobject]@{ tag_name = "build-1.3.$n"; draft = $draft; name = $name; body = $body } }
$rels = @((Rel 9 'Before'), (Rel 10 "What Main has"), (Rel 101 "A newer one`n- not asked for"), (Rel 12 "Raven Rock is led by a Councilor`r`n- The seat has a new name.`r`n"), (Rel 11 'One line only'),
    (Rel 13 'Never out' $true), (Rel 14 "The last one`n- Last."), ([pscustomobject]@{ tag_name = 'main-build-1.3.12'; draft = $false; name = ''; body = 'a package' }))
$c = Get-WaitsChanges -Releases $rels -Main 'build-1.3.10' -Tag 'build-1.3.14'
Yes 'what it changes is each build since the one Main runs, newest first, in its own words' ($c -ceq "Main runs **build-1.3.10** now. What changes:`n`n<details><summary>The last one (build-1.3.14)</summary>`n`n- Last.`n`n</details>`n`n<details><summary>Raven Rock is led by a Councilor (build-1.3.12)</summary>`n`n- The seat has a new name.`n`n</details>`n`nOne line only (build-1.3.11)")
$c = Get-WaitsChanges -Releases ($rels + (Rel 15 "The fix`n- Only this." $false 'Hotfix build-1.3.15 on build-1.3.10')) -Main 'build-1.3.10' -Tag 'build-1.3.15' -HotfixOf 'build-1.3.10'
Yes '  for a hotfix, only its own' ($c -ceq "Main runs **build-1.3.10** now. What changes:`n`n<details><summary>The fix (build-1.3.15)</summary>`n`n- Only this.`n`n</details>")
$c = Get-WaitsChanges -Releases $rels -Main 'build-1.3.14' -Tag 'build-1.3.11'
Yes '  and for an older build, that Main goes back' ($c -ceq 'Main runs **build-1.3.14** now, so this puts Main back to an older build.')
$c = Get-WaitsChanges -Releases @(1..80 | ForEach-Object { Rel (100 + $_) ('x' * 1000) }) -Main 'build-1.3.100' -Tag 'build-1.3.180'
Yes '  within what GitHub takes in an issue, saying how many are left out and where they are' ($c.Length -lt 61000 -and $c -match 'And \d+ older builds, each on its own Release: https://github\.com/tester/thornswood/releases$')
Reset-Fake
[void](Update-WaitsIssue -State waiting -Run ($run + '20') -Tag 'build-1.3.11')
[void](Update-WaitsIssue -State decided -Run ($run + '20') -Tag 'build-1.3.11' -Outcome cancelled)
$i = @(Mine)[0]
Yes 'once a wait is over the issue says nothing waits, and how it ended' ($i.body.StartsWith("Nothing waits for Patrick's approval now.") -and $i.body -match 'build-1\.3\.11\*\* no longer waits')
[void](Update-WaitsIssue -State waiting -Run ($run + '21') -Tag 'build-1.3.12' -Changes 'What changes: X')
Yes '  and the next wait puts its own build, link and changes there, never the last one''s' ($i.body.StartsWith('**build-1.3.12** waits') -and $i.body.Contains($run + '21') -and $i.body.Contains('What changes: X') -and -not $i.body.Contains('build-1.3.11'))
[void](Update-WaitsIssue -State waiting -Run ($run + '22') -Tag 'build-1.3.14' -Changes 'What changes: Y')
Yes '  also when the issue was still open' ($i.state -eq 'open' -and $i.body.StartsWith('**build-1.3.14** waits') -and $i.body.Contains($run + '22') -and -not $i.body.Contains('build-1.3.12'))

# ---- 7. the workflow runs it --------------------------------------------------------------
$y = [IO.File]::ReadAllText((Join-Path $repo '.github\workflows\promote-main.yml')) -replace "`r`n", "`n"
function Get-JobBlock([string]$Id) {
    $at = $y.IndexOf("`n  ${Id}:`n")
    if ($at -lt 0) { return '' }
    $rest = $y.Substring($at + 1)
    $next = [regex]::Match($rest.Substring(1), '(?m)^  [A-Za-z0-9_-]+:\s*$')
    if ($next.Success) { return $rest.Substring(0, $next.Index + 1) } else { return $rest }
}
$waits = Get-JobBlock 'waits'
$decided = Get-JobBlock 'decided'
$promote = Get-JobBlock 'promote'
Yes 'promote-main.yml: the waits job needs only the check, so it runs while the promote job waits' ($waits -match '(?m)^    needs: check\s*$' -and $promote -match '(?m)^    needs: check\s*$' -and $promote -match '(?m)^    environment:\s*\n      name: Main\s*$')
Yes '  and runs Promote-Waits.ps1 -State waiting with the token, the repository, the run and the tag' ($waits.Contains('./scripts/release/Promote-Waits.ps1 -State waiting') -and $waits.Contains('GH_TOKEN: ${{ github.token }}') -and
    $waits.Contains('REPO: ${{ github.repository }}') -and $waits.Contains('RUN: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}') -and $waits.Contains('TAG: ${{ inputs.tag }}') -and
    $waits.Contains('HOTFIX_OF: ${{ needs.check.outputs.hotfix_of }}'))
Yes '  the decided job comes after the wait and the waits job, even when the run was cancelled, once the check passed' ($decided -match '(?m)^    needs: \[check, promote, waits\]\s*$' -and $decided.Contains("if: `${{ always() && needs.check.result == 'success' }}"))
Yes '  and hands on how the wait ended' ($decided.Contains('./scripts/release/Promote-Waits.ps1 -State decided') -and $decided.Contains('OUTCOME: ${{ needs.promote.result }}') -and $decided.Contains('TAG: ${{ inputs.tag }}'))
$perm = '(?m)^    permissions:\s*\n      contents: read\s*\n      issues: write\s*\n      pull-requests: write\s*\n    steps:'
$permWaits = $perm.Replace('      issues: write', '      deployments: read\s*\n      issues: write')
Yes '  each with contents: read, issues: write and pull-requests: write, the first with deployments: read too, nothing else, outside any environment, and no secret' ($waits -match $permWaits -and $decided -match $perm -and
    $waits -notmatch '(?m)^\s+environment:' -and $decided -notmatch '(?m)^\s+environment:' -and $waits -notmatch 'secrets\.' -and $decided -notmatch 'secrets\.')
Yes '  and the tag reaches the script through env, never pasted into a run line' (-not (($waits + $decided) -cmatch '(?m)^\s+run:.*\$\{\{'))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
