<#
  test-10434-dev-removal.ps1

  An old dev build removes itself from its own Settings: DevBuild.RemoveSelf
  writes a script that waits for the launcher to close, deletes the install
  folder with rmdir /s /q and the shortcuts to it, and starts that script
  (#10434). The other tests that name it read the source as text, so a script
  that named another folder could pass them.

  This builds the shipped DevBuild.cs and CmdFile.cs the way the launcher is
  built, with stand-ins for the paths and the shortcuts, and lets the script
  run on a scratch folder:

      apps\Thorns%TW10434%-DevBuild    the install that is removed
      apps\Thornswood-DevBuild         the name cmd makes of it when the %
                                       signs are not doubled (TW10434=wood)
      apps\Thorns%TW10434%-DevBuild2   the same name with more after it
      apps\Thornswood                  the main install
      links\dev.lnk, links\main.lnk    a shortcut to each launcher

  The stand-in launcher keeps a file in the install open and stays until the
  script has ended or its time is up, so a script that does not wait for it
  shows. Then each broken copy of DevBuild.cs in $breaks is run the same way,
  and has to fail the check named beside it. Another check failing instead, or
  the copy not building, is a failure here.

  Off Windows it builds and says SKIP for the runs: the script is cmd's. No
  launcher, game or real install is started or touched. It writes only its own
  scratch folder, which it removes.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path (Join-Path $repo 'tests') 'Windows.ps1')
. (Join-Path (Join-Path $repo 'tests') 'Launcher-Csc.ps1')

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host "$script:pass passed, $script:fail failed"
    exit $(if ($script:fail) { 1 } else { 0 })
}

$app = Join-Path (Join-Path $repo 'launcher') 'app'
$cmdFile = Join-Path $app 'CmdFile.cs'
$shipped = [IO.File]::ReadAllText((Join-Path $app 'DevBuild.cs')).Replace("`r`n", "`n")

$driver = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;

namespace Thornswood
{
    class Config
    {
        public bool IsDev = true;
        public string Channel, UpdateBranch, ServerPort, VoicePort, VoiceUrl;
        public void Save(string path) { }
    }
    static class Paths { public static string Root, CfgFile; }
    static class Velo { public static bool Installed = false; }
    static class Icons
    {
        public static string Exe, Links;
        public static List<string> ShortcutsTo(string exe)
        {
            return new List<string> { Path.Combine(Links, exe == Exe ? "dev.lnk" : "main.lnk") };
        }
    }

    static class RemovalTest
    {
        // root, links, the script's path, how many seconds to stay open
        public static int Main(string[] a)
        {
            Paths.Root = a[0];
            Icons.Links = a[1];
            Icons.Exe = Path.Combine(a[0], "Launcher", "Thornswood.exe");
            using (new FileStream(Path.Combine(a[0], "Profile", "held.txt"), FileMode.Open, FileAccess.Read, FileShare.None))
            {
                DevBuild.RemoveSelf();
                var open = Stopwatch.StartNew();
                while (File.Exists(a[2]) && open.Elapsed.TotalSeconds < int.Parse(a[3])) Thread.Sleep(50);
                Console.WriteLine(File.Exists(a[2]) ? "WAITED" : "EARLY");
            }
            return 0;
        }
    }
}
'@

$gone = 'the install is removed'
$waits = 'the script waits for the launcher to close'
$main = 'the main install is left'
$read = 'the folder cmd could read the name as is left'
$longer = 'a folder whose name only starts the same is left'
$devLink = 'the shortcut to the removed launcher goes'
$mainLink = 'the shortcut to the main launcher is left'
$self = 'the script removes itself'

# name, what it is found by, what it becomes, the check it has to fail
$breaks = @(
    @('the folder above the install is removed', 'CmdFile.Literal(root)', 'CmdFile.Literal(Path.GetDirectoryName(root))', $main),
    @('the path goes in as it is', 'CmdFile.Literal(root)', 'root', $read),
    @('every folder that starts with the name is removed', 'sb.Append("rmdir /s /q \"" + CmdFile.Literal(root) + "\"\r\n");',
        'sb.Append("for /d %%d in (\"" + CmdFile.Literal(root) + "*\") do rmdir /s /q \"%%d\"\r\n");', $longer),
    @('nothing is removed', 'sb.Append("rmdir /s /q \"" + CmdFile.Literal(root) + "\"\r\n");', '', $gone),
    @('the script does not wait', 'sb.Append("if not errorlevel 1 ( timeout /t 1 /nobreak >nul & goto wait )\r\n");', '', $waits),
    @('another launcher''s shortcuts go', 'Icons.ShortcutsTo(Icons.Exe)', 'Icons.ShortcutsTo("")', $mainLink)
)

function Build([string]$dev) {
    Build-LauncherCode -Exe -Main 'Thornswood.RemovalTest' -Source $driver, $dev -File $cmdFile
}

function Put([string]$file) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $file)
    [IO.File]::WriteAllText($file, 'x')
}

