<#
  Run-RealClient.ps1

      pwsh scripts\dev\Run-RealClient.ps1 -Root <Dev install> [-Steps tests\real-client\dev-release.json] [-Publish]

  Starts the real launcher and the real game on this PC, presses Play the way
  a person does, and walks the game through a list of steps with the test
  plugin, game\plugins\thornswood-test.js (#5197). Writes what happened and a
  screenshot after each step that asks for one into temp\real-client\<run>,
  and with -Publish puts them on a draft Release of their own, which only
  the team sees, named for the Dev build it ran. It writes nothing on the
  Deployment: the box's deploy agent is the only writer of a Dev
  Deployment's statuses, and every reader of one (close-shipped.yml and
  Close-ShippedIssues.ps1, the launcher's update check, the site's feed,
  Wait-Deployment.ps1, EnginePin.ps1) takes the newest status as the box's.
  Until 22 Dec a run posted its result there as a success status, and the
  close of build-1.3.268 refused its own build (#9864).

  WHY. Some failures only show in the real game: the frozen choice page, the
  journal that crashed it, the launcher's Play, the collection's load order.
  GitHub's runners have no graphics card or Skyrim, so this runs on One, the
  in-game exception to keeping work off One. Patrick, 12 Nov 2026: it runs on
  One, and once Hermes takes it over each run gets an approval card that
  nothing waits on.

  HOW IT TALKS TO THE GAME. It writes the steps to
  Game\Data\Platform\thornswood-test-run.json before Play; the plugin reads
  and deletes that, then writes one JSON line per event to
  thornswood-test-results.jsonl. A line {"t":"ask","n":N,"do":"shot"|"key"}
  is something only this script can do: a screenshot of the game window, or a
  real key press through Windows. This writes {n:N,ok:true|false,note:...} to
  thornswood-test-ack.txt; the plugin fails a rejected key step. The run
  ends at the plugin's {"t":"done"} line, when the game closes by itself (a
  crash, said so), or after -Minutes.

  It refuses to start while the launcher or the game is already running, so
  it never takes over somebody's session. It needs a Dev install of its own,
  named with -Root, with its own launcher and game folder and its mods put in
  by the launcher's Mod Organizer 2 path (#9863). Until then it put the one
  shared install on dev and left its mods as they were, so a run after a new
  Dev collection revision met the launcher's hold. The launcher's build, the
  collection revision and the modlist must be the Dev Deployment's, before
  the launcher starts and again before Play. It changes no channel, installs
  no mods, and never uses Main's install instead. It stops the launcher and
  the game it started when it ends.

  Windows only: it drives the launcher through UI Automation and the game
  window through user32.
#>
[CmdletBinding()]
param(
    # The Dev install of its own. There is no default, so a run can never
    # take Main's.
    [string]$Root = '',
    # The checkout the steps and the plugin compared with come from: the
    # build's own, which the watcher names. Left out, this one.
    [string]$BuildTree = '',
    [string]$Steps = '',
    [string]$Out = '',
    # How long the game may take over the steps, unless the list says "minutes".
    [int]$Minutes = 20,
    [int]$PlayMinutes = 15,
    # How long after the game comes up it may go without taking the run file
    # before it is looked at as stalled (#8888). The runs that passed took it
    # 42 s after the game came up (13 Dec).
    [int]$StallMinutes = 3,
    [switch]$Publish,
    # The Dev Deployment the run is for, which the watcher names: the run's
    # draft Release is made at that one's commit and named for its build,
    # not whichever is newest when it ends, as a dev release can land while
    # a run is going. Left out, the newest.
    [string]$Deployment = '',
    [string]$Repo = 'ThornswoodRP/Thornswood'
)

$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Run-RealClient.ps1 drives the real game, so it runs on Windows only.' }

# Not from inside an app package's container (#5197). There a folder the
# launcher moves under %LOCALAPPDATA% goes to that package's own store and
# the real one stays, so Play cannot point Skyrim's folders at the build and
# stops on "Could not redirect ... a folder is there again" (One, 26 and 27
# Nov, runs started from the Claude app's Remote Control). Patrick chose on
# 27 Nov that runs on One go only through the scheduled task, which runs
# outside any app by design (q-5197-sandbox-exit, B).
. (Join-Path $PSScriptRoot 'Get-AppContainerStore.ps1')
$container = Get-AppContainerStore
if ($container) {
    throw ("This run is inside the app container of $container, where Windows keeps a folder moved under AppData\Local in that app's own store, so the launcher could not point Skyrim's folders at the build. " +
           "Runs go through the scheduled task 'Thornswood real game run': scripts\dev\Watch-RealClient.ps1 -Now -Root <Dev install> [-Steps <file>] asks it for one from here.")
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$where = Join-Path $repoRoot 'scripts\release\Where.ps1'
# The Dev install, checked against the Dev Deployment before anything is
# written or started (#9863); RealClientInstall.ps1 throws what is wrong.
. (Join-Path $PSScriptRoot 'RealClientInstall.ps1')
$Root = Get-RealClientPath $Root
$mainRoot = & $where Install
$machineHome = & $where MachineData
$dep = Get-RealClientDeployment $Repo $Deployment
$pin = Get-RealClientPin $Repo $dep
$launcherExe = Get-RealClientLauncher $Root $mainRoot $machineHome $pin
if (-not $BuildTree) { $BuildTree = $repoRoot }
if (-not $Steps) { $Steps = Join-Path $BuildTree 'tests\real-client\dev-release.json' }
$runStarted = Get-Date
$runId = $runStarted.ToString('yyyyMMdd-HHmmss')
if (-not $Out) { $Out = Join-Path $repoRoot ('temp\real-client\' + $runId) }
New-Item -ItemType Directory -Force -Path $Out | Out-Null

$game = Join-Path $Root 'Game'
$platform = Get-RealClientItem (Join-Path $game 'Data\Platform') -Directory
$runFile = Join-Path $platform 'thornswood-test-run.json'
$resultsFile = Join-Path $platform 'thornswood-test-results.jsonl'

# The plugin appends a line to the results file for each thing it does, while
# this reads it. A read must let that append go on: [IO.File]::ReadAllLines
# opens the file sharing reading only, so an append that came at that moment
# failed, its line was never written, and the run waited 30 s for a screenshot
# it had never been asked for (#5197, 16 Nov). The file is opened sharing
# writing and deleting, as launcher.log is below, and only whole lines are
# taken: a line the plugin is still writing is read once its end is there.
$script:resultsReadAt = 0
function Read-NewResultLines {
    if (-not (Test-Path -LiteralPath $resultsFile)) { return @() }
    $fs = [IO.File]::Open($resultsFile, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        $have = $fs.Length - $script:resultsReadAt
        if ($have -le 0) { return @() }
        [void]$fs.Seek($script:resultsReadAt, 'Begin')
        $buf = New-Object byte[] $have
        $n = 0
        while ($n -lt $buf.Length) {
            $got = $fs.Read($buf, $n, $buf.Length - $n)
            if ($got -le 0) { break }
            $n += $got
        }
        if ($n -le 0) { return @() }
        $end = [Array]::LastIndexOf($buf, [byte]10, $n - 1)
        if ($end -lt 0) { return @() }
        $script:resultsReadAt += $end + 1
        return @([Text.Encoding]::UTF8.GetString($buf, 0, $end + 1) -split "`n" | ForEach-Object { $_.TrimEnd("`r") } | Where-Object { $_ })
    } finally { $fs.Dispose() }
}
$ackFile = Join-Path $platform 'thornswood-test-ack.txt'
$logFile = Join-Path $Out 'run.log'

function Say([string]$text) {
    $line = (Get-Date).ToString('HH:mm:ss') + ' ' + $text
    Write-Host $line
    Add-Content -LiteralPath $logFile -Value $line
}

foreach ($p in @($game, $platform, $launcherExe, $Steps)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "Not there: $p" }
}
# The channel of the launcher Velopack has in place: the <channel> its
# current\sq.version names (Velo.ChannelFor reads the same when there is no
# config.json). Empty for a launcher Velopack did not install.
function Get-InstalledChannel {
    $sq = Join-Path (Split-Path $launcherExe) 'sq.version'
    if (-not (Test-Path -LiteralPath $sq)) { return '' }
    $m = [regex]::Match([IO.File]::ReadAllText($sq), '<channel>\s*([^<\s]+)\s*</channel>')
    if ($m.Success) { $m.Groups[1].Value } else { '' }
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'Profile\dev-allowed.txt'))) {
    throw "No Profile\dev-allowed.txt under $Root, so the test plugin would not run: the site has not named this install's Discord account a dev."
}

$running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessName -in @('SkyrimSE', 'skse64_loader') -or
    ($_.ProcessName -eq 'Thornswood' -and $_.Path -and
     [string]::Equals($_.Path, $launcherExe, [StringComparison]::OrdinalIgnoreCase))
})
if ($running.Count -gt 0) {
    throw ('Already running, so this run would take over somebody''s session: ' + (($running | ForEach-Object { $_.ProcessName + ' ' + $_.Id }) -join ', '))
}

