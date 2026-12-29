<#
  test-get-logs.ps1

      pwsh -NoProfile -File .\tests\test-get-logs.ps1

  Get-Logs.ps1, issue #453 leftover: the rolled generations of every log
  that rolls come down with the current file. door.log does not roll, so it
  stays current-only. The deploy agent's log of each Deployment comes down
  too (#6149), and what the game server said during it, which the agent
  keeps in the server's private folder and out of the log it serves (#5268).

  And the pull itself (#1605). On 4 Oct every pull under PowerShell 7.6.6
  printed a MetadataError for every log, said "1 lines" for each, and wrote a
  rolled generation the box does not have as a file holding the MISSING line.
  Two causes. The script kept what ssh answered in $lines, which is the
  [int]$Lines parameter, because PowerShell names ignore case. And it made up
  the names: .1 through .5 of every log that rolls, each asked for whether
  the box had it or not, 15 of 31 asks on that pull answered MISSING. It now
  asks the box once which files it has and reads exactly those.

  So this runs the real script against a stand-in ssh that runs each
  question's PowerShell, the way the box would, against a stand-in box in a
  temp folder, and looks at what it asks, what it says and what it leaves in
  the folder.

  And the window (#7060): only generations the box wrote in the last -Days
  days come down, and -Match keeps only the lines holding one of its words,
  so a pull fits under what the gate sends back.

  And one Deployment alone (#9705): -Deployment brings the log of a content
  build, which the deploy agent keeps in its own folder, or of a server's
  Deployment, whole, and nothing else.

  And the folder after a pull (#4477): a copy an earlier pull left of a log
  this one did not write (not on the box now, a read that failed, outside
  the window) is taken out and said, so every log left is this pull's.

  No ssh and no VPS.
#>
[CmdletBinding()]
param([string]$RepoPath)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
if ($RepoPath) { $repo = $RepoPath }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$getLogs = Join-Path $repo 'scripts\vps\Get-Logs.ps1'
Yes 'Get-Logs.ps1 is in scripts\vps' (Test-Path -LiteralPath $getLogs)

$errs = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($getLogs, [ref]$null, [ref]$errs)
Yes 'Get-Logs.ps1 parses' (@($errs).Count -eq 0)
if (@($errs).Count -gt 0) {
    foreach ($e in $errs) { Write-Host ("  parse: {0}" -f $e) }
}

$text = [IO.File]::ReadAllText($getLogs)
Yes 'header says the rolled generations come down' ($text -match 'its\s+rolled generations come down too')
Yes 'header says the box is asked which it has' ($text -match 'the box is asked\s+once which of them it has')
Yes 'header says door.log does not roll' ($text -match 'door\.log does not roll')
Yes 'a window in days, 2 unless said (#7060)' ($text -match '\[int\]\$Days\s+= 2,')
Yes 'and the words to keep, matched as plain text' ($text -match '\[string\]\$Match = ''''' -and $text -match '-SimpleMatch')
$gateVerbs = Get-Content -Raw -LiteralPath (Join-Path $repo 'scripts\vps\gate\verbs.json') | ConvertFrom-Json
$glParams = $gateVerbs.verbs.'Get-Logs'.params
Yes 'the gate takes -Days and -Match for Get-Logs, so a cloud thread can say them' (
    $glParams.Days -eq '^[0-9]{1,3}$' -and ('Loading character,chargen' -match $glParams.Match) -and -not ("it's" -match $glParams.Match))

Yes 'and -Deployment, which takes an id or a <tag>-<stamp> and no path (#9705)' (
    ('8767913085' -match $glParams.Deployment) -and ('build-1.3.270-20261222-101500' -match $glParams.Deployment) -and
    -not ('..\server' -match $glParams.Deployment) -and -not ('a/b' -match $glParams.Deployment) -and -not ('' -match $glParams.Deployment))
$contentCs = [IO.File]::ReadAllText((Join-Path $repo 'tools\DeployAgent\ContentBuild.cs'))
$agentCs = [IO.File]::ReadAllText((Join-Path $repo 'tools\DeployAgent\Agent.cs'))
$configCs = [IO.File]::ReadAllText((Join-Path $repo 'tools\DeployAgent\AgentConfig.cs'))
Yes 'a failed content build''s status names this read as it is typed' ($contentCs.Contains('(Get-Logs -Deployment {id})'))
Yes 'and the log is read where the agent keeps it' (
    $configCs.Contains('Home { get; set; } = @"C:\Thornswood-Agent"') -and $agentCs.Contains('Records.KeepLog(Path.Combine(cfg.Home, "logs")') -and
    $text.Contains('"C:\Thornswood-Agent\logs\deploy-$Deployment.log"'))

foreach ($name in @('server.log', 'thornswood.log', 'voice.log', 'site.log', 'bot.log')) {
    $pat = "Name = '$name'[^`r`n]*Rolls = \`$true"
    Yes ("$name rolls") ($text -match $pat)
}

$doorLine = [regex]::Match($text, "Name = 'door\.log'[^`r`n]*")
Yes 'door.log is listed' $doorLine.Success
Yes 'door.log does not roll' ($doorLine.Success -and $doorLine.Value -notmatch 'Rolls')

# ---- the runbook says what the script fetches (#1625) ----------------------
# MOVING-THE-SERVER.md's bullet on Get-Logs is in the private ops repo since
# #3693, and its tests\test-ops-runbooks.ps1 holds it to the list above.

# ---- no parameter is given a new value (#1605) ------------------------------
# Names ignore case, so $lines is $Lines. A parameter is only ever filled in
# when it was not given, inside if (-not $Name) { }, and nothing else in the
# script may assign to one or loop over one, under any spelling.
$params = @($ast.ParamBlock.Parameters | ForEach-Object { $_.Name.VariablePath.UserPath })
Yes ('the parameters are read ({0})' -f ($params -join ', ')) ($params -contains 'Lines' -and $params -contains 'Out')
$reused = @()
$assigned = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] }, $true)
foreach ($a in $assigned) {
    $left = $a.Left
    if ($left -is [System.Management.Automation.Language.ConvertExpressionAst]) { $left = $left.Child }
    if (-not ($left -is [System.Management.Automation.Language.VariableExpressionAst])) { continue }
    $param = @($params | Where-Object { $_ -ieq $left.VariablePath.UserPath })
    if (-not $param.Count) { continue }
    $filling = $false
    for ($up = $a.Parent; $up; $up = $up.Parent) {
        if (-not ($up -is [System.Management.Automation.Language.IfStatementAst])) { continue }
        foreach ($clause in $up.Clauses) {
            $inBody = ($clause.Item2.Extent.StartOffset -le $a.Extent.StartOffset -and $a.Extent.EndOffset -le $clause.Item2.Extent.EndOffset)
            if ($inBody -and $clause.Item1.Extent.Text -match ('^-not\s+\$' + [regex]::Escape($param[0]) + '$')) { $filling = $true }
        }
    }
    if (-not $filling) { $reused += ('line {0}: {1}' -f $a.Extent.StartLineNumber, $a.Extent.Text) }
}
$loops = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.ForEachStatementAst] }, $true)
foreach ($l in $loops) {
    if ($params | Where-Object { $_ -ieq $l.Variable.VariablePath.UserPath }) {
        $reused += ('line {0}: foreach ({1} in ...)' -f $l.Extent.StartLineNumber, $l.Variable.Extent.Text)
    }
}
foreach ($r in $reused) { Write-Host "      $r" }
Yes 'no parameter is given a new value under any spelling, only filled in when it was not given' ($reused.Count -eq 0)

# ---- the pull, against a stand-in box (#1605) --------------------------------
$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-get-logs-' + [Guid]::NewGuid().ToString('n'))
$pulled = Join-Path $work 'pulled'
$global:standInBox = Join-Path $work 'box'
New-Item -ItemType Directory -Path $pulled -Force | Out-Null
# The script names the box's folders as C:\...; off Windows there is no C:
# drive for Join-Path to accept, so one is lent for the run. Nothing is
# written under it: the stand-in ssh moves every C: path into the stand-in box.
$lentC = $false
if (-not (Get-PSDrive -Name C -ErrorAction SilentlyContinue)) {
    New-PSDrive -Name C -PSProvider FileSystem -Root $work -Scope Global | Out-Null
    $lentC = $true
}

# What the box has. site.log is not there at all. server.log.2 rolls away
# between the question and the read. voice.log.1 is empty. Beside them sit
# files that are not logs of these names and must not be read.
function Put([string]$rel, [int]$count) {
    $p = Join-Path $global:standInBox $rel
    New-Item -ItemType Directory -Path (Split-Path -Parent $p) -Force | Out-Null
    $body = @(for ($i = 1; $i -le $count; $i++) { "$rel line $i" })
    Set-Content -LiteralPath $p -Value $body -Encoding UTF8
}
Put 'Thornswood-Server-Dev\server.log' 7
Put 'Thornswood-Server-Dev\server.log.1' 7
Put 'Thornswood-Server-Dev\server.log.2' 7
# Last written ten days ago, outside the default two day window (#7060).
Put 'Thornswood-Server-Dev\server.log.3' 7
(Get-Item -LiteralPath (Join-Path $global:standInBox 'Thornswood-Server-Dev\server.log.3')).LastWriteTimeUtc = (Get-Date).ToUniversalTime().AddDays(-10)
Put 'Thornswood-Server-Dev\server.log.bak' 7
Put 'Thornswood-Server-Dev\server.log.1.old' 7
Put 'Thornswood-Server-Dev\thornswood.log' 7
Put 'Thornswood-Server-Dev\private\door.log' 7
Put 'Thornswood-Server-Dev\private\door.log.1' 7
Put 'Thornswood-Voice-Dev\voice.log' 7
Put 'Thornswood-Voice-Dev\voice.log.1' 0
Put 'Thornswood-Bot\data\bot.log' 7
# The deploy agent's logs in dev's data folder (#6149), and a file beside
# them that is not one.
Put 'Thornswood-Server-Dev\data\deploy-7808834094.log' 7
Put 'Thornswood-Server-Dev\data\deploy-7808834094.after.json' 2
# What the server said during that Deployment, kept out of the served folder
# (#5268), and a file beside it that is not one.
Put 'Thornswood-Server-Dev\private\deploy-7808834094.server.log' 5
Put 'Thornswood-Server-Dev\private\deleted-characters.json' 1
# The agent's own folder: its log, and the logs of two content builds (#9705).
Put 'Thornswood-Agent\logs\agent.log' 7
Put 'Thornswood-Agent\logs\deploy-8767913085.log' 9
Put 'Thornswood-Agent\logs\deploy-8767913086.log' 9
New-Item -ItemType Directory -Path (Join-Path $global:standInBox 'Thornswood-Docs') -Force | Out-Null

# Here, from an earlier pull: an older voice.log.1, which the empty one on
# the box must replace.
Set-Content -LiteralPath (Join-Path $pulled 'voice.log.1') -Value 'an older voice.log.1' -Encoding UTF8
# And earlier copies this pull will not write (#4477): site.log, which the
# box does not have now; server.log.2, whose read fails; server.log.3,
# outside the window; and the log of a Deployment the box has since
# dropped. Beside them, files that are not these logs, which must stay.
foreach ($n in 'site.log', 'server.log.2', 'server.log.3', 'deploy-1111111111.log', 'deploy-1111111111.server.log') {
    Set-Content -LiteralPath (Join-Path $pulled $n) -Value ('an earlier ' + $n) -Encoding UTF8
}
Set-Content -LiteralPath (Join-Path $pulled 'load.csv') -Value 'time,cores' -Encoding UTF8
Set-Content -LiteralPath (Join-Path $pulled 'server.log.bak') -Value 'kept by hand' -Encoding UTF8
New-Item -ItemType Directory -Path (Join-Path $pulled 'dev') -Force | Out-Null
Set-Content -LiteralPath (Join-Path $pulled 'dev\site.log') -Value 'a dev pull' -Encoding UTF8

# The stand-in ssh. It takes the question the script would send the box,
# moves its C: paths into the stand-in box, and runs it in a PowerShell of
# its own, as pwsh -EncodedCommand on the box would: what that prints
# on stdout is the answer, what it prints on stderr stays stderr, and its
# exit code is ssh's. Every connection also says the post-quantum warning on
# stderr, as the box's OpenSSH did from 28 September (#941).
$global:standInPs = (Get-Process -Id $PID).Path
$global:standInAsks = New-Object System.Collections.Generic.List[string]
$global:standInListed = @()
function global:ssh {
    $b64 = [regex]::Match([string]$args[-1], '-EncodedCommand (\S+)').Groups[1].Value
    $remote = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($b64))
    $global:standInAsks.Add($remote)
    # The voice service's /health on the box (#3806): no service runs here,
    # so the box answers the way the dev service does to a caller on it.
    if ($remote.Contains('/health')) {
        Write-Error '** WARNING: connection is not using a post-quantum key exchange algorithm.'
        '{"ok":true,"build":"stand-in-build","bind":"127.0.0.1","auth":"on","peers":0,"voiceForward":{"on":true,"burst":60,"refillMs":20,"in":501,"out":502,"silenced":3,"tooFast":4,"bad":5,"backed":6,"nobody":7}}'
        $global:LASTEXITCODE = 0
        return
    }
    $moved = $remote.Replace("'C:", "'" + $global:standInBox)
    $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($moved))
    $came = @(& $global:standInPs -NoProfile -NonInteractive -EncodedCommand $enc 2>&1)
    $code = $LASTEXITCODE
    Write-Error '** WARNING: connection is not using a post-quantum key exchange algorithm.'
    $answer = @()
    foreach ($c in $came) {
        if ($c -is [System.Management.Automation.ErrorRecord]) { Write-Error -ErrorRecord $c; continue }
        $s = [string]$c
        if ($s.StartsWith($global:standInBox)) { $s = 'C:' + $s.Substring($global:standInBox.Length).Replace('/', '\') }
        $answer += $s
    }
    if ($remote.Contains('Get-ChildItem')) {
        $global:standInListed = $answer
        # The roll: server.log.2 leaves between the question and the read.
        Remove-Item -LiteralPath (Join-Path $global:standInBox 'Thornswood-Server-Dev\server.log.2') -Force -ErrorAction SilentlyContinue
    }
    $answer
    $global:LASTEXITCODE = $code
}
# What https://thornswood.net/voice-dev/health says to anybody since #3806.
$global:standInSiteAsks = New-Object System.Collections.Generic.List[string]
function global:Invoke-RestMethod { param([string]$Uri, [int]$TimeoutSec) $global:standInSiteAsks.Add($Uri); [pscustomobject]@{ ok = $true } }
try {
    # Run as a person runs it, where an error is printed and the pull goes on,
    # so every error it says is counted rather than the first one stopping this.
    $said = @(& {
        $ErrorActionPreference = 'Continue'
        try { & $getLogs -Vps 203.0.113.9 -User tester -Out $pulled -Lines 3 -Dev -NoPause *>&1 }
        catch { $_ }
    })
    $errors = @($said | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] })
    foreach ($e in $errors) { Write-Host ('  said: ' + $e) }
    Yes 'the pull says no error' ($errors.Count -eq 0)
    $words = ($said | ForEach-Object { "$_" }) -join "`n"
    function Pulled([string]$name) { Join-Path $pulled $name }

    $listings = @($global:standInAsks | Where-Object { $_.Contains('Get-ChildItem') })
    $healthAsks = @($global:standInAsks | Where-Object { $_.Contains('/health') })
    $reads = @($global:standInAsks | Where-Object { $_ -match "Get-Content -LiteralPath '([^']+)'" } | ForEach-Object { [regex]::Match($_, "Get-Content -LiteralPath '([^']+)'").Groups[1].Value })
    Yes 'it asks the box once which files it has' ($listings.Count -eq 1)
    Yes ('the box names 10 files, and the pull reads those 10, asks voice once and nothing else ({0} asks)' -f $global:standInAsks.Count) (
        $global:standInListed.Count -eq 10 -and $reads.Count -eq 10 -and $healthAsks.Count -eq 1 -and $global:standInAsks.Count -eq 12)

    # ---- voice's /health, on the box (#3806) ----
    # Only a caller on the box is told the build, so the detail is read there,
    # on the dev port for -Dev, and the site is asked only whether it carries
    # voice, which it answers with ok and nothing more.
    Yes 'voice is asked on the box, at 127.0.0.1 on the dev port' ($healthAsks.Count -eq 1 -and $healthAsks[0].Contains("'http://127.0.0.1:7789/health'"))
    Yes 'health.json holds what the box said' ((Test-Path -LiteralPath (Pulled 'health.json')) -and
        ((Get-Content -LiteralPath (Pulled 'health.json') -Raw) | ConvertFrom-Json).build -eq 'stand-in-build')
    Yes 'and the pull says its build and where it was asked' ($words -match '(?m)^\s*health\.json\s+build stand-in-build, asked on the box at 127\.0\.0\.1:7789')
    Yes 'and whether voice forwarding is on, with each count, which a gate run hands back only as printed' (
        $words -match '(?m)^\s*voice forwarding on: in 501, out 502, nobody 7, silenced 3, tooFast 4, bad 5, backed 6\s*$')
    Yes 'the site is asked only whether it carries dev voice' ($global:standInSiteAsks.Count -eq 1 -and $global:standInSiteAsks[0] -eq 'https://thornswood.net/voice-dev/health')
    Yes 'and the pull says it does' ($words -match 'the site carries it: https://thornswood\.net/voice-dev/health says ok')
    Yes 'the raw port is not asked from here any more' ($text -notmatch 'straight at')
    $unasked = @($reads | Where-Object { $global:standInListed -notcontains $_ })
    Yes 'every file it reads is one the box named' ($unasked.Count -eq 0)

    Yes 'it counts the lines ssh answered: server.log, 3 lines' ($words -match '(?m)^\s*server\.log\s+3 lines')
    Yes 'server.log comes down with the 3 lines asked for' ((Test-Path -LiteralPath (Pulled 'server.log')) -and @(Get-Content -LiteralPath (Pulled 'server.log')).Count -eq 3)
    Yes 'and holds the log and nothing ssh said on stderr' ((Test-Path -LiteralPath (Pulled 'server.log')) -and -not (Select-String -LiteralPath (Pulled 'server.log') -Pattern 'post-quantum' -Quiet))
    Yes 'a rolled generation the box has comes down: server.log.1' (Test-Path -LiteralPath (Pulled 'server.log.1'))
    Yes 'one that rolled away between the question and the read is said as not read' ($words -match '(?m)^\s*server\.log\.2\s+could not be read\. ssh exit 1: .*server\.log\.2')
    Yes 'and nothing is written for it' (-not (Test-Path -LiteralPath (Pulled 'server.log.2')))
    # The server.log.bak here is the one kept by hand (#4477, below), never
    # the box's, which is 7 lines.
    Yes 'files beside a log that are not its generations are not read: server.log.bak, server.log.1.old' (
        (Get-Content -LiteralPath (Pulled 'server.log.bak') -Raw).Trim() -eq 'kept by hand' -and
        -not (Test-Path -LiteralPath (Pulled 'server.log.1.old')) -and
        -not ($reads | Where-Object { $_ -match '\.bak$|\.old$' }))
    Yes 'door.log comes down, and door.log.1 does not, because door.log does not roll' (
        (Test-Path -LiteralPath (Pulled 'door.log')) -and -not (Test-Path -LiteralPath (Pulled 'door.log.1')))
    Yes 'thornswood.log, with no rolled copies on the box, comes down alone' (
        (Test-Path -LiteralPath (Pulled 'thornswood.log')) -and -not ($words -match 'thornswood\.log\.\d'))
    Yes 'voice.log.1, empty on the box, comes down empty in place of the older copy here' (
        (Test-Path -LiteralPath (Pulled 'voice.log.1')) -and (Get-Item -LiteralPath (Pulled 'voice.log.1')).Length -eq 0 -and
        $words -match '(?m)^\s*voice\.log\.1\s+0 lines')
    Yes 'site.log, not on the box, is said as not on the VPS' ($words -match '(?m)^\s*site\.log\s+not on the VPS at ')
    Yes 'and nothing is written for it' (-not (Test-Path -LiteralPath (Pulled 'site.log')))
    Yes 'bot.log comes down' (Test-Path -LiteralPath (Pulled 'bot.log'))
    Yes 'nothing is called MISSING any more' (-not ($words -match 'MISSING'))
    Yes 'the deploy agent''s log of a Deployment comes down by its own name (#6149)' (
        (Test-Path -LiteralPath (Pulled 'deploy-7808834094.log')) -and $words -match '(?m)^\s*deploy-7808834094\.log\s+3 lines')
    Yes 'and the file beside it that is not a log does not' (-not (Test-Path -LiteralPath (Pulled 'deploy-7808834094.after.json')))
    Yes 'what the server said during it comes down from the private folder by its own name (#5268)' (
        (Test-Path -LiteralPath (Pulled 'deploy-7808834094.server.log')) -and $words -match '(?m)^\s*deploy-7808834094\.server\.log\s+3 lines')
    Yes 'and the private folder''s other files do not' (-not (Test-Path -LiteralPath (Pulled 'deleted-characters.json')))
    Yes 'a generation last written before the window is not named or read: server.log.3, ten days old (#7060)' (
        -not (Test-Path -LiteralPath (Pulled 'server.log.3')) -and -not ($global:standInListed | Where-Object { $_ -match 'server\.log\.3$' }))

    # ---- nothing from an earlier pull is left beside this one (#4477) ----
    foreach ($n in 'site.log', 'server.log.2', 'server.log.3', 'deploy-1111111111.log', 'deploy-1111111111.server.log') {
        Yes ("an earlier pull's $n, not written by this one, is taken out of the folder") (-not (Test-Path -LiteralPath (Pulled $n)))
        Yes ('and the pull says so') ($words -match ('(?m)^\s*' + [regex]::Escape($n) + "\s+taken out of .*an earlier pull's copy, not read this time"))
    }
    $left = @(Get-ChildItem -LiteralPath $pulled -File | ForEach-Object { $_.Name } | Sort-Object)
    $fresh = @('bot.log', 'deploy-7808834094.log', 'deploy-7808834094.server.log', 'door.log', 'health.json', 'server.log', 'server.log.1', 'thornswood.log', 'voice.log', 'voice.log.1')
    $other = @('load.csv', 'server.log.bak')
    Yes ('every log left is one this pull wrote, beside the files that are not these logs (' + ($left -join ', ') + ')') (
        (($left -join ',') -eq ((@($fresh + $other) | Sort-Object) -join ',')))
    Yes 'the files that are not these logs are left as they were' (
        (Get-Content -LiteralPath (Pulled 'load.csv') -Raw).Trim() -eq 'time,cores' -and (Get-Content -LiteralPath (Pulled 'server.log.bak') -Raw).Trim() -eq 'kept by hand')
    Yes 'and a dev pull''s folder inside it is not touched' ((Get-Content -LiteralPath (Join-Path $pulled 'dev\site.log') -Raw).Trim() -eq 'a dev pull')

    # ---- a window of 0 days, and only the lines asked for (#7060) ----
    $picked = Join-Path $work 'picked'
    New-Item -ItemType Directory -Path $picked -Force | Out-Null
    $global:standInAsks.Clear()
    $said2 = @(& {
        $ErrorActionPreference = 'Continue'
        try { & $getLogs -Vps 203.0.113.9 -User tester -Out $picked -Lines 3 -Days 0 -Match 'line 2, line 5' -Dev -NoPause *>&1 }
        catch { $_ }
    })
    $errors2 = @($said2 | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] })
    foreach ($e in $errors2) { Write-Host ('  said: ' + $e) }
    Yes 'the matching pull says no error' ($errors2.Count -eq 0)
    Yes '-Days 0 names and reads every generation, server.log.3 too' (Test-Path -LiteralPath (Join-Path $picked 'server.log.3'))
    $kept = @(Get-Content -LiteralPath (Join-Path $picked 'server.log.3'))
    Yes ('-Match keeps only the lines holding one of its words, on the box: {0}' -f ($kept -join ' / ')) (
        $kept.Count -eq 2 -and $kept[0] -eq 'Thornswood-Server-Dev\server.log.3 line 2' -and $kept[1] -eq 'Thornswood-Server-Dev\server.log.3 line 5')
    Yes 'and the box is asked with Select-String, as plain text, never Get-Content' (
        @($global:standInAsks | Where-Object { $_.Contains('Select-String') -and $_.Contains('-SimpleMatch') }).Count -ge 1 -and
        -not @($global:standInAsks | Where-Object { $_ -match 'Get-Content -LiteralPath' }).Count)

    # #9648. -Match is a list, quoted or not; -Phrase is one phrase.
    . (Join-Path $repo 'scripts/vps/gate/GateRules.ps1')
    $onePhrase = Test-ThornswoodGateRequest -Line 'Get-Logs -Dev -Lines 3 -Phrase "ready, on:"' -Verbs $gateVerbs
    Yes 'the gate hands a phrase over whole' ($onePhrase.Ok -and ($onePhrase.Args -join '|') -eq '-NoPause|-Dev|-Lines|3|-Phrase|ready, on:')
    $list = Test-ThornswoodGateRequest -Line 'Get-Logs -Dev -Lines 3 -Match "ready alone,on: alone"' -Verbs $gateVerbs
    Yes 'and a quoted list as the list it is' ($list.Ok -and ($list.Args -join '|') -eq '-NoPause|-Dev|-Lines|3|-Match|ready alone,on: alone')
    $either = Test-ThornswoodGateRequest -Line 'Get-Logs -Match ready,on:' -Verbs $gateVerbs
    Yes 'the word list still works unquoted' ($either.Ok -and ($either.Args -join '|') -eq '-NoPause|-Match|ready,on:')
    $ships = Test-ThornswoodGateRequest -Line 'Get-Logs -Phrase "[ships] ready, on:"' -Verbs $gateVerbs
    Yes 'the example with a literal tag is accepted' ($ships.Ok -and $ships.Args[-1] -eq '[ships] ready, on:')
    Yes 'a phrase still refuses command characters' (-not (Test-ThornswoodGateRequest -Line 'Get-Logs -Phrase "ready, on:;dir"' -Verbs $gateVerbs).Ok)
    $phraseFolder = Join-Path $work 'phrase'
    $file = Join-Path $global:standInBox 'Thornswood-Server-Dev/server.log'
    $long = Join-Path $global:standInBox 'Thornswood-Server-Dev/server.log.1'
    $oldLong = [IO.File]::ReadAllBytes($long)
    $before = [IO.File]::ReadAllBytes($file)
    try {
        Set-Content -LiteralPath $file -Value @('ready alone','on: alone','ready, on: earlier','[ships] ready, on: 1','ready, on: 2','ready, on: 3') -Encoding UTF8
        Set-Content -LiteralPath $long -Value ('ready, on: ' + ('x' * 9000)) -Encoding UTF8
        $gateFlags = @{ Phrase = $onePhrase.Args[-1]; Lines = 3; Dev = $true; NoPause = $true }
        $receipt = @(& $getLogs -Vps 203.0.113.9 -User tester -Out $phraseFolder @gateFlags *>&1) -join "`n"
        $kept = @(Get-Content -LiteralPath (Join-Path $phraseFolder 'server.log'))
        Yes 'a phrase matches together and keeps the last three' (($kept -join '|') -eq '[ships] ready, on: 1|ready, on: 2|ready, on: 3')
        Yes 'the sealed receipt shows the matched lines, with no other lines' ($receipt.Contains('server.log: [ships] ready, on: 1') -and $receipt.Contains('server.log: ready, on: 3') -and -not ($receipt -match 'alone|on: earlier'))
        $full = Get-Content -LiteralPath (Join-Path $phraseFolder 'server.log.1') -Raw
        Yes 'a line too long for the preview stays in the file and is counted once' (
            $full.Contains('x' * 9000) -and -not $receipt.Contains('x' * 100) -and
            $receipt.Contains('1 matching line(s) omitted'))
        $receipt = @(& $getLogs -Vps 203.0.113.9 -User tester -Out $phraseFolder -Match $list.Args[-1] -Lines 3 -Dev -NoPause *>&1) -join "`n"
        $kept = @(Get-Content -LiteralPath (Join-Path $phraseFolder 'server.log'))
        Yes ('a quoted list brings the lines holding either of its phrases ({0})' -f ($kept -join '|')) (($kept -join '|') -eq 'ready alone|on: alone')
        Yes 'and does not say that nothing matched' (-not $receipt.Contains('No line in these logs holds'))
        $receipt = @(& $getLogs -Vps 203.0.113.9 -User tester -Out $phraseFolder -Phrase 'nobody wrote this, ever' -Lines 3 -Dev -NoPause *>&1) -join "`n"
        Yes 'when no line matches, the pull says what it looked for' ($receipt.Contains('No line in these logs holds "nobody wrote this, ever".'))
        $both = try { & $getLogs -Vps 203.0.113.9 -User tester -Out $phraseFolder -Match 'a' -Phrase 'b' -Dev -NoPause *>&1 | Out-Null; '' } catch { [string]$_ }
        Yes 'a list and a phrase together are refused' ($both -match 'give one of them')
    } finally {
        [IO.File]::WriteAllBytes($file, $before)
        [IO.File]::WriteAllBytes($long, $oldLong)
    }

    # ---- one Deployment alone (#9705) ----
    $one = Join-Path $work 'one'
    New-Item -ItemType Directory -Path $one -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $one 'server.log') -Value 'an earlier server.log' -Encoding UTF8
    Set-Content -LiteralPath (Join-Path $one 'deploy-8767913085.server.log') -Value 'an earlier copy' -Encoding UTF8
    function Pull-One([hashtable]$With) {
        $global:standInAsks.Clear()
        $global:LASTEXITCODE = 0
        $said = @(& { $ErrorActionPreference = 'Continue'; try { & $getLogs -Vps 203.0.113.9 -User tester -Out $one -NoPause @With *>&1 } catch { $_ } })
        [pscustomobject]@{ Code = $LASTEXITCODE; Words = ($said | ForEach-Object { "$_" }) -join "`n"
            Errors = @($said | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] }).Count; Asks = $global:standInAsks.Count }
    }
    function Lines-Of([string]$name) { $p = Join-Path $one $name; if (Test-Path -LiteralPath $p) { @(Get-Content -LiteralPath $p).Count } else { -1 } }
    $c = Pull-One @{ Deployment = '8767913085' }
    Yes ('a content build''s log comes whole, all 9 lines, with no error and exit 0 ({0} lines, exit {1})' -f (Lines-Of 'deploy-8767913085.log'), $c.Code) (
        (Lines-Of 'deploy-8767913085.log') -eq 9 -and $c.Code -eq 0 -and $c.Errors -eq 0)
    Yes 'and nothing else is asked for or brought: one question, one read, no health' (
        $c.Asks -eq 2 -and -not (Test-Path -LiteralPath (Join-Path $one 'health.json')) -and (Lines-Of 'deploy-8767913086.log') -eq -1 -and (Lines-Of 'agent.log') -eq -1)
    Yes 'an earlier copy of that Deployment''s goes, and other logs in the folder stay' (
        (Lines-Of 'deploy-8767913085.server.log') -eq -1 -and (Get-Content -LiteralPath (Join-Path $one 'server.log') -Raw).Trim() -eq 'an earlier server.log')
    $c = Pull-One @{ Deployment = '8767913085'; Lines = 2 }
    Yes '-Lines given takes the tail of it' ((Lines-Of 'deploy-8767913085.log') -eq 2)
    $c = Pull-One @{ Deployment = '7808834094' }
    Yes 'a dev Deployment''s two logs come by its id, without -Dev' (
        (Lines-Of 'deploy-7808834094.log') -eq 7 -and (Lines-Of 'deploy-7808834094.server.log') -eq 5 -and $c.Code -eq 0)
    $c = Pull-One @{ Deployment = '999' }
    Yes 'one the box holds no log of is said, with exit 1' ($c.Code -eq 1 -and $c.Words -match 'the box holds no log of Deployment 999')
} finally {
    Remove-Item -Path function:global:ssh -ErrorAction SilentlyContinue
    Remove-Item -Path function:global:Invoke-RestMethod -ErrorAction SilentlyContinue
    if ($lentC) { Remove-PSDrive -Name C -Scope Global -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
