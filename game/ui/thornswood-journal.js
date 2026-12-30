'use strict';
/*
  The journals the server sent, and the friends they can be shared with, for
  the Esc menu's Journal page. thornswood-menu-journal.js draws that page;
  nothing is drawn here.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodJournal = {
      open, close, toggle, isOpen, setData, setJournals, journals, friends }
    page -> plugin  'journal:ready'
*/
(function () {
  if (window.thornswoodJournal) { return; }

  var data = null;
  /*
    The journals: what this person owns, what is shared with them and the
    answer to their last save. The server sends them on a property of their
    own (thornswoodSocialJournals) when they change or the panel opens, not
    in the P and J panel it sends every time anything on it moves (#4485).
  */
  var journalData = null;

  /* J opens the Journal page of the Esc menu, and shuts it. */
  function onPage() { return !!(window.thornswoodMenu && window.thornswoodMenu.journalShown && window.thornswoodMenu.journalShown()); }
  function open() { if (window.thornswoodMenu && window.thornswoodMenu.openExisting) window.thornswoodMenu.openExisting('journal'); }
  function close() { if (window.thornswoodMenu) window.thornswoodMenu.requestClose(); }
  function refreshMenu() { if (window.thornswoodMenu && window.thornswoodMenu.refreshTabs) window.thornswoodMenu.refreshTabs(); }

  window.thornswoodJournal = {
    open: open,
    close: close,
    toggle: function () { if (onPage()) close(); else open(); },
    isOpen: onPage,
    setData: function (d) { data = d || null; refreshMenu(); },
    /* The journals, from their own property (#4485), and the friends they can be shared with. */
    setJournals: function (j) { journalData = j || null; refreshMenu(); },
    journals: function () { return journalData; },
    friends: function () { return (data && data.friends) || []; }
  };
  // Owner updates can precede this asynchronously loaded script (#1275).
  if (window.thornswoodSocialView) window.thornswoodJournal.setData(window.thornswoodSocialView);
  if (window.thornswoodJournalView) window.thornswoodJournal.setJournals(window.thornswoodJournalView);
  try { window.skyrimPlatform.sendMessage('thornswood-front', 'journal:ready'); }
  catch (e) { }
})();
