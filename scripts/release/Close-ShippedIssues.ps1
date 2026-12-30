<#
.SYNOPSIS
  Closes the issues in Merged whose fix a main Ship carries, each with the test
  task its pull request wrote, and says which it closed and which stay open;
  with -Dev, writes the Dev test tasks a dev Ship carries, closing nothing.

.DESCRIPTION
  WHY (#3279). A fix people would notice merges with "Test task for #N" in its
  pull request, scripts\ops\Sync-Board.js moves #N to Merged (#6878: an
  open issue put in Done is closed by GitHub a second later, since GitHub
  keeps an issue's own status and a board Status of the same name together),
  .github\workflows\done-on-merge.yml writes the test task on it, ready for when a main Ship puts the fix on the
  main server testers play (#2796). Nothing did that close. It was a hand step
  for whoever ran the Ship, one issue at a time, and on 22 Oct 2026 two threads
  closed noticeable fixes at the merge instead, with no main Ship since 18 Oct,
  which sends testers to look for a fix the main server does not have. Issues
  had sat open after their runs before for the same reason: the close had no
  owner (#3192). The main Ship owns it now: Ship.ps1 runs this after it tags
  the release, with the commit the release was built from.

  WHAT IT CLOSES. Every open issue of this repository whose card is in Merged
  on the board, or still in Done from before Merged was made (26 Nov 2026), read through scripts\ops\Read-Board.ps1 (the board is read only
  through GraphQL, which a cloud session is refused, so that script reads it
  on a VPS runner and works from One and the cloud alike). For each, the
  issue's last done-on-merge comment, written by github-actions[bot], names
  the merge commit and holds the test task in a fenced block. When the shipped
  commit contains that merge, the issue gets a comment holding exactly the
  block, the "Test task:" comment the bot turns into a #test-tasks post, and
  is closed as completed, in that order, because the bot posts a test task
  when its issue closes after the comment.

  MOVED TO DONE BY HAND (#3411). A fix that spans several pull requests, a
  pin or a box change has no single "Test task for #N" pull request, so
  whoever moves its issue to Done by hand writes the line done-on-merge would
  have written, as a comment of its own, from any author:

      Fixed by <merge commit> (pull request #N).

  then either the test task in a fenced block, as done-on-merge writes it, or
  the line "No test task: nobody would notice this fix." This reads that line
  as it reads done-on-merge's comment, and the newer of the two stands: when
  the shipped commit contains the merge it names, the issue is closed with
  its test task, or with no comment when it has none. The board review of 25
  Oct 2026 (#3192) found 26 of the 36 open issues in Done moved by hand, none
  of which a main Ship could close.

  A LATER MERGE WITH NO TEST TASK. done-on-merge writes that same line for a
  pull request that says "No test task for #N". When an earlier merge left a
  test task on the issue, that test task still stands, and the issue closes
  with it once the release carries both merges. Until 23 Dec 2026 the later
  line stood alone, and eight fixes people would notice (#8886, #8984 and
  #9538 among them) were about to close with nobody asked to test them. The
  same line written by a person still stands alone.

  OPENED AGAIN (#10767). A fix that did not hold is said by opening its issue
  again, and a merge from before that finishes nothing any more: only a
  done-on-merge comment or a "Fixed by" line written after it counts. Until
  28 Dec 2026 the old comment still did, and the main release of 24 Dec closed
  #8546, #8589 and #8609, opened again four days before, with no new fix. The
  workflows' own opening does not count: Box-Step.js opens an issue whose box
  step has no output yet, and its merge still stands.

  WHAT STAYS OPEN, each said by number:
    - an issue somebody opened again after its last merge's comment;
    - an issue with done-on-merge's comment whose card is not in Merged or
      Done (#4289): the board did not move it, or someone moved it back, and
      only a person can tell which, so it is named with its card's Status;
    - an issue whose merge the shipped commit does not contain: its fix is not
      on the main server yet, so the next main Ship that carries it closes it.
      That merge has to be on main, though: one that is not, such as an id from
      before main's history was rewritten (#3684), no release will ever carry,
      so it is a stop that names the comment to put the merge's id on main in;
    - an issue in Done with neither a done-on-merge comment nor a "Fixed by"
      line: nothing says which merge finishes it, so this cannot tell whether
      the release carries it, and whoever moved it there closes it.

  DEV AND MAIN. A test task is Main, for any playtester, or Dev, with
  "Server: Dev" under its first line, for what only a developer can check;
  the bot keeps the two apart, in #test-tasks and #dev-test-tasks, and a Dev
  one stays up after the fix is on main (Patrick, 22 Oct; docs/guide/the-board.md,
  "Test tasks and known issues"). So a Dev test task never keeps an issue
  open, and the block is written unless a person wrote a "Test task:" comment
  of the same kind after the merge, which stands instead: the bot reads the
  issue's last one of each kind.

  Whether the release carries a merge is asked of git in -RepoDir, the checkout
  the Ship built from, so a shallow checkout, which cannot answer, is refused.

  A HOTFIX (#9810) is the build Main ran plus one fix, a commit of its own
  beside main's, so git says it holds what that build held and not the fix's
  merge. Its commits say which merges they are (HotfixCommit.ps1), and those
  are carried too.

  A DEV RELEASE (-Dev, #5199). A Dev test task is for developers, and goes
  up as soon as a dev release carries the fix (Patrick, 22 Oct), which was a
  hand step: done-on-merge.yml asked whoever saw the release to write it,
  with a Build: line naming it, and the step had no owner. A dev Ship runs
  this with -Dev and its release's name: for each issue in Done whose block
  is Dev and whose merge the release carries, with no Dev "Test task:"
  comment after the merge, it writes the block with its Build: line set to
  that release, and the bot posts it in #dev-test-tasks. A Main block waits
  for a main Ship, and nothing is closed. The main Ship that closes the
  issue later finds that Dev comment and writes no second one.

  NOTHING HERE FAILS A RELEASE. Ship calls it after the release is out, like
  the remirror (Publish-PostShip.ps1): a stop is a line in Ship's Done with
  the command that runs this again. Running it again closes only what is still
  open, so it can be run twice.

    .\scripts\release\Close-ShippedIssues.ps1 -Commit <sha>          close what <sha> carries
    .\scripts\release\Close-ShippedIssues.ps1 -Commit <sha> -Check   say what it would close, close nothing
    .\scripts\release\Close-ShippedIssues.ps1 -Commit <sha> -Dev -Build <dev release>   write the Dev test tasks it carries

.PARAMETER Commit
  The commit the main release was built from. Ship passes the one its release
  record names, the commit its release/main tag marks.

.PARAMETER RepoDir
  The checkout to ask git in. Defaults to the one this script is in.

.PARAMETER BoardFile
  A board.json Read-Board.ps1 already wrote, instead of reading the board
  again.

.PARAMETER GitHubRepo
  The repository whose issues are closed.

.PARAMETER Dev
  The release is a dev release: write each carried Dev test task with its
  Build: line, close nothing. Needs -Build.

.PARAMETER Build
  With -Dev, the dev release's name, as its release record gives it.

.PARAMETER DevDeployment
  With -Dev, the successful GitHub deployment ID that proves Dev runs this build.

.PARAMETER MainDeployment
  Successful Main deployment ID to confirm when publishing issue test tasks.

.PARAMETER Check
  Read and say what would close, and change nothing on GitHub. The board read
  still starts board-read.yml, which changes nothing either.

.PARAMETER NoPause
  Skip the Enter-to-close pause so Ship can call this without hanging.

.NOTES
  Exit codes: 0 when every issue the release carries is closed (or would be,
  with -Check), and 1 when something stopped, with the line before saying why.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Commit,
    [string]$RepoDir = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)),
    [string]$BoardFile,
    [string]$GitHubRepo = 'ThornswoodRP/Thornswood',
    [switch]$Check,
    [switch]$Dev,
    [string]$Build = '',
    [long]$DevDeployment = 0,
    [long]$MainDeployment = 0,
    [switch]$NoPause
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Finish([int]$code) {
    Write-Host ''
    if (-not $NoPause) { [void](Read-Host 'Enter to close') }
    exit $code
}
function Stop-Here($m) { Say "STOP. $m" 'Red'; Finish 1 }

# The footer done-on-merge.yml ends its comment with, and the line it starts
# with. Read from the comment, never from the pull request again, so what is
# posted is exactly what the issue already shows.
$Footer = '_Done on merge, .github/workflows/done-on-merge.yml_'
$MergedLine = '^Pull request #(\d+) merged \(([0-9a-fA-F]{7,40})\)'
$Robot = 'github-actions[bot]'
$HandoffFooter = '_Known issue handoff, .github/workflows/close-shipped.yml_'
$TaskMark = '^\s*test task\s*:'
# The line a person writes for an issue moved to Done by hand (#3411), first
# in its comment, and the line that says the fix needs no test task.
$HandLine = '^Fixed by ([0-9a-fA-F]{7,40}) \(pull request #(\d+)\)\.'
$HandAuthors = @('OWNER', 'MEMBER', 'COLLABORATOR')
$NoTaskLine = '(?m)^No test task: nobody would notice this fix\.\s*$'
# Only the test task's own lines go on the issue (#8127), read with
# done-on-merge.yml's grammar: a "Release note:" or "Whose work:" line ends
# the task, and after a blank line it goes on only with a line of its own (a
# numbered step, "What should happen:", "What it checks:", "Server:" or
# "Build:"). A block that
# done-on-merge wrote before that grammar, or a person's Fixed by comment,
# can hold the pull request's Release note block and draft notes under the
# test task; until 6 Dec 2026 this posted them for testers as they were.
$FieldLine = '(?i)^\s*(?:Release note|Whose work)\s*:'
$OwnLine = '(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)'
function Get-OwnLines([string]$Task) {
    $all = @(($Task -replace "`r`n", "`n") -split "`n")
    $keep = New-Object System.Collections.Generic.List[string]
    $keep.Add($all[0])
    $gap = $false
    for ($i = 1; $i -lt $all.Count; $i++) {
        $l = $all[$i]
        if ($l -match $FieldLine) { break }
        if ($gap -and $l.Trim() -and $l -notmatch $OwnLine) { break }
        $keep.Add($l)
        $gap = -not $l.Trim()
    }
    return (($keep -join "`n").Trim())
}
# Dev when "Server: Dev" is the line under the title, as the bot reads it.
function Kind-Of([string[]]$Lines) {
    if ($Lines.Count -gt 1 -and $Lines[1] -match '^\s*server\s*:\s*dev\s*$') { return 'Dev' }
    return 'Main'
}
# A Dev block with its Build: line naming the dev release that carries it:
# the bot shows that line on the post (bot.py, BUILD_LINE). The pull
# request's own Build: line, written before any release existed, is
# replaced; with none, it goes under the Server line.
$BuildLine = '^\s*(?:needs\s+)?build\s*:'
function Set-Build([string]$Task, [string]$Line) {
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($l in @($Task -split "`n")) { $lines.Add($l) }
    $at = -1
    for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match $BuildLine) { $at = $i; break } }
    if ($at -ge 0) { $lines[$at] = $Line } else { $lines.Insert([Math]::Min(2, $lines.Count), $Line) }
    for ($i = $lines.Count - 1; $i -gt $at -and $at -ge 0; $i--) { if ($lines[$i] -match $BuildLine) { $lines.RemoveAt($i) } }
    return ($lines -join "`n")
}
if ($Dev -and $Build -notmatch '^[0-9A-Za-z][0-9A-Za-z._-]*$') { Stop-Here 'a dev release is named with -Build, its release''s name (letters, digits, dots, dashes).' }

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Stop-Here 'there is no gh here to read and close the issues with.' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Here 'there is no git here to ask which merges the release carries.' }

# git in the checkout: its exit code and its lines, never thrown. Not named
# Git, which would be git itself to PowerShell and call itself for ever.
function Invoke-Git([string[]]$GitArgs) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $RepoDir @GitArgs 2>&1 | ForEach-Object { [string]$_ }); $c = $LASTEXITCODE }
    finally { $ErrorActionPreference = $old }
    return [pscustomobject]@{ Code = $c; Lines = $o; First = $(if ($o.Count) { $o[0].Trim() } else { '' }) }
}

# GitHub's REST API, as whoever gh is signed in as. Invoke-RestMethod reads
# the answer as the UTF-8 GitHub says it is, so a test task with an accent or
# a curly quote is posted back exactly as it was written; gh's own output
# would be read through the console's code page instead. The token is asked
# of gh once, kept in this process and sent only to api.github.com.
$script:Token = $null
function Invoke-GitHub([string]$Method, [string]$Path, $Body) {
    if (-not $script:Token) {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $t = @(& gh auth token 2>&1 | ForEach-Object { [string]$_ }); $c = $LASTEXITCODE }
        finally { $ErrorActionPreference = $old }
        if ($c -ne 0 -or -not $t.Count -or -not $t[0].Trim()) { throw ('gh is not signed in here (gh auth token: ' + ($t -join ' ').Trim() + '). Sign in with gh auth login, then run this again.') }
        $script:Token = $t[0].Trim()
    }
    $h = @{ Authorization = "Bearer $script:Token"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
    $a = @{ Method = $Method; Uri = ('https://api.github.com/' + $Path); Headers = $h }
    if ($null -ne $Body) {
        $a.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 6 -Compress))
        $a.ContentType = 'application/json; charset=utf-8'
    }
    try { return (Invoke-RestMethod @a) }
    catch { throw ("GitHub answered $Method $Path with: " + $_.Exception.Message) }
}

# The comments and labels of many issues at once, 25 to a question, kept in
# $script:ReadIssue by issue number and read from there by Get-Comments and
# Get-Labels. A workflow's token has 1,000 REST calls an hour for the whole
# repository. Asked one issue at a time, an issue took four of them (comments,
# labels, the test task, the close), so a Main release carrying the 286 fixes
# that waited on 23 Dec 2026 needed over 1,100 and would have stopped before
# the last were closed. GraphQL answers 25 issues in one call and counts apart
# from those. Each comment is kept in the
# shape the REST API gives it: a bot's login ends in [bot] there and not here.
# An issue GitHub does not hand back is not kept, and Get-Comments says so.
$script:ReadIssue = @{}
function Read-Issues([int[]]$Numbers) {
    $owner, $name = $GitHubRepo -split '/', 2
    $want = @($Numbers | Where-Object { -not $script:ReadIssue.ContainsKey($_) } | Sort-Object -Unique)
    for ($at = 0; $at -lt $want.Count; $at += 25) {
        $some = @($want[$at..([Math]::Min($at + 24, $want.Count - 1))])
        $parts = @($some | ForEach-Object {
                "i${_}: issue(number: $_) { labels(first: 100) { nodes { name } } timelineItems(last: 100, itemTypes: [REOPENED_EVENT]) { nodes { ... on ReopenedEvent { createdAt actor { login __typename } } } } comments(first: 100) { pageInfo { hasNextPage } nodes { databaseId createdAt body authorAssociation author { login __typename } } } }"
            })
        $ask = 'query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ' + ($parts -join ' ') + ' } }'
        $got = Invoke-GitHub 'POST' 'graphql' @{ query = $ask; variables = @{ owner = $owner; name = $name } }
        $repo = if ($got.PSObject.Properties['data'] -and $got.data) { $got.data.repository } else { $null }
        if (-not $repo) {
            $why = if ($got.PSObject.Properties['errors']) { (@($got.errors) | ForEach-Object { [string]$_.message }) -join '; ' } else { 'no data' }
            throw "GitHub did not answer for the comments of $($some.Count) issues: $why"
        }
        foreach ($n in $some) {
            $one = if ($repo.PSObject.Properties["i$n"]) { $repo."i$n" } else { $null }
            if (-not $one) { continue }
            $cs = @($one.comments.nodes | ForEach-Object {
                    $login = if (-not $_.author) { '' } elseif ($_.author.__typename -eq 'Bot') { [string]$_.author.login + '[bot]' } else { [string]$_.author.login }
                    [pscustomobject]@{ id = $_.databaseId; created_at = $_.createdAt; body = [string]$_.body; author_association = [string]$_.authorAssociation; user = [pscustomobject]@{ login = $login } }
                })
            $again = @($one.timelineItems.nodes | Where-Object { -not ($_.actor -and $_.actor.__typename -eq 'Bot' -and $_.actor.login -eq 'github-actions') } | ForEach-Object { Get-When $_.createdAt } | Sort-Object)
            $script:ReadIssue[$n] = [pscustomobject]@{
                Reopened = $(if ($again.Count) { $again[-1] } else { $null })
                Labels   = @($one.labels.nodes | ForEach-Object { [string]$_.name })
                Comments = $cs
                More     = [bool]$one.comments.pageInfo.hasNextPage
            }
        }
    }
}
# A time GitHub gives, as UTC: PowerShell 7 reads one out of JSON as a date,
# and Windows PowerShell leaves it text.
function Get-When($Time) {
    if ($Time -is [datetime]) { return $Time.ToUniversalTime() }
    return [datetime]::Parse([string]$Time, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal')
}
# Whether somebody opened the issue again after this comment was written.
function Test-OpenedSince([int]$Number, $Comment) {
    $again = $script:ReadIssue[$Number].Reopened
    return $null -ne $again -and (Get-When $Comment.created_at) -le $again
}
function Get-Labels([int]$Number) {
    if (-not $script:ReadIssue.ContainsKey($Number)) { throw "GitHub handed back nothing for issue $Number" }
    return $script:ReadIssue[$Number].Labels
}

# Every comment on an issue, oldest first: what Read-Issues holds, or, for the
# few with more than 100, a page of 100 at a time.
function Get-Comments([int]$Number) {
    if (-not $script:ReadIssue.ContainsKey($Number)) { throw "GitHub handed back nothing for issue $Number" }
    if (-not $script:ReadIssue[$Number].More) { return $script:ReadIssue[$Number].Comments }
    $all = New-Object System.Collections.Generic.List[object]
    for ($page = 1; ; $page++) {
        $got = @(Invoke-GitHub 'GET' ("repos/$GitHubRepo/issues/$Number/comments?per_page=100&page=$page") $null | ForEach-Object { $_ })
        foreach ($c in $got) { $all.Add($c) }
        if ($got.Count -lt 100) { break }
    }
    return $all.ToArray()
}

# ------------------------------------------------------------ the commit
$what = if ($Dev) { 'THE DEV TEST TASKS THIS DEV RELEASE CARRIES' + $(if ($Check) { ' (-Check, nothing changes)' } else { '' }) } elseif ($Check) { 'WHAT A MAIN SHIP WOULD CLOSE (-Check, nothing changes)' } else { 'THE DONE ISSUES THIS MAIN RELEASE CARRIES' }
Write-Host ''
Write-Host "  $what" -ForegroundColor White

if ((Invoke-Git @('rev-parse', '--is-inside-work-tree')).First -ne 'true') { Stop-Here "$RepoDir is not a git checkout." }
if ((Invoke-Git @('rev-parse', '--is-shallow-repository')).First -eq 'true') {
    Stop-Here "$RepoDir is a shallow checkout, so git cannot say which merges $Commit carries. Run this from a full clone."
}
$g = Invoke-Git @('rev-parse', '--verify', '--quiet', ($Commit + '^{commit}'))
if ($g.Code -ne 0 -or -not $g.First) { Stop-Here "commit $Commit is not in $RepoDir. git fetch origin, then run this again." }
$shipped = $g.First
Say ("  the release was built from {0}" -f $shipped.Substring(0, 12)) 'DarkGray'

# What a hotfix carries besides what it stands on, and the commit of main
# under it (A HOTFIX, above).
$fixes = @()
$onMainAt = $shipped
. (Join-Path $Here 'HotfixCommit.ps1')
if (Read-HotfixStep $RepoDir $shipped) {
    try { $hotfix = Read-HotfixCommit -Commit $shipped -RepoDir $RepoDir } catch { Stop-Here $_.Exception.Message }
    $fixes = @($hotfix.Fixes)
    $onMainAt = $hotfix.Base
    Say ("  a hotfix on {0}, with {1}" -f $hotfix.Live.Substring(0, 12), (@($fixes | ForEach-Object { $_.Substring(0, 12) }) -join ', ')) 'DarkGray'
}

if (($Dev -and $DevDeployment -gt 0) -or (-not $Dev -and $MainDeployment -gt 0)) {
    $channel = if ($Dev) { 'Dev' } else { 'Main' }
    $deploymentId = if ($Dev) { $DevDeployment } else { $MainDeployment }
    $deploymentPath = "repos/$GitHubRepo/deployments/$deploymentId"
    try {
        $deployment = Invoke-GitHub 'GET' $deploymentPath $null
        $payload = $deployment.payload
        if ($payload -is [string]) { $payload = $payload | ConvertFrom-Json }
        $latest = @(Invoke-GitHub 'GET' "$deploymentPath/statuses?per_page=1" $null)[0]
        if ($deployment.environment -ne $channel -or $deployment.sha -ne $shipped -or
            $payload.release -notmatch '^build-[0-9][0-9A-Za-z._-]*$' -or ($Dev -and $payload.release -cne $Build) -or
            $latest.state -ne 'success' -or $latest.creator.login -ne 'thornswood-box-admin[bot]') {
            Stop-Here "The $channel deployment does not confirm this build is running."
        }
    } catch { Stop-Here "The $channel deployment receipt could not be confirmed: $($_.Exception.Message)" }
}

# ------------------------------------------------------------- the board
Head 'The board'
$scratch = $null
if (-not $BoardFile) {
    $scratch = & (Join-Path $Here 'Get-ScratchDir.ps1') ('Thornswood-close-shipped-' + [Guid]::NewGuid().ToString('N'))
    $BoardFile = Join-Path $scratch 'board.json'
    $reader = Join-Path $Here '..\ops\Read-Board.ps1'
    if (-not (Test-Path -LiteralPath $reader)) { Stop-Here 'scripts\ops\Read-Board.ps1 is not on this machine, so the board cannot be read.' }
    $global:LASTEXITCODE = 0
    & $reader -OutFile $BoardFile -GitHubRepo $GitHubRepo
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $BoardFile)) {
        if ($scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue }
        Stop-Here "the board was not read (Read-Board.ps1 exit $LASTEXITCODE; the lines above say why), so nothing was closed."
    }
}
try { $board = [IO.File]::ReadAllText($BoardFile) | ConvertFrom-Json }
catch { Stop-Here "could not read ${BoardFile}: $($_.Exception.Message)" }
finally { if ($scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue } }

