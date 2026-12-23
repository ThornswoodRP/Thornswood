<#
  test-9712-task-refusals-said.ps1

  A box script that stops or starts a scheduled task says so, with Windows'
  answer, when Windows refuses it (#9712).

  WHY THIS EXISTS. Deploy-Docs.ps1, SiteRestart.ps1, Reset-Character.ps1,
  Reset-Npcs.ps1, Write-BotToken.ps1, Bot-Service.ps1 and vps-openssh.ps1
  stopped or started a task with -EA SilentlyContinue, so a refused stop or
  start said nothing, and the script learned of it later, if at all, as a
  site that never answered or a file still held.

    1. In each of those scripts, and in the text each sends to the box, no
       Stop-ScheduledTask or Start-ScheduledTask passes SilentlyContinue, and
       each is the one command of a try whose catch reads the refusal.
    2. Each such try, run alone in a fresh scope against a stand-in
       Stop-ScheduledTask and Start-ScheduledTask that refuse, says the task
       and the stand-in's answer.
    3. Teeth: one of them with -EA SilentlyContinue again fails 1 and says
       nothing in 2.

  Read only. Never connects to anything and touches no task.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = (Resolve-Path (Join-Path $Here '..')).Path

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# The scripts, and how many stops and starts each holds, so a scan that
# finds none cannot pass.
$scripts = [ordered]@{
    'scripts/deploy/Deploy-Docs.ps1'  = 2
    'scripts/deploy/SiteRestart.ps1'  = 2
    'scripts/ops/Reset-Character.ps1' = 2
    'scripts/ops/Reset-Npcs.ps1'      = 2
    'scripts/vps/Write-BotToken.ps1'  = 1
    'scripts/vps/Bot-Service.ps1'     = 1
    'scripts/vps/vps-openssh.ps1'     = 2
}

$Refusal = 'the stand-in refused it (#9712)'
$TaskName = 'Thornswood Stand-in 9712'

# The script's own text and every here-string in it, which is what a script
# sends to the box to run there.
function Get-Texts([string]$text) {
    $tokens = $null; $errs = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$tokens, [ref]$errs)
    $out = @(@{ Text = $text; Ast = $ast; Errors = @($errs) })
    foreach ($s in $ast.FindAll({ param($n)
                ($n -is [System.Management.Automation.Language.StringConstantExpressionAst] -or
                 $n -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) -and
                $n.StringConstantType -in 'SingleQuotedHereString', 'DoubleQuotedHereString' -and
                $n.Value -match '(Stop|Start)-ScheduledTask' }, $true)) {
        # A double-quoted here-string is read as it stands: what it expands is
        # not this check's business, and none of these scripts sends a stop in one.
        $e2 = $null
        $inner = [System.Management.Automation.Language.Parser]::ParseInput($s.Value, [ref]$null, [ref]$e2)
        $out += @{ Text = $s.Value; Ast = $inner; Errors = @($e2) }
    }
    return $out
}

# Every Stop-ScheduledTask and Start-ScheduledTask command in a text, each
# with the try it is the one command of, or $null.
function Get-Calls($t) {
    $calls = @()
    foreach ($c in $t.Ast.FindAll({ param($n)
                $n -is [System.Management.Automation.Language.CommandAst] -and
                $n.GetCommandName() -in 'Stop-ScheduledTask', 'Start-ScheduledTask' }, $true)) {
        $try = $null
        $p = $c.Parent
        # CommandAst -> PipelineAst -> NamedBlock/StatementBlock -> TryStatementAst
        while ($p -and -not ($p -is [System.Management.Automation.Language.TryStatementAst]) -and
               -not ($p -is [System.Management.Automation.Language.ScriptBlockAst] -and $null -eq $p.Parent)) {
            if ($p -is [System.Management.Automation.Language.StatementBlockAst] -and
                $p.Parent -is [System.Management.Automation.Language.TryStatementAst] -and
                $p.Parent.Body -eq $p) {
                if ($p.Statements.Count -eq 1) { $try = $p.Parent }
                break
            }
            $p = $p.Parent
        }
        # A catch that only keeps the answer, for the line after the try to
        # say, is run with that line.
        $after = ''
        if ($try -and $try.CatchClauses.Count -eq 1 -and
            $try.CatchClauses[0].Body.Extent.Text -match '^\{\s*\$\w+\s*=\s*\$_\.Exception\.Message\s*\}$') {
            $list = $try.Parent.Statements
            $i = $list.IndexOf($try)
            if ($i -ge 0 -and $i + 1 -lt $list.Count) { $after = $list[$i + 1].Extent.Text }
        }
        $calls += [pscustomobject]@{ Call = $c; Try = $try; After = $after }
    }
    return $calls
}

