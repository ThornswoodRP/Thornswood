# Exercise the published smoke check's verdict without starting the launcher.
$ErrorActionPreference = 'Stop'
$smoke = Join-Path $PSScriptRoot '../release/Test-LauncherStarts.ps1'
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($smoke, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors -join "`n") }
$check = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-SmokeFeedProblem' }, $true)
if (-not $check) { Write-Host 'FAIL  the smoke check never checks its startup and poll request log'; exit 1 }
. ([scriptblock]::Create($check.Extent.Text))
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$app = Join-Path $repo 'launcher/app'
$guarded = '(?ms)^#if THORNSWOOD_SMOKE\r?\n.*?(?:^#else\r?\n(.*?))?^#endif[^\r\n]*'
$fail = 0
foreach ($name in 'Http.cs', 'ReleaseNews.cs', 'ShellUpdate.cs') {
    $source = Get-Content -LiteralPath (Join-Path $app $name) -Raw
    $ordinary = $source -replace $guarded, '$1'
    if ($ordinary -match 'THORNSWOOD_SMOKE_FEED_DIR|SmokeAnswer|SmokeFeed') {
        Write-Host "FAIL  $name still has fixture code in an ordinary build"
        $fail++
    } else { Write-Host "PASS  $name leaves fixture code out of an ordinary build" }
}
$start = 'fixture startup deployments'
$poll = 'fixture poll deployments'
function Check($name, $got, $want) {
    if ($got -eq $want) { Write-Host "PASS  $name" }
    else { Write-Host "FAIL  $name | got [$got], wanted [$want]"; $script:fail++ }
}
Check 'startup and poll both read the fixture' (Get-SmokeFeedProblem @($start, $poll)) $null
Check 'a window with no reads is not proof' (Get-SmokeFeedProblem @()) 'no startup read from the smoke feed'
Check 'startup alone is not proof of the poll' (Get-SmokeFeedProblem @($start)) 'no poll read from the smoke feed'
Check 'poll alone is not proof of startup' (Get-SmokeFeedProblem @($poll)) 'no startup read from the smoke feed'
Check 'a production feed request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, 'refused GET thornswood.net/feed/version.json', $poll)) 'unexpected update request: refused GET thornswood.net/feed/version.json'
Check 'a production watch request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, $poll, 'refused GET thornswood.net/feed-dev/watch')) 'unexpected update request: refused GET thornswood.net/feed-dev/watch'
Check 'an unhandled release request fails even with both fixture reads' (Get-SmokeFeedProblem @($start, $poll, 'refused GET api.github.com/repos/example/project/releases/assets/1')) 'unexpected update request: refused GET api.github.com/repos/example/project/releases/assets/1'

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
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
        $env:THORNSWOOD_SMOKE_FEED_DIR = $work
        $httpPath = Join-Path $app 'Http.cs'
        $ordinaryAsm = Add-LauncherType -Source $stub -File $httpPath
        $ordinaryHttp = $ordinaryAsm.GetType('Thornswood.Http', $true)
        # A string here binds to GetMethod(string, Type[]) in PowerShell.
        $flags = [Reflection.BindingFlags]::NonPublic -bor [Reflection.BindingFlags]::Static
        Check 'the ordinary transport has no fixture method even with the variable set' ($null -eq $ordinaryHttp.GetMethod('SmokeAnswer', $flags)) $true
        $source = "#define THORNSWOOD_SMOKE`n" + [IO.File]::ReadAllText($httpPath)
        $asm = Add-LauncherType -Source @($stub, $source)
        $answer = $asm.GetType('Thornswood.Http', $true).GetMethod('SmokeAnswer', $flags)
        foreach ($row in @(
            @{ Url = 'https://api.github.com/repos/example/project/deployments'; Status = 200 },
            @{ Url = 'https://thornswood.net/feed/version.json'; Status = 503 },
            @{ Url = 'https://thornswood.net/feed-dev/watch'; Status = 503 }
        )) {
            $request = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Get, $row.Url)
            try {
                $response = $answer.Invoke($null, [object[]]@($request))
                try {
                    Check ('the fixture answers ' + $row.Url) ([int]$response.StatusCode) $row.Status
                    if ($row.Status -eq 200) { Check 'the fixture returns the local bytes' $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() '[]' }
                } finally { $response.Dispose() }
            } finally { $request.Dispose() }
        }
        $observed = @(Get-Content -LiteralPath (Join-Path $work 'requests.log'))
        Check 'the real fixture logs each refused feed and watch request' (Get-SmokeFeedProblem ($observed + $poll)) 'unexpected update request: refused GET thornswood.net/feed/version.json; refused GET thornswood.net/feed-dev/watch'
    } finally {
        $env:THORNSWOOD_SMOKE_FEED_DIR = $saved
        Remove-Item -LiteralPath $work -Recurse -Force
    }
} else {
    Write-Host 'SKIP  the compiled transport cases need the launcher .NET SDK'
}
if ($fail) { exit 1 }
exit 0
