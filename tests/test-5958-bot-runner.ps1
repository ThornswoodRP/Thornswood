<# #5958: exercise the actual shared runner with real Python processes.
   No Discord, repository data, package install or network is used here.
   #5712: a failed harness's annotation carries its FAIL lines.
   #7158: a fixture's child is held by a handle from the moment it is
   ready, and is judged gone by that handle the moment the runner returns.
   Windows gives a freed process id to the next new process, and other
   harnesses on the share start processes all the time, so an id looked up
   after the runner has let go can name some other process. #>
[CmdletBinding()]
param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$runner = Join-Path (Split-Path $PSScriptRoot) 'scripts/dev/Run-BotHarnesses.ps1'
$scratchParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$scratch = Join-Path $scratchParent ('bot-runner-5958-' + [Guid]::NewGuid().ToString('N'))
$tests = Join-Path $scratch 'bot/tests'
$null = New-Item -ItemType Directory -Path $tests -Force
$pass = 0; $fail = 0
function Yes($what, $ok) {
    if ($ok) { $script:pass++; Write-Host "PASS $what" }
    else { $script:fail++; Write-Host "FAIL $what" }
}
function Fixture($name, $source) { [IO.File]::WriteAllText((Join-Path $tests $name), $source) }
# Ordinary fixtures allow a cold interpreter. The separate uninstrumented
# timeout case still bounds startup; ownership cases control their ready point.
function Run([string]$Executable = $Python, [int]$Seconds = 20) {
    $script:output = & (Get-Process -Id $PID).Path -NoProfile -File $runner -Root $scratch -Python $Executable -TimeoutSeconds $Seconds 2>&1 | Out-String
    return $LASTEXITCODE
}
# Pause only the test clock at the real runner's timeout seam. Python, its
# bootstrap, job ownership, timeout and cleanup all remain the real code.
$readyRunner = Join-Path $scratch 'run-after-ready.ps1'
[IO.File]::WriteAllText($readyRunner, @'
param($Runner, $Root, $Python, $Ready, $Result, [switch]$ExitedParent)
$ErrorActionPreference = 'Stop'
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($Runner, [ref]$tokens, [ref]$errors)
$seams = @($ast.FindAll({ param($node)
    $node -is [Management.Automation.Language.AssignmentStatementAst] -and
    $node.Extent.Text -ceq '$timedOut = -not $process.WaitForExit($TimeoutSeconds * 1000)'
}, $true))
if ($errors.Count -or $seams.Count -ne 1) { throw 'expected exactly one unchanged timeout seam' }
$global:fixtureReady = @{ Path = $Ready; ExitedParent = [bool]$ExitedParent; Observed = $false; Stamp = 0L; Wait = 0.0; ChildId = 0; Child = $null; Text = $null; Why = '' }
$global:fixtureBreakpoint = Set-PSBreakpoint -Script $Runner -Line $seams[0].Extent.StartLineNumber -Action {
    $setup = [Diagnostics.Stopwatch]::StartNew()
    while ((-not [IO.File]::Exists($global:fixtureReady.Path) -or ($global:fixtureReady.ExitedParent -and -not $process.HasExited)) -and $setup.Elapsed.TotalSeconds -lt 20) {
        Start-Sleep -Milliseconds 10
    }
    $global:fixtureReady.Wait = $setup.Elapsed.TotalSeconds
    $global:fixtureReady.Observed = [IO.File]::Exists($global:fixtureReady.Path) -and (-not $global:fixtureReady.ExitedParent -or $process.HasExited)
    if ($global:fixtureReady.Observed) {
        # Hold the child by a handle now, while it is surely the fixture's.
        # The handle keeps its id from going to another process, and its
        # HasExited reads this process, not whatever has the id later.
        # This runs in the runner's own scope, so it sets nothing there.
        try {
            # For a moment after the rename the file is still held with the
            # right to delete it, and Windows refuses a reader that does not
            # share that right. ReadAllText does not: 151 of 3000 reads right
            # after a rename were refused, and none of 3000 opened this way
            # (measured on Windows 11, 22 Dec 2026).
            $global:fixtureReady.Text = [IO.StreamReader]::new([IO.FileStream]::new($global:fixtureReady.Path, 'Open', 'Read', ([IO.FileShare]'ReadWrite, Delete')))
            $global:fixtureReady.ChildId = [int]$global:fixtureReady.Text.ReadToEnd()
            $global:fixtureReady.Child = [Diagnostics.Process]::GetProcessById($global:fixtureReady.ChildId)
            $null = $global:fixtureReady.Child.SafeHandle
        } catch {
            $global:fixtureReady.Observed = $false
            $global:fixtureReady.Why = "$_"
        } finally { if ($global:fixtureReady.Text) { $global:fixtureReady.Text.Dispose() } }
    }
    $global:fixtureReady.Stamp = [Diagnostics.Stopwatch]::GetTimestamp()
    Remove-PSBreakpoint -Breakpoint $global:fixtureBreakpoint
}
$childGone = $false
try {
    & $Runner -Root $Root -Python $Python -TimeoutSeconds 1
    $code = $LASTEXITCODE
    # The moment the runner says the harness ended: is the child gone?
    $child = $global:fixtureReady.Child
    $childGone = $child -and $child.HasExited
} finally {
    Remove-PSBreakpoint -Breakpoint $global:fixtureBreakpoint -ErrorAction SilentlyContinue
    $elapsed = if ($global:fixtureReady.Stamp) { [Diagnostics.Stopwatch]::GetElapsedTime($global:fixtureReady.Stamp).TotalSeconds } else { -1 }
    $child = $global:fixtureReady.Child
    if ($child) {
        # A child the runner left running is ended here, through the same
        # handle, so the cleanup can never reach a process that took its id.
        if (-not $child.HasExited) { $child.Kill($true); $null = $child.WaitForExit(5000) }
        $child.Dispose()
    }
    [IO.File]::WriteAllText($Result, (@{ ready = $global:fixtureReady.Observed; wait = $global:fixtureReady.Wait; elapsed = $elapsed; childId = $global:fixtureReady.ChildId; childGone = [bool]$childGone; why = $global:fixtureReady.Why } | ConvertTo-Json))
}
exit $code
'@)
function RunReady([string]$Ready, [string]$Executable = $Python, [switch]$ExitedParent) {
    $resultPath = Join-Path $scratch ('ready-result-' + [Guid]::NewGuid().ToString('N') + '.json')
    $script:output = & (Get-Process -Id $PID).Path -NoProfile -File $readyRunner -Runner $runner -Root $scratch -Python $Executable -Ready (Join-Path $scratch $Ready) -Result $resultPath -ExitedParent:$ExitedParent 2>&1 | Out-String
    $code = $LASTEXITCODE
    $result = if ([IO.File]::Exists($resultPath)) { [IO.File]::ReadAllText($resultPath) | ConvertFrom-Json } else { $null }
    $readyOkay = $result -and $result.ready -and $result.wait -lt 20 -and $result.elapsed -ge 0
    Yes "fixture $Ready publishes readiness within its separate 20-second setup bound" $readyOkay
    if (-not $readyOkay) { throw "fixture readiness failed (what the ready runner kept: $($result | ConvertTo-Json -Compress)): $output" }
    $script:activeSeconds = $result.elapsed
    $script:childGone = [bool]$result.childGone
    if (-not $script:childGone) { Write-Host ("the fixture's child, id {0}, was still running when the runner returned:" -f $result.childId); Write-Host $output }
    return $code
}
try {
    Fixture 'test-a.py' @'
import os, pathlib, sys
assert os.environ['DISCORD_TOKEN'] == 'not-a-real-token'
assert os.environ['PYTHONIOENCODING'] == 'utf-8'
p = pathlib.Path(os.environ['THORNSWOOD_BOT_DATA'])
assert p.is_dir()
(p / 'from-a').write_text('isolated')
pathlib.Path('first-ran').write_text('yes')
print('first: ✓')
print('stderr detail', file=sys.stderr)
print('out' * 30000)
print('err' * 30000, file=sys.stderr)
'@
    Fixture 'test-z.py' "import pathlib; assert pathlib.Path('first-ran').read_text() == 'yes'; pathlib.Path('last-ran').write_text('yes')"
    Fixture 'helper.py' "raise RuntimeError('not a harness')"
    Yes 'the runner exists' (Test-Path -LiteralPath $runner)
    if (-not (Test-Path -LiteralPath $runner)) { throw 'runner missing (expected RED before implementation)' }
    # The runner publishes both Python pipes to its host output. Keep its
    # native stderr separate so a marker on the wrong pipe is not a pass.
    $runnerErrorPath = Join-Path $scratch 'first-runner-stderr.txt'
    $runnerStdout = & (Get-Process -Id $PID).Path -NoProfile -File $runner -Root $scratch -Python $Python -TimeoutSeconds 20 2> $runnerErrorPath | Out-String
    $firstResult = $LASTEXITCODE
    $runnerStderr = [string](Get-Content -LiteralPath $runnerErrorPath -Raw)
    $firstPassed = $firstResult -eq 0 -and (Test-Path (Join-Path $scratch 'last-ran'))
    Yes 'sorted real harnesses pass; helper is not selected; private environment is supplied' $firstPassed
    $pythonStdoutSeen = $runnerStdout -cmatch 'first: ✓'
    $pythonStderrSeen = $runnerStdout -cmatch 'stderr detail'
    Yes 'the Python stdout checkmark reaches the runner job output' $pythonStdoutSeen
    Yes 'the Python stderr detail reaches the runner job output' $pythonStderrSeen
    if (-not ($firstPassed -and $pythonStdoutSeen -and $pythonStderrSeen)) {
        # Report only lengths, marker presence and the checkmark position's
        # code units, not the large fixture lines or arbitrary error text.
        Write-Host ('    runner exit {0}; PowerShell {1}; console code page {2}' -f $firstResult, $PSVersionTable.PSVersion, [Console]::OutputEncoding.CodePage)
        foreach ($pipe in @(@{ Name = 'stdout'; Text = $runnerStdout }, @{ Name = 'stderr'; Text = $runnerStderr })) {
            $prefix = [regex]::Match($pipe.Text, '(?m)^first: ([^\r\n]{0,8})')
            $units = if ($prefix.Success) { ($prefix.Groups[1].Value.ToCharArray() | ForEach-Object { 'U+{0:X4}' -f [int]$_ }) -join ' ' } else { 'no prefix' }
            Write-Host ('    runner {0}: {1} chars; fixture stdout suffix {2}; fixture stderr marker {3}' -f $pipe.Name, $pipe.Text.Length, $units, ($pipe.Text -cmatch 'stderr detail'))
        }
    }
    # Two virtual environments of the same Python give two distinct
    # executables of one name. The same folder twice on PATH is found once
    # on Windows, so it never tested a choice (#8059). A .pth file in the
    # second one's site-packages, which Python runs as it starts, marks that
    # it ran and stops it, so a runner that takes it instead of the
    # first fails here.
    $oldPath = $env:PATH
    try {
        $pythonPath = (Get-Command $Python -CommandType Application | Select-Object -First 1).Source
        $bins = foreach ($v in 'named-first', 'named-second') {
            $venv = Join-Path $scratch $v
            & $pythonPath -m venv --without-pip $venv
            Join-Path $venv $(if ($OnWindows) { 'Scripts' } else { 'bin' })
        }
        $name = if ($OnWindows) { 'python.exe' } else { 'python' }
        $purelib = & (Join-Path $bins[1] $name) -c "import sysconfig; print(sysconfig.get_path('purelib'))"
        $marker = Join-Path $purelib 'second-python-ran'
        [IO.File]::WriteAllText((Join-Path $purelib 'second-python.pth'), "import pathlib, sys; pathlib.Path(r'$marker').write_text('yes'); sys.exit(9)`n")
        $env:PATH = $bins[0] + [IO.Path]::PathSeparator + $bins[1] + [IO.Path]::PathSeparator + $oldPath
        $found = @(Get-Command $name -CommandType Application | ForEach-Object { [IO.Path]::GetDirectoryName($_.Source) } | Select-Object -First 2)
        Yes 'the named-Python fixture resolves two distinct executables of one name, the first one first' (
            $found.Count -eq 2 -and $found[0] -eq $bins[0] -and $found[1] -eq $bins[1])
        $null = & (Join-Path $bins[1] $name) -c 'pass' 2>&1
        Yes 'the second one fails and says so when it runs' ($LASTEXITCODE -ne 0 -and (Test-Path -LiteralPath $marker))
        Remove-Item -LiteralPath $marker
        Yes 'a named executable runs the first Application of that name on PATH, not the second' ((Run -Executable $name) -eq 0 -and -not (Test-Path -LiteralPath $marker))
    } finally { $env:PATH = $oldPath }
    Fixture 'test-a.py' @'
import sys
print('PASS  the first thing')
print('FAIL  the door opens for the holder')
print('      the holder has no key')
sys.exit(7)
'@
    Remove-Item -LiteralPath (Join-Path $scratch 'last-ran')
    Yes 'a failed harness makes the runner fail while the remaining harness still runs' ((Run) -ne 0 -and (Test-Path (Join-Path $scratch 'last-ran')) -and $output -match 'test-a.py.*exit 7')
    # #5712: the annotation, which the checks page shows, carries its FAIL
    # lines and the reason under them, as a gate share's does.
    $said = [regex]::Match($output, '(?m)^::error file=[^\r\n]*test-a\.py::harness failed[^\r\n]*').Value
    Yes ('   and its annotation carries its FAIL line with the reason under it (' + $said + ')') ($said -match '::harness failed \(exit 7\): its FAIL lines%0AFAIL  the door opens for the holder%0A    the holder has no key$')
    Yes 'missing Python fails closed' ((Run -Executable (Join-Path $scratch 'missing-python.exe')) -ne 0)
    # A cold harness may time out before executing any fixture code. This
    # actual, uninstrumented run must still fail and continue the suite.
    Fixture 'test-a.py' "import time; time.sleep(30)"
    Fixture 'test-z.py' "import pathlib; pathlib.Path('after-cold-timeout').write_text('yes')"
    Yes 'the uninstrumented one-second deadline also bounds delayed startup and continues' ((Run -Seconds 1) -ne 0 -and (Test-Path (Join-Path $scratch 'after-cold-timeout')) -and $output -match 'timed out')
    # The timed-out harness starts a child which would leave a marker if it
    # survived. Verify termination of the actual descendant, not only a log.
    Fixture 'test-a.py' @'
import pathlib, subprocess, sys, time
time.sleep(2) # deliberately exceed the old startup race
p = subprocess.Popen([sys.executable, '-c', "import pathlib,time; time.sleep(60); pathlib.Path('child-survived').write_text('bad')"])
pathlib.Path('child-pid.pending').write_text(str(p.pid))
pathlib.Path('child-pid.pending').replace('child-pid')
time.sleep(60)
'@
    Fixture 'test-z.py' "import pathlib; pathlib.Path('after-timeout').write_text('yes')"
    Yes 'timeout fails and continues the suite' ((RunReady -Ready 'child-pid') -ne 0 -and (Test-Path (Join-Path $scratch 'after-timeout')) -and $output -match 'timed out')
    Yes 'timeout kills the owned child process as well as the harness' $childGone
    Yes 'the timed-out harness and its child are ended within 15 seconds' ($activeSeconds -lt 15)
    Fixture 'test-a.py' @'
import pathlib, subprocess, sys, time
time.sleep(2)
p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
pathlib.Path('pipe-child-pid.pending').write_text(str(p.pid))
pathlib.Path('pipe-child-pid.pending').replace('pipe-child-pid')
'@
    # Use the real interpreter for the exited-parent case so a venv
    # redirector's own exit cleanup cannot mask the ownership regression.
    $basePython = & $Python -c 'import sys; print(sys._base_executable)'
    if ($LASTEXITCODE -ne 0) { throw 'could not resolve the base Python interpreter' }
    # This fixture deliberately leaves a known child after its parent exits,
    # to exercise the pipe boundary. The ready runner holds that child by a
    # handle and ends it there if the runner did not.
    $pipeResult = RunReady -Ready 'pipe-child-pid' -Executable $basePython.Trim() -ExitedParent
    $pipeOkay = $pipeResult -ne 0 -and $activeSeconds -lt 15 -and $output -match 'descendants outlived'
    Yes 'an exited harness retaining child output pipes fails within its bound' $pipeOkay
    if (-not $pipeOkay) { Write-Host $output }
    Yes 'the runner owns the exited harness descendant before fixture cleanup' $childGone
    Fixture 'test-a.py' @'
import pathlib, subprocess, sys, time
time.sleep(2)
p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
pathlib.Path('closed-child-pid.pending').write_text(str(p.pid))
pathlib.Path('closed-child-pid.pending').replace('closed-child-pid')
'@
    Yes 'an exited harness cannot leave descendants even after closing their output pipes' ((RunReady -Ready 'closed-child-pid' -Executable $basePython.Trim() -ExitedParent) -ne 0 -and $activeSeconds -lt 15 -and $output -match 'descendants outlived')
    Yes 'closed-output orphan is gone before fixture cleanup' $childGone
    Fixture 'test-a.py' "import pathlib; pathlib.Path('unowned-test-ran').write_text('bad')"
    $bootstrap = Join-Path (Split-Path $runner) 'bot-harness-bootstrap.py'
    $null = & $Python $bootstrap ('Local\Missing-' + [Guid]::NewGuid().ToString('N')) (Join-Path $tests 'test-a.py') 2>&1
    Yes 'job ownership failure refuses before harness code executes' ($LASTEXITCODE -ne 0 -and -not (Test-Path (Join-Path $scratch 'unowned-test-ran')))
    foreach ($f in Get-ChildItem -LiteralPath $tests -Filter 'test-*.py' -File) { Remove-Item -LiteralPath $f.FullName }
    Yes 'an empty suite refuses to pass' ((Run) -ne 0 -and $output -match 'no bot harnesses')
} finally {
    $resolved = [IO.Path]::GetFullPath($scratch)
    if ([IO.Path]::GetDirectoryName($resolved) -ne $scratchParent.TrimEnd('\', '/') -or [IO.Path]::GetFileName($resolved) -notlike 'bot-runner-5958-*') { throw 'unexpected fixture cleanup path' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
