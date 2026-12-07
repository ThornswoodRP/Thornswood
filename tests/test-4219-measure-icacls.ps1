<#
  test-4219-measure-icacls.ps1

  Measures, on a GitHub Windows runner, what icacls answers when
  New-RunnerDrive.ps1 takes Users, Everyone and Creator Owner off a
  folder's explicit grants, and what Get-Acl reads back after. Prints
  only; a measuring branch, never merged (#4219).
#>
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { 'skipped: Windows only'; '0 passed, 0 failed'; exit 0 }
$base = Join-Path ([IO.Path]::GetTempPath()) ('m4219-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $base

function Show-Acl([string]$p) {
  foreach ($r in (Get-Acl -LiteralPath $p).Access) {
    $sid = try { $r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } catch { '?' }
    '    ' + $sid + ' ' + $r.IdentityReference + ' ' + $r.AccessControlType + ' ' + $r.FileSystemRights + ' inherited=' + $r.IsInherited + ' flags=' + $r.InheritanceFlags + '/' + $r.PropagationFlags
  }
}
function Run([string]$what) {
  $out = & icacls.exe @args 2>&1
  $code = $LASTEXITCODE
  '  ' + $what + ': exit ' + $code + ' | ' + (($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) -join ' / ')
}

'== 1. a folder with explicit Users, Everyone and Creator Owner grants'
$a = Join-Path $base 'a'; $null = New-Item -ItemType Directory -Path $a
Run 'grant the three' $a /grant '*S-1-5-32-545:(OI)(CI)RX' '*S-1-1-0:(RX)' '*S-1-3-0:(OI)(CI)(IO)F' /C /Q
Run 'lock' $a /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-11:(RX)' /C /Q
'  after the lock:'; Show-Acl $a
Run 'remove the three' $a /remove:g '*S-1-5-32-545' '*S-1-1-0' '*S-1-3-0' /C /Q
'  after the removal:'; Show-Acl $a
'== 2. the removal again, nothing left to remove'
Run 'remove again' $a /remove:g '*S-1-5-32-545' '*S-1-1-0' '*S-1-3-0' /C /Q
'== 3. the removal on a path that is not there'
Run 'remove, no path' (Join-Path $base 'nothere') /remove:g '*S-1-5-32-545' '*S-1-1-0' '*S-1-3-0' /C /Q
'== 4. the removal where the caller may not change the rules'
$b = Join-Path $base 'b'; $null = New-Item -ItemType Directory -Path $b
Run 'grant Users' $b /grant '*S-1-5-32-545:(RX)' /C /Q
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
Run 'owner to SYSTEM' $b /setowner '*S-1-5-18' /C /Q
Run 'only SYSTEM' $b /inheritance:r /grant:r '*S-1-5-18:F' /C /Q
'  caller ' + $me + ', rules now:'; Show-Acl $b
Run 'remove Users as caller' $b /remove:g '*S-1-5-32-545' /C /Q
'  after:'; try { Show-Acl $b } catch { '    Get-Acl: ' + $_.Exception.Message }
'== 5. a drive root as Windows makes it'
'  C:\'; Show-Acl 'C:\'
foreach ($d in @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -ne 'C:\' -and (Test-Path -LiteralPath $_.Root) })) { '  ' + $d.Root; try { Show-Acl $d.Root } catch { '    ' + $_.Exception.Message } }
& icacls.exe $b /reset /T /C /Q 2>&1 | Out-Null
'0 passed, 0 failed'
