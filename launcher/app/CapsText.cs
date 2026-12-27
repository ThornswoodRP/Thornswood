using System;
using Avalonia.Controls;
using Avalonia.Media.TextFormatting;

namespace Thornswood
{
    /// <summary>
    /// A heading drawn in capitals (round seven's section labels and page
    /// titles). Text keeps the words as they are written, so a screen reader
    /// says "Ready" and code that reads or sets the heading sees "Ready"; only
    /// what is drawn is in capitals. Avalonia has no text transform, and small
    /// caps would lean on a font feature that not every font in the list has.
    /// </summary>
    public class CapsText : TextBlock
    {
        protected override Type StyleKeyOverride { get { return typeof(TextBlock); } }

        protected override TextLayout CreateTextLayout(string text)
        {
            return base.CreateTextLayout(text == null ? null : text.ToUpperInvariant());
        }
    }
}
