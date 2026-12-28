<#
  test-windowless-tasks.ps1

      pwsh -NoProfile -File .\tests\test-windowless-tasks.ps1

  WHY THIS EXISTS. #10248: in December 2026 a command window flashed on One
  every five minutes. The real game run's task started pwsh on the desktop, where
  Windows opens a console window before PowerShell can hide it with
  -WindowStyle Hidden. scripts\dev\New-WindowlessAction.ps1 starts it through
  conhost.exe --headless, which has no window. On 28 Dec a window still came
  up there: harnesses started their little servers with Start-Process and did
  not say they are hidden, and each opened a terminal for as long as it ran.

  What it checks:
    1. every script that makes a task run as the person signed in makes its
       action with New-WindowlessAction, and none asks PowerShell to hide
       itself; the game run's and the clone report's are never made from an
       administrator's prompt, and the clone's report keeps what it said in a
       log;
    2. the action: conhost.exe from Windows' own folder, --headless, then the
       program in quotes and its arguments as given;
    3. on Windows, that action's own line, started: the pwsh in it runs a
       program of its own and writes what that said, with a space in the
       folder;
    4. every program a harness or a script for our own machines starts with
       Start-Process is hidden, or is one of the few made to be seen.

  Makes no task. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# ---- 1. the scripts that make one ------------------------------------------
$makers = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'scripts') -Recurse -File -Filter '*.ps1' |
    Where-Object { $_.FullName -notmatch '[\\/]scripts[\\/]tests[\\/]' } |
    ForEach-Object { [pscustomobject]@{ Name = $_.Name; Text = [IO.File]::ReadAllText($_.FullName) } } |
    Where-Object { $_.Text -match 'New-ScheduledTaskPrincipal[^\r\n]*-LogonType Interactive' -and $_.Name -ne 'New-WindowlessAction.ps1' })
Yes ("the scripts that make a task on somebody's desktop are found: " + (($makers | ForEach-Object { $_.Name }) -join ', ')) `
    (@('Watch-RealClient.ps1', 'Report-Clone.ps1', 'Fetch-Backups.ps1' | Where-Object { $makers.Name -notcontains $_ }).Count -eq 0)
foreach ($m in $makers) {
    Yes "$($m.Name) makes its task's action with New-WindowlessAction, and no other way" `
        ($m.Text -match "New-WindowlessAction\.ps1'\)" -and $m.Text -match '= New-WindowlessAction -Pwsh ' -and $m.Text -notmatch 'New-ScheduledTaskAction')
    Yes '  and does not leave PowerShell to hide its own window' ($m.Text -notmatch '-WindowStyle')
}

foreach ($n in 'Watch-RealClient.ps1', 'Report-Clone.ps1') {
    $text = ($makers | Where-Object { $_.Name -eq $n }).Text
    $asks = $text.IndexOf('Assert-OwnShell')
    $registers = $text.IndexOf('Register-ScheduledTask -TaskName $taskName -Action')
    $takesOff = $text.LastIndexOf('Unregister-ScheduledTask', $registers)
    Yes "$n stops in an administrator's prompt before it makes its task" ($asks -gt 0 -and $registers -gt $asks)
    if ($n -eq 'Report-Clone.ps1') { Yes '  and before it takes off the one there is' ($takesOff -gt $asks) }
}
Yes 'the clone''s report keeps what its morning run said in temp\clone-report.log' `
    (($makers | Where-Object { $_.Name -eq 'Report-Clone.ps1' }).Text -match '\$log = Join-Path \$root ''temp\\clone-report\.log''\r?\n[^\r\n]*New-WindowlessAction[^\r\n]*\*> ''''''\s*\+ \$log')

# ---- 2. the action ---------------------------------------------------------
. (Join-Path $Repo 'scripts/dev/New-WindowlessAction.ps1')
function New-ScheduledTaskAction { param($Execute, $Argument, $WorkingDirectory) [pscustomobject]@{ Execute = $Execute; Argument = $Argument; WorkingDirectory = $WorkingDirectory } }
$a = New-WindowlessAction -Pwsh 'C:\Program Files\PowerShell\7\pwsh.exe' -Argument '-NoProfile -File "C:\a b\c.ps1"' -WorkingDirectory 'C:\a b'
Yes "the action starts conhost.exe, on Windows from its own folder" ($a.Execute -eq $(if ($OnWindows) { Get-WindowsPath 'System32\conhost.exe' } else { 'conhost.exe' }))
Yes '  with no window, the program in quotes and its arguments as given' ($a.Argument -ceq '--headless "C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -File "C:\a b\c.ps1"')
Yes '  in the folder given' ($a.WorkingDirectory -eq 'C:\a b')

# ---- 3. its line, started --------------------------------------------------
if ($OnWindows) {
    $T = Join-Path ([IO.Path]::GetTempPath()) ('test windowless ' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $T | Out-Null
    try {
        [IO.File]::WriteAllText((Join-Path $T 'one.ps1'), "`$said = & cmd.exe /c echo from a child`r`n[IO.File]::WriteAllText((Join-Path `$PSScriptRoot 'said.txt'), `$said)`r`n")
        $a = New-WindowlessAction -Pwsh (Get-BoxPowerShell) -Argument ('-NoProfile -NonInteractive -File "' + (Join-Path $T 'one.ps1') + '"') -WorkingDirectory $T
        $p = Start-Process -FilePath $a.Execute -ArgumentList $a.Argument -WorkingDirectory $a.WorkingDirectory -PassThru
        $ended = $p.WaitForExit(120000)
        if (-not $ended) { $p.Kill($true) }
        $said = Join-Path $T 'said.txt'
        Yes 'started, it ends' $ended
        Yes '  after its pwsh ran a program of its own and wrote what that said' ((Test-Path -LiteralPath $said) -and [IO.File]::ReadAllText($said) -eq 'from a child')
    } finally { Remove-Item -LiteralPath $T -Recurse -Force }
} else { Write-Host 'SKIP  starting the action: conhost.exe is Windows only' }

