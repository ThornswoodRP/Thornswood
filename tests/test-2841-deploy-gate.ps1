<#
  test-2841-deploy-gate.ps1

      pwsh -NoProfile -File .\tests\test-2841-deploy-gate.ps1

  The deploy gate (#2841): the restricted, non-admin account whose key runs
  one dispatcher with only the named Deploy, Install and Get-Logs verbs, held
  only in the "desk" GitHub environment. This holds:
    1. Every file of it parses, and the files the box runs are plain ASCII
       (Windows PowerShell 5.1, which ran them until #5356, read a file with
       no byte order mark as the system code page).
    2. The rules (scripts\vps\gate\GateRules.ps1): lines the gate takes give
       exactly the words the broker starts the script with, and every line
       that names another verb, a parameter outside the verb's list, a value
       outside its rule or a character a shell or PowerShell would read is
       refused whole, in a PowerShell 7 of their own too, as the broker runs
       them (#5356).
    3. verbs.json against the scripts: each verb's script is there, takes
       every parameter the gate lets through and every fixed word, and no
       verb lets a caller name a host, a user, a folder, a file or a task.
    4. Gate.ps1 holds no rule and runs nothing: it reads
       SSH_ORIGINAL_COMMAND, hands it over the pipe and prints the answer.
    5. GateBroker.ps1: the pipe takes only SYSTEM and the deploy account, and
       no other machine; every line goes through Test-ThornswoodGateRequest
       before anything runs; what runs is main's tip and nothing a caller
       names; the program is started with no shell.
    6. Install-Gate.ps1: the account goes in no group, its .ssh only SYSTEM
       and Administrators may change, it may read Gate.ps1 alone, and the
       files go up from HEAD.
    7. Grant-BoxAccess.ps1 -Deploy: the line it writes, and its reader.
    8. box-run.yml is not in this repository but in the private ops
       repository, with the VPS runners (#4013), and Box-Run.ps1 starts it
       there; the ops repository's tests\test-box-workflows.ps1 holds its
       shape.
    9. The seal (scripts\ops\Sealed.ps1) opens with its own key only, and a changed byte
       is refused; it comes back through the run's log as TWSEAL-LOG lines,
       held to their count and sha256 (a stand-in gh serves the log); the
       box half uses the signed ssh.exe by full path.
   11. The two lanes (#6231): a ping and a verb verbs.json marks onlyReads
       go to the broker's read lane, which runs beside the lane that runs
       one verb at a time; nothing that changes the box is marked so; and
       Gate.ps1, against stand-in pipes where they are files (not Windows,
       where a real broker may hold the names), takes a line to the second
       pipe only when the read lane hands it on, never prints @CHANGE, and
       says the broker takes no callers when that pipe takes none in 20
       seconds (it takes every caller in turn since #6242).
  Nothing connects anywhere and nothing outside the temp folder is touched.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Text([string]$rel) { return [IO.File]::ReadAllText((Join-Path $Repo $rel)) }
# The named functions of a script, defined here without running the script.
function Import-Functions([string]$rel, [string[]]$names) {
    $err = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $Repo $rel), [ref]$null, [ref]$err)
    $out = @()
    foreach ($n in $names) {
        $f = $ast.Find({ param($a) $a -is [Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $n }, $true)
        if ($f) { $out += $f.Extent.Text }
    }
    return ($out -join "`n")
}

$gateFiles = @('scripts/vps/gate/Gate.ps1', 'scripts/vps/gate/GateBroker.ps1', 'scripts/vps/gate/GateRules.ps1')
$all = $gateFiles + @('scripts/vps/gate/Update-Gate.ps1', 'scripts/deploy/Install-Gate.ps1', 'scripts/vps/Box-Run.ps1', 'scripts/vps/Grant-BoxAccess.ps1')

# ---- 1. parses, and plain ASCII where 5.1 reads it ---------------------------
foreach ($f in $all) {
    $err = $null
    [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $Repo $f), [ref]$null, [ref]$err)
    Yes "$f parses" (-not $err -or $err.Count -eq 0)
}
foreach ($f in $gateFiles + @('scripts/vps/gate/verbs.json', 'scripts/deploy/Install-Gate.ps1')) {
    $bytes = [IO.File]::ReadAllBytes((Join-Path $Repo $f))
    Yes "$f is plain ASCII" (-not @($bytes | Where-Object { $_ -gt 126 -or ($_ -lt 32 -and $_ -ne 9 -and $_ -ne 10 -and $_ -ne 13) }).Count)
}
$verbsRaw = Text 'scripts/vps/gate/verbs.json'
$verbs = $verbsRaw | ConvertFrom-Json
Yes 'verbs.json is JSON with verbs' ($null -ne $verbs.verbs)

# ---- 2. the rules ------------------------------------------------------------
. (Join-Path $Repo 'scripts/vps/gate/GateRules.ps1')
function Words([string]$line) { $r = Test-ThornswoodGateRequest -Line $line -Verbs $verbs; if ($r.Ok) { return ($r.Args -join '|') } else { return 'REFUSED' } }
Yes 'ping is taken, with nothing after it' ((Test-ThornswoodGateRequest -Line 'ping' -Verbs $verbs).Verb -eq 'ping' -and (Words 'ping now') -eq 'REFUSED')
Yes 'a switch and a quoted text value become their words, in order' ((Words 'Deploy-DevGamemode -Restart -Why "a gamemode update"') -eq '-Restart|-Why|a gamemode update')
Yes 'a verb''s fixed words come first' ((Words 'Install-Bot -PutBack') -eq '-CodeOnly|-NoPause|-PutBack')
Yes 'Get-Logs takes -Dev and -Lines, and names its out parameter' ((Words 'Get-Logs -Dev -Lines 2000') -eq '-NoPause|-Dev|-Lines|2000' -and (Test-ThornswoodGateRequest -Line 'Get-Logs' -Verbs $verbs).Out -eq '-Out')
Yes 'an enum value outside its list is refused' ((Words 'Deploy-DevGamemode -Npcs maybe') -eq 'REFUSED')
# The weekly review's launcher start read (#3534): a number of days and
# nothing else, never the folder it reads.
Yes 'Read-LauncherStarts takes -Days, a number, and nothing else' ((Words 'Read-LauncherStarts -Days 7') -eq '-Days|7' -and (Words 'Read-LauncherStarts') -eq '' -and
    (Words 'Read-LauncherStarts -Days week') -eq 'REFUSED' -and (Words 'Read-LauncherStarts -Folder x') -eq 'REFUSED')
# The read-only listers of Skyrim's own data (#5736): a lister by its short
# name and a server, never a path or a script of the caller's.
Yes 'List-GameData takes a named lister and a server, and nothing else' ((Words 'List-GameData -Lister KillMoveIdles') -eq '-Lister|KillMoveIdles' -and
    (Words 'List-GameData -Lister ToolRecords -Server dev') -eq '-Lister|ToolRecords|-Server|dev' -and
    (Words 'List-GameData -Lister scripts/dev/List-CellRefs.py') -eq 'REFUSED' -and (Words 'List-GameData -Lister NoSuchLister') -eq 'REFUSED' -and
    (Words 'List-GameData -Lister CellRefs -Near 1a26f:Skyrim.esm,29255,-1992,2500') -eq '-Lister|CellRefs|-Near|1a26f:Skyrim.esm,29255,-1992,2500' -and
    (Words 'List-GameData -Lister CellRefs -Near C:/x,1,2,3') -eq 'REFUSED' -and
    (Words 'List-GameData -Lister ModelNodes -Models Architecture/WhiteRun/WRTerrain/WRSkyForge01.nif') -eq '-Lister|ModelNodes|-Models|Architecture/WhiteRun/WRTerrain/WRSkyForge01.nif' -and
    (Words 'List-GameData -Lister ModelNodes -Models Architecture/../../Thornswood-Last.nif') -eq 'REFUSED' -and
    (Words 'List-GameData -Lister ModelNodes -Models C:/x.nif') -eq 'REFUSED' -and
    (Words 'List-GameData -Lister KillMoveIdles -Runner x') -eq 'REFUSED')
# The box's read only checks, which only One could run before (the cloud
# reaches neither game port nor the box's shell): each takes nothing a caller
# could steer, and Check-ProdParity sends its facts and report back.
foreach ($check in 'Read-Online', 'Check-LiveGamemode', 'Check-ServiceOwners', 'Check-ProdParity') {
    Yes "$check takes no parameter of the caller's" ((Words "$check -Vps x") -eq 'REFUSED' -and (Words "$check -User x") -eq 'REFUSED' -and (Words $check) -ne 'REFUSED')
}
Yes '  Check-LiveGamemode never waits for Enter, and Check-ProdParity collects into the run''s folder' ((Words 'Check-LiveGamemode') -eq '-NoPause' -and
    (Words 'Check-ProdParity') -eq '-Collect' -and (Test-ThornswoodGateRequest -Line 'Check-ProdParity' -Verbs $verbs).Out -eq '-Out' -and
    (Words 'Check-ProdParity -Facts x') -eq 'REFUSED' -and (Words 'Check-ProdParity -Record x') -eq 'REFUSED')
# The box installs and reads that only One could run before (#2862): each
# runs main's script with fixed words, and takes no host, user, folder,
# address or webhook from the caller.
Yes 'Install-Bridge takes -Status, -Record and -Wait, never -Remove or a site' ((Words 'Install-Bridge -Record') -eq '-NoPause|-Record' -and (Words 'Install-Bridge -Status') -eq '-NoPause|-Status' -and
    (Words 'Install-Bridge -Remove') -eq 'REFUSED' -and (Words 'Install-Bridge -Site x') -eq 'REFUSED' -and (Words 'Install-Bridge -AsSystem') -eq 'REFUSED')
Yes 'Setup-Domain takes -TaskOnly and -SkipDnsCheck, never a domain, an address or another Caddy' ((Words 'Setup-Domain -TaskOnly') -eq '-TaskOnly' -and
    (Words 'Setup-Domain -Domain x.net') -eq 'REFUSED' -and (Words 'Setup-Domain -Email a') -eq 'REFUSED' -and (Words 'Setup-Domain -CaddyVersion 1') -eq 'REFUSED' -and (Words 'Setup-Domain -AsSystem') -eq 'REFUSED')
Yes 'Read-Availability reads the box''s own alerts.jsonl over -Days, never a path' ((Words 'Read-Availability -Days 28') -eq '-NoPause|-Days|28' -and (Words 'Read-Availability -Path x') -eq 'REFUSED')
# The watchdog's log further back than its report's 25 lines (#3217). A verb
# of its own on Watch-Services.ps1, because that script takes -Lines together
# with -Install, -Remove and -SetWebhook, and this one can name none of them.
Yes 'Read-WatchLog takes -Lines, 1 to 20000, and nothing else' ((Words 'Read-WatchLog -Lines 18000') -eq '-NoPause|-Lines|18000' -and (Words 'Read-WatchLog') -eq '-NoPause' -and
    (Words 'Read-WatchLog -Lines 1') -eq '-NoPause|-Lines|1' -and (Words 'Read-WatchLog -Lines 9999') -eq '-NoPause|-Lines|9999' -and (Words 'Read-WatchLog -Lines 20000') -eq '-NoPause|-Lines|20000')
foreach ($bad in '20001', '30000', '100000', '0', '007', 'all', '1e4', '12.5', '-5') { Yes "  -Lines $bad is refused" ((Words "Read-WatchLog -Lines $bad") -eq 'REFUSED') }
foreach ($change in 'Install', 'Remove', 'SetWebhook') {
    Yes "  -$change, which changes the box, is refused with -Lines, before or after it, and alone" ((Words "Read-WatchLog -Lines 100 -$change") -eq 'REFUSED' -and
        (Words "Read-WatchLog -$change -Lines 100") -eq 'REFUSED' -and (Words "Read-WatchLog -$change") -eq 'REFUSED')
}
Yes '  it goes to the read lane, and Watch-Services, which installs, takes no -Lines' ((Test-ThornswoodGateRequest -Line 'Read-WatchLog -Lines 100' -Verbs $verbs).Lane -eq 'read' -and
    $verbs.verbs.'Read-WatchLog'.script -eq 'scripts/vps/Watch-Services.ps1' -and
    (Words 'Watch-Services -Lines 100') -eq 'REFUSED' -and (Words 'Watch-Services -Install -Lines 100') -eq 'REFUSED')
Yes 'Send-Backups installs with an IPv4 address only, reads its status, or sends; never another root, folder or user' ((Words 'Send-Backups -Install -VmHost 10.0.0.5') -eq '-NoPause|-Install|-VmHost|10.0.0.5' -and
    (Words 'Send-Backups') -eq '-NoPause' -and (Words 'Send-Backups -Status') -eq '-NoPause|-Status' -and
    (Words 'Send-Backups -Install -VmHost vm.example') -eq 'REFUSED' -and (Words 'Send-Backups -Root x') -eq 'REFUSED' -and
    (Words 'Send-Backups -WatchRoot x') -eq 'REFUSED' -and (Words 'Send-Backups -Days 400') -eq 'REFUSED')
Yes 'Start-Backup takes nothing: it starts the nightly''s own task' ((Words 'Start-Backup') -eq '-NoPause' -and (Words 'Start-Backup -TaskName x') -eq 'REFUSED' -and (Words 'Start-Backup -Minutes 1') -eq 'REFUSED')
Yes 'Rehearse-Restore takes -Which and a profile id in digits, never another backup, key, folder or port' ((Words 'Rehearse-Restore -Which dev -ProfileId 1909688825') -eq '-NoPause|-Which|dev|-ProfileId|1909688825' -and
    (Words 'Rehearse-Restore -ProfileId 12a') -eq 'REFUSED' -and (Words 'Rehearse-Restore -Which test -ProfileId 1') -eq 'REFUSED' -and
    (Words 'Rehearse-Restore -ProfileId 1 -Backup x') -eq 'REFUSED' -and (Words 'Rehearse-Restore -ProfileId 1 -KeyFile x') -eq 'REFUSED' -and
    (Words 'Rehearse-Restore -ProfileId 1 -Root x') -eq 'REFUSED' -and (Test-ThornswoodGateRequest -Line 'Rehearse-Restore -ProfileId 1' -Verbs $verbs).Out -eq '-Out')
Yes 'Set-InboundRules takes -Check and -Own, never another box, user, record or known_hosts' ((Words 'Set-InboundRules -Own -Check') -eq '-NoPause|-Own|-Check' -and
    (Words 'Set-InboundRules -Vps x') -eq 'REFUSED' -and (Words 'Set-InboundRules -Record x') -eq 'REFUSED' -and (Words 'Set-InboundRules -KnownHosts x') -eq 'REFUSED')
# A plain run applies the plan's changes since the record, posts included
# (#6961; the posts follow the repository without a hand step, Patrick,
# 26 Nov 2026, page card q-6874-discord-posts-gate, A). -Record starts the
# record. -Whole, which makes the live server the whole plan, is never a
# gate line.
Yes 'Apply-Discord runs on the box and applies the plan''s changes, audits, checks or starts the record: -Whole, -Prune, -Give and another guild wait for Patrick' ((Words 'Apply-Discord -Audit') -eq '-OnBox|-Audit' -and
    (Words 'Apply-Discord') -eq '-OnBox' -and (Words 'Apply-Discord -Record') -eq '-OnBox|-Record' -and
    (Words 'Apply-Discord -Whole') -eq 'REFUSED' -and (Words 'Apply-Discord -Posts') -eq 'REFUSED' -and
    (Words 'Apply-Discord -Prune') -eq 'REFUSED' -and (Words 'Apply-Discord -Give x') -eq 'REFUSED' -and (Words 'Apply-Discord -Guild 1') -eq 'REFUSED')
# The last box scripts a person ran from One with its ssh key (#2862, 1 Nov):
# the nightly backup's install (#5168 waited on it), a deletion request, and
# four reads. None takes a host, user, folder, task or passphrase file.
Yes 'Install-Backup installs, runs or reads through the gate, never -Remove, -AsSystem, a folder, a task or a passphrase file' ((Words 'Install-Backup') -eq '-FromGate|-NoPause' -and
    (Words 'Install-Backup -RunNow') -eq '-FromGate|-NoPause|-RunNow' -and (Words 'Install-Backup -Status') -eq '-FromGate|-NoPause|-Status' -and
    (Words 'Install-Backup -Remove') -eq 'REFUSED' -and (Words 'Install-Backup -AsSystem') -eq 'REFUSED' -and (Words 'Install-Backup -Root x') -eq 'REFUSED' -and
    (Words 'Install-Backup -KeyOut x') -eq 'REFUSED' -and (Words 'Install-Backup -TaskName x') -eq 'REFUSED' -and (Words 'Install-Backup -At 01:00Z') -eq 'REFUSED')
$ib = Text 'scripts\deploy\Install-Backup.ps1'
# A Windows checkout may hold it CRLF (core.autocrlf), and the checks below read line breaks.
$ib = $ib.Replace("`r`n", "`n")
Yes '  -FromGate runs only under the gate, refuses what the verb leaves out, and never copies, sends or makes the passphrase' (
    $ib.Contains("if (`$env:THORNSWOOD_GATE -ne '1') { Die '-FromGate is for the deploy gate") -and
    $ib.Contains("if (`$Remove -or `$AsSystem -or @(`$handPicked).Count) { Die 'through the gate") -and
    $ib.Contains("if (`$FromGate) {`n  # Neither copied down nor sent up") -and $ib.Contains("if (`"`$there`" -notmatch 'KEY THERE') { Die") -and
    $ib.IndexOf('if (-not $FromGate) {' + "`n" + '$made = Remote') -gt 0 -and $ib.IndexOf("Copying it down") -gt $ib.IndexOf('if (-not $FromGate) {' + "`n" + '$made = Remote'))
Yes '  and its last words send nobody to Fetch-Backups on One' (-not $ib.Contains('Fetch-Backups.ps1 -Schedule'))
Yes 'Delete-Person takes a Discord id in digits, -Delete with a name for the record, or -Reapply; never a folder, a merge list or -AllowGamingPc' (
    (Words 'Delete-Person -DiscordId 123456789012345678') -eq '-DiscordId|123456789012345678' -and
    (Words 'Delete-Person -DiscordId 123456789012345678 -Delete -By Patrick') -eq '-DiscordId|123456789012345678|-Delete|-By|Patrick' -and
    (Words 'Delete-Person -Reapply') -eq '-Reapply' -and (Words 'Delete-Person -DiscordId 12345') -eq 'REFUSED' -and (Words 'Delete-Person -DiscordId abc') -eq 'REFUSED' -and
    (Words 'Delete-Person -Reapply -Merge x') -eq 'REFUSED' -and (Words 'Delete-Person -DiscordId 123456789012345678 -SiteRoot C:/x') -eq 'REFUSED' -and
    (Words 'Delete-Person -DiscordId 123456789012345678 -AllowGamingPc') -eq 'REFUSED' -and (Words 'Delete-Person -DiscordId 123456789012345678 -RecordRoot x') -eq 'REFUSED')
foreach ($check in 'Check-Roster', 'Check-Load', 'Check-ServerPriority', 'Chargen-Log') {
    Yes "$check takes no host, user or folder of the caller's" ((Words "$check -Vps x") -eq 'REFUSED' -and (Words "$check -User x") -eq 'REFUSED' -and (Words "$check -Root x") -eq 'REFUSED' -and (Words $check) -ne 'REFUSED')
}
Yes 'Rotate-ServerPassword makes the site''s new password on the box after a ban, never one the caller types or names' ((Words 'Rotate-ServerPassword') -eq '-Yes' -and
    (Words 'Rotate-ServerPassword -Password') -eq 'REFUSED' -and (Words 'Rotate-ServerPassword -DocsRoot C:/x') -eq 'REFUSED' -and (Words 'Rotate-ServerPassword -Vps x') -eq 'REFUSED')
Yes '  Check-Load never waits for Enter or watches, and Chargen-Log takes a line count, -Dev and a count of days only' ((Words 'Check-Load') -eq '-NoPause' -and (Words 'Check-Load -Watch 10') -eq 'REFUSED' -and
    (Words 'Chargen-Log -Lines 200') -eq '-Lines|200' -and (Words 'Chargen-Log -Lines all') -eq 'REFUSED' -and
    (Words 'Chargen-Log -Dev -Days 7') -eq '-Dev|-Days|7' -and (Words 'Chargen-Log -Days 0') -eq '-Days|0' -and
    (Words 'Chargen-Log -Days all') -eq 'REFUSED' -and (Words 'Chargen-Log -Days 1000') -eq 'REFUSED')
# What has a server's folder open, read on the box (#5211): live or dev, and
# a minute of Defender's log, never a folder, a file or a process of the caller's.
Yes 'Read-ServerHolders takes live or dev and a UTC minute of Defender''s log, never a folder, file or task' ((Words 'Read-ServerHolders') -eq '' -and
    (Words 'Read-ServerHolders -Server dev') -eq '-Server|dev' -and (Words 'Read-ServerHolders -Server main') -eq 'REFUSED' -and
    (Words 'Read-ServerHolders -DefenderFrom 2026-11-01T00:59 -DefenderMinutes 3') -eq '-DefenderFrom|2026-11-01T00:59|-DefenderMinutes|3' -and
    (Words 'Read-ServerHolders -DefenderFrom yesterday') -eq 'REFUSED' -and (Words 'Read-ServerHolders -DefenderMinutes 100') -eq 'REFUSED' -and (Words 'Read-ServerHolders -TraceSeconds 10') -eq '-TraceSeconds|10' -and (Words 'Read-ServerHolders -TraceSeconds 100') -eq 'REFUSED' -and
    (Words 'Read-ServerHolders -Root C:/x') -eq 'REFUSED' -and (Words 'Read-ServerHolders -Path x') -eq 'REFUSED' -and (Words 'Read-ServerHolders -TaskName x') -eq 'REFUSED')
$rh = Text 'scripts/vps/Read-ServerHolders.ps1'
Yes '  it finds the server''s processes by the installer''s own rule and reads only: no Stop-, no Remove-, no Set-, no Move' (
    $rh.Contains("`$p.CommandLine.IndexOf(`$mark, [StringComparison]::OrdinalIgnoreCase)") -and $rh.Contains('Get-ThornswoodPathOpeners $Root') -and
    (($rh -replace '(?s)<#.*?#>', '') -notmatch 'Stop-Process|Stop-ScheduledTask|Remove-Item|Set-Content|Set-MpPreference|Add-MpPreference|Move-ThornswoodPath|\.Kill\('))
Yes 'Check-Site takes nothing of the caller''s' ((Words 'Check-Site') -eq '-NoPause' -and (Words 'Check-Site -Who 1') -eq 'REFUSED' -and (Words 'Check-Site -Site x') -eq 'REFUSED')
# Box keys and runners, renewed from the cloud and never made new (#2862,
# Patrick's A on q-retire-box-keys, 31 Oct 2026).
Yes 'Renew-BoxKey takes desk and nothing else: no name, environment, repository or file' ((Words 'Renew-BoxKey -Which desk') -eq '-NoPause|-Which|desk' -and
    (Words 'Renew-BoxKey -Which cloud') -eq 'REFUSED' -and
    (Words 'Renew-BoxKey -Which desk -AdminState x') -eq 'REFUSED' -and (Words 'Renew-BoxKey -Name djinn') -eq 'REFUSED')
Yes '  the notices key and -Retire are gone (#5314)' ((Words 'Renew-BoxKey -Which notices') -eq 'REFUSED' -and (Words 'Renew-BoxKey -Which notices -Retire') -eq 'REFUSED')
Yes 'Install-Runner runs from the gate with a number, -Status, -Lock or -NetworkOnly: never -Remove, -OffBox, another repository, name or folder' (
    (Words 'Install-Runner -Number 2') -eq '-FromGate|-AllowHost|pypi.org,files.pythonhosted.org,registry.npmjs.org|-NoPause|-Number|2' -and
    (Words 'Install-Runner -Number 2 -Status') -ne 'REFUSED' -and (Words 'Install-Runner -Remove') -eq 'REFUSED' -and (Words 'Install-Runner -OffBox') -eq 'REFUSED' -and
    (Words 'Install-Runner -Repo x/y') -eq 'REFUSED' -and (Words 'Install-Runner -RunnerName x') -eq 'REFUSED' -and (Words 'Install-Runner -Root C:/x') -eq 'REFUSED' -and
    (Words 'Install-Runner -Number 100') -eq 'REFUSED' -and (Words 'Install-Runner -AllowHost x') -eq 'REFUSED')
Yes '  and -Status reads an hour of a runner''s log by its UTC time, written one way only (#6903)' (
    (Words 'Install-Runner -Number 2 -Status -LogFrom 2026-11-22T22:15 -LogMinutes 75') -eq '-FromGate|-AllowHost|pypi.org,files.pythonhosted.org,registry.npmjs.org|-NoPause|-Number|2|-Status|-LogFrom|2026-11-22T22:15|-LogMinutes|75' -and
    (Words 'Install-Runner -Status -LogFrom 22/11/2026') -eq 'REFUSED' -and (Words 'Install-Runner -Status -LogFrom C:/x') -eq 'REFUSED' -and (Words 'Install-Runner -Status -LogMinutes 0') -eq 'REFUSED')
Yes '  the runners'' way out is gone from the gate, since it came off the box (#5577)' (
    (Words 'Install-RunnerEgress') -eq 'REFUSED' -and (Words 'Install-RunnerEgress -Status') -eq 'REFUSED' -and (Words 'Remove-RunnerEgress') -eq 'REFUSED')
$rk = Text 'scripts/vps/Renew-BoxKey.ps1'
Yes '  Renew-BoxKey keeps the old line until the secret holds the new key, and puts the file back on any stop before that' (
    $rk.IndexOf('[IO.File]::WriteAllLines($KeysFile, [string[]](@($have) + $newLine)') -gt 0 -and
    $rk.IndexOf('[IO.File]::WriteAllLines($KeysFile, [string[]](@($have) + $newLine)') -lt $rk.IndexOf('& $ssh -n -F none -i $keyFile') -and
    $rk.IndexOf('& $ssh -n -F none -i $keyFile') -lt $rk.IndexOf('& gh secret set $K.Secret') -and
    $rk.IndexOf('& gh secret set $K.Secret') -lt $rk.IndexOf('Where-Object { $old -notcontains $_ }') -and
    $rk.Contains('if ($changed -and -not $done) { [IO.File]::WriteAllBytes($KeysFile, $before) }'))
Yes '  its key goes only to the desk''s fixed secret of the ops repository, with the old line''s options and the App''s environments token' (
    $rk.Contains("`$GitHubRepo = 'ThornswoodRP/Thornswood-Ops'") -and $rk.Contains("Secret = 'DESK_KEY_B64'") -and -not $rk.Contains("Secret = 'NOTICE_KEY_B64'") -and
    $rk.Contains('$newLine = $opts + '' '' + $bare + $tag') -and $rk.Contains('Get-ThornswoodOpsAccess -Repo $RepoRoot -For keys') -and
    $rk.Contains('does not let in main alone'))
$rkCode = $rk -replace '(?s)<#.*?#>', ''
Yes '  and it holds the line to the gate''s forced command, with no -Retire and no say-staff.ps1 left' (
    $rkCode.Contains('$wantCommand = ''command="[^"]*-File C:\\Thornswood-Gate\\Gate\.ps1"''') -and $rkCode -notmatch 'Retire|say-staff|gh secret delete')
$ir = Text 'scripts/deploy/Install-Runner.ps1'
Yes '  Install-Runner from the gate is the ops repository''s, with the App''s runners token, and puts back only a runner the records or GitHub already name' (
    $ir.Contains("`$Repo = 'ThornswoodRP/Thornswood-Ops'") -and $ir.Contains('Get-ThornswoodOpsAccess -Repo') -and $ir.Contains('-For runners') -and
    $ir.Contains('is in no runner record and not registered on') -and $ir.IndexOf('function Invoke-Gh') -lt $ir.IndexOf('is in no runner record and not registered on'))
# Publish-Server through the gate is the dev server's, from the box's store,
# and nothing else (#4987): main stays with a Main run Patrick approves.
Yes 'Publish-Server is held to -Channel dev' ((Words 'Publish-Server') -eq '-Channel|dev' -and
    (Words 'Publish-Server -RequirePass on -Wait 300') -eq '-Channel|dev|-RequirePass|on|-Wait|300' -and
    $verbs.verbs.'Publish-Server'.script -eq 'scripts/release/Publish-ServerOnBox.ps1')
Yes '  and a caller cannot name main, a build, a zip or a fresh world' ((Words 'Publish-Server -Channel main') -eq 'REFUSED' -and
    (Words 'Publish-Server -ServerBuild x') -eq 'REFUSED' -and (Words 'Publish-Server -Zip x') -eq 'REFUSED' -and (Words 'Publish-Server -FreshWorld') -eq 'REFUSED')
# The live verbs (Patrick, 30 Oct 2026: Ships and deploys run from the
# cloud, never One): each names the exact build of main it is for with
# -Build, which the broker holds to main's tip and never hands the script.
$sha = 'a' * 40
foreach ($live in 'Deploy-Server', 'Publish-Server-Main') { Yes "$live is a live verb, held to a build" ($verbs.verbs.$live.build -eq $true) }
Yes 'a live verb without -Build is refused, and says why' ((Words 'Deploy-Server -GamemodeOnly') -eq 'REFUSED' -and
    (Test-ThornswoodGateRequest -Line 'Deploy-Server -GamemodeOnly' -Verbs $verbs).Why -match 'exact build')
$req = Test-ThornswoodGateRequest -Line ("Deploy-Server -GamemodeOnly -Build $sha -Mode restart") -Verbs $verbs
Yes '  and with it, the build is the gate''s and never the script''s' ($req.Ok -and $req.Build -eq $sha -and ($req.Args -join '|') -eq '-GamemodeOnly|-Mode|restart')
Yes '  -Build is a full lower case commit, given once' ((Words "Deploy-Server -FromStore -Build abc123") -eq 'REFUSED' -and (Words ("Deploy-Server -FromStore -Build " + ('A' * 40))) -eq 'REFUSED' -and
    (Words "Deploy-Server -FromStore -Build $sha -Build $sha") -eq 'REFUSED' -and (Words 'Deploy-Server -FromStore -Build') -eq 'REFUSED')
Yes '  a verb that is not live takes no -Build' ((Words "Deploy-DevGamemode -Build $sha") -eq 'REFUSED' -and (Test-ThornswoodGateRequest -Line 'Deploy-DevGamemode' -Verbs $verbs).Build -eq '')
# #5620: a box-step card's yes names the commit of main it covers, so any
# other verb may name it with -Commit, which the broker holds the run to as
# it does a live verb's -Build, and which never reaches the script.
$req = Test-ThornswoodGateRequest -Line ("Get-Logs -Commit $sha") -Verbs $verbs
Yes '  any other verb may name a commit with -Commit, the gate''s and never the script''s (#5620)' ($req.Ok -and $req.Commit -eq $sha -and $req.Build -eq '' -and @($req.Args) -notcontains '-Commit' -and @($req.Args) -notcontains $sha -and (Get-ThornswoodGateNamedCommit $req) -eq $sha)
$req = Test-ThornswoodGateRequest -Line 'Get-Logs' -Verbs $verbs
Yes '  and without it, it names none and runs from main as it is' ($req.Ok -and $req.Commit -eq '' -and (Get-ThornswoodGateNamedCommit $req) -eq '')
Yes '  -Commit is a full lower case commit, given once' ((Words "Get-Logs -Commit abc123") -eq 'REFUSED' -and (Words ("Get-Logs -Commit " + ('A' * 40))) -eq 'REFUSED' -and
    (Words "Get-Logs -Commit $sha -Commit $sha") -eq 'REFUSED' -and (Words 'Get-Logs -Commit') -eq 'REFUSED')
Yes '  a live verb names its build with -Build, never -Commit' ((Words "Deploy-Server -FromStore -Build $sha -Commit $sha") -eq 'REFUSED' -and (Words "Deploy-Server -FromStore -Commit $sha") -eq 'REFUSED')
# Each child the broker runs says in gate.log how long it took (#8859), named
# without the box's folders.
Yes 'a STEP line names a git step without its folders' ((Get-ThornswoodGateStepName 'C:\Program Files\Git\cmd\git.exe' @('-C', 'C:\Thornswood-Gate\repo', 'fetch', '--quiet', 'origin')) -ceq 'git fetch --quiet origin')
Yes '  and a clone''s source and folder by their last parts' ((Get-ThornswoodGateStepName 'C:\Program Files\Git\cmd\git.exe' @('clone', '--quiet', 'file:///C:/Users/x/origin.git', 'C:\Thornswood-Gate\repo-read')) -ceq 'git clone --quiet origin.git repo-read')
Yes '  and a verb by its script''s name' ((Get-ThornswoodGateStepName 'C:\Program Files\PowerShell\7\pwsh.exe' @('-NoProfile', '-File', 'C:\Thornswood-Gate\repo\scripts\vps\Get-Logs.ps1', '-Name', 'a')) -ceq 'pwsh -NoProfile -File Get-Logs.ps1 -Name a')
Yes '  and a live verb''s named commit is its -Build' ((Get-ThornswoodGateNamedCommit (Test-ThornswoodGateRequest -Line ("Deploy-Server -GamemodeOnly -Build $sha") -Verbs $verbs)) -eq $sha)
$own = @($verbs.verbs.PSObject.Properties | Where-Object { $_.Value.params -and @($_.Value.params.PSObject.Properties.Name) -ccontains 'Commit' -or @($_.Value.params.PSObject.Properties.Name) -ccontains 'Build' } | ForEach-Object { $_.Name })
Yes ('  and no verb takes a -Commit or -Build of its own, so the gate''s is never a script''s (' + ($own -join ', ') + ')') ($own.Count -eq 0)
Yes 'Publish-Server-Main is held to -Channel main' ((Words "Publish-Server-Main -Build $sha -RequirePass on") -eq '-Channel|main|-RequirePass|on' -and
    $verbs.verbs.'Publish-Server-Main'.script -eq 'scripts/release/Publish-ServerOnBox.ps1' -and
    (Words "Publish-Server-Main -Build $sha -Channel dev") -eq 'REFUSED' -and (Words "Publish-Server-Main -Build $sha -ServerBuild x") -eq 'REFUSED')
$pubBox = Text 'scripts/release/Publish-ServerOnBox.ps1'
# A pin move's first publish (31 Oct 2026, a9970b43): the store lacked the
# new build, and only One's plain publish sent it there.
Yes '  Publish-ServerOnBox.ps1 fetches CI''s engine build with the App''s token and sends its zip to the store before publishing from it' (
    $pubBox.Contains("& (Join-Path `$Here 'Get-EngineArtifact.ps1') -NoPause") -and $pubBox.Contains("`$pub['FromStore'] = `$true") -and $pubBox.Contains("`$pub['ServerBuild'] = `$ciZip") -and
    $pubBox.Contains('$env:GH_TOKEN = $token') -and $pubBox.Contains('finally { Remove-Item -LiteralPath Env:\GH_TOKEN') -and
    $pubBox.IndexOf('Get-EngineArtifact.ps1') -lt $pubBox.IndexOf("& (Join-Path `$Here 'Publish-Server.ps1') @pub"))
Yes '  and -PutBack and -TaskOnly go without a fetch or -FromStore, which Publish-Server.ps1 refuses with them' ($pubBox.Contains('if (-not $PutBack -and -not $TaskOnly) {') -and
    (Text 'scripts/release/Publish-Server.ps1').Contains('if ($FromStore -and ($PutBack -or $TaskOnly))'))
Yes '  both box scripts mint the token through ShipAccess.ps1' ($pubBox.Contains('Get-ThornswoodShipAccess -Repo $repo -AdminState $AdminState') -and
    (Text 'scripts/release/Ship-OnBox.ps1').Contains('Get-ThornswoodShipAccess -Repo $repo -AdminState $AdminState'))
Yes 'Deploy-Server takes no host, folder, build folder or role list' ((Words "Deploy-Server -Build $sha -Vps x") -eq 'REFUSED' -and (Words "Deploy-Server -Build $sha -Root C:/x") -eq 'REFUSED' -and
    (Words "Deploy-Server -Build $sha -Dist x") -eq 'REFUSED' -and (Words "Deploy-Server -Build $sha -Devs 1") -eq 'REFUSED')
# The Rebuild-ContentTables verb, which built a pull request's tables to
# commit them (Patrick's card, 30 Oct 2026), went with them out of git
# (#5191, stage 4e): nothing generated is committed, and Build-Content builds.
Yes 'there is no Rebuild-ContentTables verb, and no Rebuild-OnBox.ps1' ((Words 'Rebuild-ContentTables') -eq 'REFUSED' -and -not $verbs.verbs.PSObject.Properties['Rebuild-ContentTables'] -and
    -not (Test-Path -LiteralPath (Join-Path $Repo 'scripts/mods/Rebuild-OnBox.ps1')))
# The content build (#5191, stage 3): main's plugin and tables built on the
# box against a server's plugins, and kept by their inputs.
Yes 'claim reset preview accepts only the explicit server and cannot apply' (
    (Words 'Preview-ClaimReset -Server main') -eq '-Server|main' -and
    (Words 'Preview-ClaimReset -Server dev -Apply') -eq 'REFUSED')
Yes 'the Dev claim reset can only apply to Dev' (
    (Words 'Reset-DevClaims') -eq '-Server|dev|-Apply' -and
    (Words 'Reset-DevClaims -Server main') -eq 'REFUSED')
Yes 'the Main claim reset requires a named Main build' (
    (Words 'Reset-MainClaims') -eq 'REFUSED' -and
    (Words "Reset-MainClaims -Build $sha") -eq '-Server|main|-Apply')

Yes 'Build-Content takes -Server dev or main, and names its out parameter' ((Words 'Build-Content') -eq '' -and (Words 'Build-Content -Server main') -eq '-Server|main' -and
    (Words 'Build-Content -Server live') -eq 'REFUSED' -and (Test-ThornswoodGateRequest -Line 'Build-Content' -Verbs $verbs).Out -eq '-Out')
Yes '  and cannot name a pull request, a cache, a runner or a build' ((Words 'Build-Content -Pull 4835') -eq 'REFUSED' -and (Words 'Build-Content -Cache C:/x') -eq 'REFUSED' -and
    (Words 'Build-Content -Runner x') -eq 'REFUSED' -and (Words "Build-Content -Build $sha") -eq 'REFUSED')
# The Ship verbs (Patrick's A, 30 Oct 2026: the box admin App mints the
# token a Ship from the feed signs with, and the whole Ship runs on the box).
Yes 'Ship-Dev is a dev Ship from the feed, its note as a title and detail lines' ((Words 'Ship-Dev -Title "Market stalls take your prices" -Detail "Claim a stall"') -eq '-Channel|dev|-Title|Market stalls take your prices|-Detail|Claim a stall' -and
    (Words 'Ship-Dev -Title x -Detail y -ModsOnly') -eq 'REFUSED' -and
    (Words 'Ship-Dev -Channel main -Title x -Detail y') -eq 'REFUSED' -and (Words 'Ship-Dev -Title x -Detail y -Root C:/x') -eq 'REFUSED' -and (Words 'Ship-Dev -Title x -Detail y -Package') -eq 'REFUSED')
Yes 'Ship-Dev takes -Detail2 and -Detail3, whose names end in digits (#5144)' ((Words 'Ship-Dev -Title x -Detail y -Detail2 z -Detail3 w') -eq '-Channel|dev|-Title|x|-Detail|y|-Detail2|z|-Detail3|w' -and (Words 'Ship-Dev -Title x -2Detail y') -eq 'REFUSED')
Yes 'Ship-Main is held to a build and to -Channel main' ($verbs.verbs.'Ship-Main'.build -eq $true -and (Words 'Ship-Main -Title x -Detail y') -eq 'REFUSED' -and
    (Words "Ship-Main -Build $sha -Title x -Detail y -ModsOnly") -eq 'REFUSED' -and (Words "Ship-Main -Build $sha -Title x -Detail y -MoveServer") -eq 'REFUSED')
$shipBox = Text 'scripts/release/Ship-OnBox.ps1'
Yes '  Ship-OnBox.ps1 runs Ship.ps1 from the feed, with no switch about a launcher (Ship sends none, #4825), with the token in GH_TOKEN alone and gone after' (
    $shipBox.Contains("`$ship = @{ Notes = `$notes; FromFeed = `$true; NoPause = `$true }") -and $shipBox.Contains("if (`$Channel -eq 'dev') { `$ship['Channel'] = 'dev' }") -and
    -not $shipBox.Contains('ModsOnly') -and
    $shipBox.Contains('$env:GH_TOKEN = $token') -and $shipBox.Contains('finally { Remove-Item -LiteralPath Env:\GH_TOKEN'))
Yes '  a main Ship goes from the branch main at the fetched origin/main' ($shipBox.Contains("checkout --quiet -B main refs/remotes/origin/main"))
# The DEV marks and the shipped issues read main's history and the release
# tags, which the gate's one-commit checkout has not got (#5133).
Yes '  a Ship deepens the gate''s checkout to main''s history and tags as origin has them (a moved tag too, #5231) before it runs, and keeps origin/main at the commit the gate read' (
    $shipBox.Contains("'fetch', '--unshallow', 'origin', '+refs/heads/main:refs/remotes/origin/main', '+refs/tags/*:refs/tags/*'") -and
    $shipBox.Contains("'fetch', 'origin', '+refs/heads/main:refs/remotes/origin/main', '+refs/tags/*:refs/tags/*'") -and
    -not $shipBox.Contains("'--tags'") -and -not $shipBox.Contains("'fetch', '--quiet'") -and
    $shipBox.Contains('update-ref refs/remotes/origin/main $head') -and
    $shipBox.IndexOf('--unshallow') -gt $shipBox.IndexOf('checkout --quiet -B main') -and
    $shipBox.IndexOf('--unshallow') -lt $shipBox.IndexOf("& (Join-Path `$Here 'Ship.ps1') @ship"))
# The dev world started over for a load order change (#3649: a light plugin
# going out renumbers the ones after it): dev only, with nothing a caller
# can add, and the wipe's own -Yes because the gate has no console.
Yes 'Wipe-Dev wipes the dev server alone and takes nothing' ((Words 'Wipe-Dev') -eq '-Server|dev|-Yes|-NoPause' -and (Words 'Wipe-Dev -Server main') -eq 'REFUSED' -and
    (Words 'Wipe-Dev -Vps 1.2.3.4') -eq 'REFUSED' -and -not $verbs.verbs.'Wipe-Dev'.build -and $verbs.verbs.'Wipe-Dev'.script -eq 'scripts/ops/Wipe-Saves.ps1')
# The full wipe of Main and Dev (Patrick, 28 Nov 2026): Main's wipe is a live
# verb, so it runs only on Patrick's answer (Box-Run.ps1), and the counts-only
# survey of either server moves nothing and asks nothing.
Yes 'Wipe-Main wipes the main server alone, takes nothing, and is a live verb' ((Words "Wipe-Main -Build $sha") -eq '-Server|main|-Yes|-NoPause' -and (Words 'Wipe-Main') -eq 'REFUSED' -and (Words "Wipe-Main -Build $sha -Server dev") -eq 'REFUSED' -and
    $verbs.verbs.'Wipe-Main'.build -eq $true -and $verbs.verbs.'Wipe-Main'.script -eq 'scripts/ops/Wipe-Saves.ps1')
Yes 'Wipe-Survey only surveys the one server named, and never with -Yes' ((Words 'Wipe-Survey -Server main') -eq '-Survey|-NoPause|-Server|main' -and
    (Words 'Wipe-Survey -Server all') -eq 'REFUSED' -and (Words 'Wipe-Survey -Yes') -eq 'REFUSED' -and -not $verbs.verbs.'Wipe-Survey'.build)
# A wipe's undo (#9766): one verb a server, each given only the stamp it
# undoes, with -UndoOnly fixed so a line without a stamp never runs a wipe;
# Main's is a live verb like Wipe-Main.
$undoStamp = '20261213-140500'
Yes 'Undo-Wipe-Dev undoes one wipe on dev, given only its stamp' ((Words "Undo-Wipe-Dev -Undo $undoStamp") -eq "-Server|dev|-Yes|-NoPause|-UndoOnly|-Undo|$undoStamp" -and
    (Words "Undo-Wipe-Dev -Undo $undoStamp -Server main") -eq 'REFUSED' -and (Words 'Undo-Wipe-Dev -Undo 2026-12-13') -eq 'REFUSED' -and
    (Words 'Undo-Wipe-Dev -Undo 20261213-1405') -eq 'REFUSED' -and (Words "Undo-Wipe-Dev -Undo $undoStamp -Survey") -eq 'REFUSED' -and
    -not $verbs.verbs.'Undo-Wipe-Dev'.build -and $verbs.verbs.'Undo-Wipe-Dev'.script -eq 'scripts/ops/Wipe-Saves.ps1')
Yes 'Undo-Wipe-Main undoes one wipe on main, and is a live verb' ((Words "Undo-Wipe-Main -Undo $undoStamp -Build $sha") -eq "-Server|main|-Yes|-NoPause|-UndoOnly|-Undo|$undoStamp" -and
    (Words "Undo-Wipe-Main -Undo $undoStamp") -eq 'REFUSED' -and (Words "Undo-Wipe-Main -Undo $undoStamp -Build $sha -Server dev") -eq 'REFUSED' -and
    $verbs.verbs.'Undo-Wipe-Main'.build -eq $true -and $verbs.verbs.'Undo-Wipe-Main'.script -eq 'scripts/ops/Wipe-Saves.ps1')
# Run for real on an address nothing answers on: it has to stop at its first
# check, before it reaches for the box, and say so.
$undoOnlyOut = @(& pwsh -NoProfile -File (Join-Path $Repo 'scripts/ops/Wipe-Saves.ps1') -Vps 192.0.2.1 -User nobody -Server dev -Yes -NoPause -UndoOnly 2>&1 | ForEach-Object { [string]$_ })
$undoOnlyExit = $LASTEXITCODE
Yes '  and Wipe-Saves with -UndoOnly and no stamp stops before it touches anything' ($undoOnlyExit -eq 1 -and
    ($undoOnlyOut -join "`n") -match 'no -Undo stamp was given, so this would be a wipe\. Nothing was touched\.')
Yes '  and no verb wipes every server, or main without being a live verb' (@($verbs.verbs.PSObject.Properties | Where-Object { $_.Value.script -eq 'scripts/ops/Wipe-Saves.ps1' -and
    @('-Server dev -Yes -NoPause', '-Survey -NoPause', '-Server dev -Yes -NoPause -UndoOnly') -notcontains (@($_.Value.fixed) -join ' ') -and
    -not (@('-Server main -Yes -NoPause', '-Server main -Yes -NoPause -UndoOnly') -contains (@($_.Value.fixed) -join ' ') -and $_.Value.build -eq $true) }).Count -eq 0)
# Updates and a restart of the box in the wipe window (Patrick, 29 Nov 2026,
# #7496): the restart is a live verb, so only Bramble starts it on his Main
# card, and the read of what waits changes nothing.
Yes 'Restart-Box takes -Updates only and is a live verb' ((Words "Restart-Box -Build $sha") -eq '-NoPause' -and (Words "Restart-Box -Build $sha -Updates") -eq '-NoPause|-Updates' -and
    (Words 'Restart-Box') -eq 'REFUSED' -and (Words "Restart-Box -Build $sha -Layer x") -eq 'REFUSED' -and (Words "Restart-Box -Build $sha -Check") -eq 'REFUSED' -and
    $verbs.verbs.'Restart-Box'.build -eq $true -and $verbs.verbs.'Restart-Box'.script -eq 'scripts/vps/Restart-Box.ps1')
Yes 'Read-BoxUpdates only reads, with -Check fixed, and takes nothing' ((Words 'Read-BoxUpdates') -eq '-Check|-NoPause' -and (Words 'Read-BoxUpdates -Updates') -eq 'REFUSED' -and
    $verbs.verbs.'Read-BoxUpdates'.onlyReads -eq $true -and -not $verbs.verbs.'Read-BoxUpdates'.build)
# The installer for the site (#5109) went with the old installer pipeline
# (#4824): the download is Velopack's Setup.exe on the GitHub Release, which
# merge-release.yml makes, so the gate has no verb for it and no script of it
# is left to run.
Yes 'no verb publishes the old installer, and no Publish-Installer script is left (#4824)' (
    -not $verbs.verbs.PSObject.Properties['Publish-Installer'] -and
    @($verbs.verbs.PSObject.Properties | Where-Object { [string]$_.Value.script -match 'Publish-Installer' }).Count -eq 0 -and
    @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts/release') -Filter 'Publish-Installer*' -File).Count -eq 0)
$gt = Text 'scripts/vps/admin/ship-access.js'
Yes '  the token is the App''s, for the fork and Thornswood only, Actions write and Contents read and nothing more' (
    $gt.Contains("const REPOS = ['skymp', 'Thornswood'];") -and $gt.Contains("const PERMISSIONS = { actions: 'write', contents: 'read' };") -and $gt.Contains('{ repositories: REPOS, permissions: PERMISSIONS }'))
$ig = Text 'scripts/deploy/Install-Gate.ps1'
Yes 'Install-Gate pins the GitHub CLI by version and SHA-256 and refuses one that does not match' ($ig -match "\`$GhVersion = '\d+\.\d+\.\d+'" -and $ig -match "\`$GhSha = '[0-9A-F]{64}'" -and
    $ig.Contains('if (`$got -ne ''$GhSha'')') -and $ig.Contains('gh = `$gh;'))
$refused = @(
    @('', 'an empty line'),
    @('Remove-Item C:\', 'a verb that is not on the list'),
    @('deploy-devgamemode', 'a verb in another case'),
    @('Deploy-DevGamemode -putback', 'a parameter in another case'),
    @('Deploy-DevGamemode -Vps 1.2.3.4', 'a host'),
    @('Deploy-DevGamemode -Root C:/x', 'a folder'),
    @('Deploy-DevGamemode -Data x', 'a data folder'),
    @('Deploy-DevGamemode -Dist x', 'a build folder'),
    @('Deploy-Docs -PasswordFile x', 'a file'),
    @('Get-Logs -Out x', 'the out folder, which the broker sets'),
    @('Install-Bot -RotateKey', 'a secret change'),
    @('Deploy-DevGamemode -Restart -Restart', 'a parameter twice'),
    @('Deploy-DevGamemode -Why', 'a parameter with no value'),
    @('Deploy-DevGamemode -Why -Restart', 'a value that starts with a hyphen'),
    @('Deploy-DevGamemode -Why "-Restart"', 'a quoted value that starts with a hyphen'),
    @('Deploy-DevGamemode -Why $(whoami)', 'a dollar sign'),
    @('Deploy-DevGamemode -Why a`b', 'a backtick'),
    @('Deploy-DevGamemode -Why a\b', 'a backslash'),
    @('Deploy-DevGamemode -Why a|b', 'a pipe'),
    @('Deploy-DevGamemode -Why a>b', 'an angle bracket'),
    @('Deploy-DevGamemode -Why "a"b', 'a quote followed by more'),
    @('Deploy-DevGamemode -Why "open', 'a quote that never closes'),
    @('Deploy-DevGamemode -Why a"b', 'a quote inside a word'),
    @('Deploy-DevGamemode -Why a&b', 'an ampersand'),
    @('Deploy-DevGamemode -Why a%PATH%', 'a percent sign'),
    @("Deploy-DevGamemode -Why caf`u{e9}", 'a character outside ASCII'),
    @("Deploy-DevGamemode -Restart`nGet-Logs", 'a second line'),
    @('Deploy-DevGamemode -Restart:$false', 'a switch with a value glued on'),
    @('Deploy-DevGamemode Restart', 'a word that is not a parameter'),
    @('Deploy-DevGamemode -Minutes 1e9', 'a number outside its pattern'),
    @(('Deploy-DevGamemode -Why "' + ('a' * 200) + '"'), 'text over its length'),
    @(('ping ' + ('a' * 700)), 'a line over 600 characters')
)
foreach ($r in $refused) { Yes ('refused: ' + $r[1]) ((Words $r[0]) -eq 'REFUSED') }
Yes 'a refusal says what the verb takes' ((Test-ThornswoodGateRequest -Line 'Deploy-DevGamemode -Vps x' -Verbs $verbs).Why -match '-Restart' )
Yes 'the command line quotes a word with a space and nothing else' ((Join-ThornswoodGateArgs @('-Why', 'a b', '-Restart', 'C:\Thornswood-Gate\repo')) -eq '-Why "a b" -Restart C:\Thornswood-Gate\repo')
$threw = $false; try { [void](Join-ThornswoodGateArgs @('a"b')) } catch { $threw = $true }
Yes 'the command line refuses a word with a double quote' $threw
$threw = $false; try { [void](Join-ThornswoodGateArgs @('x\y')) } catch { $threw = $true }
Yes '  and a backslash that is not a folder path of the broker''s' $threw
$threw = $false; try { [void](Join-ThornswoodGateArgs @('C:\x\')) } catch { $threw = $true }
Yes '  and a folder path that ends in a backslash' $threw

. (Join-Path $PSScriptRoot 'Windows.ps1')
# In a shell of their own, the PowerShell 7 the broker runs them in (#5356),
# so what the rules answer leans on nothing this harness loaded.
$boxPs = Get-BoxPowerShell
$probe = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
try {
    [IO.File]::WriteAllText($probe, @"
. '$((Join-Path $Repo 'scripts\vps\gate\GateRules.ps1').Replace("'", "''"))'
`$v = Read-ThornswoodGateVerbs '$((Join-Path $Repo 'scripts\vps\gate\verbs.json').Replace("'", "''"))'
foreach (`$l in 'Deploy-DevGamemode -Restart -Why "a gamemode update"', 'Install-Bot', 'Deploy-DevGamemode -Vps x', 'Deploy-DevGamemode -Why `$(x)', 'ping') {
  `$r = Test-ThornswoodGateRequest -Line `$l -Verbs `$v
  if (`$r.Ok) { 'OK ' + (`$r.Args -join '|') } else { 'NO' }
}
"@)
    $said = @(& $boxPs -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $probe 2>&1 | ForEach-Object { "$_" })
    Yes 'in a PowerShell 7 of their own, as the broker runs them, the rules give the same words and refusals' (
        ($said -join ';') -eq 'OK -Restart|-Why|a gamemode update;OK -CodeOnly|-NoPause;NO;NO;OK ')
    if (($said -join ';') -ne 'OK -Restart|-Why|a gamemode update;OK -CodeOnly|-NoPause;NO;NO;OK ') { $said | Write-Host }
} finally { Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue }

# What a content build's line is to a release (#10053).
$parts = @('Build-Content -Stations', 'Build-Content -Stations -Branch x', 'Build-Content -Server dev -Queued x', 'Build-Content -Server dev', 'Build-Content -Server main -Hotfix x', 'Get-Logs -Dev', '', 'Build-Content "' | ForEach-Object { Get-ThornswoodGateContentPart $_ })
Yes 'a -Stations line is a trial, a -Queued one a queued merge''s, any other Build-Content a release''s, and nothing else is one' (($parts -join ',') -eq 'trial,trial,queued,release,release,,,')
# A -Limited measurement counted as a release's own build, so it never gave
# way: on 29 Nov 2026 one held Dev's content build for 43 minutes (#7624).
Yes '  a -Limited line is a trial too, and a -Queued one stays a queued merge''s with -Limited beside it' ((@('Build-Content -Limited', 'Build-Content -Server dev -Limited', 'Build-Content -Server main -Limited', 'Build-Content -Limited -Queued x' | ForEach-Object { Get-ThornswoodGateContentPart $_ }) -join ',') -eq 'trial,trial,trial,queued')
$k = 'a' * 64
$asksOf = { param([string]$json, [string[]]$heads = @()) (@(Get-ThornswoodGateReleaseAsks ($json | ConvertFrom-Json) $heads) | ForEach-Object { $_.id }) -join ',' }
Yes 'the asks a release may wait for: the newest for main and the newest hotfix''s, and no queued merge''s while the queue holds none' (
    (& $asksOf ('[{"id":9,"task":"deploy","payload":{"content":"' + $k + '","server":"dev","queued":"x"}},{"id":8,"task":"deploy","payload":{"content":"' + $k + '","server":"dev"}},{"id":7,"task":"deploy","payload":{"content":"' + $k + '","server":"dev"}},{"id":6,"task":"deploy","payload":{"content":"' + $k + '","server":"main","commit":"x","hotfix":true}}]')) -eq '8,6')
Yes '  a payload GitHub hands back as text is read the same' ((& $asksOf ('[{"id":5,"task":"deploy","payload":"{\"content\":\"' + $k + '\",\"server\":\"dev\"}"}]')) -eq '5')
# A merge group waits for its build too (#9130).
$qa = 'a' * 40; $qb = 'b' * 40
$queuedAsks = '[{"id":19,"task":"deploy","payload":{"content":"' + $k + '","server":"dev","queued":"' + $qa + '"}},{"id":18,"task":"deploy","payload":{"content":"' + $k + '","server":"dev","queued":"' + $qb + '"}},{"id":17,"task":"deploy","payload":{"content":"' + $k + '","server":"dev"}},{"id":16,"task":"deploy","payload":{"content":"' + $k + '","server":"dev","queued":"' + $qa + '"}},{"id":15,"task":"deploy","payload":{"content":"short","server":"dev","queued":"' + $qb + '"}}]'
Yes '  and the newest ask of each merge the queue holds, none for a group that left it' ((& $asksOf $queuedAsks @($qa)) -eq '17,19' -and (& $asksOf $queuedAsks @($qa, $qb)) -eq '17,19,18')
$headsOf = { param([string]$json) (@(Get-ThornswoodGateQueueHeads ($json | ConvertFrom-Json))) -join ',' }
Yes 'the queue''s heads are the commits of its branches, and nothing else' ((& $headsOf ('[{"ref":"refs/heads/gh-readonly-queue/main/pr-1-' + $qb + '","object":{"sha":"' + $qa + '"}},{"ref":"refs/heads/main","object":{"sha":"' + $qb + '"}},{"ref":"refs/heads/gh-readonly-queue/main/pr-2-x","object":{"sha":"short"}}]')) -eq $qa -and (& $headsOf '[]') -eq '')
Yes 'a -Queued line names its commit, and no other line does' ((Get-ThornswoodGateQueuedCommit ('Build-Content -Server dev -Queued ' + $qa)) -eq $qa -and (Get-ThornswoodGateQueuedCommit 'Build-Content -Server dev') -eq '' -and (Get-ThornswoodGateQueuedCommit 'Build-Content -Queued x') -eq '' -and (Get-ThornswoodGateQueuedCommit 'Build-Content "') -eq '')
Yes '  and an ask the agent would refuse unbuilt is none, nor is no ask at all' ((& $asksOf '[{"id":4,"task":"deploy","payload":{"content":"short","server":"dev"}}]') -eq '' -and (& $asksOf '[]') -eq '')
# What a trial lets go first, and how the asks it let go are found again (#10833).
Yes 'a release''s build and a held merge''s go before a trial, and a merge''s whose group left, another trial or another verb do not' (
    (@('Build-Content -Server dev', 'Build-Content -Server main -Hotfix x', ('Build-Content -Server dev -Queued ' + $qa), ('Build-Content -Server dev -Queued ' + $qb), 'Build-Content -Stations', 'Build-Content -Limited', 'Get-Logs -Dev' | ForEach-Object { Test-ThornswoodGateGoesBeforeTrial $_ @($qa) }) -join ',') -eq 'True,True,True,False,False,False,False')
$keyOf = { param([string]$json) Get-ThornswoodGateBuildKey ($json | ConvertFrom-Json) }
Yes 'an ask and the line the agent sends for it name the same build' (
    (& $keyOf ('{"id":1,"payload":{"content":"' + $k + '","server":"dev","queued":"' + $qa + '"}}')) -eq (Get-ThornswoodGateLineKey ('Build-Content -Server dev -Queued ' + $qa)) -and
    (& $keyOf ('{"id":2,"payload":{"content":"' + $k + '","server":"dev","hotfix":true,"commit":"' + $qb + '"}}')) -eq (Get-ThornswoodGateLineKey ('Build-Content -Server dev -Hotfix ' + $qb)) -and
    (& $keyOf ('{"id":3,"payload":"{\"content\":\"' + $k + '\",\"server\":\"main\"}"}')) -eq (Get-ThornswoodGateLineKey 'Build-Content -Server main') -and
    (Get-ThornswoodGateLineKey 'Build-Content -Server dev') -ne (Get-ThornswoodGateLineKey 'Build-Content -Server main') -and
    (Get-ThornswoodGateLineKey 'Get-Logs -Dev') -eq '')
$endedOf = { param([string]$json) Test-ThornswoodGateAskEnded ($json | ConvertFrom-Json) }
Yes 'an ask has ended once GitHub says success, failure, error or inactive, and not while it has no status or is taken' (
    (@('[{"state":"success"}]', '[{"state":"failure"}]', '[{"state":"error"}]', '[{"state":"inactive"},{"state":"in_progress"}]', '[]', '[{"state":"in_progress"}]', '[{"state":"queued"}]', '[{"state":"pending"}]' | ForEach-Object { & $endedOf $_ }) -join ',') -eq 'True,True,True,True,False,False,False,False')
# The lanes (#6231): ping and a verb marked onlyReads read; every other verb
# changes, and only the boolean true marks one.
$laneOf = { param($l) (Test-ThornswoodGateRequest -Line $l -Verbs $verbs).Lane }
Yes 'ping and the log and parity reads go to the read lane' ((& $laneOf 'ping') -eq 'read' -and (& $laneOf 'Get-Logs -Dev') -eq 'read' -and (& $laneOf 'Check-ProdParity') -eq 'read')
Yes '  and a deploy, a content build and Update-Gate to the lane that runs one at a time' ((& $laneOf 'Deploy-DevGamemode -Restart') -eq 'change' -and (& $laneOf 'Build-Content') -eq 'change' -and (& $laneOf 'Update-Gate') -eq 'change')
$laneVerbs = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/vps/gate/verbs.json')) | ConvertFrom-Json
$laneVerbs.verbs.'Read-Online' | Add-Member -NotePropertyName onlyReads -NotePropertyValue 'true' -Force
Yes '  and onlyReads as a string marks nothing' ((Test-ThornswoodGateRequest -Line 'Read-Online' -Verbs $laneVerbs).Lane -eq 'change')
# ---- 3. verbs.json against the scripts ---------------------------------------
$never = @('Vps', 'VpsHost', 'User', 'VpsUser', 'Root', 'Task', 'TaskName', 'Data', 'Dist', 'Out', 'PasswordFile', 'Path', 'Script', 'Command', 'Site', 'Gamemode', 'ServerBuild', 'Note', 'DropPlugins', 'AsSystem', 'RunAs', 'Remove', 'RotateKey', 'Password')
# Deploy-Docs -Site is a switch (which part of the site to send), not an address.
foreach ($p in $verbs.verbs.PSObject.Properties) {
    $v = $p.Value
    $path = Join-Path $Repo $v.script
    Yes "$($p.Name): its script $($v.script) is there" (Test-Path -LiteralPath $path)
    if (-not (Test-Path -LiteralPath $path)) { continue }
    $ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$null)
    $takes = @($ast.ParamBlock.Parameters | ForEach-Object { $_.Name.VariablePath.UserPath })
    $isSwitch = @{}
    foreach ($pp in @($ast.ParamBlock.Parameters)) { $isSwitch[$pp.Name.VariablePath.UserPath] = ($pp.StaticType -eq [switch]) }
    # -WhatIf is not in the param block: [CmdletBinding(SupportsShouldProcess = $true)]
    # gives the script it as a switch, so a verb may pass it (#5575, Harden-VPS).
    $should = @($ast.ParamBlock.Attributes | Where-Object { $_.TypeName.Name -eq 'CmdletBinding' } | ForEach-Object { $_.NamedArguments } | Where-Object { $_.ArgumentName -eq 'SupportsShouldProcess' -and ($_.ExpressionOmitted -or $_.Argument.Extent.Text -eq '$true') })
    if ($should.Count -gt 0) { $takes += 'WhatIf'; $isSwitch['WhatIf'] = $true }
    foreach ($q in @($v.params.PSObject.Properties)) {
        Yes "$($p.Name) -$($q.Name): the script takes it" ($takes -contains $q.Name)
        if ($takes -contains $q.Name) { Yes "$($p.Name) -$($q.Name): a switch in the script is a switch at the gate, and a value a value" ($isSwitch[$q.Name] -eq ($q.Value -eq 'switch')) }
        $isSiteSwitch = ($p.Name -eq 'Deploy-Docs' -and $q.Name -eq 'Site')
        Yes "$($p.Name) -$($q.Name): not a host, user, folder, file, task or secret" ($isSiteSwitch -or $never -notcontains $q.Name)
    }
    # A fixed word with no hyphen is the value of the fixed parameter before it,
    # so that one is a value in the script, never a switch (Publish-Server is
    # held to -Channel dev this way, #4987).
    $fixedWords = @($v.fixed | Where-Object { $_ })
    for ($k = 0; $k -lt $fixedWords.Count; $k++) {
        $w = [string]$fixedWords[$k]
        if ($w.StartsWith('-')) { Yes "$($p.Name) fixed $w`: the script takes it" ($takes -contains $w.TrimStart('-')); continue }
        $before = if ($k -gt 0) { ([string]$fixedWords[$k - 1]).TrimStart('-') } else { '' }
        Yes "$($p.Name) fixed value $w`: it follows a fixed parameter that takes a value" ($k -gt 0 -and ([string]$fixedWords[$k - 1]).StartsWith('-') -and $takes -contains $before -and -not $isSwitch[$before])
        Yes "$($p.Name) fixed value $w`: a caller cannot give that parameter again" ($null -eq $v.params.$before)
    }
    if ($v.out) { Yes "$($p.Name) out $($v.out): the script takes it" ($takes -contains ([string]$v.out).TrimStart('-')) }
    Yes "$($p.Name): a timeout of an hour at most, which box-run.yml's job allows" ([int]$v.timeoutMinutes -gt 0 -and [int]$v.timeoutMinutes -le 45)
    # A verb that runs beside a deploy changes nothing: never a live verb,
    # the gate's own, or a script that deploys, installs, releases or builds.
    if ($v.PSObject.Properties['onlyReads']) {
        Yes "$($p.Name): onlyReads is true itself, and the verb is no live verb, no Update-Gate, and no deploy, install, release or build script" (
            $v.onlyReads -is [bool] -and $v.onlyReads -and -not $v.PSObject.Properties['build'] -and $p.Name -cne 'Update-Gate' -and
            [string]$v.script -notmatch '^scripts/(deploy|release|mods)/' -and [string]$v.script -notmatch '/(Install|Deploy|Publish|Set|Start|Stop|Wipe|Reset|Rotate|Delete|Grant|Renew|Send)-')
    }
}

# ---- 4. Gate.ps1 holds no rule and runs nothing ------------------------------
$gate = Text 'scripts/vps/gate/Gate.ps1'
$gateCode = ($gate -replace '(?s)<#.*?#>', '')
Yes 'Gate.ps1 reads SSH_ORIGINAL_COMMAND and nothing else from the caller' ($gateCode.Contains('$env:SSH_ORIGINAL_COMMAND') -and $gateCode -notmatch '\$args|param\(')
Yes '  runs nothing: no Invoke-Expression, no call operator, no Start-Process, no Process' ($gateCode -notmatch 'Invoke-Expression|\biex\b|Start-Process|Diagnostics\.Process|(^|\s)&\s' )
Yes '  and talks to the broker''s pipes by their names, the read lane''s first' ($gateCode.Contains("Ask 'thornswood-gate-read'") -and $gateCode.Contains("Ask 'thornswood-gate'") -and
    $gateCode.IndexOf("Ask 'thornswood-gate-read'") -lt $gateCode.IndexOf("Ask 'thornswood-gate' "))
Yes '  sends the line in base64, so no character in it ends the request' ($gateCode.Contains("'LINE ' + [Convert]::ToBase64String"))
Yes '  loads no module and writes through [Console] (#3059)' ($gateCode -notmatch 'ConvertTo-Json|Import-Module|Write-Host|Write-Output' -and $gateCode.Contains('[Console]::Out'))

# ---- 5. the broker -----------------------------------------------------------
$broker = Text 'scripts/vps/gate/GateBroker.ps1'
$brokerCode = ($broker -replace '(?s)<#.*?#>', '')
$childFn = [regex]::Match($broker, '(?s)function Invoke-Child\(.*?\n\}').Value
Yes 'every child the broker runs writes a STEP line with its exit code and time (#8859)' ($childFn.Contains('$clock = [Diagnostics.Stopwatch]::StartNew()') -and $childFn.Contains("Log ('STEP ' + (Get-ThornswoodGateStepName `$File `$Words) + ' ended ' + `$p.ExitCode + ' after ' + `$clock.ElapsedMilliseconds + ' ms')") -and $childFn.IndexOf('$clock = [Diagnostics.Stopwatch]') -lt $childFn.IndexOf('[Diagnostics.Process]::Start('))
# The pipe keeps other machines out with PIPE_REJECT_REMOTE_CLIENTS and
# denies nothing: a NETWORK deny also shut out thornswood-deploy, whose ssh
# key login is a network logon (30 Oct, the first ping through the gate).
Yes 'the pipe refuses other machines itself (PIPE_REJECT_REMOTE_CLIENTS), and nothing else may take its name first' ($brokerCode -match 'RejectRemote = 0x8' -and $brokerCode -match '\(first \? FirstInstance : 0u\) \| Overlapped, RejectRemote, instances,')
# Its callers in turn (#6242), on both pipes since 13 Dec 2026: the lane
# that takes them makes the next instance before it hands one on;
# tests\test-6242-gate-turns.ps1 runs it.
Yes '  each pipe has an instance for each caller in line, its first made first, the read lane''s too' (
    $brokerCode.Contains('$next = New-GatePipe $PipeName 255 $true') -and $brokerCode.Contains('$next = New-GatePipe $PipeName 255 $false') -and
    $brokerCode.IndexOf('$next = New-GatePipe $PipeName 255 $false') -lt $brokerCode.IndexOf('$InLine.Add(') -and
    $brokerCode.Contains("if (`$Lane -eq 'accept' -or `$Lane -eq 'readaccept')") -and -not $brokerCode.Contains('$pipe = New-GatePipe $PipeName'))
Yes '  and its access list denies nothing, NETWORK above all' ($brokerCode -notmatch 'AccessControlType\]::Deny' -and $brokerCode -notmatch "'S-1-5-2'")
Yes '  and allows SYSTEM and the deploy account alone' (
    $brokerCode.Contains("SecurityIdentifier('S-1-5-18')") -and $brokerCode.Contains('[string]$Cfg.deploySid') -and
    @([regex]::Matches($brokerCode, 'AccessControlType\]::Allow')).Count -eq 3 -and
    # The third: the broker's own account, when that is not SYSTEM, so it can
    # make the next instance (#6242); on the box it is SYSTEM, so none.
    $brokerCode.Contains("if (`$self.Value -ne 'S-1-5-18') { `$sec.AddAccessRule((New-Object IO.Pipes.PipeAccessRule(`$self, [IO.Pipes.PipeAccessRights]::FullControl"))
$pipeBlock = [regex]::Match($broker, "(?s)\`$GatePipeCode = @'.*?\nfunction New-GatePipe.*?\n\}\r?\n").Value
Yes '  and the pipe is made in one block a harness can run' ($pipeBlock.Length -gt 0)
if (-not $OnWindows) {
    Write-Host 'SKIP  the pipe itself: a named pipe with an access list of Windows accounts is something only Windows has'
} else {
    # In PowerShell 7, as the broker runs it (#5356): the pipe made for this
    # account, a line through it, its access list read back, and its name
    # refused to a second maker while the first holds it.
    $pipeProbe = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-pipe-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
    $pipeRun = @'
$name = 'tw-2841-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$server = New-GatePipe $name
try {
    $wait = $server.BeginWaitForConnection($null, $null)
    $client = New-Object IO.Pipes.NamedPipeClientStream('.', $name, [IO.Pipes.PipeDirection]::InOut)
    $client.Connect(5000)
    if (-not $wait.AsyncWaitHandle.WaitOne(5000)) { 'NO CONNECTION'; exit 1 }
    $server.EndWaitForConnection($wait)
    $w = New-Object IO.StreamWriter($client)
    $w.AutoFlush = $true
    $w.WriteLine('LINE x')
    'GOT ' + (New-Object IO.StreamReader($server)).ReadLine()
    # An extension method in .NET, which PowerShell 7 calls by its class.
    $rules = @([IO.Pipes.PipesAclExtensions]::GetAccessControl($server).GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]))
    'DENY ' + @($rules | Where-Object { $_.AccessControlType -eq 'Deny' }).Count
    'ALLOW ' + ((@($rules | ForEach-Object { $_.IdentityReference.Value }) | Sort-Object -Unique) -join ',')
    $second = $null
    try { $second = New-GatePipe $name; 'SECOND MADE' } catch { 'SECOND REFUSED' } finally { if ($second) { $second.Dispose() } }
    $client.Dispose()
} finally { $server.Dispose() }
'@
    try {
        $head = "`$ErrorActionPreference = 'Stop'`r`n`$Cfg = @{ deploySid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value }`r`n"
        [IO.File]::WriteAllText($pipeProbe, $head + $pipeBlock + $pipeRun)
        $said = @(& $boxPs -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $pipeProbe 2>&1 | ForEach-Object { "$_" })
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $want = @('GOT LINE x', 'DENY 0', ('ALLOW ' + ((@('S-1-5-18', $me) | Sort-Object -Unique) -join ',')), 'SECOND REFUSED')
        Yes 'in PowerShell 7, as the broker runs it, the pipe takes its account''s line, denies nothing, allows SYSTEM and that account, and holds its name' (($said -join ';') -eq ($want -join ';'))
        if (($said -join ';') -ne ($want -join ';')) { $said | Write-Host }
    } finally { Remove-Item -LiteralPath $pipeProbe -Force -ErrorAction SilentlyContinue }
}
Yes 'the broker puts the pinned GitHub CLI first on the verbs'' PATH' ($brokerCode.Contains("`$env:PATH = (Split-Path -Parent ([string]`$Cfg.gh)) + ';' + `$env:PATH"))
# Patrick's A, 30 Oct 2026: the verbs are main's own verbs.json, read from
# the checkout the broker has just fetched, so a merged verb needs no install.
# The line's shape is still checked before git is asked anything.
$shaped = $brokerCode.IndexOf('Split-ThornswoodGateLine $line')
$tested = $brokerCode.IndexOf('Test-ThornswoodGateRequest -Line $line')
Yes 'a line''s shape is checked before git is asked anything' ($shaped -gt 0 -and $shaped -lt $brokerCode.IndexOf('$commit = Update-Main'))
Yes 'every line goes through the rules after the fetch and before anything runs' ($tested -gt $brokerCode.IndexOf('$commit = Update-Main') -and $tested -lt $brokerCode.IndexOf('Invoke-Child ([string]$Cfg.pwsh)'))
Yes '  and the rules are main''s verbs.json at the fetched commit, never anything sent or installed' ($brokerCode.Contains("`$verbsAt = Join-Path `$Repo 'scripts\vps\gate\verbs.json'") -and
    $brokerCode.Contains("Save-CommitFile `$commit 'scripts/vps/gate/verbs.json' `$verbsAt") -and
    $brokerCode.Contains('Read-ThornswoodGateVerbs $verbsAt') -and -not $brokerCode.Contains("Read-ThornswoodGateVerbs (Join-Path `$Root 'verbs.json')"))
# #8859: a line the read lane hands to the change lane runs from that lane's
# checkout, so the read lane reads verbs.json straight from the fetched commit
# and checks out only for a verb it runs itself, at that same commit.
$handed = $brokerCode.IndexOf("Send ('@CHANGE '")
$readSet = $brokerCode.IndexOf('Set-Checkout $commit', $handed)
Yes '  the read lane checks out only after it has kept the line, and at the commit it read the verbs from' (
    $brokerCode.IndexOf("`$verbsAt = Join-Path `$run 'verbs.json'") -gt 0 -and
    $brokerCode.IndexOf("`$verbsAt = Join-Path `$run 'verbs.json'") -lt $handed -and
    $brokerCode.IndexOf("elseif (-not (Set-Checkout `$commit))") -lt $handed -and
    $readSet -gt $handed -and $readSet -lt $brokerCode.IndexOf('$named = Get-ThornswoodGateNamedCommit $req'))
Yes '  and the installer no longer puts a verbs.json beside the broker, and takes an old one away' (
    (Text 'scripts/deploy/Install-Gate.ps1') -notmatch "\$Files = @\([^)]*verbs\.json" -and (Text 'scripts/deploy/Install-Gate.ps1').Contains('Remove-Item -LiteralPath (Join-Path `$root ''verbs.json'') -Force'))
Yes 'what runs is the tip of main: fetched into origin/main and checked out from it' (
    $brokerCode.Contains("'+refs/heads/main:refs/remotes/origin/main'") -and $brokerCode.Contains("'rev-parse', 'refs/remotes/origin/main'") -and
    $brokerCode.Contains("'--detach', `$Commit") -and $brokerCode.Contains("'clean', '-ffdxq'"))
Yes '  with the checkout''s origin set to gate.json''s remote first, and each fetched submodule pointed at main''s .gitmodules before it moves (#5184)' (
    $brokerCode.Contains("'remote', 'set-url', 'origin', ([string]`$Cfg.remote)") -and
    $brokerCode.IndexOf("'remote', 'set-url', 'origin'") -lt $brokerCode.IndexOf("'fetch', '--quiet'") -and
    $brokerCode.Contains("'submodule', 'sync', '--quiet'") -and
    $brokerCode.IndexOf("'submodule', 'sync'") -gt $brokerCode.IndexOf("'--detach', `$Commit") -and
    $brokerCode.IndexOf("'submodule', 'sync'") -lt $brokerCode.IndexOf("'submodule', 'update'"))
Yes '  and each fetched submodule is brought to main''s pin after the checkout, never left at the old one' (
    $brokerCode.Contains("'submodule', 'update', '--checkout', '--force', '--depth', '1'") -and -not $brokerCode.Contains("'submodule', 'update', '--init'") -and
    $brokerCode.IndexOf("'submodule', 'update'") -gt $brokerCode.IndexOf("'--detach', `$Commit"))
Yes '  and both submodule steps run only when the checkout has a fetched submodule, whose url is in its own config (#8859)' (
    $brokerCode.Contains("'config', '--local', '--get-regexp', '^submodule\..*\.url$'") -and
    $brokerCode.IndexOf("'config', '--local', '--get-regexp'") -lt $brokerCode.IndexOf("'submodule', 'sync'"))
# The same steps, run with git on a checkout whose submodule main moved
# (31 Oct: the gate's engine\skymp stayed at b21c4eb9 when main pinned
# befb8364, and every verb's freshness check refused the checkout).
$gitExe = (Get-Command git -ErrorAction SilentlyContinue)
if (-not $gitExe) { Write-Host 'SKIP: the submodule move needs git' -ForegroundColor Yellow } else {
    $sm = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-sub-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Path $sm -Force | Out-Null
    $moveTrace = $null
    function SmGit([string]$dir) {
        $a = @('-c', 'protocol.file.allow=always', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-C', $dir) + $args
        $o = & git @a 2>&1
        $result = [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($o | ForEach-Object { [string]$_ }) }
        if ($null -ne $moveTrace) {
            $where = [IO.Path]::GetRelativePath($sm, $dir)
            $line = "      $where`: git $($args -join ' ') ended $($result.Code): $($result.Out -join ' | ')"
            $moveTrace.Add($line.Replace($sm, '<scratch>').Replace($sm.Replace('\', '/'), '<scratch>'))
        }
        return $result
    }
    try {
        $fork = Join-Path $sm 'fork'; $up = Join-Path $sm 'up'
        New-Item -ItemType Directory -Path $fork, $up -Force | Out-Null
        [void](SmGit $fork init -q); [void](SmGit $fork config uploadpack.allowAnySHA1InWant true)
        Set-Content -LiteralPath (Join-Path $fork 'a.txt') -Value 'one'; [void](SmGit $fork add -A); [void](SmGit $fork commit -qm one)
        $pinA = ((SmGit $fork rev-parse HEAD).Out -join '').Trim()
        [void](SmGit $up init -q); [void](SmGit $up submodule add -q $fork engine/skymp); [void](SmGit $up commit -qm pinA)
        $gate = Join-Path $sm 'gate'
        [void](SmGit $sm clone -q --depth 1 --no-tags --branch main ('file://' + $up.Replace('\', '/')) $gate)
        [void](SmGit $gate submodule update --init --depth 1)
        Set-Content -LiteralPath (Join-Path $fork 'a.txt') -Value 'two'; [void](SmGit $fork commit -qam two)
        $pinB = ((SmGit $fork rev-parse HEAD).Out -join '').Trim()
        [void](SmGit (Join-Path $up 'engine/skymp') fetch -q origin); [void](SmGit (Join-Path $up 'engine/skymp') checkout -q $pinB)
        [void](SmGit $up add engine/skymp); [void](SmGit $up commit -qm pinB)
        $steps = @(
            @('fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'),
            @('checkout', '--quiet', '--force', '--detach', 'refs/remotes/origin/main'),
            @('clean', '-ffdxq'))
        foreach ($st in $steps) { [void](SmGit $gate @st) }
        $before = ((SmGit (Join-Path $gate 'engine/skymp') rev-parse HEAD).Out -join '').Trim()
        Yes '  (without the move, the submodule stays at the old pin, as the gate''s did)' ($before -eq $pinA -and $pinA -ne $pinB)
        $r = SmGit $gate submodule update --checkout --force --depth 1
        $after = ((SmGit (Join-Path $gate 'engine/skymp') rev-parse HEAD).Out -join '').Trim()
        $status = (SmGit $gate status --porcelain).Out -join ' '
        Yes '  the move takes the fetched submodule to the new pin, and leaves no change behind' ($r.Code -eq 0 -and $after -eq $pinB -and -not $status.Trim())
        # The fork moves (#5184): main's .gitmodules names its new address, and
        # sync points the fetched submodule there before it is moved.
        $moved = Join-Path $sm 'moved-fork'
        # Read a missing ref in a scratch repo, then a real one. A later
        # success must not lose the earlier command's exit code or output.
        $moveTrace = [Collections.Generic.List[string]]::new()
        $missingRef = SmGit $fork rev-parse --verify refs/heads/missing-5438
        $presentRef = SmGit $fork rev-parse --verify HEAD
        Yes '  the moved-fork log keeps the failed Git command and its output beside a later success' (
            $missingRef.Code -ne 0 -and $presentRef.Code -eq 0 -and $missingRef.Out.Count -gt 0 -and
            $moveTrace.Count -eq 2 -and
            $moveTrace[0].Contains("rev-parse --verify refs/heads/missing-5438 ended $($missingRef.Code): $($missingRef.Out -join ' | ')") -and
            $moveTrace[1].Contains("rev-parse --verify HEAD ended 0: $pinB"))
        $moveTrace.Clear()
        # What the copy carried that git was holding, and what git was still
        # running then, for the failure lines below (#5438).
        $held = @(Get-ChildItem -LiteralPath $fork -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*.lock' -or $_.Name -eq 'gc.pid' } | ForEach-Object { $_.FullName.Substring($fork.Length) })
        $running = @(Get-Process git -ErrorAction SilentlyContinue).Count
        $copyNote = 'lock files ' + $(if ($held.Count) { $held -join ', ' } else { 'none' }) + '; git processes running ' + $running
        Copy-Item -LiteralPath $fork -Destination $moved -Recurse
        Set-Content -LiteralPath (Join-Path $moved 'a.txt') -Value 'three'; [void](SmGit $moved commit -qam three)
        $pinC = ((SmGit $moved rev-parse HEAD).Out -join '').Trim()
        [void](SmGit $up config -f .gitmodules submodule.engine/skymp.url $moved)
        [void](SmGit $up submodule sync -q); [void](SmGit (Join-Path $up 'engine/skymp') fetch -q origin); [void](SmGit (Join-Path $up 'engine/skymp') checkout -q $pinC)
        [void](SmGit $up add .gitmodules engine/skymp); [void](SmGit $up commit -qm moved)
        foreach ($st in $steps) { [void](SmGit $gate @st) }
        $sync = SmGit $gate submodule sync --quiet
        $r3 = SmGit $gate submodule update --checkout --force --depth 1
        $url = ((SmGit (Join-Path $gate 'engine/skymp') remote get-url origin).Out -join '').Trim()
        $at = ((SmGit (Join-Path $gate 'engine/skymp') rev-parse HEAD).Out -join '').Trim()
        $movedOk = ($pinC -ne $pinB -and $sync.Code -eq 0 -and $r3.Code -eq 0 -and $url -eq $moved -and $at -eq $pinC)
        Yes '  a fork that moved is fetched from its new address, at the new pin' $movedOk
        # Keep the five comparisons and show the commands in order, including
        # setup and read results that the final values alone cannot explain.
        if (-not $movedOk) {
            Write-Host ('      the moved fork''s commit: ' + $pinC + ' (the old pin ' + $pinB + ')')
            Write-Host ('      the copy: ' + $copyNote)
            Write-Host ('      wanted origin: <scratch>/moved-fork; wanted HEAD: ' + $pinC)
            foreach ($line in $moveTrace) { Write-Host $line }
        }
        $moveTrace = $null
        $bare = Join-Path $sm 'gate2'
        [void](SmGit $sm clone -q --depth 1 --no-tags --branch main ('file://' + $up.Replace('\', '/')) $bare)
        $r2 = SmGit $bare submodule update --checkout --force --depth 1
        Yes '  and a submodule never fetched stays unfetched' ($r2.Code -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $bare 'engine/skymp/a.txt')))
        # The broker's question for whether there is a submodule to move: yes
        # in the checkout that fetched one, no in the one that never did.
        $hasGate = SmGit $gate config --local --get-regexp '^submodule\..*\.url$'
        $hasBare = SmGit $bare config --local --get-regexp '^submodule\..*\.url$'
        Yes '  a checkout with a fetched submodule is asked to move it, and one with none skips both steps' ($hasGate.Code -eq 0 -and $hasBare.Code -ne 0)
    } finally { Remove-Item -LiteralPath $sm -Recurse -Force -ErrorAction SilentlyContinue }
}
$heldAt = 'if ($named -and $named -cne $commit)'
Yes 'a live verb runs from the build it named, and any other from the commit its -Commit names, checked after the fetch and before the verb runs (#5620)' (
    $brokerCode.Contains('$named = Get-ThornswoodGateNamedCommit $req') -and $brokerCode.Contains($heldAt) -and
    $brokerCode.IndexOf($heldAt) -gt $brokerCode.IndexOf('$commit = Update-Main') -and
    $brokerCode.IndexOf($heldAt) -lt $brokerCode.IndexOf('Invoke-Child ([string]$Cfg.pwsh)'))
# Ops #379: main moved between Patrick's answer and the run, twice on 15 Nov.
# The checkout goes back to the named commit only when it is on main, and the
# line is held again to that commit's own verbs.json.
$useNamed = $brokerCode.Substring($brokerCode.IndexOf('function Use-NamedBuild'))
$useNamed = $useNamed.Substring(0, $useNamed.IndexOf("`n}") + 2)
Yes '  when main moved on, the named commit must be an ancestor of main before anything is checked out' ($useNamed.IndexOf("'merge-base', '--is-ancestor', `$Build, 'refs/remotes/origin/main'") -gt 0 -and
    $useNamed.IndexOf("'merge-base', '--is-ancestor'") -lt $useNamed.IndexOf('Set-Checkout $Build'))
Yes '  and a commit not on main is refused, with nothing run' ($brokerCode -match "if \(-not \(Use-NamedBuild \`$named\)\) \{ Send \('@REFUSED")
Yes '  and the line is held again to the named commit''s verbs.json, still naming that commit there' ($brokerCode -match '\$commit = \$named\s+try \{ \$req = Test-ThornswoodGateRequest' -and $brokerCode.Contains('if ((Get-ThornswoodGateNamedCommit $req) -cne $commit) { Send (''@REFUSED the line at '''))
$setCheckout = $brokerCode.Substring($brokerCode.IndexOf('function Set-Checkout'))
$setCheckout = $setCheckout.Substring(0, $setCheckout.IndexOf("`n}") + 2)
Yes '  and the checkout it ran from is the named commit, read back' ($useNamed.Contains('if (-not (Set-Checkout $Build)) { return '''' }') -and $setCheckout.Contains("(`$o.Out -join '') -ceq `$Commit"))
Yes 'the script is the verb''s from verbs.json, under the checkout' ($brokerCode.Contains('Join-Path $Repo ($req.Script.Replace(''/'', ''\'')'))
Yes 'the program starts with no shell, and nothing on its input' ($brokerCode.Contains('$si.UseShellExecute = $false') -and $brokerCode.Contains('$p.StandardInput.Close()') -and $brokerCode -notmatch 'Invoke-Expression|\biex\b|cmd(\.exe)? /c')
Yes 'a run past its time is ended with everything it started' ($brokerCode.Contains('taskkill.exe" @(''/T'', ''/F'', ''/PID'''))
Yes 'git reads with the deploy key and pinned host keys only' ($brokerCode.Contains('-F none -i') -and $brokerCode.Contains('StrictHostKeyChecking=yes') -and $brokerCode.Contains('github_known_hosts'))
Yes 'every request is logged, refusals too' ($brokerCode.Contains("Log ('REFUSED [") -and $brokerCode.Contains("Log ('START ") -and $brokerCode.Contains("Log ('END "))
# The two lanes (#6231).
Yes 'the read lane has a pipe and a checkout of its own, and takes its callers from its own line' ($brokerCode.Contains("'repo-read'") -and $brokerCode.Contains("'thornswood-gate-read'") -and $brokerCode.Contains('$Shared.ReadLine.TryTake([ref]$turn, 1000)') -and
    $brokerCode.Contains(".AddParameter('Lane', 'readaccept')"))
Yes '  and is started by the change lane in a runspace of its process, on this same file, with the pipe''s type made first' (
    $brokerCode.Contains(".AddCommand(`$PSCommandPath).AddParameter('Root', `$Root).AddParameter('Lane', 'read')") -and
    $brokerCode -match 'Add-Type -TypeDefinition \$GatePipeCode \}\r?\n\$readState')
$handOn = $brokerCode.IndexOf("if (`$Lane -eq 'read' -and `$req.Lane -ne 'read')")
Yes '  and runs only what main''s verbs.json marks onlyReads: anything else is handed on after the rules, before any script runs' (
    $handOn -gt $brokerCode.IndexOf('Test-ThornswoodGateRequest -Line $line') -and $handOn -lt $brokerCode.IndexOf('Invoke-Child ([string]$Cfg.pwsh)') -and
    $brokerCode.Contains("Send ('@CHANGE ' + [string]`$Shared.Holds)"))
Yes 'a ping says what the lane that runs one verb at a time runs, which that lane sets at its start and clears at its end' (
    $brokerCode.Contains("Send ('| GATE RUNS '") -and $brokerCode.Contains("if (`$Lane -eq 'change') { `$Shared.Holds = `$holding }") -and $brokerCode.Contains("`$Shared.Holds = ''"))
Yes 'both lanes write gate.log under one lock' ($brokerCode.Contains('[Threading.Monitor]::Enter($Shared.LogLock)') -and $brokerCode.Contains('[Threading.Monitor]::Exit($Shared.LogLock)'))
Yes 'at a hand over the read lane opens its pipe no more and ends its read before the broker ends' (
    $brokerCode.IndexOf('$Shared.Stop = $true') -gt $brokerCode.IndexOf("Log ('BROKER handing over") -and
    $brokerCode.Contains('while (-not $Shared.Stop)') -and $brokerCode.Contains('$readRun.AsyncWaitHandle.WaitOne('))

# ---- 6. the installer ----------------------------------------------------------
$inst = Text 'scripts/deploy/Install-Gate.ps1'
$du = [regex]::Match($inst, "(?m)^\`$DeployUser\s*=\s*'([^']+)'").Groups[1].Value
Yes "the account's name fits the 20 characters a local account may have (found '$du')" ($du.Length -ge 1 -and $du.Length -le 20)
Yes 'the account is made in no group, and taken out of any it is in' ($inst.Contains('New-LocalUser -Name `$user') -and $inst.Contains('Remove-LocalGroupMember') -and $inst -notmatch 'Add-LocalGroupMember')
Yes 'its .ssh and authorized_keys: only SYSTEM and Administrators change them, it reads them' (
    $inst.Contains('foreach (`$s in ''S-1-5-18'', ''S-1-5-32-544'')') -and $inst.Contains('SecurityIdentifier(`$sid)), ''ReadAndExecute''') -and $inst.Contains('SetAccessRuleProtection(`$true, `$false)'))
Yes 'it may read Gate.ps1, and no other file of the gate is given to it' (@([regex]::Matches($inst, [regex]::Escape('SecurityIdentifier(`$sid)), ''ReadAndExecute'''))).Count -eq 2 -and $inst.Contains('`$gate = Join-Path `$root ''Gate.ps1'''))
Yes 'the gate''s folder is locked to SYSTEM and Administrators' ($inst.Contains('Lock-ThornswoodFolder -Path `$root -Only'))
Yes 'the files go up from HEAD, and uncommitted changes stop it' ($inst.Contains("'cat-file', 'blob', `"HEAD:`$f`"") -and $inst.Contains('status --porcelain -- $Files'))
Yes 'the GitHub key goes on read only' ($inst.Contains('read_only = $true') -and $inst -notmatch 'read_only = \$false')
Yes 'the gate''s admin key is taken only from 127.0.0.1' ($inst.Contains('`$want = ''from="127.0.0.1" '' + `$bare + '' thornswood-gate'''))
Yes 'the box''s host keys are held to vps.json''s pins' ($inst.Contains('Get-ThornswoodVpsHostKeys') -and $inst.Contains('`$pins -contains `$fp'))
Yes 'the task runs the installed broker, not anything in the checkout' ($inst.Contains('(Join-Path `$root ''GateBroker.ps1'')'))

# The box's host keys are fingerprinted in the script, never by ssh-keygen -l:
# on 29 Oct the box's OpenSSH refused its old DSA key file, and what it wrote
# to stderr stopped the install under 'Stop' in Windows PowerShell 5.1. The
# block runs here against a folder holding GitHub's published ed25519 host key
# (SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU), a DSA key and a file
# that is not a key.
Yes 'no ssh-keygen -l on the box' ($inst -notmatch 'keygen\s+-l')
Yes 'ssh-keygen''s stderr cannot stop the key making before the second way is tried' ([regex]::Match($inst, '(?s)function New-GateKey.*?\n\}').Value -match "ErrorActionPreference = 'Continue'")
$hostBlock = [regex]::Match($inst, "(?s)# ---- the box's own host keys.*?(?=\nif \(-not ``\`$lines\.Count\))").Value
Yes 'the host key block is found' ($hostBlock.Length -gt 0)
$keysDir = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-keys-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path (Join-Path $keysDir 'ssh') -Force | Out-Null
try {
    [IO.File]::WriteAllText((Join-Path $keysDir 'ssh/ssh_host_ed25519_key.pub'), "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl root@box`n")
    [IO.File]::WriteAllText((Join-Path $keysDir 'ssh/ssh_host_dsa_key.pub'), "ssh-dss AAAAB3NzaC1kc3MAAACBAP1/U4EddRIpUt9KnC7s5Of2EbdSPO9EAMMeP4C2USZpRV1AIlH7WT2NWPq/xfW6MPbLm1Vs14E7gB00b/JmYLdrmVClpJ+f6AR7ECLCT7up1/63xhv4O1fnxqimFQ8E+4P208UewwI1VBNaFpEy9nXzrith1yrv8iIDGZ3RSAHHAAAAFQCXYFCPFSMLzLKSuYKi64QL8Fgc9QAAAIEA9+GghdabPd7LvKtcNrhXuXmUr7v6OuqC+VdMCz0HgmdRWVeOutRZT+ZxBxCBgLRJFnEj6EwoFhO3zwkyjMim4TwWeotUfI0o4KOuHiuzpnWRbqN/C/ohNWLx+2J6ASQ7zKTxvqhRkImog9/hWuWfBpKLZl6Ae1UlZAFMO/7PSSo= root@box`n")
    [IO.File]::WriteAllText((Join-Path $keysDir 'ssh/ssh_host_bad_key.pub'), "not a key`n")
    $run = $hostBlock.Replace('`$', '$').Replace('@($pinned)', "@('SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU')").Replace('$Address', '192.0.2.1') + "`n" + '$lines'
    $oldPd = $env:ProgramData; $env:ProgramData = $keysDir
    $ErrorActionPreference = 'Stop'
    $got = @(& ([scriptblock]::Create($run)))
    $env:ProgramData = $oldPd
    Yes "the pinned ed25519 key is found by its fingerprint, past a DSA key and a file that is not a key (got $($got.Count))" ($got.Count -eq 1 -and $got[0] -eq '192.0.2.1 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl')
}
catch { $env:ProgramData = $oldPd; Yes ('the host key block runs: ' + $_.Exception.Message) $false }
finally { Remove-Item -LiteralPath $keysDir -Recurse -Force -ErrorAction SilentlyContinue }

# Every short program whose stderr the broker reads goes through Invoke-Short,
# which holds 'Continue' for itself, so a line on stderr never stops it.
$bk = Text 'scripts/vps/gate/GateBroker.ps1'
$shortFn = [regex]::Match($bk, '(?s)function Invoke-Short.*?\n\}').Value
Yes 'the broker''s short programs run with stderr unable to stop it' ($shortFn -match "ErrorActionPreference = 'Continue'" -and @([regex]::Matches($bk, '2>&1')).Count -eq 1 -and $bk -notmatch '2>\$null')

# ---- 7. Grant-BoxAccess -Deploy ------------------------------------------------
Invoke-Expression (Import-Functions 'scripts/vps/Grant-BoxAccess.ps1' @('Get-BoxKeyLine', 'Read-BoxKeyLine'))
$GateScript = 'C:\Thornswood-Gate\Gate.ps1'
$SayStaff = 'C:\Thornswood-Watch\say-staff.ps1'
$bare = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKk0ZXN0a2V5Zm9ydGhlZ2F0ZXRlc3QwMDAwMDAwMDAw'
$line = Get-BoxKeyLine $bare 'desk' $false $true
Yes 'a deploy key''s line: from the box only, restricted, forced to Gate.ps1' ($line -eq ('from="127.0.0.1",restrict,command="pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -File C:\Thornswood-Gate\Gate.ps1" ' + $bare + ' thornswood-desk'))
$parts = Read-BoxKeyLine $line
Yes '  and its reader sees the bridge and the gate in it, and no notices command' ($parts.Bridge -and $parts.Gate -and -not $parts.Notices -and $parts.Key -eq $bare)
Yes 'a plain key''s line is unchanged' ((Get-BoxKeyLine $bare 'one' $false) -eq ('from="127.0.0.1" ' + $bare + ' thornswood-one'))
Yes 'a notices key''s line is forced to say-staff.ps1 through pwsh' ((Get-BoxKeyLine $bare 'claude' $true) -like 'from="127.0.0.1",restrict,command="pwsh * -File C:\Thornswood-Watch\say-staff.ps1 -From claude" *')
$grant = Text 'scripts/vps/Grant-BoxAccess.ps1'
Yes 'a deploy key goes into the gate account''s authorized_keys, and stops without the account' ($grant.Contains("Run scripts\deploy\Install-Gate.ps1 first") -and $grant.Contains("ProfileImagePath '.ssh\authorized_keys'"))
Yes 'its proof needs a refused command and GATE READY' ($grant.Contains("@('echo THORNSWOOD_OK', 'ping')") -and $grant.Contains("'^\| GATE READY'") -and $grant.Contains('($NoticesOnly -or $Deploy) -and @($proof | Where-Object { $_ -match ''THORNSWOOD_OK'' }).Count'))
Yes 'it goes into DESK_KEY_B64 of a main-only environment' ($grant.Contains("`$SecretName = 'DESK_KEY_B64'") -and $grant.Contains('gh secret set $SecretName --env $ToEnvironment'))

# ShipAccess.ps1 against a stand-in ship-access.js, run by the real node.
if (Get-Command node -ErrorAction SilentlyContinue) {
    . (Join-Path $Repo 'scripts/vps/admin/ShipAccess.ps1')
    $fake = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-access-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path ([IO.Path]::Combine($fake, 'scripts', 'vps', 'admin')) -Force | Out-Null
    [IO.File]::WriteAllText([IO.Path]::Combine($fake, 'scripts', 'vps', 'admin', 'ship-access.js'), @'
const c = process.env.TW_FAKE_ACCESS;
if (c === 'long') { process.stdout.write('ghs_' + 'A1.b-'.repeat(60) + '\n'); }
else if (c === 'refused') { process.stderr.write('ship-access: GitHub gave the App no token (HTTP 403: no)\n'); process.exitCode = 1; }
else if (c === 'silent') { process.exitCode = 3; }
else if (c === 'nothing') { }
'@)
    function Try-Access([string]$case) {
        $env:TW_FAKE_ACCESS = $case
        try { return @{ Token = (Get-ThornswoodShipAccess -Repo $fake -AdminState $fake); Why = '' } }
        catch { return @{ Token = $null; Why = $_.Exception.Message } }
        finally { Remove-Item -LiteralPath Env:\TW_FAKE_ACCESS -ErrorAction SilentlyContinue }
    }
    $r = Try-Access 'long'
    Yes 'ShipAccess.ps1 takes the token by the stream it comes on, whatever its shape' ($r.Token -eq ('ghs_' + ('A1.b-' * 60)))
    $r = Try-Access 'refused'
    Yes '  a refusal throws with the exit code and what ship-access.js said' (-not $r.Token -and $r.Why -match '^ship-access\.js ended 1: ship-access: GitHub gave the App no token')
    $r = Try-Access 'silent'
    Yes '  an exit with nothing said throws saying so' ($r.Why -eq 'ship-access.js ended 3 and said nothing')
    $r = Try-Access 'nothing'
    Yes '  and an exit 0 with no token throws saying how many lines came' ($r.Why -match '^ship-access\.js ended 0 but printed 0 line')
    Remove-Item -LiteralPath $fake -Recurse -Force -ErrorAction SilentlyContinue
} else { Write-Host 'SKIP  ShipAccess.ps1 against a stand-in: there is no node here' }

# ---- 8. box-run.yml, in the ops repository (#4013) ---------------------------
Yes 'box-run.yml is not in this repository, which has no VPS runner once public' (-not (Test-Path -LiteralPath ([IO.Path]::Combine($Repo, '.github', 'workflows', 'box-run.yml'))))
$br = Text 'scripts/vps/Box-Run.ps1'
Yes '  Box-Run.ps1 starts it in the private ops repository, where the runners are registered' ($br.Contains("[string]`$GitHubRepo = 'ThornswoodRP/Thornswood-Ops'") -and $br.Contains("`$Workflow = 'box-run.yml'"))

# A live line needs the id of the report page card Patrick answered (#4989,
# 22 Dec 2026): box-run.yml refuses one without it, so Box-Run.ps1 refuses it
# before anything starts, and hands the id over. Checked against a stand-in
# gh that records what it is asked to start (global, since the stand-in
# runs in Box-Run.ps1's own script scope).
$global:twStarted = New-Object System.Collections.Generic.List[string]
$global:twSent = ''
function gh {
    $global:LASTEXITCODE = 0
    if ("$args" -match '^api -X POST repos/(\S+)/actions/workflows/(\S+)/dispatches') {
        $global:twStarted.Add($Matches[1] + ' ' + $Matches[2])
        $global:twSent = $input | Out-String
        return '{"workflow_run_id":77,"html_url":"https://github.com/o/r/actions/runs/77"}'
    }
    $global:LASTEXITCODE = 1; return 'HTTP 404'
}
$oldScratch = $env:THORNSWOOD_SCRATCH_ROOT
$env:THORNSWOOD_SCRATCH_ROOT = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-live-' + [Guid]::NewGuid().ToString('N'))
$liveVerbs = @((Read-ThornswoodGateVerbs (Join-Path $Repo 'scripts/vps/gate/verbs.json')).verbs.PSObject.Properties | Where-Object { $_.Value.PSObject.Properties['build'] -and $_.Value.build -eq $true } | ForEach-Object { $_.Name })
Yes "  main's verbs.json has live verbs ($($liveVerbs -join ', '))" ($liveVerbs.Count -ge 1)
foreach ($v in $liveVerbs) {
    $said = @(& (Join-Path $Repo 'scripts/vps/Box-Run.ps1') -Line ($v + ' -Build ' + ('a' * 40)) *>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE
    Yes "  a $v line with no answer is refused here, nothing starts, and it says to ask on the report page" ($code -eq 1 -and $global:twStarted.Count -eq 0 -and ($said -join ' ') -match 'Ask him on the report page')
}
foreach ($bad in @('yes', 'q-', 'Q-7482-MAIN', "q-one`nq-two")) {
    & (Join-Path $Repo 'scripts/vps/Box-Run.ps1') -Line ($liveVerbs[0] + ' -Build ' + ('a' * 40)) -Answer $bad *>&1 | Out-Null
    Yes "  and one whose answer is no card's id starts nothing ($($bad -replace "`n", ' '))" ($LASTEXITCODE -eq 1 -and $global:twStarted.Count -eq 0)
}
& (Join-Path $Repo 'scripts/vps/Box-Run.ps1') -Line 'ping' -Answer 'q-7482-main-npcs' *>&1 | Out-Null
Yes '  an answer on a line that needs none is refused, so a mistyped line is seen' ($LASTEXITCODE -eq 1 -and $global:twStarted.Count -eq 0)
& (Join-Path $Repo 'scripts/vps/Box-Run.ps1') -Line ($liveVerbs[0] + ' -Build ' + ('a' * 40)) -Answer 'q-7482-main-npcs' *>&1 | Out-Null
Yes '  a live line with a card''s id starts box-run.yml once and hands it the id' ($global:twStarted.Count -eq 1 -and $global:twSent -match 'q-7482-main-npcs')
$global:twStarted.Clear(); $global:twSent = ''
$said = @(& (Join-Path $Repo 'scripts/vps/Box-Run.ps1') -Line 'ping' *>&1 | ForEach-Object { "$_" })
Yes '  and a line that names no build goes to box-run.yml in the ops repository' ($global:twStarted.Count -eq 1 -and $global:twStarted[0] -eq 'ThornswoodRP/Thornswood-Ops box-run.yml')
Remove-Item -LiteralPath function:\gh
Remove-Item -LiteralPath $env:THORNSWOOD_SCRATCH_ROOT -Recurse -Force -ErrorAction SilentlyContinue
$env:THORNSWOOD_SCRATCH_ROOT = $oldScratch
Remove-Variable -Name twStarted, twSent -Scope Global

# ---- 9. the seal, and the ssh it uses -------------------------------------------
. (Join-Path $Repo 'scripts/ops/Sealed.ps1')
$rsa = [Security.Cryptography.RSA]::Create(3072)
$other = [Security.Cryptography.RSA]::Create(3072)
$plain = [Text.Encoding]::UTF8.GetBytes('the servers'' logs ' + ('x' * 5000))
$sealed = Protect-ThornswoodSealed $plain ([Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo()))
$back = Unprotect-ThornswoodSealed $sealed ([Convert]::ToBase64String($rsa.ExportPkcs8PrivateKey()))
Yes 'a sealed run opens with its own key to what went in' ([Convert]::ToBase64String($back) -eq [Convert]::ToBase64String($plain))
Yes '  and holds none of it in the clear' (-not ([Text.Encoding]::UTF8.GetString($sealed)).Contains('servers'))
$threw = $false; try { [void](Unprotect-ThornswoodSealed $sealed ([Convert]::ToBase64String($other.ExportPkcs8PrivateKey()))) } catch { $threw = $true }
Yes '  another key does not open it' $threw
$bent = [byte[]]$sealed.Clone(); $bent[$bent.Length - 3] = $bent[$bent.Length - 3] -bxor 1
$threw = $false; try { [void](Unprotect-ThornswoodSealed $bent ([Convert]::ToBase64String($rsa.ExportPkcs8PrivateKey()))) } catch { $threw = $true }
Yes '  and a changed byte is refused' $threw
# Through the run's log, with a stand-in gh serving one job and its log.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('tw-2841-seal-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
$sealedPath = Join-Path $tmp 'box-run.sealed'
[IO.File]::WriteAllBytes($sealedPath, $sealed)
$written = @(Write-ThornswoodSealedLog $sealedPath 6>&1 | ForEach-Object { "$_" })
Yes 'the runner writes the sealed file into its log as TWSEAL-LOG lines of 2000 characters' ($written.Count -ge 3 -and @($written | Where-Object { $_ -notmatch '^TWSEAL-LOG ' }).Count -eq 0 -and $written[0].Length -eq ('TWSEAL-LOG 1 '.Length + 2000))
Yes '  and ends them with the count and the sha256' ($written[-1] -match ('^TWSEAL-LOG END ' + ($written.Count - 1) + ' [0-9a-f]{64}$'))
Yes '  and with no sealed file writes only TWSEAL-LOG NONE' ((@(Write-ThornswoodSealedLog (Join-Path $tmp 'none.sealed') 6>&1 | ForEach-Object { "$_" }) -join '|') -eq 'TWSEAL-LOG NONE')
$script:fakeLog = @("$([char]0xFEFF)2026-10-31T04:00:00.0000000Z Current runner version: '2.338.0'", '2026-10-31T04:00:01.0000000Z | GATE Ship-Dev exit 0') + @($written | ForEach-Object { '2026-10-31T04:00:02.0000000Z ' + $_ })
function gh {
    $global:LASTEXITCODE = 0
    if ("$args" -match '/runs/\d+/jobs') { return '7' }
    if ("$args" -match '/jobs/7/logs') { return $script:fakeLog }
    $global:LASTEXITCODE = 1; return 'HTTP 404'
}
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes 'the session reads the sealed bytes back from the log' ($l.Bytes -and [Convert]::ToBase64String($l.Bytes) -eq [Convert]::ToBase64String($sealed))
# A skipped job listed first has no log (GitHub answers 404), and is passed
# over, not read (16 Nov 2026, run 43791090690).
function gh {
    $global:LASTEXITCODE = 0
    if ("$args" -match '/runs/\d+/jobs') { return @('6 skipped', '7 success') }
    if ("$args" -match '/jobs/7/logs') { return $script:fakeLog }
    $global:LASTEXITCODE = 1; return 'HTTP 404'
}
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes '  past a skipped job listed before the one that ran, whose log GitHub does not keep' ($l.Bytes -and [Convert]::ToBase64String($l.Bytes) -eq [Convert]::ToBase64String($sealed))
function gh {
    $global:LASTEXITCODE = 0
    if ("$args" -match '/runs/\d+/jobs') { return @('6 success', '7 success') }
    if ("$args" -match '/jobs/7/logs') { return $script:fakeLog }
    $global:LASTEXITCODE = 1; return 'HTTP 404'
}
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes '  but a job that ran and whose log cannot be read still stops the read' (-not $l.Bytes -and $l.Why -match 'the log of job 6 could not be read')
function gh {
    $global:LASTEXITCODE = 0
    if ("$args" -match '/runs/\d+/jobs') { return '7' }
    if ("$args" -match '/jobs/7/logs') { return $script:fakeLog }
    $global:LASTEXITCODE = 1; return 'HTTP 404'
}
$keyPath = Join-Path $tmp 'run.key'
[IO.File]::WriteAllText($keyPath, [Convert]::ToBase64String($rsa.ExportPkcs8PrivateKey()))
$saved = Join-Path $tmp 'save'
New-Item -ItemType Directory -Path (Join-Path $saved 'files') -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $saved 'output.txt'), 'the verb said this')
[IO.File]::WriteAllText((Join-Path (Join-Path $saved 'files') 'a.log'), 'a server log')
[void](Save-ThornswoodSealed $saved ([Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())) $sealedPath)
$written = @(Write-ThornswoodSealedLog $sealedPath 6>&1 | ForEach-Object { "$_" })
$script:fakeLog = @($written | ForEach-Object { '2026-10-31T04:00:02.0000000Z ' + $_ })
$into = Join-Path $tmp 'opened'
$o = Open-ThornswoodSealedRun -Repo 'o/r' -Run 1 -Artifact 'box-run-sealed' -File 'box-run.sealed' -KeyPath $keyPath -Into $into -FromLog
Yes '  and -FromLog opens it to the output and the files' ($o.Ok -and ([IO.File]::ReadAllText((Join-Path $into 'output.txt'))) -eq 'the verb said this' -and (Test-Path -LiteralPath (Join-Path (Join-Path $into 'files') 'a.log')))
# A run whose verb said nothing still seals: Compress-Archive made no archive
# from a folder holding only the empty files\ and the run ended on "Could not
# find file ...out.zip", with why it stopped lost (15 Nov 2026).
$bare = Join-Path $tmp 'bare'
New-Item -ItemType Directory -Path (Join-Path $bare 'files') -Force | Out-Null
$bareSealed = Join-Path $tmp 'bare.sealed'
$threw = ''; try { [void](Save-ThornswoodSealed $bare ([Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())) $bareSealed) } catch { $threw = $_.Exception.Message }
Yes '  an output with nothing in it is still sealed' (-not $threw -and (Test-Path -LiteralPath $bareSealed))
Yes 'Box-Run puts the gate''s refusal and why it stopped in the sealed output' ((Text 'scripts/vps/Box-Run.ps1').Contains("'gate: REFUSED ' + `$Matches[1]") -and (Text 'scripts/vps/Box-Run.ps1').Contains("'box-run: REFUSED ' + `$refused"))
$script:fakeLog = @($written | Where-Object { $_ -notmatch '^TWSEAL-LOG 1 ' } | ForEach-Object { '2026-10-31T04:00:02.0000000Z ' + $_ })
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes '  a part missing from the log is refused' (-not $l.Bytes -and $l.Why -match 'lacks 1')
$script:fakeLog = @($written | ForEach-Object { '2026-10-31T04:00:02.0000000Z ' + $_ })
$p1 = $script:fakeLog[0]; $at = $p1.Length - 5
$script:fakeLog[0] = $p1.Substring(0, $at) + $(if ($p1[$at] -eq 'A') { 'B' } else { 'A' }) + $p1.Substring($at + 1)
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes '  a changed part is refused by the sha256' (-not $l.Bytes -and $l.Why -match 'sha256')
$script:fakeLog = @('2026-10-31T04:00:02.0000000Z TWSEAL-LOG NONE')
$l = Read-ThornswoodSealedLog 'o/r' 1
Yes '  and a run that wrote none says so' (-not $l.Bytes -and $l.Why -eq 'the run wrote no sealed output')
Remove-Item -LiteralPath function:\gh
Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
$br = Text 'scripts/vps/Box-Run.ps1'
Yes 'Box-Run.ps1 reads its sealed output from the run''s log, not an artifact' ($br.Contains("-KeyPath `$keyPath -Into `$dir -FromLog"))

$small = [Security.Cryptography.RSA]::Create(2048)
$threw = $false; try { [void](Protect-ThornswoodSealed $plain ([Convert]::ToBase64String($small.ExportSubjectPublicKeyInfo()))) } catch { $threw = $true }
Yes '  a recipient key under 3072 bits is refused' $threw
$br = Text 'scripts/vps/Box-Run.ps1'
Yes 'the box half uses the Microsoft-signed ssh.exe by its full path' ($br.Contains("& `$sshExe @sshArgs (`$GateUser + '@127.0.0.1') `$GateLine") -and $br.Contains('Get-AuthenticodeSignature') -and $br.Contains("O=Microsoft Corporation"))
# The gate follows main (#5178): the broker's ping names the copies of its
# three files it runs, and Box-Run sends Update-Gate before any verb when they
# are not main's, so a merged gate fix needs nobody on One.
$fdir = Join-Path ([IO.Path]::GetTempPath()) ('gate-files-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $fdir 'lf'), (Join-Path $fdir 'crlf') | Out-Null
foreach ($n in 'Gate.ps1', 'GateBroker.ps1', 'GateRules.ps1') {
    [IO.File]::WriteAllText((Join-Path $fdir "lf/$n"), "line one`nline two $n`n")
    [IO.File]::WriteAllText((Join-Path $fdir "crlf/$n"), "line one`r`nline two $n`r`n")
}
$lfLine = Get-ThornswoodGateFileLine (Join-Path $fdir 'lf')
Yes 'the gate''s file line names all three files with a sha256 each' ($lfLine -match '^Gate\.ps1=[0-9a-f]{64} GateBroker\.ps1=[0-9a-f]{64} GateRules\.ps1=[0-9a-f]{64}$')
Yes '  a CRLF checkout and an LF one give the same line' ($lfLine -ceq (Get-ThornswoodGateFileLine (Join-Path $fdir 'crlf')))
[IO.File]::WriteAllText((Join-Path $fdir 'crlf/GateRules.ps1'), "line one`nline three`n")
Yes '  a changed file changes it' ($lfLine -cne (Get-ThornswoodGateFileLine (Join-Path $fdir 'crlf')))
Remove-Item -LiteralPath (Join-Path $fdir 'crlf/Gate.ps1')
Yes '  and a missing one is none' ((Get-ThornswoodGateFileLine (Join-Path $fdir 'crlf')) -match '^Gate\.ps1=none ')
Remove-Item -LiteralPath $fdir -Recurse -Force
$gb = Text 'scripts/vps/gate/GateBroker.ps1'
Yes 'the broker''s ping prints the line for the copies it runs from' ($gb.Contains("Send ('| GATE FILES ' + (Get-ThornswoodGateFileLine `$Root))") -and $gb.IndexOf('GATE FILES') -lt $gb.IndexOf("Log ('PING'"))
$pi = $br.IndexOf("Invoke-GateLine 'ping'"); $ui = $br.IndexOf("Invoke-GateLine 'Update-Gate'"); $li = $br.IndexOf('Invoke-GateLine $Line')
Yes 'Box-Run pings, then sends Update-Gate when the copies are not main''s, then the verb' ($pi -gt 0 -and $ui -gt $pi -and $li -gt $ui -and
    $br.Contains("Get-ThornswoodGateFileLine (Join-Path `$Here 'gate')") -and $br.Contains('if ($have -ne $want)'))
Yes '  never for ping or Update-Gate itself, and it sends no verb when the gate is still behind after one Update-Gate' (
    $br.Contains("if (`$req.Verb -cne 'ping' -and `$req.Verb -cne 'Update-Gate')") -and $br.Contains('if (-not $refused) {') -and
    ([regex]::Matches($br, "Invoke-GateLine 'Update-Gate'")).Count -eq 1)
# Update-Gate (#5178): main's three files go into the installed ones, which
# keep their access lists, the old copies are kept, and the broker hands
# over by itself once the request that changed its files has answered.
$ug = Join-Path $Repo 'scripts/vps/gate/Update-Gate.ps1'
$groot = Join-Path ([IO.Path]::GetTempPath()) ('update-gate-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $groot | Out-Null
foreach ($n in 'Gate.ps1', 'GateBroker.ps1', 'GateRules.ps1') { [IO.File]::WriteAllText((Join-Path $groot $n), "# the old $n`n") }
[IO.File]::WriteAllText((Join-Path $groot 'gate.json'), '{"commit":"' + ('0' * 40) + '","git":"git"}')
$o = & pwsh -NoProfile -File $ug -Root $groot -NoRestart 2>&1 | Out-String
$head = (& git -C $Repo rev-parse HEAD).Trim()
Yes 'Update-Gate puts main''s three files in place and records main''s commit' ($LASTEXITCODE -eq 0 -and $o -match 'CHANGED Gate\.ps1, GateBroker\.ps1, GateRules\.ps1' -and
    (Get-ThornswoodGateFileLine $groot) -ceq (Get-ThornswoodGateFileLine (Join-Path $Repo 'scripts/vps/gate')) -and
    ([IO.File]::ReadAllText((Join-Path $groot 'gate.json')) | ConvertFrom-Json).commit -eq $head)
$kept = @(Get-ChildItem -LiteralPath (Join-Path $groot 'update') -Directory)
Yes '  and keeps the files it replaced' ($kept.Count -eq 1 -and [IO.File]::ReadAllText((Join-Path $kept[0].FullName 'Gate.ps1')) -eq "# the old Gate.ps1`n")
$o = & pwsh -NoProfile -File $ug -Root $groot -NoRestart 2>&1 | Out-String
Yes '  a second run changes nothing' ($LASTEXITCODE -eq 0 -and $o -match 'ALREADY')
# The repository's name (#5184): when GitHub names it differently, the
# remote takes the new name; when GitHub cannot be asked, it stays.
$cfgAt = Join-Path $groot 'gate.json'
[IO.File]::WriteAllText($cfgAt, '{"commit":"' + $head + '","git":"git","remote":"ssh://git@ssh.github.com:443/EvilPatrick06/Thornswood.git"}')
$o = & pwsh -NoProfile -File $ug -Root $groot -NoRestart -FullName 'ThornswoodRP/Thornswood' 2>&1 | Out-String
Yes '  a repository GitHub names differently now goes into gate.json''s remote' ($LASTEXITCODE -eq 0 -and $o -match "CHANGED the gate's remote from ssh://git@ssh\.github\.com:443/EvilPatrick06/Thornswood\.git to ssh://git@ssh\.github\.com:443/ThornswoodRP/Thornswood\.git" -and
    ([IO.File]::ReadAllText($cfgAt) | ConvertFrom-Json).remote -ceq 'ssh://git@ssh.github.com:443/ThornswoodRP/Thornswood.git')
$o = & pwsh -NoProfile -File $ug -Root $groot -NoRestart -FullName 'ThornswoodRP/Thornswood' 2>&1 | Out-String
Yes '  and once it has, the next run changes nothing' ($LASTEXITCODE -eq 0 -and $o -match 'ALREADY' -and $o -match 'the repository is ThornswoodRP/Thornswood, as GitHub names it')
$o = & pwsh -NoProfile -File $ug -Root $groot -NoRestart -FullName 'not a name' 2>&1 | Out-String
Yes '  an answer that is not owner/name changes nothing' ($LASTEXITCODE -eq 0 -and $o -match 'ALREADY' -and $o -match 'not owner/name' -and
    ([IO.File]::ReadAllText($cfgAt) | ConvertFrom-Json).remote -ceq 'ssh://git@ssh.github.com:443/ThornswoodRP/Thornswood.git')
$o = & pwsh -NoProfile -File $ug -Root $groot 2>&1 | Out-String
Yes '  outside the gate it refuses' ($LASTEXITCODE -eq 1 -and $o -match 'Nothing was changed')
Remove-Item -LiteralPath $groot -Recurse -Force
$ugt = Text 'scripts/vps/gate/Update-Gate.ps1'
Yes '  each new file must parse first, and the old ones go back when the new broker does not start' ($ugt.Contains('[Management.Automation.Language.Parser]::ParseFile($src') -and
    $ugt.Contains("did not start, so the files it replaced were put back from") -and $ugt.Contains("[IO.FileMode]::Truncate"))
Yes '  its restart task starts at once and waits for the broker to end, never for a set time' ($ugt.Contains("Start-ScheduledTask -TaskName 'Thornswood Gate Update'") -and
    $ugt -notmatch 'New-ScheduledTaskTrigger' -and $ugt -notmatch 'Start-Sleep -Seconds 3')
Yes 'the broker ends once a request has changed its files on disk, without opening the pipe again' ($gb.Contains('$StartedOn = Get-ThornswoodGateFileLine $Root') -and
    $gb.Contains("Log ('BROKER handing over: its files on disk are now ' + `$onDisk); break") -and $gb.IndexOf('BROKER handing over') -gt $gb.IndexOf('$pipe.Dispose()'))
Yes 'Update-Gate is a verb that takes nothing' ((Words 'Update-Gate') -eq '' -and (Words 'Update-Gate -Root x') -eq 'REFUSED' -and (Words 'Update-Gate -NoRestart') -eq 'REFUSED' -and (Words 'Update-Gate -FullName x/y') -eq 'REFUSED')
Yes '  with the host keys held to the checkout''s pins, in a known_hosts of the run''s own' ($br.Contains('Get-ThornswoodVpsCommitted') -and $br.Contains("UserKnownHostsFile=`$knownHosts") -and $br.Contains("'-F', 'none'"))
Yes '  and prints none of the verb''s output into the run''s log' ($br -notmatch 'Write-Host \$Matches\[1\]' -and $br.Contains("[IO.File]::AppendAllText(`$out, `$Matches[1]"))

# ---- 10. a key main carries (Grant-BoxKey) -------------------------------------
# Patrick's B on q-oracle-box-access (10 Nov 2026): his own Hermes's key, made
# on the VM, goes on the box from main through the gate, with no step on One.
Yes 'Grant-BoxKey takes a name and nothing else: never a key, a digest or a file' ((Words 'Grant-BoxKey -Name oracle-hermes') -eq '-NoPause|-Name|oracle-hermes' -and
    (Words 'Grant-BoxKey -Name oracle-hermes -PublicKey x') -eq 'REFUSED' -and (Words 'Grant-BoxKey -Name Oracle') -eq 'REFUSED' -and (Words 'Grant-BoxKey') -eq '-NoPause')
Invoke-Expression (Import-Functions 'scripts/vps/Grant-BoxKey.ps1' @('Get-KeyLine', 'Select-Named', 'Select-Holding', 'Read-KeyRecord'))
Yes '  its line is the very line Grant-BoxAccess makes for a plain key' ((Get-KeyLine $bare 'oracle-hermes') -ceq (Get-BoxKeyLine $bare 'oracle-hermes' $false))
$kdir = Join-Path ([IO.Path]::GetTempPath()) ('box-keys-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $kdir | Out-Null
function Try-Record($obj) {
    $f = Join-Path $kdir 'k.json'; [IO.File]::WriteAllText($f, ($obj | ConvertTo-Json))
    try { [void](Read-KeyRecord $f 'oracle-hermes'); return 'OK' } catch { return $_.Exception.Message }
}
$goodPub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + ('B' * 43)
$good = @{ name = 'oracle-hermes'; public = $goodPub; token_sha256 = ('f' * 64) }
Yes '  main''s record is taken in its one form' ((Try-Record $good) -eq 'OK')
Yes '  and refused for another name, a private key, a comment or a digest that is not one' (
    (Try-Record @{ name = 'one'; public = $goodPub; token_sha256 = ('f' * 64) }) -ne 'OK' -and
    (Try-Record @{ name = 'oracle-hermes'; public = ('-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'); token_sha256 = ('f' * 64) }) -ne 'OK' -and
    (Try-Record @{ name = 'oracle-hermes'; public = ($goodPub + ' thornswood-x'); token_sha256 = ('f' * 64) }) -ne 'OK' -and
    (Try-Record @{ name = 'oracle-hermes'; public = $goodPub; token_sha256 = ('x' * 43) }) -ne 'OK')
Remove-Item -LiteralPath $kdir -Recurse -Force
foreach ($kf in @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts/vps/box-keys') -Filter '*.json' -File -ErrorAction SilentlyContinue)) {
    $ok = $true; try { [void](Read-KeyRecord $kf.FullName $kf.BaseName) } catch { $ok = $false }
    Yes "box-keys/$($kf.Name) is a record Grant-BoxKey takes, for its own name" $ok
}
$gbk = Text 'scripts/vps/Grant-BoxKey.ps1'
$gbkCode = ($gbk -replace '(?s)<#.*?#>', '')
Yes '  it reads the key from main''s checkout, never from the caller' ($gbkCode.Contains("`$recordPath = Join-Path (Join-Path `$Here 'box-keys') (`$Name + '.json')") -and
    @((Text 'scripts/vps/Grant-BoxKey.ps1') | Select-String -Pattern '\[string\]\$PublicKey|\[string\]\$Token' -AllMatches).Count -eq 0)
Yes '  never touches One''s, the cloud''s or a workflow''s way in' ($gbkCode.Contains("`$Reserved = @('one', 'cloud', 'desk', 'claude')") -and $gbkCode.Contains('if ($Reserved -ccontains $Name)'))
Yes '  writes only the Administrator key file and that one token, and puts both back when it does not finish' (
    @([regex]::Matches($gbkCode, 'WriteAll\w*\(')).Count -eq 4 -and @([regex]::Matches($gbkCode, 'WriteAll\w*\((\$KeysFile|\$TokenFile)')).Count -eq 4 -and
    $gbkCode.Contains('if ($changed -and -not $done) {') -and $gbkCode.Contains('[IO.File]::WriteAllBytes($KeysFile, $before)'))
Yes '  refuses a key the box holds under another name, here or in the deploy account''s file' ($gbkCode.Contains('Select-Holding $have $blob | Where-Object { $mine -notcontains $_ }') -and $gbkCode.Contains('Select-Holding $deploy $blob'))
Yes '  and never runs while a Grant-BoxAccess put back is armed' ($gbkCode.Contains('Get-ScheduledTask -TaskName $PutBack'))
# Gate run 20261110-181821-a3732f (10 Nov 2026): the read back of the one
# line it wrote stopped, since a function hands one line back as a string
# and [0] of that is its first letter. Every use keeps the lines a list.
$oneLine = Get-KeyLine $bare 'oracle-hermes'
$named = @(Select-Named @('ssh-ed25519 AAAA thornswood-one', $oneLine) 'oracle-hermes')
Yes '  one line of its name reads back whole, as a list of one' ($named.Count -eq 1 -and $named[0] -ceq $oneLine)
Yes '  and every use of Select-Named or Select-Holding keeps its lines in @( )' (
    @([regex]::Matches($gbkCode, '(?<!@\()Select-(Named|Holding) \$')).Count -eq 0 -and @([regex]::Matches($gbkCode, '@\(Select-(Named|Holding) \$')).Count -eq 4)
foreach ($case in @(@('desk', "is a way in this never touches"), @('nobody-here', 'main carries no scripts/vps/box-keys/nobody-here.json'), @('Bad Name', 'one lower case word'))) {
    $o = & pwsh -NoProfile -File (Join-Path $Repo 'scripts/vps/Grant-BoxKey.ps1') -Name $case[0] -NoPause 2>&1 | Out-String
    Yes "  Grant-BoxKey -Name $($case[0]) stops and changes nothing" ($LASTEXITCODE -eq 1 -and $o.Contains($case[1]) -and $o -match 'Nothing was changed')
}

# ---- 11. Gate.ps1 between the two lanes (#6231) ------------------------------
# Stand-in pipes answer as the broker's lanes would. Not on Windows, where a
# box's own broker may hold these names: there a named pipe is a pipe, and
# elsewhere .NET makes it a file of the temp folder, which nothing else holds.
if ($OnWindows) {
    Write-Host 'SKIP  Gate.ps1 against stand-in pipes: on Windows the names may be a real broker''s'
} else {
    $serve = {
        param([string]$Name, [string[]]$Answer)
        $s = New-Object IO.Pipes.NamedPipeServerStream($Name, [IO.Pipes.PipeDirection]::InOut, 1, [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous)
        try {
            if (-not $s.WaitForConnectionAsync().Wait(60000)) { return 'NOBODY' }
            $enc = New-Object Text.UTF8Encoding($false)
            $r = New-Object IO.StreamReader($s, $enc, $false, 4096, $true)
            $got = $r.ReadLine()
            $w = New-Object IO.StreamWriter($s, $enc, 4096, $true)
            $w.NewLine = "`n"
            foreach ($l in $Answer) { $w.WriteLine($l) }
            $w.Flush()
            # Until the caller has read it and gone.
            while ($null -ne $r.ReadLine()) { }
            return $got
        } finally { $s.Dispose() }
    }
    $gatePs1 = Join-Path $Repo 'scripts/vps/gate/Gate.ps1'
    function Ask-Gate([string]$Line) {
        $env:SSH_ORIGINAL_COMMAND = $Line
        try { $o = @(& pwsh -NoProfile -NonInteractive -File $gatePs1 2>&1 | ForEach-Object { "$_" }); return [pscustomobject]@{ Out = $o; Code = $LASTEXITCODE } }
        finally { Remove-Item Env:SSH_ORIGINAL_COMMAND -ErrorAction SilentlyContinue }
    }
    $b64 = { param($t) 'LINE ' + [Convert]::ToBase64String((New-Object Text.UTF8Encoding($false)).GetBytes($t)) }
    # A ping: the read lane answers it, and the other pipe is never asked.
    $readJob = Start-ThreadJob -ScriptBlock $serve -ArgumentList 'thornswood-gate-read', @('| GATE READY, installed from x', '| GATE RUNS Build-Content -Server dev (run r1, since 23:50:48 UTC)', '@END 0')
    Start-Sleep -Milliseconds 500
    $a = Ask-Gate 'ping'
    $got = Receive-Job $readJob -Wait -AutoRemoveJob
    Yes 'a ping goes to the read lane alone, which says what the other lane runs' ($a.Code -eq 0 -and $got -eq (& $b64 'ping') -and ($a.Out -join ';') -eq '| GATE READY, installed from x;| GATE RUNS Build-Content -Server dev (run r1, since 23:50:48 UTC);@END 0')
    # A verb that changes the box: handed on, and @CHANGE is never printed.
    $readJob = Start-ThreadJob -ScriptBlock $serve -ArgumentList 'thornswood-gate-read', @('| gate run r2: Deploy-Docs', '@CHANGE ')
    $changeJob = Start-ThreadJob -ScriptBlock $serve -ArgumentList 'thornswood-gate', @('| deployed', '@END 3')
    Start-Sleep -Milliseconds 500
    $a = Ask-Gate 'Deploy-Docs'
    $gotRead = Receive-Job $readJob -Wait -AutoRemoveJob
    $gotChange = Receive-Job $changeJob -Wait -AutoRemoveJob
    Yes 'a verb the read lane hands on goes to the other pipe, the same line, and ends with that verb''s code' (
        $a.Code -eq 3 -and $gotRead -eq (& $b64 'Deploy-Docs') -and $gotChange -eq (& $b64 'Deploy-Docs') -and
        ($a.Out -join ';') -eq '| gate run r2: Deploy-Docs;| deployed;@END 3')
    # That lane takes every caller and runs them in turn (#6242), so it
    # takes none in 20 seconds only when the broker takes no callers at all.
    $readJob = Start-ThreadJob -ScriptBlock $serve -ArgumentList 'thornswood-gate-read', @('@CHANGE Build-Content -Server dev (run r1, since 23:50:48 UTC)')
    Start-Sleep -Milliseconds 500
    $a = Ask-Gate 'Deploy-Docs'
    [void](Receive-Job $readJob -Wait -AutoRemoveJob)
    $said = $a.Out -join ';'
    Yes '  and when that lane takes no caller in 20 seconds, the refusal says the broker takes none, not that it is busy' ($a.Code -eq 65 -and $said.StartsWith('@REFUSED the gate broker took no caller in 20 seconds on its pipe for verbs that change the box') -and
        $said -notmatch 'is running|@CHANGE' -and $said.EndsWith('@END 65'))
    # No read lane at all: refused as before, in the words Renew-BoxKey.ps1
    # takes as proof that the key logged in.
    $a = Ask-Gate 'ping'
    $proved = [regex]::Match((Text 'scripts/vps/Renew-BoxKey.ps1'), "Proved = '([^']+)'").Groups[1].Value
    Yes 'with no broker, a line is refused in 20 seconds, in the words Renew-BoxKey takes as proof the key logged in' ($a.Code -eq 65 -and $proved -and [string]$a.Out[0] -match $proved -and
        [string]$a.Out[0] -match '^@REFUSED the gate broker did not answer in 20 seconds')
}

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
