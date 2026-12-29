<#
  test-4868-broker-time-limit.ps1

      pwsh -NoProfile -File .\tests\test-4868-broker-time-limit.ps1

  #4868. GateBroker.ps1 says a verb that runs past its timeoutMinutes is
  ended. Invoke-Child only read the clock when a line had not come within a
  second; each line that did come went straight back to the read. So a verb
  that printed at least once a second was never ended, and held the gate's
  one pipe for as long as it ran.

  This takes the real Invoke-Child out of GateBroker.ps1 with PowerShell's
  parser and runs it here on small PowerShell children, with a limit of a few
  seconds. Send, which in the broker writes to the pipe, here
  keeps the lines. Invoke-Short, which in the broker runs taskkill, here
  writes down that it was asked and ends the child, so it works off Windows.

    A  a child takes over three seconds to send its first line, then prints
       every fifth of a second. Only in A, the broker's clock crosses the
       limit as it sends that first line. It must stop before the second.
    B  a child that prints nothing is still ended at its limit;
    C  a child that ends before its limit gives its own exit code and every
       line it printed, and nothing is ended;
    D  a child that runs is never ended to let another go first (#10833: a
       station trial runs to its end once its turn comes): Invoke-Child
       takes no way to give way, and a child runs to its own end.
  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]
