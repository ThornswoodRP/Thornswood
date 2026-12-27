<#
  test-release-asset-api.ps1

      pwsh -NoProfile -File .\scripts\tests\test-release-asset-api.ps1

  A site asset that a GitHub Release holds is read through the REST API's
  asset route, not GitHub's web download route.

  From 05:11 UTC on 9 Nov github.com answered 504 from its iad edge for every
  repository, measured from One, the VPS, the Oracle VM and a GitHub-hosted
  runner, while api.github.com served the same files. thornswood.net answers
  /feed[-dev]/assets/<sha256> with a redirect to github.com/<owner>/<repo>/
  releases/download/<tag>/<name> when a Release holds the file, and
  Get-FeedAssetFile followed it, so two merge releases stopped while staging
  dev's last release (Build-GameFiles.ps1, New-FeedRoot.ps1).

  What this proves, against a stand-in site on loopback and stand-ins for
  Invoke-RestMethod and Invoke-WebRequest (a function of the same name wins
  over the cmdlet), so nothing leaves the machine:
    1. a site that sends the bytes itself is read as before;
    2. a site that redirects to a Release's file never has the github.com
       address fetched: the Release is looked up by its tag (slashes and all),
       its assets are read page by page, and the file comes from
       /releases/assets/<id> as application/octet-stream;
    3. the Release is looked up once for many files;
    4. bytes that are not their sha256 are still refused, and a redirect to
       anywhere but a GitHub Release's file is refused, naming it.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}

