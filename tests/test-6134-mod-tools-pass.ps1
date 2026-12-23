<#
  test-6134-mod-tools-pass.ps1

      pwsh -NoProfile -File .\tests\test-6134-mod-tools-pass.ps1

  Issue #6134. scripts\mods\Check-FromGame.ps1 and scripts\mods\Build-ModMenus.py
  had no test they pass: tests\test-4232-mods-tools.ps1 holds only the cases
  where each must stop, because Check-FromGame builds against the recipes
  that ship and Build-ModMenus edits the mods' own files by their bytes.
  This runs both, unchanged, against a made-up game and made-up mods, with
  nothing of Bethesda's or the mods' authors in them, and holds that each
  passes there:

    1. tests\fixtures\2827 writes the made-up game, and the same game on
       another build; tests\fixtures\6134 writes SkyUI_SE.bsa, SkyHUD.bsa
       and AHZmoreHUD.bsa into both, with what six of Build-ModMenus.py's
       eight edits look for;
    2. Build-ModMenus.py, its own main on those six rows of its MENUS,
       writes FromGameModMenus.cs from them and exits 0; --check says the
       file is what it writes, and says DIFFERS with exit 1 once a byte of
       it is changed;
    3. Check-FromGame.ps1, run from a scratch copy of the repository whose
       recipes are the made-up game's (tests\fixtures\2827's FixtureMenu.cs
       and FixtureBoard.cs, which Build-StartMenu.py and Build-NoticeBoard.py
       wrote from it) and the FromGameModMenus.cs of step 2, makes all nine
       files byte for byte, exits 0 and writes each into -Out;
    4. each of the six mod menus it wrote carries its edit: no value column
       in an item list, no "$VALUE" label or ItemValueText field placed, and
       the HUD's, moreHUD's and the journal's action bytes changed;
    5. against the same game on another build it exits 1, naming the start
       menu and the board as not made, and still makes the six mod menus.

  The two rows left out: SkyUI's inventory edit refuses any movie but SkyUI
  6.11's own (it pins its sha256), and RaceMenu's rewrites RaceMenu's slider
  code, which a made-up movie would have to carry whole.

  Everything is written under out\harness, which git ignores. Needs Python
  and PowerShell 7, as the two tools do.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$App = [IO.Path]::Combine($Repo, 'launcher', 'app')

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
# A command's output and exit code, its errors among its output.
function Run([string]$exe, [string[]]$argv) {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $out = @(& $exe @argv 2>&1 | ForEach-Object { [string]$_ })
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $old
    return [pscustomobject]@{ Out = $out; Rc = $rc }
}
function Show($r) { $r.Out | ForEach-Object { Write-Host "      $_" } }

$python = $null
foreach ($n in 'python', 'python3') {
    $c = Get-Command $n -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($c) { $python = $c.Source; break }
}
Yes 'Python is on this machine, as Build-ModMenus.py and the made-up game need' ([bool]$python)
if (-not $python) { Done }
$pwsh = (Get-Process -Id $PID).Path

