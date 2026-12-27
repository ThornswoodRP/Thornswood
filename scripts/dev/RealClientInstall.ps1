<#
  Read-only checks for the separate Dev install used by Run-RealClient.ps1.

  A real game run needs an install whose mods are the ones its Dev build was
  made with. Main's install cannot be it: its mods are Vortex's, one set for
  both channels, so putting it on dev left the mods as they were (#9863).
  Patrick chose a separate Dev install, filled by the launcher's Mod
  Organizer 2 path (22 Dec 2026, docs\DECIDED.md). These functions say
  whether a folder is that install and matches a Dev Deployment, and throw
  the reason when it is not. They write nothing.
#>
function Get-RealClientPath([string]$Path) {
    if (-not [IO.Path]::IsPathFullyQualified($Path) -or ($IsWindows -and $Path -notmatch '^[A-Za-z]:[\\/]')) {
        throw "Name a separate Dev install using a full local path, not an alias: $Path"
    }
    $full = [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetFullPath($Path))
    if ($IsWindows -and $full.Substring(2) -match '[:~]|[. ](?:[\\/]|$)') { throw "Not a plain Dev install path: $Path" }
    $full
}

function Test-RealClientOverlap([string]$A, [string]$B) {
    $cmp = [StringComparison]::OrdinalIgnoreCase
    $sep = [IO.Path]::DirectorySeparatorChar
    $A.Equals($B, $cmp) -or $A.StartsWith($B.TrimEnd($sep) + $sep, $cmp) -or $B.StartsWith($A.TrimEnd($sep) + $sep, $cmp)
}

# Do not follow a junction or symlink into Main (or into Steam) even if the
# path that names it is lexically inside the Dev root.
function Get-RealClientItem([string]$Path, [switch]$Directory) {
    $full = Get-RealClientPath $Path
    for ($p = $full; $p; $p = [IO.Path]::GetDirectoryName($p)) {
        $item = Get-Item -LiteralPath $p -Force -ErrorAction Stop
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "The Dev run cannot use a linked path: $p" }
        if ($p -eq $full -and $item.PSIsContainer -ne $Directory.IsPresent) { throw "Not the expected file or folder: $full" }
    }
    $full
}

# What a run must match: the build, collection revision and modlist of the
# Release the Deployment names. collectionRevision is the revision the build
# was made with; devCollection.revision is the Dev collection's own number on
# Nexus, which counts differently and is never compared here.
function ConvertTo-RealClientPin($Deployment, $Manifest, [string]$Repo) {
    $tag = [string]$Deployment.payload.release
    $version = $tag -replace '^build-', ''
    if ($Deployment.environment -cne 'Dev' -or $tag -cnotmatch '^build-1\.3\.[0-9]+$' -or
        [string]$Deployment.sha -cnotmatch '^[0-9a-f]{40}$' -or $Manifest.schema -ne 1 -or
        $Manifest.repo -cne $Repo -or $Manifest.tag -cne $tag -or $Manifest.commit -cne $Deployment.sha -or
        $Manifest.version -cne $version) {
        throw 'The release manifest does not name the exact Dev Deployment and launcher build.'
    }
    $rev = 0
    if ([string]$Manifest.collectionRevision -cnotmatch '^[1-9][0-9]*$' -or
        -not [int]::TryParse([string]$Manifest.collectionRevision, [ref]$rev)) {
        throw "$tag has no positive collection revision."
    }
    $modlist = @($Manifest.parts.modlist | Where-Object { $_.name -ceq 'collection-modlist.wabbajack' })
    if ($modlist.Count -ne 1 -or $modlist[0].sha256 -cnotmatch '^[0-9a-f]{64}$') { throw "$tag has no exact Mod Organizer 2 modlist in its release manifest." }
    [pscustomobject]@{ Tag = $tag; Version = $version; Revision = $rev; ModlistHash = $modlist[0].sha256 }
}

function Get-RealClientDeployment([string]$Repo, [string]$Id) {
    if ($Id -and $Id -notmatch '^[1-9][0-9]*$') { throw 'Name the numeric Dev Deployment ID.' }
    $path = if ($Id) { "deployments/$Id" } else { 'deployments?environment=Dev&per_page=1' }
    $dep = gh api "repos/$Repo/$path" | ConvertFrom-Json | Select-Object -First 1
    if ($LASTEXITCODE -ne 0 -or -not $dep -or $dep.environment -cne 'Dev' -or ($Id -and [string]$dep.id -ne $Id)) { throw 'Could not read the requested Dev Deployment.' }
    $status = gh api "repos/$Repo/deployments/$($dep.id)/statuses?per_page=1" | ConvertFrom-Json | Select-Object -First 1
    if ($LASTEXITCODE -ne 0 -or $status.state -cne 'success') { throw "Dev Deployment $($dep.id) has not succeeded." }
    $dep
}

function Get-RealClientPin([string]$Repo, $Dep) {
    $tag = [string]$Dep.payload.release
    if ($tag -cnotmatch '^build-1\.3\.[0-9]+$') { throw 'The Dev Deployment names no build Release.' }
    $rel = gh api "repos/$Repo/releases/tags/$tag" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or -not $rel -or $rel.draft -ne $false -or $rel.tag_name -cne $tag) { throw "No published Release for $tag." }
    $asset = @($rel.assets | Where-Object { $_.name -ceq 'manifest.json' -and $_.state -ceq 'uploaded' })
    if ($asset.Count -ne 1 -or [string]$asset[0].id -notmatch '^[1-9][0-9]*$') { throw "$tag has no release manifest." }
    $manifest = gh api "repos/$Repo/releases/assets/$($asset[0].id)" -H 'Accept: application/octet-stream' | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or -not $manifest) { throw "Could not read the release manifest of $tag." }
    ConvertTo-RealClientPin $Dep $manifest $Repo
}

