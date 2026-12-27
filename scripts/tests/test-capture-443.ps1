<#
  test-capture-443.ps1

      pwsh -NoProfile -File .\scripts\tests\test-capture-443.ps1

  Issues #2970 and #2946. scripts\vps\vps-capture-443.ps1 is the #2946
  packet capture as a reviewed file, sent to the box by Remote.ps1 -File, in
  place of lines typed into a shell there. This proves, without the box:

    1. it parses under pwsh, which is what runs it on the box;
    2. it does nothing unless told exactly one of -Start, -Status, -Stop,
       and takes no capture longer than 30 minutes;
    3. it keeps only TCP SYN and RST on port 443, 128 bytes a packet, in a
       circular file of at most 64 MB, at the card, in a folder of its own
       inside the watchdog's and never in the box's temp folder (#3017);
    4. it never holds the ssh session for the capture: no sleep, and the end
       is a one-shot task that stops pktmon, removes the filters, writes the
       text form and deletes itself;
    5. it refuses to start over its own running capture or over filters it
       did not add, since the end removes every filter;
    6. it checks every pktmon step it reports (#4219): -Start reads its two
       filters back and captures nothing when a step fails, with that step's
       own exit code, and -Stop ends 1 when a step failed or pktmon still runs,
       still has filters or wrote no new text form.

  The runs in 2 stop before anything reaches pktmon. The runs in 6 use a copy
  of the script with stand-ins for pktmon, cmd.exe, schtasks and the
  scheduled task cmdlets, and folders in a scratch folder, so nothing real
  is touched on any machine.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent (Split-Path -Parent $Here)
$script = Join-Path (Join-Path (Join-Path $repo 'scripts') 'vps') 'vps-capture-443.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$t = [IO.File]::ReadAllText($script)

# ---- 1. it parses ------------------------------------------------------------
$errs = $null
[void][System.Management.Automation.Language.Parser]::ParseInput($t, [ref]$null, [ref]$errs)
Yes 'it parses under pwsh' (-not ($errs -and $errs.Count))

# ---- 2. one thing at a time, and a limit -----------------------------------------
function Run([string[]]$a) {
    $said = @(& pwsh -NoProfile -NonInteractive -File $script @a 2>&1 | ForEach-Object { "$_" }) -join "`n"
    return @{ Code = $LASTEXITCODE; Said = $said }
}
$r = Run @()
Yes "told nothing, it refuses and changes nothing (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^REFUSED say one of -Start, -Status or -Stop')
$r = Run @('-Start', '-Stop')
Yes "told two things, it refuses (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^REFUSED say one of')
$r = Run @('-Start', '-Minutes', '31')
Yes "a capture over 30 minutes is not taken (exit $($r.Code))" ($r.Code -ne 0 -and $r.Said -notmatch 'STARTED')
Yes '  and the limit is the parameter''s own range' ($t -match '\[ValidateRange\(1, 30\)\]\[int\]\$Minutes = 15')

# ---- 3. what it keeps ----------------------------------------------------------------
Yes 'it filters TCP SYN on 443' ($t -match "Invoke-Pktmon filter add \`$Filters\[0\] -t TCP SYN -p 443")
Yes '  and TCP RST on 443, and nothing else' ($t -match "Invoke-Pktmon filter add \`$Filters\[1\] -t TCP RST -p 443" -and ([regex]::Matches($t, 'Invoke-Pktmon filter add')).Count -eq 2)
Yes '  at the network card, 128 bytes a packet, circular, at most 64 MB' ($t -match 'Invoke-Pktmon start --capture --comp nics --pkt-size 128 --file-name \$Etl --file-size 64 --log-mode circular')
Yes '  into C:\Thornswood-Watch\capture-443\capture.etl, and its text form beside it' ($t -match "\`$Etl = 'C:\\Thornswood-Watch\\capture-443\\capture\.etl'" -and $t -match "\`$Txt = 'C:\\Thornswood-Watch\\capture-443\\capture\.txt'")
Yes '  never in the box''s temp folder, which is one run''s scratch (#3017)' ($t -notmatch "(?im)^[^#]*'C:\\Windows\\Temp")
Yes '  it refuses on a box without the watchdog''s folder, before pktmon is touched' ($t -match "(?s)if \(-not \(Test-Path -LiteralPath \`$Watch -PathType Container\)\) \{ 'REFUSED the watchdog''s folder.*?\nInvoke-Pktmon filter remove")
Yes '  and makes only its own folder, inside the watchdog''s, whose rules it takes' ($t -match "\`$Dir = 'C:\\Thornswood-Watch\\capture-443'" -and $t -match "if \(-not \(Test-Path -LiteralPath \`$Dir\)\) \{ \`$null = New-Item -ItemType Directory -Path \`$Dir \}" -and ([regex]::Matches($t, 'New-Item')).Count -eq 1)

# ---- 4. it never waits ------------------------------------------------------------------
Yes 'it never sleeps through the capture over ssh' ($t -notmatch '(?m)^[^#]*\bStart-Sleep\b')
Yes '  the end is a one-shot task at the end time, run as SYSTEM' ($t -match 'New-ScheduledTaskTrigger -Once -At \$at' -and $t -match "New-ScheduledTaskPrincipal -UserId 'SYSTEM'")
Yes '  which stops pktmon, removes the filters and writes the text form' ($t -match "\`$End = 'pktmon stop & pktmon filter remove & pktmon etl2txt")
Yes '  and deletes itself' ($t -match "' & schtasks /delete /tn `"' \+ \`$Task \+ '`" /f'")
Yes '  -Stop ends it at once and takes the task away' ($t -match '(?s)if \(\$Stop\) \{.*?Unregister-ScheduledTask -TaskName \$Task.*?Invoke-Pktmon stop')

# ---- 5. what it will not start over ------------------------------------------------------
Yes 'it refuses to start over its own running capture' ($t -match "(?m)^if \(Get-Ours\) \{ 'REFUSED a capture is already running")
Yes '  and over pktmon filters it did not add' ($t -match "'REFUSED pktmon has filters this script did not add")

# ---- 6. it checks what it reports (#4219) ------------------------------------------------
# A copy of the script whose pktmon, cmd.exe, schtasks and task cmdlets are
# stand-ins defined in the copy itself, which win over the real commands.
# pktmon keeps its filters and whether it runs for the one run, starting from
# TW_FILTERS and TW_RUNNING. TW_FAIL names the one step that fails, with its
# exit code ('filter add tw443rst=87'); TW_LOSE names a filter that pktmon
# says it added and does not hold; TW_TASK_FAIL makes Register or Unregister
# throw. Each call is written to the log.
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-4219-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path (Join-Path $scratch 'watch')
$stand = @'
function Log([string]$line) { Add-Content -LiteralPath $env:TW_LOG -Value $line }
$script:pk = @{ Filters = [Collections.ArrayList]@(@($env:TW_FILTERS -split ',') | Where-Object { $_ }); Running = ($env:TW_RUNNING -eq '1') }
function pktmon {
    $line = ($args | ForEach-Object { "$_" }) -join ' '
    Log ('pktmon ' + $line)
    $global:LASTEXITCODE = 0
    if ($env:TW_FAIL) {
        $f, $c = $env:TW_FAIL -split '='
        if ($line.StartsWith($f)) { $global:LASTEXITCODE = [int]$c; return 'Error: stand-in failure.' }
    }
    switch -regex ($line) {
        '^filter remove' { $script:pk.Filters.Clear(); return 'Removed all filters.' }
        '^filter add (\S+) -t TCP (\S+) -p (\d+)' { if ($Matches[1] -ne $env:TW_LOSE) { [void]$script:pk.Filters.Add($Matches[1] + ' ' + $Matches[2] + ' ' + $Matches[3]) }; return 'Filter added.' }
        '^filter list' {
            'Packet Filters:'
            if (-not $script:pk.Filters.Count) { return '    None' }
            '     # Name     Protocol  Port '
            $i = 0
            foreach ($r in $script:pk.Filters) { $n, $fl, $p = $r -split ' '; $i++; '     {0} {1} TCP ({2})  {3} ' -f $i, $n, $fl, $p }
            return
        }
        '^start' { if ($script:pk.Running) { $global:LASTEXITCODE = 5023; return 'Packet Monitor is already started.' }; $script:pk.Running = $true; return 'Logger name: PktMon' }
        '^stop' { if (-not $script:pk.Running) { return 'Packet Monitor is not running.' }; $script:pk.Running = $false; return 'Flushing logs...' }
        '^status' { if ($script:pk.Running) { return 'Logger name: PktMon' }; return 'Packet Monitor is not running.' }
        '^etl2txt (.+) --out (.+)$' { Set-Content -LiteralPath $Matches[2] -Value 'text form'; return 'Events formatted: 1' }
    }
}
function cmd.exe { Log ('cmd.exe ' + ($args -join ' ')); $global:LASTEXITCODE = 0 }
function schtasks { Log ('schtasks ' + ($args -join ' ')); $global:LASTEXITCODE = 0 }
function Get-ScheduledTask { if (Test-Path -LiteralPath $env:TW_TASK) { [pscustomobject]@{ Triggers = @([pscustomobject]@{ StartBoundary = (Get-Date).AddMinutes(5).ToString('o') }) } } }
function Register-ScheduledTask { Log 'Register-ScheduledTask'; if ($env:TW_TASK_FAIL) { throw 'Access is denied.' }; Set-Content -LiteralPath $env:TW_TASK -Value 'task' }
function Unregister-ScheduledTask { Log 'Unregister-ScheduledTask'; if ($env:TW_TASK_FAIL) { throw 'Access is denied.' }; Remove-Item -LiteralPath $env:TW_TASK }
function New-ScheduledTaskAction { 'action' }
function New-ScheduledTaskTrigger { 'trigger' }
function New-ScheduledTaskPrincipal { 'principal' }
'@
$copy = $t
foreach ($pair in @(@('$Watch', 'watch'), @('$Dir', 'watch\capture-443'), @('$Etl', 'watch\capture-443\capture.etl'), @('$Txt', 'watch\capture-443\capture.txt'))) {
    $at = $copy.IndexOf("`n" + $pair[0] + " = '")
    $end = $copy.IndexOf("`n", $at + 1)
    $copy = $copy.Substring(0, $at + 1) + $pair[0] + " = '" + (Join-Path $scratch ($pair[1] -replace '\\', [IO.Path]::DirectorySeparatorChar)) + "'" + $copy.Substring($end)
}
$at = $copy.IndexOf("`n`$ErrorActionPreference = 'Stop'")
Yes 'the copy of the script takes its stand-ins' ($at -gt 0 -and $copy.Contains((Join-Path $scratch 'watch')) -and $copy -notmatch "'C:\\Thornswood-Watch")
$copy = $copy.Substring(0, $at + 1) + $stand + "`n" + $copy.Substring($at + 1)
$copyFile = Join-Path $scratch 'vps-capture-443.ps1'
[IO.File]::WriteAllText($copyFile, $copy)
$log = Join-Path $scratch 'calls.log'
$taskFile = Join-Path $scratch 'task'
$txtFile = Join-Path (Join-Path (Join-Path $scratch 'watch') 'capture-443') 'capture.txt'

function Act([string[]]$a, [hashtable]$set) {
    Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
    $names = 'TW_FILTERS', 'TW_RUNNING', 'TW_FAIL', 'TW_LOSE', 'TW_TASK_FAIL'
    foreach ($n in $names) { Set-Item -Path "env:$n" -Value $(if ($set.ContainsKey($n)) { $set[$n] } else { '' }) }
    $env:TW_LOG = $log; $env:TW_TASK = $taskFile
    try {
        $said = @(& pwsh -NoProfile -NonInteractive -File $copyFile @a 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $code = $LASTEXITCODE
    } finally { foreach ($n in $names + 'TW_LOG', 'TW_TASK') { Remove-Item -Path "env:$n" -ErrorAction SilentlyContinue } }
    $calls = if (Test-Path -LiteralPath $log) { @(Get-Content -LiteralPath $log) } else { @() }
    return @{ Code = $code; Said = $said; Calls = $calls; Task = (Test-Path -LiteralPath $taskFile) }
}
function NoTask { Remove-Item -LiteralPath $taskFile -ErrorAction SilentlyContinue }
function OneTask { Set-Content -LiteralPath $taskFile -Value 'task' }
function After($calls, [string]$a, [string]$b) { $i = [array]::IndexOf($calls, $a); $i -ge 0 -and [array]::IndexOf($calls, $b, $i + 1) -gt $i }

try {
    NoTask
    $r = Act @('-Start') @{}
    $startLine = 'pktmon start --capture --comp nics --pkt-size 128 --file-name ' + (Join-Path (Join-Path (Join-Path $scratch 'watch') 'capture-443') 'capture.etl') + ' --file-size 64 --log-mode circular'
    Yes "S1: a clean start adds the two filters, reads them back, starts and makes the stop task (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match 'STARTED 15 min' -and $r.Task -and (After $r.Calls 'pktmon filter add tw443rst -t TCP RST -p 443' 'pktmon filter list') -and (After $r.Calls 'pktmon filter list' $startLine))
    Yes '  and nothing reaches cmd.exe or schtasks' (-not ($r.Calls -match '^(cmd\.exe|schtasks) '))

    NoTask
    $r = Act @('-Start') @{ TW_FAIL = 'filter add tw443rst=87' }
    Yes "S2: a filter add that fails stops the start with its own exit code (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^FAILED pktmon filter add tw443rst \(exit 87\)' -and $r.Said -notmatch 'STARTED')
    Yes '  captures nothing, makes no task and takes the filter it added away again' (-not ($r.Calls -match '^pktmon start') -and -not $r.Task -and (After $r.Calls 'pktmon filter add tw443rst -t TCP RST -p 443' 'pktmon filter remove') -and $r.Said -match 'the filters were removed again')

    NoTask
    $r = Act @('-Start') @{ TW_LOSE = 'tw443syn' }
    Yes "S3: a filter pktmon says it added and does not hold stops the start (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^FAILED pktmon filter list \(exit 0\) shows tw443rst RST 443, not tw443syn SYN 443, tw443rst RST 443')
    Yes '  so pktmon never captures with a filter missing' (-not ($r.Calls -match '^pktmon start') -and -not $r.Task -and (After $r.Calls 'pktmon filter list' 'pktmon filter remove'))

    NoTask
    $r = Act @('-Start') @{ TW_FAIL = 'start=3' }
    Yes "S4: a failed pktmon start shows the start's exit code, not the remove's after it (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^FAILED pktmon start \(exit 3\)' -and -not $r.Task -and (After $r.Calls 'pktmon filter list' 'pktmon filter remove'))

    NoTask
    $r = Act @('-Start') @{ TW_FAIL = 'filter remove=5' }
    Yes "S5: a first filter remove that fails adds nothing (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^FAILED pktmon filter remove \(exit 5\)' -and -not ($r.Calls -match '^pktmon (filter add|start)'))

    NoTask
    $r = Act @('-Start') @{ TW_TASK_FAIL = '1' }
    Yes "S6: when the stop task cannot be made, pktmon is stopped and its filters removed (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^FAILED the stop task was not made \(Access is denied\.\), so pktmon was stopped; the filters were removed again' -and (After $r.Calls 'Register-ScheduledTask' 'pktmon stop') -and (After $r.Calls 'pktmon stop' 'pktmon filter remove'))

    NoTask
    $r = Act @('-Start') @{ TW_FILTERS = 'other SYN 80' }
    Yes "S7: filters it did not add are left alone (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^REFUSED pktmon has filters this script did not add \(other\)' -and -not ($r.Calls -match '^pktmon filter (remove|add)'))

    OneTask
    Remove-Item -LiteralPath $txtFile -ErrorAction SilentlyContinue
    $r = Act @('-Stop') @{ TW_FILTERS = 'tw443syn SYN 443,tw443rst RST 443'; TW_RUNNING = '1' }
    Yes "T1: a clean stop stops pktmon, removes the filters, writes the text form and removes the task (exit $($r.Code))" ($r.Code -eq 0 -and $r.Said -match '(?m)^STOPPED$' -and -not $r.Task -and (Test-Path -LiteralPath $txtFile) -and (After $r.Calls 'pktmon stop' 'pktmon filter remove') -and ($r.Calls -match '^pktmon etl2txt '))
    Yes '  then reads back that pktmon stopped and holds no filters, and runs nothing through cmd.exe' (($r.Calls -match '^pktmon status').Count -eq 1 -and (After $r.Calls 'pktmon status' 'pktmon filter list') -and -not ($r.Calls -match '^cmd\.exe '))

    OneTask
    $r = Act @('-Stop') @{ TW_FILTERS = 'tw443syn SYN 443,tw443rst RST 443'; TW_RUNNING = '1'; TW_FAIL = 'stop=2' }
    Yes "T2: a pktmon stop that fails is not STOPPED (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'NOT STOPPED CLEANLY: pktmon stop exited 2; pktmon status does not say it stopped' -and $r.Said -notmatch '(?m)^STOPPED$')
    Yes '  and the other steps still ran' ((After $r.Calls 'pktmon stop' 'pktmon filter remove') -and ($r.Calls -match '^pktmon etl2txt '))

    OneTask
    $r = Act @('-Stop') @{ TW_FILTERS = 'tw443syn SYN 443,tw443rst RST 443'; TW_RUNNING = '1'; TW_FAIL = 'filter remove=1' }
    Yes "T3: filters left behind are named (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'pktmon filter remove exited 1' -and $r.Said -match 'pktmon still has filters: tw443syn SYN 443, tw443rst RST 443')

    OneTask
    Remove-Item -LiteralPath $txtFile -ErrorAction SilentlyContinue
    $r = Act @('-Stop') @{ TW_FILTERS = 'tw443syn SYN 443,tw443rst RST 443'; TW_RUNNING = '1'; TW_FAIL = 'etl2txt=1' }
    Yes "T4: no text form written is not STOPPED (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'pktmon etl2txt exited 1' -and $r.Said -match 'no new text form at ')

    OneTask
    $r = Act @('-Stop') @{ TW_FILTERS = 'tw443syn SYN 443,tw443rst RST 443'; TW_RUNNING = '1'; TW_TASK_FAIL = '1' }
    Yes "T5: a stop task that cannot be removed is named, and the capture still stops (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match 'NOT STOPPED CLEANLY: the stop task was not removed \(Access is denied\.\)' -and (After $r.Calls 'Unregister-ScheduledTask' 'pktmon stop'))

    NoTask
    $r = Act @('-Stop') @{}
    Yes "T6: with no capture of its own it changes nothing (exit $($r.Code))" ($r.Code -eq 1 -and $r.Said -match '^REFUSED no capture' -and -not $r.Calls.Count)
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
