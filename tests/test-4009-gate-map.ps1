<#
  test-4009-gate-map.ps1

      pwsh -NoProfile -File .\tests\test-4009-gate-map.ps1

  Issues #4009 and #5183: a pull request built off the box had no traced
  map and ran the whole gate. Since #5183 main's nightly trace on GitHub's
  Windows runner (.github\workflows\gate-map.yml) keeps the map as an
  artifact named gate-map, and scripts\dev\Gate-Map.ps1 -Fetch reads it
  back. This holds:

    1. -Fetch, against a stand-in for GitHub's API, writes latest.json, the
       map, tree and platform verdicts from the newest complete run,
       and Affected-Harnesses.js pick picks from them;
    2. it passes over a run that is not gate-map.yml on main from the
       schedule or by hand of this repository (a pull request's trial, a
       branch's, another workflow's, a fork's), a run with no gate-map
       artifact or an expired one, and an artifact whose latest.json names
       another run or that lacks the map, tree or matching platform verdicts
       (#10805), and says why; with
       nothing usable, or no token, it exits 1; it takes the token from
       GATE_MAP_TOKEN and leaves none in the environment, and nothing hands
       it one on a command line (#4079);
    3. the gate's shares get the job's token for it, with actions: read, and
       Run-Gate.ps1 takes it out of the environment before any harness runs;
    4. gate-map.yml keeps gate-map only from main and gate-map-trial from a
       pull request, traces on windows-2022 and needs no secret; and since
       #5293 runs the whole gate on Linux beside it and keeps the two runs'
       comparison in the same map; since #8060 it traces the gate in shares,
       a runner each over one content build, and builds the one map from
       every share's traces, keeping none when a share kept none;
    5. since #5961 the merge queue's passed build keeps a map of its tree
       too: -Fetch reads the newer of it and main's trace, and passes over a
       queue run that failed or is not the queue's; a listing GitHub will
       not give is said and the other read; Affected-Harnesses.js compose
       makes the map from the shares' traces and the map the pick read; and
       build.yml traces the queue's Windows shares, and since #8975 its Linux
       shares with eBPF the same way, keeping the map in a job that never
       fails the run.

  Writes only its scratch folder, in the system's temp folder, and deletes it.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Gzip([string]$text) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($text)
    $ms = New-Object IO.MemoryStream
    $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionMode]::Compress)
    $gz.Write($bytes, 0, $bytes.Length); $gz.Close()
    , $ms.ToArray()
}

