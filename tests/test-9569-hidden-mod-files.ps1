<#
  test-9569-hidden-mod-files.ps1

      pwsh -NoProfile -File .\tests\test-9569-hidden-mod-files.ps1

  #9569: the collection's lay-out reads a mod's hidden files like any other.

  WHY. On 29 Dec revision 7's lay-out (Install-NexusRevision.ps1) stopped on
  GitHub's Windows runner with "Could not find item ...\00
  Core\Textures\ingredients\Thumbs.db": 7-Zip keeps an archive's hidden
  attribute on Windows, and Get-Item does not see a hidden file without
  -Force, so measuring the unpacked file's size threw. Linux has no hidden
  attribute, so nothing run there could show it.

  It checks:
    H1  Install-NexusRevision.ps1, Compare-NexusLayout.ps1 and
        New-NexusRevision.ps1 (which reads unpacked plugins) call Get-Item
        nowhere (a size is read with FileInfo), and every Get-ChildItem in
        them has -Force, so no hidden file is missed or unreadable
    H2  on Windows: a hidden file's size and time read the way the scripts
        now read them, and Get-Item without -Force still does not see it
        (so H1 guards a real fault); SKIP elsewhere
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}

foreach ($name in @('Install-NexusRevision', 'Compare-NexusLayout', 'New-NexusRevision')) {
    $path = Join-Path $Repo ('scripts/release/' + $name + '.ps1')
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$null)
    $calls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true))
    $items = @($calls | Where-Object { $_.GetCommandName() -eq 'Get-Item' } | ForEach-Object { 'line ' + $_.Extent.StartLineNumber })
    Yes "H1.1 $name calls Get-Item nowhere" ($items.Count -eq 0) ($items -join ', ')
    $lists = @($calls | Where-Object { $_.GetCommandName() -eq 'Get-ChildItem' })
    $noForce = @($lists | Where-Object { -not @($_.CommandElements | Where-Object { $_ -is [System.Management.Automation.Language.CommandParameterAst] -and $_.ParameterName -eq 'Force' }).Count } | ForEach-Object { 'line ' + $_.Extent.StartLineNumber })
    Yes "H1.2 every Get-ChildItem in $name has -Force" ($noForce.Count -eq 0) ($noForce -join ', ')
}

if ($OnWindows) {
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('tw-9569-hidden-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp -Force | Out-Null
    try {
        $f = Join-Path $tmp 'Thumbs.db'
        [IO.File]::WriteAllBytes($f, [byte[]](1..37))
        [IO.File]::SetAttributes($f, [IO.FileAttributes]::Hidden -bor [IO.FileAttributes]::System)
        Yes 'H2.1 a hidden file''s size is read with FileInfo' ([IO.FileInfo]::new($f).Length -eq 37)
        Yes 'H2.2 and its time' ([IO.FileInfo]::new($f).LastWriteTimeUtc.Year -ge 2026)
        $seen = $true
        try { [void](Get-Item -LiteralPath $f) } catch { $seen = $false }
        Yes 'H2.3 Get-Item without -Force does not see it, the fault H1 guards' (-not $seen)
        [IO.File]::SetAttributes($f, [IO.FileAttributes]::Normal)
    }
    finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
else { Write-Host 'SKIP  H2 a hidden file needs Windows, which has the hidden attribute' }

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
