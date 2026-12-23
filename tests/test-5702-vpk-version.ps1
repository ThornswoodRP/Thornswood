<#
  test-5702-vpk-version.ps1

      pwsh -NoProfile -File .\tests\test-5702-vpk-version.ps1

  Issue #5702. The launcher ships the Velopack library its project names
  (launcher\app\Thornswood.csproj), and every release is packed by the vpk
  command line at VPK_VERSION in .github\actions\build-release\action.yml. The two
  must be the same version: the project says so, and a package made by one
  vpk is read by the library of another. Nothing held them together, and
  Dependabot moves the NuGet package alone, since it cannot change a
  workflow file, so its Velopack bump would merge with the release still
  packing with the old vpk.

  This reads both from the repository and fails when they differ, so a
  Velopack bump on the pull request gate stays red until VPK_VERSION moves
  with it, in the same pull request. It holds that:

    1. the launcher's project names one Velopack version;
    2. .github/actions/build-release sets VPK_VERSION once, to a version;
    3. the two are the same;
    4. the comparison itself: the same version reads as the same, and a
       package one step ahead of the vpk, or the vpk one step ahead of the
       package, reads as different, naming both.

  Reads only the repository.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# The Velopack versions a project names, as PackageReference lines.
function Get-PackageVersions([string]$projectText) {
    $x = [xml]$projectText
    return @($x.SelectNodes('//ItemGroup/PackageReference') | Where-Object { $_.Include -eq 'Velopack' } | ForEach-Object { [string]$_.Version })
}

# Every VPK_VERSION a workflow sets.
function Get-VpkVersions([string]$workflowText) {
    return @([regex]::Matches($workflowText, "(?m)^\s*VPK_VERSION:\s*'?([^'\s#]+)'?") | ForEach-Object { $_.Groups[1].Value })
}

# Null when the two agree, or a line naming both.
function Compare-VelopackVersions([string]$package, [string]$vpk) {
    if ($package -eq $vpk) { return $null }
    return "the launcher ships Velopack $package and releases are packed with vpk $vpk"
}

$projectPath = [IO.Path]::Combine($Repo, 'launcher', 'app', 'Thornswood.csproj')
$actionPath = [IO.Path]::Combine($Repo, '.github', 'actions', 'build-release', 'action.yml')
$package = @(Get-PackageVersions ([IO.File]::ReadAllText($projectPath)))
$vpk = @(Get-VpkVersions ([IO.File]::ReadAllText($actionPath)))

Yes "1. launcher\app\Thornswood.csproj names one Velopack version ($($package -join ', '))" ($package.Count -eq 1 -and $package[0] -match '^\d+\.\d+\.\d+$')
Yes "2. .github/actions/build-release sets VPK_VERSION once, to a version ($($vpk -join ', '))" ($vpk.Count -eq 1 -and $vpk[0] -match '^\d+\.\d+\.\d+$')
if ($package.Count -eq 1 -and $vpk.Count -eq 1) {
    $differ = Compare-VelopackVersions $package[0] $vpk[0]
    if ($differ) { Write-Host "      $differ. Move VPK_VERSION in .github\actions\build-release\action.yml in the same pull request." }
    Yes "3. the Velopack the launcher ships is the vpk that packs it ($($package[0]))" ($null -eq $differ)
} else {
    Yes '3. the Velopack the launcher ships is the vpk that packs it' $false
}

$same = Compare-VelopackVersions '1.2.161' '1.2.161'
$ahead = Compare-VelopackVersions '1.2.162' '1.2.161'
$behind = Compare-VelopackVersions '1.2.161' '1.2.162'
Yes '4. the same version reads as the same' ($null -eq $same)
Yes '   a package bump the vpk did not follow reads as different, naming both' ($ahead -match 'Velopack 1\.2\.162' -and $ahead -match 'vpk 1\.2\.161')
Yes '   and a vpk bump the package did not follow too' ($behind -match 'Velopack 1\.2\.161' -and $behind -match 'vpk 1\.2\.162')
$two = @(Get-VpkVersions "env:`n  VPK_VERSION: '1.2.161'`njobs:`n  x:`n    env:`n      VPK_VERSION: 1.2.162 # other`n")
Yes '   and a workflow that sets VPK_VERSION twice is read as two' ($two.Count -eq 2 -and $two[1] -eq '1.2.162')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
