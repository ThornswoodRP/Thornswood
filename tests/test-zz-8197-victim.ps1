<#
  test-zz-8197-victim.ps1  (probe for #8197, not for main)
  Starts short-lived pwsh and cmd processes one after another for a while and
  says each one that ended with exit -1, the code .NET's Process.Kill and
  Stop-Process end a process with, with when it ran.
#>
$ErrorActionPreference = 'Stop'
$secs = 280; if ($env:VICTIM_SECONDS) { $secs = [int]$env:VICTIM_SECONDS }
$end = (Get-Date).AddSeconds($secs)
$pwsh = (Get-Process -Id $PID).Path
$n = 0; $bad = 0
while ((Get-Date) -lt $end) {
    foreach ($c in @(@($pwsh, '-NoProfile -NonInteractive -Command Start-Sleep -Milliseconds 1200'), @("$env:SystemRoot\System32\cmd.exe", '/d /c ping -n 2 127.0.0.1 >nul'))) {
        $psi = New-Object Diagnostics.ProcessStartInfo($c[0], $c[1])
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
        $t0 = [DateTime]::UtcNow
        $p = [Diagnostics.Process]::Start($psi)
        $p.WaitForExit()
        $n++
        if ($p.ExitCode -eq -1) { $bad++; Write-Host ("FAIL  victim pid {0} ({1}) ran {2:HH:mm:ss.fff} to {3:HH:mm:ss.fff} UTC and ended with exit -1" -f $p.Id, (Split-Path -Leaf $c[0]), $t0, [DateTime]::UtcNow) }
    }
}
Write-Host ("PASS  {0} processes started; {1} ended with exit -1" -f $n, $bad)
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f [int]($bad -eq 0), $bad)
if ($bad) { exit 1 }
