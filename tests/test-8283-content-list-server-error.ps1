<#
  test-8283-content-list-server-error.ps1

      pwsh -NoProfile -File .\tests\test-8283-content-list-server-error.ps1

  Issue #8283. On 7 Dec 2026 the pick of build check run 47760607926 (the
  merge group for #8247) ran Get-ContentBuild.ps1 -Newest -Find, gh got one
  HTTP 502 from GitHub's artifacts list, and the script stopped with "GitHub
  did not list the artifacts named content-dev", so the queue dropped a pull
  request over GitHub's own passing server error. A request over the network
  failing on the far side is the one retry docs/guide/rules.md allows: said,
  bounded, and it stops.

  This runs the real script with a stand-in gh first on PATH (a pwsh script
  behind a gh shell file and a gh.cmd), which answers the artifacts list
  with HTTP 502 a set number of times, or with HTTP 404, before the list:
    1. one 502, then the list: -Find names the newest main build and exits
       0, and says the server error and that it asked again;
    2. a 502 on every ask: it asks three times in all and stops with exit 1,
       "GitHub did not list the artifacts named content-dev" and GitHub's
       words;
    3. a 404: it asks once and stops at once with GitHub's words;
    4. the script names the reason beside the retry and its bound.
  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$script = Join-Path $Repo 'scripts/release/Get-ContentBuild.ps1'
$text = [IO.File]::ReadAllText($script)
Yes 'the retry names its reason and the issue beside it' ($text.Contains('the one failure here outside our control') -and $text.Contains('#8283'))
Yes 'it is bounded: three asks in all' ($text -match '(?m)^\$ListTries = 3\r?$')
Yes 'only a 5xx is asked again' ($text.Contains("-notmatch '\(HTTP 5\d\d\)'"))

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-8283-' + [guid]::NewGuid().ToString('N'))
$bin = Join-Path $tmp 'bin'
New-Item -ItemType Directory -Force -Path $bin | Out-Null
try {
    $list = @{ artifacts = @(
        @{ id = 11; expired = $false; created_at = '2026-12-06T10:00:00Z'; workflow_run = @{ id = 901; head_branch = 'main' } },
        @{ id = 12; expired = $false; created_at = '2026-12-06T12:00:00Z'; workflow_run = @{ id = 902; head_branch = 'main' } },
        @{ id = 13; expired = $false; created_at = '2026-12-06T13:00:00Z'; workflow_run = @{ id = 903; head_branch = 'some-branch' } }
    ) } | ConvertTo-Json -Depth 5
    [IO.File]::WriteAllText((Join-Path $tmp 'list.json'), $list)
    $fake = @'
$dir = Split-Path -Parent $PSScriptRoot
$count = Join-Path $dir 'asks.txt'
Add-Content -LiteralPath $count -Value ($args -join ' ')
$n = @(Get-Content -LiteralPath $count).Count
$mode = [IO.File]::ReadAllText((Join-Path $dir 'mode.txt')).Trim()
if ($mode -eq '404') { [Console]::Error.WriteLine('gh: Not Found (HTTP 404)'); exit 1 }
if ($n -le [int]$mode) { [Console]::Error.WriteLine('gh: Server Error (HTTP 502)'); exit 1 }
[Console]::Out.Write([IO.File]::ReadAllText((Join-Path $dir 'list.json')))
exit 0
'@
    [IO.File]::WriteAllText((Join-Path $bin 'fake-gh.ps1'), $fake)
    # One stand-in each OS runs as gh: a batch file on Windows, a shell file
    # elsewhere. Both are only the door to fake-gh.ps1.
    if ($OnWindows) {
        [IO.File]::WriteAllText((Join-Path $bin 'gh.cmd'), "@pwsh -NoProfile -File `"%~dp0fake-gh.ps1`" %*`r`n@exit /b %ERRORLEVEL%`r`n")
    } else {
        [IO.File]::WriteAllText((Join-Path $bin 'gh'), "#!/bin/sh`nexec pwsh -NoProfile -File `"`$(dirname `"`$0`")/fake-gh.ps1`" `"`$@`"`n")
        & chmod +x (Join-Path $bin 'gh')
    }

    function Run([string]$mode) {
        [IO.File]::WriteAllText((Join-Path $tmp 'mode.txt'), $mode)
        Remove-Item -LiteralPath (Join-Path $tmp 'asks.txt') -ErrorAction SilentlyContinue
        $old = $env:PATH
        $oldOut = $env:GITHUB_OUTPUT
        try {
            $env:PATH = $bin + [IO.Path]::PathSeparator + $old
            $env:GITHUB_OUTPUT = ''
            $out = (& pwsh -NoProfile -File $script -Newest -Find -Server dev -GitHubRepo 'ThornswoodRP/Thornswood' 2>&1 | Out-String)
            $code = $LASTEXITCODE
        } finally { $env:PATH = $old; $env:GITHUB_OUTPUT = $oldOut }
        $asks = 0
        if (Test-Path -LiteralPath (Join-Path $tmp 'asks.txt')) { $asks = @(Get-Content -LiteralPath (Join-Path $tmp 'asks.txt')).Count }
        return @{ Out = $out; Code = $code; Asks = $asks }
    }

    # What the script said, when a check of it fails, so a failure on one
    # OS reads from the log alone.
    function Said($r) { Write-Host ('    exit ' + $r.Code + ', ' + $r.Asks + ' ask(s); it said:'); ($r.Out -split "`r?`n") | ForEach-Object { Write-Host ('    | ' + $_) } }

    $one = Run '1'
    Yes 'one 502 then the list: it exits 0' ($one.Code -eq 0)
    Yes '  names the newest main build' ($one.Out.Contains('NEWEST artifact 12 of run 902'))
    Yes '  asked twice, and said the server error and that it asked again' ($one.Asks -eq 2 -and $one.Out.Contains('(gh: Server Error (HTTP 502)), try 1 of 3; asking again'))
    if ($script:fail) { Said $one }

    $all = Run '99'
    Yes 'a 502 every time: it stops with exit 1' ($all.Code -eq 1)
    Yes '  after three asks in all' ($all.Asks -eq 3)
    Yes '  with the stop and GitHub''s words' ($all.Out.Contains('STOP. GitHub did not list the artifacts named content-dev (gh: Server Error (HTTP 502))'))
    if ($script:fail) { Said $all }

    $nf = Run '404'
    Yes 'a 404: it stops with exit 1 after one ask' ($nf.Code -eq 1 -and $nf.Asks -eq 1)
    Yes '  with GitHub''s words and no second ask said' ($nf.Out.Contains('(gh: Not Found (HTTP 404))') -and -not $nf.Out.Contains('asking again'))
    if ($script:fail) { Said $nf }
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
