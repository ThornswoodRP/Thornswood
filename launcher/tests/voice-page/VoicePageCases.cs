using System;
using System.IO;
using System.Linq;
using System.Threading;

namespace Thornswood
{
    // Run by launcher\tests\test-voice-page.ps1, with the whole launcher.
    static unsafe class VoicePageCases
    {
        static int pass, fail;
        static void Check(string name, bool ok)
        {
            if (ok) pass++; else fail++;
            Console.WriteLine((ok ? "PASS  " : "FAIL  ") + name);
        }
        static bool Soon(Func<bool> done) { return SpinWait.SpinUntil(done, 10000); }

        static int Main(string[] args)
        {
            Files();
            Sharing(args[0]);
            Loudness();
            Picking();
            Channel(args[0]);
            Console.WriteLine(pass + " passed, " + fail + " failed");
            return fail == 0 ? 0 : 1;
        }

        static void Files()
        {
            var a = VoicePage.Read("volume=35\r\nnoise=0\r\nmicrophone=  Desk mic \r\npick=171\r\n");
            Check("the game's four lines are read", a.Volume == 35 && a.Noise == false && a.Pick == "171");
            Check("a microphone's name keeps the spaces at its ends", a.Microphone == "  Desk mic ");
            a = VoicePage.Read("volume=80\nnoise=1\n");
            Check("no microphone line is no pick", a.Volume == 80 && a.Noise == true && a.Microphone == null && a.Pick == null);
            a = VoicePage.Read("volume=80\nmicrophone=\npick=5");
            Check("an empty microphone is the Windows default", a.Microphone == "" && a.Pick == "5");
            a = VoicePage.Read("volume=loud\nnoise=2\nvolume\n=3");
            Check("a line that says nothing sensible changes nothing", a.Volume == null && a.Noise == null);
            Check("a volume over 100 is 100", VoicePage.Read("volume=900").Volume == 100);
            Check("a name with an equals sign is whole", VoicePage.Read("microphone=A=B").Microphone == "A=B");
            Check("the launcher's file names what it takes, the chosen one and every microphone once",
                VoicePage.Offer("B ", true, new[] { "A", "B ", "a", " " }) == "takes=microphone,volume,noise\nmicrophone=B \nA\nB \n");
            Check("the filter is not offered for a microphone that cannot go without it",
                VoicePage.Offer("", false, new[] { "A" }) == "takes=microphone,volume\nmicrophone=\nA\n");
        }

        static float Peak(int volume)
        {
            var mix = new VoiceMix();
            mix.Hrtf.Wait();
            mix.SetVolume(VoicePage.Gain(volume));
            mix.Add(1, false);
            mix.SetPosition(1, 0, 0, -1);
            mix.SetLevel(1, 0.5);
            var tone = new float[VoiceMix.Frame];
            var ears = new float[VoiceMix.Frame * 2];
            float peak = 0;
            long n = 0;
            for (int frame = 0; frame < 60; frame++)
            {
                for (int i = 0; i < tone.Length; i++) tone[i] = 0.2f * (float)Math.Sin(2 * Math.PI * 440 * n++ / VoiceMix.Rate);
                mix.Push(1, tone);
                mix.Render(ears, VoiceMix.Frame);
                if (frame >= 50) peak = Math.Max(peak, ears.Max(Math.Abs));
            }
            return peak;
        }

        // The game writes a line once, so a write that fails is a line lost.
        static void Sharing(string root)
        {
            string file = Path.Combine(root, "voice-ptt.txt");
            File.WriteAllText(file, "0 local");
            int refused = 0, reads = 0;
            bool stop = false;
            var launcher = new Thread(() => { while (!Volatile.Read(ref stop)) { Voice.ReadShared(file); Interlocked.Increment(ref reads); } });
            launcher.Start();
            for (int i = 0; i < 2000 || (Volatile.Read(ref reads) < 2000 && launcher.IsAlive); i++)
            {
                try { File.WriteAllText(file, i % 2 == 0 ? "1 local" : "0 local"); }
                catch (IOException) { refused++; }
            }
            Volatile.Write(ref stop, true);
            launcher.Join();
            Check("the game's writes go through while the launcher reads the same file (" + refused + " refused)", refused == 0);
            using (new FileStream(file, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete)) Voice.WriteShared(file, "1 yell");
            Check("the launcher's own write goes through while the game has the file open", Voice.ReadShared(file) == "1 yell");
        }

        static void Loudness()
        {
            float plain = Peak(80);
            Check("80 plays voices at the level they are mixed at", VoicePage.Gain(80) == 1 && plain > 0.02f);
            Check("40 is half as loud", Math.Abs(Peak(40) / plain - 0.5) < 0.01);
            Check("100 is a quarter louder", Math.Abs(Peak(100) / plain - 1.25) < 0.01);
            Check("0 is silent", Peak(0) < plain / 1000);
        }

