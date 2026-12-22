Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Scr {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct DM {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string a; public short b, c; public short size; public short d; public int fields;
    public int x, y, o, f; public short g, h, i, j, k; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string l; public short m;
    public int bpp, w, ht, fl, hz, n1, n2, n3, n4, n5, n6, n7, n8; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int EnumDisplaySettingsW(string d, int n, ref DM m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsW(ref DM m, int f);
  public static string Size(int w, int h) { var m = new DM(); m.size = (short)Marshal.SizeOf(typeof(DM)); EnumDisplaySettingsW(null, -1, ref m); string was = m.w + "x" + m.ht; m.w = w; m.ht = h; m.fields = 0x80000 | 0x100000; return was + " -> " + ChangeDisplaySettingsW(ref m, 0); }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
}
'@
Write-Host "screen: $([Scr]::Size(1920,1080))"
$to = Join-Path $env:RUNNER_TEMP 'shots\real'; $null = New-Item -ItemType Directory -Force $to
function Shot($p, [string]$name) {
  $p.Refresh(); $h = $p.MainWindowHandle
  $null = [Scr]::SetForegroundWindow($h); Start-Sleep -Milliseconds 700
  $r = New-Object Scr+R; $null = [Scr]::GetWindowRect($h, [ref]$r)
  $w = $r.r - $r.l; $ht = $r.b - $r.t
  $b = New-Object Drawing.Bitmap $w, $ht; $g = [Drawing.Graphics]::FromImage($b)
  $dc = $g.GetHdc(); $ok = [Scr]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc)
  $b.Save((Join-Path $to "$name.png")); $g.Dispose(); $b.Dispose()
  Write-Host "shot $name ${w}x$ht printed=$ok title=$($p.MainWindowTitle)"
}
function Press($p, [string]$name) {
  $root = [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
  $c = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::NameProperty), $name
  foreach ($e in $root.FindAll('Descendants', $c)) {
    $pat = $null
    if ($e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) { $pat.Invoke(); return }
    if ($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pat)) { $pat.Select(); return }
  }
  Write-Host "no control named $name can be pressed"
}
function WaitWindow($p) { $until = (Get-Date).AddSeconds(90); while ((Get-Date) -lt $until) { $p.Refresh(); if ($p.HasExited) { throw "ended with exit $($p.ExitCode)" }; if ($p.MainWindowHandle -ne 0) { return }; Start-Sleep -Milliseconds 500 }; throw 'no window' }

# The launcher, on a root of its own, as Test-LauncherStarts.ps1 starts it.
$root = Join-Path $env:RUNNER_TEMP 'shot-root'; $prof = Join-Path $root 'Profile'; $null = New-Item -ItemType Directory -Force $prof
$pages = @{}; foreach ($x in 'terms', 'privacy', 'rules') { $pages[$x] = @{ url = "https://thornswood.net/$x"; sha256 = '' } }
@{ accepted = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"); pages = $pages } | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $prof 'accepted.json')
$p = Start-Process (Join-Path $env:RUNNER_TEMP 'launcher\Launcher\Thornswood.exe') -ArgumentList '-root', ('"' + $root + '"') -PassThru
try {
  WaitWindow $p; Start-Sleep 12; Shot $p 'launcher-play'
  foreach ($n in 'Gallery', 'News', 'Diagnostics', 'Settings') { Press $p $n; Start-Sleep 5; Shot $p ("launcher-" + $n.ToLower()) }
} finally { Get-Content (Join-Path $prof 'launcher.log') -ErrorAction SilentlyContinue | Select-Object -Last 60; if (-not $p.HasExited) { $null = $p.CloseMainWindow(); if (-not $p.WaitForExit(10000)) { $p.Kill() } } }

# The setup, installed by Velopack's own Setup.exe as a download is.
$setup = Get-ChildItem (Join-Path $env:RUNNER_TEMP 'packed') -Filter '*Setup.exe' | Select-Object -First 1
Write-Host "running $($setup.FullName)"
$s = Start-Process $setup.FullName -ArgumentList '--silent' -PassThru; $null = $s.WaitForExit(120000)
Start-Sleep 5
$exe = Join-Path $env:LOCALAPPDATA 'Thornswood\current\Thornswood.exe'
$p = Get-Process Thornswood -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { $p = Start-Process $exe -PassThru }
WaitWindow $p; Start-Sleep 6; Shot $p 'setup-choices'
if (-not $p.HasExited) { $p.Kill() }
