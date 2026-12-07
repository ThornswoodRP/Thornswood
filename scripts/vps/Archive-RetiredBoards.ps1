<#
  Archive-RetiredBoards.ps1

      pwsh scripts/vps/Box-Run.ps1 -Line 'Archive-RetiredBoards'     from any session with gh, through the deploy gate
      .\scripts\vps\Archive-RetiredBoards.ps1 -Data <folder> -Archive <folder>   anywhere, for the harness

  Moves the hub's retired board files out of the live site's data folder
  into a locked archive folder on the box, and says each file it moved.
  Issue #5653.

  WHY THIS EXISTS. #4359 took the hub's board editor out of the site, and
  since build-1.3.13 nothing reads these files: board.json, active.md,
  archive.md, suggestions.md and todo.md. The box still held them in
  C:\Thornswood-Docs\data, with the .bak a -Docs deploy leaves beside each
  (Deploy-Docs.ps1 backs up every document there before it writes). No
  verb moved anything out of that folder: Deploy-Docs only copies in.

  ARCHIVED, NOT DELETED. board.json holds what people typed on the hub, so
  every file goes, whole and unchanged, into
  C:\Thornswood-Archive\retired-boards-<yyyyMMdd-HHmmss>. That folder is
  locked as private before anything moves into it (Lock-ThornswoodFolder
  -Only: SYSTEM, Administrators and the account running it, nobody else),
  because the site's own account could read these where they were and
  nobody needs to now.

  ONLY THOSE NAMES. The files it moves are the five above and each one's
  .bak, named exactly, and nothing else in the folder: help.md.bak and the
  other documents' backups stay, as does everything the site still reads.

  Says 'moved  <file>  ->  <where>' for each, and 'nothing to move' and
  makes no folder when none is there, so a second run is harmless. A move
  that fails says 'FAILED <file>: <why>', the rest still go, and it ends 1.
  A lock that fails ends it 1 before anything moves.

  WHO RUNS IT. Archive-RetiredBoards is a verb of the deploy gate
  (scripts\vps\gate\verbs.json) with no parameters, so the folders are
  always the live site's and the archive above. tests\test-5653-retired-boards.ps1
  runs it against folders of its own.
#>
[CmdletBinding()]
param(
    # The live site's data folder.
    [string]$Data = 'C:\Thornswood-Docs\data',
    # Where each run's archive folder is made.
    [string]$Archive = 'C:\Thornswood-Archive'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'Lock-Folder.ps1')

# The hub's boards, as #4359 retired them, and the .bak a -Docs deploy left beside each.
$Retired = @('board.json', 'active.md', 'archive.md', 'suggestions.md', 'todo.md')
$Names = @($Retired) + @($Retired | ForEach-Object { $_ + '.bak' })

if (-not (Test-Path -LiteralPath $Data -PathType Container)) {
    Write-Host "STOP. There is no $Data, so there is no site data folder to move anything out of."
    exit 1
}

$found = @($Names | Where-Object { Test-Path -LiteralPath (Join-Path $Data $_) -PathType Leaf })
if (-not $found.Count) {
    Write-Host "nothing to move: $Data holds none of $($Names -join ', ')"
    exit 0
}

$to = Join-Path $Archive ('retired-boards-' + (Get-Date).ToString('yyyyMMdd-HHmmss'))
try {
    [void][IO.Directory]::CreateDirectory($to)
    Lock-ThornswoodFolder -Path $to -Only
    if (-not (Test-ThornswoodFolderLocked -Path $to)) { throw 'it still takes rules from above or lets Users in' }
} catch {
    Write-Host ("FAILED locking ${to}: " + $_.Exception.Message + '. Nothing was moved.')
    exit 1
}

$bad = 0
foreach ($n in $found) {
    $from = Join-Path $Data $n
    $dest = Join-Path $to $n
    try {
        Move-Item -LiteralPath $from -Destination $dest
        Write-Host "moved  $from  ->  $dest"
    } catch {
        $bad++
        Write-Host ("FAILED $from" + ': ' + $_.Exception.Message)
    }
}

$left = @($Names | Where-Object { Test-Path -LiteralPath (Join-Path $Data $_) })
Write-Host ("{0} moved into {1}, {2} failed. {3}" -f ($found.Count - $bad), $to, $bad,
    $(if ($left.Count) { "Still in ${Data}: " + ($left -join ', ') } else { "$Data holds none of them now." }))
if ($bad) { exit 1 }
exit 0
