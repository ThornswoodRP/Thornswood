# The realm list keeps both channels in view and marks the active channel.
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

$xaml = [IO.File]::ReadAllText((Join-Path $Repo 'launcher\app\MainWindow.axaml'))
$shell = [IO.File]::ReadAllText((Join-Path $Repo 'launcher\app\Shell.cs'))

$panel = [regex]::Match($xaml, '(?s)<StackPanel x:Name="ServerRows".*?</Button>\s*</StackPanel>').Value
Yes 'both realms have exactly one row, in fixed Main then Dev order' (
    $panel.IndexOf('x:Name="BtnServerMain"') -ge 0 -and
    $panel.IndexOf('x:Name="BtnServerMain"') -lt $panel.IndexOf('x:Name="BtnServerDev"') -and
    ([regex]::Matches($xaml, 'x:Name="BtnServer(?:Main|Dev)"')).Count -eq 2)
Yes 'both rows align their selection, name, population and ping' (
    ([regex]::Matches($panel, 'ColumnDefinitions="20,\*,92,56"')).Count -eq 2)
$at = $shell.IndexOf('static void DrawServerPick()')
$end = $shell.IndexOf('static void PaintServerChip()', $at)
$draw = if ($at -ge 0 -and $end -gt $at) { $shell.Substring($at, $end - $at) } else { '' }
Yes 'current channel chooses the corresponding row and radio' (
    $draw.Contains('btnServerMain.Tag = cfg.IsDev ? "off" : "on";') -and
    $draw.Contains('btnServerDev.Tag = cfg.IsDev ? "on" : "off";') -and
    $draw.Contains('radioServerMain.IsVisible = !cfg.IsDev;') -and
    $draw.Contains('radioServerDev.IsVisible = cfg.IsDev;'))
Yes 'the selected and switchable realms have accessible names' (
    $draw.Contains('AutomationProperties.SetName(btnServerMain, cfg.IsDev') -and
    $draw.Contains('AutomationProperties.SetName(btnServerDev, cfg.IsDev'))
Yes 'the two realm rows refresh their status' ($draw.Contains('PaintServerChip();'))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail -gt 0) { exit 1 }
exit 0
