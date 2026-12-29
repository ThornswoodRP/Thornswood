<#
  test-2914-nexus-scripts.ps1

      pwsh -NoProfile -File .\tests\test-2914-nexus-scripts.ps1

  The Nexus Mods scripts (#2914) against a stand-in Nexus on this machine's
  loopback address, never the real one: Send-NexusFile.ps1 (a new file
  version), Set-NexusDescription.ps1 (a line in a mod page's description),
  New-NexusRevision.ps1 and nexus-collection.js (a collection revision and
  publishing it), and Nexus.ps1, which they all talk through.

  WHY. Until 20 October Patrick uploaded every file and made every revision by
  hand. These scripts do it with his API key, and there is no key and no
  Nexus test site to try them on, so what they send is held here to the shapes
  in https://api.nexusmods.com/openapi.yaml (read on 20 October) by
  tests\fixtures\nexus-standin.js, which refuses what Nexus would refuse.

  WHAT IT HOLDS:
    1. the key: read only from the stand-in's own made-up key while the
       stand-in is set, sent on every API request with Application-Name and
       Application-Version, never to the storage addresses, never printed;
       with no key on the machine a script stops before it asks anything,
       saying where the key goes; Set-NexusKey.ps1 -Check says the key's
       account owns both mods, and the prompt never runs against a stand-in;
    2. the CRC-64/NVME the multipart upload is bound to, against the
       algorithm's published check value, and the md5;
    3. a new file version, under pwsh: -WhatIf
       writes nothing; a bad version, a version already there and a file that
       is not the mod's stop before any write; one part with md5 and
       Content-MD5, and many parts with the CRC, each make the version with
       the old one archived and print the new file id, size and md5; a refused
       version and an upload in a state the spec does not name stop saying
       what is on Nexus;
    4. a description: -WhatIf writes nothing; the line goes under the heading
       as its own paragraph and is read back; a second run leaves it; a page
       this cannot read back exactly, or text it cannot store, is refused;
       when Nexus keeps something else the run stops with the way back, and
       -From puts the page back;
    5. a collection revision: the collection_data is Vortex's own mapping; an
       entry with hashes is refused; a moved entry's patch stays when the new
       archive holds the same file, goes when it is dropped and is refused
       otherwise, and a mod rule that names it is given the new archive's md5,
       file name and version (#2793), while a rule naming another mod that
       only shares its file name stays, a swap onto a file id another entry
       installs is refused, and so is one add naming a plugin twice in
       names that differ only in case (#4200); each -Mod and -Add archive is held to
       the file Nexus serves as its file id, and one that is not it is
       refused with both sizes and md5s (#4980); -WhatIf builds the
       archive and writes nothing; the real run uploads an archive with the
       same files as the published one and only the swapped entry changed,
       as a draft; a second draft, a base that is not the latest and a
       publish of something that is not a draft are refused; -Publish
       publishes it;
    6. taking a mod out (#3649): its entry and its plugins go and nothing
       else changes; one with patches, no hashes or a rule naming it is
       refused; a plugin another entry brings stays, and a plugin left with
       one taken out as a master, a rule naming it by its file name on Nexus
       alone and a plugin left with no masters given are refused (#4191);
    7. what each mod's page allows (#3649): a revision with a mod the
       permission record has not read, or does not have, is refused before
       anything is written, and so is publishing a draft with a mod whose
       page does not allow it in a collection; a -WhatIf says so and goes on;
    8. discarding a draft (#4070): -WhatIf names the mutation and sends
       nothing; a revision that is not the draft, and -Discard with anything
       else, are refused; the real run discards the draft with
       discardRevision and reads back that no draft is waiting.

  HOW IT RUNS THEM (#7654). Each run of a script is its own runspace in
  this one process: a session of its own, with its own variables, functions
  and scope, started fresh, so nothing one run leaves carries into the next,
  but without a new pwsh. Until 7 Dec 2026 each of its 108 runs started a
  pwsh of its own, and starting PowerShell and loading the scripts again took
  about 2.6 s of processor a run on GitHub's Windows runner (281 s of
  processor, 190 s on the clock and 1198 processes, measured 7 Dec 2026), so
  it ran close to the gate's 300 s and over it on a slow runner. Now only the
  two cases below start a pwsh. What pwsh -File would do
  differently is held instead: each script ends in exit and has no return
  outside a function, so the exit code read from the run is the one pwsh
  -File gives, and two cases, one passing and one stopping, are run both
  ways and must print the same and end with the same code.

  THREE HARNESSES, ONE FILE (#10196). Until 23 Dec 2026 one harness made all
  124 runs one after the other, about 1165 processes: 195 s on one hosted
  Windows machine and past the gate's 300 s on two others, which stopped two
  Dev releases. -Part says which checks run, each over a stand-in and a
  folder of its own, so the three run beside each other:
    files      this harness, with no -Part: 1 to 4 above, and what
               nexus-collection.js makes and refuses by itself (5 and 6);
    revisions  test-2914-nexus-revisions.ps1: New-NexusRevision.ps1's moves,
               adds, answers, removals, permissions, draft and publish, and
               Read-NexusFile.ps1;
    light      test-2914-nexus-light.ps1: the light flags, -Replicate,
               -Discard and -RefreshTag, from a published revision 3.
  The last two upload the runtime's 1.0.1 and 1.0.2 first, and light makes
  and publishes revision 3, with the scripts themselves.

  The script client sends Application-Version 0.0.0, independently of the
  launcher's source identifier. These runs do not need git history to set it.

  Needs node. The collection part needs 7-Zip and says SKIP without it.
  Everything it writes
  is under its own temp folder, which it removes.
#>
[CmdletBinding()]
param([switch]$ConsoleEncodingOnly, [ValidateSet('files', 'revisions', 'light')][string]$Part = 'files')

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
$rel = Join-Path $repo 'scripts\release'

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Skip([string]$what) { Write-Host "SKIP  $what" }
$script:standin = $null
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-2914-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$script:plugRec = $null   # the light flags' plugin record, set where they are tested (#4279)
# Kill requests termination. Wait for the child before releasing the handle
# or removing the folder it serves, on both success and failure (#10697).
function Stop-NexusStandIn($child) {
    try {
        if (-not $child.HasExited) { $child.Kill() }
        $child.WaitForExit()
    } finally { $child.Dispose() }
}
function Done {
    if ($script:standin) {
        $server = $script:standin
        $script:standin = $null
        Stop-NexusStandIn $server
    }
    if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force }
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}
function Put([string]$path, [string]$text) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false)))
}
function Q([string]$s) { return '"' + (($s -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"' }
# A plugin with a TES4 header carrying $flags (0x1 master, 0x200 light),
# which New-NexusRevision reads an added plugin's master bit from (#6609).
function Plugin([string]$path, [uint32]$flags) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
    $b = New-Object byte[] 64
    [Text.Encoding]::ASCII.GetBytes('TES4').CopyTo($b, 0)
    [BitConverter]::GetBytes([uint32]40).CopyTo($b, 4)
    [BitConverter]::GetBytes($flags).CopyTo($b, 8)
    for ($i = 24; $i -lt 64; $i++) { $b[$i] = [byte](($i * 7) % 256) }
    [IO.File]::WriteAllBytes($path, $b)
}

$node = Get-Command node -ErrorAction SilentlyContinue
Yes 'node is on PATH, for the stand-in Nexus' ($null -ne $node)
if ($null -eq $node) { Done }
# A harness that stops part way still takes its stand-in and its folder with it.
trap { $script:fail++; Write-Host ('FAIL  the harness itself stopped: ' + $_.Exception.Message) -ForegroundColor Red; Done }

$js = Join-Path $rel 'nexus-collection.js'
# Share the harness's console for node and pwsh (#10697). CreateNoWindow
# gives each child its own hidden conhost on Windows. That host can still
# be in the gate's job after even a WaitForExit on the child.
# & decodes a program's output in [Console]::OutputEncoding, which is code page
# 437 on an English Windows console, so a mod name with a letter outside ASCII
# came back as other letters and its check failed there (#4169). This reads
# node's output as UTF-8 itself, whatever the console is set to, and leaves the
# console alone. The exit code is in $LASTEXITCODE, as after &.
function NodeSaid {
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $node.Source
    $psi.Arguments = (@($args | ForEach-Object { Q ([string]$_) }) -join ' ')
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = New-Object Text.UTF8Encoding($false)
    $psi.StandardErrorEncoding = New-Object Text.UTF8Encoding($false)
    $p = [Diagnostics.Process]::Start($psi)
    $e = $p.StandardError.ReadToEndAsync()
    $o = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    if ($e.Result) { Write-Host $e.Result.TrimEnd() }
    $global:LASTEXITCODE = $p.ExitCode
    $o = $o.TrimEnd("`r", "`n")
    if (-not $o) { return @() }
    return @($o -split "`r?`n")
}
# A name with a letter outside ASCII, so the round trip through node is held to keep it.
$E = [string][char]0x00C9
$fixture = [ordered]@{
    info = [ordered]@{ author = 'EvilPatrick06'; authorUrl = ''; name = 'Thornswood'; description = ''; installInstructions = 'Install it.'; domainName = 'skyrimspecialedition'; gameVersions = @('1.6.1170.0') }
    mods = @(
        [ordered]@{ name = 'Thornswood Content'; version = '1.2'; optional = $false; domainName = 'skyrimspecialedition'
            source = [ordered]@{ type = 'nexus'; modId = 192001; fileId = 811029; md5 = 'ee881bf2a869d0810113a82ca1405445'; fileSize = 660022; logicalFilename = 'Thornswood Content'; updatePolicy = 'exact'; tag = 'QXsOYonzPMT' }
            patches = [ordered]@{ 'Thornswood-Content.esp' = '023593E0' }; author = 'EvilPatrick06'; details = [ordered]@{ category = 'Miscellaneous'; type = '' }; phase = 0 },
        [ordered]@{ name = 'Thornswood Client Runtime'; version = '1.0.0'; optional = $false; domainName = 'skyrimspecialedition'
            source = [ordered]@{ type = 'nexus'; modId = 192762; fileId = 809366; md5 = 'c515679068f6563750b1ca1f9260031f'; fileSize = 148896610; logicalFilename = 'Thornswood Client Runtime'; updatePolicy = 'exact'; tag = 'Km2wtoJLmxn' }
            author = 'EvilPatrick06'; details = [ordered]@{ category = 'Utilities'; type = '' }; phase = 0 },
        [ordered]@{ name = ('A Fishing Mod, ' + $E + 'dition'); version = '1.0.0'; optional = $false; domainName = 'skyrimspecialedition'
            source = [ordered]@{ type = 'nexus'; modId = 47618; fileId = 191234; md5 = 'fa1fe7613d21ab5826d4a3a3b258f14a'; fileSize = 1000; logicalFilename = 'Fishing In Skyrim'; updatePolicy = 'exact'; tag = 'abcDEF12345' }
            author = 'Someone'; details = [ordered]@{ category = 'Gameplay'; type = '' }; phase = 0 },
        [ordered]@{ name = 'A Hashed Mod'; version = '2.0'; optional = $true; domainName = 'skyrimspecialedition'
            source = [ordered]@{ type = 'nexus'; modId = 1111; fileId = 2222; md5 = '00000000000000000000000000000001'; fileSize = 10; logicalFilename = 'Hashed'; updatePolicy = 'exact'; tag = 'zzz' }
            hashes = @([ordered]@{ path = 'a.esp'; md5 = '00000000000000000000000000000002' }); author = 'Someone'; details = [ordered]@{ category = 'Gameplay'; type = '' }; phase = 1 }
    )
    modRules = @([ordered]@{ type = 'before'; reference = [ordered]@{ fileExpression = 'Thornswood Content 192001 1.2 2026-09-26T22-15Z EwgfAezil'; fileMD5 = 'ee881bf2a869d0810113a82ca1405445'; logicalFileName = 'Thornswood Content'; versionMatch = '1.2.0' }
                           source = [ordered]@{ fileMD5 = 'fa1fe7613d21ab5826d4a3a3b258f14a'; logicalFileName = 'Fishing In Skyrim'; versionMatch = '1.0.0' } })
    tools = @(); plugins = @(); pluginRules = [ordered]@{ plugins = @(); groups = @() }; collectionConfig = [ordered]@{ recommendNewProfile = $true; referenceTagScheme = 'v1' }
}
$cj = Join-Path $T 'fixture\collection.json'
# Written by node, so the fixture is in the layout Vortex writes and the round trip is the real one.
Put (Join-Path $T 'fixture-in.json') ($fixture | ConvertTo-Json -Depth 8)
New-Item -ItemType Directory -Force -Path (Join-Path $T 'fixture\patches\Thornswood Content'), (Join-Path $T 'fixture\bundled') | Out-Null
& $node.Source -e "const fs=require('fs');fs.writeFileSync(process.argv[2], JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1],'utf8')), undefined, 2))" (Join-Path $T 'fixture-in.json') $cj
Put (Join-Path $T 'fixture\patches\Thornswood Content\Thornswood-Content.esp.diff') 'BSDIFF40'

$ptJson = Join-Path $T 'patch.json'
$patchCollection = Join-Path $T 'patch-collection.json'
$patchPayload = Join-Path $T 'patch-payload.json'

function Test-CollectionPatchOutput {
    # A patched entry carries the list of files it installs (#6888), given
    # in the same run ahead of the patch.
    Put $ptJson ('[{"replicate":true,"modId":"47618","fileId":"191234","hashes":[{"path":"FishingInSkyrim.esp","md5":"' + ('1' * 32) + '"}]},' +
        '{"replicate":true,"modId":"192001","fileId":"811029","hashes":[{"path":"Second.esp","md5":"' + ('2' * 32) + '"},{"path":"Thornswood-Content.esp","md5":"' + ('3' * 32) + '"}]},' +
        '{"patch":true,"fileId":"191234","path":"FishingInSkyrim.esp","crc":"0A1B2C3D"},{"patch":true,"fileId":"811029","path":"Second.esp","crc":"DEADBEEF"}]')
    $all = @(NodeSaid $js $cj $ptJson $patchCollection $patchPayload)
    $said = @($all | Select-Object -First 4)
    Yes 'nexus-collection.js gives two entries their file lists, adds a patch to an entry with none and to one that has one, and says each' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ('A Fishing Mod, ' + $E + "dition`treplicate`tits own installer`t1 file hash|Thornswood Content`treplicate`tits own installer`t2 file hashes|A Fishing Mod, " + $E + "dition`tpatch`t`tFishingInSkyrim.esp CRC-32 0A1B2C3D|Thornswood Content`tpatch`t`tSecond.esp CRC-32 DEADBEEF"))
    # Their files change, so each gets a fresh reference tag, said after the
    # swaps, in the revision's order (#10138).
    $tags = @($all | Where-Object { $_ -match '\tsource\.tag\t' } | ForEach-Object { , ($_ -split "`t") })
    Yes 'and gives each of the two a fresh reference tag, said last' ($all.Count -eq 6 -and $tags.Count -eq 2 -and
        $tags[0][0] -ceq 'Thornswood Content' -and $tags[0][2] -ceq 'QXsOYonzPMT' -and $tags[1][0] -ceq ('A Fishing Mod, ' + $E + 'dition') -and $tags[1][2] -ceq 'abcDEF12345' -and
        @($tags | Where-Object { $_[3] -cmatch '^[A-Za-z0-9_-]{10}$' }).Count -eq 2 -and $tags[0][3] -cne $tags[1][3])
}

# The code-page regression uses the same fixture and output assertion as the
# full harness, without running the Nexus stand-in or making a revision.
if ($ConsoleEncodingOnly) {
    Test-CollectionPatchOutput
    Done
}

$pwsh = (Get-Process -Id $PID).Path
. (Join-Path $PSScriptRoot 'Windows.ps1')
$sz = ''
if ($env:ProgramFiles -and (Test-Path -LiteralPath (Join-Path $env:ProgramFiles '7-Zip\7z.exe'))) { $sz = Join-Path $env:ProgramFiles '7-Zip\7z.exe' }
if (-not $sz) { foreach ($n in '7z', '7zz', '7za') { $g = Get-Command $n -ErrorAction SilentlyContinue; if ($g) { $sz = $g.Source; break } } }

New-Item -ItemType Directory -Force -Path $T, (Join-Path $T 'save'), (Join-Path $T 'scratch'), (Join-Path $T 'appdata') | Out-Null

# A real node can exit before even the next statement. Model a child whose
# termination is still pending when Kill returns so this check cannot race.
if ($Part -eq 'files') {
    $slow = [pscustomobject]@{ HasExited = $false; Stopping = $false; ExitedAtDispose = $false }
    $slow | Add-Member ScriptMethod Kill { $this.Stopping = $true }
    $slow | Add-Member ScriptMethod WaitForExit { $this.HasExited = $this.Stopping }
    $slow | Add-Member ScriptMethod Dispose { $this.ExitedAtDispose = $this.HasExited }
    Stop-NexusStandIn $slow
    Yes 'the harness waits for the stand-in to exit before releasing its handle' $slow.ExitedAtDispose
}

# ---- the stand-in ---------------------------------------------------------------
$KEY = 'standin-' + [Guid]::NewGuid().ToString('N')
$psi = New-Object Diagnostics.ProcessStartInfo
$psi.FileName = $node.Source; $psi.Arguments = Q (Join-Path $repo 'tests\fixtures\nexus-standin.js')
$psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
$psi.EnvironmentVariables['NEXUS_STANDIN_KEY'] = $KEY
$psi.EnvironmentVariables['NEXUS_STANDIN_SAVE'] = (Join-Path $T 'save')
$script:standin = [Diagnostics.Process]::Start($psi)
if ($OnWindows) {
    Yes 'the stand-in inherits the harness console without starting its own host' (
        -not $script:standin.StartInfo.UseShellExecute -and -not $script:standin.StartInfo.CreateNoWindow)
}
$errRead = $script:standin.StandardError.ReadToEndAsync()
$first = $script:standin.StandardOutput.ReadLineAsync()
$heard = if ($first.Wait(15000)) { [string]$first.Result } else { '' }
$pm = [regex]::Match($heard, '^\[nexus\] listening on 127\.0\.0\.1:(\d+)$')
$port = if ($pm.Success) { [int]$pm.Groups[1].Value } else { 0 }
Yes "the stand-in Nexus says it is listening on its own port ($port)" ($port -gt 0)
if (-not $port) { if ($errRead.Wait(2000)) { Write-Host ('      ' + $errRead.Result) }; Done }
$null = $script:standin.StandardOutput.ReadToEndAsync()
$base = 'http://127.0.0.1:' + $port

function State { return (Invoke-RestMethod -Uri ($base + '/_requests')) }
function Control($h) { [void](Invoke-RestMethod -Method Post -Uri ($base + '/_control') -ContentType 'application/json' -Body ($h | ConvertTo-Json -Compress -Depth 5)) }
function Since([int]$n) { $all = @((State).requests); if ($all.Count -le $n) { return @() }; return @($all[$n..($all.Count - 1)]) }
function Count { return @((State).requests).Count }

# The children get the stand-in through the environment, and no real key.
$env:THORNSWOOD_NEXUS_STANDIN = $base
$env:THORNSWOOD_NEXUS_STANDIN_KEY = $KEY
$env:THORNSWOOD_NEXUS_API_KEY = $null
$env:THORNSWOOD_NEXUS_STANDIN_SINGLE_MAX = $null
$env:THORNSWOOD_SCRATCH_ROOT = (Join-Path $T 'scratch')
$realAppData = $env:LOCALAPPDATA
$script:nexusCache = Join-Path $T 'nexus-cache'

$script:outs = New-Object System.Collections.Generic.List[string]
function Get-RunArguments([string]$name, [string[]]$arguments) {
    # New-NexusRevision holds every mod to a permission record (#3649): the
    # stand-in's mods are in one of the test's own, never the real one.
    if ($name -eq 'New-NexusRevision.ps1') { $arguments = @($arguments) + @('-Permissions', $script:perm, '-PageRecord', $script:pageRec) }
    # And its light flags to a plugin record of the test's own (#4279).
    if ($name -eq 'New-NexusRevision.ps1' -and $script:plugRec) { $arguments = @($arguments) + @('-PluginRecord', $script:plugRec) }
    # And its download cache to one of the test's own (#4500), never this
    # machine's, so an archive is downloaded unless a case puts it there.
    if ($name -eq 'New-NexusRevision.ps1' -and @($arguments) -notcontains '-Cache') { $arguments = @($arguments) + @('-Cache', $script:nexusCache) }
    return @(@($arguments) + @('-NoPause'))
}
# A script run as Patrick runs it, in a pwsh of its own, for the cases that
# hold Run to it (HOW IT RUNS THEM).
function RunProcess([string]$name, [string[]]$arguments) {
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $pwsh
    $psi.Arguments = ((@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Q (Join-Path $rel $name))) + @(Get-RunArguments $name $arguments | ForEach-Object { Q $_ })) -join ' ')
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    $e = $p.StandardError.ReadToEndAsync()
    $o = $p.StandardOutput.ReadToEnd()
    $p.WaitForExit()
    $text = $o + $e.Result
    $script:outs.Add($text)
    return [pscustomobject]@{ Code = $p.ExitCode; Out = $text }
}
# A script run in a runspace of its own in this process (HOW IT RUNS THEM).
# Its arguments are bound by name from the script's own parameters, as pwsh
# -File binds them: a switch alone, anything else with the value after it.
# Every stream is merged in the order it was written, Write-Host's lines as
# they read; an exit sets the run's code; a stop that nothing caught is code 1
# with its message, as pwsh -File ends.
function Run([string]$name, [string[]]$arguments) {
    $path = Join-Path $rel $name
    $takes = (Get-Command -Name $path).Parameters
    $bound = @{}
    $list = @(Get-RunArguments $name $arguments)
    for ($i = 0; $i -lt $list.Count; $i++) {
        $m = [regex]::Match([string]$list[$i], '^-([A-Za-z]+)$')
        if (-not $m.Success -or -not $takes.ContainsKey($m.Groups[1].Value)) { throw ('the harness gives ' + $name + ' "' + $list[$i] + '", which is not one of its parameters') }
        $k = $m.Groups[1].Value
        if ($takes[$k].SwitchParameter) { $bound[$k] = $true; continue }
        if ($i + 1 -ge $list.Count) { throw ('the harness gives ' + $name + ' -' + $k + ' with no value') }
        $bound[$k] = $list[++$i]
    }
    $ps = [powershell]::Create()
    try {
        [void]$ps.AddScript('param($script, $bound) & $script @bound *>&1').AddArgument($path).AddArgument($bound)
        $lines = New-Object System.Collections.Generic.List[string]
        $code = 0
        try {
            foreach ($o in $ps.Invoke()) {
                if ($o -is [Management.Automation.InformationRecord]) { $lines.Add([string]$o.MessageData) }
                elseif ($o -is [Management.Automation.WarningRecord]) { $lines.Add('WARNING: ' + $o.Message) }
                else { $lines.Add(($o | Out-String).TrimEnd()) }
            }
            $exited = $ps.Runspace.SessionStateProxy.GetVariable('LASTEXITCODE')
            if ($null -ne $exited) { $code = [int]$exited }
        } catch {
            $code = 1
            $lines.Add($(if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }))
        }
    } finally { $ps.Runspace.Dispose(); $ps.Dispose() }
    $text = ($lines -join "`n") + "`n"
    $script:outs.Add($text)
    return [pscustomobject]@{ Code = $code; Out = $text }
}
# Two runs of one case, the one above and one as a pwsh of its own, are the
# same run: the same code and the same lines.
function SameRun($a, $b) {
    $said = { param($t) (($t -replace "`r`n", "`n").TrimEnd() -split "`n" | ForEach-Object { $_.TrimEnd() }) -join "`n" }
    return ($a.Code -eq $b.Code -and (& $said $a.Out) -ceq (& $said $b.Out))
}
# The exit code a runspace gives is pwsh -File's only when the script ends by
# exit: a return outside any function, or a last statement that is not exit,
# would leave the code of whatever program it ran last.
foreach ($ps1 in 'Send-NexusFile.ps1', 'Set-NexusKey.ps1', 'Set-NexusDescription.ps1', 'New-NexusRevision.ps1', 'Read-NexusFile.ps1') {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $rel $ps1), [ref]$null, [ref]$null)
    $loose = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.ReturnStatementAst] }, $true) | Where-Object {
        $up = $_.Parent
        while ($up -and $up -isnot [Management.Automation.Language.ScriptBlockAst]) { $up = $up.Parent }
        $up -eq $ast })
    $last = @($ast.EndBlock.Statements)[-1]
    Yes ($ps1 + ' ends by exit, with no return outside a function, so a run in this process reads the code pwsh -File gives') ($loose.Count -eq 0 -and $last -is [Management.Automation.Language.ExitStatementAst])
}
# The permission record for the stand-in's mods (#3649), with what each
# page says set per run: ours, a reading's collections value, or null.
$script:perm = Join-Path $T 'collection-permissions.json'
# The page's text every built revision carries (#4537), the test's own and
# never the real one, whose mods the stand-in's revisions do not install.
$script:pageRec = Join-Path $T 'collection-page.json'
Put $script:pageRec '{"version":1,"collection":"7essxf","revision":2,"summary":"A made-up collection.","description":"## About\n\nA made-up collection for the harness.","installInstructions":"Add it in Vortex.","notSaid":[]}'
function Perm([hashtable]$say) {
    $rows = foreach ($id in @(1111, 1932, 47618, 192001, 192762)) {
        if (-not $say.ContainsKey($id)) { continue }
        $v = $say[$id]
        $head = '{"modId":' + $id + ',"name":"Mod ' + $id + '","author":"Someone","files":[{"fileId":1,"name":"f","version":"1"}],"plugins":[],"page":"https://www.nexusmods.com/skyrimspecialedition/mods/' + $id + '?tab=description"'
        if ($v -eq 'ours') { $head + ',"ours":true,"reading":null}' }
        elseif ($null -eq $v) { $head + ',"reading":null}' }
        # An allowed reading names what allows it (#4190): here an open licence.
        else { $head + ',"reading":{"read":"2026-10-27","by":"the test","collections":"' + $v + '"' + $(if ($v -eq 'allowed') { ',"licence":{"name":"MIT"}' } else { '' }) + ',"terms":{"Author''s instructions":"x"}}}' }
    }
    Put $script:perm ('{"version":1,"collection":"7essxf","revision":2,"mods":[' + (@($rows) -join ',') + ']}')
}
Perm @{ 1111 = 'allowed'; 1932 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
function Show($r) { Write-Host (($r.Out -split "`r?`n" | Where-Object { $_.Trim() } | Select-Object -Last 14) -join "`n") -ForegroundColor DarkGray }
function YesR([string]$what, [bool]$cond, $r) { Yes $what $cond; if (-not $cond) { Show $r } }
function Writes($reqs) { return @($reqs | Where-Object { $_.method -ne 'GET' -and -not ($_.path -eq '/v2/graphql' -and -not ([string]$_.json.query).StartsWith('mutation')) }) }

$archive = Join-Path $T 'Thornswood Client Runtime-1.0.1.7z'
$bytes = New-Object byte[] 300000
(New-Object Random 2914).NextBytes($bytes)
[IO.File]::WriteAllBytes($archive, $bytes)
$md5 = (Get-FileHash -LiteralPath $archive -Algorithm MD5).Hash.ToLowerInvariant()

# What -Add and -Rule are given, and the plugin of the mod added.
$addJson = Join-Path $T 'add.json'
$hair = "KS_Hairdo's_Lite_NoNPCs.esp"
$ruJson = Join-Path $T 'rule.json'

if ($Part -eq 'files') {
# ---- 1 and 2: the key, the CRC and the md5, in this process -------------------------
. (Join-Path $rel 'Nexus.ps1')
$crc = Get-NexusCrc64Nvme $archive
$check = [Convert]::ToBase64String([byte[]](0xAE, 0x8B, 0x14, 0x86, 0x0A, 0x79, 0x98, 0x88))
Yes 'CRC-64/NVME of "123456789" is the published check value AE8B14860A799888, most significant byte first' ([ThornswoodCrc64Nvme]::OfBytes([Text.Encoding]::ASCII.GetBytes('123456789')) -ceq $check -and $check -ceq 'rosUhgp5mIg=')
$facts = Get-NexusArchiveFacts $archive
# One 7-Zip lookup for both revision scripts (#2969, 21 Oct): New-NexusRevision
# had its own, which took Ubuntu's 7z (no RAR) ahead of Get-SevenZip.ps1's.
$own7z = @(Get-ChildItem -LiteralPath $rel -Filter '*.ps1' | Where-Object { (Get-Content -Raw -LiteralPath $_.FullName) -match '(?m)^\s*function Find-SevenZip\b' } | ForEach-Object { $_.Name })
Yes 'Find-SevenZip is defined once, in SevenZip.ps1, for Install-NexusRevision and New-NexusRevision alike (#4424)' ($own7z.Count -eq 1 -and $own7z[0] -eq 'SevenZip.ps1')
if (-not $OnWindows -and -not $env:ProgramFiles) {
    $got7z = & (Join-Path $rel 'Get-SevenZip.ps1') -Check 6>$null
    if ($LASTEXITCODE -eq 0 -and $got7z) { Yes 'off Windows it takes Get-SevenZip.ps1''s 7zz first, whatever 7z is on PATH' ((Find-SevenZip) -eq [string]$got7z) }
    else { Skip 'off Windows it takes Get-SevenZip.ps1''s 7zz first: that 7zz is not on this machine' }
}
Yes 'the md5 is the file''s md5, in hex and in base64' ($facts.Md5Hex -eq $md5 -and [Convert]::ToBase64String([Convert]::FromBase64String($facts.Md5Base64)) -eq $facts.Md5Base64 -and (($([Convert]::FromBase64String($facts.Md5Base64)) | ForEach-Object { $_.ToString('x2') }) -join '') -eq $md5)
Yes 'while the stand-in is set the key read is its made-up one' ((Read-NexusKey) -eq $KEY)
$env:THORNSWOOD_NEXUS_STANDIN = 'http://203.0.113.5:80'
$refused = ''; try { [void](Get-NexusBase) } catch { $refused = $_.Exception.Message }
Yes 'a stand-in address that is not loopback is refused' ($refused -match 'loopback')
$env:THORNSWOOD_NEXUS_STANDIN = $base

$env:THORNSWOOD_NEXUS_STANDIN = $null; $env:LOCALAPPDATA = (Join-Path $T 'appdata')
$keyFile = Get-NexusKeyFile
Yes 'the key stays outside the launcher tree (#8334)' ($keyFile -eq (Join-Path $env:LOCALAPPDATA 'Thornswood-Release\Nexus\api-key.txt'))
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.1')
$env:THORNSWOOD_NEXUS_STANDIN = $base; $env:LOCALAPPDATA = $realAppData
# A cloud session holds no key since #2841: the stop names Nexus-Run.ps1, which runs it with the key, and One's file.
YesR 'with no key on the machine a file upload stops, naming Nexus-Run.ps1 and the file' ($r.Code -eq 1 -and $r.Out -match 'Nexus-Run\.ps1' -and $r.Out.Contains([IO.Path]::Combine('Thornswood-Release', 'Nexus', 'api-key.txt')) -and $r.Out -match 'Nothing was changed on Nexus') $r
Yes 'and asks nothing first' ((Count) -eq $n0)

$r = Run 'Set-NexusKey.ps1' @('-Check')
YesR 'Set-NexusKey.ps1 -Check says where the key is and that its account owns both mods' ($r.Code -eq 0 -and $r.Out -match 'owns 192001, Thornswood Content' -and $r.Out -match 'owns 192762, Thornswood Client Runtime' -and $r.Out -match 'THORNSWOOD_NEXUS_STANDIN_KEY') $r
$r = Run 'Set-NexusKey.ps1' @()
YesR 'and it never writes the real key file while the stand-in is set' ($r.Code -eq 1 -and $r.Out -match 'nothing was written') $r

# ---- 3: a new file version ---------------------------------------------------------
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.1', '-WhatIf')
$got = @(Since $n0)
YesR '-WhatIf reads the mod and says the upload and the version it would make' ($r.Code -eq 0 -and $r.Out -match ('POST /v3/uploads\s+\{"size_bytes":300000,"filename":"Thornswood Client Runtime-1\.0\.1\.7z","md5":"' + $md5 + '"\}') -and $r.Out -match 'POST /v3/mod-files/file-runtime/versions' -and $r.Out -match '"archive_existing_file":true' -and $r.Out -match 'which archives 1\.0\.0 \(file id 809366\)') $r
Yes '-WhatIf sends only reads' ($got.Count -ge 3 -and @(Writes $got).Count -eq 0)
Yes 'every API request carries the fixture key and both Application headers with the unnumbered script version' (
    @($got | Where-Object { $_.key -ne 'right' -or $_.appName -cne 'Thornswood' -or $_.appVersion -cne '0.0.0' }).Count -eq 0)
$p = RunProcess 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.1', '-WhatIf')
YesR 'the same -WhatIf as a pwsh of its own prints the same and ends 0 the same (#7654)' (SameRun $r $p) $p

$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', 'one point one!')
YesR 'a version Nexus refuses stops before anything is asked' ($r.Code -eq 1 -and $r.Out -match 'not a version Nexus takes' -and (Count) -eq $n0) $r
$p = RunProcess 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', 'one point one!')
YesR '  and as a pwsh of its own it stops with the same lines and the same code (#7654)' (SameRun $r $p) $p

$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.0')
YesR 'a version already on the file stops before any write' ($r.Code -eq 1 -and $r.Out -match 'already on that file, as file id 809366' -and @(Writes @(Since $n0)).Count -eq 0) $r
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192001', '-File', 'nothing of ours', '-Archive', $archive, '-Version', '1.3', '-WhatIf')
YesR 'a -File that is not the mod''s stops and lists its files' ($r.Code -eq 1 -and $r.Out -match 'no file of mod 192001 answers' -and $r.Out -match '"Thornswood Content", id file-content') $r
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192001', '-File', '809365', '-Archive', $archive, '-Version', '1.3', '-WhatIf')
YesR '-File finds the file by the file id of an old version' ($r.Code -eq 0 -and $r.Out -match 'POST /v3/mod-files/file-content/versions' -and $r.Out -match 'which archives 1\.2 \(file id 811029\)') $r
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192001', '-File', 'thornswood content', '-Archive', $archive, '-Version', '1.3', '-WhatIf')
YesR 'and by the file''s name' ($r.Code -eq 0 -and $r.Out -match 'POST /v3/mod-files/file-content/versions') $r

$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.1', '-UpdateModVersion', '-Changelog', 'Drops a script nothing loads.')
$got = @(Since $n0)
YesR 'one part: the upload makes the version and prints its file id, size and md5' ($r.Code -eq 0 -and $r.Out -match 'File id\s+812345' -and $r.Out -match 'Size\s+300000 bytes' -and $r.Out -match ('md5\s+' + $md5)) $r
$mk = @($got | Where-Object { $_.method -eq 'POST' -and $_.path -eq '/v3/uploads' }) | Select-Object -First 1
Yes 'POST /v3/uploads carries the size, the name and the md5' ($null -ne $mk -and $mk.json.md5 -eq $md5 -and $mk.json.size_bytes -eq 300000 -and $mk.json.filename -eq 'Thornswood Client Runtime-1.0.1.7z')
$put = @($got | Where-Object { $_.path -like '/s3/single/*' }) | Select-Object -First 1
Yes 'the bytes go to the storage address with no key, with Content-MD5 and Content-Disposition' ($null -ne $put -and $put.key -eq 'none' -and $put.contentMd5 -eq $facts.Md5Base64 -and $put.contentDisposition -eq 'attachment; filename="Thornswood Client Runtime-1.0.1.7z"' -and $put.length -eq 300000)
$order = @($got | Where-Object { $_.method -ne 'GET' } | ForEach-Object { $_.method + ' ' + ($_.path -replace '[0-9a-f]{8}-[0-9a-f-]{27}', 'ID') })
Yes ('the writes go in the order of the API: ' + ($order -join ', ')) (($order -join '|') -eq 'POST /v3/uploads|PUT /s3/single/ID|POST /v3/uploads/ID/finalise|POST /v3/mod-files/file-runtime/versions|POST /v3/mods/mod-192762/changelogs')
Yes 'it waits until the upload is available before making the version' (@($got | Where-Object { $_.method -eq 'GET' -and $_.path -like '/v3/uploads/*' }).Count -eq 3)
$vr = @($got | Where-Object { $_.path -eq '/v3/mod-files/file-runtime/versions' -and $_.method -eq 'POST' }) | Select-Object -First 1
$vb = if ($vr) { $vr.json } else { [pscustomobject]@{ name = ''; version = ''; file_category = ''; archive_existing_file = $false; update_mod_version = $false; allow_mod_manager_download = $false; primary_mod_manager_download = $false } }
Yes 'the version keeps the name, takes main, archives the old one, updates the mod''s version and stays the mod manager download' ($vb.name -eq 'Thornswood Client Runtime' -and $vb.version -eq '1.0.1' -and $vb.file_category -eq 'main' -and $vb.archive_existing_file -eq $true -and $vb.update_mod_version -eq $true -and $vb.allow_mod_manager_download -eq $true -and $vb.primary_mod_manager_download -eq $true)
$st = State
Yes 'the stand-in has 1.0.0 archived and the changelog' (@($st.files.'file-runtime'.versions | Where-Object { $_.version -eq '1.0.0' -and $_.category -eq 'archived' }).Count -eq 1 -and @($st.changelogs | Where-Object { $_.version -eq '1.0.1' }).Count -eq 1)

$env:THORNSWOOD_NEXUS_STANDIN_SINGLE_MAX = '100000'
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.2')
$env:THORNSWOOD_NEXUS_STANDIN_SINGLE_MAX = $null
$got = @(Since $n0)
YesR 'many parts: the version is made and its file id printed' ($r.Code -eq 0 -and $r.Out -match 'File id\s+812346' -and $r.Out -match ('md5\s+' + $md5)) $r
$mk = @($got | Where-Object { $_.path -eq '/v3/uploads/multipart' }) | Select-Object -First 1
$crc = Get-NexusCrc64Nvme $archive
Yes 'POST /v3/uploads/multipart carries the CRC-64/NVME and no md5' ($null -ne $mk -and $mk.json.crc64nvme -eq $crc -and $null -eq $mk.json.PSObject.Properties['md5'])
$parts = @($got | Where-Object { $_.path -like '/s3/part/*' })
$done = @($got | Where-Object { $_.path -like '/s3/complete/*' }) | Select-Object -First 1
Yes ('the ' + $parts.Count + ' parts and the complete go to storage with no key, and the complete goes to the address bound to the CRC, with no unsigned x-amz header') ($parts.Count -eq 5 -and @($parts | Where-Object { $_.key -ne 'none' }).Count -eq 0 -and $null -ne $done -and $done.key -eq 'none' -and $done.boundCrc -eq $crc -and $done.crc -eq '' -and $done.contentType -eq 'application/xml')

Control @{ unboundComplete = $true }
$env:THORNSWOOD_NEXUS_STANDIN_SINGLE_MAX = '100000'
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.3')
$env:THORNSWOOD_NEXUS_STANDIN_SINGLE_MAX = $null
Control @{ unboundComplete = $false }
YesR 'a complete address not bound to the CRC stops before any part is sent' ($r.Code -eq 1 -and $r.Out -match 'is not bound to the archive''s CRC-64/NVME' -and @((Since $n0) | Where-Object { $_.path -like '/s3/*' }).Count -eq 0) $r

Control @{ versionFails = $true }
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.3')
Control @{ versionFails = $false }
YesR 'a refused version stops with Nexus''s reason and says the upload is there, attached to nothing' ($r.Code -eq 1 -and $r.Out -match 'was refused: HTTP 422' -and $r.Out -match 'told to refuse this version' -and $r.Out -match 'On Nexus from this run: upload [0-9a-f-]+ is processed and available, attached to nothing') $r
Control @{ unknownState = 'quarantined' }
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.3')
Control @{ unknownState = '' }
YesR 'an upload in a state the spec does not name stops, and no version is made' ($r.Code -eq 1 -and $r.Out -match '"quarantined", which is neither created nor available' -and @((Since $n0) | Where-Object { $_.path -like '/v3/mod-files/*' -and $_.method -eq 'POST' }).Count -eq 0) $r

# Issue #4495: an upload still being processed when the wait runs out. The
# stop says the upload is on Nexus, and names -UploadId, which this script
# takes; a run with it carries on from the wait without uploading again.
Control @{ pollsUntilAvailable = 1000 }
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.3', '-WaitSeconds', '1')
Control @{ pollsUntilAvailable = 2 }
$slow = [regex]::Match($r.Out, 'Upload ([0-9a-f-]{36}) was still being processed').Groups[1].Value
YesR 'a wait that runs out stops, names -UploadId with the upload, and makes no version' ($r.Code -eq 1 -and $slow -and $r.Out.Contains('Run the same command again with -UploadId ' + $slow + ' to carry on from the wait.') -and @((Since $n0) | Where-Object { $_.path -like '/v3/mod-files/*' -and $_.method -eq 'POST' }).Count -eq 0) $r
YesR '  and says the upload is on Nexus, not that nothing was changed' ($r.Out.Contains('On Nexus from this run: upload ' + $slow + ', started and not available yet, attached to nothing.') -and $r.Out -notmatch 'Nothing was changed on Nexus') $r
Control @{ versionFails = $true }
$n0 = Count
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', '1.0.3', '-UploadId', $slow)
Control @{ versionFails = $false }
$got = @(Since $n0)
YesR '  -UploadId carries on from that wait, sends nothing again, and asks for the version from that upload' ($r.Code -eq 1 -and $r.Out.Contains('carrying on from upload ' + $slow) -and @($got | Where-Object { $_.method -eq 'POST' -and $_.path -like '/v3/uploads*' }).Count -eq 0 -and @($got | Where-Object { $_.path -like '/s3/*' }).Count -eq 0 -and @($got | Where-Object { $_.method -eq 'POST' -and $_.path -eq '/v3/mod-files/file-runtime/versions' -and $_.json.upload_id -eq $slow }).Count -eq 1) $r

# ---- 4: a description ----------------------------------------------------------------
$LINE = 'THIS MOD IS NOT MADE, GUARANTEED OR SUPPORTED BY ZENIMAX OR ITS AFFILIATES.'
function StoredOf([string]$t) { return $t.Replace('\', '&#92;').Replace("`n", "`n<br />") }
$contentWas = "[size=4][b]Description[/b][/size]`nThornswood Content is the plugin for Thornswood.`n`n[size=4][b]Installation[/b][/size]`nThe collection installs it."
$runtimeWas = "[size=4][b]Thornswood Client Runtime[/b][/size]`n`nThe runtime, in Data\Platform\Distribution.`n`n[b]What is in it[/b]`nThe server's files."
$n0 = Count
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192001,192762', '-AddLine', $LINE, '-WhatIf')
YesR '-WhatIf shows where the line goes on both pages and sends no edit' ($r.Code -eq 0 -and ([regex]::Matches($r.Out, '2  THIS MOD IS NOT MADE')).Count -eq 2 -and @(Writes @(Since $n0)).Count -eq 0) $r
$n0 = Count
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192001,192762', '-AddLine', $LINE)
$got = @(Since $n0)
$patches = @($got | Where-Object { $_.method -eq 'PATCH' })
$wantC = "[size=4][b]Description[/b][/size]`n$LINE`n`nThornswood Content is the plugin for Thornswood.`n`n[size=4][b]Installation[/b][/size]`nThe collection installs it."
$wantR = "[size=4][b]Thornswood Client Runtime[/b][/size]`n$LINE`n`nThe runtime, in Data\Platform\Distribution.`n`n[b]What is in it[/b]`nThe server's files."
YesR 'the line goes under each heading as its own paragraph, and each page is read back' ($r.Code -eq 0 -and $patches.Count -eq 2 -and $patches[0].path -eq '/v3/mods/mod-192001' -and $patches[0].json.description -ceq $wantC -and $patches[1].json.description -ceq $wantR -and ([regex]::Matches($r.Out, 'Nexus kept exactly what was sent')).Count -eq 2) $r
$st = State
Yes 'the stand-in keeps both in the stored form' ($st.mods.'192001'.description -ceq (StoredOf $wantC) -and $st.mods.'192762'.description -ceq (StoredOf $wantR))
$kept = @(Get-ChildItem -LiteralPath (Join-Path $T 'scratch\nexus-description') -Filter '192762-*-before.txt' -ErrorAction SilentlyContinue)
Yes 'the description as it was is kept in the scratch folder, as the editor holds it' ($kept.Count -eq 1 -and [IO.File]::ReadAllText($kept[0].FullName) -ceq $runtimeWas)
$n0 = Count
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192001', '-AddLine', $LINE)
YesR 'a second run finds the line there and leaves the page' ($r.Code -eq 0 -and $r.Out -match 'already has the line' -and @((Since $n0) | Where-Object { $_.method -eq 'PATCH' }).Count -eq 0) $r
$n0 = Count
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192762', '-AddLine', 'Use <b> here')
YesR 'text with a < is refused before anything is asked' ($r.Code -eq 1 -and $r.Out -match 'has <' -and (Count) -eq $n0) $r
Control @{ setStored = @{ mod = '192762'; stored = (StoredOf $wantR) + "`n<br />Fish &amp; chips" } }
$n0 = Count
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192762', '-AddLine', 'Another line.')
YesR 'a page with an & this has not seen stored is refused, with no edit' ($r.Code -eq 1 -and $r.Out -match 'cannot be sure of sending it back unchanged' -and @((Since $n0) | Where-Object { $_.method -eq 'PATCH' }).Count -eq 0) $r
Control @{ setStored = @{ mod = '192762'; stored = (StoredOf $wantR) } }
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192762', '-From', $kept[0].FullName)
YesR '-From puts a page back from the file kept before the edit, and reads it back as it was' ($r.Code -eq 0 -and $kept.Count -eq 1 -and (State).mods.'192762'.description -ceq (StoredOf $runtimeWas)) $r
Control @{ storeOdd = $true }
$r = Run 'Set-NexusDescription.ps1' @('-Mod', '192762', '-AddLine', $LINE)
Control @{ storeOdd = $false }
YesR 'when Nexus keeps something other than what was sent the run stops with the command that puts it back' ($r.Code -eq 1 -and $r.Out -match 'Nexus kept something other than what was sent' -and $r.Out -match 'Set-NexusDescription\.ps1 -Mod 192762 -From ".+-before\.txt"' -and $r.Out -match 'On Nexus from this run: mod 192762 description edited') $r

# ---- 5: a collection revision -----------------------------------------------------
# What nexus-collection.js says, as the lines it wrote. Node writes UTF-8, and
# The mapping against the payload Vortex's toV3CollectionPayload makes of it.
$sw = Join-Path $T 'swap-runtime.json'
Put $sw ('[{"modId":"192762","fileId":"812346","version":"1.0.2","md5":"' + $md5 + '","fileSize":300000,"logicalFilename":"Thornswood Client Runtime"}]')
$o1 = Join-Path $T 'map-collection.json'; $o2 = Join-Path $T 'map-payload.json'
$said = NodeSaid $js $cj $sw $o1 $o2
Yes 'nexus-collection.js moves the runtime entry and reports its changed archive fields' ($LASTEXITCODE -eq 0 -and (@($said | Select-Object -First 4) -join '|') -eq ('Thornswood Client Runtime' + "`t" + 'version' + "`t" + '1.0.0' + "`t" + '1.0.2|Thornswood Client Runtime' + "`t" + 'source.fileId' + "`t" + '809366' + "`t" + '812346|Thornswood Client Runtime' + "`t" + 'source.md5' + "`t" + 'c515679068f6563750b1ca1f9260031f' + "`t" + $md5 + '|Thornswood Client Runtime' + "`t" + 'source.fileSize' + "`t" + '148896610' + "`t" + '300000'))
$tagLine = @($said)[-1] -split "`t"
Yes 'the moved runtime gets a fresh tag, reported as its fifth change' (@($said).Count -eq 5 -and $tagLine.Count -eq 4 -and $tagLine[1] -ceq 'source.tag' -and $tagLine[2] -ceq 'Km2wtoJLmxn' -and $tagLine[3] -cmatch '^[A-Za-z0-9_-]{10}$' -and $tagLine[3] -cne $tagLine[2])
$wantPayload = '{"adult_content":false,"collection_manifest":{"info":{"author":"EvilPatrick06","author_url":null,"name":"Thornswood","description":null,"summary":null,"domain_name":"skyrimspecialedition","game_versions":["1.6.1170.0"]},"mods":[' +
    '{"name":"Thornswood Content","version":"1.2","optional":false,"domain_name":"skyrimspecialedition","source":{"type":"nexus","mod_id":"192001","file_id":"811029","md5":"ee881bf2a869d0810113a82ca1405445","file_size":null,"update_policy":"exact","logical_filename":"Thornswood Content","file_expression":null,"url":null,"adult_content":null},"author":"EvilPatrick06"},' +
    '{"name":"Thornswood Client Runtime","version":"1.0.2","optional":false,"domain_name":"skyrimspecialedition","source":{"type":"nexus","mod_id":"192762","file_id":"812346","md5":"' + $md5 + '","file_size":null,"update_policy":"exact","logical_filename":"Thornswood Client Runtime","file_expression":null,"url":null,"adult_content":null},"author":"EvilPatrick06"},' +
    '{"name":"A Fishing Mod, ' + $E + 'dition","version":"1.0.0","optional":false,"domain_name":"skyrimspecialedition","source":{"type":"nexus","mod_id":"47618","file_id":"191234","md5":"fa1fe7613d21ab5826d4a3a3b258f14a","file_size":null,"update_policy":"exact","logical_filename":"Fishing In Skyrim","file_expression":null,"url":null,"adult_content":null},"author":"Someone"},' +
    '{"name":"A Hashed Mod","version":"2.0","optional":true,"domain_name":"skyrimspecialedition","source":{"type":"nexus","mod_id":"1111","file_id":"2222","md5":"00000000000000000000000000000001","file_size":null,"update_policy":"exact","logical_filename":"Hashed","file_expression":null,"url":null,"adult_content":null},"author":"Someone"}' +
    ']},"collection_schema_id":1}'
Yes 'the collection_data is Vortex''s mapping: empty strings to null, ids as strings, file_size dropped by filterInfo, schema 1' ((Test-Path -LiteralPath $o2) -and ([IO.File]::ReadAllText($o2, [Text.Encoding]::UTF8)) -ceq $wantPayload)
& $node.Source -e "const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),t=fs.readFileSync(process.argv[2],'utf8'),b=JSON.parse(t);const layout=t===JSON.stringify(b,undefined,2);const r=b.mods[1];r.version='1.0.0';r.source.fileId=809366;r.source.md5='c515679068f6563750b1ca1f9260031f';r.source.fileSize=148896610;r.source.tag=a.mods[1].source.tag;process.exitCode=layout&&JSON.stringify(a)===JSON.stringify(b)?0:1" $cj $o1
Yes 'and the rest of collection.json is as it was, in the layout Vortex writes' ($LASTEXITCODE -eq 0)
Put $sw ('[{"modId":"1111","fileId":"999","version":"9","md5":"' + $md5 + '","fileSize":1,"logicalFilename":"x"}]')
$null = & $node.Source $js $cj $sw (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>$null
Yes 'an entry with hashes is refused, and nothing is written' ($LASTEXITCODE -eq 1 -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))

# Issue #2793: Thornswood Content moved to a file whose plugin is not the one
# its patch was made for. The patch stays only where the new archive holds the
# same file, and the mod rule that names 1.2 by its archive is moved with it.
$tcExpr = 'Thornswood Content 192001 1.3 2026-10-27T15-00Z Tok812399'
function TcSwap([string]$crcs, [string]$drop, [string]$expr = $tcExpr) {
    $x = if ($expr) { ',"fileExpression":"' + $expr + '"' } else { '' }
    $c = if ($crcs) { ',"patchCrcs":' + $crcs } else { '' }
    $d = if ($drop) { ',"dropPatches":' + $drop } else { '' }
    return '[{"modId":"192001","fileId":"812399","version":"1.3","md5":"' + $md5 + '","fileSize":1,"logicalFilename":"Thornswood Content"' + $x + $c + $d + '}]'
}
$o1 = Join-Path $T 'tc-collection.json'; $o2 = Join-Path $T 'tc-payload.json'
Put $sw (TcSwap '{"Thornswood-Content.esp":"0A1B2C3D"}' '["thornswood-content.esp"]')
$said = NodeSaid $js $cj $sw $o1 $o2
$want = @("patches.Thornswood-Content.esp`t023593E0`tdropped", "modRules[0].reference.fileMD5`tee881bf2a869d0810113a82ca1405445`t$md5",
    "modRules[0].reference.fileExpression`tThornswood Content 192001 1.2 2026-09-26T22-15Z EwgfAezil`t$tcExpr", "modRules[0].reference.versionMatch`t1.2.0`t1.3.0",
    "version`t1.2`t1.3", "source.fileId`t811029`t812399", "source.md5`tee881bf2a869d0810113a82ca1405445`t$md5", "source.fileSize`t660022`t1") | ForEach-Object { "Thornswood Content`t" + $_ }
Yes 'a dropped patch goes, and its ordering rule gets the changed archive fields' ($LASTEXITCODE -eq 0 -and @($said).Count -eq $want.Count + 1 -and (@($said | Select-Object -First $want.Count) -join '|') -eq ($want -join '|'))
$tagLine = @($said)[-1] -split "`t"
Yes 'the moved content archive also reports a fresh reference tag' ($tagLine.Count -eq 4 -and $tagLine[1] -ceq 'source.tag' -and $tagLine[2] -ceq 'QXsOYonzPMT' -and $tagLine[3] -cmatch '^[A-Za-z0-9_-]{10}$' -and $tagLine[3] -cne $tagLine[2])
& $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const c=b.mods[0],r=b.modRules[0];if('patches' in c){process.exitCode=2;return};if(JSON.stringify(r.source)!==JSON.stringify(a.modRules[0].source)){process.exitCode=3;return};c.patches=a.mods[0].patches;c.version='1.2';c.source.tag=a.mods[0].source.tag;Object.assign(c.source,{fileId:811029,md5:'ee881bf2a869d0810113a82ca1405445',fileSize:660022});const k=Object.keys(c);k.splice(k.indexOf('patches'),1);k.splice(k.indexOf('source')+1,0,'patches');const o={};for(const x of k)o[x]=c[x];b.mods[0]=o;Object.assign(r.reference,{fileExpression:'Thornswood Content 192001 1.2 2026-09-26T22-15Z EwgfAezil',fileMD5:'ee881bf2a869d0810113a82ca1405445',versionMatch:'1.2.0'});process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cj $o1
Yes 'and nothing else in collection.json changes' ($LASTEXITCODE -eq 0)
Put $sw (TcSwap '{"Thornswood-Content.esp":"023593e0"}' '')
$said = NodeSaid $js $cj $sw $o1 $o2
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));process.exitCode=b.mods[0].patches['Thornswood-Content.esp']==='023593E0'&&b.modRules[0].reference.versionMatch==='1.3.0'?0:1" $o1
Yes 'a patch whose file the new archive holds unchanged stays, with no line for it' ($LASTEXITCODE -eq 0 -and -not (@($said) -match '^Thornswood Content	patches'))
foreach ($case in @(
        @((TcSwap '' ''), 'a patched entry whose new archive the swap does not describe', 'does not say what the new archive holds there'),
        @((TcSwap '{"Thornswood-Content.esp":"0A1B2C3D"}' ''), 'a patch made for another file than the new archive holds', 'with CRC-32 0A1B2C3D, so the patch would not apply\. Drop it .*-DropPatch 192001:Thornswood-Content\.esp'),
        @((TcSwap '{"Thornswood-Content.esp":null}' ''), 'a patch for a file the new archive does not have', 'the new archive has no Thornswood-Content\.esp'),
        @((TcSwap '{"Thornswood-Content.esp":"0A1B2C3D"}' '["Other.esp"]'), 'dropping a patch the entry does not have', 'has no patch for Other\.esp to drop'),
        @((TcSwap '{"Thornswood-Content.esp":"0A1B2C3D"}' '["Thornswood-Content.esp"]' ''), 'a rule that names the entry by its file name, with no new file name', 'by its file name on Nexus, and the swap gives no fileExpression'))) {
    Put $sw $case[0]
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $err = (& $node.Source $js $cj $sw (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
    Yes ('a swap of ' + $case[1] + ' is refused, saying so, and nothing is written') ($LASTEXITCODE -eq 1 -and $err -match $case[2] -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}
# A rule that matches a version range, which cannot be worked out for the new one.
$cjRange = Join-Path $T 'range-collection.json'
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));b.modRules[0].source.versionMatch='>=1.0.0';fs.writeFileSync(process.argv[2],JSON.stringify(b,undefined,2))" $cj $cjRange
Put $sw ('[{"modId":"47618","fileId":"999","version":"9","md5":"' + $md5 + '","fileSize":1,"logicalFilename":"Fishing In Skyrim"}]')
Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
$err = (& $node.Source $js $cjRange $sw (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
Yes 'a rule that matches the moved entry by a version range is refused, and nothing is written' ($LASTEXITCODE -eq 1 -and $err -match 'by the version ">=1\.0\.0"' -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
$said = NodeSaid $js $cj $sw $o1 $o2
Yes 'and one that matches it by its own version moves to the new one' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -match ('modRules\[0\]\.source\.fileMD5\tfa1fe7613d21ab5826d4a3a3b258f14a\t' + $md5) -and (@($said) -join '|') -match 'modRules\[0\]\.source\.versionMatch\t1\.0\.0\t9\.0\.0')

# Issue #4200: a rule moves only when it names the moved entry. Here the
# runtime and another mod both have the file name "Main File" on Nexus; a
# rule naming the other mod by its md5 stays as it is, and one naming the
# runtime by its md5 moves.
$cjMain = Join-Path $T 'main-file-collection.json'
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.mods[1].source.logicalFilename='Main File';c.mods.push({name:'Another Mod',version:'1.0.0',optional:false,domainName:'skyrimspecialedition',source:{type:'nexus',modId:5050,fileId:5051,md5:'00000000000000000000000000000005',fileSize:10,logicalFilename:'Main File',updatePolicy:'exact',tag:'otherTag123'},author:'Someone',details:{category:'Gameplay',type:''},phase:0});const fish={fileMD5:'fa1fe7613d21ab5826d4a3a3b258f14a',logicalFileName:'Fishing In Skyrim',versionMatch:'1.0.0'};c.modRules.push({type:'after',reference:{fileMD5:'00000000000000000000000000000005',logicalFileName:'Main File',versionMatch:'1.0.0'},source:fish});c.modRules.push({type:'after',reference:{fileMD5:'c515679068f6563750b1ca1f9260031f',logicalFileName:'Main File',versionMatch:'1.0.0'},source:fish});fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjMain
Put $sw ('[{"modId":"192762","fileId":"812346","version":"1.0.2","md5":"' + $md5 + '","fileSize":300000,"logicalFilename":"Main File"}]')
$o1 = Join-Path $T 'main-file-out.json'
$said = NodeSaid $js $cjMain $sw $o1 (Join-Path $T 'main-file-payload.json')
& $node.Source -e "const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));process.exitCode=JSON.stringify(b.modRules[1])===JSON.stringify(a.modRules[1])&&b.modRules[2].reference.fileMD5===process.argv[3]&&b.modRules[2].reference.versionMatch==='1.0.2'?0:1" $cjMain $o1 $md5
Yes '#4200 a rule naming another mod by its md5 stays, though it shares the moved entry''s file name, and one naming the moved entry moves' ($LASTEXITCODE -eq 0 -and -not ((@($said) -join '|') -match 'modRules\[1\]') -and (@($said) -join '|') -match 'modRules\[2\]\.reference\.fileMD5')
# Issue #4200: a swap onto a file id another entry already installs.
Put $sw ('[{"modId":"192762","fileId":"191234","version":"1.0.2","md5":"' + $md5 + '","fileSize":300000,"logicalFilename":"Thornswood Client Runtime"}]')
Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
$err = (& $node.Source $js $cj $sw (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
Yes '#4200 a swap onto a file id another entry of the revision installs is refused, saying so, and nothing is written' ($LASTEXITCODE -eq 1 -and $err -match 'file 191234 is already in this revision, as A Fishing Mod' -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))

# Issue #2969: a mod the revision does not carry yet, added the way Vortex
# writes one it put in with its basic installer.
function AddSpec([string]$fileId, [string]$plugin, [string]$after) {
    $p = if ($plugin) { ',"plugins":[{"name":' + (ConvertTo-Json $plugin) + ',"after":[' + (ConvertTo-Json $after) + ']}]' } else { '' }
    return '{"add":true,"modId":"1932","fileId":"' + $fileId + '","version":"1.3","md5":"' + $md5 + '","fileSize":52221104,"logicalFilename":"KS Hairdos Lite SE NoNPCs","name":"KS Hairdos Lite SE NoNPCs","author":"Brataccas","category":"Body, Face, and Hair","tag":"hairTag1234"' + $p + '}'
}
Put $addJson ('[' + (AddSpec '8662' $hair 'Dragonborn.esm') + ',' + (AddSpec '809224' 'cheddars_mashups.esl' 'Dragonborn.esm') + ']')
$o1 = Join-Path $T 'add-collection.json'; $o2 = Join-Path $T 'add-payload.json'
$said = NodeSaid $js $cj $addJson $o1 $o2
Yes 'nexus-collection.js adds two mods and their plugins, and says each' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ('KS Hairdos Lite SE NoNPCs' + "`tadded`t`tfile 8662|" + $hair + "`tplugin`t`tafter Dragonborn.esm|KS Hairdos Lite SE NoNPCs`tadded`t`tfile 809224|cheddars_mashups.esl`tplugin`t`tafter Dragonborn.esm"))
& $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const e=b.mods[4];const want={name:'KS Hairdos Lite SE NoNPCs',version:'1.3',optional:false,domainName:'skyrimspecialedition',source:{type:'nexus',modId:1932,fileId:8662,md5:process.argv[3],fileSize:52221104,logicalFilename:'KS Hairdos Lite SE NoNPCs',updatePolicy:'exact',tag:'hairTag1234'},author:'Brataccas',details:{category:'Body, Face, and Hair',type:''},phase:0};if(JSON.stringify(e)!==JSON.stringify(want)){process.exitCode=2;return};if(JSON.stringify(b.plugins)!==JSON.stringify([{name:'cheddars_mashups.esl',enabled:true},{name:process.argv[4],enabled:true}])){process.exitCode=3;return};if(JSON.stringify(b.pluginRules.plugins)!==JSON.stringify([{name:process.argv[4].toLowerCase(),after:['dragonborn.esm']},{name:'cheddars_mashups.esl',after:['dragonborn.esm']}])){process.exitCode=4;return};b.mods.splice(4,2);b.plugins=[];b.pluginRules.plugins=[];process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cj $o1 $md5 $hair
Yes 'the entry is written as Vortex writes a basic install, each plugin goes on the end switched on, and its rule is lower case; nothing else changes' ($LASTEXITCODE -eq 0)
foreach ($case in @(
        @((AddSpec '8662' $hair 'Nowhere.esp'), 'a plugin to load after one the list does not name'),
        @((AddSpec '809366' $hair 'Dragonborn.esm'), 'a file the revision already carries'),
        @(((AddSpec '8662' $hair 'Dragonborn.esm') + ',' + (AddSpec '8663' $hair 'Dragonborn.esm')), 'a plugin the list already names'),
        @((AddSpec '8662' $hair ''), 'a plugin with nothing to load after'))) {
    Put $addJson ('[' + $case[0] + ']')
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $null = & $node.Source $js $cj $addJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>$null
    Yes ('adding ' + $case[1] + ' is refused, and nothing is written') ($LASTEXITCODE -eq 1 -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}
# Issue #4200: one mod with two plugins whose names differ only in case.
Put $addJson ('[' + (AddSpec '8662' 'Hair.esp' 'Dragonborn.esm').Replace(']}]}', ']},{"name":"hair.esp","after":["Dragonborn.esm"]}]}') + ']')
Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
$err = (& $node.Source $js $cj $addJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
Yes '#4200 one mod adding two plugins whose names differ only in case is refused, saying so, and nothing is written' ($LASTEXITCODE -eq 1 -and $err -match 'names hair\.esp twice' -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))

# #4603: revision 6 installs RaceMenuMorphsCBBE.esp off its list, and the
# record (checked by Check-CollectionRecord.ps1) lets a new plugin load after
# it. The publish of 2 Nov stopped here, as the drafter knew only the list.
Put $addJson ('[' + (AddSpec '8662' $hair 'RaceMenuMorphsCBBE.esp') + ']')
$err = (& $node.Source $js $cj $addJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
Yes 'a plugin to load after one installed off the list, with no "unlisted", is refused, saying so' ($LASTEXITCODE -eq 1 -and $err -match 'after RaceMenuMorphsCBBE\.esp, which the plugin list does not name and the revision does not install off its list')
Put $addJson ('[{"unlisted":["CBBE.esp","RaceMenuMorphsCBBE.esp"]},' + (AddSpec '8662' $hair 'RaceMenuMorphsCBBE.esp') + ']')
$o1 = Join-Path $T 'unlisted-collection.json'; $o2 = Join-Path $T 'unlisted-payload.json'
$said = NodeSaid $js $cj $addJson $o1 $o2
Yes 'with "unlisted" naming it, the plugin is added and says it' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ('KS Hairdos Lite SE NoNPCs' + "`tadded`t`tfile 8662|" + $hair + "`tplugin`t`tafter RaceMenuMorphsCBBE.esp"))
& $node.Source -e "(()=>{const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));if(JSON.stringify(b.plugins)!==JSON.stringify([{name:process.argv[2],enabled:true}])){process.exitCode=2;return};if(JSON.stringify(b.pluginRules.plugins)!==JSON.stringify([{name:process.argv[2].toLowerCase(),after:['racemenumorphscbbe.esp']}])){process.exitCode=3;return};process.exitCode=0})()" $o1 $hair
Yes 'and only the new plugin goes on the list: the rule names the one off it, which stays off' ($LASTEXITCODE -eq 0)
foreach ($case in @(
        @('[{"unlisted":["RaceMenuMorphsCBBE.esp"]}]', 'with nothing else to do', 'There are no swaps'),
        @(('[{"unlisted":"RaceMenuMorphsCBBE.esp"},' + (AddSpec '8662' $hair 'RaceMenuMorphsCBBE.esp') + ']'), 'that is not a list', 'is not a list of plugin names'),
        @(('[{"unlisted":["Notes.txt"]},' + (AddSpec '8662' $hair 'RaceMenuMorphsCBBE.esp') + ']'), 'naming something that is not a plugin', 'which is not a plugin name'))) {
    Put $addJson $case[0]
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $err = (& $node.Source $js $cj $addJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
    Yes ('an "unlisted" ' + $case[1] + ' is refused, saying so, and nothing is written') ($LASTEXITCODE -eq 1 -and $err -match $case[2] -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}

# Issue #2979: a binary patch on the entry that installs a plugin, recorded
# the way Vortex records one: the file's path in the mod and the CRC-32 of the
# archive's copy, after the entry's source.
Test-CollectionPatchOutput
$o1 = $patchCollection; $o2 = $patchPayload
& $node.Source -e "(()=>{const fs=require('fs');const m=require(process.argv[4]);const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const f=b.mods[2],c=b.mods[0];if(Object.keys(f).join()!=='name,version,optional,domainName,source,hashes,patches,author,details,phase'||Object.keys(c).join()!=='name,version,optional,domainName,source,hashes,patches,author,details,phase'){process.exitCode=2;return};if(Object.keys(f.patches).join()!=='FishingInSkyrim.esp'||f.patches['FishingInSkyrim.esp']!=='0A1B2C3D'){process.exitCode=3;return};if(Object.keys(c.patches).join()!=='Thornswood-Content.esp,Second.esp'||c.patches['Second.esp']!=='DEADBEEF'){process.exitCode=4;return};const pay=fs.readFileSync(process.argv[3],'utf8');delete f.patches;delete f.hashes;delete c.hashes;delete c.patches['Second.esp'];if(f.source.tag===a.mods[2].source.tag||c.source.tag===a.mods[0].source.tag){process.exitCode=5;return};f.source.tag=a.mods[2].source.tag;c.source.tag=a.mods[0].source.tag;process.exitCode=JSON.stringify(a)===JSON.stringify(b)&&pay===JSON.stringify(m.payloadOf(a))?0:1})()" $cj $o1 $o2 $js
Yes 'hashes goes after the source and patches after hashes as Vortex writes them, the payload does not change, and nothing else does but the two fresh tags' ($LASTEXITCODE -eq 0)
foreach ($case in @(
        @('{"patch":true,"fileId":"811029","path":"thornswood-content.esp","crc":"0A1B2C3D"}', 'a file the entry already patches'),
        @('{"patch":true,"fileId":"5555","path":"x.esp","crc":"0A1B2C3D"}', 'a file no entry installs'),
        @('{"patch":true,"fileId":"191234","path":"x.esp","crc":"0a1b2c3d"}', 'a CRC-32 that is not upper case hex'),
        @('{"patch":true,"fileId":"191234","path":"FishingInSkyrim.esp","crc":"0A1B2C3D"}', 'an entry with no list of the files it installs (#6888)'),
        @(('{"replicate":true,"modId":"47618","fileId":"191234","hashes":[{"path":"Other.esp","md5":"' + ('1' * 32) + '"}]},{"patch":true,"fileId":"191234","path":"FishingInSkyrim.esp","crc":"0A1B2C3D"}'), 'a file the entry''s list does not name'))) {
    Put $ptJson ('[' + $case[0] + ']')
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $null = & $node.Source $js $cj $ptJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>$null
    Yes ('a patch for ' + $case[1] + ' is refused, and nothing is written') ($LASTEXITCODE -eq 1 -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}

# 27 Oct: revision 5 gave cheddars_mashups.esl, which the game loads as a
# master, a rule after plugins that are not, and LOOT reported each as a
# cyclic interaction. A rule entry replaces a plugin's rule and moves it in
# the list to straight after the last plugin it names.
$cjRule = Join-Path $T 'rule-collection.json'
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));b.plugins=['Water for ENB.esm','RaceCompatibility.esm','Immersive Weapons.esp','cheddars_mashups.esl'].map(n=>({name:n,enabled:true}));b.pluginRules.plugins=[{name:'immersive weapons.esp',after:['racecompatibility.esm']},{name:'cheddars_mashups.esl',after:['immersive weapons.esp']}];fs.writeFileSync(process.argv[2],JSON.stringify(b,undefined,2))" $cj $cjRule
Put $ruJson '[{"rule":true,"name":"cheddars_mashups.esl","after":["RaceCompatibility.esm"]}]'
$o1 = Join-Path $T 'rule-out.json'; $o2 = Join-Path $T 'rule-payload.json'
$said = NodeSaid $js $cjRule $ruJson $o1 $o2
Yes 'nexus-collection.js replaces a plugin''s rule and says what it was and is' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ("cheddars_mashups.esl`trule`tafter immersive weapons.esp`tafter racecompatibility.esm"))
& $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));if(b.plugins.map(p=>p.name).join('|')!=='Water for ENB.esm|RaceCompatibility.esm|cheddars_mashups.esl|Immersive Weapons.esp'){process.exitCode=2;return};if(JSON.stringify(b.pluginRules.plugins)!==JSON.stringify([{name:'immersive weapons.esp',after:['racecompatibility.esm']},{name:'cheddars_mashups.esl',after:['racecompatibility.esm']}])){process.exitCode=3;return};a.plugins=b.plugins;a.pluginRules=b.pluginRules;process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cjRule $o1
Yes 'the plugin moves to straight after the plugin its rule names, the rule is lower case, and nothing else changes' ($LASTEXITCODE -eq 0)
foreach ($case in @(
        @('{"rule":true,"name":"Nowhere.esl","after":["RaceCompatibility.esm"]}', 'a plugin the list does not name', 'does not name Nowhere\.esl'),
        @('{"rule":true,"name":"cheddars_mashups.esl","after":["Nowhere.esp"]}', 'a plugin to load after one the list does not name', 'after Nowhere\.esp, which the plugin list does not name'),
        @('{"rule":true,"name":"cheddars_mashups.esl","after":["immersive weapons.esp"]}', 'the rule the plugin has already', 'already loads after'),
        @('{"rule":true,"name":"cheddars_mashups.esl","after":["cheddars_mashups.esl"]}', 'a plugin to load after itself', 'after itself'),
        @('{"rule":true,"name":"cheddars_mashups.esl","after":[]}', 'a rule with nothing to load after', 'says nothing to load after'))) {
    Put $ruJson ('[' + $case[0] + ']')
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $err = (& $node.Source $js $cjRule $ruJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
    Yes ('a rule for ' + $case[1] + ' is refused, saying so, and nothing is written') ($LASTEXITCODE -eq 1 -and $err -match $case[2] -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}
# A rule may name a plugin installed off the list, as revision 6's
# CommonClothes.esp names RaceMenuMorphsCBBE.esp; the plugin's place in the
# list comes from the plugins of the list it names.
Put $ruJson '[{"unlisted":["RaceMenuMorphsCBBE.esp"]},{"rule":true,"name":"cheddars_mashups.esl","after":["RaceCompatibility.esm","RaceMenuMorphsCBBE.esp"]}]'
$o1 = Join-Path $T 'rule-unlisted-out.json'
$said = NodeSaid $js $cjRule $ruJson $o1 (Join-Path $T 'rule-unlisted-payload.json')
& $node.Source -e "(()=>{const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));if(b.plugins.map(p=>p.name).join('|')!=='Water for ENB.esm|RaceCompatibility.esm|cheddars_mashups.esl|Immersive Weapons.esp'){process.exitCode=2;return};process.exitCode=JSON.stringify(b.pluginRules.plugins[1])===JSON.stringify({name:'cheddars_mashups.esl',after:['racecompatibility.esm','racemenumorphscbbe.esp']})?0:3})()" $o1
Yes 'a rule may name a plugin "unlisted" gives, and the plugin is placed by the ones of the list' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ("cheddars_mashups.esl`trule`tafter immersive weapons.esp`tafter racecompatibility.esm, racemenumorphscbbe.esp"))
Put $ruJson '[{"unlisted":["Immersive Weapons.esp"]},{"rule":true,"name":"cheddars_mashups.esl","after":["RaceCompatibility.esm"]}]'
Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
$err = (& $node.Source $js $cjRule $ruJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
Yes 'an "unlisted" plugin the list has is refused, saying so, and nothing is written' ($LASTEXITCODE -eq 1 -and $err -match 'which the plugin list has, so it is not installed off the list' -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
# #6090: a plugin installed off the list may be given a rule itself, as
# revision 9's CBBE.esp is (#4728). It has no place in the list to move to,
# so the list stays as it was and only the rule changes.
Put $ruJson '[{"unlisted":["CBBE.esp"]},{"rule":true,"name":"CBBE.esp","after":["RaceCompatibility.esm"]}]'
$o1 = Join-Path $T 'rule-off-list-out.json'
Remove-Item -LiteralPath $o1 -ErrorAction SilentlyContinue
$said = NodeSaid $js $cjRule $ruJson $o1 (Join-Path $T 'rule-off-list-payload.json')
$code = $LASTEXITCODE
$ok = $false
if ($code -eq 0 -and (Test-Path -LiteralPath $o1)) {
    & $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));if(JSON.stringify(b.plugins)!==JSON.stringify(a.plugins)){process.exitCode=2;return};if(JSON.stringify(b.pluginRules.plugins)!==JSON.stringify(a.pluginRules.plugins.concat([{name:'cbbe.esp',after:['racecompatibility.esm']}]))){process.exitCode=3;return};a.pluginRules=b.pluginRules;process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cjRule $o1
    $ok = ($LASTEXITCODE -eq 0)
}
Yes '#6090 a plugin "unlisted" gives may be given a rule, the list stays as it was, and only the rule is added' ($code -eq 0 -and $ok -and (@($said) -join '|') -eq ("CBBE.esp`trule`tafter `tafter racecompatibility.esm"))

# Issue #3649: a mod taken out, with the plugins its hashes put in Data.
# Since #4191 each one carries its file name on Nexus, as New-NexusRevision.ps1
# reads it from the v1 file record, and the plugins' masters come with it.
$hashedExpr = 'Hashed 1111 2.0 2026-01-01T00-00Z Tok2222'
function RmSpec([string]$id, [string]$expr = $hashedExpr, [string]$masters = '') {
    $x = if ($expr) { ',"fileExpression":' + (ConvertTo-Json $expr) } else { '' }
    $m = if ($masters) { ',{"masters":' + $masters + '}' } else { '' }
    return '[{"remove":true,"modId":"' + $id + '"' + $x + '}' + $m + ']'
}
$rmJson = Join-Path $T 'remove.json'
Put $rmJson (RmSpec '1111')
$o1 = Join-Path $T 'remove-collection.json'; $o2 = Join-Path $T 'remove-payload.json'
$said = NodeSaid $js $cj $rmJson $o1 $o2
& $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));if(b.mods.some(m=>m.source.modId===1111)){process.exitCode=2;return};a.mods=a.mods.filter(m=>m.source.modId!==1111);process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cj $o1
Yes 'nexus-collection.js takes the hashed mod out, says so, and changes nothing else' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ("A Hashed Mod`tremoved`t`tfile 2222"))
$cjp = Join-Path $T 'remove-plugins.json'
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.plugins=[{name:'A.esp',enabled:true},{name:'b.esp',enabled:true}];fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjp
Put $rmJson (RmSpec '1111' $hashedExpr '{"b.esp":["Skyrim.esm"]}')
$said = NodeSaid $js $cjp $rmJson $o1 $o2
& $node.Source -e "const b=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.exitCode=JSON.stringify(b.plugins)===JSON.stringify([{name:'b.esp',enabled:true}])?0:1" $o1
Yes 'its plugin comes off the plugin list whatever its case, and the rest stay' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ("A Hashed Mod`tremoved`t`tfile 2222|A.esp`tplugin`t`tremoved"))
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.plugins=[{name:'a.esp',enabled:true},{name:'b.esp',enabled:true}];c.pluginRules.plugins=[{name:'b.esp',after:['a.esp']}];fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjp
Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
$null = & $node.Source $js $cjp $rmJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>$null
Yes 'taking out a mod whose plugin a plugin rule names is refused, and nothing is written' ($LASTEXITCODE -eq 1 -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.mods[2].hashes=[{path:'Fishing.esp',md5:'x'}];fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjp
foreach ($case in @(
        @($cj, '192001', 'patches'),
        @($cj, '192762', 'no file hashes'),
        @($cjp, '47618', 'a mod rule naming it'),
        @($cj, '5555', 'no entry'))) {
    Put $rmJson (RmSpec $case[1] ('File of ' + $case[1]) '{"b.esp":["Skyrim.esm"]}')
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $null = & $node.Source $js $case[0] $rmJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>$null
    Yes ('taking out a mod with ' + $case[2] + ' is refused, and nothing is written') ($LASTEXITCODE -eq 1 -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}

# Issue #4191, the three things -Remove did not look at. The mod's plugin
# another entry still brings (Immersive Armors and its Script Free and
# Skypatched file both bring the Hothtrooper44 plugins), a plugin left in the
# revision that has it as a master, and a mod rule that names it by its file
# name on Nexus alone.
$cjs = Join-Path $T 'remove-shared.json'
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.mods.push({name:'A Script Free Mod',version:'1.0',optional:false,domainName:'skyrimspecialedition',source:{type:'nexus',modId:3333,fileId:4444,md5:'00000000000000000000000000000003',fileSize:10,logicalFilename:'Script Free',updatePolicy:'exact',tag:'yyy'},hashes:[{path:'A.esp',md5:'00000000000000000000000000000004'}],author:'Someone',details:{category:'Gameplay',type:''},phase:1});c.plugins=[{name:'A.esp',enabled:true},{name:'b.esp',enabled:true}];fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjs
Put $rmJson (RmSpec '1111' $hashedExpr '{"b.esp":["Skyrim.esm","A.esp"]}')
$said = NodeSaid $js $cjs $rmJson $o1 $o2
& $node.Source -e "const b=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.exitCode=JSON.stringify(b.plugins)===JSON.stringify([{name:'A.esp',enabled:true},{name:'b.esp',enabled:true}])&&!b.mods.some(m=>m.source.modId===1111)&&b.mods.some(m=>m.source.modId===3333)?0:1" $o1
Yes '#4191 a plugin another entry''s hashes bring stays on the list when the mod is taken out, and says why' ($LASTEXITCODE -eq 0 -and (@($said) -join '|') -eq ("A Hashed Mod`tremoved`t`tfile 2222|A.esp`tplugin`t`tkept, A Script Free Mod installs it too"))
$cjm = Join-Path $T 'remove-masters.json'
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.plugins=[{name:'A.esp',enabled:true},{name:'b.esp',enabled:true}];fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjm
foreach ($case in @(
        @($cjm, '{"b.esp":["Skyrim.esm","A.esp"]}', '', 'a plugin left on the list has its plugin as a master', 'b\.esp, which the revision still installs, has A\.esp as a master'),
        @($cjm, '{"b.esp":["Skyrim.esm"],"c.esp":["a.esp"]}', '["c.esp"]', 'a plugin installed off the list has its plugin as a master', 'c\.esp, which the revision still installs, has A\.esp as a master'),
        @($cjm, '', '', 'no masters are given for the plugins left', 'nothing says which masters b\.esp has'),
        @($cjm, '{"a.esp":[]}', '', 'a plugin left has no masters given', 'nothing says which masters b\.esp has'))) {
    $spec = RmSpec '1111' $hashedExpr $case[1]
    if ($case[2]) { $spec = $spec.Substring(0, $spec.Length - 1) + ',{"unlisted":' + $case[2] + '}]' }
    Put $rmJson $spec
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $err = (& $node.Source $js $case[0] $rmJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
    Yes ('#4191 taking out a mod when ' + $case[3] + ' is refused, saying so, and nothing is written') ($LASTEXITCODE -eq 1 -and $err -match $case[4] -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}
$cjx = Join-Path $T 'remove-by-name.json'
& $node.Source -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));c.modRules.push({type:'after',reference:{fileExpression:process.argv[3],versionMatch:'2.0.0'},source:{fileMD5:'fa1fe7613d21ab5826d4a3a3b258f14a',logicalFileName:'Fishing In Skyrim',versionMatch:'1.0.0'}});fs.writeFileSync(process.argv[2],JSON.stringify(c,undefined,2))" $cj $cjx $hashedExpr
foreach ($case in @(
        @((RmSpec '1111'), 'a mod rule names it by its file name on Nexus alone', '1 of the collection''s mod rules name A Hashed Mod'),
        @((RmSpec '1111' ''), 'it comes with no file name on Nexus', 'gives no fileExpression for A Hashed Mod'))) {
    Put $rmJson $case[0]
    Remove-Item -LiteralPath (Join-Path $T 'no.json') -ErrorAction SilentlyContinue
    $err = (& $node.Source $js $cjx $rmJson (Join-Path $T 'no.json') (Join-Path $T 'no-payload.json') 2>&1) -join ' '
    Yes ('#4191 taking out a mod when ' + $case[1] + ' is refused, saying so, and nothing is written') ($LASTEXITCODE -eq 1 -and $err -match $case[2] -and -not (Test-Path -LiteralPath (Join-Path $T 'no.json')))
}

} else {
# ---- what the revisions and light parts both start from ------------------------------

if (-not $sz) { Skip 'the collection revision runs: 7-Zip is not on this machine'; Done }
$baseArchive = Join-Path $T 'vortex\collection_7essxf_2_2026-10-03T17-33-45Z.7z'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $baseArchive) | Out-Null
Push-Location (Join-Path $T 'fixture'); & $sz a -t7z -y $baseArchive 'bundled' 'collection.json' 'patches' | Out-Null; Pop-Location
Yes 'a published revision''s archive stands in for the one in Vortex''s downloads' (Test-Path -LiteralPath $baseArchive)
$newFileArchive = $archive
# The runtime's 1.0.1, which 1.0.2 then archives: the file ids the runs name.
foreach ($up in @(@('1.0.1', '812345'), @('1.0.2', '812346'))) {
    $r = Run 'Send-NexusFile.ps1' @('-Mod', '192762', '-Archive', $archive, '-Version', $up[0])
    YesR ('the runtime''s ' + $up[0] + ' is uploaded first, as file id ' + $up[1]) ($r.Code -eq 0 -and $r.Out -match ('File id\s+' + $up[1])) $r
}
}

if ($Part -eq 'revisions') {

# Issue #2793: Thornswood Content moves to a file that carries the plugin as
# it should be, so the patch revision 2 made for 1.2's plugin is dropped.
$tcDir = Join-Path $T 'tc'
New-Item -ItemType Directory -Force -Path $tcDir | Out-Null
Put (Join-Path $tcDir 'Thornswood-Content.esp') 'TES4 remade'
$tcArc = Join-Path $T 'Thornswood Content-next.7z'
Push-Location $tcDir; & $sz a -t7z -y $tcArc 'Thornswood-Content.esp' | Out-Null; Pop-Location
$tcVer = '1.3'
$r = Run 'Send-NexusFile.ps1' @('-Mod', '192001', '-Archive', $tcArc, '-Version', $tcVer, '-Category', 'main')
$tcId = [regex]::Match($r.Out, 'File id\s+(\d+)').Groups[1].Value
YesR ('Thornswood Content ' + $tcVer + ', an archive with the plugin in it, is uploaded') ($r.Code -eq 0 -and $tcId) $r
$tcMd5 = (Get-FileHash -LiteralPath $tcArc -Algorithm MD5).Hash.ToLowerInvariant()
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192001', '-FileId', $tcId, '-Archive', $tcArc, '-WhatIf')
YesR 'moving Thornswood Content with no -DropPatch is refused, naming it, because its patch was made for another plugin' ($r.Code -eq 1 -and $r.Out -match 'patches Thornswood-Content\.esp \(CRC-32 023593E0\); the new archive holds it with CRC-32 [0-9A-F]{8}' -and $r.Out -match 'so the patch would not apply' -and $r.Out -match '-DropPatch 192001:Thornswood-Content\.esp' -and @(Writes @(Since $n0)).Count -eq 0) $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192001', '-FileId', $tcId, '-Archive', $tcArc, '-DropPatch', '192762:Thornswood-Content.esp', '-WhatIf')
YesR 'a -DropPatch for a mod the run does not move is refused' ($r.Code -eq 1 -and $r.Out -match 'names mod 192762, which -Mod does not move') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192001', '-FileId', $tcId, '-Archive', $tcArc, '-DropPatch', '192001:Thornswood-Content.esp', '-WhatIf')
$built = Join-Path $T 'scratch\nexus-revision-7essxf\out\collection_3.7z'
YesR 'with -DropPatch, -WhatIf builds collection_3.7z less the patch, says what moved and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'patches\.Thornswood-Content\.esp: 023593E0 -> dropped' -and $r.Out -match 'modRules\[0\]\.reference\.fileMD5: ee881bf2a869d0810113a82ca1405445 -> ' -and $r.Out -match 'less the dropped patches\\Thornswood Content, patches\\Thornswood Content\\Thornswood-Content\.esp\.diff' -and (Test-Path -LiteralPath $built) -and @(Writes @(Since $n0)).Count -eq 0) $r
$x = Join-Path $T 'unpacked-tc'
& $sz x -y ('-o' + $x) $built | Out-Null
Yes 'its archive has no patch for Thornswood Content' ((Test-Path -LiteralPath (Join-Path $x 'collection.json')) -and -not (Test-Path -LiteralPath (Join-Path $x 'patches\Thornswood Content')))
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const c=b.mods[0],r=b.modRules[0].reference;const x=new RegExp('^Thornswood Content 192001 '+process.argv[3].replace('.','\\.')+' \\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\dZ Tok'+process.argv[2]+'$');process.exitCode=!('patches' in c)&&c.source.fileId===Number(process.argv[2])&&c.source.md5===process.argv[4]&&r.fileMD5===process.argv[4]&&x.test(r.fileExpression)&&r.versionMatch===process.argv[3]+'.0'&&r.logicalFileName==='Thornswood Content'?0:1" (Join-Path $x 'collection.json') $tcId $tcVer $tcMd5
Yes 'and its rule names the new archive by md5, its file name on Nexus and version, so Vortex finds it' ($LASTEXITCODE -eq 0)
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812345', '-Archive', $newFileArchive, '-WhatIf')
YesR 'a file id that has been archived is refused' ($r.Code -eq 1 -and $r.Out -match 'is archived, not a file people can download now') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '811029', '-Archive', $newFileArchive, '-WhatIf')
YesR 'a file id of another mod is refused' ($r.Code -eq 1 -and $r.Out -match 'File id 811029 is not a file of mod 192762') $r

$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WhatIf')
$built = Join-Path $T 'scratch\nexus-revision-7essxf\out\collection_3.7z'
YesR '-WhatIf builds collection_3.7z with the same files as revision 2 and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'source\.fileId: 809366 -> 812346' -and $r.Out -match 'the same 5 files and folders as revision 2' -and (Test-Path -LiteralPath $built) -and @(Writes @(Since $n0)).Count -eq 0) $r
# Issue #4980: the md5 and size an entry pins are the file Nexus serves as
# that file id. Each -Archive is held to that file, downloaded through its
# download-link, and one that is not it (a zip rebuilt from the same plugin
# is not byte for byte the one uploaded) is refused with both sizes and md5s.
$got = @(Since $n0)
YesR '  it downloads file 812346 through its download-link with the key, the CDN getting none, and finds the -Archive is that file' (@($got | Where-Object { $_.path -eq '/v3/games/skyrimspecialedition/mod-file-versions/812346/download-link' -and $_.key -eq 'right' }).Count -eq 1 -and @($got | Where-Object { $_.path -eq '/cdn/file/812346' -and $_.key -eq 'none' }).Count -eq 1 -and $r.Out -match 'is the file Nexus serves as file id 812346') $r
$rebuilt = Join-Path $T 'Thornswood Client Runtime-1.0.1-rebuilt.7z'
[IO.File]::WriteAllBytes($rebuilt, [byte[]]($bytes + [byte[]](1, 2, 3)))
$rbMd5 = (Get-FileHash -LiteralPath $rebuilt -Algorithm MD5).Hash.ToLowerInvariant()
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $rebuilt, '-WhatIf')
YesR 'an -Archive of another size than the file Nexus serves is refused, saying both sizes and both md5s, and nothing is written' ($r.Code -eq 1 -and $r.Out -match ('is 300003 bytes, md5 ' + $rbMd5) -and $r.Out -match ('Nexus serves file id 812346 as 300000 bytes, md5 ' + $md5) -and $r.Out -notmatch 'which makes revision' -and @(Writes @(Since $n0)).Count -eq 0) $r
$same = [byte[]]$bytes.Clone(); $same[0] = $same[0] -bxor 0xFF
[IO.File]::WriteAllBytes($rebuilt, $same)
$rbMd5 = (Get-FileHash -LiteralPath $rebuilt -Algorithm MD5).Hash.ToLowerInvariant()
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $rebuilt, '-WhatIf')
YesR 'one of the same size with other bytes is refused too, by its md5' ($r.Code -eq 1 -and $r.Out -match ('is 300000 bytes, md5 ' + $rbMd5) -and $r.Out -match ('Nexus serves file id 812346 as 300000 bytes, md5 ' + $md5)) $r
$n0 = Count
# #4191: the plugins' masters come from the collection record when it follows
# the revision this starts from, and the mod's file name on Nexus from v1.
$colRecord = Join-Path $T 'collection-record.json'
Put $colRecord '{"version":1,"collection":"7essxf","game":"skyrimspecialedition","revision":2,"mods":[],"plugins":[{"name":"a.esp","master":false,"light":false,"masters":["Skyrim.esm"],"after":[]}]}'
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Remove', '1111', '-CollectionRecord', $colRecord, '-WhatIf')
YesR '-Remove -WhatIf builds the revision without the mod, with the same files, and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'A Hashed Mod, removed: file 2222' -and $r.Out -match 'the same 5 files and folders as revision 2' -and @(Writes @(Since $n0)).Count -eq 0) $r
Yes '#4191 and it reads the file name on Nexus of the file it takes out, as a moved file''s is read' (@((Since $n0) | Where-Object { $_.method -eq 'GET' -and $_.path -eq '/v1/games/skyrimspecialedition/mods/1111/files/2222.json' }).Count -eq 1)
YesR '#4191 and says the masters come from the record' ($r.Code -eq 0 -and $r.Out -match 'the plugins'' masters, by the record: 1 plugin') $r
# #9569: a Dev collection's revision is the records' less dev.offset
# (#7193), and the record that follows it gives the masters and the plugins
# installed off the list as the main collection's does. (The run then stops
# on the page, which this planted page gives no Dev name.)
$devRecord = Join-Path $T 'collection-record-dev.json'
Put $devRecord '{"version":1,"collection":"main00","game":"skyrimspecialedition","revision":14,"dev":{"collection":"7essxf","offset":12},"mods":[],"plugins":[{"name":"a.esp","master":false,"light":false,"masters":["Skyrim.esm"],"after":[]},{"name":"Off.esp","enabled":false,"master":false,"light":false,"masters":["Skyrim.esm"],"after":[]}]}'
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Remove', '1111', '-CollectionRecord', $devRecord, '-WhatIf')
YesR '#9569 a record that follows the Dev collection by its offset gives the masters and the plugins off the list' ($r.Out -match 'the plugins'' masters, by the record: 2 plugins' -and $r.Out -match 'installed off the list, by the record: Off\.esp') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Remove', '192001', '-WhatIf')
YesR '-Remove of a mod with patches is refused, saying so' ($r.Code -eq 1 -and $r.Out -match 'Thornswood Content carries patches') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Remove', 'x', '-WhatIf')
YesR '-Remove of something that is not a mod number is refused' ($r.Code -eq 1 -and $r.Out -match '-Remove x is not a mod number') $r
# #7524: -RemoveFile takes one entry out by the Nexus file it installs, for
# a mod the revision carries twice (Engine Fixes' preloader and main file).
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-RemoveFile', '2222', '-CollectionRecord', $colRecord, '-WhatIf')
YesR '#7524 -RemoveFile -WhatIf takes the entry out by its file, with the same files, and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'A Hashed Mod, removed: file 2222' -and $r.Out -match 'the same 5 files and folders as revision 2' -and $r.Out -match 'the plugins'' masters, by the record: 1 plugin' -and @(Writes @(Since $n0)).Count -eq 0) $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-RemoveFile', '999', '-WhatIf')
YesR '#7524 -RemoveFile of a file the revision does not install is refused' ($r.Code -eq 1 -and $r.Out -match 'has 0 entries for Nexus file 999, so there is no one entry to take out') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-RemoveFile', '2222', '-Remove', '1111', '-WhatIf')
YesR '#7524 -RemoveFile of a file whose mod -Remove names too is refused' ($r.Code -eq 1 -and $r.Out -match 'File 2222 is named in -RemoveFile and its mod 1111 in -Mod or -Remove') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-RemoveFile', '0', '-WhatIf')
YesR '#7524 -RemoveFile of something that is not a file id is refused' ($r.Code -eq 1 -and $r.Out -match '-RemoveFile needs a nonempty list of distinct positive Nexus file ids') $r
# Issue #2969: with no -From the published revision comes from Nexus, as it
# does in a cloud session, where there is no Vortex.
Control @{ addRevision = @{ n = 2; id = 801014; status = 'published'; archive = $baseArchive } }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WhatIf')
$got = @(Since $n0)
YesR 'with no -From it downloads the published revision from Nexus, the CDN getting no key' ($r.Code -eq 0 -and $r.Out -match 'revision 2, the latest published' -and $r.Out -match 'the same 5 files and folders as revision 2' -and @($got | Where-Object { $_.path -eq '/v2/collections/515846/revisions/801014/download_link' }).Count -eq 1 -and @($got | Where-Object { $_.path -like '/cdn/collection/801014*' -and $_.key -eq 'none' }).Count -eq 1 -and @(Writes $got).Count -eq 0) $r

