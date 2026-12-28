using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Velopack;
using Velopack.Locators;
using Velopack.Sources;

namespace Thornswood
{
    /// <summary>
    /// THE LAUNCHER UPDATES THROUGH VELOPACK (#4825). This replaces the
    /// launcher's own self update: version.json's launcherUrl, the download
    /// into %TEMP%, and the swap script that kept Thornswood.exe.old
    /// (SelfSwap.cs, gone with it). Velopack keeps the version before in its
    /// packages folder and applies a new one in a process of its own, so the
    /// way back the swap script was there for is Velopack's.
    ///
    /// What is checked, in order, before an update is applied:
    ///   1. Velopack checks every package it downloads against the sha256 its
    ///      channel's feed names (releases.&lt;channel&gt;.json on the Release).
    ///   2. That sha256 must be the one the Release's signed record lists for
    ///      that file (VeloRecord.Vouches), checked in Velopack's own checksum
    ///      step, so a package nobody signed for is refused before Velopack
    ///      keeps it or takes its Update.exe out of it.
    ///   3. Every file in the package, however it was put together (whole, or
    ///      rebuilt from the version before and its deltas): each game file by
    ///      size and sha256 against the signed game-files.json, each file
    ///      beside them against the signed setup-files.&lt;channel&gt;.json, each program by
    ///      Signature.Refusal (VeloPackage.cs).
    ///   4. The Update.exe Velopack took out of the package, by Signature.Refusal,
    ///      since it is what applies the update.
    /// A refusal deletes the package and says which check it failed; the
    /// launcher that is running is untouched.
    /// </summary>
    static partial class Updater
    {
        /// <summary>A newer launcher on this install's channel, found by CheckLauncher.</summary>
        public sealed class LauncherUpdate
        {
            internal UpdateManager Manager;
            internal UpdateInfo Info;
            /// <summary>The package's version, which is the new launcher's number.</summary>
            public string Version;
            public string Channel;
            /// <summary>The bytes the download is, as the feed gives them: the whole package, or its deltas.</summary>
            public long Size;
            /// <summary>Set by FetchLauncher once the package is downloaded and every check passed.</summary>
            internal bool Checked;
            // What FetchLauncher checked the package against, and where it is:
            // the game files go in from it (SyncPackage.cs).
            internal VeloRecord.Manifest Record;
            internal VeloRecord.GameList Game, Setup;
            internal string Package;
        }

        /// <summary>What the last launcher check found, in words, for launcher.log.</summary>
        public static string LastLauncherCheck = "";

        /// <summary>
        /// The Release this install's channel is on, whose signed record
        /// gave ServerCollectionRevision: the one this launcher is going to,
        /// or the one it is. Its modlist is the one the mods install from
        /// (ModlistSetup.FromRelease, #6244). Null until a check has read it.
        /// </summary>
        public static SemanticVersion ChannelOn;

