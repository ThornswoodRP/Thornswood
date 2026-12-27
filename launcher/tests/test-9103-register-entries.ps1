<#
  test-9103-register-entries.ps1

      pwsh -NoProfile -File .\launcher\tests\test-9103-register-entries.ps1

  Installed apps keeps no entry for a launcher folder that is gone (#9103).

  Every launch wrote an entry under HKCU\...\Uninstall\Thornswood-<hash> for
  the folder it ran from (Register.Ensure, from Shell.Run), a test's or a
  proof's folder under temp included, and only the launcher's own uninstall
  (Register.Forget) took one out. So an entry outlived its folder: on one PC
  on 13 Dec, Installed apps listed two "Thornswood Dev" installs that were no
  longer there.

  WHAT THIS HOLDS.
    Read from the code:
      1. Register.Ensure(cfg) does its work through the seam this harness
         runs, with this account's hive, the real Uninstall key and the temp
         folder; and the seam takes out dead entries before it decides
         whether to write.
    Built (the .NET SDK the launcher builds with):
      2. Throwaway: the temp folder and a folder inside it are throwaway; a
         folder whose name only starts like it, and a folder elsewhere, are
         not.
      3. Gone: a folder whose drive is there and which is not; never one on a
         drive that is not there, one that is there, or one with no full path.
    Run on Windows, against a scratch key under HKCU\Software, never the real
    Uninstall key:
      4. Ensure from a root under temp writes no entry.
      5. Ensure from a real root takes out the Thornswood entry whose folder
         is gone, and keeps the one whose folder is there, the one that names
         no folder, the one on a drive that is not there and another app's;
         and writes its own, naming its root.
    Off Windows the registry half prints SKIP, which is not a pass.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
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
function Body([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return '' }
    $open = $text.IndexOf('{', $at); $depth = 0
    for ($i = $open; $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ } elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($at, $i - $at + 1) } }
    }
    return ''
}

$App = Join-Path (Join-Path $Repo 'launcher') 'app'
$src = [IO.File]::ReadAllText((Join-Path $App 'Register.cs')).Replace("`r", '')

# ---- 1. read from the code -------------------------------------------------------
$outer = Body $src 'public static void Ensure(Config cfg)'
Yes '1. Ensure(cfg) works through the seam, with this account''s hive, the Uninstall key, Root and the temp folder' (
    $outer -match 'Ensure\(Registry\.CurrentUser, Root, cfg, Paths\.Root, exe, Path\.GetTempPath\(\)\);')
$inner = Body $src 'public static string Ensure(RegistryKey hive, string under, Config cfg, string root, string exe, string temp)'
$pruneAt = $inner.IndexOf('Prune(hive, under, mine, FolderMayExist)')
$throwAt = $inner.IndexOf('if (Throwaway(root, temp)) return null;')
$writeAt = $inner.IndexOf('hive.CreateSubKey(under')
Yes '1. the seam takes out dead entries, then writes nothing for a throwaway root, then writes' (
    $pruneAt -ge 0 -and $throwAt -gt $pruneAt -and $writeAt -gt $throwAt) ("prune $pruneAt, throwaway $throwAt, write $writeAt")

# ---- 2 to 5, built --------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $LauncherDotnet)) {
    Write-Host 'SKIP  2 to 5, Register.cs built and run: the .NET SDK the launcher builds with is not on this machine'
    Done
}

$stubs = @'
using System;
using System.Collections.Generic;
using Microsoft.Win32;

namespace Thornswood9103
{
    static class Paths { public static string Root = ""; public static string ProfileDir = ""; }
    public class Config { public string BuildName = "Thornswood"; public string SiteUrl = ""; }
    static class Velo
    {
        public static bool Installed = false;
        public class Where { public string AppId = ""; public string UpdateExePath = ""; }
        public static Where Locator = new Where();
    }
    static class Swallow { public static void Note(string where, Exception e) { Console.WriteLine("NOTE " + where + ": " + e.Message); } }

    public static class Api
    {
        public static string Key(string path) { return Register.KeyName(path); }
        public static bool Throwaway(string root, string temp) { return Register.Throwaway(root, temp); }

