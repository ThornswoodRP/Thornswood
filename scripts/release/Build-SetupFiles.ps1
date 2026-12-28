<#
.SYNOPSIS
  Builds the files the launcher's Velopack package carries beside Game for
  the install's first start, and the list of them.

.DESCRIPTION
  Velopack's Setup.exe puts the launcher and its package on the PC, and the
  launcher's first start runs the install (launcher\app\InstallSteps.cs,
  #4824). That reads these, from the package's own folder, beside the game
  files:

      config.json       the host in scripts\vps\vps.json and the channel's
                        settings from launcher\setup-channels.json.
                        The install merges them into its own config.json.
      profile\          plugins.txt and loadorder.txt from the same order the
                        servers run (Reference-List.ps1, #6298, #7876).
      SOURCE CODE.txt,  where the source of the SkyMP files in Game is, the
      GPL-3.0.txt,      GNU GPL and AGPL texts, and the licence texts of the
      AGPL-3.0.txt,     libraries inside those files (Source-Notice.ps1, kind
      licences\         setup; #421, #3099)
      *-LICENSE.txt,    the licence texts of the libraries inside the
      *-NOTICES.txt,    launcher and shipped with it, the voice's Concentus,
      Velopack-Rust-    SharpSRTP and BouncyCastle among them, from
      crates.txt        installer\licences (its README.txt says where each
                        is from); the names are InstallSteps.LicenceFiles,
                        read from InstallSteps.cs (#4823)

  merge-release.yml packs every one of them at the top of the package, beside
  Thornswood.exe and Game, and setup-files.<channel>.json lists each with its
  size and sha256. That list goes into the Release's signed manifest, and the
  launcher refuses an update package holding a file beside Game that the list
  does not name with those bytes (launcher\app\VeloPackage.cs).

      setup-files.<channel>.json: { schema: 1, commit, channel,
                          from: <the tag the game inventory came from>,
                          files: [ { path: "profile/plugins.txt", size, sha256 } ] }

  ONE PER CHANNEL. Every merge release that makes a package packs it for dev
  and for main from the same launcher and game files (merge-release.yml).
  A Main hotfix uses the live build as its source. Build-GameFiles.ps1
  verifies the source inventory, then records its tag and commit together
  with this build's commit in channel.json. Both packages use that staging
  folder. The settings differ by channel.

  No read me is carried: READ ME FIRST.txt told people which of Setup.bat
  and Install.bat to run, both retired with #4824, and it went with them.
  The install window says each step, and the join guide on the site is the
  long form (installer\README.md).

  Requires the staged game files and a matching channel.json. Missing
  settings, reference records or required licences stop the build.
  Reads only local files. Writes only under -Out.

.PARAMETER Out
  The folder: files\ holds what is packed, setup-files.<channel>.json the
  list. Emptied first.

.PARAMETER GameRoot
  The folder Build-GameFiles.ps1 staged, with Game and channel.json.

.PARAMETER Channel
  The Velopack channel the package is for, dev or main: whose server, voice,
  and site config.json carries.

.PARAMETER Commit
  The commit, 40 hex, written into the list. git rev-parse HEAD unless given.

.EXAMPLE
  pwsh -File scripts/release/Build-SetupFiles.ps1 -Out $env:RUNNER_TEMP\setup-main -GameRoot $env:RUNNER_TEMP\game-root -Channel main
  What merge-release.yml runs for main's package, and with -Channel dev for dev's.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Out,
    [Parameter(Mandatory = $true)][string]$GameRoot,
    [Parameter(Mandatory = $true)][ValidateSet('main', 'dev')][string]$Channel,
    [string]$Commit
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$Here = $PSScriptRoot
$RepoDir = (Resolve-Path (Join-Path $Here '..\..')).Path
. (Join-Path $Here 'Read-JsonFile.ps1')
. (Join-Path $RepoDir 'scripts/vps/Vps.ps1')
. (Join-Path $Here 'Reference-List.ps1')
. (Join-Path $Here 'Source-Notice.ps1')
function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }

if (-not $Commit) { $Commit = (& git -C $RepoDir rev-parse HEAD).Trim() }
if ($Commit -cnotmatch '\A[0-9a-f]{40}\z') { throw "commit $Commit is not 40 hex" }

if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Recurse -Force }
$gameDir = Join-Path $GameRoot 'Game'
$receipt = Join-Path $GameRoot 'channel.json'
if (-not (Test-Path -LiteralPath $gameDir -PathType Container) -or -not (Test-Path -LiteralPath $receipt -PathType Leaf)) {
    throw "Build-GameFiles.ps1 must stage Game and channel.json in $GameRoot first."
}
$stage = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($receipt)) $receipt -RequireObject
if ($stage -isnot [pscustomobject] -or
    @('schema','tag','commit','sourceCommit' | Where-Object { -not $stage.PSObject.Properties[$_] }).Count -or
    $stage.schema -isnot [long] -or $stage.schema -ne 1 -or
    $stage.tag -isnot [string] -or $stage.tag -cnotmatch '\Abuild-1\.3\.[0-9]+\z' -or
    $stage.commit -isnot [string] -or $stage.commit -cne $Commit -or
    $stage.sourceCommit -isnot [string] -or $stage.sourceCommit -cnotmatch '\A[0-9a-f]{40}\z') {
    throw "$receipt must name the source release and the staged game files for commit $Commit."
}