# Issue #3649: every mod in the revision is held to what its page allows.
Perm @{ 1111 = 'allowed'; 1932 = 'allowed'; 47618 = $null; 192001 = 'ours'; 192762 = 'ours' }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
YesR 'a revision with a mod whose page nobody has read is refused before anything is written, naming its page' ($r.Code -eq 1 -and $r.Out -match 'mod 47618 \(Mod 47618\): its page has not been read: https://www\.nexusmods\.com/skyrimspecialedition/mods/47618\?tab=description' -and @(Writes @(Since $n0)).Count -eq 0) $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WhatIf')
YesR 'a -WhatIf says the same, that a run that writes stops there, and still builds the revision' ($r.Code -eq 0 -and $r.Out -match 'its page has not been read' -and $r.Out -match 'A run that writes stops here' -and $r.Out -match 'the same 5 files and folders as revision 2') $r
Perm @{ 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
YesR 'a revision with a mod the record does not have is refused before anything is written' ($r.Code -eq 1 -and $r.Out -match 'mod 1111: not in the record' -and @(Writes @(Since $n0)).Count -eq 0) $r
Perm @{ 1111 = 'not allowed'; 1932 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
YesR 'a revision with a mod whose page does not allow it in a collection is refused' ($r.Code -eq 1 -and $r.Out -match 'mod 1111 \(Mod 1111\): its page, read 2026-10-27, does not allow it in a collection') $r
Perm @{ 1111 = 'allowed'; 1932 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }

# Issue #4495: the revision's upload still being processed when the wait runs
# out. This script takes no -UploadId, so the stop names none, and it says the
# upload is on Nexus.
Control @{ pollsUntilAvailable = 1000 }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WaitSeconds', '1')
Control @{ pollsUntilAvailable = 2 }
$slow = [regex]::Match($r.Out, 'Upload ([0-9a-f-]{36}) was still being processed').Groups[1].Value
YesR 'a revision whose upload is still being processed stops, makes no revision and names no switch the script does not take' ($r.Code -eq 1 -and $slow -and $r.Out -notmatch 'UploadId' -and $r.Out.Contains('A run of the same command again sends the archive as a new upload, and upload ' + $slow + ' stays on Nexus attached to nothing.') -and @((Since $n0) | Where-Object { $_.method -eq 'POST' -and $_.path -like '/v3/collections/*' }).Count -eq 0) $r
YesR '  and says the upload is on Nexus, not that nothing was changed' ($r.Out.Contains('On Nexus from this run: upload ' + $slow + ', started and not available yet, attached to nothing.') -and $r.Out -notmatch 'Nothing was changed on Nexus') $r

$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
$got = @(Since $n0)
YesR 'the real run makes revision 3 as a draft' ($r.Code -eq 0 -and $r.Out -match 'revision 3, draft, id 900003' -and $r.Out -match 'New-NexusRevision\.ps1 -Publish 3') $r
$order = @($got | Where-Object { $_.method -ne 'GET' -and $_.path -ne '/v2/graphql' } | ForEach-Object { $_.method + ' ' + ($_.path -replace '[0-9a-f]{8}-[0-9a-f-]{27}', 'ID') })
Yes ('it uploads with md5 and then makes the revision: ' + ($order -join ', ')) (($order -join '|') -eq 'POST /v3/uploads|PUT /s3/single/ID|POST /v3/uploads/ID/finalise|POST /v3/collections/515846/revisions')
$st = State
$up = @($st.uploads | Where-Object { $_.filename -eq 'collection_3.7z' -and $_.claimed }) | Select-Object -First 1
$saved = if ($up) { Join-Path $T ('save\' + $up.id + '.bin') } else { '' }
Yes 'the upload is the archive built, bound to its md5' ($up -and $up.md5 -eq (Get-FileHash -LiteralPath $built -Algorithm MD5).Hash.ToLowerInvariant() -and (Test-Path -LiteralPath $saved) -and (Get-FileHash -LiteralPath $saved).Hash -eq (Get-FileHash -LiteralPath $built).Hash)
$x = Join-Path $T 'unpacked'
& $sz x -y ('-o' + $x) $built | Out-Null
Yes 'the archive holds collection.json, patches and the empty bundled folder, as Vortex packs them' ((Test-Path -LiteralPath (Join-Path $x 'collection.json')) -and (Test-Path -LiteralPath (Join-Path $x 'patches\Thornswood Content\Thornswood-Content.esp.diff')) -and (Test-Path -LiteralPath (Join-Path $x 'bundled') -PathType Container))
& $node.Source -e "(()=>{const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const r=b.mods[1];if(r.source.fileId!==812346||r.version!=='1.0.2'){process.exitCode=2;return};r.version='1.0.0';r.source.fileId=809366;r.source.md5='c515679068f6563750b1ca1f9260031f';r.source.fileSize=148896610;r.source.tag=a.mods[1].source.tag;const i=b.info;if(i.description!=='## About\n\nA made-up collection for the harness.'||i.summary!=='A made-up collection.'||i.installInstructions!=='Add it in Vortex.'){process.exitCode=3;return};i.description=a.info.description;i.installInstructions=a.info.installInstructions;delete i.summary;process.exitCode=JSON.stringify(a)===JSON.stringify(b)?0:1})()" $cj (Join-Path $x 'collection.json')
Yes 'its collection.json is revision 2''s with only the runtime entry moved, and the page''s text from the page record (#4537)' ($LASTEXITCODE -eq 0)
$rv = (State).collection.revisions.PSObject.Properties['3']
if ($rv) { $rv = $rv.Value }
Yes 'the revision''s collection_data names the new runtime file' ($null -ne $rv -and $rv.status -eq 'draft' -and @($rv.data.collection_manifest.mods | Where-Object { $_.source.mod_id -eq '192762' -and $_.source.file_id -eq '812346' -and $_.source.md5 -eq $md5 }).Count -eq 1)

$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
YesR 'while revision 3 is a draft another one is refused' ($r.Code -eq 1 -and $r.Out -match 'Revision 3 is already a draft') $r
# Issue #2969: a -WhatIf builds on the waiting draft, so the revision after it
# can be laid out and checked while the draft waits.
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WhatIf')
YesR 'a -WhatIf from revision 2 while 3 is a draft is refused, naming the draft' ($r.Code -eq 1 -and $r.Out -match 'this starts from revision 3, the draft') $r

# The mods a revision adds: an archive with the plugin at its top, one whose
# plugins are not the ones named and one with a FOMOD installer.
# Its archive is kept apart, because each run clears the scratch folder it was built in.
$draft3 = Join-Path $T 'draft\collection_7essxf_3_.7z'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $draft3) | Out-Null
Copy-Item -LiteralPath $built -Destination $draft3
Control @{ addRevision = @{ n = 3; id = 900003; status = 'draft'; archive = $draft3 } }
$mk = Join-Path $T 'addmods'
foreach ($k in 'plain', 'fomod\fomod') { New-Item -ItemType Directory -Force -Path (Join-Path $mk $k) | Out-Null }
Plugin (Join-Path $mk ('plain\' + $hair)) 0; Put (Join-Path $mk 'plain\KS_Hairdo''s_Lite_NoNPCs.bsa') 'BSA'
Plugin (Join-Path $mk ('fomod\' + $hair)) 0; Put (Join-Path $mk 'fomod\fomod\ModuleConfig.xml') '<config/>'
$hairArc = Join-Path $T 'KS Hairdos Lite SE NoNPCs-1932-1-3.7z'
foreach ($k in 'plain', 'fomod') {
    $to = if ($k -eq 'plain') { $hairArc } else { Join-Path $T ($k + '.7z') }
    Push-Location (Join-Path $mk $k); & $sz a -t7z -y $to '*' | Out-Null; Pop-Location
}
function AddFile([string]$arc, [string]$plugin) {
    $p = if ($plugin) { '[{"name":' + (ConvertTo-Json $plugin) + ',"after":["Dragonborn.esm"]}]' } else { '[]' }
    Put $addJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $arc) + ',"plugins":' + $p + '}]')
    # Nexus serves that archive as file 8662, so the -Add is held to it (#4980).
    Control @{ serve = @{ '8662' = @{ path = $arc; name = (Split-Path -Leaf $arc) } } }
}
AddFile $hairArc $hair
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
$got = @(Since $n0)
$built4 = Join-Path $T 'scratch\nexus-revision-7essxf\out\collection_4.7z'
YesR '-Add -WhatIf downloads the draft, adds the mod from what Nexus says of it, builds collection_4.7z and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'revision 3, the draft' -and $r.Out -match 'KS Hairdos Lite SE by Brataccas, Body, Face, and Hair\): file id 8662, "KS Hairdos Lite SE NoNPCs" 1\.3, optional' -and $r.Out -match 'KS Hairdos Lite SE NoNPCs, added: file 8662' -and $r.Out -match 'which makes revision 4 a draft' -and @($got | Where-Object { $_.path -like '/cdn/collection/900003*' }).Count -eq 1 -and (Test-Path -LiteralPath $built4) -and @(Writes $got).Count -eq 0) $r
$x4 = Join-Path $T 'unpacked4'
& $sz x -y ('-o' + $x4) $built4 | Out-Null
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const e=b.mods.find(m=>m.source.fileId===8662);process.exitCode=e&&e.source.md5===process.argv[2]&&e.source.fileSize===Number(process.argv[3])&&e.author==='Brataccas'&&/^[0-9A-Za-z_-]{10}$/.test(e.source.tag)&&b.plugins.some(p=>p.name===process.argv[4]&&p.enabled)?0:1" (Join-Path $x4 'collection.json') ((Get-FileHash -LiteralPath $hairArc -Algorithm MD5).Hash.ToLowerInvariant()) ((Get-Item -LiteralPath $hairArc).Length) $hair
Yes 'its entry has the archive''s md5 and size, a new tag, and the plugin switched on' ($LASTEXITCODE -eq 0)
# Issue #4980: an -Add archive is held to the file Nexus serves as its file id.
Control @{ serve = @{ '8662' = @{ path = (Join-Path $T 'fomod.7z'); name = 'fomod.7z' } } }
$fomodSize = (Get-Item -LiteralPath (Join-Path $T 'fomod.7z')).Length
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'an -Add archive that is not the file Nexus serves as its file id is refused, saying both sizes, and nothing is written' ($r.Code -eq 1 -and $r.Out -match ('is ' + (Get-Item -LiteralPath $hairArc).Length + ' bytes, md5 ' + (Get-FileHash -LiteralPath $hairArc -Algorithm MD5).Hash.ToLowerInvariant()) -and $r.Out -match ('Nexus serves file id 8662 as ' + $fomodSize + ' bytes') -and @(Writes @(Since $n0)).Count -eq 0) $r
Control @{ serve = @{ '8662' = @{ path = $hairArc; name = (Split-Path -Leaf $hairArc) } } }
# #4603: the plugins installed off the list come from the record, and only
# when it follows the revision this starts from; a draft is not that.
Put $addJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $hairArc) + ',"plugins":[{"name":' + (ConvertTo-Json $hair) + ',"after":["RaceMenuMorphsCBBE.esp"]}]}]')
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'building on a draft, no plugin installed off the list is taken from the record, and an "after" naming one is refused' ($r.Code -eq 1 -and $r.Out -match 'the record follows revision \d+ of 7essxf, not this one' -and $r.Out -match 'which the plugin list does not name and the revision does not install off its list') $r
AddFile $hairArc ''
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'an archive whose plugins are not the ones named is refused' ($r.Code -eq 1 -and $r.Out -match 'are not the ones the basic installer puts in Data') $r
AddFile (Join-Path $T 'fomod.7z') $hair
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'an archive with a FOMOD installer and no choices is refused, naming Read-NexusFile' ($r.Code -eq 1 -and $r.Out -match 'has a FOMOD installer and mod 1932' -and $r.Out -match 'Read-NexusFile\.ps1 -Mod 1932 -FileId 8662') $r
# Issue #5189: an archive with a FOMOD installer goes in with its choices.
# The script is run with them as the layout runs it, and only the plugins it
# puts in Data may be named; the entry carries the choices after its source.
$fx = Join-Path $T 'fomodreal'
foreach ($k in 'fomod', 'core', 'dg', 'serana') { New-Item -ItemType Directory -Force -Path (Join-Path $fx $k) | Out-Null }
Put (Join-Path $fx 'fomod\ModuleConfig.xml') @'
<?xml version="1.0" encoding="UTF-8"?>
<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://qconsulting.ca/fo3/ModConfig5.0.xsd">
  <moduleName>Eyes</moduleName>
  <requiredInstallFiles><folder source="core" destination="" /></requiredInstallFiles>
  <installSteps order="Explicit">
    <installStep name="Options">
      <optionalFileGroups order="Explicit">
        <group name="Add-ons" type="SelectAny">
          <plugins order="Explicit">
            <plugin name="Dawnguard"><description>d</description><files><folder source="dg" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
            <plugin name="Serana"><description>s</description><files><folder source="serana" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
      </optionalFileGroups>
    </installStep>
  </installSteps>
</config>
'@
Plugin (Join-Path $fx 'core\Eyes.esp') 0; Plugin (Join-Path $fx 'dg\EyesDG.esp') 0; Plugin (Join-Path $fx 'serana\EyesSerana.esp') 0
$eyesArc = Join-Path $T 'eyes.7z'
Push-Location $fx; & $sz a -t7z -y $eyesArc '*' | Out-Null; Pop-Location
$dgChoice = '{"type":"fomod","options":[{"name":"Options","groups":[{"name":"Add-ons","choices":[{"name":"Dawnguard","idx":0}]}]}]}'
function AddEyes([string[]]$plugins, [string]$choices) {
    $after = 'Dragonborn.esm'
    $rows = foreach ($name in $plugins) {
        [ordered]@{ name = $name; after = @($after) }
        $after = $name
    }
    $p = ConvertTo-Json -InputObject @($rows) -Depth 4 -Compress
    Put $addJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $eyesArc) + ',"plugins":' + $p + $(if ($choices) { ',"choices":' + $choices } else { '' }) + '}]')
    Control @{ serve = @{ '8662' = @{ path = $eyesArc; name = (Split-Path -Leaf $eyesArc) } } }
}
AddEyes @('Eyes.esp', 'EyesDG.esp') $dgChoice
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'a FOMOD archive with choices is added: its script runs with them and puts in Data the plugins named' ($r.Code -eq 0 -and $r.Out -match '2 plugin\(s\) by FOMOD, with the choices given' -and $r.Out -match 'which makes revision 4 a draft') $r
$x4f = Join-Path $T 'unpacked4f'
& $sz x -y ('-o' + $x4f) $built4 | Out-Null
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const e=b.mods.find(m=>m.source.fileId===8662);const k=Object.keys(e);process.exitCode=e.choices&&e.choices.type==='fomod'&&e.choices.options[0].groups[0].choices[0].name==='Dawnguard'&&k.indexOf('choices')===k.indexOf('source')+1&&b.plugins.some(p=>p.name==='EyesDG.esp')&&!b.plugins.some(p=>p.name==='EyesSerana.esp')?0:1" (Join-Path $x4f 'collection.json')
Yes 'its entry carries the choices straight after its source, where Vortex writes them' ($LASTEXITCODE -eq 0)
AddEyes @('Eyes.esp', 'EyesDG.esp', 'EyesSerana.esp') $dgChoice
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'a plugin named that the choices do not put in Data is refused' ($r.Code -eq 1 -and $r.Out -match 'named only: EyesSerana\.esp') $r
AddEyes @('Eyes.esp', 'EyesDG.esp') '{"type":"fomod","options":[{"name":"Options","groups":[{"name":"Add-ons","choices":[{"name":"Dawnguard"}]}]}]}'
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'choices not shaped as Vortex writes them are refused' ($r.Code -eq 1 -and $r.Out -match 'not as Vortex writes them') $r
AddFile $hairArc $hair
$h = Get-Content -Raw -LiteralPath $addJson
Put $addJson ($h.TrimEnd().TrimEnd(']').TrimEnd('}') + ',"choices":' + $dgChoice + '}]')
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'choices for an archive with no FOMOD installer are refused' ($r.Code -eq 1 -and $r.Out -match 'has no FOMOD installer to give them to') $r
# Issue #6609: an added plugin's master bit is its own header's, not its
# name's. An .esp with 0x1 loads as a master, so it goes in among the
# masters, ahead of a plain .esp the same mod adds first, and a rule that it
# load after that plain .esp is the cycle nexus-collection.js refuses.
$mm = Join-Path $T 'mastermod'
Plugin (Join-Path $mm 'Plain.esp') 0; Plugin (Join-Path $mm 'Flagged.esp') 0x1
$mmArc = Join-Path $T 'mastermod.7z'
Push-Location $mm; & $sz a -t7z -y $mmArc '*' | Out-Null; Pop-Location
function AddFlagged([string]$flaggedAfter) {
    Put $addJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $mmArc) + ',"plugins":[{"name":"Plain.esp","after":["Dragonborn.esm"]},{"name":"Flagged.esp","after":[' + (ConvertTo-Json $flaggedAfter) + ']}]}]')
    Control @{ serve = @{ '8662' = @{ path = $mmArc; name = (Split-Path -Leaf $mmArc) } } }
}
AddFlagged 'Dragonborn.esm'
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR '#6609 an added .esp whose header sets the master flag is drafted' ($r.Code -eq 0 -and $r.Out -match 'which makes revision 4 a draft') $r
$x4m = Join-Path $T 'unpacked4m'
& $sz x -y ('-o' + $x4m) $built4 | Out-Null
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const n=b.plugins.map(p=>p.name);process.exitCode=n.indexOf('Flagged.esp')>=0&&n.indexOf('Flagged.esp')<n.indexOf('Plain.esp')?0:1" (Join-Path $x4m 'collection.json')
Yes '#6609  it goes in among the masters, ahead of the plain .esp the same mod adds first' ($LASTEXITCODE -eq 0)
AddFlagged 'Plain.esp'
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR '#6609  and a rule that it load after a plugin that is not a master is refused as a cycle' ($r.Code -eq 1 -and $r.Out -match 'Flagged\.esp loads as a master and Plain\.esp does not') $r
# Issue #5531: Vortex records a FOMOD mod's answers as every step of the
# script, hidden ones too, every group, and what is selected in each, and
# counts the collection's mod as installed only when the entry's choices are
# exactly those. So the entry carries them in that form, whatever the answers
# given leave out; and a kept file can be given its answers again (-Answers).
$fx2 = Join-Path $T 'fomodfull'
foreach ($k in 'fomod', 'core', 'full', 'human', 'dg', 'wolf') { New-Item -ItemType Directory -Force -Path (Join-Path $fx2 $k) | Out-Null }
Put (Join-Path $fx2 'fomod\ModuleConfig.xml') @'
<?xml version="1.0" encoding="UTF-8"?>
<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://qconsulting.ca/fo3/ModConfig5.0.xsd">
  <moduleName>Eyes</moduleName>
  <requiredInstallFiles><folder source="core" destination="" /></requiredInstallFiles>
  <installSteps order="Explicit">
    <installStep name="Options">
      <optionalFileGroups order="Explicit">
        <group name="Choose Version" type="SelectExactlyOne">
          <plugins order="Explicit">
            <plugin name="Complete"><description>c</description><conditionFlags><flag name="Complete">On</flag></conditionFlags><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
            <plugin name="Human Only"><description>h</description><conditionFlags><flag name="Human">On</flag></conditionFlags><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
      </optionalFileGroups>
    </installStep>
    <installStep name="Complete">
      <visible><flagDependency flag="Complete" value="On"/></visible>
      <optionalFileGroups order="Explicit">
        <group name="Choose Version" type="SelectExactlyOne">
          <plugins order="Explicit">
            <plugin name="Complete - Full"><description>f</description><files><folder source="full" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
      </optionalFileGroups>
    </installStep>
    <installStep name="Human">
      <visible><flagDependency flag="Human" value="On"/></visible>
      <optionalFileGroups order="Explicit">
        <group name="Choose Version" type="SelectExactlyOne">
          <plugins order="Explicit">
            <plugin name="Human - Full"><description>h</description><files><folder source="human" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
      </optionalFileGroups>
    </installStep>
    <installStep name="Add-Ons">
      <optionalFileGroups order="Explicit">
        <group name="Dawnguard Eyes" type="SelectAtMostOne">
          <plugins order="Explicit">
            <plugin name="Dawnguard"><description>d</description><files><folder source="dg" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
        <group name="Werewolf Eyes" type="SelectAtMostOne">
          <plugins order="Explicit">
            <plugin name="Werewolf"><description>w</description><files><folder source="wolf" destination="" /></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
          </plugins>
        </group>
      </optionalFileGroups>
    </installStep>
  </installSteps>
