'use strict';
// test-4419-k-panel-keyboard.js
//
//     node game/tests/test-4419-k-panel-keyboard.js
//
// #4419. The K panel's actions (the Office page's Stop, Remove, Name,
// which are the Esc menu's Office tab since 14 Dec 2026 and checked there,
// Confirm, Drop and Propose, the apprentice Take on and End, Dye my hair and
// Offer to dye, Use on Font of Magic, Read again on Needs, the profession
// guide tabs, the weave choice, the footer's Change character, Help,
// Settings, Close and Confirm) were spans and divs with a click handler, so
// Tab never reached them and Enter or Space never pressed them. And the
// panel's own key handler took the arrows and Enter from anything that was
// not a text box, so the company's terms drop-down could not be changed with
// the arrows.
//
//   S  every element the panel gives a click handler is a real button, but
//      the list rows the panel's own arrows and Enter walk (nav rows, cards,
//      spells and skills); the footer's markup has no span or div action
//   R  on the real page: the actions render as buttons of type button, and
//      Enter and Space on a focused button are left to the button (the
//      browser presses it), not taken as the lit row's Enter
//   D  arrows and Enter on a focused drop-down are left to it; Escape still
//      closes the panel
//   H  a held Enter on a focused button still presses it once
const fs = require('fs'), path = require('path');
const makePage = require('../../tests/fixtures/panel-page');
const root = path.join(__dirname, '../..');
const source = fs.readFileSync(process.env.SKILLS_UI || path.join(root, 'game/ui/thornswood-skills.js'), 'utf8')
  .split(String.fromCharCode(13)).join('');
const menuSource = fs.readFileSync(path.join(root, 'game/ui/thornswood-menu.js'), 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(label, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + label); ok ? pass++ : fail++; }

