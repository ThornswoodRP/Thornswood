<#
.SYNOPSIS
  Compares the VPS's own facts with what the repository says it should be (binds, Caddy, tasks, services, live file hashes, TLS dates, settings shape) and writes a redacted parity report; read-only (issue #2165).

.DESCRIPTION
  Two steps, and only the first touches the box.

  -Collect sends scripts\vps\Get-ProdFacts.ps1 to the VPS through
  Remote.ps1 and saves what it prints to -Facts. Get-ProdFacts only reads:
  no write, no start, no stop, no setting changed. Collecting is a live
  step, so it is Claude's to run, after every Deploy-Docs, Setup-Domain,
  Install-Voice or Install-Bot and at least monthly (the ops repo's
  docs\SERVER.md).

  Without -Collect it reads a saved -Facts file and compares it with
  records\prod-parity.json and the repository's own files. That part is
  offline and is what tests\test-prod-parity.ps1 runs. The one thing it
  may write is into its own checkout: a row held to the commit a folder was
  deployed from ("at": "deployed", #6581) fetches that one commit from
  origin, depth 1, when the checkout does not have it, since the gate's
  checkout holds main's tip alone.

  Every difference is one row: area, item, expected, actual, and a class.
    ok            matches
    intentional   listed under "intentional" in records\prod-parity.json,
                  with the reason
    review        differs and nobody has said why yet. A person decides
                  whether it is stale documentation (fix the record or the
                  doc) or remediation (fix the box, through the script that
                  owns it, never by hand)
  No value of a setting, environment variable or task argument is ever in
  the facts or the report: names, types and hashes only. The report is
  scanned before it is written and refused if anything shaped like a
  secret got in.

  OWNER AND CADENCE. Installer lane owns this script and the record; Claude
  runs -Collect after every Deploy-Docs, Setup-Domain, Install-Voice or
  Install-Bot run and at least once a month, and files a "review" row as an
  issue or a record change.

.EXAMPLE
  pwsh scripts/vps/Box-Run.ps1 -Line 'Check-ProdParity'      from the cloud, through the deploy gate
  .\scripts\vps\Check-ProdParity.ps1 -Collect -Facts $env:TEMP\prod-facts.json -Report $env:TEMP\prod-parity.md
  .\scripts\vps\Check-ProdParity.ps1 -Facts .\facts.json -Report .\parity.md
#>
[CmdletBinding()]
param(
    [string]$Facts,
    [string]$Report,
    [switch]$Collect,
    # A folder for both files, the facts and the report, named
    # prod-facts.json and prod-parity.md. The deploy gate's Check-ProdParity
    # verb sets it to a folder of the run's own and sends both back, so a
    # cloud thread collects with no key to the box.
    [string]$Out,
    [string]$Record,
    [datetime]$Now = (Get-Date).ToUniversalTime(),
    [switch]$Strict
)

$ErrorActionPreference = 'Stop'
if ($Out) {
    if (-not (Test-Path -LiteralPath $Out)) { New-Item -ItemType Directory -Path $Out -Force | Out-Null }
    if (-not $Facts) { $Facts = Join-Path $Out 'prod-facts.json' }
    if (-not $Report) { $Report = Join-Path $Out 'prod-parity.md' }
}
if (-not $Facts) { Write-Host 'Name -Facts, the facts file, or -Out, a folder for both files.' -ForegroundColor Red; exit 1 }
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $Record) { $Record = Join-Path $Repo 'records\prod-parity.json' }

if ($Collect) {
    $out = & (Join-Path $PSScriptRoot 'Remote.ps1') -File (Join-Path $PSScriptRoot 'Get-ProdFacts.ps1')
    if ($LASTEXITCODE -ne 0) { Write-Host 'collecting from the VPS failed; nothing compared' -ForegroundColor Red; exit 1 }
    $json = (@($out) | Where-Object { $_ -match '^\s*\{' } | Select-Object -Last 1)
    if (-not $json) { Write-Host 'the VPS printed no facts' -ForegroundColor Red; exit 1 }
    Set-Content -LiteralPath $Facts -Value $json -Encoding utf8
}

