# Make a change

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

One issue, one branch, one pull request. Your commits sit on that branch. `main` on GitHub gains them when the pull request is merged. On your branch is the steps. The rules are the next group. A review and the build check hold you to them.

## On your branch

### Start from a current main

```powershell
git switch main
git pull
git switch -c yourname/short-name
```

`yourname` is your name in lowercase. `short-name` is the job, with hyphens. Example: `alex/fix-door-list`. `git switch -c` creates the branch and puts the folder on it. `git checkout -b yourname/short-name` creates it the same way. Later sections use `git checkout` for that move.

### Save the work in a commit

Save the file in the editor first (`Ctrl+S`). A save writes the file into whichever branch is current.

```powershell
git status
git diff
git add path\to\file
git commit -m "Fix the door list so a staff role still gets in."
```

`nothing to commit, working tree clean` means the folder matches this branch. A list of files means those edits become part of the branch when you commit them. That commit is on this PC until you push.

```powershell
git push -u origin HEAD
```

The first push sets the upstream. It puts this branch on GitHub under the same name. `main` on GitHub stays as it is.

### After a change to the content plugin

The content plugin `Thornswood-Content.esp`, `Thornswood-Last.esp` and the tables the server reads out of the load order are built on the box from their sources and are not committed (#5191). A change to the plugin is a change to its sources: the numbers in `scripts\mods\Add-ContentRecords.py`, `game\data\station-sites.json`, `records\recipe-owners.json` and the other files `scripts\mods\ContentPaths.ps1` names. Commit those. The plugin's entry in `records\asset-provenance.json` speaks for the whole plugin and is not edited for each change: what a record is, whose model it wears and why it is there is said beside the record, in its own file. The register holds no hash for the plugin: the box builds it at each merge, and its build's `content-build.json` holds its sha256. The merge's build makes the plugin and every table (`scripts\mods\Rebuild-ContentTables.ps1` runs every builder in `scripts\mods\content-tables.json`, in order, on the box), the merge release runs the content checks over it, and every deploy and checkout lays that build (`docs\DEPLOY-AGENT.md`, "The content build").

New records go in a file of their own in `scripts\mods\content_records`, whose README shows one. Never pick a form id and never write a line for the plugin's description: a record's id is `own_id('<its editor id>')` (`scripts\mods\content_ids.py`; a new row of `SITES` in `scripts\dev\Build-StationSites.py` leaves `ref` out and gets one the same way), and the description is made from the types of record the plugin holds. That is what lets two pull requests that add content merge without a conflict. `node tests\test-content-form-ids.js` says when an id is taken twice.

When a record gives an item its first maker, delete the item's file in `scripts\dev\makers-waiting`; an item that nobody makes yet gets one there, naming the issue that will (its README shows one).

Your pull request's gate leaves out the content checks that read a file you changed, since they would hold your change to the old tables. To see what one builder makes of it before the merge, commit first, then run that builder on the VPS box against the dev server's plugins, its load order and Skyrim's archives there, from any machine with box access (a cloud thread runs `pwsh scripts/vps/Setup-CloudSsh.ps1` first). What it writes comes back into your checkout to read; it is ignored by git and is not committed:

```powershell
pwsh scripts/release/Get-ContentBuild.ps1 -Take -Server dev
pwsh scripts/mods/Run-OnBox.ps1 -WithContent scripts/mods/Build-LastPlugin.py --data '{data}'
pwsh scripts/mods/Run-OnBox.ps1 -WithContent scripts/dev/Build-NpcPopulation.py --settings '{settings}' --strings-dir '{data}'
```

`{data}` is the run's copy of the plugins with this commit's own in their place and `{settings}` the server's load order as a server-settings.json. Use one builder per clean checkout. `-WithContent` sends the generated files that `-Take` laid alongside the committed sources. It checks the server, build inputs and file hashes before sending anything. If this commit has no matching build yet, wait for the content build. A builder that changes a table makes that copy differ from the recorded build. Save the output you want to compare and lay the matching build again before the next run.

### Switch between branches

The folder shows one branch at a time. The files in Visual Studio Code are the branch named in the status bar. Every other local branch stays on this PC with its own commits.

```powershell
git branch
git status
```

A star marks the branch in the folder. `git branch -vv` also shows the GitHub branch each one tracks.

#### Commit, then switch

```powershell
git add path\to\file
git commit -m "Save the door list work on this branch."
git switch yourname/other-job
```

The door-list commit stays on the branch you left. Come back with `git switch yourname/short-name`. `git switch -` returns to the branch you were on before this one.

Start a second job from a current `main`. The first branch keeps the commits you already made:

```powershell
git switch main
git pull
git switch -c yourname/second-job
```

#### Set the edits aside

```powershell
git stash
git switch yourname/other-job
```

The folder is clean and shows the other branch. Return to the branch you stashed from and put the edits back:

```powershell
git switch yourname/short-name
git stash pop
```

`git stash list` shows what is still set aside. Pop on the branch you stashed from.

When the switch stops, those uncommitted edits touch a file that differs on the branch you asked for. You are still on the current branch, and the edits are still in the folder. Commit them, or stash them, then switch.

### Open the pull request

`gh pr create` uses the branch you have checked out. A one-line body uses ordinary double quotes. PowerShell treats `@" ` as the start of a here-string, and a here-string needs a line break immediately after `@"`. Characters on that same line raise `No characters are allowed after a here-string header`.

#### A one-line body

```powershell
gh pr create --title "Tools to 50" --body "Reduced tools from 100 to 50 on uses"
```

#### A body of several lines

```powershell
$body = @"
What changed.

How you tested it.

Refs #123

Test task for #123: Short title of the check
Server: Main
1. Plain steps.
What should happen: what the tester sees.
"@
gh pr create --title "Short title" --body $body
```

The title says what changed. The body says how you tested it. A fix that finishes an issue says `Refs #123`, with its test task under it as `Test task for #123: <title>`, because its issue is closed with that test task when a main release puts the fix on the main server, not when the pull request merges: `close-shipped.yml` closes it then (`scripts\release\Close-ShippedIssues.ps1`, #3279) ([Everything we need to do goes on the board](the-board.md)). Only work nobody would notice in the game, the launcher, the site, Discord or the staff tools (a test, a workflow, a doc, a script only the team runs) puts `Closes #123` in the body instead, so the merge closes the issue. The pull request targets `main`.

Run the test that covers your change before you open the pull request. Before running a gamemode test by hand, run `node tests\harness-gamemode.js .` from the repository folder to build the current parts. `Nightly-Harnesses.ps1` does that for you.

```powershell
node tests\test-site-local.js
.\scripts\dev\Check-Words.ps1
```

Use the file whose name matches the area you touched. A product's own checks are beside it, in `game\tests\`, `launcher\tests\`, `site\tests\`, `voice\tests\` and `bot\tests\`; the ones that read more than one product are in `tests\`. A program a test starts with `Start-Process` is hidden (`-WindowStyle Hidden` on Windows), because without it a terminal window opens in front of whoever is at that machine (#10248). Pages, docs, and the launcher's window that a person will read go through `Check-Words.ps1`.

#### When the pull request will not open

**The push is not a fast-forward.** Your local branch is behind the same branch on GitHub. Bring the remote commits in, then create the pull request:

```powershell
git pull
gh pr create --title "Tools to 50" --body "Reduced tools from 100 to 50 on uses"
```

If `git pull` says there is no tracking information, name the remote and the branch. Use the name `git status` prints for yours.

```powershell
git pull origin yourname/short-name
git branch --set-upstream-to=origin/yourname/short-name
git pull
```

**You rewrote the branch on purpose** (`git commit --amend` or `git rebase`) and you mean to replace the remote copy of that same branch:

```powershell
git push --force
```

Force push replaces the remote branch. Use it on your own branch after you rewrote that branch. Never force push main: GitHub refuses it from everybody, the admin account included, since main's ruleset lets nobody past it. If `main` moved while you were working:

```powershell
git fetch origin
git rebase origin/main
git push
```

**The pull stopped on a conflict.** Git will not commit while a file is unmerged. Open the file it names. Find the markers `<<<<<<<`, `=======`, and `>>>>>>>`. Keep the code you want and delete the marker lines. Save the file.

```powershell
git add <the file>
git commit -m "Resolve merge conflict"
```

For a conflict in the gamemode, resolve the parts in `game\gamemode` and check their order in `order.json`. Build again and stage the parts. Git ignores the local `game\gamemode.js` output.

```powershell
node scripts\dev\Build-Gamemode.js
git add game\gamemode
git commit -m "Resolve merge conflict in the gamemode"
```

If the stop was a rebase rather than a merge, the last step is `git rebase --continue` after the `git add`.

### Merge your own pull request

Wait until the check named `Build check result` is green on the commit you are merging. It passes only when `Tree checks`, `Bot harnesses` and `Launcher builds` passed, and every `Gate harnesses (n of N)` and `Gate harnesses on Linux (n of N)` check passed or was skipped because the pick said the change gave it nothing to check. `Launcher builds` is never skipped for that: a change it cannot see runs it on Linux, where it passes and says why (#5292) (on a pull request the gate's names end in ", what the change reaches" when they ran only that). Main also requires `Test tasks in the pull request`, which holds the test tasks in the body to the bot's rules; when it is red, fix the body, and the edit runs it again. It also requires `Release note`, which holds the body's `Release note:` line to its rules, on the pull request and again in the merge queue, because that line becomes the Release's notes and the news post in Discord; when it is red, fix that line the same way. The same check is red when the title or a commit of yours holds one of GitHub's skip instructions (`[skip ci]` and the like, #10242): the merge would carry it to main, and GitHub would start no release for it. Reword that commit on your own branch, or the title. If a published note turns out wrong, Patrick edits the Release's notes on GitHub, and the bot brings any news post from the last seven days to the edited notes within about ten minutes (#7040). Pending means it is still running. A red check means the branch is not ready. Fix it on the same branch and push again.

Wait for the checks without asking GitHub over and over: every ask comes out of the hourly allowance of the account gh is signed in as, and a cloud thread's account is Patrick's (#7682). `gh event listen` (gh 2.105.0 or later) sends one event when a check suite of the pull request ends. It reports nothing from before it says `Listening for events.`, so the checks are read right after that line, and the wait stops there when nothing is pending; otherwise it reads them again after the event, and listens again while some are pending.

```powershell
$pr = gh pr view --json url --jq .url
do {
    $listen = Start-Job {
        gh event listen --resource $using:pr --event com.github.pull_request.check_suite.status.changed.v1 --timeout 60m 2>&1
        "gh event listen ended: $LASTEXITCODE"
    }
    $ended = $null
    Receive-Job $listen -Wait | ForEach-Object {
        $line = "$_"
        $line
        if ($line -like 'Listening for events*') { gh pr checks; if ($LASTEXITCODE -ne 8) { Stop-Job $listen } }
        if ($line -like 'gh event listen ended: *') { $ended = [int]$line.Split(' ')[-1] }
    }
    Remove-Job $listen
    gh pr checks
} while ($LASTEXITCODE -eq 8 -and $ended -in 0, 8)
git switch main
git pull
```

`gh pr checks` ends 8 while a check is pending, and `gh event listen` ends 8 when its hour runs out with no event. When `gh event listen` says `Event subscriptions are not enabled for this account` (403), the account has no Event Streams (#7682): the block stops after one read, and you read `gh pr checks` once when you come back to the pull request, never on a loop.

Auto-merge is on for the repository (#5182, Patrick's A on 31 Oct), and since 2 Nov every pull request goes on it by itself after its first build (`.github/workflows/auto-merge.yml`; Patrick: "every PR goes on auto-merge when it opens"). Open it as a draft while you are not confident in the change, and mark it ready when you are: the moment `Build check result` is green, GitHub puts it in the merge queue (#5296), and main's ruleset refuses a merge past red for everybody. The queue runs the build and the test task check again on its merge of your pull request onto the newest main, with the whole gate, and squash-merges it when they pass; main's own build then finds that run and builds nothing again. A pull request that fails there leaves the queue: fix it on the same branch and push, and the workflow puts it back on auto-merge after that push's build. One the queue let go because it was cleared, rolled back or timed out goes back on by itself after the next push to main. GitHub deletes the branch after the merge. A merge gets no line in #staff-updates, and neither does the release that carries it. A pull request you do not understand stays a draft.

The merge releases itself to dev, and main takes that build once Patrick approves it: [After a pull request is merged](after-a-merge.md) says what puts each part out, and the few steps still done by hand.
