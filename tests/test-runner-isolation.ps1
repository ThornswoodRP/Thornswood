# tests\test-runner-isolation.ps1
# Issue #2161. Offline: scripts\vps\Check-RunnerIsolation.ps1 against made-up
# runner facts and the repository's own workflows, and the ACL reading in
# scripts\vps\Get-RunnerFacts.ps1 against stand-in rules. Nothing reaches the
# VPS or GitHub. From #3550 to #4033 it also held every job of the real
# workflows that could land on the signing runner to main's code; no runner
# of the box signs since #4013, so the check and its cases went.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
# What this runs, every machine runs in PowerShell 7 since #5356, the box
# included, and this harness runs in it too.
$boxPs = Get-BoxPowerShell
$repo = Split-Path -Parent $PSScriptRoot
$check = Join-Path $repo 'scripts\vps\Check-RunnerIsolation.ps1'
$collector = Join-Path $repo 'scripts\vps\Get-RunnerFacts.ps1'
$pass = 0; $fail = 0
function T([bool]$ok, [string]$what) { if ($ok) { Write-Host "PASS  $what"; $script:pass++ } else { Write-Host "FAIL  $what"; $script:fail++ } }

foreach ($s in $check, $collector) {
    $errs = $null; [void][Management.Automation.Language.Parser]::ParseFile($s, [ref]$null, [ref]$errs)
    T ($errs.Count -eq 0) ((Split-Path -Leaf $s) + ' parses')
}
$craw = Get-Content -LiteralPath $collector -Raw
# #4286: the collector reads every path the record holds runners away from;
# one it is not asked for comes back unchecked, which the check counts as a risk.
$rec = Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw | ConvertFrom-Json
$pathsParam = [Management.Automation.Language.Parser]::ParseFile($collector, [ref]$null, [ref]$null).ParamBlock.Parameters | Where-Object { $_.Name.VariablePath.UserPath -eq 'Paths' }
$collected = @($pathsParam.DefaultValue.SafeGetValue())
$uncollected = @(@($rec.noReach) + @($rec.writeOnly) | Where-Object { $collected -notcontains $_ })
T (-not $uncollected.Count) ('the collector reads every path in records\runner-isolation.json' + $(if ($uncollected.Count) { ', not ' + ($uncollected -join ', ') } else { '' }))
T ($craw -match "function Get-RunnerFacts \{\s*\`$ErrorActionPreference = 'Stop'") 'the collector stops on a read that fails instead of printing it as empty (#4286)'
T ($craw -notmatch '(?m)^\s*[^#\n]*\b(Set-|Remove-|New-Item|Stop-|Start-|Restart-|Register-|Unregister-|Disable-|Enable-|Add-LocalGroupMember|icacls)\w*') 'the collector calls nothing that changes anything'
T ($craw -notmatch 'Get-Content') 'the collector reads no file contents'
$xraw = Get-Content -LiteralPath $check -Raw
T ($xraw -notmatch 'gh api[^\n]*( -X | --method | -f | --field | -F )|gh (issue|pr|label) ') 'the check only ever GETs from GitHub and files nothing'

# ---- ACL reading ----------------------------------------------------------
. $collector -Define
$R = [int][Security.AccessControl.FileSystemRights]'ReadAndExecute'
$W = [int][Security.AccessControl.FileSystemRights]'Write'
$acct = 'S-1-5-21-1-2-3-1001'; $users = 'S-1-5-32-545'
$sids = @($acct, $users, 'S-1-1-0', 'S-1-5-11', 'S-1-5-6')
$x = Get-AclReach @(@{ Sid = $users; Type = 'Allow'; Rights = $R }) $sids
T ($x.read -and -not $x.write) 'read through the Users group is read'
$x = Get-AclReach @(@{ Sid = $users; Type = 'Allow'; Rights = $R }, @{ Sid = $acct; Type = 'Deny'; Rights = $R -bor $W }) $sids
T (-not $x.read -and -not $x.write -and $x.denied) 'a deny on the account beats an allow through a group'
$x = Get-AclReach @(@{ Sid = $acct; Type = 'Allow'; Rights = $W }) $sids
T ($x.write -and -not $x.read) 'write without read is write only (Dumps)'
$x = Get-AclReach @(@{ Sid = 'S-1-5-32-544'; Type = 'Allow'; Rights = $R -bor $W }) $sids
T (-not $x.read -and -not $x.write) 'Administrators only is no reach'

