<#
  test-3192-board-hygiene.ps1

  The three workflows that keep the board true without anybody remembering to:
  expire-claims.yml (#2797), done-on-merge.yml (#2796) and area-label.yml
  (#2798).

  WHY THIS EXISTS. Issue #3192, the board review of 21 Oct 2026, found the
  board drifting in three ways nothing stopped: claims nobody was working,
  Refs fixes left in In Progress after they merged, and issues with no area
  at all. Patrick approved a cause fix for each on the review page.

  First, that the real Invoke-RestMethod hands a JSON array on as one object,
  as the stand-in below does (#2798). Then, for each workflow:
    1. what starts it, its token's grants, GitHub's runner, a timeout, no
       action and nothing checked out, and no ${{ }} inside its script;
    2. its script, lifted out and run in a child PowerShell with a stand-in
       Invoke-RestMethod that answers from a table and writes down every call:
       expire-claims takes off a claim with nothing for three days and
       comments first, keeps one with a fresh comment, a fresh claim or an
       open pull request moved today, and passes over a label already off,
       a Hermes Bot's claimed label the same as anybody's (#4715), and counts
       only the claimant's own comments, commits and pull requests, never the
       pin robot's commits, another issue's mention or somebody else's
       comment (#8929), and only the claims the issue still carries: a former
       claimant's work, or an old claim label put on again and taken off,
       keeps nothing (#9455);
       done-on-merge writes the test task of a merged pull request on its
       issue (its card follows by itself through board.yml, #5185) in a fenced
       block, and leaves alone a Refs with no test task, a closed issue and a
       pull request number, and writes a "Known issue for #N" block on its
       issue as it is, once, and nothing for "unchanged" (#7080), and copies
       only the test task's own lines, never the Release note, Whose work or
       draft lines under it (#8127); area-label puts on the one area a title names,
       "area: triage" for none or two, and makes that label when it is missing.

  It never reaches GitHub. Files under its own temp folder only.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$Flows = Join-Path $Repo '.github\workflows'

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

function Read-Flow([string]$name) {
    $p = Join-Path $Flows $name
    if (-not (Test-Path -LiteralPath $p)) { return $null }
    $text = [IO.File]::ReadAllText($p) -replace "`r`n", "`n"
    $run = [regex]::Match($text, '(?ms)^(\s+)run: \|\n(.*)$')
    $script = ''
    if ($run.Success) {
        $lines = $run.Groups[2].Value -split "`n"
        $indent = [regex]::Match($lines[0], '^\s*').Value
        $body = @()
        foreach ($l in $lines) {
            if ($l.Trim().Length -and -not $l.StartsWith($indent)) { break }
            $body += $(if ($l.Length -ge $indent.Length) { $l.Substring($indent.Length) } else { '' })
        }
        $script = ($body -join "`n").TrimEnd() + "`n"
    }
    $perm = [regex]::Match($text, '(?ms)^permissions:\n(.*?)^\S').Groups[1].Value
    $grants = @([regex]::Matches($perm, '(?m)^\s+([a-z-]+):\s*(\S+)') | ForEach-Object { $_.Groups[1].Value + ': ' + $_.Groups[2].Value } | Sort-Object)
    return [pscustomobject]@{
        Text = $text; Script = $script; Grants = ($grants -join ', ')
        On = [regex]::Match($text, '(?ms)^on:\n(.*?)^\S').Groups[1].Value
        RunsOn = [regex]::Match($text, '(?m)^\s*runs-on:\s*(.+)$').Groups[1].Value.Trim()
        Runs = @([regex]::Matches($text, '(?m)^\s+run:')).Count
    }
}
function Shape([string]$name, $f, [string]$grants) {
    Yes "$name is there" ($null -ne $f)
    if ($null -eq $f) { return }
    Yes ("  its token can do only what it needs ({0})" -f $f.Grants) ($f.Grants -eq $grants)
    Yes '  and no job widens it' (@([regex]::Matches($f.Text, '(?m)^\s{2,}permissions:')).Count -eq 0)
    # GitHub's runners are free on a public repository and no VPS runner is
    # registered to it (#3685, #4983).
    Yes ("  it runs on GitHub's Windows runner (#4983) ({0})" -f $f.RunsOn) ($f.RunsOn -eq 'windows-latest')
    Yes '  with a timeout' ($f.Text -match '(?m)^\s+timeout-minutes:\s*\d+\s*$')
    Yes '  it checks out nothing and runs no action' ($f.Text -notmatch '(?m)^\s*(-\s+)?uses:')
    Yes '  it has one script, under pwsh, with no ${{ }} inside it' ($f.Runs -eq 1 -and $f.Script.Length -gt 0 -and $f.Script -notmatch '\$\{\{' -and $f.Text -match '(?m)^\s+shell:\s*pwsh\s*$')
    Yes '  it runs on no pull request event' ($f.On -notmatch 'pull_request')
}

$pwsh = (Get-Command pwsh -ErrorAction SilentlyContinue)
Yes 'pwsh is on this machine to run the scripts with' ($null -ne $pwsh)
if (-not $pwsh) { Done }

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-board-hygiene-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$calls = Join-Path $work 'calls.txt'
$routes = Join-Path $work 'routes.json'
# The real Invoke-RestMethod hands a JSON array on as ONE object, not an item
# at a time, so @(Invoke-RestMethod ...) is a list of one whatever the page
# holds. The stand-in below has to answer the same way, or a script that
# reads a page wrong passes here and fails on the runner: area-label.yml
# started by hand found "0 issue(s) with no area label" with 145 open, and
# done-on-merge.yml found no pull request behind any merge (#2798, #3273).
# So the real one is asked once, of a server on this machine, and the
# stand-in is held to what it does.
# A plain TCP listener on a port the system picks, so it needs no URL
# reservation on Windows and never meets a port already taken.
$listen = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listen.Start()
$port = $listen.LocalEndpoint.Port
try {
    $serve = Start-ThreadJob -ArgumentList $listen -ScriptBlock {
        param($l)
        foreach ($answer in @('[{"number":1},{"number":2}]', '[]')) {
            $c = $l.AcceptTcpClient()
            $s = $c.GetStream()
            $r = [IO.StreamReader]::new($s)
            while ($r.ReadLine()) { }
            $b = [Text.Encoding]::UTF8.GetBytes($answer)
            $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: $($b.Length)`r`nConnection: close`r`n`r`n")
            $s.Write($head, 0, $head.Length)
            $s.Write($b, 0, $b.Length)
            $s.Flush()
            $c.Close()
        }
    }
    $two = @(Microsoft.PowerShell.Utility\Invoke-RestMethod -Uri "http://127.0.0.1:$port/two" -NoProxy -TimeoutSec 10)
    $none = @(Microsoft.PowerShell.Utility\Invoke-RestMethod -Uri "http://127.0.0.1:$port/none" -NoProxy -TimeoutSec 10)
    $serve | Wait-Job -Timeout 10 | Remove-Job -Force
} finally { $listen.Stop() }
Yes ('the real Invoke-RestMethod hands a JSON array of two on as one object, so @() of it holds {0}' -f $two.Count) ($two.Count -eq 1 -and $two[0] -is [array] -and $two[0].Count -eq 2)
Yes '  and an empty one the same way' ($none.Count -eq 1 -and $none[0] -is [array] -and $none[0].Count -eq 0)

# Defined before the script, so the script's Invoke-RestMethod is this one.
# It answers a GET from the table by its address (everything after the
# repository), 404 for an address the table marks so, and an empty list for
# anything else; a list goes back as one object, the way the real one does
# (checked above). It writes down every call, with its token and body.
$standIn = @'
function Invoke-RestMethod {
    param([string]$Method = 'Get', [string]$Uri, [hashtable]$Headers, $Body, [string]$ContentType)
    $tail = $Uri -replace '^https://api\.github\.com/repos/[^/]+/[^/]+', ''
    [IO.File]::AppendAllText($env:TS_CALLS, ($Method.ToUpperInvariant() + ' ' + $tail + ' ' + $Headers['Authorization'] + ' ' + [string]$Body) + "`n")
    $t = Get-Content -LiteralPath $env:TS_ROUTES -Raw | ConvertFrom-Json
    $key = $Method.ToUpperInvariant() + ' ' + $tail
    if ($t.PSObject.Properties['404'] -and @($t.'404') -contains $key) {
        $res = [System.Net.Http.HttpResponseMessage]::new([System.Net.HttpStatusCode]::NotFound)
        throw [Microsoft.PowerShell.Commands.HttpResponseException]::new('Response status code does not indicate success.', $res)
    }
    if ($t.PSObject.Properties[$key]) { $v = $t.$key; if ($v -is [array]) { return ,$v }; return $v }
    if ($Method -eq 'Get') { return ,@() }
    return [pscustomobject]@{}
}

'@
function Run-Flow($f, [hashtable]$table, [hashtable]$envs) {
    Remove-Item -LiteralPath $calls -Force -ErrorAction SilentlyContinue
    [IO.File]::WriteAllText($routes, ($table | ConvertTo-Json -Depth 12))
    $runner = Join-Path $work 'flow.ps1'
    [IO.File]::WriteAllText($runner, $standIn + $f.Script)
    $keep = @{}
    $all = @{ GITHUB_REPOSITORY = 'ThornswoodRP/Thornswood'; GH_TOKEN = 'run-token'; TS_CALLS = $calls; TS_ROUTES = $routes } + $envs
    foreach ($k in $all.Keys) { $keep[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, [string]$all[$k]) }
    try {
        $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $out = & $pwsh.Source -NoProfile -NonInteractive -File $runner 2>&1 | Out-String; $code = $LASTEXITCODE }
        finally { $ErrorActionPreference = $old }
    } finally {
        foreach ($k in $keep.Keys) { [Environment]::SetEnvironmentVariable($k, $keep[$k]) }
    }
    $made = @()
    $asked = @()
    if (Test-Path -LiteralPath $calls) {
        $asked = @(Get-Content -LiteralPath $calls | Where-Object { $_ })
        $made = @($asked | Where-Object { $_ -notmatch '^GET ' })
    }
    return [pscustomobject]@{ Code = $code; Out = $out; Writes = $made; Asked = $asked }
}
function Ago([double]$days) { return [DateTime]::UtcNow.AddDays(-$days).ToString('yyyy-MM-ddTHH:mm:ssZ') }

try {
    # ---- expire-claims.yml ---------------------------------------------------
    $f = Read-Flow 'expire-claims.yml'
    Shape 'expire-claims.yml' $f 'issues: write'
    if ($f) {
        Yes '  it runs once a night and by hand, and on nothing else' ($f.On -match '(?m)^\s+schedule:' -and $f.On -match "cron: '\d+ \d+ \* \* \*'" -and $f.On -match '(?m)^\s+workflow_dispatch:' -and @([regex]::Matches($f.On, '(?m)^  [a-z_]+:')).Count -eq 2)
        $claim = @(@{ name = 'claimed: Claude' }, @{ name = 'area: Launcher' })
        # Who put a claim on, as the timeline's actor says (#8929): a Claude
        # session claims as Patrick's account, the worker Bots as theirs.
        $claude = @{ login = 'EvilPatrick06' }
        $workers = @{ login = 'thornswood-workers[bot]' }
        $pin = @{ login = 'thornswood-pin-robot[bot]' }
        $bramble = @{ login = 'thornswood-bramble[bot]' }
        $table = @{
            'GET /issues?state=open&per_page=100&page=1' = @(
                @{ number = 11; created_at = (Ago 30); labels = $claim },
                @{ number = 12; created_at = (Ago 30); labels = $claim },
                @{ number = 13; created_at = (Ago 30); labels = @(@{ name = 'claimed: Codex' }) },
                @{ number = 14; created_at = (Ago 30); labels = $claim },
                @{ number = 15; created_at = (Ago 30); labels = @(@{ name = 'area: Site' }) },
                @{ number = 16; created_at = (Ago 30); labels = $claim; pull_request = @{ url = 'x' } },
                @{ number = 17; created_at = (Ago 30); labels = @(@{ name = 'claimed: Claude' }, @{ name = 'claimed:GitHub' }) },
                @{ number = 18; created_at = (Ago 30); labels = @(@{ name = 'claimed: Wisp' }) },
                @{ number = 19; created_at = (Ago 30); labels = @(@{ name = 'claimed: Sprocket' }) },
                @{ number = 20; created_at = (Ago 30); labels = @(@{ name = 'claimed: Magpie' }) },
                @{ number = 21; created_at = (Ago 30); labels = @(@{ name = 'claimed: Magpie' }) },
                @{ number = 22; created_at = (Ago 30); labels = $claim },
                @{ number = 23; created_at = (Ago 30); labels = @(@{ name = 'claimed: Magpie' }) },
                @{ number = 24; created_at = (Ago 30); labels = @(@{ name = 'claimed: Magpie' }) },
                @{ number = 25; created_at = (Ago 30); labels = $claim },
                @{ number = 26; created_at = (Ago 30); labels = $claim },
                @{ number = 27; created_at = (Ago 30); labels = $claim },
                @{ number = 28; created_at = (Ago 30); labels = $claim },
                @{ number = 29; created_at = (Ago 30); labels = $claim })
            'GET /issues/11/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'commented'; created_at = (Ago 5); actor = $claude })
            'GET /issues/12/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $claude })
            'GET /issues/13/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 10); actor = $claude; label = @{ name = 'area: x' } },
                @{ event = 'labeled'; created_at = (Ago 2); actor = $claude; label = @{ name = 'claimed: Codex' } })
            'GET /issues/14/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'cross-referenced'; created_at = (Ago 8); actor = $claude; source = @{ issue = @{ number = 99; state = 'open'; updated_at = (Ago 0.2); title = 'Work on it'; body = 'Refs #12, #14'; user = $claude; pull_request = @{ url = 'x' } } } })
            'GET /issues/17/timeline?per_page=100&page=1' = @(
                @{ event = 'referenced'; created_at = (Ago 4); actor = $claude })
            # A Hermes Bot's claim (#4715): the same three days as anybody's.
            'GET /issues/18/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 5); actor = $workers; label = @{ name = 'claimed: Wisp' } })
            'GET /issues/19/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 1); actor = $workers; label = @{ name = 'claimed: Sprocket' } })
            # #8929: nothing by the claimant for 9 days, and everything since is
            # somebody else's: the pin robot's commit and open pull request
            # naming it, another issue mentioning it, Bramble's comment.
            'GET /issues/20/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'referenced'; created_at = (Ago 1); actor = $pin; commit_id = 'abc' },
                @{ event = 'cross-referenced'; created_at = (Ago 1); actor = $pin; source = @{ issue = @{ number = 78; state = 'open'; updated_at = (Ago 0.1); user = $pin; pull_request = @{ url = 'x' } } } },
                @{ event = 'cross-referenced'; created_at = (Ago 1); actor = $bramble; source = @{ issue = @{ number = 77; state = 'open'; updated_at = (Ago 0.1); user = $bramble } } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $bramble })
            # The claimant's own commit naming it, yesterday.
            'GET /issues/21/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'referenced'; created_at = (Ago 1); actor = $workers; commit_id = 'def' })
            # A Claude claim with a comment yesterday by somebody else.
            'GET /issues/22/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $workers })
            # Bramble picks for a worker: its App puts the worker's label on, and
            # the worker's own work comes from the workers account (#8941).
            'GET /issues/23/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $bramble; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'referenced'; created_at = (Ago 1); actor = $workers; commit_id = 'fed' })
            # The same claim with only Bramble's own comment since: Bramble put
            # the label on, but its comment is not the worker's work.
            'GET /issues/24/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $bramble; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $bramble })
            # #9455: a worker's claim came off and Claude claimed it 9 days ago;
            # the workers account's comment yesterday is a former claimant's.
            'GET /issues/25/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 20); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'unlabeled'; created_at = (Ago 10); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $workers })
            # An old label put on again yesterday and taken off: not a claim now.
            'GET /issues/26/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'labeled'; created_at = (Ago 1); actor = $workers; label = @{ name = 'claimed: Wisp' } },
                @{ event = 'unlabeled'; created_at = (Ago 0.9); actor = $workers; label = @{ name = 'claimed: Wisp' } })
            # The label now on went on before, by the workers, and came off; the
            # standing claim is Claude's of 9 days ago.
            'GET /issues/27/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 20); actor = $workers; label = @{ name = 'claimed: Claude' } },
                @{ event = 'unlabeled'; created_at = (Ago 15); actor = $workers; label = @{ name = 'claimed: Claude' } },
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'referenced'; created_at = (Ago 1); actor = $workers; commit_id = 'aaa' })
            # The same history with the standing claimant's own comment yesterday.
            'GET /issues/28/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 20); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'unlabeled'; created_at = (Ago 10); actor = $workers; label = @{ name = 'claimed: Magpie' } },
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'commented'; created_at = (Ago 1); actor = $claude })
            # Another thread's open pull request, by the account all Claude
            # threads share, only mentions it and is work on #290 and #30.
            'GET /issues/29/timeline?per_page=100&page=1' = @(
                @{ event = 'labeled'; created_at = (Ago 9); actor = $claude; label = @{ name = 'claimed: Claude' } },
                @{ event = 'cross-referenced'; created_at = (Ago 1); actor = $claude; source = @{ issue = @{ number = 98; state = 'open'; updated_at = (Ago 0.1); title = 'Other work'; body = 'Refs #30 and #290. Found beside #29.'; user = $claude; pull_request = @{ url = 'x' } } } })
            '404' = @('DELETE /issues/17/labels/claimed%3AGitHub')
        }
        $r = Run-Flow $f $table @{ CLAIM_DAYS = '3' }
        $w = $r.Writes
        Yes ("the run passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
        Yes '  #11, a comment 5 days ago: a comment, then its claim comes off' (
            @($w | Where-Object { $_ -like 'POST /issues/11/comments *' }).Count -eq 1 -and @($w | Where-Object { $_ -like 'DELETE /issues/11/labels/claimed%3A%20Claude *' }).Count -eq 1 -and
            [array]::IndexOf($w, @($w | Where-Object { $_ -like 'POST /issues/11/comments *' })[0]) -lt [array]::IndexOf($w, @($w | Where-Object { $_ -like 'DELETE /issues/11/*' })[0]))
        Yes '  the comment names the claim, the date and the rule' (@($w | Where-Object { $_ -like 'POST /issues/11/comments *' -and $_ -match 'claimed: Claude' -and $_ -match '#2797' -and $_ -match 'a comment' }).Count -eq 1)
        Yes '  #12, a comment yesterday: kept' (@($w | Where-Object { $_ -match '/issues/12/' }).Count -eq 0 -and $r.Out -match '#12: kept')
        Yes '  #13, claimed two days ago: kept' (@($w | Where-Object { $_ -match '/issues/13/' }).Count -eq 0)
        Yes '  #14, an open pull request naming it moved today: kept' (@($w | Where-Object { $_ -match '/issues/14/' }).Count -eq 0 -and $r.Out -match '#14: kept .*open pull request #99')
        Yes '  #15, no claim: not read at all, and #16, a pull request: passed over' (@($w | Where-Object { $_ -match '/issues/1[56]/' }).Count -eq 0)
        Yes '  #17, two claims: both asked off, one already off said and passed over' (
            @($w | Where-Object { $_ -like 'DELETE /issues/17/labels/*' }).Count -eq 2 -and $r.Out -match 'claimed:GitHub was already off')
        Yes '  #18, a Bot''s claim with nothing for 5 days: a comment, then claimed: Wisp comes off' (
            @($w | Where-Object { $_ -like 'POST /issues/18/comments *' -and $_ -match 'claimed: Wisp' }).Count -eq 1 -and @($w | Where-Object { $_ -like 'DELETE /issues/18/labels/claimed%3A%20Wisp *' }).Count -eq 1)
        Yes '  #19, a Bot claimed it yesterday: kept' (@($w | Where-Object { $_ -match '/issues/19/' }).Count -eq 0 -and $r.Out -match '#19: kept')
        Yes '  #20, only the pin robot''s commit and pull request, another issue''s mention and Bramble''s comment since a claim 9 days old: the claim comes off (#8929)' (
            @($w | Where-Object { $_ -like 'POST /issues/20/comments *' -and $_ -match 'claimed: Magpie' -and $_ -match 'the claim going on' }).Count -eq 1 -and
            @($w | Where-Object { $_ -like 'DELETE /issues/20/labels/claimed%3A%20Magpie *' }).Count -eq 1)
        Yes '  #21, the claimant''s own commit yesterday: kept' (@($w | Where-Object { $_ -match '/issues/21/' }).Count -eq 0 -and $r.Out -match '#21: kept .*a commit naming it by thornswood-workers\[bot\]')
        Yes '  #22, a comment yesterday by somebody who did not claim it: the claim comes off' (
            @($w | Where-Object { $_ -like 'DELETE /issues/22/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  #23, claimed: Magpie put on by Bramble, a workers commit yesterday: kept (#8941)' (@($w | Where-Object { $_ -match '/issues/23/' }).Count -eq 0 -and $r.Out -match '#23: kept .*a commit naming it by thornswood-workers\[bot\]')
        Yes '  #24, claimed: Magpie put on by Bramble, only Bramble''s comment since: the claim comes off' (
            @($w | Where-Object { $_ -like 'DELETE /issues/24/labels/claimed%3A%20Magpie *' }).Count -eq 1)
        Yes '  #25, a former claimant''s comment yesterday: the standing claim, 9 days old, comes off (#9455)' (
            @($w | Where-Object { $_ -like 'POST /issues/25/comments *' -and $_ -match 'the claim going on' }).Count -eq 1 -and @($w | Where-Object { $_ -like 'DELETE /issues/25/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  #26, an old label put on and taken off yesterday: the clock is the standing claim''s, which comes off' (
            @($w | Where-Object { $_ -like 'POST /issues/26/comments *' -and $_ -match 'the claim going on' }).Count -eq 1 -and @($w | Where-Object { $_ -like 'DELETE /issues/26/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  #27, the label now on once put on by the workers: their commit yesterday keeps nothing' (
            @($w | Where-Object { $_ -like 'DELETE /issues/27/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  #28, the standing claimant''s own comment yesterday after a former claim: kept' (@($w | Where-Object { $_ -match '/issues/28/' }).Count -eq 0 -and $r.Out -match '#28: kept .*a comment by EvilPatrick06')
        Yes '  #29, only mentioned by the shared account''s open pull request for other issues: the claim comes off' (
            @($w | Where-Object { $_ -like 'DELETE /issues/29/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  #12 and #14 are kept by the claimant''s own comment and open pull request' ($r.Out -match '#12: kept .*a comment by EvilPatrick06' -and $r.Out -match '#14: kept .*open pull request #99 by EvilPatrick06')
        Yes '  every write uses the run''s own token' (@($w | Where-Object { $_ -notmatch 'Bearer run-token' }).Count -eq 0)
    }

    # ---- done-on-merge.yml ---------------------------------------------------
    $f = Read-Flow 'done-on-merge.yml'
    Shape 'done-on-merge.yml' $f 'contents: read, issues: write, pull-requests: read'
    if ($f) {
        Yes '  it runs on a push to main and by hand, and on nothing else' ($f.On -match '(?m)^\s+push:\s*$' -and $f.On -match 'branches:\s*\[\s*main\s*\]' -and $f.On -match '(?m)^\s+workflow_dispatch:' -and @([regex]::Matches($f.On, '(?m)^  [a-z_]+:')).Count -eq 2)
        Yes '  with no environment and no secret since #5185 (board.yml moves the card), the commits and the merges started by hand through the environment' ($f.Text -notmatch '(?m)^\s+environment:' -and $f.Text -notmatch 'secrets\.' -and $f.Text -match [regex]::Escape('COMMITS: ${{ toJSON(github.event.commits.*.id) }}') -and $f.Text -match [regex]::Escape('MERGES: ${{ inputs.merges }}'))
        $body = "## What changed`n`nThe forge lists only what you can make. Refs #613, Refs #700.`n`nTest task for #613: Forge lists only what you can make`nServer: Main`n`n1. Open a forge.`n2. Look.`n`nWhat should happen: nothing a smith makes.`n`nTest task for #614: Closed one`n1. x`nTest task for #615: A pull request`n1. y`n`n## Checked`n`nharness`n`n" + [char]0xD83E + [char]0xDD16 + ' Generated with Claude Code'
        # Each commit's message names its pull request (#4135); the stand-in
        # answers nothing for commits/<sha>/pulls, the lookup that failed.
        $A = '0123456789abcdef0123456789abcdef01234567'; $B = 'b' * 40; $C = 'fedcba9876543210fedcba9876543210fedcba98'
        $E = 'abcdef0123456789abcdef0123456789abcdef01'; $D = 'd' * 40; $G = '9' * 40
        $table = @{
            'GET /commits/aaa' = @{ sha = $A; commit = @{ message = "Forge lists only what you can make (#3300)`n`n* the forge`n" } }
            'GET /commits/bbb' = @{ sha = $B; commit = @{ message = "Merge pull request #3300 from someone/forge`n`nnot this pull request's merge`n" } }
            'GET /commits/ccc' = @{ sha = $C; commit = @{ message = "A note on the forge (#3301)" } }
            'GET /pulls/3300' = @{ number = 3300; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $A; body = $body }
            'GET /pulls/3301' = @{ number = 3301; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $C; body = "Refs #613 only, no test task." }
            'GET /issues/613' = @{ number = 613; state = 'open'; labels = @(@{ name = 'claimed: Claude' }, @{ name = 'area: Launcher' }, @{ name = 'claimed: Wisp' }) }
            '404' = @('DELETE /issues/613/labels/claimed%3A%20Wisp')
            'GET /issues/614' = @{ number = 614; state = 'closed' }
            'GET /issues/615' = @{ number = 615; state = 'open'; pull_request = @{ url = 'x' } }
        }
        $r = Run-Flow $f $table @{ BOARD_TOKEN = 'board-token'; COMMITS = '["aaa","bbb","ccc"]' }
        $w = $r.Writes
        Yes ("the run passes (exit {0})" -f $r.Code) ($r.Code -eq 0)
        Yes '  it reads the pull request each message names, and never asks commits/<sha>/pulls (#4135)' (
            @($r.Asked | Where-Object { $_ -match '^GET /commits/[^/ ]+/pulls' }).Count -eq 0 -and @($r.Asked | Where-Object { $_ -like 'GET /pulls/3300 *' }).Count -ge 1)
        Yes '  #613 gets no label: its card follows the merged test task by itself (#5185)' (@($w | Where-Object { $_ -like 'POST /issues/613/labels *' }).Count -eq 0)
        $c = @($w | Where-Object { $_ -like 'POST /issues/613/comments *' })
        Yes '  and one comment, with the run''s token, holding the test task in a fenced block' ($c.Count -eq 1 -and $c[0] -match 'Bearer run-token' -and $c[0] -match '```\\nTest task: Forge lists only what you can make\\nServer: Main' -and $c[0] -match 'What should happen: nothing a smith makes\.\\n```')
        Yes '  every claim comes off with that comment, one already off passed over, and no other label does' (
            (@($w | Where-Object { $_ -like 'DELETE /issues/*' } | ForEach-Object { ($_ -split ' ')[1] }) -join ' ') -eq '/issues/613/labels/claimed%3A%20Claude /issues/613/labels/claimed%3A%20Wisp' -and
            [array]::IndexOf($w, $c[0]) -lt [array]::IndexOf($w, @($w | Where-Object { $_ -like 'DELETE *' })[0]))
        Yes '  the comment says the issue stays open until main runs it, not the merge (#2796, #5530)' ($c.Count -eq 1 -and $c[0] -match 'stays open' -and $c[0] -match 'The main release that carries it closes this issue once the live server runs it' -and $c[0] -match 'close-shipped\.yml' -and $c[0] -match 'Close-ShippedIssues\.ps1' -and $c[0] -notmatch 'When it is on main')
        Yes '  the block stops at the next test task, a heading and the footer' ($c.Count -eq 1 -and $c[0] -notmatch 'Closed one' -and $c[0] -notmatch 'harness' -and $c[0] -notmatch 'Generated')
        Yes '  two commits naming one pull request move it once, the one that is not its merge said and passed over' (
            $c.Count -eq 1 -and $r.Out -match ('bbb names #3300, but its merge is ' + $A + ', not ' + $B))
        Yes '  a closed issue and a pull request number are passed over, said' (@($w | Where-Object { $_ -match '/issues/61[45]/' }).Count -eq 0 -and $r.Out -match '#614, which is closed' -and $r.Out -match '#615, which is a pull request')
        Yes '  Refs with no test task moves nothing' ($r.Out -match '#3301: no test task')
        Yes '  #700, named only by Refs, is not touched' (@($w | Where-Object { $_ -match '/issues/700/' }).Count -eq 0)

        $dev = "Refs #616.`n`nTest task for #616: A forged number is refused`nServer: Dev`nBuild: dev release 20261022-070758-dev`n1. Edit the number.`nWhat should happen: refused."
        $r = Run-Flow $f @{ 'GET /commits/eee' = @{ sha = $E; commit = @{ message = "Merge pull request #3302 from magpie/dev-forge`n`nA forged number is refused" } }; 'GET /pulls/3302' = @{ number = 3302; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $E; body = $dev }; 'GET /issues/616' = @{ number = 616; state = 'open' } } @{ BOARD_TOKEN = 'board-token'; COMMITS = '["eee"]' }
        $c = @($r.Writes | Where-Object { $_ -like 'POST /issues/616/comments *' })
        Yes '  a Dev test task''s comment says the dev release that carries it writes it, and that main closes the issue (#5199, #5530)' ($c.Count -eq 1 -and $c[0] -match 'The dev release that carries it writes it on this issue with its Build: line naming that release, once dev runs it' -and $c[0] -match 'dev-test-tasks' -and $c[0] -match 'Close-ShippedIssues\.ps1 -Dev' -and $c[0] -match 'The main release that carries it closes this issue once the live server runs it, and writes this on it if nobody has' -and $c[0] -match 'Server: Dev\\nBuild: dev release')

        # Only the test task's own lines (#8127): the template's Release note
        # block, the Whose work line and a draft note under the test task were
        # copied with it and posted for testers.
        $D = 'd' * 40
        $dirty = "Refs #620.`n`nTest task for #620: The stall opens`nServer: Main`n`n1. Open your stall.`n`nWhat should happen: it opens.`n`nRelease note: Stalls open`n- Your stall opens.`n`nWhose work: mine`n`nDraft pending independent review and exact-head CI.`n`n## Before you send it"
        $r = Run-Flow $f @{ 'GET /commits/ddd' = @{ sha = $D; commit = @{ message = 'Stalls open (#3304)' } }; 'GET /pulls/3304' = @{ number = 3304; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $D; body = $dirty }; 'GET /issues/620' = @{ number = 620; state = 'open' } } @{ BOARD_TOKEN = ''; COMMITS = '["ddd"]' }
        $c = @($r.Writes | Where-Object { $_ -like 'POST /issues/620/comments *' })
        Yes ("only the test task's own lines are written, with the Release note, Whose work and draft lines under it left in the pull request (exit {0}, #8127)" -f $r.Code) ($r.Code -eq 0 -and $c.Count -eq 1 -and $c[0] -match 'Test task: The stall opens\\nServer: Main\\n\\n1\. Open your stall\.\\n\\nWhat should happen: it opens\.\\n```' -and $c[0] -notmatch 'Release note' -and $c[0] -notmatch 'Whose work' -and $c[0] -notmatch 'Draft pending')

        # A fix nobody would notice, named with Refs (#8144): the merge
        # writes the Fixed by line Close-ShippedIssues.ps1 closes the issue
        # with, and nothing for a line in an HTML comment or a fenced block,
        # a "More to come" line, or a closed issue.
        $N = '8' * 40
        $nbody = "Refs #621, #622, #623, #624, #625.`n`nNo test task for #621: nobody would notice this fix.`n`nMore to come on #622: the box step.`n`n<!-- No test task for #623: a note -->`n```````n No test task for #624: an example`n```````nNo test task for #625: nobody would notice this fix.`n`nRelease note: none"
        $ntable = @{ 'GET /commits/nnn' = @{ sha = $N; commit = @{ message = 'A quiet fix (#3305)' } }; 'GET /pulls/3305' = @{ number = 3305; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $N; body = $nbody }; 'GET /issues/621' = @{ number = 621; state = 'open'; labels = @(@{ name = 'claimed: Claude' }) }; 'GET /issues/622' = @{ number = 622; state = 'open'; labels = @(@{ name = 'claimed: Claude' }) }; 'GET /issues/625' = @{ number = 625; state = 'closed' } }
        $r = Run-Flow $f $ntable @{ BOARD_TOKEN = ''; COMMITS = '["nnn"]' }
        $c = @($r.Writes | Where-Object { $_ -like 'POST /issues/621/comments *' })
        Yes ("a ""No test task for #N"" line writes the Fixed by line the main release closes the issue with (exit {0}, #8144)" -f $r.Code) ($r.Code -eq 0 -and $c.Count -eq 1 -and $c[0] -match 'Bearer run-token' -and $c[0] -match '"Fixed by 888888888888 \(pull request #3305\)\.\\n\\nNo test task: nobody would notice this fix\.\\n')
        Yes '  its claim comes off too' (@($r.Writes | Where-Object { $_ -like 'DELETE /issues/621/labels/claimed%3A%20Claude *' }).Count -eq 1)
        Yes '  and nothing for More to come, a line in an HTML comment or a fenced block, or a closed issue' (@($r.Writes | Where-Object { $_ -match '/issues/62[2-5]/' }).Count -eq 0 -and $r.Out -match '#3305 says #625 needs no test task, which is no open issue')
        $fixedBy = @{ user = @{ login = 'github-actions[bot]' }; body = "Fixed by 888888888888 (pull request #3305).`n`nNo test task: nobody would notice this fix." }
        $r = Run-Flow $f ($ntable + @{ 'GET /issues/621/comments?per_page=100&page=1' = @($fixedBy) }) @{ BOARD_TOKEN = ''; COMMITS = '["nnn"]' }
        Yes '  and run again it writes it once' (@($r.Writes | Where-Object { $_ -match '/issues/621/' }).Count -eq 0 -and $r.Out -match '#621 already holds its Fixed by line')
        # The two lines are the ones Close-ShippedIssues.ps1 reads (#3411).
        $cs = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\release\Close-ShippedIssues.ps1'))
        Yes '  which are the Fixed by and no-task lines Close-ShippedIssues.ps1 reads' ($cs.Contains('''^Fixed by ([0-9a-fA-F]{7,40}) \(pull request #(\d+)\)\.''') -and $cs.Contains('''(?m)^No test task: nobody would notice this fix\.\s*$''') -and $f.Text.Contains("'Fixed by {0} (pull request #{1}).'") -and $f.Text.Contains("'No test task: nobody would notice this fix.'"))

        # A known issue in the pull request (#7080).
        $K = '7' * 40
        $kbody = "Refs #617, #618.`n`nKnown issue for #617: Stall lists do not open`nServer: Main`nWhat happens: the list does not open.`nWhat is being done: the fix goes out with the next engine update.`n`nKnown issue for #618: unchanged`n`nTest task for #619: Forge makes one`n1. x`n`n## Checked"
        $ktable = @{ 'GET /commits/kkk' = @{ sha = $K; commit = @{ message = 'The stall lists open (#3303)' } }; 'GET /pulls/3303' = @{ number = 3303; merged_at = (Ago 0); base = @{ ref = 'main' }; merge_commit_sha = $K; body = $kbody }; 'GET /issues/617' = @{ number = 617; state = 'open' }; 'GET /issues/618' = @{ number = 618; state = 'open' }; 'GET /issues/619' = @{ number = 619; state = 'open' } }
        $r = Run-Flow $f $ktable @{ BOARD_TOKEN = ''; COMMITS = '["kkk"]' }
        $c = @($r.Writes | Where-Object { $_ -like 'POST /issues/617/comments *' })
        Yes ("a known issue block is written on its issue as its newest Known issue: comment, as it is, with no fence or footer (exit {0}, #7080)" -f $r.Code) ($r.Code -eq 0 -and $c.Count -eq 1 -and $c[0] -match 'Known issue: Stall lists do not open\\nServer: Main\\nWhat happens: the list does not open\.\\nWhat is being done: the fix goes out with the next engine update\."' -and $c[0] -notmatch '```' -and $c[0] -notmatch 'Done on merge')
        Yes '  "unchanged" writes nothing, and the test task after it is still read' (@($r.Writes | Where-Object { $_ -match '/issues/618/' }).Count -eq 0 -and @($r.Writes | Where-Object { $_ -like 'POST /issues/619/comments *' }).Count -eq 1)
        $said = @{ user = @{ login = 'github-actions[bot]' }; body = "Known issue: Stall lists do not open`nServer: Main`nWhat happens: the list does not open.`nWhat is being done: the fix goes out with the next engine update." }
        $r = Run-Flow $f ($ktable + @{ 'GET /issues/617/comments?per_page=100&page=1' = @($said) }) @{ BOARD_TOKEN = ''; COMMITS = '["kkk"]' }
        Yes '  and run again it writes the same known issue once' (@($r.Writes | Where-Object { $_ -like 'POST /issues/617/comments *' }).Count -eq 0 -and $r.Out -match 'the known issue of #617 already says this')

        # A merge the push run missed (#1626, #3273), started by hand.
        $seen = @{ user = @{ login = 'github-actions[bot]' }; body = 'Pull request #3300 merged (0123456789ab), so this is in Done and stays open: ...' }
        $other = @{ user = @{ login = 'EvilPatrick06' }; body = 'Pull request #3300 merged (0123456789ab), moved by hand' }
        $byHand = $table + @{ 'GET /commits/aaaaaaa' = $table['GET /commits/aaa']; 'GET /commits/ccccccc' = $table['GET /commits/ccc'] }
        $r = Run-Flow $f ($byHand + @{ 'GET /issues/613/comments?per_page=100&page=1' = @($other) }) @{ BOARD_TOKEN = 'board-token'; COMMITS = '[]'; MERGES = ' aaaaaaa  ccccccc ' }
        $c = @($r.Writes | Where-Object { $_ -like 'POST /issues/613/comments *' })
        Yes ("started by hand with merges, it moves what those merges finish, like the push would have (exit {0})" -f $r.Code) ($r.Code -eq 0 -and $c.Count -eq 1 -and $c[0] -match 'Pull request #3300 merged \(0123456789ab\)' -and @($r.Writes | Where-Object { $_ -like 'POST /issues/613/labels *' }).Count -eq 0)
        Yes '  a person''s comment of the same shape does not count as done-on-merge''s' ($c.Count -eq 1)
        $r = Run-Flow $f ($byHand + @{ 'GET /issues/613/comments?per_page=100&page=1' = @($other, $seen) }) @{ BOARD_TOKEN = 'board-token'; COMMITS = '[]'; MERGES = 'aaaaaaa' }
        Yes ("  an issue already holding its done-on-merge comment is said and passed over, nothing written (exit {0})" -f $r.Code) ($r.Code -eq 0 -and @($r.Writes | Where-Object { $_ -match '/issues/613/' }).Count -eq 0 -and $r.Out -match '#613, which already holds its done-on-merge comment')
        $r = Run-Flow $f $table @{ BOARD_TOKEN = 'board-token'; COMMITS = '[]'; MERGES = 'aaaaaaa main;rm' }
        Yes ("  anything in merges that is not a commit fails the run before a call (exit {0})" -f $r.Code) ($r.Code -ne 0 -and $r.Writes.Count -eq 0 -and $r.Out -match 'is not a commit')

        $r = Run-Flow $f @{ 'GET /commits/ddd' = @{ sha = $D; commit = @{ message = 'A commit pushed straight to main' } } } @{ BOARD_TOKEN = ''; COMMITS = '["ddd"]' }
        Yes ("a push with no merged pull request behind it does nothing and passes, saying so (exit {0})" -f $r.Code) ($r.Code -eq 0 -and $r.Writes.Count -eq 0 -and $r.Out -match 'ddd: its message names no pull request')
        $r = Run-Flow $f @{ 'GET /commits/ggg' = @{ sha = $G; commit = @{ message = 'A note on the forge (#700)' } }; '404' = @('GET /pulls/700') } @{ BOARD_TOKEN = ''; COMMITS = '["ggg"]' }
        Yes ("  a message naming an issue, which is no pull request, is said and passed over (exit {0})" -f $r.Code) ($r.Code -eq 0 -and $r.Writes.Count -eq 0 -and $r.Out -match 'ggg names #700, which is no pull request')
        Yes ("  and the workflow names no board token at all (#5185)") ($f.Text -notmatch 'BOARD_TOKEN')
    }

    # ---- area-label.yml ------------------------------------------------------
    $f = Read-Flow 'area-label.yml'
    Shape 'area-label.yml' $f 'issues: write'
    if ($f) {
        Yes '  it runs when an issue is opened or a label comes off, and by hand, and on nothing else' ($f.On -match 'types:\s*\[\s*opened,\s*unlabeled\s*\]' -and $f.On -match '(?m)^\s+workflow_dispatch:' -and @([regex]::Matches($f.On, '(?m)^  [a-z_]+:')).Count -eq 2)
        Yes '  only for an issue with no area label' ($f.Text -match [regex]::Escape("!contains(join(github.event.issue.labels.*.name, '|'), 'area:')"))
        Yes '  and a label coming off counts only on an open issue, and only for an area label (#5607)' ($f.Text -match [regex]::Escape("(github.event.action != 'unlabeled' || (github.event.issue.state == 'open' && startsWith(github.event.label.name, 'area:')))"))
        Yes '  the title comes in through the environment' ($f.Text -match [regex]::Escape('TITLE: ${{ github.event.issue.title }}'))
        $cases = @(
            @{ t = 'Launcher says Steam is running when it is not'; want = 'area: Launcher' },
            @{ t = 'Turn on DNSSEC for thornswood.net'; want = 'area: triage' },
            @{ t = 'Organize the crafting tables into better categories'; want = 'area: In-game' },
            @{ t = 'Make evenings at the inn feel quieter'; want = 'area: triage' },
            @{ t = 'The bot cannot post the join card'; want = 'area: Discord' })
        foreach ($k in $cases) {
            $r = Run-Flow $f @{ 'GET /labels/area%3A%20triage' = @{ name = 'area: triage' } } @{ EVENT = 'issues'; ISSUE = '900'; TITLE = $k.t }
            Yes ("'{0}' gets {1}" -f $k.t, $k.want) ($r.Code -eq 0 -and @($r.Writes | Where-Object { $_ -like 'POST /issues/900/labels *' -and $_ -match [regex]::Escape('"' + $k.want + '"') }).Count -eq 1 -and @($r.Writes).Count -eq 1)
        }
        # #5607: the last area label taken off. The run reads the issue as it
        # is now, so the event's own title and labels are not what it goes by.
        $tri = @{ 'GET /labels/area%3A%20triage' = @{ name = 'area: triage' } }
        $now = $tri + @{ 'GET /issues/910' = @{ number = 910; state = 'open'; title = 'Unplaceable work'; body = ''; labels = @(@{ name = 'claimed: Claude' }) } }
        $r = Run-Flow $f $now @{ EVENT = 'issues'; ACTION = 'unlabeled'; ISSUE = '910'; TITLE = 'An old title about the launcher' }
        Yes ("an open issue whose last area label came off gets area: triage back, from its title as it is now (exit {0})" -f $r.Code) ($r.Code -eq 0 -and @($r.Writes).Count -eq 1 -and $r.Writes[0] -like 'POST /issues/910/labels *' -and $r.Writes[0] -match '"area: triage"')
        $now = $tri + @{ 'GET /issues/911' = @{ number = 911; state = 'open'; title = 'The bot cannot post the join card'; body = ''; labels = @() } }
        $r = Run-Flow $f $now @{ EVENT = 'issues'; ACTION = 'unlabeled'; ISSUE = '911'; TITLE = 'The bot cannot post the join card' }
        Yes '  and one whose title names an area gets that area' ($r.Code -eq 0 -and @($r.Writes).Count -eq 1 -and $r.Writes[0] -match '"area: Discord"')
        $now = $tri + @{ 'GET /issues/912' = @{ number = 912; state = 'open'; title = 'Unplaceable work'; body = ''; labels = @(@{ name = 'area: Website' }) } }
        $r = Run-Flow $f $now @{ EVENT = 'issues'; ACTION = 'unlabeled'; ISSUE = '912'; TITLE = 'Unplaceable work' }
        Yes '  a person who swapped one area for another by the time it runs is left with theirs' ($r.Code -eq 0 -and @($r.Writes).Count -eq 0 -and $r.Out -match '#912 has an area label again \(area: Website\)')
        $now = $tri + @{ 'GET /issues/913' = @{ number = 913; state = 'closed'; title = 'Unplaceable work'; body = ''; labels = @() } }
        $r = Run-Flow $f $now @{ EVENT = 'issues'; ACTION = 'unlabeled'; ISSUE = '913'; TITLE = 'Unplaceable work' }
        Yes '  and an issue closed by then is left alone' ($r.Code -eq 0 -and @($r.Writes).Count -eq 0 -and $r.Out -match '#913 is closed now')
        $r = Run-Flow $f @{ '404' = @('GET /labels/area%3A%20triage') } @{ EVENT = 'issues'; ISSUE = '901'; TITLE = 'Something nobody can place' }
        Yes 'area: triage is made when it is missing, then put on' ($r.Code -eq 0 -and $r.Writes.Count -eq 2 -and $r.Writes[0] -like 'POST /labels *' -and $r.Writes[0] -match 'area: triage' -and $r.Writes[1] -like 'POST /issues/901/labels *')
        $table = @{ 'GET /issues?state=open&per_page=100&page=1' = @(
            @{ number = 1; title = 'Voice position feed runs five times a second'; labels = @() },
            @{ number = 2; title = 'Launcher thing'; labels = @(@{ name = 'area: Launcher' }) },
            @{ number = 3; title = 'Unplaceable'; labels = @(@{ name = 'Dev Findings' }) },
            @{ number = 4; title = 'Launcher PR'; labels = @(); pull_request = @{ url = 'x' } })
            'GET /labels/area%3A%20triage' = @{ name = 'area: triage' } }
        $r = Run-Flow $f $table @{ EVENT = 'workflow_dispatch'; ISSUE = ''; TITLE = '' }
        Yes 'started by hand, every open issue with no area gets one, and the others are left alone' (
            $r.Code -eq 0 -and $r.Writes.Count -eq 2 -and @($r.Writes | Where-Object { $_ -like 'POST /issues/1/labels *' -and $_ -match 'area: Voice' }).Count -eq 1 -and @($r.Writes | Where-Object { $_ -like 'POST /issues/3/labels *' -and $_ -match 'area: triage' }).Count -eq 1)
    }
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Done
