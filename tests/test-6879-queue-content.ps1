<#
  test-6879-queue-content.ps1

      pwsh -NoProfile -File .\tests\test-6879-queue-content.ps1

  Issue #6879: a pull request that changes a content input ran no content
  check before it merged. The pick leaves out the content checks that read
  an input the newest content build is not of, and only the merge release
  ran them, after the merge, so a red one landed on main and stopped Dev's
  releases. Now the merge queue's run asks the box for its build of the
  queued merge, made as the box's limited account, and runs every content
  check over it before the merge lands (scripts\dev\Build-PrWorkflow.js,
  THE QUEUED MERGE'S CONTENT CHECKS). This checks that:

    1. build-pr.yml, as Build-PrWorkflow.js writes it, runs the queued
       merge's content build only on the merge queue's run when the pick
       left content checks out (left=content: a change to a content input,
       tests\test-3114-run-gate.ps1), asks for it with -Queued, waits for the
       box's word on that Deployment, takes it with -Queued, and runs every
       content check over it on Windows and Linux; "Build check result"
       needs all four jobs; the merge release ignores a queued ask's status;
    2. "Build check result"'s own script, run with bash, fails the queue's
       run when the queued build or a content check over it is red,
       cancelled or skipped without the pick saying so, and passes when they
       passed, and on a run that had none to run;
    3. Get-ContentBuild.ps1 -Queued, on a copy of this checkout with the
       Releases planted, looks only for the queue's own draft
       (content-queue-dev-<key>), asks with the merge named in the payload,
       takes only a build its record says was made for the queue as the
       limited account, and refuses a commit that is not the checkout's.

  Writes only under its own folder in TEMP, which it removes. Exit 1 when
  any check fails.
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$script:pass = 0; $script:fail = 0
function Yes([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
function Read-Text([string]$rel) { [IO.File]::ReadAllText((Join-Path $root $rel)).Replace("`r`n", "`n") }
# The job in a workflow, from its key to the next job's key.
function Get-Job([string]$text, [string]$key) {
    $m = [regex]::Match($text, "(?ms)^  ${key}:\n.*?(?=^  [a-z][\w-]*:\n|\z)")
    if ($m.Success) { $m.Value } else { '' }
}
function TGit([string]$Dir, [string[]]$Words) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $Dir @Words 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
    if ($c -ne 0) { throw ('git ' + ($Words -join ' ') + ' in ' + $Dir + ' ended ' + $c + ': ' + (($o | Where-Object { $_ }) -join ' / ')) }
    return , $o
}
function Sha([byte[]]$B) { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($B)).ToLowerInvariant() }

# ---- 1. the workflow ------------------------------------------------------------
$pr = Read-Text '.github/workflows/build-pr.yml'
$build = Read-Text '.github/workflows/build.yml'
$mr = Read-Text '.github/workflows/merge-release.yml'
$qc = Get-Job $pr 'queue-content'
$qp = Get-Job $pr 'queue-content-pick'
$qw = Get-Job $pr 'queue-content-checks'
$ql = Get-Job $pr 'queue-content-checks-linux'
$res = Get-Job $pr 'result'
Yes '1 the queued merge''s content build runs only on the merge queue''s run, and only when the pick left content checks out' ($qc -match "(?m)^    needs: pick\n    if: \$\{\{ github\.event_name == 'merge_group' && needs\.pick\.outputs\.left == 'content' \}\}$")
Yes '1 and the pick says left= (build.yml''s pick, which build-pr.yml is made from)' ((Get-Job $build 'pick') -match '(?m)^      left: \$\{\{ steps\.pick\.outputs\.left \}\}$')
Yes '1 it may list drafts and make a Deployment, and nothing more' ($qc -match '(?m)^    permissions:\n(      #.*\n)?      contents: write\n      deployments: write\n    outputs:')
Yes '1 it asks for the build of its own merge by -Queued' ($qc -match '(?m)^          \./scripts/release/Get-ContentBuild\.ps1 -Server dev -Queued \$env:GITHUB_SHA -Ask$')
Yes '1 waits for the box''s word on the Deployment it made, when it made one' ($qc -match "(?m)^        if: \$\{\{ steps\.find\.outputs\.deployment != '' \}\}$" -and $qc -match '(?m)^          ID: \$\{\{ steps\.find\.outputs\.deployment \}\}$' -and $qc -match '(?m)^          \./scripts/release/Wait-Deployment\.ps1 -Repo \$env:GITHUB_REPOSITORY -Id \(\[long\]\$env:ID\) -Minutes 20$')
Yes '1 then takes it by -Queued and hands it on' ($qc -match "(?m)^          \./scripts/release/Get-ContentBuild\.ps1 -Server dev -Queued \`$env:GITHUB_SHA -Take -Keep \(Join-Path \`$env:RUNNER_TEMP 'content-queued'\)$" -and $qc -match '(?m)^          name: content-queued$')
Yes '1 its steps run in that order' ($qc.IndexOf('-Ask') -lt $qc.IndexOf('Wait-Deployment.ps1') -and $qc.IndexOf('Wait-Deployment.ps1') -lt $qc.IndexOf('-Take') -and $qc.IndexOf('-Take') -lt $qc.IndexOf('upload-artifact'))
Yes '1 the content checks are picked over that build with -Content' ($qp -match '(?m)^    needs: queue-content$' -and $qp -match '(?m)^          name: content-queued$' -and $qp -match "(?m)-BuildKey \`$env:CONTENT_KEY$" -and $qp -match '(?m)^          \./scripts/dev/Run-Gate\.ps1 -Pick 5 -LinuxShares 4 -Content$')
foreach ($j in @(@('Windows', $qw, 'shares', ''), @('Linux', $ql, 'linux_shares', ' -Platform Linux'))) {
    Yes ('1 and run over it on ' + $j[0] + ', every share to its end') ($j[1] -match "(?m)^    needs: \[queue-content, queue-content-pick\]\n    if: \$\{\{ needs\['queue-content-pick'\]\.outputs\.$($j[2]) != '\[\]' \}\}$" -and
        $j[1] -match '(?m)^      fail-fast: false$' -and $j[1] -match '(?m)^          name: content-queued$' -and
        $j[1] -match ("(?m)^          \./scripts/dev/Run-Gate\.ps1 -Shard \`$env:SHARD -Of \`$env:OF" + [regex]::Escape($j[3]) + ' -Throttle 6 -BudgetSeconds 1200$') -and
        $j[1] -match "(?m)^          GATE_PLAN: \$\{\{ needs\['queue-content-pick'\]\.outputs\.plan \}\}$")
}
Yes '1 no job of the queue''s holds a token past the one that asks the box' ($qp -notmatch 'GH_TOKEN' -and $qw -notmatch 'GH_TOKEN|GATE_MAP_TOKEN' -and $ql -notmatch 'GH_TOKEN|GATE_MAP_TOKEN')
Yes '1 "Build check result" needs all four' ($res -match '(?m)^    needs: \[pick, checks, launcher, gate, gate-linux, bot, queue-content, queue-content-pick, queue-content-checks, queue-content-checks-linux\]$')
Yes '1 the merge release ignores the status of a queued ask' ($mr -match '!github\.event\.deployment\.payload\.queued')
Yes '1 build.yml has none of these jobs: main''s build is not the queue''s run' ($build -notmatch '(?m)^  queue-content')

# ---- 2. Build check result's script, run -----------------------------------------
$sh = ''
$m = [regex]::Match($res, '(?ms)^        run: \|\n(.*)\z')
if ($m.Success) { $sh = (($m.Groups[1].Value -split "`n") | ForEach-Object { $_ -replace '^          ', '' }) -join "`n" }
$bash = Get-Command 'C:\Program Files\Git\bin\bash.exe' -ErrorAction SilentlyContinue
if (-not $bash) { $bash = Get-Command bash -ErrorAction SilentlyContinue }
$names = 'PICK', 'CHECKS', 'BUILD', 'GATE', 'REACHES_LAUNCHER', 'SHARES', 'GATE_LINUX', 'LINUX_SHARES', 'BOT', 'EVENT', 'LEFT',
    'QUEUE_BUILD', 'QUEUE_PICK', 'QUEUE_CHECKS', 'QUEUE_CHECKS_LINUX', 'QUEUE_SHARES', 'QUEUE_LINUX_SHARES'
if (-not $sh) { Yes '2 Build check result has a script to run' $false }
elseif (-not $bash) { Write-Host 'SKIP  2 Build check result''s script: no bash here, which GitHub''s ubuntu-latest runs it with' }
else {
    $scratch0 = Join-Path ([IO.Path]::GetTempPath()) ('ts-6879-result-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
    $null = New-Item -ItemType Directory -Path $scratch0
    try {
        $file = Join-Path $scratch0 'result.sh'
        [IO.File]::WriteAllText($file, $sh + "`n")
        # event, left, queued build, its pick, Windows checks, Linux checks, Windows shares, Linux shares, exit
        $cases = @(
            @('the queued merge''s build and every content check over it passed', 'merge_group', 'content', 'success', 'success', 'success', 'success', '[1,2]', '[1]', 0),
            @('a content check over the queued build failed: the queue drops it', 'merge_group', 'content', 'success', 'success', 'failure', 'success', '[1,2]', '[1]', 1),
            @('a Linux content check over it failed', 'merge_group', 'content', 'success', 'success', 'success', 'failure', '[1]', '[1]', 1),
            @('a content check was cancelled', 'merge_group', 'content', 'success', 'success', 'cancelled', 'success', '[1]', '[1]', 1),
            @('the box did not build it', 'merge_group', 'content', 'failure', 'skipped', 'skipped', 'skipped', '', '', 1),
            @('the build job was skipped though the pick left content checks out (a skip is not a pass)', 'merge_group', 'content', 'skipped', 'skipped', 'skipped', 'skipped', '', '', 1),
            @('the content checks'' pick failed', 'merge_group', 'content', 'success', 'failure', 'skipped', 'skipped', '', '', 1),
            @('the Windows checks skipped though the pick gave them shares', 'merge_group', 'content', 'success', 'success', 'skipped', 'success', '[1]', '[1]', 1),
            @('the Windows checks skipped because the pick gave them none', 'merge_group', 'content', 'success', 'success', 'skipped', 'success', '[]', '[1]', 0),
            @('the Linux checks skipped because the pick gave them none', 'merge_group', 'content', 'success', 'success', 'success', 'skipped', '[1]', '[]', 0),
            @('a queue run whose content inputs are the newest build''s has none to run', 'merge_group', '', 'skipped', 'skipped', 'skipped', 'skipped', '', '', 0),
            @('a queue run whose pick left out only what its change cannot reach', 'merge_group', 'change', 'skipped', 'skipped', 'skipped', 'skipped', '', '', 0),
            @('a pull request''s own run never has them', 'pull_request', 'content', 'skipped', 'skipped', 'skipped', 'skipped', '', '', 0))
        foreach ($c in $cases) {
            $env:PICK = $env:CHECKS = $env:BUILD = $env:GATE = $env:GATE_LINUX = $env:BOT = 'success'
            $env:REACHES_LAUNCHER = 'true'; $env:SHARES = $env:LINUX_SHARES = '[1]'
            $env:EVENT = $c[1]; $env:LEFT = $c[2]; $env:QUEUE_BUILD = $c[3]; $env:QUEUE_PICK = $c[4]; $env:QUEUE_CHECKS = $c[5]; $env:QUEUE_CHECKS_LINUX = $c[6]
            $env:QUEUE_SHARES = $c[7]; $env:QUEUE_LINUX_SHARES = $c[8]
            $null = & $bash $file 2>&1
            $rc = $LASTEXITCODE
            Yes ("2 Build check result: {0}: {1}" -f $c[0], $(if ($c[9] -eq 0) { 'passes' } else { 'fails' })) ($rc -eq $c[9])
        }
        # Without the block that reads them, a red content check would pass:
        # the same script with it cut out lets the failing case through.
        $cut = [regex]::Replace($sh, '(?ms)^if \[ "\$EVENT" = merge_group \].*?^fi\n', '')
        [IO.File]::WriteAllText($file, $cut + "`n")
        $env:EVENT = 'merge_group'; $env:LEFT = 'content'; $env:QUEUE_BUILD = 'success'; $env:QUEUE_PICK = 'success'; $env:QUEUE_CHECKS = 'failure'; $env:QUEUE_CHECKS_LINUX = 'success'
        $null = & $bash $file 2>&1
        Yes '2 and with the queue''s block cut out the red check would have passed, so the block is what stops it' ($cut -ne $sh -and $LASTEXITCODE -eq 0)
    } finally {
        foreach ($n in $names) { Remove-Item -LiteralPath "Env:$n" -ErrorAction SilentlyContinue }
        Remove-Item -LiteralPath $scratch0 -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# ---- 3. Get-ContentBuild.ps1 -Queued -----------------------------------------------
$get = Join-Path $root 'scripts\release\Get-ContentBuild.ps1'
function Run([string[]]$Words) {
    $o = @(& pwsh -NoProfile -File $get @Words 2>&1 | ForEach-Object { "$_" })
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = $o; Text = ($o -join "`n") }
}
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-6879-take-' + [Guid]::NewGuid().ToString('n').Substring(0, 10))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $repo = Join-Path $tmp 'repo'
    TGit $tmp @('clone', '--quiet', '--shared', '--no-checkout', $root, $repo) | Out-Null
    TGit $repo @('checkout', '--quiet', '--detach', (TGit $root @('rev-parse', 'HEAD'))[0]) | Out-Null
    $head = (TGit $repo @('rev-parse', 'HEAD'))[0]
    . (Join-Path $root 'scripts\mods\ContentPaths.ps1')
    $paths = (Get-ThornswoodContentPaths -Repo $repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
    $key = (Get-ThornswoodContentKey -Repo $repo -Commit $head -Server dev -Paths $paths).Key
    $qtag = "content-queue-dev-$key"
    $rels = Join-Path $tmp 'releases.json'
    $out = Join-Path $tmp 'out.txt'
    $enc = [Text.Encoding]::UTF8
    $built = @{ 'game/content/Thornswood-Content.esp' = $enc.GetBytes('TES4 built for the queue') }
    function Plant([string]$Tag, [bool]$Queued, [bool]$Limited) {
        $assets = Join-Path $tmp ('assets-' + [Guid]::NewGuid().ToString('n').Substring(0, 6))
        New-Item -ItemType Directory -Path $assets | Out-Null
        $zip = Join-Path $assets 'content.zip'
        Add-Type -AssemblyName System.IO.Compression
        $fs = [IO.File]::Create($zip)
        $za = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
        $names = @{}
        foreach ($n in $built.Keys) { $s = $za.CreateEntry($n).Open(); $s.Write($built[$n], 0, $built[$n].Length); $s.Dispose(); $names[$n] = Sha $built[$n] }
        $za.Dispose(); $fs.Dispose()
        $rec = [ordered]@{ issue = 5191; server = 'dev'; key = $key; commit = $head; queued = $Queued; limited = $Limited; files = $names }
        [IO.File]::WriteAllText((Join-Path $assets 'content-build.json'), ($rec | ConvertTo-Json -Depth 4))
        @(@{ tag_name = $Tag; draft = $true; assets = @(
                    @{ name = 'content.zip'; size = (Get-Item $zip).Length; url = '' },
                    @{ name = 'content-build.json'; size = (Get-Item (Join-Path $assets 'content-build.json')).Length; url = '' }) }) |
            ConvertTo-Json -Depth 5 -AsArray | Set-Content -LiteralPath $rels
        return $assets
    }
    function Reset { TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null; TGit $repo @('clean', '--quiet', '-fdx') | Out-Null }
    # The file's sha256, or '' while there is none: the plugin is never
    # committed (#5191), so a clean checkout has none.
    function Now([string]$p) { if (Test-Path -LiteralPath $p) { Sha ([IO.File]::ReadAllBytes($p)) } else { '' } }

    # Main's own draft of the same inputs is not the queue's.
    $null = Plant "content-dev-$key" $false $false
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Output', $out)
    Yes '3 -Queued looks only for the queue''s draft: main''s draft of the same inputs is MISSING to it' ($r.Code -eq 0 -and $r.Out -contains 'MISSING' -and @(Get-Content -LiteralPath $out) -contains 'found=no')
    $dep = Join-Path $tmp 'deployment.json'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Ask', '-DeploymentFile', $dep, '-Output', '')
    $d = if (Test-Path -LiteralPath $dep) { Get-Content -LiteralPath $dep -Raw | ConvertFrom-Json } else { $null }
    Yes '3 -Ask writes a Deployment to Content naming the queued merge, its key and the server' ($r.Code -eq 0 -and $d -and $d.environment -ceq 'Content' -and $d.ref -ceq 'main' -and
        $d.payload.content -ceq $key -and $d.payload.server -ceq 'dev' -and $d.payload.queued -ceq $head -and $d.payload.commit -ceq $head -and $d.description -match 'queued merge')
    '[]' | Set-Content -LiteralPath $rels
    Remove-Item -LiteralPath $dep -Force
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Ask', '-DeploymentFile', $dep, '-Output', '')
    $d = if (Test-Path -LiteralPath $dep) { Get-Content -LiteralPath $dep -Raw | ConvertFrom-Json } else { $null }
    Yes '3 and without -Queued the ask names no queued merge, as main''s always did' ($r.Code -eq 0 -and $d -and $null -eq $d.payload.PSObject.Properties['queued'])

    $assets = Plant $qtag $true $true
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Output', $out)
    Yes '3 with the queue''s draft it says FOUND' ($r.Code -eq 0 -and $r.Out -contains "FOUND $qtag" -and @(Get-Content -LiteralPath $out) -contains 'found=yes')
    $kept = Join-Path $tmp 'kept'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Queued', $head, '-Take', '-Keep', $kept, '-Output', '')
    $esp = Join-Path $repo 'game/content/Thornswood-Content.esp'
    Yes '3 and -Take lays a build made for the queue as the limited account, keeping it for the checks' ($r.Code -eq 0 -and (Now $esp) -eq (Sha $built['game/content/Thornswood-Content.esp']) -and (Test-Path -LiteralPath (Join-Path $kept 'content.zip')))
    Reset
    foreach ($b in @(@('the administrator', $true, $false), @('main, not the queue', $false, $true))) {
        $before = Now $esp
        $assets = Plant $qtag $b[1] $b[2]
        $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Queued', $head, '-Take', '-Output', '')
        Yes ('3 -Take refuses a build its record says ' + $b[0] + ' made, writing nothing') ($r.Code -eq 1 -and $r.Text -match 'is not a queued merge''s build made as the box''s limited account' -and (Now $esp) -eq $before)
        Reset
    }
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', ('a' * 40), '-Output', '')
    Yes '3 -Queued refuses a commit that is not the checkout''s' ($r.Code -eq 1 -and $r.Text -match "is not this checkout's commit $head")
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', 'main; Deploy-Server', '-Output', '')
    Yes '3 and anything that is not a commit' ($r.Code -eq 1 -and $r.Text -match 'is not a commit \(40 hex\)')
    $r = Run @('-Repo', $repo, '-Queued', $head, '-Newest', '-Output', '')
    Yes '3 -Queued goes without -Newest' ($r.Code -eq 1 -and $r.Text -match '-Queued looks for the box''s build of a merge the queue holds')
} catch {
    # A git step that failed: the scratch copy is not this commit, and
    # every check after it would be about something else.
    Yes ('3 stopped: ' + $_.Exception.Message) $false
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
