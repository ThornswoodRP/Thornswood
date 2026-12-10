<#
.SYNOPSIS
  Renews the build runners' outbound firewall rules on the box every week, with Install-Runner.ps1's own code, and tells staff when a renewal fails.

.DESCRIPTION
  Issue #4141. Each build runner's account on the box may reach GitHub,
  loopback and the package feeds only (Install-Runner.ps1, WHAT A PULL
  REQUEST JOB MAY REACH): its outbound rules block every address outside
  GitHub's published lists (api.github.com/meta) and what the feeds' names
  resolve to. Those were read only when somebody ran Install-Runner.ps1
  -NetworkOnly by hand, so when GitHub published a new range or a feed's
  CDN moved, a runner could not reach it until the next hand run.

  THE SAME CODE AS THE HAND RUN. Nothing here makes a rule of its own. The
  script put on the box is built from Install-Runner.ps1 itself: its
  $rangeLib (the lists as ranges to block), $listLib (the fetch of
  api.github.com/meta, run as a process of its own as the hand run runs it)
  and $guardLib (Set-RunnerFirewall, which replaces an account's group of
  rules), with BoxFirewall.ps1's refresh in it as Install-Runner.ps1 puts it
  there. The feeds are the ones the deploy gate's Install-Runner verb gives
  -AllowHost (scripts\vps\gate\verbs.json), read when it is built.

  WHAT A RUN DOES, on the box, as SYSTEM:
    1. Finds every runner service there (actions.runner.*) that runs from a
       Thornswood-Runner folder as an account of its own, and keeps those
       whose group, 'Thornswood PR runner <account>', has rules. A runner
       with none is named and left alone: -NetworkOnly -Remove is how its
       rules are taken off on purpose, and this never puts them back.
    2. Fetches GitHub's lists and resolves each feed. Either failing stops
       the run before any rule is touched, so every runner keeps the rules
       it had.
    3. Writes each runner's group again with Set-RunnerFirewall.
  Every line goes into runner-firewall.log beside it. A run that fails
  appends ONE message to the watchdog's outbox, alerts.jsonl in
  C:\Thornswood-Watch, in the shape Watch-Services.ps1 delivers (id, at,
  service, kind, text; kind 'failed', which availability does not count as
  an outage), and ends 1, which -Status shows as the task's last result.

  FROM THIS MACHINE, over ssh as the other box scripts here:
      .\scripts\vps\Refresh-RunnerFirewall.ps1 -Install   build it, put it on the box, run it once
      .\scripts\vps\Refresh-RunnerFirewall.ps1 -Status    the task, and the log's last run
      .\scripts\vps\Refresh-RunnerFirewall.ps1 -Remove    take the task off
      .\scripts\vps\Refresh-RunnerFirewall.ps1 -WriteTo <file>
                                         write the box script and change nothing
  -Install writes C:\Thornswood-Watch\runner-firewall.ps1 and a task,
  "Thornswood Runner Firewall", that runs it as SYSTEM every week on -Day at
  -At (box time). It then runs it once in the same session and stops on a
  run that fails, so a box script that cannot work is seen at its install,
  not a week later. Run -Install again after a change to Install-Runner.ps1's
  libraries or to the verb's -AllowHost, so the box runs main's code.

  -WriteTo takes -MetaUri, -Store, -Alerts and -Log too, which only tests
  change: tests\test-4141-runner-firewall-refresh.ps1 runs the script it
  writes against stand-ins for the firewall and services.
#>
[CmdletBinding()]
param(
  [switch]$Install,
  [switch]$Remove,
  [switch]$Status,
  [string]$WriteTo = '',
  [string]$MetaUri = 'https://api.github.com/meta',
  [string]$Store = 'localhost',
  [string]$Alerts = '',
  [string]$Log = '',
  [string[]]$AllowHost = @(),
  [string]$Vps = '',
  [string]$User = '',
  [string]$Root = 'C:\Thornswood-Watch',
  [string]$Task = 'Thornswood Runner Firewall',
  [ValidateSet('MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN')][string]$Day = 'SUN',
  [string]$At = '05:30',
  [switch]$NoPause
)
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here 'BoxFirewall.ps1')

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Done([int]$code) { Write-Host ''; if (-not $NoPause) { [void](Read-Host 'Enter to close') }; exit $code }
function Die($m) { Write-Host ''; Write-Host "STOP. $m" -ForegroundColor Red; Done 1 }
function Quote([string]$s) { "'" + $s.Replace("'", "''") + "'" }

