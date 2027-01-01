# The board, issues and test tasks

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

## Contents

- [Everything we need to do goes on the board](#everything-we-need-to-do-goes-on-the-board)
- [How an issue and a comment are written](#how-an-issue-and-a-comment-are-written)
- [Test tasks and known issues](#test-tasks-and-known-issues)
- [What is not a reason to skip an issue](#what-is-not-a-reason-to-skip-an-issue)

## Everything we need to do goes on the board

The one record of outstanding work is the Thornswood To Do board, a board of
the ThornswoodRP organization: https://github.com/orgs/ThornswoodRP/projects/1
(it was Patrick's own account's until #5185 moved it, 1 Nov 2026).

Each piece of work is an issue on this repository, and every issue is on the
board. Decided by Patrick on 25 Sep and approved in #staff-general: the list moved there
from a claude.ai page that nobody without Claude could open. The 169 open
entries became issues #368 to #536, each keeping its old number as its Order.
`docs/archive/todo-list-2026-09-25.md` in the private ops repo holds every entry as it stood that day,
the finished ones included, so a comment in the code that says "entry 243 on
the To Do List" means entry 243 in that file.

Decided by Patrick on 17 Sep. Anything a session turns up goes on the board
before the session ends. A defect, a decision, a correction to something
already on there, or work started and not finished. Saying it in a chat or a
reply is not recording it: that is gone when the window closes and the next
person has no way to know it was ever found. What prompted this was a Google
Ads tag added to the site whose only trace was a paragraph on a neighbouring
entry, with no step telling anybody to deploy it.

How to use it:

- Before filing a new idea or feature, read `docs/DECIDED.md` (what was
  decided against, and the settled rules) and the `docs/systems` page for
  that part of the game, and name that page in the issue. An idea that
  goes against a decision there says so and asks for the decision to be
  changed, instead of quietly reopening it (#3192).
- Order is the do-order. A new issue gets the Order of where it belongs, not
  the end; a number between two others (52.5) is fine. Every open issue
  carries one (Patrick, 27 Oct, #3534): a new issue's card gets 10000 plus
  its number by itself, and the label `order: <number>` (`order: 52.5`) moves
  it to where it belongs, which is how a cloud thread moves one too
  (`.github\workflows\board.yml` sets the Order and takes the label off).
  The weekly review places what `scripts\ops\Check-Board.ps1` names without
  one or sharing one, and looks again at what nobody has touched for 30 days
  (`scripts\ops\List-Untouched.ps1`), never closing it for that.
- Every issue has a type: Bug, Feature or Task. A form sets it; an issue
  filed through the API says it (`-f type=Bug`), and one with none gets Bug
  when it is labelled `bug` or a Findings label, Feature for `Suggestion`,
  and Task otherwise (`.github\workflows\board.yml`).
- Work that fits an existing issue is an edit or a comment on it, not a
  second issue. Say in it what is left; what was measured goes with the
  evidence ("How an issue and a comment are written", below). A new issue
  with the same title as an open one, or asking for the same `deploy\after`
  step, is closed as a duplicate of it, with a comment naming it
  (`.github\workflows\duplicate-check.yml`, #5185); reopen it and say how
  it differs if it is not the same. One whose title is only like an open
  one's gets a comment naming it; if it is the same problem, close the new
  one as a duplicate of the old, and if not, say on it how it differs.
- Uncommitted changes sitting in the repo are outstanding work and belong on
  the board too.
- Labels: `area:` is the part of the project, `needs: patrick` marks what
  waits on him. Before starting, check the claims and open pull requests.
  Leave the old `anyone can start` label off new issues.
  `Main Findings` and `Dev Findings` mark what testers found on
  main and on dev, and the bot keeps #known-issues and the site's Known
  Issues page from them. The site's roadmap is not made from the board:
  it is the team's own list, and what is finished comes off it. An admin
  changes it on the hub's Roadmap page, at once, or tells the team, who
  change `site\data\site\roadmap.md`, starting from the list the page shows
  (`md` in https://thornswood.net/api/page/roadmap), since a changed file
  takes the place of what was saved on the hub (Patrick, 23 Dec 2026,
  #10150). `area: triage`
  marks an issue whose title did not say which part it is:
  `.github\workflows\area-label.yml` gives a new issue with no `area:` label
  the one its title names, or this one, and a person swaps it for the right
  area. Taking the last `area:` label off an open issue puts one back the
  same way (#5607), so swap it rather than only removing it. A report from one of the forms gets its area from its own answer
  first, and never `area: triage` ("Sorting a report", below). Every `area:` label is in "Area labels", below, and no other is
  used. `weekly-review` marks what the weekly project review found,
  `Suggestion` an idea somebody asked for, and `bug` something broken;
  nothing reads these three, they are for people sorting the board.
  `Suggestion` is only for an idea a person put forward: the Suggestion
  form, a #suggestions post, or a tester's or staff member's own ask. What
  an audit, a lane, a Bot, a Claude or a workflow finds about our own work
  (a missing test, a gate verb, launcher code, a stale doc) never carries
  it, even when the fix is something new: it is filed as a Feature or a Task
  (`-f type=Feature`) with its `area:` label. `Tester report`, `Main
  Findings` and `Dev Findings` are the same: only what a tester reported
  (TWHermesAgents #290: 24 tooling findings carried `Suggestion` on 6 Dec).
  `claimed: Bramble`, `claimed: Echo`, `claimed: Magpie`, `claimed: Rift`,
  `claimed: Sprocket` and `claimed: Wisp` mark which Bot is on an issue
  ("What this is" says how the Bots use them). Assign yourself when you start one. The stage is Order and
  Status: the `wave:` labels and `needs: the live server` were retired on
  22 Oct (#3192), because nothing read them and Order had replaced them.
### Status, and how an issue finishes

- Status: In Progress the moment work starts, Merged when its fix is merged
  with its test task and only needs a main release (Patrick, 19 Oct; Merged
  since his A on 26 Nov 2026, #6878), Done once the issue is closed. Nobody moves a card: the Status follows
  what GitHub knows (#5185, `.github\workflows\board.yml` and
  `scripts\ops\Sync-Board.js`). A closed issue is Done. An open one is In
  Progress while a pull request that names it (`Closes`, `Fixes`,
  `Resolves`, `Refs` or `Part of #N`, or its test task) is open, or while it
  carries a `claimed:` label; Merged once a merged pull request carries its
  test task or says it needs none (`No test task for #N:`); Todo otherwise. An
  issue somebody opens again because its fix did not hold leaves Merged, and
  no release closes it until a newer fix merges: a merge, or a `Fixed by`
  line, from before that counts no more (#10767). Done is never put on an open issue: while the
  board's issue status sync is on, GitHub keeps an issue's own status and a
  board Status of the same name together, so an open issue put in Done is
  closed a second later, as the board App, which sent testers to look for
  fixes main did not have (#6878). The sync was turned off on 26 Nov 2026
  at 10:48 AM MT; Merged is no issue status, so its issue stays open
  whether the sync is on or off. So to move a card, change the fact: open the
  pull request, put the claim on, or close the issue, and the card follows
  within a minute. The Status options are Todo, In Progress, Merged and
  Done. GitHub's API replaces every option when one is added: an option
  given without its old id is a new one, and every card's Status on it is
  cleared. Merged went in that way on 26 Nov 2026 with each old option's
  id, name, colour and description given back, and every card kept its
  Status; `pwsh scripts/ops/Check-Board.ps1` says when the options differ. The `board:` labels did this by hand until #5185;
  nothing reads one any more, so never put one on an issue. To see the cards, `pwsh scripts/ops/Read-Board.ps1` starts
  `.github\workflows\board-read.yml`, which reads every card's Status and
  Order and changes nothing, and writes them to board.json (#3192).
- A pull request that finishes an issue says one of two things, and which
  one depends on whether anybody would notice the change. Only a change
  nobody would notice in the game, the launcher, the site, Discord or the
  staff tools (a test, a workflow, a doc, a script only the team runs) says
  `Closes #N`, so merging closes it and its card goes to Done. Say in the
  pull request which issues moved.
- Every other fix says `Refs #N` and carries its test task, and the issue
  stays open until the fix reaches main (Patrick, 11 Oct: dev
  is where the team checks that nothing breaks the game, and main is where
  testers test, since we are in alpha). The pull request carries the test
  task as `Test task for #N: <a title of at most 45 characters>`, then
  numbered steps in plain English and what should happen, with no issue
  numbers, links or code. At the merge its card goes to Merged by itself, and
  `.github\workflows\done-on-merge.yml` writes the test task on the issue. The main release that
  carries the merge closes it (#3279; this page also calls it the main Ship):
  once its Deployment to Main succeeds, `.github\workflows\close-shipped.yml` runs
  `scripts\release\Close-ShippedIssues.ps1`, which reads the board and closes every
  open issue in Merged whose done-on-merge comment names a merge the release was
  built from, with a comment whose first line is `Test task: <title>` and the
  steps under it, and names the ones that stay open. Nobody closes these by
  hand. The bot turns that comment into a post in the #test-tasks forum the
  moment the issue closes, tagged Main, so closing it when it merges or when
  it reaches dev sends testers to look for a fix that main does not have.
  The test task in the pull request is Main, in the shape below, unless
  only a developer can make the check (Dev, below). To better the test task
  after the merge, write a newer `Test task:` comment of the same kind on
  the issue and leave it open: the Ship closes it with yours instead. A
  Dev test task never keeps the issue open. Whoever finishes an issue
  by hand (a fix spread over several pull requests, a pin, a change on the
  box) writes on it a comment whose first line is `Fixed by <merge commit,
  12 characters> (pull request #N).`, naming the last merge the fix needs
  (a pull request that says `No test task for #N:` has done-on-merge write
  it, with the no-task line under it, #8144),
  as main has it: `git log origin/main --grep "(#N)"` finds it. A pull
  request merged before main's history was rewritten (#3684) still names
  its old merge on GitHub, which no release carries, and the Ship stops on
  a line that names one (#4397's did, on 26 November 2026). Then either its Main test task in a fenced block, or the line
  `No test task: nobody would notice this fix.` The Ship reads that line as
  it reads done-on-merge's comment, from anybody, the newer of the two
  winning, and closes the issue when the release carries that merge (#3411).
  A no-task line done-on-merge wrote for a later pull request leaves the
  test task of an earlier one standing: the issue closes with that.
  It finds the line by searching the open issues' comments, so the issue
  closes whether or not the board had put its card in Merged. A line with neither a test task nor the no-task line keeps the issue open,
  and the Ship names it as trouble. To see what a main Ship
  would close, without closing anything:
  `.\scripts\release\Close-ShippedIssues.ps1 -Commit origin/main -Check`.
- A box step closes on its own output, never on a merge (#5611, after the
  audit of 9 Nov 2026 found box steps nobody saw run on seven closed
  issues, live voice among them). An issue whose Done when is a step on the
  box (a gate verb, an install, a run "on the box") carries the label
  `box step`: `.github\workflows\box-step.yml` puts it on when the Done
  when names one, and anybody may put it on by hand. It closes only once a
  comment whose first line starts `Box step output:` holds what the step
  printed: the gate run or the Deployment's log, and its ENDED line. A merge
  is not that output, and neither is "done on main", so its pull request
  says `Refs #N`, and an issue closed as done without the comment is opened
  again by the same workflow, which also sweeps every day for a close it
  missed. A step file under `deploy\after` writes the comment by itself
  when its step ends 0, and the issue it names is held the same way. A main
  Ship's `Close-ShippedIssues.ps1` leaves such an issue open and names it.

### Sorting a report

A report from one of the three forms (something broken, a crash, an idea)
carries `triage`, the form's mark that nobody on the team has read it yet.
`.github\workflows\area-label.yml` gives it the area its answer to where
the problem is names: the launcher or the installer is `area: Launcher`, the
website `area: Website`, the Discord bot `area: Discord`, voice
`area: Voice`, and a game crash `area: Client`. An answer that names no one
area ("In the game", "The world and roleplay", "Somewhere else") leaves it
to the title, as for any issue. When neither names one, the report gets no
area label, and `triage` alone says it waits to be sorted; it never carries
`area: triage` as well (#4261).

The bot files posts in #suggestions, #test-findings and #dev-test-findings
with `triage` and either `Suggestion` or `Tester report`. It answers on the
post with the issue number and again when the issue closes. Private Dev
reports also get `Dev Findings`. Search #dev-test-findings for the issue
number to read the post, then summarize the problem on the board without
player names, private links, attachments or logs (`bot\README.md`, Testing).

To sort one, read it, put on the right `area:` label if it has none or the
wrong one, and take `triage` off. `area: triage` is for issues the team
opened by hand whose title named no area; swap it for the right area the
same way.

### Area labels

One label for each part of the project, each with what it covers, and the
same words are each label's description on GitHub. An issue may carry more
than one. `.github\workflows\area-label.yml` puts on the one area a new
issue's title names, from a table of words for each of these and no other,
and `tests\test-4144-area-labels.ps1` holds that table to this list and to
real titles (#4144). A new area is a row here and a line in that table, in
one pull request, and the label itself made with this description.

| Label | What it covers |
|---|---|
| `area: Accessibility` | Using any part with a keyboard, a screen reader, high contrast or larger text. |
| `area: Client` | The game client: in-game panels, the front and emote plugins, crashes in the game. |
| `area: Content` | Our plugins, the records in them and the content tables built from them. |
| `area: Discord` | The Discord bot, its posts, tickets, cards and commands, and the server's layout. |
| `area: Docs` | Docs, guides and READMEs, and help text that says how things work. |
| `area: Engine` | The SkyMP engine fork: its builds, the pin, and what only the engine can change. |
| `area: Gamemode` | The gamemode on the server: quests, trade, guilds, saves, joining and its rules. |
| `area: GitHub & CI` | Workflows, checks, the gate's harness runs, runners and GitHub's settings. |
| `area: In-game` | Things to do in the world: crafting, recipes, benches, professions, couriers. |
| `area: Launcher` | The launcher and the setup window: installing, playing, updating, uninstalling. |
| `area: Legal` | Licences, permissions, privacy and the terms. |
| `area: Load order` | The plugin load order, light plugins and the checks that hold them. |
| `area: Moderation` | Staff tools: bans, silences, freezes and reports. |
| `area: Mods` | The Nexus collection, the mods in it and their settings, and Vortex. |
| `area: Operations` | The box and its services: deploys, backups, restores, the watchdog, outages. |
| `area: Packaging` | Building and packing what ships: the installer, zips and VirusTotal. |
| `area: Performance` | Something slow or heavy: load times, frame cost, page weight. |
| `area: Release` | Releases and Ships: the feeds, tags, manifests, rollback and scrub. |
| `area: Security` | Secrets, tokens, sign-ins and anything that could let someone in. |
| `area: Server` | The game server process: its load, its ticks and its sessions. |
| `area: Testing` | Tests and harnesses that check the code, and flaky ones. |
| `area: Tools` | Scripts and tools people run by hand. |
| `area: Voice` | Voice and typed chat, captions and emotes, and the voice service. |
| `area: Website` | The public site and the staff hub. |
| `area: World` | The world and its people: NPCs, travel, weather, guards, property. |
| `area: triage` | No area yet: the title did not say which part of the project. A person picks one. |

## How an issue and a comment are written

Decided by Patrick on 26 Oct (#3692), before the repository goes public:
every new issue and every comment on one is written plain, by everybody, a
person, a lane, a Claude or a workflow. When the repository goes public,
every issue and every comment goes public with it, open or closed, and the
ones written the old way are re-filed and then deleted (#3692). One written
plain never needs that.

- An issue is a plain title, two to five lines a person would write, and a
  last line `Done when:` with one thing somebody can check. The team's issue
  form asks for exactly that.
- A comment is the same: a few plain lines. A `Test task:` comment
  keeps its own shape ("Test tasks and known issues").
- Neither ever holds: who found it ("Found by the ... audit", "Written by",
  a lane's or a Claude's name, a thread or a Desk); a "Generated by/with
  Claude Code" line, a session link or a closing `---` written in by hand;
  the box's address, anybody's home address, a `C:\Users\<name>` path, an
  email, a Discord id or a person's real name; a secret's value; or for a
  security or privacy problem, anything somebody could use to exploit it.
- The one closing line nobody writes and nobody takes off: the platform puts
  `_Generated by [Claude Code](https://claude.ai/code)_` under a `---` at
  the end of everything a cloud Claude writes, on every path, and it cannot
  be turned off. The nightly check leaves that exact line at the very end
  alone and reads everything above it as usual.
- The evidence (files and lines, logs, what was measured, how the fix
  should go) goes in the private ops repo, in `issues/<number>.md` for the
  issue's number, never on the issue. Until that repository exists, it stays
  in the finder's own private notes and moves there with the rest.
- A claim is the `claimed:` label and the card in In Progress, with no
  comment. A comment saying where the work stands is fine, written plain.
  It comes off by itself when a merge finishes the issue
  (`.github\workflows\done-on-merge.yml`), when the issue closes, and after
  three days with nothing from whoever claimed it. A pull request keeps a
  claim only when it names the issue as its work, never by mentioning it.
- `scripts\dev\Nightly-PlainIssues.ps1`, run by the nightly, names every
  issue and comment of the last day that breaks this, and the night goes
  red until it is rewritten (#3692).

## Test tasks and known issues

The bot checks every post against these rules before it goes up, in all
three forums (`post_problems` in `bot\bot.py`, Patrick 22 Oct). A post that
breaks one is never made, and a post already up is not edited to it; the
issue gets one comment naming each rule broken, and the bot tries again once
the comment is fixed. The rules: no "---" or "Generated by/with Claude Code"
line; a title of 45 characters at most, and never an empty one (nothing is
cut or filled in to fit, Patrick 12 Nov); a `#test-tasks` or
`#known-issues` post of one message, 2000 characters at most; the Server line matching the forum;
numbered steps; no issue numbers, links or code (backticks) in the text.
Dev: no step a Claude, the Desk, logs, the box, a harness, a workflow or a
command could do (a Dev test task is only for what a human dev must do in
the game; the rest is a "Check (Claude):" comment with its result), and not
ordinary playtester steps with no staff or dev command (that is Main). Main:
the fix commit is in the newest main Release (`main-build-...`, or an older
`release/main/` tag), and no staff or dev command. The fix commit is a merged
pull request or commit that mentions the issue, or the merge that
done-on-merge's comment or a team member's "Fixed by" line names, as
Close-ShippedIssues reads them (#8223). When nothing names a fix at all,
the refusal says so and asks for that "Fixed by" line, since no Release can
carry a fix nobody named. Known issues: open, no merged pull request names it, no test task.
One post per issue per forum. The bot's token needs issues write to comment.
A Main test task refused because no main Release carries its fix yet, or
because another issue's post holds its title, is read again by itself once
a newer main Release is out or that title is free, with no edit to the issue
(#8128). A post is never deleted by hand: one deleted in Discord while its
comment stands is made again on the bot's next pass, whoever deleted it. A
post comes down through its issue: "Checked: passed", or the test task
taken back.

The same rules run on a pull request before it merges (#5199). The check
`Test tasks in the pull request` (`.github\workflows\test-tasks.yml`, with
`bot\pr_tasks.py`) reads each `Test task for #N:` block in the body the way
done-on-merge.yml will copy it, and calls `post_problems` on it for the forum
its Server line names. It also refuses what only a pull request gets wrong:
two of one kind for one issue, a Main one longer than the bot's first post,
a body that also says `Closes #N` for that issue (the merge would close it
before the test task is copied), and an issue that is closed or is not an
issue, and a test task in another shape (a `## Test task` heading or a
`Main test task` line with no `Test task for #N:` line), which done-on-merge
never copies, so its issue would never close. Main's ruleset requires it
beside `Build check result`. A body with no test task passes, and so does
one that says none (`No test task: nobody would notice this fix.`), unless
it names an open issue with Refs and says nothing more of it (#8144): Refs
alone never moved an issue, so it stayed open for good. Each open issue the
body names with Refs, and does not close, says one of three things: a
`Test task for #N:` block when people would notice the fix;
`No test task for #N: nobody would notice this fix.` when they would not,
and then the merge writes the `Fixed by` line on the issue that the main
Ship closes it with (if the issue closes before the merge, the line still
passes, since there is nothing left to close); or `More to come on #N: <what is left>` when the issue
needs more work after this, and it stays open. A finished fix nobody would
notice can still say `Closes #N` instead. Lines inside an HTML comment or a
fenced block say nothing, and the engine pin's pull request is not asked:
the fork's own check asks each fork pull request instead, with the same
three lines written `Thornswood #N` (#8339), and the pin copies them over.
When it is red, edit the body; the edit runs it again.

Put the test filters on the next line after the server. Use one area from
Launcher, Installer, Discord, Website or In-Game. Use Any when a character or
location requirement is unrestricted. Use commas for alternatives within one field.

    Test filters: area=In-Game | race=Any | profession=Woodworker | half=Any | class=Any | hold=Any
To run it on a body before you push:
`python bot\pr_tasks.py --file <the body, saved as a file>`.

Three Discord forums show testing, and the bot keeps all three from the
board (`bot\README.md`, Testing). Patrick, 22 Oct: "dev test tasks are for
things that only devs can test and can still be there while on main; main
is for just regular testing for our playtesters, only when it's on main",
and known issues are what is on the board whose fix has not landed yet
(Patrick, 26 Oct, #3140). Test tasks never go on the report page; they go in Discord.

Use `/test-queue` in Discord for a private list of active Main tests.
Choose Dev if you can read the staff test forum. Search by words in the title
or choose a page and change the order. Each entry opens its forum post.
Tests with no result or replies appear first on each page. Mark the opening
post ✅ for a pass, ❌ for a failure, or 📌 when it partly works, and use the
thread to say what you saw. A result with conflicting marks needs review.
Read the replies before retiring a post, including one marked passed.
Staff record the result and link any follow-up fix on GitHub before taking a
finished or blocked task out of the queue. A new build carrying a follow-up
fix gets a fresh test task.

- **#test-tasks, Main test tasks.** An ordinary check any playtester can do
  with the normal game. If a playtester could do it once it is on main, it
  is Main, even when a dev command would make it quicker. Its comment is
  written only once a main Ship carries the fix, and the issue is closed
  with it: the main Ship does both from the pull request's test task
  (above), and the bot posts it the moment the issue closes. The shape:

      Test task: <what to try, 45 characters at most>
      Server: Main
      1. <a plain step in the game or the launcher>
      2. <the next step>
      What should happen: <what the tester should see>

  Plain words for testers: no issue numbers, links, commit ids, file
  names, commands they cannot type, or "dev". Commands anyone can type,
  such as `/stuck` or `/needs`, are fine. Nothing else goes in the comment; what
  shipped and where is said in a separate comment. The bot and the pull
  request's check refuse a Main test task with no What should happen line,
  a Release note line, a Whose work line or a review or draft note (#8127).
  The merge copies only the test task's own lines from the pull request: a
  Release note or Whose work line ends it, and after a blank line it goes on
  only with a step, What should happen, What it checks, Server or Build.
- **#dev-test-tasks, Dev test tasks.** A check only a dev can do: it needs
  staff or dev commands, the dev server, logs, the box, or a setup testers
  cannot make (a planted record or a hand-edited file counts; owning two
  screens does not). A fix that has reached dev and not yet main is not
  one: checking that a fix works is its Main test task, written when it
  reaches main, however soon that is (#613: Patrick found one in
  #dev-test-tasks, 22 Oct). Staff only. Written as soon as a build carries
  the work, open issue or closed: from the pull request's block, the dev
  Ship that carries the merge writes it on the issue with its Build: line
  naming that release (`Close-ShippedIssues.ps1 -Dev`, #5199), so nobody
  writes it by hand. It is posted at once, whole, with links to
  the issue, its pull requests and commits. It does not hold the issue
  open: the main Ship that carries the fix closes it all the same. It stays
  up while the fix is on main and after the issue closes, beside the Main
  one, until its comment is taken back, a newer Dev one replaces it, or
  staff close the post. The shape:

      Test task: <what to check, 45 characters at most>
      Server: Dev
      Build: <the dev release, gamemode commit or main release it needs>
      What it checks: <one line>
      1. <steps in developer terms: files, commands, log lines>
      What should happen: <what each step should print or show>

  An issue may have both: its Dev test task in #dev-test-tasks and its
  Main one in #test-tasks once it closes. A newer `Server: Dev` comment
  replaces the older Dev post; put every measurement the issue still needs
  in the newest. Put what was measured on the issue.
### The known issues

- **#known-issues.** An open issue labelled `Main Findings` or `Dev
  Findings`. It stays visible until a successful Dev deployment carries its
  issue-specific fix and the issue has a valid Main test task. The deployment
  workflow records that handoff. The bot archives the known-issue thread
  with its discussion and waits for Main to ship before posting the test
  task. An issue closed as completed has its thread deleted on the bot's
  next pass, receipt or none, an archived one too. One closed any other
  way, its label taken off, moved or deleted has its thread archived;
  reopened, the same thread comes back. Diagnostic and partial
  fixes leave the known issue visible. Every known issue is
  in the threads' work queue, so one is fixed in its turn and none waits
  for somebody to remember it (Patrick, 26 Oct). The site's Known Issues
  page is the same list. Its words come from the last `Known
  issue:` comment, which whoever files the finding writes with it. The
  title is a summary of a few words, whole and never cut off, 45
  characters at most; the details go under it, in plain words for
  testers. With no such comment there is no post, and the issue gets one
  comment saying what to write: the bot never makes a post's words up
  (Patrick, 12 Nov). The shape:

      Known issue: <a summary of a few words>
      Server: <Dev or Main; leave the line out to tag it by its labels>
      What happens: <what goes wrong, and how it shows up>
      Where: <where it happens>
      How to avoid it: <what a tester can do meanwhile, if anything>
      What is being done: <where the fix stands>

  A pull request keeps it current (#7080). One that names an open finding
  (Refs, Closes, Fixes or Resolves) and carries no test task for it carries
  that issue's known issue as it will stand after the merge, as a block
  `Known issue for #N: <title>` with the lines above under it, or
  `Known issue for #N: unchanged` when nothing changes for testers. The
  check "Test tasks in the pull request" holds the block to the bot's rules
  and refuses a pull request that names an open finding with neither, and
  Done on merge writes the block on the issue as its newest `Known issue:`
  comment. The engine pin's own pull request is not asked: the fork's pull
  requests are where those changes are said.
- **One post per issue per forum, never two.** A changed test task or known
  issue is an edit of its comment, or a newer comment, never a second post
  by hand. Never post a test task by hand (`/test-task`) for something on
  the board: the bot posts it from the comment. Two issues for one fix carry
  one test task, on the issue the fix belongs to. The bot keeps one post per
  issue and per title, open or closed, and `python bot.py --forum-check`
  (`--apply` to delete) finds and removes duplicates in all three forums.
- To take a test task back, edit its comment so its first line no longer
  starts with `Test task:`; the bot takes its post down.
- **A test task that was checked and passed comes down** (#5197). The real
  game run on One (`tests\real-client\README.md`), or anybody who made the
  check, writes a comment on the issue whose first line is
  `Checked: passed`, with what was run and on which build under it. The bot
  takes that test task's post down in either forum. A failed check is
  `Checked: failed` with what was seen, and its post stays up; what failed
  goes on the board as a finding. A newer test task posts again. A post
  whose issue was deleted comes down too.
- **A tester's mark is that comment** (#8126). A playtester or staff member
  who reacts on a post's first message with a white check mark (it worked)
  or a red cross (it did not) has the bot write it on the issue at once:
  `Checked: passed` with who and when, or, for a cross, the finding filed
  (`Main Findings`, or `Dev Findings` from `#dev-test-tasks`, with the
  issue's area) and `Checked: failed` naming it, both with the post's
  replies. A mark from anybody else changes nothing. Nobody copies a mark
  onto the board by hand.

## What is not a reason to skip an issue

Decided by Patrick on 11 Oct, after a pick of ten issues to work left out the
ones that needed him, needed the VPS, or named a later date. Choosing work
from the board, none of these three puts an issue aside:

- **It needs Patrick's decision.** Write the decision out in full, on the
  issue and to him: what is wrong, what was measured, each option and what it
  would do, and which one you recommend. Then he answers and the work goes
  ahead. His words: "If it needs my decision just give me the decision in
  full with my different options so we can get them done".
- **It needs the VPS.** The key is on the shipping machine and the scripts in
  `scripts\vps` and `scripts\deploy` reach the box, so VPS work is done by
  whoever takes the issue, not handed to Patrick. When a tool or permission
  layer refuses a command, say which one and ask Patrick for the rule. His
  words: "You have VPS access so you can do those ones".
- **It waits on a date.** Many dates written in issues were made up by an
  agent that did not want to do the work then. Check whether something real
  waits on that date, a release that is not out yet or a booked event, and if
  nothing does, do the work now. His words: "A date that hasn't come yet
  those might just be made up dates because agents were too lazy do those
  issues now".
