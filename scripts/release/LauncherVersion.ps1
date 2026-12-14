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

  Needs the history: a shallow checkout cannot say when the launcher last
  changed, so it stops and says so rather than guessing.
#>

# The launcher's sources as git pathspecs, from the top of the repository.
# Ship.ps1's Get-LauncherInputHash reads the same files off the working tree.
# Not its harnesses in launcher\tests (plan line 42): a change to a check is no
# new launcher, and would otherwise give every launcher a new number. Nor
# launcher\config.example.json (#6300): the launcher writes its own config.json,
# and the example is a page for a developer, built into nothing.
$script:LauncherInputFiles = @('records/client-build.json', 'records/ui-gone.json', 'records/generated.json', 'scripts/release/Build-Launcher.ps1')
$script:LauncherInputPathspec = @(':(top)launcher', ':(top,exclude,glob)launcher/**/*.md', ':(top,exclude)launcher/tests', ':(top,exclude)launcher/config.example.json') + @($script:LauncherInputFiles | ForEach-Object { ':(top)' + $_ })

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
        $lines = @(& git -C $RepoDir log --first-parent --format='%H %ct' $Commit -- @($script:LauncherInputPathspec) 2>$null)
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
