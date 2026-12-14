<#
  Set-Collection.ps1

      .\scripts\ops\Set-Collection.ps1

  Asks for the collection address and writes it in the two places that still
  read one from outside the launcher:

      config.json     this machine's launcher, from its next start
      version.json    the main feed, whose collectionUrl the site's Downloads
                      page links within a minute (site\lib\news.js reads the
                      newest feed every minute; site\lib\downloads.js puts
                      main's Release's revision on it)

  What it does NOT do. A launcher already installed keeps the address in its
  own config.json, the one its setup package carried, or the built-in one
  (Config.Collection in launcher\app\Config.cs) when that has none: no
  launcher reads the feed (#5608), and an update does not lay config.json
  again (launcher\app\SyncPackage.cs). A new install takes the new address
  only from a main setup package built after the feed is sent:
  Build-SetupFiles.ps1 copies the main feed's collectionUrl into the
  package's config.json when merge-release.yml builds it, and the install
  writes it into its own (InstallSteps.Merge). And the Downloads link
  carries the revision main's Release names, which is the old collection's
  until a release is made with the new one (#4505).

  There is no -Clear (#4505). It was there to put the installer back to
  carrying the mods, which no build does any more, and an empty address
  clears nothing a launcher uses: Config.cs gives an empty CollectionUrl the
  built-in address when it loads. In the feed it would only take the
  collection link off the Downloads page.
#>
#Requires -Version 7
[CmdletBinding()]
param(
  [string]$Url,
  [string]$Root = (& (Join-Path $PSScriptRoot '..\release\Where.ps1') Install),
  [string]$ReleaseDir,
  [switch]$NoPush,
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$RepoDir = Split-Path -Parent (Split-Path -Parent $Here)
# The live feed lives on the VPS beside what the site serves (#907): received
# into this machine's working folder for main, edited there, and sent back,
# refused if it changed up there in between. Until #907 this edited and pushed
# the Thornswood-Releases clone. -ReleaseDir works on a folder instead and
# receives nothing.
. (Join-Path $Here '..\release\Feed-Store.ps1')
$receive = -not $ReleaseDir
if (-not $ReleaseDir) { $ReleaseDir = Get-FeedStoreDir 'main' }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Die($m) {
  Write-Host ''
  Write-Host "STOP. $m" -ForegroundColor Red
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}
function ReadJson($path) {
  $raw = [IO.File]::ReadAllBytes($path)
  $skip = 0
  if ($raw.Length -ge 3 -and $raw[0] -eq 0xEF -and $raw[1] -eq 0xBB -and $raw[2] -eq 0xBF) { $skip = 3 }
  $text = [Text.Encoding]::UTF8.GetString($raw, $skip, $raw.Length - $skip)
  # Named when empty or not JSON, rather than a parse error or a null document.
  if (-not $text.Trim()) { Die "$path is empty. Nothing has been changed." }
  try { $doc = ConvertFrom-Json -InputObject $text -NoEnumerate } catch { Die ("$path is not valid JSON: " + $_.Exception.Message + " Nothing has been changed.") }
  # One object, never a list or a bare value: [{}] parsed and was sent on (#4242).
  if ($doc -isnot [Management.Automation.PSCustomObject]) { Die "$path is not one JSON object. Nothing has been changed." }
  return $doc
}
function WriteJson($path, $doc) {
  # No byte order mark. The launcher's reader stops on one and node refuses it.
  [IO.File]::WriteAllText($path, ($doc | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding($false)))
}

Write-Host ''
Write-Host '  THORNSWOOD  -  where the mods come from' -ForegroundColor White

if (-not $Url) {
  Write-Host ''
  Say '  Paste the collection address from Nexus. It looks like a normal page' 'DarkGray'
  Say '  address for your collection.' 'DarkGray'
  Write-Host ''
  $Url = (Read-Host '  Collection address').Trim()
}
$Url = "$Url".Trim().Trim('"')

if (-not $Url) { Die 'Nothing given. Nothing has been changed.' }
# The same test the launcher puts its own config.json through when it loads
# (Config.IsCollectionAddress, launcher\app\Config.cs, #4729): https, on
# nexusmods.com or one of its own names, no user or port, and a game then
# /collections/ and a slug of letters and digits. Until #4729 an address off
# nexusmods.com was warned about and written anyway, and reached every new
# install through the setup package.
function Test-CollectionAddress([string]$u) {
  $uri = $null
  if (-not [Uri]::TryCreate($u, [UriKind]::Absolute, [ref]$uri)) { return $false }
  if ($uri.Scheme -cne 'https' -or $uri.UserInfo -or -not $uri.IsDefaultPort) { return $false }
  $h = $uri.Host.ToLowerInvariant()
  if ($h -ne 'nexusmods.com' -and -not $h.EndsWith('.nexusmods.com')) { return $false }
  $parts = @($uri.AbsolutePath.Split('/') | Where-Object { $_ })
  $at = [Array]::IndexOf([string[]]$parts, 'collections')
  if ($at -lt 1 -or $at + 1 -ge $parts.Count) { return $false }
  return ($parts[$at - 1] -cmatch '^[A-Za-z0-9]+$' -and $parts[$at + 1] -cmatch '^[A-Za-z0-9]+$')
}
if (-not (Test-CollectionAddress $Url)) {
  Die ("That is not a Nexus collection page: $Url. It must be the https address of the collection on nexusmods.com, like " +
       "https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf. Nothing has been changed.")
}

# ------------------------------------------------------- read both first ---
# Both files are read and checked before either is written (#4242): until
# then this machine's config.json was changed first, so a feed that could not
# be received, was not JSON, or was not one object, left the two places
# disagreeing, and a feed of the wrong shape was sent on.
$cfgPath = Join-Path $Root 'config.json'
if (-not (Test-Path -LiteralPath $cfgPath)) { Die "not found: $cfgPath" }
$cfg = ReadJson $cfgPath
if ($receive) {
  try { [void](Receive-FeedStore 'main' $ReleaseDir) }
  catch { Die ("Could not receive the live feed from the VPS: " + $_.Exception.Message + " Nothing has been changed.") }
}
$vFile = Join-Path $ReleaseDir 'version.json'
if (-not (Test-Path -LiteralPath $vFile)) { Die "not found: $vFile. Nothing has been changed." }
$doc = ReadJson $vFile

# ------------------------------------------------------------ this machine ---
Head 'This machine''s launcher'
$was = if ($cfg.PSObject.Properties.Name -contains 'CollectionUrl') { [string]$cfg.CollectionUrl } else { '' }
Say ("  was  " + $(if ($was) { $was } else { '(none)' })) 'DarkGray'
if ($cfg.PSObject.Properties.Name -contains 'CollectionUrl') { $cfg.CollectionUrl = $Url }
else { $cfg | Add-Member -NotePropertyName 'CollectionUrl' -NotePropertyValue $Url }
WriteJson $cfgPath $cfg
Say ("  now  " + $Url + ', from its next start') 'Green'

# ----------------------------------------------------------- everybody else ---
Head 'The main feed, for the Downloads page'
$wasV = if ($doc.PSObject.Properties.Name -contains 'collectionUrl') { [string]$doc.collectionUrl } else { '' }
Say ("  was  " + $(if ($wasV) { $wasV } else { '(none)' })) 'DarkGray'
if ($doc.PSObject.Properties.Name -contains 'collectionUrl') { $doc.collectionUrl = $Url }
else { $doc | Add-Member -NotePropertyName 'collectionUrl' -NotePropertyValue $Url }
Write-FeedVersionFile $vFile $doc
Say ("  now  " + $Url) 'Green'

# Said whatever happens to the feed (#4505): no launcher reads it (#5608),
# and only a setup package built after it is sent carries it (Build-SetupFiles.ps1).
Head 'Other launchers'
Say '  installed ones: unchanged, each keeps the address in its own config.json' 'Yellow'
Say '  new installs: from the next main setup package built after the feed is sent' 'Yellow'

if ($NoPush) {
  Write-Host ''
  Say 'Not pushed, as asked. Until it is, the Downloads page still links the old one.' 'Yellow'
  Write-Host ''
  if (-not $NoPause) { [void](Read-Host 'Enter to close') }
  exit 0
}

# The store's receipt says what happened (#4242): Sent names a file it
# replaced, Same one it already held. Until then a send that replaced nothing
# still said the site serves it now.
Head 'Sending'
try { $sent = Send-FeedStore 'main' $ReleaseDir @('version.json') }
catch { Die ("The feed was not sent: " + $_.Exception.Message + " Both files are set here, they are just not up yet.") }
$published = @($sent.Sent) -contains 'version.json'
if ($published) { Say '  sent; the Downloads page links it within a minute' 'Green' }
elseif (@($sent.Same) -contains 'version.json') { Say '  already up: the VPS held this exact version.json, so nothing new went out' 'Green' }
else { Die 'The VPS did not say it took version.json or already held it, so nothing says the site serves it. Both files are set here; the feed on the site is unconfirmed until its version.json is read.' }

Write-Host ''
if ($Url -ne $wasV) {
  Say ('The Downloads page opens it at the revision main''s Release names, which is ' + $(if ($wasV) { 'still ' + $wasV + '''s' } else { 'the old collection''s' }) + ' until a release is made with this one.') 'Yellow'
  Write-Host ''
}
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
