<#
  test-4479-sevenzip-version.ps1

      pwsh -NoProfile -File tests/test-4479-sevenzip-version.ps1

  #4479. The mod and Nexus scripts unpack archives downloaded from Nexus and
  mod authors with whatever 7-Zip SevenZip.ps1's Find-SevenZip found first,
  and nothing read its version. 7-Zip before 25.00 can be made to write
  outside the folder it unpacks to by symbolic links in a crafted zip
  (CVE-2025-11001, CVE-2025-11002), and 25.01 hardened links again
  (CVE-2025-55188). So a stale PATH entry or an old Vortex's 7z.exe would
  have been used. This holds:

    V  stand-in machines whose 7-Zips are on PATH and print a given first
       line: Nexus.ps1 and LoadOrder.ps1, each loaded on its own, get a
       7-Zip from Find-SevenZip only when it says 25.01 or later. One that
       says an older version, or none, is passed over: Find-SevenZip gives
       the next by the rule that is new enough, or '', and
       Get-SevenZipLooked, which every script's "no 7-Zip" message carries,
       names each one passed over with its version and how to put 25.01 or
       later in its place.
    S  one lookup: no script under scripts but SevenZip.ps1 names the place
       rule (Get-SevenZipFound, Get-SevenZipPlace or Get-SevenZipSpots), so
       nothing reaches a 7-Zip without the version hold, and every script
       that says it found no 7-Zip says what it passed over.

  On main before the change, Find-SevenZip gave back a 7-Zip that says
  23.01, 16.02 or no version at all.

  Needs nothing but pwsh. Writes only under a temp folder.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')   # $OnWindows and Get-BoxPowerShell (#2957)
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what"; if ($why) { Write-Host "      $why" } }
}

$Scripts = Join-Path $Repo 'scripts'
$finderRel = 'scripts/release/SevenZip.ps1'
function RelOf($f) { return ($f.FullName.Substring($Repo.Length + 1) -replace '\\', '/') }

# ------------------------------------------------------------------ S
$all = @(Get-ChildItem -LiteralPath $Scripts -Recurse -File -Include '*.ps1', '*.psm1')
$around = @($all | Where-Object { (RelOf $_) -ne $finderRel -and [IO.File]::ReadAllText($_.FullName) -match '\bGet-SevenZip(Found|Place|Spots)\b' } | ForEach-Object { RelOf $_ })
Yes 'S no script under scripts but SevenZip.ps1 reaches a 7-Zip by the place rule without its version hold' ($around.Count -eq 0) ($around -join ', ')
# A script that calls Find-SevenZip and then says it found none says where it
# looked, which is where the ones passed over are named.
$script:saysNone = 0
$silent = @($all | Where-Object { (RelOf $_) -ne $finderRel } | ForEach-Object {
    $f = $_
    $text = [IO.File]::ReadAllText($f.FullName)
    foreach ($v in @([regex]::Matches($text, '(\$[\w:]+)\s*=\s*Find-SevenZip\b') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)) {
        foreach ($m in [regex]::Matches($text, '(?m)^.*if \(-not ' + [regex]::Escape($v) + '\)\s*\{.*$')) {
            if ($m.Value -notmatch '\b(Die|throw|Stop-Record|Stop-Check|Bad)\b') { continue }
            $script:saysNone++
            if ($m.Value -notmatch 'Get-SevenZipLooked') { (RelOf $f) + ': ' + $m.Value.Trim() }
        }
    }
})
Yes "S every script that says it has no 7-Zip ($script:saysNone places) says where it looked and what it passed over" ($script:saysNone -gt 0 -and $silent.Count -eq 0) ($silent -join ' | ')

