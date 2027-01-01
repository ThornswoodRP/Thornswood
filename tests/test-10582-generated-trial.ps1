<#
  test-10582-generated-trial.ps1

      pwsh -NoProfile -File .\tests\test-10582-generated-trial.ps1

  The trial build of the animation, body and outfit files on GitHub's Windows
  runner (#10582): scripts\mods\Measure-GeneratedBuild.ps1, run by
  .github\workflows\generated-trial.yml. The files are other authors' work, so
  the trial may say counts, checksums and names, and never send a file.

    1  the workflow: main only, started by hand, a token that only reads, the
       key in the download step alone, and no step but the four it has. A
       copy with an artifact, a cache, a Release, a page for the run or any
       other step or command added is red, so nothing can send a built file
    2  the script: nothing in it uploads; -Build stops where a key is set
    3  its list of mods against the published collection
    4  the download against the stand-in Nexus: held to size and md5
    5  on Windows, the whole of -Build with stand-ins for the two tools: the
       counts, the checksums, what a window said, a tool that does not finish,
       and nothing of a built file in the output or left on the disk

  Writes only under its own temp folder. No mod, tool or game is started.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
$T = Join-Path ([IO.Path]::GetTempPath()) ('tw-10582-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $T | Out-Null
$script:standin = $null
function Done {
    if ($script:standin -and -not $script:standin.HasExited) { $script:standin.Kill(); $script:standin.WaitForExit() }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host ''
    Write-Host "$script:pass passed, $script:fail failed"
    if ($script:fail) { exit 1 }
    exit 0
}
trap { $script:fail++; Write-Host ('FAIL  the harness itself stopped: ' + $_.Exception.Message + ' ' + $_.InvocationInfo.PositionMessage); Done }
$utf8 = [Text.UTF8Encoding]::new($false)
function Put([string]$path, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    [IO.File]::WriteAllText($path, $text, $utf8)
}
$script = Join-Path $Repo 'scripts/mods/Measure-GeneratedBuild.ps1'
$pwsh = (Get-Process -Id $PID).Path

# ============================================================ 1. the workflow
$call = "./scripts/mods/Measure-GeneratedBuild.ps1 -{0} -Work (Join-Path `$env:RUNNER_TEMP 'generated-trial'); exit `$LASTEXITCODE"
$allowed = @(($call -f 'Fetch'), ($call -f 'Build'), "Remove-Item -LiteralPath (Join-Path `$env:RUNNER_TEMP 'generated-trial') -Recurse -Force -ErrorAction SilentlyContinue")
# What in the workflow could carry a file off the runner, or is not one of the
# steps it is known to have. A list of what may be there, not of what may not,
# so a way of sending a file nobody thought of is red too.
function Get-WorkflowFaults([string]$yaml) {
    $y = (($yaml -replace "`r`n", "`n") -split "`n" | Where-Object { $_ -notmatch '^\s*#' }) -join "`n"
    $f = @()
    foreach ($m in [regex]::Matches($y, '(?m)^\s*(?:- )?uses:\s*(\S+)')) { if ($m.Groups[1].Value -notmatch '^actions/checkout@[0-9a-f]{40}$') { $f += 'uses ' + $m.Groups[1].Value } }
    $runs = @([regex]::Matches($y, '(?m)^\s*(?:- )?run:\s*(.*)$') | ForEach-Object { $_.Groups[1].Value.Trim() })
    foreach ($r in $runs) { if ($allowed -cnotcontains $r) { $f += 'runs ' + $r } }
    foreach ($a in $allowed) { if (@($runs | Where-Object { $_ -ceq $a }).Count -ne 1) { $f += 'does not run once: ' + $a } }
    if ($y -notmatch '(?m)^permissions:\n  contents: read\n(?! )' -or [regex]::Matches($y, '(?m)^\s*permissions:').Count -ne 1) { $f += 'the token may do more than read' }
    if ($y -match 'github\.token|GH_TOKEN|GITHUB_TOKEN') { $f += 'a step is given the token' }
    if ($y -match '(?m)^\s*(outputs|services|container|continue-on-error):') { $f += 'has ' + $Matches[1] }
    $on = [regex]::Match($y, '(?ms)^on:\n(.*?)^\S').Groups[1].Value.Trim()
    if ($on -cne 'workflow_dispatch:') { $f += 'starts by more than hand' }
    if ($y -notmatch "(?m)^    if: github\.ref == 'refs/heads/main'$") { $f += 'runs off main' }
    if ($y -notmatch '(?m)^    runs-on: windows-latest$') { $f += 'does not run on GitHub''s Windows runner' }
    $fetch = [regex]::Match($y, '(?ms)^      - name: Download the mods the build reads\n(.*?)(?=^      - name:)').Groups[1].Value
    if ([regex]::Matches($y, 'secrets\.').Count -ne 1 -or -not $fetch.Contains('THORNSWOOD_NEXUS_API_KEY: ${{ secrets.NEXUS_API_KEY }}')) { $f += 'the key is not in the download step alone' }
    return $f
}
$wfPath = Join-Path $Repo '.github/workflows/generated-trial.yml'
Yes 'the workflow is there' (Test-Path -LiteralPath $wfPath)
if (Test-Path -LiteralPath $wfPath) {
    $wf = [IO.File]::ReadAllText($wfPath) -replace "`r`n", "`n"
    $faults = @(Get-WorkflowFaults $wf)
    Yes ('nothing in the workflow can send a file off the runner, and the key is in the download alone' + $(if ($faults.Count) { ': ' + ($faults -join '; ') })) ($faults.Count -eq 0)
    $sha = 'cf430e030ddbb5b0abf93d22962f4752f3646cd9'
    foreach ($c in @(
            @('an artifact of the built files', ($wf + "`n      - name: Keep them`n        uses: actions/upload-artifact@$sha`n        with:`n          path: generated-trial`n")),
            @('a cache of them', ($wf + "`n      - name: Keep them`n        uses: actions/cache@$sha`n")),
            @('a Release of them', ($wf + "`n      - name: Keep them`n        run: gh release upload trial generated-trial/x.nif`n")),
            @('a step of several lines', ($wf + "`n      - name: Keep them`n        run: |`n          curl -T x.nif https://example.invalid`n")),
            @('one more command on the build''s own line', $wf.Replace("-Build -Work (Join-Path `$env:RUNNER_TEMP 'generated-trial');", "-Build -Work (Join-Path `$env:RUNNER_TEMP 'generated-trial'); Send-It;")),
            @('a token that writes', $wf.Replace('  contents: read', '  contents: write')),
            @('a second permission', $wf.Replace('  contents: read', "  contents: read`n  packages: write")),
            @('the key in the build step', $wf.Replace("      - name: Build, count and check`n", "      - name: Build, count and check`n        env:`n          K: `${{ secrets.NEXUS_API_KEY }}`n")),
            @('a run on every push', $wf.Replace('  workflow_dispatch:', "  workflow_dispatch:`n  push:")))) {
        Yes ('  with ' + $c[0] + ' added it is red') ($c[1] -cne $wf -and @(Get-WorkflowFaults $c[1]).Count -gt 0)
    }
}

# ============================================================ 2. the script
Yes 'the trial''s script is there' (Test-Path -LiteralPath $script)
if (-not (Test-Path -LiteralPath $script)) { Done }
$errs = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($script, [ref]$null, [ref]$errs)
Yes 'and parses' ($errs.Count -eq 0)
$said = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { [string]$_.GetCommandName() })
$sends = @($said | Where-Object { $_ -match '(?i)^(gh|git|curl|iwr|irm|scp|ssh|Invoke-(WebRequest|RestMethod|NexusApi|NexusGraph)|Send-.*|Start-Bits.*|Publish-.*|Set-Clipboard)$' })
Yes ('it runs nothing that sends' + $(if ($sends.Count) { ': ' + ($sends -join ', ') })) ($sends.Count -eq 0)
$text = [IO.File]::ReadAllText($script)
Yes '  opens no connection of its own, and prints no file''s bytes' ($text -notmatch 'HttpClient|WebClient|Sockets|ToBase64String|ReadAllBytes|GITHUB_STEP_SUMMARY|GITHUB_OUTPUT|::set-output')

function Run([string[]]$arguments, [hashtable]$envs) {
    $psi = [Diagnostics.ProcessStartInfo]::new($pwsh)
    foreach ($x in @('-NoProfile', '-NonInteractive', '-File', $script) + $arguments) { $psi.ArgumentList.Add($x) }
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = $utf8; $psi.StandardErrorEncoding = $utf8
    foreach ($k in 'THORNSWOOD_NEXUS_API_KEY', 'THORNSWOOD_NEXUS_STANDIN', 'THORNSWOOD_NEXUS_STANDIN_KEY', 'GH_TOKEN', 'GITHUB_TOKEN') { [void]$psi.Environment.Remove($k) }
    foreach ($k in $envs.Keys) { $psi.Environment[$k] = $envs[$k] }
    $p = [Diagnostics.Process]::Start($psi)
    $e = $p.StandardError.ReadToEndAsync()
    $o = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    return [pscustomobject]@{ Code = $p.ExitCode; Out = $o + $e.Result }
}
foreach ($k in 'THORNSWOOD_NEXUS_API_KEY', 'GITHUB_TOKEN') {
    $r = Run @('-Build', '-Work', (Join-Path $T 'none')) @{ $k = 'marker-of-a-key' }
    Yes "-Build stops where $k is set, before anything else, and does not print it" ($r.Code -eq 1 -and $r.Out -match "STOP\. $k is set here" -and $r.Out -notmatch 'marker-of-a-key')
}
$r = Run @('-Fetch', '-Build', '-Work', (Join-Path $T 'none')) @{}
Yes 'and one run is never both' ($r.Code -eq 1 -and $r.Out -match 'one of the two')

# ============================================================ 3. the list of mods
foreach ($n in 'Say', 'Stop-Trial', 'Read-Collection', 'Get-CollectionMod', 'New-TrialCollection') {
    $fn = $ast.Find({ param($a) $a -is [Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $n }, $true)
    . ([scriptblock]::Create($fn.Extent.Text))
}
function DefaultOf([string]$name) { return @($ast.ParamBlock.Parameters | Where-Object { $_.Name.VariablePath.UserPath -eq $name })[0].DefaultValue.SafeGetValue() }
$Collection = Join-Path $Repo 'records/collection-published.json'
$real = Read-Collection
$ids = @(DefaultOf 'BuildFiles')
$named = @($real.published.mods | Where-Object { $ids -contains $_.source.fileId })
Yes ('the published collection has each of the ' + $ids.Count + ' mods the build reads') ($ids.Count -eq 10 -and $named.Count -eq 10)
Yes 'and the two mods whose files are listed, 5063 and 44666' ((@($real.published.mods | Where-Object { @(DefaultOf 'ListFiles') -contains $_.source.fileId } | ForEach-Object { $_.source.modId } | Sort-Object) -join ',') -eq '5063,44666')
$small = (New-TrialCollection $real $ids) | ConvertTo-Json -Depth 40 | ConvertFrom-Json -Depth 40
$body = @($small.mods | Where-Object { $_.source.fileId -eq 600100 })[0]
$was = @($real.published.mods | Where-Object { $_.source.fileId -eq 600100 })[0]
Yes 'the collection it lays out holds those ten alone, with their installer''s answers, no plugin and no plugin patch' (
    $small.mods.Count -eq 10 -and @($small.plugins).Count -eq 0 -and @($small.mods | Where-Object { $_.PSObject.Properties['patches'] }).Count -eq 0 -and
    ($body.choices | ConvertTo-Json -Depth 40) -ceq ($was.choices | ConvertTo-Json -Depth 40))

# ============================================================ the stand-in mods
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$modsDir = Join-Path $T 'mods'
$entries = @()
function Add-Mod([long]$id, [string]$name) {
    $zip = Join-Path $T ("$name.zip")
    [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $modsDir $name), $zip)
    $script:entries += [ordered]@{
        name = $name; version = '1'; optional = $false; domainName = 'skyrimspecialedition'
        source = [ordered]@{ type = 'nexus'; modId = $id; fileId = $id; md5 = (Get-FileHash -LiteralPath $zip -Algorithm MD5).Hash.ToLowerInvariant(); fileSize = (Get-Item -LiteralPath $zip).Length; logicalFilename = $name; updatePolicy = 'exact' }
        author = 'nobody'; details = [ordered]@{ category = ''; type = '' }; phase = 0
    }
    return $zip
}
function Write-Record {
    $p = Join-Path $T 'published.json'
    Put $p ([ordered]@{ revision = 7; published = [ordered]@{ info = [ordered]@{ author = 'nobody'; name = 'Trial'; domainName = 'skyrimspecialedition'; gameVersions = @() }; mods = $script:entries; modRules = @(); plugins = @() } } | ConvertTo-Json -Depth 20)
    return $p
}
# A version 105 archive that names one file, for the listing.
function New-Bsa([string]$path, [string]$folder, [string]$file) {
    $fo = [Text.Encoding]::ASCII.GetBytes($folder + "`0"); $fi = [Text.Encoding]::ASCII.GetBytes($file + "`0")
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    $w = [IO.BinaryWriter]::new([IO.File]::Create($path))
    try {
        $w.Write([Text.Encoding]::ASCII.GetBytes("BSA`0"))
        foreach ($n in 105, 36, 3, 1, 1, $fo.Length, $fi.Length, 0) { $w.Write([uint32]$n) }
        $w.Write([uint64]1); $w.Write([uint32]1); $w.Write([uint32]0); $w.Write([uint32](60 + $fi.Length)); $w.Write([uint32]0)
        $w.Write([byte]$fo.Length); $w.Write($fo)
        $w.Write([uint64]2); $w.Write([uint32]4); $w.Write([uint32](60 + 1 + $fo.Length + 16 + $fi.Length))
        $w.Write($fi); $w.Write([uint32]0)
    } finally { $w.Dispose() }
}
Put (Join-Path $modsDir 'Clothes/meshes/clothes/loose/loose_0.nif') 'LOOSE'
New-Bsa (Join-Path $modsDir 'Clothes/Clothes.bsa') 'meshes\clothes\packed' 'packed_0.nif'
$clothes = Add-Mod 14 'Clothes'

# ============================================================ 4. the download
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Host 'SKIP  the download: the stand-in Nexus needs node' }
else {
    $key = 'standin-' + [Guid]::NewGuid().ToString('N')
    $psi = [Diagnostics.ProcessStartInfo]::new($node.Source)
    $psi.ArgumentList.Add((Join-Path $PSScriptRoot 'fixtures/nexus-standin.js'))
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.Environment['NEXUS_STANDIN_KEY'] = $key
    $script:standin = [Diagnostics.Process]::Start($psi)
    $m = [regex]::Match([string]$script:standin.StandardOutput.ReadLine(), '127\.0\.0\.1:(\d+)$')
    Yes 'the stand-in Nexus listens' $m.Success
    $null = $script:standin.StandardOutput.ReadToEndAsync(); $null = $script:standin.StandardError.ReadToEndAsync()
    $base = 'http://127.0.0.1:' + $m.Groups[1].Value
    function Tell-Nexus($what) { [void](Invoke-RestMethod -Method Post -Uri ($base + '/_control') -ContentType 'application/json' -Body ($what | ConvertTo-Json -Compress -Depth 5)) }
    Tell-Nexus @{ serve = @{ '14' = @{ path = $clothes; name = 'Clothes.zip' } } }
    $si = @{ THORNSWOOD_NEXUS_STANDIN = $base; THORNSWOOD_NEXUS_STANDIN_KEY = $key }
    # pwsh -File gives a script one word for a list, so the lists go through a
    # command here, as the workflow's defaults never have to.
    $go = Join-Path $T 'fetch.ps1'
    Put $go ("& '" + $script.Replace("'", "''") + "' -Fetch -Work `$args[0] -Collection `$args[1] -BuildFiles @() -ListFiles @(14); exit `$LASTEXITCODE")
    $keep = $script; $script = $go
    $w = Join-Path $T 'fetch'
    $r = Run @($w, (Write-Record)) $si
    Yes 'the download keeps an archive that is the collection''s own' ($r.Code -eq 0 -and (Get-FileHash -LiteralPath (Join-Path $w 'listed/14/Clothes.zip')).Hash -eq (Get-FileHash -LiteralPath $clothes).Hash)
    Yes '  and never prints the key' ($r.Out -notmatch [regex]::Escape($key))
    $r = Run @($w, (Write-Record)) $si
    Yes '  and a folder that already holds something is refused' ($r.Code -eq 1 -and $r.Out -match 'is not empty')
    Tell-Nexus @{ corrupt = @('14') }
    $r = Run @((Join-Path $T 'fetch2'), (Write-Record)) $si
    Yes 'an archive with other bytes stops it' ($r.Code -eq 1 -and $r.Out -match 'STOP\. file 14 came as')
    $script = $keep
}

