<#
  test-9937-collection-published.ps1

      pwsh -NoProfile -File .\tests\test-9937-collection-published.ps1

  #9937: the records that follow a publish were made from its
  collection-record artifact by a person by hand, and an artifact nobody
  carried before GitHub deleted it left its revision with no published record.
  .github\workflows\collection-published.yml moves them after each publish, and
  by hand for a past run, and opens their pull request. This holds that file's
  shape (test-9937-published-records.ps1 runs the script that moves them):
    1. it starts after a Collection record run on main, and by hand with a run
       id, from main's copy, and only on main;
    2. it takes only a green collection-record.yml run on main, and its
       collection-record artifact by that run's id with this run's own token;
    3. main's New-PublishedRecords.ps1 moves the records, the commit is held
       to the ten it moves, and the pull request says when its merge publishes;
    4. the run's own token reads only; the pin robot's token is minted after
       the commit, in the engine-pin environment, and used only to push and
       open the pull request;
    5. every action is pinned by its full commit;
    6. the secrets page and the App record name it among the key's readers.

  Nothing here reaches GitHub or the network.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done { Write-Host "`n$($script:pass) passed, $($script:fail) failed"; if ($script:fail) { exit 1 }; exit 0 }

$wfPath = Join-Path $repo '.github/workflows/collection-published.yml'
Yes '.github/workflows/collection-published.yml is there' (Test-Path -LiteralPath $wfPath)
if (-not (Test-Path -LiteralPath $wfPath)) { Done }
$wf = [IO.File]::ReadAllText($wfPath).Replace("`r`n", "`n")
$code = ($wf -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n"

# 1. When it starts, and where from.
Yes '1 it starts when a Collection record run on main completes' ($code -match "(?m)^  workflow_run:\n    workflows: \[Collection record\]\n    types: \[completed\]\n    branches: \[main\]$")
Yes '1 and by hand with the id of a past run' ($code -match "(?ms)^  workflow_dispatch:\n    inputs:\n      run:\n.*?        required: true\n        type: string$")
Yes '1 and on nothing else (no push, pull_request, merge_group or schedule)' ($code -notmatch '(?m)^  (push|pull_request|pull_request_target|merge_group|schedule):')
$wfName = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo '.github/workflows/collection-record.yml')), '(?m)^name: (.+)$').Groups[1].Value.Trim()
Yes "1 the workflow it follows is collection-record.yml's own name ($wfName)" ($wfName -eq 'Collection record')
Yes '1 its one job runs only on main, and after a publish only when it ended green' ($code -match "(?m)^    if: \$\{\{ github\.ref == 'refs/heads/main' && \(github\.event_name == 'workflow_dispatch' \|\| github\.event\.workflow_run\.conclusion == 'success'\) \}\}$")
Yes '1 it checks out main and keeps no credentials' ($code -match "(?m)^        with:\n          ref: main\n          persist-credentials: false$" -and @([regex]::Matches($code, 'uses: actions/checkout@')).Count -eq 1)

# 2. Which run, and its artifact.
Yes '2 the run id is digits, or the job stops' ($code.Contains("if (`$run -notmatch '^[0-9]{1,20}$') {") -and $code.Contains('exit 1'))
Yes '2 the run must be collection-record.yml on main, green' ($code.Contains("`$r.path -ne '.github/workflows/collection-record.yml' -or `$r.head_branch -ne 'main' -or `$r.conclusion -ne 'success'"))
Yes '2 a publish that kept no artifact ends green with nothing made; a dispatch for one stops red' ($code -match "if \(\`$env:FROM_EVENT\) \{ Write-Host .*?kept=no'; exit 0 \}" -and $code.Contains('has no collection-record artifact'))
Yes '2 the artifact is downloaded by that run''s id with this run''s own token' ($code -match "(?m)^          name: collection-record\n          path: \$\{\{ runner\.temp \}\}/collection-record\n          run-id: \$\{\{ steps\.run\.outputs\.run \}\}\n          github-token: \$\{\{ github\.token \}\}$")

