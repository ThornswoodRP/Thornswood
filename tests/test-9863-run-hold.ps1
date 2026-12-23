<#
  test-9863-run-hold.ps1

  A real game run whose launcher holds Play ends at once with the launcher's
  own reason (#9863). On 22 Dec, Dev build-1.3.268, the launcher held Play
  with UPDATE THE MODS FIRST and wrote why to launcher.log ("The collection
  here is on revision 3 and the server's is 6. Play waits for the collection
  to be updated to revision 6."), and Run-RealClient.ps1 waited the whole 15
  minutes for Play and ended "Play was not there to press".

  Reads Run-RealClient.ps1 and launcher\app\Shell.cs. Starts nothing: no
  launcher, no game, no window.
#>
$ErrorActionPreference = 'Stop'
$top = Split-Path -Parent $PSScriptRoot
$path = Join-Path $top 'scripts\dev\Run-RealClient.ps1'
$code = [IO.File]::ReadAllText($path)
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseInput($code, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw $errors[0] }

$script:passed = 0; $script:failed = 0
function Yes([string]$label, [bool]$ok, [string]$saw = '') {
    if ($ok) { $script:passed++; Write-Host "PASS  $label" }
    else { $script:failed++; Write-Host "FAIL  $label"; if ($saw) { Write-Host "      saw: $saw" } }
}

# The launcher's log stamp, as the run reads it, and the hold reader.
$stampAst = $ast.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$launcherStamp' }, $true)
$holdAst = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-LauncherHold' }, $true)
Yes 'H1 Run-RealClient.ps1 has Get-LauncherHold, the reader of the launcher''s hold on Play' ($null -ne $holdAst)
if ($stampAst -and $holdAst) {
    . ([ScriptBlock]::Create($stampAst.Extent.Text + "`n" + $holdAst.Extent.Text))
    $at = '2026-12-22T08:47:10Z  '
    $stale = 'The collection here is on revision 3 and the server''s is 6. Play waits for the collection to be updated to revision 6.'
    $r = Get-LauncherHold @(($at + 'Ready.'), ($at + $stale), ($at + 'Scan finished.')) ''
    Yes 'H2 the launcher''s line that Play waits for the collection gives its own words' ($r -eq $stale) $r
    $ahead = 'The collection here is on revision 7, ahead of the server''s 6. Play waits for the server to be rebuilt on revision 7.'
    $r = Get-LauncherHold @($at + $ahead) ''
    Yes 'H3 a collection ahead of the server holds too' ($r -eq $ahead) $r
    $none = 'The collection is not installed yet. Play waits for it to be installed.'
    $r = Get-LauncherHold @($at + $none) ''
    Yes 'H4 a collection not installed holds too' ($r -eq $none) $r
    $r = Get-LauncherHold @(($at + $stale), ($at + 'Play no longer waits on the mods: the collection here is on revision 6, the one the server was built against.')) ''
    Yes 'H5 the launcher saying the wait is over ends the hold' ($r -eq '') $r
    $r = Get-LauncherHold @(($at + 'Scan finished.'), ($at + 'Failed to start: something')) $stale
    Yes 'H6 other lines leave a hold as it was' ($r -eq $stale) $r
    $r = Get-LauncherHold @('The collection here is on revision 3 and the server''s is 6. Play waits for the collection to be updated to revision 6.') ''
    Yes 'H7 a line with no time stamp, the tail of another write, is not a hold' ($r -eq '') $r
}

# The Play wait loop ends on the hold, at once, with the launcher's words.
$loop = $ast.Find({ param($n) $n -is [Management.Automation.Language.WhileStatementAst] -and $n.Condition.Extent.Text -eq '-not $pressed' }, $true)
$body = if ($loop) { $loop.Body.Extent.Text } else { '' }
$deadlineAt = $body.IndexOf('if ((Get-Date) -gt $deadline)')
$throwAt = $body.IndexOf('throw "The launcher holds Play: $hold"')
Yes 'L1 the Play wait loop stops with "The launcher holds Play:" and the launcher''s reason' ($throwAt -gt 0)
$readAt = $body.IndexOf('$hold = Get-LauncherHold @(Read-LauncherLines) $hold')
Yes 'L2 it reads the launcher''s log on every turn of the loop, before it looks at Play' ($readAt -gt 0 -and $readAt -lt $throwAt)
$check = [regex]::Match($body, 'if \(\$hold -and \$btn -and -not \$btn\.Current\.IsEnabled\)')
Yes 'L3 it stops only while Play is shown and not pressable, so a hold the launcher has dropped never stops it' ($check.Success -and $check.Index -lt $throwAt)
$follow = [regex]::Match($body, 'following that one\."; \$launcher = \$next;[^\r\n]*\$hold = '''';')
Yes 'L4 a launcher Velopack starts again begins with no hold' $follow.Success
$notDev = [regex]::Match($body, '(?s)if \(\$ch -and \$ch -ne ''dev''\) \{[^}]*\$hold = ''''')
Yes 'L5 a hold said while the launcher is not dev''s is not dev''s hold' $notDev.Success
Yes 'L6 the old 15 minute deadline is still there for a launcher that says nothing' ($deadlineAt -ge 0 -and $body.Contains('Play was not there to press in $PlayMinutes minutes'))
$init = [regex]::Match($code, '\$hold = ''''\r?\n')
Yes 'L7 the run starts with no hold' ($init.Success -and $loop -and $init.Index -lt $loop.Extent.StartOffset)

# The words the reader looks for are the ones the launcher writes
# (Shell.cs, SayCollectionHold and CollectionWait).
$shell = [IO.File]::ReadAllText((Join-Path $top 'launcher\app\Shell.cs'))
Yes 'S1 the launcher writes its hold as "<why> Play waits <for what>."' $shell.Contains('LogOnly(wait[0] + " Play waits " + wait[1] + ".");')
Yes 'S2 and its end as "Play no longer waits on the mods"' $shell.Contains('"Play no longer waits on the mods')
Yes 'S3 and each reason starts "The collection here is on revision" or "The collection is not installed yet."' ($shell.Contains('"The collection here is on revision " + mine + " and the server''s is "') -and $shell.Contains('"The collection here is on revision " + mine + ", ahead of the server''s "') -and $shell.Contains('"The collection is not installed yet."'))

Write-Host ''
Write-Host "$script:passed passed, $script:failed failed"
if ($script:failed) { exit 1 }
