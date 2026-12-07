# Throwaway measurement for #8201 (not for merging): the real cmdlets, on a
# GitHub-hosted runner, with Set-RunnerFirewall from Install-Runner.ps1.
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { 'SKIP not Windows'; exit 0 }
$src = Get-Content -Raw (Join-Path $PSScriptRoot '..\deploy\Install-Runner.ps1')
$gl = [regex]::Match($src, "(?s)\`$guardLib = \(Get-ThornswoodFirewallScript\) \+ @'\r?\n(.*?)\r?\n'@").Groups[1].Value
function Sync-ThornswoodFirewall { }
$grdStore = 'PersistentStore'
. ([scriptblock]::Create($gl))
$g = 'TS 8201 measure'
$many = @(1..1203 | ForEach-Object { '10.0.' + [int][Math]::Floor($_ / 256) + '.' + ($_ % 256) })
'MEASURE first: ' + (Set-RunnerFirewall '*S-1-5-7' $g $many)
$r = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $g)
'MEASURE rules: ' + (($r | ForEach-Object { $_.Name + ' / ' + $_.DisplayName }) -join ' | ')
'MEASURE again: ' + (Set-RunnerFirewall '*S-1-5-7' $g @('1.2.3.4', '5.6.7.8'))
$r = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $g)
'MEASURE rules: ' + (($r | ForEach-Object { $_.Name + ' / ' + $_.DisplayName + ' / ' + (($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ',') }) -join ' | ')
try { Set-RunnerFirewall '*S-1-5-7' $g @('1.2.3.4', 'not-an-address') } catch { 'MEASURE bad write: ' + $_.Exception.Message }
$r = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $g)
'MEASURE after bad: ' + (($r | ForEach-Object { $_.Name + ' / ' + (($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ',') }) -join ' | ')
'MEASURE remove: ' + (Remove-RunnerFirewall $g)
'MEASURE left: ' + @(Get-NetFirewallRule -PolicyStore $grdStore -Group $g -EA SilentlyContinue).Count
'1 passed, 0 failed'
