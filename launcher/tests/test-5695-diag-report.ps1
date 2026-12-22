<#
  test-5695-diag-report.ps1

      pwsh -NoProfile -File .\launcher\tests\test-5695-diag-report.ps1

  #5695, part of #4351. Diag.Report builds the support zip a person sends to
  staff: which logs and settings go in it, and where the zip lands
  (Profile\Reports, which LocalKeep prunes and the Diagnostics page opens).
  The harnesses that name Diag.cs read it as text, so a change to what the
  zip carries or where it is written passed every check.

  This builds the real launcher (tests\Launcher-Csc.ps1, as test-4667 does),
  points Paths at a scratch install with its own game folder made (so every
  path Report reads is inside the scratch folder, whatever Steam the machine
  has), lays the files a report reads beside files it must leave alone, and
  calls the shipped Diag.Report. It holds:
    - the zip is Profile\Reports\thornswood-<yyyyMMdd-HHmm>.zip, the only file
      in Reports afterwards, and no other new file appears anywhere;
    - the zip carries exactly the newest crash log, skse64.log,
      SSEDisplayTweaks.log, plugins.txt, the expected plugins.txt as
      plugins-expected.txt, launcher.log, SkyrimPrefs.ini and summary.txt, at
      its top level;
    - each copied file is byte for byte the one on disk, except launcher.log,
      whose copy has the server's address and profile number left out;
    - the summary names the launcher's version and not the server's address;
    - and the same check, given a copy of that zip with a file more, a file
      less, a changed file or in another folder, fails on each, so it cannot
      pass a Diag.cs that packs or writes differently.

  No launcher, Steam or game is started. Diag's paths are Windows paths
  (SKSE\skse64.log), so off Windows the report part prints SKIP after the
  build: a SKIP is not a pass, the Windows result comes from CI.
#>
param([switch]$MissingReportPathCase)

$ErrorActionPreference = 'Stop'
$pass = 0; $fail = 0
function Yes([string]$name, [bool]$ok, [string]$why = '') {
    if ($ok) { $script:pass++; Write-Host "PASS  $name" }
    else { $script:fail++; Write-Host ("FAIL  $name" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done { Write-Host ''; Write-Host "$pass passed, $fail failed"; if ($fail) { exit 1 }; exit 0 }

function Require-ReportPath([string]$zip) {
    if ([string]::IsNullOrWhiteSpace($zip)) {
        Yes 'Diag.Report returned a report path' $false 'no path was returned'
        Done
    }
}

# Exercise the same guard as the real Report call, without needing a launcher build.
if ($MissingReportPathCase) {
    Require-ReportPath $null
    Done
}
$childOutput = & (Get-Process -Id $PID).Path -NoProfile -File $PSCommandPath -MissingReportPathCase
$childExit = $LASTEXITCODE
Yes 'a report that returns no path makes the harness exit nonzero' (
    $childExit -eq 1 -and $childOutput -contains 'FAIL  Diag.Report returned a report path | no path was returned') (
    "exit $childExit; " + ($childOutput -join '; '))
if ($fail) { Done }

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $repo 'tests') 'Windows.ps1')
. (Join-Path $repo 'tests/Launcher-Csc.ps1')

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$asm = $null
try { $asm = Add-LauncherAssembly; Yes 'the launcher, with the shipped Diag.cs, builds' $true }
catch { Yes 'the launcher, with the shipped Diag.cs, builds' $false $_.Exception.Message }
if (-not $asm) { Done }
if (-not $OnWindows) { Write-Host 'SKIP  the report part: Diag reads Windows paths, so it runs on the Windows shares'; Done }

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$utf8 = New-Object Text.UTF8Encoding($false)
$address = '203.0.113.7'
$version = '9.9.9-harness'

# What a report reads, by the name it has in the zip, and what is left alone.
$work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-5695-' + [Guid]::NewGuid().ToString('n'))
$prof = Join-Path $work 'Profile'
$skse = Join-Path $prof 'MyGames\SKSE'
$newCrash = 'crash-2026-12-01-09-30-00.log'
$put = [ordered]@{
    $newCrash              = @((Join-Path $skse $newCrash), "Probable callstack`r`n  Fixture.dll`r`n")
    'skse64.log'           = @((Join-Path $skse 'skse64.log'), "SKSE runtime: initialize`r`nplugin Fixture.dll loaded`r`n")
    'SSEDisplayTweaks.log' = @((Join-Path $skse 'SSEDisplayTweaks.log'), "[Render] Fullscreen=false`n")
    'plugins.txt'          = @((Join-Path $prof 'LocalAppData\plugins.txt'), "*Thornswood.esp`r`n*Fixture.esp`r`n")
    'plugins-expected.txt' = @((Join-Path $prof 'Default\plugins.txt'), "*Thornswood.esp`r`n")
    'SkyrimPrefs.ini'      = @((Join-Path $prof 'MyGames\SkyrimPrefs.ini'), "$([char]0xFEFF)[Display]`r`niSize W=1920`r`nsName=caf$([char]0xE9)")
}
$leaveAlone = @(
    (Join-Path $skse 'crash-2026-11-30-08-00-00.log'),         # an older crash
    (Join-Path $skse 'crash-2026-12-01-09-30-00.dmp'),         # the crash snapshot stays on the PC
    (Join-Path $skse 'Thornswood.log'),                        # another SKSE log
    (Join-Path $prof 'MyGames\Saves\Save1.ess'),
    (Join-Path $prof 'MyGames\Skyrim.ini'),
    (Join-Path $prof 'LocalAppData\loadorder.txt'),
    (Join-Path $prof 'launcher.log.1'),
    (Join-Path $work 'config.json')
)
$logText = "2026-12-01T09:00:00Z  server check set up for " + $address + ":7777`n" +
           "2026-12-01T09:00:01Z  voice set up as profile 4821`n"
$logWant = "2026-12-01T09:00:00Z  server check set up for (the server):7777`n" +
           "2026-12-01T09:00:01Z  voice set up as profile (number left out)`n"

function Write-Fixture([string]$path, [string]$text) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
    [IO.File]::WriteAllText($path, $text, $utf8)
}

