# #10466: a relay rollback whose receipt names an older service launcher puts
# the old settings back on the current one, and a receipt it cannot use is
# refused while voice still runs. Main and Dev.
# Each script's own functions and its rollback lines run as written, over a
# stand-in scheduler, listener and health. No real task, service, key, port or
# box is touched, and the receipts are inert files in a scratch folder.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Windows.ps1')
$repo=Split-Path -Parent $PSScriptRoot
$pass=0;$fail=0;$ran=@{}
function Yes($n,[bool]$ok){$script:ran[$ending]++;if($ok){$script:pass++;Write-Host "PASS  ${ending}: $n"}else{$script:fail++;Write-Host "FAIL  ${ending}: $n"}}
function Why([scriptblock]$a){try{$null=& $a;return ''}catch{return $_.Exception.Message}}
function Read-Text([string]$text){
 $tokens=$null;$parseErrors=$null
 $tree=[Management.Automation.Language.Parser]::ParseInput($text,[ref]$tokens,[ref]$parseErrors)
 if($parseErrors.Count){throw 'A switch script''s text does not parse.'}
 return $tree
}
function Read-Script($name){
 $text=[IO.File]::ReadAllText((Join-Path $repo ('scripts/turn/'+$name))).Replace("`r`n","`n")
 return Read-Text $(if($ending -ceq 'CRLF'){$text.Replace("`n","`r`n")}else{$text})
}
function Get-Exits([string]$text){(Read-Text $text).FindAll({param($node)$node -is [Management.Automation.Language.ExitStatementAst]},$true)}
# exit would end this harness with code 0, so each one is return here, found by
# the parser and not by how its line ends.
function New-Run([string]$text){
 foreach($found in @(Get-Exits $text | Sort-Object {$_.Extent.StartOffset} -Descending)){
  $text=$text.Remove($found.Extent.StartOffset,$found.Extent.EndOffset-$found.Extent.StartOffset).Insert($found.Extent.StartOffset,'return')
 }
 if(@(Get-Exits $text).Count){throw "${ending}: an exit is still in a switch script's text, and it would end this harness early."}
 return [scriptblock]::Create($text)
}

# Git checks a .ps1 file out with CRLF on Windows and LF on Linux, so every
# check runs over the scripts' text both ways, on either machine. The files are
# loaded again each time because the checks below stand in for some of them.
foreach($ending in 'LF','CRLF'){
. (Join-Path $repo 'scripts/turn/PionHost.ps1')
. (Join-Path $repo 'scripts/deploy/ServiceAccount.ps1')
. (Join-Path $repo 'scripts/vps/ServerHold.ps1')
$mainTree=Read-Script 'Switch-MainTurnRelay.ps1'
$devTree=Read-Script 'Switch-DevTurnRelay.ps1'
foreach($tree in $mainTree,$devTree){
 foreach($f in $tree.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)){. ([scriptblock]::Create($f.Extent.Text))}
}
# Main: from the receipt to the end of the script. Dev: the Rollback step.
$lines=@($mainTree.EndBlock.Statements);$first=-1
for($i=0;$i -lt $lines.Count;$i++){if($lines[$i].Extent.Text -ceq '$receipt = $null'){$first=$i}}
if($first -lt 0){throw 'The receipt lines were not found in Switch-MainTurnRelay.ps1.'}
$mainRun=New-Run (($lines[$first..($lines.Count-1)] | ForEach-Object {$_.Extent.Text}) -join "`n")
$step=@($devTree.EndBlock.Statements | Where-Object {$_.Extent.Text.StartsWith('if($Step -eq ''Rollback'')')})
if($step.Count -ne 1){throw 'The Rollback step was not found in Switch-DevTurnRelay.ps1.'}
$devRun=New-Run $step[0].Extent.Text

