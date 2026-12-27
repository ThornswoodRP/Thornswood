<#
  test-6202-one-sign-in-per-job.ps1

      pwsh -NoProfile -File .\tests\test-6202-one-sign-in-per-job.ps1

  A release job signs nine times in about two and a half minutes. Until
  #6202 each time asked GitHub's token service for a new token, and on 10 Nov
  the third ask of a job timed out at GitHub's own front and stopped the
  release. Sign-OnRunner.ps1 now signs the job in to Azure once and every
  later call in the job uses that sign in. This runs its functions with a
  stand-in GitHub and a stand-in az, on any machine, and checks:

    1. the first call asks GitHub once, signs in with az using that token,
       gets the signing service's token at once, and writes sign-in.json
       with whose sign in it is and until when, never the token;
    2. the eight calls after it in the job ask GitHub nothing and run no az;
    3. with fewer than ten minutes of the sign in left, the next call signs
       in again, once;
    4. another client's call signs in for itself;
    5. when GitHub's one answer fails, the signing stops with what GitHub
       said, GitHub was asked once and no more, az never ran, and no sign
       in is written;
    6. when az login fails, or az gives no end time, it stops and says so;
    7. the signing client is fetched once for the job, not once a call;
    8. the job's signing.json names the job's client and this checkout's
       metadata;
    9. Sign-OnRunner.ps1 asks GitHub in one place, writes no token file, and
       hands Sign-Artifact.ps1 the job's signing.json; Sign-Artifact.ps1 asks
       GitHub for nothing.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$runner = Join-Path $repo 'scripts\release\Sign-OnRunner.ps1'
$artifact = Join-Path $repo 'scripts\release\Sign-Artifact.ps1'
$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-6202-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $work | Out-Null

# The functions only: the script stops before it signs anything.
$env:THORNSWOOD_SIGN_ON_RUNNER_FUNCTIONS = '1'
try { . $runner -Path 'unused' }
finally { Remove-Item Env:\THORNSWOOD_SIGN_ON_RUNNER_FUNCTIONS -ErrorAction SilentlyContinue }

# A stand-in GitHub that counts its asks, and a stand-in az that records
# every call and answers as the script tells it to.
$script:asks = 0
$script:githubFails = $false
$script:azCalls = [Collections.Generic.List[object]]::new()
$script:loginCode = 0
$script:tokenJson = ''
$script:githubToken = 'header.github-token-' + [Guid]::NewGuid().ToString('N') + '.sig'
$ask = {
    $script:asks++
    if ($script:githubFails) { throw 'upstream connect error or disconnect/reset before headers. retried and the latest reset reason: connection timeout' }
    return $script:githubToken
}
$az = {
    param([string[]]$A)
    $script:azCalls.Add(@($A))
    if ($A[0] -eq 'login') { return [pscustomobject]@{ Code = $script:loginCode; Out = @(); Err = @($(if ($script:loginCode) { 'AADSTS700016: application not found' })) } }
    return [pscustomobject]@{ Code = 0; Out = @($script:tokenJson); Err = @() }
}
function Reset([int]$untilMinutes) {
    $script:asks = 0; $script:azCalls.Clear(); $script:githubFails = $false; $script:loginCode = 0
    $script:tokenJson = (@{ accessToken = 'azure-access-token'; expires_on = $t0.AddMinutes($untilMinutes).ToUnixTimeSeconds(); tokenType = 'Bearer' } | ConvertTo-Json)
}