# The Dev install's own launcher, once everything about the install holds.
# $MainRoot and $MachineHome are Main's install and the shared launcher home.
function Get-RealClientLauncher([string]$Root, [string]$MainRoot, [string]$MachineHome, $Pin) {
    $Root = Get-RealClientPath $Root
    $mainRecord = Join-Path $MachineHome 'install-root.txt'
    $protected = @($MainRoot, $MachineHome)
    if (Test-Path -LiteralPath $mainRecord) {
        $protected += [IO.File]::ReadAllText((Get-RealClientItem $mainRecord)).Trim()
    }
    foreach ($other in $protected) {
        if (Test-RealClientOverlap $Root (Get-RealClientPath $other)) { throw "The Dev install overlaps Main or the shared launcher home: $Root" }
    }
    [void](Get-RealClientItem $Root -Directory)
    $cfg = Get-Content -LiteralPath (Get-RealClientItem (Join-Path $Root 'config.json')) -Raw | ConvertFrom-Json
    if ($cfg.Channel -cne 'dev' -or $cfg.UpdateBranch -cne 'dev' -or [string]$cfg.ServerPort -cne '7787' -or
        $cfg.MakeOwnGame -ne $true -or $cfg.VortexGame) { throw "$Root is not configured for Dev with its own game folder and no Vortex source." }
    # Voice has a server for each channel too. The address is read as
    # DevBuild.DevVoiceUrl reads it: empty gives the launcher Dev's own, and
    # Dev's ends in -dev, whatever slashes follow. With Main's here the game
    # joins the Dev server and talks on Main's voice service.
    $voice = ([string]$cfg.VoiceUrl).Trim().TrimEnd('/')
    if ([string]$cfg.VoicePort -cne '7789' -or ($voice -and -not $voice.EndsWith('-dev', [StringComparison]::OrdinalIgnoreCase))) {
        throw "$Root is not set to Dev's voice service: VoicePort must be 7789 and VoiceUrl empty or Dev's own (found '$($cfg.VoicePort)' '$($cfg.VoiceUrl)')."
    }
    # Not $home: PowerShell keeps that name for the account's own folder.
    $launcherHome = Join-Path $Root 'Launcher'
    $target = [IO.File]::ReadAllText((Get-RealClientItem (Join-Path $launcherHome 'install-root.txt'))).Trim()
    if (-not $Root.Equals((Get-RealClientPath $target), [StringComparison]::OrdinalIgnoreCase)) {
        throw "The dedicated launcher's install-root.txt does not point back to $Root."
    }
    [void](Get-RealClientItem (Join-Path $launcherHome 'Update.exe'))
    $exe = Get-RealClientItem (Join-Path $launcherHome 'current/Thornswood.exe')
    $sq = [IO.File]::ReadAllText((Get-RealClientItem (Join-Path $launcherHome 'current/sq.version')))
    $ch = [regex]::Match($sq, '<channel>\s*([^<\s]+)\s*</channel>').Groups[1].Value
    $version = [regex]::Match($sq, '<version>\s*([^<\s]+)\s*</version>').Groups[1].Value
    if ($ch -cne 'dev' -or $version -cne $Pin.Version) { throw "$Root is not the Dev launcher of $($Pin.Tag) (found '$ch' '$version')." }
    [void](Get-RealClientItem (Join-Path $Root 'Game/SkyrimSE.exe'))
    [void](Get-RealClientItem (Join-Path $Root 'Profile/OwnGame/files.txt'))
    $mods = Join-Path $Root 'Mods'
    $recPath = Get-RealClientItem (Join-Path $mods 'thornswood-deployment.txt')
    $lines = [IO.File]::ReadAllLines($recPath)
    $header = [regex]::Match([string]($lines | Select-Object -First 1), '^modlist=([0-9a-f]{64}) revision=([1-9][0-9]*)$')
    if ($lines.Count -lt 2 -or -not $header.Success) { throw "$Root has no complete Mod Organizer 2 record." }
    if ($header.Groups[2].Value -cne [string]$Pin.Revision) {
        throw "Mod Organizer 2 has revision $($header.Groups[2].Value), expected $($Pin.Revision) for $($Pin.Tag)."
    }
    $list = Get-RealClientItem (Join-Path $mods 'collection-modlist.wabbajack')
    if ($header.Groups[1].Value -cne $Pin.ModlistHash -or
        (Get-FileHash -LiteralPath $list -Algorithm SHA256).Hash -ne $Pin.ModlistHash) {
        throw "The installed Mod Organizer 2 modlist does not match the Dev release $($Pin.Tag)."
    }
    [void](Get-RealClientItem (Join-Path $mods 'profiles/Thornswood/modlist.txt'))
    [void](Get-RealClientItem (Join-Path $mods 'mods') -Directory)
    # An interrupted revision change leaves a last or partial record; a
    # complete run of ModlistSetup moves its record into place and clears it.
    foreach ($left in 'thornswood-deployment-last.txt', 'thornswood-deployment.txt.part') {
        if (Test-Path -LiteralPath (Join-Path $mods $left)) { throw "$Root has an unfinished Mod Organizer 2 install ($left)." }
    }
    $exe
}