# The plugin the game runs is the build's own: the launcher keeps its
# build's Data\Platform files and puts them back before every Play, so a copy
# laid in by hand never reaches the game (26 Nov: the run's own copy was
# put back before Play, and the run took that for a failure of its steps).
# The steps are this checkout's, so the run says when the two differ.
if (-not (Test-Path -LiteralPath (Join-Path $platform 'Plugins\thornswood-test.js'))) {
    throw 'The game has no Data\Platform\Plugins\thornswood-test.js: the build in place predates it.'
}
function Get-PluginMismatch {
    $inGame = Join-Path $platform 'Plugins\thornswood-test.js'
    $ours = Join-Path $BuildTree 'game\plugins\thornswood-test.js'
    $a = (Get-FileHash -LiteralPath $inGame -Algorithm SHA256).Hash.ToLowerInvariant()
    $b = (Get-FileHash -LiteralPath $ours -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($a -eq $b) { return '' }
    $sq = Join-Path (Split-Path $launcherExe) 'sq.version'
    $ver = ''
    if (Test-Path -LiteralPath $sq) { $m = [regex]::Match([IO.File]::ReadAllText($sq), '<version>\s*([^<\s]+)\s*</version>'); if ($m.Success) { $ver = $m.Groups[1].Value } }
    'the game runs the thornswood-test.js of the build in place' + $(if ($ver) { " ($ver)" } else { '' }) + ', ' + $a.Substring(0, 12) +
        ', not this checkout''s, ' + $b.Substring(0, 12) + ': run from the commit of that build, so its steps are the ones its plugin knows'
}
$pluginOff = ''

# ---------------------------------------------------------------- Windows --
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
if (-not ('ThornswoodRealClient.Win' -as [type])) {
    # Under PowerShell 7 Bitmap is in System.Drawing.Common, which needs its own
    # references to compile against (System.Private.Windows.GdiPlus and more),
    # and Rectangle is in System.Drawing.Primitives. So the helper is compiled
    # against the assemblies those types are loaded from and what Bitmap's
    # assembly references, not by name (16 Nov: CS1069 on One, before Play).
    $drawing = [System.Drawing.Bitmap].Assembly
    $drawingRefs = @($drawing.Location, [System.Drawing.Rectangle].Assembly.Location) +
        @($drawing.GetReferencedAssemblies() | ForEach-Object { [Reflection.Assembly]::Load($_).Location }) |
        Select-Object -Unique
    Add-Type -ReferencedAssemblies $drawingRefs -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
namespace ThornswoodRealClient {
  public static class Win {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, System.Text.StringBuilder s, ref uint n);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

    // Which window is in front, for a key step that could not get the game
    // window there: its process, its id and its title (26 Nov: Windows
    // refused the focus at step 20 and the run could not say what had it).
    public static string ForegroundWho() {
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return "no window";
      uint pid; GetWindowThreadProcessId(h, out pid);
      System.Text.StringBuilder t = new System.Text.StringBuilder(256);
      GetWindowText(h, t, t.Capacity);
      // The process by its file, asked with the least access there is
      // (PROCESS_QUERY_LIMITED_INFORMATION), which an elevated one allows too.
      string name = "an unknown process";
      IntPtr p = OpenProcess(0x1000, false, pid);
      if (p != IntPtr.Zero) {
        System.Text.StringBuilder f = new System.Text.StringBuilder(1024);
        uint n = (uint)f.Capacity;
        if (QueryFullProcessImageName(p, 0, f, ref n)) { string full = f.ToString(); name = full.Substring(full.LastIndexOf('\\') + 1); }
        CloseHandle(p);
      }
      return name + " " + pid + " \"" + t.ToString() + "\"";
    }
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    // One transition per call. Invoke-GameKey holds the key between them so
    // the browser's current-state input reader can observe a down state.
    public static uint SendScan(ushort scan, bool up) {
      INPUT[] i = new INPUT[1];
      i[0].type = 1; i[0].u.ki.wScan = scan; i[0].u.ki.dwFlags = 0x0008;
      if (up) i[0].u.ki.dwFlags |= 0x0002;
      return SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }

    // One input for an explicit local trace. A turn is horizontal relative motion.
    public static uint SendCameraInput(int delta, bool turn) {
      INPUT[] i = new INPUT[1];
      i[0].type = 0;
      if (turn) {
        i[0].u.mi.dx = delta;
        i[0].u.mi.dwFlags = 0x0001; // MOUSEEVENTF_MOVE
      } else {
        i[0].u.mi.mouseData = unchecked((uint)delta);
        i[0].u.mi.dwFlags = 0x0800; // MOUSEEVENTF_WHEEL
      }
      return SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }

    // One mouse button transition (#9552): the left button swings a weapon
    // and, held, draws a bow. Invoke-GameClick holds it between the two.
    public static uint SendMouseButton(bool right, bool up) {
      INPUT[] i = new INPUT[1];
      i[0].type = 0;
      i[0].u.mi.dwFlags = right ? (up ? 0x0010u : 0x0008u) : (up ? 0x0004u : 0x0002u); // MOUSEEVENTF_RIGHT/LEFT UP/DOWN
      return SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }

    // The mouse moved by so much from where it is (#10431), a point step's.
    public static uint SendMouseMove(int dx, int dy) {
      INPUT[] i = new INPUT[1];
      i[0].type = 0; i[0].u.mi.dx = dx; i[0].u.mi.dy = dy;
      i[0].u.mi.dwFlags = 0x0001; // MOUSEEVENTF_MOVE
      return SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }

    // The game window's picture, the game and our page over it. PrintWindow
    // with PW_RENDERFULLCONTENT asks the window for its own frame, which
    // works for a DirectX window behind another one; the screen is copied
    // when that comes back empty.
    public static string Shot(IntPtr h, string file) {
      RECT r; if (!GetClientRect(h, out r)) return "no client rect";
      int w = r.Right - r.Left, ht = r.Bottom - r.Top;
      if (w <= 0 || ht <= 0) return "the window has no size";
      using (Bitmap b = new Bitmap(w, ht, PixelFormat.Format32bppArgb)) {
        bool ok;
        using (Graphics g = Graphics.FromImage(b)) {
          IntPtr dc = g.GetHdc();
          ok = PrintWindow(h, dc, 3);
          g.ReleaseHdc(dc);
        }
        if (!ok || Blank(b)) {
          POINT p = new POINT(); ClientToScreen(h, ref p);
          using (Graphics g = Graphics.FromImage(b)) { g.CopyFromScreen(p.X, p.Y, 0, 0, new Size(w, ht)); }
          b.Save(file, ImageFormat.Png);
          return Blank(b) ? "copied from the screen, and it is blank" : "copied from the screen";
        }
        b.Save(file, ImageFormat.Png);
        return "from the window";
      }
    }
    static bool Blank(Bitmap b) {
      Color first = b.GetPixel(b.Width / 2, b.Height / 2);
      for (int y = 0; y < b.Height; y += Math.Max(1, b.Height / 16))
        for (int x = 0; x < b.Width; x += Math.Max(1, b.Width / 16))
          if (b.GetPixel(x, y).ToArgb() != first.ToArgb()) return false;
      return true;
    }
  }
}
'@
}