        static void Picking()
        {
            var changes = new DefaultEndpointChanges();
            long seen = changes.Version(VoiceCom.eCapture);
            Check("nothing is opened again until something is chosen",
                !changes.ShouldReopen(VoiceCom.eCapture, ref seen, "A", () => "B", out _));
            changes.Chosen(VoiceCom.eCapture);
            Check("another microphone chosen is opened in place of this one",
                changes.ShouldReopen(VoiceCom.eCapture, ref seen, "A", () => "B", out _));
            Check("the same microphone without its filter is opened in place of this one",
                changes.ShouldReopen(VoiceCom.eCapture, ref seen, "A", () => "A|raw", out _));
            Check("choosing the one already open leaves it alone",
                !changes.ShouldReopen(VoiceCom.eCapture, ref seen, "A", () => "A", out _));
            Check("the speakers are not touched by it", changes.Version(VoiceCom.eRender) == 0);

            int told = 0;
            nint at = 0;
            using (var watch = new VoiceDefaultDevices(p => { at = p; return 0; }, p => 0, null, () => told++))
            {
                void** table = *(void***)at;
                ((delegate* unmanaged[MemberFunction]<void*, char*, uint, int>)table[3])((void*)at, null, 1);
                ((delegate* unmanaged[MemberFunction]<void*, char*, int>)table[4])((void*)at, null);
                ((delegate* unmanaged[MemberFunction]<void*, char*, int>)table[5])((void*)at, null);
                ((delegate* unmanaged[MemberFunction]<void*, int, int, char*, int>)table[6])((void*)at, 1, 2, null);
            }
            Check("Windows saying a device came, went, changed or became the default is each told", told == 4);
        }

        // The channel as the launcher starts it, with files in place of the game.
        static void Channel(string root)
        {
            Paths.Root = root;
            Paths.Game = Path.Combine(root, "Game");
            Paths.ProfileDir = Path.Combine(root, "Profile");
            Paths.LogFile = Path.Combine(Paths.ProfileDir, "launcher.log");
            string platform = Path.Combine(Paths.Game, "Data", "Platform");
            // ChannelDirs names it with Windows' separator.
            string asNamed = Path.Combine(Paths.Game, "Data\\Platform");
            Directory.CreateDirectory(platform);
            Directory.CreateDirectory(asNamed);
            Directory.CreateDirectory(Paths.ProfileDir);
            string settings = Path.Combine(asNamed, "voice-settings.txt"), mics = Path.Combine(asNamed, "voice-mics.txt");
            string Mics() { return File.Exists(mics) ? Voice.ReadShared(mics) : ""; }
            void Game(string text) { File.WriteAllText(settings, text); }

            File.WriteAllText(settings, "volume=60\nnoise=1\nmicrophone=Old pick\npick=1\n");
            var cfg = new Config { MicrophoneName = "Launcher pick" };
            int picks = 0;
            Voice.OnMicrophone = name => { cfg.MicrophoneName = name; Interlocked.Increment(ref picks); Voice.MicrophoneChosen(); };
            Voice.Microphones = () => new System.Collections.Generic.List<string> { "Launcher pick", "Game pick" };
            Voice.FilterCanGoOff = c => c.MicrophoneName != "Game pick";
            Voice.Start(delegate { }, cfg);

            Check("the microphones are written when the launcher starts", Soon(() => Mics().Contains("microphone=Launcher pick\n")));
            Check("with their names and what the game can set", Mics() == "takes=microphone,volume,noise\nmicrophone=Launcher pick\nLauncher pick\nGame pick\n");
            Game("volume=61\nnoise=1\nmicrophone=Old pick\npick=1\n");
            Thread.Sleep(500);
            Check("a pick from before the launcher started does not undo the launcher's own", picks == 0 && cfg.MicrophoneName == "Launcher pick");
            Game("volume=61\nnoise=1\nmicrophone=Game pick\npick=2\n");
            Check("a pick in the game is taken", Soon(() => Volatile.Read(ref picks) == 1) && cfg.MicrophoneName == "Game pick");
            Check("and the game is told which one is chosen", Soon(() => Mics().Contains("microphone=Game pick\n")));
            Check("and that this one cannot go without its filter", Mics().StartsWith("takes=microphone,volume\n"));
            cfg.MicrophoneName = "Launcher pick";
            Voice.MicrophoneChosen();
            Check("a pick in the launcher reaches the game", Soon(() => Mics().Contains("microphone=Launcher pick\n")));
            Game("volume=20\nnoise=0\nmicrophone=Game pick\npick=2\n");
            Thread.Sleep(500);
            Check("a drag of the volume does not bring an older pick back", picks == 1 && cfg.MicrophoneName == "Launcher pick");
            Game("volume=20\nnoise=0\nmicrophone=Game pick\npick=3\n");
            Check("the same microphone picked again is a new pick", Soon(() => Volatile.Read(ref picks) == 2) && cfg.MicrophoneName == "Game pick");
            Game("volume=20\nnoise=0\nmicrophone=\npick=4\n");
            Check("the Windows default can be picked", Soon(() => Volatile.Read(ref picks) == 3) && cfg.MicrophoneName == "");
            Soon(() => Mics().Contains("microphone=\n"));
            File.Delete(mics);
            Check("a list the game lost is put back", Soon(() => Mics().Contains("microphone=\n")));
        }
    }
}
