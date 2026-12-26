<#
  test-8908-name-lookup.ps1

      pwsh -NoProfile -File .\launcher\tests\test-8908-name-lookup.ps1

  #8908. A tester's PC could not look up the game server's name at times on
  13 Dec, and the Play page said the server gave "no reply" while it was up
  for everybody else. The server test passed the name to the ping and to
  each port it tried, so each looked the name up on its own, and a failed
  lookup read the same as a server that did not answer. Nothing in
  launcher.log said which it was.

  This compiles the real launcher\app\Reach.cs alone, with the compiler the
  launcher's build runs (Add-LauncherType, tests\Launcher-Csc.ps1), and runs
  it here:
    1. A name that cannot be looked up (.invalid never resolves, RFC 6761)
       comes back as a failed lookup, with why in the launcher's words (never
       Windows' own sentence, #4633), "name not found"
       for the Play page, and words that say the server was never asked and
       what to do. No port is tried.
    2. localhost with one port listening and one closed: the listening port
       answers, with its round trip; the closed one is "no reply", and its
       words name the address the name gave and say what to do.
    3. The same port asked twice is tried once.
  And it reads the launcher's own source:
    4. StartPing runs Reach.Look and no longer pings or connects by name.
    5. Diagnostics says a failed lookup before anything about the server
       answering, and an address that did not answer in Reach's words.
    6. The status line and launcher.log get the server test's words once per
       change, not every half minute.

  Nothing outside this PC is asked: the lookup of a .invalid name is
  answered by this PC's own resolver, Cloudflare's resolver is pointed at a
  port on localhost that nothing listens on (test-8908-server-reach.ps1 gives
  it a stand-in that answers), and the ports are on localhost.