        /// <summary>
        /// Asks this install's channel for a launcher newer than the one
        /// running. Null when there is none, or when Velopack did not install
        /// this launcher (LastLauncherCheck says which). Throws when the
        /// Releases could not be read, which is not the same as no update.
        ///
        /// Asked of GitHub itself (GitHub.cs, #5608): one read of the list of
        /// Releases, shared for a minute with every other reader, and the
        /// channel's feed of each Release it reads, downloaded once and kept.
        /// Nothing is asked of thornswood.net.
        /// </summary>
        public static LauncherUpdate CheckLauncher(Config cfg)
        {
            if (!Velo.Installed)
            {
                LastLauncherCheck = "This launcher was not installed by Thornswood's setup, so it does not update itself.";
                return null;
            }
            string channel = Velo.ChannelFor(cfg);
            var opts = new UpdateOptions();
            opts.ExplicitChannel = channel;
            // The channel's release is the one its server runs, the newest
            // Release at or below the one its Deployment names (ChannelSource,
            // THE CHANNEL'S DEPLOYMENT and THE CHANNEL'S RELEASE), so a lower
            // number than this one's is taken too: Velopack alone takes only a
            // higher one.
            opts.AllowVersionDowngrade = true;
            // Each delta is held to the signed record of its own Release, two
            // of GitHub's calls the first time (VeloRecord.Get), so a climb is
            // kept to MaxDeltas; further behind, the full package is one call.
            opts.MaximumDeltasBeforeFallback = MaxDeltas;
            var mgr = new CheckedUpdates(new ChannelSource(channel, MaxDeltas + 1), opts);
            UpdateInfo info = mgr.CheckForUpdatesAsync().GetAwaiter().GetResult();
            // The collection revision the channel's servers run is the one in
            // the signed record of the Release the channel is on: the one this
            // launcher is going to, or the one it is (#5767). Held to its
            // signature like every record; read once per Release (VeloRecord).
            SemanticVersion on = info != null ? info.TargetFullRelease.Version : Velo.Locator?.CurrentlyInstalledVersion;
            if (on != null)
            {
                string recordSaid;
                VeloRecord.Manifest record = VeloRecord.Get(on, out recordSaid);
                ServerRecordRevision = record.CollectionRevision;
                // Dev's servers run a revision of the Dev collection (#7193),
                // so a dev install is held to and sent to that one; main's,
                // and any Release from before it, to the main collection.
                VeloRecord.ChannelCollection devc = record.DevCollection;
                bool devOwn = channel == "dev" && devc != null && devc.Revision > 0 && Checks.IsSlug(devc.Slug);
                ServerCollectionSlug = devOwn ? devc.Slug : "";
                ServerCollectionRevision = devOwn ? devc.Revision : record.CollectionRevision;
                ChannelOn = on;
            }
            if (info == null)
            {
                LastLauncherCheck = "The launcher is the one the " + channel + " channel is on.";
                return null;
            }
            var u = new LauncherUpdate();
            u.Manager = mgr;
            u.Info = info;
            u.Version = info.TargetFullRelease.Version.ToString();
            u.Channel = channel;
            long deltas = 0;
            foreach (VelopackAsset d in info.DeltasToTarget) deltas += d.Size;
            u.Size = deltas > 0 && deltas <= info.TargetFullRelease.Size ? deltas : info.TargetFullRelease.Size;
            LastLauncherCheck = info.IsDowngrade
                // Main's and Dev's packages of one build are two (#10475).
                ? (u.Version == Version
                    ? "The " + channel + " channel is on launcher " + Version + " as well, in a package of its own."
                    : "The " + channel + " channel is on launcher " + u.Version + " now, a lower number than this one, " + Version + ".")
                : "Launcher " + u.Version + " is out on the " + channel + " channel; this one is " + Version + ".";
            return u;
        }

        /// <summary>
        /// The first half of a launcher update (UpdateStages.cs): downloads the
        /// package into Velopack's packages folder and makes every check in
        /// this file's header. Nothing is replaced. Throws with the reason, the
        /// package deleted, when a check fails.
        /// </summary>
        public static void FetchLauncher(LauncherUpdate u, Action<string> log)
        {
            log("Downloading launcher " + u.Version + "...");
            long size = u.Size;
            PlayProgress.Plan("Updating the launcher", 1, "updates");
            PlayProgress.Part(0, size);
            u.Manager.DownloadUpdatesAsync(u.Info, delegate (int p) { PlayProgress.Part(size * p / 100, size); }).GetAwaiter().GetResult();
            PlayProgress.PartDone();
            log("Checksum verified.");

            IVelopackLocator at = Velo.Locator;
            string pkg = PackagePath(at, u.Info.TargetFullRelease);
            if (!File.Exists(pkg))
                throw new Exception("Velopack said the launcher " + u.Version + " was downloaded, and there is no package at " + pkg + ". Nothing has been replaced.");
            try
            {
                string recordSaid;
                VeloRecord.Manifest m = VeloRecord.Get(u.Info.TargetFullRelease.Version, out recordSaid);
                if (recordSaid.Length > 0) log(recordSaid);
                VeloRecord.GameList list = VeloRecord.Game(m);
                VeloRecord.GameList setup = VeloRecord.Setup(m, u.Channel);
                string said;
                string why = VeloPackage.Refusal(pkg, list, setup, ExpectedSigner,
                    delegate (long done, long total) { PlayProgress.Files("Checking the update", done, total); }, out said);
                if (why.Length > 0) throw new Exception("The update package " + why);
                log(said);
                string updateExe = at.UpdateExePath;
                string exeSaid;
                string exeWhy = string.IsNullOrEmpty(updateExe) || !File.Exists(updateExe)
                    ? "is not there."
                    : SignatureSaid.Refusal(updateExe, ExpectedSigner, "Update.exe", out exeSaid);
                if (exeWhy.Length > 0) throw new Exception("Velopack's Update.exe, which applies the update, " + exeWhy);
                u.Record = m;
                u.Game = list;
                u.Setup = setup;
                u.Package = pkg;
            }
            catch (Exception ex)
            {
                try { File.Delete(pkg); } catch (Exception dex) { Swallow.Note("Updater.FetchLauncher, delete the refused package", dex); }
                throw new Exception(
                    "The launcher " + u.Version + " was refused: " + Failure.Why("VeloUpdate, " + u.Version, ex) + ". " +
                    "Nothing has been replaced and the one you are running is untouched. " +
                    "Tell Patrick before running anything.");
            }
            u.Checked = true;
        }

