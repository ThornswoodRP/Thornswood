using System;
using System.IO;
using System.Reflection;
using Avalonia.Controls;
using Avalonia.Media.Imaging;

namespace Thornswood.Tests
{
    // Review fixture only. The compiled Gallery can be seen with local
    // pictures and the actual card builders without an account or a request.
    static class GalleryScreens
    {
        const BindingFlags Static = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;

        public static void Populate(MainWindow w, bool staff = false, params string[] picturePaths)
        {
            if (picturePaths == null || picturePaths.Length == 0)
                picturePaths = new[] { FindLocalPicture() };
            var pictures = new Bitmap[picturePaths.Length];
            try
            {
                for (int i = 0; i < pictures.Length; i++)
                    pictures[i] = new Bitmap(picturePaths[i]);
            }
            catch
            {
                foreach (var picture in pictures) picture?.Dispose();
                throw;
            }
            w.Closed += delegate { foreach (var picture in pictures) picture.Dispose(); };

            Type shell = typeof(App).Assembly.GetType("Thornswood.Shell", true);
            Type gallery = typeof(App).Assembly.GetType("Thornswood.Gallery", true);
            Type shot = gallery.GetNestedType("Shot", BindingFlags.Public);
            Type pending = gallery.GetNestedType("Pending", BindingFlags.Public);
            shell.GetField("win", Static).SetValue(null, w);
            object Media(Type type, string name, string caption, string by, Bitmap image)
            {
                object item = Activator.CreateInstance(type, true);
                type.GetField("Name").SetValue(item, name);
                type.GetField("Alt").SetValue(item, caption);
                type.GetField("By").SetValue(item, by);
                type.GetField("Image").SetValue(item, image);
                return item;
            }
            Border Card(string method, params object[] args)
            {
                return (Border)shell.GetMethod(method, Static).Invoke(null, args);
            }

            w.FindControl<Border>("GallerySignIn").IsVisible = false;
            w.FindControl<Border>("GalleryUploadPanel").IsVisible = true;
            w.FindControl<ComboBox>("BoxGalleryBy").ItemsSource = new[] { "Preview account", "Preview character" };
            w.FindControl<ComboBox>("BoxGalleryBy").SelectedIndex = 0;
            w.FindControl<Button>("BtnGalleryChoose").IsEnabled = true;
            w.FindControl<ComboBox>("BoxGalleryBy").IsEnabled = true;
            w.FindControl<TextBox>("BoxGalleryNote").IsEnabled = true;
            w.FindControl<Button>("BtnGallerySend").IsEnabled = false;
            w.FindControl<Border>("GallerySaidLine").IsVisible = false;
            w.FindControl<TextBlock>("TxtGalleryApprovedEmpty").IsVisible = false;
            w.FindControl<TextBlock>("TxtGalleryWaiting").Text = staff ? "1" : "";
            w.FindControl<TextBlock>("TxtGalleryCount").Text = (pictures.Length + 1) + " on the gallery" + (staff ? " · 1 waiting" : "");

            w.FindControl<CardGrid>("GalleryApprovedList").Children.Clear();
            for (int i = 0; i < pictures.Length; i++)
            {
                string caption = i == 0 ? "Character creation" : "A view from the playtest";
                object item = Media(shot, "preview-" + i + ".png", caption, "Preview account", pictures[i]);
                w.FindControl<CardGrid>("GalleryApprovedList").Children.Add(Card("BuildApprovedCard", item, true, staff));
            }
            object video = Media(shot, "preview-video.mp4", "Gameplay recording", "Preview account", null);
            w.FindControl<CardGrid>("GalleryApprovedList").Children.Add(Card("BuildApprovedCard", video, true, staff));

            w.FindControl<CardGrid>("GalleryMineList").Children.Clear();
            w.FindControl<CardGrid>("GalleryWaitingList").Children.Clear();
            w.FindControl<StackPanel>("GalleryMineSection").IsVisible = !staff;
            w.FindControl<StackPanel>("GalleryWaitingSection").IsVisible = staff;
            object waiting = Media(pending, "preview-waiting.png", "A playtest screenshot", "Preview character", pictures[0]);
            pending.GetField("When").SetValue(waiting, new DateTime(2026, 12, 18, 16, 30, 0));
            if (staff)
                w.FindControl<CardGrid>("GalleryWaitingList").Children.Add(Card("BuildPendingCard", waiting));
            else
                w.FindControl<CardGrid>("GalleryMineList").Children.Add(Card("BuildMineCard", waiting));
        }

        static string FindLocalPicture()
        {
            const string realPicture = "site/public/news-creation-panel-20261117-6ee8d406.png";
            foreach (string root in new[] { Environment.CurrentDirectory, AppContext.BaseDirectory })
                for (var dir = new DirectoryInfo(root); dir != null; dir = dir.Parent)
                {
                    string path = Path.Combine(dir.FullName, realPicture);
                    if (File.Exists(path)) return path;
                }
            throw new FileNotFoundException("Pass a local screenshot to the Gallery review fixture.", realPicture);
        }
    }
}
