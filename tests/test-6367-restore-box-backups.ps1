<#
  test-6367-restore-box-backups.ps1

      pwsh -NoProfile -File .\tests\test-6367-restore-box-backups.ps1

  Issue #6367. Restore-Box.ps1 refused a Backup-Server.ps1 zip
  (thornswood-backup-<stamp>.zip.enc) because, its comment said, that zip
  names the dev server game-2. Since #4209 it names the two servers game and
  game-dev, as the nightly does, so that reason was no longer true. What is
  true: the zip has no record of deletion requests (#2351), no site uploads
  and no feed store (#454), which only the nightly takes. Put back, it would
  bring back everybody who asked to be deleted.

  This holds:

    1. Restore-Box.ps1, run here with a Backup-Server.ps1 file name, stops
       before anything else, says it is a Backup-Server.ps1 backup, gives the
       true reason (the deletion record, the uploads, the feed's store) and
       how to take a nightly, and neither it nor the comment above the
       check says the zip names the dev server game-2.
    2. A nightly's file name gets past that check: the run goes on to the
       passphrase file and stops there, since this passes one that is not
       there.
    3. The reason stays true: Backup-Server.ps1 takes game and game-dev and
       none of the three, and vps-nightly-backup.ps1 takes all three. When
       Backup-Server.ps1 takes them, this fails, and the refusal is to be
       looked at again.

  Runs Restore-Box.ps1 against 127.0.0.1 with a scratch file under TEMP,
  which it removes. Both runs stop before ssh, so nothing is sent anywhere.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Rel([string]$p) { Join-Path $Repo ($p.Replace('\', [IO.Path]::DirectorySeparatorChar)) }

$box = Rel 'scripts\vps\Restore-Box.ps1'
$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-6367-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Force -Path $work
$noKey = Join-Path $work 'no-key-here.txt'

# Restore-Box.ps1 ends with exit, so each run is a PowerShell of its own.
function Run-Box([string]$fileName) {
    $f = Join-Path $work $fileName
    [IO.File]::WriteAllBytes($f, [byte[]](1, 2, 3))
    $said = @(& pwsh -NoProfile -File $box -Backup $f -VpsHost 127.0.0.1 -VpsUser nobody -KeyFile $noKey -NoPause 2>&1 | ForEach-Object { "$_" })
    return @{ Code = $LASTEXITCODE; Said = (($said -join "`n") -replace '\s+', ' ') }
}

try {
    # ------------------------------------------------ 1. Backup-Server.ps1's zip
    $r = Run-Box 'thornswood-backup-20261130-0812.zip.enc'
    Yes ('1. a Backup-Server.ps1 zip is refused (exit ' + $r.Code + ')') ($r.Code -eq 1 -and $r.Said -match 'STOP\.')
    Yes '   it says the file is a Backup-Server.ps1 backup' ($r.Said -match 'is a Backup-Server\.ps1 backup')
    Yes '   it gives the deletion record as the reason, and what that would do' ($r.Said -match 'no record of deletion requests' -and $r.Said -match 'asked to be deleted would come back')
    Yes '   and the site''s uploads and the feed''s store' ($r.Said -match 'uploads' -and $r.Said -match 'feed''s store')
    Yes '   and how to take a nightly and bring it down' ($r.Said -match 'Install-Backup\.ps1 -RunNow' -and $r.Said -match 'Fetch-Backups\.ps1')
    Yes '   it stops before the passphrase file is asked about' ($r.Said -notmatch 'passphrase file at')
    Yes '   it says nothing about game-2, nor does the comment above the check' ($r.Said -notmatch 'game-2' -and [IO.File]::ReadAllText($box) -notmatch 'names the dev server game-2')

    # ------------------------------------------------ 2. a nightly's name
    $r = Run-Box 'thornswood-20261130-031500.zip.enc'
    Yes ('2. a nightly''s name gets past the name check, to the passphrase file (exit ' + $r.Code + ')') ($r.Code -eq 1 -and $r.Said -match 'There is no passphrase file at')
    Yes '   and is not called a Backup-Server.ps1 backup' ($r.Said -notmatch 'Backup-Server\.ps1 backup' -and $r.Said -notmatch 'is not a nightly backup')

    # ------------------------------------------------ 3. the reason is true
    $bs = [IO.File]::ReadAllText((Rel 'scripts\vps\Backup-Server.ps1'))
    $nb = [IO.File]::ReadAllText((Rel 'scripts\vps\vps-nightly-backup.ps1'))
    # Its code, without the header and the comment lines, which name what it leaves.
    $code = (($bs -replace '(?s)^\s*<#.*?#>', '') -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n"
    Yes '3. Backup-Server.ps1 names the servers game and game-dev' ($bs -match "Tag = 'game' \}" -and $bs -match "Tag = 'game-dev' \}" -and $bs -notmatch "'game-2'")
    Yes '   it takes no record of deletion requests' ($code -notmatch 'deletions' -and $code -notmatch 'Thornswood-Deletions')
    Yes '   no site uploads' ($code -notmatch "uploads")
    Yes '   no feed store' ($code -notmatch "'feed'" -and $code -notmatch "feed-dev")
    Yes '   the nightly takes all three' ($nb -match "'deletions\\requests\.jsonl'" -and $nb -match "'site\\uploads'" -and $nb -match "foreach \(\`$feed in 'feed', 'feed-dev'\)")
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
