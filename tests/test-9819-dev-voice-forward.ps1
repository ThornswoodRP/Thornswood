<#
  test-9819-dev-voice-forward.ps1

      pwsh -NoProfile -File .\tests\test-9819-dev-voice-forward.ps1

  Issue #9819. voice\voice-server.js forwards sound only with
  THORNSWOOD_VOICE_FORWARD=on, and Install-Voice.ps1 never put that on the
  service's command line, so nothing through the gate could turn it on for
  Dev voice, which the #7886 measurement needs. This holds:

    - Install-Voice.ps1 takes -Forward on or off, off when not given;
    - on puts THORNSWOOD_VOICE_FORWARD=on on the task's line and nothing
      else changes; off leaves the line exactly as it was;
    - main voice (any folder but C:\Thornswood-Voice-Dev) is refused it,
      passed or kept, before anything is sent;
    - a later install that does not pass -Forward keeps what is running,
      read off the service's own /health, the way -ChatRange is kept, so
      the Dev deploy's Set-DevVoiceSite run does not turn it off again;
    - -Forward does not go with -Restart, -Remove or -PutBack, which
      register no task;
    - the gate: Set-DevVoiceSite, whose folder and port are fixed to Dev
      voice, takes Forward on or off and nothing else, and Install-Voice,
      main voice's verb, takes no Forward and no folder.

  HOW. Install-Voice.ps1 reaches the VPS the moment it runs, so it is parsed
  and never run, as tests\test-voice-turn-url.ps1 does: the pieces are lifted
  out of its syntax tree and run here, the probe through a stand-in
  Remote.ps1 against a real voice\voice-server.js started on a spare port.
  Never connects to anything off this machine.
#>
[CmdletBinding()]
param([string]$RepoPath)

