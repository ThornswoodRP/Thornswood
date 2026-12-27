<#
  test-4152-dev-settings-rewrite.ps1

      pwsh -NoProfile -File .\scripts\tests\test-4152-dev-settings-rewrite.ps1

  #4152. Deploy-DevGamemode.ps1's settings block rewrote the dev server's
  server-settings.json only when one of a list of checks found something
  different, and that list was kept apart from what the block wrote.
  forbiddenReloot and forbiddenBaseContainer, which stop people relooting
  containers, were written but never checked, so a box missing them kept
  them missing whenever nothing else moved. Now the block sets every key it
  owns first and writes the file when the result is not what it read.

  HOW. The same as test-dev-deploy-pass.ps1: the settings block is lifted out
  of the script, expanded here with the values the script would have, and run
  in the PowerShell the box runs it in against a server-settings.json in a
  temp folder. Nothing connects to anything.

    A  a box that already holds every setting is left as it was, byte for
       byte, and says so;
    B  a box missing forbiddenReloot, missing forbiddenBaseContainer, or with
       a type left out of forbiddenReloot, has the file written with both
       lists as live has them, and keeps the old file;
    C  the same right settings with their keys in another order are left as
       they were;
    D  every key the block always sets ($DevSettingsKeys, read from the
       script), taken out on its own, has the file written with it back.

  Writes only under its own temp folder.
#>
[CmdletBinding()]
param()
$env:THORNSWOOD_HARNESS = '1'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Windows.ps1')
$boxPs = Get-BoxPowerShell
$here = $PSScriptRoot
if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent (Split-Path -Parent $here)
$script = Join-Path $repo 'scripts\deploy\Deploy-DevGamemode.ps1'
. (Join-Path $repo 'scripts\deploy\ServerOrder.ps1')
$fullIndexDefText = 'function Get-ThornswoodFullIndex {' + "`n" + (Get-Command Get-ThornswoodFullIndex).Definition + "`n}"
# And where a new character starts, sent up with it: the creation cellar.
$script:startDef = 'function Get-ThornswoodCreationStart {' + "`n" + (Get-Command Get-ThornswoodCreationStart).Definition + "`n}`n" +
                   'function Test-ThornswoodCreationStart {' + "`n" + (Get-Command Test-ThornswoodCreationStart).Definition + "`n}"

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$text = [IO.File]::ReadAllText($script)
$start = $text.IndexOf("Write-Host 'Pointing the dev server at the dev voice service...'")
$open = $text.IndexOf('Remote @"', $start)
$close = $text.IndexOf('"@ | ForEach-Object', $open)
Yes 'the settings block is where it was' ($start -ge 0 -and $open -gt $start -and $close -gt $open)
$body = $text.Substring($open + 'Remote @"'.Length, $close - $open - 'Remote @"'.Length).Trim("`r", "`n")

# The keys the block may set, as the script lists them for the swap.
$m = [regex]::Match($text, '(?s)\$DevSettingsKeys = @\((.*?)\)')
$owned = @([regex]::Matches($m.Groups[1].Value, "'([A-Za-z]+)'") | ForEach-Object { $_.Groups[1].Value })
# Of those, the ones it sets on every run, whatever it is asked: a line of
# their own that is not under an if.
$always = @($owned | Where-Object { [regex]::IsMatch($body, '(?m)^`\$s \| Add-Member -NotePropertyName ' + $_ + '\b') })
Yes ('the script lists ' + $owned.Count + ' keys, and sets ' + $always.Count + ' of them on every run (' + ($always -join ', ') + ')') ($owned.Count -ge 18 -and $always -contains 'forbiddenReloot' -and $always -contains 'forbiddenBaseContainer')

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-4152-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
$p = Join-Path $tmp 'server-settings.json'

function Run-Block([string]$json) {
    Get-ChildItem -LiteralPath $tmp -Filter 'server-settings.json.before-*' | Remove-Item -Force
    [IO.File]::WriteAllText($p, $json, (New-Object Text.UTF8Encoding $false))
    $rootWin = $tmp
    $orderWire = ''
    $remotePlugins = 'C:/nowhere'
    $fullIndexDef = $fullIndexDefText
    $startDef = $script:startDef
    $lightDef = ''
    $devRecordLight = $false
    $VoicePort = 7789
    $maxOnline = 0
    $seats = 0
    $LoadOrderRefuse = ''
    $RequirePass = ''
    $Npcs = ''
    $expanded = $ExecutionContext.InvokeCommand.ExpandString($body)
    $file = Join-Path $tmp 'block.ps1'
    [IO.File]::WriteAllText($file, $expanded, (New-Object Text.UTF8Encoding $true))
    $said = & $boxPs -NoProfile -ExecutionPolicy Bypass -File $file 2>&1 | ForEach-Object { "$_" }
    $now = [IO.File]::ReadAllText($p)
    return [pscustomobject]@{
        Said = ($said -join "`n"); Code = $LASTEXITCODE; Same = ($now -ceq $json)
        After = ($now | ConvertFrom-Json)
        Kept = @(Get-ChildItem -LiteralPath $tmp -Filter 'server-settings.json.before-*').Count
    }
}

