# #10428: an installed relay's task moves to the current service launcher, and
# its own scripts become the checkout's (#10467).
# The functions and the step's own lines run as written, over a scheduler,
# firewall and launcher that are stand-ins. No real task, service, key, port or
# box is touched, and the files are inert ones in a scratch folder.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$repo=Split-Path -Parent $PSScriptRoot
$pass=0;$fail=0;$ran=@{}
function Yes($n,[bool]$ok){$script:ran[$ending]++;if($ok){$script:pass++;Write-Host "PASS  ${ending}: $n"}else{$script:fail++;Write-Host "FAIL  ${ending}: $n"}}
function Why([scriptblock]$a){try{$null=& $a;return ''}catch{return $_.Exception.Message}}
function Read-Script([string]$text){
 $tokens=$null;$parseErrors=$null
 $read=[Management.Automation.Language.Parser]::ParseInput($text,[ref]$tokens,[ref]$parseErrors)
 if($parseErrors.Count){throw 'The installer''s text does not parse.'}
 return $read
}
function Get-Exits([string]$text){(Read-Script $text).FindAll({param($node)$node -is [Management.Automation.Language.ExitStatementAst]},$true)}

# Git checks a .ps1 file out with CRLF on Windows and LF on Linux, so every
# check runs over the installer's text both ways, on either machine. The files
# are loaded again each time because the checks below stand in for some of them.
$installer=[IO.File]::ReadAllText((Join-Path $repo 'scripts/turn/Install-PionRelay.ps1')).Replace("`r`n","`n")
foreach($ending in 'LF','CRLF'){
. (Join-Path $repo 'scripts/turn/PionHost.ps1')
. (Join-Path $repo 'scripts/deploy/ServiceAccount.ps1')
. (Join-Path $repo 'scripts/vps/ServerHold.ps1')
$ast=Read-Script $(if($ending -ceq 'CRLF'){$installer.Replace("`n","`r`n")}else{$installer})
$steps=@($ast.ParamBlock.Parameters | Where-Object {$_.Name.VariablePath.UserPath -eq 'Step'})[0].Attributes | Where-Object {$_.TypeName.Name -eq 'ValidateSet'} | ForEach-Object {$_.PositionalArguments.Value}
Yes 'the installer takes -Step MoveLauncher' ($steps -ccontains 'MoveLauncher')

# The lines every step after Stage runs, up to and with Verify's, as written.
# exit would end this harness with code 0, so each one is return here, found by
# the parser and not by how its line ends.
$lines=@($ast.EndBlock.Statements)
$from=-1;$to=-1
for($i=0;$i -lt $lines.Count;$i++){
 if($from -lt 0 -and $lines[$i].Extent.Text.StartsWith('$state=')){$from=$i}
 if($lines[$i].Extent.Text.StartsWith('if($Step -eq ''Verify'')')){$to=$i}
}
if($from -lt 0 -or $to -le $from){throw 'The shared checks and Verify were not found in Install-PionRelay.ps1.'}
$body=($lines[$from..$to] | ForEach-Object {$_.Extent.Text}) -join "`n"
foreach($found in @(Get-Exits $body | Sort-Object {$_.Extent.StartOffset} -Descending)){
 $body=$body.Remove($found.Extent.StartOffset,$found.Extent.EndOffset-$found.Extent.StartOffset).Insert($found.Extent.StartOffset,'return')
}
if(@(Get-Exits $body).Count){throw "${ending}: an exit is still in the installer's text, and it would end this harness early."}
$run=[scriptblock]::Create($body)

$scratch=Join-Path ([IO.Path]::GetTempPath()) ('tw-10428-'+[guid]::NewGuid().ToString('n'))
$savedFiles=$env:ProgramFiles
try{
 $env:ProgramFiles=Join-Path $scratch 'pf'
 $launchers=Join-Path $env:ProgramFiles 'Thornswood'
 $root=Join-Path $scratch 'relay'
 $ThornswoodHoldRoot=Join-Path $scratch 'watch'
 foreach($d in $launchers,(Join-Path $root 'private'),(Join-Path $root 'runtime'),(Join-Path $root 'ops'),(Join-Path $ThornswoodHoldRoot 'holds')){[void][IO.Directory]::CreateDirectory($d)}
 $Role='dev';$RelayIPv4='192.0.2.1';$ruleName='fixture rule'
 $SourceCommit='a'*40;$PackageHash='b'*64
 $r=[pscustomobject]@{taskName='Thornswood Dev TURN';udpPort=3478}
 $sid=Get-ThornswoodTaskSidFromName $r.taskName
 $config=@{}
 [IO.File]::WriteAllText((Join-Path $root 'private/shared-key.txt'),'inert key')
 [IO.File]::WriteAllText((Join-Path $root 'private/relay-config.json'),'inert configuration')
 [IO.File]::WriteAllText((Join-Path $root 'runtime/thornswood-turn.exe'),'inert package')
 @{schema=1;role=$Role;relayIPv4=$RelayIPv4;taskSid=$sid;operationsCommit=$SourceCommit;packageHash=$PackageHash;lastActivationVerifiedUtc='then'} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'relay.json')
 # Everything the relay keeps but its scripts, which have their own checks.
 function Files {(Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object {(Split-Path -Leaf $_.DirectoryName) -cne 'ops'} | Sort-Object FullName | ForEach-Object {$_.FullName+' '+(Get-FileHash -LiteralPath $_.FullName).Hash}) -join "`n"}

 $ops=[ordered]@{'PionHost.ps1'='scripts/turn/PionHost.ps1';'PionPolicy.ps1'='scripts/turn/PionPolicy.ps1';'PionPackage.ps1'='scripts/turn/PionPackage.ps1'
  'Run-Pion.ps1'='scripts/turn/Run-Pion.ps1';'Run-Pion.js'='scripts/turn/Run-Pion.js';'server-log.js'='scripts/vps/Server-Log.js'}
 function Scripts {(Get-ChildItem -LiteralPath (Join-Path $root 'ops') -File | Sort-Object Name | ForEach-Object {$_.Name+' '+(Get-FileHash -LiteralPath $_.FullName).Hash}) -join "`n"}
 $current=(($ops.Keys | Sort-Object) | ForEach-Object {$_+' '+(Get-FileHash -LiteralPath (Join-Path $repo $ops[$_])).Hash}) -join "`n"
 $null=Copy-PionOperations $repo $root
 Yes 'an empty ops folder gets the six scripts the relay runs, each the checkout''s' ((Scripts) -ceq $current)
 $stage=@($lines | Where-Object {$_.Extent.Text.StartsWith('if($Step -eq ''Stage'')')})[0].Extent.Text
 Yes 'and Stage fills it the same way' ($stage.Contains('Copy-PionOperations $repo $root') -and -not $stage.Contains('Run-Pion.ps1'))

 $old=Join-Path $launchers 'thornswood-owner-0123456789ab.exe'
 $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes((Get-ThornswoodOwnerLaunchSource).Replace("`r`n","`n")))).ToLowerInvariant()
 $new=Join-Path $launchers ('thornswood-owner-'+$hash.Substring(0,12)+'.exe')
 $node=Join-Path $scratch 'node.exe'
 function Get-Command {[pscustomobject]@{Source=$node}}

 # Stand-ins for what only Windows has: the compiler, the launcher's folder
 # rules, the protected files' rules and the package's own check.
 function Install-ThornswoodOwnerLaunch {$script:built++;if($script:buildFails){throw 'fixture: did not build'};[IO.File]::WriteAllText($new,'fixture launcher');return $new}
 function Get-PionOwnerIdentity {return @{path=$new;sha256='c'*64}}
 function New-ThornswoodServicePlaces {param([string]$Launcher,[string]$Sid);$script:places+=@($Launcher+' '+$Sid)}
 function Assert-PionInstalledFiles {param($Root);if($script:packageBad){throw 'fixture: package differs'}}
 function Assert-PionSecretAcl {param($Path,$Sid);if(-not (Test-Path -LiteralPath $Path) -or $Sid -cne $script:sid){throw 'fixture: key rules'}}
 function Assert-PionConfigShape {param($Expected,$Bytes)}
 function Get-NetFirewallRule {if($script:ingress){'rule'}}
 function Get-NetUDPEndpoint {if($script:listener){'listener'}}
 # The scheduler: it hands out copies, so only a written task changes.
 function Copy-Task($t){[pscustomobject]@{TaskName=$t.TaskName;State=$t.State;Principal=$t.Principal;Triggers=$t.Triggers
   Settings=[pscustomobject]@{Enabled=$t.Settings.Enabled;RestartCount=$t.Settings.RestartCount}
   Actions=@($t.Actions | ForEach-Object {[pscustomobject]@{Execute=$_.Execute;Arguments=$_.Arguments;WorkingDirectory=$_.WorkingDirectory}})}}
 function Get-ScheduledTask {param($TaskName);if($TaskName -cne $script:kept.TaskName){throw 'fixture: another task'};Copy-Task $script:kept}
 function Get-ThornswoodTask {param($TaskName);Get-ScheduledTask -TaskName $TaskName}
 function New-ScheduledTaskAction {param($Execute,$Argument,$WorkingDirectory);[pscustomobject]@{Execute=$Execute;Arguments=$Argument;WorkingDirectory=$WorkingDirectory}}
 function Set-ScheduledTask {[CmdletBinding()]param([Parameter(ValueFromPipeline)]$InputObject)process{$script:writes++;if($script:writeFails){throw 'fixture: not written'};$script:kept=Copy-Task $InputObject}}
 function Disable-ScheduledTask {$script:kept.Settings.Enabled=$false;$script:kept.State='Disabled'}
 function Fresh {
  $script:built=0;$script:writes=0;$script:places=@();$script:buildFails=$false;$script:writeFails=$false;$script:packageBad=$false;$script:ingress=$false;$script:listener=$false
  foreach($name in $ops.Keys){Copy-Item -LiteralPath (Join-Path $repo $ops[$name]) -Destination (Join-Path $root ('ops/'+$name)) -Force}
  [IO.File]::WriteAllText((Join-Path $root 'ops/Run-Pion.ps1'),'an older relay script')
  Remove-Item -LiteralPath (Join-Path $root 'ops/PionPolicy.ps1')
  $argument='"'+(Join-Path $root 'ops/server-log.js')+'" --log "'+(Join-Path $root 'logs/turn.log')+'" --days 90 --stamp "'+(Join-Path $root 'ops/Run-Pion.js')+'"'
  $script:kept=[pscustomobject]@{TaskName=$r.taskName;State='Disabled';Triggers='at startup'
   Principal=[pscustomobject]@{UserId='S-1-5-19';RunLevel='Limited';ProcessTokenSidType='Unrestricted';RequiredPrivilege=@('SeChangeNotifyPrivilege')}
   Settings=[pscustomobject]@{Enabled=$false;RestartCount=3}
   Actions=@([pscustomobject]@{Execute=$old;Arguments=$sid+' "'+$node+'" '+$argument;WorkingDirectory=$root})}
 }

 Fresh
 $Step='Verify';$said=Why {. $run}
 Yes 'Verify refuses a relay on the launcher before, and names the step that moves it' ($said -match 'current launcher' -and $said -match '-Step MoveLauncher')

 $before=Files;$arguments=$script:kept.Actions[0].Arguments
 $Step='MoveLauncher';$got=$null
 $said=Why {$script:got=. $run}
 $say=if($script:got){$script:got | ConvertFrom-Json}else{$null}
 Yes ('MoveLauncher runs to its end '+$said) ($said -ceq '' -and $say.moved -and $say.disabled)
 Yes 'it says the launcher it came from and the one it is on' ($say.from -ceq (Split-Path -Leaf $old) -and $say.to -ceq (Split-Path -Leaf $new))
 Yes 'the task starts through the current launcher' ($script:kept.Actions[0].Execute -ceq $new -and $script:writes -eq 1)
 Yes 'its arguments and folder are as they were' ($script:kept.Actions[0].Arguments -ceq $arguments -and $script:kept.Actions[0].WorkingDirectory -ceq $root)
 Yes 'its principal, trigger and settings are as they were, and it is still disabled' ($script:kept.Principal.UserId -ceq 'S-1-5-19' -and $script:kept.Triggers -ceq 'at startup' -and $script:kept.Settings.RestartCount -eq 3 -and -not $script:kept.Settings.Enabled)
 Yes 'the key, package, configuration and record are the same bytes' ((Files) -ceq $before)
 Yes 'its scripts are the checkout''s, and it names the two it replaced' ((Scripts) -ceq $current -and (@($say.scripts) -join ' ') -ceq 'PionPolicy.ps1 Run-Pion.ps1')
 $wantsPlaces=(Get-Item function:Set-ThornswoodTaskOwner).ScriptBlock.ToString().Contains('New-ThornswoodServicePlaces')
 Yes 'the relay gets its own folder when the launcher needs one' ($script:places.Count -eq [int]$wantsPlaces -and (-not $wantsPlaces -or $script:places[0] -ceq ($new+' '+$sid)))
 $Step='Verify';$said=Why {$script:got=. $run}
 Yes ('Verify then accepts the relay '+$said) ($said -ceq '' -and ($script:got | ConvertFrom-Json).verifiedDisabled)
 $script:writes=0;$Step='MoveLauncher';$script:got=. $run
 Yes 'a second MoveLauncher changes nothing and says so' ($script:writes -eq 0 -and -not ($script:got | ConvertFrom-Json).moved -and @(($script:got | ConvertFrom-Json).scripts).Count -eq 0)
 [IO.File]::WriteAllText((Join-Path $root 'ops/Run-Pion.ps1'),'an older relay script')
 $Step='Verify';$said=Why {. $run}
 Yes ('Verify refuses a relay on the current launcher with an older script: '+$said) ($said -match 'Run-Pion\.ps1' -and $said -match '-Step MoveLauncher')
 $Step='MoveLauncher';$script:got=. $run;$say=$script:got | ConvertFrom-Json
 Yes 'MoveLauncher then replaces that script and leaves the task alone' ((Scripts) -ceq $current -and -not $say.moved -and $script:writes -eq 0 -and (@($say.scripts) -join ' ') -ceq 'Run-Pion.ps1')

 # What it refuses, with the task as it was.
 function Kept($n,[string]$match,[scriptblock]$spoil){
  Fresh;& $spoil
  $was=$script:kept | ConvertTo-Json -Depth 5;$scriptsWas=Scripts
  $why=Why {. $run}
  Yes ($n+': '+$why) ($why -match $match -and $script:writes -eq 0 -and (Scripts) -ceq $scriptsWas -and ($script:kept | ConvertTo-Json -Depth 5) -ceq $was)
 }
 Kept 'an enabled relay' 'not stopped' {$script:kept.Settings.Enabled=$true;$script:kept.State='Ready'}
 Kept 'a running relay' 'not stopped' {$script:kept.State='Running'}
 Kept 'a relay with its ingress rule' 'ingress' {$script:ingress=$true}
 Kept 'a relay port with a listener' 'listener' {$script:listener=$true}
 Kept 'a program that is not a launcher' 'Thornswood launcher' {$script:kept.Actions[0].Execute=$node}
 Kept 'a launcher outside our folder' 'Thornswood launcher' {$script:kept.Actions[0].Execute=Join-Path $scratch 'thornswood-owner-0123456789ab.exe'}
 Kept 'a launcher''s name with more on it' 'Thornswood launcher' {$script:kept.Actions[0].Execute=Join-Path $launchers 'thornswood-owner-0123456789ab-x.exe'}
 Kept 'a task with other arguments' 'canonical' {$script:kept.Actions[0].Arguments+=' --more'}
 Kept 'a task with another folder' 'canonical' {$script:kept.Actions[0].WorkingDirectory=$scratch}
 Kept 'a task with a second action' 'canonical' {$script:kept.Actions=@($script:kept.Actions[0],$script:kept.Actions[0])}
 Kept 'a SYSTEM task' 'LOCAL SERVICE' {$script:kept.Principal.UserId='S-1-5-18'}
 Kept 'a package that is not the recorded one' 'package differs' {$script:packageBad=$true}
 Kept 'a launcher that did not build' 'did not build' {$script:buildFails=$true}
 $holdFile=Get-ThornswoodHoldFile -Target $r.taskName -Root $ThornswoodHoldRoot
 function Get-ThornswoodHoldFile {param($Target);return $holdFile}
 [IO.File]::WriteAllText($holdFile,'{}')
 Kept 'a relay somebody holds' 'already has a hold' {}
 Remove-Item -LiteralPath $holdFile

 Fresh;$script:writeFails=$true
 $why=Why {. $run}
 Yes ('a task that could not be written is a failure, still disabled on its old launcher: '+$why) ($why -match 'not written' -and -not $script:kept.Settings.Enabled -and $script:kept.Actions[0].Execute -ceq $old)
 $script:writeFails=$false;$script:got=. $run
 Yes 'and the step can be run again' (($script:got | ConvertFrom-Json).moved -and $script:kept.Actions[0].Execute -ceq $new)
}finally{
 $env:ProgramFiles=$savedFiles
 if([IO.Path]::GetFileName($scratch) -cnotmatch '^tw-10428-[a-f0-9]{32}$'){throw 'Unexpected scratch folder.'}
 if(Test-Path -LiteralPath $scratch){Remove-Item -LiteralPath $scratch -Recurse -Force}
}
}
$ending='both'
Yes ('every check ran with each line ending ('+$ran['LF']+' and '+$ran['CRLF']+')') ($ran['LF'] -gt 0 -and $ran['LF'] -eq $ran['CRLF'])
$doc=[IO.File]::ReadAllText((Join-Path $repo 'docs/WINDOWS-TURN.md'))
Yes 'docs/WINDOWS-TURN.md names the step' ($doc.Contains('Install-PionRelay.ps1 -Step MoveLauncher'))
Write-Host "$pass passed, $fail failed";if($fail){exit 1}
