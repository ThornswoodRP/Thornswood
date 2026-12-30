<#
  HotfixPromotion.ps1

  What promote-main.yml asks about hotfixes before Patrick is asked (#9810).
  Dot-sourced; defines functions and nothing else, reads GitHub through gh,
  and writes nothing there. ASCII, and PowerShell 7.
  tests\test-9810-hotfix.ps1 drives it.

      . ./scripts/release/HotfixPromotion.ps1
      Get-HotfixPromotionProblem -Release <GitHub's Release> -Manifest <obj>
                                 -Package <Find-MainPackage's answer>
          '' when the build may go to Patrick, otherwise why not

  promote-main.yml runs one promotion at a time, from this look through the
  live server's answer, so what Main runs here is what it still runs when
  Patrick approves.

  A HOTFIX is the build Main runs plus its fix. On any other build it would
  take away whatever else that build has, so it is held to standing on the
  build Main runs now, and its commit is worked out again from main's own
  (HotfixCommit.ps1), so nothing but main's merged fixes can be in it.

  AN ORDINARY BUILD while Main runs a hotfix must have the hotfix's fixes in
  its history: a build made before the fix merged may still be waiting, and it
  would put the fault back.

  THE LAUNCHERS. Main's launchers have the highest-numbered package put out
  for them, and never take a lower one, even when Main went back since. So a
  hotfix, and any build after a hotfix's package went out, must run with a
  package numbered no lower, or those launchers would keep other files than
  the server's.

  GOING BACK. A build Main ran before may go on again whatever it lacks: that
  is somebody putting Main back on purpose (promote-main.yml's header).
#>

. (Join-Path $PSScriptRoot 'MergeRelease.ps1')
. (Join-Path $PSScriptRoot 'EnginePin.ps1')
. (Join-Path $PSScriptRoot 'HotfixCommit.ps1')

# GitHub's answer to one read, or a throw that says what it was.
$script:HotfixPromotionApi = {
    param($path)
    $raw = gh api $path
    if ($LASTEXITCODE -ne 0) { throw "GitHub did not answer $path (gh exit $LASTEXITCODE)" }
    return (($raw -join "`n") | ConvertFrom-Json)
}

# The hotfix record of a build's signed manifest, or $null.
function Get-ManifestHotfix($Manifest) {
    $p = $Manifest.PSObject.Properties['hotfix']
    if ($p -and $p.Value) { return $p.Value }
    return $null
}

# Whether $Tag ever succeeded in $Environment. A rollback may need proof
# from several pages back, even on a Deployment now marked inactive.
function Test-ReleaseRan {
    param([Parameter(Mandatory = $true)][string]$Tag, [Parameter(Mandatory = $true)][string]$Environment,
          [string]$Repo = $env:GITHUB_REPOSITORY, [scriptblock]$Api = $script:HotfixPromotionApi)
    for ($page = 1; ; $page++) {
        $list = @(& $Api "repos/$Repo/deployments?environment=$Environment&per_page=100&page=$page" | ForEach-Object { $_ })
        foreach ($d in $list) {
            if (-not $d) { continue }
            $p = $d.payload
            if ($p -is [string]) { try { $p = $p | ConvertFrom-Json } catch { continue } }
            if ($null -eq $p -or -not $p.PSObject.Properties['release'] -or [string]$p.release -cne $Tag) { continue }
            for ($part = 1; ; $part++) {
                $st = @(& $Api "repos/$Repo/deployments/$($d.id)/statuses?per_page=100&page=$part" | ForEach-Object { $_ })
                if (@($st | Where-Object { $_ -and $_.state -eq 'success' }).Count) { Write-Host "$Environment ran ${Tag}: Deployment $($d.id)"; return $true }
                if ($st.Count -lt 100) { break }
            }
        }
        if ($list.Count -lt 100) { break }
    }
    return $false
}

function Get-HotfixPromotionProblem {
    param([Parameter(Mandatory = $true)]$Release, [Parameter(Mandatory = $true)]$Manifest, $Package = $null,
          [string]$Repo = $env:GITHUB_REPOSITORY, [string]$RepoDir = '.', [scriptblock]$Api = $script:HotfixPromotionApi,
          [string]$ReleasesFile = '', [string]$ManifestDir = '')
    $tag = [string]$Release.tag_name
    $of = Get-HotfixReleaseOf $Release
    $signed = Get-ManifestHotfix $Manifest
    $signedOf = if ($signed) { [string]$signed.of } else { '' }
    if ($of -cne $signedOf) { return "the title of $tag says it $(if ($of) { "is a hotfix on $of" } else { 'is no hotfix' }), and its signed manifest says it $(if ($signedOf) { "is one on $signedOf" } else { 'is none' })" }
    if (Test-ReleaseRan -Tag $tag -Environment 'Main' -Repo $Repo -Api $Api) { Write-Host "Main ran $tag before, so it may go back on"; return '' }
    # THE LAUNCHERS, above. Read once the build has passed the rest.
    function Get-HotfixPackageProblem {
        $rels = Get-MergeReleaseList -Repo $Repo -ReleasesFile $ReleasesFile
        $out = Get-MainPackageOut -Releases $rels
        if (-not $out -or ($Package -and (Get-MergeReleaseOrder $Package.From) -ge (Get-MergeReleaseOrder $out))) { return '' }
        if (-not $of -and -not (Get-HotfixReleaseOf (@($rels | Where-Object { [string]$_.tag_name -ceq $out }) | Select-Object -First 1))) { return '' }
        return "Main's launchers have the package of $out, and $tag runs with $(if ($Package) { "that of $($Package.From)" } else { 'none' }), which they would never take, since a launcher takes no lower number. Promote a newer build: the next one makes a package above it"
    }
    $main = Get-EngineMainRuns $Api
    if ($of) {
        if ($main.Release -cne $of) { return "$tag is a hotfix on $of, and Main runs $($main.Release) now, so it would take away what that build has besides. Start hotfix.yml again for the same fix if $($main.Release) does not have it" }
        $why = Receive-HotfixCommit -Commit ([string]$Manifest.commit) -RepoDir $RepoDir
        if ($why) { return "the commit of $tag is not $of plus fixes main has: $why" }
        $read = Read-HotfixCommit -Commit ([string]$Manifest.commit) -RepoDir $RepoDir
        if ($read.Live -cne $main.Commit) { return "the commit of $tag stands on $($read.Live), and $of was built from $($main.Commit)" }
        if ((@($read.Fixes) -join ' ') -cne (@($signed.fixes) -join ' ')) { return "the commit of $tag carries $(@($read.Fixes) -join ', '), and its signed manifest names $(@($signed.fixes) -join ', ')" }
        return (Get-HotfixPackageProblem)
    }
    $live = Get-MergeReleasePrevious -Repo $Repo -Tag $main.Release -ReleasesFile $ReleasesFile -ManifestDir $ManifestDir
    $on = Get-ManifestHotfix $live.Manifest
    foreach ($f in @($(if ($on) { $on.fixes }))) {
        $has = [string](& $Api "repos/$Repo/compare/$f...$($Manifest.commit)?per_page=1").status
        if ($has -notin 'ahead', 'identical') { return "Main runs the hotfix $($main.Release), and $tag was made before its fix $([string]$f) merged, so it would put the fault back. Promote a newer build" }
    }
    return (Get-HotfixPackageProblem)
}
