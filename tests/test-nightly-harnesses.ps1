<#
  test-nightly-harnesses.ps1

      pwsh -NoProfile -File .\tests\test-nightly-harnesses.ps1

  Issue #2357. The nightly's one job used 43 of its 45 minutes on 12 Oct,
  and a job cancelled at 45 prints nothing more: not the harnesses that
  failed, not the ten slowest. scripts\dev\Nightly-Harnesses.ps1 now runs the
  harnesses in shares, one job each, inside a time it is given. This runs it
  against stand-in harnesses in a scratch repository and proves:

    1. every harness is in exactly one share: two shares between them run
       each one once, and none twice;
    2. a harness that passes, one that fails, one past its clock (named in
       its header) and one that leaves a process running are each printed
       as they end, what was left running is ended and fails the one that
       left it (#6056), and the summary names the three that failed, the one
       that timed out as such and the one that left a process by what it
       left, the slowest, and exits 1; a share whose one fault is a process
       left running is red. Each also says when it
       starts, with its clock, before the line it ends with (#8485). A
       lasting change at the checkout's root fails the share and keeps the
       evidence. A failure of one named in -Unjudged (#8873) is a warning,
       not a failed harness: it still runs and the start log keeps its exit,
       the run is green if nothing else failed, its report and the run's
       page say not judged and not failed (#11039), and a name that is no
       harness is refused;
    3. a harness whose clock would not fit in what is left of the budget is
       not started, is named "not run, out of time", turns the share red,
       and the summary is still printed;
    4. nightly.yml runs it once for each share in its matrix, tells it how
       many shares the matrix has, keeps one share's failure from cancelling
       the other, and gives it a budget inside the job's minutes; the
       matrix, -Of, the job's name and the harness report's count all come
       from the "shares" job's one number, whose list is run here and is 1
       to that number (#4298);
    5. -Only (#2970) runs the harnesses named, split by commas or spaces, and
       no others, in the order given, refuses a name that is no harness
       before anything runs, and is red when a named one fails;
    6. harnesses.yml starts only by dispatch, reads the repository and
       nothing more, runs on GitHub's runner, and hands the names to -Only
       through the environment, never pasted into a script it runs;
    7. -Throttle (#3114) runs that many side by side and no more, prints
       each as it ends; with -Share, past
       the share only into free cores, so a full machine runs its share and
       still every one; a harness whose
       header says RUNS ALONE runs after the rest with nothing beside it;
       on Windows each line says the processor time and the processes the
       harness used, which its job object counted, children included; a
       harness tests\gate-excluded.txt names runs alone after the rest too,
       as only the gate's have run side by side, and nightly.yml runs its
       shares side by side this way (#6088). None of it is judged by how
       fast the machine starts a stand-in (#9880): they wait for each other,
       and how many ran at once is read off the order of the run's lines;
    8. -StartLog (#3114) adds a line of JSON as each harness starts, with
       its process id and start time, and as it ends, with its exit code and
       whether it said SKIP, for scripts\dev\Trace-Gate-Here.ps1 to read.
    9. no runner gets a longer clock for its name: the off-box clock One's
       runners had (#4981) went with them (#9098, #9159), so a harness on a
       runner still called thornswood-pr-* keeps 300 s like everywhere else,
       and the script keeps no list of heavy harnesses for it.
   10. no pwsh it starts rewrites PowerShell's shared start-up profile
       (#5752): it sets DOTNET_MultiCoreJitNoProfileGather=1 before any
       harness starts, and a pwsh started with that reads the profile but
       leaves it as it was, while one started without it writes it as it
       exits (off Windows, where XDG_CACHE_HOME puts the profile in a
       scratch folder; Windows' pwsh keeps it under the account's own
       LOCALAPPDATA whatever the process is given, so there that half says
       SKIP).
   11. off Windows each harness has the empty input file itself as its
       input, not a pipe Start-Process writes into after the start, which
       fails with "Broken pipe" when the harness has already ended (#8275),
       and the process the start log names is the harness.

  Every part runs on every machine (#4904). Nightly-Harnesses.ps1 finds what
  a harness leaves running through a job object on Windows and, elsewhere,
  through a mark in each harness's environment that /proc shows, so parts 1
  to 3 and 5 run off Windows too and hold its kill there to the same test.

  Writes only into a scratch folder under TEMP, which it removes.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
$script = Join-Path $repo 'scripts\dev\Nightly-Harnesses.ps1'
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-nightly-harnesses-' + [Guid]::NewGuid().ToString('N'))
$utf8 = New-Object Text.UTF8Encoding($false)
function Put([string]$path, [string]$text) {
    $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $path))
    [IO.File]::WriteAllText($path, $text, $utf8)
}
function Run([string]$root, [string[]]$more) {
    $out = Join-Path $work ('out-' + [Guid]::NewGuid().ToString('N'))
    $said = @(& pwsh -NoProfile -NonInteractive -File $script -Root $root -OutDir $out @more 2>&1 | ForEach-Object { "$_" })
    return @{ Code = $LASTEXITCODE; Said = ($said -join "`n") }
}
# How many ran at once, at most, by the run's own lines: "started" is printed
# once a harness has started and "---" once it has ended, in the order they
# happened, so no more were ever up than these lines have open. A pattern
# names the harnesses counted; the rest are left out.
function Most-AtOnce([string]$said, [string]$like = '.') {
    $up = 0; $most = 0
    foreach ($m in [regex]::Matches($said, '(?m)^(started|---) (\S+?),?  ?(?:on a|\()')) {
        if ($m.Groups[2].Value -notmatch $like) { continue }
        if ($m.Groups[1].Value -eq 'started') { $up++; $most = [Math]::Max($most, $up) } else { $up-- }
    }
    return $most
}
# True when nothing else was running as the named one started or before it
# ended, by the same lines.
function Ran-Alone([string]$said, [string]$name) {
    $up = @{}; $ok = $false
    foreach ($m in [regex]::Matches($said, '(?m)^(started|---) (\S+?),?  ?(?:on a|\()')) {
        $n = $m.Groups[2].Value
        if ($m.Groups[1].Value -eq '---') { $up.Remove($n); continue }
        if ($up.ContainsKey($name)) { return $false }
        if ($n -eq $name) { if ($up.Count) { return $false }; $ok = $true }
        $up[$n] = $true
    }
    return $ok
}
function Ran([string]$said) {
    return @([regex]::Matches($said, '(?m)^--- (\S+)  \(') | ForEach-Object { $_.Groups[1].Value })
}

try {
    # ---- 1. the shares --------------------------------------------------------
    $a = Join-Path $work 'shares'
    foreach ($n in 'a', 'b', 'c', 'd', 'e') { Put (Join-Path $a "tests\test-$n.js") "console.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n" }
    Put (Join-Path $a 'tests\test-f.ps1') "Write-Host '0 passed, 0 failed'`nexit 0`n"
    Put (Join-Path $a 'tests\not-a-harness.js') "process.exitCode = 1;`n"
    Put (Join-Path $a 'voice\tests\test-v.js') "console.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $a 'launcher\tests\test-l.js') "console.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $a 'launcher\tests\helper.js') "process.exitCode = 1;`n"
    $r1 = Run $a @('-Shard', '1', '-Of', '2')
    $r2 = Run $a @('-Shard', '2', '-Of', '2')
    $one = @(Ran $r1.Said); $two = @(Ran $r2.Said)
    $all = @($one + $two | Sort-Object)
    $want = @('test-a.js', 'test-b.js', 'test-c.js', 'test-d.js', 'test-e.js', 'test-f.ps1', 'voice/tests/test-v.js', 'launcher/tests/test-l.js' | Sort-Object)
    Yes ("two shares between them run every harness once, a product's own by its path (" + ($all -join ', ') + ")") (($all -join ',') -eq ($want -join ','))
    Yes '  and no harness in both' (-not @($one | Where-Object { $two -contains $_ }).Count)
    Yes ("  each share some of them ({0} and {1})" -f $one.Count, $two.Count) ($one.Count -ge 3 -and $two.Count -ge 3)
    Yes '  a file that is not test-* is no harness' (-not ($all -contains 'not-a-harness.js'))
    Yes '  both green, each saying so' ($r1.Code -eq 0 -and $r2.Code -eq 0 -and $r1.Said -match 'every harness passed' -and $r2.Said -match 'every harness passed')
    $r = Run $a @('-Shard', '3', '-Of', '2')
    Yes "  a share that is not one of them is refused (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count)

    # ---- 2. what each kind of harness looks like ------------------------------
    $b = Join-Path $work 'kinds'
    Put (Join-Path $b 'tests\test-1-pass.js') "console.log('PASS  one thing');`nconsole.log('1 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $b 'tests\test-2-fail.ps1') "Write-Host 'FAIL  one thing'`nexit 1`n"
    Put (Join-Path $b 'tests\test-3-hang.js') "// NIGHTLY CLOCK: 3 seconds. A stand-in that never ends.`nconsole.log('started');`nsetInterval(() => {}, 1000);`n"
    # It writes the id of what it leaves running outside the checkout, so
    # the run can be held to having ended it, not only to naming it (#4904).
    $leftPid = Join-Path $work 'left.pid'
    Put (Join-Path $b 'tests\test-4-leaves.js') ("const { spawn } = require('child_process');`n" +
        "const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });`n" +
        "require('fs').writeFileSync(" + ($leftPid | ConvertTo-Json) + ", String(c.pid));`n" +
        "c.unref();`nconsole.log('left one running');`nconsole.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n")
    $r = Run $b @()
    Yes "a share with a failure is red (exit $($r.Code))" ($r.Code -eq 1)
    Yes '  every harness is printed with its time and what it said' ($r.Said -match '(?m)^--- test-1-pass\.js  \([0-9.]+s[,)]' -and $r.Said -match 'PASS  one thing' -and $r.Said -match 'FAIL  one thing')
    # #8485: each also says when it starts, before its "---" line, so a step
    # stopped part way still names what was running.
    $startsFirst = $true
    foreach ($n in 'test-1-pass.js', 'test-2-fail.ps1', 'test-3-hang.js', 'test-4-leaves.js') {
        $st = [regex]::Match($r.Said, '(?m)^started ' + [regex]::Escape($n) + ', on a \d+ s clock\s*$')
        $end = [regex]::Match($r.Said, '(?m)^--- ' + [regex]::Escape($n) + '  \(')
        if (-not $st.Success -or -not $end.Success -or $st.Index -gt $end.Index) { $startsFirst = $false }
    }
    Yes '  each says when it starts, with its clock, before the line it ends with (#8485)' ($startsFirst -and $r.Said -match '(?m)^started test-3-hang\.js, on a 3 s clock\s*$')
    Yes '  the failed one is named where it failed' ($r.Said -match '::error file=.*?test-2-fail\.ps1::harness failed \(exit 1\)')
    Yes '  the one past its clock is killed and named, on the clock its header gives' ($r.Said -match '::error file=.*?test-3-hang\.js::harness timed out after 3s and was killed' -and $r.Said -match '--- test-3-hang\.js  \([0-9.]+s, on a 3 s clock it names[,)]')
    Yes '  what one left running is killed and named, as a failure (#6056)' ($r.Said -match '::error file=.*?test-4-leaves\.js::harness left 1 process\(es\) running when it ended, now killed: node')
    # #10868: a name alone does not say what started it.
    $what = '  and what it was started as is said, with what started it (#10868)'
    if ($OnWindows) { Yes $what ($r.Said -match '(?m)^left running by test-4-leaves\.js: \d+ node\.exe, started by \d+, which has ended \(.*setInterval') }
    else { Write-Host "SKIP$what`: Windows only, where the runner asks Windows for it" }
    $left = $(if (Test-Path -LiteralPath $leftPid) { [int]([IO.File]::ReadAllText($leftPid)) } else { 0 })
    # Off Windows a killed process whose parent ended stays in /proc as a
    # zombie (state Z) until init collects it, so that counts as ended.
    $state = ''
    if (-not $OnWindows -and $left) { try { $st = [IO.File]::ReadAllText('/proc/' + $left + '/stat'); $state = ($st.Substring($st.LastIndexOf(')') + 2) -split ' ')[0] } catch { $state = '' } }
    $still = $left -and (Get-Process -Id $left -ErrorAction SilentlyContinue) -and $state -ne 'Z'
    Yes ("  and it is ended once the run ends (process $left" + $(if ($state) { ', state ' + $state } else { '' }) + ')') ($left -gt 0 -and -not $still)
    # Nothing is stopped here by that number: once the run has ended it, the
    # number may be another harness's process (#7922). What this harness
    # leaves running the gate ends at its end, by its own job or mark.
    Yes '  the summary names the three that failed, the one that timed out and the one that left a process as such' ($r.Said -match '(?m)^3 harness\(es\) failed: test-2-fail\.ps1, test-3-hang\.js \(timed out\), test-4-leaves\.js \(left node running\)\s*$')
    # Which ran longest is the machine's to say: on a busy runner the
    # PowerShell one can take longer than the 3 s clock the hang is
    # killed on. So the line is held to the times printed above it: every
    # harness that ran, each with its own time, longest first.
    $ran = @{}
    foreach ($m in [regex]::Matches($r.Said, '(?m)^--- (\S+)  \(([0-9.]+)s')) { $ran[$m.Groups[1].Value] = [double]$m.Groups[2].Value }
    $slow = [regex]::Match($r.Said, '(?m)^slowest: (.+?)\s*$').Groups[1].Value
    $listed = @($slow -split ', ' | Where-Object { $_ } | ForEach-Object { $n, $t = $_ -split ' ', 2; [pscustomobject]@{ Name = $n; Secs = [double]($t -replace 's$', '') } })
    $inOrder = $true
    for ($i = 1; $i -lt $listed.Count; $i++) { if ($listed[$i].Secs -gt $listed[$i - 1].Secs) { $inOrder = $false } }
    $same = $listed.Count -eq $ran.Count -and -not @($listed | Where-Object { -not $ran.ContainsKey($_.Name) -or $ran[$_.Name] -ne $_.Secs }).Count
    Yes ('  and the slowest, longest first, with the times above (' + $slow + ')') ($ran.Count -eq 4 -and $same -and $inOrder -and $r.Said -match '(?m)^all of them, added up: \d+s, in \d+s')
    # #6056: a process left running holds files and ports the next harness
    # meets (#5925); as a warning on a green share it was read past for weeks.
    $lb = Join-Path $work 'leaves'
    $leftPid2 = Join-Path $work 'left2.pid'
    Put (Join-Path $lb 'tests\test-1-leaves.js') ("const { spawn } = require('child_process');`n" +
        "const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });`n" +
        "require('fs').writeFileSync(" + ($leftPid2 | ConvertTo-Json) + ", String(c.pid));`n" +
        "c.unref();`nconsole.log('PASS  all it checks');`nconsole.log('1 passed, 0 failed');`nprocess.exitCode = 0;`n")
    $r = Run $lb @()
    Yes "a share whose one harness passed but left a process running is red (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'PASS  all it checks' -and $r.Said -match '(?m)^1 harness\(es\) failed: test-1-leaves\.js \(left node running\)\s*$')

    # ---- 3. the budget ----------------------------------------------------------
    # The two that may not start ask for the whole budget, so any time at all
    # spent on the first leaves too little; the first has 50 s to spare. It
    # was a 10 s clock in 12 s, so a machine two seconds slow to start the
    # first found no room for that one either (#9880).
    $c = Join-Path $work 'budget'
    Put (Join-Path $c 'tests\test-1-first.js') "// NIGHTLY CLOCK: 10 seconds`nconsole.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $c 'tests\test-2-second.js') "// NIGHTLY CLOCK: 60 seconds`nconsole.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $c 'tests\test-3-third.js') "// NIGHTLY CLOCK: 60 seconds`nconsole.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n"
    $r = Run $c @('-BudgetSeconds', '60')
    Yes "with 60 s to run them in, the first (clock 10) runs and passes" ((@(Ran $r.Said) -join ',') -eq 'test-1-first.js')
    Yes '  the next two, whose 60 s would not fit after it, are not started' ($r.Said -match '::error file=.*?test-2-second\.js::not run, out of time' -and $r.Said -match '::error file=.*?test-3-third\.js::not run, out of time')
    Yes '  and are named in the summary, which is still printed' ($r.Said -match "(?m)^2 harness\(es\) not run, out of this share's 60 s; nightly\.yml needs another share: test-2-second\.js, test-3-third\.js\s*$" -and $r.Said -match '(?m)^slowest: test-1-first\.js ')
    Yes "  so the share is red though nothing that ran failed (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -notmatch 'every harness passed')
    $r = Run $c @('-BudgetSeconds', '600')
    Yes "with 600 s all three run and the share is green (exit $($r.Code))" ($r.Code -eq 0 -and (@(Ran $r.Said)).Count -eq 3)


    # ---- 4. the workflow ------------------------------------------------------
    $y = [IO.File]::ReadAllText((Join-Path $repo '.github\workflows\nightly.yml'))
    $calls = @([regex]::Matches($y, 'Nightly-Harnesses\.ps1 -Shard \$\{\{ matrix\.shard \}\} -Of \$\{\{ strategy\.job-total \}\}(?: -Unjudged "\$env:UNJUDGED")? -BudgetSeconds (\d+)'))
    Yes 'nightly.yml runs Nightly-Harnesses.ps1 for the share its matrix names, once, -Of its matrix''s length (#4298)' ($calls.Count -eq 1)
    $job = [regex]::Match($y, '(?s)(?m)^  harnesses:\s*$(.*?)(?=^  [A-Za-z0-9_-]+:\s*$|\z)').Groups[1].Value
    Yes '  in a job of its own named for its share of the matrix''s length' ($job -match ('(?m)^    name: Test harnesses \(' + [regex]::Escape('${{ matrix.shard }} of ${{ strategy.job-total }}') + '\)\s*$'))
    Yes '  whose matrix is the "shares" job''s list' ($job -match '(?m)^    needs: shares\s*$' -and $job -match ('(?m)^\s+shard: ' + [regex]::Escape('${{ fromJSON(needs.shares.outputs.list) }}') + '\s*$'))
    $yCode = (($y -split "`r?`n") | Where-Object { $_ -notmatch '^\s*#' }) -join "`n"
    Yes '  and no number of shares is typed anywhere else in the workflow' ($yCode -notmatch '(?m)^\s+shard:\s*\[' -and $yCode -notmatch '-Of \d' -and $yCode -notmatch '-Expect \d' -and $yCode -notmatch '\bof \d+\)')
    $sj = [regex]::Match($y, '(?s)(?m)^  shares:\s*$(.*?)(?=^  [A-Za-z0-9_-]+:\s*$|\z)').Groups[1].Value
    $count = [regex]::Match($sj, '(?s)run: \|\s*\r?\n(.*)').Groups[1].Value
    $count = (($count -split "`r?`n") | ForEach-Object { $_ -replace '^          ', '' }) -join "`n"
    Yes '  the "shares" job gives its list and count as outputs' ($sj -match ('(?m)^      list: ' + [regex]::Escape('${{ steps.count.outputs.list }}')) -and $sj -match ('(?m)^      count: ' + [regex]::Escape('${{ steps.count.outputs.count }}')))
    $outFile = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-shares-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.txt')
    $savedOut = $env:GITHUB_OUTPUT
    try {
        [IO.File]::WriteAllText($outFile, '')
        $env:GITHUB_OUTPUT = $outFile
        & ([scriptblock]::Create($count))
        $o = @{}
        foreach ($l in [IO.File]::ReadAllLines($outFile)) { $k, $v = $l -split '=', 2; $o[$k] = $v }
    } finally {
        $env:GITHUB_OUTPUT = $savedOut
        Remove-Item -LiteralPath $outFile -Force -ErrorAction SilentlyContinue
    }
    $of = [int]$o['count']
    $shards = @(($o['list'] | ConvertFrom-Json) | ForEach-Object { [string]$_ })
    Yes ("  and its list, run here, is the shares 1 to its count of $of (" + ($shards -join ', ') + ")") ($of -ge 2 -and (($shards -join ',') -eq ((1..$of) -join ',')))
    Yes '  the nightly uses three standard Windows shares for its measured load (#6088)' ($of -eq 3)
    if ($of -eq 3 -and ($shards -join ',') -eq '1,2,3') {
        $nightlyRan = @(foreach ($shard in $shards) {
            $part = Run $a @('-Shard', $shard, '-Of', [string]$shards.Count)
            $ran = @(Ran $part.Said)
            Yes "  nightly share $shard runs its part" ($part.Code -eq 0 -and $ran.Count -gt 0)
            $ran
        })
        Yes '  the nightly matrix runs every fixture harness exactly once, including product harnesses' (
            (($nightlyRan | Sort-Object) -join ',') -eq ($want -join ','))
    }
    $rj = [regex]::Match($y, '(?s)(?m)^  harness-report:\s*$(.*?)(?=^  [A-Za-z0-9_-]+:\s*$|\z)').Groups[1].Value
    Yes '  and the harness report waits for that many reports' ($rj -match '(?m)^    needs: \[shares, harnesses\]\s*$' -and $rj -match ('(?m)^\s+SHARES: ' + [regex]::Escape('${{ needs.shares.outputs.count }}')) -and $rj -match '-Expect \(\[int\]\$env:SHARES\)')
    Yes '  where one share failing does not cancel the other' ($job -match '(?m)^\s+fail-fast:\s*false\s*$')
    Yes '  on GitHub''s Windows runner, a runner a share (#4983)' ($job -match ('(?m)^\s+runs-on: ' + [regex]::Escape('windows-latest') + '\s*$'))
    $minutes = [int][regex]::Match($job, '(?m)^\s+timeout-minutes:\s*(\d+)').Groups[1].Value
    $budget = $(if ($calls.Count) { [int]$calls[0].Groups[1].Value } else { 0 })
    Yes ("  with a budget ($budget s) that leaves room inside the job's $minutes minutes for the rest of it") ($budget -gt 0 -and $minutes -gt 0 -and $budget -le ($minutes * 60 - 180))
    Yes '  and the old inline harness loop is gone from the workflow' ($y -notmatch 'function Run-One' -and $y -notmatch 'function Kill-Left')

    # ---- 5. named harnesses (-Only, #2970) -----------------------------------
    $r = Run $a @('-Only', 'test-b.js, voice/tests/test-v.js test-f.ps1')
    Yes ("-Only runs the named harnesses and no others (" + ((@(Ran $r.Said) | Sort-Object) -join ', ') + ")") (((@(Ran $r.Said) | Sort-Object) -join ',') -eq ((@('test-b.js', 'test-f.ps1', 'voice/tests/test-v.js') | Sort-Object) -join ','))
    Yes "  split by commas or spaces, and green when they pass (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match 'every harness passed')
    # In the order given (12 Nov 2026): Run-Gate.ps1 hands a share's
    # names longest first, and one at a time each ends before the next.
    $r = Run $a @('-Only', 'test-e.js test-a.js voice/tests/test-v.js test-c.js')
    Yes ("  and starts them in the order given, not by name (" + ((Ran $r.Said) -join ', ') + ")") ($r.Code -eq 0 -and ((Ran $r.Said) -join ',') -eq 'test-e.js,test-a.js,voice/tests/test-v.js,test-c.js')
    $r = Run $a @('-Only', 'test-b.js test-nope.js')
    Yes "  a name that is no harness is refused and nothing runs (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count -and $r.Said -match 'no such harness here, so nothing was run: test-nope\.js')
    $r = Run $a @('-Only', 'not-a-harness.js')
    Yes "  a file that is not test-* cannot be named into a run (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count)
    $r = Run $b @('-Only', 'test-2-fail.ps1')
    Yes "  a named harness that fails turns the run red (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '(?m)^1 harness\(es\) failed: test-2-fail\.ps1\s*$')
    # -Unjudged (#8873): a content check over a content build that is not
    # of this checkout's inputs runs, and is traced, but its failure is not
    # this run's; any other failure still is.
    $sl = Join-Path $work 'unjudged-starts.jsonl'
    $r = Run $b @('-Only', 'test-1-pass.js test-2-fail.ps1', '-Unjudged', 'test-2-fail.ps1', '-StartLog', $sl)
    $ends = @(Get-Content -LiteralPath $sl | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.PSObject.Properties['end'] })
    Yes "-Unjudged: a failure of one named is a warning, the run is green, and it says so (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match "::warning file=[^\r\n]*?test-2-fail\.ps1::harness failed \(exit 1\) over a content build that is not of this checkout's inputs" -and
        $r.Said -match "(?m)^1 content check\(s\) failed over a content build that is not of this checkout's inputs, not judged here: test-2-fail\.ps1\s*$" -and $r.Said -notmatch 'harness\(es\) failed' -and $r.Said -match 'every harness judged here passed')
    Yes '  it still ran, and the start log keeps its exit for the trace' (@(Ran $r.Said) -contains 'test-2-fail.ps1' -and @($ends | Where-Object { $_.name -eq 'test-2-fail.ps1' -and $_.code -eq 1 }).Count -eq 1)
    # And in its report and on the run's page (#11039): the nightly's comment
    # is made from them, and on 29 Dec 2026 it listed about 300 such checks.
    $ux = Join-Path $work 'unjudged.xml'
    $um = Join-Path $work 'unjudged.md'
    $r = Run $b @('-Only', 'test-1-pass.js test-2-fail.ps1', '-Unjudged', 'test-2-fail.ps1', '-Report', $ux, '-Summary', $um)
    $uxText = $(if (Test-Path -LiteralPath $ux) { [IO.File]::ReadAllText($ux) } else { '' })
    $umText = $(if (Test-Path -LiteralPath $um) { [IO.File]::ReadAllText($um) } else { '' })
    Yes "  its report has no failure and marks the check not judged (exit $($r.Code))" ($r.Code -eq 0 -and $uxText -match '<testsuites [^>]*failures="0"' -and $uxText -notmatch '<failure' -and $uxText -match 'name="one thing" notjudged="true"')
    Yes '  and the page lists it apart, not as failed' ($umText -match '(?m)^2 checks in 2 harnesses: 0 failed, 0 skipped, 1 not judged\.\s*$' -and $umText -match '(?ms)^### Not judged here\s*$.*^- `test-2-fail\.ps1`: 1\s*$' -and $umText -notmatch '(?m)^### test-2-fail')
    $r = Run $lb @('-Unjudged', 'test-1-leaves.js', '-Report', $ux)
    Yes "  one that left a process running still fails, not judged or not (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '(?m)^1 harness\(es\) failed: test-1-leaves\.js \(left node running\)\s*$' -and [IO.File]::ReadAllText($ux) -match '<testsuites [^>]*failures="1"')
    $r = Run $b @('-Only', 'test-1-pass.js test-2-fail.ps1', '-Unjudged', 'test-1-pass.js')
    Yes "  a failure of one not named still turns the run red (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '(?m)^1 harness\(es\) failed: test-2-fail\.ps1\s*$' -and $r.Said -notmatch 'not judged here')
    $r = Run $b @('-Only', 'test-1-pass.js', '-Unjudged', 'test-nope.js')
    Yes "  a name that is no harness is refused and nothing runs (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count -and $r.Said -match '-Unjudged names no such harness here, so nothing was run: test-nope\.js')


    # ---- 6. the workflow that runs them on demand -----------------------------
    $h = [IO.File]::ReadAllText((Join-Path $repo '.github\workflows\harnesses.yml'))
    Yes 'harnesses.yml starts only when somebody dispatches it' ($h -match '(?m)^on:\s*\r?\n  workflow_dispatch:' -and $h -notmatch '(?m)^  (push|pull_request|pull_request_target|schedule):')
    Yes '  reads the repository and nothing more' ($h -match '(?m)^permissions:\s*\r?\n  contents: read\s*\r?\n(?!  )')
    Yes '  on GitHub''s Windows runner, as the nightly''s shares are (#4983)' ($h -match ('(?m)^\s+runs-on: ' + [regex]::Escape('windows-latest') + '\s*$'))
    Yes '  hands the names to Nightly-Harnesses.ps1 -Only through the environment' ($h -match 'HARNESSES: \$\{\{ inputs\.harnesses \}\}' -and $h -match 'Nightly-Harnesses\.ps1 -Only \$env:HARNESSES')
    $runs = @([regex]::Matches($h, '(?ms)^\s+run: \|\s*\r?\n(.*?)(?=^\s+- |\z)') | ForEach-Object { $_.Groups[1].Value })
    Yes '  and never pastes them into a script it runs' ($runs.Count -ge 1 -and -not @($runs | Where-Object { $_ -match '\$\{\{\s*inputs\.' }).Count)

    $rootAudit = Join-Path $work 'root-audit'
    $rootReport = Join-Path $work 'root-audit.xml'
    Put (Join-Path $rootAudit 'tests/test-root-audit.js') ("const fs = require('fs');`n" +
        "fs.writeFileSync('stray-root.txt', 'x');`nconsole.log('PASS  fixture ran');`nconsole.log('1 passed, 0 failed');`n")
    $result = Run $rootAudit @('-Report', $rootReport)
    Yes 'a root change fails the share even when its harnesses pass' (
        $result.Code -eq 1 -and $result.Said -match 'PASS  fixture ran' -and
        $result.Said -match '::error::the harness share changed the repository root: stray-root.txt \(added\)' -and
        $result.Said -notmatch 'harness\(es\) failed:')
    Yes 'the root audit preserves the evidence and names it in the report' (
        (Test-Path -LiteralPath (Join-Path $rootAudit 'stray-root.txt')) -and
        ([IO.File]::ReadAllText($rootReport) -match 'harness share root audit'))

    # ---- 7. side by side (-Throttle, #3114) -------------------------------
    # Each stand-in leaves a mark in marks\ while it runs. In a run that has
    # to be side by side they wait for each other: none ends before as many
    # marks as tests\meet.txt says are up at once, and whoever sees that
    # says MET and leaves tests\met, so the ones that start later end at
    # once. They used to live 1.5 s and count the marks at the end, which
    # passed only on a machine that started three of them inside that
    # (#9880). If the run never puts that many side by side, the first
    # stand-in is ended by its own clock and the run is red.
    $d = Join-Path $work 'side'
    $mk = "const fs=require('fs'),path=require('path');const dir=path.join(__dirname,'..','marks');fs.mkdirSync(dir,{recursive:true});"
    function Meets([string]$n) {
        return "// NIGHTLY CLOCK: 100 seconds`n" + $mk + "const up=__dirname,me=path.join(dir,'$n'),met=path.join(up,'met');fs.writeFileSync(me,'');" +
            "const want=Number(fs.readFileSync(path.join(up,'meet.txt'),'utf8'));" +
            "const t=setInterval(()=>{const n=fs.readdirSync(dir).length;const over=fs.existsSync(met);if(!over&&n<want)return;" +
            "if(!over){fs.writeFileSync(met,'');console.log('MET '+n);}clearInterval(t);fs.unlinkSync(me);console.log('0 passed, 0 failed');process.exitCode=0;},20);`n"
    }
    # How many are to meet in the next run: 1 is none but itself.
    function Meet([string]$root, [int]$many) {
        Put (Join-Path $root 'tests\meet.txt') "$many"
        Remove-Item -LiteralPath (Join-Path $root 'tests/met') -Force -ErrorAction SilentlyContinue
    }
    function Met([string]$said) { return [int][regex]::Match($said, '(?m)^MET (\d+)').Groups[1].Value }
    foreach ($n in 'a', 'b', 'c', 'd', 'e', 'f') { Put (Join-Path $d "tests\test-$n.js") (Meets $n) }
    Put (Join-Path $d 'tests\test-0-alone.js') ("// RUNS ALONE: a stand-in that fails when another runs beside it.`n" + $mk +
        "const n=fs.readdirSync(dir).length;setTimeout(()=>{const m=fs.readdirSync(dir).length;console.log('ALONE SAW '+(n+m));console.log('0 passed, 0 failed');process.exitCode = n+m?1:0;},700);`n")
    Put (Join-Path $d 'tests\test-g-children.js') ("const {execFileSync}=require('child_process');" +
        "for(let i=0;i<3;i++)execFileSync(process.execPath,['-e','let x=0;for(let j=0;j<3e7;j++)x+=j']);console.log('0 passed, 0 failed');process.exitCode = 0;`n")
    # The machine the throttle sees is a file here (-BusyFrom): idle first.
    $busy = Join-Path $work 'busy.txt'
    [IO.File]::WriteAllText($busy, '0')
    Meet $d 3
    $r = Run $d @('-Throttle', '3', '-BusyFrom', $busy)
    $side = $r
    $ran = @(Ran $r.Said)
    $met = Met $r.Said; $most = Most-AtOnce $r.Said
    Yes ("-Throttle 3 runs every one and is green (exit $($r.Code), " + $ran.Count + ' ran)') ($r.Code -eq 0 -and $ran.Count -eq 8 -and $r.Said -match 'every harness passed')
    Yes "  side by side: three were up together, each waiting for the others (met $met)" ($met -eq 3)
    Yes "  and never more than three at once ($most)" ($most -eq 3)
    Yes '  the one whose header says RUNS ALONE ran last, with nothing beside it' ($ran.Count -and $ran[-1] -eq 'test-0-alone.js' -and (Ran-Alone $r.Said 'test-0-alone.js') -and $r.Said -match '(?m)^ALONE SAW 0')
    Yes '  and the summary says how many at a time and what the cores did' ($r.Said -match '(?m)^3 at a time; 1 run alone, after the rest' -and $r.Said -match "(?m)^the machine's \d+ cores while they ran: [0-9.]+% busy on average" -and
        $r.Said -match '(?m)^at once: [0-9.]+ on average, 3 at most; 3 always, up to 3 into free cores')
    # -Share 1 (#3114, after #3106's build on 22 Oct): on a machine with no
    # core free, one at a time, every one still run, and green; on an idle
    # one, more than one, up to -Throttle.
    [IO.File]::WriteAllText($busy, '100')
    Meet $d 1
    $r = Run $d @('-Throttle', '3', '-Share', '1', '-BusyFrom', $busy)
    $most = Most-AtOnce $r.Said
    Yes ("  -Share 1 on a machine with no core free: one at a time, every one, and green (exit $($r.Code), at most $most at once)") ($r.Code -eq 0 -and (Ran $r.Said).Count -eq 8 -and $most -eq 1 -and
        $r.Said -match '(?m)^at once: [0-9.]+ on average, 1 at most; 1 always, up to 3 into free cores')
    [IO.File]::WriteAllText($busy, '0')
    Meet $d 3
    $r = Run $d @('-Throttle', '3', '-Share', '1', '-BusyFrom', $busy)
    $met = Met $r.Said; $most = Most-AtOnce $r.Said
    Yes "  and on an idle one, past its share into the free cores, never past -Throttle (met $met, at most $most at once)" ($r.Code -eq 0 -and $met -eq 3 -and $most -eq 3)
    $r = Run $d @('-Throttle', '3', '-Share', '4')
    Yes "  a share past -Throttle is refused before anything runs (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count)
    if ($OnWindows) {
        $g = [regex]::Match($side.Said, '(?m)^--- test-g-children\.js  \([0-9.]+s, ([0-9.]+)s of processor in (\d+) process\(es\)\)')
        Yes ('  each harness says the processor its job counted, children included (' + $g.Value + ')') ($g.Success -and [int]$g.Groups[2].Value -eq 4 -and [double]$g.Groups[1].Value -gt 0)
        Yes '  and the summary adds them up' ($side.Said -match '(?m)^processor used by all of them: \d+s in \d+ processes')
    }
    $r = Run $d @('-Throttle', '0')
    Yes "  a throttle that is not 1 to 16 is refused before anything runs (exit $($r.Code))" ($r.Code -eq 2 -and -not (Ran $r.Said).Count)
    # Off the gate, alone (#6088): the nightly runs every harness side by
    # side, and one tests\gate-excluded.txt names has never run beside
    # another, so it runs as RUNS ALONE does, whether in tests\ or beside
    # its product.
    $x = Join-Path $work 'offgate'
    foreach ($n in 'a', 'b', 'c') { Put (Join-Path $x "tests\test-$n.js") (Meets $n) }
    Meet $x 3
    # Each off the gate leaves a mark too, and sorts first, so one at a
    # time from the start it would run beside the gate's.
    foreach ($p in 'tests\test-0-off.js', 'voice\tests\test-0-off.js') {
        $mkHere = $(if ($p.StartsWith('voice')) { $mk.Replace("path.join(__dirname,'..','marks')", "path.join(__dirname,'..','..','marks')") } else { $mk })
        Put (Join-Path $x $p) ($mkHere + "const n=fs.readdirSync(dir).length;const me=path.join(dir,'off-'+path.basename(path.dirname(__dirname)));fs.writeFileSync(me,'');" +
            "setTimeout(()=>{const m=fs.readdirSync(dir).length-1;fs.unlinkSync(me);console.log('OFF SAW '+(n+m));console.log('0 passed, 0 failed');process.exitCode = n+m?1:0;},700);`n")
    }
    Put (Join-Path $x 'tests\gate-excluded.txt') "# name  reason`ntest-0-off.js  a stand-in off the gate`nvoice/tests/test-0-off.js  another, beside its product`n"
    $r = Run $x @('-Throttle', '3', '-BusyFrom', $busy)
    $ran = @(Ran $r.Said)
    $met = Met $r.Said
    $offSaw = @([regex]::Matches($r.Said, '(?m)^OFF SAW (\d+)') | ForEach-Object { [int]$_.Groups[1].Value })
    Yes ("  harnesses the gate leaves out run alone, after the rest, and green (exit $($r.Code), ran " + ($ran -join ', ') + ')') ($r.Code -eq 0 -and $ran.Count -eq 5 -and
        ((@($ran | Select-Object -Last 2) | Sort-Object) -join ',') -eq 'test-0-off.js,voice/tests/test-0-off.js' -and $offSaw.Count -eq 2 -and -not @($offSaw | Where-Object { $_ -gt 0 }).Count -and
        (Ran-Alone $r.Said 'test-0-off.js') -and (Ran-Alone $r.Said 'voice/tests/test-0-off.js'))
    Yes "  while the gate's still run side by side (met $met)" ($met -eq 3)
    Yes '  and the summary counts them with the ones that run alone' ($r.Said -match '(?m)^3 at a time; 2 run alone, after the rest')
    $yRun = [regex]::Match($y, "(?m)^\s+\.\\scripts\\dev\\Nightly-Harnesses\.ps1 -Shard .*$").Value
    Yes '  nightly.yml runs its shares side by side, a core each and up to six (#6088)' ($yRun -match ' -Throttle 6 ' -and $yRun -match ([regex]::Escape('-Share ([Math]::Min(6, [Environment]::ProcessorCount))')))

    # ---- 8. the start log (-StartLog, #3114) --------------------------------
    $s = Join-Path $work 'startlog'
    Put (Join-Path $s 'tests\test-1-ok.js') "console.log('PASS  fine');`nconsole.log('1 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $s 'tests\test-2-skip.js') "console.log('  ok   one');`nconsole.log('SKIP  not here');`nconsole.log('SKIP  not here');`nconsole.log('  NOT RUN  that either');`nconsole.log('1 passed, 0 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $s 'tests\test-3-red.ps1') "Write-Host 'FAIL  no'`nexit 3`n"
    $log = Join-Path $work 'starts.jsonl'
    $t0 = [DateTime]::UtcNow.AddSeconds(-1)
    $r = Run $s @('-Throttle', '2', '-StartLog', $log)
    $lines = @()
    if (Test-Path -LiteralPath $log) { $lines = @(Get-Content -LiteralPath $log | Where-Object { $_ } | ForEach-Object { $_ | ConvertFrom-Json }) }
    $starts = @($lines | Where-Object { $null -ne $_.pid }); $ends = @($lines | Where-Object { $null -ne $_.code })
    Yes ("-StartLog has a start line for each harness, with its process id (" + (@($starts | ForEach-Object { $_.name + ' ' + $_.pid }) -join ', ') + ')') ($starts.Count -eq 3 -and -not @($starts | Where-Object { [int]$_.pid -le 0 }).Count -and ((@($starts.name | Sort-Object) -join ',') -eq 'test-1-ok.js,test-2-skip.js,test-3-red.ps1'))
    # pwsh's ConvertFrom-Json makes the time a DateTime already, and its text
    # would be read back as local time.
    $when = @($starts | ForEach-Object { if ($_.start -is [DateTime]) { $_.start.ToUniversalTime() } else { [DateTime]::Parse([string]$_.start, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() } })
    Yes '  and when it started, in UTC, during the run' ($when.Count -eq 3 -and -not @($when | Where-Object { $_ -lt $t0 -or $_ -gt [DateTime]::UtcNow }).Count)
    $byName = @{}; foreach ($e in $ends) { $byName[$e.name] = $e }
    Yes '  and an end line for each, with its exit code and whether it said SKIP' ($ends.Count -eq 3 -and $byName['test-1-ok.js'].code -eq 0 -and -not $byName['test-1-ok.js'].skipped -and
        $byName['test-2-skip.js'].code -eq 0 -and $byName['test-2-skip.js'].skipped -and $byName['test-3-red.ps1'].code -eq 3 -and -not $byName['test-3-red.ps1'].skipped)
    # #5293: gate-map.yml compares the lines of a Windows run and a Linux run.
    Yes '  each end line holds the SKIP and NOT RUN lines it said, once each, trimmed (#5293)' ($ends.Count -eq 3 -and
        (@($byName['test-2-skip.js'].skips) -join '|') -eq 'SKIP  not here|NOT RUN  that either' -and @($byName['test-1-ok.js'].skips).Count -eq 0)
    Yes '  and how many lines it began with PASS or ok' ($ends.Count -eq 3 -and $byName['test-1-ok.js'].passes -eq 1 -and $byName['test-2-skip.js'].passes -eq 1 -and $byName['test-3-red.ps1'].passes -eq 0)

    # ---- 9. no longer clock off the box (#4981, #9159) ------------------
    # The budget proves the clock: with 400 s, a 600 s clock does not fit
    # and the harness is not started, where a 300 s one does and runs.
    $hv = Join-Path $work 'heavy'
    Put (Join-Path $hv 'tests\test-2914-nexus-scripts.ps1') "Write-Host 'PASS  stand-in'`nWrite-Host '1 passed, 0 failed'`nexit 0`n"
    $runnerWas = $env:RUNNER_NAME
    try {
        foreach ($name in 'thornswood-pr-one', 'thornswood-vps-2', 'GitHub Actions 7', '') {
            $env:RUNNER_NAME = $name
            $where = $(if ($name) { $name } else { 'no runner' })
            $r = Run $hv @('-Only', 'test-2914-nexus-scripts.ps1', '-BudgetSeconds', '400')
            Yes "on $where the once heavy harness keeps 300 s: it fits in 400 s, runs and passes, and nothing says off the box (exit $($r.Code))" ($r.Code -eq 0 -and (@(Ran $r.Said) -join ',') -eq 'test-2914-nexus-scripts.ps1' -and $r.Said -notmatch 'longer clock' -and $r.Said -notmatch 'off the box')
        }
    } finally {
        if ($null -eq $runnerWas) { Remove-Item Env:\RUNNER_NAME -ErrorAction SilentlyContinue } else { $env:RUNNER_NAME = $runnerWas }
    }
    $src = [IO.File]::ReadAllText($script)
    Yes '  and Nightly-Harnesses.ps1 keeps no off-box list and reads no runner name for a clock' ($src -notmatch 'OFF_BOX_CLOCK' -and $src -notmatch 'RUNNER_NAME')

    # 10. The start-up profile (#5752).
    $src = [IO.File]::ReadAllText($script)
    $setAt = $src.IndexOf("`$env:DOTNET_MultiCoreJitNoProfileGather = '1'")
    $firstStart = $src.IndexOf('function Start-One')
    Yes 'Nightly-Harnesses.ps1 sets DOTNET_MultiCoreJitNoProfileGather=1 for the run, before anything starts a harness (#5752)' ($setAt -gt 0 -and $firstStart -gt $setAt)
    if ($onWindows) {
        Write-Host "SKIP  a pwsh started with it leaves the start-up profile as it was: Windows' pwsh keeps it under the account's LOCALAPPDATA whatever the process is given"
    } else {
        $pwshExe = (Get-Process -Id $PID).Path
        $profileAfter = {
            param([string]$cache, [string]$gather)
            $psi = [Diagnostics.ProcessStartInfo]::new($pwshExe)
            foreach ($a in @('-NoProfile', '-NonInteractive', '-Command', '[System.Net.Dns]::GetHostName() | Out-Null')) { $psi.ArgumentList.Add($a) }
            $psi.UseShellExecute = $false
            $psi.Environment['XDG_CACHE_HOME'] = $cache
            if ($gather) { $psi.Environment['DOTNET_MultiCoreJitNoProfileGather'] = $gather } else { $null = $psi.Environment.Remove('DOTNET_MultiCoreJitNoProfileGather') }
            $p = [Diagnostics.Process]::Start($psi); $p.WaitForExit()
            $f = Join-Path $cache 'powershell/StartupProfileData-NonInteractive'
            if (Test-Path -LiteralPath $f) { [IO.File]::ReadAllBytes($f) } else { ,@() }
        }
        $without = Join-Path $work 'cache-without'; $with = Join-Path $work 'cache-with'
        $wrote = @(& $profileAfter $without '')
        Yes '  a pwsh started without it writes the start-up profile as it exits (what the setting stops)' ($wrote.Count -gt 64)
        $seed = Join-Path $with 'powershell'
        $null = New-Item -ItemType Directory -Force -Path $seed
        [IO.File]::WriteAllBytes((Join-Path $seed 'StartupProfileData-NonInteractive'), [byte[]]$wrote)
        $left = @(& $profileAfter $with '1')
        Yes ('  a pwsh started with it leaves the profile it read as it was ({0} bytes before, {1} after)' -f $wrote.Count, $left.Count) ($left.Count -eq $wrote.Count -and [Convert]::ToBase64String([byte[]]$left) -eq [Convert]::ToBase64String([byte[]]$wrote))
    }

    # 11. What a harness is given as its input (#8275). Off Windows,
    # Start-Process -RedirectStandardInput feeds the file through a pipe after
    # the start, a newline even for an empty file, and fails with "Broken pipe"
    # when the harness has already ended. Each harness must have the empty
    # file itself as its input, and be the process the start log names.
    if ($OnWindows) {
        Write-Host 'SKIP  a harness has the empty file itself as its input: /proc, which shows what a process reads, is off Windows only, and on Windows Start-Process hands the file to the process itself'
    } else {
        $c = Join-Path $work 'input'
        Put (Join-Path $c 'tests\test-in.js') ("const fs = require('fs');`n" +
            "console.log('reads ' + fs.readlinkSync('/proc/self/fd/0'));`n" +
            "console.log('bytes ' + fs.readFileSync(0).length);`n" +
            "console.log('pid ' + process.pid);`nconsole.log('0 passed, 0 failed');`nprocess.exitCode = 0;`n")
        Put (Join-Path $c 'tests\test-in.ps1') ("Write-Host ('reads ' + (Get-Item -LiteralPath '/proc/self/fd/0').LinkTarget)`nWrite-Host '0 passed, 0 failed'`nexit 0`n")
        $log = Join-Path $work 'input-start.log'
        $r = Run $c @('-StartLog', $log)
        $reads = @([regex]::Matches($r.Said, '(?m)^reads (.*)$') | ForEach-Object { $_.Groups[1].Value.Trim() })
        Yes ('a harness, node or pwsh, has the empty file itself as its input, not a pipe (' + ($reads -join ', ') + ')') ($r.Code -eq 0 -and $reads.Count -eq 2 -and -not @($reads | Where-Object { $_ -notmatch 'stdin\.empty$' }).Count)
        Yes '  and reads nothing from it' ($r.Said -match '(?m)^bytes 0$')
        $said = [regex]::Match($r.Said, '(?m)^pid (\d+)').Groups[1].Value
        $starts = @(Get-Content -LiteralPath $log | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.name -eq 'test-in.js' -and $_.pid })
        Yes ('  the process the start log names is the harness itself (' + $said + ' and ' + (@($starts.pid) -join ',') + ')') ($said -and $starts.Count -eq 1 -and [string]$starts[0].pid -eq $said)
    }

    # ---- 12. to its own end (#10531) ------------------------------------------
    # On 28 Dec 2026 test-10428-relay-launcher.ps1 ran 4 of its 33 checks,
    # exited 0 with no count, and the Windows gate was green. A harness ends
    # on its count, so one that exits 0 on any other last line stopped short.
    $e = Join-Path $work 'ends'
    Put (Join-Path $e 'tests\test-1-short.js') "console.log('PASS  the first of two');`nreturn;`nconsole.log('PASS  the second');`nconsole.log('2 passed, 0 failed');`n"
    Put (Join-Path $e 'tests\test-2-short.ps1') "Write-Host 'PASS  the first of two'`nexit 0`nWrite-Host 'PASS  the second'`nWrite-Host '2 passed, 0 failed'`n"
    Put (Join-Path $e 'tests\test-3-says-failed.js') "console.log('FAIL  one');`nconsole.log('0 passed, 1 failed');`nprocess.exitCode = 0;`n"
    Put (Join-Path $e 'tests\test-4-whole.js') "console.log('PASS  one');`nconsole.log('PASS  two');`nconsole.log('');`nconsole.log('2 passed, 0 failed, 1 skipped');`nconsole.error('(node:1) a warning after the end');`nprocess.exitCode = 0;`n"
    Put (Join-Path $e 'tests\test-5-silent.js') "process.exitCode = 0;`n"
    Put (Join-Path $e 'tests\test-6-named.js') "console.log('PASS  one');`nconsole.log('PASS  test-6-named: 1 passed, 0 failed');`n"
    Put (Join-Path $e 'tests\test-7-logs-after.js') "console.log('PASS  one');`nconsole.log('1 passed, 0 failed');`nsetTimeout(() => console.log('[a module] its own line, from a timer'), 10);`n"
    Put (Join-Path $e 'tests\test-8-check-after.js') "console.log('PASS  one');`nconsole.log('1 passed, 0 failed');`nconsole.log('PASS  a check its count left out');`n"
    $endReport = Join-Path $work 'ends.xml'
    $r = Run $e @('-Report', $endReport)
    Yes "a share where harnesses exit 0 short of their count is red (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -notmatch 'every harness passed')
    Yes '  a node one that stops part way is named, with the line it ended on' ($r.Said -match '::error file=[^\r\n]*?test-1-short\.js::harness exited 0 before its count line, the last it prints: it ended on "PASS  the first of two"')
    Yes '  and so is a pwsh one' ($r.Said -match '::error file=[^\r\n]*?test-2-short\.ps1::harness exited 0 before its count line, the last it prints: it ended on "PASS  the first of two"')
    Yes '  one whose count says a check failed has not passed though it exited 0' ($r.Said -match '::error file=[^\r\n]*?test-3-says-failed\.js::harness exited 0 though its count says 1 failed')
    Yes '  one that prints nothing is short of its count too' ($r.Said -match '::error file=[^\r\n]*?test-5-silent\.js::harness exited 0 before its count line, the last it prints: it ended on nothing')
    Yes '  a count its name leads is a count' ($r.Said -notmatch 'test-6-named\.js::harness')
    Yes '  one whose loaded module logs a line after its count passes, as the site does from its timers' ($r.Said -notmatch 'test-7-logs-after\.js::harness' -and $r.Said -match 'its own line, from a timer')
    Yes '  one with a check after its count is short of it' ($r.Said -match '::error file=[^\r\n]*?test-8-check-after\.js::harness exited 0 with a check after its count line: "PASS  a check its count left out"')
    Yes '  one that ends on its count passes, whatever it wrote to its errors after' ($r.Said -notmatch 'test-4-whole\.js::harness' -and $r.Said -match '\(node:1\) a warning after the end')
    Yes '  the summary names the five, as short of their count' ($r.Said -match '(?m)^5 harness\(es\) failed: test-1-short\.js \(exit 0 short of its count\), test-2-short\.ps1 \(exit 0 short of its count\), test-3-says-failed\.js \(exit 0 short of its count\), test-5-silent\.js \(exit 0 short of its count\), test-8-check-after\.js \(exit 0 short of its count\)\s*$')
    $xml = $(if (Test-Path -LiteralPath $endReport) { [IO.File]::ReadAllText($endReport) } else { '' })
    Yes '  and the report holds each as a failing check' ($xml -match 'the harness exited 0 before its count line' -and $xml -match 'the harness exited 0 though its count says 1 failed' -and ([regex]::Matches($xml, '<failure')).Count -ge 6)
    $readme = [IO.File]::ReadAllText((Join-Path $repo 'tests\README.md'))
    Yes '  tests\README.md gives every harness that rule' ($readme -match 'Every harness ends on its count')
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
