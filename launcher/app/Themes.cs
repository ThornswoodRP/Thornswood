using System;
using System.Collections.Generic;
using Avalonia.Controls;
using Avalonia.Media;

namespace Thornswood
{
    class Theme
    {
        public string Name;
        public string Note;            // one line, shown under the swatch row
        public string Swatch;          // the colour on its button
        public bool Light;             // lets anything that draws its own graphics pick a side
        public Dictionary<string, string> Colors = new Dictionary<string, string>();
    }

    // Every colour in the window comes from here, by name, through DynamicResource.
    // Nothing in the XAML holds a literal, which is the whole reason a theme can be
    // swapped while the launcher is open.
    //
    // The sixteen names below are the complete set. A theme that leaves one out
    // would leave the old theme's colour on screen next to the new one, so each
    // is written out in full rather than inherited from a base.
    //
    //   Bg          the ground the window sits on
    //   Panel       header, nav rail and status bar
    //   Card        a raised surface on the ground
    //   CardHover   the same surface under the pointer
    //   Deep        recessed: text fields, code, wells
    //   Line        hairline borders
    //   Edge        a lighter hairline, for a lit top edge
    //   Ink         body text
    //   Muted       secondary text
    //   Faint       labels, counts, anything incidental
    //   Accent      one colour, used sparingly
    //   AccentSoft  the accent at low alpha, for a selected row
    //   AccentInk   text that sits on the accent
    //   Ok/Warn/Bad state, and never the accent
    //
    // Every colour that text is drawn in reaches 4.5 to 1 against every
    // surface it can sit on (WCAG 2.2, 1.4.3), in every theme here, and
    // AccentInk does on the accent. Faint is the one that was furthest under
    // (#2771); Muted stays a step above it so the two still read as two.
    // LowContrast below is the measure, and the DIY editor shows what it
    // finds.
    //
    // The install window (InstallWindow.cs, #4824) draws in Forge from here,
    // as the setup program it replaced did (#2851), so the first window a new
    // tester sees has the same colours as the launcher and cannot fall behind
    // them, unless Windows has a contrast theme on: then it draws in
    // Contrast below, the person's own colours (#4409). It uses nothing else
    // from launcher\app.
    static class Themes
    {
        // The sixteen colour names, in the order the editor lays them out.
        // The same set the comment above lists and every theme fills in full.
        public static readonly string[] Names = new string[] {
            "Bg", "Panel", "Card", "CardHover", "Deep", "Line", "Edge", "Ink",
            "Muted", "Faint", "Accent", "AccentSoft", "AccentInk", "Ok", "Warn", "Bad"
        };

        // The name a theme the person built themselves goes by. It is not in
        // All, because it lives in config.json rather than in the code.
        public const string CustomName = "Custom";

        static Theme Make(string name, string note, bool light, string[] pairs, string swatch = null)
        {
            var t = new Theme();
            t.Name = name;
            t.Note = note;
            t.Light = light;
            for (int i = 0; i < pairs.Length; i += 2) t.Colors[pairs[i]] = pairs[i + 1];
            // The square on a theme's button is its accent, the one colour that
            // tells the themes apart at a glance. A theme may hand its own in
            // instead: Snow's accent is a blue that runs through its whole UI,
            // but its button shows a white square, for the cold-daylight look.
            t.Swatch = swatch ?? t.Colors["Accent"];
            return t;
        }

