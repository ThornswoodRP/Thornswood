# Exercises path selection and, on Windows, the actual desk launcher with
# an inert stand-in. No Nexus script or workflow runs.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path (Join-Path $repo 'tests') 'Windows.ps1')
$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts/release/Nexus-Run.ps1'))
$workflow = [IO.File]::ReadAllText((Join-Path $repo '.github/workflows/nexus-run.yml'))
$failed = 0
$passed = 0
$skipped = 0
function Check($name, $ok) {
    if ($ok) { $script:passed++; Write-Host "PASS  $name" }
    else { $script:failed++; Write-Host "FAIL  $name" }
}
function Check-Resolver($name, $source, $parts) {
    $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseInput($source, [ref]$null, [ref]$errors)
    $definition = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
    Check "$name is defined and parses" ($definition -and -not $errors)
    if (-not $definition -or $errors) { return }
    . ([scriptblock]::Create($definition.Extent.Text))
    $root = Join-Path $scratch $name
    $candidate = [IO.Path]::Combine([string[]](@($root) + $parts))
    $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($candidate))
    [IO.File]::WriteAllText($candidate, 'inert')
    Check "$name returns exactly the trusted full path" ((& $name $root) -ceq $candidate)
    [IO.File]::Delete($candidate)
    $why = try { $null = & $name $root; '' } catch { $_.Exception.Message }
    Check "$name stops when its installed file is missing" ($why -like '*trusted*missing*')
    $why = try { $null = & $name 'relative'; '' } catch { $_.Exception.Message }
    Check "$name refuses a non-absolute installation root" ($why -like '*absolute*')
}
function Check-DeskLaunch {
    $step = [regex]::Match($workflow, '(?ms)^      - name: Run the script\r?\n(.*?)(?=^      - name:)').Groups[1].Value
    $shell = [regex]::Match($step, '(?m)^        shell: (\S+) ([^\r\n]+)').Groups
    $body = [regex]::Match($step, '(?ms)^        run: \|\r?\n(.*)\z').Groups[1].Value -replace '(?m)^          ', ''
    Check 'the desk shell uses -Command for the extensionless runner file' ($shell[2].Value -match ' -Command ' -and $shell[2].Value -match 'ReadAllText')
    if (-not $OnWindows) { Write-Host 'SKIP  Windows desk launch (Windows only)'; $script:skipped++; return }
    if (-not $shell[1].Success -or -not $body) { throw 'Could not read the desk launcher from the workflow.' }
    # Match the Actions runner: no suffix or wrapper prologue, UTF-8 without BOM.
    $workspace = Join-Path $scratch 'inert workspace'
    $stub = Join-Path $workspace 'scripts/release/Nexus-Run.ps1'
    $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($stub))
    $temporaryScript = Join-Path $scratch 'extensionless step'
    [IO.File]::WriteAllText($temporaryScript, $body)
    $childFile = Join-Path $workspace 'child.txt'
    foreach ($code in 0, 23) {
        [IO.File]::Delete($childFile)
        [IO.File]::WriteAllText($stub, ('param([switch]$OnTheRunner); [IO.File]::WriteAllText((Join-Path $env:GITHUB_WORKSPACE ''child.txt''), [string]$PID); if (-not $OnTheRunner -or $PSVersionTable.PSVersion.Major -ne 7 -or $env:THORNSWOOD_NEXUS_API_KEY) { exit 97 }; [Console]::WriteLine(''inert desk launched''); exit ' + $code))
        $psi = [Diagnostics.ProcessStartInfo]::new()
        $psi.FileName = $shell[1].Value
        $psi.Arguments = $shell[2].Value -f $temporaryScript
        $psi.WorkingDirectory = $workspace
        $psi.UseShellExecute = $false
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        # Next to no environment, PATHEXT included. Windows PowerShell then sets
        # PATHEXT to .CPL alone, and its & hands an .exe to the shell and goes
        # on: no output, exit 0 and the child still running. The step may not
        # start its child in a way that depends on it.
        $psi.Environment.Clear()
        $psi.Environment['SystemRoot'] = [Environment]::GetFolderPath([Environment+SpecialFolder]::Windows)
        $psi.Environment['TEMP'] = $scratch
        $psi.Environment['TMP'] = $scratch
        $psi.Environment['GITHUB_WORKSPACE'] = $workspace
        $process = [Diagnostics.Process]::Start($psi)
        try {
            $out = $process.StandardOutput.ReadToEndAsync()
            $err = $process.StandardError.ReadToEndAsync()
            $process.WaitForExit()
            # Asked the moment the step ends: a child it did not wait for is
            # still starting, so it is running or has not written its number.
            $childId = if ([IO.File]::Exists($childFile)) { [int][IO.File]::ReadAllText($childFile) } else { 0 }
            $left = $childId -and (Get-Process -Id $childId -ErrorAction SilentlyContinue)
            Check "the child had run and ended when the desk step returned $code" ($childId -and -not $left)
            $ok = $process.ExitCode -eq $code -and $out.Result.Trim() -ceq 'inert desk launched'
            Check "Windows desk launches its inert PowerShell 7 child and returns $code" $ok
            if (-not $ok) { Write-Host "    got exit $($process.ExitCode); stdout: $($out.Result.Trim()); stderr: $($err.Result.Trim())" }
        } finally { $process.Dispose() }
    }
}
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-4770-' + [Guid]::NewGuid().ToString('N'))
try {
    Check-Resolver 'Resolve-NexusRunGit' $src @('Git', 'cmd', 'git.exe')
    $block = [regex]::Match($workflow, '(?m)^          function Resolve-DeskPowerShell[^\r\n]*\r?\n(?s:.*?)^          }').Value
    Check-Resolver 'Resolve-DeskPowerShell' $block @('PowerShell', '7', 'pwsh.exe')
    Check 'Nexus-Run does not call git by name' ($src -notmatch '(?m)&\s+git\s')
    Check 'the desk step starts from the system shell and takes the exit code from the resolved child' ($workflow.Contains('shell: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe ') -and $workflow.Contains('$start.FileName = $deskPowerShell') -and $workflow.Contains('exit $child.ExitCode'))
    Check-DeskLaunch
} finally {
    if ([IO.Directory]::Exists($scratch)) { [IO.Directory]::Delete($scratch, $true) }
}
$tail = if ($skipped) { ", $skipped skipped" } else { '' }
Write-Host "$passed passed, $failed failed$tail"
if ($failed) { exit 1 }
exit 0