$done = @(@($board.items) | Where-Object {
        $_.kind -eq 'Issue' -and $_.state -eq 'OPEN' -and $_.status -in @('Merged', 'Done') -and -not $_.archived -and
        [string]$_.repo -eq $GitHubRepo -and $null -ne $_.number
    } | Sort-Object { [int]$_.number })
Say ("  {0} open issue(s) in Merged or Done, read at {1}" -f $done.Count, $board.read_at) 'DarkGray'

# An issue moved to Done by hand (#3411) is not in Done on the board: since
# #5185 a card's Status follows only what GitHub knows, and a "Fixed by" line
# in a comment is not one of those facts, so its card stays In Progress or
# Todo. Read from the board alone, every such issue stayed open for ever: on
# 15 Nov 2026 #3314, #3751 and #3752 had held their lines since 1 Nov through
# three main releases. So the open issues whose comments say "Fixed by" are
# found with GitHub's issue search as well, and each is read the same way as
# a card in Done. One the search finds whose comments hold no Fixed by line
# at the start of a comment is passed over without a word: the search matches
# the words anywhere.
$byHandOnly = New-Object 'System.Collections.Generic.HashSet[int]'
$seen = New-Object 'System.Collections.Generic.HashSet[int]'
foreach ($card in $done) { [void]$seen.Add([int]$card.number) }
$q = [uri]::EscapeDataString(('repo:{0} is:issue is:open in:comments "Fixed by"' -f $GitHubRepo))
for ($page = 1; $page -le 10; $page++) {
    try { $found = Invoke-GitHub 'GET' ("search/issues?q=$q&per_page=100&page=$page") $null }
    catch { Stop-Here "GitHub's issue search for the Fixed by lines did not answer, so nothing was closed: $($_.Exception.Message)" }
    $items = @(if ($found -and $found.PSObject.Properties['items']) { $found.items })
    foreach ($it in $items) {
        if ($it.PSObject.Properties['pull_request'] -and $it.pull_request) { continue }
        $num = [int]$it.number
        if ($seen.Add($num)) {
            [void]$byHandOnly.Add($num)
            $done += [pscustomobject]@{ number = $num; repo = $GitHubRepo; kind = 'Issue'; state = 'OPEN'; status = 'Fixed by'; archived = $false }
        }
    }
    if ($items.Count -lt 100) { break }
}
if ($byHandOnly.Count) {
    $done = @($done | Sort-Object { [int]$_.number })
    Say ("  {0} more open issue(s) with a Fixed by line, which the board does not put in Done" -f $byHandOnly.Count) 'DarkGray'
}