</config>
'@
Plugin (Join-Path $fx2 'core\Eyes.esp') 0; Plugin (Join-Path $fx2 'full\EyesFull.esp') 0; Plugin (Join-Path $fx2 'human\EyesHuman.esp') 0; Plugin (Join-Path $fx2 'dg\EyesDG.esp') 0; Plugin (Join-Path $fx2 'wolf\EyesWolf.esp') 0
$eyes2Arc = Join-Path $T 'eyes2.7z'
Push-Location $fx2; & $sz a -t7z -y $eyes2Arc '*' | Out-Null; Pop-Location
$given = '{"type":"fomod","options":[{"name":"Options","groups":[{"name":"Choose Version","choices":[{"name":"Complete","idx":0}]}]},{"name":"Complete","groups":[{"name":"Choose Version","choices":[{"name":"Complete - Full","idx":0}]}]},{"name":"Add-Ons","groups":[{"name":"Dawnguard Eyes","choices":[{"name":"Dawnguard","idx":0}]}]}]}'
$vortexForm = '{"type":"fomod","options":[{"name":"Options","groups":[{"name":"Choose Version","choices":[{"name":"Complete","idx":0}]}]},{"name":"Complete","groups":[{"name":"Choose Version","choices":[{"name":"Complete - Full","idx":0}]}]},{"name":"Human","groups":[{"name":"Choose Version","choices":[]}]},{"name":"Add-Ons","groups":[{"name":"Dawnguard Eyes","choices":[{"name":"Dawnguard","idx":0}]},{"name":"Werewolf Eyes","choices":[]}]}]}'
$eyes2Plugins = '[{"name":"Eyes.esp","after":["Dragonborn.esm"]},{"name":"EyesDG.esp","after":["Eyes.esp"]},{"name":"EyesFull.esp","after":["EyesDG.esp"]}]'
Put $addJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $eyes2Arc) + ',"plugins":' + $eyes2Plugins + ',"choices":' + $given + '}]')
Control @{ serve = @{ '8662' = @{ path = $eyes2Arc; name = (Split-Path -Leaf $eyes2Arc) } } }
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'a FOMOD archive added with only the answers picked is drafted' ($r.Code -eq 0 -and $r.Out -match '3 plugin\(s\) by FOMOD, with the choices given' -and $r.Out -match 'its answers as Vortex records them: 4 step\(s\), 5 group\(s\)') $r
$x4v = Join-Path $T 'unpacked4v'
& $sz x -y ('-o' + $x4v) $built4 | Out-Null
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const e=b.mods.find(m=>m.source.fileId===8662);process.exitCode=JSON.stringify(e.choices)===process.argv[2]?0:1" (Join-Path $x4v 'collection.json') $vortexForm
Yes '  its entry carries the answers as Vortex records them: every step, the hidden one too, and every group, with nothing picked as []' ($LASTEXITCODE -eq 0)
# -Answers on a kept file: the draft revision with an entry for the archive
# whose answers are the ones given, as revision 7 carried Improved Eyes'.
$ansBase = Join-Path $T 'answersbase'
& $sz x -y ('-o' + $ansBase) $draft3 | Out-Null
& $node.Source -e "const fs=require('fs');const p=process.argv[1];const b=JSON.parse(fs.readFileSync(p,'utf8'));b.mods.push({name:'Eyes SSE',version:'1.6',optional:false,domainName:'skyrimspecialedition',source:{type:'nexus',modId:9141,fileId:23215,md5:process.argv[2],fileSize:Number(process.argv[3]),logicalFilename:'Eyes SSE',updatePolicy:'exact',tag:'PehjAymmtD'},choices:JSON.parse(process.argv[4]),author:'a',details:{category:'c',type:''},phase:0});fs.writeFileSync(p,JSON.stringify(b,null,2))" (Join-Path $ansBase 'collection.json') ((Get-FileHash -LiteralPath $eyes2Arc -Algorithm MD5).Hash.ToLowerInvariant()) ((Get-Item -LiteralPath $eyes2Arc).Length) $given
$ansJson = Join-Path $T 'answers.json'
function AnswerEyes([string]$arc, [string]$plugins) { Put $ansJson ('[{"modId":9141,"fileId":23215,"archive":' + (ConvertTo-Json $arc) + ',"plugins":' + $plugins + ',"choices":' + $given + '}]') }
AnswerEyes $eyes2Arc '["Eyes.esp","EyesDG.esp","EyesFull.esp"]'
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $ansBase, '-BaseRevision', '3', '-Answers', $ansJson, '-WhatIf')
YesR '-Answers gives a kept file its answers as Vortex records them, and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'mod 9141 file 23215 \(Eyes SSE\): 3 plugin\(s\) by FOMOD' -and $r.Out -match 'Eyes SSE, answers: 3 step\(s\), 3 group\(s\) -> 4 step\(s\), 5 group\(s\)' -and $r.Out -match 'which makes revision 4 a draft' -and @(Writes @(Since $n0)).Count -eq 0) $r
$x4a = Join-Path $T 'unpacked4a'
& $sz x -y ('-o' + $x4a) $built4 | Out-Null
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const i=b.mods.findIndex(m=>m.source.fileId===23215);const e=b.mods[i];const k=Object.keys(e);process.exitCode=JSON.stringify(e.choices)===process.argv[2]&&k.indexOf('choices')===k.indexOf('source')+1&&/^[A-Za-z0-9_-]{10}$/.test(e.source.tag)&&e.source.tag!=='PehjAymmtD'&&i===b.mods.length-1?0:1" (Join-Path $x4a 'collection.json') $vortexForm
Yes '  the entry keeps its place and its keys in order, and only its choices and its reference tag change (#10138)' ($LASTEXITCODE -eq 0)
AnswerEyes $eyes2Arc '["Eyes.esp","EyesFull.esp"]'
$r = Run 'New-NexusRevision.ps1' @('-From', $ansBase, '-BaseRevision', '3', '-Answers', $ansJson, '-WhatIf')
YesR '  answers that put other plugins in Data than the ones named are refused' ($r.Code -eq 1 -and $r.Out -match 'from the archive only: EyesDG\.esp') $r
AnswerEyes $eyesArc '["Eyes.esp","EyesDG.esp","EyesFull.esp"]'
$r = Run 'New-NexusRevision.ps1' @('-From', $ansBase, '-BaseRevision', '3', '-Answers', $ansJson, '-WhatIf')
YesR '  an archive that is not the file the entry installs is refused' ($r.Code -eq 1 -and $r.Out -match 'and the entry for file 23215 installs the archive with md5') $r
Put $ansJson ('[{"modId":1932,"fileId":8662,"archive":' + (ConvertTo-Json $eyes2Arc) + ',"plugins":["Eyes.esp"],"choices":' + $given + '}]')
$r = Run 'New-NexusRevision.ps1' @('-From', $ansBase, '-BaseRevision', '3', '-Answers', $ansJson, '-WhatIf')
YesR '  a file the revision does not carry is refused, pointing at -Add' ($r.Code -eq 1 -and $r.Out -match 'has no entry for mod 1932 file 8662' -and $r.Out -match 'goes in with -Add') $r
# Read-NexusFile (#5189): the file downloaded with the key, its FOMOD's
# questions in Vortex's order with each idx, every plugin in it, and nothing
# of it left behind.
Control @{ serve = @{ '8662' = @{ path = $eyesArc; name = (Split-Path -Leaf $eyesArc) } } }
$n0 = Count
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662')
$got = @(Since $n0)
YesR 'Read-NexusFile downloads the file with the key and prints its FOMOD''s steps, groups and options with each idx and the files each installs' ($r.Code -eq 0 -and $r.Out -match 'a FOMOD script' -and $r.Out -match 'step "Options"' -and $r.Out -match 'group "Add-ons", SelectAny' -and $r.Out -match 'option "Serana", idx 1, Optional' -and $r.Out -match 'folder dg -> \(the mod''s top\)' -and @($got | Where-Object { $_.path -eq '/v3/games/skyrimspecialedition/mod-file-versions/8662/download-link' -and $_.key -eq 'right' }).Count -eq 1 -and @(Writes $got).Count -eq 0) $r
YesR '  and every plugin in the archive, where it sits' ($r.Out -match 'core[\\/]Eyes\.esp' -and $r.Out -match 'serana[\\/]EyesSerana\.esp') $r
Yes '  and keeps nothing of the archive' (-not @(Get-ChildItem -LiteralPath (Join-Path $T 'scratch') -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match 'nexus-file-1932' }).Count)
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '12x')
YesR '  a file id that is not a number is refused' ($r.Code -eq 1 -and $r.Out -match '-FileId 12x is not a file id') $r
# Issue #6993: -Ini reads one INI the file puts in Data and prints its
# sha256 and each section, key and value, and no other line of it.
$im = Join-Path $T 'inimod'
Put (Join-Path $im 'MCM\Config\TestHUD\settings.ini') "; author's note`r`n[General]`r`nbRecentLoot = 1`r`nfRecentLootScale=0.8`r`n"
Plugin (Join-Path $im 'TestHUD.esp') 0
$iniArc = Join-Path $T 'inimod.7z'
Push-Location $im; & $sz a -t7z -y $iniArc '*' | Out-Null; Pop-Location
Control @{ serve = @{ '8662' = @{ path = $iniArc; name = (Split-Path -Leaf $iniArc) } } }
$iniSha = (Get-FileHash -LiteralPath (Join-Path $im 'MCM\Config\TestHUD\settings.ini') -Algorithm SHA256).Hash.ToLowerInvariant()
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Ini', 'Data/MCM/Config/TestHUD/settings.ini')
YesR '#6993 -Ini prints the INI''s sha256 and each section, key and value' ($r.Code -eq 0 -and $r.Out.Contains($iniSha) -and $r.Out -match '\[General\]' -and $r.Out -match 'bRecentLoot = 1' -and $r.Out -match 'fRecentLootScale = 0\.8') $r
Yes '#6993   and none of its comment lines' (-not $r.Out.Contains('author''s note'))
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Ini', 'MCM/Config/Other/settings.ini')
YesR '#6993   an INI the file does not put in Data is refused, naming it' ($r.Code -eq 1 -and $r.Out -match 'puts no MCM\\Config\\Other\\settings\.ini in Data') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Ini', 'MCM/../x.ini')
YesR '#6993   a path with .. is refused before anything is read' ($r.Code -eq 1 -and $r.Out -match 'is not a path in Data to an \.ini file') $r
Control @{ serve = @{ '8662' = @{ path = $eyesArc; name = (Split-Path -Leaf $eyesArc) } } }
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Ini', 'x.ini')
YesR '#6993   and on a FOMOD file -Ini is refused, since its Data hangs on the answers' ($r.Code -eq 1 -and $r.Out -match 'has a FOMOD installer') $r
# -Plugins and -Records (#9215): the records of plugins of the archive, read
# with List-Records.js from a folder of their own, with no masters on the
# runner, and the folder's path never printed.
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Plugins', 'core/Eyes.esp', '-Records', 'Eyes*')
YesR '  -Plugins and -Records read the records of a plugin of the archive with List-Records.js, saying the masters are not there' ($r.Code -eq 0 -and $r.Out -match 'Records, by editor id' -and $r.Out -match 'read 1 plugin\(s\), Eyes\.esp to Eyes\.esp' -and $r.Out -match 'not in <archive>: Skyrim\.esm' -and $r.Out -match '== Eyes\*: 0 record\(s\)' -and $r.Out -notmatch 'nexus-file-1932') $r
Yes '  and keeps nothing of the archive or the copy it read' (-not @(Get-ChildItem -LiteralPath (Join-Path $T 'scratch') -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match 'nexus-file-1932' }).Count)
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Plugins', 'core/Eyes.esp')
YesR '  -Plugins with no -Records is refused' ($r.Code -eq 1 -and $r.Out -match '-Records names no editor id pattern') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Plugins', '../Eyes.esp', '-Records', 'Eyes*')
YesR '  a plugin path that leaves the archive is refused' ($r.Code -eq 1 -and $r.Out -match 'is not a plugin of the archive') $r
# -Places (#10801): what each plugin of -Plugins places and changes in the
# world, read with List-PluginPlaces.py, with or without -Records.
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Plugins', 'core/Eyes.esp', '-Places')
YesR '#10801 -Places reads what a plugin of the archive places with List-PluginPlaces.py, with no -Records' ($r.Code -eq 0 -and $r.Out -match 'places and changes in the world' -and $r.Out -match '"plugin": "Eyes\.esp"' -and $r.Out -notmatch 'Records, by editor id' -and $r.Out -notmatch 'nexus-file-1932') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Places')
YesR '#10801   and -Places with no -Plugins is refused' ($r.Code -eq 1 -and $r.Out -match '-Places is given and -Plugins names no plugin') $r
# -Movie, -Functions and -Made (#9531): what a menu movie's functions do, read
# with List-MovieActions.py from the archive, and the movie never kept.
$mm = Join-Path $T 'moviemod'
New-Item -ItemType Directory -Force -Path (Join-Path $mm 'interface') | Out-Null
$pyExe = @(Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1)[0].Source
& $pyExe (Join-Path $PSScriptRoot 'test-9531-movie-actions.py') --write (Join-Path $mm 'interface/colors.swf')
Plugin (Join-Path $mm 'Colors.esp') 0
$movieArc = Join-Path $T 'moviemod.7z'
Push-Location $mm; & $sz a -t7z -y $movieArc '*' | Out-Null; Pop-Location
Control @{ serve = @{ '8662' = @{ path = $movieArc; name = (Split-Path -Leaf $movieArc) } } }
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Movie', 'interface/colors.swf', '-Functions', 'Colors.show')
YesR '#9531 -Movie and -Functions list what a function of a movie does with List-MovieActions.py' ($r.Code -eq 0 -and $r.Out -match '"function": "Colors\.show"' -and $r.Out -match '"do": "Push"' -and $r.Out -match '"ok": true' -and $r.Out -notmatch 'nexus-file-1932') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Movie', 'interface/other.swf')
YesR '#9531   a movie the archive does not have is refused' ($r.Code -eq 1 -and $r.Out -match 'interface/other\.swf is not a file of the archive') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Movie', '../colors.swf')
YesR '#9531   a movie path that leaves the archive is refused' ($r.Code -eq 1 -and $r.Out -match 'is not a movie of the archive') $r
$r = Run 'Read-NexusFile.ps1' @('-Mod', '1932', '-FileId', '8662', '-Functions', 'Colors.show')
YesR '#9531   -Functions with no -Movie is refused' ($r.Code -eq 1 -and $r.Out -match '-Movie names none') $r
Control @{ serve = @{ '8662' = @{ path = $eyesArc; name = (Split-Path -Leaf $eyesArc) } } }
AddFile $hairArc $hair
Perm @{ 1111 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
$r = Run 'New-NexusRevision.ps1' @('-Add', $addJson, '-WhatIf')
YesR 'a mod -Add puts in that the record does not have is named, and a run that writes would stop' ($r.Code -eq 0 -and $r.Out -match 'mod 1932: not in the record' -and $r.Out -match 'A run that writes stops here') $r
Perm @{ 1111 = 'not allowed'; 1932 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Publish', '3')
YesR 'publishing a draft with a mod whose page does not allow it in a collection is refused, and no mutation goes' ($r.Code -eq 1 -and $r.Out -match 'mod 1111 \(Mod 1111\): its page, read 2026-10-27, does not allow it in a collection' -and @(Writes @(Since $n0)).Count -eq 0 -and (State).collection.latest -eq 2) $r
Perm @{ 1111 = 'allowed'; 1932 = 'allowed'; 47618 = 'not stated'; 192001 = 'ours'; 192762 = 'ours' }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Publish', '3', '-WhatIf')
YesR '-Publish -WhatIf names the revision and sends no mutation' ($r.Code -eq 0 -and $r.Out -match 'publishRevision\(revisionId: "900003"\)' -and @(Writes @(Since $n0)).Count -eq 0) $r

# The record publisher verified draft 3 before calling -Publish. Nexus can
# reuse its number, or return different bytes for the same ID (#5189).
$receipt = Join-Path $T 'verified-layout.json'
$verified = @{
    slug = 'main'; revision = 12
    sourceSlug = '7essxf'; sourceRevision = 3; domain = 'skyrimspecialedition'; status = 'draft'; revisionId = '900003'
    archiveSize = (Get-Item -LiteralPath $draft3).Length
    archiveMd5 = (Get-FileHash -LiteralPath $draft3 -Algorithm MD5).Hash
    jsonSha256 = (Get-FileHash -LiteralPath (Join-Path $T 'unpacked\collection.json') -Algorithm SHA256).Hash
}
$publishArgs = @('-Publish', '3', '-VerifiedLayout', $receipt)
$original = @{ n = 3; id = 900003; status = 'draft'; archive = $draft3 }
$wrongSource = $verified.Clone()
$wrongSource.sourceRevision = 12
Put $receipt (@{ collection = $wrongSource } | ConvertTo-Json)
$n0 = Count
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'the recorded revision cannot stand in for the Nexus source revision' ($r.Code -eq 1 -and $r.Out -match 'verified layout must identify' -and @(Since $n0).Count -eq 0) $r
Put $receipt (@{ collection = $verified } | ConvertTo-Json)
Control @{ addRevision = @{ n = 3; id = 900999; status = 'draft'; archive = $draft3 } }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'a replacement draft with the same number stops before a write' ($r.Code -eq 1 -and $r.Out -match 'current Nexus draft differs' -and @(Writes @(Since $n0)).Count -eq 0) $r
$changed = Join-Path $T 'changed.7z'
$different = [IO.File]::ReadAllBytes($draft3)
$different[0] = $different[0] -bxor 1
[IO.File]::WriteAllBytes($changed, $different)
Control @{ addRevision = @{ n = 3; id = 900003; status = 'draft'; archive = $changed } }
$n0 = Count
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'different bytes at the same ID and size stop before unpacking or writing' ($r.Code -eq 1 -and $r.Out -match 'draft archive differs' -and @(Writes @(Since $n0)).Count -eq 0) $r
Control @{ addRevision = $original }
$wrongJson = $verified.Clone()
$wrongJson.jsonSha256 = '0' * 64
Put $receipt (@{ collection = $wrongJson } | ConvertTo-Json)
$n0 = Count
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'collection.json must match the layout even when the archive hash matches' ($r.Code -eq 1 -and $r.Out -match 'draft collection\.json differs' -and @(Writes @(Since $n0)).Count -eq 0) $r
Put $receipt (@{ collection = $verified } | ConvertTo-Json)
Control @{ publishedId = 900999 }
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'a matching published revision number with the wrong ID cannot signal success' ($r.Code -eq 1 -and $r.Out -match 'published revision ID differs' -and (State).collection.latest -eq 3) $r
Control @{ publishedId = $null; setLatest = 2; addRevision = $original }
$r = Run 'New-NexusRevision.ps1' $publishArgs
YesR 'the exact verified draft can publish and confirm its ID' ($r.Code -eq 0 -and $r.Out -match 'Revision 3 is published' -and (State).collection.latest -eq 3) $r
Control @{ setLatest = 2; addRevision = $original }

$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Publish', '3')
$mut = @((Since $n0) | Where-Object { $_.path -eq '/v2/graphql' -and ([string]$_.json.query).StartsWith('mutation') }) | Select-Object -First 1
YesR '-Publish publishes the draft with publishRevision and reads it back as the latest' ($r.Code -eq 0 -and $r.Out -match 'Revision 3 is published' -and $null -ne $mut -and $mut.key -eq 'right' -and [string]$mut.json.variables.revisionId -eq '900003' -and (State).collection.latest -eq 3) $r
$r = Run 'New-NexusRevision.ps1' @('-Publish', '3')
YesR 'publishing it again is refused' ($r.Code -eq 1 -and $r.Out -match 'Revision 3 is published, not a draft') $r
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive, '-WhatIf')
YesR 'starting from revision 2 once 3 is published is refused' ($r.Code -eq 1 -and $r.Out -match 'this starts from revision 3, the latest published') $r

}