$work = [IO.Path]::Combine($Repo, 'out', 'harness', 'ts-6134-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$null = New-Item -ItemType Directory -Force -Path $work
try {
    # ---- 1. the made-up game and mods -----------------------------------------------
    $game = Join-Path $work 'game'
    $changed = Join-Path $work 'changed'
    $gameFx = [IO.Path]::Combine($Repo, 'tests', 'fixtures', '2827', 'from-game-fixture.py')
    $modFx = [IO.Path]::Combine($Repo, 'tests', 'fixtures', '6134', 'mod-menus-fixture.py')
    $made = @(
        (Run $python @('-I', $gameFx, $game)),
        (Run $python @('-I', $gameFx, $changed, '--changed')),
        (Run $python @('-I', $modFx, $game)),
        (Run $python @('-I', $modFx, $changed))
    )
    $bsas = @('Skyrim - Interface.bsa', 'Skyrim - Meshes0.bsa', 'SkyUI_SE.bsa', 'SkyHUD.bsa', 'AHZmoreHUD.bsa')
    Yes ('1. the fixtures write the made-up game and its mods, and the same on another build ({0})' -f ($bsas -join ', ')) (
        @($made | Where-Object { $_.Rc -ne 0 }).Count -eq 0 -and
        @($game, $changed | ForEach-Object { $d = $_; $bsas | Where-Object { -not (Test-Path -LiteralPath (Join-Path $d $_)) } }).Count -eq 0)
    if (@($made | Where-Object { $_.Rc -ne 0 }).Count) { $made | ForEach-Object { Show $_ }; Done }

    # ---- 2. Build-ModMenus.py ---------------------------------------------------------
    # The scratch copy of the repository Check-FromGame runs from in step 3.
    $copy = Join-Path $work 'repo'
    $copyApp = [IO.Path]::Combine($copy, 'launcher', 'app')
    $copyMods = [IO.Path]::Combine($copy, 'scripts', 'mods')
    $null = New-Item -ItemType Directory -Force -Path $copyApp, $copyMods
    $recipe = Join-Path $copyApp 'FromGameModMenus.cs'

    $build = Run $python @('-I', $modFx, '--build', $game, '--recipe', $recipe)
    $lines = @($build.Out | Where-Object { $_ -match '^Data\\Interface\\' })
    Yes ('2. Build-ModMenus.py makes the six menus from the made-up mods and writes their recipe ({0} made)' -f $lines.Count) (
        $build.Rc -eq 0 -and $lines.Count -eq 6 -and (Test-Path -LiteralPath $recipe))
    if ($build.Rc -ne 0) { Show $build; Done }
    $text = [IO.File]::ReadAllText($recipe)
    Yes '   the recipe names each of them in Mods, from the archives it read' (
        $text -match 'public static readonly MenuRecipe\[\] Mods = \{ SkyUIConfig, SkyUIItemCard, SkyHUDMenu, MoreHUDInfo, MoreHUDInfoExported, SkyUIJournal \};' -and
        $text -match 'Archive = "SkyHUD\.bsa"' -and $text -match 'Archive = "AHZmoreHUD\.bsa"')
    $check = Run $python @('-I', $modFx, '--build', $game, '--recipe', $recipe, '--check')
    Yes '   --check says the recipe is what it writes, exit 0' ($check.Rc -eq 0 -and @($check.Out | Where-Object { $_ -match '^\s+ok\s' }).Count -eq 1)
    $off = Join-Path $work 'FromGameModMenus-off.cs'
    [IO.File]::WriteAllText($off, ($text -replace 'Size = (\d+),', { 'Size = ' + ([int]$_.Groups[1].Value + 1) + ',' }))
    $differs = Run $python @('-I', $modFx, '--build', $game, '--recipe', $off, '--check')
    Yes '   and DIFFERS, exit 1, for a recipe it did not write' ($differs.Rc -eq 1 -and @($differs.Out | Where-Object { $_ -match 'DIFFERS' }).Count -eq 1)

    # ---- 3. Check-FromGame.ps1 --------------------------------------------------------
    # The launcher's own FromGame code, every file but the recipes; the
    # made-up game's recipes in their place, under their shipped names. It has
    # no weapons, so its list of them is empty (tests\test-9742-launcher-loops.ps1
    # has some).
    $recipes = 'FromGameMenu.cs', 'FromGameBoard.cs', 'FromGameModMenus.cs', 'FromGameLoopList.cs'
    $code = @(Get-ChildItem -LiteralPath $App -Filter 'FromGame*.cs' -File | Where-Object { $recipes -notcontains $_.Name })
    foreach ($f in $code) { Copy-Item -LiteralPath $f.FullName -Destination $copyApp }
    $fx2827 = [IO.Path]::Combine($Repo, 'tests', 'fixtures', '2827')
    Copy-Item -LiteralPath (Join-Path $fx2827 'FixtureMenu.cs') -Destination (Join-Path $copyApp 'FromGameMenu.cs')
    Copy-Item -LiteralPath (Join-Path $fx2827 'FixtureBoard.cs') -Destination (Join-Path $copyApp 'FromGameBoard.cs')
    Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'tests', 'fixtures', '6134', 'FromGameShipped.cs')) -Destination $copyApp
    $noLoops = [regex]::Replace([IO.File]::ReadAllText((Join-Path $App 'FromGameLoopList.cs')), '(?m)^\s+@"[^"]*",\r?\n', '')
    [IO.File]::WriteAllText((Join-Path $copyApp 'FromGameLoopList.cs'), $noLoops)
    Copy-Item -LiteralPath ([IO.Path]::Combine($Repo, 'scripts', 'mods', 'Check-FromGame.ps1')) -Destination $copyMods
    Yes ('3. the scratch copy has the launcher''s FromGame code ({0}) and the made-up recipes' -f (($code | ForEach-Object Name) -join ', ')) (
        $code.Count -ge 4 -and @($code | Where-Object Name -eq 'FromGame.cs').Count -eq 1)

    $out = Join-Path $work 'made'
    $tool = [IO.Path]::Combine($copyMods, 'Check-FromGame.ps1')
    $ran = Run $pwsh @('-NoProfile', '-File', $tool, '-Data', $game, '-Out', $out)
    $ok = @($ran.Out | Where-Object { $_ -match '^\s+ok\s+(\S.*?)\s{2}' } | ForEach-Object { [regex]::Match($_, '^\s+ok\s+(\S.*?)\s{2}').Groups[1].Value })
    $want = @('Data\Interface\startmenu.swf', 'Data\meshes\thornswood\noticeboard01.nif', 'Data\meshes\thornswood\dropbox01.nif',
        'Data\Interface\skyui\config.txt', 'Data\Interface\skyui\itemcard.swf', 'Data\Interface\hudmenu.swf',
        'Data\Interface\AHZHudInfo.swf', 'Data\Interface\exported\AHZHudInfo.swf', 'Data\Interface\quest_journal.swf')
    Yes ('   Check-FromGame.ps1 makes all nine byte for byte from the made-up game and exits 0 ({0} ok)' -f $ok.Count) (
        $ran.Rc -eq 0 -and $ok.Count -eq 9 -and -not @($want | Where-Object { $ok -notcontains $_ }).Count -and
        -not @($ran.Out | Where-Object { $_ -match 'NOT MADE' }).Count)
    if ($ran.Rc -ne 0) { Show $ran }
    $wrote = @($want | Where-Object { Test-Path -LiteralPath (Join-Path $out ($_ -replace '\\', [IO.Path]::DirectorySeparatorChar)) })
    Yes ('   and writes each into -Out ({0} of 9)' -f $wrote.Count) ($wrote.Count -eq 9)

    # ---- 4. the edits are in what it made ---------------------------------------------
    $look = Run $python @('-I', $modFx, '--look', $out)
    Yes '4. each of the six mod menus it made carries its edit' ($look.Rc -eq 0 -and @($look.Out | Where-Object { $_ -match '^\s+ok\s' }).Count -ge 18)
    if ($look.Rc -ne 0) { Show $look }

    # ---- 5. a game on another build -------------------------------------------------
    $other = Run $pwsh @('-NoProfile', '-File', $tool, '-Data', $changed)
    $notMade = @($other.Out | Where-Object { $_ -match '^\s+NOT MADE\s' })
    $stillOk = @($other.Out | Where-Object { $_ -match '^\s+ok\s+Data\\Interface\\(skyui|hudmenu|AHZHudInfo|exported|quest_journal)' })
    Yes ('5. against the same game on another build it exits 1, naming the menu and the board ({0} not made)' -f $notMade.Count) (
        $other.Rc -eq 1 -and $notMade.Count -eq 3 -and
        @($notMade | Where-Object { $_ -match 'startmenu\.swf: the game''s interface\\startmenu\.swf .* is not the one' }).Count -eq 1 -and
        @($notMade | Where-Object { $_ -match 'noticeboard01\.nif' }).Count -eq 1)
    Yes ('   and still makes the six mod menus, which need none of it ({0})' -f $stillOk.Count) ($stillOk.Count -eq 6)
    if ($other.Rc -ne 1) { Show $other }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Done
