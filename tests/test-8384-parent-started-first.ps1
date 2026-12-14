<#
  test-8384-parent-started-first.ps1

      pwsh -NoProfile -File .\tests\test-8384-parent-started-first.ps1

  Issue #8384. Windows keeps a process's parent id after that parent exits,
  and gives the id to new processes. So "every process whose parent id is
  N" is also whatever an earlier holder of N started. On 7 Dec 2026 a Windows
  gate run of test-deploy-bot-swaps.ps1 stopped the bot's stand-in service,
  whose program had been given the id that csrss and wininit still name as
  their parent (it exited at boot), took both for the bot's own, tried to end
  them, was refused, and rolled the swap back. On the box, under an account
  that may end them, that stop would have ended csrss.

  A process is another's child only when it started after that one. This
  holds:
    1. every line in scripts that matches processes by ParentProcessId asks
       which started first (CreationDate) in the same few lines, and the scan
       finds the line #8384 found, and so does every harness under
       scripts\tests that asks Windows for a process's children (#9140);
    2. Stop-ThornswoodBotService (scripts\vps\Bot-Service.ps1), lifted out and
       run against stand-in process lists, stops the service's program and
       the python it started, and not a process that names the program's id
       as its parent but started before it;
    3. ServerProcesses (scripts\deploy\Install-ThornswoodServer.ps1) and the
       same rule in scripts\vps\Read-ServerHolders.ps1 take a node the
       server's shell started and not one that names the shell's id but
       started before it.

  Read only. Runs no process, service or task.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host ('PASS  ' + $what) }
    else { $script:fail++; Write-Host ('FAIL  ' + $what) -ForegroundColor Red }
}

# ------------------------------------------------------------- 1. the scan
# Lines that name a ParentProcessId only to print it, each with why.
$printOnly = @{
    'scripts/vps/Read-ServerHolders.ps1' = 'its report line says each holder''s parent id as Windows gives it'
}
function Find-Unasked([string]$path, [string[]]$lines) {
    $hits = @()
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $l = $lines[$i]
        if ($l -cnotmatch 'ParentProcessId' -or $l -match '^\s*#') { continue }
        if ($printOnly.ContainsKey($path) -and $l -match '^\s*Say \(') { continue }
        $win = ($lines[[Math]::Max(0, $i - 1)..[Math]::Min($lines.Count - 1, $i + 3)]) -join "`n"
        if ($win -notmatch 'CreationDate') { $hits += ($path + ':' + ($i + 1) + ': ' + $l.Trim()) }
    }
    return , $hits
}
$scripts = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts') -Recurse -File -Include *.ps1, *.psm1 |
             Where-Object { $_.FullName -notmatch '[\\/]tests[\\/]' })
$hits = @()
$seen = 0
foreach ($f in $scripts) {
    $rel = $f.FullName.Substring($Repo.Length + 1).Replace('\', '/')
    $lines = [IO.File]::ReadAllLines($f.FullName)
    if (@($lines | Where-Object { $_ -cmatch 'ParentProcessId' }).Count) { $seen++ }
    $hits += (Find-Unasked $rel $lines)
}
Write-Host 'the scripts that match processes by parent id:'
Yes ('the scan reads the scripts that do (' + $seen + ')') ($seen -ge 10)
Yes ('each asks which started first' + $(if ($hits.Count) { ': ' + ($hits -join '; ') } else { '' })) ($hits.Count -eq 0)
# The harnesses under scripts\tests that find a process's children by asking
# Windows for "ParentProcessId = N" go by the same rule (#9140): a node left
# by another harness can name the id of the log writer they look for.
$kidHits = @()
$kidSeen = 0
foreach ($f in @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts') -Recurse -File -Include *.ps1, *.psm1 |
                 Where-Object { $_.FullName -match '[\\/]tests[\\/]' })) {
    $rel = $f.FullName.Substring($Repo.Length + 1).Replace('\', '/')
    $lines = [IO.File]::ReadAllLines($f.FullName)
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -notmatch '-Filter\b.*ParentProcessId\s*=') { continue }
        $kidSeen++
        $win = ($lines[$i..[Math]::Min($lines.Count - 1, $i + 3)]) -join "`n"
        if ($win -notmatch 'CreationDate') { $kidHits += ($rel + ':' + ($i + 1) + ': ' + $lines[$i].Trim()) }
    }
}
Yes ('the harnesses that ask Windows for a process''s children (' + $kidSeen + ') each ask which started first' +
     $(if ($kidHits.Count) { ': ' + ($kidHits -join '; ') } else { '' })) ($kidSeen -ge 2 -and $kidHits.Count -eq 0)
$old = @(
    'function Stop-ThornswoodBotService([string]$Name) {',
    '  if ($w -and $w.ProcessId) {',
    '    $ids += [int]$w.ProcessId',
    '    $ids += @(Get-CimInstance Win32_Process -Filter ("ParentProcessId=" + [int]$w.ProcessId) -EA SilentlyContinue | ForEach-Object { [int]$_.ProcessId })',
    '  }',
    '}')
Yes 'and it finds the line that took csrss and wininit for the bot''s (#8384)' ((Find-Unasked 'planted.ps1' $old).Count -eq 1)

