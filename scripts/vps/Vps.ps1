<#
  Vps.ps1

  The one place every script gets the VPS address, user, and ports from.
  Dot-source it under Stop, so a copy without it ends on the load instead of
  going on with no address (#3006, tests\test-3006-loads-under-stop.ps1):

      $ErrorActionPreference = 'Stop'
      . (Join-Path $PSScriptRoot '..\vps\Vps.ps1')

  Then, after the param block:

      if (-not $User) { $User = Get-ThornswoodVpsUser }
      if (-not $Vps) { $Vps = Get-ThornswoodVpsAddress }

  An explicit -Vps or -User on the command line still wins, because the param
  keeps whatever was passed; only an empty default is filled from here.

  WHERE THE ANSWER COMES FROM, last one wins (issue #459):

    1. scripts\vps\vps.json, tracked, the box everybody uses.
    2. This machine's own file, never tracked:
       %LOCALAPPDATA%\Thornswood\vps.json, or the file THORNSWOOD_VPS_LOCAL
       names. Any field in it replaces the same field from the tracked one,
       so {"address": "203.0.113.9"} on its own points this machine at
       another box and keeps the rest.
    3. The environment: THORNSWOOD_VPS for the address, THORNSWOOD_VPS_USER
       for the user. For one shell or one scheduled task.

  So a machine that reaches the box by another address, or a new box being
  set up before its name points at it (docs\MOVING-THE-SERVER.md, step 3),
  needs no edit to a tracked file. The tracked address is the game's name,
  never the box's address (#3690).
  tests\test-vps-defaults.ps1 fails on the address written anywhere else in a
  script.
#>

function Get-ThornswoodVps {
    $j = Get-ThornswoodVpsCommitted
    # What each place said about the address, in the order they were read, so
    # an empty answer names every file and variable behind it (#4255).
    $read = @('{0} ({1})' -f (Get-ThornswoodVpsCommittedPath), (Get-ThornswoodVpsAddressSaid $j))
    $local = Get-ThornswoodVpsLocalPath
    if ($local -and (Test-Path -LiteralPath $local)) {
        $mine = $null
        try { $mine = Get-Content -LiteralPath $local -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }
        if (-not ($mine -is [Management.Automation.PSCustomObject])) { throw "This machine's VPS file does not read as a JSON object: $local" }
        $read += '{0} ({1})' -f $local, (Get-ThornswoodVpsAddressSaid $mine)
        foreach ($p in $mine.PSObject.Properties) { $j | Add-Member -NotePropertyName $p.Name -NotePropertyValue $p.Value -Force }
    } elseif ($local) {
        $read += "$local (not there)"
    } else {
        $read += "this machine's file (none: THORNSWOOD_VPS_LOCAL and LOCALAPPDATA are not set)"
    }
    if ($env:THORNSWOOD_VPS) { $j | Add-Member -NotePropertyName address -NotePropertyValue ([string]$env:THORNSWOOD_VPS) -Force }
    else { $read += 'THORNSWOOD_VPS (not set)' }
    if ($env:THORNSWOOD_VPS_USER) { $j | Add-Member -NotePropertyName user -NotePropertyValue ([string]$env:THORNSWOOD_VPS_USER) -Force }
    if (-not ($j.PSObject.Properties['address'] -and [string]$j.address)) { throw ('No VPS address. Read in this order, the last one that sets it winning: ' + ($read -join '; ') + '. Set the address in one of them.') }
    return $j
}

# What one VPS file says about the address, for the error above.
function Get-ThornswoodVpsAddressSaid($o) {
    if (-not $o.PSObject.Properties['address']) { return 'no address' }
    if (-not [string]$o.address) { return 'address empty' }
    return 'address ' + [string]$o.address
}

# vps.json as the checkout holds it, with no machine's own file and no
# environment over it. Say-Staff.ps1 -OnTheBox takes the pins and the user
# from this alone: on a runner, a machine's own file is whatever an earlier
# job on the same account left (#3045).
function Get-ThornswoodVpsCommitted {
    $path = Get-ThornswoodVpsCommittedPath
    if (-not (Test-Path -LiteralPath $path)) {
        throw "VPS defaults not found: $path"
    }
    return (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json)
}

# Where the tracked vps.json is: beside this file.
function Get-ThornswoodVpsCommittedPath {
    $here = $PSScriptRoot
    if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
    return (Join-Path $here 'vps.json')
}

# This machine's own VPS file, which nothing in git carries. It need not exist.
function Get-ThornswoodVpsLocalPath {
    if ($env:THORNSWOOD_VPS_LOCAL) { return [string]$env:THORNSWOOD_VPS_LOCAL }
    if (-not $env:LOCALAPPDATA) { return '' }
    return (Join-Path (Join-Path $env:LOCALAPPDATA 'Thornswood') 'vps.json')
}

function Get-ThornswoodVpsAddress {
    return [string](Get-ThornswoodVps).address
}

function Get-ThornswoodVpsUser {
    $u = [string](Get-ThornswoodVps).user
    if (-not $u) { $u = 'Administrator' }
    return $u
}

# ------------------------------------------------------ ssh and scp -----
# Every ssh, scp, ssh-keygen and ssh-keyscan a script runs goes through this:
#
#     $out = Invoke-ThornswoodNative { & ssh @ssh "$User@$Vps" $cmd } 2>&1
#     $wire | Invoke-ThornswoodNative { $input | & ssh @ssh $target $cmd } 2>&1
#
# so a line the program writes on stderr is never an error by itself, and
# whether it worked is its exit code ($LASTEXITCODE), the same in Windows
# PowerShell 5.1 and PowerShell 7. Issue #941: from 28 September the box's
# OpenSSH (9.5) made the client here print "** WARNING: connection is not
# using a post-quantum key exchange algorithm" on stderr for every
# connection, until the box moved to OpenSSH 10.4 on 26 Oct 2026 (#1043). Under Windows PowerShell 5.1 a native program's stderr line
# becomes an error record whenever stderr is redirected (2>&1, 2>$null, or a
# caller that redirected the whole script), and with $ErrorActionPreference
# = 'Stop', which every script here sets, the first one stops the script.
# PowerShell 7 never does that, which is why Ship still worked and
# Install-Voice.ps1 under powershell.exe did not.
#
# Inside this function the preference is Continue, for the call in the block
# and nothing else, so the stderr lines still come out as they always did: in
# the pipeline as error records under 2>&1 (Where-Object { $_ -is [string] }
# still drops them, [string]$_ still reads them), gone under 2>$null, and on
# the screen with no redirection. A real failure is still a failure: ssh and
# scp exit non-zero (255 when they cannot connect), and the caller reads
# $LASTEXITCODE as before. Keep the block to the one native call, so nothing
# else in a script is softened. scripts\tests\test-ssh-stderr.ps1 runs a stand-in ssh
# that prints the warning, under both PowerShells.
#
# Before the call it brings this machine's copy of the bridge client up to the
# checkout's (Update-ThornswoodBridgeClient, #4136).
#
# A plain function on purpose: an advanced one (with [Parameter]) refuses
# pipeline input it has no parameter for, and the secret goes in by pipe.
function Invoke-ThornswoodNative($ThornswoodNativeCall) {
    if (-not ($ThornswoodNativeCall -is [scriptblock])) { throw 'Invoke-ThornswoodNative takes a script block: { & ssh ... }' }
    # ssh and scp go through .ssh\config's ProxyCommand, so the bridge client
    # it names is this checkout's before anything goes (#4136).
    Update-ThornswoodBridgeClient
    $ErrorActionPreference = 'Continue'
    if ($MyInvocation.ExpectingInput) { $input | & $ThornswoodNativeCall }
    else { & $ThornswoodNativeCall }
}

# ------------------------------------------------------- from outside ----
# Whether a port on the box answers from this machine: ONE try (#2975, the
# shape #2961 gave Install-Voice). Publish-Server and Deploy-Server ask the
# resources port this way once the box has said the new server answers on
# both its ports from 127.0.0.1. Until 21 Oct 2026 each tried up to 30 (or
# 10) times two seconds apart, which waited for nothing: the server listens
# on every address with one socket (skymp5-server ui.ts listens on the port
# with no host), so the socket the box found is the one outside reaches, and
# the inbound rules for 3000 and 7788 are standing rules made when the box was
# set up, not by an install. Measured on the box that day: 3000 and 7788 each
# listened on :: (one node process each), and their allow rules were there
# with remote Any. Nothing changes between the box's answer and this try, so
# a second try can only say what the first said.
#
# The try gets 5 s so TCP's own resends of a lost SYN (at 1 s and 3 s) are
# inside it. It says what it got: answered, refused (an answer from the box:
# nothing takes connections there), silent, or why it could not try (a name
# that does not resolve has not looked, so that is not called shut).
#
# The name is looked up first, on its own, and the 5 s is the port's alone.
# Handed the name, BeginConnect looked it up inside the same wait, so a
# lookup that took more than 5 s to say "no such name" (Windows trying its
# other name services) was reported as a silent port (#7423).
function Resolve-ThornswoodAddress([string]$Address) {
    return @([Net.Dns]::GetHostAddresses($Address))
}
function Get-ThornswoodPortTry([string]$Address, [int]$Port) {
    try { $ips = @(Resolve-ThornswoodAddress $Address) }
    catch {
        $e = $_.Exception
        while ($e.InnerException) { $e = $e.InnerException }
        return 'not tried: ' + $e.Message
    }
    if (-not $ips.Count) { return 'not tried: ' + $Address + ' has no address' }
    $c = New-Object Net.Sockets.TcpClient
    try {
        $ar = $c.BeginConnect([Net.IPAddress[]]$ips, $Port, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne(5000)) { return 'silent for 5 s' }
        $c.EndConnect($ar)
        return 'answered'
    } catch {
        $e = $_.Exception
        while ($e.InnerException) { $e = $e.InnerException }
        if ($e -is [Net.Sockets.SocketException] -and $e.SocketErrorCode -eq 'ConnectionRefused') { return 'refused' }
        return 'not tried: ' + $e.Message
    } finally { $c.Close() }
}

# A port that did not answer is only a fault if this machine reaches the
# box's raw ports at all. A cloud thread's container reaches nothing but
# HTTPS, through its proxy (3000, 7788 and 7789 were all silent for 5 s from
# one, 21 Oct 2026), so from there every raw port is silent whatever the box
# does. -Witness is another port on the box that answers everybody (the other
# server's resources port): when it is silent too, this port was not measured
# from here, and NotKnown says why. Answered, Said (what the try got) and
# NotKnown (empty when the try was a measurement) come back.
function Test-ThornswoodFromOutside([string]$Address, [int]$Port, [int]$Witness) {
    $said = Get-ThornswoodPortTry $Address $Port
    $notKnown = ''
    if ($said -like 'not tried: *') { $notKnown = 'it could not be tried: ' + $said.Substring(11) }
    elseif ($said -ne 'answered') {
        $w = Get-ThornswoodPortTry $Address $Witness
        if ($w -ne 'answered') { $notKnown = "this machine reaches no raw port on the box: $Witness, which answers everybody, was $w as well" }
    }
    [pscustomobject]@{ Answered = ($said -eq 'answered'); Said = $said; NotKnown = $notKnown }
}

# ------------------------------------------------------------ host key ----
# Every script that reaches the box runs ssh and scp with
# StrictHostKeyChecking=yes (issue #450), so ssh only talks to a machine whose
# key is already in this machine's known_hosts, and never adds one by itself.
# What goes into known_hosts is decided here: vps.json "hostKeys" holds the
# box's public host key fingerprints (SHA256), and a key is written only when
# the machine answering at the address shows one of them. A fingerprint is
# public: anybody who connects to port 22 is shown it. Read on 28 September
# with ssh-keyscan and matched against Patrick's known_hosts, which had held
# them since the box was set up.
#
# "hostKeyLines" beside it holds the public keys those are the fingerprints
# of, as sshd shows them, so known_hosts is written from the checkout and
# nobody asks the box first (#9789). Asking is ssh-keyscan, which opens six
# connections, one for each kind of key it knows, and logs in on none.
# OpenSSH 10.4 on the box counts each connection that never logs in as one
# second against the address it came from (sshd_config, PerSourcePenalties),
# and turns that address away once more than 15 have gathered. Every login
# reaches sshd from 127.0.0.1, so three box runs that each asked first locked
# out themselves and everybody else for a quarter of a minute.
#
# A rebuilt box has new keys. Put its fingerprints in "hostKeys" and the keys
# in "hostKeyLines" (read them in the provider's console on the box itself:
# for each C:\ProgramData\ssh\ssh_host_*_key.pub, ssh-keygen -lf <file> and
# the file's first two words), then ssh-keygen -R <address> on each machine
# and Setup-SshKey.ps1 again. tests\test-ssh-host-keys.ps1 holds the two
# lists to each other.

function Get-ThornswoodVpsHostKeys {
    return @(@((Get-ThornswoodVps).hostKeys) | Where-Object { $_ } | ForEach-Object { ([string]$_).Trim() })
}

# The pinned keys themselves, as known_hosts lines for the address, from the
# tracked vps.json's "hostKeyLines". All of them or none: none when -Pinned
# names a key vps.json does not carry, as it does while a new box is set up
# (docs\MOVING-THE-SERVER.md in the ops repository), because the lines left
# would be another box's and ssh would refuse the new one.
function Get-ThornswoodPinnedKeyLines {
    param(
        [Parameter(Mandatory = $true)][string]$Address,
        [string[]]$Pinned = (Get-ThornswoodVpsHostKeys)
    )
    $lines = @((Get-ThornswoodVpsCommitted).hostKeyLines | Where-Object { $_ } | ForEach-Object { $Address + ' ' + ([string]$_).Trim() })
    $keep = @(); $covered = @()
    foreach ($l in $lines) {
        $fp = Get-ThornswoodSshFingerprint $l
        if ($Pinned -contains $fp) { $keep += $l; $covered += $fp }
    }
    if (@($Pinned | Where-Object { $covered -notcontains $_ }).Count) { return @() }
    return $keep
}

# The SHA256 fingerprint of one known_hosts or ssh-keyscan line
# ("host keytype base64"), from ssh-keygen itself. '' when it is not a key.
function Get-ThornswoodSshFingerprint([string]$Line) {
    $tmp = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($tmp, $Line.Trim() + "`n", (New-Object Text.UTF8Encoding($false)))
        $out = @(Invoke-ThornswoodNative { & ssh-keygen -l -E sha256 -f $tmp } 2>$null)
        foreach ($o in $out) {
            $m = [regex]::Match([string]$o, 'SHA256:[A-Za-z0-9+/]+')
            if ($m.Success) { return $m.Value }
        }
        return ''
    }
    finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
}

# The known_hosts file ssh itself reads for -Address: the first
# UserKnownHostsFile that `ssh -G` (which reads the config and connects
# nowhere) gives for it. On the box through the deploy gate that is the
# gate's own box_known_hosts, which SYSTEM's ssh config names for the box
# (Install-Gate.ps1); until 1 Nov 2026 this always gave $HOME\.ssh\known_hosts,
# which the gate does not use, so Set-InboundRules -Check through the gate
# stopped saying known_hosts held no pinned key. With no address, or an ssh
# that will not say, the user's own file. One folder at a time, so the path
# is right in a cloud thread too (#2753): PowerShell on Linux takes
# '.ssh\known_hosts' as one file name in $HOME.
function Get-ThornswoodKnownHostsPath {
    param([string]$Address = '')
    $own = Join-Path (Join-Path $HOME '.ssh') 'known_hosts'
    if (-not $Address -or -not (Get-Command ssh -ErrorAction SilentlyContinue)) { return $own }
    $said = @(Invoke-ThornswoodNative { & ssh -G -o StrictHostKeyChecking=yes $Address } 2>$null)
    foreach ($l in $said) {
        $m = [regex]::Match([string]$l, '^userknownhostsfile\s+("[^"]+"|\S+)')
        if (-not $m.Success) { continue }
        $f = $m.Groups[1].Value.Trim('"')
        if ($f -eq '~' -or $f.StartsWith('~/') -or $f.StartsWith('~\')) { $f = Join-Path $HOME $f.Substring([Math]::Min(2, $f.Length)) }
        return [IO.Path]::GetFullPath($f)
    }
    return $own
}

# What known_hosts holds for the address, against the pin. Read only.
#   Status 'trusted'  every key held for the address is a pinned one
#          'wrong'    it holds a key that is not pinned: a rebuilt box, or
#                     something that once answered in its place
#          'none'     nothing for the address yet
function Test-ThornswoodKnownHost {
    param(
        [Parameter(Mandatory = $true)][string]$Address,
        [string]$KnownHosts = (Get-ThornswoodKnownHostsPath -Address $Address),
        [string[]]$Pinned = (Get-ThornswoodVpsHostKeys)
    )
    $held = @()
    if (Test-Path -LiteralPath $KnownHosts) {
        $out = @(Invoke-ThornswoodNative { & ssh-keygen -F $Address -f $KnownHosts -l -E sha256 } 2>$null)
        foreach ($o in $out) {
            if ([string]$o -match '^\s*#') { continue }
            $m = [regex]::Match([string]$o, 'SHA256:[A-Za-z0-9+/]+')
            if ($m.Success) { $held += $m.Value }
        }
    }
    $good = @($held | Where-Object { $Pinned -contains $_ })
    $bad = @($held | Where-Object { $Pinned -notcontains $_ })
    $status = 'none'
    if ($bad.Count) { $status = 'wrong' } elseif ($good.Count) { $status = 'trusted' }
    return [pscustomobject]@{ Status = $status; Pinned = $good; Wrong = $bad }
}

# The setup step. Writes the box's pinned keys into known_hosts, from vps.json
# and with no connection (#9789, above); ssh itself then refuses a machine
# that does not hold one of them. Only for a box whose keys vps.json does not
# carry is the machine at the address asked for them, and then only the ones
# that are pinned are written. Throws, writing nothing, when known_hosts
# already holds a key that is not pinned or when the machine asked shows none
# of the pinned keys. Returns how many lines it added (0 when it already
# trusted the box).
#   -Scanned  the key lines, already asked for some other way, in place of
#             ssh-keyscan, which cannot go through a ProxyCommand. A cloud
#             thread reaches the box only through the bridge (#2753), so
#             Setup-CloudSsh.ps1 has ssh itself write the key it was shown to
#             a scratch file and hands those lines here, where they meet the
#             same pin.
function Add-ThornswoodKnownHost {
    param(
        [Parameter(Mandatory = $true)][string]$Address,
        [string]$KnownHosts = (Get-ThornswoodKnownHostsPath -Address $Address),
        [string[]]$Pinned = (Get-ThornswoodVpsHostKeys),
        [string[]]$Scanned = $null
    )
    if (-not $Pinned.Count) { throw 'scripts\vps\vps.json pins no host keys, so there is nothing to check the box against. Nothing was written.' }
    $now = Test-ThornswoodKnownHost -Address $Address -KnownHosts $KnownHosts -Pinned $Pinned
    if ($now.Status -eq 'wrong') {
        throw ("$KnownHosts holds a key for $Address that is not the one scripts\vps\vps.json pins (" + ($now.Wrong -join ', ') +
               '). Either the box was rebuilt, and its new fingerprints go in vps.json first, or something else answered in its place once. Nothing was written.')
    }
    if ($now.Status -eq 'trusted') { return 0 }

    $known = @(Get-ThornswoodPinnedKeyLines -Address $Address -Pinned $Pinned)
    if ($null -ne $Scanned) { $scan = @($Scanned) }
    elseif ($known.Count) { $scan = $known }
    else { $scan = @(Invoke-ThornswoodNative { & ssh-keyscan -T 10 $Address } 2>$null) }
    $keep = @()
    foreach ($line in $scan) {
        $l = ([string]$line).Trim()
        if (-not $l -or $l.StartsWith('#')) { continue }
        $fp = Get-ThornswoodSshFingerprint $l
        if ($fp -and ($Pinned -contains $fp)) { $keep += $l }
    }
    if (-not $keep.Count) {
        throw ("The machine answering at $Address did not show any host key scripts\vps\vps.json pins (it showed " + $scan.Count +
               ' key line(s)). Do not go on from this network. Nothing was written.')
    }
    $dir = Split-Path -Parent $KnownHosts
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $text = ''
    if (Test-Path -LiteralPath $KnownHosts) { $text = [IO.File]::ReadAllText($KnownHosts) }
    if ($text -and -not $text.EndsWith("`n")) { $text += "`n" }
    $text += (($keep -join "`n") + "`n")
    [IO.File]::WriteAllText($KnownHosts, $text, (New-Object Text.UTF8Encoding($false)))
    return $keep.Count
}

# ------------------------------------------------------------ the bridge ----
# Every machine reaches the box's ssh through the bridge (#2753 for cloud
# threads, #2891 for One and each person's PC): ssh's ProxyCommand is
# connect.js, which carries the session inside a WebSocket to
# wss://thornswood.net/box/, and bridge.js on the box joins it to sshd on
# 127.0.0.1. Each machine sends a token of its own (Grant-BoxAccess.ps1
# issues and takes them away one name at a time) and logs in with a key of
# its own, which the box takes only from 127.0.0.1, so only through here.
# Port 22 then needs no outside address, and a home address that changes
# stops nothing. A Host block for the box's address in .ssh\config, between
# two marker lines, points plain "ssh Administrator@<address>" through it, so
# every script that runs ssh and scp goes this way without being told.

# Where a PC keeps its token: readable by its owner only, read by connect.js
# when THORNSWOOD_BOX_TOKEN is not set (a cloud thread sets that instead).
function Get-ThornswoodBridgeTokenPath {
    return (Join-Path (Join-Path $HOME '.ssh') 'thornswood-box-token')
}

# Whether connect.js has a token to send from here, read the way it reads one:
# THORNSWOOD_BOX_TOKEN, else the file THORNSWOOD_BOX_TOKEN_FILE names, else
# .ssh\thornswood-box-token. Without one the bridge answers 401 to every ssh
# from this machine (#5149).
function Test-ThornswoodBridgeTokenHere {
    if ([string]$env:THORNSWOOD_BOX_TOKEN) { return $true }
    $file = [string]$env:THORNSWOOD_BOX_TOKEN_FILE
    if (-not $file) { $file = Get-ThornswoodBridgeTokenPath }
    return [bool](Test-Path -LiteralPath $file -PathType Leaf)
}

# What a token looks like: 32 random bytes as base64url, 43 characters.
function Test-ThornswoodBridgeToken([string]$Token) {
    return ($Token -match '^[A-Za-z0-9_-]{40,}$')
}

function New-ThornswoodBridgeToken {
    $bytes = New-Object byte[] 32
    ([Security.Cryptography.RandomNumberGenerator]::Create()).GetBytes($bytes)
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

# What the box holds for a token: its SHA-256 in lower case hex, never the
# token itself, so nothing read off the box opens the bridge.
function Get-ThornswoodBridgeDigest([string]$Token) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $h = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Token)) } finally { $sha.Dispose() }
    return (-join ($h | ForEach-Object { $_.ToString('x2') }))
}

