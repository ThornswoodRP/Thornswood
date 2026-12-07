<#
  test-8384-child-start.ps1

      pwsh -NoProfile -File .\scripts\tests\test-8384-child-start.ps1

  Issue #8384. The stops of the bot's service, the admin service, the bridge,
  the game servers and the wipe took as a process's child every process
  whose parent id was that process's id. Windows keeps a process's parent id
  after that parent exits and gives the id to new processes, so on 7 Dec 2026
  a Windows gate run took csrss and wininit, whose first parent exited at
  boot, as the bot service's children, could not end them, and rolled the
  swap back. Since #8384 each of them asks StopAndMove.ps1's
  Test-ThornswoodChild, which also asks that the child started no earlier
  than its parent. This proves:

    1. Test-ThornswoodChild counts a process as a child only when its parent
       id names the parent and it started no earlier than the parent did,
       and the server installer's copy of StopAndMove.ps1 carries it.
    2. The bot's, the admin service's, the bridge's, the server's and the
       wipe's stops each ask it, and none matches by parent id alone; the
       wipe sends StopAndMove.ps1's own text of it to the box.
    3. On Windows, with real processes: a process whose parent has exited
       still names the parent's id, is that parent's child, and is not the
       child of a process that started after it with the same id. This
       process's own child is its child.

  The voice stop (Install-Voice.ps1) is not here yet: #8384 says so.

  Read only apart from the one process it starts and ends, and the one that
  starts it.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
. (Join-Path (Join-Path $Repo 'tests') 'Windows.ps1')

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
function P([string[]]$parts) { $p = $Repo; foreach ($x in $parts) { $p = Join-Path $p $x }; return $p }
function Text([string]$path) { return [IO.File]::ReadAllText($path).Replace("`r`n", "`n") }
# A function's whole text out of a script, found by the parser.
function FunctionText([string]$code, [string]$name) {
    $e = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($code, [ref]$null, [ref]$e)
    $f = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true))
    if ($f.Count -ne 1) { return '' }
    return $f[0].Extent.Text
}

# ---- 1. the question ---------------------------------------------------------
$lib = Text (P 'scripts', 'deploy', 'StopAndMove.ps1')
$test = FunctionText $lib 'Test-ThornswoodChild'
Yes 'StopAndMove.ps1 defines Test-ThornswoodChild' ([bool]$test)
Yes '  and the server installer''s copy of StopAndMove.ps1 carries the same function' (
    (FunctionText (Text (P 'scripts', 'deploy', 'Install-ThornswoodServer.ps1')) 'Test-ThornswoodChild') -eq $test)
Invoke-Expression $test

$t0 = [datetime]'2026-12-07T09:00:00'
function Proc([int]$id, [int]$parent, $at) { [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; CreationDate = $at } }
$parent = Proc 500 4 $t0
Yes 'a process started after its parent, naming its id, is its child' (Test-ThornswoodChild (Proc 600 500 $t0.AddSeconds(2)) $parent)
Yes '  and so is one started the same instant' (Test-ThornswoodChild (Proc 600 500 $t0) $parent)
Yes 'one naming its id but started before it is not: that id was given again (csrss, wininit)' (-not (Test-ThornswoodChild (Proc 600 500 $t0.AddDays(-3)) $parent))
Yes 'one naming another id is not' (-not (Test-ThornswoodChild (Proc 600 501 $t0.AddSeconds(2)) $parent))
Yes 'one with no start time is not, nor the child of a parent with none' (
    -not (Test-ThornswoodChild (Proc 600 500 $null) $parent) -and -not (Test-ThornswoodChild (Proc 600 500 $t0) (Proc 500 4 $null)))
Yes 'a process is not its own child, and nothing is the child of nothing' (
    -not (Test-ThornswoodChild (Proc 500 500 $t0) (Proc 500 500 $t0)) -and -not (Test-ThornswoodChild (Proc 600 500 $t0) $null) -and -not (Test-ThornswoodChild $null $parent))

# ---- 2. every stop asks it -----------------------------------------------------
$bare = 'ParentProcessId\s+-eq|-contains\s+\[int\]`?\$p\.ParentProcessId'
$bot = FunctionText (Text (P 'scripts', 'vps', 'Bot-Service.ps1')) 'Stop-ThornswoodBotService'
Yes 'the bot service''s stop takes its python by parent id and start time' (
    $bot -match 'Test-ThornswoodChild \$_ \$svc' -and $bot -match 'Win32_Process -Filter \("ProcessId=" \+ \[int\]\$w\.ProcessId\)' -and $bot -notmatch $bare)
