<#
  test-7498-wipe-request.ps1

      pwsh -NoProfile -File .\tests\test-7498-wipe-request.ps1

  Issue #7498: a wipe set the world aside and left the site's lists of that
  server's characters as they were, so the launcher's menu and the door
  still named every wiped character. scripts\ops\Wipe-Saves.ps1 now leaves
  the site a request for each server whose move finished, and the site
  empties every account's list for that server from it
  (tests\test-7498-wipe-lists.js holds the site's half).

  This lifts the request writer the wipe sends to the box (WipeRequest) out
  of the real script and runs it under PowerShell 7, against a stand-in site
  data folder in a scratch folder:

    Q  a server named dev or main gets one request, named for the server and
       the stamp, holding both and the box's time, with nothing half written
       left beside it; a second wipe's is a file of its own
    N  settings that name neither (or could not be read) get no request, and
       say so; a missing data folder writes nothing, and says so in red
    M  the move sends the writer, calls it once per server, only after the
       move and the release list finished, with that server's own name from
       its settings, and says each kind of line it answers
    E  the site's own block (site\lib\wipes.js) takes the request this wrote:
       the dev lists empty and main's stay, and the request is gone

  Nothing leaves this machine. The scratch folder goes at the end.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$WipePs = Join-Path $Repo ('scripts\ops\Wipe-Saves.ps1'.Replace('\', [IO.Path]::DirectorySeparatorChar))
$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($WipePs, [ref]$tokens, [ref]$errors)
Yes 'Wipe-Saves.ps1 parses' (@($errors).Count -eq 0)
$text = [IO.File]::ReadAllText($WipePs).Replace("`r`n", "`n")
$wr = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and "$($n.Left)" -eq '$WipeRequest' }, $true))
Yes 'it carries one request writer for the box' ($wr.Count -eq 1)
if ($wr.Count -ne 1) { Write-Host ''; Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail); exit 1 }
$writer = [string](& ([scriptblock]::Create($wr[0].Right.Extent.Text)))
. ([scriptblock]::Create($writer))

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-7498-' + [guid]::NewGuid().ToString('N'))
try {
    $data = Join-Path $scratch 'data'
    [void][IO.Directory]::CreateDirectory($data)
    $dir = Join-Path $data 'wipe-requests'

    # ---- Q ----------------------------------------------------------------------
    $before = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $said = Write-ThornswoodWipeRequest -Data $data -Root 'C:\Thornswood-Server-Dev' -Server 'dev' -Stamp '20261213-140000'
    $after = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $f = Join-Path $dir 'dev-20261213-140000.json'
    $r = $null
    if (Test-Path -LiteralPath $f) { $r = Get-Content -LiteralPath $f -Raw | ConvertFrom-Json }
    Yes ('Q1 a dev wipe leaves one request, named for the server and the stamp (' + $said + ')') (
        $said -eq ('WIPEREQ|C:\Thornswood-Server-Dev|dev|' + $f) -and $r -and $r.server -eq 'dev' -and $r.stamp -eq '20261213-140000')
    Yes 'Q2 its time is the box''s, in ms, when it was written' ($r -and [long]$r.at -ge $before -and [long]$r.at -le $after)
    Yes 'Q3 nothing half written is left beside it' ((@(Get-ChildItem -LiteralPath $dir -File | ForEach-Object { $_.Name }) -join ',') -eq 'dev-20261213-140000.json')
    $said2 = Write-ThornswoodWipeRequest -Data $data -Root 'C:\Thornswood-Server' -Server 'main' -Stamp '20261213-150000'
    Yes ('Q4 a second wipe, of main, is a request of its own (' + $said2 + ')') (
        $said2 -like 'WIPEREQ|C:\Thornswood-Server|main|*' -and @(Get-ChildItem -LiteralPath $dir -File).Count -eq 2)

    # ---- N ----------------------------------------------------------------------
    $n1 = Write-ThornswoodWipeRequest -Data $data -Root 'C:\Thornswood-Odd' -Server '' -Stamp '20261213-160000'
    Yes ('N1 settings that name no server the site keeps lists for get no request, and say so (' + $n1 + ')') (
        $n1 -like 'WIPEREQNOTE|C:\Thornswood-Odd: *no account''s list was asked to empty' -and @(Get-ChildItem -LiteralPath $dir -File).Count -eq 2)
    $gone = Join-Path $scratch 'no-site\data'
    $n2 = Write-ThornswoodWipeRequest -Data $gone -Root 'C:\Thornswood-Server' -Server 'main' -Stamp '20261213-170000'
    Yes ('N2 a missing site data folder writes nothing and says what that leaves (' + $n2 + ')') (
        $n2 -like 'WIPEREQBAD|C:\Thornswood-Server: *still names the wiped characters' -and -not (Test-Path -LiteralPath $gone))

    # ---- M ----------------------------------------------------------------------
    $from = $text.IndexOf("Head 'Moving the old storage aside'")
    $to = $text.IndexOf("Head 'Starting them again'")
    $move = if ($from -ge 0 -and $to -gt $from) { $text.Substring($from, $to - $from) } else { '' }
    $calls = [regex]::Matches($move, 'Write-ThornswoodWipeRequest ')
    Yes 'M1 the move sends the writer and calls it once' ($move.Contains("`n`$WipeRequest`n") -and $calls.Count -eq 1)
    $rel = $move.IndexOf('Write-ThornswoodReleaseList -Root')
    $else = $move.LastIndexOf('else {', $rel)
    $ifFailed = $move.LastIndexOf('if (`$failed) {', $else)
    Yes 'M2 only after the move finished and the release list was written, in that branch' (
        $calls.Count -eq 1 -and $rel -ge 0 -and $calls[0].Index -gt $rel -and $ifFailed -ge 0 -and $else -gt $ifFailed -and
        $move.IndexOf("`n}", $rel) -gt $calls[0].Index)
    Yes 'M3 with that server''s own name, as its settings said, and the site''s data folder' (
        $move.Contains('-Data $siteDataLit -Root `$r -Server ([string]`$serverOf[`$r]) -Stamp ''$stamp''') -and
        $move.Contains('`$serverOf = @{ $serverOfLit }') -and
        $text.Contains('$serverOfLit = (@($roots | ForEach-Object { (Lit @($_)) + '' = '' + (Lit @([string]$nameOf[$_])) }) -join ''; '')') -and
        $text -match "(?m)^\`$SiteData = 'C:\\Thornswood-Docs\\data'$")
    Yes 'M4 and says each line it answers: done in green, a note in yellow, a failure in red' (
        $move -match "'WIPEREQ'\) \{ Say [^\n]*'Green' \}" -and $move -match "'WIPEREQNOTE'\) \{ Say [^\n]*'Yellow' \}" -and
        $move -match "'WIPEREQBAD'\) \{ Say [^\n]*'Red' \}")

    # ---- E ----------------------------------------------------------------------
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { Write-Host 'SKIP  E needs node to run the site''s block' }
    else {
        Remove-Item -LiteralPath (Join-Path $dir 'main-20261213-150000.json')
        $linked = Join-Path $data 'linked.json'
        [IO.File]::WriteAllText($linked, '{"111111111111111111":{"id":"111111111111111111","profiles":[5001,6001],"chars":[{"id":5001,"slot":1,"played":1,"seconds":60}],"spare":5002,"retired":[],"dev":{"chars":[{"id":6001,"slot":1,"played":1,"seconds":60}],"spare":6002,"retired":[6003]}}}')
        $js = Join-Path $scratch 'take.js'
        [IO.File]::WriteAllText($js, @'
const fs = require('fs'), path = require('path');
const [repo, data] = process.argv.slice(2);
const siteFiles = require(path.join(repo, 'tests', 'site-files'));
const chars = require(path.join(repo, 'site', 'lib', 'characters'));
const cut = /\/\/ ==== thornswood wipe requests ====([\s\S]*?)\/\/ ==== end thornswood wipe requests ====/.exec(siteFiles.source());
const LINKED = path.join(data, 'linked.json');
const jsonFile = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fb; } };
const putJson = (p, o) => { fs.writeFileSync(p, JSON.stringify(o)); return true; };
const take = new Function('fs', 'path', 'console', 'DATA', 'LINKED', 'jsonFile', 'putJson', 'chars', cut[1] + '\nreturn takeWipeRequests;')(
  fs, path, { log: () => {}, error: () => {} }, data, LINKED, jsonFile, putJson, chars);
take();
'@)
        & $node.Source $js $Repo $data
        $got = Get-Content -LiteralPath $linked -Raw | ConvertFrom-Json
        $row = $got.'111111111111111111'
        Yes 'E1 the site takes the request this wrote: every dev list is empty and kept under the stamp' (
            @($row.dev.chars).Count -eq 0 -and [int]$row.dev.spare -eq 0 -and @($row.dev.retired).Count -eq 0 -and
            @($row.dev.wiped).Count -eq 1 -and $row.dev.wiped[0].stamp -eq '20261213-140000')
        Yes 'E2 main''s list is as it was' (@($row.chars).Count -eq 1 -and [int]$row.chars[0].id -eq 5001 -and [int]$row.spare -eq 5002)
        Yes 'E3 and the request is gone' (-not (Test-Path -LiteralPath $f))
    }
} finally {
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
