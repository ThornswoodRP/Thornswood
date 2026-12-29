<#
  test-4263-distribution-rows-named.ps1

      pwsh -NoProfile -File .\tests\test-4263-distribution-rows-named.ps1

  #4263. tests\test-mustcopy-distribution.ps1 held this machine's
  Profile\OwnGame\files.txt to a count: as many Data\Platform\Distribution
  rows from Vortex as THIRD-PARTY.md says the Client Runtime has (67). On a
  team machine it found 68 and failed, and said nothing of which row was the
  extra one. Client Runtime 1.0.0, which collection revisions 1 and 2 still
  install, is 1.0.1 with ___systemPolyfill.js under Distribution as well
  (THIRD-PARTY.md, "Version 1.0.0"), which is one row more.

  This runs that test over planted files.txt lists and holds it to naming
  each Distribution row that is not a Client Runtime file, on any machine:
  the row check reads text only, so it needs no compiler and does not wait
  behind the Windows-only MustCopy part. Read only apart from its own
  scratch folder.
#>
$ErrorActionPreference = 'Stop'
$Test = Join-Path $PSScriptRoot 'test-mustcopy-distribution.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('test-4263-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Path $scratch
try {
    # files.txt rows are Kind|Origin|...|...|Rel.
    function Plant([string]$name, [string[]]$rels) {
        $p = Join-Path $scratch $name
        [IO.File]::WriteAllLines($p, [string[]]@($rels | ForEach-Object { 'F|V|0|0|' + $_ }))
        return $p
    }
    function Run([string]$list) {
        $argList = if ($list) { @('-FilesList', $list) } else { @() }
        $out = @(& pwsh -NoProfile -File $Test @argList 2>&1 | ForEach-Object { [string]$_ })
        return [pscustomobject]@{ Code = $LASTEXITCODE; Lines = $out }
    }
    $dist = 'Data\Platform\Distribution\'
    $poly = $dist + '___systemPolyfill.js'
    $cef = $dist + 'RuntimeDependencies\libcef.dll'
    $loc = $dist + 'RuntimeDependencies\CEF\locales\en-US.pak'

    # On a PC with the older runtime installed, only an explicit audit
    # should read its extra file (#10024). Never change the real install.
    $old = $env:THORNSWOOD_INSTALL
    $dir = Join-Path $scratch 'Profile/OwnGame'
    $null = New-Item -ItemType Directory -Path $dir -Force
    $legacy = Plant 'Profile/OwnGame/files.txt' @($cef, $loc, $poly, 'Data\Platform\Plugins\skymp5-client.js')
    try {
        $env:THORNSWOOD_INSTALL = $scratch
        $r = Run
        Yes 'the default checks all 67 current runtime files despite an older local inventory' (
            $r.Code -eq 0 -and ($r.Lines -match '^PASS  .*67 Distribution rows from Vortex \(has 67\)') -and
            -not ($r.Lines -match 'not a Client Runtime file: '))
    } finally { $env:THORNSWOOD_INSTALL = $old }
    $r = Run (Join-Path $scratch 'absent.txt')
    Yes 'an explicitly requested audit cannot pass with a missing list' (
        $r.Code -ne 0 -and ($r.Lines -match '^FAIL .*files\.txt'))
    $r = Run $legacy
    $named = @($r.Lines | Where-Object { $_ -match '^\s+not a Client Runtime file: ' })
    Yes ('a Distribution row that is not a Client Runtime file is named (' + ($named -join ' | ').Trim() + ')') (
        @($named | Where-Object { $_.EndsWith($poly) }).Count -eq 1)
    Yes '  and only it: a file the section names, a CEF locale and a row outside Distribution are not' ($named.Count -eq 1)
    Yes '  the check of the names fails, saying how many' (@($r.Lines | Where-Object { $_ -match '^FAIL  every Data\\Platform\\Distribution row from Vortex is a Client Runtime file \(1 is not\)' }).Count -eq 1)
    Yes '  and the run fails' ($r.Code -ne 0)

    $r = Run (Plant 'clean.txt' @($cef, $loc))
    Yes 'rows that are all Client Runtime files pass the names check' (
        @($r.Lines | Where-Object { $_ -match '^PASS  every Data\\Platform\\Distribution row from Vortex is a Client Runtime file' }).Count -eq 1 -and
        @($r.Lines | Where-Object { $_ -match 'not a Client Runtime file: ' }).Count -eq 0)
    Yes '  while the count still says how many it has against the section''s (2 here)' (
        @($r.Lines | Where-Object { $_ -match '^FAIL  this machine''s files\.txt has the Client Runtime''s \d+ Distribution rows from Vortex \(has 2\)' }).Count -eq 1)
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail -gt 0) { exit 1 }
exit 0