        /// <summary>
        /// Where Velopack keeps the package <paramref name="a"/> once it has
        /// it: its file name in the packages folder, each character Windows
        /// does not allow in a name as '_'. Velopack's own helper for this is
        /// internal to it, so this is the same rule (PathUtil.GetSafeFilename
        /// in Velopack 1.2.161).
        /// </summary>
        static string PackagePath(IVelopackLocator at, VelopackAsset a)
        {
            char[] bad = Path.GetInvalidFileNameChars();
            char[] name = Path.GetFileName(a.FileName).ToCharArray();
            for (int i = 0; i < name.Length; i++) if (Array.IndexOf(bad, name[i]) >= 0) name[i] = '_';
            return Path.Combine(at.PackagesDir, new string(name));
        }

        /// <summary>
        /// The second half: the checked package goes in once this launcher has
        /// closed (Velo.ExitApply, the last line of Main), and Velopack starts
        /// the new one. The caller closes the window.
        /// </summary>
        public static void ApplyLauncher(LauncherUpdate u)
        {
            if (u == null || !u.Checked) throw new Exception("The launcher update was not downloaded and checked, so it is not applied.");
            Velo.ApplyOnExit(u.Manager, u.Info.TargetFullRelease);
        }

        /// <summary>
        /// The launcher could not start (Shell.Main). Everywhere else the
        /// launcher's own update is asked for from the window (ShellUpdate.cs),
        /// so a launcher whose window cannot open would never reach the one
        /// that fixes it: on 2 Nov the launcher from #5381 stopped as its
        /// window was first laid out, and the fixed one could reach that PC
        /// only by running the setup again. Here, with no window, this
        /// install's channel is asked, a newer launcher is fetched and checked
        /// like any other (FetchLauncher, every check in this file's header),
        /// and it is staged, so Velo.ExitApply, the last line of Main, puts it
        /// in and starts it. Never throws. Returns what to tell the person.
        /// </summary>
        public static string AfterFailedStart(Config cfg, Action<string> log)
        {
            try
            {
                LauncherUpdate u = CheckLauncher(cfg);
                if (u == null) return LastLauncherCheck;
                FetchLauncher(u, log);
                ApplyLauncher(u);
                return "A newer launcher, " + u.Version + ", was found on the " + u.Channel + " channel and checked. " +
                       "It goes in as this one ends, and starts by itself.";
            }
            catch (Exception ex)
            {
                return "No newer launcher could be put in: " + Failure.Say("VeloUpdate, putting in a newer launcher", ex);
            }
        }

        /// <summary>
        /// Velopack's update manager with the signed record held in its
        /// checksum step (check 2 in the header): Velopack calls it for the
        /// whole package and for each delta it downloads, before it keeps the
        /// file, so a refusal here leaves nothing behind it would use.
        /// </summary>
        sealed class CheckedUpdates : UpdateManager
        {
            public CheckedUpdates(IUpdateSource source, UpdateOptions options) : base(source, options, null) { }

