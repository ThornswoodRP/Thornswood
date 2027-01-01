<#
  test-3202-auto-update.ps1

  #3202. Automatic updates are on by default and actually update. Patrick,
  21 Oct, 6:30 PM: "the app needs to auto update by default and fix the auto
  update as I believe it's not working".

  The cause, measured in the source before this: Config.AutoUpdate was
  already on unless config.json says false, but the only code that read it
  was the end of OnVersionDoc, behind installWhenSeen, which only the game
  closing for an update set. An update found when the launcher opened, or
  seen by the feed watch while it sat open, waited on the card for a press
  of Install now. The setting's own words said something else again: "Check
  for updates when the launcher opens", a check that always runs (#937).

  What this holds, by the source:

    1. The default. Config.AutoUpdate is on unless config.json holds an
       explicit false, so a fresh install and an older config.json with no
       key both have it on, and launcher\config.example.json says true.
    2. Every update check's answer is followed by UpdateBySelf, and Scan
       and Fix are not (Scan only looks; Fix takes the update itself, last).
    3. UpdateBySelf takes the update with one press of Install now
       (UpdateNow) when the setting is on and an update is waiting. It
       leaves it while the launcher's own game runs (the check after the
       game closes comes back here; since #5608 nothing closes it),
       while an update is going in, and while a Skyrim the launcher did not
       start is open, and it never takes the update RunUpdate tried last a
       second time by itself.
    4. installWhenSeen is gone: with the setting on every check takes the
       update, so the flag had nothing left to say.
    5. RunUpdate runs one update at a time, and clears that when the update
       failed; one that went in closes the launcher.
    6. The setting says what it does, and that the check always runs.
#>
[CmdletBinding()]
param([string]$Repo)

$ErrorActionPreference = 'Stop'
$Here = $PSScriptRoot
if (-not $Here) { $Here = Split-Path -Parent $MyInvocation.MyCommand.Definition }
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $Here) }

$script:pass = 0
$script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" }
    else { $script:fail++; Write-Host "FAIL  $what" }
}

# Line ends as git checked them out: CRLF on a runner, LF in some worktrees.
function Src([string]$path) { [IO.File]::ReadAllText($path) -replace "`r`n", "`n" }
$App = Join-Path $Repo 'launcher\app'
$cfg = Src (Join-Path $App 'Config.cs')
$upd = Src (Join-Path $App 'ShellUpdate.cs')
$shell = Src (Join-Path $App 'Shell.cs')
$sf = Src (Join-Path $App 'ShellScanFix.cs')
$play = Src (Join-Path $App 'ShellPlay.cs')
$xaml = Src (Join-Path $Repo 'launcher\app\MainWindow.axaml')
$example = Src (Join-Path $Repo 'launcher\config.example.json')

function Body([string]$text, [string]$head) {
    [regex]::Match($text, '(?s)' + [regex]::Escape($head) + '(.*?)\n        \}\n').Groups[1].Value
}

# ---- 1: the default ---------------------------------------------------------------
Yes 'AutoUpdate is a nullable that starts on' ($cfg.Contains('[JsonInclude, JsonPropertyName("AutoUpdate")] public bool? AutoUpdateSetting = true;'))
Yes 'and only an explicit false is off, so a config.json without the key has it on' ($cfg -match 'get \{ return AutoUpdateSetting != false; \}')
Yes 'launcher\config.example.json has it on' ($example -match '"AutoUpdate":\s*true')

# ---- 2: who asks ------------------------------------------------------------------
$check = Body $upd 'static void CheckUpdatesBackground(bool loud)'
Yes 'every update check''s answer is followed by UpdateBySelf' ($check -match 'LauncherAnswer\(asked, launcher, launcherNote, launcherWhy, loud\);\s*UpdateBySelf\(\);')
# Play held on a launcher behind its channel takes the update too (#10247).
$hold = Body $upd 'static async Task<bool> PlayWaitsForUpdate()'
Yes 'and so is Play on a launcher behind its channel' ($hold -match 'if \(cfg\.AutoUpdate\) UpdateBySelf\(\);')
Yes 'and nothing else calls it: not Scan''s or Fix''s reading of the feed' (([regex]::Matches(($upd + $shell + $sf + $play), 'UpdateBySelf\(\);')).Count -eq 2)

