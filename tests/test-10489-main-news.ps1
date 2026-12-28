<#
  test-10489-main-news.ps1

      pwsh -NoProfile -File tests/test-10489-main-news.ps1

  Issue #10489: each Main update has one note of everything it brought,
  written by scripts/release/New-MainNews.ps1 when .github/workflows/
  main-news.yml sees the box say Main runs it. Holds:
    1. which builds Main ever ran: Deployments of every page whose statuses
       have a success, a waiting or failed one never;
    2. the note of an update over many builds: every published build since the
       one Main ran, each line once under its area, no repair of what only
       Dev had, and the older Releases sorted by main-news-before.json;
    3. a hotfix's note is its own alone, the update after it leaves out what
       the hotfix told, and each title names the build Main ran before it, a
       hotfix's too, so the site and the launcher find each one from the next;
    4. Main put back on an older build says so, and an update of nothing
       anybody would notice is the quiet note;
    5. the script itself, over a stand-in gh: it makes a Release with no files
       on main's newest commit, not marked the latest; nothing when the note is
       out already; and it stops, making nothing, when Main never ran the
       build or GitHub does not answer;
    6. the workflow: a success on Main whose payload names a Release, or by
       hand from main; it runs main's own script; its job may write contents
       and read deployments, and nothing else.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
$news = Join-Path $PSScriptRoot '../scripts/release/New-MainNews.ps1'
. $news
$Repo = Split-Path -Parent $PSScriptRoot   # the script has a -Repo of its own, GitHub's name

# ---- the builds ------------------------------------------------------------------
function Build([int]$n, [string]$body, [string]$name = '', [bool]$draft = $false) {
    return [pscustomobject]@{ tag_name = "build-1.3.$n"; name = $(if ($name) { $name } else { "Release build-1.3.$n" }); draft = $draft; body = $body; assets = @() }
}
$quiet = 'Various bug fixes and improvements'
$releases = @(
    (Build 9 "The bank keeps its hours`n### Trade`n- The bank in Whiterun closes at night.")
    (Build 10 "Rabbits can be skinned`n- Skinning a rabbit gives its pelt and meat.")
    (Build 11 $quiet)
    (Build 12 "Dungeons and more`n### Dungeons`n- The road camp keeps out of the cave.`n### Dev only`n- The Dev server starts again.`n### Staff only`n- Staff can reach Sovngarde.")
    (Build 13 'never out' '' $true)
    (Build 14 "The gate opens`n### Dungeons`n- The gate in Labyrinthian opens again." 'Hotfix build-1.3.14 on build-1.3.12')
    (Build 15 "Changes to dungeons`n### Dungeons`n- The gate in Labyrinthian opens again.`n- The last room has its chest.")
    (Build 16 "The Dev server is quicker`n### Dev only`n- The Dev server is quicker.")
    [pscustomobject]@{ tag_name = 'main-news-1.3.9'; name = 'Main build-1.3.9 after build-1.3.8'; draft = $false; body = 'news'; assets = @() }
)
$before = [pscustomobject]@{ 'build-1.3.10' = "Rabbits can be skinned`n### Crafting`n- Skinning a rabbit gives its pelt and meat." }

# ---- 1. what Main ran --------------------------------------------------------------
$deployments = @(1..100 | ForEach-Object { [pscustomobject]@{ id = $_; payload = [pscustomobject]@{ stage = 'waiting' } } }) + @(
    [pscustomobject]@{ id = 201; payload = [pscustomobject]@{ release = 'build-1.3.12' } }
    [pscustomobject]@{ id = 202; payload = '{"release":"build-1.3.11"}' }
    [pscustomobject]@{ id = 203; payload = [pscustomobject]@{ release = 'build-1.3.9' } }
    [pscustomobject]@{ id = 204; payload = [pscustomobject]@{ release = 'build-1.3.9' } }
)
$states = @{ 201 = 'success', 'in_progress'; 202 = @('failure'); 203 = @('queued'); 204 = 'inactive', 'success' }
$api = {
    param($path)
    if ($path -match '/deployments/(\d+)/statuses') { return @($states[[int]$Matches[1]] | ForEach-Object { [pscustomobject]@{ state = $_ } }) }
    if ($path -match '/deployments\?environment=Main&per_page=100&page=(\d+)$') { return @($deployments | Select-Object -Skip (([int]$Matches[1] - 1) * 100) -First 100) }
    throw "no answer for $path"
}
Yes '1 the builds Main ran are those with a success, found behind a page of waits' (((Get-MainNewsRan 'build-1.3.15' 'o/r' $api) -join ',') -ceq 'build-1.3.12,build-1.3.9')
Yes '  and the one the news is of is not one before it' (((Get-MainNewsRan 'build-1.3.12' 'o/r' $api) -join ',') -ceq 'build-1.3.9')

