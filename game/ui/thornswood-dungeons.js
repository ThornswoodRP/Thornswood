'use strict';
/*
  Built dungeons (the Server Mechanics package's dungeons, 14 Dec 2026): the
  dungeon panel and the zone title, plain HTML in place of the package's
  React (DungeonCatalogPanel, DungeonContentPanel, DungeonZoneTitle and its
  reducer). Patrick's answers: anybody may build a dungeon, and the server
  spawns its enemies.

  THE CONTRACT with thornswood-front.js and the server, the shape the
  dungeon door and ride panels use:

    window.thornswoodDungeons = { open, close, isOpen, setData, setZone }
    page -> plugin  'dungeons:ready' | 'dungeons:opened' | 'dungeons:closed'
    page -> server  '/dungeons <verb> ...' through window.thornswoodNet.say;
                    the panel sends them, nobody types them (/dungeons alone
                    opens it).

  setData draws the view the dungeons block sends on thornswoodDungeons
  (viewFor in game/gamemode/dungeons.ts); open false closes the panel.
  setZone draws the zone title from thornswoodDungeonZone: { sequence,
  payload }, payload null when you leave. The title is the package's: big
  in the middle for a moment, then small at the top right, with the tier,
  how many of its enemies are down, and the time until it opens again. It
  never takes the keyboard or the mouse.
*/
(function () {
  if (window.thornswoodDungeons) { return; }

  var ID = 'ts-dungeons';
  var ZID = 'ts-dungeon-zone';
  var INTRO_MS = 3200;
  var EXIT_MS = 450;
  var data = null;
  var shown = false;
  var root = null;
  var zroot = null;
  var zone = { sequence: 0, visible: false, payload: null };
  var zoneTimer = 0, zoneCount = 0, zoneEnds = 0;
  var confirmDelete = '', escHost=null, closingForChest=false, panelClock=0;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'dungeons:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { window.thornswoodNet.say(line); return true; }
    } catch (e) { /* the line is not sent; the server's view never comes */ }
    return false;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /* One word on the line: the panel never sends a space inside an argument but the last. */
  function word(s) { return String(s == null ? '' : s).replace(/\s+/g, '_'); }

  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:var(--text,#d9cfb4)}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + '.esc-embedded{position:relative;inset:auto;z-index:auto;display:block;background:none;width:100%;height:100%;min-width:0;color:var(--menu-ink,#d9cfb4)}',
    '#' + ID + '.esc-embedded .panel{width:100%;height:100%;max-width:none;background:none;border:0;outline:0;box-shadow:none;grid-template-rows:1fr}',
    '#' + ID + '.esc-embedded .panel>h2,#' + ID + '.esc-embedded .foot{display:none}',
    '#' + ID + '.esc-embedded .cols{grid-template-columns:minmax(180px,32%) minmax(0,1fr);height:100%}',
    '#' + ID + ' .panel{width:980px;max-width:calc(100vw - 48px);height:calc(100vh - 96px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid var(--edge,rgba(198,170,109,.42));outline:1px solid var(--line,rgba(198,170,109,.14));outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:16px 24px 12px;font-size:24px;font-weight:normal;color:var(--bright,#f6e9c8);border-bottom:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' .cols{display:grid;grid-template-columns:320px 1fr;min-height:0}',
    '#' + ID + ' .list,#' + ID + ' .detail{overflow:auto;padding:14px 18px;font-size:15px;line-height:1.4}',
    '#' + ID + ' .list{border-right:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' .row{display:block;width:100%;text-align:left;margin:0 0 6px;text-transform:none;letter-spacing:0}',
    '#' + ID + ' .row.sel{border-color:var(--acc,#e9d19b);background:var(--line,rgba(198,170,109,.18))}',
    '#' + ID + ' .row small{display:block;color:var(--dim,rgba(217,207,180,.7))}',
    '#' + ID + ' h3{margin:14px 0 6px;font-weight:normal;font-size:17px;color:var(--acc,#e9d19b);letter-spacing:.06em;text-transform:uppercase}',
    '#' + ID + ' p{margin:0 0 8px}',
    '#' + ID + ' .said{padding:8px 12px;margin-bottom:10px;border:1px solid var(--edge,rgba(198,170,109,.42));background:var(--panel,rgba(0,0,0,.30));color:var(--bright,#f6e9c8)}',
    '#' + ID + ' .said.bad{border-color:var(--bad,#b0533c)}',
    '#' + ID + ' .line{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 6px}',
    '#' + ID + ' label{display:flex;gap:6px;align-items:center}',
    '#' + ID + ' input,#' + ID + ' select{font-family:inherit;font-size:14px;background:var(--field,rgba(0,0,0,.35));color:var(--bright,#f6e9c8);',
    '  border:1px solid var(--edge,rgba(198,170,109,.42));padding:3px 6px}',
    '#' + ID + ' input[type=number]{width:90px}',
    '#' + ID + ' .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 14px}',
    '#' + ID + ' .foot{padding:10px 24px;border-top:1px solid var(--line,rgba(198,170,109,.22));display:flex;gap:10px;justify-content:flex-end}',
    '#' + ID + ' button{font-family:inherit;cursor:pointer;border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.25));color:var(--acc,#e9d19b);',
    '  padding:5px 10px;font-size:14px;letter-spacing:.1em;text-transform:uppercase}',
    '#' + ID + ' button.go{background:var(--acc,#c6aa6d);border-color:var(--acc,#e9d19b);color:var(--acc-ink,#1b1205)}',
    '#' + ID + ' button:disabled{opacity:.45}',
    '#' + ID + ' .warn{color:var(--bad,#e3a98f)}',
    '#' + ZID + '{position:fixed;z-index:11800;top:10.5vh;left:50%;width:min(820px,76vw);transform:translateX(-50%);',
    '  color:var(--text,#e8dfca);text-align:center;pointer-events:none;display:none;font-family:"Palatino Linotype",Palatino,Georgia,serif;',
    '  text-shadow:0 2px 2px #000,0 0 18px rgba(0,0,0,.9)}',
    '#' + ZID + '.on{display:block}',
    '#' + ZID + ' .rule{display:grid;grid-template-columns:1fr 10px 1fr;align-items:center;gap:13px;color:var(--acc,rgba(186,159,91,.82))}',
    '#' + ZID + ' .rule span{height:1px;background:currentColor}',
    '#' + ZID + ' .rule i{width:7px;height:7px;border:1px solid currentColor;transform:rotate(45deg)}',
    '#' + ZID + ' h2{margin:13px 0 8px;font-size:44px;font-weight:normal;letter-spacing:.18em;text-transform:uppercase}',
    '#' + ZID + ' .progress{margin:4px 0;color:var(--dim,#c9b98c);font-size:14px;letter-spacing:.08em}',
    '#' + ZID + ' .cooldown{color:var(--dim,rgba(210,201,180,.75));font-size:13px;letter-spacing:.2em;text-transform:uppercase}',
    '#' + ZID + ' .cooldown b{color:var(--edge,#bca365);font-weight:normal;margin-left:10px}',
    '#' + ZID + '.compact{top:4vh;left:97%;width:min(360px,34vw);transform:translateX(-100%)}',
    '#' + ZID + '.compact h2{font-size:20px;margin:8px 0 5px;letter-spacing:.13em}',
    '#' + ZID + '.leaving{opacity:0}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML = '<div class="panel" role="dialog"><h2>Dungeons</h2><div class="cols"><div class="list"></div><div class="detail"></div></div>' +
      '<div class="foot"><button data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target && e.target.getAttribute('data-enter')) { act(e.target.getAttribute('data-enter'), e.target); } });
  }
  function buildZone() {
    if (zroot) { return; }
    build();
    zroot = document.createElement('section');
    zroot.id = ZID;
    zroot.setAttribute('role', 'status');
    zroot.setAttribute('aria-live', 'polite');
    document.body.appendChild(zroot);
  }
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else if(host.thornswoodHtml!==html){host.thornswoodHtml=html;host.innerHTML=html;}
  }
  function val(name) {
    var el = root.querySelector('[name="' + name + '"]');
    if (!el) { return ''; }
    if (!el.value && el.tagName === 'SELECT') {
      // A list nobody touched is on its first choice.
      var first = el.querySelector('option');
      return first ? String(first.getAttribute('value') || '') : '';
    }
    return el.value;
  }
  function checked(name) { var el = root.querySelector('[name="' + name + '"]'); return !!(el && el.checked); }

  // ------------------------------------------------------------ the panel --
  function rowHtml(r, sel) {
    var state = r.enabled ? 'On' : r.verified ? 'Walked, off' : 'Draft';
    return '<button class="row' + (sel ? ' sel' : '') + '" data-row-key="' + esc(r.id) + '" data-do="view" data-id="' + esc(r.id) + '">' +
      esc(r.name) + '<small>' + esc(r.kindWord) + ', tier ' + r.tier + ', ' + state + (r.owner ? ', by ' + esc(r.owner) : '') +
      ' \u00b7 ' + r.points + ' points, ' + r.chests + ' chests</small>' + (r.status&&r.status!=='draft'?'<small>'+esc(r.status)+(r.total?' · '+esc(r.defeated)+' / '+esc(r.total)+' down':'')+(r.cooldownEndsAt?'<span data-dungeon-end="'+Number(r.cooldownEndsAt)+'"></span>':'')+'</small>':'')+'</button>';
  }
  function listHtml(d) {
    var out = '';
    if (d.said) { out += '<div class="said' + (d.ok ? '' : ' bad') + '">' + esc(d.said) + '</div>'; }
    if (d.error) { out += '<div class="said bad">' + esc(d.error) + '</div>'; }
    out += '<h3>A new dungeon</h3><p>It starts where you stand. You may hold ' + (d.max ? d.max.own : 5) + '.</p>' +
      '<div class="line"><select name="kind" aria-label="What kind of place">' + (d.kinds || []).map(function (k) { return '<option value="' + esc(k.key) + '">' + esc(k.name) + '</option>'; }).join('') + '</select>' +
      '<input name="newname" aria-label="Its name" maxlength="80" placeholder="Its name" data-enter="create"><button data-do="create">Make it</button></div>';
    out += '<h3>' + (d.admin || d.embedded&&d.staff ? 'Every dungeon' : 'Your dungeons') + ' (' + d.total + ')</h3>';
    if (d.admin || d.embedded&&d.staff) {
      out += '<div class="line"><input name="search" aria-label="Search" value="' + esc(d.search) + '" placeholder="Search" data-enter="search"><button data-do="search">Search</button></div>';
    }
    var sel = d.detail ? d.detail.id : '';
    out += (d.rows || []).map(function (r) { return rowHtml(r, r.id === sel); }).join('') || '<p>None yet.</p>';
    if (d.admin) {
      out += '<h3>Admin</h3><p>Draft every interior the dungeon loot gives a tier. Nothing anybody built is changed.</p>' +
        '<div class="line"><button data-do="scan">Draft the dungeon places</button></div>' +
        '<p>Set every dungeon the search finds, for their next run:</p><div class="line">' +
        '<label>Tier <input type="number" name="bulkTier" min="1" max="5" step="1"></label>' +
        '<label>Health <input type="number" name="bulkHealth" min="0.1" max="20" step="0.1"></label>' +
        '<label>Damage <input type="number" name="bulkDamage" min="0.1" max="20" step="0.1"></label>' +
        '<button data-do="bulk">Set them</button></div>';
    }
    return out;
  }
  function settingsHtml(x, d) {
    return '<div class="grid">' + (d.settings || []).map(function (s) {
      return '<label>' + esc(s.label) + ' <input type="number" name="set-' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' +
        (s.integer ? 1 : 0.1) + '" value="' + esc(x.settings[s.key]) + '"' + (x.may ? '' : ' disabled') + '></label>';
    }).join('') + '</div>' + (d.admin?'<div class="line"><span>Offered tiers</span>'+[1,2,3,4,5].map(function(t){return '<label><input type="checkbox" name="offered-'+t+'"'+((x.offeredTiers||[x.tier]).indexOf(t)>=0?' checked':'')+'> '+t+'</label>';}).join('')+'</div>':'');
  }
  function detailHtml(d) {
    var x = d.detail;
    if (!x) { return '<p>Choose a dungeon, or make one. Stand where an enemy should wait and add a point; add the chests that pay; walk it once; turn it on.</p>' + contentHtml(d); }
    var out = '<h3>' + esc(x.name) + '</h3><p>' + esc(x.kindWord) + ', tier ' + x.tier + ', by ' + esc(x.owner || 'nobody') + '. ' +
      (x.enabled ? 'It is on.' : x.verified ? 'Walked and off.' : 'A draft: it needs a walk before it can be turned on.') + '</p>';
    if (x.sourceChanged) { out += '<p class="warn">The load order changed since it was walked. Walk it again.</p>'; }
    if (x.progress) {
      out += '<p>This run: ' + esc(x.progress.status) + ', ' + x.progress.defeated + ' of ' + x.progress.total + ' enemies down' +
        (x.progress.cooldownEndsAt ? '<span data-dungeon-end="'+Number(x.progress.cooldownEndsAt)+'"></span>' : '') + '.</p>';
      if (x.progress.error) { out += '<p class="warn">' + esc(x.progress.error) + '</p>'; }
      if (x.progress.recoveryReason && d.admin) {
        out += '<div class="line"><button data-do="recover">Back up and close the failed run</button></div><p>Its progress resets with no reward.</p>';
      }
    }
    var may = x.may, draft = may && !x.enabled && !x.progress;
    out += '<div class="line">';
    if (may) { out += '<button class="go" data-do="' + (x.enabled ? 'disable' : 'enable') + '"' + (!x.enabled && !x.verified ? ' disabled' : '') + '>' + (x.enabled ? 'Turn off' : 'Turn on') + '</button>'; }
    if (may && !x.enabled) { out += x.walk && x.walk.status === 'checking' ? '<button data-do="stop">Stop the walk</button>' : '<button data-do="validate">Check the layout</button>'; }
    if (d.staff) { out += '<button data-do="teleport">Go there</button>'; }
    if (draft) { out += '<button data-do="delete">' + (confirmDelete === x.id ? 'Delete it for good' : 'Delete') + '</button>'; }
    out += '</div>';
    if (x.walk) {
      out += '<p>The walk: ' + esc(x.walk.status) + ', ' + x.walk.checked + ' of ' + x.walk.total + ' checked. ' + esc(x.walk.message) + '</p>';
      if (x.walk.remaining && x.walk.remaining.length) { out += '<p>Still to reach: ' + esc(x.walk.remaining.join(', ')) + '</p>'; }
    }
    out += '<h3>Enemy points (' + x.points.length + ')</h3>';
    if (draft) {
      out += '<div class="line"><select name="role" aria-label="Which enemy"><option value="normal">An enemy</option><option value="elite">A stronger enemy</option>' +
        '<option value="boss">The boss</option></select><button data-do="point">Add a point where I stand</button></div>';
    }
    out += x.points.map(function (p) {
      return '<div class="line" data-row-key="' + esc(p.id) + '">' + esc(p.id) + ': ' + esc(p.monster) + (p.role !== 'normal' ? ' (' + esc(p.role) + ')' : '') +
        (draft ? ' <button data-do="unpoint" data-id="' + esc(p.id) + '">Take out</button>' : '') + '</div>';
    }).join('');
    out += '<h3>Reward chests (' + x.chests.length + ')</h3>';
    if (draft) { out += '<div class="line"><button data-do="chest">' + (x.picking ? 'Press E on a chest now' : 'Add a chest') + '</button></div>'; }
    out += x.chests.map(function (c) {
      return '<div class="line" data-row-key="' + esc(c.id) + '">' + esc(c.kind === 'barrel' ? 'A barrel' : 'A chest') + ' (' + esc(c.id) + ')' +
        (draft ? ' <button data-do="unchest" data-id="' + esc(c.id) + '">Take out</button>' : '') + '</div>';
    }).join('');
    out += '<h3>Its enemies</h3><div class="line"><select name="theme" aria-label="Theme"' + (may ? '' : ' disabled') + '>' + (d.themes || []).map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === x.themeId ? ' selected' : '') + '>' + esc(t.name) + '</option>';
    }).join('') + '</select>' + (may ? '<button data-do="theme">Use this theme</button>' : '') + '</div>' +
      '<p>' + esc(x.monsters.map(function (m) { return m.name; }).join(', ')) + '. No people and no Dragon Priest; Dwemer machines only in a Dwarven ruin.</p>';
    if (x.replaced || x.protectedActors) { out += '<p>The world\'s own enemies switched off while it runs: ' + x.replaced + '; kept: ' + x.protectedActors + '.</p>'; }
    out += '<h3>Settings, for its next run</h3>' + settingsHtml(x, d) + (may ? '<div class="line"><button data-do="set">Save the settings</button></div>' : '');
    out += '<p>Every chest and barrel rolls its own loot from its loot tier once the last enemy is down. Tier and the multipliers are separate.</p>';
    if (x.warnings && x.warnings.length) { out += '<p class="warn">' + esc(x.warnings.join(', ')) + '</p>'; }
    return out + contentHtml(d);
  }
  function contentHtml(d) {
    if (!d.admin) { return ''; }
    var out = '<h3>Themes</h3>' + (d.themes || []).map(function (t) {
      return '<p data-row-key="theme-' + esc(t.id) + '">' + esc(t.name) + (t.dwarvenOnly ? ' (Dwarven ruins only)' : '') + ': ' + esc(t.monsters.join(', ')) + '</p>';
    }).join('');
    out += '<div class="line"><input name="themeId" aria-label="Theme id" placeholder="theme id" maxlength="80"><input name="themeName" aria-label="Theme name" placeholder="Its name" maxlength="100">' +
      '<label><input type="checkbox" name="themeDwarven"> Dwarven ruins only</label></div><div class="line">' +
      (d.monsterChoices || []).map(function (m) { return '<label><input type="checkbox" name="mon-' + esc(m.key) + '"> ' + esc(m.name) + '</label>'; }).join('') +
      '</div><div class="line"><button data-do="themesave">Save the theme</button><button data-do="themedelete">Delete the theme</button></div>';
    out += '<h3>Loot tiers</h3>' + (d.lootTiers || []).map(function (t) {
      var p = function (k) { var x = t[k]; return k + ' ' + Math.round(x.fillChance * 100) + '% full, ' + x.items.length + ' items, else ' + x.fallback.count + ' of ' + x.fallback.baseId.toString(16); };
      return '<p data-row-key="tier-' + t.tier + '">Tier ' + t.tier + ': ' + esc(p('chest')) + '; ' + esc(p('barrel')) + '</p>';
    }).join('');
    out += '<div class="line"><label>Tier <input type="number" name="ltTier" min="1" max="999" step="1"></label><select name="ltKind" aria-label="Chest or barrel"><option value="chest">Chest</option>' +
      '<option value="barrel">Barrel</option></select><label>Full % <input type="number" name="ltFill" min="0" max="100" step="1" value="90"></label>' +
      '<label>Else <input name="ltFallback" value="6f993:1" maxlength="20"></label></div>' +
      '<div class="line"><input name="ltItems" aria-label="Loot items" style="width:100%" placeholder="form id:least:most:chance %, ..." maxlength="600"></div>' +
      '<div class="line"><button data-do="tiersave">Save the loot tier</button></div>';
    return out;
  }
  function draw() {
    if (!root || !data) { return; }
    var subject = (data.detail ? data.detail.id + ':' + data.detail.revision : '') + ':' + (data.contentRevision || 0);
    put(root.querySelector('.list'), listHtml(data), 'list');
    put(root.querySelector('.detail'), detailHtml(data), subject);
    updateClock();
  }
  function updateClock(){
    if(!root||!shown)return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-dungeon-end]'),function(el){
      var left=Math.max(0,Math.ceil((Number(el.getAttribute('data-dungeon-end'))-Date.now())/1000));
      el.textContent=left?' · Opens again in '+duration(left):' · Ready to reopen';
    });
  }
  function startClock(){if(!panelClock)panelClock=setInterval(updateClock,500);}
  function stopClock(){if(panelClock)clearInterval(panelClock);panelClock=0;}

  function act(what, el) {
    var d = data || {};
    var x = d.detail || {};
    var at = word(x.id) + ' ' + (x.revision || 0);
    if (what !== 'delete') { confirmDelete = ''; }
    switch (what) {
      case 'close': close(); return;
      case 'view': net('/dungeons view ' + word(el.getAttribute('data-id')) + ' ' + (d.search || '')); return;
      case 'search': net('/dungeons view ' + word(x.id || '-') + ' ' + val('search')); return;
      case 'create': net('/dungeons create ' + word(val('kind')) + ' ' + val('newname')); return;
      case 'point': net('/dungeons point ' + at + ' ' + word(val('role'))); return;
      case 'unpoint': net('/dungeons unpoint ' + at + ' ' + word(el.getAttribute('data-id'))); return;
      case 'chest': closingForChest=!!escHost;net('/dungeons chest ' + at);close();return;
      case 'unchest': net('/dungeons unchest ' + at + ' ' + word(el.getAttribute('data-id'))); return;
      case 'theme': net('/dungeons theme ' + at + ' ' + word(val('theme'))); return;
      case 'set':
        net('/dungeons set ' + at + ' ' + (d.settings || []).map(function (s) { return s.key + '=' + Number(val('set-' + s.key)); }).join(' ') + (d.admin?' offeredTiers='+[1,2,3,4,5].filter(t=>checked('offered-'+t)).join(','):''));
        return;
      case 'validate': net('/dungeons validate ' + at); return;
      case 'stop': net('/dungeons stop'); return;
      case 'enable': net('/dungeons enable ' + at); return;
      case 'disable': net('/dungeons disable ' + at); return;
      case 'delete':
        if (confirmDelete !== x.id) { confirmDelete = x.id; draw(); return; }
        confirmDelete = ''; net('/dungeons delete ' + at); return;
      case 'teleport': net('/dungeons teleport ' + word(x.id)); close(); return;
      case 'recover': net('/dungeons recover ' + at + ' yes'); return;
      case 'scan': net('/dungeons scan'); return;
      case 'bulk': {
        var pairs = [];
        if (val('bulkTier')) { pairs.push('tier=' + Number(val('bulkTier'))); }
        if (val('bulkHealth')) { pairs.push('healthMultiplier=' + Number(val('bulkHealth'))); }
        if (val('bulkDamage')) { pairs.push('damageMultiplier=' + Number(val('bulkDamage'))); }
        if (pairs.length) { net('/dungeons bulk ' + word(d.search || '*') + ' ' + pairs.join(' ')); }
        return;
      }
      case 'themesave': {
        var mons = (d.monsterChoices || []).filter(function (m) { return checked('mon-' + m.key); }).map(function (m) { return m.key; });
        net('/dungeons themesave ' + d.contentRevision + ' ' + word(val('themeId')) + ' ' + (checked('themeDwarven') ? 1 : 0) + ' ' +
          (mons.join(',') || '-') + ' ' + val('themeName'));
        return;
      }
      case 'themedelete': net('/dungeons themedelete ' + d.contentRevision + ' ' + word(val('themeId'))); return;
      case 'tiersave': {
        var items = String(val('ltItems')).split(',').map(function (s) { return s.trim(); }).filter(function (s) { return !!s; }).map(function (s) {
          var q = s.split(':'); return [q[0], q[1], q[2], Number(q[3]) / 100].join(':');
        });
        net('/dungeons tiersave ' + d.contentRevision + ' ' + Number(val('ltTier')) + ' ' + word(val('ltKind')) + ' ' + Number(val('ltFill')) / 100 + ' ' +
          word(val('ltFallback')) + ' ' + (items.join(',') || '-'));
        return;
      }
    }
  }
  function onClick(e) {
    if (e.target === root) { close(); return; }
    var el = e.target && e.target.closest ? e.target.closest('[data-do]') : null;
    if (!el || el.disabled) { return; }
    act(el.getAttribute('data-do'), el);
  }

  function open() {
    if(escHost)return;
    build(); draw();
    if (shown) { return; }
    shown = true;
    root.className = 'on';startClock();updateClock();
    if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2')); }
    tell('opened');
  }
  function close() {
    if(escHost&&window.thornswoodMenu){window.thornswoodMenu.requestClose();return;}
    if (!shown) { return; }
    shown = false;stopClock();
    if (root) { root.className = ''; }
    if(!closingForChest)net('/dungeons close');
    closingForChest=false;
    tell('closed');
  }
  document.addEventListener('keydown', function (ev) { if (shown && !escHost && ev.key === 'Escape') { close(); } });

  // ------------------------------------------------------------ the zone title --
  function duration(total) {
    var s = Math.max(0, Math.ceil(total)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return h > 0 ? h + ':' + two(m) + ':' + two(r) : m + ':' + two(r);
  }
  function drawZone() {
    if (!zroot) { return; }
    var p = zone.payload;
    if (!p) { return; }
    var left = Math.max(0, Math.ceil((zoneEnds - Date.now()) / 1000));
    var tier = Number(p.tier) >= 1 && Number(p.tier) <= 5 ? Number(p.tier) : 0;
    var total = Math.max(0, Math.min(10000, Math.floor(Number(p.total) || 0)));
    var down = Math.max(0, Math.min(total, Math.floor(Number(p.defeated) || 0)));
    zroot.innerHTML = '<div class="rule" aria-hidden="true"><span></span><i></i><span></span></div><h2>' + esc(p.zoneName) + '</h2>' +
      (tier ? '<p class="progress">Tier ' + tier + (total ? ' \u00b7 ' + down + '/' + total : '') + '</p>' : '') +
      (left > 0 ? '<p class="cooldown">Opens again in<b>' + duration(left) + '</b></p>' : '')+
      (p.status!=='cooldown'&&Number.isInteger(p.chests)&&p.chests>0?'<p class="progress">Chests looted · '+esc(p.looted)+' / '+esc(p.chests)+'</p>':'')+
      (p.status!=='cooldown'&&p.partyInside>1?'<p class="progress">'+esc(p.partyInside)+' party members inside</p>':'')+
      (p.status!=='cooldown'&&Array.isArray(p.receipts)&&p.receipts.length?'<div class="progress">'+p.receipts.slice(-3).map(row=>'<div>'+esc(row.item)+' × '+esc(row.count)+' · '+esc(row.who)+'</div>').join('')+'</div>':'');
  }
  function setZone(v) {
    if (!v || typeof v !== 'object') { return; }
    buildZone();
    var p = v.payload && v.payload.protocolVersion === 3 ? v.payload : null;
    zone.sequence = v.sequence;
    clearTimeout(zoneTimer); clearInterval(zoneCount);
    if (!p) {
      zone.payload = zone.payload || null;
      zroot.className = 'on compact leaving';
      zoneTimer = setTimeout(function () { zroot.className = ''; zone.payload = null; }, EXIT_MS);
      return;
    }
    var same = zone.payload && zone.payload.zoneName === p.zoneName;
    zone.payload = p;
    zoneEnds = Date.now() + Math.max(0, Number(p.cooldownRemainingSeconds) || 0) * 1000;
    drawZone();
    if (!same) {
      zroot.className = 'on';
      zoneTimer = setTimeout(function () { zroot.className = 'on compact'; }, INTRO_MS);
    } else { zroot.className = 'on compact'; }
    if (zoneEnds > Date.now()) { zoneCount = setInterval(drawZone, 250); }
  }

  window.thornswoodDungeons = {
    attachEsc:function(host){
      build();
      if(shown&&!escHost){shown=false;stopClock();tell('closed');}
      escHost=host;host.appendChild(root);root.className='on esc-embedded';shown=true;startClock();
      data=null;root.querySelector('.list').textContent='Loading';root.querySelector('.detail').textContent='';
      root.querySelector('.list').thornswoodHtml='';root.querySelector('.detail').thornswoodHtml='';
      net('/dungeons esc');return true;
    },
    detachEsc:function(){
      if(!escHost)return;
      escHost=null;shown=false;stopClock();document.body.appendChild(root);root.className='';
      data=null;
      if(!closingForChest)net('/dungeons escclose');
      closingForChest=false;
    },
    open: function () { if (data && data.open) { open(); } },
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      if(d&&d.embedded){
        if(!escHost)return;
        if(!d.open){
          data=null;root.querySelector('.list').textContent='Dungeon access ended.';root.querySelector('.detail').textContent='';stopClock();
          if(d.revoked&&window.thornswoodMenu&&window.thornswoodMenu.revokeDungeonStaff)window.thornswoodMenu.revokeDungeonStaff();
          return;
        }
        if(!d.staff){data=null;root.querySelector('.list').textContent='Dungeon access ended.';root.querySelector('.detail').textContent='';stopClock();return;}
        data=d;draw();return;
      }
      if(escHost)return;
      data = d || null;
      if (!data || !data.open) { if (shown) { shown = false;stopClock();if (root) { root.className = ''; } tell('closed'); } return; }
      if (shown) { draw(); return; }
      open();
    },
    setZone: setZone
  };
  tell('ready');
})();
