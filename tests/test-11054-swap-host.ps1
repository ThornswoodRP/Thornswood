<#
  #11054. The swap harness sends dozens of commands to its scratch box.
  They share one process to fit the gate clock. A failed guard must still
  stop the file, and no command may leave state for the next one.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SwapHost.ps1')

$homeDir = [Environment]::CurrentDirectory
$location = $PWD.Path
$work = Join-Path ([IO.Path]::GetTempPath()) ('swap host ' + [guid]::NewGuid().ToString('N'))
$file = Join-Path $work 'remote command.ps1'
$null = [IO.Directory]::CreateDirectory($work)
try {
    $env:TS_SWAP_ORIGINAL = 'before'
    [IO.File]::WriteAllText($file, @'
if ($PWD.Path -ne $PSScriptRoot -or [Environment]::CurrentDirectory -ne $PSScriptRoot) { throw 'wrong working directory' }
$global:TsPriorCall = 'leaked'
$env:TS_SWAP_ORIGINAL = 'changed'
$env:TS_SWAP_NEW = 'added'
Set-Location ..
[Environment]::CurrentDirectory = $PWD.Path
Write-Host "guard $PID"
exit 97
'body ran'
'@)
    $guard = Invoke-SwapHost -File $file -Work $work
    if ($guard.Code -ne 97 -or ($guard.Lines -join '|') -ne "guard $PID") { throw 'guard failed to stop the file in this process' }
    if ($PWD.Path -ne $location -or [Environment]::CurrentDirectory -ne $homeDir -or
        $env:TS_SWAP_ORIGINAL -cne 'before' -or (Test-Path Env:TS_SWAP_NEW)) { throw 'guard leaked process state' }
    Write-Host 'PASS  same process, real file, scratch directory, explicit exit and restored environment'

    [IO.File]::WriteAllText($file, @'
if ($global:TsPriorCall -or $LASTEXITCODE) { throw 'previous session leaked' }
$global:LASTEXITCODE = 43
Write-Error 'handled' -ErrorAction Continue
'finished'
return
'@)
    $ok = Invoke-SwapHost -File $file -Work $work
    if ($ok.Code -ne 0 -or ($ok.Lines -join '|') -ne 'handled|finished') { throw 'normal return took the last native exit code' }
    Write-Host 'PASS  fresh session, nonterminating error and successful return'

    [IO.File]::WriteAllText($file, "'started'; Remove-Item Env:TS_SWAP_ORIGINAL; throw 'failed'")
    $failed = Invoke-SwapHost -File $file -Work $work
    if ($failed.Code -ne 1 -or ($failed.Lines -join '|') -ne 'started|failed' -or
        $env:TS_SWAP_ORIGINAL -cne 'before') { throw 'throw lost earlier output, failure status or deleted environment variable' }
    Write-Host 'PASS  terminating error keeps earlier output and restores the environment'

    # A try inside the session can turn a statement error into a script
    # failure, cutting off rollback and replacing the script's own exit.
    [IO.File]::WriteAllText($file, @'
function Get-Detail { [CmdletBinding()] param() }
Get-Detail -UnexpectedArgument value
'rolled back'
exit 85
'@)
    $rollback = Invoke-SwapHost -File $file -Work $work
    if ($rollback.Code -ne 85 -or ($rollback.Lines -join '|') -notmatch 'UnexpectedArgument.*\|rolled back$') {
        throw 'statement error hid the diagnostic, rollback or exit status'
    }
    Write-Host 'PASS  a statement error leaves the rest of the file to run'

    [IO.File]::WriteAllText($file, "function broken {")
    $invalid = Invoke-SwapHost -File $file -Work $work
    if ($invalid.Code -ne 1 -or -not $invalid.Lines.Count) { throw 'invalid file passed without a diagnostic' }
    Write-Host 'PASS  a parse error still fails the file'
} finally {
    Remove-Item Env:TS_SWAP_ORIGINAL, Env:TS_SWAP_NEW -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
    [IO.Directory]::Delete($work)
}
