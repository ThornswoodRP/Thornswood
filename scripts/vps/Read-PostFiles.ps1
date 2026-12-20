<#
  Read-PostFiles.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Read-PostFiles -Issue 8907'   from any session with gh, a cloud thread included
      .\scripts\vps\Read-PostFiles.ps1 -Folder <post files> -Issue <n> -Out <folder>   anywhere, for the harness

  Brings down the pictures and files the Discord bot kept from the forum
  posts behind one issue. Issue #8937.

  WHY THIS EXISTS. A post in #test-findings or #suggestions goes on the board
  as words only: GitHub's API takes no file, and a Discord link to one is a
  run of ids that stops working within a day. On 13 Dec 2026 Patrick copied
  each playtest screenshot out of Discord by hand so a thread could see it.
  The bot now keeps a copy of every file on each message it files or
  carries (bot_posts.py keep_files), in its data folder on the box,
  post-files\<issue>\<mark>-<n>-<name>. This verb is how a thread reads them.

  WHAT IT DOES. Copies every file in -Folder\<Issue> into -Out\<Issue>, where
  the gate seals it to whoever asked (Box-Run.ps1 puts it in its run folder),
  and prints each one's name and size. Nothing is printed from inside a file.

  Reads only. Opens the folder's files and writes only under -Out; connects
  to nothing. Runs in PowerShell 7 and Windows PowerShell 5.1.
  tests\test-8937-post-files.ps1 runs it against a folder of its own.

  Exits 0 when it wrote at least one file, 1 when the line was not one it
  takes or the issue has no files kept.
#>
[CmdletBinding()]
param(
    # The bot's kept post files (bot_posts.py POST_FILES).
    [string]$Folder = 'C:\Thornswood-Bot\data\post-files',
    # The issue whose files come down.
    [string]$Issue = '',
    # Where the files are written. The gate sets it to a folder of the run's own.
    [string]$Out = ''
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Stop([string]$why) {
    Write-Host "STOP. $why"
    exit 1
}

if (-not $Out) { Stop 'Say where the files go with -Out. The gate sets it.' }
if ($Issue -notmatch '^[0-9]{1,6}$') { Stop 'Name the issue with -Issue <its number>.' }
$from = Join-Path $Folder ([string][int]$Issue)
if (-not (Test-Path -LiteralPath $from -PathType Container)) {
    Stop "The bot has kept no files for #$Issue (there is no $from)."
}
$files = @(Get-ChildItem -LiteralPath $from -File | Where-Object { $_.Name -notlike '*.part' } | Sort-Object Name)
if ($files.Count -eq 0) { Stop "The bot has kept no files for #$Issue." }

$to = Join-Path $Out ([string][int]$Issue)
New-Item -ItemType Directory -Force -Path $to | Out-Null
$bytes = 0
foreach ($f in $files) {
    Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $to $f.Name)
    $bytes += $f.Length
    Write-Host ('  {0,-60} {1,10:N0} bytes  kept {2}' -f $f.Name, $f.Length, $f.LastWriteTime.ToString('yyyy-MM-dd h:mm tt'))
}
Write-Host ''
Write-Host ('{0} file(s) for #{1}, {2:N0} bytes, written to {3}' -f $files.Count, $Issue, $bytes, $to)
exit 0
