<#
  test-tools-retired.ps1

      pwsh -NoProfile -File .\tests\test-tools-retired.ps1

  The old tools\ is gone: nothing a machine used to keep or run from it is
  left there, nothing in the repository tells anybody to type one of the old
  forwarding copies, no script, harness or workflow reads one of those old
  files under it, and every file a machine used to keep there has a home of
  its own that git ignores.

  The name is in use again. Since 31 October tools\ is where the compiled
  tools live, each in a folder of its own with its project file: the deploy
  agent (tools\DeployAgent, #5180), the release note rules
  (tools\ReleaseNotes, #5179) and the TURN relay (tools\turn-relay, #6564),
  with their tests. So git may track files there, and code may build paths
  into those folders, but only those (#5170).

  WHY. The reorganisation (issue #440) moved every script out of tools\ into
  scripts\<area> on 25 September and left forwarding copies of the eleven
  commands people typed most, plus tools\Vps.ps1, "for one release". Main
  release 1.1.101 went out from the new layout on 27 September, and the rule
  since 28 September is no backwards compatibility except for updating, so
  the copies went (phase 9). Phase 10, 29 September, moved what was left, the
  files one machine keeps and git never sees, and deleted the folder:

      signing.json                    records\signing\signing.json
      setup-stub.exe, setup-stub.pdb  out\ (the build output, Where.ps1 Out)
      thornswood-front.zip            local\
      mod-audit.json                  local\
      backup-key.txt                  local\

  The setup stub went with the old installer in #4824, so nothing makes or
  reads setup-stub.exe or its .pdb any more; out\ stays the build output.

  A doc that still says .\tools\Ship.ps1 sends somebody to a file that is not
  there, and a script that still reads tools\signing.json would decide a
  signing machine cannot sign, which is what this catches.

  HOW. git ls-files, the folder's top level in this checkout, every tracked
  text file read for a path to one of the old copies, and every script,
  harness and workflow read for a path it builds to one of the old files in
  tools\. A folder that only shares the name, like the tools folder inside a
  box run or a test's temp folder, names none of them. docs\archive and
  scripts\oneoff are history and keep the paths they were written with.

  Read only.
#>
[CmdletBinding()]
param([string]$Repo)
# Scripts this runs whole go to a stand-in box, so the freshness guard lets them be (#2118).
$env:THORNSWOOD_HARNESS = '1'

$ErrorActionPreference = 'Stop'
if (-not $Repo) {
    $Here = $PSScriptRoot
    if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
    $Repo = Split-Path -Parent $Here
}

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# The folder's name, built so that this file's own text does not match the
# searches below.
$T = 'to' + 'ols'

# ---- 1. tools holds only the compiled tools ---------------------------------
# Every file git tracks there is the folder's .gitignore or is in a folder of
# its own whose project file (a .csproj, or go.mod) sits at that folder's top.
$trackedTools = @(& git -C $Repo ls-files -- $T)
$projects = @($trackedTools | Where-Object { $_ -match ('^' + $T + '/([^/]+)/[^/]+\.csproj$') -or $_ -match ('^' + $T + '/([^/]+)/go\.mod$') } |
    ForEach-Object { ($_ -split '/')[1] } | Sort-Object -Unique)
$loose = @($trackedTools | Where-Object {
    $parts = $_ -split '/'
    -not (($parts.Count -eq 2 -and $parts[1] -eq '.gitignore') -or ($parts.Count -gt 2 -and $projects -contains $parts[1]))
})
Yes ('git tracks in ' + $T + ' only its .gitignore and the projects ' + ($projects -join ', ') + $(if ($loose.Count) { ' (also: ' + ($loose -join ', ') + ')' } else { '' })) (
    $trackedTools.Count -gt 0 -and $projects.Count -ge 3 -and $loose.Count -eq 0)
foreach ($want in @('DeployAgent', 'DeployAgent.Tests', 'ReleaseNotes', 'ReleaseNotes.Tests', 'turn-relay')) {
    Yes ('  ' + $T + '\' + $want + ' is one of them') ($projects -contains $want)
}
# What the old folder held was files at its top. The new one has only its
# .gitignore there, so a file left at the top on a machine is an old one.
$folder = Join-Path $Repo $T
$left = @()
if (Test-Path -LiteralPath $folder) { $left = @(Get-ChildItem -LiteralPath $folder -Force -File | Where-Object { $_.Name -ne '.gitignore' } | ForEach-Object { $_.Name }) }
Yes ('this checkout''s ' + $T + ' folder has no file at its top but its .gitignore' + $(if ($left.Count) { ' (it still holds ' + ($left -join ', ') + ': move them to their homes, see the header)' } else { '' })) (
    $left.Count -eq 0)

$stubs = @('Build-Launcher', 'Deploy-DevGamemode', 'Deploy-Docs', 'Deploy-Gamemode',
           'Deploy-Server', 'Go', 'Install-Bot', 'Install-Runner', 'Install-Voice', 'Ship', 'Vps')
$areas = @('release', 'deploy', 'vps', 'ops', 'mods', 'dev')
foreach ($s in $stubs) {
    $real = @($areas | Where-Object { Test-Path -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', $_, $s + '.ps1')) })
    Yes ('  ' + $s + '.ps1 is in scripts\' + ($real -join ',')) ($real.Count -eq 1)
}

# ---- 2. nothing tells anybody to run one of the old copies ------------------
$rx = [regex]('(?i)' + $T + '[\\/]+(' + (($stubs | ForEach-Object { [regex]::Escape($_) }) -join '|') + ')\.ps1\b')
$skip = '^(docs/archive/|scripts/oneoff/|tests/test-tools-retired\.ps1$|tests/test-vps-defaults\.ps1$)'
$hits = @()
$read = 0
$all = @(& git -C $Repo ls-files)
foreach ($f in $all) {
    if ($f -match $skip) { continue }
    if ($f -notmatch '\.(md|ps1|psm1|js|cs|py|json|yml|yaml|txt|cmd|bat|html|xaml|ini)$') { continue }
    $full = Join-Path $Repo $f
    if (-not (Test-Path -LiteralPath $full)) { continue }
    $text = [IO.File]::ReadAllText($full)
    $read++
    $i = 0
    foreach ($line in ($text -split "`n")) {
        $i++
        if ($rx.IsMatch($line)) { $hits += ('{0}:{1}' -f $f, $i) }
    }
}
foreach ($h in $hits) { Write-Host "      still names an old $T copy: $h" }
Yes ("no tracked file names an old $T copy ($read files read)") ($hits.Count -eq 0 -and $read -gt 500)

# ---- 3. no script, harness or workflow reads an old file in tools -----------
# A path to one of the old forwarding copies or kept files in a folder called
# tools: written out ('..\..\tools\signing.json', 'tools/Ship.ps1'), or as
# Join-Path or path.join pieces ('tools') 'Vps.ps1' and 'tools', 'Vps.ps1').
# A path into one of the compiled tools' folders is what tools\ is for now,
# and a folder that is only called tools, like the one inside a box run that
# LastPluginOnBox unpacks into or a test's temp folder, holds none of these
# names, so neither matches (#5170).
#
# The folder name is matched as written, lowercase. Skyrim's Creation Kit
# installs its own Tools\ into the game folder, and the lines that keep those
# files out of a release (#1152) name it that way. A capital T is that game
# folder, not this repository.
$oldNames = @($stubs | ForEach-Object { [regex]::Escape($_ + '.ps1') }) +
    @('signing\.json', 'setup-stub\.(?:exe|pdb)', 'thornswood-front\.zip', 'mod-audit\.json', 'backup-key\.txt')
$codeRx = [regex]('(?<![A-Za-z])' + $T + "(?:\\\\|[\\/]|'\)? '|', ')(?:" + ($oldNames -join '|') + ')\b')
# Proved on strings in this file, which the scan below skips. A path to an
# old file still matches; a path into a compiled tool, a run's own tools
# folder and a Creation Kit path do not.
$sl = [string][char]92
$old = @(
    ("'" + '..' + $sl + '..' + $sl + $T + $sl + 'signing.json' + "'"),
    ("'" + $T + $sl + 'Ship.ps1' + "'"),
    ("(Join-Path (Join-Path `$Repo '" + $T + "') 'Vps.ps1')"),
    ("path.join(root, '" + $T + "', 'backup-key.txt')"),
    ('"' + $T + $sl + $sl + 'Go.ps1' + '"'))
$fine = @(
    ("(Join-Path `$Repo '" + $T + $sl + 'ReleaseNotes' + $sl + "NoteRules.cs')"),
    ("Join-Path (Join-Path `$Repo '" + $T + "') 'DeployAgent'"),
    ("`$" + $T + " = Join-Path `$run '" + $T + "'"),
    ("Join-Path `$root ('" + $T + $sl + "gh-2.62.0')"),
    "'Tools\Archive\Archive.exe'",
    "`$_ -like 'Tools\*'")
$oldMissed = @($old | Where-Object { -not $codeRx.IsMatch($_) })
$fineHit = @($fine | Where-Object { $codeRx.IsMatch($_) })
Yes ('a path to an old file in ' + $T + ' still matches' + $(if ($oldMissed.Count) { ' (not: ' + ($oldMissed -join '; ') + ')' } else { '' })) ($oldMissed.Count -eq 0)
Yes ('a path into a compiled tool, a run''s own ' + $T + ' folder, and a Creation Kit path do not' + $(if ($fineHit.Count) { ' (but: ' + ($fineHit -join '; ') + ')' } else { '' })) ($fineHit.Count -eq 0)
# test-vps-defaults checks that the old tools\\Vps.ps1 is not there.
$codeSkip = '^(scripts/oneoff/|tests/test-tools-retired\.ps1$|tests/test-vps-defaults\.ps1$)'
$codeHits = @()
$codeRead = 0
foreach ($f in $all) {
    if ($f -match $codeSkip) { continue }
    # Each product's own harnesses too, in its tests folder (#5341).
    if ($f -notmatch '^(scripts|tests|installer|bot|voice|site|\.github|[^/]+/tests)/') { continue }
    if ($f -notmatch '\.(ps1|psm1|js|py|yml|yaml|cmd|bat)$') { continue }
    $full = Join-Path $Repo $f
    if (-not (Test-Path -LiteralPath $full)) { continue }
    $codeRead++
    $i = 0
    foreach ($line in ([IO.File]::ReadAllText($full) -split "`n")) {
        $i++
        if ($codeRx.IsMatch($line)) { $codeHits += ('{0}:{1}  {2}' -f $f, $i, $line.Trim()) }
    }
}
foreach ($h in $codeHits) { Write-Host "      reads an old file in ${T}: $h" }
Yes ("no script, harness or workflow reads an old file in $T ($codeRead files read)") ($codeHits.Count -eq 0 -and $codeRead -gt 300)

# ---- 4. every file a machine kept there has its own home ---------------------
# Its new path is ignored by git, the script that reads it names that path,
# and the guide lists it (its index or a page: tests/Guide-Text.ps1).
. (Join-Path $PSScriptRoot 'Guide-Text.ps1')
$dev = Get-GuideText
function Read-Repo([string]$rel) { [IO.File]::ReadAllText((Join-Path $Repo $rel)) }
$homes = @(
    @{ File = 'signing.json'; At = 'records/signing/signing.json'; Script = 'scripts\release\Sign-Artifact.ps1'; Says = "'..\..\records\signing\signing.json'" },
    @{ File = 'signing.json'; At = 'records/signing/signing.json'; Script = 'scripts\release\Ship.ps1'; Says = "'..\..\records\signing\signing.json'" },
    @{ File = 'signing.json'; At = 'records/signing/signing.json'; Script = 'scripts\release\Setup-ShipMachine.ps1'; Says = "Join-Path `$RepoDir 'records\signing\signing.json'" },
    @{ File = 'signing.json'; At = 'records/signing/signing.json'; Script = 'scripts\release\Check-ShipReady.ps1'; Says = "Join-Path `$RepoDir 'records\signing\signing.json'" },
    @{ File = 'thornswood-front.zip'; At = 'local/thornswood-front.zip'; Script = 'scripts\release\Go.ps1'; Says = "'..\..\local\thornswood-front.zip'" },
    @{ File = 'mod-audit.json'; At = 'local/mod-audit.json'; Script = 'scripts\mods\Audit-Mods.ps1'; Says = "Join-Path `$outDir 'mod-audit.json'" },
    @{ File = 'backup-key.txt'; At = 'local/backup-key.txt'; Script = 'scripts\vps\Restore-Backup.ps1'; Says = "'..\..\local\backup-key.txt'" }
)
foreach ($h in $homes) {
    & git -C $Repo check-ignore -q -- $h.At
    $ignored = ($LASTEXITCODE -eq 0)
    $text = Read-Repo $h.Script
    Yes ('  ' + $h.File + ' is at ' + $h.At + ', ignored by git, and ' + (Split-Path -Leaf $h.Script) + ' reads it there') (
        $ignored -and $text.Contains($h.Says))
    Yes ('    and the guide lists ' + $h.File) ($dev.Contains('`' + $h.File + '`'))
}
# Where.ps1 is what Setup-ShipMachine asks for out\, so it has to say out.
$out = [string](& (Join-Path $Repo 'scripts\release\Where.ps1') Out)
Yes ('Where.ps1 Out is the out folder in the repository (' + $out + ')') (
    [IO.Path]::GetFullPath($out) -eq [IO.Path]::GetFullPath((Join-Path $Repo 'out')))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
