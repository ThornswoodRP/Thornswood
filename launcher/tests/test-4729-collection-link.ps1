<#
  test-4729-collection-link.ps1

      pwsh -NoProfile -File .\launcher\tests\test-4729-collection-link.ps1

  Issue #4729. Build-SetupFiles.ps1 takes CollectionUrl from the versioned
  launcher/setup-channels.json (#7876). InstallSteps.Merge writes the setup
  package's address to config.json. Before #4729 every collection button opened it
  as given, and an address with no /collections/<slug> in it turned the
  behind and ahead check off (Checks.CollectionSlug came back empty). Config
  put the shipped collection back only when the field was empty, never when
  it was wrong, and Set-Collection.ps1 warned about an address off
  nexusmods.com and wrote it anyway.

  WHAT IT HOLDS THEM TO.
    1. Compiled with the .NET SDK the launcher builds with, the real
       Config.cs: a config.json whose collection is not an https
       nexusmods.com collection page (another site, plain http, a Nexus
       page that is not a collection, a look-alike host, a user or port in
       it) loads as the shipped collection, launcher.log says which address
       was set aside and why, and the next Save writes the shipped one.
    2. The addresses Nexus really uses, www. and next., with or without
       /games/ and a revision after the slug, load as they are.
    3. Set-Collection.ps1 refuses what the launcher refuses and changes
       nothing, and sets a collection page as before.

  Nothing outside its own scratch folder is written.
#>
[CmdletBinding()]
param([string]$Scratch)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $Repo 'tests\Launcher-Csc.ps1')
$App = Join-Path $Repo 'launcher\app'
if (-not $Scratch) { $Scratch = [IO.Path]::GetTempPath() }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail -gt 0) { exit 1 }
    exit 0
}

