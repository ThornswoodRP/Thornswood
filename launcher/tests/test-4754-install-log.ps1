<#
  test-4754-install-log.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4754-install-log.ps1

  Once Install is pressed, what the install says is in sight (#4754). The log
  sat under the install window's text in the same scroll viewer, 330 high
  whatever the window: at the usual size only its oldest lines were in sight
  and the line being written, a stop line too, was below them; at the
  smallest size none of it was; and a tall window did not grow it. The cause:
  InstallWindow.Build put the log in the middle's scroll stack at a fixed
  height, under the text, which kept the middle's room.

  HOW. Builds launcher\app\Thornswood.csproj as it is (Build-LauncherProject,
  tests\Launcher-Csc.ps1), then launcher\tests\window-starts against that
  Thornswood.dll, and runs it with setup-log (SetupLog.cs there): the real
  install window on Avalonia's headless platform, with Skia shaping the text.
  It presses nothing: it calls the window's own ShowInstalling, which is
  what Start does to the window, and writes 121 lines through its own Line,
  as the install's steps do.

    1. At 100%, 150% and 225%, in the usual 700 by 800, the smallest 560 by
       520 and a tall 900 by 1300: the whole log is inside the window, and
       its own scroll is at its end, so the newest line is the one in sight.
    2. At 100%, a window 200 taller gives the log 200 more, and in 700 by
       800 the window does not scroll as a whole.

  Red on main: there is no ShowInstalling, and the log is a fixed 330 under
  the text.

  Builds under out\harness\ (which git ignores) and deletes its own folder.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's SDK and settings
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

# The window's source, so the change is held where it is made too.
$window = [IO.File]::ReadAllText([IO.Path]::Combine($launcherRepo, 'launcher', 'app', 'InstallWindow.cs'))
Yes 'Start hands the window to ShowInstalling' ($window.Contains('ShowInstalling();'))
Yes 'and the log has no fixed height' (-not ($window -match 'txtLog = new TextBox\s*\{[^}]*\bHeight\s*='))

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (Test-Path -LiteralPath $LauncherDotnet) {
    $dll = $null
    try { $dll = Build-LauncherProject } catch { Write-Host ('      ' + $_.Exception.Message) }
    Yes 'the launcher builds as it is' ([bool]$dll)
    if ($dll) {
        $work = Join-Path $launcherRepo (Join-Path 'out' (Join-Path 'harness' ('setup-log-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))))
        $null = New-Item -ItemType Directory -Force -Path $work
        try {
            $sep = [IO.Path]::DirectorySeparatorChar
            $bin = Join-Path $work 'bin'
            $proj = Join-Path $PSScriptRoot (Join-Path 'window-starts' 'WindowStarts.csproj')
            $said = & $LauncherDotnet build $proj -c Release -o $bin ('-p:LauncherDll=' + $dll) ('-p:BaseIntermediateOutputPath=' + (Join-Path $work 'obj') + $sep) ('-p:BaseOutputPath=' + (Join-Path $work 'out') + $sep) -nologo -v:q '-clp:NoSummary;ErrorsOnly' --disable-build-servers 2>&1 | Out-String
            $exe = Join-Path $bin 'WindowStarts.dll'
            $built = ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $exe))
            if (-not $built) { Write-Host ('      ' + $said.Trim()) }
            Yes 'the headless window builds against that launcher' $built
            if ($built) {
                $lines = @(& $LauncherDotnet $exe 'setup-log' 2>&1 | ForEach-Object { [string]$_ })
                $code = $LASTEXITCODE
                foreach ($l in $lines) {
                    if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
                    elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
                    else { Write-Host $l }
                }
                Yes 'the install window was drawn and every check in it ran' ($code -eq 0 -and $lines.Count -gt 0)
            }
        } finally {
            Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
exit $(if ($script:fail) { 1 } else { 0 })
