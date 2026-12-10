<#
  test-4219-dev-instance-checks.ps1

      pwsh -NoProfile -File .\tests\test-4219-dev-instance-checks.ps1

  Issue #4219. vps-dev-instance.ps1 printed "copied (robocopy code N)" whatever
  robocopy's code was, so a copy that failed (code 8 and up) went on to the
  settings and the tasks and ended on "done", and -Start looked once, 20 s
  after starting dev, printed the ports it found and then "done" even when
  nothing listened. This proves:

    1. it carries an exact copy of the end of scripts\deploy\ServerReadyWait.ps1,
       since it runs alone on the box, so -Start waits on the shared ceiling;
    2. -Start's block, run with stand-ins for the task and port cmdlets:
         - ends on "done" once the game port, the resources port and dev
           voice's port all listen, even when they open some looks in
         - ends 1 on NOT LISTENING naming each port that never opened, and
           does not say "done"
         - with no dev voice task, does not wait on dev voice's port
    3. on Windows, the real script run with -FilesOnly against scratch
       folders and a stand-in robocopy ends 1 with a FAILED line when the
       server copy or the voice copy returns code 8 or more, and goes no
       further: no settings file, no voice run file.

  Touches nothing but its scratch folder, and registers no task.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = (Resolve-Path (Join-Path $Here '..')).Path
$script = Join-Path (Join-Path (Join-Path $repo 'scripts') 'vps') 'vps-dev-instance.ps1'
$waitLib = Join-Path (Join-Path (Join-Path $repo 'scripts') 'deploy') 'ServerReadyWait.ps1'
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$body = [IO.File]::ReadAllText($script).Replace("`r`n", "`n")
$lib = [IO.File]::ReadAllText($waitLib).Replace("`r`n", "`n")

# ---- 1. the shared ceiling ---------------------------------------------------------
$m = [regex]::Match($body, '(?s)# ---- ServerReadyWait\.ps1 \(copy\) ----\n(.*?)# ---- end ServerReadyWait\.ps1 ----')
$libEnd = $lib.Substring([Math]::Max(0, $lib.IndexOf('# Seconds from start')))
Yes 'it carries an exact copy of the end of ServerReadyWait.ps1' ($m.Success -and $lib.Contains('# Seconds from start') -and $m.Groups[1].Value.TrimEnd() -eq $libEnd.TrimEnd())
Yes '  and -Start waits on it, not on a set time' ($body -match '\$wait = Get-ThornswoodServerReadyWait' -and $body -notmatch 'Start-Sleep -Seconds 20')