# ---- comparison -------------------------------------------------------------
# Two box runners, as a records\*-runners.json numbers them.
function Reach {
    $reach = [ordered]@{}
    foreach ($p in $rec.noReach) { $reach[$p] = [ordered]@{ read = $false; write = $false; denied = $true } }
    $reach['C:\Thornswood-Dumps'] = [ordered]@{ read = $false; write = $true; denied = $false }
    $reach
}
function Facts {
    [ordered]@{
        runner = [ordered]@{ takenUtc = '2026-10-11T12:00:00Z'; host = 'STANDIN'; machineEnvNames = @('THORNSWOOD_SITE')
            runners = @(foreach ($n in 1, 2) {
                $sfx = $(if ($n -gt 1) { '' + $n } else { '' })
                [ordered]@{ service = 'actions.runner.X.thornswood-vps' + $(if ($sfx) { '-' + $sfx } else { '' }); account = 'thornswood-runner' + $sfx; sid = 'S-1-5-21-1-2-3-100' + $n; state = 'Running'
                    groups = @('Users', 'GITHUB_ActionsRunner_G1'); groupsUnread = @(); root = 'C:\Thornswood-Runner' + $sfx; hasCredentials = $true; workFolders = 3
                    tempLeftFiles = 0; tempOldestHours = 0; firewallRules = 12; reach = (Reach) }
            }) }
        prod = [ordered]@{ listeners = @(@{ proto = 'tcp'; address = '127.0.0.1'; port = 3001; process = 'node' }) }
        github = [ordered]@{ private = $true; forkPr = @{ run_workflows_from_fork_pull_requests = $false }; workflowToken = @{ default_workflow_permissions = 'read' }
            runners = @(@{ name = 'thornswood-vps'; labels = @('self-hosted', 'thornswood-vps') }); collaborators = 3 }
    }
}
# The repository as it is since 30 Oct 2026 and as the record says it should
# be (#3721, #5111): public, with no self-hosted runner registered to it.
function Now { $f = Facts; $f.github.private = $false; $f.github.runners = @(); $f }
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('runner-iso-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null
$wfOk = Join-Path $scratch 'wf'; New-Item -ItemType Directory -Path $wfOk | Out-Null
Set-Content (Join-Path $wfOk 'build.yml') "on:`n  pull_request:`n  push:`npermissions:`n  contents: read`njobs:`n  a:`n    runs-on: [self-hosted, Windows, thornswood-pr]`n"
Set-Content (Join-Path $wfOk 'nightly.yml') "on:`n  schedule:`npermissions:`n  contents: read`njobs:`n  a:`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
function Run($facts, [string]$wf) {
    $fp = Join-Path $scratch 'facts.json'; $rp = Join-Path $scratch 'report.md'
    Remove-Item $rp -EA SilentlyContinue
    $facts | ConvertTo-Json -Depth 8 | Set-Content $fp -Encoding utf8
    $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $check, '-Facts', $fp, '-Report', $rp, '-Strict')
    if ($wf) { $a += @('-Workflows', $wf) }
    $o = & $boxPs @a 2>&1 | Out-String
    @{ Code = $LASTEXITCODE; Out = $o; Report = $(if (Test-Path $rp) { Get-Content $rp -Raw } else { '' }) }
}
try {
    $x = Run (Now) $wfOk
    T ($x.Code -eq 0) 'a locked runner, a public repository with no runner of its own, and no pull request on the production label: nothing at risk'
    T ($x.Report -match 'loopback \| tcp 3001') 'loopback services every local account can reach are listed from the #2165 facts'
    T ($x.Report -match "not Windows' effective access") 'the report says rights come from reading ACLs'

    # The real workflows: no pull request job is on the production label
    # without the same-repository condition, read job by job (#3550). And no
    # row is about a signing runner, since there is none (#4033).
    $x = Run (Facts) ''
    T ($x.Out -notmatch 'RISK  workflow \S+ runs on') 'no real workflow runs a pull request on the production runners without the same-repository condition'
    T ($x.Report -notmatch 'signing runner') 'no row is about a signing runner, since no runner of the box signs (#4033)'
    # Since #4983 no real workflow asks for a runner of the box at all: the
    # pull request build has no VPS fallback, and anything anyone can start
    # on a public repository (#3685), opening or closing their own issue, is
    # on GitHub's runner.
    T ($x.Out -notmatch 'RISK  workflow build-pr\.yml runs on' -and $x.Report -match '\| workflow \| build-pr\.yml runs on \|[^\n]*triggers pull_request,merge_group,workflow_dispatch \|' -and $x.Report -notmatch '\| workflow \| build-pr\.yml runs on \|[^\n]*; on thornswood') 'the real build-pr.yml is not on the production label at all, and the check says ok (#4983)'
    foreach ($n in 'area-label.yml', 'drop-claims.yml') {
        T ($x.Out -notmatch ('RISK  workflow ' + [regex]::Escape($n) + ' started by anyone') -and $x.Report -match ('\| workflow \| ' + [regex]::Escape($n) + ' started by anyone \|[^\n]*; not on thornswood-vps[^\n]*\| ok \|')) "the real $n is not on the production label, and the check says ok"
    }
    $wfIs = Join-Path $scratch 'wfis'; New-Item -ItemType Directory -Path $wfIs | Out-Null
    Set-Content (Join-Path $wfIs 'label.yml') "on:`n  issues:`n    types: [opened]`npermissions:`n  issues: write`njobs:`n  a:`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfIs
    T ($x.Out -match 'RISK  workflow label\.yml started by anyone') 'an issue job always on the production label is a risk, even while private'
    Set-Content (Join-Path $wfIs 'label.yml') "on:`n  issue_comment:`npermissions:`n  issues: write`njobs:`n  a:`n    runs-on: `${{ github.event.repository.private && fromJSON('[`"self-hosted`", `"Windows`", `"thornswood-vps`"]') || 'ubuntu-latest' }}`n  b:`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfIs
    T ($x.Out -match 'RISK  workflow label\.yml started by anyone') '  and one job left on it beside one that picks it only while private is still a risk'
    # A choice between two runners named outright is either of them (#5292).
    Set-Content (Join-Path $wfIs 'label.yml') "on:`n  issue_comment:`npermissions:`n  issues: write`njobs:`n  a:`n    runs-on: `${{ needs.pick.outputs.launcher == 'false' && 'ubuntu-24.04-arm' || 'windows-latest' }}`n"
    $x = Run (Facts) $wfIs
    T ($x.Out -notmatch 'RISK  workflow label\.yml started by anyone' -and $x.Report -match '\| workflow \| label\.yml started by anyone \|[^\n]*; not on thornswood-vps[^\n]*\| ok \|') '  a job that picks one of two hosted runners by name is on neither of the box''s (#5292)'
    Set-Content (Join-Path $wfIs 'label.yml') "on:`n  issue_comment:`npermissions:`n  issues: write`njobs:`n  a:`n    runs-on: `${{ github.event.comment.body == 'x' && 'thornswood-vps' || 'ubuntu-latest' }}`n"
    $x = Run (Facts) $wfIs
    T ($x.Out -match 'RISK  workflow label\.yml started by anyone') '  and one whose choice names the production label is a risk'
    Set-Content (Join-Path $wfIs 'label.yml') "on:`n  issue_comment:`npermissions:`n  issues: write`njobs:`n  a:`n    runs-on: `${{ github.event.repository.private && fromJSON('[`"self-hosted`", `"Windows`", `"thornswood-vps`"]') || 'ubuntu-latest' }}`n"
    $x = Run (Facts) $wfIs
    T ($x.Out -notmatch 'RISK  workflow label\.yml started by anyone') '  a job that picks it only while private is not'
    $pub = Facts; $pub.github.private = $false
    $x = Run $pub $wfIs
    T ($x.Out -notmatch 'RISK  workflow label\.yml started by anyone') '  and stays not a risk once public, since it then runs on GitHub'

    # Once public, the same-repository condition is no guard: a fork's pull
    # request carries its own workflow files (#3685). The real build-pr.yml
    # falls back to the box's build runners (the build label, since 26 Oct
    # 2026 without the VPS label, and since #4010 the pull request build label,
    # which runner 2 on the box carries), so a public repository shows it as a
    # risk until that fallback is gone.
    $x = Run $pub ''
    $bp = [IO.File]::ReadAllText((Join-Path $repo '.github\workflows\build-pr.yml'))
    if ($bp -match 'runs-on:[^\n]*\bthornswood-(vps|build|pr-build)\b') {
        T ($x.Out -match 'RISK  workflow build-pr\.yml runs on: expected not thornswood-vps for untrusted code, found [^\n]*the repository is public') 'a public repository with a runner and a pull request job on the production label is a risk, condition or not'
    } else {
        T ($x.Out -notmatch 'RISK  workflow build-pr\.yml runs on') 'build-pr.yml has no job on the production label, so a public repository is safe from it'
    }
    T ($x.Out -match 'RISK  github self-hosted runners on a public repository: expected none, found 1') '  and a public repository with any self-hosted runner registered is a risk'
    # Patrick's A of 26 Oct 2026: on the day it goes public the runners move
    # to the private ops repository, and then nothing here can reach them.
    $gone = Facts; $gone.github.private = $false; $gone.github.runners = @()
    $x = Run $gone ''
    T ($x.Out -notmatch 'RISK  workflow [^\n]* runs on' -and $x.Out -notmatch 'RISK  workflow [^\n]* started by anyone' -and $x.Out -notmatch 'RISK  github self-hosted runners') 'once public with the runners moved off, no real workflow is a risk'

    # A pull request on the production label without the same-repository
    # condition is a risk; with it, it is not.
    $wfPr = Join-Path $scratch 'wfpr'; New-Item -ItemType Directory -Path $wfPr | Out-Null
    Set-Content (Join-Path $wfPr 'build-pr.yml') "on:`n  pull_request:`npermissions:`n  contents: read`njobs:`n  a:`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfPr
    T ($x.Out -match 'RISK  workflow build-pr\.yml runs on') 'a pull request job on the production label with no same-repository condition is a risk'
    Set-Content (Join-Path $wfPr 'build-pr.yml') "on:`n  pull_request:`npermissions:`n  contents: read`njobs:`n  a:`n    if: `${{ github.event.pull_request.head.repo.full_name == github.repository }}`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfPr
    T ($x.Out -notmatch 'RISK  workflow build-pr\.yml runs on') 'the same job limited to this repository is not'
    Set-Content (Join-Path $wfPr 'build-pr.yml') "on:`n  pull_request_target:`npermissions:`n  contents: read`njobs:`n  a:`n    if: `${{ github.event.pull_request.head.repo.full_name == github.repository }}`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfPr
    T ($x.Out -match 'RISK  workflow build-pr\.yml runs on') 'pull_request_target on the production label stays a risk, condition or not'
    # #5296: the merge queue runs a queued pull request's code, a fork's too.
    Set-Content (Join-Path $wfPr 'build-pr.yml') "on:`n  merge_group:`npermissions:`n  contents: read`njobs:`n  a:`n    if: `${{ github.event.pull_request.head.repo.full_name == github.repository }}`n    runs-on: [self-hosted, Windows, thornswood-vps]`n"
    $x = Run (Facts) $wfPr
    T ($x.Out -match 'RISK  workflow build-pr\.yml runs on') 'merge_group on the production label is a risk too, condition or not (#5296)'
    # Two pull request jobs on the production label, one limited to this
    # repository: the other is still a risk (#3550, the condition used to be
    # matched against the whole file).
    Set-Content (Join-Path $wfPr 'build-pr.yml') "on:`n  pull_request:`npermissions:`n  contents: read`njobs:`n  a:`n    if: `${{ github.event.pull_request.head.repo.full_name == github.repository }}`n    runs-on: [self-hosted, Windows, thornswood-vps, thornswood-build]`n  b:`n    runs-on: [self-hosted, Windows, thornswood-vps, thornswood-build]`n"
    $x = Run (Facts) $wfPr
    T ($x.Out -match 'RISK  workflow build-pr\.yml runs on') 'one job limited to this repository does not cover the job beside it'

    # ---- pull_request_target (#5111) ----------------------------------------
    # The record names two workflows that may use it and the limits each keeps
    # to. The real two are read here as they are, then copies of them with one
    # limit broken at a time, then other workflows on the event.
    $x = Run (Now) ''
    $bells = 'pr-events.yml', 'pr-dropped.yml'
    foreach ($n in $bells) {
        T ($x.Report -match ('\| workflow \| ' + [regex]::Escape($n) + ' pull_request_target \|[^\n]*\| used, named in the record and within its limits \| ok \|')) "the real $n may run on pull_request_target"
    }
    T ($x.Code -eq 0 -and $x.Out -match ', 0 risk') ('  and with the facts as they should be, the real workflows leave no risk at all' + $(if ($x.Code) { ': ' + $x.Out } else { '' }))
    $wfT = Join-Path $scratch 'wftarget'; New-Item -ItemType Directory -Path $wfT | Out-Null
    $real = @{}
    foreach ($n in $bells) { $real[$n] = [IO.File]::ReadAllText((Join-Path (Join-Path $repo '.github') (Join-Path 'workflows' $n))) -replace "`r`n", "`n" }
    $job = "    timeout-minutes: 2`n"; $step = "    steps:`n"; $envAt = "        env:`n"; $runAt = "        run: |`n"
    $breaks = @(
        @('runs on no other event', 'a second event', "  pull_request_target:`n", "  push:`n  pull_request_target:`n"),
        @('runs on no other event', 'a second event after it', "permissions: {}`n", "  push:`npermissions: {}`n"),
        @('has no permission', 'a permission for the whole file', "permissions: {}`n", "permissions: read-all`n"),
        @('has no permission', 'no permissions line, so the default ones', "permissions: {}`n", ''),
        @('has no permission', 'a permission for the job', $job, ($job + "    permissions:`n      contents: write`n")),
        @('has no checkout', 'a checkout in its script', $runAt, ($runAt + "          git checkout main`n")),
        @('runs no action', 'an action', $step, ($step + "      - uses: some/thing@v1`n")),
        @('names no secret', 'a secret', $envAt, ($envAt + "          X: `${{ secrets.X }}`n")),
        @('names no secret', 'a secret named in brackets', $envAt, ($envAt + "          X: `${{ secrets['X'] }}`n")),
        @('names no token', 'the token of the run', $envAt, ($envAt + "          X: `${{ github.token }}`n")),
        @('names no token', 'the whole github object, which holds it', $envAt, ($envAt + "          X: `${{ toJSON(github) }}`n")),
        @('names no environment', 'an environment', $job, ($job + "    environment: watch`n")),
        @('pastes nothing of the event into a script', 'the title in its script', $runAt, ($runAt + "          echo `${{ github.event.pull_request.title }}`n")),
        @('pastes nothing of the event into a script', 'the title in a comment of its script', $runAt, ($runAt + "`n          # `${{ github.event.pull_request.title }}`n"))
    )
    foreach ($b in $breaks) {
        $changed = $true
        foreach ($n in $bells) {
            $now = $real[$n].Replace($b[2], $b[3])
            if ($now -ceq $real[$n]) { $changed = $false }
            [IO.File]::WriteAllText((Join-Path $wfT $n), $now)
        }
        $x = Run (Now) $wfT
        $only = @($bells | Where-Object { $x.Out -match ('RISK  workflow ' + [regex]::Escape($_) + ' pull_request_target: [^\n]*, found used: not true that it ' + [regex]::Escape($b[0]) + '\s*(\r?\n|$)') })
        T ($changed -and $only.Count -eq 2) ('  with ' + $b[1] + ', each of the two is a risk for that alone' + $(if ($only.Count -ne 2) { ': ' + $x.Out } else { '' }))
    }
    # Windows line ends change nothing.
    foreach ($n in $bells) { [IO.File]::WriteAllText((Join-Path $wfT $n), $real[$n].Replace("`n", "`r`n")) }
    $x = Run (Now) $wfT
    T ($x.Code -eq 0) '  and unchanged but for Windows line ends, neither is'
    # The same harmless text under another name, however the event is written.
    $third = $real['pr-dropped.yml']
    $on = "on:`n  pull_request_target:`n    types: [closed]`n"
    foreach ($o in @(
            @('third.yml', $on, 'a third workflow'), @('third.yaml', $on, 'one ending in .yaml'), @('PR-Events.yml', $on, 'one whose name differs only in case'),
            @('third.yml', "on: pull_request_target`n", 'one with the event on the same line'), @('third.yml', "on: [push, pull_request_target]`n", 'one with it in a list'),
            @('third.yml', "on:`n  - pull_request_target`n", 'one with it in a list of lines'), @('third.yml', "`"on`":`n  `"pull_request_target`":`n", 'one with it in quotes'))) {
        $wfO = Join-Path $scratch ('wfother-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $wfO | Out-Null
        [IO.File]::WriteAllText((Join-Path $wfO $o[0]), $third.Replace($on, $o[1]))
        $x = Run (Now) $wfO
        T ($third.Contains($on) -and $x.Out -match ('RISK  workflow ' + [regex]::Escape($o[0]) + ' pull_request_target: [^\n]*, found used: the record does not name it')) ('  ' + $o[2] + ' is a risk, though it keeps to every limit')
    }
    # A record that names a workflow and gives no limits allows nothing.
    $r3 = Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw | ConvertFrom-Json
    $r3.pullRequestTarget.limits = @()
    $rp3 = Join-Path $scratch 'rec3.json'; $r3 | ConvertTo-Json -Depth 6 | Set-Content $rp3 -Encoding utf8
    $fp3 = Join-Path $scratch 'f3.json'; Now | ConvertTo-Json -Depth 8 | Set-Content $fp3 -Encoding utf8
    $o = & $boxPs -NoProfile -ExecutionPolicy Bypass -File $check -Facts $fp3 -Record $rp3 -Workflows $wfT -Strict 2>&1 | Out-String
    T ($LASTEXITCODE -eq 1 -and $o -match 'RISK  workflow pr-events\.yml pull_request_target: [^\n]*the record gives no limits') '  and a record with no limits allows neither of the two'

    # ---- the environments counted as main only (#3550) ---------------------
    $g = Facts
    $g.github.environments = @([ordered]@{ name = 'board'; policy = 'custom'; refs = @('branch:main') }, [ordered]@{ name = 'desk'; policy = 'any'; refs = @() })
    $x = Run $g $wfOk
    T ($x.Out -match 'RISK  github environment desk admits' -and $x.Out -notmatch 'RISK  github environment board') 'an environment the record counts as main only that GitHub says lets in other refs is a risk'
    # One GitHub does not have says so, not that it admits any branch (#5111).
    $g.github.environments = @([ordered]@{ name = 'board'; policy = 'custom'; refs = @('branch:main') }, [ordered]@{ name = 'notices'; policy = 'missing'; refs = @() })
    $x = Run $g $wfOk
    T ($x.Out -match 'RISK  github environment notices admits: expected main only [^\n]*found missing: GitHub has no environment of that name here' -and $x.Out -notmatch 'environment notices admits[^\n]*found any') '  and one GitHub does not have is a risk that says it is missing'

    # How -Collect reads an environment, with a stand-in gh: the 404 GitHub
    # gives for one it does not have is missing, any other failure stops the
    # collection (#4286), and a custom policy lists its refs.
    $ast = [Management.Automation.Language.Parser]::ParseFile($check, [ref]$null, [ref]$null)
    $fdef = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-EnvironmentPolicy' }, $true)
    T ([bool]$fdef) 'the check reads an environment through Read-EnvironmentPolicy'
    if ($fdef) {
        . ([scriptblock]::Create($fdef.Extent.Text))
        function gh {
            $u = [string]$args[1]
            if ($u -match '/environments/gone$') { '{"message":"Not Found","status":"404"}'; Write-Error -ErrorAction Continue 'gh: Not Found (HTTP 404)'; $global:LASTEXITCODE = 1; return }
            if ($u -match '/environments/down$') { '{"message":"Server Error","status":"502"}'; Write-Error -ErrorAction Continue 'gh: Server Error (HTTP 502)'; $global:LASTEXITCODE = 1; return }
            if ($u -match '/environments/main$') { '{"name":"main","deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'; $global:LASTEXITCODE = 0; return }
            if ($u -match '/environments/main/deployment-branch-policies$') { '{"branch_policies":[{"type":"branch","name":"main"}]}'; $global:LASTEXITCODE = 0; return }
            if ($u -match '/environments/open$') { '{"name":"open","deployment_branch_policy":null}'; $global:LASTEXITCODE = 0; return }
            throw "the stand-in gh was asked for $u"
        }
        $m = Read-EnvironmentPolicy 'o/r' 'gone'
        T ($m.policy -eq 'missing') ('  a 404 is missing (' + $m.policy + ')')
        $m = Read-EnvironmentPolicy 'o/r' 'open'
        T ($m.policy -eq 'any') ('  one with no policy admits any (' + $m.policy + ')')
        $m = Read-EnvironmentPolicy 'o/r' 'main'
        T ($m.policy -eq 'custom' -and (@($m.refs) -join ',') -eq 'branch:main') ('  a custom one lists its refs (' + $m.policy + ': ' + (@($m.refs) -join ',') + ')')
        $threw = $null
        try { $null = Read-EnvironmentPolicy 'o/r' 'down' } catch { $threw = $_.Exception.Message }
        T ($threw -match 'GitHub did not say what environment down admits') '  and any other failure stops the collection'
        Remove-Item Function:\gh
    }
    T (-not (Test-Path -LiteralPath (Join-Path (Join-Path $repo 'records') 'sign-runners.json'))) 'records\sign-runners.json is gone: no runner of the box signs (#4033)'

    $rec0 = Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw | ConvertFrom-Json
    T ([string]$rec0.decision -match 'GitHub-hosted' -and [string]$rec0.decision -match '11 Oct 2026' -and [string]$rec0.decision -match 'outbound' -and [string]$rec0.decision -notmatch 'residual') 'the record carries the decision'

    $b = Facts; $ru = $b.runner.runners[0]
    $ru.groups = @('Users', 'Administrators')
    $ru.reach['C:\Thornswood-Docs\config.json'] = [ordered]@{ read = $true; write = $false; denied = $false }
    $ru.reach['C:\Thornswood-Dumps'] = [ordered]@{ read = $true; write = $true; denied = $false }
    $ru.tempLeftFiles = 4; $ru.tempOldestHours = 50; $ru.firewallRules = 0
    $b.runner.machineEnvNames = @('GH_TOKEN')
    $b.github.private = $false; $b.github.forkPr.run_workflows_from_fork_pull_requests = $true; $b.github.workflowToken.default_workflow_permissions = 'write'
    $x = Run $b $wfOk
    T ($x.Code -eq 1) 'with -Strict, any risk fails'
    T ($x.Out -match 'RISK  account thornswood-runner groups') 'a runner in Administrators is a risk'
    T ($x.Out -match 'RISK  reach thornswood-runner C:\\Thornswood-Docs\\config\.json: expected no read, no write, found read=True') 'a runner that can read the site config is a risk'
    T ($x.Out -match 'RISK  reach thornswood-runner C:\\Thornswood-Dumps: expected write, no read') 'a runner that can read crash dumps is a risk'
    T ($x.Out -match 'RISK  cleanup thornswood-runner') 'files left in _work\_temp past the limit are a risk'
    T ($x.Out -match 'RISK  network thornswood-runner outbound') 'no outbound limit on a runner account is a risk'
    T ($x.Out -match 'RISK  env GH_TOKEN') 'a token-shaped machine variable every job inherits is a risk, by name only'
    T ($x.Out -notmatch 'RISK  github visibility') 'a public repository is what the record expects, so not a risk on its own (#5111)'
    T ($x.Out -match 'RISK  github fork pull requests' -and $x.Out -match 'RISK  github default workflow token') 'fork workflows and a write token are risks'

    # ---- the repository's visibility is the record's (#5111) ---------------
    $recNow = Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw | ConvertFrom-Json
    T ([string]$recNow.repository.visibility -eq 'public' -and [string]$recNow.repository.about -match '#3721') 'the record expects this repository public, as it is since 30 Oct 2026 (#3721)'
    $x = Run (Facts) $wfOk
    T ($x.Out -match 'RISK  github visibility: expected public \(records\\runner-isolation\.json repository\), found private') 'a private repository is the risk now, against the record'
    $x = Run (Now) $wfOk
    T ($x.Out -notmatch 'RISK  github visibility' -and $x.Report -match '\| github \| visibility \| public [^\n]*\| public \| ok \|') '  and a public one is ok'


    # ---- what was not collected is a risk, never fine (#4286) --------------
    $e = Facts; $e.runner.runners = @()
    $x = Run $e $wfOk
    T ($x.Code -eq 1 -and $x.Out -match 'RISK  runner runner services in the facts: expected at least one, found none' -and $x.Out -match 'RISK  runner box runner 1 \(thornswood-vps\)' -and $x.Out -match 'RISK  runner box runner 2 \(thornswood-vps-2\)') 'facts with no runner are a risk, not zero risk, and each box runner the records number is named'
    $e = Facts; $e.runner.runners = @($e.runner.runners[0])
    $x = Run $e $wfOk
    T ($x.Out -match 'RISK  runner box runner 2 \(thornswood-vps-2\): expected in the facts, found not in the facts' -and $x.Out -notmatch 'RISK  runner box runner 1') '  and so is one box runner missing beside the others'
    $e = Facts; $e.runner.runners[0].reach.Remove('C:\Thornswood-Agent'); $e.runner.runners[0].reach['C:\Thornswood-BotPass'] = 'not read'; $e.runner.runners[0].reach['C:\Thornswood-Watch'] = 'missing'
    $e.runner.runners[0].reach.Remove('C:\Thornswood-Dumps')
    $x = Run $e $wfOk
    T ($x.Out -match 'RISK  reach thornswood-runner C:\\Thornswood-Agent: expected no read, no write, found not checked') 'a path the facts do not hold is a risk, not fine'
    T ($x.Out -match 'RISK  reach thornswood-runner C:\\Thornswood-BotPass: expected no read, no write, found not read') '  and so is one whose ACL could not be read'
    T ($x.Out -match 'RISK  reach thornswood-runner C:\\Thornswood-Dumps: expected write, no read, found not checked') '  and a write-only path not checked'
    T ($x.Out -notmatch 'RISK  reach thornswood-runner C:\\Thornswood-Watch' -and $x.Report -match '\| reach \| thornswood-runner C:\\Thornswood-Watch \| no read, no write \| missing \| ok \|') '  while a path that does not exist on the box is fine'
    $e = Facts; $e.runner.runners[0].sid = ''; $e.runner.runners[0].groups = @(); $e.runner.runners[0].firewallRules = 12
    $x = Run $e $wfOk
    T ($x.Out -match 'RISK  account thornswood-runner SID: expected the account translates to a SID, found none') 'an account with no SID is a risk'
    T ($x.Out -match 'RISK  network thornswood-runner outbound: expected [^\n]*found not counted, the account has no SID') '  and its firewall count is not taken as a limit'
    T ($x.Out -match 'RISK  account thornswood-runner groups: [^\n]*not read, the account has no SID') '  and neither are its groups'
    $e = Facts; $e.runner.runners[0].groupsUnread = @('Administrators')
    $x = Run $e $wfOk
    T ($x.Out -match 'RISK  account thornswood-runner groups: [^\n]*not read: Administrators') 'a forbidden group whose members could not be listed is a risk'

    $r2 = Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw | ConvertFrom-Json
    $r2.intentional = @([pscustomobject]@{ area = 'network'; item = 'thornswood-runner outbound'; why = 'stand-in reason' })
    $rp2 = Join-Path $scratch 'rec.json'; $r2 | ConvertTo-Json -Depth 6 | Set-Content $rp2 -Encoding utf8
    $c = Now; $c.runner.runners[0].firewallRules = 0
    $fp = Join-Path $scratch 'f2.json'; $c | ConvertTo-Json -Depth 8 | Set-Content $fp -Encoding utf8
    $o = & $boxPs -NoProfile -ExecutionPolicy Bypass -File $check -Facts $fp -Record $rp2 -Workflows $wfOk -Strict 2>&1 | Out-String
    T ($LASTEXITCODE -eq 0 -and $o -match 'intentional: stand-in reason') 'a risk listed as intentional is classed so, with its reason'

    $d = Facts; $d.runner.runners[0].account = 'password=hunter2PLANTED'
    $x = Run $d $wfOk
    T ($x.Code -eq 2 -and -not $x.Report) 'a report holding something shaped like a secret is refused and not written'
    T ((Get-Content (Join-Path $repo 'records\runner-isolation.json') -Raw) -notmatch '(?i)password\s*[=:]|BEGIN ') 'records\runner-isolation.json holds no secret'
} finally { Remove-Item -LiteralPath $scratch -Recurse -Force -EA SilentlyContinue }

Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