$gateMap = Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Gate-Map.ps1'
$affected = Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Affected-Harnesses.js'
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('gate-map-' + [Guid]::NewGuid().ToString('N'))
$keepEnv = @{}
foreach ($n in 'GATE_MAP_TOKEN') { $keepEnv[$n] = [Environment]::GetEnvironmentVariable($n) }
try {
    # ---- the box runner's folder, and the map the trace task left in it
    $root = Join-Path $scratch 'Thornswood-Runner'
    $temp = Join-Path (Join-Path $root '_work') '_temp'
    $maps = Join-Path $root 'gate-map'
    $null = New-Item -ItemType Directory -Force -Path $temp, $maps
    $key = '39800000001-1'
    $commit = ((& git -C $repo rev-parse HEAD) -join '').Trim()
    # Two harnesses: one reads README.md, which every commit has, one always
    # runs. Enough lines that the map takes more than one piece.
    $traces = @(
        '{"harness":"test-a.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-a.js":"read","README.md":"read"}}',
        '{"harness":"test-c.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"always":"another process (git.exe) opened .git in the checkout while it ran","execs":["node.exe"],"paths":{"tests/test-c.js":"read"}}'
    )
    for ($i = 0; $i -lt 400; $i++) { $traces += ('{"harness":"test-z' + $i + '.js","platform":"windows","listings":"enumerated","exit":0,"seconds":1,"skipped":false,"execs":["node.exe"],"paths":{"tests/test-z' + $i + '.js":"read","docs/z' + $i + '-' + [Guid]::NewGuid().ToString('N') + '.md":"read"}}') }
    [IO.File]::WriteAllBytes((Join-Path $maps ($key + '.traces.jsonl.gz')), (Gzip ($traces -join "`n")))
    $null = & node $affected tree $commit (Join-Path $maps ($key + '.tree.gz'))
    Set-Content -LiteralPath (Join-Path $maps 'latest.json') -Value ('{"key":"' + $key + '","commit":"' + $commit + '","read":"2026-10-27T03:00:00Z","harnesses":402}')

    # ---- the artifact gate-map.yml keeps, as a zip
    $art = Join-Path $scratch 'art'
    $null = New-Item -ItemType Directory -Force -Path $art
    $built = Join-Path $art ($key + '.map.json')
    $null = & node $affected build (Join-Path $maps ($key + '.traces.jsonl.gz')) $built $commit
    Copy-Item -LiteralPath (Join-Path $maps ($key + '.tree.gz')) -Destination (Join-Path $art ($key + '.tree.gz'))
    Set-Content -LiteralPath (Join-Path $art 'latest.json') -Value ('{"key":"' + $key + '","commit":"' + $commit + '","read":"2026-11-01 10:50 UTC"}')
    $platforms = $key + '.platforms.json'
    $verdicts = '{"format":1,"commit":"' + $commit + '","linux":1,"windows":0,"harnesses":{"test-a.js":{"linux":true}}}'
    Set-Content -LiteralPath (Join-Path $art $platforms) -Value $verdicts -Encoding utf8NoBOM
    function Zip([string]$from, [string]$name) {
        $z = Join-Path $scratch ($name + '.zip')
        Compress-Archive -Path (Join-Path $from '*') -DestinationPath $z -Force
        return $z
    }
    $goodZip = Zip $art 'good'
    $other = Join-Path $scratch 'other'; Copy-Item -LiteralPath $art -Destination $other -Recurse
    Set-Content -LiteralPath (Join-Path $other 'latest.json') -Value ('{"key":"12345-1","commit":"' + $commit + '","read":"x"}')
    $otherZip = Zip $other 'other'
    $lack = Join-Path $scratch 'lack'; Copy-Item -LiteralPath $art -Destination $lack -Recurse
    Remove-Item -LiteralPath (Join-Path $lack ($key + '.tree.gz'))
    $lackZip = Zip $lack 'lack'

    $runId = [long]($key.Split('-')[0])
    function Run([long]$id, [string]$event = 'schedule', [string]$branch = 'main', [string]$path = '.github/workflows/gate-map.yml', [string]$repoName = 'o/r',
        [string]$at = '2026-12-07T03:00:00Z', [string]$conclusion = 'success') {
        @{ id = $id; event = $event; head_branch = $branch; path = $path; head_repository = @{ full_name = $repoName }; run_started_at = $at; conclusion = $conclusion }
    }
    function QueueRun([long]$id, [string]$at, [string]$conclusion = 'success', [string]$event = 'merge_group', [string]$branch = 'gh-readonly-queue/main/pr-1-abc') {
        Run $id $event $branch '.github/workflows/build-pr.yml' 'o/r' $at $conclusion
    }
    function Art([long]$id, [string]$name = 'gate-map', [bool]$expired = $false) { @{ id = $id; name = $name; expired = $expired } }
    $global:GateMapStub = $null
    $global:GateMapAsked = @()
    function global:Invoke-RestMethod {
        param([string]$Method, [string]$Uri, $Headers)
        $global:GateMapAsked += $Uri
        if ($Headers.Authorization -ne 'Bearer t0ken') { throw 'no token' }
        if ($Uri -match '/workflows/gate-map\.yml/runs\?branch=main&status=completed') {
            if ($global:GateMapStub.NightlyFails) { throw 'answered 502' }
            return @{ workflow_runs = $global:GateMapStub.Runs }
        }
        if ($Uri -match '/workflows/build-pr\.yml/runs\?event=merge_group&status=success') {
            if ($global:GateMapStub.QueueFails) { throw 'answered 502' }
            return @{ workflow_runs = @($global:GateMapStub.Queue | Where-Object { $_ }) }
        }
        if ($Uri -match '/runs/(\d+)/artifacts\?name=gate-map$') { return @{ artifacts = @($global:GateMapStub.Arts[$Matches[1]]) } }
        throw ('no stand-in for ' + $Uri)
    }
    function global:Invoke-WebRequest {
        param([string]$Method, [string]$Uri, $Headers, [string]$OutFile, [switch]$UseBasicParsing)
        if ($Uri -notmatch '/artifacts/(\d+)/zip$') { throw ('no stand-in for ' + $Uri) }
        Copy-Item -LiteralPath $global:GateMapStub.Zips[$Matches[1]] -Destination $OutFile
    }
    $fetched = Join-Path $scratch 'fetched'
    function Invoke-Fetch([string]$token = 't0ken') {
        Remove-Item -LiteralPath $fetched -Recurse -Force -ErrorAction SilentlyContinue
        $env:GATE_MAP_TOKEN = $token
        $out = @(& $gateMap -Fetch $fetched -Repository 'o/r' 6>&1 | ForEach-Object { "$_" })
        [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($out -join "`n"); Left = (Test-Path -LiteralPath Env:GATE_MAP_TOKEN) }
    }

    # ---- 1. the newest of main's own
    $global:GateMapStub = @{ Runs = @((Run $runId)); Arts = @{ "$runId" = (Art 77) }; Zips = @{ '77' = $goodZip } }
    $f = Invoke-Fetch
    Yes ('-Fetch writes the map main''s newest trace kept (exit ' + $f.Code + ')') ($f.Code -eq 0 -and $f.Text -match ('run ' + $runId) -and (Test-Path -LiteralPath (Join-Path $fetched 'latest.json')))
    Yes '  taking its token from GATE_MAP_TOKEN, which it leaves out of the environment' (-not $f.Left)
    $lj = $null
    if (Test-Path -LiteralPath (Join-Path $fetched 'latest.json')) { $lj = [IO.File]::ReadAllText((Join-Path $fetched 'latest.json')) | ConvertFrom-Json }
    Yes '  latest.json names the run and commit' ($lj -and $lj.key -eq $key -and $lj.commit -eq $commit)
    Yes '  the map and the tree are the artifact''s, byte for byte' ((Test-Path -LiteralPath (Join-Path $fetched ($key + '.map.json'))) -and
        ([IO.File]::ReadAllText($built) -eq [IO.File]::ReadAllText((Join-Path $fetched ($key + '.map.json')))) -and
        (Get-FileHash -LiteralPath (Join-Path $fetched ($key + '.tree.gz'))).Hash -eq (Get-FileHash -LiteralPath (Join-Path $maps ($key + '.tree.gz'))).Hash)
    Yes '  the same run''s platform verdicts, and nothing else' (
        @(Get-ChildItem -LiteralPath $fetched).Count -eq 4 -and (Test-Path -LiteralPath (Join-Path $fetched $platforms)) -and
        (Get-FileHash -LiteralPath (Join-Path $fetched $platforms)).Hash -eq (Get-FileHash -LiteralPath (Join-Path $art $platforms)).Hash)
    $gateFile = Join-Path $scratch 'gate.txt'
    $picked = Join-Path $scratch 'picked.txt'
    [IO.File]::WriteAllLines($gateFile, [string[]]@('test-a.js', 'test-c.js', 'test-z1.js'))
    $p = @(& node $affected pick (Join-Path $fetched ($key + '.map.json')) (Join-Path $fetched ($key + '.tree.gz')) $commit $gateFile $picked 2>&1 | ForEach-Object { "$_" })
    Yes ('Affected-Harnesses.js pick picks from it: ' + (($p | Select-Object -First 1) -join '')) ($LASTEXITCODE -eq 0 -and @([IO.File]::ReadAllLines($picked)) -join ' ' -eq 'test-c.js')
    $p = @(& node $affected pick (Join-Path $fetched ($key + '.map.json')) (Join-Path $fetched ($key + '.tree.gz')) ('0' * 40) $gateFile $picked 2>&1 | ForEach-Object { "$_" })
    Yes '  and refuses a map of another commit than latest.json names' ($LASTEXITCODE -ne 0)

    # ---- 2. what it passes over
    $global:GateMapStub = @{
        Runs = @((Run 905 'pull_request'), (Run 904 'schedule' 'my-branch'), (Run 903 'schedule' 'main' '.github/workflows/nightly.yml'), (Run 902 'schedule' 'main' '.github/workflows/gate-map.yml' 'fork/r'), (Run 901 'workflow_dispatch'), (Run $runId 'workflow_dispatch'))
        Arts = @{ '901' = @(); "$runId" = (Art 77) }
        Zips = @{ '77' = $goodZip }
    }
    $f = Invoke-Fetch
    Yes ('-Fetch passes over a pull request''s run, a branch''s, another workflow''s and a fork''s (exit ' + $f.Code + ')') ($f.Code -eq 0 -and $f.Text -match 'Passed over run 905' -and $f.Text -match 'Passed over run 904' -and $f.Text -match 'Passed over run 903' -and $f.Text -match 'Passed over run 902')
    Yes '  and a run that kept no gate-map, and takes the next' ($f.Text -match 'run 901: it kept no gate-map' -and $f.Text -match ('The map of main''s gate trace, run ' + $runId))
    Yes '  and never asks for a passed-over run''s artifacts' (-not @($global:GateMapAsked | Where-Object { $_ -match '/runs/(90[2-5])/artifacts' }).Count)

    # A cancelled trace may be the Windows half alone (#10808): passed over,
    # and the run before it read.
    $global:GateMapAsked = @()
    $global:GateMapStub = @{ Runs = @((Run 951 'push' 'main' '.github/workflows/gate-map.yml' 'o/r' '2026-12-07T04:00:00Z' 'cancelled'), (Run $runId 'schedule' 'main' '.github/workflows/gate-map.yml' 'o/r' '2026-12-07T03:00:00Z' 'failure'))
        Arts = @{ '951' = (Art 81); "$runId" = (Art 77) }; Zips = @{ '81' = $goodZip; '77' = $goodZip } }
    $f = Invoke-Fetch
    Yes ('a cancelled trace is passed over and the one before it read, even one the gate made red (exit ' + $f.Code + ')') ($f.Code -eq 0 -and $f.Text -match 'run 951: it was cancelled' -and $f.Text -match ('The map of main''s gate trace, run ' + $runId))
    Yes '  and its artifacts are never asked for' (-not @($global:GateMapAsked | Where-Object { $_ -match '/runs/951/artifacts' }).Count)

    $global:GateMapStub = @{ Runs = @((Run $runId), (Run 931), (Run 930)); Arts = @{ "$runId" = (Art 79 'gate-map' $true); '931' = (Art 78); '930' = (Art 80) }; Zips = @{ '78' = $otherZip; '80' = $lackZip } }
    $f = Invoke-Fetch
    Yes ('an expired artifact, one whose latest.json names another run and one that lacks the tree are passed over, and with nothing else it exits 1 (exit ' + $f.Code + ')') (
        $f.Code -eq 1 -and $f.Text -match ('run ' + $runId + ': it kept no gate-map artifact that has not expired') -and $f.Text -match 'run 931: its latest.json names 12345-1' -and $f.Text -match 'run 930: its latest.json names' -and -not (Test-Path -LiteralPath (Join-Path $fetched 'latest.json')))
    $global:GateMapStub = @{ Runs = @((Run 930)); Arts = @{ '930' = (Art 80) }; Zips = @{ '80' = $lackZip } }
    $global:GateMapStub.Runs[0].id = $runId; $global:GateMapStub.Arts = @{ "$runId" = (Art 80) }
    $f = Invoke-Fetch
    Yes '  an artifact of the right run that lacks its tree is passed over, said' ($f.Code -eq 1 -and $f.Text -match ('it holds no ' + [regex]::Escape($key) + '\.tree\.gz'))
    $f = Invoke-Fetch ''
    Yes 'with no token it exits 1 and asks GitHub nothing' ($f.Code -eq 1 -and $f.Text -match 'No token')

    # ---- 5. the merge queue's map (#5961)
    $qKey = '990-1'
    $queue = Join-Path $scratch 'queue'; $null = New-Item -ItemType Directory -Force -Path $queue
    Copy-Item -LiteralPath $built -Destination (Join-Path $queue ($qKey + '.map.json'))
    Copy-Item -LiteralPath (Join-Path $art ($key + '.tree.gz')) -Destination (Join-Path $queue ($qKey + '.tree.gz'))
    Copy-Item -LiteralPath (Join-Path $art $platforms) -Destination (Join-Path $queue ($qKey + '.platforms.json'))
    Set-Content -LiteralPath (Join-Path $queue 'latest.json') -Value ('{"key":"' + $qKey + '","commit":"' + $commit + '","read":"2026-12-07 09:05 UTC"}')
    $queueZip = Zip $queue 'queue'
    $global:GateMapStub = @{ Runs = @((Run $runId)); Queue = @((QueueRun 990 '2026-12-07T09:00:00Z')); Arts = @{ "$runId" = (Art 77); '990' = (Art 81) }; Zips = @{ '77' = $goodZip; '81' = $queueZip } }
    $f = Invoke-Fetch
    $lj = $null; if (Test-Path -LiteralPath (Join-Path $fetched 'latest.json')) { $lj = [IO.File]::ReadAllText((Join-Path $fetched 'latest.json')) | ConvertFrom-Json }
    Yes ('-Fetch takes the merge queue''s map when it is newer than main''s trace (exit ' + $f.Code + ')') ($f.Code -eq 0 -and $f.Text -match 'The map of the merge queue''s build, run 990' -and $lj -and $lj.key -eq $qKey)
    $global:GateMapStub.Runs = @((Run $runId 'schedule' 'main' '.github/workflows/gate-map.yml' 'o/r' '2026-12-07T10:00:00Z'))
    $f = Invoke-Fetch
    Yes '  and main''s trace when that is newer' ($f.Code -eq 0 -and $f.Text -match ('The map of main''s gate trace, run ' + $runId))
    # #10805. A cancelled comparison leaves only the intermediate artifact.
    # An older workflow could leave a map under its final name before the
    # comparison ran. Neither may displace the newest complete map.
    $global:GateMapStub.Arts["$runId"] = Art 82 'gate-map-parts'
    $f = Invoke-Fetch
    Yes '  a trace kept for the comparison alone leaves the queue''s complete map in use' (
        $f.Code -eq 0 -and $f.Text.Contains("run ${runId}: it kept no gate-map") -and
        $f.Text.Contains("The map of the merge queue's build, run 990"))
    $partial = Join-Path $scratch 'partial'
    Copy-Item -LiteralPath $art -Destination $partial -Recurse
    Remove-Item -LiteralPath (Join-Path $partial $platforms)
    $global:GateMapStub.Arts["$runId"] = Art 82
    $global:GateMapStub.Zips['82'] = Zip $partial 'interrupted'
    $f = Invoke-Fetch
    Yes '  the old upload cut short before the comparison also leaves the last complete map in use' (
        $f.Code -eq 0 -and $f.Text.Contains("it holds no $platforms") -and
        (Test-Path -LiteralPath (Join-Path $fetched ($qKey + '.platforms.json'))) -and
        ([IO.File]::ReadAllText((Join-Path $fetched 'latest.json')) | ConvertFrom-Json).key -eq $qKey)
    $global:GateMapStub.Queue = @()
    $global:GateMapStub.Runs += (Run 990)
    $f = Invoke-Fetch
    Yes '  the prior nightly map is used when the newest nightly never compared the runs' (
        $f.Code -eq 0 -and $f.Text.Contains("The map of main's gate trace, run 990") -and
        (Test-Path -LiteralPath (Join-Path $fetched ($qKey + '.platforms.json'))))
    $global:GateMapStub.Runs = @($global:GateMapStub.Runs[0])
    $f = Invoke-Fetch
    Yes '  with no complete alternative the fetch fails without handing on a partial map' (
        $f.Code -eq 1 -and -not (Test-Path -LiteralPath $fetched))
    $global:GateMapStub.Arts["$runId"] = Art 77
    $global:GateMapStub.Queue = @((QueueRun 990 '2026-12-07T11:00:00Z'))
    Set-Content -LiteralPath (Join-Path $queue ($qKey + '.platforms.json')) -Value ($verdicts.Replace($commit, ('0' * 40)))
    $global:GateMapStub.Zips['81'] = Zip $queue 'wrong-commit'
    $f = Invoke-Fetch
    Yes '  a newer queue map with verdicts from another commit leaves main''s complete map in use' (
        $f.Code -eq 0 -and $f.Text.Contains('Passed over the merge queue''s build, run 990: its platforms file is of') -and
        $f.Text.Contains("The map of main's gate trace, run $runId") -and (Test-Path -LiteralPath (Join-Path $fetched $platforms)))
    Set-Content -LiteralPath (Join-Path $queue ($qKey + '.platforms.json')) -Value ('{"format":1,"commit":"' + $commit + '","harnesses":{}}')
    $global:GateMapStub.Zips['81'] = Zip $queue 'empty-verdicts'
    $f = Invoke-Fetch
    Yes '  an empty comparison cannot replace the last complete map either' (
        $f.Code -eq 0 -and $f.Text.Contains('its platforms file has no usable verdicts') -and
        $f.Text.Contains("The map of main's gate trace, run $runId"))
    $global:GateMapStub.Runs = @((Run $runId))
    $global:GateMapStub.Queue = @((QueueRun 993 '2026-12-07T09:30:00Z' 'success' 'pull_request'), (QueueRun 992 '2026-12-07T09:20:00Z' 'success' 'merge_group' 'main'), (QueueRun 991 '2026-12-07T09:10:00Z' 'failure'))
    $global:GateMapAsked = @()
    $f = Invoke-Fetch
    Yes '  it passes over a queue run that failed, ran on another branch or for another event, and takes the next' ($f.Code -eq 0 -and
        $f.Text -match 'Passed over run 993' -and $f.Text -match 'Passed over run 992' -and $f.Text -match 'Passed over run 991: [^\n]*\(failure\)' -and
        $f.Text -match ('The map of main''s gate trace, run ' + $runId) -and -not @($global:GateMapAsked | Where-Object { $_ -match '/runs/99[1-3]/artifacts' }).Count)
    $global:GateMapStub = @{ Runs = @((Run $runId)); QueueFails = $true; Arts = @{ "$runId" = (Art 77) }; Zips = @{ '77' = $goodZip } }
    $f = Invoke-Fetch
    Yes '  a listing GitHub will not give is said, and the other is read' ($f.Code -eq 0 -and $f.Text -match 'GitHub would not list the merge queue''s builds' -and $f.Text -match ('run ' + $runId))
    $global:GateMapStub = @{ Runs = @(); NightlyFails = $true; Queue = @((QueueRun 990 '2026-12-07T09:00:00Z')); Arts = @{ '990' = (Art 81) }; Zips = @{ '81' = $queueZip } }
    $f = Invoke-Fetch
    Yes '  either way round' ($f.Code -eq 0 -and $f.Text -match 'GitHub would not list main''s gate traces' -and $f.Text -match 'run 990')
    $global:GateMapStub.QueueFails = $true
    $f = Invoke-Fetch
    Yes '  and with neither it exits 1' ($f.Code -eq 1)

    # compose: the queue's map from its shares' traces and the map its pick
    # read, here the artifact's, of this same commit, so the change is none.
    $one = Join-Path $scratch 'one.jsonl.gz'
    [IO.File]::WriteAllBytes($one, (Gzip $traces[0]))
    $cGate = Join-Path $scratch 'compose-gate.txt'
    [IO.File]::WriteAllLines($cGate, [string[]]@('test-a.js', 'test-c.js', 'test-z1.js'))
    $cOut = Join-Path $scratch 'composed'
    $c = @(& node $affected compose $art $one $commit $cGate $cOut '995-1' 2>&1 | ForEach-Object { "$_" })
    $cm = $null; if (Test-Path -LiteralPath (Join-Path $cOut '995-1.map.json')) { $cm = [IO.File]::ReadAllText((Join-Path $cOut '995-1.map.json')) | ConvertFrom-Json }
    $bm = [IO.File]::ReadAllText($built) | ConvertFrom-Json
    $cl = $null; if (Test-Path -LiteralPath (Join-Path $cOut 'latest.json')) { $cl = [IO.File]::ReadAllText((Join-Path $cOut 'latest.json')) | ConvertFrom-Json }
    Yes ('Affected-Harnesses.js compose keeps the queue''s map: ' + ($c -join ' ')) ($LASTEXITCODE -eq 0 -and $cm -and $cm.commit -eq $commit -and $cl -and $cl.key -eq '995-1' -and $cl.commit -eq $commit -and
        (Test-Path -LiteralPath (Join-Path $cOut '995-1.tree.gz')) -and (Test-Path -LiteralPath (Join-Path $cOut '995-1.platforms.json')))
    Yes '  the traced harness as traced, one the change cannot reach from the base''s, and one that always ran as always' ($cm -and
        ($cm.harnesses.'test-a.js' | ConvertTo-Json -Compress -Depth 5) -eq ($bm.harnesses.'test-a.js' | ConvertTo-Json -Compress -Depth 5) -and
        ($cm.harnesses.'test-z1.js' | ConvertTo-Json -Compress -Depth 5) -eq ($bm.harnesses.'test-z1.js' | ConvertTo-Json -Compress -Depth 5) -and
        [string]$cm.harnesses.'test-c.js'.always -match '^not traced on ')
    $p = @(& node $affected pick (Join-Path $cOut '995-1.map.json') (Join-Path $cOut '995-1.tree.gz') $commit $cGate $picked 2>&1 | ForEach-Object { "$_" })
    Yes '  and pick reads it' ($LASTEXITCODE -eq 0 -and (@([IO.File]::ReadAllLines($picked)) -join ' ') -eq 'test-c.js')
    $c = @(& node $affected compose '-' $one $commit $cGate (Join-Path $scratch 'composed2') '996-1' 2>&1 | ForEach-Object { "$_" })
    Yes '  and keeps none of a gate it traced only part of, with no map to carry the rest from' ($LASTEXITCODE -ne 0 -and ($c -join ' ') -match 'no map of' -and
        -not (Test-Path -LiteralPath (Join-Path (Join-Path $scratch 'composed2') 'latest.json')))
    $noPlatforms = Join-Path $scratch 'no-platforms'
    $c = @(& node $affected compose $partial $one $commit $cGate $noPlatforms '997-1' 2>&1 | ForEach-Object { "$_" })
    Yes '  a base whose comparison never finished cannot produce a new queue map' (
        $LASTEXITCODE -ne 0 -and ($c -join ' ') -match 'platforms' -and -not (Test-Path -LiteralPath $noPlatforms))
    $win = Join-Path $scratch 'windows.jsonl'
    $lin = Join-Path $scratch 'linux.jsonl'
    Set-Content -LiteralPath $win -Value '{"name":"test-a.js","code":0,"passes":1,"skips":[]}'
    Set-Content -LiteralPath $lin -Value '{"name":"test-a.js","pid":1}'
    $c = @(& node $affected platforms $win $lin $noPlatforms $commit 2>&1 | ForEach-Object { "$_" })
    Yes '  an interrupted start log with no completed Linux harnesses cannot publish verdicts' (
        $LASTEXITCODE -ne 0 -and ($c -join ' ') -match 'no completed harnesses on Linux' -and -not (Test-Path -LiteralPath $noPlatforms))
} finally {
    Remove-Item -LiteralPath Function:\Invoke-RestMethod, Function:\Invoke-WebRequest, Variable:\GateMapStub, Variable:\GateMapAsked -ErrorAction SilentlyContinue
    foreach ($n in $keepEnv.Keys) { [Environment]::SetEnvironmentVariable($n, $keepEnv[$n]) }
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 3. build.yml and Run-Gate.ps1
$b = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo '.github') 'workflows') 'build.yml')).Replace("`r`n", "`n")
$gateJob = [regex]::Match($b, '(?ms)^  gate:\n.*?(?=^  \S)').Value
$pickJob = [regex]::Match($b, '(?ms)^  pick:\n.*?(?=^  \S)').Value
Yes 'build.yml no longer hands a map on (#4983)' (-not $b.Contains('Gate-Map.ps1 -Hand') -and $b.IndexOf("        id: gate`n") -gt 0)
Yes '  and gives its pick the job''s token for the map, with actions: read (#5183)' ($pickJob.Contains('GATE_MAP_TOKEN: ${{ github.token }}') -and $pickJob -match '(?m)^    permissions:\n      contents: read\n      actions: read\n')
Yes '  and the shares no token: they fetch nothing' (-not $gateJob.Contains('GATE_MAP_TOKEN') -and -not $gateJob.Contains('github.token'))
$rg = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Run-Gate.ps1'))
Yes 'Run-Gate.ps1 hands Gate-Map.ps1 no token on its command line (#4079)' ($rg.Contains("& (Join-Path `$Here 'Gate-Map.ps1') -Fetch `$maps 2>&1") -and -not ($rg -match '-Token\b'))
Yes 'Run-Gate.ps1 takes the token out of the environment before any harness starts' ($rg.IndexOf('Remove-Item -LiteralPath Env:GATE_MAP_TOKEN') -gt 0 -and $rg.IndexOf('Remove-Item -LiteralPath Env:GATE_MAP_TOKEN') -lt $rg.IndexOf("& (Join-Path `$Here 'Nightly-Harnesses.ps1')"))
$gm = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Gate-Map.ps1'))
Yes 'Gate-Map.ps1 has no -Hand left' (-not $gm.Contains('[switch]$Hand'))

