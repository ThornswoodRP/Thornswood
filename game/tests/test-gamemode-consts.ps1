# test-gamemode-consts.ps1
# Proves const STATIONS, ITEMS and CHARGEN in game\gamemode.js, and the table
# game\gamemode-tables\DATA.json, match game\data\*.json. Run
# Install-GamemodeConsts.js after editing the JSON. The content build writes
# DATA.json, so over an older build this waits for the merge release, and the
# gate knows that by the file's name standing here (Affected-Harnesses.js).
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Resolve-Path (Join-Path $Here '..\..')
Push-Location $Root
try {
    # Named by Join-Path: node reads .\ as part of the name off Windows (#2989).
    node (Join-Path $Root 'scripts\dev\Install-GamemodeConsts.js') --check
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
