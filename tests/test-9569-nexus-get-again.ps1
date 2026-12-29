<#
  test-9569-nexus-get-again.ps1

      pwsh -NoProfile -File .\tests\test-9569-nexus-get-again.ps1

  #9569: a GET to Nexus that Nexus's own servers fail is asked again, twice
  at most, and nothing else is.

  WHY. On 29 Dec the download link of one of the collection's hundred files
  (mod 109194, file 757366) came back HTTP 500 and stopped revision 7's
  lay-out, and the same file's link was handed out and downloaded 20 minutes
  later. Failing there is outside our control and expected, so a GET, which
  changes nothing on Nexus, is asked again; a 4xx is about the request and a
  POST or PATCH can change something, so neither is.

  It checks Invoke-NexusApi (Nexus.ps1) against answers planted in place of
  Send-NexusRequest, with no waits:
    G1  a GET answered 500 then 200 gives back the 200's answer, asked twice
    G2  a GET answered 503, 502, then 200 is asked three times and works
    G3  a GET answered 500 three times stops after the third, saying the
        HTTP 500 and that it was asked 3 times
    G4  a GET answered 404 stops at once, asked once
    G5  a POST answered 500 stops at once, asked once
    G6  a PATCH answered 503 stops at once, asked once
    G7  the waits are 15 s and then 60 s, two of them
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}

$env:THORNSWOOD_NEXUS_STANDIN = 'http://127.0.0.1:9'
$env:THORNSWOOD_NEXUS_STANDIN_KEY = 'stand-in-key-for-9569'
try {
    . (Join-Path $Repo 'scripts/release/Nexus.ps1')
    Yes 'G7 the waits are 15 s and then 60 s, two of them' ((@($script:NexusGetRetryWaits) -join ',') -eq '15,60') (@($script:NexusGetRetryWaits) -join ',')
    $script:NexusGetRetryWaits = @(0, 0)

    # Planted in place of the request: each call takes the next answer.
    $script:Answers = @()
    $script:Asked = 0
    function Send-NexusRequest($client, $request, [string]$what) {
        $a = $script:Answers[$script:Asked]
        $script:Asked++
        return [pscustomobject]@{ Code = $a; Body = $(if ($a -eq 200) { '{"data":{"url":"ok"}}' } else { '' }); ETag = ''; Reason = 'planted' }
    }
    function Ask([string]$method, [int[]]$answers) {
        $script:Answers = $answers; $script:Asked = 0
        $got = $null; $err = ''
        try { $got = Invoke-NexusApi $method '/v3/games/skyrimspecialedition/mod-file-versions/757366/download-link' $(if ($method -ne 'GET') { '{}' } else { '' }) 'Asking for the download of file 757366' 6>$null }
        catch { $err = $_.Exception.Message }
        return [pscustomobject]@{ Got = $got; Err = $err; Asked = $script:Asked }
    }

    $r = Ask 'GET' @(500, 200)
    Yes 'G1 a GET answered 500 then 200 gives back the answer, asked twice' ($r.Got -and $r.Got.data.url -eq 'ok' -and $r.Asked -eq 2 -and -not $r.Err) ("asked $($r.Asked), $($r.Err)")
    $r = Ask 'GET' @(503, 502, 200)
    Yes 'G2 a GET answered 503, 502, then 200 is asked three times and works' ($r.Got -and $r.Asked -eq 3 -and -not $r.Err) ("asked $($r.Asked), $($r.Err)")
    $r = Ask 'GET' @(500, 500, 500, 200)
    Yes 'G3 a GET answered 500 three times stops after the third, saying so' ($r.Asked -eq 3 -and $r.Err -match 'was refused: HTTP 500' -and $r.Err -match 'asked 3 times') ("asked $($r.Asked), $($r.Err)")
    $r = Ask 'GET' @(404, 200)
    Yes 'G4 a GET answered 404 stops at once, asked once' ($r.Asked -eq 1 -and $r.Err -match 'HTTP 404' -and $r.Err -notmatch 'asked') ("asked $($r.Asked), $($r.Err)")
    $r = Ask 'POST' @(500, 200)
    Yes 'G5 a POST answered 500 stops at once, asked once' ($r.Asked -eq 1 -and $r.Err -match 'HTTP 500') ("asked $($r.Asked), $($r.Err)")
    $r = Ask 'PATCH' @(503, 200)
    Yes 'G6 a PATCH answered 503 stops at once, asked once' ($r.Asked -eq 1 -and $r.Err -match 'HTTP 503') ("asked $($r.Asked), $($r.Err)")
}
finally {
    Remove-Item Env:THORNSWOOD_NEXUS_STANDIN, Env:THORNSWOOD_NEXUS_STANDIN_KEY -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