$ErrorActionPreference = 'Stop'
if (-not $RepoPath) { $RepoPath = Split-Path -Parent $PSScriptRoot }
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
$script:started = @()
$script:temp = Join-Path ([IO.Path]::GetTempPath()) ('fwd9819-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $script:temp | Out-Null
function Done {
    foreach ($p in $script:started) { try { if (-not $p.HasExited) { $p.Kill(); $p.WaitForExit(3000) | Out-Null } } catch { } }
    Remove-Item -LiteralPath $script:temp -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}
trap { Yes ('the run finished without an error: ' + $_.Exception.Message) $false; Done }

# ---- the script, parsed ----------------------------------------------------
$installPath = Join-Path $RepoPath 'scripts/deploy/Install-Voice.ps1'
$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($installPath, [ref]$tokens, [ref]$errors)
Yes 'Install-Voice.ps1 parses' ($errors.Count -eq 0)
if ($errors.Count) { Done }
$top = @($ast.EndBlock.Statements)
function Assigned([string]$name) {
    foreach ($s in $top) {
        if ($s -is [System.Management.Automation.Language.AssignmentStatementAst] -and $s.Left.Extent.Text -eq ('$' + $name)) { return $s }
    }
    return $null
}
function IfOn([string]$needle, [switch]$Exactly) {
    foreach ($s in $top) {
        if (-not ($s -is [System.Management.Automation.Language.IfStatementAst])) { continue }
        $cond = $s.Clauses[0].Item1.Extent.Text
        if ($Exactly) { if ($cond -ceq $needle) { return $s } }
        elseif ($cond.Contains($needle)) { return $s }
    }
    return $null
}

$param = $null
foreach ($p in $ast.ParamBlock.Parameters) { if ($p.Name.VariablePath.UserPath -eq 'Forward') { $param = $p } }
Yes 'it takes -Forward' ($null -ne $param)
if (-not $param) { Done }
$set = @($param.Attributes | Where-Object { $_.TypeName.Name -eq 'ValidateSet' })
Yes '  on or off and nothing else, so nothing else reaches the cmd.exe line' (
    $set.Count -eq 1 -and (@($set[0].PositionalArguments | ForEach-Object { $_.Value }) -join ',') -ceq 'on,off')
Yes '  off when it is not given' ($param.DefaultValue -and $param.DefaultValue.SafeGetValue() -eq 'off')

$explicitAst = Assigned 'forwardExplicit'
$comboAst = IfOn '$forwardExplicit -and ($Restart'
$probeAst = IfOn '-not $forwardExplicit)'
$channelAst = Assigned 'voiceChannel'
$mainAst = IfOn "`$Forward -eq 'on' -and `$voiceChannel"
$setAst = Assigned 'forwardSet'
$setIf = IfOn "`$Forward -eq 'on'" -Exactly
$remoteAst = Assigned 'remote'
Yes 'the pieces are there to lift: what was passed, the refusals, the probe, the line' (
    $explicitAst -and $comboAst -and $probeAst -and $channelAst -and $mainAst -and $setAst -and $setIf -and $remoteAst)
if (-not ($explicitAst -and $comboAst -and $probeAst -and $channelAst -and $mainAst -and $setAst -and $setIf -and $remoteAst)) { Done }

# ---- who may have it ---------------------------------------------------------
Write-Host ''
Write-Host 'who may have voice through the service:'
function Refused([string]$root, [string]$forward, [hashtable]$flags) {
    $Root = $root; $Forward = $forward
    $Restart = [bool]$flags['Restart']; $Remove = [bool]$flags['Remove']; $PutBack = [bool]$flags['PutBack']
    $bound = @{}
    if ($flags['Passed']) { $bound['Forward'] = $forward }
    $script:died = ''
    function Die($m) { $script:died = [string]$m; throw 'died' }
    try {
        . ([scriptblock]::Create($explicitAst.Extent.Text.Replace('$PSBoundParameters', '$bound')))
        . ([scriptblock]::Create($comboAst.Extent.Text))
        . ([scriptblock]::Create($channelAst.Extent.Text))
        . ([scriptblock]::Create($mainAst.Extent.Text))
    } catch { }
    return $script:died
}
Yes 'Dev voice takes it on' (-not (Refused 'C:\Thornswood-Voice-Dev' 'on' @{ Passed = $true }))
Yes '  and off' (-not (Refused 'C:\Thornswood-Voice-Dev' 'off' @{ Passed = $true }))
$why = Refused 'C:\Thornswood-Voice' 'on' @{ Passed = $true }
Yes 'main voice is refused it, before anything is sent' ($why -match 'Dev voice only' -and $why -match 'Nothing was sent')
Yes '  and refused it when it was only read off what runs' ([bool](Refused 'C:\Thornswood-Voice' 'on' @{}))
Yes '  but takes off, which is what it runs' (-not (Refused 'C:\Thornswood-Voice' 'off' @{ Passed = $true }))
Yes '  and any other folder is main voice too' ([bool](Refused 'D:\Elsewhere' 'on' @{ Passed = $true }))
foreach ($f in 'Restart', 'Remove', 'PutBack') {
    Yes "-Forward with -$f, which registers no task, is refused" ((Refused 'C:\Thornswood-Voice-Dev' 'on' @{ Passed = $true; $f = $true }) -match 'not with -Restart')
}
Yes '  and -TaskOnly with no -Forward is not' (-not (Refused 'C:\Thornswood-Voice-Dev' 'off' @{}))

# ---- the command line --------------------------------------------------------
Write-Host ''
Write-Host 'the command line the scheduled task runs:'
function Get-ThornswoodServiceAccountScript { return '' }
. (Join-Path $RepoPath 'scripts/vps/BoxFirewall.ps1')
function LineFor([string]$forward) {
    $Forward = $forward
    $Site = 'http://127.0.0.1:3001'; $Port = 7789; $Bind = '127.0.0.1'; $ChatRange = 'on'
    $Root = 'C:\Thornswood-Voice-Dev'; $TaskName = 'Thornswood Dev Voice'; $expectBuild = 'x'
    $mostSet = ''; $turnSet = ''
    . ([scriptblock]::Create($setAst.Extent.Text))
    . ([scriptblock]::Create($setIf.Extent.Text))
    . ([scriptblock]::Create($remoteAst.Extent.Text))
    $line = @($remote -split "`r?`n" | Where-Object { $_ -match '^\$cmd = \(' })
    if ($line.Count -ne 1) { return $null }
    $node = [pscustomobject]@{ Source = 'node.exe' }; $log = 'voice.log'; $writer = 'server-log.js'
    $cmd = $null
    . ([scriptblock]::Create($line[0]))
    return $cmd
}
$before = '/c "set THORNSWOOD_SITE=http://127.0.0.1:3001&& set THORNSWOOD_VOICE_PORT=7789&& set THORNSWOOD_VOICE_BIND=127.0.0.1&& set THORNSWOOD_VOICE_AUTH=on&& set THORNSWOOD_CHAT_RANGE=on&&  start "" /b /wait /high "node.exe" "server-log.js" --log "voice.log" --days 90 --stamp voice-server.js & call exit %^errorlevel%"'
$off = LineFor 'off'
Yes 'off is the line every install sent before, to the character' ($off -ceq $before)
$on = LineFor 'on'
Yes 'on adds THORNSWOOD_VOICE_FORWARD=on before node starts, and nothing else' (
    $on -ceq $before.Replace('set THORNSWOOD_CHAT_RANGE=on&& ', 'set THORNSWOOD_CHAT_RANGE=on&& set THORNSWOOD_VOICE_FORWARD=on&& '))

# ---- kept across a reinstall -------------------------------------------------
Write-Host ''
Write-Host 'what is running is kept, the way -ChatRange is:'
$nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
$stubDir = Join-Path $script:temp 'stub'
New-Item -ItemType Directory -Force -Path (Join-Path $stubDir 'deploy'), (Join-Path $stubDir 'vps') | Out-Null
$farShell = Get-BoxPowerShell
Set-Content -LiteralPath (Join-Path $stubDir 'vps/Remote.ps1') -Encoding ASCII -Value (@'
param([Parameter(Position = 0)][string]$Script, [string]$VpsHost, [string]$VpsUser)
if ($env:TS_PROBE_ANSWER) { $env:TS_PROBE_ANSWER; return }
$full = "`$ProgressPreference = 'SilentlyContinue'`r`n" + $Script
$b64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($full))
& '__FAR_SHELL__' -NoProfile -NonInteractive -EncodedCommand $b64
'@).Replace('__FAR_SHELL__', $farShell.Replace("'", "''"))

function Probe([int]$port, [hashtable]$given, [string]$canned) {
    $Here = Join-Path $stubDir 'deploy'; $Port = $port; $VpsHost = 'vps.invalid'; $VpsUser = 'nobody'
    $Bind = '127.0.0.1'; $ChatRange = 'on'; $TurnUrl = ''; $Forward = 'off'
    $Restart = $false; $Remove = $false
    $bindExplicit = $true; $chatExplicit = $true; $turnExplicit = $true; $forwardExplicit = $false
    if ($given.ContainsKey('Forward')) { $Forward = $given['Forward']; $forwardExplicit = $true }
    $Root = 'C:\Thornswood-Voice-Dev'
    $script:said = @()
    function Say($m, $c) { $script:said += [string]$m }
    $env:TS_PROBE_ANSWER = $canned
    try { . ([scriptblock]::Create($probeAst.Extent.Text)) }
    finally { Remove-Item Env:\TS_PROBE_ANSWER -ErrorAction SilentlyContinue }
    return [pscustomobject]@{ Forward = $Forward; Said = ($script:said -join "`n") }
}

$r = Probe 1 @{} 'bind=127.0.0.1;auth=on;chat=4000;fwd=True;ice=;relay=none;turn='
Yes 'an install that does not pass -Forward keeps it on when the service runs with it' ($r.Forward -eq 'on' -and $r.Said -match 'keeping voice through the service on')
$r = Probe 1 @{} 'bind=127.0.0.1;auth=on;chat=4000;fwd=False;ice=;relay=none;turn='
Yes '  and off when it runs without' ($r.Forward -eq 'off')
$r = Probe 1 @{ Forward = 'off' } 'bind=127.0.0.1;auth=on;chat=4000;fwd=True;ice=;relay=none;turn='
Yes 'a -Forward that is passed wins over what runs' ($r.Forward -eq 'off' -and $r.Said -notmatch 'keeping voice')
$r = Probe 1 @{} 'bind=127.0.0.1;auth=on;chat=4000;fwd=;ice=;relay=none;turn='
Yes 'a service older than the setting gives off' ($r.Forward -eq 'off')
$r = Probe 1 @{} 'none'
Yes 'nothing running gives off' ($r.Forward -eq 'off')

if (-not $nodeExe) { Yes 'node is here to run the voice service' $false; Done }
$port = 7931
$dir = Join-Path $script:temp 'voice'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -LiteralPath (Join-Path $RepoPath 'voice/voice-server.js') -Destination $dir
Copy-Item -LiteralPath (Join-Path $RepoPath 'voice/headlines.js') -Destination $dir
Set-Content -LiteralPath (Join-Path $dir 'token-key.txt') -Value 'a join token key for this test only' -Encoding ASCII
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $nodeExe; $psi.Arguments = 'voice-server.js'; $psi.WorkingDirectory = $dir
$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
$psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
foreach ($k in @($psi.EnvironmentVariables.Keys)) { if ($k -like 'THORNSWOOD_*') { $psi.EnvironmentVariables.Remove($k) } }
$psi.EnvironmentVariables['THORNSWOOD_VOICE_PORT'] = [string]$port
$psi.EnvironmentVariables['THORNSWOOD_SITE'] = ''
$psi.EnvironmentVariables['THORNSWOOD_VOICE_FORWARD'] = 'on'
$p = [System.Diagnostics.Process]::Start($psi)
$script:started += $p
$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) {
    try { $null = Invoke-RestMethod ("http://127.0.0.1:{0}/health" -f $port) -TimeoutSec 2; $up = $true } catch { Start-Sleep -Milliseconds 150 }
}
Yes 'a real voice service came up here with voice through it on' $up
$r = Probe $port @{} ''
Yes '  and the install reads it off its /health and keeps it on' ($r.Forward -eq 'on')

