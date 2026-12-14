# Version-only paths: no launcher build, Nexus request, or deploy.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$release = Join-Path $repo 'scripts/release'
$fail = 0
$pass = 0
function Yes($what, $ok) {
    if ($ok) { Write-Host "PASS  $what"; $script:pass++ }
    else { Write-Host "FAIL  $what"; $script:fail++ }
}
foreach ($name in 'Nexus', 'BuildStamp', 'Build-Launcher') {
    $source = Get-Content -LiteralPath (Join-Path $release "$name.ps1") -Raw
    Yes "$name does not use the source identifier as a version" ($source -notmatch 'Get-LauncherVersion|LauncherVersion\.ps1')
}
. (Join-Path $release 'Nexus.ps1')
try { $appVersion = Get-NexusAppVersion } catch { $appVersion = $_.Exception.Message }
Yes 'Nexus identifies the unversioned script client' ($appVersion -ceq '0.0.0')
foreach ($name in 'Nexus', 'NexusPublished') {
    $source = Get-Content -LiteralPath (Join-Path $release "$name.ps1") -Raw
    Yes "$name includes the client version header" ($source.Contains("'Application-Version', (Get-NexusAppVersion)"))
}
$builder = Get-Content -LiteralPath (Join-Path $release 'Build-Launcher.ps1') -Raw
$block = [regex]::Match($builder, '(?ms)^if \(-not \$Version\).*?(?=^if \(\$Version -notmatch)').Value
Yes 'the build resolves its default before validating it' ([bool]$block)
if ($block) {
    # Only run the version selection, not the build script. The old block's
    # lookup may fail on a shallow checkout, which also fails the fallback check.
    . (Join-Path $release 'LauncherVersion.ps1')
    function Die($message) { throw $message }
    $Here = $release
    $select = [scriptblock]::Create($block + "`n" + '$Version')
    $Version = ''
    try { $default = & $select } catch { $default = $_.Exception.Message }
    Yes 'an unnumbered hand build uses the existing bare-build marker' ($default -ceq '0.0.0')
    $Version = '1.3.73'
    Yes 'an explicit release version passes through to the compiler' ((& $select) -ceq $Version -and $builder.Contains('"-p:Version=$Version"'))
}
. (Join-Path $release 'BuildStamp.ps1')
$tmp = [IO.Directory]::CreateTempSubdirectory('tw-version-callers-').FullName
try {
    [IO.File]::WriteAllText((Join-Path $tmp 'version.json'), '{"launcherVersion":"1.3.73"}')
    $stamp = New-ThornswoodBuildStamp -Gamemode $PSCommandPath -Channel dev -RepoDir $repo -FeedDir $tmp -Artifact @{ Short = 'fixture' }
    Yes 'the stamp leaves the unbuilt launcher version empty' ($stamp.launcherVersion -ceq '')
    Yes 'the stamp keeps separately observed feed metadata' ($stamp.feedVersion -ceq '1.3.73')
    $summary = Format-ThornswoodBuildStamp $stamp
    Yes 'the deploy summary labels the feed number without implying a launcher build' ($summary -match ', feed 1\.3\.73, gamemode ' -and $summary -notmatch ', launcher ')
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force
}
$workflow = Get-Content -LiteralPath (Join-Path $repo '.github/workflows/merge-release.yml') -Raw
Yes 'the merge workflow still compares the source identifier' ($workflow.Contains('Test-MergeReleaseVelopack -LauncherVersion $ver') -and $workflow.Contains('$ver = Get-LauncherVersion -RepoDir .'))
Yes 'the merge workflow builds with the allocated package number' ($workflow.Contains('VERSION: ${{ steps.names.outputs.velopack }}') -and $workflow.Contains('-NoSign -NoPause -Version $env:VERSION'))
Write-Host "$pass passed, $fail failed"
exit ([int]($fail -ne 0))
