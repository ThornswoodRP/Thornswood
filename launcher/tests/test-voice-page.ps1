<#
  test-voice-page.ps1

      pwsh -NoProfile -File .\launcher\tests\test-voice-page.ps1

  The launcher's half of the Voice page in the game's own Settings
  (launcher\app\VoicePage.cs): the volume, the noise filter and the
  microphone picked in the game reach the launcher's voice, and the game is
  told which microphones there are.

  Compiles the real launcher and runs it without a window: the two files as
  they are read and written, how loud the mix plays at a volume, that a
  picked microphone or a filter turned off opens another stream, and the file
  channel itself on a made-up game folder in a temp folder.

  No microphone, launcher or game is opened.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $repo 'tests/Launcher-Csc.ps1')
$dll = Build-LauncherCode -Launcher -File @((Join-Path $PSScriptRoot 'voice-page/VoicePageCases.cs')) -Exe -Main 'Thornswood.VoicePageCases'
$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-voice-page-' + [guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $work)
try {
    Invoke-LauncherExe $dll $work
    $code = $LASTEXITCODE
}
finally { Remove-Item -LiteralPath $work -Recurse -Force }
exit $code
