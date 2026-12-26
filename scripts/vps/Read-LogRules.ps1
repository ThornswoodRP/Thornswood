<#
  Read-LogRules.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-LogRules'                from any session with gh, a cloud thread included
      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-LogRules -Server dev'
      .\scripts\vps\Read-LogRules.ps1 -Root <folder> -Sid <SID>          anywhere on Windows, for the harness

  Says who may change and delete each log in a game server's folder, read
  from the file's own rules, so why the log roller cannot delete one is a
  measurement and not a guess. Issue #6219.

  WHY THIS EXISTS. Since 26 Oct 2026 the live server's roller
  (scripts\vps\Server-Log.js) has failed every hour with "EPERM: operation
  not permitted, unlink server.log.3", a numbered copy the old roller left
  on 3 Oct. Read-ServerHolders.ps1 found no process holding the file open
  (gate run 20261226-081052-5088c2), so the refusal is in the file's rules
  or its attributes, and no box verb read either.

  WHAT IT PRINTS, for -Server live (C:\Thornswood-Server, the task
  "Thornswood Server") or dev (C:\Thornswood-Server-Dev, "Thornswood Dev
  Server"):
    1. the task's own SID, worked out from its name the way
       scripts\deploy\ServiceAccount.ps1 does, and the other groups Windows
       puts in a service's token (the rules below are read for all of them);
    2. the folder itself: its owner, whether it inherits, every rule, and
       what those rules give the task's account on what is in it;
    3. every log in the folder (server.log, thornswood.log and their rolled
       copies, numbered or stamped), grouped by the rules they have, so a
       file whose rules differ from the rest stands out: its size, when it
       was written, its attributes, owner, whether it inherits, every rule,
       and whether the task's account may delete it, write its attributes
       and write to it.
  The rights are worked out from the rules as written, Allow minus Deny,
  for the task's SID and the token's groups. The owner's implicit right to
  read and change the rules is added when the task owns the file.

  Reads only: it lists the folder and reads each log's rules and
  attributes, never its contents. It changes nothing and connects to
  nothing. PowerShell 7 or Windows PowerShell 5.1, on the box as SYSTEM
  through the gate. tests\test-6219-log-rules.ps1 runs it on a folder of
  its own.

  Exits 0 with what it found, 1 when the folder is not there or this is not
  Windows.
#>
[CmdletBinding()]
param(
    [ValidateSet('live', 'dev')][string]$Server = 'live',
    # The harness's own: a folder in place of the server's, and the SID to
    # read the rules for in place of the task's.
    [string]$Root = '',
    [string]$Sid = ''
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Stop([string]$why) {
    Write-Host "STOP. $why"
    exit 1
}

if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { Stop 'A file''s rules are Windows'' own, so this runs only on Windows.' }

$task = if ($Server -eq 'dev') { 'Thornswood Dev Server' } else { 'Thornswood Server' }
if (-not $Root) { $Root = if ($Server -eq 'dev') { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' } }
if (-not (Test-Path -LiteralPath $Root -PathType Container)) { Stop "There is no $Root." }

if (-not $Sid) {
    . (Join-Path $PSScriptRoot '..\deploy\ServiceAccount.ps1')
    $Sid = Get-ThornswoodTaskSidFromName $task
}

# The groups Windows puts in the token of a service that logs on as LOCAL
# SERVICE with a SID of its own, which is how the box runs a server's task
# (ServiceAccount.ps1). Rules naming any of them reach the task.
$token = [ordered]@{
    $Sid           = "the task's own SID"
    'S-1-5-19'     = 'LOCAL SERVICE'
    'S-1-1-0'      = 'Everyone'
    'S-1-2-0'      = 'LOCAL'
    'S-1-5-6'      = 'SERVICE'
    'S-1-5-11'     = 'Authenticated Users'
    'S-1-5-15'     = 'This Organization'
    'S-1-5-32-545' = 'Users'
}

$fsr = [Security.AccessControl.FileSystemRights]
$DeleteRight     = 0x10000
$DeleteChild     = 0x40
$WriteAttributes = 0x100
$WriteData       = 0x2
$ReadControl     = 0x20000
$WriteDac        = 0x40000

# A rule's rights as the 32 bits Windows keeps, so GENERIC_READ and the other
# high bits read as themselves and not as a negative number.
function MaskOf($r) { return ([long][int]$r.FileSystemRights) -band [long]4294967295 }

function NameOf([string]$s) {
    try { return (New-Object Security.Principal.SecurityIdentifier($s)).Translate([Security.Principal.NTAccount]).Value }
    catch { return $s }
}

function RightsText([long]$mask) {
    # Enum.ToObject wraps a mask past 0x7FFFFFFF (GENERIC_READ) instead of
    # throwing as an [int] cast does; a mask with no name reads as a number.
    $named = [string][Enum]::ToObject([Security.AccessControl.FileSystemRights], $mask)
    if (-not $named -or $named -match '^-?[0-9]+$') { return ('0x{0:X}' -f $mask) }
    return ('{0} (0x{1:X})' -f $named, $mask)
}

# What the token's rules give, Allow minus Deny, on one item's rules.
function TokenRights($acl, [string]$owner) {
    $allow = [long]0; $deny = [long]0
    foreach ($r in @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))) {
        if (-not $token.Contains([string]$r.IdentityReference.Value)) { continue }
        $m = MaskOf $r
        if ([string]$r.AccessControlType -eq 'Deny') { $deny = $deny -bor $m } else { $allow = $allow -bor $m }
    }
    if ($token.Contains($owner)) { $allow = $allow -bor $ReadControl -bor $WriteDac }
    return ($allow -band (-bnot $deny))
}

function Describe($item) {
    $acl = Get-Acl -LiteralPath $item.FullName
    $owner = [string]$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    $lines = @()
    $lines += ('owner {0} ({1})' -f $owner, (NameOf $owner))
    $lines += $(if ($acl.AreAccessRulesProtected) { 'inherits nothing from its folder' } else { 'inherits from its folder' })
    foreach ($r in @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))) {
        $who = [string]$r.IdentityReference.Value
        $mark = if ($token.Contains($who)) { ' <- reaches the task' } else { '' }
        $how = if ($r.IsInherited) { 'inherited' } else { 'set on it' }
        $flow = ''
        if ($item -is [IO.DirectoryInfo]) { $flow = ', ' + [string]$r.InheritanceFlags + ' / ' + [string]$r.PropagationFlags }
        $lines += ('{0} {1} ({2}) {3}, {4}{5}{6}' -f [string]$r.AccessControlType, $who, (NameOf $who), (RightsText (MaskOf $r)), $how, $flow, $mark)
    }
    return [pscustomobject]@{ Lines = $lines; Rights = (TokenRights $acl $owner); Owner = $owner }
}

