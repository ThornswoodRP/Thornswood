<#
  test-4848-plain-backup-apart.ps1

      pwsh -NoProfile -File .\tests\test-4848-plain-backup-apart.ps1

  #4848. vps-nightly-backup.ps1 says -Plain is for working out what is wrong,
  never for a backup that is kept. But it moved the plain zip to
  thornswood-<stamp>.zip in the backup folder, the name and place of the kept
  copies, and retention matches that name. So a -Plain run took one of the
  seven daily places and an encrypted daily was deleted in its place, and the
  plain copy, characters and bot config in the clear, stayed in the kept
  series until it aged out.

  This takes the real script's encrypt, marked and retention parts, in their
  order, out of vps-nightly-backup.ps1 and runs them here on a backup folder
  made here, which already holds seven encrypted weekday copies. Its inputs
  are the ones the gather part hands on: the zip it made, the stamp, the
  folder, the passphrase. Note, which in the script also writes the log,
  keeps the lines.

    A  a -Plain run keeps all seven encrypted dailies;
    B  its zip is in plain\ as thornswood-plain-<stamp>.zip, and the backup
       folder itself holds no zip a fetch or retention would take;
    C  a second -Plain run leaves only the newer plain copy, so plain copies
       never pile up;
    D  an encrypted run still keeps seven dailies and drops the oldest, and
       leaves plain\ as it was;
    E  a file put in plain\ by hand is never deleted.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$lines = [IO.File]::ReadAllLines((Join-Path $repo 'scripts\vps\vps-nightly-backup.ps1'))
$from = [Array]::FindIndex($lines, [Predicate[string]]{ param($l) $l -match '^# -+ encrypt -+$' })
$to = [Array]::FindIndex($lines, [Predicate[string]]{ param($l) $l -match '^Note \("  kept ' })
Yes 'vps-nightly-backup.ps1 has its encrypt part and its kept line' ($from -gt 0 -and $to -gt $from)
$part = ($lines[$from..$to] -join "`n")
$head = ($lines[0..($from - 1)] -join "`n")
# The names the gather part sets, as the script sets them.
$names = @([regex]::Matches($head, '(?m)^\$(archive|plainDir|plainCopy) = .*$') | ForEach-Object { $_.Value })

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4848-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
try {
    $Out = Join-Path $T 'backup'
    New-Item -ItemType Directory -Force -Path $Out | Out-Null
    # Seven weekday dailies, Monday 2 Nov to Monday 9 Nov 2026 without the Sunday.
    $seeded = @('20261102', '20261103', '20261104', '20261105', '20261106', '20261107', '20261109') | ForEach-Object { 'thornswood-' + $_ + '-030000.zip.enc' }
    foreach ($n in $seeded) { [IO.File]::WriteAllText((Join-Path $Out $n), 'encrypted') }

    function Night([string]$stamp, [bool]$plain) {
        $stage = Join-Path $T ('stage-' + $stamp)
        New-Item -ItemType Directory -Force -Path $stage | Out-Null
        $zip = Join-Path $stage 'archive.zip'
        [IO.File]::WriteAllText($zip, 'the characters, in the clear')
        $said = New-Object System.Collections.Generic.List[string]
        $run = {
            param($Out, $stamp, $zip, $Plain, $names, $part, $said)
            function Note($m) { $said.Add([string]$m) }
            $pass = 'not-a-real-passphrase'
            $KeepDaily = 7; $KeepWeekly = 4
            $serversNotTaken = $null
            foreach ($n in $names) { . ([scriptblock]::Create($n)) }
            . ([scriptblock]::Create($part))
        }
        & $run $Out $stamp $zip $plain $names $part $said
        return @($said)
    }
    function Top { @(Get-ChildItem -LiteralPath $Out -File | ForEach-Object { $_.Name } | Sort-Object) }
    function Plains { $d = Join-Path $Out 'plain'; if (Test-Path -LiteralPath $d) { @(Get-ChildItem -LiteralPath $d -File | ForEach-Object { $_.Name } | Sort-Object) } else { @() } }
    $kept = '^thornswood-\d{8}-\d{6}\.zip(\.enc)?$'

    # ---- A, B -----------------------------------------------------------------
    $said = Night '20261110-140000' $true
    $top = Top
    $gone = @($seeded | Where-Object { $top -notcontains $_ })
    Yes ('A  a -Plain run keeps all seven encrypted dailies (' + $gone.Count + ' gone: ' + ($gone -join ', ') + ')') ($gone.Count -eq 0)
    Yes '   and drops nothing' (@($said | Where-Object { $_ -match 'dropped' }).Count -eq 0)
    Yes ('B  its zip is plain\thornswood-plain-20261110-140000.zip (plain\ holds: ' + ((Plains) -join ', ') + ')') ((@(Plains) -join ',') -eq 'thornswood-plain-20261110-140000.zip')
    $taken = @($top | Where-Object { $_ -match $kept })
    Yes ('   and the backup folder holds only the seven encrypted copies under a kept name (' + $taken.Count + ')') ($taken.Count -eq 7 -and @($taken | Where-Object { $_ -notlike '*.enc' }).Count -eq 0)
    Yes '   and says it is not one of the kept copies' (@($said | Where-Object { $_ -match 'NOT ENCRYPTED' -and $_ -match 'not one of the kept copies' }).Count -eq 1)

    # ---- E, C -----------------------------------------------------------------
    New-Item -ItemType Directory -Force -Path (Join-Path $Out 'plain') | Out-Null
    [IO.File]::WriteAllText((Join-Path (Join-Path $Out 'plain') 'notes-by-hand.txt'), 'mine')
    $said = Night '20261111-140000' $true
    Yes ('C  a second -Plain run leaves only the newer plain copy (plain\ holds: ' + ((Plains) -join ', ') + ')') ((@(Plains) -join ',') -eq 'notes-by-hand.txt,thornswood-plain-20261111-140000.zip')
    Yes '   and says it deleted the earlier one' (@($said | Where-Object { $_ -match 'deleted\s+plain.thornswood-plain-20261110-140000\.zip' }).Count -eq 1)
    Yes 'E  the file put in plain\ by hand is still there' (Test-Path -LiteralPath (Join-Path (Join-Path $Out 'plain') 'notes-by-hand.txt'))

    # ---- D --------------------------------------------------------------------
    $said = Night '20261112-030000' $false
    $top = Top
    $taken = @($top | Where-Object { $_ -match $kept })
    Yes ('D  an encrypted run keeps seven dailies (' + $taken.Count + ') and drops the oldest') ($taken.Count -eq 7 -and $top -contains 'thornswood-20261112-030000.zip.enc' -and $top -notcontains 'thornswood-20261102-030000.zip.enc')
    Yes '   and leaves plain\ as it was' ((@(Plains) -join ',') -eq 'notes-by-hand.txt,thornswood-plain-20261111-140000.zip')
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