$f = Get-Content -LiteralPath $Facts -Raw | ConvertFrom-Json
$r = Get-Content -LiteralPath $Record -Raw | ConvertFrom-Json
$rows = New-Object System.Collections.Generic.List[object]

function Row([string]$Area, [string]$Item, [string]$Expected, [string]$Actual, [bool]$Ok) {
    $cls = 'ok'; $why = ''
    if (-not $Ok) {
        $hit = @($r.intentional | Where-Object { $_.area -eq $Area -and $_.item -eq $Item }) | Select-Object -First 1
        if ($hit) { $cls = 'intentional'; $why = [string]$hit.why } else { $cls = 'review' }
    }
    $rows.Add([pscustomobject]@{ area = $Area; item = $Item; expected = $Expected; actual = $Actual; class = $cls; why = $why })
}

# public is the any-address form; address is one of the box's own addresses,
# which is just as reachable from outside unless it is loopback (#4246).
function Get-BindKind([string]$a) {
    if ($a -in '0.0.0.0', '::') { return 'public' }
    $ip = $null
    if ([Net.IPAddress]::TryParse($a, [ref]$ip) -and [Net.IPAddress]::IsLoopback($ip)) { return 'loopback' }
    return 'address'
}

# ---- listeners -------------------------------------------------------------
foreach ($e in $r.listeners) {
    $have = @($f.listeners | Where-Object { $_.proto -eq $e.proto -and [int]$_.port -eq [int]$e.port })
    $item = "$($e.proto) $($e.port)"
    if (-not $have) { Row 'listener' $item "$($e.bind) $($e.process)" 'not listening' $false; continue }
    $kinds = @($have | ForEach-Object { Get-BindKind $_.address } | Sort-Object -Unique)
    $procs = @($have | ForEach-Object { [string]$_.process } | Sort-Object -Unique)
    $bindOk = switch ($e.bind) { 'any' { $true } 'loopback' { -not ($kinds -contains 'public' -or $kinds -contains 'address') } default { $kinds -contains 'public' } }
    $procOk = ($e.process -eq '*') -or ($procs -contains $e.process)
    Row 'listener' $item "$($e.bind) $($e.process)" (($kinds -join '+') + ' ' + ($procs -join '+')) ($bindOk -and $procOk)
}
# A range of ports one program opens and closes as it goes (#8953): a TURN
# relay opens a port for each voice allocation, so a look at the box finds
# whichever allocations are open then. Each range is read from the file that
# sets it ("from", whose roles each give minPort and maxPort), so the record
# never repeats it. A port in a range held by its own program is no row, open
# or not; the same port held by anything else is one.
$ranges = @(foreach ($g in @($r.listenerRanges)) {
    if (-not $g) { continue }
    $policy = Get-Content -LiteralPath (Join-Path $Repo $g.from) -Raw | ConvertFrom-Json
    foreach ($p in $policy.roles.PSObject.Properties) {
        [pscustomobject]@{ proto = $g.proto; process = $g.process; min = [int]$p.Value.minPort; max = [int]$p.Value.maxPort; name = $p.Name; from = $g.from }
    }
})
function Get-ListenerRange($l) {
    @($ranges | Where-Object { $_.proto -eq $l.proto -and [int]$l.port -ge $_.min -and [int]$l.port -le $_.max }) | Select-Object -First 1
}
$f.listeners | Where-Object { Get-ListenerRange $_ } | Group-Object { "$($_.proto) $($_.port)" } | ForEach-Object {
    $g = Get-ListenerRange $_.Group[0]
    $procs = @($_.Group | ForEach-Object { [string]$_.process } | Sort-Object -Unique)
    if ($procs.Count -eq 1 -and $procs[0] -eq $g.process) { return }
    $kinds = @($_.Group | ForEach-Object { Get-BindKind $_.address } | Sort-Object -Unique) -join '+'
    Row 'listener' $_.Name "$($g.process) only, in $($g.name)'s $($g.min) to $($g.max) ($($g.from))" ($kinds + ' ' + ($procs -join '+')) $false
}

