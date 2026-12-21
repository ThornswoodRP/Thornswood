<#
  test-4555-truehud-ship.ps1

      pwsh -NoProfile -File .\tests\test-4555-truehud-ship.ps1

  Issue #4555: the pack popup is TrueHUD's recent loot widget, and both of
  its faults are in TrueHUD's code, so Thornswood ships its own build of
  Ersh's GPL source with its patch (game\truehud, .github\workflows\truehud.yml).
  This holds the way that build reaches a pack:

    1. records\truehud-build.json reads: it names main's build on its Release,
       TrueHUD.dll by size and sha256 at that Release's address, the source
       commits, and every notice, each in records\truehud-licences as the
       record's sha256.
    2. Sync-TrueHud.ps1 puts in only the recorded bytes: a file of other bytes
       stops it with the game folder untouched, the recorded one goes in, and
       -Check says which the game folder holds. A record of other patches than
       game\truehud holds stops it before anything is touched, so a patch that
       waits for main's build to be recorded never ships as the older build.
    3. Ship-Rules.ps1 calls the path ours only when its bytes are the recorded
       build, so the collection's own TrueHUD.dll is never packed.
    4. Go.ps1 puts it in, and fails the run when it cannot.
    5. Source-Notice.ps1: a download that carries TrueHUD.dll says where its
       source is and carries the GPL text and the notices in
       licences/TrueHUD, apart from the SkyMP libraries' texts; one that does
       not carry it says nothing of it; a changed notice or a missing record
       stops the release. The note names every change the build carries,
       one line each from its patch's Subject, so a new patch is never
       shipped under a note that leaves it out (#9483); a patch missing or
       not the one the record names stops the release. THIRD-PARTY.md's
       TrueHUD section names every patch game\truehud holds.

  Scratch folders only; nothing reaches the network (Sync-TrueHud.ps1 is
  given -Source).
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Shell = (Get-Process -Id $PID).Path
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Sha([byte[]]$b) { ([BitConverter]::ToString([Security.Cryptography.SHA256]::HashData($b))).Replace('-', '').ToLowerInvariant() }
function Child([string[]]$a) {
    $ErrorActionPreference = 'Continue'
    $o = & $Shell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File @a 2>&1 | Out-String
    return @{ Code = $LASTEXITCODE; Out = $o }
}
$rel = 'Data\SKSE\Plugins\TrueHUD.dll'
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4555-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($T)
try {
    # ---- 1. the record -----------------------------------------------------------
    $recPath = Join-Path $Repo 'records/truehud-build.json'
    $rec = $null
    try { $rec = Get-Content -LiteralPath $recPath -Raw | ConvertFrom-Json } catch { }
    Yes '1  records/truehud-build.json reads' ($null -ne $rec)
    if ($rec) {
        $tag = [string]$rec.release.tag
        Yes '1  it names main''s build on a Release truehud-<commit 12> of that commit' ($tag -match '^truehud-[0-9a-f]{12}$' -and ([string]$rec.commit).StartsWith($tag.Substring(8)))
        Yes '1  and TrueHUD.dll at that Release''s address' ([string]$rec.release.url -eq ([string]$rec.repository).TrimEnd('/') + "/releases/download/$tag/TrueHUD.dll")
        $f = $rec.files.$rel
        Yes '1  TrueHUD.dll by size and sha256' ($f -and [long]$f.bytes -gt 0 -and [string]$f.sha256 -match '^[0-9a-f]{64}$')
        $up = Get-Content -LiteralPath (Join-Path $Repo 'game/truehud/upstream.json') -Raw | ConvertFrom-Json
        Yes '1  built from the commits game/truehud/upstream.json names' ($rec.upstream.commit -eq $up.commit -and $rec.commonlib.commit -eq $up.commonlib.commit -and $rec.vcpkg.commit -eq $up.vcpkg.commit)
        # The patches as git stores them, LF: the build checks them out with
        # autocrlf off, and a Windows checkout of this one may have made CRLF.
        function GitBytes([string]$p) { [Text.Encoding]::UTF8.GetBytes(([IO.File]::ReadAllText($p)).Replace("`r`n", "`n")) }
        $patches = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'game/truehud') -Filter *.patch | Sort-Object Name)
        # A patch reaches main before its build can be recorded: truehud.yml
        # puts main's build on its Release, and New-TrueHudRecord.ps1 records
        # it after. So the record holds the patches game/truehud holds, or the
        # first of them with newer ones after, byte for byte. Sync-TrueHud.ps1
        # (part 2) refuses to ship until they are the same.
        $n = @($rec.patches).Count
        $same = ($n -ge 1 -and $n -le $patches.Count)
        for ($i = 0; $same -and $i -lt $n; $i++) {
            $same = ($rec.patches[$i].name -eq $patches[$i].Name -and $rec.patches[$i].sha256 -eq (Sha (GitBytes $patches[$i].FullName)))
        }
        Yes ("1  with the patches game/truehud holds now, byte for byte" + $(if ($n -lt $patches.Count) { " (the first $n; $($patches.Count - $n) wait for main's build to be recorded)" } else { '' })) $same
        $libs = @($rec.licences)
        $bad = @($libs | Where-Object { $p = Join-Path $Repo ('records/truehud-licences/' + $_.name); -not (Test-Path -LiteralPath $p) -or (Sha ([IO.File]::ReadAllBytes($p))) -ne $_.sha256 })
        Yes "1  every one of its $($libs.Count) notices is in records/truehud-licences as recorded" ($libs.Count -gt 2 -and $bad.Count -eq 0)
        Yes '1  among them TrueHUD''s and CommonLibSSE-NG''s exceptions and the MIT notice CommonLibSSE-NG keeps' (@($libs.name) -contains 'TrueHUD-EXCEPTIONS.txt' -and @($libs.name) -contains 'CommonLibSSE-NG-EXCEPTIONS.txt' -and @($libs.name) -contains 'CommonLibSSE-NG-MIT.txt')
        $extra = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'records/truehud-licences') -File | Where-Object { @($libs.name) -notcontains $_.Name })
        Yes '1  and the folder holds nothing the record does not name' ($extra.Count -eq 0)
    }

    # ---- 2. Sync-TrueHud.ps1 ---------------------------------------------------------
    $good = [byte[]](1..200 | ForEach-Object { [byte]($_ % 256) })
    $other = [byte[]](1..200 | ForEach-Object { [byte](255 - ($_ % 256)) })
    $fx = Join-Path $T 'fixture'
    [void][IO.Directory]::CreateDirectory((Join-Path $fx 'truehud-licences'))
    $exc = [Text.Encoding]::UTF8.GetBytes("Modding Exception`n")
    $cl = [Text.Encoding]::UTF8.GetBytes("MIT License`n")
    $fmt = [Text.Encoding]::UTF8.GetBytes("fmt's notice, as vcpkg installed it`n")
    [IO.File]::WriteAllBytes((Join-Path $fx 'truehud-licences/TrueHUD-EXCEPTIONS.txt'), $exc)
    [IO.File]::WriteAllBytes((Join-Path $fx 'truehud-licences/CommonLibSSE-NG.txt'), $cl)
    [IO.File]::WriteAllBytes((Join-Path $fx 'truehud-licences/fmt.txt'), $fmt)
    $fxRec = [ordered]@{
        repository = 'https://github.com/ThornswoodRP/Thornswood'
        commit     = 'abcdef0123456789abcdef0123456789abcdef01'
        release    = [ordered]@{ tag = 'truehud-abcdef012345'; url = 'https://github.com/ThornswoodRP/Thornswood/releases/download/truehud-abcdef012345/TrueHUD.dll' }
        upstream   = [ordered]@{ repository = 'https://github.com/ersh1/TrueHUD'; commit = '727e051f5b1935c2981e858d8145752a3e688675' }
        commonlib  = [ordered]@{ repository = 'https://github.com/alandtse/CommonLibSSE-NG'; commit = '8b032fa992750d654d6d38a33731714d8b86be1f' }
        vcpkg      = [ordered]@{ repository = 'https://github.com/microsoft/vcpkg'; commit = 'ee12231b20c95013c6638d845d04c91559a1d1ff' }
        files      = [ordered]@{ $rel = [ordered]@{ bytes = $good.Length; sha256 = (Sha $good) } }
        licences   = @(
            [ordered]@{ name = 'CommonLibSSE-NG.txt'; sha256 = (Sha $cl) },
            [ordered]@{ name = 'TrueHUD-EXCEPTIONS.txt'; sha256 = (Sha $exc) },
            [ordered]@{ name = 'fmt.txt'; sha256 = (Sha $fmt) })
    }
    $fxPatches = Join-Path $fx 'patches'
    [void][IO.Directory]::CreateDirectory($fxPatches)
    $p1 = [Text.Encoding]::UTF8.GetBytes("From 1`nSubject: [PATCH] Make the first`n change`n`nthe first patch`n")
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0001-one.patch'), $p1)
    $fxRec.patches = @([ordered]@{ name = '0001-one.patch'; sha256 = (Sha $p1) })
    $fxRecPath = Join-Path $fx 'truehud-build.json'
    [IO.File]::WriteAllText($fxRecPath, ($fxRec | ConvertTo-Json -Depth 6))
    $srcGood = Join-Path $T 'good.dll'; [IO.File]::WriteAllBytes($srcGood, $good)
    $srcOther = Join-Path $T 'other.dll'; [IO.File]::WriteAllBytes($srcOther, $other)
    $game = Join-Path $T 'Game'
    $dst = Join-Path $game 'Data/SKSE/Plugins/TrueHUD.dll'
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dst))
    $collection = [Text.Encoding]::UTF8.GetBytes('the collection''s own TrueHUD.dll')
    [IO.File]::WriteAllBytes($dst, $collection)
    $sync = Join-Path $Repo 'scripts/release/Sync-TrueHud.ps1'

    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Check', '-NoPause')
    Yes '2  -Check says the collection''s copy is not the recorded build (exit 2)' ($r.Code -eq 2 -and $r.Out -match 'not the recorded build')
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Source', $srcOther, '-NoPause')
    Yes '2  a file of other bytes stops it (exit 1) and says both hashes' ($r.Code -eq 1 -and $r.Out -match (Sha $other) -and $r.Out -match (Sha $good))
    Yes '2  and leaves the game folder''s file as it was, with no scratch beside it' ((Sha ([IO.File]::ReadAllBytes($dst))) -eq (Sha $collection) -and -not (Test-Path -LiteralPath ($dst -replace 'TrueHUD\.dll$', 'TrueHUD.dll.thornswood-new')))
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Source', $srcGood, '-NoPause')
    Yes '2  the recorded bytes go in (exit 0)' ($r.Code -eq 0 -and (Sha ([IO.File]::ReadAllBytes($dst))) -eq (Sha $good))
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Check', '-NoPause')
    Yes '2  and -Check then says the game folder holds them (exit 0)' ($r.Code -eq 0 -and $r.Out -match 'is the recorded build')
    $before = Sha ([IO.File]::ReadAllBytes($dst))
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0002-two.patch'), [Text.Encoding]::UTF8.GetBytes("From 2`na newer patch`n"))
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Source', $srcGood, '-NoPause')
    Yes '2  a record of fewer patches than the folder holds stops it (exit 1) and names both' ($r.Code -eq 1 -and $r.Out -match '0001-one\.patch' -and $r.Out -match '0002-two\.patch' -and $r.Out -match 'New-TrueHudRecord')
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Check', '-NoPause')
    Yes '2  -Check stops on it too, even with the recorded bytes in place' ($r.Code -eq 1)
    Yes '2  and the game folder''s file is untouched' ((Sha ([IO.File]::ReadAllBytes($dst))) -eq $before)
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0001-one.patch'), [Text.Encoding]::UTF8.GetBytes("From 1`na changed first patch`n"))
    Remove-Item -LiteralPath (Join-Path $fxPatches '0002-two.patch')
    $r = Child @($sync, '-Game', $game, '-Record', $fxRecPath, '-Patches', $fxPatches, '-Check', '-NoPause')
    Yes '2  so does a patch changed since the record' ($r.Code -eq 1 -and $r.Out -match 'New-TrueHudRecord')
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0001-one.patch'), $p1)
    $r = Child @($sync, '-Game', $game, '-Record', (Join-Path $T 'none.json'), '-Check', '-NoPause')
    Yes '2  with no record it stops (exit 1)' ($r.Code -eq 1 -and $r.Out -match 'no record')

    # ---- 3. Ship-Rules.ps1 -------------------------------------------------------------
    . (Join-Path $Repo 'scripts/release/Ship-Rules.ps1')
    $ShipTrueHudHashes = @{ $rel = (Sha $good) }
    $GameDir = $game
    Yes '3  the recorded bytes at that path are ours' (Test-ShipOurs $rel)
    [IO.File]::WriteAllBytes($dst, $collection)
    Yes '3  the collection''s bytes at that path are not' (-not (Test-ShipOurs $rel))
    Remove-Item -LiteralPath $dst -Force
    Yes '3  and no file there is not ours either' (-not (Test-ShipOurs $rel))
    $real = $null
    try { $real = Get-Content -LiteralPath $recPath -Raw | ConvertFrom-Json } catch { }
    if ($real) {
        . (Join-Path $Repo 'scripts/release/Ship-Rules.ps1')
        Yes '3  Ship-Rules reads the real record''s hash for the path' ($ShipTrueHudHashes[$rel] -eq ([string]$real.files.$rel.sha256).ToLowerInvariant())
    }

    # ---- 4. Go.ps1 -------------------------------------------------------------------------
    $go = Get-Content -LiteralPath (Join-Path $Repo 'scripts/release/Go.ps1') -Raw
    Yes '4  Go.ps1 runs Sync-TrueHud.ps1 on the game folder' ($go -match "Join-Path \`$Here 'Sync-TrueHud\.ps1'" -and $go -match '& \$trueHud -Game \$Game -NoPause')
    Yes '4  and fails the run when it cannot put the build in' ($go -match "if \(\`$LASTEXITCODE -ne 0\) \{ Gone 'TrueHUD\.dll")

    # ---- 5. Source-Notice.ps1 -----------------------------------------------------------
    . (Join-Path $Repo 'scripts/release/Source-Notice.ps1')
    # The real patches first: the note for main's record describes each.
    if ($real) {
        $realNote = ''
        $threw = ''
        try {
            $realEntries = @(Get-SourceNoticeEntries (Join-Path $T 'no-client.json') @($rel) 'pack' (Join-Path $Repo 'installer/licences') '' $recPath)
            $realNote = [Text.Encoding]::UTF8.GetString($realEntries[0].Bytes)
        } catch { $threw = $_.Exception.Message }
        $missing = @(foreach ($rp in @($real.patches)) {
            $rpText = ([IO.File]::ReadAllText((Join-Path $Repo "game/truehud/$($rp.name)"))).Replace("`r`n", "`n")
            $rpSubject = [regex]::Match($rpText, '(?m)^Subject: (.*(?:\n[ \t].*)*)')
            $subj = (($rpSubject.Groups[1].Value -replace '\n[ \t]+', ' ') -replace '^\[PATCH[^\]]*\]\s*', '').Trim()
            if (-not $subj -or -not $realNote.Contains("  - $subj")) { $rp.name }
        })
        Yes "5  the note for main's record names every change it carries ($(@($real.patches).Count))$(if ($threw) { ' (' + $threw + ')' })$(if ($missing.Count) { ', not ' + ($missing -join ', ') })" (-not $threw -and $missing.Count -eq 0 -and @($real.patches).Count -ge 1)
    }
    $tp = Get-Content -LiteralPath (Join-Path $Repo 'THIRD-PARTY.md') -Raw
    $tpm = [regex]::Match($tp, '(?ms)^## TrueHUD, built here.*?(?=^## )')
    $unnamed = @(Get-ChildItem -LiteralPath (Join-Path $Repo 'game/truehud') -Filter *.patch | Where-Object { -not $tpm.Value.Contains($_.Name) } | ForEach-Object { $_.Name })
    Yes "5  THIRD-PARTY.md's TrueHUD section names every patch game/truehud holds$(if ($unnamed.Count) { ', not ' + ($unnamed -join ', ') })" ($tpm.Success -and $unnamed.Count -eq 0)
    $TrueHudPatchDir = $fxPatches
    $lic = Join-Path $T 'lic'
    [void][IO.Directory]::CreateDirectory($lic)
    [IO.File]::WriteAllText((Join-Path $lic 'GPL-3.0.txt'), 'GPL')
    [IO.File]::WriteAllText((Join-Path $lic 'AGPL-3.0.txt'), 'AGPL')
    $noClient = Join-Path $fx 'client-build.json'
    $e = @(Get-SourceNoticeEntries $noClient @($rel, 'Data\SKSE\Plugins\Other.dll') 'pack' $lic '' $fxRecPath)
    $names = @($e | ForEach-Object { $_.Name })
    Yes '5  a pack with TrueHUD.dll and no SkyMP file gets a note, the GPL and the notices' (($names -join ',') -eq 'SOURCE CODE.txt,GPL-3.0.txt,licences/TrueHUD/CommonLibSSE-NG.txt,licences/TrueHUD/TrueHUD-EXCEPTIONS.txt,licences/TrueHUD/fmt.txt')
    $note = if ($e.Count) { [Text.Encoding]::UTF8.GetString($e[0].Bytes) } else { '' }
    Yes '5  the note names Ersh''s commit, the change, CommonLibSSE-NG, vcpkg and the build''s Release' (
        $note.Contains('https://github.com/ersh1/TrueHUD/tree/727e051f5b1935c2981e858d8145752a3e688675') -and
        $note.Contains('https://github.com/ThornswoodRP/Thornswood/tree/abcdef0123456789abcdef0123456789abcdef01/game/truehud') -and
        $note.Contains('https://github.com/alandtse/CommonLibSSE-NG/tree/8b032fa992750d654d6d38a33731714d8b86be1f') -and
        $note.Contains('https://github.com/microsoft/vcpkg/tree/ee12231b20c95013c6638d845d04c91559a1d1ff') -and
        $note.Contains('https://github.com/ThornswoodRP/Thornswood/releases/tag/truehud-abcdef012345'))
    Yes '5  the note says what the record''s one change is, from its patch' ($note.Contains('with one change of its own:') -and $note.Contains("`r`n  - Make the first change`r`n"))
    Yes '5  and the GNU GPL with TrueHUD''s exceptions' ($note -match 'GNU GPL version 3' -and $note -match 'TrueHUD-EXCEPTIONS\.txt')
    $fmtEntry = @($e | Where-Object { $_.Name -eq 'licences/TrueHUD/fmt.txt' })
    Yes '5  each notice is the recorded text' ($fmtEntry.Count -eq 1 -and (Sha $fmtEntry[0].Bytes) -eq (Sha $fmt))
    Yes '5  a pack without TrueHUD.dll gets nothing of it' (@(Get-SourceNoticeEntries $noClient @('Data\SKSE\Plugins\Other.dll') 'pack' $lic '' $fxRecPath).Count -eq 0)

    # With SkyMP files too: one note, both builds, the notices apart.
    $client = Join-Path $fx 'client-build.json'
    [IO.File]::WriteAllText($client, (@{ fork = 'https://github.com/ThornswoodRP/skymp'; forkCommit = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'; forkBranch = 'thornswood/engine-changes'; upstreamBase = '0123456'; files = @{ 'Data\SKSE\Plugins\SkyrimPlatform.dll' = @{ sha256 = ('0' * 64); bytes = 1 } } } | ConvertTo-Json -Depth 4))
    # The SkyMP files bring a fmt of their own: its text is licences/fmt.txt,
    # TrueHUD's stays apart under licences/TrueHUD.
    $skympFmt = [Text.Encoding]::UTF8.GetBytes("the fork's fmt notice`n")
    [void][IO.Directory]::CreateDirectory((Join-Path $fx 'client-licences'))
    [IO.File]::WriteAllBytes((Join-Path $fx 'client-licences/fmt.txt'), $skympFmt)
    [IO.File]::WriteAllText((Join-Path $fx 'client-licences.json'), (@{
        forkCommit = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef'
        files = @{ 'Data\SKSE\Plugins\SkyrimPlatform.dll' = @('fmt') }
        ports = @{ fmt = @{ version = '10.0.0'; licence = 'MIT'; sha256 = (Sha $skympFmt); bytes = $skympFmt.Length } }
    } | ConvertTo-Json -Depth 4))
    $threw = ''
    $e2 = @()
    try { $e2 = @(Get-SourceNoticeEntries $client @('Data\SKSE\Plugins\SkyrimPlatform.dll', $rel) 'setup' $lic '' $fxRecPath) } catch { $threw = $_.Exception.Message }
    $n2 = @($e2 | ForEach-Object { $_.Name })
    $note2 = if ($e2.Count) { [Text.Encoding]::UTF8.GetString($e2[0].Bytes) } else { '' }
    Yes "5  the setup's note with SkyMP files names both, once each$(if ($threw) { ' (' + $threw + ')' })" (-not $threw -and $note2 -match 'SkyMP is free software' -and $note2.Contains('/releases/tag/truehud-abcdef012345') -and (@($n2 | Where-Object { $_ -eq 'GPL-3.0.txt' }).Count -eq 1))
    Yes '5  and every entry name is its own, the two fmt texts apart' (@($n2 | Sort-Object -Unique).Count -eq $n2.Count -and @($n2 | Where-Object { $_ -like 'licences/TrueHUD/*' }).Count -eq 3 -and $n2 -contains 'licences/fmt.txt' -and $n2 -contains 'licences/TrueHUD/fmt.txt')
    Yes '5  the truehud record beside the client record is the one read when none is named' ((@(Get-SourceNoticeEntries $client @($rel) 'pack' $lic) | ForEach-Object { $_.Name }) -contains 'licences/TrueHUD/fmt.txt')

    # A second patch in the record: the note names both (#9483).
    $p2 = [Text.Encoding]::UTF8.GetBytes("From 2`nSubject: [PATCH 2/2] Keep the second off`n`na second patch`n")
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0002-two.patch'), $p2)
    $fxRec.patches = @([ordered]@{ name = '0001-one.patch'; sha256 = (Sha $p1) }, [ordered]@{ name = '0002-two.patch'; sha256 = (Sha $p2) })
    $twoRec = Join-Path $fx 'truehud-two.json'
    [IO.File]::WriteAllText($twoRec, ($fxRec | ConvertTo-Json -Depth 6))
    $threw = ''
    $note3 = ''
    try { $note3 = [Text.Encoding]::UTF8.GetString(@(Get-SourceNoticeEntries $noClient @($rel) 'pack' $lic '' $twoRec)[0].Bytes) } catch { $threw = $_.Exception.Message }
    Yes "5  a record of two patches gets a note that names both changes$(if ($threw) { ' (' + $threw + ')' })" (-not $threw -and $note3.Contains('with two changes of its own:') -and $note3.Contains("`r`n  - Make the first change`r`n  - Keep the second off`r`n"))
    [IO.File]::WriteAllBytes((Join-Path $fxPatches '0002-two.patch'), [Text.Encoding]::UTF8.GetBytes("From 2`nSubject: [PATCH] Something else`n`n"))
    $threw = ''
    try { $null = Get-SourceNoticeEntries $noClient @($rel) 'pack' $lic '' $twoRec } catch { $threw = $_.Exception.Message }
    Yes '5  a patch that is not the one the record names stops the release' ($threw -match '0002-two\.patch is not the patch')
    Remove-Item -LiteralPath (Join-Path $fxPatches '0002-two.patch')
    $threw = ''
    try { $null = Get-SourceNoticeEntries $noClient @($rel) 'pack' $lic '' $twoRec } catch { $threw = $_.Exception.Message }
    Yes '5  and so does a patch that is missing' ($threw -match '0002-two\.patch is missing')

    [IO.File]::WriteAllText((Join-Path $fx 'truehud-licences/fmt.txt'), 'another text')
    $threw = ''
    try { $null = Get-SourceNoticeEntries $noClient @($rel) 'pack' $lic '' $fxRecPath } catch { $threw = $_.Exception.Message }
    Yes '5  a notice that is not the recorded text stops the release' ($threw -match 'fmt\.txt is not the text')
    $threw = ''
    try { $null = Get-SourceNoticeEntries $noClient @($rel) 'pack' $lic '' (Join-Path $T 'none.json') } catch { $threw = $_.Exception.Message }
    Yes '5  and so does a missing record' ($threw -match 'is missing')
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
