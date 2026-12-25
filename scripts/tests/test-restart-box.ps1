<#
  test-restart-box.ps1

      pwsh -NoProfile -File scripts/tests/test-restart-box.ps1

  scripts/vps/Restart-Box.ps1 installs the Windows updates the box waits on
  and restarts the box, only while nobody is on the live or the dev server
  (Patrick, 29 Nov 2026, #7496: updates and a restart in the wipe window).

  HOW. NEVER TOUCHES WINDOWS. It runs Restart-Box.ps1 here with -Layer:
  stand-ins for every function in it that touches Windows (the box guard,
  the administrator check, the UDP ports, Windows Update and the restart),
  with the two server folders in a scratch folder that holds a real
  server-settings.json and online.json. It checks: -Check lists what waits
  and changes nothing, even with somebody on; a restart refuses while
  somebody is on, while a count cannot be read, and when it does not run as
  an administrator; with nobody on it restarts, and with -Updates it installs
  first; an update that can ask for input is skipped and said; an update that
  fails stops it before the restart; a failure partway restarts nothing. And
  that every command in it that changes or reads Windows sits inside a layer
  function.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent (Split-Path -Parent $Here)
$Box = Join-Path (Join-Path (Join-Path $repo 'scripts') 'vps') 'Restart-Box.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('restart-box-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null

function Put-Server([string]$name, [int]$port, $online) {
    $root = Join-Path $scratch $name
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'data') | Out-Null
    Set-Content -LiteralPath (Join-Path $root 'server-settings.json') -Value ('{"port":' + $port + ',"dataDir":"data"}')
    $f = Join-Path (Join-Path $root 'data') 'online.json'
    if ($null -eq $online) { Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue }
    elseif ($online -is [string]) { Set-Content -LiteralPath $f -Value $online }
    else { Set-Content -LiteralPath $f -Value ('{"now":' + $online + '}') }
    return $root
}

