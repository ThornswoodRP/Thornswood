using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Media;
using Avalonia.Media.Imaging;

namespace Thornswood
{
    /// <summary>
    /// Shows the submitted picture at its original aspect ratio. A blurred
    /// copy fills the space around it on differently shaped windows and cards.
    /// Both layers use the same loaded bitmap, and fade together on Play.
    /// </summary>
    public sealed class GalleryPicture : Grid
    {
        readonly Image backdrop;
        readonly Image picture;

        public GalleryPicture()
        {
            ClipToBounds = true;
            backdrop = new Image
            {
                Stretch = Stretch.UniformToFill,
                Effect = new BlurEffect { Radius = 26 },
                IsHitTestVisible = false
            };
            picture = new Image { Stretch = Stretch.Uniform };
            AutomationProperties.SetAccessibilityView(backdrop, AccessibilityView.Raw);
            AutomationProperties.SetAccessibilityView(picture, AccessibilityView.Raw);
            RenderOptions.SetBitmapInterpolationMode(backdrop, BitmapInterpolationMode.HighQuality);
            RenderOptions.SetBitmapInterpolationMode(picture, BitmapInterpolationMode.HighQuality);
            Children.Add(backdrop);
            Children.Add(picture);
        }

        public IImage Source
        {
            get { return picture.Source; }
            set { backdrop.Source = picture.Source = value; }
        }
    }
}
