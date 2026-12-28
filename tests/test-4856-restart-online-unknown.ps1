<#
  test-4856-restart-online-unknown.ps1

      pwsh -NoProfile -File .\tests\test-4856-restart-online-unknown.ps1

  #4856. Restart-Server.ps1 says it refuses while people are online unless
  -Now is passed. It started the count at -1 and, when online.json could not
  be read, said "treated as unknown" and went on to the restart, since neither
  branch after it took -1. A count with no number in it read as nobody.

  Restart-Server.ps1 runs whole here, from a copy of scripts\vps with two
  stand-ins: Request-Restart.ps1, which in the real one says the restart in
  Discord, and Invoke-ThornswoodRemote, which in the real one runs on the box.
  Each writes down that it was reached and fails, so a run that gets past the
  online check stops right there and nothing is sent anywhere. online.json is
  answered, where it is answered at all, by a small server on this machine on
  the dev server's port.

    A  a server that cannot be reached: it says who is online is not known,
       stops with exit 1, and reaches neither the notice nor the box;
    B  an online.json with no count in it: the same;
    C  an online.json that says 0: it goes on to the notice, so the check
       still lets an empty server restart;
    D  the help says it refuses when it cannot tell.

  Nothing leaves this machine. Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path
. (Join-Path $PSScriptRoot 'Windows.ps1')
# On a desktop a started program opens a window of its own unless told not to (#10248).
$hidden = if ($OnWindows) { @{ WindowStyle = 'Hidden' } } else { @{} }

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4856-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$server = $null
$savedNoProxy = $env:NO_PROXY
try {
    New-Item -ItemType Directory -Force -Path (Join-Path $T 'scripts') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts\vps') -Destination (Join-Path $T 'scripts\vps') -Recurse
    $vps = Join-Path $T 'scripts\vps'
    $reached = Join-Path $T 'reached.txt'
    $q = $reached.Replace("'", "''")
    [IO.File]::WriteAllText((Join-Path $vps 'Request-Restart.ps1'), "[IO.File]::AppendAllText('$q', ""notice`n"")`nexit 1`n")
    [IO.File]::AppendAllText((Join-Path $vps 'Send-Script.ps1'), "`nfunction Invoke-ThornswoodRemote { [IO.File]::AppendAllText('$q', ""box`n""); throw 'stand-in box' }`n")
    $restart = Join-Path $vps 'Restart-Server.ps1'

    function Run([string]$vpsName) {
        Remove-Item -LiteralPath $reached -Force -ErrorAction SilentlyContinue
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(& $pwshExe -NoProfile -NonInteractive -File $restart -Service dev -Vps $vpsName -User 'nobody' -NoPause 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        $what = if (Test-Path -LiteralPath $reached) { ([IO.File]::ReadAllText($reached)).Trim() } else { '' }
        return [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($o -join "`n"); Reached = $what }
    }
    function Show($r) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

    # ---- A ------------------------------------------------------------------
    $r = Run 'box.invalid'
    $ok = $r.Code -eq 1 -and $r.Text -match 'online\.json could not be read' -and $r.Text -match 'Who is online is not known, so nothing was restarted' -and -not $r.Reached
    Yes 'A  a server that cannot be reached: not known, exit 1, no notice and nothing sent to the box' $ok
    if (-not $ok) { Show $r; Write-Host ('      reached: ' + $r.Reached) }

    # ---- B, C: a server on this machine that answers online.json ----------
    $body = Join-Path $T 'online.json'
    $serve = Join-Path $T 'serve.ps1'
    $ready = Join-Path $T 'ready.txt'
    $serveText = @'
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add('http://127.0.0.1:7788/')
try { $l.Start() } catch { [IO.File]::WriteAllText('READY', 'no'); exit 0 }
[IO.File]::WriteAllText('READY', 'yes')
while ($true) {
    $c = $l.GetContext()
    $b = [Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText('BODY'))
    $c.Response.ContentType = 'application/json'
    $c.Response.OutputStream.Write($b, 0, $b.Length)
    $c.Response.Close()
}
'@
    [IO.File]::WriteAllText($serve, $serveText.Replace("'READY'", "'" + $ready.Replace("'", "''") + "'").Replace("'BODY'", "'" + $body.Replace("'", "''") + "'"))
    [IO.File]::WriteAllText($body, '{"total":3}')
    $server = Start-Process -FilePath $pwshExe -ArgumentList @('-NoProfile', '-File', $serve) -PassThru @hidden
    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-Path -LiteralPath $ready) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
    $up = (Test-Path -LiteralPath $ready) -and ([IO.File]::ReadAllText($ready)) -eq 'yes'
    if (-not $up) {
        Write-Host 'SKIP  B and C: the dev server''s port 7788 could not be listened on here'
    } else {
        $env:NO_PROXY = '127.0.0.1,localhost'
        $r = Run '127.0.0.1'
        $ok = $r.Code -eq 1 -and $r.Text -match 'online\.json gave no count of who is on' -and $r.Text -match 'Who is online is not known' -and -not $r.Reached
        Yes 'B  an online.json with no count: not known, exit 1, no notice and nothing sent to the box' $ok
        if (-not $ok) { Show $r; Write-Host ('      reached: ' + $r.Reached) }

        [IO.File]::WriteAllText($body, '{"now":0,"total":3}')
        $r = Run '127.0.0.1'
        $ok = $r.Text -match 'nobody is online' -and $r.Reached -eq 'notice' -and $r.Text -notmatch 'not known'
        Yes 'C  an online.json that says 0: nobody is online, and it goes on to the notice' $ok
        if (-not $ok) { Show $r; Write-Host ('      reached: ' + $r.Reached) }
    }

    # ---- D ------------------------------------------------------------------
    $help = ([IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Restart-Server.ps1'))).Split('#>')[0]
    Yes 'D  the help says it refuses when it cannot tell who is online' ($help -match 'refuses\s+too when it cannot tell who is online')
} finally {
    $env:NO_PROXY = $savedNoProxy
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
