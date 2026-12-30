<#
  test-11163-prune-walk-scratch.ps1

      pwsh -NoProfile -File ./tests/test-11163-prune-walk-scratch.ps1

  Issue #11163. test-4153, beside this, walked the whole checkout and opened
  every text file, the scratch in temp too. A harness
  running beside it removed temp/gate-map-81/latest.json between the walk and
  the read, and that stopped a Dev release (run 52647351007).

  This runs a copy of test-4153 in a small checkout of its own and holds that
  it reads the files git tracks and no others: an untracked file under temp
  that names the workflow is not read, and a tracked one is still found. The
  line of engine.yml it lets be, and its count of files read, are held too.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# In two parts: test-4153 finds any tracked file that names it, this one too.
$name = 'engine-' + 'prune'
$harness = "tests/test-4153-$name-gone.ps1"
$copy = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-11163-' + [Guid]::NewGuid().ToString('N'))

function Put([string]$rel, [string]$text) {
    $to = Join-Path $copy $rel
    $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $to))
    [IO.File]::WriteAllText($to, $text)
}
function Track {
    & git -C $copy add -A -- . ':(exclude)temp'
    if ($LASTEXITCODE -ne 0) { throw "git add in the scratch checkout said $LASTEXITCODE" }
}
function Run-It {
    $out = & pwsh -NoProfile -File (Join-Path $copy $harness) 2>&1 | Out-String
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $out }
}

$null = New-Item -ItemType Directory -Path $copy
try {
    & git -C $copy init -q
    if ($LASTEXITCODE -ne 0) { throw "git init in the scratch checkout said $LASTEXITCODE" }
    & git -C $copy config core.autocrlf false
    if ($LASTEXITCODE -ne 0) { throw "git config in the scratch checkout said $LASTEXITCODE" }
    Put $harness ([IO.File]::ReadAllText((Join-Path $Repo $harness)))
    Put 'tests/Tracked-Paths.ps1' ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Tracked-Paths.ps1')))
    $history = "# $name.yml, which waits on this workflow's workflow_run, never ran"
    Put '.github/workflows/engine.yml' ($history + "`nname: engine`n")
    foreach ($i in 1..510) { Put "docs/page-$i.md" "page $i`n" }
    Track

    $clean = Run-It
    Yes 'test-4153 passes in a checkout where only engine.yml''s line of history names the workflow' ($clean.Code -eq 0)

    Put 'temp/gate-map-81/latest.json' ("{`"file`":`"$name.yml`"}`n")
    $scratch = Run-It
    Yes 'an untracked file under temp that names it is not read (#11163)' ($scratch.Code -eq 0 -and $scratch.Out -notmatch 'gate-map-81')
    if ($scratch.Code -ne 0) { Write-Host ($scratch.Out.TrimEnd() -replace '(?m)^', '      ') }

    Put 'docs/page-7.md' "see $name.yml`n"
    $named = Run-It
    Yes 'a tracked file that names it is still found, with its line' ($named.Code -eq 1 -and $named.Out -match 'docs/page-7\.md:1: see ')
    Put 'docs/page-7.md' "page 7`n"

    # Git quotes the UTF-8 bytes of this name in its line-based output.
    $quotedName = 'docs/caf' + [char]0xE9 + '[7].md'
    Put $quotedName "see $name.yml`n"
    Track
    $printed = @(& git -C $copy -c core.quotePath=true ls-files -- docs)
    if ($LASTEXITCODE -ne 0) { throw "git ls-files in the scratch checkout said $LASTEXITCODE" }
    Yes 'plain git ls-files quotes the planted name' (@($printed | Where-Object { $_.StartsWith('"docs/caf') }).Count -eq 1)
    $literal = Run-It
    Yes 'a tracked file with a name git quotes is found by its literal name' ($literal.Code -eq 1 -and $literal.Out.Contains("${quotedName}:1: see "))
    Put $quotedName "another page`n"
    Track

    Put '.github/workflows/engine.yml' ($history + "`n# started by $name.yml`n")
    $more = Run-It
    Yes 'any other line of engine.yml that names it is found too' ($more.Code -eq 1 -and $more.Out -match 'engine\.yml:2: ' -and $more.Out -notmatch 'engine\.yml:1: ')
    Put '.github/workflows/engine.yml' ($history + "`nname: engine`n")

    & git -C $copy rm -r -q --cached docs
    if ($LASTEXITCODE -ne 0) { throw "git rm in the scratch checkout said $LASTEXITCODE" }
    $few = Run-It
    Yes 'a checkout with too few tracked files fails its count' ($few.Code -eq 1 -and $few.Out -match "FAIL  it read the repository's text files")
}
finally { Remove-Item -LiteralPath $copy -Recurse -Force }

# The six others that walked the checkout from its root and opened what they
# found in temp. Each asks git for its files now, and walks nothing from there.
$walk = '(?i)Get-ChildItem -LiteralPath \$(repo|root) -Recurse|\bwalk\(ROOT\b|os\.walk\(ROOT\)'
foreach ($rel in 'scripts/tests/test-send-script.ps1', 'tests/test-4346-secrets-one-reader.ps1', 'tests/test-4534-ombo2a-revision.js',
                 'tests/test-5660-fail-lines.ps1', 'tests/test-7682-no-polling-waits.js', 'bot/tests/test-7924-bot-data-own.py') {
    $code = [IO.File]::ReadAllText((Join-Path $Repo $rel))
    $readsTracked = if ($rel.EndsWith('.ps1')) { $code -match '\bGet-TrackedPaths\b' } else { $code -match "\bgit\b[^\r\n]*ls-files" }
    Yes "$rel reads the files git tracks, and does not walk the checkout" ($readsTracked -and $code -notmatch $walk)
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
