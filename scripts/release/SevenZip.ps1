<#
  SevenZip.ps1

  Where this machine's 7-Zip is, by one rule for every script (#4424), and
  whether it is new enough to unpack a downloaded archive (#4479).
  Dot-sourced by Nexus.ps1 (so every Nexus script), scripts\mods\LoadOrder.ps1
  (Check-CollectionRules), Get-SevenZip.ps1 and the retired Add scripts in
  scripts\oneoff. Until #4424 Nexus.ps1 and LoadOrder.ps1 each had a list of
  their own and the Add scripts a third, so one machine could unpack a
  collection revision with the Nexus scripts while Check-CollectionRules said
  it had no 7-Zip.

  Get-SevenZipPlace gives the first of these that is there, or '':
    1. 7-Zip installed: Program Files, Program Files (x86), then the per-user
       Programs folder.
    2. Vortex's own 7z.exe: under Program Files, then the per-user Programs
       folder. A machine with Vortex on it has one.
    3. Off Windows, 7-Zip's own Linux build where Get-SevenZip.ps1 puts it
       (Get-SevenZipOwnBuild): Ubuntu's 7z cannot unpack RAR (#2969).
    4. On PATH: 7zz, 7z, 7za, in that order, so 7-Zip's own build comes
       before a distribution's 7z.
  It only looks: nothing is fetched or installed.

  Find-SevenZip, which every script that needs 7-Zip calls, goes down the
  same places in the same order and gives the first that says it is 25.01
  or later, or '' (#4479). Every archive the scripts unpack came from Nexus
  or a mod author, and 7-Zip before 25.00 can be made to write outside the
  folder it unpacks to by symbolic links in a crafted zip (CVE-2025-11001,
  CVE-2025-11002); 25.01 handles links more strictly again (CVE-2025-55188).
  So an older copy (a stale PATH entry, an old Vortex, a distribution's 7z)
  is passed over, never run on an archive, and so is one that does not say
  its version. Its version is what it prints on its first lines when run
  with nothing after it: "7-Zip 25.01 (x64)" from the Windows build,
  "7-Zip (z) 25.01" from 7zz, "7-Zip (a) 23.01" from 7za, "7-Zip [64] 16.02"
  from p7zip.

  Get-SevenZipLooked says the same places in words, for a script's "no
  7-Zip" message, and after them each 7-Zip the last Find-SevenZip passed
  over, with its version and how to put 25.01 or later in its place.
#>

# 7-Zip's own Linux build: the version, where it is fetched from and its
# sha256 (read on 21 Oct 2026 from 7-zip.org and from the same release on
# 7-Zip's GitHub, ip7z/7zip tag 25.01), and where Get-SevenZip.ps1 puts it:
# $XDG_DATA_HOME/thornswood/7zip-<version>/7zz, or ~/.local/share when
# XDG_DATA_HOME is not set. Path is '' when neither is there.
function Get-SevenZipOwnBuild {
    $version = '25.01'
    $data = if ($env:XDG_DATA_HOME) { $env:XDG_DATA_HOME } elseif ($HOME) { Join-Path (Join-Path $HOME '.local') 'share' } else { '' }
    $dir = if ($data) { Join-Path (Join-Path $data 'thornswood') ('7zip-' + $version) } else { '' }
    return [pscustomobject]@{
        Version = $version
        Url     = 'https://www.7-zip.org/a/7z2501-linux-x64.tar.xz'
        Sha256  = '4ca3b7c6f2f67866b92622818b58233dc70367be2f36b498eb0bdeaaa44b53f4'
        Dir     = $dir
        Path    = $(if ($dir) { Join-Path $dir '7zz' } else { '' })
    }
}

function Get-SevenZipSpots {
    $spots = New-Object Collections.Generic.List[string]
    $pf = $env:ProgramFiles; $pf86 = ${env:ProgramFiles(x86)}; $local = $env:LOCALAPPDATA
    if ($pf) { [void]$spots.Add((Join-Path (Join-Path $pf '7-Zip') '7z.exe')) }
    if ($pf86) { [void]$spots.Add((Join-Path (Join-Path $pf86 '7-Zip') '7z.exe')) }
    if ($local) { [void]$spots.Add((Join-Path (Join-Path (Join-Path $local 'Programs') '7-Zip') '7z.exe')) }
    if ($pf) { [void]$spots.Add((Join-Path (Join-Path (Join-Path (Join-Path $pf 'Black Tree Gaming Ltd') 'Vortex') 'resources') '7z.exe')) }
    if ($local) { [void]$spots.Add((Join-Path (Join-Path (Join-Path (Join-Path $local 'Programs') 'Vortex') 'resources') '7z.exe')) }
    if (-not $IsWindows) { $own = (Get-SevenZipOwnBuild).Path; if ($own) { [void]$spots.Add($own) } }
    return $spots
}

# Every 7-Zip on this machine, in the order of the rule above.
function Get-SevenZipFound {
    $found = New-Object Collections.Generic.List[string]
    foreach ($p in (Get-SevenZipSpots)) { if (Test-Path -LiteralPath $p -PathType Leaf) { [void]$found.Add($p) } }
    foreach ($n in '7zz', '7z', '7za') {
        $c = @(Get-Command $n -CommandType Application -ErrorAction SilentlyContinue) | Select-Object -First 1
        if ($c -and -not $found.Contains($c.Source)) { [void]$found.Add($c.Source) }
    }
    return $found
}

# The first 7-Zip by the rule, whatever its version (test-4424 holds the
# rule with stand-ins that print nothing).
function Get-SevenZipPlace {
    foreach ($p in (Get-SevenZipFound)) { return $p }
    return ''
}

# The oldest 7-Zip the scripts unpack with (#4479), as 7-Zip writes it.
function Get-SevenZipOldest { return '25.01' }

# The version a 7-Zip says it is, as it writes it ('25.01'), or '' when its
# first lines carry none.
function Get-SevenZipVersion([string]$Exe) {
    $said = @()
    try { $said = @(& $Exe 2>&1 | ForEach-Object { "$_" }) }
    catch {
        # It could not be started, so it says no version, and Find-SevenZip
        # says that.
        return ''
    }
    foreach ($line in $said) {
        $m = [regex]::Match($line, '^\s*7-Zip(?:\s+\([a-z]\))?(?:\s+\[\d+\])?\s+(\d+\.\d+)\b')
        if ($m.Success) { return $m.Groups[1].Value }
    }
    return ''
}

# 7-Zip writes its version as two numbers, the second with two digits, so
# '25.01' is 2501 and '25.10' is 2510.
function ConvertTo-SevenZipNumber([string]$Version) {
    $parts = $Version.Split('.')
    return ([int]$parts[0]) * 100 + [int]$parts[1]
}

# The 7-Zips the last Find-SevenZip passed over, each as
# "<path> (version 23.01)" or "<path> (no version)".
$script:SevenZipPassedOver = @()

function Find-SevenZip {
    $oldest = ConvertTo-SevenZipNumber (Get-SevenZipOldest)
    $passed = @()
    foreach ($exe in (Get-SevenZipFound)) {
        $version = Get-SevenZipVersion $exe
        if ($version -and (ConvertTo-SevenZipNumber $version) -ge $oldest) { $script:SevenZipPassedOver = $passed; return $exe }
        $passed += ($exe + ' (' + $(if ($version) { 'version ' + $version } else { 'no version' }) + ')')
    }
    $script:SevenZipPassedOver = $passed
    return ''
}

function Get-SevenZipLooked {
    $w = '7z.exe in Program Files, Program Files (x86) or the per-user Programs folder, Vortex''s own 7z.exe'
    if (-not $IsWindows) { $w += ', 7-Zip''s own Linux build (pwsh scripts/release/Get-SevenZip.ps1 puts it in place)' }
    $w += ', or 7zz, 7z or 7za on PATH'
    if (@($script:SevenZipPassedOver).Count -eq 0) { return $w }
    $oldest = Get-SevenZipOldest
    $how = if ($IsWindows) { 'install 7-Zip ' + $oldest + ' or later from 7-zip.org, which the scripts look for first' }
           else { 'run pwsh scripts/release/Get-SevenZip.ps1, which puts 7-Zip''s own ' + (Get-SevenZipOwnBuild).Version + ' where the scripts look before PATH' }
    return ($w + '; it passed over ' + (@($script:SevenZipPassedOver) -join ', ') + ', because 7-Zip before ' + $oldest + ' can be made to write outside the folder it unpacks a crafted archive to, and these scripts unpack downloads. To use 7-Zip here, ' + $how)
}
