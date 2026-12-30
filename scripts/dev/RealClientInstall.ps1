<#
  The separate Dev install used by Run-RealClient.ps1: its checks, and the making of it.

  A real game run needs an install whose mods are the ones its Dev build was
  made with. Main's install cannot be it: its mods are Vortex's, one set for
  both channels, so putting it on dev left the mods as they were (#9863).
  Patrick chose a separate Dev install, filled by the launcher's Mod
  Organizer 2 path (22 Dec 2026, docs\DECIDED.md). The Get-, Assert- and
  ConvertTo- functions say whether a folder is that install and matches a Dev
  Deployment, throw the reason when it is not, and write nothing.

  New-RealClientInstallFolder is the one that writes: the launcher's part of
  the install, for New-RealClientInstall.ps1. It ends on the same
  Assert-RealClientPlace and Get-RealClientLauncherExe the run uses, so what
  is made and what is accepted are one rule.
#>
#Requires -Version 7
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
    # The launcher's package, which only the making of an install needs.
    $package = @($Manifest.parts.velopack | Where-Object { $_.name -ceq "Thornswood-$version-dev-full.nupkg" -and $_.sha256 -cmatch '^[0-9a-f]{64}$' })
    [pscustomobject]@{
        Tag = $tag; Version = $version; Revision = $rev; ModlistHash = $modlist[0].sha256
        Package = $(if ($package.Count -eq 1) { $package[0].name } else { '' })
        PackageHash = $(if ($package.Count -eq 1) { $package[0].sha256 } else { '' })
    }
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

# The folder a Dev install may be in: a full local path clear of Main's install
# and the shared launcher home ($MainRoot and $MachineHome).
function Assert-RealClientPlace([string]$Root, [string]$MainRoot, [string]$MachineHome) {
    $Root = Get-RealClientPath $Root
    $mainRecord = Join-Path $MachineHome 'install-root.txt'
    $protected = @($MainRoot, $MachineHome)
    if (Test-Path -LiteralPath $mainRecord) {
        $protected += [IO.File]::ReadAllText((Get-RealClientItem $mainRecord)).Trim()
    }
    foreach ($other in $protected) {
        if (Test-RealClientOverlap $Root (Get-RealClientPath $other)) { throw "The Dev install overlaps Main or the shared launcher home: $Root" }
    }
    $Root
}

# The launcher's part of a Dev install: its settings and its own launcher, the
# one of the build $Pin names. This is what New-RealClientInstallFolder makes.
function Get-RealClientLauncherExe([string]$Root, $Pin) {
    $Root = Get-RealClientItem $Root -Directory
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
    $exe
}

# The Dev install's own launcher, once everything about the install holds: its
# place, the launcher's part, and the game folder and mods the launcher put in.
function Get-RealClientLauncher([string]$Root, [string]$MainRoot, [string]$MachineHome, $Pin) {
    $Root = Assert-RealClientPlace $Root $MainRoot $MachineHome
    $exe = Get-RealClientLauncherExe $Root $Pin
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

# ------------------------------------------------------------- the making --

# A folder a new Dev install may be made in: a place the run accepts, not there
# yet, in a folder that is and that no link leads to.
function Assert-RealClientNew([string]$Root, [string]$MainRoot, [string]$MachineHome) {
    $Root = Assert-RealClientPlace $Root $MainRoot $MachineHome
    if (Test-Path -LiteralPath $Root) { throw "$Root is already there. Name a folder that is not, so nothing in use is written over." }
    [void](Get-RealClientItem ([IO.Path]::GetDirectoryName($Root)) -Directory)
    $Root
}

# What the whole install needs free, in bytes, read from the release itself:
# the launcher's package and what it unpacks to, the modlist's archives and
# the files they unpack to, and what the launcher itself asks for its own game
# folder and profile (InstallPlace.Needed). Archives already on this PC and on
# the same drive are linked rather than copied, so it can come out lower.
function Get-RealClientNeed([string]$Package, [string]$Modlist, [string]$InstallPlaceCs) {
    $m = [regex]::Match([IO.File]::ReadAllText($InstallPlaceCs), 'const long Needed = (\d+)L \* 1024 \* 1024 \* 1024;')
    if (-not $m.Success) { throw "InstallPlace.Needed, the room the launcher asks for, could not be read from $InstallPlaceCs." }
    $own = [long]$m.Groups[1].Value * 1GB
    $size = [IO.FileInfo]::new($Package).Length
    $zip = [IO.Compression.ZipFile]::OpenRead($Package)
    try {
        foreach ($e in $zip.Entries) {
            $size += $e.Length
            # The game files go in twice: beside the launcher, and to Payload.
            if ($e.FullName -like 'lib/app/Game/*') { $size += $e.Length }
        }
    } finally { $zip.Dispose() }
    $archives = [long]0; $files = [long]0
    $zip = [IO.Compression.ZipFile]::OpenRead($Modlist)
    try {
        $entry = $zip.GetEntry('modlist')
        if (-not $entry) { throw "$Modlist holds no modlist." }
        $stream = $entry.Open()
        try {
            $doc = [Text.Json.JsonDocument]::Parse($stream)
            try {
                foreach ($a in $doc.RootElement.GetProperty('Archives').EnumerateArray()) { $archives += $a.GetProperty('Size').GetInt64() }
                foreach ($d in $doc.RootElement.GetProperty('Directives').EnumerateArray()) { $files += $d.GetProperty('Size').GetInt64() }
            } finally { $doc.Dispose() }
        } finally { $stream.Dispose() }
    } finally { $zip.Dispose() }
    [pscustomobject]@{ Launcher = $size; Archives = $archives; Mods = $files; Game = $own; Total = $size + $archives + $files + $own }
}

# Makes the folder with only this account, the system and administrators
# allowed in it, as the launcher's own install does (InstallRights.cs, #4699):
# a folder at the root of a drive otherwise lets every account change it.
function New-RealClientRoot([string]$Root) {
    if (-not $IsWindows) { [void][IO.Directory]::CreateDirectory($Root); return }
    $rights = [Security.AccessControl.DirectorySecurity]::new()
    $rights.SetAccessRuleProtection($true, $false)
    foreach ($who in [Security.Principal.WindowsIdentity]::GetCurrent().User,
        [Security.Principal.SecurityIdentifier]::new([Security.Principal.WellKnownSidType]::LocalSystemSid, $null),
        [Security.Principal.SecurityIdentifier]::new([Security.Principal.WellKnownSidType]::BuiltinAdministratorsSid, $null)) {
        $rights.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($who, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
    }
    [IO.FileSystemAclExtensions]::Create([IO.DirectoryInfo]::new($Root), $rights)
}

# Lays out the launcher's part of a Dev install in $Root, a folder that is not
# there yet, from the Dev package and modlist of the build $Pin names. Returns
# its launcher. Starts nothing and downloads nothing. Nothing is written until
# the place, both files' hashes, the programs' signatures and the free space
# hold, and a making that fails after that takes away the folder it made.
# $SignRefusal says why a program is not Thornswood's own, or ''.
function New-RealClientInstallFolder {
    param([string]$Root, [string]$MainRoot, [string]$MachineHome, $Pin, [string]$Package, [string]$Modlist,
        [string]$InstallPlaceCs, [scriptblock]$SignRefusal, [string]$Scratch,
        [scriptblock]$FreeOn = { param($dir) [IO.DriveInfo]::new($dir).AvailableFreeSpace })
    $Root = Assert-RealClientNew $Root $MainRoot $MachineHome
    $parent = [IO.Path]::GetDirectoryName($Root)
    if (-not $Pin.PackageHash) { throw "$($Pin.Tag) lists no full Dev launcher package." }
    foreach ($f in @($Package, $Pin.PackageHash), @($Modlist, $Pin.ModlistHash)) {
        if ((Get-FileHash -LiteralPath $f[0] -Algorithm SHA256).Hash -ne $f[1]) { throw "$($f[0]) is not the file $($Pin.Tag) lists." }
    }
    $need = Get-RealClientNeed $Package $Modlist $InstallPlaceCs
    $free = [long](& $FreeOn $parent)
    $gib = { param($n) ($n / 1GB).ToString('0.0', [Globalization.CultureInfo]::InvariantCulture) + ' GiB' }
    Write-Host ("$Root needs $(& $gib $need.Total) free, and there is $(& $gib $free): launcher and Thornswood's files $(& $gib $need.Launcher), " +
        "mod archives $(& $gib $need.Archives), mods $(& $gib $need.Mods), own game folder and profile $(& $gib $need.Game).")
    if ($free -lt $need.Total) { throw "Not enough room for $Root. Nothing was written." }

    $launcherHome = Join-Path $Root 'Launcher'
    $profileDir = Join-Path $Root 'Profile'
    $zip = [IO.Compression.ZipFile]::OpenRead($Package)
    $made = $false; $whole = $false
    try {
        # Where each file goes: Velopack's own portable layout (Squirrel.exe is
        # Update.exe, the stub the launcher's starter), and what the install
        # window puts in Profile (InstallSteps.cs, CopyPayload and Settings).
        $plan = foreach ($e in $zip.Entries) {
            # NuGet writes a name escaped, a space as %20 (VeloPackage.cs).
            $name = [Uri]::UnescapeDataString($e.FullName.Replace('\', '/'))
            if ($name.EndsWith('/') -or -not $name.StartsWith('lib/app/', [StringComparison]::OrdinalIgnoreCase)) { continue }
            $rel = $name.Substring(8)
            if ($rel -match '(^|/)\.{1,2}(/|$)|^/|:|\\') { throw "The package carries $name, which is no path inside it." }
            $to = if ($rel -eq 'Squirrel.exe') { 'Launcher/Update.exe' }
                elseif ($rel -match '^([^/]+)_ExecutionStub\.exe$') { 'Launcher/' + $Matches[1] + '.exe' }
                else { 'Launcher/current/' + $rel }
            [pscustomobject]@{ Entry = $e; To = $to }
            if ($rel -like 'Game/*') { [pscustomobject]@{ Entry = $e; To = 'Profile/Payload/' + $rel.Substring(5) } }
            elseif ($rel -like 'profile/*') {
                $leaf = $rel.Substring(8)
                [pscustomobject]@{ Entry = $e; To = 'Profile/Default/' + $leaf }
                if ($leaf -like '*.ini') { [pscustomobject]@{ Entry = $e; To = 'Profile/MyGames/' + $leaf } }
                if ($leaf -like '*.txt') { [pscustomobject]@{ Entry = $e; To = 'Profile/LocalAppData/' + $leaf } }
            }
        }
        # Without Payload the launcher takes the Steam copy for its game folder
        # and writes there (Paths.Init), so a package with no game files is no
        # install.
        if (-not @($plan | Where-Object { $_.To -like 'Profile/Payload/*' }).Count) { throw "The package of $($Pin.Tag) carries no game files." }
        # Every program but the game files, as the launcher holds an update of
        # itself (VeloPackage.cs).
        foreach ($p in @($plan | Where-Object { $_.To -match '^Launcher/(?!current/Game/).*\.(exe|dll)$' })) {
            [void][IO.Directory]::CreateDirectory($Scratch)
            $try = Join-Path $Scratch ([guid]::NewGuid().ToString('N') + [IO.Path]::GetExtension($p.To))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($p.Entry, $try)
            try { $why = [string](& $SignRefusal $try) } finally { Remove-Item -LiteralPath $try -Force }
            if ($why) { throw "$($p.To) of $($Pin.Tag) is not taken: $why" }
        }

        New-RealClientRoot $Root
        $made = $true
        foreach ($p in $plan) {
            $dest = Join-Path $Root $p.To
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($p.Entry, $dest)
        }
        $utf8 = [Text.UTF8Encoding]::new($false)
        # The package Velopack makes the next update's delta from, under the
        # name its own setup gives it.
        [void][IO.Directory]::CreateDirectory((Join-Path $launcherHome 'packages'))
        [IO.File]::Copy($Package, (Join-Path $launcherHome "packages/Thornswood-$($Pin.Version)-full.nupkg"))
        # Portable: an update of this launcher then leaves Windows' uninstall
        # entry and shortcuts, which are Main's launcher's, as they are.
        [IO.File]::WriteAllText((Join-Path $launcherHome '.portable'), '', $utf8)
        foreach ($d in 'MyGames/Saves', 'LocalAppData', 'Default') { [void][IO.Directory]::CreateDirectory((Join-Path $profileDir $d)) }
        # The mods folder is there from the first start, so the launcher never
        # makes this install's game folder from Vortex's mods, which are Main's
        # (OwnGame.FromMods).
        [void][IO.Directory]::CreateDirectory((Join-Path $Root 'Mods/mods'))
        $cfg = [IO.File]::ReadAllText((Join-Path $launcherHome 'current/config.json')) | ConvertFrom-Json -AsHashtable
        $cfg['UpdateBranch'] = 'dev'
        $cfg['MakeOwnGame'] = $true
        [IO.File]::WriteAllText((Join-Path $Root 'config.json'), ($cfg | ConvertTo-Json), $utf8)
        # Last: the launcher takes the folder for its install by this record
        # (InstallPlace.Recorded). Without it the first start opens the install
        # window, which begins on the install already on the PC, Main's.
        [IO.File]::WriteAllText((Join-Path $launcherHome 'install-root.txt'), $Root + "`r`n", $utf8)
        $exe = Get-RealClientLauncherExe $Root $Pin
        $whole = $true
        $exe
    } finally {
        $zip.Dispose()
        if ($made -and -not $whole) { Remove-Item -LiteralPath $Root -Recurse -Force }
    }
}
