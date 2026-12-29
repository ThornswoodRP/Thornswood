/*
  #4566, #8872. Every written copy is one BOOK. The game's own open of
  that record would show its blank page and could claim the words queued
  for another copy. Refuse that record once, including reads in the world.
  Only the server can supply the words, and only for a copy in the pack.
*/
(function writtenBookReader() {
  if (typeof mp.makeEventSource !== 'function') { return; }

  // SkyMP runs this on the client. Its event source and the owner update
  // below have different contexts. Discard both old requests and listeners
  // if SkyMP sends a new set of scripts while the game is running.
  function installWrittenBookReader(ctx, localId) {
    if (ctx._expired) { return; }
    const sp = ctx.sp, storage = sp.storage;
    const old = storage.thornswoodWrittenBookReader;
    const reader = { handles: [], receive: receive };
    storage.thornswoodWrittenBookReader = reader;
    const base = localId(sp, '982008:Thornswood-Content.esp');
    const lifetime = 10000;
    let pending = null, openingUntil = 0;

    function current() {
      return !ctx._expired && storage.thornswoodWrittenBookReader === reader;
    }
    function failed(what) {
      sp.printConsole('[thornswood] Written book: ' + what);
    }
    function holds(actor, name) {
      if (!actor || actor.getFormID() !== 0x14 || !actor.is3DLoaded() ||
          storage.ownerInventorySettling === true || sp.Ui.isMenuOpen('Loading Menu') ||
          sp.Ui.isMenuOpen('Book Menu')) { return false; }
      const changes = sp.getExtraContainerChanges(0x14) || [];
      return changes.some(function (entry) {
        if (!entry || entry.baseId !== base || !(entry.countDelta > 0)) { return false; }
        return (entry.extendDataList || []).some(function (list) {
          return list && list.some(x => x && x.type === 'TextDisplayData' && x.name === name) &&
            !list.some(x => x && x.type === 'Count' && !(x.count > 0));
        });
      });
    }

    // Check UTF-8 bytes after escaping. An unpaired surrogate is not a
    // character we can hand to the native BSString. Never clip a page.
    function fits(text) {
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(text)) { return false; }
      let bytes = 0;
      for (const ch of text) {
        const n = ch.codePointAt(0);
        if (n >= 0xd800 && n <= 0xdfff) { return false; }
        bytes += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
        if (bytes > 48000) { return false; }
      }
      return true;
    }
    function titleOf(name) {
      if (typeof name !== 'string' || name.length > 80 || /[<>\r\n\t\uE000-\uF8FF]/.test(name)) { return ''; }
      const end = / \(book [1-9][0-9]{11}\)$/.exec(name);
      if (!end || !fits(name)) { return ''; }
      const title = name.slice(0, end.index);
      return title.trim() ? title : '';
    }

    function read(event) {
      if (!current() || !event || event.bookId !== base) { return; }
      pending = null;
      const now = Date.now();
      const title = titleOf(event.name);
      if (event.refId !== 0 || now < openingUntil || !title) { return; }
      try {
        const actorId = ctx.getMyFormIdInServerFormat();
        if (!(actorId > 0) || !storage.ownerModel || typeof storage.ownerModel !== 'object' ||
            !holds(sp.Game.getPlayer(), event.name)) { return; }
        // Unset keys on the platform storage proxy return callable placeholders.
        const last = storage.thornswoodWrittenBookSeq;
        const seq = storage.thornswoodWrittenBookSeq =
          Number.isSafeInteger(last) && last > 0 && last < Number.MAX_SAFE_INTEGER ? last + 1 : 1;
        const requestId = now.toString(36) + '_' + seq.toString(36);
        pending = { requestId, name: event.name, title, actorId, model: storage.ownerModel, at: now };
        ctx.sendEvent(requestId, event.name);
      } catch (e) {
        pending = null;
        failed('could not request this copy. ' + e);
      }
    }

    // Owner updates repeat every frame. Consume a matching reply before
    // queuing the native open. An older reply must not cost us a newer read.
    function receive(owner) {
      const value = owner.value, req = pending;
      if (!req || !current() || !value || value.requestId !== req.requestId) { return; }
      pending = null;
      const now = Date.now();
      if (value.name !== req.name || req.model !== owner._model || req.model !== storage.ownerModel ||
          now < req.at || now - req.at > lifetime) { return; }
      try {
        if (owner.getMyFormIdInServerFormat() !== req.actorId || !holds(owner.refr, req.name)) { return; }
        const text = value.text;
        if (typeof text !== 'string' || text.length > 48000 || !text.startsWith(req.title + '\n\n')) { return; }
        const words = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (!fits(words)) { failed('invalid or oversized text.'); return; }
        if (sp.openBookWithText(base, words)) {
          openingUntil = now + lifetime;
        } else {
          failed('the Book Menu was unavailable.');
        }
      } catch (e) {
        failed('could not open this copy. ' + e);
      }
    }
    function cancel() {
      pending = null;
      openingUntil = 0;
    }
    try {
      if (old && old.handles) { old.handles.forEach(handle => sp.unsubscribe(handle)); }
      if (!base || typeof sp.setBookMenuRefused !== 'function' || !sp.setBookMenuRefused(base, true) ||
          typeof sp.openBookWithText !== 'function') {
        failed('the written book or its native reader is missing.');
        return;
      }
      reader.handles.push(sp.on('preLoadGame', cancel));
      reader.handles.push(sp.on('menuOpen', function (event) {
        if (event.name === 'Book Menu' || event.name === 'Loading Menu' || event.name === 'Main Menu') { cancel(); }
      }));
      reader.handles.push(sp.on('menuClose', function (event) {
        if (event.name === 'Book Menu') { cancel(); }
        if (event.name === 'InventoryMenu') { pending = null; }
      }));
      reader.handles.push(sp.on('bookMenuRefused', read));
    } catch (e) {
      failed('could not register the native reader. ' + e);
    }
  }

  mp.makeEventSource('_twReadWrittenBook', '(' + installWrittenBookReader.toString() + ')(ctx, ' + clientIdOfDesc() + ');');
  mp.makeProperty('thornswoodWrittenBookRead', {
    isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
    updateOwner: 'var reader = ctx.sp.storage.thornswoodWrittenBookReader; if (reader && typeof reader.receive === "function") { reader.receive(ctx); }',
    updateNeighbor: ''
  });
})();
