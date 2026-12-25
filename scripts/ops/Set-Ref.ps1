<#
  Set-Ref.ps1

  Makes a release tag, or deletes a branch or a tag, on GitHub for a session
  whose git cannot write refs: a cloud Claude thread (#3107, #3314). It also
  deletes a release draft, which the same proxy refuses (#4177).

      pwsh scripts/ops/Set-Ref.ps1 -Tag release/dev/20261022-154916-dev -Commit <40 hex> -MessageFile <file>
                       the annotated release tag on that commit
      pwsh scripts/ops/Set-Ref.ps1 -DeleteBranch claude/what -Commit <40 hex>
                       the branch, when it is still at that commit
      pwsh scripts/ops/Set-Ref.ps1 -DeleteBranches <file>
                       many branches in one run: a line for each, the branch
                       and its commit (40 hex) with a space or a tab between
      pwsh scripts/ops/Set-Ref.ps1 -Fork -DeleteBranch claude/what -Commit <40 hex>
                       the same in the fork, ThornswoodRP/skymp
      pwsh scripts/ops/Set-Ref.ps1 -Ops -DeleteBranch claude/what -Commit <40 hex>
                       the same in the private ops repository,
                       ThornswoodRP/Thornswood-Ops
      pwsh scripts/ops/Set-Ref.ps1 -DeleteTag v1.1.47 -Commit <40 hex>
                       the tag, when it still names that commit
      pwsh scripts/ops/Set-Ref.ps1 -DeleteDraft 397526903
                       the release with that id, when it is a draft
      pwsh scripts/ops/Set-Ref.ps1 -Run 39712345678
                       the answer of a run that had not ended

  WHY. A cloud session reaches GitHub through the cloud environment's proxy,
  which refuses every ref write before GitHub sees it. Measured 22 Oct 2026:
  `git push origin refs/tags/...` is "RPC failed; HTTP 403" (the cloud Ship of
  dev release 20261022-154916-dev, #3314), and DELETE git/refs/heads/<branch>
  and POST git/refs, for a tag or a branch, are 403 "Write access to this
  GitHub API path is not permitted through this proxy". Starting a workflow
  is allowed. So the tag went to One, and so did every branch a cloud thread
  left behind (#3107, #2862). Measured 31 Oct 2026: DELETE releases/<id>
  and PATCH releases/<id> are 403 "Creating, editing, or deleting releases
  is not permitted for this session type" (#4177). The proxy's policy
  belongs to the cloud environment, and nothing in this repository changes
  it.

  HOW. This starts .github/workflows/git-ref.yml on main with what to do,
  waits for the run to end, and prints its answer, the way Say-Staff.ps1 and
  Read-Board.ps1 do. The workflow runs this script with -OnGitHub on GitHub's
  Windows runner (#3685, #4983), where the run's own token (contents: write,
  pull-requests: read and actions: write, nothing else) makes the call. This
  script uses only the first two; the workflow's last step uses actions: write
  to start release-files.yml after a release tag (#3686). No secret is in the
  session or the workflow.
  -Fork starts the fork's .github/workflows/thornswood-git-ref.yml instead,
  on GitHub's hosted runner (free in that public repository), which deletes
  a branch by the same rules written into it; it makes no tags. -Ops starts
  the private ops repository's git-ref.yml, on that repository's own VPS
  runners (it has no hosted minutes, #5529), which runs this script of the
  public main with -OnGitHub and gives it a branch to delete and nothing
  else: no tag, no tag delete, no draft (Ops #258, measured 15 Nov 2026: the
  proxy refuses a cloud thread's branch delete there too, and the Bots'
  tw_git deletes only a Bot's branch). A run's token reaches only its own
  repository, so each has its own workflow.

  WHAT THE GITHUB HALF DOES, AND WHAT IT REFUSES.
    -Tag: only release/dev/<id>-dev and release/main/<id>, the names
        Release-Name.ps1 gives a release, never v<...>, the tags of the
        launchers from before Velopack. The commit has to be on main. It
        makes an annotated tag with the message given, by
        github-actions[bot]. A tag already on that commit is the answer
        ALREADY, not a failure; one on another commit is left alone and is a
        failure.
    -DeleteBranch: never the default branch. The branch has to be at the
        commit given, so a commit pushed after the caller looked is never
        deleted with it, and no open pull request may come from it or be
        built onto it. A branch already gone is the answer GONE. GitHub's
        "Restore branch" button on a closed pull request brings one back.
    -DeleteBranches: the same checks on each branch of the list, in one job
        instead of one job for each (#10168: 137 were waiting on 23 Dec 2026,
        and each took a hosted Windows runner that a release needed). One
        that may not go stays, with why, and the rest still go. The deletes
        are one git push, which carries the commit each branch has to be at,
        so GitHub itself refuses one that moved after it was read. A call for
        each delete would spend four of the 1,000 an hour that every run's
        token in this repository shares. The names all have to be ones
        -DeleteBranch takes, or nothing is asked at all.
    -DeleteTag: the tag has to name the commit given (through its tag
        object when it is annotated), so the tag deleted is the one the
        caller looked at and wrote down. No release, draft or published, may
        be on it: deleting a published release's tag breaks the release,
        and a draft's goes first with -DeleteDraft. A tag already gone is
        GONE. Nothing brings a deleted tag back but the commit it named, so
        the caller records that first (#4177 has the list it deleted). The
        "release tags" ruleset holds every v* tag against deletion, and only
        an administrator passes it, so the run's token is refused one: that
        is a failure that names GitHub's answer, never GONE.
    -DeleteDraft: only a draft, by its id; a published release is refused.
        One already gone is DRAFT-GONE.
    A launcher is not published here: since Velopack it goes out only on
    the Releases merge-release.yml and promote-main.yml make (#4825), so
    -PublishLauncher and -RetagLauncher, which published and repaired the
    old launcher drafts, went with release.yml (#5385).

  WHAT IT SAYS AND EXITS.
    TAGGED, ALREADY, DELETED, GONE    0
    LIST, every branch deleted or gone  0
    LIST, and at least one stays      1, with each that stays and why
    DRAFT-DELETED, DRAFT-GONE         0
    refused, or GitHub said no        1, with why; nothing changed
    outcome not yet known             2; -Run <its id> reads the same run
                                      without making another change
  In the workflow it writes its answer, or why it stopped, as an annotation
  titled Set-Ref, which is how the session reads the runner's answer.
  tests\test-3107-set-ref.ps1 runs both halves against a stand-in GitHub.
#>
[CmdletBinding(DefaultParameterSetName = 'Tag')]
param(
    [Parameter(ParameterSetName = 'Tag', Mandatory = $true)]
    [string]$Tag,
    [Parameter(ParameterSetName = 'Tag')]
    [string]$Message = '',
    [Parameter(ParameterSetName = 'Tag')]
    [string]$MessageFile = '',
    [Parameter(ParameterSetName = 'Delete', Mandatory = $true)]
    [string]$DeleteBranch,
    # A file with a line for each branch: its name and the commit it is at.
    [Parameter(ParameterSetName = 'DeleteList', Mandatory = $true)]
    [string]$DeleteBranches,
    [Parameter(ParameterSetName = 'DeleteTag', Mandatory = $true)]
    [string]$DeleteTag,
    [Parameter(ParameterSetName = 'Tag', Mandatory = $true)]
    [Parameter(ParameterSetName = 'Delete', Mandatory = $true)]
    [Parameter(ParameterSetName = 'DeleteTag', Mandatory = $true)]
    [string]$Commit,
    [Parameter(ParameterSetName = 'DeleteDraft', Mandatory = $true)]
    [long]$DeleteDraft,
    # A git-ref run that had not ended: read its answer.
    [Parameter(ParameterSetName = 'Run', Mandatory = $true)]
    [long]$Run,
    # The fork's branch, through the fork's thornswood-git-ref.yml.
    [Parameter(ParameterSetName = 'Delete')]
    [Parameter(ParameterSetName = 'Run')]
    [switch]$Fork,
    # The private ops repository's branch, through its git-ref.yml.
    [Parameter(ParameterSetName = 'Delete')]
    [Parameter(ParameterSetName = 'Run')]
    [switch]$Ops,
    # The workflow's half. What to do comes from the environment the
    # workflow sets from its inputs, never from a command line.
    [Parameter(ParameterSetName = 'OnGitHub', Mandatory = $true)]
    [switch]$OnGitHub,
    [int]$WaitMinutes = 15,
    [string]$GitHubRepo = 'ThornswoodRP/Thornswood'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$workflow = 'git-ref.yml'
if ($Fork) { $GitHubRepo = 'ThornswoodRP/skymp'; $workflow = 'thornswood-git-ref.yml' }
if ($Ops) { $GitHubRepo = 'ThornswoodRP/Thornswood-Ops' }
$inActions = ($env:GITHUB_ACTIONS -eq 'true')
$tagShape = '^release/(dev/\d{8}-\d{4}(\d{2}Z?)?-dev|main/\d{8}-\d{4}(\d{2}Z?)?)$'
$maxMessage = 4000
# The push names each branch of a list twice on git's command line, at most
# about twice the list's own length, and Windows holds 32,767 characters there.
$maxList = 15000

# An annotation on the job, which GitHub keeps on its check run, so the
# session reads the answer without reading the log.
function Note([string]$level, [string]$m) {
    if ($inActions) { Write-Host ('::' + $level + ' title=Set-Ref::' + ($m -replace '%', '%25' -replace "`r", '%0D' -replace "`n", '%0A')) }
}
function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Die($m) { Note 'error' $m; Write-Host "STOP. $m" -ForegroundColor Red; exit 1 }

# What a tag or branch name may be here: git's own rules, narrowed to the
# characters branch names in this repository use.
function Test-RefName([string]$n) {
    return ($n -match '^[A-Za-z0-9][A-Za-z0-9._/-]*$' -and $n -notmatch '\.\.|//|/\.|\.lock(/|$)|[/.]$')
}

# Each part of a ref name escaped on its own, the slashes kept.
function Get-RefPath([string]$n) { return (@($n.Split('/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/') }

# The branches a list names, each with its commit, or Why it is refused whole.
# Both halves read it with this, so the session refuses what the run would.
function Read-BranchList([string]$text) {
    $list = New-Object System.Collections.Specialized.OrderedDictionary ([StringComparer]::Ordinal)
    foreach ($line in @($text -split '\r?\n' | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
        $p = @($line -split '\s+')
        if ($p.Count -ne 2 -or $p[1] -cnotmatch '^[0-9a-f]{40}$') { return @{ Why = "'$line' is not a branch and its full 40 character commit id" } }
        if (-not (Test-RefName $p[0])) { return @{ Why = "'$($p[0])' is not a branch name this deletes" } }
        if (@($list.Keys) -ccontains $p[0]) { return @{ Why = "$($p[0]) is in the list twice" } }
        $list.Add($p[0], $p[1])
    }
    if (-not $list.Count) { return @{ Why = 'the list names no branch' } }
    return @{ Why = ''; List = $list }
}

# ======================================================== the GitHub half ===
if ($OnGitHub) {
    $Tag = [string]$env:REF_TAG
    $DeleteBranch = [string]$env:REF_DELETE_BRANCH
    $listText = [string]$env:REF_DELETE_BRANCHES
    $DeleteTag = [string]$env:REF_DELETE_TAG
    # A [long] parameter takes no text, so the draft has a name of its own here.
    $draftId = [string]$env:REF_DELETE_DRAFT
    $Commit = [string]$env:REF_COMMIT
    $Message = [string]$env:REF_MESSAGE
    $default = if ($env:REF_DEFAULT_BRANCH) { [string]$env:REF_DEFAULT_BRANCH } else { 'main' }
    if (-not $env:GH_TOKEN) { Die 'GH_TOKEN is not set, so there is nothing to call GitHub with. In git-ref.yml it is the run''s own token.' }
    if (-not $env:GITHUB_REPOSITORY) { Die 'GITHUB_REPOSITORY is not set, so this is not a workflow run and there is no repository to change.' }
    $apiBase = $(if ($env:GITHUB_API_URL) { $env:GITHUB_API_URL } else { 'https://api.github.com' }) + '/repos/' + $env:GITHUB_REPOSITORY

    # One call. Code is GitHub's HTTP answer, Body its JSON as an object.
    function Api([string]$method, [string]$path, $body = $null) {
        $p = @{
            Method = $method; Uri = "$apiBase/$path"; SkipHttpErrorCheck = $true; TimeoutSec = 60
            Headers = @{ Authorization = "Bearer $env:GH_TOKEN"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
        }
        if ($null -ne $body) { $p.Body = ($body | ConvertTo-Json -Compress -Depth 5); $p.ContentType = 'application/json' }
        $r = Invoke-WebRequest @p
        $text = [string]$r.Content
        $o = if ($text.Trim()) { $text | ConvertFrom-Json } else { $null }
        return [pscustomobject]@{ Code = [int]$r.StatusCode; Body = $o }
    }
    function Said($a) {
        $m = if ($a.Body -and $a.Body.PSObject.Properties['message']) { ': ' + $a.Body.message } else { '' }
        return ('HTTP ' + $a.Code + $m)
    }
    # The commit a tag ref names, through its tag object when it is annotated.
    function Get-TagCommit($refBody) {
        $o = $refBody.object
        if ($o.type -ne 'tag') { return [string]$o.sha }
        $t = Api GET ('git/tags/' + $o.sha)
        if ($t.Code -ne 200) { Die ("GitHub would not read the tag object " + $o.sha + ' (' + (Said $t) + '). Nothing was changed.') }
        return [string]$t.Body.object.sha
    }

    $asked = @(@($Tag, $DeleteBranch, $listText, $DeleteTag, $draftId) | Where-Object { $_ })
    if ($asked.Count -gt 1) { Die 'give one thing to do: a tag to make, a branch, a list of branches or a tag to delete, or a draft to delete. Nothing was changed.' }
    if (($Tag -or $DeleteBranch -or $DeleteTag) -and $Commit -notmatch '^[0-9a-f]{40}$') { Die "the commit has to be a full 40 character commit id, and it is '$Commit'. Nothing was changed." }

    # Every release, drafts too, page by page. GitHub's answer comes back as
    # one object holding the JSON array, so each page is spread before it is
    # counted (#3686).
    function Get-Releases {
        $all = @()
        for ($page = 1; $page -le 50; $page++) {
            $a = Api GET ('releases?per_page=100&page=' + $page)
            if ($a.Code -ne 200) { Die ('GitHub would not list the releases (' + (Said $a) + '). Nothing was changed.') }
            $got = @($a.Body | ForEach-Object { $_ } | Where-Object { $_ -and $_.PSObject.Properties['id'] })
            $all += $got
            if ($got.Count -lt 100) { return $all }
        }
        Die 'GitHub listed more than 5000 releases, so the list was not read to its end. Nothing was changed.'
    }

    if ($Tag) {
        if ($Tag -notmatch $tagShape) { Die "$Tag is not a release tag (release/dev/<id>-dev or release/main/<id>), and this makes no other. Nothing was changed." }
        $Message = ($Message -replace '\r\n?', "`n").Trim()
        if (-not $Message) { Die 'the tag message is empty. Ship writes one for every release tag. Nothing was changed.' }
        if ($Message.Length -gt $maxMessage) { Die "the tag message is $($Message.Length) characters and $maxMessage is the most. Nothing was changed." }
        $cmp = Api GET ("compare/$Commit..." + [Uri]::EscapeDataString($default))
        if ($cmp.Code -eq 404) { Die "GitHub has no commit $Commit in $env:GITHUB_REPOSITORY, so $Tag was not made. Push the commit first." }
        if ($cmp.Code -ne 200) { Die ("GitHub would not compare $Commit with $default (" + (Said $cmp) + "), so $Tag was not made.") }
        if (@('ahead', 'identical') -notcontains [string]$cmp.Body.status) {
            Die ("commit $Commit is not on $default (GitHub says $default is " + $cmp.Body.status + ' of it), so ' + $Tag + ' was not made. A release tag goes only on a commit main has.')
        }
        $refPath = 'git/ref/tags/' + (Get-RefPath $Tag)
        $has = Api GET $refPath
        if ($has.Code -eq 200) {
            $on = Get-TagCommit $has.Body
            if ($on -eq $Commit) { Note 'notice' "ALREADY $Tag $Commit"; Say "ALREADY $Tag $Commit" 'Green'; exit 0 }
            Die "$Tag already names commit $on, not $Commit; it was left alone."
        }
        if ($has.Code -ne 404) { Die ("GitHub would not say whether $Tag is there (" + (Said $has) + '). Nothing was changed.') }
        $tagger = [ordered]@{
            name = 'github-actions[bot]'; email = '41898282+github-actions[bot]@users.noreply.github.com'
            date = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)
        }
        $obj = Api POST 'git/tags' ([ordered]@{ tag = $Tag; message = ($Message + "`n"); object = $Commit; type = 'commit'; tagger = $tagger })
        if ($obj.Code -ne 201) { Die ("GitHub did not make the tag object for $Tag (" + (Said $obj) + '). Nothing was changed.') }
        $made = Api POST 'git/refs' ([ordered]@{ ref = "refs/tags/$Tag"; sha = [string]$obj.Body.sha })
        if ($made.Code -eq 201) { Note 'notice' "TAGGED $Tag $Commit"; Say "TAGGED $Tag $Commit" 'Green'; exit 0 }
        # 422 is GitHub saying the ref is there: another run made it between
        # the read above and this one, so what it names is the answer.
        if ($made.Code -eq 422) {
            $has = Api GET $refPath
            if ($has.Code -eq 200) {
                $on = Get-TagCommit $has.Body
                if ($on -eq $Commit) { Note 'notice' "ALREADY $Tag $Commit"; Say "ALREADY $Tag $Commit" 'Green'; exit 0 }
                Die "$Tag was made on commit $on by something else while this ran, not on $Commit; it was left alone."
            }
        }
        Die ("GitHub did not put $Tag on (" + (Said $made) + ').')
    }

    if ($DeleteBranch) {
        if (-not (Test-RefName $DeleteBranch)) { Die "'$DeleteBranch' is not a branch name this deletes. Nothing was changed." }
        if ($DeleteBranch -eq $default) { Die "$DeleteBranch is the default branch, which this never deletes." }
        $refPath = 'git/ref/heads/' + (Get-RefPath $DeleteBranch)
        $has = Api GET $refPath
        if ($has.Code -eq 404) { Note 'notice' "GONE $DeleteBranch"; Say "GONE $DeleteBranch" 'Green'; exit 0 }
        if ($has.Code -ne 200) { Die ("GitHub would not say where $DeleteBranch is (" + (Said $has) + '). Nothing was changed.') }
        $tip = [string]$has.Body.object.sha
        if ($tip -ne $Commit) { Die "$DeleteBranch is at $tip, not ${Commit}: a commit came after the one given, so it stays. Look at it, then ask again with its commit." }
        $owner = $env:GITHUB_REPOSITORY.Split('/')[0]
        $q = [Uri]::EscapeDataString($DeleteBranch)
        $open = @()
        foreach ($ask in @("pulls?state=open&per_page=100&head=$owner`:$q", "pulls?state=open&per_page=100&base=$q")) {
            $a = Api GET $ask
            if ($a.Code -ne 200) { Die ("GitHub would not list the open pull requests on $DeleteBranch (" + (Said $a) + '). Nothing was changed.') }
            $open += @($a.Body | Where-Object { $_ -and $_.PSObject.Properties['number'] })
        }
        if ($open.Count) {
            Die ("$DeleteBranch stays: open pull request(s) " + ((@($open | ForEach-Object { '#' + $_.number }) | Sort-Object -Unique) -join ', ') + ' come from it or are built onto it.')
        }
        $gone = Api DELETE ('git/refs/heads/' + (Get-RefPath $DeleteBranch))
        if ($gone.Code -eq 204) { Note 'notice' "DELETED $DeleteBranch $Commit"; Say "DELETED $DeleteBranch $Commit" 'Green'; exit 0 }
        # 422 is either the ref gone between the read and the delete, or a
        # rule refusing the delete (#4177: the release tags ruleset answered
        # 422 and the tag was still there). Only a second read tells them apart.
        if ($gone.Code -eq 422 -and (Api GET $refPath).Code -eq 404) { Note 'notice' "GONE $DeleteBranch"; Say "GONE $DeleteBranch" 'Green'; exit 0 }
        Die ("GitHub did not delete $DeleteBranch (" + (Said $gone) + ').')
    }
    if ($listText) {
        $read = Read-BranchList $listText
        if ($read.Why) { Die ($read.Why + '. Nothing was changed.') }
        $want = $read.List
        $stays = New-Object System.Collections.Specialized.OrderedDictionary ([StringComparer]::Ordinal)
        # Every open pull request's branch and the branch it is built onto. A
        # branch of that name in a fork is no branch of this repository.
        $openOn = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
        for ($page = 1; ; $page++) {
            $a = Api GET ('pulls?state=open&per_page=100&page=' + $page)
            if ($a.Code -ne 200) { Die ('GitHub would not list the open pull requests (' + (Said $a) + '). Nothing was changed.') }
            $got = @($a.Body | ForEach-Object { $_ } | Where-Object { $_ -and $_.PSObject.Properties['number'] })
            foreach ($p in $got) {
                $on = @([string]$p.base.ref)
                if ($p.head.repo -and [string]$p.head.repo.full_name -eq $env:GITHUB_REPOSITORY) { $on += [string]$p.head.ref }
                foreach ($name in $on) {
                    if (-not $openOn.ContainsKey($name)) { $openOn[$name] = @() }
                    $openOn[$name] += '#' + $p.number
                }
            }
            if ($got.Count -lt 100) { break }
        }
        # The token goes to git in its environment, never on a command line.
        $url = $(if ($env:GITHUB_SERVER_URL) { $env:GITHUB_SERVER_URL } else { 'https://github.com' }) + '/' + $env:GITHUB_REPOSITORY + '.git'
        $basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('x-access-token:' + $env:GH_TOKEN))
        $env:GIT_CONFIG_COUNT = '1'
        $env:GIT_CONFIG_KEY_0 = 'http.extraheader'
        $env:GIT_CONFIG_VALUE_0 = "AUTHORIZATION: basic $basic"
        $env:GIT_TERMINAL_PROMPT = '0'
        if (-not $env:RUNNER_TEMP) { Die 'RUNNER_TEMP is not set, so this is not a workflow run and there is nowhere to push from.' }
        $dir = Join-Path $env:RUNNER_TEMP ('set-ref-' + [Guid]::NewGuid().ToString('N'))
        try {
            $said = @(& git init -q --bare $dir 2>&1 | ForEach-Object { "$_" })
            if ($LASTEXITCODE) { Die ('git would not make a repository to push from (' + ($said -join ' ') + '). Nothing was changed.') }
            # Git runs a hook of the machine's own on a push; none belongs here.
            $git = @('-C', $dir, '-c', ('core.hooksPath=' + (Join-Path $dir 'no-hooks')))
            $said = @(& git @git ls-remote --heads $url 2>&1 | ForEach-Object { "$_" })
            if ($LASTEXITCODE) { Die ('GitHub would not list the branches (' + ($said -join ' ') + '). Nothing was changed.') }
            $tips = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([StringComparer]::Ordinal)
            foreach ($line in $said) { if ($line -match '^([0-9a-f]{40})\trefs/heads/(.+)$') { $tips[$Matches[2]] = $Matches[1] } }
            $gone = 0
            $go = @()
            foreach ($b in $want.Keys) {
                if ($b -ceq $default) { $stays[$b] = 'the default branch, which this never deletes'; continue }
                if (-not $tips.ContainsKey($b)) { $gone++; continue }
                if ($tips[$b] -ne $want[$b]) { $stays[$b] = 'at ' + $tips[$b] + ', a commit after the one given'; continue }
                if ($openOn.ContainsKey($b)) { $stays[$b] = 'open pull request(s) ' + ((@($openOn[$b]) | Sort-Object -Unique) -join ', ') + ' come from it or are built onto it'; continue }
                $go += $b
            }
            $deleted = 0
            if ($go.Count) {
                # The lease is the commit the branch has to be at still.
                $said = @(& git @git push --porcelain @($go | ForEach-Object { "--force-with-lease=refs/heads/${_}:" + $want[$_] }) $url @($go | ForEach-Object { ":refs/heads/$_" }) 2>&1 | ForEach-Object { "$_" })
                $answered = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::Ordinal)
                foreach ($line in $said) {
                    if ($line -notmatch '^([-!])\t(?:\(delete\))?:refs/heads/([^\t]+)\t(.*)$') { continue }
                    [void]$answered.Add($Matches[2])
                    if ($Matches[1] -eq '-') { $deleted++ } else { $stays[$Matches[2]] = 'GitHub refused it: ' + $Matches[3] }
                }
                # Nothing about a branch is said when the push itself failed.
                $rest = @($go | Where-Object { -not $answered.Contains($_) })
                if ($rest.Count) { Die ("$deleted deleted, and the push gave no answer for " + $rest.Count + ' (' + ($rest[0..([Math]::Min(4, $rest.Count - 1))] -join ', ') + '): ' + (@($said | Where-Object { $_ -match '^(fatal|error|remote):' }) -join ' ')) }
            }
        } finally {
            Remove-Item Env:GIT_CONFIG_COUNT, Env:GIT_CONFIG_KEY_0, Env:GIT_CONFIG_VALUE_0 -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
        }
        foreach ($b in $stays.Keys) { Say ("STAYS ${b}: " + $stays[$b]) 'Yellow' }
        # A runner cuts an annotation at 4,096 characters, so it carries the
        # counts first and as many reasons as fit; the log has every one.
        $answer = "LIST deleted $deleted, gone $gone, stays " + $stays.Count
        $shown = 0
        foreach ($b in $stays.Keys) {
            $line = "`n${b}: " + $stays[$b]
            if ($answer.Length + $line.Length -gt 3800) { $answer += "`n" + ($stays.Count - $shown) + " more, named in the run's log"; break }
            $answer += $line; $shown++
        }
        Note 'notice' $answer
        Say $answer 'Green'
        exit 0
    }
    if ($DeleteTag) {
        if (-not (Test-RefName $DeleteTag)) { Die "'$DeleteTag' is not a tag name this deletes. Nothing was changed." }
        $refPath = 'git/ref/tags/' + (Get-RefPath $DeleteTag)
        $has = Api GET $refPath
        if ($has.Code -eq 404) { Note 'notice' "GONE $DeleteTag"; Say "GONE $DeleteTag" 'Green'; exit 0 }
        if ($has.Code -ne 200) { Die ("GitHub would not say where $DeleteTag is (" + (Said $has) + '). Nothing was changed.') }
        $on = Get-TagCommit $has.Body
        if ($on -ne $Commit) { Die "$DeleteTag names $on, not ${Commit}, so it stays. Look at it, then ask again with its commit." }
        $on = @(Get-Releases | Where-Object { [string]$_.tag_name -eq $DeleteTag })
        if ($on.Count) {
            Die ("$DeleteTag stays: release(s) " + ((@($on | ForEach-Object { [string]$_.id + $(if ($_.draft) { ' (a draft)' } else { '' }) })) -join ', ') + ' are on it. A draft goes first with -DeleteDraft; a published release keeps its tag.')
        }
        $gone = Api DELETE ('git/refs/tags/' + (Get-RefPath $DeleteTag))
        if ($gone.Code -eq 204) { Note 'notice' "DELETED $DeleteTag $Commit"; Say "DELETED $DeleteTag $Commit" 'Green'; exit 0 }
        # 422, as for a branch: gone only when a second read says so. A tag the
        # release tags ruleset holds (refs/tags/v*) is refused this way, and
        # only an administrator may delete it.
        if ($gone.Code -eq 422 -and (Api GET $refPath).Code -eq 404) { Note 'notice' "GONE $DeleteTag"; Say "GONE $DeleteTag" 'Green'; exit 0 }
        Die ("GitHub did not delete $DeleteTag (" + (Said $gone) + ').')
    }

    if ($draftId) {
        if ($draftId -notmatch '^[1-9][0-9]{0,15}$') { Die "'$draftId' is not a release id. Nothing was changed." }
        $rel = Api GET ('releases/' + $draftId)
        if ($rel.Code -eq 404) { Note 'notice' "DRAFT-GONE $draftId"; Say "DRAFT-GONE $draftId" 'Green'; exit 0 }
        if ($rel.Code -ne 200) { Die ("GitHub would not read release $draftId (" + (Said $rel) + '). Nothing was changed.') }
        $tagName = [string]$rel.Body.tag_name
        if (-not $rel.Body.draft) { Die "release $draftId ($tagName) is published, and this deletes only drafts. Nothing was changed." }
        $gone = Api DELETE ('releases/' + $draftId)
        if ($gone.Code -eq 204) { Note 'notice' "DRAFT-DELETED $draftId $tagName"; Say "DRAFT-DELETED $draftId $tagName" 'Green'; exit 0 }
        if ($gone.Code -eq 404) { Note 'notice' "DRAFT-GONE $draftId"; Say "DRAFT-GONE $draftId" 'Green'; exit 0 }
        Die ("GitHub did not delete release $draftId (" + (Said $gone) + ').')
    }

    Die 'the run was given nothing to do.'
}

# ======================================================= the session half ===
if ($Fork -and $Ops) { Die 'give -Fork or -Ops, not both: each names the one repository whose branch goes. Nothing was changed.' }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die 'there is no gh here to start the git-ref workflow with. Nothing was changed.' }

if (@('Tag', 'Delete', 'DeleteTag') -contains $PSCmdlet.ParameterSetName) {
    if ($Commit -notmatch '^[0-9a-f]{40}$') { Die "-Commit has to be a full 40 character commit id, and it is '$Commit'. Nothing was changed." }
}
if ($PSCmdlet.ParameterSetName -eq 'Tag') {
    if ($Tag -notmatch $tagShape) { Die "$Tag is not a release tag (release/dev/<id>-dev or release/main/<id>), the only tags this makes. Nothing was changed." }
    if ($MessageFile) {
        if (-not (Test-Path -LiteralPath $MessageFile -PathType Leaf)) { Die "there is no message file at $MessageFile. Nothing was changed." }
        $Message = [IO.File]::ReadAllText($MessageFile)
    }
    $Message = ($Message -replace '\r\n?', "`n").Trim()
    if (-not $Message) { Die 'the tag has no message: give -Message or -MessageFile. Nothing was changed.' }
    if ($Message.Length -gt $maxMessage) { Die "the tag message is $($Message.Length) characters and $maxMessage is the most. Nothing was changed." }
}
if ($PSCmdlet.ParameterSetName -eq 'Delete') {
    if (-not (Test-RefName $DeleteBranch)) { Die "'$DeleteBranch' is not a branch name this deletes. Nothing was changed." }
}
if ($PSCmdlet.ParameterSetName -eq 'DeleteList') {
    if (-not (Test-Path -LiteralPath $DeleteBranches -PathType Leaf)) { Die "there is no file at $DeleteBranches. Nothing was changed." }
    $read = Read-BranchList ([IO.File]::ReadAllText($DeleteBranches))
    if ($read.Why) { Die ($read.Why + '. Nothing was changed.') }
    $listText = (@($read.List.Keys | ForEach-Object { $_ + ' ' + $read.List[$_] }) -join "`n")
    if ($listText.Length -gt $maxList) { Die "the list is $($listText.Length) characters and $maxList is the most one run takes. Give it in two files. Nothing was changed." }
}
if ($PSCmdlet.ParameterSetName -eq 'DeleteTag') {
    if (-not (Test-RefName $DeleteTag)) { Die "'$DeleteTag' is not a tag name this deletes. Nothing was changed." }
}
if ($PSCmdlet.ParameterSetName -eq 'DeleteDraft') {
    if ($DeleteDraft -lt 1) { Die "$DeleteDraft is not a release id. Nothing was changed." }
}
. (Join-Path $PSScriptRoot 'WorkflowRun.ps1')
$again = 'pwsh scripts/ops/Set-Ref.ps1 ' + $(if ($Fork) { '-Fork ' } elseif ($Ops) { '-Ops ' } else { '' }) + '-Run '

# Waits for the run to end, then reads what the runner said: the Set-Ref
# annotation on its job. -Started: this session started it, so from then on
# the change is GitHub's to make, and a read that fails is said as that, with
# the line that reads the answer later, never as nothing having been asked.
function Read-Answer([long]$id, [switch]$Started) {
    $a = Read-ThornswoodRunAnswer -Repo $GitHubRepo -Workflow $workflow -Run $id -Title 'Set-Ref' -WaitMinutes $WaitMinutes -Started:$Started -Say { param($m) Say $m 'DarkGray' }
    switch ($a.State) {
        'answer' { return $a.Text }
        'waiting' {
            Say ("the run has not ended after $WaitMinutes minutes (it was " + $a.Text + '), so every runner is busy. It still makes the change when one takes it.') 'Yellow'
            Say ('  its answer then: ' + $again + $id) 'DarkGray'
            if ($a.Url) { Say ('  ' + $a.Url) 'DarkGray' }
            exit 2
        }
        'unread' {
            if ($a.ContainsKey('Completed') -and $a.Completed) {
                Say ($a.Text + '. The ref outcome is not known from this read.') 'Yellow'
                Say ('  read this run: ' + $again + $id) 'DarkGray'
                if ($a.Url) { Say ('  ' + $a.Url) 'DarkGray' }
                exit 2
            }
            if (-not $Started) { Die $a.Text }
            Say ("GitHub accepted the dispatch for run $id, but the ref outcome is unconfirmed. The run could not be read: " + $a.Text) 'Yellow'
            Say ('  read this run: ' + $again + $id) 'DarkGray'
            exit 2
        }
        'stopped' { Die ('the runner stopped: ' + $a.Text + ' (' + $a.Url + ')') }
        'other' { Die ($a.Text + '.') }
    }
    Die ($a.Text + ', so nothing it knows of was changed. Its log says why: ' + $a.Url)
}

if ($PSCmdlet.ParameterSetName -eq 'Run') {
    $answer = Read-Answer $Run
} else {
    $inputs = switch ($PSCmdlet.ParameterSetName) {
        'Tag' { [ordered]@{ tag = $Tag; commit = $Commit; message = $Message } }
        'Delete' { [ordered]@{ delete_branch = $DeleteBranch; commit = $Commit } }
        'DeleteList' { [ordered]@{ delete_branches = $listText } }
        'DeleteTag' { [ordered]@{ delete_tag = $DeleteTag; commit = $Commit } }
        'DeleteDraft' { [ordered]@{ delete_draft = [string]$DeleteDraft } }
    }
    try { $started = Start-ThornswoodWorkflow -Repo $GitHubRepo -Workflow $workflow -Inputs $inputs }
    catch { Die ($_.Exception.Message + '. Nothing was changed.') }
    if (-not $started.Run) {
        Say ("GitHub started $workflow, but named no run" + ', so its answer cannot be read here. Its runs: ' + $started.Url) 'Yellow'
        exit 2
    }
    Say ("sent to $workflow" + ': ' + $started.Url) 'DarkGray'
    $answer = Read-Answer $started.Run -Started
}

if ("$answer" -match '^LIST deleted (\d+), gone (\d+), stays (\d+)') {
    $stay = [int]$Matches[3]
    Say ($Matches[1] + ' deleted on GitHub, ' + $Matches[2] + ' already gone, ' + $stay + ' stay.') $(if ($stay) { 'Yellow' } else { 'Green' })
    foreach ($line in @("$answer" -split '\r?\n' | Select-Object -Skip 1)) { Say ('  ' + $line) 'Yellow' }
    exit $(if ($stay) { 1 } else { 0 })
}
switch -Regex ("$answer") {
    '^TAGGED (\S+) (\S+)$' { Say ($Matches[1] + ' is on GitHub, on ' + $Matches[2].Substring(0, 12) + '.') 'Green'; exit 0 }
    '^ALREADY (\S+) (\S+)$' { Say ($Matches[1] + ' was already on GitHub, on ' + $Matches[2].Substring(0, 12) + '.') 'Green'; exit 0 }
    '^DELETED (\S+) (\S+)$' { Say ($Matches[1] + ' is deleted on GitHub (it was at ' + $Matches[2].Substring(0, 12) + ').') 'Green'; exit 0 }
    '^GONE (\S+)$' { Say ($Matches[1] + ' was already gone from GitHub.') 'Green'; exit 0 }
    '^DRAFT-DELETED (\S+) (\S+)$' { Say ('release ' + $Matches[1] + ', the ' + $Matches[2] + ' draft, is deleted on GitHub.') 'Green'; exit 0 }
    '^DRAFT-GONE (\S+)$' { Say ('release ' + $Matches[1] + ' was already gone from GitHub.') 'Green'; exit 0 }
}
Die ("the run answered '$answer', which is none of the answers this knows. Nothing it knows of was changed.")
