'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World, World move: the war's stage, proposed and then confirmed.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, whenOpens = K.whenOpens, drawFoot = K.drawFoot, officeSay = K.officeSay,
      officeButton = K.officeButton, officeRow = K.officeRow, draw = K.draw, whenLeave = K.whenLeave;

  /*
    THE WORLD, FOR STAFF (#513, Patrick, 17 Oct): server proposes, staff
    confirm. Where the world is, with its force when the stage names one and
    when it got there, the proposal waiting with when it was made and who
    made it while the server remembers (#2860: who moved the world is in the
    staff log, not here), and a button for every other stage to propose it. Confirm asks twice, because it moves the world for
    everybody. Everything here is the server's, under officePage.world, and
    the server checks staff again on every line.
  */
  var warSelection = '';
  var warDraft = null;
  function officeWorld(w) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'War stages'));
    var st = (w && w.stage) || {};
    var revision = w && w.catalogueRevision;
    var rows = w && Array.isArray(w.stages) ? w.stages : [];
    var selected = rows.find(function (row) { return row.id === warSelection; }) || rows.find(function (row) { return row.id === st.id; });
    card.appendChild(el('div', 'desc', 'Now: ' + String(st.name || st.id || '-') + (st.since ? ' · ' + whenOpens(Number(st.since)) : '')));
    if (w && w.catalogueError) card.appendChild(el('div', 'desc', w.catalogueError));
    var controls = el('div', 'row');
    rows.forEach(function (row) {
      var pick = el('button', 'tsbtn' + (selected && selected.id === row.id ? ' primary' : ''), row.name + (row.id === st.id ? ' · Now' : ''));
      pick.onclick = function () { whenLeave(function () { warSelection = row.id; warDraft = null; draw(true); }); };
      controls.appendChild(pick);
    });
    var canEdit = Number.isSafeInteger(revision) && !w.catalogueError;
    var add = el('button', 'tsbtn', 'Add a stage');
    add.disabled = !canEdit || !!warDraft;
    add.onclick = function () { warDraft = { revision:revision, action:'add', id:'', name:'', text:'', force:'' }; draw(true); };
    controls.appendChild(add); card.appendChild(controls);
    if (selected) {
      card.appendChild(el('div', 'name', selected.name));
      card.appendChild(el('div', 'desc', selected.text || ''));
      if (selected.force) officeRow(card, 'Force', selected.force, []);
      var edit = el('button', 'tsbtn', 'Edit'); edit.disabled = !canEdit || !!warDraft;
      edit.onclick = function () { warDraft = {revision:revision, action:'edit', id:selected.id, name:selected.name, text:selected.text || '', force:selected.force || ''}; draw(true); };
      var actions = [edit];
      if (selected.id !== st.id) actions.unshift(officeButton('Propose stage', '/world propose ' + selected.id));
      var remove = officeButton('Delete', '/world catalogue delete ' + revision + ' ' + selected.id, 'Confirm delete');
      remove.disabled = !canEdit || !selected.removable || !!warDraft;
      actions.push(remove); officeRow(card, '', '', actions);
    }
    if (warDraft) {
      var d = warDraft;
      if (d.revision !== revision) {
        warDraft = null;
        card.appendChild(el('div', 'desc', 'Stage list changed. Open the editor again.'));
      } else {
        [['id','ID',32],['name','Name',60],['text','Text',300],['force','Force',80]].forEach(function (spec) {
          var input = el(spec[0] === 'text' ? 'textarea' : 'input', 'tsinput');
          input.value = d[spec[0]]; input.maxLength = spec[2]; input.disabled = spec[0] === 'id' && d.action === 'edit';
          input.setAttribute('aria-label',spec[1]); input.oninput = function () { d[spec[0]] = input.value; };
          officeRow(card,spec[1],'',[input]);
        });
        var save = el('button','tsbtn primary','Save');
        save.onclick = function () {
          if (!/^[a-z0-9-]{1,32}$/.test(d.id) || !d.name.trim() || !d.text.trim()) { S.status = 'Enter an ID, name and text.'; drawFoot(); return; }
          officeSay('/world catalogue ' + d.action + ' ' + d.revision + ' ' + d.id + ' ' + encodeURIComponent(JSON.stringify({name:d.name,text:d.text,force:d.force})));
          warSelection = d.id; warDraft = null;
        };
        var cancel = el('button','tsbtn','Cancel'); cancel.onclick = function () { warDraft = null; draw(true); };
        officeRow(card,'','',[save,cancel]);
      }
    }
    var p = w && w.pending;
    if (p) {
      var pname = String(p.name || p.id);
      officeRow(card, 'Proposed: ' + pname + (p.force ? ' (' + String(p.force) + ')' : ''), (p.by ? 'by ' + String(p.by) + ', ' : '') + whenOpens(Number(p.at) || 0), [
        officeButton('Confirm', '/world confirm ' + String(p.id) + ' ' + String(Number(p.at) || 0), 'Press again to move the world to ' + pname + (p.notice ? ' and put up its notice' : '')),
        officeButton('Drop', '/world drop ' + String(Number(p.at) || 0))
      ]);
    }
    return card;
  }

  K.share({officeWorld: officeWorld});
  K.page({
    name: 'war', tools: {world: function (wrap, o) { wrap.appendChild(officeWorld(o.world)); }},
    dirty: function () { return !!warDraft; },
    discard: function () { warDraft = null; },
    closed: function () { warDraft = null; }
  });
})();
