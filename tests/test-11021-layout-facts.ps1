#Requires -Version 7
<#
  test-11021-layout-facts.ps1

      pwsh -NoProfile -File .\tests\test-11021-layout-facts.ps1

  #11021: a publish downloads only the archives of the mods that changed, and
  lays the revision out as a full download does.

  WHY. The lay-out's download cache starts empty on GitHub's runner, so each
  publish of the collection downloaded every archive. LayoutFacts.ps1 keeps
  what the lay-out measured. A fact used when it should not be would publish
  a record of files nobody has, so what stops one being used is held here.

  It checks:
    F  the facts file: it reads back as it was written, and one cut, edited,
       with a mod twice or with a bad line is refused
    M  what makes a mod be laid out in full: another archive, another size,
       another entry, other rules, a patch, no row
    H  the collection record made from headers.json is the one made from the
       plugins, and a header row for other bytes is refused
    P  Publish-CollectionRecord.ps1 gives the lay-out the kept facts, reads
       them before it drafts, and keeps the new ones
    R  with 7-Zip, Install-NexusRevision.ps1 against the stand-in Nexus, every
       run with a download cache of its own that starts empty:
         a revision that changes one mod downloads that mod's archive alone,
         and every file it writes is the full download's, byte for byte
         (layout.json but for the time it was made);
         changed installer choices with the same archive are laid out in full;
         a patched mod is downloaded every time;
         layout.json's mod rules are the full download's, and a rule turned
         round changes which copy is kept with nothing downloaded;
         other rules lay every mod out in full;
         a facts file that is not whole, and a file Nexus no longer hands
         out, each stop the run;
         and the facts hold no text of a mod's file, no address and no key

  Needs node. Part R needs 7-Zip and says SKIP without it. Everything it
  writes is under its own temp folder, which it removes.
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $Repo 'scripts/release/CollectionRecord.ps1')
. (Join-Path $Repo 'scripts/release/LayoutFacts.ps1')
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}
function Threw([scriptblock]$b) { try { [void](& $b); return '' } catch { return $_.Exception.Message } }
$utf8 = New-Object Text.UTF8Encoding($false)
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-11021-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Force -Path $T | Out-Null
function P([string]$rel) { return (Join-Path $T $rel) }
function Put([string]$path, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    [IO.File]::WriteAllText($path, $text, $utf8)
}
function Sha([string]$p) { return (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }
function Md5([string]$p) { return (Get-FileHash -LiteralPath $p -Algorithm MD5).Hash.ToLowerInvariant() }
# A plugin file: its TES4 header with these flags and masters, then a tail.
function PluginBytes([uint32]$flags, [string[]]$masters, [string]$tail) {
    $f = New-Object IO.MemoryStream
    foreach ($m in $masters) {
        $b = [Text.Encoding]::ASCII.GetBytes($m + [char]0)
        $f.Write([Text.Encoding]::ASCII.GetBytes('MAST'), 0, 4); $f.Write([BitConverter]::GetBytes([uint16]$b.Length), 0, 2); $f.Write($b, 0, $b.Length)
    }
    $body = $f.ToArray()
    $h = New-Object byte[] 24
    [Text.Encoding]::ASCII.GetBytes('TES4').CopyTo($h, 0); [BitConverter]::GetBytes([uint32]$body.Length).CopyTo($h, 4); [BitConverter]::GetBytes($flags).CopyTo($h, 8)
    return , [byte[]]($h + $body + [Text.Encoding]::ASCII.GetBytes($tail))
}
$standin = $null

try {
    # ---------------------------------------------------------------- F ----
    $rules = 'a' * 64
    $entry = [pscustomobject]@{ FileId = 7; Md5 = ('1' * 32); Size = 50; Patches = @() }
    $plan = [pscustomobject]@{ Installer = 'basic'; Warnings = @('one "quoted" warning') }
    $filesOf = @([pscustomobject]@{ Sha256 = ('b' * 64); Size = 3; Xx = [uint64]::MaxValue; Source = 'Data\B.esp'; Rel = 'B.esp' }, [pscustomobject]@{ Sha256 = ('c' * 64); Size = 4; Xx = [uint64]1; Source = "it's & <a>.txt"; Rel = 'a.txt' })
    $row = New-LayoutFact $entry ('e' * 64) 'Seven 1.zip' ([uint64]9) $plan $filesOf @{ 'B.esp' = [pscustomobject]@{ Master = $false; Light = $true; Masters = @('Skyrim.esm') } } @{}
    $text = ConvertTo-LayoutFactsText $rules @($row)
    $ff = P 'facts.json'
    Put $ff $text
    $back = Read-LayoutFacts $ff
    $b7 = $back.Mods['7']
    Yes 'F1 a facts file reads back what was written, the largest xxHash64 too' ($back.Rules -ceq $rules -and $b7.Files.Count -eq 2 -and $b7.Files[0].Rel -ceq 'B.esp' -and $b7.Files[0].Xx -eq [uint64]::MaxValue -and $b7.Files[1].Source -ceq "it's & <a>.txt" -and $b7.Row.warnings[0] -ceq 'one "quoted" warning')
    Yes 'F2 and a row read back is written again as the same bytes' ((ConvertTo-LayoutFactsText $back.Rules @($b7.Row)) -ceq $text)
    Put (P 'crlf.json') $text.Replace("`n", "`r`n")
    Yes 'F3 a checkout with CRLF line ends reads the same' ((Threw { Read-LayoutFacts (P 'crlf.json') }) -eq '')
    Put (P 'edited.json') $text.Replace(('b' * 64), ('d' * 64))
    Yes 'F4 an edited hash is refused' ((Threw { Read-LayoutFacts (P 'edited.json') }) -match 'is not whole')
    Put (P 'cut.json') $text.Substring(0, $text.Length - 20)
    Yes 'F5 a file cut short is refused' ((Threw { Read-LayoutFacts (P 'cut.json') }) -match 'is not whole')
    Put (P 'twice.json') (ConvertTo-LayoutFactsText $rules @($row, $row))
    Yes 'F6 a mod twice is refused' ((Threw { Read-LayoutFacts (P 'twice.json') }) -match 'has file 7 twice')
    $bad = [ordered]@{}; foreach ($k in $row.Keys) { $bad[$k] = $row[$k] }; $bad.files = @("nothash`t1`t0000000000000001`tx`tx")
    Put (P 'line.json') (ConvertTo-LayoutFactsText $rules @($bad))
    Yes 'F7 a line that is not a file''s facts is refused' ((Threw { Read-LayoutFacts (P 'line.json') }) -match 'has a line for file 7')
    Put (P 'other.json') '{ "schema": 1 }'
    Yes 'F8 a file LayoutFacts.ps1 did not write is refused' ((Threw { Read-LayoutFacts (P 'other.json') }) -match 'is not a facts file')

    # ---------------------------------------------------------------- M ----
    function With([hashtable]$h) { $e = $entry.PSObject.Copy(); foreach ($k in $h.Keys) { $e.$k = $h[$k] }; return $e }
    $es = 'e' * 64
    Yes 'M1 the same file, archive, entry and rules: the kept row is used' ((Get-LayoutFactMiss $back $rules $entry $es) -eq '')
    Yes 'M2 another md5 under the same file id: in full' ((Get-LayoutFactMiss $back $rules (With @{ Md5 = ('2' * 32) }) $es) -eq 'its archive is another one')
    Yes 'M3 another size: in full' ((Get-LayoutFactMiss $back $rules (With @{ Size = 51 }) $es) -eq 'its archive is another one')
    Yes 'M4 another entry: in full' ((Get-LayoutFactMiss $back $rules $entry ('f' * 64)) -eq 'its entry in the collection changed')
    Yes 'M5 other rules: in full' ((Get-LayoutFactMiss $back ('0' * 64) $entry $es) -eq 'the lay-out rules changed')
    Yes 'M6 a patched mod: in full' ((Get-LayoutFactMiss $back $rules (With @{ Patches = @('x') }) $es) -eq 'the collection patches it')
    Yes 'M7 a file with no row, and no facts at all: in full' ((Get-LayoutFactMiss $back $rules (With @{ FileId = 8 }) $es) -eq 'no facts are kept for its file' -and (Get-LayoutFactMiss $null $rules $entry $es) -eq 'no facts were given')
    $lay = P 'rules'
    foreach ($rel in $script:LayoutRuleFiles) { $to = Join-Path $lay $rel; New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null; [IO.File]::Copy((Join-Path $Repo $rel), $to) }
    $r0 = Get-LayoutRules $lay
    $same = @($script:LayoutRuleFiles | Where-Object {
            $p = Join-Path $lay $_; $was = [IO.File]::ReadAllText($p)
            [IO.File]::WriteAllText($p, $was + "`n// changed")
            $moved = (Get-LayoutRules $lay) -cne $r0
            [IO.File]::WriteAllText($p, $was)
            -not $moved
        })
    Yes ('M8 a change to any of the ' + $script:LayoutRuleFiles.Count + ' rule files is other rules') ($same.Count -eq 0 -and (Get-LayoutRules $lay) -ceq $r0) ($same -join ', ')
    # Every script the lay-out loads is a rule file, or is named here as one
    # that does not decide what a mod's files are.
    $inst = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/Install-NexusRevision.ps1'))
    $loads = @([regex]::Matches($inst, "[\w-]+\.(?:ps1|cs)(?=')") | ForEach-Object { $_.Value } | Sort-Object -Unique)
    $known = @($script:LayoutRuleFiles | ForEach-Object { Split-Path -Leaf $_ }) + @('Nexus.ps1', 'HashStamps.ps1', 'Get-ScratchDir.ps1', 'WabbajackModlist.cs')
    $new = @($loads | Where-Object { $known -notcontains $_ })
    Yes 'M9 every script the lay-out loads is a rule file, or one that decides nothing about a mod''s files' ($loads.Count -ge 6 -and $new.Count -eq 0) ($new -join ', ')

    # ---------------------------------------------------------------- H ----
    $rec = P 'rec'
    New-Item -ItemType Directory -Force -Path (Join-Path $rec 'plugins') | Out-Null
    $pl = [ordered]@{ 'A.esm' = (PluginBytes 1 @('Skyrim.esm') 'a'); 'L.esp' = (PluginBytes 0x200 @('Skyrim.esm', 'A.esm') 'l'); 'None.esl' = [Text.Encoding]::ASCII.GetBytes('no header') }
    $placed = @(foreach ($n in $pl.Keys) { $f = Join-Path $rec ('plugins/' + $n); [IO.File]::WriteAllBytes($f, $pl[$n]); [pscustomobject]@{ Rel = 'Data\' + $n; Entry = 0; Sha256 = (Sha $f) } })
    $heads = @{}; foreach ($n in $pl.Keys) { $heads['0|data\' + $n.ToLowerInvariant()] = Read-PluginRuleHeader (Join-Path $rec ('plugins/' + $n)) }
    Put (Join-Path $rec 'files.txt') ("# x`r`n" + (@($placed | ForEach-Object { $_.Sha256 + "`t1`t7`t" + $_.Rel }) -join "`r`n") + "`r`n")
    Put (Join-Path $rec 'layout.json') ([ordered]@{ collection = [ordered]@{ slug = '7essxf'; domain = 'skyrimspecialedition'; revision = 7 }; mods = @([ordered]@{ name = 'Seven'; modId = 1; fileId = 7 }); plugins = @($pl.Keys | ForEach-Object { [ordered]@{ name = $_; enabled = $true } }); pluginRules = @([ordered]@{ name = 'l.esp'; after = @('a.esm') }) } | ConvertTo-Json -Depth 6)
    $fromPlugins = ConvertTo-CollectionRecordText (New-CollectionRecordFromLayout $rec)
    [IO.Directory]::Delete((Join-Path $rec 'plugins'), $true)
    Yes 'H1 with neither plugins nor headers.json there is no record' ((Threw { New-CollectionRecordFromLayout $rec }) -match 'has no plugins folder')
    $ht = New-LayoutHeadersText $placed $heads
    Put (Join-Path $rec 'headers.json') $ht
    Yes 'H2 the record made from headers.json is the one made from the plugins, a file with no header too' ((ConvertTo-CollectionRecordText (New-CollectionRecordFromLayout $rec)) -ceq $fromPlugins)
    Put (Join-Path $rec 'headers.json') $ht.Replace($placed[1].Sha256, ('9' * 64))
    Yes 'H3 a header row for other bytes than files.txt names is refused' ((Threw { New-CollectionRecordFromLayout $rec }) -match 'does not say what the header of the L\.esp')
    Yes 'H4 a placed plugin nobody read is refused' ((Threw { New-LayoutHeadersText $placed @{} }) -match 'Data\\A\.esm was not read')

    # ---------------------------------------------------------------- P ----
    $pub = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/Publish-CollectionRecord.ps1'))
    Yes 'P1 the publish lays the draft out with -KeepFacts and the kept facts' ($pub -match '\$layParams = \[ordered\]@\{[^\r\n]*KeepFacts = \$true; FactsFrom = \$facts;' -and $pub -notmatch 'KeepPlugins = ')
    Yes 'P2 it reads them before it drafts' ($pub.IndexOf('Read-LayoutFacts $facts') -gt 0 -and $pub.IndexOf('Read-LayoutFacts $facts') -lt $pub.IndexOf("Invoke-RecordStep 'New-NexusRevision'"))
    Yes 'P3 and keeps the new ones only once the revision is published' ($pub.IndexOf("(Join-Path `$Out 'collection-facts.json')") -gt $pub.IndexOf('Publish = $draft'))

    Yes 'P4 records/collection-facts.json is a whole facts file' ((Threw { Read-LayoutFacts (Join-Path $Repo 'records/collection-facts.json') }) -eq '')
    $verbs = [IO.File]::ReadAllText((Join-Path $Repo 'scripts/release/nexus-verbs.json')) | ConvertFrom-Json
    Yes 'P5 the files the Install-NexusRevision verb reads name LayoutFacts.ps1' (@($verbs.verbs.'Install-NexusRevision'.reads) -contains 'scripts/release/LayoutFacts.ps1')

    # ---------------------------------------------------------------- R ----
    $sz = ''
    if ($env:ProgramFiles -and (Test-Path -LiteralPath (Join-Path $env:ProgramFiles '7-Zip/7z.exe'))) { $sz = Join-Path $env:ProgramFiles '7-Zip/7z.exe' }
    if (-not $sz) { foreach ($n in '7z', '7zz', '7za') { $g = Get-Command $n -ErrorAction SilentlyContinue; if ($g) { $sz = $g.Source; break } } }
    if (-not $sz) { Write-Host 'SKIP  R the lay-out itself: 7-Zip is not on this machine' }
    else {
        $node = (Get-Command node -ErrorAction Stop).Source
        $shell = (Get-Process -Id $PID).Path
        $KEY = 'standin-' + [Guid]::NewGuid().ToString('N')
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $node; $psi.ArgumentList.Add((Join-Path $Repo 'tests/fixtures/nexus-standin.js'))
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
        $psi.EnvironmentVariables['NEXUS_STANDIN_KEY'] = $KEY
        $standin = [Diagnostics.Process]::Start($psi)
        $heard = $standin.StandardOutput.ReadLineAsync()
        $port = if ($heard.Wait(15000)) { [regex]::Match([string]$heard.Result, ':(\d+)$').Groups[1].Value } else { '' }
        Yes 'R0 the stand-in Nexus is listening' ([bool]$port)
        $null = $standin.StandardOutput.ReadToEndAsync()
        $base = 'http://127.0.0.1:' + $port
        function Control($h) { [void](Invoke-RestMethod -Method Post -Uri ($base + '/_control') -ContentType 'application/json' -Body ($h | ConvertTo-Json -Compress -Depth 6)) }

        function Zip([string]$name, $files) {
            $src = P ('src/' + $name)
            foreach ($k in $files.Keys) {
                $to = Join-Path $src $k
                New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
                if ($files[$k] -is [byte[]]) { [IO.File]::WriteAllBytes($to, $files[$k]) } else { [IO.File]::WriteAllText($to, $files[$k], $utf8) }
            }
            $zip = P ('archives/' + $name + '.zip')
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $zip) | Out-Null
            [IO.Compression.ZipFile]::CreateFromDirectory($src, $zip)
            return $zip
        }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $one = '<plugin name="{0}"><description>d</description><files><file source="{1}/Gamma.esp" destination="Gamma.esp" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>'
        $fomod = '<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://qconsulting.ca/fo3/ModConfig5.0.xsd"><moduleName>Gamma</moduleName><requiredInstallFiles><folder source="common" destination="" /></requiredInstallFiles><installSteps order="Explicit"><installStep name="Main"><optionalFileGroups order="Explicit"><group name="Pick" type="SelectExactlyOne"><plugins order="Explicit">' + ($one -f 'One', 'opt1') + ($one -f 'Two', 'opt2') + '</plugins></group></optionalFileGroups></installStep></installSteps></config>'
        $osp = '<SliderSetInfo version="1"><SliderSet name="Robe"><OutputPath>meshes\robe</OutputPath><OutputFile GenWeights="true">robe</OutputFile></SliderSet></SliderSetInfo>'
        $arc = [ordered]@{
            '901' = Zip 'Alpha' ([ordered]@{ 'Data/Alpha.esm' = (PluginBytes 1 @('Skyrim.esm') 'alpha secret text'); 'Data/textures/shared.dds' = 'alpha texture'; 'Data/meta.ini' = '[General]' })
            '902' = Zip 'Alpha-2' ([ordered]@{ 'Data/Alpha.esm' = (PluginBytes 1 @('Skyrim.esm', 'Update.esm') 'second alpha'); 'Data/textures/shared.dds' = 'second alpha texture'; 'Data/new.txt' = 'new in two' })
            '903' = Zip 'Beta' ([ordered]@{ 'junk/Beta.esp' = (PluginBytes 0x200 @('Skyrim.esm') 'beta secret text'); 'junk/other.txt' = 'not listed' })
            '904' = Zip 'Gamma' ([ordered]@{ 'fomod/ModuleConfig.xml' = $fomod; 'opt1/Gamma.esp' = (PluginBytes 0 @('Alpha.esm') 'gamma one'); 'opt2/Gamma.esp' = (PluginBytes 0 @('Alpha.esm') 'gamma two'); 'common/textures/shared.dds' = 'gamma texture' })
            '905' = Zip 'Delta' ([ordered]@{ 'd1/skse64_loader.exe' = 'loader'; 'd1/Data/Scripts/delta.pex' = 'script' })
            '906' = Zip 'Robes' ([ordered]@{ 'CalienteTools/BodySlide/SliderSets/Robes.osp' = $osp; 'textures/robe.dds' = 'robe texture' })
            '907' = Zip 'Epsilon' ([ordered]@{ 'Eps.esp' = 'AAAA' })
        }
        $serve = @{}; foreach ($k in $arc.Keys) { $serve[$k] = @{ path = $arc[$k]; name = (Split-Path -Leaf $arc[$k]) } }
        Control @{ serve = $serve }

        $env:THORNSWOOD_NEXUS_STANDIN = $base; $env:THORNSWOOD_NEXUS_STANDIN_KEY = $KEY; $env:THORNSWOOD_NEXUS_API_KEY = $null
        $env:THORNSWOOD_SCRATCH_ROOT = (P 'scratch'); New-Item -ItemType Directory -Force -Path (P 'scratch') | Out-Null
        function Entry([string]$id, [string]$name, [hashtable]$extra = @{}) {
            $e = [ordered]@{ name = $name; version = '1.0'; optional = $false; domainName = 'skyrimspecialedition'
                source = [ordered]@{ type = 'nexus'; modId = ([int]$id - 800); fileId = [int]$id; md5 = (Md5 $arc[$id]); fileSize = ([IO.FileInfo]::new($arc[$id])).Length; logicalFilename = $name; updatePolicy = 'exact'; tag = ('tag' + $id) }
                author = 'Someone'; details = [ordered]@{ category = 'Misc'; type = '' }; phase = 0 }
            foreach ($x in $extra.Keys) { if ($x -eq 'type') { $e.details.type = $extra[$x] } else { $e[$x] = $extra[$x] } }
            return $e
        }
        function Pick([string]$name, [int]$idx) { return @{ choices = [ordered]@{ type = 'fomod'; options = @([ordered]@{ name = 'Main'; groups = @([ordered]@{ name = 'Pick'; choices = @([ordered]@{ name = $name; idx = $idx }) }) }) } } }
        function Write-Col([string]$name, [string]$alpha, [object[]]$mods, [string[]]$more = @(), [switch]$AlphaLast) {
            # The mod rule between the two that both put shared.dds: the later
            # one's copy is kept.
            $sides = @([ordered]@{ fileMD5 = (Md5 $arc[$alpha]); versionMatch = '1.0.0'; logicalFileName = 'Alpha' }, [ordered]@{ fileMD5 = (Md5 $arc['904']); versionMatch = '1.0.0'; logicalFileName = 'Gamma' })
            if ($AlphaLast) { [array]::Reverse($sides) }
            $c = [ordered]@{
                info = [ordered]@{ author = 'Someone'; authorUrl = ''; name = 'Made Up'; description = ''; installInstructions = ''; domainName = 'skyrimspecialedition'; gameVersions = @('1.6.1170.0') }
                mods = $mods
                modRules = @([ordered]@{ type = 'after'; reference = $sides[0]; source = $sides[1] })
                tools = @()
                plugins = @(@('Alpha.esm', 'Gamma.esp', 'Beta.esp') + $more | ForEach-Object { [ordered]@{ name = $_; enabled = $true } })
                pluginRules = [ordered]@{ plugins = @([ordered]@{ name = 'beta.esp'; after = @('gamma.esp') }); groups = @() }
                collectionConfig = [ordered]@{ recommendNewProfile = $true; referenceTagScheme = 'v1' }
            }
            Put (P ($name + '/collection.json')) ($c | ConvertTo-Json -Depth 12)
            return (P $name)
        }
        $beta = Entry '903' 'Beta' @{ hashes = @([ordered]@{ path = 'Beta.esp'; md5 = (Md5 (P 'src/Beta/junk/Beta.esp')) }) }
        $delta = Entry '905' 'Delta' @{ type = 'dinput' }
        $robes = Entry '906' 'Robes'
        $two = Entry '904' 'Gamma' (Pick 'Two' 1)
        $col5 = Write-Col 'col5' '901' @((Entry '901' 'Alpha'), $beta, $two, $delta, $robes)
        $col6 = Write-Col 'col6' '902' @((Entry '902' 'Alpha'), $beta, $two, $delta, $robes)
        $colPick = Write-Col 'colpick' '901' @((Entry '901' 'Alpha'), $beta, (Entry '904' 'Gamma' (Pick 'One' 0)), $delta, $robes)

        # Mod Organizer 2, made up, and in each run's cache already.
        Put (P 'mo2src/ModOrganizer.exe') 'organizer'
        $moName = 'Mod.Organizer-9.9.9.zip'
        [IO.Compression.ZipFile]::CreateFromDirectory((P 'mo2src'), (P $moName))
        $moRec = P 'mo2.json'
        Put $moRec ([ordered]@{ version = '9.9.9'; url = ('https://github.com/ModOrganizer2/modorganizer/releases/download/v9.9.9/' + $moName); name = $moName; size = ([IO.FileInfo]::new((P $moName))).Length; sha256 = (Sha (P $moName)) } | ConvertTo-Json)

        # One run with a cache that starts empty, as GitHub's runner does.
        # Got is the file ids whose archives it downloaded.
        $script:runs = 0
        $script:outs = New-Object Text.StringBuilder
        function Lay([string]$col, [string]$name, [string[]]$more) {
            $script:runs++
            $cache = P ('cache' + $script:runs)
            New-Item -ItemType Directory -Force -Path (Join-Path $cache 'mo2') | Out-Null
            [IO.File]::Copy((P $moName), (Join-Path $cache ('mo2/' + $moName)))
            $n0 = @((Invoke-RestMethod -Uri ($base + '/_requests')).requests).Count
            $o = @(& $shell -NoProfile -File (Join-Path $Repo 'scripts/release/Install-NexusRevision.ps1') -CollectionArchive $col -Revision 6 -Cache $cache -Record (P $name) -Modlist -Mo2Record $moRec -NoPause @more 2>&1 | ForEach-Object { "$_" }) -join "`n"
            $code = $LASTEXITCODE
            [void]$script:outs.Append($o)
            $all = @((Invoke-RestMethod -Uri ($base + '/_requests')).requests)
            $got = @($all | Select-Object -Skip $n0 | Where-Object { $_.path -match '^/cdn/file/(\d+)' } | ForEach-Object { [regex]::Match($_.path, '^/cdn/file/(\d+)').Groups[1].Value } | Sort-Object)
            return [pscustomobject]@{ Code = $code; Out = $o; Got = ($got -join ' '); Dir = (P $name) }
        }
        # What parts two records: each file by its bytes, layout.json without
        # the time it was made.
        function Parts([string]$a, [string]$b) {
            $na = @(Get-ChildItem -LiteralPath $a -Recurse -File -Force | ForEach-Object { [IO.Path]::GetRelativePath($a, $_.FullName) } | Sort-Object)
            $nb = @(Get-ChildItem -LiteralPath $b -Recurse -File -Force | ForEach-Object { [IO.Path]::GetRelativePath($b, $_.FullName) } | Sort-Object)
            if (($na -join '|') -cne ($nb -join '|')) { return ('files: ' + ($na -join ' ') + ' / ' + ($nb -join ' ')) }
            $strip = { param($p) [IO.File]::ReadAllText($p) -replace '"made": "[^"]*"', '"made": ""' }
            return (@($na | Where-Object { if ($_ -eq 'layout.json') { (& $strip (Join-Path $a $_)) -cne (& $strip (Join-Path $b $_)) } else { (Sha (Join-Path $a $_)) -cne (Sha (Join-Path $b $_)) } }) -join ', ')
        }

        $first = Lay $col5 'first' @('-KeepFacts')
        Yes 'R1 a first run with no facts downloads every archive and keeps facts of each mod' ($first.Code -eq 0 -and $first.Got -eq '901 903 904 905 906' -and (Read-LayoutFacts (Join-Path $first.Dir 'facts.json')).Mods.Count -eq 5 -and $first.Out -match 'IN FULL: 5, no facts were given') ($first.Got + "`n" + $first.Out)
        $kept = P 'kept.json'; [IO.File]::Copy((Join-Path $first.Dir 'facts.json'), $kept)

        $full = Lay $col6 'full' @('-KeepFacts')
        $few = Lay $col6 'few' @('-KeepFacts', '-FactsFrom', $kept)
        Yes 'R2 a revision that changes one mod downloads that mod''s archive and no other' ($full.Code -eq 0 -and $full.Got -eq '902 903 904 905 906' -and $few.Code -eq 0 -and $few.Got -eq '902') ($few.Got + "`n" + $few.Out)
        $part = Parts $full.Dir $few.Dir
        Yes 'R3 and writes the full download''s files.txt, layout.json, modlist, slider sets, headers and facts' ($part -eq '' -and (Test-Path -LiteralPath (Join-Path $few.Dir 'thornswood.wabbajack')) -and [IO.File]::ReadAllText((Join-Path $few.Dir 'slidersets.json')).Contains('"Robe"')) $part
        Yes 'R4 and says how many mods it took from facts, and why the other was laid out in full' ($few.Out -match 'KEPT FACTS: 4 of 5 mods' -and $few.Out -match 'IN FULL: 1, no facts are kept for its file: file 902') $few.Out
        Yes 'R5 the record made from it is the full download''s' ((ConvertTo-CollectionRecordText (New-CollectionRecordFromLayout $few.Dir)) -ceq (ConvertTo-CollectionRecordText (New-CollectionRecordFromLayout $full.Dir)))
        $again = Lay $col5 'again' @('-KeepFacts', '-FactsFrom', $kept)
        Yes 'R6 the same revision again downloads nothing and writes the same' ($again.Code -eq 0 -and $again.Got -eq '' -and (Parts $first.Dir $again.Dir) -eq '') ($again.Got + ' ' + (Parts $first.Dir $again.Dir))

        $pick = Lay $colPick 'pick' @('-KeepFacts', '-FactsFrom', $kept)
        $pickFull = Lay $colPick 'pickfull' @('-KeepFacts')
        $gammaIs = { param($d, $n) @([IO.File]::ReadAllLines((Join-Path $d 'files.txt')) | Where-Object { $_.StartsWith((Sha (P "src/Gamma/$n/Gamma.esp")) + "`t") -and $_.EndsWith("`tData\Gamma.esp") }).Count -eq 1 }
        Yes 'R7 changed installer choices with the same archive are laid out in full, and place the file they pick' ($pick.Code -eq 0 -and $pick.Got -eq '904' -and $pick.Out -match 'its entry in the collection changed: file 904' -and (& $gammaIs $first.Dir 'opt2') -and (& $gammaIs $pick.Dir 'opt1') -and (Parts $pickFull.Dir $pick.Dir) -eq '') ($pick.Got + ' ' + (Parts $pickFull.Dir $pick.Dir))

        # Epsilon's Eps.esp, AAAA to AAAB, as a bsdiff patch: three bzip2 blocks.
        function OffT([long]$v) { return , [BitConverter]::GetBytes($v) }
        function Bz([byte[]]$b, [string]$n) { $f = P ('bz/' + $n); New-Item -ItemType Directory -Force -Path (P 'bz') | Out-Null; [IO.File]::WriteAllBytes($f, $b); & $sz a -tbzip2 -y ($f + '.bz2') $f | Out-Null; return , [IO.File]::ReadAllBytes($f + '.bz2') }
        $ctrl = Bz ([byte[]]((OffT 4) + (OffT 0) + (OffT 0))) 'ctrl'; $dif = Bz ([byte[]](0, 0, 0, 1)) 'dif'; $ext = Bz ([byte[]]@()) 'ext'
        $patch = [byte[]]([Text.Encoding]::ASCII.GetBytes('BSDIFF40') + (OffT $ctrl.Length) + (OffT $dif.Length) + (OffT 4) + $ctrl + $dif + $ext)
        $crc = [regex]::Match((& $sz l -slt $arc['907'] | Out-String), 'CRC = ([0-9A-F]{8})').Groups[1].Value
        $colP = Write-Col 'colpatch' '901' @((Entry '901' 'Alpha'), $beta, $two, $delta, $robes, (Entry '907' 'Epsilon' @{ patches = [ordered]@{ 'Eps.esp' = $crc } })) @('Eps.esp')
        New-Item -ItemType Directory -Force -Path (Join-Path $colP 'patches/Epsilon') | Out-Null
        [IO.File]::WriteAllBytes((Join-Path $colP 'patches/Epsilon/Eps.esp.diff'), $patch)
        $p1 = Lay $colP 'patch1' @('-KeepFacts', '-FactsFrom', $kept)
        $p2 = Lay $colP 'patch2' @('-KeepFacts', '-FactsFrom', (Join-Path $p1.Dir 'facts.json'))
        Yes 'R8 a patched mod is downloaded every time, no facts of it are kept, and both runs write the same' ($p1.Code -eq 0 -and $p1.Got -eq '907' -and $p2.Got -eq '907' -and $p2.Out -match 'the collection patches it: file 907' -and -not (Read-LayoutFacts (Join-Path $p1.Dir 'facts.json')).Mods.ContainsKey('907') -and (Parts $p1.Dir $p2.Dir) -eq '') ($p1.Got + ' ' + $p2.Got + "`n" + $p1.Out)

        $k = Read-LayoutFacts $kept
        Put (P 'oldrules.json') (ConvertTo-LayoutFactsText ('0' * 64) @($k.Mods.Values | ForEach-Object { $_.Row }))
        $old = Lay $col5 'oldrules' @('-KeepFacts', '-FactsFrom', (P 'oldrules.json'))
        Yes 'R9 facts other rules made are not used: every archive is downloaded, and the run says why' ($old.Code -eq 0 -and $old.Got -eq $first.Got -and $old.Out -match 'IN FULL: 5, the lay-out rules changed') ($old.Got + "`n" + $old.Out)

        Put (P 'broken.json') ([IO.File]::ReadAllText($kept).Replace('Beta.esp', 'Zeta.esp'))
        $brk = Lay $col5 'broken' @('-KeepFacts', '-FactsFrom', (P 'broken.json'))
        Yes 'R10 a facts file that is not whole stops the run, with nothing downloaded or written' ($brk.Code -eq 1 -and $brk.Out -match 'STOP\. .*is not whole' -and $brk.Got -eq '' -and -not (Test-Path -LiteralPath $brk.Dir)) $brk.Out
        Control @{ noLinks = @('903') }
        $goneRun = Lay $col6 'gone' @('-KeepFacts', '-FactsFrom', $kept)
        Control @{ noLinks = @() }
        Yes 'R11 a file Nexus no longer hands out stops the run, though its facts are kept' ($goneRun.Code -eq 1 -and $goneRun.Out -match 'Nexus gave no download address for Beta' -and -not (Test-Path -LiteralPath $goneRun.Dir)) $goneRun.Out

        $args12 = @(@('-FactsFrom', $kept), @('-KeepFacts', '-KeepPlugins'), @('-KeepFacts', '-FactsFrom', (P 'nowhere.json')))
        $said12 = @($args12 | ForEach-Object { $r = Lay $col5 'refused' $_; [string]$r.Code + ' ' + [regex]::Match($r.Out, 'STOP\. [^\r\n]*').Value })
        Yes 'R12 -FactsFrom alone, -KeepFacts with -KeepPlugins and a facts file that is not there are refused' ($said12[0] -match '^1 .*goes with -KeepFacts' -and $said12[1] -match '^1 .*does not go with -KeepPlugins' -and $said12[2] -match '^1 .*There is no facts file' -and -not (Test-Path -LiteralPath (P 'refused'))) ($said12 -join ' | ')

        # A mod rule is the collection's, not a mod's, so the kept facts hold
        # none, and the run's own rules decide which copy is kept.
        $colFlip = Write-Col 'colflip' '901' @((Entry '901' 'Alpha'), $beta, $two, $delta, $robes) -AlphaLast
        $flip = Lay $colFlip 'flip' @('-KeepFacts', '-FactsFrom', $kept)
        $flipFull = Lay $colFlip 'flipfull' @('-KeepFacts')
        $rulesOf = { param($d) (@(([IO.File]::ReadAllText((Join-Path $d 'layout.json')) | ConvertFrom-Json).modRules | ForEach-Object { [string]$_.fileId + '>' + (@($_.after) -join ',') }) -join ' ') }
        $sharedIs = { param($d, $n) @([IO.File]::ReadAllLines((Join-Path $d 'files.txt')) | Where-Object { $_.StartsWith((Sha (P "src/$n/textures/shared.dds")) + "`t") -and $_.EndsWith("`tData\textures\shared.dds") }).Count -eq 1 }
        Yes 'R15 layout.json has the mod rules the files were deployed by, from kept facts as from a full download' ((& $rulesOf $few.Dir) -eq '904>902' -and (& $rulesOf $full.Dir) -eq '904>902') ((& $rulesOf $few.Dir) + ' / ' + (& $rulesOf $full.Dir))
        Yes 'R16 a mod rule turned round downloads nothing, keeps the other copy, and writes the full download''s files' ($flip.Code -eq 0 -and $flip.Got -eq '' -and (& $rulesOf $flip.Dir) -eq '901>904' -and (& $sharedIs $first.Dir 'Gamma/common') -and (& $sharedIs $flip.Dir 'Alpha/Data') -and $flipFull.Got -eq $first.Got -and (Parts $flipFull.Dir $flip.Dir) -eq '') ($flip.Got + ' ' + (Parts $flipFull.Dir $flip.Dir) + "`n" + $flip.Out)

        $factsText = [IO.File]::ReadAllText((Join-Path $full.Dir 'facts.json')) + [IO.File]::ReadAllText((Join-Path $p1.Dir 'facts.json'))
        $holds = @(@('secret text', 'second alpha', 'gamma t', 'robe texture', 'not listed', 'http', $KEY) | Where-Object { $factsText.Contains($_) })
        Yes 'R13 the facts hold no text of a mod''s file, no address and no key' ($holds.Count -eq 0) ($holds -join ', ')
        Yes 'R14 and no run printed the key' (-not $script:outs.ToString().Contains($KEY))
    }
}
catch { $script:fail++; Write-Host ('FAIL  the harness itself stopped: ' + $_.Exception.Message + ' (line ' + $_.InvocationInfo.ScriptLineNumber + ')') }
finally {
    if ($standin -and -not $standin.HasExited) { $standin.Kill() }
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
