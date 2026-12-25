<#
  test-9855-eslint-copy.ps1

      pwsh -NoProfile -File tests/test-9855-eslint-copy.ps1

  The gate's shares take eslint from the copy main keeps, not from npm, and
  an install that fails prints npm's own error.

  WHY THIS EXISTS. Issue #9855: every share downloaded eslint from npm on
  every run. On 21 Dec 2026 npm did not hand it to one share, the pull request
  went red before a harness ran, and --silent hid npm's reason.

    1. scripts\dev\Install-Eslint.ps1, run for real with a stand-in npm first
       on PATH: a folder eslint runs from is left alone and npm is not
       started; one with nothing in it, another version or a broken eslint is
       installed; when npm fails, its error is printed and this exits 1; when
       npm says it worked and eslint does not run, this exits 1.
    2. harness-tools restores the copy before it installs, by the same path
       and key dotnet-cache.yml looks for and saves. A path or a key that
       differs by a letter is another cache, and every share would download
       eslint again with nothing said.
    3. Only a run on main saves it, and a change to the script that holds the
       version starts that run.
    4. Lint.ps1 pins the same version, and no script or workflow installs
       eslint with npm's errors hidden.

  Offline. Writes only in a temp folder of its own, which it removes.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Install = Join-Path $Repo 'scripts/dev/Install-Eslint.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Read-Text([string]$path) { return [IO.File]::ReadAllText((Join-Path $Repo $path)).Replace("`r`n", "`n") }

$version = [regex]::Match((Read-Text 'scripts/dev/Install-Eslint.ps1'), "(?m)^\`$EslintVersion = '([\d.]+)'").Groups[1].Value
Yes "Install-Eslint.ps1 pins one version ($version)" ($version -match '^\d+\.\d+\.\d+$')

