<#
  test-4859-check-site-box-counted.ps1

      pwsh -NoProfile -File .\tests\test-4859-check-site-box-counted.ps1

  #4859. Check-Site.ps1 counts what it finds wrong from the outside and ends 1
  on it, but the box half printed whatever node said, or that the check could
  not be sent, and counted none of it. A role missing, a bot that cannot read
  the server, or a box that could not be reached left the result as it was.

  Check-Site.ps1 runs whole here, from a copy of scripts\vps, with one
  stand-in: Invoke-ThornswoodRemote, which in the real one sends the box half
  over ssh. The stand-in runs the far side's script with this PowerShell, its
  config.json taken to one made here, and node's https.get answered from a
  plan made here, so Discord is never asked. The outside half gets a port
  beyond the valid range. Its count is the same in every run, so the box's
  own count is what each case reads.

    A  every setting right, the server and every role there: nothing wrong
       on the box;
    B  a role the config names that the server does not have: one problem
       on the box;
    C  a bot Discord turns away (401): counted;
    D  a bot token pasted where the client secret goes: counted;
    E  -Who for somebody not in the server is an answer, not a problem;
    F  ssh that cannot reach the box (exit 255): counted, and says so;
    G  a script copy that never arrived: counted, and says it was not sent;
    H  each run that found a problem on the box ends 1, and the outside count
       is the same in each, so the box count is what moved;
    I  the site's GitHub token that GitHub refuses the Deployments (403):
       counted, and says the Downloads page offers no setup program (#8474);
    J  no site GitHub token on the box: counted;
    K  the token is never printed, only GitHub's answer codes.

  Nothing leaves this machine. Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'SKIP  every case: no node on this machine, and the box half runs in node'
    Write-Host ''
    Write-Host '0 passed, 0 failed'
    exit 0
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4859-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = @{ TEMP = $env:TEMP; PLAN = $env:TS4859_PLAN; MODE = $env:TS4859_MODE }
try {
    New-Item -ItemType Directory -Force -Path (Join-Path $T 'scripts') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts\vps') -Destination (Join-Path $T 'scripts\vps') -Recurse
    $vps = Join-Path $T 'scripts\vps'
    $env:TEMP = $T

    $config = Join-Path $T 'config.json'
    $plan = Join-Path $T 'plan.json'
    $stub = Join-Path $T 'stub.js'
    [IO.File]::WriteAllText($stub, @'
const https=require('https'),fs=require('fs'),{EventEmitter}=require('events');
const plan=JSON.parse(fs.readFileSync(process.env.TS4859_PLAN,'utf8'));
https.get=function(opts,cb){
  const ans=plan[String(opts.path).replace(/^\/api\/v10/,'')]||{c:404,b:{}};
  const req=new EventEmitter();req.setTimeout=()=>req;req.destroy=()=>{};
  const res=new EventEmitter();res.statusCode=ans.c;
  process.nextTick(()=>{cb(res);res.emit('data',JSON.stringify(ans.b));res.emit('end');});
  return req;
};
'@)

    # The stand-in box: the far side's script run here, its config.json and
    # node's https.get taken to the ones above.
    $standIn = @'

function Invoke-ThornswoodRemote {
    param([string]$Target, [string[]]$SshArgs, [string]$Script)
    if ($env:TS4859_MODE -eq 'unreachable') {
        $global:LASTEXITCODE = 255
        return @('ssh: Could not resolve hostname box.invalid: Name or service not known')
    }
    if ($env:TS4859_MODE -eq 'notcopied') {
        $global:LASTEXITCODE = 1
        return @(New-Object Management.Automation.ErrorRecord((New-Object Exception('could not copy the script to ' + $Target + ' (scp exit 1). Nothing was run.')), 'ThornswoodScriptNotCopied', 'ConnectionError', $Target))
    }
    $m = [regex]::Match($Script, "FromBase64String\('([^']+)'\)")
    $js = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($m.Groups[1].Value))
    $js = [regex]::Replace($js, "readFileSync\('[^']*config\.json'", { param($x) "readFileSync('" + 'CONFIG'.Replace('\', '\\') + "'" })
    $far = $Script.Replace($m.Groups[1].Value, [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($js)))
    $far = $far.Replace('& node ', "& node -r 'STUB' ")
    $f = Join-Path $env:TEMP ('far-' + [Guid]::NewGuid().ToString('N') + '.ps1')
    [IO.File]::WriteAllText($f, $far)
    try { $o = @(& (Get-Process -Id $PID).Path -NoProfile -File $f 2>&1 | ForEach-Object { [string]$_ }); $rc = $LASTEXITCODE }
    finally { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
    $global:LASTEXITCODE = $rc
    return $o
}
'@
    $standIn = $standIn.Replace("'CONFIG'", "'" + $config.Replace("'", "''") + "'").Replace("'STUB'", "'" + $stub.Replace("'", "''") + "'")
    [IO.File]::AppendAllText((Join-Path $vps 'Send-Script.ps1'), $standIn)
    $check = Join-Path $vps 'Check-Site.ps1'

    $tokenGood = 'MTExMTExMTExMTExMTExMTEx.abcdef.' + ('g' * 27)
    function Config([string]$secret) {
        $c = @{
            discord = @{ clientId = '111111111111111111'; clientSecret = $secret; botToken = $tokenGood; guildId = '222222222222222222'; invite = 'https://discord.gg/abc' }
            admins = @('333333333333333333'); access = @{ play = @('Citizen'); admin = @('Staff') }
        }
        [IO.File]::WriteAllText($config, ($c | ConvertTo-Json -Depth 5))
    }
    # The site's GitHub token, where the admin service writes it under -AdminRoot.
    New-Item -ItemType Directory -Force -Path (Join-Path $T 'for-site') | Out-Null
    $siteToken = Join-Path $T 'for-site/github-token.json'
    $ghToken = 'ghs_' + ('t' * 40)
    function SiteToken([bool]$there) {
        if ($there) { [IO.File]::WriteAllText($siteToken, (@{ token = $ghToken; expires_at = [DateTime]::UtcNow.AddMinutes(50).ToString('yyyy-MM-ddTHH:mm:ssZ') } | ConvertTo-Json)) }
        else { Remove-Item -LiteralPath $siteToken -Force -ErrorAction SilentlyContinue }
    }
    SiteToken $true
    $script:deployAnswer = 200
    function Plan([int]$guild, [string[]]$roles) {
        $p = @{
            '/repos/ThornswoodRP/Thornswood/releases?per_page=1' = @{ c = 200; b = @() }
            '/repos/ThornswoodRP/Thornswood/deployments?environment=Dev&per_page=1' = @{ c = $script:deployAnswer; b = @() }
            '/guilds/222222222222222222' = @{ c = $guild; b = @{ name = 'Thornswood' } }
            '/guilds/222222222222222222/roles' = @{ c = 200; b = @($roles | ForEach-Object { @{ id = $_; name = $_ } }) }
        }
        [IO.File]::WriteAllText($plan, ($p | ConvertTo-Json -Depth 5))
    }
    $env:TS4859_PLAN = $plan
    function Run([string]$mode, [string[]]$more = @()) {
        $env:TS4859_MODE = $mode
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        # #6088. Windows retries each refused connection on a closed port.
        # A port outside the valid range gives the real Probe its error
        # before connecting. Keep the outside count nonzero and identical.
        try { $o = @(& $pwshExe -NoProfile -NonInteractive -File $check -Site 'http://127.0.0.1:65536' -Vps 'box.invalid' -User 'nobody' -AdminRoot $T -NoPause @more 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        $text = $o -join "`n"
        $outside = [regex]::Match($text, '(\d+) problems? from the outside')
        $box = [regex]::Match($text, '(\d+) problems? on the box')
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Text = $text
            Outside = $(if ($outside.Success) { [int]$outside.Groups[1].Value } else { -1 })
            Box = $(if ($box.Success) { [int]$box.Groups[1].Value } elseif ($text -match 'Nothing wrong on the box') { 0 } else { -1 })
        }
    }
    function Show($r) { Write-Host ('      it said: ' + (($r.Text -split "`n" | Select-Object -Last 25) -join ' | ')) }
    $secret = 'abcdefghijklmnopqrstuvwxyz012345'

    # ---- A ------------------------------------------------------------------
    Config $secret; Plan 200 @('Citizen', 'Staff')
    $a = Run ''
    $ok = $a.Box -eq 0 -and $a.Text -match 'every role the config names exists' -and $a.Text -match 'Deployments\s+GitHub answered 200'
    Yes 'A  every setting right and every role there: nothing wrong on the box' $ok
    if (-not $ok) { Show $a }

    # ---- B ------------------------------------------------------------------
    Plan 200 @('Citizen')
    $b = Run ''
    $ok = $b.Box -eq 1 -and $b.Text -match 'NAMED IN config BUT NOT IN THE SERVER: Staff' -and $b.Text -match 'found something wrong'
    Yes 'B  a role the config names is not in the server: one problem on the box' $ok
    if (-not $ok) { Show $b }

    # ---- C ------------------------------------------------------------------
    Plan 401 @('Citizen', 'Staff')
    $c = Run ''
    $ok = $c.Box -eq 1 -and $c.Text -match 'THE BOT CANNOT READ THE SERVER\. Discord answered 401'
    Yes 'C  a bot Discord turns away: counted' $ok
    if (-not $ok) { Show $c }

    # ---- D ------------------------------------------------------------------
    Config $tokenGood; Plan 200 @('Citizen', 'Staff')
    $d = Run ''
    $ok = $d.Box -eq 1 -and $d.Text -match 'THIS IS A BOT TOKEN, NOT A CLIENT SECRET'
    Yes 'D  a bot token where the client secret goes: counted' $ok
    if (-not $ok) { Show $d }

    # ---- E ------------------------------------------------------------------
    Config $secret
    $e = Run '' @('-Who', '444444444444444444')
    $ok = $e.Box -eq 0 -and $e.Text -match '444444444444444444 is NOT in the server'
    Yes 'E  -Who for somebody not in the server is an answer, not a problem' $ok
    if (-not $ok) { Show $e }

    # ---- F ------------------------------------------------------------------
    $f = Run 'unreachable'
    $ok = $f.Box -eq 1 -and $f.Text -match 'ssh could not reach box\.invalid \(exit 255\)'
    Yes 'F  ssh that cannot reach the box: counted, and says so' $ok
    if (-not $ok) { Show $f }

    # ---- G ------------------------------------------------------------------
    $g = Run 'notcopied'
    $ok = $g.Box -eq 1 -and $g.Text -match 'the check was not sent to box\.invalid'
    Yes 'G  a script copy that never arrived: counted, and says it was not sent' $ok
    if (-not $ok) { Show $g }

    # ---- I ------------------------------------------------------------------
    Config $secret; $script:deployAnswer = 403; Plan 200 @('Citizen', 'Staff')
    $i = Run ''
    $ok = $i.Box -eq 1 -and $i.Code -eq 1 -and $i.Text -match 'Deployments\s+GitHub answered 403, so the token lacks Deployments read' -and $i.Text -match 'every role the config names exists'
    Yes 'I  a site token GitHub refuses the Deployments: counted, and the Discord half still ran' $ok
    if (-not $ok) { Show $i }
    $script:deployAnswer = 200; Plan 200 @('Citizen', 'Staff')

    # ---- J ------------------------------------------------------------------
    SiteToken $false
    $j = Run ''
    $ok = $j.Box -eq 1 -and $j.Text -match 'site GitHub token\s+\S*github-token\.json did not read'
    Yes 'J  no site GitHub token on the box: counted' $ok
    if (-not $ok) { Show $j }
    SiteToken $true

    # ---- K ------------------------------------------------------------------
    Yes 'K  the token is never printed' (@($a, $i, $j | Where-Object { $_.Text.Contains($ghToken) }).Count -eq 0)

    # ---- H ------------------------------------------------------------------
    $runs = @($a, $b, $c, $d, $e, $f, $g, $i, $j)
    $same = @($runs | ForEach-Object { $_.Outside } | Sort-Object -Unique)
    Yes ('H  the outside count is the same in every run (' + ($same -join ', ') + ')') ($same.Count -eq 1 -and $same[0] -gt 0)
    Yes 'H  and every run with a problem on the box ends 1' (@($b, $c, $d, $f, $g, $i, $j | Where-Object { $_.Code -ne 1 }).Count -eq 0)
} finally {
    $env:TEMP = $saved.TEMP; $env:TS4859_PLAN = $saved.PLAN; $env:TS4859_MODE = $saved.MODE
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
