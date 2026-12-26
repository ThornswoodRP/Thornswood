# Exercises path selection only. The files are inert and never launched.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts/release/Nexus-Run.ps1'))
$workflow = [IO.File]::ReadAllText((Join-Path $repo '.github/workflows/nexus-run.yml'))
$failed = 0
function Check($name, $ok) {
    if ($ok) { Write-Host "PASS  $name" }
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
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-4770-' + [Guid]::NewGuid().ToString('N'))
try {
    Check-Resolver 'Resolve-NexusRunGit' $src @('Git', 'cmd', 'git.exe')
    $block = [regex]::Match($workflow, '(?m)^          function Resolve-DeskPowerShell[^\r\n]*\r?\n(?s:.*?)^          }').Value
    Check-Resolver 'Resolve-DeskPowerShell' $block @('PowerShell', '7', 'pwsh.exe')
    Check 'Nexus-Run does not call git by name' ($src -notmatch '(?m)&\s+git\s')
    Check 'the desk step starts from the system shell and invokes the resolved executable' ($workflow.Contains('shell: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe ') -and $workflow.Contains('& $deskPowerShell -NoProfile -NonInteractive -File '))
} finally {
    if ([IO.Directory]::Exists($scratch)) { [IO.Directory]::Delete($scratch, $true) }
}
if ($failed) { exit 1 }
exit 0