# Install-Runner.ps1's three libraries, as text, each evaluated the way that
# script evaluates it ($guardLib starts with BoxFirewall.ps1's function).
# Found by name in its syntax tree, so a library that is renamed or set twice
# stops the build rather than leaving one out.
function Get-InstallRunnerLibs([string]$installer) {
  $errs = $null
  $ast = [Management.Automation.Language.Parser]::ParseFile($installer, [ref]$null, [ref]$errs)
  if ($errs -and $errs.Count) { throw ($installer + ' does not parse: ' + $errs[0].Message) }
  $libs = @{}
  foreach ($name in 'rangeLib', 'listLib', 'guardLib') {
    $set = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq ('$' + $name) }, $true))
    if ($set.Count -ne 1) { throw ($installer + ' sets $' + $name + ' ' + $set.Count + ' times, not once') }
    $libs[$name] = [string](& ([scriptblock]::Create($set[0].Right.Extent.Text)))
    if (-not $libs[$name].Trim()) { throw ('$' + $name + ' in ' + $installer + ' is empty') }
  }
  $libs
}

# The feeds the deploy gate's Install-Runner verb gives -AllowHost, so the
# weekly run allows what a hand run through the gate allows.
function Get-GateAllowHost([string]$verbsFile) {
  $fixed = @((Get-Content -LiteralPath $verbsFile -Raw | ConvertFrom-Json).verbs.'Install-Runner'.fixed)
  $i = [Array]::IndexOf([object[]]$fixed, '-AllowHost')
  if ($i -lt 0 -or $i + 1 -ge $fixed.Count) { throw ($verbsFile + ' gives the Install-Runner verb no -AllowHost') }
  @(([string]$fixed[$i + 1]) -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
}

# What runs on the box. Single quoted: it reads the settings and libraries
# put above it and nothing else.
$refresh = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$grdStore = $rfStore
$rfLines = New-Object Collections.Generic.List[string]
function Note([string]$m) {
  $rfLines.Add($m)
  Write-Output $m
  if ($rfLog) { [IO.File]::AppendAllText($rfLog, (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $m + "`r`n", (New-Object Text.UTF8Encoding($false))) }
}
# One message into the watchdog's outbox, the shape Watch-Services.ps1 Tell
# writes, appended whole with its line ending so the bot never reads half.
function Tell([string]$text) {
  if (-not $rfAlerts) { return }
  $now = Get-Date
  $id = $now.ToString('yyyyMMddHHmmss') + '-runnerfirewall-failed'
  if ($text.Length -gt 1900) { $text = $text.Substring(0, 1900) }
  $row = [ordered]@{ id = $id; at = ([DateTimeOffset]$now).ToUnixTimeSeconds(); service = 'runner firewall'; kind = 'failed'; text = $text } | ConvertTo-Json -Compress
  [IO.File]::AppendAllText($rfAlerts, $row + "`r`n", (New-Object Text.UTF8Encoding($false)))
  Note ('told staff: ' + $id)
}
function Fail([string]$why, [string]$rules) {
  Note ('FAILED    ' + $why)
  Tell ('**The build runners'' outbound rules were not renewed.** ' + $why + ' ' + $rules + ' The weekly task tries again next week; Install-Runner -NetworkOnly -Number <n> through the gate renews one now.')
  exit 1
}

Note ('renewing the build runners'' outbound rules, store ' + $grdStore)
# 1. The runners whose rules are on.
try { $services = @(Get-CimInstance Win32_Service -Filter "Name LIKE 'actions.runner.%'" -ErrorAction Stop) }
catch { Fail ('Windows would not list the runner services: ' + $_.Exception.Message) 'No rule was changed.' }
$runners = @()
foreach ($svc in $services) {
  $exe = ('' + $svc.PathName).Trim().Trim('"')
  # By text, not Split-Path, so it reads a Windows path the same anywhere.
  $root = $(if ($exe -match '^(.+)\\bin\\[^\\]+$') { $Matches[1] } else { '' })
  $acct = (('' + $svc.StartName) -split '\\')[-1]
  if ($root -notmatch '^[A-Za-z]:\\Thornswood-Runner') { Note ($svc.Name + ' runs from ' + $exe + ', not a Thornswood-Runner folder, so it is left alone'); continue }
  if (-not $acct -or $acct -match '^(LocalSystem|LocalService|NetworkService)$') { Note ($svc.Name + ' runs as ' + $svc.StartName + ', not an account of its own, so it is left alone'); continue }
  $group = 'Thornswood PR runner ' + $acct
  $had = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $group -EA SilentlyContinue)
  if (-not $had.Count) { Note ($acct + ' has no outbound rules, so it is left alone (Install-Runner -NetworkOnly puts them on)'); continue }
  $runners += [pscustomobject]@{ Account = $acct; Group = $group; Had = $had.Count }
}
if (-not $runners.Count) { Note 'no runner here has outbound rules to renew'; exit 0 }

# 2. The lists and the feeds, before any rule is touched. The fetch runs as a
# process of its own, as Install-Runner.ps1's hand run runs it. It is handed
# to pwsh as a script block, so PowerShell encodes it and brings its errors
# back as records, rather than a command line built here (#7674).
$pwsh = (Get-Process -Id $PID).Path
$ask = [scriptblock]::Create($rfListLib + "`nGet-RunnerLists " + "'" + $rfMetaUri.Replace("'", "''") + "'`n")
$ErrorActionPreference = 'Continue'
$said = @(& $pwsh -NoProfile -NonInteractive -Command $ask 2>&1 | ForEach-Object { [string]$_ })
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
$kept = 'Every runner keeps the rules it had.'
try { $lists = Read-RunnerLists $said 'this box' }
catch { Fail $_.Exception.Message $kept }
if ($code -ne 0) { Fail ('reading the published lists on this box stopped (exit ' + $code + '): ' + (@($said | Select-Object -Last 3) -join ' ')) $kept }
$addresses = @()
foreach ($h in $rfAllowHost) {
  try { $ips = @(Resolve-RunnerHost $h) } catch { Fail $_.Exception.Message $kept }
  Note ('-AllowHost ' + $h + ': ' + ($ips -join ', '))
  $addresses += $ips
}
try { $blocks = @(Get-RunnerBlockRanges (Get-RunnerAllow $lists $addresses)) }
catch { Fail $_.Exception.Message $kept }

# 3. Each runner's group, written again.
$bad = @()
foreach ($r in $runners) {
  try { Note (Set-RunnerFirewall $r.Account $r.Group $blocks) }
  catch { $bad += $r.Account; Note ('FAILED    ' + $r.Account + ': ' + $_.Exception.Message) }
}
if ($bad.Count) { Fail ('Set-RunnerFirewall failed for ' + ($bad -join ', ') + ' (runner-firewall.log says why).') ('Those runners'' rules may be part written; the others were renewed.') }
Note ('renewed ' + $runners.Count + ' runner(s)')
exit 0
'@

# The whole box script: its settings, Install-Runner.ps1's libraries, then
# $refresh above.
function New-RunnerFirewallScript([string]$metaUri, [string]$store, [string]$alerts, [string]$log, [string[]]$hosts) {
  $libs = Get-InstallRunnerLibs (Join-Path $Here '..\deploy\Install-Runner.ps1')
  if ($libs.listLib -match "(?m)^'@") { throw 'Install-Runner.ps1''s $listLib has a line that ends a here-string' }
  $head = "# Built by scripts\vps\Refresh-RunnerFirewall.ps1 (#4141) from scripts\deploy\Install-Runner.ps1. Do not edit on the box; run -Install again.`r`n" +
    '$rfMetaUri = ' + (Quote $metaUri) + "`r`n" + '$rfStore = ' + (Quote $store) + "`r`n" +
    '$rfAlerts = ' + (Quote $alerts) + "`r`n" + '$rfLog = ' + (Quote $log) + "`r`n" +
    '$rfAllowHost = @(' + ((@($hosts) | ForEach-Object { Quote $_ }) -join ', ') + ")`r`n" +
    "`$rfListLib = @'`r`n" + $libs.listLib + "`r`n'@`r`n"
  $head + $libs.rangeLib + "`r`n" + $libs.guardLib + "`r`n" + $refresh
}

# The feeds: what was given, or the gate verb's. Read only where a box script
# is built, so -Status and -Remove need nothing but the box.
function Get-Feeds {
  $h = @($AllowHost | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  if ($h.Count) { return $h }
  Get-GateAllowHost (Join-Path $Here 'gate\verbs.json')
}

if ($WriteTo) {
  $text = New-RunnerFirewallScript $MetaUri $Store $Alerts $Log @(Get-Feeds)
  [IO.File]::WriteAllText($WriteTo, $text, (New-Object Text.UTF8Encoding($false)))
  Write-Output ('wrote ' + $WriteTo)
  exit 0
}
if (-not ($Install -or $Remove -or $Status)) { $Status = $true }
if ($At -notmatch '^\d\d:\d\d$') { Die ('-At takes a time like 05:30, not ' + $At) }

. (Join-Path $Here 'Vps.ps1')
. (Join-Path $Here 'Send-Script.ps1')
. (Join-Path $Here 'Lock-Folder.ps1')
if (-not $User) { $User = Get-ThornswoodVpsUser }
if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')
function Remote($script) { return Invoke-ThornswoodRemote -Target "$User@$Vps" -SshArgs $ssh -Script $script }
function Show($said) {
  $failed = -not @($said).Count
  if ($failed) { Say '  FAILED    the box said nothing back' 'Red' }
  foreach ($l in $said) {
    $c = 'Gray'
    if ("$l" -match '^FAILED') { $c = 'Red'; $failed = $true }
    if ("$l" -match '^(wrote|made|renewed|task)') { $c = 'Green' }
    Say "  $l" $c
  }
  return $failed
}
$boxScript = "$Root\runner-firewall.ps1"
$boxLog = "$Root\runner-firewall.log"

Write-Host ''
Write-Host '  THORNSWOOD  -  the build runners'' outbound rules, renewed weekly' -ForegroundColor White

if ($Remove) {
  Head 'Taking the task off'
  $said = @(Remote @"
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
  'the task is gone; the runners keep the rules they have'
} else { 'there was no task called $Task' }
"@)
  $code = $LASTEXITCODE
  if ((Show $said) -or $code -ne 0) { Die "the task was not shown to be gone (the box ended $code)." }
  Done 0
}

if ($Install) {
  Head 'Building the box script from Install-Runner.ps1'
  try { $feeds = @(Get-Feeds); $text = New-RunnerFirewallScript $MetaUri $Store "$Root\alerts.jsonl" $boxLog $feeds }
  catch { Die ('it could not be built: ' + $_.Exception.Message + ' Nothing was sent.') }
  $errs = $null
  [void][Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errs)
  if ($errs -and $errs.Count) { Die ('the box script does not parse: ' + $errs[0].Message + '. Nothing was sent.') }
  Say ('  built, ' + $text.Length + ' characters; feeds ' + ($feeds -join ', ')) 'Green'
  Head 'Putting it on the box'
  $b64 = [Convert]::ToBase64String((New-Object Text.UTF8Encoding($false)).GetBytes($text))
  $run = "pwsh -NoProfile -ExecutionPolicy Bypass -File $boxScript"
  $said = @(Remote @"
`$ErrorActionPreference = 'Continue'
$(Get-ThornswoodLockedFolderScript $Root)
[IO.File]::WriteAllBytes('$boxScript', [Convert]::FromBase64String('$b64'))
'wrote     $boxScript  ' + (Get-Item '$boxScript').Length + ' bytes'
`$null = & schtasks /create /tn '$Task' /sc weekly /d $Day /st $At /ru SYSTEM /rl HIGHEST /f /tr '$run' 2>&1
if (`$LASTEXITCODE -eq 0) { 'made      the task, every $Day at $At' } else { 'FAILED    schtasks exited with ' + `$LASTEXITCODE }
if (Get-ScheduledTask -TaskName '$Task' -EA SilentlyContinue) { 'task      $Task is registered' } else { 'FAILED    there is no task called $Task after making it' }
# Once now, in this session, to its end: a box script that cannot work is
# seen here, not a week from now.
& pwsh -NoProfile -ExecutionPolicy Bypass -File '$boxScript' 2>&1 | ForEach-Object { '  ' + `$_ }
if (`$LASTEXITCODE -ne 0) { 'FAILED    the first run ended ' + `$LASTEXITCODE + '; the lines above say why' }
"@)
  $code = $LASTEXITCODE
  $failed = Show $said
  $all = (@($said) | ForEach-Object { "$_" }) -join "`n"
  if ($all -notmatch '(?m)^made\s') { $failed = $true; Say '  the box never said it made the task' 'Red' }
  if ($all -notmatch '(?m)^\s+renewed \d+ runner|no runner here has outbound rules') { $failed = $true; Say '  the first run never said it renewed the runners' 'Red' }
  if ($failed -or $code -ne 0) { Die "the weekly renewal did not take on the box (it ended $code). Read the lines above." }
  Done 0
}

Head 'The weekly renewal'
$said = @(Remote @"
`$ErrorActionPreference = 'Continue'
`$t = Get-ScheduledTask -TaskName '$Task' -EA SilentlyContinue
if (`$t) { `$i = Get-ScheduledTaskInfo -TaskName '$Task'; 'task      ' + `$t.State + ', last ran ' + `$i.LastRunTime + ', result ' + `$i.LastTaskResult + ', next ' + `$i.NextRunTime }
else { 'task      NOT installed. Run this with -Install' }
if (Test-Path '$boxLog') { Get-Content '$boxLog' -Tail 20 | ForEach-Object { '  ' + `$_ } } else { 'log       none yet' }
"@)
$null = Show $said
Done 0
