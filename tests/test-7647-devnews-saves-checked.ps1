<#
  test-7647-devnews-saves-checked.ps1

      pwsh -NoProfile -File .\tests\test-7647-devnews-saves-checked.ps1

  #7647. Set-DevNews.ps1 asks for the webhook, asks Discord which channel it
  posts into, and only then saves it. Since #7354 it handed Discord-Hook.ps1
  a variable that was never set, so Discord-Hook.ps1 asked for the address a
  second time and saved that paste, which nothing had checked. No harness ran
  the save: tests\test-4248-discord-hook-unreachable.ps1 runs it with -Check.

  Set-DevNews.ps1 runs whole here, from a copy of the scripts it loads, with
  two stand-ins: the copy's Ask, which in the real one asks Discord, says
  every address posts into the channel bot\dev-channel.txt names and writes
  down the address it was asked about; and scripts\vps\Remote.ps1, which in
  the real one runs the save on the VPS, writes down the address it was
  handed. The paste comes on standard input, as Read-ThornswoodSecret reads it
  with no keyboard, with a second address after it that nothing should read.

    A  the save hands the VPS the address Discord was asked about, and the
       second line is never read or saved;
    B  it says it saved, and exits 0;
    C  a webhook in another channel is still refused and nothing is saved;
    D  the check sees the old state: the call as it was, -Url $ss, saves the
       second paste.

  Nothing reaches Discord or the VPS. Writes only under the temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path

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
function Read-Or([string]$file) { if (Test-Path -LiteralPath $file) { return ([IO.File]::ReadAllText($file)).Trim() } else { return '' } }

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-7647-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    foreach ($rel in 'scripts/ops/Set-DevNews.ps1', 'scripts/ops/Discord-Hook.ps1', 'scripts/vps/Send-Secret.ps1',
                     'scripts/vps/Send-Script.ps1', 'scripts/vps/Vps.ps1') {
        $dest = Join-Path $T $rel
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
        Copy-Item -LiteralPath (Join-Path $repo $rel) -Destination $dest
    }
    $staff = '111111111111111111'
    Put (Join-Path $T 'bot/dev-channel.txt') $staff
    $asked = Join-Path $T 'asked.txt'
    $saved = Join-Path $T 'saved.txt'

    # The VPS: what it was handed to save, as Discord-Hook.ps1's save sends it.
    $vps = @'
param([string]$Body, [System.Security.SecureString]$Secret)
if ($Secret) {
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secret)
    try { [IO.File]::WriteAllText('SAVED', [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
    'SAVED'
} else { 'NOHOOK' }
'@
    Put (Join-Path $T 'scripts/vps/Remote.ps1') $vps.Replace("'SAVED', ", "'" + $saved.Replace("'", "''") + "', ")

    # Discord: every address posts into $channel, and the one asked about is
    # written down.
    $real = Join-Path $T 'scripts/ops/Set-DevNews.ps1'
    $src = [IO.File]::ReadAllText($real)
    $askAt = $src.IndexOf('function Ask($url) {')
    Yes 'the script asks Discord in one function, Ask' ($askAt -ge 0)
    function With-Ask([string]$text, [string]$channel) {
        $stub = "function Ask(`$url) {`n  [IO.File]::WriteAllText('" + $asked.Replace("'", "''") + "', `$url)`n" +
                "  return @{ ok = `$true; channel = '$channel'; name = 'stand-in'; guild = '1'; why = '' }`n}`nfunction Ask-Real(`$url) {"
        return $text.Replace('function Ask($url) {', $stub)
    }
    function Run([string]$script, [string[]]$lines) {
        foreach ($f in $asked, $saved) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(($lines -join "`n") | & $pwshExe -NoProfile -NonInteractive -File $script -NoPause 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap }
        return [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($o -join "`n") }
    }
    $hookA = 'https://discord.com/api/webhooks/222222222222222222/' + ('a' * 68)
    $hookB = 'https://discord.com/api/webhooks/333333333333333333/' + ('b' * 68)

    # ---- A, B ---------------------------------------------------------------
    Put $real (With-Ask $src $staff)
    $r = Run $real @($hookA, $hookB)
    Yes 'A  Discord was asked about the address pasted' ((Read-Or $asked) -eq $hookA)
    Yes 'A  and that address is the one the VPS was handed' ((Read-Or $saved) -eq $hookA)
    Yes 'A  and the second line was never saved' ((Read-Or $saved) -ne $hookB -and $r.Text -notmatch 'The dev webhook address')
    Yes ('B  it says it saved, and exits 0 (exit ' + $r.Code + ')') ($r.Code -eq 0 -and $r.Text -match 'Saved on the VPS')
    if ($r.Code -ne 0) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

    # ---- C ------------------------------------------------------------------
    Put $real (With-Ask $src '999999999999999999')
    $r = Run $real @($hookA)
    Yes 'C  a webhook in another channel is refused, and nothing is saved' ($r.Code -eq 1 -and $r.Text -match 'NOT #staff-news' -and -not (Test-Path -LiteralPath $saved))

    # ---- D ------------------------------------------------------------------
    $call = "-Name dev -Save -Url (ConvertTo-SecureString `$url -AsPlainText -Force)"
    Yes 'D  the script hands over the address it checked' ($src.Contains($call))
    Put $real (With-Ask ($src.Replace($call, '-Name dev -Save -Url $ss')) $staff)
    $r = Run $real @($hookA, $hookB)
    Yes 'D  the call as it was saves the second paste, so A fails on it' ((Read-Or $saved) -eq $hookB)
}
finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
