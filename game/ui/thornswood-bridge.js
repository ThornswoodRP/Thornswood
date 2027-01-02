'use strict';
/*
  What the front expects, and what this browser actually has.

  The front is built against skymp's own client, which sets up a richer window
  than SkyrimPlatform does. In this build the bridge object is created in
  ProcessHandler.cpp and it carries exactly one thing:

      window.skyrimPlatform = { sendMessage: function () {} }

  Four gaps follow from that, and all four are silent.

  1. window.skymp, with .send for talking outward and .on for hearing back,
     does not exist, and this file leaves it so (#4768, at "skymp" below).
     The front guards that one, so it fails quietly.

  2. window.chatMessages does not exist. The chat draws its list straight off
     that global rather than off its own props, so the first render throws.

  3. Nothing ever renders. App only draws the chat when it is "loggined", and
     nothing in the front ever sets that, so the real path is the widget list:
     the game pushes a list of things to draw and Constructor draws them.

  4. The chat widget's `send` has to be a function. Chat does

         if (send !== undefined) { send(message); }

     with no type check, so a string there is a silent throw inside a React
     callback and the box eats what you typed.

  And one thing that is not a gap in the front but a fact about the browser,
  which is the reason half of this file exists:

      While the browser holds the keyboard, no plugin can see a key.

  browser.setFocused(true) raises DInputHook::ChromeFocus, which withholds
  DirectInput from the game, and SkyrimPlatform's buttonEvent is built out of
  the game's own input. So the moment focus goes up, every plugin goes deaf,
  including the one that put focus up. CEF still gets keys, through a Windows
  raw input hook that does not care about any of this.

  That is why escape is handled here and answered back over sendMessage rather
  than being waited for on the game side. A plugin waiting for a key it cannot
  receive is somebody standing in Windhelm unable to move.
*/

