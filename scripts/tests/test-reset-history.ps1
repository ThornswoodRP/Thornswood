<#
  test-reset-history.ps1

      pwsh -NoProfile -File .\scripts\tests\test-reset-history.ps1

  scripts\oneoff\Reset-History.ps1 refuses to run (#4745). The reset was done
  on 25 September (#567), and run again it would replace main with one commit
  with no parent and delete every other branch on GitHub.

  What it checks:
    1. the script's first statement after param is a throw that says STOP,
       names #567 and #4745, and says it is retired and resets nothing, and
       its header opens RETIRED. DO NOT RUN.;
    2. run in a scratch clone of a scratch origin, with -Yes, with -DryRun
       and with neither, it stops with that sentence, asks gh nothing, and
       leaves every branch on the origin as it was;
    3. scripts\oneoff\README.md says it refuses to run.

  NEVER CONNECTS. git talks only to the scratch origin on disk, and gh is a
  PowerShell function here, so nothing reaches GitHub.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent (Split-Path -Parent $Here)
$script = Join-Path (Join-Path (Join-Path $Repo 'scripts') 'oneoff') 'Reset-History.ps1'

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function G { $o = & git @args 2>&1; if ($LASTEXITCODE -ne 0) { throw ('git ' + ($args -join ' ') + ': ' + ($o | Out-String)) }; ($o | Out-String).Trim() }

# ---- 1. the refusal is the first thing it does --------------------------------
$text = [IO.File]::ReadAllText($script)
$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($text, $script, [ref]$tokens, [ref]$errors)
Yes 'Reset-History.ps1 parses' (@($errors).Count -eq 0)
$first = $null
if ($ast.EndBlock -and @($ast.EndBlock.Statements).Count) { $first = $ast.EndBlock.Statements[0] }
Yes 'its first statement after param is a throw' ($first -is [System.Management.Automation.Language.ThrowStatementAst])
$said = if ($first -is [System.Management.Automation.Language.ThrowStatementAst]) { $first.Extent.Text } else { '' }
Yes '  which says STOP, that it is retired and resets nothing' ($said -match "\('STOP\. Reset-History\.ps1 is retired and resets nothing\.")
Yes '  and names #567 and #4745' ($said -match '#567' -and $said -match '#4745')
$headEnd = $text.IndexOf('#>')
$header = if ($headEnd -gt 0) { $text.Substring(0, $headEnd) } else { '' }
Yes 'its header opens RETIRED. DO NOT RUN. and names #4745' ($header -match 'RETIRED\. DO NOT RUN\.' -and $header -match '#4745')

# ---- 2. run in a scratch clone, it changes nothing ----------------------------
# The stand-in for gh writes down every call; the refusal should leave it empty.
function global:gh { $global:TsGhCalls += ($args -join ' '); $global:LASTEXITCODE = 0; return '' }
$w = Join-Path ([IO.Path]::GetTempPath()) ('ts-reset-' + [Guid]::NewGuid().ToString('N'))
try {
    New-Item -ItemType Directory -Path $w | Out-Null
    $origin = Join-Path $w 'origin.git'
    $seed = Join-Path $w 'seed'
    G init -q --bare -b main $origin | Out-Null
    G init -q -b main $seed | Out-Null
    Push-Location $seed
    try {
        G config user.email t@t | Out-Null; G config user.name t | Out-Null
        New-Item -ItemType Directory -Path (Join-Path 'scripts' 'oneoff') -Force | Out-Null
        Copy-Item -LiteralPath $script -Destination (Join-Path (Join-Path 'scripts' 'oneoff') 'Reset-History.ps1')
        Set-Content -Path 'a.txt' -Value 'one'
        G add -A | Out-Null; G commit -q -m 'first' | Out-Null
        G checkout -q -b hotfix/1.1.94-downgrade | Out-Null
        Set-Content -Path 'hot.txt' -Value 'the live build'
        G add -A | Out-Null; G commit -q -m 'hotfix' | Out-Null
        G checkout -q -b claude/old main | Out-Null; Set-Content -Path 'b.txt' -Value 'b'; G add -A | Out-Null; G commit -q -m 'old' | Out-Null
        G checkout -q main | Out-Null
        G remote add origin $origin | Out-Null
        G push -q origin main hotfix/1.1.94-downgrade claude/old | Out-Null
    } finally { Pop-Location }
    $clone = Join-Path $w 'patrick'
    G clone -q $origin $clone | Out-Null
    $home_ = Join-Path $w 'home'
    New-Item -ItemType Directory -Path $home_ | Out-Null
    $before = G --git-dir $origin for-each-ref --format '%(refname)=%(objectname)' refs/heads
    $copy = Join-Path (Join-Path (Join-Path $clone 'scripts') 'oneoff') 'Reset-History.ps1'
    foreach ($case in @(@{ Name = 'with -Yes'; Args = @{ Yes = $true } }, @{ Name = 'with -DryRun'; Args = @{ DryRun = $true } }, @{ Name = 'with neither'; Args = @{} })) {
        $global:TsGhCalls = @()
        $a = $case.Args
        $stopped = ''
        Push-Location $clone
        try { & $copy -BundleDir $home_ @a *>&1 | Out-Null } catch { $stopped = $_.Exception.Message }
        finally { Pop-Location }
        Yes ("run $($case.Name), it stops with the refusal") ($stopped -match '^STOP\. Reset-History\.ps1 is retired and resets nothing\.')
        Yes '  asks gh nothing' (@($global:TsGhCalls).Count -eq 0)
        Yes '  leaves every branch on the origin as it was' ((G --git-dir $origin for-each-ref --format '%(refname)=%(objectname)' refs/heads) -eq $before)
        Yes '  and writes no bundle' (@(Get-ChildItem -LiteralPath $home_).Count -eq 0)
    }
}
finally {
    Remove-Item -Path function:global:gh -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $w) { Remove-Item -LiteralPath $w -Recurse -Force }
}

# ---- 3. the folder's index says so --------------------------------------------
$index = [IO.File]::ReadAllText((Join-Path (Join-Path (Join-Path $Repo 'scripts') 'oneoff') 'README.md'))
$row = @($index -split "`r?`n" | Where-Object { $_.StartsWith('| `Reset-History.ps1`') })
Yes 'scripts\oneoff\README.md lists Reset-History.ps1 as refusing to run' ($row.Count -eq 1 -and $row[0] -match 'refuses to run' -and $row[0] -match '#4745')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
