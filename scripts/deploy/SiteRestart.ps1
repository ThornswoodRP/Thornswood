<#
  SiteRestart.ps1

  Starting the site again on the box after a script has changed its
  config.json: the old site waited for until it has exited, then started
  by its task, then waited for until its front page answers, up to a stated
  deadline.

  Who takes it: dot-sourced on this machine, after ServerHold.ps1, by
  Set-Turnstile.ps1, Rotate-ServerPassword.ps1 and Setup-Domain.ps1. Each
  puts Get-ThornswoodSiteRestartScript's text in front of what it runs on
  the box and calls Restart-ThornswoodSite there. Setup-Domain.ps1 also sends
  Get-ThornswoodProcessWaitScript's text, the stop and the wait alone, in
  front of its Caddy restart.

      . (Join-Path $Here '..\vps\ServerHold.ps1')
      . (Join-Path $Here 'SiteRestart.ps1')
      ... $(Get-ThornswoodSiteRestartScript -Script 'Set-Turnstile.ps1') ...
      Restart-ThornswoodSite -Root 'C:\Thornswood-Docs' -Why 'new turnstile keys'

  The text it sends is the part of StopAndMove.ps1 that stops a process and
  waits for it to exit (Get-ThornswoodProcessHeld, Stop-ThornswoodProcessHeld
  and the three values they use, taken out of that file with PowerShell's
  parser, so there is one copy of them), the hold (ServerHold.ps1), and
  Restart-ThornswoodSite. Not the rest of StopAndMove.ps1: its C# for the
  looks and the moves is compiled when it loads, which takes seconds, and a
  restart moves nothing.

  Keep it ASCII: the box reads it as it is sent.

  WHY, issue #4147. Until 30 Nov 2026 each of the three ended the site's node
  with Stop-Process, slept a second, started the task, slept three seconds,
  and called the site back if something listened on 3001 (Setup-Domain did
  not look at all). Stop-Process returns once Windows has been asked to end a
  process, not once it has ended (#2928: 8 to 403 ms on the box), so the new
  site could start while the old one still had the port; and a site that took
  longer than three seconds to listen read as one that did not come back,
  while one that listened and then threw on its first request read as up.
  Nothing held the watchdog back either, so it could start a second site in
  the middle (#5155).

  Now the site's processes are opened before anything is asked to stop, the
  site is held, its task stopped and each process waited for until it has
  exited (Stop-ThornswoodProcessHeld). Then the task is started and the front
  page asked until it answers with anything under 500, the way Deploy-Docs.ps1
  asks it after a swap, up to $ThornswoodSiteAnswerSeconds. Then the hold is
  taken away. The last line is 'site restarted', or one that starts
  'SITE DID NOT COME BACK' and says why.
#>

# How long the site may take to answer after its task is started. Deploy-Docs
# gives it 30 seconds by default after a swap; this is twice that, because
# here nobody chose the moment and a slow first start is still a start.
$ThornswoodSiteAnswerSeconds = 60
$ThornswoodSiteRestartHere = $PSScriptRoot

# The part of StopAndMove.ps1 that stops a process and waits for it to exit,
# as text to send in front of what runs on the box. Setup-Domain.ps1 sends it
# in front of its Caddy restart too.
function Get-ThornswoodProcessWaitScript {
  $text = [IO.File]::ReadAllText((Join-Path $ThornswoodSiteRestartHere 'StopAndMove.ps1'))
  $ast = [Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$null)
  $want = @('$ThornswoodExitSeconds', '$ThornswoodNotHeld', '$ThornswoodStillRunning')
  $parts = @(foreach ($s in $ast.EndBlock.Statements) {
    if ($s -is [Management.Automation.Language.AssignmentStatementAst] -and $want -contains $s.Left.Extent.Text) { $s.Extent.Text }
    if ($s -is [Management.Automation.Language.FunctionDefinitionAst] -and @('Get-ThornswoodProcessHeld', 'Stop-ThornswoodProcessHeld') -contains $s.Name) { $s.Extent.Text }
  })
  if ($parts.Count -ne 5) { throw ('StopAndMove.ps1 does not have the three values and two functions a site restart takes (found ' + $parts.Count + ' of 5). Nothing was sent.') }
  return (($parts -join "`r`n") + "`r`n")
}

# The text a script sends in front of what runs on the box, so the box needs
# nothing of its own. $Script names the script, for the hold's by.
function Get-ThornswoodSiteRestartScript {
  param([Parameter(Mandatory = $true)][string]$Script)
  return ((Get-ThornswoodProcessWaitScript) + (Get-ThornswoodHoldScript -Script $Script) +
    '$ThornswoodSiteAnswerSeconds = ' + $ThornswoodSiteAnswerSeconds + "`r`n" +
    'function Restart-ThornswoodSite {' + (Get-Item 'function:Restart-ThornswoodSite').ScriptBlock.ToString() + "}`r`n")
}

# On the box: the site from $Root, on $Port, started by $Task.
function Restart-ThornswoodSite {
  param(
    [Parameter(Mandatory = $true)][string]$Root,
    [Parameter(Mandatory = $true)][string]$Why,
    [int]$Port = 3001,
    [string]$Task = 'Thornswood Docs',
    [int]$Seconds = $ThornswoodSiteAnswerSeconds
  )
  $Root = $Root.TrimEnd('\')
  $ids = @()
  foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -EA SilentlyContinue)) {
    if ($p.CommandLine -and $p.CommandLine.IndexOf($Root + '\', [StringComparison]::OrdinalIgnoreCase) -ge 0) { $ids += $p.ProcessId }
  }
  $ids += @(Get-NetTCPConnection -LocalPort $Port -State Listen -EA SilentlyContinue | Select-Object -ExpandProperty OwningProcess)
  $held = @(Get-ThornswoodProcessHeld $ids)
  $ThornswoodNotHeld
  Set-ThornswoodHold -Target $Task -Why $Why -By $HoldBy
  # A refusal is said with Windows' answer; what the task ran is stopped by
  # id below whatever it said (#9712).
  try { Stop-ScheduledTask -TaskName $Task -ErrorAction Stop }
  catch { 'the task ' + $Task + ' would not stop (' + $_.Exception.Message + '); its processes are stopped by id instead' }
  foreach ($p in $held) { 'stopped pid ' + $p.Id }
  Stop-ThornswoodProcessHeld $held
  if ($ThornswoodNotHeld.Count -or $ThornswoodStillRunning.Count) {
    Clear-ThornswoodHold -Target $Task
    'SITE DID NOT COME BACK: the old site had not exited, so it was not started again; the watchdog starts it once it has'
    return
  }
  $startWhy = ''
  try { Start-ScheduledTask -TaskName $Task -ErrorAction Stop }
  catch { $startWhy = $_.Exception.Message }
  if ($startWhy) {
    Clear-ThornswoodHold -Target $Task
    'SITE DID NOT COME BACK: the task ' + $Task + ' would not start: ' + $startWhy
    return
  }
  $until = (Get-Date).AddSeconds($Seconds)
  $code = 0
  $last = 'nothing answered'
  while ($true) {
    try {
      $r = Invoke-WebRequest -Uri ('http://127.0.0.1:' + $Port + '/') -UseBasicParsing -TimeoutSec 5
      $code = [int]$r.StatusCode
    } catch {
      if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
      $last = $_.Exception.Message
    }
    if ($code -gt 0 -and $code -lt 500) { break }
    if ($code) { $last = 'it answered ' + $code }
    if ((Get-Date) -gt $until) { break }
    Start-Sleep -Milliseconds 500
  }
  Clear-ThornswoodHold -Target $Task
  if ($code -gt 0 -and $code -lt 500) { 'site restarted'; return }
  'SITE DID NOT COME BACK: port ' + $Port + ' did not answer within ' + $Seconds + ' seconds of the start (' + $last + ')'
}