# 3. What is made and committed.
Yes '3 New-PublishedRecords.ps1 moves the records from the artifact folder' ($code.Contains('./scripts/release/New-PublishedRecords.ps1 -From $env:FROM -Run $env:RUN -Published $env:ENDED'))
Yes '3 records main already has open nothing' ($code.Contains('if (-not @(git status --porcelain).Count) {') -and $code.Contains("'changed=no'"))
$list = [regex]::Match($code, "(?s)\`$records = @\((.*?)\n          \)").Groups[1].Value
$held = @([regex]::Matches($list, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
$moves = @('THIRD-PARTY.md', 'docs/COLLECTION-REVISIONS.md', 'records/collection-dropped.json', 'records/collection-modlist.wabbajack', 'records/collection-page.json',
    'records/collection-permissions.json', 'records/collection-plugins.json', 'records/collection-published.json', 'records/collection.json', 'records/load-order.json')
Yes '3 the commit is held to the ten records that follow a publish' (($held -join ',') -ceq ($moves -join ',') -and $code.Contains('git diff --name-only HEAD~1 HEAD | Where-Object { $records -cnotcontains $_ }') -and $code.Contains('-or $other.Count) {'))
Yes '3 the pull request says when merging it publishes a waiting change' ($code.Contains('WAITING: ${{ steps.make.outputs.waiting }}') -and $code.Contains("if (`$env:WAITING -eq 'yes') { ""Merging this publishes on Nexus:"))
Yes '3 on a branch named for the run' ($code.Contains('git switch -c "collection-published/run-$env:RUN"') -and $code.Contains('$branch = "collection-published/run-$env:RUN"'))
Yes '3 the branch is pushed without force' ($code -notmatch 'push\s+(--force|-f)\b' -and $code -notmatch 'push origin \+')

# 4. Tokens.
Yes '4 the run''s own token reads only' ($code -match "(?m)^    permissions:\n      contents: read\n      actions: read\n    steps:$" -and -not @($code -split "`n" | Where-Object { $_ -match ':\s*write\s*$' -and $_ -notmatch '^\s+permission-(contents|pull-requests): write$' }).Count -and $code -match "(?m)^permissions:\n  contents: read$")
Yes '4 the job is in the engine-pin environment, main only' ($code -match '(?m)^    environment:\r?\n      name: engine-pin\r?\n      deployment: false\r?$')
$app = $code.IndexOf("- name: The pin robot's token")
$make = $code.IndexOf('- name: Move the records to that revision and commit them')
$push = $code.IndexOf('- name: Push it and open its pull request')
Yes '4 the pin robot''s token is minted after the commit and before the push' ($make -ge 0 -and $app -gt $make -and $push -gt $app)
Yes '4 with contents and pull requests write, nothing else' ($code -match "(?m)^          client-id: \$\{\{ vars\.PIN_APP_CLIENT_ID \}\}\n          private-key: \$\{\{ secrets\.PIN_APP_KEY \}\}\n          permission-contents: write\n          permission-pull-requests: write\n\n")
Yes '4 the only secret is PIN_APP_KEY' ((@([regex]::Matches($code, 'secrets\.\w+') | ForEach-Object { $_.Value } | Sort-Object -Unique) -join ',') -eq 'secrets.PIN_APP_KEY')
Yes '4 the App''s token is used only by the push step' (@([regex]::Matches($code, 'steps\.app\.outputs\.token')).Count -eq 1 -and $code.Substring($push).Contains('steps.app.outputs.token'))

# 5. Pins.
$uses = @([regex]::Matches($code, '(?m)^\s*(?:- )?uses: (\S+)') | ForEach-Object { $_.Groups[1].Value })
Yes ('5 every action is named by a full commit (' + $uses.Count + ')') ($uses.Count -ge 3 -and -not @($uses | Where-Object { $_ -notmatch '^[\w.-]+/[\w.-]+@[0-9a-f]{40}$' }).Count)

# 6. Who reads the key.
$secrets = [IO.File]::ReadAllText((Join-Path $repo 'docs/guide/secrets.md'))
Yes '6 docs/guide/secrets.md names collection-published.yml among the pin robot key''s readers' ($secrets -match 'PIN_APP_KEY[^\n]*collection-published\.yml')
$apps = [IO.File]::ReadAllText((Join-Path $repo 'records/github-apps.json'))
Yes '6 records/github-apps.json says what the pin robot does for it' ($apps -match '"for": "the engine pin robot[^"]*collection-published\.yml')
$table = [IO.File]::ReadAllText((Join-Path $repo 'docs/WORKFLOWS.md'))
Yes '6 docs/WORKFLOWS.md lists it' ($table.Contains('[collection-published.yml](../.github/workflows/collection-published.yml)'))

Done