# ============================================================ 5. the build, with stand-ins
if (-not $OnWindows) { Write-Host 'SKIP  the build with stand-in tools: Pandora, BodySlide and the .NET Framework csc that builds their stand-ins are Windows only'; Done }
$csc = Get-WindowsPath 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$tool = @'
using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
static class Tool
{
    static void Put(string path, string text) { Directory.CreateDirectory(Path.GetDirectoryName(path)); File.WriteAllText(path, text); }
    static string Arg(string[] a, string n) { int i = Array.IndexOf(a, n); return i < 0 ? "" : a[i + 1]; }
    [STAThread]
    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        foreach (System.Collections.DictionaryEntry e in Environment.GetEnvironmentVariables())
            if (Regex.IsMatch((string)e.Key, "^(GITHUB|ACTIONS|RUNNER)_|NEXUS")) File.AppendAllText(Environment.GetEnvironmentVariable("TRIAL_SEEN"), e.Key + "\r\n");
        string mode = Environment.GetEnvironmentVariable("TRIAL_MODE") ?? "";
        if (args[0] == "--tesv")
        {
            string outp = Regex.Match(File.ReadAllText(Path.Combine(dir, "Settings.json")), "\"outputPath\": \"([^\"]+)\"").Groups[1].Value.Replace("\\\\", "\\");
            bool bad = mode == "pandora-error";
            Put(Path.Combine(outp, "Engine.log"), "INFO : Pandora Mod 1 : Precision - v.1\r\n" + (bad ? "ERROR : no graph ::warning::here\r\n" : ""));
            if (bad) Thread.Sleep(1500);
            Put(Path.Combine(outp, "meshes\\actors\\character\\behaviors\\0_master.hkx"), "BUILT-BYTES graph");
            return 0;
        }
        if (mode == "bodyslide-asks")
        {
            // A question nobody answers, and then the program gives up.
            new Thread(delegate() { Thread.Sleep(5000); Environment.Exit(5); }) { IsBackground = true }.Start();
            MessageBox.Show("Which game is this for?", "Target Game");
            return 5;
        }
        string to = Arg(args, "--targetdir");
        if (Arg(args, "--groupbuild") == "Thornswood outfits")
            foreach (string n in new[] { "_0", "_1" }) Put(Path.Combine(to, "meshes\\clothes\\robe\\robef" + n + ".nif"), "BUILT-BYTES robe" + n);
        else
            foreach (string n in new[] { "_0", "_1" })
            {
                string b = Path.Combine(to, "meshes\\actors\\character\\character assets\\femalebody" + n + ".nif");
                Directory.CreateDirectory(Path.GetDirectoryName(b));
                File.Copy(Path.Combine(dir, "covered.bin"), b, true);
            }
        return 0;
    }
}
'@
$src = Join-Path $T 'tool.cs'; $exe = Join-Path $T 'tool.exe'
Put $src $tool
$o = & $csc /noconfig /nologo /target:exe /warn:0 "/out:$exe" /reference:System.dll /reference:System.Windows.Forms.dll $src 2>&1
Yes ('the stand-in tool compiles' + $(if (-not (Test-Path -LiteralPath $exe)) { ': ' + ($o -join ' ') })) (Test-Path -LiteralPath $exe)
if (-not (Test-Path -LiteralPath $exe)) { Done }