            protected override async Task VerifyPackageChecksumAsync(VelopackAsset release, string filePathOverride = null)
            {
                await base.VerifyPackageChecksumAsync(release, filePathOverride).ConfigureAwait(false);
                string why = VeloRecord.Vouches(release);
                if (why.Length > 0) throw new Exception("The package " + (release == null ? "" : release.FileName + " ") + why);
            }
        }

        /// <summary>The GitHub environment whose Deployments say which release a channel is on: Main for main, Dev for dev.</summary>
        internal static string EnvironmentOf(string channel)
        {
            return channel == "main" ? "Main" : "Dev";
        }

        /// <summary>
        /// Whether the Release <paramref name="tag"/> is one of the channel's
        /// at or below the build Release whose key is <paramref name="top"/>
        /// (BuildKey): dev's are the build Releases themselves, main's the
        /// main-build Releases promote-main.yml puts main's package on
        /// (VeloRecord.MainRelease). Any other tag is no channel's.
        /// </summary>
        internal static bool OnChannel(string channel, string tag, long top)
        {
            if (top < 0 || string.IsNullOrEmpty(tag)) return false;
            string build = tag;
            if (channel == "main")
            {
                if (!tag.StartsWith("main-", StringComparison.Ordinal)) return false;
                build = tag.Substring("main-".Length);
            }
            long k = BuildKey(build);
            return k >= 0 && k <= top;
        }

        /// <summary>
        /// How many Deployments' statuses one read asks at most before it
        /// gives up on finding a successful one. Each is one request.
        /// </summary>
        const int DeployStatusReads = 6;

        /// <summary>How long one read of an environment's Deployments serves every reader: the update check, main's number and the News tab.
        /// The start check's build polls every few seconds and must see the
        /// poll read the Deployments again, so there a read serves one second,
        /// the same gap LauncherCheckDue keeps between its asks.</summary>
#if THORNSWOOD_SMOKE
        static readonly TimeSpan DeployedFresh = TimeSpan.FromSeconds(1);
#else
        static readonly TimeSpan DeployedFresh = TimeSpan.FromMinutes(1);
#endif

        static readonly object deployLock = new object();
        // Deployments GitHub said succeeded: a status that is success stays
        // the newest one, so it is not asked again.
        static readonly HashSet<long> deploySucceeded = new HashSet<long>();
        // Each environment's last answer and when it was read.
        static readonly Dictionary<string, KeyValuePair<DateTime, string>> deployedRead = new Dictionary<string, KeyValuePair<DateTime, string>>(StringComparer.Ordinal);

        static readonly Regex BuildTag = new Regex(@"^build-(\d{8})\.(\d{1,9})$");
        static readonly Regex NumberTag = new Regex(@"^build-1\.3\.(\d{1,5})$");

        /// <summary>
        /// A build tag as a number that sorts the way the Releases were made:
        /// build-1.3.&lt;n&gt; by n, after every build-&lt;yyyyMMdd&gt;.&lt;n&gt; from
        /// before it (the date numbers of 1 to 8 Nov 2026, whose notes stay
        /// on the tab), those by the day, then the day's count. -1 for
        /// anything else.
        /// </summary>
        internal static long BuildKey(string tag)
        {
            if (string.IsNullOrEmpty(tag)) return -1;
            Match v = NumberTag.Match(tag);
            if (v.Success) return 100000000000000000L + long.Parse(v.Groups[1].Value, CultureInfo.InvariantCulture);
            Match m = BuildTag.Match(tag);
            if (!m.Success) return -1;
            return long.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) * 1000000000L
                 + long.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
        }

        /// <summary>
        /// What the update check and the News tab read of a Deployment: its id, and the build Release
        /// its payload names ({"release": "build-..."}, merge-release.yml and
        /// promote-main.yml). The payload is read as it comes, since GitHub
        /// gives an object, an empty one or a string.
        /// </summary>
        internal sealed class GitHubDeployment
        {
            [JsonPropertyName("id")] public long Id { get; set; }
            [JsonPropertyName("payload")] public JsonElement Payload { get; set; }

            [JsonIgnore]
            public string ReleaseTag
            {
                get
                {
                    JsonElement r;
                    if (Payload.ValueKind != JsonValueKind.Object || !Payload.TryGetProperty("release", out r) || r.ValueKind != JsonValueKind.String)
                        return null;
                    return r.GetString();
                }
            }
        }

