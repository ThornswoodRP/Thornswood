<#
  test-6219-log-rules.ps1

      pwsh -NoProfile -File .\tests\test-6219-log-rules.ps1

  WHY THIS EXISTS. Issue #6219. The live server's log roller has failed every
  hour since 26 Oct 2026 to delete server.log.3 (EPERM), and nothing on the
  box read a file's rules, so why was not known. scripts\vps\Read-LogRules.ps1
  reads them, through the gate.

  What it checks:
    1. the gate takes the verb as one that only reads, with -Server live or
       dev alone, and refuses the harness's own -Root and -Sid;
    2. on Windows, the reader run on a folder made here like a server's: a
       task SID with read and run on the folder and the right to make files
       in it, server.log with Modify for that SID, and server.log.3 with no
       rule for it and read-only. It lists the logs and nothing else, puts
       the two in groups of their own, says the task may delete server.log
       and may not delete server.log.3, says server.log.3 is read-only,
       marks the rules that reach the task, says the folder does not let it
       delete what is in it, and stops when the folder is not there.

  Nothing connects anywhere. Everything it writes is in its own temp folder,
  which it removes.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

# ---- 1. the verb ----------------------------------------------------------------------
. (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
$verbs = Read-ThornswoodGateVerbs (Join-Path $repo 'scripts/vps/gate/verbs.json')
function Asked([string]$line) { $r = Test-ThornswoodGateRequest -Line $line -Verbs $verbs; if ($r.Ok) { $r.Args -join '|' } else { 'REFUSED' } }
$v = $verbs.verbs.PSObject.Properties['Read-LogRules']
Yes 'the gate runs it as a verb that only reads' ($null -ne $v -and $v.Value.script -eq 'scripts/vps/Read-LogRules.ps1' -and $v.Value.onlyReads -eq $true -and -not $v.Value.PSObject.Properties['build'])
Yes '  with -Server live or dev' ((Asked 'Read-LogRules') -eq '' -and (Asked 'Read-LogRules -Server dev') -eq '-Server|dev' -and (Asked 'Read-LogRules -Server live') -eq '-Server|live')
Yes '  and nothing else' ((Asked 'Read-LogRules -Server main') -eq 'REFUSED' -and (Asked 'Read-LogRules -Root C:\x') -eq 'REFUSED' -and (Asked 'Read-LogRules -Sid S-1-5-18') -eq 'REFUSED')

if (-not $OnWindows) {
    Write-Host 'NOT RUN  the reader: a file''s rules are a Windows ACL, read back with Get-Acl, so it runs only on Windows'
    Done
}

# ---- 2. the reader --------------------------------------------------------------------
$reader = Join-Path $repo 'scripts/vps/Read-LogRules.ps1'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-6219-' + [guid]::NewGuid().ToString('N'))
$root = Join-Path $tmp 'Thornswood-Server'
New-Item -ItemType Directory -Path $root -Force | Out-Null
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User
$task = New-Object Security.Principal.SecurityIdentifier('S-1-5-87-1-2-3-4-5')
$fsr = [Security.AccessControl.FileSystemRights]
$inh = [Security.AccessControl.InheritanceFlags]
$prop = [Security.AccessControl.PropagationFlags]
$tree = $inh::ContainerInherit -bor $inh::ObjectInherit
$log3 = Join-Path $root 'server.log.3'
try {
    # The folder: this account's, and the task's read and run and making
    # files, as Grant-ThornswoodServiceFolder gives it, nothing inherited.
    $a = Get-Acl -LiteralPath $root
    $a.SetAccessRuleProtection($true, $false)
    foreach ($r in @($a.Access)) { [void]$a.RemoveAccessRule($r) }
    $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, $fsr::FullControl, $tree, $prop::None, 'Allow')))
    $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($task, $fsr::ReadAndExecute, $tree, $prop::None, 'Allow')))
    $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($task, ($fsr::CreateFiles -bor $fsr::CreateDirectories), $inh::None, $prop::None, 'Allow')))
    Set-Acl -LiteralPath $root -AclObject $a

    [IO.File]::WriteAllText((Join-Path $root 'server.log'), "a line`n")
    [IO.File]::WriteAllText($log3, "[2026-10-03 01:00:00] an old line`n")
    [IO.File]::WriteAllText((Join-Path $root 'world.json'), '{}')
    $l = Join-Path $root 'server.log'
    $b = Get-Acl -LiteralPath $l
    $b.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($task, $fsr::Modify, 'Allow')))
    Set-Acl -LiteralPath $l -AclObject $b
    $c = Get-Acl -LiteralPath $log3
    $c.SetAccessRuleProtection($true, $false)
    foreach ($r in @($c.Access)) { [void]$c.RemoveAccessRule($r) }
    $c.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, $fsr::FullControl, 'Allow')))
    Set-Acl -LiteralPath $log3 -AclObject $c
    (Get-Item -LiteralPath $log3).Attributes = 'ReadOnly'

    $ps = Get-BoxPowerShell
    $out = @(& $ps -NoProfile -NonInteractive -File $reader -Root $root -Sid $task.Value 2>&1 | ForEach-Object { [string]$_ })
    $code = $LASTEXITCODE
    $text = $out -join "`n"
    Yes 'it ends 0' ($code -eq 0)
    Yes 'it reads the rules for the SID it is given' ($text.Contains("S-1-5-87-1-2-3-4-5  the task's own SID"))
    Yes 'it lists the two logs and nothing else' ($text.Contains('3. The logs in it: 2') -and -not $text.Contains('world.json'))
    Yes '  in two groups of rules' ($text.Contains('2 log(s) in 2 group(s) of rules'))
    $groups = @($text -split '(?m)^  group ')
    $g1 = @($groups | Where-Object { $_ -match '(?m)^    - server\.log  ' })
    $g3 = @($groups | Where-Object { $_ -match '(?m)^    - server\.log\.3  ' })
    Yes 'the task may delete server.log, whose rule gives it Modify' ($g1.Count -eq 1 -and $g1[0].Contains('the task may delete it: yes; write its attributes: yes; write to it: yes; read-only: no'))
    Yes '  and that rule is marked as reaching the task' ($g1.Count -eq 1 -and $g1[0] -match 'Allow S-1-5-87-1-2-3-4-5 .*Modify.*set on it <- reaches the task')
    Yes 'it may not delete server.log.3, which has no rule for it' ($g3.Count -eq 1 -and $g3[0].Contains('the task may delete it: no; write its attributes: no; write to it: no; read-only: yes'))
    Yes '  which inherits nothing and is read-only' ($g3.Count -eq 1 -and $g3[0].Contains('inherits nothing from its folder') -and $g3[0].Contains('attributes ReadOnly'))
    Yes 'the folder does not let the task delete what is in it' ($text.Contains('the task may delete what is in it (DELETE_CHILD): no; make files in it: yes'))
    Yes 'nothing from inside a log is printed' (-not $text.Contains('an old line'))

    $out = @(& $ps -NoProfile -NonInteractive -File $reader -Root (Join-Path $tmp 'not-there') -Sid $task.Value 2>&1 | ForEach-Object { [string]$_ })
    Yes 'it stops, 1, when the folder is not there' ($LASTEXITCODE -eq 1 -and ($out -join "`n").Contains('STOP. There is no'))
}
finally {
    if (Test-Path -LiteralPath $log3) { (Get-Item -LiteralPath $log3).Attributes = 'Normal' }
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Done
