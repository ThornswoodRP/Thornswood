# Exercise the published smoke check's verdict without starting the launcher.
$ErrorActionPreference = 'Stop'
$smoke = Join-Path $PSScriptRoot '../release/Test-LauncherStarts.ps1'
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($smoke, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors -join "`n") }
$check = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-SmokeFeedProblem' }, $true)
if (-not $check) { Write-Host 'FAIL  the smoke check never checks its startup and poll request log'; Write-Host '0 passed, 1 failed'; exit 1 }
. ([scriptblock]::Create($check.Extent.Text))
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$app = Join-Path $repo 'launcher/app'
$guarded = '(?ms)^#if THORNSWOOD_SMOKE\r?\n.*?(?:^#else\r?\n(.*?))?^#endif[^\r\n]*'
$fail = 0
$pass = 0
$skipped = 0
foreach ($name in 'Http.cs', 'ReleaseNews.cs', 'ShellUpdate.cs', 'VeloUpdate.cs') {
    $source = Get-Content -LiteralPath (Join-Path $app $name) -Raw
    $ordinary = $source -replace $guarded, '$1'
    if ($ordinary -match 'THORNSWOOD_SMOKE_FEED_DIR|SmokeAnswer|SmokeFeed') {
        Write-Host "FAIL  $name still has fixture code in an ordinary build"
        $fail++
    } else { Write-Host "PASS  $name leaves fixture code out of an ordinary build"; $pass++ }
}
# The poll proves itself by reading the Deployments again, so in the start
# check's build one read of them must serve less than the poll's gap there;
# a read that served a whole minute left the 30 s check with no poll read.
$shell = Get-Content -LiteralPath (Join-Path $app 'ShellUpdate.cs') -Raw
$velo = Get-Content -LiteralPath (Join-Path $app 'VeloUpdate.cs') -Raw
$pollGap = $null; $fresh = $null
if ($shell -match 'LauncherPoll = TimeSpan\.FromMinutes\((\d+)\)' ) { $minutes = [int]$Matches[1]
    if ($shell -match '(?s)#if THORNSWOOD_SMOKE\s*Thread\.Sleep\(\(launcherCheckFailed \? LauncherMinGap : LauncherPoll\) / (\d+)\)') { $pollGap = $minutes * 60.0 / [int]$Matches[1] } }
if ($velo -match '(?s)#if THORNSWOOD_SMOKE\s*static readonly TimeSpan DeployedFresh = TimeSpan\.FromSeconds\((\d+)\);') { $fresh = [double]$Matches[1] }
if ($null -ne $pollGap -and $null -ne $fresh -and $fresh -lt $pollGap) { Write-Host "PASS  in the start check's build a Deployments read serves $fresh s, less than the poll's $pollGap s, so the poll reads them again"; $pass++ }
else { Write-Host "FAIL  in the start check's build a Deployments read must serve less than the poll's gap (read serves [$fresh] s, poll every [$pollGap] s)"; $fail++ }
$start = 'fixture startup deployments'
$poll = 'fixture poll deployments'
function Check($name, $got, $want) {
    if ($got -eq $want) { Write-Host "PASS  $name"; $script:pass++ }
    else { Write-Host "FAIL  $name | got [$got], wanted [$want]"; $script:fail++ }
}
Check 'startup and poll both read the fixture' (Get-SmokeFeedProblem @($start, $poll)) $null
Check 'a window with no reads is not proof' (Get-SmokeFeedProblem @()) 'no startup read from the smoke feed'
Check 'startup alone is not proof of the poll' (Get-SmokeFeedProblem @($start)) 'no poll read from the smoke feed'
Check 'poll alone is not proof of startup' (Get-SmokeFeedProblem @($poll)) 'no startup read from the smoke feed'
Check 'a production feed request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, 'refused GET thornswood.net/feed/version.json', $poll)) 'unexpected update request: refused GET thornswood.net/feed/version.json'
Check 'a production watch request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, $poll, 'refused GET thornswood.net/feed-dev/watch')) 'unexpected update request: refused GET thornswood.net/feed-dev/watch'
Check 'an unhandled release request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, $poll, 'refused GET api.github.com/repos/ThornswoodRP/Thornswood/releases/assets/1')) 'unexpected update request: refused GET api.github.com/repos/ThornswoodRP/Thornswood/releases/assets/1'

$http = Get-Content -LiteralPath (Join-Path $app 'Http.cs') -Raw
Check 'fixture matching does not accept path suffixes' ($http -notmatch 'path\.EndsWith\("/(deployments|releases)"') $true
Check 'a request not handled by the fixture reaches the shared client' ($http -match '(?s)SmokeAnswer\(request\);\s*if \(fixture != null\) return fixture;\s*#endif\s*using .*?Client\.Send\(request,') $true

