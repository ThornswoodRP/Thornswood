<#
  test-10651-claim-lists.ps1

  expire-claims.yml keeps a claim while an open pull request names the issue
  as its work, and it reads that the way scripts/ops/Sync-Board.js does: a
  word such as Refs or Closes, then a list of numbers. Before #10651 the list
  stopped at a comma followed by "and" or "&", so in "Refs #101, #102, and
  #103" the workflow saw #101 and #102 only, and #103's claim could expire
  while its pull request was open. The bot's pull request check reads all
  three.

  What it proves, with the workflow's own $ref and $names lines:
    - every number of "#1, #2, and #3" and "#1, #2, & #3" is named;
    - the lists the workflow already read still are (a comma, and, &, a slash);
    - a number after the list, in another sentence, is not named;
    - a bare mention with no keyword names nothing.

  Reads the workflow only; writes nothing.
#>
$ErrorActionPreference = 'Stop'
$pass = 0; $fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$root = Split-Path -Parent $PSScriptRoot
$yml = Join-Path $root '.github/workflows/expire-claims.yml'
$lines = [System.IO.File]::ReadAllLines($yml)
$refLine = @($lines | Where-Object { $_ -match '^\s*\$ref = ' })
$namesLine = @($lines | Where-Object { $_ -match '^\s*\$names = ' })
Yes 'expire-claims.yml has one $ref line and one $names line' ($refLine.Count -eq 1 -and $namesLine.Count -eq 1)
if ($refLine.Count -eq 1 -and $namesLine.Count -eq 1) {
    # Each line is single-quoted pieces joined with +, and $ref; read them as
    # the workflow builds them, without running the line.
    function ValueOf([string]$line, [hashtable]$vars) {
        $rhs = $line.Substring($line.IndexOf('=') + 1).Trim()
        $out = ''
        foreach ($m in [regex]::Matches($rhs, '''((?:[^'']|'''')*)''|\$(\w+)')) {
            if ($m.Groups[1].Success) { $out += $m.Groups[1].Value.Replace("''", "'") } else { $out += $vars[$m.Groups[2].Value] }
        }
        return $out
    }
    $ref = ValueOf $refLine[0] @{}
    $names = ValueOf $namesLine[0] @{ ref = $ref }
    Yes 'the pattern is read whole: a keyword, the list and the number' ($names.StartsWith('(?i)\b(?:close') -and $names.EndsWith('{0}\b') -and $names.Contains($ref + '\d+'))
    function Named([string]$text, [int]$n) { return [regex]::IsMatch($text, ($names -f $n)) }

    $comma = 'Refs #101, #102, and #103'
    Yes 'Refs #101, #102, and #103 names #103 (#10651)' (Named $comma 103)
    Yes '  and still names #101 and #102' ((Named $comma 101) -and (Named $comma 102))
    Yes 'Closes #7, #8, & #9 names #9' (Named 'Closes #7, #8, & #9' 9)
    Yes 'Refs #101, #102 and #103 names #103, as before' (Named 'Refs #101, #102 and #103' 103)
    Yes 'Refs #1, #2 / #3 & #4 names #4, as before' (Named 'Refs #1, #2 / #3 & #4' 4)
    Yes 'Test task for #40: names #40, as before' (Named 'Test task for #40: Forge lists what you can make' 40)
    Yes 'ThornswoodRP/Thornswood#77 in a list names #77' (Named 'Refs #5, and ThornswoodRP/Thornswood#77' 77)
    Yes 'a number after the list, in the next sentence, is not named' (-not (Named 'Refs #1, and see #2' 2))
    Yes 'a bare mention with no keyword names nothing' (-not (Named 'Like #12 said, see #13' 13))
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $pass, $fail)
if ($fail -gt 0) { exit 1 }
