<#
  test-7548-promote-on-dev.ps1

      pwsh -NoProfile -File .\tests\test-7548-promote-on-dev.ps1

  Issue #7548. promote-main.yml started only by hand, so a build Dev ran
  reached main only when somebody remembered to start its promotion: on
  29 Nov 2026 build-1.3.146, with a tester's fix, ran on Dev at 11:08 AM MT
  and nothing was started for it. .github/workflows/promote-on-dev.yml now
  starts it when the box marks a Dev Deployment of a build Release a success.

  This takes the workflow's own step script out of the file and runs it in a
  child pwsh, with a stand-in for gh that answers from a table and writes
  down every call it is given, and the event file GitHub would write. It
  holds:
    1. a Dev Deployment of build-1.3.146, with Main on build-1.3.144 and no
       promotion of it, starts promote-main.yml on main with that tag, and
       nothing else is written;
    2. Main on that build or a newer one starts nothing;
    3. a promotion of that build started before, whatever it ended in (a
       rejected one too), starts nothing again;
    4. a newer build's promotion waiting or running starts nothing;
    5. an older automatic promotion nobody answered is cancelled before the
       new one starts, however far it got and whatever its Deployment says;
       one Patrick approved or rejected, and one somebody started by hand,
       is not; and what Main runs is found however many Deployments that
       name no build stand before it (#10106);
    6. a Deployment naming no build-1.3.<n> Release starts nothing;
    7. a read gh refuses stops the step red, starting nothing;
    8. a hotfix's success on a copy of the live server (#9810) starts its
       promotion and goes ahead of every waiting one this workflow started,
       a newer build's too; while it waits, a Dev build starts and cancels
       nothing; and once it is over, the build Dev runs is started, one that
       was cancelled for it again too, and one Patrick rejected never;
  and, from the file: it runs on deployment_status only for a success on Dev
  or Hotfix whose payload names a Release, and when promote-main.yml starts
  it after a hotfix; its concurrency group is on the job, not
  the file (#8902: a group at the top took in every deployment status, and
  the next one cancelled the Dev success waiting in it), its job holds
  actions write and deployments read and nothing else, and promote-main.yml
  still takes only
  workflow_dispatch, the only kind of run the deploy agent applies.
  Red before #7548: the workflow was not there.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$wf = Join-Path $Repo '.github/workflows/promote-on-dev.yml'
if (-not (Test-Path -LiteralPath $wf)) { Write-Host 'FAIL  .github/workflows/promote-on-dev.yml is there'; Write-Host '0 passed, 1 failed'; exit 1 }
$text = (Get-Content -Raw -LiteralPath $wf) -replace "`r`n", "`n"
$lines = $text -split "`n"

# ---- the file ---------------------------------------------------------------
$on = [regex]::Match($text, '(?ms)^on:\n(.*?)^\S').Groups[1].Value
Yes 'it starts on deployment_status, and by hand only with the promotion that is over' (($on -replace '\s', '') -match '^deployment_status:workflow_dispatch:inputs:after:description:[^:]+:?[^:]*required:true$')
$if = [regex]::Match($text, '(?ms)^    if: >-\n(.*?)\n    runs-on').Groups[1].Value
Yes '  only for a success' ($if -match "deployment_status\.state == 'success'")
Yes '  only on Dev, or a hotfix on a copy of the live server' ($if -match "\(github\.event\.deployment\.environment == 'Dev' \|\| github\.event\.deployment\.environment == 'Hotfix'\)")
Yes '  or from main, after a hotfix' ($if -match "\(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs/heads/main'\) \|\|")
Yes '  only when the payload names a Release' ($if -match "deployment\.payload\.release != ''")
$perm = [regex]::Match($text, '(?m)^    permissions:\n((?:      \S[^\n]*\n)+)').Groups[1].Value
$scopes = @($perm -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { $_.Trim() } | Sort-Object)
Yes "its job holds actions write and deployments read only ($($scopes -join ', '))" (($scopes -join ',') -eq 'actions: write,deployments: read')
Yes 'it runs no action and checks nothing out' ($text -notmatch '(?m)^\s*-?\s*uses:')
# #8902: a group at the top of the file takes in every deployment status,
# and the next one cancels the Dev success waiting in it.
Yes 'no concurrency group at the top of the file, where every deployment status would join it (#8902)' ($text -notmatch '(?m)^concurrency:')
$jobGroup = [regex]::Match($text, '(?m)^    concurrency:\n      group: (\S+)\n      cancel-in-progress: (\S+)')
Yes '  the job holds the promote-on-dev group, so only a run its if lets through waits in it' ($jobGroup.Success -and $jobGroup.Groups[1].Value -eq 'promote-on-dev')
Yes '  where none takes another''s place, a hotfix''s or a Dev build''s (#9810)' ($text -match '(?m)^      cancel-in-progress: false\n      queue: max$')
Yes '  and never cancels a run already started' ($jobGroup.Success -and $jobGroup.Groups[2].Value -eq 'false')
$pm = (Get-Content -Raw -LiteralPath (Join-Path $Repo '.github/workflows/promote-main.yml')) -replace "`r`n", "`n"
$pmOn = [regex]::Match($pm, '(?ms)^on:\n(.*?)^\S').Groups[1].Value
Yes 'promote-main.yml still takes only workflow_dispatch, the run the agent applies' ($pmOn -match 'workflow_dispatch:' -and $pmOn -notmatch 'deployment_status|push:|schedule:')
$next = [regex]::Match($pm, '(?ms)^  next:\n.*\z').Value
Yes '  and its last job starts this one after a hotfix, however that ended' ($next.Contains("if: `${{ always() && needs.check.outputs.hotfix_of != '' }}") -and $next.Contains('actions/workflows/promote-on-dev.yml/dispatches" -f ref=main -f "inputs[after]=$env:GITHUB_RUN_ID"'))
$agent = Get-Content -Raw -LiteralPath (Join-Path $Repo 'tools/DeployAgent/Agent.cs')
Yes '  and the agent still asks for a workflow_dispatch run on main' ($agent -match 'r\.HeadBranch != "main" \|\| r\.Event != "workflow_dispatch"')

# ---- the step script ----------------------------------------------------------
$at = -1
for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '^        run: \|\s*$') { $at = $i; break } }
$body = New-Object System.Collections.Generic.List[string]
for ($i = $at + 1; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*$') { $body.Add(''); continue }
    if ($lines[$i] -notmatch '^          ') { break }
    $body.Add($lines[$i].Substring(10))
}
Yes 'the step script is found' ($at -gt 0 -and $body.Count -gt 20)

