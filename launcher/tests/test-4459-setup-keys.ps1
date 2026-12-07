<#
  test-4459-setup-keys.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4459-setup-keys.ps1

  The setup window works from the keyboard (#4459). It placed focus nowhere
  when it opened, Enter and Esc did nothing of the window's own, Install
  pressed from the keyboard left focus on a button that had just turned off,
  and when an install stopped nothing moved to Close, so a person on the
  keyboard or a screen reader had to hunt for each step. The cause:
  launcher\app\InstallWindow.cs set focus nowhere and handled no key.

  HOW. Builds launcher\app\Thornswood.csproj as it is (Build-LauncherProject,
  tests\Launcher-Csc.ps1), then launcher\tests\window-starts against that
  Thornswood.dll, and runs it with setup-keys (SetupKeys.cs there): the real
  install window on Avalonia's headless platform, worked by key presses.

    1. As it opens, focus is on its first control, top to bottom.
    2. Esc closes it, as Not now does, with no install.
    3. With every box ticked, Enter on a tick box starts the install, as
       Install does, and focus goes to what the install says, not nowhere.
    4. A planted stop (an install folder holding a NUL, so the install's own
       thread stops at its first step and writes nothing): focus moves to
       Close, and Esc then closes the window.
    5. A planted success (#5273): the next steps stay visible, Close takes
       focus, and Enter returns the installed folder.
    6. Then (#7152) the window stays up saying Thornswood is opening, and
       Esc and its X do not close it. While the launcher fetches the
       person's settings from a slow stand-in site, off the window's thread,
       the window says it is fetching them from thornswood.net, with the bar
       moving. The launcher letting it go closes it.
    7. An ordinary start with no install (#8483): a linked copy shows the
       start window, titled Thornswood and saying it is fetching the
       settings from thornswood.net with the bar moving, while a slow
       stand-in site answers off the window's thread; it closes once the
       launcher's own window is up. An unlinked copy shows no window.

  No screen is needed, so it runs on Linux and Windows alike.

  Builds under out\harness\ (which git ignores) and deletes its own folder.
#>
$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the build's SDK and settings
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (Test-Path -LiteralPath $LauncherDotnet) {
    $dll = $null
    try { $dll = Build-LauncherProject } catch { Write-Host ('      ' + $_.Exception.Message) }
    Yes 'the launcher builds as it is' ([bool]$dll)
    if ($dll) {
        $work = Join-Path $launcherRepo (Join-Path 'out' (Join-Path 'harness' ('setup-keys-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))))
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
                $lines = @(& $LauncherDotnet $exe 'setup-keys' 2>&1 | ForEach-Object { [string]$_ })
                $code = $LASTEXITCODE
                foreach ($l in $lines) {
                    if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
                    elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
                    else { Write-Host $l }
                }
                Yes 'the setup window was worked from the keyboard and every check in it ran' ($code -eq 0 -and $lines.Count -gt 0)
            }
        } finally {
            Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

Write-Host ''
Write-Host "$($script:pass) passed, $($script:fail) failed"
exit $(if ($script:fail) { 1 } else { 0 })
