<#
  test-7922-stop-own-processes.ps1

      pwsh -NoProfile -File tests\test-7922-stop-own-processes.ps1

  #7922. On 7 Dec 2026 test-6242-gate-turns.ps1 failed on the Windows gate of
  a pull request that changed only a front plugin (run 47722752450, Gate
  harnesses 3 of 4). Its caller c, a Gate.ps1 waiting its turn, printed
  nothing after "waits its turn" and never said @END, and the broker found
  its pipe closed when c's turn came ("GONE a caller went away while it
  waited its turn"), though the harness stops only d. Gate.ps1 says how it
  ended unless its process is ended from outside. Beside it on that share
  ran test-bot-service.ps1, which at its end stopped every number written
  in its stand-in bots' pid files, most of them bots that had ended long
  before (#8140); Windows gives a freed number to the next process that
  starts, and test-6242 starts the most processes on the gate (702 that
  run). The same pattern ended voice/tests/test-urls.js (#8130) and
  test-check-manifest-remote.ps1 (#8140).

  So no harness stops a process by a number alone. A harness stops what it
  started through the Process object it holds (its handle keeps the number
  its own), or by tests\OwnProcesses.ps1's mark (Stop-MarkedProcess,
  Stop-RunJob), and gives Stop-Process and taskkill /PID only the Id of a
  Process object it holds: never a number read from a file, from CIM's
  ProcessId, or written down earlier.

  HOW.
    1. Its rule, run on lines that break it and lines that keep it.
    2. Every PowerShell harness in tests\ and in a product's tests folder,
       read with PowerShell's parser: each Stop-Process -Id and each
       taskkill /PID names the Id of a variable, nothing else.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# The Id of a Process object the harness holds: $p.Id, $_.Id, $script:x.Id,
# $srv.Engine.Id.
function Test-HeldId($arg) {
    if ($arg -is [System.Management.Automation.Language.ParenExpressionAst]) { return $false }
    if (-not ($arg -is [System.Management.Automation.Language.MemberExpressionAst] -and
        $arg.Member -is [System.Management.Automation.Language.StringConstantExpressionAst] -and
        $arg.Member.Value -ceq 'Id')) { return $false }
    # $p.Id or $srv.Engine.Id: names and members down to a variable, no call.
    $e = $arg.Expression
    while ($e -is [System.Management.Automation.Language.MemberExpressionAst] -and $e -isnot [System.Management.Automation.Language.InvokeMemberExpressionAst] -and
        $e.Member -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $e = $e.Expression }
    return ($e -is [System.Management.Automation.Language.VariableExpressionAst])
}

# Each stop in a script's text that is by a number alone: "<line>: <text>".
function Find-NumberStops([string]$text) {
    $errs = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errs)
    $bad = New-Object System.Collections.Generic.List[string]
    foreach ($c in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true)) {
        $els = @($c.CommandElements)
        if (-not $els.Count) { continue }
        $head = $els[0]
        $name = if ($head -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $head.Value } else { $head.Extent.Text }
        $leaf = ($name -split '\\')[-1]
        if ($leaf -ieq 'Stop-Process') {
            # The number it is given: -Id's word, or the first word that no
            # parameter name comes before (Stop-Process 12 is -Id 12).
            $arg = $null
            for ($i = 1; $i -lt $els.Count -and $null -eq $arg; $i++) {
                $e = $els[$i]
                if ($e -is [System.Management.Automation.Language.CommandParameterAst]) {
                    $n = $e.ParameterName
                    if ($n -ieq 'Id') { $arg = $(if ($e.Argument) { $e.Argument } elseif ($i + 1 -lt $els.Count) { $els[$i + 1] } else { $null }) }
                    elseif (-not $e.Argument -and $n -notmatch '^(?i)(Force|PassThru|WhatIf|Confirm)$') { $i++ }
                } else { $arg = $e }
            }
            if ($null -ne $arg -and -not (Test-HeldId $arg)) { $bad.Add(('{0}: {1}' -f $c.Extent.StartLineNumber, $c.Extent.Text)) }
        } elseif ($name -match 'taskkill') {
            for ($i = 1; $i -lt $els.Count - 1; $i++) {
                if ($els[$i].Extent.Text -match "^['""]?/PID['""]?$" -and -not (Test-HeldId $els[$i + 1])) { $bad.Add(('{0}: {1}' -f $c.Extent.StartLineNumber, $c.Extent.Text)) }
            }
        }
    }
    return $bad.ToArray()
}