# A merge's done-on-merge comment whose card never reached Merged (#4289).
# board.yml moves the card when it reads the merged test task, and when that
# run is refused or dropped the comment is there and the card is not, so a
# read of Merged and Done alone passed the issue over without a word. The
# card may also have been moved back on purpose, a fix that did not hold, so
# each one is named and left open for a person: its card's Status and the
# comment are both there to read. Found with the issue search on the
# comment's footer, and held to a comment that really is done-on-merge's.
$offCard = New-Object System.Collections.Generic.List[string]
$q = [uri]::EscapeDataString(('repo:{0} is:issue is:open in:comments "{1}"' -f $GitHubRepo, 'Done on merge'))
$cardOf = @{}
foreach ($it in @($board.items)) { if ($it.kind -eq 'Issue' -and [string]$it.repo -eq $GitHubRepo -and $null -ne $it.number) { $cardOf[[int]$it.number] = [string]$it.status } }
$others = New-Object System.Collections.Generic.List[int]
for ($page = 1; $page -le 10; $page++) {
    try { $found = Invoke-GitHub 'GET' ("search/issues?q=$q&per_page=100&page=$page") $null }
    catch { Stop-Here "GitHub's issue search for the merges' done comments did not answer, so nothing was closed: $($_.Exception.Message)" }
    $items = @(if ($found -and $found.PSObject.Properties['items']) { $found.items })
    foreach ($it in $items) {
        if ($it.PSObject.Properties['pull_request'] -and $it.pull_request) { continue }
        if ($seen.Add([int]$it.number)) { $others.Add([int]$it.number) }
    }
    if ($items.Count -lt 100) { break }
}
try { Read-Issues (@($done | ForEach-Object { [int]$_.number }) + @($others)) }
catch { Stop-Here "the issues' comments could not be read, so nothing was closed: $($_.Exception.Message)" }
foreach ($num in $others) {
    try { $cs = @(Get-Comments $num) }
    catch { Stop-Here "the comments of #$num could not be read, so nothing was closed: $($_.Exception.Message)" }
    # Not $robot: PowerShell names are not case sensitive, and $Robot is the bot's login.
    $merged = @($cs | Where-Object { [string]$_.user.login -eq $Robot -and ([string]$_.body).Contains($Footer) -and ([string]$_.body) -match $MergedLine }) | Select-Object -Last 1
    # Opened again after it: not a fix waiting for a release (OPENED AGAIN).
    if (-not $merged -or (Test-OpenedSince $num $merged)) { continue }
    $offCard.Add(('#{0} ({1}, pull request #{2})' -f $num, $(if ($cardOf.ContainsKey($num)) { $cardOf[$num] } else { 'not on the board' }), [regex]::Match([string]$merged.body, $MergedLine).Groups[1].Value))
}
if ($offCard.Count) { Say ("  {0} open issue(s) with a merge's done comment whose card is not in Merged or Done" -f $offCard.Count) 'Yellow' }

