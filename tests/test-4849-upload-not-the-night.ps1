<#
  test-4849-upload-not-the-night.ps1

      pwsh -NoProfile -File .\tests\test-4849-upload-not-the-night.ps1

  #4849. vps-nightly-backup.ps1 takes the site's uploads with Grab
  -Complete, which listed them with errors set to stop and threw on any copy
  that failed. That throw left the whole run, and the stage, with the world
  and the rest already copied into it, was deleted on the way out, so one
  gallery file held open cost the night's characters. Everywhere else the
  script says what it could not take and goes on.

  This takes the real Grab out of vps-nightly-backup.ps1 with PowerShell's
  parser and runs it here on an uploads folder made here, one file of it held
  open the way a busy writer holds it. Note, which in the script also writes
  the log, keeps the lines.

    A  Grab -Complete with one upload held does not throw;
    B  it says that upload NOT TAKEN, by name, and counts it;
    C  the other uploads are taken, and the held one is not in the stage at
       all, never half copied;
    D  the run fails on it at the end, after the archive is made and
       retention has run, as it does for NO ACCESS.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$path = Join-Path $repo 'scripts\vps\vps-nightly-backup.ps1'
$text = [IO.File]::ReadAllText($path)
$ast = $L::ParseInput($text, [ref]$null, [ref]$null)
$fn = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Grab' }, $true))
Yes 'vps-nightly-backup.ps1 has one Grab' ($fn.Count -eq 1)

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4849-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
$hold = $null
try {
    $up = Join-Path $T 'uploads'
    New-Item -ItemType Directory -Force -Path (Join-Path $up 'gallery') | Out-Null
    [IO.File]::WriteAllText((Join-Path $up 'gallery\a.png'), 'first')
    [IO.File]::WriteAllText((Join-Path $up 'gallery\busy.png'), 'held by a writer')
    [IO.File]::WriteAllText((Join-Path $up 'c.webm'), 'third')
    $busy = Join-Path $up 'gallery\busy.png'
    $hold = [IO.File]::Open($busy, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)

    $stage = Join-Path $T 'stage'
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    $cap = 200MB; $took = 0; $skipped = 0; $denied = 0; $notTaken = 0
    $said = New-Object System.Collections.Generic.List[string]
    function Note($m) { $said.Add([string]$m) }
    . ([scriptblock]::Create($fn[0].Extent.Text))

    # ---- A ------------------------------------------------------------------
    $threw = $null
    try { Grab $up 'site\uploads' -Complete } catch { $threw = $_.Exception.Message }
    Yes ('A  Grab -Complete with one upload held does not throw' + $(if ($threw) { ' (it threw: ' + $threw + ')' } else { '' })) (-not $threw)

    # ---- B ------------------------------------------------------------------
    $named = @($said | Where-Object { $_ -match 'NOT TAKEN .*busy\.png' })
    Yes ('B  it says the held upload NOT TAKEN, by name (' + $named.Count + ' line)') ($named.Count -eq 1)
    Yes ('   and counts it (' + $notTaken + ')') ($notTaken -eq 1)
    Yes ('   and not as NO ACCESS (' + $denied + ')') ($denied -eq 0)

    # ---- C ------------------------------------------------------------------
    $in = Join-Path $stage 'site\uploads'
    Yes 'C  the other uploads are taken' ((Test-Path -LiteralPath (Join-Path $in 'gallery\a.png')) -and (Test-Path -LiteralPath (Join-Path $in 'c.webm')))
    Yes '   and the held one is not in the stage at all' (-not (Test-Path -LiteralPath (Join-Path $in 'gallery\busy.png')))
    Yes ('   and two files are counted taken (' + $took + ')') ($took -eq 2)

    # ---- D ------------------------------------------------------------------
    $at = [regex]::Match($text, '(?m)^if \(\$notTaken\) \{\s*\r?\n\s*throw')
    $kept = $text.IndexOf('Note ("  kept ')
    $zipped = $text.IndexOf('[System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)')
    Yes 'D  the run fails on a NOT TAKEN upload' ($at.Success)
    Yes '   after the archive is made and retention has run' ($at.Success -and $zipped -gt 0 -and $kept -gt $zipped -and $at.Index -gt $kept)
} finally {
    if ($hold) { $hold.Dispose() }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