# A game that sits without loading its data (#8888). On 13 Dec, run
# 20261213-114302 started the game, and 24 s later its main thread stopped
# using the processor before the data load and stayed so for four minutes,
# with no crash log and no Windows hang record; the run before it on the same
# build took its steps 42 s after the game came up. The game's own load trace
# says only that the main thread waits "in ntdll.dll". What it waits on, and
# who holds that, is in its call stack and its wait chain, which only a look
# from outside the game can take while it is stuck. So a game that has not
# taken the run file -StallMinutes after it came up is looked at here: every
# thread's stack (module and offset, and the exported name where there is
# one) and Windows' wait chain for each, into game-stacks.txt with the run,
# and a small dump (stacks, threads and handles, no game memory) beside the
# run folder, kept on this PC only. The run then ends as stalled.
if (-not ('ThornswoodRealClient.Stall' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
namespace ThornswoodRealClient {
  public static class Stall {
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenThread(uint access, bool inherit, uint tid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern uint SuspendThread(IntPtr t);
    [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr t);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetThreadContext(IntPtr t, IntPtr context);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryW(string name);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr module, string name);
    [DllImport("kernel32.dll")] static extern int GetThreadDescription(IntPtr t, out IntPtr text);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "K32GetModuleBaseNameW")] static extern uint GetModuleBaseName(IntPtr process, IntPtr module, StringBuilder name, uint size);
    [DllImport("dbghelp.dll")] static extern uint SymSetOptions(uint options);
    [DllImport("dbghelp.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SymInitializeW(IntPtr process, string searchPath, bool invade);
    [DllImport("dbghelp.dll")] static extern bool SymCleanup(IntPtr process);
    [DllImport("dbghelp.dll")] static extern ulong SymGetModuleBase64(IntPtr process, ulong address);
    [DllImport("dbghelp.dll", SetLastError = true)] static extern bool SymFromAddrW(IntPtr process, ulong address, out ulong displacement, IntPtr symbol);
    [DllImport("dbghelp.dll", SetLastError = true)] static extern bool StackWalk64(uint machine, IntPtr process, IntPtr thread, IntPtr frame, IntPtr context, IntPtr readMemory, IntPtr functionTableAccess, IntPtr getModuleBase, IntPtr translateAddress);
    [DllImport("dbghelp.dll", SetLastError = true)] static extern bool MiniDumpWriteDump(IntPtr process, uint pid, Microsoft.Win32.SafeHandles.SafeFileHandle file, uint type, IntPtr exception, IntPtr userStream, IntPtr callback);
    [DllImport("advapi32.dll", SetLastError = true)] static extern IntPtr OpenThreadWaitChainSession(uint flags, IntPtr callback);
    [DllImport("advapi32.dll")] static extern void CloseThreadWaitChainSession(IntPtr session);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetThreadWaitChain(IntPtr session, IntPtr context, uint flags, uint tid, ref uint count, IntPtr nodes, out int cycle);

    const uint ProcessQuery = 0x0400, ProcessRead = 0x0010, ProcessDupHandle = 0x0040;
    const uint ThreadSuspend = 0x0002, ThreadGetContext = 0x0008, ThreadQuery = 0x0040;
    const uint MachineAmd64 = 0x8664;
    // The x64 CONTEXT: 1232 bytes, 16-byte aligned; ContextFlags at 0x30,
    // Rsp at 0x98, Rbp at 0xA0, Rip at 0xF8; CONTEXT_FULL for AMD64.
    public const int ContextSize = 0x4D0;
    public const int ContextFlagsAt = 0x30, RspAt = 0x98, RbpAt = 0xA0, RipAt = 0xF8;
    const int ContextFull = 0x10000B;
    // STACKFRAME64: ADDRESS64 AddrPC at 0, AddrFrame at 32, AddrStack at 48,
    // each { DWORD64 Offset; WORD Segment; ADDRESS_MODE Mode at +12 }; 264
    // bytes in all on x64, given a zeroed 512.
    public const int FrameSize = 512;
    const int AddrFlat = 3;
    // SYMBOL_INFOW: SizeOfStruct 88, MaxNameLen at 80, Name at 84.
    public const int SymbolSize = 88, SymbolMaxNameAt = 80, SymbolNameAt = 84;
    const int SymbolNameChars = 256;
    // WAITCHAIN_NODE_INFO: 280 bytes; ObjectType at 0, ObjectStatus at 4, the
    // union at 8: a lock's ObjectName (128 WCHARs), or a thread's ProcessId,
    // ThreadId, WaitTime at 8, 12, 16.
    public const int NodeSize = 280;
    const int MaxNodes = 16;
    static readonly string[] Kinds = { "?", "critical section", "SendMessage", "mutex", "ALPC", "COM", "thread wait", "process wait", "thread", "COM activation", "unknown", "socket I/O", "SMB I/O" };
    static readonly string[] Status = { "?", "no access", "running", "blocked", "PID only", "PID only (RPCSS)", "owned", "not owned", "abandoned", "unknown", "error" };

    // Every thread's stack and wait chain, in the order given.
    public static string Walk(uint pid, uint[] tids, string[] heads, string symbolPath) {
      var o = new StringBuilder();
      IntPtr process = OpenProcess(ProcessQuery | ProcessRead, false, pid);
      if (process == IntPtr.Zero) return "The game could not be opened for reading (" + Marshal.GetLastWin32Error() + ").\n";
      IntPtr dbghelp = LoadLibraryW("dbghelp.dll");
      IntPtr tableAccess = GetProcAddress(dbghelp, "SymFunctionTableAccess64");
      IntPtr moduleBase = GetProcAddress(dbghelp, "SymGetModuleBase64");
      // Names from the modules' exports and any symbol file beside them;
      // no symbol server, so nothing is fetched over the network.
      SymSetOptions(0x2 | 0x4 | 0x200 | 0x80000);
      bool symbols = SymInitializeW(process, symbolPath, true);
      if (!symbols) o.Append("(dbghelp could not load the game's modules (" + Marshal.GetLastWin32Error() + "), so frames are bare addresses)\n");
      IntPtr session = OpenThreadWaitChainSession(0, IntPtr.Zero);
      IntPtr context = Marshal.AllocHGlobal(ContextSize + 16);
      IntPtr frame = Marshal.AllocHGlobal(FrameSize);
      IntPtr symbol = Marshal.AllocHGlobal(SymbolSize + SymbolNameChars * 2);
      IntPtr nodes = Marshal.AllocHGlobal(NodeSize * MaxNodes);
      try {
        IntPtr ctx = new IntPtr((context.ToInt64() + 15) & ~15L);
        for (int i = 0; i < tids.Length; i++) {
          o.Append("\n").Append(heads[i]).Append("\n");
          if (session != IntPtr.Zero) o.Append(Chain(session, tids[i], nodes));
          IntPtr thread = OpenThread(ThreadSuspend | ThreadGetContext | ThreadQuery, false, tids[i]);
          if (thread == IntPtr.Zero) { o.Append("  (could not open it: " + Marshal.GetLastWin32Error() + ")\n"); continue; }
          try {
            IntPtr text;
            if (GetThreadDescription(thread, out text) >= 0 && text != IntPtr.Zero) {
              string name = Marshal.PtrToStringUni(text);
              LocalFree(text);
              if (!string.IsNullOrEmpty(name)) o.Append("  named \"" + name + "\"\n");
            }
            if (SuspendThread(thread) == 0xFFFFFFFF) { o.Append("  (could not stop it to read it)\n"); continue; }
            try {
              for (int b = 0; b < ContextSize; b += 8) Marshal.WriteInt64(ctx, b, 0);
              Marshal.WriteInt32(ctx, ContextFlagsAt, ContextFull);
              if (!GetThreadContext(thread, ctx)) { o.Append("  (no context: " + Marshal.GetLastWin32Error() + ")\n"); continue; }
              for (int b = 0; b < FrameSize; b += 8) Marshal.WriteInt64(frame, b, 0);
              Marshal.WriteInt64(frame, 0, Marshal.ReadInt64(ctx, RipAt));
              Marshal.WriteInt32(frame, 12, AddrFlat);
              Marshal.WriteInt64(frame, 32, Marshal.ReadInt64(ctx, RbpAt));
              Marshal.WriteInt32(frame, 44, AddrFlat);
              Marshal.WriteInt64(frame, 48, Marshal.ReadInt64(ctx, RspAt));
              Marshal.WriteInt32(frame, 60, AddrFlat);
              for (int n = 0; n < 64; n++) {
                if (!StackWalk64(MachineAmd64, process, thread, frame, ctx, IntPtr.Zero, tableAccess, moduleBase, IntPtr.Zero)) break;
                ulong pc = (ulong)Marshal.ReadInt64(frame, 0);
                if (pc == 0) break;
                o.Append("  ").Append(Where(process, pc, symbol, symbols)).Append("\n");
              }
            } finally { ResumeThread(thread); }
          } finally { CloseHandle(thread); }
        }
      } finally {
        Marshal.FreeHGlobal(context); Marshal.FreeHGlobal(frame); Marshal.FreeHGlobal(symbol); Marshal.FreeHGlobal(nodes);
        if (session != IntPtr.Zero) CloseThreadWaitChainSession(session);
        if (symbols) SymCleanup(process);
        CloseHandle(process);
      }
      return o.ToString();
    }

    static string Where(IntPtr process, ulong pc, IntPtr symbol, bool symbols) {
      ulong module = symbols ? SymGetModuleBase64(process, pc) : 0;
      if (module == 0) return "0x" + pc.ToString("X");
      var name = new StringBuilder(260);
      GetModuleBaseName(process, new IntPtr((long)module), name, 260);
      string at = name + "+0x" + (pc - module).ToString("X");
      for (int b = 0; b < SymbolSize; b += 4) Marshal.WriteInt32(symbol, b, 0);
      Marshal.WriteInt32(symbol, 0, SymbolSize);
      Marshal.WriteInt32(symbol, SymbolMaxNameAt, SymbolNameChars);
      ulong off;
      if (SymFromAddrW(process, pc, out off, symbol)) {
        string s = Marshal.PtrToStringUni(new IntPtr(symbol.ToInt64() + SymbolNameAt));
        if (!string.IsNullOrEmpty(s)) at += " (" + s + "+0x" + off.ToString("X") + ")";
      }
      return at;
    }

    // Windows' own reading of what the thread waits on and who holds it.
    static string Chain(IntPtr session, uint tid, IntPtr nodes) {
      uint count = MaxNodes;
      int cycle;
      // Out of process, critical sections and COM too.
      if (!GetThreadWaitChain(session, IntPtr.Zero, 0x7, tid, ref count, nodes, out cycle))
        return "  wait chain: none read (" + Marshal.GetLastWin32Error() + ")\n";
      var o = new StringBuilder("  wait chain" + (cycle != 0 ? " (a DEADLOCK: it comes back to itself)" : "") + ":");
      for (int i = 0; i < count; i++) {
        IntPtr n = new IntPtr(nodes.ToInt64() + (long)i * NodeSize);
        int kind = Marshal.ReadInt32(n, 0), status = Marshal.ReadInt32(n, 4);
        string k = kind >= 0 && kind < Kinds.Length ? Kinds[kind] : kind.ToString();
        string s = status >= 0 && status < Status.Length ? Status[status] : status.ToString();
        if (kind == 8) o.Append(" -> thread " + Marshal.ReadInt32(n, 12) + " of process " + Marshal.ReadInt32(n, 8) + " (" + s + ", waiting " + Marshal.ReadInt32(n, 16) + " ms)");
        else {
          string name = Marshal.PtrToStringUni(new IntPtr(n.ToInt64() + 8));
          o.Append(" -> " + k + (string.IsNullOrEmpty(name) ? "" : " \"" + name + "\"") + " (" + s + ")");
        }
      }
      return o.Append("\n").ToString();
    }

    // Stacks, thread information, handles and the memory map, no game memory.
    public static string Dump(uint pid, string file) {
      IntPtr process = OpenProcess(ProcessQuery | ProcessRead | ProcessDupHandle, false, pid);
      if (process == IntPtr.Zero) return "could not open the game (" + Marshal.GetLastWin32Error() + ")";
      try {
        using (var fs = new System.IO.FileStream(file, System.IO.FileMode.Create)) {
          // HandleData 0x4, UnloadedModules 0x20, ProcessThreadData 0x100,
          // FullMemoryInfo 0x800, ThreadInfo 0x1000.
          if (!MiniDumpWriteDump(process, pid, fs.SafeFileHandle, 0x4 | 0x20 | 0x100 | 0x800 | 0x1000, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero))
            return "MiniDumpWriteDump failed (" + Marshal.GetLastWin32Error() + ")";
        }
        return "written";
      } finally { CloseHandle(process); }
    }
  }
}
'@
}

# The game's main thread is its first; the others follow busiest first over
# one second, so the threads that matter lead the file.
function Save-GameStall($proc, [string]$why) {
    $proc.Refresh()
    # A thread can end between the list and the read of it; Windows then
    # refuses the read, and the row says so instead of a number.
    $before = @{}
    foreach ($t in $proc.Threads) {
        try { $before[$t.Id] = $t.TotalProcessorTime.TotalMilliseconds }
        catch { $before[$t.Id] = $null; Write-Verbose "thread $($t.Id): $($_.Exception.Message)" }
    }
    Start-Sleep -Seconds 1
    $proc.Refresh()
    $rows = foreach ($t in $proc.Threads) {
        try {
            $cpu = $(if ($null -ne $before[$t.Id]) { [int]($t.TotalProcessorTime.TotalMilliseconds - $before[$t.Id]) } else { 0 })
            $wait = $(if ($t.ThreadState -eq 'Wait') { 'waiting, ' + $t.WaitReason } else { [string]$t.ThreadState })
            [pscustomobject]@{ Id = $t.Id; Start = $t.StartTime; Cpu = $cpu; Wait = $wait; StartAddress = ('0x{0:X}' -f [int64]$t.StartAddress) }
        } catch {
            [pscustomobject]@{ Id = $t.Id; Start = $null; Cpu = 0; Wait = ('not readable: ' + $_.Exception.Message); StartAddress = '?' }
        }
    }
    $main = $rows | Where-Object Start | Sort-Object Start | Select-Object -First 1
    $ordered = @($main) + @($rows | Where-Object { $_.Id -ne $main.Id } | Sort-Object Cpu -Descending)
    $heads = @($ordered | ForEach-Object {
        ($(if ($_.Id -eq $main.Id) { 'MAIN THREAD ' } else { '' })) + "thread $($_.Id), $($_.Cpu) ms of processor in the last second, $($_.Wait), started at $($_.StartAddress)"
    })
    $symbolPath = (Split-Path $proc.Path) + ';' + (Join-Path (Split-Path $proc.Path) 'Data\SKSE\Plugins')
    $text = [ThornswoodRealClient.Stall]::Walk([uint32]$proc.Id, [uint32[]]@($ordered | ForEach-Object { $_.Id }), [string[]]$heads, $symbolPath)
    $file = Join-Path $Out 'game-stacks.txt'
    [IO.File]::WriteAllText($file, "SkyrimSE.exe, process $($proc.Id): $why`n" + $text)
    $dumpDir = $Out + '-dump'
    New-Item -ItemType Directory -Force -Path $dumpDir | Out-Null
    $dump = Join-Path $dumpDir 'SkyrimSE.dmp'
    $how = [ThornswoodRealClient.Stall]::Dump([uint32]$proc.Id, $dump)
    Say "Wrote every game thread's stack and wait chain to game-stacks.txt ($($rows.Count) threads); the dump of stacks, threads and handles: $how, $dump (kept on this PC only)."
}

function Get-GameProcess {
    # A living process may temporarily have no window. Keep it so a queued
    # key can fail with "no game window" instead of being called a crash.
    Get-Process -Name SkyrimSE -ErrorAction SilentlyContinue | Select-Object -First 1
}

# $code is the key; $with are keys held down with it, pressed first and let
# go last (W under Alt, for a sprint); $holdMs is how long they are all held.
function Invoke-GameKey([IntPtr]$handle, $code, [int]$holdMs = 120, $with = @()) {
    # These plans use ordinary set-1 make codes. Extended/E1 keys require
    # another encoding; refuse them instead of silently sending another key.
    $codes = @()
    foreach ($c in @(@($with | Where-Object { $null -ne $_ }) + @($code))) {
        $scan = 0
        if (-not [int]::TryParse([string]$c, [Globalization.NumberStyles]::Integer, [Globalization.CultureInfo]::InvariantCulture, [ref]$scan) -or
            $scan -lt 1 -or $scan -gt 0x7f) {
            return @{ ok = $false; note = "unsupported non-extended scan code $c" }
        }
        $codes += [uint16]$scan
    }
    if ($holdMs -lt 120 -or $holdMs -gt 10000) { return @{ ok = $false; note = "a hold of $holdMs ms is outside 120 to 10000" } }
    if ($handle -eq [IntPtr]::Zero) { return @{ ok = $false; note = 'no game window' } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        if (-not [ThornswoodRealClient.Win]::SetForegroundWindow($handle)) {
            return @{ ok = $false; note = 'Windows refused to give the game window the keyboard; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
        }
    }
    # Check before SendInput: acknowledging a key after noticing another
    # foreground window counted undelivered keys as passed steps.
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window does not have the keyboard; no input sent; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
    }
    $why = ''
    $pressed = @()
    try {
        foreach ($k in $codes) {
            # Counted before it is sent: a down that failed or threw may still
            # have reached Windows, so it is released all the same.
            $pressed += $k
            $down = [ThornswoodRealClient.Win]::SendScan($k, $false)
            if ($down -ne 1) { $why = "SendInput sent $down of 1 key-down events" + $(if ($codes.Count -gt 1) { " for $k" } else { '' }); break }
        }
        if (-not $why) {
            # A human-length tap, below key-repeat delay, unless the step
            # asks for a hold. The pinned engine's DInputHook samples
            # GetDeviceState for its CEF listener: down+up in one SendInput
            # can be gone before that snapshot, even though native buffered
            # menus saw it (b0b869cb, main.cpp MyInputListener).
            Start-Sleep -Milliseconds $holdMs
            if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
                $why = 'the game window lost the keyboard during input; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho()
            }
        }
    } catch { $why = 'the key press failed: ' + $_.Exception.Message }
    finally {
        # Release every key that was sent down, last first, even if a down, the
        # hold, or the focus check failed. This is cleanup, including after
        # focus loss; no second key-down is tried.
        for ($i = $pressed.Count - 1; $i -ge 0; $i--) {
            try {
                $up = [ThornswoodRealClient.Win]::SendScan($pressed[$i], $true)
                if ($up -ne 1) { $why += "; SendInput sent $up of 1 key-up events" + $(if ($codes.Count -gt 1) { " for $($pressed[$i])" } else { '' }) }
            } catch { $why += '; the key release failed: ' + $_.Exception.Message }
        }
    }
    if ($why) { return @{ ok = $false; note = $why.TrimStart(';', ' ') } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window lost the keyboard during input' }
    }
    $what = if ($codes.Count -gt 1) { 'keys ' + ($codes -join '+') } else { 'key-down' }
    return @{ ok = $true; note = "$what, held $holdMs ms, key-up; game window focused" }
}