# ---- 4. gate-map.yml
$w = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo '.github') 'workflows') 'gate-map.yml')).Replace("`r`n", "`n")
Yes 'gate-map.yml runs nightly, by hand, and on a pull request that changes the trace' ($w -match "(?m)^  schedule:\n    - cron: '[^']+'" -and $w -match '(?m)^  workflow_dispatch:' -and $w -match '(?m)^  pull_request:\n    paths:')
# After a merge that changes what runs the gate (#5296): the push paths are
# Affected-Harnesses.js FORCE's, so a merge that makes every pull request run
# the whole gate traces a new map, and no other merge does.
$pushPaths = @()
if ($w -match "(?m)^  push:\n    branches: \[main\]\n    paths:\n((?:      - .+\n)+)") { $pushPaths = @($Matches[1].Trim() -split '\n' | ForEach-Object { $_.Trim().Substring(2).Trim("'") }) }
$samples = @('.github/workflows/build.yml', '.github/workflows/build-pr.yml', '.github/workflows/nightly.yml', '.github/workflows/gate-map.yml',
    'scripts/dev/Run-Gate.ps1', 'scripts/dev/Gate-Map.ps1', 'scripts/dev/Nightly-Harnesses.ps1', 'scripts/dev/Gate-Harnesses.ps1',
    'scripts/dev/Affected-Harnesses.js', 'scripts/dev/Trace-HarnessReads.js', 'scripts/dev/Check-Change.ps1', 'tests/gate-excluded.txt',
    'tests/Harness.psm1', 'tests/helper.ps1', 'tests/helper.js', 'tests/helper.cjs', 'tests/helper.mjs', 'tests/helper.py', 'tests/helper.c',
    'tests/test-4009-gate-map.ps1', 'tests/test-3182-tested-tree.js', 'tests/test-x.py', 'tests/fixtures/a.ps1', 'tests/notes.md',
    'records/build-runners.json', 'records/github-repo-settings.json', '.gitattributes', '.gitmodules', 'game/gamemode.js',
    # #5600: the list script and a product's own test helpers force too, and
    # a product's harnesses and fixtures folders, and since #9159 the runner
    # records, do not.
    'scripts/dev/Harness-Files.ps1', 'records/pr-build-runners.json', 'records/check-runners.json', 'records/runners.json',
    'bot/tests/helper.py', 'site/tests/helper.js', 'launcher/tests/Helper.psm1', 'site/tests/test-4406-signin-failure-line.js',
    'launcher/tests/fixtures/a.ps1', 'site/tests/notes.md', 'site/public/hub.js')
