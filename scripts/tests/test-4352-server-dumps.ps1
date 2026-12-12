# #4352: no registry, game process or existing crash data is touched.
$ErrorActionPreference = 'Stop'
$script = Join-Path (Split-Path -Parent $PSScriptRoot) 'vps/Server-Dumps.ps1'
if (-not (Test-Path -LiteralPath $script)) { throw 'The game-server dump policy is not implemented.' }
. $script
$root = Join-Path ([IO.Path]::GetTempPath()) ('ts-4352-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $root
try {
    $policy = Get-GameServerDumpPolicy
    if ($policy.Image -cne 'Thornswood-GameServer.exe' -or $policy.DumpType -ne 1 -or $policy.RetentionDays -ne 30) {
        throw 'Expected the dedicated game executable, WER minidumps and 30-day retention.'
    }
    if ((Split-Path -Leaf $policy.Folder) -cne 'GameServer') { throw 'Game dumps must have their own folder.' }
    # Capture the registry writes without opening a hive, on either platform.
    $writes = [Collections.Generic.List[object]]::new()
    & {
        function Get-Item($LiteralPath, [switch]$Force, $ErrorAction) {
            if ($LiteralPath -cne $policy.Folder) { throw 'Unexpected directory lookup.' }
            [pscustomobject]@{ PSIsContainer = $true; Attributes = [IO.FileAttributes]::Directory }
        }
        function New-Item($Path, [switch]$Force, $ErrorAction) { $writes.Add(@($Path)) }
        function New-ItemProperty($LiteralPath, $Name, $PropertyType, $Value, [switch]$Force, $ErrorAction) {
            $writes.Add(@($LiteralPath, $Name, $PropertyType, $Value))
        }
        Set-GameServerDumpPolicy
    }
    $expectedKey = 'HKLM:\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\Thornswood-GameServer.exe'
    if ($writes.Count -ne 3 -or @($writes | Where-Object { $_[0] -cne $expectedKey }).Count -or
        ($writes[1] -join '|') -cne "$expectedKey|DumpFolder|ExpandString|$($policy.Folder)" -or
        ($writes[2] -join '|') -cne "$expectedKey|DumpType|DWord|1") { throw 'WER must write only the dedicated image settings.' }
    Write-Host 'PASS  only the dedicated game image has minidumps and a separate folder'
    $now = [datetime]::new(2026, 12, 12, 12, 0, 0, [DateTimeKind]::Utc)
    $clock = [ordered]@{ 'Thornswood-GameServer.exe.41.dmp' = $now.AddDays(-30).AddSeconds(-1)
        'Thornswood-GameServer.exe.42.dmp' = $now.AddDays(-30)
        'Thornswood-GameServer.exe.43.dmp' = $now.AddDays(-29)
        'node.exe.44.dmp' = $now.AddDays(-31)
        'Thornswood-GameServer.exe.45.txt' = $now.AddDays(-31) }
    foreach ($name in $clock.Keys) {
        $file = Join-Path $root $name
        [IO.File]::WriteAllText($file, 'fixture')
        [IO.File]::SetLastWriteTimeUtc($file, $clock[$name])
    }
    $nested = Join-Path $root 'nested'
    $null = New-Item -ItemType Directory -Path $nested
    $file = Join-Path $nested 'Thornswood-GameServer.exe.46.dmp'
    [IO.File]::WriteAllText($file, 'fixture')
    [IO.File]::SetLastWriteTimeUtc($file, $now.AddDays(-31))
    $expired = @(Get-ExpiredGameServerDump -Folder $root -NowUtc $now)
    if ($expired.Count -ne 2 -or $expired.Name -notcontains 'Thornswood-GameServer.exe.41.dmp' -or
        $expired.Name -notcontains 'Thornswood-GameServer.exe.42.dmp') { throw 'Expected only expired top-level game minidumps.' }
    Write-Host 'PASS  retention selects only dedicated top-level dumps at or before the 30-day cutoff'
    if (@(Get-ChildItem -LiteralPath $root -File).Count -ne 5) { throw 'Selection must not delete files.' }
    Write-Host 'PASS  selection preserves legacy and fixture files'
    # Exercise removal with a fixture-only policy override and clock.
    & {
        function Get-GameServerDumpPolicy {
            [pscustomobject]@{ Image = 'Thornswood-GameServer.exe'; Folder = $root; RetentionDays = 30 }
        }
        function Get-ExpiredGameServerDump($Folder, $NowUtc) {
            if ($Folder -cne $root -or $NowUtc.Kind -ne [DateTimeKind]::Utc) { throw 'Removal used the wrong folder or clock.' }
            $expired
        }
        Remove-ExpiredGameServerDump
    }
    $remaining = @(Get-ChildItem -LiteralPath $root -File).Name
    if ($remaining.Count -ne 3 -or $remaining -notcontains 'node.exe.44.dmp' -or
        $remaining -notcontains 'Thornswood-GameServer.exe.43.dmp' -or
        -not (Test-Path -LiteralPath $file)) { throw 'Removal reached outside the selected dumps.' }
    Write-Host 'PASS  removal deletes only selected fixture files'
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
exit 0