function Invoke-GameCameraInput([IntPtr]$handle, [string]$kind, $delta) {
    $bound = switch -CaseSensitive ($kind) { 'wheel' { 120 }; 'turn' { 96 }; default { 0 } }
    $amount = 0
    if (!$bound -or -not [int]::TryParse([string]$delta, [Globalization.NumberStyles]::Integer, [Globalization.CultureInfo]::InvariantCulture, [ref]$amount) -or
        ($amount -ne $bound -and $amount -ne -$bound)) {
        return @{ ok = $false; note = 'unsupported camera input or signed delta' }
    }
    if ($handle -eq [IntPtr]::Zero) { return @{ ok = $false; note = 'no game window' } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle -and
        -not [ThornswoodRealClient.Win]::SetForegroundWindow($handle)) {
        return @{ ok = $false; note = 'Windows refused game focus; no mouse input sent' }
    }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window is not in front; no mouse input sent' }
    }
    try { $sent = [ThornswoodRealClient.Win]::SendCameraInput($amount, ($kind -ceq 'turn')) }
    catch { return @{ ok = $false; note = 'the mouse input failed' } }
    if ($sent -ne 1) { return @{ ok = $false; note = 'SendInput did not accept one mouse event' } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window lost focus during mouse input' }
    }
    return @{ ok = $true; note = 'one mouse event accepted by Windows; game handling is unconfirmed' }
}

