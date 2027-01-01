<#
.SYNOPSIS
  Tries the build of Thornswood's animation, body and outfit files on GitHub's Windows runner, and says only counts and checksums (#10582).

.DESCRIPTION
  Tries the build of Thornswood's animation, body and outfit files on
  GitHub's Windows runner, and says only counts and checksums (#10582):

      pwsh scripts/mods/Measure-GeneratedBuild.ps1 -Fetch -Work <empty folder>
      pwsh scripts/mods/Measure-GeneratedBuild.ps1 -Build -Work <the same folder>

  WHY. The files Build-Generated.ps1 makes were built by a Ship, and releases
  no longer come from one, so the newest releases do not list them. Patrick
  decided on 28 Dec 2026 that GitHub's Windows machine may build them, after
  a trial. Pandora and BodySlide open a window even from a command line, and
  nobody has seen them do it there. This is the trial, run by
  .github\workflows\generated-trial.yml. It ships nothing.

  -Fetch is the only part that holds the Nexus key. It downloads the archives
  below, each held to the size and md5 records\collection-published.json
  gives it, and runs nothing from them.

  -Build refuses to run where the key is. From the downloaded archives alone:
    1. lists the files of the two mods whose own outfits are in question,
       their .bsa archives included, names only;
    2. lays the build's ten mods out with Install-NexusRevision.ps1, in a
       folder made for it. No Skyrim is there: SkyrimSE.exe is an empty file
       of that name, because the build asks only that one is beside Data;
    3. runs Build-Generated.ps1 as a Ship does, twice: for Pandora's part of
       records\generated.json, then for BodySlide's. In one run a Pandora
       that did not open would stop the build before BodySlide was tried;
    4. says for each tool the windows it opened and what they said, how the
       build ended and, when it did not finish, the end of the tool's log;
    5. says how many of the files asked for were built, each with its sha256,
       and what Check-CoveredBodies.ps1 says, before the build and after.

  Each tool gets one run, with Build-Generated.ps1's own time limits. A tool
  that does not open is an answer, not a fault to get past.

  NO BUILT FILE LEAVES. They are other authors' work (THIRD-PARTY.md). They
  are read here for their checksums and deleted with -Work's build folder
  before this ends. The tools get no token and none of the runner's own
  output files. tests\test-10582-generated-trial.ps1 holds this and the
  workflow to that.

  Exit 0 when both tools built, 2 when one did not (the report says which and
  what it said), 1 when the trial itself could not run.

.PARAMETER Fetch
  Downloads the archives into -Work, with the Nexus key.

.PARAMETER Build
  Lays out, builds and reports, from what -Fetch left in -Work. No key.

.PARAMETER Work
  The trial's own folder. -Fetch wants it empty or not there.

.PARAMETER Collection
  The published collection's record.

.PARAMETER BuildList
  What to build. records\generated.json.

.PARAMETER Outfits
  The outfit files the build should make. records\generated-outfits.txt.

.PARAMETER Known
  The animation and body files the build should make, with the checksums of
  the build of 26 Oct 2026.

.PARAMETER BuildFiles
  The Nexus file ids of the mods the build reads.

.PARAMETER ListFiles
  The Nexus file ids whose files are only listed.
#>
#Requires -Version 7
[CmdletBinding()]
param(
    [switch]$Fetch,
    [switch]$Build,
    [Parameter(Mandatory = $true)][string]$Work,
    [string]$Collection = (Join-Path $PSScriptRoot '../../records/collection-published.json'),
    [string]$BuildList = (Join-Path $PSScriptRoot '../../records/generated.json'),
    [string]$Outfits = (Join-Path $PSScriptRoot '../../records/generated-outfits.txt'),
    [string]$Known = (Join-Path $PSScriptRoot '../../tests/fixtures/3715-generated.txt'),
    # BodySlide; CBBE, HIMBO, Common Clothes', Immersive Armours' and More
    # Craftable Equipment's BodySlide projects; CBBE 3BA; Pandora; Precision;
    # True Directional Movement.
    [long[]]$BuildFiles = @(767958, 489053, 728973, 355184, 461940, 338437, 600100, 813165, 798533, 798770),
    # Common Clothes (mod 5063) and More Craftable Equipment (mod 44666).
    [long[]]$ListFiles = @(10870, 363683)
)

$ErrorActionPreference = 'Stop'
$Repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$utf8 = [Text.UTF8Encoding]::new($false)
$Domain = 'skyrimspecialedition'

# One line of the report. What a tool or an archive named is somebody else's
# text on a public log: no control characters, no words the runner takes as a
# command, and no more than a line's worth.
function Say([string]$Text) {
    $t = ($Text -replace '[\x00-\x1f\x7f]', ' ') -replace '::', ': :' -replace '##\[', '## ['
    if ($t.Length -gt 400) { $t = $t.Substring(0, 400) + ' ...' }
    [Console]::Out.WriteLine($t)
}
function Head([string]$Text) { Say ''; Say $Text; Say ('-' * $Text.Length) }
function Stop-Trial([string]$Why) { Say ''; Say ('STOP. ' + $Why); exit 1 }

function Read-Collection {
    $doc = [IO.File]::ReadAllText($Collection) | ConvertFrom-Json -Depth 40
    if (-not $doc.published -or -not $doc.published.mods) { Stop-Trial ($Collection + ' holds no published collection.') }
    return $doc
}
function Get-CollectionMod($Doc, [long]$FileId) {
    $hit = @($Doc.published.mods | Where-Object { [long]$_.source.fileId -eq $FileId })
    if ($hit.Count -ne 1) { Stop-Trial ('the published collection has ' + $hit.Count + ' mods with file ' + $FileId + ', so the trial''s list of archives is out of date.') }
    return $hit[0]
}

# The collection with only the build's mods in it, for Install-NexusRevision.ps1.
# Its plugins and their rules are left out, because the plugins they name are
# in the other mods. So are the patches: each is for a plugin, which neither
# tool reads. Mod rules that name an absent mod match nothing.
function New-TrialCollection($Doc, [long[]]$FileIds) {
    $mods = @($FileIds | ForEach-Object {
            $m = Get-CollectionMod $Doc $_
            $m | Select-Object -Property * -ExcludeProperty patches
        })
    return [ordered]@{
        info = $Doc.published.info; mods = $mods; modRules = @($Doc.published.modRules)
        plugins = @(); pluginRules = [ordered]@{ plugins = @(); groups = @() }
    }
}

# records\generated.json with one tool's part taken out.
function New-PartList([string]$Without) {
    $l = [IO.File]::ReadAllText($BuildList) | ConvertFrom-Json -Depth 20 -AsHashtable
    [void]$l.Remove($Without)
    return ($l | ConvertTo-Json -Depth 20)
}

# What was asked for against what the build recorded, by path.
function Compare-Built([string[]]$Want, [hashtable]$Built) {
    $have = @($Want | Where-Object { $Built.ContainsKey($_) })
    return [pscustomobject]@{ Asked = $Want.Count; Built = $have.Count; Missing = @($Want | Where-Object { -not $Built.ContainsKey($_) }) }
}
function Get-Sha256([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }

$Work = [IO.Path]::GetFullPath($Work)
$cache = Join-Path $Work 'cache'
$listed = Join-Path $Work 'listed'
if ([bool]$Fetch -eq [bool]$Build) { Stop-Trial 'Say -Fetch or -Build, one of the two.' }

# ===================================================== the download, with the key
if ($Fetch) {
    if ((Test-Path -LiteralPath $Work) -and @(Get-ChildItem -LiteralPath $Work -Force).Count) { Stop-Trial ($Work + ' is not empty.') }
    . (Join-Path $Repo 'scripts/release/Nexus.ps1')
    $doc = Read-Collection
    Head ('The archives, from revision ' + $doc.revision + ' of the collection')
    foreach ($id in @($BuildFiles) + @($ListFiles)) {
        $m = Get-CollectionMod $doc $id
        $got = Get-NexusFileArchive $Domain ([string]$id) $(if ($BuildFiles -contains $id) { $cache } else { $listed })
        if ($got.Size -ne [long]$m.source.fileSize -or $got.Md5Hex -ne $m.source.md5) {
            Stop-Trial ('file ' + $id + ' came as ' + $got.Size + ' bytes, md5 ' + $got.Md5Hex + ', and the collection names ' + $m.source.fileSize + ' bytes, md5 ' + $m.source.md5 + '.')
        }
        Say ('  mod ' + $m.source.modId + ', file ' + $id + ', ' + $got.Size.ToString('N0') + ' bytes: ' + $m.name)
    }
    exit 0
}

# ===================================================== the build, without it
foreach ($n in 'THORNSWOOD_NEXUS_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN') {
    if ([Environment]::GetEnvironmentVariable($n)) { Stop-Trial ($n + ' is set here. Mod authors'' programs run in this part, so it takes no key.') }
}
if (-not $IsWindows) { Stop-Trial 'the build runs on Windows, where Pandora and BodySlide do.' }
if (-not (Test-Path -LiteralPath $cache)) { Stop-Trial ('there is no ' + $cache + '. Run -Fetch first.') }
. (Join-Path $Repo 'scripts/release/SevenZip.ps1')
. (Join-Path $PSScriptRoot 'Generated.ps1')
$pwsh = (Get-Process -Id $PID).Path

# What a program run from here is given: this environment without the runner's
# own variables, which name the files a step writes its outputs and its
# summary through.
function New-Start([string]$Exe, [string[]]$Arguments) {
    $psi = [Diagnostics.ProcessStartInfo]::new($Exe)
    foreach ($a in $Arguments) { $psi.ArgumentList.Add($a) }
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = $utf8; $psi.StandardErrorEncoding = $utf8
    foreach ($k in @($psi.Environment.Keys | Where-Object { $_ -match '^(GITHUB|ACTIONS|RUNNER)_' })) { [void]$psi.Environment.Remove($k) }
    return $psi
}
function Invoke-Plain([string]$Exe, [string[]]$Arguments) {
    $p = [Diagnostics.Process]::Start((New-Start $Exe $Arguments))
    $err = $p.StandardError.ReadToEndAsync()
    $out = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    return [pscustomobject]@{ Code = $p.ExitCode; Lines = @((($out + "`n" + $err.Result) -split "`r?`n") | Where-Object { $_.Trim() }) }
}

# The windows a program has open: whether each shows, its class, its title and
# the text in it, which is what a message box says.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class TrialWindows
{
    delegate bool Each(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each e, IntPtr p);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, StringBuilder s, uint f, uint ms, out IntPtr r);
    static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassNameW(h, s, 256); return s.ToString(); }
    public static string[] Of(int pid)
    {
        var l = new List<string>();
        EnumWindows(delegate(IntPtr h, IntPtr p)
        {
            uint owner; GetWindowThreadProcessId(h, out owner);
            if (owner != (uint)pid) return true;
            var title = new StringBuilder(512); GetWindowTextW(h, title, 512);
            var text = new List<string>();
            EnumChildWindows(h, delegate(IntPtr c, IntPtr q)
            {
                var s = new StringBuilder(1024); IntPtr r;
                // WM_GETTEXT, given up at once by a program that is not answering.
                SendMessageTimeoutW(c, 0x000D, (IntPtr)1024, s, 0x0002, 100, out r);
                if (s.Length > 0 && text.Count < 12) text.Add(s.ToString());
                return true;
            }, IntPtr.Zero);
            l.Add((IsWindowVisible(h) ? "shown" : "hidden") + " window '" + title + "' (" + Class(h) + ")" + (text.Count > 0 ? ": " + string.Join(" | ", text) : ""));
            return true;
        }, IntPtr.Zero);
        return l.ToArray();
    }
}
'@

