using System;
using System.Collections.Generic;
using Avalonia.Controls;

namespace Thornswood
{
    // Selection edits a preference only; what follows from it is the
    // caller's (ShellAudioSettings.cs).
    //
    // A saved value is a device's own name or id, exactly as Windows gave it
    // when it was picked, and is compared as it is: the voice worker
    // (Mics.OpenForVoice) looks it up with the same comparison. Trimming it
    // here made a device whose friendly name has a space at either end read
    // as not available, and voice miss it, while it was plugged in (#6587).
    sealed class AudioDevicePicker
    {
        internal sealed class Choice
        {
            public string Value { get; }
            public string Label { get; }
            public Choice(string value, string label)
            {
                Value = value;
                Label = label;
            }
            public override string ToString() { return Label; }
        }

        readonly ComboBox box;
        readonly Func<IEnumerable<Choice>> devices;
        readonly Func<string> saved;
        readonly Func<string> unavailableLabel;
        bool refreshing;

        public AudioDevicePicker(ComboBox box, Button refresh, Func<IEnumerable<Choice>> devices,
            Func<string> saved, Func<string> unavailableLabel, Action<Choice> select)
        {
            this.box = box;
            this.devices = devices;
            this.saved = saved;
            this.unavailableLabel = unavailableLabel;
            refresh.Click += delegate { Refresh(); };
            box.SelectionChanged += delegate
            {
                if (refreshing || box.SelectedItem is not Choice chosen) return;
                if (!Same(saved(), chosen.Value)) select(chosen);
            };
        }

        public bool Uses(ComboBox control) { return ReferenceEquals(box, control); }

        /// <summary>
        /// Whether a device Windows lists now is the one saved: the one rule
        /// the picker and the voice worker both match by, so that what
        /// Settings shows as chosen is what voice opens.
        /// </summary>
        public static bool Same(string saved, string device)
        {
            return string.Equals(saved ?? "", device ?? "", StringComparison.OrdinalIgnoreCase);
        }

        public void Refresh()
        {
            string current = saved() ?? "";
            var choices = new List<Choice> { new Choice("", "Windows default") };
            var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var device in devices())
                if (!string.IsNullOrWhiteSpace(device.Value) && ids.Add(device.Value)) choices.Add(device);
            if (current.Length > 0 && !ids.Contains(current))
            {
                string label = unavailableLabel();
                choices.Add(new Choice(current, (string.IsNullOrEmpty(label) ? current : label) + " (not available)"));
            }
            refreshing = true;
            try
            {
                box.ItemsSource = choices;
                box.SelectedItem = choices.Find(c => Same(current, c.Value));
            }
            finally { refreshing = false; }
        }
    }
}
