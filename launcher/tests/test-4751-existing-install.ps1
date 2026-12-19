<#
  test-4751-existing-install.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4751-existing-install.ps1

  Setup run again finds the install already on this PC (#4751). The record of
  where Thornswood is, install-root.txt, lives in Velopack's folder, and
  Velopack's Setup.exe run over an install renames that folder away and
  installs into an empty one, so setup's second run found no record and opened
  the install window on InstallPlace.StartRoot, which never looked for the
  install already there. Another folder then made a second install beside the
  first. What outlives Velopack's folder is Thornswood's own entry in Installed
  apps (Register.Ensure, one per install folder), so the window reads those.

  What it holds:
    1. Read from the code: the window starts on the earlier install when there
       is one, found from Register.Installs with InstallPlace.Earlier; the line
       under the folder says so (InstallPlace.SayEarlier); and Install asks
       before a second install (InstallPlace.OtherFolderQuestion), with No the
       default and No going back to the earlier folder, before anything else
       Install checks.
    2. The rule (InstallPlace.cs, built with a driver by the .NET SDK the
       launcher builds with, tests\Launcher-Csc.ps1), on scratch folders:
       a. a listed folder with its config.json is the earlier install;
       b. a listed folder that is gone, or holds no config.json, is not;
       c. entries with no full path are passed over for the next;
       d. nothing listed is no earlier install;
       e. the line: none says nothing, the same folder says it is installed
          here, another folder is a warning naming the earlier one;
       f. the question names both folders.
    3. Register.Installs on stand-in entries in a scratch key under this
       account's registry (Windows only): the folder of every Thornswood
       entry, "Thornswood" and "Thornswood-<hash>", and nothing else's or
       an entry with no folder; and off Windows, Register.Installs() finds
       none and throws nothing (.NET's Registry there has a null
       CurrentUser, which threw as the window was made headless on Linux).

  On main as it was, 1 fails (the window starts on StartRoot alone and Install
  asks nothing) and 2 and 3 do not build (no Earlier, no Installs).

  Writes only its scratch folder and its scratch key, and removes both, beyond
  the builds Launcher-Csc.ps1 keeps under out\harness.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')   # the .NET SDK the launcher builds with
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$why = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host ("FAIL  $what" + $(if ($why) { ' | ' + $why } else { '' })) }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$sep = [IO.Path]::DirectorySeparatorChar
function Under([string]$dir, [string]$rel) { return [IO.Path]::Combine($dir, $rel.Replace('\', [string]$sep)) }
$App = Under $Repo 'launcher\app'
$window = [IO.File]::ReadAllText((Join-Path $App 'InstallWindow.cs')).Replace("`r`n", "`n")

# ---- 1. the window, read from the code ----------------------------------------
$startAt = $window.IndexOf('installRoot = InstallPlace.StartRoot(skyrimDrive);')
$earlierAt = $window.IndexOf('earlier = Earlier();')
$takeAt = $window.IndexOf('if (earlier != null) installRoot = earlier;')
$firstSet = $window.IndexOf('SetRoot(installRoot);')
Yes '1. the window starts on the earlier install, after StartRoot and before the folder is shown' (
    $startAt -ge 0 -and $earlierAt -gt $startAt -and $takeAt -gt $earlierAt -and $firstSet -gt $takeAt)
Yes '1. the earlier install is found from Thornswood''s entries in Installed apps' (
    $window.Contains('InstallPlace.Earlier(Register.Installs(), InstallPlace.IsInstall)'))
$s = $window.IndexOf('void SetRoot(string path)')
$setRoot = if ($s -ge 0) { $window.Substring($s, [Math]::Min(2000, $window.Length - $s)) } else { '' }
Yes '1. the line under the folder says what is already installed, for every folder chosen' (
    $setRoot.Contains('txtEarlier.Text = InstallPlace.SayEarlier(earlier, installRoot, out colour);'))
$s = $window.IndexOf('void Start()')
$start = if ($s -ge 0) { $window.Substring($s, [Math]::Min(2400, $window.Length - $s)) } else { '' }
$ask = $start.IndexOf('await Ask.YesNoAsync(InstallPlace.OtherFolderQuestion(earlier, installRoot), Title_, Ask.Icon.Warning, true,')
Yes '1. Install asks before a second install, with No the default' ($ask -ge 0)
Yes '1. and No goes back to the earlier folder' ($ask -ge 0 -and $start.IndexOf('SetRoot(earlier);', $ask) -gt $ask)
Yes '1. before anything else Install checks' ($ask -ge 0 -and $start.IndexOf('InstallPlace.Short(') -gt $ask -and $start.IndexOf('OtherDriveQuestion') -gt $ask)

Yes 'the .NET SDK the launcher builds with is on this machine' (Test-Path -LiteralPath $LauncherDotnet) $LauncherDotnet
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

# ---- 2. the rule ----------------------------------------------------------------
$driver = @'
using System;
using System.Collections.Generic;
using System.IO;
using Thornswood;

namespace Thornswood
{
    // Stands in for launcher\app\Swallow.cs. This driver has no launcher.log.
    static class Swallow { public static void Note(string where, Exception e) { } }
}

static class EarlierInstallDriver
{
    static int failed;

    static void Yes(string name, bool ok, string why)
    {
        Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name + (ok || why == null ? "" : " | " + why));
        if (!ok) failed++;
    }

    static int Main(string[] a)
    {
        string scratch = a[0];
        string one = Path.Combine(scratch, "one", "Thornswood");
        string gone = Path.Combine(scratch, "gone", "Thornswood");
        string bare = Path.Combine(scratch, "bare", "Thornswood");
        string other = Path.Combine(scratch, "other", "Thornswood");
        Directory.CreateDirectory(one);
        File.WriteAllText(Path.Combine(one, "config.json"), "{}");
        Directory.CreateDirectory(bare);

        string got = InstallPlace.Earlier(new[] { one }, InstallPlace.IsInstall);
        Yes("2a. a listed folder with its config.json is the earlier install", got == one, got);
        got = InstallPlace.Earlier(new[] { gone, bare }, InstallPlace.IsInstall);
        Yes("2b. a listed folder that is gone, or holds no config.json, is not", got == null, got);
        got = InstallPlace.Earlier(new[] { "", null, "Thornswood", gone, one + "\\" }, InstallPlace.IsInstall);
        Yes("2c. entries with no full path are passed over for the next, and a closing backslash goes", got == one, got);
        Yes("2d. nothing listed is no earlier install",
            InstallPlace.Earlier(new string[0], InstallPlace.IsInstall) == null && InstallPlace.Earlier(null, InstallPlace.IsInstall) == null, null);

        string colour;
        string line = InstallPlace.SayEarlier(null, one, out colour);
        Yes("2e. with no earlier install the line says nothing", line == "", line);
        line = InstallPlace.SayEarlier(one, one + "\\", out colour);
        Yes("2e. on the earlier install's folder it says Thornswood is installed here, and that installing again keeps its settings",
            colour == "Faint" && line.Contains("already installed in this folder") && line.Contains("keeps its settings"), colour + ": " + line);
        line = InstallPlace.SayEarlier(one, other, out colour);
        Yes("2e. on another folder it warns, naming the earlier one",
            colour == "Warn" && line.Contains(one) && line.Contains("second install"), colour + ": " + line);

        string q = InstallPlace.OtherFolderQuestion(one, other);
        Yes("2f. the question names both folders and says it is a second install",
            q.Contains(one) && q.Contains(other) && q.Contains("second"), q);
        return failed > 0 ? 1 : 0;
    }
}
'@

$tmp = & (Under $Repo 'scripts\release\Get-ScratchDir.ps1') ('test-4751-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $dll = $null
    try {
        $dll = Build-LauncherCode -Exe -Source $driver -File @(
            (Join-Path $App 'InstallSteps.cs'), (Join-Path $App 'InstallAgreements.cs'), (Join-Path $App 'PathFence.cs'),
            (Join-Path $App 'InstallPlace.cs'), (Join-Path $App 'InstallShortcut.cs'), (Join-Path $App 'Failure.cs'), (Join-Path $App 'WholeFile.cs')) `
            -Resource @{ 'skyrim-files.json' = (Under $Repo 'records\skyrim-files.json') }
    } catch { Yes '2. the rule builds with a driver' $false $_.Exception.Message }
    if ($dll) {
        Yes '2. the rule builds with a driver' $true
        $out = @(Invoke-LauncherExe $dll $tmp 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        foreach ($l in $out) {
            if ($l -match '^PASS  (.*)$') { Yes $Matches[1] $true }
            elseif ($l -match '^FAIL  (.*)$') { Yes $Matches[1] $false }
        }
        Yes '2. the driver ran to its end' ($code -eq 0 -or @($out | Where-Object { $_ -match '^FAIL  ' }).Count -gt 0) ($out -join ' / ')
    }
}
finally { Remove-Item -LiteralPath $tmp -Recurse -Force }

# ---- 3. Register.Installs ---------------------------------------------------------
$stubs = @'
namespace Thornswood4751
{
    static class Paths { public static string Root = ""; public static string ProfileDir = ""; }
    public class Config { public string BuildName = "Thornswood"; public string SiteUrl = ""; }
    static class Velo
    {
        public static bool Installed = false;
        public class Where { public string AppId = ""; public string UpdateExePath = ""; }
        public static Where Locator = new Where();
    }
    static class Swallow { public static void Note(string where, System.Exception e) { } }
    public static class Api
    {
        public static string Installs(string under)
        {
            var l = Register.Installs(Microsoft.Win32.Registry.CurrentUser, under);
            l.Sort(System.StringComparer.Ordinal);
            return string.Join("|", l);
        }
        public static string Here()
        {
            return string.Join("|", Register.Installs());
        }
    }
}
'@
$register = [IO.File]::ReadAllText((Join-Path $App 'Register.cs')) -replace 'namespace Thornswood\b', 'namespace Thornswood4751'
$api = $null
try { $null = Add-LauncherType -Source $register, $stubs; $api = 'Thornswood4751.Api' -as [type] }
catch { Yes '3. Register.cs builds with stand-ins' $false $_.Exception.Message }
if ($api) {
    Yes '3. Register.cs builds with stand-ins' $true
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        # Off Windows there are no Installed apps, and .NET's Registry there
        # is a stand-in whose CurrentUser is null: the window starts as for a
        # first install rather than throwing as it is made (#4751, the
        # headless window tests on Linux).
        $here = $null
        try { $here = $api::Here() } catch { $here = 'threw: ' + $_.Exception.GetBaseException().GetType().Name }
        Yes "3. off Windows, Register.Installs() finds no install and throws nothing ($here)" ($here -ceq '')
        Write-Host 'SKIP  3. Register.Installs reads this account''s registry, which only Windows has'
    } else {
        $top = 'Software\Thornswood-test-4751-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
        $under = $top + '\Uninstall'
        $hk = [Microsoft.Win32.Registry]::CurrentUser
        try {
            $entries = [ordered]@{
                'Thornswood-0a1b2c3d' = 'C:\Games\Thornswood'
                'Thornswood'          = 'D:\Thornswood'
                'Thornswoodish'       = 'E:\Not Thornswood'
                'SomethingElse'       = 'F:\Something'
                'Thornswood-ffffffff' = $null
            }
            foreach ($k in $entries.Keys) {
                $key = $hk.CreateSubKey($under + '\' + $k)
                try {
                    $key.SetValue('DisplayName', 'stand-in')
                    if ($entries[$k]) { $key.SetValue('InstallLocation', $entries[$k]) }
                } finally { $key.Dispose() }
            }
            $got = $api::Installs($under)
            Yes "3. the folder of every Thornswood entry and nothing else's ($got)" ($got -ceq 'C:\Games\Thornswood|D:\Thornswood')
            Yes '3. a key that is not there is no install' ($api::Installs($top + '\Nothing') -ceq '')
        } finally { $hk.DeleteSubKeyTree($top, $false) }
    }
}

Done
