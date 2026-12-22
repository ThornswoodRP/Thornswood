using System;
using System.Linq;
using System.Reflection;
using Avalonia.Automation;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.LogicalTree;

namespace Thornswood.Tests
{
    static class GalleryPictureChecks
    {
        sealed class Picture : IImage
        {
            public Size Size { get; }
            public Rect Read, Drawn;
            public Picture(Size size) { Size = size; }
            public void Draw(DrawingContext context, Rect source, Rect dest)
            {
                Read = source;
                Drawn = dest;
            }
        }

        public static void Run(Action<string, Action> check)
        {
            foreach (var dimensions in new[] { new Size(300, 600), new Size(800, 400), new Size(800, 800) })
            {
                check("Gallery shows all of a " + dimensions + " image over the blurred fill", () =>
                {
                    var control = new GalleryPicture();
                    var original = new Picture(dimensions);
                    control.Source = original;
                    var frame = new Size(600, 300);
                    control.Measure(frame);
                    control.Arrange(new Rect(frame));
                    var back = (Image)control.Children[0];
                    var main = (Image)control.Children[1];
                    if (back.Source != original || main.Source != original || back.Stretch != Stretch.UniformToFill ||
                        !(back.Effect is BlurEffect blur) || blur.Radius <= 0 || main.Stretch != Stretch.Uniform || !control.ClipToBounds)
                        throw new Exception("missing aspect-preserving image or blurred fill");
                    // Exercise the real Image.Render's calculated source rectangle,
                    // using an IImage that records the source it was asked to draw.
                    using (var canvas = new RenderTargetBitmap(new PixelSize(600, 300)))
                    using (var context = canvas.CreateDrawingContext())
                        main.Render(context);
                    double scale = Math.Min(frame.Width / dimensions.Width, frame.Height / dimensions.Height);
                    var fitted = new Size(dimensions.Width * scale, dimensions.Height * scale);
                    if (original.Read != new Rect(dimensions) || original.Drawn.Size != fitted)
                        throw new Exception("the source image was cropped or distorted: " + original.Read + " -> " + original.Drawn);
                    var next = new Picture(new Size(150, 300));
                    control.Source = next;
                    if (back.Source != next || main.Source != next) throw new Exception("blur stayed with the previous image");
                });
            }
            check("both compiled Play rotation layers use full-picture framing", () =>
            {
                var win = new MainWindow();
                if (win.FindControl<GalleryPicture>("GalleryImage") == null || win.FindControl<GalleryPicture>("GalleryImageNext") == null)
                    throw new Exception("one rotating Play layer does not use the full-picture control");
            });
            check("approved and moderation Gallery cards use the same complete picture", () =>
            {
                var win = new MainWindow();
                const BindingFlags flags = BindingFlags.Static | BindingFlags.NonPublic;
                var shell = typeof(MainWindow).Assembly.GetType("Thornswood.Shell");
                var gallery = typeof(MainWindow).Assembly.GetType("Thornswood.Gallery");
                shell.GetField("win", flags).SetValue(null, win);
                using var bitmap = new WriteableBitmap(new PixelSize(200, 400), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul);
                foreach (string name in new[] { "Shot", "Pending" })
                {
                    var type = gallery.GetNestedType(name);
                    object item = Activator.CreateInstance(type);
                    type.GetField("Name").SetValue(item, "fixture.png");
                    type.GetField("Alt").SetValue(item, "Portrait");
                    type.GetField("Image").SetValue(item, bitmap);
                    var card = (Border)(name == "Shot" ? shell.GetMethod("BuildApprovedCard", flags).Invoke(null, new[] { item, false, false }) :
                        shell.GetMethod("BuildPendingCard", flags).Invoke(null, new[] { item }));
                    var images = card.GetLogicalDescendants().OfType<GalleryPicture>().ToList();
                    if (images.Count != 1 || images[0].Source != bitmap) throw new Exception(name + " did not display the complete source image");
                }
            });
            check("one Pause in the compiled controls holds the banner, then resumes with the same button", () =>
            {
                var win = new MainWindow();
                const BindingFlags flags = BindingFlags.Static | BindingFlags.NonPublic;
                var shell = typeof(MainWindow).Assembly.GetType("Thornswood.Shell");
                void Set(string name, object value) => shell.GetField(name, flags).SetValue(null, value);
                var card = win.FindControl<Border>("GalleryCard");
                var pause = win.FindControl<Button>("BtnGalleryPause");
                var playPage = win.FindControl<Grid>("PagePlay");
                var video = win.FindControl<Border>("HeaderArtVideo");
                var bars = win.FindControl<Control>("IconPause");
                var arrow = win.FindControl<Control>("IconPlay");
                int decisions = 0;
                Set("win", win);
                Set("galleryCard", card);
                Set("pages", new Control[] { playPage });
                Set("galleryShots", null);
                Set("galleryPaused", false);
                Set("headerVideoDecide", (Action)(() => decisions++));
                shell.GetMethod("WirePlayPauses", flags).Invoke(null, null);
                video.IsVisible = true;
                if (!card.IsVisible || win.FindControl<Button>("BtnGalleryPrev").IsVisible || win.FindControl<Button>("BtnHeaderVideoPause") != null)
                    throw new Exception("the moving banner has missing or duplicate controls");
                pause.RaiseEvent(new Avalonia.Interactivity.RoutedEventArgs(Button.ClickEvent));
                if (!(bool)shell.GetField("galleryPaused", flags).GetValue(null) || bars.IsVisible || !arrow.IsVisible || decisions != 1 || AutomationProperties.GetName(pause) != "Play the backdrop")
                    throw new Exception("the shared Pause did not stop the backdrop");
                pause.RaiseEvent(new Avalonia.Interactivity.RoutedEventArgs(Button.ClickEvent));
                if ((bool)shell.GetField("galleryPaused", flags).GetValue(null) || !bars.IsVisible || arrow.IsVisible || decisions != 2)
                    throw new Exception("the shared Play did not resume the backdrop");
                video.IsVisible = false;
                if (card.IsVisible) throw new Exception("a still banner with no pictures offers a meaningless Pause");
            });
        }
    }
}
