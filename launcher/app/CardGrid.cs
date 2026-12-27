using System;
using Avalonia;
using Avalonia.Controls;

namespace Thornswood
{
    /// <summary>
    /// The gallery's cards: as many equal columns as fit at MinCard wide, a
    /// gap between them, and every card in a row as tall as the tallest. A
    /// WrapPanel leaves the last of the row empty, since its cards have one
    /// width whatever the window's.
    /// </summary>
    public class CardGrid : Panel
    {
        /// <summary>The narrowest a card may be, and the gap between two.</summary>
        public double MinCard = 220, Gap = 16;

        int Columns(double width)
        {
            if (double.IsInfinity(width) || width <= MinCard) return 1;
            return Math.Max(1, (int)Math.Floor((width + Gap) / (MinCard + Gap)));
        }

        double CardWidth(double width, int columns)
        {
            // Whole points, so rounding each card to the screen never puts the
            // last one past the edge.
            return Math.Max(0, Math.Floor((width - Gap * (columns - 1)) / columns));
        }

        protected override Size MeasureOverride(Size available)
        {
            double width = double.IsInfinity(available.Width) ? MinCard : available.Width;
            int columns = Columns(width);
            double card = CardWidth(width, columns), height = 0, row = 0;
            int n = 0;
            foreach (Control c in Children)
            {
                if (!c.IsVisible) continue;
                if (n > 0 && n % columns == 0) { height += row + Gap; row = 0; }
                c.Measure(new Size(card, double.PositiveInfinity));
                row = Math.Max(row, c.DesiredSize.Height);
                n++;
            }
            return new Size(width, height + row);
        }

        protected override Size ArrangeOverride(Size final)
        {
            int columns = Columns(final.Width);
            double card = CardWidth(final.Width, columns), y = 0;
            var shown = new System.Collections.Generic.List<Control>();
            foreach (Control c in Children) if (c.IsVisible) shown.Add(c);
            for (int i = 0; i < shown.Count; i += columns)
            {
                double row = 0;
                int end = Math.Min(shown.Count, i + columns);
                for (int k = i; k < end; k++) row = Math.Max(row, shown[k].DesiredSize.Height);
                for (int k = i; k < end; k++) shown[k].Arrange(new Rect((k - i) * (card + Gap), y, card, row));
                y += row + Gap;
            }
            return final;
        }
    }

    /// <summary>A gallery card's picture: as wide as the card, and 16 to 10 whatever is in it.</summary>
    public class PictureFrame : Decorator
    {
        protected override Size MeasureOverride(Size available)
        {
            double width = double.IsInfinity(available.Width) ? 220 : available.Width;
            var size = new Size(width, Math.Round(width * 10 / 16));
            if (Child != null) Child.Measure(size);
            return size;
        }

        protected override Size ArrangeOverride(Size final)
        {
            if (Child != null) Child.Arrange(new Rect(final));
            return final;
        }
    }
}
