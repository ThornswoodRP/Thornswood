<#
  test-4921-reaccept-day-play.ps1

      pwsh -NoProfile -File launcher/tests/test-4921-reaccept-day-play.ps1

  Issue #4921. With a record of the terms, the privacy policy and the rules
  on disk, the launcher asks the site whether a page changed since it was
  accepted (Acceptance.Recheck) and asks again for only that page. Two
  things were wrong with it:

  1. The window said a page "has changed since you accepted it. Read what
     changed" but named no day, and its link was the whole page. The site
     sends the day each wording last changed with the page (/api/page's
     changed), and the launcher kept only the text. Now the day is read and
     named, and each changed page also links its changes.
  2. The recheck runs off the window thread after the window opens, up to
     three eight second fetches, and nothing in the Play gate waited on it,
     so Play could start the game before the question that should stop it.
     Now Play, StartPlay and the button all wait on termsChecking, which is
     set before the recheck starts and cleared only with its answer.

  Builds the whole launcher with the .NET SDK (Add-LauncherType -Launcher,
  tests/Launcher-Csc.ps1) for 1, and reads Shell.Run, the button and the two
  ways into Play for 2. No window, no site, no browser.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. ([IO.Path]::Combine($Repo, 'tests', 'Launcher-Csc.ps1'))
$script:pass = 0; $script:fail = 0
function Yes([string]$what, [bool]$cond) {
    if ($cond) { $script:pass++; Write-Host "PASS  $what" } else { $script:fail++; Write-Host "FAIL  $what" }
}
function Done {
    Write-Host ''
    Write-Host ("{0} passed, {1} failed" -f $script:pass, $script:fail)
    if ($script:fail) { exit 1 } else { exit 0 }
}
$app = [IO.Path]::Combine($Repo, 'launcher', 'app')
function Src([string]$name) {
    $p = [IO.Path]::Combine($app, $name)
    if (-not [IO.File]::Exists($p)) { return '' }
    return [IO.File]::ReadAllText($p).Replace("`r`n", "`n")
}
function Body([string]$text, [string]$signature) {
    $at = $text.IndexOf($signature)
    if ($at -lt 0) { return '' }
    $open = $text.IndexOf('{', $at); $depth = 0
    for ($i = $open; $i -lt $text.Length; $i++) {
        if ($text[$i] -eq '{') { $depth++ } elseif ($text[$i] -eq '}') { $depth--; if ($depth -eq 0) { return $text.Substring($at, $i - $at + 1) } }
    }
    return ''
}
$shell = Src 'Shell.cs'; $play = Src 'ShellPlay.cs'; $chars = Src 'ShellChars.cs'; $terms = Src 'ShellTerms.cs'; $acc = Src 'Acceptance.cs'

# ---- 2. Play waits for the recheck ------------------------------------------
$run = Body $shell 'static void Run('
$setAt = $run.IndexOf('termsChecking = true;')
$queueAt = $run.IndexOf('ThreadPool.QueueUserWorkItem', [Math]::Max(0, $setAt))
$showAt = $run.IndexOf('win.Show();')
Yes '2 the hold is set before the recheck is started, and before the window shows' ($setAt -gt 0 -and $queueAt -gt $setAt -and $showAt -gt $setAt)
Yes '2 it is let go only with the recheck''s answer, and not after a decline' (
    $run -match 'if \(ok\) Dispatcher\.UIThread\.Post\(TermsChecked\);' -and
    $run -match 'ok = Acceptance\.Recheck\(' -and $run -match 'if \(!ok\)\s*\{\s*try \{ Dispatcher\.UIThread\.Invoke\(\(Action\)Quit\); \}')
$runCode = [regex]::Replace($run, '(?m)//.*$', '')
Yes '2 a recheck that throws is no answer: ok starts false, so the finally does not let Play go' (
    $runCode -match 'bool ok = false, answered = false;' -and $runCode -notmatch 'bool ok = true;')
Yes '2 answered is set only once Recheck has returned' ($runCode -match '(?s)ok = Acceptance\.Recheck\(.*?\}\);\s*answered = true;')
Yes '2 the throw is told to the window, which keeps the hold' ($runCode -match 'else if \(!answered\) Dispatcher\.UIThread\.Post\(TermsFailed\);')
$failed = Body $terms 'static void TermsFailed()'
Yes '2 TermsFailed keeps Play held, says why in the log, and draws Play' (
    $failed -match 'termsCheckFailed = true;\s*Log\(TermsHeldLine\);\s*DrawStatus\(\);' -and $failed -notmatch 'termsChecking = false')
