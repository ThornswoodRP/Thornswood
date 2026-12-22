<#
  test-4503-mod-script-help.ps1

      pwsh -NoProfile -File tests/test-4503-mod-script-help.ps1

  #4503. Most of the mod scripts staff run by hand, and the Nexus scripts,
  showed only a syntax line under Get-Help: Check-CleanInstall.ps1 and
  New-NexusRevision.ps1 had no .SYNOPSIS or .DESCRIPTION, and Check-Plugins.ps1
  had its help as plain # comments, which Get-Help does not read. #6689 gave
  each a help block. Nothing kept it: New-ScriptIndex.ps1 falls back to a
  script's first comment when it has no .SYNOPSIS, so a new script without
  help still makes the index. This holds:

    A  every .ps1 in scripts\mods and every Nexus script in scripts\release
       shows a synopsis and a description under Get-Help, and the synopsis is
       a sentence, not the syntax line Get-Help prints when it finds no help;
    B  the check sees the old state: a script with its help in # comments,
       and one with none, both fail it.

  Read only. Writes only into a temp folder, which it removes.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what"; if ($why) { Write-Host "      $why" } }
}

# What Get-Help is missing for one script: '' when it shows both.
function Get-HelpMissing([string]$path) {
    $h = Get-Help $path -ErrorAction SilentlyContinue
    $name = [IO.Path]::GetFileName($path)
    $syn = ([string]$h.Synopsis).Trim()
    $desc = ((@($h.description) | ForEach-Object { $_.Text }) -join ' ').Trim()
    $out = @()
    # With no help block, Get-Help's synopsis is the syntax line, which
    # starts with the script's own name or path.
    if (-not $syn -or $syn -match ('(^|[\\/])' + [regex]::Escape($name) + '(\s|$)')) { $out += 'synopsis' }
    if (-not $desc) { $out += 'description' }
    return ($out -join ' and ')
}

# ---- A ----------------------------------------------------------------------
$scripts = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts/mods') -Filter '*.ps1' -File) +
    @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts/release') -Filter '*Nexus*.ps1' -File)
$gaps = @()
foreach ($s in $scripts) {
    $m = Get-HelpMissing $s.FullName
    if ($m) { $gaps += ($s.Name + ' (no ' + $m + ')') }
}
Yes ('A  every mod and Nexus script shows a synopsis and a description under Get-Help (' + $scripts.Count + ' scripts)') ($scripts.Count -ge 30 -and $gaps.Count -eq 0) ($gaps -join '; ')
foreach ($n in 'scripts/mods/Check-CleanInstall.ps1', 'scripts/mods/Check-Plugins.ps1', 'scripts/release/New-NexusRevision.ps1') {
    Yes "A  $n, which the issue named, is one of them" (@($scripts | Where-Object { ($_.FullName.Substring($Repo.Length + 1) -replace '\\', '/') -eq $n }).Count -eq 1)
}

# ---- B ----------------------------------------------------------------------
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4503-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
try {
    $hashes = Join-Path $T 'Check-Hashes.ps1'
    [IO.File]::WriteAllText($hashes, "# Check-Hashes.ps1`n# Says what is enabled that should not be.`nparam([string]`$Root)`n'x'`n")
    $bare = Join-Path $T 'Check-Bare.ps1'
    [IO.File]::WriteAllText($bare, "param([string]`$Root)`n'x'`n")
    $good = Join-Path $T 'Check-Good.ps1'
    [IO.File]::WriteAllText($good, "<#`n.SYNOPSIS`nSays what is enabled.`n.DESCRIPTION`nReads the load order.`n#>`nparam([string]`$Root)`n'x'`n")
    Yes 'B  help kept in # comments fails it' ((Get-HelpMissing $hashes) -eq 'synopsis and description') (Get-HelpMissing $hashes)
    Yes 'B  no help at all fails it' ((Get-HelpMissing $bare) -eq 'synopsis and description') (Get-HelpMissing $bare)
    Yes 'B  a help block passes it' ((Get-HelpMissing $good) -eq '') (Get-HelpMissing $good)
}
finally { Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
