<#
  test-10426-scratch-names.ps1

      pwsh -NoProfile -File .\tests\test-10426-scratch-names.ps1

  #10426. test-9668-sent-functions.ps1 kept its scratch folder in $T and then
  took the parser's tokens into $t. PowerShell ignores case in a variable's
  name, so the tokens replaced the folder, and the clean-up at the end removed
  whatever the last parsed script's words named in the checkout.

    A  the rule goes red on each shape of that mistake and stays green on the
       shapes that are fine, on small scripts written out here;
    B  no test in the repository has it: the variable a test's clean-up
       removes still holds what it was first given when the clean-up begins.

  The rule: outside its functions, a variable given to Remove-Item -Recurse is
  not written again, between its first write in the clean-up's own spelling and
  that clean-up, under another spelling, through [ref] or as a foreach's own
  variable. A function's variables are its own, so they are left out.

  Reads and parses only. It runs none of the scripts it reads, and it writes
  and removes nothing.
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

function Test-InFunction($node) {
    for ($up = $node.Parent; $up; $up = $up.Parent) {
        if ($up -is [System.Management.Automation.Language.FunctionDefinitionAst]) { return $true }
    }
    return $false
}
function Get-BareName($variable) { return ($variable.VariablePath.UserPath -replace '^(script|global|local|private):', '') }

# How a variable is written where it stands, or '' where it is only read.
function Get-WriteKind($variable) {
    $up = $variable.Parent
    if ($up -is [System.Management.Automation.Language.ConvertExpressionAst] -and $up.Type.TypeName.Name -eq 'ref') { return 'ref' }
    if ($up -is [System.Management.Automation.Language.ForEachStatementAst] -and $up.Variable -eq $variable) { return 'foreach' }
    $from = $variable
    while ($up -is [System.Management.Automation.Language.AttributedExpressionAst] -or $up -is [System.Management.Automation.Language.ArrayLiteralAst]) { $from = $up; $up = $up.Parent }
    if ($up -is [System.Management.Automation.Language.AssignmentStatementAst] -and $up.Left -eq $from) { return 'assign' }
    return ''
}

# One line for each write that replaces what a clean-up is about to remove.
function Get-LostScratch([string]$text) {
    $words = $null; $problems = $null
    $tree = [System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$words, [ref]$problems)
    if ($problems.Count) { return 'does not parse: ' + $problems[0].Message }
    $writes = @(foreach ($v in $tree.FindAll({ param($a) $a -is [System.Management.Automation.Language.VariableExpressionAst] }, $true)) {
        $kind = Get-WriteKind $v
        if ($kind -and -not (Test-InFunction $v)) {
            [pscustomobject]@{ Name = (Get-BareName $v); Kind = $kind; At = $v.Extent.StartOffset; Line = $v.Extent.StartLineNumber }
        }
    })
    $ends = @{}
    foreach ($c in $tree.FindAll({ param($a) $a -is [System.Management.Automation.Language.CommandAst] }, $true)) {
        if ($c.GetCommandName() -ne 'Remove-Item' -or (Test-InFunction $c)) { continue }
        $parts = @($c.CommandElements)
        if (-not @($parts | Where-Object { $_ -is [System.Management.Automation.Language.CommandParameterAst] -and $_.ParameterName -like 'r*' -and 'recurse'.StartsWith($_.ParameterName.ToLowerInvariant()) }).Count) { continue }
        foreach ($v in @($parts | Where-Object { $_ -is [System.Management.Automation.Language.VariableExpressionAst] })) {
            $name = Get-BareName $v
            if (-not $ends.ContainsKey($name) -or $ends[$name].At -lt $c.Extent.StartOffset) { $ends[$name] = [pscustomobject]@{ Name = $name; At = $c.Extent.StartOffset } }
        }
    }
    foreach ($end in $ends.Values) {
        $own = @($writes | Where-Object { $_.Name -eq $end.Name -and $_.At -lt $end.At } | Sort-Object At)
        $first = $own | Where-Object { $_.Name -ceq $end.Name } | Select-Object -First 1
        if (-not $first) { continue }
        foreach ($w in @($own | Where-Object { $_.At -gt $first.At })) {
            if ($w.Name -cne $first.Name -or $w.Kind -ne 'assign') {
                'line {0} writes ${1} ({2}) over ${3} from line {4}, which the clean-up removes' -f $w.Line, $w.Name, $w.Kind, $first.Name, $first.Line
            }
        }
    }
}

# ---- A: the rule itself ----------------------------------------------------
$bad = [ordered]@{
    'the parser''s tokens taken into the same name' = '$T = "a"; try { $t = $null; [void][Parser]::ParseFile($f, [ref]$t, [ref]$e) } finally { Remove-Item -LiteralPath $T -Recurse -Force }'
    'the same spelling filled through [ref]'        = '$T = "a"; [void][Parser]::ParseFile($f, [ref]$T, [ref]$e); Remove-Item -LiteralPath $T -Recurse'
    'another spelling assigned in a loop'           = '$T = "a"; foreach ($s in 1, 2) { $t = "b" }; Remove-Item $T -Recurse -Force'
    'a foreach that uses the name'                  = '$T = "a"; foreach ($t in 1, 2) { $t }; Remove-Item -LiteralPath $T -Recurse'
    'a script: prefix on the second write'          = '$T = "a"; $script:t = "b"; Remove-Item -LiteralPath $T -Recurse'
}
foreach ($k in $bad.Keys) { Yes "A  red on $k" (@(Get-LostScratch $bad[$k]).Count -gt 0) }
$good = [ordered]@{
    'a name nothing else uses'                 = '$scratch = "a"; $t = $null; [void][Parser]::ParseFile($f, [ref]$t, [ref]$e); Remove-Item -LiteralPath $scratch -Recurse'
    'the other spelling inside a function'     = '$T = "a"; function F { $t = "b"; return $t }; Remove-Item -LiteralPath $T -Recurse'
    'the other spelling before the folder'     = 'foreach ($t in 1, 2) { $t }; $T = "a"; Remove-Item -LiteralPath $T -Recurse'
    'the folder''s own path resolved in place' = '$T = "a"; $T = (Resolve-Path -LiteralPath $T).Path; Remove-Item -LiteralPath $T -Recurse'
}
foreach ($k in $good.Keys) { Yes "A  green on $k" (-not @(Get-LostScratch $good[$k]).Count) }

# ---- B: every test here ----------------------------------------------------
$tests = @(foreach ($d in 'tests', 'scripts/tests', 'launcher/tests', 'site/tests', 'game/tests') {
    Get-ChildItem -LiteralPath (Join-Path $repo $d) -Recurse -File -Filter '*.ps1'
})
$lost = @(foreach ($f in $tests) {
    foreach ($line in @(Get-LostScratch ([IO.File]::ReadAllText($f.FullName)))) {
        [IO.Path]::GetRelativePath($repo, $f.FullName).Replace('\', '/') + ': ' + $line
    }
})
Yes "B  none of the $($tests.Count) test scripts loses the folder its clean-up removes" ($tests.Count -gt 0 -and -not $lost.Count)
foreach ($line in $lost) { Write-Host ('      ' + $line) }

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
