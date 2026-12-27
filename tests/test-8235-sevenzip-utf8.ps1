<#
  test-8235-sevenzip-utf8.ps1

      pwsh -NoProfile -File .\tests\test-8235-sevenzip-utf8.ps1

  #8235. New-NexusRevision.ps1 and Copy-NexusRevision.ps1 list a collection
  archive with 7-Zip and compare the folder names with the revision before.
  7-Zip wrote that list in the OEM code page, and .NET read it in the code
  page of the console the script ran in. Where the two differed (a console
  set to UTF-8), a folder named "A Fishing Mod, Edition" with an acute E came
  back with another letter in its place, and -SetLight -Replicate stopped
  with "the new archive does not hold the same files and folders". Seen on 7
  Dec 2026 on the Windows runner, once #7654 ran the scripts inside the
  harness's own process, which has the runner's console.

  WHAT THIS HOLDS:
    1. every 7-Zip call in New-NexusRevision.ps1, Copy-NexusRevision.ps1,
       Install-NexusRevision.ps1 and NexusModPlan.ps1 gives it -sccUTF-8,
       right after its command, and every place that starts one of those
       tools reads its output and errors as UTF-8;
    2. New-NexusRevision's and Copy-NexusRevision's Get-ArchivePaths, run in
       a pwsh of its own with a console of its own, list that folder by its
       right name whether the console is set to UTF-8 (65001) or to the OEM
       code page an English Windows has (437). A console of its own, so this
       never changes the code page of the console other harnesses share.
       Off Windows the console has no code page to set, and the list is read
       once as it is.

  -Repo points it at another checkout, which is how it was shown to fail on
  main before the change.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent $Here }
$rel = Join-Path $Repo 'scripts/release'
. (Join-Path $PSScriptRoot 'Windows.ps1')

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

# 1. What the scripts say.
$names = @('New-NexusRevision.ps1', 'Copy-NexusRevision.ps1', 'Install-NexusRevision.ps1', 'NexusModPlan.ps1')
foreach ($name in $names) {
    $path = Join-Path $rel $name
    $tokens = $null; $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$errors)
    Yes "$name parses" ($errors.Count -eq 0)
    $lines = @([IO.File]::ReadAllLines($path))
    # A 7-Zip call: Invoke-Tool with the 7-Zip found for it, or (NexusModPlan)
    # the arguments a ProcessStartInfo for $SevenZip is given.
    $calls = @($lines | Where-Object { $_ -match 'Invoke-Tool \$(sz|psz|script:SevenZip)\b' -or $_ -match "foreach \(\`$a in @\('[a-z]'" })
    Yes "$name makes 7-Zip calls this can see" ($calls.Count -gt 0)
    $bad = @($calls | Where-Object { $_ -notmatch "@\('[a-z]', '-sccUTF-8'," })
    Yes ("  each of its {0} gives 7-Zip -sccUTF-8 right after the command{1}" -f $calls.Count, $(if ($bad) { ': not ' + (($bad | ForEach-Object { $_.Trim() }) -join ' | ') } else { '' })) ($bad.Count -eq 0)
    $direct = @($lines | Where-Object { $_ -match '&\s*\$(sz|psz|SevenZip|script:SevenZip)\b' })
    Yes '  and none runs 7-Zip with &, which would read its output in the console''s code page' ($direct.Count -eq 0)
    $starts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$psi.RedirectStandardOutput' }, $true))
    $outs = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$psi.StandardOutputEncoding' -and $n.Right.Extent.Text -match 'UTF8Encoding' }, $true))
    $errs = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$psi.StandardErrorEncoding' -and $n.Right.Extent.Text -match 'UTF8Encoding' }, $true))
    Yes ("  each of its {0} redirected tool start reads output and errors as UTF-8" -f $starts.Count) ($starts.Count -gt 0 -and $outs.Count -eq $starts.Count -and $errs.Count -eq $starts.Count)
}