# One run: the layer is written fresh each time from what the case asks.
function Run-Box([hashtable]$case, [string[]]$switches) {
    $live = Put-Server 'live' 7777 $case.LiveOn
    $dev = Put-Server 'dev' 7778 $case.DevOn
    $log = Join-Path $scratch 'calls.txt'
    Set-Content -LiteralPath $log -Value ''
    $updates = @($case.Updates | ForEach-Object { "@{ Title = '$($_.Title)'; Ask = `$$($_.Ask); Item = '$($_.Title)' }" }) -join ', '
    $fails = @($case.Fail | ForEach-Object { "'$_'" }) -join ', '
    $layer = Join-Path $scratch 'layer.ps1'
    $text = @"
`$ServerRoots = @('$live', '$dev')
function Get-ThornswoodBoxRefusal { return '$($case.NotBox)' }
function Test-Elevated { return `$$(-not $case.NotAdmin) }
function Test-PortOpen([int]`$Port) { return `$true }
function Get-WaitingUpdates { Add-Content -LiteralPath '$log' -Value 'search'; return , @($updates) }
function Install-WaitingUpdates(`$List) {
    Add-Content -LiteralPath '$log' -Value ('install ' + ((@(`$List | ForEach-Object { `$_.Title })) -join ','))
    if ('$($case.Throw)') { throw '$($case.Throw)' }
    `$f = @($fails)
    return , @(`$List | ForEach-Object { @{ Title = `$_.Title; Ok = (`$f -notcontains `$_.Title); Code = `$(if (`$f -contains `$_.Title) { 4 } else { 2 }) } })
}
function Invoke-BoxRestart([int]`$Seconds) { Add-Content -LiteralPath '$log' -Value ('restart ' + `$Seconds) }
"@
    Set-Content -LiteralPath $layer -Value $text
    $out = @(& pwsh -NoProfile -File $Box @switches -Layer $layer 2>&1 | ForEach-Object { [string]$_ })
    $code = $LASTEXITCODE
    $calls = @(Get-Content -LiteralPath $log | Where-Object { $_ })
    return @{ Out = $out; Code = $code; Calls = $calls; Text = ($out -join "`n") }
}

$two = @(@{ Title = 'KB1 cumulative'; Ask = $false }, @{ Title = 'KB2 defender'; Ask = $false })

try {
    $r = Run-Box @{ LiveOn = 3; DevOn = 0; Updates = $two } @('-Check')
    Yes '-Check lists each waiting update and who is on, and ends 0' ($r.Code -eq 0 -and $r.Text -match 'WAITING KB1 cumulative' -and $r.Text -match 'WAITING KB2 defender' -and $r.Text -match 'ROOM .*live: running, 3 on')
    Yes '  and installs and restarts nothing, even with somebody on' (($r.Calls -join '|') -eq 'search' -and $r.Text -match 'NOTE .*a restart now would be refused')

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = @() } @('-Check')
    Yes '-Check with nothing waiting says so' ($r.Code -eq 0 -and $r.Text -match 'WAITING no update is waiting')

    $r = Run-Box @{ LiveOn = 2; DevOn = 0; Updates = $two } @('-Updates')
    Yes 'somebody on the live server: nothing is installed or restarted, and it ends 1' ($r.Code -eq 1 -and $r.Text -match 'STOP .*has 2 on' -and @($r.Calls | Where-Object { $_ -like 'install*' -or $_ -like 'restart*' }).Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 1; Updates = @() } @()
    Yes 'somebody on the dev server: no restart' ($r.Code -eq 1 -and @($r.Calls | Where-Object { $_ -like 'restart*' }).Count -eq 0)

    $r = Run-Box @{ LiveOn = 'not json'; DevOn = 0; Updates = @() } @()
    Yes 'a count that does not read: no restart' ($r.Code -eq 1 -and $r.Text -match 'cannot say who is on' -and @($r.Calls | Where-Object { $_ -like 'restart*' }).Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = @(); NotAdmin = $true } @()
    Yes 'not an administrator: no restart' ($r.Code -eq 1 -and $r.Text -match 'not run as an administrator' -and $r.Calls.Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = @(); NotBox = 'this is a Windows workstation' } @('-Check')
    Yes 'not the box: it stops before reading anything' ($r.Code -eq 1 -and $r.Text -match 'STOP this is a Windows workstation' -and $r.Calls.Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = $two } @()
    Yes 'nobody on, no -Updates: it restarts with two minutes'' grace and installs nothing' ($r.Code -eq 0 -and ($r.Calls -join '|') -eq 'restart 120' -and $r.Text -match 'RESTARTING the box at')

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = $two } @('-Updates')
    Yes '-Updates with nobody on: it installs each waiting update, then restarts' ($r.Code -eq 0 -and ($r.Calls -join '|') -eq 'search|install KB1 cumulative,KB2 defender|restart 120' -and
        $r.Text -match 'INSTALLED KB1 cumulative' -and $r.Text -match 'INSTALLED KB2 defender')

    $ask = @(@{ Title = 'KB3 asks'; Ask = $true }, @{ Title = 'KB1 cumulative'; Ask = $false })
    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = $ask } @('-Updates')
    Yes 'an update that can ask for input is skipped and said, and the rest go in' ($r.Code -eq 0 -and $r.Text -match 'SKIPPED KB3 asks' -and ($r.Calls -join '|') -eq 'search|install KB1 cumulative|restart 120')

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = $two; Fail = @('KB2 defender') } @('-Updates')
    Yes 'an update that fails: it is named and the box is not restarted' ($r.Code -eq 1 -and $r.Text -match 'FAILED KB2 defender \(Windows Update result 4\)' -and
        $r.Text -match 'INSTALLED KB1 cumulative' -and @($r.Calls | Where-Object { $_ -like 'restart*' }).Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = $two; Throw = 'download failed' } @('-Updates')
    Yes 'a failure partway: it says where and restarts nothing' ($r.Code -eq 1 -and $r.Text -match 'STOP it failed partway, at: download failed' -and @($r.Calls | Where-Object { $_ -like 'restart*' }).Count -eq 0)

    $r = Run-Box @{ LiveOn = 0; DevOn = 0; Updates = @() } @('-Updates')
    Yes '-Updates with nothing waiting still restarts' ($r.Code -eq 0 -and ($r.Calls -join '|') -eq 'search|restart 120')

    # Every command that reads or changes Windows sits in a layer function, so
    # the stand-ins above are the whole of what this run did not do for real.
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($Box, [ref]$null, [ref]$null)
    $layerNames = 'Get-ThornswoodBoxRefusal', 'Test-Elevated', 'Test-PortOpen', 'Get-WaitingUpdates', 'Install-WaitingUpdates', 'Invoke-BoxRestart'
    $touchers = 'Get-CimInstance', 'Get-NetUDPEndpoint', 'shutdown.exe', 'Restart-Computer', 'New-Object'
    $outside = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | Where-Object {
        $name = $_.GetCommandName()
        if ($touchers -notcontains $name) { return $false }
        if ($name -eq 'New-Object' -and $_.Extent.Text -notmatch '-ComObject') { return $false }
        $p = $_.Parent
        while ($p -and -not ($p -is [System.Management.Automation.Language.FunctionDefinitionAst])) { $p = $p.Parent }
        -not ($p -and $layerNames -contains $p.Name)
    })
    Yes 'every command that touches Windows is inside a layer function' ($outside.Count -eq 0)
    $layerDefs = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | ForEach-Object { $_.Name })
    Yes '  and each layer function is defined before the layer is loaded' (@($layerNames | Where-Object { $layerDefs -notcontains $_ }).Count -eq 0)
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
