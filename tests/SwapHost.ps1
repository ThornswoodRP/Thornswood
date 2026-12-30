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
            # Like pwsh -File, let the file decide whether a statement error
            # stops it. An enclosing try here can cut off a rollback.
            & $swapHostFile *>&1
            # A normal return can leave a native command's LASTEXITCODE behind.
            if ($?) { $swapHostResult.Code = 0 }
            elseif ($LASTEXITCODE) { $swapHostResult.Code = $LASTEXITCODE }
        }).AddArgument($File).AddArgument($Work).AddArgument($result)
        # Keep the lines before a throw. Parse errors can arrive separately
        # on the error stream, before the file's redirection takes effect.
        $output = [Collections.Generic.List[psobject]]::new()
        try { $session.Invoke($null, $output) }
        catch [System.Management.Automation.RuntimeException] {
            $output.Add($_.Exception.ErrorRecord)
            $result.Code = 1
        }
        foreach ($diagnostic in $session.Streams.Error) {
            $output.Add($diagnostic)
            $result.Code = 1
        }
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
