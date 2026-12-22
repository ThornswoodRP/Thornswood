<#
  test-4841-unsigned-backup.ps1

      pwsh -NoProfile -File .\tests\test-4841-unsigned-backup.ps1

  #4841. Restore-Backup.ps1 checks a signature only on a .zip.enc. A plain
  .zip skipped the check, and -CheckOnly still ended "The backup opens and its
  signature is good" with exit 0. Fetch-Backups.ps1 brought plain
  thornswood-<stamp>.zip files down by name and logged each one that passed
  the same way, so an unsigned copy could be called verified and told to the
  box as the newest.

  This runs the real Restore-Backup.ps1 -CheckOnly on a small plain zip that
  holds one living character, made here:

    A  it opens it and still finds the character;
    B  it says the zip is not encrypted and that no signature was checked;
    C  it never says the signature is good.

  The Fetch-Backups.ps1 half, that a plain zip on the VPS is not brought
  down, counted or told to the box, is in
  scripts\tests\test-fetch-verify-all.ps1, which already stands in ssh and scp.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$shell = Get-BoxPowerShell
$restore = Join-Path $repo 'scripts\vps\Restore-Backup.ps1'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
Add-Type -AssemblyName System.IO.Compression

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4841-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    $null = New-Item -ItemType Directory -Force -Path $T
    $zip = Join-Path $T 'thornswood-20261129-031500.zip'
    $fs = [IO.File]::Open($zip, [IO.FileMode]::CreateNew)
    $za = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($e in @(@('NOTES.txt', 'a plain copy'), @('game/world/changeForms/1f.json', '{"profileId":7,"isDeleted":false}'))) {
            $s = $za.CreateEntry($e[0]).Open()
            try { $b = [Text.Encoding]::UTF8.GetBytes($e[1]); $s.Write($b, 0, $b.Length) } finally { $s.Dispose() }
        }
    } finally { $za.Dispose(); $fs.Dispose() }

    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $out = (& $shell -NoProfile -File $restore -Backup $zip -CheckOnly -Work (Join-Path $T 'work') -NoPause 2>&1 | Out-String) }
    finally { $ErrorActionPreference = $eap }
    $code = $LASTEXITCODE

    Yes ("A  -CheckOnly opens the plain zip and finds the character (exit $code)") ($code -eq 0 -and $out -match '1 runtime change form\(s\) name a character')
    Yes 'B  it says the zip is not encrypted and that no signature was checked' ($out -match 'not encrypted' -and $out -match 'no signature was checked')
    Yes 'C  it never says the signature is good' ($out -notmatch 'signature is good' -and $out -notmatch 'signature matches')
    if ($code -ne 0 -or $out -match 'signature is good') { Write-Host ('      it said: ' + ($out -replace "`r?`n", ' | ')) }
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
