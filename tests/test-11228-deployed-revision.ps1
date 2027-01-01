<#
  pwsh -NoProfile -File tests/test-11228-deployed-revision.ps1

  #11228. A package can be older or newer than the build running on the box.
  Exercise both channels through the real revision reader. Stand in for the
  GitHub transport, the local record and Nexus. No network or child programs.
#>
$ErrorActionPreference = 'Stop'
$rel = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/release'
. (Join-Path $rel 'Check-CollectionRevisions.ps1')
. (Join-Path $rel 'ReleaseRevision.ps1')
$script:passed = 0
$script:failed = 0
function Check([string]$what, [bool]$ok) {
    if ($ok) { $script:passed++; Write-Host "PASS  $what" }
    else { $script:failed++; Write-Host "FAIL  $what" }
}
function Get-ShipRecordedCollectionRevision { [pscustomobject]@{ Slug = 'sample'; Revision = 18 } }
function Get-DevCollection { [pscustomobject]@{ Slug = 'testdev'; Offset = 15 } }
function Read-RevisionNexus([string]$Slug) { if ($Slug -eq 'testdev') { return 3 }; return 18 }
function Invoke-RevisionApi { $script:issueCalls++; throw 'No issue call was expected' }
function gh { throw 'The offline fixture has no CLI' }
function Deployment([long]$id, [int]$build) {
    [pscustomobject]@{ id = $id; payload = [pscustomobject]@{ release = "build-1.3.$build" } }
}
$script:main = @([pscustomobject]@{ id = 8947064313; payload = '{"release":"build-1.3.358","run":99}' }, (Deployment 356 356))
$script:dev = @(370..365 | ForEach-Object { Deployment $_ $_ })
$script:states = @{
    '8947064313' = 'success'; '356' = 'success'; '370' = 'in_progress'; '369' = 'failure'
    '368' = 'inactive'; '367' = 'waiting'; '366' = 'success'; '365' = 'success'
}
$script:problem = ''
$script:issueCalls = 0
$script:reads = [Collections.Generic.List[string]]::new()
function Invoke-RestMethod($Uri, $Headers) {
    $path = $Uri -replace '^https://api\.github\.com/repos/[^/]+/[^/]+/', ''
    $script:reads.Add($path)
    switch -Regex -CaseSensitive ($path) {
        '^releases\?' {
            # Old reader: one reused installer, one published but unapplied build.
            return @('main-build-1.3.356','build-1.3.370' | ForEach-Object {
                [pscustomobject]@{ tag_name = $_; draft = $false; published_at = '2026-12-30T00:00:00Z' }
            })
        }
        '^deployments\?environment=(Main|Dev)&per_page=100&page=(\d+)$' {
            $list = if ($Matches[1] -eq 'Main') { $script:main } else { $script:dev }
            return ,@($list | Select-Object -Skip (([int]$Matches[2] - 1) * 100) -First 100)
        }
        '^deployments/(\d+)/statuses\?per_page=1$' {
            $id = $Matches[1]
            if ($id -eq '370') {
                if ($script:problem -eq 'unreadable status') { throw 'Could not read statuses' }
                if ($script:problem -eq 'empty status') { return ,@() }
                if ($script:problem -eq 'missing state') { return ,@([pscustomobject]@{}) }
                if ($script:problem -eq 'unknown state') { return ,@([pscustomobject]@{ state = 'unknown' }) }
            }
            return ,@([pscustomobject]@{ state = $script:states[$id] })
        }
        '^releases/tags/(build-1\.3\.(\d+))$' {
            $asset = [pscustomobject]@{ name = 'manifest.json'; id = [int]$Matches[2]; state = 'uploaded' }
            $name = if ($asset.id -eq 371) { 'Hotfix build-1.3.371 on build-1.3.358' } else { $Matches[1] }
            return [pscustomobject]@{ tag_name = $Matches[1]; name = $name; draft = $false; assets = @($asset) }
        }
        '^releases/assets/(\d+)$' {
            if ($Headers.Accept -ne 'application/octet-stream') { throw 'Expected the manifest bytes' }
            $b = [int]$Matches[1]
            if ($b -eq 366) {
                if ($script:problem -eq 'unreadable manifest') { throw 'Could not read the manifest' }
                if ($script:problem -eq 'wrong manifest') { $b = 370 }
                if ($script:problem -eq 'missing revision') { return '{"tag":"build-1.3.366"}' }
                if ($script:problem -eq 'invalid revision') { return '{"tag":"build-1.3.366","collectionRevision":[18]}' }
            }
            $revision = if ($b -in 356,366) { 17 } elseif ($b -eq 355) { 16 } else { 18 }
            return (@{ tag = "build-1.3.$b"; collectionRevision = $revision } | ConvertTo-Json -Compress)
        }
    }
    throw "No fixture for $path"
}

$before = $env:GH_TOKEN
try {
    $env:GH_TOKEN = 'offline'
    $m = Get-ChannelReleaseRevision main
    Check 'Main reused the 356 installer but runs the 358 build' ($m.Tag -eq 'build-1.3.358' -and $m.Revision -eq 18)
    $s = Get-RevisionState '.'
    Check 'the waiting, failed and inactive builds leave Dev behind and the rebuild open' ($s.Main -eq 18 -and $s.Dev -eq 17 -and !$s.Unread.Count -and $s.Behind.Count -eq 1 -and $s.Behind[0] -match 'dev runs names revision 17')
    Check 'only the deployed manifests were read' ($script:reads -contains 'releases/assets/366' -and !($script:reads -match '^releases\?|^releases/assets/(356|370)$'))
    $script:main = @((Deployment 8947064314 355)) + $script:main
    $script:states['8947064314'] = 'success'
    Check 'a rollback to a lower build wins by deployment order' ((Get-ChannelReleaseRevision main).Revision -eq 16)
    $script:states['371'] = 'success'
    $script:main = @(1..100 | ForEach-Object { [pscustomobject]@{ id = $_; payload = @{} } }) + @((Deployment 371 371))
    Check 'a Main-only hotfix is found past a page of untagged waits' ((Get-ChannelReleaseRevision main).Tag -eq 'build-1.3.371' -and $script:reads -contains 'deployments?environment=Main&per_page=100&page=2')
    $script:states['370'] = 'success'
    $s = Get-RevisionState '.'
    Check 'the rebuild is ready to close once both deployments succeed' ($s.Main -eq 18 -and $s.Dev -eq 18 -and !$s.Unread.Count -and !$s.Behind.Count)
    $script:states['370'] = 'in_progress'

    # 365 is an older success on 18. Falling back to it when 366's manifest
    # is unreadable would incorrectly settle the request for revision 18.
    foreach ($case in 'unreadable status','empty status','missing state','unknown state','unreadable manifest','wrong manifest','missing revision','invalid revision','no success') {
        $script:problem = $case
        if ($case -eq 'no success') { $script:states['366'] = 'error'; $script:states['365'] = 'inactive' }
        $s = Get-RevisionState '.'
        $untouched = $s.Unread.Count -eq 1 -and $s.Unread[0] -match '^dev' -and !$s.Behind.Count
        if ($untouched) { $untouched = (Sync-RevisionIssue $s) -match 'no issue was changed' }
        Check "no issue touched with $case on Dev" ($untouched -and $script:issueCalls -eq 0)
    }
} finally { $env:GH_TOKEN = $before }
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
