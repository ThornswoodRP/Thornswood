# Holds the Client Runtime record path against a mock Nexus API. No network or keys.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$release = Join-Path $repo 'scripts/release'
$tmp = & (Join-Path $release 'Get-ScratchDir.ps1') ('test-4596-' + [guid]::NewGuid().ToString('N'))
$scripts = Join-Path $tmp 'scripts/release'
$record = Join-Path $repo 'records/client-runtime-page.md'
$scratchBefore = $env:THORNSWOOD_SCRATCH_ROOT
$env:THORNSWOOD_SCRATCH_ROOT = Join-Path $tmp 'scratch'
$entry = Join-Path $scripts 'Set-NexusDescription.ps1'
$trace = Join-Path $tmp 'trace.jsonl'
$pwsh = (Get-Process -Id $PID).Path
$passed = 0
function Check($ok, $what) {
    if (-not $ok) { throw "$what`: $($script:output -join ' ')" }
    Write-Host "PASS  $what"
    $script:passed++
}
function Run([string[]]$argsForScript) {
    if (Test-Path -LiteralPath $trace) { Remove-Item -LiteralPath $trace }
    $script:output = & $pwsh -NoProfile -File $entry -NoPause @argsForScript 2>&1
    $script:code = $LASTEXITCODE
    $script:calls = @(if (Test-Path -LiteralPath $trace) { Get-Content -LiteralPath $trace | ConvertFrom-Json })
}
try {
    New-Item -ItemType Directory -Path $scripts, (Join-Path $tmp 'records') -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $release 'Set-NexusDescription.ps1'), (Join-Path $release 'Get-ScratchDir.ps1') -Destination $scripts
    Copy-Item -LiteralPath $record -Destination (Join-Path $tmp 'records')
    @'
$trace = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'trace.jsonl'
function Read-NexusKey { $script:NexusKeyFrom = 'mock' }
function Get-NexusField($o, $k) { return $o.$k }
function Invoke-NexusApi($method, $path, $body, $what) {
    @{ method = $method; path = $path; body = $body } | ConvertTo-Json -Compress | Add-Content -LiteralPath $trace
    if ($method -ceq 'GET' -and $path -ceq '/v3/games/skyrimspecialedition/mods/192762') {
        $id = if (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $trace) 'wrong')) { '192001' } else { '192762' }
        return @{ data = @{ id = '999762'; game_id = 1704; game_scoped_id = $id; name = 'Thornswood Client Runtime' } }
    }
    if ($method -cne 'PATCH' -or $path -cne '/v3/mods/999762') { throw 'Unexpected API call.' }
    $script:stored = ($body | ConvertFrom-Json).description.Replace('\', '&#92;').Replace("`n", "`n<br />")
}
$script:stored = 'Old description.'
function Invoke-NexusGraph($q, $vars, $what) {
    if ($q -notmatch 'modId: 192762, gameId: 1704') { throw 'Unexpected GraphQL query.' }
    return @{ mod = @{ modId = 192762; name = 'Thornswood Client Runtime'; description = $script:stored } }
}
'@ | Set-Content -LiteralPath (Join-Path $scripts 'Nexus.ps1')
    $verbs = Get-Content -LiteralPath (Join-Path $release 'nexus-verbs.json') -Raw | ConvertFrom-Json
    Check (@($verbs.PSObject.Properties.Value | Where-Object { $_.'Set-NexusDescription'.params.ClientRuntimeRecord -ceq 'switch' }).Count -eq 1) 'the desk verb accepts only a switch for the checked-in record'
    Run @('-Mod', '192762', '-ClientRuntimeRecord', '-WhatIf')
    Check ($code -eq 0 -and $calls.Count -eq 1 -and $calls[0].method -ceq 'GET' -and
        -not (Test-Path -LiteralPath $env:THORNSWOOD_SCRATCH_ROOT)) 'check mode sends no PATCH and creates no scratch'
    foreach ($target in @('192001', '192762,192001')) {
        Run @('-Mod', $target, '-ClientRuntimeRecord')
        Check ($code -ne 0 -and $calls.Count -eq 0) "refuses mod $target before calling Nexus"
    }
    Run @('-Mod', '192762', '-Game', 'skyrim', '-ClientRuntimeRecord')
    Check ($code -ne 0 -and $calls.Count -eq 0) 'refuses another game before calling Nexus'
    Run @('-Mod', '192762', '-ClientRuntimeRecord', '-AddLine', 'Other text')
    Check ($code -ne 0 -and $calls.Count -eq 0) 'refuses additional description inputs'
    $wrong = Join-Path $tmp 'wrong'
    New-Item -ItemType File -Path $wrong | Out-Null
    Run @('-Mod', '192762', '-ClientRuntimeRecord')
    Check ($code -ne 0 -and $calls.Count -eq 1 -and $calls[0].method -ceq 'GET') 'refuses a mismatched API mod identity before PATCH'
    Remove-Item -LiteralPath $wrong
    Run @('-Mod', '192762', '-ClientRuntimeRecord')
    Check ($code -eq 0 -and $calls.Count -eq 2 -and $calls[1].method -ceq 'PATCH' -and
        $calls[1].path -ceq '/v3/mods/999762') 'uses the API mod ID and verifies the replacement by reading it back'
    $body = $calls[1].body | ConvertFrom-Json
    # Reverse the supported formatting, keeping link URLs, and compare the entire body.
    $want = ([IO.File]::ReadAllText($record)).Replace("`r`n", "`n") -replace '`', '' -replace '(?m)^#{1,2} ', ''
    $actual = $body.description -replace '(?m)^\[/?list\]\n', '' -replace '\[\*\]', '- ' -replace '\[/\*\]', '' -replace '\[/?b\]', '' -replace '\[url=([^\]]+)\]([^\[]+)\[/url\]', '[$2]($1)'
    Check ($body.PSObject.Properties.Name -ceq 'description' -and $actual -ceq $want) 'PATCH changes only description and carries every line and link in the record'
} finally {
    $env:THORNSWOOD_SCRATCH_ROOT = $scratchBefore
    Remove-Item -LiteralPath $tmp -Recurse -Force
}
Write-Host "$passed passed, 0 failed"
