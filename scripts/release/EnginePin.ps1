<#
  EnginePin.ps1

  What moves the engine pin by itself (#5148), dot-sourced by
  Update-EnginePin.ps1, Write-EnginePinText.ps1 and .github\workflows\engine-pin.yml.

  WHY. Until #5148 every fork merge waited on six hand steps before it reached
  a release: wait for the fork's push build, run engine.yml, take its records
  (Get-EngineRecords.ps1), build the front again (Build-Front.ps1 -Record),
  type the new commit, the server's SHA256 and its build time into four places
  in THIRD-PARTY.md and one in site\data\site\credits.md, and open the pin pull
  request. Fixes sat merged in the fork for hours or days while nobody was
  there to do it, and the hand-typed lines went stale: on 31 Oct THIRD-PARTY.md
  still named an engine.yml run three pins old.

  WHAT IS HERE.
    Get-EnginePinFacts      what the records in a checkout say the pin is
    Get-EnginePinBlocks     the text each marked block of the two pages holds
    Update-EnginePinText    writes those blocks, or with -Check names the ones
                            that differ, so a hand edit inside one is caught
    Get-EnginePinStep       what engine-pin.yml does next, from GitHub's answers
    Get-EnginePinCure       whether a merge to main can cure a red pin, so
                            engine-pin-cured.yml starts a look (#10179)
    Get-EngineMainRuns      the Release Main runs and the engine it was built with
    Get-EngineNoticeStep    whether the page names that engine (#6464)
    Get-EnginePinNotes      the fork pull requests a pin brings in, the
                            Thornswood issues they name, their Test tasks,
                            authored known issues and Release note lines

  THE MARKED BLOCKS. A block is the lines between
      <!-- engine-pin:<name> -->   and   <!-- /engine-pin:<name> -->
  (each marker on its own line, spaces in front allowed). Everything between
  the two is written from the records and never by hand; everything outside
  is the page's own text. The site leaves the marker lines out of what it
  serves (forMode in site\server.js).

  Reads only what it is given: GitHub through the $Get script block the caller
  passes (a path in, the answer as objects out), files through the checkout.
#>

# The release note rules a pull request's "Release note:" line is held to
# (#5179); a fork pull request carries one too (plan part 8). The one copy,
# tools\ReleaseNotes\NoteRules.cs, which pwsh compiles here (#5354).
Add-Type -Path (Join-Path $PSScriptRoot '../../tools/ReleaseNotes/NoteRules.cs')

$EnginePinBranch = 'engine-pin/next'
$EnginePinThornswood = 'ThornswoodRP/Thornswood'
$EnginePinPages = @('THIRD-PARTY.md', 'site/data/site/credits.md')
$EnginePinBlockNames = [ordered]@{
    'THIRD-PARTY.md'            = @('fork', 'front', 'front-packages', 'servers', 'source', 'ports', 'libraries')
    'site/data/site/credits.md' = @('credits')
}

function Read-EnginePinJson([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "there is no $Path" }
    return ([IO.File]::ReadAllText($Path) | ConvertFrom-Json)
}

# The measured file associations and licence labels, not a fixed library list.
function Get-EnginePinLicenceRows($Record, [string]$Kind) {
    $group = $Record.PSObject.Properties[$Kind]
    if (-not $group -or -not @($group.Value.PSObject.Properties).Count) { throw "client-licences.json has no $Kind" }
    $heading = if ($Kind -eq 'ports') { 'as its port declares it' } else { 'as its folder or package gives it' }
    $rows = @("| Library | Version | Licence, $heading | In |", '|---|---|---|---|')
    [string[]]$names = @($group.Value.PSObject.Properties.Name)
    [Array]::Sort($names, [StringComparer]::Ordinal)
    foreach ($name in $names) {
        $p = $group.Value.PSObject.Properties[$name].Value
        $version = if ($Kind -eq 'libraries' -and $p.kind -eq 'fork') { "the fork's" } else { [string]$p.version }
        $licence = if ($p.licence) { [string]$p.licence } else { 'not declared; its text is in `' + $name + '.txt`' }
        [string[]]$files = @($p.in | ForEach-Object { (([string]$_).Replace('/', '\') -split '\\')[-1] })
        if (-not $files.Count) { throw "client-licences.json lists $name in no client file" }
        [Array]::Sort($files, [StringComparer]::Ordinal)
        $where = (@($files | ForEach-Object { '`' + $_ + '`' }) -join ', ')
        $rows += "| $name | $version | $licence | $where |"
    }
    return $rows
}

# What the records in the checkout at $Repo say the pin is. Throws when they
# do not name one commit, the same way Check-Records.ps1 and
# tests\test-one-engine.js would.
function Get-EnginePinFacts([string]$Repo) {
    $rec = Join-Path $Repo 'records'
    $s = Read-EnginePinJson (Join-Path $rec 'server-build.json')
    $c = Read-EnginePinJson (Join-Path $rec 'client-build.json')
    $f = Read-EnginePinJson (Join-Path $rec 'front-build.json')
    $l = Read-EnginePinJson (Join-Path $rec 'client-licences.json')
    $commit = ([string]$s.source.commit).ToLowerInvariant()
    if ($commit -notmatch '^[0-9a-f]{40}$') { throw 'records\server-build.json names no fork commit (source.commit)' }
    if (-not $commit.StartsWith(([string]$c.forkCommit).ToLowerInvariant()) -or -not [string]$c.forkCommit) { throw "records\client-build.json names $($c.forkCommit), not $commit" }
    if (([string]$f.forkCommit).ToLowerInvariant() -ne $commit) { throw "records\front-build.json is the build of $($f.forkCommit), not ${commit}: run Build-Front.ps1 -Record" }
    if (-not [string]$l.forkCommit -or ([string]$l.forkCommit).ToLowerInvariant() -ne ([string]$c.forkCommit).ToLowerInvariant()) { throw 'records\client-licences.json does not name the client build commit' }
    $base = ([string]$s.source.upstreamBase).ToLowerInvariant()
    if ($base -notmatch '^[0-9a-f]{40}$') { throw 'records\server-build.json names no upstream base (source.upstreamBase)' }
    $sha = ([string]$s.sha256).ToLowerInvariant()
    if ($sha -notmatch '^[0-9a-f]{64}$') { throw 'records\server-build.json gives no SHA256 of the server module' }
    $built = $s.builtUtc
    if ($built -is [DateTime]) { $built = $built.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') }
    $repoUrl = ([string]$s.source.repo) -replace '\.git$', ''
    if ($repoUrl -notmatch '^https://github\.com/[^/]+/[^/]+$') { throw "records\server-build.json names the fork as '$($s.source.repo)'" }
    $files = @($f.files.PSObject.Properties)
    $bytes = [long]0
    foreach ($p in $files) { $bytes += [long]$p.Value.bytes }
    # build.js changes whenever the fork's skymp5-front does (#6200: fork pull
    # request 192 changed main.scss and the pin stopped on the old hash typed
    # beside the block), so its size and hash are written from the record too.
    $js = $f.files.'build.js'
    if (-not $js) { throw 'records\front-build.json holds no build.js' }
    $jsSha = ([string]$js.sha256).ToLowerInvariant()
    if ($jsSha -notmatch '^[0-9a-f]{64}$') { throw 'records\front-build.json gives no SHA256 of build.js' }
    $packageNames = [string[]]@($f.packages.PSObject.Properties.Name)
    if (-not $packageNames.Count) { throw 'records/front-build.json names no bundled packages' }
    [Array]::Sort($packageNames, [StringComparer]::Ordinal)
    $packageRows = @('| Package | Version | Licence, as its package.json declares it | Text |', '|---|---|---|---|')
    foreach ($name in $packageNames) {
        $p = $f.packages.PSObject.Properties[$name].Value
        if (-not $p.package -or -not $p.version) { throw "records/front-build.json gives no package or version for $name" }
        $licence = if ($p.licence) { [string]$p.licence } else { 'not declared' }
        $packageRows += '| ' + $p.package + ' | ' + $p.version + ' | ' + $licence + ' | `' + $name + '.txt` |'
    }
    return [pscustomobject]@{
        Commit = $commit; Short = $commit.Substring(0, 8)
        Base = $base; BaseShort = $base.Substring(0, 8)
        ServerSha256 = $sha; ServerBuilt = [string]$built
        Fork = $repoUrl; Branch = [string]$s.source.branch
        FrontFiles = $files.Count; FrontBytes = $bytes
        FrontJsBytes = [long]$js.bytes; FrontJsSha256 = $jsSha
        FrontPackageRows = $packageRows
        PortRows = @(Get-EnginePinLicenceRows $l 'ports')
        LibraryRows = @(Get-EnginePinLicenceRows $l 'libraries')
    }
}

# The commit "On our servers" says main still runs, read out of the page as
# it is. A pin move never changes what main runs, since main runs what its
# last release carried; engine-pin.yml writes the line from what Main runs
# (Get-EngineMainRuns) at every pin and after every promotion (#6464).
function Get-EnginePinMain([string]$Repo) {
    $p = Join-Path $Repo 'THIRD-PARTY.md'
    $t = [IO.File]::ReadAllText($p)
    $m = [regex]::Match($t, 'Main remains on `([0-9a-f]{40})`')
    if ($m.Success) { return $m.Groups[1].Value }
    $m = [regex]::Match($t, 'Main runs `([0-9a-f]{40})` as well')
    if ($m.Success) { return $m.Groups[1].Value }
    throw 'THIRD-PARTY.md "On our servers" says neither "Main remains on" nor "Main runs ... as well", so which engine main runs is not known'
}

# The text of a file GitHub's contents API gave (base64, in lines).
function Get-EnginePinFileText($File) {
    $b64 = ([string](Get-EnginePinValue $File 'content')) -replace '\s', ''
    return [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64))
}

# What Main runs (#6464): the newest Deployment to Main that names a Release
# and whose newest status is success, the commit it deployed (promote-main.yml
# makes it on the commit the Release's signed manifest names), and the engine
# that commit's records\server-build.json names, which is the engine that
# Release was built with. A newer Deployment that failed or is still going
# does not count: Main still runs the one before it. A page of waits must
# not hide the commit to build a hotfix on (#9810). Read only.
function Get-EngineMainRuns([scriptblock]$Get) {
    $repo = $EnginePinThornswood
    for ($page = 1; ; $page++) {
        $list = @(& $Get "repos/$repo/deployments?environment=Main&per_page=100&page=$page" | ForEach-Object { $_ })
        foreach ($d in $list) {
            if (-not $d) { continue }
            $p = Get-EnginePinValue $d 'payload'
            if ($p -is [string]) { try { $p = $p | ConvertFrom-Json } catch { continue } }
            $release = [string](Get-EnginePinValue $p 'release')
            if ($release -notmatch '^build-1\.3\.\d{1,5}$') { continue }
            $st = @(& $Get ("repos/{0}/deployments/{1}/statuses?per_page=1" -f $repo, $d.id) | ForEach-Object { $_ })
            if (-not $st.Count -or [string](Get-EnginePinValue $st[0] 'state') -ne 'success') { continue }
            $commit = ([string](Get-EnginePinValue $d 'sha')).ToLowerInvariant()
            if ($commit -notmatch '^[0-9a-f]{40}$') { throw "Deployment $($d.id) to Main, of $release, names no commit" }
            $f = & $Get ("repos/{0}/contents/records/server-build.json?ref={1}" -f $repo, $commit)
            $text = Get-EnginePinFileText $f
            $engine = ([string]($text | ConvertFrom-Json).source.commit).ToLowerInvariant()
            if ($engine -notmatch '^[0-9a-f]{40}$') { throw "records\server-build.json at $commit, the commit of $release, names no engine commit" }
            return [pscustomobject]@{ Release = $release; Commit = $commit; Engine = $engine; Deployment = [long]$d.id }
        }
        if ($list.Count -lt 100) { break }
    }
    throw 'no Deployment to Main of a build Release ended in success, so which engine Main runs is not known'
}

# Whether "On our servers" names the engine Main runs, once the pin itself
# needs nothing (#6464). A promotion changes what Main runs without a commit
# here, and the page's Main line is read back from the page itself
# (Get-EnginePinMain), so only this brings it up to Main.
#   pinned:       the page already names it;
#   notice:       it does not, and engine-pin/next does not carry the fix, so
#                 make writes it on main's head;
#   notice-ready: engine-pin/next is one commit that names it, and behind
#                 main only in a way a pin would not be made again for
#                 (Get-EnginePinStale); Pr is its open pull request, if any.
function Get-EngineNoticeStep([string]$PageMain, $Main, [scriptblock]$Get) {
    $r = [ordered]@{ Step = 'pinned'; Pr = $null; Why = '' }
    $short = $Main.Engine.Substring(0, 12)
    if ($PageMain -eq $Main.Engine) { $r.Why = "THIRD-PARTY.md names $short, the engine of $($Main.Release), which Main runs"; return [pscustomobject]$r }
    $why = "Main runs $($Main.Release), built with engine $short, and THIRD-PARTY.md names $($PageMain.Substring(0, 12))"
    $branch = [uri]::EscapeDataString($EnginePinBranch)
    $ours = @(& $Get ("repos/{0}/pulls?state=open&head={1}:{2}" -f $EnginePinThornswood, $EnginePinThornswood.Split('/')[0], $branch) | ForEach-Object { $_ } | Where-Object { $_ }) | Select-Object -First 1
    $r.Pr = if ($ours) { [int]$ours.number } else { $null }
    $not = ''
    $cmp = $null
    # Only GitHub's "no such branch" means there is none; any other answer stops the look.
    try { $cmp = & $Get ("repos/{0}/compare/main...{1}" -f $EnginePinThornswood, $branch) } catch { if ($_.Exception.Message -notmatch 'Not Found|HTTP 404') { throw }; $cmp = $null }
    if (-not $cmp) { $not = "there is no $EnginePinBranch" }
    elseif ([int](Get-EnginePinValue $cmp 'ahead_by') -ne 1) { $not = "$EnginePinBranch is not one commit on main" }
    else {
        $f = & $Get ("repos/{0}/contents/THIRD-PARTY.md?ref={1}" -f $EnginePinThornswood, $branch)
        $t = Get-EnginePinFileText $f
        $m = [regex]::Match($t, 'Main (remains on|runs) `([0-9a-f]{40})`')
        if (-not ($m.Success -and $m.Groups[2].Value -eq $Main.Engine)) { $not = "$EnginePinBranch does not name it" }
        elseif ([int](Get-EnginePinValue $cmp 'behind_by') -gt 0) {
            $stale = Get-EnginePinStale $ours $Get
            if ($stale) { $not = "$EnginePinBranch is behind main and $stale" }
        }
    }
    if ($not) { $r.Step = 'notice'; $r.Why = "$why; $not, so make writes it on main's head"; return [pscustomobject]$r }
    $r.Step = 'notice-ready'
    $r.Why = "$why; $EnginePinBranch already names it" + $(if ($r.Pr) { ", in pull request #$($r.Pr)" } else { ', and no pull request is open from it' })
    return [pscustomobject]$r
}

# The text of each block, by name, as lines (no line ends).
function Get-EnginePinBlocks($Facts, [string]$Main) {
    $F = $Facts.Commit; $S = $Facts.Short; $B = $Facts.BaseShort; $u = $Facts.Fork
    $compare = "$u/compare/$B...$S"
    $mainLine = if ($Main -eq $F) { @("  claim. Main runs ``$F`` as well.") } else { @("  claim. Main remains on ``$Main`` until this goes", '  out.') }
    $source = @("$u/tree/$F")
    if ($Main -ne $F) { $source += @('', 'For the engine Main runs until then:', '', "$u/tree/$Main") }
    return [ordered]@{
        fork = @(
            'The six files recorded in `records\client-build.json` correspond to',
            "$u, branch ``$($Facts.Branch)``,",
            "commit ``$S`` (in full, ``$F``). That",
            "is upstream skyrim-multiplayer/skymp at ``$B`` with Thornswood's changes on",
            'top, and every one of those changes is in',
            "$compare.")
        front = @(
            ('{0} files, {1} bytes, from commit' -f $Facts.FrontFiles, $Facts.FrontBytes.ToString('N0', [Globalization.CultureInfo]::InvariantCulture)),
            "``$S``, the commit the client record names.",
            ('Its build.js is {0}' -f $Facts.FrontJsBytes.ToString('N0', [Globalization.CultureInfo]::InvariantCulture)),
            'bytes, sha256',
            "``$($Facts.FrontJsSha256)``, and every")
        'front-packages' = @($Facts.FrontPackageRows)
        servers = @(
            '- The game server''s native module, `scam_native.node`, recorded in',
            '  `records\server-build.json`, is AGPL-3.0. That record and the client record',
            "  name ``$F`` on the public fork. The",
            '  server module and the six client files were built from that commit, which',
            "  is upstream at ``$B`` with every change in",
            "  $compare. Each change",
            '  is a merged pull request of the fork, and the pull request here that moved',
            '  the pin lists the ones it brought in.',
            '  The server module''s SHA256',
            "  is ``$($Facts.ServerSha256)``, built",
            "  $($Facts.ServerBuilt). This is the recorded next release, not a deployment") + $mainLine
        source = $source
        ports = @($Facts.PortRows)
        libraries = @($Facts.LibraryRows)
        credits = @(
            'The server''s engine recorded for the next release, `scam_native.node`, is',
            'built from one commit,',
            "[``$S``]($u/tree/$F).",
            'That commit starts from',
            "[SkyMP](https://github.com/skyrim-multiplayer/skymp) at ``$B``, and",
            "[every change Thornswood made]($compare)",
            'is the difference between the two.')
    }
}

# Writes every marked block of the two pages from the records, keeping each
# page's own line ends. With -Check it writes nothing and returns the blocks
# that differ (or are missing) as "<page> <block>" lines; without, it returns
# the pages it changed.
function Update-EnginePinText([string]$Repo, [string]$Main, [switch]$Check) {
    $facts = Get-EnginePinFacts $Repo
    if (-not $Main) { $Main = Get-EnginePinMain $Repo }
    if ($Main -notmatch '^[0-9a-f]{40}$') { throw "'$Main' is not a full commit for the engine main runs" }
    $blocks = Get-EnginePinBlocks $facts $Main
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($page in $EnginePinBlockNames.Keys) {
        $path = Join-Path $Repo $page
        $text = [IO.File]::ReadAllText($path)
        $nl = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
        $new = $text
        foreach ($name in $EnginePinBlockNames[$page]) {
            $re = [regex]('(?m)(^[ ]*<!-- engine-pin:' + $name + ' -->\r?\n)([\s\S]*?)(^[ ]*<!-- /engine-pin:' + $name + ' -->)')
            $ms = $re.Matches($new)
            if ($ms.Count -ne 1) {
                if ($Check) { $out.Add("$page $name (the page has $($ms.Count) of this block, not one)"); continue }
                throw "$page has $($ms.Count) blocks named engine-pin:$name, not one"
            }
            $want = (($blocks[$name] -join $nl) + $nl)
            if ($ms[0].Groups[2].Value -ne $want) {
                if ($Check) { $out.Add("$page $name") }
                $new = $new.Substring(0, $ms[0].Groups[2].Index) + $want + $new.Substring($ms[0].Groups[2].Index + $ms[0].Groups[2].Length)
            }
        }
        if (-not $Check -and $new -ne $text) {
            [IO.File]::WriteAllText($path, $new, (New-Object Text.UTF8Encoding($false)))
            $out.Add($page)
        }
    }
    return $out.ToArray()
}

function Get-EnginePinValue($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $p = $Object.PSObject.Properties[$Name]
    if ($p) { return $p.Value }
    return $null
}

# What engine-pin.yml does on this tick, from GitHub's answers through $Get
# and the commit main pins ($Pin). One of:
#   pinned     main pins the fork's head: nothing to do
#   aside      another open pull request moves engine/skymp past main's pin,
#              or off its line: it goes first
#   ready      engine-pin/next already pins the head and is not behind main
#              (Pr says whether a pull request is open from it)
#   building   the fork is still building the head, and no earlier head
#              since the pin is built either
#   no-build   the fork has no build of the head to record, or it ended red
#   record     the head is built and nothing recorded it: start engine.yml
#   recording  engine.yml is recording the head
#   pin        engine.yml recorded the head green: move the pin (Run)
#   queued     the head is recorded and the rolling pull request is queued
#   red        engine.yml's newest run for the head ended red
# Why says it in a sentence. A red is never started again by this: that run
# is a failure to fix at its cause, and the next fork head starts afresh.
#
# Head is the commit the step is about, and ForkHead the fork's head. They
# differ only while the head is still building. The fork's push build takes
# 20 to 45 minutes, so a fork merge inside that time would leave the pin
# waiting until merges stopped. On 1 Nov 2026 d566413 was built at 1:59 AM
# UTC and was the head until 561ca60 merged at 2:18 AM: no tick looked in
# between, and the pin waited again. So while the head builds, the newest
# earlier head since the pin that the fork built green
# (Find-EnginePinBuiltBefore) is recorded and pinned, and the head follows
# when its build ends.
function Find-EnginePinBuiltBefore([string]$Pin, [string]$ForkHead, [scriptblock]$Get) {
    $list = & $Get ("repos/{0}/actions/workflows/{1}/runs?event=push&branch={2}&status=success&per_page=10" -f $ForkEngineRepo, $ForkEngineWorkflow, [Uri]::EscapeDataString($ForkEngineBranch))
    $seen = @{}
    foreach ($run in @(@(Get-EnginePinValue $list 'workflow_runs') | Where-Object {
                $_ -and [string]$_.event -eq 'push' -and [string]$_.head_branch -eq $ForkEngineBranch -and [string]$_.conclusion -eq 'success' -and
                [string](Get-EnginePinValue (Get-EnginePinValue $_ 'repository') 'id') -eq [string]$ForkEngineRepoId
            } | Sort-Object { [long]$_.id } -Descending)) {
        $sha = ([string]$run.head_sha).ToLowerInvariant()
        if ($sha -notmatch '^[0-9a-f]{40}$' -or $sha -eq $ForkHead -or $sha -eq $Pin -or $seen[$sha]) { continue }
        $seen[$sha] = $true
        # On the branch's line from the pin to the head: the head is ahead
        # of it, and it is ahead of the pin. An older build, or one of a
        # commit the branch lost to a force push, is never the target.
        $toHead = & $Get ("repos/{0}/compare/{1}...{2}" -f $ForkEngineRepo, $sha, $ForkHead)
        if ([string](Get-EnginePinValue $toHead 'status') -ne 'ahead') { continue }
        $fromPin = & $Get ("repos/{0}/compare/{1}...{2}" -f $ForkEngineRepo, $Pin, $sha)
        # Not ahead of the pin, on the head's line: it and every older build
        # are the pin or behind it.
        if ([string](Get-EnginePinValue $fromPin 'status') -ne 'ahead') { break }
        $b = Find-ForkEngineBuild $sha $Get
        if ($b.State -eq 'found') { return [pscustomobject]@{ Commit = $sha; Build = $b } }
    }
    return $null
}

# Why engine-pin/next, behind main, has to be made again, or '' when it
# does not (Thornswood #4523): its pull request conflicts with main, or the
# newest run of the check main's ruleset requires for the build ended red at
# the branch's head, or its Release note is red only on temporary marks main
# no longer has (Get-EnginePinNote). Nothing else those two say counts: Test
# tasks and the rest of Release note read the pull request's own text, which
# a remake does not change. A check still queued or running, or green, is no
# reason, so a pin waiting on its checks or in the merge queue is never
# pushed over.
$EnginePinCheck = 'Build check result'
$EnginePinNoteCheck = 'Release note'
$EnginePinGood = @('success', 'skipped', 'neutral')
# The checkout of main whose temporary marks are read: this one. Both
# workflows that ask check out main.
$EnginePinTree = Join-Path $PSScriptRoot '../..'
function Get-EnginePinStale($Ours, [scriptblock]$Get) {
    if ($Ours) {
        $pr = & $Get ("repos/{0}/pulls/{1}" -f $EnginePinThornswood, $Ours.number)
        if ((Get-EnginePinValue $pr 'mergeable') -eq $false) { return "its pull request #$($Ours.number) conflicts with main" }
    }
    $red = Get-EnginePinRed $Get
    if ($red) { return ("its {0} at {1} ended {2}" -f $EnginePinCheck, $red.Sha.Substring(0, 12), $red.Run.conclusion) }
    $note = Get-EnginePinNote $Get
    if ($note.Cured) { return "its $($note.Why)" }
    return ''
}

# engine-pin/next's head, and its first parent, the main it was made on.
function Get-EnginePinHead([scriptblock]$Get) {
    $br = & $Get ("repos/{0}/branches/{1}" -f $EnginePinThornswood, [uri]::EscapeDataString($EnginePinBranch))
    $at = Get-EnginePinValue $br 'commit'
    $sha = ([string](Get-EnginePinValue $at 'sha')).ToLowerInvariant()
    if ($sha -notmatch '^[0-9a-f]{40}$') { throw "GitHub gave no head for $EnginePinBranch" }
    $base = ([string](Get-EnginePinValue (@(Get-EnginePinValue $at 'parents') | Select-Object -First 1) 'sha')).ToLowerInvariant()
    return [pscustomobject]@{ Sha = $sha; Base = $base }
}

# The newest run of one check at a commit once it has ended, or $null while
# there is none or it runs.
function Get-EnginePinEnded([string]$Sha, [string]$Check, [scriptblock]$Get) {
    $list = & $Get ("repos/{0}/commits/{1}/check-runs?check_name={2}" -f $EnginePinThornswood, $Sha, [uri]::EscapeDataString($Check))
    $run = @(@(Get-EnginePinValue $list 'check_runs') | Where-Object { $_ -and [string]$_.name -eq $Check } |
        Sort-Object { [long]$_.id } -Descending) | Select-Object -First 1
    if (-not $run -or [string]$run.status -ne 'completed') { return $null }
    return $run
}

# The newest run of the required check at engine-pin/next's head when it
# ended red, with that head and its first parent, the main it was made on.
# $null while there is none, it runs, or it is green.
function Get-EnginePinRed([scriptblock]$Get) {
    $at = Get-EnginePinHead $Get
    $run = Get-EnginePinEnded $at.Sha $EnginePinCheck $Get
    if (-not $run -or $EnginePinGood -contains [string]$run.conclusion) { return $null }
    return [pscustomobject]@{ Sha = $at.Sha; Base = $at.Base; Run = $run }
}

# A RELEASE NOTE THAT IS RED ON MAIN'S MARKS (#11127). Since #10723 that check
# also runs scripts\dev\Check-Temporary.js over the tree, and refuses a pull
# request that finishes an issue whose temporary log or test is still in. A
# pin finishes the issues its fork pull requests name, and the marks are
# main's, so a merge that takes them out turns the check green, on a new run
# only. On 29 Dec 2026 the pin #11074 was green on its build and red on two
# such marks, and the wake said "is not red".
#
# It goes by the marks in main as it is, not by what one merge changed: while
# main has one the pin was refused for, a remake would be red again and none is
# started, and a merge missed while a check ran is seen at the next one. A pin
# refused for anything of its own as well is left alone, and so is one whose
# build is not green, which Get-EnginePinRed answers for.
#
# Cured is true only when a remake can turn the check green; Why says what was
# seen, and is '' when the check is not red.
function Get-EnginePinNote([scriptblock]$Get) {
    function Saw([bool]$cured, [string]$why) { return [pscustomobject]@{ Cured = $cured; Why = $why } }
    $at = Get-EnginePinHead $Get
    $build = Get-EnginePinEnded $at.Sha $EnginePinCheck $Get
    if (-not $build -or $EnginePinGood -notcontains [string]$build.conclusion) { return (Saw $false '') }
    $run = Get-EnginePinEnded $at.Sha $EnginePinNoteCheck $Get
    if (-not $run -or $EnginePinGood -contains [string]$run.conclusion) { return (Saw $false '') }
    $what = "$EnginePinNoteCheck at $($at.Sha.Substring(0, 12)) ended $($run.conclusion)"
    $issues = @()
    foreach ($a in @(& $Get ("repos/{0}/check-runs/{1}/annotations?per_page=100" -f $EnginePinThornswood, $run.id) | ForEach-Object { $_ })) {
        # ".github" is the runner's own line, that a step ended red.
        if ([string](Get-EnginePinValue $a 'annotation_level') -ne 'failure' -or [string](Get-EnginePinValue $a 'path') -eq '.github') { continue }
        # Check-Temporary.js's words (judge), which test-5148-engine-pin.ps1 reads from it.
        if ([string](Get-EnginePinValue $a 'message') -notmatch 'this pull request finishes #(\d+), and what was added to find it is still here') {
            return (Saw $false "$what on the pull request's own text")
        }
        $issues += [int]$Matches[1]
    }
    $issues = @($issues | Sort-Object -Unique)
    if (-not $issues.Count) { return (Saw $false "$what on the pull request's own text") }
    $left = @(Get-EnginePinMarked $issues)
    if ($left.Count) { return (Saw $false ("$what on temporary marks main still has: #" + ($left -join ', #'))) }
    return (Saw $true ("$what on temporary marks main no longer has: #" + ($issues -join ', #')))
}

# Those of the issues that a TEMPORARY mark in main's checkout still names, as
# Check-Temporary.js reads the marks.
function Get-EnginePinMarked([int[]]$Issues) {
    $said = @(& node (Join-Path $PSScriptRoot '../dev/Check-Temporary.js') --tree $EnginePinTree --marked ($Issues -join ',') | ForEach-Object { [string]$_ })
    if ($LASTEXITCODE -ne 0) { throw ('the temporary marks of main could not be read: ' + ($said -join ' ')) }
    return @($said | Where-Object { $_ -match '^#\d+$' } | ForEach-Object { [int]$_.Substring(1) })
}

# A MERGE THAT CAN CURE A RED PIN (#10179). Get-EnginePinStep makes a red pin
# again on main as it is now, but only when a look runs, and a fix to main
# that does not move engine/skymp started none. On 23 Dec 2026 the pin of
# 7d1b479f was red only on test-temp-folder.ps1, which main's own fault failed
# (#10173); the fix (#10175) merged at 2:43 PM Mountain and the pin sat red.
#
# A look on every merge would make a pin that is red by its own fault again on
# every merge, about 25 jobs each time. So the wake asks what each merge can
# have changed. A merge's queue build runs the harnesses the merge can reach
# (Affected-Harnesses.js), and it merged, so they passed. One that ran a
# harness the pin is red on can have cured it. When the build of the main the
# pin was made on ran that harness green too, main was not at fault, and only
# a merge that changes the harness's own file can cure it. That also ends it:
# a pin made again on the merge that cured nothing is made on a main where
# the harness passed.
#
# $Commits are main's commits to ask about. $Ran takes the id of a run of
# build-pr.yml and gives the harnesses its report says ran, by their path in
# the checkout. A pin red on something that is no harness starts no look: those
# jobs run in every queue build, so main passes them and the fault is not its.
function Get-EnginePinQueueRan([string]$Sha, [scriptblock]$Get, [scriptblock]$Ran) {
    if ($Sha -notmatch '^[0-9a-f]{40}$') { return }
    $runs = & $Get ("repos/{0}/actions/workflows/build-pr.yml/runs?event=merge_group&status=success&head_sha={1}" -f $EnginePinThornswood, $Sha)
    $run = @(@(Get-EnginePinValue $runs 'workflow_runs') | Where-Object { $_ -and [string]$_.head_sha -eq $Sha } | Sort-Object { [long]$_.id } -Descending) | Select-Object -First 1
    if ($run) { & $Ran ([long]$run.id) }
}

# The harnesses a gate report (Nightly-Harnesses.ps1 -Report, #5295) says ran
# and passed, by their path in the checkout: a report names one in tests\ by
# its file name alone. One that only skipped tested nothing.
function Read-EnginePinReport([string]$Path) {
    $doc = New-Object System.Xml.XmlDocument
    $doc.Load($Path)
    foreach ($suite in $doc.DocumentElement.SelectNodes('testsuite')) {
        if ($suite.SelectSingleNode('testcase/failure') -or -not $suite.SelectSingleNode('testcase[not(skipped)]')) { continue }
        $name = $suite.GetAttribute('name') -replace '\\', '/'
        if ($name.Contains('/')) { $name } else { 'tests/' + $name }
    }
}

function Get-EnginePinCure([string[]]$Commits, [scriptblock]$Get, [scriptblock]$Ran) {
    function Said([bool]$wake, [string]$why) { return [pscustomobject]@{ Wake = $wake; Why = $why } }
    $owner = $EnginePinThornswood.Split('/')[0]
    $ours = @(& $Get ("repos/{0}/pulls?state=open&head={1}" -f $EnginePinThornswood, [uri]::EscapeDataString("${owner}:$EnginePinBranch")) | ForEach-Object { $_ } | Where-Object { $_ }) | Select-Object -First 1
    if (-not $ours) { return (Said $false "no pull request is open from $EnginePinBranch") }
    $pr = & $Get ("repos/{0}/pulls/{1}" -f $EnginePinThornswood, $ours.number)
    if ((Get-EnginePinValue $pr 'mergeable') -eq $false) { return (Said $true "pull request #$($ours.number) conflicts with main") }
    $red = Get-EnginePinRed $Get
    if (-not $red) {
        $note = Get-EnginePinNote $Get
        if ($note.Why) { return (Said $note.Cured "pull request #$($ours.number): $($note.Why)") }
        return (Said $false "pull request #$($ours.number) is not red")
    }

    if ([string](Get-EnginePinValue $red.Run 'details_url') -notmatch '/actions/runs/(\d+)') { throw "GitHub gave no run for $EnginePinCheck at $($red.Sha)" }
    $jobs = & $Get ("repos/{0}/actions/runs/{1}/jobs?filter=latest&per_page=100" -f $EnginePinThornswood, $Matches[1])
    $failed = @(foreach ($job in @(Get-EnginePinValue $jobs 'jobs')) {
            if (-not $job -or [string]$job.conclusion -ne 'failure' -or [string]$job.name -notmatch '^Gate harnesses') { continue }
            foreach ($note in @(& $Get ("repos/{0}/check-runs/{1}/annotations?per_page=100" -f $EnginePinThornswood, $job.id) | ForEach-Object { $_ })) {
                $path = ([string](Get-EnginePinValue $note 'path')) -replace '\\', '/'
                if ([string](Get-EnginePinValue $note 'annotation_level') -eq 'failure' -and $path -match '(^|/)test-[^/]+\.(ps1|js)$') { $path }
            }
        }) | Sort-Object -Unique
    if (-not @($failed).Count) { return (Said $false "pull request #$($ours.number) is red on no gate harness, so main is not at fault: $($red.Run.details_url)") }

    $green = @(Get-EnginePinQueueRan $red.Base $Get $Ran)
    foreach ($sha in @($Commits | Where-Object { $_ })) {
        $there = @(Get-EnginePinQueueRan $sha $Get $Ran)
        foreach ($h in @($failed | Where-Object { $there -contains $_ })) {
            if ($green -contains $h) {
                $c = & $Get ("repos/{0}/commits/{1}" -f $EnginePinThornswood, $sha)
                if (@(@(Get-EnginePinValue $c 'files') | ForEach-Object { [string]$_.filename }) -notcontains $h) { continue }
            }
            return (Said $true "pull request #$($ours.number) is red on $h, which passed in the merge queue's build of $($sha.Substring(0, 12))")
        }
    }
    return (Said $false "pull request #$($ours.number) is red on $(@($failed) -join ', '), and no merge looked at can have cured that")
}

function Get-EnginePinStep([string]$Pin, [scriptblock]$Get, [scriptblock]$IsQueued) {
    $fork = $ForkEngineRepo
    $branch = & $Get ("repos/{0}/branches/{1}" -f $fork, [uri]::EscapeDataString($ForkEngineBranch))
    $head = ([string](Get-EnginePinValue (Get-EnginePinValue $branch 'commit') 'sha')).ToLowerInvariant()
    if ($head -notmatch '^[0-9a-f]{40}$') { throw "GitHub gave no head for $fork $ForkEngineBranch" }
    $r = [ordered]@{ Step = ''; Head = $head; ForkHead = $head; Pin = $Pin; Run = $null; Pr = $null; Why = '' }
    $also = ''
    function Done($step, $why) { $r.Step = $step; $r.Why = $(if ($also) { $why.TrimEnd('.') + '.' + $also } else { $why }); return [pscustomobject]$r }
    if ($head -eq $Pin) { return (Done 'pinned' "main pins the fork's head $($head.Substring(0, 12)) already") }

    $ours = $null
    foreach ($p in @(& $Get ("repos/{0}/pulls?state=open&per_page=100" -f $EnginePinThornswood) | ForEach-Object { $_ })) {
        if (-not $p) { continue }
        $ref = [string](Get-EnginePinValue (Get-EnginePinValue $p 'head') 'ref')
        if ($ref -eq $EnginePinBranch) { $ours = $p; continue }
        $files = @(& $Get ("repos/{0}/pulls/{1}/files?per_page=100" -f $EnginePinThornswood, $p.number) | ForEach-Object { $_ })
        $moves = @($files | Where-Object { $_ -and [string]$_.filename -eq 'engine/skymp' }) | Select-Object -First 1
        if (-not $moves) { continue }
        # The files list compares the pull request with the main it was made
        # on, so a pull request that pinned a fork commit main has pinned
        # since still lists engine/skymp. It no longer moves anything, and
        # standing aside for it held every pin back for as long as it stayed
        # open: on 20 Dec 2026 draft #9355 pinned 340b7e4d, main pinned the
        # same commit at 5:37 PM UTC, and every look after said aside while
        # the fork's fixes merged behind it. Its entry's sha is the commit the
        # pull request pins; it goes first only when that is not main's pin
        # and not behind it.
        $to = ([string](Get-EnginePinValue $moves 'sha')).ToLowerInvariant()
        $how = ''
        if ($to -eq $Pin) { $how = 'identical' }
        elseif ($to -match '^[0-9a-f]{40}$') { $how = [string](Get-EnginePinValue (& $Get ("repos/{0}/compare/{1}...{2}" -f $fork, $Pin, $to)) 'status') }
        if ($how -ne 'identical' -and $how -ne 'behind') {
            $r.Pr = [int]$p.number
            return (Done 'aside' ("pull request #{0} ({1}) moves engine/skymp, so it goes first and this waits until it is merged or closed" -f $p.number, $p.html_url))
        }
    }
    $r.Pr = if ($ours) { [int]$ours.number } else { $null }
    $at = $null
    try { $at = & $Get ("repos/{0}/contents/engine/skymp?ref={1}" -f $EnginePinThornswood, [uri]::EscapeDataString($EnginePinBranch)) } catch { $at = $null }
    # A pin is ready only on main as it is now (Thornswood #4523). make builds
    # engine-pin/next on main's head of that moment, and nothing made it
    # again after, so a pin made before a fix to main kept that failure on
    # its pull request: on 10 Nov 2026 the pin of 3ac482a6 was made on
    # 252f47b at 6:01 AM UTC, #5719 fixed test-3196 and test-4161 on Windows
    # at 6:27, and the pin sat red on both with every look saying ready.
    # Behind main alone is no reason: main moves on every merge, so a green
    # or still-building pin would be made again for ever. A branch behind main
    # is made again on main's head, from the same record, only when its
    # pull request conflicts or a required check a remake can cure is red
    # (Get-EnginePinStale).
    if ($at) {
        $cmp = & $Get ("repos/{0}/compare/main...{1}" -f $EnginePinThornswood, $EnginePinBranch)
        $behindBy = [int](Get-EnginePinValue $cmp 'behind_by')
        if ($behindBy -gt 0) {
            $stale = Get-EnginePinStale $ours $Get
            if ($stale) {
                $also += (" {0} is {1} commit(s) behind main and {2}, so it is made again on main's head." -f $EnginePinBranch, $behindBy, $stale)
                $at = $null
            }
        }
    }
    if ($at -and ([string](Get-EnginePinValue $at 'sha')).ToLowerInvariant() -eq $head) {
        return (Done 'ready' ("$EnginePinBranch already pins $($head.Substring(0, 12))" + $(if ($ours) { ", in pull request #$($ours.number)" } else { ', and no pull request is open from it' })))
    }

    $b = Find-ForkEngineBuild $head $Get
    if ($b.State -ne 'found') {
        $going = $b.Run -and [string]$b.Run.status -ne 'completed'
        if (-not $going) { return (Done 'no-build' $b.Why) }
        $before = Find-EnginePinBuiltBefore $Pin $head $Get
        if (-not $before) { return (Done 'building' $b.Why) }
        $also += (" The fork's head {0} is still building and follows once it is built: {1}" -f $head.Substring(0, 12), $b.Run.html_url)
        $head = $before.Commit; $b = $before.Build; $r.Head = $head
        if ($at -and ([string](Get-EnginePinValue $at 'sha')).ToLowerInvariant() -eq $head) {
            return (Done 'ready' ("$EnginePinBranch already pins $($head.Substring(0, 12)), the newest head the fork built" + $(if ($ours) { ", in pull request #$($ours.number)" } else { ', and no pull request is open from it' }) + '.'))
        }
    }
    $title = "Engine build of $head"
    $runs = @(@(Get-EnginePinValue (& $Get ("repos/{0}/actions/workflows/engine.yml/runs?branch=main&per_page=50" -f $EnginePinThornswood)) 'workflow_runs') |
        Where-Object { $_ -and [string]$_.display_title -eq $title } | Sort-Object { [long]$_.id } -Descending)
    if (-not $runs.Count) { return (Done 'record' ("the fork built $($head.Substring(0, 12)) in run $($b.Run.id) and nothing recorded it yet")) }
    $n = $runs[0]; $r.Run = [long]$n.id
    if ([string]$n.status -ne 'completed') { return (Done 'recording' ("engine.yml run $($n.id) ($($n.html_url)) is recording it")) }
    if ([string]$n.conclusion -eq 'success') {
        if ($ours -and (& $IsQueued ([int]$ours.number))) {
            return (Done 'queued' ("engine.yml run $($n.id) recorded it. Pull request #$($ours.number) is in the merge queue. Its branch can be updated after it merges or leaves the queue"))
        }
        return (Done 'pin' ("engine.yml run $($n.id) ($($n.html_url)) recorded it"))
    }
    return (Done 'red' ("engine.yml run $($n.id) ($($n.html_url)) for $($head.Substring(0, 12)) ended $($n.conclusion). It is not started again: fix what it says, then start it by hand for this commit"))
}

# How a fork pull request names a Thornswood issue: "Thornswood #N" as the
# fork's pull request template writes it, GitHub's own cross-repository
# reference "ThornswoodRP/Thornswood#N" (any owner, so the name from before
# the move to the organization counts too), or the issue's address. A bare
# "#N" in the fork is the fork's own number and names nothing here. Until
# #8317 only the first form was read, so 66 of 197 fork pull requests merged
# by 7 Dec 2026 named their issue in the second form and their pins said
# nothing of it: #6621 and #6796 stayed open on Main with their fix shipped.
$EnginePinIssueName = '(?i)(?<![\w.-])(?:[\w.-]+/)?Thornswood\s*#(\d+)\b|github\.com/[\w.-]+/Thornswood/issues/(\d+)\b'
$EnginePinBlockName = '(?:[\w.-]+/)?Thornswood\s*#(\d+)'

# WHAT A FORK PULL REQUEST SAYS OF EACH ISSUE IT NAMES (#8339). The pin names
# every issue its fork pull requests name with "Refs #N", and Refs alone does
# not say whether the change finishes the issue, so done-on-merge.yml moves
# the issue on only when the pin also says which (#8144): a test task block,
# "No test task for #N: <why>", for which the merge writes the Fixed by line
# the main release closes the issue with, or "More to come on #N: <what is
# left>". Until #8339 a fork pull request could say only the first, so an
# engine fix nobody would notice reached Main with its issue open: #6255 sat
# open on Main 1.3.179 and 1.3.180 until it was closed by hand on 7 Dec 2026.
# So a fork pull request says one of the three for each Thornswood issue it
# names, as a pull request here does:
#
#     Test task for Thornswood #N: <title>       (and its steps under it)
#     No test task for Thornswood #N: nobody would notice this fix.
#     More to come on Thornswood #N: <what is left>
#
# and the fork's own check refuses one that names an issue with none of them
# (Read-EnginePinBody, run by the fork's thornswood-pr-body.yml through
# scripts/release/Check-ForkPrBody.ps1). The lines are read as bot/pr_tasks.py
# reads them here: outside HTML comments and fenced blocks.
$EnginePinNoTask = ('(?i)^\s*No test task for {0}\s*:\s*(.*?)\s*$' -f $EnginePinBlockName)
$EnginePinMore = ('(?i)^\s*More to come on {0}\s*:\s*(\S.*?)\s*$' -f $EnginePinBlockName)

# The body's lines outside HTML comments and fenced blocks, line for line
# (bot/pr_tasks.py, _plain): a line inside one is ''.
function Get-EnginePinPlainLines([string]$Body) {
    $text = [regex]::Replace(($Body -replace "`r`n", "`n"), '(?s)<!--.*?(-->|$)', { param($c) "`n" * ([regex]::Matches($c.Value, "`n").Count) })
    $out = New-Object System.Collections.Generic.List[string]
    $fenced = $false
    foreach ($l in @($text -split "`n")) {
        if ($l -match '^\s*(```|~~~)') { $fenced = -not $fenced; $out.Add(''); continue }
        $out.Add($(if ($fenced) { '' } else { $l }))
    }
    return , $out.ToArray()
}

# One fork pull request's body read for the pin: the issues it names, its
# test task and known-issue blocks in the shape done-on-merge.yml reads, and
# what it says of each issue (#8339). Problems is what the fork's own check
# (scripts/release/Check-ForkPrBody.ps1) refuses, each with its Issue, Kind
# and Text: 'unsaid', a named issue with none of the three, which the check
# asks only of an issue still open, as bot/pr_tasks.py asks here; and 'two',
# two of them for one issue, such as a "No test task" line beside a test task.
function Read-EnginePinBody([string]$Title, [string]$Body) {
    $plain = Get-EnginePinPlainLines $Body
    $text = ([string]$Title) + "`n" + ($plain -join "`n")
    $issues = New-Object System.Collections.Generic.SortedSet[int]
    foreach ($m in [regex]::Matches($text, $EnginePinIssueName)) { [void]$issues.Add([int]$(if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value })) }
    $tasks = New-Object System.Collections.Generic.List[object]
    $known = New-Object System.Collections.Generic.List[object]
    $cur = $null
    $destination = $null
    foreach ($l in @(($Body -replace "`r`n", "`n") -split "`n")) {
        $t = [regex]::Match($l, ('^\s*Test task for {0}\s*:\s*(.+?)\s*$' -f $EnginePinBlockName))
        $k = [regex]::Match($l, ('^\s*Known issue for {0}\s*:\s*(.+?)\s*$' -f $EnginePinBlockName))
        if ($t.Success -or $k.Success) {
            if ($cur) { $destination.Add([pscustomobject]@{ Issue = $cur.Issue; Text = ($cur.Lines -join "`n").TrimEnd() }) }
            if ($k.Success) { $destination = $known; $kind = 'Known issue'; $header = $k }
            else { $destination = $tasks; $kind = 'Test task'; $header = $t }
            $cur = @{ Issue = [int]$header.Groups[1].Value; Lines = (New-Object System.Collections.Generic.List[string]) }
            $cur.Lines.Add(('{0} for #{1}: {2}' -f $kind, $header.Groups[1].Value, $header.Groups[2].Value))
            $gap = $false
            [void]$issues.Add($cur.Issue)
            continue
        }
        # Where done-on-merge.yml and bot/pr_tasks.py end a block: a
        # heading, a --- or emoji line, the pull request's own "Release
        # note:" or "Whose work:" line, and, after a blank line, a test
        # task goes on only with a line of its own (#8117). Before, a
        # session link under a fork's test task came over into the pin's
        # test task, and the pin's check refused it (30 Nov, 6 Dec).
        if ($cur -and ($l -match '^\s*#{1,6}\s' -or $l -match '^\s*---\s*$' -or $l -match '^\s*[\uD800-\uDBFF]' -or
                       $l -match '(?i)^\s*(?:Release note|Whose work)\s*:' -or
                       ($kind -eq 'Test task' -and $gap -and $l.Trim() -and $l -notmatch '(?i)^\s*(?:\d+[.)]\s|What should happen\s*:|What it checks\s*:|Server\s*:|(?:needs\s+)?Build\s*:)'))) {
            $destination.Add([pscustomobject]@{ Issue = $cur.Issue; Text = ($cur.Lines -join "`n").TrimEnd() }); $cur = $null; continue
        }
        if ($cur) { $cur.Lines.Add($l); $gap = -not $l.Trim() }
    }
    if ($cur) { $destination.Add([pscustomobject]@{ Issue = $cur.Issue; Text = ($cur.Lines -join "`n").TrimEnd() }) }
    # Keyed by number: an [ordered] table takes an int key as a position.
    $none = New-Object 'System.Collections.Generic.Dictionary[int,string]'
    $more = New-Object 'System.Collections.Generic.Dictionary[int,string]'
    foreach ($l in $plain) {
        $m = [regex]::Match($l, $EnginePinNoTask)
        if ($m.Success) { $n = [int]$m.Groups[1].Value; if (-not $none.ContainsKey($n)) { $none[$n] = $m.Groups[2].Value }; continue }
        $m = [regex]::Match($l, $EnginePinMore)
        if ($m.Success) { $n = [int]$m.Groups[1].Value; if (-not $more.ContainsKey($n)) { $more[$n] = $m.Groups[2].Value } }
    }
    $tasked = @($tasks | ForEach-Object { $_.Issue })
    $problems = New-Object System.Collections.Generic.List[object]
    foreach ($n in $issues) {
        $said = @()
        if ($tasked -contains $n) { $said += 'a test task' }
        if ($none.ContainsKey($n)) { $said += ('a "No test task for Thornswood #{0}" line' -f $n) }
        if ($more.ContainsKey($n)) { $said += ('a "More to come on Thornswood #{0}" line' -f $n) }
        if ($said.Count -gt 1) {
            $problems.Add([pscustomobject]@{ Issue = $n; Kind = 'two'; Text = ('Thornswood #{0}: the body says {1}; say one.' -f $n, ($said -join ' and ')) })
        } elseif ($said.Count -eq 0) {
            $problems.Add([pscustomobject]@{ Issue = $n; Kind = 'unsaid'; Text = ('Thornswood #{0} is named, and the body does not say whether this finishes it, so the engine pin carries only "Refs #{0}" and no main release closes the issue. Say which it is: a "Test task for Thornswood #{0}: <title>" block when people would notice the fix; "No test task for Thornswood #{0}: nobody would notice this fix." when they would not; or "More to come on Thornswood #{0}: <what is left>" when the issue needs more work after this.' -f $n) })
        }
    }
    return [pscustomobject]@{ Issues = @($issues); TestTasks = $tasks.ToArray(); KnownIssues = $known.ToArray(); NoTask = $none; More = $more; Problems = $problems.ToArray() }
}

# The fork pull requests between the commit main pins ($Old) and the new pin
# ($New), the Thornswood issues they name ($EnginePinIssueName), and the Test
# task and known-issue blocks in their bodies ("Test task for Thornswood #N:"
# and "Known issue for Thornswood #N:", or with ThornswoodRP/Thornswood#N,
# ending at the next block of either
# kind or where done-on-merge.yml ends one, by the same rules as
# bot/pr_tasks.py, #8117), turned into the
# shape done-on-merge.yml reads in a pull request here.
#
# THE RELEASE NOTE (plan part 8, #8338). Each fork pull request has its own
# "Release note:" line, held to the rules by the fork's own check. The pin
# is one pull request, so it carries one note in the shape every pull
# request's note has (PrNote.Read, NoteRules.ShapeProblems): one title, then
# "- " lines. NewsPost.AsOneNote makes it (#10489): the title is the one note's
# headline or, for several, their areas, and the lines are every note's own
# "- " lines, in merge order, each naming its area where that is not the
# pin's. Until #8338 every later headline was a "- " line too, so a release
# told those changes twice. ReleaseNote is that note, '' when every one says
# none, and NewsArea the pin's own; NoNote names
# the fork pull requests with no line, which the pin's body says so a person
# writes the line there, rather than any being taken as none.
#
# And what the fork pull requests say of each issue (#8339, above): NoTestTask
# and MoreToCome are the pin's own "No test task for #N: <why>" and "More to
# come on #N: <what is left>" lines. When the pin carries more than one fork
# pull request that speaks of an issue, the newest merged speaks for it: a
# "More to come" after a fix leaves the issue open with nothing of the fix
# carried, and a fix after "More to come" finishes it. A test task beats a
# "No test task" line, since both finish the issue and the test task says
# more. An issue that is no longer an open issue here gets none of its test
# tasks, known issues or lines, only its Refs line: done-on-merge.yml passes
# over a closed issue, and bot/pr_tasks.py refuses each of them for one, which
# held the pin's checks red for a fork pull request whose issue had been
# closed by hand before the pin carried it. NotOpen names those issues.
function Get-EnginePinNotes([string]$Old, [string]$New, [scriptblock]$Get) {
    $c = & $Get ("repos/{0}/compare/{1}...{2}" -f $ForkEngineRepo, $Old, $New)
    $prs = New-Object System.Collections.Generic.List[object]
    $seen = @{}
    foreach ($k in @(Get-EnginePinValue $c 'commits')) {
        if (-not $k) { continue }
        $msg = [string](Get-EnginePinValue (Get-EnginePinValue $k 'commit') 'message')
        $m = [regex]::Match($msg, '^Merge pull request #(\d+) from ')
        if (-not $m.Success) { continue }
        $n = [int]$m.Groups[1].Value
        if ($seen.ContainsKey($n)) { continue }
        $seen[$n] = $true
        $prs.Add((& $Get ("repos/{0}/pulls/{1}" -f $ForkEngineRepo, $n)))
    }
    $issues = New-Object System.Collections.Generic.SortedSet[int]
    $lines = New-Object System.Collections.Generic.List[string]
    $noted = New-Object System.Collections.Generic.List[string]
    $noNote = New-Object System.Collections.Generic.List[int]
    $read = New-Object System.Collections.Generic.List[object]
    # The newest word on each issue, in merge order (the compare lists the
    # oldest commit first): 'task', 'none' or 'more', and its text.
    $word = @{}
    foreach ($p in $prs) {
        if ([Thornswood.ReleaseNotes.PrNote]::Read([string]$p.body).Found) { $noted.Add([string]$p.body) }
        else { $noNote.Add([int]$p.number) }
        $lines.Add(('- fork #{0}: {1}' -f $p.number, ([string]$p.title).Trim()))
        $r = Read-EnginePinBody ([string]$p.title) ([string]$p.body)
        $read.Add($r)
        foreach ($i in $r.Issues) { [void]$issues.Add($i) }
        $tasked = @($r.TestTasks | ForEach-Object { $_.Issue })
        foreach ($i in $r.Issues) {
            if ($tasked -contains $i) { $w = @{ Kind = 'task' } }
            elseif ($r.NoTask.ContainsKey($i)) { $w = @{ Kind = 'none'; Text = $r.NoTask[$i] } }
            elseif ($r.More.ContainsKey($i)) { $w = @{ Kind = 'more'; Text = $r.More[$i] } }
            else { continue }
            if ($w.Kind -eq 'none' -and $word.ContainsKey($i) -and $word[$i].Kind -eq 'task') { continue }
            $word[$i] = $w
        }
    }
    # Only an open issue of Thornswood is carried anything but its Refs line.
    $spoken = New-Object System.Collections.Generic.SortedSet[int]
    foreach ($r in $read) {
        foreach ($b in @($r.TestTasks) + @($r.KnownIssues)) { [void]$spoken.Add($b.Issue) }
    }
    foreach ($i in $word.Keys) { [void]$spoken.Add($i) }
    $notOpen = New-Object System.Collections.Generic.List[int]
    foreach ($i in $spoken) {
        $is = & $Get ("repos/{0}/issues/{1}" -f $EnginePinThornswood, $i)
        if ((Get-EnginePinValue $is 'pull_request') -or [string](Get-EnginePinValue $is 'state') -ne 'open') { $notOpen.Add($i) }
    }
    $tasks = New-Object System.Collections.Generic.List[string]
    $known = New-Object System.Collections.Generic.List[string]
    foreach ($r in $read) {
        foreach ($b in $r.TestTasks) {
            if ($notOpen.Contains($b.Issue)) { continue }
            # A newer fork pull request said more is to come, or nobody would
            # notice: only the newest word on the issue is carried.
            if ($word[$b.Issue].Kind -ne 'task') { continue }
            $tasks.Add($b.Text)
        }
        foreach ($b in $r.KnownIssues) { if (-not $notOpen.Contains($b.Issue)) { $known.Add($b.Text) } }
    }
    $noTask = New-Object System.Collections.Generic.List[string]
    $moreToCome = New-Object System.Collections.Generic.List[string]
    foreach ($i in @($word.Keys | Sort-Object)) {
        if ($notOpen.Contains($i)) { continue }
        $w = $word[$i]
        if ($w.Kind -eq 'none') { $noTask.Add(('No test task for #{0}: {1}' -f $i, $(if ([string]$w.Text) { $w.Text } else { 'nobody would notice this fix.' }))) }
        elseif ($w.Kind -eq 'more') { $moreToCome.Add(('More to come on #{0}: {1}' -f $i, $w.Text)) }
    }
    # One note (header, THE RELEASE NOTE).
    $note = [Thornswood.ReleaseNotes.NewsPost]::AsOneNote([string[]]$noted.ToArray())
    return [pscustomobject]@{ PullRequests = $lines.ToArray(); Issues = @($issues); TestTasks = $tasks.ToArray(); KnownIssues = $known.ToArray(); Count = $prs.Count
                              NoTestTask = $noTask.ToArray(); MoreToCome = $moreToCome.ToArray(); NotOpen = $notOpen.ToArray()
                              ReleaseNote = $note.Item1; NewsArea = $note.Item2; NoNote = $noNote.ToArray() }
}
