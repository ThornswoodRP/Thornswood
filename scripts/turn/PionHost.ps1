# Windows host controls shared by the reviewed installer and runtime gate.
function Test-PionTrustedOwner {
 param([string]$Sid,[string]$OperatorSid,[bool]$OperatorIsAdmin)
 return ($Sid -in @('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464') -or ($OperatorIsAdmin -and $Sid -ceq $OperatorSid))
}
function Get-PionCommandInterpreter {
 $windows=[Environment]::GetFolderPath([Environment+SpecialFolder]::Windows)
 if(-not $windows){throw 'The native relay/voice task requires the actual Windows command interpreter.'}
 return Join-Path $windows 'System32/cmd.exe'
}
function Assert-PionTaskPrincipal {
 param($Task)
 $id=[string]$Task.Principal.UserId
 if($id -notmatch '^S-1-'){$id=([Security.Principal.NTAccount]::new($id)).Translate([Security.Principal.SecurityIdentifier]).Value}
 if($id -cne 'S-1-5-19' -or [string]$Task.Principal.RunLevel -cne 'Limited' -or [string]$Task.Principal.ProcessTokenSidType -cne 'Unrestricted' -or @($Task.Principal.RequiredPrivilege).Count -ne 1 -or [string]$Task.Principal.RequiredPrivilege[0] -cne 'SeChangeNotifyPrivilege'){throw 'Relay/voice task is not the exact restricted LOCAL SERVICE principal.'}
}
function Get-PionOwnerIdentity {
 $src=Get-ThornswoodOwnerLaunchSource
 $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($src.Replace("`r`n","`n")))).ToLowerInvariant()
 $directory=Join-Path $env:ProgramFiles 'Thornswood'
 $path=Join-Path $directory ('thornswood-owner-'+$hash.Substring(0,12)+'.exe')
 $may=@('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')
 $operator=[Security.Principal.WindowsIdentity]::GetCurrent()
 $admin=[Security.Principal.WindowsPrincipal]::new($operator).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
 foreach($name in $path,$directory){
  $item=Get-Item -LiteralPath $name -Force -ErrorAction Stop
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Canonical owner path is a reparse point.'}
  $acl=Get-Acl -LiteralPath $name
  if(-not (Test-PionTrustedOwner $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value $operator.User.Value $admin)){throw 'Canonical task owner path has an unexpected filesystem owner.'}
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
   if([string]$rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -in $may){continue}
   if(($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly) -and $name -ceq $directory){continue}
   if(([long][int]$rule.FileSystemRights -band [long]0x500D0156) -ne 0){throw 'Canonical task owner can be modified by an unexpected principal.'}
  }
 }
 return @{path=$path;sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
}
# A rollback receipt's saved voice action, on the current launcher (#10466).
# A receipt outlives a launcher change, and its action names the launcher of its
# day. Only a launcher of ours, in the current one's folder, is replaced by the
# current one; any other program is refused. The caller checks the rest.
function Get-PionRestoredAction {
 param($Saved,[string]$OwnerPath)
 $was=[string]$Saved.execute
 if(-not $was -or (Split-Path -Parent $was) -ine (Split-Path -Parent $OwnerPath) -or (Split-Path -Leaf $was) -cnotmatch '^thornswood-owner-[a-f0-9]{12}\.exe$'){throw 'The rollback receipt does not start voice through a Thornswood launcher.'}
 return [pscustomobject]@{Execute=$OwnerPath;Arguments=[string]$Saved.arguments;WorkingDirectory=[string]$Saved.workingDirectory}
}
function Assert-PionVoiceAction {
 param($Action,[string]$Root,[string]$TaskSid,[string]$OwnerPath,[string]$Shell,[string]$Node)
 if($Action.Execute -ine $OwnerPath -or $Action.WorkingDirectory -ine $Root -or -not $Action.Arguments.StartsWith($TaskSid+' "',[StringComparison]::Ordinal)){throw 'Voice action is outside the canonical role/owner root.'}
 $plain=Get-ThornswoodPlainAction $Action
 if($plain.Execute -ine $Shell){throw 'Voice action does not use the canonical command interpreter.'}
 $prefix='/c "set THORNSWOOD_SITE=http://127.0.0.1:3001&& set THORNSWOOD_VOICE_PORT=7789&& set THORNSWOOD_VOICE_BIND=127.0.0.1&& set THORNSWOOD_VOICE_AUTH=on&& set THORNSWOOD_CHAT_RANGE='
 $suffix=' start "" /b /wait /high "'+$Node+'" "'+(Join-Path $Root 'server-log.js')+'" --log "'+(Join-Path $Root 'voice.log')+'" --days 90 --stamp voice-server.js & call exit %^errorlevel%"'
 $pattern='^'+[regex]::Escape($prefix)+'[0-9]{1,6}(?:\.[0-9]{1,6})?&& (?:set THORNSWOOD_VOICE_MOST=[0-9]{1,4}&& )?set THORNSWOOD_TURN_URL=turn:[A-Za-z0-9.-]+:[0-9]{1,5}(?:\?transport=udp)?&& '+[regex]::Escape($suffix)+'$'
 if($plain.Argument -cnotmatch $pattern){throw 'Voice action is not the exact canonical Dev chain with unique safe bindings.'}
}
# Everything about a relay task but which launcher starts it: its principal,
# its one action's arguments and its folder. Returns that action.
function Assert-PionRelayAction {
 param($Task,[string]$Root,[string]$TaskSid)
 Assert-PionTaskPrincipal $Task
 $node=(Get-Command node.exe -ErrorAction Stop).Source
 $argument='"'+(Join-Path $Root 'ops/server-log.js')+'" --log "'+(Join-Path $Root 'logs/turn.log')+'" --days 90 --stamp "'+(Join-Path $Root 'ops/Run-Pion.js')+'"'
 $expected=$TaskSid+' "'+$node+'" '+$argument
 if(@($Task.Actions).Count -ne 1 -or $Task.Actions[0].Arguments -cne $expected -or $Task.Actions[0].WorkingDirectory -ine $Root){throw 'Relay task action is not the exact canonical owner/role/runner.'}
 return $Task.Actions[0]
}
function Assert-PionRelayTask {
 param($Task,[string]$Root,[string]$TaskSid)
 $action=Assert-PionRelayAction $Task $Root $TaskSid
 $owner=Get-PionOwnerIdentity
 if($action.Execute -ine $owner.path){throw 'Relay task does not start through the current launcher. A relay installed before the launcher changed moves with -Step MoveLauncher.'}
 return $owner
}
# The relay's own scripts: each one's name in the relay's ops folder and its
# place in the checkout. The one list Stage, MoveLauncher and the check use.
function Get-PionOperationsFiles {
 $files=[ordered]@{}
 foreach($name in 'PionHost.ps1','PionPolicy.ps1','PionPackage.ps1','Run-Pion.ps1','Run-Pion.js'){$files[$name]='scripts/turn/'+$name}
 $files['server-log.js']='scripts/vps/Server-Log.js'
 return $files
}
# The names of the relay's scripts that are missing or are not this checkout's.
function Get-PionOperationsDrift {
 param([string]$Repo,[string]$Root)
 $files=Get-PionOperationsFiles
 foreach($name in $files.Keys){
  $installed=Join-Path $Root ('ops/'+$name)
  if(-not (Test-Path -LiteralPath $installed -PathType Leaf) -or (Get-FileHash -LiteralPath $installed -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath (Join-Path $Repo $files[$name]) -Algorithm SHA256).Hash){$name}
 }
}
# Puts this checkout's copy over each one that differs, and returns their names.
function Copy-PionOperations {
 param([string]$Repo,[string]$Root)
 $files=Get-PionOperationsFiles
 $differ=@(Get-PionOperationsDrift $Repo $Root)
 foreach($name in $differ){Copy-Item -LiteralPath (Join-Path $Repo $files[$name]) -Destination (Join-Path $Root ('ops/'+$name)) -Force -ErrorAction Stop}
 Assert-PionOperations $Repo $Root
 return $differ
}
function Assert-PionOperations {
 param([string]$Repo,[string]$Root)
 $differ=@(Get-PionOperationsDrift $Repo $Root)
 if($differ.Count){throw ('The relay''s installed scripts are not this checkout''s ('+($differ -join ', ')+'). Run -Step Stop, then -Step MoveLauncher.')}
}
# Puts a stopped relay's task on the launcher this checkout builds (#10428),
# and this checkout's scripts in its ops folder (#10467).
# The launcher's file is named by its source's hash, so a changed launcher is a
# new file and the installed task still names the old one. Only the task's
# program changes, and only from another launcher of ours in the same folder:
# the relay's key, package, configuration and record are not written. A failure
# leaves the task disabled, and the step can be run again.
function Move-PionRelayLauncher {
 param([string]$TaskName,[string]$Root,[string]$TaskSid,[string]$Repo)
 $task=Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
 $action=Assert-PionRelayAction $task $Root $TaskSid
 if($task.Settings.Enabled -or [string]$task.State -cne 'Disabled'){throw 'The relay is not stopped. Run -Step Stop first.'}
 $was=[string]$action.Execute
 if((Split-Path -Parent $was) -ine (Join-Path $env:ProgramFiles 'Thornswood') -or (Split-Path -Leaf $was) -cnotmatch '^thornswood-owner-[a-f0-9]{12}\.exe$'){throw 'The relay task does not start through a Thornswood launcher; nothing was changed.'}
 $launcher=Install-ThornswoodOwnerLaunch
 $owner=Get-PionOwnerIdentity
 if($launcher -ine $owner.path){throw 'The launcher that was built is not the one this checkout names; nothing was changed.'}
 $scripts=@(Copy-PionOperations $Repo $Root)
 $moved=$was -ine $owner.path
 if($moved){$null=Set-ThornswoodTaskOwner -TaskName $TaskName -Sid $TaskSid -Launcher $launcher}
 $task=Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
 $null=Assert-PionRelayTask $task $Root $TaskSid
 if($task.Settings.Enabled){Disable-ScheduledTask -TaskName $TaskName | Out-Null;throw 'The moved relay task was not disabled.'}
 return @{moved=$moved;scripts=$scripts;from=(Split-Path -Leaf $was);to=(Split-Path -Leaf $owner.path);ownerSha256=$owner.sha256}
}
function Set-PionDirectoryAcl {
 param([string]$Path,[string]$TaskSid,[switch]$Writable)
 $access=[Security.AccessControl.DirectorySecurity]::new()
 $rights=if($Writable){'0x1301bf'}else{'GRGX'}
 $access.SetSecurityDescriptorSddlForm("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;$rights;;;$TaskSid)")
 [IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($Path),$access)
}
function Write-PionProtectedFile {
 param([string]$Path,[byte[]]$Bytes,[string]$ReaderSid='')
 $access=[Security.AccessControl.FileSecurity]::new()
 $read=if($ReaderSid){"(A;;FR;;;$ReaderSid)"}else{''}
 $access.SetSecurityDescriptorSddlForm("D:P(A;;FA;;;SY)(A;;FA;;;BA)$read")
 $stream=[IO.FileSystemAclExtensions]::Create([IO.FileInfo]::new($Path),[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]::FullControl,[IO.FileShare]::None,4096,[IO.FileOptions]::WriteThrough,$access)
 try{$stream.Write($Bytes)}finally{$stream.Dispose()}
}
function Assert-PionSecretAcl {
 param([string]$Path,[string]$ReaderSid='')
 $item=Get-Item -LiteralPath $Path -Force -ErrorAction Stop
 if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'A protected relay file is a reparse point.'}
 $acl=Get-Acl -LiteralPath $Path -ErrorAction Stop
 $expected=@('S-1-5-18','S-1-5-32-544')+@($ReaderSid | Where-Object {$_})
 $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
 if(-not $acl.AreAccessRulesProtected -or $rules.Count -ne $expected.Count){throw 'Protected relay file ACL shape is not exact.'}
 foreach($rule in $rules){
  if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin $expected){throw 'Protected relay file has an unexpected access rule.'}
  $want=if($rule.IdentityReference.Value -eq $ReaderSid){[Security.AccessControl.FileSystemRights]::Read -bor [Security.AccessControl.FileSystemRights]::Synchronize}else{[Security.AccessControl.FileSystemRights]::FullControl}
  if($rule.FileSystemRights -ne $want){throw 'Protected relay file rights differ from the required role.'}
 }
}
function Assert-PionCutover {
 param([string]$RelayIPv4)
 $addresses=@(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object {$_.IPAddress -ceq $RelayIPv4 -and $_.AddressState -eq 'Preferred' -and -not $_.SkipAsSource})
 if($addresses.Count -ne 1){throw 'The intended public IPv4 is not exactly one active preferred source address; cutover is not verified.'}
 # Range choices are below the measured dynamic boundary. Recheck the actual
 # live OS instead of assuming Windows defaults survived another operator.
 foreach($family in 'ipv4','ipv6'){
  $range=@(& netsh.exe int $family show dynamicport udp)
  if($LASTEXITCODE -ne 0){throw 'Cannot verify the Windows dynamic UDP range.'}
  $start=@($range | Where-Object {$_ -match '^\s*Start Port\s*:\s*([0-9]+)\s*$'} | ForEach-Object {[int]$Matches[1]})
  if($start.Count -ne 1 -or $start[0] -le 42063){throw 'The proposed relay blocks overlap or cannot be compared with the actual dynamic UDP range.'}
 }
}
function Assert-PionInstalledFiles {
 param([string]$Root)
 $state=Get-Content -LiteralPath (Join-Path $Root 'relay.json') -Raw | ConvertFrom-Json
 . (Join-Path $PSScriptRoot 'PionPackage.ps1')
 $null=Assert-PionWindowsPackage -Directory (Join-Path $Root 'runtime') -ExpectedSourceCommit $state.operationsCommit -ExpectedPackageHash $state.packageHash -PinPath (Join-Path $Root 'pion-pin.json')
}
function Assert-PionIngress {
 param([string]$Name,[string]$Executable,[string]$RelayIPv4,$Role)
 $rules=@(Get-NetFirewallRule -PolicyStore ActiveStore -Name $Name -ErrorAction Stop)
 if($rules.Count -ne 1 -or [string]$rules[0].Enabled -cne 'True' -or [string]$rules[0].Direction -cne 'Inbound' -or [string]$rules[0].Action -cne 'Allow'){throw 'Actual relay ingress rule is not the exact enabled inbound allow.'}
 $address=@($rules[0] | Get-NetFirewallAddressFilter -ErrorAction Stop)
 $program=@($rules[0] | Get-NetFirewallApplicationFilter -ErrorAction Stop)
 $port=@($rules[0] | Get-NetFirewallPortFilter -ErrorAction Stop)
 $want=@([string]$Role.udpPort,([string]$Role.minPort+'-'+[string]$Role.maxPort)) | Sort-Object
 $actual=@($port.LocalPort) | Sort-Object
 if($address.Count -ne 1 -or @($address.LocalAddress).Count -ne 1 -or $address.LocalAddress -cne $RelayIPv4 -or $program.Count -ne 1 -or $program.Program -ine $Executable -or $port.Count -ne 1 -or [string]$port.Protocol -notin '17','UDP' -or ($actual -join ',') -cne ($want -join ',')){throw 'Actual relay ingress address/program/UDP ports differ from the reviewed scope.'}
}
