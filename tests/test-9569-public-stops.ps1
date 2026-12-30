<#
  test-9569-public-stops.ps1

      pwsh -NoProfile -File .\tests\test-9569-public-stops.ps1

  #9569: an error the Nexus revision scripts do not catch still ends them
  with a STOP line that says why, and every STOP line is fit for the public
  log.

  WHY. Publish-CollectionRecord.ps1 puts only its steps' STOP lines in
  collection-record.yml's log, which anybody can read; the rest of a step's
  output stays on the runner and is gone once the run ends. On 29 Dec
  revision 7's lay-out (Install-NexusRevision.ps1) ended with exit 1 and no
  STOP line, so nothing anywhere said why. And a STOP line can quote an
  error's message, which can hold a signed download link or the key.

  It checks:
    S  Format-NexusPublicText (Nexus.ps1) keeps a link's host and path and
       drops its query, cuts the key in use and any apikey=, key:, token:,
       md5= or expires= value, and leaves a plain sentence as it is; and
       Select-NexusStopText gives a step's whole STOP message, every line
       of it and nothing printed before it, each line made fit for the
       public log (the 29 Dec stop that listed mods with no rule between
       them showed only its first line, so it named none)
    T  Install-NexusRevision.ps1 and New-NexusRevision.ps1 each have a trap
       that hands an uncaught error to Die, and their Die says the message
       through Format-NexusPublicText
    R  each script's own Die and trap, run on an uncaught error that quotes
       a signed link and the key: a STOP line naming the error and its
       line, no query and no key in the output, exit 1, and a caught error
       still caught by its own try
#>
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond, [string]$detail = '') {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what$(if ($detail) { ': ' + $detail })" }
}

$nexus = Join-Path $Repo 'scripts/release/Nexus.ps1'
$key = 'Kx7Q2mZp9WvL4tRb8NcY3sHd'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('tw-9569-stops-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
try {
    # ---------------------------------------------------------------- S ----
    $env:THORNSWOOD_NEXUS_API_KEY = $key
    . $nexus
    $link = 'https://cf-files.nexus-cdn.com/skyrimspecialedition/7900/Hunterborn.7z?md5=Zq9x8Aa&expires=1799999999&user_id=4'
    $a = Format-NexusPublicText ('Downloading file 24181 got no answer from ' + $link + ': the connection was reset')
    Yes 'S1 a link keeps its host and path' ($a -match 'https://cf-files\.nexus-cdn\.com/skyrimspecialedition/7900/Hunterborn\.7z') $a
    Yes 'S2 and loses its query' ($a -notmatch 'md5|expires|user_id|Zq9x8Aa|1799999999') $a
    $b = Format-NexusPublicText ('Nexus refused the key ' + $key + ' at /v3/collections')
    Yes 'S3 the key in use is cut' ($b -notmatch [regex]::Escape($key) -and $b -match '\[the key\]') $b
    $c = Format-NexusPublicText 'apikey=abc123def456 key: s3cr3tvalue token=xyz.987 md5=ffee00 expires: 17000'
    Yes 'S4 apikey=, key:, token=, md5= and expires: values are cut' ($c -notmatch 'abc123def456|s3cr3tvalue|xyz\.987|ffee00|17000') $c
    $d = 'The value cannot be an empty string. (Parameter ''path'') (line 572)'
    Yes 'S5 a plain sentence is left as it is' ((Format-NexusPublicText $d) -eq $d) (Format-NexusPublicText $d)
    Yes 'S6 nothing in, nothing out' ((Format-NexusPublicText '') -eq '')
    $out = "laying out revision 7`n  412 archives`nSTOP. No mod rule says which of these Vortex deploys last, and they share files, so which copy Vortex keeps depends on its own state:`n  Bowgasm SE / Hunterborn (3 files)`n  Common Clothes / Immersive Armors (12 files)`nGive each pair a mod rule, from $link`n`n"
    $st = @(Select-NexusStopText $out)
    Yes 'S7 a stop keeps every line of its message' ($st.Count -eq 4 -and $st[1] -match 'Bowgasm SE / Hunterborn' -and $st[2] -match 'Common Clothes' -and $st[3] -match '^Give each pair') ($st -join ' | ')
    Yes 'S8 and nothing printed before it' ($st[0] -match '^STOP\.' -and ($st -join ' ') -notmatch '412 archives') ($st -join ' | ')
    Yes 'S9 each line is made fit for a public log' (($st -join ' ') -notmatch 'md5|expires|Zq9x8Aa' -and ($st -join ' ') -match 'Hunterborn\.7z\?\.\.\.') ($st -join ' | ')
    Yes 'S10 output with no stop gives nothing' (@(Select-NexusStopText "all laid out`n").Count -eq 0)
    Remove-Item Env:THORNSWOOD_NEXUS_API_KEY

    # ---------------------------------------------------------- T and R ----
    $n = 0
    foreach ($name in @('Install-NexusRevision', 'New-NexusRevision')) {
        $n++
        $path = Join-Path $Repo ('scripts/release/' + $name + '.ps1')
        $tokens = $null; $errs = $null
        $ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$errs)
        $die = @($ast.FindAll({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'Die' }, $false))
        $traps = @($ast.EndBlock.Traps)
        Yes "T$n.1 $name has one Die" ($die.Count -eq 1)
        Yes "T$n.2 $name has a trap at the script's top that hands the error to Die" ($traps.Count -eq 1 -and $traps[0].Extent.Text -match '\bDie\b')
        Yes "T$n.3 its Die says the message through Format-NexusPublicText" ($die.Count -eq 1 -and $die[0].Extent.Text -match 'Format-NexusPublicText')
        if ($die.Count -ne 1 -or $traps.Count -ne 1) { continue }
        $child = Join-Path $tmp ($name + '-child.ps1')
        $body = @(
            '$ErrorActionPreference = ''Stop''',
            '$NoPause = $true',
            '$script:Done = New-Object Collections.Generic.List[string]',
            ('. ''' + $nexus.Replace("'", "''") + ''''),
            $die[0].Extent.Text,
            $traps[0].Extent.Text,
            'try { throw ''caught by its own try'' } catch { Write-Host (''still caught: '' + $_.Exception.Message) }',
            ('throw (''Downloading file 24181 got no answer from ' + $link + ' with the key ' + $key + ''')'),
            'Write-Host ''not reached'''
        ) -join "`n"
        [IO.File]::WriteAllText($child, $body)
        $env:THORNSWOOD_NEXUS_API_KEY = $key
        $out = (& pwsh -NoProfile -NonInteractive -File $child 2>&1 | Out-String)
        $code = $LASTEXITCODE
        Remove-Item Env:THORNSWOOD_NEXUS_API_KEY
        Yes "R$n.1 $name ends an uncaught error with a STOP line that names it" ($out -match 'STOP\. Downloading file 24181 got no answer') $out
        Yes "R$n.2 and the line it came from" ($out -match 'STOP\..*\(line \d+\)') $out
        Yes "R$n.3 with no query of the link and no key in the output" ($out -notmatch 'md5=|expires=|Zq9x8Aa' -and $out -notmatch [regex]::Escape($key)) $out
        Yes "R$n.4 exit 1, and nothing after it runs" ($code -eq 1 -and $out -notmatch 'not reached') ("exit $code")
        Yes "R$n.5 a caught error is still caught by its own try" ($out -match 'still caught: caught by its own try') $out
    }
}
finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