        public static readonly Theme[] All = new Theme[]
        {
            // Forge is Thornswood's own colours since the Server Mechanics
            // package's look (preview, 16 Dec 2026): the --tw-* values of
            // game/ui/thornswood-package-theme.js, the K panel's and the Esc
            // menu's gold on near black, each made opaque on the ground.
            // Line is --tw-line, Edge --tw-accent-line (the package's button
            // and field edge), Muted --tw-text-muted, and AccentSoft
            // --tw-accent-soft. Faint is a step above --tw-text-dim so it
            // still reads at 4.5 to 1 on CardHover (#2771).
            Make("Forge", "Warm iron and ember. The default.", false, new string[] {
                "Bg","#0B0A08", "Panel","#0E0D0A", "Card","#110F0C",
                "CardHover","#1A1710", "Deep","#080806", "Line","#342D1E",
                "Edge","#726240", "Ink","#D9CFB4", "Muted","#A69E89",
                "Faint","#938C7A", "Accent","#E9D19B", "AccentSoft","#24C9A24B",
                "AccentInk","#1B1205", "Ok","#9FCF92", "Warn","#D9A84E",
                "Bad","#E9A27A" }),

            Make("Nightfall", "Blue grey, the launcher's first look.", false, new string[] {
                "Bg","#0E1216", "Panel","#141A20", "Card","#182028",
                "CardHover","#1E2830", "Deep","#090C0F", "Line","#232E36",
                "Edge","#2F3D47", "Ink","#E4EAEE", "Muted","#97A3AB",
                "Faint","#82919C", "Accent","#7093AB", "AccentSoft","#3C7093AB",
                "AccentInk","#061018", "Ok","#5C9C66", "Warn","#B9903F",
                "Bad","#CF766C" }),

            Make("Slate", "Neutral graphite with a cold accent.", false, new string[] {
                "Bg","#0F1113", "Panel","#16191C", "Card","#1B1F23",
                "CardHover","#22272C", "Deep","#0A0B0D", "Line","#262C31",
                "Edge","#333A41", "Ink","#E6E9EC", "Muted","#9AA2A8",
                "Faint","#869098", "Accent","#8A93A0", "AccentSoft","#3C8A93A0",
                "AccentInk","#0C1016", "Ok","#5C9C66", "Warn","#B9903F",
                "Bad","#CF766C" }),

            Make("Ember", "Banked coals.", false, new string[] {
                "Bg","#12100F", "Panel","#1A1614", "Card","#201B18",
                "CardHover","#29221E", "Deep","#0C0A09", "Line","#2E2724",
                "Edge","#3D342F", "Ink","#EDE7E3", "Muted","#A89B95",
                "Faint","#998980", "Accent","#E56249", "AccentSoft","#3CE56249",
                "AccentInk","#1A0702", "Ok","#6F9658", "Warn","#C99A46",
                "Bad","#E0765E" }),

            Make("Moss", "Damp stone and pine.", false, new string[] {
                "Bg","#0D1210", "Panel","#131A16", "Card","#18211C",
                "CardHover","#1E2922", "Deep","#080C0A", "Line","#232F28",
                "Edge","#2F3E35", "Ink","#E2EAE4", "Muted","#96A49E",
                "Faint","#7F9488", "Accent","#94B86B", "AccentSoft","#3C94B86B",
                "AccentInk","#0B1406", "Ok","#5C9C7A", "Warn","#B9903F",
                "Bad","#CF766C" }),

            Make("Frostfall", "The Pale, after dark.", false, new string[] {
                "Bg","#0B0F14", "Panel","#111721", "Card","#161E2A",
                "CardHover","#1C2634", "Deep","#070A0E", "Line","#223047",
                "Edge","#2E4056", "Ink","#E2EBF5", "Muted","#94A1B3",
                "Faint","#7E8FA4", "Accent","#3EC6E0", "AccentSoft","#3C3EC6E0",
                "AccentInk","#04161E", "Ok","#5C9C8A", "Warn","#B9903F",
                "Bad","#CA776D" }),

            Make("Nightingale", "Violet and shadow.", false, new string[] {
                "Bg","#100D15", "Panel","#16121E", "Card","#1C1726",
                "CardHover","#241D30", "Deep","#0A0810", "Line","#2A2237",
                "Edge","#372D48", "Ink","#E8E2F0", "Muted","#A096B3",
                "Faint","#8F83A7", "Accent","#9F76D2", "AccentSoft","#3C9F76D2",
                "AccentInk","#100522", "Ok","#5C9C66", "Warn","#B9903F",
                "Bad","#CB6C7E" }),

            Make("Dwemer", "Brass on old bronze.", false, new string[] {
                "Bg","#0F0D0A", "Panel","#15120D", "Card","#1B1710",
                "CardHover","#241E15", "Deep","#090705", "Line","#2B2418",
                "Edge","#3B3320", "Ink","#EFE6CE", "Muted","#A5997A",
                "Faint","#958662", "Accent","#B8922E", "AccentSoft","#3CB8922E",
                "AccentInk","#171200", "Ok","#7D9A4A", "Warn","#D2762A",
                "Bad","#D1695D" }),

            Make("Snow", "Cold daylight. Light.", true, new string[] {
                "Bg","#EEF1F4", "Panel","#F8FAFC", "Card","#FFFFFF",
                "CardHover","#EFF3F7", "Deep","#E2E7EC", "Line","#D3DAE1",
                "Edge","#FFFFFF", "Ink","#1A1F24", "Muted","#4E5862",
                "Faint","#5B6773", "Accent","#2D699F", "AccentSoft","#282D699F",
                "AccentInk","#F2F8FC", "Ok","#377247", "Warn","#7F621E",
                "Bad","#A33A2E" }, "#FFFFFF"),

        };