try {
    $t0 = [DateTimeOffset]::FromUnixTimeSeconds(1797000000)
    $dir = Join-Path $work 'job'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null

    # 1. The first call of the job.
    Reset 75
    $r = Open-RunnerSignIn -Dir $dir -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0
    Yes '1. the first call signs in' ($r.Why -eq '' -and $r.Asked)
    Yes '   asking GitHub once' ($script:asks -eq 1)
    $login = @($script:azCalls | Where-Object { $_[0] -eq 'login' })
    Yes '   with one az login as the client, in its tenant, with GitHub''s token' ($login.Count -eq 1 -and
        ($login[0] -join ' ') -match '--service-principal --username client-a --tenant tenant-a --federated-token ' -and $login[0] -contains $script:githubToken -and $login[0] -contains '--allow-no-subscriptions')
    $get = @($script:azCalls | Where-Object { $_[0] -eq 'account' })
    Yes '   then the signing service''s token, while GitHub''s is fresh' ($get.Count -eq 1 -and ($get[0] -join ' ') -match 'get-access-token --resource https://codesigning\.azure\.net' -and $script:azCalls.Count -eq 2 -and $script:azCalls[1][0] -eq 'account')
    Yes '   and it lasts until az says' ($r.Until -eq $t0.AddMinutes(75))
    $rec = Get-Content -LiteralPath (Join-Path $dir 'sign-in.json') -Raw
    Yes '   sign-in.json says whose sign in it is and until when' ($rec -match '"client":\s*"client-a"' -and $rec -match ('"until":\s*' + $t0.AddMinutes(75).ToUnixTimeSeconds()))
    Yes '   and holds no token' ($rec -notmatch [regex]::Escape($script:githubToken) -and $rec -notmatch 'azure-access-token')

    # 2. The eight calls after it, over the job's signing window.
    Reset 75
    $later = @(1..8 | ForEach-Object { Open-RunnerSignIn -Dir $dir -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0.AddSeconds(20 * $_) })
    Yes '2. the eight calls after it are signed in' (@($later | Where-Object { $_.Why -eq '' -and -not $_.Asked }).Count -eq 8)
    Yes '   GitHub was asked nothing more' ($script:asks -eq 0)
    Yes '   and az never ran' ($script:azCalls.Count -eq 0)

    # 3. Fewer than ten minutes left: one new sign in.
    Reset 140
    $r = Open-RunnerSignIn -Dir $dir -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0.AddMinutes(66)
    Yes '3. with nine minutes left, the next call signs in again' ($r.Why -eq '' -and $r.Asked -and $script:asks -eq 1 -and $r.Until -eq $t0.AddMinutes(140))
    Reset 140
    $r = Open-RunnerSignIn -Dir $dir -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0.AddMinutes(67)
    Yes '   and the call after that uses the new one' ($r.Why -eq '' -and -not $r.Asked -and $script:asks -eq 0)

    # 4. Another client.
    Reset 75
    $r = Open-RunnerSignIn -Dir $dir -Client 'client-b' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0.AddMinutes(68)
    Yes '4. another client''s call signs in for itself' ($r.Why -eq '' -and $r.Asked -and $script:asks -eq 1)

    # 5. GitHub's one answer fails, as on 10 Nov.
    $dir5 = Join-Path $work 'job5'
    New-Item -ItemType Directory -Force -Path $dir5 | Out-Null
    Reset 75
    $script:githubFails = $true
    $r = Open-RunnerSignIn -Dir $dir5 -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0
    Yes '5. when GitHub''s answer fails, the signing stops with what GitHub said' ($r.Why -match 'GitHub''s token service did not give this job its signing token' -and $r.Why -match 'connection timeout')
    Yes '   GitHub was asked once, not again' ($script:asks -eq 1)
    Yes '   az never ran' ($script:azCalls.Count -eq 0)
    Yes '   and no sign in was written' (-not (Test-Path -LiteralPath (Join-Path $dir5 'sign-in.json')))
    Reset 75
    $script:githubFails = $true
    $null = Open-RunnerSignIn -Dir $dir5 -Client 'client-a' -Tenant 'tenant-a' -AskGitHub { $script:asks++; return '' } -Az $az -Now $t0
    Yes '   an empty answer stops it too' ($script:asks -eq 1 -and $script:azCalls.Count -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $dir5 'sign-in.json')))

    # 6. az fails.
    Reset 75
    $script:loginCode = 1
    $r = Open-RunnerSignIn -Dir $dir5 -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0
    Yes '6. when az login fails, it stops and says what az said' ($r.Why -match 'az login with this job''s token exited 1' -and $r.Why -match 'AADSTS700016' -and $r.Why -notmatch [regex]::Escape($script:githubToken))
    Yes '   and asks az for nothing after it' ($script:azCalls.Count -eq 1)
    Reset 75
    $script:tokenJson = '{"accessToken":"x","tokenType":"Bearer"}'
    $r = Open-RunnerSignIn -Dir $dir5 -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0
    Yes '   when az gives no end time, it stops and says so' ($r.Why -match 'no end time' -and -not (Test-Path -LiteralPath (Join-Path $dir5 'sign-in.json')))
    Reset 75
    $script:tokenJson = '{"accessToken":"x","expiresOn":"2026-12-13 23:30:00.000000"}'
    $r = Open-RunnerSignIn -Dir $dir5 -Client 'client-a' -Tenant 'tenant-a' -AskGitHub $ask -Az $az -Now $t0
    Yes '   an older az''s expiresOn is read too' ($r.Why -eq '' -and $r.Until.Year -eq 2026 -and $r.Until.Month -eq 12)

    # 7. The signing client, once for the job.
    $script:saves = 0
    function Save-SigningClient([string]$Repo, $Pin, [scriptblock]$Fetch, [string]$Work) {
        $script:saves++
        $dll = Join-Path $Repo ('records\signing\client\' + $Pin.Id + '\bin\x64\Azure.CodeSigning.Dlib.dll')
        New-Item -ItemType File -Force -Path $dll | Out-Null
        return ''
    }
    $pin = [pscustomobject]@{ Id = 'Microsoft.ArtifactSigning.Client'; Version = '1'; Sha256 = 'x'; Url = 'https://nuget.test/x' }
    $dir7 = Join-Path $work 'job7'
    New-Item -ItemType Directory -Force -Path $dir7 | Out-Null
    $whys = @(1..9 | ForEach-Object { Install-RunnerSigningClient $dir7 $pin { } })
    Yes '7. the signing client is fetched once in nine calls' ($script:saves -eq 1 -and @($whys | Where-Object { $_ }).Count -eq 0)

    # 8. The job's signing.json.
    $cfgFile = Write-RunnerSigningConfig $repo $dir7
    $cfg = Get-Content -LiteralPath $cfgFile -Raw | ConvertFrom-Json
    Yes '8. the job''s signing.json names the job''s client' ([string]$cfg.dlib -eq (Join-Path $dir7 'records\signing\client\Microsoft.ArtifactSigning.Client\bin\x64\Azure.CodeSigning.Dlib.dll'))
    Yes '   and this checkout''s metadata, with signing on' ([string]$cfg.metadata -eq (Join-Path $repo 'records\signing\metadata.json') -and $cfg.enabled -eq $true -and $cfg.method -eq 'artifactsigning')

    # 9. The scripts themselves.
    $rs = [IO.File]::ReadAllText($runner)
    $as = [IO.File]::ReadAllText($artifact)
    Yes '9. Sign-OnRunner.ps1 asks GitHub for a token in one place' (([regex]::Matches($rs, 'ACTIONS_ID_TOKEN_REQUEST_URL \+')).Count -eq 1)
    Yes '   writes no token file' ($rs -notmatch 'AZURE_FEDERATED_TOKEN_FILE' -and $rs -notmatch 'azure-federated-token')
    Yes '   signs in through Open-RunnerSignIn and keeps az''s sign in in the job''s folder' ($rs -match 'Open-RunnerSignIn -Dir \$dir' -and $rs -match '\$env:AZURE_CONFIG_DIR = Join-Path \$dir')
    Yes '   and hands Sign-Artifact.ps1 the job''s signing.json' ($rs -match "Sign-Artifact\.ps1'\) -Path \`$p -Required -ConfigPath \`$cfg")
    Yes '   it writes nothing into the checkout''s records\signing' ($rs -notmatch "records\\signing\\signing\.json'")
    # 10. A call inside the workflow's own step leaves the step its client and
    # tenant: the move program is signed in vpk's step before vpk calls this
    # again (16 Dec 2026, run 49714448430). Between taking them away and giving
    # them back, nothing leaves the script.
    $gone = $rs.IndexOf('Remove-Item Env:\AZURE_CLIENT_ID')
    $back = $rs.IndexOf('$env:AZURE_CLIENT_ID = $signClient')
    Yes '10. Sign-OnRunner.ps1 gives the caller its AZURE_CLIENT_ID and AZURE_TENANT_ID back' ($gone -gt 0 -and $back -gt $gone -and $rs -match '\$signClient = \$env:AZURE_CLIENT_ID' -and $rs -match '\$signTenant = \$env:AZURE_TENANT_ID' -and $rs -match '\$env:AZURE_TENANT_ID = \$signTenant')
    Yes '    and nothing exits before it does' ($gone -gt 0 -and $back -gt $gone -and $rs.Substring($gone, $back - $gone) -notmatch '\bexit\b')
    Yes '   Sign-Artifact.ps1 asks GitHub for nothing' ($as -notmatch 'ACTIONS_ID_TOKEN_REQUEST' -and $as -notmatch 'Invoke-RestMethod')
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
