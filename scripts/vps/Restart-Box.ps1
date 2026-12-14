<#
  Restart-Box.ps1

  Installs the Windows updates the box is waiting on, then restarts the box,
  when nobody is on either game server. Runs ON the box: the gate verbs
  Restart-Box (live, through Bramble on Patrick's Main card) and
  Read-BoxUpdates (-Check, reads only) run it. Patrick asked on 29 Nov 2026
  for the box to be updated and restarted in the window of the full wipe
  (#7496), and no verb could do either: until then the box took its updates
  only at 4 AM box time, from the policy vps-harden.ps1 sets (#3213).

      Restart-Box.ps1 -Check            say what is waiting and who is on; change nothing
      Restart-Box.ps1                   restart the box when nobody is on
      Restart-Box.ps1 -Updates          install what is waiting first, then restart

  WHO IS ON. Each server's game port and the count its online.json holds,
  read the way vps-time-wait.ps1 reads them (#2946). Anybody on either one,
  or a count that cannot be read, and nothing is installed or restarted.

  THE UPDATES. Windows Update's own API (Microsoft.Update.Session), the same
  search the 4 AM install makes: software updates not installed and not
  hidden. An update that can ask for input is not installed and is said. One
  that does not install stops the run before the restart, with its result, so
  a box is never restarted half updated without anybody being told.

  THE RESTART. shutdown.exe with two minutes' grace, so this run's answer
  reaches the gate and GitHub before Windows stops. Every Thornswood service
  starts again with the box (each is a startup task, docs\SERVER.md in the
  ops repository); Check-Site, Watch-Services and Read-Online say whether they
  did.

  Every line starts with a word: BOX, ROOM, WAITING, SKIPPED, INSTALLED,
  FAILED, RESTARTING, NOTE or STOP. Ends 0 when it did what it was asked, 1
  when it stopped.

  -Layer replaces the functions that touch Windows, the way
  vps-time-wait.ps1's does; only scripts\tests\test-restart-box.ps1 passes it.
#>
[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Updates,
    [switch]$NoPause,
    [string]$Layer = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ServerRoots = @('C:\Thornswood-Server', 'C:\Thornswood-Server-Dev')
$GraceSeconds = 120

function Say([string]$word, [string]$what) { Write-Host ($word + ' ' + $what) }

# ---------------------------------------------------------------- the layer ---

# ---- BoxGuard.ps1 (copy) ----
function Get-ThornswoodBoxRefusal {
    # scripts\vps\BoxGuard.ps1 says why this asks Windows rather than looking
    # for the game, and why it refuses when it cannot tell (#3041).
    try { $type = [int](Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop).ProductType }
    catch { return ('Windows did not say whether this is a server (' + $_.Exception.Message + '), so it is not taken for the box') }
    if ($type -eq 2 -or $type -eq 3) { return '' }
    if ($type -eq 1) { return 'this is a Windows workstation, a gaming PC or a developer''s machine, not the box' }
    return ('Windows gives this machine product type ' + $type + ', which is not a server, so it is not taken for the box')
}
# ---- end BoxGuard.ps1 ----

function Test-Elevated {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-PortOpen([int]$Port) {
    return (@(Get-NetUDPEndpoint -ErrorAction Stop | Where-Object { $_.LocalPort -eq $Port }).Count -gt 0)
}

# What Windows Update is waiting to install: a list of @{ Title; Ask; Item }.
function Get-WaitingUpdates {
    $session = New-Object -ComObject Microsoft.Update.Session
    $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Software'")
    $out = @()
    foreach ($u in $found.Updates) {
        $out += @{ Title = [string]$u.Title; Ask = [bool]$u.InstallationBehavior.CanRequestUserInput; Item = $u }
    }
    return , $out
}

# Downloads and installs those updates; one @{ Title; Ok; Code } for each.
function Install-WaitingUpdates($List) {
    $session = New-Object -ComObject Microsoft.Update.Session
    $coll = New-Object -ComObject Microsoft.Update.UpdateColl
    foreach ($w in $List) {
        if (-not $w.Item.EulaAccepted) { $w.Item.AcceptEula() }
        [void]$coll.Add($w.Item)
    }
    $down = $session.CreateUpdateDownloader()
    $down.Updates = $coll
    [void]$down.Download()
    $inst = $session.CreateUpdateInstaller()
    $inst.Updates = $coll
    $res = $inst.Install()
    $out = @()
    for ($i = 0; $i -lt $coll.Count; $i++) {
        # 2 succeeded, 3 succeeded with errors, 4 failed, 5 aborted.
        $code = [int]$res.GetUpdateResult($i).ResultCode
        $out += @{ Title = [string]$coll.Item($i).Title; Ok = ($code -eq 2); Code = $code }
    }
    return , $out
}

function Invoke-BoxRestart([int]$Seconds) {
    & shutdown.exe /r /t $Seconds /d p:2:17 /c 'Thornswood: updates and a restart in the wipe window (Restart-Box.ps1)'
    if ($LASTEXITCODE -ne 0) { throw ('shutdown.exe ended ' + $LASTEXITCODE) }
}

if ($Layer) { . $Layer }

# ---------------------------------------------------------------- the work ---

# Read the way vps-time-wait.ps1's Get-ServerRoom reads it (#2740, #2946).
function Get-ServerRoom([string]$Root) {
    $room = @{ Port = 0; Up = $null; Online = $null; Why = '' }
    $settings = Join-Path $Root 'server-settings.json'
    if (-not (Test-Path -LiteralPath $settings)) { $room.Up = $false; $room.Online = 0; $room.Why = 'no server here'; return $room }
    try {
        $s = Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json
        $room.Port = [int]$s.port
        $d = 'data'
        if ($s.dataDir) { $d = [string]$s.dataDir }
        $data = [IO.Path]::Combine($Root, $d)
    } catch { $room.Why = 'its server-settings.json does not read: ' + $_.Exception.Message; return $room }
    try { $room.Up = (Test-PortOpen $room.Port) }
    catch { $room.Why = 'its game port could not be listed: ' + $_.Exception.Message; return $room }
    if (-not $room.Up) { $room.Online = 0; return $room }
    $f = Join-Path $data 'online.json'
    if (-not (Test-Path -LiteralPath $f)) { $room.Online = 0; return $room }
    try {
        $h = New-Object IO.FileStream($f, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        try { $j = (New-Object IO.StreamReader($h, (New-Object Text.UTF8Encoding($false)), $true)).ReadToEnd() | ConvertFrom-Json } finally { $h.Dispose() }
        if ($null -eq $j -or $null -eq $j.now) { throw 'it holds no count' }
        $room.Online = [int]$j.now
    } catch { $room.Why = 'its online.json does not read: ' + $_.Exception.Message }
    return $room
}

function Invoke-RestartBox {
    $notBox = Get-ThornswoodBoxRefusal
    if ($notBox) { Say 'STOP' ($notBox + '. The gate runs this on the box.'); return 1 }
    if (-not $Check -and -not (Test-Elevated)) { Say 'STOP' 'this does not run as an administrator, so it can neither install nor restart. Nothing was changed.'; return 1 }

    $busy = @()
    foreach ($root in $ServerRoots) {
        $r = Get-ServerRoom $root
        if ($null -eq $r.Online) {
            Say 'STOP' "$root cannot say who is on ($($r.Why)), so nothing was installed or restarted."
            return 1
        }
        $up = if ($r.Up) { 'running' } else { 'not running' }
        Say 'ROOM' ("{0}: {1}, {2} on" -f $root, $up, $r.Online)
        if ($r.Online -gt 0) { $busy += "$root has $($r.Online) on" }
    }

    $waiting = @()
    if ($Check -or $Updates) {
        $found = Get-WaitingUpdates
        $waiting = @($found)
        if ($waiting.Count -eq 0) { Say 'WAITING' 'no update is waiting' }
        foreach ($w in $waiting) {
            $how = if ($w.Ask) { ' (it can ask for input, so it is not installed here)' } else { '' }
            Say 'WAITING' ($w.Title + $how)
        }
    }
    if ($Check) {
        if ($busy.Count) { Say 'NOTE' (($busy -join '; ') + ': a restart now would be refused.') }
        return 0
    }
    if ($busy.Count) { Say 'STOP' (($busy -join '; ') + ', so nothing was installed or restarted. Run it again when nobody is on.'); return 1 }

    if ($Updates) {
        foreach ($w in @($waiting | Where-Object { $_.Ask })) { Say 'SKIPPED' $w.Title }
        $take = @($waiting | Where-Object { -not $_.Ask })
        if ($take.Count) {
            $results = Install-WaitingUpdates $take
            $done = @($results)
            $failed = 0
            foreach ($d in $done) {
                if ($d.Ok) { Say 'INSTALLED' $d.Title }
                else { $failed++; Say 'FAILED' ($d.Title + ' (Windows Update result ' + $d.Code + ')') }
            }
            if ($failed) { Say 'STOP' ("$failed update(s) did not install, so the box was not restarted. The lines above say which.") ; return 1 }
        }
    }

    $at = (Get-Date).AddSeconds($GraceSeconds)
    Invoke-BoxRestart $GraceSeconds
    Say 'RESTARTING' ('the box at ' + $at.ToString('HH:mm:ss') + ' box time; every Thornswood service starts again with it. Check-Site, Watch-Services and Read-Online say whether they did.')
    return 0
}

$code = 1
try { $code = Invoke-RestartBox }
catch { $code = 1; Say 'STOP' ('it failed partway, at: ' + $_.Exception.Message + '. The box was not restarted.') }
exit $code