        public static Theme Find(string name)
        {
            foreach (Theme t in All)
                if (string.Equals(t.Name, name, StringComparison.OrdinalIgnoreCase)) return t;
            return All[0];
        }

        // Whether config.json holds enough of a custom theme to offer it: at
        // least one name/hex pair. A shorter array is a half-written one, and
        // is treated as none rather than shown next to the built-ins.
        public static bool HasCustom(string[] pairs)
        {
            return pairs != null && pairs.Length >= 2;
        }

        // A theme built from the flat name/hex pairs the Settings editor
        // saves. It starts as a full copy of the default so any name the
        // pairs leave out still has a colour behind it, which is the same
        // reason every built-in is written out in full: a missing slot would
        // leave the old theme's colour on screen next to the new one.
        public static Theme Custom(string[] pairs, bool light)
        {
            var t = new Theme();
            t.Name = CustomName;
            t.Note = "Your own colours. Change them below.";
            t.Light = light;
            // Starter palette is its own look (orchid copper), not a copy of
            // Forge or Dwemer, so the DIY card does not twin a preset swatch
            // the first time somebody opens it.
            string[] diy = new string[] {
                "Bg","#120E14", "Panel","#1A141E", "Card","#211925",
                "CardHover","#2A2030", "Deep","#0B080E", "Line","#32283A",
                "Edge","#413348", "Ink","#F0E6F4", "Muted","#A999AD",
                "Faint","#9C849E", "Accent","#C7709E", "AccentSoft","#3CC7709E",
                "AccentInk","#1A0612", "Ok","#6E9A66", "Warn","#C79A3E",
                "Bad","#CF735F"
            };
            for (int i = 0; i < diy.Length; i += 2) t.Colors[diy[i]] = diy[i + 1];
            if (pairs != null)
                for (int i = 0; i + 1 < pairs.Length; i += 2)
                    if (!string.IsNullOrEmpty(pairs[i]) && !string.IsNullOrEmpty(pairs[i + 1]))
                        t.Colors[pairs[i]] = pairs[i + 1];
            t.Swatch = t.Colors["Accent"];
            return t;
        }

        // The theme config.json actually wants, from its Theme, CustomColors
        // and CustomLight: the custom one when it is chosen and there is a
        // custom one to show, and otherwise the built-in it names. Everything
        // that applies a theme goes through here so the custom one is never a
        // special case at the call sites. It takes the three fields rather
        // than the Config, so this file needs nothing else from launcher\app.
        public static Theme Resolve(string name, string[] customColors, bool customLight)
        {
            if (string.Equals(name, CustomName, StringComparison.OrdinalIgnoreCase)
                && HasCustom(customColors))
                return Custom(customColors, customLight);
            return Find(name);
        }

        // ---------------------------------------------- a Windows contrast theme
        //
        // Issue #4409. With a contrast theme on, Windows asks every window to
        // draw in that theme's few colours and nothing else, and people who
        // turn one on often cannot read anything that ignores it. The install
        // window takes this theme in place of Forge then (InstallWindow.cs).
        // Its colours are the person's own, read off Windows by SystemLook.cs
        // and handed in as plain #RRGGBB, so there is no colour of the
        // launcher's in it and this file still names nothing else from
        // launcher\app.
        //
        // The sixteen names map the way Windows' own controls draw: text in
        // WindowText on Window, borders in WindowText, the one strong thing
        // in Highlight with HighlightText on it, and Ok, Warn and Bad in plain
        // text, since a contrast theme has no state colours and the words
        // already say which.
        //
        // The rest are the keys Avalonia's Fluent theme draws a control's
        // other states in: a button under the pointer, pressed or off, a tick
        // box ticked, the log's text box and the scroll bars. Left alone they
        // would come out of Fluent's own dark palette in the middle of the
        // person's theme. launcher\tests\test-4409-setup-look.ps1 draws the
        // window in a planted contrast theme and names any brush on screen
        // that is not one of its colours.