# ------------------------------------------------ stand-in process lists
$T = [datetime]'2026-12-07T09:51:00Z'
function P([int]$id, [int]$parent, [string]$name, [datetime]$at, [string]$line = '') {
    [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; Name = $name; CreationDate = $at; CommandLine = $line }
}
function Get-Fn([string]$file, [string]$name) {
    $tokens = $null; $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $Repo $file), [ref]$tokens, [ref]$errors)
    $fn = $ast.Find({ param($a) $a -is [Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $name }, $true)
    if (-not $fn) { return $null }
    return $fn.Extent.Text
}

# --------------------------------------------- 2. the bot service's stop
Write-Host ''
Write-Host 'Stop-ThornswoodBotService:'
$text = Get-Fn 'scripts/vps/Bot-Service.ps1' 'Stop-ThornswoodBotService'
Yes 'it is there to lift out' ($null -ne $text)
if ($text) {
    # The program has id 748's old parent: csrss (748) and wininit (872)
    # started at boot under an smss that has since exited, and the id it had
    # is the service program's now. The python is the one the program started.
    $script:procs = @(
        (P 700 7 'ThornswoodBotHost.exe' $T),
        (P 748 700 'csrss.exe' $T.AddHours(-5)),
        (P 872 700 'wininit.exe' $T.AddHours(-5)),
        (P 8688 700 'python.exe' $T.AddSeconds(1)))
    $script:asked = @()
    $script:stopped = $false
    function Get-CimInstance($ClassName, $Filter) {
        if ($ClassName -eq 'Win32_Service') { return [pscustomobject]@{ Name = 'ThornswoodTestBot'; ProcessId = 700 } }
        if ($Filter -match '^ParentProcessId=(\d+)$') { $n = [int]$Matches[1]; return @($script:procs | Where-Object { $_.ParentProcessId -eq $n }) }
        if ($Filter -match '^ProcessId=(\d+)$') { $n = [int]$Matches[1]; return @($script:procs | Where-Object { $_.ProcessId -eq $n }) | Select-Object -First 1 }
        throw ('a look this stand-in does not answer: ' + $ClassName + ' ' + $Filter)
    }
    function Get-ThornswoodProcessHeld([int[]]$Ids) { $script:asked = @($Ids) }
    function Stop-Service { $script:stopped = $true }
    function Stop-ThornswoodProcessHeld($Held) { }
    $ThornswoodNotHeld = @()
    . ([scriptblock]::Create($text))
    $null = Stop-ThornswoodBotService 'ThornswoodTestBot'
    $ids = @($script:asked | Sort-Object)
    Yes ('it stops the service program and the python it started (' + ($ids -join ', ') + ')') (
        $script:stopped -and ($ids -join ',') -eq '700,8688')
    Yes '  and neither csrss nor wininit, which name its id but started before it' (
        $ids -notcontains 748 -and $ids -notcontains 872)
    # A service whose program has gone between the two looks stops nothing
    # by a parent id it cannot date.
    $script:procs = @((P 748 700 'csrss.exe' $T.AddHours(-5)))
    $null = Stop-ThornswoodBotService 'ThornswoodTestBot'
    Yes '  and with the program gone before it could be read, nothing by its parent id' (
        (@($script:asked) -join ',') -eq '700')
    Remove-Item function:Get-CimInstance, function:Get-ThornswoodProcessHeld, function:Stop-Service, function:Stop-ThornswoodProcessHeld
}

# ------------------------------------------------ 3. the server's processes
Write-Host ''
Write-Host 'ServerProcesses:'
$text = Get-Fn 'scripts/deploy/Install-ThornswoodServer.ps1' 'ServerProcesses'
Yes 'it is there to lift out' ($null -ne $text)
$root = 'C:\Thornswood-Server'
$server = @(
    (P 3100 900 'cmd.exe' $T ('cmd /c node dist_back\skymp5-server.js >> "' + $root + '\server.log"')),
    (P 3200 3100 'node.exe' $T.AddSeconds(1) 'node dist_back\skymp5-server.js'),
    (P 3300 3100 'node.exe' $T.AddDays(-2) 'node voice-server.js'))
if ($text) {
    $script:procs = $server
    function Get-CimInstance { return $script:procs }
    . ([scriptblock]::Create($text))
    $ids = @(ServerProcesses $root | ForEach-Object { [int]$_.ProcessId } | Sort-Object)
    Yes ('it takes the server''s shell and the node it started (' + ($ids -join ', ') + ')') (($ids -join ',') -eq '3100,3200')
    Yes '  and not a node that names the shell''s id but started two days before it' ($ids -notcontains 3300)
    Remove-Item function:Get-CimInstance
}

Write-Host ''
Write-Host 'Read-ServerHolders.ps1, the same rule:'
$holders = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/vps/Read-ServerHolders.ps1'))
$a = $holders.IndexOf('$mark = $Root + ''\''')
$b = $holders.IndexOf('$stops = @($stops | Sort-Object -Unique)')
Yes 'its stop list is there to lift out' ($a -ge 0 -and $b -gt $a)
if ($a -ge 0 -and $b -gt $a) {
    $Root = $root
    $all = $server
    $byId = @{}
    foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }
    . ([scriptblock]::Create($holders.Substring($a, $b - $a)))
    $got = @($stops | Sort-Object -Unique)
    Yes ('it names the shell and the node it started (' + ($got -join ', ') + '), as the installer stops them') (($got -join ',') -eq '3100,3200')
}

Write-Host ''
Write-Host ('{0} passed, {1} failed' -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
