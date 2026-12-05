<#
  test-4853-backup-copy-checked.ps1

      pwsh -NoProfile -File .\tests\test-4853-backup-copy-checked.ps1

  #4853. Backup-Server.ps1 brought the encrypted zip down with scp and only
  asked whether a file was there after. scp's exit code was never read, so a
  copy cut off part way left a short file that was printed in green as the
  backup, while the server's copy had already gone with its run's folder.

  This runs the whole of Backup-Server.ps1 from a copy of scripts\vps, with
  the box, the run's folder and scp stood in, so nothing leaves this machine.
  The stand-in box says what the real gather says, the SHA-256 line among it;
  the stand-in scp writes the copy it is told to (a real encrypted backup
  made here with Protect-BackupZip.ps1, or a short one) and ends with the
  code it is told to. Restore-Backup.ps1 is the real one.

    A  scp that ends 1 after leaving a short file: stops in red, says scp's
       code, deletes the file, and calls nothing taken;
    B  scp that ends 0 with a short file: stops, the copy is not the
       server's, deleted;
    C  a whole copy and the passphrase here: opens, ends 0, called taken;
    D  a whole copy and the wrong passphrase: stops, did not open, kept as
       the only copy;
    E  a whole copy and no passphrase here: stops, kept, says where;
    F  a box that does not say the SHA-256: stops before scp is asked.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$src = Join-Path $repo 'scripts\vps'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('ts-4853-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = @{}
foreach ($n in 'TS4853_SAYS', 'TS4853_COPY', 'TS4853_CODE', 'TS4853_ASKED') { $saved[$n] = [Environment]::GetEnvironmentVariable($n) }
try {
    $vps = Join-Path $work 'scripts\vps'
    $mods = Join-Path $work 'scripts\mods'
    $null = New-Item -ItemType Directory -Force -Path $vps, $mods
    foreach ($n in 'Backup-Server.ps1', 'Protect-BackupZip.ps1', 'Restore-Backup.ps1') { Copy-Item -LiteralPath (Join-Path $src $n) -Destination $vps }
    $utf8 = New-Object Text.UTF8Encoding $false
    [IO.File]::WriteAllText((Join-Path $vps 'Send-Script.ps1'), @'
function Get-ThornswoodVpsUser { 'x' }
function Get-ThornswoodVpsAddress { '127.0.0.1' }
function Invoke-ThornswoodRemote { param($Target, $SshArgs, $Script) @(($env:TS4853_SAYS -split '\|') | Where-Object { $_ }) }
function Invoke-ThornswoodNative($c) { & $c }
function scp {
    [IO.File]::WriteAllText($env:TS4853_ASKED, 'asked')
    if ($env:TS4853_COPY) { [IO.File]::Copy($env:TS4853_COPY, [string]$args[-1], $true) }
    $global:LASTEXITCODE = [int]$env:TS4853_CODE
}
'@, $utf8)
    [IO.File]::WriteAllText((Join-Path $mods 'OnBox.ps1'), @'
function Open-ThornswoodOnBoxFolder { param($Target, $SshArgs) [pscustomobject]@{ Said = @(); Made = $true; Run = 'C:\Windows\Temp\run'; Far = 'C:/Windows/Temp/run' } }
function Close-ThornswoodOnBoxFolder($box) { [pscustomobject]@{ Gone = $true; Told = $true; Said = @() } }
function Get-ThornswoodOnBoxHoldScript { param($Run) '' }
'@, $utf8)

    # A real encrypted backup with one character in it, as the box makes it.
    . (Join-Path $src 'Protect-BackupZip.ps1')
    $stage = Join-Path $work 'stage'
    $forms = Join-Path $stage 'game\world\changeForms'
    $null = New-Item -ItemType Directory -Force -Path $forms
    [IO.File]::WriteAllText((Join-Path $forms '0.json'), '{"formDesc":"ff000a01","profileId":5001,"isDeleted":false}')
    $zip = Join-Path $work 'made.zip'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)
    $phrase = 'a passphrase for the test only'
    Protect-ThornswoodBackupZip -Zip $zip -Enc ($zip + '.enc') -Pass $phrase
    $whole = $zip + '.enc'
    $hash = (Get-FileHash -LiteralPath $whole -Algorithm SHA256).Hash
    $bytes = [IO.File]::ReadAllBytes($whole)
    $short = Join-Path $work 'short.enc'
    [IO.File]::WriteAllBytes($short, $bytes[0..([int]($bytes.Length / 2))])
    $key = Join-Path $work 'key.txt'; [IO.File]::WriteAllText($key, $phrase)
    $badKey = Join-Path $work 'bad.txt'; [IO.File]::WriteAllText($badKey, 'not the passphrase')

    $pwsh = (Get-Process -Id $PID).Path
    $takesKey = ([IO.File]::ReadAllText((Join-Path $src 'Backup-Server.ps1'))) -match '\[string\]\$KeyFile'
    $boxSays = 'took      game\world   1 file(s)|sha256    ' + $hash + '|zip       0.1 MB, encrypted'
    function Run([string]$says, [string]$copy, [int]$code, [string]$keyFile) {
        $out = Join-Path $work ('out-' + [Guid]::NewGuid().ToString('N'))
        $asked = Join-Path $work ('asked-' + [Guid]::NewGuid().ToString('N'))
        $env:TS4853_SAYS = $says; $env:TS4853_COPY = $copy; $env:TS4853_CODE = [string]$code; $env:TS4853_ASKED = $asked
        # A script with no -KeyFile (main before #4853) is run without it, so
        # what it does with the copy shows, not a refused parameter.
        $more = $(if ($takesKey) { @('-KeyFile', $keyFile) } else { @() })
        # The run opens the copy with Restore-Backup.ps1, which writes the
        # decrypted zip to %TEMP%. Windows always has one; a Linux runner does
        # not, so the run is given one in this harness's own folder.
        $temp = $env:TEMP; $env:TEMP = Join-Path $work 'temp'
        try { $o = @(& $pwsh -NoProfile -File (Join-Path $vps 'Backup-Server.ps1') -NoPause -Out $out @more 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE }
        finally { $env:TEMP = $temp }
        return [pscustomobject]@{
            Code = $code; Said = ($o -join "`n"); Asked = (Test-Path -LiteralPath $asked)
            Got = @(Get-ChildItem -LiteralPath $out -Filter '*.enc' -File -ErrorAction SilentlyContinue)
        }
    }
    function Show($r) { Write-Host ('      it said: ' + (($r.Said -split "`n" | Select-Object -Last 12) -join ' | ')) }

    # ---- A ------------------------------------------------------------------
    $r = Run $boxSays $short 1 $key
    $ok = $r.Code -eq 1 -and $r.Said -match 'STOP\. scp ended with code 1' -and $r.Got.Count -eq 0 -and $r.Said -notmatch 'MB, opens'
    Yes ('A  scp that ends 1 after a short file: stops, says its code, deletes it, nothing taken (exit ' + $r.Code + ', ' + $r.Got.Count + ' left)') $ok
    if (-not $ok) { Show $r }

    # ---- B ------------------------------------------------------------------
    $r = Run $boxSays $short 0 $key
    $ok = $r.Code -eq 1 -and $r.Said -match 'STOP\. The copy that came down is not the one the server made' -and $r.Got.Count -eq 0 -and $r.Said -notmatch 'MB, opens'
    Yes ('B  scp that ends 0 with a short file: stops, not the server''s copy, deleted (exit ' + $r.Code + ', ' + $r.Got.Count + ' left)') $ok
    if (-not $ok) { Show $r }

    # ---- C ------------------------------------------------------------------
    $r = Run $boxSays $whole 0 $key
    $ok = $r.Code -eq 0 -and $r.Said -match 'byte for byte' -and $r.Said -match 'MB, opens' -and $r.Got.Count -eq 1 -and (Get-FileHash -LiteralPath $r.Got[0].FullName -Algorithm SHA256).Hash -eq $hash
    Yes ('C  a whole copy and the passphrase: opens, ends 0, called taken (exit ' + $r.Code + ')') $ok
    if (-not $ok) { Show $r }

    # ---- D ------------------------------------------------------------------
    $r = Run $boxSays $whole 0 $badKey
    $ok = $r.Code -eq 1 -and $r.Said -match 'came down whole but did not open' -and $r.Got.Count -eq 1 -and $r.Said -notmatch 'MB, opens'
    Yes ('D  a whole copy and the wrong passphrase: stops, did not open, kept (exit ' + $r.Code + ', ' + $r.Got.Count + ' kept)') $ok
    if (-not $ok) { Show $r }

    # ---- E ------------------------------------------------------------------
    $r = Run $boxSays $whole 0 (Join-Path $work 'no-key-here.txt')
    $ok = $r.Code -eq 1 -and $r.Said -match 'no backup passphrase at .*no-key-here\.txt' -and $r.Got.Count -eq 1
    Yes ('E  a whole copy and no passphrase here: stops, kept, says where (exit ' + $r.Code + ')') $ok
    if (-not $ok) { Show $r }

    # ---- F ------------------------------------------------------------------
    $r = Run 'took      game\world   1 file(s)|zip       0.1 MB, encrypted' $whole 0 $key
    $ok = $r.Code -eq 1 -and $r.Said -match 'did not say the SHA-256' -and -not $r.Asked -and $r.Got.Count -eq 0
    Yes ('F  a box that does not say the SHA-256: stops before scp is asked (exit ' + $r.Code + ')') $ok
    if (-not $ok) { Show $r }
} finally {
    foreach ($n in $saved.Keys) { [Environment]::SetEnvironmentVariable($n, $saved[$n]) }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