foreach ($c in @(@{ Name = 'the admin service'; File = 'Install-AdminService.ps1' }, @{ Name = 'the bridge'; File = 'Install-Bridge.ps1' })) {
    $s = Text (P 'scripts', 'deploy', $c.File)
    $stop = [regex]::Match($s, '(?s)function StopIt \{.*?\n\}').Value
    Yes ($c.Name + '''s StopIt takes a node''s child by parent id and start time') ($stop -match 'Test-ThornswoodChild `\$_ `\$p' -and $stop -notmatch $bare)
    Yes ('  and sends StopAndMove.ps1, which defines it, in front of StopIt') ($s.Contains("`$stopIt = [IO.File]::ReadAllText((Join-Path `$Here 'StopAndMove.ps1')) + "))
}
$server = FunctionText (Text (P 'scripts', 'deploy', 'Install-ThornswoodServer.ps1')) 'ServerProcesses'
Yes 'the server''s stop takes the writer''s node by parent id and start time' ($server -match 'Test-ThornswoodChild \$p \$_' -and $server -notmatch $bare)
$wipe = Text (P 'scripts', 'ops', 'Wipe-Saves.ps1')
$holders = [regex]::Match($wipe, '(?s)function Holders \{.*?\n\}').Value
Yes 'the wipe''s stop takes a server''s node by parent id and start time' ($holders -match 'Test-ThornswoodChild `\$p `\$_' -and $holders -notmatch $bare)
Yes '  and sends Test-ThornswoodChild in front of it' ($wipe -match "(?s)\`$\(Get-ChildTestScript\)\n.*function Holders \{")
$sendText = FunctionText $wipe 'Get-ChildTestScript'
$sent = & {
    $Here = P 'scripts', 'ops'
    function Die($m) { throw $m }
    Invoke-Expression $sendText
    Get-ChildTestScript
}
Yes '  which is StopAndMove.ps1''s own text of it, read from that file' (([string]$sent).Replace("`r`n", "`n") -eq $test)

# ---- 3. real processes ---------------------------------------------------------
if (-not $OnWindows) {
    Write-Host 'SKIP  the run with real processes: it reads Win32_Process, which only Windows has'
    Done
}
$ps = Get-BoxPowerShell
$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-8384-' + [guid]::NewGuid().ToString('n'))
$null = New-Item -ItemType Directory -Path $work
$idFile = Join-Path $work 'child.txt'
$orphan = $null
$own = $null
try {
    # A starts B and exits; B goes on with A's id as its parent id.
    $code = "`$b = Start-Process -FilePath '$ps' -ArgumentList '-NoProfile','-Command','Start-Sleep -Seconds 120' -WindowStyle Hidden -PassThru; Set-Content -LiteralPath '$idFile' -Value `$b.Id"
    $a = Start-Process -FilePath $ps -ArgumentList '-NoProfile', '-Command', $code -WindowStyle Hidden -PassThru
    $aStart = $a.StartTime
    $aId = $a.Id
    Yes 'the parent exited after starting its child' ($a.WaitForExit(60000))
    $orphan = [int](Get-Content -LiteralPath $idFile)
    $b = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $orphan)
    Yes ('its child is still running and still names the exited parent''s id ' + $aId) ($b -and [int]$b.ParentProcessId -eq $aId)
    Yes '  and is the child of that parent, by its start time' (Test-ThornswoodChild $b ([pscustomobject]@{ ProcessId = $aId; CreationDate = $aStart }))
    Yes '  and not the child of a process given that id after it started' (-not (Test-ThornswoodChild $b ([pscustomobject]@{ ProcessId = $aId; CreationDate = (Get-Date) })))
    $o = Start-Process -FilePath $ps -ArgumentList '-NoProfile', '-Command', 'Start-Sleep -Seconds 120' -WindowStyle Hidden -PassThru
    $own = $o.Id
    $me = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $PID)
    $kid = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $own)
    Yes 'a process this one started is this one''s child, both read from Win32_Process' (Test-ThornswoodChild $kid $me)
    Yes '  and this one is not its own child''s child' (-not (Test-ThornswoodChild $me $kid))
}
catch {
    Yes ('the run finished without an error: ' + $_.Exception.Message + ' at ' + $_.InvocationInfo.PositionMessage) $false
}
finally {
    foreach ($id in @($orphan, $own)) {
        if (-not $id) { continue }
        $p = Get-Process -Id $id -EA SilentlyContinue
        if ($p) { Stop-Process -Id $id -Force -EA SilentlyContinue; $null = $p.WaitForExit(30000) }
    }
    Remove-Item -LiteralPath $work -Recurse -Force -EA SilentlyContinue
}
Done
