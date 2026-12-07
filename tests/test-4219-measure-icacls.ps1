<#
  test-4219-measure-icacls.ps1

  Measures, on a GitHub Windows runner, what New-RunnerDrive.ps1's folder
  lock and root lock leave, read back with Get-Acl: the folder under
  ProgramData, and the root of a new disk file's volume. Prints only; a
  measuring branch, never merged (#4219).
#>
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { 'skipped: Windows only'; '0 passed, 0 failed'; exit 0 }
function Show-Acl([string]$p) {
  $a = Get-Acl -LiteralPath $p
  '    owner ' + $a.Owner + ', protected ' + $a.AreAccessRulesProtected
  foreach ($r in $a.Access) {
    $sid = try { $r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } catch { '?' }
    '    ' + $sid + ' ' + $r.IdentityReference + ' ' + $r.AccessControlType + ' ' + $r.FileSystemRights + ' inherited=' + $r.IsInherited + ' flags=' + $r.InheritanceFlags + '/' + $r.PropagationFlags
  }
}
function Run([string]$what) {
  $out = & icacls.exe @args 2>&1
  '  ' + $what + ': exit ' + $LASTEXITCODE + ' | ' + (($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) -join ' / ')
}
'whoami: ' + [Security.Principal.WindowsIdentity]::GetCurrent().Name + ' admin=' + ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
'== 1. ProgramData'
Show-Acl $env:ProgramData
$f = Join-Path $env:ProgramData ('Thornswood-M4219-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
$null = New-Item -ItemType Directory -Path $f -Force
'  made by New-Item:'; Show-Acl $f
Run 'folder lock' $f /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /C /Q
'  after the lock:'; Show-Acl $f
'== 2. a new disk file''s volume root, NTFS and ReFS'
foreach ($fs in 'NTFS', 'ReFS') {
  $vhd = Join-Path $f ($fs + '.vhdx')
  $dp = Join-Path $f 'make.txt'
  [IO.File]::WriteAllText($dp, ('create vdisk file="' + $vhd + '" maximum=' + $(if ($fs -eq 'ReFS') { 2048 } else { 512 }) + ' type=expandable') + "`r`n")
  $o = & diskpart.exe /s $dp 2>&1; '  diskpart exit ' + $LASTEXITCODE
  try {
    Mount-DiskImage -ImagePath $vhd | Out-Null
    $disk = Get-DiskImage -ImagePath $vhd | Get-Disk
    $disk | Initialize-Disk -PartitionStyle GPT
    $part = $disk | New-Partition -UseMaximumSize -AssignDriveLetter
    $null = $part | Format-Volume -FileSystem $fs -NewFileSystemLabel 'M4219' -Confirm:$false -Force
    $L = [string]($part | Get-Partition).DriveLetter
    '  ' + $fs + ' at ' + $L + ': as formatted:'; Show-Acl ($L + ':\')
    Run 'root lock' ($L + ':\') /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-11:(RX)' /C /Q
    Run 'root removal' ($L + ':\') /remove:g '*S-1-5-32-545' '*S-1-1-0' '*S-1-3-0' /C /Q
    '  after the lock and the removal:'; Show-Acl ($L + ':\')
  } catch { '  ' + $fs + ': ' + $_.Exception.Message }
  try { Dismount-DiskImage -ImagePath $vhd | Out-Null } catch { }
}
Remove-Item -LiteralPath $f -Recurse -Force -ErrorAction SilentlyContinue
'0 passed, 0 failed'
