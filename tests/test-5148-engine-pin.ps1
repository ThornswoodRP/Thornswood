<#
  test-5148-engine-pin.ps1

      pwsh -NoProfile -File .\tests\test-5148-engine-pin.ps1

  Issue #5148: the engine pin follows the fork by itself. This holds
    1. the pin blocks of THIRD-PARTY.md and site\data\site\credits.md to the
       records, as Write-EnginePinText.ps1 -Check does, so a hand edit inside
       one, or a record moved without the pages, is red here;
    2. Update-EnginePinText over a planted checkout: a moved record makes
       -Check name the blocks, a write makes them match, the page keeps its
       own line ends, the text outside the blocks is left as it was, and main's
       engine is read from the page and kept;
    3. Get-EnginePinStep over stand-in GitHub answers, one for each step
       engine-pin.yml takes, and that it never starts engine.yml again for a
       head whose record ended red;
    4. Get-EnginePinNotes: the fork pull requests by merge commit, the
       Thornswood issues they name, and their Test tasks and explicitly authored
       known issues in the shape
       done-on-merge.yml reads, each ending where done-on-merge.yml and
       bot/pr_tasks.py end one, so a link under a fork's test task stays out
       of the pin (#8117);
    5. engine-pin.yml's shape: the tick, the three jobs, which token each
       holds, that only the read only job runs the npm build, every action by
       commit, and no secret or self-hosted runner;
    6. that engine.yml's runs carry the commit in their title, that
       build-pr.yml can be started on the pin branch, and that the record of
       GitHub's settings lets the run's token open pull requests (Patrick's
       yes, 31 Oct 2026).

  Read only, apart from a planted folder under TEMP, which it removes. Runs
  anywhere pwsh runs and asks GitHub nothing.
#>
[CmdletBinding()]
param()
$env:THORNSWOOD_HARNESS = '1'
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$root = Split-Path -Parent $Here
. (Join-Path $root 'scripts/release/ForkEngineBuild.ps1')
. (Join-Path $root 'scripts/release/EnginePin.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# ---- 1. the pages match the records ------------------------------------------
$diff = @(Update-EnginePinText -Repo $root -Check)
Yes ('every pin block of THIRD-PARTY.md and credits.md matches the records (' + $(if ($diff.Count) { 'differs: ' + ($diff -join '; ') } else { 'all eight' }) + ')') ($diff.Count -eq 0)
$facts = Get-EnginePinFacts $root
Yes 'the records name one engine, and the facts read from them' ($facts.Commit -match '^[0-9a-f]{40}$' -and $facts.ServerSha256 -match '^[0-9a-f]{64}$' -and $facts.FrontFiles -gt 0)

# ---- 2. a planted checkout ---------------------------------------------------
$plant = Join-Path ([IO.Path]::GetTempPath()) ('test-5148-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
try {
    foreach ($d in 'records', 'site/data/site') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $plant $d) }
    foreach ($f in 'records/server-build.json', 'records/client-build.json', 'records/front-build.json', 'records/client-licences.json', 'site/data/site/credits.md') {
        Copy-Item -LiteralPath (Join-Path $root $f) -Destination (Join-Path $plant $f)
    }
    # THIRD-PARTY.md with CR LF, as a Windows checkout holds it.
    $tp = [IO.File]::ReadAllText((Join-Path $root 'THIRD-PARTY.md')).Replace("`r`n", "`n").Replace("`n", "`r`n")
    [IO.File]::WriteAllText((Join-Path $plant 'THIRD-PARTY.md'), $tp, (New-Object Text.UTF8Encoding($false)))
    $main = Get-EnginePinMain $plant
    Yes 'the engine main runs is read from "On our servers"' ($main -match '^[0-9a-f]{40}$')
    Yes 'the planted checkout matches as it is, CR LF and all' (@(Update-EnginePinText -Repo $plant -Check).Count -eq 0)

    $new = 'abcdef0123456789abcdef0123456789abcdef01'
    $sp = Join-Path $plant 'records/server-build.json'
    $s = [IO.File]::ReadAllText($sp) | ConvertFrom-Json
    $s.source.commit = $new; $s.sha256 = ('5' * 64)
    [IO.File]::WriteAllText($sp, ($s | ConvertTo-Json -Depth 10))
    foreach ($n in 'client-build.json', 'front-build.json', 'client-licences.json') {
        $p = Join-Path $plant "records/$n"
        $j = [IO.File]::ReadAllText($p) | ConvertFrom-Json
        $j.forkCommit = $(if ($n -ne 'front-build.json') { $new.Substring(0, 8) } else { $new })
        # The fork's skymp5-front changed too, so build.js has a new size and hash (#6200).
        if ($n -eq 'front-build.json') { $j.files.'build.js'.sha256 = ('7' * 64); $j.files.'build.js'.bytes = 1234567 }
        [IO.File]::WriteAllText($p, ($j | ConvertTo-Json -Depth 10))
    }
    $named = @(Update-EnginePinText -Repo $plant -Check)
    Yes ('a moved source record makes -Check name its five source blocks (' + ($named -join '; ') + ')') ($named.Count -eq 5)
    $wrote = @(Update-EnginePinText -Repo $plant)
    Yes 'a write changes the two pages' ($wrote.Count -eq 2)
    Yes '  and then every block matches' (@(Update-EnginePinText -Repo $plant -Check).Count -eq 0)
    $after = [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md'))
    Yes '  THIRD-PARTY.md keeps its CR LF line ends' (-not ($after -replace "`r`n", '').Contains("`n"))
    Yes '  it names the new commit and the new SHA256' ($after.Contains($new) -and $after.Contains('5' * 64))
    $frontBlock = [regex]::Match($after, '(?s)<!-- engine-pin:front -->(.*?)<!-- /engine-pin:front -->').Groups[1].Value
    Yes '  and the new build.js by its size and hash, not the old ones' ($frontBlock.Contains('7' * 64) -and $frontBlock.Contains('Its build.js is 1,234,567') -and -not $frontBlock.Contains($facts.FrontJsSha256))
    Yes '  and no longer the old commit, apart from main''s' (-not $after.Contains($facts.Commit) -or $facts.Commit -eq $main)
    Yes '  main''s engine is kept' ((Get-EnginePinMain $plant) -eq $main)
    $outside = { param($t) ([regex]::Replace($t.Replace("`r`n", "`n"), '(?ms)^[ ]*<!-- engine-pin:(\w+) -->\n.*?^[ ]*<!-- /engine-pin:\1 -->', '')) }
    Yes '  the text outside the blocks is as it was' ((& $outside $after) -eq (& $outside $tp))
    $cr = [IO.File]::ReadAllText((Join-Path $plant 'site/data/site/credits.md'))
    Yes '  credits.md links the new commit' ($cr.Contains("/tree/$new)"))

    # Main runs the pin: "Main runs ... as well" and one source link.
    $null = Update-EnginePinText -Repo $plant -Main $new
    $same = [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md'))
    Yes 'when main runs the pin the page says so, with one source link' ($same.Contains("Main runs ``$new`` as well") -and -not $same.Contains('For the engine Main runs until then'))
    Yes '  and main is read back from that line' ((Get-EnginePinMain $plant) -eq $new)

    # A new link layout brings new ports and fork libraries, not just a new SHA.
    $lp = Join-Path $plant 'records/client-licences.json'
    $licences = [IO.File]::ReadAllText($lp) | ConvertFrom-Json
    $licences.ports | Add-Member -NotePropertyName 'fixture-port' -NotePropertyValue ([pscustomobject]@{
        version = '1.2.3'; licence = 'fixture-declaration'; in = @('Data\SKSE\Plugins\MpClientPlugin.dll')
    })
    $licences.libraries | Add-Member -NotePropertyName 'fixture-library' -NotePropertyValue ([pscustomobject]@{
        kind = 'fork'; version = $null; licence = $null; in = @('Data/SKSE/Plugins/MpClientPlugin.dll')
    })
    [IO.File]::WriteAllText($lp, ($licences | ConvertTo-Json -Depth 10))
    $tables = @(Update-EnginePinText -Repo $plant -Check)
    Yes 'changed measured libraries name exactly the two inventory blocks' ($tables.Count -eq 2 -and $tables -contains 'THIRD-PARTY.md ports' -and $tables -contains 'THIRD-PARTY.md libraries')
    $tableWrote = @(Update-EnginePinText -Repo $plant)
    Yes 'a library-only change writes only THIRD-PARTY.md' ($tableWrote.Count -eq 1 -and $tableWrote[0] -eq 'THIRD-PARTY.md')
    $measuredPage = [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md'))
    Yes 'both measured rows retain declared values and normalize their file leaves' ($measuredPage.Contains('| fixture-port | 1.2.3 | fixture-declaration | `MpClientPlugin.dll` |') -and $measuredPage.Contains('| fixture-library | the fork''s | not declared; its text is in `fixture-library.txt` | `MpClientPlugin.dll` |'))

    # A dependency patch must update the npm notice rows with its actual record.
    $fp = Join-Path $plant 'records/front-build.json'
    $front = [IO.File]::ReadAllText($fp) | ConvertFrom-Json
    $front.packages | Add-Member -NotePropertyName 'npm-fixture-package-7.29.19' -NotePropertyValue ([pscustomobject]@{ package = 'fixture-package'; version = '7.29.19'; licence = 'MIT' })
    [IO.File]::WriteAllText($fp, ($front | ConvertTo-Json -Depth 10))
    $npm = @(Update-EnginePinText -Repo $plant -Check)
    Yes 'changed npm package inventory names only the generated front package block' ($npm.Count -eq 1 -and $npm[0] -eq 'THIRD-PARTY.md front-packages')
    $null = Update-EnginePinText -Repo $plant
    $withNpm = [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md'))
    Yes 'the new npm dependency has its exact version, licence and text file' $withNpm.Contains('| fixture-package | 7.29.19 | MIT | `npm-fixture-package-7.29.19.txt` |')
    [IO.File]::WriteAllText($fp, ([IO.File]::ReadAllText((Join-Path $root 'records/front-build.json')) | ConvertFrom-Json | ForEach-Object { $_.forkCommit = $new; $_.files.'build.js'.sha256 = '7' * 64; $_.files.'build.js'.bytes = 1234567; $_ } | ConvertTo-Json -Depth 10))
    $null = Update-EnginePinText -Repo $plant
    Yes 'generated inventory tables round trip through Check' (@(Update-EnginePinText -Repo $plant -Check).Count -eq 0)
    Yes 'library updates preserve unrelated text and the credits page' ((& $outside $same) -eq (& $outside $measuredPage) -and [IO.File]::ReadAllText((Join-Path $plant 'site/data/site/credits.md')).Contains("/tree/$new)"))
    $badRecord = [IO.File]::ReadAllText($lp) | ConvertFrom-Json
    $badRecord.forkCommit = '0' * 8
    [IO.File]::WriteAllText($lp, ($badRecord | ConvertTo-Json -Depth 10))
    $threw = $false; try { $null = Update-EnginePinText -Repo $plant } catch { $threw = $true }
    Yes 'a licence record from another client stops before writing pages' ($threw -and [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md')) -eq $measuredPage)
    $badRecord = [IO.File]::ReadAllText($lp) | ConvertFrom-Json
    $badRecord.forkCommit = $licences.forkCommit
    $badRecord.ports.'fixture-port'.in = @()
    [IO.File]::WriteAllText($lp, ($badRecord | ConvertTo-Json -Depth 10))
    $threw = $false; try { $null = Update-EnginePinText -Repo $plant } catch { $threw = $true }
    Yes 'a measured port with no client association stops before writing pages' ($threw -and [IO.File]::ReadAllText((Join-Path $plant 'THIRD-PARTY.md')) -eq $measuredPage)
    [IO.File]::WriteAllText($lp, ($licences | ConvertTo-Json -Depth 10))
    foreach ($table in 'ports', 'libraries') {
        [IO.File]::WriteAllText((Join-Path $plant 'THIRD-PARTY.md'), $measuredPage.Replace("<!-- /engine-pin:$table -->", ''))
        $threw = $false; try { $null = Update-EnginePinText -Repo $plant } catch { $threw = $true }
        Yes "a missing $table end marker stops its write" $threw
        [IO.File]::WriteAllText((Join-Path $plant 'THIRD-PARTY.md'), $measuredPage)
    }

    $broken = $after -replace '<!-- /engine-pin:front -->', ''
    [IO.File]::WriteAllText((Join-Path $plant 'THIRD-PARTY.md'), $broken)
    $threw = $false; try { $null = Update-EnginePinText -Repo $plant } catch { $threw = $true }
    Yes 'a block with no end marker stops the write' $threw
    Yes '  and -Check names it' (@(Update-EnginePinText -Repo $plant -Check | Where-Object { $_ -match 'front' }).Count -eq 1)
} finally {
    Remove-Item -LiteralPath $plant -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 3. the step, over stand-in answers --------------------------------------
$H = '1111111111111111111111111111111111111111'
$P = '2222222222222222222222222222222222222222'
function New-World { return @{ head = $H; prs = @(); files = @{}; branchPin = $null; pinBehind = 0; pinCheck = $null; pinNote = $null; noteSaid = @(); pinMergeable = $null; queuedPr = $null; forkRuns = @(); arts = @{}; engineRuns = @(); compare = @{} } }
function Get-Answer($w) {
    $PinHead = '6666666666666666666666666666666666666666'
    return {
        param([string]$path)
        if ($path -eq 'repos/ThornswoodRP/Thornswood/branches/engine-pin%2Fnext') { return [pscustomobject]@{ commit = [pscustomobject]@{ sha = $PinHead } } }
        if ($path -eq "repos/ThornswoodRP/Thornswood/commits/$PinHead/check-runs?check_name=Build%20check%20result") { return [pscustomobject]@{ check_runs = @($w.pinCheck | Where-Object { $_ }) } }
        if ($path -eq "repos/ThornswoodRP/Thornswood/commits/$PinHead/check-runs?check_name=Release%20note") { return [pscustomobject]@{ check_runs = @($w.pinNote | Where-Object { $_ }) } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/check-runs/700/annotations*') { return , @($w.noteSaid) }
        if ($path -match '^repos/ThornswoodRP/Thornswood/pulls/(\d+)$') { return [pscustomobject]@{ number = [int]$Matches[1]; mergeable = $w.pinMergeable } }
        if ($path -like 'repos/ThornswoodRP/skymp/branches/*') { return [pscustomobject]@{ commit = [pscustomobject]@{ sha = $w.head } } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/pulls?state=open*') { return , @($w.prs) }
        if ($path -match '^repos/ThornswoodRP/Thornswood/pulls/(\d+)/files') { return , @($w.files[[int]$Matches[1]]) }
        if ($path -like 'repos/ThornswoodRP/Thornswood/contents/engine/skymp*') { if ($w.branchPin) { return [pscustomobject]@{ sha = $w.branchPin } } ; throw 'Not Found (HTTP 404)' }
        if ($path -eq 'repos/ThornswoodRP/Thornswood/compare/main...engine-pin/next') { if ($w.branchPin) { return [pscustomobject]@{ behind_by = $w.pinBehind } } ; throw 'Not Found (HTTP 404)' }
        if ($path -like 'repos/ThornswoodRP/skymp/actions/workflows/*') { return [pscustomobject]@{ workflow_runs = @($w.forkRuns) } }
        if ($path -match '^repos/ThornswoodRP/skymp/actions/runs/(\d+)/artifacts') { return [pscustomobject]@{ artifacts = @($w.arts[[long]$Matches[1]]) } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/actions/workflows/engine.yml/runs*') { return [pscustomobject]@{ workflow_runs = @($w.engineRuns) } }
        if ($path -match '^repos/ThornswoodRP/skymp/compare/([0-9a-f]{40})\.\.\.([0-9a-f]{40})$') {
            $k = $Matches[1] + '...' + $Matches[2]
            if ($w.compare.ContainsKey($k)) { return [pscustomobject]@{ status = $w.compare[$k] } }
        }
        throw "the stand-in has no answer for $path"
    }.GetNewClosure()
}
function Step($w, [string]$pin = $P) {
    $queued = { param([int]$number) return ($number -eq $w.queuedPr) }.GetNewClosure()
    return (Get-EnginePinStep $pin (Get-Answer $w) $queued)
}
$green = [pscustomobject]@{ id = 7; status = 'completed'; conclusion = 'success'; head_sha = $H; head_branch = 'thornswood/engine-changes'; event = 'push'; html_url = 'https://example/7'; repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' }; head_repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' } }
$art = [pscustomobject]@{ name = "thornswood-engine-$H"; expired = $false }

$w = New-World
Yes 'pinned: main pins the fork''s head' ((Step $w $H).Step -eq 'pinned')

$w = New-World
$w.prs = @([pscustomobject]@{ number = 41; html_url = 'u'; head = [pscustomobject]@{ ref = 'claude/pin-by-hand' } })
$w.files[41] = @([pscustomobject]@{ filename = 'engine/skymp'; sha = $H })
$w.compare["$P...$H"] = 'ahead'
$s = Step $w
Yes 'aside: another open pull request moves engine/skymp, and it is named' ($s.Step -eq 'aside' -and $s.Pr -eq 41)
$w.files[41] = @([pscustomobject]@{ filename = 'README.md' })
Yes '  a pull request that does not move it is no reason to wait' ((Step $w).Step -ne 'aside')
# 20 Dec 2026: draft #9355 pinned the commit main pinned since, and its files
# list still named engine/skymp, so every look stood aside for it.
$w.files[41] = @([pscustomobject]@{ filename = 'engine/skymp'; sha = $P })
Yes '  a pull request that pins the commit main pins already is no reason to wait (#9355)' ((Step $w).Step -ne 'aside')
$Old = '3333333333333333333333333333333333333333'
$w.files[41] = @([pscustomobject]@{ filename = 'engine/skymp'; sha = $Old })
$w.compare["$P...$Old"] = 'behind'
Yes '  nor one that pins a commit behind main''s pin' ((Step $w).Step -ne 'aside')
$w.compare["$P...$Old"] = 'diverged'
$s = Step $w
Yes '  one that pins a commit off main''s line goes first' ($s.Step -eq 'aside' -and $s.Pr -eq 41)

$w = New-World
$w.branchPin = $H
$s = Step $w
Yes 'ready: engine-pin/next pins the head, with no pull request open' ($s.Step -eq 'ready' -and -not $s.Pr)
$w.prs = @([pscustomobject]@{ number = 42; html_url = 'u'; head = [pscustomobject]@{ ref = $EnginePinBranch } })
$s = Step $w
Yes '  and with its pull request open, which is not a reason to stand aside' ($s.Step -eq 'ready' -and $s.Pr -eq 42)
# #4523: a pin branch made before main moved is made again only when that
# matters. On 10 Nov 2026 the pin of 3ac482a6 sat red on an old main whose
# failures #5719 had fixed, and every look called it ready. Behind main
# alone is no reason: main moves on every merge.
function Check-Run([long]$id, [string]$status, $conclusion) { return [pscustomobject]@{ id = $id; name = 'Build check result'; status = $status; conclusion = $conclusion } }
function New-Behind {
    $w = New-World
    $w.branchPin = $H; $w.pinBehind = 3
    $w.prs = @([pscustomobject]@{ number = 42; html_url = 'u'; head = [pscustomobject]@{ ref = $EnginePinBranch } })
    $w.forkRuns = @($green); $w.arts[[long]7] = $art
    $w.engineRuns = @([pscustomobject]@{ id = 95; status = 'completed'; conclusion = 'success'; display_title = "Engine build of $H"; html_url = 'u' })
    return $w
}
$w = New-Behind; $w.pinCheck = Check-Run 300 'completed' 'success'
$s = Step $w
Yes '  behind main and green stays ready (#4523)' ($s.Step -eq 'ready' -and $s.Pr -eq 42)
$w = New-Behind; $w.pinCheck = Check-Run 301 'queued' $null
Yes '  behind main with its check queued stays ready' ((Step $w).Step -eq 'ready')
$w = New-Behind; $w.pinCheck = Check-Run 302 'in_progress' $null
Yes '  behind main with its check running stays ready' ((Step $w).Step -eq 'ready')
$w = New-Behind
Yes '  behind main with no check yet stays ready' ((Step $w).Step -eq 'ready')
$w = New-Behind; $w.pinCheck = @((Check-Run 303 'completed' 'failure'), (Check-Run 304 'completed' 'success'))
Yes '  the newest run of the check is the one read: a green re-run after a red stays ready' ((Step $w).Step -eq 'ready')
$w = New-Behind; $w.pinCheck = Check-Run 305 'completed' 'failure'
$s = Step $w
Yes '  behind main and red goes to pin from the same record, and says why' ($s.Step -eq 'pin' -and $s.Run -eq 95 -and $s.Pr -eq 42 -and $s.Why -match 'behind main and its Build check result at 666666666666 ended failure')
$w = New-Behind; $w.pinCheck = Check-Run 306 'completed' 'success'; $w.pinMergeable = $false
$s = Step $w
Yes '  behind main and conflicting goes to pin, and says why' ($s.Step -eq 'pin' -and $s.Why -match 'conflicts with main')
$w = New-Behind; $w.pinCheck = Check-Run 307 'completed' 'failure'; $w.pinBehind = 0
Yes '  red but not behind main stays ready: a remake would change nothing' ((Step $w).Step -eq 'ready')

# #8796: record the newer fork build while the old pin is queued. Once
# the record is ready, leave the queued branch for its merge or dequeue.
$w = New-Behind; $w.branchPin = $P; $w.pinBehind = 0; $w.queuedPr = 42
$recorded = $w.engineRuns
$w.engineRuns = @()
Yes 'record: the fork can be recorded while the older pin is queued' ((Step $w).Step -eq 'record')
$w.engineRuns = $recorded
$s = Step $w
Yes 'queued: the newer record is ready but the older pull request keeps its branch' ($s.Step -eq 'queued' -and $s.Pr -eq 42 -and $s.Run -eq 95 -and $s.Head -eq $H)
$w.queuedPr = $null
Yes 'pin: once the previous pull request leaves the queue, the recorded head can be pushed' ((Step $w).Step -eq 'pin')

$w = New-World
$w.forkRuns = @([pscustomobject]@{ id = 8; status = 'in_progress'; conclusion = $null; head_sha = $H; head_branch = 'thornswood/engine-changes'; event = 'push'; html_url = 'https://example/8'; repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' }; head_repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' } })
Yes 'building: the fork is still building the head' ((Step $w).Step -eq 'building')

$w = New-World
Yes 'no-build: the fork has no build of the head' ((Step $w).Step -eq 'no-build')

# While the head builds, the newest earlier head since the pin that the fork
# built green goes first (1 Nov 2026: d566413 was built and waiting when
# 561ca60 merged, and the pin waited again).
$E = '4444444444444444444444444444444444444444'
$O = '5555555555555555555555555555555555555555'
function Fork-Run([long]$id, [string]$sha, [string]$status, $conclusion) {
    return [pscustomobject]@{ id = $id; status = $status; conclusion = $conclusion; head_sha = $sha; head_branch = 'thornswood/engine-changes'; event = 'push'; html_url = "https://example/$id"; repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' }; head_repository = [pscustomobject]@{ id = 1375283516; full_name = 'ThornswoodRP/skymp' } }
}
function New-Building {
    $w = New-World
    $w.forkRuns = @((Fork-Run 12 $H 'in_progress' $null), (Fork-Run 11 $E 'completed' 'success'), (Fork-Run 10 $O 'completed' 'success'))
    $w.arts[[long]11] = [pscustomobject]@{ name = "thornswood-engine-$E"; expired = $false }
    $w.arts[[long]10] = [pscustomobject]@{ name = "thornswood-engine-$O"; expired = $false }
    $w.compare["$E...$H"] = 'ahead'; $w.compare["$P...$E"] = 'ahead'
    $w.compare["$O...$H"] = 'ahead'; $w.compare["$P...$O"] = 'behind'
    return $w
}
$w = New-Building
$s = Step $w
Yes 'record: while the head builds, the newest earlier head the fork built is the one recorded' ($s.Step -eq 'record' -and $s.Head -eq $E -and $s.ForkHead -eq $H)
$w.engineRuns = @([pscustomobject]@{ id = 94; status = 'completed'; conclusion = 'success'; display_title = "Engine build of $E"; html_url = 'u' })
$s = Step $w
Yes '  pin: and once engine.yml recorded it, it is the commit pinned' ($s.Step -eq 'pin' -and $s.Head -eq $E -and $s.Run -eq 94)
$w.branchPin = $E
$s = Step $w
Yes '  ready: engine-pin/next pinning it already is nothing more to do until the head is built' ($s.Step -eq 'ready' -and $s.Head -eq $E -and $s.Why -match 'still building')
$w = New-Building
$w.branchPin = $E; $w.pinBehind = 2; $w.pinCheck = Check-Run 308 'completed' 'failure'
$w.engineRuns = @([pscustomobject]@{ id = 96; status = 'completed'; conclusion = 'success'; display_title = "Engine build of $E"; html_url = 'u' })
$s = Step $w
Yes '  behind main and red while the head builds: made again, and both reasons are said (#4523)' ($s.Step -eq 'pin' -and $s.Head -eq $E -and $s.Why -match 'behind main' -and $s.Why -match 'still building')
$w = New-Building
$w.compare["$E...$H"] = 'diverged'
$s = Step $w
Yes '  a build of a commit the head is not ahead of (lost to a force push) is passed over' ($s.Step -eq 'building' -and $s.Head -eq $H)
$w = New-Building
$w.compare["$P...$E"] = 'behind'
Yes '  a build the pin is ahead of is never the target, nor any older one' ((Step $w).Step -eq 'building')
$w = New-Building
foreach ($run in $w.forkRuns) { $run.repository = [pscustomobject]@{ id = 1375283516; full_name = 'Thornswood/skymp' } }
$s = Step $w
Yes '  a build is the fork''s by its repository id, not its name, which an org move changes (#5228)' ($s.Step -eq 'record' -and $s.Head -eq $E)
$w = New-Building
$w.forkRuns = @((Fork-Run 12 $H 'in_progress' $null), (Fork-Run 11 $E 'completed' 'failure'))
Yes '  an earlier head whose build ended red is not one' ((Step $w).Step -eq 'building')

$w = New-World
$w.forkRuns = @($green); $w.arts[[long]7] = $art
Yes 'record: the head is built and nothing recorded it' ((Step $w).Step -eq 'record')
$w.engineRuns = @([pscustomobject]@{ id = 90; status = 'completed'; conclusion = 'success'; display_title = 'Engine build of 3333333333333333333333333333333333333333'; html_url = 'u' })
Yes '  a record of another commit is not this one''s' ((Step $w).Step -eq 'record')
$w.engineRuns = @([pscustomobject]@{ id = 91; status = 'in_progress'; conclusion = $null; display_title = "Engine build of $H"; html_url = 'u' })
Yes 'recording: engine.yml is recording the head' ((Step $w).Step -eq 'recording')
$w.engineRuns = @([pscustomobject]@{ id = 92; status = 'completed'; conclusion = 'success'; display_title = "Engine build of $H"; html_url = 'u' })
$s = Step $w
Yes 'pin: engine.yml recorded the head green, and its run is named' ($s.Step -eq 'pin' -and $s.Run -eq 92)
$w.engineRuns = @([pscustomobject]@{ id = 93; status = 'completed'; conclusion = 'failure'; display_title = "Engine build of $H"; html_url = 'u' },
                  [pscustomobject]@{ id = 92; status = 'completed'; conclusion = 'success'; display_title = "Engine build of $H"; html_url = 'u' })
$s = Step $w
Yes 'red: the newest record of the head ended red, which is said and never started again' ($s.Step -eq 'red' -and $s.Run -eq 93)

# ---- 3b. a merge that can cure a red pin (#10179) -----------------------------
$PinHead = '6666666666666666666666666666666666666666'
$Base = '7777777777777777777777777777777777777777'
$M1 = '8888888888888888888888888888888888888888'
$M2 = '9999999999999999999999999999999999999999'
function New-Red {
    return @{
        prs = @([pscustomobject]@{ number = 42 }); mergeable = $true; asked = (New-Object System.Collections.Generic.List[string])
        check = [pscustomobject]@{ id = 500; name = 'Build check result'; status = 'completed'; conclusion = 'failure'; details_url = 'https://github.com/ThornswoodRP/Thornswood/actions/runs/600/job/500' }
        jobs = @([pscustomobject]@{ id = 501; name = 'Gate harnesses (2 of 4, what the change reaches)'; conclusion = 'failure' }, [pscustomobject]@{ id = 502; name = 'Gate harnesses (1 of 4, what the change reaches)'; conclusion = 'success' }, [pscustomobject]@{ id = 500; name = 'Build check result'; conclusion = 'failure' })
        notes = @([pscustomobject]@{ path = 'tests/test-temp-folder.ps1'; annotation_level = 'failure' }, [pscustomobject]@{ path = '.github'; annotation_level = 'failure' }, [pscustomobject]@{ path = 'tests/test-other.ps1'; annotation_level = 'warning' })
        queue = @{ $Base = 610; $M1 = 611; $M2 = 612 }; ran = @{ 610 = @('tests/test-a.js'); 611 = @('tests/test-a.js'); 612 = @('tests/test-temp-folder.ps1', 'tests/test-a.js') }; files = @{}
    }
}
function Cure($w, [string[]]$commits = @($M1, $M2)) {
    $get = {
        param([string]$path)
        $w.asked.Add($path)
        if ($path -eq 'repos/ThornswoodRP/Thornswood/pulls?state=open&head=ThornswoodRP%3Aengine-pin%2Fnext') { return , @($w.prs) }
        if ($path -eq 'repos/ThornswoodRP/Thornswood/pulls/42') { return [pscustomobject]@{ number = 42; mergeable = $w.mergeable } }
        if ($path -eq 'repos/ThornswoodRP/Thornswood/branches/engine-pin%2Fnext') { return [pscustomobject]@{ commit = [pscustomobject]@{ sha = $PinHead; parents = @([pscustomobject]@{ sha = $Base }) } } }
        if ($path -eq "repos/ThornswoodRP/Thornswood/commits/$PinHead/check-runs?check_name=Release%20note") { return [pscustomobject]@{ check_runs = @($w.note | Where-Object { $_ }) } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/check-runs/700/annotations*') { return , @($w.noteSaid) }
        if ($path -like "repos/ThornswoodRP/Thornswood/commits/$PinHead/check-runs*") { return [pscustomobject]@{ check_runs = @($w.check | Where-Object { $_ }) } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/actions/runs/600/jobs*') { return [pscustomobject]@{ jobs = @($w.jobs) } }
        if ($path -like 'repos/ThornswoodRP/Thornswood/check-runs/501/annotations*') { return , @($w.notes) }
        if ($path -match '/actions/workflows/build-pr\.yml/runs\?event=merge_group&status=success&head_sha=([0-9a-f]{40})$') {
            $sha = $Matches[1]
            return [pscustomobject]@{ workflow_runs = @(if ($w.queue[$sha]) { [pscustomobject]@{ id = $w.queue[$sha]; head_sha = $sha } }) }
        }
        if ($path -match '^repos/ThornswoodRP/Thornswood/commits/([0-9a-f]{40})$') { return [pscustomobject]@{ files = @($w.files[$Matches[1]] | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ filename = $_ } }) } }
        throw "the stand-in has no answer for $path"
    }.GetNewClosure()
    $ran = { param([long]$run) return $w.ran[[int]$run] }.GetNewClosure()
    return (Get-EnginePinCure $commits $get $ran)
}
$w = New-Red; $c = Cure $w
Yes 'cured: a merge whose queue build passed the harness the pin is red on starts a look, and says which (#10179)' ($c.Wake -and $c.Why -match 'test-temp-folder' -and $c.Why -match '999999999999')
Yes '  a merge that did not run it starts none' (-not (Cure (New-Red) @($M1)).Wake)
Yes '  nor does a push with no commit to ask about' (-not (Cure (New-Red) @()).Wake)
$w = New-Red; $w.check.conclusion = 'success'; $c = Cure $w
Yes '  a green pin is left alone, without reading a build' (-not $c.Wake -and @($w.asked | Where-Object { $_ -match '/actions/' }).Count -eq 0)
$w = New-Red; $w.check.status = 'in_progress'; $w.check.conclusion = $null
Yes '  a pin whose check still runs is left alone' (-not (Cure $w).Wake)
$w = New-Red; $w.check = $null
Yes '  a pin with no check yet is left alone' (-not (Cure $w).Wake)
$w = New-Red; $w.prs = @(); $c = Cure $w
Yes '  no pull request is open from the branch: one read and no look' (-not $c.Wake -and $w.asked.Count -eq 1)
$w = New-Red; $w.mergeable = $false; $w.check.conclusion = 'success'
Yes '  a pin that conflicts with main is looked at' ((Cure $w).Wake)
$w = New-Red; $w.ran[610] = @('tests/test-temp-folder.ps1')
Yes '  the main it was made on passed the harness: the pin is at fault, and a merge that only ran it starts none' (-not (Cure $w).Wake)
$w.files[$M2] = @('tests/test-temp-folder.ps1')
Yes '    but one that changes the harness itself does' ((Cure $w).Wake)
$w = New-Red; $w.notes = @([pscustomobject]@{ path = '.github'; annotation_level = 'failure' }); $c = Cure $w
Yes '  red on no harness: main passes what every queue build runs, so no look' (-not $c.Wake -and $c.Why -match 'no gate harness')
$w = New-Red; $w.queue.Remove($M2)
Yes '  a commit with no queue build says nothing' (-not (Cure $w).Wake)
$rep = Join-Path ([IO.Path]::GetTempPath()) ('test-5148-report-' + [Guid]::NewGuid().ToString('N').Substring(0, 10) + '.xml')
try {
    [IO.File]::WriteAllText($rep, '<testsuites name="harnesses"><testsuite name="test-temp-folder.ps1"><testcase name="a"/><testcase name="b"><skipped/></testcase></testsuite><testsuite name="launcher/tests/test-b.ps1"><testcase name="a"/></testsuite><testsuite name="test-c.ps1"><testcase name="a"><skipped/></testcase></testsuite><testsuite name="test-d.ps1"><testcase name="a"/><testcase name="b"><failure>x</failure></testcase></testsuite></testsuites>')
    Yes '  a gate report gives the harnesses that passed by path, without one that only skipped or failed' ((@(Read-EnginePinReport $rep) -join '|') -ceq 'tests/test-temp-folder.ps1|launcher/tests/test-b.ps1')
} finally { Remove-Item -LiteralPath $rep -Force -ErrorAction SilentlyContinue }

# ---- 3c. a pin red only on a temporary mark of main's (#11127) ----------------
# On 29 Dec 2026 the pin #11074 was green on Build check result and red on
# Release note, for two temporary marks main still had. The wake and the look
# read the build alone, so nothing would have made it again once they came out.
# The refusals here are Check-Temporary.js's own, and main is a small checkout.
$checker = Join-Path $root 'scripts/dev/Check-Temporary.js'
$js = 'const { judge } = require(process.argv[1]); const m = (n) => ({ kind: ''TEMPORARY'', issues: [n], file: ''game/plugins/thornswood-front.js'', from: 9, to: 11, what: ''what a bed sends'' }); console.log(JSON.stringify(judge(''Closes #12'' + String.fromCharCode(10) + ''Closes #13'', [m(12), m(13)], '''', true)));'
$refused = @((& node -e $js $checker) | ConvertFrom-Json | ForEach-Object { $_ })
Yes 'marked: the checker refuses the two marks of the issues a pin finishes (#11127)' ($refused.Count -eq 2)
$exit1 = [pscustomobject]@{ path = '.github'; annotation_level = 'failure'; message = 'Process completed with exit code 1.' }
$markSaid = @($exit1) + @($refused | ForEach-Object { [pscustomobject]@{ path = $_.file; annotation_level = 'failure'; message = ('{0}:{1} {2}' -f $_.file, $_.line, $_.why) } })
function Note-Run([string]$status, $conclusion) { return [pscustomobject]@{ id = 700; name = 'Release note'; status = $status; conclusion = $conclusion } }
$mainTree = Join-Path ([IO.Path]::GetTempPath()) ('test-5148-main-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$treeBefore = Get-Variable -Name EnginePinTree -ValueOnly -ErrorAction SilentlyContinue
$mainFile = Join-Path $mainTree 'game/plugins/thornswood-front.js'
function Set-MainMarks([int[]]$issues) {
    [IO.File]::WriteAllText($mainFile, (@("'use strict';") + @($issues | ForEach-Object { "// TEMPORARY #${_}: what a bed sends", 'f();', "// END TEMPORARY #$_" }) -join "`n"))
}
try {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $mainFile)
    Set-MainMarks @()
    & git -C $mainTree init -q
    & git -C $mainTree add game
    $EnginePinTree = $mainTree
    function New-NoteRed {
        $w = New-Red
        $w.check.conclusion = 'success'; $w.note = Note-Run 'completed' 'failure'; $w.noteSaid = $markSaid
        return $w
    }
    function New-NoteBehind {
        $w = New-Behind
        $w.pinCheck = Check-Run 320 'completed' 'success'; $w.pinNote = Note-Run 'completed' 'failure'; $w.noteSaid = $markSaid
        return $w
    }

    $c = Cure (New-NoteRed)
    Yes '  once main has neither mark, the wake starts a look, and says which marks' ($c.Wake -and $c.Why -match 'Release note' -and $c.Why -match '#12, #13')
    $s = Step (New-NoteBehind)
    Yes '  and that look makes the pin again, and says why' ($s.Step -eq 'pin' -and $s.Run -eq 95 -and $s.Why -match 'Release note at 666666666666' -and $s.Why -match '#12, #13')
    $w = New-NoteBehind; $w.pinBehind = 0
    Yes '  a pin already on main as it is stays ready' ((Step $w).Step -eq 'ready')

    Set-MainMarks @(12, 13)
    $c = Cure (New-NoteRed)
    Yes '  while main has both marks, a merge starts no look' (-not $c.Wake -and $c.Why -match 'main still has')
    Yes '    and a look leaves the pin ready' ((Step (New-NoteBehind)).Step -eq 'ready')
    Set-MainMarks @(13)
    $c = Cure (New-NoteRed)
    Yes '  one mark of the two left: the pin would be red again, so it is left alone' (-not $c.Wake -and $c.Why -match '#13' -and (Step (New-NoteBehind)).Step -eq 'ready')
    Set-MainMarks @(99)
    Yes '  a mark of another issue is no reason to wait' ((Cure (New-NoteRed)).Wake -and (Step (New-NoteBehind)).Step -eq 'pin')

    Set-MainMarks @()
    $own = [pscustomobject]@{ path = 'game/plugins/x.js'; annotation_level = 'failure'; message = 'game/plugins/x.js:4 a new log line: log(1).' }
    foreach ($case in @(
            @{ what = 'red only on its own text'; status = 'completed'; conclusion = 'failure'; said = @($exit1) },
            @{ what = 'red on a mark and on something of its own'; status = 'completed'; conclusion = 'failure'; said = @($markSaid) + @($own) },
            @{ what = 'green on Release note'; status = 'completed'; conclusion = 'success'; said = $markSaid },
            @{ what = 'whose Release note still runs'; status = 'in_progress'; conclusion = $null; said = $markSaid })) {
        $w = New-NoteRed; $w.note = Note-Run $case.status $case.conclusion; $w.noteSaid = $case.said
        $b = New-NoteBehind; $b.pinNote = Note-Run $case.status $case.conclusion; $b.noteSaid = $case.said
        Yes "  a pin $($case.what) is left alone, by the wake and by the look" (-not (Cure $w).Wake -and (Step $b).Step -eq 'ready')
    }
    $w = New-NoteRed; $w.check.status = 'in_progress'; $w.check.conclusion = $null
    $b = New-NoteBehind; $b.pinCheck = Check-Run 321 'in_progress' $null
    Yes '  a pin whose build still runs is left alone, by the wake and by the look' (-not (Cure $w).Wake -and (Step $b).Step -eq 'ready')
    $w = New-NoteRed; $w.check.conclusion = 'failure'
    Yes '  a pin red on its own build too is not woken for the mark' (-not (Cure $w @($M1)).Wake)

    # Marks that cannot be read are not marks that are gone.
    Remove-Item -LiteralPath $mainFile -Force
    $threw = ''; try { $null = Cure (New-NoteRed) } catch { $threw = $_.Exception.Message }
    Yes '  a checkout whose marks cannot be read stops the wake, it never passes for one without them' ($threw -match 'no file to read')
} finally {
    $EnginePinTree = $treeBefore
    if (Test-Path -LiteralPath $mainTree) { Remove-Item -LiteralPath $mainTree -Recurse -Force }
}

# ---- 4. the notes -------------------------------------------------------------
$fake = {
    param([string]$path)
    if ($path -like 'repos/ThornswoodRP/skymp/compare/*') {
        return [pscustomobject]@{ commits = @(
            [pscustomobject]@{ commit = [pscustomobject]@{ message = "Merge pull request #133 from EvilPatrick06/claude/x`n`nLoading" } },
            [pscustomobject]@{ commit = [pscustomobject]@{ message = 'A commit of its own' } },
            [pscustomobject]@{ commit = [pscustomobject]@{ message = 'Merge pull request #81 from EvilPatrick06/herald/y' } }) }
    }
    if ($path -eq 'repos/ThornswoodRP/skymp/pulls/133') {
        return [pscustomobject]@{ number = 133; title = 'The loading screen is cleared (Thornswood #3130)'
            body = "Fixes the flash.`r`n`r`nRelease note: The loading screen shows no flash`r`n- The screen stays dark until the picture is up.`r`n`r`nTest task for Thornswood #3130: No flash before the loading screen`r`nServer: Main`r`n`r`n1. Load in.`r`nWhat should happen: no flash.`r`n`r`n---`r`nfooter" }
    }
    if ($path -eq 'repos/ThornswoodRP/skymp/pulls/81') { return [pscustomobject]@{ number = 81; title = 'An equipped form is not drunk'; body = $script:body81 } }
    if ($path -match '^repos/ThornswoodRP/Thornswood/issues/(\d+)$') {
        $script:issueReads += [int]$Matches[1]
        return [pscustomobject]@{ number = [int]$Matches[1]; state = $(if ($script:closed -contains [int]$Matches[1]) { 'closed' } else { 'open' }) }
    }
    throw "no answer for $path"
}
$script:closed = @()
$script:issueReads = @()
$script:body81 = 'Refs Thornswood #1649 and thornswood #1383.'
$n = Get-EnginePinNotes $P $H $fake
Yes 'the fork pull requests come from merge commits alone' ($n.Count -eq 2 -and $n.PullRequests[0] -like '- fork #133: *')
Yes 'the Thornswood issues they name, in order' (($n.Issues -join ',') -eq '1383,1649,3130')
Yes 'a Test task comes over as done-on-merge.yml reads it, ending at the rule' ($n.TestTasks.Count -eq 1 -and $n.TestTasks[0].StartsWith('Test task for #3130: No flash before the loading screen') -and $n.TestTasks[0].Contains('What should happen: no flash.') -and -not $n.TestTasks[0].Contains('footer'))
# The release note (plan part 8): the fork pull requests' own lines joined,
# and the ones with no line named, never taken as none.
Yes 'the release note is the fork pull requests'' own lines, and one with no line is named' (
    $n.ReleaseNote -eq "The loading screen shows no flash`n- The screen stays dark until the picture is up." -and (@($n.NoNote) -join ',') -eq '81')
$script:body81 = "Refs Thornswood #1649.`n`nRelease note: none"
$n = Get-EnginePinNotes $P $H $fake
Yes '  a fork pull request that says none adds nothing and is not named' ($n.ReleaseNote -eq "The loading screen shows no flash`n- The screen stays dark until the picture is up." -and @($n.NoNote).Count -eq 0)
$script:body81 = "Refs Thornswood #1649.`n`nRelease note: An equipped form stays on`n- A worn piece is never drunk by mistake.`n`nNews area: Combat"
$n = Get-EnginePinNotes $P $H $fake
# #8338: the pin is one pull request with one note, in the shape every note
# has: one title and "- " lines. A second note's headline is a title, never
# one of the lines (#8158 at bcd68cd had two titles as "- " lines).
Yes '  #8338: two notes make one of every note''s own lines, titled by their area and with no headline among them; one about something else names it' ($n.ReleaseNote -eq "Changes to combat`n- The screen stays dark until the picture is up.`n- [Combat] A worn piece is never drunk by mistake." -and $n.NewsArea -eq 'Other')
Yes '  #8338: and the pin''s note passes the rules every pull request''s note is held to' (@([Thornswood.ReleaseNotes.PrNote]::Problems("Release note: " + $n.ReleaseNote)).Count -eq 0 -and [Thornswood.ReleaseNotes.PrNote]::Read("Release note: " + $n.ReleaseNote).Text -eq $n.ReleaseNote)
$script:body81 = "Release note: The screen stays dark`n- The screen stays dark until the picture is up.`n- A worn piece is never drunk by mistake."
$n = Get-EnginePinNotes $P $H $fake
Yes '  #8338: a line two notes share is written once' ($n.ReleaseNote -eq "Changes to the game`n- The screen stays dark until the picture is up.`n- A worn piece is never drunk by mistake.")

# #8338: a test task ends where done-on-merge.yml and bot/pr_tasks.py end it
# (#8127): at the pull request's own lines, and after a blank line at any line
# that is not one of the task's own. #8158 carried a session link that way.
$script:body81 = "Test task for Thornswood #6712: Lie down in inn beds`nServer: Main`n1. Press a bed.`nWhat should happen: you lie down.`n`nhttps://claude.ai/code/session_x"
$t = Get-EnginePinNotes $P $H $fake
Yes '#8338: a line after a blank that is not the task''s own ends it (the session link stays out)' ($t.TestTasks.Count -eq 2 -and $t.TestTasks[1] -ceq "Test task for #6712: Lie down in inn beds`nServer: Main`n1. Press a bed.`nWhat should happen: you lie down.")
$script:body81 = "Test task for Thornswood #6712: Lie down in inn beds`nServer: Main`n`n1. Press a bed.`n`nWhat should happen: you lie down.`nRelease note: Beds work again`n- Pressing a bed lies you down."
$t = Get-EnginePinNotes $P $H $fake
Yes '#8338: its own lines go on after a blank, and a Release note line ends it' ($t.TestTasks.Count -eq 2 -and $t.TestTasks[1] -ceq "Test task for #6712: Lie down in inn beds`nServer: Main`n`n1. Press a bed.`n`nWhat should happen: you lie down.")
$script:body81 = "Known issue for Thornswood #5053: A drop remains out of reach`nServer: Main`nWhat happens: it stays.`n`nWhere: Beside a container.`nWhose work: mine"
$t = Get-EnginePinNotes $P $H $fake
Yes '#8338: a known issue goes on past a blank line, as done-on-merge.yml reads it, and ends at Whose work' (@($t.KnownIssues).Count -eq 1 -and $t.KnownIssues[0] -ceq "Known issue for #5053: A drop remains out of reach`nServer: Main`nWhat happens: it stays.`n`nWhere: Beside a container.")
# And with done-on-merge.yml's own text, so the three readers stay one grammar.
$dom = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/done-on-merge.yml'))
$enginePinText = [IO.File]::ReadAllText((Join-Path $root 'scripts/release/EnginePin.ps1'))
foreach ($ps in @("'^\s*#{1,6}\s'", "'^\s*---\s*$'", "'^\s*[\uD800-\uDBFF]'", "'(?i)^\s*(?:Release note|Whose work)\s*:'",
                  "'(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)'")) {
    Yes ("#8338: EnginePin.ps1 ends a block with done-on-merge.yml's own " + $ps) ($dom.Contains($ps) -and $enginePinText.Contains($ps))
}
$pin = [IO.File]::ReadAllText((Join-Path $root 'scripts/release/Update-EnginePin.ps1'))

# #8317: GitHub's own cross-repository form and the issue's address name an
# issue too, and so does a block headed that way; a bare "#N" is the fork's
# own number, and another repository called Thornswood-something is not ours.
$script:body81 = @'
Refs ThornswoodRP/Thornswood#7689 and EvilPatrick06/Thornswood#4890.
See https://github.com/ThornswoodRP/Thornswood/issues/6621 for the report.
Not ThornswoodRP/Thornswood-Ops#12, ThornswoodRP/skymp#180, MyThornswood #5 or #42.

Test task for ThornswoodRP/Thornswood#6796: Sit once and stay seated
Server: Main
1. Sit on a bench.
What should happen: You stay seated.
'@
$cross = Get-EnginePinNotes $P $H $fake
Yes 'the cross-repository form and the address name issues, and nothing else does' ((@($cross.Issues) -join ',') -eq '3130,4890,6621,6796,7689')
Yes 'a test task headed with the cross-repository form comes over as done-on-merge.yml reads it' ($cross.TestTasks.Count -eq 2 -and $cross.TestTasks[1] -ceq "Test task for #6796: Sit once and stay seated`nServer: Main`n1. Sit on a bench.`nWhat should happen: You stay seated.")

# #8339: what a fork pull request says of each issue it names comes over as
# the line done-on-merge.yml reads, so a fix nobody would notice gets its
# Fixed by line; the newest fork pull request speaks for an issue; and an
# issue that is no longer open here is carried only as its Refs line.
$script:body81 = @'
Refs Thornswood #6255 and Thornswood #7100.

No test task for Thornswood #6255: nobody would notice this fix.
More to come on ThornswoodRP/Thornswood#7100: the server half.

<!-- No test task for Thornswood #9001: inside a comment, never read -->
```
More to come on Thornswood #9002: inside a fence, never read
```
'@
$script:issueReads = @()
$said = Get-EnginePinNotes $P $H $fake
Yes 'a "No test task for Thornswood #N" line comes over as "No test task for #N"' ((@($said.NoTestTask) -join '|') -ceq 'No test task for #6255: nobody would notice this fix.')
Yes 'a "More to come on" line comes over, in either form of the name' ((@($said.MoreToCome) -join '|') -ceq 'More to come on #7100: the server half.')
Yes '  lines inside an HTML comment or a fenced block are not read, nor named' (-not ((@($said.Issues) -join ',') -match '900[12]') -and (@($said.Issues) -join ',') -eq '3130,6255,7100')
Yes '  only the issues something is said of are read from GitHub, each once' ((@($script:issueReads | Sort-Object) -join ',') -eq '3130,6255,7100')

# The newest fork pull request that speaks of an issue speaks for it: #81 is
# merged after #133, whose test task finishes #3130.
$script:body81 = "Refs Thornswood #3130.`n`nMore to come on Thornswood #3130: the second half."
$later = Get-EnginePinNotes $P $H $fake
Yes 'a newer "More to come" leaves the issue open: the older test task is not carried' (@($later.TestTasks).Count -eq 0 -and (@($later.MoreToCome) -join '|') -ceq 'More to come on #3130: the second half.')
$script:body81 = "Refs Thornswood #3130.`n`nNo test task for Thornswood #3130: nobody would notice this half."
$both = Get-EnginePinNotes $P $H $fake
Yes 'a test task beats a newer "No test task" line: both finish it, and the test task says more' (@($both.TestTasks).Count -eq 1 -and @($both.NoTestTask).Count -eq 0)

# An issue that is no longer open gets none of its blocks or lines, which
# done-on-merge.yml would pass over and bot/pr_tasks.py would refuse.
$script:body81 = "Refs Thornswood #6255.`n`nNo test task for Thornswood #6255: nobody would notice this fix."
$script:closed = @(3130, 6255)
$gone = Get-EnginePinNotes $P $H $fake
Yes 'a closed issue is carried as Refs alone, and named as not open' ((@($gone.Issues) -join ',') -eq '3130,6255' -and @($gone.TestTasks).Count -eq 0 -and @($gone.NoTestTask).Count -eq 0 -and (@($gone.NotOpen) -join ',') -eq '3130,6255')
$script:closed = @()

# The fork's own check (Check-ForkPrBody.ps1 over Read-EnginePinBody).
$fb = Read-EnginePinBody 'A fix (Thornswood #10)' "Refs Thornswood #11.`n`nNo test task for Thornswood #11: nobody would notice this fix."
Yes 'the fork check names an issue the title names with nothing said of it' (@($fb.Problems).Count -eq 1 -and $fb.Problems[0].Issue -eq 10 -and $fb.Problems[0].Kind -eq 'unsaid' -and $fb.Problems[0].Text -match '^Thornswood #10 is named')
$fb = Read-EnginePinBody '' "Refs Thornswood #12.`n`nNo test task for Thornswood #12: nobody would notice.`nMore to come on Thornswood #12: more."
Yes '  and an issue with two of the three said, asking for one' (@($fb.Problems).Count -eq 1 -and $fb.Problems[0].Kind -eq 'two' -and $fb.Problems[0].Text -match '^Thornswood #12: the body says a "No test task.*and a "More to come.*; say one\.$')
$fb = Read-EnginePinBody '' "Refs Thornswood #13.`n`nTest task for Thornswood #13: The door opens`nServer: Main`n1. Open it.`nWhat should happen: It opens."
Yes '  and passes a test task block alone' (@($fb.Problems).Count -eq 0)
$fb = Read-EnginePinBody '' "Refs Thornswood #N`n`n<!-- Test task for Thornswood #N: <title>`nNo test task for Thornswood #15: an example in a note -->`nRelease note: none"
Yes '  and the fork''s blank template names no issue (its #N is no number, its notes are not read)' (@($fb.Issues).Count -eq 0 -and @($fb.Problems).Count -eq 0)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("fork-body-" + [guid]::NewGuid().ToString('N') + '.md')
$fakeGh = Join-Path ([IO.Path]::GetTempPath()) ("fake-gh-" + [guid]::NewGuid().ToString('N') + '.ps1')
$check = Join-Path $root 'scripts/release/Check-ForkPrBody.ps1'
try {
    # A stand-in for gh: issue 16 is closed, 17 is open, 18 is a pull request, 19 cannot be read.
    [IO.File]::WriteAllText($fakeGh, @'
param([string]$verb, [string]$path)
switch -regex ($path) {
    '/issues/16$' { '{"number":16,"state":"closed"}'; exit 0 }
    '/issues/17$' { '{"number":17,"state":"open"}'; exit 0 }
    '/issues/18$' { '{"number":18,"state":"open","pull_request":{}}'; exit 0 }
    default { 'HTTP 502'; exit 1 }
}
'@)
    [IO.File]::WriteAllText($tmp, "Refs Thornswood #14.`n`nRelease note: none")
    $o = @(& pwsh -NoProfile -File $check -BodyFile $tmp -Title 'x' -Offline 2>&1 | ForEach-Object { [string]$_ }); $red = $LASTEXITCODE
    [IO.File]::WriteAllText($tmp, "Refs Thornswood #14.`n`nNo test task for Thornswood #14: nobody would notice this fix.`n`nRelease note: none")
    $o2 = @(& pwsh -NoProfile -File $check -BodyFile $tmp -Title 'x' -Offline 2>&1 | ForEach-Object { [string]$_ }); $green = $LASTEXITCODE
    [IO.File]::WriteAllText($tmp, "Refs Thornswood #16, Thornswood #17 and Thornswood #18.")
    $o3 = @(& pwsh -NoProfile -File $check -BodyFile $tmp -Title 'x' -Gh $fakeGh 2>&1 | ForEach-Object { [string]$_ }); $read3 = $LASTEXITCODE
    [IO.File]::WriteAllText($tmp, "Refs Thornswood #19.")
    $o4 = @(& pwsh -NoProfile -File $check -BodyFile $tmp -Title 'x' -Gh $fakeGh 2>&1 | ForEach-Object { [string]$_ }); $read4 = $LASTEXITCODE
} finally { Remove-Item -LiteralPath $tmp, $fakeGh -Force -ErrorAction SilentlyContinue }
Yes 'Check-ForkPrBody.ps1 is red for an issue with nothing said, naming it' ($red -eq 1 -and ($o -join "`n") -match 'FAIL  Thornswood #14')
Yes '  and green once the body says it' ($green -eq 0 -and ($o2 -join "`n") -match 'PASS  Thornswood #14')
Yes '  it asks only of an open issue: a closed issue and a pull request pass, an open one is named' ($read3 -eq 1 -and ($o3 -join "`n") -match 'PASS  Thornswood #16, which is no open issue' -and ($o3 -join "`n") -match 'FAIL  Thornswood #17' -and ($o3 -join "`n") -match 'PASS  Thornswood #18, which is no open issue')
Yes '  and a read that fails stops it red, so nothing passes unread' ($read4 -eq 1 -and ($o4 -join "`n") -match 'FAIL  Thornswood #19 could not be read from GitHub')

# Explicit fork-authored known issues travel beside test tasks. A reference
# alone must never invent an unchanged declaration for the author.
$script:body81 = @'
Refs Thornswood #1649.
Known issue for Thornswood #4511: unchanged

Known issue for Thornswood #5053: A drop remains out of reach
Server: Main
What happens: A dropped item can remain out of reach.
Where: Beside a container.
How to avoid it: Leave room beside the container.
What is being done: The remaining placement case is being checked.
Test task for Thornswood #6885: A character keeps the same view
Server: Main
1. Join and look around.
What should happen: The view stays where you set it.
Known issue for Thornswood #6886: unchanged
'@
$mixed = Get-EnginePinNotes $P $H $fake
Yes 'explicit unchanged declarations survive without invented body lines' (@($mixed.KnownIssues).Count -eq 3 -and $mixed.KnownIssues[0] -ceq 'Known issue for #4511: unchanged' -and $mixed.KnownIssues[2] -ceq 'Known issue for #6886: unchanged')
Yes 'a full known-issue block preserves authored lines and stops at the next test task' (@($mixed.KnownIssues).Count -eq 3 -and $mixed.KnownIssues[1] -ceq "Known issue for #5053: A drop remains out of reach`nServer: Main`nWhat happens: A dropped item can remain out of reach.`nWhere: Beside a container.`nHow to avoid it: Leave room beside the container.`nWhat is being done: The remaining placement case is being checked.")
Yes 'a test task stops at a following known-issue block without losing its own steps' ($mixed.TestTasks.Count -eq 2 -and $mixed.TestTasks[1] -ceq "Test task for #6885: A character keeps the same view`nServer: Main`n1. Join and look around.`nWhat should happen: The view stays where you set it.")
Yes 'known-only issues are still included among the pin references' ((@($mixed.Issues) -join ',') -eq '1649,3130,4511,5053,6885,6886')

# #8117: a line between a fork test task's last step and the footer came
# over into the pin's test task, and the pin's check refused the link (30 Nov
# and 6 Dec). The block ends where done-on-merge.yml and bot/pr_tasks.py end
# it: after a blank line only a test task's own line goes on, and the pull
# request's own Release note line ends any block.
$script:body81 = "Refs Thornswood #6885.`r`n`r`nTest task for Thornswood #6885: A character keeps the same view`r`nServer: Main`r`n`r`n1. Join and look around.`r`n`r`nWhat should happen: The view stays where you set it.`r`n`r`nhttps://claude.ai/code/session_0000example`r`n`r`nRelease note: none"
$trail = Get-EnginePinNotes $P $H $fake
Yes 'a link after a fork test task is left out of the pin''s test task (#8117)' ($trail.TestTasks.Count -eq 2 -and
    $trail.TestTasks[1] -ceq "Test task for #6885: A character keeps the same view`nServer: Main`n`n1. Join and look around.`n`nWhat should happen: The view stays where you set it." -and
    -not ($trail.TestTasks[1] -match 'claude\.ai|Release note'))
$script:body81 = "Test task for Thornswood #6885: A character keeps the same view`nServer: Main`n1. Join and look around.`nWhat should happen: The view stays where you set it.`nRelease note: The view stays put"
$field = Get-EnginePinNotes $P $H $fake
Yes '  and a Release note line right under it is the pull request''s, not the test task''s' ($field.TestTasks.Count -eq 2 -and $field.TestTasks[1].EndsWith('What should happen: The view stays where you set it.'))
$script:body81 = "Known issue for Thornswood #5053: A drop remains out of reach`nServer: Main`n`nWhat happens: A dropped item can remain out of reach.`n`nNot a line of the test task grammar, but the known issue's own.`nRelease note: none"
$kgap = Get-EnginePinNotes $P $H $fake
Yes '  a known issue keeps its paragraphs, which only a test task is held to, and ends at the Release note line' (@($kgap.KnownIssues).Count -eq 1 -and
    $kgap.KnownIssues[0] -ceq "Known issue for #5053: A drop remains out of reach`nServer: Main`n`nWhat happens: A dropped item can remain out of reach.`n`nNot a line of the test task grammar, but the known issue's own.")

foreach ($ending in @('## Another section', '---', ([char]::ConvertFromUtf32(0x1F332) + ' Footer'))) {
    $script:body81 = "Known issue for Thornswood #4511: unchanged`r`n$ending`r`nnot part of this block"
    $bounded = Get-EnginePinNotes $P $H $fake
    Yes ('known issue ends at the existing task terminator: ' + $ending) ($null -ne $bounded.KnownIssues -and @($bounded.KnownIssues).Count -eq 1 -and $bounded.KnownIssues[0] -ceq 'Known issue for #4511: unchanged')
}
$script:body81 = "Refs Thornswood #1649.`n> Known issue for Thornswood #4511: unchanged`nKnown issue for #5053: unchanged"
$unwritten = Get-EnginePinNotes $P $H $fake
Yes 'ordinary references, quoted headings and unqualified issue headings do not invent declarations' (@($unwritten.KnownIssues | Where-Object { $null -ne $_ }).Count -eq 0)
$script:body81 = "Known issue for Thornswood #4511: unchanged`nUnexpected body text remains for the gate to reject."
$invalid = Get-EnginePinNotes $P $H $fake
Yes 'an invalid unchanged body is preserved for the existing gate, not silently sanitized' ($null -ne $invalid.KnownIssues -and @($invalid.KnownIssues).Count -eq 1 -and $invalid.KnownIssues[0].EndsWith('Unexpected body text remains for the gate to reject.'))

# Execute only the actual formatter's three metadata loops. The full updater
# also fetches/builds/stages an engine; none of those steps belongs in a unit
# fixture. AST selection fails if the production seam is missing or changes.
$tokens = $null; $parseErrors = $null
$pinAst = [Management.Automation.Language.Parser]::ParseInput($pin, [ref]$tokens, [ref]$parseErrors)
$emit = @($pinAst.FindAll({ param($node) $node -is [Management.Automation.Language.ForEachStatementAst] -and $node.Condition.Extent.Text -in @('$notes.Issues', '$notes.NoTestTask', '$notes.MoreToCome', '$notes.TestTasks', '$notes.KnownIssues') }, $true))
Yes 'the actual pin formatter emits references, what is said of them, tasks and authored known issues' ($parseErrors.Count -eq 0 -and $emit.Count -eq 5)
if ($parseErrors.Count -eq 0 -and $emit.Count -eq 5) {
    $notes = $mixed; $body = New-Object System.Collections.Generic.List[string]
    & ([scriptblock]::Create((@($emit | ForEach-Object { $_.Extent.Text }) -join "`n")))
    $formatted = $body -join "`n"
    Yes 'formatted pin metadata carries unchanged and full known issues without cross-block leakage' ($formatted.Contains($mixed.KnownIssues[0]) -and $formatted.Contains($mixed.KnownIssues[1]) -and $formatted.Contains($mixed.KnownIssues[2]) -and $formatted.Contains($mixed.TestTasks[1]))
    Yes 'formatted references do not infer unchanged for an uncovered issue' ($formatted.Contains('Refs #1649') -and -not $formatted.Contains('Known issue for #1649:'))
    $notes = $said; $body = New-Object System.Collections.Generic.List[string]
    & ([scriptblock]::Create((@($emit | ForEach-Object { $_.Extent.Text }) -join "`n")))
    $formatted = $body -join "`n"
    Yes 'the pin writes each "No test task" and "More to come" line on a line of its own, after the Refs lines and before the first test task (#8339)' (
        $formatted -match '(?m)^No test task for #6255: nobody would notice this fix\.$' -and $formatted -match '(?m)^More to come on #7100: the server half\.$' -and
        $formatted.IndexOf('Refs #7100') -lt $formatted.IndexOf('No test task for #6255') -and $formatted.IndexOf('More to come on #7100') -lt $formatted.IndexOf('Test task for #3130'))
}
Yes '  the pin body names the news area under the note (#10489)' ($pin -match "\`$body\.Add\('News area: ' \+ \`$notes\.NewsArea\)")
Yes '  the pin body writes the joined note, none, or names the fork pull requests with no line' ($pin -match "'Release note: ' \+ \`$nl\[0\]" -and $pin -match "'Release note: none'" -and $pin -match 'carry no "Release note:" line')
Yes '  a heading ends the last Test task before the ticked parts, so the Test tasks check does not read them as steps' ($pin.IndexOf("`$body.Add('### Which parts it touches, and what runs after the merge')") -gt $pin.IndexOf('foreach ($t in $notes.TestTasks)') -and $pin.IndexOf('foreach ($t in $notes.TestTasks)') -gt 0 -and $pin.IndexOf("`$body.Add('### Which parts it touches, and what runs after the merge')") -lt $pin.IndexOf("`$body.Add('- [x] The live server build"))

# ---- 5. engine-pin.yml ----------------------------------------------------------
$wf = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/engine-pin.yml')).Replace("`r`n", "`n")
$code = (@($wf -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n")
# A job by name, read after "jobs:" alone: "push" is a trigger under "on:" too.
$jobsText = $code.Substring([Math]::Max(0, $code.IndexOf("`njobs:")))
function Get-Job([string]$name) { return [regex]::Match($jobsText, "(?ms)^  ${name}:\n.*?(?=^  \S|\z)").Value }
$look = Get-Job 'look'; $open = Get-Job 'open'; $make = Get-Job 'make'; $push = Get-Job 'push'
Yes 'engine-pin.yml runs by hand and when woken, never on a clock (plan part 8)' ($code -match '(?m)^  workflow_dispatch:' -and $code -notmatch '(?m)^\s*schedule:')
Yes '  a push to main that moves engine/skymp starts a look (plan part 8)' ($code -match '(?m)^  push:\n    branches: \[main\]\n    paths: \[engine/skymp\]$')
$eng0 = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/engine.yml')).Replace("`r`n", "`n")
Yes '  engine.yml starts a look when a record run on main ends (plan part 8)' ($eng0 -match 'gh workflow run engine-pin\.yml --repo \$env:GITHUB_REPOSITORY --ref main')
$asideWf = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/engine-pin-aside.yml')).Replace("`r`n", "`n")
$aside = (@($asideWf -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n")
Yes '  a pull request that moves engine/skymp closed or dequeued starts a filtered wake (engine-pin-aside.yml)' ($aside -match '(?m)^on:\n  pull_request:\n    types: \[closed, dequeued\]\n    branches: \[main\]\n    paths: \[engine/skymp\]\n  delete:\n(?! )' -and $aside -match 'gh workflow run engine-pin\.yml --repo \$env:GITHUB_REPOSITORY --ref main')
Yes '    the wake reads own-repo closes of another pull request and open dequeues of the rolling pin' (
    $aside.Contains('github.event.pull_request.head.repo.full_name == github.repository') -and
    $aside.Contains("github.event.action == 'closed' && github.event.pull_request.merged == false && github.event.pull_request.head.ref != 'engine-pin/next'") -and
    $aside.Contains("github.event.action == 'dequeued' && github.event.pull_request.state == 'open' && github.event.pull_request.head.ref == 'engine-pin/next'"))
Yes '    it checks out and runs nothing from the pull request, and its token may only read pull requests and start a workflow' ($aside -notmatch 'actions/checkout|github\.event\.pull_request\.(head\.sha|title|body)' -and $aside -match '(?m)^permissions: \{\}$' -and $aside -match '(?m)^    permissions:\n      actions: write\n      pull-requests: read\n(?!      )')
# #8796: GitHub holds the dequeued run for approval when the queue itself drops
# the pin, so the queue's branch being deleted wakes it too. The step is run
# here as the file has it, with a stand-in for gh that writes down each call.
Yes '    a branch of main''s merge queue being deleted wakes it too, and its name reaches the script through the environment alone (#8796)' (
    $aside.Contains("github.event_name == 'delete' && github.event.ref_type == 'branch' && startsWith(github.event.ref, 'gh-readonly-queue/main/pr-')") -and
    $aside.Contains("QUEUE_BRANCH: `${{ github.event_name == 'delete' && github.event.ref || '' }}") -and
    ($aside -split '(?m)^        run: \|\n')[-1] -notmatch '\$\{\{')
$wakeStep = (@(($aside -split '(?m)^        run: \|\n')[-1] -split "`n") | ForEach-Object { $_ -replace '^ {10}', '' }) -join "`n"
$wakeDir = Join-Path ([IO.Path]::GetTempPath()) ('test-8796-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$null = New-Item -ItemType Directory -Path $wakeDir
try {
    $wakeFile = Join-Path $wakeDir 'wake.ps1'
    $standIn = @'
function gh {
    Write-Host ('GH ' + ($args[0..1] -join ' '))
    $global:LASTEXITCODE = 0
    if ($args[0] -eq 'api') {
        if ($env:WAKE_SAID -eq 'refused') { $global:LASTEXITCODE = 1; return }
        return $env:WAKE_SAID
    }
}
'@
    [IO.File]::WriteAllText($wakeFile, $standIn + "`n" + $wakeStep)
    function Invoke-Wake([string]$branch, [string]$said) {
        $env:GITHUB_REPOSITORY = 'o/r'; $env:QUEUE_BRANCH = $branch; $env:WAKE_SAID = $said
        $out = (@(& pwsh -NoProfile -File $wakeFile 2>&1) | ForEach-Object { [string]$_ }) -join "`n"
        return [pscustomobject]@{ Code = $LASTEXITCODE; Asked = $out.Contains('GH api repos/o/r/pulls/9454'); Woke = $out.Contains('GH workflow run'); Out = $out }
    }
    $kept = @{}
    foreach ($n in 'GITHUB_REPOSITORY', 'QUEUE_BRANCH', 'WAKE_SAID') { $kept[$n] = [Environment]::GetEnvironmentVariable($n) }
    try {
        $queueBranch = 'gh-readonly-queue/main/pr-9454-' + ('a' * 40)
        $w = Invoke-Wake $queueBranch 'open o/r engine-pin/next'
        Yes '    the queue dropping the open rolling pin starts a look' ($w.Code -eq 0 -and $w.Asked -and $w.Woke)
        $w = Invoke-Wake $queueBranch 'closed o/r engine-pin/next'
        Yes '    a pin that merged or was closed starts none' ($w.Code -eq 0 -and $w.Asked -and -not $w.Woke)
        $w = Invoke-Wake $queueBranch 'open o/r magpie/1-x'
        Yes '    nor does another pull request the queue let go' ($w.Code -eq 0 -and $w.Asked -and -not $w.Woke)
        $w = Invoke-Wake $queueBranch 'open x/r engine-pin/next'
        Yes '    nor a branch of that name in another repository' ($w.Code -eq 0 -and $w.Asked -and -not $w.Woke)
        $w = Invoke-Wake $queueBranch 'refused'
        Yes '    a pull request GitHub does not answer for is red, not passed over' ($w.Code -eq 1 -and $w.Asked -and -not $w.Woke)
        $w = Invoke-Wake 'gh-readonly-queue/main/pr-x' 'open o/r engine-pin/next'
        Yes '    and so is a queue branch that names no pull request' ($w.Code -eq 1 -and -not $w.Asked -and -not $w.Woke)
        $w = Invoke-Wake '' ''
        Yes '    a close or a person''s dequeue starts a look without asking' ($w.Code -eq 0 -and -not $w.Asked -and $w.Woke)
    } finally {
        foreach ($n in $kept.Keys) { [Environment]::SetEnvironmentVariable($n, $kept[$n]) }
    }
} finally {
    Remove-Item -LiteralPath $wakeDir -Recurse -Force
}
$curedWf = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/engine-pin-cured.yml')).Replace("`r`n", "`n")
$cured = (@($curedWf -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n")
Yes '  every push to main, and the end of the pin''s own build check, ask whether main cured it (engine-pin-cured.yml, #10179)' (
    $cured -match '(?m)^on:\n  push:\n    branches: \[main\]\n  workflow_run:\n    workflows: \[''Build check \(pull requests\)''\]\n    types: \[completed\]\n    branches: \[engine-pin/next\]\n(?! )' -and
    $cured -match 'Get-EnginePinCure ' -and $cured -match 'gh workflow run engine-pin\.yml --repo \$env:GITHUB_REPOSITORY --ref main')
Yes '    it runs main''s scripts, never the branch''s, and may write nothing but the start of a workflow' (
    $cured -match '(?m)^          ref: main$' -and @([regex]::Matches($cured, 'actions/checkout@')).Count -eq 1 -and @([regex]::Matches($cured, '(?m)^\s+\S+: write$')).Count -eq 1 -and $cured -match '(?m)^      actions: write$' -and $cured -notmatch 'secrets\.|concurrency:')
Yes '  one look at a time, never cancelling the one before' ($code -match '(?m)^  group: engine-pin\n  cancel-in-progress: false')
Yes '  the workflow''s own token reads only' ($code -match '(?m)^permissions:\n  contents: read\n(?!  )')
Yes '  four jobs, look, open, make and push' ($look -and $open -and $make -and $push)
Yes '  make holds a token that only reads' ($make -match '(?m)^    permissions:\n      contents: read\n      actions: read\n(?!      )')
Yes '  the npm build (Update-EnginePin.ps1, which runs Build-Front.ps1) is in make alone' ($make -match 'Update-EnginePin\.ps1' -and $look -notmatch 'Update-EnginePin|Build-Front|setup-node|yarn|npx' -and $push -notmatch 'Update-EnginePin|Build-Front|setup-node|yarn|npx')
Yes '  the trusted Look checkout records the Main base for Make and Push' (
    $look -match '(?m)^      base: \$\{\{ steps\.main\.outputs\.commit \}\}$' -and
    $look -match '(?m)^        id: main\n        uses: actions/checkout@[^\n]+\n        with:\n          ref: main\n' -and
    $make -match '(?m)^          ref: \$\{\{ needs\.look\.outputs\.base \}\}$' -and
    $push -match '(?m)^          ref: \$\{\{ needs\.look\.outputs\.base \}\}$')
Yes '  the maker hands back a bundle over that exact base and push checks against its local copy' (
    $make -match 'git bundle create \$f "\$env:PIN_BASE\.\.engine-pin/next"' -and
    $push -match 'git diff --name-only \$main engine-pin/next')
Yes '  push refuses a Main base that is no longer on main before minting its write token' (
    $push -match 'compare/\$main\.\.\.main" --jq \.status' -and
    $push -match "\`$onMain -notin @\('identical', 'ahead'\)" -and
    $push.IndexOf('compare/$main...main') -lt $push.IndexOf('id: app'))
# #7239: main moving on while make runs (3 to 9 minutes) is no reason to drop
# the pin. Behind main alone is no reason (#4523), and runs 208 and 209 on the
# night of 26 Nov 2026 were lost that way.
Yes '  and a base only behind main is pushed, not refused (#7239)' ($push -notmatch 'git/ref/heads/main' -and $push -notmatch 'currentMain')
Yes '  push holds the pin to one commit on main with only a pin''s paths before it pushes' ($push -match 'is not one commit on main' -and $push -match 'changes more than a pin' -and $push.IndexOf('changes more than a pin') -lt $push.IndexOf('push --force'))
Yes '  push pushes the branch, then opens or updates the pull request' ($push.IndexOf('push --force') -ge 0 -and $push.IndexOf('push --force') -lt $push.IndexOf('Open-EnginePinPr.ps1'))
Yes '  look reads the actual queue without write permission' (
    $look.Contains('pullRequest(number:$number){isInMergeQueue}') -and
    $look.Contains('Get-EnginePinStep $pin $get $isQueued') -and
    $look -notmatch '(?m)^      pull-requests: write')
Yes '  a queue rejection during push skips updating the pull request and other failures still stop it' (
    $push.Contains('A pull request for this branch has been added to a merge queue') -and
    $push -match '(?s)has been added to a merge queue.+exit 0.+could not be pushed.+exit 1.+Open-EnginePinPr\.ps1')
# #5256: the robot's own App token pushes and opens, so the pull request
# checks start by themselves and nobody approves them.
$appStep = "(?m)^      - name: The pin robot's token\n        id: app\n        uses: actions/create-github-app-token@[0-9a-f]{40} # v\S+\n        with:\n          client-id: \$\{\{ vars\.PIN_APP_CLIENT_ID \}\}\n          private-key: \$\{\{ secrets\.PIN_APP_KEY \}\}\n          permission-contents: write\n          permission-pull-requests: write\n"
Yes '  open and push mint the pin robot''s token in the engine-pin environment, and use it to push and open (#5256)' (
    $open -match $appStep -and $push -match $appStep -and
    $open -match '(?m)^    environment:\r?\n      name: engine-pin\r?\n      deployment: false\r?$' -and $push -match '(?m)^    environment:\r?\n      name: engine-pin\r?\n      deployment: false\r?$' -and
    $open -match 'GH_TOKEN: \$\{\{ steps\.app\.outputs\.token \}\}' -and $push -match 'GH_TOKEN: \$\{\{ steps\.app\.outputs\.token \}\}' -and
    $open -match 'Open-EnginePinPr\.ps1' -and $look -notmatch 'Open-EnginePinPr')
Yes '  open runs only when look says the branch is ready and has no pull request' ($open -match "(?m)^    needs: look\n    if: needs\.look\.outputs\.open == 'yes'$" -and $look -match '(?m)^      open: \$\{\{ steps\.look\.outputs\.open \}\}$')
Yes '  no check is started by hand: the robot''s push and pull request start them (#5256)' ($code -notmatch 'gh workflow run (build-pr|test-tasks|pr-body)\.yml')
Yes '  the run''s own token writes nothing in open and push, and look may not write pull requests' (
    $open -match '(?m)^    permissions:\n      contents: read\n(?!      )' -and $push -match '(?m)^    permissions:\n      contents: read\n      actions: read\n(?!      )' -and
    $look -notmatch 'pull-requests: write')
$pb = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/pr-body.yml')).Replace("`r`n", "`n")
Yes '  pr-body.yml can be started by hand, and then reads the branch''s open pull request with a token that only reads' ($pb -match '(?m)^  workflow_dispatch:\s*$' -and $pb -match '(?m)^permissions:\n  contents: read\n  pull-requests: read\n(?!  )' -and $pb -match 'pulls\?state=open&head=')
Yes '  look starts engine.yml only on the record step, and goes red on red' ($look -match "if: steps\.look\.outputs\.step == 'record'" -and $look -match "if \(\`$s\.Step -eq 'red'\) \{[^}]*exit 1")
Yes '  every checkout keeps no credentials on disk' (@([regex]::Matches($code, 'uses: actions/checkout@')).Count -eq 4 -and @([regex]::Matches($code, 'persist-credentials: false')).Count -eq 4)
Yes '  every job has a timeout' (@([regex]::Matches($code, '(?m)^    timeout-minutes: \d+$')).Count -eq 4)
$uses = @([regex]::Matches($code, '(?m)uses: (\S+)') | ForEach-Object { $_.Groups[1].Value })
Yes ('  every action is named by a full commit (' + $uses.Count + ')') ($uses.Count -gt 0 -and @($uses | Where-Object { $_ -notmatch '@[0-9a-f]{40}$' }).Count -eq 0)
Yes '  one secret, the robot''s key, only in open and push, never beside the npm build; no self-hosted runner' (
    @([regex]::Matches($code, 'secrets\.\w+') | ForEach-Object { $_.Value } | Sort-Object -Unique) -join ',' -eq 'secrets.PIN_APP_KEY' -and
    $make -notmatch 'secrets\.|environment:' -and $look -notmatch 'secrets\.|environment:' -and
    $code -notmatch 'self-hosted' -and @([regex]::Matches($code, '(?m)^    runs-on: ubuntu-latest$')).Count -eq 4)
Yes '  the hand-back mark is put together, never written whole' ((@($wf -split "`n" | Where-Object { $_ -notmatch '^#' }) -join "`n") -cnotmatch 'ENGINE-PIN' -and $code -match "'ENGINE' \+ '-PIN'")

# ---- 6. around it -----------------------------------------------------------------
$eng = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/engine.yml')).Replace("`r`n", "`n")
Yes 'engine.yml''s runs carry the commit in their title, which Get-EnginePinStep finds them by' ($eng -match "(?m)^run-name: Engine build of \$\{\{ inputs\.commit \|\| 'the pin' \}\}$")
$bp = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/build-pr.yml')).Replace("`r`n", "`n")
Yes 'build-pr.yml can be started by hand on the pin branch' ($bp -match '(?m)^on:\n  pull_request:\n(  merge_group:\n    types: \[checks_requested\]\n)?  workflow_dispatch:\n')
$tt = [IO.File]::ReadAllText((Join-Path $root '.github/workflows/test-tasks.yml')).Replace("`r`n", "`n")
Yes 'test-tasks.yml can be started by hand on the pin branch' ($tt -match '(?m)^  workflow_dispatch:\s*$')
$gs = [IO.File]::ReadAllText((Join-Path $root 'records/github-settings.json')) | ConvertFrom-Json
Yes 'the run''s token may open pull requests, and its default stays read' ($gs.workflow_token.can_approve_pull_request_reviews -eq $true -and $gs.workflow_token.default_workflow_permissions -eq 'read')
Yes 'the engine-pin environment is main''s alone and holds the robot''s key and client id (#5256)' (
    $gs.environments.'engine-pin' -and (@($gs.environments.'engine-pin'.deploy_from) -join ',') -eq 'branch main' -and
    (@($gs.environments.'engine-pin'.secrets) -join ',') -eq 'PIN_APP_KEY' -and (@($gs.environments.'engine-pin'.variables) -join ',') -eq 'PIN_APP_CLIENT_ID')
Yes 'fork pull requests still get no write token and no secret' ($gs.fork_pull_requests.send_write_tokens_to_workflows -eq $false -and $gs.fork_pull_requests.send_secrets_and_variables -eq $false)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