function YesNo([bool]$b) { if ($b) { 'yes' } else { 'no' } }

Write-Host ("{0} server, {1}, task ""{2}"", at {3} box time ({4} UTC)" -f $Server, $Root, $task, (Get-Date).ToString('yyyy-MM-dd h:mm:ss tt'), (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss'))
Write-Host ''
Write-Host '1. The task''s account, and the groups the rules are read for:'
foreach ($k in $token.Keys) { Write-Host ('  {0}  {1}' -f $k, $token[$k]) }
Write-Host ''

$folder = Get-Item -LiteralPath $Root -Force
$f = Describe $folder
Write-Host ('2. The folder, {0}:' -f $Root)
foreach ($l in $f.Lines) { Write-Host "  $l" }
Write-Host ('  the task may delete what is in it (DELETE_CHILD): {0}; make files in it: {1}' -f (YesNo (($f.Rights -band $DeleteChild) -ne 0)), (YesNo (($f.Rights -band 0x2) -ne 0)))
Write-Host ''

$logs = @(Get-ChildItem -LiteralPath $Root -File -Force | Where-Object { $_.Name -match '\.log($|\.)' } | Sort-Object Name)
Write-Host ('3. The logs in it: {0}' -f $logs.Count)
$groups = [ordered]@{}
foreach ($i in $logs) {
    $d = Describe $i
    $ro = (($i.Attributes -band [IO.FileAttributes]::ReadOnly) -ne 0)
    $del = (($d.Rights -band $DeleteRight) -ne 0) -or (($f.Rights -band $DeleteChild) -ne 0)
    $wa = (($d.Rights -band $WriteAttributes) -ne 0)
    $wd = (($d.Rights -band $WriteData) -ne 0)
    $head = @(('attributes {0}' -f [string]$i.Attributes)) + $d.Lines +
        @(('the task may delete it: {0}; write its attributes: {1}; write to it: {2}; read-only: {3}; what the task''s rules give it: {4}' -f (YesNo $del), (YesNo $wa), (YesNo $wd), (YesNo $ro), (RightsText $d.Rights)))
    $key = $head -join "`n"
    if (-not $groups.Contains($key)) { $groups[$key] = New-Object Collections.ArrayList }
    [void]$groups[$key].Add($i)
}
$n = 0
foreach ($key in $groups.Keys) {
    $n++
    $files = $groups[$key]
    Write-Host ''
    Write-Host ('  group {0}: {1} file(s)' -f $n, $files.Count)
    foreach ($l in ($key -split "`n")) { Write-Host "    $l" }
    foreach ($i in $files) { Write-Host ('    - {0}  {1:N0} bytes, written {2}' -f $i.Name, $i.Length, $i.LastWriteTime.ToString('yyyy-MM-dd h:mm tt')) }
}
Write-Host ''
Write-Host ('{0} log(s) in {1} group(s) of rules' -f $logs.Count, $groups.Count)
exit 0
