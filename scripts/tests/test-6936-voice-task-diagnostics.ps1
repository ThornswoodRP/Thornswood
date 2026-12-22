<#
  #6936. Run the actual voice harness try/catch with scheduled-task stand-ins.
  No real tasks are registered, removed or started. Injected operations must
  remain failures and report their stage, safe alias, location and error code.
#>
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$tokens = $null; $errors = $null
$harness = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'test-voice-stray-tasks.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors | Out-String) }
$runtime = @($harness.FindAll({ param($n)
    $n -is [Management.Automation.Language.TryStatementAst] -and $n.Body.Extent.Text.Contains("'create-folders'")
}, $true))
$add = @($harness.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Add-Task' }, $true))
if ($runtime.Count -ne 1 -or $add.Count -ne 1) { throw 'Expected one actual runtime block and Add-Task helper' }
$installer = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'scripts/deploy/Install-Voice.ps1'), [ref]$tokens, [ref]$errors)
$sent = @($installer.FindAll({ param($n) $n -is [Management.Automation.Language.ExpandableStringExpressionAst] -and $n.Value -match 'function StartIt' }, $true))
$inner = [Management.Automation.Language.Parser]::ParseInput($sent[0].Value, [ref]$tokens, [ref]$errors)
$fn = @($inner.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'RemoveStrayTasks' }, $true))

