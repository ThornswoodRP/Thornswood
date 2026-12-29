<# Checks the Windows TURN package check (scripts/turn/PionPackage.ps1) and
   that the relay's pin names one Pion version everywhere (#10910): the record
   records/turn/pion-windows.json, tools/turn-relay/go.mod and go.sum, and the
   version and source in THIRD-PARTY.md and docs/WINDOWS-TURN.md. A Pion bump
   that moves go.mod and go.sum alone fails here, before New-PionPackage.ps1
   refuses to build from it. #>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'scripts/turn/PionPackage.ps1')

$pin = Read-PionWindowsPin
$count = 0

# The pin and the module lock name one Pion version (#10910).
$module = $pin.module
$relay = Join-Path $repo 'tools/turn-relay'
$required = @(Get-Content -LiteralPath (Join-Path $relay 'go.mod') | ForEach-Object {
    if ($_ -cmatch '^\s*(require\s+)?github\.com/pion/turn/v5\s+(v\S+)') { $Matches[2] } })
if ($required.Count -ne 1 -or $required[0] -cne $module.version) {
    throw "tools/turn-relay/go.mod requires Pion $($required -join ', '), but the pin says $($module.version)."
}
$count++
Assert-PionModuleSums (Join-Path $relay 'go.sum') $pin
$locked = @(Get-Content -LiteralPath (Join-Path $relay 'go.sum') | ForEach-Object {
    if ($_ -cmatch '^github\.com/pion/turn/v5 (v[^/ ]+) ') { $Matches[1] } })
if ($locked.Count -ne 1) { throw "tools/turn-relay/go.sum locks Pion $($locked -join ', '), not the pin's $($module.version) alone." }
$count++
foreach ($page in 'THIRD-PARTY.md', 'docs/WINDOWS-TURN.md') {
    $text = [IO.File]::ReadAllText((Join-Path $repo $page))
    $named = @([regex]::Matches($text, 'Pion TURN (v\d+\.\d+\.\d+)') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    if ($named.Count -ne 1 -or $named[0] -cne $module.version) {
        throw "$page names Pion TURN $($named -join ', '), but the pin says $($module.version)."
    }
    $count++
}
if (![IO.File]::ReadAllText((Join-Path $repo 'THIRD-PARTY.md')).Contains("source ``$($module.source)``")) {
    throw "THIRD-PARTY.md does not name the pin's Pion source $($module.source)."
}
$count++

$parent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
$directory = Join-Path $parent ('tw-pion-package-test-' + [guid]::NewGuid().ToString('n'))
[void][IO.Directory]::CreateDirectory($directory)
$manifest = Join-Path $directory 'package.json'
$exe = Join-Path $directory 'thornswood-turn.exe'
$sums = Join-Path $directory 'go.sum'
$licenses = Join-Path $directory 'LICENSES.txt'
$source = 'a' * 40

function Expect-Refusal([scriptblock]$Check) {
    try { $null = & $Check } catch { $script:count++; return }
    throw 'Expected the package check to refuse different bytes or identity.'
}

try {
    [IO.File]::WriteAllText($exe,'a reviewed executable is represented by this fixture')
    [IO.File]::WriteAllLines($sums,@("$($module.path) $($module.version) $($module.sum)",
        "$($module.path) $($module.version)/go.mod $($module.goModSum)"))
    [IO.File]::WriteAllText($licenses,'license notices for the bundled relay dependencies')
    $hash = (Get-FileHash -LiteralPath $exe).Hash
    $record = @{
        schema=1; product='Thornswood TURN'; version=$pin.version; source=$source; toolchain=$pin.toolchain.version
        target=$pin.toolchain.target; pionVersion=$pin.module.version; exeSha256=$hash
        goSumSha256=(Get-FileHash -LiteralPath $sums).Hash
        licensesSha256=(Get-FileHash -LiteralPath $licenses).Hash
    }
    $record | ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
    $candidate = Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash $hash
    if ($candidate.source -cne $source) { throw 'The matching package was not returned.' }
    $count++
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit ('b' * 40) -ExpectedPackageHash $hash }
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash ('b' * 64) }
    [IO.File]::AppendAllText($licenses,'changed')
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash $hash }
    [IO.File]::WriteAllText($licenses,'license notices for the bundled relay dependencies')
    [IO.File]::AppendAllText($sums,"`nthornswood.invalid/changed v1.0.0 h1:invalid=`n")
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash $hash }
    [IO.File]::WriteAllText($sums,'a different module lock with the matching manifest hash')
    $record.goSumSha256 = (Get-FileHash -LiteralPath $sums).Hash
    $record | ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash $hash }
    [IO.File]::WriteAllText($exe,'replacement bytes')
    Expect-Refusal { Assert-PionWindowsPackage -Directory $directory -ExpectedSourceCommit $source -ExpectedPackageHash $hash }
    Write-Output "$count passed, 0 failed"
} finally {
    $item = Get-Item -LiteralPath $directory -ErrorAction SilentlyContinue
    if ($item -and $item.Parent.FullName -eq $parent -and $item.Name -cmatch '^tw-pion-package-test-[a-f0-9]{32}$' -and
        !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $directory -Recurse -Force
    }
}
