<#
  test-5026-ship-baseline.ps1

      pwsh -NoProfile -File tests/test-5026-ship-baseline.ps1

  #5026. tests\test-ship-rules.ps1 measures the last pack's baseline
  (published.json) for MarketplaceTextures.bsa. It looked for it in a
  Thornswood-Releases clone beside the repository and in the top of this
  machine's data folder, where nothing has written it since #907, so on a
  machine that has shipped it said SKIP. A Ship receives the baseline into
  this machine's working copy of each channel's feed store (Where.ps1
  Releases and ReleasesDev), and the test now reads it there.

    A  with a baseline received for each channel, test-ship-rules measures
       both and says no SKIP for the baseline;
    B  with none, it says SKIP and still passes;
    C  it names no Thornswood-Releases folder.

  Runs test-ship-rules.ps1 in a child PowerShell with LOCALAPPDATA pointed at
  a temp folder; writes only there.
#>
$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pass = 0; $fail = 0
function Yes([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
$test = Join-Path $Repo 'tests/test-ship-rules.ps1'
$pwsh = (Get-Process -Id $PID).Path

function Run-ShipRules([string]$Data) {
    $old = $env:LOCALAPPDATA
    try {
        $env:LOCALAPPDATA = $Data
        $out = @(& $pwsh -NoProfile -File $test 2>&1 | ForEach-Object { [string]$_ })
        return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $out }
    } finally { $env:LOCALAPPDATA = $old }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('tw-5026-' + [Guid]::NewGuid().ToString('N'))
try {
    # A: a baseline in each channel's working copy, where a Ship leaves it.
    $with = Join-Path $T 'with'
    foreach ($ch in @{ leaf = 'main'; keys = '{"Data\\MarketplaceTextures.bsa":"a","Data\\Thornswood.esp":"b"}' },
                    @{ leaf = 'dev'; keys = '{"Data\\Thornswood.esp":"b"}' }) {
        $d = Join-Path (Join-Path (Join-Path $with 'Thornswood') 'feed') $ch.leaf
        New-Item -ItemType Directory -Force -Path $d | Out-Null
        [IO.File]::WriteAllText((Join-Path $d 'published.json'), $ch.keys)
    }
    $r = Run-ShipRules $with
    Yes "A  with a baseline received here, test-ship-rules passes (exit $($r.Code))" ($r.Code -eq 0)
    Yes 'A  it measures the main baseline' (@($r.Out | Where-Object { $_ -match '^PASS  whatever the last Releases pack carried' }).Count -eq 1)
    Yes 'A  and the dev one' (@($r.Out | Where-Object { $_ -match '^PASS  whatever the last ReleasesDev pack carried' }).Count -eq 1)
    Yes 'A  and says the main one carried the archive' (@($r.Out | Where-Object { $_ -match 'last Releases pack received here carried Data\\MarketplaceTextures\.bsa' }).Count -eq 1)
    Yes 'A  and does not skip it' (@($r.Out | Where-Object { $_ -match '^SKIP  no pack baseline' }).Count -eq 0)

    # B: none received.
    $none = Join-Path $T 'none'
    New-Item -ItemType Directory -Force -Path $none | Out-Null
    $r = Run-ShipRules $none
    Yes "B  with none received, it still passes (exit $($r.Code))" ($r.Code -eq 0)
    Yes 'B  and says SKIP for the baseline' (@($r.Out | Where-Object { $_ -match '^SKIP  no pack baseline received on this machine' }).Count -eq 1)
} finally {
    if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force }
}

# C: the retired places.
$src = [IO.File]::ReadAllText($test)
Yes 'C  test-ship-rules.ps1 looks in no Thornswood-Releases folder' ($src -notmatch 'Thornswood-Releases\\')
Yes 'C  and reads Where.ps1 Releases and ReleasesDev' ($src -match "'Releases', 'ReleasesDev'")

Write-Host ''
Write-Host "$pass passed, $fail failed"
exit ([int]($fail -gt 0))