        public static bool Gone(string at, string[] there)
        {
            var s = new HashSet<string>(there, StringComparer.OrdinalIgnoreCase);
            return Register.Gone(at, p => s.Contains(p));
        }

        public static string Ensure(string under, string root, string exe, string temp)
        {
            return Register.Ensure(Registry.CurrentUser, under, new Config { BuildName = "Thornswood Dev" }, root, exe, temp) ?? "(none)";
        }

        public static string Keys(string under)
        {
            using (RegistryKey u = Registry.CurrentUser.OpenSubKey(under))
            {
                if (u == null) return "";
                var l = new List<string>(u.GetSubKeyNames());
                l.Sort(StringComparer.Ordinal);
                return string.Join("|", l);
            }
        }

        public static string Location(string under, string name)
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(under + "\\" + name))
                return k == null ? null : k.GetValue("InstallLocation") as string;
        }
    }
}
'@
$register = $src -replace 'namespace Thornswood\b', 'namespace Thornswood9103'
$api = $null
try { $null = Add-LauncherType -Source $register, $stubs; $api = 'Thornswood9103.Api' -as [type] }
catch { Yes 'Register.cs builds with stand-ins' $false $_.Exception.Message; Done }
Yes 'Register.cs builds with stand-ins' ($null -ne $api)
if (-not $api) { Done }

# ---- 2. Throwaway ---------------------------------------------------------------------
$temp = [IO.Path]::GetTempPath()
$tempBare = $temp.TrimEnd('\', '/')
$inTemp = Join-Path $tempBare (Join-Path 'tw-proof-9103' 'root')
$sibling = $tempBare + 'X' + [IO.Path]::DirectorySeparatorChar + 'Thornswood'
$elsewhere = Join-Path $Repo (Join-Path 'out' 'Thornswood')
Yes '2. the temp folder itself is throwaway' ($api::Throwaway($tempBare, $temp))
Yes '2. a folder inside it is throwaway, whatever its case' ($api::Throwaway($inTemp, $temp) -and $api::Throwaway($inTemp.ToUpperInvariant(), $temp.ToLowerInvariant()))
Yes '2. a folder whose name only starts like the temp folder is not' (-not $api::Throwaway($sibling, $temp)) $sibling
$repoInTemp = $Repo.StartsWith($tempBare, [StringComparison]::OrdinalIgnoreCase)
if ($repoInTemp) { Write-Host "SKIP  2. a folder elsewhere: this checkout is itself inside the temp folder ($Repo)" }
else { Yes '2. a folder elsewhere is not' (-not $api::Throwaway($elsewhere, $temp)) $elsewhere }
Yes '2. no root, or one with no full path, is not' (-not $api::Throwaway('', $temp) -and -not $api::Throwaway('Thornswood', $temp))

# ---- 3. Gone --------------------------------------------------------------------------
$drive = [IO.Path]::GetPathRoot($temp)
$at = Join-Path $drive (Join-Path 'tw9103' 'gone')
Yes '3. a folder whose drive is there and which is not is gone' ($api::Gone($at, [string[]]@($drive)))
Yes '3. one on a drive that is not there is not gone' (-not $api::Gone($at, [string[]]@()))
Yes '3. one that is there is not gone' (-not $api::Gone($at, [string[]]@($drive, $at)))
Yes '3. no folder, or one with no full path, is not gone' (-not $api::Gone('', [string[]]@($drive)) -and -not $api::Gone('tw9103', [string[]]@($drive)))

# ---- 4 and 5, the registry ---------------------------------------------------------------
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    Write-Host 'SKIP  4 and 5. Register.Ensure writes this account''s registry, which only Windows has'
    Done
}
if ($repoInTemp) {
    Yes '4 and 5 need a real root outside the temp folder, and this checkout is inside it' $false $Repo
    Done
}

