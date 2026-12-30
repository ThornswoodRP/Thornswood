# One fresh PowerShell session per ssh call, without paying for a new pwsh
# process each time (#11054). Calls are synchronous in each harness process.
# Variables and commands belong to the session, but the working directory
# and environment (notably PATH and PYTHONPATH) belong to the process.
function Invoke-SwapHost([string]$File, [string]$Work) {
    $directory = [Environment]::CurrentDirectory
    $before = [Environment]::GetEnvironmentVariables()
    $result = [pscustomobject]@{ Code = 1; Lines = @() }
    $session = [PowerShell]::Create()
    try {
        [Environment]::CurrentDirectory = $Work
        $null = $session.AddScript({
            param($swapHostFile, $swapHostWork, $swapHostResult)
            Set-Location -LiteralPath $swapHostWork -ErrorAction Stop
            try {
                # Call the complete file, guards included. A normal return can
                # leave a native command's LASTEXITCODE behind. Only a failing
                # explicit exit passes its code through the script invocation.
                & $swapHostFile *>&1
                $swapHostResult.Code = if ($?) { 0 } else { $LASTEXITCODE }
            } catch {
                # Keep the output before an uncaught error and the default 1.
                $_
            }
        }).AddArgument($File).AddArgument($Work).AddArgument($result)
        $output = $session.Invoke()
        if ($session.Streams.Error.Count) { throw $session.Streams.Error[0] }
        $result.Lines = @(foreach ($item in $output) { "$item".TrimEnd() -split '\r?\n' })
        return $result
    } finally {
        $session.Dispose()
        [Environment]::CurrentDirectory = $directory
        $after = [Environment]::GetEnvironmentVariables()
        foreach ($key in $after.Keys) {
            if (-not $before.ContainsKey($key)) { [Environment]::SetEnvironmentVariable($key, [NullString]::Value) }
        }
        foreach ($key in $before.Keys) {
            if ($before[$key] -cne $after[$key]) { [Environment]::SetEnvironmentVariable($key, $before[$key]) }
        }
    }
}
