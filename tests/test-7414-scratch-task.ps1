<#
  test-7414-scratch-task.ps1

      pwsh -NoProfile -File .\tests\test-7414-scratch-task.ps1

  RUNS ALONE: it makes and removes 80 scheduled tasks side by side, which
  is what makes the ScheduledTasks cmdlets fail in a harness beside it.

  #7414. A harness's scratch scheduled task was still there at its last
  check, now and then, in test-site-account, test-service-task-priority and
  test-4973-docs-grant-order. The cause: Unregister-ScheduledTask and
  Get-ScheduledTask find a task by walking every task the Task Scheduler has,
  and that walk fails with "The system cannot find the file specified" when
  another harness beside it on the gate share deletes its own task during
  the walk. So harnesses take their scratch tasks off, and ask whether they
  are there, through tests\ScratchTask.ps1, which deletes and looks up a task
  by its name through the Task Scheduler's own interface and walks nothing.

  HOW.
    1. Read, not run, wherever PowerShell runs: no harness takes a task off
       with Unregister-ScheduledTask (a harness that makes its own stand-in
       by that name is not calling the cmdlet), and every harness that asks
       ScratchTask.ps1 dot-sources it.
    2. On Windows: a task that is not there is already gone and is not
       there; a task that is there is there, and gone once it is removed.
    3. On Windows, the churn that failed the gate: 8 workers side by side
       each register 10 scratch tasks and take each off with
       Remove-ScratchTask, while a ninth asks Test-ScratchTask 100 times for
       a task that stays. Every task must be gone, from the Task Scheduler
       and from its folder on disk, and every lookup must find the one that
       stays.

  Changes nothing on the box but its own scratch tasks, named
  'Thornswood 7414 harness <guid> ...', which it removes.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

# ---- 1. every harness -------------------------------------------------------
. (Join-Path (Join-Path (Join-Path $Repo 'scripts') 'dev') 'Harness-Files.ps1')
$files = @(@($Here) + @(Get-ProductTestFolders $Repo | ForEach-Object { $_.Path }) | ForEach-Object {
    Get-ChildItem -LiteralPath $_ -File -Filter '*.ps1' } | Where-Object { $_.Name -ne 'ScratchTask.ps1' })
Yes ('there are harnesses to read (' + $files.Count + ')') ($files.Count -gt 300)
$cmdlet = New-Object System.Collections.Generic.List[string]
$unloaded = New-Object System.Collections.Generic.List[string]
$walks = New-Object System.Collections.Generic.List[string]
foreach ($f in $files) {
    $tokens = $null; $errs = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$tokens, [ref]$errs)
    $own = @{}
    foreach ($d in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true)) { $own[$d.Name] = $true }
    $calls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.GetCommandName() } | Where-Object { $_ })
    foreach ($c in $calls) {
        if ($c -eq 'Unregister-ScheduledTask' -and -not $own.ContainsKey($c)) { $cmdlet.Add($f.Name); break }
    }
    $asks = @($calls | Where-Object { $_ -match '^(Remove|Test)-ScratchTask$' }).Count -gt 0
    $loads = @($tokens | Where-Object { "$($_.Kind)" -eq 'StringLiteral' -and $_.Value -eq 'ScratchTask.ps1' }).Count -gt 0
    if ($asks -and -not $loads) { $unloaded.Add($f.Name) }
    # A harness with a scratch task reads it by name through ScratchTask.ps1
    # too: on 14 Dec test-runner-priority read its own task's priority with
    # Get-ScheduledTask and stopped on "The system cannot find the file
    # specified" beside test-swap-task-priority's 80 tasks (#7849).
    if ($loads) {
        foreach ($c in $calls) {
            if ($c -match '^(Get|Stop)-ScheduledTask$' -and -not $own.ContainsKey($c)) { $walks.Add($f.Name + ' ' + $c); break }
        }
    }
}
Yes ('no harness takes a task off with Unregister-ScheduledTask, which walks every task (' + ($cmdlet -join ', ') + ')') ($cmdlet.Count -eq 0)
Yes ('every harness that asks ScratchTask.ps1 dot-sources it (' + ($unloaded -join ', ') + ')') ($unloaded.Count -eq 0)
Yes ('no harness that loads ScratchTask.ps1 asks Get-ScheduledTask or Stop-ScheduledTask, which walk every task (' + ($walks -join ', ') + ')') ($walks.Count -eq 0)

. (Join-Path $PSScriptRoot 'Windows.ps1')
if (-not $OnWindows) {
    Write-Host 'SKIP  2 and 3: they register scheduled tasks, which only Windows has'
    Done
}
. (Join-Path $PSScriptRoot 'ScratchTask.ps1')