# 2. What the listing reads, in a console of its own.
. (Join-Path $rel 'SevenZip.ps1')
$sz = Find-SevenZip
Yes "7-Zip is on this machine ($(Get-SevenZipLooked))" ([bool]$sz)
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-8235-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    if ($sz) {
        $folder = 'A Fishing Mod, ' + [char]0x00C9 + 'dition'
        $src = Join-Path $T 'src'
        New-Item -ItemType Directory -Force -Path (Join-Path $src $folder) | Out-Null
        [IO.File]::WriteAllText((Join-Path (Join-Path $src $folder) 'FishingInSkyrim.esp'), 'x')
        $archive = Join-Path $T 'collection_3.7z'
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $sz
        foreach ($a in @('a', '-t7z', '-y', $archive, $folder)) { [void]$psi.ArgumentList.Add($a) }
        $psi.WorkingDirectory = $src
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
        $p = [Diagnostics.Process]::Start($psi)
        $e = $p.StandardError.ReadToEndAsync(); [void]$p.StandardOutput.ReadToEnd(); $p.WaitForExit()
        Yes '7-Zip packs a folder named with an acute E' ($p.ExitCode -eq 0 -and (Test-Path -LiteralPath $archive))

        # The child defines the script's own Invoke-Tool and Get-ArchivePaths
        # from its text, sets its console's code page, lists the archive, and
        # writes each path with every letter outside ASCII as \uXXXX, so what
        # comes back here does not rest on any code page either.
        $child = Join-Path $T 'list.ps1'
        [IO.File]::WriteAllText($child, @'
param([string]$Script, [string]$SevenZip, [string]$Archive, [int]$CodePage)
$ErrorActionPreference = 'Stop'
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($Script, [ref]$tokens, [ref]$errors)
foreach ($f in @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in @('Invoke-Tool', 'Get-ArchivePaths') }, $true))) {
    . ([scriptblock]::Create($f.Extent.Text))
}
if ($CodePage) {
    [Console]::OutputEncoding = [Text.Encoding]::GetEncoding($CodePage)
    'codepage ' + [Console]::OutputEncoding.CodePage
}
foreach ($path in @(Get-ArchivePaths $SevenZip $Archive)) {
    $sb = New-Object Text.StringBuilder
    foreach ($c in $path.ToCharArray()) { if ([int]$c -lt 128) { [void]$sb.Append($c) } else { [void]$sb.Append(('\u{0:X4}' -f [int]$c)) } }
    'path ' + $sb.ToString()
}
exit 0
'@)
        $pwsh = Get-BoxPowerShell
        # The folder's acute E, U+00C9, as the child writes it.
        $want = 'path A Fishing Mod, ' + [char]92 + 'u00C9dition'
        $pages = if ($OnWindows) { @(65001, 437) } else { @(0) }
        foreach ($script in @('New-NexusRevision.ps1', 'Copy-NexusRevision.ps1')) {
            foreach ($cp in $pages) {
                $psi = New-Object Diagnostics.ProcessStartInfo
                $psi.FileName = $pwsh
                foreach ($a in @('-NoProfile', '-NonInteractive', '-File', $child, '-Script', (Join-Path $rel $script), '-SevenZip', $sz, '-Archive', $archive, '-CodePage', [string]$cp)) { [void]$psi.ArgumentList.Add($a) }
                # CreateNoWindow gives the child a console of its own, with no window.
                $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
                $psi.StandardOutputEncoding = New-Object Text.UTF8Encoding($false); $psi.StandardErrorEncoding = New-Object Text.UTF8Encoding($false)
                $p = [Diagnostics.Process]::Start($psi)
                $e = $p.StandardError.ReadToEndAsync(); $o = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
                $said = @(($o -replace "`r", '') -split "`n" | Where-Object { $_ })
                $how = if ($cp) { "with its console set to code page $cp" } else { 'as its console is' }
                if ($cp) { Yes "  ${script}: the child's console took code page $cp" ($said -contains "codepage $cp") }
                $ok = $p.ExitCode -eq 0 -and ($said -contains $want) -and ($said -contains ($want + "\FishingInSkyrim.esp"))
                Yes ("{0}'s Get-ArchivePaths, {1}, names the folder with its acute E{2}" -f $script, $how, $(if (-not $ok) { ': it said ' + (($said + @($e.Result.Trim(), ("exit " + $p.ExitCode))) -join " | ") } else { '' })) $ok
            }
        }
    }
} finally {
    if (Test-Path -LiteralPath $T) { Remove-Item -LiteralPath $T -Recurse -Force }
}

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail -gt 0) { exit 1 }
exit 0
