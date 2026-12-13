<#
  Keep-RunnerLogs.ps1

      .\scripts\vps\Keep-RunnerLogs.ps1            what the task last did, and how much _diag holds
      .\scripts\vps\Keep-RunnerLogs.ps1 -Install   put the daily task on the box
      .\scripts\vps\Keep-RunnerLogs.ps1 -Remove    take the task off again

  The build runners on the box keep every log they write in their _diag
  folders and nothing ever removed one: 1.6 GB and about 4,000 files on
  21 Oct 2026, the oldest from 25 Sep (#3184). -Install puts vps-runner-logs.ps1
  on the box as C:\Thornswood-Watch\runner-logs.ps1 and a task that runs it at
  4:30 AM every day as SYSTEM, which removes the runner and worker logs older
  than 14 days. vps-runner-logs.ps1 says exactly what it removes. Runs ssh to
  the box like the other scripts here, so it works from One and, after
  Setup-CloudSsh.ps1, from a cloud thread.
#>
[CmdletBinding()]
param(
  [string]$Vps  = '',
  [string]$User = '',
  [string]$Root = 'C:\Thornswood-Watch',
  [string]$Task = 'Thornswood Runner Logs',
  [int]$Days = 14,
  [switch]$Install,
  [switch]$Remove,
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$ssh = @('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes')

$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here 'Vps.ps1')
. (Join-Path $Here 'Send-Script.ps1')
. (Join-Path $Here 'Lock-Folder.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Die($m) {
  Write-Host ''
  Write-Host "STOP. $m" -ForegroundColor Red
  if (-not $NoPause) { [void](Read-Host 'Enter to exit') }
  exit 1
}
# What the box answers is kept in $said, as Watch-Load.ps1 does (#2061).
function Remote($script) {
  return Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script $script
}
function Show($said) {
  $failed = $false
  foreach ($l in $said) {
    $c = 'Gray'
    if ("$l" -match '^FAILED') { $c = 'Red'; $failed = $true }
    if ("$l" -match '^(wrote|made|task)') { $c = 'Green' }
    Say "  $l" $c
  }
  return $failed
}

Write-Host ''
Write-Host '  THORNSWOOD  -  the build runners'' own logs, kept two weeks' -ForegroundColor White

if ($Remove) {
  Head 'Taking it off'
  # The task is looked for by name before it is taken off, so a task that is
  # not there is no error and any error is a real one. Until #4855 this ran
  # schtasks /delete and took any exit but 0 for a task that was not there,
  # and ended 0: schtasks ends 1 for a task it may not delete as well.
  $said = Remote @"
`$ErrorActionPreference = 'Continue'
`$ProgressPreference = 'SilentlyContinue'
try { `$there = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { `$_.TaskName -eq '$Task' -and `$_.TaskPath -eq '\' }) }
catch { 'FAILED    Windows would not list the scheduled tasks: ' + `$_.Exception.Message; exit 1 }
if (`$there.Count) {
  try { Unregister-ScheduledTask -TaskName '$Task' -TaskPath '\' -Confirm:`$false -ErrorAction Stop }
  catch { 'FAILED    Windows would not take $Task off: ' + `$_.Exception.Message; exit 1 }
  try { `$there = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { `$_.TaskName -eq '$Task' -and `$_.TaskPath -eq '\' }) }
  catch { 'FAILED    Windows would not list the scheduled tasks: ' + `$_.Exception.Message; exit 1 }
  if (`$there.Count) { 'FAILED    $Task is still there, although Windows took the removal without an error'; exit 1 }
  'the task is gone'
} else { 'there was no task called $Task' }
"@
  $code = $LASTEXITCODE
  $failed = Show $said
  if ($code -ne 0 -or $failed) { Die "the task was not shown to be gone (the box ended $code)." }
  if (-not $NoPause) { [void](Read-Host 'Enter to close') }
  exit 0
}

if ($Install) {
  $keeper = Join-Path $Here 'vps-runner-logs.ps1'
  if (-not (Test-Path -LiteralPath $keeper)) { Die 'There is no vps-runner-logs.ps1 next to this script.' }
  $errs = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($keeper, [ref]$null, [ref]$errs)
  if ($errs -and $errs.Count) { Die ('vps-runner-logs.ps1 does not parse: ' + $errs[0].Message + '. Nothing was sent.') }

  Head 'Putting it on the box'
  # Sent as base64 and written out there byte for byte, as Watch-Load.ps1 does.
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($keeper))
  $said = Remote @"
`$ErrorActionPreference = 'Continue'
$(Get-ThornswoodLockedFolderScript $Root)
[IO.File]::WriteAllBytes('$Root\runner-logs.ps1', [Convert]::FromBase64String('$b64'))
'wrote     $Root\runner-logs.ps1  ' + (Get-Item '$Root\runner-logs.ps1').Length + ' bytes'
# Daily at 4:30 AM, after the nightly checks and the backup, as SYSTEM.
`$null = & schtasks /create /tn '$Task' /sc daily /st 04:30 /ru SYSTEM /rl HIGHEST /f /tr 'pwsh -NoProfile -ExecutionPolicy Bypass -File $Root\runner-logs.ps1 -Days $Days' 2>&1
if (`$LASTEXITCODE -eq 0) { 'made      the task, daily at 4:30 AM, keeping $Days days' } else { 'FAILED    schtasks exited with ' + `$LASTEXITCODE }
# Once now, so the 1.6 GB goes today and any problem shows here. Waited for
# until that run has ended: the task's last run is this one and it is no
# longer running, up to ten minutes. Until 30 Nov this slept 20 seconds and
# read the log whether or not the run had ended (#4147). The start is taken
# to the second, as the task's last run time is.
`$now = Get-Date
`$began = `$now.AddTicks(-(`$now.Ticks % [TimeSpan]::TicksPerSecond))
`$null = & schtasks /run /tn '$Task' 2>&1
`$ran = `$LASTEXITCODE
`$ended = `$false
if (`$ran -ne 0) { 'FAILED    schtasks /run exited with ' + `$ran + ', so the first run did not start' }
else {
  `$until = (Get-Date).AddMinutes(10)
  while (-not `$ended -and (Get-Date) -lt `$until) {
    `$info = Get-ScheduledTaskInfo -TaskName '$Task' -EA SilentlyContinue
    `$state = [string](Get-ScheduledTask -TaskName '$Task' -EA SilentlyContinue).State
    if (`$info -and `$info.LastRunTime -ge `$began -and `$state -ne 'Running') { `$ended = `$true } else { Start-Sleep -Seconds 1 }
  }
  if (-not `$ended) { 'FAILED    the first run had not ended ten minutes after it was started' }
  elseif (`$info.LastTaskResult -ne 0) { 'FAILED    the first run ended with ' + `$info.LastTaskResult }
  else { 'ran       the first run, which ended with 0' }
}
if (Test-Path '$Root\runner-logs.log') { Get-Content '$Root\runner-logs.log' -Tail 5 | ForEach-Object { 'log       ' + `$_ } } else { 'FAILED    the first run wrote no runner-logs.log' }
if (Get-ScheduledTask -TaskName '$Task' -EA SilentlyContinue) { 'task      $Task is registered' } else { 'FAILED    there is no task called $Task after making it' }
"@
  $failed = Show $said
  $text = (@($said) | ForEach-Object { "$_" }) -join "`n"
  if ($text -notmatch '(?m)^made\s') { $failed = $true; Say '  the box never said it made the task' 'Red' }
  if ($text -notmatch '(?m)^task\s+.* is registered') { $failed = $true; Say '  the box never said the task is registered' 'Red' }
  if ($failed) { Die 'The task did not take on the box. Read the lines above, then run -Install again.' }
  if (-not $NoPause) { [void](Read-Host 'Enter to close') }
  exit 0
}

