<#
  test-4141-runner-firewall-refresh.ps1

      pwsh -NoProfile -File tests\test-4141-runner-firewall-refresh.ps1

  Issue #4141. The build runners' outbound rules were renewed only when
  somebody ran Install-Runner.ps1 -NetworkOnly by hand, so a range GitHub or
  a package feed moved to stayed blocked until the next hand run.
  scripts\vps\Refresh-RunnerFirewall.ps1 puts a weekly task on the box that
  renews them with Install-Runner.ps1's own code. Held here, with the box
  script it writes (-WriteTo) run in this process against stand-ins for the
  firewall, the runner services and gpupdate, and GitHub's lists served from
  a fixture on loopback, so no real rule, service or GitHub is touched:
    1. the rules it writes for a runner are the ones the hand run's own
       script (Install-Runner.ps1 -NetworkOnly -DryRunTo) writes for the
       same lists, rule for rule; a second run writes the same again; a
       runner with no rules, or not a Thornswood runner, is left alone;
    2. a list fetch that fails (nothing answers), and a feed that does not
       resolve, each end 1, tell the watchdog's outbox once, and leave
       every rule as it was;
    3. the box script parses, is built from Install-Runner.ps1's libraries
       (no rule-writing code of its own), takes the gate verb's feeds, and
       -Install makes a weekly SYSTEM task.
  Without #4141 there is no Refresh-RunnerFirewall.ps1, and every check
  fails at its first line.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
. (Join-Path $PSScriptRoot 'Windows.ps1')
$ps = Get-BoxPowerShell
$refreshPs = Join-Path $Repo 'scripts\vps\Refresh-RunnerFirewall.ps1'
$installer = Join-Path $Repo 'scripts\deploy\Install-Runner.ps1'
if (-not (Test-Path -LiteralPath $refreshPs)) {
    Yes 'scripts\vps\Refresh-RunnerFirewall.ps1 is there' $false
    Write-Host ''; Write-Host "$script:pass passed, $script:fail failed"; exit 1
}

# ---- stand-ins -----------------------------------------------------------------
# The firewall: one table of rules by group, in the store asked for. Global,
# because $script: in these stand-ins would name the box script's own scope
# when it calls them.
$global:tw4141 = @{ rules = @{}; writes = 0; syncs = 0 }
function Get-NetFirewallRule { param([string]$PolicyStore, [string]$Group) @($global:tw4141.rules.Values | ForEach-Object { $_ } | Where-Object { $_.Store -eq $PolicyStore -and $_.Group -eq $Group }) }
function Remove-NetFirewallRule { param([string]$PolicyStore, [string]$Name) $global:tw4141.writes++; [void]$global:tw4141.rules.Remove($PolicyStore + '|' + $Name) }
function New-NetFirewallRule {
    param([string]$PolicyStore, [string]$DisplayName, [string]$Group, [string]$Direction, [string]$Action, [string]$Profile, [string]$LocalUser, [string[]]$RemoteAddress, [string]$Description)
    $global:tw4141.writes++
    $n = [Guid]::NewGuid().ToString('N')
    $global:tw4141.rules[$PolicyStore + '|' + $n] = [pscustomobject]@{ Name = $n; Store = $PolicyStore; DisplayName = $DisplayName; Group = $Group; Direction = $Direction; Action = $Action; Profile = $Profile; LocalUser = $LocalUser; Remote = (@($RemoteAddress) -join ','); Description = $Description }
}
# Sync-ThornswoodFirewall runs gpupdate.exe; a function of that name is found first.
function gpupdate.exe { $global:tw4141.syncs++; $global:LASTEXITCODE = 0 }
# Three runner services: one whose rules are on, one whose rules were taken
# off (-NetworkOnly -Remove), and one that is not a Thornswood runner.
function Get-CimInstance {
    param([string]$ClassName, [string]$Filter)
    @([pscustomobject]@{ Name = 'actions.runner.ThornswoodRP-Thornswood-Ops.thornswood-vps'; PathName = '"C:\Thornswood-Runner\bin\RunnerService.exe"'; StartName = '.\*S-1-5-7' },
      [pscustomobject]@{ Name = 'actions.runner.ThornswoodRP-Thornswood-Ops.thornswood-vps-2'; PathName = '"C:\Thornswood-Runner2\bin\RunnerService.exe"'; StartName = '.\*S-1-5-8' },
      [pscustomobject]@{ Name = 'actions.runner.other'; PathName = '"D:\elsewhere\bin\RunnerService.exe"'; StartName = '.\*S-1-5-9' })
}
function Rules([string]$group) { @(Get-NetFirewallRule 'localhost' $group | Sort-Object DisplayName | ForEach-Object { $_.DisplayName + ' ' + $_.Direction + ' ' + $_.Action + ' ' + $_.Profile + ' ' + $_.LocalUser + ' ' + $_.Remote }) -join "`n" }
$group = 'Thornswood PR runner *S-1-5-7'

