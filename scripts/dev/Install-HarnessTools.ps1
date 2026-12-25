<#
  Install-HarnessTools.ps1

      pwsh -NoProfile -File scripts/dev/Install-HarnessTools.ps1

  What a few harnesses need on a CI runner that the runner does not have, put
  where they look for it, for every job that runs harnesses (#7114). Those
  jobs run it through .github\actions\harness-tools, which sets up Node,
  Python and .NET first (#8259):

    - eslint 9.39.5 in herald-lint under RUNNER_TEMP, named in
      THORNSWOOD_ESLINT_CACHE for the steps after this one, the folder
      tests\test-eslint-amp-path.ps1 copies it from (the same pinned install
      scripts\dev\Lint.ps1 makes). scripts\dev\Install-Eslint.ps1 puts it
      there, and downloads nothing when harness-tools restored the copy
      main keeps (#9855). Without it that harness says SKIP and
      exits 2. Not the system temp folder, which nobody empties
      (tests\test-temp-folder.ps1, #4264).
    - the bot's hash-pinned libraries (bot\requirements.txt) in a venv of
      this run's own under RUNNER_TEMP, never the runner's Python, named in
      THORNSWOOD_BOT_PYTHON for the steps after this one, over the copy
      harness-tools restored from main's cache when there is one, so pip
      downloads nothing (22 Dec 2026). tests\bot-python.js
      asks that Python first, so the harnesses that run bot.py
      (tests\test-staff-commands.js and the others that use bot-python.js)
      find the bot's libraries.
    - typescript 7.0.2 in gamemode-tsc under RUNNER_TEMP, its bin\tsc named
      in THORNSWOOD_TSC, for scripts\dev\Check-GamemodeTypes.js and
      tests\test-5346-gamemode-types.js, which type check the gamemode's
      parts (#5346). The check refuses any other version, so this pin and
      its own move together. scripts\dev\Install-Tsc.ps1 puts it there,
      and downloads nothing when harness-tools restored the copy main
      keeps.
    - every NuGet package the harnesses' .NET builds use, in NuGet's folder,
      by scripts\dev\Restore-HarnessPackages.ps1 (#9014), so no harness
      downloads one inside its 300 s clock. Run with the .NET SDK on PATH
      (setup-dotnet), after NUGET_PACKAGES is set where a job sets it. On
      Linux harness-tools restores main's copy of that folder first, and
      the restores download only what it lacks.

  WHY. Putting every harness on the gate (#7100) showed both failing on every
  runner: nothing installed eslint for the gate, only harnesses.yml and the
  nightly did, and only the "Bot harnesses" job had the bot's libraries.

  Run before the harnesses, with pwsh and a Python 3.12 on PATH (setup-python),
  by .github\actions\harness-tools and nothing else.
  Fails, saying which, when any of the four does not work.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

# A runner's own folder, which the runner empties after the job (#4264).
if (-not $env:RUNNER_TEMP) { Write-Host '::error::RUNNER_TEMP is not set: this installs for a CI runner''s harnesses only'; exit 1 }
$cache = Join-Path $env:RUNNER_TEMP 'herald-lint'
& (Join-Path $PSScriptRoot 'Install-Eslint.ps1') -Dir $cache
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($env:GITHUB_ENV) { "THORNSWOOD_ESLINT_CACHE=$cache" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8 }
Write-Host ('eslint is in ' + $cache + ' (THORNSWOOD_ESLINT_CACHE)')

# The pinned TypeScript compiler for the gamemode's type check (#5346),
# from the copy harness-tools restored when it is there.
$tsc = Join-Path $env:RUNNER_TEMP 'gamemode-tsc'
& (Join-Path $PSScriptRoot 'Install-Tsc.ps1') -Dir $tsc
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$tscBin = Join-Path (Join-Path (Join-Path (Join-Path $tsc 'node_modules') 'typescript') 'bin') 'tsc'
if ($env:GITHUB_ENV) { "THORNSWOOD_TSC=$tscBin" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8 }
Write-Host ('typescript 7.0.2 is in ' + $tsc + ' (THORNSWOOD_TSC)')

# harness-tools restores the venv main keeps, made with this same Python;
# venv here then only writes its interpreter again, and pip finds every
# pinned library there and downloads nothing.
$venv = Join-Path $env:RUNNER_TEMP 'harness-bot-venv'
& python -m venv $venv
if ($LASTEXITCODE -ne 0) { Write-Host '::error::could not make the venv for the bot''s libraries'; exit 1 }
$py = if ($IsWindows) { Join-Path (Join-Path $venv 'Scripts') 'python.exe' } else { Join-Path (Join-Path $venv 'bin') 'python' }
if (-not (Test-Path -LiteralPath $py)) { Write-Host "::error::the venv has no python at $py"; exit 1 }
& $py -m pip install --quiet --disable-pip-version-check --require-hashes --only-binary :all: -r (Join-Path (Join-Path $Repo 'bot') 'requirements.txt')
if ($LASTEXITCODE -ne 0) { Write-Host '::error::could not install the bot''s libraries from bot/requirements.txt'; exit 1 }
if ($env:GITHUB_ENV) { "THORNSWOOD_BOT_PYTHON=$py" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8 }
Write-Host ('the bot''s libraries are in ' + $venv + ' (THORNSWOOD_BOT_PYTHON)')

& (Join-Path $PSScriptRoot 'Restore-HarnessPackages.ps1')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