# The check, on any zip: what is wrong with it as the report Diag.Report
# should have written. Empty when nothing is.
function Report-Problems([string]$zip, [string]$reports) {
    $p = New-Object System.Collections.Generic.List[string]
    if (-not [IO.File]::Exists($zip)) { $p.Add('no zip at ' + $zip); return ,$p }
    if ([IO.Path]::GetDirectoryName($zip) -ne $reports) { $p.Add('the zip is in ' + [IO.Path]::GetDirectoryName($zip) + ', not ' + $reports) }
    if ([IO.Path]::GetFileName($zip) -notmatch '^thornswood-\d{8}-\d{4}\.zip$') { $p.Add('the zip is named ' + [IO.Path]::GetFileName($zip)) }
    $z = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $names = @($z.Entries | ForEach-Object FullName | Sort-Object)
        $want = @(@($put.Keys) + 'launcher.log', 'summary.txt' | Sort-Object)
        if (($names -join '|') -cne ($want -join '|')) { $p.Add('it carries [' + ($names -join ', ') + '], wanted [' + ($want -join ', ') + ']') }
        foreach ($e in $z.Entries) {
            $ms = New-Object IO.MemoryStream
            $s = $e.Open(); try { $s.CopyTo($ms) } finally { $s.Dispose() }
            $got = $ms.ToArray()
            if ($put.Contains($e.FullName)) {
                $disk = [IO.File]::ReadAllBytes($put[$e.FullName][0])
                if ([Convert]::ToBase64String($got) -ne [Convert]::ToBase64String($disk)) { $p.Add($e.FullName + ' is not the file on disk, byte for byte') }
            } elseif ($e.FullName -eq 'launcher.log') {
                if ($utf8.GetString($got) -cne $logWant) { $p.Add('launcher.log in the zip is [' + $utf8.GetString($got) + '], wanted the log with the address and profile number left out') }
            } elseif ($e.FullName -eq 'summary.txt') {
                $sum = $utf8.GetString($got)
                if (-not $sum.Contains($version)) { $p.Add('the summary does not name the launcher version ' + $version) }
                if ($sum.Contains($address)) { $p.Add('the summary names the server address') }
            }
        }
    } finally { $z.Dispose() }
    return ,$p
}

# A copy of a zip with one change made to it, for the check's own cases.
function Changed-Copy([string]$from, [string]$to, [scriptblock]$change) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to))
    [IO.File]::Copy($from, $to, $true)
    $z = [IO.Compression.ZipFile]::Open($to, [IO.Compression.ZipArchiveMode]::Update)
    try { & $change $z } finally { $z.Dispose() }
}
# Paths as given, never expanded: a runner's temp folder can be a short
# (8.3) path, and Report returns its path in the form Paths was given.
function Files-Under([string]$dir) { @([IO.Directory]::GetFiles($dir, '*', [IO.SearchOption]::AllDirectories) | Sort-Object) }

