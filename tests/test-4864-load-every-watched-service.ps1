<#
  test-4864-load-every-watched-service.ps1

      pwsh -NoProfile -File .\tests\test-4864-load-every-watched-service.ps1

  #4864. scripts\vps\vps-load.ps1, the load record, said its services were
  "The same seven the watchdog looks after, in the same order", but its list
  was written by hand and the watchdog, scripts\vps\Watch-Services.ps1, had
  since taken on the ssh bridge, the Cloudflare tunnel and MongoDB. So the
  record had no columns for them and Read-Load.ps1 could never say what they
  cost or whether they ran.

  This reads both scripts with PowerShell's parser and runs neither. The
  watchdog is the here-string Watch-Services.ps1 puts on the box, so its list
  is read from that string's text:

    A  the record's services are the watchdog's, by name and in its order
       (the watchdog's "dev game" is the record's devgame), MongoDB first as
       the watchdog puts it;
    B  each one the watchdog asks on a port is found by the same port in the
       record, and the two it does not (Caddy, the bot) are found otherwise;
    C  neither header still says there are seven;
    D  the check sees the old state: with the bridge, tunnel and Mongo taken
       out of a copy of the record's list, A names them.

  Reads files only.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$L = [System.Management.Automation.Language.Parser]

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}

# A hashtable literal's Name and Port, from its text alone.
function Entry($h) {
    $e = @{ Name = ''; Port = 0 }
    foreach ($kv in $h.KeyValuePairs) {
        $k = $kv.Item1.Extent.Text
        $val = $kv.Item2.Extent.Text.Trim()
        if ($k -eq 'Name') { $e.Name = $val.Trim("'") }
        if ($k -eq 'Port') { $e.Port = [int]$val }
    }
    return [pscustomobject]$e
}
# The hashtables right inside an assignment to $name, in order.
function Listed($ast, [string]$name) {
    $first = @(); $before = @()
    foreach ($a in @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq $name }, $true))) {
        $hs = @($a.Right.FindAll({ param($n) $n -is [System.Management.Automation.Language.HashtableAst] -and
            @($n.KeyValuePairs | Where-Object { $_.Item1.Extent.Text -eq 'Name' }).Count }, $true) | ForEach-Object { Entry $_ })
        # An assignment that ends "+ $checks" puts its entries before the rest.
        if ($a.Right.Extent.Text.TrimEnd().EndsWith('+ ' + $name)) { $before += $hs } else { $first += $hs }
    }
    return @($before + $first)
}

$watchText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Watch-Services.ps1'))
$loadText = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\vps-load.ps1'))
# The watchdog itself is the here-string Watch-Services.ps1 puts on the box
# as watch.ps1, so its list is read from that string's own text.
$wAst = $L::ParseInput($watchText, [ref]$null, [ref]$null)
$watcher = @($wAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$watcher' }, $true))
$watch = @()
if ($watcher.Count -eq 1 -and $watcher[0].Right.Expression -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
    $watch = @(Listed ($L::ParseInput($watcher[0].Right.Expression.Value, [ref]$null, [ref]$null)) '$checks')
}
Yes ('the watchdog lists its services (' + (($watch | ForEach-Object { $_.Name }) -join ', ') + ')') ($watch.Count -ge 7)

function Compare-Lists([string]$text) {
    $load = @(Listed ($L::ParseInput($text, [ref]$null, [ref]$null)) '$services')
    $want = @($watch | ForEach-Object { $_.Name.Replace(' ', '') })
    $got = @($load | ForEach-Object { $_.Name })
    return [pscustomobject]@{
        Load = $load
        Missing = @($want | Where-Object { $got -notcontains $_ })
        Extra = @($got | Where-Object { $want -notcontains $_ })
        Same = (($want -join ',') -eq ($got -join ','))
    }
}

# ---- A ----------------------------------------------------------------------
$c = Compare-Lists $loadText
Yes ('A  the record has every service the watchdog has, in its order' +
    $(if ($c.Missing.Count) { ' (it leaves out ' + ($c.Missing -join ', ') + ')' } else { '' }) +
    $(if ($c.Extra.Count) { ' (it has ' + ($c.Extra -join ', ') + ' as well)' } else { '' })) ($c.Same)
Yes '   MongoDB first, as the watchdog puts it' (@($c.Load).Count -and $watch.Count -and $c.Load[0].Name -eq 'mongo' -and $watch[0].Name -eq 'mongo')

# ---- B ----------------------------------------------------------------------
$bad = @()
foreach ($w in $watch) {
    $hit = @($c.Load | Where-Object { $_.Name -eq $w.Name.Replace(' ', '') })
    if (-not $hit.Count) { continue }
    if ($hit[0].Port -ne $w.Port) { $bad += ($w.Name + ' ' + $w.Port + ' against ' + $hit[0].Port) }
}
Yes ('B  each is asked on the same port in both, and Caddy and the bot on none' + $(if ($bad.Count) { ' (' + ($bad -join '; ') + ')' } else { '' })) ($bad.Count -eq 0)

# ---- C ----------------------------------------------------------------------
$watchLoad = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\Watch-Load.ps1'))
Yes 'C  neither header says there are seven' ($loadText -notmatch '(?i)\bseven\b' -and $watchLoad -notmatch '(?i)seven services')

# ---- D ----------------------------------------------------------------------
$old = (($loadText -split "`n") | Where-Object { $_ -notmatch "Name = '(bridge|tunnel|mongo)'" }) -join "`n"
$old = $old.Replace("Port = 7789 },`n)", "Port = 7789 }`n)")
$o = Compare-Lists $old
Yes ('D  with the bridge, tunnel and Mongo taken out, A names them (' + ($o.Missing -join ', ') + ')') (
    -not $o.Same -and $o.Missing -contains 'bridge' -and $o.Missing -contains 'tunnel' -and $o.Missing -contains 'mongo')

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
