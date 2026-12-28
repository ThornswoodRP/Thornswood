using System.Collections.Generic;
using System.Linq;
using Avalonia.Automation;
using Avalonia;
using Avalonia.Controls;

namespace Thornswood
{
    // The Display card on Settings, and Play's half of it.
    //
    // Every control saves as it is changed, into config.json, and nothing is
    // written into the game's files until Play (Display.Write). There was an
    // Apply for some of the controls and not for others, a size that only
    // counted with Lock resolution ticked beside it, and a mode button that
    // drew the card again and dropped whatever else had been picked (#10481).
    static partial class Shell
    {
        /// <summary>What the frame limit list calls 0, which is no limit.</summary>
        const string NoFrameLimit = "None";

        static readonly string[] DisplayModes = { Display.Borderless, Display.Fullscreen, Display.Windowed };

        // The sizes the list is showing, one for each of its rows; the first
        // row follows the screen and is null.
        static List<Display.ScreenMode> displaySizes = new List<Display.ScreenMode>();
        // True while the card is being filled, so filling it is not a choice.
        static bool displayFilling;

        /// <summary>
        /// The choices as they stand: config.json's, or before anybody has
        /// chosen, what the game's own file says.
        /// </summary>
        static Display.Choice DisplayChoice()
        {
            if (cfg.DisplayMode.Length == 0)
            {
                Display.Choice there = Display.InFile();
                // The size in that file is the last screen's unless they had
                // the older launcher's Lock resolution ticked.
                if (!cfg.LockResolution) there.Size = null;
                return there;
            }
            return new Display.Choice {
                Mode = DisplayModes.Contains(cfg.DisplayMode) ? cfg.DisplayMode : Display.Borderless,
                Size = cfg.LockResolution ? Display.ScreenMode.Parse(cfg.Resolution) : null,
                FrameLimit = cfg.FrameLimit,
                VSync = cfg.VSync
            };
        }

        static void KeepDisplay(Display.Choice c)
        {
            cfg.DisplayMode = c.Mode;
            cfg.LockResolution = c.Size != null;
            cfg.Resolution = c.Size == null ? "" : c.Size.ToString();
            cfg.FrameLimit = c.FrameLimit;
            cfg.VSync = c.VSync;
            cfg.Save(Paths.CfgFile);
        }

        static void WireDisplay()
        {
            foreach (string mode in DisplayModes)
            {
                string captured = mode;
                var b = new Button { Content = mode, Theme = Look("Segment"), Height = 30 };
                b.Click += delegate
                {
                    Display.Choice c = DisplayChoice();
                    c.Mode = captured;
                    KeepDisplay(c);
                    // The sizes on offer are the mode's own.
                    BuildDisplay();
                    SayDisplay(c);
                };
                if (displayModeRow.Children.Count > 0)
                {
                    var between = new Border { Width = 1 };
                    between.Bind(Border.BackgroundProperty, between.GetResourceObservable("Hair"));
                    displayModeRow.Children.Add(between);
                }
                displayModeRow.Children.Add(b);
            }
            boxResolution.SelectionChanged += delegate { DisplayPicked(); };
            boxFrameLimit.SelectionChanged += delegate { DisplayPicked(); };
            chkVSync.Click += delegate { DisplayPicked(); };
        }

        /// <summary>One of the two lists or VSync was changed by the person.</summary>
        static void DisplayPicked()
        {
            if (displayFilling) return;
            Display.Choice c = DisplayChoice();
            int at = boxResolution.SelectedIndex, limit;
            // The mode it is in has no room for a size kept from another mode:
            // the list shows the first row then, and only a pick replaces it.
            if (at > 0) c.Size = displaySizes[at];
            else if (c.Size != null && displaySizes.Exists(s => s != null && s.ToString() == c.Size.ToString())) c.Size = null;
            string picked = boxFrameLimit.SelectedItem as string;
            c.FrameLimit = picked != NoFrameLimit && int.TryParse(picked, out limit) ? limit : 0;
            c.VSync = chkVSync.IsChecked == true;
            KeepDisplay(c);
            ShowDisplayNote(c, Display.Detect());
            SayDisplay(c);
        }

        static void SayDisplay(Display.Choice c)
        {
            Log("Display saved: " + DisplayWords(c, Display.Detect()) + ". It applies next time the game starts.");
        }

