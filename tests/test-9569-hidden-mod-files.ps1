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
    H1  Install-NexusRevision.ps1 and Compare-NexusLayout.ps1 read no
        unpacked or deployed file ($s.Full, $x.Full, $full) with Get-Item
    H2  on Windows: a hidden file's size and time read the way the scripts
        now read them, and Get-Item without -Force still does not see it
        (so H1 guards a real fault); SKIP elsewhere
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}

foreach ($name in @('Install-NexusRevision', 'Compare-NexusLayout')) {
    $text = [IO.File]::ReadAllText((Join-Path $Repo ('scripts/release/' + $name + '.ps1')))
    $hits = @([regex]::Matches($text, 'Get-Item\s+-LiteralPath\s+\$(s\.Full|x\.Full|full)\b(?![^)]*-Force)') | ForEach-Object { $_.Value })
    Yes "H1 $name reads no unpacked or deployed file with Get-Item" ($hits.Count -eq 0) ($hits -join '; ')
}

if ($IsWindows) {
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
