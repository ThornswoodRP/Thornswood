<#
  test-5179-merge-release.ps1

      pwsh -NoProfile -File .\tests\test-5179-merge-release.ps1

  Issue #5179 (plan parts 7, 9 and 13). One signed Release for every merge
  that changes what Thornswood ships, every part on it, and a Deployment to
  Dev for it (.github\workflows\merge-release.yml). This holds the pieces it
  runs, with no network:
    - MergeRelease.ps1: the tag and the Velopack version from the day and
      the names it already has; where the notes start when the Release
      before is from a rewritten history; the print of each part, leaving
      out the gamemode's stamp, the server zip and the game files' list,
      which differ on every merge;
      the parts that changed since the Release before (all of them when there
      is none, never velopack or main, the two Velopack packages); and the
      Release before read from a planted list: drafts and other tags skipped,
      a manifest that names another tag refused.
      Resolve-ContentBuiltCommit (#7050): a Content build's success releases
      the merge the box built, named by its draft, when main moved on
      during the build, and main as it is when the build is main's, reused
      from older inputs, not held by main, or not named whole.
    - New-SignedManifest.ps1 -Add and -LauncherVersion: the parts it may add,
      each a list, refused for an unknown part, a missing file, two files of
      one name in a part or across parts, an agent Release, or a launcher
      number with no launcher; the part main listed in the manifest and held
      in held\, never in the Release's assets (#5181).
    - Build-GameFiles.ps1 -SkipStage: game.zip and game-files.json, the same
      bytes when built twice and when the files' times differ, sorted by
      path, every *.pdb left out; and its gone list (#4825) from the record
      staged and the Release before's list, a path it ships never gone.
    - merge-release.yml: what starts it, signing and the draft in the release
      environment, the notes before anything is built, the launcher built
      with the package's version, the game files built against the Release
      before's list, the setup files and a Velopack package for each of dev
      and main, dev's published with its installer and main's held, attested,
      as a GitHub Package for the approval (#5181), the attestation on every
      file, the site, the Discord bot and voice zipped as parts (#5190,
      #5187), and the Deployments: Dev when a part dev runs changed, Site and
      Discord bot when theirs did. No other workflow makes one.

  Writes only under its own folder in TEMP, which it removes. Exit 1 when
  any check fails.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Sha([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }
function Put([string]$p, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p) | Out-Null
    [IO.File]::WriteAllText($p, $text)
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-5179-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$commit = 'a' * 40
try {
    . (Join-Path $Repo 'scripts/release/MergeRelease.ps1')

    # ---- the names ----------------------------------------------------------------
    $n = New-MergeReleaseNames -Taken @('build-1.3.0', 'build-1.3.23', 'main-build-1.3.24', 'build-20261108.2', 'v1.2.16', 'agent-v1.0.30')
    Yes 'the tag is build-1.3.<n> and the Velopack version 1.3.<n>, n one past the highest 1.3. name, main''s too' ($n.Tag -eq 'build-1.3.25' -and $n.Velopack -eq '1.3.25')
    $f = New-MergeReleaseNames -Taken @('build-20261108.2', 'v1.2.16', 'v2026.1101.1724', 'build-1.2.30')
    Yes '  and the first is 1.3.0 (Patrick, 8 Nov 2026), whatever date numbers, old launcher tags and 1.2 names are there' ($f.Tag -eq 'build-1.3.0' -and $f.Velopack -eq '1.3.0')
    Yes '  and with nothing taken at all it is 1.3.0 too' ((New-MergeReleaseNames).Tag -eq 'build-1.3.0')
    $later = New-MergeReleaseNames -Taken @('build-1.3.99')
    Yes '  and a later one is the higher version' ([version]$later.Velopack -gt [version]$n.Velopack -and $later.Velopack -eq '1.3.100')
    $threw = $false; try { New-MergeReleaseNames -Taken @('build-1.3.65534') | Out-Null } catch { $threw = $_.Exception.Message -match 'at most 65534' }
    Yes '  and past 65534, the most a Windows file version part holds, it stops and says so' $threw

    # ---- where the notes start, across a rewritten history ------------------------
    $g = Join-Path $tmp 'hist'
    New-Item -ItemType Directory -Force -Path $g | Out-Null
    function G { & git -C $g -c user.name=t -c user.email=t@t -c commit.gpgsign=false @args 2>&1 | Out-Null }
    G init -q -b main
    G commit -q --allow-empty -m 'first (#10)'
    G commit -q --allow-empty -m 'the Release before (#11)'
    $here = "$(git -C $g rev-parse HEAD)".Trim()
    G commit -q --allow-empty -m 'after it (#12)'
    $none = { param($c) throw 'not asked' }
    Yes 'the notes start at the Release before''s commit when this history holds it' ((Resolve-MergeReleaseSince -Commit $here -Subject $none -RepoDir $g) -eq $here)
    $gone = 'f' * 40
    $got = Resolve-MergeReleaseSince -Commit $gone -Subject { param($c) 'the Release before (#11)' } -RepoDir $g
    Yes '  and at the same merge, by its pull request number, when the history was rewritten' ($got -eq $here)
    $threw = $false; try { Resolve-MergeReleaseSince -Commit $gone -Subject { param($c) 'no number here' } -RepoDir $g | Out-Null } catch { $threw = $true }
    Yes '  a commit not here whose title names no pull request stops it' $threw
    $threw = $false; try { Resolve-MergeReleaseSince -Commit $gone -Subject { param($c) 'gone (#99)' } -RepoDir $g | Out-Null } catch { $threw = $_.Exception.Message -match '0 commits here end in \(#99\)' }
    Yes '  and so does one whose merge is not in this history' $threw

    # ---- the prints and what changed ------------------------------------------------
    # The launcher's print is the manifest's launcherVersion, its source
    # number, not its files (#4825), so each stand-in manifest carries one.
    function M($parts, [string]$lv = '2026.1031.1915') { [pscustomobject]@{ tag = 'build-1'; launcherVersion = $lv; parts = [pscustomobject]$parts } }
    function F($name, $sha) { [pscustomobject]@{ name = $name; sha256 = $sha; size = 1 } }
    $base = [ordered]@{
        gamemode = @((F 'gamemode.js' 'aa'), (F 'thornswood-build.json' 's1'))
        bot      = @((F 'bot.js' 'bb'))
        server   = @((F 'server-x.zip' 'z1'), (F 'server-build.json' 'r1'))
        launcher = @((F 'Thornswood.exe' 'ee'))
        game     = @((F 'game.zip' 'g1'), (F 'game-files.json' 'l1'))
        velopack = @((F 'releases.dev.json' 'v1'))
        main     = @((F 'releases.main.json' 'w1'))
    }
    $same = [ordered]@{
        gamemode = @((F 'thornswood-build.json' 's2'), (F 'gamemode.js' 'AA'))
        bot      = @((F 'bot.js' 'bb'))
        server   = @((F 'server-x.zip' 'z2'), (F 'server-build.json' 'r1'))
        launcher = @((F 'Thornswood.exe' 'ee'))
        game     = @((F 'game.zip' 'g1'), (F 'game-files.json' 'l2'))
        velopack = @((F 'releases.dev.json' 'v2'))
        main     = @((F 'releases.main.json' 'w2'))
    }
    function Copy-Parts($h) { $o = [ordered]@{}; foreach ($k in $h.Keys) { $o[$k] = $h[$k] }; return $o }
    $prev = M $base
    Yes 'a print is the files'' names and sha256, sorted, in lower case' ((Get-MergeReleasePrint (M $same) 'gamemode') -eq 'gamemode.js:aa' -and (Get-MergeReleasePrint $prev 'bot') -eq 'bot.js:bb')
    Yes '  and a part the manifest lacks prints as nothing' ((Get-MergeReleasePrint $prev 'site') -eq '')
    $none = @(Get-MergeReleaseChanged -Manifest (M $same) -Previous $prev)
    Yes 'nothing changed when only the stamp, the server zip, the game list and the two packages differ' ($none.Count -eq 0)
    $c = Copy-Parts $same; $c['server'] = @((F 'server-x.zip' 'z3'), (F 'server-build.json' 'r2'))
    $c['game'] = @((F 'game.zip' 'g2'), (F 'game-files.json' 'l3'))
    $got = @(Get-MergeReleaseChanged -Manifest (M $c) -Previous $prev)
    Yes 'a new server record and new game files are changes' (($got -join ',') -eq 'server,game')
    $c = Copy-Parts $same; $c['launcher'] = @((F 'Thornswood.exe' 'ff')); $c['site'] = @((F 'site.zip' 'q'))
    $got = @(Get-MergeReleaseChanged -Manifest (M $c '2026.1101.1745') -Previous $prev)
    Yes '  so are a new launcher and a part the Release before did not carry' (($got -join ',') -eq 'launcher,site')
    $c = Copy-Parts $same; $c['launcher'] = @((F 'Thornswood.exe' 'ff'))
    $got = @(Get-MergeReleaseChanged -Manifest (M $c) -Previous $prev)
    Yes '  but a launcher built again from the same sources is not, whatever its bytes' ($got.Count -eq 0)
    $c = Copy-Parts $same
    $got = @(Get-MergeReleaseChanged -Manifest (M $c '2026.1101.1745') -Previous $prev)
    Yes '  and new launcher sources are a change with the same exe' (($got -join ',') -eq 'launcher')
    $c = Copy-Parts $same; $c['after'] = @((F 'verbs.json' 'w1'))
    $got = @(Get-MergeReleaseChanged -Manifest (M $c) -Previous $prev)
    Yes 'the gate''s verbs.json alone in the steps after a deploy is no change (#5186)' ($got.Count -eq 0)
    $c['after'] = @((F 'verbs.json' 'w1'), (F '2484-gates.json' 'p1'))
    $got = @(Get-MergeReleaseChanged -Manifest (M $c) -Previous $prev)
    Yes '  and a step file is' (($got -join ',') -eq 'after')
    $got = @(Get-MergeReleaseChanged -Manifest $prev)
    Yes 'with no Release before, every part but velopack and main has changed' (($got -join ',') -eq 'gamemode,bot,server,launcher,game')
    # Whether this merge makes a Velopack package and builds the launcher for
    # it, from the same prints (ONE NUMBER in MergeRelease.ps1).
    Yes 'a package is made when the launcher''s sources moved' (Test-MergeReleaseVelopack -LauncherVersion '2026.1101.1745' -GameZipSha256 'g1' -Previous $prev)
    Yes '  or the game files did' (Test-MergeReleaseVelopack -LauncherVersion '2026.1031.1915' -GameZipSha256 'g2' -Previous $prev)
    Yes '  or there is no Release before' (Test-MergeReleaseVelopack -LauncherVersion '2026.1031.1915' -GameZipSha256 'g1')
    Yes '  and not when neither moved, so the launcher before is carried' (-not (Test-MergeReleaseVelopack -LauncherVersion '2026.1031.1915' -GameZipSha256 'G1' -Previous $prev))
    # The files beside Game against those of the package dev is on (#6298).
    function SF([string[]]$pairs) { [pscustomobject]@{ schema = 1; commit = 'c'; channel = 'dev'; files = @($pairs | ForEach-Object { $a = $_ -split '=', 2; [pscustomobject]@{ path = $a[0]; size = 1; sha256 = $a[1] } }) } }
    $sfBefore = SF @('config.json=c1', 'profile/plugins.txt=p7', 'profile/loadorder.txt=l7')
    Yes 'a new reference load order alone is a new package' (Test-MergeReleaseSetupChanged -SetupFiles (SF @('config.json=c1', 'profile/plugins.txt=p8', 'profile/loadorder.txt=l8')) -Before $sfBefore)
    Yes '  and the same files in another order with the hex in capitals are not' (-not (Test-MergeReleaseSetupChanged -SetupFiles (SF @('profile/loadorder.txt=L7', 'config.json=c1', 'profile/plugins.txt=P7')) -Before $sfBefore))
    Yes '  a file added is, and a package that lists none is' ((Test-MergeReleaseSetupChanged -SetupFiles (SF @('config.json=c1', 'profile/plugins.txt=p7', 'profile/loadorder.txt=l7', 'applied.txt=a1')) -Before $sfBefore) -and
        (Test-MergeReleaseSetupChanged -SetupFiles $sfBefore))
    $threw = $false; try { [void](Test-MergeReleaseSetupChanged -SetupFiles (SF @())) } catch { $threw = $true }
    Yes '  and a list that names no file stops it' $threw
    $devRels = @(
        [pscustomobject]@{ tag_name = 'build-1.3.9'; draft = $false; published_at = '2026-11-16T03:00:00Z'; assets = @([pscustomobject]@{ name = 'releases.dev.json' }) },
        [pscustomobject]@{ tag_name = 'build-1.3.11'; draft = $false; published_at = '2026-11-16T04:00:00Z'; assets = @([pscustomobject]@{ name = 'game.zip' }) },
        [pscustomobject]@{ tag_name = 'build-1.3.10'; draft = $false; published_at = '2026-11-16T03:30:00Z'; assets = @([pscustomobject]@{ name = 'releases.dev.json' }) },
        [pscustomobject]@{ tag_name = 'build-1.3.12'; draft = $true; published_at = $null; assets = @([pscustomobject]@{ name = 'releases.dev.json' }) })
    Yes 'the package dev is on is the newest published Release with dev''s feed' ([string](Get-MergeReleaseDevPackage -Releases $devRels).tag_name -eq 'build-1.3.10' -and
        $null -eq (Get-MergeReleaseDevPackage -Releases @($devRels[1])))

    # ---- the Release before -----------------------------------------------------------
    $rd = Join-Path $tmp 'releases'
    New-Item -ItemType Directory -Force -Path $rd | Out-Null
    $rels = @(
        @{ id = 1; tag_name = 'build-1.3.25'; draft = $true; assets = @(@{ id = 11; name = 'manifest.json' }) },
        @{ id = 2; tag_name = 'agent-v1.2.3'; draft = $false; assets = @(@{ id = 12; name = 'manifest.json' }) },
        @{ id = 3; tag_name = 'build-1.3.24'; draft = $false; assets = @(@{ id = 13; name = 'notes.txt' }) },
        @{ id = 4; tag_name = 'build-1.3.23'; draft = $false; assets = @(@{ id = 14; name = 'manifest.json' }) },
        @{ id = 5; tag_name = 'build-1.3.22'; draft = $false; assets = @(@{ id = 15; name = 'manifest.json' }) }
    )
    $rf = Join-Path $tmp 'releases.json'
    [IO.File]::WriteAllText($rf, ($rels | ConvertTo-Json -Depth 5))
    [IO.File]::WriteAllText((Join-Path $rd 'build-1.3.23.json'), (@{ tag = 'build-1.3.23'; commit = $commit; parts = @{} } | ConvertTo-Json))
    $p = Get-MergeReleasePrevious -ReleasesFile $rf -ManifestDir $rd
    Yes 'the Release before is the newest published build-* with a manifest, drafts and agent tags skipped' ($null -ne $p -and $p.Tag -eq 'build-1.3.23' -and $p.Commit -eq $commit -and $p.Id -eq 4)
    [IO.File]::WriteAllText((Join-Path $rd 'build-1.3.23.json'), (@{ tag = 'build-1.3.21'; commit = $commit; parts = @{} } | ConvertTo-Json))
    $threw = $false; try { Get-MergeReleasePrevious -ReleasesFile $rf -ManifestDir $rd | Out-Null } catch { $threw = $_.Exception.Message -match 'says it is build-1\.3\.21' }
    Yes '  a manifest that names another tag is refused' $threw
    # GitHub's own order on 9 Nov 2026: drafts first, then build-1.3.9 ahead
    # of build-1.3.13 to build-1.3.10. Taking the first made 1.3.10 to 1.3.13
    # all start from 1.3.9 and say its next note again.
    $gh = @(
        @{ id = 20; tag_name = 'build-1.3.14'; draft = $true; assets = @(@{ id = 30; name = 'manifest.json' }) },
        @{ id = 21; tag_name = 'main-build-1.3.7'; draft = $false; assets = @(@{ id = 31; name = 'releases.main.json' }) },
        @{ id = 22; tag_name = 'build-1.3.9'; draft = $false; assets = @(@{ id = 32; name = 'manifest.json' }) },
        @{ id = 23; tag_name = 'build-1.3.8'; draft = $false; assets = @(@{ id = 33; name = 'manifest.json' }) },
        @{ id = 24; tag_name = 'build-1.3.13'; draft = $false; assets = @(@{ id = 34; name = 'manifest.json' }) },
        @{ id = 25; tag_name = 'build-1.3.12'; draft = $false; assets = @(@{ id = 35; name = 'manifest.json' }) },
        @{ id = 26; tag_name = 'build-1.3.10'; draft = $false; assets = @(@{ id = 36; name = 'manifest.json' }) },
        @{ id = 27; tag_name = 'build-20261108.5'; draft = $false; assets = @(@{ id = 37; name = 'manifest.json' }) }
    )
    [IO.File]::WriteAllText($rf, ($gh | ConvertTo-Json -Depth 5))
    foreach ($t in 'build-1.3.9', 'build-1.3.13') { [IO.File]::WriteAllText((Join-Path $rd ($t + '.json')), (@{ tag = $t; commit = $commit; parts = @{} } | ConvertTo-Json)) }
    $p = Get-MergeReleasePrevious -ReleasesFile $rf -ManifestDir $rd
    Yes '  by the number in its tag, not GitHub''s list order: 1.3.13, never 1.3.9 listed first' ($null -ne $p -and $p.Tag -eq 'build-1.3.13' -and $p.Id -eq 24)
    . (Join-Path $PSScriptRoot 'Merge-Release-Text.ps1')
    $wfText = Get-MergeReleaseText
    Yes '  and the workflow reads every page of Releases, never one page alone' (
        $wfText -notmatch 'releases\?per_page' -and ([regex]::Matches($wfText, 'Get-MergeReleaseList')).Count -ge 2)
    [IO.File]::WriteAllText($rf, '[]')
    Yes '  and with no build Release yet there is none' ($null -eq (Get-MergeReleasePrevious -ReleasesFile $rf -ManifestDir $rd))

    # ---- the delta's base, the channel's own full package on a Release ------------
    $rel = [pscustomobject]@{ tag_name = 'build-1.3.1'; assets = @(
        [pscustomobject]@{ name = 'releases.dev.json' }, [pscustomobject]@{ name = 'Thornswood-1.3.1-dev-delta.nupkg' },
        [pscustomobject]@{ name = 'Thornswood-1.3.1-dev-full.nupkg' }, [pscustomobject]@{ name = 'Thornswood-1.3.1-main-full.nupkg' }) }
    $got = Get-VelopackFullOf -Release $rel -Channel dev
    Yes 'the delta''s base is the channel''s own full package on the Release, not its delta or main''s' ($null -ne $got -and $got.Name -eq 'Thornswood-1.3.1-dev-full.nupkg' -and $got.Version -eq '1.3.1')
    $date = [pscustomobject]@{ tag_name = 'build-20261108.2'; assets = @([pscustomobject]@{ name = 'Thornswood-2026.1108.2-dev-full.nupkg' }) }
    Yes '  a date numbered one reads as its number, which is not below 1.3.0, so the first 1.3.x makes no delta' ([version](Get-VelopackFullOf -Release $date -Channel dev).Version -ge [version]'1.3.0')
    Yes '  and a Release with none has none' ($null -eq (Get-VelopackFullOf -Release ([pscustomobject]@{ tag_name = 'x'; assets = @() }) -Channel dev))
    $wf = Get-MergeReleaseText
    Yes 'merge-release.yml takes the delta''s base from dev''s newest Release by its time, only when numbered below this one, and never by vpk download' (
        $wf -notmatch 'vpk download github' -and $wf -match 'Get-VelopackFullOf -Release \$on -Channel dev' -and $wf.Contains('$on = Get-MergeReleaseDevPackage -Releases $rels') -and
        $wf -match '\[version\]\$was\.Version -lt \[version\]\$env:VERSION' -and
        [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/MergeRelease.ps1')) -match "Sort-Object \{ \`$_\.published_at \} -Descending")

    # ---- which merge a finished content build releases (#7050) ---------------------
    $asked = '1' * 40; $builtC = '2' * 40; $head = '3' * 40; $key = ('ab' * 32)
    function CEv([string]$desc, $payload = $null, [string]$envName = 'Content', [string]$state = 'success') {
        if ($null -eq $payload) { $payload = [pscustomobject]@{ content = $key; server = 'dev'; commit = $asked } }
        [pscustomobject]@{ deployment = [pscustomobject]@{ environment = $envName; payload = $payload }; deployment_status = [pscustomobject]@{ state = $state; description = $desc } }
    }
    $cDraft = [pscustomobject]@{ tag_name = "content-dev-$key"; draft = $true; target_commitish = $builtC }
    $order = @($asked, $builtC, $head)
    $afterOk = { param($Base, $Commit) $order.IndexOf($Commit) -ge $order.IndexOf($Base) }
    $desc = "built $($key.Substring(0, 12)) from $($builtC.Substring(0, 7))"
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($cDraft) -After $afterOk
    Yes 'a Content build''s success releases the merge the box built, named whole by its draft, when main moved on during the build (#7050)' ($r.Commit -eq $builtC -and $r.Why -match 'main moved on')
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($cDraft) -After $afterOk -HeadContentKey $key
    Yes 'a newer merge with the same content inputs supplies the code and tests for release' ($r.Commit -eq $head)
    $otherKey = $key.Substring(0, 12) + ('f' * 52)
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($cDraft) -After $afterOk -HeadContentKey $otherKey
    Yes 'an equal short key never substitutes for matching content inputs' ($r.Commit -eq $builtC)
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc ([pscustomobject]@{ content = $key; server = 'dev'; commit = $asked } | ConvertTo-Json -Compress)) -Head $head -Releases @($cDraft) -After $afterOk
    Yes '  and so it does when GitHub hands the payload over as a string' ($r.Commit -eq $builtC)
    $r = Resolve-ContentBuiltCommit -Event (CEv "built $($key.Substring(0, 12)) from 3333333") -Head $head -Releases @([pscustomobject]@{ tag_name = "content-dev-$key"; draft = $true; target_commitish = $head }) -After $afterOk
    Yes '  and releases main as it is when the box built main as it is' ($r.Commit -eq $head)
    $oldAfter = { param($Base, $Commit) if ($Base -eq $asked -and $Commit -eq $builtC) { $false } else { $true } }
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($cDraft) -After $oldAfter
    Yes '  and never a build the box reused from before the commit that asked, which would put an older merge out' ($r.Commit -eq $head -and $r.Why -match 'from before')
    $notHeld = { param($Base, $Commit) if ($Commit -eq $head) { $false } else { $true } }
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($cDraft) -After $notHeld
    Yes '  nor one main does not hold' ($r.Commit -eq $head -and $r.Why -match 'does not hold')
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @() -After $afterOk
    Yes '  with no draft of the build it releases main as it is, and says why' ($r.Commit -eq $head -and $r.Why -match '0 drafts')
    $r = Resolve-ContentBuiltCommit -Event (CEv "built $($key.Substring(0, 12)) from 4444444") -Head $head -Releases @($cDraft) -After $afterOk
    Yes '  and so it does when the draft targets another commit than its status names' ($r.Commit -eq $head -and $r.Why -match 'not the 4444444')
    $r = Resolve-ContentBuiltCommit -Event (CEv 'not built: Build-Content ended with exit 1') -Head $head -Releases @($cDraft) -After $afterOk
    Yes '  and when the status names no build' ($r.Commit -eq $head -and $r.Why -match 'names no build')
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc $null 'Dev') -Head $head -Releases @($cDraft) -After $afterOk
    Yes '  and a run a push or another Deployment started releases its own commit' ($r.Commit -eq $head -and $r.Why -match 'not started by a content build')
    $r = Resolve-ContentBuiltCommit -Event ([pscustomobject]@{ ref = 'refs/heads/main' }) -Head $head -After $afterOk
    Yes '  as does a push, whose event has no Deployment' ($r.Commit -eq $head)
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc ([pscustomobject]@{ content = $key; server = 'dev'; commit = 'nope' })) -Head $head -Releases @($cDraft) -After $afterOk
    Yes '  and a Content Deployment that names no commit releases main as it is' ($r.Commit -eq $head)
    $mainDraft = [pscustomobject]@{ tag_name = "content-main-$key"; draft = $true; target_commitish = $builtC }
    $r = Resolve-ContentBuiltCommit -Event (CEv $desc) -Head $head -Releases @($mainDraft) -After $afterOk
    Yes '  and only the draft of the Deployment''s own server names the build' ($r.Commit -eq $head)
    # ---- main's launcher package, for promote-main.yml (#5181) ---------------------
    Yes 'build tags order by their number' ((Get-MergeReleaseOrder 'build-1.3.27') -gt (Get-MergeReleaseOrder 'build-1.3.21') -and
        (Get-MergeReleaseOrder 'build-1.3.100') -gt (Get-MergeReleaseOrder 'build-1.3.99') -and (Get-MergeReleaseOrder 'main-build-1.3.21') -eq -1)
    Yes '  and a date numbered tag from before 1.3.x has no place, so no promotion reaches back past the first 1.3.x' ((Get-MergeReleaseOrder 'build-20261108.2') -eq -1)
    $pkgSha = ('a' * 64); $feedSha = ('b' * 64)
    function MM([string]$tag, [string]$lv, [string]$game, [bool]$withMain) {
        $parts = [ordered]@{ game = @([ordered]@{ name = 'game.zip'; sha256 = $game; size = 1 }) }
        if ($withMain) { $parts['main'] = @([ordered]@{ name = 'Thornswood-1.3.21-full.nupkg'; sha256 = $pkgSha; size = 1 }, [ordered]@{ name = 'releases.main.json'; sha256 = $feedSha; size = 1 }) }
        [pscustomobject]@{ tag = $tag; commit = ('c' * 40); launcherVersion = $lv; parts = [pscustomobject]$parts }
    }
    function Rel([int]$id, [string]$tag, [bool]$draft, $assets) { [ordered]@{ id = $id; tag_name = $tag; draft = $draft; assets = @($assets) } }
    function Asset([int]$id, [string]$name, [string]$sha) { [ordered]@{ id = $id; name = $name; digest = $(if ($sha) { 'sha256:' + $sha } else { $null }) } }
    $md = Join-Path $tmp 'main-manifests'
    New-Item -ItemType Directory -Force -Path $md | Out-Null
    function Write-Rels($list) { $f = Join-Path $tmp ('rels-' + [guid]::NewGuid().ToString('N').Substring(0, 6) + '.json'); [IO.File]::WriteAllText($f, (ConvertTo-Json @($list) -Depth 6)); return $f }
    function Write-M($m) { [IO.File]::WriteAllText((Join-Path $md ($m.tag + '.json')), ($m | ConvertTo-Json -Depth 6)) }
    $lv = '2026.1031.1915'
    $promoted = MM 'build-1.3.27' $lv 'g1' $false
    Write-M (MM 'build-1.3.28' $lv 'g1' $true)
    Write-M (MM 'build-1.3.21' $lv 'g1' $true)
    Write-M (MM 'build-1.3.20' $lv 'g0' $true)
    $base5181 = @(
        (Rel 1 'build-1.3.28' $false @(Asset 101 'manifest.json' '')),
        (Rel 2 'build-1.3.27' $false @(Asset 102 'manifest.json' '')),
        (Rel 3 'build-1.3.26' $true @(Asset 103 'manifest.json' '')),
        (Rel 4 'build-1.3.21' $false @(Asset 104 'manifest.json' '')),
        (Rel 5 'build-1.3.20' $false @(Asset 105 'manifest.json' ''))
    )
    $pk = Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels $base5181) -ManifestDir $md
    Yes 'a promotion of a Release that made no package puts out the newest one before it, never a later one' (
        $null -ne $pk -and $pk.From -eq 'build-1.3.21' -and $pk.MainTag -eq 'main-build-1.3.21' -and $pk.Commit -eq ('c' * 40) -and -not $pk.Published)
    $own = MM 'build-1.3.27' $lv 'g1' $true
    $pk = Find-MainPackage -Tag 'build-1.3.27' -Manifest $own -ReleasesFile (Write-Rels $base5181) -ManifestDir $md
    Yes '  and its own when it made one' ($null -ne $pk -and $pk.From -eq 'build-1.3.27' -and $pk.MainTag -eq 'main-build-1.3.27')
    Write-M (MM 'build-1.3.21' '2026.1030.1200' 'g1' $true)
    $why = ''; try { Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels $base5181) -ManifestDir $md | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('  a package before it of another launcher is not taken: ' + $why) ($why -match 'so no package goes with build-1\.3\.27')
    Write-M (MM 'build-1.3.21' $lv 'g1' $true)
    $out5 = { param($assets, $draft) @($base5181) + @(Rel 9 'main-build-1.3.21' $draft $assets) }
    $pk = Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels (& $out5 @((Asset 201 'Thornswood-1.3.21-full.nupkg' $pkgSha), (Asset 202 'releases.main.json' $feedSha)) $false)) -ManifestDir $md
    Yes 'main-<tag> out already with exactly the record''s files is left as it is' ($null -ne $pk -and $pk.Published)
    $why = ''; try { Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels (& $out5 @((Asset 201 'Thornswood-1.3.21-full.nupkg' ('d' * 64)), (Asset 202 'releases.main.json' $feedSha)) $false)) -ManifestDir $md | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('  one out with another file under a listed name stops it: ' + $why) ($why -match 'is out already and holds a Thornswood-1\.3\.21-full\.nupkg')
    $why = ''; try { Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels (& $out5 @() $true)) -ManifestDir $md | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('  and so does one left a draft: ' + $why) ($why -match 'main-build-1\.3\.21 is a draft')
    $none = @((Rel 2 'build-1.3.27' $false @(Asset 102 'manifest.json' '')), (Rel 6 'build-1.3.0' $false @(Asset 106 'notes.txt' '')))
    Yes 'with no package made up to it, there is nothing for main''s launcher' ($null -eq (Find-MainPackage -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels $none) -ManifestDir $md))
    $why = ''; try { Find-MainPackage -Tag 'build-1.3.29' -Manifest $promoted -ReleasesFile (Write-Rels $base5181) -ManifestDir $md | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('a tag that is not among the Releases read stops it: ' + $why) ($why -match 'not among the published Releases')
    # 3 Nov 2026: build .2's package was main's only one and had no main tag
    # (made before #5489), so it could never go out. A merge then makes the
    # package again (Test-MainPackageReachable, the launcher step).
    $rf5 = Write-Rels $base5181
    $tagAt = { param($want) { param($name) if ($name -eq 'main-build-1.3.21') { $want } else { '' } }.GetNewClosure() }
    Yes 'main''s newest package with its main tag on the commit that built it can go out' (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile $rf5 -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt ('commit ' + ('c' * 40))) -Kept { $true })
    Yes '  one with no main tag cannot, so the merge packs again' (-not (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile $rf5 -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt '') -Kept { $true }))
    Yes '  nor one kept only as an artifact, as before 8 Nov, not as a GitHub Package' (-not (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile $rf5 -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt ('commit ' + ('c' * 40))) -Kept { param($p) $p.From -ne 'build-1.3.21' }))
    Yes '  nor one whose main tag names another commit' (-not (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile $rf5 -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt ('commit ' + ('e' * 40))) -Kept { $true }))
    Yes '  one out already can, tag or not' (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels (& $out5 @((Asset 201 'Thornswood-1.3.21-full.nupkg' $pkgSha), (Asset 202 'releases.main.json' $feedSha)) $false)) -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt ''))
    Yes '  and with no package made at all there is nothing to pack for' (Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile (Write-Rels $none) -ManifestDir $md -MainTags { @() } -TagCommit (& $tagAt ''))
    # A hotfix's package is numbered above main's builds, and a launcher takes
    # no lower number, so the merge after it packs again (#9810).
    $hot = Rel 12 'build-1.3.30' $false @(Asset 112 'manifest.json' ''); $hot['name'] = 'Hotfix build-1.3.30 on build-1.3.27'
    Write-M (MM 'build-1.3.30' $lv 'g1' $true)
    $rf6 = Write-Rels (@($base5181) + @($hot))
    $can = { param($file, $tags) Test-MainPackageReachable -Tag 'build-1.3.27' -Manifest $promoted -ReleasesFile $file -ManifestDir $md -MainTags { $tags }.GetNewClosure() -TagCommit (& $tagAt ('commit ' + ('c' * 40))) -Kept { $true } }
    Yes 'main''s newest package cannot go out once a hotfix''s is numbered above it' (-not (& $can $rf6 @('main-build-1.3.21', 'main-build-1.3.30')))
    Yes '  nor while a tag above it has no Release yet: a hotfix still being made' (-not (& $can $rf5 @('main-build-1.3.21', 'main-build-1.3.30')))
    Yes '  a tag below it changes nothing' (& $can $rf5 @('main-build-1.3.2', 'main-build-1.3.21'))
    Write-M (MM 'build-1.3.30' $lv 'g1' $false)
    Yes '  and nor does a hotfix that made no package' (& $can $rf6 @('main-build-1.3.21', 'main-build-1.3.30'))
    $rec = MM 'build-1.3.21' $lv 'g1' $true
    $exact = @{ 'Thornswood-1.3.21-full.nupkg' = $pkgSha.ToUpperInvariant(); 'releases.main.json' = $feedSha }
    Yes 'the files of main''s package are held to the record by name and sha256' ((Get-MainPackageProblem -Record $rec -Have $exact) -eq '')
    Yes '  a file missing' ((Get-MainPackageProblem -Record $rec -Have @{ 'releases.main.json' = $feedSha }) -match '^lacks Thornswood-1\.3\.21-full\.nupkg')
    Yes '  a file the record does not list' ((Get-MainPackageProblem -Record $rec -Have (@{ 'x.exe' = $feedSha } + $exact)) -match '^holds x\.exe, which')
    Yes '  and a listed name with other bytes are each said' ((Get-MainPackageProblem -Record $rec -Have @{ 'Thornswood-1.3.21-full.nupkg' = $feedSha; 'releases.main.json' = $feedSha }) -match '^holds a Thornswood-1\.3\.21-full\.nupkg that is not')
    Yes '  and a record with no main package is no package' ((Get-MainPackageProblem -Record (MM 'build-1.3.27' $lv 'g1' $false) -Have $exact) -match 'lists no main package')
    # Main's package on GitHub Packages, through a stand-in registry: blobs
    # by digest, manifests by tag, a token for anybody who asks.
    function New-Registry {
        $st = @{ uploads = 0; blobs = @{}; manifests = @{}; asked = [Collections.Generic.List[string]]::new() }
        $http = {
            param($Method, $Uri, $Headers, $InFile, $OutFile, $Body, $ContentType)
            $st.asked.Add("$Method $Uri")
            $u = [uri]$Uri
            $path = $u.AbsolutePath
            if ($path -eq '/token') { return [pscustomobject]@{ Status = 200; Location = ''; Text = '{"token":"t"}' } }
            if ($Headers['Authorization'] -ne 'Bearer t') { return [pscustomobject]@{ Status = 401; Location = ''; Text = '' } }
            if ($path -match '^/v2/thornswoodrp/thornswood-launcher-main/manifests/(.+)$') {
                $tag = $Matches[1]
                if ($Method -eq 'PUT') { $st.manifests[$tag] = [Text.Encoding]::UTF8.GetString($Body); return [pscustomobject]@{ Status = 201; Location = ''; Text = '' } }
                if ($st.manifests.ContainsKey($tag)) { return [pscustomobject]@{ Status = 200; Location = ''; Text = $st.manifests[$tag] } }
                return [pscustomobject]@{ Status = 404; Location = ''; Text = '' }
            }
            if ($path -eq '/v2/thornswoodrp/thornswood-launcher-main/blobs/uploads/' -and $Method -eq 'POST') {
                $st.uploads++
                return [pscustomobject]@{ Status = 202; Location = "/v2/thornswoodrp/thornswood-launcher-main/blobs/uploads/u$($st.uploads)?state=x"; Text = '' }
            }
            if ($path -eq "/v2/thornswoodrp/thornswood-launcher-main/blobs/uploads/u$($st.uploads)" -and $Method -eq 'PUT') {
                $d = [uri]::UnescapeDataString(([string]@($u.Query.TrimStart('?') -split '&' | Where-Object { $_ -like 'digest=*' })[0]).Substring(7))
                $bytes = $(if ($InFile) { [IO.File]::ReadAllBytes($InFile) } else { $Body })
                $sha = 'sha256:' + [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
                if ($sha -ne $d) { return [pscustomobject]@{ Status = 400; Location = ''; Text = '' } }
                $st.blobs[$d] = $bytes
                return [pscustomobject]@{ Status = 201; Location = ''; Text = '' }
            }
            if ($path -match '^/v2/thornswoodrp/thornswood-launcher-main/blobs/(sha256:[0-9a-f]{64})$') {
                $d = $Matches[1]
                if (-not $st.blobs.ContainsKey($d)) { return [pscustomobject]@{ Status = 404; Location = ''; Text = '' } }
                if ($OutFile) { [IO.File]::WriteAllBytes($OutFile, $st.blobs[$d]) }
                return [pscustomobject]@{ Status = 200; Location = ''; Text = '' }
            }
            return [pscustomobject]@{ Status = 418; Location = ''; Text = '' }
        }.GetNewClosure()
        return [pscustomobject]@{ State = $st; Http = $http }
    }
    $held = Join-Path $tmp 'held'
    Put (Join-Path $held 'Thornswood-1.3.21-full.nupkg') 'package bytes'
    Put (Join-Path $held 'releases.main.json') '{"Assets":[]}'
    $c40 = 'c' * 40
    $reg = New-Registry
    $pp = @{ Repo = 'ThornswoodRP/Thornswood'; Token = 'gh'; Registry = 'reg.test'; Scheme = 'https'; Http = $reg.Http }
    Yes 'main''s package is kept as a GitHub Package under the build''s tag (#3399: no more artifact)' ((Push-MainPackage -Folder $held -Tag 'build-1.3.21' -Commit $c40 @pp) -eq 'pushed' -and $reg.State.manifests.ContainsKey('build-1.3.21'))
    $man = $reg.State.manifests['build-1.3.21'] | ConvertFrom-Json
    Yes '  one layer per file, named by its title, linked to this repository and naming the commit' (@($man.layers).Count -eq 2 -and
        (@($man.layers | ForEach-Object { $_.annotations.'org.opencontainers.image.title' }) -join ',') -eq 'releases.main.json,Thornswood-1.3.21-full.nupkg' -and
        $man.annotations.'org.opencontainers.image.source' -eq 'https://github.com/ThornswoodRP/Thornswood' -and $man.annotations.'org.opencontainers.image.revision' -eq $c40 -and
        $man.config.digest -eq 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a' -and $reg.State.blobs.ContainsKey($man.config.digest))
    Yes '  pushed again with the same files, left as it is' ((Push-MainPackage -Folder $held -Tag 'build-1.3.21' -Commit $c40 @pp) -eq 'already')
    $other = Join-Path $tmp 'held-other'
    Put (Join-Path $other 'Thornswood-1.3.21-full.nupkg') 'other bytes'
    Put (Join-Path $other 'releases.main.json') '{"Assets":[]}'
    $why = ''; try { Push-MainPackage -Folder $other -Tag 'build-1.3.21' -Commit $c40 @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('  and never replaced with other files: ' + $why) ($why -match 'never replaced')
    # #11193. A 503 on the upload request stopped 1.3.362 after trial.
    # Lose an answer before or after the registry actually keeps the bytes.
    function Try-InterruptedPush([string]$At, [int]$Status = 503, [int]$Times = 1, [switch]$Stored) {
        $r = New-Registry
        $fault = @{ left = $Times; delays = @(); calls = @(); result = ''; error = '' }
        $broken = {
            $op = "$($args[0]) $(([uri]$args[1]).AbsolutePath)"
            $fault.calls += $op
            if ($fault.left -gt 0 -and $op -match $At) {
                $fault.left--
                if ($Stored -and $fault.left -eq 0) { $null = & $r.Http @args }
                if ($Status -eq 0) { throw [Net.Http.HttpRequestException]::new('connection reset') }
                return [pscustomobject]@{ Status = $Status; Location = ''; Text = '' }
            }
            return & $r.Http @args
        }.GetNewClosure()
        $opts = $pp.Clone()
        $opts.Http = $broken
        function Start-Sleep([int]$Seconds) { $fault.delays += $Seconds }
        try { $fault.result = Push-MainPackage -Folder $held -Tag 'build-1.3.21' -Commit $c40 @opts }
        catch { $fault.error = $_.Exception.Message }
        $fault.saved = $r.State.manifests.Count
        return $fault
    }
    $post = '^POST .*/blobs/uploads/$'
    $blob = '^PUT .*/blobs/uploads/'
    $manifest = '^PUT .*/manifests/'
    $f = Try-InterruptedPush $post
    Yes 'a 503 opening an upload waits and retries the missing layer (#11193)' (
        $f.result -eq 'pushed' -and $f.saved -eq 1 -and $f.delays.Count -eq 1 -and ($f.calls -match $post).Count -eq 4)
    $f = Try-InterruptedPush $blob -Status 502
    $uploads = @($f.calls -match $blob)
    Yes 'an unfinished upload starts again at a fresh address' (
        $f.result -eq 'pushed' -and $uploads.Count -eq 4 -and ($uploads | Select-Object -Unique).Count -eq 4)
    $f = Try-InterruptedPush $blob -Stored
    Yes 'lost receipt for stored bytes never sends them twice' (
        $f.result -eq 'pushed' -and ($f.calls -match $blob).Count -eq 3 -and ($f.calls -match '^HEAD ').Count -ge 4)
    $f = Try-InterruptedPush $manifest -Stored -Status 0
    Yes 'a reset after storing the manifest reads it back without replacing it' (
        $f.result -eq 'already' -and ($f.calls -match $manifest).Count -eq 1 -and $f.saved -eq 1)
    $f = Try-InterruptedPush $manifest -Times 3 -Status 504
    Yes 'a persistent failure stops with its last status and never resends accepted layers' (
        $f.error -match '504' -and $f.delays.Count -eq 2 -and $f.delays[1] -gt $f.delays[0] -and
        ($f.calls -match $manifest).Count -eq 3 -and ($f.calls -match $blob).Count -eq 3 -and $f.saved -eq 0)
    $f = Try-InterruptedPush '^HEAD ' -Times 6
    Yes 'a failed blob lookup is never proof of absence' (
        $f.error -match '503' -and ($f.calls -match '^HEAD ').Count -eq 3 -and ($f.calls -match $post).Count -eq 0)
    $f = Try-InterruptedPush '^HEAD ' -Status 403
    Yes 'a forbidden lookup stops at once without opening an upload' (
        $f.error -match '403' -and $f.delays.Count -eq 0 -and ($f.calls -match $post).Count -eq 0)
    $f = Try-InterruptedPush $post -Status 401
    Yes 'an authorization failure on upload is final' ($f.error -match '401' -and $f.delays.Count -eq 0)
    $f = Try-InterruptedPush '^GET /token' -Status 503
    Yes 'a temporary token service failure recovers' ($f.result -eq 'pushed' -and $f.delays.Count -eq 1)
    $f = Try-InterruptedPush '^GET .*/manifests/' -Status 503
    Yes 'a temporary manifest lookup failure recovers before any upload' (
        $f.result -eq 'pushed' -and ($f.calls -match $post).Count -eq 3 -and $f.delays.Count -eq 1)
    $why = ''; try { Push-MainPackage -Folder $held -Tag 'build-1.3.21' -Commit ('d' * 40) @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes 'a matching set of files from another commit cannot satisfy a push' ($why -match 'another commit')
    $f = Try-InterruptedPush $manifest -Stored -Times 3
    Yes 'one last read recognizes a receipt lost on the final attempt' (
        $f.result -eq 'already' -and ($f.calls -match $manifest).Count -eq 3 -and $f.saved -eq 1)
    $f = Try-InterruptedPush $blob -Status 503 -Times 3
    Yes 'an exhausted upload reports the operation without registry state or query' (
        $f.error -match '503.*PUT .*/blobs/uploads/' -and $f.error -notmatch 'state=|digest=|Bearer' -and $f.saved -eq 0)
    $f = Try-InterruptedPush '^GET .*/manifests/' -Status 200
    Yes 'an empty successful reply cannot stand in for a missing manifest' (
        $f.error -match 'empty manifest' -and ($f.calls -match $post).Count -eq 0)
    $previous = $reg.State.manifests['build-1.3.21']
    $short = $previous | ConvertFrom-Json
    $short.layers[0].size++
    $reg.State.manifests['build-1.3.21'] = $short | ConvertTo-Json -Depth 9 -Compress
    $why = ''; try { Push-MainPackage -Folder $held -Tag 'build-1.3.21' -Commit $c40 @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes 'a tag with the same names and digests but other sizes is never replaced' ($why -match 'never replaced')
    $reg.State.manifests['build-1.3.21'] = $previous
    # #8862: a request that gets no answer names itself, what it sent, how
    # long it ran and the reasons under the top one, and never its query.
    $one = Join-Path $held 'Thornswood-1.3.21-full.nupkg'
    $why = ''; try { Invoke-MainPackageHttp 'PUT' 'https://127.0.0.1:1/v2/o/p/blobs/uploads/u1?_state=not-printed&digest=sha256:0' @{} $one '' $null 'application/octet-stream' | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('a request with no answer says which, what it sent and why (#8862): ' + $why) ($why -like 'PUT 127.0.0.1/v2/o/p/blobs/uploads/u1, sending Thornswood-1.3.21-full.nupkg (13 bytes) got no answer after * s: *' -and
        $why -match '\(HttpRequestException\) <- ' -and $why -notmatch 'not-printed|digest=')
    $deep = New-Object Exception 'top', (New-Object IO.IOException 'middle', (New-Object Net.Sockets.SocketException 10054))
    Yes '  every reason under the top one, each with its type' ((Get-ExceptionChain $deep) -match '^top \(Exception\) <- middle \(IOException\) <- .+ \(SocketException\)$')
    $look = Save-MainPackage -Tag 'build-1.3.21' -Commit $c40 -Look @pp
    Yes 'the promotion''s check reads the package''s files from its manifest, without fetching them' ($look['Thornswood-1.3.21-full.nupkg'] -eq (Sha (Join-Path $held 'Thornswood-1.3.21-full.nupkg')) -and
        -not @($reg.State.asked | Where-Object { $_ -match '/blobs/sha256:' -and $_ -like 'GET *' }).Count)
    $into = Join-Path $tmp 'saved'
    $got = Save-MainPackage -Tag 'build-1.3.21' -Commit $c40 -Into $into @pp
    Yes '  and the promotion saves each file, the bytes kept' ([IO.File]::ReadAllText((Join-Path $into 'Thornswood-1.3.21-full.nupkg')) -eq 'package bytes' -and $got.Count -eq 2)
    $why = ''; try { Save-MainPackage -Tag 'build-1.3.21' -Commit ('e' * 40) -Look @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes '  a package naming another commit is refused' ($why -match 'names another commit')
    $why = ''; try { Save-MainPackage -Tag 'build-1.3.20' -Commit $c40 -Look @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes ('  none for a build says so, and to promote a newer one: ' + $why) ($why -match 'there is no package reg\.test/thornswoodrp/thornswood-launcher-main:build-1\.3\.20' -and $why -match 'promote a newer build')
    $d = ($man.layers | Where-Object { $_.annotations.'org.opencontainers.image.title' -eq 'releases.main.json' }).digest
    $reg.State.blobs[$d] = [Text.Encoding]::UTF8.GetBytes('{"Assets":["x"]}')
    $why = ''; try { Save-MainPackage -Tag 'build-1.3.21' -Commit $c40 -Into (Join-Path $tmp 'saved2') @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes '  a file fetched with other bytes than its layer names is refused' ($why -match 'releases\.main\.json fetched from .* is not the file its manifest names')
    $bad = $reg.State.manifests['build-1.3.21'] -replace '"releases.main.json"', '"../x.exe"'
    $reg.State.manifests['build-1.3.22'] = $bad.Replace($c40, $c40)
    $why = ''; try { Save-MainPackage -Tag 'build-1.3.22' -Commit $c40 -Look @pp | Out-Null } catch { $why = $_.Exception.Message }
    Yes '  and a layer that names no plain file is refused' ($why -match 'names no plain file')

    # ---- New-SignedManifest -Add -------------------------------------------------------
    $nsm = Join-Path $Repo 'scripts/release/New-SignedManifest.ps1'
    $gm = Join-Path $tmp 'in/gamemode.js'; Put $gm '// g'
    $exe = Join-Path $tmp 'in/Thornswood.exe'; Put $exe 'MZ'
    $gz = Join-Path $tmp 'in/game.zip'; Put $gz 'PK'
    $gl = Join-Path $tmp 'in/game-files.json'; Put $gl '{}'
    $other = Join-Path $tmp 'in2/game.zip'; Put $other 'PK2'
    function Run-Nsm([string]$out, [string[]]$extra) {
        $line = "& '$nsm' -Out '$out' -Tag build-1.3.23 -Commit $commit -Part gamemode -Files '$gm' -Repo O/R -NoCatalog " + ($extra -join ' ')
        $null = & pwsh -NoProfile -Command $line 2>&1
        return $LASTEXITCODE
    }
    $o1 = Join-Path $tmp 'm1'
    $rc = Run-Nsm $o1 @("-Add 'launcher=$exe','game=$gz','game=$gl'", '-LauncherVersion 2026.1031.1915')
    $m1 = if ($rc -eq 0) { [IO.File]::ReadAllText((Join-Path $o1 'files/manifest.json')) | ConvertFrom-Json } else { $null }
    Yes 'New-SignedManifest.ps1 -Add puts each part beside the gamemode, with its files and sha256' ($null -ne $m1 -and
        (@($m1.parts.launcher | ForEach-Object { $_.name }) -join ',') -eq 'Thornswood.exe' -and
        (@($m1.parts.game | ForEach-Object { $_.name }) -join ',') -eq 'game.zip,game-files.json' -and
        @($m1.parts.game)[0].sha256 -eq (Sha $gz) -and @($m1.parts.gamemode).Count -eq 1)
    Yes '  and the launcher''s number beside them' ($null -ne $m1 -and [string]$m1.launcherVersion -eq '2026.1031.1915')
    Yes '  and every file in the Release''s assets' ((Test-Path -LiteralPath (Join-Path $o1 'assets/Thornswood.exe')) -and (Test-Path -LiteralPath (Join-Path $o1 'assets/game-files.json')))
    $o2 = Join-Path $tmp 'm2'
    $rc = Run-Nsm $o2 @("-Zip 'velopack=$gz'")
    $m2 = if ($rc -eq 0) { [IO.File]::ReadAllText((Join-Path $o2 'files/manifest.json')) | ConvertFrom-Json } else { $null }
    Yes '  -Zip is the same switch, and one file is still a list' ($null -ne $m2 -and $m2.parts.velopack -is [array] -and -not $m2.PSObject.Properties['launcherVersion'])
    # Main's package (#5181): listed in the one signed record, held back.
    $mf = Join-Path $tmp 'in3/releases.main.json'; Put $mf '{}'
    $o10 = Join-Path $tmp 'm10'
    $rc = Run-Nsm $o10 @("-Add 'velopack=$gz','main=$mf'")
    $m10 = if ($rc -eq 0) { [IO.File]::ReadAllText((Join-Path $o10 'files/manifest.json')) | ConvertFrom-Json } else { $null }
    Yes 'the part main is listed in the manifest with its sha256, beside velopack' ($null -ne $m10 -and
        (@($m10.parts.main | ForEach-Object { $_.name }) -join ',') -eq 'releases.main.json' -and @($m10.parts.main)[0].sha256 -eq (Sha $mf) -and
        (@($m10.parts.velopack | ForEach-Object { $_.name }) -join ',') -eq 'game.zip')
    Yes '  and its files are held in held\, never among the Release''s assets' ((Test-Path -LiteralPath (Join-Path $o10 'held/releases.main.json')) -and
        -not (Test-Path -LiteralPath (Join-Path $o10 'assets/releases.main.json')) -and (Test-Path -LiteralPath (Join-Path $o10 'assets/game.zip')))
    Yes '  a held file may not share a name with a published one' ((Run-Nsm (Join-Path $tmp 'm11') @("-Add 'velopack=$gz','main=$other'")) -ne 0)
    $o12 = Join-Path $tmp 'm12'
    $null = Run-Nsm $o12 @("-Add 'velopack=$gz'")
    Yes '  and a Release with no main part has no held folder' ((Test-Path -LiteralPath (Join-Path $o12 'assets/game.zip')) -and -not (Test-Path -LiteralPath (Join-Path $o12 'held')))
    Yes 'New-SignedManifest.ps1 refuses an unknown part' ((Run-Nsm (Join-Path $tmp 'm3') @("-Add 'agent=$gz'")) -ne 0)
    Yes '  so is a pair that is not part=path' ((Run-Nsm (Join-Path $tmp 'm4') @("-Add '$gz'")) -ne 0)
    Yes '  so is a file that is not there' ((Run-Nsm (Join-Path $tmp 'm5') @("-Add 'game=$tmp/nothing.zip'")) -ne 0)
    Yes '  so are two files of one name in one part' ((Run-Nsm (Join-Path $tmp 'm6') @("-Add 'game=$gz','game=$other'")) -ne 0)
    Yes '  so is a launcher number with no launcher part' ((Run-Nsm (Join-Path $tmp 'm7') @('-LauncherVersion 1.2.3')) -ne 0)
    Yes '  so is a launcher number that is not a.b.c' ((Run-Nsm (Join-Path $tmp 'm8') @("-Add 'launcher=$exe'", '-LauncherVersion v1')) -ne 0)
    $line = "& '$nsm' -Out '$(Join-Path $tmp 'm9')' -Tag agent-v1.2.3 -Version 1.2.3 -Commit $commit -Part agent -Files '$exe' -Repo O/R -NoCatalog -Add 'game=$gz'"
    $null = & pwsh -NoProfile -Command $line 2>&1
    Yes '  and so is -Add on an agent Release' ($LASTEXITCODE -ne 0)

    # ---- Build-GameFiles -SkipStage -------------------------------------------------------
    $bg = Join-Path $Repo 'scripts/release/Build-GameFiles.ps1'
    $root = Join-Path $tmp 'gr'
    Put (Join-Path $root 'Game/Data/b.esp') 'b'
    Put (Join-Path $root 'Game/Data/a.esp') 'a'
    Put (Join-Path $root 'Game/Data/Platform/Plugins/x.dll') 'x'
    Put (Join-Path $root 'Game/Data/Platform/Plugins/x.pdb') 'symbols'
    Put (Join-Path $root 'Game/skse64_loader.exe') 'l'
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g1') -Root $root -Commit $commit -SkipStage 2>&1
    $rc1 = $LASTEXITCODE
    (Get-Item -LiteralPath (Join-Path $root 'Game/Data/a.esp')).LastWriteTimeUtc = [DateTime]::new(2020, 5, 5, 0, 0, 0, [DateTimeKind]::Utc)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g2') -Root $root -Commit $commit -SkipStage 2>&1
    $rc2 = $LASTEXITCODE
    $z1 = Join-Path $tmp 'g1/game.zip'; $z2 = Join-Path $tmp 'g2/game.zip'
    Yes 'Build-GameFiles.ps1 writes game.zip and game-files.json' ($rc1 -eq 0 -and $rc2 -eq 0 -and (Test-Path -LiteralPath $z1) -and (Test-Path -LiteralPath (Join-Path $tmp 'g1/game-files.json')))
    $sameGame = (Test-Path -LiteralPath $z2) -and (Sha $z1) -eq (Sha $z2) -and (Sha (Join-Path $tmp 'g1/game-files.json')) -eq (Sha (Join-Path $tmp 'g2/game-files.json'))
    if (-not $sameGame) {
        $j1 = Join-Path $tmp 'g1/game-files.json'; $j2 = Join-Path $tmp 'g2/game-files.json'
        if ((Sha $j1) -ne (Sha $j2)) {
            Write-Host "    game-files.json differs: g1 sha $(Sha $j1) vs g2 sha $(Sha $j2)"
        }
        if ((Test-Path -LiteralPath $z2) -and (Sha $z1) -ne (Sha $z2)) {
            $b1 = [IO.File]::ReadAllBytes($z1); $b2 = [IO.File]::ReadAllBytes($z2)
            $firstDiff = -1
            $minLen = [Math]::Min($b1.Length, $b2.Length)
            for ($idx = 0; $idx -lt $minLen; $idx++) {
                if ($b1[$idx] -ne $b2[$idx]) { $firstDiff = $idx; break }
            }
            if ($firstDiff -ge 0) {
                Write-Host ("    game.zip differs at byte {0} (0x{0:x}): 0x{1:x2} in g1 vs 0x{2:x2} in g2 (len {3} vs {4})" -f $firstDiff, $b1[$firstDiff], $b2[$firstDiff], $b1.Length, $b2.Length)
            } else {
                Write-Host ("    game.zip differs in length: {0} vs {1}" -f $b1.Length, $b2.Length)
            }
        }
    }
    Yes '  the same bytes when built twice, whatever the files'' times' $sameGame
    $list = [IO.File]::ReadAllText((Join-Path $tmp 'g1/game-files.json')) | ConvertFrom-Json
    $paths = @($list.files | ForEach-Object { $_.path })
    Yes '  the list is sorted by path, in forward slashes, with each file''s sha256' (($paths -join ',') -eq 'Data/Platform/Plugins/x.dll,Data/a.esp,Data/b.esp,skse64_loader.exe' -and
        @($list.files)[1].sha256 -eq (Sha (Join-Path $root 'Game/Data/a.esp')) -and $list.commit -eq $commit -and $list.schema -eq 1)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $za = [IO.Compression.ZipFile]::OpenRead($z1)
    try { $names = @($za.Entries | ForEach-Object { $_.FullName }); $times = @($za.Entries | ForEach-Object { $_.LastWriteTime.Year } | Sort-Object -Unique) } finally { $za.Dispose() }
    Yes '  the zip holds the same files in the same order, at one fixed time' (($names -join ',') -eq ($paths -join ',') -and ($times -join ',') -eq '2000')
    Yes '  and no *.pdb' (-not ($names -like '*.pdb') -and -not ($paths -like '*.pdb'))
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g3') -Root (Join-Path $tmp 'nothing') -Commit $commit -SkipStage 2>&1
    Yes '  a root with no game folder stops it' ($LASTEXITCODE -ne 0)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g4') -Root $root -Commit 'abc' -SkipStage 2>&1
    Yes '  and so does a commit that is not 40 hex' ($LASTEXITCODE -ne 0)
    Yes '  with no record staged and no Release before, nothing is gone' ($list.PSObject.Properties['gone'] -and @($list.gone).Count -eq 0)

    # What the release no longer ships (#4825; Build-GameFiles.ps1, WHAT IS
    # GONE): the record's :gone: as it says it, files the Release before
    # listed and this one does not by the sha256 they had, and the sha256
    # entries the Release before carried, unless the record has a word on
    # the path. A path the list ships is never gone.
    $shaA = 'a' * 64; $shaB = 'b' * 64; $shaC = 'c' * 64; $shaD = 'd' * 64
    Put (Join-Path $root 'record/record.json') (([ordered]@{
        'Data\a.esp' = '1:' + (Sha (Join-Path $root 'Game/Data/a.esp'))
        ':gone:Data\old.esp' = 'always'
        ':gone:Data\b.esp' = 'removed'
        ':gone:Data\named.esp' = 'removed'
        ':gone:Data\Interface\skyui\config.txt' = $shaA
    }) | ConvertTo-Json)
    $prevList = Join-Path $tmp 'prev/game-files.json'
    Put $prevList (([ordered]@{ schema = 1; commit = $commit; channel = 'dev'; from = 'r1'
        files = @([ordered]@{ path = 'Data/a.esp'; size = 1; sha256 = $shaA }, [ordered]@{ path = 'Data/dropped.esp'; size = 1; sha256 = $shaB },
                  [ordered]@{ path = 'Data/old.esp'; size = 1; sha256 = $shaC }, [ordered]@{ path = 'Data/Thornswood-Last.esp'; size = 1; sha256 = $shaC })
        gone = @([ordered]@{ path = 'Data/carried.esp'; value = $shaD }, [ordered]@{ path = 'Data/word.esp'; value = 'removed' },
                 [ordered]@{ path = 'Data/named.esp'; value = $shaD }, [ordered]@{ path = 'Data/Interface/racesex_menu.swf'; value = $shaB },
                 [ordered]@{ path = 'Data/meshes/actors/character/behaviors/0_master.hkx'; value = $shaD })
    }) | ConvertTo-Json -Depth 4)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g5') -Root $root -Commit $commit -SkipStage -PreviousList $prevList 2>&1
    $rc5 = $LASTEXITCODE
    $g5 = if ($rc5 -eq 0) { [IO.File]::ReadAllText((Join-Path $tmp 'g5/game-files.json')) | ConvertFrom-Json } else { $null }
    $gone = if ($null -ne $g5) { @($g5.gone | ForEach-Object { $_.path + '=' + $_.value }) -join ',' } else { '' }
    # The built behavior file ships in every release since #4571, so the gone
    # before's sha256 for it is carried like any file of ours.
    Yes ('Build-GameFiles.ps1 lists what is gone, sorted by path: ' + $gone) ($rc5 -eq 0 -and
        $gone -eq ("Data/carried.esp=$shaD,Data/dropped.esp=$shaB,Data/meshes/actors/character/behaviors/0_master.hkx=$shaD,Data/named.esp=removed,Data/old.esp=always"))
    # Nor anything the launcher makes on each computer (#4798), whichever list
    # named it: the record, the files before or the gone before.
    Yes '  and none of the menus or Thornswood-Last.esp, which the launcher makes on each computer' ($rc5 -eq 0 -and
        $gone -notmatch 'skyui|racesex_menu|Thornswood-Last')
    Yes '  and the game zip is the same bytes, the gone list being only in the list' ($rc5 -eq 0 -and (Sha (Join-Path $tmp 'g5/game.zip')) -eq (Sha $z1))
    $badList = Join-Path $tmp 'prev/bad.json'
    Put $badList (([ordered]@{ schema = 1; files = @([ordered]@{ path = 'Data/x.esp'; size = 1; sha256 = 'nope' }) }) | ConvertTo-Json -Depth 4)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g6') -Root $root -Commit $commit -SkipStage -PreviousList $badList 2>&1
    Yes '  a list before that names a file without a sha256 stops it' ($LASTEXITCODE -ne 0)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'g7') -Root $root -Commit $commit -SkipStage -PreviousList (Join-Path $tmp 'prev/none.json') 2>&1
    Yes '  and so does a list before that is not there' ($LASTEXITCODE -ne 0)

    # THE LOCKED FILES (#4571, Build-GameFiles.ps1): what the ship root builds
    # is named under "locked", with its size and sha256, and never zipped; the
    # zip carries the list as Data/Platform/thornswood-locked.txt, so a change
    # to a locked file alone still changes game.zip; a locked path is never
    # gone while it is named, and one the release before named is gone once it
    # is not.
    $lr = Join-Path $tmp 'gl'
    Put (Join-Path $lr 'Game/Data/a.esp') 'a'
    $body = Join-Path $lr 'Game/Data/meshes/actors/character/character assets/femalebody_0.nif'
    Put $body 'a body'
    Put (Join-Path $lr 'Game/Data/meshes/actors/character/behaviors/0_master.hkx') 'a graph'
    $lprev = Join-Path $tmp 'prev/locked-before.json'
    Put $lprev (([ordered]@{ schema = 1; commit = $commit; channel = 'dev'; from = 'r1'; files = @()
        gone = @([ordered]@{ path = 'Data/meshes/actors/character/character assets/femalebody_0.nif'; value = $shaA })
        locked = @([ordered]@{ path = 'Data/meshes/actors/character/character assets/malebody_0.nif'; size = 1; sha256 = $shaB },
                   [ordered]@{ path = 'Data/meshes/actors/character/behaviors/0_master.hkx'; size = 1; sha256 = $shaC }) }) | ConvertTo-Json -Depth 4)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'gl1') -Root $lr -Commit $commit -SkipStage -PreviousList $lprev 2>&1
    $rcl = $LASTEXITCODE
    $gl = if ($rcl -eq 0) { [IO.File]::ReadAllText((Join-Path $tmp 'gl1/game-files.json')) | ConvertFrom-Json } else { $null }
    $lockedPaths = if ($gl) { @($gl.locked | ForEach-Object { $_.path }) -join ',' } else { '' }
    Yes ('locked: the built body and graph are named under locked, sorted: ' + $lockedPaths) ($rcl -eq 0 -and
        $lockedPaths -eq 'Data/meshes/actors/character/behaviors/0_master.hkx,Data/meshes/actors/character/character assets/femalebody_0.nif' -and
        @($gl.locked)[1].sha256 -eq (Sha $body) -and [int64]@($gl.locked)[1].size -eq (Get-Item -LiteralPath $body).Length)
    $lz = Join-Path $tmp 'gl1/game.zip'
    $lnames = @(); $note = ''
    if (Test-Path -LiteralPath $lz) {
        $za = [IO.Compression.ZipFile]::OpenRead($lz)
        try {
            $lnames = @($za.Entries | ForEach-Object { $_.FullName })
            $ne = $za.GetEntry('Data/Platform/thornswood-locked.txt')
            if ($ne) { $sr = New-Object IO.StreamReader($ne.Open()); try { $note = $sr.ReadToEnd() } finally { $sr.Dispose() } }
        } finally { $za.Dispose() }
    }
    Yes '  and neither is in game.zip or among its files' (@($lnames | Where-Object { $_ -like 'Data/meshes/*' }).Count -eq 0 -and
        @($gl.files | Where-Object { $_.path -like 'Data/meshes/*' }).Count -eq 0 -and ($lnames -contains 'Data/a.esp'))
    Yes '  the zip carries the locked list, one sha256, size and path a line' ($note -match ('(?m)^' + (Sha $body) + ' \d+ Data/meshes/actors/character/character assets/femalebody_0\.nif$') -and
        @($gl.files | Where-Object { $_.path -eq 'Data/Platform/thornswood-locked.txt' }).Count -eq 1)
    $lgone = if ($gl) { @($gl.gone | ForEach-Object { $_.path + '=' + $_.value }) -join ',' } else { '' }
    Yes ('  a locked path named now is never gone, and one named before and not now is: ' + $lgone) ($lgone -eq
        "Data/meshes/actors/character/character assets/malebody_0.nif=$shaB")
    $lsha1 = if (Test-Path -LiteralPath $lz) { Sha $lz } else { '' }
    Put $body 'another body'
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'gl2') -Root $lr -Commit $commit -SkipStage 2>&1
    Yes '  a change to a locked file alone changes game.zip, so the merge release is made' ($LASTEXITCODE -eq 0 -and $lsha1 -and
        (Test-Path -LiteralPath (Join-Path $tmp 'gl2/game.zip')) -and (Sha (Join-Path $tmp 'gl2/game.zip')) -ne $lsha1)
    Put (Join-Path $lr 'record/locked.json') (([ordered]@{ schema = 1; record = 'r1'; files = @([ordered]@{ path = 'Data/a.esp'; size = 1; sha256 = $shaA }) }) | ConvertTo-Json -Depth 4)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'gl3') -Root $lr -Commit $commit -SkipStage 2>&1
    Yes '  a locked list naming a file Ship-Rules.ps1 does not lock stops it' ($LASTEXITCODE -ne 0)
    Put (Join-Path $lr 'record/locked.json') (([ordered]@{ schema = 1; record = 'r1'; files = @([ordered]@{ path = 'Data/meshes/actors/character/character assets/malebody_1.nif'; size = 7; sha256 = $shaD }) }) | ConvertTo-Json -Depth 4)
    $null = & pwsh -NoProfile -File $bg -Out (Join-Path $tmp 'gl4') -Root $lr -Commit $commit -SkipStage 2>&1
    $gl4 = if ($LASTEXITCODE -eq 0) { [IO.File]::ReadAllText((Join-Path $tmp 'gl4/game-files.json')) | ConvertFrom-Json } else { $null }
    Yes '  and one New-FeedRoot.ps1 listed but did not fetch is named from the list' ($gl4 -and
        @($gl4.locked | Where-Object { $_.path -like '*malebody_1.nif' -and $_.sha256 -eq $shaD -and [int64]$_.size -eq 7 }).Count -eq 1)
    Yes 'the merge release stages without the locked files (-Locked Skip)' ([IO.File]::ReadAllText($bg) -match 'New-FeedRoot\.ps1''\) -Channel dev -Root \$Root -Locked Skip')

    # ---- the workflow ----------------------------------------------------------------------
    $wf = Get-MergeReleaseText
    Yes 'merge-release.yml runs on main for the game, the launcher, the records and the bot pass' ($wf -match "(?m)^\s+branches: \[main\]\s*$" -and
        $wf -match "(?m)^\s+- 'game/\*\*'\s*$" -and $wf -match "(?m)^\s+- 'launcher/\*\*'\s*$" -and $wf -match "(?m)^\s+- 'records/\*\*'\s*$" -and $wf -match "(?m)^\s+- 'scripts/bot/Bot-Pass\.js'\s*$")
    . (Join-Path $Repo 'scripts/mods/ContentPaths.ps1')
    $content = Get-ThornswoodContentPaths -Repo $Repo -Tool 'scripts/mods/Add-ContentRecords.py'
    $push = [regex]::Match($wf, '(?ms)^  push:\s*\r?\n(?<body>.*?)(?=^  \w+:|\z)').Groups['body'].Value
    $pushPaths = @([regex]::Matches($push, "(?m)^      - '([^']+)'\r?$") | ForEach-Object { $_.Groups[1].Value })
    $unwatched = @(foreach ($path in $content.Paths) {
        $watched = $false
        foreach ($pattern in $pushPaths) {
            $prefix = $pattern.TrimStart('!')
            $recursive = $prefix.EndsWith('/**', [StringComparison]::Ordinal)
            if ($recursive) { $prefix = $prefix.Substring(0, $prefix.Length - 3) }
            if ($path -ceq $prefix -or ($recursive -and $path.StartsWith($prefix + '/', [StringComparison]::Ordinal))) {
                $watched = -not $pattern.StartsWith('!')
            }
        }
        if (-not $watched) { $path }
    })
    Yes ('every content build input triggers a release' + $(if ($unwatched) { ' (missing ' + ($unwatched -join ', ') + ')' })) (-not $unwatched)
    $self = @('Build-GameFiles.ps1', 'Build-SetupFiles.ps1', 'Source-Notice.ps1', 'MergeRelease.ps1', 'New-SignedManifest.ps1', 'Build-Launcher.ps1', 'Go.ps1', 'Build-Front.ps1') | Where-Object { $wf -notmatch ("(?m)^\s+- 'scripts/release/" + [regex]::Escape($_) + "'\s*$") }
    Yes ('  and for the scripts it runs that decide what is built' + $(if ($self) { ': not ' + ($self -join ', ') } else { '' })) (-not $self)
    Yes '  and for a new step after a deploy, carried as the part after with the gate''s verbs (#5186)' ($wf -match "(?m)^\s+- 'deploy/after/\*\.json'\s*$" -and
        $wf.Contains("Get-ChildItem -LiteralPath 'deploy\after' -Filter '*.json'") -and $wf.Contains("'after=' + (Resolve-Path 'scripts\vps\gate\verbs.json').Path"))
    # A run in progress is never cancelled (#6008): with merges landing every
    # 5 minutes and a release taking 10, cancelling meant no release at all
    # (22 runs cancelled in a row on 12 Nov). GitHub keeps the newest waiting.
    # On the release job (#5191), after the content job finds the box's build.
    Yes '  in the release environment, on main only, after the box''s content build is found, one run at a time, a newer merge waiting for the run in progress (#6008)' ($wf -match '(?m)^\s+environment: release\s*$' -and $wf.Contains("if: `${{ github.ref == 'refs/heads/main' && ") -and $wf -match '(?m)^\s+needs: content\s*$' -and $wf -match '(?m)^\s+group: merge-release\s*$' -and $wf -match '(?m)^\s+cancel-in-progress: false\s*$' -and $wf -notmatch '(?m)^\s+cancel-in-progress: true\s*$')
    # GitHub refuses the run's token a tag on a commit with a workflow file
    # that is on no branch (#5398, measured whole for #10042). So the first
    # step holds the merge's files on the branch release-build, before
    # anything is built, and the tag is made at the end whatever main did.
    $holdAt = $wf.IndexOf('- name: Hold this merge''s workflow files on the branch release-build'); $buildAt = $wf.IndexOf('- name: Write the notes from the merged pull requests')
    $tagStepAt = $wf.IndexOf('- name: Put the release''s tag on this merge'); $publishAt = $wf.IndexOf('- name: Publish the Release')
    # The build is one step of the workflow itself, its action not yet written in.
    $own = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/merge-release.yml')).Replace("`r", '')
    Yes 'the merge''s workflow files are held on a branch before anything is built, and nothing is built without that' ($holdAt -gt 0 -and $buildAt -gt $holdAt -and
        $own.Contains("        id: build`n        if: `${{ steps.hold.outputs.held == 'yes' }}`n        uses: ./.github/actions/build-release`n"))
    # Five steps wait on the tag: the Release, main's held package and its
    # tag (kept and made only for a Release that is out), and the two
    # Deployments.
    Yes 'the tag is made after the build and before the Release goes out, and five steps wait on it' ($tagStepAt -gt $buildAt -and $publishAt -gt $tagStepAt -and
        ([regex]::Matches($wf, [regex]::Escape("if: `${{ steps.tagged.outputs.release == 'yes'"))).Count -eq 5)
    # The Release is tried on a copy of dev while it is a draft (#10109). A
    # step's if without a status function is success(): every step before it
    # passed, so a trial that failed leaves the tag and the Release unmade.
    $draftAt = $wf.IndexOf('- name: Put the Release on a draft'); $trialAt = $wf.IndexOf('- name: Ask the box to try it on a copy of dev (a Deployment to Trial)')
    $triedAt = $wf.IndexOf('- name: The box tried it (the Deployment''s status)'); $goneAt = $wf.IndexOf('- name: Take away the draft that was not published')
    Yes 'a Release is put on a draft, tried on a copy of dev, and only then tagged and published (#10109)' ($draftAt -gt $buildAt -and $trialAt -gt $draftAt -and $triedAt -gt $trialAt -and $tagStepAt -gt $triedAt -and
        $wf.Substring($trialAt, 200).Contains("if: `${{ steps.draft.outputs.id != '' && steps.changed.outputs.dev == 'yes' }}") -and
        $wf.Substring($triedAt, 200).Contains("if: `${{ steps.trial.outputs.id != '' }}") -and
        $wf.Substring($tagStepAt, 200).Contains("if: `${{ steps.draft.outputs.id != '' }}") -and
        $wf.Substring($draftAt, $publishAt - $draftAt) -notmatch 'continue-on-error|always\(\)|failure\(\)|cancelled\(\)')
    Yes '  and a draft that did not go out is taken away, whatever stopped it' ($goneAt -gt $publishAt -and
        $wf.Substring($goneAt, 260).Contains("if: `${{ always() && steps.draft.outputs.id != '' && steps.out.outputs.published != 'yes' }}"))
    Yes 'nothing compares this merge''s workflow files with main''s any more' (-not $wf.Contains('.github/workflows/*'))
    Yes 'the run may start another of main''s newest merge' ($wf -match '(?m)^\s+actions: write\s*$' -and $wf -match '(?m)^  workflow_dispatch:\s*$')
    # Both steps run as GitHub runs them, over a stand-in gh that answers
    # each call by what it asks for and writes down what it was asked.
    function StepText([string]$Name) {
        $ls = $wf -split "`r?`n"; $out = @(); $in = $null
        $r = [array]::IndexOf($ls, ($ls | Where-Object { $_.Trim() -ceq "- name: $Name" } | Select-Object -First 1))
        if ($r -lt 0) { return '' }
        while ($r -lt $ls.Count -and $ls[$r] -notmatch '^\s+run: \|\s*$') { $r++ }
        for ($i = $r + 1; $i -lt $ls.Count; $i++) {
            if ($ls[$i] -match '^\s*$') { $out += ''; continue }
            $lead = $ls[$i].Length - $ls[$i].TrimStart().Length
            if ($null -eq $in) { $in = $lead }
            if ($lead -lt $in) { break }
            $out += $ls[$i].Substring($in)
        }
        return ($out -join "`n")
    }
    $mine = 'a' * 40; $newer = 'b' * 40
    $refusal = 'gh: Resource not accessible by integration (HTTP 403)'
    function RunStep([string]$Name, [hashtable]$Say, [hashtable]$More = @{}) {
        $w = Join-Path $tmp ('gh-step-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path $w | Out-Null
        $out = Join-Path $w 'output'; $sum = Join-Path $w 'summary'; $log = Join-Path $w 'asked'
        foreach ($f in $out, $sum, $log) { Put $f '' }
        $gh = @'
function gh {
  $line = $args -join ' '
  Add-Content -LiteralPath $env:STEP_ASKED -Value $line
  $say = $env:STEP_SAY | ConvertFrom-Json -AsHashtable
  $in = [array]::IndexOf($args, '--input')
  if ($in -ge 0) { Add-Content -LiteralPath $env:STEP_ASKED -Value ([IO.File]::ReadAllText($args[$in + 1])) }
  $key = if ($line -match 'matching-refs/heads/release-build') { 'there' } elseif ($line -match '--method DELETE') { 'delete' } elseif ($line -match 'releases/\d+ --jq \.draft') { 'still' } elseif ($line -match '^release upload') { 'upload' } elseif ($line -match '/statuses') { 'status' } elseif ($line -match '--method (POST|PATCH)') { 'write' } elseif ($line -match 'commits/main') { 'main' } elseif ($line -match '^workflow run') { 'start' } else { throw "not a call the stand-in knows: $line" }
  $a = $say[$key]
  if ($null -eq $a) { throw "nobody expected this call: $line" }
  $global:LASTEXITCODE = [int]$a[0]
  if ($a[0] -ne 0) { Write-Error ([string]$a[1]) -ErrorAction Continue } else { $a[1] }
}
'@
        $file = Join-Path $w 'step.ps1'
        Put $file ("`$ErrorActionPreference = 'stop'`n" + $gh + "`n" + (StepText $Name) + "`nif ((Test-Path -LiteralPath variable:\LASTEXITCODE)) { exit `$LASTEXITCODE }`n")
        $set = @{ GITHUB_OUTPUT = $out; GITHUB_STEP_SUMMARY = $sum; GITHUB_REPOSITORY = 'O/R'; RELEASE_SHA = $mine; TAG = 'build-1.3.9'; STEP_ASKED = $log; STEP_SAY = ($Say | ConvertTo-Json -Compress) }
        $set.RUNNER_TEMP = $w; foreach ($k in $More.Keys) { $set[$k] = $More[$k] }
        $old = @{}; foreach ($k in $set.Keys) { $old[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $set[$k]) }
        try { $said = & (Get-Process -Id $PID).Path -NoProfile -command ". '$file'" 2>&1 | Out-String; $code = $LASTEXITCODE }
        finally { foreach ($k in $old.Keys) { [Environment]::SetEnvironmentVariable($k, $old[$k]) } }
        return [pscustomobject]@{ Code = $code; Said = $said; Out = [IO.File]::ReadAllText($out).Trim(); Sum = [IO.File]::ReadAllText($sum); Asked = [IO.File]::ReadAllText($log) }
    }
    $hold = 'Hold this merge''s workflow files on the branch release-build'
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build'); write = @(0, $mine) }
    Yes ('  the branch is moved to this merge, whatever it was on, and main is not asked about' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0 -and $r.Out -ceq 'held=yes' -and $r.Asked.Contains("--method PATCH repos/O/R/git/refs/heads/release-build -f sha=$mine -F force=true"))
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build-old'); write = @(0, $mine) }
    Yes '  and made when it is not there, a longer name beside it not taken for it' ($r.Code -eq 0 -and $r.Out -ceq 'held=yes' -and $r.Asked.Contains("--method POST repos/O/R/git/refs -f ref=refs/heads/release-build -f sha=$mine"))
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build'); write = @(1, $refusal); main = @(0, $newer); start = @(0, '') }
    Yes '  files on no branch any more: a run of main''s newest merge is started, and nothing is built' ($r.Code -eq 0 -and $r.Out -ceq 'held=no' -and $r.Asked.Contains('workflow run merge-release.yml --repo O/R --ref main'))
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build'); write = @(1, $refusal); main = @(0, $newer); start = @(1, 'no') }
    Yes '  and it fails when that run cannot be started' ($r.Code -eq 1 -and -not $r.Out)
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build'); write = @(1, $refusal); main = @(0, $mine) }
    Yes '  a refusal on main''s own tip is an error, never a run started again' ($r.Code -eq 1 -and -not $r.Out -and $r.Said -match 'could not be put on')
    $r = RunStep $hold @{ there = @(0, 'refs/heads/release-build'); write = @(1, 'gh: Server Error (HTTP 502)'); main = @(0, $newer) }
    Yes '  and so is any other answer' ($r.Code -eq 1 -and -not $r.Out)
    # A hotfix counts numbers too (#9810): GitHub makes a tag once, and the
    # run that finds its number gone releases nothing.
    $put = 'Put the release''s tag on this merge'
    $r = RunStep $put @{ write = @(0, $mine) }
    Yes '  the tag is asked for on this merge, with no look at where main is' ($r.Code -eq 0 -and $r.Out -ceq 'release=yes' -and $r.Asked.Trim() -ceq "api --method POST repos/O/R/git/refs -f ref=refs/tags/build-1.3.9 -f sha=$mine --jq .object.sha")
    $r = RunStep $put @{ write = @(1, 'gh: Reference already exists (HTTP 422)'); start = @(0, '') }
    Yes '  a number a hotfix took starts a run of main''s newest merge and releases nothing' ($r.Code -eq 0 -and $r.Out -ceq 'release=no' -and $r.Asked.Contains('workflow run merge-release.yml'))
    $r = RunStep $put @{ write = @(1, $refusal) }
    Yes '  and any other refusal is an error' ($r.Code -eq 1 -and -not $r.Out -and $r.Said -match 'could not be made on')
    # The draft, its trial and what becomes of it (#10109).
    $made = Join-Path $tmp 'made'; New-Item -ItemType Directory -Force -Path (Join-Path $made 'assets') | Out-Null
    Put (Join-Path $made 'assets' 'manifest.json') '{}'; Put (Join-Path $made 'notes.md') "Fixed ""the"" door`nand a second line"
    $step = 'Put the Release on a draft'; $env2 = @{ DIR = $made; NOTES = (Join-Path $made 'notes.md') }
    $r = RunStep $step @{ write = @(0, '77'); upload = @(0, '') } $env2
    $sent = @($r.Asked -split "`n" | Where-Object { $_.StartsWith('{') })[0] | ConvertFrom-Json
    Yes ('the draft is a prerelease of this merge, never latest, with the notes as its body and every file on it' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0 -and $r.Out -ceq 'id=77' -and
        $r.Asked.Contains('api --method POST repos/O/R/releases --input') -and $sent.draft -eq $true -and $sent.prerelease -eq $true -and $sent.make_latest -ceq 'false' -and
        $sent.tag_name -ceq 'build-1.3.9' -and $sent.target_commitish -ceq $mine -and $sent.body -ceq "Fixed ""the"" door`nand a second line" -and $r.Asked.Contains('release upload build-1.3.9 ') -and $r.Asked.Contains('manifest.json'))
    $r = RunStep $step @{ write = @(0, '77'); upload = @(1, 'no') } $env2
    Yes '  one its files could not go on is an error, and is named so it is taken away' ($r.Code -eq 1 -and $r.Out -ceq 'id=77')
    $r = RunStep $step @{ write = @(1, 'no') } $env2
    Yes '  and so is one GitHub did not make' ($r.Code -eq 1 -and -not $r.Out)
    $r = RunStep 'Ask the box to try it on a copy of dev (a Deployment to Trial)' @{ write = @(0, '88') } @{ DRAFT = '77'; PARTS = 'gamemode' }
    $sent = @($r.Asked -split "`n" | Where-Object { $_.StartsWith('{') })[0] | ConvertFrom-Json
    Yes ('the trial is a Deployment to Trial that names the draft by its id' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0 -and $r.Out -ceq 'id=88' -and $sent.environment -ceq 'Trial' -and
        $sent.ref -ceq $mine -and $sent.payload.release -ceq 'build-1.3.9' -and $sent.payload.draft -eq 77 -and $sent.payload.draft -isnot [string] -and -not $sent.production_environment)
    $tried = 'The box tried it (the Deployment''s status)'
    function Said([string]$State, [string]$Words) { ConvertTo-Json -Compress -InputObject @([ordered]@{ state = $State; description = $Words; creator = @{ login = 'box' } }) }
    $r = RunStep $tried @{ status = @(0, (Said 'success' 'build-1.3.9 on a copy of dev: bot pass: 21 of 21 passed')) } @{ ID = '88' }
    Yes ('  a trial that passed lets the release go on' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0)
    $r = RunStep $tried @{ status = @(0, (Said 'failure' 'not applied: the bot pass failed at loads: the server ended')) } @{ ID = '88' }
    Yes '  one that failed stops it, in the box''s own words, and says nothing was published' ($r.Code -eq 1 -and $r.Said.Contains('the bot pass failed at loads: the server ended') -and $r.Said.Contains('nothing of it was published') -and $r.Sum.Contains('did not pass on a copy of dev'))
    $r = RunStep $tried @{ status = @(0, (Said 'inactive' 'not tried: deployment 89 came after it')) } @{ ID = '88' }
    Yes '  and so does one the box passed over' ($r.Code -eq 1)
    $r = RunStep 'Publish the Release' @{ write = @(0, 'build-1.3.9') } @{ DRAFT = '77' }
    Yes ('the draft that was tried is the one published, as a prerelease, never as latest' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0 -and $r.Out -ceq 'published=yes' -and
        $r.Asked.Trim() -ceq 'api --method PATCH repos/O/R/releases/77 -F draft=false -F prerelease=true -f make_latest=false --jq .tag_name')
    $r = RunStep 'Publish the Release' @{ write = @(1, 'no') } @{ DRAFT = '77' }
    Yes '  and one GitHub did not publish is an error' ($r.Code -eq 1 -and -not $r.Out)
    $gone = 'Take away the draft that was not published'
    $r = RunStep $gone @{ still = @(0, 'true'); delete = @(0, '') } @{ DRAFT = '77' }
    Yes ('the draft that did not go out is deleted by its id' + $(if ($r.Code) { ': ' + $r.Said })) ($r.Code -eq 0 -and $r.Asked.Contains('api --method DELETE repos/O/R/releases/77 --silent'))
    $r = RunStep $gone @{ still = @(0, 'false') } @{ DRAFT = '77' }
    Yes '  a Release that is out is never deleted, and that is an error' ($r.Code -eq 1 -and -not $r.Asked.Contains('DELETE'))
    $r = RunStep $gone @{ still = @(1, 'no') } @{ DRAFT = '77' }
    Yes '  nor one GitHub says nothing about' ($r.Code -eq 1 -and -not $r.Asked.Contains('DELETE'))
    $notes = $wf.IndexOf('Collect-ReleaseNotes.ps1'); $build = $wf.IndexOf('Build-Launcher.ps1 -Root')
    Yes 'the notes are written before anything is built, and "none" from every pull request is the one line' ($notes -gt 0 -and $build -gt $notes -and $wf.Contains('if ($rc -eq 3)') -and $wf.Contains("QUIET_NOTE: 'Various bug fixes and improvements'"))
    # The notes step itself, run the way GitHub runs a pwsh step: its text
    # between "$ErrorActionPreference = 'stop'" and "exit $LASTEXITCODE",
    # by pwsh -command, over a stand-in Collect-ReleaseNotes.ps1 that answers
    # each exit code. Run 41362111729 (1 Nov 2026) stopped on exit 3, which
    # the step had already taken as "nothing to tell".
    $lines = $wf -split "`r?`n"
    $at = [array]::IndexOf($lines, ($lines | Where-Object { $_ -match '^\s+- name: Write the notes from the merged pull requests\s*$' } | Select-Object -First 1))
    $step = @()
    if ($at -ge 0) {
        $r = $at; while ($r -lt $lines.Count -and $lines[$r] -notmatch '^\s+run: \|\s*$') { $r++ }
        $indent = $null
        for ($i = $r + 1; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match '^\s*$') { $step += ''; continue }
            $lead = $lines[$i].Length - $lines[$i].TrimStart().Length
            if ($null -eq $indent) { $indent = $lead }
            if ($lead -lt $indent) { break }
            $step += $lines[$i].Substring($indent)
        }
    }
    Yes 'the notes step''s script is found in merge-release.yml' ($step.Count -gt 3 -and ($step -join "`n").Contains('Collect-ReleaseNotes.ps1'))
    $pwsh = (Get-Process -Id $PID).Path
    $stepEnv = 'RUNNER_TEMP', 'GITHUB_OUTPUT', 'GITHUB_SHA', 'RELEASE_SHA', 'GITHUB_REPOSITORY', 'SINCE', 'QUIET_NOTE'
    $before = @{}; foreach ($v in $stepEnv) { $before[$v] = [Environment]::GetEnvironmentVariable($v) }
    foreach ($case in @(@{ Code = 0; Ok = $true; Says = 'a note' }, @{ Code = 3; Ok = $true; Says = 'nothing to tell' }, @{ Code = 2; Ok = $false; Says = 'a pull request with no line' }, @{ Code = 1; Ok = $false; Says = 'GitHub unread' })) {
        $w = Join-Path $tmp ('notes-step-' + $case.Code)
        Put (Join-Path $w 'scripts/release/Collect-ReleaseNotes.ps1') ("param([string]`$Since, [string]`$Until, [string]`$Repo, [string]`$OutFile)`nif (`$OutFile -and $($case.Code) -eq 0) { [IO.File]::WriteAllText(`$OutFile, 'a note') }`nexit $($case.Code)`n")
        $rt = Join-Path $w 'runner-temp'; New-Item -ItemType Directory -Force -Path $rt | Out-Null
        $out = Join-Path $w 'github-output'; Put $out ''
        $file = Join-Path $w 'step.ps1'
        Put $file ("`$ErrorActionPreference = 'stop'`n" + ($step -join "`n") + "`nif ((Test-Path -LiteralPath variable:\LASTEXITCODE)) { exit `$LASTEXITCODE }`n")
        $env:RUNNER_TEMP = $rt; $env:GITHUB_OUTPUT = $out; $env:GITHUB_SHA = $commit; $env:RELEASE_SHA = $commit; $env:GITHUB_REPOSITORY = 'ThornswoodRP/Thornswood'; $env:SINCE = ''
        $env:QUIET_NOTE = 'Various bug fixes and improvements'
        Push-Location $w
        try { $null = & $pwsh -NoProfile -command ". '$file'" 2>&1; $code = $LASTEXITCODE } finally { Pop-Location }
        $said = [IO.File]::ReadAllText($out)
        $notesFile = Join-Path $rt 'notes.md'
        if ($case.Ok) {
            $body = if (Test-Path -LiteralPath $notesFile) { [IO.File]::ReadAllText($notesFile) } else { '' }
            $want = if ($case.Code -eq 3) { $env:QUIET_NOTE } else { 'a note' }
            Yes ("  the step goes on after $($case.Says) (exit $($case.Code)), with the notes file named (step exit $code)") ($code -eq 0 -and $said.Contains('file=' + $notesFile) -and $body.StartsWith($want))
        } else {
            Yes ("  the step stops on $($case.Says) (exit $($case.Code)) and names no notes file (step exit $code)") ($code -ne 0 -and -not $said.Contains('file='))
        }
    }
    foreach ($v in $stepEnv) { [Environment]::SetEnvironmentVariable($v, $before[$v]) }
    # Whether the launcher moved is its source number against the one the
    # Release before's manifest recorded (Test-MergeReleaseVelopack, checked
    # above), so each manifest records the number for the next run.
    Yes 'the launcher is carried when no package is made, held to the manifest and the signature check' (
        $wf.Contains('try { $ver = Get-LauncherVersion -RepoDir . }') -and $wf.Contains('Get-PublishSignRefusal') -and
        $wf.Contains('Test-MergeReleaseVelopack -LauncherVersion $ver -GameZipSha256 $env:GAME_SHA -Previous $pm') -and
        ([regex]::Matches($wf, 'New-SignedManifest\.ps1 [^\n]*-LauncherVersion \$env:LAUNCHER_VERSION')).Count -eq 2 -and
        $wf.Contains('LAUNCHER_VERSION: ${{ steps.launcher.outputs.version }}') -and $wf.Contains('Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value ("version=" + $ver)'))
    Yes '  and built with the package''s version when one is (#4825), then signed through Sign-OnRunner.ps1' ($wf.Contains('Build-Launcher.ps1 -Root $root -NoSign -NoPause -Version $env:VERSION') -and
        $wf.Contains('VERSION: ${{ steps.names.outputs.velopack }}') -and $wf.Contains('./scripts/release/Sign-OnRunner.ps1 -Path @(Get-ChildItem -LiteralPath $dir -File'))
    Yes '  and a launcher built for no package, or a package with a carried launcher, stops the run' ($wf.Contains('if ($velopack -ne $env:LAUNCHER_BUILT)'))
    $gameAt = $wf.IndexOf('- name: Build the game files over dev''s last release'); $launcherAt = $wf.IndexOf('- name: The launcher, built and signed or carried')
    Yes 'the game files are built first, against the Release before''s list held to its manifest (#4825)' ($gameAt -gt 0 -and $launcherAt -gt $gameAt -and
        $wf.Contains("gh release download `$env:PREVIOUS -R `$env:GITHUB_REPOSITORY -p 'game-files.json'") -and $wf.Contains("`$a['PreviousList'] = `$plist") -and
        $wf.Contains('is not the one its manifest names'))
    $setupAt = $wf.IndexOf('- name: Build the files the install reads beside the game files')
    Yes 'the setup files are built on every run before the launcher step, which builds a package when dev''s differ from the package dev is on (#6298)' (
        $setupAt -gt $gameAt -and $launcherAt -gt $setupAt -and -not $wf.Substring($setupAt, 900).Contains('if: ${{') -and
        $wf.Contains('SETUP_DEV_LIST: ${{ steps.setup.outputs.dev_list }}') -and
        $wf.Contains('$setupMoved = Test-MergeReleaseSetupChanged -SetupFiles $setupNow -Before $setupBefore') -and
        $wf.Contains('$list = "setup-files.$ch.json"') -and $wf.Contains('gh release download $at -R $env:GITHUB_REPOSITORY -p $list -D $sdir --clobber') -and $wf.Contains('is not the one its manifest names') -and
        $wf.Contains('$on = Get-MergeReleaseDevPackage -Releases $rels') -and
        $wf -match "(?m)^\s+- 'scripts/release/Reference-List\.ps1'\s*$")
    Yes 'the setup files are built for dev and for main' ($wf.Contains("foreach (`$ch in 'dev', 'main')") -and
        $wf.Contains("Build-SetupFiles.ps1 -Out `$out -GameRoot (Join-Path `$env:RUNNER_TEMP 'game-root') -Channel `$ch") -and $wf.Contains('"setup-files.$ch.json"'))
    Yes 'Velopack is pinned and packs both channels from the same files, signing its programs only' ($wf -match "VPK_VERSION: '\d+\.\d+\.\d+'" -and $wf.Contains('--channel $ch') -and
        -not $wf.Contains('--noInst') -and $wf.Contains("--signExclude '[\\/]Game[\\/]'") -and $wf.Contains('Sign-OnRunner.ps1') -and $wf.Contains('--signParallel 1'))
    Yes '  dev with a delta from the release dev is on, main whole' ($wf.Contains("-p `$was.Name -p 'releases.dev.json' -D `$out") -and $wf.Contains("`$delta = 'BestSpeed'") -and
        $wf.Contains("`$delta = 'None'") -and $wf.Contains('--delta $delta'))
    Yes '  dev''s installer published as Thornswood-Dev-Setup.exe, main''s held as Thornswood-Setup.exe' ($wf.Contains("'Thornswood-Dev-Setup.exe'") -and $wf.Contains("'Thornswood-Setup.exe'") -and
        $wf.Contains("'velopack=' + `$_.FullName") -and $wf.Contains("'main=' + `$_.FullName"))
    Yes '  and runs only when the launcher or the game files changed' ($wf.Contains("if: `${{ steps.changed.outputs.velopack == 'yes' }}") -and $wf.Contains("`$changed -contains 'launcher' -or `$changed -contains 'game'"))
    $publishAt = $wf.IndexOf('- name: Publish the Release'); $keepAt = $wf.IndexOf('- name: Keep main''s package for the approval')
    Yes 'main''s package is attested and kept as a GitHub Package for the approval, once the Release is out, never published here (#5181, #3399)' ($keepAt -gt $publishAt -and $publishAt -gt 0 -and
        $wf.Contains('subject-path: ${{ steps.files.outputs.held_subjects }}') -and $wf -notmatch 'name: main-\$\{\{' -and
        $wf.Contains('Push-MainPackage -Folder $env:HELD -Tag $env:TAG -Commit $env:RELEASE_SHA') -and $wf.Contains('HELD: ${{ steps.files.outputs.held }}') -and
        $wf -match '(?m)^\s+packages: write\s*$' -and
        $wf.Contains("Get-ChildItem -LiteralPath (Join-Path `$env:DIR 'assets') -File"))
    Yes 'a merge packs main''s launcher again when its newest package has no main tag, and the parts step releases that launcher' (
        $wf.Contains('$reach = Test-MainPackageReachable -Tag $env:PREVIOUS -Manifest $pm') -and $wf.Contains('("repack=" + $(if ($repack)') -and
        $wf.Contains('LAUNCHER_REPACK: ${{ steps.launcher.outputs.repack }}') -and $wf.Contains("if (`$env:LAUNCHER_REPACK -eq 'yes' -and `$changed -notcontains 'launcher')") -and
        $wf.IndexOf("if (`$env:LAUNCHER_REPACK -eq 'yes'") -lt $wf.IndexOf("`$velopack = `$(if (`$changed -contains 'launcher'"))
    $tagAt = $wf.IndexOf('- name: Tag main''s package for the approval (main-<tag>)')
    Yes '  and its tag main-<tag> is made on this merge as the package is kept, the tag promote-main.yml publishes on' ($tagAt -gt $keepAt -and $keepAt -gt 0 -and
        $wf.Contains('-f "ref=refs/tags/main-$($env:TAG)" -f "sha=$($env:RELEASE_SHA)"') -and
        $wf.Substring($tagAt, 200).Contains("if: `${{ steps.tagged.outputs.release == 'yes' && steps.files.outputs.held != '' }}"))
    Yes 'every file of the Release is attested, by a pinned action' ($wf -match 'uses: actions/attest-build-provenance@[0-9a-f]{40} # v' -and $wf.Contains('subject-path: ${{ steps.files.outputs.subjects }}') -and
        $wf -match '(?m)^\s+id-token: write\s*$' -and $wf -match '(?m)^\s+attestations: write\s*$')
    Yes 'a merge that changed nothing publishes nothing' ($wf.Contains("release=") -and ([regex]::Matches($wf, [regex]::Escape("if: `${{ steps.changed.outputs.release == 'yes' }}"))).Count -ge 4)
    Yes 'the Deployment goes to Dev with the Release''s tag, which the agent applies' ($wf.Contains("environment = 'Dev'") -and $wf.Contains('payload = [ordered]@{ release = $env:TAG }'))
    # The site, the Discord bot and voice (#5190, #5187).
    $appsAt = $wf.IndexOf('- name: Zip the site, the Discord bot and voice'); $stampAt = $wf.IndexOf('- name: Stamp the gamemode and see what changed')
    Yes 'the site, the Discord bot and voice are zipped by App-Part.ps1 before the parts are compared' ($appsAt -gt 0 -and $stampAt -gt $appsAt -and
        $wf.Contains("foreach (`$p in 'site', 'discord', 'voice')") -and $wf.Contains('./scripts/release/App-Part.ps1 -Part $p -Out $zip'))
    Yes '  and each is a part of every Release' ($wf.Contains('"site=$($env:SITE_ZIP)", "discord=$($env:DISCORD_ZIP)", "voice=$($env:VOICE_ZIP)"'))
    $appPaths = @(@('site/server.js', 'site/lib/**', 'site/public/**', 'site/data/site/**', 'records/**', 'bot/bot.py', 'bot/bot_*.py', 'bot/dev-channel.txt', 'bot/news-channel.txt', 'bot/staff-channel.txt', 'bot/requirements.txt', 'bot/assets/join-card.png',
        'voice/voice-server.js', 'voice/headlines.js', 'scripts/vps/Server-Log.js', 'scripts/release/App-Part.ps1') | Where-Object { $wf -notmatch ("(?m)^\s+- '" + [regex]::Escape($_) + "'\s*$") })
    Yes ('  and a merge that changes one of their files starts it' + $(if ($appPaths) { ': not ' + ($appPaths -join ', ') } else { '' })) ($appPaths.Count -eq 0)
    Yes 'dev gets a Deployment only when a part dev runs changed' ($wf.Contains("if: `${{ steps.tagged.outputs.release == 'yes' && steps.changed.outputs.dev == 'yes' }}") -and
        $wf.Contains("`$dev = @(`$changed | Where-Object { `$_ -notin 'site', 'discord' })"))
    Yes 'the site and the bot each get a Deployment of their own with the part beside the tag' ($wf.Contains("`$where = @{ site = 'Site'; discord = 'Discord bot' }") -and
        $wf.Contains('payload = [ordered]@{ release = $env:TAG; part = $part }') -and $wf.Contains("if: `${{ steps.tagged.outputs.release == 'yes' && steps.changed.outputs.apps != '' }}"))
    # The tables the gamemode reads (#5191) ride the gamemode part.
    Yes 'the gamemode part carries gamemode-tables.zip, zipped by App-Part.ps1, in the compare and the signed Release' ($wf.Contains('./scripts/release/App-Part.ps1 -Part tables -Out $tables') -and
        $wf.Contains('-Part gamemode -Files $gm, $stamp, $tables -BotFiles') -and $wf.Contains('-Part gamemode -Files $env:GAMEMODE, $env:STAMP, $env:TABLES -BotFiles') -and
        $wf.Contains('TABLES: ${{ steps.changed.outputs.tables }}'))
    $tz1 = Join-Path $tmp 'tables1/gamemode-tables.zip'; $tz2 = Join-Path $tmp 'tables2/gamemode-tables.zip'
    & pwsh -NoProfile -File (Join-Path $Repo 'scripts/release/App-Part.ps1') -Part tables -Out $tz1 -RepoDir $Repo *> $null; $e1 = $LASTEXITCODE
    Start-Sleep -Milliseconds 1100
    & pwsh -NoProfile -File (Join-Path $Repo 'scripts/release/App-Part.ps1') -Part tables -Out $tz2 -RepoDir $Repo *> $null; $e2 = $LASTEXITCODE
    $want = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'game/gamemode-tables') -File -Filter '*.json' | Where-Object { $_.Name -cmatch '^[A-Z][A-Z0-9_]*\.json$' } | ForEach-Object { $_.Name } | Sort-Object)
    $got = @()
    if ($e1 -eq 0 -and (Test-Path -LiteralPath $tz1)) {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $z = [IO.Compression.ZipFile]::OpenRead($tz1); try { $got = @($z.Entries | ForEach-Object { $_.FullName } | Sort-Object) } finally { $z.Dispose() }
    }
    Yes ('  with every table at the top of the zip (' + $want.Count + ' tables)') ($e1 -eq 0 -and $want.Count -gt 0 -and (($got -join '|') -ceq ($want -join '|')))
    Yes '  and the same tables give the same bytes, so a merge that changed none leaves the gamemode part unchanged' ($e2 -eq 0 -and (Test-Path -LiteralPath $tz2) -and
        (Get-FileHash -LiteralPath $tz1).Hash -eq (Get-FileHash -LiteralPath $tz2).Hash)
    $wfs = @(Get-ChildItem -LiteralPath (Join-Path $Repo '.github/workflows') -Filter *.yml -File | Where-Object { [IO.File]::ReadAllText($_.FullName) -match 'Record-Deployment|gamemode-release' } | ForEach-Object { $_.Name })
    Yes ('no other workflow records a Deployment or names the old gamemode release' + $(if ($wfs) { ': ' + ($wfs -join ', ') } else { '' })) ($wfs.Count -eq 0 -or ($wfs.Count -eq 2 -and $wfs -contains 'merge-release.yml' -and $wfs -contains 'release-files.yml' -and
        -not ([IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/release-files.yml'))).Contains('deployments: write')))
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail -gt 0) { exit 1 }
exit 0