$reloot = @('CONT', 'WEAP', 'ARMO', 'AMMO', 'MISC', 'ALCH', 'INGR', 'BOOK', 'SLGM', 'SCRL', 'LIGH', 'KEYM', 'NOTE')
function Right {
    return [ordered]@{
        port = 7787; thornswoodVoicePort = 7789; thornswoodServer = 'dev'
        equipmentSlotCheckEnabled = $false; equipmentSpellCheckEnabled = $false; equipmentInventoryCheckEnabled = $false; equipItemAttemptEnabled = $true
        npcAllowCrimeFaction = $true; npcAllowEssential = $true
        forbiddenReloot = $reloot; forbiddenBaseContainer = @('CONT')
        loadOrder = @('C:/p/Skyrim.esm', 'C:/p/Thornswood-Content.esp'); maxPlayers = 10
        # The creation cellar, where a new character starts (ServerOrder.ps1).
        startPoints = @([ordered]@{ pos = @(1568, -224, 0); worldOrCell = '0x0102A000'; angleZ = 180 })
    }
}
function Json($o) { return ($o | ConvertTo-Json -Depth 10) }
function Lists($a) { return ((@($a.forbiddenReloot) -join ',') -eq ($reloot -join ',') -and (@($a.forbiddenBaseContainer) -join ',') -eq 'CONT') }

try {
    # ---- A ------------------------------------------------------------------
    $r = Run-Block (Json (Right))
    Yes ('A  a box that holds every setting is left as it was, byte for byte (exit ' + $r.Code + ')') ($r.Code -eq 0 -and $r.Same -and $r.Kept -eq 0)
    Yes '   and says it is already right' ($r.Said -match 'thornswoodVoicePort is already 7789, both equipment checks are already off, and the load order is already right')

    # ---- B ------------------------------------------------------------------
    $o = Right; $o.Remove('forbiddenReloot')
    $r = Run-Block (Json $o)
    Yes 'B  a box missing forbiddenReloot has it written as live has it' (-not $r.Same -and (Lists $r.After))
    Yes '   and the old file is kept' ($r.Kept -eq 1)
    $o = Right; $o.Remove('forbiddenBaseContainer')
    $r = Run-Block (Json $o)
    Yes '   a box missing forbiddenBaseContainer has it written' (-not $r.Same -and (Lists $r.After) -and $r.Kept -eq 1)
    $o = Right; $o.forbiddenReloot = @($reloot | Where-Object { $_ -ne 'INGR' })
    $r = Run-Block (Json $o)
    Yes '   a forbiddenReloot with a type left out has the whole list written' (-not $r.Same -and (Lists $r.After) -and $r.Kept -eq 1)
    Yes '   and the rest is as it was' ($r.After.port -eq 7787 -and $r.After.maxPlayers -eq 10 -and @($r.After.loadOrder)[0] -eq 'C:/p/Skyrim.esm')

    # ---- C ------------------------------------------------------------------
    $o = Right; $back = [ordered]@{}
    foreach ($k in @($o.Keys)[($o.Count - 1)..0]) { $back[$k] = $o[$k] }
    $r = Run-Block (Json $back)
    Yes 'C  the same settings with their keys in another order are left as they were' ($r.Same -and $r.Kept -eq 0)

    # ---- D ------------------------------------------------------------------
    $missed = @()
    foreach ($k in $always) {
        $o = Right
        if ($o.Contains($k)) { $o.Remove($k) }
        $r = Run-Block (Json $o)
        if ($r.Same -or -not ($r.After.PSObject.Properties.Name -contains $k)) { $missed += $k }
    }
    Yes ('D  each of the ' + $always.Count + ' keys set on every run, taken out on its own, is written back' + $(if ($missed.Count) { ' (not: ' + ($missed -join ', ') + ')' } else { '' })) ($missed.Count -eq 0)
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