# GitHub's lists: the stand-ins Install-Runner.ps1's dry run uses, served as
# api.github.com/meta would serve them.
$meta = @{ web = @('140.82.112.0/20', '2a0a:a440::/29'); api = @('192.30.252.0/22'); git = @('140.82.112.0/20'); actions = @('4.148.0.0/16'); hooks = @('192.30.252.0/22') } | ConvertTo-Json -Compress
# Served from a port the system picks and this harness keeps until it ends,
# so nothing else can take it between the pick and the use (#1703, #9106).
# Every request gets the lists, as api.github.com/meta answers any GET.
$listen = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listen.Start()
$port = $listen.LocalEndpoint.Port
$server = Start-ThreadJob -ArgumentList $listen, $meta -ScriptBlock {
    param($l, $body)
    $b = [Text.Encoding]::UTF8.GetBytes($body)
    while ($true) {
        try { $c = $l.AcceptTcpClient() } catch { return }
        try {
            $s = $c.GetStream()
            $r = [IO.StreamReader]::new($s, [Text.Encoding]::ASCII, $false, 1024, $true)
            while ($r.ReadLine()) { }
            $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: $($b.Length)`r`nConnection: close`r`n`r`n")
            $s.Write($head, 0, $head.Length)
            $s.Write($b, 0, $b.Length)
            $s.Flush()
        } catch { } finally { $c.Close() }
    }
}
$goodUri = "http://127.0.0.1:$port/meta"
# Port 0: nothing can listen there, so the fetch fails every time.
$deadUri = 'http://127.0.0.1:0/meta'

$work = Join-Path ([IO.Path]::GetTempPath()) ('tw-4141-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
[void][IO.Directory]::CreateDirectory($work)
$alerts = Join-Path $work 'alerts.jsonl'
$log = Join-Path $work 'runner-firewall.log'
function Write-Box([string]$uri, [string[]]$hosts) {
    $f = Join-Path $work ('box-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
    $said = @(& $ps -NoProfile -NonInteractive -File $refreshPs -WriteTo $f -MetaUri $uri -Store localhost -Alerts $alerts -Log $log -AllowHost ($hosts -join ',') 2>&1 | ForEach-Object { "$_" })
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $f)) { throw ('-WriteTo ended ' + $LASTEXITCODE + ': ' + ($said -join ' ')) }
    $f
}
function Run-Box([string]$f) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $said = @(& $f 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
    [pscustomobject]@{ Code = $code; Out = ($said -join "`n") }
}
function Outbox { if (Test-Path -LiteralPath $alerts) { @(Get-Content -LiteralPath $alerts | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json }) } else { @() } }

