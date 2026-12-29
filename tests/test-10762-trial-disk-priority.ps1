<#
  test-10762-trial-disk-priority.ps1

      pwsh -NoProfile -File .\tests\test-10762-trial-disk-priority.ps1

  The bot pass's copy of the dev server gives way for the processor and not
  for the disk (#10762).

  WHY. Its task, Thornswood Bot Pass, was registered at priority 7. Task
  Scheduler starts a task's program there at BelowNormal, and also at I/O
  priority 1 and memory priority 2, and the server and voice service the pass
  starts take all three on. The content build's task is at 4, I/O priority 2.
  On 28 Dec 2026 two trials that ran inside a content build failed because the
  copy did not write every save in the engine's 25 seconds.

  HOW. The real Bot-Pass.js runs, from a folder laid out as a Release's bot
  part, with three stand-ins: no engine addon, a server that waits, and a
  voice service that says it is listening. The server says its gamemode did
  not load once this harness has measured, so the pass ends by itself.
    1. Read, wherever PowerShell runs: the priority Install-DeployAgent.ps1
       registers the task at.
    2. Run straight from here, on any system: the pass lowers its own
       processor priority, and the server and the voice service have it.
    3. On Windows, through Task Scheduler with the installer's own settings,
       as LOCAL SERVICE when this shell is elevated, as on the box: all three
       processes are BelowNormal, I/O priority 2 and memory priority 5. Then
       with priority 7 put back, where the same reading gives I/O priority 1.

  Registers and removes scratch tasks named Thornswood priority harness
  <guid>, and writes only in a folder of its own: under TEMP, or under
  ProgramData when elevated, where LOCAL SERVICE can reach it.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$got = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($got) { ': ' + $got })" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

# ---- 1. read ---------------------------------------------------------------------
$installer = [IO.File]::ReadAllText([IO.Path]::Combine($Repo, 'scripts', 'deploy', 'Install-DeployAgent.ps1'))
$calls = @([regex]::Matches($installer, '(?m)^\s*`\$settings = (New-ScheduledTaskSettingsSet [^\r\n]+?)\s*$'))
Yes '1. Install-DeployAgent.ps1 builds the bot pass task''s settings in one place' ($calls.Count -eq 1) "$($calls.Count)"
$call = if ($calls.Count -eq 1) { $calls[0].Groups[1].Value } else { '' }
$asked = [regex]::Match($call, '-Priority (\d+)\b').Groups[1].Value
Yes '1. at priority 4, where the disk and memory are normal' ($asked -eq '4') $asked

# ---- the pass, laid out ------------------------------------------------------------
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $nodeCmd) { Write-Host 'SKIP  2 and 3: node is not on this machine'; Done }
. (Join-Path $PSScriptRoot 'Windows.ps1')
$admin = $OnWindows -and ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
# node reads every folder above the file it runs, and LOCAL SERVICE may not
# read the ones above this account's TEMP.
$under = if ($admin) { [Environment]::GetFolderPath('CommonApplicationData') } else { [IO.Path]::GetTempPath() }
$scratch = Join-Path $under ('test-10762-' + [guid]::NewGuid().ToString('N'))

