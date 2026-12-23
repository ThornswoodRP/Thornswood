<#
  test-harness-tools-cache.ps1

      pwsh -NoProfile -File tests/test-harness-tools-cache.ps1

  The gate's shares take the bot's venv, typescript and Linux's NuGet
  packages from the copies main keeps, and only by keys that change when what
  is in them would.

  WHY THIS EXISTS. On 22 Dec 2026 every share of every pull request build and
  merge queue build made the bot's venv (11 s on Windows, 34 s on Linux),
  installed typescript (2 to 5 s) and restored ten projects' NuGet packages
  (19 to 23 s on Windows, 40 to 46 s on Linux) with nothing kept between
  runs, nine shares a build, while the merge queue waited for runners.
  .github\workflows\dotnet-cache.yml now keeps them on main and
  .github\actions\harness-tools restores them. A path or a key that differs
  by a letter between the two is another cache, and every share would
  install again with nothing said; a key that leaves out what changes a
  folder would hand a share old libraries.

    1. scripts\dev\Install-Tsc.ps1, run for real with a stand-in npm first on
       PATH: a folder typescript runs from is left alone and npm is not
       started; one with nothing in it, another version or a broken tsc is
       installed; when npm fails, its error is printed and this exits 1; when
       npm says it worked and tsc does not run, this exits 1. It pins the
       version Check-GamemodeTypes.js asks for.
    2. harness-tools names each key from what changes its folder, restores
       each folder by that key before the tools are installed, the venv and
       typescript by the exact key alone, and saves nothing.
    3. dotnet-cache.yml's job "tools" runs on main alone, on both systems,
       runs harness-tools itself and saves each folder it had to make by the
       same path and the key the action gives; a change on main to anything
       a key is made from starts it.
    4. The folders are the ones the scripts fill.

  Offline. Writes only in a temp folder of its own, which it removes.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Install = Join-Path $Repo 'scripts/dev/Install-Tsc.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Read-Text([string]$path) { return [IO.File]::ReadAllText((Join-Path $Repo $path)).Replace("`r`n", "`n") }

$version = [regex]::Match((Read-Text 'scripts/dev/Install-Tsc.ps1'), "(?m)^\`$TscVersion = '([\d.]+)'").Groups[1].Value
$checks = [regex]::Match((Read-Text 'scripts/dev/Check-GamemodeTypes.js'), "(?m)^const TYPESCRIPT = '([\d.]+)';").Groups[1].Value
Yes "1 Install-Tsc.ps1 pins one version ($version), the one Check-GamemodeTypes.js asks for ($checks)" ($version -match '^\d+\.\d+\.\d+$' -and $version -ceq $checks)