# ------------------------------------------------------------------ V
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-4479-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$pwsh = Get-BoxPowerShell
try {
    # The child sets the stand-in places itself before it loads the script:
    # Windows sets ProgramFiles and ProgramFiles(x86) afresh for every new
    # process, so a value the parent set never reaches the child there.
    $runner = Join-Path $scratch 'find.ps1'
    [IO.File]::WriteAllText($runner, @'
param([string]$Lib, [string]$Empty, [string]$Bin)
$ErrorActionPreference = 'Stop'
try {
    $env:ProgramFiles = $Empty; ${env:ProgramFiles(x86)} = $Empty; $env:LOCALAPPDATA = $Empty
    $env:XDG_DATA_HOME = $Empty; $env:PATH = $Bin
    . $Lib
    $got = [string](Find-SevenZip)
    Write-Output ('GOT=' + $got)
    Write-Output ('LOOKED=' + (Get-SevenZipLooked))
} catch { Write-Output ('THREW=' + $_.Exception.Message) }
'@)

    # 7-Zips on PATH, each as a name and the lines it prints when run with
    # nothing after it; the first name is first by the rule (7zz, 7z, 7za).
    function Machine([string]$name, $zips) {
        $m = Join-Path $scratch $name
        $empty = Join-Path $m 'empty'; $bin = Join-Path $m 'bin'
        New-Item -ItemType Directory -Force -Path $empty, $bin | Out-Null
        $exes = @{}
        foreach ($z in $zips) {
            if ($OnWindows) {
                $exe = Join-Path $bin ($z.Name + '.cmd')
                $body = @('@echo off', 'echo.') + @($z.Says | ForEach-Object { 'echo ' + $_ })
                [IO.File]::WriteAllText($exe, (($body -join "`r`n") + "`r`n"))
            } else {
                $exe = Join-Path $bin $z.Name
                $body = @('#!/bin/sh', 'echo') + @($z.Says | ForEach-Object { "echo '" + $_ + "'" })
                [IO.File]::WriteAllText($exe, (($body -join "`n") + "`n"))
                [IO.File]::SetUnixFileMode($exe, [IO.UnixFileMode]'UserRead, UserWrite, UserExecute')
            }
            $exes[$z.Name] = $exe
        }
        $got = @{}
        foreach ($lib in 'scripts/release/Nexus.ps1', 'scripts/mods/LoadOrder.ps1') {
            $o = @(& $pwsh -NoProfile -File $runner -Lib (Join-Path $Repo $lib) -Empty $empty -Bin $bin 2>&1 | ForEach-Object { "$_" })
            $g = @($o | Where-Object { $_ -match '^(GOT|THREW)=' }) | Select-Object -Last 1
            $l = @($o | Where-Object { $_ -match '^LOOKED=' }) | Select-Object -Last 1
            $got[$lib] = [pscustomobject]@{ Got = $(if ($g) { $g } else { 'SAID ' + ($o -join ' ') }); Looked = [string]$l }
        }
        return [pscustomobject]@{ Exes = $exes; Nexus = $got['scripts/release/Nexus.ps1']; LoadOrder = $got['scripts/mods/LoadOrder.ps1'] }
    }
    function Zip([string]$name, [string[]]$says) { return [pscustomobject]@{ Name = $name; Says = $says } }
    function Taken([string]$name, [string[]]$says) {
        $r = Machine $name @(Zip '7zz' $says)
        foreach ($k in 'Nexus', 'LoadOrder') {
            $t = $r.$k
            Yes "V $name`: $k.ps1 unpacks with it" ($t.Got -eq ('GOT=' + $r.Exes['7zz']) -and $t.Looked -notmatch 'passed over') ($t.Got + ' ' + $t.Looked)
        }
    }
    function Refused([string]$name, [string[]]$says, [string]$named) {
        $r = Machine $name @(Zip '7zz' $says)
        foreach ($k in 'Nexus', 'LoadOrder') {
            $t = $r.$k
            $ok = $t.Got -eq 'GOT=' -and $t.Looked.Contains('passed over ' + $r.Exes['7zz'] + ' (' + $named + ')') -and $t.Looked.Contains('25.01')
            Yes "V $name`: $k.ps1 finds no 7-Zip it will use, and says it passed this one over ($named)" $ok ($t.Got + ' ' + $t.Looked)
        }
    }

    Taken 'windows-build-25.01' @('7-Zip 25.01 (x64) : Copyright (c) 1999-2025 Igor Pavlov : 2025-08-03')
    Taken 'own-linux-build-25.01' @('7-Zip (z) 25.01 (x64) : Copyright (c) 1999-2025 Igor Pavlov : 2025-08-03')
    Taken 'later-26.03' @('7-Zip 26.03 (x64) : Copyright (c) 1999-2026 Igor Pavlov')
    Taken 'two-digit-25.10' @('7-Zip 25.10 (x64) : Copyright (c) 1999-2025 Igor Pavlov')
    Refused 'ubuntu-23.01' @('7-Zip 23.01 (x64) : Copyright (c) 1999-2023 Igor Pavlov : 2023-06-20') 'version 23.01'
    Refused 'standalone-24.09' @('7-Zip (a) 24.09 (x64) : Copyright (c) 1999-2024 Igor Pavlov : 2024-11-29') 'version 24.09'
    Refused 'p7zip-16.02' @('7-Zip [64] 16.02 : Copyright (c) 1999-2016 Igor Pavlov : 2016-05-21', 'p7zip Version 16.02') 'version 16.02'
    Refused 'no-version' @('Usage: 7z <command> <archive_name>') 'no version'

    # An old 7zz on PATH ahead of a new 7z: the new one is used, and the old
    # one is named as passed over only if nothing is found.
    $r = Machine 'old-7zz-new-7z' @((Zip '7zz' @('7-Zip (a) 23.01 (x64) : Copyright')), (Zip '7z' @('7-Zip 25.01 (x64) : Copyright')))
    foreach ($k in 'Nexus', 'LoadOrder') {
        $t = $r.$k
        Yes "V old-7zz-new-7z: $k.ps1 passes over the old 7zz and unpacks with the 7z that says 25.01" ($t.Got -eq ('GOT=' + $r.Exes['7z'])) ($t.Got + ' ' + $t.Looked)
    }
}
finally { if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force } }

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