$scratch=Join-Path ([IO.Path]::GetTempPath()) ('tw-10466-'+[guid]::NewGuid().ToString('n'))
try{
 $launchers=Join-Path $scratch 'pf/Thornswood'
 $ThornswoodHoldRoot=Join-Path $scratch 'watch'
 $shell=Join-Path $scratch 'cmd.exe';$node=Join-Path $scratch 'node.exe'
 [void][IO.Directory]::CreateDirectory((Join-Path $ThornswoodHoldRoot 'holds'))
 $old=Join-Path $launchers 'thornswood-owner-0123456789ab.exe'
 $owner=@{path=(Join-Path $launchers 'thornswood-owner-ba9876543210.exe');sha256='c'*64}
 $script:turnOwner=$owner
 $commit='a'*40;$ExpectedMainCommit=$commit;$ExpectedDevCommit=$commit
 $Step='Rollback'

 # Stand-ins for what only Windows and a running service have.
 function Get-PionOwnerIdentity {return $owner}
 function Get-PionCommandInterpreter {return $shell}
 function Get-Command {[pscustomobject]@{Source=$node}}
 function Assert-PionSecretAcl {param($Path,$Sid);if(-not (Test-Path -LiteralPath $Path)){throw 'fixture: no such protected file'}}
 function Get-ScheduledTask {$script:sched}
 function New-ScheduledTaskAction {param($Execute,$Argument,$WorkingDirectory);[pscustomobject]@{Execute=$Execute;Arguments=$Argument;WorkingDirectory=$WorkingDirectory}}
 function Set-ScheduledTask {param($TaskName,$Action);$script:sched.Actions=@($Action)}
 function Disable-ScheduledTask {$script:sched.Enabled=$false}
 function Enable-ScheduledTask {$script:sched.Enabled=$true}
 function Stop-ScheduledTask {$script:stops++;$script:sched.State='Ready'}
 function Start-ScheduledTask {if(-not $script:sched.Enabled){throw 'fixture: the task is disabled'};$script:sched.State='Running'}
 function Get-NetTCPConnection {if($script:sched.State -ceq 'Running'){[pscustomobject]@{OwningProcess=4242}}}
 function Get-Process {if($script:sched.State -ceq 'Running'){[pscustomobject]@{Id=4242}}}
 function Assert-Offers([string]$Url){
  $has=$script:sched.Actions[0].Arguments -match 'THORNSWOOD_TURN_URL=([^&]+)&&'
  if($script:sched.State -cne 'Running' -or $(if($has){$Matches[1]}else{''}) -cne $Url){throw 'fixture: voice does not offer that relay'}
 }
 function Assert-MainDrained {}
 function Get-DevVoiceIdentity {'dev'}
 $devIdentity=Get-DevVoiceIdentity
 function Wait-MainIssuer([bool]$TurnEnabled){Assert-Offers $(if($TurnEnabled){$relayUrl}else{''})}
 function DevClear {}
 function MainSnapshot {@{pid=1}}
 function AssertMain {}
 function ReplaceKey([byte[]]$Bytes){$script:keyWrites++;[IO.File]::WriteAllBytes($keyPath,$Bytes)}
 function WaitIssuer([string]$ExpectedUrl){Assert-Offers $ExpectedUrl}

 function Running($arguments,$folder){
  $script:stops=0;$script:keyWrites=0
  $script:sched=[pscustomobject]@{State='Running';Enabled=$true
   Principal=[pscustomobject]@{UserId='S-1-5-19';RunLevel='Limited';ProcessTokenSidType='Unrestricted';RequiredPrivilege=@('SeChangeNotifyPrivilege')}
   Actions=@([pscustomobject]@{Execute=$owner.path;Arguments=$arguments;WorkingDirectory=$folder})}
 }
 function Voice($hold){$script:sched.State+' '+$script:sched.Enabled+' stops '+$script:stops+' keys '+$script:keyWrites+' held '+(Test-Path -LiteralPath $hold)+' '+($script:sched.Actions[0] | ConvertTo-Json -Compress)}
 function Lower($path){(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
 # Runs a rollback that has to be refused with voice as it was.
 function Refused($n,[string]$match,[scriptblock]$run,$hold,$key){
  $was=Voice $hold;$keyWas=Lower $key
  $why=Why {. $run}
  Yes ($n+': '+$why) ($why -match $match -and (Voice $hold) -ceq $was -and (Lower $key) -ceq $keyWas -and $script:stops -eq 0 -and $script:sched.State -ceq 'Running' -and $script:sched.Enabled)
 }

 # ------------------------------------------------------------------ Main --
 $taskName='Thornswood Voice';$taskSid=Get-ThornswoodTaskSidFromName $taskName
 $voiceRoot=Join-Path $scratch 'voice';$voiceKey=Join-Path $voiceRoot 'turn-key.txt'
 $settingsRoot=Join-Path $scratch 'turn/rollback'
 $relayUrl='turn:192.0.2.1:3479?transport=udp';$portSetting='set THORNSWOOD_VOICE_PORT=7778&& ';$holdBy='fixture'
 $holdFile=Get-ThornswoodHoldFile -Target $taskName -Root $ThornswoodHoldRoot
 $before=$taskSid+' "'+$shell+'" /c "'+$portSetting+'set THORNSWOOD_VOICE_BIND=127.0.0.1&& start voice"'
 $now=Add-MainTurnSetting $before
 [void][IO.Directory]::CreateDirectory($voiceRoot)
 # One Main receipt, with what the case changes in its action.
 function MainCase([hashtable]$change=@{}){
  Running $now $voiceRoot
  [IO.File]::WriteAllText($voiceKey,'inert relay key')
  $action=@{execute=$old;arguments=$before;workingDirectory=$voiceRoot}
  foreach($k in $change.Keys){$action[$k]=$change[$k]}
  $script:ReceiptDirectory=Join-Path $settingsRoot ('attempt-'+[guid]::NewGuid().ToString('n'))
  [void][IO.Directory]::CreateDirectory($script:ReceiptDirectory)
  @{source=$commit;sid=$taskSid;relay=$relayUrl;keyHash=(Get-FileHash -LiteralPath $voiceKey).Hash;original=$action} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $script:ReceiptDirectory 'receipt.json')
 }
 foreach($case in @(@('an older',$old),@('the current',$owner.path))){
  MainCase @{execute=$case[1]}
  $why=Why {. $mainRun}
  Yes ('Main: a receipt with '+$case[0]+' launcher rolls back, and voice runs '+$why) ($why -ceq '' -and $script:stops -eq 1 -and $script:sched.State -ceq 'Running' -and $script:sched.Enabled)
  Yes 'Main: on the current launcher, with the receipt''s settings' ($script:sched.Actions[0].Execute -ceq $owner.path -and $script:sched.Actions[0].Arguments -ceq $before -and $script:sched.Actions[0].WorkingDirectory -ceq $voiceRoot)
  Yes 'Main: the added key is gone and no hold is left' (-not (Test-Path -LiteralPath $voiceKey) -and -not (Test-Path -LiteralPath $holdFile))
 }
 foreach($case in @(
  @('a program that is not a launcher','Thornswood launcher',@{execute=$node}),
  @('a launcher outside our folder','Thornswood launcher',@{execute=(Join-Path $scratch 'thornswood-owner-0123456789ab.exe')}),
  @('a launcher''s name with more on it','Thornswood launcher',@{execute=(Join-Path $launchers 'thornswood-owner-0123456789ab-x.exe')}),
  @('no program','Thornswood launcher',@{execute=''}),
  @('another task''s SID','reviewed restricted',@{arguments=$before.Replace($taskSid,'S-1-5-87-1-2-3-4-5')}),
  @('a credential in its settings','reviewed restricted',@{arguments=$before+' THORNSWOOD_TURN_SECRET=fixture'}),
  @('another folder','reviewed restricted',@{workingDirectory=$scratch}),
  @('a relay address already in it','relay address',@{arguments=$now}))){
  MainCase $case[2]
  Refused ('Main: refused with voice running, a receipt with '+$case[0]) $case[1] $mainRun $holdFile $voiceKey
 }
 MainCase
 [IO.File]::WriteAllText($voiceKey,'another key')
 Refused 'Main: refused with voice running, a key changed since the receipt' 'has changed' $mainRun $holdFile $voiceKey

 # ------------------------------------------------------------------- Dev --
 $taskName='Thornswood Dev Voice';$voiceSid=Get-ThornswoodTaskSidFromName $taskName
 $relayRoot=Join-Path $scratch 'turn-dev';$voiceRoot=Join-Path $scratch 'voice-dev';$keyPath=Join-Path $voiceRoot 'turn-key.txt'
 [void][IO.Directory]::CreateDirectory($voiceRoot)
 $holdFile=Get-ThornswoodHoldFile -Target $taskName -Root $ThornswoodHoldRoot
 $oldUrl='turn:fixture.invalid:3478';$newUrl='turn:192.0.2.1:3478?transport=udp'
 function DevArguments($url){$voiceSid+' "'+$shell+'" /c "set THORNSWOOD_SITE=http://127.0.0.1:3001&& set THORNSWOOD_VOICE_PORT=7789&& set THORNSWOOD_VOICE_BIND=127.0.0.1&& set THORNSWOOD_VOICE_AUTH=on&& set THORNSWOOD_CHAT_RANGE=4000&& set THORNSWOOD_TURN_URL='+$url+'&&  start "" /b /wait /high "'+$node+'" "'+(Join-Path $voiceRoot 'server-log.js')+'" --log "'+(Join-Path $voiceRoot 'voice.log')+'" --days 90 --stamp voice-server.js & call exit %^errorlevel%"'}
 $before=DevArguments $oldUrl
 function DevCase([hashtable]$change=@{}){
  Running (DevArguments $newUrl) $voiceRoot
  $script:turnHoldBy='fixture';$script:turnHoldOwned=$false;$script:turnIssuerHealthy=$false;$script:turnStopPid=0
  [IO.File]::WriteAllText($keyPath,'inert relay key')
  $action=@{execute=$old;arguments=$before;workingDirectory=$voiceRoot}
  foreach($k in $change.Keys){$action[$k]=$change[$k]}
  $script:ReceiptDirectory=Join-Path $relayRoot ('rollback/attempt-'+[guid]::NewGuid().ToString('n'))
  [void][IO.Directory]::CreateDirectory($script:ReceiptDirectory)
  $keyFile=Join-Path $script:ReceiptDirectory 'oracle-key.txt';$actionFile=Join-Path $script:ReceiptDirectory 'original-action.json'
  [IO.File]::WriteAllText($keyFile,'inert former key')
  $action | ConvertTo-Json | Set-Content -LiteralPath $actionFile
  @{role='dev';voiceSid=$voiceSid;source=$commit;oracleUrl=$oldUrl;keyHash=(Lower $keyFile);actionHash=(Lower $actionFile)} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $script:ReceiptDirectory 'receipt.json')
 }
 foreach($case in @(@('an older',$old),@('the current',$owner.path))){
  DevCase @{execute=$case[1]}
  $why=Why {. $devRun}
  Yes ('Dev: a receipt with '+$case[0]+' launcher rolls back, and voice runs '+$why) ($why -ceq '' -and $script:stops -eq 1 -and $script:sched.State -ceq 'Running' -and $script:sched.Enabled)
  Yes 'Dev: on the current launcher, with the receipt''s settings' ($script:sched.Actions[0].Execute -ceq $owner.path -and $script:sched.Actions[0].Arguments -ceq $before -and $script:sched.Actions[0].WorkingDirectory -ceq $voiceRoot)
  Yes 'Dev: the former key is back and no hold is left' ([IO.File]::ReadAllText($keyPath) -ceq 'inert former key' -and -not (Test-Path -LiteralPath $holdFile))
  Yes ('Dev: the next step accepts the task '+($why=Why {DevTask})) ($why -ceq '')
 }
 foreach($case in @(
  @('a program that is not a launcher','Thornswood launcher',@{execute=$node}),
  @('a launcher outside our folder','Thornswood launcher',@{execute=(Join-Path $scratch 'thornswood-owner-0123456789ab.exe')}),
  @('another task''s SID','canonical',@{arguments=$before.Replace($voiceSid,'S-1-5-87-1-2-3-4-5')}),
  @('a setting it does not know','canonical',@{arguments=$before.Replace('&&  start','&& set THORNSWOOD_SITE=http://127.0.0.1:3000&&  start')}),
  @('another folder','canonical',@{workingDirectory=$scratch}),
  @('another relay than its record','names one relay',@{arguments=(DevArguments 'turn:other.invalid:3478')}))){
  DevCase $case[2]
  Refused ('Dev: refused with voice running and no hold, a receipt with '+$case[0]) $case[1] $devRun $holdFile $keyPath
 }
}finally{
 if([IO.Path]::GetFileName($scratch) -cnotmatch '^tw-10466-[a-f0-9]{32}$'){throw 'Unexpected scratch folder.'}
 if(Test-Path -LiteralPath $scratch){Remove-Item -LiteralPath $scratch -Recurse -Force}
}
}
$ending='both'
Yes ('every check ran with each line ending ('+$ran['LF']+' and '+$ran['CRLF']+')') ($ran['LF'] -gt 0 -and $ran['LF'] -eq $ran['CRLF'])
Write-Host "$pass passed, $fail failed";if($fail){exit 1}