# And every file in the tree as it is (#5600): a FORCE pattern that a sample
# above misses still meets the files it was written for.
$tracked = @(git -C $repo ls-files)
Yes ('the tree lists its files for the comparison ({0})' -f $tracked.Count) ($LASTEXITCODE -eq 0 -and $tracked.Count -gt 1000)
$samples = @($samples + $tracked | Select-Object -Unique)
# GitHub's filter: * is anything but /, a later ! pattern takes a path out.
$byFilter = { param($f) $hit = $false; foreach ($p in $pushPaths) { $neg = $p.StartsWith('!'); $g = $p.TrimStart('!'); $re = '^' + ([regex]::Escape($g) -replace '\\\*', '[^/]*') + '$'; if ($f -match $re) { $hit = -not $neg } }; $hit }
# FORCE's patterns are read once and matched here, since the tree is too
# many paths for one command line. They use nothing .NET reads otherwise.
$forceJs = "for(const r of require(process.argv[1]).FORCE)console.log(r[0].source)"
$forceRes = @(node -e $forceJs (Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Affected-Harnesses.js'))
Yes ('FORCE''s patterns are read ({0})' -f $forceRes.Count) ($LASTEXITCODE -eq 0 -and $forceRes.Count -ge 5)
$forced = @(foreach ($p in $samples) { if (@($forceRes | Where-Object { [regex]::IsMatch($p, $_) }).Count) { '1' } else { '0' } })
$differ = @(for ($i = 0; $i -lt $samples.Count; $i++) { if (($forced[$i] -eq '1') -ne [bool](& $byFilter $samples[$i])) { $samples[$i] } })
if ($differ.Count) { Write-Host ('  the push paths and FORCE differ for: ' + ($differ -join ', ')) }
Yes 'gate-map.yml traces again on a push to main that changes what forces the whole gate, and on no other (#5296)' ($pushPaths.Count -gt 0 -and $forced.Count -eq $samples.Count -and -not $differ.Count)
Yes '  its gate step ends 0 with the gate''s code kept, so the map is read whatever the gate did' ($w -match "(?m)^          Add-Content -LiteralPath \`$env:GITHUB_OUTPUT -Value \('code=' \+ \`$LASTEXITCODE\)\r?\n          exit 0\r?\n")
Yes '  traces on windows-2022, where node''s stats are opens the trace sees' ($w -match '(?m)^    runs-on: windows-2022$')
Yes '  checks the trace on the runner before it starts one' ($w.IndexOf('-Mode selftest') -gt 0 -and $w.IndexOf('-Mode selftest') -lt $w.IndexOf('-Mode start'))
Yes '  and needs no secret, and keeps no credentials on disk' ($w -notmatch 'secrets\.' -and $w.Contains('persist-credentials: false'))
$checkoutOf = { param($text) if ($text -match '(?m)^      - (?:name: .+\n        )?uses: actions/checkout@\S+ # v\d+(?:\.\d+)*\n        with:\n((?:          .+\n)+)') { @($Matches[1].Trim() -split '\n' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne 'persist-credentials: false' } | Sort-Object) -join ';' } else { '' } }
$gateCo = & $checkoutOf $gateJob
$jobOf = { param($name) [regex]::Match($w, '(?ms)^  ' + $name + ':\n.*?(?=^  \S|\z)').Value }
$prepJob = & $jobOf 'prepare'; $traceJob = & $jobOf 'trace'; $mapJob = & $jobOf 'map'
Yes '  checks out what the gate''s shares check out, so the trace runs the gate on the same history (#5179)' ($gateCo -ne '' -and $gateCo.Contains('fetch-depth: 0') -and $gateCo -eq (& $checkoutOf $traceJob))

# #8060: the gate in shares, a runner and a trace each, one map from all.
Yes 'the trace is a matrix of shares, as many as the job "prepare" says and nowhere else, each run to its end (#8060)' (
    $traceJob -match '(?m)^    needs: prepare$' -and $traceJob -match '(?m)^      fail-fast: false$' -and
    $traceJob.Contains('share: ${{ fromJSON(needs.prepare.outputs.shares) }}') -and $prepJob -match "(?m)^          SHARES: '\d+'$" -and
    $prepJob.Contains("('shares=' + (ConvertTo-Json -Compress -InputObject @(1..[int]`$env:SHARES)))") -and
    ([regex]::Matches($w, "SHARES: '")).Count -eq 1)
Yes '  each share runs its part of the whole gate by place, as many shares as the matrix has, not judging what prepare names (#8873)' (
    $traceJob -match '(?m)^          \.\\scripts\\dev\\Run-Gate\.ps1 -Shard \$env:SHARE -Of \$env:OF -Unjudged "\$env:UNJUDGED" -Throttle \d+ -BudgetSeconds \d+ -StartLog ' -and
    $traceJob.Contains('SHARE: ${{ matrix.share }}') -and $traceJob.Contains('OF: ${{ strategy.job-total }}') -and -not $traceJob.Contains('GATE_PLAN'))
Yes '  and keeps its own traces and start log, read from its own trace, under its share''s name' (
    $traceJob.IndexOf('-Mode read') -gt $traceJob.IndexOf('-Mode stop') -and $traceJob.IndexOf('-Mode stop') -gt $traceJob.IndexOf('-Mode start') -and
    $traceJob -match '(?ms)name: gate-trace-\$\{\{ matrix\.share \}\}\n\s+path: \|\n\s+\$\{\{ runner\.temp \}\}/gate-trace/traces\.jsonl\.gz\n\s+\$\{\{ runner\.temp \}\}/gate-trace/starts\.jsonl\n' -and
    -not $traceJob.Contains('Affected-Harnesses.js build'))
Yes '  the content build is laid once, by the job "prepare", and every run of the gate lays that one' (
    $prepJob.Contains('uses: ./.github/actions/lay-content') -and $prepJob.Contains('name: content-laid') -and
    -not $w.Substring($w.IndexOf("`n  trace:`n")).Contains('uses: ./.github/actions/lay-content') -and
    ([regex]::Matches($w, "(?m)^          name: content-laid\n          path: \`$\{\{ runner\.temp \}\}/content-laid$")).Count -eq 2 -and
    ([regex]::Matches($w, "Get-ContentBuild\.ps1 -Newest -ArtifactDir \(Join-Path \`$env:RUNNER_TEMP 'content-laid'\)")).Count -eq 2)
Yes '  the job "map" waits for every share, and builds one map from all their traces, joined' (
    $mapJob -match '(?m)^    needs: \[prepare, trace\]$' -and $mapJob.Contains('pattern: gate-trace-*') -and
    $mapJob.Contains('node scripts/dev/Affected-Harnesses.js join $joined @traces') -and
    $mapJob.IndexOf('Affected-Harnesses.js join') -lt $mapJob.IndexOf('Affected-Harnesses.js build $joined') -and
    $mapJob.Contains('Affected-Harnesses.js tree HEAD') -and $mapJob.Contains("'latest.json'"))
Yes '  and keeps none when a share kept no traces' ($mapJob.Contains('foreach ($n in $of)') -and $mapJob -match "kept no traces, so no map is kept[^\n]*'\)\n\s+exit 1\n")
Yes '  and keeps every share''s start log in one, for the job "platforms"' ($mapJob.Contains("Set-Content -LiteralPath (Join-Path `$keep 'starts.jsonl')"))
Yes '  before the comparison, only the intermediate name can hold the trace map (#10805)' (
    $mapJob -match '(?m)^          name: gate-map-parts\n          path: \$\{\{ runner\.temp \}\}/gate-map\n          retention-days: 1$' -and
    $w.Substring(0, $w.IndexOf("`n  platforms:`n")) -notmatch '(?m)^\s+name: gate-map(?:-trial)?$')

# #5293: the whole gate on Linux beside the trace, and the two runs compared
# into the same map.
$at = $w.IndexOf("`n  linux:`n"); $pt = $w.IndexOf("`n  platforms:`n")
$linuxJob = $(if ($at -gt 0 -and $pt -gt $at) { $w.Substring($at, $pt - $at) } else { '' })
$platJob = $(if ($pt -gt 0) { $w.Substring($pt) } else { '' })
Yes '  runs the whole gate on Linux too, with the start log, on the same history (#5293)' ($linuxJob -match '(?m)^    runs-on: ubuntu-latest$' -and
    $linuxJob -match '(?m)^          \./scripts/dev/Run-Gate\.ps1 -Throttle \d+ -BudgetSeconds \d+ -StartLog ' -and (& $checkoutOf $linuxJob) -eq $gateCo)
Yes '  where a harness that fails stays on Windows and leaves the job green, and no line at all is red' ($linuxJob -match '(?m)^          exit 0$' -and $linuxJob.Contains("wrote no line for any harness'; exit 1"))
Yes '  both runs keep what each harness said' ($w -match '(?ms)name: gate-starts-windows\n\s+path: \$\{\{ runner\.temp \}\}/gate-trace/starts\.jsonl' -and $linuxJob -match 'name: gate-starts-linux\n\s+path: \$\{\{ runner\.temp \}\}/gate-linux/starts\.jsonl')
Yes '  the job "platforms" waits for the map and the Linux run, and runs unless cancelled or the map was never joined' ($platJob -match "(?m)^    needs: \[map, linux\]\n    if: \`$\{\{ !cancelled\(\) && needs\.map\.result != 'skipped' \}\}$")
Yes '  compares them with Affected-Harnesses.js platforms into <key>.platforms.json, for the map''s commit' ($platJob.Contains("node scripts/dev/Affected-Harnesses.js platforms `$win `$lin (Join-Path `$map ([string]`$l.key + '.platforms.json')) ([string]`$l.commit)"))
Yes '  and keeps no platforms file when either run or the map is missing' ($platJob.Contains("'keep=false'") -and $platJob.Contains('the Linux run kept nothing') -and $platJob.Contains('the trace kept no map'))
Yes '  the comparison reads the intermediate map, and a failed download stops the job' (
    $platJob.Contains('pattern: gate-*') -and $platJob.Contains("`$map = Join-Path `$parts 'gate-map-parts'") -and
    $platJob -notmatch 'continue-on-error: true' -and $platJob.IndexOf("'keep=true'") -gt $platJob.IndexOf('Affected-Harnesses.js platforms'))
Yes '  only a successful comparison keeps gate-map on main, and gate-map-trial on a pull request' (
    ([regex]::Matches($w, '(?m)^\s+name: gate-map(?:-trial)?$')).Count -eq 2 -and
    $platJob -match "(?ms)- name: Keep the map with it\n\s+if: steps\.compare\.outputs\.keep == 'true' && github\.event_name != 'pull_request' && github\.ref == 'refs/heads/main'\n.*?name: gate-map\n.*?retention-days: 14\n.*?overwrite: true\n" -and
    $platJob -match "(?ms)- name: Keep the trial map with it\n\s+if: steps\.compare\.outputs\.keep == 'true' && github\.event_name == 'pull_request'\n.*?name: gate-map-trial\n.*?retention-days: 3\n.*?overwrite: true\n" -and
    ([regex]::Matches($platJob, '(?m)^          path: \$\{\{ runner\.temp \}\}/parts/gate-map-parts$')).Count -eq 2)

# #5961: the queue's shares under the trace, and its map kept.
$mapJobB = [regex]::Match($b, '(?ms)^  map:\n.*?(?=^  \S)').Value
Yes 'build.yml''s gate shares run on windows-2022, where the trace sees node''s stats (#5961)' ($gateJob -match '(?m)^    runs-on: windows-2022$')
Yes '  its pick hands on trace and base, and the map it measured from only when it traces' (
    $pickJob.Contains('trace: ${{ steps.pick.outputs.trace }}') -and $pickJob.Contains('base: ${{ steps.pick.outputs.base }}') -and
    $pickJob -match "(?ms)if: \$\{\{ steps\.pick\.outputs\.trace == 'true' && steps\.pick\.outputs\.base != '' \}\}\n.*?name: gate-map-base\n\s+path: \$\{\{ steps\.pick\.outputs\.base \}\}\n")
$traceStep = [regex]::Match($gateJob, '(?ms)- name: Start the trace[^\n]*\n.*?(?=\n      - name)').Value
Yes '  a share traces only when the pick says so, checking the trace first, and a trace that fails costs no verdict' (
    $traceStep -match "(?m)^        id: trace\n        if: \$\{\{ needs\.pick\.outputs\.trace == 'true' \}\}\n        continue-on-error: true$" -and
    $traceStep.IndexOf('-Mode selftest') -gt 0 -and $traceStep.IndexOf('-Mode selftest') -lt $traceStep.IndexOf('-Mode start'))
Yes '  the gate step writes a start log only under a trace that started' ($gateJob.Contains('TRACE: ${{ steps.trace.outcome }}') -and
    $gateJob -match "(?m)^          if \(\`$env:TRACE -eq 'success'\) \{$" -and $gateJob.Contains('$traced.StartLog = Join-Path $keep ''starts.jsonl''') -and
    $gateJob -match "-Report \(Join-Path \`$env:RUNNER_TEMP 'gate-report\\share\.xml'\) @traced\n")
$after = $gateJob.Substring([Math]::Max(0, $gateJob.IndexOf("        id: gate`n")))
Yes '  stops, reads only a share that passed, and keeps the traces, every step continuing on error' (
    $after -match "(?ms)- name: Stop the trace\n        id: stop\n        if: \$\{\{ !cancelled\(\) && steps\.trace\.outcome == 'success' \}\}\n        continue-on-error: true\n" -and
    $after -match "(?ms)- name: Read the trace\n        id: read\n        if: \$\{\{ !cancelled\(\) && steps\.gate\.outcome == 'success' && steps\.stop\.outcome == 'success' \}\}\n        continue-on-error: true\n" -and
    $after -match "(?ms)if: \$\{\{ !cancelled\(\) && steps\.read\.outcome == 'success' \}\}\n        continue-on-error: true\n.*?name: gate-trace-\$\{\{ matrix\.shard \}\}\n")
# #8975: the Linux shares trace the same way, with eBPF.
$gateLinuxJob = [regex]::Match($b, '(?ms)^  gate-linux:\n.*?(?=^  \S)').Value
$lTrace = [regex]::Match($gateLinuxJob, '(?ms)- name: Start the trace[^\n]*\n.*?(?=\n      - name)').Value
Yes 'a Linux share traces only when the pick says so, with eBPF, checking the trace first, and a trace that fails costs no verdict (#8975)' (
    $lTrace -match "(?m)^        id: trace\n        if: \$\{\{ needs\.pick\.outputs\.trace == 'true' \}\}\n        continue-on-error: true$" -and
    $lTrace.Contains('Trace-Gate-Linux.ps1 -Mode selftest') -and $lTrace.IndexOf('-Mode selftest') -lt $lTrace.IndexOf('-Mode start'))
Yes '  its gate step writes a start log only under a trace that started' ($gateLinuxJob.Contains('TRACE: ${{ steps.trace.outcome }}') -and
    $gateLinuxJob -match "-Platform Linux -Throttle 6 -BudgetSeconds 1200 -Report \(Join-Path \`$env:RUNNER_TEMP 'gate-report/share\.xml'\) @traced\n")
$lAfter = $gateLinuxJob.Substring([Math]::Max(0, $gateLinuxJob.IndexOf("        id: gate`n")))
Yes '  stops, reads only a share that passed, and keeps the traces as the Linux share''s, every step continuing on error' (
    $lAfter -match "(?ms)- name: Stop the trace\n        id: stop\n        if: \$\{\{ !cancelled\(\) && steps\.trace\.outcome == 'success' \}\}\n        continue-on-error: true\n" -and
    $lAfter -match "(?ms)- name: Read the trace\n        id: read\n        if: \$\{\{ !cancelled\(\) && steps\.gate\.outcome == 'success' && steps\.stop\.outcome == 'success' \}\}\n        continue-on-error: true\n" -and
    $lAfter -match "(?ms)if: \$\{\{ !cancelled\(\) && steps\.read\.outcome == 'success' \}\}\n        continue-on-error: true\n.*?name: gate-trace-linux-\$\{\{ matrix\.shard \}\}\n")
Yes '  and the job "map" takes every Linux share''s traces too, keeping no map when one kept none' ($mapJobB.Contains('LINUX_SHARES: ${{ needs.pick.outputs.linux_shares }}') -and $mapJobB.Contains("Name = 'gate-trace-linux-'"))
Yes '  the job "map" waits for the Windows and Linux shares, runs only when those that ran passed under the trace, and never fails the run' (
    $mapJobB -match "(?m)^    needs: \[pick, gate, gate-linux\]\n(    #.*\n)*    if: \$\{\{ !cancelled\(\) && needs\.pick\.outputs\.trace == 'true' && \(needs\.gate\.result == 'success' \|\| needs\.gate\.result == 'skipped'\) && \(needs\.gate-linux\.result == 'success' \|\| needs\.gate-linux\.result == 'skipped'\) \}\}$" -and
    $mapJobB -match '(?m)^    continue-on-error: true$' -and -not ($mapJobB -match '(?m)\bexit 1\b') -and -not $mapJobB.Contains('github.token'))
Yes '  joins the shares'' traces and composes them with the map the pick read, kept as gate-map' (
    $mapJobB.Contains('pattern: gate-trace-*') -and $mapJobB.Contains('name: gate-map-base') -and
    $mapJobB.IndexOf('Affected-Harnesses.js join') -gt 0 -and $mapJobB.IndexOf('Affected-Harnesses.js join') -lt $mapJobB.IndexOf('Affected-Harnesses.js compose') -and
    $mapJobB -match "(?ms)if: \$\{\{ steps\.compose\.outputs\.kept == 'true' \}\}\n.*?name: gate-map\n")
$prw = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $repo '.github') 'workflows') 'build-pr.yml')).Replace("`r`n", "`n")
# build-pr.yml has the map job's steps in its last job, after the verdict,
# each under the job's own condition and continuing on error, so the queue's
# build waits for one runner at its end and not two (Build-PrWorkflow.js).
$resultJob = [regex]::Match($prw, '(?ms)^  result:\n.*\z').Value
$stepsOf = { param($text) @([regex]::Matches($text, '(?m)(?:^ {6}#.*\n)*^ {6}- name: .*\n(?:^ {8}.*\n)*') | ForEach-Object { $_.Value }) }
$bareOf = { param($step) $step -replace '(?m)^ {8}(if|continue-on-error): .*\n', '' }
$when = "needs.pick.outputs.trace == 'true' && (needs.gate.result == 'success' || needs.gate.result == 'skipped') && (needs.gate-linux.result == 'success' || needs.gate-linux.result == 'skipped')"
$wantSteps = @(& $stepsOf $mapJobB)
$hasSteps = @(& $stepsOf $resultJob)
$verdictAt = [array]::FindIndex([string[]]$hasSteps, [Predicate[string]] { param($s) $s.Contains('- name: The tree checks, bot harnesses, launcher build and gate passed') })
$wrong = @(foreach ($s in $wantSteps) {
    $bare = & $bareOf $s
    $at = [array]::FindIndex([string[]]$hasSteps, [Predicate[string]] { param($h) (& $bareOf $h) -eq $bare })
    $own = [regex]::Match($s, '(?m)^ {8}if: \$\{\{ (.+) \}\}$').Groups[1].Value
    $cond = '        if: ${{ ' + $when + $(if ($own) { ' && ' + $own }) + " }}`n        continue-on-error: true`n"
    if ($at -le $verdictAt -or -not $hasSteps[$at].Contains($cond)) { ([regex]::Match($s, '- name: (.*)').Groups[1].Value) }
})
if ($wrong.Count) { Write-Host ('  not as build.yml has them: ' + ($wrong -join ', ')) }
Yes ('  and build-pr.yml keeps it in its last job, all ' + $wantSteps.Count + ' steps after the verdict, each on the same condition and costing no verdict') (
    $wantSteps.Count -eq 6 -and $verdictAt -ge 0 -and -not $wrong.Count -and $prw -notmatch '(?m)^  map:$')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
