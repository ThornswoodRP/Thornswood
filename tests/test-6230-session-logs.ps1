<#
  test-6230-session-logs.ps1

      pwsh -NoProfile -File .\tests\test-6230-session-logs.ps1

  WHY THIS EXISTS. Issue #6230. The logs a launcher sends at game close are
  on the box, in the site's session log sets, and no verb of the gate read
  one whole, so a tester's freeze on 15 Nov 2026 and a tester's crash on
  29 Nov could only be read from One. scripts\vps\Read-SessionLogs.ps1 reads
  them there for a cloud thread through the gate.

  What it checks:
    1. the reader's names are the site's: the folder and rows file it reads
       by default are where the site keeps them, and the log names it writes
       out are the site's SLOG_NAMES;
    2. the reader, run against sets and rows made here: it picks the sets
       written in the window, newest first, and of those the one named by
       -Session, the ones whose row's name holds -Name in any case, or the
       ones that played -Profile; it prints the row and each log's size, says
       when a set holds no crash.log, writes row.json and every log whole
       into a folder of its own under -Out, counts a set that will not read
       and goes on, shows a set with no row, says so when nothing matches,
       and stops with 1 when the folder is not there.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$reader = Join-Path $repo 'scripts/vps/Read-SessionLogs.ps1'
$readerText = [IO.File]::ReadAllText($reader)

# ---- 1. the site's names ----------------------------------------------------------------
Write-Host 'the site''s names'
$sessionsJs = [IO.File]::ReadAllText((Join-Path $repo 'site/lib/sessions.js'))
Yes 'the site keeps the sets in data\session-logs and the rows in data\sessions.json' ($sessionsJs.Contains("const SLOGS = path.join(DATA, 'session-logs');") -and
    $sessionsJs.Contains("const SESSIONS = path.join(DATA, 'sessions.json');"))
Yes '  and the reader reads them there by default' ($readerText.Contains("[string]`$Folder = 'C:\Thornswood-Docs\data\session-logs'") -and
    $readerText.Contains("[string]`$Sessions = 'C:\Thornswood-Docs\data\sessions.json'"))
