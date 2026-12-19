<#
  Game server crash dump settings and retention (#4352). Dot-source only.
  WER matches the executable basename, not the command line. Do not bind
  this policy to node.exe: the site and voice use the same name.
  The caller must first cut the game tasks over to the dedicated image and
  provision the dump folder with the existing dump ACL policy. Neither this
  library nor its harness touches the old Node dump folder contents.
#>
function Get-GameServerDumpPolicy {
    $image = 'Thornswood-GameServer.exe'
    [pscustomobject]@{
        Image = $image
        Key = 'HKLM:\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\' + $image
        Folder = 'C:\Thornswood-Dumps\GameServer'
        DumpType = 1 # Windows Error Reporting minidump, not full process memory.
        RetentionDays = 30
    }
}

function Set-GameServerDumpPolicy {
    $policy = Get-GameServerDumpPolicy
    $folder = Get-Item -LiteralPath $policy.Folder -Force -ErrorAction Stop
    if (-not $folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The dedicated game dump directory must be a real directory.'
    }
    $null = New-Item -Path $policy.Key -Force -ErrorAction Stop
    $null = New-ItemProperty -LiteralPath $policy.Key -Name DumpFolder -PropertyType ExpandString -Value $policy.Folder -Force -ErrorAction Stop
    $null = New-ItemProperty -LiteralPath $policy.Key -Name DumpType -PropertyType DWord -Value $policy.DumpType -Force -ErrorAction Stop
}

function Get-ExpiredGameServerDump {
    param(
        [Parameter(Mandatory)][string]$Folder,
        [Parameter(Mandatory)][datetime]$NowUtc
    )
    if ($NowUtc.Kind -ne [DateTimeKind]::Utc) { throw 'Retention requires a UTC clock.' }
    $policy = Get-GameServerDumpPolicy
    $dir = Get-Item -LiteralPath $Folder -Force -ErrorAction Stop
    if (-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The dedicated game dump directory must be a real directory.'
    }
    $cutoff = $NowUtc.AddDays(-$policy.RetentionDays)
    $pattern = '^' + [regex]::Escape($policy.Image) + '\.[0-9]+\.dmp\z'
    Get-ChildItem -LiteralPath $dir.FullName -File -Force -ErrorAction Stop | Where-Object {
        $_.Name -match $pattern -and
        -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
        $_.LastWriteTimeUtc -le $cutoff
    }
}

function Remove-ExpiredGameServerDump {
    $policy = Get-GameServerDumpPolicy
    foreach ($file in @(Get-ExpiredGameServerDump -Folder $policy.Folder -NowUtc ([DateTime]::UtcNow))) {
        Remove-Item -LiteralPath $file.FullName -ErrorAction Stop
    }
}