Yes '2 after a failure the held line says Play stays off, not that it comes back' ($terms -match '(?s)TermsHeldLine => termsCheckFailed\s*\?\s*"The launcher could not finish checking[^"]*Play stays off')
$checked = Body $terms 'static void TermsChecked()'
Yes '2 TermsChecked clears the hold and draws Play again' ($checked -match 'termsChecking = false;\s*DrawStatus\(\);')
$termsCode = [regex]::Replace($terms, '(?m)//.*$', '')
Yes '2 the hold is no timer or wait: nothing in ShellTerms.cs counts time' ($terms.Length -gt 0 -and $termsCode -notmatch 'Timer|Sleep|Delay|Wait')
Yes '2 the Play button stays off while the recheck runs' ((Body $shell 'static bool DrawStatus()') -match 'btnPlay\.IsEnabled = [^;]*!termsChecking;')
Yes '2 Play refuses while the recheck runs, whatever called it' ((Body $play 'static async Task PlayAsync()') -match 'if \(termsChecking\) \{ Log\(TermsHeldLine\); return; \}')
Yes '2 StartPlay refuses first, before Discord or the folder' ((Body $chars 'static async Task StartPlayAsync()') -match '\{\s*(//[^\n]*\n\s*)*if \(termsChecking\) \{ Log\(TermsHeldLine\); return; \}')

# ---- 1. the day, and what changed ------------------------------------------
$asm = $null
try { $asm = Add-LauncherType -Launcher }
catch { Write-Host ('      ' + $_.Exception.Message) }
Yes '1 the launcher builds the way the project builds it' ($null -ne $asm)
if ($null -eq $asm) { Done }
$T = $asm.GetType('Thornswood.Acceptance', $true)
$flags = [Reflection.BindingFlags]'Public, NonPublic, Static'
$day = $T.GetMethod('Day', $flags)
Yes '1 Acceptance reads the day the site sends' ($null -ne $day)
if ($null -eq $day) { Done }
Yes '1 the site''s 2026-11-30 is named as the pages name it, 30 November 2026' ($day.Invoke($null, @('2026-11-30')) -eq '30 November 2026')
Yes '1 none sent, or not a day, names none' ($null -eq $day.Invoke($null, @([string]$null)) -and $null -eq $day.Invoke($null, @('soon')))

$doc = '{"md":"a page that says \"changed\": \"1999-01-01\" in it","html":"<p>\"changed\":\"1999-01-01\"</p>","sha256":"ab","changed":"2026-11-30"}'
$js = $T.GetMethod('JsonString', $flags, $null, [Type[]]@([string], [string], [bool]), $null)
Yes '1 the day is the answer''s own changed, not the same words inside the page''s text' ($js.Invoke($null, @($doc, 'changed', $true)) -eq '2026-11-30')
Yes '1 a page the site has no day for (changed: null) has none' ($null -eq $js.Invoke($null, @('{"md":"x","changed":null}', 'changed', $true)))
$fetch = $T.GetMethod('FetchShas', $flags, $null, [Type[]]@([string[]]), $null)
Yes '1 the fetch hands back each page''s day with its hash' ($null -ne $fetch -and (Body $acc 'public static string[] FetchShas(string[] days)') -match 'days\[i\] = JsonString\(doc, "changed", true\);')
Yes '1 the recheck passes the days to the question' ($acc -match 'Func<bool\[\], string\[\], bool> ask' -and $acc -match '!ask\(changed, days\)')

$saying = $T.GetMethod('Saying', $flags, $null, [Type[]]@([bool[]], [string[]]), $null)
$one = $saying.Invoke($null, @([bool[]]@($false, $true, $false), [string[]]@($null, '2026-11-30', $null)))
Yes "1 the window names the day the page changed ($one)" ($one -match '^The Privacy Policy \(changed 30 November 2026\) has changed since you accepted it\.')
$two = $saying.Invoke($null, @([bool[]]@($true, $false, $true), [string[]]@('2026-10-26', $null, $null)))
Yes "1 each changed page with its own day, and one with none named plainly ($two)" ($two -match '^The Terms and Conditions \(changed 26 October 2026\) and the Rules have changed since you accepted them\.')

$isPage = $T.GetMethod('IsPage', $flags)
$history = $T.GetMethod('HistoryOf', $flags)
$hist = [string]$history.Invoke($null, @(1))
Yes "1 each page's changes are its file's history ($hist)" ($hist -eq 'https://github.com/ThornswoodRP/Thornswood/commits/main/site/data/site/privacy.md')
Yes '1 the window may open that history' ([bool]$isPage.Invoke($null, @($hist)))
Yes '1 and nothing else on GitHub' (-not [bool]$isPage.Invoke($null, @('https://github.com/ThornswoodRP/Thornswood')) -and -not [bool]$isPage.Invoke($null, @($hist + '?x')))
$build = Body $acc 'static Control Build('
Yes '1 a changed page''s row links what changed, named for a screen reader' (
    $build -match 'if \(only != null\)' -and $build -match 'changes\.Content = "See what changed";' -and
    $build -match 'AutomationProperties\.SetName\(changes, ChangesNames\[i\]\);' -and $build -match 'OpenPage\(historyUrl\)')
Yes '1 the window says it with the days' ($build -match 'say\.Text = Saying\(only, days\);')
Yes '1 Shell hands the days to the window' ($shell.Contains('Acceptance.Ask(which, days, win)'))
Done
