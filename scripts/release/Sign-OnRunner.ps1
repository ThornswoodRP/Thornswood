<#
  Sign-OnRunner.ps1

  Signs files with ThornswoodRelease on GitHub's Windows runner, in a run of
  main's own workflow, and holds each to the launcher's own check before it
  says yes (#5180). Two workflows use it: deploy-agent.yml for the agent
  program and its catalog, and merge-release.yml for the launcher, the
  Velopack packages' files and each Release's catalog (#5179).

      pwsh -File scripts/release/Sign-OnRunner.ps1 -Path <file> [-Path <file> ...]

  HOW IT SIGNS. The way the launcher was first signed on a runner (#2163
  section 8): Microsoft's signing client at the version and
  sha256 Setup-ShipMachine.ps1 pins, lifted out of it by the parser so the pin
  lives in one place; signing.json from the tracked template; and a sign in
  to Azure with a federated (OIDC) token GitHub mints for this job in the
  "release" environment. No secret is stored anywhere. Sign-Artifact.ps1
  -Required does the signing.

  ONE SIGN IN FOR THE WHOLE JOB (#6202). A release job calls this nine times
  (the launcher, the move program, Velopack's three programs for dev and
  again for main, one call each, and the catalog), all within about two and
  a half minutes (measured on run 49055558654, 13 Dec 2026). Until #6202
  every call asked GitHub's token service for a new token, fetched the
  signing client from nuget.org again, and every signtool call traded the
  token with Microsoft's sign in service again: nine asks of GitHub, nine
  downloads and twelve sign ins for one release. On 10 Nov the third ask of
  run 42866183644 got "upstream connect error or disconnect/reset before
  headers ... connection timeout" from GitHub's own front, 13 seconds after
  the second had been answered, and the release stopped. The token service
  is GitHub's; how often a job needs it is ours.
  So the first call in a job does it once, into a folder under RUNNER_TEMP
  that the job's later calls find (the runner empties it after the job):
    - the signing client, fetched and held to its pin;
    - signing.json, naming that client and records\signing\metadata.json;
    - one ask of GitHub for the job's token, which is never written to a file;
    - az login with that token, then az account get-access-token for the
      signing service, so both trades with Microsoft happen while the token
      is fresh. The az sign in lives in that folder (AZURE_CONFIG_DIR), and
      sign-in.json there says whose it is and until when, never the token.
  Every signtool call after it takes its access token from that az sign in
  (the signing client's own credential chain finds az, as the fork's
  thornswood-sign-manifest.yml has signed since #2903). A token from
  Microsoft lasts an hour or more; when fewer than ten minutes of it are
  left, the next call signs in again, which a release job of today never
  reaches. GitHub's answer is not asked twice for one sign in: when the one
  ask fails, the signing stops and says what GitHub said.

  WHAT IT HOLDS EACH FILE TO. Get-PublishSignRefusal (Assert-PublishSigned.ps1):
  Authenticode Valid, the Subject naming ExpectedSigner from
  launcher\app\Updater.cs, and launcher\app\Signature.cs passing, which is
  the same check the agent makes on the box before it applies anything.

  WHAT IT REFUSES. A run that is not on GitHub's runner, not a run on main
  (only main's workflow may sign, #3930), or has no OIDC token to ask for.
  Exit 0 when every file is signed and passes, 1 otherwise, with why.

  tests\test-6202-one-sign-in-per-job.ps1 runs the functions below with a
  stand-in GitHub and a stand-in az.

  Keep it ASCII.
#>
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string[]]$Path)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

# The resource the signing client asks az for (Artifact Signing's own).
$SigningResource = 'https://codesigning.azure.net'

# The job's sign in, as sign-in.json in $Dir has it: Client and Until (a
# DateTimeOffset), or $null when there is none to read.
function Read-RunnerSignIn([string]$Dir) {
  $f = Join-Path $Dir 'sign-in.json'
  if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { return $null }
  try { $r = Get-Content -LiteralPath $f -Raw | ConvertFrom-Json } catch { return $null }
  if (-not $r -or -not $r.client -or -not $r.until) { return $null }
  return [pscustomobject]@{ Client = [string]$r.client; Until = [DateTimeOffset]::FromUnixTimeSeconds([long]$r.until) }
}

# The signing client, fetched once for the job into $Dir and held to its pin
# (Save-SigningClient refuses any other bytes and puts nothing in place).
# '' when it is there, or why not.
function Install-RunnerSigningClient([string]$Dir, $Pin, [scriptblock]$Fetch) {
  $dlib = Join-Path $Dir ('records\signing\client\' + $Pin.Id + '\bin\x64\Azure.CodeSigning.Dlib.dll')
  if (Test-Path -LiteralPath $dlib -PathType Leaf) { return '' }
  return (Save-SigningClient $Dir $Pin $Fetch (Join-Path $Dir 'download'))
}

# Signs the job in to Azure once, or finds it signed in already. $AskGitHub
# returns the OIDC token (or throws what GitHub said); $Az takes az's
# arguments as one array, runs az with them and returns Code, Out (what az
# wrote) and Err (what it complained of). Returns Why ('' when signed
# in), Asked (whether GitHub was asked) and Until.
function Open-RunnerSignIn {
  param([string]$Dir, [string]$Client, [string]$Tenant, [scriptblock]$AskGitHub, [scriptblock]$Az, [DateTimeOffset]$Now)
  $had = Read-RunnerSignIn $Dir
  if ($had -and $had.Client -eq $Client -and $had.Until -gt $Now.AddMinutes(10)) {
    return [pscustomobject]@{ Why = ''; Asked = $false; Until = $had.Until }
  }
  $jwt = ''
  try { $jwt = [string](& $AskGitHub) }
  catch {
    return [pscustomobject]@{ Why = ('GitHub''s token service did not give this job its signing token, and it is asked once (#6202): ' + $_.Exception.Message); Asked = $true; Until = $null }
  }
  if (-not $jwt) { return [pscustomobject]@{ Why = 'GitHub answered the request for this job''s signing token with no token'; Asked = $true; Until = $null } }
  # Masked before anything could print it.
  Write-Host ('::add-mask::' + $jwt)
  $login = & $Az @('login', '--service-principal', '--username', $Client, '--tenant', $Tenant, '--federated-token', $jwt, '--allow-no-subscriptions', '--only-show-errors', '--output', 'none')
  $jwt = $null
  if ($login.Code -ne 0) {
    return [pscustomobject]@{ Why = ('az login with this job''s token exited ' + $login.Code + ': ' + ((@($login.Err) | Select-Object -Last 3) -join ' | ')); Asked = $true; Until = $null }
  }
  $got = & $Az @('account', 'get-access-token', '--resource', $SigningResource, '--only-show-errors', '--output', 'json')
  if ($got.Code -ne 0) {
    return [pscustomobject]@{ Why = ('az gave no token for the signing service, exit ' + $got.Code + ': ' + ((@($got.Err) | Select-Object -Last 3) -join ' | ')); Asked = $true; Until = $null }
  }
  $until = $null
  try {
    $t = (@($got.Out) -join "`n") | ConvertFrom-Json
    if ($t.accessToken) { Write-Host ('::add-mask::' + [string]$t.accessToken) }
    if ($t.PSObject.Properties['expires_on'] -and $t.expires_on) { $until = [DateTimeOffset]::FromUnixTimeSeconds([long]$t.expires_on) }
    elseif ($t.expiresOn) { $until = [DateTimeOffset]::new([datetime]::Parse([string]$t.expiresOn, [Globalization.CultureInfo]::InvariantCulture)) }
  } catch { $until = $null }
  if (-not $until) { return [pscustomobject]@{ Why = 'az answered for the signing service with no end time it could read'; Asked = $true; Until = $null } }
  $rec = [ordered]@{ client = $Client; until = $until.ToUnixTimeSeconds(); signedIn = $Now.ToUnixTimeSeconds() }
  [IO.File]::WriteAllText((Join-Path $Dir 'sign-in.json'), ($rec | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
  return [pscustomobject]@{ Why = ''; Asked = $true; Until = $until }
}

# signing.json for the job: the template's, with its dlib the job's client and
# its metadata this checkout's records\signing\metadata.json.
function Write-RunnerSigningConfig([string]$Repo, [string]$Dir) {
  $cfg = Get-Content -LiteralPath (Join-Path $Repo 'records\signing\signing.template.json') -Raw | ConvertFrom-Json
  $cfg.dlib = Join-Path $Dir ([string]$cfg.dlib)
  $cfg.metadata = Join-Path $Repo ([string]$cfg.metadata)
  $file = Join-Path $Dir 'signing.json'
  [IO.File]::WriteAllText($file, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
  return $file
}

# Dot-sourced by the harness for the functions above; it stops here.
if ($env:THORNSWOOD_SIGN_ON_RUNNER_FUNCTIONS -eq '1') { return }

if (-not $env:GITHUB_ACTIONS) { Write-Host '::error::Sign-OnRunner.ps1 signs on GitHub''s runner only'; exit 1 }
if ($env:GITHUB_REF -ne 'refs/heads/main') { Write-Host "::error::only a run on main signs (#3930); this run is on $($env:GITHUB_REF)"; exit 1 }
if (-not $env:AZURE_CLIENT_ID -or -not $env:AZURE_TENANT_ID) { Write-Host '::error::the AZURE_SIGNING_CLIENT_ID and AZURE_SIGNING_TENANT_ID repository variables are not set'; exit 1 }
if (-not $env:ACTIONS_ID_TOKEN_REQUEST_URL -or -not $env:ACTIONS_ID_TOKEN_REQUEST_TOKEN) { Write-Host '::error::GitHub gave this job no OIDC token to ask for (id-token: write and the release environment)'; exit 1 }
foreach ($p in $Path) { if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { Write-Host "::error::there is no file at $p to sign"; exit 1 } }

# The signing client, at the pin Setup-ShipMachine.ps1 holds.
$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts\release\Setup-ShipMachine.ps1'))
$t = $null; $e = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($src, [ref]$t, [ref]$e)
foreach ($name in 'Get-SigningClientPin', 'Get-Sha256', 'Save-Url', 'Save-SigningClient') {
  $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
  if (-not $fn) { Write-Host "::error::Setup-ShipMachine.ps1 has no $name"; exit 1 }
  . ([scriptblock]::Create($fn.Extent.Text))
}

# The job's folder (ONE SIGN IN FOR THE WHOLE JOB).
$dir = Join-Path $env:RUNNER_TEMP 'thornswood-signing'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$why = Install-RunnerSigningClient $dir (Get-SigningClientPin) ${function:Save-Url}
if ($why) { Write-Host ('::error::' + $why); exit 1 }
$cfg = Write-RunnerSigningConfig $repo $dir

$env:AZURE_CONFIG_DIR = Join-Path $dir 'azure'
$ask = {
  $answer = Invoke-RestMethod -Uri ($env:ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=api://AzureADTokenExchange') -Headers @{ Authorization = ('bearer ' + $env:ACTIONS_ID_TOKEN_REQUEST_TOKEN) } -ErrorAction Stop
  return [string]$answer.value
}
$az = {
  param([string[]]$A)
  $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $out = [Collections.Generic.List[string]]::new(); $err = [Collections.Generic.List[string]]::new()
  try { & az @A 2>&1 | ForEach-Object { if ($_ -is [Management.Automation.ErrorRecord]) { $err.Add([string]$_) } else { $out.Add([string]$_) } } }
  finally { $ErrorActionPreference = $was }
  return [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($out); Err = @($err) }
}
$in = Open-RunnerSignIn -Dir $dir -Client $env:AZURE_CLIENT_ID -Tenant $env:AZURE_TENANT_ID -AskGitHub $ask -Az $az -Now ([DateTimeOffset]::UtcNow)
if ($in.Why) { Write-Host ('::error::' + $in.Why); exit 1 }
$untilText = $in.Until.ToUniversalTime().ToString('HH:mm:ss') + ' UTC'
if ($in.Asked) { Write-Host "signed in to Azure for this job, once; the sign in lasts until $untilText" }
else { Write-Host "the job's sign in to Azure lasts until $untilText; GitHub is not asked again" }

# The signing client's credential chain then finds the az sign in and nothing
# else, as in the fork's signing job: the job's client and tenant were for
# the sign in only.
# They go back once the files are signed: the workflow runs this inside its
# own step's PowerShell too (the move program, then vpk in the same step),
# and a later call in that step needs them. On 16 Dec 2026 the merge release
# signed the move program, then vpk's call found neither and stopped the
# first Dev release in twelve days (run 49714448430).
$signClient = $env:AZURE_CLIENT_ID
$signTenant = $env:AZURE_TENANT_ID
Remove-Item Env:\AZURE_CLIENT_ID, Env:\AZURE_TENANT_ID -ErrorAction SilentlyContinue

. (Join-Path $repo 'scripts\release\Assert-PublishSigned.ps1')
$expected = Get-ExpectedSignerFragment -RepoRoot $repo

$failed = ''
foreach ($p in $Path) {
  & (Join-Path $repo 'scripts\release\Sign-Artifact.ps1') -Path $p -Required -ConfigPath $cfg
  if ($LASTEXITCODE -ne 0) { $failed = $p; break }
}
$env:AZURE_CLIENT_ID = $signClient
$env:AZURE_TENANT_ID = $signTenant
if ($failed) { Write-Host "::error::signing $failed failed"; exit 1 }

foreach ($p in $Path) {
  $refusal = Get-PublishSignRefusal -Path $p -ExpectedSigner $expected
  if ($refusal) { Write-Host ('::error::' + $refusal); exit 1 }
  Write-Host ('signed and accepted by the launcher''s own check: ' + (Split-Path -Leaf $p))
}
exit 0