# ---- 2. -Start's block --------------------------------------------------------------
$from = $body.IndexOf("`nif (`$Start) {")
$to = $body.IndexOf("`nSay 'done'", $from)
Yes '-Start''s block is found' ($from -gt 0 -and $to -gt $from)
$block = $body.Substring($from + 1, $to + "`nSay 'done'".Length - $from)
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-4219-dev-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Path $scratch
# Each stand-in port opens on the look named in TW_OPEN ('UDP 7787=1,TCP 7788=3'),
# counted from 1; a port not named never opens.
$stand = @'
param([string]$Dev, [string]$DevVoice)
$ErrorActionPreference = 'Stop'
function Say($m) { Write-Output $m }
$devPort = 7787; $devVoicePort = 7789
$Start = $true
$script:look = 0
$script:open = @{}
foreach ($p in @($env:TW_OPEN -split ',' | Where-Object { $_ })) { $k, $v = $p -split '='; $script:open[$k] = [int]$v }
function Start-ScheduledTask { param($TaskName) Add-Content -LiteralPath $env:TW_LOG -Value ('started ' + $TaskName) }
function Get-ScheduledTask { param($TaskName, $ErrorAction) if ($TaskName -ne 'Thornswood Dev Voice' -or $env:TW_VOICE -eq '1') { [pscustomobject]@{ TaskName = $TaskName } } }
function Get-ThornswoodServerReadyWait { 3 }
function Start-Sleep { Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 100 }
function Open([string]$proto) { foreach ($k in $script:open.Keys) { $pr, $po = $k -split ' '; if ($pr -eq $proto -and $script:look -ge $script:open[$k]) { [pscustomobject]@{ LocalPort = [int]$po } } } }
function Get-NetUDPEndpoint { $script:look++; Open 'UDP' }
function Get-NetTCPConnection { Open 'TCP' }
'@
$copyFile = Join-Path $scratch 'start-block.ps1'
[IO.File]::WriteAllText($copyFile, $stand + "`n" + $block + "`n")
$log = Join-Path $scratch 'calls.log'
function Act([string]$open, [string]$voice) {
    Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
    $env:TW_OPEN = $open; $env:TW_VOICE = $voice; $env:TW_LOG = $log
    try {
        $said = @(& pwsh -NoProfile -NonInteractive -File $copyFile -Dev (Join-Path $scratch 'dev') -DevVoice (Join-Path $scratch 'voice') 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $code = $LASTEXITCODE
    } finally { Remove-Item env:TW_OPEN, env:TW_VOICE, env:TW_LOG -ErrorAction SilentlyContinue }
    return @{ Code = $code; Said = $said }
}
try {
    $r = Act 'UDP 7787=1,TCP 7788=1,TCP 7789=1' '1'
    Yes "S1: all three ports listening, it says so and ends on done (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match 'listening on UDP 7787' -and $r.Said -match 'listening on TCP 7788' -and $r.Said -match 'listening on TCP 7789' -and $r.Said -match '(?m)^done$')
    $r = Act 'UDP 7787=2,TCP 7788=4,TCP 7789=1' '1'
    Yes "S2: ports that open some looks in are waited for (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match '(?m)^done$' -and $r.Said -notmatch 'NOT LISTENING')
    $r = Act 'UDP 7787=1,TCP 7789=1' '1'
    Yes "S3: a resources port that never opens ends 1 naming it (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'NOT LISTENING after 3 s: TCP 7788\.' -and $r.Said -notmatch '(?m)^done$')
    $r = Act '' '1'
    Yes "S4: nothing listening names every port (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'NOT LISTENING after 3 s: UDP 7787, TCP 7788, TCP 7789\.')
    $r = Act 'UDP 7787=1,TCP 7788=1' '0'
    Yes "S5: with no dev voice task, dev voice's port is not waited on (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match '(?m)^done$' -and $r.Said -notmatch '7789')
    Yes '  and its task is not started' (-not ((Get-Content -LiteralPath $log) -match 'Dev Voice'))
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 3. robocopy codes, run for real with -FilesOnly ------------------------------------
if (-not $OnWindows) {
    Write-Host 'SKIP  the -FilesOnly runs: the script copies with robocopy and sets Windows ACLs, which only Windows has'
    Done
}
$ps = Get-BoxPowerShell
$box = Join-Path ([IO.Path]::GetTempPath()) ('tw-4219-box-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$bin = Join-Path $box 'bin'
$null = New-Item -ItemType Directory -Force -Path $bin
# Fails with TW_FAIL_CODE when its third argument is TW_FAIL_ON ('/E' for the
# server copy, voice-server.js for the voice copy); otherwise the real robocopy.
Set-Content -LiteralPath (Join-Path $bin 'robocopy.cmd') -Encoding ASCII -Value @(
    '@echo off',
    'if "%~3"=="%TW_FAIL_ON%" exit /b %TW_FAIL_CODE%',
    '"%SystemRoot%\System32\robocopy.exe" %*',
    'exit /b %ERRORLEVEL%')
try {
    $live = Join-Path $box 'Thornswood-Server'; $dev = Join-Path $box 'Thornswood-Server-Dev'
    $lv = Join-Path $box 'Thornswood-Voice'; $dv = Join-Path $box 'Thornswood-Voice-Dev'
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $live 'plugins'), $lv
    Set-Content -LiteralPath (Join-Path $live 'gamemode.js') -Value '// the gamemode'
    Set-Content -LiteralPath (Join-Path $live 'server-settings.json') -Value ((@{ port = 7777; name = 'Thornswood'; loadOrder = @() }) | ConvertTo-Json)
    foreach ($f in 'voice-server.js', 'headlines.js', 'server-log.js') { Set-Content -LiteralPath (Join-Path $lv $f) -Value "// $f" }
    function RunFiles([string]$on, [int]$code) {
        Remove-Item -LiteralPath $dev, $dv -Recurse -Force -ErrorAction SilentlyContinue
        $a = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $script, '-FilesOnly',
               '-Live', $live, '-Dev', $dev, '-LiveVoice', $lv, '-DevVoice', $dv)
        $old = $env:PATH; $env:PATH = $bin + [IO.Path]::PathSeparator + $old
        $env:TW_FAIL_ON = $on; $env:TW_FAIL_CODE = [string]$code
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(& $ps @a 2>&1 | ForEach-Object { "$_" }) -join "`n"; $c = $LASTEXITCODE }
        finally { $ErrorActionPreference = $eap; $env:PATH = $old; Remove-Item env:TW_FAIL_ON, env:TW_FAIL_CODE -ErrorAction SilentlyContinue }
        return @{ Code = $c; Said = $o }
    }
    $r = RunFiles 'none' 0
    Yes "R1: with robocopy working, -FilesOnly runs to the end (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match 'done, files only' -and $r.Said -match 'server files copied \(robocopy code 1\)')
    $r = RunFiles '/E' 8
    Yes "R2: a server copy with code 8 ends 1 with a FAILED line (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'FAILED copying the server files from .* \(robocopy code 8\)' -and $r.Said -notmatch '(?m)^\s*done(, files only)?\s*$')
    Yes '  and goes no further: no settings file in dev' (-not (Test-Path -LiteralPath (Join-Path $dev 'server-settings.json')))
    $r = RunFiles 'voice-server.js' 16
    Yes "R3: a voice copy with code 16 ends 1 with a FAILED line (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'FAILED copying the voice program from .* \(robocopy code 16\)' -and $r.Said -notmatch '(?m)^\s*done(, files only)?\s*$')
    Yes '  and makes no voice run file' (-not (Test-Path -LiteralPath (Join-Path $dv 'run-dev-voice.cmd')))
} finally {
    Remove-Item -LiteralPath $box -Recurse -Force -ErrorAction SilentlyContinue
}
Done
