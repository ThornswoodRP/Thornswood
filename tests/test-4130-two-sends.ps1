<#
  test-4130-two-sends.ps1

      pwsh -NoProfile -File .\tests\test-4130-two-sends.ps1

  #4130. Send-ThornswoodArtifact asked the box whether its store held the
  zip, and when it did not, sent it by scp straight onto its final name.
  Two deploys of the same build at once could both find it missing and both
  send, each truncating and writing the one file the other was writing and
  checking; and until a send ended, the name held half a file. Now each send
  writes a name of its own and the box renames it into place once its hash
  is checked (Send-ThornswoodArtifactWhole).

  Each send here is the real Send-ThornswoodArtifact in a child pwsh, with
  the box stood in on this machine: the far scripts run in that child, and
  scp is a copy that writes the file the way scp does (the name opened and
  emptied first, then written a piece at a time), slowly. The two sends of
  A are made to overlap: each holds after its first piece until the other's
  copy is there too. Started 250 ms apart and left to the clock, a busy
  runner finished the first before the second's pwsh had started (2 copies
  seen, none at once, on a Linux gate share of 30 Nov). The store's lock (Windows rules on a folder, tested by
  test-vps-folders-on-create) is left out.

    A  two sends of the same build at once both end without an error, and
       the store holds the zip and its record as built, with nothing else,
       and the two were seen sending at the same time;
    B  the whole time, whenever the zip's name is there, it is the whole zip;
    C  a copy that comes wrong: the send stops, says what came, and the name
       is not made, with no copy of this send's left;
    D  a copy that fails part way: the send stops, and its part is taken off.

  Writes only under its own temp folder.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pwshExe = (Get-Process -Id $PID).Path

$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" -ForegroundColor Red }
}
function Sum([string]$path) { return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() }

