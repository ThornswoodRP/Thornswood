# #10445. Exercise the real download refusal and cleanup without the network.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'tests/Launcher-Csc.ps1')
$app = Join-Path (Split-Path -Parent $PSScriptRoot) app
$source = [IO.File]::ReadAllText((Join-Path $app 'VeloUpdate.cs'))
function MethodBlock([string]$start, [string]$end) {
    $at = $source.IndexOf($start, [StringComparison]::Ordinal)
    if ($at -lt 0) { throw "Missing $start" }
    $until = $source.IndexOf($end, $at, [StringComparison]::Ordinal)
    if ($until -lt 0) { throw "Missing $end" }
    return $source.Substring($at, $until - $at)
}
$update = MethodBlock 'public sealed class LauncherUpdate' '/// <summary>What the last'
$fetch = MethodBlock 'public static void FetchLauncher(' '        /// <summary>'
$package = MethodBlock 'static string PackagePath(' '        /// <summary>'
$driver = @"
using System;
using System.IO;
using System.IO.Compression;
using System.Threading.Tasks;
namespace Thornswood
{
    class IVelopackLocator { public string PackagesDir; public string UpdateExePath => null; }
    static class Velo { public static IVelopackLocator Locator; }
    class VelopackAsset { public string FileName; public string Version; }
    class UpdateInfo { public VelopackAsset TargetFullRelease; }
    class UpdateManager
    {
        public Task DownloadUpdatesAsync(UpdateInfo info, Action<int> progress)
        {
            var path = Path.Combine(Velo.Locator.PackagesDir, info.TargetFullRelease.FileName);
            using (var zip = ZipFile.Open(path, ZipArchiveMode.Create))
                zip.CreateEntry("lib/app/Game/Data/unlisted.esp");
            progress(100);
            return Task.CompletedTask;
        }
    }
    static class VeloRecord
    {
        public sealed class Manifest {}
        public sealed class GameFile { public string Path; public long Size; public string Sha256; }
        public sealed class GameList { public string Channel; public GameFile[] Files = Array.Empty<GameFile>(); }
        public static Manifest Get(string version, out string said) { said = ""; return new Manifest(); }
        public static GameList Game(Manifest record) => new GameList();
        public static GameList Setup(Manifest record, string channel) => new GameList { Channel = channel };
        public static string Sha256(Stream s) => throw new InvalidOperationException("Unexpected hash");
    }
    static class PlayProgress
    {
        public static void Plan(string phase, int count, string unit) {}
        public static void Part(long done, long size) {}
        public static void PartDone() {}
        public static void Files(string phase, long done, long total) {}
    }
    static class SignatureSaid
    {
        public static string Refusal(string file, string signer, string name, out string said)
            => throw new InvalidOperationException("Unexpected signature check");
    }
    static class Swallow { public static void Note(string where, Exception e) => throw e; }
    static class Failure { public static string Why(string where, Exception e) => e.Message; }
    static class Updater
    {
        const string ExpectedSigner = "scratch";
        $update
        $fetch
        $package
        public static void Main(string[] args)
        {
            Velo.Locator = new IVelopackLocator { PackagesDir = args[0] };
            string old = Path.Combine(args[0], "installed.nupkg");
            File.WriteAllText(old, "keep");
            var asset = new VelopackAsset { Version = "1.2.3", FileName = "refused.nupkg" };
            var update = new LauncherUpdate { Version = asset.Version, Channel = "dev", Manager = new UpdateManager(),
                                                Info = new UpdateInfo { TargetFullRelease = asset } };
            bool refused = false;
            try { FetchLauncher(update, _ => { }); }
            catch (Exception ex) when (ex.Message.Contains("The update package carries the game file Data/unlisted.esp"))
            {
                refused = true;
            }
            if (!refused) throw new Exception("The unlisted game file was not refused");
            if (update.Checked || update.Package != null || update.Record != null || update.Game != null || update.Setup != null)
                throw new Exception("The update was marked ready");
            if (File.Exists(Path.Combine(args[0], asset.FileName))) throw new Exception("The refused package remains");
            if (File.ReadAllText(old) != "keep" || Directory.GetFileSystemEntries(args[0]).Length != 1)
                throw new Exception("The packages folder changed");
            Console.WriteLine("PASS  Only the refused package was deleted and the update is not ready");
            Console.WriteLine("1 passed, 0 failed");
        }
    }
}
"@
$dll = Build-LauncherCode -Source $driver -File (Join-Path $app 'VeloPackage.cs') -Exe -Main 'Thornswood.Updater'
$scratchRoot = Join-Path ([IO.Path]::GetTempPath()) ('tw-bad-10445-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratchRoot)
try {
    Invoke-LauncherExe $dll $scratchRoot
    if ($LASTEXITCODE -ne 0) { throw 'The refused package check failed.' }
} finally {
    Remove-Item -LiteralPath $scratchRoot -Recurse -Force
}