# ---- 1. the install ---------------------------------------------------------
$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-tools-cache-' + [Guid]::NewGuid().ToString('N'))
$path = $env:PATH
try {
    $bin = Join-Path $work 'bin'
    $null = New-Item -ItemType Directory -Force -Path $bin
    $asked = Join-Path $work 'npm-asked.txt'
    # npm, as far as the script can tell: it writes down what it was asked,
    # then does what NPM_DOES says.
    [IO.File]::WriteAllText((Join-Path $bin 'npm.ps1'), @'
[IO.File]::WriteAllText($env:NPM_ASKED, ($args -join ' '))
if ($env:NPM_DOES -eq 'fail') { [Console]::Error.WriteLine('npm error 503 Service Unavailable - GET https://registry.npmjs.org/typescript'); exit 1 }
$to = Join-Path $args[[array]::IndexOf($args, '--prefix') + 1] 'node_modules/typescript/bin'
$null = New-Item -ItemType Directory -Force -Path $to
$js = if ($env:NPM_DOES -eq 'broken') { "require('./not-there');" } else { "console.log('Version $env:NPM_VERSION');" }
[IO.File]::WriteAllText((Join-Path $to 'tsc'), $js)
exit 0
'@)
    $env:PATH = $bin + [IO.Path]::PathSeparator + $path
    $env:NPM_ASKED = $asked
    $env:NPM_VERSION = $version
    $script:n = 0
    # One run into a folder of its own, holding -Has as its bin\tsc.
    function Run([string]$does, [string]$has) {
        $script:n++
        $dir = Join-Path $work "to $script:n"
        if ($has) {
            $null = New-Item -ItemType Directory -Force -Path (Join-Path $dir 'node_modules/typescript/bin')
            [IO.File]::WriteAllText((Join-Path $dir 'node_modules/typescript/bin/tsc'), $has)
        }
        Remove-Item -LiteralPath $asked -Force -ErrorAction Ignore
        $env:NPM_DOES = $does
        $said = (& pwsh -NoProfile -File $Install -Dir $dir 2>&1 | Out-String)
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Said = $said; Dir = $dir
            Asked = $(if (Test-Path -LiteralPath $asked) { [IO.File]::ReadAllText($asked) } else { '' })
        }
    }

    $r = Run 'fail' "console.log('Version $version');"
    Yes '1 a folder typescript runs from is left alone: npm is not started, so npm being down does not matter' ($r.Code -eq 0 -and $r.Asked -eq '')
    $r = Run 'work' ''
    Yes '1 with none there, npm installs the pinned version into that folder' (
        $r.Code -eq 0 -and $r.Asked.Contains("--prefix $($r.Dir) ") -and $r.Asked.EndsWith(" typescript@$version"))
    Yes '1 and is not told to be silent, which hides its errors' ($r.Asked -ne '' -and $r.Asked -notmatch '--silent|--loglevel[= ]silent|(^| )-s( |$)')
    $r = Run 'work' "console.log('Version 0.0.1');"
    Yes '1 another version there is replaced' ($r.Code -eq 0 -and $r.Asked -ne '' -and $r.Said -match 'does not run as typescript')
    $r = Run 'work' "require('./not-there');"
    Yes '1 and so is one that does not start' ($r.Code -eq 0 -and $r.Asked -ne '' -and $r.Said -match 'not-there')
    $r = Run 'fail' ''
    Yes '1 when npm fails, npm''s own error is printed and this exits 1' (
        $r.Code -eq 1 -and $r.Said.Contains('npm error 503 Service Unavailable') -and $r.Said -match '::error::npm did not install typescript')
    $r = Run 'broken' ''
    Yes '1 when npm says it worked and tsc does not start, this exits 1 and says what tsc said' (
        $r.Code -eq 1 -and $r.Said.Contains('not-there') -and $r.Said -match '::error::npm installed typescript')
}
finally {
    $env:PATH = $path
    foreach ($v in 'NPM_ASKED', 'NPM_DOES', 'NPM_VERSION') { Remove-Item -LiteralPath "Env:$v" -ErrorAction Ignore }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 2. the action ----------------------------------------------------------
# Whole-line comments left out, so a step named only in a comment is not read.
function Get-Code([string]$text) { return (@($text -split "`n") | Where-Object { $_.TrimStart() -notmatch '^#' }) -join "`n" }
# Each step of a YAML steps list, as its text.
function Get-Steps([string]$code) {
    return @([regex]::Split($code, '(?m)^(?=\s*- name: )') | Where-Object { $_ -match '^\s*- name: ' })
}
function Get-Step([object[]]$steps, [string]$name) {
    return @($steps | Where-Object { $_ -match ('^\s*- name: ' + [regex]::Escape($name) + '[ \t]*(\n|$)') })
}
function Get-Field([string]$step, [string]$field) {
    return [regex]::Match($step, '(?m)^\s+' + [regex]::Escape($field) + ':\s*(.+?)\s*$').Groups[1].Value
}
$action = Get-Code (Read-Text '.github/actions/harness-tools/action.yml')
$steps = Get-Steps $action
$keys = @(Get-Step $steps 'Name the tools main''s cache keeps')
Yes '2 one step names the keys, as step keys' ($keys.Count -eq 1 -and (Get-Field $keys[0] 'id') -ceq 'keys')
$k = $(if ($keys.Count) { $keys[0] } else { '' })
Yes '2 the venv''s key holds the system, the Python setup-python gave, and the hash of bot/requirements.txt and Install-HarnessTools.ps1' (
    $action -match '(?m)^\s+- name: Set up Python\n\s+id: python\n' -and
    (Get-Field $k 'PYTHON_VERSION') -ceq '${{ steps.python.outputs.python-version }}' -and
    (Get-Field $k 'VENV_HASH') -ceq '${{ hashFiles(''bot/requirements.txt'', ''scripts/dev/Install-HarnessTools.ps1'') }}' -and
    $k.Contains('"venv=bot-venv-$env:RUNNER_OS-python$env:PYTHON_VERSION-$env:VENV_HASH"'))
Yes '2 typescript''s key holds the system and the hash of Install-Tsc.ps1, which pins the version' (
    (Get-Field $k 'TSC_HASH') -ceq '${{ hashFiles(''scripts/dev/Install-Tsc.ps1'') }}' -and
    $k.Contains('"tsc=tsc-$env:RUNNER_OS-$env:TSC_HASH"'))
Yes '2 NuGet''s key holds the system, the SDK and the hash of every project, lock file and Restore-HarnessPackages.ps1' (
    (Get-Field $k 'NUGET_HASH') -ceq '${{ hashFiles(''**/*.csproj'', ''**/packages.lock.json'', ''**/Directory.Build.props'', ''scripts/dev/Restore-HarnessPackages.ps1'') }}' -and
    $k.Contains('& dotnet --version') -and
    $k.Contains('"nuget-prefix=nuget-$env:RUNNER_OS-sdk$sdk-"') -and $k.Contains('"nuget=nuget-$env:RUNNER_OS-sdk$sdk-$env:NUGET_HASH"'))
Yes '2 an empty part stops the job instead of naming a key that holds nothing' ($k -match "foreach \(\`$v in 'PYTHON_VERSION', 'VENV_HASH', 'TSC_HASH', 'NUGET_HASH'\)" -and $k -match 'exit 1')

$restores = [ordered]@{
    venv  = @{ Name = 'Take the bot''s libraries from main''s cache'; Path = '${{ runner.temp }}/harness-bot-venv' }
    tsc   = @{ Name = 'Take typescript from main''s cache'; Path = '${{ runner.temp }}/gamemode-tsc' }
    nuget = @{ Name = 'Take NuGet''s packages from main''s cache'; Path = '${{ runner.temp }}/nuget' }
}
$installAt = $action.IndexOf('- name: Install eslint and the bot''s libraries')
$keysAt = $action.IndexOf('- name: Name the tools main''s cache keeps')
$dotnetAt = $action.IndexOf('actions/setup-dotnet@')
Yes '2 the keys are named after .NET is set up, which the NuGet key asks' ($dotnetAt -ge 0 -and $keysAt -gt $dotnetAt)
foreach ($n in $restores.Keys) {
    $r = $restores[$n]
    $s = @(Get-Step $steps $r.Name)
    $t = $(if ($s.Count) { $s[0] } else { '' })
    Yes "2 $n is restored once, by its path and its key, as step $n" (
        $s.Count -eq 1 -and (Get-Field $t 'id') -ceq $n -and
        $t -match 'uses:\s*actions/cache/restore@[0-9a-f]{40}' -and
        (Get-Field $t 'path') -ceq $r.Path -and (Get-Field $t 'key') -ceq ('${{ steps.keys.outputs.' + $n + ' }}'))
    $at = $action.IndexOf('- name: ' + $r.Name)
    Yes "2 $n is restored after the keys are named and before the tools are installed" ($at -gt $keysAt -and $at -lt $installAt)
    Yes "2 the action gives $n's key and whether it was there, for dotnet-cache.yml" (
        $action -match ('(?m)^  ' + $n + '-key:\n(\s{4}\S.*\n)*?\s{4}value: \$\{\{ steps\.keys\.outputs\.' + $n + ' \}\}$') -and
        $action -match ('(?m)^  ' + $n + '-hit:\n(\s{4}\S.*\n)*?\s{4}value: \$\{\{ steps\.' + $n + '\.outputs\.cache-hit \}\}$'))
    if ($n -eq 'nuget') {
        Yes '2 NuGet''s folder is restored on Linux alone, and may be an older one by its prefix, whose missing packages the restores download' (
            (Get-Field $t 'if') -ceq 'runner.os == ''Linux''' -and (Get-Field $t 'restore-keys') -ceq '${{ steps.keys.outputs.nuget-prefix }}')
    } else {
        Yes "2 $n is taken by its exact key alone, so a share never runs with other libraries or another compiler" ($t -notmatch 'restore-keys:' -and $t -notmatch '(?m)^\s+if:')
    }
}
Yes '2 the action saves nothing: a cache a pull request saved could hold what it put there' ($action -notmatch 'actions/cache/save@')

# ---- 3. only main saves -----------------------------------------------------
$keeps = Get-Code (Read-Text '.github/workflows/dotnet-cache.yml')
$job = [regex]::Match($keeps, '(?ms)^  tools:\n.*?(?=^  [a-z]|\z)').Value
$jobSteps = Get-Steps $job
Yes '3 the job "tools" runs on main alone' ($job -match "(?m)^    if: github\.ref == 'refs/heads/main'$")
Yes '3 on Windows and on Linux, the systems the shares run on' ($job -match '(?m)^        os: \[windows-latest, ubuntu-latest\]$')
$setup = @(Get-Step $jobSteps 'Set up what the harnesses need')
Yes '3 it sets the tools up with harness-tools itself, as step tools' (
    $setup.Count -eq 1 -and (Get-Field $setup[0] 'uses') -ceq './.github/actions/harness-tools' -and (Get-Field $setup[0] 'id') -ceq 'tools')
$saves = @($jobSteps | Where-Object { $_ -match 'actions/cache/save@[0-9a-f]{40}' })
Yes '3 it saves three folders' ($saves.Count -eq 3)
foreach ($n in $restores.Keys) {
    $s = @($saves | Where-Object { (Get-Field $_ 'path') -ceq $restores[$n].Path })
    $t = $(if ($s.Count) { $s[0] } else { '' })
    $when = "steps.tools.outputs.$n-hit != 'true'"
    if ($n -eq 'nuget') { $when = "runner.os == 'Linux' && " + $when }
    Yes "3 it saves $n by the path harness-tools restores and the key it gives, only when that key was not there" (
        $s.Count -eq 1 -and (Get-Field $t 'key') -ceq ('${{ steps.tools.outputs.' + $n + '-key }}') -and (Get-Field $t 'if') -ceq $when)
    $at = $job.IndexOf((Get-Field $t 'path'))
    Yes "3 and saves $n after the tools are set up" ($setup.Count -and $at -gt $job.IndexOf('- name: Set up what the harnesses need'))
}
$paths = [regex]::Match($keeps, "(?m)^  push:\n    branches: \[main\]\n    paths: \[([^\]\n]*)\]").Groups[1].Value
$want = @('.github/actions/harness-tools/action.yml', 'scripts/dev/Install-HarnessTools.ps1', 'scripts/dev/Install-Tsc.ps1',
    'scripts/dev/Restore-HarnessPackages.ps1', 'bot/requirements.txt', '**/*.csproj', '**/packages.lock.json', '**/Directory.Build.props')
$missing = @($want | Where-Object { -not $paths.Contains("'$_'") })
Yes ('3 a change on main to anything a key is made from starts it' + $(if ($missing.Count) { ': not ' + ($missing -join ', ') } else { '' })) ($paths -and $missing.Count -eq 0)

# ---- 4. the folders the scripts fill ----------------------------------------
$tools = Read-Text 'scripts/dev/Install-HarnessTools.ps1'
Yes '4 Install-HarnessTools.ps1 makes the venv in harness-bot-venv and installs typescript into gamemode-tsc with Install-Tsc.ps1' (
    $tools.Contains('$venv = Join-Path $env:RUNNER_TEMP ''harness-bot-venv''') -and
    $tools.Contains('$tsc = Join-Path $env:RUNNER_TEMP ''gamemode-tsc''') -and
    $tools.Contains('& (Join-Path $PSScriptRoot ''Install-Tsc.ps1'') -Dir $tsc'))
Yes '4 the venv''s libraries are installed over what was restored, pinned by hash' (
    $tools -match '& \$py -m pip install [^\n]*--require-hashes[^\n]*requirements\.txt')
$linux = @(Get-Step $steps 'Put NuGet''s packages in the runner''s own folder')
Yes '4 on Linux NuGet fills the folder main keeps, whatever the image sets' (
    $linux.Count -eq 1 -and (Get-Field $linux[0] 'if') -ceq 'runner.os == ''Linux''' -and
    $linux[0].Contains('"NUGET_PACKAGES=$env:RUNNER_TEMP/nuget" >> $env:GITHUB_ENV') -and
    $action.IndexOf('- name: Put NuGet''s packages in the runner''s own folder') -lt $installAt)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