# ---- 2. one task ------------------------------------------------------------
$prefix = 'Thornswood 7414 harness ' + [guid]::NewGuid().ToString('N')
$cmd = Get-WindowsPath 'System32\cmd.exe'
function New-Scratch([string]$name) {
    $a = New-ScheduledTaskAction -Execute $cmd -Argument '/c exit 0'
    $p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
    Register-ScheduledTask -TaskName $name -Action $a -Principal $p -ErrorAction Stop | Out-Null
}
$one = $prefix + ' one'
$missing = $prefix + ' never made'
$skip = ''
try {
    Yes 'a task that was never made is not there' (-not (Test-ScratchTask $missing))
    $said = @(Remove-ScratchTask $missing 6>&1 | ForEach-Object { "$_" })
    Yes ('and removing it says nothing: it is already gone (' + ($said -join ' | ') + ')') ($said.Count -eq 0)
    try { New-Scratch $one } catch { $skip = 'this account may not register a task here: ' + $_.Exception.Message.Trim() }
    if (-not $skip) {
        Yes 'a task that was made is there' (Test-ScratchTask $one)
        $said = @(Remove-ScratchTask $one 6>&1 | ForEach-Object { "$_" })
        Yes ('it is removed without a word (' + ($said -join ' | ') + ')') ($said.Count -eq 0)
        Yes 'and is not there after' (-not (Test-ScratchTask $one))
    }
} finally { Remove-ScratchTask $one }
if ($skip) {
    Write-Host ('SKIP  2 and 3: ' + $skip)
    Done
}

# ---- 3. the churn -----------------------------------------------------------
$helper = Join-Path $PSScriptRoot 'ScratchTask.ps1'
$worker = {
    param([string]$helper, [string]$prefix, [string]$cmd, [int]$w, [int]$rounds)
    . $helper
    $a = New-ScheduledTaskAction -Execute $cmd -Argument '/c exit 0'
    $p = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
    for ($r = 0; $r -lt $rounds; $r++) {
        $name = '{0} w{1} r{2}' -f $prefix, $w, $r
        try { Register-ScheduledTask -TaskName $name -Action $a -Principal $p -ErrorAction Stop | Out-Null }
        catch { 'NOT MADE ' + $name + ': ' + $_.Exception.Message.Trim(); continue }
        Remove-ScratchTask $name 6>&1 | ForEach-Object { "$_" }
        'MADE ' + $name
    }
}
$looker = {
    param([string]$helper, [string]$name, [int]$times)
    . $helper
    $miss = 0; $said = @{}
    for ($i = 0; $i -lt $times; $i++) {
        try { if (-not (Test-ScratchTask $name)) { $miss++; $said['not there'] = 1 + [int]$said['not there'] } }
        catch { $miss++; $m = $_.Exception.Message; $said[$m] = 1 + [int]$said[$m] }
    }
    'LOOK ' + $miss + ' ' + (@($said.Keys | ForEach-Object { $_ + ' x' + $said[$_] }) -join ' | ')
}
$steady = $prefix + ' steady'
$made = @()
$lines = @()
$look = ''
try {
    New-Scratch $steady
    $jobs = @(for ($w = 0; $w -lt 8; $w++) { Start-ThreadJob -ScriptBlock $worker -ArgumentList $helper, $prefix, $cmd, $w, 10 -ThrottleLimit 9 })
    $lookJob = Start-ThreadJob -ScriptBlock $looker -ArgumentList $helper, $steady, 100 -ThrottleLimit 9
    $lines = @($jobs | Wait-Job | Receive-Job | ForEach-Object { "$_" })
    $look = [string]($lookJob | Wait-Job | Receive-Job)
    $jobs + $lookJob | Remove-Job -Force
    $made = @($lines | Where-Object { $_ -like 'MADE *' } | ForEach-Object { $_.Substring(5) })
} finally {
    Remove-ScratchTask (@($steady) + $made)
}
$notMade = @($lines | Where-Object { $_ -like 'NOT MADE *' })
$couldNot = @($lines | Where-Object { $_ -like 'COULD NOT *' })
foreach ($l in @($notMade + $couldNot | Select-Object -First 4)) { Write-Host ('      said: ' + $l) }
Yes ('8 workers side by side made all 80 scratch tasks (' + $made.Count + ')') ($made.Count -eq 80 -and $notMade.Count -eq 0)
Yes ('Remove-ScratchTask took every one off without an error (' + $couldNot.Count + ' errors)') ($couldNot.Count -eq 0)
$left = @($made | Where-Object { Test-ScratchTask $_ })
Yes ('none of them is left in the Task Scheduler (' + $left.Count + ')') ($left.Count -eq 0)
$onDisk = @(Get-ChildItem -LiteralPath (Get-WindowsPath 'System32\Tasks') -File -Filter ($prefix + '*') -ErrorAction SilentlyContinue)
Yes ('or in its folder on disk (' + $onDisk.Count + ')') ($onDisk.Count -eq 0)
Yes ('Test-ScratchTask found the task that stays every one of 100 times, while they came and went (' + $look + ')') ($look -match '^LOOK 0 ')
Yes 'and the scratch tasks are all gone again' (-not (Test-ScratchTask $steady) -and -not (Test-ScratchTask $one))
Done