# Anything reachable from outside that the record does not name is a door
# nobody wrote down: the any-address form or one of the box's own addresses.
$named = @($r.listeners | ForEach-Object { "$($_.proto) $($_.port)" })
$f.listeners | Where-Object { (Get-BindKind $_.address) -ne 'loopback' -and "$($_.proto) $($_.port)" -notin $named -and -not (Get-ListenerRange $_) -and [int]$_.port -lt 49152 } |
    Group-Object { "$($_.proto) $($_.port)" } | ForEach-Object {
        $kinds = @($_.Group | ForEach-Object { Get-BindKind $_.address } | Sort-Object -Unique) -join '+'
        Row 'listener' $_.Name 'not listed in the record' ($kinds + ' ' + (@($_.Group.process | Sort-Object -Unique) -join '+')) $false
    }

# ---- tasks -----------------------------------------------------------------
# A task a run makes and takes away again (#7303) is on the box only while
# such a run is going: "comesAndGoes" says so. Missing, it is no row; there,
# it is held to its account like any other.
foreach ($e in $r.tasks) {
    $t = @($f.tasks | Where-Object name -eq $e.name) | Select-Object -First 1
    if (-not $t -and $e.comesAndGoes) { continue }
    if (-not $t) { Row 'task' $e.name "as $($e.user)" 'missing' $false; continue }
    $userOk = ([string]$t.user) -match ('^(NT AUTHORITY\\)?' + [regex]::Escape($e.user) + '$')
    Row 'task' $e.name "as $($e.user)" "as $($t.user)" $userOk
    if ($e.triggers) {
        $miss = @($e.triggers | Where-Object { $_ -notin @($t.triggers) })
        Row 'task' "$($e.name) triggers" ($e.triggers -join ',') (@($t.triggers) -join ',') (-not $miss)
    }
}
$f.tasks | Where-Object { $_.name -notin @($r.tasks.name) } | ForEach-Object { Row 'task' $_.name 'not listed in the record' "as $($_.user)" $false }

# ---- services --------------------------------------------------------------
foreach ($e in $r.services) {
    $like = $e.name -replace '\.', '\.' -replace '\*', '.*'
    $have = @($f.services | Where-Object { $_.name -match "^$like$" })
    if (-not $have) { Row 'service' $e.name "as $($e.account)" 'missing' $false; continue }
    foreach ($s in $have) {
        $acctOk = ([string]$s.account) -like $e.account
        Row 'service' $s.name "as $($e.account), running" "as $($s.account), $($s.state)" ($acctOk -and $s.state -eq 'Running')
    }
}

