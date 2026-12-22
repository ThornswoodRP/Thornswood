<#
  test-4792-chargen-log-dev-days.ps1

      pwsh -NoProfile -File .\tests\test-4792-chargen-log-dev-days.ps1

  #4792. Chargen-Log.ps1 read C:\Thornswood-Server\server.log and nothing
  else: no -Dev, so a creation on the dev server could not be read with it,
  and only the current file, so a creation from before the server last rolled
  its log (server.log.<when> since #2349) was not in what it read.

  Chargen-Log.ps1 runs whole here against a stand-in ssh that runs the far
  side's script with this PowerShell, with the two server folders standing in
  temp folders. The live one holds the current server.log, one rolled a day
  ago, one rolled nine days ago and a .1 from twenty days ago; the dev one
  holds its own server.log.

    A  with nothing said, it reads the live server's current log and the one
       rolled inside the last 2 days, oldest first, and not the older ones;
    B  -Dev reads the dev server's log and says so, and nothing of the live one;
    C  -Days 0 reads every rolled log, oldest first, and -Days 14 the ones
       written in the last 14 days;
    D  it says which server, which files and when the box last wrote each,
       in Mountain time on the 12-hour clock, and its help says which log
       and which days it reads;
    E  each part, switched off in a copy of the script, fails the part above
       that holds it.

  The runs need a stand-in ssh, which on Windows would have to be ssh.exe,
  so they run off Windows (the Linux runs check them). Writes only under the
  temp folder.
#>
$env:THORNSWOOD_HARNESS = '1'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$utf8 = New-Object Text.UTF8Encoding($false)
function Put([string]$file, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    [IO.File]::WriteAllText($file, $text, $utf8)
}

$real = Join-Path $repo 'scripts\ops\Chargen-Log.ps1'
$src = [IO.File]::ReadAllText($real)
$help = $src.Split('#>')[0]

# ---- D: the help ------------------------------------------------------------
Yes 'D  the help names the log for each server' ($help -match 'C:\\Thornswood-Server for\s+the live server and C:\\Thornswood-Server-Dev with -Dev')
Yes 'D  and which days it reads, and why' ($help -match 'Which days:' -and $help -match 'server\.log\.<when>' -and $help -match 'the last -Days days \(2 unless said; 0 is every one it keeps\), oldest first')
Yes 'D  and shows -Dev and -Days in use' ($help -match '\.\\Chargen-Log\.ps1 -Dev ' -and $help -match '\.\\Chargen-Log\.ps1 -Days 0 ')

if ($OnWindows) {
    Write-Host 'SKIP  the runs of Chargen-Log.ps1: they need a stand-in ssh, which here would have to be ssh.exe (the Linux runs check them)'
} else {
    $T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4792-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    $savedPath = $env:PATH
    try {
        # ---- the two servers' folders ----------------------------------------
        $live = Join-Path $T 'live'
        $dev = Join-Path $T 'dev'
        $now = (Get-Date).ToUniversalTime()
        function Gen([string]$dir, [string]$name, [string]$word, [double]$daysAgo) {
            $f = Join-Path $dir $name
            Put $f ("[info] Connecting a user $word`n[info] chargen: $word stage race`n")
            [IO.File]::SetLastWriteTimeUtc($f, $now.AddDays(-$daysAgo))
        }
        Gen $live 'server.log.1' 'LIVE-TWENTY' 20
        Gen $live 'server.log.20261120101500000' 'LIVE-NINE' 9
        Gen $live 'server.log.20261128101500000' 'LIVE-YESTERDAY' 1
        Gen $live 'server.log' 'LIVE-NOW' 0
        Put (Join-Path $live 'thornswood.log') "[info] chargen: NOT-SERVER-LOG`n"
        Gen $dev 'server.log' 'DEV-NOW' 0

        # A copy of the two folders it runs from, for the copies of E.
        $copy = Join-Path $T 'repo'
        New-Item -ItemType Directory -Force -Path (Join-Path $copy 'scripts') | Out-Null
        foreach ($d in 'ops', 'vps') { Copy-Item -LiteralPath (Join-Path $repo ('scripts\' + $d)) -Destination (Join-Path $copy ('scripts\' + $d)) -Recurse }

        # ---- the stand-in ssh ------------------------------------------------
        # It runs what Chargen-Log.ps1 sends with this PowerShell, the two
        # server folders taken to the temp ones.
        $bin = Join-Path $T 'bin'
        $far = Join-Path $T 'far.ps1'
        Put $far (@'
$cmd = [string]$args[-1]
if ($cmd -notmatch '^pwsh -NoProfile -EncodedCommand (\S+) -OutputFormat Text$') { "not a far side script: $cmd"; exit 9 }
$text = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1]))
$text = $text.Replace('C:\Thornswood-Server-Dev', 'DEVROOT').Replace('C:\Thornswood-Server', 'LIVEROOT')
$f = Join-Path ([IO.Path]::GetTempPath()) ('ts-4792-far-' + [Guid]::NewGuid().ToString('N') + '.ps1')
[IO.File]::WriteAllText($f, $text)
try { & (Get-Process -Id $PID).Path -NoProfile -File $f } finally { Remove-Item -LiteralPath $f -Force }
'@).Replace('DEVROOT', $dev).Replace('LIVEROOT', $live)
        Put (Join-Path $bin 'ssh') ("#!/bin/sh`nexec '" + (Get-BoxPowerShell) + "' -NoProfile -File '" + $far + "' `"`$@`"`n")
        & chmod +x (Join-Path $bin 'ssh')
        $env:PATH = $bin + [IO.Path]::PathSeparator + $savedPath

        function Run([string[]]$words, [string]$script = $real) {
            $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            try { $o = @(& (Get-BoxPowerShell) -NoProfile -File $script -Vps 'box.invalid' -User 'nobody' @words 2>&1 | ForEach-Object { [string]$_ }) }
            finally { $ErrorActionPreference = $eap }
            return ($o -join "`n")
        }
        # Where each word's chargen line stands in what a run said, -1 for not at all.
        function At([string]$o, [string]$word) { $o.IndexOf("chargen: $word stage") }
        function InOrder([string]$o, [string[]]$words) {
            $at = @($words | ForEach-Object { At $o $_ })
            if ($at -contains -1) { return $false }
            for ($i = 1; $i -lt $at.Count; $i++) { if ($at[$i] -le $at[$i - 1]) { return $false } }
            return $true
        }
        $mtWhen = '[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM)'

        $parts = [ordered]@{
            'A  with nothing said, the live log and the one rolled a day ago, oldest first' = @(@(), {
                param($o) InOrder $o @('LIVE-YESTERDAY', 'LIVE-NOW') })
            'A  and not the ones rolled 9 and 20 days ago' = @(@(), {
                param($o) (At $o 'LIVE-NINE') -lt 0 -and (At $o 'LIVE-TWENTY') -lt 0 -and $o -match 'the last 2 day\(s\), 2 file\(s\)' })
            'A  nor another log in the folder' = @(@(), {
                param($o) $o -notmatch 'NOT-SERVER-LOG' -and $o -notmatch 'thornswood\.log' })
            'B  -Dev reads the dev server''s log, and says so' = @(@('-Dev'), {
                param($o) (At $o 'DEV-NOW') -ge 0 -and $o -match ('the dev server, ' + [regex]::Escape((Join-Path $dev 'server.log'))) })
            'B  and nothing of the live server''s' = @(@('-Dev'), {
                param($o) $o -notmatch 'LIVE-' -and $o -notmatch 'the live server' })
            'C  -Days 0 reads every rolled log, oldest first' = @(@('-Days', '0'), {
                param($o) (InOrder $o @('LIVE-TWENTY', 'LIVE-NINE', 'LIVE-YESTERDAY', 'LIVE-NOW')) -and $o -match 'every day the box keeps, 4 file\(s\)' })
            'C  -Days 14 the ones written in the last 14 days' = @(@('-Days', '14'), {
                param($o) (InOrder $o @('LIVE-NINE', 'LIVE-YESTERDAY', 'LIVE-NOW')) -and (At $o 'LIVE-TWENTY') -lt 0 })
            'D  it says the live server and each file it read, with when the box last wrote it' = @(@('-Days', '0'), {
                param($o)
                $named = $o -match ('the live server, ' + [regex]::Escape((Join-Path $live 'server.log')))
                foreach ($n in 'server.log.1', 'server.log.20261120101500000', 'server.log.20261128101500000', 'server.log') {
                    if ($o -notmatch ('(?m)^\s+' + [regex]::Escape($n) + '\s+last written ' + $mtWhen + '$')) { $named = $false }
                }
                $named })
        }
        $said = @{}
        foreach ($what in $parts.Keys) {
            $key = $parts[$what][0] -join ' '
            if (-not $said.ContainsKey($key)) { $said[$key] = Run $parts[$what][0] }
            $ok = [bool](& $parts[$what][1] $said[$key])
            Yes $what $ok
            if (-not $ok) { Write-Host ('      it said: ' + ($said[$key] -replace "`n", ' | ')) }
        }

        # ---- E: each part switched off ---------------------------------------
        $off = @(
            @('the dev folder never taken', "if (`$Dev) { 'C:\Thornswood-Server-Dev' } else { 'C:\Thornswood-Server' }", "'C:\Thornswood-Server'",
              'B  -Dev reads the dev server''s log, and says so'),
            @('the rolled logs not read', '$files = @($rolled) + @(Get-Item -LiteralPath $log)', '$files = @(Get-Item -LiteralPath $log)',
              'A  with nothing said, the live log and the one rolled a day ago, oldest first'),
            @('the window not kept', "-and `$_.LastWriteTimeUtc -ge `$since", '',
              'A  and not the ones rolled 9 and 20 days ago'),
            @('the files not put oldest first', 'Sort-Object LastWriteTimeUtc)', 'Sort-Object LastWriteTimeUtc -Descending)',
              'C  -Days 0 reads every rolled log, oldest first'),
            @('-Days not passed', ".Replace('DAYS', [string][Math]::Max(0, `$Days))", ".Replace('DAYS', '2')",
              'C  -Days 14 the ones written in the last 14 days')
        )
        $i = 0
        foreach ($o in $off) {
            $i++
            $there = $src.Contains($o[1])
            Yes ('E  ' + $o[0] + ': the script has the part') $there
            if (-not $there) { continue }
            $mutant = Join-Path $copy ('scripts\ops\Chargen-Log-off' + $i + '.ps1')
            Put $mutant ($src.Replace($o[1], $o[2]))
            $part = $parts[$o[3]]
            Yes ('E    and with it off, "' + $o[3].Substring(3) + '" fails') (-not [bool](& $part[1] (Run $part[0] $mutant)))
        }
    } finally {
        $env:PATH = $savedPath
        Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