        /// <summary>A Deployment's status: success once the agent has the server on it.</summary>
        internal sealed class GitHubStatus
        {
            [JsonPropertyName("state")] public string State { get; set; }
        }

        /// <summary>
        /// The tag of the build Release the newest successful Deployment to
        /// environment names, or null when none of its Deployments names one
        /// that succeeded. A Deployment that names no build Release (a Ship's
        /// record from before #5179, or the one GitHub lists for a job waiting
        /// on an approval) is passed over without asking its status. GitHub
        /// lists Deployments newest first, and a newer one still running or
        /// failed leaves the server on the one before, so the first success
        /// is the answer. The list is read page by page to that success or to
        /// its end: until 23 Dec 2026 only the newest twenty were read, and
        /// once twenty waits on an approval stood in front of the build Main
        /// runs, main's launchers were told Main runs nothing and took no
        /// update. One read serves every reader for DeployedFresh.
        /// Throws when GitHub could not be read, or when none of the newest
        /// DeployStatusReads that name a release succeeded.
        /// </summary>
        internal static string DeployedRelease(string environment)
        {
            lock (deployLock)
            {
                KeyValuePair<DateTime, string> had;
                if (deployedRead.TryGetValue(environment, out had) && DateTime.UtcNow - had.Key < DeployedFresh) return had.Value;
            }
            string found = null;
            int asked = 0;
            for (int page = 1; found == null; page++)
            {
                List<GitHubDeployment> list = JsonSerializer.Deserialize(
                    GitHub.Json("/deployments?environment=" + Uri.EscapeDataString(environment) + "&per_page=100&page=" + page.ToString(CultureInfo.InvariantCulture)),
                    DeploymentJson.Default.ListGitHubDeployment);
                if (list == null) break;
                foreach (GitHubDeployment d in list)
                {
                    string tag = d == null ? null : d.ReleaseTag;
                    if (BuildKey(tag) < 0) continue;
                    bool known;
                    lock (deployLock) known = deploySucceeded.Contains(d.Id);
                    if (known) { found = tag; break; }
                    if (asked == DeployStatusReads)
                        throw new Exception("none of the newest " + DeployStatusReads + " Deployments to " + environment + " that name a release ended in success");
                    asked++;
                    List<GitHubStatus> st = JsonSerializer.Deserialize(
                        GitHub.Json("/deployments/" + d.Id.ToString(CultureInfo.InvariantCulture) + "/statuses?per_page=1"),
                        DeploymentJson.Default.ListGitHubStatus);
                    if (st != null && st.Count > 0 && st[0] != null && st[0].State == "success")
                    {
                        lock (deployLock) deploySucceeded.Add(d.Id);
                        found = tag;
                        break;
                    }
                }
                if (list.Count < 100) break;
            }
            lock (deployLock) deployedRead[environment] = new KeyValuePair<DateTime, string>(DateTime.UtcNow, found);
            return found;
        }

        /// <summary>
        /// The next read of an environment's Deployments asks GitHub, not the
        /// minute's answer: Play has to know the build the server runs now.
        /// </summary>
        internal static void AskDeploymentsAgain()
        {
            lock (deployLock) deployedRead.Clear();
        }

        /// <summary>Forgets what DeployedRelease read, so a harness can start over.</summary>
        internal static void ForgetDeployed()
        {
            lock (deployLock) { deployedRead.Clear(); deploySucceeded.Clear(); }
        }