# ---- live files against the repository -------------------------------------
function Get-TextHashes([byte[]]$bytes) {
    # The bytes as they are first: a file with mixed line endings, committed
    # so and deployed so, is neither all LF nor all CR LF, and is still the
    # same file (#6581). Then the same text with LF, and with CR LF, for a
    # checkout whose core.autocrlf turned one into the other.
    $sha = [Security.Cryptography.SHA256]::Create()
    $text = [Text.Encoding]::UTF8.GetString($bytes)
    $lf = $text -replace "`r`n", "`n"; $crlf = $lf -replace "`n", "`r`n"
    @(-join ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') })) +
    @(@($lf, $crlf) | ForEach-Object { -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($_)) | ForEach-Object { $_.ToString('x2') }) })
}
function Get-RepoHashes([string]$rel) { Get-TextHashes ([IO.File]::ReadAllBytes((Join-Path $Repo $rel))) }
# The file as it was at a commit (#6581): its bytes, or the reason there are
# none. The gate's checkout is a depth 1 clone of main's tip
# (scripts\vps\gate\GateBroker.ps1, Update-Checkout), so once main has moved
# past the deployed commit that commit is not in it; it is fetched from
# origin by its id, depth 1, as Deploy-DevGamemode.ps1 -At fetches its
# commit. git's output is read as bytes, so nothing in between changes them.
function Invoke-GitBytes([string[]]$GitArgs, [string]$In = '') {
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    # Arguments as one line, which Windows PowerShell's ProcessStartInfo takes
    # too: every argument here is a commit's 40 hex digits, a plain
    # repository path or a git word, and the checkout's path is quoted.
    $psi.Arguments = '-C "' + $Repo + '" ' + ($GitArgs -join ' ')
    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardInput = $true; $psi.UseShellExecute = $false
    $p = [Diagnostics.Process]::Start($psi)
    # Its output is read while its input is written, so neither waits on a
    # full pipe.
    $err = $p.StandardError.ReadToEndAsync()
    $ms = New-Object IO.MemoryStream
    $out = $p.StandardOutput.BaseStream.CopyToAsync($ms)
    $line = [Text.Encoding]::ASCII.GetBytes($In)
    if ($line.Length) { $p.StandardInput.BaseStream.Write($line, 0, $line.Length) }
    $p.StandardInput.Close()
    $out.Wait()
    $p.WaitForExit()
    [pscustomobject]@{ Exit = $p.ExitCode; Bytes = $ms.ToArray(); Err = ([string]$err.Result).Trim() }
}
# '' once the checkout has the commit, or why it cannot be had. Asked once a
# run for each commit: several rows are held to the same one.
$commitMissing = @{}
function Get-CommitMissing([string]$commit) {
    if (-not $commitMissing.ContainsKey($commit)) { $commitMissing[$commit] = Find-CommitMissing $commit }
    $commitMissing[$commit]
}
function Find-CommitMissing([string]$commit) {
    $have = Invoke-GitBytes @('cat-file', '-e', ($commit + '^{commit}'))
    if ($have.Exit -eq 0) { return '' }
    $got = Invoke-GitBytes @('fetch', '--quiet', '--depth', '1', '--no-tags', 'origin', $commit)
    if ($got.Exit -eq 0) { return '' }
    # git names the commit in full; the row names it short, as every
    # row does, so the report's secret scan has no 40-digit run to stop on.
    $said = (@($got.Err -split "`r?`n" | Where-Object { $_ }) | Select-Object -Last 1) -replace $commit, $commit.Substring(0, 12)
    return "could not fetch $($commit.Substring(0, 8)) from origin: $said"
}
# The .js files directly in a folder at a commit (#7564), by name, with their
# bytes. One git process reads them all: one or two for each file had the
# harness of this check start 5,500 and run past its clock (#10070).
function Get-CommitScripts([string]$commit, [string]$rel) {
    $files = [ordered]@{}
    $why = Get-CommitMissing $commit
    if ($why) { return [pscustomobject]@{ Files = $files; Why = $why } }
    $tree = Invoke-GitBytes @('ls-tree', ($commit + ':' + $rel))
    if ($tree.Exit -ne 0) { return [pscustomobject]@{ Files = $files; Why = "$($commit.Substring(0, 8)) has no $rel" } }
    # "<mode> blob <id>`t<name>"; the bytes are asked for by id, in this order.
    $blobs = @([Text.Encoding]::UTF8.GetString($tree.Bytes) -split "`r?`n" | ForEach-Object { if ($_ -match '^\d+ blob ([0-9a-f]{40,64})\t(.+\.js)$') { [pscustomobject]@{ Id = $matches[1]; Name = $matches[2] } } })
    if (-not $blobs.Count) { return [pscustomobject]@{ Files = $files; Why = '' } }
    $all = Invoke-GitBytes @('cat-file', '--batch') ((@($blobs | ForEach-Object { $_.Id }) -join "`n") + "`n")
    # Each answer is a line "<id> blob <size>", the bytes, and a line end.
    $at = 0
    foreach ($b in $blobs) {
        $end = if ($all.Exit -eq 0 -and $at -lt $all.Bytes.Length) { [Array]::IndexOf($all.Bytes, [byte]10, $at) } else { -1 }
        $head = if ($end -ge 0) { [Text.Encoding]::ASCII.GetString($all.Bytes, $at, $end - $at) } else { '' }
        if ($head -notmatch ('^' + $b.Id + ' blob (\d+)$')) { return [pscustomobject]@{ Files = [ordered]@{}; Why = "git could not read $rel/$($b.Name) at $($commit.Substring(0, 8))" } }
        $bytes = New-Object byte[] ([int]$matches[1])
        [Array]::Copy($all.Bytes, $end + 1, $bytes, 0, $bytes.Length)
        $files[$b.Name] = $bytes
        $at = $end + 1 + $bytes.Length + 1
    }
    return [pscustomobject]@{ Files = $files; Why = '' }
}
function Get-CommitBytes([string]$commit, [string]$rel) {
    $why = Get-CommitMissing $commit
    if ($why) { return [pscustomobject]@{ Bytes = $null; Why = $why } }
    $blob = Invoke-GitBytes @('cat-file', 'blob', ($commit + ':' + $rel))
    if ($blob.Exit -ne 0) { return [pscustomobject]@{ Bytes = $null; Why = "$($commit.Substring(0, 8)) has no $rel" } }
    return [pscustomobject]@{ Bytes = $blob.Bytes; Why = '' }
}
. (Join-Path $PSScriptRoot 'Get-ProdFacts.ps1') -Define
foreach ($e in $r.files) {
    # "compare": "config" judges a config file by its body, comment and blank
    # lines left out on both sides (Get-ConfigBodyHash). Facts from before the
    # collector sent fileBodies fall back to the raw hash.
    # "folder": true holds every .js in the folder to the repository's
    # folder by name (the site's modules, #5357): each one the box has, and
    # each one only one side has. With "at": "deployed" the repository's side
    # is that folder at the commit the deploy record beside it names (#7564).
    if ($e.folder) {
        $commit = ''; $where = 'at this checkout'
        if ($e.at -eq 'deployed') {
            $root = $e.live.Substring(0, $e.live.LastIndexOf('\'))
            $from = if ($f.PSObject.Properties.Name -contains 'deployed') { $f.deployed.$root } else { $null }
            $commit = [string]$(if ($from) { $from.commit })
            if ($commit -notmatch '^[0-9a-f]{40}$') { Row 'file' $e.live "same as $($e.repo) at the commit it was deployed from" "no deploy record in $root names a commit" $false; continue }
            $where = 'at ' + $commit.Substring(0, 12) + ', the commit it was deployed from'
        }
        $liveNames = @($f.files.PSObject.Properties.Name | Where-Object { $_ -like ($e.live + '\*') } | ForEach-Object { $_.Substring($e.live.Length + 1) })
        if ($commit) {
            $list = Get-CommitScripts $commit $e.repo
            if ($list.Why) { Row 'file' $e.live "same as $($e.repo) $where" $list.Why $false; continue }
            $repoNames = @($list.Files.Keys)
        } else { $repoNames = @(Get-ChildItem -LiteralPath (Join-Path $Repo $e.repo) -Filter *.js -File | ForEach-Object Name) }
        foreach ($n in $repoNames) {
            $item = $e.live + '\' + $n; $rel = $e.repo + '/' + $n
            $live = [string]$f.files.$item
            if (-not $live) { Row 'file' $item "same as $rel $where" 'missing on the box' $false; continue }
            $ok = $(if ($commit) { Get-TextHashes $list.Files[$n] } else { Get-RepoHashes $rel }) -contains $live
            Row 'file' $item "same as $rel $where" $(if ($ok) { 'same' } elseif ($commit) { 'differs from what was deployed' } else { 'differs (or deployed from another commit)' }) $ok
        }
        foreach ($n in @($liveNames | Where-Object { $repoNames -notcontains $_ })) {
            Row 'file' ($e.live + '\' + $n) "in $($e.repo) $where" 'on the box, not in the repository' $false
        }
        continue
    }
    $body = if ($f.fileBodies) { [string]$f.fileBodies.($e.live) } else { '' }
    if ($e.compare -eq 'config' -and $body) {
        $ok = (Get-ConfigBodyHash ([IO.File]::ReadAllText((Join-Path $Repo $e.repo)))) -eq $body
        Row 'file' $e.live "same as $($e.repo) at this checkout, comments aside" $(if ($ok) { 'same' } else { 'differs (or deployed from another commit)' }) $ok
        continue
    }
    $live = [string]$f.files.($e.live)
    if (-not $live) { Row 'file' $e.live "same as $($e.repo)" 'missing on the box' $false; continue }
    # "at": "deployed" holds the file to the commit the deploy record beside
    # it names, not to this checkout: the gate runs this from main, which is
    # ahead of what a folder runs until its next Deployment (#6581).
    if ($e.at -eq 'deployed') {
        $root = $e.live.Substring(0, $e.live.LastIndexOf('\'))
        $from = if ($f.PSObject.Properties.Name -contains 'deployed') { $f.deployed.$root } else { $null }
        $commit = [string]$(if ($from) { $from.commit })
        if ($commit -notmatch '^[0-9a-f]{40}$') { Row 'file' $e.live "same as $($e.repo) at the commit it was deployed from" "no deploy record in $root names a commit" $false; continue }
        $short = $commit.Substring(0, 12)
        $at = Get-CommitBytes $commit $e.repo
        if ($null -eq $at.Bytes) { Row 'file' $e.live "same as $($e.repo) at $short, the commit it was deployed from" $at.Why $false; continue }
        $ok = (Get-TextHashes $at.Bytes) -contains $live
        Row 'file' $e.live "same as $($e.repo) at $short, the commit it was deployed from" $(if ($ok) { 'same' } else { 'differs from what was deployed' }) $ok
        continue
    }
    $ok = (Get-RepoHashes $e.repo) -contains $live
    Row 'file' $e.live "same as $($e.repo) at this checkout" $(if ($ok) { 'same' } else { 'differs (or deployed from another commit)' }) $ok
}

# ---- inbound firewall rules (#3807) ----------------------------------------
# Every enabled inbound Allow rule is on the record's list, by Name or
# DisplayName, and every required one is on. Set-InboundRules.ps1 turns off
# whatever is not listed; one that shows up afterwards is a door nobody wrote
# down. The row names a rule by its DisplayName: a Name can be a long run of
# letters and dashes that the secret scan below refuses.
# A rule from the local store opens nothing while every profile it covers
# ignores local rules (Set-InboundRules.ps1 -Own, #3896): Edge's updater still
# adds one, and the active store still lists it. Facts from before the
# collector said each rule's store are judged as they were.
$ignoresLocal = @{}
foreach ($p in @($f.firewallProfiles)) { if ($p) { $ignoresLocal[[string]$p.name] = ([string]$p.allowLocalRules -eq 'False') } }
function Test-RuleIgnored($Rule) {
    if (-not ($Rule.PSObject.Properties.Name -contains 'store') -or [string]$Rule.store -ne 'Local') { return $false }
    $covers = @(([string]$Rule.profiles -split ',\s*') | Where-Object { $_ })
    if (-not $covers.Count -or $covers -contains 'Any') { $covers = @('Domain', 'Private', 'Public') }
    foreach ($c in $covers) { if (-not $ignoresLocal[$c]) { return $false } }
    return $true
}
if ($f.PSObject.Properties.Name -contains 'inboundRules') {
    $listed = @($r.inboundRules | ForEach-Object { [string]$_.rule })
    foreach ($e in @($r.inboundRules | Where-Object { $_.required })) {
        $on = @($f.inboundRules | Where-Object { ($_.name -eq $e.rule -or $_.displayName -eq $e.rule) -and -not (Test-RuleIgnored $_) })
        Row 'firewall' $e.rule 'on (required)' $(if ($on) { 'on' } else { 'off, or not on the box' }) ([bool]$on)
    }
    foreach ($x in @($f.inboundRules)) {
        if ($listed -contains [string]$x.name -or $listed -contains [string]$x.displayName) { continue }
        $ports = if (@($x.ports).Count) { @($x.ports) -join ',' } else { 'Any' }
        $what = $x.protocol + ' ' + $ports + ' from ' + (@($x.remote) -join ',')
        if (Test-RuleIgnored $x) { Row 'firewall' $x.displayName 'not listed in the record, or ignored' ('ignored: a local rule, ' + $what) $true; continue }
        Row 'firewall' $x.displayName 'not listed in the record' ('on, ' + $what) $false
    }
} else { Row 'firewall' 'inbound rules' 'collected' 'facts from before #3807 carry none' $false }

# ---- the box's own firewall policy, and Edge (#3896) ------------------------
# The firewall takes rules only from the box's policy store
# (scripts\vps\BoxFirewall.ps1), so no installer can open a port, and the
# in-box Edge, whose setup added an inbound rule with every version, is gone
# (vps-harden.ps1). Should its setup refuse the uninstall, Edge stays with its
# updater told never to install it again, and that is expected too (Patrick,
# 27 Oct, on the report page: q-3896-edge-uninstall-refused, A).
if ($f.PSObject.Properties.Name -contains 'firewallProfiles') {
    foreach ($p in @($f.firewallProfiles)) {
        Row 'firewall' ([string]$p.name + ' profile, local rules') 'ignored (AllowLocalFirewallRules False)' $(if ([string]$p.allowLocalRules -eq 'False') { 'ignored' } else { 'taken (' + $p.allowLocalRules + ')' }) ([string]$p.allowLocalRules -eq 'False')
    }
} else { Row 'firewall' 'local rules' 'collected' 'facts from before #3896 carry none' $false }
if ($f.PSObject.Properties.Name -contains 'edgeVersion') {
    $edgeBlocked = ($f.PSObject.Properties.Name -contains 'edgeInstallBlocked') -and [bool]$f.edgeInstallBlocked
    $edgeSaid = $(if (-not $f.edgeVersion) { 'not installed' } elseif ($edgeBlocked) { 'installed, ' + $f.edgeVersion + ', its setup refused the uninstall and the updater is told never to install it' } else { 'installed, ' + $f.edgeVersion + ', and nothing stops the updater putting it back' })
    Row 'program' 'Microsoft Edge' 'not installed, or kept with the updater told never to install it where its setup refuses the uninstall' $edgeSaid ((-not $f.edgeVersion) -or $edgeBlocked)
} else { Row 'program' 'Microsoft Edge' 'collected' 'facts from before #3896 carry none' $false }

# ---- TLS -------------------------------------------------------------------
# The certificates Caddy serves, read from the folder the live Caddyfile's
# storage line names (Get-ProdFacts.ps1, #7710). Until then the facts held the
# copy Caddy left in the SYSTEM profile, so on 6 Dec this said 13 days left
# while the certificates Caddy serves had been renewed on 13 and 14 Nov.
#
# Two rows for each name the record lists, each its own certificate: it is
# valid for certMinDays more, and Caddy renewed it in time. Caddy renews a
# certificate once a third of its life is left, so one with less than
# certRenewBy of its life left is one whose renewal has been failing for
# days, and the renewal row says so while weeks are still left. The site
# needs both: cloudflared checks the certificate Caddy sends it, so a lapsed
# one takes the site down (records/cloudflare-tunnel.json).
function ConvertTo-Utc($v) { ([datetime]$v).ToUniversalTime() }
$nowUtc = $Now.ToUniversalTime()
$haveStore = $f.PSObject.Properties.Name -contains 'certStore'
Row 'tls' 'store' "Caddy's storage folder, read from the live Caddyfile" $(if (-not $haveStore) { 'facts from before #7710 carry none' } elseif (-not $f.certStore) { 'the live Caddyfile names no storage folder' } else { [string]$f.certStore }) ($haveStore -and [bool]$f.certStore)
$renewBy = [double]$r.certRenewBy
foreach ($name in @($r.certNames)) {
    $cn = '(^|,\s*)CN=' + [regex]::Escape($name) + '(,|$)'
    $site = @($f.certs | Where-Object { $_.subject -match $cn })
    if (-not $site) {
        Row 'tls' $name "valid, $($r.certMinDays)+ days" 'no certificate found' $false
        continue
    }
    $best = $site | Sort-Object { ConvertTo-Utc $_.notAfterUtc } -Descending | Select-Object -First 1
    $end = ConvertTo-Utc $best.notAfterUtc
    $days = [math]::Floor(($end - $nowUtc).TotalDays)
    Row 'tls' $name "valid, $($r.certMinDays)+ days" "$days days left" ($days -ge [int]$r.certMinDays)
    $want = "renewed by Caddy before less than $([math]::Round($renewBy * 100))% of its life is left"
    if (-not (($best.PSObject.Properties.Name -contains 'notBeforeUtc') -and $best.notBeforeUtc)) {
        Row 'renewal' $name $want 'facts from before #7710 carry no start date' $false
        continue
    }
    $start = ConvertTo-Utc $best.notBeforeUtc
    $life = ($end - $start).TotalDays
    $leftPart = $(if ($life -gt 0) { ($end - $nowUtc).TotalDays / $life } else { 0 })
    $said = "issued $([math]::Floor(($nowUtc - $start).TotalDays)) days ago, $([math]::Max(0, [math]::Round($leftPart * 100)))% of its $([math]::Round($life)) days left"
    Row 'renewal' $name $want $said ($leftPart -ge $renewBy)
}

# ---- settings and environment (names only) ---------------------------------
foreach ($n in $r.envMustBeAbsent) {
    $set = @($f.machineEnvNames) -contains $n
    Row 'env' $n 'not set' $(if ($set) { 'set' } else { 'not set' }) (-not $set)
}
foreach ($p in $f.settings.PSObject.Properties) {
    $v = $p.Value
    $shape = if ($v -is [string]) { $v } else { (@($v.PSObject.Properties | ForEach-Object { "$($_.Name) ($($_.Value))" }) -join ', ') }
    Row 'settings' $p.Name 'present and readable' $shape ($v -isnot [string])
}

# ---- versions (recorded, never judged) -------------------------------------
foreach ($p in $f.versions.PSObject.Properties) { Row 'version' $p.Name 'recorded' $(if ($p.Value) { [string]$p.Value } else { 'not found' }) $true }

# ---- report ----------------------------------------------------------------
$lines = @("# Production parity report", '', "Facts taken $($f.takenUtc) on $($f.host). Record: records\prod-parity.json.", '',
           '| Area | Item | Expected | Actual | Class |', '| --- | --- | --- | --- | --- |')
foreach ($x in $rows) { $lines += "| $($x.area) | $($x.item) | $($x.expected) | $($x.actual) | $($x.class)$(if ($x.why) { ': ' + $x.why }) |" }
$review = @($rows | Where-Object class -eq 'review')
$lines += ''; $lines += "$(@($rows | Where-Object class -eq 'ok').Count) ok, $(@($rows | Where-Object class -eq 'intentional').Count) intentional, $($review.Count) to review."
$text = $lines -join "`n"

# Refuse to write anything shaped like a secret: a long token that is not a
# 64 hex sha256, a private key header, or a key=value with a word like key.
$scan = $text -replace '\b[0-9a-f]{64}\b', ''
if ($scan -match '-----BEGIN|(?i)(password|secret|token|key)\s*[=:]\s*\S{6,}|[A-Za-z0-9+/_\-]{40,}') {
    Write-Host 'the report holds something shaped like a secret; it was not written' -ForegroundColor Red
    exit 2
}
if ($Report) { Set-Content -LiteralPath $Report -Value $text -Encoding utf8 } else { Write-Output $text }
foreach ($x in $review) { Write-Host ("REVIEW  {0} {1}: expected {2}, found {3}" -f $x.area, $x.item, $x.expected, $x.actual) -ForegroundColor Yellow }
Write-Host ("{0} rows, {1} to review" -f $rows.Count, $review.Count)
if ($Strict -and $review.Count) { exit 1 }
exit 0