try {
    # Thornswood's own game folder, made: Root\Game and OwnGame's record.
    [void][IO.Directory]::CreateDirectory((Join-Path $work 'Game'))
    Write-Fixture (Join-Path $prof 'OwnGame\files.txt') "SkyrimSE.exe`r`n"

    $pt = $asm.GetType('Thornswood.Paths', $true)
    # A plain string: Join-Path hands back a PSObject, which Invoke will not
    # take for a string argument.
    try { $null = $pt.GetMethod('Init').Invoke($null, [object[]]@([string]$work)) }
    catch { Yes 'Paths.Init takes the scratch install' $false $_.Exception.ToString(); Done }
    $live = [string]$pt.GetField('Live').GetValue($null)
    $liveMg = [string]$pt.GetField('LiveMyGames').GetValue($null)
    Yes ('Paths reads this scratch install, not a Steam copy (Live ' + $live + ', LiveMyGames ' + $liveMg + ')') (
        -not [bool]$pt.GetField('Collection').GetValue($null) -and
        $live -eq (Join-Path $prof 'LocalAppData') -and $liveMg -eq (Join-Path $prof 'MyGames'))

    foreach ($k in $put.Keys) { Write-Fixture $put[$k][0] $put[$k][1] }
    foreach ($f in $leaveAlone) { Write-Fixture $f ("not for the report: " + $address + "`r`n") }
    Write-Fixture (Join-Path $prof 'launcher.log') $logText
    # The newer crash is the one that was written last.
    [IO.File]::SetLastWriteTimeUtc($leaveAlone[0], [DateTime]::UtcNow.AddDays(-2))
    [IO.File]::SetLastWriteTimeUtc($put[$newCrash][0], [DateTime]::UtcNow.AddHours(-1))
    $before = Files-Under $work

    $ct = $asm.GetType('Thornswood.Config', $true)
    $cfg = [Activator]::CreateInstance($ct)
    $cfg.ServerAddress = $address
    $zip = $null
    try { $zip = [string]$asm.GetType('Thornswood.Diag', $true).GetMethod('Report').Invoke($null, [object[]]@($cfg, [string]$version)) }
    catch { Yes 'Diag.Report builds a report from the scratch install' $false $_.Exception.ToString(); Done }
    Require-ReportPath $zip

    $reports = Join-Path $prof 'Reports'
    $problems = Report-Problems $zip $reports
    Yes ('the report is ' + $zip + ', and carries what it should') ($problems.Count -eq 0) ($problems -join '; ')
    $inReports = @([IO.Directory]::GetFileSystemEntries($reports) | ForEach-Object { [IO.Path]::GetFileName($_) })
    Yes ('it is the only thing left in Profile\Reports (' + ($inReports -join ', ') + ')') ($inReports.Count -eq 1 -and $inReports[0] -eq [IO.Path]::GetFileName($zip))
    $new = @(Files-Under $work | Where-Object { $before -notcontains $_ })
    Yes ('and the zip is the only new file anywhere in the install (' + ($new -join ', ') + ')') ($new.Count -eq 1 -and $new[0] -eq $zip)

    # The check fails a report packed or written any other way.
    $other = Join-Path $work 'check'
    $c = Join-Path $other 'Reports\thornswood-20261201-0930.zip'
    Changed-Copy $zip $c { param($z) $e = $z.CreateEntry('config.json'); $s = $e.Open(); $s.Write([byte[]](1, 2, 3), 0, 3); $s.Dispose() }
    Yes 'the check fails a report with a file more in it' ((Report-Problems $c (Join-Path $other 'Reports')).Count -gt 0)
    Changed-Copy $zip $c { param($z) $z.GetEntry('SkyrimPrefs.ini').Delete() }
    Yes '  and one with a file less' ((Report-Problems $c (Join-Path $other 'Reports')).Count -gt 0)
    Changed-Copy $zip $c { param($z) $z.GetEntry('skse64.log').Delete(); $e = $z.CreateEntry('skse64.log'); $s = $e.Open(); $s.Write([byte[]](65), 0, 1); $s.Dispose() }
    Yes '  and one whose copy of a file is not the file' ((Report-Problems $c (Join-Path $other 'Reports')).Count -gt 0)
    Changed-Copy $zip $c { param($z) $z.GetEntry('launcher.log').Delete(); $e = $z.CreateEntry('launcher.log'); $b = $utf8.GetBytes($logText); $s = $e.Open(); $s.Write($b, 0, $b.Length); $s.Dispose() }
    Yes '  and one whose launcher.log still has the address and profile number' ((Report-Problems $c (Join-Path $other 'Reports')).Count -gt 0)
    $c2 = Join-Path $prof ([IO.Path]::GetFileName($zip))
    [IO.File]::Copy($zip, $c2, $true)
    Yes '  and one written beside Reports instead of in it' ((Report-Problems $c2 $reports).Count -gt 0)
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
Done
