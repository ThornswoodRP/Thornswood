<#
  test-4869-lock-summary-counts.ps1

      pwsh -NoProfile -File .\tests\test-4869-lock-summary-counts.ps1

  #4869. scripts\vps\Lock-VpsFolders.ps1 locks each folder in parts (the
  folder, then data, private and for-bot under a server). When a part could
  not be locked it said COULD NOT LOCK and added one to the refused count, then
  after the parts added the folder to the locked count all the same, so its
  last line counted one folder as locked and as refused, and a folder with two
  parts that failed as refused twice.

  This reads Lock-VpsFolders.ps1 with PowerShell's parser and runs its folder
  loop and its last line, on any machine, over folders made here. Access rules
  are Windows', so the script's Lock, Explicit, Show and Get-Acl are stood in
  for: the stand-in Lock fails for the parts a case names and changes nothing.
  The name rules are the script's own.

    A  three folders, one part of one that fails: 2 locked, 1 refused or
       failed, and it ends 1;
    B  two parts of the same folder that fail: still 1 refused or failed;
    C  nothing that fails: 3 locked, 0 refused, and it ends 0;
    D  the check sees the old state: with the folder counted as locked after a
       failed part, A reads 3 locked and 1 refused.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Lock-VpsFolders.ps1'))

# The script's folder loop and last line, with its name rules, behind
# stand-ins for what only Windows has.
function Body([string]$text) {
    $ast = $L::ParseInput($text, [ref]$null, [ref]$null)
    $st = @($ast.EndBlock.Statements)
    $rules = @($st | Where-Object { $_ -is [System.Management.Automation.Language.AssignmentStatementAst] -and
        $_.Left.Extent.Text -in '$nameRule', '$svcRule', '$leftRule', '$broad' } | ForEach-Object { $_.Extent.Text })
    $from = @($st | Where-Object { $_.Extent.Text.StartsWith('$folders = ') })[0].Extent.StartOffset
    return (@(
        '$ErrorActionPreference = ''Stop'''
        'function Say([string]$m) { Write-Output $m }'
        '$WhatIf = $false; $Parent = $env:TS4869_PARENT; $SiteSid = ''none''; $BotSid = ''none''; $dumpWriters = @()'
        '$keepers = @(''S-1-5-18'', ''S-1-5-32-544'')'
        'function Explicit([string]$path) { return @() }'
        'function Show([string]$path) { Say (''  shown '' + $path) }'
        'function Get-Acl { param([string]$LiteralPath) return [pscustomobject]@{ AreAccessRulesProtected = $true } }'
        'function Lock([string]$path, [bool]$only, [string[]]$writers = @()) {'
        '    foreach ($bad in @($env:TS4869_FAIL -split '';'' | Where-Object { $_ })) { if ($path.EndsWith($bad)) { throw ''access denied (stand-in)'' } }'
        '}'
    ) + $rules + @($text.Substring($from))) -join "`n"
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4869-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = @{ P = $env:TS4869_PARENT; F = $env:TS4869_FAIL }
try {
    foreach ($d in 'Thornswood-Server\data', 'Thornswood-Server\private', 'Thornswood-Server-Dev\data', 'Thornswood-Backup', 'NotThornswood') {
        $null = New-Item -ItemType Directory -Force -Path (Join-Path $T $d)
    }
    $env:TS4869_PARENT = $T
    $sep = [IO.Path]::DirectorySeparatorChar
    function Run([string]$text, [string[]]$failing) {
        $f = Join-Path $T ('run-' + [Guid]::NewGuid().ToString('N') + '.ps1')
        [IO.File]::WriteAllText($f, (Body $text))
        $env:TS4869_FAIL = (@($failing | ForEach-Object { $_.Replace('\', $sep) }) -join ';')
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(& $pwshExe -NoProfile -NonInteractive -File $f 2>&1 | ForEach-Object { [string]$_ }) }
        finally { $ErrorActionPreference = $eap; Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
        $text2 = $o -join "`n"
        $m = [regex]::Match($text2, 'LOCKED (\d+) folder\(s\), (\d+) refused or failed\.')
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Text = $text2
            Locked = $(if ($m.Success) { [int]$m.Groups[1].Value } else { -1 })
            Refused = $(if ($m.Success) { [int]$m.Groups[2].Value } else { -1 })
            Couldnt = ([regex]::Matches($text2, 'COULD NOT LOCK')).Count
        }
    }
    function Show($r) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

    # ---- A ------------------------------------------------------------------
    $a = Run $src @('Thornswood-Server\private')
    $ok = $a.Couldnt -eq 1 -and $a.Locked -eq 2 -and $a.Refused -eq 1 -and $a.Code -eq 1
    Yes ("A  one part that fails: $($a.Locked) locked, $($a.Refused) refused or failed, exit $($a.Code)") $ok
    if (-not $ok) { Show $a }

    # ---- B ------------------------------------------------------------------
    $b = Run $src @('Thornswood-Server\private', 'Thornswood-Server\data')
    $ok = $b.Couldnt -eq 2 -and $b.Locked -eq 2 -and $b.Refused -eq 1 -and $b.Code -eq 1
    Yes ("B  two parts of one folder that fail: $($b.Locked) locked, $($b.Refused) refused or failed") $ok
    if (-not $ok) { Show $b }

    # ---- C ------------------------------------------------------------------
    $c = Run $src @()
    $ok = $c.Couldnt -eq 0 -and $c.Locked -eq 3 -and $c.Refused -eq 0 -and $c.Code -eq 0
    Yes ("C  nothing that fails: $($c.Locked) locked, $($c.Refused) refused, exit $($c.Code)") $ok
    if (-not $ok) { Show $c }

    # ---- D ------------------------------------------------------------------
    $old = $src.Replace('$partFailed = $true }', '$refused++ }').Replace('if ($partFailed) { $refused++ } else { $done++ }', '$done++')
    $d = Run $old @('Thornswood-Server\private')
    Yes ("D  with the folder counted as locked after a failed part, A sees it ($($d.Locked) locked, $($d.Refused) refused)") ($old -ne $src -and $d.Locked -eq 3 -and $d.Refused -eq 1)
} finally {
    $env:TS4869_PARENT = $saved.P; $env:TS4869_FAIL = $saved.F
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
