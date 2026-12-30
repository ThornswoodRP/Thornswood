# The box deploy agent

Issue #5180. A small Windows service on the box that asks GitHub, on its
own, whether a Deployment is waiting for a server it looks after, puts in
that Deployment's signed Release, checks the server is healthy, and says how
it went on the Deployment. It only ever calls out. Nothing on the box
listens for it, and nobody reaches into the box to run it.

The code is in [tools/DeployAgent/](../tools/DeployAgent/), in C# on .NET 10
(Patrick, 31 Oct 2026: the release and box tools share code with the new
launcher, #4823). It ships as one signed, self-contained program, so the box
needs no .NET installed. Its tests are in
[tools/DeployAgent.Tests/](../tools/DeployAgent.Tests/).

It does two jobs with the same code:

- **Deploy one Release by its tag**, for the deploy gate's `Deploy-Release`
  verb. This came first (Patrick, 31 Oct 2026). A rollback is this with the
  Release before. It makes a Deployment of the tag and says how it went on
  it, so GitHub names what the box runs (#8475).
- **Apply each new Deployment by itself**, as the Windows service. Dev first.
  Each environment has its own loop, one Deployment at a time in it, so a
  site or bot change goes in while dev is still in its bot pass rather than
  waiting behind it (#5190). The update check waits until no environment is
  part way through one, so a restart never cuts an apply short. A stop of
  the service before a swap has touched anything ends that Deployment there,
  and the next start says error on it. From then on the stop waits until the
  new files run or the old ones are back, and the Deployment has its answer
  (#10700).

## Contents

- [What this first slice does, and what it does not](#what-this-first-slice-does-and-what-it-does-not)
- [A changed plugin](#a-changed-plugin)
- [After a dev Deployment](#after-a-dev-deployment)
- [Deploying a Release by its tag, and rolling back](#deploying-a-release-by-its-tag-and-rolling-back)
- [How a change reaches dev](#how-a-change-reaches-dev)
- [Steps after a deploy](#steps-after-a-deploy)
- [A new server build](#a-new-server-build)
- [The bot pass before each dev Deployment](#the-bot-pass-before-each-dev-deployment)
- [The site, the Discord bot and voice](#the-site-the-discord-bot-and-voice)
- [The content build](#the-content-build)
- [Release news](#release-news)
- [Restart notices](#restart-notices)
- [Why "Dev"](#why-dev)
- [Main](#main)
- [What it holds and what it can do](#what-it-holds-and-what-it-can-do)
- [How it updates itself](#how-it-updates-itself)
- [Putting it on the box](#putting-it-on-the-box)
- [Tests](#tests)

## What this first slice does, and what it does not

It looks after the **dev server**, and **the live server** once main is
turned on (#5181, "Main" below), and applies **the gamemode and the server
build** (the engine).

| Part | Today |
| --- | --- |
| Dev gamemode | Applied by the agent: a merge that changes `game/gamemode.js` makes a signed Release and a Deployment, and the agent reloads the dev server's gamemode with nobody dropped. The gate's `Deploy-Release` verb puts in any such Release by its tag. |
| Dev engine (the server build) | Applied by the agent (#5219): every Release carries the server build its commit records, and when dev runs another one the agent stops dev, swaps in the build and the gamemode together and starts it under a hold. So a merged engine pin reaches dev with no Publish-Server and no Deploy-DevGamemode. See "A new server build" below. |
| Changes to installed plugins | Dev and Main check plugins already in the load order against the Release commit's `records/collection-plugins.json` and `records/creation-plugins.json` (#9605, #10491). See "A changed plugin" below. Settings flags (`-RequirePass`, `-Npcs` and the like) stay a person's Deploy-DevGamemode run. |
| Server load order | Applied with every server Deployment (#6209): the order is the plugin list of the Release's own NPC catalogue (`NPC_POPULATION_DATA.json` in its tables), which the gamemode holds the server's `loadOrder` to name for name, or starts no NPC runtime. When the server loads another, the new order goes into `server-settings.json` in the same stop, swap and start as the Release's plugins, and the bot pass runs on that order first. A plugin the order adds is taken at the bytes the Release commit's `records/collection-plugins.json` names (read from GitHub at that commit), from the server's `plugins` folder when it is there already and otherwise from the box's store of that revision (`C:\Thornswood-Deploys\collection\<slug>-<revision>`, which the box's content build of that revision fills, before a Release of it exists). A plugin the server loads that the order leaves out goes only when the Release commit's `records/collection-dropped.json` names it, with why its forms can go, for the revision that commit's `records/collection-plugins.json` is (the rule the gate's `Deploy-DevGamemode -LoadOrder -FromRecord` and `Deploy-Server` hold to), or when it is one the build the server runs added since this Release, by the two commits' own records: the way back to an older Release (#10059). An order that leaves out any other, or adds one that is neither on the server nor in the store at the record's bytes, stops the Deployment before anything is touched. Until 27 Nov 2026 every drop stopped it, so revision 13's first Release, without McmRecorder.esp, could reach neither server. A plugin dropped that way is also written into the settings' `forgetPlugins`, the engine's word that its forms can go, so a save that still names one of them loads without it; without that, main's server stopped at its first start on build-1.3.136 (27 Nov 2026) on a saved head part named 827:McmRecorder.esp, and the agent put the previous build back. The names stay in `forgetPlugins`, and one the order loads again leaves it. Before this, on 15 Nov 2026, build-1.3.72's catalogue named collection revision 8's 107 plugins while dev ran revision 7's 106, and the bot pass refused it at merchants. |
| Server plugins | Applied with every server Deployment (#6175): the Release's game files carry `Thornswood-Content.esp` and `Thornswood-Last.recipe` from the box's content build, and when the server's `plugins\Thornswood-Content.esp` or `plugins\Thornswood-Last.esp` is not that Release's, the agent puts in the Release's content plugin and the Last plugin it makes from the Release's recipe, out of the server's other plugins, the plugins the same Release's load order adds (#10056) and the string tables of `C:\Thornswood-GameData` (the launcher's own `LastPlugin.cs`, compiled in), by a stop, swap and start that keeps the server build when the Release records the one the server runs. A recipe the server's plugins cannot make stops the Deployment before anything is touched. Before this, on 15 Nov 2026, main took build-1.3.69's box-built tables over its committed plugins, and every launcher on it refused Play. |
| The game's scripts | Applied with every server Deployment (#5035, #8189): the engine reads the game's and the mods' compiled scripts from the folders its `scriptFolders` setting names, and the agent lays `<data>\game-scripts` out from the box's script pack in two parts (`scripts\mods\New-ScriptPack.py`, #9908): the game's own, `papyrus-scripts-base.zip` in `C:\Thornswood-GameData`, and that of the collection revision the Release's commit records, `scripts\papyrus-scripts-collection.zip` in the box's store of that revision, made from the revision's own mods when the store is filled (an archive in both is the collection's), on the load order the server runs after the Deployment: one script per name, the archives in the order of the plugins they belong to with a later one winning and the loose files over all of them, the rule of `Audit-PapyrusEvents.py`'s `script_index`. A stamp in the folder names the two parts' sha256 and the order, so a Deployment that changes none of them leaves it alone; one that changes any puts the new folder in, and the settings naming it, by the same stop, swap and start as the plugins, with the bot pass on it first. No base part on the box, or no part in the store of the recorded revision, stops the Deployment before anything is touched, and a record of the commit that cannot be read is an error. Until 23 Dec 2026 the pack was one file a PC made and sent by hand, which no collection change remade, so dev ran the pack of 26 Oct through every revision after it (#10103). Before this, the dev server logged 923 "not found in the script storage" lines for 45 of Skyrim's own scripts in the three days to 6 Dec 2026. |
| Main | Applied by the agent once `Install-DeployAgent -Main` has run (#5181): the same Release dev ran, after Patrick approves its promotion on GitHub. See "Main" below. |
| Site, Discord bot | Applied by the agent (#5190, #5187): a merge that changes either makes a Deployment to **Site** or **Discord bot** with the Release's `site.zip` or `discord.zip`, and the agent swaps it in the way Deploy-Docs and Install-Bot -CodeOnly do. See "The site, the Discord bot and voice" below. |
| Voice | Applied with its server's Deployment: dev voice with dev's (#5187), live voice with main's (#5610). Voice has no Deployment of its own, because the gamemode pushes positions to it, so a promotion puts on live the voice dev ran with that Release. |
| Content build | Built by the agent (#5191) where `agent.json` names `content`: a merge whose content inputs have no build makes a Deployment to **Content**, and the agent has the gate's `Build-Content` verb build the content plugin and the tables on the box, then puts the build on a draft Release for the merge release. See "The content build" below. |
| Release news | After a Deployment goes in, the agent leaves its Release's notes for the bot, which posts them once (#5187). See "Release news" below. |
| Restart notices | Before a server build swap stops a server, the agent leaves a notice the bot posts in #announcements (dev's in #staff-updates), counts down in the game, and waits five minutes on main, one on dev (#5784). It says the box's own restart for Windows updates ahead the same way. See "Restart notices" below. |
| Launcher and game files | Not the agent's job: every Release carries them (the signed launcher, the game files and the Velopack packages of both, #5179), attested, and each launcher takes its channel's from GitHub (#5608); the agent logs them as left alone. |
| Bot pass before each dev Deployment | Once `Install-DeployAgent` has set up its task, every Deployment waits on a bot pass on a throwaway copy of dev with the new gamemode (#5196, below). A FAIL fails the Deployment and dev keeps what it runs. A deploy by tag (the gate's `Deploy-Release`, a rollback) does not wait on one. |
| Bot pass before a Release is published | A merge's Release that changes a part dev runs is tried the same way while it is still a draft, by a Deployment to **Trial** (#10109). merge-release.yml publishes it only on that Deployment's success. See "Tried before it is published" below. |
| Steps after a deploy | Run by the agent (#5186), once each, after a Deployment of the Release carrying them succeeds: a pull request's file under `deploy/after/` names gate verbs to run and checks for a person in the game, instead of a run note. See "Steps after a deploy" below. merge-release.yml puts them in every Release as the part `after`. |
| Parity check after a dev Deployment | Run by the agent (#5180): once a dev Deployment is in, it asks the gate for `Check-ProdParity` and keeps one issue labelled `parity` that lists every row to review: opened when there is none, put right when the rows change, closed when none is left. It never puts anything back by itself and never changes how the Deployment went. See "After a dev Deployment" below. |

The old way keeps working beside the agent until the agent has proved itself
on dev. Both take the server folders' turn (#3247), so they never put files
in at the same time, and the agent's put-back folder has the same shape as
Deploy-DevGamemode's, so `Deploy-DevGamemode.ps1 -PutBack` puts back what
the agent put in.

## A changed plugin

A collection revision can change a plugin without changing its name, size
or position in the load order. On Dev and on an approved Main promotion,
the agent compares the installed collection plugins with the SHA-256 hashes
recorded at the Release commit. It stages changed files from that revision's
store. If the store is missing a replacement or its hash differs, the agent
stops before touching the running server.

On Dev the bot pass runs against the staged plugins. Both servers install
them with the Release in one restart and restore the previous files if the
Release fails to load. One of the game's own files, by the Release
commit's `records/skyrim-files.json`, is in no collection store though the
record lists it, so it is left, and the log says so. A deploy by tag
(`Deploy-Release`) takes the same path with the older Release's records and
its revision's store. So does a draft's trial ("Tried before it is published"):
its copy of dev gets the changed plugins too, and a store that cannot give one
fails the trial, so that Release is not published.

Until 27 Dec 2026 a changed plugin went in after the Deployment, by the gate's
`Deploy-DevGamemode -LoadOrder -FromRecord -OrderOnly` (#6166), with no bot
pass on it.

## After a dev Deployment

The parity check runs through the deploy gate once the service has put a dev
Deployment in. The gate runs main's own scripts with the verbs main's
`verbs.json` allows, one verb at a time, so the agent can ask for nothing a
person at Box-Run could not, and a verb already running is waited for by the
connect rather than tried again. Only the service takes this step: a deploy by
tag can itself be running inside a gate verb, and would then wait on itself.

**The parity check.** After the status is set, the agent asks the gate for
`Check-ProdParity`, reads each `REVIEW` row and keeps one open issue labelled
`parity`, "The box is not as records/prod-parity.json says", listing them. It
opens it when there is none, puts its list right when the rows changed, and
closes it with a "Box step output:" comment when no row is left. Until
23 Dec 2026 each row got an issue of its own, which nothing closed. The token for this
is minted apart from the service's own, asking only **Issues: write**, so an
App without it costs only the filing: the log says the rows were not filed
and the Deployment stays a success. Addresses are taken out of every gate
line before it reaches the deploy log, which the resources port serves.

## Deploying a Release by its tag, and rolling back

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Deploy-Release -Tag build-20261101.12'
```

That is the gate verb for
[Deploy-Release.ps1](../scripts/deploy/Deploy-Release.ps1). It runs
`thornswood-agent.exe deploy --environment dev --tag <tag>` on the box, which
makes a Deployment of the tag to the environment (Dev, Site or Discord bot),
does steps 3 to 7 below, and says how it went on that Deployment with the
log beside it, and prints the address of the log. The tags are on the
repository's Releases page as `build-<date>.<n>`. To roll dev back, deploy the tag before the one that
is on it now; the box's deploy record says which one that is
(`http://play.thornswood.net:7788/thornswood-deploy.json`).

Launchers (#6210), the News tab, the site's setup download (#8474) and
promote-main.yml all read what an environment runs from its Deployments, so
a deploy that told GitHub nothing left them naming the Release before it
(#8475). The Deployment it makes is shaped like merge-release.yml's (task
deploy, no commit statuses waited on, the site and the bot production) and
its payload carries `"by": "tag"` beside the Release. The service never
applies one: the verb is applying it, and says in progress, then success or
failure with the log. When GitHub makes no Deployment, nothing is applied.
A success marks the Deployments before it inactive, as a merge release's
does, and starts the same workflows a merge release's success does: Close
shipped issues, After deploy (no steps run by tag, so it finds none) and,
for Dev, Promote what Dev runs, which starts nothing for a build already
promoted or older than main. A deploy by tag asks the App for
**Deployments: write** and **Contents: read**, the service's own.

## How a change reaches dev

1. A pull request that changes `game/`, `launcher/`, the bot pass or a
   record (`records/server-build.json` is an engine pin) merges to main.
2. [merge-release.yml](../.github/workflows/merge-release.yml) runs on
   GitHub's Windows runner in the `release` environment (main only). It
   builds or carries the signed launcher, builds the game files over dev's
   last release (Build-GameFiles.ps1), fetches CI's build of the pin, held to the records
   (Get-EngineArtifact.ps1, the server zip ServerArtifact.ps1 makes),
   stamps the gamemode (`thornswood-build.json`, BuildStamp.ps1), writes a
   manifest listing the gamemode, its stamp, the server zip and the record
   inside it, each with its sha256
   ([New-SignedManifest.ps1](../scripts/release/New-SignedManifest.ps1)),
   makes a catalog over the manifest and signs it with ThornswoodRelease
   ([Sign-OnRunner.ps1](../scripts/release/Sign-OnRunner.ps1)), then
   puts every file on a draft Release `build-1.3.<n>` and has the agent try
   that draft on a copy of dev
   ([Tried before it is published](#tried-before-it-is-published)). Only
   then does it publish the draft (Releases here are immutable once
   published) and make a Deployment to the environment **Dev** naming it. A
   merge that changed none of the parts publishes nothing; the workflow's
   header says how a change is told.
3. Within a minute the agent sees the Deployment, marks it in progress, and
   downloads `manifest.json` and `manifest.cat`. The catalog has to pass
   `launcher\app\Signature.cs`, the same check every installed launcher
   holds an update to, and `Test-FileCatalog` has to say it covers the
   manifest. Then each file is downloaded and held to the manifest's size
   and sha256, and the manifest's commit has to be the Deployment's commit.
   The server zip is downloaded only when dev runs another server build than
   the Release's record names (read from dev's `server-build.json`, each CR
   LF read as LF, the way the deploy scripts compare records); then the
   steps are the ones under "A new server build" instead of 4 to 6.
4. The agent takes the server folders' turn, keeps the running
   `gamemode.js`, `thornswood-build.json`, `server-settings.json`, the
   deploy record and the `gamemode-tables` folder in `.prev-<stamp>`, and
   moves the new tables folder, then the new stamp, then the new gamemode in,
   one rename each. The tables are the files game/gamemode-tables/<NAME>.json
   the gamemode reads as it loads (#5191), carried in the Release as
   `gamemode-tables.zip` and held to the manifest like the other files; a
   Release without that zip leaves the folder as it is.
5. `server.log` has to say the new gamemode's git blob loaded, and the git
   tree id of its tables folder too when that gamemode reads tables (it
   carries the line that logs them; one from before #5191 does not, whatever
   folder is beside it) (the reload Reload.ps1 uses, #3196), and then the
   health address has to answer.
6. If either does not happen, the old files go back, the tables folder first
   so the reload the old gamemode.js starts reads the old tables, and the
   old gamemode has to load again. The Deployment says **failure** and that
   the previous gamemode is back. If even that does not take, it says
   **error**. On Dev the agent retries later
   ([A swap that did not end](#a-swap-that-did-not-end)).
7. On success the agent writes the deploy record
   (`thornswood-deploy.json`, the same shape the deploy scripts write), and
   the Deployment says **success**. A success marks the Deployment before it
   inactive.

Each game server keeps its ten newest Deployment logs in its data folder
as `deploy-<id>.log` (`deploy-<tag>-<stamp>.log` for a deploy by tag).
On Dev the status links to the log at
`http://play.thornswood.net:7788/deploy-<id>.log`. That folder is served to
anybody, so the log holds the agent's own lines and none of the game
server's (#5268): what `server.log` said while a gamemode loaded or before
a start failed carries Discord ids, character and game data, and
addresses. The agent keeps those lines in the server's `private` folder,
beside `door.log`, as `deploy-<id>.server.log`, the newest ten, and the
Deployment's log says how many lines there were and that they are there.
Nothing serves that folder; `Get-Logs.ps1` brings both files down through
the gate.

## Steps after a deploy

A pull request whose change needs something done once it is deployed puts a
file under [deploy/after/](../deploy/after/README.md), which says its shape.
The signed Release carries every such file and the gate's own
`scripts/vps/gate/verbs.json` as its part `after` (merge-release.yml; a new
or changed step file is a change that gets a Release and a Deployment of its
own, and verbs.json alone is not). After a Deployment of it
succeeds (never after a failed one, a deploy by tag or a rollback), the agent:

1. holds each file to the rules (`AfterDeploy.cs`, the same code
   `thornswood-agent steps` runs in the pull request's Tree checks, so a
   file that breaks one never merges): a `run` step's verb has
   to be one `verbs.json` lets run after a deploy to that environment (its
   `afterDeploy` list). That list comes from the signed Release, never from
   `agent.json` on the box, so nobody widens what the LocalSystem agent runs
   by editing a file there. A file that breaks a rule is said in the log, and
   the rest run.
2. runs each `run` step it has not run on that environment, in file name
   order, once the Release is wholly in (on dev, after the load order move
   below), through the same gate client as the load order and the parity
   check (`Gate.cs`, the broker's pipe), so the gate holds the line to its
   own rules again and runs main as it is then. It waits up to 30 minutes
   for the gate's turn; a step the gate never took is not started and runs
   with the next Deployment.
3. writes each step down in `state\after-<environment>.json` as started
   before it starts and as ended when it ends. A step the agent was stopped
   in the middle of is never run again: it is said as cut short.
4. lists each `inGame` step, which `.github/workflows/after-deploy.yml`
   files as an issue labelled `check: in game` when the Deployment succeeds.

Every step's lines go in the Deployment's log, and what became of each in
`deploy-<id>.after.json` beside it (`http://play.thornswood.net:7788/`), which
after-deploy.yml reads: it files the in-game checks and says a failed or cut
short step on that step's issue, with words from the commit's own step
files, never from the box's file. A failed step leads the Deployment's
description ("after-deploy FAILED for #<issue>"); the deploy itself stays in,
since the step ran after it.

## A new server build

When dev runs another server build than the Release records, the agent puts
the build and the gamemode in together, the way Swap.ps1 swaps a server:

1. The stage, while dev still runs: every fork file out of the zip into
   `.agent-stage-<stamp>`, held to the record by sha256 and commit
   (ServerBuild.ps1's rules, ported to `ServerBuild.cs`), the zip's own
   record the one the signed manifest names, and the new engine one that
   says how a gamemode load went (#3196). A refusal here touches nothing.
2. The server folders' turn (#3247), and a hold on the task `Thornswood Dev
   Server` in `C:\Thornswood-Watch\holds` (#5155, the file ServerHold.ps1
   writes), so neither the nightly backup nor the watchdog steps in.
3. The restart is said before it happens (#5784): the agent leaves
   `C:\Thornswood-Deploys\for-bot\restart-<environment>.json` ("coming",
   the time the server goes down and why), which the bot posts, and drops a
   notice countdown into the game (`restart.json`, mode `notice`: nobody is
   put out). Then it waits out the lead, `announceSeconds` in agent.json: 300
   for main, 60 for dev, never under 60. When either cannot be said the swap
   is refused and nothing has stopped. On 11 Nov 2026 build-1.3.20 swapped
   the live server at 11:12 AM with neither.
4. The stop: the process holding the server's own UDP port and nothing else, waited
   for until it has exited, and a `restart.json` it never read removed.
5. One rename per file. What each replaces goes to `.prev-<stamp>`, and so
   does any fork file the new record does not list, so the folder holds one
   build. The `gamemode-tables` folder, when the Release carries it, goes
   aside and in whole, and step 6 waits for its tree id as well.
   When the new order puts a plugin into `forgetPlugins` for the first time
   and its row in `records/collection-dropped.json` has `becomes` (an item
   of that plugin for an item of one kept, #9569), the saves are swapped
   here, with the server stopped and the new settings in: the gate's
   `Swap-ForgottenForms` rewrites every such item in the world and the
   gamemode's registers, count for count. Before a Main save conversion the
   agent must secure the watchdog hold or it leaves Main running unchanged.
   The conversion itself refuses to write if it cannot list the UDP ports or
   finds the game port occupied. This step goes away once Dev and Main have
   converted revision 7's Glacier Water. If the gate refuses the
   request or confirms the run failed, the old files go back (step 7).
   Without a final answer, the server stays stopped
   ([A swap that did not end](#a-swap-that-did-not-end)).
6. The start, then both ports from the box (UDP, and the resources port
   taking a connection) within 170 seconds (ServerReadyWait.ps1's wait),
   then `server.log` saying the new gamemode's git blob loaded, then the
   health address.
7. If any of that fails: the stop again, the new files out, the old ones in,
   the old server started and asked the same way. The Deployment says
   **failure** and that the previous server build is back and answering. If
   even that does not take it says **error** and keeps `.prev-<stamp>`.
   On Dev the agent retries later
   ([A swap that did not end](#a-swap-that-did-not-end)).
8. The hold ends unless the gate may still be writing saves. The notice moves to
   "back" (the server answers, on the new build or the old one put back) or
   "down" (it does not), which the bot posts as well.

Anybody on dev is dropped for the minute or two of the restart, as with
Publish-Server. Deploying an older tag by the gate verb swaps its server
build back in the same way.

When several Deployments are waiting, only the newest is applied, and the
older ones are marked inactive. The newest is the state dev should be in, and
putting in the ones before it first would only put in what is about to be
replaced.

### A swap that did not end

Before a reload or a server build swap moves its first file on dev, the agent
writes `.agent-swap.json` in the server's folder: each file and folder it is
about to replace, whether it was there before, and which `.prev-<stamp>`
holds the old one. It removes that note once the server answers on one whole
set of files, the new one or the old one. A note still there means a put-back
that failed or an agent that ended part way (#9605).

The agent finishes from it as it starts, and before the next Release is
tried or goes in: the server stopped, every old file back in its place, and
the old server started and asked the same way. The folder itself says how far
the swap got, so this can be cut short and run again. While it cannot be
finished, the next Deployment says **error** and why, and nothing goes in. A
`.prev-` or `.undone-` folder with a later stamp means somebody put files in
by hand since, and then the note is dropped and those files stay.

The one-time swap of items in the saves (step 5) is the gate's run and goes
on when the agent ends, so the note also says that it was asked for, until
the gate has answered. With no answer, nothing is put back and the server
stays stopped, the watchdog held back for up to two hours, until the gate's
own record (`C:\Thornswood-Gate\log\gate.log`) says that run has ended or
never began. When the record does not say, the next Deployment says so.
If it never will, because the gate itself ended during the run, a put-back by
hand (`Deploy-DevGamemode.ps1 -PutBack` or `Publish-Server -PutBack`) is the
way out: the agent then drops the note and leaves those files as they are.

On both servers the agent renews the two-hour watchdog hold when it asks
the gate, while it waits, and when the gate begins. It renews every half
hour even if the gate is silent.

Before a Main conversion, let the gate take the new verb list and scripts
from main, then update the agent. The agent includes the approved Deployment
number in the swap request. An older gate refuses the extra argument. An
older agent sends no number, so the new script refuses before writing.
Dev and the read-only `-Look` check need no number.

The Main writer matches that number to both `working-main.json` and the
watchdog hold before changing a file or sending a batch to MongoDB.
It requires 15 minutes left, enough for the ten-minute gate run and
one watchdog check. Exit 75 means the writer could no longer confirm
the hold or the result. Check both the world and the registers.
An operator's hold keeps Main stopped without letting an old writer resume.

Main has no automatic recovery note. Only Patrick can approve a restart.
If the agent cannot write the hold, it never requests the conversion. If
the connection breaks or the conversion times out, the Deployment reports
**error**.
The agent leaves Main stopped, keeps the new files and the previous copy,
and tries to hold Main for a two-hour check. That hold allows no more writes.
The agent leaves another owner's hold alone. A failed renewal needs
immediate attention. Another Deployment cannot replace this hold while it is active.
The watchdog moves a hold that looks expired to a temporary `.checking`
file. It reads the expiry again and puts any renewed hold back. Main stays
stopped while the watchdog checks it. A later watchdog run recovers a hold
left in that file after an interruption.
**The watchdog starts Main when the hold expires.** Check the deadline in
box time with `scripts\vps\Hold-Server.ps1 -List`. If the check will take
longer, renew with `-Service game -Minutes 120 -Why "the gate may still be swapping items in the saves"`
and check the deadline again. Keep that exact reason so the next Deployment
recognises the hold.

Match the Main swap's run ID to the gate log and its output. Look for
`END 0` and `SWAP DONE on main`. A lost connection or timeout leaves the
outcome unknown. Confirm the writer has stopped and resolve the conversion
before clearing the hold, restoring files or restarting. A retry with the
new load order in place can skip the one-time conversion.

## The bot pass before each dev Deployment

Issue #5196. Between holding the Release to its signature (step 3 above)
and putting the gamemode in (step 4), the agent checks the new gamemode on
a copy of dev that nobody plays on:

1. It takes the server folders' turn and makes the copy in
   `C:\Thornswood-BotPass\run\server`: dev's engine (`dist_back`,
   `scam_native.node`, `package.json`, any DLL beside it), the Release's
   `gamemode.js` and stamp, the `gamemode-tables` folder the gamemode reads
   (the Release's `gamemode-tables.zip`, or dev's own folder when the
   Release carries none, #5191), and dev's data folder without its plugins and
   archives. Those are read where the bot pass keeps them,
   `C:\Thornswood-BotPass\plugins`, copied from dev's only when one
   changes, by their full paths. Of dev's `private` folder only the
   merchant ledger and its first-start mark go in (`merchant-ledger.json`
   and `merchant-ledger.initialized`, copies), so the gamemode's NPC
   runtime starts as it does on dev; without them it stands up no NPC
   ("Saved merchant ledger or initialization evidence is missing", as the
   load copy found, #5557). Dev's world, the rest of its `private` folder
   (the door, the join pass key and the registers), its logs and deploy
   records never go in. The world starts empty.
2. The copy's settings are dev's with what reaches outside taken out
   (`discordAuth`, `metricsAuth`, `masterKey`, `additionalServerSettings`):
   no master server, offline login, no join pass hold, a password of its
   own, the name with " (bot pass)" on the end, and a game port from 7900
   that no server's settings name and nothing holds now, with its
   resources port beside it and a voice port above.
3. It starts the task **Thornswood Bot Pass**, which runs
   [Bot-Pass.js](../scripts/bot/Bot-Pass.js) from the same Release. The
   task runs as LOCAL SERVICE, Limited, with a SID of its own and rights in
   `C:\Thornswood-BotPass` only, the way the game servers run
   (ServiceAccount.ps1). It is registered at priority 4, so its disk and
   memory priority are normal, and Bot-Pass.js lowers its own processor
   priority to below normal, which the copy and its voice service take on.
   Until #10762 it was at 7, where Windows holds the disk back too, and a
   content build beside it could keep the copy's saves past their deadline.
   The agent never runs node or loads the engine itself; it reads the result
   the task writes.
4. Bot-Pass.js starts a copy of the voice service in `run\voice` on the
   copy's voice port (the Release's own `voice-server.js` and
   `headlines.js`, which the bot part carries), with a site of its own on
   loopback that owns the bot's profile for its one ticket, and gives the
   copy a join pass key of its own in its empty private folder. Then it
   starts the copy, waits for it to say this gamemode loaded, and has a bot
   log in the way the game does as a profile nobody has. It checks, a line
   each: **loads**, **login**, **relay** (the bot joins the voice service
   with a join token from its `/token`, the way the game's chat page does,
   and the gamemode takes the join pass it sends over it), **new** (the
   character comes with the race menu open and creation already open, at
   the face), **face** (a face is sent and creation moves on to choosing a
   home), **home** (a home picked over the relay, as creation picks one,
   ends creation, and the welcome comes back over the relay), **needs**
   (`/needs` over the relay is answered with the needs line), **claim**
   (the bot presses E on Whiterun Stables' door near the start spot, the
   door offers Claim and takes it inside, and Claim over the relay is
   answered, puts the deed in its pack and the claim in the copy's
   `private\property.json`), **keys** (the master key came with the deed,
   and Lock at the door's inside half is answered, written to the register
   and turns the door's offer to Unlock), **stations** (Alvor's forge in
   Riverwood is shut to the bot with no trade, and says why over the relay;
   once it picks Smith, Platewright and is handed a hammer, the forge
   opens), **merchants** (the bot goes into Dead Man's Drink in Falkreath,
   the engine sends it Valga Vinicia, a guild trader the NPC runtime keeps,
   and pressing E beside her opens her trade, said over the relay; this
   needs the merchant ledger the agent copies in, and a FAIL carries the
   server's lines about its NPCs and traders), **jail** (the bot is a Guard of Falkreath: the copy's door has
   no site, so the pass writes the role into the copy's own
   `private\allowed.json` the way the site's answer lands, and the bot
   takes the office over the relay as Hold it here does; it goes through
   Falkreath Barracks down into the jail, the cell door offers it the
   cell's lock, and Unlock, Lock and Unlock again are each followed by the
   line at the door, with `private\law.json` saying so once that line is
   there; Windows refuses to replace a file somebody has open, so it is not
   read before, #10942), **saved** (the copy is stopped, and the world on
   disk then holds the character by name), **restart**
   (the copy is started again and loads again), **loads
   back** (a second bot logs in as the same profile and gets the same
   character, where it was saved, with no race menu), **kept** (still
   in the jail, the cell door offers it Lock, so the office and the cell as
   the guard left it came back rather than as the game ships it; it walks
   out of the barracks and the stables' door still offers it Unlock, so the
   claim and its lock came back with the restart) and **towns** (a new
   character is made for each of the other eight towns, by its door in the
   creation cellar, and starts there: the engine sends it to that town's
   start spot and loads the cells around it with their scripts, and
   `/needs` is answered from there. A server that ends there is named with
   the town, #10230). A FAIL at new, face,
   home, saved or towns ends with what the gamemode's creation said about the bot,
   one at claim, keys, jail or kept with the property block's last lines, one
   at stations with the character block's,
   and one at relay with what the gamemode said of the pass and the voice
   service's last lines (its log is `run\voice\bot-pass-voice.log`).
5. Every line goes in the Deployment's log. All PASS and the gamemode goes
   in as below. One FAIL, a pass that does not end within 30 minutes
   (`botPassSeconds`), or no result, and the Deployment says **failure**
   with the step and why, and dev is not touched. The copy is left until the
   next pass, with its own server log at
   `C:\Thornswood-BotPass\run\server\bot-pass-server.log`;
   `Install-DeployAgent -Status` prints the last pass.
6. A pass that writes no result says where it got to, in the Deployment's
   log and in `-Status`: what Task Scheduler says of the task at the limit,
   the pass's own last lines (`run\bot-pass.log`, which Bot-Pass.js writes
   with the time as each step starts and ends, since the task keeps no
   output and result.json is written only at the end), with addresses taken
   out, and the copy's server's last lines, which go into the Deployment's
   `deploy-<id>.server.log` with the rest of what a server said (above), the
   Deployment's log saying they are there. Deployment 7480554210 ran
   out at 30 minutes and said nothing more, which is why. The task takes one
   run at a time and Task Scheduler ignores a start while one runs
   (`IgnoreNew`), so a pass is not started while the task is still running:
   the Deployment fails saying so, rather than waiting on the older run as
   if it were its own. A pass has ended when Task Scheduler shows a run
   newer than the one it showed before the start and the task is not
   running: its own record against its own record. Set against the agent's
   clock it never held, since Task Scheduler writes a run down 13 to 15 s
   before the agent's reading of the time just before it starts it, and
   every pass was waited on for the whole 30 minutes (#5380).
7. No pass's logs are lost to the next one. Before a pass empties the run
   folder, the agent copies the last pass's `bot-pass.log`,
   `bot-pass-server.log` and `result.json` to
   `C:\Thornswood-BotPass\passes\<when it last wrote>-<its Deployment>`
   (`run\pass.txt` names the Deployment; a pass from an agent before that is
   kept as `unnamed`). The newest 30 stay, and of a log past 8 MiB its end.
   `Install-DeployAgent -Status` lists them and `-Status -KeptPass <name>` prints
   one.

### Tried before it is published

Issue #10109. Until 23 Dec 2026 the pass above was the first time any server
ran with a new Release, and it came once the Release was out: build-1.3.273's
server ended before its gamemode loaded, dev refused it, and by then the
Release was published for good and the site and the Discord bot had taken it.
So a merge's Release is tried first:

- `merge-release.yml` puts the whole signed Release on a draft and makes a
  Deployment to **Trial** that names it by its tag and the draft's id. A
  merge that changed only the site or the bot has nothing to try.
- The agent answers it in dev's own turn, before dev's Deployments. It reads
  the draft with the token the content build's drafts are put up with, since
  GitHub shows a draft only to a token that may write Contents, holds it to
  its signature, manifest and commit as it does any Release, and plays the
  bot pass above on a copy of dev made for it. Nothing goes in, whatever the
  pass says. A draft can only be tried: whatever goes on a server is read by
  its tag, which a draft does not have.
- On success the workflow makes the tag, publishes that same draft and asks
  Dev for it. Anything else fails the run with the agent's own words, and the
  draft is deleted: no tag, no Release, no Deployment to anywhere.
- A box with no bot pass set up answers a trial with a failure, so with
  `-NoBotPass` no merge's Release that changes dev goes out.

**A pass is not played twice.** The Deployment to Dev comes a minute or two
after the trial. The agent makes its copy again, and when that copy is the one
that passed, file for file by sha256 (the engine, the gamemode and its tables,
the settings, the data folder, every plugin and archive, and the bot), it
takes that pass's answer and puts the Release in. When any file is another,
because dev was changed in between or this is another Release, the log names
the files that differ and the pass is played. Left out of that comparison are
the copy's own ports and password, dev's merchant ledger, and what a running
server writes in its data folder (who is on, for one). What last passed is
kept in `C:\Thornswood-Agent\state\bot-pass-passed-dev.json`, where the bot
pass's own task cannot write.

### The bot the pass runs

The bot pass rides in the gamemode Release as a part of its own, `bot`
(merge-release.yml, `New-SignedManifest.ps1 -BotFiles`), so the bot that
checks a gamemode comes from the same commit and is signed with it. A change
to the bot alone makes a Release too. The agent puts that part into the
copy's `bot` folder whole, every file the signed manifest lists, and needs
only `Bot-Pass.js` among them, the file the task runs; a part without it
fails the Deployment. So a file the bot comes to carry (its relay client and
the voice service it joins, #5196) needs no change to the agent.

Setting it up is part of `Install-DeployAgent`, once dev's engine has the
bot client (`createBotClient`, skymp fork #137; the install checks and
says so). The fail-safe on what no service may read comes first, the task is registered on LOCAL SERVICE and
given its folder, and only then does `agent.json` name the folder
(`botPassRoot`). It is never put on SYSTEM: when any of that cannot be
done, the install says `BOT PASS NOT SET UP` and why, and Deployments go in
without a pass, each log saying so.
`pwsh scripts/vps/Box-Run.ps1 -Line 'Install-DeployAgent -NoBotPass'` takes
it off.

The bot reaches the world's commands through the relay client
([relay.js](../scripts/bot/relay.js)), so each system that answers over the
relay (stations, claims and keys, merchants, the jail) can be a line of its
own in the pass; home and needs are the first two.

## The site, the Discord bot and voice

Each is one zip on the Release, made by
[App-Part.ps1](../scripts/release/App-Part.ps1) the same way every time, so
the same files give the same bytes and a merge that does not touch one does
not count as a change to it. The agent (`tools/DeployAgent/App.cs`) puts one
in with the same halves as Swap.ps1's service swap:

1. The zip is opened into `<root>\.agent-stage-<stamp>` while the app runs.
   Every entry has to be a plain path to one of the files a Release may carry
   (the site: `server.js`, `lib\*`, `public\*`, `data\site\*`; the bot: its code and
   `assets\*`, never anything `Get-ThornswoodBotOwned` names; voice:
   `voice-server.js`, `headlines.js`, `server-log.js`). Only the files that
   differ are kept, the programs are parsed and the JSON read. A bot whose
   `requirements.txt` changed gets its libraries installed into the stage,
   held to their hashes. A refusal here touches nothing.
2. Under a hold (#5155) the app is stopped and waited for, each new file is
   moved in, and what it replaces goes to `<root>\.prev-<stamp>`, so
   `Deploy-Docs.ps1 -PutBack`, `Install-Bot.ps1 -PutBack` and
   `Install-Voice.ps1 -PutBack` put back what the agent put in. The site's
   public files the Release no longer has, and anything in the bot's folder
   that is not the bot's own, go aside too.
3. It is started and has to answer: the site's front page under 500, the bot
   saying in its log that it is watching its server, and voice's `/health`,
   asked on the box, naming the `BUILD` of the `voice-server.js` in its
   folder, so an old copy still on the port is not taken for the new one.
4. When it does not, everything goes back and it is started on the old files.

Voice goes in with its server's Deployment, after the bot pass and before
the gamemode, and a voice that does not answer fails the Deployment with the
gamemode untouched: dev voice (`C:\Thornswood-Voice-Dev`, port 7789) with
dev's, live voice (`C:\Thornswood-Voice`, port 7778) with main's (#5610).
Every Release carries the voice zip whether or not voice changed, so the
Release a promotion picks puts its own voice on live even when the voice
change came in an earlier dev Release. `Install-DeployAgent` names each one
only where its full install has set it up (the task `Thornswood Docs`, the
service `ThornswoodBot`, the task `Thornswood Dev Voice`, and the task
`Thornswood Voice` while main is named). The site's and the bot's
Deployment logs go in the dev server's data folder beside dev's. The gate's
`Deploy-Release -Environment site` or `discord` rolls either back by tag.

Once `agent.json` names the site, `Deploy-Docs.ps1` sends neither the app
nor the public pages and refuses `-Site`: two senders of the same files
would each put back what the other put in. It still sends the documents,
the boards and the password, sets up the task, and sends the app on a new
box before the agent has the site.

## The content build

Nothing generated is committed (Patrick's B on #5191, 1 Nov 2026): the
content plugin, the Last plugin's recipe and every table read out of the
load order are built where the whole load order is, on the box. The merge
release runs on GitHub, which has no game data, so it takes them from a
**draft Release** on this repository (Patrick's B on q-5191-box-build-upload,
12 Nov 2026).

- A build is named by its inputs: the server it is built against and the git
  blob id of every file the chain reads (`scripts/mods/ContentPaths.ps1`).
  Its draft is `content-<server>-<key>`, with `content.zip` (every file at
  its repository path) and `content-build.json` (the commit, the key and
  each file's sha256).
- A Deployment to **Content** carries `{"content": "<key>", "server": "dev"}`.
  The agent asks the gate for `Build-Content -Server dev`, which builds main
  as it is, or takes the kept build with the same inputs, the merge queue's
  included ("A merge the queue holds", below). It holds the kept
  build in `C:\Thornswood-ContentBuilds\<server>\<key>` to its
  `build.json`, zips it the same way every time, and puts it up. A draft
  already up whole is left as it is, and one cut short is taken down and
  made again.
- Uploads get 100 seconds to connect and write the first block. Each
  completed write gives the next block or the final reply another 100
  seconds. A moving upload can therefore take longer than 100 seconds.
  The deployment log names each asset and its size. A stall reports how
  many bytes the agent wrote, which does not prove GitHub accepted them.
  A metadata request still has a single 100-second deadline. On timeout
  the log gives its HTTP method and path without query parameters.
- When main moved past the Deployment's commit, the build is of main's
  newest, and its draft is named by what was built; the status says so.
- The newest 16 drafts of each server are kept.
- The status is success, failure (the build stopped, or is not what its
  `build.json` says) or error (the gate never took the line, or GitHub
  refused the upload). A single look (`once`) leaves these Deployments to
  the service, which is the one with the gate.
- Everything a build printed is kept as `deploy-<id>.log`, by its
  Deployment's id, in `C:\Thornswood-Agent\logs`, the newest 100 (#9705). A
  status holds 140 characters, so a failure's gives the start of the reason
  and ends with the read that brings the rest:
  `pwsh scripts/vps/Box-Run.ps1 -Line 'Get-Logs -Deployment <id>'`. Only
  SYSTEM and Administrators read that folder and nothing serves it, so the
  status has no log link: a queued merge's tools print what an unmerged
  commit has them print.

The draft is written with a token of its own that asks only for **Contents:
write**, minted only where `agent.json` names `content`. The installer names
it where the gate's task is set up.

Once the merge release finds the build, it runs the **content checks** over
it before anything carries it (#5191, stage 4): every gate harness main's
nightly map says a new build can affect (`Run-Gate.ps1 -Pick -Content`), in
shares on Windows and Linux. A red one stops the release, and the build is
kept as the artifact `content-dev` only after they pass. Every other run of
the harnesses (a pull request's gate, the nightly, the named harnesses, the
gate map's trace, the load test, a developer's clone) lays that artifact
over its checkout first (`Get-ContentBuild.ps1 -Newest`). A workflow lays it
with `.github/actions/lay-content`, where GitHub's own download step takes
it, never with the script's own download (#6359). A pull request
whose content inputs are not that build's leaves out the content checks that
read an input it changed, since they would hold its new sources to the old
tables; the merge queue's run of that pull request runs them over the box's
build of the merge itself (A merge the queue holds, below).

### A merge the queue holds

Patrick's A on #6879 (26 Nov 2026): a merge is built on the box while the
merge queue holds it, so its content checks run before it lands, and a red
one drops it from the queue.

- The ask is a Deployment to **Content** like main's, with the queued commit
  beside the key: `{"content": "<key>", "server": "dev", "queued": "<commit>"}`.
  The agent asks the gate for `Build-Content -Server dev -Queued <commit>`.
- The verb builds that commit only when it is the head of one of the
  queue's `gh-readonly-queue/main/` branches on GitHub. It lays the commit
  out in a worktree of the gate's checkout and runs main's own scripts over
  it, never the commit's.
- An ask for a commit the queue no longer holds is never sent to the gate.
  Each pass the agent reads the queue's branches once, when an unanswered
  queued ask is left, and marks every such ask inactive at once, unbuilt
  (#10713): answered one a pass, five of them cost five minutes while a
  release waited.
- Every tool of the commit, and Make-LastPlugin.py before each one, runs on
  the box as its limited account, never as its administrator: a one-shot
  task as `NT AUTHORITY\LOCAL SERVICE`, limited, with a SID of its own
  (`NT TASK\Thornswood Limited Build`), in a job that ends whatever it
  starts. One limited run at a time holds that task, on a box-wide lock;
  another waits for it to end. It may read the game data and change only
  its run's folder. The
  services' fail-safe runs first and stops the run when this account could
  read a place no service may read, the gate's folder among them
  (`scripts/mods/OnBox.ps1`, THE LIMITED RUN).
- The build is kept apart, in `C:\Thornswood-ContentBuilds\queue-<server>\<key>`,
  and goes on a draft of its own, `content-queue-<server>-<key>`, the
  newest 8 kept. Two merges with the same inputs share one build: the box
  answers the second ask with the build it keeps for that key, whose record
  names the first merge, and the agent holds it to the key alone (#9629).
  The merge release ignores the success of a queued ask, and never reads
  this draft.
- Before putting up the build, the agent checks again that a branch under
  `gh-readonly-queue/main/` points to the exact merge the queue asked for.
  The draft targets that merge even when the build came from an earlier one.
  If the queue let go of the merge, the Deployment ends `inactive` and the
  box keeps the build. A 403 creating the draft stays in the log. It ends
  the Deployment in error unless a fresh check confirms the merge left
  the queue. No other upload error gets that exception (#10693).
- Once the merge is on main, its release takes that build when the key is the
  same (Patrick's A on #7624, 27 Dec 2026). The release asks for main's
  build as ever, and `Build-Content -Server dev`, finding none kept for main,
  copies the queue's finished build of that key to
  `C:\Thornswood-ContentBuilds\dev\<key>` and builds nothing. Every file is
  held to the sha256 its `build.json` names, before the copy and after it. A
  build of another key, one not finished, or one with a file missing or
  changed is not taken, and main's is built as before. The agent puts it on
  main's own draft, and the content checks run over it as over any build.
  Its `build.json` names main's commit as `commit`, the queued merge it was
  built from as `queuedCommit`, and keeps `queued`, `limited` and the time
  it was `built`, which is before the merge landed. The gate runs one build
  at a time, so no queued build is removed while it is copied, and once it is
  copied the queue's draft and folder can go. The live server's builds and a
  hotfix's are made as they were. A `-Limited` measurement is not held to a
  build taken this way, since the limited account made both, and says so.
- Each queued ask is built, oldest first, since each merge group waits on
  its own commit. The newest ask for main still stands for every older ask
  for main, and takes the place in the line of the oldest of them, so more
  merges never put a release's build off behind the queue's. Once main is
  built, its next ask starts at the end of the line.
- `.github/workflows/queue-content.yml` makes the ask. It starts when the
  merge queue's run of build-pr.yml does, runs main's workflow and main's
  scripts (a merge group's own run holds no token that may make a
  Deployment or list a draft), and reads the merge only as data: a draft of
  the merge's content key already there, main's or the queue's, is taken as
  it is, and otherwise it asks (`Get-ContentBuild.ps1 -Queued -Ask`), waits
  for the agent's status (`Wait-Deployment.ps1`) and takes the queue's
  draft. It keeps the two files as the artifact
  `content-queue-dev-<merge commit>`, or `refused.txt` saying why there is
  no build.
- Every merge the newest kept build is not of waits for its build, also one
  that changes no content input itself (#9629): over an older build the
  gate leaves out each content check that reads an input changed since.
  Such a merge has its base's key, so its build is its base's: the draft is
  there, or the ask is answered with the build the box keeps for that key.
- The merge group's pick lays that artifact over the merge, held to the
  merge's own content key (`.github/actions/lay-content` with `queued`), and
  every content check runs over it: the pick adds each one the change does
  not reach, since git holds nothing the build writes and so shows no change
  in it (#9629). A `refused.txt`, or no artifact
  within 50 minutes, fails the pick, so a merge the box built nothing for
  drops from the queue like one with a red check.
- `Build-Content -Limited` builds main the same way and says whether every
  file is the administrator's build of the same key (MATCHES or DIFFERS):
  how the limited run is measured on the box. The gate runs it as it runs a
  station trial (#7624): at its first turn it lets every content build a
  release or a merge group was waiting for go first, then it runs to its
  end, and builds asked after that wait behind it (#10833).

### What the gate reads of the asks

The gate lets a content build that a release or a merge group waits for go
before a trial, so it has to know which asks have no answer and which merges
the queue holds. It signs in to nothing, and GitHub gives an unsigned box 60
calls an hour, which a trial that waited its turn used up (#10818). So the
service, which is signed in, keeps them in
`C:\Thornswood-Agent\state\content-asks.json`:

- `read`, when the read of GitHub it holds began (UTC), and `everySeconds`,
  how often it is read (`pollSeconds`), so its reader can tell an old one.
- `heads`, the commits of the merge groups the queue holds.
- `asks`, the newest 100 Deployments to Content, newest first, each with its
  `id`, `task`, `payload` and whether it is `answered`.

A loop of its own reads it, from the service's start, so a long build or a
deploy never holds it up. When GitHub does not answer, the file stays as it
was with its own time, and the agent's log says so. The agent is the one that
answers these asks, and it writes each answer in the file before it asks the
gate for the build. Only SYSTEM and Administrators may write in that folder.

### A hotfix's content

A hotfix (#9810) is a commit of the build Main runs plus a fix, on no branch,
so its ask names it: `{"content": "<key>", "server": "dev", "hotfix": true,
"commit": "<commit>"}`. The agent asks the gate for `Build-Content -Server dev
-Hotfix <commit>`. The verb fetches the commit and works it out again from
main's own commits (`scripts/release/HotfixCommit.ps1`); one that holds
anything else is refused before any of it runs. The build is kept apart, in
`C:\Thornswood-ContentBuilds\hotfix-<server>\<key>`, the newest 4, and goes on
the draft `content-hotfix-<server>-<key>`, which only `hotfix.yml` takes. A
fix that changes no content input has the live build's key, and the build
already kept for that is used.

## Release news

Once a Deployment's success is on GitHub, the agent reads its Release again
and writes the tag, name and notes to
`C:\Thornswood-Deploys\for-bot\news-<environment>.json`, a folder only
SYSTEM, Administrators and the bot's account read. The bot
(`watch_release_news` in `bot/bot_news.py`) posts each tag once: a release
the dev server runs in #staff-news, a main release in #updates (#news until
28 Nov 2026), each by its id. A build only the site or the bot runs is
neither server's news; its site and bot changes are said in #updates as Main
Server changes, one post a day in the evening. A dev post has the notes of
every build since the one that server ran before, so a build dev refused is in
the next one, and notes too long for a post go with it as a text file. Main's
post is the update's one note, the Release `main-news-1.3.<n>` that
main-news.yml writes once Main runs the build (#10489), and the bot waits for
it: the number of changes in each area, with every one in the file. What only
staff can use goes to #staff-news instead. One deployed over a day ago is
written down without a post. A rollback by tag is not news and leaves none.

## Restart notices

A server build swap stops the server, so it is said first (#5784, step 3 of
"A new server build"). The bot (`watch_restarts` in `bot/bot_restarts.py`)
reads `restart-<environment>.json` from the same folder every 15 seconds and
posts each restart once ahead: the live server's in #announcements (#updates
until 28 Nov 2026), the channel whose Announcements Pings role promises a ping
for restarts, with that role's
mention; dev's in #staff-updates, by the id in `staff-channel.txt`, with
the same mention for the staff who took the role. The time is Discord's own
timestamp, so each reader sees it in their clock. When the notice moves on
to "back", "down" or "off" (called off before the stop), that is posted
once too. A "coming" whose time is over 15 minutes gone, and an end whose
"coming" never went out, are written down without a post. #announcements is
found as the Information category's `announcements` channel, the place
`bot/Apply-Discord.py` gives it, or by `ANNOUNCEMENTS_CHANNEL_ID`; the bot's log
names the id it found. A gamemode reload is not a restart and says nothing.

The scripts that stop a game server by hand leave the same notice
(`scripts/vps/RestartNotice.ps1`): Request-Restart, and so Deploy-Server and
Deploy-DevGamemode, Swap.ps1's swap block and Restart-Server.

**The box's own restart for Windows updates.** Windows installs updates at
4 AM and restarts the box 15 minutes after an install that needs it
(`scripts/vps/vps-harden.ps1`). On 11 Nov 2026 it did so at 4:20:57 AM and
nobody was told. The time is in the time trigger of the scheduled task
`\Microsoft\Windows\UpdateOrchestrator\Reboot_AC`, which Windows set at
4:05:57 AM that morning (Task Scheduler event 140). The service reads that
trigger every `pollSeconds` (`WindowsRestart.cs`). Once a restart set there is
within 30 minutes, each game server gets a "coming" notice marked `logOut`,
so the bot tells people to log out somewhere safe, and a running server gets
the game's restart countdown. After the box starts again the service says
"back" once a server answers its health address, or "down" when it has not
within 15 minutes. A restart Windows moves or drops, or one whose time goes
by with the box still up, is said "off". A restart already coming for a
server (a swap or a hand restart) is said first, and the Windows one after it.

## Why "Dev"

Until #5179, `release-files.yml` wrote a Deployment to **Dev** or **Main**
with `Record-Deployment.ps1` after each release went out, as a record with a
success straight away, and the agent's Deployments used an environment of
their own, **Dev server**. The merge release now makes the one Deployment to
**Dev**: it says what dev should run, and the agent's status on it says
whether it does. `Record-Deployment.ps1` went in the same pull request. The
old records in **Dev** all carry a success, so the agent never applies them;
the old **Dev server** Deployments are history. **Main** gets the same
Release deployed after Patrick's Approve click (#5181).

## Main

The live server takes a Release dev ran, and only once Patrick approves it
(#5181; Patrick chose A on 31 Oct: a Main environment with him as its only
required reviewer). Nothing is built again: main gets the files dev ran,
byte for byte, held to the same signature.

1. Once the box runs a build Release on Dev,
   [promote-on-dev.yml](../.github/workflows/promote-on-dev.yml) starts the
   promotion on main with the Release's tag. Somebody may start one by hand
   too, to go back to an older build:
   `gh workflow run promote-main.yml --ref main -f tag=build-1.3.<n>`
2. [promote-main.yml](../.github/workflows/promote-main.yml) holds the tag to
   a published build Release with its signed manifest and a Deployment of it
   to **Dev** that ended in success (for a hotfix, one to **Hotfix**, below),
   then waits in the **Main** environment. One waits at a time: a newer
   build's promotion cancels the older one unless Patrick has answered it.
   The issue labelled `notice: main approval` always says which one waits,
   what it changes and where to approve it.
3. Patrick approves it on the run ("Review deployments"). A rejection ends
   it and nothing reaches main.
4. The approved job first puts out main's launcher package, when the
   Release runs with one that is not out yet: the files the merge release
   kept as the GitHub Package `ghcr.io/thornswoodrp/thornswood-launcher-main:<tag>`, each held to the signed record of the
   build that made them, on the Release `main-<tag>`, which main's launchers
   update from and which carries main's download, `Thornswood-Setup.exe`
   (the header of promote-main.yml, "MAIN'S LAUNCHER"). Then it makes a
   Deployment to **Main** naming the Release and its run. The agent holds it to that run before anything is touched: the
   Deployment was made by GitHub Actions; the run is `promote-main.yml` on
   main, started by hand, for that same Release; its wait on Main was approved and not rejected; it
   made no Main Deployment before (`state\main-runs.txt`); and dev applied
   that Release. A Deployment made any other way says why it was not
   applied. GitHub also makes one of its own for the run that waits; it names
   no Release and no run, and the agent writes nothing on it.
5. The agent then puts the Release on `C:\Thornswood-Server` the way it does
   on dev: a reload when the live server runs the server build the Release
   records, otherwise a stop, swap and start under a hold. It refuses a
   folder whose settings do not name the live port, 7777. There is no bot
   pass; the Release passed one on dev, or a hotfix on a copy of this server.

If the agent cannot restore the previous gamemode or server build on Main,
it reports **error**. Main has no automatic retry. The tag after `Tried`
identifies the failed attempt. Run `scripts/vps/Get-Logs.ps1 -Deployment <id>` for
the full tag and both failures. Resolve any startup or health failure first.

To go back, find the last successful **Main** server Deployment and use its
`build-*` tag in a new promotion on `main` (step 1). Patrick must approve
that run. The gate's `Deploy-Release` cannot target Main. Main launchers
keep the newer package.

### A hotfix

A hotfix is the build Main runs plus one fix (#9810,
[Release to main](guide/release-to-main.md#a-hotfix)). Dev never runs it, since
Dev has everything merged since. Before Patrick is asked, the agent tries it
on a copy of the live server instead (his A on q-9810-hotfix-dev, 21 Dec):

- The ask is a Deployment to **Hotfix** naming the Release. The agent watches
  for it once it looks after main and has a bot pass, in a loop of its own, so
  it waits behind nothing but a bot pass already playing.
- It holds the Release to its signature like any other, and to its signed
  manifest's `hotfix`: the build it says it stands on must be the one main
  runs.
- It then plays the bot pass above, in the same folder and task, with the
  copy made from `C:\Thornswood-Server` instead of dev's folder. The live
  server is only read; it keeps running and nothing goes in, whatever the
  pass says.
- The Deployment's status is the answer. A success starts the promotion
  ([promote-on-dev.yml](../.github/workflows/promote-on-dev.yml)), and step 4
  above takes it in the place of dev having run the Release.

[promote-main.yml](../.github/workflows/promote-main.yml) checks the same
again before it asks (`scripts/release/HotfixPromotion.ps1`), and while Main
runs a hotfix it refuses every build made before the fix.

Reading who approved needs Actions: read, which the box admin App holds
(Actions read and write since 30 Oct, #5006). The agent asks for it only
while main is on. Main is turned on by
`Box-Run.ps1 -Line 'Install-DeployAgent -Main'`, once the Main environment
exists with Patrick as its reviewer, and `-NoMain` turns it off.

## What it holds and what it can do

- It runs as **LocalSystem**, the account the deploy gate's broker runs as.
  It replaces files in the dev server's folder, takes the server folders'
  turn, and reads the box admin App's key, which only SYSTEM,
  Administrators and the admin service can read.
- From that key it mints its own GitHub token for each hour, asking only for
  **Deployments: write** and **Contents: read** on this repository, for a
  deploy by tag as well (#8475). The token lives in memory only. The
  repository is the one the box's checkout came from, written into
  `agent.json` by the installer, so nothing names an account and the move to
  an organization (#5184) needs no change here. The App has to hold Deployments first: an owner adds
  **Deployments: Read and write** on the App's permissions page and accepts
  it on the installation. Until then every pass says GitHub gave it no token,
  and nothing is applied. For the parity check's issues it mints a second
  token asking only **Issues: write** (the App holds it), kept apart so the
  service's own token never carries it. For draft Releases it mints a
  third, asking only **Contents: write**, in the same way: the content
  build's, which it puts up (#5191), and a merge's, which it reads to try
  (#10109).
- It asks the deploy gate's broker for two verbs after a dev Deployment
  (above), over the pipe the broker lets SYSTEM open. The broker holds each
  line to main's `verbs.json`, as it does a person's.
- Its folder, `C:\Thornswood-Agent`, takes nothing from `C:\`: SYSTEM and
  Administrators only. `records\runner-isolation.json` keeps every runner
  account out of it.
- It trusts a Release only when the signature passes the launcher's own
  check for the signer `launcher\app\Updater.cs` names. `Signature.cs` is
  compiled into the agent from where it lives in the launcher, so there is
  one copy, and the workflow builds the signer's name in.

## How it updates itself

[deploy-agent.yml](../.github/workflows/deploy-agent.yml) tests the agent on
every pull request that touches it, on Linux and on Windows. On main it builds
the program with the version `1.0.<run>`, signs it, writes and signs its manifest the same way,
and publishes the Release `agent-v<version>`. Every 15 minutes the agent
looks for a newer one among all the `agent-v` tags and fetches its Release by
the tag. It never reads GitHub's list of Releases for this: that list is one
page in GitHub's own order (a Release's date is its commit's), so a new agent
can sit far down it. It holds the new program to its manifest and to its
own signature, renames itself aside (Windows lets a running program be
renamed), moves the new one in, and ends with code 3. The service manager
starts the new program, which removes the old one.

## Putting it on the box

Once, after its first Release is out:

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Install-DeployAgent'
```

That is the gate verb for
[Install-DeployAgent.ps1](../scripts/deploy/Install-DeployAgent.ps1). It
takes the Release of the newest `agent-v` tag, found the same way, holds it to the same checks on the box
before anything is stopped, makes the service `ThornswoodDeployAgent`
(started after boot, started again after an error exit, three times a day at
most), starts it, and prints the agent's own check. To see it afterwards:

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Install-DeployAgent -Status'
```

A service stuck stopping (`StopPending`) makes the install refuse and change
nothing. Agents up to 1.0.21 got there at their first self-update: the work
called `Stop()` from inside itself, and the stop waited for that same work,
so it never ended (1 Nov). The agent now ends its work first and stops from
outside it. A process stuck that way can only be ended, which this does
once, before the new agent goes in:

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Install-DeployAgent -EndHung'
```

On the box itself, `thornswood-agent.exe check` says whether the App gives a
token, what the newest Deployment says, and whether the dev server answers.

## Tests

- `tools/DeployAgent.Tests` runs the agent against a stand-in GitHub, a
  stand-in signer and a stand-in game server whose engine reloads the
  gamemode and writes `server.log` lines the way the real one does: success,
  a deploy by tag and a rollback to the Release before, a gamemode that does
  not load, a failed health check, each refusal, only the newest Deployment
  applied, a Deployment cut short, the self-update, the git blob, a log roll,
  a new server build swapped in under a hold, the same build not fetched,
  a new engine that does not start and a gamemode that does not load on it
  both put back with the old build started, and a server build refused
  before anything stops,
  the turn, the App token and what it asks for, and the config; and for the
  site, the bot and voice: a swap with what left, an unchanged app not
  stopped, a put back, each refusal, a stop that leaves a process, the bot's
  libraries, voice answering with the old build, the news left after a
  Deployment and not after a failure or a rollback, and two swaps in one
  second; and after a dev Deployment: the first one moving the load order
  and filing each parity row once, a change to nothing the order is made
  from leaving it alone, a record change moving it, a move that fails
  failing the Deployment and being tried by the next, parity rows that
  cannot be filed or a parity check that fails leaving the Deployment a
  success, and the gate's pipe read against a stand-in broker; and a file
  replaced while a reader holds it sharing delete (the swap is a POSIX
  rename on Windows, as Feed-Store.ps1's is, because MoveFileEx is refused
  while the engine has gamemode.js open, #2727).
  `dotnet test tools/DeployAgent.Tests` runs them.
- `tests/test-5180-deploy-agent.ps1` checks the manifest script, both gate
  verbs, the scripts they send the box, and both workflows, and runs the C#
  tests when the .NET SDK is on the machine.
