<#
  pwsh -NoProfile -File tests/test-5348-release-gamemode.ps1

  Run the shared merge and hotfix action's gamemode build in a temporary
  checkout. Check the files and the unsigned manifest without a server.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
$action = Get-BuildReleaseActionText
$start = $action.IndexOf('        . .\scripts\release\BuildStamp.ps1')
$end = $action.IndexOf('        $tables = Join-Path $out')
if ($start -lt 0 -or $end -le $start) { throw 'Cannot locate the release gamemode step.' }
$stage = [scriptblock]::Create($action.Substring($start, $end - $start))

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('gm-release-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$src = Join-Path $tmp 'checkout'
$prev = $env:RUNNER_TEMP, $env:RELEASE_SHA, $env:LOCALAPPDATA
function Put($name, $text) {
    $file = Join-Path $src $name
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    [IO.File]::WriteAllText($file, $text)
}
function Git-Here {
    & git -C $src -c core.autocrlf=false -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false @args
    if ($LASTEXITCODE) { throw "git $args failed" }
}
$script:passed = 0
function Check($what, $ok) {
    if (-not $ok) { throw "FAIL  $what" }
    $script:passed++
    Write-Host "PASS  $what"
}
function Release($run) {
    $env:RUNNER_TEMP = Join-Path $tmp $run
    Push-Location $src
    try {
        . $stage
        [pscustomobject]@{ File = $gm; Stamp = $stamp }
    } finally { Pop-Location }
}
function Refused($run, $reason, $what = $run) {
    $why = ''
    try { $null = Release $run } catch { $why = $_.Exception.Message }
    if (-not $why.Contains($reason)) { throw "Expected $reason for $what. Got '$why'." }
    Check "refuses $what before stamping" (-not (Test-Path -LiteralPath (Join-Path $env:RUNNER_TEMP 'gamemode/thornswood-build.json')))
}

try {
    $env:LOCALAPPDATA = Join-Path $tmp 'local'
    foreach ($name in 'release/BuildStamp.ps1', 'release/Get-ScratchDir.ps1', 'release/Where.ps1', 'release/MergeRelease.ps1',
        'deploy/Artifact.ps1', 'vps/Vps.ps1', 'vps/Send-Script.ps1', 'vps/Lock-Folder.ps1',
        'dev/Build-Gamemode.js', 'dev/gamemode-source.js') {
        Put "scripts/$name" ([IO.File]::ReadAllText((Join-Path $repo "scripts/$name")))
    }
    Put 'game/gamemode/order.json' '{"parts":["main.ts"]}'
    Put 'game/gamemode/main.ts' "const n: number = 1;`n"
    Put 'game/gamemode.js' '// an old committed build'
    Git-Here init -q
    Git-Here add -A
    Git-Here commit -qm 'old build'
    $old = $env:RELEASE_SHA = Git-Here rev-parse HEAD
    $first = Release old
    $want = "const n         = 1;`n"
    Check 'the release uses the source even with a stale tracked copy' ([IO.File]::ReadAllText($first.File) -ceq $want)

    Git-Here rm -q game/gamemode.js
    Put '.gitignore' "/game/gamemode.js`n"
    Git-Here add -A
    Git-Here commit -qm 'source only'
    $env:RELEASE_SHA = Git-Here rev-parse HEAD
    Put 'game/gamemode-tables/GENERATED.json' '{}'
    Put 'other-output.tmp' 'another build step'
    $built = Release clean
    $stamp = [IO.File]::ReadAllText($built.Stamp) | ConvertFrom-Json
    Check 'the same source gives the same bytes without a checkout copy' ([IO.File]::ReadAllText($built.File) -ceq $want -and
        -not (Test-Path -LiteralPath (Join-Path $src 'game/gamemode.js')))
    Check 'the stamp names that commit and the exact built file' ($stamp.channel -ceq 'dev' -and
        $stamp.commit -ceq $env:RELEASE_SHA.Substring(0, 12) -and $stamp.gamemodeMatchesCommit -eq $true -and
        $stamp.gamemodeSha256 -ceq (Get-FileHash -LiteralPath $built.File -Algorithm SHA256).Hash.ToLowerInvariant())
    $tables = Join-Path $env:RUNNER_TEMP 'gamemode/gamemode-tables.zip'
    & (Join-Path $repo 'scripts/release/App-Part.ps1') -Part tables -Out $tables -RepoDir $src
    if ($LASTEXITCODE) { throw 'The fixture table did not pack.' }
    $probe = Join-Path $tmp 'probe'
    & (Join-Path $repo 'scripts/release/New-SignedManifest.ps1') -Out $probe -Tag build-1.3.1 -Repo O/R -NoCatalog -Commit $env:RELEASE_SHA -Part gamemode -Files $built.File, $built.Stamp, $tables
    if ($LASTEXITCODE) { throw 'The release manifest did not build.' }
    $manifest = [IO.File]::ReadAllText((Join-Path $probe 'assets/manifest.json')) | ConvertFrom-Json
    Check 'the release lists only the build, stamp and tables, with the same commit and gamemode hash' (
        $manifest.commit -ceq $env:RELEASE_SHA -and ($manifest.parts.gamemode.name -join ',') -ceq 'gamemode.js,thornswood-build.json,gamemode-tables.zip' -and
        $manifest.parts.gamemode[0].sha256 -ceq $stamp.gamemodeSha256)
    Put 'game/gamemode.js' '// ignored by git'
    Check 'an ignored output left by another step stays out of the release' ([IO.File]::ReadAllText((Release ignored).File) -ceq $want)

    $env:RELEASE_SHA = $old
    Refused 'other-commit' 'RELEASE_SHA'
    $env:RELEASE_SHA = Git-Here rev-parse HEAD
    foreach ($p in 'game/gamemode/main.ts', 'scripts/dev/Build-Gamemode.js', 'scripts/dev/gamemode-source.js') {
        Put $p '// uncommitted'
        Refused ([IO.Path]::GetFileName($p)) $p
        Git-Here checkout -q -- $p
    }
    [IO.File]::WriteAllText($built.File, ('x' * $want.Length))
    Remove-Item -LiteralPath $built.Stamp
    Refused 'clean' 'sha256' 'a changed file of the same size in the unpacked artifact'
    Put 'game/gamemode/order.json' '{"parts":["main.ts","missing.ts"]}'
    Git-Here add -u
    Git-Here commit -qm 'incomplete source'
    $env:RELEASE_SHA = Git-Here rev-parse HEAD
    Refused 'incomplete' 'missing.ts' 'a missing part even with an ignored output in the checkout'
    Git-Here checkout -q --detach $old
    $env:RELEASE_SHA = $old
    Check 'a detached hotfix still builds from its own source' ([IO.File]::ReadAllText((Release hotfix).File) -ceq $want)
} finally {
    $env:RUNNER_TEMP, $env:RELEASE_SHA, $env:LOCALAPPDATA = $prev
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
}
Write-Host "$script:passed passed, 0 failed"
