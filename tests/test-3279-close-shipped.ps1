<#
  test-3279-close-shipped.ps1

  scripts\release\Close-ShippedIssues.ps1, which a main Ship runs after it
  tags the release: every open issue in Done whose done-on-merge comment names
  a merge the shipped commit contains is closed, with the test task from that
  comment as its closing comment, and every other one stays open, said.

  WHY THIS EXISTS. Issue #3279. done-on-merge.yml (#2796) moves a noticeable
  fix's issue to Done at the merge and writes its test task on it "for when a
  main Ship carries it", and nothing did that close: it was a hand step for
  whoever ran the Ship, and on 22 Oct two threads closed fixes at the merge
  instead, before any main Ship carried them.

  What it checks, in a scratch git repository with a merge before the shipped
  commit and one after, a board.json in the shape board-read.yml writes, and
  stand-ins for gh and Invoke-RestMethod that answer from a table and write
  down every call:
    1. an issue in Merged (#6878), or still in Done from before Merged was
       made, whose merge is in the release gets one comment holding exactly
       the test task, then is closed as completed, in that order;
    2. one whose merge came after the release stays open, and so does one
       whose last done-on-merge comment names the later merge;
    3. one with a person's newer "Test task:" for main is closed with no
       second comment; a newer Server: Dev one keeps nothing open and the
       Main block is still written; a Dev block is written unless a newer
       Dev one stands, whatever Main one is beside it (Patrick, 22 Oct: the
       two are for different people, and a Dev one may stay while on main);
    4. one with no done-on-merge comment, or one only a person wrote with the
       same footer, stays open, listed;
    5. a card not in Done, a closed issue and another repository's are not
       read at all, and a comment on the second page of 100 is found;
    (#8127) only the test task's own lines go on the issue: a block holding
       the pull request's Release note, Whose work line and a draft note
       under it is written without them, read with done-on-merge.yml's
       grammar, whose two patterns are the same text here;
    6. -Check writes nothing and says what it would close;
    (#5611) a box step whose merge is in the release stays open until a
       comment starting "Box step output:" is on it;
    7. a refused close is a stop: exit 1, the issue named, the command that
       runs it again printed, and the others still closed;
    8. a shallow checkout and a commit the checkout does not hold stop before
       anything is read;
    9. an issue moved to Done by hand (#3411), with a person's "Fixed by
       <merge> (pull request #N)." line: closed with the test task in its
       block, or with no comment when it says "No test task: nobody would
       notice this fix."; kept open when the merge is not in the release; the
       newer of it and a done-on-merge comment stands; and a line with
       neither a block nor the no-task line is a stop;
   10. a merge this checkout does not hold stays open only when GitHub says
       it is on main; one that is not (an id from before main's history was
       rewritten, #3684), or that GitHub does not know, is a stop naming it,
       and the issues beside it are still closed;
   11. with -Dev and a dev release's name (#5199), a carried Dev block with
       no Dev test task after its merge is written with its Build: line
       naming that release, a Main one waits, and nothing is closed;
   14. an open issue with a merge's done comment whose card is not in Merged
       or Done is named with its card and left open (#4289);
   13. an open issue with a person's "Fixed by" line is closed when the
       release carries its merge even though the board does not have its
       card in Done (#5185 put only merged test tasks there), found through
       GitHub's issue search; one the search finds with no such line is
       passed over without a word, and a refused search is a stop;
   15. a hotfix (#9810), the shipped commit plus the later merge's change in
       a commit of its own: closes the issue of the merge it carries and the
       issues of what it stands on, and leaves one whose merge it does not
       carry open without asking GitHub whether that merge is on main;
   12. something runs it once main and dev run a release (#5530): main has
       gone out through promote-main.yml since 3 Nov 2026, not a Ship, so
       .github\workflows\close-shipped.yml runs it when the box marks a
       Deployment to Main a success (closing) or to Dev (-Dev, its Release as
       -Build), from a checkout with main's whole history, with issues and
       actions write for the closes and the board read, and on nothing else.
   18. a later merge done-on-merge says needs no test task does not take
       away the test task an earlier merge left: the issue closes with it
       once both merges are in the release, and a Dev one is written on a dev
       release; a person's own no-task line still stands alone;
   19. an issue somebody opened again (#10767): a done-on-merge comment or a
       Fixed by line from before that closes nothing and is not named as a
       card to move, one written after it does, an older test task does not
       come back with it, and the workflows' own opening (a box step with no
       output yet) changes nothing;
   17. the comments and labels of all the issues are read 25 issues to a call,
       so a release that carries hundreds of fixes closes them all within the
       hour's calls; an issue GitHub does not hand back is a stop that names
       it, and a refused read closes nothing;
   16. the box's deploy agent (tools\DeployAgent) is the only code here that
       posts a status on a Deployment (#9864): close-shipped.yml starts on the
       newest success and the script reads the newest status as the box's
       receipt, so a second writer (a real game run did, on 22 Dec) starts a
       close the box never confirmed and makes the script refuse the build.

  It never reaches GitHub. Files under its own temp folder only.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$Script = Join-Path $Repo 'scripts\release\Close-ShippedIssues.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

Yes 'scripts\release\Close-ShippedIssues.ps1 is there' (Test-Path -LiteralPath $Script)
$pwsh = Get-Command pwsh -ErrorAction SilentlyContinue
Yes 'pwsh is on this machine to run it with' ($null -ne $pwsh)
if (-not (Test-Path -LiteralPath $Script) -or -not $pwsh) { Done }

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-close-shipped-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$calls = Join-Path $work 'calls.txt'
$git = Join-Path $work 'repo'

function G([string[]]$a) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $git @a 2>&1 | ForEach-Object { [string]$_ }) } finally { $ErrorActionPreference = $old }
    if ($LASTEXITCODE -ne 0) { throw ("git " + ($a -join ' ') + ": " + ($o -join ' ')) }
    return $(if ($o.Count) { $o[-1].Trim() } else { '' })
}

# The stand-ins: functions, which PowerShell finds before the real gh and
# Invoke-RestMethod. gh answers "auth token" only. Invoke-RestMethod answers
# "<METHOD> <path>" from the table, throws for what the table's refuse list
# names, hands a list back as one object the way the real one does
# (test-3192-board-hygiene.ps1 measures that), and writes down every call
# with its token and body.
$standIn = @'
function gh {
    if (($args -join ' ') -eq 'auth token') { $global:LASTEXITCODE = 0; return 'test-token' }
    $global:LASTEXITCODE = 1; return ('stand-in gh: not asked for: ' + ($args -join ' '))
}
# The GraphQL read of many issues, answered from the same table the REST paths
# are in, in GraphQL's shape: a bot's login without [bot], and hasNextPage for
# an issue whose first page is full. An issue in the refuse list comes back as
# null beside an error, as GitHub answers for one it cannot read.
function Answer-Issues($t, $asked) {
    $repo = [ordered]@{}; $errors = @()
    foreach ($m in [regex]::Matches($asked.query, 'i(\d+): issue\(number: (\d+)\)')) {
        $n = $m.Groups[2].Value
        $base = 'GET repos/' + $asked.variables.owner + '/' + $asked.variables.name + '/issues/' + $n
        if (@($t.refuse) -contains $base) { $repo["i$n"] = $null; $errors += [pscustomobject]@{ message = "Could not resolve to an Issue with the number of $n." }; continue }
        $page = $base + '/comments?per_page=100&page=1'
        $cs = @(if ($t.answers.PSObject.Properties[$page]) { $t.answers.$page })
        $labels = @(if ($t.answers.PSObject.Properties[$base]) {
            foreach ($label in $t.answers.$base.labels) { [pscustomobject]@{ name = $label.name } }
        })
        $again = @(if ($t.answers.PSObject.Properties[$base] -and $t.answers.$base.PSObject.Properties['reopened']) { $t.answers.$base.reopened })
        $repo["i$n"] = [pscustomobject]@{
            timelineItems = [pscustomobject]@{ nodes = @($again | ForEach-Object {
                [pscustomobject]@{ createdAt = $_.at; actor = [pscustomobject]@{ login = ([string]$_.who) -replace '\[bot\]$', ''; __typename = $(if (([string]$_.who).EndsWith('[bot]')) { 'Bot' } else { 'User' }) } }
            }) }
            labels = [pscustomobject]@{ nodes = $labels }
            comments = [pscustomobject]@{
                pageInfo = [pscustomobject]@{ hasNextPage = $cs.Count -ge 100 }
                nodes = @($cs | ForEach-Object {
                    $bot = ([string]$_.user.login).EndsWith('[bot]')
                    [pscustomobject]@{
                        databaseId = $(if ($_.PSObject.Properties['id']) { $_.id } else { $null }); createdAt = $_.created_at; body = $_.body
                        authorAssociation = $(if ($_.PSObject.Properties['author_association']) { $_.author_association } else { 'NONE' })
                        author = [pscustomobject]@{ login = ([string]$_.user.login) -replace '\[bot\]$', ''; __typename = $(if ($bot) { 'Bot' } else { 'User' }) }
                    }
                })
            }
        }
    }
    $a = [ordered]@{ data = [pscustomobject]@{ repository = [pscustomobject]$repo } }
    if ($errors.Count) { $a.errors = $errors }
    return [pscustomobject]$a
}
function Invoke-RestMethod {
    param([string]$Method = 'Get', [string]$Uri, [hashtable]$Headers, $Body, [string]$ContentType)
    $key = $Method.ToUpperInvariant() + ' ' + ($Uri -replace '^https://api\.github\.com/', '')
    $text = if ($Body -is [byte[]]) { [Text.Encoding]::UTF8.GetString($Body) } else { [string]$Body }
    [IO.File]::AppendAllText($callsFile, ($key + ' ' + $Headers['Authorization'] + ' ' + $text).Trim() + "`n", [Text.Encoding]::UTF8)
    $t = $global:standInRoutes
    if (@($t.refuse) -contains $key) { throw 'Response status code does not indicate success: 403 (Forbidden).' }
    if ($key -eq 'POST graphql') { return (Answer-Issues $t ($text | ConvertFrom-Json)) }
    if ($t.answers.PSObject.Properties[$key]) {
        # Give the caller a fresh REST response, including for one-item arrays.
        $v = ConvertTo-Json -InputObject $t.answers.$key -Depth 12 | ConvertFrom-Json -NoEnumerate
        if ($v -is [array]) { return ,$v }
        return $v
    }
    if ($Method -eq 'Get') { return ,@() }
    return [pscustomobject]@{}
}

'@

function Run([string[]]$extra, [hashtable]$answers, [string[]]$refuse = @(), [string]$commit = $script:shipped, [string]$repoDir = $git) {
    Remove-Item -LiteralPath $calls -Force -ErrorAction SilentlyContinue
    # Snapshot the table once per run. The sixty-issue case makes 125 calls
    # and only its three GraphQL reads need the issue data.
    $routes = @{ answers = $answers; refuse = $refuse } | ConvertTo-Json -Depth 12 | ConvertFrom-Json
    # #6088: keep each case in a fresh PowerShell session so the stand-ins,
    # exit status and script state cannot leak. A separate pwsh process per
    # case put this test at 261 seconds of its 300 on a busy Windows runner.
    $shell = [PowerShell]::Create()
    try {
        $shell.Runspace.SessionStateProxy.SetVariable('callsFile', $calls)
        $shell.Runspace.SessionStateProxy.SetVariable('standInRoutes', $routes)
        $null = $shell.AddScript($standIn).Invoke()
        $shell.Commands.Clear()
        $null = $shell.AddCommand($Script).AddParameter('Commit', $commit).AddParameter('RepoDir', $repoDir)
        $null = $shell.AddParameter('BoardFile', $script:boardFile).AddParameter('NoPause')
        for ($i = 0; $i -lt $extra.Count; $i++) {
            $key = $extra[$i].TrimStart('-')
            if ($i + 1 -lt $extra.Count -and $extra[$i + 1] -notlike '-*') {
                $null = $shell.AddParameter($key, $extra[++$i])
            } else { $null = $shell.AddParameter($key) }
        }
        $null = $shell.AddStatement().AddScript('$LASTEXITCODE')
        $result = $shell.Invoke()
        if ($shell.HadErrors) { throw ($shell.Streams.Error | Out-String) }
        $code = $result[-1]
        $out = $shell.Streams.Information | Out-String
    } finally { $shell.Dispose() }
    $all = @()
    if (Test-Path -LiteralPath $calls) { $all = @(Get-Content -LiteralPath $calls -Encoding UTF8 | Where-Object { $_ }) }
    return [pscustomobject]@{ Code = $code; Out = $out; Calls = $all; Writes = @($all | Where-Object { $_ -notmatch '^(?:GET |POST graphql )' }) }
}

try {
    # ---- the repository: merge A, the shipped commit, then merge B ----------
    New-Item -ItemType Directory -Force -Path $git | Out-Null
    $null = G @('init', '-q')
    $null = G @('config', 'user.email', 'test@example.invalid')
    $null = G @('config', 'user.name', 'test')
    $null = G @('config', 'commit.gpgsign', 'false')
    $mergeA = $null; $mergeB = $null
    foreach ($step in 'a', 'shipped', 'b') {
        [IO.File]::WriteAllText((Join-Path $git "$step.txt"), $step)
        $null = G @('add', '-A')
        $null = G @('commit', '-q', '-m', $step)
        $sha = G @('rev-parse', 'HEAD')
        if ($step -eq 'a') { $mergeA = $sha } elseif ($step -eq 'shipped') { $script:shipped = $sha } else { $mergeB = $sha }
    }

    # Not $Slug: PowerShell names are not case sensitive, and $r is each run.
    $Slug = 'ThornswoodRP/Thornswood'
    function Card([int]$n, [string]$status = 'Done', [string]$state = 'OPEN', [string]$repo = $Slug) {
        return [ordered]@{ repo = $repo; number = $n; kind = 'Issue'; title = "issue $n"; state = $state; status = $status; order = $null; archived = $false }
    }
    $items = @((Card 1 'Merged'), (Card 2), (Card 3), (Card 4 'In Progress'), (Card 5 'Done' 'CLOSED'), (Card 6), (Card 7), (Card 8), (Card 10), (Card 11 'Done' 'OPEN' 'EvilPatrick06/other'), (Card 12), (Card 13), (Card 15), (Card 16), (Card 17), (Card 18), (Card 20), (Card 21), (Card 22), (Card 23), (Card 24 'Merged'))
    $items += [ordered]@{ repo = $Slug; number = 14; kind = 'PullRequest'; title = 'a pull request'; state = 'OPEN'; status = 'Done'; order = $null; archived = $false }
    $script:boardFile = Join-Path $work 'board.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-10-22T13:41:52Z'; items = $items } | ConvertTo-Json -Depth 6))

    # Curly quotes and an accent, so a test task comes back as it was written.
    $task = "Test task: Forge lists only what you can make`nServer: Main`n1. Open the forge at Dawnstar" + [char]0x2019 + "s caf" + [char]0xE9 + ".`n2. Only what you can make is listed; what you can" + [char]0x2019 + "t is not."
    function Robot([string]$sha, [int]$pr = 3300, [string]$who = 'github-actions[bot]', [string]$t = $task) {
        $b = ('Pull request #{0} merged ({1}), so this is in Done and stays open: the merge puts the fix on the main branch, not on the main server testers play. When a main Ship carries it, close this issue with a comment holding exactly this:' -f $pr, $sha.Substring(0, 12)) +
            "`n`n" + '```' + "`n" + $t + "`n" + '```' + "`n`n---`n_Done on merge, .github/workflows/done-on-merge.yml_"
        return [ordered]@{ user = @{ login = $who }; body = $b; created_at = '2026-10-22T12:00:00Z' }
    }
    $devBlock = "Test task: Measure the anvil`nServer: Dev`nBuild: 20261022-063057-dev`n1. Read the log for activate: lines."
    function Person([string]$body) { return [ordered]@{ user = @{ login = 'EvilPatrick06' }; body = $body; created_at = '2026-10-22T13:00:00Z' } }
    function Page([int]$n, [int]$p = 1) { return "GET repos/$Slug/issues/$n/comments?per_page=100&page=$p" }
    # The line a person writes for an issue moved to Done by hand (#3411).
    $handTask = "Test task: Stalls keep their goods`nServer: Main`n1. Put a sword on your stall and walk away.`n2. It is still there when you come back."
    function Hand([string]$sha, [int]$pr = 3320, [string]$rest = ('```' + "`n" + $handTask + "`n" + '```')) {
        return Person (('Fixed by {0} (pull request #{1}).' -f $sha.Substring(0, 12), $pr) + "`n`n" + $rest + "`n`n---`n_Generated by [Claude Code](https://claude.ai/code)_")
    }

    # A block done-on-merge wrote before #8127, with the pull request's Release
    # note, Whose work line and a draft note under the test task, and blank
    # lines inside the task itself.
    $ownTask = "Test task: Forge is tidy`nServer: Main`n`n1. Open the forge.`n`nWhat should happen: only what you can make is listed."
    $dirtyTask = $ownTask + "`n`nRelease note: The forge lists what you can make`n- Only what you can make shows.`n`nWhose work: mine`n`nDraft pending review and exact-head CI."

    $filler = @(1..100 | ForEach-Object { Person "note $_" })
    $answers = @{
        (Page 1)  = @((Person 'claimed'), (Robot $mergeA))
        (Page 2)  = @((Robot $mergeB 3301))
        (Page 3)  = @((Person 'moved to Done by hand'))
        (Page 4)  = @((Robot $mergeA))
        (Page 5)  = @((Robot $mergeA))
        (Page 6)  = @((Robot $mergeA), (Person "Test task: A better title`nServer: Main`n1. Look again."))
        (Page 7)  = @((Robot $mergeA), (Person "Test task: Measure the forge`nServer: Dev`n1. Read the log."))
        (Page 8)  = @((Robot $mergeA 3300 'EvilPatrick06'))
        (Page 10) = @((Robot $mergeA 3304 'github-actions[bot]' $devBlock), (Person "Test task: The anvil works`nServer: Main`n1. Use the anvil."))
        (Page 15) = @((Robot $mergeA 3304 'github-actions[bot]' $devBlock), (Person ($devBlock + "`n2. And the timing.")))
        (Page 11) = @((Robot $mergeA))
        (Page 12) = @((Robot $mergeA), (Person 'it broke again'), (Robot $mergeB 3302))
        (Page 13) = $filler
        (Page 13 2) = @((Robot $mergeA 3303))
        (Page 16) = @((Person 'moved to Done by hand'), (Hand $mergeA))
        (Page 17) = @((Hand $mergeA 3321 'No test task: nobody would notice this fix.'))
        (Page 18) = @((Hand $mergeB 3322))
        (Page 20) = @((Robot $mergeB 3323), (Hand $mergeA 3324))
        (Page 21) = @((Hand $mergeA 3325), (Robot $mergeB 3326))
        (Page 22) = @((Robot $mergeA 3330))
        (Page 24) = @((Robot $mergeA 3332 'github-actions[bot]' $dirtyTask))
        (Page 23) = @((Robot $mergeA 3331), (Person "Box step output: Install-Voice ran, gate run 20261109-072344, ENDED 0."))
        "GET repos/$Slug/issues/22" = [ordered]@{ number = 22; labels = @([ordered]@{ name = 'box step' }) }
        "GET repos/$Slug/issues/23" = [ordered]@{ number = 23; labels = @([ordered]@{ name = 'box step' }) }
    }

    # ---- 1 to 5: a main Ship's run -------------------------------------------
    $r = Run @() $answers
    $w = $r.Writes
    Yes ("the run passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
    $c1 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/1/comments *" })
    $p1 = @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/1 *" })
    Yes '#1, in Merged, merge in the release: one comment holding exactly the test task' (
        $c1.Count -eq 1 -and ($c1[0].Substring($c1[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $task)
    Yes '  then closed as completed, after the comment' (
        $p1.Count -eq 1 -and $p1[0] -match '"state":"closed"' -and $p1[0] -match '"state_reason":"completed"' -and [array]::IndexOf($w, $c1[0]) -lt [array]::IndexOf($w, $p1[0]))
    Yes '#2, merge after the release: stays open, said' (@($w | Where-Object { $_ -match '/issues/2[ /]' }).Count -eq 0 -and $r.Out -match "#2: stays open, pull request #3301's merge")
    Yes '  a merge after the release in this checkout asks GitHub nothing more' (@($r.Calls | Where-Object { $_ -match '/compare/' }).Count -eq 0)
    Yes '#12, its last done-on-merge comment names the later merge: stays open' (@($w | Where-Object { $_ -match '/issues/12[ /]' }).Count -eq 0 -and $r.Out -match "#12: stays open, pull request #3302's merge")
    Yes '#6, a person''s newer test task for main: closed with no second comment' (
        @($w | Where-Object { $_ -like "POST repos/$Slug/issues/6/comments *" }).Count -eq 0 -and @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/6 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    $c7 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/7/comments *" })
    Yes '#7, a newer test task saying Server: Dev: closed all the same, with the Main block written' (
        $c7.Count -eq 1 -and ($c7[0].Substring($c7[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $task -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/7 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    $c10 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/10/comments *" })
    Yes '#10, a Dev block with only a newer Main test task beside it: the Dev block is written, then closed' (
        $c10.Count -eq 1 -and ($c10[0].Substring($c10[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $devBlock -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/10 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    Yes '#15, a Dev block with a newer Dev test task: closed with no second comment' (
        @($w | Where-Object { $_ -like "POST repos/$Slug/issues/15/comments *" }).Count -eq 0 -and @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/15 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    Yes '#3, no done-on-merge comment, and #8, the footer written by a person: stay open, listed' (
        @($w | Where-Object { $_ -match '/issues/[38][ /]' }).Count -eq 0 -and $r.Out -match 'no test task from a merge to close them with \(2\): #3 #8')
    Yes '#4 in progress, #5 closed, #11 another repository''s and #14 a pull request: not read at all' (
        @($r.Calls | Where-Object { $_ -match '/issues/(4|5|11|14)/' }).Count -eq 0)
    Yes '#13, the done-on-merge comment on the second page: found and closed' (
        @($r.Calls | Where-Object { $_ -like ((Page 13 2) + '*') }).Count -eq 1 -and @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/13 *" }).Count -eq 1)
    $c16 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/16/comments *" })
    Yes '#16, moved by hand with a Fixed by line and a test task: one comment holding exactly its block, then closed' (
        $c16.Count -eq 1 -and ($c16[0].Substring($c16[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $handTask -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/16 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    Yes '#17, a Fixed by line saying no test task: closed with no comment' (
        @($w | Where-Object { $_ -like "POST repos/$Slug/issues/17/comments *" }).Count -eq 0 -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/17 *" -and $_ -match '"state":"closed"' }).Count -eq 1 -and $r.Out -match '#17: closed.*it needs no test task')
    Yes '#18, a Fixed by line naming a merge after the release: stays open, said' (@($w | Where-Object { $_ -match '/issues/18[ /]' }).Count -eq 0 -and $r.Out -match "#18: stays open, pull request #3322's merge")
    $c20 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/20/comments *" })
    Yes '#20, a newer Fixed by line than the done-on-merge comment: the Fixed by line stands, closed with its block' (
        $c20.Count -eq 1 -and ($c20[0].Substring($c20[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $handTask -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/20 *" }).Count -eq 1)
    Yes '#22, a box step whose merge is in the release but with no output on it: stays open, said (#5611)' (@($w | Where-Object { $_ -match '/issues/22[ /]' }).Count -eq 0 -and $r.Out -match '#22: stays open, its box step has no output on it yet' -and $r.Out -match 'box step has no output on them yet \(1\): #22')
    Yes '#23, a box step with its Box step output comment: closed like any other' (@($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/23 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    Yes '#21, a newer done-on-merge comment than the Fixed by line: it stands, and its merge is not in the release' (@($w | Where-Object { $_ -match '/issues/21[ /]' }).Count -eq 0 -and $r.Out -match "#21: stays open, pull request #3326's merge")
    $c24 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/24/comments *" })
    Yes '#24, a block holding the pull request''s Release note, Whose work and draft lines: only the test task''s own lines are written (#8127)' (
        $c24.Count -eq 1 -and ($c24[0].Substring($c24[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $ownTask -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/24 *" -and $_ -match '"state":"closed"' }).Count -eq 1)
    Yes '  and nothing else was written' ($w.Count -eq 19)
    Yes '  every call carries the token gh is signed in with' ($r.Calls.Count -gt 0 -and @($r.Calls | Where-Object { $_ -notmatch ' Bearer test-token' }).Count -eq 0)
    Yes '  the summary names what closed' ($r.Out -match 'Closed \(11\): #1 #6 #7 #10 #13 #15 #16 #17 #20 #23 #24')
    $asks = @($r.Calls | Where-Object { $_ -like 'POST graphql *' })
    Yes ("17 the comments and labels of all the issues are read in one call, not one or two each ({0} reads)" -f $asks.Count) (
        $asks.Count -eq 1 -and @($r.Calls | Where-Object { $_ -match '^GET repos/[^ ]+/issues/\d+ ' }).Count -eq 0 -and
        @($r.Calls | Where-Object { $_ -match '^GET repos/[^ ]+/issues/\d+/comments' -and $_ -notmatch '/issues/13/' }).Count -eq 0)

    # The grammar is done-on-merge.yml's (#8127): the same two patterns, as
    # written in that workflow's PowerShell.
    $wf = [IO.File]::ReadAllText((Join-Path $Repo '.github\workflows\done-on-merge.yml'))
    $cs = [IO.File]::ReadAllText($Script)
    foreach ($pat in @('''(?i)^\s*(?:Release note|Whose work)\s*:''', '''(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)''')) {
        Yes ('  Close-ShippedIssues.ps1 and done-on-merge.yml both read with ' + $pat) ($wf.Contains($pat) -and $cs.Contains($pat))
    }

    # ---- 6: -Check -----------------------------------------------------------
    $r = Run @('-Check') $answers
    Yes ("-Check writes nothing and passes (exit {0})" -f $r.Code) ($r.Code -eq 0 -and $r.Writes.Count -eq 0)
    Yes '  and says what it would close' ($r.Out -match 'Would close \(11\): #1 #6 #7 #10 #13 #15 #16 #17 #20 #23 #24' -and $r.Out -match '#1: would close' -and $r.Out -match '#17: would close.*with no test task')

    # ---- 7: a refused close ----------------------------------------------------
    $r = Run @() $answers @("PATCH repos/$Slug/issues/6")
    Yes ("a refused close stops the run (exit {0})" -f $r.Code) ($r.Code -eq 1)
    Yes '  names the issue and what GitHub said' ($r.Out -match '#6: GitHub answered PATCH' -and $r.Out -match '403' -and $r.Out -match 'Stopped, the lines above say why \(1\): #6')
    Yes '  prints the command that runs it again' ($r.Out -match [regex]::Escape(".\scripts\release\Close-ShippedIssues.ps1 -Commit $script:shipped"))
    Yes '  and still closes the others' (@($r.Writes | Where-Object { $_ -like "PATCH repos/$Slug/issues/1 *" -or $_ -like "PATCH repos/$Slug/issues/13 *" }).Count -eq 2)

    # ---- 17: every issue's comments and labels in a few calls ------------------
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-many.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-10-22T13:41:52Z'; items = @(101..160 | ForEach-Object { Card $_ 'Merged' }) } | ConvertTo-Json -Depth 6))
    $many = @{}; foreach ($n in 101..160) { $many[(Page $n)] = @((Robot $mergeA $n)) }
    $r = Run @() $many
    $asks = @($r.Calls | Where-Object { $_ -like 'POST graphql *' })
    Yes ("17 sixty issues take three reads and all are closed ({0} reads, {1} calls)" -f $asks.Count, $r.Calls.Count) (
        $r.Code -eq 0 -and $asks.Count -eq 3 -and @($r.Writes | Where-Object { $_ -match '^PATCH ' }).Count -eq 60 -and $r.Calls.Count -eq 125)
    $script:boardFile = $keepBoard
    $r = Run @() $answers @("GET repos/$Slug/issues/6")
    Yes '17 an issue GitHub does not hand back is a stop that names it, and the others are closed' (
        $r.Code -eq 1 -and $r.Out -match '#6: GitHub handed back nothing for issue 6' -and $r.Out -match 'Stopped, the lines above say why \(1\): #6' -and
        @($r.Writes | Where-Object { $_ -like "PATCH repos/$Slug/issues/1 *" }).Count -eq 1)
    $r = Run @() $answers @('POST graphql')
    Yes '17 a read GitHub refuses is a stop that closes nothing' ($r.Code -eq 1 -and $r.Writes.Count -eq 0 -and $r.Out -match "the issues' comments could not be read, so nothing was closed")

    # ---- 18: a later merge that needs no test task keeps the one before it -----
    function NoTask([string]$sha, [int]$pr) {
        return [ordered]@{ user = @{ login = 'github-actions[bot]' }; body = ('Fixed by {0} (pull request #{1}).' -f $sha.Substring(0, 12), $pr) + "`n`nNo test task: nobody would notice this fix.`n`n---`n_Done on merge, .github/workflows/done-on-merge.yml_"; created_at = '2026-10-22T14:00:00Z' }
    }
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-18.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-10-22T13:41:52Z'; items = @(51..57 | ForEach-Object { Card $_ 'Merged' }) } | ConvertTo-Json -Depth 6))
    $later = @{
        (Page 51) = @((Robot $mergeA 3351), (NoTask $mergeA 3352), (NoTask $mergeA 3353))
        (Page 52) = @((Robot $mergeA 3354), (NoTask $mergeB 3355))
        (Page 53) = @((NoTask $mergeA 3356), (NoTask $mergeA 3357))
        (Page 54) = @((Robot $mergeA 3358), (Hand $mergeA 3359 'No test task: nobody would notice this fix.'))
        (Page 55) = @((Robot $mergeA 3360), (Person "Known issue: It broke again`nServer: Main"), (NoTask $mergeA 3361))
        (Page 56) = @((Robot $mergeA 3362 'github-actions[bot]' $devBlock), (NoTask $mergeA 3363))
        (Page 57) = @((Hand $mergeA 3364), (NoTask $mergeA 3365))
    }
    $r = Run @() $later
    $wrote = { param($n) @($r.Writes | Where-Object { $_ -like "POST repos/$Slug/issues/$n/comments *" } | ForEach-Object { ($_.Substring($_.IndexOf('{')) | ConvertFrom-Json).body }) }
    $shut = { param($n) @($r.Writes | Where-Object { $_ -like "PATCH repos/$Slug/issues/$n *" -and $_ -match '"state":"closed"' }).Count -eq 1 }
    $c = @(& $wrote 51)
    Yes '18 a merge with a test task and two later ones with none: closed with the test task' ($r.Code -eq 0 -and $c.Count -eq 1 -and $c[0] -ceq $task -and (& $shut 51))
    Yes '18 the later merge is not in the release: stays open, said' (@($r.Writes | Where-Object { $_ -match '/issues/52[ /]' }).Count -eq 0 -and $r.Out -match "#52: stays open, pull request #3355's merge")
    Yes '18 only merges with no test task: closed with no comment' (@(& $wrote 53).Count -eq 0 -and (& $shut 53))
    Yes '18 a person''s own no-task line after the test task stands: closed with no comment' (@(& $wrote 54).Count -eq 0 -and (& $shut 54))
    $c = @(& $wrote 55)
    Yes '18 a problem said again before the last merge does not keep it open' ($c.Count -eq 1 -and $c[0] -ceq $task -and (& $shut 55))
    $c = @(& $wrote 57)
    Yes '18 a person''s Fixed by line with a test task stands the same way' ($c.Count -eq 1 -and $c[0] -ceq $handTask -and (& $shut 57))
    $r = Run @('-Dev', '-Build', '20261022-150000-dev') $later
    $c = @(& $wrote 56)
    Yes '18 on a dev release the Dev test task is written though a later merge has none' ($r.Code -eq 0 -and $r.Writes.Count -eq 1 -and $c.Count -eq 1 -and $c[0] -match '^Test task: Measure the anvil' -and $c[0] -match 'Build: dev release 20261022-150000-dev')
    $script:boardFile = $keepBoard

    # ---- 9: a Fixed by line with neither a block nor the no-task line ----------
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-19.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-10-22T13:41:52Z'; items = @((Card 19), (Card 1)) } | ConvertTo-Json -Depth 6))
    $r = Run @() @{ (Page 19) = @((Hand $mergeA 3327 'Moved to Done.')); (Page 1) = $answers[(Page 1)] }
    Yes ("#19, a Fixed by line with no test task and no no-task line: a stop (exit {0})" -f $r.Code) (
        $r.Code -eq 1 -and @($r.Writes | Where-Object { $_ -match '/issues/19[ /]' }).Count -eq 0 -and $r.Out -match '#19: the Fixed by line naming pull request #3327 holds no Test task' -and $r.Out -match 'Stopped, the lines above say why \(1\): #19')
    Yes '  and #1 beside it is still closed' (@($r.Writes | Where-Object { $_ -like "PATCH repos/$Slug/issues/1 *" }).Count -eq 1)
    $script:boardFile = $keepBoard

    # The known-issue handoff must use the server's confirmed Dev receipt and
    # the exact merge named by the issue's Main test task.
    $script:boardFile = Join-Path $work 'board-handoff.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-12-04T00:00:00Z'; items = @((Card 45)) } | ConvertTo-Json -Depth 6))
    $devPath = "GET repos/$Slug/deployments/8303890612"
    $statusPath = "$devPath/statuses?per_page=1"
    $mainBlock = "Test task: Check the bellows`nServer: Main`n1. Open the forge."
    $mark = [pscustomobject]@{body = (Robot $mergeA 3330 'github-actions[bot]' $mainBlock).body; id = 444; created_at = '2026-12-04T00:00:00Z'; user = @{login='github-actions[bot]'}}
    $answersDev = @{
        $devPath = @{environment='Dev'; sha=$script:shipped; payload=@{release='build-1.3.165'}}
        $statusPath = @(@{state='success'; creator=@{login='thornswood-box-admin[bot]'}})
        (Page 45) = @($mark)
        "GET repos/$Slug/pulls/3330" = @{merge_commit_sha=$mergeA; merged_at='2026-12-04T00:00:00Z'; base=@{ref='main'}; body='Refs #45'}
    }
    $devArgs = @('-Dev', '-Build', 'build-1.3.165', '-DevDeployment', '8303890612')
    $r = Run $devArgs $answersDev
    $h = @($r.Writes | Where-Object { $_ -like "POST repos/$Slug/issues/45/comments *" })
    Yes 'a successful Dev deployment prepares its carried Main task without closing the finding' (
        $r.Code -eq 0 -and $h.Count -eq 1 -and $h[0] -match 'Main task prepared for fix comment 444' -and $r.Writes.Count -eq 1)
    $answersDev[$statusPath] = @(@{state='success'; creator=@{login='github-actions[bot]'}})
    $r = Run $devArgs $answersDev
    Yes 'a workflow approval with the wrong status author cannot prepare a task' ($r.Code -eq 1 -and $r.Writes.Count -eq 0)
    $answersDev[$statusPath] = @(@{state='success'; creator=@{login='thornswood-box-admin[bot]'}})
    $answersDev["GET repos/$Slug/pulls/3330"].body = "Refs #45`nKnown issue for #45: unchanged"
    $r = Run $devArgs $answersDev
    Yes 'an older merged PR with an unchanged sentinel still cannot retire the finding' ($r.Code -eq 0 -and $r.Writes.Count -eq 0)
    $answersDev["GET repos/$Slug/pulls/3330"].body = 'Refs #45'
    $answersDev[(Page 45)] = @($mark, [pscustomobject]@{user=@{login='Maintainer'};author_association='MEMBER'; created_at='2026-12-05T00:00:00Z';
        body="Known issue: The bellows still stick`nServer: Dev`n`nConfirmed on the shipped build."})
    $r = Run $devArgs $answersDev
    Yes 'a staff confirmation after the fix keeps the known issue open on Dev' (
        $r.Code -eq 0 -and $r.Writes.Count -eq 0 -and $r.Out -match 'staff confirmed the known issue again')
    $r = Run @() $answersDev
    Yes 'a staff confirmation after the fix also prevents Main closure' (
        $r.Code -eq 0 -and $r.Writes.Count -eq 0 -and $r.Out -match 'staff confirmed the known issue again')
    $answersDev[(Page 45)] = @($mark, [pscustomobject]@{user=@{login='github-actions[bot]'}; created_at='2026-12-05T00:00:00Z';
        body="Dev deployment 8303890612 runs build-1.3.165 ($script:shipped). Main task prepared for fix comment 444.`n`n_Known issue handoff, .github/workflows/close-shipped.yml_"})
    $r = Run $devArgs $answersDev
    Yes 'a repeated receipt does not write a second Main preparation comment' ($r.Code -eq 0 -and $r.Writes.Count -eq 0)
    $script:boardFile = $keepBoard

    # ---- 10: a merge this checkout does not hold -------------------------------
    $script:boardFile = Join-Path $work 'board-9.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-10-22T13:41:52Z'; items = @((Card 9), (Card 1)) } | ConvertTo-Json -Depth 6))
    $gone = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'
    $cmp = "GET repos/$Slug/compare/$($gone.Substring(0, 12))...main?per_page=1"
    $nine = @{ (Page 9) = @((Robot $gone 3328)); (Page 1) = $answers[(Page 1)] }
    $r = Run @() ($nine + @{ $cmp = @{ status = 'ahead' } })
    Yes ("#9, a merge GitHub has on main that this checkout does not hold: stays open (exit {0})" -f $r.Code) (
        $r.Code -eq 0 -and @($r.Writes | Where-Object { $_ -match '/issues/9[ /]' }).Count -eq 0 -and $r.Out -match "#9: stays open, pull request #3328's merge" -and
        @($r.Calls | Where-Object { $_ -like "$cmp *" }).Count -eq 1)
    $r = Run @() ($nine + @{ $cmp = @{ status = 'diverged' } })
    Yes ("#9, a merge that is not on main, as after a history rewrite: a stop (exit {0})" -f $r.Code) (
        $r.Code -eq 1 -and @($r.Writes | Where-Object { $_ -match '/issues/9[ /]' }).Count -eq 0 -and
        $r.Out -match "#9: the done-on-merge comment for pull request #3328 names merge deadbeefdead, which is not on main \(GitHub says main and it have diverged\)" -and
        $r.Out -match 'Stopped, the lines above say why \(1\): #9')
    Yes '  and #1 beside it is still closed' (@($r.Writes | Where-Object { $_ -like "PATCH repos/$Slug/issues/1 *" }).Count -eq 1)
    $r = Run @() $nine @($cmp)
    Yes ("#9, a merge GitHub does not know: a stop that says what GitHub answered (exit {0})" -f $r.Code) (
        $r.Code -eq 1 -and @($r.Writes | Where-Object { $_ -match '/issues/9[ /]' }).Count -eq 0 -and $r.Out -match '#9: .*which is not on main \(GitHub answered GET .*403')
    $script:boardFile = $keepBoard

    # ---- 13: Fixed by lines the board leaves out of Done (#3411, #5185) ----------
    # Since #5185 a card's Status follows what GitHub knows, and a Fixed by
    # line is not one of those facts, so its card is In Progress or Todo and
    # a read of Done alone never reached it (#3314, #3751 and #3752 stayed
    # open through three main releases). The open issues whose comments say
    # "Fixed by" are found with the issue search too.
    $search = 'GET search/issues?q=' + [uri]::EscapeDataString(('repo:{0} is:issue is:open in:comments "Fixed by"' -f $Slug)) + '&per_page=100&page=1'
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-30.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-11-15T20:00:00Z'; items = @((Card 30 'In Progress'), (Card 33)) } | ConvertTo-Json -Depth 6))
    $hand = @{
        $search   = [ordered]@{ total_count = 4; items = @([ordered]@{ number = 30 }, [ordered]@{ number = 31 }, [ordered]@{ number = 32; pull_request = [ordered]@{ url = 'a pull request' } }, [ordered]@{ number = 33 }) }
        (Page 30) = @((Hand $mergeA 3340))
        (Page 31) = @((Person 'This may be fixed by the forge change.'))
        (Page 33) = @((Robot $mergeA 3341))
    }
    $r = Run @() $hand
    $w = $r.Writes
    $c30 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/30/comments *" })
    Yes ("13 a run that finds Fixed by lines passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
    Yes '13 it asks the issue search for the open issues whose comments say Fixed by' (@($r.Calls | Where-Object { $_ -like "$search *" }).Count -eq 1)
    Yes '13 #30, In Progress on the board with a Fixed by line whose merge is carried, gets its test task and is closed' (
        $c30.Count -eq 1 -and ($c30[0].Substring($c30[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $handTask -and
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/30 *" }).Count -eq 1)
    Yes '13 #31, which the search found with no Fixed by line, gets nothing and is named nowhere' (
        @($w | Where-Object { $_ -match '/issues/31[ /]' }).Count -eq 0 -and $r.Out -notmatch '#31\b')
    Yes '13 #32, a pull request, is not read' (@($r.Calls | Where-Object { $_ -match '/issues/32[ /]' }).Count -eq 0)
    Yes '13 #33, in Done and found by the search too, is closed once' (@($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/33 *" }).Count -eq 1)
    Yes '13 and it says how many the board did not have in Done' ($r.Out -match '2 more open issue\(s\) with a Fixed by line')
    $r = Run @() @{ $search = [ordered]@{ total_count = 1; items = @([ordered]@{ number = 30 }) }; (Page 30) = @((Hand $mergeA 3340)) } @($search)
    Yes '13 a search GitHub refuses is a stop that closes nothing' ($r.Code -eq 1 -and $r.Writes.Count -eq 0 -and $r.Out -match 'issue search for the Fixed by lines did not answer')
    $script:boardFile = $keepBoard

    # ---- 14: a merge's done comment whose card never reached Merged (#4289) ----
    # board.yml moves the card when it reads the merged test task; when that
    # run is refused or dropped the comment is there and the card is not. The
    # card may also have been moved back on purpose, so each is named with its
    # Status and left open, never closed and never passed over without a word.
    $doneSearch = 'GET search/issues?q=' + [uri]::EscapeDataString(('repo:{0} is:issue is:open in:comments "Done on merge"' -f $Slug)) + '&per_page=100&page=1'
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-40.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-11-27T20:00:00Z'; items = @((Card 40 'In Progress'), (Card 43 'Merged')) } | ConvertTo-Json -Depth 6))
    $off = @{
        $doneSearch = [ordered]@{ total_count = 5; items = @([ordered]@{ number = 40 }, [ordered]@{ number = 41 }, [ordered]@{ number = 42 }, [ordered]@{ number = 43 }, [ordered]@{ number = 44; pull_request = [ordered]@{ url = 'a pull request' } }) }
        (Page 40) = @((Robot $mergeA 3350))
        (Page 41) = @((Person 'looking at it'), (Robot $mergeB 3351))
        (Page 42) = @((Person 'The bot wrote "Done on merge" on the other one, not here.'))
        (Page 43) = @((Robot $mergeA 3353))
    }
    $r = Run @() $off
    $w = $r.Writes
    Yes ("14 a run that finds done comments off the Merged column passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
    Yes '14 it asks the issue search for the open issues with a merge''s done comment' (@($r.Calls | Where-Object { $_ -like "$doneSearch *" }).Count -eq 1)
    Yes '14 #40 (In Progress) and #41 (not on the board) are named with their card and pull request, and left open' (
        $r.Out -match "Left open, a merge's done comment is on them but their card is not in Merged or Done[^\n]*\(2\): #40 \(In Progress, pull request #3350\) #41 \(not on the board, pull request #3351\)" -and
        @($w | Where-Object { $_ -match '/issues/4[01][ /]' }).Count -eq 0)
    Yes '14 #42, a person''s words that only quote the footer, is named nowhere' (@($w | Where-Object { $_ -match '/issues/42[ /]' }).Count -eq 0 -and $r.Out -notmatch '#42\b')
    Yes '14 #43, in Merged and found by the search too, is closed once and not named as left open' (
        @($w | Where-Object { $_ -like "PATCH repos/$Slug/issues/43 *" }).Count -eq 1 -and $r.Out -notmatch '#43 \(')
    Yes '14 #44, a pull request, is not read' (@($r.Calls | Where-Object { $_ -match '/issues/44[ /]' }).Count -eq 0)
    $r = Run @() @{ $doneSearch = [ordered]@{ total_count = 1; items = @([ordered]@{ number = 40 }) }; (Page 40) = @((Robot $mergeA 3350)) } @($doneSearch)
    Yes '14 a search GitHub refuses is a stop that closes nothing' ($r.Code -eq 1 -and $r.Writes.Count -eq 0 -and $r.Out -match 'issue search for the merges'' done comments did not answer')
    $script:boardFile = $keepBoard

    # ---- 11: a dev release (-Dev, #5199) ---------------------------------------
    # #10's Dev block is carried and has only a Main test task after it, so it
    # is written with its Build: line set to the release; #15's has a newer
    # Dev one, so nothing; #2's merge is not carried; Main blocks wait; and
    # nothing is closed.
    $r = Run @('-Dev', '-Build', '20261101-020000-dev') $answers
    $w = $r.Writes
    $want = $devBlock.Replace('Build: 20261022-063057-dev', ('Build: dev release 20261101-020000-dev, from ' + $script:shipped.Substring(0, 12)))
    $c10 = @($w | Where-Object { $_ -like "POST repos/$Slug/issues/10/comments *" })
    Yes ("a dev release passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
    Yes '  #10''s carried Dev block is written, its Build: line naming the dev release' ($c10.Count -eq 1 -and ($c10[0].Substring($c10[0].IndexOf('{')) | ConvertFrom-Json).body -ceq $want)
    Yes '  and that is the only write: no close, no Main block, nothing for #15''s newer Dev one or #2''s later merge' ($w.Count -eq 1 -and @($w | Where-Object { $_ -match '^PATCH ' }).Count -eq 0)
    Yes '  saying which are for main and which are already there' ($r.Out -match '#1: its test task is for main' -and $r.Out -match '#15: its Dev test task is already written after the merge')
    $r = Run @('-Dev', '-Build', '20261101-020000-dev', '-Check') $answers
    Yes '  with -Check it writes nothing and says what it would' ($r.Code -eq 0 -and $r.Writes.Count -eq 0 -and $r.Out -match '#10: would write its Dev test task, Build: dev release 20261101-020000-dev')
    $r = Run @('-Dev') $answers
    Yes '  with no -Build it stops before anything is read' ($r.Code -eq 1 -and $r.Calls.Count -eq 0 -and $r.Out -match 'named with -Build')
    # A Dev block with no Build: line gets one under its Server line.
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-22.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-11-01T02:00:00Z'; items = @((Card 22)) } | ConvertTo-Json -Depth 6))
    $bare = "Test task: Measure the bellows`nServer: Dev`n1. Read the log for bellows: lines."
    $r = Run @('-Dev', '-Build', '20261101-020000-dev') @{ (Page 22) = @((Robot $mergeA 3330 'github-actions[bot]' $bare)) }
    $c22 = @($r.Writes | Where-Object { $_ -like "POST repos/$Slug/issues/22/comments *" })
    Yes '  a Dev block with no Build: line gets one under its Server line' ($c22.Count -eq 1 -and ($c22[0].Substring($c22[0].IndexOf('{')) | ConvertFrom-Json).body -ceq ("Test task: Measure the bellows`nServer: Dev`nBuild: dev release 20261101-020000-dev, from " + $script:shipped.Substring(0, 12) + "`n1. Read the log for bellows: lines."))
    $script:boardFile = $keepBoard

    # ---- 19: opened again (#10767) -------------------------------------------
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-again.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-12-24T18:00:00Z'; items = @(@(81..85 | ForEach-Object { Card $_ 'Merged' }) + @((Card 86 'Todo'))) } | ConvertTo-Json -Depth 6))
    function Issue([int]$n) { return "GET repos/$Slug/issues/$n" }
    function Again([string]$who = 'EvilPatrick06') { return [ordered]@{ labels = @(); reopened = @([ordered]@{ at = '2026-10-23T09:00:00Z'; who = $who }) } }
    function Later($comment) { $comment.created_at = '2026-10-24T12:00:00Z'; return $comment }
    $none19 = [ordered]@{ user = @{ login = 'github-actions[bot]' }; body = ('Fixed by {0} (pull request #3361).' -f $mergeA.Substring(0, 12)) + "`n`nNo test task: nobody would notice this fix.`n`n---`n_Done on merge, .github/workflows/done-on-merge.yml_"; created_at = '' }
    $again = @{
        (Issue 81) = (Again); (Page 81) = @((Robot $mergeA 3360), (Person 'Reported again.'))
        (Issue 82) = (Again); (Page 82) = @((Robot $mergeB 3360), (Later (Robot $mergeA 3361)))
        (Issue 83) = (Again 'github-actions[bot]'); (Page 83) = @((Robot $mergeA 3360))
        (Issue 84) = (Again); (Page 84) = @((Hand $mergeA))
        (Issue 85) = (Again); (Page 85) = @((Robot $mergeA 3360), (Later $none19))
        (Issue 86) = (Again); (Page 86) = @((Robot $mergeA 3360))
        $doneSearch = [ordered]@{ total_count = 1; items = @([ordered]@{ number = 86 }) }
    }
    $r = Run @() $again
    $w = $r.Writes
    $shut = @($w | Where-Object { $_ -match '^PATCH ' } | ForEach-Object { [regex]::Match($_, '/issues/(\d+)').Groups[1].Value })
    if ($r.Code) { Write-Host $r.Out }
    Yes ("19 a run with issues opened again passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
    Yes '19 #81, opened again after its done-on-merge comment, and #84, after its Fixed by line: nothing written, said' (
        @($w | Where-Object { $_ -match '/issues/8[14][ /]' }).Count -eq 0 -and $r.Out -match 'opened again after their last fix merged \(2\): #81 #84')
    Yes ('19 #82, a later fix than the opening, #83, opened by the workflows, and #85 are closed, and nothing else (closed {0})' -f ($shut -join ', ')) (($shut -join ' ') -eq '82 83 85')
    Yes '19 #85, its later fix needs no test task: the task from before the opening is not written' (@($w | Where-Object { $_ -like "POST repos/$Slug/issues/85/comments *" }).Count -eq 0)
    Yes '19 #86, not in Merged and opened again: not named as a card to move' ($r.Out -notmatch '#86\b')
    Yes '19 the read asks GitHub for the openings and each comment''s time' ((@($r.Calls | Where-Object { $_ -like 'POST graphql *' }) -join ' ') -match 'REOPENED_EVENT.*createdAt.*databaseId createdAt')
    $script:boardFile = $keepBoard

    # ---- 8: what stops before anything is read -------------------------------
    # ---- 15: a hotfix on the shipped commit --------------------------------
    [IO.File]::WriteAllText((Join-Path $git 'c.txt'), 'c')
    $null = G @('add', '-A')
    $null = G @('commit', '-q', '-m', 'c (#3340)')
    $mergeC = G @('rev-parse', 'HEAD')
    . (Join-Path $Repo 'scripts/release/HotfixCommit.ps1')
    $hot = New-HotfixCommit -Live $script:shipped -Main $mergeC -Fix $mergeB -RepoDir $git
    $keepBoard = $script:boardFile
    $script:boardFile = Join-Path $work 'board-hotfix.json'
    [IO.File]::WriteAllText($script:boardFile, ([ordered]@{ read_at = '2026-12-22T00:00:00Z'; items = @((Card 71 'Merged'), (Card 72 'Merged'), (Card 73 'Merged')) } | ConvertTo-Json -Depth 6))
    $r = Run @() @{ (Page 71) = @((Robot $mergeA)); (Page 72) = @((Robot $mergeB 3301)); (Page 73) = @((Robot $mergeC 3340)) } @() $hot
    $shut = @($r.Writes | Where-Object { $_ -match '^PATCH ' } | ForEach-Object { [regex]::Match($_, '/issues/(\d+)').Groups[1].Value })
    if ($r.Code) { Write-Host $r.Out }
    Yes ("15 a hotfix closes what its build held and the fix it carries, and nothing else (exit {0}; closed {1})" -f $r.Code, ($shut -join ', ')) ($r.Code -eq 0 -and ($shut -join ' ') -eq '71 72')
    Yes '15   and knows a later merge is on main without asking GitHub' (@($r.Calls | Where-Object { $_ -match '/compare/' }).Count -eq 0 -and $r.Out -match '#73: stays open')
    $script:boardFile = $keepBoard

    $r = Run @() $answers @() 'f00df00df00df00df00df00df00df00df00df00d'
    Yes ("a commit the checkout does not hold stops before anything is read (exit {0})" -f $r.Code) ($r.Code -eq 1 -and $r.Calls.Count -eq 0 -and $r.Out -match 'is not in')
    $shallow = Join-Path $work 'shallow'
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $null = & git clone -q --depth 1 ('file:///' + ($git -replace '\\', '/').TrimStart('/')) $shallow 2>&1 } finally { $ErrorActionPreference = $old }
    $r = Run @() $answers @() 'HEAD' $shallow
    Yes ("a shallow checkout stops before anything is read (exit {0})" -f $r.Code) ($r.Code -eq 1 -and $r.Calls.Count -eq 0 -and $r.Out -match 'shallow')
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 12: what runs it now main and dev have no Ship (#5530) ----------------
$wfPath = Join-Path $Repo '.github\workflows\close-shipped.yml'
Yes '12 .github\workflows\close-shipped.yml is there' (Test-Path -LiteralPath $wfPath)
$wf = if (Test-Path -LiteralPath $wfPath) { [IO.File]::ReadAllText($wfPath) -replace "`r`n", "`n" } else { '' }
$on = [regex]::Match($wf, '(?ms)^on:\n(.*?)\n\S')
Yes '12 it starts on deployment status and supports reconciling a verified Dev deployment ID' ($on.Success -and $on.Groups[1].Value -match 'deployment_status:' -and $on.Groups[1].Value -match 'workflow_dispatch:[\s\S]*dev_deployment:')
$if = [regex]::Match($wf, '(?ms)^    if: >-\n(.*?)\n    runs-on:')
$cond = if ($if.Success) { $if.Groups[1].Value } else { '' }
Yes '12 only on a success of a Deployment whose payload names a Release, never GitHub''s own for the waiting job' ($cond -match "deployment_status\.state == 'success'" -and $cond -match "deployment\.payload\.release != ''" -and $cond -notmatch 'log_url')
Yes '12 only for Main and Dev, never Site or Discord bot' ($cond -match "environment == 'Main'" -and $cond -match "environment == 'Dev'" -and $cond -notmatch 'Site|Discord')
Yes '12 from main''s whole history, so git can say what the commit carries' ($wf -match '(?m)^\s+ref: main$' -and $wf -match '(?m)^\s+fetch-depth: 0$')
Yes '12 with issues write for the closes and actions write for the board read' ($wf -match '(?m)^\s+issues: write$' -and $wf -match '(?m)^\s+actions: write$')
Yes '12 Main closes what the Deployment''s commit carries' ($wf -match "-eq 'Main'\) \{\n\s+& \`$close -Commit \`$env:COMMIT -GitHubRepo \`$env:GITHUB_REPOSITORY -NoPause -MainDeployment \`$env:DEV_DEPLOYMENT\n")
Yes '12 Dev writes its Dev test tasks, the Release''s tag as -Build' ($wf -match '& \$close -Commit \$env:COMMIT -GitHubRepo \$env:GITHUB_REPOSITORY -Dev -Build \$tag -NoPause')
Yes '12 the commit is the Deployment''s own sha, and its exit is the job''s' ($wf -match 'COMMIT: \$\{\{ github\.event\.deployment\.sha \}\}' -and $wf -match 'exit \$LASTEXITCODE')
Yes '12 docs\WORKFLOWS.md lists it' (([IO.File]::ReadAllText((Join-Path $Repo 'docs\WORKFLOWS.md'))) -match '\[close-shipped\.yml\]')

# ---- 16: the box is the only writer of a Deployment's status (#9864) -------
$writers = New-Object System.Collections.Generic.List[string]
$tracked = @(& git -C $Repo ls-files -- '*.ps1' '*.psm1' '*.py' '*.yml' '*.yaml' '*.js' '*.ts' '*.cs' '*.sh')
Yes ('16 git lists the repository''s code ({0} files)' -f $tracked.Count) ($LASTEXITCODE -eq 0 -and $tracked.Count -gt 100)
foreach ($rel in $tracked) {
    # Harnesses stand in for GitHub and name the route on purpose.
    if ($rel -match '(^|/)tests?/|\.Tests/|(^|/)test-[^/]*$') { continue }
    $full = Join-Path $Repo $rel
    if (-not (Test-Path -LiteralPath $full)) { continue }
    $n = 0
    foreach ($line in [IO.File]::ReadAllLines($full)) {
        $n++
        if ($line -match 'deployments/[^\s]*/statuses' -and $line -match 'POST|--input|-f state|-F state') { $writers.Add(('{0}:{1}' -f $rel, $n)) }
    }
}
$box = @($writers | Where-Object { $_ -like 'tools/DeployAgent/*' })
$others = @($writers | Where-Object { $_ -notlike 'tools/DeployAgent/*' })
Yes '16 the box''s deploy agent posts a Deployment''s status' ($box.Count -ge 1)
Yes ('16 nothing else here posts one{0}' -f $(if ($others.Count) { ': ' + ($others -join ', ') } else { '' })) ($others.Count -eq 0)

Done