# ------------------------------------------------------------ each issue
Head 'Each issue'
$closed = New-Object System.Collections.Generic.List[string]
$notCarried = New-Object System.Collections.Generic.List[string]
$noTask = New-Object System.Collections.Generic.List[string]
$knownAgain = New-Object System.Collections.Generic.List[string]
$openAgain = New-Object System.Collections.Generic.List[string]
$trouble = New-Object System.Collections.Generic.List[string]
$waitBox = New-Object System.Collections.Generic.List[string]

foreach ($card in $done) {
    $n = [int]$card.number
    try { $comments = @(Get-Comments $n) }
    catch { Say "  #${n}: $($_.Exception.Message)" 'Red'; $trouble.Add("#$n"); continue }

    # The newest of done-on-merge's comment and a person's "Fixed by" line.
    # A "Fixed by" line done-on-merge itself wrote says only that its own
    # pull request needs no test task, so a test task an earlier merge left
    # still stands (header, A LATER MERGE WITH NO TEST TASK). $newest is the
    # last merge either way.
    $mark = -1; $byHand = $false; $newest = -1; $spent = $false
    for ($i = $comments.Count - 1; $i -ge 0; $i--) {
        $c = $comments[$i]
        $body = ([string]$c.body) -replace "`r`n", "`n"
        $robots = [string]$c.user.login -eq $Robot -and $body.Contains($Footer)
        $isFixedBy = $body.TrimStart() -match $HandLine
        if (-not $isFixedBy -and -not ($robots -and $body -match $MergedLine)) { continue }
        if (Test-OpenedSince $n $c) { $spent = $true; break }
        $saysNone = $isFixedBy -and $body -match $NoTaskLine
        if ($newest -lt 0) { $newest = $i; $mark = $i; $byHand = $isFixedBy }
        elseif (-not $saysNone) { $mark = $i; $byHand = $isFixedBy }
        if (-not ($robots -and $saysNone)) { break }
    }
    if ($mark -lt 0 -and $spent) {
        Say "  #${n}: stays open, it was opened again after its last fix merged" 'DarkGray'
        $openAgain.Add("#$n")
        continue
    }
    if ($mark -lt 0) {
        if (-not $byHandOnly.Contains($n)) { $noTask.Add("#$n") }
        continue
    }

    # Staff may confirm the issue again after testing a released fix. That
    # evidence supersedes the old merge for both deployment channels.
    $reportedAgain = $false
    for ($i = $newest + 1; $i -lt $comments.Count; $i++) {
        $c = $comments[$i]
        $firstLine = (([string]$c.body).Trim() -split '\r?\n', 2)[0]
        if ($firstLine -match '^\s*Known issue\s*:\s*(.*?)\s*$' -and $Matches[1] -and
                $Matches[1] -ne 'unchanged' -and ([string]$c.user.login -eq $Robot -or
                ($c.PSObject.Properties['author_association'] -and [string]$c.author_association -in $HandAuthors))) {
            $reportedAgain = $true
            break
        }
    }
    if ($reportedAgain) {
        Say "  #${n}: stays open, staff confirmed the known issue again after this fix" 'DarkGray'
        $knownAgain.Add("#$n")
        continue
    }

    $body = ([string]$comments[$mark].body) -replace "`r`n", "`n"
    if ($byHand) {
        $m = [regex]::Match($body.TrimStart(), $HandLine)
        $merge = $m.Groups[1].Value
        $pr = $m.Groups[2].Value
        $whose = "the Fixed by line naming pull request #$pr"
    } else {
        $m = [regex]::Match($body, $MergedLine)
        $pr = $m.Groups[1].Value
        $merge = $m.Groups[2].Value
        $whose = "the done-on-merge comment for pull request #$pr"
    }
    $fence = [regex]::Match($body, '(?ms)^```\n(.*?)\n```\s*$')
    $task = if ($fence.Success) { $fence.Groups[1].Value.Trim() } else { '' }
    if ($task -match $TaskMark) { $task = Get-OwnLines $task }
    $none = $byHand -and $task -notmatch $TaskMark -and $body -match $NoTaskLine
    if ($task -notmatch $TaskMark -and -not $none) {
        Say "  #${n}: $whose holds no Test task: block and does not say it needs none, so there is nothing to close it with" 'Red'
        $trouble.Add("#$n"); continue
    }

    # A "Test task:" comment of the block's own kind, Dev or Main, written
    # after the merge's is the one that stands: the bot reads the issue's
    # last one of each kind. One of the other kind changes nothing here.
    $kind = Kind-Of (@($task -split "`n"))
    $own = $false
    for ($i = $comments.Count - 1; $i -gt $mark -and -not $none; $i--) {
        $lines = @((([string]$comments[$i].body) -replace "`r`n", "`n").Trim() -split "`n")
        if ($lines.Count -and $lines[0] -match $TaskMark -and (Kind-Of $lines) -eq $kind) { $own = $true; break }
    }

    $a = Invoke-Git @('merge-base', '--is-ancestor', $merge, $shipped)
    $held = (Invoke-Git @('rev-parse', '--verify', '--quiet', ($merge + '^{commit}'))).Code -eq 0
    $carried = $a.Code -eq 0 -or $fixes -ccontains (Invoke-Git @('rev-parse', '--verify', '--quiet', ($merge + '^{commit}'))).First
    if ($a.Code -ne 0 -and $held -and $a.Code -ne 1) {
        Say ("  #{0}: git could not say whether {1} carries {2}: {3}" -f $n, $shipped.Substring(0, 12), $merge, (($a.Lines | Select-Object -Last 1) -join '')) 'Red'
        $trouble.Add("#$n"); continue
    }
    if (-not $carried) {
        # Not in this release. That is only "not yet" when the merge is on
        # main: after the shipped commit in this checkout, or else on main as
        # GitHub has it (a merge newer than this checkout's fetch, or a
        # release built off main's line). A merge that is not on main at all
        # is never carried by any release, so the issue would stay open for
        # ever without a word: the 21 issues in Done whose comments named
        # merge ids from before main's history was rewritten (#3684) did
        # exactly that through the main Ship of 31 Oct. Said as a stop instead.
        $onMain = $held -and (Invoke-Git @('merge-base', '--is-ancestor', $onMainAt, $merge)).Code -eq 0
        $why = ''
        if (-not $onMain) {
            try {
                $cmp = Invoke-GitHub 'GET' ("repos/$GitHubRepo/compare/$merge...main?per_page=1") $null
                $status = [string]$cmp.status
                $onMain = $status -eq 'ahead' -or $status -eq 'identical'
                if (-not $onMain) { $why = "GitHub says main and it have $status" }
            } catch { $why = $_.Exception.Message }
        }
        if (-not $onMain) {
            Say ("  #{0}: $whose names merge {1}, which is not on main ({2}). Its id is from before main's history was rewritten, or wrong. Put the id that merge has on main in that comment, then run this again." -f $n, $merge, $why) 'Red'
            $trouble.Add("#$n"); continue
        }
        Say ("  #{0}: stays open, pull request #{1}'s merge {2} is not in this release" -f $n, $pr, $merge) 'DarkGray'
        $notCarried.Add("#$n"); continue
    }
    if ($newest -ne $mark) {
        $l = [regex]::Match((([string]$comments[$newest].body) -replace "`r`n", "`n").TrimStart(), $HandLine)
        $last = $l.Groups[1].Value + '^{commit}'
        if ((Invoke-Git @('merge-base', '--is-ancestor', $last, $shipped)).Code -ne 0 -and $fixes -cnotcontains (Invoke-Git @('rev-parse', '--verify', '--quiet', $last)).First) {
            Say ("  #{0}: stays open, pull request #{1}'s merge {2} is not in this release" -f $n, $l.Groups[2].Value, $l.Groups[1].Value) 'DarkGray'
            $notCarried.Add("#$n"); continue
        }
    }

    if ($Dev) {
        if ($DevDeployment -gt 0 -and -not $none -and $kind -eq 'Main' -and
                $task -match '(?i)^Test task:[^\n]+\nServer: Main[ \t]*(?:\n|$)' -and
                -not $body.Contains('<!-- tw-known-unchanged -->') -and
                (-not $byHand -or ($comments[$mark].PSObject.Properties['author_association'] -and
                  [string]$comments[$mark].author_association -in $HandAuthors)) -and
                $comments[$mark].PSObject.Properties['id']) {
            $fixId = [long]$comments[$mark].id
            $existing = 'Main task prepared for fix comment ' + $fixId + '.'
            $prepared = @($comments | Where-Object {
                [string]$_.user.login -eq $Robot -and ([string]$_.body).Contains($existing) -and
                ([string]$_.body).Contains($HandoffFooter)
            })
            if (-not $prepared.Count) {
                try {
                    $fixPr = Invoke-GitHub 'GET' "repos/$GitHubRepo/pulls/$pr" $null
                    $mergeFull = (Invoke-Git @('rev-parse', '--verify', ($merge + '^{commit}'))).First
                    if ($fixPr.merge_commit_sha -cne $mergeFull -or $fixPr.base.ref -cne 'main' -or -not $fixPr.merged_at) {
                        throw 'The prepared task does not name the actual merge of this pull request.'
                    }
                    $unchanged = [string]$fixPr.body -match "(?im)^\s*Known issue for #${n}\s*:\s*unchanged\s*$"
                    if ($unchanged) { Say "  #${n}: its pull request keeps the known issue visible" 'DarkGray' }
                    elseif ($Check) { Say "  #${n}: would prepare its Main test task after Dev deployment $DevDeployment" 'Green' }
                    else {
                        $receipt = "Dev deployment $DevDeployment runs $Build ($shipped). $existing`n`n$HandoffFooter"
                        $null = Invoke-GitHub 'POST' "repos/$GitHubRepo/issues/$n/comments" @{ body = $receipt }
                        Say "  #${n}: its Main test task is prepared after Dev deployment $DevDeployment" 'Green'
                    }
                } catch {
                    Say "  #${n}: $($_.Exception.Message)" 'Red'
                    $trouble.Add("#$n")
                }
            }
        }
        # Only a Dev block goes up on a dev release, once.
        if ($none -or $kind -ne 'Dev') { Say ("  #{0}: its test task is for main, so the main Ship that carries it writes it" -f $n) 'DarkGray'; $notCarried.Add("#$n"); continue }
        if ($own) { Say ("  #{0}: its Dev test task is already written after the merge" -f $n) 'DarkGray'; $closed.Add("#$n"); continue }
        $line = 'Build: dev release ' + $Build + ', from ' + $shipped.Substring(0, 12)
        if ($Check) { Say ("  #{0}: would write its Dev test task, {1}" -f $n, $line) 'Green'; $closed.Add("#$n"); continue }
        try {
            $null = Invoke-GitHub 'POST' "repos/$GitHubRepo/issues/$n/comments" @{ body = (Set-Build $task $line) }
            Say ("  #{0}: its Dev test task is written, {1}; the bot posts it in #dev-test-tasks" -f $n, $line) 'Green'
            $closed.Add("#$n")
        } catch {
            Say "  #${n}: $($_.Exception.Message)" 'Red'
            $trouble.Add("#$n")
        }
        continue
    }
    # A box step closes on the step's own output, never on the release that
    # carries its merge (#5611, scripts/ops/Box-Step.js): box-step.yml would
    # open it again, and the next Ship close it again.
    $boxStep = @(Get-Labels $n) -contains 'box step'
    if ($boxStep -and -not @($comments | Where-Object { ([string]$_.body).TrimStart().StartsWith('Box step output:') }).Count) {
        Say ("  #{0}: stays open, its box step has no output on it yet" -f $n) 'DarkGray'
        $waitBox.Add("#$n"); continue
    }
    if ($Check) {
        Say ("  #{0}: would close, pull request #{1}'s merge {2} is in this release{3}" -f $n, $pr, $merge, $(if ($none) { ', with no test task, as its Fixed by line says' } elseif ($own) { ', with the test task written on it after the merge' } else { '' })) 'Green'
        $closed.Add("#$n"); continue
    }
    try {
        if (-not $own -and -not $none) { $null = Invoke-GitHub 'POST' "repos/$GitHubRepo/issues/$n/comments" @{ body = $task } }
        $null = Invoke-GitHub 'PATCH' "repos/$GitHubRepo/issues/$n" @{ state = 'closed'; state_reason = 'completed' }
        Say ("  #{0}: closed, pull request #{1}'s merge {2} is in this release{3}" -f $n, $pr, $merge, $(if ($none) { '; it needs no test task' } elseif ($own) { '; its own later test task stands' } else { '; its test task is on it' })) 'Green'
        $closed.Add("#$n")
    } catch {
        Say "  #${n}: $($_.Exception.Message)" 'Red'
        $trouble.Add("#$n")
    }
}

