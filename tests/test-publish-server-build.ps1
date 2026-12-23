<#
  test-publish-server-build.ps1

  Publish-Server sends the recorded server build and the artifact's gamemode,
  or nothing (#1214, #1222, #459).

  HOW. The real Publish-Server.ps1 and Export-ServerPayload.ps1 run in a child
  PowerShell against a scratch build and a stand-in box (PublishServerRig.ps1,
  shared with test-publish-server-channel.ps1, which holds the channel's
  ports):

    1. a binary that is not the build the record names (#1214): refused
       before anything is sent, by a publish on either channel, by -SkipBuild
       with a zip made from it, and by Export-ServerPayload by itself; a good
       zip carries the record, for the installer to hold it again
    2. every other server file the same way (#1214): a JavaScript half from
       another build beside the recorded binary, a -SkipBuild zip carrying
       one, a server file the record does not list, and a record that lists
       only the binary are each refused before anything is sent; a good zip
       carries every recorded file and nothing the build folder holds that
       is not part of a release
    3. a build whose npcSettings has a "default" key, which refuses every NPC
       (#1222): refused on either channel before anything is sent; a dev zip
       says thornswoodServer dev, and a live export of one that says dev is
       refused; ServerSettings.ps1 goes up beside the installer
    4. the gamemode and its stamp (#459): the payload carries the gamemode
       artifact's gamemode.js and a stamp made for the channel, the build's
       own folder gets no stamp, the artifact's record goes to the box's
       store once the install answers, and a -SkipBuild zip whose gamemode is
       not the artifact's is refused before anything is sent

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

try {
    . $StartRig
    $ex = @('-Dist', $dist, '-Zip', $zip, '-OutDir', (Join-Path $T 'out\_payload'), '-Record', $record)

    # The recorded build goes, and leaves the gamemode in the build folder, as
    # it is on a machine that publishes: Export-ServerPayload.ps1 by itself
    # needs it there.
    Write-Live
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1
    Yes ("a publish of the recorded build goes (exit {0})" -f $r.Code) $ok; Tail $r $ok

    # ---- 1. a binary that is not the recorded build (#1214) ---------------------------
    Write-Host ''; Write-Host 'a binary that is not the recorded build'
    Write-Live
    Write-Binary 'some other binary'
    foreach ($ch in 'dev', 'main') {
        $r = Publish @('-Channel', $ch)
        $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and @($r.Calls | Where-Object { $_ -match '^(ssh|scp) ' }).Count -eq 0 -and $r.Out -match 'not the build'
        Yes ("a $ch publish of it is refused before anything is sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    }
    $x = Run $export $ex
    Yes ("Export-ServerPayload by itself refuses it too (exit {0})" -f $x.Code) ($x.Code -ne 0 -and $x.Out -match 'not the build' -and $x.Out -match 'Nothing was packed')
    # A zip made from it against a record that names it, sent with -SkipBuild
    # against the real record: refused from what is in the zip.
    $other = Join-Path $T 'other-record.json'
    [void](Write-Record $other)
    $x = Run $export @('-Dist', $dist, '-Zip', $zip, '-OutDir', (Join-Path $T 'out\_payload'), '-Record', $other, '-Channel', 'dev')
    Yes ("  (a zip made from it, against a record naming it, exit {0})" -f $x.Code) ($x.Code -eq 0)
    $r = Publish @('-Channel', 'dev', '-SkipBuild')
    $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'not the recorded build'
    Yes ("-SkipBuild with that zip is refused before it is sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Write-Binary 'the recorded binary'
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1 -and $r.Out -match 'payload server files are the recorded build'
    Yes ("  and the recorded binary goes again (exit {0})" -f $r.Code) $ok; Tail $r $ok

    # ---- 2. every other server file (#1214) ----------------------------------------
    Write-Host ''; Write-Host 'a JavaScript half that is not the recorded build'
    # The shape of 29 September: the recorded binary, and a JavaScript half
    # from another build beside it.
    Write-ServerFile 'dist_back/skymp5-server.js' '// a JavaScript half from 24 Sep'
    foreach ($ch in 'dev', 'main') {
        $r = Publish @('-Channel', $ch)
        $ok = $r.Code -ne 0 -and @($r.Calls | Where-Object { $_ -match '^(ssh|scp) ' }).Count -eq 0 -and $r.Out -match 'dist_back/skymp5-server\.js in .* is not the build'
        Yes ("a $ch publish of it is refused before anything is sent, naming the file (exit {0})" -f $r.Code) $ok; Tail $r $ok
    }
    $x = Run $export $ex
    Yes ("Export-ServerPayload by itself refuses it too (exit {0})" -f $x.Code) ($x.Code -ne 0 -and $x.Out -match 'skymp5-server\.js in .* is not the build' -and $x.Out -match 'Nothing was packed')
    # A zip made from it against a record naming it, sent with -SkipBuild
    # against the real record: refused from what is in the zip.
    [void](Write-Record $other)
    $x = Run $export @('-Dist', $dist, '-Zip', $zip, '-OutDir', (Join-Path $T 'out\_payload'), '-Record', $other, '-Channel', 'dev')
    Yes ("  (a zip made from it, against a record naming it, exit {0})" -f $x.Code) ($x.Code -eq 0)
    $r = Publish @('-Channel', 'dev', '-SkipBuild')
    $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'skymp5-server\.js in the payload is not the build' -and $r.Out -match 'not the recorded build'
    Yes ("-SkipBuild with that zip is refused before it is sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Write-ServerFile 'dist_back/skymp5-server.js' 'the recorded dist_back/skymp5-server.js'

    Write-Host ''; Write-Host 'a server file the record does not list'
    Write-ServerFile 'dist_back/old-bundle.js' '// left by another build'
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -ne 0 -and @($r.Calls | Where-Object { $_ -match '^(ssh|scp) ' }).Count -eq 0 -and $r.Out -match 'old-bundle\.js in .* does not list'
    Yes ("a publish with one is refused before anything is sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    Remove-Item -LiteralPath (Join-Path $dist 'dist_back\old-bundle.js') -Force

    Write-Host ''; Write-Host 'a record of the binary alone'
    $saved = [IO.File]::ReadAllText($record)
    [void](Write-Record $record -BinaryOnly)
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -ne 0 -and @($r.Calls | Where-Object { $_ -match '^(ssh|scp) ' }).Count -eq 0 -and $r.Out -match 'lists no server files|files is missing, empty'
    Yes ("a publish held to a record that lists only the binary is refused (exit {0})" -f $r.Code) $ok; Tail $r $ok
    [IO.File]::WriteAllText($record, $saved, $utf8)
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1
    Yes ("  and the recorded build goes again (exit {0})" -f $r.Code) $ok; Tail $r $ok

    # ---- 3. an npcSettings "default" key (#1222) -----------------------------------------
    Write-Host ''; Write-Host 'an npcSettings default key'
    Write-Live -NpcDefault
    foreach ($ch in 'dev', 'main') {
        $r = Publish @('-Channel', $ch)
        $ok = $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'refuses every NPC'
        Yes ("a $ch publish of a build whose npcSettings has a default key is refused, nothing sent (exit {0})" -f $r.Code) $ok; Tail $r $ok
    }
    Write-Live

    # ---- 4. a gamemode that is not the artifact's (#459) ----------------------------------
    Write-Host ''; Write-Host 'a -SkipBuild zip whose gamemode is not the artifact''s'
    [IO.File]::WriteAllText((Join-Path $dist 'gamemode.js'), '// a gamemode from an older commit', $utf8)
    $x = Run $export @('-Dist', $dist, '-Zip', $zip, '-OutDir', (Join-Path $T 'out\_payload'), '-Record', $record, '-Channel', 'dev')
    $r = Publish @('-Channel', 'dev', '-SkipBuild')
    $ok = $x.Code -eq 0 -and $r.Code -ne 0 -and (Sent $r) -eq 0 -and $r.Out -match 'gamemode\.js is not game\\gamemode\.js at'
    Yes ("is refused before it is sent, since the box would say it runs another gamemode (exit {0})" -f $r.Code) $ok; Tail $r $ok
    $r = Publish @('-Channel', 'dev')
    $ok = $r.Code -eq 0 -and (Sent $r) -eq 1 -and (Read-Stamp $zip).Gm -eq $artGm
    Yes ("  and a publish that builds puts the artifact's gamemode back in and goes (exit {0})" -f $r.Code) $ok; Tail $r $ok
    $r = Publish @('-Channel', 'main', '-SkipBuild')
    $ok = $r.Code -ne 0 -and (Sent $r) -eq 0
    Yes ("  and that dev zip, its stamp for dev, does not go to live (exit {0})" -f $r.Code) $ok; Tail $r $ok
}
finally { . $StopRig }
Done
