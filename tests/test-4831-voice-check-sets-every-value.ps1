<#
  test-4831-voice-check-sets-every-value.ps1

      pwsh -NoProfile -File .\tests\test-4831-voice-check-sets-every-value.ps1

  #4831. scripts\vps\Check-VoiceInstall.ps1 expands Install-Voice.ps1's
  install here-string the way the install does and looks for a value that
  expanded to nothing. It said it set every value the here-string reads, but
  its list was kept by hand and had fallen behind: $AsSystem, $mostSet and
  $expectBuild were never set, so it only ever saw the start line with no
  voice cap, and the build line as an empty quote.

  This reads both scripts with PowerShell's parser and runs neither, so
  nothing in the here-string is expanded or run here:

    A  every outer variable the here-string reads is one the check sets
       before it expands the here-string;
    B  the cap comes from records\most-online.json's dev numbers through
       MaxOnline.ps1, in the form the install builds, so the capped start
       line is the one looked at;
    C  the build is read out of voice\voice-server.js the way the install
       reads it, and an empty build line is counted as a problem;
    D  the check sees the old state: with one of the three taken out of a copy
       of the check's text, A names it.

  Reads files only.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

# The outer variables the install's here-string reads: the variables among
# its nested expressions, so `$name, which the far side reads, is not one.
$install = [IO.File]::ReadAllText((Join-Path $repo 'scripts\deploy\Install-Voice.ps1'))
$ia = $L::ParseInput($install, [ref]$null, [ref]$null)
$here = @($ia.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$remote' -and
    $n.Right.Expression -is [System.Management.Automation.Language.ExpandableStringExpressionAst] }, $true))
Yes 'the install has one expandable here-string assigned to $remote' ($here.Count -eq 1)
$reads = @($here[0].Right.Expression.FindAll({ param($n) $n -is [System.Management.Automation.Language.VariableExpressionAst] }, $true) |
    ForEach-Object { $_.VariablePath.UserPath } | Sort-Object -Unique)
Yes ("the here-string reads outer values (" + ($reads -join ', ') + ')') ($reads.Count -ge 5)

$checkPath = Join-Path $repo 'scripts\vps\Check-VoiceInstall.ps1'
$check = [IO.File]::ReadAllText($checkPath)

# What a check's text sets at the top level before it expands the here-string.
function Missing([string]$text) {
    $a = $L::ParseInput($text, [ref]$null, [ref]$null)
    $at = $text.IndexOf('$ExecutionContext.InvokeCommand.ExpandString')
    if ($at -lt 0) { return @('(no expansion found)') }
    $set = @($a.EndBlock.Statements | Where-Object { $_.Extent.StartOffset -lt $at -and $_ -is [System.Management.Automation.Language.AssignmentStatementAst] } |
        ForEach-Object { $_.Left } | Where-Object { $_ -is [System.Management.Automation.Language.VariableExpressionAst] } |
        ForEach-Object { $_.VariablePath.UserPath })
    # A value set inside an if or a loop at the top level counts too, as long
    # as it was given a value before that, which the plain assignment covers.
    return @($reads | Where-Object { $set -notcontains $_ })
}

# ---- A ----------------------------------------------------------------------
$miss = @(Missing $check)
Yes ('A  the check sets every value the here-string reads' + $(if ($miss.Count) { ' (it leaves out ' + ($miss -join ', ') + ')' } else { '' })) ($miss.Count -eq 0)

# ---- B ----------------------------------------------------------------------
Yes 'B  the cap comes from the dev numbers through MaxOnline.ps1' (
    $check.Contains(". (Join-Path `$PSScriptRoot '..\deploy\MaxOnline.ps1')") -and $check -match '\$mostGot = Get-MostOnline -Channel dev')
$form = 'set THORNSWOOD_VOICE_MOST=$([int]$mostGot.Voice)&& '
Yes 'B  in the form the install builds' ($check.Contains('"' + $form + '"') -and $install.Contains('"' + $form + '"'))
$most = Get-Content -LiteralPath (Join-Path $repo 'records\most-online.json') -Raw | ConvertFrom-Json
Yes ('B  and the record gives dev voice a number, so the capped line is what is looked at (' + $most.dev.voice + ')') ([int]$most.dev.voice -gt 0)

# ---- C ----------------------------------------------------------------------
$buildRe = [regex]::Escape("const\s+BUILD\s*=\s*'([^']+)'")
Yes 'C  the build is read out of voice-server.js with the install''s own pattern' (
    $check.Contains("'..\..\voice\voice-server.js'") -and $check -match $buildRe -and $install -match $buildRe)
Yes 'C  and the check throws when it names no build, rather than expanding an empty one' ($check -match "if \(-not \`$b\.Success\) \{ throw")
Yes 'C  and an empty build line counts as a problem' ($check.Contains('-match "^\`$wantBuild\s*=\s*' + "''" + '"'))

# ---- D ----------------------------------------------------------------------
foreach ($v in 'AsSystem', 'mostSet', 'expectBuild', 'forwardSet') {
    $lines = $check -split "`n" | Where-Object { $_ -notmatch ('^\$' + $v + '\s*=') }
    $m2 = @(Missing ($lines -join "`n"))
    Yes ("D  with `$$v taken out, A names it") ($m2 -contains $v)
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