# A mouse button held $holdMs ms and let go (#9552): a swing, or a bow drawn
# and loosed. The same focus rules as a key: nothing is sent unless the game
# window is in front, and a button sent down is always let go.
function Invoke-GameClick([IntPtr]$handle, [string]$button, [int]$holdMs, [bool]$forward = $false) {
    if ($button -cnotin @('left', 'right')) { return @{ ok = $false; note = "unsupported mouse button $button" } }
    if ($holdMs -lt 50 -or $holdMs -gt 10000) { return @{ ok = $false; note = "a hold of $holdMs ms is outside 50 to 10000" } }
    if ($handle -eq [IntPtr]::Zero) { return @{ ok = $false; note = 'no game window' } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle -and
        -not [ThornswoodRealClient.Win]::SetForegroundWindow($handle)) {
        return @{ ok = $false; note = 'Windows refused game focus; no mouse input sent; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
    }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window is not in front; no mouse input sent; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
    }
    $right = $button -ceq 'right'
    $why = ''
    $down = 0
    try {
        if ($forward) {
            if ([ThornswoodRealClient.Win]::SendScan(17, $false) -ne 1) { throw 'could not hold W' }
            Start-Sleep -Milliseconds 300
            if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) { throw 'lost focus before the attack' }
        }
        $down = [ThornswoodRealClient.Win]::SendMouseButton($right, $false)
        if ($down -ne 1) { $why = "SendInput sent $down of 1 button-down events" }
        else {
            Start-Sleep -Milliseconds $holdMs
            if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
                $why = 'the game window lost focus during the click; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho()
            }
        }
    } catch { $why = 'the click failed: ' + $_.Exception.Message }
    finally {
        # Let go even when the down or the hold failed: a down may have
        # reached Windows all the same. No second down is tried.
        try {
            $up = [ThornswoodRealClient.Win]::SendMouseButton($right, $true)
            if ($up -ne 1) { $why += "; SendInput sent $up of 1 button-up events" }
        } catch { $why += '; the button release failed: ' + $_.Exception.Message }
        if ($forward) {
            try {
                if ([ThornswoodRealClient.Win]::SendScan(17, $true) -ne 1) { $why += '; W release failed' }
            } catch { $why += '; W release failed: ' + $_.Exception.Message }
        }
    }
    if ($why) { return @{ ok = $false; note = $why.TrimStart(';', ' ') } }
    return @{ ok = $true; note = "$button button down, held $holdMs ms, up; game window focused" }
}

# The mouse moved by $dx and $dy for a point step (#10431), which reads from
# the page where that brought it. The same focus rules as a click.
function Invoke-GameMove([IntPtr]$handle, [int]$dx, [int]$dy) {
    if ($handle -eq [IntPtr]::Zero) { return @{ ok = $false; note = 'no game window' } }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle -and
        -not [ThornswoodRealClient.Win]::SetForegroundWindow($handle)) {
        return @{ ok = $false; note = 'Windows refused game focus; the mouse was not moved; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
    }
    if ([ThornswoodRealClient.Win]::GetForegroundWindow() -ne $handle) {
        return @{ ok = $false; note = 'the game window is not in front; the mouse was not moved; in front: ' + [ThornswoodRealClient.Win]::ForegroundWho() }
    }
    $sent = [ThornswoodRealClient.Win]::SendMouseMove($dx, $dy)
    if ($sent -ne 1) { return @{ ok = $false; note = 'SendInput did not accept the mouse move' } }
    return @{ ok = $true; note = 'moved' }
}

# A move must be a point step's of this run, 600 either way at most, and 40 of
# them for one step.
function Test-MoveRequest($request, [string]$runId, [array]$plans, [hashtable]$used) {
    $i = 0
    if ($request.do -cne 'move' -or $request.run -cne $runId -or
        -not [int]::TryParse([string]$request.i, [ref]$i) -or $i -lt 0 -or $i -ge $plans.Count -or $plans[$i].do -cne 'point') { return $false }
    foreach ($by in @($request.arg.dx, $request.arg.dy)) {
        $n = 0
        if (-not [int]::TryParse([string]$by, [ref]$n) -or $n -gt 600 -or $n -lt -600) { return $false }
    }
    $used[$i] = 1 + [int]$used[$i]
    return ($used[$i] -le 40)
}

# A click must be the run's own: the plan's step at the ask's index is a click
# with the same button and hold, and each step is clicked once.
function Test-ClickRequest($request, [string]$runId, [array]$plans, [Collections.Generic.HashSet[int]]$used) {
    $i = 0
    if ($request.do -cne 'click' -or $request.run -cne $runId -or
        -not [int]::TryParse([string]$request.i, [ref]$i) -or $i -lt 0 -or $i -ge $plans.Count) { return $false }
    $plan = $plans[$i]
    $button = if ($plan.button) { [string]$plan.button } else { 'left' }
    $hold = if ($plan.hold) { [int]$plan.hold } else { 150 }
    if (($plan.forward -eq $true) -ne ($request.arg.forward -eq $true)) { return $false }
    return ($plan.do -ceq 'click' -and $request.arg.button -ceq $button -and [int]$request.arg.hold -eq $hold -and $used.Add($i))
}

function Test-CameraInputRequest($request, [string]$runId, [array]$plans, [Collections.Generic.HashSet[int]]$used) {
    $i = 0
    if ($request.do -cnotin @('turn','wheel') -or $request.run -cne $runId -or
        -not [int]::TryParse([string]$request.i, [ref]$i) -or $i -lt 0 -or $i -ge $plans.Count) { return $false }
    $plan = $plans[$i]
    $bound = if ($request.do -ceq 'turn') { 96 } else { 120 }
    return ($plan.do -ceq $request.do -and $plan.cameraTrace -eq $true -and
        ($plan.delta -ceq $bound -or $plan.delta -ceq -$bound) -and
        $plan.delta -ceq $request.arg -and $used.Count -lt 8 -and $used.Add($i))
}

# ---------------------------------------------------------------- the run --
$stepsJson = Get-Content -LiteralPath $Steps -Raw | ConvertFrom-Json
# A list that needs longer than most says so itself (creation-options.json).
if (-not $PSBoundParameters.ContainsKey('Minutes') -and $stepsJson.minutes) { $Minutes = [int]$stepsJson.minutes }
if ($Publish -and @($stepsJson.steps | Where-Object { $_.cameraTrace -eq $true }).Count) {
    throw 'Camera trace stays local; -Publish cannot be used with cameraTrace steps.'
}
$run = [ordered]@{ id = $runId; steps = $stepsJson.steps }
$cameraInputRequests = [Collections.Generic.HashSet[int]]::new()
$clickRequests = [Collections.Generic.HashSet[int]]::new()
$moveRequests = @{}
foreach ($f in @($resultsFile, $ackFile)) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force } }
[IO.File]::WriteAllText($runFile, ($run | ConvertTo-Json -Depth 8))
[IO.File]::WriteAllText($ackFile, '0')
Say "Run $runId, $($stepsJson.steps.Count) steps from $Steps, into $Out"

$launcherLog = Join-Path $Root 'Profile\launcher.log'
$launcherLogStart = if (Test-Path -LiteralPath $launcherLog) { (Get-Item -LiteralPath $launcherLog).Length } else { 0 }
$script:launcherLogReadAt = $launcherLogStart