# A mesh with these shapes, as CoveredBodies.cs reads one.
function New-Nif([string]$path, [string[]]$shapes) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    $w = [IO.BinaryWriter]::new([IO.File]::Create($path))
    try {
        $w.Write([Text.Encoding]::ASCII.GetBytes('Gamebryo File Format, Version 20.2.0' + ".7`n"))
        $w.Write([uint32]0x14020007); $w.Write([byte]1); $w.Write([uint32]12); $w.Write([uint32]$shapes.Count); $w.Write([uint32]100)
        for ($k = 0; $k -lt 3; $k++) { $w.Write([byte]0) }
        $w.Write([uint16]1); $w.Write([uint32]10); $w.Write([Text.Encoding]::ASCII.GetBytes('BSTriShape'))
        foreach ($s in $shapes) { $w.Write([uint16]0) }
        foreach ($s in $shapes) { $w.Write([uint32]4) }
        $w.Write([uint32]$shapes.Count); $w.Write([uint32]32)
        foreach ($s in $shapes) { $w.Write([uint32]$s.Length); $w.Write([Text.Encoding]::ASCII.GetBytes($s)) }
        $w.Write([uint32]0)
        for ($k = 0; $k -lt $shapes.Count; $k++) { $w.Write([int32]$k) }
    } finally { $w.Dispose() }
}
$assets = 'meshes/actors/character/character assets/'
$slide = Join-Path $modsDir 'Slide/CalienteTools/BodySlide'
New-Item -ItemType Directory -Force -Path (Join-Path $slide 'SliderSets') | Out-Null
Copy-Item -LiteralPath $exe -Destination (Join-Path $slide 'BodySlide.exe')
New-Nif (Join-Path $slide 'covered.bin') @('3BA', 'Bra', 'Panty')
$set = '<SliderSetInfo version="1"><SliderSet name="{0}"><OutputPath>{1}</OutputPath><OutputFile GenWeights="true">{2}</OutputFile><Shape target="A">A</Shape></SliderSet></SliderSetInfo>'
Put (Join-Path $slide 'SliderSets/Body.osp') ($set -f 'Body', 'meshes\actors\character\character assets', 'femalebody')
Put (Join-Path $slide 'SliderSets/Robes.osp') ($set -f 'Robe', 'meshes\clothes\robe', 'robef')
# The body the mods bring is a bare one, so the check has something to say before.
foreach ($n in '_0', '_1') { New-Nif (Join-Path $modsDir ('Slide/' + $assets + 'femalebody' + $n + '.nif')) @('3BA') }
$pan = Join-Path $modsDir 'Pandora'
New-Item -ItemType Directory -Force -Path (Join-Path $pan 'Pandora_Engine') | Out-Null
Copy-Item -LiteralPath $exe -Destination (Join-Path $pan 'Pandora Behaviour Engine+.exe')
Put (Join-Path $pan 'Pandora_Engine/template.txt') 'TEMPLATE'
Put (Join-Path $modsDir 'Precision/Nemesis_Engine/mod/colis/info.ini') "name=Precision`r`n"
$zips = @{ 11 = (Add-Mod 11 'Slide'); 12 = (Add-Mod 12 'Pandora'); 13 = (Add-Mod 13 'Precision') }
$record = Write-Record
$list = Join-Path $T 'list.json'
Put $list '{ "version": 1, "pandora": { "patches": ["colis"] }, "bodyslide": { "sets": ["Body"], "outfits": [], "outfitProjects": ["Robes.osp"], "sliders": {} } }'
$outfits = Join-Path $T 'outfits.txt'
Put $outfits "# asked for`r`nData\meshes\clothes\robe\robef_0.nif`r`nData\meshes\clothes\robe\robef_1.nif`r`nData\meshes\clothes\packed\packed_0.nif`r`n"
function Sha([string]$text) { return ([BitConverter]::ToString([Security.Cryptography.SHA256]::HashData($utf8.GetBytes($text)))).Replace('-', '').ToLowerInvariant() }
$known = Join-Path $T 'known.txt'
$A = 'Data\meshes\actors\character\'
Put $known ("# known`r`nfile " + (Sha 'BUILT-BYTES graph') + ' ' + $A + "behaviors\0_master.hkx`r`nfile " + ('0' * 64) + ' ' + $A + "character assets\femalebody_0.nif`r`nfile " + ('0' * 64) + ' ' + $A + "behaviors\never.hkx`r`n")
$go = Join-Path $T 'build.ps1'
Put $go ("& '" + $script.Replace("'", "''") + "' -Build -Work `$args[0] -Collection '$record' -BuildList '$list' -Outfits '$outfits' -Known '$known' -BuildFiles 11, 12, 13 -ListFiles 14; exit `$LASTEXITCODE")
$script = $go
$summary = Join-Path $T 'summary.md'
function Trial([string]$mode) {
    $w = Join-Path $T ('work-' + $mode)
    foreach ($id in $zips.Keys) { New-Item -ItemType Directory -Force -Path (Join-Path $w "cache/$id") | Out-Null; Copy-Item -LiteralPath $zips[$id] -Destination (Join-Path $w "cache/$id") }
    New-Item -ItemType Directory -Force -Path (Join-Path $w 'listed/14') | Out-Null; Copy-Item -LiteralPath $clothes -Destination (Join-Path $w 'listed/14')
    $r = Run @($w) @{ TRIAL_MODE = $mode; TRIAL_SEEN = (Join-Path $T 'seen.txt'); GITHUB_STEP_SUMMARY = $summary; GITHUB_ENV = $summary; RUNNER_TEMP = $T }
    $left = @(Get-ChildItem -LiteralPath $w -Recurse -File -Force | Where-Object { $_.Name -notmatch '\.(log)$' } | ForEach-Object { $_.FullName })
    $bytes = @(Get-ChildItem -LiteralPath $w -Recurse -File -Force | Where-Object { [IO.File]::ReadAllText($_.FullName).Contains('BUILT-BYTES') })
    return [pscustomobject]@{ Code = $r.Code; Out = $r.Out; Left = $left.Count + $bytes.Count }
}
function Has($r, [string]$line) { return $r.Out.Contains($line) }

