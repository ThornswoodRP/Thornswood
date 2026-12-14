<#
  test-4865-load-online-json.ps1

      pwsh -NoProfile -File .\tests\test-4865-load-online-json.ps1

  #4865. scripts\vps\vps-load.ps1 read who is on from data\online.json under
  each server's folder, always, but the gamemode writes it under the dataDir
  its server-settings.json names (vps-time-wait.ps1 follows that), so a
  server with another data folder never had an online count in the load
  record. It read the file with Get-Content, which does not share delete, and
  the gamemode's write, a rename over the file, is refused while a reader
  holds it that way (#2740).

  This reads vps-load.ps1 with PowerShell's parser and runs its own "who is
  on" loop, on any machine, over server folders made here, with the process
  columns it reads set as a running server leaves them:

    A  a server whose server-settings.json names another data folder: the
       count from that folder's online.json, not from data\;
    B  a server that names none: the count from data\online.json, as before;
    C  a dataDir given as a whole path: the count from there;
    D  an online.json that will not read: that column empty, and why in the
       collector's own log rather than nothing;
    E  online.json is opened sharing read, write and delete, and never with
       Get-Content;
    F  the check sees the old state: with the fixed data\ path back, A reads
       nothing.

  Writes only under its own temp folder.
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

$src = [IO.File]::ReadAllText((Join-Path $repo 'scripts\vps\vps-load.ps1'))

# The script's own "who is on" loop: the foreach over online and devonline.
function Loop([string]$text) {
    $ast = $L::ParseInput($text, [ref]$null, [ref]$null)
    $hits = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.ForEachStatementAst] -and
        $n.Condition.Extent.Text -match "Col = 'online'" -and $n.Condition.Extent.Text -match "Col = 'devonline'" }, $true))
    if ($hits.Count -ne 1) { return $null }
    return $hits[0].Extent.Text
}

# Runs the loop over $live and $dev with both servers up, and gives back the
# two columns and what it noted.
function Online([string]$loopText, [string]$live, [string]$dev) {
    $notes = New-Object System.Collections.Generic.List[string]
    $run = {
        param($loopText, $GameRoot, $DevGameRoot, $notes)
        $inv = [Globalization.CultureInfo]::InvariantCulture
        $v = @{ game_pid = '4242'; devgame_pid = '4343'; online = ''; devonline = '' }
        function Note($line) { $notes.Add([string]$line) }
        . ([scriptblock]::Create($loopText))
        return [pscustomobject]@{ Online = $v['online']; Dev = $v['devonline'] }
    }
    $r = & $run $loopText $live $dev $notes
    return [pscustomobject]@{ Online = $r.Online; Dev = $r.Dev; Notes = @($notes) }
}

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4865-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
try {
    function Server([string]$name, $dataDir, [string]$online, [string]$where) {
        $root = Join-Path $T $name
        $null = New-Item -ItemType Directory -Force -Path $root
        if ($null -ne $dataDir) { [IO.File]::WriteAllText((Join-Path $root 'server-settings.json'), (@{ port = 7777; dataDir = $dataDir } | ConvertTo-Json)) }
        $dir = $(if ($where) { $where } else { Join-Path $root 'data' })
        $null = New-Item -ItemType Directory -Force -Path $dir
        [IO.File]::WriteAllText((Join-Path $dir 'online.json'), $online)
        return $root
    }
    $loop = Loop $src
    Yes 'the collector has one "who is on" loop over online and devonline' ($null -ne $loop)

    # ---- A, B -----------------------------------------------------------
    $liveA = Server 'liveA' 'data-live' '{"now":7,"at":0}' $null
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $liveA 'data-live')
    [IO.File]::WriteAllText((Join-Path (Join-Path $liveA 'data-live') 'online.json'), '{"now":7,"at":0}')
    [IO.File]::WriteAllText((Join-Path (Join-Path $liveA 'data') 'online.json'), '{"now":99,"at":0}')
    $devB = Server 'devB' $null '{"now":2,"at":0}' $null
    $r = Online $loop $liveA $devB
    Yes ("A  a server that names another data folder: the count from there ($($r.Online))") ($r.Online -eq '7')
    Yes ("B  a server that names none: the count from data\online.json ($($r.Dev))") ($r.Dev -eq '2')

    # ---- C ----------------------------------------------------------------
    $whole = Join-Path $T 'elsewhere-data'
    $liveC = Server 'liveC' $whole '{"now":5,"at":0}' $whole
    $r = Online $loop $liveC $devB
    Yes ("C  a dataDir given as a whole path: the count from there ($($r.Online))") ($r.Online -eq '5')

    # ---- D ----------------------------------------------------------------
    $liveD = Server 'liveD' $null 'this is not json' $null
    $r = Online $loop $liveD $devB
    Yes 'D  an online.json that will not read leaves that column empty and the other as it is' ($r.Online -eq '' -and $r.Dev -eq '2')
    Yes ('D  and says why in the collector''s log (' + ($r.Notes -join ' | ') + ')') (@($r.Notes | Where-Object { $_ -match 'online' }).Count -ge 1)

    # ---- E ----------------------------------------------------------------
    Yes 'E  online.json is opened sharing read, write and delete' ($loop -match '\[IO\.FileShare\]::ReadWrite -bor \[IO\.FileShare\]::Delete' -and $loop -match 'IO\.FileStream')
    Yes '   and never read with Get-Content' ($loop -notmatch "Get-Content -LiteralPath \`$f")

    # ---- F ----------------------------------------------------------------
    $old = "foreach (`$o in @(@{ Col = 'online'; Root = `$GameRoot; Pid = 'game_pid' }, @{ Col = 'devonline'; Root = `$DevGameRoot; Pid = 'devgame_pid' })) {`n" +
           "  if (`$v[`$o.Pid] -eq '') { continue }`n" +
           "  try { `$f = Join-Path `$o.Root 'data\online.json'; if (Test-Path -LiteralPath `$f) { `$j = Get-Content -LiteralPath `$f -Raw -EA Stop | ConvertFrom-Json; if (`$null -ne `$j.now) { `$v[`$o.Col] = ([int]`$j.now).ToString(`$inv) } } } catch { }`n}"
    $r = Online $old $liveA $devB
    Yes ("F  with the fixed data\ path back, A reads data\ and not the named folder ($($r.Online))") ($r.Online -eq '99')
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