        /// <summary>The choices in one line, for the log.</summary>
        static string DisplayWords(Display.Choice c, Display.ScreenMode screen)
        {
            Display.ScreenMode size = Display.SizeOf(c, screen);
            return c.Mode.ToLowerInvariant() + (size == null ? "" : ", " + size) +
                ", " + (c.FrameLimit == 0 ? "no frame limit" : "at most " + c.FrameLimit + " frames a second") +
                ", VSync " + (c.VSync ? "on" : "off");
        }

        static void BuildDisplay()
        {
            // The field of view is not here: it is set in the game, on
            // Settings, where it can be seen while it changes (#3126).
            // Without Display Tweaks there is nothing to set, so the card
            // says so and shows none of the controls.
            win.DisplayControls.IsVisible = Display.Available;
            if (!Display.Available)
            {
                txtDisplayNote.Text = "SSE Display Tweaks is not in this build.";
                return;
            }
            FillDisplay(DisplayChoice(), Display.Detect(), Display.Modes());
        }

        static void FillDisplay(Display.Choice c, Display.ScreenMode screen, List<Display.ScreenMode> modes)
        {
            displayFilling = true;
            try
            {
                foreach (Button b in displayModeRow.Children.OfType<Button>())
                {
                    bool on = (string)b.Content == c.Mode;
                    b.Tag = on ? "on" : "off";
                    AutomationProperties.SetName(b, b.Content + " display mode" + (on ? ", in use" : ""));
                }

                // A window's sizes are the ones with room on the screen for it;
                // the screen's own size is the first row already.
                bool windowed = c.Mode == Display.Windowed;
                displaySizes = modes.Where(m => windowed ? Display.FitsWindow(m, screen) : screen == null || m.ToString() != screen.ToString()).ToList();
                if (c.Size != null && !displaySizes.Exists(m => m.ToString() == c.Size.ToString()) && (!windowed || Display.FitsWindow(c.Size, screen)))
                    displaySizes.Add(c.Size);
                displaySizes.Sort(Display.LargestFirst);
                displaySizes.Insert(0, null);
                Display.ScreenMode follows = windowed ? Display.WindowFor(screen) : screen;
                string first = (windowed ? "Fit the screen" : "Screen size") + (follows == null ? "" : " (" + follows + ")");
                boxResolution.ItemsSource = displaySizes.Select(m => m == null ? first : m.ToString()).ToList();
                boxResolution.SelectedIndex = c.Size == null ? 0 : System.Math.Max(0, displaySizes.FindIndex(m => m != null && m.ToString() == c.Size.ToString()));

                var limits = new List<string> { NoFrameLimit, "30", "60", "90", "120", "144", "165", "240" };
                string limit = c.FrameLimit <= 0 ? NoFrameLimit : c.FrameLimit.ToString();
                if (!limits.Contains(limit)) limits.Add(limit);
                boxFrameLimit.ItemsSource = limits;
                boxFrameLimit.SelectedItem = limit;
                chkVSync.IsChecked = c.VSync;
                ShowDisplayNote(c, screen);
            }
            finally { displayFilling = false; }
        }

        /// <summary>What the next start will be: at the screen's own size Borderless and Fullscreen look alike, so it says how they differ.</summary>
        static void ShowDisplayNote(Display.Choice c, Display.ScreenMode screen)
        {
            Display.ScreenMode size = Display.SizeOf(c, screen);
            string at = size == null ? "" : " at " + size;
            if (c.Mode == Display.Windowed)
                txtDisplayNote.Text = "The next start is a window" + at + ", in the middle of the screen.";
            else if (c.Mode == Display.Fullscreen)
                txtDisplayNote.Text = "The next start is fullscreen" + at + ". It looks like Borderless, but switching to another window can crash Skyrim.";
            else
                txtDisplayNote.Text = "The next start is borderless" + at +
                    (size != null && screen != null && size.ToString() != screen.ToString() ? ", stretched over the screen" : "") +
                    ". It fills the screen like Fullscreen, and you can switch to other windows.";
        }

        /// <summary>
        /// Play's half: the choices into the game's files, before every start,
        /// because people change monitors and a refresh of the game folder
        /// can put the collection's own settings back.
        /// </summary>
        static void WriteDisplay()
        {
            Display.Choice c = DisplayChoice();
            if (cfg.DisplayMode.Length == 0 && Display.Available) KeepDisplay(c);
            Display.ScreenMode screen = Display.Detect();
            bool changed;
            string why = Display.Write(c, screen, out changed);
            if (why != null) Log("Could not set the display to " + DisplayWords(c, screen) + ", so the game may start another way: " + why);
            else if (changed) Log("Set the display to " + DisplayWords(c, screen) + ".");
        }
    }
}
