<#
  test-9014-harness-restore.ps1

      pwsh -NoProfile -File .\tests\test-9014-harness-restore.ps1

  Issue #9014. launcher\tests\test-4693-setup-reader.ps1 was killed at its
  300 s clock on a Linux gate share while its dotnet build waited on NuGet:
  every harness that builds .NET code restored its packages from nuget.org
  inside its own clock, several at once, into an empty package folder, and
  that runner's downloads were slow. scripts\dev\Restore-HarnessPackages.ps1
  now restores them once, before any harness runs, from
  scripts\dev\Install-HarnessTools.ps1.

  This runs the real script with a stand-in dotnet that writes down each
  call and restores nothing, and holds:

    1. it restores each .csproj git tracks once, as it is, in ordinal order,
       and the launcher's project once more for this machine's runtime,
       framework-dependent, with no PublishAot: the project
       tests\Launcher-Csc.ps1's Build-LauncherCode writes, which still sets
       those (checked in its text, so a change there shows here);
    2. every restore keeps its scratch in a folder of its own under the
       scratch folder it is given, and none beside the sources;
    3. every restore runs with --disable-build-servers, and exactly the
       projects with a packages.lock.json restore in locked mode, so no lock
       file is rewritten;
    4. a restore that fails stops it, exit 1, with an error naming the
       project and what dotnet said, and nothing after it is restored;
    5. with no scratch folder it stops, saying so, and restores nothing;
    6. Install-HarnessTools.ps1 runs it and stops when it fails.

  Never connects to anything. Writes only under its own temp folder, which
  it removes.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}

