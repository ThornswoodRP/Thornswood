'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The number settings staff change (XP, Rest, Fishing, Skill tree and the rest),
  drawn from the server menu block's own list of fields, and the row that ties
  Crafting's pages together and Combat's.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, fmt = K.fmt, drawFoot = K.drawFoot, navButton = K.navButton, draw = K.draw,
      choose = K.choose, tabOf = K.tabOf;

  var craftingKind = 'Mining';
  var treeRuleGroup = 'Skills';

  function ruleFamily(key) {
    if (['fishing', 'crafting', 'craftwork'].indexOf(key) >= 0) return 'Crafting';
    if (['equipment', 'spellDamage', 'combat-rules'].indexOf(key) >= 0) return 'Combat';
    return '';
  }
  function ruleSubnav(key) {
    var family = ruleFamily(key);
    if (!family || !S.character || S.character.creating) return null;
    var labels = family === 'Crafting' ? [['fishing','Fishing'],['crafting','Recipes']] : [['equipment','Weapons'],['spellDamage','Spells'],['combat-rules','Whole server']];
    if (family === 'Crafting' && tabOf('craftwork')) {
      var fields = S.view && S.view.pages && S.view.pages.craftwork && S.view.pages.craftwork.fields || [];
      ['Mining','Hunting','Farming','Woodcutting','Cooking'].forEach(function (kind) {
        if (fields.some(function (f) { return f.group === kind; })) labels.push(['craftwork',kind]);
      });
    }
    if (key === 'craftwork' && !labels.some(function (p) { return p[0] === key && p[1] === craftingKind; })) {
      var first = labels.find(function (p) { return p[0] === key; });
      if (first) craftingKind = first[1];
    }
    var row = el('div', 'rule-subnav');
    row.setAttribute('role','tablist');
    row.setAttribute('aria-label',family + ' settings');
    labels.forEach(function (pair) {
      if (!tabOf(pair[0])) return;
      var selected = key === pair[0] && (key !== 'craftwork' || craftingKind === pair[1]);
      var button = navButton(row,pair[1],selected,'data-rule-page',function () {
        if (pair[0] === 'craftwork') {
          craftingKind = pair[1];
          if (key === 'craftwork') { draw(true); return; }
        }
        choose(pair[0]);
      });
      button.classList.add('tsbtn');
    });
    return row;
  }
  function drawSettings(key) {
    var page = S.view && S.view.pages && S.view.pages[key];
    if (S.view && S.view.said) S.elBody.appendChild(el('div', 'said' + (S.view.ok === false ? ' no' : ''), String(S.view.said)));
    if (S.view && S.view.error) S.elBody.appendChild(el('div', 'said no', String(S.view.error)));
    if (!page) {
      var availableRules = ruleSubnav(key);
      if (availableRules) S.elBody.appendChild(availableRules);
      S.elBody.appendChild(el('p', 'lead', 'The server has not sent this tab yet.')); return;
    }
    if (!S.character || S.character.creating) S.elBody.appendChild(el('p', 'lead', String(page.lead || '')));
    if ((!S.character || S.character.creating) && S.view.changed && S.view.changed.at) {
      S.elBody.appendChild(el('p', 'lead', 'Last saved ' + String(S.view.changed.at).replace('T', ' ').slice(0, 16) + ' UTC' +
        (S.view.changed.by ? ', by ' + String(S.view.changed.by) : '') + '. Every save is in the staff log.'));
    }
    var mine = S.typed[key] || (S.typed[key] = {});
    var resetAll = false;
    var boxes = [];
    var table = el('table');
    var splitTreeRules=key==='treeRules'&&S.character&&!S.character.creating;
    if(splitTreeRules){
      var chips=el('div','row');chips.setAttribute('role','tablist');chips.setAttribute('aria-label','Skill tree settings');
      ['Skills','Unlocks','Points and changes'].forEach(function(name){
        var button=navButton(chips,name,treeRuleGroup===name,'data-tree-rule-page',function(){treeRuleGroup=name;draw(true);});button.classList.add('tsbtn');
      });S.elBody.appendChild(chips);
    }
    var group = null;
    var subnav = ruleSubnav(key);
    if (subnav) S.elBody.appendChild(subnav);
    (Array.isArray(page.fields) ? page.fields : []).forEach(function (f) {
      if (f.group !== group) {
        group = f.group;
        var hr = el('tr');
        if (subnav && key === 'craftwork' && group !== craftingKind) hr.style.display = 'none';
        if(splitTreeRules&&group!==treeRuleGroup)hr.style.display='none';
        hr.appendChild(el('th', '', String(group || '')));
        hr.appendChild(el('th', '', 'Value'));
        hr.appendChild(el('th', '', 'Its own'));
        table.appendChild(hr);
      }
      var tr = el('tr');
      if (subnav && key === 'craftwork' && f.group !== craftingKind) tr.style.display = 'none';
      if(splitTreeRules&&f.group!==treeRuleGroup)tr.style.display='none';
      tr.setAttribute('data-row-key', f.key);
      var name=el('td','',String(f.label));
      if(S.character&&!S.character.creating&&f.live)name.appendChild(el('span','tag','Live'));
      tr.appendChild(name);
      var td = el('td');
      var box = el('input');
      box.setAttribute('type', 'number');
      box.setAttribute('aria-label', String(f.label) + ', ' + String(f.unit));
      box.setAttribute('min', String(f.min)); box.setAttribute('max', String(f.max)); box.setAttribute('step', String(f.step));
      box.value = Object.prototype.hasOwnProperty.call(mine, f.key) ? mine[f.key] : fmt(f.value);
      box.oninput = function () {
        resetAll=false;
        if (box.value !== fmt(f.value)) mine[f.key] = box.value; else delete mine[f.key];
        if (S.character && !S.character.creating) updateDirty();
      };
      boxes.push({ f: f, box: box });
      td.appendChild(box);
      td.appendChild(document.createTextNode(' ' + String(f.unit)));
      tr.appendChild(td);
      tr.appendChild(el('td', 'dim', fmt(f.def)));
      table.appendChild(tr);
    });
    var row = el('div', 'row');
    var dirty = el('span','dim','');
    function updateDirty() { dirty.textContent = Object.keys(mine).length ? Object.keys(mine).length + ' unsaved' : 'Saved'; }
    var saveBtn = el('button', 'tsbtn primary', 'Save');
    saveBtn.onclick = function () {
      var pairs = [];
      for (var i = 0; i < boxes.length; i++) {
        var f = boxes[i].f, raw = String(boxes[i].box.value || '').trim(), n = Number(raw);
        if(S.character&&!S.character.creating&&!Object.prototype.hasOwnProperty.call(mine,f.key))continue;
        var why = (!raw || !isFinite(n)) ? String(f.label) + ' needs a number.'
          : (n < f.min || n > f.max) ? String(f.label) + ' is from ' + f.min + ' to ' + f.max + '.'
          : (f.integer && Math.floor(n) !== n) ? String(f.label) + ' is a whole number.' : '';
        if (why) {
          S.status = why + ' Nothing was sent.'; S.statusKind = 'no';
          if (key === 'craftwork' && subnav && f.group !== craftingKind) {
            craftingKind = f.group;
            draw(true);
            var invalidRow = S.elBody.querySelector('[data-row-key="' + f.key + '"] input');
            if (invalidRow) invalidRow.focus();
          } else if (splitTreeRules && f.group !== treeRuleGroup) {
            treeRuleGroup = f.group;
            draw(true);
            var treeRow = S.elBody.querySelector('[data-row-key="' + f.key + '"] input');
            if (treeRow) treeRow.focus();
          } else { drawFoot(); boxes[i].box.focus(); }
          return;
        }
        pairs.push(f.key + '=' + fmt(n));
      }
      var command=resetAll?'/menustaff reset '+key+' '+String(S.view.session)+' '+String(S.view.revision):'/menustaff save '+key+' '+String(S.view.session)+' '+String(S.view.revision)+' '+pairs.join(' ');
      if(command.length>8000){S.status='Too many edits for one save. Save one group at a time.';S.statusKind='no';drawFoot();return;}
      if (!net(command)) {
        S.status = 'Could not send the changes. Try again.'; S.statusKind = 'no'; drawFoot(); return;
      }
      S.typed[key] = {};
      mine = S.typed[key]; updateDirty();
      S.status = 'Sent. The server says here what it kept.'; S.statusKind = '';
      drawFoot();
    };
    var again = el('button', 'tsbtn', S.character && !S.character.creating ? 'Undo' : 'Draw again');
    again.onclick = function () { S.typed[key] = {}; S.status = ''; S.statusKind = ''; if (S.character && !S.character.creating) draw(true); else { drawFoot(); net('/menustaff view'); } };
    var own = el('button', 'tsbtn', S.character && !S.character.creating ? 'Reset' : 'Its own numbers');
    own.onclick = function () {
      var singleGroup = !!(subnav && key === 'craftwork');
      resetAll=!!(S.character&&!S.character.creating&&!singleGroup&&!splitTreeRules);
      boxes.forEach(function (b) {
        if ((singleGroup && b.f.group !== craftingKind) || (splitTreeRules && b.f.group !== treeRuleGroup)) return;
        b.box.value = fmt(b.f.def);
        if (b.box.value !== fmt(b.f.value)) mine[b.f.key] = b.box.value; else delete mine[b.f.key];
      });
      updateDirty();
      S.status = singleGroup ? craftingKind + ' defaults are ready to save.' : splitTreeRules ? treeRuleGroup + ' defaults are ready to save.' : 'Defaults are ready to save.'; S.statusKind = '';
      drawFoot();
    };
    row.appendChild(saveBtn); row.appendChild(again); row.appendChild(own);
    if (S.character && !S.character.creating) { row.appendChild(dirty); updateDirty(); }
    S.elBody.appendChild(row);
    S.elBody.appendChild(table);
  }
  function drawLater(t) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', String(t.label)));
    card.appendChild(el('div', 'desc', String(t.needs || 'Not ready yet.')));
    S.elBody.appendChild(card);
  }

  K.share({ruleFamily: ruleFamily, ruleSubnav: ruleSubnav});
  K.page({name: 'rules', views: {
    numbers: function (t) { drawSettings(t.key); },
    later: function (t) {
      var ruleNav = ruleSubnav(t.key);
      if (ruleNav) S.elBody.appendChild(ruleNav);
      drawLater(t);
    }
  }});
})();