# One run of Build-Generated.ps1, watched from outside: it looks, and never
# presses, waits longer or runs a tool again. A tool's own log is in the
# build's work folder, which the build deletes, so the log gets a second name.
function Invoke-TrialBuild([string]$Tool, [string]$Exe, [string]$ListPath, [string]$Root) {
    Head $Tool
    $keep = Join-Path $Work ('logs-' + $Tool)
    New-Item -ItemType Directory -Force -Path $keep | Out-Null
    $own = Join-Path $Root 'Profile\OwnGame\build-generated'
    $began = [DateTime]::Now
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $p = [Diagnostics.Process]::Start((New-Start $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $PSScriptRoot 'Build-Generated.ps1'), '-Root', $Root, '-BuildList', $ListPath, '-NoPause')))
    $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
    $windows = [Collections.Generic.HashSet[string]]::new()
    $started = $false; $shown = $false; $most = 0; $tick = 0
    while (-not $p.WaitForExit(250)) {
        foreach ($f in @(Get-ChildItem -Path (Join-Path $own 'pandora-out\*.log') -File -ErrorAction SilentlyContinue)) {
            $to = Join-Path $keep $f.Name
            if (-not (Test-Path -LiteralPath $to)) { New-Item -ItemType HardLink -Path $to -Target $f.FullName -ErrorAction SilentlyContinue | Out-Null }
        }
        if ($tick++ % 4) { continue }
        foreach ($t in @(Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($Exe)) -ErrorAction SilentlyContinue)) {
            $started = $true
            foreach ($w in [TrialWindows]::Of($t.Id)) {
                if ($w.StartsWith('shown')) { $shown = $true }
                if ($windows.Count -lt 60 -and $windows.Add($w)) { Say ('  ' + [int]$clock.Elapsed.TotalSeconds + ' s: ' + $w) }
            }
        }
        $staged = Join-Path $own 'bodyslide\Data'
        if (Test-Path -LiteralPath $staged) { $most = [Math]::Max($most, @(Get-ChildItem -LiteralPath $staged -Recurse -File -ErrorAction SilentlyContinue).Count) }
    }
    $p.WaitForExit()
    Say ''
    foreach ($l in @((($out.Result + "`n" + $err.Result) -split "`r?`n") | Where-Object { $_.Trim() })) { Say ('  ' + $l) }
    Say ''
    if ($p.ExitCode -ne 0) {
        foreach ($f in @(Get-ChildItem -LiteralPath $keep -File) + @(Get-Item -LiteralPath (Join-Path $Root 'Game\Data\CalienteTools\BodySlide\Log_BS.txt') -ErrorAction SilentlyContinue)) {
            Say ('  the end of ' + $f.Name + ':')
            foreach ($l in @(Get-Content -LiteralPath $f.FullName -Tail 60)) { Say ('    ' + $l) }
        }
        # A program that never got as far as a log is in Windows' own. No
        # event is an answer too, so its absence is said below.
        $events = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application', 'System'; StartTime = $began } -ErrorAction SilentlyContinue | Where-Object { $_.ProviderName -in 'Application Error', '.NET Runtime', 'Application Popup', 'SideBySide' } | Select-Object -First 6)
        foreach ($e in $events) { Say ('  Windows recorded, ' + $e.ProviderName + ':'); foreach ($l in @($e.Message -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -First 12)) { Say ('    ' + $l) } }
        if (-not $events.Count) { Say '  Windows recorded no fault of a program.' }
    }
    if ($most) { Say ('  the most files seen in its output folder: ' + $most) }
    $answer = if ($p.ExitCode -eq 0) { 'built' } else { 'did not finish (exit ' + $p.ExitCode + ')' }
    $window = if (-not $started) { 'was not seen running' } elseif ($shown) { 'opened a window' } else { 'showed no window' }
    Say ('RESULT ' + $Tool + ': ' + $answer + ', ' + $window + ', ' + [int]$clock.Elapsed.TotalSeconds + ' s')
    return ($p.ExitCode -eq 0)
}