        /// <summary>The colours SystemLook reads off Windows, by these names.</summary>
        public static readonly string[] SystemNames = new string[] {
            "Window", "WindowText", "Highlight", "HighlightText", "ButtonFace", "ButtonText", "GrayText", "HotLight"
        };

        public const string ContrastName = "Contrast";

        /// <summary>The theme a Windows contrast theme asks for, out of its colours by SystemNames.</summary>
        public static Theme Contrast(IReadOnlyDictionary<string, string> sys)
        {
            foreach (string n in SystemNames)
                if (sys == null || !sys.ContainsKey(n) || string.IsNullOrEmpty(sys[n]))
                    throw new ArgumentException("The contrast theme was handed no " + n + " colour.");

            string win = sys["Window"], text = sys["WindowText"], hi = sys["Highlight"], hiText = sys["HighlightText"];
            string face = sys["ButtonFace"], faceText = sys["ButtonText"], gray = sys["GrayText"];

            var t = new Theme();
            t.Name = ContrastName;
            t.Note = "Windows' contrast theme.";
            t.Light = Luminance(Color.Parse(win)) > 0.5;
            string[] sixteen = new string[] {
                "Bg", win, "Panel", win, "Card", win, "CardHover", win, "Deep", win,
                "Line", text, "Edge", text, "Ink", text, "Muted", text, "Faint", text,
                "Accent", hi, "AccentSoft", hi, "AccentInk", hiText,
                "Ok", text, "Warn", text, "Bad", text
            };
            for (int i = 0; i < sixteen.Length; i += 2) t.Colors[sixteen[i]] = sixteen[i + 1];
            t.Swatch = hi;

            // Buttons: the person's button colours at rest, Highlight under
            // the pointer and pressed, GrayText when off.
            foreach (string s in new string[] { "", "PointerOver", "Pressed", "Disabled" })
            {
                bool lit = s == "PointerOver" || s == "Pressed";
                bool off = s == "Disabled";
                t.Colors["ButtonBackground" + s] = lit ? hi : face;
                t.Colors["ButtonForeground" + s] = lit ? hiText : off ? gray : faceText;
                t.Colors["ButtonBorderBrush" + s] = lit ? hi : off ? gray : faceText;
                t.Colors["HyperlinkButtonBackground" + s] = win;
                t.Colors["HyperlinkButtonForeground" + s] = off ? gray : hi;
                t.Colors["HyperlinkButtonBorderBrush" + s] = win;

                // Tick boxes, each of their three states in each of these.
                foreach (string tick in new string[] { "Unchecked", "Checked", "Indeterminate" })
                {
                    bool on = tick != "Unchecked";
                    string k = tick + s;
                    t.Colors["CheckBoxForeground" + k] = off ? gray : text;
                    t.Colors["CheckBoxBackground" + k] = win;
                    t.Colors["CheckBoxBorderBrush" + k] = win;
                    t.Colors["CheckBoxCheckBackgroundStroke" + k] = off ? gray : on ? hi : text;
                    t.Colors["CheckBoxCheckBackgroundFill" + k] = off ? (on ? gray : win) : on ? hi : win;
                    t.Colors["CheckBoxCheckGlyphForeground" + k] = off ? win : on ? hiText : win;
                }

                // The scroll bars.
                t.Colors["ScrollBarBackground" + s] = win;
                t.Colors["ScrollBarForeground" + s] = text;
                t.Colors["ScrollBarBorderBrush" + s] = text;
                t.Colors["ScrollBarTrackFill" + s] = win;
                t.Colors["ScrollBarTrackStroke" + s] = text;
                t.Colors["ScrollBarThumbFill" + s] = off ? gray : lit ? hi : text;
                t.Colors["ScrollBarThumbBackground" + s] = off ? gray : lit ? hi : text;
                t.Colors["ScrollBarPanningThumbBackground" + s] = off ? gray : text;
                t.Colors["ScrollBarButtonBackground" + s] = lit ? hi : win;
                t.Colors["ScrollBarButtonBorderBrush" + s] = text;
                t.Colors["ScrollBarButtonArrowForeground" + s] = off ? gray : lit ? hiText : text;
            }
            // The corner between the two scroll bars, which Fluent draws in its
            // own grey at 0.9.
            t.Colors["ScrollViewerScrollBarsSeparatorBackground"] = win;

            // The log: a read only text box, so only rest, the pointer and focus.
            foreach (string s in new string[] { "", "PointerOver", "Focused", "Disabled" })
            {
                bool off = s == "Disabled";
                t.Colors["TextControlBackground" + s] = win;
                t.Colors["TextControlForeground" + s] = off ? gray : text;
                t.Colors["TextControlBorderBrush" + s] = off ? gray : s == "Focused" ? hi : text;
                t.Colors["TextControlPlaceholderForeground" + s] = gray;
            }
            t.Colors["TextControlSelectionHighlightColor"] = hi;

            // The keyboard's focus ring, in the two colours Windows draws its own in.
            t.Colors["SystemControlFocusVisualPrimaryBrush"] = text;
            t.Colors["SystemControlFocusVisualSecondaryBrush"] = win;
            return t;
        }