$restore = Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Restore-HarnessPackages.ps1'
$install = Join-Path (Join-Path (Join-Path $repo 'scripts') 'dev') 'Install-HarnessTools.ps1'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('test-9014-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
$null = New-Item -ItemType Directory -Force -Path $tmp
try {
    # The stand-in: one JSON line per call into STANDIN_LOG; a restore of the
    # project named in STANDIN_FAIL prints an error and exits 1.
    $stand = Join-Path $tmp 'dotnet.ps1'
    Set-Content -LiteralPath $stand -Encoding utf8 -Value @'
$line = ConvertTo-Json -Compress -InputObject @($args | ForEach-Object { [string]$_ })
Add-Content -LiteralPath $env:STANDIN_LOG -Value $line -Encoding utf8
if ($env:STANDIN_FAIL -and ([string]$args[1]).Replace('\', '/').EndsWith($env:STANDIN_FAIL)) {
    Write-Output ('error NU1301: Unable to load the service index for source https://api.nuget.org/v3/index.json.')
    exit 1
}
exit 0
'@
    function Invoke-Restore([string]$scratch, [string]$failOn) {
        $log = Join-Path $tmp ('calls-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.txt')
        $null = New-Item -ItemType File -Path $log
        $env:STANDIN_LOG = $log
        $env:STANDIN_FAIL = $failOn
        $saved = $env:RUNNER_TEMP
        try {
            $env:RUNNER_TEMP = $null
            $out = @(& pwsh -NoProfile -File $restore -Dotnet $stand -Scratch $scratch 2>&1 | ForEach-Object { [string]$_ })
            $code = $LASTEXITCODE
        } finally { $env:RUNNER_TEMP = $saved; $env:STANDIN_FAIL = $null }
        $calls = @(Get-Content -LiteralPath $log | Where-Object { $_ } | ForEach-Object { , @(ConvertFrom-Json -InputObject $_) })
        [pscustomobject]@{ Code = $code; Out = $out; Calls = $calls }
    }
    function Get-Arg($call, [string]$prefix) { , [string[]]@($call | Where-Object { $_ -is [string] -and $_.StartsWith($prefix) }) }

    $tracked = [string[]]@(& git -C $repo ls-files -- '*.csproj')
    [Array]::Sort($tracked, [StringComparer]::Ordinal)
    $locked = @($tracked | Where-Object { Test-Path -LiteralPath (Join-Path (Split-Path -Parent (Join-Path $repo $_)) 'packages.lock.json') })
    $rid = [Runtime.InteropServices.RuntimeInformation]::RuntimeIdentifier
    $launcher = 'launcher/app/Thornswood.csproj'
    function Rel($call) { [IO.Path]::GetRelativePath($repo, [string]$call[1]).Replace('\', '/') }

    # 1 to 3
    $scratch = Join-Path $tmp 'scratch'
    $r = Invoke-Restore $scratch ''
    Yes 'it finishes, exit 0' ($r.Code -eq 0)
    Yes ('it restores ' + ($tracked.Count + 1) + ' times: each tracked .csproj, and the launcher for this machine (' + $r.Calls.Count + ')') ($r.Calls.Count -eq $tracked.Count + 1)
    Yes 'each call is a restore of a project in this repository' (@($r.Calls | Where-Object { $_[0] -ne 'restore' -or -not (Test-Path -LiteralPath ([string]$_[1])) }).Count -eq 0)
    $plain = @($r.Calls | Where-Object { -not (Get-Arg $_ '-p:RuntimeIdentifier=').Count } | ForEach-Object { Rel $_ })
    Yes 'each tracked .csproj once as it is, in ordinal order' (($plain -join '|') -ceq ($tracked -join '|'))
    $forRid = @($r.Calls | Where-Object { (Get-Arg $_ '-p:RuntimeIdentifier=').Count })
    Yes 'and the launcher once more, after them' ($forRid.Count -eq 1 -and (Rel $forRid[0]) -ceq $launcher -and [object]::ReferenceEquals($forRid[0], $r.Calls[-1]))
    if ($forRid.Count -eq 1) {
        $c = $forRid[0]
        Yes ('for this machine''s runtime (' + $rid + '), framework-dependent, with no PublishAot') ((Get-Arg $c '-p:RuntimeIdentifier=')[0] -ceq ('-p:RuntimeIdentifier=' + $rid) -and ($c -ccontains '-p:SelfContained=false') -and ($c -ccontains '-p:PublishAot=false'))
    }
    $csc = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'Launcher-Csc.ps1')
    Yes 'Build-LauncherCode still writes that shape: this machine''s RuntimeIdentifier, SelfContained false, no PublishAot' ($csc.Contains("'    <RuntimeIdentifier>' + [Runtime.InteropServices.RuntimeInformation]::RuntimeIdentifier + '</RuntimeIdentifier>'") -and $csc.Contains("'    <SelfContained>false</SelfContained>'") -and $csc -notmatch 'PublishAot')

    $objs = @($r.Calls | ForEach-Object { $o = Get-Arg $_ '-p:BaseIntermediateOutputPath='; if ($o.Count -eq 1) { $o[0].Substring('-p:BaseIntermediateOutputPath='.Length) } else { '' } })
    $under = @($objs | Where-Object { $_ -and [IO.Path]::GetFullPath($_).StartsWith([IO.Path]::GetFullPath($scratch) + [IO.Path]::DirectorySeparatorChar) -and $_.EndsWith([string][IO.Path]::DirectorySeparatorChar) })
    Yes 'every restore keeps its scratch in a folder under the scratch folder given' ($under.Count -eq $r.Calls.Count)
    Yes 'a folder of its own for each restore' (@($objs | Sort-Object -Unique).Count -eq $r.Calls.Count)
    Yes 'none beside the sources: no scratch folder is in the repository' (@($objs | Where-Object { $_ -and [IO.Path]::GetFullPath($_).StartsWith([IO.Path]::GetFullPath($repo) + [IO.Path]::DirectorySeparatorChar) }).Count -eq 0)

    Yes 'every restore runs with --disable-build-servers, quietly' (@($r.Calls | Where-Object { ($_ -ccontains '--disable-build-servers') -and ($_ -ccontains '-v:q') }).Count -eq $r.Calls.Count)
    $lockedSeen = @($r.Calls | Where-Object { $_ -ccontains '--locked-mode' } | ForEach-Object { Rel $_ })
    Yes ('exactly the projects with a packages.lock.json restore in locked mode (' + ($locked -join ', ') + ')') ($locked.Count -gt 0 -and (($lockedSeen | Sort-Object) -join '|') -ceq (($locked | Sort-Object) -join '|'))
    Yes 'it says each project it restored' (@($r.Out | Where-Object { $_ -like 'restored *' }).Count -eq $r.Calls.Count)

    # 4
    $failOn = 'launcher/tests/window-starts/WindowStarts.csproj'
    $f = Invoke-Restore (Join-Path $tmp 'scratch-fail') $failOn
    Yes 'a failed restore stops it, exit 1' ($f.Code -eq 1)
    Yes 'with an error naming the project' (@($f.Out | Where-Object { $_ -like ('::error::could not restore ' + $failOn + '*') }).Count -eq 1)
    Yes 'and what dotnet said' (@($f.Out | Where-Object { $_ -like '*error NU1301*' }).Count -eq 1)
    $at = [Array]::IndexOf($tracked, $failOn)
    Yes 'nothing after it is restored' ($at -ge 0 -and $f.Calls.Count -eq $at + 1)

    # 5
    $n = Invoke-Restore '' ''
    Yes 'with no scratch folder it stops, exit 1, saying so' ($n.Code -eq 1 -and @($n.Out | Where-Object { $_ -like '::error::RUNNER_TEMP is not set*' }).Count -eq 1)
    Yes 'and restores nothing' ($n.Calls.Count -eq 0)

    # 6
    $tools = Get-Content -Raw -LiteralPath $install
    Yes 'Install-HarnessTools.ps1 runs it and stops when it fails' ($tools -match "(?m)^& \(Join-Path \`$PSScriptRoot 'Restore-HarnessPackages\.ps1'\)\r?\nif \(\`$LASTEXITCODE -ne 0\) \{ exit \`$LASTEXITCODE \}")
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host "$script:pass passed, $script:fail failed"
if ($script:fail) { exit 1 }
exit 0