if ($Part -eq 'light') {
# Revision 3, made and published by the script from revision 2.
$r = Run 'New-NexusRevision.ps1' @('-From', $baseArchive, '-Mod', '192762', '-FileId', '812346', '-Archive', $newFileArchive)
YesR 'revision 3 is made as a draft first' ($r.Code -eq 0 -and $r.Out -match 'revision 3, draft, id 900003') $r
# Its archive is kept apart, because each run clears the scratch folder it was built in.
$draft3 = Join-Path $T 'draft\collection_7essxf_3_.7z'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $draft3) | Out-Null
Copy-Item -LiteralPath (Join-Path $T 'scratch\nexus-revision-7essxf\out\collection_3.7z') -Destination $draft3
Control @{ addRevision = @{ n = 3; id = 900003; status = 'draft'; archive = $draft3 } }
$x = Join-Path $T 'unpacked'
& $sz x -y ('-o' + $x) $draft3 | Out-Null
$r = Run 'New-NexusRevision.ps1' @('-Publish', '3')
YesR '  and published' ($r.Code -eq 0 -and $r.Out -match 'Revision 3 is published' -and (State).collection.latest -eq 3) $r
Put $ruJson '[{"rule":true,"name":"cheddars_mashups.esl","after":["RaceCompatibility.esm"]}]'

