<#
  test-4687-setup-plugin-list.ps1

      pwsh -NoProfile -File .\tests\test-4687-setup-plugin-list.ps1

  An installer is never built without its plugin list (#4687).

  The install a launcher runs on its first start reads the reference load
  order, profile\plugins.txt and loadorder.txt, from its Velopack package
  (launcher\app\InstallSteps.cs). merge-release.yml builds those files with
  Build-SetupFiles.ps1 before it builds or signs the launcher, packs the
  package, signs the catalog or publishes the Release, and stops the job when
  it fails. Since #4824 there is one package per channel for every install,
  so no build may go without the list: there is no collection-only build to
  let through.

  Run the real setup builder with this checkout's records and a staged
  game file. Check that it refuses a missing Game folder or stage and
  generates both lists from the published plugin order. Verify the
  workflow stops on failure before building or signing a package.

  Nothing connects anywhere, and everything it writes is in its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
$rel = Join-Path $repo 'scripts\release'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Put([string]$path, [string]$content) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    [IO.File]::WriteAllText($path, $content)
}

. (Join-Path $rel 'Reference-List.ps1')
$Scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-4687-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $Scratch | Out-Null
try {
    $gameRoot = Join-Path $Scratch 'game-root'
    $out = Join-Path $Scratch 'setup-dev'
    $profileDir = Join-Path $out 'files/profile'
    $listFile = Join-Path $out 'setup-files.dev.json'
    $shell = (Get-Process -Id $PID).Path
    $commit = 'a' * 40
    $receipt = Join-Path $gameRoot 'channel.json'
    $program = Join-Path $gameRoot 'Game/Data/Scripts/TESModPlatform.pex'
    function Build {
        $PSNativeCommandUseErrorActionPreference = $false
        $text = & $shell -NoProfile -NonInteractive -File (Join-Path $rel 'Build-SetupFiles.ps1') -Out $out -GameRoot $gameRoot -Channel dev -Commit $commit 2>&1 | Out-String
        [pscustomobject]@{ Code = $LASTEXITCODE; Text = $text }
    }

    Put $receipt (ConvertTo-Json @{ schema = 1; commit = $commit; sourceCommit = 'b' * 40; tag = 'build-1.3.312' })
    $r = Build
    Yes 'a stage with no Game folder cannot make a setup list' (
        $r.Code -ne 0 -and $r.Text -match 'Game and channel\.json' -and -not (Test-Path -LiteralPath $listFile))
    Put $program 'Only the path is needed to write the licence notice.'
    $r = Build
    if ($r.Code -ne 0) { Write-Host $r.Text }
    Yes 'a valid stage builds both lists without an old profile' ($r.Code -eq 0 -and (Test-Path -LiteralPath $listFile))
    $plugins = Join-Path $profileDir 'plugins.txt'
    $order = Join-Path $profileDir 'loadorder.txt'
    $expected = @(Get-ThornswoodReferencePlugins $repo)
    $server = @((Get-ThornswoodContentOrder -Repo $repo).Names)
    $enabled = @(Get-Content -LiteralPath $plugins | Where-Object { $_ -and -not $_.StartsWith('#') })
    $full = @(Get-Content -LiteralPath $order | Where-Object { $_ -and -not $_.StartsWith('#') })
    Yes 'setup enables every explicit plugin in order' (
        $expected.Count -gt 2 -and ($enabled -join '|') -ceq (($expected | ForEach-Object { '*' + $_ }) -join '|'))
    Yes 'setup lists the complete order the servers run' (
        $server.Count -gt $enabled.Count -and ($full -join '|') -ceq ($server -join '|'))

    Remove-Item -LiteralPath $receipt
    $r = Build
    Yes 'without a stage the previous plugin lists and setup manifest cannot ship' (
        $r.Code -ne 0 -and $r.Text -match 'channel\.json' -and -not (Test-Path -LiteralPath $listFile) -and
        -not (Test-Path -LiteralPath $plugins) -and -not (Test-Path -LiteralPath $order))

    # ---- where it runs in the release --------------------------------------------
    Write-Host ''; Write-Host 'merge-release.yml'
    . (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
    $wf = Get-MergeReleaseText
    $iSetup = $wf.IndexOf('./scripts/release/Build-SetupFiles.ps1 -Out')
    $iLauncher = $wf.IndexOf('- name: The launcher, built and signed')
    $iPack = $wf.IndexOf('- name: Pack the launcher and the game files with Velopack')
    $iSign = $wf.IndexOf('- name: Sign the catalog')
    $iPublish = $wf.IndexOf('- name: Publish the Release')
    Yes 'Build-SetupFiles runs before the launcher is built and signed, the package is packed, the catalog is signed and the Release is published' (
        $iSetup -gt 0 -and $iSetup -lt $iLauncher -and $iLauncher -lt $iPack -and $iPack -lt $iSign -and $iSign -lt $iPublish)
    Yes '  and its failure ends the job' ($wf.Contains('if ($LASTEXITCODE -ne 0) { Write-Host "::error::Build-SetupFiles.ps1 -Channel $ch failed; the lines above say why"; exit 1 }'))
}
finally {
    Remove-Item -LiteralPath $Scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
