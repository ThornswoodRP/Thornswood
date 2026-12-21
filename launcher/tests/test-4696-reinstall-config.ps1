# Run the installer's actual merge in isolation, without starting setup or the launcher.
$ErrorActionPreference = 'Stop'
$app = Join-Path $PSScriptRoot '../app'
$steps = (Get-Content -Raw (Join-Path $app 'InstallSteps.cs')).Replace("`r`n", "`n")
$start = $steps.IndexOf('        internal static JsonObject Merge(')
$end = $steps.IndexOf('        internal static JsonObject ReadJson(', $start)
$merge = $steps.Substring($start, $end - $start)
$velo = (Get-Content -Raw (Join-Path $app 'Velo.cs')).Replace("`r`n", "`n")
$start = $velo.IndexOf('        public static string ChannelFor(Config cfg)')
$end = $velo.IndexOf("`n        }", $start) + "`n        }".Length
$channelFor = $velo.Substring($start, $end - $start)
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Nodes;
public static class ReinstallConfig {
    public sealed class Config {
        public string Channel = "";
        public string UpdateBranch = "main";
    }
    private interface IVelopackLocator { string Channel { get; } }
    private static IVelopackLocator Locator => null;
$merge
$channelFor
    public static string Run(string disk, string package, bool? folder) {
        var card = new Dictionary<string, JsonNode>();
        if (folder.HasValue) card["MakeOwnGame"] = JsonValue.Create(folder.Value);
        return Merge(JsonNode.Parse(disk) as JsonObject, JsonNode.Parse(package) as JsonObject, card).ToJsonString();
    }
}
"@
$disk = '{"Theme":"Ember","MusicOff":true,"MusicLevel":"17","AutoJoin":false,"MakeOwnGame":false,"VortexGame":"ExistingFolder","ServerAddress":"old.invalid","ServerPort":"7777","VoiceUrl":"https://old.invalid/voice","Channel":"dev","UpdateBranch":"dev","ServerPassword":"local-only","FuturePreference":[1,2]}'
$package = '{"Theme":"Forge","MusicOff":false,"MusicLevel":"50","AutoJoin":true,"MakeOwnGame":true,"VortexGame":"PackageFolder","ServerAddress":"new.invalid","ServerPort":"7787","VoiceUrl":"https://new.invalid/voice","Channel":"","ServerPassword":"","FuturePreference":[0]}'
$merged = [ReinstallConfig]::Run($disk, $package, $null) | ConvertFrom-Json -AsHashtable
$script:fails = 0
function Check($name, $ok) {
    if ($ok) { Write-Host "PASS $name" }
    else { Write-Host "FAIL $name"; $script:fails++ }
}
Check 'reinstall keeps theme' ($merged.Theme -ceq 'Ember')
Check 'reinstall keeps music off and volume' ($merged.MusicOff -eq $true -and $merged.MusicLevel -ceq '17')
Check 'reinstall keeps auto-join off' ($merged.AutoJoin -eq $false)
Check 'reinstall keeps both folder preferences' ($merged.MakeOwnGame -eq $false -and $merged.VortexGame -ceq 'ExistingFolder')
Check 'reinstall keeps fields the package does not own' ($merged.ServerPassword -ceq 'local-only' -and ($merged.FuturePreference -join ',') -ceq '1,2')
Check 'reinstall updates the build addresses and ports' ($merged.ServerAddress -ceq 'new.invalid' -and $merged.ServerPort -ceq '7787' -and $merged.VoiceUrl -ceq 'https://new.invalid/voice')
Check 'an explicit main channel replaces the old channel' ($merged.Channel -ceq '')
function FeedChannel($settings) {
    $config = [ReinstallConfig+Config]::new()
    if ($settings.Contains('Channel')) { $config.Channel = $settings.Channel }
    if ($settings.Contains('UpdateBranch')) { $config.UpdateBranch = $settings.UpdateBranch }
    return [ReinstallConfig]::ChannelFor($config)
}
Check 'Main setup over Dev updates the branch and selects the Main feed' ($merged.UpdateBranch -ceq 'main' -and (FeedChannel $merged) -ceq 'main')
$namedMain = [ReinstallConfig]::Run($disk, '{"Channel":"main"}', $null) | ConvertFrom-Json -AsHashtable
Check 'a setup that names Main also selects the Main feed' ($namedMain.Channel -ceq 'main' -and (FeedChannel $namedMain) -ceq 'main')
$dev = [ReinstallConfig]::Run('{"Channel":"","UpdateBranch":"main"}', '{"Channel":"dev"}', $null) | ConvertFrom-Json -AsHashtable
Check 'Dev setup over Main updates the branch and selects the Dev feed' ($dev.UpdateBranch -ceq 'dev' -and (FeedChannel $dev) -ceq 'dev')
$noChannel = [ReinstallConfig]::Run($disk, '{"VoicePort":"7878"}', $null) | ConvertFrom-Json -AsHashtable
Check 'an older setup without a channel preserves the install channel and branch' ($noChannel.Channel -ceq 'dev' -and $noChannel.UpdateBranch -ceq 'dev')
$changed = [ReinstallConfig]::Run($disk, $package, $true) | ConvertFrom-Json -AsHashtable
Check 'a fresh choice on the setup card still wins' ($changed.MakeOwnGame -eq $true)
$fresh = [ReinstallConfig]::Run('{}', $package, $false) | ConvertFrom-Json -AsHashtable
Check 'a clean install takes build settings, not the packager preferences' ($fresh.ServerAddress -ceq 'new.invalid' -and $fresh.MakeOwnGame -eq $false -and !$fresh.Contains('Theme') -and !$fresh.Contains('VortexGame'))
$window = Get-Content -Raw (Join-Path $app 'InstallWindow.cs')
Check 'choosing a root loads its own folder preference before showing the route' ($window -match 'chkOwn\.IsChecked\s*=\s*Config\.Load\(Path\.Combine\(installRoot, "config\.json"\)\)\.MakeOwnGame;')
Write-Host "$(14 - $fails) passed, $fails failed"
if ($fails) { exit 1 }
