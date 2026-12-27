using System;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Automation.Peers;
using Avalonia.Automation.Provider;
using Avalonia.Controls;

namespace Thornswood
{
    /// <summary>
    /// An item on the launcher's left rail (#4133, WCAG 4.1.2). Shell.ShowPage
    /// marks the open page's item with Tag "on", and the Nav theme draws that
    /// as the lit bar. A plain Button tells UI Automation none of it, so a
    /// screen reader heard five buttons alike and could not tell which page
    /// was open. This is the same button, drawn the same way, whose
    /// automation peer has the SelectionItem pattern: selected while its Tag
    /// is "on", and Windows is told the moment that changes. Pressing it is
    /// still a click; the pattern only reports.
    /// </summary>
    public sealed class NavButton : Button
    {
        // Drawn with Button's own look when no theme is given: a subclass
        // otherwise has none. The rail gives every item the Nav theme.
        protected override Type StyleKeyOverride { get { return typeof(Button); } }

        /// <summary>The page this item opens is the one on screen.</summary>
        public bool IsOpen { get { return string.Equals(Tag as string, "on", StringComparison.Ordinal); } }

        protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
        {
            base.OnPropertyChanged(change);
            if (change.Property != TagProperty) return;
            bool was = string.Equals(change.OldValue as string, "on", StringComparison.Ordinal);
            bool now = IsOpen;
            if (was == now) return;
            // Only a peer Windows has asked for has anyone to tell.
            (ControlAutomationPeer.FromElement(this) as NavPeer)?.SayOpen(was, now);
        }

        protected override AutomationPeer OnCreateAutomationPeer() { return new NavPeer(this); }
    }

    /// <summary>
    /// A rail item to UI Automation: a tab item with the SelectionItem
    /// pattern, selected when its page is open. The rail is a set of pages
    /// with one open, which is what a tab list is, so a screen reader says
    /// "Play, tab item, selected" rather than "Play, button".
    /// </summary>
    public sealed class NavPeer : ButtonAutomationPeer, ISelectionItemProvider
    {
        public NavPeer(NavButton owner) : base(owner) { }

        protected override AutomationControlType GetAutomationControlTypeCore() { return AutomationControlType.TabItem; }

        public bool IsSelected { get { return ((NavButton)Owner).IsOpen; } }

        public ISelectionProvider SelectionContainer { get { return null; } }

        public void Select() { Invoke(); }

        public void AddToSelection()
        {
            if (!IsSelected) throw new InvalidOperationException("A page is opened by pressing its item.");
        }

        public void RemoveFromSelection()
        {
            if (IsSelected) throw new InvalidOperationException("A page stays open until another is opened.");
        }

        public void SayOpen(bool was, bool now)
        {
            RaisePropertyChangedEvent(SelectionItemPatternIdentifiers.IsSelectedProperty, was, now);
        }
    }
}
