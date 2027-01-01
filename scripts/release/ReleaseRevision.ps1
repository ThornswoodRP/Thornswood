<#
  ReleaseRevision.ps1

      . (Join-Path $PSScriptRoot 'ReleaseRevision.ps1')
      $r = Get-ChannelReleaseRevision -Channel main    # { Tag; Revision }

  Read the signed manifest of the build the server runs (#5767, #11228).
  A build can wait for Dev or fail after publication. Main can reuse an older
  installer, run a hotfix or go back to an earlier build. In each case the
  successful Deployment names the build. New-SignedManifest.ps1 writes
  collectionRevision from the commit's records\collection-plugins.json, and
  the launcher (VeloUpdate.cs) and the site (feed.js serverCollection) read the
  same number from the same Release.

  Asked through GitHub's REST API, signed in with GH_TOKEN (or GITHUB_TOKEN,
  or gh's own sign in) when there is one. Throws with the reason when the
  Deployment, Release or manifest cannot be read, and for a manifest from
  before the field, which names no revision.
#>

function Invoke-ReleaseRevisionApi([string]$Repo, [string]$Path, [string]$Accept = 'application/vnd.github+json') {
    $h = @{ 'User-Agent' = 'thornswood-release-revision'; Accept = $Accept; 'X-GitHub-Api-Version' = '2022-11-28' }
    $token = [string]$env:GH_TOKEN
    if (-not $token) { $token = [string]$env:GITHUB_TOKEN }
    if (-not $token -and (Get-Command gh -ErrorAction SilentlyContinue)) { $token = [string](& gh auth token 2>$null) }
    if ($token) { $h['Authorization'] = 'Bearer ' + $token.Trim() }
    return Invoke-RestMethod -Uri ("https://api.github.com/repos/$Repo/" + $Path) -Headers $h
}

# Like deployedBuild in site/lib/feed.js, read newest first. Approval jobs can
# leave a whole page of Deployments without a build. For a tagged Deployment
# only its newest status counts. Missing proof must leave the issue alone.
function Get-RevisionBuildTag([string]$Repo, [string]$Environment) {
    for ($page = 1; ; $page++) {
        # Through the pipeline: PowerShell 7's Invoke-RestMethod hands a JSON array back whole.
        $list = @(Invoke-ReleaseRevisionApi $Repo "deployments?environment=$Environment&per_page=100&page=$page" | ForEach-Object { $_ })
        foreach ($d in $list) {
            $payload = $d.payload
            if ($payload -is [string] -and $payload) {
                try { $payload = $payload | ConvertFrom-Json -ErrorAction Stop }
                catch { throw "could not read the payload of Deployment $($d.id) to $Environment" }
            }
            $tag = $payload.release
            if ($tag -isnot [string] -or $tag -cnotmatch '^build-(1\.3\.[0-9]{1,5}|[0-9]{8}\.[0-9]{1,9})$') { continue }
            if ([string]$d.id -notmatch '^[1-9][0-9]*$') { throw "the Deployment of $tag to $Environment has no id" }
            $statuses = @(Invoke-ReleaseRevisionApi $Repo "deployments/$($d.id)/statuses?per_page=1" | ForEach-Object { $_ })
            $state = $statuses[0].state
            if ($state -isnot [string]) { throw "missing status for Deployment $($d.id) of $tag to $Environment" }
            if ($state -ceq 'success') { return $tag }
            if ($state -cnotin 'queued','pending','waiting','in_progress','failure','error','inactive') {
                throw "no known status for Deployment $($d.id) of $tag to $Environment"
            }
        }
        if ($list.Count -lt 100) { break }
    }
    throw "no successful build Deployment to $Environment was found"
}

function Get-ChannelReleaseRevision([ValidateSet('main', 'dev')][string]$Channel, [string]$Repo = 'ThornswoodRP/Thornswood') {
    $environment = if ($Channel -eq 'main') { 'Main' } else { 'Dev' }
    $tag = Get-RevisionBuildTag $Repo $environment
    $rel = Invoke-ReleaseRevisionApi $Repo ('releases/tags/' + $tag)
    if ($rel.draft -or [string]$rel.tag_name -cne $tag) { throw "could not read published Release $tag" }
    $asset = @($rel.assets | Where-Object { $_.name -eq 'manifest.json' -and $_.state -eq 'uploaded' })[0]
    if (-not $asset) { throw "$tag has no manifest.json" }
    $m = Invoke-ReleaseRevisionApi $Repo ('releases/assets/' + $asset.id) 'application/octet-stream'
    if ($m -is [string]) { $m = $m | ConvertFrom-Json }
    if ($m.tag -isnot [string] -or $m.tag -cne $tag) { throw "the manifest.json of $tag names another Release" }
    # New-SignedManifest writes one integer. A cast to string would also
    # accept a one-item JSON array and report a revision we cannot prove.
    $n = $m.collectionRevision
    if (($n -isnot [int] -and $n -isnot [long]) -or $n -lt 1 -or $n -gt [int]::MaxValue) {
        throw "the manifest of $tag names no valid collection revision"
    }
    return [pscustomobject]@{ Tag = $tag; Revision = [int]$n }
}
