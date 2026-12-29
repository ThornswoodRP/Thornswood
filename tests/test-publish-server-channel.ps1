<#
  test-publish-server-channel.ps1

  A dev Publish-Server packs the dev ports without leaving them in the local
  build, and a live one packs 7777 or nothing (#1114).

  WHY THIS EXISTS. A dev publish (-Channel dev) rewrote the build's own
  server-settings.json in place, to port 7787, voice 7789 and the name
  Thornswood Dev, with Set-Content -Encoding UTF8 (a byte order mark under
  Windows PowerShell), and never put it back. The next live publish without
  Deploy-Gamemode.ps1 in between packed those for the live server, and the run
  said only that the server did not come up.

  HOW. The real Publish-Server.ps1 and Export-ServerPayload.ps1 run in a child
  PowerShell against a scratch build, with ssh and scp stand-ins first on PATH
  (PublishServerRig.ps1; they write down what they were asked and say
  INSTALL OK, that the store holds the gamemode artifact, and SERVER
  RECORDED), and a listener on this machine standing in for the resources
  port the run probes afterwards, on a port from the system that it holds
  for the whole run (#1728):

    1. a dev publish: the zip starts the server on 7787, voice 7789, named
       Thornswood Dev, with no byte order mark, and the build's own settings
       are byte for byte what they were
    2. a live publish straight after: the zip starts it on 7777
    3. a build left on the dev ports by an older dev publish: the live publish
       refuses before anything is sent
    4. -SkipBuild with a dev zip on the live channel: refused, nothing sent
    5. Export-ServerPayload.ps1 by itself, the same way round

  test-publish-server-build.ps1 holds what is in the payload, on the same rig
  (PublishServerRig.ps1).

  Run under whichever PowerShell runs this file, so running it under both
  checks both. Nothing here connects to the VPS.
#>
# Scripts this runs whole go to a stand-in box, so the freshness guard lets them be (#2118).
$env:THORNSWOOD_HARNESS = '1'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

. (Join-Path $PSScriptRoot 'PublishServerRig.ps1')
Yes 'Publish-Server.ps1 and Export-ServerPayload.ps1 are there' ((Test-Path -LiteralPath $publish) -and (Test-Path -LiteralPath $export))
# The ports a person shipping gets, who passes neither -GamePort nor
# -ResourcesPort (#1728). The game port is also held below by the refusals of
# a zip packed for the other channel; the resources port is read here, because
# this run hands its own to every publish.
$pubSrc = [IO.File]::ReadAllText($publish)
Yes 'by default a payload is held to the channel''s game port, 7787 dev and 7777 live' (
    $pubSrc.Contains('$wantPort = if ($GamePort -gt 0) { $GamePort } elseif ($IsDev) { 7787 } else { 7777 }'))
Yes '  and the check after the install knocks on 3000 for 7777 and the game port plus one otherwise' (
    $pubSrc.Contains('$ResPort  = if ($ResourcesPort -gt 0) { $ResourcesPort } elseif ($GamePort -eq 7777) { 3000 } else { $GamePort + 1 }') -and
    $pubSrc.Contains('$GamePort = $wantPort'))

try {
    . $StartRig

    # ---- 1. a dev publish ---------------------------------------------------------
    Write-Host ''; Write-Host 'a dev publish'
    Write-Live
    $settings = Join-Path $dist 'server-settings.json'
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1
    Yes ("a dev publish runs through and sends its zip (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Yes ("  and the check after the install was answered on the port this run holds, {0}" -f $resPort) (
        $r.Out -match ('is up at 127\.0\.0\.1:7787, resources on ' + $resPort + '\b'))
    $z = Read-Zip $zip
    Yes ("  the zip starts the dev server: port {0}, voice {1}, name {2}" -f $z.Port, $z.Voice, $z.Name) ($z.Port -eq '7787' -and $z.Voice -eq '7789' -and $z.Name -eq 'Thornswood Dev')
    Yes '  its settings have no byte order mark' (-not $z.Bom)
    Yes ("  it says thornswoodServer {0}, for a first install into an empty dev root" -f $z.Server) ($z.Server -eq 'dev')
    Yes '  and it carries the build record, for the installer to hold the binary to (#1214)' ($z.Rec -eq $recSum)
    $ents = Zip-Entries $zip
    Yes '  and every recorded server file, the JavaScript half with the binary (#1214)' (@(@('scam_native.node') + $serverRels | Where-Object { $ents -notcontains $_ }).Count -eq 0)
    Yes '  and not what the build folder holds that is no part of a release' ($ents -notcontains 'gamemode.js.progression-20260921' -and $ents -notcontains 'data/manifest.json')
    Yes '  and ServerBuild.ps1 went up beside the installer, which holds them again with it' (@($r.Calls | Where-Object { $_ -match '^scp .*ServerBuild\.ps1 .*C:/ServerBuild\.ps1' }).Count -eq 1)
    Yes '  and ServerSettings.ps1 went up beside the installer (#1222)' (@($r.Calls | Where-Object { $_ -match '^scp .*ServerSettings\.ps1 .*C:/ServerSettings\.ps1' }).Count -eq 1)
    Yes '  and ServerReadyWait.ps1 went up beside the installer (#1938)' (@($r.Calls | Where-Object { $_ -match '^scp .*ServerReadyWait\.ps1 .*C:/ServerReadyWait\.ps1' }).Count -eq 1)
    $local = Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json
    Yes ("  and the build's own settings are the live ones still (port {0}, name {1})" -f $local.port, $local.name) ([int]$local.port -eq 7777 -and $local.name -eq 'Thornswood' -and [int]$local.thornswoodVoicePort -eq 7778)
    # The gamemode and the number of seats are the build's, written the same on
    # any channel; the ports and the name are all that must not have moved.
    $ports = @('port', 'name', 'thornswoodVoicePort' | ForEach-Object { [string]$local.$_ })
    Yes '  byte for byte where a channel is concerned' (($ports -join '|') -eq '7777|Thornswood|7778')
    $b = [IO.File]::ReadAllBytes($settings)
    Yes '  and no byte order mark was written into it' (-not ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB))
    $st = Read-Stamp $zip
    Yes '  and the zip carries the artifact''s gamemode.js, with a stamp naming it for dev (#459)' (
        $st.Gm -eq $artGm -and $null -ne $st.Stamp -and [string]$st.Stamp.gamemodeSha256 -eq $artGm -and [string]$st.Stamp.channel -eq 'dev' -and
        $st.Stamp.commit -ceq $art.Short -and $st.Stamp.gamemodeMatchesCommit -eq $true)
    Yes '  and the build''s own folder was given no stamp' (-not (Test-Path -LiteralPath (Join-Path $dist 'thornswood-build.json')))
    Yes '  and once the install answered, the artifact''s record went to the box''s store' (
        @($r.Calls | Where-Object { $_ -match ('^scp .*C:/Thornswood-Deploys/gamemode/' + [regex]::Escape($art.Name.Replace('.zip', '.json'))) }).Count -eq 1)
    # The server build it installed, by name, read out of the zip it sent (#459).
    $srvSent = @(Get-ChildItem -LiteralPath $env:TS_PUB_STORE -Filter 'server-*.zip' -File)
    $srvNew = & { Set-StrictMode -Off; . (Join-Path $repo 'scripts\deploy\ServerArtifact.ps1'); New-ThornswoodServerBuildArtifact -From $zip -Record $record -OutDir (Join-Path $T 'server-check') }
    Yes '  and the server build it installed went to the store, the bytes the payload holds' (
        $srvSent.Count -eq 1 -and $srvSent[0].Name -eq $srvNew.Name -and
        (Get-FileHash -LiteralPath $srvSent[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant() -eq $srvNew.Sha256)

    # ---- 2. the live publish straight after -----------------------------------------
    Write-Host ''; Write-Host 'a live publish after it'
    $r = Publish @('-Channel', 'main')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1
    Yes ("a live publish after the dev one runs through (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Yes ("  and its check was answered on the same held port, {0}, not 3000" -f $resPort) (
        $r.Out -match ('is up at 127\.0\.0\.1:7777, resources on ' + $resPort + '\b'))
    $z = Read-Zip $zip
    Yes ("  and packs port {0}, voice {1}, name {2}" -f $z.Port, $z.Voice, $z.Name) ($z.Port -eq '7777' -and $z.Voice -eq '7778' -and $z.Name -eq 'Thornswood')

    # ---- 3. a build an older dev publish left on the dev ports ------------------------
    Write-Host ''; Write-Host 'a build left on the dev ports'
    $devZip = Join-Path $T 'dev.zip'
    [void](Publish @('-Channel', 'dev')); Copy-Item -LiteralPath $zip -Destination $devZip -Force
    Write-Live -Port 7787 -Name 'Thornswood Dev' -Voice 7789
    $r = Publish @('-Channel', 'main')
    $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'not the live server''s' -and $r.Out -match 'port 7787'
    Yes ("a live publish refuses them, and sends nothing (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Yes '  and says what to run' ($r.Out -match 'Deploy-Gamemode\.ps1')

    # ---- 4. -SkipBuild with the other channel's zip ------------------------------------
    Write-Host ''; Write-Host '-SkipBuild'
    Write-Live
    Copy-Item -LiteralPath $devZip -Destination $zip -Force
    $r = Publish @('-Channel', 'main', '-SkipBuild')
    $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'port 7787, and the main server is 7777'
    Yes ("a live publish of a dev zip is refused before it is sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    $r = Publish @('-Channel', 'dev', '-SkipBuild')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1
    Yes ("  and the same zip goes to dev (exit {0})" -f $r.Code) $ok; Tail $r $ok

    # ---- 5. Export-ServerPayload.ps1 by itself -------------------------------------------
    Write-Host ''; Write-Host 'Export-ServerPayload.ps1'
    $ex = @('-Dist', $dist, '-Zip', $zip, '-OutDir', (Join-Path $T 'out\_payload'), '-Record', $record)
    $x = Run $export ($ex + @('-Channel', 'dev'))
    $z = Read-Zip $zip
    Yes ("-Channel dev packs 7787 into the payload only (exit {0})" -f $x.Code) ($x.Code -eq 0 -and $z.Port -eq '7787' -and [int](Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json).port -eq 7777)
    $x = Run $export $ex
    $z = Read-Zip $zip
    Yes ("no channel is live, and packs 7777 (exit {0})" -f $x.Code) ($x.Code -eq 0 -and $z.Port -eq '7777')
    Yes '  with the build record in it' ($z.Rec -eq $recSum)
    Write-Live -Port 7777 -Name 'Thornswood' -Voice 7789
    $x = Run $export $ex
    Yes ("a live export of the dev voice port is refused (exit {0})" -f $x.Code) ($x.Code -ne 0 -and $x.Out -match 'dev voice port 7789')
    Write-Live -Server 'dev'
    $x = Run $export $ex
    Yes ("a live export of settings that say thornswoodServer dev is refused (exit {0})" -f $x.Code) ($x.Code -ne 0 -and $x.Out -match 'thornswoodServer dev')

    # The checkout has only source parts. A changed builder or a damaged
    # unpacked file must stop the publish before it calls the box (#5348).
    Write-Live
    $builder = Join-Path $fresh 'scripts/dev/gamemode-source.js'
    $original = [IO.File]::ReadAllBytes($builder)
    [IO.File]::AppendAllText($builder, '// local change')
    $r = Publish @('-Channel', 'dev')
    Yes 'a local builder change stops the publish before any send' ($r.Code -ne 0 -and $r.Calls.Count -eq 0 -and
        $r.Out.Contains('scripts/dev/gamemode-source.js') -and $r.Out.Contains('Refused: this publish'))
    [IO.File]::WriteAllBytes($builder, $original)
    $file = Join-Path $art.Folder 'game/gamemode.js'
    $bytes = [IO.File]::ReadAllBytes($file)
    $bytes[0] = $bytes[0] -bxor 1
    [IO.File]::WriteAllBytes($file, $bytes)
    $r = Publish @('-Channel', 'dev')
    Yes 'a same-size change to the unpacked gamemode stops the publish before any send' ($r.Code -ne 0 -and
        $r.Calls.Count -eq 0 -and $r.Out.Contains('sha256') -and $r.Out.Contains('gamemode'))
    $bytes[0] = $bytes[0] -bxor 1
    [IO.File]::WriteAllBytes($file, $bytes)

    # This very zip passed -SkipBuild above. Advance only the commit, leaving
    # the gamemode, tables, settings and server binaries identical (#5348).
    Copy-Item -LiteralPath $devZip -Destination $zip -Force
    & git -C $fresh -c user.name=harness -c user.email=harness@harness.invalid -c commit.gpgsign=false commit -q --allow-empty -m 'Same gamemode'
    if ($LASTEXITCODE) { throw 'Could not advance the scratch checkout.' }
    $next = ((& git -C $fresh rev-parse HEAD) -join '').Substring(0, 12)
    $r = Publish @('-Channel', 'dev', '-SkipBuild')
    $ok = $next -cne $art.Short -and $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out.Contains("does not confirm commit $next")
    Yes '-SkipBuild refuses a stamp from the previous commit even when every byte of the gamemode matches' $ok; Tail $r $ok
}
finally { . $StopRig }
Done
