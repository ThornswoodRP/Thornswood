# Read Git's UTF-8 paths to the NUL, not through PowerShell's line reader.
# Without -z, Git can quote a name instead of giving the path to open.
function Get-TrackedPaths([string]$Root, [string[]]$Patterns = @()) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = 'git'
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = $true
    $start.StandardOutputEncoding = [Text.UTF8Encoding]::new($false, $true)
    foreach ($arg in @('-C', $Root, 'ls-files', '-z', '--') + $Patterns) { $start.ArgumentList.Add($arg) }
    $git = [Diagnostics.Process]::Start($start)
    try {
        $paths = $git.StandardOutput.ReadToEnd()
        $git.WaitForExit()
        if ($git.ExitCode -ne 0) { throw "git ls-files in $Root said $($git.ExitCode), so the files to read are not known" }
        $paths.Split([char]0, [StringSplitOptions]::RemoveEmptyEntries)
    }
    finally { $git.Dispose() }
}