$r = Trial 'works'
if ($r.Code -ne 0) { Write-Host $r.Out }
Yes "with tools that work it ends 0 (got $($r.Code))" ($r.Code -eq 0)
Yes '  it counts what was built of what was asked for' ((Has $r 'RESULT animation and body files: 2 of 3 built, 1 with the checksum of 26 Oct 2026') -and (Has $r 'RESULT outfit files: 2 of 3 built'))
Yes '  names what was not' ((Has $r ('not built: ' + $A + 'behaviors\never.hkx')) -and (Has $r 'not built: Data\meshes\clothes\packed\packed_0.nif'))
Yes '  and a file on no list' (Has $r ('built and on no list: ' + $A + 'character assets\femalebody_1.nif'))
Yes '  gives each its sha256' ((Has $r ((Sha 'BUILT-BYTES graph') + ' ' + $A + 'behaviors\0_master.hkx')) -and (Has $r ((Sha 'BUILT-BYTES robe_1') + ' Data\meshes\clothes\robe\robef_1.nif')))
$before = $r.Out.IndexOf('The bodies the mods bring'); $after = $r.Out.IndexOf('Every body in the folder, after the build')
Yes '  and what the covered-body check says, before and after' ($before -gt 0 -and $after -gt $before -and $r.Out.Substring($before, $after - $before) -match 'exit 2 \(' -and $r.Out.Substring($after) -match 'Every body is covered\.' -and $r.Out.Substring($after) -match 'exit 0 \(')
Yes 'it lists the files of the mod in question, those inside its archive too, and the outfit paths it has a mesh for' ((Has $r 'has meshes/clothes/loose/loose_0.nif') -and (Has $r 'has Clothes.bsa/meshes/clothes/packed/packed_0.nif') -and (Has $r 'RESULT mod 14: 3 files, with a mesh at 1 of the 3 outfit paths'))
Yes 'NO BUILT FILE LEAVES: none of its bytes are in the output' (-not (Has $r 'BUILT-BYTES'))
Yes '  none is left on the disk, and no archive either' ($r.Left -eq 0)
Yes '  the run''s summary and variables were not written' (-not (Test-Path -LiteralPath $summary))
Yes '  and the tools were not told where those are' (-not (Test-Path -LiteralPath (Join-Path $T 'seen.txt')))

