'use strict';
(function () {
  if (window.thornswoodFurniture) return;
  var originalTarget = '',
    root,
    data,
    opened = false,
    timer,
    tab = 'selection',
    chosen = '',
    selected = '',
    moving = false,
    target = null,
    angle = 0,
    grid = 8,
    camera = false,
    mode = 'select',
    query = '',
    category = '',
    status = '',
    held = {},
    camToken = '',
    previewRevision = 0,
    previewReady = false,
    ask = null,
    placedQuery = '',
    layout = '';
  var ID = 'ts-furniture';
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function tell(verb, body) {
    try {
      window.skyrimPlatform.sendMessage(
        'thornswood-front',
        'furniture:' + verb + (body ? ' ' + JSON.stringify(body) : ''),
      );
    } catch (e) {}
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say('/furniture ' + line);
        return true;
      }
    } catch (e) {}
    return false;
  }
  function edit(action, arg) {
    return net('edit ' + action + ' ' + data.generation + (arg ? ' ' + arg : ''));
  }
  function all() {
    return (data && data.placed) || [];
  }
  function piece() {
    return all().find(function (p) {
      return p.id === selected;
    });
  }
  function row() {
    return (data.rows || []).find(function (p) {
      return p.key === chosen;
    });
  }
  function previewRow() {
    return moving ? piece() : row();
  }
  // Each category's own mark, beside the piece in every list.
  var MARKS = {
    Seating: '▥',
    'Tables and desks': '▱',
    'Shelves and cupboards': '▤',
    Beds: '▰',
    'Chests and containers': '▣',
    'Small odds and ends': '◇',
    Rugs: '▦',
    'Curtains and banners': '⚑',
    Bedrolls: '▬',
    Lights: '✶',
    'Metal pieces': '◎',
    'Stone and pillars': '▮',
    'Statues and shrines': '♜',
    'Large odds and ends': '◆',
    'Crafting stations': '⚒',
  };
  function mark(cat) {
    return '<span class="sy" aria-hidden="true">' + (MARKS[cat] || '◇') + '</span>';
  }
  function holding(n) {
    return n + (n === 1 ? ' item' : ' items');
  }
  function day(at) {
    return at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' : '';
  }
  function disabled(condition) {
    return condition ? ' disabled' : '';
  }
  var css = `#ts-furniture{position:fixed;inset:0;display:none;z-index:2147483000;color:#d7cbb4;font:16px 'Palatino Linotype',Georgia,serif;pointer-events:none}
#ts-furniture.on{display:grid;grid-template-rows:auto auto 1fr auto;background:linear-gradient(#0004,transparent 22%,transparent 80%,#0005)}
#ts-furniture .wood{background:linear-gradient(120deg,#231a10f5,#14120ff0);border:1px solid #856239;box-shadow:0 4px 14px #0007;pointer-events:auto}
#ts-furniture .top,#ts-furniture .tools,#ts-furniture .foot{display:flex;align-items:center;gap:12px;padding:9px 20px;margin:0 14px}
#ts-furniture .top{margin-top:14px;min-height:64px}#ts-furniture .top h1{font-size:25px;margin:3px 0;color:#f1e3c0}#ts-furniture .sub,#ts-furniture h2{color:#d7bd86;letter-spacing:.1em;text-transform:uppercase;font-size:13px;margin:0 0 8px}#ts-furniture .sp{flex:1}
#ts-furniture .tools{margin-top:4px;flex-wrap:wrap}#ts-furniture .work{position:relative;display:grid;grid-template-columns:minmax(205px,23%) minmax(150px,1fr) minmax(240px,25%);gap:8px;margin:5px 14px;min-height:0;pointer-events:none}
#ts-furniture .side{overflow:auto;padding:13px;min-width:0}#ts-furniture .foot{margin-bottom:14px;font-size:14px;min-height:30px;color:#cdbd9d;flex-wrap:wrap}#ts-furniture .world{position:relative;pointer-events:auto;overflow:hidden;min-height:100px;touch-action:none;cursor:crosshair}
#ts-furniture .world .cross{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:29px;color:#ecd39e;text-shadow:0 1px 4px #000;pointer-events:none}#ts-furniture .hint{position:absolute;bottom:15px;left:50%;transform:translateX(-50%);width:max-content;max-width:96%;background:#120e0bdb;padding:7px 12px;text-align:center;color:#f0dfb3;border:1px solid #99754b;pointer-events:none}
#ts-furniture button,#ts-furniture input,#ts-furniture select{font:inherit;color:#e4d5b4;background:#1e1914;border:1px solid #806540;padding:7px 10px;border-radius:3px;box-sizing:border-box}#ts-furniture button{cursor:pointer}#ts-furniture button:hover:not(:disabled),#ts-furniture button.on{background:#705431;color:#fff1cb}#ts-furniture button.main{background:#bd9c5b;color:#1b130b;font-weight:bold}#ts-furniture button.bad{color:#e0a494}#ts-furniture button:disabled{opacity:.45;cursor:default}#ts-furniture input,#ts-furniture select{width:100%;margin:5px 0;min-width:0}#ts-furniture .row{display:flex;align-items:center;gap:7px;padding:7px 0;border-bottom:1px solid #745c394f}#ts-furniture .row .nm{flex:1;min-width:0}#ts-furniture .cat{display:flex;width:100%;text-align:left;align-items:center;gap:7px;margin-bottom:5px}#ts-furniture small,#ts-furniture .dim{color:#b7aa92;font-size:13px}#ts-furniture .cat .nm{flex:1}#ts-furniture .tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:14px}#ts-furniture .tabs button{font-size:12px;padding:5px 7px}#ts-furniture .xyz{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}#ts-furniture .xyz input{padding:6px 4px;font-size:14px}#ts-furniture .wide{display:block;width:100%;margin-top:9px}#ts-furniture .meter{width:65px;height:6px;display:inline-block;border:1px solid #83643f;margin-right:6px}#ts-furniture .meter i{display:block;height:100%;background:#d1ad69}#ts-furniture .near{color:#ecbe70}#ts-furniture .badge{color:#e5c990;border:1px solid #735a32;padding:6px 9px}#ts-furniture .clock{display:block;font-size:13px;color:#c4ac80}#ts-furniture .marker{position:absolute;transform:translate(-50%,-50%);padding:2px 6px;background:#1b130ddc;font-size:13px;max-width:140px;white-space:nowrap}
#ts-furniture.camera .work{grid-template-columns:1fr}#ts-furniture.camera .side{display:none}#ts-furniture.camera .world{grid-column:1}#ts-furniture.camera .tools{display:none}#ts-furniture .roadworld{pointer-events:none}#ts-furniture .note{color:#e0bd79}
#ts-furniture .sy{font:22px 'Segoe UI Symbol','Segoe UI',sans-serif;color:#d8b878;width:28px;text-align:center;flex-shrink:0}#ts-furniture .row .sy{font-size:17px;width:22px}#ts-furniture .marker .sy{font-size:14px;width:auto;margin-right:5px}
#ts-furniture .cat{min-height:52px}#ts-furniture .cat small,#ts-furniture .row small{display:block}#ts-furniture .row.on{background:#d8b8781f}#ts-furniture .row .nm button{all:unset;cursor:pointer;display:block;width:100%}#ts-furniture .row .nm button:focus-visible{outline:2px solid #ecd39e}
#ts-furniture .full{color:#e0a494}#ts-furniture .div{width:1px;height:22px;background:#806540}#ts-furniture kbd{border:1px solid #806540;border-radius:3px;padding:0 4px;font:600 12px 'Segoe UI',sans-serif;color:#f1e3c0}
#ts-furniture .kv{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin-bottom:12px}#ts-furniture .set{display:flex;gap:6px;align-items:center}
#ts-furniture .ask{position:fixed;inset:0;display:grid;place-items:center;background:#0009;pointer-events:auto}#ts-furniture .ask>div{width:min(460px,92vw);max-height:80vh;overflow:auto;padding:18px 20px}#ts-furniture .ask h2{font-size:19px;letter-spacing:0;text-transform:none;color:#f1e3c0}#ts-furniture .ask .end{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
#ts-furniture .lay{display:flex;justify-content:space-between;width:100%;text-align:left;margin-top:6px}`
    // It fills the screen, so no .panel of it is scaled: its pixels are the panels' (thornswood-scale.js).
    .replace(/([\d.]+)px/g, 'calc($1*var(--hud))');
  function build() {
    if (root) return;
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    document.body.appendChild(root);
    root.addEventListener('click', click);
    root.addEventListener('input', input);
    root.addEventListener('change', input);
    root.addEventListener('pointerdown', pointer);
    root.addEventListener('pointermove', pointer);
    root.addEventListener('pointerup', pointer);
    root.addEventListener('pointercancel', pointer);
  }
  function draw() {
    if (!root || !data) return;
    root.className = 'on' + (camera ? ' camera' : '');
    var road = data.road,
      p = piece(),
      r = previewRow(),
      full = !road && data.here >= data.cap,
      left = data.cap - data.here,
      inactive = !!data.why || data.busy,
      tabs = [
        ['selection', 'Selection'],
        ['placed', road ? 'Nearby' : 'Placed'],
      ];
    if (!road) tabs.push(['removed', 'Removed']);
    if (data.owner) tabs.push(['who', 'Who may place']);
    if (data.staff) tabs.push(['staff', 'Building']);
    if (
      !tabs.some(function (t) {
        return t[0] === tab;
      })
    )
      tab = 'selection';
    var rows = (data.rows || []).filter(function (r) {
        return r.carried > 0;
      }),
      total = rows.reduce(function (n, r) {
        return n + r.carried;
      }, 0),
      cats = Array.from(
        new Set(
          rows.map(function (r) {
            return r.cat;
          }),
        ),
      );
    var cat = rows
      .filter(function (r) {
        return (
          (!category || r.cat === category) &&
          (!query || r.name.toLowerCase().includes(query.toLowerCase()))
        );
      })
      .map(function (r) {
        return (
          '<button class="cat ' +
          (r.key === chosen ? 'on' : '') +
          '" data-act="choose" data-id="' +
          esc(r.key) +
          '"' +
          disabled(inactive || full || (road && !r.road)) +
          '>' +
          mark(r.cat) +
          '<span class="nm">' +
          esc(r.name) +
          '<small>' +
          esc(r.cat + ' · ' + (road && !r.road ? 'Indoors only' : r.deco ? 'Decoration only' : r.kind)) +
          '</small></span><b>×' +
          r.carried +
          '</b></button>'
        );
      })
      .join('');
    var inspector = '';
    if (tab === 'selection') {
      inspector =
        '<h2>' +
        esc(r ? r.name : p ? p.name : 'Nothing chosen') +
        '</h2>' +
        (p && !r && p.holds ? '<p class="dim">Holds ' + holding(p.holds) + '</p>' : '') +
        '<div class="xyz">' +
        ['X', 'Y', 'Z']
          .map(function (k, i) {
            return (
              '<label>' +
              k +
              '<input data-axis="' +
              i +
              '" type="number" value="' +
              esc(target ? target[i] : p ? p.pos[i] : 0) +
              '"' +
              disabled(!r || road) +
              '></label>'
            );
          })
          .join('') +
        '</div><label>Turn<input data-angle type="number" step="15" value="' +
        esc(target ? angle : p ? p.angle : 0) +
        '"' +
        disabled(!r || road) +
        '></label><label>Grid<select data-grid>' +
        [0, 1, 4, 8, 16]
          .map(function (n) {
            return (
              '<option value="' +
              n +
              '"' +
              (n === grid ? ' selected' : '') +
              '>' +
              (n ? n + ' units' : 'Off') +
              '</option>'
            );
          })
          .join('') +
        '</select></label><button class="wide main" data-act="apply"' +
        disabled(inactive || !r || (!road && (!target || !previewReady)) || (!moving && full)) +
        '>' +
        (moving ? 'Apply move' : 'Place') +
        '</button><button class="wide" data-act="cancel"' +
        disabled(!r) +
        '>Cancel preview</button>' +
        (p && !r
          ? '<button class="wide" data-act="move" data-id="' +
            esc(p.id) +
            '"' +
            disabled(inactive || !p.move) +
            '>Move</button><button class="wide bad" data-act="pick" data-id="' +
            esc(p.id) +
            '"' +
            disabled(inactive || !(p.empty || p.mayEmpty)) +
            '>Pick up</button>'
          : '');
    } else if (tab === 'placed') {
      inspector =
        '<h2>' +
        (road ? 'Bedrolls nearby' : 'Placed') +
        ' <small>' +
        (road ? all().length : data.here + ' of ' + data.cap) +
        '</small></h2><input data-placed-search aria-label="Find a placed piece" placeholder="Find a piece" value="' +
        esc(placedQuery) +
        '">' +
        (all()
          .filter(function (p) {
            return !placedQuery || p.name.toLowerCase().includes(placedQuery.toLowerCase());
          })
          .map(function (p) {
            return (
              '<div class="row' +
              (selected === p.id ? ' on' : '') +
              '">' +
              mark(p.cat) +
              '<span class="nm"><button data-act="select" data-id="' +
              esc(p.id) +
              '">' +
              esc(p.name) +
              '<small>' +
              (p.expires
                ? (p.mine ? 'Yours · ' : '') + '<span data-until="' + p.expires + '"></span>'
                : p.holds
                  ? 'Holds ' + holding(p.holds)
                  : '') +
              '</small></button></span><button data-act="move" data-id="' +
              esc(p.id) +
              '"' +
              disabled(inactive || !p.move || (road && !p.near)) +
              '>Move</button><button class="bad" data-act="pick" data-id="' +
              esc(p.id) +
              '"' +
              disabled(inactive || !(p.empty || p.mayEmpty) || (road && !p.near)) +
              '>Pick up</button></div>'
            );
          })
          .join('') || '<p class="dim">' + (all().length ? 'Nothing matches.' : 'Nothing set down.') + '</p>');
    } else if (tab === 'removed') {
      inspector =
        '<h2>Removed</h2>' +
        ((data.removed || [])
          .map(function (p) {
            return (
              '<div class="row"><span class="nm">' +
              esc(p.name) +
              '<small>Built into the house</small></span><button data-act="restoreoriginal" data-id="' +
              esc(p.desc) +
              '">Restore</button></div>'
            );
          })
          .join('') || '<p class="dim">Nothing removed.</p>') +
        (originalTarget
          ? '<button class="wide bad" data-act="removeoriginal" data-id="' +
            esc(originalTarget) +
            '">Remove the one you chose</button>'
          : '');
    } else if (tab === 'who') {
      inspector =
        '<h2>Who may place</h2>' +
        (Object.keys(data.grants || {})
          .map(function (id) {
            return (
              '<div class="row"><span class="nm">' +
              esc(data.grants[id]) +
              '</span><button class="bad" data-act="revoke" data-id="' +
              esc(id) +
              '">Remove</button></div>'
            );
          })
          .join('') || '<p class="dim">Only you.</p>') +
        '<p class="dim">Cleared when the deed changes hands.</p><label>Nearby<select data-grant>' +
        (data.nearby || [])
          .map(function (p) {
            return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
          })
          .join('') +
        '</select></label><button class="wide main" data-act="grant"' +
        disabled(!(data.nearby || []).length || inactive) +
        '>Add</button>';
    } else {
      inspector =
        '<h2>Building</h2>' +
        (!road
          ? '<div class="kv"><b>Owner</b><span>' +
            esc(data.holder || 'Nobody') +
            '</span><b>Placed</b><span>' +
            data.here +
            '</span></div><label>Pieces allowed here<span class="set"><input data-cap aria-label="Pieces allowed here" type="number" min="1" max="300" value="' +
            data.cap +
            '"><button data-act="cap">Set</button></span></label>'
          : '') +
        '<label>Bedrolls last (hours)<span class="set"><input data-hours aria-label="Bedrolls last, in hours" type="number" min="1" max="720" value="' +
        data.bedrollHours +
        '"><button data-act="hours">Set</button></span></label><h2>Bedrolls on the road</h2>' +
        ((data.rolls || [])
          .map(function (b) {
            return (
              '<div class="row">' +
              mark('Bedrolls') +
              '<span class="nm">' +
              esc(b.who) +
              '<small>' +
              esc(b.where) +
              ' · <span data-until="' +
              b.expires +
              '"></span></small></span><button class="bad" data-act="roll" data-id="' +
              esc(b.ref) +
              '">Pick up</button></div>'
            );
          })
          .join('') || '<p class="dim">None.</p>');
    }
    var markup =
      '<header class="wood top"><div><div class="sub">Arrange furniture</div><h1 id="ts-furniture-dialog-title">' +
      esc(data.n || 'Bedrolls on the road') +
      '</h1></div><span class="sp"></span><span class="badge">' +
      esc(
        road
          ? 'Bedrolls last ' + data.bedrollHours + ' hours'
          : data.owner
            ? 'Your home'
            : data.asStaff
              ? 'Staff'
              : 'On ' + data.holder + '\'s list',
      ) +
      '</span>' +
      (!road
        ? '<span class="' +
          (full ? 'full' : left <= 5 ? 'near' : '') +
          '"><span class="meter"><i style="width:' +
          Math.min(100, (data.here / Math.max(1, data.cap)) * 100) +
          '%"></i></span>' +
          data.here +
          ' of ' +
          data.cap +
          (!full && left <= 5 ? ' · ' + left + ' left' : '') +
          '</span>'
        : '') +
      '<span class="note">' +
      esc(data.busy ? 'Saving pack…' : data.note || data.why || 'All changes saved') +
      '</span><button data-act="close">Finish editing</button></header><nav class="wood tools"><button data-act="mode" data-id="select" class="' +
      (mode === 'select' ? 'on' : '') +
      '">Select</button><button data-act="mode" data-id="pick" class="' +
      (mode === 'pick' ? 'on' : '') +
      '">Pick up mode</button><button data-act="move" data-id="' +
      esc(selected) +
      '"' +
      disabled(!p || !p.move || inactive) +
      '>Move</button>' +
      (!road
        ? '<span class="div"></span><button data-act="undo"' +
          disabled(inactive || !data.undo) +
          '>↶ Undo</button>' +
          (data.owner || data.asStaff
            ? '<button data-act="redo"' + disabled(inactive || !data.redo) + '>↷ Redo</button>'
            : '')
        : '') +
      (data.owner
        ? '<span class="div"></span><button data-act="saving"' +
          disabled(inactive) +
          '>Save layout</button><button data-act="layouts">Saved layouts</button>'
        : '') +
      '<span class="sp"></span><button data-act="refresh">Refresh</button></nav><main class="work"><aside class="wood side"><h2>In your pack · ' +
      total +
      '</h2><input data-search aria-label="Find a piece" placeholder="Find a piece" value="' +
      esc(query) +
      '"><select data-category aria-label="Furniture category"><option value="">All categories</option>' +
      cats
        .map(function (c) {
          return '<option' + (category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
        })
        .join('') +
      '</select>' +
      (cat ||
        '<p class="dim">' + (rows.length ? 'Nothing matches.' : 'You carry no furniture.') + '</p>') +
      '</aside><section class="world ' +
      (road ? 'roadworld' : '') +
      '"><div class="cross">+</div><div class="hint">' +
      esc(
        status ||
          (full && r && !moving
            ? 'This building is full.'
            : mode === 'pick'
              ? 'Look at a piece and click to pick it up'
              : road
                ? 'Choose a bedroll, or look at one'
                : moving
                  ? 'Set it in its new place'
                  : r
                    ? 'Click the floor, or Place'
                    : 'Choose a piece, or look at one in the room'),
      ) +
      '</div></section><aside class="wood side"><div class="tabs">' +
      tabs
        .map(function (t) {
          return (
            '<button data-act="tab" data-id="' +
            t[0] +
            '" class="' +
            (tab === t[0] ? 'on' : '') +
            '">' +
            t[1] +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      inspector +
      '</aside></main><footer class="wood foot">' +
      (!road
        ? '<span><kbd>F7</kbd> ' +
          (camera ? 'Back to the catalogue' : 'Camera') +
          ' · <kbd>U</kbd> Move · <kbd>X</kbd> Pick up · <kbd>R</kbd>/<kbd>F</kbd> Turn 15° · <kbd>Shift</kbd> 1° · <kbd>Q</kbd>/<kbd>E</kbd> Up/down · <kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo · <kbd>WASD</kbd> Look around</span>'
        : '<span><kbd>U</kbd> Move · <kbd>X</kbd> Pick up</span>') +
      '<span class="sp"></span>' +
      (!road
        ? '<button data-act="camera">' + (camera ? 'Open catalogue' : 'Switch to camera') + '</button>'
        : '') +
      '</footer>' +
      question();
    var focusBefore=window.thornswoodDialog && document.activeElement;
    var focusOutside=focusBefore && !root.contains(focusBefore);
    if (window.thornswoodDialog) window.thornswoodDialog.patch(root, markup, data.generation || 'road');
    else root.innerHTML=markup;
    if(focusOutside && document.activeElement!==focusBefore && typeof focusBefore.focus==='function')focusBefore.focus();
    countdown();
  }
  // The one dialog over the panel: a yes or no, a layout's name, or the saved layouts.
  function question() {
    if (!ask) return '';
    var body = '',
      yes = ask.yes,
      off = false;
    if (ask.kind === 'save') {
      body = '<input data-layout-name aria-label="Layout name" maxlength="64" placeholder="Name">';
      yes = 'Save';
    } else if (ask.kind === 'layouts') {
      body =
        (data.layouts || [])
          .map(function (l) {
            return (
              '<div class="row"><button class="lay' +
              (layout === l.id ? ' on' : '') +
              '" data-act="layout" data-id="' +
              esc(l.id) +
              '"><b>' +
              esc(l.name) +
              '</b><small>' +
              esc(day(l.at)) +
              l.count +
              (l.count === 1 ? ' piece' : ' pieces') +
              '</small></button><button class="bad" data-act="forget" data-id="' +
              esc(l.id) +
              '">Delete</button></div>'
            );
          })
          .join('') || '<p class="dim">None saved.</p>';
      yes = 'Load this layout';
      off = !layout || data.busy;
    } else body = '<p>' + esc(ask.text) + '</p>';
    return (
      '<div class="ask" role="dialog" aria-modal="true" aria-label="' +
      esc(ask.title) +
      '"><div class="wood"><h2>' +
      esc(ask.title) +
      '</h2>' +
      body +
      '<div class="end"><button data-act="no">Back</button><button class="main" data-act="yes"' +
      disabled(off) +
      '>' +
      esc(yes) +
      '</button></div></div></div>'
    );
  }
  function put(q) {
    ask = q;
    draw();
    var first = root.querySelector('.ask input') || root.querySelector('.ask [data-act=yes]:not(:disabled)') || root.querySelector('.ask [data-act=no]');
    if (first) first.focus();
  }
  function schedulePreview(action, point) {
    var r = previewRow();
    if (data.road || (!r && action !== 'ray')) return;
    var p = target || data.origin || [0, 0, 0];
    previewReady = false;
    tell('preview', {
      revision: ++previewRevision,
      token: camToken,
      action: action,
      base: r ? r.base : '',
      pos: p,
      angle: angle,
      screen: point || [0.5, 0.5],
      grid: grid,
    });
  }
  function clearPreview() {
    previewReady = false;
    tell('preview', {
      revision: ++previewRevision,
      token: camToken,
      action: 'clear',
      base: '',
      pos: [0, 0, 0],
      angle: 0,
      screen: [0.5, 0.5],
    });
  }
  function cancel() {
    chosen = '';
    moving = false;
    target = null;
    status = '';
    clearPreview();
    draw();
  }
  function choose(k) {
    chosen = k;
    selected = '';
    moving = false;
    tab = 'selection';
    target = null;
    angle = 0;
    status = '';
    clearPreview();
    draw();
  }
  function move(id) {
    var p = all().find(function (p) {
      return p.id === id;
    });
    if (!p || !p.move) return;
    selected = id;
    if (data.road) {
      net('move ' + p.ref);
      close();
      return;
    }
    chosen = '';
    moving = true;
    target = p.pos.slice();
    angle = p.angle;
    tab = 'selection';
    draw();
    schedulePreview('preview');
  }
  function pick(id) {
    var p = all().find(function (p) {
      return p.id === id;
    });
    if (!p || !(p.empty || p.mayEmpty)) return;
    put({
      title: p.empty ? 'Pick up the ' + p.name + '?' : 'Empty it into my pack?',
      text: p.empty ? 'It goes back in your pack.' : p.name + ' holds ' + holding(p.holds) + '.',
      yes: 'Pick up',
      go: function () {
        if (data.road) {
          net('pick ' + p.ref);
          close();
          return;
        }
        edit('pick', id + (p.empty ? '' : ' empty'));
        cancel();
      },
    });
  }
  function apply() {
    var r = previewRow();
    if (!r || data.busy) return;
    if (data.road) {
      if (net('place ' + r.key)) close();
      return;
    }
    if (!target || !previewReady) return;
    var arg = (moving ? selected : chosen) + ' ' + target.concat([angle]).join(' ');
    if (edit(moving ? 'move' : 'place', arg)) {
      cancel();
    }
  }
  function click(e) {
    var b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var a = b.dataset.act,
      id = b.dataset.id;
    switch (a) {
      case 'close':
        close();
        return;
      case 'no':
        put(null);
        return;
      case 'yes': {
        var q = ask;
        if (q.kind === 'save') {
          var name = root.querySelector('[data-layout-name]').value.trim();
          if (name.length < 2) return;
          edit('save', name);
        } else if (q.kind === 'layouts') edit('load', layout);
        ask = null;
        if (q.go) q.go();
        if (opened) draw();
        return;
      }
      case 'saving':
        put({ kind: 'save', title: 'Save layout' });
        return;
      case 'layouts':
        layout = '';
        put({ kind: 'layouts', title: 'Saved layouts' });
        return;
      case 'layout':
        layout = id;
        break;
      case 'roll':
        net('roll ' + id);
        return;
      case 'choose':
        choose(id);
        return;
      case 'select':
        selected = id;
        chosen = '';
        moving = false;
        target = null;
        tab = 'selection';
        clearPreview();
        break;
      case 'move':
        move(id);
        return;
      case 'pick':
        pick(id);
        return;
      case 'apply':
        apply();
        return;
      case 'cancel':
        cancel();
        return;
      case 'tab':
        tab = id;
        break;
      case 'mode':
        mode = id;
        break;
      case 'camera':
        camera = !camera;
        break;
      case 'refresh':
        net('open');
        return;
      case 'undo':
      case 'redo':
        edit(a);
        return;
      case 'grant':
        edit(a, root.querySelector('[data-grant]').value);
        return;
      case 'revoke':
        put({
          title: 'Remove ' + data.grants[id] + '?',
          text: 'They can no longer place or pick up furniture here.',
          yes: 'Remove',
          go: function () {
            edit('revoke', id);
          },
        });
        return;
      case 'forget':
        if (layout === id) layout = '';
        edit(a, id);
        return;
      case 'removeoriginal':
        originalTarget = '';
        edit(a, id);
        return;
      case 'restoreoriginal':
        edit(a, id);
        return;
      case 'hours':
      case 'cap':
        net(a + ' ' + root.querySelector('[data-' + a + ']').value);
        return;
    }
    draw();
  }
  function input(e) {
    var t = e.target;
    if (t.hasAttribute('data-search')) {
      query = t.value;
      draw();
      var n = root.querySelector('[data-search]');
      n.focus();
      n.setSelectionRange(query.length, query.length);
    } else if (t.hasAttribute('data-placed-search')) {
      placedQuery = t.value;
      draw();
      var f = root.querySelector('[data-placed-search]');
      f.focus();
      f.setSelectionRange(placedQuery.length, placedQuery.length);
    } else if (t.hasAttribute('data-category')) {
      category = t.value;
      draw();
    } else if (t.hasAttribute('data-axis') && previewRow() && target) {
      target[Number(t.dataset.axis)] = Number(t.value);
      schedulePreview('preview');
    } else if (t.hasAttribute('data-angle')) {
      angle = ((Number(t.value) % 360) + 360) % 360;
      schedulePreview('preview');
    } else if (t.hasAttribute('data-grid')) {
      grid = Number(t.value);
    }
  }
  var drag = null,
    lastRay = 0;
  function pointer(e) {
    if (data.road || e.target.closest('.marker') || !e.target.closest('.world')) return;
    if (e.type === 'pointerdown') {
      drag = { x: e.clientX, y: e.clientY };
      if (e.button === 2 || e.button === 1) e.target.setPointerCapture(e.pointerId);
    } else if (e.type === 'pointermove') {
      if (drag && e.buttons) {
        tell('cameraInput', {
          token: camToken,
          dx: e.clientX - drag.x,
          dy: e.clientY - drag.y,
          keys: Object.keys(held),
        });
        drag.x = e.clientX;
        drag.y = e.clientY;
        return;
      }
      if (previewRow() && Date.now() - lastRay > 130) {
        lastRay = Date.now();
        schedulePreview('ray', [e.clientX / window.innerWidth, e.clientY / window.innerHeight]);
      }
    } else if (e.type === 'pointerup') {
      drag = null;
      if (e.button === 0)
        schedulePreview('ray', [e.clientX / window.innerWidth, e.clientY / window.innerHeight]);
    } else drag = null;
  }
  function countdown() {
    if (!root) return;
    root.querySelectorAll('[data-until]').forEach(function (el) {
      var s = Math.max(0, Math.ceil((Number(el.dataset.until) - Date.now()) / 1000));
      el.textContent =
        'Gone in ' + Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min ' + (s % 60) + ' s';
    });
  }
  function open() {
    build();
    if (opened) {
      draw();
      return;
    }
    opened = true;
    camToken = 'room-' + Date.now();
    tell('opened');
    if (data && !data.road && !data.why) tell('cameraStart', { token: camToken, facing: data.facing });
    draw();
    if(window.thornswoodDialog)window.thornswoodDialog.open(root,root.querySelector('h1'));
    timer = setInterval(function () {
      countdown();
      if (!data.road) tell('cameraInput', { token: camToken, dx: 0, dy: 0, keys: Object.keys(held) });
    }, 100);
  }
  function close() {
    if (!opened) return;
    opened = false;
    originalTarget = '';
    clearInterval(timer);
    timer = null;
    held = {};
    tell('cameraEnd', { token: camToken });
    tell('closed');
    net('editclose');
    root.className = '';
    selected = '';
    chosen = '';
    moving = false;
    target = null;
    camera = false;
    status = '';
    ask = null;
    placedQuery = '';
  }
  document.addEventListener('contextmenu', function (e) {
    if (opened && e.target.closest('.world')) e.preventDefault();
  });
  document.addEventListener('keydown', function (e) {
    if (!opened) return;
    if (e.key === 'Escape') {
      if (ask) put(null);
      else if (previewRow()) cancel();
      else close();
      return;
    }
    if (ask) {
      if (e.key === 'Enter' && e.target && e.target.hasAttribute && e.target.hasAttribute('data-layout-name'))
        root.querySelector('.ask [data-act=yes]').click();
      return;
    }
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    var k = e.key.toLowerCase();
    if (e.key === 'F7') {
      e.preventDefault();
      camera = !camera;
      draw();
    } else if (k === 'u' && selected) move(selected);
    else if (k === 'x' && selected) pick(selected);
    else if (e.ctrlKey && k === 'z') {
      edit(e.shiftKey ? 'redo' : 'undo');
      e.preventDefault();
    } else if (previewRow() && target && ['r', 'f', 'q', 'e'].includes(k)) {
      if (k === 'r' || k === 'f') angle = (angle + (k === 'r' ? 1 : -1) * (e.shiftKey ? 1 : 15) + 360) % 360;
      else target[2] += (k === 'q' ? 1 : -1) * (grid || 1);
      draw();
      schedulePreview('preview');
    } else if (['w', 'a', 's', 'd'].includes(k)) {
      held[k] = true;
      e.preventDefault();
    }
  });
  document.addEventListener('keyup', function (e) {
    delete held[e.key.toLowerCase()];
  });
  window.addEventListener('blur', function () {
    held = {};
  });
  window.thornswoodFurniture = {
    open: open,
    close: close,
    isOpen: function () {
      return opened;
    },
    setData: function (d) {
      var before = data && data.generation;
      data = d || null;
      if (!data) return;
      if (before && data.generation !== before && opened) {
        close();
        return;
      }
      if (data.open) open();
      else if (data.open === false && opened) close();
      else if (opened) draw();
    },
    preview: function (result) {
      if (!opened || result.token !== camToken || (result.revision && result.revision !== previewRevision)) return;
      status =
        result.status === 'preview'
          ? moving
            ? 'Set it in its new place'
            : 'Click the floor, or Place'
          : result.status === 'no-hit'
            ? 'Aim at a visible surface'
            : result.status === 'model-unavailable'
              ? 'This model could not be previewed'
              : result.status === 'closed'
                ? ''
                : result.status === 'hit'
                  ? 'Choose a piece'
                  : 'Camera or preview unavailable';
      if (result.status === 'hit' && !previewRow()) {
        originalTarget = result.desc || '';
        if (originalTarget) {
          tab = 'removed';
          draw();
        }
      }
      if (result.status === 'preview' && Array.isArray(result.position)) {
        previewReady = true;
        target = result.position.map(function (n) {
          return Math.round(n * 10) / 10;
        });
        root.querySelectorAll('[data-axis]').forEach(function (input) {
          if (document.activeElement !== input) input.value = target[Number(input.dataset.axis)];
        });
        var apply = root.querySelector('[data-act=apply]');
        if (apply) apply.disabled = !!data.busy;
      } else if(result.status!=='closed'){
        previewReady=false;
        var button=root.querySelector('[data-act=apply]');if(button&&!data.road)button.disabled=true;
      }
      var hint = root.querySelector('.hint');
      if (hint) hint.textContent = status;
    },
    markers: function (token, points) {
      if (!opened || token !== camToken) return;
      var world = root.querySelector('.world');
      if (!world) return;
      world.querySelectorAll('.marker').forEach(function (n) {
        n.remove();
      });
      var bounds = world.getBoundingClientRect();
      points.forEach(function (v) {
        var p = all().find(function (p) {
          return p.id === v.id;
        });
        if (!p) return;
        var x = v.x * window.innerWidth - bounds.left,
          y = v.y * window.innerHeight - bounds.top;
        if (x < 0 || y < 0 || x > bounds.width || y > bounds.height) return;
        var b = document.createElement('button');
        b.className = 'marker' + (selected === p.id ? ' on' : '');
        b.style.left = x + 'px';
        b.style.top = y + 'px';
        b.innerHTML = mark(p.cat) + esc(p.name);
        b.dataset.act = mode === 'pick' ? 'pick' : 'select';
        b.dataset.id = p.id;
        world.appendChild(b);
      });
    },
  };
  tell('ready');
})();
