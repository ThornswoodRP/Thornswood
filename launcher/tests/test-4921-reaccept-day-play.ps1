<#
  test-4921-reaccept-day-play.ps1

      pwsh -NoProfile -File launcher/tests/test-4921-reaccept-day-play.ps1

  Issue #4921. With a record of the terms, the privacy policy and the rules
  on disk, the launcher asks the site whether a page changed since it was
  accepted (Acceptance.Recheck) and asks again for only that page.

  The window said a page "has changed since you accepted it. Read what
  changed" but named no day, and its link was the whole page. The site
  sends the day each wording last changed with the page (/api/page's
  changed), and the launcher kept only the text. Now the day is read and
  named, and each changed page also links its changes.

  Play waiting for the answer is main's CheckTerms (ShellLook.cs): Play
  needs termsAccepted, which only the answer sets, and
  test-prior-acceptance.ps1 holds that. This holds that CheckTerms hands
  the days to the window.

  Builds the whole launcher with the .NET SDK (Add-LauncherType -Launcher,
  tests/Launcher-Csc.ps1), and reads ShellLook.cs. No window, no site, no
  browser.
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
$look = Src 'ShellLook.cs'; $acc = Src 'Acceptance.cs'

# ---- the days reach the window -------------------------------------------
Yes '1 CheckTerms hands each changed page''s day to the window' ($look.Contains('(which, days) => Dispatcher.UIThread.Invoke(() => Acceptance.Ask(which, days, win))'))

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
Done
