<#
  test-3114-run-gate.ps1

      pwsh -NoProfile -File .\tests\test-3114-run-gate.ps1

  Issue #3114, #4009 and #5183: a pull request runs only the gate harnesses
  its change can reach, by main's newest nightly map, which gate-map.yml
  traces on GitHub's hosted Windows runner. scripts\dev\Run-Gate.ps1 is
  build.yml's gate step. This runs it for real in a scratch repository,
  with Gate-Harnesses.ps1, Nightly-Harnesses.ps1 and Gate-Map.ps1 replaced
  by stand-ins that list three harnesses, write down what they were asked
  to run, and hand on a map:

    1. a pull request with main's map runs the harnesses that read what it
       changed and those that always run, says why each runs, and says
       nothing of whole, so its build keeps no "already tested" note; a
       change nothing reads runs only those that always run; the map is
       fetched into the runner's temp folder, and a runner's own
       <runner>\gate-map, which the box's old trace task filled, is never
       read (#5338);
    2. it runs the whole gate, and says whole=true, with no map, with a map
       that names no commit or does not read, and when it changes
       Run-Gate.ps1 itself;
    3. a main build runs the whole gate and says whole, and asks no trace
       task (#5338);
    4. the gate's exit code is the step's, and -StartLog given by hand
       (gate-map.yml) reaches Nightly-Harnesses.ps1;
    5. Run-Gate.ps1 has nothing left of the box's trace task (#5338);
    6. -Shard n -Of N with no plan runs harness i of the gate when i mod N
       is n - 1, says whole and reads no map, and a share that is not one
       exits 2 and runs nothing (build.yml's job "gate");
    7. -Pick N (build.yml's job "pick", #5183) runs nothing and writes a
       plan: on a pull request what its change reaches, on main the whole
       gate, split by the map's seconds, longest first to the least loaded
       share and longest first within it, or by place with no map; each share given the plan in
       GATE_PLAN runs its part, fetching nothing, and one given a plan it
       cannot trust runs nothing and fails. #5292: it makes no more shares
       than there are harnesses to run, and none (shares=[]) for a change
       that reaches none.
    8. -Pick N -Content (merge-release.yml, #5191) picks the harnesses a new
       content build can affect, by the map; with CONTENT_SAME=no (the
       newest build is of other inputs) the pick leaves out each content
       check that reads an input changed since the build's commit, or that
       the map cannot clear and names what the build writes, and says why;
       with no commit to measure from it stops. -Stale (#8873) names those
       same checks of the whole gate on any event, none over a build of its
       own inputs, and runs nothing; a share hands -Unjudged on. The merge
       queue's pick over the merge's own build adds every content check its
       change does not reach (#9629).

  Writes only its scratch folder, in the system's temp folder, and deletes it.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function GitOk { $o = @(& git @args 2>&1); if ($LASTEXITCODE -ne 0) { throw ('git ' + ($args -join ' ') + ': ' + ($o -join ' ')) }; $o }
function Gzip([string]$text) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($text)
    $ms = New-Object IO.MemoryStream
    $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionMode]::Compress)
    $gz.Write($bytes, 0, $bytes.Length); $gz.Close()
    , $ms.ToArray()
}

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('run-gate-' + [Guid]::NewGuid().ToString('N'))
$keepEnv = @{}
foreach ($n in 'RUNNER_ENVIRONMENT', 'RUNNER_TEMP', 'GITHUB_EVENT_NAME', 'GITHUB_REF', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT', 'GITHUB_OUTPUT', 'STUB_RECORD', 'STUB_CODE', 'STUB_MAP', 'STUB_TOKEN', 'STUB_REBUILT', 'GATE_MAP_TOKEN', 'GATE_PLAN', 'RUNNER_NAME', 'COMPUTERNAME', 'CONTENT_SAME', 'CONTENT_COMMIT') {
    $keepEnv[$n] = [Environment]::GetEnvironmentVariable($n)
}
# The content build's two names come from the job that runs this harness:
# gate-map.yml hands a pull request's trace shares the CONTENT_SAME and
# CONTENT_COMMIT its prepare laid, and with CONTENT_SAME=yes every -Pick case
# below that sets neither picked nothing (PR #9853's trace, 22 Dec 2026). Each
# case sets them itself, so none comes from the job.
$env:CONTENT_SAME = $null; $env:CONTENT_COMMIT = $null
$here = Get-Location
try {
    # ---- the scratch repository, with stand-ins for the lister and the runner
    $sr = Join-Path $scratch 'repo'
    $dev = Join-Path (Join-Path $sr 'scripts') 'dev'
    $null = New-Item -ItemType Directory -Force -Path $dev, (Join-Path $sr 'records')
    foreach ($f in 'Run-Gate.ps1', 'Affected-Harnesses.js') { Copy-Item -LiteralPath (Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') $f) -Destination $dev }
    Set-Content -LiteralPath (Join-Path $dev 'Gate-Harnesses.ps1') -Value "'test-a.js'`n'test-b.js'`n'test-c.js'`nexit 0"
    Set-Content -LiteralPath (Join-Path $dev 'Nightly-Harnesses.ps1') -Value @'
param([string]$Only = '', [int]$Throttle = 0, [int]$Share = 0, [int]$BudgetSeconds = 0, [string]$StartLog = '', [string]$Unjudged = '')
[IO.File]::WriteAllText($env:STUB_RECORD, (@{ Only = $Only; StartLog = $StartLog; Unjudged = $Unjudged; Throttle = $Throttle; Share = $Share; Budget = $BudgetSeconds; Token = [string]$env:GATE_MAP_TOKEN; InheritedPlan = [string]$env:GATE_PLAN } | ConvertTo-Json -Compress))
if ($StartLog) { [IO.File]::WriteAllText($StartLog, "{`"name`":`"test-a.js`",`"pid`":1}`n") }
exit [int]$env:STUB_CODE
'@
    # Gate-Map.ps1 -Fetch, standing in (#4009): copies STUB_MAP's folder,
    # the shape main's handed-on map takes, or has none.
    Set-Content -LiteralPath (Join-Path $dev 'Gate-Map.ps1') -Value @'
param([string]$Fetch = '')
[IO.File]::WriteAllText($env:STUB_TOKEN, [string]$env:GATE_MAP_TOKEN)
if (-not $env:STUB_MAP) { Write-Host 'no map on GitHub, standing in'; exit 1 }
# Whatever is there goes, as the real one does.
if (Test-Path -LiteralPath $Fetch) { Remove-Item -LiteralPath $Fetch -Recurse -Force }
$null = New-Item -ItemType Directory -Force -Path $Fetch
Copy-Item -Path (Join-Path $env:STUB_MAP '*') -Destination $Fetch
Write-Host 'the handed-on map, standing in'
exit 0
'@
    Set-Content -LiteralPath (Join-Path (Join-Path $sr 'records') 'box-runners.json') -Value '{"label":"z","runners":[1,2]}'
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/dev/OwnPlugins.ps1') -Destination $dev
    foreach ($f in 'a.txt', 'b.txt', 'd.txt') { Set-Content -LiteralPath (Join-Path $sr $f) -Value $f }
    # The harnesses' own files: a Linux verdict counts only for the file it
    # was measured on (#10718). test-c.js names b.txt for section 8.
    $null = New-Item -ItemType Directory -Path (Join-Path $sr 'tests')
    foreach ($f in 'a', 'b') { Set-Content -LiteralPath (Join-Path $sr "tests/test-$f.js") -Value "// harness $f" }
    Set-Content -LiteralPath (Join-Path $sr 'tests/test-c.js') -Value '// reads b.txt'
    $null = GitOk init -q $sr
    $null = GitOk -C $sr config user.name 'Run gate test'
    $null = GitOk -C $sr config user.email 'run-gate-test@example.invalid'
    $null = GitOk -C $sr config core.autocrlf false
    $null = GitOk -C $sr add -A
    $null = GitOk -C $sr commit -q -m base
    $base = ((GitOk -C $sr rev-parse HEAD) -join '').Trim()
    Set-Location -LiteralPath $sr

    # ---- the runner's folder, and main's nightly map
    $root = Join-Path $scratch 'Thornswood-Runner'
    $temp = Join-Path (Join-Path $root '_work') '_temp'
    $traced = Join-Path $scratch 'traced'
    $null = New-Item -ItemType Directory -Force -Path $temp, $traced
    $key = '39800000001-1'
    $traces = @(
        '{"harness":"test-a.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-a.js":"read","a.txt":"read"}}',
        '{"harness":"test-b.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-b.js":"read","b.txt":"read"}}',
        '{"harness":"test-c.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"always":"another process (git.exe) opened .git in the checkout while it ran","execs":["node.exe"],"paths":{"tests/test-c.js":"read"}}'
    ) -join "`n"
    [IO.File]::WriteAllBytes((Join-Path $traced ($key + '.traces.jsonl.gz')), (Gzip $traces))
    & node (Join-Path $dev 'Affected-Harnesses.js') tree HEAD (Join-Path $traced ($key + '.tree.gz'))
    Yes 'Affected-Harnesses.js tree lists a commit''s tree' ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath (Join-Path $traced ($key + '.tree.gz'))))
    # Main's nightly map, the shape Gate-Map.ps1 -Fetch hands on (#4009).
    $handed = Join-Path $scratch 'handed'
    $null = New-Item -ItemType Directory -Path $handed
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') build (Join-Path $traced ($key + '.traces.jsonl.gz')) (Join-Path $handed ($key + '.map.json')) $base
    Copy-Item -LiteralPath (Join-Path $traced ($key + '.tree.gz')) -Destination $handed
    Set-Content -LiteralPath (Join-Path $handed 'latest.json') -Value ('{"key":"' + $key + '","commit":"' + $base + '","read":"2026-10-22T14:00:00Z","harnesses":3}')
    $env:STUB_MAP = $handed
    # What the box's old trace task left in a box runner's own folder: never
    # read again (#5338). Read, it would make every pull request whole.
    $old = Join-Path $root 'gate-map'
    $null = New-Item -ItemType Directory -Path $old
    Set-Content -LiteralPath (Join-Path $old 'latest.json') -Value '{"key":"nothing","commit":"x"}'

    $record = Join-Path $scratch 'nightly.json'
    $tokenFile = Join-Path $scratch 'token.txt'
    $outFile = Join-Path $scratch 'output.txt'
    # Run-Gate.ps1 as the gate step runs it, on the event given; what it
    # printed, its exit code, what the stand-in was asked and its outputs.
    function Invoke-Gate([string]$event, [string]$runner = 'self-hosted', [string[]]$extra = @(), [int]$code = 0, [string]$plan = '') {
        Remove-Item -LiteralPath $record, $outFile -Force -ErrorAction SilentlyContinue
        $env:RUNNER_ENVIRONMENT = $runner; $env:RUNNER_TEMP = $temp; $env:GITHUB_EVENT_NAME = $event
        $env:GITHUB_REF = $(if ($event -eq 'push') { 'refs/heads/main' } else { 'refs/pull/7/merge' })
        $env:GITHUB_RUN_ID = '39800000002'; $env:GITHUB_RUN_ATTEMPT = '1'
        $env:GITHUB_OUTPUT = $outFile; $env:STUB_RECORD = $record; $env:STUB_CODE = [string]$code
        $env:STUB_TOKEN = $tokenFile; $env:GATE_MAP_TOKEN = 't0ken'; $env:GATE_PLAN = $plan
        Remove-Item -LiteralPath $tokenFile -Force -ErrorAction SilentlyContinue
        $out = @(& pwsh -NoProfile -File (Join-Path $dev 'Run-Gate.ps1') -Throttle 6 -BudgetSeconds 1800 @extra 2>&1 | ForEach-Object { "$_" })
        $rc = $LASTEXITCODE
        $asked = $null
        if (Test-Path -LiteralPath $record) { $asked = [IO.File]::ReadAllText($record) | ConvertFrom-Json }
        $outputs = ''
        if (Test-Path -LiteralPath $outFile) { $outputs = [IO.File]::ReadAllText($outFile) }
        $planOut = $null
        if ($outputs -match '(?m)^plan=(.*)$') { $planOut = $Matches[1].Trim() }
        [pscustomobject]@{ Code = $rc; Text = ($out -join "`n"); Asked = $asked; Whole = ($outputs -match '(?m)^whole=true\s*$'); Plan = $planOut; Outputs = $outputs }
    }

    # ---- 1. a pull request, with main's map
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed'
    $null = GitOk -C $sr commit -q -am 'change a'
    $r = Invoke-Gate 'pull_request'
    Yes ('a pull request runs what its change reaches and what always runs (' + $(if ($r.Asked) { $r.Asked.Only } else { 'nothing' }) + ')') ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-a.js test-c.js')
    Yes '  with the throttle, the share and the budget' ($r.Asked -and $r.Asked.Throttle -eq 6 -and $r.Asked.Budget -eq 1800 -and $r.Asked.Share -ge 1)
    Yes '  says which map, and why each one runs' ($r.Text -match ('The traced map: ' + $base.Substring(0, 8)) -and $r.Text -match 'the handed-on map, standing in' -and $r.Text -match 'runs test-a\.js: reads a\.txt' -and $r.Text -match 'runs test-c\.js: always' -and $r.Text -match '2 of 3 gate harnesses')
    Yes '  and does not say whole, so it keeps no note' (-not $r.Whole)
    Yes '  having fetched the map into the runner''s temp folder, never read the runner''s own gate-map (#5338)' ((Test-Path -LiteralPath (Join-Path (Join-Path $temp 'gate-map-fetched') 'latest.json')) -and $r.Text -notmatch 'names no commit')
    Yes '  having asked Gate-Map.ps1 with the job''s token' ((Test-Path -LiteralPath $tokenFile) -and [IO.File]::ReadAllText($tokenFile) -eq 't0ken')
    Yes '  which no harness gets' ($r.Asked -and -not $r.Asked.Token)
    $r = Invoke-Gate 'pull_request' 'github-hosted'
    Yes 'and so does one on GitHub''s hosted runner' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-c.js' -and -not $r.Whole)

    $null = GitOk -C $sr reset -q --hard $base
    Set-Content -LiteralPath (Join-Path $sr 'd.txt') -Value 'd, changed'
    $null = GitOk -C $sr commit -q -am 'change d'
    $r = Invoke-Gate 'pull_request'
    Yes 'a change nothing reads runs only what always runs' ($r.Asked -and $r.Asked.Only -eq 'test-c.js' -and -not $r.Whole)

    # ---- 2. the whole gate
    $null = GitOk -C $sr reset -q --hard $base
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed'
    $null = GitOk -C $sr commit -q -am 'change a'
    $env:STUB_MAP = ''
    $r = Invoke-Gate 'pull_request' 'github-hosted'
    Yes 'with no map on GitHub it runs the whole gate and says whole, and why' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Whole -and $r.Text -match 'The whole gate runs: main''s gate map could not be fetched')
    $nocommit = Join-Path $scratch 'nocommit'
    $null = New-Item -ItemType Directory -Path $nocommit
    Set-Content -LiteralPath (Join-Path $nocommit 'latest.json') -Value '{"key":"nothing","commit":"x"}'
    $env:STUB_MAP = $nocommit
    $r = Invoke-Gate 'pull_request'
    Yes 'and with a map that names no commit' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Whole -and $r.Text -match 'names no commit')
    $env:STUB_MAP = $handed
    $tree = Join-Path $handed ($key + '.tree.gz')
    Copy-Item -LiteralPath $tree -Destination (Join-Path $scratch 'tree.gz')
    [IO.File]::WriteAllText($tree, 'not gzip')
    $r = Invoke-Gate 'pull_request'
    Yes 'and with a map that does not read, saying pick failed' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Whole -and $r.Text -match 'pick failed')
    Copy-Item -LiteralPath (Join-Path $scratch 'tree.gz') -Destination $tree -Force
    Add-Content -LiteralPath (Join-Path $dev 'Run-Gate.ps1') -Value '# a change to the script that chooses'
    $null = GitOk -C $sr commit -q -am 'change Run-Gate'
    $r = Invoke-Gate 'pull_request'
    Yes 'a change to Run-Gate.ps1 runs the whole gate and says whole' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Whole -and $r.Text -match 'Run-Gate\.ps1: the scripts that list, choose and run')
    $null = GitOk -C $sr reset -q --hard $base

    # ---- 3. a main build
    $r = Invoke-Gate 'push' -code 3
    Yes 'a main build runs the whole gate and says whole' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Whole)
    Yes '  asking no trace task, with no -StartLog, and makes no trace folder (#5338)' (-not $r.Asked.StartLog -and $r.Text -notmatch 'Traced|Not traced' -and -not (Test-Path -LiteralPath (Join-Path $root 'trace')))
    Yes '  and the gate''s exit code is the step''s' ($r.Code -eq 3)

    # ---- 4. by hand
    $r = Invoke-Gate 'workflow_dispatch' -extra @('-StartLog', (Join-Path $scratch 'hand.jsonl'))
    Yes 'a dispatch runs the whole gate with the -StartLog it was given (gate-map.yml)' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-b.js test-c.js' -and $r.Asked.StartLog -eq (Join-Path $scratch 'hand.jsonl') -and $r.Whole)

    # ---- 6. shares of the gate (31 Oct 2026): build.yml's job "gate" runs
    # -Shard n -Of 5 on five hosted runners at once. With no plan from the
    # pick, harness i of the list is share (i mod Of) + 1 of the whole gate,
    # and none reads a map.
    $union = @()
    foreach ($n in 1, 2, 3) {
        $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', [string]$n, '-Of', '3')
        $want = @('test-a.js', 'test-b.js', 'test-c.js')[$n - 1]
        Yes ("share $n of 3 on a pull request runs its harness of the whole gate ($(if ($r.Asked) { $r.Asked.Only } else { 'nothing' }))") ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq $want -and $r.Text -match "Share $n of 3 of the whole gate: 1 of its 3 harnesses")
        Yes '  says whole, reads no map and asks Gate-Map.ps1 nothing' ($r.Whole -and -not (Test-Path -LiteralPath $tokenFile) -and $r.Text -notmatch 'traced map|The whole gate runs')
        if ($r.Asked) { $union += @($r.Asked.Only -split ' ') }
    }
    Yes 'the shares together are the whole gate, each harness once' ((($union | Sort-Object) -join ' ') -eq 'test-a.js test-b.js test-c.js')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '2')
    Yes 'share 1 of 2 takes the first and third' ($r.Asked -and $r.Asked.Only -eq 'test-a.js test-c.js' -and $r.Whole)
    $r = Invoke-Gate 'push' -extra @('-Shard', '2', '-Of', '2')
    Yes 'a share on main runs its part, with no -StartLog' ($r.Asked -and $r.Asked.Only -eq 'test-b.js' -and -not $r.Asked.StartLog)
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '3', '-Of', '2')
    Yes 'a share that is not one runs nothing and exits 2' ($r.Code -eq 2 -and -not $r.Asked -and $r.Text -match '-Shard 3 -Of 2 names no share')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '2', '-Of', '3') -code 4
    Yes 'a share''s exit code is the step''s' ($r.Code -eq 4)

    # ---- 7. the pick (#5183): build.yml's job "pick" runs -Pick 5 once, on
    # Linux, and every share runs its part of that plan.
    $env:STUB_MAP = $handed
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed'
    $null = GitOk -C $sr commit -q -am 'change a'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $flat = @(if ($p) { foreach ($x in @($p.shares)) { foreach ($n in @($x)) { [string]$n } } })
    Yes ('the pick on a pull request picks what its change reaches and splits it (' + $r.Plan + ')') ($r.Code -eq 0 -and -not $r.Asked -and $p -and [int]$p.of -eq 2 -and -not $p.whole -and [int]$p.gate -eq 3 -and @($p.shares).Count -eq 2 -and (($flat | Sort-Object) -join ' ') -eq 'test-a.js test-c.js')
    Yes '  runs no harness, and says whole=false and the shares for the matrix' (-not $r.Asked -and $r.Outputs -match '(?m)^whole=false\s*$' -and $r.Outputs -match '(?m)^shares=\[1,2\]\s*$')
    Yes '  having asked Gate-Map.ps1 with the job''s token, and says why each runs' ((Test-Path -LiteralPath $tokenFile) -and [IO.File]::ReadAllText($tokenFile) -eq 't0ken' -and $r.Text -match 'runs test-a\.js: reads a\.txt' -and $r.Text -match '2 of the gate''s 3 harnesses run, what this change can reach')
    $plan = $r.Plan
    $union = @()
    foreach ($n in 1, 2) {
        $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', [string]$n, '-Of', '2') -plan $plan
        $want = @(@($p.shares)[$n - 1] | ForEach-Object { [string]$_ }) -join ' '
        Yes ("share $n of 2 runs its part of the plan ($want)") ($r.Code -eq 0 -and $(if ($want) { $r.Asked -and $r.Asked.Only -eq $want } else { -not $r.Asked }) -and $r.Text -match "Share $n of 2 of what this change can reach")
        Yes '  fetching nothing, and not saying whole' (-not (Test-Path -LiteralPath $tokenFile) -and -not $r.Whole)
        if ($r.Asked) { $union += @($r.Asked.Only -split ' ') }
    }
    Yes 'the shares of the plan together run what it picked, each once' ((($union | Sort-Object) -join ' ') -eq 'test-a.js test-c.js')

    # #5292: no more shares than harnesses to run, since an empty share still
    # waited for a Windows runner of its own; and none at all for a change
    # that reaches none, so build.yml skips the job "gate".
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('two harnesses picked for five shares make two shares, and say so (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and [int]$p.of -eq 2 -and @($p.shares).Count -eq 2 -and $r.Outputs -match '(?m)^shares=\[1,2\]\s*$' -and $r.Text -match '2 share\(s\), not 5')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1') -plan '{"of":1,"whole":false,"gate":3,"shares":[["test-a.js"]]}'
    Yes ('share 1 of 1, given a plan, runs the plan''s one part and fetches no map (' + $(if ($r.Asked) { $r.Asked.Only } else { 'nothing' }) + ')') ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-a.js' -and -not (Test-Path -LiteralPath $tokenFile) -and $r.Text -match 'Share 1 of 1 of what this change can reach')
    Yes 'the selected harness does not inherit the gate plan' ($r.Asked -and -not $r.Asked.InheritedPlan)
    $quiet = Join-Path $scratch 'quiet'
    $null = New-Item -ItemType Directory -Path $quiet
    $quietTraces = Join-Path $scratch 'quiet.traces.jsonl.gz'
    [IO.File]::WriteAllBytes($quietTraces, (Gzip ((@(
        '{"harness":"test-a.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-a.js":"read","a.txt":"read"}}',
        '{"harness":"test-b.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-b.js":"read","b.txt":"read"}}',
        '{"harness":"test-c.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-c.js":"read","a.txt":"read"}}'
    )) -join "`n")))
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') build $quietTraces (Join-Path $quiet ($key + '.map.json')) $base
    Copy-Item -LiteralPath (Join-Path $handed ($key + '.tree.gz')), (Join-Path $handed 'latest.json') -Destination $quiet
    $env:STUB_MAP = $quiet
    $null = GitOk -C $sr reset -q --hard $base
    Set-Content -LiteralPath (Join-Path $sr 'd.txt') -Value 'd, which no harness reads'
    $null = GitOk -C $sr commit -q -am 'change d'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('a change no harness reads gets no share: shares=[] and a plan of none (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and [int]$p.of -eq 0 -and @($p.shares).Count -eq 0 -and $r.Outputs -match '(?m)^shares=\[\]\s*$' -and $r.Outputs -match '(?m)^whole=false\s*$')
    Yes '  says no Windows runner is started for the gate, and runs nothing' (-not $r.Asked -and $r.Text -match 'No gate harness of this change''s runs on Windows')
    $env:STUB_MAP = $handed

    # #5293: a harness the map's platforms file says Linux runs as fully as
    # Windows goes to a Linux share, when the pick is given Linux shares.
    $plat = Join-Path $scratch 'plat'
    $null = New-Item -ItemType Directory -Path $plat
    Copy-Item -Path (Join-Path $handed '*') -Destination $plat
    $pfile = Join-Path $plat ($key + '.platforms.json')
    Set-Content -LiteralPath $pfile -Value ('{"format":1,"commit":"' + $base + '","harnesses":{"test-a.js":{"linux":true},"test-b.js":{"linux":true},"test-c.js":{"linux":false,"why":"did not pass on Linux (exit 1)"}}}')
    $env:STUB_MAP = $plat
    $null = GitOk -C $sr reset -q --hard $base
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed'
    $null = GitOk -C $sr commit -q -am 'change a'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('the pick sends what Linux runs fully to a Linux share, the rest to Windows (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and [int]$p.of -eq 1 -and (@(@($p.shares)[0]) -join ' ') -eq 'test-c.js' -and [int]$p.linux.of -eq 1 -and (@(@($p.linux.shares)[0]) -join ' ') -eq 'test-a.js')
    Yes '  says so, and hands both matrices on' ($r.Outputs -match '(?m)^shares=\[1\]\s*$' -and $r.Outputs -match '(?m)^linux_shares=\[1\]\s*$' -and $r.Text -match '1 on Windows, 1 on Linux' -and $r.Text -match '2 of its harnesses run on Linux as fully as on Windows')
    $lplan = $r.Plan
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1', '-Platform', 'Linux') -plan $lplan
    Yes ('a Linux share runs the plan''s Linux part (' + $(if ($r.Asked) { $r.Asked.Only } else { 'nothing' }) + ')') ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-a.js' -and $r.Text -match 'Linux Share 1 of 1')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1') -plan $lplan
    Yes ('  and the Windows share the rest (' + $(if ($r.Asked) { $r.Asked.Only } else { 'nothing' }) + ')') ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-c.js')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '2', '-Platform', 'Linux') -plan $lplan
    Yes '  a Linux share of a number the plan does not have runs nothing and fails' ($r.Code -eq 1 -and -not $r.Asked -and $r.Text -match 'is for 1 shares on Linux')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes '  with no Linux shares asked for, everything runs on Windows' ($p -and [int]$p.of -eq 2 -and [int]$p.linux.of -eq 0 -and $r.Outputs -match '(?m)^linux_shares=\[\]\s*$')
    Yes '  and a pull request''s pick traces nothing (#5961)' ($r.Outputs -match '(?m)^trace=false\s*$')

    # #10718: the verdict is about the harness's file as it was measured. A
    # check that needs Windows, added to test-a.js, says SKIP on Linux, so a
    # change to the harness itself sends it to Windows.
    $changedA = ((GitOk -C $sr rev-parse HEAD) -join '').Trim()
    $null = GitOk -C $sr reset -q --hard $base
    Set-Content -LiteralPath (Join-Path $sr 'tests/test-a.js') -Value '// harness a, with a check that needs Windows'
    $null = GitOk -C $sr commit -q -am 'change the harness itself'
    $merged = ((GitOk -C $sr rev-parse HEAD) -join '').Trim()
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $onWin = @(if ($p) { foreach ($x in @($p.shares)) { foreach ($n in @($x)) { [string]$n } } }) | Sort-Object
    Yes ('a harness whose own file the change edits runs on Windows, whatever Linux ran of the old one (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and [int]$p.linux.of -eq 0 -and ($onWin -join ' ') -eq 'test-a.js test-c.js')
    Yes '  saying why, and the one it leaves alone keeps its verdict' ($r.Text -match 'Windows: test-a\.js: its file is not the one its Linux run was measured on' -and $r.Text -match '1 of its harnesses run on Linux as fully as on Windows')
    # The queue's map of that merge carries the night's verdicts, and must not
    # carry this one: nothing has measured the new test-a.js on Linux yet.
    $queued = Join-Path $scratch 'queued'
    $queuedTraces = Join-Path $scratch 'queued.traces.jsonl.gz'
    $gateList = Join-Path $scratch 'queued-gate.txt'
    [IO.File]::WriteAllBytes($queuedTraces, (Gzip (@($traces -split "`n" | Where-Object { $_ -notmatch '"test-b\.js"' }) -join "`n")))
    [IO.File]::WriteAllLines($gateList, [string[]]@('test-a.js', 'test-b.js', 'test-c.js'))
    $said = @(& node (Join-Path $dev 'Affected-Harnesses.js') compose $plat $queuedTraces $merged $gateList $queued '39800000003-1' 2>&1 | ForEach-Object { "$_" }) -join ' '
    $kept = $null
    $keptFile = Join-Path $queued '39800000003-1.platforms.json'
    if (Test-Path -LiteralPath $keptFile) { $kept = [IO.File]::ReadAllText($keptFile) | ConvertFrom-Json }
    Yes ('  the queue''s map drops the verdict of the harness the merge changed, and carries the rest (' + $said + ')') ($kept -and $kept.commit -eq $merged -and $kept.measured -eq $base -and $kept.harnesses.'test-a.js'.linux -eq $false -and $kept.harnesses.'test-b.js'.linux -eq $true)
    $env:STUB_MAP = $queued
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed after that merge'
    $null = GitOk -C $sr commit -q -am 'change a after the harness'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $onWin = @(if ($p) { foreach ($x in @($p.shares)) { foreach ($n in @($x)) { [string]$n } } }) | Sort-Object
    Yes ('  so the next pull request that reaches it runs it on Windows too (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and [int]$p.linux.of -eq 0 -and ($onWin -join ' ') -eq 'test-a.js test-c.js')

    # #10734: a verdict does not cover the helpers a harness loads, so a
    # Linux share holds a harness that loads a changed one to the SKIP lines
    # its measured run said. The real Nightly-Harnesses.ps1 runs here, on a
    # tree where test-a.js loads tests/Helper.js and test-b.js does not.
    $null = GitOk -C $sr reset -q --hard $base
    $helper = Join-Path $sr 'tests/Helper.js'
    Set-Content -LiteralPath $helper -Value "console.log('PASS  the driver ran'); console.log('SKIP  no game here');"
    # test-a.js also prints what a.txt, standing for product code, says.
    Set-Content -LiteralPath (Join-Path $sr 'tests/test-a.js') -Value "require('./Helper.js'); console.log(require('fs').readFileSync(require('path').join(__dirname, '..', 'a.txt'), 'utf8'));"
    $null = GitOk -C $sr add -A
    $null = GitOk -C $sr commit -q -m 'a harness that loads a helper'
    $hbase = ((GitOk -C $sr rev-parse HEAD) -join '').Trim()
    $hm = Join-Path $scratch 'helper-map'
    $null = New-Item -ItemType Directory -Path $hm
    $htraces = Join-Path $scratch 'helper.traces.jsonl.gz'
    [IO.File]::WriteAllBytes($htraces, (Gzip ($traces.Replace('"a.txt":"read"', '"a.txt":"read","tests/Helper.js":"read"'))))
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') build $htraces (Join-Path $hm ($key + '.map.json')) $hbase
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') tree HEAD (Join-Path $hm ($key + '.tree.gz'))
    Set-Content -LiteralPath (Join-Path $hm 'latest.json') -Value ('{"key":"' + $key + '","commit":"' + $hbase + '","read":"2026-10-22T14:00:00Z","harnesses":3}')
    # What both runs of the night said, compared by the real command.
    $starts = Join-Path $scratch 'helper-starts.jsonl'
    [IO.File]::WriteAllLines($starts, [string[]]@(
        '{"name":"test-a.js","code":0,"secs":1,"skipped":true,"skips":["SKIP  no game here"],"passes":1}',
        '{"name":"test-b.js","code":0,"secs":1,"skipped":false,"skips":[],"passes":0}'))
    $hplat = Join-Path $hm ($key + '.platforms.json')
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') platforms $starts $starts $hplat $hbase
    $env:STUB_MAP = $hm
    $realRunner = 'Nightly-Harnesses.ps1', 'Harness-Files.ps1', 'FailSaid.ps1'
    $idle = Join-Path $scratch 'idle-stat.txt'
    Set-Content -LiteralPath $idle -Value 'cpu  0 0 0 100 0 0 0 0 0 0'
    # Commits one new Helper.js, or the file named, on that tree, picks, and
    # runs the Linux share, with what else it is given.
    function Invoke-HelperChange([string]$text, [string]$file = $helper, [string[]]$also = @()) {
        $null = GitOk -C $sr reset -q --hard $hbase
        Set-Content -LiteralPath $file -Value $text
        $null = GitOk -C $sr commit -q -am 'change only that file'
        $picked = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '1')
        $ran = $null
        if ($picked.Plan -and [int]($picked.Plan | ConvertFrom-Json).linux.of -eq 1) {
            foreach ($f in $realRunner) { Copy-Item -LiteralPath (Join-Path $repo "scripts/dev/$f") -Destination $dev -Force }
            # The runner reads how busy the machine is from /proc/stat, which
            # a sandbox may not have; a fixed reading says it is idle.
            $nh = Join-Path $dev 'Nightly-Harnesses.ps1'
            [IO.File]::WriteAllText($nh, [IO.File]::ReadAllText($nh).Replace("'/proc/stat'", "'" + $idle + "'"))
            $ran = Invoke-Gate 'pull_request' 'github-hosted' -extra (@('-Shard', '1', '-Of', '1', '-Platform', 'Linux') + $also) -plan $picked.Plan
        }
        [pscustomobject]@{ Pick = $picked; Share = $ran }
    }
    $h = Invoke-HelperChange "console.log('SKIP  the driver needs Windows'); console.log('SKIP  no game here');"
    Yes 'a SKIP that a changed helper adds on Linux is not counted as a pass (#10734)' ($h.Share -and $h.Share.Code -eq 1 -and $h.Share.Text -match '(?m)^1 harness\(es\) failed: test-a\.js')
    Yes '  and the share names the line its measured run did not say' ($h.Share -and $h.Share.Text -match 'test-a\.js::harness said on Linux what its measured run did not: SKIP  the driver needs Windows')
    Yes ('  the plan marks the one that loads the helper, and says only the lines it has (' + $h.Pick.Plan + ')') ($h.Pick.Plan -match '"held":\["10"\],"skips":\{"test-a\.js":\["SKIP  no game here"\]\}')
    # One that said no SKIP when measured has no lines in the plan, and is
    # held all the same.
    $quietPlan = $h.Pick.Plan.Replace('"test-a.js":["SKIP  no game here"]', '')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1', '-Platform', 'Linux') -plan $quietPlan
    Yes '  one whose measured run said no SKIP is held to none' ($r.Code -eq 1 -and $r.Text -match 'measured run did not: SKIP  the driver needs Windows; SKIP  no game here')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1', '-Platform', 'Linux') -plan $h.Pick.Plan.Replace('"held":["10"]', '"held":["1"]')
    Yes '  and a plan whose marks do not fit the share stops it' ($r.Code -eq 1 -and $r.Text -match 'marks 1 harnesses of this share, and it has 2' -and $r.Text -notmatch '(?m)^--- test-')
    $h = Invoke-HelperChange "console.log('PASS  the driver ran, another way'); console.log('SKIP  no game here');"
    Yes '  a helper change that adds none passes on Linux, with the SKIP the map measured' ($h.Share -and $h.Share.Code -eq 0 -and $h.Share.Text -match '(?m)^--- test-a\.js ' -and $h.Share.Text -match 'every harness passed')
    # #10783: nor does a verdict cover the product code a harness runs. Under
    # build.yml's -NewSkipsOnWindows a share compares every harness with its
    # measured run and names the ones that say a new line, for the job "again"
    # to run on Windows in the same build.
    $product = Join-Path $sr 'a.txt'
    $newSkipArgs = @('-NewSkipsOnWindows')
    $h = Invoke-HelperChange 'SKIP  this part needs Windows' $product $newSkipArgs
    Yes ('a SKIP that changed product code adds on Linux sends its harness to Windows (#10783) (' + $(if ($h.Share) { $h.Share.Outputs.Trim() } else { 'no share' }) + ')') ($h.Share -and $h.Share.Code -eq 0 -and $h.Share.Outputs -match '(?m)^again_1=test-a\.js\s*$')
    Yes '  and the share names the line, the one the measured run said not among them' ($h.Share -and $h.Share.Text -match 'test-a\.js::harness said on Linux what its measured run did not: SKIP  this part needs Windows\. ')
    $h = Invoke-HelperChange 'PASS  this part ran another way' $product $newSkipArgs
    Yes '  one that says no new line is named for nothing' ($h.Share -and $h.Share.Code -eq 0 -and $h.Share.Text -match '(?m)^--- test-a\.js ' -and $h.Share.Outputs -match '(?m)^again_1=\s*$')
    $h = Invoke-HelperChange "console.log('SKIP  the driver needs Windows'); console.log('SKIP  no game here');" $helper $newSkipArgs
    Yes '  one a changed helper made skip runs there too, and does not fail its share' ($h.Share -and $h.Share.Code -eq 0 -and $h.Share.Outputs -match '(?m)^again_1=test-a\.js\s*$')
    $h = Invoke-HelperChange "console.log('SKIP  the driver needs Windows'); process.exitCode = 1;" $helper $newSkipArgs
    Yes '  one that fails on Linux fails its share, whatever it skipped' ($h.Share -and $h.Share.Code -eq 1 -and $h.Share.Outputs -notmatch 'again_1=test')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '1', '-Platform', 'Linux', '-NewSkipsOnWindows')
    Yes '  a share with no plan has no lines to compare with, so it stops' ($r.Code -eq 2 -and $r.Text -match '-NewSkipsOnWindows needs' -and $r.Text -notmatch '(?m)^--- test-')

    # The job "again" in build.yml, its gate step's own script run here.
    $by = [IO.File]::ReadAllText((Join-Path $repo '.github/workflows/build.yml')).Replace("`r`n", "`n")
    $againJob = [regex]::Match($by, '(?ms)^  again:\n.*?(?=^  \S|\z)').Value
    $linuxJob = [regex]::Match($by, '(?ms)^  gate-linux:\n.*?(?=^  \S|\z)').Value
    $most = [int][regex]::Match($by, "(?m)^          LINUX_SHARES: '(\d+)'$").Groups[1].Value
    $all = @(1..$most)
    Yes "build.yml's Linux shares hand on what each of the $most names, and are told to" ($most -gt 0 -and $linuxJob -match 'Run-Gate\.ps1 [^\n]*-NewSkipsOnWindows ' -and
        [regex]::Matches($linuxJob, '(?m)^      again_\d+:').Count -eq $most -and -not @($all | Where-Object { -not $linuxJob.Contains("      again_${_}: `${{ steps.gate.outputs.again_$_ }}`n") }).Count)
    $any = '(' + (@($all | ForEach-Object { "needs.gate-linux.outputs.again_$_" }) -join ' || ') + ") != ''"
    Yes '  the job "again" waits for them, on the Windows the shares run on, and starts only when one named a harness' ($againJob -match '(?m)^    needs: \[tested, pick, gate-linux\]$' -and
        $againJob -match '(?m)^    runs-on: windows-2022$' -and $againJob.Contains("    if: `${{ !cancelled() && needs.tested.outputs.run == '' && needs.gate-linux.result == 'success' && $any }}`n"))
    $names = '          AGAIN: ' + (@($all | ForEach-Object { "`${{ needs.gate-linux.outputs.again_$_ }}" }) -join ' ') + "`n"
    Yes '  it is given every name' ($againJob.Contains($names))
    $againRun = [regex]::Match($againJob, '(?ms)^      - name: Run them on Windows\n.*?^        run: \|\n((?:^          [^\n]*\n|^\n)+)').Groups[1].Value -replace '(?m)^          ', ''
    $againFile = Join-Path $scratch 'again.ps1'
    [IO.File]::WriteAllText($againFile, $againRun)
    foreach ($case in @(@('passes there', "console.log('PASS  the driver ran');", 0), @('fails there', "console.log('FAIL  the driver ran'); process.exitCode = 1;", 1))) {
        Set-Content -LiteralPath $helper -Value $case[1]
        $env:AGAIN = '  test-a.js   '
        $said = @(& pwsh -NoProfile -File $againFile 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $rc = $LASTEXITCODE
        $env:AGAIN = $null
        Yes ("  a harness that $($case[0]) ends the job with $($case[2])") ($againRun -and $rc -eq $case[2] -and $said -match '(?m)^--- test-a\.js ' -and $said -notmatch '(?m)^--- test-b\.js ')
    }

    # A platforms file from before the lines were kept has nothing to hold it to.
    $old = [IO.File]::ReadAllText($hplat) | ConvertFrom-Json
    foreach ($v in $old.harnesses.PSObject.Properties) { $v.Value.PSObject.Properties.Remove('skips') }
    [IO.File]::WriteAllText($hplat, ($old | ConvertTo-Json -Depth 5))
    $h = Invoke-HelperChange "console.log('SKIP  the driver needs Windows');"
    $p = $null; if ($h.Pick.Plan) { $p = $h.Pick.Plan | ConvertFrom-Json }
    $onLin = @(if ($p) { foreach ($x in @($p.linux.shares)) { foreach ($n in @($x)) { [string]$n } } })
    Yes ('  with no measured lines to hold it to, the one that loads the helper runs on Windows and the other stays (' + $h.Pick.Plan + ')') ($p -and ($onLin -join ' ') -eq 'test-b.js')
    $h = Invoke-HelperChange 'PASS  this part ran' $product $newSkipArgs
    Yes '  and one whose product code changed runs on Windows for any SKIP it says, since none was measured' ($h.Share -and $h.Share.Code -eq 0 -and $h.Share.Outputs -match '(?m)^again_1=test-a\.js\s*$')
    $null = GitOk -C $sr reset -q --hard $base
    foreach ($f in 'Harness-Files.ps1', 'FailSaid.ps1') { Remove-Item -LiteralPath (Join-Path $dev $f) -ErrorAction SilentlyContinue }

    $env:STUB_MAP = $plat
    $null = GitOk -C $sr reset -q --hard $changedA

    # #5961: the merge queue's pick runs only what its change from the map
    # reaches, and every harness that always runs, under the trace, for its
    # tree's map (option 2); the rest keep the map's entries, and it hands on
    # the map it read for the job "map". Since #8975 every share traces, the
    # Linux ones under eBPF, so a harness Linux runs as fully as Windows goes
    # to a Linux share. Its shares say so, and as few as their seconds need.
    $winOf = { param($p) @(foreach ($x in @($p.shares)) { foreach ($n in @($x)) { [string]$n } }) | Sort-Object }
    $linOf = { param($p) @(foreach ($x in @($p.linux.shares)) { foreach ($n in @($x)) { [string]$n } }) | Sort-Object }
    $r = Invoke-Gate 'merge_group' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('the queue''s pick runs what its change from the map reaches, each on the platform it runs on (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and -not $p.whole -and
        ((& $winOf $p) -join ' ') -eq 'test-c.js' -and ((& $linOf $p) -join ' ') -eq 'test-a.js' -and $r.Outputs -match '(?m)^left=map\s*$' -and $r.Outputs -match '(?m)^whole=false\s*$' -and
        $r.Outputs -match '(?m)^linux_shares=\[1\]\s*$')
    Yes '  in as few shares of each as its seconds need' ([int]$p.of -eq 1 -and [int]$p.linux.of -eq 1 -and $r.Text -match 'so 1 Windows share\(s\) of at least 300 s each, not 5' -and
        $r.Text -match 'so 1 Linux share\(s\) of at least 300 s each, not 3')
    Yes '  says so, and hands on trace=true and the map it read' ($r.Outputs -match '(?m)^trace=true\s*$' -and $r.Outputs -match ('(?m)^base=' + [regex]::Escape((Join-Path $temp 'gate-map-fetched')) + '\s*$') -and
        $r.Text -match '2 harnesses run under the trace for this commit''s map, 1 on the Windows shares and 1 on the Linux shares: 2 the change from the map reaches or that always run, and 0 that run anyway; the other 1 keep')
    $env:STUB_MAP = ''
    $r = Invoke-Gate 'merge_group' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    Yes '  with no map to measure from, the queue keeps none and traces nothing' ($r.Code -eq 0 -and $r.Outputs -match '(?m)^trace=false\s*$' -and $r.Outputs -match '(?m)^base=\s*$' -and $r.Text -match 'keeps no map of its own')
    $r = Invoke-Gate 'workflow_dispatch' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes '  and a run by hand traces the whole gate on Windows, with no map to hand on' ($r.Code -eq 0 -and $p -and ((& $winOf $p) -join ' ') -eq 'test-a.js test-b.js test-c.js' -and
        $r.Outputs -match '(?m)^trace=true\s*$' -and $r.Outputs -match '(?m)^base=\s*$' -and $r.Text -match 'A run by hand traces the whole gate')
    $env:STUB_MAP = $plat
    Set-Content -LiteralPath $pfile -Value ('{"format":1,"commit":"' + ('f' * 40) + '","harnesses":{"test-a.js":{"linux":true}}}')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes '  and a platforms file of another commit is not used, saying so' ($p -and [int]$p.linux.of -eq 0 -and [int]$p.of -eq 2 -and $r.Text -match 'not the map''s commit')
    Remove-Item -LiteralPath $pfile
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes '  nor is a map with none: every harness on Windows' ($p -and [int]$p.linux.of -eq 0 -and $r.Text -match 'no platforms file')
    $env:STUB_MAP = $handed

    # A plan the share cannot trust stops it red, running nothing.
    $bad = @(
        @('one made for another number of shares', '{"of":3,"whole":false,"gate":3,"shares":[["test-a.js"],[],[]]}', 'is for 3 shares'),
        @('one made from another gate', '{"of":2,"whole":false,"gate":4,"shares":[["test-a.js"],[]]}', 'from a gate of 4'),
        @('one naming what is not on the gate', '{"of":2,"whole":false,"gate":3,"shares":[["test-z.js"],[]]}', 'not on this checkout''s gate: test-z\.js'),
        @('one with a harness in two shares', '{"of":2,"whole":false,"gate":3,"shares":[["test-a.js"],["test-a.js"]]}', 'in two shares'),
        @('one saying whole and missing one', '{"of":2,"whole":true,"gate":3,"shares":[["test-a.js"],["test-b.js"]]}', 'says whole and holds 2'),
        @('one that does not read', '{"of":2,', 'does not read'))
    foreach ($b in $bad) {
        $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', '1', '-Of', '2') -plan $b[1]
        Yes ('a share given ' + $b[0] + ' runs nothing and fails') ($r.Code -eq 1 -and -not $r.Asked -and $r.Text -match $b[2])
    }

    # By the seconds each took when traced: test-a.js 10, test-b.js 1 and
    # test-c.js 5 make test-a.js one share and the other two the other, where
    # place in the list would give test-a.js and test-c.js together. Each
    # share keeps them longest first, so test-c.js starts before test-b.js
    # (Nightly-Harnesses.ps1 -Only starts them in the order given).
    $timed = Join-Path $scratch 'timed'
    $null = New-Item -ItemType Directory -Path $timed
    Copy-Item -Path (Join-Path $handed '*') -Destination $timed
    $mj = Join-Path $timed ($key + '.map.json')
    $m = [IO.File]::ReadAllText($mj) | ConvertFrom-Json
    $m.harnesses.'test-a.js'.seconds = 10; $m.harnesses.'test-b.js'.seconds = 1; $m.harnesses.'test-c.js'.seconds = 5
    [IO.File]::WriteAllText($mj, ($m | ConvertTo-Json -Depth 20))
    $env:STUB_MAP = $timed
    $null = GitOk -C $sr reset -q --hard $base
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Pick', '2')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('the pick on main is the whole gate, split by seconds (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and $p.whole -and $r.Outputs -match '(?m)^whole=true\s*$' -and
        (@(@($p.shares)[0]) -join ' ') -eq 'test-a.js' -and (@(@($p.shares)[1]) -join ' ') -eq 'test-c.js test-b.js' -and $r.Text -match 'Split by the seconds each took' -and $r.Text -match 'Share 1 of 2: 1 harnesses about 10 s')
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Shard', '2', '-Of', '2') -plan $r.Plan
    Yes '  and a share of it says whole and runs its part, longest first' ($r.Asked -and $r.Asked.Only -eq 'test-c.js test-b.js' -and $r.Whole -and $r.Text -match 'Share 2 of 2 of the whole gate: 2 of its 3 harnesses')
    $env:STUB_MAP = ''
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('with no map the pick is the whole gate by place in the list, saying why (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and $p.whole -and (@(@($p.shares)[0]) -join ' ') -eq 'test-a.js test-c.js' -and (@(@($p.shares)[1]) -join ' ') -eq 'test-b.js' -and $r.Text -match 'The whole gate runs: main''s gate map could not be fetched' -and $r.Text -match 'Split by place in the list')

    # ---- 8. the content checks (#5191, stage 4). b.txt stands for what
    # the content build writes and d.txt for one of its inputs; test-b reads
    # both, test-c always runs and names b.txt in its text.
    $mods = Join-Path (Join-Path $sr 'scripts') 'mods'
    $null = New-Item -ItemType Directory -Force -Path $mods, (Join-Path $sr 'tests')
    Set-Content -LiteralPath (Join-Path $mods 'ContentPaths.ps1') -Value "function Get-ThornswoodContentPaths { param([string]`$Repo, [string]`$Tool) [pscustomobject]@{ Paths = @('d.txt'); Writes = @('b.txt') } }; function Get-ThornswoodStaleInputs([string]`$Repo, [string]`$Tool, [string]`$Built) { if (`$Built -notmatch '^[0-9a-f]{40}`$') { throw 'the pick handed no build commit' }; if (`$env:STUB_REBUILT) { return , [string[]]@('no-such-input') }; return , [string[]]@('d.txt') }; function Get-ThornswoodStaleWrites([string]`$Repo, [string]`$Tool, [string]`$Built) { return , [string[]]@('b.txt') }; function Assert-ThornswoodLaidTableOrders {}"
    Set-Content -LiteralPath (Join-Path (Join-Path $sr 'tests') 'test-c.js') -Value "// reads b.txt"
    $cm = Join-Path $scratch 'content-map'
    $null = New-Item -ItemType Directory -Path $cm
    $ctraces = @(
        '{"harness":"test-a.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-a.js":"read","a.txt":"read"}}',
        '{"harness":"test-b.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-b.js":"read","b.txt":"read","d.txt":"read"}}',
        '{"harness":"test-c.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"always":"another process (git.exe) opened .git in the checkout while it ran","execs":["node.exe"],"paths":{"tests/test-c.js":"read"}}'
    ) -join "`n"
    [IO.File]::WriteAllBytes((Join-Path $scratch 'content.traces.jsonl.gz'), (Gzip $ctraces))
    $null = & node (Join-Path $dev 'Affected-Harnesses.js') build (Join-Path $scratch 'content.traces.jsonl.gz') (Join-Path $cm ($key + '.map.json')) $base
    Copy-Item -LiteralPath (Join-Path $handed ($key + '.tree.gz')), (Join-Path $handed 'latest.json') -Destination $cm
    $env:STUB_MAP = $cm
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Pick', '2', '-Content')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $all = @(); if ($p) { foreach ($q in @($p.shares)) { $all += @($q) } }
    Yes ('-Content picks the harnesses a new build can affect, by the map, and those it cannot clear (' + ($all -join ' ') + ')') ($r.Code -eq 0 -and (($all | Sort-Object) -join ' ') -eq 'test-b.js test-c.js' -and -not $p.whole -and $r.Text -match 'The content checks: 2 of the gate''s 3')
    # The merge queue, over the merge's own build (#9629): its change is
    # a.txt, which test-b does not read, but test-b reads the built b.txt,
    # and no change between two trees names that. It runs all the same, under
    # the trace. A pull request's own run stays with what its change reaches.
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, in the queue'
    $null = GitOk -C $sr commit -q -am 'change a in the queue'
    $env:CONTENT_SAME = 'yes'; $env:CONTENT_COMMIT = $base
    $r = Invoke-Gate 'merge_group' 'github-hosted' -extra @('-Pick', '5', '-LinuxShares', '3')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes ('the queue''s pick adds every content check its change does not reach, on Windows under the trace (' + $r.Plan + ')') ($r.Code -eq 0 -and $p -and
        ((& $winOf $p) -join ' ') -eq 'test-a.js test-b.js test-c.js' -and [int]$p.linux.of -eq 0 -and $r.Outputs -match '(?m)^left=map\s*$' -and $r.Outputs -match '(?m)^trace=true\s*$' -and
        $r.Text -match '1 content checks more run here' -and $r.Text -match '3 harnesses run under the trace')
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '5')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    Yes '  and a pull request''s own pick does not' ($r.Code -eq 0 -and $p -and ((& $winOf $p) -join ' ') -eq 'test-a.js test-c.js' -and $r.Text -notmatch 'content checks more run here')
    $env:CONTENT_SAME = ''; $env:CONTENT_COMMIT = ''
    $null = GitOk -C $sr reset -q --hard $base
    # A pull request that changes the input d.txt and a.txt, over a build
    # of $base: test-b holds the old b.txt to the new d.txt and test-c names
    # b.txt, so neither says anything of the change; test-a runs.
    $null = GitOk -C $sr remote add origin $sr
    Set-Content -LiteralPath (Join-Path $sr 'a.txt') -Value 'a, changed'
    Set-Content -LiteralPath (Join-Path $sr 'd.txt') -Value 'd, changed'
    $null = GitOk -C $sr commit -q -am 'change a and an input'
    $env:CONTENT_SAME = 'no'; $env:CONTENT_COMMIT = $base
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $all = @(); if ($p) { foreach ($q in @($p.shares)) { $all += @($q) } }
    Yes ('with the newest build of other inputs, the pick leaves out the content checks that read a changed input (' + ($all -join ' ') + ')') ($r.Code -eq 0 -and ($all -join ' ') -eq 'test-a.js' -and -not $p.whole -and
        $r.Text -match 'test-b\.js: reads b\.txt, and reads d\.txt' -and $r.Text -match 'test-c\.js: the map cannot clear it .*names b\.txt' -and $r.Text -match '2 content checks do not run here')
    $ran = @(); $said = 0; $ok = $true
    foreach ($k in 1, 2) {
        $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Shard', [string]$k, '-Of', '2')
        $ok = $ok -and $r.Code -eq 0
        if ($r.Asked -and $r.Asked.Only) { $ran += @(([string]$r.Asked.Only).Split(' ') | Where-Object { $_ }) }
        if ($r.Text -match '(\d+) content checks of this share do not run here') { $said += [int]$Matches[1] }
    }
    Yes '  and a checkout of the whole history keeps it whole (it already holds the build''s commit)' ((([string](& git -C $sr rev-parse --is-shallow-repository)).Trim()) -eq 'false')
    Yes ('  shares with no plan, as a pull request''s trial trace runs them, leave the same ones out (' + ($ran -join ' ') + ')') ($ok -and ($ran -join ' ') -eq 'test-a.js' -and $said -eq 2)
    $env:STUB_REBUILT = '1'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    $env:STUB_REBUILT = ''
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $all = @(); if ($p) { foreach ($q in @($p.shares)) { $all += @($q) } }
    Yes ('  and when only tables the shares build again read the changed input, it leaves none out (' + ($all -join ' ') + ')') ($r.Code -eq 0 -and (($all | Sort-Object) -join ' ') -eq 'test-a.js test-b.js test-c.js' -and $r.Text -notmatch 'do not run here')
    # -Stale (#8873): the same content checks, of the whole gate, named for
    # gate-map.yml's trace shares, which run them for their reads and do
    # not judge them. It runs nothing, on any event.
    foreach ($ev in 'push', 'pull_request') {
        $r = Invoke-Gate $ev 'github-hosted' -extra @('-Stale')
        $named = @(); if ($r.Outputs -match '(?m)^stale=(.*)$') { $named = @($Matches[1].Trim() -split ' ' | Where-Object { $_ }) }
        Yes ("-Stale on $ev names the content checks the build cannot judge, of the whole gate, and runs nothing (" + ($named -join ' ') + ')') ($r.Code -eq 0 -and -not $r.Asked -and (($named | Sort-Object) -join ' ') -eq 'test-b.js test-c.js' -and $r.Text -match '2 content checks the gate''s runs do not judge')
    }
    # A share on main's own run is given no CONTENT_SAME (gate-map.yml), so it
    # leaves nothing out and judges what it is given to judge.
    $env:CONTENT_SAME = ''
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Shard', '1', '-Of', '2', '-Unjudged', 'test-b.js test-c.js')
    Yes '  a share given them runs its part of the whole gate, those among it, and hands them on not to be judged' ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-a.js test-c.js' -and $r.Asked.Unjudged -eq 'test-b.js test-c.js')
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Shard', '1', '-Of', '2', '-Unjudged', '')
    Yes '  and a share given none hands none on' ($r.Code -eq 0 -and $r.Asked -and $r.Asked.Only -eq 'test-a.js test-c.js' -and -not $r.Asked.Unjudged)
    $env:CONTENT_SAME = 'yes'
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Stale')
    Yes '  -Stale over a build of its own inputs names none' ($r.Code -eq 0 -and -not $r.Asked -and $r.Outputs -match '(?m)^stale=\s*$' -and $r.Text -match 'judge every content check')
    $env:CONTENT_SAME = ''
    $r = Invoke-Gate 'push' 'github-hosted' -extra @('-Stale')
    Yes '  and with no telling whether the build is of them, stops' ($r.Code -eq 1 -and -not $r.Asked -and $r.Outputs -notmatch 'stale=' -and $r.Text -match 'CONTENT_SAME is neither yes nor no')
    $env:CONTENT_SAME = 'yes'
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    $p = $null; if ($r.Plan) { $p = $r.Plan | ConvertFrom-Json }
    $all = @(); if ($p) { foreach ($q in @($p.shares)) { $all += @($q) } }
    Yes '  with the build of its own inputs it leaves none out' ($r.Code -eq 0 -and (($all | Sort-Object) -join ' ') -eq 'test-a.js test-b.js test-c.js' -and $r.Text -notmatch 'do not run here')
    $env:CONTENT_SAME = 'no'; $env:CONTENT_COMMIT = ''
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    Yes '  and with no telling which commit the build is of, the pick stops and says so' ($r.Code -eq 1 -and $r.Text -match 'CONTENT_COMMIT names no commit' -and -not $r.Plan)
    $env:CONTENT_SAME = ''; $env:CONTENT_COMMIT = ''
    $null = GitOk -C $sr reset -q --hard $base
    Remove-Item -LiteralPath (Join-Path $sr 'tests'), $mods -Recurse -Force

    # #4452: read tables already in the checkout, through the real pick.
    $null = New-Item -ItemType Directory -Force -Path $mods, (Join-Path $sr 'game/data')
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/mods/ContentPaths.ps1') -Destination $mods
    $releaseHelpers = Join-Path $sr 'scripts/release'
    [void][IO.Directory]::CreateDirectory($releaseHelpers)
    foreach ($helper in 'RecordShape.ps1', 'Read-JsonFile.ps1') {
        Copy-Item -LiteralPath (Join-Path $repo "scripts/release/$helper") -Destination $releaseHelpers
    }
    . (Join-Path $dev 'OwnPlugins.ps1')
    $masters = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm')
    $order = $masters + @('A.esp', 'B.esp', 'Thornswood-Last.esp')
    Set-Content -LiteralPath (Join-Path $sr 'records/load-order.json') -Value (@{loadOrder = $order} | ConvertTo-Json)
    Set-Content -LiteralPath (Join-Path $sr 'records/collection.json') -Value '{"collection":"test","revision":1,"plugins":[]}'
    Set-Content -LiteralPath (Join-Path $sr 'records/collection-plugins.json') -Value ('{"version":1,"collection":"test","revision":1,"plugins":[{"name":"A.esp","size":12,"sha256":"' + ('0' * 64) + '"}]}')
    Set-Content -LiteralPath (Join-Path $mods 'content-tables.json') -Value '{"orderProof":{"game/data/hunts.json":"phase"},"steps":[{"tool":"scripts/dev/must-not-run.ps1","writes":["game/data/hunts.json"]},{"tool":"scripts/mods/Build-LastPlugin.py"}]}'
    Set-Content -LiteralPath (Join-Path $sr 'game/data/npc-population.json') -Value (@{loadOrder = @($order | ForEach-Object { @{name = $_} })} | ConvertTo-Json)
    $table = Join-Path $sr 'game/data/hunts.json'
    $env:CONTENT_SAME = 'yes'
    $env:STUB_MAP = ''
    $wrong = Get-LoadOrderName ($masters + @('B.esp', 'A.esp'))
    $right = Get-LoadOrderName ($masters + @('A.esp', 'B.esp'))
    Set-Content -LiteralPath $table -Value (@{source = "fixture of $wrong"} | ConvertTo-Json)
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    # The refusal is a workflow error line. Its words are shown here without
    # the ::error:: in front, so this harness passing puts no error on the
    # job that runs it (#7762).
    $refusal = @($r.Text -split "`n" | Where-Object { $_ -match '^::error::.*game/data/hunts\.json' }) | Select-Object -First 1
    $said = if ($refusal) { $refusal.Substring('::error::'.Length) } else { '(no error line)' }
    Yes ('#4452 the pick rejects a same-count reorder without a rebuild, as an error line: ' + $said) (
        $r.Code -eq 1 -and -not $r.Plan -and $refusal -and $refusal.Contains($right) -and $refusal.Contains($wrong))
    Set-Content -LiteralPath $table -Value (@{source = "fixture of $right"} | ConvertTo-Json)
    $bytes = [IO.File]::ReadAllText($table)
    $r = Invoke-Gate 'pull_request' 'github-hosted' -extra @('-Pick', '2')
    Yes '#4452 the pick accepts a matching table and leaves it untouched' ($r.Code -eq 0 -and $r.Plan -and [IO.File]::ReadAllText($table) -ceq $bytes)
    $env:CONTENT_SAME = ''
    Remove-Item -LiteralPath $mods, (Join-Path $sr 'game') -Recurse -Force

    # ---- this build's share of the cores (#3860): all of the machine's, up
    # to six, for every build runs alone on its machine. One's five builds
    # shared its 22 cores until 27 Oct 2026 by the count the runner records'
    # offBox lists gave; those runners went with One's runner drive (#9098),
    # and their count with them (#9159). No build has gone to the box since
    # 31 Oct (#5119), so a box runner builds alone too (#7528).
    $pc = [Environment]::ProcessorCount
    $want = [int][Math]::Min(6, [Math]::Max(1, $pc))
    $env:RUNNER_NAME = 'thornswood-vps-2'; $env:COMPUTERNAME = 'BOX'
    Set-Content -LiteralPath (Join-Path (Join-Path $sr 'records') 'pr-build-runners.json') -Value '{"label":"x","runners":[2],"offBox":["thornswood-pr-one","thornswood-pr-one-2","thornswood-pr-one-3","thornswood-pr-elsewhere"]}'
    Set-Content -LiteralPath (Join-Path (Join-Path $sr 'records') 'other-runners.json') -Value '{"label":"y","runners":[1],"offBox":["thornswood-pr-one-3","thornswood-pr-one-4"]}'
    $r = Invoke-Gate 'workflow_dispatch'
    Yes ("on the box, a build has the cores to itself, though a record lists two box runners ({0} of {1})" -f $(if ($r.Asked) { $r.Asked.Share } else { '?' }), $pc) ($r.Asked -and $r.Asked.Share -eq $want -and $r.Text -match '1 build at once on this machine')
    $env:RUNNER_NAME = 'thornswood-pr-one-3'; $env:COMPUTERNAME = 'ONE'
    $r = Invoke-Gate 'workflow_dispatch'
    Yes ("  and so does a runner an old record's offBox list still names, which no longer counts builds ({0})" -f $(if ($r.Asked) { $r.Asked.Share } else { '?' })) ($r.Asked -and $r.Asked.Share -eq $want -and $r.Text -match '1 build at once on this machine')
    $env:RUNNER_NAME = 'GitHub Actions 7'; $env:COMPUTERNAME = 'HOSTED'
    $r = Invoke-Gate 'workflow_dispatch' 'github-hosted'
    Yes '  and so does GitHub''s hosted runner' ($r.Asked -and $r.Asked.Share -eq $want)
    Remove-Item -LiteralPath (Join-Path (Join-Path $sr 'records') 'pr-build-runners.json'), (Join-Path (Join-Path $sr 'records') 'other-runners.json')
} finally {
    Set-Location -LiteralPath $here
    foreach ($n in $keepEnv.Keys) { [Environment]::SetEnvironmentVariable($n, $keepEnv[$n]) }
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 5. nothing left of the box's trace task (#5338)
$rg = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Run-Gate.ps1'))
Yes 'Run-Gate.ps1 asks no trace task: no Request-Trace, no -AnswerSeconds, no ask.json' ($rg -notmatch 'Request-Trace|AnswerSeconds|Trace-Gate-Task|ask\.json|done\.json')
Yes '  and reads no runner''s own gate-map' ($rg -notmatch "Join-Path \`$root 'gate-map'")

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
