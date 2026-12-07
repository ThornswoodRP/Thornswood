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
    Engine tools (optional, -IncludeEngineTools) the C++ compiler, CMake and
                   yarn, for the engine build's fallback on the runners (below)

  What it deliberately does NOT install, unless -IncludeEngineTools asks:
    CMake, vcpkg, or the C++ half of Visual Studio Build Tools. The server
    that runs here is not built here, it is copied here already built.

  THE ENGINE TOOLS, FOR THE ENGINE BUILD'S FALLBACK (#459). Patrick decided on
  15 Oct that the engine is built in CI on GitHub's runner first and on the
  VPS runners when GitHub refuses it ("C, then B"), the way the build check
  falls back (.github\workflows\engine.yml). Measured on the box on 16 Oct:
  no C++ compiler, no CMake and no yarn, so the fallback stops at
  Build-Engine.ps1's tool check. So -IncludeEngineTools puts in, through
  Microsoft's own installer held to its signature (below), the "Desktop
  development with C++" workload (Microsoft.VisualStudio.Workload.VCTools) with
  what it recommends, the Windows SDK among them, and the CMake that comes in
  Visual Studio (Microsoft.VisualStudio.Component.VC.CMake.Project), which is
  where Build-Engine.ps1 and Build-Server.ps1 look for it: several GB, not yet
  measured on the box. Into the Build Tools install already on the box when
  there is one (setup.exe modify), or a new one from the bootstrapper when
  there is none. The bootstrapper is Microsoft's own
  aka.ms/vs/17/release/vs_buildtools.exe, which has no fixed hash to pin (it
  changes with every Visual Studio servicing release), so it is held to its
  Authenticode signature instead: valid, and signed by Microsoft Corporation,
  or it is deleted unrun. And yarn, which the fork builds its client and its
  server's JavaScript half with: classic, which the fork's yarn.lock files
  are written for ("yarn lockfile v1"), the release -YarnVersion names,
  from npm, into Node's own folder, which is on every account's PATH (a
  global install goes to the profile of whoever runs it, which no runner
  account reads). Nothing is built here by it, and vcpkg is the fork's own,
  fetched with the fork by each build.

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
    # The C++ compiler, CMake and yarn, for the engine build's fallback on the
    # runners (#459). See the header.
    [switch]$IncludeEngineTools,
    # The yarn -IncludeEngineTools puts in Node's folder: classic, the release
    # the fork's yarn.lock files are written for.
    [string]$YarnVersion = '1.22.22',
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

# --- Visual Studio's installer, for the engine tools below ------------------
# Nothing for the launcher (#5374, the header): only -IncludeEngineTools uses
# these.
$pf86 = ${env:ProgramFiles(x86)}
if (-not $pf86) { $pf86 = $env:ProgramFiles }
$vswhere = Join-Path $pf86 'Microsoft Visual Studio\Installer\vswhere.exe'

