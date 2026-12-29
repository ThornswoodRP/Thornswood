<#
  New-MainNews.ps1

      pwsh -NoProfile -File scripts/release/New-MainNews.ps1 -Tag build-1.3.<n> [-DryRun]

  Writes the news of one Main update: everything the live server and Main's
  launchers got since Main's update before, as one note (#10489). Run by
  .github/workflows/main-news.yml once the box says Main runs the build.

  WHY. Main takes many builds at once: on 24 December 2026 it went from
  build-1.3.218 to build-1.3.288, seventy builds. Nothing said what that one
  update was. The site's and the launcher's News had an entry for each build
  and showed the newest, so most of it was never in them, and the bot joined
  the seventy notes itself into a list of first headlines. Patrick, 27
  December: one entry for each Main update, dated the day it reached Main.

  WHAT IT MAKES. A Release with no files, on the tag main-news-1.3.<n>, titled
  "Main build-1.3.<n> after build-1.3.<m>", m being the highest build Main ran
  before it, so each one names the next older one. Its body is the note
  (NewsPost.OfBuilds in tools\ReleaseNotes\NoteRules.cs): each line once under
  the heading of its area, without the repairs of faults only Dev had. What
  only staff have is there under "Staff only", which the site and the launcher
  leave out and the bot takes to #staff-news. It is published after Main runs
  the build, so its date is the day people got it. The site (news.js), the
  launcher (ReleaseNews.cs) and the bot (bot_news.py) all read this one.

  WHICH BUILDS. Every published build Release numbered after the highest
  build of main that Main ever ran, up to this one. A hotfix (#9810) stands on
  the build Main ran and tells its own note alone; the builds after it are
  counted from the build it stood on, without the lines the hotfix told. Main
  put back on an older build gets a note that says so, since nothing of it
  is new. When the tag has its news already nothing is made.

  Exit 0: made, or already there. Exit 1: GitHub could not be read or
  written, and why. -DryRun prints the note and writes nothing.
  tests\test-10489-main-news.ps1 drives it.
#>
[CmdletBinding()]
param(
    [string]$Tag = '',
    [string]$Repo = $(if ($env:GITHUB_REPOSITORY) { $env:GITHUB_REPOSITORY } else { 'ThornswoodRP/Thornswood' }),
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'HotfixPromotion.ps1')

function Get-MainNewsNumber([string]$t) { if ($t -cmatch '^build-1\.3\.(\d{1,5})$') { return [int]$Matches[1] } return -1 }

# The build Releases Main ever ran, before the one $Tag's news is of: each a
# Deployment to Main whose payload names it and one of whose statuses is a
# success. Every page is read, since the ones for a waiting job stand between.
function Get-MainNewsRan([string]$Tag, [string]$Repo, [scriptblock]$Api) {
    $ran = New-Object System.Collections.Generic.List[string]
    for ($page = 1; ; $page++) {
        $got = @(& $Api "repos/$Repo/deployments?environment=Main&per_page=100&page=$page" | ForEach-Object { $_ })
        foreach ($d in $got) {
            $p = $d.payload
            if ($p -is [string]) { try { $p = $p | ConvertFrom-Json } catch { continue } }
            if ($null -eq $p -or -not $p.PSObject.Properties['release']) { continue }
            $t = [string]$p.release
            if ((Get-MainNewsNumber $t) -lt 0 -or $t -ceq $Tag -or $ran.Contains($t)) { continue }
            $st = @(& $Api "repos/$Repo/deployments/$($d.id)/statuses?per_page=100" | ForEach-Object { $_ })
            if (@($st | Where-Object { $_ -and $_.state -eq 'success' }).Count) { $ran.Add($t) }
        }
        if ($got.Count -lt 100) { break }
    }
    return $ran.ToArray()
}

# The note of the update that put $Tag on Main: @{ Title; Body }.
# $Before is main-news-before.json's builds, by tag.
function Get-MainNews([string]$Tag, [object[]]$Releases, [string[]]$Ran, $Before) {
    $byTag = @{}
    foreach ($r in $Releases) { if (-not $r.draft) { $byTag[[string]$r.tag_name] = $r } }
    if (-not $byTag.ContainsKey($Tag)) { throw "there is no published Release $Tag" }
    # The build of main a build is or, for a hotfix, stands on in the end.
    $under = { param($t) while ($byTag.ContainsKey($t)) { $u = Get-HotfixReleaseOf $byTag[$t]; if (-not $u) { break }; $t = $u }; return $t }
    $words = {
        param($t)
        $b = [string]$byTag[$t].body
        if ($b -notmatch '(?m)^### ' -and $Before -and $Before.PSObject.Properties[$t]) { return [string]$Before.$t }
        return $b
    }
    $from = -1
    foreach ($t in $Ran) { $from = [Math]::Max($from, (Get-MainNewsNumber (& $under $t))) }
    $ranTop = [int]($Ran | ForEach-Object { Get-MainNewsNumber $_ } | Measure-Object -Maximum).Maximum
    $title = "Main $Tag after build-1.3.$ranTop"
    $on = & $under $Tag
    if ($on -cne $Tag) {
        $body = [Thornswood.ReleaseNotes.NewsPost]::OfBuilds([string[]]@(& $words $Tag), $true)
    } elseif ((Get-MainNewsNumber $Tag) -le $from) {
        $body = "Main went back to an earlier version`n### Server`n- The newest changes are off Main for now. They come back with a later update."
    } else {
        $to = Get-MainNewsNumber $Tag
        $tags = @($byTag.Keys | Where-Object { $n = Get-MainNewsNumber $_; $n -gt $from -and $n -le $to -and [string]$byTag[$_].name -ceq "Release $_" } | Sort-Object { Get-MainNewsNumber $_ })
        $told = @($Ran | Where-Object { (Get-MainNewsNumber $_) -gt $from -and $byTag.ContainsKey($_) } | ForEach-Object { & $words $_ })
        $body = [Thornswood.ReleaseNotes.NewsPost]::OfBuilds([string[]]@($tags | ForEach-Object { & $words $_ }), $true, [string[]]$told)
    }
    if (-not $body) { $body = [Thornswood.ReleaseNotes.NewsPost]::Quiet }
    return @{ Title = $title; Body = $body }
}

if (-not $Tag) { return }   # dot-sourced by its harness
try {
    if ((Get-MainNewsNumber $Tag) -lt 0) { throw "$Tag is not a build Release tag, build-1.3.<n>" }
    $name = 'main-news-1.3.' + (Get-MainNewsNumber $Tag)
    $releases = Get-MergeReleaseList -Repo $Repo
    if (@($releases | Where-Object { -not $_.draft -and [string]$_.tag_name -ceq $name }).Count) { Write-Host "$name is out already, so nobody is told again"; exit 0 }
    if (-not $DryRun -and -not (Test-ReleaseRan -Tag $Tag -Environment 'Main' -Repo $Repo)) { throw "Main has not run ${Tag}: no Deployment of it to Main ended in success" }
    $before = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'main-news-before.json') -Raw | ConvertFrom-Json
    $news = Get-MainNews $Tag $releases (Get-MainNewsRan $Tag $Repo $script:HotfixPromotionApi) $before.builds
    Write-Host $news.Title; Write-Host ''; Write-Host $news.Body
    if ($DryRun) { exit 0 }
    $file = & (Join-Path $PSScriptRoot 'Get-ScratchDir.ps1') "$name.md"
    [IO.File]::WriteAllText($file, $news.Body + "`n", (New-Object Text.UTF8Encoding($false)))
    # On main's newest commit: GitHub lets a run's token put a tag only on a
    # commit whose workflow files are on a branch as they are (#10042), and the
    # Release has no files, so the commit says nothing.
    $tip = & $script:HotfixPromotionApi "repos/$Repo/commits/main"
    gh release create $name --target ([string]$tip.sha) --title $news.Title --notes-file $file --latest=false -R $Repo
    if ($LASTEXITCODE -ne 0) { throw "the Release $name could not be made" }
    exit 0
} catch {
    Write-Host "::error title=Main's news::$($_.Exception.Message)"
    exit 1
}