$T = Join-Path ([IO.Path]::GetTempPath()) ('ts-4130-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $T | Out-Null
try {
    $store = (Join-Path $T 'store').Replace('\', '/')
    $name = 'thornswood-server-abc123.zip'
    $zip = Join-Path $T $name
    $bytes = New-Object byte[] (3MB)
    (New-Object Random 4130).NextBytes($bytes)
    [IO.File]::WriteAllBytes($zip, $bytes)
    $recPath = Join-Path $T 'thornswood-server-abc123.json'
    [IO.File]::WriteAllText($recPath, '{"name":"thornswood-server-abc123.zip"}')
    $sha = Sum $zip
    $final = Join-Path $store ('server/' + $name)

    # One send, in a child pwsh. MODE: slow (a whole copy, slowly), wrong (the
    # copy comes with its first byte changed), cut (half the copy, then scp
    # fails).
    $child = Join-Path $T 'send.ps1'
    [IO.File]::WriteAllText($child, @'
$ErrorActionPreference = 'Stop'
. (Join-Path $env:TS4130_REPO 'scripts/deploy/Artifact.ps1')
function Get-ThornswoodLockedFolderScript { param($Path, [switch]$Only) '' }
function Invoke-ThornswoodArtifactRemote([string]$Target, [string[]]$SshArgs, [string]$Script) {
    @(& ([scriptblock]::Create($Script)) | ForEach-Object { ([string]$_).Trim() })
}
function Send-ThornswoodArtifactFile([string]$Local, [string]$Target, [string[]]$SshArgs, [string]$Far) {
    $mode = $env:TS4130_MODE
    $from = [IO.File]::ReadAllBytes($Local)
    if ($mode -eq 'wrong') { $from[0] = $from[0] -bxor 0xFF }
    $to = New-Object IO.FileStream($Far, [IO.FileMode]::Create, [IO.FileAccess]::Write, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try {
        for ($at = 0; $at -lt $from.Length; $at += 65536) {
            if ($mode -eq 'cut' -and $at -ge $from.Length / 2) { throw ('scp failed sending ' + (Split-Path -Leaf $Local) + ' to ' + $Far) }
            $to.Write($from, $at, [Math]::Min(65536, $from.Length - $at))
            $to.Flush()
            # A pair's send of the zip holds after its first piece until the
            # other's copy of the zip is there too, so the two are writing at
            # the same time by order, not by how soon the second pwsh starts
            # on a busy machine. The record is sent as it comes.
            $own = $env:TS4130_NAME + '.sending-*'
            if ($at -eq 0 -and $env:TS4130_PAIR -and (Split-Path -Leaf $Far) -like $own) {
                $dir = Split-Path -Parent $Far
                $until = [DateTime]::UtcNow.AddSeconds(60)
                while (@(Get-ChildItem -LiteralPath $dir -Filter $own -Force -ErrorAction SilentlyContinue).Count -lt 2) {
                    if ([DateTime]::UtcNow -gt $until) { throw ('the other send of the pair had no copy of its own beside ' + $Far + ' after 60 s') }
                    Start-Sleep -Milliseconds 10
                }
            }
            if ($from.Length -gt 65536) { Start-Sleep -Milliseconds 15 }
        }
    } finally { $to.Dispose() }
}
$a = [pscustomobject]@{ Component = 'server'; Name = $env:TS4130_NAME; Zip = $env:TS4130_ZIP; RecordPath = $env:TS4130_REC; Sha256 = $env:TS4130_SHA }
try { Send-ThornswoodArtifact -Artifact $a -Target 'nobody@box.invalid' -Store $env:TS4130_STORE 6>&1 | Out-Null; 'SENT'; exit 0 }
catch { 'STOPPED: ' + $_.Exception.Message; exit 1 }
'@)
    function Start-Send([string]$mode, [switch]$Pair) {
        $psi = New-Object Diagnostics.ProcessStartInfo $pwshExe
        foreach ($w in @('-NoProfile', '-NonInteractive', '-File', $child)) { $psi.ArgumentList.Add($w) }
        $psi.UseShellExecute = $false
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        foreach ($kv in @{ TS4130_REPO = $repo; TS4130_STORE = $store; TS4130_ZIP = $zip; TS4130_REC = $recPath; TS4130_SHA = $sha; TS4130_NAME = $name; TS4130_MODE = $mode; TS4130_PAIR = $(if ($Pair) { '1' } else { '' }) }.GetEnumerator()) {
            $psi.Environment[$kv.Key] = [string]$kv.Value
        }
        $p = [Diagnostics.Process]::Start($psi)
        return [pscustomobject]@{ P = $p; Out = $p.StandardOutput.ReadToEndAsync(); Err = $p.StandardError.ReadToEndAsync() }
    }
    function Wait-Send($s) {
        $s.P.WaitForExit()
        return [pscustomobject]@{ Code = $s.P.ExitCode; Text = ($s.Out.Result + $s.Err.Result).Trim() }
    }
    function Left { return @(Get-ChildItem -LiteralPath (Join-Path $store 'server') -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.Name } | Sort-Object) }

    # ---- A and B ------------------------------------------------------------
    $one = Start-Send 'slow' -Pair
    $two = Start-Send 'slow' -Pair
    $seen = 0; $half = 0; $both = 0; $wrote = @{}
    while (-not ($one.P.HasExited -and $two.P.HasExited)) {
        # The sends writing now: their own names, or (the old way) the one.
        $now = @(Get-ChildItem -LiteralPath (Join-Path $store 'server') -Filter ($name + '*') -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne $name -and $_.Name -like '*.sending-*' })
        foreach ($f in $now) { $wrote[$f.Name] = $true }
        if ($now.Count -ge 2) { $both++ }
        if (Test-Path -LiteralPath $final) {
            try {
                $fs = New-Object IO.FileStream($final, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
                try { $h = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($fs))).Replace('-', '').ToLowerInvariant() } finally { $fs.Dispose() }
                $seen++
                if ($h -ne $sha) { $half++ }
            } catch [IO.IOException] { } catch [UnauthorizedAccessException] { }
        }
        Start-Sleep -Milliseconds 5
    }
    $r1 = Wait-Send $one; $r2 = Wait-Send $two
    Yes ('A  two sends of the same build at once both end without an error (' + $r1.Code + ', ' + $r2.Code + ')') ($r1.Code -eq 0 -and $r2.Code -eq 0)
    if ($r1.Code -or $r2.Code) { Write-Host ('      they said: ' + $r1.Text + ' | ' + $r2.Text) }
    Yes '   the store holds the zip as built' ((Test-Path -LiteralPath $final) -and (Sum $final) -eq $sha)
    Yes '   and its record as built' ((Test-Path -LiteralPath ([IO.Path]::ChangeExtension($final, '.json'))) -and (Sum ([IO.Path]::ChangeExtension($final, '.json'))) -eq (Sum $recPath))
    $l = Left
    Yes ('   and nothing else (' + ($l -join ', ') + ')') (($l -join ',') -eq ('thornswood-server-abc123.json,' + $name))
    Yes ('   and the two were sending at the same time (' + $wrote.Count + ' copies seen, ' + $both + ' looks found two at once)') ($wrote.Count -ge 2 -and $both -gt 0)
    Yes ('B  whenever the zip''s name was there, it was the whole zip (' + $half + ' of ' + $seen + ' looks found it part written)') ($seen -gt 0 -and $half -eq 0)

    # ---- C ------------------------------------------------------------------
    # The zip's name taken away first, so this send sends it.
    Remove-Item -LiteralPath $final -Force
    $c = Wait-Send (Start-Send 'wrong')
    $l = Left
    Yes ('C  a copy that comes wrong stops the send (' + $c.Code + ') and says what came') ($c.Code -eq 1 -and $c.Text -match 'the copy that came is [0-9a-f]{64}')
    Yes ('   and the name is not made, and no copy of this send''s is left (' + ($l -join ', ') + ')') (-not (Test-Path -LiteralPath $final) -and ($l -join ',') -eq 'thornswood-server-abc123.json')

    # ---- D ------------------------------------------------------------------
    $d = Wait-Send (Start-Send 'cut')
    $l = Left
    Yes ('D  a copy that fails part way stops the send (' + $d.Code + ')') ($d.Code -eq 1 -and $d.Text -match 'scp failed')
    Yes ('   and its part is taken off, and the name is not made (' + ($l -join ', ') + ')') (($l -join ',') -eq 'thornswood-server-abc123.json')
} finally {
    Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail) { exit 1 }
exit 0
