<#
  Promote-Waits.ps1

  Keeps one issue on the board open while a promotion to main waits for
  Patrick's approval, and closes it once the wait is over. Run by
  .github/workflows/promote-main.yml with GH_TOKEN, REPO, RUN and TAG set:

      .\scripts\release\Promote-Waits.ps1 -State waiting
      .\scripts\release\Promote-Waits.ps1 -State decided -Outcome <result>

  waiting  the moment the run starts waiting in the Main environment: the
           issue labelled "notice: main approval" is opened (or reopened)
           and gets a comment naming the build and linking the run, and the
           standing draft pull request with that label gets the same
           comment. With HOTFIX_OF set (#9810) the comment says it is a
           hotfix, and on which build.
  decided  once the wait is over: a comment says how it ended (approved,
           rejected, or cancelled by a newer build's promotion) on both, and
           the issue is closed. The pull request stays open.

  WHY (6 Dec 2026). promote-on-dev.yml starts a promotion for every build Dev
  runs, and each one waits for Patrick's "Review deployments" approval.
  Nothing said one was waiting: build-1.3.178 waited from 2:05 PM Mountain
  on 6 Dec until Patrick asked why it was not on his report page. The run
  itself now says so where Claude sessions are woken by GitHub's own events:
  the same issue every time, so the Desk follows one issue number and is told
  each time a run starts or stops waiting, and puts it on the page.

  WHY THE PULL REQUEST (7 Dec 2026). The issue is the record, but a Claude
  session is woken only by a pull request's events: the Desk subscribed to
  issue #8219 and was told nothing when build-1.3.180 waited and when Patrick
  approved it (6 Dec, 7:08 PM to 8:20 PM Mountain). So every comment also
  goes on one standing draft pull request, labelled "notice: main approval"
  and "held", which never merges: a draft is left alone by auto-merge and
  Bramble, and "held" keeps the nightly stray check off it. The Desk
  subscribes to it once. When it is closed it is reopened; when there is none
  it is opened again from the branch it was opened from, and when that
  branch is gone too the job fails and says so.

  WHAT THE ISSUE SAYS (23 Dec 2026, #10191). Its text, and not only its newest
  comment, is what waits now: the build, the link to approve it, and what
  each build since the one Main runs changed, in the words of its own
  Release. So one address, the issue's, always opens the approval that is
  still to give, with no Claude running and nothing to keep up by hand. The
  run's own page says the same. When nothing waits the issue says that.

  One issue, never two: it is found by its label, the oldest is kept and any
  other open one is closed as a duplicate. The label is made the first time.
  The token is the workflow's own GITHUB_TOKEN (issues: write, pull-requests:
  write). Nothing here prints it. tests\test-promote-waits.ps1 runs this
  against a stand-in GitHub.
#>
[CmdletBinding()]
param(
    [ValidateSet('waiting', 'decided', '')]
    [string]$State = '',
    # The promote job's result: success, failure, cancelled or skipped.
    [string]$Outcome = $env:OUTCOME,
    [string]$Tag = $env:TAG,
    # The build a hotfix stands on (#9810), empty for any other build.
    [string]$HotfixOf = $env:HOTFIX_OF
)

$ErrorActionPreference = 'Stop'

$script:WaitsLabel = 'notice: main approval'
$script:WaitsTitle = 'Main approval waits for Patrick'
# The standing pull request's branch, which holds one notice file and never
# merges, and the label that keeps it off the nightly stray check.
$script:WaitsBranch = 'claude/project-thread-x4o1e1-notice-main-approval'
$script:HeldLabel = 'held'
$script:WaitsAbout = "Open while a promotion to main waits for Patrick's approval, and always about the newest one: promote-main.yml writes it when a run starts waiting in the Main environment and closes it when the wait is over. Each wait is a comment with its run."

# One call to the GitHub API. The tests replace this with a stand-in.
function Invoke-WaitsApi {
    param([string]$Method, [string]$Path, $Body = $null)
    $h = @{ Authorization = "Bearer $env:GH_TOKEN"; 'User-Agent' = 'thornswood-promote-main'; Accept = 'application/vnd.github+json' }
    $uri = "https://api.github.com/repos/$env:REPO/$Path"
    # Into a variable first: Invoke-RestMethod hands a JSON array down the pipe
    # as one object, and returning the variable hands on its items.
    if ($null -ne $Body) {
        $r = Invoke-RestMethod -Method $Method -Headers $h -Uri $uri -Body ($Body | ConvertTo-Json) -ContentType 'application/json'
    } else {
        $r = Invoke-RestMethod -Method $Method -Headers $h -Uri $uri
    }
    return $r
}

# The label, made the first time it is wanted.
function Confirm-WaitsLabel {
    $all = @()
    $page = 1
    while ($true) {
        $batch = @(Invoke-WaitsApi 'GET' "labels?per_page=100&page=$page")
        $all += $batch
        if ($batch.Count -lt 100) { break }
        $page++
        if ($page -gt 20) { throw 'More than 2,000 labels: stopped reading pages.' }
    }
    if (@($all | Where-Object { [string]$_.name -eq $script:WaitsLabel }).Count) { return $false }
    [void](Invoke-WaitsApi 'POST' 'labels' @{ name = $script:WaitsLabel; color = 'd93f0b'; description = 'A promotion to main waits for Patrick; promote-main.yml opens and closes it' })
    return $true
}

# Every issue and pull request with the label, open or closed, oldest first,
# from every page.
function Get-WaitsLabelled {
    $found = @()
    $page = 1
    $label = [uri]::EscapeDataString($script:WaitsLabel)
    while ($true) {
        $batch = @(Invoke-WaitsApi 'GET' ("issues?labels=$label&state=all&sort=created&direction=asc&per_page=100&page=$page"))
        $found += $batch
        if ($batch.Count -lt 100) { break }
        $page++
        if ($page -gt 50) { throw 'More than 5,000 issues with the label: stopped reading pages.' }
    }
    return @($found | Sort-Object { [int]$_.number })
}

# The standing pull request the Desk is woken by: the oldest open one with
# the label, else the oldest closed one reopened, else one opened again from
# its branch. Returns its number and what was done to find it.
function Get-WaitsPull {
    param([object[]]$Labelled)
    $pulls = @($Labelled | Where-Object { $_.pull_request })
    $open = @($pulls | Where-Object { [string]$_.state -eq 'open' })
    if ($open.Count) { return @{ number = [int]$open[0].number; said = @() } }
    if ($pulls.Count) {
        $n = [int]$pulls[0].number
        [void](Invoke-WaitsApi 'PATCH' "pulls/$n" @{ state = 'open' })
        return @{ number = $n; said = @("reopened the pull request #$n") }
    }
    $body = "Never merges. Every promotion to main that waits for Patrick's approval, and how each wait ended, is a comment here, which wakes the Claude session that puts it on his report page (scripts/release/Promote-Waits.ps1). The same comments go on the issue labelled $script:WaitsLabel, which is the record.`n`nRelease note: none"
    try {
        $p = Invoke-WaitsApi 'POST' 'pulls' @{ title = $script:WaitsTitle; head = $script:WaitsBranch; base = 'main'; draft = $true; body = $body }
    } catch {
        throw "No pull request has the label $script:WaitsLabel, and one could not be opened from $script:WaitsBranch ($($_.Exception.Message)). That branch holds one notice file that never merges; push it again from main with that file and this run opens the pull request."
    }
    [void](Invoke-WaitsApi 'POST' "issues/$($p.number)/labels" @{ labels = @($script:WaitsLabel, $script:HeldLabel) })
    return @{ number = [int]$p.number; said = @("opened the pull request #$($p.number) from $script:WaitsBranch") }
}

# What putting $Tag on Main changes, for somebody who has not followed the
# builds: each published build after the one Main runs, newest first, as one
# line that opens, in the words of its Release. A hotfix changes only what its own Release says, and
# an older build than Main's takes something out, which no Release words.
function Get-WaitsChanges {
    param([object[]]$Releases, [string]$Main, [string]$Tag, [string]$HotfixOf = '')
    $number = { param($t) if ([string]$t -cmatch '^build-1\.3\.(\d{1,9})$') { [int]$Matches[1] } else { -1 } }
    $to = & $number $Tag
    $from = & $number $Main
    if ($to -lt $from) { return "Main runs **$Main** now, so this puts Main back to an older build." }
    $builds = @($Releases | Where-Object { -not $_.draft } | Where-Object {
        $n = & $number $_.tag_name
        if ($HotfixOf) { $n -eq $to } else { $n -gt $from -and $n -le $to -and [string]$_.name -cnotmatch '^Hotfix ' }
    } | Sort-Object { & $number $_.tag_name } -Descending)
    $out = "Main runs **$Main** now. What changes:"
    for ($i = 0; $i -lt $builds.Count; $i++) {
        $text = @(([string]$builds[$i].body).Trim() -split "\r?\n")
        $title = "$([Net.WebUtility]::HtmlEncode($text[0].Trim())) ($($builds[$i].tag_name))"
        $rest = @($text | Select-Object -Skip 1 | Where-Object { $_.Trim() })
        $one = if ($rest.Count) { "`n`n<details><summary>$title</summary>`n`n$($rest -join "`n")`n`n</details>" } else { "`n`n$title" }
        # GitHub takes 65,536 characters in an issue.
        if ($out.Length + $one.Length -gt 60000) { return "$out`n`nAnd $($builds.Count - $i) older builds, each on its own Release: https://github.com/$env:REPO/releases" }
        $out += $one
    }
    return $out
}

# What the job does. Returns one line saying what it did.
function Update-WaitsIssue {
    param([ValidateSet('waiting', 'decided')][string]$State, [string]$Run, [string]$Tag, [string]$Outcome = '', [string]$HotfixOf = '', [string]$Changes = '')
    $said = @()
    if ($State -eq 'waiting' -and (Confirm-WaitsLabel)) { $said += "made the label $script:WaitsLabel" }
    $labelled = @(Get-WaitsLabelled)
    $all = @($labelled | Where-Object { -not $_.pull_request })
    $keep = $(if ($all.Count) { $all[0] } else { $null })

    foreach ($d in ($all | Select-Object -Skip 1 | Where-Object { [string]$_.state -eq 'open' })) {
        [void](Invoke-WaitsApi 'POST' "issues/$($d.number)/comments" @{ body = "A duplicate of #$($keep.number), which says every wait for Patrick's approval from here on." })
        [void](Invoke-WaitsApi 'PATCH' "issues/$($d.number)" @{ state = 'closed'; state_reason = 'not_planned' })
        $said += "closed #$($d.number) as a duplicate of #$($keep.number)"
    }

    if ($State -eq 'waiting') {
        # Said here because this comment is what his report page is written from.
        $what = $(if ($HotfixOf) { "`n`nIt is a hotfix: **$HotfixOf**, which Main runs now, plus the fix and nothing else. It passed on a copy of the live server; Dev does not run it." } else { '' })
        $line = "**$Tag** waits for Patrick's approval to go on main: $Run$what`n`nOn the run: Review deployments, tick Main, then Approve and deploy."
        $body = "$line$(if ($Changes) { "`n`n$Changes" })`n`n$script:WaitsAbout`n`nDone when: the run is approved, rejected or replaced by a newer build's promotion, which closes this by itself."
        if ($null -eq $keep) {
            $i = Invoke-WaitsApi 'POST' 'issues' @{ title = $script:WaitsTitle; body = $body; labels = @($script:WaitsLabel) }
            $said += "opened #$($i.number) for $Tag"
        } else {
            [void](Invoke-WaitsApi 'PATCH' "issues/$($keep.number)" @{ state = 'open'; body = $body })
            if ([string]$keep.state -ne 'open') {
                $said += "reopened #$($keep.number)"
            }
            [void](Invoke-WaitsApi 'POST' "issues/$($keep.number)/comments" @{ body = $line })
            $said += "said $Tag waits on #$($keep.number)"
        }
        $tell = $line
    } else {
        $how = switch ($Outcome) {
            'success'   { "**$Tag** was approved and goes on main now: $Run" }
            'failure'   { "**$Tag** was rejected, so it does not go on main: $Run" }
            default     { "**$Tag** no longer waits: its promotion was cancelled, as when a newer build's promotion takes its place: $Run" }
        }
        if ($null -ne $keep -and [string]$keep.state -eq 'open') {
            [void](Invoke-WaitsApi 'POST' "issues/$($keep.number)/comments" @{ body = $how })
            $reason = $(if ($Outcome -eq 'success') { 'completed' } else { 'not_planned' })
            [void](Invoke-WaitsApi 'PATCH' "issues/$($keep.number)" @{ state = 'closed'; state_reason = $reason; body = "Nothing waits for Patrick's approval now.`n`n$how`n`n$script:WaitsAbout" })
            $said += "closed #$($keep.number), $Tag $(if ($Outcome -eq 'success') { 'approved' } else { 'no longer waits' })"
        } else {
            # The wait was said over already, on both.
            return (($said + 'nothing open, nothing to close') -join '; ')
        }
        $tell = $how
    }
    $pull = Get-WaitsPull $labelled
    $said += $pull.said
    [void](Invoke-WaitsApi 'POST' "issues/$($pull.number)/comments" @{ body = $tell })
    $said += "told the pull request #$($pull.number)"
    return ($said -join '; ')
}

if ($State) {
    foreach ($n in 'GH_TOKEN', 'REPO', 'RUN') {
        if (-not [Environment]::GetEnvironmentVariable($n)) { throw "$n is not set. promote-main.yml sets it." }
    }
    if (-not $Tag) { throw 'TAG is not set. promote-main.yml sets it.' }
    # Read before anything is said, and said without it when it cannot be
    # read: that a build waits matters more. The job is red then all the same.
    $changes = ''
    $unread = ''
    if ($State -eq 'waiting') {
        try {
            . (Join-Path $PSScriptRoot 'HotfixPromotion.ps1')
            $main = (Get-EngineMainRuns $script:HotfixPromotionApi).Release
            $changes = Get-WaitsChanges -Releases (Get-MergeReleaseList -Repo $env:REPO) -Main $main -Tag $Tag -HotfixOf $HotfixOf
        } catch { $unread = $_.Exception.Message }
        if ($env:GITHUB_STEP_SUMMARY -and $changes) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $changes }
    }
    Write-Host (Update-WaitsIssue -State $State -Run $env:RUN -Tag $Tag -Outcome $Outcome -HotfixOf $HotfixOf -Changes $changes)
    if ($unread) { throw "It is said that $Tag waits, but not what it changes: $unread" }
}