$tag = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$top = 'Software\Thornswood-test-9103-' + $tag
$under = $top + '\Uninstall'
$hk = [Microsoft.Win32.Registry]::CurrentUser
$work = Join-Path $Repo (Join-Path 'out' (Join-Path 'harness' ('9103-' + $tag)))
$live = Join-Path $work 'live'
$dead = Join-Path $work 'dead'
$root = Join-Path $work 'Thornswood'
$tempRoot = Join-Path $tempBare ('tw-proof-9103-' + $tag)
$unplugged = @(68..90 | ForEach-Object { [string][char]$_ + ':\' } | Where-Object { -not (Test-Path -LiteralPath $_) })[0]
try {
    New-Item -ItemType Directory -Force -Path $live, $root, $tempRoot | Out-Null
    $exe = Join-Path $root 'Thornswood.exe'
    [IO.File]::WriteAllBytes($exe, [byte[]]@(77, 90))
    $tempExe = Join-Path $tempRoot 'Thornswood.exe'
    [IO.File]::WriteAllBytes($tempExe, [byte[]]@(77, 90))

    $deadKey = $api::Key($dead)
    $nextDeadKey = $api::Key($dead + '2')
    $liveKey = $api::Key($live)
    $entries = [ordered]@{
        'Thornswood-dead0001' = $dead + 'unrelated'
        $deadKey = $dead
        $liveKey = $live
        'Thornswood-noloc001'      = $null
        'OtherApp'                 = $dead
    }
    if ($unplugged) {
        $unpluggedKey = $api::Key($unplugged + 'Thornswood')
        $entries[$unpluggedKey] = $unplugged + 'Thornswood'
    }
    foreach ($k in $entries.Keys) {
        $key = $hk.CreateSubKey($under + '\' + $k)
        try {
            $key.SetValue('DisplayName', 'stand-in')
            if ($entries[$k]) { $key.SetValue('InstallLocation', $entries[$k]) }
        } finally { $key.Dispose() }
    }

    $fileKey = $api::Key($exe)
    $key = $hk.CreateSubKey($under + '\' + $fileKey)
    try { $key.SetValue('InstallLocation', $exe) } finally { $key.Dispose() }

    # 4. a throwaway root: dead entries still go, and nothing is written for it
    $before = $api::Keys($under)
    $wrote = $api::Ensure($under, $tempRoot, $tempExe, $temp)
    $after = $api::Keys($under)
    Yes '4. Ensure from a root under temp writes no entry' ($wrote -ceq '(none)') $wrote
    $added = @($after.Split('|') | Where-Object { $before.Split('|') -notcontains $_ })
    Yes '4. and no key appears for it' ($added.Count -eq 0) ($added -join ', ')
    Yes '4. and it still takes out the entry whose folder is gone' ($after.Split('|') -notcontains $deadKey) $after

    # 5. a real root
    $key = $hk.CreateSubKey($under + '\' + $nextDeadKey)
    try { $key.SetValue('InstallLocation', $dead + '2') } finally { $key.Dispose() }
    $wrote = $api::Ensure($under, $root, $exe, $temp)
    $after = $api::Keys($under).Split('|')
    Yes '5. Ensure from a real root writes its own entry' ($wrote -match '^Thornswood-[0-9a-f]{8}$' -and $after -contains $wrote) $wrote
    Yes '5. naming its root' ($api::Location($under, $wrote) -ceq $root) ([string]$api::Location($under, $wrote))
    Yes '5. the Thornswood entry whose folder is gone is taken out' ($after -notcontains $nextDeadKey) ($after -join '|')
    Yes '5. the one whose folder is there stays' ($after -contains $liveKey)
    Yes '5. the one that names no folder stays' ($after -contains 'Thornswood-noloc001')
    Yes '5. a different entry sharing the prefix stays' ($after -contains 'Thornswood-dead0001')
    Yes '5. an existing file is not a confirmed missing path' ($after -contains $fileKey)
    Yes '5. another app''s entry stays, gone folder and all' ($after -contains 'OtherApp')
    if ($unplugged) { Yes "5. the one on a drive that is not there ($unplugged) stays" ($after -contains $unpluggedKey) }
    else { Write-Host 'SKIP  5. the one on a drive that is not there: every letter from D to Z is in use here' }
    $again = $api::Ensure($under, $root, $exe, $temp)
    Yes '5. a second start keeps its own entry' ($again -ceq $wrote -and $api::Keys($under).Split('|') -contains $wrote) $again
}
finally {
    $hk.DeleteSubKeyTree($top, $false)
    foreach ($d in @($work, $tempRoot)) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
}
Yes 'the scratch key is gone afterwards' ($null -eq $hk.OpenSubKey($top))

Done