# ---- 2. many builds ------------------------------------------------------------------
$n = Get-MainNews 'build-1.3.12' $releases @('build-1.3.9') $before
Yes '2 the title names the build and the one Main ran before it' ($n.Title -ceq 'Main build-1.3.12 after build-1.3.9')
Yes '  the note has each build since, under its headings, and nothing only Dev had' ($n.Body -ceq "Dungeons and crafting`n### Dungeons`n- The road camp keeps out of the cave.`n### Crafting`n- Skinning a rabbit gives its pelt and meat.`n### Staff only`n- Staff can reach Sovngarde.")

# ---- 3. a hotfix ----------------------------------------------------------------------
$n = Get-MainNews 'build-1.3.14' $releases @('build-1.3.9', 'build-1.3.12') $before
Yes '3 a hotfix tells its own note alone' ($n.Title -ceq 'Main build-1.3.14 after build-1.3.12' -and $n.Body -ceq "The gate opens`n### Dungeons`n- The gate in Labyrinthian opens again.")
$n = Get-MainNews 'build-1.3.15' $releases @('build-1.3.14', 'build-1.3.12', 'build-1.3.9') $before
Yes '  the update after it names the hotfix' ($n.Title -ceq 'Main build-1.3.15 after build-1.3.14')
Yes '  and does not tell its fix again' ($n.Body -ceq "Changes to dungeons`n### Dungeons`n- The last room has its chest.")

# ---- 4. back, and quiet ------------------------------------------------------------------
$n = Get-MainNews 'build-1.3.10' $releases @('build-1.3.12', 'build-1.3.9') $before
Yes '4 Main put back on an older build says so and tells nothing as new' ($n.Title -ceq 'Main build-1.3.10 after build-1.3.12' -and $n.Body -cmatch '^Main went back' -and $n.Body -notmatch 'rabbit')
Yes '  an update nobody would notice is the quiet note' ((Get-MainNews 'build-1.3.16' $releases @('build-1.3.15') $before).Body -ceq $quiet)
$real = Get-Content -LiteralPath (Join-Path $Repo 'scripts/release/main-news-before.json') -Raw | ConvertFrom-Json
$wrong = @($real.builds.PSObject.Properties | Where-Object { $_.Name -cnotmatch '^build-1\.3\.\d+$' -or [Thornswood.ReleaseNotes.NewsPost]::Read($_.Value).Lines.Count -eq 0 -or @([Thornswood.ReleaseNotes.NewsPost]::Read($_.Value).Lines | Where-Object { $_.Item1 -eq 'Other' }).Count })
Yes ('  every older build in main-news-before.json has each line under an area (' + @($real.builds.PSObject.Properties).Count + ')') ($wrong.Count -eq 0)