. (Join-Path (Join-Path $repo 'tests') 'Launcher-Csc.ps1')
if (Test-Path -LiteralPath $LauncherDotnet) {
    # Call the transport fixture directly so even a broken test cannot send
    # these planted destinations to the network. CI runs the actual exe.
    $app = Join-Path $repo 'launcher/app'
    $stub = 'namespace Thornswood { static class Updater { public const string Version = "0.0.0"; } static class Failure { public static string Why(string where, System.Exception ex) => ex.Message; } }'
    $work = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-5751-' + [Guid]::NewGuid().ToString('n'))
    $saved = $env:THORNSWOOD_SMOKE_FEED_DIR
    try {
        [void][IO.Directory]::CreateDirectory($work)
        [IO.File]::WriteAllText((Join-Path $work 'deployments.json'), '[]')
        [IO.File]::WriteAllText((Join-Path $work 'releases.json'), '[{}]')
        $env:THORNSWOOD_SMOKE_FEED_DIR = $work
        $httpPath = Join-Path $app 'Http.cs'
        # Http.cs connects through Reach.cs (#8908).
        $reachPath = Join-Path $app 'Reach.cs'
        $ordinaryAsm = Add-LauncherType -Source $stub -File $httpPath, $reachPath
        $ordinaryHttp = $ordinaryAsm.GetType('Thornswood.Http', $true)
        # A string here binds to GetMethod(string, Type[]) in PowerShell.
        $flags = [Reflection.BindingFlags]::NonPublic -bor [Reflection.BindingFlags]::Static
        Check 'the ordinary transport has no fixture method even with the variable set' ($null -eq $ordinaryHttp.GetMethod('SmokeAnswer', $flags)) $true
        $source = "#define THORNSWOOD_SMOKE`n" + [IO.File]::ReadAllText($httpPath)
        $asm = Add-LauncherType -Source @($stub, $source) -File $reachPath
        $answer = $asm.GetType('Thornswood.Http', $true).GetMethod('SmokeAnswer', $flags)
        foreach ($row in @(
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood/deployments?environment=main&per_page=20'; Status = 200; Body = '[]' },
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood/releases?per_page=100&page=1'; Status = 200; Body = '[{}]' },
            @{ Url = 'https://api.github.com/repos/example/project/deployments'; Status = $null },
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood-other/releases'; Status = $null },
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood/contents/releases'; Status = $null },
            @{ Url = 'https://example.invalid/feed/version.json'; Status = $null },
            @{ Url = 'https://thornswood.net/terms'; Status = $null },
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood/releases/assets/1'; Status = 503 },
            @{ Url = 'https://api.github.com/repos/ThornswoodRP/Thornswood/deployments'; Method = 'POST'; Status = 503 },
            @{ Url = 'https://thornswood.net/feed/version.json'; Status = 503 },
            @{ Url = 'https://thornswood.net/feed-dev/watch'; Status = 503 }
        )) {
            $method = if ($row.Method) { [Net.Http.HttpMethod]::new($row.Method) } else { [Net.Http.HttpMethod]::Get }
            $request = [Net.Http.HttpRequestMessage]::new($method, $row.Url)
            try {
                $response = $answer.Invoke($null, [object[]]@($request))
                try {
                    $status = if ($null -ne $response) { [int]$response.StatusCode }
                    Check ("fixture decision for $method " + $row.Url) $status $row.Status
                    if ($row.Body -and $status -eq 200) { Check 'the fixture returns the expected local bytes' $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() $row.Body }
                } finally { if ($null -ne $response) { $response.Dispose() } }
            } finally { $request.Dispose() }
        }
        $observed = @(Get-Content -LiteralPath (Join-Path $work 'requests.log'))
        Check 'only the expected fixture hits and refusals are logged' ($observed -join '|') (@(
            $start, 'fixture startup releases',
            'refused GET api.github.com/repos/ThornswoodRP/Thornswood/releases/assets/1',
            'refused POST api.github.com/repos/ThornswoodRP/Thornswood/deployments',
            'refused GET thornswood.net/feed/version.json', 'refused GET thornswood.net/feed-dev/watch'
        ) -join '|')
    } finally {
        $env:THORNSWOOD_SMOKE_FEED_DIR = $saved
        Remove-Item -LiteralPath $work -Recurse -Force
    }
} else {
    Write-Host 'SKIP  the compiled transport cases need the launcher .NET SDK'; $skipped++
}
Write-Host ("$pass passed, $fail failed" + $(if ($skipped) { ", $skipped skipped" }))
if ($fail) { exit 1 }
exit 0