# ---- 1. the rule --------------------------------------------------------------
$broken = @(
    'Stop-Process -Id ([int]$server.ProcessId) -Force -ErrorAction SilentlyContinue',
    'Stop-Process -Id $p.ProcessId -Force -EA SilentlyContinue',
    'Microsoft.PowerShell.Management\Stop-Process -Id ([int](Get-Content -LiteralPath $pf -Raw).Trim()) -Force -EA SilentlyContinue',
    'Stop-Process -Id $dPid -Force',
    'Stop-Process -Force -Id $left',
    'Stop-Process $id -Force',
    'Stop-Process -Id $oldPid, $otherPid -Force -EA SilentlyContinue',
    "& (Get-WindowsPath 'System32\taskkill.exe') /T /F /PID `$id 2>&1 | Out-Null"
)
foreach ($l in $broken) { Yes ('a stop by a number alone is found: ' + $l) (@(Find-NumberStops $l).Count -eq 1) }
$kept = @(
    'Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue',
    'Stop-Process -Id $srv.Engine.Id -Force -EA SilentlyContinue',
    'foreach ($q in $l) { Stop-Process -Id $q.Id -Force -ErrorAction SilentlyContinue }',
    'Get-Process -Name node | Where-Object { $_.Path -like $w } | Stop-Process -Force',
    'Stop-MarkedProcess (Get-ProcessMark $q)',
    "& (Get-WindowsPath 'System32\taskkill.exe') /T /F /PID `$broker.Id 2>&1 | Out-Null",
    'function Stop-Process { param([int]$Id, [switch]$Force) $script:calls += $Id }',
    '$x = ''Stop-Process -Id $id'''
)
foreach ($l in $kept) { Yes ('a stop through a held Process, a mark or a stand-in is let be: ' + $l) (@(Find-NumberStops $l).Count -eq 0) }

# ---- 2. every PowerShell harness ---------------------------------------------
# The folders left out are looked for only below the checkout (#9794): a
# checkout that is itself a worktree in the repository's worktrees folder has
# "worktrees" in every full path, and matching the full path found nothing.
function Get-ProcessRuleFiles([string]$root) {
    # Only tests/ and <product>/tests/ contain files in the audit's scope.
    foreach ($folder in Get-ChildItem -LiteralPath $root -Directory -ErrorAction Stop) {
        if ($folder.Name -in @('worktrees', 'node_modules', 'temp') -or
            ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
        if ($folder.Name -eq 'tests') {
            Get-ChildItem -LiteralPath $folder.FullName -File -Filter 'test-*.ps1' -ErrorAction Stop
        }
        foreach ($sub in Get-ChildItem -LiteralPath $folder.FullName -Directory -Filter 'tests' -ErrorAction Stop) {
            if (-not ($sub.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                Get-ChildItem -LiteralPath $sub.FullName -File -Filter 'test-*.ps1' -ErrorAction Stop
            }
        }
    }
}

# Observe directory opens, not just the list the audit returns.
& {
    $root = Join-Path ([IO.Path]::GetTempPath()) ('audit-11177-' + [Guid]::NewGuid().ToString('N'))
    try {
        foreach ($rel in 'tests/test-root.ps1', 'game/tests/test-kept.ps1', 'game/tests/deep/test-omit.ps1', 'temp/tests/test-scratch.ps1') {
            $file = Join-Path $root $rel
            $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file)
            [IO.File]::WriteAllText($file, '')
        }
        $scratch = Join-Path $root 'temp'
        $opened = [Collections.Generic.List[string]]::new()
        function Get-ChildItem {
            param($LiteralPath, $Filter, [switch]$File, [switch]$Directory, [switch]$Recurse, $ErrorAction)
            $opened.Add($LiteralPath)
            if ($Recurse) { $opened.Add($scratch) }
            Microsoft.PowerShell.Management\Get-ChildItem @PSBoundParameters
        }
        $paths = @(Get-ProcessRuleFiles $root | ForEach-Object { $_.FullName.Substring($root.Length + 1).Replace('\', '/') } | Sort-Object)
        Yes 'the process audit does not enumerate scratch' (-not $opened.Contains($scratch))
        Yes 'the process audit keeps only root and product tests' (($paths -join '|') -ceq 'game/tests/test-kept.ps1|tests/test-root.ps1')
        $missing = Join-Path $root 'not-there'
        $reported = $false
        try { $null = Get-ProcessRuleFiles $missing } catch { $reported = $_.CategoryInfo.TargetName -eq $missing }
        Yes 'a process audit enumeration error names the failed path' $reported
    } finally { Remove-Item -LiteralPath $root -Recurse -Force }
}

$harnesses = @(Get-ProcessRuleFiles $Repo)
Yes ('the harnesses are found (' + $harnesses.Count + ')') ($harnesses.Count -gt 100)
foreach ($h in $harnesses) {
    $rel = $h.FullName.Substring($Repo.Length + 1).Replace('\', '/')
    $found = @(Find-NumberStops ([IO.File]::ReadAllText($h.FullName)))
    if ($found.Count) { Yes ($rel + ' stops a process by a number alone: ' + ($found -join ' | ')) $false }
}
Yes 'no harness stops a process by a number alone' ($script:fail -eq 0)

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
