<#
  LauncherVersion.ps1

  Computes the launcher source identifier from git. The merge release
  compares it with the previous manifest to decide whether to rebuild.
  It is not the launcher executable or Velopack package version. Preserve
  the format so manifests written before this separation still compare.

  The identifier is based on the UTC time of the latest first-parent
  commit that changed a launcher input, as year.monthday.hourminute.
  Other commits keep the same identifier. When two launcher changes would
  have the same identifier, the later one takes the next unused minute.
  Only the merge workflow and the Nexus review workflow dot-source it
  (#5587); defines functions and nothing else. ASCII, and Windows
  PowerShell 5.1 as well as 7.

  A launcher input is every file under launcher\ but the Markdown, its
  harnesses and the example config.json; every file outside launcher\
  that launcher\app\Thornswood.csproj compiles in, read from the project
  file so a record added there counts without a second list to keep
  (#4821); and scripts\release\Build-Launcher.ps1, which builds it. That
  is Get-LauncherInputPathspec. The same inputs always give the same
  identifier, from any commit after them, and a later change always a
  higher one, worked out from the history itself, the same on every
  machine.

  Needs the history: a shallow checkout cannot say when the launcher last
  changed, so it stops and says so rather than guessing.
#>

# The files outside launcher\ that launcher\app\Thornswood.csproj compiles in,
# each from the top of the repository with forward slashes: every Include in
# the project file that leads out of launcher\. Before #4821 these were a list
# written here by hand, which left out records\skyrim-files.json, so a change
# to that list alone gave no new launcher number and the merge release carried
# the old launcher with the old list.
function Get-LauncherOutsideInputs([string]$Project) {
    if (-not (Test-Path -LiteralPath $Project)) { throw "$Project is missing, so what the launcher is built from is not known." }
    $appDir = Split-Path -Parent $Project
    $sep = [IO.Path]::DirectorySeparatorChar
    $top = [IO.Path]::GetFullPath([IO.Path]::Combine($appDir, '..', '..')).TrimEnd($sep)
    $launcherDir = $top + $sep + 'launcher'
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($m in [regex]::Matches([IO.File]::ReadAllText($Project), '\sInclude="([^"]+)"')) {
        $inc = $m.Groups[1].Value
        if ($inc.IndexOfAny([char[]]'\/') -lt 0) { continue }   # a package name, not a path
        $full = [IO.Path]::GetFullPath((Join-Path $appDir ($inc.Replace('\', $sep).Replace('/', $sep))))
        if ($full.StartsWith($launcherDir + $sep, [StringComparison]::OrdinalIgnoreCase)) { continue }
        if (-not $full.StartsWith($top + $sep, [StringComparison]::OrdinalIgnoreCase)) {
            throw "$Project compiles in $inc, which is outside the repository, so the launcher's number could not follow it."
        }
        $rel = $full.Substring($top.Length + 1).Replace('\', '/')
        if (-not $out.Contains($rel)) { $out.Add($rel) }
    }
    if ($out.Count -eq 0) { throw "$Project compiles in nothing outside launcher\, which it always has, so it was not read right." }
    return $out.ToArray()
}

# The launcher's sources as git pathspecs, from the top of the repository.
# Not its harnesses in launcher\tests (plan line 42): a change to a check is no
# new launcher, and would otherwise give every launcher a new number. Nor
# launcher\config.example.json (#6300): the launcher writes its own config.json,
# and the example is a page for a developer, built into nothing.
# The project file is read when the sources are asked for, not when this file
# is dot-sourced: BuildStamp.ps1 dot-sources it to stamp a gamemode as well,
# and a checkout with no launcher project (Deploy-Server's scratch repository
# in tests\test-deploy-server-swap.ps1) then gets no launcher number instead
# of stopping before it has done anything.
$script:LauncherProject = [IO.Path]::Combine($PSScriptRoot, '..', '..', 'launcher', 'app', 'Thornswood.csproj')
function Get-LauncherInputFiles {
    return @(@(Get-LauncherOutsideInputs $script:LauncherProject) + @('scripts/release/Build-Launcher.ps1'))
}
function Get-LauncherInputPathspec {
    return @(@(':(top)launcher', ':(top,exclude,glob)launcher/**/*.md', ':(top,exclude)launcher/tests', ':(top,exclude)launcher/config.example.json') + @(Get-LauncherInputFiles | ForEach-Object { ':(top)' + $_ }))
}

# year.monthday.hourminute of a UTC time, each part a plain number.
function Format-LauncherVersion([DateTime]$utc) {
    return ('{0}.{1}.{2}' -f $utc.Year, ($utc.Month * 100 + $utc.Day), ($utc.Hour * 100 + $utc.Minute))
}

# The commits on <commit>'s first-parent history that changed the launcher's
# sources, oldest first, each as @{ Commit; Utc }. Throws on a shallow
# checkout or when git cannot answer.
function Get-LauncherChanges([string]$RepoDir, [string]$Commit = 'HEAD') {
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $shallow = "$(& git -C $RepoDir rev-parse --is-shallow-repository 2>$null)".Trim()
        if ($LASTEXITCODE -ne 0) { throw "git could not read $RepoDir as a repository (exit $LASTEXITCODE), so the launcher's number is not known." }
        if ($shallow -eq 'true') {
            throw ("$RepoDir is a shallow checkout, so when the launcher last changed is not known and neither is its number. " +
                   'Fetch the history first (git fetch --unshallow, or actions/checkout with fetch-depth: 0).')
        }
        $pathspec = @(Get-LauncherInputPathspec)
        $lines = @(& git -C $RepoDir log --first-parent --format='%H %ct' $Commit -- $pathspec 2>$null)
        if ($LASTEXITCODE -ne 0) { throw "git log of the launcher's sources at $Commit stopped with exit $LASTEXITCODE, so the launcher's number is not known." }
    }
    finally { $ErrorActionPreference = $old }
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($l in $lines) {
        $m = [regex]::Match([string]$l, '^([0-9a-f]{40}) (\d+)$')
        if (-not $m.Success) { continue }
        $utc = [DateTimeOffset]::FromUnixTimeSeconds([long]$m.Groups[2].Value).UtcDateTime
        $out.Insert(0, [pscustomobject]@{ Commit = $m.Groups[1].Value; Utc = $utc })
    }
    if ($out.Count -eq 0) { throw "No commit on $Commit's history changed the launcher's sources, so it has no number." }
    return , $out.ToArray()
}

# The launcher's number at <commit> (THE RULE above).
function Get-LauncherVersion([string]$RepoDir, [string]$Commit = 'HEAD') {
    $at = $null
    foreach ($c in (Get-LauncherChanges -RepoDir $RepoDir -Commit $Commit)) {
        $t = $c.Utc.AddSeconds(-$c.Utc.Second).AddTicks(-($c.Utc.Ticks % [TimeSpan]::TicksPerSecond))
        if ($null -ne $at -and $t -le $at) { $t = $at.AddMinutes(1) }
        $at = $t
    }
    return (Format-LauncherVersion $at)
}
