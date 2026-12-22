using System;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;

namespace Thornswood
{
    static partial class Shell
    {
        /// <summary>
        /// Issue #4133, WCAG 2.2.2 (Pause, Stop, Hide). Two things on the Play
        /// page move by themselves for longer than five seconds: the "From the
        /// world" spotlight, which turns to the next picture every seven
        /// seconds (StartGallery, galleryTimer), and the moving strip in the
        /// title band, which loops for as long as the page is up
        /// (StartHeaderVideo). Each stopped only when nobody could see it, so
        /// a person who wanted it still had no way to stop it.
        ///
        /// Both use the same Pause button in the backdrop control strip, a
        /// plain button a keyboard reaches with Tab and presses with Enter
        /// or Space, which turns into
        /// Play while it is paused. A pause holds until it is pressed again;
        /// GalleryDecide and the strip's own decide read it with everything
        /// else that stops them. The spotlight also holds while the pointer is
        /// on it or keyboard focus is inside it, so a picture somebody is
        /// looking at, or the Pause button they are about to press, does not
        /// turn away under them.
        /// </summary>
        static bool galleryPaused;

        /// <summary>The spotlight is held while the pointer is on it or focus is inside it.</summary>
        static bool GalleryHeld()
        {
            return galleryCard != null && (galleryCard.IsPointerOver || galleryCard.IsKeyboardFocusWithin);
        }

        /// <summary>Wires the shared Pause and the spotlight's hold. Called once, after StartGallery.</summary>
        static void WirePlayPauses()
        {
            Button galleryPause = win.BtnGalleryPause;
            if (galleryPause != null)
            {
                SayPause(galleryPause, galleryPaused, "backdrop");
                galleryPause.Click += delegate
                {
                    galleryPaused = !galleryPaused;
                    SayPause(galleryPause, galleryPaused, "backdrop");
                    GalleryDecide();
                    headerVideoDecide();
                };
            }
            if (galleryCard != null)
            {
                galleryCard.PropertyChanged += delegate(object s, AvaloniaPropertyChangedEventArgs e)
                {
                    if (e.Property == InputElement.IsPointerOverProperty || e.Property == InputElement.IsKeyboardFocusWithinProperty)
                        GalleryDecide();
                };
            }

            Control layer = win.HeaderArtVideo;
            if (layer != null)
            {
                layer.PropertyChanged += delegate(object s, AvaloniaPropertyChangedEventArgs e)
                {
                    if (e.Property == Visual.IsVisibleProperty) BackdropDecide();
                };
            }
            BackdropDecide();
        }

        /// <summary>The button's sign, two bars or an arrow, and the name a screen reader reads, for paused or not.</summary>
        static void SayPause(Button b, bool paused, string what)
        {
            win.IconPause.IsVisible = !paused;
            win.IconPlay.IsVisible = paused;
            AutomationProperties.SetName(b, (paused ? "Play the " : "Pause the ") + what);
        }
    }
}