# A file nobody but this account can read, from its first byte: made empty,
# locked, then filled. The rules are written whole, one for this account and
# nothing else. icacls /inheritance:r takes off only the inherited rules, and
# a file made in a folder that passes nothing down (TEMP on GitHub's runners)
# holds the maker's default rules, SYSTEM and Administrators, as its own, so
# those stayed beside this account's (#5062).
function Write-ThornswoodPrivateFile([string]$Path, [string]$Text) {
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    [IO.File]::WriteAllText($Path, '')
    if ($env:OS -eq 'Windows_NT') {
        $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
        try {
            $acl = New-Object Security.AccessControl.FileSecurity
            $acl.SetAccessRuleProtection($true, $false)
            $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'Allow')))
            $item = Get-Item -LiteralPath $Path -Force
            [IO.FileSystemAclExtensions]::SetAccessControl([IO.FileInfo]$item, $acl)
            # Read back, not taken from the call (#3034).
            $got = Get-Acl -LiteralPath $Path
            $who = @($got.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | ForEach-Object { $_.IdentityReference.Value } | Sort-Object -Unique)
            if (-not $got.AreAccessRulesProtected -or ($who -join ',') -ne $me.Value) { throw ('it holds rules for ' + ($who -join ', ')) }
        } catch { Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue; throw "could not make $Path readable by this account alone, so nothing was written to it ($($_.Exception.Message))" }
    } else {
        & chmod 600 $Path
    }
    [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

# The bridge client, copied out of the checkout into .ssh\thornswood-bridge,
# so ssh keeps working when the checkout it came from moves or goes (a
# worktree is removed after its merge).
#
# The copy is kept as one folder per version, named for the hash of its
# three files and only given that name once all three are in it, and
# connect.js and listen.js at the top are two lines that load that
# version's file. .ssh\config's ProxyCommand names the top connect.js, so
# a new version is one rename of that file: a connection starting at any
# moment runs one whole version, never a new connect.js with the old ws.js.
# Older version folders stay, since a listen.js already running loads its
# own folder's connect.js for each connection.
#
# WHY, issue #4136. Until 30 Nov 2026 only the four setup scripts (Setup-
# SshKey, Setup-CloudSsh, Grant-BoxAccess, Say-Staff) copied the client,
# so a fix to the bridge reached a machine only when one of them was run
# there again (PRs 2961 and 3297 both missed One that way). Now every ssh
# and scp a script runs (Invoke-ThornswoodNative) first brings a copy this
# machine has up to the checkout's, by Update-ThornswoodBridgeClient.
# tests\test-4136-bridge-copy-updated.ps1 holds it.
#
# THORNSWOOD_BRIDGE_CLIENT names another folder for the copy, so a test can
# keep its copy in a scratch folder.
$ThornswoodBridgeClientFiles = @('connect.js', 'listen.js', 'ws.js')

function Get-ThornswoodBridgeClientPath {
    if ($env:THORNSWOOD_BRIDGE_CLIENT) { return [string]$env:THORNSWOOD_BRIDGE_CLIENT }
    return (Join-Path (Join-Path $HOME '.ssh') 'thornswood-bridge')
}

# The checkout's client: the bridge folder beside this file.
function Get-ThornswoodBridgeClientSource {
    $here = $PSScriptRoot
    if (-not $here) { $here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
    return (Join-Path $here 'bridge')
}

# The version of the client in a folder: the first 16 hex digits of the
# SHA-256 over each file's name and bytes.
function Get-ThornswoodBridgeClientVersion([string]$From) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $all = New-Object IO.MemoryStream
        foreach ($f in $ThornswoodBridgeClientFiles) {
            $src = Join-Path $From $f
            if (-not (Test-Path -LiteralPath $src)) { throw "not found: $src" }
            $name = [Text.Encoding]::UTF8.GetBytes($f + "`n")
            $all.Write($name, 0, $name.Length)
            $b = [IO.File]::ReadAllBytes($src)
            $all.Write($b, 0, $b.Length)
        }
        return ([BitConverter]::ToString($sha.ComputeHash($all.ToArray())).Replace('-', '').Substring(0, 16).ToLowerInvariant())
    } finally { $sha.Dispose() }
}

