<#
  Release-Stopped.ps1

  Keeps one issue on the board while the Dev release is stopped, and closes
  it when a release reaches Dev again. Run by .github/workflows/
  merge-release.yml as its last job, on main only, with GH_TOKEN, REPO and
  RUN set:

      .\scripts\release\Release-Stopped.ps1 -Result failure -Jobs <names>
      .\scripts\release\Release-Stopped.ps1 -Result failure -Build <error line> -Commit <sha>
      .\scripts\release\Release-Stopped.ps1 -Result success -Tag <tag>

  failure  the open "The Dev release stopped" issue gets a comment naming
           the run and the jobs that failed; with none open, one is opened.
           With -Build it is the box's content build that failed, so no
           release job ran at all: the comment names the commit, the
           Deployment's error line and where the Deployment is.
  success  every open "The Dev release stopped" issue is closed, naming the
           tag that reached Dev, so nobody closes it by hand.

  WHY (6 Dec 2026). Every merge that changes what Thornswood ships starts a
  Dev release by itself, and a red content check stops it before anything
  is built. Nothing said so: from 2:05 PM Mountain on 6 Dec, build-1.3.178,
  four Merge release runs stopped on red content checks while about a dozen
  fixes merged, and the only sign was the runs' own red marks, which nobody
  reads. People saw no Dev release and took it for a release nobody started.
  The issue is the sign on the board, where unclaimed work is picked up.

  A FAILED CONTENT BUILD (#8395). From 01:29 to 10:00 UTC on 7 Dec every
  Content Deployment failed ("not built: Build-Content ended with exit 1"),
  so no release job ran and nothing failed in merge-release.yml, and this
  said nothing for nine hours. A failed Content Deployment now starts the
  same board job, which runs this with -Build: the build's failure is a
  stopped release like any other, and the release the next build starts
  closes it once it reaches Dev.

  The token is the workflow's own GITHUB_TOKEN (issues: write). Nothing here
  prints it. tests\test-release-stopped.ps1 runs this against a stand-in
  GitHub.
#>
[CmdletBinding()]
param(
    [ValidateSet('failure', 'success', '')]
    [string]$Result = '',
    # The names of the jobs that failed, one per line.
    [string]$Jobs = $env:FAILED_JOBS,
    # The build tag that reached Dev.
    [string]$Tag = $env:TAG,
    # A failed content build: its Deployment's error line, and the commit.
    [string]$Build = $env:BUILD_ERROR,
    [string]$Commit = $env:BUILD_COMMIT
)

$ErrorActionPreference = 'Stop'

$script:StoppedTitle = 'The Dev release stopped'

# One call to the GitHub API. The tests replace this with a stand-in.
function Invoke-StoppedApi {
    param([string]$Method, [string]$Path, $Body = $null)
    $h = @{ Authorization = "Bearer $env:GH_TOKEN"; 'User-Agent' = 'thornswood-merge-release'; Accept = 'application/vnd.github+json' }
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

# Every open issue (not pull request) with the title, oldest first, from
# every page, not only the first (#1120).
function Get-StoppedIssues {
    $found = @()
    $page = 1
    while ($true) {
        $batch = @(Invoke-StoppedApi 'GET' ("issues?state=open&sort=created&direction=asc&per_page=100&page=$page"))
        foreach ($i in $batch) {
            if ($i.pull_request) { continue }
            if ([string]$i.title -eq $script:StoppedTitle) { $found += $i }
        }
        if ($batch.Count -lt 100) { break }
        $page++
        if ($page -gt 50) { throw 'More than 5,000 open issues: stopped reading pages.' }
    }
    return @($found | Sort-Object { [int]$_.number })
}

function Close-StoppedIssue([int]$Number, [string]$Why) {
    [void](Invoke-StoppedApi 'POST' "issues/$Number/comments" @{ body = $Why })
    [void](Invoke-StoppedApi 'PATCH' "issues/$Number" @{ state = 'closed'; state_reason = 'completed' })
}

# What the job does. Returns one line saying what it did.
function Update-StoppedIssue {
    param([ValidateSet('failure', 'success')][string]$Result, [string]$Run, [string]$Jobs = '', [string]$Tag = '', [string]$Build = '', [string]$Commit = '')
    $open = @(Get-StoppedIssues)
    $said = @()

    # One issue, never two: the oldest is kept, the others go as duplicates.
    if ($open.Count -gt 1) {
        $keep = $open[0]
        foreach ($d in ($open | Select-Object -Skip 1)) {
            Close-StoppedIssue ([int]$d.number) ("A duplicate of #$($keep.number), which carries every stopped release from here on.")
            $said += "closed #$($d.number) as a duplicate of #$($keep.number)"
        }
        $open = @($keep)
    }

    if ($Result -eq 'failure') {
        $names = @(($Jobs -split "`r?`n") | ForEach-Object { $_.Trim() } | Where-Object { $_ })
        $built = ([string]$Build).Trim()
        if ($built) {
            $of = $(if ($Commit) { " of $($Commit.Substring(0, [Math]::Min(10, $Commit.Length)))" } else { '' })
            $line = "The box's content build$of failed, so no Merge release started: $Run`n`nIts error: $built"
        } else {
            $line = "A Merge release stopped before Dev got it: $Run"
            if ($names.Count) { $line += "`n`nWhat failed: " + ($names -join '; ') + '. Each failed job names the harnesses that failed in its annotations.' }
        }
        if ($open.Count) {
            [void](Invoke-StoppedApi 'POST' "issues/$($open[0].number)/comments" @{ body = $line })
            $said += "added to #$($open[0].number)"
        } else {
            $body = $line + "`n`nEvery merge since the last build on Dev waits for the next release that passes. Fix what failed at its cause; the next merge's release carries all of them.`n`nDone when: a Merge release reaches Dev, which closes this by itself."
            $i = Invoke-StoppedApi 'POST' 'issues' @{ title = $script:StoppedTitle; body = $body }
            $said += "opened #$($i.number)"
        }
    } else {
        $what = $(if ($Tag) { "$Tag reached Dev" } else { 'A Merge release reached Dev' })
        foreach ($o in $open) {
            Close-StoppedIssue ([int]$o.number) ("${what}: $Run")
            $said += "closed #$($o.number), $what"
        }
        if (-not $open.Count) { $said += 'nothing open, nothing to close' }
    }
    return ($said -join '; ')
}

if ($Result) {
    foreach ($n in 'GH_TOKEN', 'REPO', 'RUN') {
        if (-not [Environment]::GetEnvironmentVariable($n)) { throw "$n is not set. merge-release.yml sets it." }
    }
    Write-Host (Update-StoppedIssue -Result $Result -Run $env:RUN -Jobs $Jobs -Tag $Tag -Build $Build -Commit $Commit)
}
