# Expand Install-Voice's here-string exactly as the script does and look at the
# text that would actually be sent. Skipping this step is how '$log' silently
# became '**' and killed live voice twice.
$src = Get-Content (Join-Path $PSScriptRoot '..\deploy\Install-Voice.ps1') -Raw

# What the outer script would have set by the time the here-string is built.
$Root = 'C:\Thornswood-Voice-Dev'
$Port = 7789
$TaskName = 'Thornswood Dev Voice'
$Site = 'https://thornswood.net'
# Every outer value the here-string reads. Leave one out and it expands to
# nothing, which is the whole failure this script exists to catch, so a
# missing one here would hide the very thing being looked for. The list is
# not kept by hand: tests\test-4831-voice-check-sets-every-value.ps1 parses the
# here-string for every outer variable it reads and fails the build check
# when this script does not set one of them (#4831).
$Bind = '0.0.0.0'
$ChatRange = 'on'
# The relay line, built before the here-string and empty when there is no
# relay, which is every box today. Empty is right here and not a missing
# value: with a relay it is "set THORNSWOOD_TURN_URL=<address>&& ", which
# tests\test-voice-turn-url.ps1 builds and runs.
$turnSet = ''
# Voice through the service (#9819): Dev voice, which $Root is, is the one
# folder the install lets have it on, so the line with it is the one looked
# at, made as Install-Voice.ps1 makes it. Off it is empty, as with no relay.
$forwardSet = 'set THORNSWOOD_VOICE_FORWARD=on&& '
# The folder-lock refusal and the task's account are both read from this. An
# install without -AsSystem is the one that refuses an unlocked box, so that
# is the line to look at.
$AsSystem = $false
# The voice cap, made the way Install-Voice.ps1 makes it: the record's dev
# numbers, since $Root is the dev voice folder. Empty only when the record
# gives no voice number, which is no cap, as the install says too.
# Loaded under Stop, so a MaxOnline.ps1 that is missing or does not parse
# ends the check here (#3006); the rest runs under Continue as before.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\deploy\MaxOnline.ps1')
$ErrorActionPreference = 'Continue'
$mostSet = ''
$mostGot = Get-MostOnline -Channel dev
if ($mostGot.Voice -gt 0) { $mostSet = "set THORNSWOOD_VOICE_MOST=$([int]$mostGot.Voice)&& " }
# The build the new service is checked by after its start, read out of
# voice-server.js the way Install-Voice.ps1 reads it from the file it sends.
$vs = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\..\voice\voice-server.js'))
$b = [regex]::Match($vs, "const\s+BUILD\s*=\s*'([^']+)'")
if (-not $b.Success) { throw 'voice-server.js names no const BUILD' }
$expectBuild = $b.Groups[1].Value

$m = [regex]::Match($src, '(?s)\$remote = @"\r?\n(.*?)\r?\n"@')
if (-not $m.Success) { throw 'could not find the install here-string' }
$expanded = $ExecutionContext.InvokeCommand.ExpandString($m.Groups[1].Value)
Write-Output ("expanded remote script: {0} lines" -f ($expanded -split "`n").Count)
Write-Output ""

# Any outer variable that expanded to nothing shows up as an empty pattern.
$problems = 0
foreach ($line in ($expanded -split "`n")) {
    $l = $line.Trim()
    if ($l -match "-like\s*\(\s*'\*'\s*\+\s*\+" -or $l -match "'\*'\s*\+\s*''\s*\+\s*'\*'" -or $l -match "-like\s*'\*\*'") {
        Write-Output ("  MATCHES EVERYTHING: " + $l); $problems++
    }
    # A quoted empty string where a path belongs.
    if ($l -match "Join-Path\s+''" -or $l -match "-LocalPort\s*$" -or $l -match "TaskName\s+''" -or $l -match "^\`$wantBuild\s*=\s*''") {
        Write-Output ("  EMPTY VALUE: " + $l); $problems++
    }
    # set NAME=&& or set NAME=" : an environment variable handed nothing.
    # The service then falls back to its own default and the setting silently
    # does not apply, which is worse than failing, because everything looks
    # like it worked.
    foreach ($m in [regex]::Matches($l, 'set\s+([A-Z_]+)=(?=&&|")')) {
        Write-Output ("  EMPTY ENV VALUE: " + $m.Groups[1].Value + "  in: " + $l); $problems++
    }
}

Write-Output "--- the lines that decide what gets killed, as sent ---"
foreach ($line in ($expanded -split "`n")) {
    $l = $line.Trim()
    if ($l -match 'CommandLine -like' -or $l -like '$log =*' -or $l -match 'THORNSWOOD_VOICE_PORT' -or $l -like '$wantBuild =*' -or
        $l -match 'LocalPort' -or $l -match 'NetFirewallRule') {
        Write-Output ("  " + $l)
    }
}
Write-Output ""
Write-Output ("problems found: " + $problems)
if ($problems) { exit 1 }
