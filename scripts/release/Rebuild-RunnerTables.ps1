<#
  Rebuild-RunnerTables.ps1

      pwsh scripts/release/Rebuild-RunnerTables.ps1

  Rebuilds, from this checkout, the tables of the content build that need no
  game, when the build laid over it is of older inputs (#9629). Run it after
  Get-ContentBuild.ps1 -Newest.

  WHY. The newest content build is the box's build of main's inputs. A pull
  request that changes a source of the chain is tested over it, so every
  table the build holds is of the old source. Most of those tables can only
  be built on the box, where the game is. But some steps of the chain read
  nothing of the game: their sources are files in the repository and tables
  the build already holds. Taking those from the box held a pull request's
  new code to its old tables for nothing. On 20 Dec 2026 PR 8914 changed the
  commission text in game/merchant-commissions.js, the gamemode carries that
  file whole, and the laid MERCHANT_COMMISSION_ROWS.json still held the old
  rows. So the gamemode refused to start ("Published commission definitions
  must remain available"), and about 200 harnesses failed in each merge queue
  run that held it (run 50684217937). Building that table on the runner, over
  the same laid build, made test-scenario-gold pass 16 of 16.

  WHAT IT RUNS. Every step of scripts/mods/content-tables.json that takes no
  Data folder and no load order, and whose files no step that takes one
  reads (ContentPaths.ps1, THE RUNNER'S OWN STEPS), in the chain's order:
  Build-MarketStallTables.js, Build-MerchantTables.js, Build-ItemSources.js,
  Build-ProfessionGuides.js and Write-SystemLists.js on 20 Dec 2026, about 2
  seconds together. Over a build of this checkout's own inputs each writes the
  same bytes the box wrote (measured on 20 Dec 2026), so it runs only when
  the laid build is of other inputs, and says so when it is not.

  WHAT IT SAYS. Each step it ran, and each of its files that is now
  different from the build's. It adds them to temp/content-laid.json under
  "rebuilt", so what was laid is still told apart from what was built here.
  A step that fails stops it with the step's own words, and it exits 1:
  the tables after it would be of a chain that did not finish.

  WHAT IT CANNOT REBUILD. A step that reads a table a game step builds is
  rebuilt here over the box's copy of that table, which is right only while
  the game step's own sources are the build's. When this checkout changed
  one of them since the build's commit (its tool, or a file it reads), the
  box's table is of the old source, and a step reading it would hold the new
  source to the old table: PR 9606 moved nine guild traders in
  game/data/merchant-roster.json, the box's merchant-retrievals.json still
  named the old ones, and Build-MerchantTables.js stopped on "Invalid
  retrieval source evidence" in every gate share (#9629). So such a step is
  left as the build's and said so (LEFT), and so is every step after it that
  reads what it writes. Their tables, like every game step's, are the merge
  release's to build.

  WHAT IT LEAVES. Every other table stays the box's. A harness that holds a
  changed source to one of those is still left out by the gate's pick and
  run by the merge release over the merge's own build (Run-Gate.ps1 -Content).

  -Repo names the checkout (the one this script is in when left out).
#>
#Requires -Version 7
[CmdletBinding()]
param([string]$Repo = '')
$ErrorActionPreference = 'Stop'
if (-not $Repo) { $Repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).ProviderPath }
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'mods/ContentPaths.ps1')

function Stop-Rebuild([string]$Why) { Write-Host ('::error::' + $Why); Write-Host ('STOP. ' + $Why); exit 1 }
function Get-Print([string[]]$Rels) {
    $map = @{}
    foreach ($rel in $Rels) {
        $full = Join-Path $Repo $rel
        $files = if (Test-Path -LiteralPath $full -PathType Container) { @(Get-ChildItem -LiteralPath $full -Recurse -File) } elseif (Test-Path -LiteralPath $full -PathType Leaf) { @(Get-Item -LiteralPath $full) } else { @() }
        foreach ($f in $files) {
            $r = [IO.Path]::GetRelativePath($Repo, $f.FullName).Replace('\', '/')
            $map[$r] = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([IO.File]::ReadAllBytes($f.FullName))).ToLowerInvariant()
        }
    }
    return $map
}

$laidAt = Get-ThornswoodLaidBuildFile $Repo
if (-not (Test-Path -LiteralPath $laidAt -PathType Leaf)) { Stop-Rebuild "no content build is laid over $Repo (there is no temp/content-laid.json): lay one first with pwsh scripts/release/Get-ContentBuild.ps1 -Newest" }
try { $laid = [IO.File]::ReadAllText($laidAt) | ConvertFrom-Json -AsHashtable } catch { Stop-Rebuild "temp/content-laid.json does not read: $($_.Exception.Message)" }
$server = [string]$laid['server']
if ($server -cnotin @('dev', 'main')) { Stop-Rebuild "temp/content-laid.json names no server (dev or main)" }
$paths = (Get-ThornswoodContentPaths -Repo $Repo -Tool 'scripts/mods/Add-ContentRecords.py').Paths
try { $mine = (Get-ThornswoodContentKey -Repo $Repo -Commit 'HEAD' -Server $server -Paths $paths).Key } catch { Stop-Rebuild $_.Exception.Message }
if ([string]$laid['key'] -ceq $mine) {
    Write-Host "SAME KEY: the laid build is of this checkout's content inputs, so every table in it is already this checkout's. Nothing was rebuilt."
    exit 0
}
Write-Host "OTHER KEY: the laid build is of $($laid['commit']), and this checkout's inputs are $mine. Rebuilding the tables that need no game from this checkout."

$chain = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/mods/content-tables.json')) | ConvertFrom-Json -AsHashtable
$steps = Get-ThornswoodRunnerSteps $chain
$meets = { param([string]$A, [string]$B) $A -ceq $B -or $A.StartsWith($B + '/') -or $B.StartsWith($A + '/') }

# What this checkout changed in the chain's inputs since the build's commit.
$built = [string]$laid['commit']
if ($built -notmatch '^[0-9a-f]{40}$') { Stop-Rebuild "temp/content-laid.json names no commit the build was made of" }
$was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try { $diff = @(& git -C $Repo diff --name-only $built HEAD -- @paths 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE } finally { $ErrorActionPreference = $was }
if ($code -ne 0) { Stop-Rebuild ("git could not compare the build's commit $built with HEAD, so there is no telling which game tables are of an older source: " + ($diff -join ' ')) }
$changedInputs = [string[]]@($diff | Where-Object { $_ })

# The tables a game step builds from a source changed since then: they are
# the box's, of the old source, and nothing here can build them again.
$staleTables = [ordered]@{}
foreach ($b in @(@($chain['steps']) | Where-Object { $_['data'] -or $_['plugins'] })) {
    $sources = @([string]$b['tool']) + @(@($b['reads']) + @($b['readsBack']) + @($b['uses']) | Where-Object { $_ } | ForEach-Object { [string]$_ })
    $hit = $null
    foreach ($src in $sources) { foreach ($c in $changedInputs) { if (& $meets $src $c) { $hit = $c; break } }; if ($hit) { break } }
    if (-not $hit) { continue }
    foreach ($w in @(@($b['writes']) | Where-Object { $_ } | ForEach-Object { [string]$_ })) {
        if (-not $staleTables.Contains($w)) { $staleTables[$w] = '{0}, which {1} builds on the box from {2}' -f $w, [string]$b['tool'], $hit }
    }
}

$rebuilt = [ordered]@{}
$left = [ordered]@{}
foreach ($s in $steps) {
    $tool = [string]$s['tool']
    $needs = @(@($s['reads']) + @($s['readsBack']) + @($s['uses']) | Where-Object { $_ } | ForEach-Object { [string]$_ })
    $why = $null
    foreach ($n in $needs) { foreach ($k in $staleTables.Keys) { if (& $meets $n $k) { $why = $staleTables[$k]; break } }; if ($why) { break } }
    if ($why) {
        $left[$tool] = $why
        foreach ($w in @(@($s['writes']) | Where-Object { $_ } | ForEach-Object { [string]$_ })) {
            if (-not $staleTables.Contains($w)) { $staleTables[$w] = '{0}, which {1} was left to build from' -f $w, $tool }
        }
        Write-Host ('LEFT {0}: it reads {1}, changed here since the build, so its tables stay the build''s' -f $tool, $why)
        continue
    }
    $full = Join-Path $Repo $tool
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { Stop-Rebuild "content-tables.json names $tool, which is not in this checkout" }
    $exe = switch ([IO.Path]::GetExtension($tool).ToLowerInvariant()) {
        '.js' { @('node', $full) }
        '.py' { @($(if (Get-Command python -CommandType Application -ErrorAction SilentlyContinue) { 'python' } else { 'python3' }), $full) }
        '.ps1' { @((Get-Process -Id $PID).Path, '-NoProfile', '-File', $full) }
        default { Stop-Rebuild "content-tables.json names $tool, which is not a .js, .py or .ps1 builder" }
    }
    $writes = @(@($s['writes']) | Where-Object { $_ } | ForEach-Object { [string]$_ })
    $before = Get-Print $writes
    $was = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        Push-Location -LiteralPath $Repo
        try { $said = @(& $exe[0] @($exe | Select-Object -Skip 1) 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE } finally { Pop-Location }
    } finally { $ErrorActionPreference = $was }
    if ($code -ne 0) {
        foreach ($l in $said) { Write-Host ('  ' + $l) }
        Stop-Rebuild "$tool ended $code, so the tables after it were not rebuilt (its words are above)"
    }
    $after = Get-Print $writes
    $changed = @($after.Keys | Where-Object { $before[$_] -cne $after[$_] }) + @($before.Keys | Where-Object { -not $after.ContainsKey($_) })
    $changed = [string[]]@($changed | Sort-Object -Unique)
    [Array]::Sort($changed, [StringComparer]::Ordinal)
    $rebuilt[$tool] = $changed
    Write-Host ('REBUILT {0}: {1}' -f $tool, $(if ($changed.Count) { ($changed -join ', ') + ' now this checkout''s' } else { 'the same as the build''s' }))
}
$laid['rebuilt'] = $rebuilt
if ($left.Count) { $laid['left'] = $left }
[IO.File]::WriteAllText($laidAt, ($laid | ConvertTo-Json -Depth 5) + "`n", (New-Object Text.UTF8Encoding($false)))
Write-Host ('{0} steps rebuilt from this checkout, {1} left as the build''s; every other table is still the build''s.' -f $rebuilt.Count, $left.Count)
exit 0
