<#
  test-4174-devnews-clear.ps1

      pwsh -NoProfile -File .\tests\test-4174-devnews-clear.ps1

  #4174. Set-DevNews.ps1 -Clear said it forgot the webhook and that dev
  releases went back to telling nobody. It only took away bot\dev-webhook.txt
  on this machine, which a save had already taken away; the copy on the VPS,
  which every release reads, stayed, so dev releases kept posting.

  Set-DevNews.ps1, Discord-Hook.ps1 and Publish-Discord.ps1 run whole here,
  from a copy of the scripts they load, against a stand-in VPS:
  scripts\vps\Remote.ps1 in the copy runs what it is sent here, with
  C:\Thornswood-Bot\webhooks taken to a temp folder. Discord is never asked:
  the copy's Invoke-RestMethod writes down any post and sends nothing.

    A  -Clear takes the dev webhook off the VPS and the copy off this
       machine, says it took each, and exits 0;
    B  afterwards Discord-Hook.ps1 has no dev webhook to give, and a dev
       release posts nothing and says #staff-news was not told;
    C  it says the webhook still posts for anyone with its address until it
       is deleted in Discord, and the help says the same;
    D  a VPS that cannot be asked: it takes nothing away, here or there,
       says so, and exits 1;
    E  with nothing set, it says there was none on either, and exits 0.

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
function Child([string]$script, [string[]]$arguments) {
    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& $pwshExe -NoProfile -NonInteractive -File $script @arguments 2>&1 | ForEach-Object { [string]$_ }) }
    finally { $ErrorActionPreference = $eap }
    return [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($o -join "`n") }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4174-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    foreach ($rel in @(
        'scripts/ops/Discord-Hook.ps1', 'scripts/ops/Publish-Discord.ps1', 'scripts/ops/Set-DevNews.ps1',
        'scripts/vps/Send-Secret.ps1', 'scripts/vps/Send-Script.ps1', 'scripts/vps/Vps.ps1',
        'scripts/release/Read-JsonFile.ps1', 'scripts/release/Note-Repeats.ps1',
        'scripts/release/Feed-Store.ps1', 'scripts/release/Feed-News.ps1',
        'scripts/release/Feed-Json.ps1', 'scripts/release/RecordShape.ps1', 'scripts/release/Where.ps1',
        'scripts/release/Release-Baseline.ps1', 'scripts/release/Feed-Rules.ps1', 'scripts/release/Release-Name.ps1'
    )) {
        $dest = Join-Path $T $rel
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
        Copy-Item -LiteralPath (Join-Path $repo $rel) -Destination $dest
    }
    $hooks = Join-Path $T 'vps-webhooks'
    $onVps = Join-Path $hooks 'dev.txt'
    $here = Join-Path $T 'bot/dev-webhook.txt'
    $posted = Join-Path $T 'posted.txt'
    $remote = Join-Path $T 'scripts/vps/Remote.ps1'
    $vpsUp = @'
param([string]$Body, $Secret)
$ErrorActionPreference = 'Stop'
& ([scriptblock]::Create($Body.Replace('C:\Thornswood-Bot\webhooks', 'HOOKS')))
'@
    $vpsUp = $vpsUp.Replace('HOOKS', $hooks.Replace("'", "''"))
    $vpsDown = "param([string]`$Body, `$Secret)`nWrite-Error 'ssh: connect to host box.invalid port 22: Connection refused'`nexit 255"
    $hook = 'https://discord.com/api/webhooks/222222222222222222/' + ('a' * 68)

    $setDev = Join-Path $T 'scripts/ops/Set-DevNews.ps1'
    $hookScript = Join-Path $T 'scripts/ops/Discord-Hook.ps1'
    $release = Join-Path $T 'release.ps1'
    $rel = @'
$ErrorActionPreference = 'Stop'
function Invoke-RestMethod { param($Uri) [IO.File]::AppendAllText('POSTED', "posted`n") }
function Invoke-WebRequest { param($Uri) [IO.File]::AppendAllText('POSTED', "posted`n") }
$global:ThornswoodDiscordResult = ''
& (Join-Path $PSScriptRoot 'scripts/ops/Publish-Discord.ps1') -Dev -ReleaseDir (Join-Path $PSScriptRoot 'empty-feed')
Write-Output ('RESULT:' + $global:ThornswoodDiscordResult)
'@
    Put $release $rel.Replace("'POSTED'", "'" + $posted.Replace("'", "''") + "'")

    # ---- A ------------------------------------------------------------------
    Put $remote $vpsUp
    Put $onVps $hook
    Put $here $hook
    $r = Child $setDev @('-Clear', '-NoPause')
    Yes ('A  -Clear exits 0 (exit ' + $r.Code + ')') ($r.Code -eq 0)
    Yes 'A  the webhook on the VPS is gone' (-not (Test-Path -LiteralPath $onVps))
    Yes 'A  and so is the copy on this machine' (-not (Test-Path -LiteralPath $here))
    Yes 'A  it says it took each' ($r.Text -match 'took the dev webhook off the VPS' -and $r.Text -match 'took away the copy on this machine' -and
        $r.Text -match 'Dev releases tell nobody in Discord now')
    if ($r.Code -ne 0) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

    # ---- B ------------------------------------------------------------------
    $h = Child $hookScript @('-Name', 'dev')
    Yes 'B  Discord-Hook.ps1 has no dev webhook to give afterwards' ($h.Code -eq 0 -and -not $h.Text.Trim())
    $p = Child $release @()
    Yes 'B  and a dev release posts nothing' (-not (Test-Path -LiteralPath $posted))
    Yes 'B  and says #staff-news was not told, without calling it a failure' ($p.Text -match 'no dev webhook set up, #staff-news was not told' -and $p.Text -match 'RESULT:\s*$')

    # ---- C ------------------------------------------------------------------
    Yes 'C  it says the webhook still posts for anyone with its address, and where to delete it' (
        $r.Text -match 'still posts for anyone who has its address' -and $r.Text -match 'Edit Channel, Integrations, Webhooks')
    $help = ([IO.File]::ReadAllText($setDev)).Split('#>')[0]
    Yes 'C  and the help says what -Clear takes away and what it does not' (
        $help -match '-Clear\s+takes the dev webhook off the VPS' -and $help -match 'It does not revoke the webhook' -and
        $help -notmatch 'forgets the webhook')

    # ---- D ------------------------------------------------------------------
    Put $onVps $hook
    Put $here $hook
    Put $remote $vpsDown
    $r = Child $setDev @('-Clear', '-NoPause')
    Yes ('D  a VPS that cannot be asked: exit 1 (exit ' + $r.Code + ')') ($r.Code -eq 1)
    Yes 'D  and nothing is taken away, here or there' ((Test-Path -LiteralPath $onVps) -and (Test-Path -LiteralPath $here))
    Yes 'D  and it says so, and that dev releases still post' ($r.Text -match 'nothing was taken away, here or there' -and $r.Text -match 'Dev releases still post where they did')
    Yes 'D  without passing on what ssh said' ($r.Text -notmatch 'Connection refused')

    # ---- E ------------------------------------------------------------------
    Remove-Item -LiteralPath $onVps, $here -Force -ErrorAction SilentlyContinue
    Put $remote $vpsUp
    $r = Child $setDev @('-Clear', '-NoPause')
    Yes 'E  with nothing set it says there was none on either, and exits 0' (
        $r.Code -eq 0 -and $r.Text -match 'there was no dev webhook on the VPS' -and $r.Text -match 'there was no copy on this machine')
}
finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