# Issue #2979: -SetLight and -ClearLight. The fishing mod's archive holds two
# plugins in a folder of its own, as a FOMOD's does, one plain and one light;
# the revision it starts from is the one just published with that archive's
# md5 and size, and the layout of it names where each plugin goes.
$fl = Join-Path $T 'light'
$fishMod = Join-Path $fl 'mod\00 Core'
New-Item -ItemType Directory -Force -Path $fishMod | Out-Null
Plugin (Join-Path $fishMod 'FishingInSkyrim.esp') 0x1
Plugin (Join-Path $fishMod 'Fish-Light.esp') 0x201
$fishArc = Join-Path $fl 'Fishing In Skyrim-47618-1-0.7z'
Push-Location (Join-Path $fl 'mod'); & $sz a -t7z -y $fishArc '*' | Out-Null; Pop-Location
$lightCol = Join-Path $fl 'col'
New-Item -ItemType Directory -Force -Path $lightCol | Out-Null
Copy-Item -Path (Join-Path $x '*') -Destination $lightCol -Recurse -Force
& $node.Source -e "const fs=require('fs');const p=process.argv[1];const b=JSON.parse(fs.readFileSync(p,'utf8'));const e=b.mods.find(m=>m.source.fileId===191234);e.source.md5=process.argv[2];e.source.fileSize=Number(process.argv[3]);fs.writeFileSync(p,JSON.stringify(b,undefined,2))" (Join-Path $lightCol 'collection.json') ((Get-FileHash -LiteralPath $fishArc -Algorithm MD5).Hash.ToLowerInvariant()) ((Get-Item -LiteralPath $fishArc).Length)
$lightBase = Join-Path $fl 'collection_7essxf_3_light.7z'
Push-Location $lightCol; & $sz a -t7z -y $lightBase 'bundled' 'collection.json' 'patches' | Out-Null; Pop-Location
$lay = Join-Path $fl 'layout'
function Layout([string]$md5) {
    $rows = @('# Install-NexusRevision.ps1: collection 7essxf revision 3. sha256, size, Nexus file id, path in the game folder.')
    foreach ($n in 'Fish-Light.esp', 'FishingInSkyrim.esp') {
        $f = Join-Path $fishMod $n
        $rows += ((Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLowerInvariant() + "`t" + (Get-Item -LiteralPath $f).Length + "`t191234`tData\" + $n)
    }
    Put (Join-Path $lay 'files.txt') (($rows -join "`r`n") + "`r`n")
    Put (Join-Path $lay 'layout.json') ('{"schema":1,"collection":{"slug":"7essxf","revision":3,"archiveMd5":"' + $md5 + '"}}')
}
Layout ((Get-FileHash -LiteralPath $lightBase -Algorithm MD5).Hash.ToLowerInvariant())
Control @{ serve = @{ '191234' = @{ path = $fishArc; name = (Split-Path -Leaf $fishArc) } } }
# The plugin record the light flags are held to: revision 3's, the one this
# starts from (#4279).
$script:plugRec = Join-Path $fl 'collection-plugins.json'
function PlugRec([int]$rev) { Put $script:plugRec ('{"version":1,"collection":"7essxf","revision":' + $rev + ',"plugins":[{"name":"Fish-Light.esp","size":64,"sha256":"' + (Get-FileHash -LiteralPath (Join-Path $fishMod 'Fish-Light.esp') -Algorithm SHA256).Hash.ToLowerInvariant() + '"}]}') }
PlugRec 2
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Layout', $lay, '-WhatIf')
YesR '-SetLight with the plugin record of another revision is refused, naming both' ($r.Code -eq 1 -and $r.Out -match 'is the plugins of collection revision 2, and this starts from revision 3') $r
Remove-Item -LiteralPath $script:plugRec
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Layout', $lay, '-WhatIf')
YesR '  and with no plugin record at all' ($r.Code -eq 1 -and $r.Out -match 'there is no collection-plugins record at') $r
PlugRec 3
# #6888: a patch on an entry with no list of the files it installs is
# refused, because Vortex would take a copy somebody already had as the
# collection's and never patch it; -Replicate gives the entry its list.
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Layout', $lay, '-WhatIf')
YesR '#6888 -SetLight on an entry with no list of its files is refused, naming -Replicate, before anything is downloaded' ($r.Code -eq 1 -and $r.Out -match 'carries no list of the files it installs' -and $r.Out -match '-Replicate 191234' -and @(Since $n0 | Where-Object { $_.path -eq '/cdn/file/191234' }).Count -eq 0) $r
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Replicate', '191234', '-Layout', $lay, '-WhatIf')
$got = @(Since $n0)
$crcM = [regex]::Match($r.Out, 'patch: FishingInSkyrim\.esp CRC-32 ([0-9A-F]{8})')
$builtL = Join-Path $T 'scratch\nexus-revision-7essxf\out\collection_4.7z'
YesR '-SetLight -Replicate -WhatIf downloads the archive the layout names, lists its files, patches the plugin, builds collection_4.7z and writes nothing' ($r.Code -eq 0 -and $crcM.Success -and $r.Out -match 'flags 0x00000001 -> 0x00000201' -and $r.Out -match 'and 2 more for the light flags' -and $r.Out -match 'file 191234: 2 files, by its basic installer' -and @($got | Where-Object { $_.path -eq '/v3/games/skyrimspecialedition/mod-file-versions/191234/download-link' -and $_.key -eq 'right' }).Count -eq 2 -and @($got | Where-Object { $_.path -eq '/cdn/file/191234' -and $_.key -eq 'none' }).Count -eq 2 -and (Test-Path -LiteralPath $builtL) -and @(Writes $got).Count -eq 0) $r
$xl = Join-Path $T 'unpacked-light'
& $sz x -y ('-o' + $xl) $builtL | Out-Null
$want = Join-Path $fishMod 'FishingInSkyrim.esp'
$crcHas = [regex]::Match((& $sz h -scrcCRC32 $want | Out-String), 'CRC32\s+for data:\s+([0-9A-F]{8})').Groups[1].Value
$md5Fish = (Get-FileHash -LiteralPath $want -Algorithm MD5).Hash.ToLowerInvariant()
$md5Light = (Get-FileHash -LiteralPath (Join-Path $fishMod 'Fish-Light.esp') -Algorithm MD5).Hash.ToLowerInvariant()
& $node.Source -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const e=b.mods.find(m=>m.source.fileId===191234);process.exitCode=e&&e.patches&&e.patches['FishingInSkyrim.esp']===process.argv[2]&&Object.keys(e.patches).length===1&&JSON.stringify(e.hashes)===JSON.stringify([{path:'Fish-Light.esp',md5:process.argv[4]},{path:'FishingInSkyrim.esp',md5:process.argv[3]}])&&Object.keys(e).indexOf('hashes')===Object.keys(e).indexOf('source')+1?0:1" (Join-Path $xl 'collection.json') $crcHas $md5Fish $md5Light
Yes 'its entry lists the files its installer puts in its folder, each with the archive copy''s md5, and patches the plugin under the CRC-32 of the archive''s copy' ($LASTEXITCODE -eq 0 -and $crcM.Groups[1].Value -eq $crcHas)
# #4500: the layout's run left the archive in the download cache, checked by
# size and md5, so the same run downloads nothing and leaves the cache as it
# found it.
$cachedDir = Join-Path $script:nexusCache '191234'
New-Item -ItemType Directory -Force -Path $cachedDir | Out-Null
$cachedFish = Join-Path $cachedDir (Split-Path -Leaf $fishArc)
Copy-Item -LiteralPath $fishArc -Destination $cachedFish -Force
$cachedStamps = Join-Path $script:nexusCache 'md5-passed.tsv'
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Replicate', '191234', '-Layout', $lay, '-WhatIf')
$got = @(Since $n0)
$crcC = [regex]::Match($r.Out, 'patch: FishingInSkyrim\.esp CRC-32 ([0-9A-F]{8})')
YesR '#4500 with the archive in the download cache, -SetLight -Replicate -WhatIf takes it from there and asks Nexus for no download' ($r.Code -eq 0 -and $crcC.Success -and $crcC.Groups[1].Value -eq $crcHas -and $r.Out -match 'file 191234: from the download cache' -and @($got | Where-Object { $_.path -like '*191234*' }).Count -eq 0 -and @(Writes $got).Count -eq 0) $r
Yes '  and the cache keeps the archive and writes no stamps' ((Test-Path -LiteralPath $cachedFish) -and (Get-FileHash -LiteralPath $cachedFish -Algorithm MD5).Hash -eq (Get-FileHash -LiteralPath $fishArc -Algorithm MD5).Hash -and -not (Test-Path -LiteralPath $cachedStamps))
# A cached file that is not the revision's archive is not used, and is not
# this script's to delete: the archive is downloaded and the file stays.
$wrongFish = Join-Path $cachedDir 'Fishing In Skyrim-47618-0-9.7z'
Remove-Item -LiteralPath $cachedFish
[IO.File]::WriteAllBytes($wrongFish, [byte[]](1..200 | ForEach-Object { [byte]($_ % 256) }))
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Replicate', '191234', '-Layout', $lay, '-WhatIf')
$got = @(Since $n0)
YesR '#4500 a cached file of another size or md5 is passed over: the archive is downloaded for both steps' ($r.Code -eq 0 -and $r.Out -notmatch 'from the download cache' -and @($got | Where-Object { $_.path -eq '/cdn/file/191234' }).Count -eq 2) $r
Yes '  and the cache''s file stays as it was' ((Test-Path -LiteralPath $wrongFish) -and (Get-Item -LiteralPath $wrongFish).Length -eq 200)
Remove-Item -LiteralPath $cachedDir -Recurse -Force
# Read back the way Install-NexusRevision.ps1 applies it, with NexusLayout.cs.
$diffPath = Join-Path $xl ('patches\A Fishing Mod, ' + $E + 'dition\FishingInSkyrim.esp.diff')
$applied = Join-Path $fl 'applied.esp'
if (Test-Path -LiteralPath $diffPath) {
    Add-Type -LiteralPath (Join-Path $rel 'NexusLayout.cs')
    $hd = [Thornswood.Layout.NexusLayout]::BsdiffHeader($diffPath)
    $pb = [IO.File]::ReadAllBytes($diffPath)
    $blocks = @(); $at = 32
    foreach ($len in @($hd[0], $hd[1], ($pb.Length - 32 - $hd[0] - $hd[1]))) {
        $bz = Join-Path $fl ('block' + $blocks.Count + '.bz2')
        $block = New-Object byte[] $len; [Array]::Copy($pb, $at, $block, 0, $len); [IO.File]::WriteAllBytes($bz, $block)
        & $sz e -y ('-o' + $fl) $bz | Out-Null
        $blocks += , [IO.File]::ReadAllBytes((Join-Path $fl ('block' + $blocks.Count)))
        $at += $len
    }
    [Thornswood.Layout.NexusLayout]::BsdiffApply($want, $blocks[0], $blocks[1], $blocks[2], $hd[2], $applied)
}
$wb = [IO.File]::ReadAllBytes($want); $ab = if (Test-Path -LiteralPath $applied) { [IO.File]::ReadAllBytes($applied) } else { New-Object byte[] 0 }
$onlyFlag = $ab.Length -eq $wb.Length -and [BitConverter]::ToUInt32($ab, 8) -eq 0x201
for ($i = 0; $onlyFlag -and $i -lt $wb.Length; $i++) { if (($i -lt 8 -or $i -gt 11) -and $ab[$i] -ne $wb[$i]) { $onlyFlag = $false } }
Yes 'the patch, applied as Install-NexusRevision.ps1 applies it, gives the plugin with the light flag and nothing else changed' $onlyFlag
foreach ($case in @(
        @(@('-SetLight', 'Fish-Light.esp', '-Replicate', '191234', '-Layout', $lay), 'is already light in A Fishing Mod', 'a plugin the archive already has light'),
        @(@('-ClearLight', 'Nowhere.esp', '-Layout', $lay), 'puts no Nowhere\.esp in Data', 'a plugin the layout does not place'),
        @(@('-SetLight', 'FishingInSkyrim.esp'), 'need -Layout', 'no -Layout'),
        @(@('-SetLight', 'Fish.esl', '-Layout', $lay), 'is not a plugin file name', 'an .esl'),
        @(@('-SetLight', 'FishingInSkyrim.esp', '-ClearLight', 'FishingInSkyrim.esp', '-Layout', $lay), 'is named more than once', 'one plugin both set and cleared'))) {
    $r = Run 'New-NexusRevision.ps1' (@('-From', $lightBase) + $case[0] + @('-WhatIf'))
    YesR ('-SetLight or -ClearLight on ' + $case[2] + ' is refused') ($r.Code -eq 1 -and $r.Out -match $case[1]) $r
}
# #6888: -Replicate alone gives the entry its list and changes nothing else,
# as the collection-record publisher checks a draft (--check-replicate).
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-Replicate', '191234', '-WhatIf')
$repAfter = Join-Path $T 'replicate-after'; $repBefore = Join-Path $T 'replicate-before'
& $sz x -y ('-o' + $repAfter) $builtL | Out-Null
& $sz x -y ('-o' + $repBefore) $lightBase | Out-Null
$checked = (& $node.Source $js '--check-replicate' $repBefore $repAfter '191234' 2>&1) -join ' '
YesR '#6888 -Replicate -WhatIf builds a revision that only lists the entry''s files, which --check-replicate passes, and writes nothing' ($r.Code -eq 0 -and $r.Out -match 'replicate: its own installer -> 2 file hashes' -and $LASTEXITCODE -eq 0 -and $checked -match 'only the named entries' -and @(Writes @(Since $n0)).Count -eq 0) $r
$checked = (& $node.Source $js '--check-replicate' $repBefore $repAfter '809366' 2>&1) -join ' '
Yes '  and --check-replicate naming another mod stops' ($LASTEXITCODE -eq 1 -and $checked -match 'more than the file hashes|carried file hashes|no one entry|have no file hashes')
foreach ($case in @(
    @(@('-Replicate', '999'), 'no one entry', 'an absent mod'),
    @(@('-Replicate', '0'), 'distinct positive', 'zero'),
    @(@('-Replicate', '191234,191234'), 'distinct positive', 'duplicate targets'),
    @(@('-Replicate', '47618'), 'no one entry', 'a mod number rather than a file id'),
    @(@('-Replicate', '2222'), 'already carries the list', 'an entry that has its list'),
    @(@('-Replicate', '191234', '-RefreshTag', '192762'), 'repairs identities alone', 'a tag repair'),
    @(@('-Replicate', '191234', '-Remove', '47618'), 'named in -Replicate and its mod', 'a mod also taken out'),
    @(@('-Replicate', '191234', '-RemoveFile', '191234'), 'named in -Replicate and in -RemoveFile', 'a file also taken out (#7524)'),
    @(@('-Replicate', '191234', '-Publish', '3'), 'takes no', 'publishing'),
    @(@('-Replicate', '191234', '-Discard', '3'), 'takes no', 'discarding'))) {
    $n0 = Count
    $r = Run 'New-NexusRevision.ps1' (@('-From', $lightBase) + $case[0] + @('-WhatIf'))
    YesR ('#6888 -Replicate rejects ' + $case[2] + ' before writing') ($r.Code -eq 1 -and $r.Out -match $case[1] -and @(Writes @(Since $n0)).Count -eq 0) $r
}
Layout '00000000000000000000000000000000'
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Layout', $lay, '-WhatIf')
YesR 'a layout of another archive is refused' ($r.Code -eq 1 -and $r.Out -match 'is the layout of revision 3 \(archive md5 0{32}\)') $r

# Issue #4070: a draft that is missing a change is discarded and made again.
Control @{ addRevision = @{ n = 4; id = 900004; status = 'draft'; archive = $draft3 } }
$r = Run 'New-NexusRevision.ps1' @('-Discard', '3')
YesR 'discarding a revision that is published is refused' ($r.Code -eq 1 -and $r.Out -match 'Revision 3 is published, not a draft, so there is nothing to discard') $r
$r = Run 'New-NexusRevision.ps1' @('-Discard', '4', '-Rule', $ruJson)
YesR '-Discard with a change is refused' ($r.Code -eq 1 -and $r.Out -match '-Discard throws away a draft that is already there') $r
$r = Run 'New-NexusRevision.ps1' @('-Publish', '4', '-Discard', '4')
YesR '-Publish with -Discard is refused' ($r.Code -eq 1 -and $r.Out -match 'so it takes no -Discard') $r
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Discard', '4', '-WhatIf')
YesR '-Discard -WhatIf names the mutation and sends nothing' ($r.Code -eq 0 -and $r.Out -match 'discardRevision\(collectionId: "515846", revisionNumber: 4\)' -and @(Writes @(Since $n0)).Count -eq 0 -and (State).collection.draft -eq 4) $r
$r = Run 'New-NexusRevision.ps1' @('-From', $lightBase, '-SetLight', 'FishingInSkyrim.esp', '-Layout', $lay)
YesR 'while revision 4 is a draft, a run that writes says how to discard it' ($r.Code -eq 1 -and $r.Out -match 'Revision 4 is already a draft on Nexus\. Publish it with -Publish 4, or discard it with -Discard 4') $r
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-Discard', '4')
$mut = @((Since $n0) | Where-Object { $_.path -eq '/v2/graphql' -and ([string]$_.json.query).StartsWith('mutation') }) | Select-Object -First 1
YesR '-Discard discards the draft with discardRevision and reads back that none is waiting' ($r.Code -eq 0 -and $r.Out -match 'Revision 4 is discarded, and no draft is waiting' -and $null -ne $mut -and $mut.key -eq 'right' -and [string]$mut.json.variables.collectionId -eq '515846' -and [int]$mut.json.variables.revisionNumber -eq 4 -and $null -eq (State).collection.draft -and $null -eq (State).collection.revisions.PSObject.Properties['4']) $r
$r = Run 'New-NexusRevision.ps1' @('-Discard', '4')
YesR 'discarding it again is refused' ($r.Code -eq 1 -and $r.Out -match 'Reading revision 4 was refused') $r

# #6449: repair the published entry's identity without changing its archive.
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-RefreshTag', '192762', '-WhatIf')
$tagAfter = Join-Path $T 'tag-after'
$tagBefore = Join-Path $T 'tag-before'
& $sz x -y ('-o' + $tagAfter) (Join-Path $T 'scratch/nexus-revision-7essxf/out/collection_4.7z') | Out-Null
& $sz x -y ('-o' + $tagBefore) $draft3 | Out-Null
& $node.Source $js '--check-tags' $tagBefore $tagAfter '192762'
YesR '-RefreshTag -WhatIf builds an identity-only repair of the published revision, with no Nexus writes' ($r.Code -eq 0 -and $LASTEXITCODE -eq 0 -and @(Writes @(Since $n0)).Count -eq 0) $r
# #6501: a run with no change switch stops on the "Say which" refusal, and
# that refusal names every switch that would have made a revision, -RefreshTag
# among them, before anything is written.
$n0 = Count
$r = Run 'New-NexusRevision.ps1' @('-WhatIf')
$sayWhich = [regex]::Match($r.Out, 'Say which [^\r\n]*').Value
YesR 'with no change switch it stops and the refusal names -RefreshTag, before writing' ($r.Code -eq 1 -and $sayWhich -match '(?<![A-Za-z])-RefreshTag(?![A-Za-z])' -and @(Writes @(Since $n0)).Count -eq 0) $r
foreach ($case in @(
    @(@('-RefreshTag', '999'), 'no one entry', 'an absent mod'),
    @(@('-RefreshTag', '0'), 'distinct positive', 'zero'),
    @(@('-RefreshTag', '192762,192762'), 'distinct positive', 'duplicate targets'),
    @(@('-RefreshTag', '192762', '-Rule', $ruJson), 'repairs identities alone', 'a rule change'),
    @(@('-RefreshTag', '192762', '-Publish', '3'), 'takes no', 'publishing'),
    @(@('-RefreshTag', '192762', '-Discard', '3'), 'takes no', 'discarding'))) {
    $n0 = Count
    $r = Run 'New-NexusRevision.ps1' ($case[0] + @('-WhatIf'))
    YesR ('-RefreshTag rejects ' + $case[2] + ' before writing') ($r.Code -eq 1 -and $r.Out -match $case[1] -and @(Writes @(Since $n0)).Count -eq 0) $r
}

}

# ---- the key, across every run ---------------------------------------------------
Yes ('no run printed the key, in ' + $script:outs.Count + ' runs') (@($script:outs | Where-Object { $_.Contains($KEY) }).Count -eq 0)
$v = @((State).violations)
Yes 'the stand-in saw no request without the key or the Application headers, and no key sent to storage' ($v.Count -eq 0)
foreach ($x in $v) { Write-Host ('      ' + $x) }
Done
