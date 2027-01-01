<#
  test-8259-harness-tools.ps1

      pwsh -NoProfile -File .\tests\test-8259-harness-tools.ps1

  Every job that runs harnesses sets up what they need one way: with
  .github\actions\harness-tools, before the harnesses run, and with no setup
  of its own beside it.

  WHY THIS EXISTS. Issue #8259: the gate's shares set up Node, Python, .NET
  and ran scripts\dev\Install-HarnessTools.ps1, while harnesses.yml and the
  nightly's shares wrote their own eslint step and nothing else. So a
  dispatched run of harnesses.yml had no bot libraries: test-staff-commands.js
  failed, and every harness that runs bot.py through tests\bot-python.js
  skipped its bot paths, which hid #8197's cause. A harness passes or fails by
  the tools it finds, so a run anywhere but the gate measured something else.

  So this checks:
    1. the reader over planted workflow text: a job that runs
       Run-Gate.ps1 -Shard, Run-Gate.ps1 for the whole gate or
       Nightly-Harnesses.ps1 is a harness job, and one that only runs
       Run-Gate.ps1 -Pick or -Stale, or names either in a comment, is not; a harness
       job with no action, with the action after its harnesses, or with
       its own setup-node, setup-python, setup-dotnet, eslint install or
       Install-HarnessTools.ps1 is named;
    2. the action: it sets up Node 24, Python 3.12 and .NET 10.0.x and runs
       Install-HarnessTools.ps1, and nothing else in .github runs that
       script (a push trigger's paths list that names it, as
       dotnet-cache.yml's does, runs nothing); on Windows it first marks every VCTIP.EXE unstable, so no
       harness that builds native code leaves it running (#6056);
    3. the real workflows: every harness job there passes, and the ones that
       exist today are named, so a reader that stopped matching cannot pass
       by finding none.

  Read only. Nothing is written: the planted workflows are text in memory.
#>
[CmdletBinding()]
param([string]$GithubDir)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
if (-not $GithubDir) { $GithubDir = Join-Path $Repo '.github' }
$WorkflowDir = Join-Path $GithubDir 'workflows'
$ActionFile = Join-Path (Join-Path (Join-Path $GithubDir 'actions') 'harness-tools') 'action.yml'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

# The jobs of one workflow's text: each name under jobs: and its lines, with
# whole-line comments left out, since a comment names scripts it does not run.
function Get-Jobs([string]$text) {
    $lines = $text -split "`r?`n"
    $jobs = New-Object System.Collections.ArrayList
    $inJobs = $false
    $cur = $null
    foreach ($l in $lines) {
        if ($l -match '^jobs:\s*$') { $inJobs = $true; continue }
        if (-not $inJobs) { continue }
        if ($l -match '^\S') { $inJobs = $false; $cur = $null; continue }
        $m = [regex]::Match($l, '^  ([A-Za-z0-9_-]+):\s*$')
        if ($m.Success) {
            $cur = [pscustomobject]@{ Name = $m.Groups[1].Value; Lines = (New-Object System.Collections.ArrayList) }
            [void]$jobs.Add($cur)
            continue
        }
        if ($null -ne $cur -and $l.TrimStart() -notmatch '^#') { [void]$cur.Lines.Add($l) }
    }
    return @($jobs.ToArray())
}

# The index of the first line that runs harnesses, or -1. Run-Gate.ps1 -Pick
# only chooses the shares, and -Stale only names the content checks the
# shares do not judge (#8873); every other Run-Gate.ps1 and every
# Nightly-Harnesses.ps1 runs harnesses.
function Get-RunAt($job) {
    for ($i = 0; $i -lt $job.Lines.Count; $i++) {
        $l = $job.Lines[$i]
        if ($l -match 'Nightly-Harnesses\.ps1') { return $i }
        if ($l -match 'Run-Gate\.ps1' -and $l -notmatch 'Run-Gate\.ps1\s+-(Pick|Stale)\b') { return $i }
    }
    return -1
}

# What is wrong with one workflow's harness jobs, one line each, and the
# names of its harness jobs.
function Test-Workflow([string]$text, [string]$file) {
    $faults = New-Object System.Collections.ArrayList
    $names = New-Object System.Collections.ArrayList
    foreach ($job in @(Get-Jobs $text)) {
        $run = Get-RunAt $job
        if ($run -lt 0) { continue }
        [void]$names.Add($job.Name)
        $where = '{0} job {1}' -f $file, $job.Name
        $use = -1
        for ($i = 0; $i -lt $job.Lines.Count; $i++) {
            if ($job.Lines[$i] -match '^\s*(?:-\s+)?uses:\s*\./\.github/actions/harness-tools\s*$') { $use = $i; break }
        }
        if ($use -lt 0) { [void]$faults.Add("$where runs harnesses without ./.github/actions/harness-tools") }
        elseif ($use -gt $run) { [void]$faults.Add("$where sets up the harnesses' tools after it runs them") }
        foreach ($own in @(
                @{ Re = 'uses:\s*actions/setup-node@'; Say = 'Node' },
                @{ Re = 'uses:\s*actions/setup-python@'; Say = 'Python' },
                @{ Re = 'uses:\s*actions/setup-dotnet@'; Say = '.NET' },
                @{ Re = 'eslint@\d'; Say = 'eslint' },
                @{ Re = 'Install-HarnessTools\.ps1'; Say = 'Install-HarnessTools.ps1' })) {
            if (@($job.Lines | Where-Object { $_ -match $own.Re }).Count) {
                [void]$faults.Add(("{0} sets up {1} itself, beside the action" -f $where, $own.Say))
            }
        }
    }
    [pscustomobject]@{ Faults = @($faults.ToArray()); Jobs = @($names.ToArray()) }
}

# ---- 1. the reader over planted workflows -----------------------------------
function Plant([string[]]$steps) {
    (@('name: planted', 'on: workflow_dispatch', 'jobs:', '  share:', '    runs-on: windows-latest', '    steps:',
       '      - name: Check out the code', '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1') + $steps +
     @('  after:', '    runs-on: ubuntu-latest', '    steps:', '      - run: echo done')) -join "`n"
}
$tools = @('      - name: Set up what the harnesses need', '        uses: ./.github/actions/harness-tools')
$shard = @('      - name: Run', '        shell: pwsh', '        run: .\scripts\dev\Run-Gate.ps1 -Shard 1 -Of 2 -Throttle 6')
$night = @('      - name: Run', '        shell: pwsh', '        run: .\scripts\dev\Nightly-Harnesses.ps1 -Shard 1 -Of 2')
$whole = @('      - name: Run', '        shell: pwsh', '        run: .\scripts\dev\Run-Gate.ps1 -Throttle 6 -BudgetSeconds 2700')

$r = Test-Workflow (Plant ($tools + $shard)) 'good.yml'
Yes ('a share with the action before its harnesses passes, and is the only harness job (' + ($r.Jobs -join ',') + ')') ($r.Faults.Count -eq 0 -and ($r.Jobs -join ',') -eq 'share')
$r = Test-Workflow (Plant ($tools + $night)) 'night.yml'
Yes 'Nightly-Harnesses.ps1 is read as running harnesses' ($r.Faults.Count -eq 0 -and ($r.Jobs -join ',') -eq 'share')
$r = Test-Workflow (Plant $whole) 'whole.yml'
Yes ('the whole gate with no action is named (' + ($r.Faults -join '; ') + ')') ($r.Faults.Count -eq 1 -and $r.Faults[0] -match 'whole\.yml job share runs harnesses without')
$r = Test-Workflow (Plant $shard) 'bare.yml'
Yes 'a share with no action is named' ($r.Faults.Count -eq 1 -and $r.Faults[0] -match 'without \./\.github/actions/harness-tools')
$r = Test-Workflow (Plant ($shard + $tools)) 'late.yml'
Yes 'the action after the harnesses is named' ($r.Faults.Count -eq 1 -and $r.Faults[0] -match 'after it runs them')
$r = Test-Workflow (Plant (@('      - name: Pick', '        run: ./scripts/dev/Run-Gate.ps1 -Pick 5 -LinuxShares 4'))) 'pick.yml'
Yes 'a job that only picks the shares is no harness job' ($r.Jobs.Count -eq 0 -and $r.Faults.Count -eq 0)
$r = Test-Workflow (Plant (@('      - name: Name', '        run: ./scripts/dev/Run-Gate.ps1 -Stale'))) 'stale.yml'
Yes 'nor is one that only names the content checks not judged' ($r.Jobs.Count -eq 0 -and $r.Faults.Count -eq 0)
$r = Test-Workflow (Plant (@('      # .\scripts\dev\Run-Gate.ps1 -Shard 1 runs them, so this says why', '      - name: Say', '        run: echo hi'))) 'said.yml'
Yes 'a comment that names Run-Gate.ps1 makes no harness job' ($r.Jobs.Count -eq 0)
foreach ($own in @(
        @{ Step = @('      - name: Set up Node', '        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0'); Say = 'Node' },
        @{ Step = @('      - name: Set up Python', '        uses: actions/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7.1.0'); Say = 'Python' },
        @{ Step = @('      - name: Set up .NET', '        uses: actions/setup-dotnet@0f4a354dd5547a28c70b7853dbd95d5b67886e73 # v6.1.0'); Say = '.NET' },
        @{ Step = @('      - name: Lint', '        run: npm install --prefix $cache --no-save eslint@9.39.5'); Say = 'eslint' },
        @{ Step = @('      - name: Tools', '        run: ./scripts/dev/Install-HarnessTools.ps1'); Say = 'Install-HarnessTools.ps1' })) {
    $r = Test-Workflow (Plant ($tools + $own.Step + $shard)) 'own.yml'
    Yes ("a harness job that sets up {0} itself, beside the action, is named" -f $own.Say) ($r.Faults.Count -eq 1 -and $r.Faults[0] -match [regex]::Escape("sets up $($own.Say) itself"))
}

# ---- 2. the action ----------------------------------------------------------
Yes '.github\actions\harness-tools\action.yml is there' (Test-Path -LiteralPath $ActionFile)
if (-not (Test-Path -LiteralPath $ActionFile)) { Done }
$act = [IO.File]::ReadAllText($ActionFile)
Yes 'the action is a composite of steps' ($act -match '(?m)^runs:\s*\n\s+using:\s*composite\s*$')
Yes 'it sets up Node 24' ($act -match "uses:\s*actions/setup-node@[0-9a-f]{40} # v[\d.]+\s*\n\s*with:\s*\n\s*node-version:\s*'24'")
Yes 'it sets up Python 3.12' ($act -match "uses:\s*actions/setup-python@[0-9a-f]{40} # v[\d.]+\s*\n\s*with:\s*\n\s*python-version:\s*'3\.12'")
Yes 'it sets up .NET 10.0.x' ($act -match "uses:\s*actions/setup-dotnet@[0-9a-f]{40} # v[\d.]+\s*\n\s*with:\s*\n\s*dotnet-version:\s*'10\.0\.x'")
Yes 'on Windows it puts .NET under RUNNER_TEMP and takes the SDK from main''s cache' (
    $act -match 'DOTNET_INSTALL_DIR=\$env:RUNNER_TEMP\\dotnet' -and $act -match 'uses:\s*actions/cache/restore@[0-9a-f]{40}' -and
    $act -match 'key:\s*dotnet-\$\{\{ runner\.os \}\}-sdk')
$at = @{ dotnet = $act.IndexOf('DOTNET_INSTALL_DIR'); setup = $act.IndexOf('actions/setup-dotnet@'); install = $act.IndexOf('Install-HarnessTools.ps1''') }
Yes 'it names the work drive before setup-dotnet, and installs last' ($at.dotnet -ge 0 -and $at.dotnet -lt $at.setup -and $at.setup -lt $at.install)
Yes 'it runs Install-HarnessTools.ps1 and fails when that does' ($act -match "Install-HarnessTools\.ps1'\)\s*\n\s*exit \`$LASTEXITCODE")
# #6056: MSVC's compilers start VCTIP.EXE, which waits for the next build,
# unless it is marked unstable; marked here, no harness leaves it running.
$tip = [regex]::Match($act, "(?s)- name: Keep MSVC's telemetry uploader from starting\s*\n\s*if: runner\.os == 'Windows'\s*\n.*?(?=\n    - name:|\z)").Value
Yes 'on Windows it marks every VCTIP.EXE of every Visual Studio install unstable, and fails when one will not take it (#6056)' (
    $tip -match 'vswhere\.exe' -and $tip -match '-all -products \*' -and $tip.Contains('VC\Tools\MSVC\*\bin\*\*\vctip.exe') -and
    $tip -match '-unstable:mark' -and $tip -match 'if \(\$LASTEXITCODE\) \{.*; exit 1 \}')
Yes '  before any harness tool is installed' ($act.IndexOf("Keep MSVC's telemetry uploader") -ge 0 -and $act.IndexOf("Keep MSVC's telemetry uploader") -lt $act.IndexOf('Install-HarnessTools.ps1'''))

$elsewhere = @(Get-ChildItem -LiteralPath $GithubDir -Recurse -File | Where-Object { $_.Extension -in '.yml', '.yaml' -and $_.FullName -ne (Resolve-Path -LiteralPath $ActionFile).Path } |
        Where-Object { @(([IO.File]::ReadAllText($_.FullName) -split "`r?`n") | Where-Object { $_.TrimStart() -notmatch '^(#|paths:)' -and $_ -match 'Install-HarnessTools\.ps1' }).Count })
Yes ('nothing else in .github runs Install-HarnessTools.ps1 (' + (($elsewhere | ForEach-Object { $_.Name }) -join ', ') + ')') ($elsewhere.Count -eq 0)

# ---- 3. the real workflows --------------------------------------------------
$files = @(Get-ChildItem -LiteralPath $WorkflowDir -File | Where-Object { $_.Extension -in '.yml', '.yaml' } | Sort-Object Name)
$found = @{}
$faults = @()
foreach ($f in $files) {
    $r = Test-Workflow ([IO.File]::ReadAllText($f.FullName)) $f.Name
    if ($r.Jobs.Count) { $found[$f.Name] = ($r.Jobs -join ',') }
    $faults += $r.Faults
}
foreach ($k in @($found.Keys | Sort-Object)) { Write-Host ("      {0}: {1}" -f $k, $found[$k]) }
# The ones that exist today, named rather than counted.
foreach ($want in @(
        @{ File = 'build-pr.yml'; Jobs = 'gate,gate-linux,again,homes' },
        @{ File = 'build.yml'; Jobs = 'gate,gate-linux,again,homes' },
        @{ File = 'gate-map.yml'; Jobs = 'trace,linux' },
        @{ File = 'harnesses.yml'; Jobs = 'harnesses' },
        @{ File = 'merge-release.yml'; Jobs = 'checks,checks-linux' },
        @{ File = 'nightly.yml'; Jobs = 'harnesses' })) {
    Yes ("{0} runs harnesses in {1}" -f $want.File, $want.Jobs) ($found.ContainsKey($want.File) -and $found[$want.File] -eq $want.Jobs)
}
Yes ('every harness job sets up its tools with the action alone (' + $faults.Count + ' not)') ($faults.Count -eq 0)
foreach ($b in $faults) { Write-Host "      $b" }

Done