function Run-Case([string]$kind, [string]$alias) {
    $base = Join-Path ([IO.Path]::GetTempPath()) ('thornswood-stray-diag-' + [Guid]::NewGuid().ToString('N'))
    $resolved = [IO.Path]::GetFullPath($base)
    if (-not $resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected stand-in path' }
    $Root = Join-Path $base 'Thornswood-Voice'; $otherRoot = Join-Path $base 'Thornswood-Voice-Dev'
    $TaskName = 'stand-in own'
    $names = [ordered]@{stray='stand-in stray';byPath='stand-in byPath';own=$TaskName;other='stand-in other'}
    $node = 'stand-in node'; $me = 'stand-in principal'; $taskFolderName = 'stand-in nested folder'; $fixtureFolder = $null
    $tasks = [ordered]@{}; $calls = [Collections.Generic.List[string]]::new()
    $state = @{injected=$false;pass=0;fail=0;failure='';flags=@();kind=$kind;failName=''}
    if ($alias) { $state.failName = $names[$alias] }
    function Yes([string]$what, [bool]$condition) {
        if ($condition) { $state.pass++ } else { $state.fail++; $state.failure=$what }
    }
    function New-ScheduledTaskAction { param($Execute,$Argument,$WorkingDirectory) [pscustomobject]@{Execute=$Execute;Arguments=$Argument;WorkingDirectory=$WorkingDirectory} }
    function New-ScheduledTaskPrincipal { param($UserId,$LogonType) [pscustomobject]@{} }
    function New-ScheduledTaskSettingsSet { param([switch]$Hidden) [pscustomobject]@{Hidden=[bool]$Hidden} }
    function Register-ScheduledTask {
        [CmdletBinding()]param($TaskName,$TaskPath,$Action,$Principal,$Settings)
        $calls.Add('register:' + $TaskName)
        if ($kind -eq 'register' -and $TaskName -eq $names[$alias] -and -not $state.injected) {
            $state.injected=$true
            Write-Error -Exception ([IO.IOException]::new('injected sharing probe', -2147024864)) -Message 'injected sharing probe'
            return
        }
        $task = [pscustomobject]@{
           Name=$TaskName; State=4; Calls=$calls
           Definition=@{Actions=@([pscustomobject]@{
               Type=0; Path=$Action.Execute; Arguments=$Action.Arguments; WorkingDirectory=$Action.WorkingDirectory
           })}
        }
        $task | Add-Member -MemberType ScriptMethod -Name Stop -Value { param($Flags) $this.Calls.Add('stop:' + $this.Name) }
        $tasks[$TaskName] = $task
    }
    function New-FixtureFolder([string[]]$members, $child) {
        $folder = [pscustomobject]@{Members=$members;Child=$child;Tasks=$tasks;State=$state;Calls=$calls}
        $folder | Add-Member -MemberType ScriptMethod -Name GetFolders -Value { param($Flags) $this.Child }
        $folder | Add-Member -MemberType ScriptMethod -Name GetTasks -Value {
            param($Flags)
            $this.State.flags += $Flags
            if ($this.State.kind -eq 'enumeration-error') {
                throw [IO.FileNotFoundException]::new('injected enumeration failure')
            }
            foreach ($member in $this.Members) { $this.Tasks[$member] }
        }
        $folder | Add-Member -MemberType ScriptMethod -Name GetTask -Value {
            param($Name)
            if (-not $this.Tasks.Contains($Name)) { throw [IO.FileNotFoundException]::new('task gone') }
            $this.Tasks[$Name]
        }
        $folder | Add-Member -MemberType ScriptMethod -Name DeleteTask -Value {
            param($Name,$Flags)
            $this.Calls.Add('delete:' + $Name)
            if ($Name -eq $this.State.failName -and -not $this.State.injected) {
                if ($this.State.kind -eq 'remove') {
                    $this.State.injected=$true
                    throw [IO.IOException]::new('injected sharing probe', -2147024864)
                }
                if ($this.State.kind -eq 'gone') {
                    $this.State.injected=$true
                    $this.Tasks.Remove($Name)
                    throw [IO.FileNotFoundException]::new('task gone after enumeration')
                }
            }
            if (-not $this.Tasks.Contains($Name)) { throw [IO.FileNotFoundException]::new('task gone') }
            $this.Tasks.Remove($Name)
        }
        $folder
    }
    $child = New-FixtureFolder @($names.byPath, $names.other)
    $scheduler = [pscustomobject]@{Root=(New-FixtureFolder @($names.stray, $names.own) $child)}
    $scheduler.Root | Add-Member -MemberType ScriptMethod -Name CreateFolder -Value { param($Name) $this.Child }
    $scheduler.Root | Add-Member -MemberType ScriptMethod -Name DeleteFolder -Value { param($Name,$Flags) }
    $scheduler | Add-Member -MemberType ScriptMethod -Name Connect -Value {}
    $scheduler | Add-Member -MemberType ScriptMethod -Name GetFolder -Value { param($Path) $this.Root }
    function New-Object {
        param([string]$ComObject)
        if ($ComObject -ne 'Schedule.Service') { throw 'Unexpected fixture object' }
        $scheduler
    }
    # The harness reads and takes off its own tasks through tests\ScratchTask.ps1
    # (#7414), by name, so its stand-ins read and change the same tasks.
    function Test-ScratchTask([string]$Name) { $tasks.Contains($Name) }
    function Get-ScratchTaskFolder { $scheduler.Root }
    $script:ScratchTaskNotThere = -2147024894
    function Remove-ScratchTask([string[]]$Name) { foreach ($n in $Name) { $calls.Add('unregister:' + $n); $tasks.Remove($n) } }
    $captured = @(& {
        . ([scriptblock]::Create($add[0].Extent.Text))
        & ([scriptblock]::Create($runtime[0].Extent.Text))
    } 6>&1)
    $events = @($captured | Where-Object { $_ -is [Management.Automation.InformationRecord] -and $_.ToString().StartsWith('VOICE_TASK_FAILURE ') } | ForEach-Object { $_.ToString().Substring(19) | ConvertFrom-Json })
    [pscustomobject]@{pass=$state.pass;fail=$state.fail;failure=$state.failure;events=$events;calls=@($calls);injected=$state.injected;
        flags=$state.flags}
}
$pass=0; $fail=0
function Check([string]$what,[bool]$condition) {
    if ($condition) { $script:pass++; Write-Host ('PASS  ' + $what) }
    else { $script:fail++; Write-Host ('FAIL  ' + $what) }
}
$ok=Run-Case '' ''
Check 'actual runtime block retains all five successful behavior checks' ($ok.pass -eq 5 -and $ok.fail -eq 0 -and $ok.events.Count -eq 0)
Check 'actual installer removes both strays and keeps own and adjacent-root tasks' (@($ok.calls | Where-Object { $_ -like 'stop:*' }).Count -eq 2 -and $ok.calls -contains 'stop:stand-in stray' -and $ok.calls -contains 'stop:stand-in byPath')
Check 'both the root and nested folder include hidden tasks' ($ok.flags.Count -eq 2 -and ($ok.flags -join ',') -eq '1,1')
foreach ($case in @(@('register','stray'),@('register','byPath'),@('remove','stray'))) {
    $result=Run-Case $case[0] $case[1]
    Check ('injected operation remains one original harness failure: ' + ($case -join '/')) ($result.injected -and $result.fail -eq 1 -and $result.failure -match 'injected sharing probe')
    Check ('failure identifies the actual stage: ' + ($case -join '/')) ($result.events.Count -eq 1 -and $result.events[0].stage -eq $(if ($case[0] -eq 'register') {'register'} else {'remove-strays'}))
    if ($result.events.Count -eq 1) {
        $event=$result.events[0]
        Check 'failure records location stack and original exception HResult' ($event.position.Length -gt 0 -and $event.stack.Length -gt 0 -and $event.hResult -eq -2147024864 -and $event.message -match 'injected sharing probe')
        Check 'only a safe alias is reported, with unknown identity left explicit' ($event.taskAlias -in @('stray','byPath','own','other','unavailable') -and ($case[0] -ne 'register' -or $event.taskAlias -eq $case[1]))
        Check 'diagnostic record omits principal and complete task definitions' (($event | ConvertTo-Json -Compress) -notmatch 'stand-in principal|WorkingDirectory|Actions')
    }
}
$unavailable=Run-Case 'enumeration-error' ''
Check 'an enumeration error fails cleanup and leaves tasks alone' ($unavailable.fail -eq 1 -and $unavailable.events.Count -eq 1 -and $unavailable.events[0].stage -eq 'remove-strays' -and $unavailable.failure -match 'injected enumeration failure' -and -not ($unavailable.calls -like 'stop:*'))
$gone=Run-Case 'gone' 'stray'
Check 'a stray already deleted by another process does not prevent removing the next one' ($gone.injected -and $gone.events.Count -eq 0 -and $gone.calls -contains 'delete:stand-in byPath')
Write-Host ("{0} passed, {1} failed" -f $pass,$fail)
if ($fail) { exit 1 }
