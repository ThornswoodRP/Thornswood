<#
  Set-Turnstile.ps1

  Puts Cloudflare Turnstile's two keys for the report form into the site's
  config.json on the VPS and restarts the site, so /report draws the check
  and the site asks Cloudflare about every pass (#3216, Patrick's answer on
  22 Oct 2026). Or takes both out again with -Off.

    pwsh scripts/deploy/Set-Turnstile.ps1 -FromCloudflare                 the usual way, from anywhere with gh
    pwsh scripts/deploy/Set-Turnstile.ps1 -PublicSiteKey 0x4AAAAAAA...     asks for the secret, not shown (the box's ssh)
    pwsh scripts/deploy/Set-Turnstile.ps1 -Off                             no widget and no check (the box's ssh)
    pwsh scripts/deploy/Set-Turnstile.ps1 -Off -ThroughGate                the same through the deploy gate

  The site key is public: the page hands it to every browser, so it may go on
  the command line. The secret is never typed into a session, a chat or a
  file, whichever way it comes:

  -FromCloudflare (Patrick's A of 22 Oct, after the Desk refused to read the
  secret through the Cloudflare connector, because a live secret would then
  sit in its transcript). Patrick made a Cloudflare API token that can only
  read Turnstile widgets and pastes it into the Actions secrets of the
  private ops repository, ThornswoodRP/Thornswood-Ops (#4013), as
  CLOUDFLARE_TURNSTILE_TOKEN. -FromCloudflare starts one run of the ops
  repository's turnstile-keys.yml, and takes no key from whoever starts it
  (#5437), the way Install-Tunnel.ps1 -ThroughGate runs tunnel.yml (#5334):
    1. the run's first job asks the deploy gate for 'Set-Turnstile -SealKey',
       so the box makes its seal key if it has none and prints the public
       half (scripts\vps\Seal.ps1);
    2. its next job seals the token to that key with this script's
       -SealOnGitHub and hands only the sealed form on, as a step output;
    3. and then hands the gate 'Set-Turnstile -Sealed <sealed>', so the box
       opens it with its key, asks Cloudflare for the widget's secret with
       the token, and writes the keys.
  What the box printed comes back sealed to a key this side made for that
  run alone. Until #5437 the workflow sealed the token to whatever key it
  was handed as an input, so anything that could start it could have the
  token sealed to a key of its own. The token and the secret exist in plain
  form only inside the workflow's step and on the box. It needs gh, and no
  ssh to the box.

  -PublicSiteKey alone: the secret is asked for hidden, or read from one line
  of standard input when there is no keyboard (#3359), and goes to the box
  on ssh's standard input (Send-Secret.ps1, #451).

  Only the two keys change in config.json, through SiteConfigSet.ps1, the
  block Deploy-Docs -Password and Rotate-ServerPassword use (#2317): every
  other setting is kept, and a file that is there and will not parse is left
  exactly as it is, with nothing written and the site not restarted. The
  site key is written first, so a run that stops between the two leaves the
  site key alone, which the site reads as off (turnstileOn() wants both).

  Afterwards it asks the restarted site what the report form is told
  (/api/report/form on the box itself) and says whether the check is on.
#>
[CmdletBinding()]
param(
  [ValidatePattern('^0x[0-9A-Za-z_-]{10,80}$')][string]$PublicSiteKey = '',
  [switch]$FromCloudflare,
  [switch]$Off,
  # The workflow's half of -FromCloudflare; nothing else runs it.
  [switch]$SealOnGitHub,
  # -Off through the deploy gate (#2841), from a cloud thread or the Desk.
  # -FromCloudflare always goes through the gate, in turnstile-keys.yml.
  [switch]$ThroughGate,
  # The gate's halves (#5437): print the box's public seal key, and run with
  # the token sealed to it, as turnstile-keys.yml's run job left it.
  [switch]$SealKey,
  [ValidatePattern('^$|^[A-Za-z0-9+/]{400,560}={0,2}$')][string]$Sealed = '',
  [string]$Vps  = '',
  [string]$User = '',
  [string]$DocsRoot = 'C:/Thornswood-Docs',
  # Where turnstile-keys.yml and its secret are (#4013).
  [string]$GitHubRepo = 'ThornswoodRP/Thornswood-Ops'
)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\vps\Seal.ps1')

# The widget the site uses, made through the Cloudflare connector on 22 Oct
# 2026 (thornswood.net, Managed), and the account it is in. Both are public.
$WidgetSiteKey = '0x4AAAAAAFhUyY9jKwKOoC8J'
$CloudflareAccount = 'c7738b46d6dea435f5228b00b6198706'

# ------------------------------------------------- the workflow's half ----
if ($SealOnGitHub) {
  . (Join-Path $Here '..\ops\WorkflowRun.ps1')
  $token = [string]$env:CLOUDFLARE_TURNSTILE_TOKEN
  $env:CLOUDFLARE_TURNSTILE_TOKEN = $null
  $key = [string]$env:SEAL_KEY
  if (-not $token) {
    Write-ThornswoodAnnotation 'error' 'Turnstile' 'CLOUDFLARE_TURNSTILE_TOKEN is not among the repository''s Actions secrets, so there is nothing to seal. Patrick makes it on the report page (Account > Turnstile > Read). Nothing was sealed.'
    exit 1
  }
  # Its own name: this half's value never reaches the box halves below.
  try { $sealedHere = ConvertTo-ThornswoodSealed -PublicKeyXml $key -Value $token }
  catch { Write-ThornswoodAnnotation 'error' 'Turnstile' $_.Exception.Message; exit 1 }
  finally { $token = $null }
  # To the step that hands it to the gate; it never leaves the run, and only
  # the box can open it (#5437).
  if (-not $env:GITHUB_OUTPUT) { Write-ThornswoodAnnotation 'error' 'Turnstile' 'there is no step output to hand the sealed token to the next step. Nothing was sealed.'; exit 1 }
  [IO.File]::AppendAllText($env:GITHUB_OUTPUT, 'sealed=' + $sealedHere + "`n")
  $sealedHere = $null
  Write-Host 'sealed the token to the box''s key; only the box can open it'
  exit 0
}

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Die($m) { Write-Host "STOP. $m" -ForegroundColor Red; exit 1 }

if (@([bool]$Off, [bool]$FromCloudflare, [bool]$PublicSiteKey, [bool]$SealKey, [bool]$Sealed | Where-Object { $_ }).Count -gt 1) { throw 'One of -FromCloudflare, -PublicSiteKey, -Off, -SealKey or -Sealed, not more. Nothing was sent.' }
if (-not $Off -and -not $FromCloudflare -and -not $PublicSiteKey -and -not $SealKey -and -not $Sealed) { throw 'Say -FromCloudflare (the usual way), name the widget''s site key with -PublicSiteKey 0x..., or take the check out with -Off. Nothing was sent.' }

# ------------------------------------- through the gate and the workflow ---
# Box work from the cloud goes only through the gate's verbs (#2841). -Off
# is one gate line. -FromCloudflare is one run of the Ops turnstile-keys.yml,
# which takes no key from whoever starts it: its first job asks the gate for
# the box's seal key, its next seals the token to that key and hands the
# gate the sealed form, so neither the key nor the sealed token passes
# through this side, and a run started by anyone can only ever hand the
# token to the box (#5437).
if ($FromCloudflare -or $ThroughGate) {
  if ($PublicSiteKey) { Die 'a typed secret goes to the box only over its ssh: run -PublicSiteKey without -ThroughGate. Nothing was sent.' }
  if ($SealKey -or $Sealed) { Die '-SealKey and -Sealed are what the gate runs on the box, not words to hand it. Nothing was sent.' }
  . (Join-Path $Here '..\ops\WorkflowRun.ps1')
  . (Join-Path $Here '..\ops\Sealed.ps1')
  . (Join-Path $Here '..\vps\Vps.ps1')
  if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die 'there is no gh here to start the gate or the turnstile-keys workflow with. Nothing was sent.' }
  if ($Off) {
    $boxRun = Join-Path $Here '..\vps\Box-Run.ps1'
    $pwsh = [Diagnostics.Process]::GetCurrentProcess().MainModule.FileName
    & $pwsh -NoProfile -File $boxRun -Line 'Set-Turnstile -Off' 2>&1 | ForEach-Object { Say "  $_" }
    exit $LASTEXITCODE
  }
  Say ''
  Say 'The turnstile-keys workflow: the box''s key, the token sealed to it, and the keys written'
  # A key for this run alone, as Box-Run.ps1 makes one: the run seals what
  # the box printed to its public half, and only this side can open it.
  $scratch = & (Join-Path (Join-Path $Here '..\release') 'Get-ScratchDir.ps1') 'box-run'
  $k = New-ThornswoodSealKey
  try { $s = Start-ThornswoodWorkflow -Repo $GitHubRepo -Workflow 'turnstile-keys.yml' -Inputs ([ordered]@{ recipient = $k.Public }) }
  catch { Die ($_.Exception.Message + '. Nothing was sent.') }
  if (-not $s.Run) { Die ('GitHub started turnstile-keys.yml but named no run, so its answer cannot be read here: ' + $s.Url) }
  $keyPath = Join-Path $scratch ([string]$s.Run + '.key')
  Write-ThornswoodPrivateFile -Path $keyPath -Text $k.Private
  $k = $null
  Say ('  ' + $s.Url) 'DarkGray'
  $a = Read-ThornswoodRunAnswer -Repo $GitHubRepo -Workflow 'turnstile-keys.yml' -Run $s.Run -Title 'Box-Run' -WaitMinutes 30 -Started -Say { param($m) Say $m 'DarkGray' }
  if ($a.State -eq 'waiting' -or $a.State -eq 'unread') { Die ('run ' + $s.Run + ' has no answer yet (' + $a.Text + '): ' + $s.Url) }
  $dir = Join-Path $scratch ([string]$s.Run)
  $o = Open-ThornswoodSealedRun -Repo $GitHubRepo -Run $s.Run -Artifact 'box-run-sealed' -File 'box-run.sealed' -KeyPath $keyPath -Into $dir -FromLog
  if ($o.Ok) {
    $txt = Join-Path $dir 'output.txt'
    if (Test-Path -LiteralPath $txt) { Get-Content -LiteralPath $txt | ForEach-Object { Say "  $_" } }
  } else { Say ('  the run''s output from the box could not be read (' + $o.Why + ')') 'Red' }
  # Never 0 when what the box said was not read (#3399).
  $code = Get-ThornswoodRunExit $a ([bool]$o.Ok)
  if ($code -eq 0 -and $a.Text -match '^ENDED 0 ') { Say ('  ' + $a.Text) 'Green'; exit 0 }
  if ($code -gt 0 -and $a.State -eq 'answer' -and $a.Text -match '^ENDED 0 ') { Die ('the run ended 0, but what the box said was not read, so whether the keys are in cannot be told here: ' + $s.Url) }
  Die ('the run ended ' + $a.State + ': ' + $a.Text + ' ' + $s.Url)
}

$ssh  = @('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here '..\vps\Send-Script.ps1')
. (Join-Path $Here '..\vps\Send-Secret.ps1')
. (Join-Path $Here 'SiteConfigSet.ps1')
. (Join-Path $Here '..\vps\ServerHold.ps1')
. (Join-Path $Here 'SiteRestart.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }

# --------------------------------------------------- the box's seal key ---
# What the gate runs as 'Set-Turnstile -SealKey' (#5437). Public: only the
# box holds the private half.
if ($SealKey) {
  $keyLines = @(Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script ("`$ErrorActionPreference = 'Stop'`r`n" + (Get-ThornswoodSealLockFunction) + "`r`n" + (Get-ThornswoodSealKeyBlock)) | ForEach-Object { "$_".Trim() })
  $keyLine = @($keyLines | Where-Object { $_ -like 'SEAL KEY <RSAKeyValue>*' }) | Select-Object -Last 1
  if (-not $keyLine) { Die ('the box gave no seal key: ' + ($keyLines -join ' ')) }
  Write-Host $keyLine
  exit 0
}
if ($Sealed) { $PublicSiteKey = $WidgetSiteKey }

$docsWin = $DocsRoot.Replace('/','\')
$want = if ($Off) { 'off' } else { 'on' }

# What the box does once $turnstileSecret holds the secret (empty for -Off).
$farTail = @"
if ('$want' -eq 'on' -and -not `$turnstileSecret) { 'NO SECRET ARRIVED. Nothing written, the check is as it was.'; return }
`$pw = '$PublicSiteKey'
$(Get-ThornswoodSiteConfigSet -ConfigPath "$docsWin\config.json" -Key 'turnstileSiteKey' -What 'turnstile keys')
`$pw = `$turnstileSecret; `$turnstileSecret = `$null
$(Get-ThornswoodSiteConfigSet -ConfigPath "$docsWin\config.json" -Key 'turnstileSecret' -What 'turnstile keys')
`$pw = `$null

# Started again on them, the old site waited for until it has exited and
# the new one until it answers (SiteRestart.ps1, #4147).
$(Get-ThornswoodSiteRestartScript -Script 'Set-Turnstile.ps1')
`$restarted = @(Restart-ThornswoodSite -Root '$docsWin' -Why 'new turnstile keys in its config.json')
`$restarted
if (`$restarted -notcontains 'site restarted') { return }
`$told = ''
try { `$told = [string](Invoke-RestMethod -Uri 'http://127.0.0.1:3001/api/report/form' -UseBasicParsing -TimeoutSec 15).turnstile }
catch { 'THE SITE DID NOT ANSWER /api/report/form: ' + `$_.Exception.Message; return }
if (`$told -eq '$PublicSiteKey') { if ('$want' -eq 'on') { 'the report form is told the site key: the check is on' } else { 'the report form is told no key: the check is off' } }
else { 'THE REPORT FORM IS TOLD ' + (`$(if (`$told) { 'ANOTHER KEY' } else { 'NO KEY' })) + ', so the check is not ' + '$want' }
"@

# What came back is held to the line each step of that tail says when it
# worked (#4210), so a refusal, a throw, the form told another key, or no
# answer at all is FAILED and ends 1. Until then both ways below printed
# whatever came back and ended 0.
function Assert-TurnstileSaid($lines) {
  $said = @($lines | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
  foreach ($l in $said) { Write-Host "  $l" -ForegroundColor $(if ($l -cmatch '^[A-Z]{3,} [A-Z]') { 'Red' } else { 'Gray' }) }
  $form = if ($want -eq 'on') { '^the report form is told the site key: the check is on$' } else { '^the report form is told no key: the check is off$' }
  foreach ($step in @(
      @('writing the site key into the site''s config.json', '^set turnstileSiteKey, \d+ other setting'),
      @('writing the secret into the site''s config.json', '^set turnstileSecret, \d+ other setting'),
      @('starting the site again on them', '^site restarted$'),
      @(('the report form saying the check is ' + $want), $form))) {
    if (-not @($said | Where-Object { $_ -match $step[1] }).Count) {
      Write-Host ''
      Write-Host ('  FAILED    ' + $step[0] + ' did not happen. ' + $(if ($said.Count) { 'The box said: ' + $said[-1] } else { 'The box said nothing back.' })) -ForegroundColor Red
      exit 1
    }
  }
}

if (-not $Sealed) {
  $secret = ''
  if (-not $Off) {
    $secret = Read-ThornswoodSecret '  The Turnstile secret key for that widget (it is not shown)'
    if (-not $secret) { Write-Host '  nothing was typed, nothing changed'; return }
  }
  Write-Host ''
  Write-Host ('Turning the report form''s Turnstile check ' + $want + '...')
  $said = Invoke-ThornswoodSecretRemote -Target "$User@$Vps" -SshArgs $ssh -Secret $secret -Script (@"
`$ErrorActionPreference = 'Stop'
`$pw = `$ThornswoodSecret; `$ThornswoodSecret = `$null
`$turnstileSecret = `$pw
"@ + "`r`n" + $farTail)
  $secret = $null
  Assert-TurnstileSaid $said
  return
}

# --------------------------------------------- the token, sealed: -Sealed ---
# What the gate runs as 'Set-Turnstile -Sealed <sealed>', with the token
# turnstile-keys.yml's run job sealed to the box's key (#5437).
$sealed = $Sealed
Say 'The box opens the token, asks Cloudflare for the widget''s secret, and writes the keys'
$said = Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script (@"
`$ErrorActionPreference = 'Stop'
`$sealed = '$sealed'
$(Get-ThornswoodUnsealBlock)
`$cfToken = `$ThornswoodSecret; `$ThornswoodSecret = `$null
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
`$w = `$null
try { `$w = Invoke-RestMethod -Uri 'https://api.cloudflare.com/client/v4/accounts/$CloudflareAccount/challenges/widgets/$PublicSiteKey' -Headers @{ Authorization = 'Bearer ' + `$cfToken } -UseBasicParsing -TimeoutSec 30 }
catch {
  `$code = ''
  try { `$code = [string][int]`$_.Exception.Response.StatusCode } catch {
    # No answer from Cloudflare at all, so no status: the line below says so with an empty code.
    `$code = ''
  }
  'CLOUDFLARE DID NOT HAND OVER THE WIDGET (HTTP ' + `$code + '). A 403 is a token without Account > Turnstile > Read. Nothing was changed.'
  return
} finally { `$cfToken = `$null }
if (-not `$w -or -not `$w.success -or -not `$w.result -or -not [string]`$w.result.secret) { 'CLOUDFLARE ANSWERED WITHOUT THE WIDGET''S SECRET. Nothing was changed.'; return }
if ([string]`$w.result.sitekey -ne '$PublicSiteKey') { 'CLOUDFLARE ANSWERED FOR ANOTHER WIDGET. Nothing was changed.'; return }
`$turnstileSecret = [string]`$w.result.secret; `$w = `$null
"@ + "`r`n" + $farTail)
Assert-TurnstileSaid $said
