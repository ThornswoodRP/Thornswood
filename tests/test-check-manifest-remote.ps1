<#
  test-check-manifest-remote.ps1

      pwsh -NoProfile -File .\tests\test-check-manifest-remote.ps1

  scripts\mods\Check-Manifest.ps1: the two scripts it runs on the VPS (find the
  server root on C:, then read the manifests under it) and what it does with
  their answer. The real script runs as a child from a scratch copy of the
  repo whose scripts\vps\Vps.ps1 and Send-Script.ps1 are stubs: the "remote"
  script runs here, in a child of the same PowerShell, with C:\ swapped for a
  scratch folder standing in for the VPS's C: drive. No ssh, no network.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Shell = (Get-Process -Id $PID).Path
$script:pass = 0; $script:fail = 0
# A FAIL line carries what Check-Manifest.ps1 printed and its exit code, indented
# under it. On the gate's Windows share two runs of 30 Nov 2026 failed
# different checks (the light ones, then the UNREADABLE one) that pass on
# every other run and on Linux, and the line said nothing of why.
$script:lastRun = $null
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else {
        $script:fail++; Write-Host "FAIL  $what"
        if ($script:lastRun) {
            Write-Host ('      exit ' + $script:lastRun.Code + ', and it printed:')
            foreach ($l in ($script:lastRun.Out -split "\r?\n" | Where-Object { $_.Trim() })) { Write-Host ('      ' + $l) }
        }
    }
}
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-manifest-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$Fake = Join-Path $T 'repo'; $Drive = Join-Path $T 'vpsC'; $Client = Join-Path $T 'client'; $Log = Join-Path $T 'remote.log'
function W([string]$p, [string]$t) { [void][IO.Directory]::CreateDirectory((Split-Path -Parent $p)); [IO.File]::WriteAllText($p, $t, (New-Object Text.UTF8Encoding($false))) }
$base = 'Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'
function Server([string]$rel, [string[]]$order, [string]$dataDir = '', [string[]]$light = $null) {
    $root = Join-Path $Drive $rel
    $settings = if ($dataDir) { '{"dataDir":"' + $dataDir + '"}' } else { '{}' }
    W (Join-Path $root 'server-settings.json') $settings
    if ($order) {
        # A server that loads light plugins (#1715) writes them apart, in light
        # order, and its whole order is the full plugins then the light ones.
        $h = @{ loadOrder = @($order) + @($light | Where-Object { $_ }); mods = @($order | ForEach-Object { @{ filename = $_ } }) }
        if ($null -ne $light) { $h.light = @($light | ForEach-Object { @{ filename = $_ } }) }
        $doc = ($h | ConvertTo-Json -Depth 4)
        $d = if ($dataDir) { $dataDir } else { 'data' }
        W (Join-Path $root "$d\manifest.json") $doc
        W (Join-Path $root "$d\client\manifest.json") $doc
    }
}
function Reset { if (Test-Path -LiteralPath $Drive) { Remove-Item -LiteralPath $Drive -Recurse -Force }; [void][IO.Directory]::CreateDirectory($Drive); if (Test-Path -LiteralPath $Log) { Remove-Item -LiteralPath $Log -Force } }
function Run([string[]]$a) {
    $ErrorActionPreference = 'Continue'
    $out = & $Shell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $Fake 'scripts\mods\Check-Manifest.ps1') @a -Client $Client -NoPause 2>&1 | Out-String
    $script:lastRun = @{ Code = $LASTEXITCODE; Out = $out }
    return $script:lastRun
}