try {
    # ---- 1. the same rules as the hand run --------------------------------------
    # The hand run's own script for this account, as Install-Runner.ps1 writes
    # it, run here against the same stand-ins.
    $dry = Join-Path $work 'hand.txt'
    $handSaid = @(& $ps -NoProfile -NonInteractive -File $installer -NetworkOnly -Account '*S-1-5-7' -VpsHost box.invalid -VpsUser nobody -DryRunTo $dry -NoPause 2>&1 | ForEach-Object { "$_" })
    $handCode = $LASTEXITCODE
    Yes "Install-Runner.ps1 -NetworkOnly -DryRunTo writes the hand run's script (exit $handCode)" ($handCode -eq 0 -and (Test-Path -LiteralPath $dry))
    if ($handCode -ne 0) { $handSaid | Select-Object -Last 10 | Write-Host }
    $hand = ''
    if (Test-Path -LiteralPath $dry) {
        & ([scriptblock]::Create([IO.File]::ReadAllText($dry))) | Out-Null
        $hand = Rules $group
    }
    Yes '  and that script writes block rules for the account' ($hand -match 'Outbound Block Any D:\(A;;CC;;;S-1-5-7\)')
    $global:tw4141.rules = @{}

    # The runner whose rules are on starts with an old list, as a week ago.
    New-NetFirewallRule -PolicyStore localhost -DisplayName ($group + ' 1') -Group $group -Direction Outbound -Action Block -Profile Any -LocalUser 'D:(A;;CC;;;S-1-5-7)' -RemoteAddress @('0.0.0.0-140.82.111.255') -Description 'old'
    $global:tw4141.writes = 0; $global:tw4141.syncs = 0
    # localhost as the one feed: it resolves without a name server, and adds
    # nothing loopback does not already let through, so the lists alone decide.
    $box = Write-Box $goodUri @('localhost')
    $r = Run-Box $box
    $first = Rules $group
    Yes "the weekly run renews a runner's rules and ends 0 (exit $($r.Code))" ($r.Code -eq 0 -and $r.Out -match 'renewed 1 runner')
    Yes '  rule for rule the ones the hand run writes for the same lists' ($first -ne '' -and $first -eq $hand)
    if ($first -ne $hand) { Write-Host "      hand:`n$hand`n      weekly:`n$first"; $r.Out | Write-Host }
    Yes '  and the firewall is told to take them (gpupdate, BoxFirewall.ps1)' ($global:tw4141.syncs -eq 1)
    Yes '  a runner whose rules were taken off is left alone' ((Rules 'Thornswood PR runner *S-1-5-8') -eq '' -and $r.Out -match [regex]::Escape('*S-1-5-8 has no outbound rules, so it is left alone'))
    Yes '  and so is a service that is not a Thornswood runner' ((Rules 'Thornswood PR runner *S-1-5-9') -eq '' -and $r.Out -match 'actions\.runner\.other runs from .* not a Thornswood-Runner folder')
    Yes '  nothing is told to staff' (@(Outbox).Count -eq 0)
    $r = Run-Box $box
    Yes "a second run writes the same rules again (exit $($r.Code))" ($r.Code -eq 0 -and (Rules $group) -eq $first)
    Yes '  and every line goes into its log' ((Test-Path -LiteralPath $log) -and @(Get-Content -LiteralPath $log | Where-Object { $_ -match 'renewed 1 runner' }).Count -eq 2)

    # ---- 2. a failed fetch keeps the old rules and tells the watchdog ---------
    $before = Rules $group
    $global:tw4141.writes = 0
    $r = Run-Box (Write-Box $deadUri @('localhost'))
    $o = @(Outbox)
    Yes "a list fetch that fails ends 1 (exit $($r.Code))" ($r.Code -eq 1 -and $r.Out -match 'FAILED\s+reading the published lists on this box')
    Yes '  and leaves every rule as it was, touching none' ((Rules $group) -eq $before -and $global:tw4141.writes -eq 0)
    Yes '  and tells the watchdog''s outbox once, as Watch-Services.ps1 delivers it' (
        $o.Count -eq 1 -and $o[0].service -eq 'runner firewall' -and $o[0].kind -eq 'failed' -and [string]$o[0].id -match '^\d{14}-runnerfirewall-failed$' -and
        [int64]$o[0].at -gt 0 -and [string]$o[0].text -match 'Every runner keeps the rules it had')
    if ($o.Count -ne 1) { $r.Out | Write-Host }
    $r = Run-Box (Write-Box $goodUri @('no-such-host.invalid'))
    $o = @(Outbox)
    Yes "a feed that does not resolve ends 1 the same way (exit $($r.Code))" ($r.Code -eq 1 -and (Rules $group) -eq $before -and $global:tw4141.writes -eq 0 -and
        $o.Count -eq 2 -and [string]$o[1].text -match 'no-such-host\.invalid')
    $r = Run-Box $box
    Yes "the feed it names is let through as it resolves now (exit $($r.Code))" ($r.Code -eq 0 -and $r.Out -match '-AllowHost localhost: ' -and @(Outbox).Count -eq 2)

    # ---- 3. built from Install-Runner.ps1, weekly, from the gate's feeds -----------
    $text = [IO.File]::ReadAllText($box)
    $err = $null
    [void][Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$err)
    Yes 'the box script parses' (-not $err -or $err.Count -eq 0)
    $src = [IO.File]::ReadAllText($refreshPs)
    Yes '  and Refresh-RunnerFirewall.ps1 makes no rule of its own: it runs Install-Runner.ps1''s Set-RunnerFirewall' (
        $src -notmatch 'New-NetFirewallRule|Remove-NetFirewallRule' -and $text -match 'function Set-RunnerFirewall' -and $src -match 'Set-RunnerFirewall \$r\.Account \$r\.Group \$blocks')
    $irSrc = [IO.File]::ReadAllText($installer)
    Yes '  and Install-Runner.ps1''s hand run takes the same functions from its $rangeLib' (
        $irSrc -match 'Read-RunnerLists \$said \$where' -and $irSrc -match 'Get-RunnerBlockRanges \(Get-RunnerAllow \$lists \$addresses\)' -and $irSrc -match '@\(Resolve-RunnerHost \$h\)')
    $gateHosts = $null
    $f = Join-Path $work 'gate.ps1'
    $null = & $ps -NoProfile -NonInteractive -File $refreshPs -WriteTo $f 2>&1
    if (Test-Path -LiteralPath $f) { $gateHosts = [regex]::Match([IO.File]::ReadAllText($f), '(?m)^\$rfAllowHost = (.*)$').Groups[1].Value.Trim() }
    $fixed = @((Get-Content -LiteralPath (Join-Path $Repo 'scripts\vps\gate\verbs.json') -Raw | ConvertFrom-Json).verbs.'Install-Runner'.fixed)
    $want = '@(' + ((([string]$fixed[[Array]::IndexOf([object[]]$fixed, '-AllowHost') + 1]) -split ',' | ForEach-Object { "'" + $_ + "'" }) -join ', ') + ')'
    Yes "  with no -AllowHost it takes the gate verb's feeds ($want)" ($gateHosts -eq $want)
    Yes '-Install makes a weekly task as SYSTEM that runs the box script, and runs it once to its end' (
        $src -match '/sc weekly /d \$Day /st \$At /ru SYSTEM /rl HIGHEST' -and $src -match '-File \$boxScript"' -and $src.Contains("& pwsh -NoProfile -ExecutionPolicy Bypass -File '`$boxScript'"))
} finally {
    $listen.Stop()
    Remove-Job -Job $server -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- the gate verb (#8200) -------------------------------------------------------
# Without a verb the task goes on only by a hand ssh session, which nobody runs
# from the cloud. The verb runs this script with -Install or -Status and
# nothing else: no -Remove, -WriteTo, -AllowHost or -Vps from the caller, so
# the feeds stay the Install-Runner verb's and the task's day and time its own.
$verb = (Get-Content -LiteralPath (Join-Path $Repo 'scripts\vps\gate\verbs.json') -Raw | ConvertFrom-Json).verbs.'Refresh-RunnerFirewall'
Yes 'the deploy gate has a Refresh-RunnerFirewall verb that runs this script' ($null -ne $verb -and $verb.script -eq 'scripts/vps/Refresh-RunnerFirewall.ps1')
$names = @(if ($verb) { $verb.params.PSObject.Properties | ForEach-Object { $_.Name } })
Yes '  it takes -Install and -Status, each a switch, and no other parameter' (
    $names.Count -eq 2 -and $verb.params.Install -eq 'switch' -and $verb.params.Status -eq 'switch')
Yes '  it always passes -NoPause, so a gate run never waits for a key' ($null -ne $verb -and @($verb.fixed) -join ' ' -eq '-NoPause')
Yes '  and it is not a read-only or live-build verb: -Install changes the box' ($null -ne $verb -and -not $verb.onlyReads -and -not $verb.build)

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