# Keep the field order and CRLF of the signed setup packages. The launcher
# uses an empty Channel for Main. Only this build's -Channel can select it.
$Channel = $Channel.ToLowerInvariant()
$settings = Join-Path $RepoDir 'launcher/setup-channels.json'
$common = ConvertFrom-ThornswoodJson ([IO.File]::ReadAllText($settings)) $settings -RequireObject
if ($common -isnot [pscustomobject] -or -not $common.PSObject.Properties[$Channel] -or $common.$Channel -isnot [pscustomobject]) { throw "$settings has no $Channel settings." }
# A runner can have a private server override. Only the address in git
# belongs in a signed package.
$vps = Get-ThornswoodVpsCommitted
if (-not $vps.PSObject.Properties['address'] -or $vps.address -isnot [string] -or [string]::IsNullOrWhiteSpace($vps.address)) {
    throw 'scripts/vps/vps.json has no server address for the installer.'
}
$cfgOut = [ordered]@{ ServerAddress = $vps.address }
foreach ($key in 'ServerPort','VoicePort','VoiceUrl','DiscordAppId','SiteUrl','PresenceImage','CollectionUrl') {
    $section = if ($key -in 'ServerPort','VoicePort','VoiceUrl') { $common.$Channel } else { $common }
    if (-not $section.PSObject.Properties[$key] -or $section.$key -isnot [string] -or
        ([string]::IsNullOrWhiteSpace($section.$key) -and -not ($key -eq 'VoiceUrl' -and $Channel -eq 'main' -and $section.$key -ceq ''))) {
        throw "$settings has no valid $key for $Channel."
    }
    $cfgOut[$key] = $section.$key
}
$cfgOut['Channel'] = $(if ($Channel -eq 'dev') { 'dev' } else { '' })
$files = Join-Path $Out 'files'
$utf8 = [Text.UTF8Encoding]::new($false)
Set-ThornswoodReferenceList (Join-Path $files 'profile') $RepoDir
$config = ($cfgOut | ConvertTo-Json) -replace '\r?\n', "`r`n"
[IO.File]::WriteAllText((Join-Path $files 'config.json'), $config, $utf8)
Say "  $Channel settings and the servers' reference lists for $Commit" 'Green'

# ---- SOURCE CODE.txt, the GPL and AGPL texts and licences\
$carried = @(Get-ChildItem -LiteralPath $gameDir -Recurse -File -Force | ForEach-Object { [IO.Path]::GetRelativePath($gameDir, $_.FullName).Replace('/', '\') })
$entries = @(Get-SourceNoticeEntries (Join-Path $RepoDir 'records\client-build.json') $carried 'setup' (Join-Path $RepoDir 'installer\licences') (Join-Path $RepoDir 'records\front-build.json'))
if ($entries.Count -eq 0) { throw 'The game files carry none of the SkyMP files, so there is no source to name. That is not a release this builds.' }
Write-SourceNoticeToFolder $files $entries
Say ("  SOURCE CODE.txt, the GPL and AGPL texts and {0} library licence texts" -f (@($entries).Count - 3)) 'Green'

# ---- the launcher's libraries' licence texts
# Everything built into the launcher or shipped with it (.NET, Avalonia,
# SkiaSharp and Skia, HarfBuzz, ANGLE, Velopack and its Rust crates, the voice
# libraries Concentus, SharpSRTP and BouncyCastle, NLayer, the voice's HRTF
# code and data): installer\licences\README.txt says where each text is from.
# The names are read from InstallSteps.LicenceFiles in
# launcher\app\InstallSteps.cs, the one list: the install copies those names
# from the package into the install folder and Uninstall.cs removes them
# (#4823), so a text added there is packed here with no second list to keep
# in step. The GPL and AGPL texts on it are Source-Notice's, written above.
$stepsCs = Join-Path $RepoDir 'launcher\app\InstallSteps.cs'
if (-not (Test-Path -LiteralPath $stepsCs)) { throw "$stepsCs is not there, so the licence texts the install copies cannot be read." }
$listAt = [regex]::Match([IO.File]::ReadAllText($stepsCs), '(?s)static\s+readonly\s+string\[\]\s+LicenceFiles\s*=\s*\{(.*?)\};')
if (-not $listAt.Success) { throw 'InstallSteps.cs has no LicenceFiles list, so the licence texts the install copies cannot be read.' }
$launcherLicences = @([regex]::Matches($listAt.Groups[1].Value, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Where-Object { $_ -notin 'GPL-3.0.txt', 'AGPL-3.0.txt' })
if ($launcherLicences.Count -eq 0) { throw 'InstallSteps.LicenceFiles names no licence text of the launcher''s libraries.' }
foreach ($lic in $launcherLicences) {
    $from = Join-Path $RepoDir (Join-Path 'installer\licences' $lic)
    if (-not (Test-Path -LiteralPath $from)) { throw "installer\licences\$lic is missing. Each library inside the launcher has its licence text go with the install (#4823)." }
    Copy-Item -LiteralPath $from -Destination (Join-Path $files $lic) -Force
}
Say ("  {0} licence texts of the launcher's libraries" -f $launcherLicences.Count) 'Green'

# ---- the list
$list = foreach ($f in @(Get-ChildItem -LiteralPath $files -Recurse -File -Force)) {
    [ordered]@{
        path   = [IO.Path]::GetRelativePath($files, $f.FullName).Replace('\', '/')
        size   = $f.Length
        sha256 = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}
$sorted = [object[]]@($list)
[Array]::Sort($sorted, [Comparison[object]] { param($a, $b) [string]::CompareOrdinal($a.path, $b.path) })
$doc = [ordered]@{ schema = 1; commit = $Commit; channel = $Channel; from = [string]$stage.tag; files = $sorted }
$listName = "setup-files.$Channel.json"
[IO.File]::WriteAllText((Join-Path $Out $listName), ($doc | ConvertTo-Json -Depth 4), $utf8)
Say ("  {0} lists {1} files" -f $listName, $sorted.Count) 'Green'
exit 0
