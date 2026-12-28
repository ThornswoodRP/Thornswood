<#
  test-9668-sent-functions.ps1

      pwsh -NoProfile -File .\tests\test-9668-sent-functions.ps1

  #9668. Check-LiveGamemode.ps1 sent the box GamemodeId.ps1's
  Get-ThornswoodTablesTree by name alone, and that function calls
  Get-ThornswoodGamemodeBlob, so on the box the tables' tree was an error and
  the verdict was built on it. A script that sends one of its functions to the
  box now sends it with Get-ThornswoodFunctionText (Send-Script.ps1), which
  takes every function it calls along, however deep.

    A  Get-ThornswoodFunctionText of Get-ThornswoodTablesTree defines both
       functions, and the text works out a folder's tree in a fresh
       PowerShell that has nothing else, the same as here;
    B  it follows calls however deep, sends each function once, and sends
       none of PowerShell's own (mkdir) or a function nothing calls;
    C  a name with no function behind it throws, so nothing half sent goes;
    D  Check-LiveGamemode.ps1 builds what it sends with it;
    E  every other script here that still sends a function by name with
       (Get-Command NAME).Definition sends, in the same file, every function
       of the repository's that the named one calls, however deep: one that
       leaves a helper behind fails here, not on the box.

  Writes only under the temp folder.
#>
$env:THORNSWOOD_HARNESS = '1'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
$utf8 = New-Object Text.UTF8Encoding($false)
function Defined([string]$text) {
    $t = $null; $e = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$t, [ref]$e)
    if ($e.Count) { return @('PARSE ERROR: ' + $e[0].Message) }
    return @($ast.FindAll({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) | ForEach-Object { $_.Name })
}

. (Join-Path $repo 'scripts\vps\Send-Script.ps1')
. (Join-Path $repo 'scripts\deploy\GamemodeId.ps1')

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('ts-9668-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    # ---- A ---------------------------------------------------------------
    $text = Get-ThornswoodFunctionText 'Get-ThornswoodTablesTree'
    $names = Defined $text
    Yes 'A  the tables tree goes with Get-ThornswoodGamemodeBlob, which it calls' ((@($names) -contains 'Get-ThornswoodTablesTree') -and (@($names) -contains 'Get-ThornswoodGamemodeBlob') -and @($names).Count -eq 2)
    $tables = Join-Path $scratch 'tables'
    New-Item -ItemType Directory -Force -Path $tables | Out-Null
    [IO.File]::WriteAllText((Join-Path $tables 'ONE_TABLE.json'), "{`"a`":1}`r`n", $utf8)
    [IO.File]::WriteAllText((Join-Path $tables 'TWO.json'), "[]`n", $utf8)
    $here = Get-ThornswoodTablesTree $tables
    $far = Join-Path $scratch 'far.ps1'
    [IO.File]::WriteAllText($far, $text + "Get-ThornswoodTablesTree '" + $tables.Replace("'", "''") + "'`n", $utf8)
    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $there = (@(& (Get-BoxPowerShell) -NoProfile -File $far 2>&1 | ForEach-Object { [string]$_ }) -join "`n").Trim() } finally { $ErrorActionPreference = $eap }
    Yes "A  on its own in a fresh PowerShell the text gives the same tree ($here)" ($here -match '^[0-9a-f]{40}$' -and $there -eq $here)
    if ($there -ne $here) { Write-Host ('      it said: ' + $there) }

    # ---- B ---------------------------------------------------------------
    $lib = Join-Path $scratch 'lib.ps1'
    [IO.File]::WriteAllText($lib, @'
function Test-T9668Top { $x = Test-T9668Middle 1; mkdir -Force 'nowhere' | Out-Null; Write-Output (Test-T9668Middle $x) }
function Test-T9668Middle([int]$n) { if ($n -gt 5) { return Test-T9668Top } ; return Test-T9668Bottom $n }
function Test-T9668Bottom([int]$n) { return $n + 1 }
function Test-T9668Unused { Test-T9668Bottom 2 }
'@, $utf8)
    . $lib
    $text = Get-ThornswoodFunctionText 'Test-T9668Top'
    $names = @(Defined $text)
    Yes 'B  a call two deep goes too, each function once' (($names -join ',') -eq 'Test-T9668Top,Test-T9668Middle,Test-T9668Bottom')
    Yes 'B  PowerShell''s own mkdir and a function nothing calls stay here' (-not ($names -contains 'mkdir') -and -not ($names -contains 'Test-T9668Unused'))

    # ---- C ---------------------------------------------------------------
    $threw = $false
    try { [void](Get-ThornswoodFunctionText 'Test-T9668NotThere') } catch { $threw = $_.Exception.Message -match 'Nothing was sent' }
    Yes 'C  a name with no function behind it throws, and says nothing was sent' $threw

    # ---- D ---------------------------------------------------------------
    $live = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Check-LiveGamemode.ps1'))
    Yes 'D  Check-LiveGamemode.ps1 sends the tables tree with Get-ThornswoodFunctionText' ($live -match "Get-ThornswoodFunctionText 'Get-ThornswoodTablesTree'" -and $live -notmatch '\(Get-Command [A-Za-z-]+\)\.Definition')

    # ---- E ---------------------------------------------------------------
    $files = @(Get-ChildItem -LiteralPath (Join-Path $repo 'scripts') -Recurse -File -Filter '*.ps1' | Where-Object { $_.FullName -notmatch '[\\/]tests[\\/]' })
    $defs = @{}
    $asts = @{}
    foreach ($f in $files) {
        $t = $null; $e = $null
        $ast = [System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$t, [ref]$e)
        $asts[$f.FullName] = $ast
        foreach ($d in $ast.FindAll({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true)) {
            if (-not $defs.ContainsKey($d.Name)) { $defs[$d.Name] = New-Object System.Collections.ArrayList }
            [void]$defs[$d.Name].Add($d)
        }
    }
    function Calls([string]$name) {
        $out = @{}
        if (-not $defs.ContainsKey($name)) { return @() }
        foreach ($d in $defs[$name]) {
            foreach ($c in $d.Body.FindAll({ param($a) $a -is [System.Management.Automation.Language.CommandAst] }, $true)) {
                $n = $c.GetCommandName()
                if ($n -and $defs.ContainsKey($n)) { $out[$n] = $true }
            }
        }
        return @($out.Keys)
    }
    $senders = 0; $short = @()
    foreach ($f in $files) {
        $src = [IO.File]::ReadAllText($f.FullName)
        $sent = @([regex]::Matches($src, '\(Get-Command ([A-Za-z][A-Za-z0-9-]*)\)\.Definition') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
        if (-not $sent.Count) { continue }
        $senders++
        $need = @{}; $todo = New-Object System.Collections.Queue
        foreach ($s in $sent) { $todo.Enqueue($s) }
        while ($todo.Count) {
            $n = $todo.Dequeue()
            if ($need.ContainsKey($n)) { continue }
            $need[$n] = $true
            foreach ($c in (Calls $n)) { $todo.Enqueue($c) }
        }
        $missing = @($need.Keys | Where-Object { $sent -notcontains $_ } | Sort-Object)
        if ($missing.Count) { $short += ($f.Name + ' sends ' + ($sent -join ', ') + ' without ' + ($missing -join ', ')) }
    }
    Yes "E  each of the $senders scripts that send functions by name sends every function they call" ($senders -gt 0 -and -not $short.Count)
    foreach ($s in $short) { Write-Host ('      ' + $s) }
} finally {
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
