<#
  vps-capture-443.ps1

  Captures the SYN and RST packets on port 443 at the box's network card for
  a set time, so #2946 can see whether the TLS connects from a cloud session
  that stall and then reset ever reach the box, and whether the box answers
  them. Runs ON the box, in PowerShell 7 as Administrator, sent by
  Remote.ps1 from a clean main checkout:

      .\scripts\vps\Remote.ps1 -File .\scripts\vps\vps-capture-443.ps1 -Arguments '-Start -Minutes 15'
      .\scripts\vps\Remote.ps1 -File .\scripts\vps\vps-capture-443.ps1 -Arguments '-Status'
      .\scripts\vps\Remote.ps1 -File .\scripts\vps\vps-capture-443.ps1 -Arguments '-Stop'

  WHY A SCRIPT. The capture was written up as lines to type into a shell on
  the box (#2946's releases steps, 20 Oct), and lines typed onto the live box
  from a cloud session are what the safety check refuses (#2970). This is
  the same capture as a reviewed file that only runs from merged main.

  WHY IT DOES NOT WAIT. The capture is for connections that reset, and an ssh
  session held open for fifteen minutes through the same path is one of
  them. So -Start returns at once, and the end of the capture is a one-shot
  scheduled task on the box, "Thornswood capture 443 stop", that stops
  pktmon, removes the two filters, writes the text form and deletes itself
  at the end time. -Stop does the same at once and removes the task, and
  checks each step: pktmon's exit code, then that pktmon says it is not
  running, has no filters left and wrote a new text form.

  WHAT IT KEEPS. Only TCP packets on port 443 with SYN or RST set, 128 bytes
  of each, in a circular file of at most 64 MB:
      C:\Thornswood-Watch\capture-443\capture.etl    the capture
      C:\Thornswood-Watch\capture-443\capture.txt    its text form, written at the end
  It changes nothing else: no firewall rule, no service, no other filter.
  -Start refuses while a capture of its own is still set to stop, and while
  pktmon has filters it did not add, since it would remove them at the end.
  It checks the exit code of every pktmon step, and reads the filter list
  back before it starts: pktmon with no filter captures every packet (#4219),
  so it starts only when the list holds exactly its two filters.

  WHERE IT KEEPS THEM. The two files outlive the run that starts the capture:
  the task writes the text form after this script has gone, and -Status and
  whoever reads the capture come later. C:\Windows\Temp is the scratch every
  script sent to the box shares, one run's files under names of their own
  (scripts\tests\test-send-script.ps1), so a file kept past its run is not put there
  (#3017). The capture holds the address of everything that connects to 443,
  so it goes in the watchdog's folder, which takes nothing from C:\, is
  SYSTEM's and Administrators' only, gives the bot read on its own files and
  nothing below them, and is on the list of places no service may reach
  (Lock-VpsFolders.ps1, Bot-Service.ps1, ServiceAccount.ps1). The capture's
  folder is made inside it and takes those rules. -Start refuses on a box
  without the watchdog's folder rather than make one with C:\'s rules.

  WHAT IT PRINTS:
      STARTED <minutes> min, stops at <UTC>     -Start
      RUNNING stops at <UTC> / NOT RUNNING      -Status, then pktmon status
                                                and both files with their sizes
      STOPPED                                   -Stop
      REFUSED <why>                             nothing was changed
      FAILED <step> (exit <code>): <what pktmon said>; <what was undone>
                                                -Start, nothing is captured
      NOT STOPPED CLEANLY: <each step that failed>
                                                -Stop, every step still ran
  Exit 0 when it did what was asked, 1 when it refused or a step failed.

  scripts\tests\test-capture-443.ps1 holds it to all of this.
#>
[CmdletBinding()]
param(
    [switch]$Start,
    [switch]$Status,
    [switch]$Stop,
    [ValidateRange(1, 30)][int]$Minutes = 15
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Watch = 'C:\Thornswood-Watch'
$Dir = 'C:\Thornswood-Watch\capture-443'
$Etl = 'C:\Thornswood-Watch\capture-443\capture.etl'
$Txt = 'C:\Thornswood-Watch\capture-443\capture.txt'
$Task = 'Thornswood capture 443 stop'
$Filters = @('tw443syn', 'tw443rst')

if ((@($Start, $Status, $Stop) | Where-Object { $_ }).Count -ne 1) { 'REFUSED say one of -Start, -Status or -Stop'; exit 1 }

# The end of a capture as the task runs it, after this script has gone.
# cmd.exe runs each whatever the one before it said, so a capture that has
# already stopped still gets its text form and its filters removed. -Stop
# runs the same three steps below and checks each.
$End = 'pktmon stop & pktmon filter remove & pktmon etl2txt "' + $Etl + '" --out "' + $Txt + '"'

function Get-Ours { Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue }

# Runs one pktmon step and keeps what it said and its exit code, since the
# next command overwrites $LASTEXITCODE (#4219: the failed start printed the
# exit code of the filter remove that came after it).
function Invoke-Pktmon {
    $script:Said = @(& pktmon @args 2>&1 | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
    $script:Code = $LASTEXITCODE
}

# The filters pktmon holds, one 'name FLAG port' each.
function Get-FilterRows {
    Invoke-Pktmon filter list
    @([regex]::Matches(($script:Said -join "`n"), '(?m)^\s*\d+\s+(\S+)\s+TCP \((\w+)\)\s+(\d+)\s*$') | ForEach-Object { $_.Groups[1].Value + ' ' + $_.Groups[2].Value + ' ' + $_.Groups[3].Value })
}

# A step of -Start failed: takes the filters away again, says so, ends 1.
function Exit-Failed([string]$what) {
    $undo = 'the filters were removed again'
    Invoke-Pktmon filter remove
    if ($script:Code -ne 0) { $undo = 'and removing the filters failed too (exit ' + $script:Code + '): ' + ($script:Said -join ' ') }
    'FAILED ' + $what + '; ' + $undo
    exit 1
}

if ($Status) {
    $t = Get-Ours
    if ($t) { 'RUNNING stops at ' + ([datetime]$t.Triggers[0].StartBoundary).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } else { 'NOT RUNNING' }
    & pktmon status 2>&1 | ForEach-Object { '  ' + $_ }
    foreach ($f in $Etl, $Txt) { if (Test-Path -LiteralPath $f) { '{0} {1} bytes, {2:yyyy-MM-ddTHH:mm:ssZ}' -f $f, (Get-Item -LiteralPath $f).Length, (Get-Item -LiteralPath $f).LastWriteTimeUtc } }
    exit 0
}

if ($Stop) {
    if (-not (Get-Ours)) { 'REFUSED no capture of this script is running, so nothing was changed'; exit 1 }
    $from = (Get-Date).ToUniversalTime().AddSeconds(-2)
    $bad = @()
    try { Unregister-ScheduledTask -TaskName $Task -Confirm:$false } catch { $bad += 'the stop task was not removed (' + $_.Exception.Message + ')' }
    # Each step runs whatever the one before it said, as the task's do.
    Invoke-Pktmon stop
    $script:Said | ForEach-Object { '  ' + $_ }
    if ($script:Code -ne 0) { $bad += 'pktmon stop exited ' + $script:Code }
    Invoke-Pktmon filter remove
    $script:Said | ForEach-Object { '  ' + $_ }
    if ($script:Code -ne 0) { $bad += 'pktmon filter remove exited ' + $script:Code }
    Invoke-Pktmon etl2txt $Etl --out $Txt
    $script:Said | ForEach-Object { '  ' + $_ }
    if ($script:Code -ne 0) { $bad += 'pktmon etl2txt exited ' + $script:Code }
    # Then what the steps were for.
    Invoke-Pktmon status
    if ($script:Code -ne 0 -or ($script:Said -join ' ') -notmatch 'not running') { $bad += 'pktmon status does not say it stopped: ' + ($script:Said -join ' ') }
    $left = @(Get-FilterRows)
    if ($script:Code -ne 0 -or $left.Count) { $bad += 'pktmon still has filters: ' + $(if ($left.Count) { $left -join ', ' } else { 'filter list exited ' + $script:Code }) }
    if (-not (Test-Path -LiteralPath $Txt) -or (Get-Item -LiteralPath $Txt).LastWriteTimeUtc -lt $from) { $bad += 'no new text form at ' + $Txt }
    if ($bad.Count) { 'NOT STOPPED CLEANLY: ' + ($bad -join '; '); exit 1 }
    'STOPPED'
    exit 0
}

# -Start
if (Get-Ours) { 'REFUSED a capture is already running; -Status says when it stops. Nothing was changed.'; exit 1 }
Invoke-Pktmon filter list
$others = @([regex]::Matches(($script:Said -join "`n"), '(?m)^\s*\d+\s+(\S+)') | ForEach-Object { $_.Groups[1].Value } | Where-Object { $Filters -notcontains $_ })
if ($others.Count) { 'REFUSED pktmon has filters this script did not add (' + ($others -join ', ') + '), and the end of a capture removes every filter. Nothing was changed.'; exit 1 }
if (-not (Test-Path -LiteralPath $Watch -PathType Container)) { 'REFUSED the watchdog''s folder ' + $Watch + ' is not on this box, and the capture is kept inside it (Watch-Services.ps1 -Install makes it). Nothing was changed.'; exit 1 }
if (-not (Test-Path -LiteralPath $Dir)) { $null = New-Item -ItemType Directory -Path $Dir }

Invoke-Pktmon filter remove
if ($script:Code -ne 0) { 'FAILED pktmon filter remove (exit ' + $script:Code + '): ' + ($script:Said -join ' ') + '; nothing was added or started'; exit 1 }
Invoke-Pktmon filter add $Filters[0] -t TCP SYN -p 443
if ($script:Code -ne 0) { Exit-Failed ('pktmon filter add ' + $Filters[0] + ' (exit ' + $script:Code + '): ' + ($script:Said -join ' ')) }
Invoke-Pktmon filter add $Filters[1] -t TCP RST -p 443
if ($script:Code -ne 0) { Exit-Failed ('pktmon filter add ' + $Filters[1] + ' (exit ' + $script:Code + '): ' + ($script:Said -join ' ')) }
# pktmon with no filter captures every packet, so it starts only on exactly
# these two, read back from pktmon itself.
$want = @(($Filters[0] + ' SYN 443'), ($Filters[1] + ' RST 443'))
$have = @(Get-FilterRows)
if ($script:Code -ne 0 -or ($have -join ', ') -ne ($want -join ', ')) { Exit-Failed ('pktmon filter list (exit ' + $script:Code + ') shows ' + $(if ($have.Count) { $have -join ', ' } else { 'no filters' }) + ', not ' + ($want -join ', ')) }
Invoke-Pktmon start --capture --comp nics --pkt-size 128 --file-name $Etl --file-size 64 --log-mode circular
if ($script:Code -ne 0) { Exit-Failed ('pktmon start (exit ' + $script:Code + '): ' + ($script:Said -join ' ')) }

$at = (Get-Date).AddMinutes($Minutes)
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c ' + $End + ' & schtasks /delete /tn "' + $Task + '" /f')
$trigger = New-ScheduledTaskTrigger -Once -At $at
$who = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
try { Register-ScheduledTask -TaskName $Task -Action $action -Trigger $trigger -Principal $who | Out-Null }
catch {
    # Without the task nothing would ever stop the capture.
    $why = $_.Exception.Message
    Invoke-Pktmon stop
    $stopped = if ($script:Code -eq 0) { 'pktmon was stopped' } else { 'pktmon stop failed too (exit ' + $script:Code + ')' }
    Exit-Failed ('the stop task was not made (' + $why + '), so ' + $stopped)
}
'STARTED {0} min, stops at {1:yyyy-MM-ddTHH:mm:ssZ}' -f $Minutes, $at.ToUniversalTime()
exit 0