# The record a build left, as path to sha256, held to the file itself, and
# out of the way so the next build does not take its files for its own.
function Read-TrialRecord([string]$Root, [hashtable]$Built) {
    $path = Get-GeneratedRecordPath $Root
    foreach ($f in (Read-GeneratedRecord $path).Files) {
        if ((Get-Sha256 (Join-Path $Root ('Game\' + $f.Rel))) -ne $f.Sha) { Stop-Trial ($f.Rel + ' is not the file the build recorded.') }
        $Built[$f.Rel] = $f.Sha
    }
    Remove-Item -LiteralPath $path
}
function Say-Bodies([string]$Game) {
    $r = Invoke-Plain $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $PSScriptRoot 'Check-CoveredBodies.ps1'), '-Game', $Game)
    foreach ($l in $r.Lines) { Say ('  ' + $l) }
    Say ('  exit ' + $r.Code + ' (0 covered, 2 nude, 1 not readable)')
}

$bench = Join-Path $Work 'bench'
$good = $true
try {
    $doc = Read-Collection
    $sz = Find-SevenZip
    if (-not $sz) { Stop-Trial ('7-Zip is not on this machine (it looked for ' + (Get-SevenZipLooked) + ').') }
    $outfitWant = @([IO.File]::ReadAllLines($Outfits) | Where-Object { $_.Trim() -and -not $_.StartsWith('#') })
    $knownSha = @{}
    foreach ($l in [IO.File]::ReadAllLines($Known)) { if ($l -match '^file ([0-9a-f]{64}) (.+)$') { $knownSha[$Matches[2]] = $Matches[1] } }

    # ------------------------------------------------- the two mods in question
    foreach ($id in $ListFiles) {
        $m = Get-CollectionMod $doc $id
        Head ('The files of mod ' + $m.source.modId + ', file ' + $id)
        $at = Join-Path $bench ('listed-' + $id)
        $archive = @(Get-ChildItem -LiteralPath (Join-Path $listed ([string]$id)) -File)[0].FullName
        $r = Invoke-Plain $sz @('x', '-sccUTF-8', '-y', ('-o' + $at), $archive)
        if ($r.Code -ne 0) { Stop-Trial ('7-Zip could not unpack file ' + $id + ', exit ' + $r.Code + '.') }
        $names = [Collections.Generic.List[string]]::new()
        foreach ($f in @(Get-ChildItem -LiteralPath $at -Recurse -File)) {
            $rel = $f.FullName.Substring($at.Length + 1).Replace('\', '/')
            $names.Add($rel)
            if ($f.Extension -ne '.bsa') { continue }
            $b = Invoke-Plain 'python' @('-I', '-X', 'utf8', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import bsa; print("\n".join(bsa.names(sys.argv[2])))', (Join-Path $Repo 'scripts/dev'), $f.FullName)
            if ($b.Code -ne 0) { Stop-Trial ($rel + ' could not be read: ' + ($b.Lines | Select-Object -Last 1)) }
            foreach ($n in $b.Lines) { $names.Add($rel + '/' + $n) }
        }
        foreach ($n in $names) { Say ('  has ' + $n) }
        # A path from meshes on, wherever in the archive the folder is.
        $meshes = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
        foreach ($n in $names) { if ($n -match '(?i)(?:^|/)(meshes/.+\.nif)$') { [void]$meshes.Add('Data\' + $Matches[1].Replace('/', '\')) } }
        Say ('RESULT mod ' + $m.source.modId + ': ' + $names.Count + ' files, with a mesh at ' + @($outfitWant | Where-Object { $meshes.Contains($_) }).Count + ' of the ' + $outfitWant.Count + ' outfit paths')
        Remove-Item -LiteralPath $at -Recurse -Force
    }

    # ------------------------------------------------- the folder to build in
    Head 'The folder'
    $root = Join-Path $bench 'root'; $game = Join-Path $root 'Game'; $own = Join-Path $root 'Profile\OwnGame'
    $col = Join-Path $bench 'collection'; $source = Join-Path $bench 'source'
    foreach ($d in $col, $own, $source) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
    [IO.File]::WriteAllText((Join-Path $col 'collection.json'), ((New-TrialCollection $doc $BuildFiles) | ConvertTo-Json -Depth 40), $utf8)
    $r = Invoke-Plain $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $Repo 'scripts/release/Install-NexusRevision.ps1'), '-CollectionArchive', $col, '-Revision', ([string]$doc.revision), '-Game', $game, '-Cache', $cache, '-NoPause')
    foreach ($l in $r.Lines) { Say ('  ' + $l) }
    if ($r.Code -ne 0) { Stop-Trial ('Install-NexusRevision.ps1 could not lay the mods out, exit ' + $r.Code + '.') }
    [IO.File]::WriteAllText((Join-Path $game 'SkyrimSE.exe'), '')
    # What the build asks the launcher's record: which files came from which
    # mod, with their sizes and times.
    $rows = [Collections.Generic.List[string]]::new(); $deployed = [Collections.Generic.List[string]]::new(); $deployed.Add('Thornswood trial')
    foreach ($l in [IO.File]::ReadAllLines((Join-Path $game 'Thornswood Layout\files.txt'))) {
        if ($l.StartsWith('#')) { continue }
        $c = $l.Split("`t")
        $rows.Add('L|V|' + $c[1] + '|' + (Get-Item -LiteralPath (Join-Path $game $c[3]) -Force).LastWriteTimeUtc.Ticks + '|' + $c[3])
        $deployed.Add($c[3] + '|' + $c[2] + '|' + $c[3] + '|0|0')
    }
    [IO.File]::WriteAllLines((Join-Path $own 'files.txt'), $rows, $utf8)
    [IO.File]::WriteAllLines((Join-Path $own 'made.txt'), [string[]]@('source=' + $source), $utf8)
    [IO.File]::WriteAllLines((Join-Path $source 'thornswood-deployment.txt'), $deployed, $utf8)
    Say ('RESULT folder: ' + $rows.Count + ' files from ' + $BuildFiles.Count + ' mods')

    Head 'The bodies the mods bring, before the build'
    Say-Bodies $game

    # ------------------------------------------------- the two tools
    $built = @{}
    foreach ($part in @(@('Pandora', 'Pandora Behaviour Engine+.exe', 'bodyslide'), @('BodySlide', 'BodySlide.exe', 'pandora'))) {
        $list = Join-Path $bench ('build-' + $part[0] + '.json')
        [IO.File]::WriteAllText($list, (New-PartList $part[2]), $utf8)
        if (Invoke-TrialBuild $part[0] $part[1] $list $root) { Read-TrialRecord $root $built } else { $good = $false }
    }

    Head 'Every body in the folder, after the build'
    Say-Bodies $game

    # ------------------------------------------------- counts and checksums
    Head 'What was built'
    foreach ($rel in @($built.Keys | Sort-Object)) { Say ('  ' + $built[$rel] + ' ' + $rel) }
    $a = Compare-Built @($knownSha.Keys) $built
    $o = Compare-Built $outfitWant $built
    foreach ($rel in @(@($a.Missing) + @($o.Missing) | Sort-Object | Select-Object -First 60)) { Say ('  not built: ' + $rel) }
    $same = @($knownSha.Keys | Where-Object { $built[$_] -eq $knownSha[$_] }).Count
    $asked = [Collections.Generic.HashSet[string]]::new([string[]]@(@($knownSha.Keys) + $outfitWant), [StringComparer]::OrdinalIgnoreCase)
    $more = @($built.Keys | Where-Object { -not $asked.Contains($_) } | Sort-Object)
    foreach ($rel in $more) { Say ('  built and on no list: ' + $rel) }
    Say ('RESULT animation and body files: ' + $a.Built + ' of ' + $a.Asked + ' built, ' + $same + ' with the checksum of 26 Oct 2026')
    Say ('RESULT outfit files: ' + $o.Built + ' of ' + $o.Asked + ' built')
    Say ('RESULT on no list: ' + $more.Count)
}
finally {
    # The mods and everything built from them go before the step ends.
    foreach ($d in $bench, $cache, $listed) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
}
if ($good) { exit 0 }
Say ''
Say 'A tool did not finish. That is the trial''s answer: its section above has what it said.'
exit 2