function New-Run([string]$name) {
    $run = Join-Path $scratch $name
    foreach ($d in 'bot', 'server/dist_back', 'server/data') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $run $d) }
    foreach ($f in 'Bot-Pass.js', 'bot.js', 'character.js', 'relay.js') { Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'bot', $f)) -Destination (Join-Path $run 'bot') }
    $say = "const fs = require('fs'), os = require('os'), path = require('path');`nfunction say(name) { const f = path.join(RUN, name); fs.writeFileSync(f + '.tmp', JSON.stringify({ pid: process.pid, priority: os.getPriority() })); fs.renameSync(f + '.tmp', f); }`n"
    # Loaded before Bot-Pass.js: the addon is the engine's, and this has none.
    [IO.File]::WriteAllText((Join-Path $run 'bot/first.js'), $say.Replace('RUN', "path.join(__dirname, '..')") + "require('./bot.js').loadAddon = () => ({});`nsay('pass.json');`n")
    [IO.File]::WriteAllText((Join-Path $run 'bot/headlines.js'), "'use strict';`n")
    [IO.File]::WriteAllText((Join-Path $run 'bot/voice-server.js'), $say.Replace('RUN', "path.join(__dirname, '..')") + "say('voice.json');`nconsole.log('[voice] listening on 127.0.0.1:7999');`nsetTimeout(() => {}, 120000);`n")
    [IO.File]::WriteAllText((Join-Path $run 'server/dist_back/skymp5-server.js'), $say.Replace('RUN', "path.join(__dirname, '..', '..')") + @'
say('server.json');
let told = false;
// With both timers gone nothing is left to wait for, and node ends.
const end = (code) => { process.exitCode = code; clearInterval(look); clearTimeout(limit); };
const look = setInterval(() => {
  if (!told && fs.existsSync(path.join(__dirname, '..', '..', 'measured'))) { told = true; console.log('[thornswood] gamemode did not load; the error is above'); }
  if (fs.existsSync(path.join(__dirname, '..', 'data', 'stop.json'))) { end(0); }
}, 50);
const limit = setTimeout(() => end(3), 120000);
'@)
    [IO.File]::WriteAllText((Join-Path $run 'server/gamemode.js'), "// a stand-in`n")
    [IO.File]::WriteAllText((Join-Path $run 'server/server-settings.json'), '{"port":7998,"dataDir":"data","thornswoodRequirePass":false,"thornswoodVoicePort":0}')
    return $run
}
function Get-PassArguments([string]$run) {
    return @('--require', (Join-Path $run 'bot/first.js'), (Join-Path $run 'bot/Bot-Pass.js'), '--root', (Join-Path $run 'server'), '--out', (Join-Path $run 'result.json'))
}
# Ends when the file is there, or at a limit that bounds a pass that hangs.
function Wait-File([string]$path, [int]$seconds) {
    $until = [DateTime]::UtcNow.AddSeconds($seconds)
    while (-not (Test-Path -LiteralPath $path)) { if ([DateTime]::UtcNow -gt $until) { return $false }; Start-Sleep -Milliseconds 100 }
    return $true
}
function Read-Said([string]$run, [string]$who) { [IO.File]::ReadAllText((Join-Path $run ($who + '.json'))) | ConvertFrom-Json }
# The pass may be appending to its log as this reads it, so the read shares
# write and delete with it: ReadAllLines shares read only, and Windows refuses
# it while an append holds the file (#10980).
function Get-PassLog([string]$run) {
    $f = Join-Path $run 'bot-pass.log'
    if (-not (Test-Path -LiteralPath $f)) { return 'the pass wrote no log' }
    $h = New-Object IO.FileStream($f, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try { $text = (New-Object IO.StreamReader($h)).ReadToEnd() } finally { $h.Dispose() }
    (@($text -split "\r?\n" | Where-Object { $_ }) | Select-Object -Last 3) -join ' | '
}

$null = New-Item -ItemType Directory -Force -Path $scratch
try {
    # ---- 2. straight from here -------------------------------------------------------
    Write-Host ''
    $run = New-Run 'here'
    $psi = [Diagnostics.ProcessStartInfo]::new($nodeCmd.Source)
    foreach ($a in Get-PassArguments $run) { $psi.ArgumentList.Add($a) }
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $p = [Diagnostics.Process]::Start($psi)
    $said = $p.StandardOutput.ReadToEndAsync()
    $up = Wait-File (Join-Path $run 'server.json') 60
    [IO.File]::WriteAllText((Join-Path $run 'measured'), '')
    Yes '2. the real Bot-Pass.js starts the server' $up (Get-PassLog $run)
    $ended = $p.WaitForExit(60000)
    if (-not $ended) { $p.Kill($true) }
    Yes '2. and ends by itself once the server says its gamemode did not load' ($ended -and (Test-Path -LiteralPath (Join-Path $run 'result.json'))) (Get-PassLog $run)
    if ($up) {
        # node's own numbers, the same on every system: 0 is normal, 10 below normal.
        $from = (Read-Said $run 'pass').priority
        if ($from -ge 10) { Write-Host "SKIP  2. this shell runs at $from already, so nothing would show here" }
        else {
            foreach ($who in 'server', 'voice') {
                $got = (Read-Said $run $who).priority
                Yes "2. the $who runs below normal for the processor, from a pass started at $from" ($got -eq 10) "$got"
            }
        }
    }

    # ---- 3. through Task Scheduler ----------------------------------------------------
    Write-Host ''
    . (Join-Path $PSScriptRoot 'ScratchTask.ps1')
    if (-not $OnWindows) { Write-Host 'SKIP  3. needs Windows and its Task Scheduler'; Done }
    Import-Module ScheduledTasks
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TrialPriorityProbe {
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint GetPriorityClass(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetProcessInformation(IntPtr h, int cls, ref uint info, int size);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, ref uint info, int size, IntPtr returned);
    // As in scripts\tests\test-service-task-priority.ps1; -1 could not be read.
    public static string Read(int id) {
        IntPtr h = OpenProcess(0x1000, false, id);
        if (h == IntPtr.Zero) return "not opened";
        try {
            uint mem = 0, io = 0;
            uint c = GetPriorityClass(h);
            int m = GetProcessInformation(h, 0, ref mem, 4) ? (int)mem : -1;
            int i = NtQueryInformationProcess(h, 33, ref io, 4, IntPtr.Zero) == 0 ? (int)io : -1;
            return (c == 0x4000 ? "BelowNormal" : c == 0x20 ? "Normal" : "0x" + c.ToString("x")) + ", I/O " + i + ", memory " + m;
        } finally { CloseHandle(h); }
    }
}
'@
    if ($admin) {
        $who = 'LOCAL SERVICE, as on the box'
        $principal = New-ScheduledTaskPrincipal -UserId 'LOCAL SERVICE' -LogonType ServiceAccount -RunLevel Limited
        $null = & icacls.exe $scratch /grant '*S-1-5-19:(OI)(CI)M'
        if ($LASTEXITCODE -ne 0) { throw 'icacls could not let LOCAL SERVICE into the scratch folder' }
    } else {
        $who = [Security.Principal.WindowsIdentity]::GetCurrent().Name + ', logged on (not elevated)'
        $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    }
    foreach ($case in @(
            @{ Name = 'installer'; Priority = $null; Want = 'BelowNormal, I/O 2, memory 5'; What = 'with the installer''s settings' },
            @{ Name = 'seven'; Priority = 7; Want = 'BelowNormal, I/O 1, memory 2'; What = 'with priority 7 put back' })) {
        if (-not $call) { break }
        $settings = & ([scriptblock]::Create($call))
        if ($null -ne $case.Priority) { $settings.Priority = $case.Priority }
        $run = New-Run $case.Name
        $name = 'Thornswood priority harness ' + [guid]::NewGuid().ToString('N')
        $line = (Get-PassArguments $run | ForEach-Object { '"' + $_ + '"' }) -join ' '
        Write-Host "$($case.What), priority $($settings.Priority), as $who"
        $pids = @()
        try {
            $why = ''
            try {
                $null = Register-ScheduledTask -TaskName $name -Action (New-ScheduledTaskAction -Execute $nodeCmd.Source -Argument $line -WorkingDirectory $run) -Settings $settings -Principal $principal
                Start-ScheduledTask -TaskName $name
                if (-not (Wait-File (Join-Path $run 'server.json') 60)) { $why = 'the pass started no server: ' + (Get-PassLog $run) }
            } catch { $why = $_.Exception.Message }
            # An account with no session cannot start an interactive task. An
            # elevated one can start this, so there it is a failure.
            if ($why -and -not $admin) { Write-Host "SKIP  3. $why"; continue }
            Yes "3. $($case.What) the task runs the pass" ($why -eq '') $why
            if ($why) { continue }
            foreach ($one in 'pass', 'voice', 'server') {
                $id = [int](Read-Said $run $one).pid
                $pids += $id
                $got = [TrialPriorityProbe]::Read($id)
                Yes "3.   the $one is $($case.Want)" ($got -eq $case.Want) $got
            }
            [IO.File]::WriteAllText((Join-Path $run 'measured'), '')
            Yes '3.   and the pass ends by itself' (Wait-File (Join-Path $run 'result.json') 60) (Get-PassLog $run)
        }
        finally { Remove-ScratchTask $name }
        Yes '3.   the scratch task is gone again' (-not (Test-ScratchTask $name))
    }
}
catch { Yes 'the harness ran to its end' $false $_.Exception.Message }
finally { Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue }
Done