function Test-Call($k, [string]$where) {
    $line = $k.Call.Extent.Text
    $ok = $true
    if ($line -match 'SilentlyContinue') { $ok = $false }
    if (-not ($line -match '-(EA|ErrorAction)\s+Stop\b')) { $ok = $false }
    if (-not $k.Try -or $k.Try.CatchClauses.Count -ne 1) { $ok = $false }
    elseif ($k.Try.CatchClauses[0].Body.Extent.Text -notmatch '\$_\.Exception\.Message') { $ok = $false }
    return $ok
}

# A try run alone against stand-ins that refuse. What it says, any stream.
function Invoke-Refused([string]$tryText) {
    # Run here, an exit would end this harness, so it hands back instead.
    $tryText = $tryText -replace '\bexit\s+\d+', 'return'
    $run = @"
function Stop-ScheduledTask { [CmdletBinding()] param([string]`$TaskName) Refuse `$PSCmdlet }
function Start-ScheduledTask { [CmdletBinding()] param([string]`$TaskName) Refuse `$PSCmdlet }
# As the real ones refuse: an error that is not terminating, so the caller's
# -ErrorAction decides what becomes of it.
function Refuse(`$cmdlet) { `$cmdlet.WriteError([System.Management.Automation.ErrorRecord]::new([Exception]::new('$Refusal'), 'Refused', 'NotSpecified', `$null)) }
function Say([string]`$word, [string]`$what) { `$word + ' ' + `$what }
function Clear-ThornswoodHold { param([string]`$Target) }
`$Task = '$TaskName'; `$TaskName = `$Task; `$Port = 3001; `$out = @()
$tryText
`$out
"@
    $said = @(& ([scriptblock]::Create($run)) *>&1 | ForEach-Object { "$_" })
    return ($said -join "`n")
}

foreach ($rel in $scripts.Keys) {
    $path = Join-Path $repo ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
    $text = [IO.File]::ReadAllText($path) -replace "`r`n", "`n"
    $texts = @(Get-Texts $text)
    Yes "$rel and what it sends to the box parse" (@($texts | Where-Object { $_.Errors.Count }).Count -eq 0)
    $calls = @($texts | ForEach-Object { Get-Calls $_ })
    Yes ("1. $rel has its {0} stops and starts ({1})" -f $scripts[$rel], $calls.Count) ($calls.Count -eq $scripts[$rel])
    $n = 0
    foreach ($k in $calls) {
        $n++
        $what = $k.Call.GetCommandName() + ' ' + $n
        Yes "1. $rel $what passes no SilentlyContinue, stops on a refusal and reads it in its catch" (Test-Call $k $rel)
        if ($k.Try) {
            $said = Invoke-Refused ($k.Try.Extent.Text + "`n" + $k.After)
            Yes "2. $rel $what, refused, says the task and Windows' answer" ($said.Contains($TaskName) -and $said.Contains($Refusal))
        }
    }
}

# ---- 3. teeth ----------------------------------------------------------------
$path = Join-Path $repo (('scripts/deploy/SiteRestart.ps1') -replace '/', [IO.Path]::DirectorySeparatorChar)
$text = [IO.File]::ReadAllText($path) -replace "`r`n", "`n"
$quiet = $text.Replace('try { Stop-ScheduledTask -TaskName $Task -ErrorAction Stop }', 'try { Stop-ScheduledTask -TaskName $Task -EA SilentlyContinue }')
Yes '3. the quiet copy differs from SiteRestart.ps1' ($quiet -ne $text)
$k = @(@(Get-Texts $quiet) | ForEach-Object { Get-Calls $_ } | Where-Object { $_.Call.GetCommandName() -eq 'Stop-ScheduledTask' })
Yes '3. a stop with SilentlyContinue fails 1' ($k.Count -eq 1 -and -not (Test-Call $k[0] 'quiet'))
$said = Invoke-Refused ($k[0].Try.Extent.Text + "`n" + $k[0].After)
Yes '3. and says nothing when refused' (-not $said.Contains($Refusal))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
