<#
  Bootstrap-VPS.ps1

  Run this ON THE VPS, once, in PowerShell 7, which Setup-SshKey.ps1 -NewBox
  puts on a new box before anything else runs there (#5356). It brings the
  box up to what the Thornswood server needs and nothing more.

  What it installs:
    PowerShell 7   the pinned release, if the box has an older one, so
                   scripts behave the same here as on the build machine
    Node 24        matching the build machine exactly
    Git (optional) only if you want to pull updates here rather than copy them

  What it deliberately does NOT install: CMake, vcpkg, yarn, MSBuild, or any
    part of Visual Studio Build Tools. The server that runs here is not built
    here, it is copied here already built, and the engine is built only on
    GitHub's own runner (.github\workflows\engine.yml, windows-2022), with no
    fallback to the box (#4983). Until #8517 -IncludeEngineTools put the C++
    workload, CMake and yarn here for that fallback, several GB nothing used.

  NO LAUNCHER BUILD TOOLS (#5374). Until the flip (#4013, #4983) the build
  check fell back to the box's runners when GitHub's own was refused (#2393),
  and the launcher was built there with MSBuild, so an option of this script put
  MSBuild and the .NET Framework 4.8.1 targeting pack here (#498, Patrick,
  12 Oct). Since then the launcher is .NET 10 and Native AOT (#4823) and every
  build runs on GitHub's hosted runners: no workflow in the public repository
  runs on the box, and the ops repository's box jobs (box-run.yml and the
  rest) build nothing. The box runners never build the launcher, so that
  option and Install-Runner.ps1's check for it went (#5374).

  On the Node version: scam_native.node is a Node-API addon (it exports
  napi_register_module_v1 and links node-addon-api), and Node-API is ABI stable
  across major versions, so the 22.11.0 already on this box would load it. 24 is
  installed anyway so that "does the addon match the runtime" never has to be
  asked again.

  winget does not exist on Windows Server 2022, so everything here is a direct
  MSI. Git is resolved at download time. PowerShell 7 and Node are not: each
  is one exact release with the SHA-256 its makers publish for it, because the
  newest on the day is whatever the next fresh box happens to get, and both
  keep every release at the same address, so those URLs do not rot.
#>
[CmdletBinding()]
param(
    [int]   $GamePort     = 7777,
    [int]   $ResourcePort = 3000,
    [string]$NodeMajor    = 'v24',
    # The Node release a fresh box gets, and the SHA-256 of its x64 msi from
    # https://nodejs.org/dist/<version>/SHASUMS256.txt. Bump both together, on
    # purpose. Never below the build machine, which ran v24.15.0 on 24 Sep.
    # v24.21.0 is the newest v24 as of that day and so what this script was
    # already installing; v24.17.0 and v24.18.1, both after the build
    # machine's, are security releases.
    [string]$NodeVersion  = 'v24.21.0',
    [string]$NodeSha256   = 'bb0eaee134f9357f22aea915ee793343e627aefc1e66488164bac6915bce2cac',
    # The PowerShell 7 release and the SHA-256 of its x64 msi from the
    # release's hashes.sha256, the same pair Setup-SshKey.ps1 -NewBox puts on
    # a new box (#5356). Bump both files together.
    [string]$PwshVersion  = '7.6.10',
    [string]$PwshSha256   = '7d8daea48b450d4d62fcd1ac4d6faa7ac2db5e11aba5061ee81b7496adca8c07',
    [switch]$IncludeGit,
    [switch]$SkipFirewall
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# --- refuse to run anywhere that is not the VPS -----------------------------
#
# Windows is asked what this machine is: the box is Windows Server, a gaming
# PC is a workstation. Until #3041 a second net under it looked for the game
# in C:\Thornswood and C:\Thornswood-DevBuild, which a launcher on another
# drive is not in; scripts\vps\BoxGuard.ps1 says why the game is not looked
# for at all, and why not being able to tell is a refusal too.
# ---- BoxGuard.ps1 (copy) ----
function Get-ThornswoodBoxRefusal {
    # scripts\vps\BoxGuard.ps1 says why this asks Windows rather than looking
    # for the game, and why it refuses when it cannot tell (#3041).
    try { $type = [int](Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop).ProductType }
    catch { return ('Windows did not say whether this is a server (' + $_.Exception.Message + '), so it is not taken for the box') }
    if ($type -eq 2 -or $type -eq 3) { return '' }
    if ($type -eq 1) { return 'this is a Windows workstation, a gaming PC or a developer''s machine, not the box' }
    return ('Windows gives this machine product type ' + $type + ', which is not a server, so it is not taken for the box')
}
# ---- end BoxGuard.ps1 ----
$notBox = Get-ThornswoodBoxRefusal
if ($notBox) { throw ($notBox + '. Nothing was changed.') }
Write-Host "host: $env:COMPUTERNAME   user: $env:USERNAME" -ForegroundColor Cyan
Write-Host "PowerShell currently: $($PSVersionTable.PSVersion)" -ForegroundColor Cyan
Write-Host ''

$tmp = Join-Path $env:TEMP 'thornswood-bootstrap'
if (-not (Test-Path $tmp)) { New-Item -ItemType Directory -Path $tmp -Force | Out-Null }

function Install-Msi([string]$url, [string]$name, [string]$sha256) {
    $file = Join-Path $tmp (Split-Path $url -Leaf)
    Write-Host "  downloading $name" -ForegroundColor DarkGray
    Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing
    # Checked before msiexec sees it, when there is a published value to check
    # against. A file that does not match is deleted and never installed.
    if ($sha256) {
        $got = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
        if ($got -ne $sha256) {
            Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
            throw "$name does not match its published SHA-256, so it was not installed. Expected $sha256, got $got"
        }
        Write-Host "  checksum matched for $name" -ForegroundColor DarkGray
    }
    $mb = [math]::Round((Get-Item $file).Length / 1MB, 1)
    Write-Host "  installing  $name ($mb MB), this takes a minute" -ForegroundColor DarkGray
    $p = Start-Process msiexec.exe -ArgumentList @('/i', "`"$file`"", '/quiet', '/norestart') -Wait -PassThru
    if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) {
        throw "$name installer exited with $($p.ExitCode)"
    }
}

# --- PowerShell 7 -----------------------------------------------------------
# This runs in it (Setup-SshKey.ps1 -NewBox put it here first); a box with an
# older release gets the pinned one, a newer one is left as it is.
$havePwsh = $null
if (Get-Command pwsh -ErrorAction SilentlyContinue) { $havePwsh = [version](& pwsh -NoProfile -Command '$PSVersionTable.PSVersion.ToString()').Trim().Split('-')[0] }
if ($havePwsh -and $havePwsh -ge [version]$PwshVersion) {
    Write-Host "PowerShell 7 already present: $havePwsh" -ForegroundColor Green
} else {
    Write-Host "PowerShell $PwshVersion (currently $(if ($havePwsh) { $havePwsh } else { 'absent' }))" -ForegroundColor Cyan
    Install-Msi "https://github.com/PowerShell/PowerShell/releases/download/v$PwshVersion/PowerShell-$PwshVersion-win-x64.msi" "PowerShell $PwshVersion" $PwshSha256
}

# --- Node -------------------------------------------------------------------
$haveNode = $null
if (Get-Command node -ErrorAction SilentlyContinue) { $haveNode = (& node --version).Trim() }
if ($haveNode -and $haveNode.StartsWith($NodeMajor)) {
    Write-Host "Node already on the right major: $haveNode" -ForegroundColor Green
} else {
    Write-Host "Node ($NodeVersion, currently $(if ($haveNode) { $haveNode } else { 'absent' }))" -ForegroundColor Cyan
    # The exact release above rather than the newest $NodeMajor on the day.
    if (-not $NodeVersion.StartsWith("$NodeMajor.")) { throw "NodeVersion $NodeVersion is not a $NodeMajor release" }
    Install-Msi "https://nodejs.org/dist/$NodeVersion/node-$NodeVersion-x64.msi" "Node $NodeVersion" $NodeSha256
}

# --- Git, only if asked -----------------------------------------------------
if ($IncludeGit -and -not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host 'Git' -ForegroundColor Cyan
    $rel = Invoke-RestMethod 'https://api.github.com/repos/git-for-windows/git/releases/latest' `
                             -Headers @{ 'User-Agent' = 'thornswood' } -UseBasicParsing
    $asset = $rel.assets | Where-Object { $_.name -like '*64-bit.exe' -and $_.name -notlike '*Portable*' } | Select-Object -First 1
    if ($asset) {
        $file = Join-Path $tmp $asset.name
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $file -UseBasicParsing
        Start-Process $file -ArgumentList '/VERYSILENT','/NORESTART' -Wait
    }
}

# --- firewall ---------------------------------------------------------------
# SLikeNet is UDP. A TCP-only rule looks exactly like a dead server: the client
# sits there and times out with nothing in the log to explain it. The rules go
# in the box's own policy store, which is the only place the firewall takes a
# rule from once Set-InboundRules.ps1 -Own has run (scripts\vps\BoxFirewall.ps1,
# #3896), and Group Policy is refreshed after the last one is made.
# ---- BoxFirewall.ps1 (copy) ----
function Sync-ThornswoodFirewall {
    # scripts\vps\BoxFirewall.ps1 (#3896): the firewall takes the box's policy
    # store when Group Policy is refreshed, so every change to the store ends here.
    $was = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $said = @(& gpupdate.exe /target:computer /force 2>&1 | ForEach-Object { [string]$_ } | Where-Object { $_.Trim() })
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $was
    if ($rc -ne 0) { throw ('gpupdate did not refresh the box''s policy, so the firewall has not taken the change (exit ' + $rc + '): ' + ($said -join ' ')) }
}
# ---- end BoxFirewall.ps1 ----
if (-not $SkipFirewall) {
    Write-Host ''
    Write-Host 'firewall' -ForegroundColor Cyan
    $rules = @(
        @{ Name = 'Thornswood game (UDP)';      Port = $GamePort;     Protocol = 'UDP' }
        @{ Name = 'Thornswood game (TCP)';      Port = $GamePort;     Protocol = 'TCP' }
        @{ Name = 'Thornswood resources (TCP)'; Port = $ResourcePort; Protocol = 'TCP' }
    )
    $made = 0
    foreach ($r in $rules) {
        # What the firewall takes, local rules included until -Own has run (#5334).
        if (Get-NetFirewallRule -PolicyStore ActiveStore -DisplayName $r.Name -ErrorAction SilentlyContinue) {
            Write-Host "  already there   $($r.Name)" -ForegroundColor DarkGray
        } else {
            New-NetFirewallRule -PolicyStore localhost -DisplayName $r.Name -Direction Inbound -Action Allow `
                                -Protocol $r.Protocol -LocalPort $r.Port | Out-Null
            $made++
            Write-Host "  opened          $($r.Protocol)/$($r.Port)  $($r.Name)" -ForegroundColor DarkGray
        }
    }
    if ($made) { Sync-ThornswoodFirewall; Write-Host '  the firewall has taken them (Group Policy refreshed)' -ForegroundColor DarkGray }
}

# --- report -----------------------------------------------------------------
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
            [Environment]::GetEnvironmentVariable('Path', 'User')

Write-Host ''
Write-Host 'ready:' -ForegroundColor Green
foreach ($c in 'pwsh','node','git') {
    $cmd = Get-Command $c -ErrorAction SilentlyContinue
    if ($cmd) {
        $v = switch ($c) {
            'pwsh' { & pwsh -NoProfile -Command '$PSVersionTable.PSVersion.ToString()' }
            default { (& $c --version) -join ' ' }
        }
        Write-Host ("  {0,-6} {1}" -f $c, $v) -ForegroundColor DarkGray
    } else {
        Write-Host ("  {0,-6} not installed" -f $c) -ForegroundColor DarkGray
    }
}
$free = [math]::Round((Get-PSDrive C).Free / 1GB, 1)
Write-Host ("  disk   {0} GB free on C:" -f $free) -ForegroundColor DarkGray

Write-Host ''
Write-Host 'Open a NEW window so the updated PATH applies, then send the server payload.' -ForegroundColor Yellow