(function () {
  // ------------------------------------------------ the /skill quit spam --
  // The front ships a skills menu and a test menu, neither of which this
  // server uses, and both of them do this on mount:
  //
  //     window.addEventListener('skymp5-client:browserUnfocused', quitHandler);
  //
  // with a quitHandler whose last line is send('/skill quit'). The client
  // raises that event every time browser focus drops, and focus drops every
  // time somebody finishes typing, so every closed chat box wrote "/skill
  // quit" into the room.
  //
  // Dropped at registration rather than unhooked afterwards, because the
  // handler is a closure inside a React component and there is no reference to
  // it to remove. This file is a plain script in <head> and the bundle is
  // deferred, so this runs first and the listener is never added at all.
  var addListener = window.addEventListener.bind(window);
  // browserUnfocused: every chat close used to fire quitHandler -> /skill quit.
  // initSkillMenu: SweetTaffySkillMenuService (SweetPie altar) would fire
  // /skill init. Neither menu is used here; drop both at registration.
  var DEAF_TO = ['skymp5-client:browserUnfocused', 'initSkillMenu'];
  window.addEventListener = function (type, fn, opts) {
    if (DEAF_TO.indexOf(type) !== -1) { return; }
    return addListener(type, fn, opts);
  };

  // Belt: the unused skymp skills/test menus still call send('/skill ...').
  // Thornswood has no /skill command. Drop those lines before they reach chat.
  function isSkillSpam(text) {
    var s = String(text == null ? '' : text).replace(/^\s+/, '');
    return s.length >= 6 && s.slice(0, 6).toLowerCase() === '/skill'
      && (s.length === 6 || /\s/.test(s.charAt(6)));
  }

  var DIALOG_CONTROL = 'button,input,select,textarea,a[href],[tabindex]';
  function available(control, dialog) {
    if (control.disabled || (control.matches && control.matches(':disabled')) ||
        control.getAttribute('type') === 'hidden' || Number(control.getAttribute('tabindex')) < 0) return false;
    for (var node = control; node && node !== dialog.parentNode; node = node.parentNode) {
      var style = window.getComputedStyle ? window.getComputedStyle(node) : node.style;
      if (node.hidden || node.hasAttribute('inert') || node.getAttribute('aria-hidden') === 'true' ||
          (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'))) return false;
    }
    return true;
  }
  function focusDialog(dialog) {
    dialog.setAttribute('tabindex', '-1');
    dialog.focus({preventScroll:true});
  }
  /*
    A PRESS IS FINISHED BEFORE ITS PAGE IS DRAWN AGAIN (#10431). The browser
    makes a click only where the mouse goes down and comes up on the same
    element, 70 to 450 ms apart in people's own logs. A page that made its
    buttons again in between had a new button in the old one's place, and the
    click went to nobody. So a page that makes its buttons again asks first:

      if (window.thornswoodDialog.pressed(root, draw)) return;

    True while the mouse is down on something in root, and draw then runs once
    the click has been handed over. What the server sent is kept as it comes;
    only the drawing waits, and it draws the newest. A page put in with patch,
    below, keeps its buttons and has no need to ask.

    A PRESS THAT SLIPS OFF IS NOT A CLICK BESIDE THE MENU. When the mouse comes
    up on something else, the browser gives the click to whatever holds both,
    and from a button to the world beside the menu that is the menu's own root,
    which every menu closes on. Letting go of a word marked in a box closed the
    menu too. A root gets a click only when the press began on it.
  */
  var pressOn = null, pressFrom = null, afterPress = [];
  function pressed(root, draw) {
    if (!pressOn || !root || !root.contains(pressOn)) return false;
    if (afterPress.indexOf(draw) < 0) afterPress.push(draw);
    return true;
  }
  function pressDone() {
    if (!pressOn) return;
    pressOn = null;
    // The click follows its mouseup in the same task, so the next one is after it.
    if (afterPress.length) setTimeout(function () {
      if (pressOn) return; // down again already: that press's own end runs them
      afterPress.splice(0).forEach(function (draw) { draw(); });
    }, 0);
  }
  document.addEventListener('mousedown', function (ev) { pressOn = pressFrom = ev.target; }, true);
  document.addEventListener('mouseup', pressDone, true);
  // A button let go where the page cannot hear it: a drag, or the page no longer has the mouse.
  document.addEventListener('dragend', pressDone, true);
  document.addEventListener('mousemove', function (ev) { if (pressOn && ev.buttons === 0) pressDone(); }, true);
  addListener('blur', pressDone);
  document.addEventListener('click', function (ev) {
    var on = ev.target;
    // detail is 0 for a click no mouse made.
    if (ev.detail > 0 && pressFrom && pressFrom !== on && on.parentNode === document.body && /^ts-/.test(on.id || '')) ev.stopImmediatePropagation();
  }, true);

  // Called once by each panel's closed-to-open boundary, after its real draw.
  // This declares a dialog, not a new modal or focus-trapping policy.
  // `whole` puts the focus on the panel itself, for one whose first control is
  // a box to type in: the keys pressed first are not words for it.
  window.thornswoodDialog = {
    pressed: pressed,
    open: function (dialog, title, whole) {
      if (!dialog || !title) return;
      if (!title.id) title.id = (dialog.id || dialog.parentNode.id) + '-dialog-title';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-labelledby', title.id);
      if (whole) { focusDialog(dialog); return; }
      var controls = dialog.querySelectorAll(DIALOG_CONTROL);
      for (var i = 0; i < controls.length; i++) {
        var control = controls[i];
        if (available(control, dialog) && typeof control.focus === 'function') {
          control.focus();
          if (document.activeElement === control) return;
        }
      }
      // An empty panel still announces its title; no invented action is added.
      focusDialog(dialog);
    },
    /*
      AN UPDATE CHANGES WHAT CHANGED (#4475). A panel used to put each server
      update in with innerHTML, which threw away every control and drew new
      ones: the field being typed in went, so focus fell to the page and the
      text went back to what the server last said, every second or so. patch
      puts the same markup in by changing the nodes already there instead.
      A control that is still drawn stays the same element, so its focus,
      what was typed in it, its selection and its scroll stay too. That is
      the browser's own rule for a field somebody has edited: a new value
      attribute no longer changes what it shows.

      Children are matched by a key where they have one (an id, a
      data-focus-key or a data-row-key, and an option by its value) and
      otherwise by their place and kind. A control only matches one that
      does the same thing (the same data-, name and type attributes), so a
      focused button is never left meaning another row's action; when the
      focused control is gone, focus goes to its dialog.

      subject names what the controls are for: a trade, a trader's session,
      a journal page. When it changes, nothing typed for the last one may
      show for this one, so the markup goes in whole as new controls.

      A PAGE THAT BUILDS ITS NODES (16 Dec 2026, Patrick: every menu redrawn
      only where it changed). html may be a node instead of markup: a
      detached element the page built its next draw into, with its handlers
      set as properties (onclick, oninput and the rest). Its children are
      laid over the host's the same way, and each node kept takes the new
      node's handlers, so a press does what the latest draw says. A button
      is only kept for a button with the same words, so the one the
      keyboard is on never comes to mean something else. A box nobody has
      typed in since the last draw takes the new draw's value; one somebody
      has, keeps theirs. What it gives back finds, for a node the page made
      for this draw, the node now on the page, for a page that holds on to
      some of them to change later.
    */
    patch: function (host, html, subject) {
      if (!host) return function (node) { return node; };
      var active = document.activeElement;
      var had = !!active && active !== host && host.contains(active);
      var about = subject == null ? '' : String(subject);
      var built = !!html && typeof html === 'object' && html.nodeType === 1;
      var kept = [];
      if (host.thornswoodSubject !== about) {
        host.thornswoodSubject = about;
        if (built) {
          host.textContent = '';
          Array.prototype.slice.call(html.childNodes).forEach(function (n) { host.appendChild(n); });
        } else {
          host.innerHTML = html;
        }
      } else {
        var model = html;
        if (!built) {
          model = document.createElement(host.tagName || 'div');
          model.innerHTML = html;
        }
        patchChildren(host, model, built ? kept : null);
      }
      if (had && !host.contains(active)) {
        var dialog = host.closest('[role="dialog"]');
        var now = document.activeElement;
        if (dialog && (!now || now === active || now === document.body || !now.parentNode)) focusDialog(dialog);
      }
      return function (node) {
        for (var i = 0; i < kept.length; i += 2) if (kept[i] === node) return kept[i + 1];
        return node;
      };
    }
  };

  var CONTROL_TAGS = ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'];
  function keyOf(node) {
    if (!node || node.nodeType !== 1) return '';
    if (node.id) return '#' + node.id;
    var key = node.getAttribute('data-focus-key') || node.getAttribute('data-row-key');
    if (key) return '=' + key;
    if (node.tagName === 'OPTION' && node.hasAttribute('value')) return '?' + node.getAttribute('value');
    return '';
  }
  function doesWhat(control) {
    return control.getAttributeNames().filter(function (attr) {
      return /^data-/.test(attr) || attr === 'name' || attr === 'type' || attr === 'href';
    }).sort().map(function (attr) { return attr + '=' + control.getAttribute(attr); }).join(' ');
  }
  function alike(was, next) {
    if (was.nodeType !== next.nodeType) return false;
    if (was.nodeType !== 1) return true;
    if (was.tagName !== next.tagName || keyOf(was) !== keyOf(next)) return false;
    // Keyed, it is the same node by its key. A control is otherwise the same
    // control by what it does, and anything else by its class, so a status
    // line put in at the top is not mistaken for the row of fields below it.
    if (keyOf(was)) return true;
    if (CONTROL_TAGS.indexOf(was.tagName) !== -1) return doesWhat(was) === doesWhat(next);
    return (was.getAttribute('class') || '') === (next.getAttribute('class') || '');
  }
  function patchAttributes(was, next) {
    var names = next.getAttributeNames(), i;
    for (i = 0; i < names.length; i++) {
      var value = next.getAttribute(names[i]);
      if (was.getAttribute(names[i]) !== value) was.setAttribute(names[i], value);
    }
    var old = was.getAttributeNames();
    for (i = 0; i < old.length; i++) if (!next.hasAttribute(old[i])) was.removeAttribute(old[i]);
  }
  // The handlers a built node carries as properties, handed to the node kept in its place.
  var HANDLERS = ['onclick', 'ondblclick', 'oncontextmenu', 'onmousedown', 'onmouseup', 'onmouseenter', 'onmouseleave',
    'onmouseover', 'onmouseout', 'onwheel', 'onkeydown', 'onkeyup', 'onkeypress', 'oninput', 'onchange', 'onfocus',
    'onblur', 'onsubmit', 'onpointerdown', 'onpointerup', 'ondragstart', 'ondragover', 'ondrop', 'onscroll'];
  function takeOver(was, next) {
    if (typeof next.className === 'string' && was.className !== next.className) was.className = next.className;
    for (var i = 0; i < HANDLERS.length; i++) {
      var h = HANDLERS[i];
      if (was[h] || next[h]) was[h] = next[h] || null;
    }
    if (was.tagName === 'INPUT' || was.tagName === 'TEXTAREA' || was.tagName === 'SELECT') {
      // What the last draw put in, so a box somebody typed in since keeps their words.
      var untouched = was.thornswoodDrawn === undefined || was.value === was.thornswoodDrawn;
      if (was !== document.activeElement && untouched && was.value !== next.value) was.value = next.value;
      if (was.type === 'checkbox' || was.type === 'radio') { if (was !== document.activeElement) was.checked = next.checked; }
      was.thornswoodDrawn = was.value;
    }
  }
  function sameWords(was, next) {
    return was.tagName !== 'BUTTON' || (was.textContent || '') === (next.textContent || '');
  }
  // The nodes kept at one level, for a quick "is it kept": a Set where the page has one.
  function keptList() {
    if (typeof Set === 'function') { var set = new Set(); return { add: function (n) { set.add(n); }, has: function (n) { return set.has(n); } }; }
    var list = [];
    return { add: function (n) { list.push(n); }, has: function (n) { return list.indexOf(n) !== -1; } };
  }
  function patchChildren(host, model, kept) {
    var keyed = {}, keep = keptList(), i, node;
    var kids = Array.prototype.slice.call(host.childNodes);
    for (i = 0; i < kids.length; i++) { var k = keyOf(kids[i]); if (k && !keyed[k]) keyed[k] = kids[i]; }
    var cursor = host.firstChild;
    var wanted = Array.prototype.slice.call(model.childNodes);
    for (i = 0; i < wanted.length; i++) {
      var next = wanted[i], key = keyOf(next), match = null;
      if (key) {
        if (keyed[key] && alike(keyed[key], next) && (!kept || sameWords(keyed[key], next))) match = keyed[key];
        delete keyed[key];
      } else {
        for (node = cursor; node; node = node.nextSibling) {
          if (!keyOf(node) && !keep.has(node) && alike(node, next) && (!kept || sameWords(node, next))) { match = node; break; }
        }
      }
      if (match) {
        if (match === cursor) cursor = cursor.nextSibling;
        else host.insertBefore(match, cursor);
        if (match.nodeType === 1) {
          patchAttributes(match, next);
          if (kept) { takeOver(match, next); kept.push(next, match); }
          patchChildren(match, next, kept);
        }
        else if (match.nodeValue !== next.nodeValue) match.nodeValue = next.nodeValue;
        keep.add(match);
      } else {
        host.insertBefore(next, cursor);
        keep.add(next);
      }
    }
    kids = Array.prototype.slice.call(host.childNodes);
    // The border round a box is in no markup (thornswood-thorns.js), so it stays with its box.
    for (i = 0; i < kids.length; i++) if (!keep.has(kids[i]) && !kids[i].thornswoodOwn) host.removeChild(kids[i]);
  }

  var sp = (window.skyrimPlatform = window.skyrimPlatform || {});

  if (typeof sp.sendMessage !== 'function') {
    // Opened outside the game. Keep the page alive rather than throwing on
    // every call, so the front can be looked at in an ordinary browser.
    sp.sendMessage = function () {
      try {
        // As JSON, so what the page was handed stays on this one line (#6006).
        console.log('[bridge] sendMessage outside the game: ' +
                    JSON.stringify(Array.prototype.slice.call(arguments)));
      } catch (e) { }
    };
  }

  function tell(what) {
    try { sp.sendMessage('thornswood-front', what); } catch (e) { }
  }

  // The chat reads this global directly in getList. It has to exist before the
  // first render, not merely before the first message.
  if (!Array.isArray(window.chatMessages)) window.chatMessages = [];
  var allChatMessages = window.chatMessages.slice();
  var currentChatTab = 'all';
  // Lines typed while the chat is down, drawn under the rest until they go.
  var waitingRows = [];
  // Which tab a kept line is on beside All: its group's, or staff's.
  function tabOf(m) { return m.group ? m.category + ':' + m.group : m.category; }

  /*
    THE CHAT PAGE IN SETTINGS.

    thornswood-front.js keeps the choices in Thornswood.ini and puts them on
    window.THORNSWOOD.chat: show, times, ooc, groups and staff are true or
    false, lines is how many are kept, and colours holds a '#rrggbb' or '' by
    name. They are read each time, because that object goes in after this page
    has loaded, and one that is not there is how the chat comes. groups and
    staff are about the box everybody's lines go in: a faction's, a business's
    or staff's own tab always holds its lines.
  */
  var LINES_DEFAULT = 200;
  function chatChoice(name, otherwise) {
    var c = window.THORNSWOOD && window.THORNSWOOD.chat;
    return !c || c[name] === undefined || c[name] === null ? otherwise : c[name];
  }
  function linesKept() {
    var n = Number(chatChoice('lines', LINES_DEFAULT));
    return n >= 1 && Math.floor(n) === n ? n : LINES_DEFAULT;
  }
  function toneOf(m) { return m.text[0] && m.text[0].tone; }
  function chosenIn(m, tab) {
    if (toneOf(m) === 'ooc' && chatChoice('ooc', true) === false) return false;
    if (tab !== 'all') return true;
    if ((m.category === 'faction' || m.category === 'business') && chatChoice('groups', true) === false) return false;
    return !(m.category === 'staff' && chatChoice('staff', true) === false);
  }
  function isVisible(m) {
    return (currentChatTab === 'all' || currentChatTab === tabOf(m)) && chosenIn(m, currentChatTab);
  }
  function clockOf(at) {
    var d = new Date(at), h = d.getHours(), min = d.getMinutes();
    return (h % 12 || 12) + ':' + (min < 10 ? '0' : '') + min + (h < 12 ? ' AM ' : ' PM ');
  }
  // The line as it is drawn: its time in front and its picked colour on.
  function dressed(m) {
    var times = chatChoice('times', false) === true && m.at, colours = chatChoice('colours', null) || {};
    if (!times && !m.text.some(function (r) { return r.tone && colours[r.tone]; })) return m;
    var text = m.text.map(function (r) {
      var picked = r.tone && /^#[0-9a-f]{6}$/i.test(colours[r.tone] || '') ? colours[r.tone] : '';
      return picked ? run(r.text, picked, r.type) : r;
    });
    return { category: m.category, group: m.group, opacity: m.opacity,
             text: times ? [run(clockOf(m.at), '#b9b3a6', ['ts-time'])].concat(text) : text };
  }
  function visibleChatMessages() {
    return allChatMessages.filter(isVisible).concat(currentChatTab === 'all' ? waitingRows : []).map(dressed);
  }
  function chatNet() { return window.thornswoodNet; }
  function chatGroups() {
    var net = chatNet();
    return net && net.groups ? net.groups() : [];
  }
  // All, a tab for each faction and business this character reads, and Staff
  // for whoever is staff. The P view says which.
  function chatTabs() {
    var view = window.thornswoodSocialView;
    var tabs = [['all', 'All', '']].concat(chatGroups().map(function (g) {
      return [g.kind + ':' + g.name, g.name, g.kind];
    }));
    if (view && Array.isArray(view.staffOnline)) tabs.push(['staff', 'Staff', 'staff']);
    return tabs;
  }

  // --------------------------------------------------------------- skymp ---
  // No window.skymp is made here, on purpose (#4768). The front calls it in
  // two places, both in App.js and both inside a try. window.mp.send funnels
  // into window.skymp.send({type, data}), and its one caller is the anim
  // list, which App draws only when "loggined", which nothing sets (gap 3
  // above). window.skymp.on('message') would hand Redux actions to the front,
  // and nothing in the game sends any. skymp's own client was what answered
  // both; this one is not that client. This file used to make a stand-in that
  // posted every send on sendMessage('thornswood-ui'), a channel no plugin
  // listens on, so a send looked delivered and went nowhere. Left absent, the
  // front's own guard takes both calls and nothing pretends to carry them.
  // Every line the page says goes over sendMessage on a channel a plugin
  // hears, and game/tests/test-4768-ui-channels.js holds each one to that.

  // ---------------------------------------------------------------- typing --
  // Whether the person is deliberately talking, as opposed to playing.
  //
  // This matters more than it looks. TPInputService injects every keystroke
  // into this page whenever the browser is *visible*, focused or not, so while
  // you are running around Whiterun every W, A, S and D is also being typed
  // into whatever holds DOM focus in here. The chat box takes DOM focus on
  // mount and takes it again on every new message, so without this the box
  // quietly fills up with movement keys and sends them the next time you press
  // enter.
  window.thornswoodTyping = false;

  // When the box was opened, so the key that opened it can be ignored.
  //
  // This is the trap underneath both the chat and the emote wheel. CEF is fed
  // every keystroke whenever the browser is visible, focused or not, by
  // TPInputService. So the Enter that the plugin reads as "open the chat" is
  // also delivered to this page a moment later, where the handler below reads
  // it as "send and close". The box opened and shut inside one keypress, which
  // from the outside is a chat that does nothing at all, and the log showing
  // typing=yes every time while every press still says "asking the page".
  //
  // Ignoring the first 400ms is the whole fix. Nobody types a line that fast,
  // and a held key repeats slower than that.
  var openedAt = 0;

  var beat = null;

  function input() {
    return document.getElementById('chatInput');
  }

  function startBeat() {
    if (beat) return;
    // A heartbeat rather than a promise that this page stays alive. If it
    // stops, the game side lowers focus by itself after a few seconds, so a
    // chat box that has crashed or was never drawn cannot leave somebody
    // unable to move.
    beat = setInterval(function () {
      if (!window.thornswoodTyping) { stopBeat(); return; }
      tell('typing');
    }, 4000);
  }

  function stopBeat() {
    if (!beat) return;
    clearInterval(beat);
    beat = null;
  }

  /*
    THE CHAT GETS OUT OF THE WAY.

    Patrick, 24 September: "can you make the default for the chat to hide
    after 10 seconds if the server sends a message or someone else or if you
    do and it come back when you hit enter and add an option in the launcher
    settings to make it 5, 10, 15, 20 or permeant like it is now."

    Every line goes through thornswoodChat.add, whoever it came from, so a
    line puts the chat back and starts the clock again. Enter goes through
    focusInput, which puts it back and stops the clock while the box is open;
    blurInput starts the clock again when the line is sent or Escape shuts it.

    The number is the Settings panel in the game's, ChatFade in Thornswood.ini
    (#3126), which thornswood-front.js hands over as window.THORNSWOOD.chatFade. 0 is how it
    was before, on screen all the time. It is read each time rather than once
    because that object goes in after this page has loaded.

    The class goes on <html>, not on #chat: React owns #chat and a redraw
    could take a class back off it, and nothing owns <html>.
  */
  var FADE_CLASS = 'thornswood-chat-faded';
  var FADE_CHOICES = [0, 5, 10, 15, 20];
  var FADE_DEFAULT = 10;
  var fadeTimer = null;

  function fadeSeconds() {
    var c = window.THORNSWOOD;
    if (!c || c.chatFade === undefined || c.chatFade === null) return FADE_DEFAULT;
    var n = Number(c.chatFade);
    return FADE_CHOICES.indexOf(n) >= 0 ? n : FADE_DEFAULT;
  }

  function unfade() {
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    try { document.documentElement.classList.remove(FADE_CLASS); } catch (e) { }
  }

  function fadeLater() {
    unfade();
    // Show chat is off: the box is there while it is typed in and no longer.
    if (chatChoice('show', true) === false) {
      if (!window.thornswoodTyping) document.documentElement.classList.add(FADE_CLASS);
      return;
    }
    var s = fadeSeconds();
    if (!s) return;
    fadeTimer = setTimeout(function () {
      fadeTimer = null;
      if (window.thornswoodTyping) return;
      try { document.documentElement.classList.add(FADE_CLASS); } catch (e) { }
    }, s * 1000);
  }

  /*
    READING BACK (#4420).

    Many panels answer in the chat, and the box shows a dozen lines, so a
    long answer or a busy room pushed a line out of sight before it was
    read, and nothing brought it back. The front's list can scroll, but no
    key moved it and this page draws no pointer to drag it with. And add()
    set the front's needToScroll on every line, so any line arriving put
    the list back on the newest one.

    So with the box open, Page Up shows the box's worth of lines before what
    is shown and Page Down the box's worth after, keeping two lines of the
    last view so the place is not lost. While the list is back, a new line
    is kept but does not move it, and the line that drops off the top as
    linesKept() is passed is taken out of where the view sits, so what is
    being read stays put. Shutting the box, by sending or Escape or the
    idle close, puts the list on the newest line, so the chat read over a
    shoulder is never stuck in the past.

    linesKept() is how many lines the list holds; an older line is gone. The
    BACK_CLASS on <html> draws "Page Down for newer lines" on the list
    while it is back, for the same reason as the fade's class: React owns
    #chat and nothing owns <html>.
  */
  var BACK_CLASS = 'thornswood-chat-back';
  var KEEP_IN_VIEW = 2;
  var back = false;

  function chatList() {
    return document.querySelector('#chat .chat-list');
  }

  function lastTop(list) {
    return Math.max(0, list.scrollHeight - list.clientHeight);
  }

  function markBack(on) {
    back = !!on;
    window.needToScroll = !back;
    if (back) document.documentElement.classList.add(BACK_CLASS);
    else document.documentElement.classList.remove(BACK_CLASS);
  }

  // One line's height, read off the list: the gap between two lines' tops.
  function lineStep(list) {
    var a = list.firstElementChild, b = a && a.nextElementSibling;
    if (a && b && b.offsetTop > a.offsetTop) return b.offsetTop - a.offsetTop;
    return a && a.offsetHeight ? a.offsetHeight : 20;
  }

  function readBack(dir) {
    var list = chatList();
    if (!list) return;
    var step = Math.max(lineStep(list), list.clientHeight - KEEP_IN_VIEW * lineStep(list));
    var to = Math.min(lastTop(list), Math.max(0, list.scrollTop + dir * step));
    list.scrollTop = to;
    // At the newest line within a pixel, the list follows again.
    markBack(lastTop(list) - list.scrollTop > 1);
  }

  function toNewest() {
    markBack(false);
    if (window.scrollToLastMessage) window.scrollToLastMessage();
  }

  // How far up the list moves when the oldest `count` lines are taken out:
  // the distance from the first line's top to the top of the first one kept.
  function dropHeight(list, count) {
    var first = list.firstElementChild, kept = first;
    for (var i = 0; i < count && kept; i++) kept = kept.nextElementSibling;
    if (!first) return 0;
    if (!kept) return list.scrollHeight;
    return Math.max(0, kept.offsetTop - first.offsetTop);
  }

  /*
    The needs bars, hidden from the Settings panel in the game (NeedsBars in
    Thornswood.ini, window.THORNSWOOD.needsBars, #3126). The bars are a div the
    server's own script writes into this page, #ts-hud, and it is rewritten
    every few seconds, so a rule in the sheet is what keeps it hidden rather
    than taking the node out. The Body page on K still says every one of them.
  */
  var NEEDS_CLASS = 'thornswood-needs-hidden';
  // The box is open: what shows the line to type on.
  var TYPING_CLASS = 'thornswood-chat-open';
  var CHAT_GAME_MENU_CLASS = 'thornswood-chat-game-menu';

  function applyNeedsBars() {
    var c = window.THORNSWOOD;
    var hide = !!c && c.needsBars === false;
    try {
      if (hide) document.documentElement.classList.add(NEEDS_CLASS);
      else document.documentElement.classList.remove(NEEDS_CLASS);
    } catch (e) { }
  }

  /**
   * Put the caret in the chat box, and say whether that worked.
   *
   * The game side asks for this and waits for the answer before handing the
   * keyboard over. Answering "no box here" is the whole point: pressing enter
   * with nothing to type into used to raise focus anyway, which took the
   * keyboard and the mouse away with nothing on screen to give them back.
   */
  function focusInput(prefill) {
    if (document.documentElement.classList.contains(CHAT_GAME_MENU_CLASS)) { return false; }
    var el = input();
    if (!el) {
      window.thornswoodTyping = false;
      tell('typing-fail');
      return false;
    }
    window.thornswoodTyping = true;
    recall = null;
    drawChatTabs();
    drawChannel();
    openedAt = Date.now();
    lastKey = Date.now();
    unfade();
    try { el.focus(); } catch (e) { }
    /*
      What the / key opens with: a slash, typed into an empty box. The box is
      skymp's contentEditable span, whose text is React state fed by its input
      event, so it is typed the way skymp's own paste handler types, with
      insertText, which fires that event. Setting innerText would draw a slash
      React never heard of, and the line sent would be missing it.
    */
    if (prefill && !String(el.innerText || '').replace(/\s+/g, '')) {
      try { document.execCommand('insertText', false, String(prefill)); } catch (e) { }
    }
    tell('typing-on');
    startBeat();
    return true;
  }

  function blurInput() {
    var was = window.thornswoodTyping;
    window.thornswoodTyping = false;
    stopBeat();
    var el = input();
    if (el) { try { el.blur(); } catch (e) { } }
    try {
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
    } catch (e) { }
    if (was) {
      drawChatTabs();
      drawChannel();
      tell('typing-off');
      // Back on the newest line for whoever glances at the chat next.
      if (back) toNewest();
      // The box was open and is shut now, sent or not: start the clock. Not
      // on every call, because draw() calls this after each line as well.
      fadeLater();
    }
  }

  function setGameMenuOpen(open) {
    if (open) {
      document.documentElement.classList.add(CHAT_GAME_MENU_CLASS);
      if (window.thornswoodTyping) { blurInput(); }
    } else {
      document.documentElement.classList.remove(CHAT_GAME_MENU_CLASS);
    }
  }

  // Anything that reaches the document while you are not talking is a game key
  // that leaked in, so it is stopped before React sees it. Capture phase,
  // because the chat's own listener is on the input.
  //
  // A panel that is up is the exception: the keys are its own. Stopping the
  // key here, before it reaches a field, is why a journal title, the trade
  // boxes and the emote search would not take a single letter. The same stop
  // kept Escape and J from the panels that close themselves, because their
  // listeners sit on the bubble and this one is on the capture.
  //
  // Which panels those are used to be a list written here: the journal, the
  // trade and the party. The help, maneuver, board, ride, repair, treat and
  // merchant panels and the away prompt came after it and were never added,
  // so none of them heard Escape, and the board's boxes and the rent on K
  // took no letter (#1917). So nothing here names a panel now. Every page
  // that draws one hangs it on window as thornswoodSomething with an isOpen,
  // and each of those is asked, so a panel added later is asked too.
  // game/tests/test-1917-panel-keys.js holds every page that listens for a key or
  // has a box to that, and presses the keys with this file in the page. The
  // emote wheel and the ask prompt have no isOpen and are found by their id.
  function overlayWantsKeys() {
    try {
      var names = Object.keys(window);
      for (var i = 0; i < names.length; i++) {
        if (names[i].indexOf('thornswood') !== 0) { continue; }
        var panel = window[names[i]];
        if (panel && typeof panel.isOpen === 'function' && panel.isOpen()) { return true; }
      }
      var wheel = document.getElementById('thornswood-wheel');
      if (wheel && String(wheel.className).indexOf('gone') === -1) { return true; }
      var ask = document.getElementById('ts-ask');
      if (ask && ask.childNodes && ask.childNodes.length) { return true; }
    } catch (e) { }
    return false;
  }
  document.addEventListener('keydown', function (e) {
    if (window.thornswoodTyping) return;
    if (overlayWantsKeys()) return;
    e.stopPropagation();
  }, true);
  document.addEventListener('keypress', function (e) {
    if (window.thornswoodTyping) return;
    if (overlayWantsKeys()) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  /*
   * Capture phase, with the blur deferred.
   *
   * This was on the bubble phase, so that the chat's own enter handler had
   * already sent the line before the box closed. That is the right ordering
   * and the wrong mechanism: a handler on the input is free to call
   * stopPropagation, and the chat's does, so the event never bubbled back up
   * to the document and the box was never closed. Focus stayed claimed, and
   * with focus up the game gets no input at all, so the whole screen locks:
   *
   *     [front] focus claimed by chat (holding: chat)
   *     [front] chat state: widgets=yes box=yes typing=yes lines=1
   *
   * and nothing after it, forever.
   *
   * Capture runs from the document down to the target, so it happens before
   * anything on the input can stop it, and nothing can prevent it. Ordering is
   * kept by not blurring here: setTimeout(0) runs after the whole synchronous
   * dispatch, so the chat has already sent the line by the time the box shuts.
   */
  document.addEventListener('keydown', function (e) {
    if (!window.thornswoodTyping) return;
    var k = e.key;
    if (k === 'Escape' || e.keyCode === 27) { setTimeout(blurInput, 0); return; }
    // Reading back (#4420). Taken here so the box itself does nothing with
    // them; they are not a line's keys.
    if (k === 'PageUp' || e.keyCode === 33 || k === 'PageDown' || e.keyCode === 34) {
      e.preventDefault();
      readBack(k === 'PageUp' || e.keyCode === 33 ? -1 : 1);
      return;
    }
    // Earlier commands and the suggestions (#10369), kept from the box and
    // from the front's own listener on it, which would act on them as well.
    var up = k === 'ArrowUp' || e.keyCode === 38, down = k === 'ArrowDown' || e.keyCode === 40;
    if (!e.ctrlKey && !e.altKey && !e.metaKey &&
        (((up || down) && !e.shiftKey && earlier(up ? -1 : 1)) ||
         ((k === 'Tab' || e.keyCode === 9) && fillNext(e.shiftKey ? -1 : 1)))) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if ((k === 'Enter' || e.keyCode === 13) && !e.shiftKey) {
      // Not the one that opened the box. See the note on openedAt.
      if (Date.now() - openedAt < 400) { return; }
      setTimeout(function () {
        // The native chat can refuse a send, for example during its cooldown.
        // It clears the composer only when it consumes the line. Keep an
        // unsent draft ready for the person's next send or cancel.
        var el = input();
        if (!el || !String(el.innerText || '').replace(/\s+/g, '')) { blurInput(); }
      }, 0);
    }
  }, true);

  /*
   * And a way out that needs no key at all.
   *
   * Everything above assumes keystrokes reach this page. While the box is open
   * the game is starved of input by design, so if that assumption is ever
   * wrong the person is not inconvenienced, they are stuck: no movement, no
   * menus, no way to close what they opened.
   *
   * So the box gives itself up after a while of nobody typing into it. Twenty
   * seconds is far longer than any gap in the middle of writing a line and far
   * shorter than the time it takes to decide the game has crashed.
   */
  var IDLE_MS = 20000;
  var lastKey = 0;

  document.addEventListener('keydown', function () {
    if (window.thornswoodTyping) { lastKey = Date.now(); }
  }, true);

  setInterval(function () {
    if (!window.thornswoodTyping) { return; }
    if (!lastKey) { lastKey = Date.now(); return; }
    if (Date.now() - lastKey < IDLE_MS) { return; }
    tell('typing-idle');
    blurInput();
  }, 2000);

  // ---------------------------------------------------------------- chat ---
  var WIDGET = {
    type: 'chat',
    messages: [],
    placeholder: 'Say something',
    isInputHidden: false,
    // Must be a function. See note 4 at the top.
    send: function (text) {
      try {
        if (isSkillSpam(text)) { return; }
        remember(text);
        // typed is the one door that sends a line as typed; every other
        // caller is a key or a button and uses say (#2732).
        if (window.thornswoodNet && window.thornswoodNet.typed) {
          window.thornswoodNet.typed(text);
          return;
        }

        // thornswood-chat.js is fetched by the page and this widget is drawn
        // before it lands, so for the first second or two of a session there is
        // nothing to send through. Throwing the line away and saying so was the
        // wrong answer to that: whoever typed it has to type it again, and the
        // reason given, not connected, is not even true. Held instead, and sent
        // the moment the socket file is in, with when it was typed, so the
        // chat's limit on how long a line may wait counts from then (#4884).
        held.push({ text: String(text), at: Date.now() });
        while (held.length > 20) held.shift();
        drain();
      } catch (e) {
        try { console.log('[bridge] send threw: ' + e); } catch (e2) { }
      }
    }
  };

  function widgets() {
    return window.skyrimPlatform && window.skyrimPlatform.widgets;
  }

  // Lines typed before the chat's own script finished loading.
  var held = [];
  var draining = null;

  function drain() {
    if (!held.length) {
      if (draining) { clearInterval(draining); draining = null; }
      return;
    }
    if (window.thornswoodNet && window.thornswoodNet.typed) {
      while (held.length) { var h = held.shift(); window.thornswoodNet.typed(h.text, { since: h.at }); }
      if (draining) { clearInterval(draining); draining = null; }
      return;
    }
    if (!draining) { draining = setInterval(drain, 400); }
  }

  // A message is a list of coloured runs rather than a string, and every run
  // needs a type array: the renderer calls .join on it and .includes on it, so
  // leaving it out is a crash rather than a default.
  // tone names the line's colour in Settings, for a run whose colour can be picked.
  function run(text, color, type, tone) {
    return {
      text: String(text),
      color: color || '#e8e3d8',
      opacity: 1,
      type: type || [],
      tone: tone || ''
    };
  }

  /**
   * Hide the non-rp filter.
   *
   * Not a setting anybody here wants. This whole server is the roleplay, so a
   * tick box that hides half of it is a way to miss messages by accident.
   *
   * Done in the page rather than in the front's own source because the front is
   * a built bundle: an edit there is undone by the next rebuild, and the markup
   * is stable (ChatCheckbox renders an input carrying the id, then a label for
   * it, inside a promoted-checkbox div).
   */
  function hideNonRp() {
    try {
      var box = document.getElementById('nonrp');
      if (!box) return;
      var host = box.parentNode;
      if (host && host.style) host.style.display = 'none';
    } catch (e) { }
  }

  // Everything under the input goes.
  //
  // The last attempt hid one div and assumed the dice were inside it. They are
  // not. Read out of build.js, the render is:
  //
  //     <div className="chat-main">
  //       <ResizableBox id="handle" className="list"> ... </ResizableBox>
  //       <div/>                                   (a spacer)
  //       <div className="input">
  //         <div className="chat-input"> <span id="chatInput"/> </div>
  //         <div className="chat-checkboxes">
  //           <ChatCheckbox id='nonrp'/>
  //           <ChatCheckbox id='settings'/>
  //           <ChatCheckbox id='moveChat'/>
  //           <span className="chat-message-limit shout-limit"/>   0/100
  //           <span className="chat-message-limit"/>               0/2000
  //         </div>
  //       </div>
  //       {isInputHidden ? null : <Dices/>}       <- a SIBLING of .input
  //     </div>
  //
  // So the pouch and its coin were never covered by the old rule, which is why
  // they were still there while the tick boxes went. Dices renders
  // .chat-dices, and each icon inside it carries the class 'dice'.
  //
  // Hidden here rather than in the front's own source because the front is a
  // built bundle: an edit there is undone by the next rebuild.
  var HIDE = [
    '#chat .chat-checkboxes',
    '#chat .chat-dices',
    '#chat .dice',
    '#chat .chat-corner',
    '#nonrp', 'label[for="nonrp"]'
  ];

  // A length of the drawing's 1280 by 720 stage, and a size for words, which
  // never go under 12 pixels.
  function P(n) { return 'calc(' + n + ' * var(--p))'; }
  function TEXT(n) { return 'max(12px,calc(' + n + ' * var(--p)))'; }

  var css = document.createElement('style');
  css.id = 'thornswood-chat-trim';
  css.textContent = [
    HIDE.join(',') + '{display:none !important}',

    // The approved drawing, chat.html: --p is one pixel of its 1280 by 720.
    '#chat{--p:min(calc(100vw / 1280),calc(100vh / 720))}',
    '#chat .chat-main{width:' + P(440) + ' !important;font:400 ' + TEXT(13) + '/1.45 "Segoe UI",sans-serif;' +
      'text-shadow:0 1px 2px #000,0 0 4px #000}',
    '#chat .chat-main>.list{height:' + P(200) + ' !important}',
    // The oldest line sits at the bottom until there are enough to fill it.
    '#chat .chat-list{display:flex;flex-direction:column;font-size:' + TEXT(13) + ' !important}',
    '#chat .chat-list>.msg{flex:none;margin:0 !important;font-weight:400;letter-spacing:0;color:#efe4cc;' +
      'text-shadow:0 1px 2px #000,0 0 4px #000}',
    '#chat .chat-list>.msg:first-child{margin-top:auto !important}',
    '#chat .ts-waiting{border:1px solid rgba(233,209,155,.45);border-radius:3px;padding:0 5px;margin-left:6px;font-size:' + TEXT(12) + '}',

    '#tw-chat-tabs{display:flex;gap:2px;position:absolute;bottom:100%;left:0;margin-bottom:' + P(4) + ';z-index:1}',
    '#tw-chat-tabs button{border:0;margin:0;background:rgba(0,0,0,.35);color:rgba(239,228,204,.8);' +
      'font:' + TEXT(12) + '/1.45 "Segoe UI",sans-serif;padding:1px 8px;border-radius:3px;white-space:nowrap}',
    '#tw-chat-tabs button[aria-selected=true]{color:#1b1408;background:#e9d19b;text-shadow:none}',
    '#tw-chat-tabs button[data-kind=faction][aria-selected=true]{background:#c7a3e6}',
    '#tw-chat-tabs button[data-kind=business][aria-selected=true]{background:#e8b46a}',
    '#tw-chat-tabs button[data-kind=staff][aria-selected=true]{background:#e9a27a}',
    '#tw-chat-tabs[hidden],#tw-chat-channel[hidden],#tw-chat-ways[hidden],#tw-chat-suggest[hidden]{display:none!important}',

    // The line you type on: what it is said as on the left, then the words.
    '#chat .chat-main>.input{margin-top:' + P(4) + ';border-bottom:1px solid rgba(239,228,204,.45)}',
    'html:not(.' + TYPING_CLASS + ') #chat .chat-main>.input{visibility:hidden}',
    '#chat .chat-input{min-height:0 !important}',
    '#chat #chatInput{font:400 ' + TEXT(13) + '/1.45 "Segoe UI",sans-serif;color:#f6e9c8;letter-spacing:0;width:100%;' +
      'min-height:0;padding:' + P(3) + ' 0 ' + P(3) + ' calc(var(--channel,0px) + ' + P(6) + ')}',
    '#chat #chatInput:empty:before{color:rgba(239,228,204,.55)}',
    '#tw-chat-channel{position:absolute;left:0;bottom:' + P(4) + ';border:0;margin:0;z-index:2;color:#1b1408;background:#e9d19b;' +
      'font:' + TEXT(12) + '/1.45 "Segoe UI",sans-serif;border-radius:3px;padding:0 ' + P(6) + ';white-space:nowrap;text-shadow:none}',
    '#tw-chat-channel[data-way=w]{background:#9ec7f2}',
    '#tw-chat-channel[data-way=s],#tw-chat-channel[data-way=hush]{background:#edad38}',
    '#tw-chat-channel[data-way=ooc]{background:#cfc6b0}',
    '#tw-chat-channel[data-way=p]{background:#9fcf92}',
    '#tw-chat-channel[data-way=cmd]{background:#b9b3a6}',
    '#tw-chat-channel[data-way=me],#tw-chat-channel[data-way=do]{background:#e6cf9a}',
    '#tw-chat-channel[data-way=faction]{background:#c7a3e6}',
    '#tw-chat-channel[data-way=business]{background:#e8b46a}',
    '#tw-chat-ways,#tw-chat-suggest{position:absolute;left:0;bottom:calc(' + TEXT(13) + ' * 1.45 + ' + P(14) + ');z-index:5;padding:4px;' +
      'min-width:' + P(190) + ';background:rgba(11,10,8,.95);border:1px solid rgba(198,170,109,.45);border-radius:6px}',
    '#tw-chat-suggest{box-sizing:border-box;width:100%;max-height:' + P(200) + ';overflow-y:auto}',
    '#tw-chat-ways button,#tw-chat-suggest button{display:flex;width:100%;gap:10px;justify-content:space-between;margin:0;background:none;border:0;' +
      'color:#efe4cc;padding:3px 8px;border-radius:4px;font:' + TEXT(12) + '/1.45 "Segoe UI",sans-serif;text-align:left}',
    '#tw-chat-ways button:hover,#tw-chat-ways button:focus,#tw-chat-suggest button:hover,#tw-chat-suggest [aria-selected=true]{background:rgba(198,170,109,.22);outline:0}',
    '#tw-chat-ways i,#tw-chat-suggest i{font-style:normal;color:#b9b3a6}',
    '#tw-chat-suggest i{text-align:right}',

    // The chat fading after its last line, and coming straight back. Fading
    // out slowly and in at once, and hidden outright once it is out, so a
    // faded chat costs the compositor nothing. See fadeLater.
    '#chat{transition:opacity .25s ease}',
    'html.' + FADE_CLASS + ' #chat{opacity:0 !important;visibility:hidden !important;' +
      'transition:opacity .8s ease,visibility 0s linear .8s !important}',
    'html.' + CHAT_GAME_MENU_CLASS + ' #chat{display:none !important}',

    // The needs bars, when the Settings panel says not to draw them.
    'html.' + NEEDS_CLASS + ' #ts-hud{display:none !important}',

    // Up off the bars.
    //
    // The front puts the chat at bottom:30px, which is underneath SkyHUD's
    // health, stamina and magicka. The drawing's place clears them and still
    // leaves the chat in the corner where people look for it.
    '#chat{bottom:' + P(120) + ' !important;left:' + P(17) + ' !important}',

    // And see through.
    //
    // The input is a black slab at 75% by default, which is most of what is
    // on screen while you are standing still. Every message already carries a
    // heavy text shadow, so the words hold up against snow without anything
    // behind them.
    '#chat .chat-input{background-color:transparent !important;' +
      'border-radius:0 !important;box-shadow:none !important}',

    // The server's name on a line the server wrote (#4240), framed and
    // shaded. thornswood-chat.js puts this class only on lines that came
    // from the service itself, and no text a person types can draw a frame,
    // so a character named Thornswood cannot write a line that looks like
    // a notice or a roll.
    '#chat .ts-server{border:1px solid #c6aa6d;border-radius:3px;' +
      'background-color:rgba(198,170,109,.22);padding:0 4px;font-weight:bold}',

    // The resize arrow, top right of the message list. It drags the box
    // bigger, which is a thing nobody asked for and a thing that puts a
    // cursor on screen in the middle of playing.
    '#chat .chat-corner,#chat .react-resizable-handle{display:none !important}',

    /* No scrollbar: reading back is on keys (#4420).
     *
     * The message list, the front's .chat-list, is a window onto the last
     * linesKept() lines and follows the newest one. A scrollbar on it is a
     * control that only works with a mouse, and this page draws no pointer,
     * so the bar stays hidden. With the box open, Page Up and Page Down move
     * the list back and forward a box at a time (see readBack), and shutting
     * the box puts it on the newest line again. Lines past linesKept()
     * are gone.
     *
     * No scroll anchoring on the list: the browser's own would move the
     * view when a line drops off the top, and readBack keeps the view on
     * the line being read itself. */
    '#chat .chat-list{overflow-anchor:none !important}',
    '#chat ::-webkit-scrollbar{width:0 !important;height:0 !important;display:none !important}',

    // While the list is back from the newest line, it says so and names the
    // key that goes forward, at its bottom edge over the last line shown.
    '#chat .chat-main>.list{position:relative}',
    'html.' + BACK_CLASS + ' #chat .chat-main>.list::after{content:"Page Down for newer lines";' +
      'position:absolute;right:8px;bottom:0;padding:0 6px;font-size:' + TEXT(12) + ';color:#c6aa6d;' +
      'background-color:rgba(0,0,0,.55);border-radius:3px;pointer-events:none}',

    /* And no mouse cursor anywhere on this page.
     *
     * The browser draws its own pointer over the game, and because the chat
     * input is text it draws an I-beam: a blinking bar sitting in the middle
     * of the floor with nothing to do with the game. The game draws whatever
     * pointer it wants when it wants one. This page never needs to draw one,
     * because everything it offers has a key. */
    'html,body,#chat,#chat *{cursor:none !important}'
  ].join('\n');
  (document.head || document.documentElement).appendChild(css);

  // Hidden by the sheet above, and the sheet kept in the page.
  //
  // This used to take the nodes out of the document as well, from a
  // MutationObserver on the whole document with subtree set, so every change
  // anywhere in the page ran it: each line of chat, and every other overlay
  // that redraws, such as the party strip, which thornswood-party.js rewrites
  // every 200 ms while you are in a party. Each run was six querySelectorAll
  // over the whole document, and each node it pulled out from under React was
  // one more change that ran it again. To Do List entry 270: "This is the code
  // between the person and every frame of the game".
  //
  // The removal was there in case this file's <style> did not outlive
  // whatever style-loader does with the bundle's own. Read out of the fork
  // (skymp5-front's webpack.config.ts and its chat styles): style-loader runs
  // with its defaults, which append the bundle's sheets to <head> and take
  // away only the ones they added, and none of the front's display rules for
  // these elements is !important, so the rules above hold for as long as this
  // <style> is in the page. That is the one thing watched now: the children
  // of <head>, with no subtree, which change when a sheet or an overlay's
  // script goes in, a handful of times a session. If this one has gone it
  // goes straight back; otherwise the cost is one property read, and a change
  // anywhere else in the page runs nothing. The front's nodes stay where
  // React put them.
  function keepSheet() {
    try {
      if (!css.parentNode && document.head) { document.head.appendChild(css); }
    } catch (e) { }
  }

  try {
    if (document.head) {
      new MutationObserver(keepSheet).observe(document.head, { childList: true });
    }
  } catch (e) { }

  var shown = false;
  var tries = 0;

  function make(tag, id, host) {
    var el = document.getElementById(id);
    if (!el || el.parentNode !== host) {
      el = document.createElement(tag);
      el.id = id;
      host.appendChild(el);
    }
    return el;
  }
  function backToLine() { if (window.thornswoodTyping && input()) input().focus(); }

  // Tabs choose which kept lines are shown. They never change where a line
  // that is typed goes: the label beside it says that.
  function drawChatTabs() {
    if (!document.querySelector) return;
    var host = document.querySelector('#chat .chat-main');
    if (!host) return;
    var bar = make('div', 'tw-chat-tabs', host), list = chatTabs();
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Chat history');
    if (!list.some(function (t) { return t[0] === currentChatTab; })) {
      currentChatTab = 'all';
      window.chatMessages = visibleChatMessages();
      draw();
    }
    var sig = JSON.stringify(list);
    if (bar.getAttribute('data-tabs') !== sig) {
      bar.setAttribute('data-tabs', sig);
      bar.textContent = '';
      list.forEach(function (entry) {
        var button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'tab');
        button.setAttribute('data-chat-tab', entry[0]);
        button.setAttribute('data-kind', entry[2]);
        button.textContent = entry[1];
        button.onclick = function () {
          currentChatTab = entry[0];
          window.chatMessages = visibleChatMessages();
          markBack(false);
          draw();
          backToLine();
        };
        bar.appendChild(button);
      });
    }
    bar.hidden = !window.thornswoodTyping;
    Array.prototype.forEach.call(bar.children || [], function (button) {
      button.setAttribute('aria-selected', String(button.getAttribute('data-chat-tab') === currentChatTab));
    });
  }

  /*
    WHAT THE LINE IN THE BOX IS SAID AS (R65). A label on its left that reads
    how the line starts, so nobody sends a whisper as a shout, and a list to
    choose from that writes the start for them. The metres are the reaches the
    voice service keeps (SPEECH, WHISPER and SHOUT in voice/headlines.js).
  */
  var WAYS = [
    ['w', /^\/(w|whisper)(\s|$)/i, 'Whisper', '14 m', '/w '],
    ['s', /^\/(s|shout|y|yell)(\s|$)/i, 'Shout', '171 m', '/s '],
    ['me', /^\/me(\s|$)/i, 'Me', '57 m', '/me '],
    ['do', /^\/do(\s|$)/i, 'Do', '57 m', '/do '],
    ['ooc', /^\/(ooc|o)(\s|$)/i, 'OOC', '57 m', '/ooc '],
    ['roll', /^\/(roll|r)(\s|$)/i, 'Roll', '57 m', '/roll '],
    ['p', /^\/p(\s|$)/i, 'Party', '', '/p ']
  ];
  var SAY = ['say', null, 'Say', '57 m', ''];
  // The party, only while in one, and each faction and business by its name.
  function chatWays() {
    var view = window.thornswoodSocialView, all = chatGroups();
    var ways = [SAY].concat(WAYS.filter(function (w) { return w[0] !== 'p' || (view && view.party); }));
    return ways.concat(all.map(function (g) {
      var letter = g.kind === 'faction' ? '/f ' : '/b ';
      var alone = all.filter(function (x) { return x.kind === g.kind; }).length === 1;
      return [g.kind, null, g.name, '', alone ? letter : letter + g.name + ' '];
    }));
  }
  function wayOf(text) {
    if (text.charAt(0) !== '/') return SAY;
    for (var i = 0; i < WAYS.length; i++) { if (WAYS[i][1].test(text)) return WAYS[i]; }
    var group = /^\/([fb])(\s|$)/i.exec(text);
    if (group) {
      var kind = group[1].toLowerCase() === 'f' ? 'faction' : 'business';
      var of = chatWays().filter(function (w) { return w[0] === kind; });
      var named = of.filter(function (w) { return text.toLowerCase().indexOf(w[4].toLowerCase().trim()) === 0; })
        .sort(function (a, b) { return b[4].length - a[4].length; })[0];
      return named || [kind, null, kind === 'faction' ? 'Faction' : 'Business', '', ''];
    }
    return ['cmd', null, 'Command', '', ''];
  }
  function typed() { var el = input(); return el ? String(el.innerText || '').replace(/^\s+/, '') : ''; }

  var hushTimer = null;
  function drawChannel() {
    if (!document.querySelector) return;
    var root = document.documentElement;
    if (window.thornswoodTyping) root.classList.add(TYPING_CLASS); else root.classList.remove(TYPING_CLASS);
    var host = document.querySelector('#chat .chat-main');
    if (!host) return;
    var label = make('button', 'tw-chat-channel', host), ways = make('div', 'tw-chat-ways', host);
    if (!label.onclick) {
      label.type = 'button';
      label.setAttribute('aria-haspopup', 'true');
      // The line keeps the caret: a press here is not a move of the focus.
      label.onmousedown = ways.onmousedown = function (e) { e.preventDefault(); };
      label.onclick = function () { ways.hidden = !ways.hidden; if (!ways.hidden) drawWays(ways); drawSuggest(); backToLine(); };
      ways.setAttribute('role', 'menu');
      ways.hidden = true;
    }
    label.hidden = !window.thornswoodTyping;
    if (label.hidden) ways.hidden = true;
    var net = chatNet(), left = net && net.silenced ? Math.ceil(net.silenced() / 1000) : 0;
    var way = wayOf(typed());
    label.setAttribute('data-way', left ? 'hush' : way[0]);
    label.textContent = left ? 'Silenced: ' + Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2) + ' left'
      : way[2] + (way[3] ? ' \u00b7 ' + way[3] : '');
    host.style.setProperty('--channel', (label.offsetWidth || 0) + 'px');
    // Counts down while it is being looked at, and only then.
    var counting = !!left && !label.hidden;
    if (counting && !hushTimer) hushTimer = setInterval(drawChannel, 1000);
    if (!counting && hushTimer) { clearInterval(hushTimer); hushTimer = null; }
    drawSuggest();
  }

  function drawWays(ways) {
    ways.textContent = '';
    chatWays().forEach(function (way) {
      var button = document.createElement('button'), name = document.createElement('span'), how = document.createElement('i');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      name.textContent = way[2];
      how.textContent = (way[4].trim() || 'plain line') + (way[3] ? ' \u00b7 ' + way[3] : '');
      button.appendChild(name);
      button.appendChild(how);
      button.onclick = function () { ways.hidden = true; startWith(way); };
      ways.appendChild(button);
    });
  }

  // The same words, said another way.
  function startWith(way) {
    var was = typed();
    setLine(way[4] + was.slice(startOf(was).length));
  }
  // Typed over the whole line with insertText, for the reason focusInput
  // gives: React keeps the text.
  function setLine(line) {
    var el = input();
    if (!el) return;
    el.focus();
    var range = document.createRange();
    range.selectNodeContents(el);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand(line ? 'insertText' : 'delete', false, line);
    drawChannel();
  }
  // How a typed line starts: its command, and the group it names.
  function startOf(text) {
    var way = wayOf(text), lead = way[4];
    if (lead && text.toLowerCase().indexOf(lead.toLowerCase()) === 0) return text.slice(0, lead.length);
    var word = /^\/\S*\s*/.exec(text);
    return word ? word[0] : '';
  }

  /*
    THE COMMANDS TYPED BEFORE (Patrick, 23 December, #10369), on the up and
    down arrows, newest first, for as long as this page is up. Commands alone:
    what somebody said is on the list above the box. recall is where the
    arrows are, with the line that was in the box when they started.
  */
  var KEPT_COMMANDS = 100;
  var sentCommands = [], recall = null;
  function remember(text) {
    var line = String(text).trim();
    if (line.charAt(0) !== '/' || line === sentCommands[sentCommands.length - 1]) return;
    sentCommands.push(line);
    if (sentCommands.length > KEPT_COMMANDS) sentCommands.shift();
  }
  // True when the key was an arrow for this, not one that moves the caret
  // through a line of several rows.
  function earlier(step) {
    var now = typed();
    if (/\n/.test(now.trim())) return false;
    // A line changed since the last arrow is a new line, so start again.
    if (!recall || recall.line !== now.trim()) recall = { at: sentCommands.length, draft: now };
    var at = recall.at + step;
    if (at < 0 || at > sentCommands.length) return true;
    recall.at = at;
    var line = at === sentCommands.length ? recall.draft : sentCommands[at];
    recall.line = line.trim();
    setLine(line);
    return true;
  }

  /*
    THE COMMANDS SUGGESTED WHILE ONE IS TYPED (#10369). window.thornswoodCommands
    is what this person can type, from the server (social.ts, commandsScript).
    Until the command has its first space the list is the commands that start
    that way, and Tab, or a press, fills one in; Tab again is the next. After
    it, the list is how that command is used.
  */
  var filled = null;
  function commandRows() { return Array.isArray(window.thornswoodCommands) ? window.thornswoodCommands : []; }
  function startingWith(start) {
    var seen = {};
    return commandRows().filter(function (row) {
      if (seen[row.word] || row.word.indexOf(start) !== 0) return false;
      return (seen[row.word] = true);
    });
  }
  function formsOf(word) { return commandRows().filter(function (row) { return row.word === word; }); }
  // start is what Tab goes on through; without it the command is chosen.
  function fill(word, start) {
    filled = start ? { start: start, word: word } : null;
    // A space after it when there is something to add.
    setLine(word + (formsOf(word).some(function (row) { return row.syntax !== word; }) ? ' ' : ''));
  }
  // What Tab goes through: the commands that start as the line does, or did
  // before Tab filled one in.
  function suggested() {
    var line = typed().toLowerCase(), again = filled && line.trim() === filled.word;
    if (!again) filled = null;
    var start = again ? filled.start : line.replace(/\n$/, '');
    if (!/^\/\S*$/.test(start)) return null;
    var words = startingWith(start).map(function (row) { return row.word; });
    return { start: start, words: words, at: again ? words.indexOf(filled.word) : -1 };
  }
  function fillNext(step) {
    var now = suggested();
    if (!now || !now.words.length) return typed().charAt(0) === '/';
    var n = now.words.length;
    fill(now.words[now.at < 0 ? (step > 0 ? 0 : n - 1) : (now.at + step + n) % n], now.start);
    return true;
  }
  function drawSuggest() {
    var host = document.querySelector('#chat .chat-main'), ways = document.getElementById('tw-chat-ways');
    var box = make('div', 'tw-chat-suggest', host), now = suggested();
    if (!box.onmousedown) {
      box.onmousedown = function (e) { e.preventDefault(); };
      box.setAttribute('role', 'listbox');
      box.setAttribute('aria-label', 'Commands');
    }
    var picking = now && now.words.length > 1;
    var rows = picking ? startingWith(now.start)
      : formsOf(now ? now.words[0] : (/^\/\S+/.exec(typed().toLowerCase()) || [''])[0]);
    box.hidden = !window.thornswoodTyping || !ways.hidden || !rows.length;
    if (box.hidden) return;
    var sig = JSON.stringify([picking, rows]);
    if (box.getAttribute('data-rows') !== sig) {
      box.setAttribute('data-rows', sig);
      box.textContent = '';
      rows.forEach(function (row) {
        var button = document.createElement('button'), name = document.createElement('span'), what = document.createElement('i');
        button.type = 'button';
        button.setAttribute('role', 'option');
        name.textContent = picking ? row.word : row.syntax;
        what.textContent = row.text;
        button.appendChild(name);
        button.appendChild(what);
        // One with words after it already is left as it is.
        button.onclick = function () { if (/\S\s+\S/.test(typed())) backToLine(); else fill(row.word); };
        box.appendChild(button);
      });
      box.scrollTop = 0;
    }
    Array.prototype.forEach.call(box.children, function (button, i) {
      var on = !!picking && i === now.at;
      button.setAttribute('aria-selected', String(on));
      if (on) button.scrollIntoView({ block: 'nearest' });
    });
  }

  document.addEventListener('input', function (e) {
    if (e.target === input()) drawChannel();
  }, true);

  function draw() {
    var w = widgets();
    if (!w) return false;
    // A new array every time on purpose: the front decides whether to redraw
    // by identity, so pushing the same array back changes nothing on screen.
    w.set([WIDGET]);
    setTimeout(function () {
      hideNonRp();
      keepSheet();
      if (window.thornswoodTyping) { drawChatTabs(); drawChannel(); }
      else blurInput();
    }, 0);
    return true;
  }

  window.thornswoodChat = {
    line: run,
    focusInput: focusInput,
    blurInput: blurInput,
    setGameMenuOpen: setGameMenuOpen,

    /*
      Settings changed something the chat or the needs bars go by (#3126):
      thornswood-front.js has put the new values on window.THORNSWOOD, and
      they take effect now, on the lines already here too. The clock starts
      again on the new number, unless the box is open, which stops it.

      takes is what Settings draws a row for.
    */
    takes: ['show', 'fade', 'times', 'lines', 'ooc', 'groups', 'staff', 'colours'],
    settings: function () {
      applyNeedsBars();
      while (allChatMessages.length > linesKept()) allChatMessages.shift();
      window.chatMessages = visibleChatMessages();
      if (shown) draw();
      if (shown && !window.thornswoodTyping) { fadeLater(); }
    },

    /**
     * Put the chat on screen, retrying until the front is ready for it.
     *
     * window.skyrimPlatform.widgets is built by the front's own index.js, which
     * is a two and a half megabyte deferred bundle. Asking before that has run
     * used to fail silently and never be asked again, which looks exactly like
     * a chat that was never installed.
     */
    show: function () {
      applyNeedsBars();
      if (shown) { return draw(); }
      if (draw()) {
        shown = true;
        // An empty box with nothing said yet goes the same way as a line.
        fadeLater();
        // The game side waits for this before it will hand over the keyboard
        // on the first press. After it, enter is immediate.
        tell('chat is up');
        return true;
      }
      if (tries++ > 60) {
        if (tries === 61) tell('the front never built its widget list, so there is no chat box');
        return false;
      }
      setTimeout(window.thornswoodChat.show, 500);
      return false;
    },

    hide: function () {
      var w = widgets();
      if (!w) return false;
      w.set([]);
      return true;
    },

    /**
     * Add one message. Takes either a plain string or a list of runs, so the
     * game side can send something coloured without knowing the shape.
     */
    add: function (parts, category, group) {
      var text;
      if (typeof parts === 'string') {
        text = [run(parts)];
      } else if (Array.isArray(parts)) {
        text = parts.map(function (p) {
          return typeof p === 'string' ? run(p) : run(p.text, p.color, p.type, p.tone);
        });
      } else {
        return false;
      }

      // Read back from the newest line, the view stays on what is being
      // read: the height of the lines that drop off the top comes off it.
      var list = back ? chatList() : null;
      var over = Math.max(0, allChatMessages.length + 1 - linesKept());
      var drop = allChatMessages.slice(0, over).filter(isVisible).length;
      var up = list && drop > 0 ? dropHeight(list, drop) : 0;
      var line = {
        category: category || 'plain',
        group: group || '',
        opacity: 1,
        at: Date.now(),
        text: text
      };
      allChatMessages.push(line);
      allChatMessages.splice(0, over);
      window.chatMessages = visibleChatMessages();
      draw();
      if (list) {
        list.scrollTop = Math.max(0, list.scrollTop - up);
        markBack(lastTop(list) - list.scrollTop > 1);
      }
      // A line Settings keeps out of the box does not bring the box up.
      if (!chosenIn(line, 'all')) return true;
      // Back on screen for a new line, whoever sent it, and the clock starts
      // again. While the box is open it stays up and blurInput starts the
      // clock when it shuts.
      if (window.thornswoodTyping) unfade(); else fadeLater();
      // On the newest line the list follows; read back it stays (#4420).
      try { window.needToScroll = !back; } catch (e) { }
      if (!back && window.scrollToLastMessage) window.scrollToLastMessage();
      return true;
    },

    /**
     * The lines waiting for the connection, each a list of runs, in the order
     * they will go. The whole list each time, so a line that went is not on it.
     */
    waiting: function (rows) {
      waitingRows = (rows || []).map(function (parts) {
        return {
          category: 'waiting',
          opacity: .55,
          text: parts.map(function (p) { return run(p.text, p.color, p.type, p.tone); })
            .concat(run('waiting', '#efe4cc', ['ts-waiting']))
        };
      });
      window.chatMessages = visibleChatMessages();
      draw();
      if (waitingRows.length) {
        if (window.thornswoodTyping) unfade(); else fadeLater();
        if (!back && window.scrollToLastMessage) window.scrollToLastMessage();
      }
    },

    clear: function () {
      allChatMessages.length = 0;
      waitingRows = [];
      currentChatTab = 'all';
      window.chatMessages = [];
      draw();
      markBack(false);
    },

    /** What the game side asks for when something looks wrong. */
    state: function () {
      var el = input();
      tell('chat state: widgets=' + (widgets() ? 'yes' : 'no') +
           ' box=' + (el ? 'yes' : 'no') +
           ' typing=' + (window.thornswoodTyping ? 'yes' : 'no') +
           ' lines=' + window.chatMessages.length);
    }
  };

  // The overlay composites over the game, so anything behind the widgets has
  // to be genuinely transparent. The front's stylesheet assumes a window.
  function clear() {
    try {
      document.documentElement.style.background = 'transparent';
      if (document.body) document.body.style.background = 'transparent';
    } catch (e) { }
  }
  clear();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', clear);
  }

  // ----------------------------------------------------------- page speed --
  /*
    HOW FAST THIS PAGE IS (#9081), measured here because the page is the one
    place that can see it. Every panel (chat, K, P, J, the wheel, Settings)
    is drawn by this one page, and a page that is busy draws nothing and
    answers no click until it is done, which looks like lag from the game.

    Nothing runs on every frame for it. The browser's PerformanceObserver
    hands over each long task, a stretch of 50 ms or more in which the page
    did nothing else, as it ends, and the load timings are read once. Every
    30 seconds the counts go to the front as 'page:speed {json}', and the
    front writes them into its log beside the ping, so the session log the
    launcher sends carries both. The Settings panel's Connection tab reads
    window.thornswoodPageSpeed.

      longTasks   long tasks in the last report's seconds, null when this
                  browser cannot observe them
      longestMs   the longest of them; blockedMs, all of them added up
      loadMs      from the page's start to its load event; readyMs, to its
                  DOMContentLoaded
      heapMb      the page's script memory, when the browser says it
  */
  var SPEED_EVERY_MS = 30000;
  var speed = window.thornswoodPageSpeed = {
    longTasks: null, longestMs: 0, blockedMs: 0, seconds: 0,
    loadMs: null, readyMs: null, heapMb: null, at: 0
  };
  var since = Date.now();
  var longNow = { n: 0, longest: 0, blocked: 0 };
  var longSeen = false;
  var types = (window.PerformanceObserver && PerformanceObserver.supportedEntryTypes) || [];
  if (types.indexOf('longtask') >= 0) {
    new PerformanceObserver(function (list) {
      var entries = list.getEntries();
      for (var e = 0; e < entries.length; e++) {
        var ms = Math.round(entries[e].duration);
        longNow.n++;
        longNow.blocked += ms;
        if (ms > longNow.longest) { longNow.longest = ms; }
      }
    }).observe({ type: 'longtask', buffered: true });
    longSeen = true;
  }

  function loadTimes() {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav) {
      if (nav.loadEventEnd > 0) { speed.loadMs = Math.round(nav.loadEventEnd); }
      if (nav.domContentLoadedEventEnd > 0) { speed.readyMs = Math.round(nav.domContentLoadedEventEnd); }
      return;
    }
    var t = performance.timing;
    if (t && t.navigationStart) {
      if (t.loadEventEnd > 0) { speed.loadMs = t.loadEventEnd - t.navigationStart; }
      if (t.domContentLoadedEventEnd > 0) { speed.readyMs = t.domContentLoadedEventEnd - t.navigationStart; }
    }
  }

  function speedReport() {
    var now = Date.now();
    loadTimes();
    speed.longTasks = longSeen ? longNow.n : null;
    speed.longestMs = longNow.longest;
    speed.blockedMs = longNow.blocked;
    speed.seconds = Math.round((now - since) / 1000);
    speed.at = now;
    var mem = performance.memory;
    speed.heapMb = mem && mem.usedJSHeapSize > 0 ? Math.round(mem.usedJSHeapSize / 1048576) : null;
    longNow = { n: 0, longest: 0, blocked: 0 };
    since = now;
    tell('page:speed ' + JSON.stringify({
      longTasks: speed.longTasks, longestMs: speed.longestMs, blockedMs: speed.blockedMs,
      seconds: speed.seconds, loadMs: speed.loadMs, readyMs: speed.readyMs, heapMb: speed.heapMb
    }));
  }
  setInterval(speedReport, SPEED_EVERY_MS);

  tell('bridge is up');
  // The bridge starts in the head. The body and deferred bundle can be
  // used only after the document has finished parsing.
  function pageReady() { tell('world page ready'); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pageReady);
  else pageReady();
})();
