# After a pull request is merged

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

A merge to main that changes what Thornswood ships releases itself. Nobody runs a command for it:

1. [merge-release.yml](../../.github/workflows/merge-release.yml) builds and signs one Release of every part, `build-1.3.<n>`. The box starts a copy of the dev server with it, and only when that passes is it published and its Deployment to Dev made.
2. The box deploy agent ([docs/DEPLOY-AGENT.md](../DEPLOY-AGENT.md)) puts that Release on the dev server, the site and the bot, and dev launchers update from it.
3. [promote-on-dev.yml](../../.github/workflows/promote-on-dev.yml) then starts the promotion to main, which waits for Patrick's approval on GitHub. Once he approves, the same Release goes to the live server and main's launchers, `close-shipped.yml` closes the issues it carries, and [main-news.yml](../../.github/workflows/main-news.yml) writes the one note of everything the update brought, for the News and #updates.

When a merge reaches no Dev release, the run of merge-release.yml that stopped says why, and the issue "The Dev release stopped" stays open until a release goes through.

If the step that moves `release-build` stops, check its HTTP status and GitHub request ID. An empty answer leaves the outcome uncertain. Compare the branch with the merge before taking action. Only a confirmed 403 with `Resource not accessible by integration` and a newer main starts the release of that newer merge.

What each part needs:

| You changed | What puts it out |
| --- | --- |
| The launcher (`launcher\app`, the art and video that Build-Launcher.ps1 embeds), the game plugins (`game\plugins`), or anything else that goes out in a pack | The merge's Release. The one thing it does not carry is a change to the locked animation, body and outfit files, which only a Ship from the machine that builds them sends to the site (#4571). |
| The gamemode on the dev server | The merge's Deployment to Dev. |
| The gamemode on the live server, `game\gamemode.js` and `game\content\Thornswood-Content.esp` | The promotion Patrick approves. |
| The live server build, or the live settings Deploy-Gamemode writes | The server build goes with the promotion. A change to the settings is still by hand: `.\scripts\deploy\Deploy-Gamemode.ps1`, then `.\scripts\deploy\Deploy-Server.ps1`, from a machine with the fork built, on Patrick's word. |
| The site's app or `site\public` | The merge's Release, within minutes. `Deploy-Docs.ps1` sends no app once the agent has the site; it is for the documents, the boards and the password. |
| The public pages, `site\data\site\*.md` | The same Release. `Deploy-Docs.ps1 -Site` is refused once the agent has the site. |
| The bot's code or join card art in `bot` | The merge's Release. `Install-Bot.ps1` is for the service, its libraries and its token. |
| The Discord pictures: the server's icon, banner and invite background and the bot's own picture (`bot\server-*.png`, `bot\invite-splash-*.jpg`, `bot\thornswood-bot-1024.png`) | `scripts\deploy\Apply-Discord.ps1 -OnBox -Pictures`, by hand after the merge. |
| The voice service, `voice\voice-server.js` or `voice\headlines.js` | Dev voice with the Deployment to Dev, live voice with the promotion. `Install-Voice.ps1` is for the service's task and settings. |
| Scripts that only change how a release is built (Ship.ps1, Publish-Update.ps1, the Deploy scripts) | Nothing more. The merge is the change. |

A step the change needs once it is deployed is a file under `deploy\after\` in the same pull request ([What this is](rules.md#what-this-is)).

On your own machine, once it has merged, from the main folder: `git checkout main`, then
`git pull`. If the branch had its own folder, `git worktree remove
..\<that folder>`. Then `git branch -D <name>/what-it-is`, after GitHub
shows the pull request as merged; GitHub squashes the merge, so
`git branch -d` refuses. A file the branch added that also sits untracked
in the main folder stops the pull, so delete that copy first.