# ---- 4. what a harness or a dev script starts ------------------------------
# Start-Process gives a console program a new console, which on a desktop is
# a window in front of whoever is there, unless the call says otherwise.
$seen = @{
    'explorer.exe' = 'the desktop itself'
    '$launcherExe' = 'the launcher'
    '$loader'      = 'the game'
    'bash'         = 'the Linux trace, which has no desktop'
    '$a.Execute'   = 'conhost.exe --headless, in this harness'
}
function Find-ShownStarts([string]$text) {
    $tokens = $null; $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseInput($text, [ref]$tokens, [ref]$errors)
    foreach ($c in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -in 'Start-Process', 'saps', 'start' }, $true)) {
        $said = @($c.CommandElements | Where-Object { $_ -is [Management.Automation.Language.CommandParameterAst] } | ForEach-Object { $_.ParameterName })
        if ($said -contains 'WindowStyle' -or $said -contains 'NoNewWindow') { continue }
        # A splatted table counts when the file puts a WindowStyle in it.
        $tables = @($c.CommandElements | Where-Object { $_ -is [Management.Automation.Language.VariableExpressionAst] -and $_.Splatted } | ForEach-Object { [regex]::Escape($_.VariablePath.UserPath) })
        if (@($tables | Where-Object { $text -match ('\$' + $_ + '(\.WindowStyle|\[''WindowStyle''\])? *= *[^\r\n]*Hidden') }).Count) { continue }
        $words = @($c.CommandElements | Select-Object -Skip 1 | Where-Object { $_ -isnot [Management.Automation.Language.CommandParameterAst] })
        if ($words.Count -and $seen.ContainsKey($words[0].Extent.Text)) { continue }
        '{0}: {1}' -f $c.Extent.StartLineNumber, ($c.Extent.Text -split '\r?\n')[0]
    }
}
$files = @(& git -C $Repo ls-files -- '*.ps1' | Where-Object { $_ -match '(^|/)tests/|^scripts/dev/' })
$shown = @(foreach ($f in $files) { foreach ($s in @(Find-ShownStarts ([IO.File]::ReadAllText((Join-Path $Repo $f))))) { "${f}:$s" } })
Yes ("nothing in $($files.Count) harnesses and dev scripts starts a program in a window of its own" + $(if ($shown.Count) { ': ' + ($shown -join ' | ') })) ($files.Count -gt 100 -and $shown.Count -eq 0)
Yes '  and the check sees one that does, and one whose table does not hide it' `
    (@(Find-ShownStarts 'Start-Process -FilePath $pwshExe -ArgumentList $serve -PassThru').Count -eq 1 -and @(Find-ShownStarts "`$how = @{ PassThru = `$true }`nStart-Process node @how").Count -eq 1)
Yes '  not one that is hidden, said on the call or in its table' `
    (@(Find-ShownStarts "Start-Process node -WindowStyle Hidden`nStart-Process node -NoNewWindow`n`$h = @{ WindowStyle = 'Hidden' }`nStart-Process node @h`n`$k = @{}`n`$k['WindowStyle'] = 'Hidden'`nStart-Process node @k").Count -eq 0)

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