# What the launcher writes to launcher.log from where the run began: whole
# lines only, sharing the file as the launcher writes it, each line read once.
function Read-LauncherLines {
    if (-not (Test-Path -LiteralPath $launcherLog)) { return @() }
    $fs = [IO.File]::Open($launcherLog, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        # The launcher starts the log afresh past its size limit.
        if ($fs.Length -lt $script:launcherLogReadAt) { $script:launcherLogReadAt = 0 }
        $have = $fs.Length - $script:launcherLogReadAt
        if ($have -le 0) { return @() }
        [void]$fs.Seek($script:launcherLogReadAt, 'Begin')
        $buf = New-Object byte[] $have
        $n = 0
        while ($n -lt $buf.Length) {
            $got = $fs.Read($buf, $n, $buf.Length - $n)
            if ($got -le 0) { break }
            $n += $got
        }
        if ($n -le 0) { return @() }
        $end = [Array]::LastIndexOf($buf, [byte]10, $n - 1)
        if ($end -lt 0) { return @() }
        $script:launcherLogReadAt += $end + 1
        return @([Text.Encoding]::UTF8.GetString($buf, 0, $end + 1) -split "`n" | ForEach-Object { $_.TrimEnd("`r") })
    } finally { $fs.Dispose() }
}
$launcherStamp = '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ  '

# The launcher's own word that Play went wrong. A Play that fails writes
# "Failed to start: <why>" to launcher.log and leaves the launcher open with
# no game, and the run waited the whole -Minutes for a game that was never
# coming, with the launcher sitting there (26 Nov, 10:59 AM: "Could not
# redirect ... Skyrim Special Edition"). A reason of several lines comes in
# one write, so its lines that carry no time stamp are its own.
function Read-LauncherFailure {
    $why = $null
    foreach ($l in @(Read-LauncherLines)) {
        if ($null -eq $why) {
            if ($l -match ($launcherStamp + 'Failed to start: (.*)$')) { $why = $Matches[1] }
        } elseif ($l -match $launcherStamp) { break }
        elseif ($l.Trim()) { $why += ' ' + $l.Trim() }
    }
    if ($null -eq $why) { return '' }
    return $why.Trim()
}

# The launcher's hold on Play for the mods (#9863), from its log lines:
# launcher.log says "<why> Play waits for <what>." when the collection card
# holds Play (Shell.cs, SayCollectionHold) and "Play no longer waits on the
# mods" when it lets go. It holds only once it has read both the revision
# installed here and the server's, and nothing in an unattended run changes
# either, so a hold the launcher has said is the run's answer. Given the
# hold so far, it returns the hold after these lines: the launcher's own
# words, or '' for none.
function Get-LauncherHold([string[]]$lines, [string]$hold) {
    foreach ($l in $lines) {
        if ($l -match ($launcherStamp + '(The collection (?:here is on revision \d+|is not installed yet)\b.* Play waits for .+\.)$')) { $hold = $Matches[1] }
        elseif ($l -match ($launcherStamp + 'Play no longer waits on the mods')) { $hold = '' }
    }
    return $hold
}

