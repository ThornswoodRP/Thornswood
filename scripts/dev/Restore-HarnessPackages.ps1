<#
  Restore-HarnessPackages.ps1

      pwsh -NoProfile -File scripts/dev/Restore-HarnessPackages.ps1

  Puts every NuGet package the harnesses' .NET builds use into NuGet's
  package folder before any harness runs, once, for the gate's shares and the
  nightly's (#9014). scripts\dev\Install-HarnessTools.ps1 runs it.

  WHY. Every harness that builds .NET code (tests\Launcher-Csc.ps1's
  Build-LauncherProject and Build-LauncherCode, the headless window that
  launcher\tests\test-4693-setup-reader.ps1 and test-window-starts.ps1
  build, and the rest) restored its packages from nuget.org inside its own
  300 s clock, several at once, into a package folder that starts empty on
  every runner. NuGet downloads each package once, under a lock on it, and
  every other build that needs that package waits for the download. On
  13 Dec 2026 (run 49172923544, Linux share 4 of 5) that runner's downloads
  were slow from the start (its .NET SDK took 84 s to set up, usually 8), every
  launcher harness that started with it ran 5 to 13 times its usual time,
  and test-4693's build of the headless window sat waiting until its clock
  killed it at 300 s. test-window-starts, which builds the same window and
  had started a minute before, built it about a minute after that kill.
  Restored here, before the clocks and once, every harness build finds its
  packages in the folder and downloads nothing.

  WHAT. Each .csproj git tracks, as it is, and the launcher's project once
  more in the shape Build-LauncherCode builds it: the launcher's packages for
  this machine's runtime, framework-dependent. A project with a
  packages.lock.json restores in locked mode, as its own harnesses and the
  release restore it, so this never rewrites a lock file. Each restore keeps
  its scratch under -Scratch (RUNNER_TEMP on a runner), never beside the
  sources, where launcher\app's would be an untracked folder in the checkout,
  and runs with --disable-build-servers, as the harnesses build, so nothing
  it starts outlives it.

  Fails, naming the project and printing what dotnet said, when a restore
  fails: a share whose packages are not there would only fail later, inside
  a harness's clock, for the same reason.
#>
[CmdletBinding()]
param(
    # The dotnet to restore with. The SDK setup-dotnet put on PATH.
    [string]$Dotnet = 'dotnet',
    # Where each restore keeps its scratch. A runner's own folder, which the
    # runner empties after the job (#4264).
    [string]$Scratch = $env:RUNNER_TEMP
)
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if (-not $Scratch) { Write-Host '::error::RUNNER_TEMP is not set and no -Scratch was given: this restores for a CI runner''s harnesses only'; exit 1 }

$tracked = [string[]]@(& git -C $Repo ls-files -- '*.csproj')
if ($LASTEXITCODE -ne 0 -or -not $tracked.Count) { Write-Host '::error::git listed no .csproj to restore'; exit 1 }
[Array]::Sort($tracked, [StringComparer]::Ordinal)

$launcher = 'launcher/app/Thornswood.csproj'
$restores = @(foreach ($p in $tracked) { [pscustomobject]@{ Project = $p; Properties = @() } })
# Build-LauncherCode (tests\Launcher-Csc.ps1) writes its own project with the
# launcher's packages, this machine's RuntimeIdentifier and SelfContained
# false, and no PublishAot, so its restore asks for this machine's assets of
# them, which the launcher's own win-x64 restore does not fetch.
if ($tracked -ccontains $launcher) {
    $restores += [pscustomobject]@{
        Project    = $launcher
        Properties = @(('-p:RuntimeIdentifier=' + [Runtime.InteropServices.RuntimeInformation]::RuntimeIdentifier), '-p:SelfContained=false', '-p:PublishAot=false')
    }
}

$work = Join-Path $Scratch 'harness-restore'
$sep = [IO.Path]::DirectorySeparatorChar
$n = 0
foreach ($r in $restores) {
    $n++
    $path = Join-Path $Repo $r.Project
    $obj = (Join-Path $work ([string]$n)) + $sep
    # One list, splatted, so each property reaches dotnet as an argument of
    # its own; a project with a packages.lock.json restores in locked mode,
    # so the restore never rewrites it.
    $argv = [Collections.Generic.List[string]]::new()
    $argv.AddRange([string[]]@('restore', $path))
    $argv.AddRange([string[]]@($r.Properties))
    $argv.Add('-p:BaseIntermediateOutputPath=' + $obj)
    if (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $path) 'packages.lock.json')) { $argv.Add('--locked-mode') }
    $argv.AddRange([string[]]@('--disable-build-servers', '-nologo', '-v:q'))
    $what = $r.Project + $(if ($r.Properties.Count) { ' (' + ($r.Properties -join ' ') + ')' } else { '' })
    $said = & $Dotnet @argv 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) {
        Write-Host ('::error::could not restore ' + $what + ', so the harnesses that build it would download inside their clocks')
        Write-Host $said.Trim()
        exit 1
    }
    Write-Host ('restored ' + $what)
}
Write-Host ('every package the harnesses build with is in NuGet''s folder (' + $restores.Count + ' restores)')
