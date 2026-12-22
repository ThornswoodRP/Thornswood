<#
  test-5653-retired-boards.ps1

      pwsh -NoProfile -File .\tests\test-5653-retired-boards.ps1

  WHY THIS EXISTS. Issue #5653. #4359 retired the hub's boards, and the box
  still held their files in the live site's data folder: board.json,
  active.md, archive.md, suggestions.md and todo.md, each with the .bak a
  -Docs deploy leaves. No verb of the deploy gate moved anything out of
  that folder. scripts\vps\Archive-RetiredBoards.ps1 moves exactly those
  into a locked archive folder, and is the gate's Archive-RetiredBoards.

  What it checks:
    1. the gate takes Archive-RetiredBoards with no parameters, so its
       folders are always the live site's and the box's archive, and its
       reads name Lock-Folder.ps1, which the script dot-sources;
    2. the script's folders are the live site's data folder and
       C:\Thornswood-Archive, and it names the five retired boards;
    3. run against folders of its own: no data folder stops it with 1;
       a folder with none of the files says nothing to move, exits 0 and
       makes no archive folder;
    4. on Windows, where the lock is real: every retired file and its .bak
       goes, each said, byte for byte, into one locked archive folder;
       help.md, help.md.bak, the session logs and the site's other files
       stay; and a second run has nothing to move. Off Windows this part
       says SKIP, which is not a pass: the Windows shares run it.

  Nothing connects anywhere. Everything it writes is in its own temp folder.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$repo = Split-Path -Parent $Here
. (Join-Path $PSScriptRoot 'Windows.ps1')   # $OnWindows and Get-BoxPowerShell (#2957)

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 }
    exit 0
}

$Retired = @('board.json', 'active.md', 'archive.md', 'suggestions.md', 'todo.md')
$Names = @($Retired) + @($Retired | ForEach-Object { $_ + '.bak' })

# ---- 1. the verb ----------------------------------------------------------
Write-Host 'the verb'
$verbs = [IO.File]::ReadAllText((Join-Path $repo 'scripts/vps/gate/verbs.json')) | ConvertFrom-Json
$p = $verbs.verbs.PSObject.Properties['Archive-RetiredBoards']
Yes 'the gate has an Archive-RetiredBoards verb' ($null -ne $p)
if ($null -eq $p) { Done }
$v = $p.Value
Yes '  that runs scripts/vps/Archive-RetiredBoards.ps1' ($v.script -eq 'scripts/vps/Archive-RetiredBoards.ps1')
Yes '  with no parameters and nothing fixed, so nobody names other folders' (
    @($v.params.PSObject.Properties).Count -eq 0 -and @($v.fixed).Count -eq 0 -and $null -eq $v.PSObject.Properties['out'])
Yes '  and its reads name Lock-Folder.ps1, which it runs' (@($v.reads) -contains 'scripts/vps/Lock-Folder.ps1')
Yes '  and it is not marked as one that only reads, since it moves files' ($null -eq $v.PSObject.Properties['onlyReads'])

# ---- 2. the script --------------------------------------------------------
Write-Host ''
Write-Host 'the script'
$script = Join-Path $repo 'scripts/vps/Archive-RetiredBoards.ps1'
Yes 'the script is there' (Test-Path -LiteralPath $script)
if (-not (Test-Path -LiteralPath $script)) { Done }
$text = [IO.File]::ReadAllText($script)
Yes 'its data folder is the live site''s' ($text.Contains("[string]`$Data = 'C:\Thornswood-Docs\data'"))
Yes 'and its archive is C:\Thornswood-Archive' ($text.Contains("[string]`$Archive = 'C:\Thornswood-Archive'"))
Yes 'it names the five boards #4359 retired, and no others' ($text.Contains("`$Retired = @('board.json', 'active.md', 'archive.md', 'suggestions.md', 'todo.md')"))
$t4359 = [IO.File]::ReadAllText((Join-Path $repo 'site/tests/test-4359-board-editor-gone.js'))
Yes '  the same five that test-4359 holds gone from the site' ($t4359.Contains("const GONE = ['board.json', 'active.md', 'archive.md', 'suggestions.md', 'todo.md'];"))