$scratch = Join-Path ([IO.Path]::GetTempPath()) ("tw-7548-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $scratch | Out-Null

# The stand-in for gh: answers GETs from $env:FAKE_TABLE (path -> JSON text,
# or "!" for a refusal), and writes every call down in $env:FAKE_CALLS.
$stand = @'
function gh {
    $a = @($args)
    Add-Content -LiteralPath $env:FAKE_CALLS -Value ($a -join ' ')
    $table = Get-Content -Raw -LiteralPath $env:FAKE_TABLE | ConvertFrom-Json -AsHashtable
    if ($a[0] -eq 'api' -and $a[1] -eq '-X') { $global:LASTEXITCODE = 0; return '{}' }
    $path = [string]$a[1]
    if ($table.ContainsKey($path) -and $table[$path] -ne '!') { $global:LASTEXITCODE = 0; return [string]$table[$path] }
    $global:LASTEXITCODE = 1; return 'refused'
}
'@
$script = Join-Path $scratch 'step.ps1'
Set-Content -LiteralPath $script -Value ($stand + "`n" + ($body -join "`n")) -Encoding utf8

$R = 'ThornswoodRP/Thornswood'
function Dep([int]$id, [string]$release) { [ordered]@{ id = $id; sha = 'workflow-commit'; ref = 'main'; payload = $(if ($release) { [ordered]@{ release = $release } } else { '' }) } }
function Run-Of([int]$id, [string]$tag, [string]$status, [string]$conclusion, [string]$by) {
    [ordered]@{ id = $id; display_title = "Promote $tag to main"; status = $status; conclusion = $conclusion; html_url = "https://github.com/$R/actions/runs/$id"; head_sha = 'workflow-commit'; head_branch = 'main'; event = 'workflow_dispatch'; actor = [ordered]@{ login = $by }; triggering_actor = [ordered]@{ login = $by } }
}
# Who reviewed a run, as GitHub answers it.
function Review([string]$state, [string]$environment = 'Main') {
    @([ordered]@{ state = $state; user = [ordered]@{ login = 'EvilPatrick06' }; environments = @([ordered]@{ name = $environment }) })
}
function Case([string]$name, [string]$tag, $mainDeps, [hashtable]$statuses, $runs, [hashtable]$refuse = @{}, [hashtable]$reviews = @{}, $hotfixes = @(), [string]$environment = 'Dev', [string]$after = '', $devDeps = @()) {
    $table = @{}
    # GitHub's pages of a hundred, the last one the first that is not full.
    $byEnv = @{ Main = $mainDeps; Dev = $devDeps; Hotfix = $hotfixes }
    foreach ($channel in $byEnv.Keys) {
        for ($i = 0; ; $i++) {
            $part = @($byEnv[$channel] | Select-Object -Skip ($i * 100) -First 100)
            $table["repos/$R/deployments?environment=$channel&per_page=100&page=$($i + 1)"] = (ConvertTo-Json -InputObject $part -Depth 6 -Compress)
            if ($part.Count -lt 100) { break }
        }
    }
    foreach ($k in $statuses.Keys) {
        $status = $statuses[$k]
        if ($status -is [string]) { $status = [ordered]@{ state = $status } }
        $table["repos/$R/deployments/$k/statuses?per_page=1"] = (ConvertTo-Json -InputObject @($status) -Compress)
    }
    for ($i = 0; ; $i++) {
        $part = @($runs | Select-Object -Skip ($i * 100) -First 100)
        $table["repos/$R/actions/workflows/promote-main.yml/runs?per_page=100&page=$($i + 1)"] = (ConvertTo-Json -InputObject ([ordered]@{ workflow_runs = $part }) -Depth 6 -Compress)
        if ($part.Count -lt 100) { break }
    }
    foreach ($k in $reviews.Keys) { $table["repos/$R/actions/runs/$k/approvals"] = (ConvertTo-Json -InputObject @($reviews[$k]) -Depth 6 -Compress) }
    foreach ($k in $refuse.Keys) { $table[$k] = '!' }
    $dir = Join-Path $scratch $name
    New-Item -ItemType Directory -Path $dir | Out-Null
    $tablePath = Join-Path $dir 'table.json'
    ConvertTo-Json -InputObject $table -Depth 3 | Set-Content -LiteralPath $tablePath -Encoding utf8
    $eventPath = Join-Path $dir 'event.json'
    $of = Dep 900 $tag
    $of.environment = $environment
    ConvertTo-Json -InputObject $(if ($after) { [ordered]@{ inputs = [ordered]@{ after = $after }; ref = 'refs/heads/main' } } else { [ordered]@{ deployment = $of; deployment_status = [ordered]@{ state = 'success' } } }) -Depth 6 | Set-Content -LiteralPath $eventPath -Encoding utf8
    $calls = Join-Path $dir 'calls.txt'
    Set-Content -LiteralPath $calls -Value '' -NoNewline
    $env:FAKE_TABLE = $tablePath; $env:FAKE_CALLS = $calls
    $env:GITHUB_EVENT_PATH = $eventPath; $env:GITHUB_REPOSITORY = $R
    $env:GITHUB_STEP_SUMMARY = Join-Path $dir 'summary.md'
    $out = & pwsh -NoProfile -NonInteractive -File $script 2>&1 | Out-String
    $code = $LASTEXITCODE
    $writes = @(Get-Content -LiteralPath $calls | Where-Object { $_ -match '^api -X ' })
    [pscustomobject]@{ Out = $out; Code = $code; Writes = $writes }
}
$dispatch = "api -X POST repos/$R/actions/workflows/promote-main.yml/dispatches -f ref=main -f inputs[tag]=build-1.3.146"

try {
    $mainOld = @((Dep 11 ''), (Dep 10 'build-1.3.144'))
    $c = Case 'start' 'build-1.3.146' $mainOld @{ 10 = 'success' } @((Run-Of 1 'build-1.3.144' 'completed' 'success' 'EvilPatrick06'))
    Yes '1. Main on build-1.3.144 and no promotion of 1.3.146: promote-main.yml is started on main with it' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch)
    Yes '   and the step says so' ($c.Out -match 'Started promote-main\.yml for \*\*build-1\.3\.146\*\*')

    $c = Case 'same' 'build-1.3.146' @((Dep 10 'build-1.3.146')) @{ 10 = 'success' } @()
    Yes '2. Main runs build-1.3.146 already: nothing is started' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'Main runs build-1\.3\.146 already')
    $c = Case 'newer' 'build-1.3.146' @((Dep 10 'build-1.3.150')) @{ 10 = 'success' } @()
    Yes '   Main runs a newer build: nothing is started' ($c.Code -eq 0 -and $c.Writes.Count -eq 0)
    $noise = @(foreach ($n in 1..145) { Dep (1000 + $n) '' })
    $c = Case 'behind-waits' 'build-1.3.146' ($noise + (Dep 10 'build-1.3.150')) @{ 10 = 'success' } @()
    Yes '   and so with 145 Deployments that name no build before it (#10106)' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'Main runs build-1\.3\.150 already')
    $c = Case 'failed-main' 'build-1.3.146' @((Dep 12 'build-1.3.150'), (Dep 10 'build-1.3.144')) @{ 12 = 'failure'; 10 = 'success' } @()
    Yes '   a newer Main Deployment that failed is not what Main runs: it is started' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch)

    $c = Case 'before' 'build-1.3.146' $mainOld @{ 10 = 'success' } @((Run-Of 5 'build-1.3.146' 'completed' 'failure' 'EvilPatrick06'))
    Yes '3. a promotion of build-1.3.146 that ended (rejected) is not asked again' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'was started before')
    $c = Case 'waiting-same' 'build-1.3.146' $mainOld @{ 10 = 'success' } @((Run-Of 5 'build-1.3.146' 'waiting' '' 'thornswood-bramble[bot]'))
    Yes '   one waiting for approval is not started twice' ($c.Code -eq 0 -and $c.Writes.Count -eq 0)

    $c = Case 'newer-run' 'build-1.3.146' $mainOld @{ 10 = 'success' } @((Run-Of 6 'build-1.3.147' 'waiting' '' 'github-actions[bot]'))
    Yes '4. a newer build waiting for approval: nothing is started or cancelled' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'newer build-1\.3\.147')

    # GitHub's own Deployments for the waits, the older run's marked by the
    # box as build-1.3.276's was on 23 Dec 2026.
    $waitingMain = @((Dep 12 ''), (Dep 11 ''), (Dep 10 'build-1.3.144'))
    $said = @{ 10 = 'success'; 11 = 'failure'; 12 = 'waiting' }
    $olderManual = Run-Of 8 'build-1.3.143' 'waiting' '' 'EvilPatrick06'
    foreach ($st in 'waiting', 'queued', 'in_progress', 'pending') {
        $c = Case "cancel-$st" 'build-1.3.146' $waitingMain $said @((Run-Of 7 'build-1.3.145' $st '' 'github-actions[bot]'), $olderManual) @{} @{ 7 = @() }
        Yes "5. an older automatic promotion nobody answered is cancelled, then the new one started, while it is $st" ($c.Code -eq 0 -and $c.Writes.Count -eq 2 -and $c.Writes[0] -eq "api -X POST repos/$R/actions/runs/7/cancel" -and $c.Writes[1] -eq $dispatch)
        Yes '   one started by hand is left as it is' (-not ($c.Writes -match 'runs/8/cancel'))
    }
    $olderAutomatic = Run-Of 7 'build-1.3.145' 'queued' '' 'github-actions[bot]'
    foreach ($how in 'approved', 'rejected') {
        $c = Case "answered-$how" 'build-1.3.146' $waitingMain $said @((Run-Of 7 'build-1.3.145' 'in_progress' '' 'github-actions[bot]')) @{} @{ 7 = (Review $how) }
        Yes "   one Patrick $how is never cancelled" ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch)
    }
    $c = Case 'answered-elsewhere' 'build-1.3.146' $waitingMain $said @($olderAutomatic) @{} @{ 7 = (Review 'approved' 'gate-test') }
    Yes '   a review on another environment is no answer on Main' ($c.Code -eq 0 -and $c.Writes.Count -eq 2 -and $c.Writes[1] -eq $dispatch)
    $rerun = Run-Of 7 'build-1.3.145' 'queued' '' 'github-actions[bot]'
    $rerun.triggering_actor.login = 'EvilPatrick06'
    $c = Case 'manual-rerun' 'build-1.3.146' $waitingMain $said @($rerun)
    Yes '   a manual rerun of an automatic promotion is left alone' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch)
    $c = Case 'refused-review' 'build-1.3.146' $waitingMain $said @($olderAutomatic)
    Yes '   who reviewed it cannot be read: red, nothing cancelled or started' ($c.Code -ne 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'who reviewed promotion run 7')

    # ---- 8. a hotfix ---------------------------------------------------------
    $hf = @((Dep 40 'build-1.3.146'), (Dep 39 'build-1.3.120'))
    $newer = Run-Of 7 'build-1.3.147' 'waiting' '' 'github-actions[bot]'
    $wait7 = @{ 7 = @() }
    $c = Case 'hotfix' 'build-1.3.146' $waitingMain $said @($newer, $olderManual) @{} $wait7 $hf 'Hotfix'
    Yes '8. a hotfix goes ahead of a newer build that waits: that one is cancelled and the hotfix started' ($c.Code -eq 0 -and $c.Writes.Count -eq 2 -and $c.Writes[0] -eq "api -X POST repos/$R/actions/runs/7/cancel" -and $c.Writes[1] -eq $dispatch -and $c.Out -match 'is a hotfix and goes first')
    $c = Case 'hotfix-older' 'build-1.3.146' $waitingMain $said @($olderAutomatic) @{} $wait7 $hf 'Hotfix'
    Yes '   and of an older one' ($c.Code -eq 0 -and $c.Writes.Count -eq 2 -and $c.Writes[1] -eq $dispatch)
    $c = Case 'hotfix-newer-hotfix' 'build-1.3.146' $waitingMain $said @($newer) @{} $wait7 (@((Dep 41 'build-1.3.147')) + $hf) 'Hotfix'
    Yes '   but not of a newer hotfix' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'newer build-1\.3\.147')
    foreach ($st in 'waiting', 'in_progress', 'queued') {
        $c = Case "dev-behind-$st" 'build-1.3.150' $waitingMain $said @((Run-Of 7 'build-1.3.146' $st '' 'github-actions[bot]')) @{} $wait7 $hf
        Yes "   while a hotfix's promotion is $st, a Dev build starts and cancels nothing" ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'the hotfix build-1\.3\.146 is')
    }
    $dev150 = @((Dep 31 'build-1.3.151'), (Dep 30 'build-1.3.150'))
    $st150 = @{ 10 = 'success'; 30 = 'success'; 31 = 'in_progress' }
    $dispatch150 = $dispatch -replace '146$', '150'
    $mine = Run-Of 7 'build-1.3.146' 'in_progress' '' 'github-actions[bot]'
    $c = Case 'after' '' $mainOld $st150 @($mine) @{} @{} $hf '' '7' $dev150
    Yes '   once it is over, the build Dev runs is started, not one the box is still at' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch150)
    $c = Case 'after-waits' '' $mainOld $st150 @($mine) @{} @{} $hf '' '7' ($noise + $dev150)
    Yes '   a page of waits cannot hide the build Dev runs after a hotfix' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch150)
    $c = Case 'after-refused' '' $mainOld $st150 @($mine) @{ "repos/$R/deployments?environment=Dev&per_page=100&page=2" = $true } @{} $hf '' '7' ($noise + $dev150)
    Yes '   an unreadable later Dev page stops the check without starting anything' ($c.Code -ne 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'Deployments to Dev')
    $history = @(foreach ($n in 1..100) { Run-Of (200 + $n) "build-1.3.$n" 'completed' 'success' 'github-actions[bot]' })
    $c = Case 'old-rejection' '' $mainOld $st150 ($history + (Run-Of 6 'build-1.3.150' 'completed' 'failure' 'github-actions[bot]')) @{} @{} $hf '' '7' $dev150
    Yes '   a rejected promotion on a later page is never requested again' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'was started before')
    $c = Case 'older-hotfix' 'build-1.3.150' $mainOld $st150 @($mine) @{} $wait7 ($noise + $hf)
    Yes '   a waiting hotfix on a later page keeps its place' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'the hotfix build-1\.3\.146 is')
    $c = Case 'refused-next' 'build-1.3.150' $mainOld $st150 (@($olderAutomatic) + $history) @{ "repos/$R/actions/workflows/promote-main.yml/runs?per_page=100&page=2" = $true } $wait7 $hf
    Yes '   an unreadable later promotion page stops before even the first cancellation' ($c.Code -ne 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'runs of promote-main.yml')
    $overlap = $history[0..98] + @($olderAutomatic, $olderAutomatic)
    $c = Case 'page-moved' 'build-1.3.150' $mainOld $st150 $overlap @{} $wait7 $hf
    Yes '   a promotion seen on both sides of a moving page boundary is cancelled only once' ($c.Code -eq 0 -and $c.Writes.Count -eq 2 -and $c.Writes[0] -eq "api -X POST repos/$R/actions/runs/7/cancel" -and $c.Writes[1] -eq $dispatch150)
    $c = Case 'after-cancelled' '' $mainOld $st150 @($mine, (Run-Of 6 'build-1.3.150' 'completed' 'cancelled' 'github-actions[bot]')) @{} @{} $hf '' '7' $dev150
    Yes '   again too when it was cancelled for the hotfix' ($c.Code -eq 0 -and $c.Writes.Count -eq 1 -and $c.Writes[0] -eq $dispatch150)
    $c = Case 'after-rejected' '' $mainOld $st150 @($mine, (Run-Of 6 'build-1.3.150' 'completed' 'failure' 'github-actions[bot]')) @{} @{} $hf '' '7' $dev150
    Yes '   and never when Patrick rejected it' ($c.Code -eq 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'was started before')
    $c = Case 'after-another' '' $mainOld $st150 @($mine, (Run-Of 8 'build-1.3.152' 'queued' '' 'github-actions[bot]')) @{} @{} (@((Dep 41 'build-1.3.152')) + $hf) '' '7' $dev150
    Yes '   nor while another hotfix''s promotion is not over' ($c.Code -eq 0 -and $c.Writes.Count -eq 0)
    $c = Case 'after-nothing-owed' '' @((Dep 10 'build-1.3.150')) $st150 @($mine) @{} @{} $hf '' '7' $dev150
    Yes '   nor when Main has it' ($c.Code -eq 0 -and $c.Writes.Count -eq 0)

    $c = Case 'odd-tag' 'build-20261103.2' $mainOld @{ 10 = 'success' } @()
    Yes '6. a Deployment of no build-1.3.<n> Release starts nothing' ($c.Code -eq 0 -and $c.Writes.Count -eq 0)

    $c = Case 'refused' 'build-1.3.146' $mainOld @{ 10 = 'success' } @() @{ "repos/$R/actions/workflows/promote-main.yml/runs?per_page=100&page=1" = $true }
    Yes '7. the runs cannot be read: the step is red and starts nothing' ($c.Code -ne 0 -and $c.Writes.Count -eq 0 -and $c.Out -match 'could not be read')
    $c = Case 'refused-main' 'build-1.3.146' $mainOld @{ 10 = 'success' } @() @{ "repos/$R/deployments?environment=Main&per_page=100&page=1" = $true }
    Yes '   the Main Deployments cannot be read: red, nothing started' ($c.Code -ne 0 -and $c.Writes.Count -eq 0)
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail -gt 0) { exit 1 }