# ---- which channel an answer is about (#10475)
$shown = Body $upd 'static void ShowUpdate(bool sayUpToDate)'
Yes 'an answer with nothing to install names the channel it asked, in Settings and in the log' ($shown -match 'string on = cfg\.IsDev \? "Dev" : "Main";' -and $shown -match 'SayUpdateState\("Up to date with " \+ on' -and $shown -match 'Log\("Up to date with " \+ on')

# ---- 3: what it does --------------------------------------------------------------
$self = Body $upd 'static void UpdateBySelf()'
Yes 'UpdateBySelf exists' ($self.Length -gt 0)
function Before([string]$a, [string]$b) { $i = $self.IndexOf($a); $j = $self.IndexOf($b); ($i -ge 0) -and ($j -ge 0) -and ($i -lt $j) }
Yes 'it does nothing with the setting off' (Before 'if (!cfg.AutoUpdate) return;' 'UpdateNow();')
Yes 'or with nothing waiting' (Before 'if (!updatePending || pendingLauncher == null) return;' 'UpdateNow();')
Yes 'it leaves the update to the in-play clock while the game runs' (Before 'if (playing) return;' 'UpdateNow();')
Yes 'and to the update already going in' (Before 'if (updating) return;' 'UpdateNow();')
Yes 'it never closes a Skyrim the launcher did not start' (Before 'if (Checks.GameRunning())' 'UpdateNow();')
Yes 'it never takes the update tried last a second time' (Before 'if (updateTried != null && updateTried == pendingLauncher.Version)' 'UpdateNow();')
Yes 'and otherwise it is one press of Install now' ($self -match 'Log\("Installing it now, because automatic updates are on \(Settings, Updates\)\."\);\s*UpdateNow\(\);\s*$')

# ---- 4: installWhenSeen is gone -------------------------------------------------------
Yes 'installWhenSeen is gone from the launcher' (-not ($upd + $shell + $sf).Contains('installWhenSeen'))
$ovd = (Body $upd 'static void LauncherAnswer(bool asked, Updater.LauncherUpdate launcher, string note, string why, bool loud)') + (Body $upd 'static void ShowUpdate(bool sayUpToDate)')
Yes 'LauncherAnswer and ShowUpdate only paint the answer and start no update themselves' ($ovd.Length -gt 0 -and -not ($ovd -match 'RunUpdate\(|UpdateNow\('))
# Since #5608 nothing closes the game for an update: the check waits for the
# game to close and runs then.
$finish = Body $shell 'static void FinishGameSession()'
Yes 'the game closing runs an update check' ($finish.Contains('CheckUpdatesBackground(false);') -and $shell -notmatch 'closedForUpdate')

# ---- 5: one update at a time --------------------------------------------------------
$run = Body $upd 'static async Task RunUpdateAsync(Action<bool> after)'
$guard = $run.IndexOf('if (updating) {')
$set = $run.IndexOf('updating = true;')
Yes 'RunUpdate refuses a second update while one is going in' ($guard -ge 0 -and $guard -lt $set)
Yes 'and marks one only once the game is out of the way' ($run.IndexOf('if (!await ClearStuckGame(true)) return;') -lt $set)
# An update that went in closes the launcher for Velopack to start the new
# one (#4825), so only the failure has a launcher left to clear it in.
Yes 'and clears it when the update failed; one that went in closes the launcher' (([regex]::Matches($run, 'updating = false;')).Count -eq 1 -and $run -match 'win\.Close\(\);')

# ---- 6: the words -------------------------------------------------------------------
Yes 'the setting says it installs, not that it checks' ($xaml -match '<CheckBox x:Name="ChkAutoUpdate"[^>]*Content="Install updates by themselves"'  -and -not $xaml.Contains('Check for updates when the launcher opens'))
Yes 'and the check beside it runs whatever it is set to' ($xaml.Contains('x:Name="BtnCheckNow"'))

Write-Host ''
Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail -gt 0) { exit 1 }
exit 0