function Run([string]$data, [string]$archive) {
    $out = & (Get-BoxPowerShell) -NoProfile -NonInteractive -File $script -Data $data -Archive $archive 2>&1
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($out | ForEach-Object { "$_" }) }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ts-5653-' + [guid]::NewGuid().ToString('N'))
try {
    # ---- 3. anywhere ------------------------------------------------------
    Write-Host ''
    Write-Host 'run, anywhere'
    $arch = Join-Path $tmp 'archive'
    $r = Run (Join-Path $tmp 'no-such-data') $arch
    Yes ('no data folder stops it with 1 (exit {0})' -f $r.Code) ($r.Code -eq 1 -and ($r.Out -join ' ') -match 'There is no ')

    $clean = Join-Path $tmp 'clean'
    [void](New-Item -ItemType Directory -Force -Path $clean)
    [IO.File]::WriteAllText((Join-Path $clean 'help.md'), 'typed help')
    [IO.File]::WriteAllText((Join-Path $clean 'help.md.bak'), 'older help')
    $r = Run $clean $arch
    Yes ('a folder with none of them says nothing to move and exits 0 (exit {0})' -f $r.Code) ($r.Code -eq 0 -and ($r.Out -join ' ') -match 'nothing to move')
    Yes '  and makes no archive folder' (-not (Test-Path -LiteralPath $arch))
    Yes '  and leaves help.md and its .bak' ((Test-Path -LiteralPath (Join-Path $clean 'help.md')) -and (Test-Path -LiteralPath (Join-Path $clean 'help.md.bak')))

    # ---- 4. on Windows ----------------------------------------------------
    Write-Host ''
    Write-Host 'run, on Windows'
    if (-not $OnWindows) {
        Write-Host 'SKIP  the move and the lock: the archive folder''s lock is a Windows access list, so the Windows shares run this part'
    } else {
        $data = Join-Path $tmp 'data'
        [void](New-Item -ItemType Directory -Force -Path (Join-Path $data 'session-logs'))
        $bytes = @{}
        foreach ($n in $Names) {
            $b = [Text.Encoding]::UTF8.GetBytes('{"typed":"' + $n + ' on the hub"}')
            [IO.File]::WriteAllBytes((Join-Path $data $n), $b)
            $bytes[$n] = $b
        }
        $stay = @('help.md', 'help.md.bak', 'roadmap.md', 'board.json.old', 'session-logs\one.json')
        foreach ($n in $stay) { [IO.File]::WriteAllText((Join-Path $data $n), 'stays') }

        $r = Run $data $arch
        $said = $r.Out -join "`n"
        Yes ('it exits 0 (exit {0})' -f $r.Code) ($r.Code -eq 0)
        $made = @(Get-ChildItem -LiteralPath $arch -Directory -ErrorAction SilentlyContinue)
        Yes '  into one archive folder, retired-boards-<stamp>' ($made.Count -eq 1 -and $made[0].Name -match '^retired-boards-\d{8}-\d{6}$')
        if ($made.Count -eq 1) {
            $to = $made[0].FullName
            $missing = @($Names | Where-Object { -not $said.Contains('moved  ' + (Join-Path $data $_) + '  ->  ' + (Join-Path $to $_)) })
            Yes ('  it says each of the ten files it moved' + $(if ($missing.Count) { ' (not said: ' + ($missing -join ', ') + ')' } else { '' })) ($missing.Count -eq 0)
            $wrong = @($Names | Where-Object { -not (Test-Path -LiteralPath (Join-Path $to $_)) -or
                -not [Linq.Enumerable]::SequenceEqual([byte[]][IO.File]::ReadAllBytes((Join-Path $to $_)), [byte[]]$bytes[$_]) })
            Yes ('  each is in the archive byte for byte' + $(if ($wrong.Count) { ' (not: ' + ($wrong -join ', ') + ')' } else { '' })) ($wrong.Count -eq 0)
            Yes '  and the archive holds nothing else' (@(Get-ChildItem -LiteralPath $to -Force).Count -eq $Names.Count)
            . (Join-Path $repo 'scripts/vps/Lock-Folder.ps1')
            Yes '  the archive folder is locked: it takes nothing from above and lets no Users in' (Test-ThornswoodFolderLocked -Path $to)
            $acl = Get-Acl -LiteralPath $to
            $named = @($acl.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]) | ForEach-Object { $_.IdentityReference.Value } | Sort-Object -Unique)
            $keepers = @('S-1-5-18', 'S-1-5-32-544', [Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
            Yes ('  and only SYSTEM, Administrators and the account that ran it have a rule (' + ($named -join ', ') + ')') (@($named | Where-Object { $keepers -notcontains $_ }).Count -eq 0)
        }
        $left = @($Names | Where-Object { Test-Path -LiteralPath (Join-Path $data $_) })
        Yes ('the data folder holds none of them' + $(if ($left.Count) { ' (still: ' + ($left -join ', ') + ')' } else { '' })) ($left.Count -eq 0)
        $gone = @($stay | Where-Object { -not (Test-Path -LiteralPath (Join-Path $data $_)) })
        Yes ('and everything else in it stays: help.md, help.md.bak, roadmap.md, board.json.old, the session logs' + $(if ($gone.Count) { ' (gone: ' + ($gone -join ', ') + ')' } else { '' })) ($gone.Count -eq 0)
        Yes 'it ends by saying the folder holds none of them' ($said -match 'holds none of them now')

        $r = Run $data $arch
        Yes ('a second run has nothing to move and exits 0 (exit {0})' -f $r.Code) ($r.Code -eq 0 -and ($r.Out -join ' ') -match 'nothing to move')
        Yes '  and makes no second archive folder' (@(Get-ChildItem -LiteralPath $arch -Directory).Count -eq 1)

        # One file on its own goes on its own.
        [IO.File]::WriteAllText((Join-Path $data 'todo.md.bak'), 'left by a later deploy')
        $r = Run $data $arch
        Yes ('a lone todo.md.bak is moved on its own (exit {0})' -f $r.Code) ($r.Code -eq 0 -and @($r.Out | Where-Object { $_ -like 'moved  *' }).Count -eq 1 -and
            -not (Test-Path -LiteralPath (Join-Path $data 'todo.md.bak')))
    }
} finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
}
Done
