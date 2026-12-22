using System;
using System.IO;

namespace Thornswood
{
    static class GalleryUpload
    {
        const long MiB = 1024L * 1024L;
        const long PictureLimit = 25 * MiB;
        const long VideoLimit = 100 * MiB;
        const string Unsupported = "Choose a PNG, JPG, JPEG, WebP, GIF, MP4 or WebM file.";

        static readonly string[] extensions = { ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".webm" };

        public static string[] PickerPatterns()
        {
            return Array.ConvertAll(extensions, extension => "*" + extension);
        }

        public static bool IsVideo(string path)
        {
            string extension = Path.GetExtension(path);
            return string.Equals(extension, ".mp4", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(extension, ".webm", StringComparison.OrdinalIgnoreCase);
        }

        public static string FileProblem(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return "Choose a file stored on this PC.";
            string extension = Path.GetExtension(path).ToLowerInvariant();
            if (Array.IndexOf(extensions, extension) < 0) return Unsupported;

            try
            {
                return SizeProblem(path, new FileInfo(path).Length);
            }
            catch (Exception ex)
            {
                Swallow.Note("GalleryUpload.FileProblem", ex);
                return "That file is missing or could not be read.";
            }
        }

        public static string SizeProblem(string path, long bytes)
        {
            if (bytes <= 0) return "That file is empty.";
            bool video = IsVideo(path);
            if (bytes <= (video ? VideoLimit : PictureLimit)) return "";
            return video ? "Videos must be 100 MB or smaller." : "Pictures must be 25 MB or smaller.";
        }
    }
}
