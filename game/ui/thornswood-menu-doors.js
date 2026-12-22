'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Claims: the door just opened with its rent, the buildings held in a hold, and
  the market stalls. A steward sees them in Office, staff in Staff, People.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, drawFoot = K.drawFoot, officeSay = K.officeSay, officeButton = K.officeButton,
      officeRow = K.officeRow, clock = K.clock, reasonAction = K.reasonAction, draw = K.draw;

  /* The door the steward opened in the last minute: evict, and the rent. */
  function officeDoor(d) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', d ? String(d.name || 'This building') : 'At a door'));
    if (!d) {
      card.appendChild(el('div', 'desc', 'Open the door of a building, then open this page within a minute, to end a claim on it or set its rent.'));
      return card;
    }
    if (Number.isFinite(d.openedAge)) {
      var age=el('div','dim','You opened its door '+clock(Math.floor(d.openedAge/1000)*1000)+' ago.');
      age.setAttribute('data-office-door-age',String((S.officeAt||Date.now())-d.openedAge));
      card.appendChild(age);
    }
    var r = d.rent;
    // Who owes rent here: the holder, and anybody who held it before (#3893).
    var owing = Array.isArray(d.owing) ? d.owing : [];
    card.appendChild(el('div', 'desc', (d.by ? 'Held by ' + d.by + '. ' : 'Nobody holds it. ') +
      ((d.ours||d.staff) ? (r ? 'Rent ' + r.amount + ' gold every ' + r.every + ' days, ' + r.owed + ' owed.' : 'No rent on it.') : '')));
    // A steward settles only their own hold's buildings (#2551); the server says whose this one is.
    // Staff settle any building, as staff, and the server logs it.
    if (d.staff) {
      card.appendChild(el('div', 'desc', (d.where ? 'It answers to ' + String(d.where) + '. ' : 'It answers to no hold. ') +
        'You act as staff here: what you press goes in the staff log with your name.'));
    } else if (!d.ours) {
      card.appendChild(el('div', 'desc', d.where
        ? 'It answers to ' + String(d.where) + '. Only the Steward of ' + String(d.where) + ' or its Jarl ends a claim or sets rent here.'
        : 'It answers to no hold the server knows, so no steward ends a claim or sets rent here.'));
      return card;
    }
    // Rent handed over in person (#3895): Rent paid beside each who owes, the clock untouched.
    owing.forEach(function (o) { officeRow(card, String(o.name || 'somebody'), rentOwedText(o), rentPaidButtons(o)); });
    if (!d.by) {
      // A free building, granted to somebody in the world (#6894): it is theirs
      // beside the one property they claim themselves.
      var grant = Array.isArray(d.grant) ? d.grant : [];
      if (grant.length) {
        card.appendChild(el('div', 'desc', 'Grant it to somebody in the world. It is theirs beside the one property they claim themselves.'));
        grant.forEach(function (p) {
          officeRow(card, String(p.name || 'somebody'), '', [officeButton('Grant', '/office grant ' + (Number(p.pid) || 0),
            'Press again to grant ' + String(d.name || 'it') + ' to ' + String(p.name || 'them'))]);
        });
      }
      return card;
    }
    officeRow(card, '', '', [officeButton('Evict', '/evict', 'Press again to end ' + d.by + '\'s claim')]);
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Weekly rent in gold');
    input.placeholder = 'gold';
    var set = officeButton('Set rent', function () {
      var n = Number(String(input.value || '').trim());
      if (!(n > 0) || Math.floor(n) !== n) {
        S.status = 'The rent is a whole number of gold above 0.'; S.statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') set.onclick(ev); };
    var buttons = [input, set];
    if (r) buttons.push(officeButton('No rent', '/rent -'));
    officeRow(card, 'Rent every 7 days', '', buttons);
    return card;
  }
  function rentOwedText(o) {
    return (Number(o.owed) || 0) + ' gold owed' + (o.holds ? '' : ', from when they held it');
  }
  /* An amount and Rent paid, for gold of rent somebody handed the steward (#3895). */
  function rentPaidButtons(o) {
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Rent paid in gold');
    input.placeholder = String(Number(o.owed) || 0);
    var paid = officeButton('Rent paid', function () {
      var raw = String(input.value || '').trim();
      var n = raw ? Number(raw) : (Number(o.owed) || 0);
      if (!(n > 0) || Math.floor(n) !== n) {
        S.status = 'Say how much gold was paid, as a whole number above 0.'; S.statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent paid ' + (Number(o.pid) || 0) + ' ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') paid.onclick(ev); };
    return [input, paid];
  }
  var claimFilter='All', claimHold='', claimSearch='';
  function claimRows(x){return Array.isArray(x)?x:[];}
  function claimsList(o,staff) {
    var card=el('div','card'); card.appendChild(el('div','name',staff?'Building claims':'Buildings in your hold'));
    var rows=claimRows(o.buildings), controls=el('div','row');
    ['All','Rent','Debt'].forEach(function(label){
      var chip=el('button','tsbtn '+(claimFilter===label?'primary':''),label);
      chip.onclick=function(){claimFilter=label;draw(true);}; controls.appendChild(chip);
    });
    var pick=document.createElement('select');pick.setAttribute('aria-label','Hold');
    var keys={};rows.forEach(function(r){if(r.hold)keys[r.hold]=r.where||r.hold;});
    [['','Any hold']].concat(Object.keys(keys).sort().map(function(k){return [k,keys[k]];})).forEach(function(r){
      var option=el('option','',r[1]);option.value=r[0];pick.appendChild(option);
    });
    pick.value=claimHold;pick.onchange=function(){claimHold=pick.value;draw(true);};
    controls.appendChild(pick);
    var search=document.createElement('input'); search.setAttribute('aria-label','Find building'); search.placeholder='Find building';search.value=claimSearch;
    search.onchange=function(){claimSearch=search.value;draw(true);}; controls.appendChild(search);
    card.appendChild(controls);
    rows.filter(function(r){
      return (!claimHold||r.hold===claimHold)&&(!claimSearch||(r.name+' '+(r.by||'')+' '+r.id).toLowerCase().indexOf(claimSearch.toLowerCase())>=0)&&
        (claimFilter==='All'||(claimFilter==='Rent'&&r.rent)||(claimFilter==='Debt'&&claimRows(r.owing).length));
    }).forEach(function(r){
      var wrap=el('div','row');var words=el('div','');
      words.appendChild(el('div','name',r.name));
      words.appendChild(el('div','desc',(r.where||'')+' · '+(r.by||'Unclaimed')+(r.rent?' · Rent '+r.rent.amount+' gold':'')+
        (claimRows(r.owing).length?' · Debt '+r.owing.reduce(function(n,x){return n+(Number(x.owed)||0);},0):'')+(r.current?' · Last opened':'')));
      wrap.appendChild(words);
      if(staff&&r.by){
        wrap.appendChild(officeButton('End claim','/evict '+r.id,'Press again to end the claim on '+r.name));
        var change=el('button','tsbtn','Set rent');
        var amount=document.createElement('input'); amount.type='number';amount.min='0';amount.step='1';amount.value=r.rent?String(r.rent.amount):'0';amount.setAttribute('aria-label','Rent for '+r.name);
        change.onclick=function(){var n=Number(amount.value);if(!Number.isSafeInteger(n)||n<0)return;
          reasonAction('Change rent for '+r.name,function(reason){officeSay('/rent building '+r.id+' '+(n||'-')+' '+reason);});};
        wrap.appendChild(amount);wrap.appendChild(change);
      }
      if(staff&&r.furniture){
        var cap=document.createElement('input');cap.type='number';cap.min='0';cap.step='1';cap.value=String(r.furniture.cap);cap.setAttribute('aria-label','Furniture cap for '+r.name);
        var save=el('button','tsbtn','Save cap');save.onclick=function(){var n=Number(cap.value);if(Number.isSafeInteger(n)&&n>=0)officeSay('/furniture cap '+n+' '+r.id);};
        wrap.appendChild(el('div','desc','Furniture '+r.furniture.here+'/'+r.furniture.cap));wrap.appendChild(cap);wrap.appendChild(save);
      }
      card.appendChild(wrap);
    });
    return card;
  }
  function stallsClaims(o) {
    var card=el('div','card');card.appendChild(el('div','name','Stall claims'));
    claimRows(o.stalls).forEach(function(r){
      officeRow(card,r.place,r.name+' · #'+r.profile+' · '+r.hold,[officeButton('End claim','/stall endby '+r.id,'Press again to end '+r.name+'’s stall keeping')]);
    });
    if(!claimRows(o.stalls).length)card.appendChild(el('div','desc','No stalls held.'));
    return card;
  }

  function countAges() {
    if (!S.shown || !S.root) return;
    var now = Date.now();
    var ages=S.root.querySelectorAll('[data-office-door-age]');
    Array.prototype.forEach.call(ages,function(label){
      label.textContent='You opened its door '+clock(Math.floor((now-Number(label.getAttribute('data-office-door-age')))/1000)*1000)+' ago.';
    });
  }
  if (typeof setInterval === 'function') setInterval(countAges, 1000);
  K.share({officeDoor: officeDoor, claimsList: claimsList});
  K.page({name: 'doors', tools: {door: function (wrap, o) {
    wrap.appendChild(officeDoor(o.door));
    if (o.buildings) wrap.appendChild(claimsList(o,true));
    if (o.stalls) wrap.appendChild(stallsClaims(o));
  }}});
})();