# ---- 5. the script -------------------------------------------------------------------------
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('main-news-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $tmp
$oldPath = $env:PATH
try {
    [IO.File]::WriteAllText((Join-Path $tmp 'gh.js'), @'
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), t = JSON.parse(fs.readFileSync(path.join(__dirname, 'table.json'), 'utf8'));
fs.appendFileSync(path.join(__dirname, 'log.txt'), a.join(' ') + '\n');
if (a[0] === 'release') { fs.copyFileSync(a[a.indexOf('--notes-file') + 1], path.join(__dirname, 'made.md')); return; }
const p = a[1];
let r;
if (/\/releases\?/.test(p)) r = t.releases;
else if (/\/statuses\?/.test(p)) r = t.states[/deployments\/(\d+)/.exec(p)[1]].map((state) => ({ state }));
else if (/\/deployments\?/.test(p)) r = t.deployments;
else if (/\/commits\/main$/.test(p)) r = { sha: 'c'.repeat(40) };
if (r) console.log(JSON.stringify(r));
else { console.error('HTTP 502'); process.exitCode = 1; }
'@)
    # A .ps1 on every machine, never a .cmd: cmd cuts an address at its "&".
    [IO.File]::WriteAllText((Join-Path $tmp 'gh.ps1'), "& node (Join-Path `$PSScriptRoot 'gh.js') @args`nexit `$LASTEXITCODE`n")
    $env:PATH = $tmp + [IO.Path]::PathSeparator + $env:PATH
    $pwsh = (Get-Process -Id $PID).Path
    function Run-News($table, [string]$tag) {
        foreach ($f in 'log.txt', 'made.md') { Remove-Item -LiteralPath (Join-Path $tmp $f) -ErrorAction SilentlyContinue }
        [IO.File]::WriteAllText((Join-Path $tmp 'table.json'), (ConvertTo-Json -InputObject $table -Depth 6))
        $out = @(& $pwsh -NoProfile -File $news -Tag $tag -Repo 'owner/repo' 2>&1 | ForEach-Object { "$_" }) -join "`n"
        $code = $LASTEXITCODE
        $made = Join-Path $tmp 'made.md'
        return [pscustomobject]@{ Code = $code; Out = $out; Log = [IO.File]::ReadAllText((Join-Path $tmp 'log.txt')); Made = $(if (Test-Path -LiteralPath $made) { [IO.File]::ReadAllText($made) } else { '' }) }
    }
    $ran = @([pscustomobject]@{ id = 1; payload = @{ release = 'build-1.3.12' } }, [pscustomobject]@{ id = 2; payload = @{ release = 'build-1.3.9' } })
    $r = Run-News @{ releases = $releases; deployments = $ran; states = @{ '1' = @('success'); '2' = @('success') } } 'build-1.3.12'
    Yes ('5 it makes the Release and ends 0 (exit ' + $r.Code + ')') ($r.Code -eq 0 -and $r.Made -cmatch '(?s)^Changes to dungeons\n### Dungeons\n- The road camp keeps out of the cave\.')
    if ($r.Code -ne 0) { Write-Host $r.Out }
    Yes '  on main''s newest commit, with no file, never the latest' ($r.Log -cmatch ('(?m)^release create main-news-1\.3\.12 --target c{40} --title Main build-1\.3\.12 after build-1\.3\.9 --notes-file \S+ --latest=false -R owner/repo$'))
    $r = Run-News @{ releases = $releases; deployments = $ran; states = @{ '1' = @('success'); '2' = @('success') } } 'build-1.3.9'
    Yes '  nothing when its note is out already' ($r.Code -eq 0 -and $r.Out -match 'main-news-1\.3\.9 is out already' -and $r.Log -notmatch 'release create')
    $r = Run-News @{ releases = $releases; deployments = $ran; states = @{ '1' = @('failure'); '2' = @('success') } } 'build-1.3.12'
    Yes '  it stops when Main never ran the build' ($r.Code -eq 1 -and $r.Out -match 'Main has not run build-1\.3\.12' -and $r.Log -notmatch 'release create')
    $r = Run-News @{ releases = $releases; deployments = $null; states = @{} } 'build-1.3.12'
    Yes '  and when GitHub does not answer' ($r.Code -eq 1 -and $r.Out -match 'did not answer' -and $r.Log -notmatch 'release create')
} finally { $env:PATH = $oldPath; Remove-Item -Recurse -Force -LiteralPath $tmp -ErrorAction SilentlyContinue }

# ---- 6. the workflow ---------------------------------------------------------------------------
$wf = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/main-news.yml')) -replace "`r`n", "`n"
$if = [regex]::Match($wf, '(?ms)^    if: >-\n(.*?)\n    runs-on').Groups[1].Value
Yes '6 it runs for a success on Main whose payload names a Release' ($if -match "deployment_status\.state == 'success' &&\s+github\.event\.deployment\.environment == 'Main' &&\s+github\.event\.deployment\.payload\.release != ''")
Yes '  or by hand, from main' ($if -match "\(github\.event_name == 'workflow_dispatch' && github\.ref == 'refs/heads/main'\) \|\|")
$perm = [regex]::Match($wf, '(?m)^    permissions:\n((?:      \S[^\n]*\n)+)').Groups[1].Value
Yes '  its job may write contents and read deployments, and nothing else' ((@($perm -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { $_.Trim() } | Sort-Object) -join ',') -ceq 'contents: write,deployments: read')
Yes '  it runs main''s own script and keeps no token in the checkout' ($wf -match '(?m)^          ref: main$' -and $wf -match '(?m)^          persist-credentials: false$' -and $wf -match '\./scripts/release/New-MainNews\.ps1 -Tag \$env:TAG')
Yes '  the tag reaches the script through the environment' ($wf -notmatch '(?s)run: \|.*\$\{\{')
Yes '  and its group is on the job, where a status it leaves out never joins it (#8902)' ($wf -notmatch '(?m)^concurrency:' -and $wf -match '(?m)^    concurrency:$')

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
