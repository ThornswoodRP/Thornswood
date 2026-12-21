<#
  Install-Runner.ps1

  Puts a GitHub Actions runner on the VPS, so the build check runs on every
  pull request without paying for minutes. Run it from this machine; it
  does the remote half over ssh, the same way Install-Backup.ps1 does.

      .\scripts\deploy\Install-Runner.ps1              install the first one, or put it right
      .\scripts\deploy\Install-Runner.ps1 -Number 3    the third, beside the others
      .\scripts\deploy\Install-Runner.ps1 -Status      what is there and whether GitHub sees it
      .\scripts\deploy\Install-Runner.ps1 -Status -LogFrom 2026-11-22T22:15 -LogMinutes 75
                                                    and the listener's lines from that hour
      .\scripts\deploy\Install-Runner.ps1 -Remove      take it off the box and off GitHub
      .\scripts\deploy\Install-Runner.ps1 -Lock        lock every runner on the box again,
                                                    touching no runner and no job, and
                                                    take off the old priority watchers
      .\scripts\deploy\Install-Runner.ps1 -NetworkOnly -Number 4 -AllowHost pypi.org
                                                    the outbound firewall rules alone for
                                                    the fourth VPS runner's account (#2161)

  THROUGH THE DEPLOY GATE (-FromGate; #2862, Patrick's A on the report
  page's q-retire-box-keys, 31 Oct 2026: runners are renewed from the cloud,
  never from One). The gate's verb Install-Runner runs this on the box as
  SYSTEM, with -FromGate, the box's VPS names for -Number, and -AllowHost for
  the package feeds records\runner-isolation.json's decision names, so a
  cloud session puts a box runner back with
      pwsh scripts/vps/Box-Run.ps1 Install-Runner -Number 2
  (-Status, -Lock and -NetworkOnly go the same way). It reaches the box over
  loopback as every gate verb does, and GitHub with a token the box admin App
  mints for that run alone (scripts\vps\admin\ops-access.js runners:
  Administration write on the ops repository and nothing more), in GH_TOKEN
  for that run. The runners are the ops repository's (#4013), so that is the
  repository, whatever was asked. Renew only: an install names a runner the
  build records list or one already registered there; -Remove and
  hand-picked names and folders are refused.

  DRY RUN (-DryRunTo <file>). It writes the scripts it would run to that
  file and runs none of them, with a stand-in for every gh call, so
  scripts\tests\test-runner-dry-run.ps1 can read them without touching the
  box, an ACL, a service, an account or GitHub.

  NO RUNNER OFF THE BOX (#9098). -OffBox put a pull request runner on One
  or a spare PC (#1306), and New-RunnerDrive.ps1 made the Dev Drive One's
  runners lived on (#4048). No build has gone to a runner of ours since
  every workflow moved to GitHub's runners (#5119), GitHub listed no runner
  of ours on this repository, and Patrick took One's drive and its startup
  task off on 13 Dec 2026, so -OffBox, -Migrate and the drive's scripts
  went with them. This puts runners on the box only.

  NETWORK ONLY (-NetworkOnly, issue #2161). Patrick decided on 11 October
  2026 that the VPS runner accounts get an outbound limit. -NetworkOnly puts
  on THE NETWORK guard below and nothing else, for the one account -Number (or -Account) names: no account, service, runner,
  folder lock, read deny or Defender setting is touched, and no runner job is
  stopped. It goes to the VPS over ssh like -Lock. -NetworkOnly -Status
  counts the rules, -NetworkOnly -Remove takes only that group off (the
  rollback), and -DryRunTo writes the script instead, as everywhere else.
  On the box the lists are fetched again every week, by the task
  scripts\vps\Refresh-RunnerFirewall.ps1 -Install puts there, which runs
  this script's own $rangeLib, $listLib and $guardLib for every runner whose
  rules are on (#4141); until then they were read only when somebody ran
  this again, so a range GitHub or a package feed moved to stayed blocked
  until the next hand run. An
  install on the box puts the same rules on in the same run, before the
  runner can take a job; until 27 Oct 2026 it put none on, and runner 4
  needed a -NetworkOnly run after its install (#3956).

  WHAT A PULL REQUEST JOB MAY REACH (the install, and -NetworkOnly alone).
  One guard, put on by the install and by -NetworkOnly, taken off by
  -Remove and -NetworkOnly -Remove, shown by -NetworkOnly -Status and
  written out by -DryRunTo like everything else:
    - THE NETWORK. Outbound block rules in Windows Firewall, in a group of
      their own ('Thornswood PR runner <account>'), that match only programs
      running as the runner's account (-LocalUser, the account's SID) and
      cover every address except GitHub's (the web, api, git and actions
      lists of https://api.github.com/meta, fetched when it runs, on the
      machine the rules go on, #3312), loopback, and whatever -AllowHost
      names resolve to then. Windows Firewall puts a
      block rule above any allow rule, so "block everything, allow GitHub"
      cannot be two rules: the block rules ARE the complement of GitHub's
      ranges. What that does not do: it has no idea of host names (a rule is
      addresses; the actions list is broad Azure space shared with others);
      the lists change, so the weekly refresh fetches them again and puts
      the rules back (a new GitHub range is blocked until then, which fails
      closed); DNS questions go out through the DNS Client service, not the
      account, so a job can still ask a name server (a DNS tunnel is possible);
      a job that asks a service running as another account to fetch for it
      (BITS, say) is not this account's traffic. build.yml installs the pinned
      ruff from PyPI, which is not GitHub: that step fails closed unless
      -AllowHost pypi.org,files.pythonhosted.org is given (their addresses at
      that moment; a CDN moves them).

  WHY. Every run of .github\workflows\build.yml has failed in seconds since
  02:10 on 25 September, because GitHub's own runners are blocked on billing.
  Decided by Patrick on 25 September (issue #437): a runner on the VPS rather
  than paying for minutes. build.yml asks for [self-hosted, Windows,
  thornswood-vps], which is every runner this puts there and nothing else.

  SEVERAL OF THEM. A runner takes one job at a time. On 4 October the queue
  was an hour long: eleven checks waiting while one ran, because the lanes
  open pull requests in bursts (five in seven seconds at 17:46) and every
  merge to main runs the check again. Patrick added a second runner that
  evening and asked for more. -Number n puts the nth beside the others: its
  own folder, account and runner name, each with the number on the end
  (C:\Thornswood-Runner3, thornswood-runner3, thornswood-vps-3), and the
  same label, so GitHub hands a waiting job to whichever is free. 1 is the
  first, with the names it has always had. -Status and -Remove take -Number
  the same way; -Lock does every runner on the box.



  PULL REQUEST BUILDS (#4010). A box runner records\pr-build-runners.json's
  runners list names is registered with that record's label too, so a
  reinstall keeps it; runner 1 is kept for main's builds.

  WHAT IT DOES ON THE BOX, in order:
    1. Checks what the build check needs is there: pwsh, node, python and git
       on the machine PATH, MSBuild and the .NET Framework 4.8.1 reference
       assemblies the launcher's project files build with (#498; until
       15 Oct it checked the in-box csc, which builds nothing past C# 5), and
       WPF in Windows PowerShell. It installs none of them; it names the
       script that does.
    2. Makes a local account, thornswood-runner, that is in no group but
       Users. Its password is made on the box, handed to the service once and
       never printed, stored or sent anywhere.
    3. Denies that account every C:\Thornswood-* folder but its own and
       C:\Thornswood-Dumps (CRASH DUMPS, below), so a job cannot read the
       site's config, the bot's token or the backups, and cannot write into
       anything live. And locks its own folder to SYSTEM, Administrators and
       that account (below).
    4. Downloads a pinned actions/runner win-x64 zip (version + SHA-256
       hardcoded below, #1372), checked against that pin, and registers it as a
       service that runs as that account.
    5. Takes off the priority watcher task an older install left (NO
       PRIORITY TASK, below).
    6. Tells Windows Defender to skip the runner's own folder, so the few
       hundred processes a check starts are not each scanned on the way in.
    7. Writes the runner's .env so its jobs keep their temp files in its own
       folder (TEMP IN ITS OWN FOLDER, below).

  TEMP IN ITS OWN FOLDER (#3117). A job's TEMP and TMP were the runner
  account's own, C:\Users\thornswood-runnerN\AppData\Local\Temp, outside the
  folder step 6 has Defender skip and outside the job temp folder
  (_work\_temp) actions/runner empties for every job. Measured on the box on
  21 October 2026 with four builds running: the box at 80% CPU on average and
  99.7% at the top, Defender 15 to 31% of it, and 26,214 to 28,472 entries
  left in each build runner's temp folder, the oldest from 4 October. Each
  runner's .env (actions/runner reads it when its service starts) now sets
  TEMP and TMP to its _work\_temp, so what the tests write there is not
  scanned and is gone after the job. The install writes it before the
  service first starts; -Lock writes it for every runner on the box and says
  which runners take it only at their next start.

  It needs gh on this machine, signed in as somebody who can administer the
  repository (Patrick): the registration token comes from
  gh api -X POST repos/<repo>/actions/runners/registration-token. The token
  lasts an hour and is never printed.

  ITS OWN FOLDER TAKES NOTHING FROM C:\. A folder made under C:\ inherits
  Windows' rule that BUILTIN\Users may read it, and every service account on
  the box is in Users, every other runner's included. A runner's folder holds
  the credentials GitHub gave it (.runner, .credentials), so until 4 October
  the first runner's account could read the second's: the second's install
  shut its own account out of the first's folder, and nothing shut the first
  out of the second's, which did not exist when the first was installed. Now
  each runner's folder is locked the way #1105 locked the server folders:
  inheritance off, SYSTEM and Administrators Full Control, its own account
  Modify, and nobody else, which holds for runners added later as well.

  -LOCK puts that right on a box as it is, without replacing anything: for
  every runner service there, it locks the runner's folder, and shuts its
  account out of every C:\Thornswood-* folder but its own and Dumps, saying
  which it had to close, takes off a deny an earlier install put on Dumps
  for it, it takes off every priority watcher task left on the box, and it
  writes each runner's .env (TEMP IN ITS OWN FOLDER). No service is stopped
  and no job is touched. An install ends by doing the
  same for every runner, so adding one leaves all of them locked.

  CRASH DUMPS (#2127, #2488). Patrick decided on 11 October 2026 (#2127)
  that C:\Thornswood-Dumps is read by SYSTEM and Administrators only, and that
  LOCAL SERVICE and every local thornswood-runner* account may make and write
  files there and read nothing: Windows Error Reporting writes a crashing
  node.exe's dump there as the account that node ran as, a build's included.
  scripts\vps\Lock-VpsFolders.ps1 gives the folder those rules. Until 12
  October this script still put a full-control deny for each runner account
  on every C:\Thornswood-* folder, Dumps included, and a deny beats the write
  allow, so a build that crashed node left no dump: adding runners 5 and 6
  that day put the deny back on runners 1 to 4 (#2488). icacls /deny also
  takes away the account's own allow rules on that folder (measured 12
  October on a scratch folder), so the deny took the write with it. Now the
  folder is Lock-VpsFolders.ps1's alone on the VPS: the install, -Lock and
  the lock at the end of an install put no deny on it, take off the one an
  earlier install left there for a runner account and say so, and say when
  Users still reach it, which means Lock-VpsFolders.ps1 has not been run
  since. After a deny comes off, Lock-VpsFolders.ps1 is run again to give
  the write back.
  scripts\tests\test-runner-lock.ps1 holds it.

  NO PRIORITY TASK (#1969). Until 5 October each install registered a task,
  Thornswood Runner Priority (Thornswood Runner N Priority from the second
  on), that set Runner.Listener and Runner.Worker to Normal at start and
  every five minutes: a timer that repairs state, which docs/guide/rules.md
  "Fix the cause, no band-aids" does not allow. Until 25 September it set
  them to BelowNormal, which is where they ran then; since then it had nothing
  to repair. The runner is a Windows service (config.cmd --runasservice),
  and the service control manager starts a service at Normal, I/O priority 2
  and memory priority 5; the runner sets no priority of its own on Windows
  (actions/runner lowers a job's processes only on Linux, through
  oom_score_adj, in ProcessInvoker.cs). On the VPS on 5 October the runners
  measured Normal, 2 and 5 (PR #1967), and the watcher could not have given
  them the 2 and the 5: its line changes the class only, so a program a
  priority 7 task started went from BelowNormal, I/O 1, memory 2 to Normal,
  1 and 2, measured the same day (tests\test-runner-priority.ps1). The
  install, -Lock and -Remove take every such task off the box and name it;
  -Status says when one is still there. A build shares the box's six cores
  at Normal with the site, Caddy and the bot, never above them. Since
  12 Oct 2026 the game servers and voice run High, above every build:
  Patrick's decision, "we need to fix it so the servers run on high
  priority" (#2491, Install-ThornswoodServer.ps1 and Install-Voice.ps1).

  A REMOVED ACCOUNT'S PROFILE (#3119). Removing an account leaves its
  profile, C:\Users\<account>, and Windows gives a later account of the same
  name C:\Users\<account>.<computer> beside it. A runner's account is a
  service's, and Windows keeps a service account's registry loaded until the
  box restarts, even after the service stops and the account is gone; while
  it is loaded the profile cannot be taken off. Measured on the VPS on 22 Oct
  2026: removed runners 4 to 8 had their registry loaded hours later, with no
  logon session and nothing running as them, reg unload was refused, and
  stopping the Program Compatibility Assistant changed nothing; a new
  runner 3's registry was still loaded 60 seconds after its service stopped;
  the restart at 8:45 PM let go of every one. So -Remove, -Lock and the next
  install of that name take off each profile under a runner account's name
  whose account is gone, once Windows has let go of it, and say LEFT for one
  still loaded, until a restart. An install makes no new account while a
  profile of its name is LEFT, so it never makes a second one. Restart the
  VPS with scripts\vps\Set-TimeWait.ps1 -Restart and run it again.

  Safe to run again. An existing runner is replaced, the account keeps its
  name and gets a new password, and the folder denials are made again.
  Replacing or removing one refuses while it is running a job, and touches nothing (#3889); -Lock does not stop jobs either.
#>
[CmdletBinding()]
param(
  [string]$VpsHost    = '',
  [string]$VpsUser    = '',
  [string]$Repo       = 'ThornswoodRP/Thornswood',
  # Which runner. 1 is the first, with the names below; from 2 up, the three
  # names after it get the number on the end unless they are given.
  [ValidateRange(1, 99)][int]$Number = 1,
  [string]$Root       = 'C:\Thornswood-Runner',
  [string]$Account    = 'thornswood-runner',
  [string]$RunnerName = 'thornswood-vps',
  # The label build.yml asks for. Change the two together.
  [string]$Label      = 'thornswood-vps',
  [switch]$Status,
  # With -Status: the listener's own lines from this UTC time on (yyyy-MM-ddTHH:mm),
  # for -LogMinutes, from whichever Runner_*.log was open then, where the
  # last 25 lines say nothing about an hour days ago (#6903).
  [string]$LogFrom = '',
  [ValidateRange(1, 720)][int]$LogMinutes = 60,
  [switch]$Remove,
  [switch]$Lock,
  # The outbound firewall rules alone for one runner account (#2161, NETWORK
  # ONLY above). With -Status or -Remove, those rules alone.
  [switch]$NetworkOnly,
  # Folders the runner's account is shut out of as well as C:\Thornswood-*.
  [string[]]$AlsoDeny = @(),
  # Host names a job may reach besides GitHub, resolved to addresses when it
  # runs (WHAT A PULL REQUEST JOB MAY REACH), on an install, -Lock or -NetworkOnly.
  [string[]]$AllowHost = @(),
  # Write the scripts it would run to this file and run none of them; every gh
  # call gets a stand-in answer. For scripts\tests\test-runner-dry-run.ps1.
  [string]$DryRunTo = '',
  # Run on the box by the deploy gate's Install-Runner verb (THROUGH THE
  # DEPLOY GATE above), with the box admin App's token.
  [switch]$FromGate,
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
# A list typed as a,b,c reaches [string[]] as three items in this PowerShell
# (& .\Install-Runner.ps1) but as ONE string through pwsh -File, which then
# failed to resolve "pypi.org,files.pythonhosted.org,..." on the box (#2161,
# 21 Oct) or, for -AlsoDeny, named one folder that is not there and was passed
# over. Both are split on commas here, however the script was started. No
# host name has a comma, and no folder these deny does.
$AllowHost = @($AllowHost | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$AlsoDeny = @($AlsoDeny | ForEach-Object { "$_" -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
. (Join-Path $Here '..\vps\Vps.ps1')
. (Join-Path $Here '..\vps\Send-Script.ps1')
. (Join-Path $Here '..\vps\Send-Secret.ps1')
# Where the box keeps its firewall rules, and the refresh that makes the
# firewall take a change to them (#3896).
. (Join-Path $Here '..\vps\BoxFirewall.ps1')
# THROUGH THE DEPLOY GATE (-FromGate, the header's section of that name).
if ($FromGate) {
  if ($env:THORNSWOOD_GATE -ne '1') { Write-Host 'STOP. -FromGate is for the deploy gate''s Install-Runner verb, which runs this on the box: scripts/vps/Box-Run.ps1 Install-Runner -Number <n>. Nothing was changed.' -ForegroundColor Red; exit 1 }
  $handPicked = @('Repo', 'Root', 'Account', 'RunnerName', 'Label', 'VpsHost', 'VpsUser', 'AlsoDeny') | Where-Object { $PSBoundParameters.ContainsKey($_) }
  if ($Remove -or $DryRunTo -or @($handPicked).Count) { Write-Host 'STOP. Through the gate a runner is installed, locked, read or given its network rules with the names and folders its number gives it, on the box, and never removed. Nothing was changed.' -ForegroundColor Red; exit 1 }
  $Repo = 'ThornswoodRP/Thornswood-Ops'
  . (Join-Path $Here '..\vps\admin\ShipAccess.ps1')
  # In this run's environment only: the gate starts every verb as a process
  # of its own, so the token goes with it, and GitHub ends it within the hour.
  try { $env:GH_TOKEN = Get-ThornswoodOpsAccess -Repo ([IO.Path]::GetFullPath((Join-Path $Here '..\..'))) -For runners }
  catch { Write-Host ('STOP. The box admin App gave no token for the runners of ' + $Repo + ': ' + $_.Exception.Message + ' Nothing was changed.') -ForegroundColor Red; exit 1 }
}
if (-not $VpsUser) { $VpsUser = Get-ThornswoodVpsUser }
if (-not $VpsHost) { $VpsHost = Get-ThornswoodVpsAddress }

# The nth runner's names, the header's SEVERAL OF THEM. A name given on the
# command line wins. 'thornswood-runner99' is 19 characters, inside the 20 a
# local account may have.
if ($Number -gt 1) {
  if (-not $PSBoundParameters.ContainsKey('Root'))       { $Root = 'C:\Thornswood-Runner' + $Number }
  if (-not $PSBoundParameters.ContainsKey('Account'))    { $Account = 'thornswood-runner' + $Number }
  if (-not $PSBoundParameters.ContainsKey('RunnerName')) { $RunnerName = 'thornswood-vps-' + $Number }
}
# Every C:\Thornswood-* folder but the runner's own is shut to its account.
$liveFilter = 'Thornswood-*'
$registerLabels = $Label
# PULL REQUEST BUILDS (#4010). records\pr-build-runners.json's label is the
# one the pull request build's fallback asks for: a VPS runner its runners
# list names carries it (2, not 1, which is kept for main's builds).
$prRecord = Get-Content -LiteralPath (Join-Path $Here '..\..\records\pr-build-runners.json') -Raw | ConvertFrom-Json
if (-not $PSBoundParameters.ContainsKey('Label')) {
  if (@($prRecord.runners | ForEach-Object { [int]$_ }) -contains $Number) { $registerLabels = $registerLabels + ',' + $prRecord.label }
}
# On the box, the folders records\runner-isolation.json says no runner may
# reach that are not C:\Thornswood-* (C:\ProgramData\ssh, the
# administrator's profile) are denied with the Thornswood ones, at every
# install and every -Lock. Until 21 Oct only C:\Thornswood-* and a hand-given
# -AlsoDeny were, and Check-RunnerIsolation.ps1 -Collect read on 21 Oct that
# every runner account's rights on C:\ProgramData\ssh included read (#2161).
# A noReach entry that is a file, or under C:\Thornswood-*, is passed over
# here: the box script skips anything that is not a folder, and the
# Thornswood folders are denied by $liveFilter already.
$isolation = Get-Content -LiteralPath (Join-Path $Here '..\..\records\runner-isolation.json') -Raw | ConvertFrom-Json
$AlsoDeny = @(@($AlsoDeny) + @($isolation.noReach | Where-Object { $_ -and $_ -notlike 'C:\Thornswood-*' }) | Select-Object -Unique)
# The lists the scripts below are given, as PowerShell source. $leaveList is
# the folders under C:\ that Lock-VpsFolders.ps1 gives the runner accounts
# write on, which this script never denies them (the header's CRASH DUMPS).
$alsoDenyList = '@(' + ((@($AlsoDeny | Where-Object { $_ }) | ForEach-Object { "'" + $_.Replace("'", "''") + "'" }) -join ', ') + ')'
$leaveList = "@('Thornswood-Dumps')"
$where = 'the VPS'
$guardGroup = 'Thornswood PR runner ' + $Account

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Head($m) { Write-Host ''; Write-Host $m -ForegroundColor Cyan; Write-Host ('-' * $m.Length) -ForegroundColor DarkGray }
function Die($m) { Write-Host ''; Write-Host "STOP. $m" -ForegroundColor Red; if (-not $NoPause) { [void](Read-Host 'Enter to exit') }; exit 1 }
function Done() { Write-Host ''; if (-not $NoPause) { [void](Read-Host 'Enter to close') }; exit 0 }

$target = "$VpsUser@$VpsHost"
$ssh = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')
$tools = @('ssh', 'scp', 'gh')
if ($DryRunTo) { $tools = @() }
if ($NetworkOnly -and $Lock) { Write-Host 'STOP. -NetworkOnly and -Lock are two different jobs: run them one at a time.' -ForegroundColor Red; exit 1 }
foreach ($t in $tools) {
  if (-not (Get-Command $t -ErrorAction SilentlyContinue)) {
    if ($t -ne 'gh') { Die "$t is not on PATH. Windows ships it: Settings, Apps, Optional features, OpenSSH Client." }
    Die 'gh is not on PATH. Install GitHub CLI from https://cli.github.com and run gh auth login.'
  }
}

# Short scripts go on the command line; the install is longer than cmd.exe's
# 8,191 characters once encoded, so it goes as a file and is deleted after,
# the same way Setup-Domain.ps1 does it. The registration token is never in
# the file: it goes on ssh's standard input (Send-Secret.ps1, issue #451).
# -DryRunTo writes each script down instead of sending it, and runs nothing.
function Write-DryRun([string]$script, $secret = $null) {
  Add-Content -LiteralPath $DryRunTo -Value ("# ==== a script it would run" + $(if ($null -ne $secret) { ', with a secret on standard input' } else { '' }) + " ====`r`n" + $script) -Encoding UTF8
  $global:LASTEXITCODE = 0
  return @('DRY RUN, nothing ran', 'service Running')
}
function Remote($script) {
  if ($DryRunTo) { return Write-DryRun $script }
  # Send-Script.ps1 (issue #1070): a long script goes by scp and its run takes
  # it off the box before it runs, and the far side's exit code comes back.
  return Invoke-ThornswoodRemote -Target $target -SshArgs $ssh -Script $script
}
function Send-WithSecret($secret, [string]$script) {
  if ($DryRunTo) { return Write-DryRun $script $secret }
  return Invoke-ThornswoodSecretRemote -Target $target -SshArgs $ssh -Secret $secret -Script $script
}
# gh with its output kept apart from its errors, and a failure that says which
# call it was. Named so it never shadows gh itself.
function Invoke-Gh {
  # The exit code decides, not stderr: under Stop, Windows PowerShell 5.1 threw
  # on any line gh wrote there (a notice, a warning) even through 2>$null, and
  # a failure came out as NativeCommandError instead of the message below.
  $ErrorActionPreference = 'Continue'
  if ($DryRunTo) {
    # Stand-ins, so a dry run asks GitHub nothing.
    $a = $args -join ' '
    if ($a -match 'registration-token|remove-token') { return 'DRY-RUN-TOKEN-NOT-REAL' }
    return ('{"runners":[{"name":"' + $RunnerName + '","status":"online","busy":false,"labels":[{"name":"' + $Label + '"}]}]}')
  }
  $out = & gh @args 2>$null
  if ($LASTEXITCODE -ne 0) { throw ('gh ' + ($args -join ' ') + ' failed') }
  return $out
}

$service = 'actions.runner.' + $Repo.Replace('/', '-') + '.' + $RunnerName
# A runner's Windows service is named for the repository it was registered
# to, and keeps that name when the repository moves: every runner registered
# before the move to ThornswoodRP on 1 Nov 2026 has an EvilPatrick06 service
# (#5184). So the one already there is looked for under both names
# (Find-RunnerService), and config.cmd gives a runner registered now the first.
$serviceNames = @($service)
$repoOwner, $repoName = $Repo.Split('/', 2)
if ($repoOwner -ne 'EvilPatrick06') { $serviceNames += ('actions.runner.EvilPatrick06-' + $repoName + '.' + $RunnerName) }
$serviceList = "@('" + ($serviceNames -join "', '") + "')"

# ------------------------------------------------------------- the locks --
# Run on the box, by the install for its own folder and by -Lock and the end
# of every install for each runner there (the header's ITS OWN FOLDER TAKES
# NOTHING FROM C:\ and -LOCK). Windows PowerShell 5.1 turns a native
# program's stderr into an error record, so these run with Continue and judge
# icacls by its exit code (#941).
$lockLib = @'
$broadSids = @('S-1-5-32-545', 'S-1-1-0', 'S-1-5-11', 'S-1-3-0')
# The header's TEMP IN ITS OWN FOLDER (#3117): the runner's .env sends its
# jobs' TEMP and TMP to the job temp folder actions/runner empties for every
# job, inside the folder Defender skips. Lines of the runner's own are kept.
# It is read when the runner's service starts, so one written while the
# runner runs is said, and waits for its next start.
function Set-RunnerTemp([string]$root, [string]$svcName) {
  $file = Join-Path $root '.env'
  $temp = Join-Path $root '_work\_temp'
  $want = @(('TEMP=' + $temp), ('TMP=' + $temp))
  $had = @()
  if (Test-Path -LiteralPath $file) { $had = @(Get-Content -LiteralPath $file -EA Stop) }
  $keep = @($had | Where-Object { $_ -notmatch '^(TEMP|TMP)=' })
  $new = @($keep) + $want
  if (($had -join "`n") -eq ($new -join "`n")) { return ($root + ' sends its jobs'' temp files to ' + $temp + ' already') }
  [IO.File]::WriteAllText($file, (($new -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding($false)))
  $line = $root + ' now sends its jobs'' temp files to ' + $temp
  $svc = Get-CimInstance Win32_Service -Filter ("Name='" + $svcName + "'") -EA SilentlyContinue
  if ($svc -and $svc.State -eq 'Running') { $line += '; its runner is running, so this takes effect when ' + $svcName + ' next starts' }
  return $line
}
function Lock-RunnerRoot([string]$root, [string]$acct) {
  $ErrorActionPreference = 'Continue'
  $out = & icacls.exe $root /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' ($acct + ':(OI)(CI)M') /C /Q 2>&1
  if ($LASTEXITCODE -ne 0) { throw ('icacls could not give ' + $root + ' its rules: ' + (($out | ForEach-Object { "$_" }) -join ' ')) }
  $out = & icacls.exe $root /inheritance:r /C /Q 2>&1
  if ($LASTEXITCODE -ne 0) { throw ('icacls could not stop ' + $root + ' taking rules from C:\: ' + (($out | ForEach-Object { "$_" }) -join ' ')) }
  $null = & icacls.exe $root /remove:g '*S-1-5-32-545' '*S-1-1-0' '*S-1-5-11' '*S-1-3-0' /C /Q 2>&1
  if ($LASTEXITCODE -ne 0) { throw ('icacls could not remove broad grants from ' + $root) }
  # Read back: nothing taken from C:\, and nothing broad left on it.
  $acl = Get-Acl -LiteralPath $root
  $open = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) |
            Where-Object { "$($_.AccessControlType)" -eq 'Allow' -and $broadSids -contains $_.IdentityReference.Value })
  if (-not $acl.AreAccessRulesProtected -or $open.Count) {
    throw ($root + ' is still open: ' + $(if (-not $acl.AreAccessRulesProtected) { 'it takes rules from C:\' } else { (@($open | ForEach-Object { $_.IdentityReference.Value }) -join ', ') + ' may read it' }))
  }
  # By name where Windows still knows the account, by SID where it does not
  # (a runner taken off since leaves its deny behind). A collection translates
  # without throwing for one it cannot name, and hands that one back as its SID.
  $ids = New-Object Security.Principal.IdentityReferenceCollection
  foreach ($r in @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { "$($_.AccessControlType)" -eq 'Allow' })) { $ids.Add($r.IdentityReference) }
  $who = @($ids.Translate([Security.Principal.NTAccount], $false) | ForEach-Object { ("$($_.Value)" -split '\\')[-1] } | Sort-Object -Unique)
  $root + ' is locked: only ' + ($who -join ', ') + ' may use it'
}
# Shuts the account out of every C:\Thornswood-* folder but its own, and says
# which of them it could have read until now: one with a rule letting it or
# Users, Everyone or Authenticated Users in, and no deny for it. An account
# may be given as *<SID>, the way icacls takes one. $parent is C:\ except in
# scripts\tests\test-runner-lock.ps1, which runs both of these on scratch folders.
# $filter is 'Thornswood-*' except in that test. $also is -AlsoDeny.
# $leave names the folders under $parent that Lock-VpsFolders.ps1 gives the
# runner accounts write on (Thornswood-Dumps on the VPS, the header's CRASH
# DUMPS): never denied, and a deny an earlier install put there for this
# account is taken off and named.
function Close-RunnerAccount([string]$acct, [string]$own, [string]$parent = 'C:\', [string]$filter = 'Thornswood-*', [string[]]$also = @(), [string[]]$leave = @()) {
  $ErrorActionPreference = 'Continue'
  $sid = ''
  if ($acct.StartsWith('*')) { $sid = $acct.Substring(1) }
  else {
    try { $sid = (New-Object Security.Principal.NTAccount($acct)).Translate([Security.Principal.SecurityIdentifier]).Value }
    catch { throw ('there is no account called ' + $acct + ' on this box: ' + $_.Exception.Message) }
  }
  if (-not $sid) { throw ('there is no account called ' + $acct + ' on this box') }
  $had = 0; $shut = 0; $wasOpen = @()
  $dirs = @(@(Get-ChildItem -LiteralPath $parent -Directory -Filter $filter -EA SilentlyContinue) +
            @($also | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Container) } | ForEach-Object { Get-Item -LiteralPath $_ }))
  foreach ($d in $dirs) {
    if ($d.FullName -eq $own) { continue }
    if ($leave -contains $d.Name -and $d.Parent.FullName.TrimEnd('\') -eq $parent.TrimEnd('\')) {
      $mine = @((Get-Acl -LiteralPath $d.FullName).GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]) |
                Where-Object { "$($_.AccessControlType)" -eq 'Deny' -and $_.IdentityReference.Value -eq $sid })
      if ($mine.Count) {
        $null = & icacls.exe $d.FullName /remove:d ('*' + $sid) /C /Q 2>&1
        $left = @((Get-Acl -LiteralPath $d.FullName).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) |
                  Where-Object { "$($_.AccessControlType)" -eq 'Deny' -and $_.IdentityReference.Value -eq $sid })
        if ($LASTEXITCODE -ne 0 -or $left.Count) { throw ('icacls could not take ' + $acct + '''s deny off ' + $d.FullName + ', which Lock-VpsFolders.ps1 gives it write on (#2127)') }
        $acct + ': took off the deny an earlier install put on ' + $d.FullName + '; that deny also took its write away, so run Lock-VpsFolders.ps1 to give it write and no read there again (#2127, #2488)'
      }
      continue
    }
    $rules = $null
    # Rules that cannot be read are taken as open, so the folder is denied and
    # named with those it could read, and why they could not be read is said.
    try { $rules = @((Get-Acl -LiteralPath $d.FullName -ErrorAction Stop).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) }
    catch { $acct + ': the rules on ' + $d.FullName + ' could not be read (' + $_.Exception.Message + '), so it is counted as one it could read' }
    if ($null -ne $rules -and @($rules | Where-Object { "$($_.AccessControlType)" -eq 'Deny' -and $_.IdentityReference.Value -eq $sid }).Count) { $had++; continue }
    # CREATOR OWNER (S-1-3-0) is not counted for the runner's account: Windows
    # gives it only on what an account makes there itself, and a runner
    # account that may make nothing there gets nothing from it. The admin
    # service's folder carries one for its log and state (ServiceAccount.ps1),
    # and on 27 Oct 2026 that alone named it as one runners 1 to 3 COULD READ,
    # which they could not (#3956). What it gives the service that does write
    # there, and every other task running as that same account, is not this
    # check's question (#4076, #4077). The deny goes on either way.
    $open = ($null -eq $rules) -or @($rules | Where-Object { "$($_.AccessControlType)" -eq 'Allow' -and $_.IdentityReference.Value -ne 'S-1-3-0' -and ($broadSids -contains $_.IdentityReference.Value -or $_.IdentityReference.Value -eq $sid) }).Count
    $null = & icacls.exe $d.FullName /deny ($acct + ':(OI)(CI)F') /C /Q 2>&1
    if ($LASTEXITCODE -ne 0) { throw ('icacls could not shut ' + $acct + ' out of ' + $d.FullName) }
    if ($open) { $wasOpen += $d.FullName } else { $shut++ }
  }
  foreach ($w in $wasOpen) { $acct + ' COULD READ ' + $w + ' until now; shut out of it' }
  $acct + ': already shut out of ' + $had + ' folder(s)' + $(if ($shut) { ', and a deny added on ' + $shut + ' that were closed to it anyway' } else { '' })
}
# What -Remove runs: takes the account's deny off the same folders
# Close-RunnerAccount puts it on, its own folder aside, and reads each one
# back. The deny sits on each folder only, (OI)(CI) and inherited below, so
# taking it off there takes it off what is below too. Until #3112 -Remove
# took it off with icacls /T, which rewrote every file under each folder one
# by one: on 21 Oct 2026 removing runner 8 sat over ten minutes on
# C:\Users\Administrator alone. Read on the box on 22 Oct 2026: 13,987
# folders under the 27 that are denied, and not one deny by name for a runner
# account below them, so there was nothing below for /T to find. A line that
# starts COULD NOT names a folder the deny is still on.
function Open-RunnerAccount([string]$acct, [string]$own, [string]$parent = 'C:\', [string]$filter = 'Thornswood-*', [string[]]$also = @()) {
  $ErrorActionPreference = 'Continue'
  $sid = ''
  if ($acct.StartsWith('*')) { $sid = $acct.Substring(1) }
  else {
    try { $sid = (New-Object Security.Principal.NTAccount($acct)).Translate([Security.Principal.SecurityIdentifier]).Value }
    catch { return ($acct + ': no account of that name on this box, so it has no deny to take off: ' + $_.Exception.Message) }
  }
  $off = 0
  $dirs = @(@(Get-ChildItem -LiteralPath $parent -Directory -Filter $filter -EA SilentlyContinue) +
            @($also | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Container) } | ForEach-Object { Get-Item -LiteralPath $_ }))
  foreach ($d in $dirs) {
    if ($d.FullName -eq $own) { continue }
    $mine = { @((Get-Acl -LiteralPath $d.FullName -ErrorAction Stop).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { "$($_.AccessControlType)" -eq 'Deny' -and $_.IdentityReference.Value -eq $sid }) }
    try {
      if (-not (& $mine).Count) { continue }
      $null = & icacls.exe $d.FullName /remove:d ('*' + $sid) /C /Q 2>&1
      if ($LASTEXITCODE -ne 0 -or (& $mine).Count) { 'COULD NOT take ' + $acct + '''s deny off ' + $d.FullName; continue }
      $off++
    } catch { 'COULD NOT read the rules on ' + $d.FullName + ', so ' + $acct + '''s deny may still be on it: ' + $_.Exception.Message }
  }
  $acct + ': deny taken off ' + $off + ' folder(s)'
}
# Says, once for the box, what each $leave folder is: Lock-VpsFolders.ps1's,
# and whether Users, Everyone or Authenticated Users still reach it, which
# means that script has not been run on it, and every runner may read it.
function Show-LeftFolders([string]$parent = 'C:\', [string[]]$leave = @()) {
  foreach ($n in $leave) {
    $p = Join-Path $parent $n
    if (-not (Test-Path -LiteralPath $p -PathType Container)) { continue }
    $acl = Get-Acl -LiteralPath $p
    $broad = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object { "$($_.AccessControlType)" -eq 'Allow' -and $broadSids -contains $_.IdentityReference.Value })
    if ($broad.Count) { $p + ' is left to Lock-VpsFolders.ps1 (#2127), and USERS STILL REACH IT, so every runner may read it: run .\scripts\vps\Remote.ps1 -File .\scripts\vps\Lock-VpsFolders.ps1 from the repository' }
    else { $p + ' is left to Lock-VpsFolders.ps1 (#2127): no deny from here, and Users do not reach it' }
  }
}
# The profile a removed runner account leaves (#3119, the header's A REMOVED
# ACCOUNT'S PROFILE). $like is the folder names under C:\Users to look at
# ('thornswood-runner3' and 'thornswood-runner3.*' for one account,
# 'thornswood-runner*' for the box). A profile whose SID still names an
# account is that account's and is left alone. One whose account is gone is
# taken off once Windows has let go of its registry, and said LEFT while it
# has not; a folder of that name no profile owns goes too. Each line it says
# that starts LEFT names one still there and why. Test-RunnerSidAlive is its
# own function so scripts\tests\test-runner-lock.ps1 can stand in for it off Windows.
function Test-RunnerSidAlive([string]$sid) {
  if (Get-LocalUser -SID $sid -EA SilentlyContinue) { return $true }
  try { $null = (New-Object Security.Principal.SecurityIdentifier($sid)).Translate([Security.Principal.NTAccount]); $true } catch { $false }
}
function Remove-LeftProfiles([string[]]$like, [string]$users = 'C:\Users') {
  $ErrorActionPreference = 'Continue'
  $owned = @{}
  foreach ($p in @(Get-CimInstance Win32_UserProfile -EA SilentlyContinue)) {
    $path = '' + $p.LocalPath
    $leaf = Split-Path -Leaf $path
    if (-not @($like | Where-Object { $leaf -like $_ }).Count) { continue }
    $owned[$leaf.ToLowerInvariant()] = $true
    if (Test-RunnerSidAlive $p.SID) { continue }
    if ($p.Loaded) { 'LEFT ' + $path + ': its account is gone and Windows keeps its registry loaded until the box restarts; the next -Lock or install after a restart takes it off'; continue }
    try { $p | Remove-CimInstance -EA Stop; 'took off ' + $path + ', the profile of a removed account (#3119)' }
    catch { 'LEFT ' + $path + ': its account is gone and it could not be taken off: ' + $_.Exception.Message }
  }
  foreach ($d in @(Get-ChildItem -LiteralPath $users -Directory -EA SilentlyContinue)) {
    if ($owned.ContainsKey($d.Name.ToLowerInvariant()) -or -not @($like | Where-Object { $d.Name -like $_ }).Count) { continue }
    Remove-Item -LiteralPath $d.FullName -Recurse -Force -EA SilentlyContinue
    if (Test-Path -LiteralPath $d.FullName) { 'LEFT ' + $d.FullName + ': no profile owns it and something holds a file in it' }
    else { 'took off ' + $d.FullName + ', a profile folder no account owned (#3119)' }
  }
}
# A runner is never taken off mid-job or by halves (#3889, 30 Oct: a job
# started between the idle check and a reinstall, Stop-Service and the removal
# of the old configuration failed without a word, the old listener kept running
# with its files open, and runner 3 was left with no service). The install and
# -Remove both ask this first, and stop with what is wrong.
function Get-RunnerProcesses([string]$root) {
  # -EA Stop: a process list that cannot be read is a stop, never an empty list.
  @(Get-CimInstance Win32_Process -EA Stop | Where-Object { ('' + $_.ExecutablePath) -like ($root.TrimEnd('\') + '\*') })
}
function Assert-RunnerIdle([string]$root) {
  $worker = @(Get-RunnerProcesses $root | Where-Object { $_.Name -eq 'Runner.Worker.exe' })
  if ($worker.Count) { throw ('this runner is running a job (Runner.Worker ' + (($worker | ForEach-Object { $_.ProcessId }) -join ', ') + '); nothing was changed. Run it again once -Status says it is idle.') }
}
# The service of a runner already here, under any of the names it may have
# (the first is the name a runner registered now gets), or that first name
# when there is none.
function Find-RunnerService([string[]]$names) {
  $found = @($names | Where-Object { Get-Service -Name $_ -EA SilentlyContinue })
  if ($found.Count -gt 1) { throw ('this runner has more than one service: ' + ($found -join ', ') + '; nothing was changed') }
  if ($found.Count) { return $found[0] }
  $names[0]
}
function Stop-RunnerHere([string]$root, [string[]]$names) {
  $svc = Find-RunnerService $names
  if (Get-Service -Name $svc -EA SilentlyContinue) { Stop-Service -Name $svc -Force -EA Stop }
  $left = @(Get-RunnerProcesses $root)
  if ($left.Count) { throw ('still running from ' + $root + ' after the stop: ' + (($left | ForEach-Object { $_.Name + ' ' + $_.ProcessId }) -join ', ')) }
  if (Get-Service -Name $svc -EA SilentlyContinue) {
    & sc.exe delete $svc 2>&1 | Out-Null
    if (Get-Service -Name $svc -EA SilentlyContinue) { throw ('the service ' + $svc + ' is still registered after sc.exe delete') }
    'the service that was there is removed'
  }
}
'@

# ------------------------------------------------------ the old watchers --
# The header's NO PRIORITY TASK. Sent with the install, -Lock, -Remove and
# -Status. A watcher is a task named the way installs before #1969 named
# theirs: '<prefix> Priority' or '<prefix> <n> Priority'. $prefix is
# 'Thornswood Runner' except in tests\test-runner-priority.ps1, which runs
# these on scratch tasks of its own.
$watcherLib = @'
# Through the Task Scheduler's own interface (Schedule.Service), not
# Get-ScheduledTask and Unregister-ScheduledTask. Those find tasks by walking
# every task there is, and when another task is removed during the walk it
# fails with "The system cannot find the file specified": the list came back
# empty with -EA SilentlyContinue, and a watcher that was there was said not
# to be (#7414, #7849). Listing the root folder and deleting by name walk
# nothing; measured 30 Nov 2026 beside 12 workers making and removing tasks,
# neither missed once. Every install before #1969 put its watcher in the root
# folder. A list that fails throws, so it is never read as no watcher.
function Get-RunnerWatchers([string]$prefix = 'Thornswood Runner') {
  $like = '^' + [regex]::Escape($prefix) + '( \d+)? Priority$'
  $svc = New-Object -ComObject Schedule.Service
  $svc.Connect()
  # 1 is TASK_ENUM_HIDDEN, so a hidden task is listed too.
  @($svc.GetFolder('\').GetTasks(1) | Where-Object { $_.Name -match $like } |
    ForEach-Object { [pscustomobject]@{ TaskName = [string]$_.Name; TaskPath = '\' } })
}
function Remove-RunnerWatchers([string]$prefix = 'Thornswood Runner') {
  try { $found = @(Get-RunnerWatchers $prefix) }
  catch { 'COULD NOT LIST the scheduled tasks to look for a priority watcher: ' + $_.Exception.Message; return }
  if (-not $found.Count) { 'no priority watcher task on this box'; return }
  $svc = New-Object -ComObject Schedule.Service
  $svc.Connect()
  $folder = $svc.GetFolder('\')
  foreach ($w in $found) {
    try {
      $folder.DeleteTask($w.TaskName, 0)
      'took off the priority watcher task ' + $w.TaskName + ' (#1969)'
    } catch {
      # HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND): gone since it was listed.
      if ($_.Exception.HResult -eq -2147024894) { 'the priority watcher task ' + $w.TaskName + ' was already gone' }
      else { 'COULD NOT TAKE OFF the priority watcher task ' + $w.TaskName + ': ' + $_.Exception.Message }
    }
  }
}
'@

# ------------------------------------------------- the network guard --
# The header's WHAT A PULL REQUEST JOB MAY REACH. $rangeLib runs here, on the
# machine that runs this script, and turns the address lists GitHub publishes
# into the ranges to block; scripts\tests\test-runner-dry-run.ps1 lifts it out
# and checks its arithmetic. $guardLib runs on the box.
$rangeLib = @'
function ConvertTo-RunnerRange([string]$cidr) {
  $parts = $cidr.Trim().Split('/')
  $ip = [Net.IPAddress]::Parse($parts[0])
  $bytes = $ip.GetAddressBytes()
  $bits = $bytes.Length * 8
  $len = $(if ($parts.Count -gt 1) { [int]$parts[1] } else { $bits })
  if ($len -lt 0 -or $len -gt $bits) { throw ('not an address range: ' + $cidr) }
  $n = [bigint]0
  foreach ($b in $bytes) { $n = $n * 256 + $b }
  $size = [bigint]::Pow(2, $bits - $len)
  $lo = $n - ($n % $size)
  New-Object PSObject -Property @{ V = $(if ($bits -eq 32) { 4 } else { 6 }); Lo = $lo; Hi = $lo + $size - 1 }
}
function ConvertFrom-RunnerNumber([bigint]$n, [int]$v) {
  $count = $(if ($v -eq 4) { 4 } else { 16 })
  $bytes = New-Object byte[] $count
  for ($i = $count - 1; $i -ge 0; $i--) { $bytes[$i] = [byte][int]($n % 256); $n = [bigint]::Divide($n, 256) }
  ([Net.IPAddress]$bytes).ToString()
}
# Every address, IPv4 and IPv6, that is in none of $allow, as Windows Firewall
# ranges (a-b, or a lone address).
function Get-RunnerBlockRanges([string[]]$allow) {
  $out = New-Object Collections.Generic.List[string]
  $all = @($allow | Where-Object { $_ } | ForEach-Object { ConvertTo-RunnerRange $_ })
  foreach ($v in 4, 6) {
    $top = [bigint]::Pow(2, $(if ($v -eq 4) { 32 } else { 128 })) - 1
    $next = [bigint]0
    foreach ($r in @($all | Where-Object { $_.V -eq $v } | Sort-Object -Property Lo)) {
      if ($r.Lo -gt $next) {
        $a = ConvertFrom-RunnerNumber $next $v; $b = ConvertFrom-RunnerNumber ($r.Lo - 1) $v
        $out.Add($(if ($a -eq $b) { $a } else { $a + '-' + $b }))
      }
      if ($r.Hi + 1 -gt $next) { $next = $r.Hi + 1 }
    }
    if ($next -le $top) { $out.Add((ConvertFrom-RunnerNumber $next $v) + '-' + (ConvertFrom-RunnerNumber $top $v)) }
  }
  $out.ToArray()
}
# What Get-RunnerLists ($listLib) printed, a line each, as a hashtable of
# name to prefixes: github-web, github-api, github-git and github-actions.
# Its error line is thrown, naming $where.
function Read-RunnerLists([object[]]$said, [string]$where) {
  $out = @{}
  foreach ($line in $said) {
    $f = ([string]$line).Split("`t")
    if ($f[0] -eq 'error' -and $f.Count -ge 2) { throw ('reading the published lists on ' + $where + ': ' + $f[1]) }
    if ($f[0] -eq 'list' -and $f.Count -eq 3) { if (-not $out.ContainsKey($f[1])) { $out[$f[1]] = @() }; $out[$f[1]] += $f[2] }
  }
  $out
}
# The addresses an -AllowHost name resolves to now. One that does not
# resolve, or resolves to nothing, stops the run before any rule changes.
function Resolve-RunnerHost([string]$h) {
  $ips = @()
  try { $ips = @([Net.Dns]::GetHostAddresses($h) | ForEach-Object { $_.IPAddressToString }) } catch { throw ('-AllowHost ' + $h + ' does not resolve: ' + $_.Exception.Message) }
  if (-not $ips.Count) { throw ('-AllowHost ' + $h + ' resolves to nothing') }
  $ips
}
# What the account may reach: loopback, GitHub's web, api, git and actions
# lists (Read-RunnerLists), and $addresses (what -AllowHost resolved to). A
# list GitHub did not give stops it, so no rule is made from half the lists.
function Get-RunnerAllow([hashtable]$lists, [string[]]$addresses) {
  $allow = @('127.0.0.0/8', '::1/128')
  foreach ($k in 'web', 'api', 'git', 'actions') {
    $got = @($lists['github-' + $k] | Where-Object { $_ })
    if (-not $got.Count) { throw ('api.github.com/meta has no ' + $k + ' list, so no firewall rule was made') }
    $allow += $got
  }
  $allow + @($addresses | Where-Object { $_ })
}
'@
# The rules go into the box's own policy store, the only one its firewall
# takes rules from, with Group Policy refreshed after
# (scripts\vps\BoxFirewall.ps1, #3896).
$guardLib = (Get-ThornswoodFirewallScript) + @'
# Outbound block rules for the account alone, replacing any it had. The new
# rules are written first, each under a name of its own, and the old ones
# taken off only once every new one is in, so a write that fails part way
# (a store or Group Policy error) leaves the old rules in force and takes
# back the new ones it made (#8201). While both sets are in, the account is
# blocked from what either blocks.
function Set-RunnerFirewall([string]$acct, [string]$group, [string[]]$blocks, [int]$per = 500) {
  $sid = $(if ($acct.StartsWith('*')) { $acct.Substring(1) } else { (New-Object Security.Principal.NTAccount($acct)).Translate([Security.Principal.SecurityIdentifier]).Value })
  if (-not @($blocks).Count) { throw 'there is no address list to block, so the firewall was left as it was' }
  $old = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $group -EA SilentlyContinue | ForEach-Object { $_.Name })
  $why = 'Install-Runner.ps1 (#1306, #2161): this account reaches GitHub, loopback and the -AllowHost names only. -NetworkOnly -Remove takes it off.'
  $made = New-Object Collections.Generic.List[string]
  $n = 0
  try {
    for ($i = 0; $i -lt $blocks.Count; $i += $per) {
      $n++
      $chunk = @($blocks[$i..([Math]::Min($i + $per, $blocks.Count) - 1)])
      $name = $group + ' ' + [guid]::NewGuid().ToString()
      New-NetFirewallRule -PolicyStore $grdStore -Name $name -DisplayName ($group + ' ' + $n) -Group $group -Direction Outbound -Action Block -Profile Any -LocalUser ('D:(A;;CC;;;' + $sid + ')') -RemoteAddress $chunk -Description $why -EA Stop | Out-Null
      $made.Add($name)
    }
  } catch {
    $failed = $_.Exception.Message
    $left = @(foreach ($m in $made) { try { Remove-NetFirewallRule -PolicyStore $grdStore -Name $m -EA Stop } catch { $m } })
    throw ('firewall: rule ' + $n + ' of the new set for ' + $acct + ' could not be written (' + $failed + '), so its ' + $old.Count + ' old rule(s) in ' + $group + ' are left in force' + $(if ($left.Count) { ' beside ' + $left.Count + ' new one(s) that would not come off; the next run takes them off' } else { ' and the new ones made were taken off' }))
  }
  foreach ($o in $old) { Remove-NetFirewallRule -PolicyStore $grdStore -Name $o -EA Stop }
  if ($grdStore -eq 'localhost') { Sync-ThornswoodFirewall }
  'firewall: ' + $acct + ' may reach GitHub, this machine and what it was given only, ' + $blocks.Count + ' blocked range(s) in ' + $n + ' outbound rule(s), group ' + $group
}
function Remove-RunnerFirewall([string]$group) {
  $r = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $group -EA SilentlyContinue)
  if (-not $r.Count) { 'firewall: no rule in ' + $group; return }
  $r | ForEach-Object { Remove-NetFirewallRule -PolicyStore $grdStore -Name $_.Name }
  if ($grdStore -eq 'localhost') { Sync-ThornswoodFirewall }
  'firewall: took off ' + $r.Count + ' rule(s) in ' + $group
}
function Get-RunnerFirewall([string]$group) {
  $r = @(Get-NetFirewallRule -PolicyStore $grdStore -Group $group -EA SilentlyContinue)
  if ($r.Count) { 'firewall  ' + $r.Count + ' outbound block rule(s), ' + @($r | Where-Object { "$($_.Enabled)" -eq 'True' }).Count + ' on (group ' + $group + ')'; Test-RunnerReach $r } else { 'firewall  NO RULES: a pull request job may reach anywhere. -NetworkOnly puts them on' }
}
# The hosts a runner itself has to reach to take a job (GitHub's "Accessible
# domains by function": its essential operations, downloading actions, and
# job logs), each resolved here and checked against the account's block
# rules, so a guard that shuts its own runner out of GitHub says which host
# it shuts (3 Nov: tw-hermes-box's listener was refused at
# vstoken.actions.githubusercontent.com:443 with socket error 10013).
$grdNeeds = @('github.com', 'api.github.com', 'codeload.github.com', 'vstoken.actions.githubusercontent.com', 'broker.actions.githubusercontent.com', 'pipelines.actions.githubusercontent.com', 'results-receiver.actions.githubusercontent.com')
function ConvertTo-GuardNumber([string]$a) { $n = [bigint]0; foreach ($b in ([Net.IPAddress]::Parse($a)).GetAddressBytes()) { $n = $n * 256 + $b }; $n }
# One remote address of a rule (a, a-b, a/len or a/mask) as its first and last address.
function ConvertTo-GuardSpan([string]$a) {
  $v = $(if ($a.Contains(':')) { 6 } else { 4 })
  $bits = $(if ($v -eq 4) { 32 } else { 128 })
  if ($a.Contains('-')) { $p = $a.Split('-'); return New-Object PSObject -Property @{ V = $v; Lo = (ConvertTo-GuardNumber $p[0]); Hi = (ConvertTo-GuardNumber $p[1]) } }
  if ($a.Contains('/')) {
    $p = $a.Split('/')
    $len = $(if ($p[1] -match '^\d+$') { [int]$p[1] } else { $c = 0; foreach ($b in ([Net.IPAddress]::Parse($p[1])).GetAddressBytes()) { for ($i = 0; $i -lt 8; $i++) { if (($b -shr $i) -band 1) { $c++ } } }; $c })
    $size = [bigint]::Pow(2, $bits - $len)
    $lo = (ConvertTo-GuardNumber $p[0]); $lo = $lo - ($lo % $size)
    return New-Object PSObject -Property @{ V = $v; Lo = $lo; Hi = $lo + $size - 1 }
  }
  $n = ConvertTo-GuardNumber $a
  New-Object PSObject -Property @{ V = $v; Lo = $n; Hi = $n }
}
function Test-RunnerReach([object[]]$rules) {
  $spans = @()
  foreach ($r in $rules) { foreach ($a in @(($r | Get-NetFirewallAddressFilter).RemoteAddress)) { if ($a -and $a -ne 'Any') { $spans += ConvertTo-GuardSpan ([string]$a) } } }
  foreach ($h in $grdNeeds) {
    $ips = @()
    try { $ips = @([Net.Dns]::GetHostAddresses($h) | ForEach-Object { $_.IPAddressToString }) } catch { <# a host that does not resolve here is said on the next line #> }
    if (-not $ips.Count) { 'reach     ' + $h + ': does not resolve here'; continue }
    $said = @(foreach ($ip in $ips) {
      $n = ConvertTo-GuardNumber $ip; $v = $(if ($ip.Contains(':')) { 6 } else { 4 })
      $ip + $(if (@($spans | Where-Object { $_.V -eq $v -and $_.Lo -le $n -and $_.Hi -ge $n }).Count) { ' BLOCKED' } else { ' open' })
    })
    'reach     ' + $h + ': ' + ($said -join ', ')
  }
}
'@
. ([scriptblock]::Create($rangeLib))
# On the box: the network guard, as source. $mode is network, network-remove
# or status.
function Get-GuardScript([string]$mode, [string[]]$blocks = @()) {
  $list = '@(' + ((@($blocks) | ForEach-Object { "'" + $_ + "'" }) -join ', ') + ')'
  $head = $guardLib + "`n`$grdAcct = '" + $Account.Replace("'", "''") + "'`n`$grdGroup = '" + $guardGroup.Replace("'", "''") + "'`n`$grdStore = 'localhost'`n"
  if ($mode -eq 'status') { return $head + 'Get-RunnerFirewall $grdGroup' }
  if ($mode -eq 'network-remove') { return $head + "Remove-RunnerFirewall `$grdGroup`n" }
  if ($mode -eq 'network') { return $head + "`$grdBlocks = " + $list + "`nSet-RunnerFirewall `$grdAcct `$grdGroup `$grdBlocks`n" }
  throw ('no guard script called ' + $mode)
}
# WHERE THE LISTS ARE READ (#3312). GitHub's lists are read on the box, the
# machine the rules go on, by $listLib: its own traffic is what the rules
# hold. That also lets a cloud session run this:
# its GitHub access refuses api.github.com/meta ("sessions are bound to their
# configured repositories", 22 Oct 2026), and the box's does not. The script
# prints one line per range, which the parse below reads, and stops at the
# first thing it cannot read.
$listLib = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
function Get-RunnerLists([string]$Uri = 'https://api.github.com/meta') {
  try {
    $meta = ([Text.Encoding]::UTF8.GetString((Invoke-WebRequest -Uri $Uri -UseBasicParsing -TimeoutSec 300).RawContentStream.ToArray())).TrimStart([char]0xFEFF) | ConvertFrom-Json
    foreach ($k in 'web', 'api', 'git', 'actions') { foreach ($p in @($meta.$k | Where-Object { $_ })) { "list`tgithub-$k`t$p" } }
  } catch { "error`t" + $_.Exception.Message; exit 1 }
}
'@
# GitHub's lists, as a hashtable of name to prefixes: github-web, github-api,
# github-git and github-actions. The dry run asks no one and gives stand-ins.
function Get-PublishedLists {
  $out = @{}
  if ($DryRunTo) {
    $out['github-web'] = @('140.82.112.0/20', '2a0a:a440::/29'); $out['github-api'] = @('192.30.252.0/22')
    $out['github-git'] = @('140.82.112.0/20'); $out['github-actions'] = @('4.148.0.0/16')
    return $out
  }
  $said = @(Remote ($listLib + "`nGet-RunnerLists`n"))
  $code = $LASTEXITCODE
  $out = Read-RunnerLists $said $where
  if ($code -ne 0) { throw ('reading the published lists on ' + $where + ' stopped (exit ' + $code + '): ' + (@($said | Select-Object -Last 3) -join ' ')) }
  return $out
}
# GitHub's published lists, loopback and -AllowHost, as the ranges to block.
function Get-GuardBlocks {
  $lists = Get-PublishedLists
  $addresses = @()
  # A dry run still checks each name resolves, and writes the stand-in
  # 203.0.113.7, not real addresses, to the plan.
  foreach ($h in @($AllowHost | Where-Object { $_ })) {
    $ips = @(Resolve-RunnerHost $h)
    if ($DryRunTo) {
      $addresses += '203.0.113.7/32'
      Say ('  -AllowHost ' + $h + ': ' + ($ips -join ', ') + ' (dry run writes 203.0.113.7)') 'Yellow'
      continue
    }
    $addresses += $ips
    Say ('  -AllowHost ' + $h + ': ' + ($ips -join ', ') + ' (as of now)') 'Yellow'
  }
  Get-RunnerBlockRanges (Get-RunnerAllow $lists $addresses)
}

# Every runner service on the box, by what Windows says it is: its folder is
# the one its RunnerService.exe is in, its account the one it runs as. Then
# the old priority watchers, which belong to no one runner.
$profileLike = 'thornswood-runner*'
$lockAll = $lockLib + $watcherLib + "`n`$liveFilter = '" + $liveFilter + "'`n`$alsoDeny = " + $alsoDenyList + "`n`$leave = " + $leaveList + "`n`$profileLike = '" + $profileLike + "'`n" + @'

$ErrorActionPreference = 'Continue'
$bad = 0
foreach ($line in @(Remove-RunnerWatchers)) { $line; if ($line -like 'COULD NOT*') { $bad++ } }
$services = @(Get-CimInstance Win32_Service -Filter "Name LIKE 'actions.runner.%'" -EA SilentlyContinue)
if (-not $services.Count) { 'no runner service on this box' }
foreach ($svc in $services) {
  $exe = ('' + $svc.PathName).Trim().Trim('"')
  $root = Split-Path -Parent (Split-Path -Parent $exe)
  $acct = (('' + $svc.StartName) -split '\\')[-1]
  if ($root -notmatch '^C:\\Thornswood-Runner') { $svc.Name + ' runs from ' + $exe + ', not a Thornswood-Runner folder at the root of C:, so it was left alone'; $bad++; continue }
  if (-not $acct -or $acct -match '^(LocalSystem|LocalService|NetworkService)$') { $svc.Name + ' runs as ' + $svc.StartName + ', not an account of its own, so it was left alone'; $bad++; continue }
  try {
    Lock-RunnerRoot $root $acct
    Close-RunnerAccount $acct $root 'C:\' $liveFilter $alsoDeny $leave
  } catch { 'NOT LOCKED: ' + $svc.Name + ': ' + $_.Exception.Message; $bad++ }
  try { Set-RunnerTemp $root $svc.Name } catch { 'TEMP NOT SET: ' + $svc.Name + ': ' + $_.Exception.Message; $bad++ }
}
Show-LeftFolders 'C:\' $leave
# A removed runner's profile is not a lock, so one still left is said and
# does not fail the lock (A REMOVED ACCOUNT'S PROFILE).
Remove-LeftProfiles @($profileLike)
if ($bad) { exit 1 }
'@

# ------------------------------------------------------------ network only --
# The header's NETWORK ONLY: the firewall group for one account, nothing else.
if ($NetworkOnly) {
  if ($Status) {
    Head ('Outbound rules for ' + $Account + ' on ' + $where)
    Remote (Get-GuardScript 'status') | ForEach-Object { Say "  $_" }
    Done
  }
  if ($Remove) {
    Head ('Outbound rules for ' + $Account + ' on ' + $where + ', taken off')
    $said = @(Remote (Get-GuardScript 'network-remove'))
    $code = $LASTEXITCODE
    $said | ForEach-Object { Say "  $_" }
    if ($code -ne 0) { Die "the rules may not all be off (exit $code); the lines above say which." }
    Done
  }
  Head ('What ' + $Account + ' may reach from ' + $where)
  try { $blocks = @(Get-GuardBlocks) } catch { Die ('no firewall rule was changed: ' + $_.Exception.Message) }
  $said = @(Remote (Get-GuardScript 'network' $blocks))
  $code = $LASTEXITCODE
  $said | ForEach-Object { Say "  $_" }
  if ($code -ne 0) { Die "the firewall rules did not go on (exit $code); the lines above say which. Nothing else was changed." }
  Done
}

# ------------------------------------------------------------------ status --
# -LogFrom as the keys the runner's own lines start with ([yyyy-MM-dd HH:mm:ssZ),
# so the box compares text with text and needs no clock of its own.
$logFromKey = ''; $logToKey = ''
if ($LogFrom) {
  if (-not $Status) { Die '-LogFrom goes with -Status. Nothing was changed.' }
  $t = [datetime]::MinValue
  if (-not [datetime]::TryParseExact($LogFrom, 'yyyy-MM-ddTHH:mm', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal', [ref]$t)) { Die ('-LogFrom takes a UTC time as yyyy-MM-ddTHH:mm, not ' + $LogFrom + '. Nothing was changed.') }
  $logFromKey = $t.ToString('yyyy-MM-dd HH:mm:ss')
  $logToKey = $t.AddMinutes($LogMinutes).ToString('yyyy-MM-dd HH:mm:ss')
}
if ($Status) {
  Head 'On the VPS'
  Remote ($lockLib + $watcherLib + @"
`$ErrorActionPreference = 'SilentlyContinue'
if (Test-Path '$Root\config.cmd') { 'runner    in $Root' } else { 'runner    NOT THERE' }
`$svc = Find-RunnerService $serviceList
`$s = Get-Service -Name `$svc
if (`$s) { 'service   ' + `$svc + ', ' + `$s.Status + ', starts ' + `$s.StartType } else { 'service   NOT REGISTERED' }
`$w = Get-CimInstance Win32_Service -Filter "Name='`$svc'"
if (`$w) { 'runs as   ' + `$w.StartName }
# Only this runner's own processes: the box runs several runners, and a
# listener of another one says nothing about this one (3 Nov).
`$mine = @(Get-CimInstance Win32_Process | Where-Object { ('' + `$_.ExecutablePath) -like '$Root\bin\Runner*' })
foreach (`$c in `$mine) { `$p = Get-Process -Id `$c.ProcessId; 'process   ' + `$c.Name + ' ' + `$c.ProcessId + ', started ' + `$c.CreationDate.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss') + 'Z, at ' + `$p.PriorityClass }
if (-not `$mine.Count) { 'process   NONE of this runner''s is running' }
# Where this runner asks for its token and its jobs: the host of each URL in
# its settings, and whether it took the newer settings GitHub hands a runner
# on a session (3 Nov: tw-hermes-box's first session stopped at
# vstoken.actions.githubusercontent.com, which its guard blocks, while
# thornswood-runner, behind the same rules, created one "with migrated
# settings"). Hosts and the flow flag only; no id, key or token is read.
foreach (`$n in @('.runner', '.runner_migrated', '.credentials', '.credentials_migrated')) {
  `$f = Join-Path '$Root' `$n
  if (-not (Test-Path -LiteralPath `$f)) { 'settings  ' + `$n + ' not there'; continue }
  `$j = Get-Content -Raw -LiteralPath `$f | ConvertFrom-Json
  `$o = if (`$j.data) { `$j.data } else { `$j }
  `$hosts = @(`$o.PSObject.Properties | Where-Object { ('' + `$_.Value) -match '^https?://' } | ForEach-Object { `$_.Name + ' ' + ([uri]`$_.Value).Host })
  `$flow = @(`$o.PSObject.Properties | Where-Object { `$_.Name -match 'V2Flow' } | ForEach-Object { `$_.Name + ' ' + `$_.Value })
  'settings  ' + `$n + ', changed ' + (Get-Item -Force -LiteralPath `$f).LastWriteTimeUtc.ToString('yyyy-MM-dd HH:mm:ss') + 'Z: ' + ((`$hosts + `$flow) -join ', ')
}
if (Get-LocalUser -Name '$Account') { 'account   $Account' } else { 'account   NOT THERE' }
if (Test-Path '$Root') {
  `$a = Get-Acl -LiteralPath '$Root'
  `$wide = @(`$a.GetAccessRules(`$true, `$true, [Security.Principal.SecurityIdentifier]) | Where-Object { "`$(`$_.AccessControlType)" -eq 'Allow' -and @('S-1-5-32-545', 'S-1-1-0', 'S-1-5-11', 'S-1-3-0') -contains `$_.IdentityReference.Value })
  if (`$a.AreAccessRulesProtected -and -not `$wide.Count) { 'folder    locked: takes nothing from C:\' } else { 'folder    OPEN to every account on the box: -Lock locks it' }
}
`$old = @()
try { `$old = @(Get-RunnerWatchers) } catch { 'priority  COULD NOT LIST the scheduled tasks to look for an old watcher: ' + `$_.Exception.Message }
if (`$old.Count) { 'priority  OLD WATCHER TASK still here: ' + ((`$old | ForEach-Object { `$_.TaskName }) -join ', ') + '. -Lock takes it off' }
else { 'priority  no watcher task; the service starts the runner at normal' }
# The listener's own words on why GitHub has it online or not. Each
# Runner_*.log is named for the UTC time its process started, and a log the
# listener still holds open keeps the size and time it had when it was made in
# a folder listing (3 Nov: the service's log listed as 0 bytes at 04:53:50Z,
# the same time as config.cmd's, so a sort by time tailed config's log). So
# the logs are taken newest first by name and read through, and the service
# wrapper's lines come from where it writes them, the Application event log
# under ActionsRunnerService, which every runner on the box shares and whose
# lines name none, so they come with this runner's processes above to read
# them by. The runner masks every secret it logs.
`$d = '$Root\_diag'
`$from = '$logFromKey'; `$to = '$logToKey'
if (`$from -and (Test-Path -LiteralPath `$d)) {
  # -LogFrom: each log is named for the UTC time its listener started
  # (Runner_yyyyMMdd-HHmmss-utc.log), so the ones open in the window are
  # the last that started before it and any that started inside it. A
  # line without a time of its own (a stack trace) goes with the line
  # before it.
  `$all = @(Get-ChildItem -LiteralPath `$d -File -Filter 'Runner_*.log' | Sort-Object Name)
  `$key = { param(`$f) if (`$f.Name -match '^Runner_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-utc') { `$Matches[1] + '-' + `$Matches[2] + '-' + `$Matches[3] + ' ' + `$Matches[4] + ':' + `$Matches[5] + ':' + `$Matches[6] } else { '' } }
  `$before = @(`$all | Where-Object { `$k = & `$key `$_; `$k -and [string]::CompareOrdinal(`$k, `$from) -le 0 } | Select-Object -Last 1)
  `$inside = @(`$all | Where-Object { `$k = & `$key `$_; `$k -and [string]::CompareOrdinal(`$k, `$from) -gt 0 -and [string]::CompareOrdinal(`$k, `$to) -lt 0 })
  `$open = @(`$before + `$inside)
  if (-not `$open.Count) { 'log       no Runner_*.log in ' + `$d + ' was open from ' + `$from + 'Z (the oldest kept is ' + `$(if (`$all.Count) { `$all[0].Name } else { 'none' }) + ')' }
  foreach (`$f in `$open) {
    `$keep = New-Object System.Collections.Generic.List[string]
    `$in = `$false
    # Get-Content, as the tail below: the listener holds its log open for
    # writing, and a .NET line reader opened it allowing no other writer, so on the
    # box it could not open the open log and the window came back empty
    # (26 Nov, #6903). A log it cannot read is said, never counted as quiet.
    `$text = @(Get-Content -LiteralPath `$f.FullName -ErrorAction SilentlyContinue -ErrorVariable readErr)
    if (`$readErr) { 'log       ' + `$f.Name + ' COULD NOT BE READ: ' + `$readErr[0].Exception.Message; continue }
    foreach (`$l in `$text) {
      if (`$l -match '^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)Z') { `$at = `$Matches[1]; `$in = [string]::CompareOrdinal(`$at, `$from) -ge 0 -and [string]::CompareOrdinal(`$at, `$to) -lt 0 }
      if (`$in) { `$keep.Add(`$l) }
    }
    'log       ' + `$f.Name + ', ' + `$keep.Count + ' lines from ' + `$from + 'Z to ' + `$to + 'Z' + `$(if (`$keep.Count -gt 800) { ', the first 800:' } else { ':' })
    `$keep | Select-Object -First 800 | ForEach-Object { '  | ' + `$_ }
  }
} elseif (Test-Path -LiteralPath `$d) {
  `$logs = @(Get-ChildItem -LiteralPath `$d -File -Filter 'Runner_*.log' | Sort-Object Name | Select-Object -Last 3)
  if (`$logs.Count) {
    foreach (`$f in `$logs) {
      `$lines = @(Get-Content -LiteralPath `$f.FullName)
      'log       ' + `$f.Name + ', ' + `$lines.Count + ' lines, the last 25:'
      `$lines | Select-Object -Last 25 | ForEach-Object { '  | ' + `$_ }
    }
  } else { 'log       no Runner_*.log in ' + `$d }
} else { 'diag      no ' + `$d }
`$ra = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'ActionsRunnerService'; StartTime = (Get-Date).AddDays(-1) } -ErrorAction SilentlyContinue | Select-Object -First 12)
if (`$ra.Count) { 'service   the last lines any runner service on the box wrote in a day:'; `$ra | ForEach-Object { '  | ' + `$_.TimeCreated.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss') + 'Z ' + `$_.LevelDisplayName + ' ' + ((`$_.Message -split '\r?\n')[0]) } } else { 'service   no runner service on the box wrote a line in a day' }
`$ev = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Service Control Manager'; StartTime = (Get-Date).AddDays(-1) } -ErrorAction SilentlyContinue | Where-Object { `$_.Message -like ('*' + `$svc + '*') } | Select-Object -First 8)
if (`$ev.Count) { 'windows   what the service manager said about ' + `$svc + ' in a day:'; `$ev | ForEach-Object { '  | ' + `$_.TimeCreated.ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss') + 'Z ' + `$_.Id + ' ' + ((`$_.Message -split '\r?\n')[0]) } } else { 'windows   the service manager said nothing about ' + `$svc + ' in a day' }
"@) | ForEach-Object { Say "  $_" }
  Head 'On GitHub'
  try {
    $r = (Invoke-Gh api "repos/$Repo/actions/runners" | Out-String) | ConvertFrom-Json
    $mine = @($r.runners | Where-Object { $_.name -eq $RunnerName })
    if ($mine.Count) { foreach ($m in $mine) { Say ('  ' + $m.name + ', ' + $m.status + $(if ($m.busy) { ', running a job' } else { '' }) + ', labels ' + (($m.labels | ForEach-Object { $_.name }) -join ', ')) } }
    else { Say "  no runner called $RunnerName is registered" 'Yellow' }
  }
  catch { Say ('  could not ask GitHub: ' + $_.Exception.Message) 'Yellow' }
  Done
}

# ------------------------------------------------------------------ remove --
if ($Remove) {
  Head 'Removing the runner'
  $tok = $null
  # GitHub is told first, with a removal token of its own; with none, the
  # box would lose the runner while GitHub kept it registered (#5565), so
  # nothing is changed.
  try { $tok = (Invoke-Gh api -X POST "repos/$Repo/actions/runners/remove-token" --jq .token | Out-String).Trim() } catch { Die ('GitHub gave no removal token for ' + $RunnerName + ' (' + $_.Exception.Message + '), so it could not be told. Nothing was changed.') }
  if (-not $tok) { Die ('GitHub gave an empty removal token for ' + $RunnerName + '. Nothing was changed.') }
  # The removal token goes on ssh's standard input and reaches config.cmd in
  # its environment, never on a command line (Send-Secret.ps1, issue #451).
  # The far side's exit code decides, as for -NetworkOnly -Remove: until
  # #3214 it was not read, so two removals whose ssh was cut 8 minutes in
  # ended with exit 0 and half their lines.
  $said = @(Send-WithSecret ([string]$tok) ($lockLib + $watcherLib + "`n" + @"
`$ErrorActionPreference = 'Continue'
`$t = `$ThornswoodSecret; `$ThornswoodSecret = `$null
# Never mid-job, before GitHub is told anything (#3889).
Assert-RunnerIdle '$Root'
if ((Test-Path '$Root\config.cmd') -and `$t) {
  Push-Location '$Root'
  `$env:ACTIONS_RUNNER_INPUT_TOKEN = `$t; `$t = `$null
  & .\config.cmd remove 2>&1 | Select-Object -Last 3
  Remove-Item Env:\ACTIONS_RUNNER_INPUT_TOKEN -EA SilentlyContinue
  Pop-Location
}
Stop-RunnerHere '$Root' $serviceList
Remove-RunnerWatchers
Open-RunnerAccount '$Account' '$Root' 'C:\' '$liveFilter' $alsoDenyList
$(Get-GuardScript 'network-remove')
# What the install put outside the folder goes too: the Defender skip, which
# would leave a later folder at this path unscanned, and the account's
# profile, which Remove-LocalUser leaves (a later account of the same name
# then gets a <name>.<computer> profile beside it). Measured on the VPS on
# 20 Oct 2026: C:\Users\thornswood-runner5 and 6 left from removed runners.
# The profile goes once the account has (A REMOVED ACCOUNT'S PROFILE).
if (@((Get-MpPreference -EA SilentlyContinue).ExclusionPath) -contains '$Root') {
  try { Remove-MpPreference -ExclusionPath '$Root' -EA Stop; 'Defender scans $Root again' } catch { 'COULD NOT take off the Defender skip for $Root' + ': ' + `$_.Exception.Message }
}
Remove-LocalUser -Name '$Account' -EA SilentlyContinue
Remove-LeftProfiles @('$Account', '$Account.*')
Remove-Item -LiteralPath '$Root' -Recurse -Force -EA SilentlyContinue
if (Test-Path '$Root') { 'the folder is still there, something holds a file in it' } else { 'runner, account and folder removed' }
"@))
  $code = $LASTEXITCODE
  $said | ForEach-Object { Say "  $_" }
  if ($code -ne 0) { Die "the removal did not say it finished (exit $code); the lines above say how far it got, and -Status says what is left." }
  # What GitHub says now: config.cmd remove prints its own lines and the box's
  # part goes on, so the registration is read back rather than assumed.
  try { $left = @(((Invoke-Gh api "repos/$Repo/actions/runners" --paginate --slurp | Out-String) | ConvertFrom-Json) | ForEach-Object { $_.runners } | Where-Object { [string]$_.name -eq $RunnerName }) }
  catch { Die ('the box''s part finished, but GitHub did not list the runners of ' + $Repo + ' to show ' + $RunnerName + ' gone: ' + $_.Exception.Message) }
  if ($DryRunTo) { $left = @() }
  if ($left.Count) { Die ($RunnerName + ' is off the box but still registered on ' + $Repo + ' (' + [string]$left[0].status + '); config.cmd remove''s lines above say why.') }
  Say ('  GitHub lists no runner called ' + $RunnerName + ' on ' + $Repo) 'Green'
  Done
}

# -------------------------------------------------------------------- lock --
if ($Lock) {
  Head 'Every runner on the box, locked'
  $said = @(Remote $lockAll)
  $code = $LASTEXITCODE
  $said | ForEach-Object { Say "  $_" }
  if ($code -ne 0) { Die "the lock did not finish for every runner (exit $code); the lines above say which." }
  Done
}

# ----------------------------------------------------------------- install --
# RENEW ONLY through the gate (THROUGH THE DEPLOY GATE): an install there is
# for a runner records\pr-build-runners.json names, or one GitHub already
# has registered under this name, put back in its place. A runner nobody
# wrote down is a pull request to a record first.
if ($FromGate) {
  $named = @(@($prRecord.runners) | ForEach-Object { [int]$_ }) -contains $Number
  if (-not $named) {
    $known = @()
    try { $known = @(((Invoke-Gh api "repos/$Repo/actions/runners" --paginate --slurp | Out-String) | ConvertFrom-Json) | ForEach-Object { $_.runners } | ForEach-Object { [string]$_.name }) }
    catch { Write-Host ('STOP. GitHub did not list the runners of ' + $Repo + ': ' + $_.Exception.Message + ' Nothing was changed.') -ForegroundColor Red; exit 1 }
    if ($known -notcontains $RunnerName) { Write-Host ('STOP. ' + $RunnerName + ' is in no runner record and not registered on ' + $Repo + ', and the gate only puts back a runner that is. A new runner goes into a records\*-runners.json by pull request first. Nothing was changed.') -ForegroundColor Red; exit 1 }
  }
}
Head 'The runner release'
# Pin (#1372): do not follow releases/latest. Bump these two together after
# checking https://github.com/actions/runner/releases and the win-x64 SHA in
# that release's notes (<!-- BEGIN SHA win-x64 --> ... <!-- END SHA win-x64 -->).
$version = '2.337.0'
$sha = '1150692AFA94E71F872017E254EA55B6EECE1EECE3FE7E3A6D4C93D0A1B85CFC'
if ($version -notmatch '^\d+\.\d+\.\d+$') { Die "Pinned actions/runner version is nonsense: $version" }
if ($sha -notmatch '^[0-9A-F]{64}$') { Die "Pinned actions/runner SHA-256 is nonsense: $sha" }
$zipName = "actions-runner-win-x64-$version.zip"
$zipUrl = "https://github.com/actions/runner/releases/download/v$version/$zipName"
Say "  actions/runner $version (pinned), SHA-256 $sha" 'Green'

Head "What the build check needs, on $where"
$need = Remote @"
`$env:PATH = [Environment]::GetEnvironmentVariable('PATH','Machine')
foreach (`$c in 'pwsh','node','python','git') {
  `$g = Get-Command `$c -EA SilentlyContinue
  if (`$g) { 'HAVE ' + `$c + ' ' + `$g.Source } else { 'MISSING ' + `$c }
}
`$pf86 = `${env:ProgramFiles(x86)}
`$vw = Join-Path `$pf86 'Microsoft Visual Studio\Installer\vswhere.exe'
`$msb = `$null
if (Test-Path `$vw) { `$msb = @(& `$vw -latest -products '*' -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\MSBuild.exe' 2>`$null | Where-Object { `$_ -and (`$_ -notmatch '\\amd64\\|\\arm64\\') }) | Select-Object -First 1; if (`$LASTEXITCODE -ne 0) { throw ('vswhere.exe failed (exit ' + `$LASTEXITCODE + ')') } }
if (`$msb) { 'HAVE msbuild ' + `$msb } else { 'MISSING msbuild' }
`$ref = Join-Path `$pf86 'Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1'
if (Test-Path (Join-Path `$ref 'mscorlib.dll')) { 'HAVE net481refs ' + `$ref } else { 'MISSING net481refs' }
try { Add-Type -AssemblyName PresentationFramework; 'HAVE wpf' } catch { 'MISSING wpf' }
"@
$needCode = $LASTEXITCODE
if ($needCode -ne 0) { Die ("The prerequisite check failed (exit $needCode). No registration token or install was attempted.") }
$need | ForEach-Object { Say "  $_" }
$missing = @($need | Where-Object { "$_" -like 'MISSING *' } | ForEach-Object { "$_".Substring(8) })
if ($missing.Count) {
  $missingNames = $missing -join ', '
  $how = @()
  if ($missing -contains 'pwsh' -or $missing -contains 'node' -or $missing -contains 'git') { $how += ".\scripts\vps\Remote.ps1 -File .\scripts\vps\Bootstrap-VPS.ps1 -Arguments '-IncludeGit'   (PowerShell 7, Node, Git, for all users; from this machine, it runs on the VPS)" }
  if ($missing -contains 'python') { $how += '.\scripts\deploy\Install-Bot.ps1   (Python for all users; the bot needs it anyway)' }
  if ($missing -contains 'msbuild' -or $missing -contains 'net481refs') { $how += ".\scripts\vps\Remote.ps1 -File .\scripts\vps\Bootstrap-VPS.ps1 -Arguments '-IncludeBuildTools -SkipFirewall'   (MSBuild and the .NET Framework 4.8.1 reference assemblies the launcher builds with, #498)" }
  if ($missing -contains 'wpf') { $how += 'the box needs Windows Server with the Desktop Experience and .NET Framework 4.8; that is not a script' }
  Die ("$where is missing " + $missingNames + ". Nothing was installed. Put them there with:" + [Environment]::NewLine + '    ' + ($how -join ([Environment]::NewLine + '    ')))
}

Head 'Registration token'
$token = (Invoke-Gh api -X POST "repos/$Repo/actions/runners/registration-token" --jq .token | Out-String).Trim()
if (-not $token) { Die "GitHub gave no registration token. gh has to be signed in as somebody who administers $Repo." }
Say '  got one, good for an hour, not shown' 'Green'

# The network (WHAT A PULL REQUEST JOB MAY REACH; NETWORK ONLY's rules,
# Patrick, 11 Oct 2026): until 27 Oct 2026 an install put none on, and
# runner 4 took jobs with no outbound limit until a -NetworkOnly run after it
# (#3956).
Head 'What a job may reach'
try { $guard = Get-GuardScript 'network' @(Get-GuardBlocks) } catch { Die ('nothing was installed: ' + $_.Exception.Message) }
Say '  GitHub''s address lists fetched; every other address is blocked for the account' 'Green'

Head "Installing it on $where"
# The token goes on ssh's standard input (Send-Secret.ps1, issue #451): on no
# command line and in no file on either machine. Until then it was written
# into this script, which is long enough to go up as a file, so it sat in
# C:\Windows\Temp on the VPS while the install ran.
$out = Send-WithSecret $token ($lockLib + $watcherLib + "`n" + @"
`$ErrorActionPreference = 'Stop'
`$regToken = `$ThornswoodSecret; `$ThornswoodSecret = `$null
if (-not `$regToken) { throw 'NOTHING ARRIVED on standard input, so there is no registration token. Nothing was installed.' }
`$root = '$Root'
`$acct = '$Account'
# The service's name, read further down (the read back at the end). #4599 took this line out with the old stop, and
# the read back then listed every service on the box (#3889, 30 Oct).
`$svc = '$service'

# A runner already here is taken off first, so a second run replaces it:
# never one in the middle of a job, and never by halves (Assert-RunnerIdle and
# Stop-RunnerHere, #3889). Before the account's password changes, so a refusal
# leaves the old service and the password it was registered with as they were.
Assert-RunnerIdle `$root
Stop-RunnerHere `$root $serviceList

# The account. In Users and nothing else. A password nobody ever sees: made
# here, set, handed to config.cmd for the service, and dropped. Letters and
# digits only: config.cmd is a batch file, and cmd.exe reads & | % ^ < > in
# its arguments as its own, and the .NET generator used before put them in
# (25 Sep). Upper, lower and digit each at least once, which the box's
# password rule wants.
`$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
function Pick([string]`$from, [int]`$n) {
  `$bytes = New-Object byte[] `$n
  `$rng.GetBytes(`$bytes)
  -join (`$bytes | ForEach-Object { `$from[`$_ % `$from.Length] })
}
`$up = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; `$lo = 'abcdefghijkmnopqrstuvwxyz'; `$dg = '23456789'
`$pw = (Pick `$up 1) + (Pick `$lo 1) + (Pick `$dg 1) + (Pick (`$up + `$lo + `$dg) 37)
`$sec = ConvertTo-SecureString `$pw -AsPlainText -Force
# The description is at most 48 characters; New-LocalUser refuses a longer
# one, which stopped the first install on 25 Sep.
if (Get-LocalUser -Name `$acct -EA SilentlyContinue) {
  Set-LocalUser -Name `$acct -Password `$sec -PasswordNeverExpires `$true
  'account ' + `$acct + ' was there, new password set'
} else {
  # A removed account must not acquire a suffixed duplicate profile.
  `$left = @(Remove-LeftProfiles @(`$acct, (`$acct + '.*')))
  `$left
  if (@(`$left | Where-Object { "`$_" -like 'LEFT *' }).Count) { throw ('Nothing was installed: a new ' + `$acct + ' would get a second profile beside the one above. Restart the VPS (scripts\vps\Set-TimeWait.ps1 -Restart) and run this again.') }
  New-LocalUser -Name `$acct -Password `$sec -PasswordNeverExpires -UserMayNotChangePassword -Description 'Thornswood build check runner' | Out-Null
  Add-LocalGroupMember -Group 'Users' -Member `$acct -EA SilentlyContinue
  'account ' + `$acct + ' made'
}

# Every live Thornswood folder is closed to it: read and write both, and
# -AlsoDeny's besides. Dumps is left to Lock-VpsFolders.ps1 (the header's
# CRASH DUMPS). The same Close-RunnerAccount -Lock runs, so the two can never
# disagree again.
Close-RunnerAccount `$acct `$root 'C:\' '$liveFilter' $alsoDenyList $leaveList
# The guard above, before the runner can take a job.
$guard

# Everything config.cmd reads as "already configured": actions/runner keeps a
# runner moved to the broker as .runner_migrated and .credentials_migrated, and
# a reinstall that left those got "Cannot configure the runner because it is
# already configured" (#3889, runner 3, 30 Oct).
`$oldConfig = @('.runner', '.runner_migrated', '.credentials', '.credentials_migrated', '.credentials_rsaparams') | ForEach-Object { Join-Path `$root `$_ }
foreach (`$f in `$oldConfig) { if (Test-Path -LiteralPath `$f) { Remove-Item -LiteralPath `$f -Force -EA Stop } }
`$left = @(`$oldConfig | Where-Object { Test-Path -LiteralPath `$_ })
if (`$left.Count) { throw ('the old configuration is still there: ' + (`$left -join ', ')) }
if (-not (Test-Path `$root)) { New-Item -ItemType Directory -Path `$root -Force | Out-Null }
# Locked before config.cmd writes GitHub's credentials into it.
Lock-RunnerRoot `$root `$acct
# Before the service first starts, so its first job already has it (#3117).
Set-RunnerTemp `$root '$service'

# The runner itself, checked before it is unpacked.
if (-not (Test-Path (Join-Path `$root 'bin\Runner.Listener.exe')) -or -not (Test-Path (Join-Path `$root 'version-$version.txt'))) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  `$zip = Join-Path `$env:TEMP '$zipName'
  Invoke-WebRequest -UseBasicParsing -Uri '$zipUrl' -OutFile `$zip
  `$got = (Get-FileHash -LiteralPath `$zip -Algorithm SHA256).Hash
  if (`$got -ne '$sha') {
    Remove-Item -LiteralPath `$zip -Force -EA SilentlyContinue
    throw ('actions/runner $version does not match the SHA-256 GitHub published for it, so it was not installed. Got ' + `$got)
  }
  Remove-Item -Path (Join-Path `$root 'bin'), (Join-Path `$root 'externals') -Recurse -Force -EA SilentlyContinue
  Expand-Archive -LiteralPath `$zip -DestinationPath `$root -Force
  Remove-Item -LiteralPath `$zip -Force
  Get-ChildItem `$root -Filter 'version-*.txt' | Remove-Item -Force
  Set-Content -LiteralPath (Join-Path `$root 'version-$version.txt') -Value '$version'
  'downloaded actions/runner $version, checksum matched'
} else { 'actions/runner $version already unpacked' }

# Windows Defender scans every process a test starts, several hundred per
# check, which was most of its five minutes. The runner's own folder only;
# every live C:\Thornswood-* folder stays scanned. The repository is
# private, so what runs here is the team's own code.
try { Add-MpPreference -ExclusionPath `$root -EA Stop; 'Defender skips ' + `$root } catch { 'Defender exclusion not set: ' + `$_.Exception.Message }

# Its own folder is the one place it may write.
& icacls.exe `$root /grant (`$acct + ':(OI)(CI)M') /T /C /Q 2>&1 | Out-Null

# The token and the account's password reach config.cmd in its environment,
# not its arguments, so neither is in the box's process list (issue #451).
# The runner reads ACTIONS_RUNNER_INPUT_<argument> for any argument not given
# and clears it once read (actions/runner, CommandSettings.cs).
Push-Location `$root
`$env:ACTIONS_RUNNER_INPUT_TOKEN = `$regToken
`$env:ACTIONS_RUNNER_INPUT_WINDOWSLOGONPASSWORD = `$pw
try {
  `$cfg = & .\config.cmd --unattended --url 'https://github.com/$Repo' --name '$RunnerName' --labels '$registerLabels' --work '_work' --replace --runasservice --windowslogonaccount (".\" + `$acct) 2>&1
  `$code = `$LASTEXITCODE
} finally {
  Remove-Item Env:\ACTIONS_RUNNER_INPUT_TOKEN, Env:\ACTIONS_RUNNER_INPUT_WINDOWSLOGONPASSWORD -EA SilentlyContinue
}
Pop-Location
`$pw = `$null; `$sec = `$null; `$regToken = `$null
`$cfg | Where-Object { "`$_" -match 'Runner successfully|Settings Saved|Service .* started|error|Error|failed' } | ForEach-Object { '  config: ' + "`$_".Trim() }
if (`$code -ne 0) { throw ('config.cmd stopped with ' + `$code) }

# Normal priority, from the service: the service control manager starts
# RunnerService.exe at Normal, I/O priority 2 and memory priority 5, and
# Runner.Listener, Runner.Worker and every job inherit it. The task an
# older install registered to set it every five minutes goes (the header's
# NO PRIORITY TASK, #1969).
Remove-RunnerWatchers
Start-Sleep -Seconds 5
`$s = Get-Service -Name `$svc -EA SilentlyContinue
if (`$s) { 'service ' + `$s.Status } else { 'SERVICE NOT FOUND' }
foreach (`$p in (Get-Process Runner.Listener -EA SilentlyContinue)) { 'listener at ' + `$p.PriorityClass }
"@)
$installCode = $LASTEXITCODE
$out | ForEach-Object { Say "  $_" }
$token = $null
if ($installCode -ne 0) { Die "The install stopped (exit $installCode). Read the errors above." }
if ("$out" -notmatch 'service Running') { Die 'The runner service is not running. The lines above say where it stopped; .\scripts\deploy\Install-Runner.ps1 -Status shows what is there.' }

Head 'GitHub'
# GitHub shows the runner online once its listener has connected, a few
# seconds after the service starts; how long that takes is on GitHub's side,
# outside this script, so GitHub is asked every 3 seconds until it says so,
# for a minute at most. Until #2357 this was a fixed 10 second wait and one
# ask, and the wait ran in every -DryRunTo too, where the stand-in answers at
# once: nine of them in the dry-run harness, 90 of its 100 seconds in the
# nightly.
$askUntil = (Get-Date).AddSeconds(60)
while ($true) {
  $r = (Invoke-Gh api "repos/$Repo/actions/runners" --paginate --slurp | Out-String) | ConvertFrom-Json
  $mine = @($r | ForEach-Object { $_.runners } | Where-Object { $_.name -eq $RunnerName })
  if (($mine.Count -and "$($mine[0].status)" -eq 'online') -or (Get-Date) -ge $askUntil) { break }
  Start-Sleep -Seconds 3
}
if ($mine.Count -ne 1 -or "$($mine[0].status)" -ne 'online') { Die "The service runs but GitHub did not list exactly one online runner called $RunnerName within a minute. Run -Status to ask again." }
Say ('  ' + $mine[0].name + ' is ' + $mine[0].status) 'Green'

# Every runner, this one included, so adding one leaves all of them locked.
Head 'Every runner on the box, locked'
$said = @(Remote $lockAll)
$code = $LASTEXITCODE
$said | ForEach-Object { Say "  $_" }
if ($code -ne 0) { Die "the runner is installed, but the lock did not finish for every runner (exit $code); the lines above say which. .\scripts\deploy\Install-Runner.ps1 -Lock tries again without touching any runner." }
Say ''
Say '  GitHub hands it a waiting build check, nightly or release build as soon as it is free.' 'Gray'
Done
