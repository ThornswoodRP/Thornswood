<#
  test-8937-post-files.ps1

      pwsh -NoProfile -File tests\test-8937-post-files.ps1

  #8937. Screenshots on a Discord forum post never reached a thread: GitHub's
  API takes no file, so Patrick copied each one out of Discord by hand. The
  bot keeps a copy of each file on the box (bot_posts.py keep_files), and
  Read-PostFiles.ps1, a gate verb that only reads, brings an issue's files
  down. Checked here:
    1. the gate runs it as a verb that only reads, with -Issue and its own
       out folder, and the folder it reads is the bot's;
    2. the reader copies every kept file of the issue, and nothing of
       another issue or a half-written .part file, and prints no file's
       inside;
    3. it refuses a line that is not an issue number, a missing -Out, and an
       issue with no files.
  Nothing leaves this machine: the folders are scratch folders of its own.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$fails = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { Write-Host "PASS  $what" } else { Write-Host "FAIL  $what"; $script:fails++ }
}

Write-Host 'the verb'
$verbs = [IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/gate/verbs.json')) | ConvertFrom-Json
$verb = $verbs.verbs.PSObject.Properties['Read-PostFiles']
Yes 'the gate runs Read-PostFiles.ps1 as a verb that only reads, with -Issue and its own out folder' (
    $null -ne $verb -and $verb.Value.script -eq 'scripts/vps/Read-PostFiles.ps1' -and $verb.Value.onlyReads -eq $true -and
    $verb.Value.out -eq '-Out' -and (@($verb.Value.params.PSObject.Properties.Name) -join ',') -eq 'Issue' -and
    $verb.Value.params.Issue -eq '^[0-9]{1,6}$')
$reader = Join-Path $repo 'scripts/vps/Read-PostFiles.ps1'
$readerText = [IO.File]::ReadAllText($reader)
$bot = [IO.File]::ReadAllText((Join-Path $repo 'bot/bot_posts.py'))
Yes 'it reads the folder the bot keeps them in: post-files in the bot''s data folder' (
    $readerText.Contains("'C:\Thornswood-Bot\data\post-files'") -and $bot.Contains("POST_FILES = os.path.join(DATA_DIR, 'post-files')") -and
    $readerText.Contains("Join-Path `$Folder ([string][int]`$Issue)") -and $bot.Contains('os.path.join(folder or POST_FILES, str(int(number)))'))
Yes 'the issue text names the verb that brings them down' ($bot.Contains("'Read-PostFiles -Issue <this issue>'"))

Write-Host ''
Write-Host 'the reader'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-8937-' + [guid]::NewGuid().ToString('N'))
$kept = Join-Path $tmp 'post-files'
$secret = 'INSIDE-A-FILE-' + [guid]::NewGuid().ToString('N')
New-Item -ItemType Directory -Force -Path (Join-Path $kept '8907'), (Join-Path $kept '8908') | Out-Null
[IO.File]::WriteAllText((Join-Path $kept '8907\aaaa-1-shot.png'), "png $secret")
[IO.File]::WriteAllText((Join-Path $kept '8907\bbbb-1-log.txt'), 'a log')
[IO.File]::WriteAllText((Join-Path $kept '8907\cccc-1-half.png.part'), 'half written')
[IO.File]::WriteAllText((Join-Path $kept '8908\dddd-1-other.png'), 'another issue')
$out = Join-Path $tmp 'out'
$said = & pwsh -NoProfile -File $reader -Folder $kept -Issue 8907 -Out $out 2>&1 | Out-String
$code = $LASTEXITCODE
$got = @(Get-ChildItem -LiteralPath (Join-Path $out '8907') -File -ErrorAction SilentlyContinue | ForEach-Object Name | Sort-Object)
Yes 'it writes every kept file of the issue, and exits 0' ($code -eq 0 -and ($got -join ',') -eq 'aaaa-1-shot.png,bbbb-1-log.txt')
Yes 'the copies are the files as kept' ([IO.File]::ReadAllText((Join-Path $out '8907\aaaa-1-shot.png')) -eq "png $secret")
Yes 'nothing of another issue comes down' (-not (Test-Path -LiteralPath (Join-Path $out '8908')))
Yes 'it prints each name and size, and nothing from inside a file' (
    $said.Contains('aaaa-1-shot.png') -and $said.Contains('2 file(s) for #8907') -and -not $said.Contains($secret))

$said = & pwsh -NoProfile -File $reader -Folder $kept -Issue '8907;whoami' -Out $out 2>&1 | Out-String
Yes 'a line that is not an issue number is refused' ($LASTEXITCODE -eq 1 -and $said.Contains('STOP.'))
$said = & pwsh -NoProfile -File $reader -Folder $kept -Issue 8907 2>&1 | Out-String
Yes 'a missing -Out is refused' ($LASTEXITCODE -eq 1 -and $said.Contains('-Out'))
$said = & pwsh -NoProfile -File $reader -Folder $kept -Issue 1234 -Out $out 2>&1 | Out-String
Yes 'an issue with no files kept says so and exits 1' ($LASTEXITCODE -eq 1 -and $said.Contains('no files for #1234'))

Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ''
Write-Host ("{0}" -f $(if ($fails) { "$fails failed" } else { 'all passed' }))
exit $(if ($fails) { 1 } else { 0 })