try {
    foreach ($d in 'scripts\mods', 'scripts\vps', 'launcher\app') { [void][IO.Directory]::CreateDirectory((Join-Path $Fake $d)) }
    [IO.File]::Copy((Join-Path $Repo 'scripts\mods\Check-Manifest.ps1'), (Join-Path $Fake 'scripts\mods\Check-Manifest.ps1'))
    [IO.File]::Copy((Join-Path $Repo 'scripts\mods\LoadOrder.ps1'), (Join-Path $Fake 'scripts\mods\LoadOrder.ps1'))
[void][IO.Directory]::CreateDirectory((Join-Path $Fake 'scripts\release'))
[IO.File]::Copy((Join-Path $Repo 'scripts\release\Read-JsonFile.ps1'), (Join-Path $Fake 'scripts\release\Read-JsonFile.ps1'))
[IO.File]::Copy((Join-Path $Repo 'scripts\release\SevenZip.ps1'), (Join-Path $Fake 'scripts\release\SevenZip.ps1'))
    W (Join-Path $Fake 'scripts\vps\Vps.ps1') "function Get-ThornswoodVpsUser { 'stub-user' }`nfunction Get-ThornswoodVpsAddress { '192.0.2.1' }`n"
    $q = { param($s) $s.Replace("'", "''") }
    W (Join-Path $Fake 'scripts\vps\Send-Script.ps1') @"
function Invoke-ThornswoodRemote {
    param([string]`$Target, [string[]]`$SshArgs, [string]`$Script)
    Add-Content -LiteralPath '$(& $q $Log)' -Value ('remote ' + `$Target)
    `$body = `$Script.Replace("'C:\'", "'$(& $q (& $q ($Drive + '\')))'")
    `$f = Join-Path '$(& $q $T)' ('remote-' + [Guid]::NewGuid().ToString('N') + '.ps1')
    [IO.File]::WriteAllText(`$f, `$body, (New-Object Text.UTF8Encoding(`$true)))
    `$was = `$ErrorActionPreference; `$ErrorActionPreference = 'Continue'
    try { & '$(& $q $Shell)' -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `$f 2>&1 | ForEach-Object { "`$_" } }
    finally { `$ErrorActionPreference = `$was; Remove-Item -LiteralPath `$f -Force -ErrorAction SilentlyContinue }
}
"@
    # The client: five masters, A.esp, B.esp, enabled in that order.
    foreach ($m in @($base) + @('A.esp', 'B.esp')) { $h = [byte[]]::new(24); [Text.Encoding]::ASCII.GetBytes('TES4').CopyTo($h, 0); W (Join-Path $Client "Game\Data\$m") ''; [IO.File]::WriteAllBytes((Join-Path $Client "Game\Data\$m"), $h) }
    W (Join-Path $Client 'Profile\LocalAppData\plugins.txt') "*A.esp`r`n*B.esp`r`n"
    $order = @($base) + @('A.esp', 'B.esp')

    # 1. Live and dev beside each other on C:.
    Reset
    Server 'Thornswood-Server' $order
    Server 'Thornswood-Server-Dev' (@($base) + @('A.esp'))
    $r = Run @()
    Yes 'the remote is asked as the configured user at the configured address' ((Get-Content -LiteralPath $Log)[0] -eq 'remote stub-user@192.0.2.1')
    Yes 'both roots are found on the first pass' ($r.Out -match 'ROOT .*Thornswood-Server\b' -and $r.Out -match 'ROOT .*Thornswood-Server-Dev')
    Yes '  the live one is read without -Dev' ($r.Out -match 'reading .*Thornswood-Server \(live\)')
    Yes '  and its two copies of the manifest count once' ($r.Out -match 'same list as above, not counted twice' -and $r.Out -match 'server wants\s+7 plugins')
    Yes '  against this build: identical' ($r.Out -match 'POSITION BY POSITION: identical' -and $r.Code -eq 0)
    $r = Run @('-Dev')
    Yes '-Dev reads the -Dev root' ($r.Out -match 'reading .*Thornswood-Server-Dev \(dev\)' -and $r.Out -match 'server wants\s+6 plugins')
    Yes '  and says the build has one the dev server does not list, with dev advice' ($r.Out -match 'B\.esp' -and $r.Out -match 'one list runs out')
    Yes '  and exits 1, because the lists differ (#4760)' ($r.Code -eq 1)

    # 2. A server one level down, in a folder with [ ] in its name.
    Reset
    Server 'Games\[Thornswood] Server' $order
    $r = Run @()
    Yes 'the second pass finds a server one folder down, [ ] in its name' ($r.Out -match 'ROOT .*\[Thornswood\] Server')
    Yes '  and reads its manifest' ($r.Out -match 'server wants\s+7 plugins' -and $r.Code -eq 0)

    # 3. A root with an apostrophe, and a dataDir of its own.
    Reset
    Server "O'Neill Server" $order 'world data'
    $r = Run @()
    Yes "a root with an apostrophe is read (it broke the remote script's quoting)" ($r.Out -match "server wants\s+7 plugins" -and $r.Out -match "dataDir\s+.*O'Neill Server[\\/]world data")

    # 4. Nothing there.
    Reset
    $r = Run @()
    Yes 'no server-settings.json anywhere: exit 1, saying so' ($r.Code -eq 1 -and $r.Out -match 'No server-settings\.json anywhere on C:')
    Server 'Thornswood-Server' $order
    $r = Run @('-Dev')
    Yes '-Dev with no dev root: exit 1, naming vps-dev-instance.ps1' ($r.Code -eq 1 -and $r.Out -match 'No dev server on the box' -and $r.Out -match 'vps-dev-instance\.ps1')

    # 5. A root with no manifest yet.
    Reset
    Server 'Thornswood-Server' @()
    $r = Run @()
    Yes 'a server that has written no manifest: exit 1, saying it has not started' ($r.Code -eq 1 -and $r.Out -match 'has not written a manifest')

    # What to do next, for each result (#4803). Each one says the step, not
    # only the finding, and Fix is said as what Fix does: it copies back a
    # collection plugin Vortex has deployed or staged, takes Thornswood's own
    # from the release the launcher is on (#7048), and puts the server's order into the list.
    $deployed = 'copies back a collection plugin Vortex has deployed or staged'
    $ours = 'takes Thornswood''s own plugins from the release the launcher is on'
    Reset
    Server 'Thornswood-Server' @()
    Server 'Thornswood-Server-Dev' @()
    $r = Run @()
    Yes 'next: no manifest names the line in the server''s log that says why, and the live restart' ($r.Out -match 'the load order manifest was NOT published' -and $r.Out -match 'Restart-Server\.ps1 -Service game')
    $r = Run @('-Dev')
    Yes 'next:   and with -Dev, the dev restart' ($r.Out -match 'the load order manifest was NOT published' -and $r.Out -match 'Restart-Server\.ps1 -Service dev')

    Reset
    Server 'Thornswood-Server' (@($order) + @('C.esp'))
    $r = Run @()
    Yes 'next: a plugin the server wants that you lack says Fix takes ours from the release the launcher is on and copies back what Vortex has' ($r.Out -match 'Press Fix' -and $r.Out -match $ours -and $r.Out -match $deployed)
    Yes 'next:   and one Vortex has no copy of: Vortex, with the Thornswood profile active, Deploy' ($r.Out -match 'with the Thornswood profile active' -and $r.Out -match 'press Deploy')
    Server 'Thornswood-Server-Dev' (@($order) + @('C.esp'))
    $r = Run @('-Dev')
    Yes 'next:   with -Dev: Vortex for a collection plugin, or the dev server brought up to the build' ($r.Out -match 'with the Thornswood profile active' -and $r.Out -match 'Deploy-DevGamemode\.ps1 -LoadOrder')

    Reset
    Server 'Thornswood-Server' (@($base) + @('A.esp'))
    Server 'Thornswood-Server-Dev' (@($base) + @('A.esp'))
    $r = Run @()
    Yes 'next: a plugin you have that the server does not list: Fix switches off one this build does not enable, an update brings the rest' ($r.Out -match 'Fix switches it off' -and $r.Out -match 'take the update')
    Yes 'next:   and never a redeploy of the live server' ($r.Out -match 'Do not redeploy')
    $r = Run @('-Dev')
    Yes 'next:   with -Dev: the dev server brought up to the build' ($r.Out -match 'Deploy-DevGamemode\.ps1 -LoadOrder')

    Reset
    Server 'Thornswood-Server' (@($base) + @('B.esp', 'A.esp'))
    $r = Run @()
    Yes 'next: an order that parts company says what Fix does, not that it downloads nothing' ($r.Out -notmatch 'downloads nothing' -and $r.Out -match 'Fix puts the server''s order into this build''s plugin list')

    Reset
    Server 'Thornswood-Server' $order
    $plugFile = Join-Path $Client 'Profile\LocalAppData\plugins.txt'
    $plugKept = [IO.File]::ReadAllText($plugFile)
    [IO.File]::Delete($plugFile)
    $r = Run @()
    W $plugFile $plugKept
    Yes 'next: no plugins.txt says -Client names the wrong folder or Thornswood-Setup.exe did not finish' ($r.Out -match 'No plugins\.txt at' -and $r.Out -match '-Client' -and $r.Out -match 'Thornswood-Setup\.exe')

    Reset
    Server 'Thornswood-Server' $order
    W (Join-Path $Drive 'Thornswood-Server\data\client\manifest.json') '{ not json'
    $r = Run @()
    Yes 'next: an UNREADABLE copy names the line in the server''s log and the restart' ($r.Out -match 'UNREADABLE' -and $r.Out -match 'the load order manifest was NOT published' -and $r.Out -match 'Restart-Server\.ps1 -Service game')

    # 6. The server order differs in the middle.
    Reset
    Server 'Thornswood-Server' (@($base) + @('B.esp', 'A.esp'))
    $r = Run @('-Full')
    Yes 'an order that parts company names the slot and says to press Fix, not redeploy' ($r.Out -match 'part company at slot 6' -and $r.Out -match 'Press Fix' -and $r.Out -match 'Do not redeploy')
    Yes '  and -Full prints the server list' ($r.Out -match '\s7\s+A\.esp')
    Yes '  and exits 1 (#4760)' ($r.Code -eq 1)

    # 7. The exit code for each finding (#4760). Until then every one of these
    # printed its finding and exited 0, so whatever ran it read a pass.
    Reset
    Server 'Thornswood-Server' (@($order) + @('C.esp'))
    $r = Run @()
    Yes 'a plugin the server wants that the build does not have: named, exit 1' ($r.Out -match 'the server wants that you DO NOT have' -and $r.Out -match 'C\.esp' -and $r.Code -eq 1)

    Reset
    Server 'Thornswood-Server' $order
    W (Join-Path $Drive 'Thornswood-Server\data\client\manifest.json') '{ not json'
    $r = Run @()
    Yes 'a manifest copy that cannot be read: named UNREADABLE, exit 1, though the other copy matches' ($r.Out -match 'UNREADABLE' -and $r.Out -match 'POSITION BY POSITION: identical' -and $r.Code -eq 1)

    Reset
    Server 'Thornswood-Server' $order
    $plug = Join-Path $Client 'Profile\LocalAppData\plugins.txt'
    $kept = [IO.File]::ReadAllText($plug)
    [IO.File]::Delete($plug)
    $r = Run @()
    Yes 'no plugins.txt in the build to compare: says so, exit 1' ($r.Out -match 'No plugins\.txt at' -and $r.Code -eq 1)
    W $plug $kept

    $r = Run @()
    Yes 'and with it back, identical: exit 0' ($r.Out -match 'POSITION BY POSITION: identical' -and $r.Code -eq 0)

    $head = [IO.File]::ReadAllText((Join-Path $Repo 'scripts\mods\Check-Manifest.ps1'))
    Yes 'its header says when it exits 0 and when 1' ($head -match '(?s)^<#.*Exit 0 when.*Exit 1\s+when.*#>')

    # 8. Light plugins (#4128). A server that loads them names them in its
    # light list, and in its whole order after the full plugins. The client's
    # check walks the full plugins against mods and the light ones against
    # light, so this compares each with each: a correct client with
    # Thornswood-Last.esp light, last, is told nothing is missing.
    foreach ($l in 'Small.esp', 'Thornswood-Last.esp') {
        $h = [byte[]]::new(24); [Text.Encoding]::ASCII.GetBytes('TES4').CopyTo($h, 0); [BitConverter]::GetBytes([uint32]0x200).CopyTo($h, 8)
        W (Join-Path $Client "Game\Data\$l") ''; [IO.File]::WriteAllBytes((Join-Path $Client "Game\Data\$l"), $h)
    }
    $light = 'Small.esp', 'Thornswood-Last.esp'
    W $plugFile "*A.esp`r`n*B.esp`r`n*Small.esp`r`n*Thornswood-Last.esp`r`n"
    Reset
    Server 'Thornswood-Server' $order '' $light
    $r = Run @()
    Yes 'light: a correct client with Thornswood-Last.esp light is told it has every plugin the server wants' ($r.Out -match 'you have every plugin the server wants' -and $r.Out -notmatch 'DO NOT have')
    Yes '  and nothing the server does not list' ($r.Out -match 'you have nothing the server does not list')
    Yes '  and the full plugins match position by position' ($r.Out -match 'POSITION BY POSITION: identical')
    Yes '  and the light plugins match in order too' ($r.Out -match 'LIGHT PLUGINS, IN ORDER: identical')
    Yes '  and it counts each list on its own' ($r.Out -match 'server wants\s+7 plugins and 2 light plugins' -and $r.Out -match 'you have\s+7 .* and 2 light')

    W $plugFile "*A.esp`r`n*B.esp`r`n*Small.esp`r`n"
    $r = Run @()
    Yes 'light: a client without Thornswood-Last.esp is told the server wants it' ($r.Out -match 'DO NOT have' -and $r.Out -match '(?m)^\s+Thornswood-Last\.esp\s*$')
    Yes '  and its full plugins still match' ($r.Out -match 'POSITION BY POSITION: identical')

    W $plugFile "*A.esp`r`n*B.esp`r`n*Thornswood-Last.esp`r`n*Small.esp`r`n"
    $r = Run @()
    Yes 'light: light plugins in another order are named where they part' ($r.Out -match 'LIGHT PLUGINS, IN ORDER: they part company at light slot 1' -and $r.Out -match 'server: Small\.esp' -and $r.Out -match 'you:\s+Thornswood-Last\.esp')

    W $plugFile "*A.esp`r`n*B.esp`r`n*Small.esp`r`n*Thornswood-Last.esp`r`n"
    Reset
    Server 'Thornswood-Server' $order
    $r = Run @()
    Yes 'light: a server with no light list loads none, so a client''s light plugins are left out, not called extra' ($r.Out -match 'you have nothing the server does not list' -and $r.Out -match 'POSITION BY POSITION: identical' -and $r.Out -notmatch 'LIGHT PLUGINS, IN ORDER')
    W $plugFile $plugKept
}
finally { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue }
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }