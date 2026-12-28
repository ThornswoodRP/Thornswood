<#
.SYNOPSIS
  Reads eleven game server settings and the number of NPC settings on Dev or Main.

.DESCRIPTION
  #10773. Check-ProdParity records types. To compare a Deployment with the
  settings already on the box, read only the fixed values below. The same
  file holds secrets, so never print a parser error or a caller's choice
  of property. The gate passes only -Server. The harness gives -Root a
  temporary parent of the two server folders.

.EXAMPLE
  pwsh scripts/vps/Box-Run.ps1 -Line 'Read-ServerSettings -Server dev'
#>
[CmdletBinding()]
param(
    [ValidateSet('dev', 'main')][string]$Server = 'dev',
    [string]$Root = 'C:\'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# JSON names are case sensitive. Refuse duplicate names rather than letting
# the last occurrence silently replace the value the operator meant to check.
function Get-SettingsObject([System.Text.Json.JsonElement]$Object) {
    $fields = [Collections.Generic.Dictionary[string,System.Text.Json.JsonElement]]::new([StringComparer]::Ordinal)
    foreach ($entry in $Object.EnumerateObject()) {
        $fields.Add($entry.Name, $entry.Value)
    }
    return $fields
}

$keys = @(
    'thornswoodRequirePass', 'npcEnabled', 'thornswoodLoadOrderRefuse',
    'thornswoodVoicePort', 'thornswoodMostOnline', 'maxPlayers',
    'equipmentSlotCheckEnabled', 'equipmentSpellCheckEnabled', 'equipmentInventoryCheckEnabled',
    'npcAllowCrimeFaction', 'npcAllowEssential'
)
$document = $null
try {
    $folder = if ($Server -eq 'dev') { 'Thornswood-Server-Dev' } else { 'Thornswood-Server' }
    $path = Join-Path (Join-Path $Root $folder) 'server-settings.json'
    $text = [IO.File]::ReadAllText($path, [Text.UTF8Encoding]::new($false, $true))
    $document = [System.Text.Json.JsonDocument]::Parse($text)
    $settings = Get-SettingsObject $document.RootElement
    $rows = foreach ($key in $keys) {
        $value = 'missing'
        if ($settings.ContainsKey($key)) {
            $element = $settings[$key]
            $value = switch ($element.ValueKind) {
                True   { 'true' }
                False  { 'false' }
                Number {
                    if ([double]::IsFinite($element.GetDouble())) { $element.GetRawText() }
                    else { 'withheld' }
                }
                default { 'withheld' }
            }
        }
        "$key=$value"
    }
    $count = 'missing'
    if ($settings.ContainsKey('npcSettings')) {
        $npc = $settings['npcSettings']
        # A property literally named Count hides the dictionary's .Count in PowerShell.
        $count = if ($npc.ValueKind -eq 'Object') { (Get-SettingsObject $npc).get_Count() } else { 'withheld' }
    }
} catch {
    [Console]::Error.WriteLine('Cannot read server-settings.json.')
    exit 1
} finally {
    if ($null -ne $document) { $document.Dispose() }
}

# Nothing reaches the broker until the whole report is safe to print.
$rows
"npcSettings.keys=$count"
