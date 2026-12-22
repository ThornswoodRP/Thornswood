using System;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace Thornswood
{
    /// <summary>
    /// The launcher's message boxes.
    ///
    /// Drawn in the launcher's own look (round seven, R188, Patrick on 18 Dec
    /// 2026: "Redraw them"), as a box over the window that asked, by AskBox.
    /// Confirmation callers await the answer without pumping the dispatcher.
    /// A native box is used before the launcher window exists or when it is
    /// hidden or minimised.
    ///
    /// Each box's buttons say what they do (R188, s33): Yes and No only when
    /// the caller names nothing better. A long box keeps its first paragraph
    /// in sight and the rest behind More (R189).
    /// </summary>
    static partial class Ask
    {
        public enum Icon : uint { None = 0, Error = 0x10, Question = 0x20, Warning = 0x30, Info = 0x40 }

        const uint MB_OK = 0x0, MB_OKCANCEL = 0x1, MB_YESNOCANCEL = 0x3, MB_YESNO = 0x4;
        const uint MB_DEFBUTTON2 = 0x100, MB_SETFOREGROUND = 0x10000, MB_TASKMODAL = 0x2000;
        const int IDOK = 1, IDCANCEL = 2, IDYES = 6, IDNO = 7;

        [LibraryImport("user32.dll", EntryPoint = "MessageBoxW", StringMarshalling = StringMarshalling.Utf16)]
        private static partial int MessageBoxW(IntPtr owner, string text, string caption, uint type);

        /// <summary>
        /// The window boxes belong to, set by Shell once the main window is up,
        /// so a box sits over the launcher and blocks it rather than hiding
        /// behind it. Zero before then.
        /// </summary>
        public static IntPtr Owner;

        /// <summary>
        /// One box, for AskBox: what it says and its buttons, the first of
        /// them the one Enter presses unless Default says another, the last
        /// the one Esc and the window's close press.
        /// </summary>
        public sealed partial class Box
        {
            public string Title = "";
            public string Text = "";
            public Icon Kind;
            public string[] Buttons = new string[0];
            public int Default;
            public int Escape;
            public bool WaitForOverlay;
        }

        /// <summary>
        /// Shows a box in the launcher's own look asynchronously, or returns
        /// -1 when it cannot be shown here (AskBox.Show). Null until a window
        /// that can hold one is up.
        /// </summary>
        public static Func<Box, Task<int>> Painted;

        /// <summary>
        /// The box in the launcher's look when it can be shown, else Windows'
        /// own. Returns the index of the button pressed.
        /// </summary>
        static async Task<int> ShowAsync(Box box, uint winButtons, int[] winAnswers)
        {
            Func<Box, Task<int>> painted = Painted;
            if (painted != null)
            {
                // AskBox says in launcher.log why it could not show one.
                int got = await painted(box);
                if (got >= 0) return got;
            }
            return ShowNative(box, winButtons, winAnswers);
        }

        static int ShowNative(Box box, uint winButtons, int[] winAnswers)
        {
            uint type = winButtons | (uint)box.Kind | MB_SETFOREGROUND;
            if (box.Default == 1) type |= MB_DEFBUTTON2;
            if (Owner == IntPtr.Zero) type |= MB_TASKMODAL;
            string title = string.IsNullOrEmpty(box.Title) ? "Thornswood" : box.Title;
            string text = box.Text ?? "";
            // Windows' own box has only Yes, No, OK and Cancel, so one whose
            // buttons are named says which of those does which.
            if (winAnswers.Length > 1)
            {
                var keys = new System.Collections.Generic.List<string>();
                for (int i = 0; i < box.Buttons.Length && i < winAnswers.Length; i++)
                {
                    string own = winAnswers[i] == IDYES ? "Yes" : winAnswers[i] == IDNO ? "No" : winAnswers[i] == IDOK ? "OK" : "Cancel";
                    if (box.Buttons[i] != own) keys.Add(own + ": " + box.Buttons[i] + ".");
                }
                if (keys.Count > 0) text += "\n\n" + string.Join("  ", keys.ToArray());
            }
            int r = MessageBoxW(Owner, text, title, type);
            for (int i = 0; i < winAnswers.Length; i++) if (winAnswers[i] == r) return i;
            return box.Escape;
        }

        static Box Make(string text, string title, Icon icon, string[] buttons, int def, int esc)
        {
            return new Box { Text = text ?? "", Title = title ?? "", Kind = icon, Buttons = buttons, Default = def, Escape = esc };
        }

        /// <summary>A box with one button, OK unless <paramref name="ok"/> names what it does.</summary>
        public static void Tell(string text, string title = "Thornswood", Icon icon = Icon.Info, string ok = null)
        {
            _ = ShowAsync(Make(text, title, icon, new string[] { ok ?? "OK" }, 0, 0), MB_OK, new int[] { IDOK });
        }

        public static async Task TellAsync(string text, string title = "Thornswood", Icon icon = Icon.Info, string ok = null)
        {
            await ShowAsync(Make(text, title, icon, new string[] { ok ?? "OK" }, 0, 0), MB_OK, new int[] { IDOK });
        }

        /// <summary>
        /// Yes or No; true for Yes. <paramref name="yes"/> and
        /// <paramref name="no"/> are what the two buttons say, such as
        /// "Downgrade" and "Not now".
        /// </summary>
        public static async Task<bool> YesNoAsync(string text, string title = "Thornswood", Icon icon = Icon.Question, bool noIsDefault = false, string yes = null, string no = null, bool waitForOverlay = false)
        {
            var box = Make(text, title, icon, new string[] { yes ?? "Yes", no ?? "No" }, noIsDefault ? 1 : 0, 1);
            box.WaitForOverlay = waitForOverlay;
            return await ShowAsync(box,
                        MB_YESNO, new int[] { IDYES, IDNO }) == 0;
        }

        /// <summary>OK or Cancel; true for OK.</summary>
        public static async Task<bool> OkCancelAsync(string text, string title = "Thornswood", Icon icon = Icon.Question, string ok = null, string cancel = null)
        {
            return await ShowAsync(Make(text, title, icon, new string[] { ok ?? "OK", cancel ?? "Cancel" }, 0, 1),
                        MB_OKCANCEL, new int[] { IDOK, IDCANCEL }) == 0;
        }

        /// <summary>Yes, No or Cancel: true, false, or null for Cancel.</summary>
        public static async Task<bool?> YesNoCancelAsync(string text, string title = "Thornswood", Icon icon = Icon.Question, string yes = null, string no = null, string cancel = null)
        {
            int r = await ShowAsync(Make(text, title, icon, new string[] { yes ?? "Yes", no ?? "No", cancel ?? "Cancel" }, 0, 2),
                         MB_YESNOCANCEL, new int[] { IDYES, IDNO, IDCANCEL });
            if (r == 0) return true;
            if (r == 1) return false;
            return null;
        }
    }
}
