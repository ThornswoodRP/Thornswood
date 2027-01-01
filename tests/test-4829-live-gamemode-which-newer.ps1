<#
  test-4829-live-gamemode-which-newer.ps1

      pwsh -NoProfile -File .\tests\test-4829-live-gamemode-which-newer.ps1

  #4829. Check-LiveGamemode.ps1 compared two hashes and, on any difference,
  said the server ran an older gamemode than this repo and to run
  Deploy-Gamemode.ps1 and Deploy-Server.ps1. Run from a checkout behind main,
  or from a branch, that advice put an older gamemode over a newer live one.

  Check-LiveGamemode.ps1 runs whole here, from a scratch git repo that holds a
  copy of the scripts and three commits of game\gamemode.js: A, then B on
  main, and C on a branch from A. A stand-in ssh runs the far side's script
  with this PowerShell, C:\Thornswood-Server taken to a temp folder that holds
  a gamemode.js, its tables and the build record a deploy leaves beside it.

    A  the server runs A and the checkout is B: it says this checkout is
       newer and gives the two deploy steps;
    B  the server runs B and the checkout is A: it says the server is newer
       and not to deploy from here, and gives no deploy step;
    C  the server runs B and the checkout is C, on another branch: it cannot
       tell, says why, and gives no deploy step;
    D  no build record, a record that will not parse, a record that does not
       describe the file the server runs, a record whose gamemode had edits,
       and a commit this checkout does not have: each says it cannot tell and
       why, and gives no deploy;
    E  the same file and tables still say MATCH and exit 0, and every
       difference above exits 2; the tables' tree is worked out on the far
       side from a real table, so a helper it calls and was not sent shows
       (#9668);
    F  the far side's line stays short of cmd.exe's 8191 characters.

  A PowerShell function stands in for ssh on Windows and Linux. Both
  commands run against temporary folders without contacting a server.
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
function Put([string]$file, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file) | Out-Null
    [IO.File]::WriteAllText($file, $text, $utf8)
}

$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Check-LiveGamemode.ps1'))
$help = $src.Split('#>')[0]
Yes 'the help says it reads the build record to tell which is newer' ($help -match 'thornswood-build\.json' -and $help -match 'which side is newer')