# Windows' two Skyrim folders, and whether either still points at this build.
function Get-StillRedirected {
    $docs = [Environment]::GetFolderPath('MyDocuments')
    @((Join-Path $docs 'My Games\Skyrim Special Edition'), (Join-Path $env:LOCALAPPDATA 'Skyrim Special Edition')) | Where-Object {
        $i = Get-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue
        $i -and ($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
    }
}

$launcher = $null
$result = 'unfinished'
$note = ''
try {
    # The game reads the keyboard only while its window is the one in front,
    # and behind the lock screen no window of the session is: the 12:41 PM
    # run on 26 Nov failed its first key with LockApp in front, and a key
    # tapped inside the game at 2:09 PM was dropped as the game saw itself
    # minimised. LogonUI runs in a session only while it is locked or at the
    # sign-in screen. So a locked PC is said at once, in the run's result, and
    # the launcher is not started for a run that cannot press a key.
    $mySession = (Get-Process -Id $PID).SessionId
    if (@(Get-Process -Name LogonUI -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $mySession }).Count) {
        throw 'This PC is on the lock screen, and Windows gives the keyboard to no window behind it, so the run did not start the game.'
    }
    $launcher = Start-Process -FilePath $launcherExe -WorkingDirectory (Split-Path $launcherExe) -PassThru
    Say "Started the launcher, process $($launcher.Id)"

    # Play, through UI Automation, once the launcher lets it be pressed and
    # the launcher running is dev's: an update or the mod check may be holding
    # it, and an install just put on dev takes dev's package first. Taking an
    # update closes the launcher and Velopack starts the new one, so a launcher
    # that closes is followed to the one started after it.
    $ae = [System.Windows.Automation.AutomationElement]
    $cond = New-Object System.Windows.Automation.PropertyCondition ($ae::AutomationIdProperty, 'BtnPlay')
    $deadline = (Get-Date).AddMinutes($PlayMinutes)
    $pressed = $false
    $toldWaiting = $false
    $toldChannel = ''
    $launcherGoneSince = $null
    $sawPlay = ''
    # The launcher's hold on Play for the mods, as its log last said it
    # (Get-LauncherHold, #9863).
    $hold = ''
    # What the loop saw, said each time it changes: the window it looks in and
    # Play in it (26 Nov: launcher 1.3.125 was Ready with a clean scan, and
    # for 15 minutes Play was never pressable, with nothing to say whether
    # the window, the button or its enabled state was missing).
    function Get-PlayState($h, $btn) {
        if ($h -eq [IntPtr]::Zero) { return 'no main window' }
        $title = ''
        try { $title = $ae::FromHandle($h).Current.Name } catch { $title = '(unreadable)' }
        $w = 'window ' + $h + ' "' + $title + '"'
        if (-not $btn) { return $w + ', no BtnPlay in it' }
        $w + ', BtnPlay "' + $btn.Current.Name + '" ' + $(if ($btn.Current.IsEnabled) { 'enabled' } else { 'disabled' }) +
            $(if ($btn.Current.IsOffscreen) { ', off screen' } else { '' })
    }
    # The launcher's top-level windows, for when Play never came.
    function Get-LauncherWindows($procId) {
        $byProc = New-Object System.Windows.Automation.PropertyCondition ($ae::ProcessIdProperty, [int]$procId)
        @($ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $byProc) | ForEach-Object {
            '"' + $_.Current.Name + '" (' + $_.Current.ClassName + ', ' + $_.Current.NativeWindowHandle + ')'
        }) -join '; '
    }
    # A steps file with "scanShot": true asks for a picture of the
    # Diagnostics page after a Scan, before Play (the wipe news, 29 Nov): the
    # Diagnostics button, then Scan, then the shot once the launcher writes
    # "Scan finished." to its log, which it does after painting the card. A
    # picture that cannot be taken is said and the run goes on to Play.
    $scanShot = ($stepsJson.PSObject.Properties.Name -contains 'scanShot') -and ($stepsJson.scanShot -eq $true)
    function Invoke-LauncherButton($win, [string]$id) {
        $c = New-Object System.Windows.Automation.PropertyCondition ($ae::AutomationIdProperty, $id)
        $e = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $c)
        if (-not $e) { return "no $id in the window" }
        if (-not $e.Current.IsEnabled) { return "$id is not pressable" }
        $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        return ''
    }
    function Save-ScanShot($h) {
        $win = $ae::FromHandle($h)
        $why = Invoke-LauncherButton $win 'NavDiag'
        if ($why) { return $why }
        [void](Read-LauncherLines)
        $scanDeadline = (Get-Date).AddSeconds(30)
        while ($true) {
            $why = Invoke-LauncherButton $win 'BtnScan'
            if (-not $why) { break }
            if ((Get-Date) -gt $scanDeadline) { return $why + ' after 30 s on the Diagnostics page' }
            Start-Sleep -Milliseconds 500
        }
        Say 'Pressed Scan on the Diagnostics page'
        $scanDeadline = (Get-Date).AddMinutes(5)
        $line = ''
        while (-not $line) {
            if ((Get-Date) -gt $scanDeadline) { return 'no "Scan finished." line in launcher.log in 5 minutes' }
            $line = @(Read-LauncherLines | Where-Object { $_ -match 'Scan finished\.' }) | Select-Object -First 1
            if (-not $line) { Start-Sleep -Milliseconds 500 }
        }
        Say ('The launcher wrote: ' + ($line -replace $launcherStamp, ''))
        # The card is painted before that line is written; the window draws
        # it on its next frame.
        Start-Sleep -Milliseconds 1000
        $how = [ThornswoodRealClient.Win]::Shot($h, (Join-Path $Out 'launcher-scan.png'))
        Say "shot launcher-scan ($how)"
        $why = Invoke-LauncherButton $win 'NavPlay'
        if ($why) { return $why + ', after the shot' }
        return ''
    }
    $scanShotDone = -not $scanShot
    while (-not $pressed) {
        if ((Get-Date) -gt $deadline) {
            # A fresh read of the process, not a refresh of the one followed:
            # tests\test-real-client-restart-grace.ps1 runs this loop's start,
            # up to its first refresh, against doubles.
            $now = Get-Process -Id $launcher.Id -ErrorAction SilentlyContinue
            if ($now) {
                Say ('At the end, the launcher''s windows: ' + (Get-LauncherWindows $now.Id))
                if ($now.MainWindowHandle -ne [IntPtr]::Zero) {
                    $how = [ThornswoodRealClient.Win]::Shot($now.MainWindowHandle, (Join-Path $Out 'launcher-no-play.png'))
                    Say "shot launcher-no-play ($how)"
                }
            }
            $ch = Get-InstalledChannel
            if ($ch -and $ch -ne 'dev') { throw "The launcher was still $ch's after $PlayMinutes minutes, so it never took dev's package: is Settings, Updates, automatic updates off?" }
            throw "Play was not there to press in $PlayMinutes minutes"
        }
        if ($launcher.HasExited) {
            # A followed Get-Process object can have no exit metadata. Count
            # from our own observation instead of treating a null ExitTime
            # as an exit before the cutoff and ending the run mid-update.
            if ($null -eq $launcherGoneSince) { $launcherGoneSince = Get-Date }
            $next = Get-Process -Name Thornswood -ErrorAction SilentlyContinue | Where-Object {
                $_.Id -ne $launcher.Id -and $_.Path -and [string]::Equals($_.Path, $launcherExe, [StringComparison]::OrdinalIgnoreCase)
            } | Select-Object -First 1
            if ($next) { Say "The launcher closed (exit code $($launcher.ExitCode)) and Velopack started it again, process $($next.Id): following that one."; $launcher = $next; $launcherGoneSince = $null; $toldWaiting = $false; $hold = ''; continue }
            if (((Get-Date) - $launcherGoneSince).TotalMinutes -ge 2) { throw "The launcher closed by itself, exit code $($launcher.ExitCode), and no launcher started after it in two minutes" }
            Start-Sleep -Milliseconds 500
            continue
        }
        $launcherGoneSince = $null
        $launcher.Refresh()
        $hold = Get-LauncherHold @(Read-LauncherLines) $hold
        $h = $launcher.MainWindowHandle
        $ch = Get-InstalledChannel
        if ($ch -and $ch -ne 'dev') {
            # Held against another channel's server, which is not the run's.
            $hold = ''
            if ($toldChannel -ne $ch) { Say "The launcher in place is $ch's; waiting for it to take dev's package."; $toldChannel = $ch }
            Start-Sleep -Milliseconds 500
            continue
        }
        $btn = $null
        if ($h -ne [IntPtr]::Zero) {
            $win = $ae::FromHandle($h)
            $btn = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
        }
        $state = Get-PlayState $h $btn
        if ($state -ne $sawPlay) { Say ('Launcher ' + $launcher.Id + ': ' + $state); $sawPlay = $state }
        if ($h -ne [IntPtr]::Zero) {
            if ($btn -and $btn.Current.IsEnabled -and -not $scanShotDone) {
                $scanShotDone = $true
                $why = Save-ScanShot $h
                if ($why) { Say "No Scan picture: $why" }
                continue
            }
            if ($btn -and $btn.Current.IsEnabled) {
                # The launcher may have taken an update since the first check.
                [void](Get-RealClientLauncher $Root $mainRoot $machineHome $pin)
                $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                $pressed = $true
                Say ('Pressed Play (' + $btn.Current.Name + ')')
                break
            }
            # The launcher has said why Play waits, and nothing in this run
            # changes it, so the run ends now with the launcher's own words
            # (#9863: on 22 Dec it waited 15 minutes and ended "Play was not
            # there to press" while launcher.log said why).
            if ($hold -and $btn -and -not $btn.Current.IsEnabled) {
                $how = [ThornswoodRealClient.Win]::Shot($h, (Join-Path $Out 'launcher-hold.png'))
                Say "shot launcher-hold ($how)"
                throw "The launcher holds Play: $hold"
            }
            if (-not $toldWaiting) { Say 'The launcher is up; Play is not pressable yet.'; $toldWaiting = $true }
        }
        Start-Sleep -Milliseconds 500
    }

    $deadline = (Get-Date).AddMinutes($Minutes)
    $script:resultsReadAt = 0
    $sawGame = $false
    $gameUpAt = $null
    $tookRun = $false
    $shots = 0
    while ($true) {
        if ((Get-Date) -gt $deadline) { $result = 'timeout'; $note = "no end in $Minutes minutes"; break }
        $proc = Get-GameProcess
        if (-not $proc -and -not $sawGame) {
            $failed = Read-LauncherFailure
            if ($failed) { throw "The launcher could not start the game: $failed" }
        }
        if ($proc) {
            if (-not $sawGame) {
                Say "The game is up, process $($proc.Id)"
                $pluginOff = Get-PluginMismatch
                if ($pluginOff) { Say ('Note: ' + $pluginOff + '.') }
                $gameUpAt = Get-Date
            }
            $sawGame = $true
        }
        elseif ($sawGame) { $result = 'crashed'; $note = 'the game closed before the run ended'; break }

        $lines = @(Read-NewResultLines)
        $ended = $false
        foreach ($line in $lines) {
            if (-not $line.Trim()) { continue }
            $o = $line | ConvertFrom-Json
            switch ($o.t) {
                'step' { Say ('step ' + $o.i + ' ' + $o.do + ': ' + ($(if ($o.ok) { 'pass' } else { 'FAIL' })) + ' in ' + $o.ms + ' ms ' + $o.note) }
                'menu' { Say ('menu ' + $o.name + ($(if ($o.open) { ' opened' } else { ' closed' }))) }
                'start' { $tookRun = $true; Say "The plugin took the run ($($o.steps) steps)" }
                'task' { Say ('test task #' + $o.task + ': ' + ($(if ($o.ok) { 'passed' } else { 'FAILED at step ' + $o.step + ', ' + $o.note }))) }
                'furniture' { Say ($(if ($o.enter) { 'sat down at ' } else { 'got up from ' }) + $o.ref + ($(if ($o.bed) { ' (a bed)' } else { '' }))) }
                'done' { $result = $(if ($o.ok) { 'passed' } else { 'failed' }); $note = "$($o.passed) of $($o.steps) steps passed. $($o.note)" }
                'ask' {
                    $proc = Get-GameProcess
                    $reply = [ordered]@{ n = $o.n; ok = $true; note = '' }
                    if ($o.do -eq 'shot') {
                        $shots++
                        $name = ('{0:00}-{1}.png' -f $shots, ($o.arg -replace '[^\w\-]', '_'))
                        $how = if ($proc) { [ThornswoodRealClient.Win]::Shot($proc.MainWindowHandle, (Join-Path $Out $name)) } else { 'no game window' }
                        Say "shot $name ($how)"
                    } elseif ($o.do -eq 'key') {
                        $handle = if ($proc) { $proc.MainWindowHandle } else { [IntPtr]::Zero }
                        # A held key comes as { code, hold, with }; a tap as its code.
                        $delivery = if ($o.arg -is [int] -or $o.arg -is [long] -or $o.arg -is [string]) { Invoke-GameKey $handle $o.arg }
                                    else { Invoke-GameKey $handle $o.arg.code ([int]$o.arg.hold) @($o.arg.with) }
                        $reply.ok = $delivery.ok
                        $reply.note = $delivery.note
                        Say "key $(($o.arg | ConvertTo-Json -Compress)): $($delivery.note) (ok=$($delivery.ok))"
                    } elseif ($o.do -cin @('turn','wheel')) {
                        $handle = if ($proc) { $proc.MainWindowHandle } else { [IntPtr]::Zero }
                        if (Test-CameraInputRequest $o $runId $stepsJson.steps $cameraInputRequests) {
                            $delivery = Invoke-GameCameraInput $handle $o.do $o.arg
                        } else { $delivery = @{ ok = $false; note = 'camera input request does not match an unused opted-in plan step' } }
                        $reply.ok = $delivery.ok
                        $reply.note = $delivery.note
                        Say "camera $($o.do) $($o.arg): $($delivery.note) (ok=$($delivery.ok))"
                    } elseif ($o.do -ceq 'click') {
                        $handle = if ($proc) { $proc.MainWindowHandle } else { [IntPtr]::Zero }
                        if (Test-ClickRequest $o $runId $stepsJson.steps $clickRequests) {
                            $delivery = Invoke-GameClick $handle ([string]$o.arg.button) ([int]$o.arg.hold) ($stepsJson.steps[[int]$o.i].forward -eq $true)
                        } else { $delivery = @{ ok = $false; note = 'click request does not match an unused click step of the run' } }
                        $reply.ok = $delivery.ok
                        $reply.note = $delivery.note
                        Say "click $(($o.arg | ConvertTo-Json -Compress)): $($delivery.note) (ok=$($delivery.ok))"
                    } elseif ($o.do -ceq 'move') {
                        $handle = if ($proc) { $proc.MainWindowHandle } else { [IntPtr]::Zero }
                        if (Test-MoveRequest $o $runId $stepsJson.steps $moveRequests) {
                            $delivery = Invoke-GameMove $handle ([int]$o.arg.dx) ([int]$o.arg.dy)
                        } else { $delivery = @{ ok = $false; note = 'mouse move does not match a point step of the run, or is one too many' } }
                        $reply.ok = $delivery.ok
                        $reply.note = $delivery.note
                        if (-not $delivery.ok) { Say "move $(($o.arg | ConvertTo-Json -Compress)): $($delivery.note)" }
                    } elseif ($o.do -eq 'end') { $ended = $true }
                    [IO.File]::WriteAllText($ackFile, ($reply | ConvertTo-Json -Compress))
                }
            }
        }
        if ($ended) { break }
        if ($proc -and -not $tookRun -and $gameUpAt -and ((Get-Date) - $gameUpAt).TotalMinutes -ge $StallMinutes) {
            $why = "up $StallMinutes minutes without taking the run file"
            Say "The game has been $why; looking at where its threads wait."
            Save-GameStall $proc $why
            $result = 'stalled'; $note = "the game sat $StallMinutes minutes without taking the run file; its threads' stacks and wait chains are in game-stacks.txt"
            break
        }
        Start-Sleep -Milliseconds 200
    }
} catch {
    $result = 'error'
    $note = $_.Exception.Message
    Say "Stopped: $note"
} finally {
    # The launcher points Windows' Skyrim folders at this build for the game
    # and puts them back when it sees the game close, or when its window is
    # closed. Ending both by force skipped that, and after every run the two
    # folders were left pointing into Profile with the person's own moved
    # aside, until the next launcher start cleaned up "a redirect left behind
    # by a crash" (26 Nov, 12:42 PM on One). So the steps go in order: the
    # game closes, the launcher says it has put the folders back, and then its
    # window is closed as a person closes it.
    $ours = @(Get-Process -Name Thornswood -ErrorAction SilentlyContinue | Where-Object { $_.Path -and [string]::Equals($_.Path, $launcherExe, [StringComparison]::OrdinalIgnoreCase) })
    # Only the Dev install's game, and only when this run got as far as its
    # launcher: Main's game can have been started meanwhile.
    $gameExe = Join-Path $game 'SkyrimSE.exe'
    $proc = if ($launcher) { Get-Process -Name SkyrimSE -ErrorAction SilentlyContinue | Where-Object { $_.Path -and [string]::Equals($_.Path, $gameExe, [StringComparison]::OrdinalIgnoreCase) } }
    if ($proc) {
        $proc | Stop-Process -Force
        Say 'Closed the game.'
        if ($ours.Count) {
            # The launcher looks for the game every two seconds.
            $until = (Get-Date).AddSeconds(60)
            $back = $false
            while (-not $back -and (Get-Date) -lt $until) {
                foreach ($l in @(Read-LauncherLines)) { if ($l -match ($launcherStamp + 'Game closed after ')) { $back = $true } }
                if (-not $back) { Start-Sleep -Milliseconds 500 }
            }
            if ($back) { Say 'The launcher saw the game close and put the Skyrim folders back.' }
            else { Say 'The launcher did not say in 60 s that it saw the game close.' }
        }
    }
    foreach ($lp in $ours) {
        if ($lp.HasExited) { continue }
        [void]$lp.CloseMainWindow()
        if ($lp.WaitForExit(30000)) { Say "Closed the launcher, process $($lp.Id)." }
        else {
            # Its window did not close: a dialog or a wait in it. It is ended
            # rather than left open on somebody's PC, and the folders it held
            # are named below.
            $lp | Stop-Process -Force
            Say "The launcher, process $($lp.Id), did not close its window in 30 s, so it was ended."
        }
    }
    $left = @(Get-StillRedirected)
    if ($left.Count) {
        $leftNote = 'Windows'' Skyrim folders still point at this build after the run: ' + ($left -join '; ') + '. The next launcher start puts them back.'
        Say $leftNote
        $note = ($note + ' ' + $leftNote).Trim()
        if ($result -eq 'passed') { $result = 'failed' }
    }
    if (Test-Path -LiteralPath $runFile) { Remove-Item -LiteralPath $runFile -Force; Say 'The plugin never took the run file; removed it so the next Play does not run it.' }
}