. (Join-Path $Repo 'scripts\release\Read-JsonFile.ps1')
. (Join-Path $Repo 'scripts\release\Release-Baseline.ps1')
$realTransfer = (Get-Item Function:\Invoke-ReleaseAssetTransfer).ScriptBlock
$script:stallApiBody = ''
$script:stallApiMetadata = ''
$script:ghAsked = 0

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('release-asset-api-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
function Sha([byte[]]$b) { -join ([Security.Cryptography.SHA256]::HashData($b) | ForEach-Object { $_.ToString('x2') }) }

# Three files: one the site sends itself, two a Release holds, and one whose
# bytes the Release has wrong.
$own = [Text.Encoding]::UTF8.GetBytes('the site sends this one itself')
$a1 = [Text.Encoding]::UTF8.GetBytes('a file the Release holds')
$a2 = [Text.Encoding]::UTF8.GetBytes('another file the Release holds')
$bad = [Text.Encoding]::UTF8.GetBytes('the name says other bytes')
$ownSha = Sha $own; $a1Sha = Sha $a1; $a2Sha = Sha $a2
$badSha = Sha ([Text.Encoding]::UTF8.GetBytes('what the name promises'))
$tag = 'release/dev/20261102-120542-dev'
$byId = @{ 11 = $a1; 12 = $a2; 13 = $bad }
$asset = @{ $a1Sha = 11; $a2Sha = 12; $badSha = 13 }

# ---- the stand-in site --------------------------------------------------------
# On a port the system picks and this harness keeps until it ends, so
# nothing else can take it between the pick and the use (#1703, #9106).
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$site = "http://127.0.0.1:$port"
# The job waits for a connection or for $stop, so it ends when told to and
# never sits in a call the listener's Stop has to break (#8256).
$stop = [Threading.ManualResetEvent]::new($false)
$job = Start-ThreadJob -ArgumentList $listener, $ownSha, $own, $tag, $stop -ScriptBlock {
    param($l, $ownSha, $own, $tag, $stop)
    while ($true) {
        try { $wait = $l.BeginAcceptTcpClient($null, $null) } catch { break }
        if ([Threading.WaitHandle]::WaitAny(@($wait.AsyncWaitHandle, $stop)) -ne 0) { break }
        try { $c = $l.EndAcceptTcpClient($wait) } catch { break }
        try {
            $s = $c.GetStream()
            $r = [IO.StreamReader]::new($s, [Text.Encoding]::ASCII, $false, 1024, $true)
            $first = [string]$r.ReadLine()
            while ($r.ReadLine()) { }
            $name = ($first -split ' ')[1].Split('?')[0].Split('/')[-1]
            $body = [byte[]]@()
            if ($name -eq $ownSha) {
                $head = "HTTP/1.1 200 OK`r`n"
                $body = $own
            } elseif ($name -eq 'elsewhere') {
                $head = "HTTP/1.1 302 Found`r`nLocation: https://example.com/elsewhere`r`n"
            } else {
                $head = "HTTP/1.1 302 Found`r`nLocation: https://github.com/ThornswoodRP/Thornswood/releases/download/" + $tag + '/' + $name + "`r`n"
            }
            $h = [Text.Encoding]::ASCII.GetBytes($head + "Content-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
            $s.Write($h, 0, $h.Length)
            if ($body.Length) { $s.Write($body, 0, $body.Length) }
            $s.Flush()
        } catch { } finally { $c.Close() }
    }
}

# ---- stand-ins for GitHub's REST API -----------------------------------------
$script:asked = [Collections.Generic.List[string]]::new()
function Invoke-RestMethod {
    param([string]$Uri, $Headers)
    $script:asked.Add($Uri)
    if ($Uri -eq 'https://api.github.com/repos/ThornswoodRP/Thornswood/releases/tags/' + $tag) { return [pscustomobject]@{ id = 431863389 } }
    if ($Uri -like 'https://api.github.com/repos/ThornswoodRP/Thornswood/releases/431863389/assets?per_page=100&page=*') {
        $page = [int]($Uri -replace '.*page=', '')
        # Returned whole, as PowerShell 7's Invoke-RestMethod returns a JSON array.
        if ($page -eq 1) {
            $list = [Collections.Generic.List[object]]::new()
            foreach ($i in 1..99) { $list.Add([pscustomobject]@{ name = ('filler' + $i); id = 1000 + $i; state = 'uploaded' }) }
            $list.Add([pscustomobject]@{ name = $a1Sha; id = 11; state = 'uploaded' })
            return , $list.ToArray()
        }
        if ($page -eq 2) {
            return , @([pscustomobject]@{ name = $a2Sha; id = 12; state = 'uploaded' }, [pscustomobject]@{ name = $badSha; id = 13; state = 'uploaded' })
        }
        return , @()
    }
    throw "the stand-in API was asked for $Uri"
}
function Invoke-WebRequest {
    param([string]$Uri, $Headers, [string]$OutFile, [switch]$UseBasicParsing)
    $script:asked.Add($Uri)
    if ($Uri -like '*github.com/*/releases/download/*') { throw 'the web download route was fetched' }
    $m = [regex]::Match($Uri, '^https://api\.github\.com/repos/ThornswoodRP/Thornswood/releases/assets/(\d+)$')
    if (-not $m.Success -or [string]$Headers['Accept'] -ne 'application/octet-stream') { throw "the stand-in API was asked for $Uri" }
    [IO.File]::WriteAllBytes($OutFile, $byId[[int]$m.Groups[1].Value])
}

# Only the GitHub endpoint is replaced; the stalled-body cases below execute
# the production streaming implementation against a real loopback socket.
function Invoke-ReleaseAssetTransfer {
    param([string]$Url, [hashtable]$Headers, [string]$Part, [Threading.CancellationToken]$CancellationToken)
    if ($Part) {
        if ($script:stallApiBody) { return (& $realTransfer $script:stallApiBody @{ 'User-Agent' = 'Thornswood-Asset-Test' } $Part $CancellationToken) }
        Invoke-WebRequest -Uri $Url -Headers $Headers -OutFile $Part -UseBasicParsing
    } else {
        if ($script:stallApiMetadata) { return (& $realTransfer $script:stallApiMetadata @{ 'User-Agent' = 'Thornswood-Asset-Test' } '' $CancellationToken) }
        Invoke-RestMethod -Uri $Url -Headers $Headers
    }
}

# The sign-in. Save-ReleaseAsset takes GH_TOKEN, then GITHUB_TOKEN, then asks
# gh auth token, inside each transfer's deadline. The gate hands its harness
# jobs no token, and GitHub's Windows images carry gh, so until #7917 every
# Release file here started that machine's gh: five of the six processes the
# Windows gate counted for this harness. In the stalled GitHub cases that start
# was inside the one-second budget, so on a share whose four cores were 92%
# busy the client could reach the stalled socket after the budget was gone.
# A stand-in answers at once, as a machine with no sign-in does, and the
# tokens a developer's own shell may hold are put aside for the run.
function gh {
    $script:ghAsked++
    if (($args -join ' ') -ne 'auth token') { throw "the stand-in gh was asked: $args" }
}
$keptTokens = @{}
foreach ($n in 'GH_TOKEN', 'GITHUB_TOKEN') {
    $keptTokens[$n] = [Environment]::GetEnvironmentVariable($n)
    [Environment]::SetEnvironmentVariable($n, $null)
}

try {
    $f = Get-FeedAssetFile "$site/feed-dev/assets/$ownSha" $ownSha (Join-Path $tmp 'own') '' $site
    Yes '1. the bytes the site sends itself are read as before' ((Sha ([IO.File]::ReadAllBytes($f))) -eq $ownSha)
    Yes '   and GitHub is not asked' ($script:asked.Count -eq 0)

    $f1 = Get-FeedAssetFile "$site/feed-dev/assets/$a1Sha" $a1Sha (Join-Path $tmp 'a1') '' $site
    $f2 = Get-FeedAssetFile "$site/feed-dev/assets/$a2Sha" $a2Sha (Join-Path $tmp 'a2') '' $site
    Yes '2. a file a Release holds comes through the API, its sha256 checked' ((Sha ([IO.File]::ReadAllBytes($f1))) -eq $a1Sha)
    Yes '   from the second page of the Release''s assets too' ((Sha ([IO.File]::ReadAllBytes($f2))) -eq $a2Sha)
    Yes '   and the github.com download route is never fetched' (-not ($script:asked | Where-Object { $_ -like '*github.com/*/releases/download/*' }))
    Yes '   the Release is asked for by its tag, slashes and all' ($script:asked -contains ('https://api.github.com/repos/ThornswoodRP/Thornswood/releases/tags/' + $tag))
    $tags = @($script:asked | Where-Object { $_ -like '*/releases/tags/*' }).Count
    Yes ('3. the Release is looked up once for both files (' + $tags + ')') ($tags -eq 1)

    $said = ''
    try { [void](Get-FeedAssetFile "$site/feed-dev/assets/$badSha" $badSha (Join-Path $tmp 'bad') '' $site) } catch { $said = $_.Exception.Message }
    Yes '4. bytes that are not their sha256 are still refused' ($said -match 'is not the bytes its name says' -and -not (Test-Path -LiteralPath (Join-Path $tmp 'bad')))
    $said = ''
    try { Save-SiteAsset "$site/feed-dev/assets/elsewhere" (Join-Path $tmp 'elsewhere.part') } catch { $said = $_.Exception.Message }
    Yes '   an unsupported redirect is refused without logging its URL' ($said -match 'not a GitHub Release' -and $said -notmatch 'example\.com|elsewhere')

    # Headers and the first body byte arrive immediately; the rest never
    # arrives within the requested complete-transfer budget. The socket is
    # bound to port zero before the worker starts, without a free-port race.
    foreach ($route in 'site', 'GitHub redirect', 'GitHub metadata') {
    $body = if ($route.StartsWith('site')) { $own } else { $a1 }
    $stall = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $stall.Start()
    $stallUrl = 'http://127.0.0.1:' + $stall.LocalEndpoint.Port
    $ready = [Threading.ManualResetEventSlim]::new($false)
    $bodySent = [Threading.ManualResetEventSlim]::new($false)
    # Set when the transfer is over, so the worker ends by itself. Stopping a
    # pipeline that is ending makes PowerShell cancel what it has just thrown
    # away, and that ended this whole process on a gate runner (#10034).
    $over = [Threading.ManualResetEventSlim]::new($false)
    $clock = [Diagnostics.Stopwatch]::new()
    $reached = [hashtable]::Synchronized(@{})
    $stallJob = Start-ThreadJob -ArgumentList $stall, $body, $ready, $bodySent, $over, $clock, $reached -ScriptBlock {
        param($server, $body, $ready, $bodySent, $over, $clock, $reached)
        $socket = $null
        try {
            $ready.Set()
            $socket = $server.AcceptTcpClient()
            $reached.Ms = $clock.ElapsedMilliseconds
            $stream = $socket.GetStream()
            $request = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
            while ($request.ReadLine()) {}
            $request.Dispose()
            $header = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
            $stream.Write($header, 0, $header.Length)
            $stream.Write($body, 0, 1)
            $stream.Flush()
            $bodySent.Set()
            $over.Wait()
            $stream.Write($body, 1, $body.Length - 1)
        } catch {} finally { if ($socket) { $socket.Dispose() } }
    }
    $existing = Join-Path $tmp 'verified-existing'
    [IO.File]::WriteAllText($existing, 'already verified bytes')
    $said = ''
    try {
        $started = $ready.Wait(5000)
        Yes ("   the $route stall worker is ready before the transfer starts") $started
        if (-not $started) { throw 'The stalled-body fixture did not start.' }
        $clock.Start()
        $fetchUrl = "$stallUrl/feed-dev/assets/$ownSha"; $fetchSha = $ownSha; $fetchSite = $stallUrl
        if (-not $route.StartsWith('site')) {
            if ($route -eq 'GitHub metadata') { $script:ReleaseAssetIds = @{}; $script:stallApiMetadata = $stallUrl }
            else { $script:stallApiBody = $stallUrl }
            $fetchUrl = "$site/feed-dev/assets/$a1Sha"; $fetchSha = $a1Sha; $fetchSite = $site
        }
        try { [void](Get-FeedAssetFile $fetchUrl $fetchSha $existing '' $fetchSite ([TimeSpan]::FromSeconds(1))) }
        catch { $said = $_.Exception.Message }
        $clock.Stop()
        $at = if ($reached.ContainsKey('Ms')) { [string]$reached.Ms + ' ms into its 1 s budget' } else { 'never, in its 1 s budget' }
        Yes ("   the $route response sent headers and a partial body (the client reached it $at)") $bodySent.IsSet
        Yes ("5. the $route deadline includes the body after headers have arrived") ($said -match 'timed out' -and $clock.Elapsed.TotalSeconds -lt 3)
        Yes ("   a stalled $route transfer leaves the verified destination unchanged") ([IO.File]::ReadAllText($existing) -ceq 'already verified bytes')
        Yes ("   a stalled $route transfer leaves no partial file to accept later") (-not (Test-Path -LiteralPath ($existing + '.part')))
    } finally {
        $script:stallApiBody = ''
        $script:stallApiMetadata = ''
        # The listener first: a worker nobody reached is still in its accept.
        $stall.Stop()
        $over.Set()
        $null = Wait-Job $stallJob
        Remove-Job $stallJob
        $ready.Dispose(); $bodySent.Dispose(); $over.Dispose()
    }
    }
    Yes ("6. every sign-in lookup went to the stand-in gh, none to this machine's own ({0} asked)" -f $script:ghAsked) (
        $script:ghAsked -gt 0 -and (Get-Command gh).CommandType -eq 'Function')
}
finally {
    foreach ($n in $keptTokens.Keys) { [Environment]::SetEnvironmentVariable($n, $keptTokens[$n]) }
    $null = $stop.Set()
    $null = Wait-Job $job
    Remove-Job $job -Force -ErrorAction SilentlyContinue
    $stop.Dispose()
    $listener.Stop()
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Done