# ---- 1. the install ---------------------------------------------------------
$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-9855-' + [Guid]::NewGuid().ToString('N'))
$path = $env:PATH
try {
    $bin = Join-Path $work 'bin'
    $null = New-Item -ItemType Directory -Force -Path $bin
    $asked = Join-Path $work 'npm-asked.txt'
    # npm, as far as the script can tell: it writes down what it was asked,
    # then does what NPM_DOES says.
    [IO.File]::WriteAllText((Join-Path $bin 'npm.ps1'), @'
[IO.File]::WriteAllText($env:NPM_ASKED, ($args -join ' '))
if ($env:NPM_DOES -eq 'fail') { [Console]::Error.WriteLine('npm error 503 Service Unavailable - GET https://registry.npmjs.org/eslint'); exit 1 }
$to = Join-Path $args[[array]::IndexOf($args, '--prefix') + 1] 'node_modules/eslint/bin'
$null = New-Item -ItemType Directory -Force -Path $to
$js = if ($env:NPM_DOES -eq 'broken') { "require('./not-there');" } else { "console.log('v$env:NPM_VERSION');" }
[IO.File]::WriteAllText((Join-Path $to 'eslint.js'), $js)
exit 0
'@)
    $env:PATH = $bin + [IO.Path]::PathSeparator + $path
    $env:NPM_ASKED = $asked
    $env:NPM_VERSION = $version
    $n = 0
    # One run into a folder of its own, holding -Has as its eslint.js.
    function Run([string]$does, [string]$has) {
        $script:n++
        $dir = Join-Path $work "to $script:n"
        if ($has) {
            $null = New-Item -ItemType Directory -Force -Path (Join-Path $dir 'node_modules/eslint/bin')
            [IO.File]::WriteAllText((Join-Path $dir 'node_modules/eslint/bin/eslint.js'), $has)
        }
        Remove-Item -LiteralPath $asked -Force -ErrorAction Ignore
        $env:NPM_DOES = $does
        $said = (& pwsh -NoProfile -File $Install -Dir $dir 2>&1 | Out-String)
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Said = $said; Dir = $dir
            Asked = $(if (Test-Path -LiteralPath $asked) { [IO.File]::ReadAllText($asked) } else { '' })
        }
    }

    $r = Run 'fail' "console.log('v$version');"
    Yes '1 a folder eslint runs from is left alone: npm is not started, so npm being down does not matter' ($r.Code -eq 0 -and $r.Asked -eq '')
    $r = Run 'work' ''
    Yes '1 with none there, npm installs the pinned version into that folder' (
        $r.Code -eq 0 -and $r.Asked.Contains("--prefix $($r.Dir) ") -and $r.Asked.EndsWith(" eslint@$version"))
    Yes '1 and is not told to be silent, which hides its errors' ($r.Asked -ne '' -and $r.Asked -notmatch '--silent|--loglevel[= ]silent|(^| )-s( |$)')
    $r = Run 'work' "console.log('v0.0.1');"
    Yes '1 another version there is replaced' ($r.Code -eq 0 -and $r.Asked -ne '' -and $r.Said -match 'does not run as eslint')
    $r = Run 'work' "require('./not-there');"
    Yes '1 and so is one that does not start' ($r.Code -eq 0 -and $r.Asked -ne '' -and $r.Said -match 'not-there')
    $r = Run 'fail' ''
    Yes '1 when npm fails, npm''s own error is printed and this exits 1' (
        $r.Code -eq 1 -and $r.Said.Contains('npm error 503 Service Unavailable') -and $r.Said -match '::error::npm did not install eslint')
    $r = Run 'broken' ''
    Yes '1 when npm says it worked and eslint does not start, this exits 1 and says what eslint said' (
        $r.Code -eq 1 -and $r.Said.Contains('not-there') -and $r.Said -match '::error::npm installed eslint')
}
finally {
    $env:PATH = $path
    foreach ($v in 'NPM_ASKED', 'NPM_DOES', 'NPM_VERSION') { Remove-Item -LiteralPath "Env:$v" -ErrorAction Ignore }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 2. one path and one key ------------------------------------------------
# The path and key each step of a cache action gives, whole-line comments
# left out: '<restore|save> | <path> | <key>'.
function Get-CacheSteps([string]$text) {
    $code = (@($text -split "`n") | Where-Object { $_.TrimStart() -notmatch '^#' }) -join "`n"
    return @([regex]::Matches($code, 'uses:\s*actions/cache/(restore|save)@[0-9a-f]{40}[^\n]*\n\s*with:\s*\n\s*path:\s*([^\n]+)\n\s*key:\s*([^\n]+)') |
        ForEach-Object { '{0} | {1} | {2}' -f $_.Groups[1].Value, $_.Groups[2].Value.Trim(), $_.Groups[3].Value.Trim() })
}
$action = Read-Text '.github/actions/harness-tools/action.yml'
$keeps = Read-Text '.github/workflows/dotnet-cache.yml'
$job = [regex]::Match($keeps, '(?ms)^  eslint:\n.*?(?=^  [a-z]|\z)').Value
$takes = @(Get-CacheSteps $action | Where-Object { $_ -match 'eslint' })
$saves = @(Get-CacheSteps $job)
Yes '2 harness-tools restores eslint once and saves nothing' ($takes.Count -eq 1 -and $takes[0] -match '^restore ' -and $action -notmatch 'actions/cache/save@')
$named = $(if ($takes.Count) { $takes[0] -replace '^restore ', '' } else { 'none' })
Yes '2 and dotnet-cache.yml looks for and saves it by the same path and key' (
    $saves.Count -eq 2 -and $saves[0] -ceq "restore $named" -and $saves[1] -ceq "save $named")
Yes '2 the key is the runner''s system and the hash of the script that holds the version' (
    $named.Contains('eslint-${{ runner.os }}-${{ hashFiles(''scripts/dev/Install-Eslint.ps1'') }}'))
Yes '2 the path is the folder Install-HarnessTools.ps1 names and dotnet-cache.yml installs into' (
    $named.Contains('| ${{ runner.temp }}/herald-lint |') -and
    (Read-Text 'scripts/dev/Install-HarnessTools.ps1').Contains('$cache = Join-Path $env:RUNNER_TEMP ''herald-lint''') -and
    $job.Contains('Install-Eslint.ps1 -Dir (Join-Path $env:RUNNER_TEMP ''herald-lint'')'))
$at = @($action.IndexOf('/herald-lint'), $action.LastIndexOf('Install-HarnessTools.ps1'))
Yes '2 it is restored before the tools are installed' ($at[0] -ge 0 -and $at[0] -lt $at[1])

# ---- 3. only main saves it --------------------------------------------------
Yes '3 the job that saves it runs on main alone' ($job -match "(?m)^    if: github\.ref == 'refs/heads/main'$")
Yes '3 on Windows and on Linux, the systems the shares run on' ($job -match '(?m)^        os: \[windows-latest, ubuntu-latest\]$')
Yes '3 a change to Install-Eslint.ps1 on main starts it' (
    $keeps -match "(?m)^  push:\n    branches: \[main\]\n    paths: \[[^\]\n]*'scripts/dev/Install-Eslint\.ps1'")

# ---- 4. one version, and no hidden error ------------------------------------
$lint = [regex]::Match((Read-Text 'scripts/dev/Lint.ps1'), "(?m)^\`$EslintVersion = '([\d.]+)'").Groups[1].Value
Yes "4 Lint.ps1 pins the same version ($lint)" ($lint -ceq $version)
$hidden = @(& git -C $Repo grep -nE 'npm (install|i|ci) .*eslint' -- '*.ps1' '*.yml' '*.sh' ':!tests' | Where-Object { $_ -match '--silent' })
Yes ('4 nothing installs eslint with npm''s errors hidden' + $(if ($hidden.Count) { ': ' + ($hidden -join ' | ') } else { '' })) ($hidden.Count -eq 0)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
