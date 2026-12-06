<#
  test-promote-waits.ps1

      pwsh -NoProfile -File .\tests\test-promote-waits.ps1

  A promotion to main that waits for Patrick's approval says so on the board
  by itself: one issue labelled "notice: main approval", opened (or reopened)
  with a comment naming the build and linking the run when the run starts
  waiting in the Main environment, and closed with how the wait ended once it
  is over. On 6 Dec 2026 build-1.3.178 waited over an hour before anybody put
  it on Patrick's report page; the Desk follows this one issue instead.

  HOW. scripts\release\Promote-Waits.ps1 is dot-sourced with no -State, so it
  only defines its functions, and Invoke-RestMethod is a stand-in that keeps
  labels and issues in memory and answers as GitHub does: pages of 100, a
  JSON array handed down the pipe as one object, pull requests among the
  issues, the labels filter, open and closed.
    1. No label and no issue: a waiting run makes the label and opens the
       issue with it, naming the build, the run and the clicks, with a Done
       when line.
    2. Approved: a comment says so and the issue is closed as completed.
    3. The next build waits: the same issue is reopened and told, never a
       second issue, and the label is not made again.
    4. Rejected, and cancelled by a newer build's promotion: each says so
       and closes the issue as not planned; with nothing open, nothing is
       written.
    5. Two open issues with the label and a pull request with it: the oldest
       is kept, the other closed as its duplicate, the pull request left
       alone.
    6. promote-main.yml runs it: a job beside the waiting one, once the
       check passed, and a job after the wait that runs even when the run
       was cancelled, each with only contents: read and issues: write and no
       secret.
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
function Reset-Fake {
    $script:Issues = New-Object System.Collections.ArrayList
    $script:Labels = New-Object System.Collections.ArrayList
    $script:Calls = New-Object System.Collections.ArrayList
    $script:Next = 2000
    for ($n = 1; $n -le 130; $n++) { [void]$script:Labels.Add([pscustomobject]@{ name = "label $n" }) }
}
function Add-FakeIssue([int]$Number, [string]$Title, [string[]]$Labels = @(), [switch]$Pr) {
    $i = [pscustomobject]@{ number = $Number; title = $Title; state = 'open'; labels = @($Labels); comments = (New-Object System.Collections.ArrayList); pull_request = $null; state_reason = $null }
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
. (Join-Path $repo 'scripts\release\Promote-Waits.ps1')
$run = 'https://github.com/tester/thornswood/actions/runs/'
$label = 'notice: main approval'
function Mine { return @($script:Issues | Where-Object { $_.labels -contains $label -and -not $_.pull_request }) }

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

# ---- 2. approved ------------------------------------------------------------------
$said = Update-WaitsIssue -State decided -Run ($run + '1') -Tag 'build-1.3.179' -Outcome success
Yes "approved: it says so and closes as completed ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'completed' -and $m[0].comments[-1] -match 'build-1\.3\.179\*\* was approved' -and $m[0].comments[-1].Contains($run + '1'))

# ---- 3. the next build waits --------------------------------------------------------
$before = $script:Calls.Count
$said = Update-WaitsIssue -State waiting -Run ($run + '2') -Tag 'build-1.3.180'
$m = @(Mine)
Yes "the next wait reopens the same issue, never a second ($said)" ($m.Count -eq 1 -and $m[0].state -eq 'open' -and $m[0].comments[-1] -match 'build-1\.3\.180' -and $m[0].comments[-1].Contains($run + '2'))
Yes '  and does not make the label again' (@(Writes $before | Where-Object { $_ -match '/labels$' }).Count -eq 0)

# ---- 4. rejected, cancelled, and nothing open ------------------------------------------
$said = Update-WaitsIssue -State decided -Run ($run + '2') -Tag 'build-1.3.180' -Outcome failure
Yes "rejected: it says so and closes as not planned ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'not_planned' -and $m[0].comments[-1] -match 'build-1\.3\.180\*\* was rejected')
[void](Update-WaitsIssue -State waiting -Run ($run + '3') -Tag 'build-1.3.181')
$said = Update-WaitsIssue -State decided -Run ($run + '3') -Tag 'build-1.3.181' -Outcome cancelled
Yes "cancelled: it says a newer build's promotion may have taken its place, and closes ($said)" ($m[0].state -eq 'closed' -and $m[0].state_reason -eq 'not_planned' -and $m[0].comments[-1] -match 'build-1\.3\.181\*\* no longer waits: its promotion was cancelled')
$before = $script:Calls.Count
$said = Update-WaitsIssue -State decided -Run ($run + '4') -Tag 'build-1.3.182' -Outcome success
Yes "with nothing open, a decided run writes nothing ($said)" ((Writes $before).Count -eq 0)

# ---- 5. duplicates ---------------------------------------------------------------------
Reset-Fake
[void]$script:Labels.Add([pscustomobject]@{ name = $label })
$old = Add-FakeIssue 905 'Main approval waits for Patrick' @($label)
$old.state = 'closed'
$pr = Add-FakeIssue 906 'Main approval waits for Patrick' @($label) -Pr
$dup = Add-FakeIssue 1120 'Main approval waits for Patrick' @($label)
$said = Update-WaitsIssue -State waiting -Run ($run + '5') -Tag 'build-1.3.183'
Yes "the oldest is kept and reopened ($said)" ($old.state -eq 'open' -and $old.comments[-1] -match 'build-1\.3\.183')
Yes '  the other open one is closed as its duplicate' ($dup.state -eq 'closed' -and @($dup.comments | Where-Object { $_ -match 'duplicate of #905' }).Count -eq 1)
Yes '  and the pull request with the label is left alone' ($pr.state -eq 'open' -and $pr.comments.Count -eq 0)

# ---- 6. the workflow runs it --------------------------------------------------------------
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
Yes 'promote-main.yml: the waits job needs only the check, so it runs while the promote job waits' ($waits -match '(?m)^    needs: check\s*$' -and $promote -match '(?m)^    needs: check\s*$' -and $promote -match '(?m)^    environment: Main\s*$')
Yes '  and runs Promote-Waits.ps1 -State waiting with the token, the repository, the run and the tag' ($waits.Contains('./scripts/release/Promote-Waits.ps1 -State waiting') -and $waits.Contains('GH_TOKEN: ${{ github.token }}') -and
    $waits.Contains('REPO: ${{ github.repository }}') -and $waits.Contains('RUN: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}') -and $waits.Contains('TAG: ${{ inputs.tag }}'))
Yes '  the decided job comes after the wait and the waits job, even when the run was cancelled, once the check passed' ($decided -match '(?m)^    needs: \[check, promote, waits\]\s*$' -and $decided.Contains("if: `${{ always() && needs.check.result == 'success' }}"))
Yes '  and hands on how the wait ended' ($decided.Contains('./scripts/release/Promote-Waits.ps1 -State decided') -and $decided.Contains('OUTCOME: ${{ needs.promote.result }}') -and $decided.Contains('TAG: ${{ inputs.tag }}'))
$perm = '(?m)^    permissions:\s*\n      contents: read\s*\n      issues: write\s*\n    steps:'
Yes '  each with contents: read and issues: write, nothing else, outside any environment, and no secret' ($waits -match $perm -and $decided -match $perm -and
    $waits -notmatch '(?m)^\s+environment:' -and $decided -notmatch '(?m)^\s+environment:' -and $waits -notmatch 'secrets\.' -and $decided -notmatch 'secrets\.')
Yes '  and the tag reaches the script through env, never pasted into a run line' (-not (($waits + $decided) -cmatch '(?m)^\s+run:.*\$\{\{'))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
