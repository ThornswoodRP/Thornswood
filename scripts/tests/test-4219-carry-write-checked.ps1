<#
  test-4219-carry-write-checked.ps1

      pwsh -NoProfile -File .\scripts\tests\test-4219-carry-write-checked.ps1

  #4219. ServerSettings.ps1's three carry blocks run on the box with no Stop.
  When the settings could not be written into the stage, or the server's own
  copy could not be copied there, the next line still said CARRIED with the
  hash of whatever file the stage held, and Deploy-Server.ps1 takes that line
  as carried.

  This runs each block the way the box runs it, as a script of its own with
  no Stop, on a scratch root, and holds:
    C. the carry ($settingsCarryBlock): when the stage's settings cannot be
       written, CARRY REFUSED, the reason named, no CARRIED line, the stage
       cleared; when they can, CARRIED with the written file's sha256.
    K. the gamemode-only copy ($settingsKeepBlock): when the server's
       settings cannot be copied into the stage, the same; when they can,
       CARRIED with the copy's sha256.
    S. the store copy ($settingsStoreBlock): the same for the copy, and,
       with a recorded order, for the write of the new order.
  A write is made to fail by leaving the file read-only; an account that
  writes past that (root on Linux) skips those cases and says so. A copy is
  made to fail by a folder of the same name in the way.

  Nothing leaves this machine. Scratch files go under the temp folder.
#>
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent (Split-Path -Parent $Here)
$env:THORNSWOOD_HARNESS = '1'

$script:pass = 0; $script:fail = 0; $script:skip = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$utf8 = New-Object Text.UTF8Encoding($false)
. (Join-Path (Join-Path $repo 'tests') 'Windows.ps1')   # $OnWindows, Get-BoxPowerShell (#2957)

. (Join-Path $repo 'scripts\deploy\ServerSettings.ps1')
. (Join-Path $repo 'scripts\deploy\ServerOrder.ps1')

# Read-only, the way Windows and Linux each say it.
function Lock-File([string]$p) {
    if ($OnWindows) { [IO.File]::SetAttributes($p, [IO.FileAttributes]::ReadOnly) }
    else { [IO.File]::SetUnixFileMode($p, [IO.UnixFileMode]'UserRead, GroupRead, OtherRead') }
}
function Unlock-Tree([string]$dir) {
    foreach ($f in @(Get-ChildItem -LiteralPath $dir -Recurse -File -Force -ErrorAction SilentlyContinue)) {
        if ($OnWindows) { [IO.File]::SetAttributes($f.FullName, [IO.FileAttributes]::Normal) }
        else { [IO.File]::SetUnixFileMode($f.FullName, [IO.UnixFileMode]'UserRead, UserWrite, GroupRead, OtherRead') }
    }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4219-carry-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null

# Whether a read-only file stops this account's writes at all.
$probe = Join-Path $T 'probe.txt'
[IO.File]::WriteAllText($probe, 'x')
Lock-File $probe
$locks = $true
try { [IO.File]::WriteAllText($probe, 'y'); $locks = $false } catch { }
if (-not $locks) { Write-Host 'this account writes past a read-only file, so the cases that need a write to fail are skipped here' -ForegroundColor Yellow }

$far = ($T -replace '\\', '/') + '/plugins/'
$order = @('Skyrim.esm', 'Update.esm', 'Thornswood-Content.esp' | ForEach-Object { $far + $_ })
function Settings { [ordered]@{ port = 7777; thornswoodRequirePass = $true; name = 'Thornswood'; loadOrder = $order; startPoints = @([ordered]@{ pos = @(1568, -224, 0); worldOrCell = '0x0202A000'; angleZ = 180 }) } }

function New-Root([string]$name) {
    $r = Join-Path $T $name
    New-Item -ItemType Directory -Force -Path (Join-Path $r 'plugins'), (Join-Path $r 'stage') | Out-Null
    [IO.File]::WriteAllText((Join-Path $r 'server-settings.json'), ((Settings) | ConvertTo-Json -Depth 10), $utf8)
    return $r
}
# The box runs each as a script of its own, with no Stop and inside no try:
# ServerSettings.ps1's text, the lines Deploy-Server puts after it, then the
# block (Deploy-Server.ps1's $carryScript). So does this, in a PowerShell of
# its own.
$pwsh = Get-BoxPowerShell
$settingsText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\deploy\ServerSettings.ps1'))
$orderFns = 'function Get-ThornswoodFullIndex {' + "`n" + (Get-Command Get-ThornswoodFullIndex).Definition + "`n}`r`n" +
            'function Test-ThornswoodPluginLight {' + "`n" + (Get-Command Test-ThornswoodPluginLight).Definition + "`n}`r`n"
function Run-Block([string]$root, [string]$vars, [string]$block) {
    $f = Join-Path $T ('run-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
    $text = $settingsText + "`r`n" + "`$Root = '$root'`r`n`$Stage = 'stage'`r`n" + $vars + $block
    [IO.File]::WriteAllText($f, $text, $utf8)
    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& $pwsh -NoProfile -NonInteractive -File $f 2>$null | ForEach-Object { "$_".Trim() }) } finally { $ErrorActionPreference = $eap }
    return [pscustomobject]@{ Lines = $o; Text = ($o -join "`n"); Stage = (Test-Path -LiteralPath (Join-Path $root 'stage')) }
}
function Refused($r, [string]$why) {
    return ($r.Lines -contains 'CARRY REFUSED' -and -not @($r.Lines | Where-Object { $_ -like 'CARRIED*' }).Count -and $r.Text -match $why -and -not $r.Stage)
}
function Carried($r, [string]$file) {
    return (@($r.Lines | Where-Object { $_ -eq ('CARRIED ' + (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()) }).Count -eq 1 -and $r.Lines -notcontains 'CARRY REFUSED')
}
# A folder named server-settings.json inside one of the same name: a copy
# onto it can neither replace it nor land inside it.
function Block-Copy([string]$root) {
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'stage/server-settings.json/server-settings.json') | Out-Null
}