. (Join-Path $PSScriptRoot 'OwnProcesses.ps1')
$pwshExe = (Get-Process -Id $PID).Path

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$broker = Join-Path $repo 'scripts\vps\gate\GateBroker.ps1'
$ast = $L::ParseFile($broker, [ref]$null, [ref]$null)
$fn = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-Child' }, $true))
Yes 'GateBroker.ps1 has one Invoke-Child' ($fn.Count -eq 1)
$stop = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Stop-Child' }, $true))
Yes 'GateBroker.ps1 has one Stop-Child' ($stop.Count -eq 1)
$rules = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\gate\GateRules.ps1'))
$ra = $L::ParseInput($rules, [ref]$null, [ref]$null)
$join = @($ra.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Join-ThornswoodGateArgs' }, $true))
Yes 'GateRules.ps1 has Join-ThornswoodGateArgs' ($join.Count -eq 1)
$stepName = @($ra.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ThornswoodGateStepName' }, $true))
Yes 'GateRules.ps1 has Get-ThornswoodGateStepName' ($stepName.Count -eq 1)

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4868-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
try {
    . ([scriptblock]::Create($join[0].Extent.Text))
    . ([scriptblock]::Create($stepName[0].Extent.Text))
    . ([scriptblock]::Create($fn[0].Extent.Text))
    . ([scriptblock]::Create($stop[0].Extent.Text))
    # Not the change lane, so Stop-Child leaves the box's scheduled tasks be.
    $Lane = 'test'
    $Utf8 = New-Object Text.UTF8Encoding($false)
    $script:Sent = New-Object System.Collections.Generic.List[string]
    $script:Ended = New-Object System.Collections.Generic.List[string]
    $script:Logged = New-Object System.Collections.Generic.List[string]
    function Send([string]$m) { $script:Sent.Add($m) }
    function Log([string]$m) { $script:Logged.Add($m) }
    function Invoke-Short([string]$File, [string[]]$Words) {
        $script:Ended.Add($Words[-1])
        # taskkill's /PID, while Invoke-Child still holds the child, so the
        # number is its; stopped through a handle, by its mark (#7922).
        Stop-MarkedProcess (Get-ProcessMark ([int]$Words[-1]))
    }

    function Child([string]$name, [string]$body) {
        $f = Join-Path $T ($name + '.ps1')
        [IO.File]::WriteAllText($f, $body)
        return $f
    }
    function Run([string]$file, [double]$minutes) {
        $script:Sent.Clear(); $script:Ended.Clear(); $script:Logged.Clear()
        $w = [Diagnostics.Stopwatch]::StartNew()
        $code = Invoke-Child $pwshExe @('-NoProfile', '-NonInteractive', '-File', $file) $T $minutes
        $w.Stop()
        return [pscustomobject]@{ Code = $code; Seconds = $w.Elapsed.TotalSeconds; Sent = @($script:Sent); Ended = $script:Ended.Count; Logged = @($script:Logged) }
    }
    $limit = 0.05   # three seconds

    # ---- A ------------------------------------------------------------------
    # #10936. A busy runner can spend the whole limit starting pwsh.
    # Keep its real pipe and process. Only this call sees the test clock.
    # Invoke-Child must read it again between two lines of steady output.
    function Run-Steady {
        function Get-Date {
            $start = [datetime]'2026-01-01'
            if ($script:Sent.Contains('| tick 0')) { return $start.AddSeconds(4) }
            return $start
        }
        $file = Child 'steady' @'
Start-Sleep -Milliseconds 3500
for ($i = 0; $i -lt 100; $i++) {
    'tick ' + $i
    Start-Sleep -Milliseconds 200
}
exit 0
'@
        Run $file $limit
    }
    $a = Run-Steady
    $ticks = @($a.Sent | Where-Object { $_ -like '| tick *' }).Count
    Yes ("A  a child printing every fifth of a second is ended at its limit (exit " + $a.Code + ', after ' + [Math]::Round($a.Seconds, 1) + ' s)') ($a.Code -eq -1)
    Yes '   the first line came after more than three real seconds' ($a.Seconds -gt 3 -and $ticks -gt 0)
    Yes '   it says it ran past its time' (@($a.Sent | Where-Object { $_ -like '| the gate ended it: it ran past its*' }).Count -eq 1)
    Yes '   and its end was asked for' ($a.Ended -eq 1)
    Yes ("   only its first line came through (" + $ticks + ' of 100)') ($ticks -eq 1 -and $a.Sent[0] -eq '| tick 0')
    Yes '   and gate.log has its STEP line, ended past its time, with how long it ran (#8859)' (@($a.Logged).Count -eq 1 -and $a.Logged[0] -match '^STEP pwsh -NoProfile -NonInteractive -File steady\.ps1 ended -1, past its 0\.05 minutes, after \d+ ms$')

    # ---- B ------------------------------------------------------------------
    $b = Run (Child 'quiet' "Start-Sleep -Seconds 20`nexit 0") $limit
    Yes ("B  a child that prints nothing is ended at its limit (exit " + $b.Code + ', after ' + [Math]::Round($b.Seconds, 1) + ' s)') ($b.Code -eq -1 -and $b.Seconds -lt 15 -and $b.Ended -eq 1)

    # ---- C ------------------------------------------------------------------
    $c = Run (Child 'short' "'one'; 'two'; 'three'`nexit 3") 1
    Yes ("C  a child that ends in time gives its own exit code (" + $c.Code + ')') ($c.Code -eq 3 -and $c.Ended -eq 0)
    Yes '   and every line it printed' ((@($c.Sent) -join ',') -eq '| one,| two,| three')
    Yes '   and gate.log has its STEP line with its exit code and how long it ran (#8859)' (@($c.Logged).Count -eq 1 -and $c.Logged[0] -match '^STEP pwsh -NoProfile -NonInteractive -File short\.ps1 ended 3 after \d+ ms$')

    # ---- D ------------------------------------------------------------------
    Yes 'D  Invoke-Child takes no way to give way to another caller' (@((Get-Command Invoke-Child).Parameters.Keys | Where-Object { $_ -in 'File', 'Words', 'Dir', 'Minutes', 'Yield' }) -join ',' -eq 'File,Words,Dir,Minutes')
    $e = Run (Child 'calm' "Start-Sleep -Seconds 7`n'done'`nexit 0") 1
    Yes ("   and a child runs to its own end (exit " + $e.Code + ')') ($e.Code -eq 0 -and $e.Ended -eq 0 -and (@($e.Sent) -join ',') -eq '| done')
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
