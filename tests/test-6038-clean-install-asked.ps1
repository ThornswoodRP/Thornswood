<#
  test-6038-clean-install-asked.ps1

      pwsh -NoProfile -File .\tests\test-6038-clean-install-asked.ps1
      pwsh -NoProfile -File .\tests\test-6038-clean-install-asked.ps1 -CheckPath <another checkout>\scripts\mods\Check-CleanInstall.ps1

  Issue #6038. scripts\mods\Check-CleanInstall.ps1 asks both servers by
  default. When one of them sent no manifest it said "not checked", went on,
  and still ended in exit 0 with "PASS for every server that answered", so a
  run that compared one of the two servers it was asked about read as a pass.

  Since #6038 a server it was asked about and could not read is a check that
  did not happen. This runs the script as a child process against stand-in
  servers on this PC (the script's own -Vps, with the two game ports from a
  VPS file of this run's own through THORNSWOOD_VPS_LOCAL), and holds that:

    1. both servers answer with the install's order: PASS, exit 0;
    2. one answers and matches, the other sends nothing: no PASS, exit 2,
       naming the server that sent nothing;
    3. one answers and differs, the other sends nothing: exit 1 for the
       difference, and the one that sent nothing is named too;
    4. neither answers: exit 2, naming both;
    5. asking only the one that answers (-Server live): PASS, exit 0, as
       before.

  -CheckPath runs the script in another checkout, which is how the copy on
  main before #6038 was shown to fail 2 and 3. Read only apart from files
  under its own temp folder.
#>
[CmdletBinding()]
param(
    [string]$CheckPath
)
$env:THORNSWOOD_HARNESS = '1'

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$shell = Get-BoxPowerShell
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Has([string]$text, [string]$part) { return ($text.IndexOf($part, [StringComparison]::Ordinal) -ge 0) }
# The run's last word was PASS: a line that is PASS alone, or the pass for
# the servers that answered that the script printed before #6038.
function Passed([string]$text) { return [regex]::IsMatch($text, '(?m)^\s*PASS\s*$|PASS for every server') }

$root = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-6038-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $root

$check = if ($CheckPath) { $CheckPath } else { Join-Path $Repo 'scripts/mods/Check-CleanInstall.ps1' }

# A plugin file with a TES4 header; flags 0x1 make it a master.
function Plugin([string]$dir, [string]$name, [uint32]$flags) {
    $b = New-Object byte[] 32
    [Text.Encoding]::ASCII.GetBytes('TES4').CopyTo($b, 0)
    [BitConverter]::GetBytes([uint32]8).CopyTo($b, 4)
    [BitConverter]::GetBytes($flags).CopyTo($b, 8)
    [IO.File]::WriteAllBytes((Join-Path $dir $name), $b)
}
# The zlib crc32 as the server writes it, signed.
function Crc([byte[]]$bytes) {
    [int64]$all = 4294967295
    [int64]$poly = 3988292384
    [int64]$c = $all
    foreach ($x in $bytes) {
        $c = $c -bxor [int64]$x
        for ($k = 0; $k -lt 8; $k++) { if ($c -band 1) { $c = $poly -bxor ($c -shr 1) } else { $c = $c -shr 1 } }
    }
    return [BitConverter]::ToInt32([BitConverter]::GetBytes([uint32](($c -bxor $all) -band $all)), 0)
}
function PluginList([string]$path, [string[]]$lines) {
    [IO.File]::WriteAllText($path, ((@('# plugins') + $lines) -join "`r`n") + "`r`n", (New-Object Text.UTF8Encoding($false)))
}

# A stand-in server: answers every request on its port with the manifest.
# A raw TCP listener on the loopback address, which needs no URL reservation
# on Windows, run in its own runspace until it is stopped.
$serve = {
    param($listener, [string]$body)
    $bytes = [Text.Encoding]::UTF8.GetBytes($body)
    $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`n`r`n")
    while ($true) {
        try { $c = $listener.AcceptTcpClient() } catch { return }
        try {
            $s = $c.GetStream()
            $buf = New-Object byte[] 4096
            $got = ''
            while (-not $got.Contains("`r`n`r`n")) {
                $n = $s.Read($buf, 0, $buf.Length)
                if ($n -le 0) { break }
                $got += [Text.Encoding]::ASCII.GetString($buf, 0, $n)
            }
            $s.Write($head, 0, $head.Length)
            $s.Write($bytes, 0, $bytes.Length)
            $s.Flush()
        } catch { } finally { $c.Close() }
    }
}
$running = New-Object Collections.Generic.List[object]
function Start-Server([int]$port, [string]$body) {
    $l = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $port)
    $l.Start()
    $ps = [powershell]::Create().AddScript($serve).AddArgument($l).AddArgument($body)
    $h = $ps.BeginInvoke()
    [void]$running.Add([pscustomobject]@{ Listener = $l; Shell = $ps; Handle = $h })
}
function Stop-Servers {
    foreach ($r in $running) {
        try { $r.Listener.Stop() } catch { }
        try { [void]$r.Shell.EndInvoke($r.Handle) } catch { }
        $r.Shell.Dispose()
    }
    $running.Clear()
}
# A loopback port nothing listens on, whose port before it is not 7777, so
# the script's resource port for that game port is this one.
function Free-Port {
    while ($true) {
        $l = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
        $l.Start(); $p = ([Net.IPEndPoint]$l.LocalEndpoint).Port; $l.Stop()
        if ($p -ne 7778 -and $p -gt 1024) { return $p }
    }
}

function Run([string[]]$argList) {
    $ErrorActionPreference = 'Continue'
    $all = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $check) + $argList
    $out = & $shell @all 2>&1 | Out-String
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $out }
}

$oldLocal = $env:THORNSWOOD_VPS_LOCAL
$oldVps = $env:THORNSWOOD_VPS
try {
    $data = Join-Path $root 'Data'
    $null = New-Item -ItemType Directory -Force -Path $data
    Plugin $data 'Water for ENB.esm' 0x1
    Plugin $data 'Thornswood-Content.esp' 0
    $server = @('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm', 'Water for ENB.esm', 'Thornswood-Content.esp')
    $modsJson = foreach ($n in $server) {
        $p = Join-Path $data $n
        if ([IO.File]::Exists($p)) { $b = [IO.File]::ReadAllBytes($p); [ordered]@{ crc32 = (Crc $b); filename = $n; size = $b.Length } }
        else { [ordered]@{ crc32 = 1; filename = $n; size = 1 } }
    }
    $manifest = ([ordered]@{ versionMajor = 1; mods = @($modsJson); loadOrder = @($server) } | ConvertTo-Json -Depth 5)
    $list = Join-Path $root 'plugins.txt'
    $good = @('*Water for ENB.esm', '*Thornswood-Content.esp')
    PluginList $list $good

    # live and dev: each game port is the one before its resource port.
    $liveRes = Free-Port
    $devRes = Free-Port
    while ($devRes -eq $liveRes) { $devRes = Free-Port }
    $local = Join-Path $root 'vps.local.json'
    [IO.File]::WriteAllText($local, ('{{"livePort": {0}, "devPort": {1}}}' -f ($liveRes - 1), ($devRes - 1)))
    $env:THORNSWOOD_VPS_LOCAL = $local
    $env:THORNSWOOD_VPS = '127.0.0.1'
    $at = @('-List', $list, '-Data', $data, '-Vps', '127.0.0.1')
    $liveUrl = "http://127.0.0.1:$liveRes/"
    $devUrl = "http://127.0.0.1:$devRes/"
    Write-Host "      live serves on $liveRes, dev on $devRes"

    # 1. both answer
    Start-Server $liveRes $manifest
    Start-Server $devRes $manifest
    $r = Run $at
    Yes '1. both servers answer with the install''s order: PASS, exit 0' ($r.Code -eq 0 -and (Passed $r.Out) -and -not (Has $r.Out 'not checked'))
    Stop-Servers

    # 2. live answers, dev sends nothing
    Start-Server $liveRes $manifest
    $r = Run $at
    ($r.Out -split "`r?`n") | Where-Object { $_ -match 'STOP|PASS|NOT' } | ForEach-Object { Write-Host "      $_" }
    Yes '2. live matches and dev sends nothing: exit 2, not a pass' ($r.Code -eq 2 -and -not (Passed $r.Out))
    Yes '   and the STOP line names dev and where it was asked' ((Has $r.Out 'STOP. NOT CHECKED: dev') -and (Has $r.Out $devUrl))

    # 3. live differs, dev sends nothing
    PluginList $list @('*Thornswood-Content.esp', '*Water for ENB.esm')
    $r = Run $at
    Yes '3. live differs and dev sends nothing: exit 1 for the difference' ($r.Code -eq 1 -and (Has $r.Out 'NOT THE SERVER''S ORDER'))
    Yes '   and dev is named as not checked either' (Has $r.Out ('dev (' + $devUrl))
    PluginList $list $good
    Stop-Servers

    # 4. neither answers
    $r = Run $at
    Yes '4. neither answers: exit 2, naming both' ($r.Code -eq 2 -and (Has $r.Out 'no server answered') -and (Has $r.Out $liveUrl) -and (Has $r.Out $devUrl))

    # 5. only the one asked
    Start-Server $liveRes $manifest
    $r = Run ($at + @('-Server', 'live'))
    Yes '5. -Server live with live answering: PASS, exit 0' ($r.Code -eq 0 -and (Passed $r.Out))
    Stop-Servers
}
finally {
    Stop-Servers
    $env:THORNSWOOD_VPS_LOCAL = $oldLocal
    $env:THORNSWOOD_VPS = $oldVps
    try { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction Stop } catch { }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 } else { exit 0 }