# ------------------------------------------------------------ what it saw --
if (Test-Path -LiteralPath $resultsFile) { Copy-Item -LiteralPath $resultsFile -Destination (Join-Path $Out 'results.jsonl') }
if (Test-Path -LiteralPath $launcherLog) {
    $fs = [IO.File]::Open($launcherLog, 'Open', 'Read', 'ReadWrite')
    try {
        [void]$fs.Seek([Math]::Min($launcherLogStart, $fs.Length), 'Begin')
        $sr = New-Object IO.StreamReader($fs)
        [IO.File]::WriteAllText((Join-Path $Out 'launcher.log'), $sr.ReadToEnd())
    } finally { $fs.Dispose() }
}
# The game's own logs (skyrim-platform.log, which carries the engine's Trace
# lines, and the plugins' own thornswood-*.log in Data\Platform, the only copy
# of what they say since #10741) are written over at the next game
# start, so a run that kept only the launcher's lost them to whoever played
# next (26 Nov: #6619 needed a run's "Owner outfit" lines and none were left).
# Those this run's game wrote are kept, under game\. The game writes them in
# the install's own My Games, or in Windows' when the install plays the
# collection's game (the launcher's Files.SkseLogDir).
$mine = @(foreach ($skseLogs in @((Join-Path $Root 'Profile\MyGames\SKSE'), (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'My Games\Skyrim Special Edition\SKSE'))) {
    if (Test-Path -LiteralPath $skseLogs) { Get-ChildItem -LiteralPath $skseLogs -Filter '*.log' -File | Where-Object { $_.LastWriteTime -ge $runStarted } }
}
Get-ChildItem -LiteralPath $platform -Filter 'thornswood-*.log' -File | Where-Object { $_.LastWriteTime -ge $runStarted })
$mine = @($mine | Sort-Object Name -Unique)
if ($mine.Count) {
    $gameOut = Join-Path $Out 'game'
    New-Item -ItemType Directory -Force -Path $gameOut | Out-Null
    foreach ($f in $mine) {
        $fs = [IO.File]::Open($f.FullName, 'Open', 'Read', 'ReadWrite')
        try { $sr = New-Object IO.StreamReader($fs); [IO.File]::WriteAllText((Join-Path $gameOut $f.Name), $sr.ReadToEnd()) } finally { $fs.Dispose() }
    }
    Say ('Kept the game''s logs: ' + (($mine | ForEach-Object { $_.Name }) -join ', ') + '.')
}

if ($pluginOff) { $note = ($note + ' (' + $pluginOff + ')').Trim() }
$summary = @(
    "# Real game run $runId",
    '',
    "Result: $result. $note",
    "Install: $Root",
    "Steps: $Steps",
    '',
    '## What happened',
    ''
) + (Get-Content -LiteralPath $logFile | ForEach-Object { '    ' + $_ })
[IO.File]::WriteAllLines((Join-Path $Out 'summary.md'), $summary)
Say "Result: $result. $note"

if ($Publish) {
    $tag = $pin.Tag
    $zip = Join-Path (Split-Path $Out) ("real-client-$runId.zip")
    Compress-Archive -Path (Join-Path $Out '*') -DestinationPath $zip -Force
    $md = Join-Path (Split-Path $Out) ("real-client-$runId.md")
    Copy-Item -LiteralPath (Join-Path $Out 'summary.md') -Destination $md -Force
    # The run goes on a draft Release of its own. The build's Release cannot
    # take it: Releases here are immutable once published, and GitHub refused
    # the upload with 422 (16 Nov). A draft is never published, so it makes no
    # tag and only the team sees it, which suits screenshots of somebody's
    # game; every reader of Releases here leaves drafts out, as the content
    # builds' drafts rely on (#5191).
    $relTag = "real-client-$runId"
    $files = @($md, $zip) + @(Get-ChildItem -LiteralPath $Out -Filter '*.png' | ForEach-Object { $_.FullName })
    $relUrl = (gh release create $relTag @files --repo $Repo --draft --target $dep.sha --title "Real game run $runId on $tag" --notes-file $md | Select-Object -Last 1)
    if ($LASTEXITCODE -ne 0 -or -not $relUrl) { throw "Could not put the run on a draft Release $relTag" }
    $relUrl = ([string]$relUrl).Trim()
    Say "The run is on the draft Release $relTag ($relUrl)."
    # The ten newest runs stay, as the content builds keep a few drafts: a
    # run is read while its build is the one being tried.
    $rels = @()
    for ($page = 1; $page -le 50; $page++) {
        $got = @(gh api "repos/$Repo/releases?per_page=100&page=$page" | ConvertFrom-Json | ForEach-Object { $_ })
        if ($LASTEXITCODE -ne 0) { throw "Could not list the Releases to find older runs" }
        $rels += $got
        if ($got.Count -lt 100) { break }
    }
    $old = @($rels |
        Where-Object { $_.draft -and ([string]$_.tag_name).StartsWith('real-client-') } |
        Sort-Object { [datetime]$_.created_at } -Descending | Select-Object -Skip 10)
    foreach ($r in $old) {
        gh api --method DELETE "repos/$Repo/releases/$($r.id)" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not take down the older run $($r.tag_name)" }
        Say "Took down the older run $($r.tag_name)."
    }
}

if ($result -ne 'passed') { exit 1 }