# ---- the gate ------------------------------------------------------------------
Write-Host ''
Write-Host 'the gate:'
$verbs = (Get-Content -Raw -LiteralPath (Join-Path $RepoPath 'scripts/vps/gate/verbs.json') | ConvertFrom-Json).verbs
$dev = $verbs.'Set-DevVoiceSite'
$fixed = @($dev.fixed)
Yes 'Set-DevVoiceSite is fixed to Dev voice: its folder and its port' (
    $fixed[[Array]::IndexOf($fixed, '-Root') + 1] -ceq 'C:\Thornswood-Voice-Dev' -and $fixed[[Array]::IndexOf($fixed, '-Port') + 1] -ceq '7789')
$names = @($dev.params.PSObject.Properties.Name)
Yes '  and takes Forward, on or off, and nothing else' (
    ($names -join ',') -ceq 'Forward' -and 'on' -match $dev.params.Forward -and 'off' -match $dev.params.Forward -and
    -not ('on&& calc' -match $dev.params.Forward) -and -not ('yes' -match $dev.params.Forward))
$main = $verbs.'Install-Voice'
$mainNames = @($main.params.PSObject.Properties.Name)
Yes "Install-Voice, main voice's verb, takes no Forward and no folder or port" (
    $mainNames -notcontains 'Forward' -and $mainNames -notcontains 'Root' -and $mainNames -notcontains 'Port' -and
    @($main.fixed) -notcontains '-Root')

Done