# The two lines at the top that load a version's file.
function Get-ThornswoodBridgeClientEntry([string]$Version, [string]$File) {
    return ("// Written by Install-ThornswoodBridgeClient (scripts/vps/Vps.ps1): the client is the copy in $Version.`n" +
        "require('./$Version/$File');`n")
}

# Which version the top connect.js loads, or '' when it loads none.
function Get-ThornswoodBridgeClientCurrent([string]$To) {
    $entry = Join-Path $To 'connect.js'
    if (-not (Test-Path -LiteralPath $entry)) { return '' }
    $m = [regex]::Match([IO.File]::ReadAllText($entry), "require\('\./([0-9a-f]{16})/connect\.js'\)")
    if ($m.Success -and (Test-Path -LiteralPath (Join-Path $To $m.Groups[1].Value))) { return $m.Groups[1].Value }
    return ''
}

# Copies the client in $From into its version's folder, then points the top
# connect.js and listen.js at it. Returns the folder that holds them.
function Install-ThornswoodBridgeClient([string]$From) {
    $to = Get-ThornswoodBridgeClientPath
    if (-not (Test-Path -LiteralPath $to)) { New-Item -ItemType Directory -Path $to -Force | Out-Null }
    $version = Get-ThornswoodBridgeClientVersion $From
    $dir = Join-Path $to $version
    if (-not (Test-Path -LiteralPath $dir)) {
        $making = Join-Path $to ('.' + $version + '.' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $making -Force | Out-Null
        try {
            foreach ($f in $ThornswoodBridgeClientFiles) { Copy-Item -LiteralPath (Join-Path $From $f) -Destination (Join-Path $making $f) }
            # Another run may have named the same version first: its folder
            # holds the same three files, so this one is not needed.
            try { [IO.Directory]::Move($making, $dir) } catch { if (-not (Test-Path -LiteralPath $dir)) { throw } }
        } finally {
            if (Test-Path -LiteralPath $making) { Remove-Item -LiteralPath $making -Recurse -Force }
        }
    }
    foreach ($f in 'listen.js', 'connect.js') {
        $entry = Join-Path $to $f
        $text = Get-ThornswoodBridgeClientEntry $version $f
        if ((Test-Path -LiteralPath $entry) -and [IO.File]::ReadAllText($entry) -eq $text) { continue }
        $next = $entry + '.' + [Guid]::NewGuid().ToString('N')
        [IO.File]::WriteAllText($next, $text, (New-Object Text.UTF8Encoding($false)))
        try { [IO.File]::Move($next, $entry, $true) }
        finally { if (Test-Path -LiteralPath $next) { Remove-Item -LiteralPath $next -Force } }
    }
    return $to
}

# Brings this machine's copy of the client up to the checkout's, when this
# machine has one and it is another version. A machine with no copy (a
# build runner, the box) is left with none. Invoke-ThornswoodNative calls it
# before every ssh and scp.
function Update-ThornswoodBridgeClient {
    $to = Get-ThornswoodBridgeClientPath
    if (-not (Test-Path -LiteralPath (Join-Path $to 'connect.js'))) { return }
    $from = Get-ThornswoodBridgeClientSource
    if (-not (Test-Path -LiteralPath (Join-Path $from 'connect.js'))) { return }
    if ((Get-ThornswoodBridgeClientCurrent $to) -eq (Get-ThornswoodBridgeClientVersion $from)) { return }
    try { $null = Install-ThornswoodBridgeClient $from }
    catch { throw ('The bridge client in ' + $to + ' could not be brought up to this checkout''s, so nothing was sent: ' + $_.Exception.Message) }
}

# Writes the Host block that sends ssh to the address through the bridge,
# first in .ssh\config. ssh takes the first value it finds for each option,
# so this block's User, key, host key checking and ProxyCommand win over any
# Host entry for the address further down, which can only add to what
# accumulates (another IdentityFile to try); nothing here has to read,
# rewrite or refuse a block it did not write. A second run replaces this
# one. Returns what the file held before, for a caller that has to put it
# back.
function Set-ThornswoodBridgeSsh {
    param(
        [Parameter(Mandatory = $true)][string]$Address,
        [Parameter(Mandatory = $true)][string]$User,
        [Parameter(Mandatory = $true)][string]$KeyPath,
        [string]$Node = '',
        [string]$Connect = '',
        # A box with no bridge yet (Setup-SshKey.ps1 -NewBox): the same block
        # without the ProxyCommand, so ssh goes straight to port 22 until
        # Grant-BoxAccess.ps1 -ThisMachine writes the block over it.
        [switch]$Direct,
        [string]$Begin = '# >>> thornswood bridge (Setup-SshKey.ps1)',
        [string]$End = '# <<< thornswood bridge',
        [string]$Config = (Join-Path (Join-Path $HOME '.ssh') 'config')
    )
    $before = ''
    if (Test-Path -LiteralPath $Config) { $before = [IO.File]::ReadAllText($Config) }
    $rest = [regex]::Replace($before, '(?s)' + [regex]::Escape($Begin) + '.*?' + [regex]::Escape($End) + '\r?\n?', '')
    if (-not $Direct -and (-not $Node -or -not $Connect)) { throw 'Set-ThornswoodBridgeSsh needs -Node and -Connect, or -Direct.' }
    $block = @(
        $Begin,
        "Host $Address",
        "    User $User",
        "    IdentityFile $KeyPath",
        '    IdentitiesOnly yes',
        '    StrictHostKeyChecking yes',
        $(if ($Direct) { '    # straight to port 22: this box has no bridge yet' } else { "    ProxyCommand `"$Node`" `"$Connect`"" }),
        $End
    ) -join "`n"
    $text = $block + "`n" + $(if ($rest.Trim()) { "`n" + $rest.TrimStart() } else { '' })
    $dir = Split-Path -Parent $Config
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    [IO.File]::WriteAllText($Config, $text, (New-Object Text.UTF8Encoding($false)))
    if ($env:OS -ne 'Windows_NT') { & chmod 600 $Config }
    return $before
}

# Whether ssh to the address goes through the bridge from here, by what ssh
# itself makes of its config (ssh -G), so a Host block anywhere counts.
function Test-ThornswoodBridgeSsh([string]$Address) {
    $out = @(Invoke-ThornswoodNative { & ssh -o StrictHostKeyChecking=yes -G $Address } 2>$null | ForEach-Object { [string]$_ })
    return [bool](@($out | Where-Object { $_ -match '^proxycommand .*connect\.js' }).Count)
}

# The box's host key, for a machine that reaches it through the bridge: from
# vps.json, with no connection, as Add-ThornswoodKnownHost writes it. A box
# whose keys vps.json does not carry is asked through the bridge. ssh-keyscan
# cannot run a ProxyCommand, so it asks listen.js, a port on this machine's
# loopback that carries each connection to the box through the bridge the
# same way, and what it is shown goes through the same pin as every other key
# (Add-ThornswoodKnownHost -Scanned). The token comes from the environment or
# the token file, as it does for ssh. Returns how many lines were added.
function Add-ThornswoodKnownHostThroughBridge {
    param(
        [Parameter(Mandatory = $true)][string]$Address,
        [Parameter(Mandatory = $true)][string]$Node,
        [Parameter(Mandatory = $true)][string]$Listen
    )
    $now = Test-ThornswoodKnownHost -Address $Address
    if ($now.Status -eq 'wrong') {
        throw ("known_hosts here holds a key for $Address that scripts\vps\vps.json does not pin (" + ($now.Wrong -join ', ') + "). ssh-keygen -R $Address, then run this again.")
    }
    if ($now.Status -eq 'trusted') { return 0 }
    if (@(Get-ThornswoodPinnedKeyLines -Address $Address).Count) { return (Add-ThornswoodKnownHost -Address $Address) }
    # listen.js prints the port it took, then carries each connection to the
    # box until its standard input closes. Arguments as one string, which
    # Windows PowerShell 5.1's .NET takes as well as 7's.
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $Node
    $psi.Arguments = '"' + $Listen + '"'
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $listener = [Diagnostics.Process]::Start($psi)
    try {
        $port = [string]$listener.StandardOutput.ReadLine()
        if ($port -notmatch '^\d+$') { throw 'the bridge listener did not start, so the box''s key could not be asked for. Nothing was written.' }
        $scan = @(Invoke-ThornswoodNative { & ssh-keyscan -T 20 -p $port 127.0.0.1 } 2>&1 | ForEach-Object { "$_" })
        # Each line names [127.0.0.1]:port, the listener; the key is the box's,
        # so it is written under the box's address, after the pin has seen it.
        $lines = @($scan | Where-Object { $_ -match '^\[127\.0\.0\.1\]:\d+ ' } | ForEach-Object { $Address + ' ' + ($_ -replace '^\S+\s+', '') })
        if (-not $lines.Count) {
            throw ('the box showed no host key through the bridge, so nothing was written. ssh-keyscan said: ' + (($scan | Select-Object -Last 3) -join ' '))
        }
        return (Add-ThornswoodKnownHost -Address $Address -Scanned $lines)
    }
    finally {
        # Closing its input is how listen.js is told to stop. Either step can
        # find it already gone, which is the end wanted, so neither says more.
        try { $listener.StandardInput.Close() } catch { <# already ended, its input closed with it #> }
        if (-not $listener.WaitForExit(3000)) { try { $listener.Kill() } catch { <# ended between the wait and the kill #> } }
    }
}
