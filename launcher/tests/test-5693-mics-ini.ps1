<#
  test-5693-mics-ini.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5693-mics-ini.ps1

  #5693, part of #4351. Mics.Apply rewrites the game's Thornswood.ini at every
  Play: the voice port, the voice address and socket, and it takes out an old
  MicrophoneName line. Everything else in that file is the person's: their
  keys, set from Settings in the game, their comments, and the bytes they were
  written in. test-4667 runs Apply but reads the result back as text, so a
  change that re-ends every line, drops a byte order mark, mangles a byte that
  is not UTF-8 or rewrites a key Apply does not own passes it.

  This builds the real launcher (tests\Launcher-Csc.ps1, as test-4667 does),
  runs the shipped Mics.Apply on scratch ini files and compares every byte:
    A. the shipped template's shape (launcher\Thornswood.ini, as ThornIni
       writes it: UTF-8 with no mark, CRLF here, VoicePort under [Chat], no
       VoiceUrl or VoiceSocketUrl): only VoicePort changes, and the two
       address lines are added at the end with the file's own line end;
    B. [Voice] with its keys already there, LF, an old MicrophoneName line,
       and two keys that only start like Apply's (VoicePortal, VoiceUrlBackup):
       Apply's own lines change, MicrophoneName goes, the others stay;
    C. a byte order mark, CRLF, a byte that is not UTF-8 in a comment and no
       end on the last line: the mark and the byte are kept, the last line
       takes the file's line end before the added lines, which end as it did;
    D. no file: Apply writes none.

  No microphone, Steam, launcher or game is opened; the microphone is a name
  set in the config, so Windows is never asked. Needs the .NET SDK the
  launcher builds with; Windows-only parts of the launcher are not called, so
  it runs on every gate share that has the SDK.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$pass = 0; $fail = 0
function Yes([string]$name, [bool]$ok, [string]$why = '') {
    if ($ok) { $script:pass++; Write-Host "PASS  $name" }
    else { $script:fail++; Write-Host ("FAIL  $name" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done { Write-Host ''; Write-Host "$pass passed, $fail failed"; if ($fail) { exit 1 }; exit 0 }

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# Every character one byte (Latin-1), after the mark when asked, so a test can
# say exactly which bytes it wants.
$latin = [Text.Encoding]::Latin1
function Bytes([string]$text, [bool]$mark) {
    $body = $latin.GetBytes($text)
    if (-not $mark) { return ,$body }
    return ,([byte[]](@(0xEF, 0xBB, 0xBF) + $body))
}
function Show([byte[]]$b) { return $latin.GetString($b).Replace("`r", '\r').Replace("`n", '\n') }
function Same([string]$name, [string]$file, [byte[]]$want) {
    $got = [IO.File]::ReadAllBytes($file)
    $ok = $got.Length -eq $want.Length
    for ($i = 0; $ok -and $i -lt $got.Length; $i++) { $ok = $got[$i] -eq $want[$i] }
    Yes $name $ok $(if ($ok) { '' } else { 'got ' + (Show $got) + ' wanted ' + (Show $want) })
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-5693-' + [Guid]::NewGuid().ToString('n'))
[void][IO.Directory]::CreateDirectory($work)
try {
    $asm = $null
    try { $asm = Add-LauncherAssembly; Yes 'the launcher, with the shipped Mics.cs, builds' $true }
    catch { Yes 'the launcher, with the shipped Mics.cs, builds' $false $_.Exception.Message }
    if (-not $asm) { Done }
    $ct = $asm.GetType('Thornswood.Config', $true)
    $mt = $asm.GetType('Thornswood.Mics', $true)
    $pt = $asm.GetType('Thornswood.Paths', $true)
    $apply = $mt.GetMethod('Apply')

    $cfg = [Activator]::CreateInstance($ct)
    $cfg.MicrophoneName = 'Fixture microphone'
    $cfg.VoicePort = '7789'
    $url = [string]$cfg.VoiceBase()
    $sock = [string]$cfg.VoiceSocket()
    Yes ('the config names a voice address and socket to write (' + $url + ', ' + $sock + ')') ($url.Length -gt 0 -and $sock.Length -gt 0)

    $pt.GetField('Game').SetValue($null, $work)
    $ini = [IO.Path]::Combine($work, 'Data\SKSE\Plugins\Thornswood.ini')
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($ini))

    # A. The template's shape.
    $head = "; Thornswood`r`n;`r`n; Keys for the pieces this server adds.`r`n`r`n[Emotes]`r`n`r`n; Opens the wheel. G.`r`nWheelKey = 34`r`n`r`n[Chat]`r`nChatKey = 28`r`n`r`n; The chat and the voice service live on the same port.`r`n"
    $tail = "`r`n[People]`r`nPartyKey = 25`r`n`r`n[Voice]`r`n`r`n; Hold to talk. V.`r`nPushToTalk = 47`r`nMicrophone = 1`r`n`r`n[Tools]`r`nMarkKey = 66`r`n"
    [IO.File]::WriteAllBytes($ini, (Bytes ($head + "VoicePort = 7778`r`n" + $tail) $false))
    $said = [string]$apply.Invoke($null, @($cfg))
    Same 'A. the template: only VoicePort changes, and the address lines are added at the end with its CRLF' $ini (
        Bytes ($head + "VoicePort = 7789`r`n" + $tail + "VoiceUrl = $url`r`nVoiceSocketUrl = $sock`r`n") $false)
    Yes ('A. and Apply names the microphone for the log (' + $said + ')') ($said -ceq 'Fixture microphone')

    # B. The keys already there, LF, an old microphone line, and two look-alikes.
    $b1 = "[Voice]`nPushToTalk = 47`n"
    $b2 = "VoicePortal = keep this`nVoiceUrlBackup = https://keep.example`n"
    $b3 = "; a comment that says VoicePort = 1 stays`nVoiceModeKey = 48`n"
    [IO.File]::WriteAllBytes($ini, (Bytes ($b1 + "MicrophoneName = old`n" + "VoicePort = 7778`n" + $b2 + "VoiceUrl = https://old.example`n" + "  VoiceSocketUrl=wss://old.example/ws`n" + $b3) $false))
    $null = $apply.Invoke($null, @($cfg))
    Same 'B. keys already there: VoicePort, VoiceUrl and VoiceSocketUrl change in place, MicrophoneName goes, look-alike keys and the rest stay, LF kept' $ini (
        Bytes ($b1 + "VoicePort = 7789`n" + $b2 + "VoiceUrl = $url`n" + "VoiceSocketUrl = $sock`n" + $b3) $false)

    # C. A mark, CRLF, a byte that is not UTF-8 (0xE9, cp1252's e acute, as
    # Notepad's ANSI writes it) and no end on the last line.
    $c = "; caf" + [char]0xE9 + " notes`r`n[Voice]`r`nPushToTalk = 47"
    [IO.File]::WriteAllBytes($ini, (Bytes $c $true))
    $null = $apply.Invoke($null, @($cfg))
    Same 'C. a mark, a byte that is not UTF-8 and an unended last line: kept, and the added lines do not run into it' $ini (
        Bytes ($c + "`r`nVoicePort = 7789`r`nVoiceUrl = $url`r`nVoiceSocketUrl = $sock") $true)

    # D. No file.
    [IO.File]::Delete($ini)
    $null = $apply.Invoke($null, @($cfg))
    Yes 'D. with no Thornswood.ini, Apply writes none' (-not [IO.File]::Exists($ini))
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
Done