#>
$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path -Parent $PSScriptRoot) 'app'
. (Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests') 'Launcher-Csc.ps1')
$pass = 0; $fail = 0
function Yes([string]$name, [bool]$ok) { if ($ok) { $script:pass++; Write-Host "PASS  $name" } else { $script:fail++; Write-Host "FAIL  $name" } }
function Done { Write-Host "$pass passed, $fail failed"; if ($fail) { exit 1 }; exit 0 }

$reachSrc = [IO.File]::ReadAllText((Join-Path $app 'Reach.cs'))
$shell = [IO.File]::ReadAllText((Join-Path $app 'Shell.cs'))
$diag = [IO.File]::ReadAllText((Join-Path $app 'Diag.cs'))
$pages = [IO.File]::ReadAllText((Join-Path $app 'Pages.cs'))

# The compiler the launcher's build runs, so this is the class the launcher
# ships. Reach is internal to the launcher's exe, so it is taken from the
# built assembly by name; its members are public.
$compileError = ''
$reach = $null
try {
    $reach = (Add-LauncherType -File (Join-Path $app 'Reach.cs')).GetType('Thornswood.Reach', $true)
} catch { $compileError = $_.Exception.Message }
Yes ('the real Reach.cs compiles alone' + $(if ($compileError) { ': ' + $compileError } else { '' })) (-not $compileError)
if ($compileError -or -not $reach) { Done }
$Where = $reach.GetNestedType('Where')
$nobody = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$nobody.Start()
$reach::ResolverUrl = 'http://127.0.0.1:' + ([System.Net.IPEndPoint]$nobody.LocalEndpoint).Port + '/dns-query'
$nobody.Stop()

# ---- 1. a name this PC cannot look up
$r = $reach::Look('thornswood-8908.invalid', [int[]]@(3000, 7788), 1000)
Yes 'a name that cannot be looked up gives no address' ($null -eq $r.Address)
Yes '  and is a failed lookup, not a server that did not answer' ($r.At(3000) -eq $Where::NoName)
Yes '  with why from both resolvers, in the launcher''s words for Windows'' error code' (
    $r.LookupWhy -match '^this PC''s own lookup (failed \((the name was not found|the name has no address|the name server did not answer)\)|gave no answer in 4 seconds), and Cloudflare''s resolver could not be reached')
Yes '  and no port tried' (($r.Tcp | Where-Object { $_ -ge 0 }).Count -eq 0 -and $r.Ping -eq -1)
Yes '  the Play page says the name was not found' ($reach::Short($r, 3000) -eq 'name not found')
$line = $reach::Line($r, 3000)
Yes '  its line names the name and says the server was never asked' (
    $line.StartsWith('This PC could not look up thornswood-8908.invalid, so the server was never asked: this PC''s own lookup'))
Yes '  and says what to do' ($line.Contains('restart your router') -and $line.Contains('firewall or VPN') -and $line.Contains('Vortex and the mods have nothing to do with it'))

# ---- 2. an address that answers on one port and not another
$open = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$open.Start()
$openPort = ([System.Net.IPEndPoint]$open.LocalEndpoint).Port
$gone = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$gone.Start()
$closedPort = ([System.Net.IPEndPoint]$gone.LocalEndpoint).Port
$gone.Stop()
try {
    $r = $reach::Look('localhost', [int[]]@($openPort, $closedPort, $openPort), 2000)
} finally { $open.Stop() }
Yes 'localhost looks up to an IPv4 address' ($null -ne $r.Address -and $r.Address.ToString() -eq '127.0.0.1')
Yes '  the listening port answers' ($r.At($openPort) -eq $Where::Answers -and $reach::Short($r, $openPort) -match '^\d+ ms$')
$at = $r.At($closedPort)
Yes '  the closed port did not answer' ($at -eq $Where::NoAnswer -or $at -eq $Where::MachineOnly)
Yes '  and is "no reply" on the Play page' ($reach::Short($r, $closedPort) -eq 'no reply')
$line = $reach::Line($r, $closedPort)
Yes '  its line names the address the name gave and the port' ($line.StartsWith('localhost is 127.0.0.1') -and $line.Contains('port ' + $closedPort))
Yes '  and never says the lookup failed' (-not $line.Contains('could not look up'))
Yes 'the same port asked twice is tried once' ($r.Tcp[2] -eq $r.Tcp[0])
$r.Address = $null
Yes 'with no address, Diagnostics and the status line say it is the lookup' ($r.At($openPort) -eq $Where::NoName)

# ---- 4. the launcher's own server test
$at = $shell.IndexOf('static void StartPing()')
$end = $shell.IndexOf('static void SayReach(', $at)
$ping = if ($at -ge 0 -and $end -gt $at) { $shell.Substring($at, $end - $at) } else { '' }
Yes 'StartPing runs Reach.Look on the server name' ($ping.Contains('Reach.Look(host, new int[] { mainPort, devPort, minePort }, 2000)'))
Yes '  and no longer pings or connects by name' (
    -not $ping.Contains('ping.Send(host') -and -not $shell.Contains('TcpMs(') -and -not $ping.Contains('BeginConnect(host'))
Yes '  the chip and both rows take Reach''s words' (
    $ping.Contains('Reach.Short(reach, mainPort)') -and $ping.Contains('Reach.Short(reach, devPort)') -and $ping.Contains('Reach.Short(reach, minePort)'))
Yes '  and the whole test goes to Diagnostics' ($ping.Contains('RecordPing(up ? ms : -1, serving, reach, minePort)') -and
    $pages.Contains('Diag.Readings(cfg, serverUp, serverServing, ping, lastReach, lastReachPort, voiceUp, VoiceKey())'))

# ---- 5. Diagnostics
$lookup = $diag.IndexOf('"This PC could not look up the server''s name"')
$answers = $diag.IndexOf('"The server answers"')
Yes 'Diagnostics says a failed lookup before the server answering' ($lookup -gt 0 -and $answers -gt $lookup)
Yes '  in Reach''s words, with its advice' ($diag.Contains('Reach.Line(reach, port)'))
Yes '  and an address that did not answer in Reach''s words' ($diag.Contains('Reach.NoAnswerAdvice'))
Yes '  the old line that called a silent server no problem is gone' (-not $diag.Contains('Plenty of hosts drop the kind of packet'))

# ---- 6. once per change
$at = $shell.IndexOf('static void SayReach(string line, bool trouble)')
$say = if ($at -ge 0) { $shell.Substring($at, [Math]::Min(700, $shell.Length - $at)) } else { '' }
Yes 'the status line and launcher.log get the words once per change' (
    $say.Contains('if (string.Equals(line, lastReachLine, StringComparison.Ordinal)) return;') -and
    $say.Contains('if (trouble) Log("Server check: " + line);'))

Done