# --- Engine tools, only if asked (#459) --------------------------------------
# The C++ workload and CMake into the Build Tools install above, and yarn into
# Node's folder. Asked of vswhere and of Node's folder, the places
# Build-Engine.ps1 and Build-Server.ps1 look.
function Test-EngineTools {
    $vs = $null
    if (Test-Path -LiteralPath $vswhere) {
        $vs = @(& $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null) | Select-Object -First 1
    }
    $cm = $null
    if ($vs) {
        $c = Join-Path $vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
        if (Test-Path -LiteralPath $c) { $cm = $c }
    }
    $nodeDir = $null
    $nd = Get-Command node -ErrorAction SilentlyContinue
    if ($nd) { $nodeDir = Split-Path -Parent $nd.Source }
    $yarn = $null
    if ($nodeDir -and (Test-Path -LiteralPath (Join-Path $nodeDir 'yarn.cmd'))) { $yarn = Join-Path $nodeDir 'yarn.cmd' }
    @{ Cpp = $vs; CMake = $cm; Yarn = $yarn; NodeDir = $nodeDir }
}
if ($IncludeEngineTools) {
    $et = Test-EngineTools
    if ($et.Cpp -and $et.CMake) {
        Write-Host "C++ workload and CMake already present: $($et.Cpp)" -ForegroundColor Green
    } else {
        Write-Host 'Engine tools: the C++ workload and CMake' -ForegroundColor Cyan
        $engineAdds = @('--add', 'Microsoft.VisualStudio.Workload.VCTools', '--includeRecommended', '--add', 'Microsoft.VisualStudio.Component.VC.CMake.Project')
        $btPath = $null
        if (Test-Path -LiteralPath $vswhere) { $btPath = @(& $vswhere -latest -products '*' -property installationPath 2>$null) | Select-Object -First 1 }
        if ($btPath) {
            $setup = Join-Path $pf86 'Microsoft Visual Studio\Installer\setup.exe'
            if (-not (Test-Path -LiteralPath $setup)) { throw "Microsoft's installer is not at $setup, so the Build Tools install at $btPath cannot be changed. Nothing more was installed." }
            # The installer the Build Tools left, held to its signature like the bootstrapper.
            $sig = Get-AuthenticodeSignature -LiteralPath $setup
            $who = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
            if ("$($sig.Status)" -ne 'Valid' -or $who -notmatch '^CN=Microsoft Corporation,') {
                throw "$setup is not a valid Microsoft-signed file (status $($sig.Status), signer '$who'), so it was not run. Nothing more was installed."
            }
            Write-Host "  adding to the Build Tools install at $btPath, several GB; this takes a while" -ForegroundColor DarkGray
            $etArgs = @('modify', '--installPath', "`"$btPath`"", '--quiet', '--norestart', '--nocache') + $engineAdds
            $p = Start-Process -FilePath $setup -ArgumentList $etArgs -Wait -PassThru
        } else {
            $vsBoot = Join-Path $tmp 'vs_buildtools.exe'
            Write-Host '  no Build Tools install here: downloading the Visual Studio 2022 Build Tools bootstrapper' -ForegroundColor DarkGray
            Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vs_buildtools.exe' -OutFile $vsBoot -UseBasicParsing
            # No fixed hash exists for it (see the header), so its signature decides.
            $sig = Get-AuthenticodeSignature -LiteralPath $vsBoot
            $who = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
            if ("$($sig.Status)" -ne 'Valid' -or $who -notmatch '^CN=Microsoft Corporation,') {
                Remove-Item -LiteralPath $vsBoot -Force -ErrorAction SilentlyContinue
                throw "The Build Tools bootstrapper is not a valid Microsoft-signed file (status $($sig.Status), signer '$who'), so it was deleted unrun. Nothing was installed."
            }
            Write-Host "  signature valid, $($who.Split(',')[0]); installing, several GB; this takes a while" -ForegroundColor DarkGray
            $p = Start-Process -FilePath $vsBoot -ArgumentList (@('--quiet', '--wait', '--norestart', '--nocache') + $engineAdds) -Wait -PassThru
        }
        # 3010 is "done, a restart finishes it"; the tools work before that restart.
        if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw "The installer exited with $($p.ExitCode) putting in the C++ workload. Its log is under $env:TEMP\dd_*.log." }
        $et = Test-EngineTools
        if (-not $et.Cpp -or -not $et.CMake) {
            throw ("The installer finished (exit $($p.ExitCode)) but " + $(if (-not $et.Cpp) { 'vswhere finds no C++ compiler' } else { "there is no cmake.exe in $($et.Cpp)" }) + '.')
        }
        Write-Host "  C++ workload and CMake in $($et.Cpp)" -ForegroundColor Green
    }
    if ($et.Yarn) {
        Write-Host "yarn already in Node's folder: $($et.Yarn)" -ForegroundColor Green
    } else {
        if (-not $et.NodeDir) { throw 'There is no node on this machine to put yarn beside. Nothing more was installed.' }
        Write-Host "yarn $YarnVersion, into Node's folder $($et.NodeDir)" -ForegroundColor Cyan
        & (Join-Path $et.NodeDir 'npm.cmd') install --global --prefix $et.NodeDir ('yarn@' + $YarnVersion)
        if ($LASTEXITCODE -ne 0) { throw "npm exited with $LASTEXITCODE installing yarn $YarnVersion." }
        $et = Test-EngineTools
        if (-not $et.Yarn) { throw "npm finished but there is no yarn.cmd in $($et.NodeDir)." }
        Write-Host "  yarn $(& $et.Yarn --version) at $($et.Yarn)" -ForegroundColor Green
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
$et = Test-EngineTools
Write-Host ("  {0,-6} {1}" -f 'c++', $(if ($et.Cpp -and $et.CMake) { "$($et.Cpp), with CMake" } elseif ($et.Cpp) { 'present, but no CMake' } else { 'not installed (-IncludeEngineTools for the engine build)' })) -ForegroundColor DarkGray
Write-Host ("  {0,-6} {1}" -f 'yarn', $(if ($et.Yarn) { $et.Yarn } else { 'not installed (-IncludeEngineTools for the engine build)' })) -ForegroundColor DarkGray
$free = [math]::Round((Get-PSDrive C).Free / 1GB, 1)
Write-Host ("  disk   {0} GB free on C:" -f $free) -ForegroundColor DarkGray

Write-Host ''
Write-Host 'Open a NEW window so the updated PATH applies, then send the server payload.' -ForegroundColor Yellow
