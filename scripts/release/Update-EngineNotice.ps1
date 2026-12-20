<#
.SYNOPSIS
  Writes THIRD-PARTY.md's Main line from the engine of the Release Main runs,
  stages it, and writes the pull request's title and body.

.DESCRIPTION
  Issue #6464. "On our servers" says which engine Main runs, and its source
  link. A promotion (promote-main.yml) changes what Main runs without a commit
  here, and the line was read back from the page itself, so every pin kept
  the engine the page named last and the notice linked the source of an older
  release than the one live. engine-pin.yml's look now reads what Main runs
  (EnginePin.ps1, Get-EngineMainRuns) and, when the pin needs nothing and the
  page names another engine, its make job runs this on main's head.

  It writes the blocks with Write-EnginePinText.ps1 -MainCommit, holds them to
  the records with -Check and tests/test-third-party.js, and stages the two
  pages by exact path. It commits nothing and sends nothing.

  Exit 0: staged. 1: it is not, and the last line says why.

.EXAMPLE
  pwsh scripts/release/Update-EngineNotice.ps1 -MainCommit <engine> -Release build-1.3.<n> -TitleFile t.txt -BodyFile b.md
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$MainCommit,
    [Parameter(Mandatory = $true)][string]$Release,
    [string]$TitleFile,
    [string]$BodyFile
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
. (Join-Path $here 'ForkEngineBuild.ps1')
. (Join-Path $here 'EnginePin.ps1')
$repo = (Resolve-Path -LiteralPath (Join-Path $here '..\..')).ProviderPath
function Stop-Here($m) { Write-Host ''; Write-Host "STOP. $m"; exit 1 }
function Invoke-Step([string]$What, [scriptblock]$Do) {
    Write-Host "--- $What"
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $Do 2>&1 | ForEach-Object { Write-Host "  $_" }; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
    if ($code -ne 0) { Stop-Here "$What failed (exit $code); its lines are above" }
}
$MainCommit = $MainCommit.Trim().ToLowerInvariant()
if ($MainCommit -notmatch '^[0-9a-f]{40}$') { Stop-Here "'$MainCommit' is not an engine commit (40 hex)" }
if ($Release -notmatch '^build-1\.3\.\d{1,5}$') { Stop-Here "'$Release' is not a build Release tag, build-1.3.<n>" }

try { $was = Get-EnginePinMain $repo } catch { Stop-Here $_.Exception.Message }
if ($was -eq $MainCommit) { Stop-Here "THIRD-PARTY.md already names $MainCommit as the engine Main runs" }
Invoke-Step 'the pin lines of THIRD-PARTY.md and credits.md, with the engine Main runs' { & pwsh -NoProfile -File (Join-Path $here 'Write-EnginePinText.ps1') -MainCommit $MainCommit }
Invoke-Step 'every pin block matches the records' { & pwsh -NoProfile -File (Join-Path $here 'Write-EnginePinText.ps1') -Check }
Invoke-Step 'tests/test-third-party.js' { & node (Join-Path $repo 'tests/test-third-party.js') }
if ((Get-EnginePinMain $repo) -ne $MainCommit) { Stop-Here "THIRD-PARTY.md does not name $MainCommit after it was written" }

& git -C $repo add -- 'THIRD-PARTY.md' 'site/data/site/credits.md'
if ($LASTEXITCODE -ne 0) { Stop-Here 'git add failed' }
$facts = Get-EnginePinFacts $repo
$short = $MainCommit.Substring(0, 8)
$title = "The engine source notice names $short, the engine Main runs"
$body = New-Object System.Collections.Generic.List[string]
$body.Add('## What changed'); $body.Add('')
$body.Add(("THIRD-PARTY.md, ""On our servers"", now names ``{0}`` as the engine Main runs, with its source link: the engine {1} was built with, and Main runs {1}. It named ``{2}`` before." -f $MainCommit, $Release, $was.Substring(0, 8)))
$body.Add(("Cause: a promotion changes what Main runs without a commit here, so the page went on naming the engine of an earlier release (#6464). The pin itself, ``{0}``, does not move." -f $facts.Short))
$body.Add('')
$body.Add('## How you checked it'); $body.Add('')
$body.Add(("Made by scripts/release/Update-EngineNotice.ps1 (#6464) for engine-pin.yml, from the newest Deployment to Main that ended in success ({0}) and records/server-build.json at its commit. Write-EnginePinText.ps1 -Check and tests/test-third-party.js passed before it was pushed." -f $Release))
$body.Add('')
$body.Add('## Release note'); $body.Add('')
$body.Add('Release note: none')
$body.Add('')
$body.Add('Whose work: mine')
$body.Add('')
$body.Add('## For the Thornswood team'); $body.Add('')
$body.Add('### Which parts it touches, and what runs after the merge'); $body.Add('')
$body.Add('- [x] Docs only')
if ($TitleFile) { [IO.File]::WriteAllText($TitleFile, $title, (New-Object Text.UTF8Encoding($false))) }
if ($BodyFile) { [IO.File]::WriteAllText($BodyFile, (($body -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false))) }
Write-Host ''
Write-Host $title
Write-Host 'staged: THIRD-PARTY.md and site/data/site/credits.md'
exit 0
