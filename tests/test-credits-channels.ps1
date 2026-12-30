<#
  Credits points to each installer's own source (#990, #421, #7877).
  Check the published names and both channels against the actual markdown.
  test-site-credits-fill.js renders those rows. test-6089-downloads-revision.js
  supplies two installers with independent pins and a newer server.
#>
[CmdletBinding()]
param([string]$Credits)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
if (-not $Credits) { $Credits = Join-Path $Repo 'site/data/site/credits.md' }
$lib = Join-Path $Repo 'site/lib'
$hand = [IO.File]::ReadAllText($Credits)
$public = [IO.File]::ReadAllText((Join-Path $lib 'public.js'))
$feed = [IO.File]::ReadAllText((Join-Path $lib 'feed.js'))
$pages = [IO.File]::ReadAllText((Join-Path $lib 'pages.js'))
$client = [IO.File]::ReadAllText((Join-Path $Repo 'records/client-build.json')) | ConvertFrom-Json
$front = [IO.File]::ReadAllText((Join-Path $Repo 'records/front-build.json')) | ConvertFrom-Json

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

foreach ($row in @(
    @{ title = 'Public'; key = 'public'; channel = 'main'; name = 'Thornswood-Setup.exe' }
    @{ title = 'Dev'; key = 'dev'; channel = 'dev'; name = 'Thornswood-Dev-Setup.exe' }
)) {
    $title = $row.title
    $channel = $row.channel
    $key = $row.key
    $name = $row.name
    $pattern = '(?m)^\|[ \t]*' + $title + '[ \t]*\|[ \t]*`' + [regex]::Escape($name) + '`[ \t]*\|([^|\r\n]+)\|\r?$'
    $cells = [regex]::Matches($hand, $pattern)
    Yes "$title lists its installer exactly once" ($cells.Count -eq 1)
    Yes "$title has no hardcoded hash" (
        $cells.Count -eq 1 -and $cells[0].Groups[1].Value -notmatch '[a-f0-9]{7,40}')
    Yes "$title names the installer published for $channel" (
        $feed -cmatch ("(?m)^  " + $channel + ": \{ tag: [^\n]+name: '" + [regex]::Escape($name) + "'"))
    Yes "$title receives only the $channel source" (
        $public.Contains($key + ": clientCommit('$channel')") -and $pages.Contains("['$title', '$name', '$key']"))
}
Yes 'the source follows the installer tag when the server is newer' (
    $feed.Contains("buildFact(setup.tag.replace(/^main-/, ''), 'client', readClientCommit)"))
Yes 'the source lookup checks the pin against the client files' (
    $feed.Contains("readRecord(doc, 'records/client-build.json')") -and
    $feed.Contains("const path = 'engine/skymp';") -and $feed.Contains('pin.sha.startsWith(client.forkCommit)'))
Yes 'the current client record and full source agree' (
    $client.fork -ceq 'https://github.com/ThornswoodRP/skymp' -and
    $client.forkCommit -cmatch '^[a-f0-9]{7,40}$' -and $front.forkCommit -cmatch '^[a-f0-9]{40}$' -and
    $front.forkCommit.StartsWith($client.forkCommit, [StringComparison]::Ordinal))

Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
