'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  CHOOSING ONE THING OUT OF MANY. The game's page does not reliably draw a
  browser's own drop-down list, so these draw their own under the button:

    K.pickList(label, list, on, pick)      a button with what is picked on it; list is [[key, words], ...]
    K.finder(label, spec)                  a box to type in, with what the server found under it:
        words    what is picked now
        ask      function (text): ask the server; the page hands the answer to K.found
        pick     function ({ id, name })
        clear    keep the box empty after a pick, for "Add an item"
    K.found({ q, rows: [{ id, name }] })   what the server found for the box being typed in
    K.toggle(label, on, run)               a switch
    K.top(part, ...)                       a page's first line: K.line with room under it

  While a list is open the page under it is not drawn again; it catches up when
  the list shuts.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;
  var openList = null;   // { box, list, finder, fill }
  var ASK_MS = 250, FILTER_OVER = 12;

  function shut() {
    if (!openList) return;
    var was = openList;
    openList = null;
    was.list.remove();
    if (was.done) was.done();
    K.draw();
  }
  function drop(box, done) {
    if (openList) shut();
    var list = el('div', 'choice-list');
    list.setAttribute('role', 'listbox');
    box.appendChild(list);
    openList = {box: box, list: list, done: done};
    return list;
  }
  function choice(list, words, on, run) {
    var b = el('button', on ? 'on' : '', words);
    b.setAttribute('role', 'option'); b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.onclick = function () { shut(); run(); };
    list.appendChild(b);
  }

  function pickList(label, rows, on, pick) {
    var box = el('span', 'choice'), now = rows.filter(function (r) { return r[0] === on; })[0];
    var b = el('button', 'choice-now', now ? now[1] : label);
    b.setAttribute('aria-label', label); b.setAttribute('aria-haspopup', 'listbox');
    b.onclick = function () {
      if (openList && openList.box === box) { shut(); return; }
      var list = drop(box), filter = null;
      function fill() {
        Array.from(list.querySelectorAll('button')).forEach(function (x) { x.remove(); });
        var q = filter ? filter.value.trim().toLowerCase() : '';
        rows.forEach(function (r) {
          if (!q || r[1].toLowerCase().indexOf(q) >= 0) choice(list, r[1], r[0] === on, function () { if (r[0] !== on) pick(r[0]); });
        });
      }
      if (rows.length > FILTER_OVER) {
        filter = el('input'); filter.type = 'search'; filter.placeholder = 'Find'; filter.setAttribute('aria-label', 'Find in ' + label);
        filter.oninput = fill;
        list.appendChild(filter);
      }
      fill();
      if (filter) filter.focus();
    };
    box.appendChild(b);
    return box;
  }

  function finder(label, spec) {
    var box = el('span', 'choice'), input = el('input', 'find'), wait = 0;
    input.type = 'text'; input.value = spec.words || ''; input.placeholder = label; input.autocomplete = 'off';
    input.setAttribute('aria-label', label);
    function back() { input.value = spec.words || ''; }
    input.oninput = function () {
      clearTimeout(wait);
      var q = input.value.trim();
      if (!q) { if (openList && openList.box === box) { openList.done = null; shut(); } return; }
      if (!openList || openList.box !== box) {
        drop(box, back);
        openList.fill = function (found) {
          if (found.q !== input.value.trim()) return;
          var list = openList.list;
          list.textContent = '';
          if (!found.rows.length) list.appendChild(el('div', 'faint', 'Nothing by that name'));
          found.rows.forEach(function (row) {
            choice(list, row.name, false, function () { if (spec.clear) input.value = ''; else input.value = row.name; spec.pick(row); });
          });
        };
      }
      wait = setTimeout(function () { spec.ask(q); }, ASK_MS);
    };
    box.appendChild(input);
    return box;
  }
  function found(answer) { if (openList && openList.fill && answer) openList.fill(answer); }

  function top() {
    var line = K.line.apply(null, arguments);
    line.classList.add('page-top');
    return line;
  }

  function toggle(label, on, run) {
    var b = el('button', 'switch' + (on ? ' on' : ''));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.setAttribute('aria-label', label);
    b.onclick = function () { run(!on); };
    return b;
  }

  document.addEventListener('mousedown', function (ev) { if (openList && !openList.box.contains(ev.target)) shut(); });

  K.css([
    '.page-top{margin-bottom:10px}',
    '.choice{position:relative;display:inline-flex;min-width:0}',
    '.choice-now{box-sizing:border-box;min-height:28px;max-width:100%;margin:0;padding:0 26px 0 9px;border:1px solid var(--line);border-radius:max(2px,calc(var(--round) - 3px));background:var(--field);color:var(--bright);font:max(12px,calc(var(--size) - .5px)) var(--font);text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}',
    '.choice-now::after{content:"";position:absolute;right:10px;top:11px;width:5px;height:5px;border:solid var(--dim);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}',
    '.choice-list{position:absolute;top:calc(100% + 3px);left:0;z-index:5;box-sizing:border-box;min-width:100%;width:max-content;max-width:320px;max-height:260px;overflow:auto;padding:4px 0;border:1px solid var(--edge);border-radius:var(--round);background:var(--bg1);box-shadow:0 12px 32px rgba(0,0,0,.55)}',
    '.choice-list input{display:block;width:calc(100% - 16px);margin:4px 8px}',
    '.choice-list .faint{padding:5px 12px}',
    '.choice-list button{display:block;width:100%;margin:0;padding:5px 12px;border:0;background:none;color:var(--text);font:max(12px,calc(var(--size) - .5px)) var(--font);text-align:left;cursor:pointer}',
    '.choice-list button.on{background:var(--accsoft);color:var(--bright)}'
  ].map(function (rule) { return '#' + K.ID + ' ' + rule; }).join('\n'));

  K.page({
    name: 'choices',
    holds: function () { return !!openList; },
    left: function () { if (openList) { openList.done = null; openList.list.remove(); openList = null; } },
    unmount: function () { openList = null; },
    keydown: function (ev) {
      if (!openList || ev.key !== 'Escape') return false;
      ev.preventDefault(); shut(); return true;
    }
  });
  K.share({pickList: pickList, finder: finder, found: found, toggle: toggle, top: top});
})();
