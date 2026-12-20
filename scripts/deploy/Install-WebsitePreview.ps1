[CmdletBinding()]
param([switch]$Status)
$ErrorActionPreference='Stop'
# Executed on the box by the fixed deploy gate, from its trusted main tree.
if ($env:THORNSWOOD_GATE -ne '1') { throw 'Run Install-WebsitePreview through the deploy gate.' }
. (Join-Path $PSScriptRoot 'ServiceAccount.ps1')
. (Join-Path $PSScriptRoot '..\vps\Lock-Folder.ps1')
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$root='C:\Thornswood-Preview'
$secretRoot='C:\Thornswood-Preview-Secrets'
$task='Thornswood Website Preview'
$origin='dev-preview.thornswood.net'
$snapshot='b191e74541df12049ad9a0e5858ff37906ee81bc'
if($Status){
    $running=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
    Write-Host ('Preview task: '+ $(if($running){$running.State}else{'absent'}))
    Write-Host ('Preview key provisioned: '+(Test-Path (Join-Path $secretRoot 'key.txt') -PathType Leaf))
    try {$r=Invoke-WebRequest -Uri 'http://127.0.0.1:43935/' -Headers @{Host=$origin} -SkipHttpErrorCheck -TimeoutSec 5;Write-Host ('Anonymous local response: '+[int]$r.StatusCode)}catch{Write-Host 'Anonymous local response: unavailable'}
    return
}
# Exact reviewed commit only. Nothing in this snapshot is executed as the
# deploy account. Copy the tracked application assets into a separate root.
$git=(Get-Command git.exe -ErrorAction Stop).Source
$stage=Join-Path $root ('stage-'+[guid]::NewGuid().ToString('N'))
foreach($folder in @($root,$secretRoot)){
    if(!(Test-Path -LiteralPath $folder)){New-Item -ItemType Directory -Path $folder | Out-Null}
    if((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Preview directory is a reparse point.'}
    Lock-ThornswoodFolder -Path $folder -Only
}
& $git -C $repo fetch --quiet --depth 1 --no-tags origin $snapshot
if($LASTEXITCODE){throw 'Could not fetch the exact reviewed site snapshot.'}
$actual=(& $git -C $repo rev-parse FETCH_HEAD).Trim()
if($actual -ne $snapshot){throw 'Fetched snapshot does not match the approved commit.'}
$allow=@('site/server.js','site/lib','site/public','site/data/site','site/data/help.md','site/data/tests.md')
$listing=@(& $git -C $repo ls-tree -r $snapshot -- @allow)
if($LASTEXITCODE -or !$listing.Count){throw 'Cannot list preview snapshot files.'}
foreach($line in $listing){if($line -notmatch '^100644 blob [0-9a-f]{40}\t(?:site/server\.js|site/(?:lib|public|data/site)/[^\x00-\x1f]+|site/data/(?:help|tests)\.md)$'){throw 'Unexpected file or non-regular mode in preview snapshot.'}}
New-Item -ItemType Directory -Path $stage | Out-Null
$zip=Join-Path $stage 'snapshot.zip'
& $git -C $repo archive --format=zip --output=$zip $snapshot -- @allow
if($LASTEXITCODE){throw 'Could not archive the approved fixture assets.'}
Expand-Archive -LiteralPath $zip -DestinationPath $stage
Remove-Item -LiteralPath $zip -Force
Copy-Item -LiteralPath (Join-Path $repo 'scripts/dev/Hosted-Preview.js') -Destination (Join-Path $stage 'Hosted-Preview.js')
$node=(Get-Command node.exe -ErrorAction Stop).Source
& $node --check (Join-Path $stage 'Hosted-Preview.js')
if($LASTEXITCODE){throw 'Preview entrypoint does not parse.'}
# The production task already has its private task SID. Refuse a broad
# service principal and grant the separate key only to those exact tasks.
$docsSid=Get-ThornswoodTaskSid 'Thornswood Docs'
if(!$docsSid){throw 'Production Docs task does not have its own service SID.'}
$previewSid=Get-ThornswoodTaskSidFromName $task
$principal=New-ThornswoodServicePrincipal
$action=New-ScheduledTaskAction -Execute $node -Argument ('"'+(Join-Path $stage 'Hosted-Preview.js')+'"') -WorkingDirectory $stage
$trigger=New-ScheduledTaskTrigger -AtStartup
$settings=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
if((Get-ThornswoodTaskSid $task) -ne $previewSid){throw 'Preview task SID registration did not match.'}
$launcher=Install-ThornswoodOwnerLaunch
$action=New-ThornswoodOwnedAction -Launcher $launcher -Sid $previewSid -Execute $node -Argument ('"'+(Join-Path $stage 'Hosted-Preview.js')+'"') -WorkingDirectory $stage
Set-ScheduledTask -TaskName $task -Action $action | Out-Null
Grant-ThornswoodServiceFolder -Root $root -Sid $previewSid | Out-Null
Grant-ThornswoodServiceFolder -Root $stage -Sid $previewSid | Out-Null
Grant-ThornswoodServiceFolder -Root (Join-Path $stage 'site') -Sid $previewSid | Out-Null
$denied=Test-ThornswoodServiceCannotReach -Paths (Get-ThornswoodServiceNeverReach -Own $root -Box 'C:\') -Sids @($previewSid)
if($denied){throw 'Preview task has unexpected access to a game or service private folder.'}
$keyPath=Join-Path $secretRoot 'key.txt'
if(!(Test-Path -LiteralPath $keyPath)){
    $bytes=New-Object byte[] 32
    $random=[Security.Cryptography.RandomNumberGenerator]::Create()
    try{$random.GetBytes($bytes)}finally{$random.Dispose()}
    [IO.File]::WriteAllText($keyPath,([BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()),(New-Object Text.UTF8Encoding($false)))
    [Array]::Clear($bytes,0,$bytes.Length)
}
if((Get-Item -LiteralPath $keyPath).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Preview key is a reparse point.'}
foreach($item in @($secretRoot,$keyPath)){
    $acl=Get-Acl -LiteralPath $item
    $acl.SetAccessRuleProtection($true,$false)
    foreach($rule in @($acl.GetAccessRules($true,$false,[Security.Principal.SecurityIdentifier]))){$acl.RemoveAccessRuleSpecific($rule)}
    foreach($sid in @('S-1-5-18','S-1-5-32-544',$docsSid,$previewSid)){
        $right=if($sid -in @($docsSid,$previewSid)){'ReadAndExecute'}else{'FullControl'}
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid),$right,'Allow'))
    }
    Set-ThornswoodServiceAcl $item $acl
}
Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
$response=$null
Start-ScheduledTask -TaskName $task
$until=(Get-Date).AddSeconds(30)
do{
    try{$response=Invoke-WebRequest -Uri 'http://127.0.0.1:43935/' -Headers @{Host=$origin} -SkipHttpErrorCheck -TimeoutSec 3;if([int]$response.StatusCode -eq 403){break}}catch{ Write-Verbose ('Preview readiness probe: '+$_.Exception.Message) }
    Start-Sleep -Seconds 1
}while((Get-Date) -lt $until)
if(!$response -or [int]$response.StatusCode -ne 403){throw 'Fixture did not answer with the expected anonymous refusal.'}
Write-Host "Website preview fixture active at snapshot $snapshot; anonymous request 403."