Head 'The task, and what _diag holds'
$said = Remote @"
`$ErrorActionPreference = 'Continue'
`$t = Get-ScheduledTask -TaskName '$Task' -EA SilentlyContinue
if (`$t) {
  `$i = Get-ScheduledTaskInfo -TaskName '$Task'
  'task      ' + `$t.State + ', last ran ' + `$i.LastRunTime + ', result ' + `$i.LastTaskResult
} else { 'FAILED    the task is not installed. Run this with -Install' }
foreach (`$r in @(Get-ChildItem -LiteralPath 'C:\' -Directory -Force | Where-Object { `$_.Name -match '^Thornswood-Runner\d*$' })) {
  `$fs = @(Get-ChildItem -LiteralPath (Join-Path `$r.FullName '_diag') -File -Recurse -Force -EA SilentlyContinue)
  `$old = @(`$fs | Sort-Object LastWriteTime | Select-Object -First 1)
  '{0,-24} {1,6} files {2,8:N1} MB  oldest {3}' -f `$r.Name, `$fs.Count, ((`$fs | Measure-Object Length -Sum).Sum / 1MB), `$(if (`$old) { `$old[0].LastWriteTime.ToString('yyyy-MM-dd') } else { '-' })
}
if (Test-Path '$Root\runner-logs.log') { Get-Content '$Root\runner-logs.log' -Tail 5 | ForEach-Object { 'log       ' + `$_ } }
"@
$failed = Show $said
if (-not $NoPause) { [void](Read-Host 'Enter to close') }
exit ([int]$failed)
