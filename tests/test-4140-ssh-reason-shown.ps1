<#
  test-4140-ssh-reason-shown.ps1

      pwsh -NoProfile -File .\tests\test-4140-ssh-reason-shown.ps1

  #4140. Send-Script.ps1 started the far side as pwsh -EncodedCommand with
  its output going back over ssh. pwsh started that way writes its errors,
  warnings and verbose lines on standard error as CLIXML: a "#< CLIXML"
  line, then XML. PowerShell here reads a native command's standard error as
  CLIXML once its first line says so, so when the connection broke after the
  far side had begun that, ssh's own line about the break was read as more
  XML. Every dropped connection came back as "Cannot process the XML ...
  Data at the root level is invalid", never as what ssh said. The far side
  now gets -OutputFormat Text, which has it write those lines as text.

  A stand-in ssh, first on PATH, takes the command line Send-Script built
  and runs it with this PowerShell, the way the box's sshd would. When the
  test asks, it then breaks the connection: it hands back only the first
  half of what the far side wrote on standard error, then the line OpenSSH
  writes for a reset connection, and exits 255. The real
  Invoke-ThornswoodRemote makes every call.

    A  a connection that breaks while the far side writes an error: ssh's
       own line comes back, as text, with exit 255;
    B  a far side that fails on a whole connection: its error comes back
       as text, with the far side's exit code, and its output and warning
       too;
    C  a script over the length limit, sent by scp and run by the runner:
       the same as A;
    D  every command line Send-Script builds for the far side is made by
       one function, and that function adds -OutputFormat Text;
    E  the check sees the old state: with -OutputFormat Text taken out, A
       gives the XML error and not ssh's line;
    F  no script under scripts\ (its tests aside) writes its own far pwsh
       line: each builds it with Get-ThornswoodFarCommand (#7674), the
       release and one-off scripts (Go.ps1, Publish-Server.ps1,
       Fix-Voice.ps1) as well as scripts\ops and scripts\vps.

  Nothing leaves this machine. Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Windows.ps1')
$pwshExe = Get-BoxPowerShell
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

$reset = 'client_loop: send disconnect: Connection reset'
$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4140-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$saved = @{ PATH = $env:PATH; CUT = $env:TS4140_CUT; PWSH = $env:TS4140_PWSH; DISK = $env:TS4140_DISK }
try {
    $bin = Join-Path $T 'bin'
    $disk = Join-Path $T 'disk'
    New-Item -ItemType Directory -Force -Path $bin, $disk, (Join-Path $T 'scripts') | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'scripts\vps') -Destination (Join-Path $T 'scripts\vps') -Recurse
    $vps = Join-Path $T 'scripts\vps'

    # The stand-in box. ssh: the last word is the command line, which it runs
    # with this PowerShell, the C:\Windows\Temp paths taken to a folder here.
    # scp: copies its file to that folder. The check in C that the runner ran
    # is the whole connection's exit code, which only the far script gives.
    $standIn = Join-Path $T 'stand-in.ps1'
    [IO.File]::WriteAllText($standIn, @'
$words = @($args)
$disk = $env:TS4140_DISK
$sep = $disk + [IO.Path]::DirectorySeparatorChar
if ($words[0] -eq 'scp') {
    $to = $words[-1].Substring($words[-1].IndexOf(':') + 1).Replace('C:/Windows/Temp/', $sep).Replace('C:/Windows/Temp', $disk)
    Copy-Item -LiteralPath $words[-2] -Destination $to
    exit 0
}
$line = [string]$words[-1]
$parts = $line.Split(' ')
if ($parts[0] -ne 'pwsh') { [Console]::Error.WriteLine('stand-in: not a pwsh command line'); exit 2 }
$i = [Array]::IndexOf($parts, '-EncodedCommand')
$text = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($parts[$i + 1])).Replace('C:\Windows\Temp\', $sep).Replace('C:\Windows\Temp', $disk)
$parts[$i + 1] = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($text))
$psi = New-Object Diagnostics.ProcessStartInfo $env:TS4140_PWSH
foreach ($p in $parts[1..($parts.Count - 1)]) { $psi.ArgumentList.Add($p) }
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$p = [Diagnostics.Process]::Start($psi)
$errTask = $p.StandardError.ReadToEndAsync()
$out = $p.StandardOutput.ReadToEnd()
$p.WaitForExit()
$err = $errTask.Result
[Console]::Out.Write($out)
if ($env:TS4140_CUT -eq '1') {
    [Console]::Error.Write($err.Substring(0, [int]($err.Length / 2)))
    [Console]::Error.Write("`nclient_loop: send disconnect: Connection reset`n")
    exit 255
}
[Console]::Error.Write($err)
exit $p.ExitCode
'@)
    $q = $pwshExe.Replace('"', '')
    if ($OnWindows) {
        [IO.File]::WriteAllText((Join-Path $bin 'ssh.cmd'), ('@"' + $q + '" -NoProfile -NonInteractive -File "' + $standIn + '" %*') + "`r`n", (New-Object Text.ASCIIEncoding))
        [IO.File]::WriteAllText((Join-Path $bin 'scp.cmd'), ('@"' + $q + '" -NoProfile -NonInteractive -File "' + $standIn + '" scp %*') + "`r`n", (New-Object Text.ASCIIEncoding))
    } else {
        foreach ($n in 'ssh', 'scp') {
            $f = Join-Path $bin $n
            $more = $(if ($n -eq 'scp') { ' scp' } else { '' })
            [IO.File]::WriteAllText($f, ('#!/bin/sh' + "`n" + 'exec "' + $q + '" -NoProfile -NonInteractive -File "' + $standIn + '"' + $more + ' "$@"') + "`n", (New-Object Text.ASCIIEncoding))
            & chmod 755 $f
        }
    }
    $env:PATH = $bin + [IO.Path]::PathSeparator + $env:PATH
    $env:TS4140_PWSH = $pwshExe
    $env:TS4140_DISK = $disk

    # The far side: one line of output, a warning, then an error that ends it.
    $farScript = "'far side output'`nWrite-Warning 'far side warning'`nWrite-Error 'the far side failed here'`nexit 7"
    $long = $farScript + "`n# " + ('x' * 7000)

    function Call([string]$script, [string]$cut) {
        $env:TS4140_CUT = $cut
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = @(Invoke-ThornswoodRemote -Target 'tester@box.invalid' -Script $script) }
        finally { $ErrorActionPreference = $eap }
        $rc = $LASTEXITCODE
        $lines = @($o | ForEach-Object { if ($_ -is [Management.Automation.ErrorRecord]) { $_.Exception.Message } else { [string]$_ } })
        return [pscustomobject]@{ Code = $rc; Text = ($lines -join "`n") }
    }
    function Show($r) { Write-Host ('      it gave (exit ' + $r.Code + '): ' + ($r.Text -replace "`n", ' | ')) }

    . (Join-Path $vps 'Send-Script.ps1')

    # ---- A ------------------------------------------------------------------
    $a = Call $farScript '1'
    $ok = $a.Code -eq 255 -and $a.Text.Contains($reset) -and $a.Text -notmatch 'Cannot process the XML'
    Yes 'A  a connection that breaks while the far side writes an error: ssh''s own line comes back, exit 255' $ok
    if (-not $ok) { Show $a }

    # ---- B ------------------------------------------------------------------
    $b = Call $farScript ''
    $ok = $b.Code -eq 7 -and $b.Text.Contains('the far side failed here') -and $b.Text.Contains('far side output') -and $b.Text.Contains('far side warning') -and $b.Text -notmatch 'Cannot process the XML'
    Yes 'B  a far side that fails on a whole connection: its error, output and warning come back, exit 7' $ok
    if (-not $ok) { Show $b }

    # ---- C ------------------------------------------------------------------
    $c = Call $long '1'
    $ok = $c.Code -eq 255 -and $c.Text.Contains($reset) -and $c.Text -notmatch 'Cannot process the XML'
    Yes 'C  a script sent by scp and run by the runner, broken the same way: ssh''s own line, exit 255' $ok
    if (-not $ok) { Show $c }
    $c2 = Call $long ''
    $ok = $c2.Code -eq 7 -and $c2.Text.Contains('the far side failed here')
    Yes '   and on a whole connection its error and exit code come back' $ok
    if (-not $ok) { Show $c2 }

    # ---- D ------------------------------------------------------------------
    $src = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Send-Script.ps1'))
    $ast = $L::ParseInput($src, [ref]$null, [ref]$null)
    $made = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $n.Value -match '-EncodedCommand' }, $true))
    $inFn = @($made | Where-Object {
        $p = $_.Parent
        while ($p -and -not ($p -is [System.Management.Automation.Language.FunctionDefinitionAst])) { $p = $p.Parent }
        $p -and $p.Name -eq 'Get-ThornswoodFarCommand' })
    Yes ('D  every -EncodedCommand line is made in Get-ThornswoodFarCommand (' + $inFn.Count + ' of ' + $made.Count + ')') ($made.Count -ge 1 -and $inFn.Count -eq $made.Count)
    $have = [bool](Get-Command Get-ThornswoodFarCommand -ErrorAction SilentlyContinue)
    Yes '   and that line ends with -OutputFormat Text' ($have -and (Get-ThornswoodFarCommand -Script 'x') -match ' -EncodedCommand \S+ -OutputFormat Text$' -and (Get-ThornswoodFarCommand -Script 'x' -Bypass) -match '^pwsh -NoProfile -ExecutionPolicy Bypass -EncodedCommand \S+ -OutputFormat Text$')
    $calls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Get-ThornswoodFarCommand' }, $true))
    Yes ('   and Send-Script calls it for every far command line it sends (' + $calls.Count + ')') ($calls.Count -eq 4)

    # ---- E ------------------------------------------------------------------
    $oldPath = Join-Path $vps 'Send-Script-old.ps1'
    $old = $src.Replace(" + ' -OutputFormat Text'", '')
    [IO.File]::WriteAllText($oldPath, $old)
    . $oldPath
    $e = Call $farScript '1'
    $ok = $old -ne $src -and $e.Code -eq 255 -and -not $e.Text.Contains($reset) -and $e.Text -match 'Cannot process the XML'
    Yes 'E  with -OutputFormat Text taken out, A gives the XML error and not ssh''s line' $ok
    if (-not $ok) { Show $e }

    # ---- F ------------------------------------------------------------------
    # #7674: scripts that sent their own pwsh line over ssh, without
    # Get-ThornswoodFarCommand, lost ssh's reason the same way. No script under
    # scripts\ writes a far pwsh line of its own now (scripts\tests holds the
    # fakes the harnesses stand in for the box with); the scan is shown the
    # old shapes first, so it is known to catch them.
    $own = {
        param([string]$Text)
        $a = $L::ParseInput($Text, [ref]$null, [ref]$null)
        @($a.FindAll({ param($n)
            ($n -is [System.Management.Automation.Language.StringConstantExpressionAst] -or $n -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) -and
            -not ($n.Parent -is [System.Management.Automation.Language.ExpandableStringExpressionAst]) -and
            $n.Value -match '(?i)-NoProfile\b[^\r\n]*-EncodedCommand\b' }, $true) | Where-Object {
            $p = $_.Parent
            while ($p -and -not ($p -is [System.Management.Automation.Language.FunctionDefinitionAst])) { $p = $p.Parent }
            -not ($p -and $p.Name -eq 'Get-ThornswoodFarCommand') })
    }
    $shapes = @(
        '$out = Invoke-ThornswoodNative { & ssh @ssh "$User@$Vps" "pwsh -NoProfile -EncodedCommand $enc" } 2>&1',
        '$line = $pre + $pwshExe + '' -NoProfile -EncodedCommand '' + $b64',
        '    $out = @(Invoke-ThornswoodNative { & ssh @ssh $target "pwsh -NoProfile -EncodedCommand $enc" } | ForEach-Object { "$_".Trim() })')
    Yes ('F  the scan finds the three shapes these scripts used (' + @($shapes | Where-Object { @(& $own $_).Count -eq 1 }).Count + ' of 3)') (@($shapes | Where-Object { @(& $own $_).Count -eq 1 }).Count -eq 3)
    $scripts = Join-Path $repo 'scripts'
    $tests = Join-Path $scripts 'tests'
    $files = @(Get-ChildItem -LiteralPath $scripts -Filter '*.ps1' -File -Recurse | Where-Object { -not $_.FullName.StartsWith($tests + [IO.Path]::DirectorySeparatorChar) })
    $left = @(foreach ($f in $files) { foreach ($s in @(& $own ([IO.File]::ReadAllText($f.FullName)))) { $f.FullName.Substring($scripts.Length + 1) + ':' + $s.Extent.StartLineNumber } })
    $read = @('release\Go.ps1', 'release\Publish-Server.ps1', 'oneoff\Fix-Voice.ps1', 'ops\Chargen-Log.ps1', 'vps\Get-Logs.ps1' | Where-Object { Test-Path -LiteralPath (Join-Path $scripts $_) })
    Yes ('   and no script under scripts\ builds a far pwsh line but Send-Script.ps1 (' + $files.Count + ' read; ' + ($left -join ', ') + ')') ($files.Count -gt 300 -and $read.Count -eq 5 -and $left.Count -eq 0)
} finally {
    $env:PATH = $saved.PATH; $env:TS4140_CUT = $saved.CUT; $env:TS4140_PWSH = $saved.PWSH; $env:TS4140_DISK = $saved.DISK
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