$shipped = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf'
$refused = @(
    @{ L = 'another site';                         U = 'https://example.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'plain http';                           U = 'http://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a Nexus page that is not a collection'; U = 'https://www.nexusmods.com/skyrimspecialedition/mods/12604' },
    @{ L = 'a collection with no slug';            U = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/' },
    @{ L = 'a host that ends in nexusmods.com';    U = 'https://evilnexusmods.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a host that starts with nexusmods.com'; U = 'https://www.nexusmods.com.example.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a user in the address';                U = 'https://someone@www.nexusmods.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a port in the address';                U = 'https://www.nexusmods.com:8443/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a mistyped address';                   U = 'htps://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf' },
    @{ L = 'a slug that is not letters and digits'; U = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/7es-sxf' }
)
$kept = @(
    'https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf',
    'https://www.nexusmods.com/games/skyrimspecialedition/collections/abc123/revisions/4',
    'https://next.nexusmods.com/skyrimspecialedition/collections/7essxf',
    'https://nexusmods.com/games/skyrimspecialedition/collections/7essxf/'
)

# ---- 1 and 2: compiled --------------------------------------------------------
Yes ('the .NET SDK the launcher builds with is on this machine (' + $LauncherDotnet + ')') (Test-Path -LiteralPath $LauncherDotnet)
if (-not (Test-Path -LiteralPath $LauncherDotnet)) { Done }

$driver = @'
using System;
using System.IO;

namespace Thornswood
{
    static class Paths { public static string LogFile; }

    static class CollectionLinkTest
    {
        static int Main(string[] args)
        {
            string path = args[0];
            Paths.LogFile = args[1];
            // What the next start of the launcher would see, then what its
            // next Save would leave in config.json.
            Config c = Config.Load(path);
            Console.WriteLine(c.CollectionUrl);
            c.Save(path);
            Console.WriteLine(Config.Load(path).CollectionUrl);
            return 0;
        }
    }
}
'@

$files = @('Config.cs', 'LooseString.cs', 'Secrets.cs', 'Swallow.cs', 'WholeFile.cs') | ForEach-Object { Join-Path $App $_ }
$dll = $null
try { $dll = Build-LauncherCode -Exe -Source $driver -File $files }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes "Config.cs compiles with the .NET SDK the launcher builds with, C# $LauncherLangVersion" ($null -ne $dll)
if (-not $dll) { Done }

$work = Join-Path $Scratch ('thornswood-4729-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    $n = 0
    function Load([string]$url) {
        $script:n++
        $dir = Join-Path $work ('c' + $script:n)
        $null = New-Item -ItemType Directory -Force -Path $dir
        $cfg = Join-Path $dir 'config.json'
        $log = Join-Path $dir 'launcher.log'
        [IO.File]::WriteAllText($cfg, (@{ CollectionUrl = $url; Channel = 'dev' } | ConvertTo-Json))
        $out = @(Invoke-LauncherExe $dll $cfg $log | ForEach-Object { [string]$_ })
        $said = if (Test-Path -LiteralPath $log) { [IO.File]::ReadAllText($log) } else { '' }
        $saved = (Get-Content -LiteralPath $cfg -Raw | ConvertFrom-Json)
        return [pscustomobject]@{ Loaded = $out[0]; Reloaded = $out[1]; Log = $said; Saved = $saved }
    }

    foreach ($r in $refused) {
        $got = Load $r.U
        Yes ("{0} loads as the shipped collection ({1})" -f $r.L, $got.Loaded) ($got.Loaded -eq $shipped)
        Yes '  launcher.log names the address it set aside and says why' (
            $got.Log.Contains('config.json names ' + $r.U + ' as the collection') -and
            $got.Log.Contains('not an https nexusmods.com collection page') -and $got.Log.Contains($shipped))
        Yes '  the next Save writes the shipped collection and keeps the rest' (
            $got.Saved.CollectionUrl -eq $shipped -and $got.Reloaded -eq $shipped -and $got.Saved.Channel -eq 'dev')
    }

    foreach ($u in $kept) {
        $got = Load $u
        Yes ("a collection page Nexus uses loads as it is ({0})" -f $u) ($got.Loaded -eq $u -and $got.Reloaded -eq $u)
        Yes '  and launcher.log says nothing about it' (-not $got.Log.Contains('CollectionUrl'))
    }

    $got = Load ''
    Yes 'an empty collection still loads as the shipped one, with nothing in launcher.log' ($got.Loaded -eq $shipped -and -not $got.Log.Contains('CollectionUrl'))
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

# ---- 3: Set-Collection --------------------------------------------------------
$set = Join-Path $Repo 'scripts\ops\Set-Collection.ps1'
$pwsh = (Get-Process -Id $PID).Path
$work = Join-Path $Scratch ('thornswood-4729s-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    function SetCollection([string]$url) {
        $root = Join-Path $work ('r' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
        $rel = Join-Path $root 'release'
        $null = New-Item -ItemType Directory -Force -Path $rel
        [IO.File]::WriteAllText((Join-Path $root 'config.json'), '{"CollectionUrl":"' + $shipped + '"}')
        [IO.File]::WriteAllText((Join-Path $rel 'version.json'), '{"launcherVersion":"1.2.1","packs":[],"collectionUrl":"' + $shipped + '"}')
        $out = (& $pwsh -NoProfile -File $set -Url $url -Root $root -ReleaseDir $rel -NoPush -NoPause 2>&1 | Out-String)
        return [pscustomobject]@{
            Code = $LASTEXITCODE; Out = $out
            Cfg = (Get-Content -LiteralPath (Join-Path $root 'config.json') -Raw | ConvertFrom-Json).CollectionUrl
            Feed = (Get-Content -LiteralPath (Join-Path $rel 'version.json') -Raw | ConvertFrom-Json).collectionUrl
        }
    }
    foreach ($r in $refused) {
        $got = SetCollection $r.U
        Yes ("Set-Collection refuses {0} and changes nothing" -f $r.L) (
            $got.Code -ne 0 -and $got.Out -match 'not a Nexus collection page' -and $got.Cfg -eq $shipped -and $got.Feed -eq $shipped)
    }
    $next = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/abc123'
    $got = SetCollection $next
    Yes 'Set-Collection sets a collection page in both files' ($got.Code -eq 0 -and $got.Cfg -eq $next -and $got.Feed -eq $next)
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