        // The contrast every text colour has to reach (#2771).
        public const double MinContrast = 4.5;

        // The colours text is drawn in, and the surfaces it is drawn on.
        // Accent is text too: link rows on hover and focus, the keys, the
        // news dates and the install window's links are drawn in it (#4709).
        // AccentInk is measured on its own, against the accent it sits on.
        static readonly string[] TextNames = new string[] { "Ink", "Muted", "Faint", "Accent", "Ok", "Warn", "Bad" };
        static readonly string[] SurfaceNames = new string[] { "Bg", "Panel", "Card", "CardHover", "Deep" };

        // One line for each text colour under MinContrast in this theme,
        // naming the surface it does worst on, such as "Faint on CardHover is
        // 2.1 to 1". Empty when every pair reaches it.
        public static List<string> LowContrast(Theme t)
        {
            var low = new List<string>();
            Color bg = Over(ColorOf(t, "Bg"), Colors.Black);
            foreach (string text in TextNames)
            {
                double worst = double.MaxValue;
                string where = null;
                foreach (string surface in SurfaceNames)
                {
                    Color under = surface == "Bg" ? bg : Over(ColorOf(t, surface), bg);
                    double r = Contrast(Over(ColorOf(t, text), under), under);
                    if (r < worst) { worst = r; where = surface; }
                }
                if (worst < MinContrast) low.Add(text + " on " + where + " is " + Ratio(worst));
            }
            Color accent = Over(ColorOf(t, "Accent"), bg);
            double onAccent = Contrast(Over(ColorOf(t, "AccentInk"), accent), accent);
            if (onAccent < MinContrast) low.Add("AccentInk on Accent is " + Ratio(onAccent));
            return low;
        }

        // Rounded down, so a pair just under the line never reads as 4.5 to 1.
        static string Ratio(double r)
        {
            return (Math.Floor(r * 10) / 10).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + " to 1";
        }

        static Color ColorOf(Theme t, string name)
        {
            return Color.Parse(t.Colors[name]);
        }

        // A colour with some opacity, as it shows over what is under it. The
        // window's own ground has nothing under it but black.
        static Color Over(Color top, Color under)
        {
            double a = top.A / 255.0;
            return Color.FromRgb(
                (byte)Math.Round(top.R * a + under.R * (1 - a)),
                (byte)Math.Round(top.G * a + under.G * (1 - a)),
                (byte)Math.Round(top.B * a + under.B * (1 - a)));
        }

        // WCAG 2.2's contrast ratio between two opaque colours, 1 to 21.
        static double Contrast(Color a, Color b)
        {
            double la = Luminance(a), lb = Luminance(b);
            return (Math.Max(la, lb) + 0.05) / (Math.Min(la, lb) + 0.05);
        }

        static double Luminance(Color c)
        {
            return 0.2126 * Linear(c.R) + 0.7152 * Linear(c.G) + 0.0722 * Linear(c.B);
        }

        static double Linear(byte v)
        {
            double s = v / 255.0;
            return s <= 0.04045 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4);
        }

        public static void Apply(Window w, Theme t)
        {
            foreach (KeyValuePair<string, string> kv in t.Colors)
                w.Resources[kv.Key] = new SolidColorBrush(Color.Parse(kv.Value));
        }

        public static void Apply(Window w, string name)
        {
            Apply(w, Find(name));
        }
    }
}