# ------------------------------------------------------------------ done
Head 'Done'
$verb = if ($Dev) { 'Dev test tasks written or already there' } elseif ($Check) { 'Would close' } else { 'Closed' }
function Line([string]$label, $list, $colour) {
    if ($list.Count) { Say ("  {0} ({1}): {2}" -f $label, $list.Count, ($list -join ' ')) $colour }
}
if (-not $closed.Count) { Say $(if ($Dev) { '  No Dev test task in Done is carried by this release.' } else { '  Nothing in Done is carried by this release.' }) 'DarkGray' }
Line $verb $closed 'Green'
Line $(if ($Dev) { 'Not written, not carried or for main' } else { 'Stay open, their merge is not in this release' }) $notCarried 'DarkGray'
Line 'Stay open, in Done with no test task from a merge to close them with' $noTask 'DarkGray'
Line 'Stay open, opened again after their last fix merged' $openAgain 'DarkGray'
Line 'Stay open, staff confirmed the known issue again after the fix' $knownAgain 'DarkGray'
Line 'Stay open, their box step has no output on them yet' $waitBox 'DarkGray'
Line 'Left open, a merge''s done comment is on them but their card is not in Merged or Done: move the card to Merged for the next release, or back to work if the fix did not hold' $offCard 'Yellow'
if ($trouble.Count) {
    Line 'Stopped, the lines above say why' $trouble 'Red'
    Say ("  .\scripts\release\Close-ShippedIssues.ps1 -Commit {0}{1}   runs it again; it does only what is still to do" -f $shipped, $(if ($Dev) { ' -Dev -Build ' + $Build } else { '' })) 'Yellow'
    Finish 1
}
Finish 0
