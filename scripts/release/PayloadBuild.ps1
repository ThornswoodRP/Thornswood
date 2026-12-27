<#
  PayloadBuild.ps1: whether a server build folder may be packed at all (#9635).

  Assert-ThornswoodPayloadBuild holds the build folder (-Dist) to the two
  checks Export-ServerPayload.ps1 made first, before it copied or zipped
  anything: its server-settings.json is fit for the channel (#1114, #1222),
  and every server file in it is the build the record names (#1214). It
  throws the refusal, after saying each line of a record mismatch, and
  answers the record it read.

  Export-ServerPayload.ps1 runs it, and Publish-Server.ps1 runs it too, before
  it builds the gamemode artifact. Until #9635 a publish of a build that was
  going to be refused built the gamemode artifact first (the gamemode put
  together from its parts by node, zipped and hashed), copied it into the
  build, wrote a stamp and started a second PowerShell for the export, all to
  be told no by the export's first lines. That was about half of every
  refused publish's time, and test-publish-server-channel.ps1 runs fourteen
  of them, which held it at its 300 s clock on a busy gate share.

  The caller has ServerSettings.ps1, ServerBuild.ps1, Read-JsonFile.ps1 and
  RecordShape.ps1 loaded.
#>

function Assert-ThornswoodPayloadBuild {
    param(
        [Parameter(Mandatory = $true)][string]$Dist,
        [Parameter(Mandatory = $true)][string]$Record,
        [Parameter(Mandatory = $true)][ValidateSet('main', 'dev')][string]$Channel
    )
    # ---- settings no server should get, and the dev ones for live ------------
    # Until #1114 a dev Publish-Server rewrote the build's own settings to port
    # 7787, voice 7789 and the name Thornswood Dev and never put them back, so
    # the next live publish packed them and live came up on the dev port.
    # Nothing writes dev settings into the build now, but a build left that way
    # by an older run, or by Deploy-DevGamemode pointed at the wrong folder,
    # still stops here, before anything is copied or zipped. So does an
    # npcSettings "default" key on either channel, which refuses every NPC
    # (#1222): the installer keeps the running server's own npcSettings, but a
    # first install has none to keep.
    $settings = Join-Path $Dist 'server-settings.json'
    $liveWhy = @(Get-ThornswoodServerSettingsProblems (ConvertFrom-ThornswoodJson (Get-Content -LiteralPath $settings -Raw) $settings) $Channel)
    if ($liveWhy.Count) {
        $whose = if ($Channel -eq 'main') { "is not the live server's" } else { 'is not fit for any server' }
        throw ("server-settings.json in $Dist $($whose): " + ($liveWhy -join '; ') +
               '. Run .\scripts\deploy\Deploy-Gamemode.ps1, which writes the live ones, then publish again. Nothing was packed.')
    }

    # ---- every server file is the recorded build (#1214) ---------------------
    # Deploy-Server refused a scam_native.node that is not the one
    # records\server-build.json names, and the installer on the box refused one
    # that is not its payload's record, but a payload carried no record, so a
    # publish sent whatever binary sat in the build, and whatever JavaScript
    # half beside it, which nothing recorded at all. Every file the record
    # lists is held here, and any server file it does not list refuses the
    # payload, before anything is copied; the record goes into the payload.
    if (-not (Test-Path -LiteralPath $Record)) { throw "there is no build record at $Record, so nothing says which build these server files are. Nothing was packed." }
    $rec = $null
    try { $rec = [IO.File]::ReadAllText($Record) | ConvertFrom-Json } catch { throw "$Record does not parse: $($_.Exception.Message). Nothing was packed." }
    $recBad = @(Get-ThornswoodRecordProblems -Doc $rec -Kind server-build)
    if ($recBad.Count) { throw ("$Record is not a server-build record this checkout can trust: " + ($recBad -join '; ') + '. Nothing was packed.') }
    $why = @(Get-ThornswoodServerBuildProblems $rec (Get-ThornswoodServerFolderSums $Dist) $Dist $Record)
    if ($why.Count) {
        # Said a line each rather than inside the error, which Windows
        # PowerShell wraps at the window's width, words cut in half.
        Write-Host "the server files in $Dist are not the build $Record names:" -ForegroundColor Red
        foreach ($w in $why) { Write-Host ('  ' + $w) -ForegroundColor Red }
        Write-Host '  If it was rebuilt on purpose, record it with .\scripts\release\New-ServerBuildRecord.ps1 and commit that; if not, find out what changed.' -ForegroundColor Yellow
        throw 'the server files are not the recorded build; the lines above say which. Nothing was packed.'
    }
    return $rec
}