& {
    $T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4829-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
    try {
        # ---- the scratch checkout -------------------------------------------
        $co = Join-Path $T 'checkout'
        New-Item -ItemType Directory -Force -Path (Join-Path $co 'scripts') | Out-Null
        foreach ($d in 'vps', 'deploy', 'release') { Copy-Item -LiteralPath (Join-Path $repo ('scripts\' + $d)) -Destination (Join-Path $co ('scripts\' + $d)) -Recurse }
        # Named the way the gamemode's tables are (NAME.json in capitals), so the
        # far side hashes it: a lower-case name is no table, and with none the
        # tree never called Get-ThornswoodGamemodeBlob, which hid #9668.
        Put (Join-Path $co 'game/gamemode-tables/ONE_TABLE.json') "{`"a`":1}`n"
        function G([string[]]$words) {
            $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            try { $o = @(& git -C $co -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false @words 2>&1) } finally { $ErrorActionPreference = $eap }
            if ($LASTEXITCODE -ne 0) { throw ("git " + ($words -join ' ') + ": " + ($o -join ' ')) }
            return (($o | ForEach-Object { [string]$_ }) -join "`n").Trim()
        }
        $gm = Join-Path $co 'game/gamemode/part.ts'
        Put (Join-Path $co 'game/gamemode/order.json') '{"parts":["part.ts"]}'
        $dev = Join-Path $co 'scripts/dev'
        New-Item -ItemType Directory -Force -Path $dev | Out-Null
        foreach ($f in 'gamemode-source.js', 'Build-Gamemode.js') {
            Copy-Item -LiteralPath (Join-Path $repo "scripts/dev/$f") -Destination $dev
        }
        Put (Join-Path $co '.gitattributes') '*.ts text eol=lf'
        Put (Join-Path $co 'game/gamemode.js') "// stale shadow`n"
        $text = @{ A = "// gamemode A`n"; B = "// gamemode B`n"; C = "// gamemode C`n" }
        G @('init', '-q', '-b', 'main') | Out-Null
        Put $gm $text.A; G @('add', '-A') | Out-Null; G @('commit', '-q', '-m', 'A') | Out-Null
        $cA = G @('rev-parse', '--short', 'HEAD')
        Put $gm $text.B; G @('commit', '-q', '-am', 'B') | Out-Null
        $cB = G @('rev-parse', '--short', 'HEAD')
        G @('checkout', '-q', '-b', 'side', $cA) | Out-Null
        Put $gm $text.C; G @('commit', '-q', '-am', 'C') | Out-Null
        $cC = G @('rev-parse', '--short', 'HEAD')
        function At([string]$c) { G @('checkout', '-q', $c) | Out-Null }
        function Sha([string]$t) {
            $b = $utf8.GetBytes($t)
            return ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b))).Replace('-', '').ToLowerInvariant()
        }

        # ---- the server's folder --------------------------------------------
        $srv = Join-Path $T 'server'
        Copy-Item -LiteralPath (Join-Path $co 'game/gamemode-tables') -Destination (Join-Path $srv 'gamemode-tables') -Recurse
        $record = Join-Path $srv 'thornswood-build.json'
        function Server([string]$which, $commit, [string]$sha = '', $exact = $true) {
            Put (Join-Path $srv 'gamemode.js') $text[$which]
            Remove-Item -LiteralPath $record -Force -ErrorAction SilentlyContinue
            if ($null -ne $commit) {
                if (-not $sha) { $sha = Sha $text[$which] }
                Put $record (@{ channel = 'main'; commit = $commit; gamemodeMatchesCommit = $exact; gamemodeSha256 = $sha } | ConvertTo-Json)
            }
        }

        # ---- the stand-in ssh ------------------------------------------------
        $longest = Join-Path $T 'longest.txt'
        $script = Join-Path $co 'scripts/vps/Check-LiveGamemode.ps1'
        $runner = Join-Path $T 'run.ps1'
        Put $runner @'
param($Check, $Lengths, $Remote)
function ssh {
    $cmd = [string]$args[-1]
    [IO.File]::AppendAllText($Lengths, [string]$cmd.Length + [Environment]::NewLine)
    if ($args[-2] -ne 'nobody@box.invalid' -or
        $cmd -notmatch '^pwsh -NoProfile -EncodedCommand (\S+) -OutputFormat Text$') {
        throw 'unexpected ssh target or command'
    }
    & ([Environment]::ProcessPath) -NoProfile -EncodedCommand $Matches[1] -OutputFormat Text
}
& $Check -Vps 'box.invalid' -User 'nobody' -Remote $Remote -NoPause
exit $LASTEXITCODE
'@
        function Run {
            $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            try { $o = @(& (Get-BoxPowerShell) -NoProfile -File $runner $script $longest (Join-Path $srv 'gamemode.js') 2>&1 | ForEach-Object { [string]$_ }) }
            finally { $ErrorActionPreference = $eap }
            return [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($o -join "`n") }
        }
        function Deploys([string]$t) { $t -match 'Deploy-Gamemode\.ps1' -or $t -match 'Deploy-Server\.ps1' }
        function Show($r) { Write-Host ('      it said: ' + ($r.Text -replace "`n", ' | ')) }

        # ---- A ---------------------------------------------------------------
        At $cB; Server 'A' $cA
        $r = Run
        $ok = $r.Code -eq 2 -and $r.Text -match 'This checkout is newer' -and $r.Text -match "deployed from commit $cA" -and (Deploys $r.Text)
        Yes 'A  server on A, checkout on B: this checkout is newer, with the deploy steps' $ok
        if (-not $ok) { Show $r }

        # ---- B ---------------------------------------------------------------
        At $cA; Server 'B' $cB
        $r = Run
        $ok = $r.Code -eq 2 -and $r.Text -match 'The server is newer than this checkout' -and $r.Text -match 'Do not deploy from here' -and -not (Deploys $r.Text)
        Yes 'B  server on B, checkout on A: the server is newer, and no deploy step' $ok
        if (-not $ok) { Show $r }
        Yes 'B  and it no longer calls every difference an older server' ($r.Text -notmatch 'running an older gamemode')

        # ---- C ---------------------------------------------------------------
        At $cC; Server 'B' $cB
        $r = Run
        $ok = $r.Code -eq 2 -and $r.Text -match 'cannot be told' -and $r.Text -match 'neither comes before the other' -and -not (Deploys $r.Text)
        Yes 'C  server on B, checkout on a branch from A: cannot tell, says why, no deploy step' $ok
        if (-not $ok) { Show $r }

        # ---- D ---------------------------------------------------------------
        At $cB
        $cases = @(
            @('no build record', { Server 'A' $null }, 'has no build record'),
            @('a record for another file', { Server 'A' $cA (Sha 'something else') }, 'does not describe the gamemode\.js it runs'),
            @('a record whose gamemode had edits', { Server 'A' $cA '' $false }, 'had edits that are not in commit'),
            @('a commit this checkout does not have', { Server 'A' 'abcdef1' }, 'does not have commit abcdef1'),
            @('a record that will not parse', { Server 'A' $cA; Put $record '{ not json' }, 'is there but will not parse')
        )
        foreach ($c in $cases) {
            & $c[1]
            $r = Run
            $ok = $r.Code -eq 2 -and $r.Text -match 'cannot be told' -and $r.Text -match $c[2] -and -not (Deploys $r.Text)
            Yes ('D  ' + $c[0] + ': cannot tell, says why, no deploy step') $ok
            if (-not $ok) { Show $r }
        }

        # ---- E ---------------------------------------------------------------
        At $cB; Server 'B' $cB
        $r = Run
        Yes 'E  the same file and tables still say MATCH and exit 0' ($r.Code -eq 0 -and $r.Text -match 'MATCH\.')

        $serverLog = Join-Path $srv 'server.log'
        $prefix = '[2026-12-28T12:01:02.000Z] [2026-12-28 05:01:02.000] [console] [info] [thornswood] '
        $legacy = $prefix + 'gamemode.js is git blob ' + ('a' * 40) + ', 14 bytes'
        $idLine = $legacy + ', sha256 '
        $loaded = $prefix + "gamemode client scripts 123abc (1), first load`n"
        $unnamed = $prefix + "could not name this gamemode.js: read failed`n" + $loaded
        $success = $idLine + (Sha $text.B) + "`n" + $loaded
        Remove-Item -LiteralPath (Join-Path $co 'game/gamemode.js')
        Put $serverLog ($legacy + "`n" + $loaded)
        $r = Run
        Yes 'E  an older load without a hash still allows only a file comparison' (
            $r.Code -eq 0 -and $r.Text -match 'FILE MATCH' -and $r.Text -notmatch 'LOAD MATCH')
        Put $serverLog ($idLine + (Sha $text.A) + "`n" + $loaded + $unnamed + $success)
        $r = Run
        Yes 'E  latest completed load agrees with the build and its record without a joined file' ($r.Code -eq 0 -and $r.Text -match 'LOAD MATCH')
        if ($r.Code -ne 0) { Show $r }

        foreach ($trial in @(
            @('stale loaded bytes', ($idLine + (Sha $text.A) + "`n" + $loaded)),
            @('interrupted reload', ($idLine + (Sha $text.B) + "`n")),
            @('completed load with an identity error', $unnamed),
            @('completed load with a truncated SHA256', ($idLine + "abcd`n" + $loaded)),
            @('rejected script', ($prefix + "gamemode did not load`n"))
        )) {
            Put $serverLog ($success + $trial[1])
            $r = Run
            $ok = $r.Code -eq 2 -and $r.Text -match 'LOAD UNVERIFIED' -and -not (Deploys $r.Text)
            Yes ("E  " + $trial[0] + " cannot pass as the previous load") $ok
            if (-not $ok) { Show $r }
        }
        Put $serverLog $success
        Server 'B' $cB (Sha $text.A)
        $r = Run
        Yes 'E  identical files do not excuse a stale stamp' ($r.Code -eq 2 -and $r.Text -match 'record' -and -not (Deploys $r.Text))
        Server 'B' $cB
        Put $serverLog ($success + $prefix + "chat " + $idLine + (Sha $text.A) + "`n")
        $r = Run
        Yes 'E  a line inside a chat message cannot supply proof' ($r.Code -eq 0 -and $r.Text -match 'LOAD MATCH')

        Put ($serverLog + '.2026122800000000') ($idLine + (Sha $text.B) + "`n")
        Put $serverLog $loaded
        $r = Run
        Yes 'E  both halves of a load still count across a log roll' ($r.Code -eq 0 -and $r.Text -match 'LOAD MATCH')

        # ---- F ---------------------------------------------------------------
        $len = (Get-Content $longest | ForEach-Object { [int]$_ } | Measure-Object -Maximum).Maximum
        Yes ("F  the far side's line is $len characters, short of 8191") ($len -gt 0 -and $len -lt 8191)
    } finally {
        Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
