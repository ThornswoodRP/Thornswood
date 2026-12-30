<#
  Lays out the separate Dev install Run-RealClient.ps1 needs, up to its first start (#9863).

      pwsh scripts\dev\New-RealClientInstall.ps1 -Root <new folder> [-Deployment <id>]

  WHY. A real game run refuses Main's install and asks for a Dev install of
  its own, and nothing made one. Thornswood's setup is not the way: Velopack's
  Setup.exe can be given another folder, but it also writes the uninstall
  entry and the shortcuts Main's launcher has, and starts the launcher, whose
  install window begins on the install already on the PC, Main's.

  WHAT IT DOES. It takes the modlist of the build Dev runs (or of
  -Deployment) and the full package that built its launcher. It holds both
  to their signed records and the programs to Thornswood's signature, says how
  much room the whole install needs, and makes -Root with its own launcher,
  settings and game files in it. RealClientInstall.ps1 has the making and the
  checks of the run, so both go by one rule.

  WHAT IT DOES NOT. It starts no launcher and no game, installs no mods, and
  touches nothing of Vortex's, Steam's or Main's. The game folder and the mods
  come from this install's own launcher afterwards:
  tests\real-client\README.md, "Making the Dev install".

  It refuses a folder that is already there, Main's install, the shared
  launcher home, and anything inside or around those.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    # A folder that is not there yet, on the drive Steam keeps Skyrim on.
    [Parameter(Mandatory = $true)][string]$Root,
    # The Dev Deployment whose build it is. Left out, the newest.
    [string]$Deployment = '',
    [string]$Repo = 'ThornswoodRP/Thornswood'
)

$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'New-RealClientInstall.ps1 makes a Windows install, so it runs on Windows only.' }
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$release = Join-Path $repoRoot 'scripts\release'
$where = Join-Path $release 'Where.ps1'
. (Join-Path $PSScriptRoot 'RealClientInstall.ps1')

$mainRoot = & $where Install
$machineHome = & $where MachineData
# Before anything is downloaded; New-RealClientInstallFolder asks again.
$Root = Assert-RealClientNew $Root $mainRoot $machineHome

$pin = Get-RealClientPin $Repo (Get-RealClientDeployment $Repo $Deployment)
if (-not $pin.Package) { throw "$($pin.Tag) lists no full Dev launcher package." }
$signer = Get-ExpectedSignerFragment -RepoRoot $repoRoot
$scratch = & (Join-Path $release 'Get-ScratchDir.ps1') ('real-client-install-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratch)
try {
    $modlist = 'collection-modlist.wabbajack'
    gh release download $pin.PackageTag --repo $Repo -p $pin.Package -D $scratch
    if ($LASTEXITCODE -ne 0) { throw "The launcher package of $($pin.PackageTag) could not be downloaded." }
    gh release download $pin.Tag --repo $Repo -p $modlist -D $scratch
    if ($LASTEXITCODE -ne 0) { throw "The modlist of $($pin.Tag) could not be downloaded." }
    $exe = New-RealClientInstallFolder -Root $Root -MainRoot $mainRoot -MachineHome $machineHome -Pin $pin `
        -Package (Join-Path $scratch $pin.Package) -Modlist (Join-Path $scratch $modlist) -Scratch $scratch `
        -InstallPlaceCs (Join-Path $repoRoot 'launcher\app\InstallPlace.cs') `
        -SignRefusal { param($file) Get-PublishSignRefusal -Path $file -ExpectedSigner $signer }
} finally { Remove-Item -LiteralPath $scratch -Recurse -Force }
Write-Host "$Root has Dev launcher $($pin.PackageVersion) for $($pin.Tag). Nothing was started. Its mods and game folder come next, from this launcher:"
Write-Host "  $exe"
Write-Host '  The steps are in tests\real-client\README.md, "Making the Dev install", from step 2.'