// ------------------------------------------------------------------ S --
{
  const LIST = /^(navrow|card|spell|skill)\b/;
  const bad = [], seen = [];
  const re = /(\w+)\.onclick\s*=/g;
  let m;
  while ((m = re.exec(source))) {
    const name = m[1];
    if (/^el[A-Z]/.test(name)) continue;   // the footer: checked in its markup below
    const before = source.slice(Math.max(0, m.index - 4000), m.index);
    const made = [...before.matchAll(new RegExp('var ' + name + " = el\\('(\\w+)',\\s*'([^']*)", 'g'))].pop();
    if (!made) { bad.push(name + ' (no el() found)'); continue; }
    const tag = made[1], cls = made[2];
    seen.push(name + ':' + tag + '.' + (cls.split(' ')[0] || ''));
    if (tag !== 'button' && !LIST.test(cls)) bad.push(name + ' is a ' + tag + ' .' + cls.split(' ')[0]);
  }
  yes('S every action with a click handler is a button (' + seen.length + ' read' + (bad.length ? '; not: ' + bad.join(', ') : '') + ')',
      seen.length >= 20 && bad.length === 0);
  const foot = source.slice(source.indexOf('<div class="foot">'), source.indexOf("document.body.appendChild(root)"));
  const footActs = foot.match(/<(\w+)[^>]*data-act="(\w+)"/g) || [];
  yes('S the footer\'s seven actions are buttons (' + footActs.length + ')',
      footActs.length === 7 && footActs.every(function (t) { return /^<button type="button"/.test(t); }));
  for (const label of ['Read again', 'Take on', 'Dye my hair', 'Offer to dye', 'Put this away']) {
    yes('S "' + label + '" is made as a button', new RegExp("el\\('button', 'act', '" + label + "'\\)").test(source));
  }
  yes('S Stop, and the Esc menu\'s Office tab actions (Remove, Name, Confirm, Drop, Propose through officeButton), are buttons',
      /var stop = el\('button', 'stop', 'Stop'\)/.test(source) && /function officeButton[\s\S]{0,80}el\('button', 'stop', text\)/.test(menuSource));
  {
    // The Esc menu: every element it gives a click handler is a button too.
    const mbad = [], mseen = [];
    const mre = /(\w+)\.onclick\s*=/g;
    let mm;
    while ((mm = mre.exec(menuSource))) {
      const before = menuSource.slice(Math.max(0, mm.index - 4000), mm.index);
      const made = [...before.matchAll(new RegExp('var ' + mm[1] + " = el\\('(\\w+)'", 'g'))].pop();
      if (!made) { mbad.push(mm[1] + ' (no el() found)'); continue; }
      mseen.push(mm[1]);
      if (made[1] !== 'button') mbad.push(mm[1] + ' is a ' + made[1]);
    }
    // The Server Mechanics package's panels on it are drawn with h(tag, props): an onclick there is on the h() call before it.
    // The one that is not a button is the package's own result line, which a click puts away.
    const hre = /\bonclick:/g;
    while ((mm = hre.exec(menuSource))) {
      const before = menuSource.slice(Math.max(0, mm.index - 600), mm.index);
      const made = [...before.matchAll(/\bh\('(\w+)', \{/g)].pop();
      if (!made) { mbad.push('an onclick at ' + mm.index + ' (no h() found)'); continue; }
      mseen.push('h ' + made[1]);
      if (made[1] !== 'button' && !(made[1] === 'div' && /op-result/.test(before.slice(made.index)))) mbad.push('h(' + made[1] + ') at ' + mm.index);
    }
    yes('S every action on the Esc menu is a button (' + mseen.length + ' read' + (mbad.length ? '; not: ' + mbad.join(', ') : '') + ')',
        mseen.length >= 7 && mbad.length === 0);
  }
  yes('S the guide tabs and the weave choice are buttons',
      /var tab = el\('button', 'half'/.test(source) && (source.match(/var h = el\('button', 'half'/g) || []).length === 2);
  yes('S Use on Font of Magic and the skill plus are buttons',
      /var use = el\('button', 'use'/.test(source) && /var plus = el\('button', 'plus'/.test(source));
}

// ------------------------------------------------------------- R, D, H --
function rig(patch) {
  const p = makePage();
  p.run('bridge', fs.readFileSync(path.join(root, 'game/ui/thornswood-bridge.js'), 'utf8'));
  p.run('skills', source);
  const state = Object.assign({class:'hunter', profession:'mage', schools:['destruction','restoration'],
    ranks:{destruction:'novice',restoration:'novice'}, tree:{}, points:3, creating:false}, patch);
  p.win.thornswoodSkills.setData(null, state); p.win.thornswoodSkills.open();
  p.panel = p.doc.getElementById('ts-skills');
  p.body = p.panel.querySelector('.body');
  p.nav = label => p.doc.querySelectorAll('.navrow').find(n => n.querySelector('.k').textContent === label).click();
  p.spends = () => p.told.filter(x => x.includes('skills:pick spend ')).length;
  return p;
}
{
  const p = rig(); p.nav('Skill tree');
  const plus = p.body.querySelectorAll('.plus');
  yes('R the skill tree\'s plus is a button of type button (' + (plus[0] && plus[0].tagName) + ')',
      plus.length > 1 && plus.every(n => n.tagName === 'BUTTON' && n.type === 'button'));
  const foot = p.panel.querySelectorAll('[data-act]');
  yes('R every footer action on the page is a button', foot.length === 7 && foot.every(n => n.tagName === 'BUTTON'));
  plus[1].focus();
  const enter = p.fire(plus[1], 'keydown', 'Enter');
  yes('R Enter on a focused plus is left to the button: not taken, and the lit row is not spent by the panel',
      !enter.defaultPrevented && p.spends() === 0);
  const space = p.fire(plus[1], 'keydown', ' ');
  yes('R Space on a focused plus is left to the button', !space.defaultPrevented && p.spends() === 0);
  const close = p.panel.querySelector('[data-act="close"]');
  close.focus();
  yes('R Enter on the focused Close is left to it, so the panel does not take it as Enter on a row',
      !p.fire(close, 'keydown', 'Enter').defaultPrevented && p.spends() === 0);
  const held = p.fire(close, 'keydown', 'Enter', {repeat:true});
  yes('H a held Enter on a focused button is not pressed again', held.defaultPrevented);
}
{
  const p = rig(); p.nav('Skill tree');
  const select = p.doc.createElement('select');
  p.body.appendChild(select);
  select.focus();
  const lit = p.body.querySelectorAll('.skill').findIndex(n => n.classList.contains('at'));
  const down = p.fire(select, 'keydown', 'ArrowDown');
  const up = p.fire(select, 'keydown', 'ArrowUp');
  const after = p.body.querySelectorAll('.skill').findIndex(n => n.classList.contains('at'));
  yes('D the arrows on a focused drop-down are left to it, and the lit row stays',
      !down.defaultPrevented && !up.defaultPrevented && lit === after);
  const enter = p.fire(select, 'keydown', 'Enter');
  yes('D Enter on a focused drop-down is left to it, and spends nothing', !enter.defaultPrevented && p.spends() === 0);
  const esc = p.fire(select, 'keydown', 'Escape');
  yes('D Escape on a focused drop-down still closes the panel', esc.defaultPrevented && p.panel.className === 'gone');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