$r = Trial 'pandora-error'
Yes "a Pandora that fails ends it 2 (got $($r.Code)), as an answer" ($r.Code -eq 2 -and $r.Out -match 'RESULT Pandora: did not finish \(exit 1\)')
Yes '  with the end of its own log, which the build deletes' ($r.Out -match '(?s)the end of Engine\.log:.*ERROR : no graph')
Yes '  in words the runner does not take as a command' (-not (Has $r '::warning::'))
Yes '  and BodySlide is tried all the same' ($r.Out -match 'RESULT BodySlide: built' -and (Has $r 'RESULT outfit files: 2 of 3 built') -and (Has $r 'RESULT animation and body files: 1 of 3 built'))
Yes '  with nothing left' ($r.Left -eq 0 -and -not (Has $r 'BUILT-BYTES'))

$r = Trial 'bodyslide-asks'
Yes "a BodySlide that stops on a question ends it 2 (got $($r.Code))" ($r.Code -eq 2 -and $r.Out -match 'RESULT BodySlide: did not finish \(exit 1\), opened a window')
Yes '  and what its window said is in the report' ($r.Out -match "shown window 'Target Game'.*Which game is this for\?")
Yes '  it was started once: no second try' ([regex]::Matches($r.Out, 'BodySlide\.exe --groupbuild').Count -eq 1)
Done