# Lets one build remove its scratch install, and says how each check came out.
function Remove-Scratch([string]$dll, [int]$staysOpen) {
    $at = Join-Path $scratch ([Guid]::NewGuid().ToString('N'))
    $apps = Join-Path $at 'apps'
    $links = Join-Path $at 'links'
    $temp = Join-Path $at 'temp'
    $install = Join-Path $apps 'Thorns%TW10434%-DevBuild'
    $kept = @{
        $main = Join-Path $apps 'Thornswood'
        $read = Join-Path $apps 'Thornswood-DevBuild'
        $longer = $install + '2'
    }
    foreach ($dir in @($install) + @($kept.Values)) {
        Put (Join-Path (Join-Path $dir 'Launcher') 'Thornswood.exe')
        Put (Join-Path (Join-Path $dir 'Profile') 'held.txt')
    }
    Put (Join-Path $links 'dev.lnk')
    Put (Join-Path $links 'main.lnk')
    $null = New-Item -ItemType Directory -Path $temp
    $bat = Join-Path $temp 'thornswood-dev-remove.cmd'

    $was = @{}
    $set = @{ TEMP = $temp; TMP = $temp; TW10434 = 'wood' }
    foreach ($n in $set.Keys) { $was[$n] = [Environment]::GetEnvironmentVariable($n) }
    try {
        foreach ($n in $set.Keys) { [Environment]::SetEnvironmentVariable($n, $set[$n]) }
        $said = @(Invoke-LauncherExe $dll $install $links $bat ([string]$staysOpen))
        if ($LASTEXITCODE -ne 0) { throw ('the stand-in launcher ended with ' + $LASTEXITCODE + ': ' + ($said -join ' | ')) }
    }
    finally { foreach ($n in $was.Keys) { [Environment]::SetEnvironmentVariable($n, $was[$n]) } }

    # Deleting itself is the script's last line, but not the end of the cmd that
    # runs it: that one still looks for a next line. So the end is that process
    # ending, and one still there when this harness ends fails the gate (#10595).
    # It started before the launcher closed, so it is in this list or has ended.
    $run = @(Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" |
        Where-Object { "$($_.CommandLine)".Contains((Split-Path -Leaf $at)) } |
        ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while ((Test-Path -LiteralPath $bat) -and $clock.Elapsed.TotalSeconds -lt 60) { Start-Sleep -Milliseconds 100 }
    $clock.Restart()
    $ended = @($run | Where-Object { -not $_.WaitForExit(60000) }).Count -eq 0
    Write-Host ('      cmd processes of the script seen: {0}, ended {1} ms after its file was gone' -f $run.Count, $clock.ElapsedMilliseconds)

    $r = [ordered]@{}
    $r[$self] = $ended -and -not (Test-Path -LiteralPath $bat)
    $r[$waits] = $said -contains 'WAITED'
    $r[$gone] = -not (Test-Path -LiteralPath $install)
    foreach ($k in $main, $read, $longer) {
        $r[$k] = (Test-Path -LiteralPath (Join-Path (Join-Path $kept[$k] 'Launcher') 'Thornswood.exe')) -and
                 (Test-Path -LiteralPath (Join-Path (Join-Path $kept[$k] 'Profile') 'held.txt'))
    }
    $r[$devLink] = -not (Test-Path -LiteralPath (Join-Path $links 'dev.lnk'))
    $r[$mainLink] = Test-Path -LiteralPath (Join-Path $links 'main.lnk')
    return $r
}

$dll = $null
try { $dll = Build $shipped }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes 'DevBuild.cs and CmdFile.cs build the way the launcher does' ($null -ne $dll)
foreach ($b in $breaks) {
    Yes ("the line to break is in DevBuild.cs once: " + $b[0]) (($shipped.Split([string[]]@($b[1]), [StringSplitOptions]::None).Count - 1) -eq 1)
}
if ($script:fail) { Done }
if (-not $OnWindows) {
    Write-Host 'SKIP  the removal, shipped and broken: the script is run by cmd, which only Windows has'
    Done
}

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('tw-10434-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $scratch
try {
    $r = Remove-Scratch $dll 4
    foreach ($k in $r.Keys) { Yes $k $r[$k] }

    foreach ($b in $breaks) {
        $broken = $null
        try { $broken = Build ($shipped.Replace($b[1], $b[2])) }
        catch { Write-Host ('      ' + $_.Exception.Message) }
        if (-not $broken) { Yes ('broken, ' + $b[0] + ': it builds') $false; continue }
        # Only the copy that does not wait can end while the launcher is open.
        $r = Remove-Scratch $broken $(if ($b[3] -eq $waits) { 60 } else { 1 })
        $failed = @($r.Keys | Where-Object { -not $r[$_] })
        Yes ('broken, ' + $b[0] + ': fails "' + $b[3] + '" (failed: ' + ($failed -join '; ') + ')') ($failed -ccontains $b[3])
    }
}
finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
}
Done
