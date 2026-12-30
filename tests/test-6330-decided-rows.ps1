<#
  test-6330-decided-rows.ps1

      pwsh -NoProfile -File .\tests\test-6330-decided-rows.ps1

  Issue #6330: the cut decisions (game/data/cut-items.json, cut-kept.json and
  docs/systems/cut-items.md) are sources the content build also writes, and
  Write-CutItems.js decides the rows a new plugin brings inside the box's
  build, so a build's copy can hold decisions git's does not
  (scripts\release\Get-ContentBuild.ps1, THE CUT DECISIONS). With no network,
  on a copy of this checkout, with a build planted:
    1. a lay whose cut files are the checkout's says nothing and writes
       decided= empty;
    2. a lay whose cut-kept.json holds rows the checkout's lacks names them
       (DECIDED, with the rows it holds and lacks), warns, writes the paths to
       decided= and every row to the run's summary, and still lays the build;
       2b. a build of other content inputs leaves the checkout's decisions be
       (#9974); 2c. a build of the checkout's own inputs, made of another
       commit, brings the rows it decided, since its tables hold them (#10503:
       the release's content checks laid the tables without the decisions);
    3. a cut-items.json row marked another way is named with both marks;
    4. a decision file that is not a list of rows is named as differing;
    5. content-tables.json's "committed" is the list it reads, and holds the
       three cut files.

  Writes only under its own folder in TEMP, which it removes. Exit 1 when
  any check fails.
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$script = Join-Path $root 'scripts\release\Get-ContentBuild.ps1'
. (Join-Path $root 'scripts\mods\ContentPaths.ps1')
$pass = 0; $fail = 0
function Check([string]$What, [bool]$Ok) {
    if ($Ok) { $script:pass++; Write-Host "PASS  $What" } else { $script:fail++; Write-Host "FAIL  $What" }
}
# A git step that fails stops the harness there, naming the step (#8700).
function TGit([string]$Dir, [string[]]$Words) {
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $o = @(& git -C $Dir @Words 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
    if ($c -ne 0) { throw ('git ' + ($Words -join ' ') + ' in ' + $Dir + ' ended ' + $c + ': ' + (($o | Where-Object { $_ }) -join ' / ')) }
    return , $o
}
function Sha([byte[]]$B) { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($B)).ToLowerInvariant() }
function Run([string[]]$Words, [string]$Summary) {
    $was = $env:GITHUB_STEP_SUMMARY
    $env:GITHUB_STEP_SUMMARY = $Summary
    try { $o = @(& pwsh -NoProfile -File $script @Words 2>&1 | ForEach-Object { "$_" }); $c = $LASTEXITCODE } finally { $env:GITHUB_STEP_SUMMARY = $was }
    return [pscustomobject]@{ Code = $c; Out = $o; Text = ($o -join "`n") }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-6330-decided-' + [Guid]::NewGuid().ToString('n').Substring(0, 10))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $repo = Join-Path $tmp 'repo'
    TGit $tmp @('clone', '--quiet', '--shared', '--no-checkout', $root, $repo) | Out-Null
    TGit $repo @('checkout', '--quiet', '--detach', (TGit $root @('rev-parse', 'HEAD'))[0]) | Out-Null
    $head = (TGit $repo @('rev-parse', 'HEAD'))[0]
    $enc = [Text.Encoding]::UTF8
    function Reset-Repo { TGit $repo @('checkout', '--quiet', '--force', $head) | Out-Null; TGit $repo @('clean', '--quiet', '-fdx') | Out-Null }
    function Here([string]$N) { [IO.File]::ReadAllBytes((Join-Path $repo $N)) }

    # The checkout's own content key: what a build of its inputs is kept by.
    $paths = (Get-ThornswoodContentPaths -Repo $repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
    function Get-Key { (Get-ThornswoodContentKey -Repo $repo -Commit (TGit $repo @('rev-parse', 'HEAD'))[0] -Server 'dev' -Paths $paths).Key }
    $own = Get-Key

    # A build kept the way the merge release keeps one (-Newest -ArtifactDir).
    function Plant([hashtable]$Files, [string]$Key = $own) {
        $dir = Join-Path $tmp ('build-' + [Guid]::NewGuid().ToString('n').Substring(0, 6))
        New-Item -ItemType Directory -Path $dir | Out-Null
        Add-Type -AssemblyName System.IO.Compression
        $fs = [IO.File]::Create((Join-Path $dir 'content.zip'))
        $za = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
        $names = @{}
        foreach ($n in ($Files.Keys | Sort-Object)) {
            $s = $za.CreateEntry($n).Open(); $s.Write($Files[$n], 0, $Files[$n].Length); $s.Dispose()
            $names[$n] = Sha $Files[$n]
        }
        $za.Dispose(); $fs.Dispose()
        $rec = [ordered]@{ issue = 5191; server = 'dev'; key = $Key; commit = $head; built = '2026-12-14T00:00:00Z'; files = $names }
        [IO.File]::WriteAllText((Join-Path $dir 'content-build.json'), ($rec | ConvertTo-Json -Depth 4))
        return $dir
    }
    $kept = 'game/data/cut-kept.json'
    $items = 'game/data/cut-items.json'
    $page = 'docs/systems/cut-items.md'
    $esp = 'game/content/Thornswood-Content.esp'
    $base = @{ $esp = $enc.GetBytes('TES4 built on the box'); $kept = (Here $kept); $items = (Here $items); $page = (Here $page) }

    # ------------------------------------------- 1. the same decisions
    $out = Join-Path $tmp 'out1.txt'; $sum = Join-Path $tmp 'sum1.md'
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $base), '-Output', $out) $sum
    Check '1 a build whose cut files are the checkout''s lays and says no DECIDED' ($r.Code -eq 0 -and $r.Text -match 'TOOK ' -and $r.Text -notmatch 'DECIDED')
    Check '1 and writes decided= empty' (@(Get-Content -LiteralPath $out) -contains 'decided=')
    Reset-Repo

    # ------------------------------------ 2. rows a new plugin brought
    $doc = $enc.GetString($base[$kept]) | ConvertFrom-Json -AsHashtable
    $was = @($doc['ids'])
    $gone = $was[0]
    $doc['ids'] = @(@($was | Select-Object -Skip 1) + @('154c8:NewPlugin.esp', '154c9:NewPlugin.esp', '1b00b:NewPlugin.esp'))
    $more = $base.Clone()
    $more[$kept] = $enc.GetBytes(($doc | ConvertTo-Json -Depth 5) + "`n")
    $out = Join-Path $tmp 'out2.txt'; $sum = Join-Path $tmp 'sum2.md'
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $more), '-Output', $out) $sum
    $line = @($r.Out | Where-Object { $_ -like "DECIDED ${kept}:*" })
    Check '2 it names cut-kept.json with the 3 rows it holds and the 1 it lacks' ($line.Count -eq 1 -and
        $line[0] -match 'holds 3 row\(s\) this checkout''s copy lacks \(154c8:NewPlugin\.esp, 154c9:NewPlugin\.esp, 1b00b:NewPlugin\.esp\)' -and
        $line[0] -match ('lacks 1 \(' + [regex]::Escape($gone) + '\)'))
    Check '2 and warns on the run, naming the file' ($r.Text -match '::warning title=Cut decisions to commit::.*game/data/cut-kept\.json')
    Check '2 and writes decided= with the path' (@(Get-Content -LiteralPath $out) -contains "decided=$kept")
    $s = if (Test-Path -LiteralPath $sum) { [IO.File]::ReadAllText($sum) } else { '' }
    Check '2 and the run''s summary names every row to commit' ($s -match 'Commit the build''s copies' -and $s -match '154c8:NewPlugin\.esp, 154c9:NewPlugin\.esp, 1b00b:NewPlugin\.esp' -and $s -match [regex]::Escape($gone))
    Check '2 and it still lays the build' ($r.Code -eq 0 -and (Sha (Here $kept)) -eq (Sha $more[$kept]) -and (Sha (Here $esp)) -eq (Sha $base[$esp]))
    Reset-Repo

    # An older artifact can both lack our decision and bring one of its own.
    $older = Plant $more ('b' * 64)
    TGit $repo @('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'newer checkout') | Out-Null
    $out = Join-Path $tmp 'older.txt'; $sum = Join-Path $tmp 'older.md'
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $older, '-Output', $out) $sum
    Check '2b an older build leaves our cut decisions intact, and still lays the plugin' (
        $r.Code -eq 0 -and (Sha (Here $kept)) -eq (Sha $base[$kept]) -and (Sha (Here $esp)) -eq (Sha $base[$esp]))
    Check '2b it still names the new row without asking for the old file to be committed' (
        $r.Text -match '154c8:NewPlugin\.esp' -and (Get-Content -LiteralPath $out) -contains "decided=$kept" -and
        (Get-Content -LiteralPath $sum -Raw) -match 'kept the checkout')
    $laid = Get-Content -LiteralPath (Join-Path $repo 'temp/content-laid.json') -Raw | ConvertFrom-Json -AsHashtable
    Check '2b the receipt names only the bytes actually laid' ($laid.files.Contains($esp) -and -not $laid.files.Contains($kept))
    $aside = Join-Path $repo 'temp/content-decided'
    $names = @(Get-ChildItem -LiteralPath $aside -Recurse -File | ForEach-Object { [IO.Path]::GetRelativePath($aside, $_.FullName).Replace('\', '/') })
    Check '2b the build''s own copy is kept aside, for a check that holds a table to it' (
        ($names -join ',') -ceq $kept -and (Sha ([IO.File]::ReadAllBytes((Join-Path $aside $kept)))) -eq (Sha $more[$kept]))
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $base), '-Output', '') ''
    Check '2b and the next lay clears it' ($r.Code -eq 0 -and -not (Test-Path -LiteralPath $aside))
    Reset-Repo

    # The build a merge release takes, made of an earlier merge with the same
    # inputs: its tables hold the new rows, so its decisions come with them.
    $same = Plant $more
    TGit $repo @('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'a later merge') | Out-Null
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', $same, '-BuildKey', (Get-Key), '-Output', '') ''
    $laid = Get-Content -LiteralPath (Join-Path $repo 'temp/content-laid.json') -Raw | ConvertFrom-Json -AsHashtable
    Check '2c a build of the same inputs from another commit brings the rows it decided, and says to commit them' (
        $r.Code -eq 0 -and $r.Text -match 'SAME KEY' -and (Sha (Here $kept)) -eq (Sha $more[$kept]) -and
        $laid.files.Contains($kept) -and $r.Text -match 'decided cut rows git does not hold yet')
    Reset-Repo

    # ---------------------------------------- 3. a row marked another way
    $doc = $enc.GetString($base[$items]) | ConvertFrom-Json -AsHashtable
    $first = $doc['items'][0]
    $id = [string]$first['id']; $mark = [string]$first['disposition']
    $first['disposition'] = 'embassy'
    $moved = $base.Clone()
    $moved[$items] = $enc.GetBytes(($doc | ConvertTo-Json -Depth 6) + "`n")
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $moved), '-Output', '') ''
    $line = @($r.Out | Where-Object { $_ -like "DECIDED ${items}:*" })
    Check '3 a cut-items.json row marked another way is named with both marks' ($line.Count -eq 1 -and
        $line[0] -match 'holds 0 row' -and $line[0] -match ('marks 1 another way \(' + [regex]::Escape("$id $mark to embassy") + '\)'))
    Reset-Repo

    # ------------------------------------ 4. a page, not a list of rows
    $paged = $base.Clone()
    $paged[$page] = $enc.GetBytes($enc.GetString($base[$page]) + "`nA row a new plugin brought.`n")
    $r = Run @('-Repo', $repo, '-Newest', '-ArtifactDir', (Plant $paged), '-Output', '') ''
    Check '4 the cut page is named as differing' ($r.Code -eq 0 -and @($r.Out | Where-Object { $_ -ceq "DECIDED ${page}: the build's copy differs from this checkout's" }).Count -eq 1)
    Reset-Repo

    # ----------------------------------------------- 5. what it reads
    $tables = [IO.File]::ReadAllText((Join-Path $root 'scripts\mods\content-tables.json')) | ConvertFrom-Json -AsHashtable
    $c = @($tables['committed'].Keys)
    Check '5 content-tables.json''s committed holds the three cut files' ($c -contains $kept -and $c -contains $items -and $c -contains $page)
    $code = [IO.File]::ReadAllText($script)
    Check '5 and the lay reads that list, before it writes over the checkout' ($code -match "\`$doc\['committed'\]" -and
        $code.IndexOf('$decided = Show-DecidedSources') -lt $code.IndexOf('[IO.File]::WriteAllBytes($to, $got[$n])') -and $code.IndexOf('$decided = Show-DecidedSources') -gt 0)
} catch {
    $script:fail++
    Write-Host ('FAIL  the run itself threw: ' + $_.Exception.Message)
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host "$pass passed, $fail failed"
if ($fail) { exit 1 }
