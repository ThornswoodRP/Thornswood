<#
  test-6993-shipped-ini.ps1

      pwsh -NoProfile -File tests\test-6993-shipped-ini.ps1

  #6993: no Nexus-Run verb returned the values of an INI a collection file
  ships, so a shipped default (TrueHUD's MCM\Config\TrueHUD\settings.ini,
  mod 62775, file 798218, #6019) could not be recorded without a Nexus
  sign-in. Read-NexusFile.ps1 -Ini names one INI path in the file's Data
  layout and prints its sha256 and each section, key and value, and nothing
  else of the file.

  It checks:
    P  ConvertFrom-ShippedIni (scripts\release\CollectionRecord.ps1): the
       sha256 and size of the bytes; sections and keys in file order; keys
       before any section; a UTF-8 byte order mark; values trimmed and kept
       whole after the first =; comments, blank lines and other lines left
       out, only counted
    F  Format-ShippedIni prints the path, the sha256 and the size, then each
       section and its keys, and no comment text
    V  Read-NexusFile.ps1 takes -Ini, and nexus-verbs.json lets the
       Read-NexusFile verb pass it, as a Data path ending .ini with no ..

  The download itself is test-2914-nexus-scripts.ps1's, against its
  stand-in Nexus. Read only.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$ok) {
    if ($ok) { $script:pass++; Write-Host ('PASS  ' + $what) } else { $script:fail++; Write-Host ('FAIL  ' + $what) }
}

$lib = Join-Path $Repo 'scripts/release/CollectionRecord.ps1'
. $lib
$have = [bool](Get-Command ConvertFrom-ShippedIni -ErrorAction SilentlyContinue) -and [bool](Get-Command Format-ShippedIni -ErrorAction SilentlyContinue)
Yes 'P0 CollectionRecord.ps1 has ConvertFrom-ShippedIni and Format-ShippedIni' $have

if ($have) {
    $text = "top=1`r`n; a comment, never printed`r`n[General]`r`nbEnabled = 1`r`n  fScale=0.75  `r`n# another comment`r`n`r`nsUrl=a=b;c`r`nnot a key line`r`n[Widgets]`r`niMode=2`r`n"
    $bytes = [byte[]](@(0xEF, 0xBB, 0xBF) + [Text.Encoding]::UTF8.GetBytes($text))
    $want = ([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))).ToLowerInvariant()
    $ini = ConvertFrom-ShippedIni $bytes
    Yes 'P1 the sha256 and size are of the bytes as shipped, mark and all' ($ini.Sha256 -eq $want -and $ini.Size -eq $bytes.Length)
    $names = @($ini.Sections | ForEach-Object { $_.Name })
    Yes 'P2 sections in file order, with the keys before any section under none' (($names -join '|') -eq '|General|Widgets')
    $gen = @($ini.Sections | Where-Object { $_.Name -eq 'General' })[0]
    $keys = @($gen.Entries | ForEach-Object { $_.Setting + '=' + $_.Text })
    Yes 'P3 keys and values trimmed, in order, and a value keeps everything after the first =' (($keys -join '|') -eq 'bEnabled=1|fScale=0.75|sUrl=a=b;c')
    $none = @($ini.Sections | Where-Object { $_.Name -eq '' })[0]
    $first = @($none.Entries | ForEach-Object { $_.Setting })
    Yes 'P4 the byte order mark is not part of the first key' (($first -join '|') -eq 'top')
    Yes 'P5 a line that is neither a section nor a key is left out and counted' ($ini.Skipped -eq 1)
    $lines = @(Format-ShippedIni 'MCM\Config\T\settings.ini' $ini)
    $all = $lines -join "`n"
    Yes 'F1 the print names the path, the sha256 and the size' ($all.Contains('MCM\Config\T\settings.ini') -and $all.Contains($want) -and $all.Contains([string]$bytes.Length + ' bytes'))
    Yes 'F2 it prints each section and key = value' ($all -match '(?m)^\s+\[General\]$' -and $all -match '(?m)^\s+fScale = 0\.75$' -and $all -match '(?m)^\s+\[Widgets\]$' -and $all -match '(?m)^\s+iMode = 2$')
    Yes 'F3 and no comment and no other line of the file' (-not $all.Contains('comment') -and -not $all.Contains('not a key line'))
    Yes 'F4 and says how many lines it left out' ($all -match '1 line\(s\) that are neither a section nor a key')
}

$scriptPath = Join-Path $Repo 'scripts/release/Read-NexusFile.ps1'
$parseErrors = $null
[void][Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$null, [ref]$parseErrors)
Yes 'V0 Read-NexusFile.ps1 parses' (@($parseErrors).Count -eq 0)
$script = Get-Content -Raw -LiteralPath $scriptPath
Yes 'V1 Read-NexusFile.ps1 takes -Ini' ($script -match '\[string\]\$Ini\b')
$verbs = Get-Content -Raw -LiteralPath (Join-Path $Repo 'scripts/release/nexus-verbs.json') | ConvertFrom-Json
$rule = [string]$verbs.verbs.'Read-NexusFile'.params.Ini
Yes 'V2 the Read-NexusFile verb passes -Ini' ($rule -ne '')
if ($rule) {
    Yes 'V3 it takes a Data path ending .ini' ('MCM/Config/TrueHUD/settings.ini' -match $rule -and 'SKSE/Plugins/TrueHUD.ini' -match $rule)
    Yes 'V4 and refuses .., a path from the root, a backslash and a file that is not an .ini' (-not ('../x.ini' -match $rule) -and -not ('a/../x.ini' -match $rule) -and -not ('/x.ini' -match $rule) -and -not ('a\x.ini' -match $rule) -and -not ('a/x.esp' -match $rule))
}

Write-Host ''
Write-Host ($script:pass.ToString() + ' passed, ' + $script:fail + ' failed')
if ($script:fail) { exit 1 }
exit 0
