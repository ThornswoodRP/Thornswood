'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules: the three editors the engine answers, Recipes, Weapon damage and
  Spell damage (the Server Mechanics package's admin panels). They keep their
  own small drawing layer, h() and layKids(), so typing in a field survives a
  redraw, and their own styles.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, own = K.own, ruleSubnav = K.ruleSubnav;

  // Theme rules for the three engine-backed panel editors.
  var PALETTE = [
    '#ts-menu .op-root{',
    '  --tw-veil:rgba(0,0,0,.6);',                    // the dim behind the window (ours)
    '  --tw-ground-deep:rgba(11,10,8,.96);',           // #0b1017, #11151b: the window and a select's open list
    '  --tw-shadow:rgba(0,0,0,.7);',                   // rgba(0,0,0,0.72), #000b
    '  --tw-text:#d9cfb4;',                            // #d8e3ef, #b9c8d8, #e9dfc7
    '  --tw-text-bright:#f6e9c8;',                     // #fff, #eaf2fa
    '  --tw-text-muted:rgba(217,207,180,.75);',        // #8fa6bd, #bfb49c
    '  --tw-text-dim:rgba(217,207,180,.6);',           // #6f8398, #a99f8a
    '  --tw-text-faint:rgba(217,207,180,.45);',        // #7b8b9b, #55677a
    '  --tw-mono:rgba(217,207,180,.8);',               // #9bb0c4
    '  --tw-accent:#e9d19b;',                          // #ffd68a, #d9ba78, #e9c98d
    '  --tw-accent-line:rgba(198,170,109,.55);',       // rgba(255,214,138,.35/.48), #c7a76a, #867044
    '  --tw-accent-soft:rgba(201,162,75,.14);',        // rgba(255,214,138,.07/.08/.1), #6a532555, #6a532544
    '  --tw-focus:#e9d19b;',                           // rgba(255,214,138,.5/.55)
    '  --tw-link:#e9d19b;',                            // #9ad4ff
    '  --tw-button-line:rgba(198,170,109,.55);',       // rgba(154,212,255,.25/.3)
    '  --tw-hover:rgba(198,170,109,.14);',             // rgba(154,212,255,.1)
    '  --tw-hover-soft:rgba(198,170,109,.08);',        // rgba(154,212,255,.06/.08)
    '  --tw-line:rgba(198,170,109,.22);',              // rgba(154,212,255,.18/.15), #8c775044
    '  --tw-line-soft:rgba(198,170,109,.14);',         // rgba(154,212,255,.12)
    '  --tw-line-faint:rgba(198,170,109,.08);',        // rgba(154,212,255,.07)
    '  --tw-card:rgba(0,0,0,.22);',                    // rgba(8,14,21,.35)
    '  --tw-field:rgba(0,0,0,.25);',                   // rgba(10,18,26,.7), #191a1de8, #191a1dd9
    '  --tw-field-strong:rgba(0,0,0,.45);',            // rgba(10,18,26,.88), #191a1d
    '  --tw-field-line:rgba(198,170,109,.42);',        // rgba(154,212,255,.2), #8c775055
    '  --tw-off:rgba(217,207,180,.35);',               // #55606c
    '  --tw-ok:#9fcf92;',                              // #66dd66, #8caa65
    '  --tw-ok-text:#9fcf92;',                         // #b8d794
    '  --tw-ok-soft:rgba(159,207,146,.08);',           // rgba(102,221,102,.08)
    '  --tw-bad:#e9a27a;',                             // #ff6666, #d18756
    '  --tw-bad-text:#f6c9b0;',                        // #f3b392
    '  --tw-bad-soft:rgba(233,162,122,.08);',          // rgba(255,102,102,.08)
    '}'
  ];
  var MECHANICS = [
    '.op-root{display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;color:var(--tw-text);font-size:13px;}',
    '.op-root .op-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-bottom:1px solid var(--tw-line);padding-bottom:8px;}',
    '.op-root .op-tab{background:transparent;border:1px solid transparent;color:var(--tw-text-muted);padding:6px 14px;cursor:pointer;letter-spacing:0.08em;text-transform:uppercase;font-size:12px;}',
    '.op-root .op-tab:hover{color:var(--tw-text);}',
    '.op-root .op-tab.active{color:var(--tw-accent);border-color:var(--tw-accent-line);background:var(--tw-accent-soft);}',
    '.op-root .op-refresh{margin-left:auto;background:transparent;border:1px solid var(--tw-button-line);color:var(--tw-link);padding:5px 12px;cursor:pointer;font-size:12px;}',
    '.op-root .op-refresh:hover{background:var(--tw-hover);}',
    '.op-root .op-result{padding:8px 12px;border-left:3px solid;cursor:pointer;}',
    '.op-root .op-result.ok{border-color:var(--tw-ok);background:var(--tw-ok-soft);}',
    '.op-root .op-result.bad{border-color:var(--tw-bad);background:var(--tw-bad-soft);}',
    '.op-root .op-pane{flex:1;min-height:0;overflow:auto;}',
    '.op-root .op-split{display:grid;grid-template-columns:220px 1fr;gap:16px;overflow:hidden;}',
    '.op-root .op-list{display:flex;flex-direction:column;gap:2px;overflow:auto;border-right:1px solid var(--tw-line-soft);padding-right:8px;}',
    '.op-root .op-list-item{display:flex;align-items:center;gap:8px;background:transparent;border:none;border-left:2px solid transparent;color:var(--tw-text);padding:7px 10px;cursor:pointer;text-align:left;}',
    '.op-root .op-list-item:hover{background:var(--tw-hover-soft);}',
    '.op-root .op-list-item.active{border-left-color:var(--tw-accent);background:var(--tw-accent-soft);color:var(--tw-text-bright);}',
    '.op-root .op-list-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.op-root .op-list-meta{color:var(--tw-text-dim);font-size:12px;}',
    '.op-root .op-dot{width:7px;height:7px;border-radius:50%;flex:none;}',
    '.op-root .op-dot.on{background:var(--tw-ok);}',
    '.op-root .op-dot.off{background:var(--tw-off);}',
    '.op-root .op-new{background:var(--tw-hover-soft);border:1px dashed var(--tw-button-line);color:var(--tw-link);padding:7px;cursor:pointer;margin-bottom:6px;}',
    '.op-root .op-form{display:flex;flex-direction:column;gap:10px;overflow:auto;padding-right:6px;}',
    '.op-root .op-fields-grid{display:grid;grid-template-columns:repeat(2, minmax(230px, 1fr));gap:10px 18px;padding:14px;border:1px solid var(--tw-line-soft);background:var(--tw-card);}',
    '.op-root .op-field-wide{grid-column:1/-1;}',
    '.op-root .op-field{display:flex;align-items:center;gap:10px;}',
    '.op-root .op-field > span{flex:none;width:128px;color:var(--tw-text-muted);}',
    '.op-root .op-field input{flex:1;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;}',
    '.op-root .op-field input:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-field input:disabled{color:var(--tw-text-faint);}',
    '.op-root .op-searchbar{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
    '.op-root .op-search{flex:1;min-width:0;background:var(--tw-field);border:1px solid var(--tw-field-line);color:var(--tw-text-bright);padding:6px 9px;font-size:12px;}',
    '.op-root .op-search::placeholder{color:var(--tw-text-faint);}',
    '.op-root .op-search:focus{outline:none;border-color:var(--tw-focus);}',
    '.op-root .op-clear{flex:none;background:none;border:none;color:var(--tw-text-muted);cursor:pointer;font-size:16px;line-height:1;padding:0 4px;}',
    '.op-root .op-clear:hover{color:var(--tw-bad);}',
    '.op-root .op-searchbar .op-hint{flex:none;white-space:nowrap;}',
    '.op-root .op-table{width:100%;border-collapse:collapse;}',
    '.op-root .op-table th{text-align:left;color:var(--tw-text-dim);font-weight:400;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;padding:6px 8px;border-bottom:1px solid var(--tw-line);}',
    '.op-root .op-table td{padding:7px 8px;border-bottom:1px solid var(--tw-line-faint);vertical-align:middle;}',
    '.op-root .op-actions{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}',
    '.op-root .op-custom-select{position:relative;z-index:1;min-width:150px;}',
    '.op-root .op-custom-select.open{z-index:80;}',
    '.op-root .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:29px;padding:4px 9px;background:var(--tw-field-strong);border:1px solid var(--tw-button-line);color:var(--tw-link);font-size:12px;cursor:pointer;}',
    '.op-root .op-select-trigger:hover{border-color:var(--tw-focus);color:var(--tw-accent);}',
    '.op-root .op-select-arrow{color:var(--tw-accent);}',
    '.op-root .op-select-options{position:absolute;top:calc(100% - 1px);right:0;left:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.op-root .op-select-options button{display:block;width:100%;padding:8px 10px;overflow:hidden;border:0;background:transparent;color:var(--tw-text);font-size:12px;text-align:left;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}',
    '.op-root .op-select-options button:hover,.op-root .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}',
    '.op-root .op-mono{font-family:ui-monospace, Consolas, monospace;font-size:12px;color:var(--tw-mono);}',
    '.op-root .op-empty{color:var(--tw-text-dim);padding:10px 4px;}',
    '.op-root .op-hint{color:var(--tw-text-muted);font-size:12px;line-height:1.5;}',
    '.op-root .op-hint strong{color:var(--tw-accent);}',
    '.op-root .op-hint code{color:var(--tw-link);}',
    '.op-root .op-form-actions,.op-root .op-adder{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:6px;}'
  ];
  var SELECT = [
    '.equipment-balance .op-custom-select,.crafting-editor .op-custom-select{position:relative;z-index:1;min-width:150px;max-width:100%;}',
    '.equipment-balance .op-custom-select.open,.crafting-editor .op-custom-select.open{z-index:80;}',
    '.equipment-balance .op-custom-select .op-select-trigger,.crafting-editor .op-custom-select .op-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:34px;box-sizing:border-box;padding:9px 10px;border:1px solid var(--tw-field-line);border-radius:4px;background:var(--tw-field-strong);color:var(--tw-text);font:inherit;cursor:pointer;text-align:left;}',
    '.equipment-balance .op-custom-select .op-select-trigger > span:first-child,.crafting-editor .op-custom-select .op-select-trigger > span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.equipment-balance .op-custom-select .op-select-trigger:hover,.crafting-editor .op-custom-select .op-select-trigger:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance .op-custom-select .op-select-trigger:disabled,.crafting-editor .op-custom-select .op-select-trigger:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .op-custom-select .op-select-arrow,.crafting-editor .op-custom-select .op-select-arrow{flex-shrink:0;color:var(--tw-accent);}',
    '.equipment-balance .op-custom-select .op-select-options,.crafting-editor .op-custom-select .op-select-options{position:absolute;top:calc(100% - 1px);left:0;right:0;z-index:90;max-height:210px;overflow-y:auto;border:1px solid var(--tw-accent-line);background:var(--tw-ground-deep);box-shadow:0 12px 28px var(--tw-shadow);}',
    '.equipment-balance .op-custom-select .op-select-options button,.crafting-editor .op-custom-select .op-select-options button{display:block;width:100%;box-sizing:border-box;padding:9px 10px;border:0;border-radius:0;background:transparent;color:var(--tw-text);font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer;}',
    '.equipment-balance .op-custom-select .op-select-options button:hover,.equipment-balance .op-custom-select .op-select-options button.active,' +
      '.crafting-editor .op-custom-select .op-select-options button:hover,.crafting-editor .op-custom-select .op-select-options button.active{color:var(--tw-accent);background:var(--tw-accent-soft);}'
  ];
  var CRAFTING = [
    '.crafting-editor{grid-column:1/-1;min-width:0;color:var(--tw-text);}',
    '.crafting-editor p{line-height:1.5;color:var(--tw-text-muted);}',
    '.crafting-editor button,.crafting-editor input,.crafting-editor select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-field-line);padding:9px;border-radius:4px;max-width:100%;}',
    '.crafting-editor button{cursor:pointer;}',
    '.crafting-editor button:hover{border-color:var(--tw-accent-line);}',
    '.crafting-editor button:disabled{opacity:.45;cursor:default;}',
    '.crafting-editor .ce-tabs,.crafting-editor .ce-filters,.crafting-editor .ce-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0;}',
    '.crafting-editor .ce-tabs [aria-selected=true],.crafting-editor .selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.crafting-editor .ce-filters > input{flex:1;min-width:180px;}',
    '.crafting-editor .ce-filters > .op-custom-select{flex:0 1 250px;}',
    '.crafting-editor .ce-ingredient > .op-custom-select{flex:1;min-width:0;}',
    '.crafting-editor .ce-layout{display:grid;grid-template-columns:minmax(220px, .8fr) minmax(340px, 1.5fr);gap:20px;}',
    '.crafting-editor .ce-list,.crafting-editor .ce-editor{max-height:55vh;overflow-y:auto;}',
    '.crafting-editor .ce-list > button{display:block;width:100%;text-align:left;margin:5px 0;}',
    '.crafting-editor small{display:block;overflow-wrap:anywhere;color:var(--tw-text-dim);margin-top:5px;}',
    '.crafting-editor .ce-editor{padding:18px;border:1px solid var(--tw-field-line);border-radius:4px;}',
    '.crafting-editor h3{margin-top:0;}',
    '.crafting-editor h4{margin:18px 0 9px;color:var(--tw-accent);font-weight:500;}',
    '.crafting-editor fieldset{border:0;padding:0;margin:0;min-width:0;}',
    '.crafting-editor .ce-ingredient{display:flex;gap:7px;align-items:center;margin:7px 0;}',
    '.crafting-editor .ce-ingredient > button:first-child,.crafting-editor .ce-ingredient > select{flex:1;text-align:left;min-width:0;overflow-wrap:anywhere;}',
    '.crafting-editor .ce-ingredient > input{width:85px;}',
    '.crafting-editor label > input[type=number],.crafting-editor label > select{display:block;margin-top:7px;}',
    '.crafting-editor .ce-compare{margin-top:18px;padding:0 12px;border:1px solid var(--tw-line);overflow-wrap:anywhere;}',
    '.crafting-editor .ce-picker{padding:12px;border:1px solid var(--tw-accent-line);margin-top:14px;}',
    '.crafting-editor .ce-picker > div{max-height:230px;overflow-y:auto;}',
    '.crafting-editor .ce-picker > div > button{display:block;width:100%;text-align:left;margin-top:5px;}',
    '.crafting-editor .ce-error,.crafting-editor .ce-success{padding:12px;margin:12px 0;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.crafting-editor .ce-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '.crafting-editor details{margin-top:15px;}',
    '.crafting-editor details summary{cursor:pointer;}',
    '@media (max-width: 1050px){.crafting-editor .ce-layout{grid-template-columns:1fr;}}'
  ];
  var EQUIPMENT = [
    '.equipment-balance{color:var(--tw-text);}',
    '.equipment-balance p{line-height:1.6;color:var(--tw-text-muted);}',
    '.equipment-balance button,.equipment-balance input,.equipment-balance select{font:inherit;color:inherit;background:var(--tw-field);border:1px solid var(--tw-line);padding:10px;border-radius:4px;}',
    '.equipment-balance button{cursor:pointer;}',
    '.equipment-balance button:hover{border-color:var(--tw-accent-line);}',
    '.equipment-balance button:disabled{opacity:.45;cursor:default;}',
    '.equipment-balance .eb-filters{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:18px 0;}',
    '.equipment-balance .eb-filters > input{flex:1;min-width:220px;}',
    '.equipment-balance .eb-filters > .op-custom-select{flex:0 1 250px;}',
    '.equipment-balance .eb-layout{display:grid;grid-template-columns:minmax(250px, 1fr) minmax(260px, 1fr);gap:22px;}',
    '.equipment-balance .eb-list{max-height:54vh;overflow:auto;}',
    '.equipment-balance .eb-list > button{display:grid;grid-template-columns:1fr auto;gap:5px 12px;width:100%;text-align:left;margin-bottom:5px;}',
    '.equipment-balance .eb-list > button strong{font-weight:500;}',
    '.equipment-balance .eb-list > button small{grid-column:1;color:var(--tw-text-dim);overflow-wrap:anywhere;}',
    '.equipment-balance .eb-list > button span{grid-column:2;grid-row:1/3;align-self:center;color:var(--tw-accent);}',
    '.equipment-balance .eb-list > button.selected{background:var(--tw-accent-soft);border-color:var(--tw-accent-line);}',
    '.equipment-balance .eb-list-header{padding:8px 0;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor{padding:20px;border:1px solid var(--tw-line);border-radius:4px;align-self:start;}',
    '.equipment-balance .eb-editor h3{margin-top:0;}',
    '.equipment-balance .eb-editor code{overflow-wrap:anywhere;color:var(--tw-text-dim);}',
    '.equipment-balance .eb-editor label{display:block;margin-bottom:8px;}',
    '.equipment-balance .eb-editor input{width:100%;box-sizing:border-box;}',
    '.equipment-balance .eb-editor dl{display:grid;grid-template-columns:1fr auto;gap:12px;}',
    '.equipment-balance .eb-editor dd{color:var(--tw-accent);}',
    '.equipment-balance .eb-actions,.equipment-balance .eb-pages{display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap;}',
    '.equipment-balance .eb-error,.equipment-balance .eb-success{margin:12px 0;padding:12px;border:1px solid var(--tw-bad);color:var(--tw-bad-text);}',
    '.equipment-balance .eb-success{border-color:var(--tw-ok);color:var(--tw-ok-text);}',
    '@media (max-width: 1000px){.equipment-balance .eb-layout{grid-template-columns:1fr;}}'
  ];
  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i];
      if (s) { for (var k in s) { if (own(s, k)) { t[k] = s[k]; } } }
    }
    return t;
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function later(fn, ms) { try { return setTimeout(fn, ms); } catch (e) { return 0; } }
  function stopLater(id) { if (id) clearTimeout(id); }
  var ANSWERS = ['ownerPanelSpellDamageState', 'ownerPanelEquipmentState', 'ownerPanelEquipmentResult', 'ownerPanelCraftingState', 'ownerPanelCraftingResult', 'ownerPanelCraftingChoices'];
  var hearing = {};
  function on(type, fn) {
    (hearing[type] = hearing[type] || []).push(fn);
    return function () { hearing[type] = (hearing[type] || []).filter(function (f) { return f !== fn; }); };
  }
  function emit(type, detail) {
    (hearing[type] || []).slice().forEach(function (fn) {
      try { fn(detail); } catch (e) { console.log('[menu] ' + type + ' threw: ' + e); }
    });
  }
  if (typeof window.addEventListener === 'function') {
    ANSWERS.forEach(function (type) {
      window.addEventListener(type, function (ev) { emit(type, ev ? ev.detail : undefined); });
    });
  }
  var PACKAGE_REQUESTS = {
    ownerPanelSpellDamageQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageQuery', p); },
    ownerPanelSpellDamageSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageSave', p); },
    ownerPanelEquipmentQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentQuery', p); },
    ownerPanelEquipmentSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentSave', p); },
    ownerPanelCraftingQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingQuery', p); },
    ownerPanelCraftingSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingSave', p); }
  };
  function send(type, payload) {
    if (!own(PACKAGE_REQUESTS, type)) return;
    try { PACKAGE_REQUESTS[type](payload); }
    catch (err) { console.log('[menu] Could not send engine panel request: ' + type + ': ' + err); }
  }
  function h(tag, props) {
    var kids = [];
    (function add(list) {
      for (var i = 0; i < list.length; i++) {
        var k = list[i];
        if (k === null || k === undefined || k === false || k === true || k === '') continue;
        if (Array.isArray(k)) { add(k); continue; }
        kids.push(typeof k === 'object' ? k : { t: '#', v: String(k) });
      }
    })(Array.prototype.slice.call(arguments, 2));
    return { t: tag, p: props || {}, c: kids };
  }
  function sameNode(node, v) {
    if (!node) return false;
    if (v.t === '#') return node.nodeType === 3;
    if (node.nodeType !== 1 || node.tagName !== v.t.toUpperCase()) return false;
    if ((node.__key || '') !== (v.p.key === undefined || v.p.key === null ? '' : String(v.p.key))) return false;
    if (v.t === 'input' && (node.getAttribute('type') || '') !== String(v.p.type || '')) return false;
    return true;
  }
  function handler(node, name) {
    return function (ev) {
      var e = ev || {};
      if (!e.target) e.target = node;
      if (typeof e.preventDefault !== 'function') { e.preventDefault = function () {}; }
      if (typeof e.stopPropagation !== 'function') { e.stopPropagation = function () {}; }
      // A form never leaves the page: the game's browser would load it again.
      if (name === 'onsubmit') { e.preventDefault(); }
      var fn = node.__on && node.__on[name];
      return fn ? fn(e) : undefined;
    };
  }
  function setProps(node, next, prev) {
    var k;
    for (k in prev) {
      if (!own(prev, k) || own(next, k)) continue;
      if (k.indexOf('on') === 0) { node.__on[k] = null; node[k] = null; }
      else if (k === 'className') node.className = '';
      else if (k === 'disabled') node.disabled = false;
      else if (k === 'checked') node.checked = false;
      else if (k !== 'key' && k !== 'ref' && k !== 'value') node.removeAttribute(k);
    }
    for (k in next) {
      if (!own(next, k)) continue;
      var v = next[k];
      if (k === 'key') { node.__key = v === undefined || v === null ? '' : String(v); }
      else if (k === 'ref') { /* handed the element after it is laid */ }
      else if (k.indexOf('on') === 0) {
        node.__on = node.__on || {};
        node.__on[k] = v || null;
        if (!node[k] || !node[k].__menu) { node[k] = handler(node, k); node[k].__menu = true; }
      }
      else if (k === 'className') { if (node.className !== String(v || '')) node.className = String(v || ''); }
      else if (k === 'value') {
        // A box's value is its state; an option's is its attribute, which the select's value is then matched against.
        if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') setValue(node, v);
        else if (node.tagName !== 'SELECT') { var sv = v === null || v === undefined ? '' : String(v); if (node.getAttribute('value') !== sv) node.setAttribute('value', sv); }
      }
      else if (k === 'checked') { node.checked = !!v; }
      else if (k === 'disabled') { node.disabled = !!v; }
      else if (v === null || v === undefined || v === false) { node.removeAttribute(k); }
      else { var s = v === true ? '' : String(v); if (node.getAttribute(k) !== s) node.setAttribute(k, s); }
    }
  }
  /* A controlled box, as React keeps one: the state's value, unless the box being typed in already reads as it. */
  function setValue(node, v) {
    var want = v === null || v === undefined ? '' : String(v);
    var have = String(node.value === undefined || node.value === null ? '' : node.value);
    if (have === want) return;
    var typing = document.activeElement === node;
    if (typing && node.getAttribute('type') === 'number' && have !== '' && Number(have) === Number(want)) return;
    node.value = want;
  }
  function make(v) {
    if (v.t === '#') return document.createTextNode(v.v);
    var node = document.createElement(v.t);
    if (v.t === 'input' && v.p.type) node.setAttribute('type', String(v.p.type));
    node.__on = {};
    setProps(node, v.p, {});
    node.__p = v.p;
    layKids(node, v.c);
    if (v.t === 'select' && own(v.p, 'value')) setValue(node, v.p.value);
    if (typeof v.p.ref === 'function') v.p.ref(node);
    return node;
  }
  function layKids(parent, list) {
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var cur = parent.childNodes[i] || null;
      if (sameNode(cur, v)) {
        if (v.t === '#') { if (cur.nodeValue !== v.v) cur.nodeValue = v.v; }
        else {
          setProps(cur, v.p, cur.__p || {});
          cur.__p = v.p;
          layKids(cur, v.c);
          if (v.t === 'select' && own(v.p, 'value')) setValue(cur, v.p.value);
          if (typeof v.p.ref === 'function') v.p.ref(cur);
        }
      } else {
        parent.insertBefore(make(v), cur);
      }
    }
    while (parent.childNodes.length > list.length) parent.removeChild(parent.childNodes[list.length]);
  }
  /*
    A panel's effects, as React's useEffect: fx(panel, name, deps, fn) runs
    fn after the draw when deps changed since the last one, with the cleanup
    fn returned last time run first. Unmounting a panel runs every cleanup.
  */
  var pendingFx = [];
  function fx(panel, name, deps, fn) {
    var e = panel.fx[name];
    var changed = !e || !deps || e.deps.length !== deps.length || deps.some(function (d, i) { return d !== e.deps[i]; });
    if (changed) pendingFx.push({ panel: panel, name: name, deps: deps || [], fn: fn });
  }
  function runFx() {
    var list = pendingFx; pendingFx = [];
    list.forEach(function (p) {
      if (p.panel.gone) return;
      var e = p.panel.fx[p.name];
      if (e && e.cleanup) { try { e.cleanup(); } catch (x) { console.log('[menu] Could not clean up editor effect: ' + x); } }
      var cleanup = p.fn();
      p.panel.fx[p.name] = { deps: p.deps, cleanup: typeof cleanup === 'function' ? cleanup : null };
    });
  }
  function newPanel() { return { fx: {}, gone: false }; }
  function unmountPanel(panel) {
    if (!panel || panel.gone) return;
    panel.gone = true;
    for (var k in panel.fx) {
      if (own(panel.fx, k) && panel.fx[k].cleanup) { try { panel.fx[k].cleanup(); } catch (x) { console.log('[menu] Could not close editor effect: ' + x); } }
    }
  }
  /* The package's useUiText: the English text, with {0}, {1} ... filled in. */
  function ui(text, args) {
    var s = String(text === undefined || text === null ? '' : text);
    if (args) s = s.replace(/\{(\d+)\}/g, function (m, k) { return args[k] !== undefined ? String(args[k]) : m; });
    return s;
  }
  ui.language = 'en';
  function localTime(at) { try { return new Date(at).toLocaleString(ui.language); } catch (e) { return String(at); } }
  var SPELL_DAMAGE_MAX = 10000;
  function validSpellDamage(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= SPELL_DAMAGE_MAX; }
  var EQUIPMENT_VALUE_MAX = { WEAP: 32767, AMMO: 32767 };
  function validEquipmentValue(kind, v) {
    return (kind === 'WEAP' || kind === 'AMMO') && typeof v === 'number' && Math.floor(v) === v && v >= 0 && v <= EQUIPMENT_VALUE_MAX[kind];
  }
  function equipmentIdentity(desc) {
    if (typeof desc !== 'string' || desc.length > 300) return undefined;
    var m = /^([0-9a-f]{1,6}):([^\\/:\x00-\x1f]+\.(?:esm|esp|esl))$/i.exec(desc);
    return m ? { localId: parseInt(m[1], 16), plugin: m[2] } : undefined;
  }
  var CRAFTING_PAGE = 20;
  function craftInteger(v, min, max) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max; }
  function validCraftingValue(kind, raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || kind !== 'recipe') return false;
    var v = raw;
    var lower = function (s) { return String(s).toLowerCase(); };
    var uniq = function (list) { var seen = {}; return list.every(function (x) { var k = lower(x); if (seen[k]) return false; seen[k] = true; return true; }); };
    return typeof v.enabled === 'boolean' && !!equipmentIdentity(v.output) && !!equipmentIdentity(v.station) &&
      craftInteger(v.count, 1, 65535) && Array.isArray(v.inputs) && v.inputs.length >= 1 && v.inputs.length <= 32 &&
      v.inputs.every(function (i) { return i && equipmentIdentity(i.desc) && craftInteger(i.count, 1, 100000); }) &&
      uniq(v.inputs.map(function (i) { return i.desc; })) &&
      (v.replaceNativeConditions === undefined || (v.replaceNativeConditions === true && Array.isArray(v.gates) && v.gates.length > 0)) &&
      (v.gates === null || (Array.isArray(v.gates) && v.gates.length <= 16 && v.gates.every(function (g) { return !!equipmentIdentity(g); }) && uniq(v.gates)));
  }
  // ------------------------------------------------------------ PanelSelect.tsx --
  /*
    "HTML popup: Skyrim CEF does not reliably draw native select popups."
    One list is open at a time; a mouse press anywhere else shuts it.
  */
  var openSelect = '', openSelectRoot = null;
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', function (ev) {
      if (!openSelect) return;
      if (openSelectRoot && ev && ev.target && openSelectRoot.contains && openSelectRoot.contains(ev.target)) return;
      openSelect = ''; openSelectRoot = null; redraw();
    });
  }
  function PanelSelect(id, o) {
    var labels = o.labels || {};
    var disabled = !!o.disabled;
    if (disabled && openSelect === id) { openSelect = ''; }
    var open = openSelect === id;
    var name = function (v) { return own(labels, v) && labels[v] !== undefined && labels[v] !== null ? labels[v] : null; };
    return h('div', { className: 'op-custom-select ' + (open ? 'open' : ''), ref: function (node) { if (openSelect === id) openSelectRoot = node; } },
      h('button', { type: 'button', 'aria-label': o.ariaLabel, 'aria-expanded': open ? 'true' : 'false', className: 'op-select-trigger',
                    disabled: disabled || !o.options.length,
                    onclick: function () { openSelect = open ? '' : id; redraw(); },
                    onkeydown: function (e) { if (e.key === 'Escape' && openSelect === id) { openSelect = ''; e.stopPropagation(); redraw(); } } },
        h('span', null, name(o.value) !== null ? name(o.value) : (o.value || o.placeholder)),
        h('span', { className: 'op-select-arrow' }, '⌄')),
      open && h('div', { className: 'op-select-options' }, o.options.map(function (option) {
        return h('button', { type: 'button', key: option, className: option === o.value ? 'active' : '',
                             onclick: function () { o.onChange(option); openSelect = ''; redraw(); } },
          name(option) !== null ? name(option) : option);
      })));
  }
  // ------------------------------------------------------------ SpellDamagePanel.tsx --
  function SpellDamagePanel() {
    var P = newPanel();
    var s = { filter: { search: '', onlyChanged: false }, search: '', state: null, edit: null, pending: false, message: '', request: '' };
    function sendRequest(type, payload) {
      s.request = 'spell-damage-' + Date.now() + '-' + Math.random();
      s.pending = true; s.message = '';
      send(type, assign({}, payload, { requestId: s.request }));
      redraw();
    }
    function query(next, page) { s.filter = next; sendRequest('ownerPanelSpellDamageQuery', assign({}, next, { page: page || 0 })); }
    function receive(detail) {
      if (!s.request || !detail || detail.requestId !== s.request) return;
      s.request = ''; s.pending = false; s.message = detail.message || '';
      if (detail.ok) { s.state = detail; s.edit = null; }
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () { var off = on('ownerPanelSpellDamageState', receive); query({ search: '', onlyChanged: false }); return off; });
      fx(P, 'wait', [s.pending], function () {
        if (!s.pending) return undefined;
        var timer = later(function () { s.request = ''; s.pending = false; s.message = 'No response. Refresh and try again.'; redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var state = s.state, edit = s.edit;
      var selected = state && edit ? (state.rows || []).filter(function (r) { return r.desc === edit.desc; })[0] : undefined;
      var editedDamage = edit && edit.value.trim() ? Number(edit.value) : NaN;
      var save = function (reset) {
        if (!state || !selected || (!reset && !validSpellDamage(editedDamage))) return;
        sendRequest('ownerPanelSpellDamageSave', assign({}, s.filter, { page: state.page, session: state.session,
          expectedRevision: state.revision, desc: selected.desc, reset: reset }, reset ? {} : { value: editedDamage }));
      };
      return h('div', { className: 'op-pane' },
        // The package's line, with the house rule's one word changed: "character" for the word it bans.
        h('p', null, ui('Base damage is calculated before character and dual-casting multipliers and ward absorption. For concentration spells, the value applies per hit.')),
        h('form', { className: 'op-searchbar', onsubmit: function () { query(assign({}, s.filter, { search: s.search })); } },
          h('input', { className: 'op-search', 'aria-label': ui('Find spell'), placeholder: ui('Spell name, Editor ID or Form ID'),
            maxlength: 100, disabled: s.pending, value: s.search, oninput: function (e) { s.search = e.target.value; redraw(); } }),
          h('button', { disabled: s.pending, type: 'submit', onclick: function (e) { e.preventDefault(); query(assign({}, s.filter, { search: s.search })); } }, ui('Search')),
          h('button', { disabled: s.pending, type: 'button', onclick: function () { query(s.filter, state && state.page); } }, ui('Refresh')),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.pending,
            onchange: function (e) { query({ search: s.search, onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only'))),
        s.message && h('p', { role: 'status' }, ui(s.message)),
        selected && h('form', { className: 'op-searchbar', onsubmit: function () { save(false); } },
          h('label', null, ui('Base damage'), ' ', h('input', { className: 'op-search', type: 'number', min: 0, max: SPELL_DAMAGE_MAX, step: 'any',
            value: edit ? edit.value : '', disabled: s.pending,
            oninput: function (e) { s.edit = { desc: selected.desc, value: e.target.value }; redraw(); } })),
          h('button', { type: 'submit', disabled: s.pending || !validSpellDamage(editedDamage), onclick: function (e) { e.preventDefault(); save(false); } }, ui('Save')),
          h('button', { type: 'button', disabled: s.pending || !selected.overridden, onclick: function () { save(true); } }, ui('Reset to default'))),
        state && [
          (state.rows || []).length ? h('table', { className: 'op-table' },
            h('thead', null, h('tr', null, h('th', null, ui('Spell')), h('th', null, ui('Default')), h('th', null, ui('Base damage')))),
            h('tbody', null, state.rows.map(function (row) {
              return h('tr', { key: row.desc },
                h('td', null, h('button', { className: 'op-linkish', type: 'button', disabled: s.pending,
                  'aria-pressed': String(!!selected && selected.desc === row.desc), title: row.editorId,
                  onclick: function () { s.edit = { desc: row.desc, value: String(row.value) }; redraw(); } }, row.name), ' ', h('small', null, row.desc)),
                h('td', null, String(row.original)), h('td', null, String(row.value)));
            }))) : h('p', null, ui('No spells found.')),
          state.pages > 1 && h('div', { className: 'op-searchbar' },
            h('button', { type: 'button', disabled: s.pending || state.page === 0, onclick: function () { query(s.filter, state.page - 1); } }, ui('Previous')),
            h('span', null, (state.page + 1) + ' / ' + state.pages),
            h('button', { type: 'button', disabled: s.pending || state.page + 1 >= state.pages, onclick: function () { query(s.filter, state.page + 1); } }, ui('Next')))
        ]);
    }
    return { panel: P, render: render, dirty: function () {
      if (!s.edit || !s.state || s.pending) return false;
      var row = (s.state.rows || []).filter(function (r) { return r.desc === s.edit.desc; })[0];
      return !!row && String(row.value) !== s.edit.value;
    } };
  }
  // ------------------------------------------------------------ EquipmentBalancePanel.tsx --
  function EquipmentBalancePanel() {
    var P = newPanel();
    var s = { filter: { search: '', kind: '', plugin: '', onlyChanged: false, page: 0 }, state: null, selected: null, value: '',
              message: '', failed: false, loading: false, saving: false, requestId: 0, saveId: null };
    var prefix = 'equip-' + Date.now() + '-' + Math.random(), next = 0;
    function nextRequest() { return prefix + ':' + (++next); }
    var displayValue = function (base) { return base === null || base === undefined ? ui('Automatic') : String(base); };
    function query() {
      s.loading = true;
      send('ownerPanelEquipmentQuery', assign({}, s.filter, { requestId: (s.requestId = nextRequest()) }));
      redraw();
    }
    function receive(page) {
      if (!page || page.requestId !== s.requestId) return;
      s.loading = false;
      if (!page.ok) { s.failed = true; s.message = page.message || ui('Could not load items.'); redraw(); return; }
      s.state = page;
      var want = s.selected && s.selected.desc;
      var next = (page.rows || []).filter(function (r) { return r.desc === want; })[0] || (page.rows || [])[0] || null;
      s.selected = next; s.value = !next || next.value === null || next.value === undefined ? '' : String(next.value);
      redraw();
    }
    function result(response) {
      if (!response || response.requestId !== s.saveId) return;
      s.saving = false; s.saveId = null;
      s.failed = !response.ok; s.message = response.message || '';
      if (!response.ok) query(); else redraw();
    }
    function setFilter(next) { s.filter = next; redraw(); }
    function changeFilter(patch) { s.selected = null; setFilter(assign({}, s.filter, patch, { page: 0 })); }
    function choose(row) { s.selected = row; s.value = row.value === null || row.value === undefined ? '' : String(row.value); s.message = ''; redraw(); }
    function save(reset) {
      var state = s.state, selected = s.selected;
      if (!state || !selected || s.saving || s.loading) return;
      var numeric = s.value.trim() === '' ? NaN : Number(s.value);
      if (!reset && !validEquipmentValue(selected.kind, numeric)) {
        s.failed = true; s.message = ui('Enter an integer from 0 to {0}.', { 0: EQUIPMENT_VALUE_MAX[selected.kind] }); redraw(); return;
      }
      s.saving = true; s.message = '';
      s.saveId = s.requestId = nextRequest();
      send('ownerPanelEquipmentSave', { filter: s.filter, requestId: s.saveId, session: state.session, expectedRevision: state.revision,
        desc: selected.desc, kind: selected.kind, value: numeric, reset: reset });
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelEquipmentState', receive), b = on('ownerPanelEquipmentResult', result);
        return function () { a(); b(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      fx(P, 'wait', [s.loading, s.saving], function () {
        if (!s.loading && !s.saving) return;
        var timer = later(function () { s.loading = false; s.saving = false; s.failed = true; s.message = 'No server response. Refresh to check the current state.'; redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var state = s.state, selected = s.selected;
      var pages = Math.max(1, Math.ceil(((state && state.total) || 0) / 40));
      var types = { WEAP: ui('Weapon'), AMMO: ui('Ammunition') };
      return h('div', { className: 'equipment-balance' },
        h('div', { className: 'eb-filters' },
          h('input', { 'aria-label': ui('Search items'), placeholder: ui('Search name, EditorID or FormID'), value: s.filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          PanelSelect('eb-kind', { ariaLabel: ui('Item type'), placeholder: ui('All item types'), value: s.filter.kind, disabled: s.saving,
            options: ['', 'WEAP', 'AMMO'], labels: { '': ui('All item types'), WEAP: ui('Weapons'), AMMO: ui('Arrows and bolts') },
            onChange: function (kind) { changeFilter({ kind: kind }); } }),
          PanelSelect('eb-plugin', { ariaLabel: ui('Source mod'), placeholder: ui('All mods'), value: s.filter.plugin, disabled: s.saving,
            options: [''].concat((state && state.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only')),
          h('button', { disabled: s.saving || s.loading, onclick: query }, ui('Refresh'))),
        s.message && h('div', { className: s.failed ? 'eb-error' : 'eb-success', role: s.failed ? 'alert' : 'status' }, s.message),
        h('div', { className: 'eb-layout' },
          h('div', { className: 'eb-list', 'aria-busy': String(s.loading) },
            h('div', { className: 'eb-list-header' }, s.loading ? ui('Loading…') : ui('{0} items', { 0: (state && state.total) || 0 })),
            state && (state.rows || []).map(function (row) {
              var id = equipmentIdentity(row.desc);
              return h('button', { key: row.desc, disabled: s.saving || s.loading, className: selected && selected.desc === row.desc ? 'selected' : '',
                onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, types[row.kind] + ' · ' + (id ? id.plugin : '')),
                h('span', null, row.overridden ? displayValue(row.original) + ' → ' + displayValue(row.value) : displayValue(row.original)));
            }),
            state && !(state.rows || []).length && !s.loading && h('p', null, ui('No items match this filter.')),
            h('div', { className: 'eb-pages' },
              h('button', { disabled: s.saving || s.loading || !state || state.page <= 0,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page - 1 })); } }, ui('Previous')),
              h('span', null, (((state && state.page) || 0) + 1) + ' / ' + pages),
              h('button', { disabled: s.saving || s.loading || !state || state.page + 1 >= pages,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page + 1 })); } }, ui('Next')))),
          selected && h('div', { className: 'eb-editor' },
            h('h3', null, selected.name), h('code', null, selected.desc),
            h('dl', null, h('dt', null, ui('Mod base value')), h('dd', null, displayValue(selected.original)),
              h('dt', null, ui('Current server base value')), h('dd', null, displayValue(selected.value))),
            h('label', { 'for': 'equipment-base-value' }, ui('New base damage')),
            h('input', { id: 'equipment-base-value', type: 'number', min: '0', max: EQUIPMENT_VALUE_MAX[selected.kind], step: '1',
              value: s.value, disabled: s.saving || s.loading, oninput: function (e) { s.value = e.target.value; redraw(); } }),
            h('div', { className: 'eb-actions' },
              h('button', { disabled: s.saving || s.loading, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              h('button', { disabled: s.saving || s.loading || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            selected.kind === 'AMMO' && h('p', null, ui('The shot\'s damage changes by the difference from the arrow\'s original base damage.')),
            // The package's line, with the house rule's one word changed: "character" for the word it bans.
            selected.kind !== 'AMMO' && h('p', null, ui('Applies to all copies of the item. Perks, spells and combat multipliers are calculated separately, so inventory values vary by character. Staff spell damage is excluded.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')))));
    }
    return { panel: P, render: render, dirty: function () {
      return !!s.selected && !s.saving && String(s.selected.value) !== s.value;
    } };
  }
  // ------------------------------------------------------------ CraftingEditorPanel.tsx --
  var numberValue = function (raw) { return String(raw).trim() === '' ? NaN : Number(raw); };
  var inputValue = function (v) { return isFinite(v) && v !== null ? v : ''; };
  function CraftingEditorPanel() {
    var P = newPanel();
    var s = { filter: { kind: 'recipe', search: '', profession: '', plugin: '', onlyChanged: false, onlyAmmo: false, page: 0, includeOriginalRecipes: false },
              page: null, selected: null, draft: null, draftPerk: '', loading: false, saving: false, message: '', failed: false,
              picker: null, choiceSearch: '', choices: [], choiceLoading: false, labels: {} };
    var sequence = 0, prefix = 'craft-' + Date.now() + '-' + Math.random();
    var rowRequest = '', saveRequest = '', choiceRequest = '';
    var nextId = function () { return prefix + ':' + (++sequence); };
    function query() {
      s.loading = true; rowRequest = nextId();
      send('ownerPanelCraftingQuery', assign({}, s.filter, { requestId: rowRequest }));
      redraw();
    }
    function selectRow(row) {
      s.selected = row; s.draft = row ? copy(row.value) : null;
      s.draftPerk = row && row.originalRecipe && row.originalRecipe.perk !== undefined && row.originalRecipe.perk !== null ? row.originalRecipe.perk : '';
    }
    function choose(row) { selectRow(row); s.picker = null; s.message = ''; redraw(); }
    function onState(response) {
      if (!response || response.requestId !== rowRequest) return;
      s.loading = false;
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load recipes.'); redraw(); return; }
      s.page = response; s.labels = assign({}, s.labels, response.refs || {});
      var key = s.selected ? s.selected.kind + ':' + s.selected.desc : '';
      var rows = response.rows || [];
      selectRow(rows.filter(function (r) { return r.kind + ':' + r.desc === key; })[0] || rows[0] || null);
      redraw();
    }
    function onResult(response) {
      if (!response || response.requestId !== saveRequest) return;
      // Failed saves preserve the draft; refreshing is an explicit action.
      saveRequest = ''; s.saving = false; s.failed = !response.ok; s.message = response.message || '';
      redraw();
    }
    function onChoices(response) {
      if (!response || response.requestId !== choiceRequest) return;
      s.choiceLoading = false; s.choices = response.ok ? (response.rows || []) : [];
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load items.'); }
      redraw();
    }
    function changeFilter(patch) {
      selectRow(null); s.picker = null; s.loading = true;
      rowRequest = ''; // Old responses cannot populate a different tab during debounce.
      s.filter = assign({}, s.filter, patch, { page: 0 });
      redraw();
    }
    function changePage(number) {
      selectRow(null); s.picker = null; s.loading = true; rowRequest = '';
      s.filter = assign({}, s.filter, { page: number });
      redraw();
    }
    function showPicker(value) { s.picker = value; s.choiceSearch = ''; redraw(); }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelCraftingState', onState), b = on('ownerPanelCraftingResult', onResult), c = on('ownerPanelCraftingChoices', onChoices);
        return function () { a(); b(); c(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      fx(P, 'picker', [s.picker, s.choiceSearch], function () {
        if (!s.picker) return undefined;
        var picker = s.picker, search = s.choiceSearch;
        choiceRequest = '';
        s.choiceLoading = true; s.choices = [];
        redraw();
        var timer = later(function () {
          choiceRequest = nextId();
          send('ownerPanelCraftingQuery', { target: 'choices', choiceKind: picker.kind, search: search, requestId: choiceRequest });
        }, 250);
        return function () { stopLater(timer); };
      });
      fx(P, 'wait', [s.loading, s.saving, s.choiceLoading], function () {
        if (!s.loading && !s.saving && !s.choiceLoading) return undefined;
        var timer = later(function () {
          s.loading = false; s.saving = false; s.choiceLoading = false; s.failed = true;
          s.message = ui('No server response. Refresh to check the current state.'); redraw();
        }, 15000);
        return function () { stopLater(timer); };
      });
      var page = s.page, selected = s.selected, draft = s.draft, filter = s.filter;
      var recipe = selected && selected.kind === 'recipe' ? draft : null;
      var originalRecipe = selected ? selected.originalRecipe : undefined;
      var missingReplacementPerk = !!recipe && recipe.replaceNativeConditions === true && !(recipe.gates && recipe.gates.length);
      var materials = recipe;
      var patchRecipe = function (patch) { s.draft = assign({}, recipe, patch); redraw(); };
      var patchMaterials = function (inputs) { s.draft = assign({}, materials, { inputs: inputs }); redraw(); };
      var pick = function (choice) {
        var picker = s.picker;
        if (!picker) return;
        var l = assign({}, s.labels); l[choice.desc] = choice.name; s.labels = l;
        if (picker.kind === 'station' && recipe) s.draft = assign({}, recipe, { station: choice.desc });
        else if (picker.output && recipe) s.draft = assign({}, recipe, { output: choice.desc });
        else if (materials && picker.index !== undefined) {
          s.draft = assign({}, materials, { inputs: materials.inputs.map(function (input, i) { return i === picker.index ? assign({}, input, { desc: choice.desc }) : input; }) });
        } else if (materials) s.draft = assign({}, materials, { inputs: materials.inputs.concat([{ desc: choice.desc, count: 1 }]) });
        s.picker = null; choiceRequest = '';
        s.choiceLoading = false;
        redraw();
      };
      var save = function (reset) {
        if (!selected || !page || s.saving || s.loading) return;
        if (originalRecipe && (reset || !page.originalRecipes)) return;
        if (!reset && (!validCraftingValue(selected.kind, draft) || (originalRecipe && recipe && recipe.count > 1000))) {
          s.failed = true; s.message = ui('Check the recipe. Use positive whole numbers for ingredient quantities and output counts.'); redraw(); return;
        }
        s.saving = true; s.message = ''; saveRequest = nextId(); rowRequest = saveRequest;
        var payload = { session: page.session, expectedRevision: page.revision, requestId: saveRequest,
          kind: selected.kind, desc: selected.desc, value: draft, reset: reset, filter: s.filter };
        if (originalRecipe && page.originalRecipes) {
          payload.originalRecipe = { id: originalRecipe.id, perk: s.draftPerk, session: page.originalRecipes.session, expectedRevision: page.originalRecipes.revision };
        }
        send('ownerPanelCraftingSave', payload);
        redraw();
      };
      var gateLabels = {};
      ((page && page.globals) || []).forEach(function (g) { gateLabels[g.desc] = g.name; });
      var perkLabels = {};
      ((originalRecipe && originalRecipe.perks) || []).forEach(function (p) { perkLabels[p.id] = p.name; });
      var name = function (desc) { return s.labels[desc] || gateLabels[desc] || desc; };
      var describe = function (kind, value, perk) {
        var v = value;
        var conditions = perk ? perkLabels[perk] || perk : v.gates === null ? ui('Mod conditions preserved')
          : (v.gates || []).length ? v.gates.map(name).join(' + ') : v.replaceNativeConditions ? ui('Choose perk') : ui('No perk requirement');
        return ui('{0} · {1} → {2} ×{3} · {4} · {5}', { 0: v.enabled ? ui('On') : ui('Off'),
          1: v.inputs.map(function (i) { return name(i.desc) + ' ×' + i.count; }).join(' + '), 2: name(v.output), 3: v.count, 4: name(v.station), 5: conditions });
      };
      var disabled = s.loading || s.saving;
      var total = (page && page.total) || 0;
      var history = !originalRecipe && selected && page ? (page.history || []).filter(function (item) { return item.desc === selected.desc && item.kind === selected.kind; }) : [];
      return h('div', { className: 'crafting-editor' },
        h('p', null, ui('Edit crafting recipes for the entire server.')),
        h('div', { className: 'ce-tabs', role: 'tablist', 'aria-label': ui('Editing section') },
          [['recipe', ui('Recipes')]].map(function (pair) {
            return h('button', { key: pair[0], role: 'tab', 'aria-selected': String(filter.kind === pair[0]), disabled: s.saving,
              onclick: function () { changeFilter({ kind: pair[0], profession: '', onlyAmmo: false }); } }, ui(pair[1]));
          })),
        h('div', { className: 'ce-filters' },
          h('input', { 'aria-label': ui('Search recipes'), placeholder: ui('Search name or record name'), value: filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          filter.kind === 'recipe' && PanelSelect('ce-profession', { ariaLabel: ui('Profession'), placeholder: ui('All professions'), value: filter.profession,
            disabled: s.saving, options: [''].concat((page && page.professions) || []), labels: { '': ui('All professions') },
            onChange: function (profession) { changeFilter({ profession: profession }); } }),
          PanelSelect('ce-plugin', { ariaLabel: ui('Recipe source mod'), placeholder: ui('All mods'), value: filter.plugin, disabled: s.saving,
            options: [''].concat((page && page.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          filter.kind === 'recipe' && h('label', null, h('input', { type: 'checkbox', checked: filter.onlyAmmo, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyAmmo: !!e.target.checked }); } }), ' ', ui('Arrows and bolts')),
          h('label', null, h('input', { type: 'checkbox', checked: filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified')),
          h('button', { disabled: disabled, onclick: query }, ui('Refresh'))),
        s.message && h('div', { role: s.failed ? 'alert' : 'status', className: s.failed ? 'ce-error' : 'ce-success' }, s.message),
        h('div', { className: 'ce-layout' },
          h('div', { className: 'ce-list', 'aria-busy': String(s.loading) },
            h('p', null, s.loading ? ui('Loading…') : ui('{0} records', { 0: total })),
            page && (page.rows || []).map(function (row) {
              return h('button', { key: row.kind + ':' + row.desc, className: selected && selected.desc === row.desc && selected.kind === row.kind ? 'selected' : '',
                disabled: disabled, onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, row.profession || ui('Recipe'), row.overridden ? ui(' · Edited') : ''));
            }),
            page && !(page.rows || []).length && !s.loading && h('p', null, ui('No records match this filter.')),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || !page || page.page === 0, onclick: function () { changePage(page.page - 1); } }, ui('Previous')),
              h('span', null, (((page && page.page) || 0) + 1) + ' / ' + Math.max(1, Math.ceil(total / CRAFTING_PAGE))),
              h('button', { disabled: disabled || !page || (page.page + 1) * CRAFTING_PAGE >= page.total, onclick: function () { changePage(page.page + 1); } }, ui('Next')))),
          selected && draft && h('div', { className: 'ce-editor' }, h('h3', null, selected.name), h('small', null, selected.editorId),
            h('fieldset', { disabled: disabled },
              recipe && h('label', null, h('input', { type: 'checkbox', checked: recipe.enabled, onchange: function (e) { patchRecipe({ enabled: !!e.target.checked }); } }),
                ' ', ui('Recipe enabled')),
              materials && [
                h('h4', null, ui('Materials')),
                materials.inputs.map(function (input, i) {
                  return h('div', { className: 'ce-ingredient', key: i },
                    h('button', { 'aria-label': ui('Material {0}', { 0: i + 1 }), onclick: function () { showPicker({ kind: 'item', index: i }); } }, name(input.desc)),
                    h('input', { 'aria-label': ui('Material {0} count', { 0: i + 1 }), type: 'number', min: '1', max: '100000', value: inputValue(input.count),
                      oninput: function (e) { patchMaterials(materials.inputs.map(function (item, index) { return index === i ? assign({}, item, { count: numberValue(e.target.value) }) : item; })); } }),
                    h('button', { 'aria-label': ui('Remove material {0}', { 0: i + 1 }), disabled: materials.inputs.length <= 1,
                      onclick: function () { patchMaterials(materials.inputs.filter(function (_, index) { return index !== i; })); } }, ui('Delete')));
                }),
                h('button', { disabled: materials.inputs.length >= 32, onclick: function () { showPicker({ kind: 'item' }); } }, ui('Add material'))
              ],
              recipe && [
                h('h4', null, ui('Crafting result')),
                h('div', { className: 'ce-ingredient' }, originalRecipe ? h('span', null, name(recipe.output))
                  : h('button', { onclick: function () { showPicker({ kind: 'item', output: true }); } }, name(recipe.output)),
                  h('input', { 'aria-label': ui('Output count'), type: 'number', min: '1', max: originalRecipe ? 1000 : 65535, value: inputValue(recipe.count),
                    oninput: function (e) { patchRecipe({ count: numberValue(e.target.value) }); } })),
                h('h4', null, ui('Crafting station')), h('button', { onclick: function () { showPicker({ kind: 'station' }); } }, name(recipe.station)),
                h('h4', null, ui('Required profession perks')),
                originalRecipe ? PanelSelect('ce-perk', { ariaLabel: ui('Required perk'), placeholder: ui('Choose perk'), value: s.draftPerk, disabled: disabled,
                  options: Object.keys(perkLabels), labels: perkLabels, onChange: function (v) { s.draftPerk = v; redraw(); } })
                : [
                  selected.canReplaceNativeConditions && (!selected.gateEditable || recipe.replaceNativeConditions) && h('label', null,
                    h('input', { type: 'checkbox', checked: recipe.replaceNativeConditions === true, onchange: function (e) {
                      patchRecipe(e.target.checked ? { replaceNativeConditions: true, gates: [] }
                        : { replaceNativeConditions: undefined, gates: selected.original.gates });
                    } }), ' ', ui('Replace original conditions')),
                  recipe.replaceNativeConditions && h('p', null, ui('Selected perks replace the mod conditions. Choose at least one perk.')),
                  !selected.gateEditable && !recipe.replaceNativeConditions ? h('p', null, ui('This recipe\'s complex mod conditions are preserved.')) : [
                    (recipe.gates || []).map(function (desc, index) {
                      return h('div', { className: 'ce-ingredient', key: index },
                        PanelSelect('ce-gate-' + index, { ariaLabel: ui('Required perk {0}', { 0: index + 1 }), placeholder: ui('Choose perk'), value: desc, disabled: disabled,
                          options: ((page && page.globals) || []).map(function (g) { return g.desc; }), labels: gateLabels,
                          onChange: function (next) { patchRecipe({ gates: (recipe.gates || []).map(function (gate, i) { return i === index ? next : gate; }) }); } }),
                        h('button', { onclick: function () { patchRecipe({ gates: recipe.gates.filter(function (_, i) { return index !== i; }) }); } }, ui('Remove')));
                    }),
                    h('button', { disabled: ((recipe.gates && recipe.gates.length) || 0) >= 16 || !((page && page.globals) || []).some(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; }),
                      onclick: function () {
                        var free = page.globals.filter(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; })[0];
                        patchRecipe({ gates: (recipe.gates || []).concat([free.desc]) });
                      } }, ui('Add perk requirement')),
                    !(recipe.gates && recipe.gates.length) && !recipe.replaceNativeConditions && h('p', null, ui('No perk required. Other crafting rules apply.'))
                  ]
                ]
              ],
              s.picker && h('div', { className: 'ce-picker' }, h('h4', null, s.picker.kind === 'station' ? ui('Choose station') : ui('Choose item')),
                h('input', { 'aria-label': ui('Search available items'), placeholder: ui('Name or record name'), value: s.choiceSearch,
                  oninput: function (e) { s.choiceSearch = e.target.value; redraw(); } }),
                h('button', { onclick: function () { s.picker = null; s.choiceLoading = false; choiceRequest = ''; redraw(); } }, ui('Close')),
                h('div', { 'aria-busy': String(s.choiceLoading) }, s.choiceLoading ? ui('Searching…') : s.choices.length ? s.choices.map(function (choice) {
                  return h('button', { key: choice.desc, onclick: function () { pick(choice); } }, choice.name, h('small', null, choice.editorId));
                }) : h('p', null, ui('No matching records found.'))))),
            h('div', { className: 'ce-compare' }, h('h4', null, ui('Change preview')),
              h('p', null, h('b', null, ui('Current:')), ' ', describe(selected.kind, selected.value, originalRecipe && originalRecipe.perk)),
              h('p', null, h('b', null, ui('New:')), ' ', describe(selected.kind, draft, originalRecipe ? s.draftPerk : undefined))),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || missingReplacementPerk, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              !originalRecipe && h('button', { disabled: disabled || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            // The package's line, with the house rule's one word changed: "everyone" for the word it bans.
            h('p', null, ui('Changes are sent to everyone. Close and reopen any crafting menu.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')),
            !originalRecipe && h('details', null, h('summary', null, ui('Change history')), history.map(function (item) {
              return h('div', { key: item.revision }, h('p', null, localTime(item.at) + ' · ' + item.by),
                h('button', { disabled: disabled, onclick: function () { s.draft = copy((item.before && item.before.value) || selected.original); redraw(); } },
                  ui('Load values from before this change')));
            })))));
    }
    return { panel: P, render: render, dirty: function () {
      return !!s.selected && !s.saving &&
        (JSON.stringify(s.selected.value) !== JSON.stringify(s.draft) ||
         (s.selected.originalRecipe && String(s.selected.originalRecipe.perk || '') !== String(s.draftPerk || '')));
    } };
  }
  var enginePanel = null, engineDrawing = false, engineDrawAgain = false;
  function unmountEngine() {
    if (enginePanel) unmountPanel(enginePanel.inst.panel);
    enginePanel = null; openSelect = ''; openSelectRoot = null;
  }
  function mountEngine(key) {
    if (enginePanel && enginePanel.key === key) {
      var oldNav = S.elBody.querySelector('.rule-subnav');
      var nextNav = ruleSubnav(key);
      if (oldNav) oldNav.remove();
      if (nextNav) S.elBody.insertBefore(nextNav,enginePanel.host);
      redraw(); return;
    }
    unmountEngine(); S.elBody.textContent = '';
    var subnav = ruleSubnav(key);
    if (subnav) S.elBody.appendChild(subnav);
    var host = el('div', 'op-root'); S.elBody.appendChild(host);
    var inst = key === 'crafting' ? CraftingEditorPanel() : key === 'equipment' ? EquipmentBalancePanel() : SpellDamagePanel();
    enginePanel = {key: key, inst: inst, host: host};
    redraw();
  }
  function redraw() {
    if (!S.shown || !enginePanel) return;
    if (engineDrawing) { engineDrawAgain = true; return; }
    engineDrawing = true;
    try {
      var draws = 0;
      do {
        engineDrawAgain = false;
        if (!enginePanel) break;
        layKids(enginePanel.host, [enginePanel.inst.render()]); runFx();
      } while (engineDrawAgain && ++draws < 25);
    } finally { engineDrawing = false; }
  }

  K.css(PALETTE.concat(MECHANICS, SELECT, CRAFTING, EQUIPMENT).join('\n'));
  K.page({
    name: 'engine',
    // The editor keeps its own drawing in the body, so the menu does not empty it first.
    keeps: {panel: function (t) { mountEngine(t.key); }},
    unmount: unmountEngine,
    dirty: function () { return !!(enginePanel && enginePanel.inst.dirty && enginePanel.inst.dirty()); }
  });
})();
