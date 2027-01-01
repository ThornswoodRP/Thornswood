$ErrorActionPreference='Stop'
$repo=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$driver=Join-Path $PSScriptRoot 'turn-permission-refresh/TurnPermissionCases.cs'
$dll=Build-LauncherCode -Launcher -File $driver -Exe -Main 'Thornswood.TurnPermissionCases'
$cases = @(Invoke-LauncherExe $dll)
$casesCode = $LASTEXITCODE
$cases | Write-Host
if ($casesCode -ne 0) { exit $casesCode }
# The cases end on their own count; the refusal below is one more check.
$passed = [int]([regex]::Match(($cases -join "`n"), '(\d+) passed, 0 failed').Groups[1].Value)

# A fixture reply refuses Allocate. Prove that the real failure reports why,
# not just that the process exited nonzero. Never re-run a failed normal case.
$said = @(Invoke-LauncherExe $dll -Arguments 'refuse-allocation')
$code = $LASTEXITCODE
$text = $said -join "`n"
$pattern = '(?s)FAIL fixture: .*The isolated relay did not allocate\..*Relay Failure: none recorded.*\+\d+ ms relay received Allocate \(without credentials\).*\+\d+ ms relay sent Allocate Error 401.*\+\d+ ms relay received Allocate \(with fixture username\).*\+\d+ ms relay sent Allocate Error 500'
if ($code -ne 1 -or $text -notmatch $pattern -or $text -notmatch 'VoiceIce: .*gave no address \(error 500\)') {
    $said | Write-Host
    Write-Host 'FAIL the refused allocation did not report the relay and VoiceIce evidence'
    Write-Host "$passed passed, 1 failed"
    exit 1
}
Write-Host 'PASS a refused allocation names the relay failure state, timed requests and replies, and the ICE error'
Write-Host "$($passed + 1) passed, 0 failed"
exit 0
