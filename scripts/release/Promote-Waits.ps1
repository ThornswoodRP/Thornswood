<#
  Promote-Waits.ps1

  Keeps one issue on the board open while a promotion to main waits for
  Patrick's approval, and closes it once the wait is over. Run by
  .github/workflows/promote-main.yml with GH_TOKEN, REPO, RUN and TAG set:

      .\scripts\release\Promote-Waits.ps1 -State waiting
      .\scripts\release\Promote-Waits.ps1 -State decided -Outcome <result>

  waiting  the moment the run starts waiting in the Main environment: the
           issue labelled "notice: main approval" is opened (or reopened)
           and gets a comment naming the build and linking the run.
  decided  once the wait is over: a comment says how it ended (approved,
           rejected, or cancelled by a newer build's promotion) and the
           issue is closed.

  WHY (6 Dec 2026). promote-on-dev.yml starts a promotion for every build Dev
  runs, and each one waits for Patrick's "Review deployments" approval.
  Nothing said one was waiting: build-1.3.178 waited from 2:05 PM Mountain
  on 6 Dec until Patrick asked why it was not on his report page. The run
  itself now says so where Claude sessions are woken by GitHub's own events:
  the same issue every time, so the Desk follows one issue number and is told
  each time a run starts or stops waiting, and puts it on the page.

  One issue, never two: it is found by its label, the oldest is kept and any
  other open one is closed as a duplicate. The label is made the first time.
  The token is the workflow's own GITHUB_TOKEN (issues: write). Nothing here
  prints it. tests\test-promote-waits.ps1 runs this against a stand-in GitHub.
#>
[CmdletBinding()]
param(
    [ValidateSet('waiting', 'decided', '')]
    [string]$State = '',
    # The promote job's result: success, failure, cancelled or skipped.
    [string]$Outcome = $env:OUTCOME,
    [string]$Tag = $env:TAG
)

$ErrorActionPreference = 'Stop'

$script:WaitsLabel = 'notice: main approval'
$script:WaitsTitle = 'Main approval waits for Patrick'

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

# Every issue (not pull request) with the label, open or closed, oldest first,
# from every page.
function Get-WaitsIssues {
    $found = @()
    $page = 1
    $label = [uri]::EscapeDataString($script:WaitsLabel)
    while ($true) {
        $batch = @(Invoke-WaitsApi 'GET' ("issues?labels=$label&state=all&sort=created&direction=asc&per_page=100&page=$page"))
        foreach ($i in $batch) { if (-not $i.pull_request) { $found += $i } }
        if ($batch.Count -lt 100) { break }
        $page++
        if ($page -gt 50) { throw 'More than 5,000 issues with the label: stopped reading pages.' }
    }
    return @($found | Sort-Object { [int]$_.number })
}

# What the job does. Returns one line saying what it did.
function Update-WaitsIssue {
    param([ValidateSet('waiting', 'decided')][string]$State, [string]$Run, [string]$Tag, [string]$Outcome = '')
    $said = @()
    if ($State -eq 'waiting' -and (Confirm-WaitsLabel)) { $said += "made the label $script:WaitsLabel" }
    $all = @(Get-WaitsIssues)
    $keep = $(if ($all.Count) { $all[0] } else { $null })

    foreach ($d in ($all | Select-Object -Skip 1 | Where-Object { [string]$_.state -eq 'open' })) {
        [void](Invoke-WaitsApi 'POST' "issues/$($d.number)/comments" @{ body = "A duplicate of #$($keep.number), which says every wait for Patrick's approval from here on." })
        [void](Invoke-WaitsApi 'PATCH' "issues/$($d.number)" @{ state = 'closed'; state_reason = 'not_planned' })
        $said += "closed #$($d.number) as a duplicate of #$($keep.number)"
    }

    if ($State -eq 'waiting') {
        $line = "**$Tag** waits for Patrick's approval to go on main: $Run`n`nOn the run: Review deployments, tick Main, then Approve and deploy."
        if ($null -eq $keep) {
            $body = "Open while a promotion to main waits for Patrick's approval; promote-main.yml opens it when a run starts waiting in the Main environment and closes it when the wait is over. Each wait is a comment with its run.`n`n$line`n`nDone when: the run is approved, rejected or replaced by a newer build's promotion, which closes this by itself."
            $i = Invoke-WaitsApi 'POST' 'issues' @{ title = $script:WaitsTitle; body = $body; labels = @($script:WaitsLabel) }
            $said += "opened #$($i.number) for $Tag"
        } else {
            if ([string]$keep.state -ne 'open') {
                [void](Invoke-WaitsApi 'PATCH' "issues/$($keep.number)" @{ state = 'open' })
                $said += "reopened #$($keep.number)"
            }
            [void](Invoke-WaitsApi 'POST' "issues/$($keep.number)/comments" @{ body = $line })
            $said += "said $Tag waits on #$($keep.number)"
        }
    } else {
        $how = switch ($Outcome) {
            'success'   { "**$Tag** was approved and goes on main now: $Run" }
            'failure'   { "**$Tag** was rejected, so it does not go on main: $Run" }
            default     { "**$Tag** no longer waits: its promotion was cancelled, as when a newer build's promotion takes its place: $Run" }
        }
        if ($null -ne $keep -and [string]$keep.state -eq 'open') {
            [void](Invoke-WaitsApi 'POST' "issues/$($keep.number)/comments" @{ body = $how })
            $reason = $(if ($Outcome -eq 'success') { 'completed' } else { 'not_planned' })
            [void](Invoke-WaitsApi 'PATCH' "issues/$($keep.number)" @{ state = 'closed'; state_reason = $reason })
            $said += "closed #$($keep.number), $Tag $(if ($Outcome -eq 'success') { 'approved' } else { 'no longer waits' })"
        } else {
            $said += 'nothing open, nothing to close'
        }
    }
    return ($said -join '; ')
}

if ($State) {
    foreach ($n in 'GH_TOKEN', 'REPO', 'RUN') {
        if (-not [Environment]::GetEnvironmentVariable($n)) { throw "$n is not set. promote-main.yml sets it." }
    }
    if (-not $Tag) { throw 'TAG is not set. promote-main.yml sets it.' }
    Write-Host (Update-WaitsIssue -State $State -Run $env:RUN -Tag $Tag -Outcome $Outcome)
}
