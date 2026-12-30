<#
  test-5191-content-take.ps1

      pwsh -NoProfile -File .\tests\test-5191-content-take.ps1

  Issue #5191, stage 3: the merge release takes the content plugin and the
  tables from the box's build, which the deploy agent puts on a draft
  Release named by its inputs (scripts\release\Get-ContentBuild.ps1). With
  no network, on a copy of this checkout, with the Releases and their files
  planted:
    1. the key is the one Build-ContentOnBox.ps1 keeps the build by (both
       call Get-ThornswoodContentKey), the same for the same commit and new
       when an input changes;
    2. with no whole draft for the key it says MISSING, and -Ask writes the
       Deployment to Content: main, the key, the server and the commit;
    3. with one it says FOUND, and -Take writes every file over the
       checkout, each the sha256 content-build.json names;
    4. -Take stops, writing nothing, on a file not its sha256, a file the
       record does not name, a file it lacks, a path out of the repository,
       or a record for another key;
    3b. -Newest takes the newest build a run on main kept, whatever its key,
       held to its server, and -Keep keeps what -Take took;
    5. merge-release.yml asks for the build before it releases, takes it
       before any part is built, and starts again on a Content Deployment's
       success, with the release's concurrency on its job, and that run
       releases the merge the box built, every job checking it out (#7050);
    3c. -Newest says SAME KEY or OTHER KEY against this checkout's inputs,
       with same=, key= and commit= for the gate's pick, and -BuildKey
       holds it to a key;
    3d. -Newest -Find names the newest build for actions/download-artifact,
       and in a workflow the script never downloads a build itself (#6359);
    3f. it takes only a build whose run's commit this checkout holds, asking
       GitHub in a shallow checkout, and stops when none is (#7799);
    3g. in a workflow -Find names the build from -Builds, the variable
       CONTENT_DEV_NEWEST, asking GitHub nothing: the newest whose commit
       git says the checkout holds, stopping on an empty or unreadable
       value and in a shallow checkout, and every caller hands it the
       variable over a whole history (#8283);
    3h. a merge the queue holds (#6879): -Queued finds main's draft of its
       key or the queue's own, -Ask names it as queued and says asked=, the
       merge group's pick names queue-content.yml's artifact of that merge
       alone and stops when none comes, lays it held to its own key, and
       stops on the refused.txt a build that never came leaves; a merge that
       changes no content input finds its base's draft and waits like the
       rest (#9629), and a build of its key made of a commit it does not
       hold is laid as its own;
    3i. a merge that changes how the key is made (#11023): queue-content.yml
       keeps key-by.txt, the commit of main's scripts that made the build's
       key, and the pick makes the key again with those scripts, laying the
       build when they make its key and count every input the merge's own
       scripts count, or when it was made of the merge itself, and stopping
       otherwise;
    7. every workflow lays the build with .github/actions/lay-content, which
       has GitHub's download step take it, and none downloads it itself;
    6. the merge release runs the content checks over the build it took, in
       shares, and releases (and keeps it as content-dev) only when they
       pass; the gate's pick lays the newest build and hands it to its
       shares, which hold no token, and the nightly and the named harnesses
       lay it after their checkout; the gate map lays it once, in its job
       "prepare", and its trace's shares and its Linux run lay that one
       (#8060), with no token.

  Writes only under its own folder in TEMP, which it removes. Exit 1 when
  any check fails.
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$script = Join-Path $root 'scripts\release\Get-ContentBuild.ps1'
$pass = 0; $fail = 0
function Check([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
# git in Dir, its output whole, so a single line is the list's first entry
# and not its first letter. A git step that fails stops the harness there
# with a FAIL naming the step, its folder, how it ended and what git said
# (#8700): the scratch tree after a failed clone or checkout is not this
# commit, and every check after it would be about something else.
function TGit([string]$Dir, [string[]]$Words) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $Dir @Words 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
    if ($c -ne 0) { throw ('git ' + ($Words -join ' ') + ' in ' + $Dir + ' ended ' + $c + ': ' + (($o | Where-Object { $_ }) -join ' / ')) }
    return , $o
}
function Sha([byte[]]$B) { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($B)).ToLowerInvariant() }
# The script runs in this process, as pwsh -File would run it: every stream
# as its output, its exit as the code, and a stop it does not catch as code
# 1 with its words (#5191). A pwsh of its own for each of the 64 runs took
# most of the harness's time, and on the Windows runners that put it at and
# past its 300 s clock (the Merge release of 26 Dec 2026, #10285).
function Run([string[]]$Words) {
    $global:LASTEXITCODE = 0
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        # Its words as pwsh -File binds them: -Name value, -Name:value, or a
        # -Name alone, which is a switch.
        $named = @{}; $at = @()
        for ($i = 0; $i -lt $Words.Count; $i++) {
            if ($Words[$i] -match '^-([A-Za-z]\w*)(?::(.*))?$') {
                $name = $Matches[1]; $value = $Matches[2]
                if ($null -ne $value) { $named[$name] = $value }
                elseif ($i + 1 -lt $Words.Count -and -not $Words[$i + 1].StartsWith('-')) { $named[$name] = $Words[++$i] }
                else { $named[$name] = $true }
            } else { $at += $Words[$i] }
        }
        $o = @(& $script @at @named *>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE
    } catch {
        $o = @($o) + @("$_"); $c = 1
    } finally { $ErrorActionPreference = $was }
    return [pscustomobject]@{ Code = $c; Out = $o; Text = ($o -join "`n") }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-5191-take-' + [Guid]::NewGuid().ToString('n').Substring(0, 10))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    # A git step that fails says so where it happens (#8700).
    $why = ''
    try { TGit $tmp @('rev-parse', '--verify', '--quiet', 'no-such-revision-8700') | Out-Null } catch { $why = $_.Exception.Message }
    Check '0 a git step that fails stops with the step, its folder and how it ended' ($why -like "git rev-parse --verify --quiet no-such-revision-8700 in $tmp ended *")

    # A copy of this checkout's files, with a working tree to write over.
    # Its history is the harness's own, two commits of the checkout's tree,
    # so it is whole whatever checkout the harness runs in (#9959): a clone
    # of a shallow checkout is shallow too, holds no parent of its commit,
    # and Get-ContentBuild.ps1 reads a shallow checkout another way. The
    # files come from the checkout's own object store, read in place.
    $repo = Join-Path $tmp 'repo'
    TGit $tmp @('init', '--quiet', $repo) | Out-Null
    $objects = (TGit $root @('rev-parse', '--path-format=absolute', '--git-path', 'objects'))[0]
    [IO.File]::WriteAllText((Join-Path $repo '.git/objects/info/alternates'), $objects + "`n")
    TGit $repo @('config', 'user.name', 'Test') | Out-Null
    TGit $repo @('config', 'user.email', 'test@thornswood.invalid') | Out-Null
    $tree = (TGit $root @('rev-parse', 'HEAD^{tree}'))[0]
    $base = (TGit $repo @('commit-tree', $tree, '-m', 'the checkout before this branch'))[0]
    $head = (TGit $repo @('commit-tree', $tree, '-p', $base, '-m', 'the checkout'))[0]
    TGit $repo @('checkout', '--quiet', '--detach', $head) | Out-Null

    # ------------------------------------------------------------ 1. the key
    . (Join-Path $root 'scripts\mods\ContentPaths.ps1')
    $paths = (Get-ThornswoodContentPaths -Repo $repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
    $key = (Get-ThornswoodContentKey -Repo $repo -Commit $head -Server dev -Paths $paths).Key
    $rels = Join-Path $tmp 'releases.json'
    '[]' | Set-Content -LiteralPath $rels
    $out = Join-Path $tmp 'out.txt'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', $out)
    Check '1 it says the key Get-ThornswoodContentKey gives for the commit' ($r.Code -eq 0 -and $r.Out -contains "KEY $key")
    $box = [IO.File]::ReadAllText((Join-Path $root 'scripts\mods\Build-ContentOnBox.ps1'))
    Check '1 and Build-ContentOnBox.ps1 keeps its build by the same function' ($box -match 'Get-ThornswoodContentKey -Repo \$repo -Commit \$commit -Server \$Server -Paths \$content\.Paths')
    $mainKey = (Get-ThornswoodContentKey -Repo $repo -Commit $head -Server main -Paths $paths).Key
    Check '1 the main server has a key of its own' ($mainKey -ne $key)
    Add-Content -LiteralPath (Join-Path $repo 'layout.json') -Value ' '
    TGit $repo @('commit', '--quiet', '-am', 'an input changes') | Out-Null
    $moved = (TGit $repo @('rev-parse', 'HEAD'))[0]
    $key2 = (Get-ThornswoodContentKey -Repo $repo -Commit $moved -Server dev -Paths $paths).Key
    Check '1 a changed input is a new key' ($key2 -ne $key)
    TGit $repo @('checkout', '--quiet', '--detach', $head) | Out-Null
    $tag = "content-dev-$key"

    # ------------------------------------------------ 2. missing, and -Ask
    Check '2 with no draft it says MISSING and found=no, and ends 0' ($r.Out -contains 'MISSING' -and (Get-Content -LiteralPath $out) -contains 'found=no' -and (Get-Content -LiteralPath $out) -contains "key=$key")
    $dep = Join-Path $tmp 'deployment.json'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Ask', '-DeploymentFile', $dep, '-Output', '')
    $d = if (Test-Path -LiteralPath $dep) { Get-Content -LiteralPath $dep -Raw | ConvertFrom-Json } else { $null }
    Check '2 -Ask writes a Deployment to Content, to main, with the key, the server and the commit' ($r.Code -eq 0 -and $d -and $d.environment -ceq 'Content' -and $d.ref -ceq 'main' -and
        $d.payload.content -ceq $key -and $d.payload.server -ceq 'dev' -and $d.payload.commit -ceq $head -and $d.required_contexts.Count -eq 0 -and $d.auto_merge -eq $false -and $d.production_environment -eq $false)
    # A draft with one of its two files is not whole.
    $half = @(@{ tag_name = $tag; draft = $true; assets = @(@{ name = 'content.zip'; size = 1; url = '' }) })
    $half | ConvertTo-Json -Depth 5 -AsArray | Set-Content -LiteralPath $rels
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', '')
    Check '2 a draft without content-build.json is MISSING' ($r.Out -contains 'MISSING')
    # A published Release by the tag is not the draft.
    @(@{ tag_name = $tag; draft = $false; assets = @(@{ name = 'content.zip'; size = 1; url = '' }, @{ name = 'content-build.json'; size = 1; url = '' }) }) | ConvertTo-Json -Depth 5 -AsArray | Set-Content -LiteralPath $rels
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', '')
    Check '2 and so is a Release that is not a draft' ($r.Out -contains 'MISSING')
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Take', '-Output', '')
    Check '2 -Take with nothing to take stops' ($r.Code -eq 1 -and $r.Text -match 'STOP\. there is no whole draft')

    # ------------------------------------------------------ 3. found, taken
    function Plant([hashtable]$Files, [hashtable]$Names = $null, [string]$K = $key, [string]$Srv = 'dev') {
        $assets = Join-Path $tmp ('assets-' + [Guid]::NewGuid().ToString('n').Substring(0, 6))
        New-Item -ItemType Directory -Path $assets | Out-Null
        $zip = Join-Path $assets 'content.zip'
        Add-Type -AssemblyName System.IO.Compression
        $fs = [IO.File]::Create($zip)
        $za = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
        foreach ($n in ($Files.Keys | Sort-Object)) {
            $s = $za.CreateEntry($n).Open(); $s.Write($Files[$n], 0, $Files[$n].Length); $s.Dispose()
        }
        $za.Dispose(); $fs.Dispose()
        if (-not $Names) { $Names = @{}; foreach ($n in $Files.Keys) { $Names[$n] = Sha $Files[$n] } }
        $rec = [ordered]@{ issue = 5191; server = $Srv; key = $K; commit = $head; built = '2026-11-13T00:00:00Z'; files = $Names }
        [IO.File]::WriteAllText((Join-Path $assets 'content-build.json'), ($rec | ConvertTo-Json -Depth 4))
        @(@{ tag_name = $tag; draft = $true; assets = @(
                    @{ name = 'content.zip'; size = (Get-Item $zip).Length; url = '' },
                    @{ name = 'content-build.json'; size = (Get-Item (Join-Path $assets 'content-build.json')).Length; url = '' }) }) |
            ConvertTo-Json -Depth 5 -AsArray | Set-Content -LiteralPath $rels
        return $assets
    }
    $enc = [Text.Encoding]::UTF8
    $built = @{
        'game/content/Thornswood-Content.esp' = $enc.GetBytes('TES4 built on the box')
        'game/data/last-plugin.recipe'        = $enc.GetBytes('the recipe the box wrote')
        'game/gamemode-tables/NewTable.json'  = $enc.GetBytes('{"new":true}')
    }
    $assets = Plant $built
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', $out)
    Check '3 with a whole draft it says FOUND and found=yes' ($r.Code -eq 0 -and $r.Out -contains "FOUND $tag" -and (Get-Content -LiteralPath $out) -contains 'found=yes')
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Take', '-Output', '')
    $same = @($built.Keys | Where-Object { (Sha ([IO.File]::ReadAllBytes((Join-Path $repo $_)))) -ne (Sha $built[$_]) }).Count -eq 0
    Check '3 -Take writes every file of the build over the checkout' ($r.Code -eq 0 -and $same -and $r.Text -match "TOOK $key FROM $head`: 3 files")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $kept = Join-Path $tmp 'kept'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Take', '-Keep', $kept, '-Output', '')
    Check '3 -Keep keeps the two files it took, byte for byte, for the artifact' ($r.Code -eq 0 -and
        (Sha ([IO.File]::ReadAllBytes((Join-Path $kept 'content.zip')))) -eq (Sha ([IO.File]::ReadAllBytes((Join-Path $assets 'content.zip')))) -and
        (Sha ([IO.File]::ReadAllBytes((Join-Path $kept 'content-build.json')))) -eq (Sha ([IO.File]::ReadAllBytes((Join-Path $assets 'content-build.json')))))
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    Check '3 and keeps no key-by.txt for main''s build' (-not (Test-Path -LiteralPath (Join-Path $kept 'key-by.txt')))
    $keptQ = Join-Path $tmp 'kept-queued'
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Take', '-Commit', $head, '-Queued', $head, '-Keep', $keptQ, '-Output', '')
    $by = if (Test-Path -LiteralPath (Join-Path $keptQ 'key-by.txt')) { (Get-Content -LiteralPath (Join-Path $keptQ 'key-by.txt') -Raw).Trim() } else { '' }
    Check '3 a queued merge''s -Keep keeps key-by.txt too, the commit of the scripts that made the key (#11023)' ($r.Code -eq 0 -and $by -ceq (TGit $root @('rev-parse', 'HEAD'))[0])
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null

    # ------------------------------------------------ 3a. a hotfix's (#9810)
    $mainTag = $tag; $tag = "content-hotfix-dev-$key"
    $assets = Plant $built
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', $out)
    Check '3a a hotfix''s draft is nothing to a merge''s release' ($r.Out -contains 'MISSING' -and (Get-Content -LiteralPath $out -Tail 2) -contains 'found=no')
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $assets, '-Take', '-Hotfix', '-Output', '')
    Check '3a -Hotfix takes it' ($r.Code -eq 0 -and $r.Text -match "TOOK $key FROM $head")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $tag = $mainTag
    $assets = Plant $built
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Hotfix', '-Output', '')
    Check '3a and main''s draft of the same inputs, since a fix that changes none of them has the live build''s' ($r.Code -eq 0 -and $r.Out -contains "FOUND $tag")
    '[]' | Set-Content -LiteralPath $rels
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Ask', '-Hotfix', '-DeploymentFile', $dep, '-Output', '')
    $d = Get-Content -LiteralPath $dep -Raw | ConvertFrom-Json
    Check '3a with neither, -Ask -Hotfix says in the Deployment that the commit is a hotfix''s' ($r.Code -eq 0 -and $d.environment -ceq 'Content' -and $d.payload.commit -ceq $head -and $d.payload.hotfix -eq $true -and $d.payload.content -ceq $key)
    $assets = Plant $built

    # ----------------------------------------------------- 3b. -Newest
    # Whatever its key: a pull request's checkout has inputs of its own.
    # An older build can carry what this checkout's chain no longer writes
    # (#6195: gamemode code); -Newest lays only what the chain writes.
    $newest = @{
        'game/content/Thornswood-Content.esp' = $built['game/content/Thornswood-Content.esp']
        'game/data/last-plugin.recipe'        = $built['game/data/last-plugin.recipe']
        'game/gamemode.js'                    = $enc.GetBytes('old gamemode code')
    }
    # A developer can have a local build. A clean runner starts without one.
    $localProgram = Join-Path $repo 'game/gamemode.js'
    $localBytes = $enc.GetBytes('this checkout''s local gamemode')
    [IO.File]::WriteAllBytes($localProgram, $localBytes)
    $gmBefore = Sha $localBytes
    $other = Plant $newest $null ('a' * 64)
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $other, '-Output', $out)
    $same = @('game/content/Thornswood-Content.esp', 'game/data/last-plugin.recipe' | Where-Object { (Sha ([IO.File]::ReadAllBytes((Join-Path $repo $_)))) -ne (Sha $newest[$_]) }).Count -eq 0
    Check '3 -Newest writes the newest build over the checkout, whatever its key' ($r.Code -eq 0 -and $same -and $r.Text -match "TOOK $('a' * 64) FROM $head`: 2 files")
    Check '3 and only what this checkout''s chain writes, saying what it left' ((Sha ([IO.File]::ReadAllBytes($localProgram))) -eq $gmBefore -and
        $r.Text -match "left 1 file\(s\) of the build that this checkout's chain does not write: game/gamemode\.js")
    $said = @(Get-Content -LiteralPath $out)
    Check '3 and says OTHER KEY when it is not of this checkout''s inputs, with same=no, the build''s key and commit' (
        $r.Text -match "OTHER KEY: this checkout's content inputs are $key" -and $said -contains 'same=no' -and $said -contains "key=$('a' * 64)" -and $said -contains "commit=$head")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    Remove-Item -LiteralPath $out -Force
    Check '3 a clean checkout has no local gamemode' (-not (Test-Path -LiteralPath $localProgram))
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $newest), '-Output', $out)
    Check '3 an older build cannot supply gamemode code to a clean checkout' (-not (Test-Path -LiteralPath $localProgram))
    Check '3 and SAME KEY, same=yes, when it is' ($r.Code -eq 0 -and $r.Text -match 'SAME KEY' -and @(Get-Content -LiteralPath $out) -contains 'same=yes')
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $other, '-BuildKey', $key, '-Output', '')
    Check '3 -BuildKey holds it to that key, writing nothing' ($r.Code -eq 1 -and $r.Text -match "is for dev $('a' * 64), not dev $key" -and -not (Test-Path -LiteralPath (Join-Path $repo 'game\gamemode-tables\NewTable.json')))
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $newest $null $key 'main'), '-Output', '')
    Check '3 -Newest still holds the build to its server' ($r.Code -eq 1 -and $r.Text -match 'is for the main server, not dev')
    $arts = Join-Path $tmp 'artifacts.json'
    @{ artifacts = @(
            @{ id = 1; expired = $false; created_at = '2026-11-15T10:00:00Z'; workflow_run = @{ id = 11; head_branch = 'claude/x' } },
            @{ id = 2; expired = $true; created_at = '2026-11-14T10:00:00Z'; workflow_run = @{ id = 12; head_branch = 'main' } }) } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $arts
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactsFile', $arts, '-Output', '')
    Check '3 -Newest takes only a build kept by a run on main that has not expired' ($r.Code -eq 1 -and $r.Text -match 'no merge release on main has kept a content-dev build yet')
    $r = Run @('-Repo', $repo, '-Newest', '-Take', '-Output', '')
    Check '3 -Newest goes without -Take and -Ask' ($r.Code -eq 1 -and $r.Text -match '-Newest takes the newest build main released')

    $oldSpotPath = 'docs/HUNTING-SPOTS.csv'
    $newSpotPath = 'game/data/HUNTING-SPOTS.csv'
    $spotFile = Join-Path $repo $newSpotPath
    # A build from before #6699 carried the spot tables under docs/. Every
    # build main keeps is newer, so a docs/ path is a file the chain does not
    # write, left like any other, never copied to game/data (#7551).
    $spots = @{ $oldSpotPath = $enc.GetBytes('the older signed build data') }
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $spots), '-Output', '')
    Check '3 -Newest leaves an old docs/ spot path and lays nothing at game/data for it' (
        $r.Code -eq 0 -and -not (Test-Path -LiteralPath $spotFile) -and
        -not (Test-Path -LiteralPath (Join-Path $repo $oldSpotPath)) -and $r.Text -match 'left \d+ file\(s\) of the build')
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $spots[$newSpotPath] = $enc.GetBytes('new location in the build')
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $spots), '-Output', '')
    Check '3 -Newest lays the spot table at game/data' (
        $r.Code -eq 0 -and (Sha ([IO.File]::ReadAllBytes($spotFile))) -ceq (Sha $spots[$newSpotPath]))
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $badSpot = @{ $oldSpotPath = ('0' * 64); $newSpotPath = (Sha $spots[$newSpotPath]) }
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $spots $badSpot), '-Output', '')
    Check '3 -Newest refuses a wrong hash before laying either spot file' (
        $r.Code -eq 1 -and $r.Text -match 'is not the sha256' -and -not (Test-Path -LiteralPath $spotFile))
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null

    # 3d. In a workflow GitHub's download step takes the build (#6359):
    # -Find names it, and the script's own download refuses.
    @{ artifacts = @(
            @{ id = 7; expired = $false; created_at = '2026-11-16T07:21:06Z'; workflow_run = @{ id = 70; head_branch = 'main' } },
            @{ id = 8; expired = $false; created_at = '2026-11-16T09:00:00Z'; workflow_run = @{ id = 80; head_branch = 'claude/x' } },
            @{ id = 6; expired = $false; created_at = '2026-11-15T07:21:06Z'; workflow_run = @{ id = 60; head_branch = 'main' } }) } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $arts
    # The runs GitHub answers for them (#6420): each kept by merge-release.yml
    # of this repository on main.
    $runs = Join-Path $tmp 'runs.json'
    $checkoutSha = $head  # MergeRun's -Head names a repository, and PowerShell names are not case-sensitive
    function MergeRun([long]$Id, [string]$Path = '.github/workflows/merge-release.yml', [string]$Event = 'push', [string]$Branch = 'main', [string]$Head = 'ThornswoodRP/Thornswood', [string]$Sha = $checkoutSha) {
        return @{ id = $Id; path = $Path; event = $Event; head_branch = $Branch; head_sha = $Sha; repository = @{ full_name = 'ThornswoodRP/Thornswood' }; head_repository = @{ full_name = $Head } }
    }
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 70), (MergeRun 80), (MergeRun 60 -Event 'deployment_status')) | Set-Content -LiteralPath $runs
    $out = Join-Path $tmp 'find-output.txt'
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    $said = if (Test-Path -LiteralPath $out) { @(Get-Content -LiteralPath $out) } else { @() }
    Check '3d -Newest -Find names the newest build main kept, for actions/download-artifact, and lays nothing' (
        $r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 7 of run 70' -and $said -ccontains 'artifact=7' -and $said -ccontains 'run=70' -and -not (Test-Path -LiteralPath (Join-Path $repo 'temp/content-laid.json')))
    $r = Run @('-Repo', $repo, '-Find', '-ArtifactsFile', $arts, '-Output', '')
    Check '3d -Find goes with -Newest alone' ($r.Code -eq 1 -and $r.Text -match '-Find goes with -Newest alone')

    $was = $env:GITHUB_ACTIONS
    try {
        $env:GITHUB_ACTIONS = 'true'
        $r = Run @('-Repo', $repo, '-Newest', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', '')
    } finally { $env:GITHUB_ACTIONS = $was }
    Check '3d in a workflow the script does not download a build itself, and names the action that does' ($r.Code -eq 1 -and $r.Text -match 'comes down through actions/download-artifact, not this script: lay it with the action \.github/actions/lay-content')

    # 3e. Whose build (#6420): an artifact's record names only its run and
    # branch. Newer ones on a branch named main, kept by a fork's run, by
    # another workflow, by a pull request event or by another repository,
    # are passed over, each said with why, and the newest merge release's
    # is taken.
    @{ artifacts = @(
            @{ id = 7; expired = $false; created_at = '2026-11-16T07:21:06Z'; workflow_run = @{ id = 70; head_branch = 'main' } },
            @{ id = 91; expired = $false; created_at = '2026-11-17T09:00:00Z'; workflow_run = @{ id = 910; head_branch = 'main' } },
            @{ id = 92; expired = $false; created_at = '2026-11-17T09:01:00Z'; workflow_run = @{ id = 920; head_branch = 'main' } },
            @{ id = 93; expired = $false; created_at = '2026-11-17T09:02:00Z'; workflow_run = @{ id = 930; head_branch = 'main' } },
            @{ id = 94; expired = $false; created_at = '2026-11-17T09:03:00Z'; workflow_run = @{ id = 940; head_branch = 'main' } }) } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $arts
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 70), (MergeRun 910 -Head 'someone/Thornswood' -Event 'pull_request'),
        (MergeRun 920 -Path '.github/workflows/build-pr.yml'), (MergeRun 930 -Event 'workflow_run'), (MergeRun 940 -Head 'someone/Thornswood')) |
        Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    $said = if (Test-Path -LiteralPath $out) { @(Get-Content -LiteralPath $out) } else { @() }
    Check '3e -Newest takes the newest build merge-release.yml of this repository kept on main, not a newer one any other run kept' (
        $r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 7 of run 70' -and $said -ccontains 'artifact=7' -and $said -ccontains 'run=70')
    Check '3e and says each it passed over, with why' (
        $r.Text -match 'Passed over artifact 94 of run 940: it is a run of someone/Thornswood in ThornswoodRP/Thornswood' -and
        $r.Text -match 'Passed over artifact 93 of run 930: it ran on workflow_run, not a push' -and
        $r.Text -match 'Passed over artifact 92 of run 920: it is \.github/workflows/build-pr\.yml, not \.github/workflows/merge-release\.yml' -and
        $r.Text -match 'Passed over artifact 91 of run 910: it ran on pull_request')
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 70 -Head 'someone/Thornswood'), (MergeRun 910 -Event 'pull_request'), (MergeRun 920 -Path '.github/workflows/build-pr.yml'),
        (MergeRun 930 -Event 'workflow_run'), (MergeRun 940 -Branch 'main-copy')) | Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    Check '3e with none kept by a merge release of this repository, it names none and stops' (
        $r.Code -eq 1 -and $r.Text -match 'no content-dev build on main was kept by \.github/workflows/merge-release\.yml of ThornswoodRP/Thornswood' -and
        $r.Text -match 'run 940: it ran on main-copy, not main' -and -not (Test-Path -LiteralPath $out))

    # 3f. In this checkout's history (#7799): a build is read with the
    # checkout, so one whose run's commit the checkout does not hold (a
    # re-run of an older merge, a branch cut before main's newest build) is
    # passed over for the newest one it does hold.
    $parent = (TGit $repo @('rev-parse', 'HEAD~1'))[0]
    TGit $repo @('commit', '--quiet', '--allow-empty', '-m', 'main moves on after this branch') | Out-Null
    $later = (TGit $repo @('rev-parse', 'HEAD'))[0]
    TGit $repo @('checkout', '--quiet', '--detach', $head) | Out-Null
    @{ artifacts = @(
            @{ id = 21; expired = $false; created_at = '2026-11-30T03:18:00Z'; workflow_run = @{ id = 210; head_branch = 'main' } },
            @{ id = 20; expired = $false; created_at = '2026-11-29T20:45:00Z'; workflow_run = @{ id = 200; head_branch = 'main' } },
            @{ id = 19; expired = $false; created_at = '2026-11-29T10:00:00Z'; workflow_run = @{ id = 190; head_branch = 'main' } }) } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $arts
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 210 -Sha $later), (MergeRun 200 -Sha $parent), (MergeRun 190 -Sha $parent)) | Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    $said = if (Test-Path -LiteralPath $out) { @(Get-Content -LiteralPath $out) } else { @() }
    Check '3f -Newest passes over a newer build of a commit this checkout does not hold, and takes the newest it holds' (
        $r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 20 of run 200' -and $said -ccontains 'artifact=20' -and
        $r.Text -match ('Passed over artifact 21 of run 210: its commit ' + $later.Substring(0, 10) + ' is not in the history of this checkout''s ' + $head.Substring(0, 10)))
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 210 -Sha $later), (MergeRun 200 -Sha $head), (MergeRun 190 -Sha $parent)) | Set-Content -LiteralPath $runs
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', '')
    Check '3f a build of the checkout''s own commit is in its history' ($r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 20 of run 200')
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 210 -Sha $later), (MergeRun 200 -Sha $later), (MergeRun 190 -Sha ('0' * 39))) | Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    Check '3f with none it holds, it stops, names none and says to merge main in' (
        $r.Code -eq 1 -and $r.Text -match 'every content-dev build a merge release kept is of a commit this checkout''s \w{10} does not hold \(2 passed over for that\).*merge main into the branch' -and
        $r.Text -match 'run 190: GitHub names no commit for its run' -and -not (Test-Path -LiteralPath $out))
    # A shallow checkout (the gate's pick) holds neither commit, so GitHub
    # compares them: a stand-in gh, first on the path, answers by commit and
    # writes down what it was asked.
    $ghDir = Join-Path $tmp 'gh-stand-in'
    New-Item -ItemType Directory -Path $ghDir | Out-Null
    [IO.File]::WriteAllText((Join-Path $ghDir 'gh.ps1'), @'
Add-Content -LiteralPath $env:TS_5191_GH_SAID -Value ($args -join ' ')
if ([string]$args[1] -cmatch '^repos/ThornswoodRP/Thornswood/compare/([0-9a-f]{40})\.\.\.([0-9a-f]{40})\?per_page=1$') {
    $answers = [IO.File]::ReadAllText($env:TS_5191_GH_COMPARE) | ConvertFrom-Json -AsHashtable
    if ($answers.ContainsKey($Matches[1])) { $answers[$Matches[1]]; exit 0 }
}
exit 1
'@)
    $ghSaid = Join-Path $tmp 'gh-said.txt'
    $wasPath = $env:PATH
    $env:PATH = $ghDir + [IO.Path]::PathSeparator + $env:PATH
    $env:TS_5191_GH_SAID = $ghSaid
    $shallow = Join-Path $tmp 'shallow'
    TGit $tmp @('clone', '--quiet', '--depth', '1', '--no-checkout', ('file://' + $repo.Replace('\', '/')), $shallow) | Out-Null
    TGit $shallow @('fetch', '--quiet', '--depth', '1', 'origin', $head) | Out-Null
    TGit $shallow @('checkout', '--quiet', '--detach', $head) | Out-Null
    $cmp = Join-Path $tmp 'compare.json'
    $env:TS_5191_GH_COMPARE = $cmp
    @{ $later = 'behind'; $parent = 'ahead' } | ConvertTo-Json | Set-Content -LiteralPath $cmp
    ConvertTo-Json -Depth 5 -InputObject @((MergeRun 210 -Sha $later), (MergeRun 200 -Sha $parent), (MergeRun 190 -Sha $parent)) | Set-Content -LiteralPath $runs
    $r = Run @('-Repo', $shallow, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', '')
    Check '3f in a shallow checkout GitHub''s comparison decides: behind is passed over, ahead is taken' (
        (TGit $shallow @('rev-parse', '--is-shallow-repository'))[0] -ceq 'true' -and
        $r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 20 of run 200' -and $r.Text -match 'Passed over artifact 21 of run 210: .*\(GitHub compares them: behind\)')
    $asked = if (Test-Path -LiteralPath $ghSaid) { @(Get-Content -LiteralPath $ghSaid) } else { @() }
    Check '3f it asks GitHub to compare each run''s whole commit with the checkout''s, for the status alone' (
        $asked.Count -eq 2 -and $asked[0] -ceq "api repos/ThornswoodRP/Thornswood/compare/$later...$($head)?per_page=1 --jq .status" -and
        $asked[1] -ceq "api repos/ThornswoodRP/Thornswood/compare/$parent...$($head)?per_page=1 --jq .status")
    @{ $later = 'diverged'; $parent = 'identical' } | ConvertTo-Json | Set-Content -LiteralPath $cmp
    $r = Run @('-Repo', $shallow, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', '')
    Check '3f and so are diverged and identical' ($r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 20 of run 200' -and $r.Text -match 'run 210: .*\(GitHub compares them: diverged\)')
    '{}' | Set-Content -LiteralPath $cmp
    $r = Run @('-Repo', $shallow, '-Newest', '-Find', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', '')
    Check '3f a comparison GitHub does not answer stops, naming both commits' ($r.Code -eq 1 -and $r.Text -match "GitHub did not compare commit $later with this checkout's $head")

    # 3g. Named, not listed (#8283): -Find takes -Builds, the list
    # CONTENT_DEV_NEWEST holds, and asks GitHub nothing. The stand-in gh is
    # still first on the path and writes down any call.
    Remove-Item -LiteralPath $ghSaid -Force -ErrorAction SilentlyContinue
    function Named([object[]]$Entries) { return (ConvertTo-Json -InputObject @($Entries | ForEach-Object { [ordered]@{ artifact = $_[0]; run = $_[1]; commit = $_[2] } }) -Compress -Depth 3) }
    $builds = Named @(@(31, 310, $later), @(30, 300, $parent), @(29, 290, $parent))
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', $builds, '-Output', $out)
    $said = if (Test-Path -LiteralPath $out) { @(Get-Content -LiteralPath $out) } else { @() }
    Check '3g -Find -Builds passes over a named build of a commit this checkout does not hold, and names the newest it holds' (
        $r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 30 of run 300' -and $said -ccontains 'artifact=30' -and $said -ccontains 'run=300' -and
        $r.Text -match ('Passed over artifact 31 of run 310: its commit ' + $later.Substring(0, 10) + ' is not in the history of this checkout''s ' + $head.Substring(0, 10)))
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', (Named @(@(32, 320, $head), @(31, 310, $later))), '-Output', '')
    Check '3g the newest named build, of the checkout''s own commit, is taken' ($r.Code -eq 0 -and $r.Text -match 'NEWEST artifact 32 of run 320' -and $r.Text -notmatch 'Passed over')
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', (Named @(@(31, 310, $later), @(28, 280, ('f' * 40)))), '-Output', $out)
    Check '3g a commit git does not know is not held, and with none held it stops and says to merge main in' (
        $r.Code -eq 1 -and $r.Text -match 'every content-dev build CONTENT_DEV_NEWEST names is of a commit this checkout''s \w{10} does not hold \(2 passed over for that\).*merge main into the branch' -and
        $r.Text -match 'Passed over artifact 28 of run 280: its commit ffffffffff is not in the history')
    $asked = if (Test-Path -LiteralPath $ghSaid) { @(Get-Content -LiteralPath $ghSaid) } else { @() }
    Check '3g and none of it asks GitHub anything' ($asked.Count -eq 0)
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', '', '-Output', '')
    Check '3g an empty variable stops and says no release has named a build' ($r.Code -eq 1 -and $r.Text -match 'CONTENT_DEV_NEWEST names no build yet')
    foreach ($v in @('{"artifact":7,"run":70}', '[]', 'not json')) {
        $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', $v, '-Output', '')
        Check "3g a value that is no list of builds stops: $v" ($r.Code -eq 1 -and $r.Text -match '-Builds is not a list of builds')
    }
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', '[{"artifact":7,"run":70}]', '-Output', '')
    Check '3g an entry with no commit stops' ($r.Code -eq 1 -and $r.Text -match 'holds an entry that is not an artifact, a run and a commit')
    $r = Run @('-Repo', $shallow, '-Newest', '-Find', '-Builds', $builds, '-Output', '')
    Check '3g in a shallow checkout it stops and says to check out the whole history, asking GitHub nothing' (
        $r.Code -eq 1 -and $r.Text -match 'this checkout is shallow.*fetch-depth: 0' -and -not (Test-Path -LiteralPath $ghSaid))
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Builds', $builds, '-ArtifactsFile', $arts, '-Output', '')
    Check '3g -Builds and a test''s -ArtifactsFile do not go together' ($r.Code -eq 1 -and $r.Text -match '-Find takes -Builds, or for a test -ArtifactsFile, not both')
    $env:PATH = $wasPath
    Remove-Item Env:TS_5191_GH_SAID, Env:TS_5191_GH_COMPARE -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $shallow -Recurse -Force -ErrorAction SilentlyContinue
    $role = [IO.File]::ReadAllText((Join-Path $root 'scripts\dev\Check-MerchantRoleCandidate.py'))
    Check '3f the role check that reads the build''s commit against the checkout still asks git that it holds it' ($role -match "git\('merge-base', '--is-ancestor', commit, 'HEAD'\)")

    # 3h. A merge the queue holds (#6879): its build is main's draft of its
    # key or the queue's own, -Ask names the merge as queued, the merge
    # group finds queue-content.yml's artifact of that merge and lays it
    # held to its own key, and a refusal stops the lay with its words.
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', 'not-a-commit', '-Output', '')
    Check '3h -Queued takes a whole commit and nothing else' ($r.Code -eq 1 -and $r.Text -match "-Queued names the queued merge's commit, 40 hex")
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Commit', $head, '-Queued', $parent, '-Output', '')
    Check '3h -Queued must be the commit read: the build is of the merge itself' ($r.Code -eq 1 -and $r.Text -match "-Queued $parent is the queued merge, and -Commit names $head")
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Kept', 'x', '-Output', '')
    Check '3h -Queued goes without -Kept' ($r.Code -eq 1 -and $r.Text -match '-Queued finds, asks for or takes the draft of a queued merge')
    function QRel([string]$T) { ConvertTo-Json -Depth 5 -AsArray -InputObject @(@{ tag_name = $T; draft = $true; assets = @(@{ name = 'content.zip'; size = 1; url = '' }, @{ name = 'content-build.json'; size = 1; url = '' }) }) | Set-Content -LiteralPath $rels }
    '[]' | Set-Content -LiteralPath $rels
    Remove-Item -LiteralPath $dep -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Ask', '-DeploymentFile', $dep, '-Output', '')
    $d = if (Test-Path -LiteralPath $dep) { Get-Content -LiteralPath $dep -Raw | ConvertFrom-Json } else { $null }
    Check '3h -Queued -Ask names the merge as queued in the Deployment, to main, with its key' ($r.Code -eq 0 -and $d -and $d.ref -ceq 'main' -and $d.environment -ceq 'Content' -and
        $d.payload.content -ceq $key -and $d.payload.commit -ceq $head -and $d.payload.queued -ceq $head -and $d.description -match 'queued merge')
    QRel "content-queue-dev-$key"
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Output', '')
    Check '3h a queue''s draft is not main''s: without -Queued it is MISSING' ($r.Out -contains 'MISSING')
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Output', '')
    Check '3h with -Queued the queue''s draft of the key is FOUND' ($r.Code -eq 0 -and $r.Out -contains "FOUND content-queue-dev-$key")
    QRel "content-dev-$key"
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Output', '')
    Check '3h and so is main''s draft of the same key: the same inputs make the same build' ($r.Code -eq 0 -and $r.Out -contains "FOUND content-dev-$key")
    QRel "content-queue-dev-$('e' * 64)"
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Output', '')
    Check '3h a queue''s draft of another key is MISSING' ($r.Out -contains 'MISSING')
    # -Ask says the Deployment's id for Wait-Deployment.ps1: a stand-in gh
    # answers the POST.
    $askDir = Join-Path $tmp 'gh-ask'
    New-Item -ItemType Directory -Path $askDir | Out-Null
    [IO.File]::WriteAllText((Join-Path $askDir 'gh.ps1'), @'
if ($args[0] -ceq 'api' -and $args[1] -ceq '--method' -and $args[2] -ceq 'POST' -and $args[3] -ceq 'repos/ThornswoodRP/Thornswood/deployments') { '4242'; exit 0 }
exit 1
'@)
    $wasPath = $env:PATH
    try {
        $env:PATH = $askDir + [IO.Path]::PathSeparator + $env:PATH
        Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
        '[]' | Set-Content -LiteralPath $rels
        $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Queued', $head, '-Ask', '-Output', $out)
    } finally { $env:PATH = $wasPath }
    Check '3h -Ask writes asked=<the Deployment''s id> to -Output' ($r.Code -eq 0 -and $r.Text -match 'ASKED deployment 4242' -and @(Get-Content -LiteralPath $out) -ccontains 'asked=4242')
    '[]' | Set-Content -LiteralPath $rels

    # A merge that changes no content input (#9629) has its base's key: the
    # draft its base's build is on is its own, so nothing new is asked for.
    $note = Join-Path $repo 'a-note-no-content-reads.txt'
    Set-Content -LiteralPath $note -Value 'a change no content script reads'
    TGit $repo @('add', '--', 'a-note-no-content-reads.txt') | Out-Null
    TGit $repo @('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'no content input') | Out-Null
    $plain = (TGit $repo @('rev-parse', 'HEAD'))[0]
    QRel "content-queue-dev-$key"
    Remove-Item -LiteralPath $dep -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-Commit', $plain, '-Queued', $plain, '-Ask', '-DeploymentFile', $dep, '-Output', '')
    Check '3h a merge that changes no content input finds its base''s build and asks for none' (
        $r.Code -eq 0 -and $r.Out -contains "FOUND content-queue-dev-$key" -and -not (Test-Path -LiteralPath $dep))
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    '[]' | Set-Content -LiteralPath $rels

    # The merge group's pick: queue-content.yml's artifact of this merge,
    # kept from the queue run's request on main, and no other.
    function QueueRun([long]$Id, [string]$Path = '.github/workflows/queue-content.yml', [string]$Event = 'workflow_run', [string]$Branch = 'main', [string]$Head = 'ThornswoodRP/Thornswood') {
        return @{ id = $Id; path = $Path; event = $Event; head_branch = $Branch; head_sha = $checkoutSha; repository = @{ full_name = 'ThornswoodRP/Thornswood' }; head_repository = @{ full_name = $Head } }
    }
    $qn = "content-queue-dev-$head"
    @{ artifacts = @(
            @{ id = 34; name = $qn; expired = $false; created_at = '2026-12-22T03:04:00Z'; workflow_run = @{ id = 340; head_branch = 'main' } },
            @{ id = 33; name = $qn; expired = $false; created_at = '2026-12-22T03:03:00Z'; workflow_run = @{ id = 330; head_branch = 'main' } },
            @{ id = 32; name = "content-queue-dev-$parent"; expired = $false; created_at = '2026-12-22T03:02:00Z'; workflow_run = @{ id = 320; head_branch = 'main' } },
            @{ id = 31; name = $qn; expired = $false; created_at = '2026-12-22T03:01:00Z'; workflow_run = @{ id = 310; head_branch = 'main' } },
            @{ id = 30; name = $qn; expired = $true; created_at = '2026-12-22T03:05:00Z'; workflow_run = @{ id = 300; head_branch = 'main' } }) } |
        ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $arts
    ConvertTo-Json -Depth 5 -InputObject @((QueueRun 340 -Path '.github/workflows/build-pr.yml'), (QueueRun 330 -Event 'push'), (QueueRun 320), (QueueRun 310), (QueueRun 300)) | Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Queued', $head, '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    $said = if (Test-Path -LiteralPath $out) { @(Get-Content -LiteralPath $out) } else { @() }
    Check '3h -Newest -Find -Queued names queue-content.yml''s artifact of this merge, kept on main from the queue run''s request' (
        $r.Code -eq 0 -and $r.Text -match 'QUEUED artifact 31 of run 310' -and $said -ccontains 'artifact=31' -and $said -ccontains 'run=310')
    Check '3h and passes over another workflow''s and another event''s, saying why' (
        $r.Text -match 'Passed over artifact 34 of run 340: it is \.github/workflows/build-pr\.yml, not \.github/workflows/queue-content\.yml' -and
        $r.Text -match 'Passed over artifact 33 of run 330: it ran on push, not the queue run''s request' -and $r.Text -notmatch 'artifact 32 |artifact 30 ')
    ConvertTo-Json -Depth 5 -InputObject @((QueueRun 340 -Head 'someone/Thornswood'), (QueueRun 330 -Branch 'claude/x'), (QueueRun 320), (QueueRun 310 -Path '.github/workflows/merge-release.yml'), (QueueRun 300)) | Set-Content -LiteralPath $runs
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-Find', '-Queued', $head, '-Minutes', '0', '-ArtifactsFile', $arts, '-RunsFile', $runs, '-GitHubRepo', 'ThornswoodRP/Thornswood', '-Output', $out)
    Check '3h with none after -Minutes it stops, names none, and the merge group fails' (
        $r.Code -eq 1 -and $r.Text -match "no content-queue-dev-$head after 0 minute\(s\)" -and $r.Text -match 'run 330: it ran on claude/x, not main' -and
        $r.Text -match 'run 340: it is a run of someone/Thornswood' -and -not (Test-Path -LiteralPath $out))

    # Laid held to this checkout's own key, before anything is written.
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $newest), '-Queued', $head, '-Output', $out)
    Check '3h -Newest -ArtifactDir -Queued lays the merge''s build when it is of the checkout''s own inputs' ($r.Code -eq 0 -and $r.Text -match 'SAME KEY')
    $laidAt = Join-Path $repo 'temp/content-laid.json'
    Check '3h a build of a commit the merge holds is laid under that commit' ((Get-Content -LiteralPath $laidAt -Raw | ConvertFrom-Json).commit -ceq $head)
    # The same key, built for a merge group the queue has since made again:
    # its commit is in no history this checkout has.
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $gone = 'c' * 40
    $goneDir = Plant $newest
    $goneRec = Get-Content -LiteralPath (Join-Path $goneDir 'content-build.json') -Raw | ConvertFrom-Json
    $goneRec.commit = $gone
    [IO.File]::WriteAllText((Join-Path $goneDir 'content-build.json'), ($goneRec | ConvertTo-Json -Depth 4))
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $goneDir, '-Queued', $head, '-Output', $out)
    Check '3h a build of the merge''s own inputs made of a commit it does not hold is laid as the merge''s, and says so' (
        $r.Code -eq 0 -and $r.Text -match "made of $gone, which this checkout does not hold" -and
        (Get-Content -LiteralPath $laidAt -Raw | ConvertFrom-Json).commit -ceq $head -and @(Get-Content -LiteralPath $out) -ccontains "commit=$head")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $other, '-Queued', $head, '-Output', '')
    Check '3h and stops, writing nothing, on a build of other inputs' ($r.Code -eq 1 -and $r.Text -match "is for dev $('a' * 64), not dev $key" -and -not (Test-Path -LiteralPath (Join-Path $repo 'game/content/Thornswood-Content.esp')))
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $newest), '-Queued', $parent, '-Output', '')
    Check '3h and on a merge that is not this checkout' ($r.Code -eq 1 -and $r.Text -match "-Queued $parent is the queued merge, and this checkout is $head")
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $newest), '-Queued', $head, '-BuildKey', $key, '-Output', '')
    Check '3h -Newest -Queued holds the key itself, so it goes without -BuildKey' ($r.Code -eq 1 -and $r.Text -match 'goes without -BuildKey')
    $refusedDir = Plant $newest
    Set-Content -LiteralPath (Join-Path $refusedDir 'refused.txt') -Value "No content build of the queued merge $($head): the box's build (Deployment 4242) failed."
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $refusedDir, '-Queued', $head, '-Output', '')
    Check '3h a refused.txt stops the lay with its words, writing nothing' (
        $r.Code -eq 1 -and $r.Text -match "STOP\. No content build of the queued merge $head`: the box's build \(Deployment 4242\) failed\." -and -not (Test-Path -LiteralPath (Join-Path $repo 'game/content/Thornswood-Content.esp')))
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null

    # A merge that changes how the key is made (#11023): queue-content.yml and
    # the box make the key with main's scripts, named in key-by.txt, so the
    # pick makes it again with those, not with the merge's own.
    $lib = [IO.File]::ReadAllText((Join-Path $root 'scripts/mods/ContentPaths.ps1'))
    # The base list ContentPaths.ps1 starts from, as it is written there.
    $m = [regex]::Match($lib, "foreach \(\`$p in (@\((?:'[^']+'(?:, )?)+\))\) \{ \`$paths\.Add\(\`$p\) \}")
    $baseList = $m.Groups[1].Value
    $bases = @([regex]::Matches($baseList, "'([^']+)'") | ForEach-Object { $_.Groups[1].Value })
    Check '3i the stand-in finds the base list it changes' ($m.Success -and $bases -ccontains 'game/data')
    function ListOf([string[]]$Names) { return '@(' + (($Names | ForEach-Object { "'$_'" }) -join ', ') + ')' }
    function MainScripts([string]$List, [string]$Why) {
        TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
        [IO.File]::WriteAllText((Join-Path $repo 'scripts/mods/ContentPaths.ps1'), $lib.Replace($baseList, $List))
        TGit $repo @('add', 'scripts/mods/ContentPaths.ps1') | Out-Null
        TGit $repo @('commit', '--quiet', '-m', $Why) | Out-Null
        $c = (TGit $repo @('rev-parse', 'HEAD'))[0]
        TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
        $at = Join-Path $tmp ('by-' + $c.Substring(0, 8))
        foreach ($f in 'scripts/mods/ContentPaths.ps1', 'scripts/mods/CreationPlugins.ps1', 'scripts/release/RecordShape.ps1') {
            $to = Join-Path $at $f
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
            [IO.File]::WriteAllText($to, (TGit $repo @('show', ($c + ':' + $f))) -join "`n")
        }
        $k = @(& pwsh -NoProfile -NonInteractive -Command ('. ''{0}''; $c = Get-ThornswoodContentPaths -Repo ''{1}'' -Tool ''scripts/mods/Add-ContentRecords.py''; (Get-ThornswoodContentKey -Repo ''{1}'' -Commit {2} -Server dev -Paths $c.Paths).Key' -f (Join-Path $at 'scripts/mods/ContentPaths.ps1'), $repo, $head))[-1]
        return [pscustomobject]@{ Commit = $c; Key = "$k".Trim() }
    }
    function ByDir([string]$K, [string]$By, [string]$Of = $head) {
        $d = Plant $newest -K $K
        $rec = Get-Content -LiteralPath (Join-Path $d 'content-build.json') -Raw | ConvertFrom-Json
        $rec.commit = $Of
        [IO.File]::WriteAllText((Join-Path $d 'content-build.json'), ($rec | ConvertTo-Json -Depth 4))
        [IO.File]::WriteAllText((Join-Path $d 'key-by.txt'), $By + "`n")
        return $d
    }
    # Main counts all of docs, which this merge counts by name.
    $wide = MainScripts (ListOf ($bases + 'docs')) 'main counts all of docs'
    Check '3i the stand-in for main makes another key of the merge' ($wide.Key -cmatch '^[0-9a-f]{64}$' -and $wide.Key -cne $key)
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir $wide.Key $wide.Commit $gone), '-Queued', $head, '-Output', $out)
    Check '3i a build held to the key main''s scripts make of the merge is laid, when those count every input the merge''s count' (
        $r.Code -eq 0 -and $r.Text -match "KEY BY $($wide.Commit)" -and $r.Text -match 'SAME KEY' -and @(Get-Content -LiteralPath $out) -ccontains "key=$($wide.Key)")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir $key $wide.Commit), '-Queued', $head, '-Output', '')
    Check '3i and a build of the merge''s own key is laid as before, key-by.txt or not' ($r.Code -eq 0 -and $r.Text -match 'SAME KEY' -and $r.Text -notmatch 'KEY BY')
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir ('a' * 64) $wide.Commit), '-Queued', $head, '-Output', '')
    Check '3i and a build of neither key stops, writing nothing' ($r.Code -eq 1 -and $r.Text -match "is for dev $('a' * 64), not dev $key" -and -not (Test-Path -LiteralPath (Join-Path $repo 'game/content/Thornswood-Content.esp')))
    # Main counts less than the merge: game/data only by name.
    $narrow = MainScripts (ListOf @($bases | Where-Object { $_ -cne 'game/data' })) 'main counts less'
    Check '3i a stand-in for main that counts less makes another key again' ($narrow.Key -cmatch '^[0-9a-f]{64}$' -and $narrow.Key -cne $key -and $narrow.Key -cne $wide.Key)
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir $narrow.Key $narrow.Commit $gone), '-Queued', $head, '-Output', '')
    Check '3i a build of another commit held only to fewer inputs than the merge counts stops, naming them' (
        $r.Code -eq 1 -and $r.Text -match 'this merge''s own scripts count inputs those do not: .*game/data' -and -not (Test-Path -LiteralPath (Join-Path $repo 'game/content/Thornswood-Content.esp')))
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir $narrow.Key $narrow.Commit $head), '-Queued', $head, '-Output', '')
    Check '3i but a build made of the merge itself is the merge''s, whichever scripts keyed it' ($r.Code -eq 0 -and $r.Text -match 'a build of this merge itself')
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (ByDir $wide.Key ('d' * 40)), '-Queued', $head, '-Output', '')
    Check '3i scripts of a commit the checkout does not hold stop the lay' ($r.Code -eq 1 -and $r.Text -match "made by the scripts of $('d' * 40), which this checkout does not hold")
    TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null
    TGit $repo @('clean', '--quiet', '-fdx') | Out-Null

    # The workflows (#6879).
    $qc = ([IO.File]::ReadAllText((Join-Path $root '.github/workflows/queue-content.yml')) -replace "`r`n", "`n")
    Check '3h queue-content.yml starts when the queue''s run of build-pr.yml is asked for, and builds only a queue branch of this repository' (
        $qc -match "(?s)on:\s+workflow_run:\s+workflows: \['Build check \(pull requests\)'\]\s+types: \[requested\]" -and
        $qc -match "github\.event\.workflow_run\.event == 'merge_group'" -and $qc -match 'workflow_run\.head_repository\.full_name == github\.repository' -and
        $qc -match "startsWith\(github\.event\.workflow_run\.head_branch, 'gh-readonly-queue/main/'\)")
    Check '3h it reads the merge as data with no token kept, asks with -Queued, waits on the Deployment, and keeps content-queue-dev-<merge> even when refused' (
        $qc -match '(?s)ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}\s+path: queued\s+persist-credentials: false' -and
        $qc -match 'Get-ContentBuild\.ps1 -Server dev -Repo \$merge -Commit \$env:QUEUED -Queued \$env:QUEUED -Ask' -and $qc -match 'Wait-Deployment\.ps1 ' -and
        $qc -match 'Get-ContentBuild\.ps1 -Server dev -Repo \$merge -Commit \$env:QUEUED -Queued \$env:QUEUED -Take -Keep' -and $qc -match 'refused\.txt' -and
        $qc -match '(?s)if: \$\{\{ always\(\) \}\}\s+uses: actions/upload-artifact@[0-9a-f]{40}.*?name: content-queue-dev-\$\{\{ github\.event\.workflow_run\.head_sha \}\}')
    Check '3h it never runs the merge''s own scripts' ($qc -notmatch '\./queued/|queued/scripts|\$merge/scripts|Join-Path \$merge .scripts')
    foreach ($f in 'build.yml', 'build-pr.yml') {
        $b = ([IO.File]::ReadAllText((Join-Path $root ".github/workflows/$f")) -replace "`r`n", "`n")
        Check "3h $f`: in a merge group whose inputs are not the newest build's, the pick lays the box's build of the merge itself with the action, and the gate reads that" (
            $b -match "(?s)- name: Lay the box's build of this merge\s+id: queued\s+if: \$\{\{ github\.event_name == 'merge_group' && steps\.content\.outputs\.same != 'yes' \}\}\s+uses: \./\.github/actions/lay-content\s+with:\s+queued: \$\{\{ github\.sha \}\}" -and
            $b -match 'CONTENT_SAME: \$\{\{ steps\.queued\.outputs\.same \|\| steps\.content\.outputs\.same \}\}')
    }

    # ------------------------------------------------------- 4. refusals
    # The plugin is built, never committed (#5191): a checkout has none until
    # a build is laid, and a refusal leaves it so.
    $plugin = Join-Path $repo 'game\content\Thornswood-Content.esp'
    function PluginNow { if (Test-Path -LiteralPath $plugin) { Sha ([IO.File]::ReadAllBytes($plugin)) } else { 'none' } }
    $before = PluginNow
    function Refused([string]$What, [string]$Why, [string]$AssetsDir) {
        $r = Run @('-Repo', $repo, '-ReleasesFile', $rels, '-AssetDir', $AssetsDir, '-Take', '-Output', '')
        $kept = (PluginNow) -eq $before
        Check "4 $What stops and writes nothing" ($r.Code -eq 1 -and $r.Text -match $Why -and $kept)
        if (-not ($r.Text -match $Why)) { Write-Host ($r.Out | Select-Object -Last 3) }
    }
    $names = @{}; foreach ($n in $built.Keys) { $names[$n] = Sha $built[$n] }
    $bad = $names.Clone(); $bad['game/data/last-plugin.recipe'] = ('0' * 64)
    Refused 'a file that is not the sha256 its record names' 'last-plugin\.recipe in content\.zip in the draft .* is not the sha256' (Plant $built $bad)
    $fewer = $names.Clone(); $fewer.Remove('game/gamemode-tables/NewTable.json')
    Refused 'a file the record does not name' 'NewTable\.json, which content-build\.json does not name' (Plant $built $fewer)
    $more = $names.Clone(); $more['game/data/gone.json'] = ('1' * 64)
    Refused 'a file the zip lacks' 'lacks game/data/gone\.json' (Plant $built $more)
    $out1 = $built.Clone(); $out1['game/../../escape.txt'] = $enc.GetBytes('x')
    Refused 'a path out of the repository' 'which is not a repository path' (Plant $out1)
    Refused 'a record for another key' 'is for dev .*, not dev' (Plant $built $null ('f' * 64))
    Refused 'a record for the other server' 'is for the main server, not dev' (Plant $built $null $key 'main')

    # ---------------------------------------------- 5. the merge release
    # A Windows checkout holds the workflows CRLF; each job is cut out at its
    # next \n  name:\n line, so they are read LF (#6351).
    . (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
    $wf = Get-MergeReleaseText
    $job = $wf.Substring($wf.IndexOf("`n  release:"))
    Check '5 it starts again on deployment_status' ($wf -match '(?m)^  deployment_status:')
    Check '5 a content job asks for the build, on main only, on a push or a Content Deployment''s success, never a queued merge''s (#6879) or a hotfix''s (#9810)' (
        $wf -match "(?s)  content:.*?if: \$\{\{ github\.ref == 'refs/heads/main' && \(github\.event_name != 'deployment_status' \|\| \(github\.event\.deployment\.environment == 'Content' && github\.event\.deployment_status\.state == 'success' && !github\.event\.deployment\.payload\.queued && !github\.event\.deployment\.payload\.hotfix\)\) \}\}" -and
        $wf -match 'Get-ContentBuild\.ps1 -Server dev -Ask')
    Check '5 the release waits on it and runs only when the build is found' ($job -match 'needs: \[content, ' -and $job -match "if: \$\{\{ !cancelled\(\) && needs\.content\.outputs\.found == 'yes' && ")
    $takeAt = $job.IndexOf('Get-ContentBuild.ps1 -Server dev -Take')
    Check '5 it takes the build right after the checkout, before any part is built' ($takeAt -gt 0 -and $takeAt -lt $job.IndexOf('- name: Name the release and read the one before'))
    $keepAt = $job.IndexOf('- name: Keep what was taken')
    Check '5 it keeps what it took as the artifact content-dev, for 90 days, for the harnesses and checkouts that read the tables (-Newest)' (
        $job -match 'Get-ContentBuild\.ps1 -Server dev -Take -Keep' -and $keepAt -gt $takeAt -and
        $job.Substring($keepAt) -match '(?s)^- name: Keep what was taken.*?uses: actions/upload-artifact@[0-9a-f]{40}.*?name: content-dev\s.*?retention-days: 90')
    $content = $wf.Substring($wf.IndexOf("`n  content:"), $wf.IndexOf("`n  checks-pick:") - $wf.IndexOf("`n  content:"))
    $builtAt = $content.IndexOf('- name: Which merge the box built')
    Check '5 the content job works out which merge the box built before it looks for the build, and checks that merge out (#7050)' (
        $builtAt -gt 0 -and $builtAt -lt $content.IndexOf('- name: Find the build, or ask the box for it') -and
        $content -match 'Resolve-ContentBuiltCommit -Event \$event -Head \$env:GITHUB_SHA' -and
        $content -match "(?s)- name: Check out the merge the box built\s+if: \`$\{\{ steps\.built\.outputs\.merge != github\.sha \}\}\s+uses: actions/checkout@[0-9a-f]{40}.*?ref: \`$\{\{ steps\.built\.outputs\.merge \}\}" -and
        $content -match 'merge: \$\{\{ steps\.built\.outputs\.merge \}\}')
    Check '5 a Content callback compares the current source key before selecting the release checkout' (
        $content -match 'Get-ThornswoodContentKey -Repo \$PWD\.Path -Commit \$env:GITHUB_SHA -Server dev -Paths \$paths' -and
        $content -match 'Resolve-ContentBuiltCommit -Event \$event -Head \$env:GITHUB_SHA .* -HeadContentKey \$headKey')
    $after = $wf.Substring($wf.IndexOf("`n  checks-pick:"))
    Check '5 every job after it checks out that merge, and the release names it, never the run''s own commit' (
        ([regex]::Matches($after, 'ref: \$\{\{ needs\.content\.outputs\.merge \}\}')).Count -eq 5 -and
        $job -match 'RELEASE_SHA: \$\{\{ needs\.content\.outputs\.merge \}\}' -and $job -notmatch '\$env:GITHUB_SHA' -and
        $job.Contains('-f "ref=refs/tags/$($env:TAG)" -f "sha=$($env:RELEASE_SHA)"') -and $job -match 'target_commitish = \$env:RELEASE_SHA' -and $job -notmatch 'gh release create')
    # CodeQL takes a checkout whose ref reads a step, job or output named for a
    # head, ref, branch, sha or commit as a pull request's head (#8380).
    $named = @([regex]::Matches($wf, 'ref: \$\{\{\s*([^}]+?)\s*\}\}') | ForEach-Object { $_.Groups[1].Value } |
        Where-Object { ($_ -split '\.') | Select-Object -Skip 1 | Where-Object { $_ -match 'head|ref|branch|sha|commit' } })
    Check '5 no checkout reads a name CodeQL takes for a pull request''s head, so it can see the merge is main''s own (#8380)' (
        $named.Count -eq 0)
    foreach ($n in $named) { Write-Host "      $n" }
    # ------------------------------------------- 6. the content checks (4d)
    $pre = $wf.Substring(0, $wf.IndexOf("`n  release:"))
    Check '6 the content job takes the build it found, held to its key, and hands it to the checks for this run only' (
        $pre -match "(?s)- name: Take the build for the content checks\s+if: \$\{\{ steps\.find\.outputs\.found == 'yes' \}\}.*?Get-ContentBuild\.ps1 -Server dev -Take -Keep" -and
        $pre -match '(?s)- name: Hand the build to the content checks.*?name: content-taken\s.*?retention-days: 1')
    $pickAt = $pre.IndexOf("`n  checks-pick:")
    $checksAt = $pre.IndexOf("`n  checks:")
    $pick = $pre.Substring($pickAt, $checksAt - $pickAt)
    Check '6 the content pick lays the artifact held to this run''s key before reading the built tables' (
        $pick -match '(?s)uses: actions/download-artifact@[0-9a-f]{40}.*?name: content-taken.*?CONTENT_KEY: \$\{\{ needs\.content\.outputs\.key \}\}.*?Get-ContentBuild\.ps1 -Server dev -Newest -ArtifactDir .*?-BuildKey \$env:CONTENT_KEY.*?Run-Gate\.ps1 -Pick 5 -LinuxShares 4 -Content')
    foreach ($j in 'checks', 'checks-linux') {
        $at = $pre.IndexOf("`n  ${j}:")
        $body = if ($at -ge 0) { $pre.Substring($at + 1) } else { '' }
        $next = $body.IndexOf("`n  checks-linux:"); if ($j -eq 'checks' -and $next -gt 0) { $body = $body.Substring(0, $next) }
        Check "6 $j lays that build, held to the key, before it runs its share of the plan" ($at -ge 0 -and
            $body -match '(?s)name: content-taken.*?Get-ContentBuild\.ps1 -Server dev -Newest -ArtifactDir .*?-BuildKey \$env:CONTENT_KEY.*?GATE_PLAN: \$\{\{ needs\.checks-pick\.outputs\.plan \}\}.*?Run-Gate\.ps1 -Shard')
    }
    Check '6 the release runs only when every content check and the starting save check passed (#8366), so a build kept as content-dev passed its checks' (
        $job -match 'needs: \[content, checks-pick, checks, checks-linux, starting-save\]' -and $job -match "needs\.checks-pick\.result == 'success'" -and
        $job -match "\(needs\.checks\.result == 'success' \|\| needs\.checks\.result == 'skipped'\)" -and $job -match "\(needs\.checks-linux\.result == 'success' \|\| needs\.checks-linux\.result == 'skipped'\)" -and
        $job -match "needs\.starting-save\.result == 'success'")
    # Every other run of the harnesses lays the newest build first.
    foreach ($f in 'build.yml', 'build-pr.yml') {
        $b = ([IO.File]::ReadAllText((Join-Path $root ".github\workflows\$f")) -replace "`r`n", "`n")
        Check "6 $f`: the pick lays the newest build (or in a merge group the merge's own, 3h), hands its same and commit to the pick, and the build to the shares" (
            $b -match '(?s)  pick:.*?id: content\s+uses: \./\.github/actions/lay-content\s+with:\s+keep: \$\{\{ runner\.temp \}\}/content-laid\s.*?- name: Hand the build to the shares.*?name: content-laid\s.*?retention-days: 1.*?CONTENT_SAME: \$\{\{ steps\.queued\.outputs\.same \|\| steps\.content\.outputs\.same \}\}\s+CONTENT_COMMIT: \$\{\{ steps\.queued\.outputs\.commit \|\| steps\.content\.outputs\.commit \}\}.*?Run-Gate\.ps1 -Pick')
        foreach ($j in 'gate', 'gate-linux') {
            $at = $b.IndexOf("`n  ${j}:"); $body = $b.Substring($at + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z-]+:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
            Check "6 $f`: $j lays the pick's build before it runs the gate, with no token" ($body -match '(?s)name: content-laid.*?Get-ContentBuild\.ps1 -Newest -ArtifactDir .*?Run-Gate\.ps1 -Shard' -and $body -notmatch 'github\.token|GH_TOKEN')
        }
        # The tree checks too (#7115): one list of the kept builds a check.
        $at = $b.IndexOf("`n  checks:"); $body = $b.Substring($at + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z-]+:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
        Check "6 $f`: checks lays the pick's build before its first check, with no token" ($at -ge 0 -and $body -match '(?s)name: content-laid.*?Get-ContentBuild\.ps1 -Newest -ArtifactDir .*?- name: Scan the tree for secrets' -and $body -notmatch 'github\.token|GH_TOKEN|actions: read|lay-content')
    }
    # Checkout options may follow persist-credentials. They are still part of
    # checkout, not an intervening step that could read stale content tables.
    $laysNewest = '(?s)actions: read.*?persist-credentials: false\n(?:[ \t]*\n|        [^\n]*\n|      #[^\n]*\n)*      - name: Lay the newest content build\n(?:        id: [a-z]+\n)?        uses: \./\.github/actions/lay-content\s*\n'
    foreach ($w in @(@('nightly.yml', 'harnesses'), @('harnesses.yml', 'harnesses'), @('gate-map.yml', 'prepare'), @('load-test.yml', 'load'))) {
        $b = ([IO.File]::ReadAllText((Join-Path $root ".github\workflows\$($w[0])")) -replace "`r`n", "`n")
        $at = $b.IndexOf("`n  $($w[1]):"); $body = $b.Substring($at + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z-]+:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
        Check "6 $($w[0]) $($w[1]) lays the newest build right after its checkout" ($at -ge 0 -and $body -match $laysNewest)
        if ($w[0] -eq 'nightly.yml') {
            $late = $body.Replace('      - name: Lay the newest content build', "      - name: Read stale tables`n        run: node stale.js`n      - name: Lay the newest content build")
            Check '6 a step between checkout and laying content is still refused' ($late -notmatch $laysNewest)
            Check '6 keeping checkout credentials is still refused' ($body.Replace('persist-credentials: false', 'persist-credentials: true') -notmatch $laysNewest)
            Check '6 another action cannot stand in for laying content' ($body.Replace('uses: ./.github/actions/lay-content', 'uses: ./another-action') -notmatch $laysNewest)
        }
    }
    # The gate map lays one build for all its runs (#8060): its shares and
    # its Linux run each lay the one the job "prepare" laid and handed on.
    $gm = ([IO.File]::ReadAllText((Join-Path $root '.github\workflows\gate-map.yml')) -replace "`r`n", "`n")
    Check '6 gate-map.yml: prepare hands the build it laid to the gate''s runs, for this run only' ($gm -match '(?s)  prepare:.*?uses: \./\.github/actions/lay-content\s+with:\s+keep: \$\{\{ runner\.temp \}\}/content-laid\s.*?- name: Hand the build to the gate''s runs.*?name: content-laid\s.*?retention-days: 1')
    foreach ($j in 'trace', 'linux') {
        $at = $gm.IndexOf("`n  ${j}:"); $body = $gm.Substring($at + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z-]+:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
        Check "6 gate-map.yml: $j lays prepare's build before it runs the gate, with no token" ($at -ge 0 -and $body -match '(?m)^    needs: prepare$' -and
            $body -match '(?s)persist-credentials: false\n.*?name: content-laid.*?Get-ContentBuild\.ps1 -Newest -ArtifactDir .*?Run-Gate\.ps1 ' -and $body -notmatch 'github\.token|GH_TOKEN|actions: read|lay-content')
    }
    # Over an older build (#8873): prepare names, from main's map, the
    # content checks that build cannot judge, and each trace share runs them
    # for their reads without judging them.
    Check '6 gate-map.yml: prepare names the content checks its build cannot judge, from main''s map, and hands them on' (
        $gm -match '(?s)  prepare:.*?outputs:.*?stale: \$\{\{ steps\.stale\.outputs\.stale \}\}.*?- name: Lay the newest content build\n        id: content\n.*?id: stale\n.*?CONTENT_SAME: \$\{\{ steps\.content\.outputs\.same \}\}\s+CONTENT_COMMIT: \$\{\{ steps\.content\.outputs\.commit \}\}\s+GATE_MAP_TOKEN: \$\{\{ github\.token \}\}.*?Run-Gate\.ps1 -Stale\s')
    $at = $gm.IndexOf("`n  trace:"); $body = $gm.Substring($at + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z-]+:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
    Check '6 gate-map.yml: each trace share of main''s own runs runs them and does not judge them' ($body -match 'UNJUDGED: \$\{\{ github\.event_name != ''pull_request'' && needs\.prepare\.outputs\.stale \|\| '''' \}\}' -and $body -match 'Run-Gate\.ps1 -Shard \$env:SHARE -Of \$env:OF -Unjudged "\$env:UNJUDGED" ')
    # 7. No job downloads the build itself (#6359): every lay in a workflow
    # is the action's, which names the build, has GitHub's download step take
    # it, and lays that folder.
    $direct = @()
    foreach ($f in @(Get-ChildItem -LiteralPath (Join-Path $root '.github/workflows') -Filter '*.yml' -File)) {
        foreach ($l in @([IO.File]::ReadAllLines($f.FullName))) {
            if ($l -match 'Get-ContentBuild\.ps1 .*-Newest' -and $l -notmatch '-ArtifactDir' -and $l -notmatch '^\s*#') { $direct += "$($f.Name): $($l.Trim())" }
        }
    }
    Check ('7 no workflow runs Get-ContentBuild.ps1 -Newest to download a build itself' + $(if ($direct.Count) { ': ' + ($direct -join '; ') } else { '' })) ($direct.Count -eq 0)
    $act = ([IO.File]::ReadAllText((Join-Path $root '.github/actions/lay-content/action.yml')) -replace "`r`n", "`n")
    Check '7 the action names the newest build, downloads it with actions/download-artifact by its id and run, and lays that folder' (
        $act -match '(?s)using: composite.*?id: find.*?Get-ContentBuild\.ps1 -Newest -Find .*?uses: actions/download-artifact@[0-9a-f]{40} # v\S+\s+with:\s+artifact-ids: \$\{\{ steps\.find\.outputs\.artifact \}\}\s+run-id: \$\{\{ steps\.find\.outputs\.run \}\}\s+github-token: \$\{\{ inputs\.github-token \}\}.*?id: lay.*?Get-ContentBuild\.ps1 -Newest -Server \$env:LAY_SERVER -ArtifactDir \$from -Keep .*?Get-ContentBuild\.ps1 -Newest -Server \$env:LAY_SERVER -ArtifactDir \$from\s')
    # A queued merge's build (#6879) is the one -Find looks for on GitHub, so
    # the find step holds the token only when queued is given.
    Check '3g the action hands -Find the builds it is given, and its find step holds a token only for a queued merge' (
        $act -match '(?s)  builds:\n    description: [^\n]*CONTENT_DEV_NEWEST[^\n]*\n    required: true\n' -and
        $act -match '(?s)id: find\n      shell: pwsh\n(?:      #[^\n]*\n)*      env:\n        LAY_SERVER: \$\{\{ inputs\.server \}\}\n        LAY_BUILDS: \$\{\{ inputs\.builds \}\}\n        LAY_QUEUED: \$\{\{ inputs\.queued \}\}\n        LAY_MINUTES: \$\{\{ inputs\.minutes \}\}\n(?:        #[^\n]*\n)*        GH_TOKEN: \$\{\{ inputs\.queued != '''' && inputs\.github-token \|\| '''' \}\}\n      run: \|\n        if \(\$env:LAY_QUEUED\) \{ \./scripts/release/Get-ContentBuild\.ps1 -Newest -Find -Server \$env:LAY_SERVER -Queued \$env:LAY_QUEUED -Minutes \(\[int\]\$env:LAY_MINUTES\) \}\n        else \{ \./scripts/release/Get-ContentBuild\.ps1 -Newest -Find -Server \$env:LAY_SERVER -Builds \$env:LAY_BUILDS \}\n')
    # Every job that lays it hands it the variable, over a whole history.
    $callers = @()
    foreach ($f in @(Get-ChildItem -LiteralPath (Join-Path $root '.github/workflows') -Filter '*.yml' -File)) {
        $b = ([IO.File]::ReadAllText($f.FullName) -replace "`r`n", "`n")
        foreach ($m in [regex]::Matches($b, '\n  ([a-z][a-z0-9-]*):\n')) {
            $body = $b.Substring($m.Index + 1); $end = [regex]::Match($body.Substring(3), '\n  [a-z][a-z0-9-]*:\n'); if ($end.Success) { $body = $body.Substring(0, $end.Index + 3) }
            if ($body -notmatch 'uses: \./\.github/actions/lay-content') { continue }
            $callers += "$($f.Name) $($m.Groups[1].Value)"
            Check "3g $($f.Name) $($m.Groups[1].Value) hands lay-content CONTENT_DEV_NEWEST, over a whole history" (
                $body -match '(?s)uses: \./\.github/actions/lay-content\n        with:\n(?:          [^\n]+\n)*?          builds: \$\{\{ vars\.CONTENT_DEV_NEWEST \}\}\n' -and
                $body -match '(?s)uses: actions/checkout@[0-9a-f]{40}[^\n]*\n        with:\n(?:          [^\n]+\n)*?          fetch-depth: 0\n.*?uses: \./\.github/actions/lay-content')
        }
    }
    Check "3g lay-content has its callers ($($callers.Count))" ($callers.Count -ge 8)
    $pin = [regex]::Match(([IO.File]::ReadAllText((Join-Path $root '.github/workflows/build.yml'))), 'actions/download-artifact@([0-9a-f]{40})').Groups[1].Value
    Check '7 the action pins download-artifact where the workflows do' ($pin -and $act -match "actions/download-artifact@$pin ")
    Check '5 one release at a time on the release job, not the whole workflow, so a run a Deployment''s status starts holds no merge back (#6008)' (
        $wf -notmatch '(?m)^concurrency:' -and $job -match '(?s)concurrency:\s+group: merge-release\s+cancel-in-progress: false')
}
catch { $fail++; Write-Host "FAIL  stopped: $($_.Exception.Message)" }
finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ''
Write-Host "$pass passed, $fail failed"
exit ([int]($fail -gt 0))
