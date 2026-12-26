<#
  PublishServerRig.ps1

  The scratch build, the stand-in box and the committed scratch checkout that
  test-publish-server-channel.ps1 and test-publish-server-build.ps1 run the
  real Publish-Server.ps1 and Export-ServerPayload.ps1 against. Dot-sourced;
  each harness then runs, in its own scope,

      try { . $StartRig; ... } finally { . $StopRig }

  TWO HARNESSES, ONE RIG (#9873). They were one harness until 23 Dec 2026,
  which ran every publish in one file: 148 s of processor on an ordinary
  hosted Windows machine and 213 s on a slow one, where three gate runs on
  22 Dec stopped it at its 300 s clock with every check so far passed. The
  two share no state, so each is a harness that runs beside the other.
#>
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$publish = Join-Path $repo 'scripts\release\Publish-Server.ps1'
$export = Join-Path $repo 'scripts\release\Export-ServerPayload.ps1'
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-pubserver-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$dist = Join-Path $T 'dist'
$bin = Join-Path $T 'bin'
$zip = Join-Path $T 'out\thornswood-server.zip'
$log = Join-Path $T 'calls.log'
$utf8 = New-Object Text.UTF8Encoding($false)
$shell = (Get-Process -Id $PID).Path
$oldPath = $env:PATH; $oldCalls = $env:TS_PUB_CALLS
$listeners = @()

$record = Join-Path $T 'server-build.json'
function Write-Live {
    param([int]$Port = 7777, [string]$Name = 'Thornswood', [int]$Voice = 7778, [string]$Server = '', [switch]$NpcDefault)
    $esp = (Join-Path $T 'plugins\ours.esp').Replace('\', '/')
    # Thornswood-Content.esp holds the creation cellar, where a new character
    # starts: second here, so full plugin 1 and form 0x0102A000.
    $content = (Join-Path $T 'plugins\Thornswood-Content.esp').Replace('\', '/')
    $s = [ordered]@{
        name = $Name; port = $Port; thornswoodVoicePort = $Voice; maxPlayers = 100
        loadOrder = @($esp, $content); startPoints = @(@{ worldOrCell = '0x0102A000'; pos = @(1568, -224, 0); angleZ = 180 })
    }
    if ($Server) { $s.thornswoodServer = $Server }
    if ($NpcDefault) { $s.npcSettings = @{ default = @{ spawnInInterior = $true; spawnInExterior = $true } } }
    [IO.File]::WriteAllText((Join-Path $dist 'server-settings.json'), ($s | ConvertTo-Json -Depth 6), $utf8)
}
function Hash([string]$p) { return (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash }
# The binary in the build, the other server files the fork builds beside it
# (ServerBuild.ps1), and a record of the build as it is now.
function Write-Binary([string]$text) { [IO.File]::WriteAllText((Join-Path $dist 'scam_native.node'), $text, $utf8) }
function Write-ServerFile([string]$rel, [string]$text) {
    $p = Join-Path $dist ($rel -replace '/', '\')
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p) | Out-Null
    [IO.File]::WriteAllText($p, $text, $utf8)
}
$serverRels = @('dist_back/skymp5-server.js', 'dist_back/skymp5-server.js.map', 'package.json', 'yarn.lock', 'launch_server.bat', 'data/scripts/ActiveMagicEffect.pex')
$forkCommit = 'abcdef0123456789abcdef0123456789abcdef01'
function Write-Record([string]$path = $record, [switch]$BinaryOnly) {
    $files = [ordered]@{}
    foreach ($rel in @('scam_native.node') + $serverRels) {
        $p = Join-Path $dist ($rel -replace '/', '\')
        $files[$rel] = [ordered]@{ sha256 = (Hash $p).ToLowerInvariant(); bytes = (Get-Item -LiteralPath $p).Length; commit = $forkCommit }
    }
    $rec = [ordered]@{ binary = 'scam_native.node'; sha256 = $files['scam_native.node'].sha256; bytes = $files['scam_native.node'].bytes; source = [ordered]@{ commit = $forkCommit } }
    if (-not $BinaryOnly) { $rec.files = $files }
    [IO.File]::WriteAllText($path, ($rec | ConvertTo-Json -Depth 5), $utf8)
    return $rec.sha256
}
# The entries in a zip, by their path with forward slashes.
function Zip-Entries([string]$path) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [IO.Compression.ZipFile]::OpenRead($path)
    try { return @($z.Entries | Where-Object { $_.Name } | ForEach-Object { $_.FullName.Replace('\', '/') }) } finally { $z.Dispose() }
}
# What the zip starts the server with, and whether its settings start with a BOM.
function Read-Zip([string]$path) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        $e = $z.GetEntry('server-settings.json')
        $ms = New-Object IO.MemoryStream
        $st = $e.Open(); try { $st.CopyTo($ms) } finally { $st.Dispose() }
        $b = $ms.ToArray()
        $bom = ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
        $j = ($utf8.GetString($b) -replace '^\uFEFF', '') | ConvertFrom-Json
        $rec = ''
        $re = $z.GetEntry('server-build.json')
        if ($re) {
            $rr = New-Object IO.StreamReader($re.Open())
            try { $rec = [string]($rr.ReadToEnd() | ConvertFrom-Json).sha256 } finally { $rr.Dispose() }
        }
        $server = ''
        if ($j.PSObject.Properties['thornswoodServer']) { $server = [string]$j.thornswoodServer }
        return [pscustomobject]@{ Port = [string]$j.port; Voice = [string]$j.thornswoodVoicePort; Name = [string]$j.name; Bom = $bom; Rec = $rec; Server = $server }
    } finally { $z.Dispose() }
}
# The zip's gamemode.js hash and its stamp (#459).
function Read-Stamp([string]$path) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        $gm = ''; $stamp = $null
        foreach ($e in $z.Entries) {
            $n = $e.FullName.Replace('\', '/')
            if ($n -eq 'gamemode.js') {
                $st = $e.Open(); $h = [Security.Cryptography.SHA256]::Create()
                try { $gm = (-join ($h.ComputeHash($st) | ForEach-Object { $_.ToString('x2') })) } finally { $st.Dispose(); $h.Dispose() }
            } elseif ($n -eq 'thornswood-build.json') {
                $rr = New-Object IO.StreamReader($e.Open())
                try { $stamp = ($rr.ReadToEnd() -replace '^\uFEFF', '') | ConvertFrom-Json } finally { $rr.Dispose() }
            }
        }
        return [pscustomobject]@{ Gm = $gm; Stamp = $stamp }
    } finally { $z.Dispose() }
}
function Run([string]$script, [string[]]$more) {
    if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        $out = (& $shell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $script @more 2>&1 | Out-String)
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $old }
    $calls = @(if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log | Where-Object { $_ } })
    # PowerShell 7 prints an error wrapped to the window, each piece on a line
    # of its own after a '|', so a message can break in the middle of the
    # words matched below. Joined back up.
    $out = $out -replace '\r?\n\s+\|\s+', ' '
    return [pscustomobject]@{ Code = $code; Out = $out; Calls = $calls }
}
function Publish([string[]]$more) {
    return Run $publish (@('-Dist', $dist, '-Zip', $zip, '-Record', $record, '-VpsHost', '127.0.0.1', '-VpsUser', 'test', '-NoPause', '-NoNews', '-NoPush', '-Wait', '1',
                           '-ResourcesPort', [string]$script:resPort) + @($more))
}
function Tail($r, [bool]$ok) { if (-not $ok) { Write-Host (($r.Out -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -Last 12) -join "`n") -ForegroundColor DarkGray } }
function Sent($r) { return @($r.Calls | Where-Object { $_ -match '^scp .*thornswood-server\.zip' }).Count }

$StartRig = {
    foreach ($d in $dist, $bin, (Join-Path $T 'plugins'), (Split-Path -Parent $zip)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
    [IO.File]::WriteAllText((Join-Path $T 'plugins\ours.esp'), 'a plugin', $utf8)
    [IO.File]::WriteAllText((Join-Path $T 'plugins\Thornswood-Content.esp'), 'the content plugin', $utf8)
    foreach ($rel in $serverRels) { Write-ServerFile $rel ('the recorded ' + $rel) }
    # What a build folder holds that is not part of a release (#1214).
    Write-ServerFile 'gamemode.js.progression-20260921' '// a gamemode backup'
    Write-ServerFile 'data/manifest.json' '{ "written": "by the server, while it ran here" }'
    Write-Binary 'the recorded binary'
    $recSum = Write-Record
    # Run the real scripts in a committed scratch checkout. The generated
    # table belongs to its laid Dev content build (#5191), for both channels.
    $fresh = Join-Path $T 'checkout'
    New-Item -ItemType Directory -Path (Join-Path $fresh 'game') -Force | Out-Null
    foreach ($name in 'scripts', 'records', 'layout.json', '.gitignore') {
        Copy-Item -LiteralPath (Join-Path $repo $name) -Destination $fresh -Recurse
    }
    Copy-Item -LiteralPath (Join-Path $repo 'game/gamemode.js') -Destination (Join-Path $fresh 'game')
    # And the parts the artifact builds it from (#5348).
    Copy-Item -LiteralPath (Join-Path $repo 'game/gamemode') -Destination (Join-Path $fresh 'game') -Recurse
    & git -C $fresh init -q
    if ($LASTEXITCODE) { throw 'Could not initialize the scratch checkout.' }
    & git -C $fresh -c core.autocrlf=false add --all
    if ($LASTEXITCODE) { throw 'Could not stage the scratch checkout.' }
    & git -C $fresh -c user.name=harness -c user.email=harness@harness.invalid -c commit.gpgsign=false commit -qm 'Publish harness checkout'
    if ($LASTEXITCODE) { throw 'Could not commit the scratch checkout.' }

    . (Join-Path $fresh 'scripts/mods/ContentPaths.ps1')
    $head = (& git -C $fresh rev-parse HEAD) -join ''
    $paths = (Get-ThornswoodContentPaths -Repo $fresh -Tool 'scripts/mods/Add-ContentRecords.py').Paths
    $key = (Get-ThornswoodContentKey -Repo $fresh -Commit $head -Server dev -Paths $paths).Key
    $table = 'game/gamemode-tables/PUBLISH_CHANNEL_FIXTURE.json'
    $tablePath = Join-Path $fresh $table
    New-Item -ItemType Directory -Path (Split-Path -Parent $tablePath) -Force | Out-Null
    [IO.File]::WriteAllText($tablePath, '{"test":"publish channel"}', $utf8)
    $files = [ordered]@{}
    $files[$table] = (Hash $tablePath).ToLowerInvariant()
    Save-ThornswoodLaidBuild -Repo $fresh -Server dev -Commit $head -Key $key -From 'the harness' -Files $files
    $publish = Join-Path $fresh 'scripts/release/Publish-Server.ps1'
    $export = Join-Path $fresh 'scripts/release/Export-ServerPayload.ps1'

    # The stand-in box says it holds the same artifact the real publish builds.
    $art = & {
        Set-StrictMode -Off
        . (Join-Path $fresh 'scripts/deploy/Artifact.ps1')
        New-ThornswoodArtifact -Component gamemode -RepoDir $fresh -Paths 'game/gamemode.js', 'game/gamemode-tables' -Content dev
    }
    $artGm = (Get-FileHash -LiteralPath (Join-Path $art.Folder 'game\gamemode.js') -Algorithm SHA256).Hash.ToLowerInvariant()
    $env:TS_PUB_HAS = $art.Sha256
    # PowerShell scripts rather than .cmd files: a .cmd runs through cmd.exe,
    # which splits an unquoted argument at an ampersand, and a temp folder can
    # have one in its path. The real ssh and scp are programs and take it whole.
    # Each answers as the box does when all is well: the installer's last line,
    # and the dev door script's (#1336, which a dev publish now stops without).
    # The server build artifact (#459, ServerArtifact.ps1) is a different
    # build in several runs below, so its store is a stand-in folder: scp puts
    # the artifact there, and the box answers for it with the hash of what
    # arrived, the way Send-ThornswoodArtifact asks after a send.
    $fake = @'
$in = @($input | ForEach-Object { [string]$_ })
[IO.File]::AppendAllText($env:TS_PUB_CALLS, ('NAME ' + ($args -join ' ') + [Environment]::NewLine))
$all = $args -join ' '
$text = $all
if ($all -match '-EncodedCommand (\S+)') { $text = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1])) }
# A script over the command line's limit goes by scp to a copy of its own,
# which a short runner on the command line takes off the box and runs
# (Send-Script.ps1, #3059), so the stand-in keeps the copy and reads it there.
if ($text -match "^\`$ThornswoodRunFile = 'C:\\Windows\\Temp\\(thornswood-remote-[0-9a-f]{32}\.ps1)'") {
    $copy = Join-Path $env:TS_PUB_STORE $Matches[1]
    $text = [IO.File]::ReadAllText($copy)
    Remove-Item -LiteralPath $copy -Force
}
if ('NAME' -eq 'scp' -and $args.Count -ge 2 -and [string]$args[-1] -match '(?:Thornswood-Deploys/(?:server|gamemode)/|C:/Windows/Temp/)((?:server-|gamemode-|thornswood-remote-).+)$') {
    Copy-Item -LiteralPath ([string]$args[-2]) -Destination (Join-Path $env:TS_PUB_STORE $Matches[1]) -Force
}
# The artifact is uploaded under a temporary name, then the box verifies
# its hash and places it at its permanent name.
if ('NAME' -eq 'ssh' -and $text -match "'C:/Thornswood-Deploys/(?:server|gamemode)/((?:server|gamemode)-[a-f0-9-]+\.(?:zip|json)\.sending-[a-f0-9]+)'") {
    $staged = $Matches[1]
    $placed = $staged -replace '\.sending-[a-f0-9]+$', ''
    $stagedAt = Join-Path $env:TS_PUB_STORE $staged
    $checksum = (Get-FileHash -LiteralPath $stagedAt -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($text.Contains("'$checksum'")) {
        Move-Item -LiteralPath $stagedAt -Destination (Join-Path $env:TS_PUB_STORE $placed) -Force
        'PLACED'
    } else {
        'NOT PLACED: the stand-in received different bytes'
    }
    exit 0
}
'INSTALL OK'
'DOOR CARRIED'
if ($text -match 'Thornswood-Deploys\\server\\(server-[^'']+\.zip)') {
    $f = Join-Path $env:TS_PUB_STORE $Matches[1]
    if (Test-Path -LiteralPath $f) { 'HAS ' + (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLowerInvariant() } else { 'HAS none' }
} else { 'HAS ' + $env:TS_PUB_HAS }
'SERVER RECORDED stand-in'
exit 0
'@
    foreach ($n in 'ssh', 'scp') {
        [IO.File]::WriteAllText((Join-Path $bin ($n + '.ps1')), $fake.Replace('NAME', $n))
    }
    $env:PATH = $bin + [IO.Path]::PathSeparator + $oldPath
    $env:TS_PUB_CALLS = $log
    $env:TS_PUB_STORE = Join-Path $T 'store-server'
    New-Item -ItemType Directory -Force -Path $env:TS_PUB_STORE | Out-Null
    # The resources port the run probes afterwards: one from the system, held
    # by this listener for the whole run and handed to every publish as
    # -ResourcesPort, so what answers is this listener and nothing else. Until
    # #1728 this bound dev's and live's own, 7788 and 3000, inside a catch that
    # carried on when either was held, which on the VPS the dev and live
    # servers do. The operating system answers a connect for a started
    # listener by itself.
    $res = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    $res.Start()
    $listeners += $res
    $resPort = $res.LocalEndpoint.Port
    Yes ("a listener holds port {0} from the system for the resources check" -f $resPort) ($resPort -gt 0)
}
$StopRig = {
    foreach ($l in $listeners) { try { $l.Stop() } catch { } }
    $env:PATH = $oldPath; $env:TS_PUB_CALLS = $oldCalls; Remove-Item Env:\TS_PUB_HAS, Env:\TS_PUB_STORE -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