        /// <summary>
        /// The feed cut to the channel's release (ChannelSource, THE CHANNEL'S
        /// RELEASE): the full package of the newest published Release among
        /// <paramref name="assets"/>, by <paramref name="published"/>, and
        /// every package numbered at or below it, which are the deltas
        /// Velopack may climb to it by. Anything numbered higher, from a
        /// Release published before it, is dropped, so the newest Release's
        /// package is the highest left and Velopack takes it. Empty when the
        /// newest Release carries no full package.
        ///
        /// A Release's feed also lists the full package of the release its
        /// delta was made from (vpk keeps it in the feed it writes), under the
        /// same Release, so of the newest Release's full packages the highest
        /// numbered is its own.
        /// </summary>
        internal static VelopackAsset[] ChannelRelease(VelopackAsset[] assets, Func<VelopackAsset, DateTime?> published)
        {
            if (assets == null || assets.Length == 0) return new VelopackAsset[0];
            VelopackAsset target = null;
            DateTime newest = DateTime.MinValue;
            foreach (VelopackAsset a in assets)
            {
                if (a == null || a.Type != VelopackAssetType.Full || a.Version == null) continue;
                DateTime? at = published(a);
                if (at == null) continue;
                if (target == null || at.Value > newest || (at.Value == newest && a.Version > target.Version)) { target = a; newest = at.Value; }
            }
            if (target == null) return new VelopackAsset[0];
            return assets.Where(a => a != null && a.Version != null && a.Version <= target.Version).ToArray();
        }

        /// <summary>
        /// How many deltas Velopack may climb by before it takes the full
        /// package instead. Velopack's own default is ten; each delta costs a
        /// download and its Release's record, from GitHub's sixty calls an
        /// hour (GitHub.cs), so a launcher further behind takes one package.
        /// </summary>
        internal const int MaxDeltas = 4;

        /// <summary>
        /// The Releases of this repository that carry the channel's feed,
        /// newest first, read from GitHub by the launcher itself (GitHub.cs,
        /// #5608), and the feed of each.
        ///
        /// Velopack's own GitHub source reads only the ten newest Releases,
        /// and every merge to main that changes something makes a Release
        /// while only those that changed the launcher or the game files carry
        /// a package (merge-release.yml), so ten in a row without one would
        /// hide the newest launcher. This reads the list a hundred a page and
        /// keeps the ones with the channel's feed: the newest, and the ones
        /// before it Velopack may take deltas from (MaxDeltas).
        ///
        /// THE CHANNEL'S DEPLOYMENT (#6210; DECIDED.md: "which release a
        /// channel gets comes from its Dev or Main Deployment"). Only the
        /// Releases at or below the build Release the channel's newest
        /// successful Deployment names are read (DeployedRelease): dev's
        /// build-1.3.&lt;n&gt;, main's main-build-1.3.&lt;n&gt;. A Release is
        /// published before its Deployment is made (merge-release.yml, and
        /// promote-main.yml for main's), and until this the newest published
        /// one was taken: on 15 Nov 2026 dev launchers took build-1.3.72 at
        /// 3:14:50 PM, the box refused its Deployment at 3:16:16 PM, and every
        /// dev launcher held game files the dev server did not run, so Play
        /// was refused. Now a Release reaches a channel's launchers when the
        /// box has its server on it, and a refused Deployment leaves both on
        /// the release before.
        ///
        /// THE CHANNEL'S RELEASE. Velopack on its own takes
        /// the highest version anywhere in the feed, and only when it is
        /// higher than the running one. So a Release published after one with
        /// a higher number, a promotion of an older build to main, would never
        /// reach anybody. Here the feed is cut to the newest Release's full
        /// package and what is numbered at or below it (ChannelRelease), and
        /// CheckLauncher lets Velopack take a lower number than the running
        /// one, so every install goes to the release its channel is on, up or
        /// down, with every check in this file's header all the same.
        ///
        /// Each Release's feed is downloaded once and kept (GitHub.File), and
        /// every package Velopack fetches comes from its API address with
        /// Accept: application/octet-stream (GetAssetUrlFromName), which
        /// GitHub answers with a redirect to its storage.
        /// </summary>
        internal sealed class ChannelSource : GithubSource
        {
            readonly string channel;
            readonly string feedName;
            readonly int take;
            // The Release each of Velopack's GithubRelease stands for, so a
            // file's API address comes from what GitHub said.
            readonly Dictionary<GithubRelease, GitHub.Release> from = new Dictionary<GithubRelease, GitHub.Release>();

            /// <param name="take">How many of the Releases with the channel's
            /// feed to read: MaxDeltas + 1 for an update, the newest and the
            /// ones Velopack may take deltas from; 1 for what the channel is
            /// on (MainVersion.cs), which is the newest Release's own package.</param>
            public ChannelSource(string channel, int take) : base(Velo.RepoUrl, null, true, null)
            {
                this.channel = channel;
                feedName = "releases." + channel + ".json";
                this.take = take;
            }

