<#
  New-Hotfix.ps1

  The first step of a hotfix (.github/workflows/hotfix.yml, #9810): finds the
  build Main runs, makes the commit of that build plus the fixes named, and
  takes the next build number for it by pushing its two tags.

      pwsh scripts/release/New-Hotfix.ps1 -Fix '<pull request numbers>'

  -Fix names pull requests already merged to main, with spaces or commas
  between. Everything else is read: what Main runs from its Deployments
  (EnginePin.ps1, Get-EngineMainRuns), each fix's commit from its pull
  request, and the numbers taken from GitHub's tags and Releases. So a hotfix
  can carry nothing that has not been through main, and main's next build has
  the fix without anybody carrying it back.

  THE NUMBER. A hotfix takes the next build-1.3.<n> above every one there is,
  so Main's launchers and the site see it as newer than what Main runs. Both
  tags, build-1.3.<n> and main-build-1.3.<n>, go up before anything is built,
  in one push that GitHub takes whole or not at all, and a tag once made is
  never moved. A merge release counting at the same moment gets the number or
  this does: when GitHub says a tag is there already, somebody else has that
  number and this counts again.

  WHY BOTH TAGS NOW. The number is held from the first minute, so a merge
  release that ends while this builds cannot put another commit's Release on
  it. And the box fetches the commit from GitHub, which hands over only what a
  branch or a tag reaches. Measured 22 Dec 2026 in a run of its own: the run's
  token may push both on such a commit, and a second push of a name taken is
  refused whole.

  Writes commit, tag, version, of, of_commit and fixes to -Output (the step's
  GITHUB_OUTPUT). Signed in to GitHub with GH_TOKEN. A test hands -Api, a
  stand-in for gh api, and a -RepoDir whose origin is a folder.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Fix,
    [string]$Repo = $env:GITHUB_REPOSITORY,
    [string]$RepoDir = '.',
    [string]$Main = 'origin/main',
    [string]$Output = $env:GITHUB_OUTPUT,
    [scriptblock]$Api = $null,
    [string]$ReleasesFile = ''
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'EnginePin.ps1')
. (Join-Path $PSScriptRoot 'MergeRelease.ps1')
. (Join-Path $PSScriptRoot 'HotfixCommit.ps1')
if (-not $Repo) { $Repo = 'ThornswoodRP/Thornswood' }

function Stop-Hotfix([string]$Why) {
    Write-Host ('::error title=No hotfix was made::' + $Why)
    exit 1
}
function Say-Output([string]$Line) { if ($Output) { Add-Content -LiteralPath $Output -Value $Line } }

if (-not $Api) {
    $Api = {
        param($path)
        $raw = gh api $path
        if ($LASTEXITCODE -ne 0) { throw "GitHub did not answer $path (gh exit $LASTEXITCODE)" }
        return (($raw -join "`n") | ConvertFrom-Json)
    }
}

$asked = @($Fix -split '[\s,]+' | Where-Object { $_ } | ForEach-Object { $_.TrimStart('#') })
if (-not $asked.Count -or @($asked | Where-Object { $_ -notmatch '^\d{1,6}$' }).Count) { Stop-Hotfix "'$Fix' names no pull requests: give their numbers, with spaces between" }

try {
    $mainSha = Read-HotfixGit $RepoDir @('rev-parse', '--verify', ($Main + '^{commit}'))
    $live = Get-EngineMainRuns $Api
    Write-Host "Main runs $($live.Release), commit $($live.Commit)"
    $has = Invoke-HotfixGit $RepoDir @('cat-file', '-e', ($live.Commit + ':.github/actions/build-release/action.yml'))
    if ($has.Code -ne 0) {
        Stop-Hotfix ("$($live.Release), which Main runs, is from before hotfixes could be built (#9810): a hotfix is built the way its live build was, by .github/actions/build-release, and that build has none. " +
            'Promote a newer build first (promote-main.yml), and hotfix that one')
    }
    $commits = @()
    foreach ($n in $asked) {
        $pr = & $Api "repos/$Repo/pulls/$n"
        if (-not $pr.merged -or [string]$pr.base.ref -cne 'main') { Stop-Hotfix "#$n is not merged to main. Merge the fix first: it reaches Main from there, and every later build has it" }
        if ([string]$pr.merge_commit_sha -cnotmatch '^[0-9a-f]{40}$') { Stop-Hotfix "GitHub names no commit for the merge of #$n" }
        $commits += [string]$pr.merge_commit_sha
        Write-Host "the fix #$n, $($pr.title): $($pr.merge_commit_sha)"
    }
    $commit = New-HotfixCommit -Live $live.Commit -Main $mainSha -Fix $commits -RepoDir $RepoDir
    # The same look the box and promote-main.yml take, before anything goes up.
    $why = Get-HotfixCommitProblem -Commit $commit -MainRef $mainSha -RepoDir $RepoDir
    if ($why) { Stop-Hotfix "the commit made does not hold: $why" }
    $carried = @((Read-HotfixCommit -Commit $commit -RepoDir $RepoDir).Fixes)
    Write-Host "the hotfix's commit is $commit, with $($carried.Count) fix(es) on main's $($live.Release)"

    $auth = @()
    if ($env:GH_TOKEN) {
        $basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$($env:GH_TOKEN)"))
        $auth = @('-c', "http.https://github.com/.extraheader=AUTHORIZATION: basic $basic")
    }
    $before = ''
    while ($true) {
        $refs = Read-HotfixGit $RepoDir ($auth + @('ls-remote', '--tags', 'origin', 'build-1.3.*', 'main-build-1.3.*'))
        $taken = @($refs -split "`r?`n" | Where-Object { $_ } | ForEach-Object { ($_ -split "`t", 2)[1] -replace '^refs/tags/', '' -replace '\^\{\}$', '' })
        # Drafts too, which have no tag yet.
        $taken += @(Get-MergeReleaseList -Repo $Repo -ReleasesFile $ReleasesFile | ForEach-Object { [string]$_.tag_name })
        $name = New-MergeReleaseNames -Taken $taken
        # Every turn here is somebody else having taken a number, so the count
        # has moved. If it has not, something else refuses the tags.
        if ($name.Tag -ceq $before) { Stop-Hotfix "GitHub says $before is taken and lists no such tag or Release" }
        $before = $name.Tag
        $push = Invoke-HotfixGit $RepoDir ($auth + @('push', '--porcelain', '--atomic', 'origin', "${commit}:refs/tags/$($name.Tag)", "${commit}:refs/tags/main-$($name.Tag)"))
        if ($push.Code -eq 0) { break }
        $said = ($push.Text + "`n" + $push.Err).Trim()
        if ($said -notmatch 'already exists|\[rejected\]|cannot lock ref') { Stop-Hotfix "GitHub refused the tags of $($name.Tag): $said" }
        Write-Host "$($name.Tag) was taken by another release just now, so the next number is counted"
    }
} catch { Stop-Hotfix $_.Exception.Message }

Write-Host "the hotfix is $($name.Tag), on $($live.Release)"
Say-Output "commit=$commit"
Say-Output "tag=$($name.Tag)"
Say-Output "version=$($name.Velopack)"
Say-Output "of=$($live.Release)"
Say-Output "of_commit=$($live.Commit)"
Say-Output "fixes=$($carried -join ' ')"
if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value "**$($name.Tag)** is **$($live.Release)**, which Main runs, plus $(($asked | ForEach-Object { '#' + $_ }) -join ', ')." }
exit 0
