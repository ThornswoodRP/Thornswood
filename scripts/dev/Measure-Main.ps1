<#
.SYNOPSIS
  Runs, on the checkout it is started in, the harnesses a dropped pull request failed, and writes which passed (#10376).

.DESCRIPTION
  main-failures.yml checks out a commit of main and runs this there, to say
  whether main fails the same harnesses without the pull request.
  scripts\ops\Main-Failures.js says why and reads what this writes.

  -Groups is JSON, one entry for each pull request:

      [{"pr": 10350, "need": "any", "harnesses": ["test-temp-folder.ps1"]}]

  The quickest harness of each comes first and runs first, and the rest run
  only when it did not settle the question: with need "any" one that passes
  makes the drop the pull request's own, and with "all" one that fails says
  main does not pass yet. So a pull request that broke three hundred
  harnesses costs one harness here.

  Each round goes through scripts\dev\Nightly-Harnesses.ps1 as every run of
  harnesses does, and leaves its report in -Out. A harness that fails is an
  answer, not a fault, so it does not make this red; a round that leaves no
  report does.

.PARAMETER Groups
  The JSON above.

.PARAMETER Out
  The folder the reports go in, first.xml and rest.xml.

.PARAMETER Runner
  The script that runs named harnesses. The checkout's own unless a test
  hands in another.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Groups,
    [Parameter(Mandatory = $true)][string]$Out,
    [string]$Runner = (Join-Path (Join-Path (Join-Path (Get-Location).Path 'scripts') 'dev') 'Nightly-Harnesses.ps1')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$null = New-Item -ItemType Directory -Force -Path $Out

# One round: the names run, and each one's verdict out of the report.
function Measure-Round([string[]]$Names, [string]$Report) {
    & $Runner -Only ($Names -join ' ') -Throttle 6 -BudgetSeconds 1200 -Report $Report | Out-Host
    if (-not (Test-Path -LiteralPath $Report)) { throw "the harnesses left no report ($Report), so nothing was measured: $($Names -join ', ')" }
    $passed = @{}
    foreach ($s in @(([xml][IO.File]::ReadAllText($Report)).SelectNodes('//testsuite'))) { $passed[$s.GetAttribute('name')] = ($s.GetAttribute('failures') -eq '0') }
    return $passed
}

$all = @($Groups | ConvertFrom-Json)
$first = @($all | ForEach-Object { @($_.harnesses)[0] } | Select-Object -Unique)
$said = Measure-Round $first (Join-Path $Out 'first.xml')
$rest = @($all | ForEach-Object {
        $names = @($_.harnesses)
        $settled = if ($_.need -eq 'any') { $said[$names[0]] } else { -not $said[$names[0]] }
        if (-not $settled) { $names | Select-Object -Skip 1 }
    } | Where-Object { -not $said.ContainsKey($_) } | Select-Object -Unique)
if ($rest.Count) {
    $more = Measure-Round $rest (Join-Path $Out 'rest.xml')
    foreach ($n in $more.Keys) { $said[$n] = $more[$n] }
}
foreach ($n in @($said.Keys | Sort-Object)) { Write-Host ("{0} {1}" -f $(if ($said[$n]) { 'passed' } else { 'failed' }), $n) }
exit 0
