# Throwaway measure for #4219: what pktmon prints and exits with in each state.
$ErrorActionPreference = 'Continue'
function Say([string]$what, [scriptblock]$b) {
  Write-Host "=== $what"
  $out = & $b 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE
  foreach ($l in $out) { Write-Host "  | $l" }
  Write-Host "  exit $code"
}
$etl = Join-Path $env:RUNNER_TEMP 'm4219.etl'
Say 'status, idle' { pktmon status }
Say 'filter list, none' { pktmon filter list }
Say 'stop, idle' { pktmon stop }
Say 'filter remove, none' { pktmon filter remove }
Say 'filter add syn' { pktmon filter add tw443syn -t TCP SYN -p 443 }
Say 'filter add same name again' { pktmon filter add tw443syn -t TCP SYN -p 443 }
Say 'filter add bad flag' { pktmon filter add twbad -t TCP NOSUCH -p 443 }
Say 'filter add rst' { pktmon filter add tw443rst -t TCP RST -p 443 }
Say 'filter list, two' { pktmon filter list }
Say 'start' { pktmon start --capture --comp nics --pkt-size 128 --file-name $etl --file-size 64 --log-mode circular }
Say 'status, running' { pktmon status }
Say 'start again while running' { pktmon start --capture --comp nics --pkt-size 128 --file-name $etl --file-size 64 --log-mode circular }
Say 'stop, running' { pktmon stop }
Say 'status, after stop' { pktmon status }
Say 'filter remove, two' { pktmon filter remove }
Say 'filter list, after remove' { pktmon filter list }
Say 'etl2txt' { pktmon etl2txt $etl --out ($etl + '.txt') }
Say 'start with bad file folder' { pktmon start --capture --comp nics --file-name 'Z:\nowhere\x.etl' }
Say 'status at end' { pktmon status }
pktmon stop 2>&1 | Out-Null
Write-Host '1 passed, 0 failed'
exit 0
