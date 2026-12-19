<#
  test-8936-vortex-nexus-sign-in.ps1

      pwsh -NoProfile -File .\tests\test-8936-vortex-nexus-sign-in.ps1

  #8936. On 13 Dec a tester pressed the launcher's collection button and met
  Vortex's own box, "Not logged in: You have to be logged in with Nexus Mods
  to install collections.", with Continue as its only button, straight after
  Vortex's ENOTFOUND for api.nexusmods.com. Nothing before it had said a word.

  Vortex keeps its sign-in in two halves of state.v2 (Nexus-Mods/Vortex,
  nexus_integration/selectors.ts isLoggedIn and collections/index.ts
  resume-collection): the sign-in under confidential###account###nexus###
  (OAuthCredentials, or an APIKey), and the account it belongs to under
  persistent###nexus###userInfo. Resuming a collection checks only the
  account. Vortex up to 2.6.3 cleared the account whenever it started without
  reaching Nexus Mods (updateToken's catch), which leaves a sign-in with no
  account, no Log in button and every collection refused; 2.7.0 keeps it.

  The launcher now reads both halves and Vortex's version
  (launcher\app\VortexProfileState.cs, Nexus and DropsAccountOffline) before
  its collection buttons hand Vortex anything (Shell.cs OpenCollection,
  ShellCollection.cs VortexSignInBox). This holds:

    1. the reader, on LevelDB folders written by
       tests\fixtures\vortex-state-rows.py, the writer the reader's own
       fixtures use: signed in, signed out, a sign-in with no account, the
       account deleted in the log the way 2.6.3 deletes it, an empty key, an
       account with no sign-in, and no state at all;
    2. which Vortex versions lose the account;
    3. that every way the button hands Vortex the collection asks the sign-in
       first, that a Vortex older than 2.7 is sent to its download page
       first, and the words say how to sign in. Patrick's own Vortex on
       13 Dec was 2.12.0, the newest stable release, and the tester's 2.6.3.

  Read only apart from files under its own temp folder.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pass = 0; $fail = 0
function Yes($what, $cond) {
  if ($cond) { $script:pass++; Write-Host "PASS  $what" -ForegroundColor Green }
  else       { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

. (Join-Path $repo 'scripts\mods\LoadOrder.ps1')
Import-VortexStateReader
$S = [Thornswood.VortexProfileState+NexusSignIn]

$root = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-8936-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$cases = Join-Path $root 'cases'
$null = New-Item -ItemType Directory -Force -Path $cases
$spec = [ordered]@{}
function Row([string]$key, $json) { [pscustomobject]@{ key = $key; value = $json } }
function Case([string]$name, [object[]]$table, [object[]]$log) { $spec[$name] = [ordered]@{ table = $table; log = $log } }
$oauth = 'confidential###account###nexus###OAuthCredentials###'
$token   = Row ($oauth + 'token') '"eyJhbGciOi.payload.sig"'
$refresh = Row ($oauth + 'refreshToken') '"refresh"'
$apikey  = Row 'confidential###account###nexus###APIKey' '"a-personal-key"'
$account = Row 'persistent###nexus###userInfo###userId' '187923'
$name    = Row 'persistent###nexus###userInfo###name' '"Tester"'
function Version([string]$v) { Row 'app###appVersion' ('"' + $v + '"') }

Case 'n-signed-in'      @($token, $refresh, $account, $name, (Version '2.12.0')) @()
Case 'n-apikey'         @($apikey, $account, (Version '1.16.9')) @()
Case 'n-signed-out'     @((Version '2.12.0')) @()
Case 'n-no-account'     @($token, $refresh, (Version '2.6.3')) @()
Case 'n-account-wiped'  @($token, $refresh, $account, $name, (Version '2.6.3')) @(
  (Row 'persistent###nexus###userInfo###userId' $null), (Row 'persistent###nexus###userInfo###name' $null))
Case 'n-logged-out'     @($token, $refresh, $account, $name, (Version '2.12.0')) @(
  (Row ($oauth + 'token') $null), (Row ($oauth + 'refreshToken') $null),
  (Row 'persistent###nexus###userInfo###userId' $null), (Row 'persistent###nexus###userInfo###name' $null))
Case 'n-empty-key'      @((Row 'confidential###account###nexus###APIKey' '""'), $account) @()
Case 'n-account-only'   @($account, $name) @()
Case 'n-signed-in-log'  @((Version '2.12.0')) @($token, $refresh, $account)
Case 'n-other-service'  @((Row 'confidential###account###steam###token' '"x"'), $account) @()

function Read-SignIn([string]$case) {
  $dir = Join-Path $cases "$case\Vortex\state.v2"
  $open = $false; $version = ''
  $got = [Thornswood.VortexProfileState]::Nexus($dir, [ref]$open, [ref]$version)
  [pscustomobject]@{ SignIn = $got; Open = $open; Version = $version }
}

try {
  $specPath = Join-Path $root 'cases.json'
  [IO.File]::WriteAllText($specPath, (ConvertTo-Json -InputObject $spec -Depth 6), (New-Object Text.UTF8Encoding($false)))
  $python = if (Get-Command python -ErrorAction SilentlyContinue) { 'python' } else { 'python3' }
  & $python (Join-Path $repo 'tests\fixtures\vortex-state-rows.py') $cases $specPath
  if ($LASTEXITCODE) { throw 'tests\fixtures\vortex-state-rows.py could not write the cases' }

  # ---- 1. the reader ----------------------------------------------------------
  $r = Read-SignIn 'n-signed-in'
  Yes 'a sign-in and its account read as SignedIn' ($r.SignIn -eq $S::SignedIn)
  Yes 'with the version Vortex last wrote, 2.12.0' ($r.Version -eq '2.12.0')
  Yes 'and not open: nothing holds the database' (-not $r.Open)

  $r = Read-SignIn 'n-apikey'
  Yes 'an API key with its account reads as SignedIn (older Vortex)' ($r.SignIn -eq $S::SignedIn -and $r.Version -eq '1.16.9')

  Yes 'no sign-in at all reads as SignedOut' ((Read-SignIn 'n-signed-out').SignIn -eq $S::SignedOut)

  $r = Read-SignIn 'n-no-account'
  Yes 'a sign-in with no account reads as NoAccount' ($r.SignIn -eq $S::NoAccount -and $r.Version -eq '2.6.3')

  Yes 'the account deleted in the log, as 2.6.3 deletes it offline, reads as NoAccount' ((Read-SignIn 'n-account-wiped').SignIn -eq $S::NoAccount)
  Yes 'a log out in the log (sign-in and account deleted) reads as SignedOut' ((Read-SignIn 'n-logged-out').SignIn -eq $S::SignedOut)
  Yes 'an empty API key is no sign-in, as Vortex''s truthy check has it' ((Read-SignIn 'n-empty-key').SignIn -eq $S::SignedOut)
  Yes 'an account with no sign-in reads as SignedOut' ((Read-SignIn 'n-account-only').SignIn -eq $S::SignedOut)
  Yes 'a sign-in written to the log after the table reads as SignedIn' ((Read-SignIn 'n-signed-in-log').SignIn -eq $S::SignedIn)
  Yes 'another service''s sign-in is not a Nexus one' ((Read-SignIn 'n-other-service').SignIn -eq $S::SignedOut)

  $empty = Join-Path $root 'empty\Vortex\state.v2'
  $null = New-Item -ItemType Directory -Force -Path $empty
  $o = $false; $v = ''
  Yes 'a state folder with no database reads as Unknown, so nothing is said' (
    [Thornswood.VortexProfileState]::Nexus($empty, [ref]$o, [ref]$v) -eq $S::Unknown)
  Yes 'and so does a Vortex that was never installed' (
    [Thornswood.VortexProfileState]::Nexus((Join-Path $root 'no-such\state.v2'), [ref]$o, [ref]$v) -eq $S::Unknown)

  # ---- 2. which versions lose the account --------------------------------------
  $drops = @{ '1.16.9' = $true; '2.6.3' = $true; '2.0.0' = $true; '2.7.0' = $false; '2.12.0' = $false
              '2.7.0-beta.2' = $false; '10.0.1' = $false; '' = $false; 'garbage' = $false }
  foreach ($k in $drops.Keys) {
    Yes ("Vortex '" + $k + "' loses the account offline: " + $drops[$k]) ([Thornswood.VortexProfileState]::DropsAccountOffline($k) -eq $drops[$k])
  }

  # ---- 3. the buttons ask first, and the words say how ---------------------------
  $shell = Get-Content -Raw (Join-Path $repo 'launcher\app\Shell.cs')
  $open = $shell.IndexOf('static async void OpenCollection()')
  $end = $shell.IndexOf('static string VortexOpenNote(', $open)
  $body = $shell.Substring($open, $end - $open)
  $read = $body.IndexOf('Checks.VortexNexusSignIn(')
  $nxm = $body.IndexOf('Process.Start(new ProcessStartInfo(nxm)')
  $exe = $body.IndexOf('Process.Start(new ProcessStartInfo(exe)')
  Yes 'OpenCollection reads Vortex''s sign-in' ($read -gt 0)
  Yes 'before it hands Vortex the collection''s link' ($nxm -gt $read -and $body.LastIndexOf('VortexSignInBox(', $nxm) -gt $read)
  Yes 'and before it brings Vortex forward for an installed revision' ($exe -gt $read -and $body.LastIndexOf('VortexSignInBox(', $exe) -gt $read)

  $coll = Get-Content -Raw (Join-Path $repo 'launcher\app\ShellCollection.cs')
  Yes 'the box names Vortex''s own words, so the tester knows it is the same thing' ($coll -match 'You have to be logged in with Nexus Mods to install collections')
  Yes 'it says where to sign in: Log in at the top right of Vortex' ($coll -match 'Log in at the top right of Vortex')
  Yes 'a Vortex older than 2.7 is sent to Vortex''s download page, the address site/mods/1 moved to' ($coll -match 'const string VortexPage = "https://www\.nexusmods\.com/vortex";')
  Yes 'and told why it did not update itself: Check now shows nothing on it' ($coll -match 'its Check now button shows nothing')
  $old = $body.IndexOf('OldVortexBox(signIn, vortexVersion)')
  Yes 'the update box comes before anything is handed over, and choosing the page hands nothing over' (
    $old -gt $read -and $old -lt $nxm -and $old -lt $exe -and $body.Contains('if (await OldVortexBox(signIn, vortexVersion)) return;'))
  Yes 'a signed-out Vortex handed the link gets no box: Vortex asks to log in itself' ($coll -match 'NexusSignIn\.SignedOut && !handsLink')
  Yes 'no token or key is written to the log' (-not ($body -match 'OAuthCredentials|APIKey'))
}
finally {
  Remove-Item -Recurse -Force $root -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
