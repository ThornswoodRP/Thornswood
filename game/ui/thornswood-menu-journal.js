'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Journal: your journals and the ones shared with you, the page that is
  open with its tools, and who may read or write in it. thornswood-journal.js
  holds what the server sent. A page is saved by itself when the writing stops,
  and before anything else is opened.

  HOW A PAGE IS KEPT. As text, a line to a line, with its look in single
  characters from Unicode's private range, which nobody can type:

    at the start of a line   U+E200 + block (BLOCKS), then U+E210 + side (SIDES)
    inside it                U+E100 + n turns style n of STYLES on, U+E110 + n off
                             U+E120 + ink, U+E130 + size, U+E140 + font from there on
                             U+E150 is the page's map pin

  Every line starts plain again. So a page written before there were tools is
  the text it always was, and what somebody shares can only ever become the
  handful of elements made here, never markup of their own.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net, draw = K.draw;

  var BLOCKS = ['p', 'h2', 'h3', 'ul', 'ol', 'blockquote', 'hr'], SIDES = ['', 'center', 'right'];
  var STYLES = [['b', 'B', 'strong'], ['i', 'I', 'em'], ['u', 'U'], ['s', 'STRIKE', 'del']];
  var INKS = [['#2b2010', 'Ink'], ['#8a2a1a', 'Red'], ['#1f4f80', 'Blue'], ['#2f6a2a', 'Green'], ['#8a5a12', 'Gold']];
  var SIZES = [[3, 'Normal'], [2, 'Small'], [5, 'Large'], [6, 'Heading']];
  var FONTS = [['Georgia', 'Book'], ['Segoe Script', 'Hand'], ['Arial', 'Plain']];
  var ACCESS = [['write', 'Write only'], ['read', 'Read'], ['edit', 'Read and write'], ['share', 'Read, write and share']];
  var PIN = '\uE150', SAVE_AFTER = 1500;

  var list = 'mine', bookId = '', pageId = '', reading = false;
  var paper = null, paperOf = '', titleBox = null;   // the page on the screen, and whose it is
  var saved = '', theirs = '';                       // what of it is saved, and the server's own copy
  var hadPaper = false;
  var timer = 0, sent = null, lastSeq = null, trouble = '', wanted = null, held = null;
  // Only the current character's own journals can be bound. Hold unsatisfied
  // saves across a page change, even if the menu closed before the reply.
  var drafts = new Map(), names = new Map();

  // -- the page as text, and as elements
  function mark(base, n) { return String.fromCharCode(base + n); }
  function letters(text) { return text.replace(/[\uE000-\uF8FF\n]/g, '').length; }
  function rgb(hex) { return 'rgb(' + [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }).join(', ') + ')'; }

  function lineOf(text) {
    var made = document.createDocumentFragment(), on = {}, ink = 0, size = 0, font = 0, run = '';
    function flush() {
      if (!run) return;
      var node = document.createTextNode(run), wrap;
      STYLES.forEach(function (s, i) { if (on[i]) { wrap = el(s[0]); wrap.appendChild(node); node = wrap; } });
      if (ink || size || font) {
        wrap = el('font');
        if (ink) wrap.color = INKS[ink][0];
        if (size) wrap.size = SIZES[size][0];
        if (font) wrap.face = FONTS[font][0];
        wrap.appendChild(node); node = wrap;
      }
      made.appendChild(node); run = '';
    }
    Array.from(text).forEach(function (c) {
      var n = c.charCodeAt(0);
      if (n < 0xE000 || n > 0xF8FF) { run += c; return; }
      flush();
      if (c === PIN) made.appendChild(pinTag());
      else if (n >= 0xE100 && n < 0xE104) on[n - 0xE100] = true;
      else if (n >= 0xE110 && n < 0xE114) on[n - 0xE110] = false;
      else if (n >= 0xE120 && n < 0xE120 + INKS.length) ink = n - 0xE120;
      else if (n >= 0xE130 && n < 0xE130 + SIZES.length) size = n - 0xE130;
      else if (n >= 0xE140 && n < 0xE140 + FONTS.length) font = n - 0xE140;
    });
    flush();
    if (!made.childNodes.length) made.appendChild(el('br'));
    return made;
  }
  function fill(host, text) {
    host.textContent = '';
    var into = null;
    text.split('\n').forEach(function (line) {
      var n = line.charCodeAt(0), kind = 'p', side = '';
      if (n >= 0xE200 && n < 0xE200 + BLOCKS.length) { kind = BLOCKS[n - 0xE200]; line = line.slice(1); n = line.charCodeAt(0); }
      if (n > 0xE210 && n < 0xE210 + SIDES.length) { side = SIDES[n - 0xE210]; line = line.slice(1); }
      if (kind === 'hr') { host.appendChild(el('hr')); into = null; return; }
      var block = el(kind === 'ul' || kind === 'ol' ? 'li' : kind);
      if (side) block.style.textAlign = side;
      block.appendChild(lineOf(line));
      if (block.tagName !== 'LI') { host.appendChild(block); into = null; return; }
      if (!into || into.tagName !== kind.toUpperCase()) { into = el(kind); host.appendChild(into); }
      into.appendChild(block);
    });
  }
  /* What stands on the paper, back to text. It is read by what each part looks like, so whatever the
     browser's own editing left behind comes out as one of the few things a page can hold. */
  function textOf(host) {
    var lines = [], line = null, was;
    function start(kind, side) {
      line = {kind: kind, side: side, text: ''}; lines.push(line);
      was = {on: [false, false, false, false], ink: 0, size: 0, font: 0};
    }
    function look(node, kind) {
      var now = {on: [false, false, false, false], ink: 0, size: 0, font: 0};
      for (var up = node.parentNode; up && up !== host; up = up.parentNode) {
        STYLES.forEach(function (s, i) { if (s.indexOf(up.tagName) >= 0 || s[0] === up.tagName.toLowerCase() || s[2] === up.tagName.toLowerCase()) now.on[i] = true; });
        if (up.tagName !== 'FONT') continue;
        INKS.forEach(function (x, i) { if (!now.ink && (up.color || '').toLowerCase() === x[0]) now.ink = i; });
        SIZES.forEach(function (x, i) { if (!now.size && Number(up.size) === x[0]) now.size = i; });
        FONTS.forEach(function (x, i) { if (!now.font && up.face === x[0]) now.font = i; });
      }
      return now;
    }
    function write(node, text) {
      if (!line) start('p', '');
      var now = look(node), marks = '';
      STYLES.forEach(function (s, i) { if (now.on[i] !== was.on[i]) marks += mark(now.on[i] ? 0xE100 : 0xE110, i); });
      if (now.ink !== was.ink) marks += mark(0xE120, now.ink);
      if (now.size !== was.size) marks += mark(0xE130, now.size);
      if (now.font !== was.font) marks += mark(0xE140, now.font);
      line.text += marks + text; was = now;
    }
    function walk(node, kind, side) {
      Array.from(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var words = child.data.replace(/[\u0000-\u0008\u000a-\u001f\u007f\uE000-\uF8FF]/g, ' ');
          if (words) write(child, words);
          return;
        }
        if (child.nodeType !== 1) return;
        var tag = child.tagName, to = (child.style && child.style.textAlign) || child.align || side;
        if (child.hasAttribute('data-pin')) { write(child.firstChild || child, PIN); return; }
        if (tag === 'BR') { if (child.nextSibling && line) start(line.kind, line.side); else if (!line) { start(kind, side); } return; }
        if (tag === 'HR') { start('hr', ''); line = null; return; }
        if (tag === 'UL' || tag === 'OL') { walk(child, tag.toLowerCase(), to); line = null; return; }
        if (/^(P|DIV|H[1-6]|BLOCKQUOTE|LI)$/.test(tag)) {
          var own = tag === 'LI' ? (kind === 'ol' ? 'ol' : 'ul') : tag === 'H2' || tag === 'H3' || tag === 'BLOCKQUOTE' ? tag.toLowerCase() : kind;
          // The browser can nest a line in a line. The outer one is only there if it has words of its own.
          var blockIn = child.querySelector('p,div,h2,h3,li,blockquote');
          if (!blockIn) start(own, to);
          walk(child, own, to); line = null; return;
        }
        walk(child, kind, side);
      });
    }
    walk(host, 'p', '');
    return lines.map(function (l) {
      var k = BLOCKS.indexOf(l.kind), s = SIDES.indexOf(l.side);
      return (k > 0 || s > 0 ? mark(0xE200, k) : '') + (s > 0 ? mark(0xE210, s) : '') + (l.kind === 'hr' ? '' : l.text);
    }).join('\n');
  }

  // -- what there is
  function facts() { return (window.thornswoodJournal && window.thornswoodJournal.journals()) || null; }
  function books(of) {
    var j = facts();
    if (!j) return [];
    if ((of || list) === 'shared') return (j.shared || []).map(function (b) { return Object.assign({}, b, {key: 'shared_' + b.owner + '_' + b.id, mine: false, may: b.access}); });
    return (j.journals || []).map(function (b) { return Object.assign({}, b, {key: b.id, mine: true, may: 'share'}); });
  }
  function bookNow() { var all = books(); return all.find(function (b) { return b.key === bookId; }) || all[0] || null; }
  function pageNow(book) { return book && (book.pages.find(function (p) { return p.id === pageId; }) || book.pages[0]) || null; }
  function accessOf(book, page) { return book.mine ? 'share' : page ? page.access : book.may; }
  function mayWrite(book, page) { return ['write', 'edit', 'share'].indexOf(accessOf(book, page)) >= 0; }
  function wordsOf(access) { return (ACCESS.find(function (a) { return a[0] === access; }) || ACCESS[1])[1]; }
  function limits() { return (facts() && facts().limits) || {journals: 12, pages: 60, chars: 4000}; }
  function isShared(book) {
    function any(flags) { return Object.keys(flags || {}).length > 0; }
    return any(book.shared) || book.pages.some(function (p) { return any(p.shared); });
  }

  // -- saving
  function titleNow() { return titleBox && titleBox.value.trim() || 'Page'; }
  function unsaved() {
    // A change back to the original words still needs a save if different
    // words are already on the way to the server.
    return !!paper && paper.isContentEditable && paperOf !== '' &&
      (!!sent || JSON.stringify([titleNow(), textOf(paper)]) !== saved);
  }
  function forget(key) {
    var draft = drafts.get(key);
    if (draft) clearTimeout(draft.timer);
    drafts.delete(key);
  }
  function remember(draft) {
    forget(draft.of);
    drafts.set(draft.of, draft);
    // The server publishes just its last result. A second page may take
    // that slot before the first ever reaches us. Never resend on a timer.
    draft.timer = setTimeout(function () {
      if (drafts.get(draft.of) !== draft || draft.refused) return;
      draft.expired = true;
      if (sent === draft && paper && S.shown && S.tab === 'journal') {
        trouble = 'Save unconfirmed'; foot();
      }
      if (desk) drawDesk();
    }, 10000);
  }
  /* The page being written in was deleted, or is no longer yours to write in, with words on it that are not saved. */
  function withdrawn() {
    if (!unsaved()) return false;
    var at = paperOf.split(' '), book = books('mine').concat(books('shared')).find(function (b) { return b.key === at[0]; });
    var page = book && book.pages.find(function (p) { return p.id === at[1]; });
    return !page || !mayWrite(book, page);
  }
  /* False when the words could not be saved, so whoever is leaving them is asked. */
  function save(retry) {
    clearTimeout(timer); timer = 0;
    if (!unsaved()) return true;
    var text = textOf(paper), title = titleNow(), at = paperOf.split(' ');
    if (withdrawn()) { trouble = 'Not saved'; foot(); return false; }
    if (letters(text) > limits().chars) { trouble = 'Too long to save'; foot(); return false; }
    if (sent && sent.title === title && sent.text === text) {
      if (!sent.refused && !sent.expired) return true;
      if (!retry) {
        var message = sent.refused ? 'Not saved' : 'Save unconfirmed';
        // Blurring the page must not replace the button being clicked.
        if (trouble !== message) { trouble = message; foot(); }
        return false;
      }
    }
    var last = facts() && facts().journalSave;
    if (last && Number.isSafeInteger(last.seq)) lastSeq = Math.max(lastSeq || 0, last.seq);
    if (!net('/journal-write-v1 ' + JSON.stringify([at[0], at[1], title, text]), true)) { trouble = 'Not saved'; foot(); return false; }
    sent = {of: paperOf, title: title, text: text, previous: lastSeq};
    if (books('mine').some(function (b) { return b.key === at[0]; })) remember(sent);
    // A pin rubbed out of the words goes from the page too.
    if (pin && text.indexOf(PIN) < 0 && books('mine').some(function (b) { return b.key === at[0]; })) net('/journal unpin ' + at[0] + ' ' + at[1]);
    trouble = ''; foot();
    return true;
  }
  function soon() {
    if (wanted) wanted.stay = true;
    clearTimeout(timer); timer = setTimeout(save, SAVE_AFTER); trouble = ''; foot();
  }
  /* The server's answer to the last save, and what somebody else wrote on the page meanwhile. */
  function answered() {
    var mine = books('mine'), a = facts().journalSave;
    mine.forEach(function (b) {
      if (names.get(b.id) === b.title) names.delete(b.id);
    });
    if (!a) return;
    if (lastSeq != null && (!Number.isSafeInteger(a.seq) || a.seq < lastSeq)) return;
    if (Number.isSafeInteger(a.seq)) lastSeq = a.seq;
    var key = a.journalId + ' ' + a.pageId;
    var draft = drafts.get(key) || (sent && sent.of === key && sent);
    if (!draft || draft.refused || draft.title !== a.title || draft.text !== a.text ||
        (draft.previous != null && a.seq <= draft.previous)) return;
    var book = mine.find(function (b) { return b.id === a.journalId; });
    var page = book && book.pages.find(function (p) { return p.id === a.pageId; });
    // The last receipt can still be present when a collaborator edits a
    // page. It confirms our own words only alongside the saved page itself.
    if (a.status === 'saved' && drafts.has(key) &&
        (!page || page.title !== a.title || page.text !== a.text)) return;
    var showing = paper && paperOf === key && paper.isContentEditable && sent === draft;
    if (a.status === 'saved') {
      forget(key);
      if (showing) {
        saved = theirs = JSON.stringify([sent.title, sent.text]); trouble = ''; sent = null;
      }
    } else {
      // A setter can apply the words and still fail to queue persistence.
      // Keep that draft even when the server's live page looks identical.
      clearTimeout(draft.timer);
      draft.refused = true;
      if (showing) {
        if (wanted) wanted.stay = true;
        trouble = 'Not saved';
      }
    }
  }
  function request(line) {
    var failed = 'The journal request could not be sent. Try again.';
    var accepted = net(line, true);
    if (!accepted || S.status === failed) {
      S.status = accepted ? '' : failed; S.statusKind = accepted ? '' : 'no'; K.drawFoot();
    }
    return accepted;
  }
  // Discard and Continue permits the next page to replace the draft. It must
  // not detach the editor before that page exists (#10785).
  function ask(what, line) {
    if (wanted) return;
    K.whenLeave(function () {
      if (!request(line)) return;
      what.list = list;
      // Keep the editor and its recovery copy until the server supplies
      // the replacement. Ordinary in-flight saves still need their receipt.
      if (sent && (sent.refused || sent.expired)) what.discard = sent;
      var prior = facts() && facts().journalSave;
      what.saveSeq = prior && prior.seq || 0;
      wanted = what;
    }, true);
  }
  function leave(run) {
    K.whenLeave(function () { if (wanted) wanted.stay = true; run(); });
  }
  function removeBook(line) {
    if (!request(line)) return;
    paper = titleBox = wanted = sent = null; paperOf = bookId = pageId = '';
  }

  // -- the tools
  function command(name, value) {
    putBack();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(name, false, value === undefined ? null : value);
    keepPlace(); soon();
  }
  /* Where the caret is, as the places themselves: a Range follows the page out when the paper is taken off
     the screen to be drawn again, and then points at nothing on it. */
  function keepPlace() {
    var s = paper && getSelection(), r = s && s.rangeCount && paper.contains(s.anchorNode) ? s.getRangeAt(0) : null;
    if (r) held = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  }
  function heldRange() {
    if (!held || !paper.contains(held[0]) || !paper.contains(held[2])) return null;
    var r = document.createRange();
    r.setStart(held[0], held[1]); r.setEnd(held[2], held[3]);
    return r;
  }
  function putBack() {
    var r = heldRange(), s;
    paper.focus();
    if (r) { s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  function tool(words, name, value, look) {
    var b = el('button', 'jt' + (look && look.sw ? ' sw' : ''), words);
    if (look && look.css) b.style.cssText = look.css;
    if (look && look.sw) { b.style.background = look.sw; b.setAttribute('aria-label', look.name); }
    // The paper keeps the caret: a press would take it.
    b.onmousedown = function (ev) { ev.preventDefault(); };
    b.onclick = function () { if (typeof name === 'function') name(); else command(name, value); };
    return b;
  }
  function picker(words, options, run) {
    var s = el('select', 'jpick');
    s.setAttribute('aria-label', words);
    options.forEach(function (o, i) { var c = el('option', '', o[1]); c.value = String(i); s.appendChild(c); });
    s.onchange = function () { run(options[Number(s.value)][0]); };
    return s;
  }
  function separator() { return el('span', 'jsep'); }
  function tools(book, page) {
    return K.box('jtools', [
      tool('B', 'bold', undefined, {css: 'font-weight:700'}), tool('I', 'italic', undefined, {css: 'font-style:italic'}),
      tool('U', 'underline', undefined, {css: 'text-decoration:underline'}), tool('S', 'strikeThrough', undefined, {css: 'text-decoration:line-through'}),
      tool('H1', 'formatBlock', '<h2>'), tool('H2', 'formatBlock', '<h3>'), tool('Text', 'formatBlock', '<p>'),
      tool('\u2022 List', 'insertUnorderedList'), tool('1. List', 'insertOrderedList'), tool('\u2610 Box', 'insertText', '\u2610 '),
      tool('Quote', 'formatBlock', '<blockquote>'), tool('Line', 'insertHorizontalRule'),
      tool('Left', 'justifyLeft'), tool('Centre', 'justifyCenter'), tool('Right', 'justifyRight'), separator()
    ].concat(INKS.map(function (i) { return tool('', 'foreColor', i[0], {sw: i[0], name: i[1]}); }), [
      picker('Size', SIZES, function (n) { command('fontSize', n); }), picker('Font', FONTS, function (n) { command('fontName', n); }), separator(),
      book.mine ? tool('Map pin', function () { pinHere(book, page); }) : null,
      tool('Date', function () { K.tell('game-date'); })
    ]));
  }

  // -- the map pin
  var pin = null;
  function pinTag() {
    var b = el('span', 'pinref', '\u26B2 ' + (pin ? pin.name || (pin.map && pin.map.name) || 'Map pin' : 'Map pin'));
    b.contentEditable = 'false'; b.setAttribute('data-pin', '1'); b.setAttribute('role', 'button'); b.tabIndex = 0;
    b.onclick = showPin;
    b.onkeydown = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); showPin(); } };
    return b;
  }
  /* Where you stand goes on the page, by the server's own reading of it. */
  function pinHere(book, page) {
    if (!paper.querySelector('[data-pin]')) {
      paper.focus();
      var range = heldRange(), tag = pinTag();
      if (range) { range.collapse(false); range.insertNode(tag); }
      else paper.appendChild(K.box('', tag, 'p'));
      var after = document.createTextNode(' '); tag.after(after); held = [after, 1, after, 1];
    }
    net('/journal pin ' + book.id + ' ' + page.id);
    soon();
  }
  function showPin() {
    if (!pin || !Array.isArray(pin.pos)) return;
    var book = bookNow(), page = pageNow(book), row = {title: page.title, cell: pin.cell, pos: pin.pos, map: pin.map};
    var map = el('div', 'pinmap'), at = pin.map && pin.map.pos || pin.pos, marks = (pin.map && pin.map.landmarks) || [];
    // The nearest places round it, drawn where they are.
    var near = marks.map(function (m) { return {name: m.name, x: m.pos[0] - at[0], y: m.pos[1] - at[1]}; })
      .sort(function (a, b) { return Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y); }).slice(0, 4);
    var reach = near.reduce(function (far, m) { return Math.max(far, Math.abs(m.x), Math.abs(m.y)); }, 1);
    function put(cls, words, x, y) { var d = el('span', cls, words); d.style.left = x + '%'; d.style.top = y + '%'; map.appendChild(d); }
    near.forEach(function (m) { put('place', m.name, 50 + m.x / reach * 34, 50 - m.y / reach * 36); });
    put('here', pin.name || 'Here', 50, 50);
    popup('Map pin', [map, K.line(K.press('Open the world map here', function () { shutPopup(); K.showOnMap(row); }),
      K.press('Leave a marker', function () { shutPopup(); K.mark(row, 'map'); K.mark(row, 'compass'); }, 'primary'), null, K.press('Close', shutPopup))]);
  }

  // -- a box over the page
  var popupNow = null;
  function removePopup() { if (popupNow) { popupNow.remove(); popupNow = null; } }
  function shutPopup() {
    removePopup();
    var opener = desk && S.shown && S.elBody.querySelector('[data-desk-open]');
    if (desk) clearTimeout(desk.timer);
    desk = null;
    if (opener) opener.focus({preventScroll: true});
  }
  function popup(title, parts, writing) {
    if (desk && desk !== writing) clearTimeout(desk.timer);
    removePopup(); desk = writing || null;
    popupNow = el('div', 'menu-leave');
    var card = K.box('card jpop', [el('div', 'name', title)].concat(parts));
    if (desk) {
      card.classList.add('jdesk');
      card.setAttribute('aria-modal', 'true');
      card.onkeydown = function (ev) {
        if (ev.key !== 'Tab') return;
        var enabled = Array.from(card.querySelectorAll('button')).filter(function (b) { return !b.disabled; });
        var first = enabled[0], last = enabled[enabled.length - 1];
        if (ev.target === (ev.shiftKey ? first : last)) {
          ev.preventDefault();
          (ev.shiftKey ? last : first).focus();
        }
      };
    }
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', title);
    K.over(popupNow, card);
    popupNow.onmousedown = function (ev) { if (ev.target === popupNow) shutPopup(); };
    // A fresh desk view must never put Enter on the action that spends supplies.
    var first = desk ? card.querySelector('[data-desk-done]') : card.querySelector('button,select');
    if (first) first.focus({preventScroll: true});
  }
  // -- writing desk (#4566)
  // A reply belongs to one press. Neither an old pack view nor a receipt
  // from the previous visit can enable a new order. Only the server takes
  // the supplies and binds the words, never the page still being edited.
  var desk = null, deskSeq = 0;
  function openDesk() {
    save();
    // A late reply to New journal or New page must not switch the preview.
    if (wanted) wanted.stay = true;
    var book = bookNow();
    desk = {key: book ? book.key : '', journal: book && book.mine ? book.id : ''};
    deskRequest('desk');
  }
  function deskRequest(verb, id) {
    if (!desk || desk.pending) return;
    var request = Date.now().toString(36) + '-' + (++deskSeq).toString(36);
    var order = verb !== 'desk';
    var line = '/journal ' + verb + (order ? ' ' + id : '') + ' ' + request;
    if (order) line += ' ' + desk.token;
    desk.request = request;
    desk.pending = verb;
    var here = desk;
    desk.token = '';
    desk.error = '';
    // Chat ordinarily keeps offline presses for later. Never queue an
    // order for a desk the writer may have left before reconnecting.
    var channel = window.thornswoodNet, sentNow = false;
    try {
      if (channel && (!channel.state || channel.state().joined)) {
        sentNow = window.thornswoodNet.say(line);
      }
    } catch (e) { /* the connection closed while sending */ }
    if (desk !== here || here.request !== request || !here.pending) return;
    if (!sentNow) {
      here.pending = here.request = '';
      here.error = 'Could not reach the server. Check your connection and press Refresh.';
    } else {
      // The server may already have spent the supplies. Ask for a new
      // view after a lost receipt. Never resend an order on a timer.
      here.timer = setTimeout(function () {
        if (desk !== here || here.request !== request || !here.pending) return;
        here.pending = here.request = here.token = '';
        here.error = order ? 'The receipt did not arrive. Check your pack and press Refresh.' :
          'The desk did not answer. Press Refresh.';
        drawDesk();
      }, 10000);
    }
    drawDesk();
  }
  function drawDesk() {
    var here = desk, view = facts().writingDesk, receipt = view && view.result;
    var fresh = here.request && receipt && receipt.request === here.request;
    if (fresh) { clearTimeout(here.timer); here.pending = ''; here.token = view.token; }
    var parts = [], pending = here.pending, journal = books('mine').find(function (b) { return b.id === here.journal; });
    function note(words, bad) {
      var n = el('div', bad ? 'bad' : 'desc', words);
      n.setAttribute('role', bad ? 'alert' : 'status');
      parts.push(n);
    }
    if (pending) note(pending === 'desk' ? 'Checking the desk and your pack...' : pending === 'bind' ? 'Binding your journal...' : 'Copying your book...');
    else if (!fresh) note(here.error || 'The pack has changed. Press Refresh to check it again.', true);
    else if (!here.token) {
      // If the pack could not be read, zeroes are placeholders. Don't
      // tell the writer to replace supplies that may still be there.
      if (receipt.message) note(receipt.message, !receipt.ok);
      note('Press Refresh to check the desk again.');
    } else {
      if (receipt.message) note(receipt.message, !receipt.ok);
      if (!view.near && !receipt.message) note('Stand beside a writing desk and press Refresh.', true);
      var paperCount = Number(view.paper) || 0, inkCount = Number(view.ink) || 0;
      var need = [];
      if (paperCount < 1) need.push('a Roll of Paper');
      if (inkCount < 1) need.push('an Inkwell');
      parts.push(K.tiles([K.tile('Roll of Paper', K.number(paperCount) + ' in pack'),
                          K.tile('Inkwell', K.number(inkCount) + ' in pack')], 2));
      parts.push(el('div', 'desc', 'Each book uses one Roll of Paper and one Inkwell. Anyone holding the book can read and copy it.'));
      if (need.length) note('You need ' + need.join(' and ') + '.', true);
      var ready = view.near && !need.length;
      function action(verb, id, label, enabled, name) {
        var button = K.press(label, function () {
          if (!button.disabled && desk === here && popupNow && popupNow.contains(button)) deskRequest(verb, id);
        }, 'primary');
        button.disabled = !ready || !enabled;
        if (name) button.setAttribute('aria-label', name);
        return button;
      }
      parts.push(K.heading('Your journal'));
      if (journal) {
        var n = journal.pages.length, name = names.get(journal.id);
        var waiting = journal.pages.find(function (p) { return drafts.has(journal.id + ' ' + p.id); });
        var entry = waiting && drafts.get(journal.id + ' ' + waiting.id);
        var uncertain = (facts().unconfirmedJournals || []).indexOf(journal.id) >= 0;
        var dirty = unsaved() || !!entry || !!name || uncertain;
        parts.push(el('div', 'desc', 'Binding copies all saved pages without private map pins. Your journal stays unchanged. You can edit it later, but existing copies are permanent.'));
        parts.push(K.line(el('b', 'jtitle', journal.title), el('span', 'dim', n + (n === 1 ? ' page' : ' pages')), null,
          action('bind', journal.id, 'Bind journal', n && !dirty)));
        if (!n) note('Write a page before binding this journal.');
        else if (name) {
          note('The name “' + name + '” has not been confirmed. Return to the journal to change it, or use the saved name.', true);
          parts.push(K.press('Use saved name', function () {
            if (desk !== here || names.get(journal.id) !== name) return;
            names.delete(journal.id);
            draw(true);
          }));
        } else if (entry && (entry.refused || entry.expired)) {
          note('The save for “' + waiting.title + '” is unconfirmed. Open that page to review your draft and try again.', true);
        } else if (uncertain && !entry) {
          note('The journal save is unconfirmed. Review the page and save it again before binding.', true);
        } else if (dirty) note(sent || waiting ? 'Waiting for the page to save.' : 'This page has not been saved. Return to the journal to finish it.', !sent && !waiting);
      } else parts.push(el('div', 'desc', 'Open one of your own journals to bind it.'));
      parts.push(K.heading('Books in your pack'));
      var carried = view.books || [];
      parts.push(carried.length ? K.box('jcopies', K.table(['Title', 'Held', {end: true}], carried.map(function (b) {
        return [[el('span', 'jtitle', b.title), el('span', 'dim', ' #' + b.id)], K.number(b.count),
          action('copy', b.id, 'Copy', b.count > 0, 'Copy ' + b.title + ' #' + b.id)];
      }))) : el('div', 'desc', 'Carry a written book to make a copy.'));
    }
    var refresh = K.press('Refresh', function () { if (desk === here) deskRequest('desk'); });
    refresh.disabled = !!pending;
    var done = K.press('Done', shutPopup);
    done.setAttribute('data-desk-done', '');
    parts.push(K.line(refresh, null, done));
    popup('Writing desk', parts, here);
  }

  var shareOf = 'book', shareShown = '';
  function accessPick(words, now, options, run) {
    var s = el('select'); s.setAttribute('aria-label', words);
    options.forEach(function (o) { var c = el('option', '', o[1]); c.value = o[0]; s.appendChild(c); });
    s.value = now; s.onchange = function () { run(s.value); };
    return s;
  }
  function drawShare() {
    var book = bookNow(), page = pageNow(book), j = facts();
    if (!book || !(book.mine || book.may === 'share')) { shutPopup(); shareShown = ''; return; }
    var friends = window.thornswoodJournal.friends(), whole = shareOf === 'book' || !page, flags = (whole ? book.shared : page.shared) || {}, at = whole ? '-' : page.id;
    var levels = whole ? ACCESS : ACCESS.slice(1), who = null, what = 'read', parts = [];
    function send(target, access) {
      if (book.mine) net(access ? '/journal shareaccess ' + book.id + ' ' + at + ' ' + access + ' ' + target : '/journal unshare ' + book.id + ' ' + at + ' ' + target);
      else net('/journal delegate ' + book.owner + ' ' + book.id + ' ' + at + ' ' + access + ' ' + target);
    }
    if (page) parts.push(K.chips([['book', 'Whole journal'], ['page', 'This page']], whole ? 'book' : 'page', function (k) { shareOf = k; drawShare(); }));
    if (book.mine) {
      var people = Object.keys(flags).filter(function (k) { return k.indexOf('office:') !== 0; });
      if (people.length) parts.push(K.table(['Who', 'Can', {end: true}], people.map(function (p) {
        var f = friends.find(function (one) { return String(one.p) === p; }), name = f ? f.name : '#' + p;
        return [name, accessPick(name + ' can', flags[p] === true ? 'read' : flags[p], levels, function (a) { send(p, a); }), K.press('Take away', function () { send(p, ''); }, 'bad')];
      })));
      if ((j.offices || []).length) parts.push(K.table(['Office', 'Can', {end: true}], j.offices.map(function (o) {
        var key = 'office:' + o.id, now = flags[key] === true ? 'read' : flags[key] || '';
        return [[o.name + ' ', el('span', 'faint', o.kind + ', ' + o.now + ' now')], accessPick(o.name + ' can', now, [['', 'Nobody']].concat(levels), function (a) { send(key, a); }), ''];
      })));
    }
    var left = friends.filter(function (f) { return !flags[f.p] && f.p !== book.owner; });
    if (left.length) {
      who = left[0].p;
      parts.push(K.line(accessPick('A friend', String(who), left.map(function (f) { return [String(f.p), f.name]; }), function (p) { who = p; }),
        accessPick('Access', what, levels, function (a) { what = a; }), K.press('Add', function () { send(who, what); }, 'primary')));
    } else if (parts.length < 2) parts.push(K.none('No friends to share with'));
    parts.push(K.line(null, K.press('Done', function () { shareShown = ''; shutPopup(); })));
    shareShown = JSON.stringify([book.key, flags, j.offices, friends.map(function (f) { return f.p; })]);
    popup('Share "' + book.title + '"', parts);
  }

  // -- the page
  function sideRow(words, on, pick, small) {
    var b = el('button', on ? 'on' : '');
    Array.from(K.box('', words).childNodes).forEach(function (n) { b.appendChild(n); });
    if (small) b.appendChild(el('span', 'faint' + (small === ' shared' ? '' : ' under'), small));
    b.onclick = function () { if (!on) pick(); };
    return b;
  }
  /* The name of what is open is written where it stands in the list. */
  function nameRow(before, value, words, typed) {
    var row = el('label', 'on'), box = el('input');
    if (before) row.appendChild(document.createTextNode(before));
    box.value = value; box.maxLength = 60; box.setAttribute('aria-label', words);
    typed(box); row.appendChild(box);
    return row;
  }
  function foot() {
    var at = S.elBody && S.elBody.querySelector('[data-jfoot]');
    if (!at || !paper) return;
    at.textContent = '';
    if (!paper.isContentEditable) { at.appendChild(document.createTextNode('Read only')); return; }
    var n = letters(textOf(paper)), over = n > limits().chars;
    at.appendChild(el('span', over ? 'bad' : '', K.number(n)));
    at.appendChild(document.createTextNode(' of ' + K.number(limits().chars) + ' letters'));
    if (trouble || over) at.appendChild(el('span', 'bad', ' \u00b7 ' + (trouble || 'Too long to save')));
    if (sent && (sent.refused || sent.expired) && !over && !withdrawn() &&
        sent.title === titleNow() && sent.text === textOf(paper)) {
      var draft = sent;
      at.appendChild(K.press('Retry save', function () {
        if (sent === draft && !desk) save(true);
      }));
    }
  }
  function setPaper(book, page, write) {
    var of = book.key + ' ' + page.id, now = JSON.stringify([page.title, page.text || '']);
    pin = page.pin || null;
    if (paper && paperOf === of && paper.isContentEditable === write && (now === theirs || unsaved())) {
      paper.querySelectorAll('[data-pin]').forEach(function (old) { old.replaceWith(pinTag()); });
      return;
    }
    paper = el('div', 'jpaper' + (write ? '' : ' ro'));
    paperOf = of; theirs = now; held = null; sent = null; trouble = '';
    fill(paper, page.text || '');
    if (pin && !paper.querySelector('[data-pin]')) paper.appendChild(K.box('', pinTag(), 'p'));
    titleBox = null; saved = JSON.stringify([(page.title || '').trim() || 'Page', textOf(paper)]);
    if (!write) return;
    var draft = drafts.get(of);
    if (draft) {
      fill(paper, draft.text);
      sent = draft;
      if (draft.refused) trouble = 'Not saved';
      else if (draft.expired) trouble = 'Save unconfirmed';
      titleBox = {of: of, value: draft.title};
    }
    paper.contentEditable = 'true'; paper.setAttribute('role', 'textbox'); paper.setAttribute('aria-multiline', 'true'); paper.setAttribute('aria-label', 'Page');
    paper.oninput = soon;
    paper.onkeyup = paper.onmouseup = keepPlace;
    paper.onfocus = function () { document.execCommand('defaultParagraphSeparator', false, 'p'); };
    paper.onblur = function () { if (S.shown) save(); };
    paper.onpaste = function (ev) { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); };
    paper.ondrop = function (ev) { ev.preventDefault(); };
    paper.onclick = function (ev) {
      // A box is ticked by a press on it.
      var s = getSelection(), n = s.anchorNode, o = s.anchorOffset;
      if (!n || n.nodeType !== 3 || !s.isCollapsed || ev.detail !== 1) return;
      for (var i = Math.max(0, o - 1); i <= o; i++) {
        var c = n.data.charAt(i);
        if (c !== '\u2610' && c !== '\u2611') continue;
        n.replaceData(i, 1, c === '\u2610' ? '\u2611' : '\u2610'); soon(); return;
      }
    };
  }
  /* The two lists, and the page beside them down to the foot of the menu. */
  function open() {
    var d = el('div', 'cols jbook');
    Array.prototype.forEach.call(arguments, function (part) { d.appendChild(Array.isArray(part) ? K.box('col', part) : part); });
    return d;
  }
  /* A change the server could not save (#11155). A new journal that is not coming is waited for no more. */
  var refusedAt = 0;
  function changeRefused() {
    var no = facts().refused;
    if (!no || no.at === refusedAt) return false;
    refusedAt = no.at;
    if (no.what === 'new' && wanted && !wanted.book) wanted = null;
    return true;
  }
  function view() {
    var j = facts();
    if (!j) { if (desk) shutPopup(); K.show(K.none('Waiting for the server.')); return; }
    answered();
    // New page has no page id when sent, so it is not an edit in answered().
    var reply = j.journalSave;
    if (wanted && wanted.book && reply && reply.newPage && reply.status === 'refused' &&
        reply.journalId === wanted.book && reply.title === 'New page' && reply.text === '' &&
        reply.seq > wanted.saveSeq) wanted = null;
    var undone = changeRefused();
    var all = books();
    if (wanted) {
      var from = wanted.list === list ? all : books(wanted.list);
      var target = wanted.book && from.find(function (b) { return b.key === wanted.book; });
      var added = wanted.book ? target && target.pages.length > wanted.pages : from.length > wanted.books;
      if (added) {
        if (!wanted.stay) {
          if (wanted.discard && drafts.get(wanted.discard.of) === wanted.discard) forget(wanted.discard.of);
          bookId = target ? target.key : from[from.length - 1].key;
          pageId = target ? target.pages[target.pages.length - 1].id : '';
          paper = titleBox = null; paperOf = ''; sent = null;
        }
        wanted = null;
      }
    }
    var kept = withdrawn();
    var book = bookNow(), page;
    page = kept ? null : pageNow(book);
    bookId = book ? book.key : ''; pageId = page ? page.id : kept ? pageId : '';
    var can = !!book && !kept && mayWrite(book, page), write = can && !reading, max = limits();
    function pickList(k) { leave(function () { list = k; bookId = pageId = ''; reading = false; draw(true); }); }
    var deskButton = 'writingDesk' in j ? K.press('Writing desk', openDesk) : null;
    if (deskButton) deskButton.setAttribute('data-desk-open', '');
    var bar = K.line(K.chips([['mine', 'My journals, ' + (j.journals || []).length + ' of ' + max.journals], ['shared', 'Shared with me, ' + (j.shared || []).length]], list, pickList), null,
      book && !kept && !book.mine ? K.dot('gold', wordsOf(book.whole ? book.may : accessOf(book, page))) : null,
      can && page ? K.chips([['ro', reading ? 'Reading' : 'Read only view']], reading ? 'ro' : '', function () { leave(function () { reading = !reading; draw(true); }); }) : null,
      deskButton,
      book && !kept && (book.mine || book.may === 'share') ? K.press('Share', function () { shareOf = 'book'; drawShare(); }) : null,
      !book || kept ? null : book.mine ? K.press('Delete', function () {
        K.ask('Delete: ' + book.title + '?', book.pages.length === 1 ? 'Its page goes with it.' : 'Its ' + book.pages.length + ' pages go with it.', 'Delete', function () {
          removeBook('/journal drop ' + book.id);
        });
      }, 'bad') : book.mayLeave ? K.twice('Leave this journal', 'Press again to leave', function () { removeBook('/journal leave ' + book.owner + ' ' + book.id); }) : null);

    var side = K.box('side', all.map(function (b) {
      var on = !kept && !!book && b.key === book.key;
      // The field reflects what the server kept, including a refused rename.
      // The desk still needs the author's consent to print the previous name.
      if (on && b.mine && !reading) return nameRow('', b.title, 'Journal name', function (box) {
        box.onchange = function () {
          var name = box.value.trim().replace(/\s+/g, ' ').slice(0, 60);
          if (!name || name === b.title) { names.delete(b.id); box.value = b.title; return; }
          names.set(b.id, name);
          if (!net('/journal title ' + b.id + ' ' + name, true)) { trouble = 'Journal name not saved'; foot(); }
        };
      });
      return sideRow(b.title, on, function () {
        leave(function () { bookId = b.key; pageId = ''; reading = false; draw(true); });
      }, b.mine ? isShared(b) ? ' shared' : '' : b.from + ', ' + wordsOf(b.may).toLowerCase());
    }).concat(list === 'mine' && all.length < max.journals ? [sideRow('+ New journal', false, function () { ask({books: all.length}, '/journal new Journal'); })] : []));
    var bottom = el('span', 'faint'); bottom.setAttribute('data-jfoot', '');
    if (kept) trouble = 'Not saved';
    if (desk) { if (deskButton && desk.key === (book ? book.key : '')) drawDesk(); else shutPopup(); }
    if (!book) { if (!kept) { paper = sent = null; paperOf = ''; } K.show(bar, open(side, kept ? [paper, pageFoot(bottom)] : [K.none(list === 'mine' ? 'No journals yet' : 'Nobody has shared one')])); foot(); return; }

    if (page) setPaper(book, page, write); else if (!kept) { paper = sent = null; paperOf = ''; titleBox = null; }
    var pages = K.box('side', book.pages.map(function (p, i) {
      if (p === page && write) return nameRow((i + 1) + '. ', titleBox && titleBox.of === paperOf ? titleBox.value : p.title, 'Page name', function (box) {
        box.of = paperOf; titleBox = box; box.oninput = soon; box.onblur = function () { if (S.shown) save(); };
      });
      return sideRow((i + 1) + '. ' + p.title, p === page, function () { leave(function () { pageId = p.id; draw(true); }); });
    }).concat(book.others ? [el('div', 'lbl', book.others + (book.others === 1 ? ' page by others' : ' pages by others'))] : [],
      !kept && (book.mine || book.whole && mayWrite(book, null)) && book.pages.length + (book.others || 0) < max.pages ? [sideRow('+ New page', false, function () {
        ask({book: book.key, pages: book.pages.length}, '/journal-write-v1 ' + JSON.stringify([book.key, '', 'New page', '']));
      })] : []));
    pages.style.width = '170px';
    K.show(bar, open(side, pages, page ? [write ? tools(book, page) : null, paper,
      pageFoot(bottom, null, el('span', 'faint', 'Page ' + (book.pages.indexOf(page) + 1) + ' of ' + book.pages.length + ' \u00b7 ' + max.pages + ' at most'))] : kept ? [paper, pageFoot(bottom)] : [K.none('No pages yet')]));
    if (hadPaper && paper) putBack();
    hadPaper = false;
    foot();
    if (shareShown) {
      var again = JSON.stringify([book.key, ((shareOf === 'book' || !page ? book.shared : page.shared) || {}), j.offices, window.thornswoodJournal.friends().map(function (f) { return f.p; })]);
      if (undone || again !== shareShown) drawShare();
    }
  }

  function pageFoot() { var d = K.line.apply(null, arguments); d.style.minHeight = '0'; return d; }
  K.css(['.side>button{overflow-wrap:anywhere}',
    '.side>label{display:flex;align-items:center;gap:4px;box-sizing:border-box;padding:8px 12px;border-radius:max(2px,calc(var(--round) - 2px));background:var(--accsoft);box-shadow:inset 2px 0 0 var(--acc);color:var(--bright);font:max(12px,calc(var(--size) - .5px)) var(--font);cursor:text}',
    '.side>label input{flex:1;width:0;min-width:0;min-height:0;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit}', '.side .faint{font-size:max(12px,calc(var(--size,15px) - 2px))}', '.side .under{display:block}', '.side .lbl{padding:12px 12px 4px}',
    '.jtools{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:6px;border:1px solid var(--line2);border-radius:var(--round);background:var(--panel)}',
    '.jt{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:26px;margin:0;padding:0 7px;border:1px solid var(--line);border-radius:max(2px,calc(var(--round) - 3px));background:none;color:var(--bright);font:max(12px,calc(var(--size,15px) - 2px)) var(--font);cursor:pointer}',
    '.jt.sw{min-width:18px;width:18px;height:18px;padding:0;border-radius:50%}', '.jsep{width:1px;height:20px;margin:0 4px;background:var(--line)}',
    '.jbook{flex:1;align-items:stretch}', '.jpaper{flex:1;box-sizing:border-box;min-height:300px;padding:16px 18px;border:1px solid rgba(110,80,35,.4);border-radius:var(--round);background:#efe3c3;color:#2b2010;font:var(--size,15px)/1.65 Georgia,serif;white-space:pre-wrap;outline:none;overflow-wrap:anywhere}',
    '.jpaper.ro{background:#e8dcbc;cursor:default}', '.jpaper p{margin:0 0 8px;color:inherit;font-size:inherit}', '.jpaper h2{margin:0 0 8px;color:inherit;font:400 calc(var(--size,15px) + 6px)/1.65 Georgia,serif}', '.jpaper h3{margin:0 0 6px;color:inherit;font:700 calc(var(--size,15px) + 2px)/1.65 Georgia,serif}',
    '.jpaper ul,.jpaper ol{margin:0 0 8px 22px;padding:0}', '.jpaper li{display:list-item;margin:0;list-style:inherit}', '.jpaper ul{list-style:disc}', '.jpaper ol{list-style:decimal}',
    '.jpaper blockquote{margin:0 0 8px;padding-left:10px;border-left:3px solid #8a5a12;color:#5a4526}', '.jpaper hr{height:0;margin:8px 0;border:0;border-top:1px solid rgba(110,80,35,.4)}',
    '.jpaper b{font-weight:700}', '.jpaper i{font-style:italic}',
    '.pinref{padding:0 5px;border-radius:3px;background:rgba(138,90,18,.15);cursor:pointer}',
    '.menu-leave .card.jdesk{width:520px;max-height:90%;overflow:auto}', '.jdesk>.bar{flex-shrink:0}',
    '.jdesk h4{margin:2px 0 0}', '.jdesk .jtitle{overflow-wrap:anywhere}', '.jdesk .bar .jtitle{flex:1;min-width:100px}',
    '.jdesk .jcopies{max-height:24vh;overflow:auto;flex-shrink:0}', '.jdesk .jcopies table{width:100%}',
    '.jpop{width:480px;max-width:90%}', '.jpop select{width:auto}',
    '.pinmap{position:relative;height:220px;border:1px solid var(--line);border-radius:6px;background:#2c2a22;overflow:hidden}',
    '.pinmap span{position:absolute;transform:translate(-50%,-50%);color:#c1b9a3;font:max(12px,calc(var(--size,15px) - 2px)) Georgia,serif;white-space:nowrap}', '.pinmap .here{color:#f6e9c8;font-size:var(--size,15px)}',
    '.pinmap span::before{content:"";display:block;width:8px;height:8px;margin:0 auto 3px;border-radius:50%;background:#8d7955}', '.pinmap .here::before{width:14px;height:14px;background:#e9d19b}'
  ].map(function (rule) {
    var at = rule.indexOf('{');
    return rule.slice(0, at).split(',').map(function (s) { return '#' + K.ID + ' ' + s; }).join(',') + rule.slice(at);
  }).join('\n'));

  function shut() { if (timer) clearTimeout(timer); timer = 0; shutPopup(); shareShown = ''; }
  K.page({
    name: 'journal', views: {'from:journal': view},
    drawnFrom: function (t) {
      if (t.source !== 'journal') return null;
      var j = facts();
      return {data: j && [j.journals, j.shared, j.offices, j.limits, j.journalSave, j.refused, j.unconfirmedJournals, 'writingDesk' in j, j.writingDesk, window.thornswoodJournal.friends()]};
    },
    chosen: function (t) { if (t.source === 'journal') net('/party refresh'); return false; },
    opened: function (t) { if (t && t.source === 'journal') net('/party refresh'); return false; },
    dirty: function () { return unsaved() && !save(); },
    discard: function () { forget(paperOf); paper = null; paperOf = ''; sent = null; },
    left: function (t) { if (t.source === 'journal') { shut(); wanted = null; } },
    unmount: function () { keepPlace(); hadPaper = !!paper && !!held && paper === document.activeElement; },
    closed: function () { var kept = !save(); shut(); wanted = null; if (!kept) { paper = sent = null; paperOf = ''; titleBox = null; } reading = false; },
    keydown: function (ev) {
      if (ev.key !== 'Escape' || !popupNow) return false;
      ev.preventDefault(); shareShown = ''; shutPopup(); return true;
    },
    character: function (now, before) {
      if (!now || now.creating || !now.identity || !before || before.creating || !before.identity ||
          now.identity.profile !== before.identity.profile) {
        shut(); paper = titleBox = null; paperOf = ''; bookId = pageId = ''; list = 'mine'; sent = null; wanted = null;
        drafts.forEach(function (draft) { clearTimeout(draft.timer); });
        drafts.clear(); names.clear(); lastSeq = null; refusedAt = 0;
      }
    },
    api: {
      journalShown: function () { return !!S.shown && S.tab === 'journal'; },
      // The game's own date, asked for by the Date tool.
      setGameDate: function (words) { if (paper && paper.isContentEditable && words) { command('insertHTML', '<i>' + K.box('', String(words)).innerHTML + '</i>&nbsp;'); } }
    }
  });
})();
