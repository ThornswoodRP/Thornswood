<#
  test-pr-release-note.ps1

      pwsh -NoProfile -File .\tests\test-pr-release-note.ps1

  Each pull request carries its own release note, checked while it is open,
  and a release's note is joined from them (#5179). This drives the pieces:
  PrNote.Read, PrNote.Problems and PrNote.Join in
  tools\ReleaseNotes\NoteRules.cs, loaded with Add-Type as the release scripts
  load it (#5354); the check's own command (thornswood-notes in
  tools\ReleaseNotes) and the rules' tests (tools\ReleaseNotes.Tests, every
  case in tests\fixtures\note-rules-cases.json), when the .NET SDK is here;
  and scripts\release\Collect-ReleaseNotes.ps1 through -PullsFile. It holds
  the template, the workflow and the guide to the same line.

  Read only apart from its own temp folder, which it removes.
#>
[CmdletBinding()]
param()
$env:THORNSWOOD_HARNESS = '1'

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
$Repo = Split-Path -Parent $Here

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

Add-Type -Path (Join-Path $Repo 'tools/ReleaseNotes/NoteRules.cs')   # the release note rules (#5354)
function Read-Note([string]$body) { [Thornswood.ReleaseNotes.PrNote]::Read($body) }
. (Join-Path $PSScriptRoot 'ReleaseNotes-Copy.ps1')   # thornswood-notes, built from a copy (#5740)
$pwsh = (Get-Process -Id $PID).Path
$temp = Join-Path ([IO.Path]::GetTempPath()) ("pr-note-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null

$good = @"
## What changed

The forge reads its prices from the table.

Release note: The forge shows the price before you pay
- The forge window lists each metal a piece takes and how much.

Refs #4242
"@
$none = "## What changed`n`nA harness.`n`nRelease note: none`n"
$template = [IO.File]::ReadAllText((Join-Path $Repo '.github/pull_request_template.md'))

try {
    # ---- reading the line -------------------------------------------------------
    $n = Read-Note $good
    Yes 'a note is found' ($n.Found -and -not $n.None)
    Yes 'its headline is the text after Release note:' ($n.Headline -eq 'The forge shows the price before you pay')
    Yes 'the "- " lines directly under it are its details' ($n.Details.Count -eq 1 -and $n.Details[0] -like '- The forge window*')
    Yes 'Refs below a blank line is not a detail' (-not ($n.Text -match 'Refs'))
    Yes 'none is read as none' ((Read-Note $none).None)
    Yes 'None. with a capital and a full stop is none' ((Read-Note "Release note: None.").None)
    Yes 'a bold label is read' ((Read-Note "**Release note:** none").None)
    Yes 'a line inside an HTML comment is not read' (-not (Read-Note "<!-- Release note: none -->").Found)

    # ---- what is refused --------------------------------------------------------
    function Problems([string]$body, [string]$author = '') { return @([Thornswood.ReleaseNotes.PrNote]::Problems($body, $author)) }
    Yes 'a good note passes' ((Problems $good).Count -eq 0)
    Yes 'none passes' ((Problems $none).Count -eq 0)
    Yes 'a body with CRLF line ends, as GitHub''s editor sends it, passes the same' ((Problems ($good -replace "`r?`n", "`r`n")).Count -eq 0)
    Yes 'no line is refused' ((Problems "## What changed`n`nStuff.").Count -gt 0)
    Yes 'the template as it comes is refused (the line is empty)' ((Problems $template).Count -gt 0)
    Yes 'a headline with no detail line is refused' ((Problems "Release note: The forge shows the price").Count -gt 0)
    Yes 'a two word headline is refused' ((Problems "Release note: Forge prices`n- The forge window lists each metal.").Count -gt 0)
    Yes 'player is refused' ((Problems "Release note: Every player sees forge prices`n- The forge window lists each metal.").Count -gt 0)
    Yes 'an issue number is refused' ((Problems "Release note: The forge shows its prices`n- Fixed as asked in #4242 by the team.").Count -gt 0)
    Yes 'a code name is refused' ((Problems "Release note: The forge shows its prices`n- ForgePriceTable is read at start now.").Count -gt 0)
    Yes 'an em dash is refused' ((Problems ("Release note: The forge shows its prices`n- Every metal " + [char]0x2014 + " and its amount.")).Count -gt 0)
    Yes 'a version in the headline is refused' ((Problems "Release note: Launcher 1.2.16 is out now`n- The launcher starts faster than it did.").Count -gt 0)
    Yes 'two Release note lines are refused' ((Problems "Release note: none`n`nRelease note: none").Count -gt 0)
    Yes 'Dependabot passes with no line' ((Problems "Bumps discord.py from 2.4 to 2.5." 'dependabot[bot]').Count -eq 0)
    Yes 'anyone else with no line is refused' ((Problems "Bumps discord.py from 2.4 to 2.5." 'someone').Count -gt 0)

    # ---- the note's pictures (docs/NEWS-PICTURES.md) ------------------------------
    # The new menus went out on 23 Dec 2026 with no picture: nothing asked for one.
    $shown = '- [The Office page](https://thornswood.net/news-office.webp)'
    $withPicture = $good.Replace("and how much.", "and how much.`n$shown")
    $have = [Func[string, long]] { param($n) if ($n -eq 'news-office.webp') { 90000 } elseif ($n -eq 'news-big.webp') { 5MB } else { -1 } }
    function Pictures([string]$body, [string[]]$files, [int]$number = 99999) { return @([Thornswood.ReleaseNotes.NotePictures]::Problems($body, $files, $number, $have)) }
    $ui = @('game/ui/thornswood-menu-group.js', 'game/gamemode/office.ts')
    Yes 'a picture line passes the note''s own rules' ((Problems $withPicture).Count -eq 0)
    Yes '  and is no detail line by itself' ((Problems $good.Replace('- The forge window lists each metal a piece takes and how much.', $shown)).Count -gt 0)
    foreach ($bad in @('- ![Office](https://example.com/news-office.webp)', '- ![](https://thornswood.net/news-office.webp)', '- ![Office](https://thornswood.net/office.webp)', "- ![$('x' * 161)](https://thornswood.net/news-office.webp)", '- Look: ![Office](https://thornswood.net/news-office.webp)', '- Look: [Office](https://thornswood.net/news-office.webp)', '- [Office](https://thornswood.net/news-Office.webp)')) {
        Yes ('  one nothing would draw is refused: ' + $bad.Substring(0, [Math]::Min(60, $bad.Length))) (@(Problems $withPicture.Replace($shown, $bad) | Where-Object { $_ -match 'picture line nothing would draw' }).Count -eq 1)
    }
    # Every line the site, the bot and the launcher draw, and no other.
    $apart = @(Get-Content -Raw -LiteralPath (Join-Path $Repo 'tests/fixtures/news-picture-cases.json') | ConvertFrom-Json | Where-Object { [Thornswood.ReleaseNotes.NotePictures]::IsPicture('- ' + $_.line) -ne ($null -ne $_.image) } | ForEach-Object { $_.line })
    Yes ('the check reads a picture line as the site, the bot and the launcher do' + $(if ($apart.Count) { ' (not: ' + ($apart -join ' ; ') + ')' })) (-not $apart.Count)
    Yes 'a change to a page with no picture is refused, and says which file and what to do' (@(Pictures $good $ui | Where-Object { $_ -match 'thornswood-menu-group\.js' -and $_ -match 'No picture' }).Count -eq 1)
    foreach ($seen in 'launcher/app/ShellNews.cs', 'launcher/app/MainWindow.axaml', 'launcher/app/InstallWindow.cs', 'site/public/home.css') { Yes "  so is $seen" ((Pictures $good @($seen)).Count -eq 1) }
    foreach ($unseen in 'game/gamemode/office.ts', 'game/ui/README.md', 'launcher/app/Http.cs', 'site/lib/news.js', 'site/public/news-office.webp') { Yes "  and $unseen is not" ((Pictures $good @($unseen)).Count -eq 0) }
    Yes '  with its picture it passes' ((Pictures $withPicture $ui).Count -eq 0)
    Yes '  or with why nothing looks different' ((Pictures ($good + "`nNo picture: every page looks as it did.") $ui).Count -eq 0)
    Yes '  but not with no reason, nor one in a comment' ((Pictures ($good + "`nNo picture:") $ui).Count -eq 1 -and (Pictures ($good + "`n<!-- No picture: every page looks as it did. -->") $ui).Count -eq 1)
    Yes '  nor with both' ((Pictures ($withPicture + "`nNo picture: every page looks as it did.") $ui).Count -eq 1)
    Yes '  a change whose note is none is not asked' ((Pictures $none $ui).Count -eq 0)
    Yes '  nor is a pull request from before the rule' ((Pictures $good $ui ([Thornswood.ReleaseNotes.NotePictures]::FirstPullRequest - 1)).Count -eq 0)
    Yes 'a picture the site will not have is refused, on any change' (@(Pictures $withPicture.Replace('news-office', 'news-ofice') @('docs/x.md') 5 | Where-Object { $_ -match 'news-ofice\.webp is not in site/public' }).Count -eq 1)
    Yes '  and one too big for the launcher' (@(Pictures $withPicture.Replace('news-office', 'news-big') @() | Where-Object { $_ -match 'bytes' }).Count -eq 1)

    # The copy the dotnet parts build from holds what a build in the checkout
    # reads (#5740): every source at any depth, and any global.json,
    # nuget.config or Directory.Build file above the projects. Checked on
    # every machine, with or without the SDK.
    $probe = Join-Path $temp 'inputs'
    Copy-NotesProjects $Repo $probe
    $want = Get-NotesInputs $Repo; $got = Get-NotesInputs $probe
    Yes ('the copy holds every file a build of the two projects reads, and nothing of obj or bin (' + @($want -split "`n").Count + ' files)') ($want -and $want -ceq $got)
    if ($want -cne $got) { Write-Host ('      the checkout: ' + ($want -replace "`n", ', ')); Write-Host ('      the copy: ' + ($got -replace "`n", ', ')) }

    # ---- the check's command -----------------------------------------------------
    $dotnet = Get-Command dotnet -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $dotnet) { Write-Host 'SKIP  the check''s command: the .NET SDK is not on this machine (the Release note rules workflow runs its tests)' }
    else {
        $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'; $env:DOTNET_NOLOGO = '1'
        $built = Join-Path $temp 'notes'
        # From a copy in its own temp folder (#5740): built in the checkout, it
        # wrote tools\ReleaseNotes\obj while another harness beside it in the
        # gate read the same folder.
        $before = Get-NotesTreeState $Repo
        Copy-NotesProjects $Repo (Join-Path $temp 'src')
        $null = & $dotnet.Source build (Join-Path $temp 'src/tools/ReleaseNotes') -c Release -o $built --verbosity quiet --disable-build-servers 2>&1
        Yes 'thornswood-notes builds' ($LASTEXITCODE -eq 0)
        # The rules' own tests, every case in the fixture, from the locked
        # packages, in the same copy.
        $tests = Join-Path $temp 'src/tools/ReleaseNotes.Tests'
        $r = & $dotnet.Source restore $tests --locked-mode --disable-build-servers 2>&1
        if ($LASTEXITCODE -ne 0) { Yes 'dotnet restore on tools/ReleaseNotes.Tests from the locked packages' $false; $r | Select-Object -Last 10 | ForEach-Object { Write-Host "      $_" } }
        else {
            $t = & $dotnet.Source test $tests --no-restore --disable-build-servers 2>&1
            Yes 'dotnet test on tools/ReleaseNotes.Tests' ($LASTEXITCODE -eq 0)
            if ($LASTEXITCODE -ne 0) { $t | Select-Object -Last 20 | ForEach-Object { Write-Host "      $_" } }
        }
        $after = Get-NotesTreeState $Repo
        Yes ('  from a copy: the checkout''s tools/ReleaseNotes is as this found it, so a harness beside it reads it whole (' + (Compare-NotesTreeState $before $after) + ')') ($before -ceq $after)
        function Run-Check([string]$body, [string]$author = '') {
            $f = Join-Path $temp 'body.md'
            [IO.File]::WriteAllText($f, $body)
            $with = @('pr', '--body-file', $f)
            if ($author) { $with += @('--author', $author) }
            $out = & $dotnet.Source (Join-Path $built 'thornswood-notes.dll') @with 2>&1
            return [pscustomobject]@{ Code = $LASTEXITCODE; Out = (@($out) -join "`n") }
        }
        $r = Run-Check $good
        Yes 'the check passes a good note and shows it' ($r.Code -eq 0 -and $r.Out -match 'The forge shows the price before you pay')
        $r = Run-Check $none
        Yes 'the check passes none' ($r.Code -eq 0 -and $r.Out -match 'PASS  release note: none')
        $r = Run-Check $template
        Yes 'the check stops the unfilled template and says why' ($r.Code -eq 1 -and $r.Out -match 'STOP  release note')
        $r = Run-Check "Bumps discord.py from 2.4 to 2.5." 'dependabot[bot]'
        Yes 'the check passes Dependabot with no line' ($r.Code -eq 0 -and $r.Out -match 'by rule for a Dependabot')
        # As the workflow runs it: the changed paths and the checkout.
        $tree = Join-Path $temp 'tree'; $null = New-Item -ItemType Directory -Path (Join-Path $tree 'site/public')
        [IO.File]::WriteAllText((Join-Path $tree 'site/public/news-office.webp'), 'x')
        [IO.File]::WriteAllText((Join-Path $temp 'files.txt'), "game/ui/thornswood-menu-group.js`n")
        function Run-Pictures([string]$body, [string]$number) {
            $f = Join-Path $temp 'body.md'; [IO.File]::WriteAllText($f, $body)
            $out = & $dotnet.Source (Join-Path $built 'thornswood-notes.dll') pr --body-file $f --files-from (Join-Path $temp 'files.txt') --root $tree --number $number 2>&1
            return [pscustomobject]@{ Code = $LASTEXITCODE; Out = (@($out) -join "`n") }
        }
        $r = Run-Pictures $good '99999'
        Yes 'the check stops a changed page with no picture' ($r.Code -eq 1 -and $r.Out -match 'its note has no picture')
        $r = Run-Pictures $withPicture '99999'
        Yes '  and one that names no news area (#10489)' ($r.Code -eq 1 -and $r.Out -match 'there is no "News area:" line')
        $withPicture += "`n`nNews area: Menus"
        $r = Run-Pictures $withPicture '99999'
        Yes '  and passes it with one the tree has' ($r.Code -eq 0)
        $r = Run-Pictures $withPicture.Replace('news-office', 'news-gone') '99999'
        Yes '  and stops one the tree lacks' ($r.Code -eq 1 -and $r.Out -match 'news-gone\.webp is not in site/public')
        $r = Run-Pictures $good '5'
        Yes '  and asks none of an earlier pull request' ($r.Code -eq 0)
    }

    # ---- joining ----------------------------------------------------------------
    $b1 = "Release note: The forge shows the price before you pay`n- The forge window lists each metal a piece takes and how much."
    $b2 = "Release note: Hunters can skin rabbits again`n- Skinning a rabbit gives its pelt and meat."
    $b3 = "Release note: none"
    function Join-Notes([string[]]$bodies) { [Thornswood.ReleaseNotes.PrNote]::Join($bodies) }
    $j = Join-Notes @($b1, $b3, $b2)
    $jl = @($j -split "`n")
    Yes 'two notes get a title of their own, no note''s headline' ($jl[0] -eq 'Changes to the game')
    Yes '  and a heading, and each note''s own line, with no headline as a line (#10489)' (($jl[1..3] -join '|') -eq '### Other|- The forge window lists each metal a piece takes and how much.|- Skinning a rabbit gives its pelt and meat.')
    Yes 'none is left out' ($jl.Count -eq 4)
    Yes 'one note keeps its headline as the title' ((Join-Notes @($b3, $b2)) -eq "Hunters can skin rabbits again`n### Other`n- Skinning a rabbit gives its pelt and meat.")
    Yes 'the joined note passes the Ship rules' (@([Thornswood.ReleaseNotes.NoteRules]::AllProblems($j)).Count -eq 0)
    $j2 = Join-Notes @($b1, $b1.Replace('The forge shows the price before you pay', 'Prices show at every forge now'))
    Yes 'a line already there is not written twice' (@($j2 -split "`n" | Where-Object { $_ -like '- The forge window*' }).Count -eq 1)
    Yes 'only none joins to nothing' ((Join-Notes @($b3)) -eq '')

    # ---- the collector ----------------------------------------------------------
    function Run-Collect($pulls) {
        $f = Join-Path $temp 'pulls.json'
        [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject @($pulls) -Depth 4))
        $o = Join-Path $temp 'note.txt'
        if (Test-Path $o) { Remove-Item $o }
        $out = & $pwsh -NoProfile -File (Join-Path $Repo 'scripts/release/Collect-ReleaseNotes.ps1') -PullsFile $f -OutFile $o 2>&1
        return [pscustomobject]@{ Code = $LASTEXITCODE; Out = (@($out) -join "`n"); Note = $(if (Test-Path $o) { [IO.File]::ReadAllText($o) } else { '' }) }
    }
    $r = Run-Collect @(@{ number = 1; title = 'a'; body = $b1; author = 'x' }, @{ number = 2; title = 'b'; body = $b2; author = 'x' }, @{ number = 3; title = 'c'; body = 'no line'; author = 'dependabot[bot]' })
    Yes 'Collect writes the joined note and ends 0' ($r.Code -eq 0 -and $r.Note -match '^Changes to the game' -and $r.Note -match '- The forge window' -and $r.Note -match '- Skinning a rabbit')
    $r = Run-Collect @(@{ number = 1; title = 'a'; body = $b1; author = 'x' }, @{ number = 7; title = 'Old change'; body = 'no line here'; author = 'x' })
    Yes 'Collect ends 2 and names a merged pull request with no line' ($r.Code -eq 2 -and $r.Out -match '#7 Old change' -and -not $r.Note)
    $r = Run-Collect @(@{ number = 1; title = 'a'; body = $b3; author = 'x' })
    Yes 'Collect ends 3 when every change says none' ($r.Code -eq 3 -and $r.Out -match 'NONE')

    # Main Server changes (Patrick, 12 Nov 2026): a pull request that changed
    # only the Discord bot or the site goes live on the merge, so its note is
    # posted in #news by the bot and kept out of the build's.
    $r = Run-Collect @(@{ number = 1; title = 'a'; body = $b1; author = 'x'; files = @('launcher/app/Forge.cs') },
                       @{ number = 5; title = 'Discord'; body = $b2; author = 'x'; files = @('bot/bot_rules_gate.py', 'site/data/site/privacy.md', 'docs/systems/discord.md', 'tests/test-x.js') })
    Yes 'a pull request that changed only the bot and the site is left out of the build note, and said to be a Main Server change' ($r.Code -eq 0 -and $r.Note -match "^The forge shows the price[^\n]*\n### Launcher" -and $r.Note -notmatch 'Hunters' -and $r.Out -match 'main server.*#5 Discord')
    $r = Run-Collect @(@{ number = 5; title = 'Discord'; body = $b2; author = 'x'; files = @('bot/bot.py') })
    Yes 'Collect ends 3 when every change is a Main Server change, so the build gets the quiet note' ($r.Code -eq 3)
    $r = Run-Collect @(@{ number = 6; title = 'Both'; body = $b2; author = 'x'; files = @('bot/bot.py', 'game/gamemode/forge.ts') })
    Yes 'one that changed the bot and the game is in the build note' ($r.Code -eq 0 -and $r.Note -match 'Hunters')
    $r = Run-Collect @(@{ number = 7; title = 'Docs'; body = $b2; author = 'x'; files = @('docs/guide/x.md', 'tests/test-y.ps1') })
    Yes 'one that changed only docs and tests is in the build note, since it changed nothing live' ($r.Code -eq 0 -and $r.Note -match 'Hunters')
    $ms = Get-Content -LiteralPath (Join-Path $Repo 'scripts/release/main-server-paths.json') -Raw | ConvertFrom-Json
    Yes 'the live paths are the bot and the site' ((@($ms.live) -join ',') -eq 'bot/,site/')

    # ---- the builds leave nothing running (#5753) ----------------------------------
    # A dotnet build, test, run, publish or pack with the build servers on
    # leaves VBCSCompiler (and MSBuild's node) running after it, which the
    # gate's runner then kills and names as left behind. So every one of them
    # in this harness takes --disable-build-servers, as
    # tests\Launcher-Csc.ps1 does. Read from the harnesses' own code, so it
    # holds where there is no SDK too.
    function Get-ServerBuilds([string]$path) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$null)
        foreach ($c in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] }, $true)) {
            $e = $c.CommandElements
            if ($e.Count -lt 2 -or $e[0].Extent.Text -notmatch '^\$dotnet(\.Source)?$') { continue }
            if ($e[1].Extent.Text -notmatch '^(build|test|run|publish|pack)$') { continue }
            [pscustomobject]@{ Line = $c.Extent.StartLineNumber; Off = -not @($e | Where-Object { $_.Extent.Text -eq '--disable-build-servers' }).Count }
        }
    }
    foreach ($h in @('test-pr-release-note.ps1')) {
        $calls = @(Get-ServerBuilds (Join-Path $PSScriptRoot $h))
        $on = @($calls | Where-Object { $_.Off })
        Yes ("$h builds with the build servers off, so it leaves nothing running (" + $calls.Count + ' build(s)' + $(if ($on.Count) { ', servers on at line ' + (@($on | ForEach-Object { $_.Line }) -join ', ') } else { '' }) + ')') ($calls.Count -ge 2 -and -not $on.Count)
    }

    # ---- the template, the workflow and the guide say the same line -------------
    # A Windows checkout holds the template with CRLF, and .NET's $ stops only
    # before a LF, so the line may end in a CR here.
    Yes 'the template has an empty Release note line to fill in' ($template -match '(?m)^Release note: ?\r?$')
    $wf = [IO.File]::ReadAllText((Join-Path $Repo '.github/workflows/pr-body.yml'))
    Yes 'the template says a picture goes in the note, and what to write without one' ($template -match 'https://thornswood\.net/news-' -and $template -match 'No picture:' -and $template -match 'News-Picture\.py')
    Yes 'the template asks for the news area, and says when it is staff alone, Dev alone or no note yet' ($template -match '(?m)^News area: ?\r?$' -and $template -match '"Staff only"' -and $template -match '"Dev only"' -and $template -match 'cannot use it yet' -and $template -match 'Not a repeat:')
    $flat = $template -replace '\s+', ' '
    Yes '  and names every area there is' (-not @([Thornswood.ReleaseNotes.NewsArea]::All | Where-Object { $flat -cnotmatch ('\b' + $_ + '\b') }).Count)
    Yes 'the workflow compares the note with what people were told, once it is right, on an open pull request alone' ($wf -match "COMPARE: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.state == 'open' && github\.head_ref != 'engine-pin/next' \}\}" -and $wf -match 'node tools/ReleaseNotes/told\.js \$told' -and $wf -match '@with --told \$told')
    Yes 'the workflow gives the check the changed files and the pictures of the tree' ($wf.Contains('--root'', $env:GITHUB_WORKSPACE, ''--number'', $num') -and $wf -match '(?m)^\s+/site/public/news-\*\s*$')
    Yes 'the workflow runs on an edited body' ($wf -match 'types: \[[^\]]*\bedited\b')
    Yes 'the workflow passes the body through the environment, not into the script' ($wf -match 'PR_BODY: \$\{\{ github\.event\.pull_request\.body \}\}' -and $wf -notmatch 'run:[^\n]*github\.event\.pull_request\.body')
    Yes 'the workflow runs thornswood-notes from the locked packages with a read-only token' ($wf -match 'notes/thornswood-notes\.dll''' -and $wf -match 'dotnet \$notes @with' -and $wf -match 'dotnet restore tools/ReleaseNotes --locked-mode' -and $wf -match 'contents: read' -and $wf -notmatch '(?m)^\s+[a-z-]+: write\s*$')
    # The queue landed #5364 with this check red on 1 Nov 2026, and every
    # merge release after it stopped at its notes: the check is required on
    # main and runs on the queue's merge too.
    Yes 'the workflow runs in the merge queue' ($wf -match '(?m)^  merge_group:\s*$' -and $wf -match 'QUEUE_REF: \$\{\{ github\.event\.merge_group\.head_ref \}\}')
    $queueRule = [regex]::Match($wf, "-notmatch '([^']+)'").Groups[1].Value
    Yes '  and reads the pull request its queue branch names' ($queueRule -and ('refs/heads/gh-readonly-queue/main/pr-5364-' + ('a' * 40)) -match $queueRule -and $Matches[2] -eq '5364' -and
        -not ('refs/heads/main' -match $queueRule) -and $wf.Contains('"repos/$env:GITHUB_REPOSITORY/pulls/$num"'))
    $settings = [IO.File]::ReadAllText((Join-Path $Repo 'records/github-repo-settings.json')) | ConvertFrom-Json
    $mainSet = @(@($settings.repositories | Where-Object { $_.repository -eq 'ThornswoodRP/Thornswood' })[0].rulesets | Where-Object { $_.name -eq 'main' })
    $requiredChecks = @($mainSet | ForEach-Object { $_.rules } | Where-Object { $_.type -eq 'required_status_checks' } | ForEach-Object { $_.parameters.required_status_checks } | ForEach-Object { $_.context })
    $jobName = [regex]::Match($wf, '(?m)^    name: (.+?)\s*$').Groups[1].Value
    Yes ('main''s ruleset requires this check by its job''s name (' + $jobName + '; required: ' + ($requiredChecks -join ', ') + ')') ($jobName -eq 'Release note' -and $requiredChecks -contains $jobName)
    . (Join-Path $PSScriptRoot 'Guide-Text.ps1')
    $guide = Get-GuideText
    Yes 'the guide says how to write the line and how a release gathers it' ($guide -match 'Release note: none' -and $guide -match 'Collect-ReleaseNotes\.ps1')
} finally {
    Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "$($script:pass) passed, $($script:fail) failed"
if ($script:fail) { exit 1 }
exit 0