$carryVars = '$ReleaseKeys = @(''loadOrder'')' + "`r`n" + (Get-ThornswoodAskedLine ([ordered]@{})) + (Get-ThornswoodDropLine @())
try {
    Write-Host 'C. the carry'
    if ($locks) {
        $r = New-Root 'c1'
        [IO.File]::WriteAllText((Join-Path $r 'stage/server-settings.json'), ((Settings) | ConvertTo-Json -Depth 10), $utf8)
        Lock-File (Join-Path $r 'stage/server-settings.json')
        $o = Run-Block $r $carryVars $settingsCarryBlock
        Unlock-Tree $r
        Yes 'the stage''s settings cannot be written: CARRY REFUSED, no CARRIED line, the stage cleared' (Refused $o 'cannot be written into the stage')
    } else { $script:skip++ }
    $r = New-Root 'c2'
    [IO.File]::WriteAllText((Join-Path $r 'stage/server-settings.json'), ((Settings) | ConvertTo-Json -Depth 10), $utf8)
    $o = Run-Block $r $carryVars $settingsCarryBlock
    Yes 'they can be written: CARRIED with the written file''s sha256' (Carried $o (Join-Path $r 'stage/server-settings.json'))

    Write-Host ''
    Write-Host 'K. the gamemode-only copy'
    $r = New-Root 'k1'
    Block-Copy $r
    $o = Run-Block $r "`$WantRecord = 'none'`r`n" $settingsKeepBlock
    Yes 'the server''s settings cannot be copied into the stage: CARRY REFUSED, no CARRIED line, the stage cleared' (Refused $o 'cannot be copied into the stage')
    Yes '  and it does not say the server keeps its settings' ($o.Text -notmatch 'keeps its own settings')
    $r = New-Root 'k2'
    $o = Run-Block $r "`$WantRecord = 'none'`r`n" $settingsKeepBlock
    Yes 'they can be copied: CARRIED with the copy''s sha256' (Carried $o (Join-Path $r 'stage/server-settings.json'))

    Write-Host ''
    Write-Host 'S. the store copy'
    $r = New-Root 's1'
    Block-Copy $r
    $o = Run-Block $r "`$WasRecord = 'none'`r`n" $settingsStoreBlock
    Yes 'the server''s settings cannot be copied into the stage: CARRY REFUSED, no CARRIED line, the stage cleared' (Refused $o 'cannot be copied into the stage')
    Yes '  and it does not say the server keeps its settings' ($o.Text -notmatch 'keeps its own settings')
    $wire = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((@('Skyrim.esm', 'Update.esm', 'New.esp', 'Thornswood-Content.esp') -join "`n")))
    $orderVars = "`$WasRecord = 'none'`r`n`$OrderWire = '$wire'`r`n`$LoadsLight = `$false`r`n" + $orderFns
    if ($locks) {
        # The server's file read-only, so its copy in the stage is too, and
        # the new order cannot be written over it.
        $r = New-Root 's2'
        Lock-File (Join-Path $r 'server-settings.json')
        $o = Run-Block $r $orderVars $settingsStoreBlock
        Unlock-Tree $r
        Yes 'with a recorded order that cannot be written into the stage: CARRY REFUSED, no CARRIED line, the stage cleared' (Refused $o 'new order cannot be written into the stage')
    } else { $script:skip++ }
    $r = New-Root 's3'
    $o = Run-Block $r $orderVars $settingsStoreBlock
    Yes 'with a recorded order that can be written: CARRIED with the written file''s sha256' (Carried $o (Join-Path $r 'stage/server-settings.json'))
} finally {
    Unlock-Tree $T
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:skip) { Write-Host ("{0} case(s) skipped: this account writes past a read-only file" -f $script:skip) }
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
exit ([int]($script:fail -gt 0))