            public override Task<VelopackAssetFeed> GetReleaseFeed(Velopack.Logging.IVelopackLogger logger, string appId, string channel, Guid? stagingId = null, VelopackAsset latestLocalRelease = null)
            {
                var entries = new List<VelopackAsset>();
                foreach (GithubRelease r in GetReleases(Prerelease).GetAwaiter().GetResult())
                {
                    GitHub.Release g = from[r];
                    string text = System.Text.Encoding.UTF8.GetString(GitHub.File(g.TagName, feedName)).TrimStart('\uFEFF');
                    VelopackAssetFeed feed = VelopackAssetFeed.FromJson(text);
                    if (feed == null || feed.Assets == null) continue;
                    foreach (VelopackAsset f in feed.Assets) entries.Add(new GitBaseAsset(f, r));
                }
                return Task.FromResult(new VelopackAssetFeed
                {
                    Assets = ChannelRelease(entries.ToArray(), a => a is GitBaseAsset g && g.Release != null ? g.Release.PublishedAt : null)
                });
            }

            protected override Task<GithubRelease[]> GetReleases(bool includePrereleases)
            {
                string environment = EnvironmentOf(channel);
                string on = DeployedRelease(environment);
                if (on == null)
                    throw new Exception("No Deployment of a release to " + environment + " has ended in success on GitHub, so the " + channel + " channel is on no release yet.");
                long top = BuildKey(on);
                // The Release is published before its Deployment is made, so a
                // kept list without it was read before it was out.
                GitHub.ListWith(channel == "main" ? "main-" + on : on);
                Func<GitHub.Release, bool> carries = r => (includePrereleases || !r.Prerelease) && r.File(feedName) != null && OnChannel(channel, r.TagName, top);
                var picked = new List<GithubRelease>();
                foreach (GitHub.Release r in GitHub.Releases(carries, take).Where(carries).Take(take))
                {
                    var v = new GithubRelease
                    {
                        Name = r.TagName,
                        Prerelease = r.Prerelease,
                        PublishedAt = r.PublishedAt.Value.UtcDateTime,
                        Assets = r.Assets.Where(a => a != null && a.Uploaded)
                                         .Select(a => new GithubReleaseAsset { Name = a.Name, Url = a.Url })
                                         .ToArray()
                    };
                    from[v] = r;
                    picked.Add(v);
                }
                return Task.FromResult(picked.ToArray());
            }

            /// <summary>
            /// The tag of the Release a file of the feed this source read
            /// came from, or null for one it did not read.
            /// </summary>
            public string ReleaseOf(VelopackAsset a)
            {
                return a is GitBaseAsset g && g.Release != null ? g.Release.Name : null;
            }

            /// <summary>
            /// Where a file of <paramref name="release"/> is fetched from: its
            /// API address, which has to be one of this repository's Release
            /// files (GitHub.AssetUrl).
            /// </summary>
            protected override string GetAssetUrlFromName(GithubRelease release, string assetName)
            {
                GitHub.Release g;
                if (release == null || !from.TryGetValue(release, out g))
                    throw new ArgumentException("The Release " + (release == null ? "" : release.Name) + " was not read from GitHub's list.");
                GitHub.Asset a = g.File(assetName);
                if (a == null) throw new ArgumentException("The Release " + g.TagName + " has no " + assetName + ".");
                return GitHub.AssetUrl(a);
            }
        }
    }

    /// <summary>
    /// GitHub's Deployments and their statuses, as DeployedRelease reads them
    /// for the update check and the News tab (#6210), compiled when the
    /// launcher builds (no reflection, so it works in the native build).
    /// Strings read loosely (LooseString), like every document from outside.
    /// It is beside the update check, which ShipRoot compiles too.
    /// </summary>
    [JsonSourceGenerationOptions(Converters = new[] { typeof(LooseString) })]
    [JsonSerializable(typeof(List<Updater.GitHubDeployment>))]
    [JsonSerializable(typeof(List<Updater.GitHubStatus>))]
    internal partial class DeploymentJson : JsonSerializerContext
    {
    }
}
