# How work moves: the rules and the long form

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

## Contents

- [How work moves](#how-work-moves)
- [How work moves, the long form](#how-work-moves-the-long-form)

## How work moves

The short form of the rules. The same decisions, with the dates they were made, are in [How work moves, the long form](#how-work-moves-the-long-form).

### Main, hotfixes, and merging

- main is what ships, and it ships only on Patrick's word for that exact
  build (Patrick, 30 Oct). Nobody else decides that a main release, a
  hotfix or a live server or gamemode deploy goes out: not a developer, a
  lane, a Claude or a Bot, and nobody asks him whether main is ready.
  His word is his approval on GitHub's Main environment (#5181): each build
  Dev runs starts its own promotion, which waits for him and then puts that
  same build live ([Release to main](release-to-main.md)). A main Ship by hand
  runs only when he names who runs it, from a machine that can sign.
  Ship.ps1 refuses
  a main release that is not on main, is behind or ahead of origin, has
  anything uncommitted, has a file under `scripts` or another folder a release is built from that git does not know, or
  asks for a new number with `-Version`. A main Ship writes nothing to the
  repository: the launcher's number comes from the build, the time its
  sources last changed on main (`scripts\release\LauncherVersion.ps1`, #5179),
  and Ship builds only what is already on GitHub, so every other machine can
  `git pull` exactly what shipped. Corrected 24 Sep: this bullet
  used to say a main Ship committed and pushed the source after the release,
  which stopped being true on 22 Sep (f917dd8).
- The one live release that is not a build of main is a hotfix, decided by
  Patrick on 24 Sep for a tester who could not get in while a day of dev work
  sat on main: "the only thing that should be going to main now is the fix
  for him". It is the build Main runs plus the fix and nothing else
  (Patrick, 21 Dec, #9810). The fix is merged to main first, through its own
  pull request, and any developer may then start `hotfix.yml` for it, which
  makes no branch. It goes out on Patrick's word, the same as any live
  release: his approval of its promotion
  ([A hotfix](release-to-main.md#a-hotfix)).
- Nobody pushes to main any more, Patrick included. Everything goes through a
  pull request. This replaces the 18 Sep decision that his own work went
  straight to main. GitHub refuses a push to main from everybody, the admin
  account included: main's ruleset requires a pull request and lets nobody
  past it, whatever `enforce_admins` on branch protection says.
- What branch protection on main enforces, since 25 Sep:
  `enforce_admins` is **off**, branch protection itself names no check,
  required approving reviews is **0**, and the code owner review is **off**.
  Patrick, that day: "we don't need the required check/reviewer at all anymore for anyone as long as we give verbal agreement and the VPS check goes through". Since 31 Oct main's ruleset, below, holds
  the checks instead:
  anybody on the team merges their own pull request once `Build check result`
  (the build check, on GitHub's hosted runners) is green and they are confident in the
  change. A merge gets no line in #staff-updates (Patrick, 22 Oct: that
  channel is only for what staff must act on). Nobody waits for Patrick. What GitHub holds everybody to
  on main, the admin account included: a change comes through a pull request
  (with no approval needed), and a force push or deleting main is refused.
  Main's ruleset holds these, so `enforce_admins` being off lets nobody past.
  Branch protection still enforces no build check, but main's ruleset does:
  on 25 Sep 35 pull requests were merged with their VPS build red and 18 with
  no build at all, and main went red with them, so since 31 Oct (#3683,
  `records/github-repo-settings.json`) the ruleset named main requires
  `Build check result` and has an empty bypass list. `Test tasks in the
  pull request` and `Release note` are required beside it, on the pull
  request and again in the merge queue: on 1 Nov the queue landed a pull
  request whose Release note check was red, and every merge release after it
  stopped at its notes. A ruleset holds the
  admin account too, whatever `enforce_admins` says, so GitHub refuses a
  merge past red for everybody. And since 31 Oct auto-merge is on (#5182,
  Patrick's A), and since 2 Nov nobody turns it on by hand:
  `.github/workflows/auto-merge.yml` (`scripts/ops/Auto-Merge.js`) puts
  every open pull request on it after each of its builds, and GitHub puts it
  in the merge queue the moment `Build check result` is green, so nobody
  waits to press merge (Patrick, 2 Nov: "every PR goes on auto-merge when it
  opens, dropped PRs go back in the queue"). A draft, a fork's, Djinn's and
  one that conflicts with main are left off. So is one labelled
  `outside work`, which carries the work of somebody outside the team: it
  merges only when Patrick says so for that person (8 Nov 2026), whoever
  opened the pull request that carries it. One that changes what runs on the
  box (a workflow, the deploy gate, a verb list, a file a verb runs or
  reads, as the verb lists name them, or a script that changes the box over
  ssh itself, as `records/remote-commands.json` maps it, #7443) is left off
  unless it is Patrick's,
  and a Claude session's branch (`claude/...`) is not his for this, though
  GitHub names him as its author: Bramble puts it in the queue once it is
  green and not a draft, with no card and no tap, and says on it that his
  standing rule covers it (Patrick, 22 Dec 2026: "for now on no Hermes taps
  for the work you and your threads do"). The rule covers a branch only when
  every push to it was made with his sign-in and it carries nobody else's
  work. Any other one, a Codex session's (`codex/...`) included, merges on
  his Main card in the Hermes app, which Bramble opens (15 Nov 2026). When
  Bramble cannot post,
  a session writes down Patrick's own words from his account instead: the
  head, and what he said on a `Patrick: "..."` line (10 Dec 2026,
  scripts/dev/Queue-Hold.js). Nobody turns auto-merge
  on for it by hand. One the queue lets go goes back
  on after the next push to main when the queue was cleared, rolled back or
  timed out. One let go for a failed check that main fails too without it
  goes back when main passes that check again (#10376, main-failures.yml).
  Let go for its own failed check or a conflict, it is its owner's, and
  the owner's push with the fix puts it back on. The
  queue (#5296, the redesign's part 5) checks it once more on the newest
  main, with the whole gate, and squash-merges it. The Desk may cancel
  queued pull request builds so a priority build gets the runners first
  (Patrick, 27 Oct, kept on 7 Dec 2026), and the same workflow's parked job
  (`scripts/ops/Rerun-Parked.js`, #7242) runs each of them again once the
  builds it let go first have finished, so a cancelled build never strands a
  pull request at an unchanged head. Opening it ready
  for review is the moment you say you are confident in the change. The last classic
  setting, "require branches to be up to date" with no check listed, was
  removed on 27 Sep at Patrick's word ("we use the VPS's build checker").
  So merge main into a pull request's branch only when it has a conflict
  with main, or needs a fix that is on main to pass its own checks; never
  just to bring it up to date, and never many branches at once. The queue
  already builds every pull request on the newest main, and each push starts
  the whole pull request build again, about 25 jobs on the org's 60 runners:
  on 13 Dec 2026 about 28 branches took main in between 10:36 and 10:50 AM
  Mountain, the runners were full for two hours, and every merge queue group
  ran past its 30 minutes and was let go (#8906).
  What changed on 23 Sep, since 22 Sep: the review requirement was one
  approving review, which Patrick could not give himself and had to override
  with `--admin` on every one of his own pull requests, and it is now zero.
  The code owner review on `.github/CODEOWNERS` is off. And `enforce_admins`,
  which had to stay off while `Ship.ps1` pushed its own version commit
  straight to main, was turned on that day, since Ship writes nothing to the
  repository now: the launcher's number is worked out from git, never
  committed (#5179). It was off again by 25 Sep and is
  off today. That leaves the admin account free of branch protection's
  rules only; main's ruleset holds it to the same rules as everybody.
  Check which it is rather than assuming, because this paragraph was wrong
  for a day before anybody looked:
  `gh api repos/ThornswoodRP/Thornswood/branches/main/protection`
### Branch names

- Everybody's work goes on a branch named for whoever did it:
  `git checkout -b <name>/what-it-is` (your name, then a slash, and
  claude/ for a Claude's). Small commits, plain messages. Push the branch and
  open a pull request, standing on the branch, not on main:
  `git checkout <name>/what-it-is; git push -u origin <name>/what-it-is; gh pr create --fill`.
  It is merged into main from GitHub, never pushed over main.
  The branches opened before 17 Sep use a `gavin/` prefix; they are Djinn's
  and were left alone rather than renamed under open pull requests.
- One fix per commit, on a branch as much as anywhere: a commit that changes
  eight things cannot be reverted when one of them is wrong.
- `git pull` before starting anything. If a pull conflicts, resolve it on
  your branch (`git fetch`, `git rebase origin/main`), never on main. If a
  push is rejected, pull, do not force.
### Dev first, notes, and open branches

- Decided by Patrick on 23 Sep: **everything goes to the dev build first.**
  His words: "start puttin these on the dev build and not the main build
  launcher unless it's a security issue or can make the game untestable,
  everything else even small changes go to the dev build launcher for
  pretesting". Size is not a reason to skip it. Every merge that changes what
  ships releases itself to dev (#5179), and main takes only a build dev ran.
- A Ship to the dev channel by hand (`.\scripts\release\Ship.ps1 -Channel dev "what changed"`) may be
  run from any branch, from any developer's machine, to try work on the dev server.
  There is one dev feed and the last dev Ship wins, so a Dev says in
  #dev-coordination before taking it; the Lead Dev does not have to. A release
  gets no #staff-updates line (Patrick, 22 Oct). A main Ship leaves the Dev feed and baseline unchanged, apart
  from which dev notes are marked DEV (see Mark the dev notes again).
- Every release note has a title and details, dev included. Patrick, 25 Sep,
  after two dev posts went out as "The scroll glows" and "Dev build: ...":
  they must have details and be as good as the ones before them. The notes
  are what people read in the launcher, on the site and in Discord, so write
  them from the side of the person playing: a title that says what changed
  for them, then one "- " line for each thing they will notice, saying what
  it does and what to do if anything. Ship refuses a title under three words
  or notes with no "- " line. Since 27 Sep it also refuses notes that say
  what only we would understand (tools\ReleaseNotes\NoteRules.cs): the word
  the Words section bans, an em dash, an issue or pull request number, "PR", a code file or
  a setting name (WEBVIEW2_LIKE_THIS), a name out of the code (PutInServerOrder,
  camelCase), our own words for how we work (demoting, worktree, squash, CI),
  and the same line twice. On 26 and 27 Sep all of those went out to the
  launcher, the site and Discord. Changes to the enabled plugin order are
  recorded in the publishing log. Existing characters carry forward, and
  changes that move full plugin indices require a verified migration before
  the collection can be published. See
  [Changing the collection](../COLLECTION-CHANGES.md#changing-the-order-or-a-rule).
  The shape:

  ```
  .\scripts\release\Ship.ps1 -Channel dev "The Downgrade button shows its progress and says why it stopped
  - A bar under the Downgrade button shows how far the downgrade has got: each of the three downloads with its size, then the copy into your game.
  - When the downgrade stops for any reason, the line under the button says why and what to do next.
  - If Windows will not open Steam's links, the launcher asks Steam directly, so Steam's console still opens."
  ```
- One fix per pull request. A branch that changes eight things is eight
  reviews nobody has time for; split it.
- No stray branches, worktrees or pull requests. Decided by Patrick on
  25 Sep, after a count found 70 branches on GitHub, two of them holding
  work that had never been merged and was nearly deleted with the rest:
  "we need to make sure in the docs that we don't leave a bunch of stray
  branches and PRs and fix+merge them everytime or delete if old".
  Widened by Patrick on 5 Oct to everything local as well as on GitHub, in
  the engine fork as well as here: "we need rules ... not to leave stale
  worktrees, branches, or PRs local or on GitHub it's messy work". That day
  a clean pass removed 48 fork branches, 4 branches here, about 30 GB of
  finished worktrees, a spare clone and old build copies in Downloads, and
  found the shared clone on an old branch with an unmerged engine checked out.
  - A branch is deleted once its pull request is merged. GitHub does that
    by itself in both repositories (the setting "Automatically delete head
    branches", on here since 25 Sep and on the fork since 5 Oct); delete it
    by hand if it was not. A pull request closed without merging gets its
    branch deleted too, by `drop-branch.yml` (#10168), unless something was
    pushed to it since or another open pull request uses it. GitHub keeps the
    commits, and "Restore branch" on the closed pull request brings it back.
    The fork's `thornswood-drop-branch.yml` does the same there.
  - A branch pushed only to measure something, never to merge, is named
    `measure/<issue>-<what>`. When the last run of `harnesses.yml` on it has
    ended, `drop-branch.yml` deletes it. Its log holds the result: put that on
    the issue, with any code worth keeping, since GitHub keeps no copy of a
    branch that never had a pull request. Push it again for another run.
  - The same moment, on the machine: `git worktree remove` the branch's
    folder and `git branch -D` the local branch (a squash merge leaves it
    looking unmerged to `-d`). Fork worktrees and fork branches too.
    A pull request usually lands through the merge queue after its
    session has ended, so on One the morning clone report
    (`scripts\dev\Report-Clone.ps1`) does this too: it removes each
    worktree and local branch whose pull request merged or was closed and
    whose branch GitHub deleted, once nothing in it is uncommitted and it
    has been quiet three days (#8915). It keeps and names a worktree with
    changes, one git cannot read (#10393), and any worktree or branch with a
    commit GitHub does not have (#10779). For a fetched engine or vcpkg,
    it checks the submodule too, down to the last nested checkout. It keeps
    the worktree if a pin differs, a stash or private commit remains, or it
    cannot verify the history against GitHub (#10931). Older engine
    worktrees may borrow vcpkg objects from the primary checkout. The
    report checks the origin and borrowed path, then verifies those
    commits against Microsoft's public history. The local log names
    the exact folder. Machine paths stay out of the public report.
  - No scratch clones, copies of a build, or folders made for one task are
    left behind, and no process started for the work (a build, a load test)
    is left running after it.
  - One folder, no copies (Patrick, 5 Oct; worktrees and scratch moved
    into the repository on 20 Oct, #2900; the shared notes folder on One,
    `C:\Thornswood Vault`, retired and deleted on 13 Dec). On a machine,
    Thornswood work lives in the repository folder only: its ignored
    `local\` and `out\` for what is one machine's own, and its ignored
    `worktrees\<name>` and `temp\<task>` for worktrees and scratch, each
    removed when its work is done, never a folder beside it such as
    `C:\ThornswoodRepoScratch`. That folder is the clone ([Clone the repository](set-up-a-machine.md#clone-the-repository)).
    Notes live on the board and in Thornswood-Ops. The launcher's install is the product and stays. No other top-level folders
    and no scratch files in Downloads. And no copies of what GitHub or the VPS
    already holds: logs, report bundles, builds and backups are read where
    they live and cited by where they are. His words: "I dont need a million
    backups and copies of things that are already on GitHub or the VPs thats
    the whole point of those".
  - Work goes into a pull request the day it is done, never left on a
    pushed branch without one. That is how the two above were lost track of.
  - A pull request held back on purpose (a freeze, a decision it waits on)
    carries the `held` label, with the reason in its body, and the label
    comes off the day it is let go (Patrick, 18 Oct, #1273). The nightly lists
    a held pull request and does not count it; any other pull request open
    more than two days turns the night red. A word in the title is not the
    mark: the nightly reads the label only.
  - A pull request that waits for another one, or for an issue, says so in a
    line of its body: `Waits for: #7836`, with several set apart by commas and
    the engine's written `ThornswoodRP/skymp#468`. Every morning
    `quiet-pulls.yml` (#10168) hands on each open pull request with nothing on
    it for two days, to its own thread or to one that takes it over. It leaves
    one that waits alone, and hands it on the day the last thing it waits for
    is closed. So nobody has to remember a hold, and one nobody works on is
    finished or closed before main has moved too far for it to merge.
  - At the start of a session, and before anything is shipped, look at what
    is open: `gh pr list --state open` and `git ls-remote --heads origin`.
    Everything there other than main and work somebody is doing today gets one of two things: fixed and merged, or,
    when it is old or no longer wanted, its pull request closed with a line
    saying why and its branch deleted. Somebody else's branch is theirs to
    decide on: ask them, and put it on the board if they cannot be asked.
    Check whether its work is already in main before deleting it; a
    squashed merge leaves the branch looking unmerged to git.
  - Before a session ends, the same look in both repositories, locally
    too: `git worktree list`, `git branch`, `gh pr list` and
    `git ls-remote --heads origin`, here and in `engine\skymp` (and
    `gh pr list -R ThornswoodRP/skymp`). Each of yours still there is open
    work with the reason it is open written on its issue, or it goes.
### Signing, the build check, and the six shared files

- Code signing is on since 27 Sep (issue #390, closed): the launcher and the
  setup program are signed through Azure Artifact Signing
  (`records\signing\README.md`). `ExpectedSigner` in `launcher\app\Updater.cs`
  is set, so every launcher from dev 1.1.101.17 on refuses an update that is
  not signed by that certificate. **Only a machine that signs may Ship, dev
  included.** `Ship.ps1` refuses (non-zero exit) when
  `records\signing\signing.json` is missing or disabled, or when the launcher
  is not Authenticode Valid under `ExpectedSigner`; the release workflow signs
  the launcher, which is also the setup program since #4824, on GitHub. A local
  `Build-Launcher` may still print "not signing" and leave an unsigned
  intermediate. Ship checks the signature before publishing to the site or feed.
- Every pull request gets the build check, `.github/workflows/build-pr.yml`,
  and every push to main gets the same steps from
  `.github/workflows/build.yml`. build-pr.yml is generated from build.yml:
  change build.yml, then run `node scripts/dev/Build-PrWorkflow.js`
  (`tests\test-1306-pr-workflow.js` fails while the two differ). It builds
  only; nothing is published. The job "Tree checks", on GitHub's Linux runner, lays the content build the pick
  laid and runs these steps, by the names they carry in the workflow (the writing
  rules are under Words, the Python names check is ruff, issue #1343, and the
  silent catches are #5292; `tests\test-5022-guide-build-steps.js` holds this
  list to the workflow):

  - Scan the tree for secrets
  - Parse every PowerShell script
  - Check the writing rules
  - Check the old mod's name stays out
  - Check the other server's name stays out
  - Check the engine is one commit
  - Check the high-risk records
  - Check inactive merchant role data
  - Check the bot's keeping times
  - Check every Discord doc has its change line
  - Check the killmove idle reader
  - Check the armour material reader
  - Check the armour material keywords Thornswood-Last.esp gives
  - Check the ratings Thornswood-Last.esp gives
  - Check the attack timing reader
  - Check the cell flag reader
  - Check the plugin places reader
  - Check the model node reader
  - Check the script call reader
  - Check the model trigger reader
  - Check the belt loop reader
  - Run the voice service's /health harness
  - Check NPC population policy
  - Check the dungeon tier copies
  - Check our plugins are clean
  - Check the launcher UI thread
  - Parse every game script
  - Check the Python names what exists
  - Check the steps after a deploy
  - Count the silent catches in the launcher, the scripts, the site, voice and the bot
  - Lint (warnings only)

  On a merge queue build every job, this one too, first checks that the queue
  still holds its group ("The merge queue still holds this group"), and stops
  when the queue has let the group go, so a dropped group's build stops holding
  runners (#8906).

  The independent job "Bot harnesses" runs every top-level `bot/tests/test-*.py`
  on every pull request and merge-queue build, using the same bounded runner
  as nightly (`scripts/dev/Run-BotHarnesses.ps1`, #5958). Its failure, skip or
  cancellation prevents "Build check result" from passing; same-tree reuse
  also requires that bot job to have passed. The
  job "Launcher builds", on a Windows runner, publishes the native launcher
  the way every build does (`scripts\release\Build-Launcher.ps1`, red on a
  compile error or a trim or native code warning, issue #4823), checks the
  programs it made for secrets, and builds the ship root tool. The window is
  compiled markup, so a renamed control is a compile error there. A pull request that changes only files under
  `docs`, `site` or `bot` runs it on Linux instead, where it passes with
  one step that says why, because nothing it checks reads those folders
  (`scripts\dev\Launcher-Reach.ps1`, #5292). It is never skipped for that,
  so it has a result of its own on every pull request. Beside them, the job
  "gate" runs
  the gate harnesses (every `test-*.js` and `test-*.ps1` in `tests` or in a
  product's own `tests` folder, such as `launcher\tests`, that
  `tests\gate-excluded.txt` does not name, side by side through
  `scripts\dev\Nightly-Harnesses.ps1`, issues #3009 and #3114) in up to five
  shares on hosted Windows runners at once, `Gate harnesses (1 of 5)` to
  `(5 of 5)`, and the job "gate-linux" runs those that need nothing from
  Windows in up to four shares on Linux, `Gate harnesses on Linux (1 of 4)`
  and on (#5293), so a pull request's checks take under ten minutes. A
  harness goes to Linux only when the nightly trace ran it on both, it passed
  on both, and it skipped nothing on Linux that it ran on Windows; with no
  such record for the map's commit, every harness runs on Windows. First the
  job "Pick the
  gate harnesses" says what each share runs (#5183): on a pull request only
  the harnesses its change can reach, from the map main's nightly trace keeps
  (`.github\workflows\gate-map.yml`), and then the shares' names end in
  ", what the change reaches"; on main and in the merge queue the whole
  gate (when the newest content build cannot check some content checks,
  those wait for the merge release and the names end in ", content checks
  at release", which main takes from a queue run as its own). It splits them by the
  seconds each took when traced, so the shares end together, and its log
  says why each one runs. A change that reaches no harness on a platform
  starts no runner there. Main runs the whole gate after a pull request that
  ran less.
- The checks are **Tree checks**, **Bot harnesses**, **Launcher builds** and the shares of the
  **Gate harnesses** and the **Gate harnesses on Linux**, and on a pull request **Build
  check result** passes only when all of them did, or, for the gate's
  shares, were skipped because the pick said they had nothing to check
  (#3683, #5292, #5293). When a harness says a SKIP on Linux that its measured
  run did not, there is one check more, **New Linux SKIPs run on Windows**
  (#10783): it runs that harness on Windows in the same build, and it must
  pass. A change that adds a harness to `tests` has one
  check more, **New harnesses are in the right folder**, which must pass too
  (#9702): it traces what each new one reads, on the pull request and again
  in the merge queue, and refuses one that reads only one product and
  belongs in that product's own `tests` folder.
  It also waits for **Keep this commit's gate map**,
  so the run has ended when main's build looks for the map, but that job
  never fails it (#5961).
  The repository is public since 30 Oct 2026, so hosted minutes are free, and
  nothing builds on the VPS any more: no fallback job and no `BUILD_RUNNER`
  switch (#4983). A push
  to main whose tree a green pull request build already passed stops green at
  "Already tested in its pull request" instead of building again (#3182).
  Red means the branch would stop Ship at the build step; fix that, and
  it merges by itself once it is green, and you opened it ready only when
  you were confident in the change; a merge gets no line in
  #staff-updates. Main's ruleset requires `Build check result`,
  `Test tasks in the pull request` and `Release note`
  (`records/github-repo-settings.json`). Before you
  push, commit and run `pwsh scripts\dev\Check-Change.ps1`: it runs the
  harnesses your change can reach, picked from the same map the shares use,
  and with `-Body <file>` holds the pull request's test tasks to the bot's
  rules too (#5183). All
  ~410 of them (tests/, bot, and voice), and a look for stray pull requests
  and branches run every night on GitHub's runner (.github/workflows/nightly.yml,
  9:00 AM UTC, which is 2:00 AM Mountain in winter and 3:00 AM in summer); a failure there opens an issue on the board, "Nightly
  checks failed", and whoever broke it fixes it next. The harnesses run in
  shares, a job each on a runner of its own with 45 minutes of its own
  (`scripts\dev\Nightly-Harnesses.ps1`, #2357); a share that runs out of
  time names the harnesses it did not get to, and the cure is another share. It
  ran on the VPS from 25 Sep, when GitHub's own runners were blocked on
  billing (issue #437), and runs on GitHub's runner since the repository went
  public (#4013, #4983).
- An edit to Shell.cs, Checks.cs, Keep.cs, Hold.cs, Updater.cs or
  Publish-Update.ps1 that blocks others' work gets a line in #dev-coordination first, from a Dev; every machine touches those.

## How work moves, the long form

Several people, several machines, one repo. The short rules are above;
this is the long form.

- **main is what ships, on Patrick's word.** It goes out only when Patrick
  approves that exact build's promotion on GitHub (Patrick, 30 and 31 Oct,
  #5181), or names who runs a Ship by hand. `Ship.ps1`
  refuses a main release that is not on the `main` branch, is behind or
  ahead of `origin/main`, has anything uncommitted, or has a file under
  `scripts` or another folder a release is built from that git does not know. It commits and pushes nothing, so what
  shipped is already on GitHub and every other machine can `git pull` exactly
  that.
- **Every change goes through a pull request, Patrick's included.** Nobody
  pushes to main from any machine. GitHub refuses it from everybody, the
  admin account included, since main's ruleset lets nobody past it. `git checkout -b
  <name>/what-it-is` (your name, then a slash; a Claude uses `claude/`; older
  branches use `gavin/`), small
  commits with plain messages, `git push -u origin <branch>`, then
  `gh pr create --fill` standing on the branch. Nothing is force pushed.
- **What GitHub enforces on main, and what it does not.** Since 25 Sep:
  `enforce_admins` is off; branch protection names no check;
  required approving reviews is 0; the code owner review is off. Main's
  ruleset (since 31 Oct, #3683) is what holds the checks: it requires
  `Build check result`, `Test tasks in the pull request` and
  `Release note` of everybody, the admin account included. The same ruleset
  makes every change come through a pull request and refuses a force push
  or deleting main, and it lets nobody past it, the admin account included. The build check,
  `Build check result` in `.github/workflows/build-pr.yml`, runs on every pull
  request on GitHub's runners, and main's ruleset makes it a setting, not only
  a rule of ours:
  every pull request goes on auto-merge by itself (auto-merge.yml), and GitHub
  merges it once `Build check result` is green, which main's ruleset requires
  of everybody (#5182). Open it as a draft while it is not ready. Somebody else on the team reading a pull request first is a habit,
  not a setting. `.github/CODEOWNERS` asks the rest of the team for a review when
  a pull request touches one of the shared files, `Ship.ps1` or
  `Ship-Rules.ps1`, or a launcher file that reads and checks an update
  (`GitHub.cs`, `VeloUpdate.cs`, `VeloRecord.cs`, `VeloPackage.cs` and
  `Signature.cs`, #6092), and blocks nothing while the code owner review is
  off. The settings change without a commit, so
  read them rather than this paragraph:
  `gh api repos/ThornswoodRP/Thornswood/branches/main/protection`
- **One fix per pull request.** A branch that changes eight things is eight
  reviews at once; split it.
- **`git pull` before anything.** A conflicting pull is resolved on your
  branch (`git fetch`, `git rebase origin/main`), never on main. A rejected
  push means pull first; never `--force`.
- **The dev channel is for trying.** Every merge goes there by itself.
  `.\scripts\release\Ship.ps1 -Channel dev "..."`, by hand,
  runs from any branch on any machine and puts that build on the dev
  server. There is one dev feed and the last dev Ship wins, so a Dev says in #dev-coordination before taking it. A main Ship preserves the Dev feed and baseline.
- **Settled design is a proposal first.** Where the game runs from (its own
  folder, see One Skyrim of its own), Keep and Hold for Data\Platform, the
  client built from the fork and recorded, the launcher build (Avalonia on
  .NET 10 with Native AOT and Velopack, #4823), one complete release at a time: changing any of these starts as a few lines in #staff-updates, agreed by the
  team before code. Editing `Shell.cs`, `Checks.cs`, `Keep.cs`, `Hold.cs`,
  `Updater.cs` or `Publish-Update.ps1` in a way that blocks others' work gets a
  line in #dev-coordination from a Dev; every machine touches them.
- **The publisher receives the feed and the baseline from the VPS** at the
  start and asks again before `version.json` is edited: a feed somebody changed
  meanwhile is received again and the release goes on top of it, and a
  baseline another Ship moved stops the release with nothing written. Each send
  replaces the file on the VPS only if it is still the one received
  (`scripts\release\Feed-Store.ps1`), so a refused send means NOT SHIPPED; run
  Ship again.
- **The baseline is per channel on the VPS store.** Every shipping machine
  receives the same published.json, so a Dev Ship from a second machine packs
  the same difference. Pending unfinished-send notes stay per machine under
  LOCALAPPDATA.
- **Keep puts its kept copies back at every Play**, on every machine. Go.ps1,
  which Ship runs to put the plugins and overlays in, makes what it installs
  the kept copy, the way a pack does, so a Ship is never undone by the next
  Play. An edit copied into the game folder by hand is. Since 25 September
  nothing writes `Profile\developer.flag`, which used to let the machine that
  ships keep newer game files instead.
- **What never leaves a machine** in a pack or an installer is one list,
  `scripts\release\Ship-Rules.ps1`, read by `Publish-Update.ps1`: runtime folders, one machine's own files,
  other servers' files, and the SkyMP client's saved sign in
  (`Data\Platform\PluginsNoLoad`). The installer of 16 Sep carried that
  sign in file before the list was shared; the launcher removes that exact
  copy from every install (Leaks.cs), matched by content so nobody's own
  sign in is touched. The dev records of 28 and 29 Sep handed out the
  machine that ships' mod menu settings, window layouts and notes; Leaks.cs
  takes those out of Thornswood's own folder the same way, only while each
  is still the bytes the record handed out, and never out of the Steam copy
  (#1252).
