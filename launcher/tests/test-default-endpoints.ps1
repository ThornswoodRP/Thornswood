$ErrorActionPreference='Stop'
$repo=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$driver=Join-Path $PSScriptRoot 'default-endpoints/DefaultEndpointCases.cs'
$dll=Build-LauncherCode -Launcher -File @($driver, (Join-Path $PSScriptRoot 'default-endpoints/VoiceEndpointWorkerCases.cs')) -Exe -Main 'Thornswood.DefaultEndpointCases'
$said = @(Invoke-LauncherExe $dll)
$code = $LASTEXITCODE
$said | Write-Host
# The endpoint cases print their own count before the worker cases run; count both.
Write-Host "$(@($said -match '^PASS ').Count) passed, $(@($said -match '^FAIL ').Count) failed"
exit $code