$m = [regex]::Match($sessionsJs, 'const SLOG_NAMES = \[([^\]]*)\]')
$names = @([regex]::Matches($m.Groups[1].Value, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
Yes 'the site''s log names are read' ($names.Count -ge 5 -and $names -contains 'crash.log' -and $names -contains 'launcher.log')
Yes '  and every one is a file name the reader writes out as it is' (-not @($names | Where-Object { $_ -notmatch '^[A-Za-z0-9._-]+$' }).Count)

# ---- 2. the reader ----------------------------------------------------------------------
Write-Host ''; Write-Host ('the reader, in ' + $PSVersionTable.PSEdition + ' ' + $PSVersionTable.PSVersion)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-6230-' + [guid]::NewGuid().ToString('N'))
$sets = Join-Path $tmp 'session-logs'
New-Item -ItemType Directory -Path $sets | Out-Null
$rowsFile = Join-Path $tmp 'sessions.json'
$utf8 = New-Object System.Text.UTF8Encoding($false)
try {
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    function Put-Set([string]$id, [string]$who, [hashtable]$logs, [double]$hoursAgo) {
        $at = $now - [long]($hoursAgo * 3600000)
        $set = [ordered]@{ session = $id; who = $who; at = $at; bytes = 1; logs = $logs }
        $file = Join-Path $sets ($id + '.json')
        [IO.File]::WriteAllText($file, ($set | ConvertTo-Json -Depth 5), $utf8)
        (Get-Item -LiteralPath $file).LastWriteTime = [DateTimeOffset]::FromUnixTimeMilliseconds($at).LocalDateTime
    }
    $crashText = "Unhandled exception `"EXCEPTION_ACCESS_VIOLATION`" at 0x7FF6`nline two`nlast line of the crash"
    Put-Set 'aaaaaaaa-1111' '101' @{ 'launcher.log' = "launcher one`nGame closed."; 'crash.log' = $crashText; 'skyrim-platform.log' = 'sp one' } 1
    Put-Set 'bbbbbbbb-2222' '102' @{ 'launcher.log' = 'launcher two' } 3
    Put-Set 'cccccccc-3333' '101' @{ 'launcher.log' = 'launcher old' } 50
    Put-Set 'dddddddd-4444' '103' @{ 'launcher.log' = 'launcher no row' } 2
    [IO.File]::WriteAllText((Join-Path $sets 'eeeeeeee-5555.json'), '{ not json', $utf8)

    $rows = @(
        [ordered]@{ session = 'aaaaaaaa-1111'; who = '101'; name = 'Lucky Tester'; profile = 7; profiles = @(7, 9); channel = 'main'; version = '1.3.146';
                    start = $now - 3700000; end = $now - 3600000; minutes = 1.7; why = 'quit'; trouble = 'the game crashed'; troubleAt = 'bad'; troubleFile = 'crash.log'; troubleLine = 'EXCEPTION_ACCESS_VIOLATION' },
        [ordered]@{ session = 'bbbbbbbb-2222'; who = '102'; name = 'Other'; profile = 4; channel = 'dev'; version = '1.3.147'; start = $now - 11000000; end = $now - 10800000; minutes = 3; why = 'quit' },
        [ordered]@{ session = 'cccccccc-3333'; who = '101'; name = 'Lucky Tester'; profile = 7; channel = 'main'; version = '1.3.139'; start = $now - 180000000; end = $now - 179000000; minutes = 2; why = 'quit' }
    )
    [IO.File]::WriteAllText($rowsFile, (ConvertTo-Json -InputObject $rows -Depth 5), $utf8)

    function Run([string[]]$more) {
        $o = & pwsh -NoProfile -File $reader -Folder $sets -Sessions $rowsFile @more 2>&1 | Out-String
        return [pscustomobject]@{ Text = $o; Code = $LASTEXITCODE }
    }

    $all = Run @('-Days', '1')
    Yes 'a day''s window reads the three sets written in it and counts the one that will not read' ($all.Code -eq 0 -and $all.Text.Contains('3 session log set(s) read, 1 that would not read'))
    Yes '  newest first, and leaves out the set written two days ago' ($all.Text.IndexOf('aaaaaaaa-1111') -ge 0 -and $all.Text.IndexOf('aaaaaaaa-1111') -lt $all.Text.IndexOf('dddddddd-4444') -and
        $all.Text.IndexOf('dddddddd-4444') -lt $all.Text.IndexOf('bbbbbbbb-2222') -and -not $all.Text.Contains('cccccccc-3333'))
    Yes '  prints the row: name, server, launcher, how it ended, the characters played' ($all.Text.Contains('Lucky Tester, server main, launcher 1.3.146') -and $all.Text.Contains('1.7 minute(s), quit') -and
        $all.Text.Contains('character 7, played 7, 9'))
    Yes '  and what the site''s trouble rules found, with the file and line' ($all.Text.Contains('trouble (bad): the game crashed') -and $all.Text.Contains('from crash.log: EXCEPTION_ACCESS_VIOLATION'))
    Yes '  each log''s size, and says when a set holds no crash.log' ($all.Text -match 'crash\.log\s+' + $crashText.Length + ' characters' -and
        $all.Text.Contains('no crash.log in the set'))
    Yes '  shows a set with no row' ($all.Text.Contains('no row for it in the session rows'))
    Yes '  and without -Out writes nothing and says what -Out does' ($all.Text.Contains('Given -Out') -and -not (Test-Path -LiteralPath (Join-Path $tmp 'out')))

    $byName = Run @('-Days', '3', '-Name', 'lucky')
    Yes '-Name picks the rows whose name holds it, in any case' ($byName.Code -eq 0 -and $byName.Text.Contains('aaaaaaaa-1111') -and $byName.Text.Contains('cccccccc-3333') -and
        -not $byName.Text.Contains('bbbbbbbb-2222') -and -not $byName.Text.Contains('dddddddd-4444'))
    $bySession = Run @('-Session', 'bbbbbbbb-2222')
    Yes '-Session picks that one session' ($bySession.Text.Contains('bbbbbbbb-2222') -and -not $bySession.Text.Contains('aaaaaaaa-1111') -and $bySession.Text.Contains('1 match.'))
    $byProfile = Run @('-Days', '3', '-Profile', '9')
    Yes '-Profile picks a session that played that character, not only its last' ($byProfile.Text.Contains('aaaaaaaa-1111') -and -not $byProfile.Text.Contains('cccccccc-3333'))
    $none = Run @('-Name', 'nobody')
    Yes 'nothing matching is said, with exit 0' ($none.Code -eq 0 -and $none.Text.Contains('No session log sets match.'))

    $out = Join-Path $tmp 'out'
    $wrote = Run @('-Session', 'aaaaaaaa-1111', '-Out', $out)
    $dir = @(Get-ChildItem -LiteralPath $out -Directory -ErrorAction SilentlyContinue)
    Yes '-Out writes the set into a folder of its own named by its time and session' ($wrote.Code -eq 0 -and $dir.Count -eq 1 -and $dir[0].Name -match '^\d{8}-\d{4}-aaaaaaaa-1111$')
    if ($dir.Count -eq 1) {
        $d = $dir[0].FullName
        Yes '  every log whole, under its own name' ([IO.File]::ReadAllText((Join-Path $d 'crash.log')) -eq $crashText -and
            [IO.File]::ReadAllText((Join-Path $d 'launcher.log')) -eq "launcher one`nGame closed." -and (Test-Path -LiteralPath (Join-Path $d 'skyrim-platform.log')))
        $row = [IO.File]::ReadAllText((Join-Path $d 'row.json')) | ConvertFrom-Json
        Yes '  and the row as row.json' ($row.session -eq 'aaaaaaaa-1111' -and $row.troubleFile -eq 'crash.log')
    }

    $missing = & pwsh -NoProfile -File $reader -Folder (Join-Path $tmp 'not-there') -Sessions $rowsFile 2>&1 | Out-String
    Yes 'no folder stops with 1 and says so' ($LASTEXITCODE -eq 1 -and $missing.Contains('STOP.'))
    $noRows = & pwsh -NoProfile -File $reader -Folder $sets -Sessions (Join-Path $tmp 'none.json') -Days 1 2>&1 | Out-String
    Yes 'no rows file still shows the sets, each without its row' ($LASTEXITCODE -eq 0 -and $noRows.Contains('shown without its row') -and $noRows.Contains('aaaaaaaa-1111'))
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Done
