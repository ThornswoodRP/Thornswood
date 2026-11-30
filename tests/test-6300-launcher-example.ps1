<#
  test-6300-launcher-example.ps1

      pwsh -NoProfile -File tests/test-6300-launcher-example.ps1

  #6300. The launcher's example config.json sat at the top of the
  repository, while the site's sits beside the site. It is now
  launcher\config.example.json.

    A  it is tracked there, and no config.example.json is at the top;
    B  it is no launcher input: LauncherVersion.ps1's pathspec leaves it out
       (git ls-files, so a commit that only changes it gives the launcher no
       new number) and still takes launcher\app;
    C  merge-release.yml starts no run for it alone;
    D  every harness, script and page that names it names the new place.

  Read only.
#>
$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pass = 0; $fail = 0
function Yes([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
function Src([string]$Rel) { [IO.File]::ReadAllText((Join-Path $Repo $Rel)) -replace "`r`n", "`n" }

# A: where it is.
$tracked = @(& git -C $Repo ls-files)
Yes 'A  launcher/config.example.json is tracked' ($tracked -ccontains 'launcher/config.example.json')
Yes 'A  no config.example.json is at the top of the repository' (-not ($tracked -ccontains 'config.example.json'))
Yes 'A  site/config.example.json is still beside the site' ($tracked -ccontains 'site/config.example.json')

# B: not a launcher input.
. (Join-Path $Repo 'scripts/release/LauncherVersion.ps1')
$inputs = @(& git -C $Repo ls-files -- @($script:LauncherInputPathspec))
Yes 'B  LauncherVersion.ps1''s pathspec leaves launcher/config.example.json out' (-not ($inputs -ccontains 'launcher/config.example.json'))
Yes 'B  and still takes the launcher''s code' ($inputs -ccontains 'launcher/app/Config.cs')

# C: no merge release for it alone.
$wf = Src '.github/workflows/merge-release.yml'
$at = $wf.IndexOf("      - 'launcher/**'")
$not = $wf.IndexOf("      - '!launcher/config.example.json'")
Yes 'C  merge-release.yml''s paths leave launcher/config.example.json out, after launcher/**' ($at -ge 0 -and $not -gt $at)

# D: every reader names the new place.
foreach ($f in 'tests/test-repo-docs.js', 'tests/test-vps-defaults.ps1', 'launcher/tests/test-3202-auto-update.ps1', 'scripts/vps/Set-Vps.ps1', 'launcher/README.md') {
    $t = Src $f
    $named = $t -match 'launcher[\\/]config\.example\.json' -or ($f -eq 'launcher/README.md' -and $t -match '`config\.example\.json`')
    Yes "D  $f names launcher's config.example.json" $named
}
Yes 'D  test-repo-docs.js reads it from launcher/' ((Src 'tests/test-repo-docs.js') -match "read\('launcher/config\.example\.json'\)")
Yes 'D  test-3202 reads it from launcher\' ((Src 'launcher/tests/test-3202-auto-update.ps1') -match "Join-Path \`$Repo 'launcher\\config\.example\.json'")
Yes 'D  test-vps-defaults.ps1 lists it as a baked copy at launcher/' ((Src 'tests/test-vps-defaults.ps1') -match "'launcher/config\.example\.json',")
Yes 'D  the top README no longer describes a root config.example.json' (-not ((Src 'README.md') -match '- `config\.example\.json`'))

Write-Host ''
Write-Host "$pass passed, $fail failed"
exit ([int]($fail -gt 0))
